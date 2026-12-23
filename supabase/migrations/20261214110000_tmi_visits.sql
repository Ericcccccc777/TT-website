-- Per-friend editions. Forgetting a relationship drops both editions and the correspondence.
create table private.tmi_visit_rooms (
    link uuid references private.tmi_friend_links on delete cascade,
    host uuid not null,
    rev uuid not null default gen_random_uuid(),
    room jsonb,
    notes boolean not null default false,
    primary key(link,host)
);
create table private.tmi_visit_mail (
    link uuid references private.tmi_friend_links on delete cascade,
    sender uuid not null,
    delivery uuid not null,
    sent_at timestamptz not null default clock_timestamp(),
    who text not null,
    kind text not null check (kind in ('stamp','flower','ink')),
    content jsonb, -- null = retracted or removed. Keep the key for idempotency.
    placed boolean not null default false,
    archived_out boolean not null default false,
    archived_in boolean not null default false,
    primary key(link,sender,delivery)
);
create index tmi_visit_recent on private.tmi_visit_mail(link,sent_at desc);
-- Minimal report queue. A block removes the link but must not erase a report.
create table private.tmi_visit_reports (
    actor uuid references private.tmi_accounts on delete cascade,
    subject uuid not null references private.tmi_accounts on delete cascade,
    target text not null check (target in ('profile','room','mail')),
    item uuid not null,
    created_at timestamptz not null default clock_timestamp(),
    primary key(actor,subject,target,item)
);
create index tmi_visit_reported on private.tmi_visit_reports(subject);
alter table private.tmi_visit_rooms enable row level security;
alter table private.tmi_visit_mail enable row level security;
alter table private.tmi_visit_reports enable row level security;
revoke all on private.tmi_visit_rooms,private.tmi_visit_mail,private.tmi_visit_reports
    from public,anon,authenticated,service_role;

-- Bounded summary for the list. Avoid reading the mailbox just to show the last gift.
create or replace function private.tmi_friend_activity(pair uuid, me uuid)
returns jsonb language sql stable set search_path='' as $$
    select jsonb_build_object(
        'open',exists(select 1 from private.tmi_visit_rooms where link=pair and host=me and room is not null),
        'latest',(select jsonb_build_object('kind',kind,'outgoing',sender=me,'at',floor(extract(epoch from sent_at))::bigint)
            from private.tmi_visit_mail where link=pair and content is not null
            and not (case when sender=me then archived_out else archived_in end)
            order by sent_at desc limit 1));
$$;
revoke all on function private.tmi_friend_activity(uuid,uuid) from public,anon,authenticated,service_role;

