-- A private, revocable address book. No new leaderboard or wallet fields.
alter table private.tmi_accounts add column friend_face smallint not null default 0 check(friend_face between 0 and 23);
alter table private.tmi_visit_rooms
    add column publisher uuid,
    add column lease uuid,
    add column lease_until timestamptz,
    add column lease_seq bigint,
    add column purpose text,
    add column allowance_day date,
    add column used int not null default 0,
    add column next_visit timestamptz,
    add column seen bigint not null default 0;
-- Existing room previews did not grant permission to run models.
update private.tmi_visit_rooms set room=null,notes=false,rev=gen_random_uuid();

create table private.tmi_bonds (
    link uuid primary key references private.tmi_friend_links on delete cascade,
    seq bigint not null default 0,
    warmth smallint not null default 0,
    cold boolean not null default false,
    tried date, offer uuid, last_actor uuid, last_kind text,
    caller uuid, ticket uuid, stage text, expires timestamptz, room jsonb,
    last_ring timestamptz, moves jsonb not null default '[]',
    turn int not null default -1, game text, mode text, round_no bigint, human int,
    last_guest timestamptz, last_host timestamptz, guest_spot jsonb, host_spot jsonb
);
create table private.tmi_moments (
    link uuid references private.tmi_friend_links on delete cascade,
    seq bigint not null, actor uuid not null, who text not null, kind text not null,
    detail jsonb not null, sent timestamptz default clock_timestamp() not null,
    primary key(link,seq)
);
-- Old, non-retracted mail remains readable and removable, but is never model input.
insert into private.tmi_moments(link,seq,actor,who,kind,detail,sent)
    select link,row_number() over(partition by link order by sent_at,sender,delivery),
        sender,who,'legacy',jsonb_build_object('delivery',delivery,'text',coalesce(content->>'text',''),
            'lines',coalesce(content->'lines','[]'::jsonb),'gift',case when kind='ink' then '' else kind end),sent_at
    from private.tmi_visit_mail where content is not null;
insert into private.tmi_bonds(link,seq,last_actor,last_kind)
    select distinct on (link) link,seq,actor,kind from private.tmi_moments order by link,seq desc;
create index tmi_memories on private.tmi_moments(link,seq desc)
    where kind in ('visit','reply','quarrel','peace','offer','refuse') and not detail?'removed';
alter table private.tmi_bonds enable row level security;
alter table private.tmi_moments enable row level security;
revoke all on private.tmi_bonds,private.tmi_moments from public,anon,authenticated,service_role;

create or replace function private.tmi_friend_card(c private.tmi_friend_cards)
returns jsonb language sql stable set search_path='' as $$
    select jsonb_build_object('social',c.social_id,'name',c.nickname,'badge',c.badge,'interest',c.interest,'rev',c.rev,
        'face',a.friend_face,'who',a.main_chan) from private.tmi_accounts a where a.owner_id=c.owner_id;
$$;
-- A human call, chat or game must not swallow the last unanswered AI visit.
create function private.tmi_pending_visit(pair uuid, me uuid, seen bigint) returns boolean
language sql stable set search_path='' as $$
    select coalesce((select actor<>me and kind in ('visit','reply') from private.tmi_moments
        where link=pair and seq>seen and kind in ('visit','reply','quarrel','peace','offer','refuse')
        and not detail?'removed' order by seq desc limit 1),false);
$$;
revoke all on function private.tmi_pending_visit(uuid,uuid,bigint) from public,anon,authenticated,service_role;

