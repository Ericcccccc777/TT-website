-- After tmi_card_tables. Apply in a single transaction. No existing receipt,
-- purchase, wallet, scoring rule or public grant is rewritten.
set local lock_timeout = '3s';
alter table private.tmi_card_games add column opening_net jsonb;

create function private.tmi_card_net(who uuid, kind text) returns jsonb
language sql stable set search_path='' as $$
    select coalesce(jsonb_object_agg(purse,net),'{}'::jsonb)
    from (select purse, sum(delta) as net from private.tmi_card_entries
          where owner_id=who and game=kind and settled is not null and delta is not null group by purse) s
$$;
revoke all on function private.tmi_card_net(uuid,text) from public,anon,authenticated,service_role;

create function private.tmi_card_book(who uuid, kind text, cursor_id text) returns jsonb
language plpgsql stable set search_path='' as $$
declare
    stop_at timestamptz; prev uuid; rows jsonb; more boolean;
    bad constant jsonb := '{"ok":false,"error":"invalid"}';
begin
    if who is null or coalesce(kind,'') not in ('mahjong','dizhu') then return bad; end if;
    if coalesce(cursor_id,'') <> '' then
        if cursor_id !~ '^[a-f0-9]{8}(-[a-f0-9]{4}){3}-[a-f0-9]{12}$' then return bad; end if;
        prev := cursor_id::uuid;
        select settled into stop_at from private.tmi_card_entries
            where owner_id=who and game=kind and table_id=prev and delta is not null limit 1;
        if stop_at is null then return bad; end if;
    end if;
    -- One row per table. In a shared room only this account's seats are visible.
    with recent as (
        select settled, table_id, base, jsonb_object_agg(purse,delta) amounts
        from private.tmi_card_entries
        where owner_id=who and game=kind and settled is not null and delta is not null
          and (prev is null or (settled,table_id)<(stop_at,prev))
        group by settled,table_id,base order by settled desc,table_id desc limit 21
    ), numbered as (
        select *,row_number() over(order by settled desc,table_id desc) as n from recent
    )
    select coalesce(jsonb_agg(jsonb_build_object('id',table_id,'at',floor(extract(epoch from settled)*1000),
           'base',base,'amounts',amounts) order by n) filter(where n<=20),'[]'::jsonb), count(*)>20
      into rows,more from numbered;
    return jsonb_build_object('ok',true,'game',kind,'totals',private.tmi_card_net(who,kind),'hands',rows,'more',more);
end $$;
revoke all on function private.tmi_card_book(uuid,text,text) from public,anon,authenticated,service_role;

-- Keep the active referee's existing function definitions and ACLs. Abort on
-- drift. Freeze each side's opening totals under the existing account locks,
-- once per deal, never per poll. This snapshot expires with the private game.
do $migration$
declare target regprocedure; old_def text; new_def text;
begin
    target := 'private.tmi_start_cards(uuid,uuid,bigint,text,text,integer,uuid[],uuid[],integer,text)'::regprocedure;
    if (select md5(prosrc) from pg_proc where oid=target) is distinct from '44f355eea0fd32a2685f3f29095bf595'
        then raise exception 'unexpected_start_cards'; end if;
    old_def := pg_get_functiondef(target);
    new_def := replace(old_def,'base,seats,roles,devices,seen)','base,seats,roles,devices,seen,opening_net)');
    if old_def=new_def then raise exception 'missing_card_fields';end if;
    old_def := new_def;
    new_def := replace(old_def,'clients,array[stamp,stamp])',
      'clients,array[stamp,stamp],(select jsonb_agg(private.tmi_card_net(o,kind) order by pos)
          from unnest(owners) with ordinality items(o,pos)))');
    if old_def=new_def then raise exception 'missing_card_values';end if;
    execute new_def;

    target := 'private.tmi_card_step(uuid,integer,text,jsonb)'::regprocedure;
    if (select md5(prosrc) from pg_proc where oid=target) is distinct from '46b76f568c15530af856bbf965e50b27'
        then raise exception 'unexpected_card_step'; end if;
    old_def := pg_get_functiondef(target);
    new_def := replace(old_def, $old$'view',g.views->player,$old$,
        $new$'view',g.views->player,'openingNet',g.opening_net->player,$new$);
    if old_def=new_def then raise exception 'missing_private_view';end if;
    execute new_def;

    target := 'private.tmi_social(text,jsonb)'::regprocedure;
    if (select md5(prosrc) from pg_proc where oid=target) is distinct from '80b2b618b17b7e7fb2cbb441ebe63dc1'
        then raise exception 'unexpected_card_api'; end if;
    old_def := pg_get_functiondef(target);
    new_def := replace(old_def,$old$    if action='tableState' then$old$,
$new$    if action='cardBook' then
        if payload - 'game' - 'before' <> '{}'::jsonb then return bad; end if;
        return private.tmi_card_book(me,tag,payload->>'before');
    end if;
    if action='tableState' then$new$);
    if old_def=new_def then raise exception 'missing_table_state';end if;
    execute new_def;
end $migration$;