create function private.tmi_ink_valid(lines jsonb) returns boolean language plpgsql immutable set search_path='' as $$
declare stroke jsonb; size int:=0;
begin
    if jsonb_typeof(lines) is distinct from 'array' then return false; end if;
    if jsonb_array_length(lines)>64 then return false; end if;
    for stroke in select jsonb_array_elements(lines) loop
        if jsonb_typeof(stroke)<>'string' or (stroke#>>'{}') !~ '^[0-9a-f]+$'
           or length(stroke#>>'{}')%4<>0 then return false; end if;
        size:=size+length(stroke#>>'{}');
        if size>1536 then return false; end if;
    end loop;
    return true;
end $$;

create function private.tmi_room_valid(r jsonb) returns boolean language plpgsql immutable set search_path='' as $$
declare k text; a jsonb;
begin
    if jsonb_typeof(r) is distinct from 'object' then return false; end if;
    if r-array['tier','pieces','art']::text[] <> '{}'
       or coalesce(r->'tier' not in ('0','1','2'),true) or not private.tmi_ink_valid(r->'art')
       or jsonb_typeof(r->'pieces') is distinct from 'object' then return false; end if;
    for k,a in select * from jsonb_each(r->'pieces') loop
        if not k=any(case (r->>'tier')::int
            when 0 then string_to_array('desk bed chair frame board',' ')
            when 1 then string_to_array('mat bathmat bowl fern runner cactus outside stand dining0 dining1 dining2 chair lamp bedside bedsideb pouf balconya balconyb shoes shelf tea vinyl table desk books linen balcony laundry lounge tv sofa bed wardrobe',' ')
            when 2 then string_to_array('poolrug palm runner fern cactus bathmat clubrug mat dinerug bowl tree leaf bedside bedsideb lamp chair stool0 stool1 dining0 dining1 dining2 dining3 stand bench books desk clubside shoes shoesb tea light side vinyl bed wardrobe arm club0 club1 club2 club3 table lounge armb pool nook bar cards salon',' ')
            end) or jsonb_typeof(a)<>'array' then return false; end if;
        if jsonb_array_length(a)<>4 or (a->0)::text !~ '^-?[0-9]{1,4}$' or (a->1)::text !~ '^-?[0-9]{1,4}$'
           or (a->2)::text !~ '^[0-7]$' or (a->3)::text !~ '^[0-2]$' then return false; end if;
        if abs((a->>0)::int)>1500 or abs((a->>1)::int)>1500 then return false; end if;
    end loop;
    return true;
end $$;

create function private.tmi_visits(action text,payload jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
    me uuid:=private.tmi_member(); peer uuid; pair uuid; dest uuid; item_id uuid;
    edition private.tmi_visit_rooms; msg private.tmi_visit_mail;
    uuid_pattern constant text:='^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$';
    bad constant jsonb:='{"ok":false,"error":"invalid"}';
    closed constant jsonb:='{"ok":false,"error":"closed"}';
    stale constant jsonb:='{"ok":false,"error":"stale"}';
    done constant jsonb:='{"ok":true}';
    draft jsonb:=payload->'body'; typ text:=payload->>'kind'; chan text;
    version_id text:=payload->>'rev'; target_type text:=payload->>'target';
    entries jsonb; archived boolean; is_out boolean;
begin
    if action is null or jsonb_typeof(payload) is distinct from 'object' or octet_length(payload::text)>8192 then return bad; end if;
    if action='display' then
        -- Owner's board only. The local house never receives the full inbox or link identifiers.
        if coalesce(payload->'tier' not in ('0','1','2'),true) then return bad; end if;
        select jsonb_agg(jsonb_build_object('name',nickname,'who',who,'at',floor(extract(epoch from sent_at))::bigint,
                'kind',kind,'body',content) order by sent_at desc) into entries
        from (select m.sent_at,m.who,m.kind,m.content,c.nickname from private.tmi_visit_mail m
            join private.tmi_friend_links l on m.link=l.id
            join private.tmi_friend_cards c on c.owner_id=m.sender
            left join private.tmi_visit_rooms r on r.link=m.link and r.host=me
            where me in (l.sender,l.recipient) and l.accepted_at is not null and m.sender<>me
              and m.placed and m.content is not null and coalesce(r.room->'tier','0')=payload->'tier'
            order by m.sent_at desc limit 12) mounted;
        return done||jsonb_build_object('board',coalesce(entries,'[]'::jsonb));
    end if;
    if action='inbox' then
        if jsonb_typeof(payload->'archive') is distinct from 'boolean' then return bad; end if;
        archived:=(payload->>'archive')::boolean;
        select jsonb_agg(jsonb_build_object('id',link,'delivery',delivery,'outgoing',sender=me,
            'at',floor(extract(epoch from sent_at))::bigint,'kind',kind,'who',who,'body',content,'placed',placed)
            order by sent_at desc,delivery) into entries
        from (select m.* from private.tmi_visit_mail m join private.tmi_friend_links l on m.link=l.id
            where me in (l.sender,l.recipient) and l.accepted_at is not null and m.content is not null
            and (case when m.sender=me then m.archived_out else m.archived_in end)=archived
            order by m.sent_at desc,m.delivery limit 80) recent;
        return done||jsonb_build_object('mail',coalesce(entries,'[]'::jsonb));
    end if;
    if coalesce(payload->>'id','') !~ uuid_pattern then return bad; end if;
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

    dest:=case when action in ('status','publish','close') then me else peer end;
    select * into edition from private.tmi_visit_rooms where link=pair and host=dest;
    if action in ('status','visit','check') then
        if action<>'status' and (edition.room is null or (action='check' and edition.rev::text is distinct from version_id))
            then return closed; end if;
        if action='check' then return done; end if;
        select jsonb_agg(jsonb_build_object('kind',kind,'body',m.content,'who',m.who,'at',floor(extract(epoch from sent_at))::bigint) order by sent_at desc)
            into entries from private.tmi_visit_mail m
            where link=pair and sender<>dest and placed and m.content is not null;
        return done||jsonb_build_object('room',edition.room,'rev',coalesce(edition.rev::text,''),
            'notes',coalesce(edition.notes,false),'pins',coalesce(entries,'[]'::jsonb));
    elsif action in ('publish','close') then
        if version_id is distinct from coalesce(edition.rev::text,'') then return stale; end if;
        if action='publish' then
            if not private.tmi_room_valid(payload->'room') or jsonb_typeof(payload->'notes') is distinct from 'boolean'
                then return bad; end if;
            if payload->'room'->>'tier'<>'0' and not exists(select 1 from private.tmi_purchases
                where owner_id=me and item='house'||(payload->'room'->>'tier')) then return bad; end if;
        elsif edition.room is null then return stale;
        end if;
        insert into private.tmi_visit_rooms(link,host,room,notes)
          values(pair,me,case when action='publish' then payload->'room' end,
            action='publish' and (payload->>'notes')::boolean)
          on conflict(link,host) do update set room=excluded.room,notes=excluded.notes,rev=excluded.rev
          returning * into edition;
        return done||jsonb_build_object('rev',edition.rev);
    end if;
    if action='report' and target_type in ('profile','room') then
        if target_type='room' and (edition.room is null or version_id is distinct from edition.rev::text) then return closed; end if;
        item_id:=case when target_type='profile' then pair else edition.rev end;
    else
        if coalesce(payload->>'delivery','') !~ uuid_pattern then return bad; end if;
        item_id:=(payload->>'delivery')::uuid;
    end if;
    if action='deliver' then
        if version_id is null or (version_id<>'' and (edition.room is null or version_id is distinct from edition.rev::text))
            or (typ='ink' and (version_id='' or not coalesce(edition.notes,false))) then return closed; end if;
        select main_chan into chan from private.tmi_accounts where owner_id=me;
        if chan is distinct from payload->>'who' then return stale; end if;
        if typ is null or typ not in ('stamp','flower','ink') or jsonb_typeof(draft) is distinct from 'object' then return bad; end if;
        if typ='ink' then
            if draft-array['text','lines']::text[]<>'{}' or not private.tmi_ink_valid(draft->'lines')
                or jsonb_typeof(draft->'text') is distinct from 'string' or length(draft->>'text')>96
                or (btrim(draft->>'text')='' and draft->'lines'='[]')
                or draft->>'text' ~* '[[:cntrl:]]|://|www[.]|mailto:|[a-z0-9-]+[.][a-z]{2,}|[<>]' then return bad; end if;
        elsif draft<>'{}' then return bad; end if;
        select * into msg from private.tmi_visit_mail where link=pair and sender=me and delivery=item_id;
        if found then
            if msg.content is null or msg.content<>draft or msg.kind<>typ or msg.who<>chan then return stale; end if;
            return done;
        end if;
        if (select count(*) from private.tmi_visit_mail where link=pair and sender=me
            and sent_at>clock_timestamp()-interval '1 day')>=24 then return '{"ok":false,"error":"rate"}'; end if;
        insert into private.tmi_visit_mail(link,sender,delivery,who,kind,content)
            values(pair,me,item_id,chan,typ,draft);
        return done;
    elsif action='report' then
        if target_type is null or target_type not in ('profile','room','mail') then return bad; end if;
        if target_type='mail' and not exists(select 1 from private.tmi_visit_mail
            where link=pair and sender=peer and delivery=item_id and content is not null) then return stale; end if;
        insert into private.tmi_visit_reports(actor,subject,target,item) values(me,peer,target_type,item_id)
            on conflict do nothing;
        return done;
    elsif action in ('archive','erase','place') then
        if jsonb_typeof(payload->'outgoing') is distinct from 'boolean' then return bad; end if;
        is_out:=(payload->>'outgoing')::boolean;
        select * into msg from private.tmi_visit_mail where link=pair and sender=case when is_out then me else peer end
            and delivery=item_id and content is not null;
        if not found then return stale; end if;
        if action='erase' then
            update private.tmi_visit_mail set content=null,placed=false where link=pair and sender=msg.sender and delivery=item_id;
        elsif jsonb_typeof(payload->'value') is distinct from 'boolean' then return bad;
        elsif action='archive' then
            update private.tmi_visit_mail set archived_out=case when is_out then (payload->>'value')::boolean else archived_out end,
                archived_in=case when is_out then archived_in else (payload->>'value')::boolean end
                where link=pair and sender=msg.sender and delivery=item_id;
        else
            if is_out then return bad; end if;
            -- One object of each kind per friend. Moving a gift changes the visible edition.
            if (payload->>'value')::boolean then
                update private.tmi_visit_mail set placed=false where link=pair and sender=peer and kind=msg.kind and placed;
            end if;
            update private.tmi_visit_mail set placed=(payload->>'value')::boolean where link=pair and sender=peer and delivery=item_id;
        end if;
        if action='place' or (action='erase' and msg.placed) then
            update private.tmi_visit_rooms set rev=gen_random_uuid() where link=pair and host=case when is_out then peer else me end;
        end if;
        return done;
    end if;
    return bad;
end $$;

create function public.tmi_visits(action text,payload jsonb)
returns jsonb language sql security invoker set search_path='' as $$
    select private.tmi_visits($1,$2);
$$;
revoke all on function private.tmi_ink_valid(jsonb),private.tmi_room_valid(jsonb),
    private.tmi_visits(text,jsonb),public.tmi_visits(text,jsonb) from public,anon,authenticated,service_role;
grant execute on function private.tmi_visits(text,jsonb),public.tmi_visits(text,jsonb) to authenticated;
