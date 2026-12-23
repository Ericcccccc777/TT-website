-- TMI 2A. A private social identity is independent of the leaderboard.
-- Only an active device may use the RPC. No public profile directory.
create table private.tmi_friend_cards (
    owner_id uuid primary key references private.tmi_accounts(owner_id) on delete cascade,
    social_id uuid unique not null default gen_random_uuid(),
    rev bigint not null default 1,
    nickname text not null check (char_length(nickname) between 1 and 24),
    badge text not null check (badge in ('star','moon','flower','wave','orbit','spark')),
    interest text not null check (interest in ('','art','music','books','games','walk','travel')),
    invite_hash bytea unique,
    invite_id uuid,
    expires_at timestamptz,
    check ((invite_hash is null)=(expires_at is null) and (invite_hash is null)=(invite_id is null))
);
create table private.tmi_friend_links (
    id uuid primary key default gen_random_uuid(),
    sender uuid not null references private.tmi_friend_cards on delete cascade,
    recipient uuid not null references private.tmi_friend_cards on delete cascade,
    sent_at timestamptz not null default statement_timestamp(),
    accepted_at timestamptz,
    sender_note text not null default '',
    recipient_note text not null default '',
    sender_pin boolean not null default false,
    recipient_pin boolean not null default false,
    sender_mute boolean not null default false,
    recipient_mute boolean not null default false,
    check (sender<>recipient)
);
create unique index tmi_friend_pair on private.tmi_friend_links(least(sender,recipient),greatest(sender,recipient));
create index tmi_friend_sender on private.tmi_friend_links(sender);
create index tmi_friend_recipient on private.tmi_friend_links(recipient);
create table private.tmi_friend_blocks (
    id uuid primary key default gen_random_uuid(),
    actor uuid not null references private.tmi_friend_cards on delete cascade,
    other uuid not null references private.tmi_friend_cards on delete cascade,
    nickname text not null,
    unique(actor,other), check(actor<>other)
);
create index tmi_friend_blocked on private.tmi_friend_blocks(other);
alter table private.tmi_friend_cards enable row level security;
alter table private.tmi_friend_links enable row level security;
alter table private.tmi_friend_blocks enable row level security;
revoke all on private.tmi_friend_cards, private.tmi_friend_links, private.tmi_friend_blocks
    from public, anon, authenticated, service_role;

create function private.tmi_friend_card(c private.tmi_friend_cards)
returns jsonb language sql immutable set search_path='' as $$
    select jsonb_build_object('social',c.social_id,'name',c.nickname,'badge',c.badge,'interest',c.interest,'rev',c.rev);
$$;

-- Replaced by the visits migration. Issuing invitations also works on its own.
create function private.tmi_friend_activity(pair uuid, me uuid)
returns jsonb language sql stable set search_path='' as $$ select '{}'::jsonb $$;
revoke all on function private.tmi_friend_activity(uuid,uuid) from public,anon,authenticated,service_role;

create function private.tmi_friend_view(me uuid)
returns jsonb language sql stable set search_path='' as $$
    with entries as (
        select jsonb_build_object(
          'id',l.id, 'card',private.tmi_friend_card(peer),
          'state',case when l.accepted_at is not null then 'friend' when l.sender=me then 'sent' else 'received' end,
          'at',floor(extract(epoch from coalesce(l.accepted_at,l.sent_at)))::bigint,
          'note',case when l.sender=me then l.sender_note else l.recipient_note end,
          'pin',case when l.sender=me then l.sender_pin else l.recipient_pin end,
          'mute',case when l.sender=me then l.sender_mute else l.recipient_mute end) ||
          (case when l.accepted_at is null then '{}'::jsonb else private.tmi_friend_activity(l.id,me) end) entry
        from private.tmi_friend_links l
        join private.tmi_friend_cards peer on peer.owner_id=case when l.sender=me then l.recipient else l.sender end
        where l.sender=me or l.recipient=me
        union all
        select jsonb_build_object('id',b.id,'state','blocked','name',b.nickname)
        from private.tmi_friend_blocks b where b.actor=me
    )
    select jsonb_build_object('ok',true,'suggested',a.username,
      'me',case when c.owner_id is not null then private.tmi_friend_card(c) end,
      'invite',case when c.expires_at>statement_timestamp() then
          jsonb_build_object('id',c.invite_id,'expires',floor(extract(epoch from c.expires_at))::bigint) end,
      'contacts',coalesce((select jsonb_agg(entry) from entries),'[]'::jsonb))
    from private.tmi_accounts a left join private.tmi_friend_cards c on c.owner_id=a.owner_id
    where a.owner_id=me;