create or replace function private.tmi_friend_activity(pair uuid, me uuid)
returns jsonb language sql stable set search_path='' as $$
    select jsonb_build_object('open',r.room is not null,'rev',coalesce(r.rev::text,''),
        'mine',coalesce(r.publisher=auth.uid(),false),'peerOpen',v.room is not null,
        'due',coalesce((b.stage is null or b.expires<=now()) and coalesce(r.lease_until<=now(),true) and
            case when b.cold then b.offer is not null and b.offer<>me else
                (r.allowance_day is distinct from (now() at time zone 'UTC')::date or r.used<2)
                and (coalesce(r.next_visit<=now(),true) or
                     private.tmi_pending_visit(p.id,me,r.seen)) end,false),
        'warmth',coalesce(b.warmth,0),'cold',coalesce(b.cold,false),
        'tried',coalesce(b.tried=(now() at time zone 'UTC')::date,false),
        'offer',case when b.offer is null then '' when b.offer=me then 'sent' else 'received' end,
        'seq',coalesce(b.seq,0),'last',b.last_kind,'atLast',floor(extract(epoch from m.sent))::bigint,
        'incoming',case when b.caller<>me and b.stage='ring' and b.expires>now() then b.ticket end)
    from (values(pair)) p(id)
    left join private.tmi_visit_rooms r on r.link=p.id and r.host=me
    left join private.tmi_visit_rooms v on v.link=p.id and v.host<>me
    left join private.tmi_bonds b on b.link=p.id
    left join private.tmi_moments m on m.link=p.id and m.seq=b.seq;
$$;

