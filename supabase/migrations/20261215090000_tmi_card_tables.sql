-- Virtual Tokens only. No device may write an outcome or choose who pays.
-- A table survives its visit, friendship, renderer, and both clients.
create table private.tmi_card_games (
    id uuid primary key default gen_random_uuid(),
    link uuid, ticket uuid, round_no bigint not null, game text not null check(game in ('dizhu','mahjong')),
    mode text not null, base int not null check(base>=1000),
    -- 244 bits of entropy. Only the referee sees the key and full decision log.
    seed text not null default (gen_random_uuid()::text||gen_random_uuid()::text),
    views jsonb,
    seats jsonb not null, roles jsonb not null, devices uuid[] not null,
    moves jsonb not null default '[]', turn int not null default -2,
    input jsonb, rejected int, revision bigint not null default 0,
    away boolean[] not null default '{false,false}', seen timestamptz[] not null,
    deadline timestamptz not null default now(), due timestamptz not null default now(),
    receipt jsonb, lease uuid, started timestamptz not null default now(),
    unique(link,ticket,round_no)
);
create index tmi_cards_due on private.tmi_card_games(due);
create table private.tmi_card_entries (
    table_id uuid not null, seat int not null, owner_id uuid not null references private.tmi_accounts on delete cascade,
    side int not null, purse text not null check(purse in ('me','claude','codex','deepseek')),
    game text not null, base int not null, funds bigint not null check(funds>=base),
    request_id uuid, points int, delta bigint, settled timestamptz, receipt jsonb,
    primary key(table_id,seat), unique(table_id,owner_id,purse)
);
create unique index tmi_card_request on private.tmi_card_entries(owner_id,request_id) where request_id is not null;
create unique index tmi_card_hold on private.tmi_card_entries(owner_id,purse) where delta is null;
create index tmi_card_log on private.tmi_card_entries(owner_id,settled desc);
create table private.tmi_card_clock(id bool primary key check(id), tick timestamptz not null,
    ttl interval not null default interval '15 seconds');
alter table private.tmi_bonds add column invitation jsonb, add column table_id uuid, add column receipt jsonb;
alter table private.tmi_card_games enable row level security;
alter table private.tmi_card_entries enable row level security;
alter table private.tmi_card_clock enable row level security;
revoke all on private.tmi_card_games, private.tmi_card_entries, private.tmi_card_clock from public,anon,authenticated,service_role;

