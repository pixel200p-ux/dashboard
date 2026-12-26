import { createServerFn } from "@tanstack/react-start";
import { authMiddleware } from "@/lib/auth/middleware";
import { getSql } from "@/lib/db";
import { replayPortfolio } from "@/engine/replay";
import { todayVnYmd } from "@/engine/dates";
import { normalizeCryptoSymbol, resolveRefreshPrice } from "@/lib/market-refresh.js";
import { buildMarketSourceStatus } from "@/lib/market-status.js";
import { fetchFmarketDcdsNav } from "@/lib/api/fmarket";
import { loadLedgerSnapshot } from "@/lib/api/load-snapshot";
import { n } from "./map";

const COINGECKO: Record<string, string> = {
  BTC: "bitcoin",
  ETH: "ethereum",
  SOL: "solana",
  BNB: "binancecoin",
  XRP: "ripple",
  ADA: "cardano",
  DOGE: "dogecoin",
  TON: "the-open-network",
  AVAX: "avalanche-2",
  DOT: "polkadot",
  LINK: "chainlink",
  MATIC: "matic-network",
  POL: "matic-network",
  UNI: "uniswap",
  ATOM: "cosmos",
  LTC: "litecoin",
  NEAR: "near",
  APT: "aptos",
  SUI: "sui",
  PEPE: "pepe",
  SHIB: "shiba-inu",
  TRX: "tron",
  USDT: "tether",
  USDC: "usd-coin",
  AAVE: "aave",
  AR: "arweave",
  HNT: "helium",
  XAUT: "tether-gold",
};

async function fetchUsdVnd(): Promise<number | null> {
  try {
    const res = await fetch("https://open.er-api.com/v6/latest/USD", { signal: AbortSignal.timeout(8000) });
    if (!res.ok) return null;
    const json = (await res.json()) as { rates?: { VND?: number } };
    return json.rates?.VND ?? null;
  } catch {
    return null;
  }
}

async function fetchCrypto(symbols: string[]): Promise<Record<string, number> | null> {
  const normalizedSymbols = [...new Set(symbols.map(normalizeCryptoSymbol))];
  const ids = [...new Set(normalizedSymbols.map((s) => COINGECKO[s]).filter(Boolean))];
  if (ids.length === 0) return {};
  try {
    const url = `https://api.coingecko.com/api/v3/simple/price?ids=${ids.join(",")}&vs_currencies=usd`;
    const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) return null;
    const json = (await res.json()) as Record<string, { usd?: number }>;
    const out: Record<string, number> = {};
    for (const sym of normalizedSymbols) {
      const id = COINGECKO[sym];
      if (!id) continue;
      const px = json[id]?.usd;
      if (px) out[sym] = px;
    }
    return out;
  } catch {
    return null;
  }
}

