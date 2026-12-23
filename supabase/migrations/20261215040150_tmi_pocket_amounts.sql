-- Allow smaller pocket-money orders through the existing authenticated purchase API.
-- A suffix carries the exact amount. The ledger keeps the original per-character
-- item, qty 1 and the actual cost, so both old and new clients share one quota.
-- On a fresh replay the card migration renames this routine after this change.
-- On the deployed project that rename already happened. Preserve its grants.
do $change$
declare
    target regprocedure := coalesce(to_regprocedure('private.tmi_buy_before_cards(uuid,text,integer)'),
                                    'private.tmi_house_buy(uuid,text,integer)'::regprocedure);
    old_def text;
    new_def text;
begin
    if (select md5(prosrc) from pg_proc where oid=target) is distinct from '7e65887e64c145d970df9dcf2827e12a'
        then raise exception 'unexpected_tmi_purchase_version'; end if;
    old_def := pg_get_functiondef(target);
    new_def := replace(old_def, $old$    if length($2) <= 86 then$old$,
$new$    if length($2) <= 22 and $2 ~ '^pocket_(claude|codex|deepseek)_([1-9][0-9]{3,4}|100000)$' then
        price := split_part($2,'_',3)::bigint;
        $2 := 'pocket_' || split_part($2,'_',2);
        if price < 1000 or price > private.tmi_price($2) then raise exception 'bad_item'; end if;
    end if;
    if length($2) <= 86 then$new$);
    if new_def=old_def then raise exception 'unexpected_tmi_price_check'; end if;
    old_def := new_def;
    new_def := replace(old_def, $old$prior.item<>$2 or prior.qty<>$3 or prior.device_id<>did$old$,
        $new$prior.item<>$2 or prior.qty<>$3 or prior.device_id<>did
           or (left($2,7)='pocket_' and prior.cost is distinct from price)$new$);
    if new_def=old_def then raise exception 'unexpected_tmi_order_check'; end if;
    execute new_def;
end $change$;