$$;
revoke all on function private.tmi_friend_card(private.tmi_friend_cards), private.tmi_friend_view(uuid)
    from public,anon,authenticated,service_role;

create function private.tmi_friends(action text, payload jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare
    me uuid:=private.tmi_member();
    peer uuid;
    mine private.tmi_friend_cards;
    theirs private.tmi_friend_cards;
    link private.tmi_friend_links;
    handle uuid;
    proof bytea;
    secret text;
    value text;
    raw bytea;
    alphabet constant text:='23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
    moment timestamptz;
    bad constant jsonb:='{"ok":false,"error":"invalid"}';
    stale constant jsonb:='{"ok":false,"error":"stale"}';
    gone constant jsonb:='{"ok":false,"error":"gone"}';
begin
    if action is null or jsonb_typeof(payload) is distinct from 'object' or octet_length(payload::text)>1024 then
        return bad;
    end if;
    if action='list' then return private.tmi_friend_view(me); end if;

    -- Look up the other party without accepting account IDs from a caller.
    if action in ('peek','apply') then
        if coalesce(payload->>'code','') !~ '^[2-9A-HJ-NP-Z]{16}$' then return bad; end if;
        proof:=extensions.digest(payload->>'code','sha256');
        select owner_id into peer from private.tmi_friend_cards where invite_hash=proof;
        if peer is null then return gone; end if;
        if peer=me then return '{"ok":false,"error":"self"}'; end if;
    elsif action in ('accept','decline','cancel','remove','settings','block','unblock','revoke') then
        if coalesce(payload->>'id','') !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then return bad; end if;
        handle:=(payload->>'id')::uuid;
        if action='unblock' then
            select other into peer from private.tmi_friend_blocks where id=handle and actor=me;
        elsif action<>'revoke' then
            select case when sender=me then recipient else sender end into peer
            from private.tmi_friend_links where id=handle and me in (sender,recipient);
        end if;
        if peer is null and action<>'revoke' then return stale; end if;
    elsif action not in ('profile','issue') then return bad;
    end if;

    -- Serialize both directions in the same order. Recheck device, link, version
    -- and expiry after waiting. No long-lived lock or external call.
    perform 1 from private.tmi_accounts where owner_id in (me,peer) order by owner_id for update;
    if private.tmi_member() is distinct from me then raise exception 'device_removed'; end if;
    moment:=clock_timestamp();
    select * into mine from private.tmi_friend_cards where owner_id=me;
    if peer is not null then
        select * into theirs from private.tmi_friend_cards where owner_id=peer;
        if not found then return gone; end if;
    end if;
    if action in ('peek','apply') then
        if theirs.invite_hash is distinct from proof or theirs.expires_at<=moment or exists(
           select 1 from private.tmi_friend_blocks where (actor=me and other=peer) or (actor=peer and other=me))
           then return gone; end if;
        select * into link from private.tmi_friend_links
            where least(sender,recipient)=least(me,peer) and greatest(sender,recipient)=greatest(me,peer);
        if found then
            return jsonb_build_object('ok',false,'error',case when link.accepted_at is not null then 'connected'
                when link.sender=me then 'pending' else 'incoming' end);
        end if;
        if action='peek' then
            return jsonb_build_object('ok',true,'card',private.tmi_friend_card(theirs),
                'expires',floor(extract(epoch from theirs.expires_at))::bigint);
        end if;
    end if;
    if action in ('profile','apply','issue') and
       payload->'rev' is distinct from to_jsonb(coalesce(mine.rev,0)) then return stale; end if;
    if action='profile' then
        value:=btrim(payload->>'name');
        if jsonb_typeof(payload->'name') is distinct from 'string' or char_length(value) not between 1 and 24
           or value ~ '[[:cntrl:]<>]' or value ~ U&'[\200B-\200F\202A-\202E\2060-\206F\FEFF]'
           or value !~ '[^[:space:]　]' or coalesce(payload->>'badge','') not in ('star','moon','flower','wave','orbit','spark')
           or coalesce(payload->>'interest','?') not in ('','art','music','books','games','walk','travel')
           then return bad; end if;
        insert into private.tmi_friend_cards as c(owner_id,nickname,badge,interest)
          values(me,value,payload->>'badge',payload->>'interest')
          on conflict(owner_id) do update set nickname=excluded.nickname,badge=excluded.badge,interest=excluded.interest,
            rev=c.rev+1, invite_id=null, invite_hash=null, expires_at=null;
    elsif mine.owner_id is null then return bad;
    elsif action='issue' then
        if coalesce(payload->>'prior','')<>coalesce((case when mine.expires_at>moment then mine.invite_id end)::text,'')
           then return stale; end if;
        raw:=extensions.gen_random_bytes(16);
        select string_agg(substr(alphabet,1+get_byte(raw,i)%32,1),'' order by i)
            into secret from generate_series(0,15) i;
        update private.tmi_friend_cards set invite_hash=extensions.digest(secret,'sha256'),
          invite_id=gen_random_uuid(),expires_at=moment+interval '24 hours' where owner_id=me;
        return private.tmi_friend_view(me)||jsonb_build_object('code',secret);
    elsif action='revoke' then
        update private.tmi_friend_cards set invite_id=null,invite_hash=null,expires_at=null
            where owner_id=me and invite_id=handle;
        if not found then return stale; end if;
    elsif action='apply' then
        if payload->>'social' is distinct from theirs.social_id::text then return stale; end if;
        if exists(select 1 from private.tmi_friend_links where sender=me and sent_at>moment-interval '24 hours'
                  and accepted_at is null offset 29) then return '{"ok":false,"error":"rate"}'; end if;
        insert into private.tmi_friend_links(sender,recipient,sent_at) values(me,peer,moment);
        update private.tmi_friend_cards set invite_id=null,invite_hash=null,expires_at=null where owner_id=peer;
    elsif action='unblock' then
        delete from private.tmi_friend_blocks where id=handle and actor=me;
        if not found then return stale; end if;
    else
        select * into link from private.tmi_friend_links where id=handle and me in (sender,recipient);
        if not found then return stale; end if;
        if action='block' then
            insert into private.tmi_friend_blocks(actor,other,nickname) values(me,peer,theirs.nickname);
            delete from private.tmi_friend_links where id=handle;
        elsif action='accept' and link.recipient=me and link.accepted_at is null then
            if payload->'rev' is distinct from to_jsonb(theirs.rev) then return stale; end if;
            update private.tmi_friend_links set accepted_at=moment where id=handle;
        elsif action='settings' and link.accepted_at is not null then
            value:=btrim(payload->>'note');
            if jsonb_typeof(payload->'note') is distinct from 'string' or char_length(value)>40
               or value ~ '[[:cntrl:]]' or jsonb_typeof(payload->'pin') is distinct from 'boolean'
               or jsonb_typeof(payload->'mute') is distinct from 'boolean' then return bad; end if;
            if link.sender=me then
                update private.tmi_friend_links set sender_note=value,sender_pin=(payload->>'pin')::boolean,
                    sender_mute=(payload->>'mute')::boolean where id=handle;
            else
                update private.tmi_friend_links set recipient_note=value,recipient_pin=(payload->>'pin')::boolean,
                    recipient_mute=(payload->>'mute')::boolean where id=handle;
            end if;
        elsif (action='remove' and link.accepted_at is not null)
           or (action='decline' and link.recipient=me and link.accepted_at is null)
           or (action='cancel' and link.sender=me and link.accepted_at is null) then
            delete from private.tmi_friend_links where id=handle;
        else return stale;
        end if;
    end if;
    return private.tmi_friend_view(me);
end $$;

create function public.tmi_friends(action text, payload jsonb)
returns jsonb language sql security invoker set search_path='' as $$
    select private.tmi_friends($1,$2);
$$;
revoke all on function private.tmi_friends(text,jsonb),public.tmi_friends(text,jsonb)
    from public, anon, authenticated, service_role;
grant execute on function private.tmi_friends(text,jsonb),public.tmi_friends(text,jsonb) to authenticated;
