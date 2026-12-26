-- Form thêm giao dịch từng tự điền mã "ETF" (không phải mã thật) cho quỹ E1VFVN30.
-- Đổi sang E1VFVN30, gộp vào mục E1VFVN30 nếu tài khoản đó đã có sẵn.
-- id tài sản có dạng <account>:<symbol> nên tạo mục mới rồi chuyển dữ liệu sang.
insert into assets (id, account_id, symbol, name, asset_type, currency, current_price, price_updated_at, created_at)
select account_id || ':E1VFVN30', account_id, 'E1VFVN30',
  case when name = 'ETF' then 'E1VFVN30' else name end,
  asset_type, currency, current_price, price_updated_at, created_at
from assets
where asset_type = 'ETF' and symbol = 'ETF'
on conflict (account_id, symbol) do nothing;

update transactions t set asset_id = new.id
from assets old
join assets new on new.account_id = old.account_id and new.symbol = 'E1VFVN30'
where old.asset_type = 'ETF' and old.symbol = 'ETF' and t.asset_id = old.id;

insert into price_snapshots (asset_id, as_of, price)
select new.id, p.as_of, p.price
from price_snapshots p
join assets old on old.id = p.asset_id and old.asset_type = 'ETF' and old.symbol = 'ETF'
join assets new on new.account_id = old.account_id and new.symbol = 'E1VFVN30'
on conflict (asset_id, as_of) do nothing;

delete from assets where asset_type = 'ETF' and symbol = 'ETF';
