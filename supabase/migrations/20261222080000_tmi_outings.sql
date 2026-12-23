-- One live outing per owner. No authority over the player wallet, real game
-- seats, leaderboard or any other account. Keep a bounded receipt book.
create table private.tmi_outings (
    owner_id uuid primary key references private.tmi_accounts(owner_id) on delete cascade,
    trip jsonb,
    receipts jsonb not null default '[]',
    ready_at bigint not null default 0,
    credit jsonb not null default '{"claude":0,"codex":0,"deepseek":0}',
    spent_at jsonb not null default '{}'
);
alter table private.tmi_outings enable row level security;
revoke all on private.tmi_outings from public,anon,authenticated,service_role;

-- No caller supplies a stake, a face, a score or a time. Roll two dice per
-- seat and break ties at random. Only seat zero belongs to a real purse.
create function private.tmi_outing_scores(kind text,lord int) returns int[]
language plpgsql volatile set search_path='' as $$
declare
    seats int:=case when kind='dizhu' then 3 else 4 end;
    ranked int[]; unit int:=100*(1+floor(random()*4)::int); result int[];
begin
    select array_agg(i order by floor(random()*6)+floor(random()*6),random())
      into ranked from generate_series(1,seats) as x(i);
    if kind='dizhu' then
        if ranked[1]=lord+1 or (ranked[2]=lord+1 and random()<.5) then unit:=-unit; end if;
        result:=array_fill(-unit,array[3]);
        result[lord+1]:=2*unit;
    elsif random()<.5 then
        result:=array_fill(-unit,array[4]);
        result[ranked[4]]:=3*unit;
    else
        result:=array_fill(0,array[4]);
        result[ranked[1]]:=-unit;
        result[ranked[4]]:=unit;
    end if;
    return result;
end $$;
revoke all on function private.tmi_outing_scores(text,int) from public,anon,authenticated,service_role;

