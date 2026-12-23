-- A title on a letter is an invitation only. Reconstruct shared activities
-- at read time, so retracting either letter also removes the shared edition.
-- No new application entry point, storage, outgoing message, or wallet move.
create index if not exists tmi_moment_delivery on private.tmi_moments(link,(detail->>'delivery'))
    where kind in ('visit','reply');

create or replace function private.tmi_letter_pair(item private.tmi_moments, for_board boolean)
returns jsonb language plpgsql stable set search_path='' as $$
declare
    a private.tmi_moments; b private.tmi_moments;
    title text[]; game text; invitation boolean;
begin
    if item.kind is null or item.kind not in ('visit','reply') or item.detail?'removed' then return '{}'; end if;
    title:=regexp_match(item.detail->>'text','^〔([🎱🀄🃏🎨]) (\?|✓ #[1-9][0-9]{0,15})〕( |$)');
    if title is null then return '{}'; end if;
    game:=case title[1] when '🎱' then 'pool' when '🀄' then 'mahjong' when '🃏' then 'dizhu' else 'sketch' end;
    invitation:=title[2]='?';
    if for_board and game<>'sketch' then return '{}'; end if;
    if invitation and not for_board then return jsonb_build_object('invited',game); end if;
    -- Human visits never consume the other AI's invitation. A tombstone,
    -- a new AI letter, or a change of roles breaks the pair.
    if invitation then
        a:=item;
        select * into b from private.tmi_moments where link=a.link and seq>a.seq
            and kind in ('visit','reply','quarrel','peace','offer','refuse') order by seq limit 1;
    else
        b:=item;
        select * into a from private.tmi_moments where link=b.link and seq<b.seq
            and kind in ('visit','reply','quarrel','peace','offer','refuse') order by seq desc limit 1;
    end if;
    if (a.kind in ('visit','reply') and b.kind='reply' and a.actor<>b.actor
        and a.who=b.detail->>'peer' and b.who=a.detail->>'peer'
        and a.detail?'delivery' and b.detail?'delivery'
        and (a.detail->>'text') ~ ('^〔'||title[1]||' [?]〕( |$)')
        and (b.detail->>'text') ~ ('^〔'||title[1]||' ✓ #'||a.seq::text||'〕( |$)')) is not true then return '{}'; end if;
    if game='sketch' and (a.detail->'lines'<>'[]'::jsonb and b.detail->'lines'<>'[]'::jsonb
        and a.detail->'lines'<>b.detail->'lines') is not true then return '{}'; end if;
    if not for_board then return jsonb_build_object('together',game); end if;
    -- The board already has the received pen strokes. Add only the author's
    -- own matching layer. No extra words, identities, tickets or inbox items.
    if invitation then return jsonb_build_object('overlay',b.detail->'lines'); end if;
    return jsonb_build_object('underlay',a.detail->'lines');
end $$;
revoke all on function private.tmi_letter_pair(private.tmi_moments,boolean) from public,anon,authenticated,service_role;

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
        ||private.tmi_letter_pair(m,false)
    from (values(pair)) p(id)
    left join private.tmi_visit_rooms r on r.link=p.id and r.host=me
    left join private.tmi_visit_rooms v on v.link=p.id and v.host<>me
    left join private.tmi_bonds b on b.link=p.id
    left join private.tmi_moments m on m.link=p.id and m.seq=b.seq;
$$;

create or replace function private.tmi_visits(action text,payload jsonb) returns jsonb language plpgsql security definer set search_path='' as $$
declare result jsonb; me uuid; entries jsonb;
begin
    if action='display' then
        me:=private.tmi_member();
        if jsonb_typeof(payload) is distinct from 'object' or octet_length(payload::text)>8192
            or coalesce(payload->'tier' not in ('0','1','2'),true) then return '{"ok":false,"error":"invalid"}'; end if;
        select jsonb_agg(jsonb_build_object('name',mounted.nickname,'who',mounted.who,
            'at',floor(extract(epoch from mounted.sent_at))::bigint,'kind',mounted.kind,
            'body',mounted.content||private.tmi_letter_pair(t,true)) order by mounted.sent_at desc) into entries
        from (select m.link,m.sender,m.delivery,m.sent_at,m.who,m.kind,m.content,c.nickname from private.tmi_visit_mail m
            join private.tmi_friend_links l on m.link=l.id
            join private.tmi_friend_cards c on c.owner_id=m.sender
            left join private.tmi_visit_rooms r on r.link=m.link and r.host=me
            where me in (l.sender,l.recipient) and l.accepted_at is not null and m.sender<>me
              and m.placed and m.content is not null and coalesce(r.room->'tier','0')=payload->'tier'
            order by m.sent_at desc limit 12) mounted
        left join private.tmi_moments t on t.link=mounted.link and t.actor=mounted.sender
            and t.kind in ('visit','reply') and t.detail->>'delivery'=mounted.delivery::text;
        return jsonb_build_object('ok',true,'board',coalesce(entries,'[]'::jsonb));
    end if;
    if action in ('inbox','erase','archive','place','report') then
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
