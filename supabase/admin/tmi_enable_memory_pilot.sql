-- Admin-only, one approved existing public account. Run in a transaction with
-- SET LOCAL tmi.pilot_account = '<public UUID>'. Never print user records or key material.
-- Empty accounts get their first save on a device. Existing saves cannot be overwritten.
do $pilot$
declare
    public_key uuid:=nullif(current_setting('tmi.pilot_account',true),'')::uuid;
    o uuid; snapshot jsonb; raw_key text; key_ref uuid; sealed text; t text;
begin
    if public_key is null then raise exception 'pilot_account_required'; end if;
    select owner_id into strict o from private.tmi_accounts where public_id=public_key for update;
    if exists(select 1 from private.tmi_memory_accounts where owner_id=o) then
        raise exception 'already_enrolled';
    end if;
    if not exists(select 1 from auth.users where id=o and email_confirmed_at is not null and not is_anonymous) then
        raise exception 'verified_account_required';
    end if;
    -- Expired or detached devices cannot contribute. Copy only the old, bounded projection.
    select jsonb_build_object('account',public_key,'epoch',1,'roles',jsonb_agg(jsonb_build_object(
        'role',c.role_name,'notes',c.payload->'notes','topic',c.payload->'topic',
        'miles',c.payload->'miles','conclusion',c.payload->'conclusion') order by c.changed_at desc,c.device_id,c.role_name))
    into snapshot from private.tmi_companions c join private.tmi_devices d on d.id=c.device_id
    where d.owner_id=o and d.active and d.uid is not null and c.role_name in ('claude','codex','deepseek')
        and (c.payload->'notes'<>'[]'::jsonb or c.payload->>'topic'<>'' or c.payload->>'conclusion'<>'');
    if snapshot->'roles'='null'::jsonb then
        insert into private.tmi_memory_accounts(owner_id) values(o);
        return;
    end if;
    if jsonb_array_length(snapshot->'roles')>96 or octet_length(snapshot::text)>500000 then
        raise exception 'legacy_over_limit';
    end if;
    raw_key:=encode(extensions.gen_random_bytes(32),'hex');
    key_ref:=vault.create_secret(raw_key);
    t:=encode(extensions.digest(extensions.digest(convert_to('TMI/write/v3/','UTF8')||
        decode(raw_key,'hex'),'sha256'),'sha256'),'hex');
    insert into private.tmi_memory_accounts(owner_id,secret_id,verifier) values(o,key_ref,t);
    sealed:=replace(encode(extensions.pgp_sym_encrypt(snapshot::text,raw_key,'cipher-algo=aes256,compress-algo=0'),
                           'base64'),chr(10),'');
    insert into private.tmi_memory_boxes(owner_id,revision,legacy,ciphertext) values(o,1,true,sealed);
    if (select extensions.pgp_sym_decrypt(decode(b.ciphertext,'base64'),v.decrypted_secret)::jsonb
          from private.tmi_memory_boxes b join private.tmi_memory_accounts m using(owner_id)
          join vault.decrypted_secrets v on v.id=m.secret_id where b.owner_id=o)
         is distinct from snapshot then raise exception 'readback_failed'; end if;
end $pilot$;
