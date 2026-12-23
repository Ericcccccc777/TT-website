-- Hosted runtime only. Install after the table protocol and the tmi-card-referee Edge bundle.
-- The wake-up request contains just a one-use nonce, never a user id, a service key or game data.
create extension if not exists pg_net with schema extensions;
create extension if not exists pg_cron;
create table private.tmi_card_wakes (
  nonce uuid primary key default gen_random_uuid(), issued timestamptz not null default clock_timestamp(),
  probe boolean not null default false
);
alter table private.tmi_card_wakes enable row level security;
revoke all on private.tmi_card_wakes from public,anon,authenticated,service_role;
alter table private.tmi_card_clock add column checked timestamptz, add column revision text;
alter table private.tmi_card_clock alter column ttl set default interval '150 seconds';

create function private.tmi_card_wake(probe boolean default false) returns bigint
language plpgsql set search_path='' as $$
declare key_id uuid; request_id bigint;
begin
    insert into private.tmi_card_wakes(probe) values($1) returning nonce into key_id;
    select net.http_post(
       url:='https://nkpvhxgyebtglvvlcide.supabase.co/functions/v1/tmi-card-referee',
       headers:=jsonb_build_object('Content-Type','application/json','x-tmi-wake',key_id),
       body:='{}'::jsonb,timeout_milliseconds:=16000) into request_id;
    return request_id;
end $$;
revoke all on function private.tmi_card_wake(boolean) from public,anon,authenticated,service_role;

-- pg_net delivers only after the originating transaction commits. Lost calls
-- don't lose the move. The scheduled watchdog also recovers expired leases.
create function private.tmi_card_notify() returns trigger language plpgsql set search_path='' as $$
begin
    if new.receipt is null and new.lease is null and new.due<=clock_timestamp() then
        perform private.tmi_card_wake(false);
    end if;
    return null;
exception when others then
    raise warning 'TMI referee notification deferred (%)',sqlstate;
    return null;
end $$;
revoke all on function private.tmi_card_notify() from public,anon,authenticated,service_role;
create trigger tmi_card_notify after insert or update of input,away on private.tmi_card_games
    for each row execute function private.tmi_card_notify();

create function private.tmi_card_watch() returns void language plpgsql set search_path='' as $$
declare t timestamptz:=clock_timestamp();
begin
    delete from private.tmi_card_wakes where issued<t-interval '30 seconds';
    if exists(select from private.tmi_card_wakes where issued>t-interval '4 seconds') then return;end if;
    if exists(select from private.tmi_card_games where due<=t)
      or not exists(select from private.tmi_card_clock where tick>t-interval '90 seconds') then
        perform private.tmi_card_wake(false);
    end if;
end $$;
revoke all on function private.tmi_card_watch() from public,anon,authenticated,service_role;

-- Only a service-role call from the Edge handler can consume a ticket. Jobs
-- stay on the private side of the RPC. A browser has no execute permission.
create function private.tmi_card_service(op text, packet jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare probe boolean; j jsonb; key_id uuid;
begin
    if op='wake' then
        key_id:=(packet->>'nonce')::uuid;
        delete from private.tmi_card_wakes w where w.nonce=key_id and w.issued>clock_timestamp()-interval '30 seconds'
            returning w.probe into probe;
        if not found then return '{"denied":true}'::jsonb; end if;
        if probe then return '{"probe":true}'::jsonb;end if;
    elsif op='verified' then
        if packet->>'build' is distinct from 'hands-v2' or packet->'passed' is distinct from 'true'::jsonb then
            raise exception 'referee_check_failed';
        end if;
        insert into private.tmi_card_clock(id,tick,checked,revision)
          values(true,clock_timestamp(),clock_timestamp(),packet->>'build')
          on conflict(id) do update set checked=excluded.checked,revision=excluded.revision,tick=excluded.tick;
        return '{"ok":true}'::jsonb;
    elsif op='post' then
        perform private.tmi_card_commit((packet->>'id')::uuid,(packet->>'lease')::uuid,packet->'decision');
        if packet->'last'='true'::jsonb then return '{}'::jsonb;end if;
    else
        raise exception 'bad_op';
    end if;
    -- Skip waiting seats and expired history when a real move is queued behind them.
    for i in 1..16 loop
        j:=private.tmi_card_claim();
        if j is null or j?'id' then exit;end if;
    end loop;
    return coalesce(j,'{}'::jsonb);
end $$;
create function public.tmi_card_service(op text,packet jsonb) returns jsonb
language sql security invoker set search_path='' as $$ select private.tmi_card_service($1,$2); $$;
revoke all on function private.tmi_card_service(text,jsonb),public.tmi_card_service(text,jsonb)
    from public,anon,authenticated,service_role;
grant usage on schema private to service_role;
grant execute on function private.tmi_card_service(text,jsonb),public.tmi_card_service(text,jsonb) to service_role;
select cron.schedule('tmi-card-timeouts','3 seconds','select private.tmi_card_watch()');
notify pgrst,'reload schema';