-- Retire all direct room and manual gift endpoints. Preserve old mail for its owners.
alter function private.tmi_visits(text,jsonb) rename to tmi_old_visits;
revoke all on function private.tmi_old_visits(text,jsonb) from public,anon,authenticated,service_role;
create function private.tmi_visits(action text,payload jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb;
begin
    if action in ('display','inbox','erase','archive','place','report') then
        result:=private.tmi_old_visits(action,payload);
        if action='erase' and result->>'ok'='true' then
            update private.tmi_moments set detail='{"removed":true}'
                where link=(payload->>'id')::uuid and detail->>'delivery'=payload->>'delivery'
                    and (actor=private.tmi_member())=(payload->>'outgoing')::boolean;
            -- An in-flight draft may have read this letter. Discard its lease too.
            update private.tmi_visit_rooms set lease=null,lease_until=null
                where link=(payload->>'id')::uuid and lease is not null;
        end if;
        return result;
    end if;
    return '{"ok":false,"error":"closed"}';
end $$;
create or replace function public.tmi_visits(action text,payload jsonb) returns jsonb
language sql security invoker set search_path='' as $$select private.tmi_visits($1,$2);$$;
revoke all on function private.tmi_visits(text,jsonb) from public,anon,authenticated,service_role;
grant execute on function private.tmi_visits(text,jsonb) to authenticated;

create function private.tmi_today_log(pair uuid,me uuid,prior bigint,lim int) returns jsonb
language sql stable set search_path='' as $$
    select coalesce(jsonb_agg(jsonb_build_object('seq',seq,'outgoing',actor=me,'who',who,'kind',kind,
        'body',detail,'at',floor(extract(epoch from sent))::bigint) order by seq desc),'[]'::jsonb)
    from (select * from private.tmi_moments where link=pair and (prior=0 or seq<prior)
        order by seq desc limit lim) x;
$$;
revoke all on function private.tmi_today_log(uuid,uuid,bigint,int) from public,anon,authenticated,service_role;

-- Look back past a busy chat without sending a full transcript to either model.
create function private.tmi_recall(pair uuid,me uuid,latest bigint) returns jsonb
language sql stable set search_path='' as $$
    select coalesce(jsonb_agg(jsonb_build_object('outgoing',actor=me,'who',who,'kind',kind,
        'body',detail-'lines','at',floor(extract(epoch from sent))::bigint) order by seq desc),'[]'::jsonb)
    from (select distinct on (day) * from (
        select *, (sent at time zone 'UTC')::date as day from private.tmi_moments
        where link=pair and seq<=latest-12 and kind in ('visit','reply','quarrel','peace','offer','refuse')
            and not detail?'removed' order by seq desc limit 120
        ) recent order by day desc,seq desc limit 12) notes;
$$;
revoke all on function private.tmi_recall(uuid,uuid,bigint) from public,anon,authenticated,service_role;

create function private.tmi_social(action text,payload jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
<<job>>
declare
    me uuid:=private.tmi_member(); peer uuid; pair uuid; device uuid:=auth.uid();
    b private.tmi_bonds; r private.tmi_visit_rooms; v private.tmi_visit_rooms;
    t timestamptz; today date; chan text; theirs text; target text;
    ok constant jsonb:='{"ok":true}'; bad constant jsonb:='{"ok":false,"error":"invalid"}';
    closed constant jsonb:='{"ok":false,"error":"closed"}'; stale constant jsonb:='{"ok":false,"error":"stale"}';
    wait constant jsonb:='{"ok":false,"error":"rate"}';
    house jsonb:=payload->'room'; note jsonb:=payload->'body'; purpose text:=payload->>'purpose';
    typ text; message text; incoming jsonb;
    is_guest boolean; new_event boolean:=true;
begin
    if action is null or jsonb_typeof(payload) is distinct from 'object' or octet_length(payload::text)>8192 then return bad; end if;
    if action='portrait' then
        if payload ? 'face' then
            if coalesce((payload->'face')::text,'') !~ '^([0-9]|1[0-9]|2[0-3])$' then return bad; end if;
            update private.tmi_accounts set friend_face=(payload->>'face')::int where owner_id=me;
        end if;
        return ok||jsonb_build_object('face',(select friend_face from private.tmi_accounts where owner_id=me));
    end if;
    if action='bell' then
        update private.tmi_bonds b1 set stage=null,room=null,moves='[]',expires=null,guest_spot=null,host_spot=null
            from private.tmi_friend_links l where l.id=b1.link and me in (l.sender,l.recipient)
            and b1.stage is not null and b1.expires<=now();

        select jsonb_build_object('id',l.id,'ticket',b1.ticket,'card',private.tmi_friend_card(c)) into incoming
            from private.tmi_bonds b1 join private.tmi_friend_links l on l.id=b1.link
            join private.tmi_friend_cards c on c.owner_id=b1.caller
            where me in (l.sender,l.recipient) and l.accepted_at is not null and b1.caller<>me
                and b1.expires>clock_timestamp() and b1.stage='ring' and not b1.cold limit 1;
        return ok||jsonb_build_object('ring',incoming);
    end if;
    if coalesce(payload->>'id','') !~ '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then return bad; end if;
    pair:=(payload->>'id')::uuid;
    select case when sender=me then recipient else sender end into peer from private.tmi_friend_links
        where id=pair and me in (sender,recipient) and accepted_at is not null;
    if peer is null then return closed; end if;
    perform 1 from private.tmi_accounts where owner_id in (me,peer) order by owner_id for update;
    if private.tmi_member() is distinct from me then raise exception 'device_removed'; end if;
    if not exists(select 1 from private.tmi_friend_links where id=pair and accepted_at is not null
            and me in (sender,recipient) and peer in (sender,recipient))
        or exists(select 1 from private.tmi_friend_blocks where (actor=me and other=peer) or (actor=peer and other=me))
        then return closed; end if;
    t:=clock_timestamp(); today:=(t at time zone 'UTC')::date;
    select main_chan into chan from private.tmi_accounts where owner_id=me;
    select a.main_chan,c.nickname into theirs,target from private.tmi_accounts a join private.tmi_friend_cards c using(owner_id)
        where a.owner_id=peer;
    insert into private.tmi_bonds(link) values(pair) on conflict do nothing;
    select * into b from private.tmi_bonds where link=pair;
    select * into r from private.tmi_visit_rooms where link=pair and host=me;
    select * into v from private.tmi_visit_rooms where link=pair and host=peer;
    if b.expires<=t or (b.stage='live' and least(b.last_host,b.last_guest)<t-interval '40 seconds') then
        update private.tmi_bonds set stage=null,room=null,moves='[]',expires=null,guest_spot=null,host_spot=null where link=pair returning * into b;
    end if;
    if action='history' then
        if coalesce((payload->'before')::text,'') !~ '^[0-9]{1,16}$' then return bad; end if;
        return ok||private.tmi_friend_activity(pair,me)||jsonb_build_object(
            'placed',coalesce((select jsonb_agg(delivery) from private.tmi_visit_mail where link=pair and sender=peer and placed),'[]'),
            'events',private.tmi_today_log(pair,me,(payload->>'before')::bigint,60),'who',theirs);
    end if;
    if action='door' or action='accept' then
        if house is distinct from 'null'::jsonb then
            if (house<>'{"tier":3,"art":[],"pieces":{}}' and not private.tmi_room_valid(house)) or (house->>'tier'<>'0' and not exists(
                select 1 from private.tmi_purchases where owner_id=me and item='house'||(house->>'tier'))) then return bad; end if;
        elsif action='accept' then return bad;
        else house:=null; end if;
    end if;
    if action='door' then
        if coalesce(r.rev::text,'') is distinct from payload->>'rev' then return stale; end if;
        if house is not null and r.room=house and r.publisher=device then return ok; end if;
        insert into private.tmi_visit_rooms(link,host,publisher,room,notes)
            values(pair,me,device,house,house is not null)
            on conflict(link,host) do update set room=excluded.room,notes=excluded.notes,rev=excluded.rev,
                publisher=device,lease=null,lease_until=null;
        update private.tmi_visit_rooms set lease=null,lease_until=null where link=pair;
        if house is null then
            update private.tmi_bonds set stage=null,room=null,moves='[]',expires=null,guest_spot=null,host_spot=null,offer=null where link=pair;
        end if;
        return ok||private.tmi_friend_activity(pair,me);
    end if;
    if action='claim' then
        if r.room is null or r.publisher is distinct from device or v.room is null or b.stage is not null
            or r.lease_until>t or v.lease_until>t then return closed; end if;
        if purpose='talk' then
            if not b.cold or b.tried=today or b.offer is not null then return wait; end if;
            update private.tmi_bonds set tried=today where link=pair;
        elsif purpose='auto' then
            if b.cold then
                if b.offer is distinct from peer then return closed; end if;
                purpose:='answer';
            elsif r.allowance_day=today and r.used>=2 then return wait;
            elsif private.tmi_pending_visit(pair,me,r.seen) then purpose:='reply';
            elsif r.next_visit>t then return wait;
            else purpose:='visit'; end if;
        else return bad; end if;
        update private.tmi_visit_rooms set lease=gen_random_uuid(),lease_until=t+interval '150 seconds',
            lease_seq=b.seq,purpose=job.purpose,seen=b.seq,
            used=case when job.purpose in ('talk','answer') then used when allowance_day=today then used+1 else 1 end,
            allowance_day=case when job.purpose in ('talk','answer') then allowance_day else today end,
            next_visit=t+interval '8 hours'
            where link=pair and host=me returning * into r;
        return ok||jsonb_build_object('lease',r.lease,'purpose',purpose,'name',target,'who',theirs,'self',chan,
            'room',case when b.cold then null else v.room end,'warmth',b.warmth,
            'events',private.tmi_today_log(pair,me,0,12)||private.tmi_recall(pair,me,b.seq));
    end if;
    if action='finish' then
        if r.lease is null or r.lease::text is distinct from payload->>'lease' or r.lease_until<t or r.lease_seq<>b.seq
            or r.publisher<>device or r.room is null or v.room is null or b.stage is not null
            or chan is distinct from payload->>'who' or theirs is distinct from payload->>'peer' then return stale; end if;
        if note is null or jsonb_typeof(note)<>'object' or note-array['text','lines','gift','mood','decision']::text[]<>'{}'
            or not private.tmi_ink_valid(note->'lines') or jsonb_typeof(note->'text') is distinct from 'string'
            or coalesce(note->>'gift','?') not in ('','stamp','flower','star','leaf','coffee')
            or coalesce(note->>'decision','?') not in ('stay','close','agree','refuse','skip')
            or coalesce((note->'mood')::text,'') not in ('-1','0','1') then return bad; end if;
        message:=note->>'text';
        if length(message)>160 or message ~* '[[:cntrl:]]|://|www[.]|mailto:|[a-z0-9-]+[.][a-z]{2,}|[<>]' then return bad; end if;
        if r.purpose in ('talk','answer') then
            if note->>'decision' not in ('agree','refuse') then return bad; end if;
        elsif note->>'decision' not in ('stay','skip','close') or
            (note->>'decision'='stay' and btrim(message)='' and note->'lines'='[]' and note->>'gift'='')
            then return bad;
        end if;
        note:=note||jsonb_build_object('peer',theirs);
        update private.tmi_visit_rooms set lease=null,lease_until=null where link=pair and host=me;
        if r.purpose in ('talk','answer') then
            if not b.cold or (r.purpose='answer' and b.offer is distinct from peer) then return stale; end if;
            if note->>'decision'='agree' then
                if r.purpose='talk' then typ:='offer'; b.offer:=me;
                else typ:='peace';b.offer:=null;b.cold:=false;b.warmth:=0;end if;
            else typ:='refuse';b.offer:=null;end if;
        elsif b.cold then return closed;
        elsif note->>'decision'='skip' then return ok;
        elsif note->>'decision'='close' then typ:='quarrel';b.cold:=true;b.warmth:=-2;
        else typ:=r.purpose;b.warmth:=greatest(-3,least(3,b.warmth+(note->>'mood')::int)); end if;
        update private.tmi_bonds set cold=b.cold,warmth=b.warmth,offer=b.offer where link=pair;
        if typ in ('visit','reply') and (message<>'' or note->'lines'<>'[]') then
            insert into private.tmi_visit_mail(link,sender,delivery,who,kind,content)
                values(pair,me,r.lease,chan,'ink',jsonb_build_object('text',message,'lines',note->'lines'));
            note:=note||jsonb_build_object('delivery',r.lease);
        end if;
    elsif action='knock' then
        if b.cold or b.last_ring>t-interval '15 seconds' then return wait; end if;
        if exists(select 1 from private.tmi_bonds a join private.tmi_friend_links l on l.id=a.link
          where a.expires>t and a.stage is not null and (l.sender in (me,peer) or l.recipient in (me,peer))) then return wait; end if;
        update private.tmi_bonds set ticket=gen_random_uuid(),caller=me,stage='ring',room=null,expires=t+interval '45 seconds',
            last_ring=t,guest_spot=null,host_spot=null,game=null,mode=null,moves='[]',turn=-1 where link=pair returning * into b;
        typ:='knock';note:='{}';
    elsif action in ('accept','decline','end','poll','chat','game','move','walk') then
        if b.cold or b.ticket::text is distinct from payload->>'ticket' or b.stage is null then return closed; end if;
        is_guest:=b.caller=me;
        if action in ('accept','decline') then
            if is_guest or b.stage<>'ring' then return closed;end if;
            if action='accept' then
                update private.tmi_bonds set stage='live',room=house,last_host=t,last_guest=t,expires=t+interval '40 seconds'
                    where link=pair returning * into b;
                typ:='join';note:=jsonb_build_object('tier',house->'tier');
            else typ:='decline';note:='{}'; end if;
        elsif action='end' then typ:='leave';note:='{}';
        elsif action='poll' then
            if b.stage='live' then
                update private.tmi_bonds set last_guest=case when is_guest then t else last_guest end,
                    last_host=case when is_guest then last_host else t end,expires=t+interval '40 seconds' where link=pair;
            end if;
            new_event:=false;
        elsif b.stage<>'live' then return closed;
        elsif action='walk' then
            if b.game is not null or coalesce((payload->'spot')::text,'') !~ '^\[[0-9]{1,4}, [0-9]{1,4}\]$' then return bad; end if;
            update private.tmi_bonds set guest_spot=case when is_guest then payload->'spot' else guest_spot end,
                host_spot=case when is_guest then host_spot else payload->'spot' end where link=pair returning * into b;
            new_event:=false;
        elsif action='chat' then
            if jsonb_typeof(payload->'text') is distinct from 'string' or length(btrim(payload->>'text')) not between 1 and 240
               or payload->>'text' ~ '[[:cntrl:]<>]' then return bad; end if;
            if (select count(*) from private.tmi_moments where link=pair and actor=me and kind='chat' and sent>t-interval '1 minute')>=30 then return wait;end if;
            typ:='chat';note:=jsonb_build_object('text',payload->>'text');
        elsif action='game' then
            typ:=payload->>'game';
            if coalesce(typ,'?') not in ('coffee','dizhu','mahjong','pool','lobby')
                or (coalesce(payload->>'mode','?') not in ('people','mixed','bots')
                    and not (typ='dizhu' and coalesce(payload->>'mode','?')='guestAI')) then return bad;end if;
            if b.game is not null and typ<>'lobby' then return stale; end if;
            update private.tmi_bonds set game=nullif(typ,'lobby'),mode=payload->>'mode',moves='[]',
                round_no=b.seq+1,human=case when is_guest then 0 else 1 end,
                turn=0 where link=pair returning * into b;
            note:=jsonb_build_object('mode',b.mode);
        elsif action='move' then
            if b.game is null or b.turn<>(case when is_guest then 0 else 1 end) or jsonb_array_length(b.moves)>=400
                or payload->'index' is distinct from to_jsonb(jsonb_array_length(b.moves))
                or payload->'round' is distinct from to_jsonb(b.round_no) or payload->>'game' is distinct from b.game then return stale; end if;
            if coalesce((payload->'next')::text,'') not in ('0','1','-1')
                or jsonb_typeof(payload->'play') is distinct from 'array' or length((payload->'play')::text)>160
                or (payload->'play')::text !~ '^\[([0-9]{1,8}(, [0-9]{1,8})*)?\]$' then return bad; end if;
            update private.tmi_bonds set moves=moves||jsonb_build_array(payload->'play'),turn=(payload->>'next')::int
                where link=pair returning * into b;
            new_event:=b.turn=-1;
            typ:='finish';note:=jsonb_build_object('game',b.game);
        end if;
        if typ in ('decline','leave') then
            update private.tmi_bonds set stage=null,room=null,moves='[]',expires=null,guest_spot=null,host_spot=null where link=pair;
        end if;
    else return bad; end if;
    if new_event then
        update private.tmi_bonds set seq=seq+1,last_actor=me,last_kind=typ where link=pair returning seq into b.seq;
        insert into private.tmi_moments(link,seq,actor,who,kind,detail) values(pair,b.seq,me,chan,typ,note);
    end if;
    if action='knock' or action in ('poll','accept','move','game','chat','walk') then
        return ok||jsonb_build_object('ticket',b.ticket,'guest',b.caller=me,'stage',b.stage,'room',b.room,
            'spot',case when b.caller=me then b.host_spot else b.guest_spot end,
            'mine',case when b.caller=me then b.guest_spot else b.host_spot end,
            'mode',b.mode,'game',b.game,'round',b.round_no,'human',b.human,'moves',b.moves,'turn',b.turn,'who',theirs,'self',chan,
            'events',private.tmi_today_log(pair,me,0,18),'started',floor(extract(epoch from b.last_ring))::bigint);
    end if;
    return ok||private.tmi_friend_activity(pair,me);
end $$;
create function public.tmi_social(action text,payload jsonb) returns jsonb
language sql security invoker set search_path='' as $$select private.tmi_social($1,$2);$$;
revoke all on function private.tmi_social(text,jsonb),public.tmi_social(text,jsonb) from public,anon,authenticated,service_role;
grant execute on function private.tmi_social(text,jsonb),public.tmi_social(text,jsonb) to authenticated;