async function fetchVnStocks(symbols: string[]): Promise<Record<string, number> | null> {
  if (symbols.length === 0) return {};
  try {
    const url = `https://bgapidatafeed.vps.com.vn/getliststockdata/${symbols.join(",")}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) return null;
    const json = (await res.json()) as Array<{ stock_code?: string; code?: string; sym?: string; lastPrice?: number; last_price?: number; price?: number }>;
    const out: Record<string, number> = {};
    if (!Array.isArray(json)) return null;
    for (const row of json) {
      const code = String(row.stock_code || row.code || row.sym || "").toUpperCase();
      const raw = n(row.lastPrice ?? row.last_price ?? row.price);
      if (!code || !raw) continue;
      // VPS feed is typically in thousands (13.5) or full. If < 1000 treat as broker.
      out[code] = raw < 1000 ? Math.round(raw * 1000) : Math.round(raw);
    }
    return out;
  } catch {
    return null;
  }
}
async function writeDailySnapshot(asOf: string) {
  const sql = await getSql();
  const ledger = await loadLedgerSnapshot();
  for (const a of ledger.assets) {
    if (a.currentPrice == null || a.currentPrice <= 0) continue;
    await sql`
      insert into price_snapshots (asset_id, as_of, price)
      values (${a.id}, ${asOf}, ${a.currentPrice})
      on conflict (asset_id, as_of) do update set price = excluded.price
    `;
  }
  await sql`
    insert into fx_snapshots (as_of, usd_vnd)
    values (${asOf}, ${ledger.usdVnd})
    on conflict (as_of) do update set usd_vnd = excluded.usd_vnd
  `;
}

/** Lấy giá từ mọi nguồn và ghi vào sổ. Mã không lấy được giữ nguyên giá và giờ cập nhật cũ. */
async function updateMarketPrices() {
  const sql = await getSql();
  const ledger = await loadLedgerSnapshot();
  const status: Record<string, { ok: boolean; label: string; detail?: string }> = {};

  const symbolsOf = (...types: string[]) => [
    ...new Set(ledger.assets.filter((a) => types.includes(a.assetType)).map((a) => a.symbol.toUpperCase())),
  ];
  const stockSyms = symbolsOf("STOCK", "ETF");
  const cryptoSyms = symbolsOf("CRYPTO");
  const dcdsSyms = symbolsOf("DCDS");

  const [usd, cryptoPx, stockPx, dcds] = await Promise.all([
    fetchUsdVnd(),
    fetchCrypto(cryptoSyms),
    fetchVnStocks(stockSyms),
    dcdsSyms.length > 0 ? fetchFmarketDcdsNav() : null,
  ]);

  if (usd && usd > 0) {
    await sql`
      insert into app_meta (key, value, updated_at) values ('usd_vnd', ${String(usd)}, now())
      on conflict (key) do update set value = excluded.value, updated_at = now()
    `;
    status.usdVnd = { ok: true, label: "USD/VND", detail: usd.toLocaleString("vi-VN") };
  } else {
    status.usdVnd = { ok: false, label: "USD/VND", detail: "lỗi tỷ giá" };
  }

  const dcdsNav = dcds?.ok ? dcds.nav : undefined;
  let updated = 0;
  for (const a of ledger.assets) {
    const px = resolveRefreshPrice(a, stockPx ?? undefined, cryptoPx ?? undefined, dcdsNav);
    if (px && px > 0) {
      await sql`update assets set current_price = ${px}, price_updated_at = now() where id = ${a.id}`;
      updated += 1;
    }
  }

  const sourceStatus = (label: string, symbols: string[], missing: string[], fetchFailed: boolean) =>
    buildMarketSourceStatus({
      label,
      hasSymbols: symbols.length > 0,
      count: symbols.length - missing.length,
      fetchFailed,
      missing,
    });
  status.stockEtf = sourceStatus(
    "Stock/ETF",
    stockSyms,
    stockSyms.filter((s) => !stockPx?.[s]),
    stockPx === null,
  );
  status.crypto = sourceStatus(
    "Crypto",
    cryptoSyms,
    cryptoSyms.filter((s) => !cryptoPx?.[normalizeCryptoSymbol(s)]),
    cryptoPx === null,
  );
  status.dcds = dcds && !dcds.ok
    ? { ok: false, label: "DCDS", detail: dcds.error }
    : { ok: true, label: "DCDS", detail: dcdsNav ? `DCDS ${dcdsNav.toLocaleString("vi-VN")}` : "không có mã cần cập nhật" };

  await writeDailySnapshot(todayVnYmd());
  return { status, updated, hasAssets: stockSyms.length + cryptoSyms.length + dcdsSyms.length > 0 };
}

/**
 * Tự cập nhật cho lần mở trang đầu tiên trong ngày. Trả về null nếu hôm nay đã chạy.
 * Nếu không lấy được giá nào thì không tính là đã chạy, để lần mở trang sau thử lại.
 */
async function updatePricesOncePerDay() {
  const sql = await getSql();
  const asOf = todayVnYmd();
  // Giữ chỗ trong một câu lệnh để hai tab mở cùng lúc không cùng cập nhật.
  const claimed = await sql`
    insert into app_meta (key, value, updated_at) values ('price_auto_date', ${asOf}, now())
    on conflict (key) do update set value = excluded.value, updated_at = now()
    where app_meta.value <> excluded.value
    returning key
  `;
  if (claimed.length === 0) return null;

  const release = () => sql`delete from app_meta where key = 'price_auto_date'`;
  try {
    const result = await updateMarketPrices();
    if (result.hasAssets && result.updated === 0) await release();
    return result;
  } catch (error) {
    await release();
    throw error;
  }
}

export const ensurePortfolioPriceSnapshot = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async () => {
    const result = await updatePricesOncePerDay();
    if (!result) return null;
    const ledger = await loadLedgerSnapshot();
    return { ledger, state: replayPortfolio(ledger), status: result.status };
  });

export const refreshMarketPrices = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .handler(async () => {
    const { status, updated } = await updateMarketPrices();
    const notes = [`Đã cập nhật ${updated} mã`];
    const next = await loadLedgerSnapshot();
    return { ledger: next, state: replayPortfolio(next), notes, status };
  });