-- Preserve the previous nonnegative available field for older clients. The signed
-- value is available minus card_debt. Gameplay never contributes to usage/rank.
alter function private.tmi_snapshot(uuid,uuid) rename to tmi_snapshot_before_cards;
create function private.tmi_snapshot(who uuid,device_uid uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
    s jsonb:=private.tmi_snapshot_before_cards(who,device_uid); income bigint; losses bigint;
    balance bigint; d bigint; pending boolean; last_hand jsonb;
begin
    if s is null then return null; end if;
    select coalesce(sum(delta) filter(where delta>0),0),coalesce(-sum(delta) filter(where delta<0),0)
      into income,losses from private.tmi_card_entries where owner_id=who and purse='me';
    select exists(select from private.tmi_card_entries where owner_id=who and delta is null) into pending;
    select jsonb_build_object('game',game,'base',base,'amounts',jsonb_object_agg(purse,delta))
        into last_hand from private.tmi_card_entries where owner_id=who and table_id=(
            select table_id from private.tmi_card_entries where owner_id=who and settled is not null
              order by settled desc limit 1) group by game,base;
    balance:=(s->>'earned')::bigint+(s->>'gifted')::bigint-(s->>'spent')::bigint+income-losses;
    d:=least(losses,greatest(0,-balance));
    return s||jsonb_build_object('gifted',(s->>'gifted')::bigint+income,'spent',(s->>'spent')::bigint+losses,
        'available',greatest(0,balance),'card_debt',d,'card_active',pending,'card_won',income,'card_lost',losses,'card_last',last_hand);
end $$;
revoke all on function private.tmi_snapshot(uuid,uuid) from public,anon,authenticated,service_role;

-- Keep the original purchase order replay contract. No new spend can race a
-- pending table or use the balance before an outstanding loss has been posted.
alter function private.tmi_house_buy(uuid,text,int) rename to tmi_buy_before_cards;
revoke all on function private.tmi_buy_before_cards(uuid,text,int) from public,anon,authenticated,service_role;
create function private.tmi_house_buy(purchase_id uuid,item text,qty int) returns jsonb
language plpgsql security definer set search_path='' as $$
declare who uuid:=private.tmi_member();
begin
    perform 1 from private.tmi_accounts where owner_id=who for update;
    if exists(select from private.tmi_card_entries where owner_id=who and delta is null)
       and not exists(select from private.tmi_purchases p where p.owner_id=who and p.purchase_id=$1)
       then raise exception 'insufficient_funds'; end if;
    return private.tmi_buy_before_cards($1,$2,$3);
end $$;
revoke all on function private.tmi_house_buy(uuid,text,int) from public,anon,authenticated,service_role;
grant execute on function private.tmi_house_buy(uuid,text,int) to authenticated;

-- Fresh account balance without a device-specific snapshot. Only called with the
-- account rows locked. A correction cannot make previously repaid game debt disappear.
create function private.tmi_card_funds(who uuid) returns bigint language sql stable set search_path='' as $$
    select coalesce((select sum(earned) from private.tmi_devices where owner_id=who),0)
      -coalesce((select sum(amount) from private.tmi_usage_corrections where owner_id=who),0)
      +coalesce((select sum(tokens) from private.tmi_credits where owner_id=who),0)
      -coalesce((select sum(cost) from private.tmi_purchases where owner_id=who),0)
      +coalesce((select sum(delta) from private.tmi_card_entries where owner_id=who and purse='me'),0);
$$;
create function private.tmi_card_block(who uuid) returns text language sql stable set search_path='' as $$
    select case when exists(select from private.tmi_card_entries where owner_id=who and delta is null) then 'busy'
      when private.tmi_card_funds(who)<0 and exists(select from private.tmi_card_entries
        where owner_id=who and purse='me' and delta<0) then 'debt' end;
$$;
revoke all on function private.tmi_card_funds(uuid),private.tmi_card_block(uuid) from public,anon,authenticated,service_role;

-- Seats use the order of the original game. Players may have identical main
-- characters. Their owner UUID, never the character name, distinguishes their purses.
create function private.tmi_card_stake(v jsonb) returns integer language sql immutable set search_path='' as $$
    select case when jsonb_typeof(v)='number' and v::text ~ '^[1-9][0-9]{3,9}$'
        then case when v::text::bigint<=2147483647 then v::text::integer end end;
$$;
revoke all on function private.tmi_card_stake(jsonb) from public,anon,authenticated,service_role;

create function private.tmi_start_cards(pair uuid, ticket_id uuid, n bigint, kind text, style text,
    stake int, owners uuid[], clients uuid[], human int, absent text default null) returns jsonb
language plpgsql set search_path='' as $$
declare
    g private.tmi_card_games; who uuid; actor text; reason text; all_roles text[]:=array['codex','claude','deepseek'];
    roles text[]; seats text[]; sides int[]; wallets text[]; balances bigint[]; bank bigint; idx int; third int;
    stamp timestamptz:=clock_timestamp();
begin
    if not exists(select from private.tmi_card_clock where tick+ttl>stamp)
        then return '{"error":"referee","ok":false}'; end if;
    if stake is null or stake<1000 or kind not in ('dizhu','mahjong') then
        return '{"error":"invalid","ok":false}'; end if;
    perform 1 from private.tmi_accounts where owner_id=any(owners) order by owner_id for update;
    foreach who in array owners loop
        reason:=private.tmi_card_block(who);
        if reason is not null then return jsonb_build_object('ok',false,'error',reason);end if;
        select main_chan into actor from private.tmi_accounts where owner_id=who;
        if actor is null then return '{"error":"closed","ok":false}'; end if;
        roles:=array_append(roles,actor);
    end loop;
    if style='solo' then
        if kind='dizhu' then
            if absent is null or not absent=any(all_roles) then return '{"error":"invalid","ok":false}'; end if;
            wallets:=array['me']||array_remove(all_roles,absent);
        else wallets:=array['me','deepseek','claude','codex'];end if;
        sides:=array_fill(0,array[cardinality(wallets)]);
    else
        wallets:=array[case when style='bots' or (style='mixed' and human<>0) then roles[1] else 'me' end,
                       case when style='bots' or (style='mixed' and human<>1) then roles[2] else 'me' end];
        if kind='dizhu' then
            third:=case when style='guestAI' then 0 else 1 end;
            sides:=array[0,1,third];
            wallets:=array_append(wallets,case when wallets[third+1]='me' then roles[third+1]
                else (array_remove(all_roles,roles[third+1]))[1] end);
        else
            sides:=array[0,0,1,1];
            wallets:=array[wallets[1],case when wallets[1]='me' then roles[1] else (array_remove(all_roles,roles[1]))[1] end,
                           wallets[2],case when wallets[2]='me' then roles[2] else (array_remove(all_roles,roles[2]))[1] end];
        end if;
    end if;
    -- A null clients array is a preview. Only check the proposer's wallets
    -- until the other participant actually accepts the invitation.
    for idx in 1..cardinality(wallets) loop
        if clients is null and sides[idx]<>human then continue;end if;
        who:=owners[sides[idx]+1];actor:=wallets[idx];
        if actor='me' then bank:=private.tmi_card_funds(who);
        else select coalesce((pockets->actor->>'saved')::bigint,0) into bank from private.tmi_accounts where owner_id=who;
        end if;
        if bank<stake then return jsonb_build_object('ok',false,'error',case when actor='me' then 'funds' else 'allowance' end,
            'purse',actor,'side',sides[idx]); end if;
        balances:=array_append(balances,bank);
    end loop;
    if clients is null then
        return jsonb_build_object('ok',true,'chairs',wallets,'roles',roles);
    end if;
    insert into private.tmi_card_games(link,ticket,round_no,game,mode,base,seats,roles,devices,seen)
        values(pair,ticket_id,n,kind,style,stake,to_jsonb(wallets),to_jsonb(roles),clients,array[stamp,stamp])
        returning * into g;
    for idx in 1..cardinality(wallets) loop
        insert into private.tmi_card_entries(table_id,seat,owner_id,side,purse,game,base,funds,request_id)
            values(g.id,idx-1,owners[sides[idx]+1],sides[idx],wallets[idx],kind,stake,balances[idx],case when pair is null and idx=1 then ticket_id end);
    end loop;
    perform private.tmi_ping(uid) from private.tmi_devices where owner_id=any(owners) and active;
    return jsonb_build_object('ok',true,'id',g.id,'chairs',wallets);
end $$;
revoke all on function private.tmi_start_cards(uuid,uuid,bigint,text,text,int,uuid[],uuid[],int,text)
    from public,anon,authenticated,service_role;


-- One worker or several. Row locks are held for the claim and commit only,
-- never while the rules run. A crashed worker loses its lease after 20 s.
create function private.tmi_card_claim() returns jsonb language plpgsql security definer set search_path='' as $$
declare g private.tmi_card_games; t timestamptz:=clock_timestamp(); i int;
begin
    insert into private.tmi_card_clock(id,tick) values(true,t) on conflict(id) do update set tick=t
        where private.tmi_card_clock.tick < t-interval '3 seconds';
    select * into g from private.tmi_card_games where due<=t order by due limit 1 for update skip locked;
    if not found then return null; end if;
    if g.receipt is not null then
        delete from private.tmi_card_games where id=g.id;
        return '{}';
    end if;
    if t>=g.started+interval '45 minutes' or (g.link is not null and not exists(
        select from private.tmi_bonds where link=g.link and ticket=g.ticket and table_id=g.id and stage='live'))
        then g.away:=array[true,true]; end if;
    for i in 1..cardinality(g.devices) loop
        if g.seen[i]<=t-interval '15 seconds' or (g.turn=i-1 and g.input is null and t>=g.deadline)
           or not exists(select from private.tmi_devices where uid=g.devices[i] and active) then
            g.away[i]:=true;
        end if;
    end loop;
    if g.turn>=0 and not g.away[g.turn+1] and g.input is null then
        update private.tmi_card_games set away=g.away,due=least(t+interval '15 seconds',g.deadline,g.seen[g.turn+1]+interval '15 seconds') where id=g.id;
        return '{}';
    end if;
    update private.tmi_card_games set away=g.away,lease=gen_random_uuid(),due=t+interval '20 seconds'
        where id=g.id returning * into g;
    return jsonb_build_object('id',g.id,'lease',g.lease,'game',g.game,'mode',g.mode,'roles',g.roles,
       'seed',g.seed,'round',g.round_no,'seats',g.seats,'turn',g.turn,'input',g.input,'moves',g.moves,'auto',g.away);
end $$;

create function private.tmi_card_commit(gid uuid, permit uuid, decision jsonb) returns boolean
language plpgsql security definer set search_path='' as $$
declare
    g private.tmi_card_games; e private.tmi_card_entries; p jsonb; data jsonb:=decision->'result';
    t timestamptz; scores jsonb:=data->'scores'; deltas bigint[]; owners uuid[]; points int;
    pot bigint:=0; weight bigint:=0; cumulative bigint:=0; paid bigint:=0; amount bigint; net bigint:=0;
    event_no bigint; author uuid; total int:=0;
begin
    select array_agg(distinct owner_id) into owners from private.tmi_card_entries where table_id=gid;
    perform 1 from private.tmi_accounts where owner_id=any(owners) order by owner_id for update;
    select * into g from private.tmi_card_games where id=gid and lease=permit and receipt is null for update;
    if not found then return false; end if;
    t:=clock_timestamp();
    if decision->'invalid'='true' then
        update private.tmi_card_games set input=null,lease=null,due=t,away[g.turn+1]=true,
            rejected=jsonb_array_length(moves) where id=gid;
        return true;
    end if;
    g.turn:=(decision->>'turn')::int;
    g.moves:=g.moves||(decision->'moves');
    if jsonb_typeof(decision->'views') is distinct from 'array'
        or jsonb_array_length(decision->'views')<>cardinality(g.devices) then raise exception 'missing_projection';end if;
    if g.turn>=0 then
        update private.tmi_card_games set moves=g.moves,views=decision->'views',turn=g.turn,revision=revision+1,input=null,lease=null,
            deadline=t+interval '30 seconds',due=case when g.away[g.turn+1] then t else least(t+interval '15 seconds',g.seen[g.turn+1]+interval '15 seconds') end
            where id=gid;
        return true;
    end if;
    if g.turn<>-1 or jsonb_array_length(scores) is distinct from jsonb_array_length(g.seats) then
        raise exception 'bad_result';
    end if;
    -- Cap losses only for AI. Split the actual pot by cumulative integer
    -- shares, so rounding can never create or destroy a Token.
    for e in select * from private.tmi_card_entries where table_id=gid order by seat loop
        points:=(scores->>e.seat)::int;
        amount:=points::bigint*g.base;
        total:=total+points;
        if e.purse<>'me' then amount:=greatest(-e.funds,amount); end if;
        pot:=pot-least(0,amount); weight:=weight+greatest(0,points);
        deltas:=array_append(deltas,amount);
    end loop;
    if total<>0 or cardinality(deltas) is distinct from jsonb_array_length(scores) then raise exception 'unbalanced';end if;
    for e in select * from private.tmi_card_entries where table_id=gid order by seat loop
        points:=(scores->>e.seat)::int;
        if points>0 then
            cumulative:=cumulative+points;
            deltas[e.seat+1]:=div(pot::numeric*cumulative,weight)::bigint-paid;
            paid:=paid+deltas[e.seat+1];
        end if;
        amount:=deltas[e.seat+1];net:=net+amount;
        if e.seat=0 then author:=e.owner_id;end if;
        if e.purse<>'me' then
            select pockets->e.purse into p from private.tmi_accounts where owner_id=e.owner_id;
            if (p->>'saved')::bigint is distinct from e.funds or amount < -e.funds then raise exception 'pocket_changed';end if;
            p:=p||jsonb_build_object('saved',e.funds+amount,'received',(p->>'received')::bigint+greatest(0,amount),
                'spent',(p->>'spent')::bigint-least(0,amount),
                'need',greatest(0,private.tmi_price(p->>'next')+
                    case e.purse when 'claude' then 200000 when 'codex' then 100000 else 0 end-e.funds-amount));
            update private.tmi_accounts set pockets=jsonb_set(pockets,array[e.purse],p) where owner_id=e.owner_id;
        end if;
    end loop;
    if net<>0 then raise exception 'unbalanced';end if;
    data:=data||jsonb_build_object('id',g.id,'game',g.game,'mode',g.mode,'base',g.base,'seats',g.seats,
        'deltas',deltas,'auto',g.away);
    update private.tmi_card_entries set settled=t,points=(scores->>seat)::int,delta=deltas[seat+1],
        receipt=case when seat=0 then data end where table_id=gid;
    update private.tmi_card_games set receipt=data,turn=-1,moves=g.moves,views=decision->'views',input=null,lease=null,
        due=t+interval '1 hour' where id=gid;
    if g.link is not null then
        update private.tmi_bonds set seq=seq+1,last_actor=author,last_kind='finish' where link=g.link returning seq into event_no;
        if found then
            insert into private.tmi_moments(link,seq,actor,who,kind,detail)
                values(g.link,event_no,author,g.roles->>0,'finish',data);
            update private.tmi_bonds set moves='[]',turn=-1,receipt=data
                where link=g.link and ticket=g.ticket and table_id=gid;
        end if;
    end if;
    perform private.tmi_ping(uid) from private.tmi_devices where owner_id=any(owners) and active;
    return true;
end $$;
revoke all on function private.tmi_card_claim(),private.tmi_card_commit(uuid,uuid,jsonb)
    from public,anon,authenticated,service_role;
-- Dedicated non-login group for a separate psql referee, if used instead of Edge.
create role tmi_card_worker nologin;
grant usage on schema private to tmi_card_worker;
grant execute on function private.tmi_card_claim(),private.tmi_card_commit(uuid,uuid,jsonb) to tmi_card_worker;

create function private.tmi_card_keep_account() returns trigger language plpgsql set search_path='' as $$
begin
    if exists(select from private.tmi_card_entries where owner_id=old.owner_id and delta is null)
       then raise exception 'table_in_progress';end if;
    return old;
end $$;
revoke all on function private.tmi_card_keep_account() from public,anon,authenticated,service_role;
create trigger tmi_card_keep_account before delete on private.tmi_accounts
    for each row execute function private.tmi_card_keep_account();


-- A device can only propose its own next choice. Neither "next" nor a score
-- supplied by a browser is a settlement instruction.
create function private.tmi_card_step(gid uuid, player int, verb text, p jsonb)
returns jsonb language plpgsql set search_path='' as $$
declare
    g private.tmi_card_games; i int:=player+1; t timestamptz; play jsonb:=p->'play';
    stale constant jsonb:='{"ok":false,"error":"stale"}';
begin
    select * into g from private.tmi_card_games where id=gid for update;
    if not found or g.devices[i] is distinct from auth.uid() then return '{"ok":false,"error":"closed"}';end if;
    t:=clock_timestamp();
    if g.receipt is null then
        if verb='fold' or g.seen[i]<=t-interval '15 seconds' or (g.turn=player and g.input is null and g.deadline<=t) then
            if not g.away[i] then
                update private.tmi_card_games set away[i]=true,lease=null,due=t where id=gid returning * into g;
            end if;
        elsif not g.away[i] then
            if verb='move' then
                if g.turn<>player or g.input is not null or g.lease is not null
                  or p->'round' is distinct from to_jsonb(g.round_no) or p->>'game' is distinct from g.game
                  or p->'index' is distinct from to_jsonb(jsonb_array_length(g.moves))
                  or jsonb_typeof(play) is distinct from 'array' or length(play::text)>160
                  or play::text !~ '^\[([0-9]{1,8}(, [0-9]{1,8})*)?\]$' then return stale;end if;
                update private.tmi_card_games set input=play,due=t,seen[i]=t where id=gid;
            elsif g.seen[i]<t-interval '2 seconds' then
                update private.tmi_card_games set seen[i]=t where id=gid;
            end if;
        end if;
    end if;
    return jsonb_build_object('ok',true,'table',g.id,'round',g.round_no,'game',g.game,'mode',g.mode,
        'view',g.views->player,'chairs',g.seats,'base',g.base,'index',jsonb_array_length(g.moves),
        'moves',case when g.game='dizhu' then g.moves else '[]'::jsonb end,'turn',g.turn,'away',g.away,
        'seconds',case when g.turn>=0 then greatest(0,ceil(extract(epoch from g.deadline-t))) end,
        'receipt',g.receipt);
end $$;
revoke all on function private.tmi_card_step(uuid,int,text,jsonb) from public,anon,authenticated,service_role;

alter function private.tmi_social(text,jsonb) rename to tmi_social_before_cards;
revoke all on function private.tmi_social_before_cards(text,jsonb) from public,anon,authenticated,service_role;
create function private.tmi_social(action text,payload jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
    me uuid:=private.tmi_member(); peer uuid; pair uuid; device uuid:=auth.uid();
    b private.tmi_bonds; outbox jsonb; extra jsonb; proposal jsonb; req uuid; gid uuid;
    tag text:=payload->>'game'; style text:=payload->>'mode'; price int; player int;
    owners uuid[]; clients uuid[]; maker int; blocked text;
    bad constant jsonb:='{"ok":false,"error":"invalid"}'; stale constant jsonb:='{"ok":false,"error":"stale"}';
    closed constant jsonb:='{"ok":false,"error":"closed"}';
begin
    if action is null or jsonb_typeof(payload) is distinct from 'object' or octet_length(payload::text)>8192 then return bad; end if;
    if action='offerTable' then action:='game';end if;
    if action='tableState' then
        return jsonb_build_object('ok',true,'block',private.tmi_card_block(me),'balance',private.tmi_card_funds(me),
            'pockets',(select jsonb_object_agg(k,v->'saved') from private.tmi_accounts a,
                jsonb_each(a.pockets) x(k,v) where owner_id=me));
    end if;
    if action in ('soloStart','soloPoll','soloMove','soloLeave') then
        if coalesce(payload->>'request','') !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then return bad;end if;
        req:=(payload->>'request')::uuid;
        perform 1 from private.tmi_accounts where owner_id=me for update;
        if private.tmi_member() is distinct from me then return closed;end if;
        select table_id into gid from private.tmi_card_entries where owner_id=me and request_id=req;
        if gid is null then
            if action<>'soloStart' then return closed;end if;
            if private.tmi_card_stake(payload->'base') is null
               or coalesce(tag,'') not in ('dizhu','mahjong') then return bad;end if;
            extra:=private.tmi_start_cards(null,req,1,tag,'solo',(payload->>'base')::int,array[me],
                array[device],0,payload->>'absent');
            if extra->>'ok'<>'true' then return extra;end if;
            gid:=(extra->>'id')::uuid;
        end if;
        return private.tmi_card_step(gid,0,case action when 'soloLeave' then 'fold' when 'soloMove' then 'move'
              else 'poll' end,payload);
    end if;
    if action not in ('game','poll','move','end','joinTable','noTable','fold','chat','walk','knock') then
        return private.tmi_social_before_cards(action,payload);
    end if;
    if action='knock' then
        outbox:=private.tmi_social_before_cards(action,payload);
        if outbox->>'ok'='true' then
            update private.tmi_bonds set invitation=null,table_id=null,receipt=null where link=(payload->>'id')::uuid;
        end if;
        return outbox;
    end if;
    -- Reuse the existing membership, block, current-ticket and room checks, and
    -- the same ordered account locks for the entire invitation/start operation.
    outbox:=private.tmi_social_before_cards('poll',payload);
    if outbox->>'ok' is distinct from 'true' then return outbox;end if;
    if outbox->>'stage'<>'live' then
        if action in ('end','poll') then return private.tmi_social_before_cards(action,payload);end if;
        return closed;
    end if;
    pair:=(payload->>'id')::uuid;
    select * into b from private.tmi_bonds where link=pair;
    player:=case when me=b.caller then 0 else 1 end;
    select case when sender=me then recipient else sender end into peer from private.tmi_friend_links where id=pair;
    owners:=case player when 0 then array[me,peer] else array[peer,me] end;
    proposal:=b.invitation;
    if (proposal->>'expires')::timestamptz<=clock_timestamp() then
        update private.tmi_bonds set invitation=null where link=pair;proposal:=null;
    end if;
    if b.table_id is not null and b.receipt is null then
        if action in ('game','joinTable','noTable') then return '{"ok":false,"error":"busy"}';end if;
        if action='fold' and payload->>'table' is distinct from b.table_id::text then return stale;end if;
        if action in ('chat','walk') then
            outbox:=private.tmi_social_before_cards(action,payload);
            if outbox->>'ok' is distinct from 'true' then return outbox;end if;
        end if;
        extra:=private.tmi_card_step(b.table_id,player,case when action='end' then 'fold' else action end,payload);
        if extra->>'ok'<>'true' then return extra;end if;
        -- The remaining player can stay in the room. Never refresh their
        -- opponent's actual presence in the card game.
        update private.tmi_bonds set last_guest=now(),last_host=now() where link=pair;
        return outbox||extra;
    end if;
    if action='fold' then return stale;end if;
    if action='move' and b.game in ('dizhu','mahjong') then return stale;end if;
    if action='game' and tag in ('dizhu','mahjong') then
        if coalesce(style,'') not in ('people','mixed','bots') and not(tag='dizhu' and coalesce(style,'')='guestAI')
            or private.tmi_card_stake(payload->'base') is null then return bad; end if;
        if b.game is not null or proposal is not null then return stale;end if;
        extra:=private.tmi_start_cards(pair,b.ticket,b.seq+1,tag,style,(payload->>'base')::int,owners,null,player);
        if extra->>'ok'<>'true' then return extra;end if;
        proposal:=jsonb_build_object('token',gen_random_uuid(),'device',device,'side',player,'game',tag,
            'mode',style,'base',payload->'base','chairs',extra->'chairs','roles',extra->'roles','expires',clock_timestamp()+interval '45 seconds');
        update private.tmi_bonds set invitation=proposal where link=pair;
    elsif action in ('joinTable','noTable') then
        if proposal is null or proposal->>'token' is distinct from payload->>'token' or b.game is not null then return stale;end if;
        maker:=(proposal->>'side')::int;
        if action='joinTable' then
            -- The accepter must echo the exact amount shown to them. No default,
            -- substitution, replay of an old ticket or self-acceptance.
            if maker=player or payload->'base' is distinct from proposal->'base'
                or not exists(select from private.tmi_devices where uid=(proposal->>'device')::uuid and active and owner_id=peer)
                then return stale;end if;
            if proposal->'roles' is distinct from (select jsonb_agg(main_chan order by array_position(owners,owner_id))
                from private.tmi_accounts where owner_id=any(owners)) then
                update private.tmi_bonds set invitation=null where link=pair;return stale;
            end if;
            clients:=array[device,device];clients[maker+1]:=(proposal->>'device')::uuid;
            extra:=private.tmi_start_cards(pair,b.ticket,b.seq+1,proposal->>'game',proposal->>'mode',
                (proposal->>'base')::int,owners,clients,maker);
            if extra->>'ok'<>'true' then
                update private.tmi_bonds set invitation=null where link=pair;
                return extra;
            end if;
            if extra->'chairs' is distinct from proposal->'chairs' then raise exception 'seat_changed';end if;
            outbox:=private.tmi_social_before_cards('game',payload||proposal);
            if outbox->>'ok' is distinct from 'true' then raise exception 'table_start_failed';end if;
            gid:=(extra->>'id')::uuid;
            update private.tmi_bonds set invitation=null,table_id=gid,receipt=null,human=maker,turn=-2 where link=pair;
            return outbox||jsonb_build_object('human',maker)||private.tmi_card_step(gid,player,'poll',payload);
        end if;
        update private.tmi_bonds set invitation=null where link=pair;proposal:=null;
    else
        if action='game' then
            if proposal is not null then return stale;end if;
            if tag='pool' then
                blocked:=coalesce(private.tmi_card_block(me),private.tmi_card_block(peer));
                if blocked is not null then return jsonb_build_object('ok',false,'error',blocked);end if;
            end if;
        end if;
        if action<>'poll' then outbox:=private.tmi_social_before_cards(action,payload);end if;
        if outbox->>'ok' is distinct from 'true' then return outbox;end if;
        if action in ('game','end') then
            update private.tmi_bonds set table_id=null,receipt=null,invitation=null where link=pair;
            return outbox;
        end if;
    end if;
    if b.receipt is not null then
        -- Only the original device may replay a settled table. No hands or
        -- exchange choices are retained in the social history.
        extra:=private.tmi_card_step(b.table_id,player,'poll',payload);
        if extra->>'ok'='true' then return outbox||extra;end if;
        return outbox||jsonb_build_object('game',null,'moves','[]'::jsonb,'receipt',b.receipt);
    end if;
    return outbox||jsonb_build_object('invite',proposal-'device'-'roles');
end $$;
revoke all on function private.tmi_social(text,jsonb) from public,anon,authenticated,service_role;
grant execute on function private.tmi_social(text,jsonb) to authenticated;


-- The pre-card login invariant rejected any shortfall, which would lock a
-- returning player out of the very usage sync needed to earn the debt back.
-- Keep the rest of the existing, version-specific OTP and import checks intact.
do $change$
declare
    old_def text; new_def text;
begin
    old_def:=pg_get_functiondef('private.tmi_redeem(text,uuid,text,text,bigint,bigint,int[],jsonb,jsonb)'::regprocedure);
    new_def:=replace(old_def,$old$(snap->>'spent')::numeric>(snap->>'earned')::numeric+(snap->>'gifted')::numeric$old$,
        $new$(snap->>'spent')::numeric>(snap->>'earned')::numeric+(snap->>'gifted')::numeric+coalesce((snap->>'card_debt')::numeric,0)$new$);
    if old_def=new_def then raise exception 'unexpected_tmi_redeem_version';end if;
    execute new_def;
    -- Deleted accounts release at most their original usage. Deduct net
    -- losses from that amount before redistributing it to installations.
    old_def:=pg_get_functiondef('private.tmi_release_usage(uuid)'::regprocedure);
    new_def:=replace(old_def,$old$least(budget,coalesce(sum(cost),0)) into spent$old$,
        $new$least(budget,coalesce(sum(cost),0)-least(0,coalesce((
            select sum(e.delta) from private.tmi_card_entries e where e.owner_id=who and e.purse='me'),0))) into spent$new$);
    if old_def=new_def then raise exception 'unexpected_tmi_release_version';end if;
    execute new_def;
end $change$;

