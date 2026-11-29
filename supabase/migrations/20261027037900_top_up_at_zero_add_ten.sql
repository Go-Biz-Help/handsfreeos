-- Automatic top-up waits for the balance to reach $0 and adds $10, and $10 is the smallest top-up (the owner's call,
-- 2026-11-29: "they shouldn't get charged until they are at or below $0 and the minimum top up charge should be $10
-- and that should be the default").
--
-- Before this a balance topped up at $10 with $25, and every business starts with $5 of credit, so a new business
-- that saved a card was charged $25 within the hour. Now the $5 is used first.
--
-- Every wallet still on both old defaults ($10 and $25) moves to the new ones: nobody chose those numbers, they
-- came with the wallet. A wallet whose owner changed either keeps what they set, and a top-up under $10 is raised
-- to $10 so the new check holds.

alter table app.usage_wallets alter column floor_cents set default 0;
alter table app.usage_wallets alter column topup_cents set default 1000;

update app.usage_wallets set floor_cents = 0, topup_cents = 1000
where floor_cents = 1000 and topup_cents = 2500;

update app.usage_wallets set topup_cents = 1000 where topup_cents < 1000;

alter table app.usage_wallets drop constraint usage_wallets_topup_cents_check;
alter table app.usage_wallets add constraint usage_wallets_topup_cents_check
  check (topup_cents >= 1000 and topup_cents <= 100000000);
