-- Work outfits belong to one character each. The ledger is the only source of
-- paid entitlements. What a player chooses to wear stays on that machine.
create unique index tmi_one_work_outfit on private.tmi_purchases(owner_id,item)
  where item in ('work_claude','work_codex','work_deepseek');

-- Preserve all existing grants, the table lock, pocket amounts and the card
-- wrapper. Abort on schema drift instead of installing a partial catalogue.
do $work$
declare
    before text;
    patched text;
begin
    before := pg_get_functiondef('private.tmi_price(text)'::regprocedure);
    patched := replace(before,'select case $1 when ''pocket_claude''',
      $q$select case $1 when 'work_claude' then 20000000 when 'work_codex' then 20000000
      when 'work_deepseek' then 20000000 when 'pocket_claude'$q$);
    if patched=before then raise exception 'unexpected_price_catalogue'; end if;
    execute patched;

    before := pg_get_functiondef('private.tmi_snapshot_before_cards(uuid,uuid)'::regprocedure);
    patched := replace(before, $q$'finishes',a.finishes,$q$,
      $q$'finishes',a.finishes,
       'workwear',coalesce((select jsonb_agg(substr(p.item,6) order by p.item)
           from private.tmi_purchases p where p.owner_id=who
           and p.item in ('work_claude','work_codex','work_deepseek')), '[]'::jsonb),$q$);
    if patched=before then raise exception 'unexpected_snapshot'; end if;
    before := patched;
    patched := replace(before, $q$'house1','house2','house3',$q$,
      $q$'house1','house2','house3','work_claude','work_codex','work_deepseek',$q$);
    if patched=before then raise exception 'unexpected_snapshot_prices'; end if;
    execute patched;

    before := pg_get_functiondef('private.tmi_buy_before_cards(uuid,text,integer)'::regprocedure);
    patched := replace(before, $q$if (price is null and plan is null)$q$,
      $q$if (left($2,5)='work_' and $3<>1) or (price is null and plan is null)$q$);
    if patched=before then raise exception 'unexpected_purchase_check'; end if;
    before := patched;
    patched := replace(before, $q$if $2 like 'house%' and exists$q$,
      $q$if ($2 like 'house%' or left($2,5)='work_') and exists$q$);
    if patched=before then raise exception 'unexpected_purchase_replay'; end if;
    execute patched;
end $work$;

-- The existing guest redemption list carries one-time purchase receipts.
-- Keep room ids 1..3. Reserve 101..103 for the three paid outfits. Reuse the
-- installation's waiting/imported/retired lists and the legacy spend check.
do $redeem$
declare
    before text := pg_get_functiondef('private.tmi_redeem(text,uuid,text,text,bigint,bigint,integer[],jsonb,jsonb)'::regprocedure);
    patched text;
begin
    if position('cardinality(houses)>3' in before)=0 or position('h not in (1,2,3)' in before)=0
       or position($q$cost_house:=private.tmi_price('house'||tier);$q$ in before)=0
       or position($q$d.id,'house'||tier,1,cost_house$q$ in before)=0 then
       raise exception 'unexpected_guest_redemption';
    end if;
    patched := replace(before,'cardinality(houses)>3','cardinality(houses)>6');
    patched := replace(patched,'h not in (1,2,3)','h not in (1,2,3,101,102,103)');
    patched := replace(patched,'cost_house bigint;', 'cost_house bigint; receipt_item text;');
    patched := replace(patched,$q$cost_house:=private.tmi_price('house'||tier);$q$,
       $q$receipt_item:=case tier when 101 then 'work_claude' when 102 then 'work_codex'
                when 103 then 'work_deepseek' else 'house'||tier end;
            cost_house:=private.tmi_price(receipt_item);$q$);
    patched := replace(patched,$q$d.id,'house'||tier,1,cost_house$q$, 'd.id,receipt_item,1,cost_house');
    execute patched;
end $redeem$;
