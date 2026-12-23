-- 牌桌底分加上限：1,000 到 100,000 Tokens（原来最高 2,147,483,647）。
-- 自己小屋开局（soloStart）和邀请好友（offerTable）都只经过 private.tmi_card_stake 这一处。
-- 超出范围回 invalid：不开局，不扣 Tokens。已经装出去的旧版本同样受限。
-- 不动正在打的局、已结算的账和战绩，那些地方不调用它。以后改上限，改下面的 100000 再跑一遍即可。
-- 可以重复运行。App 里的同一个数在 TMI 仓库的 src/account.py（STAKE_MAX）和两个网页里。

-- 跑错项目时在这里停下，什么都不改。
do $$ begin
    if to_regprocedure('private.tmi_card_stake(jsonb)') is null then
        raise exception '这里不是 TMI 的数据库，或者还没装牌桌。什么都没改。';
    end if;
end $$;

create or replace function private.tmi_card_stake(v jsonb) returns integer language sql immutable set search_path='' as $$
    select case when jsonb_typeof(v)='number' and v::text ~ '^[1-9][0-9]{3,9}$'
        then case when v::text::bigint<=100000 then v::text::integer end end;
$$;
revoke all on function private.tmi_card_stake(jsonb) from public,anon,authenticated,service_role;

-- SQL Editor 只显示最后一条查询的结果。看到前三行「能开局」、后三行「不能」，就是装好了。
select to_char(v,'FM9,999,999,999') as "底分",
       case when private.tmi_card_stake(to_jsonb(v)) is null then '不能' else '能开局' end as "结果"
from unnest(array[1000,5000,100000,999,100001,2147483647]::bigint[]) with ordinality t(v,n) order by n;