create function private.tmi_outing(action text, actor text, ticket uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
    me uuid:=private.tmi_member(); ledger private.tmi_outings;
    purses jsonb; p jsonb; person text; k text; jobs text[]; opts text[]; prev text;
    at_s bigint; duration int; others int[]; wallet bigint; used bigint; available bigint;
    changed boolean:=false; paid boolean:=false; early boolean; busy text;
    delta int:=0; scores int[]:='{}'; item text; reserve int;
begin
    if me is null or not coalesce(
        (action='state' and actor is null and ticket is null) or
        (action='go' and actor in ('claude','codex','deepseek') and ticket is not null) or
        (action='recall' and actor is null and ticket is not null),false)
    then return '{"ok":false,"error":"invalid"}'; end if;
    select pockets into purses from private.tmi_accounts where owner_id=me for update;
    if not found or private.tmi_member() is distinct from me then raise exception 'device_removed'; end if;
    at_s:=floor(extract(epoch from clock_timestamp()))::bigint;
    busy:=private.tmi_card_block(me);
    select * into ledger from private.tmi_outings where owner_id=me;
    if not found then
        insert into private.tmi_outings(owner_id) values(me) returning * into ledger;
    end if;
    -- Treat purchases and real games since the last receipt as spending city
    -- earnings first. Transfers into the purse can never refill this allowance.
    foreach person in array array['claude','codex','deepseek'] loop
        p:=purses->person;
        wallet:=coalesce((p->>'saved')::bigint,0);
        used:=coalesce((p->>'spent')::bigint,0);
        available:=least(wallet,greatest(0,(ledger.credit->>person)::bigint-
            greatest(0,used-coalesce((ledger.spent_at->>person)::bigint,0))));
        ledger.credit:=jsonb_set(ledger.credit,array[person],to_jsonb(available));
        ledger.spent_at:=jsonb_set(ledger.spent_at,array[person],to_jsonb(used));
    end loop;
    if ledger.trip is not null then
        early:=at_s<(ledger.trip->>'end')::bigint;
        if (early and action='recall' and ticket::text=ledger.trip->>'id')
           or (not early and busy is distinct from 'busy') then
            person:=ledger.trip->>'who';
            k:=ledger.trip->>'kind';
            available:=(ledger.credit->>person)::bigint;
            if early then
                ledger.trip:=ledger.trip||jsonb_build_object('end',at_s);
            elsif (k in ('dizhu','mahjong') and (available<1200 or busy='debt')) or (k='cafe' and available<300) then
                ledger.trip:=ledger.trip||jsonb_build_object('kind','walk','peers',jsonb_build_array(ledger.trip#>'{peers,0}'));
            elsif k in ('dizhu','mahjong') then
                scores:=private.tmi_outing_scores(k,(ledger.trip->>'landlord')::int);
                delta:=scores[1];
            elsif k='cafe' then delta:=-100*(1+floor(random()*3)::int);
            elsif k in ('market','studio','books') then delta:=100*(12+floor(random()*21)::int);
            end if;
            if delta<>0 then
                if delta < -available then raise exception 'insufficient_city_funds'; end if;
                item:=case person when 'claude' then 'book' when 'codex' then 'coffee' else 'fruit' end;
                reserve:=case person when 'claude' then 200000 when 'codex' then 100000 else 0 end;
                p:=coalesce(purses->person,jsonb_build_object('saved',0,'received',0,'spent',0,'bought',0,
                    'items','{}'::jsonb,'last','save','next',item,'gifts',0,'affection',0,'to_bonus',1));
                wallet:=(p->>'saved')::bigint+delta;
                used:=(ledger.spent_at->>person)::bigint-least(delta,0);
                p:=p||jsonb_build_object('saved',wallet,'spent',used,
                    'received',(p->>'received')::bigint+greatest(0,delta),
                    'need',greatest(0,private.tmi_price(p->>'next')+reserve-wallet));
                update private.tmi_accounts set pockets=jsonb_set(purses,array[person],p) where owner_id=me;
                ledger.credit:=jsonb_set(ledger.credit,array[person],to_jsonb(available+delta));
                ledger.spent_at:=jsonb_set(ledger.spent_at,array[person],to_jsonb(used));
                perform private.tmi_ping(uid) from private.tmi_devices where owner_id=me and active;
                paid:=true;
            end if;
            ledger.receipts:=jsonb_build_array(ledger.trip||jsonb_build_object(
                'delta',delta,'scores',scores,'recalled',early))||(ledger.receipts-19);
            ledger.ready_at:=(ledger.trip->>'end')::bigint+60*(30+floor(random()*41)::int);
            ledger.trip:=null;
            changed:=true;
        end if;
    elsif action='go' and busy is null and at_s>=ledger.ready_at
        and not ledger.receipts @> jsonb_build_array(jsonb_build_object('id',ticket)) then
        jobs:=array['market'];
        if exists(select from private.tmi_purchases h where h.owner_id=me and h.item in ('house1','house2','house3')) then
            jobs:=array_append(jobs,'studio');
        end if;
        if exists(select from private.tmi_purchases h where h.owner_id=me and h.item in ('house2','house3')) then
            jobs:=array_append(jobs,'books');
        end if;
        opts:=array_fill(jobs[1+floor(random()*cardinality(jobs))::int],array[4])||array['walk'];
        available:=(ledger.credit->>actor)::bigint;
        if available>=300 then opts:=array_append(opts,'cafe'); end if;
        if available>=1200 then
            opts:=opts||array['dizhu','dizhu','mahjong','mahjong'];
            select x->>'kind' into prev from jsonb_array_elements(ledger.receipts) x where x->>'who'=actor limit 1;
            opts:=array_remove(opts,prev);
        end if;
        k:=opts[1+floor(random()*cardinality(opts))::int];
        duration:=case k when 'dizhu' then 8+floor(random()*8)::int when 'mahjong' then 13+floor(random()*10)::int
            when 'walk' then 4+floor(random()*6)::int when 'cafe' then 5+floor(random()*6)::int
            else 8+floor(random()*11)::int end;
        others:=array(select i from generate_series(0,9) x(i) order by random()
            limit case k when 'dizhu' then 2 when 'mahjong' then 3 else 1 end);
        ledger.trip:=jsonb_build_object('id',ticket,'who',actor,'kind',k,'start',at_s,'end',at_s+60*duration,
            'variant',floor(random()*100)::int,'landlord',floor(random()*3)::int,'peers',others);
        changed:=true;
    end if;
    if changed then
        update private.tmi_outings set trip=ledger.trip, receipts=ledger.receipts, ready_at=ledger.ready_at,
            credit=ledger.credit, spent_at=ledger.spent_at where owner_id=me;
    end if;
    return jsonb_build_object('ok',true,'paid',paid,'now',at_s,'active',ledger.trip,'history',ledger.receipts,
        'balances',ledger.credit,'next',ledger.ready_at,'block',busy);
end $$;
create function public.tmi_outing(action text,actor text,ticket uuid) returns jsonb
language sql security invoker set search_path='' as $$select private.tmi_outing($1,$2,$3)$$;
revoke all on function private.tmi_outing(text,text,uuid),public.tmi_outing(text,text,uuid)
    from public,anon,authenticated,service_role;
grant execute on function private.tmi_outing(text,text,uuid),public.tmi_outing(text,text,uuid) to authenticated;

-- Enabling the RPC is an explicit server capability. Old servers keep local
-- simulations separate and clients never submit their history or earnings.
alter function private.tmi_snapshot(uuid,uuid) rename to tmi_snapshot_before_outings;
create function private.tmi_snapshot(who uuid,device_uid uuid) returns jsonb
language sql stable security definer set search_path='' as $$
    select private.tmi_snapshot_before_outings($1,$2)||'{"outings":true}'::jsonb
$$;
revoke all on function private.tmi_snapshot_before_outings(uuid,uuid),private.tmi_snapshot(uuid,uuid)
    from public,anon,authenticated,service_role;
