import test from "node:test";
import assert from "node:assert/strict";
import { buildMarketSourceStatus, summarizeMarketStatus } from "../src/lib/market-status.js";

test("market status summary reports each source individually", () => {
  const result = summarizeMarketStatus({
    usdVnd: { ok: true, label: "USD/VND", detail: "25.000" },
    dcds: { ok: false, label: "DCDS", detail: "Fmarket timeout" },
    stockEtf: { ok: true, label: "Stock/ETF", detail: "7 mã" },
    crypto: { ok: false, label: "Crypto", detail: "Coingecko lỗi" },
  });

  assert.match(result, /USD\/VND: thành công/);
  assert.match(result, /DCDS: thất bại/);
  assert.match(result, /Stock\/ETF: thành công/);
  assert.match(result, /Crypto: thất bại/);
});

test("market source status treats zero symbols as success unless the source itself failed", () => {
  const reachableZero = buildMarketSourceStatus({
    label: "Stock/ETF",
    hasSymbols: true,
    count: 0,
    fetchFailed: false,
  });
  const unreachableZero = buildMarketSourceStatus({
    label: "Crypto",
    hasSymbols: true,
    count: 0,
    fetchFailed: true,
  });

  assert.equal(reachableZero.ok, true);
  assert.equal(reachableZero.detail, "0 mã cập nhật");
  assert.equal(unreachableZero.ok, false);
  assert.match(unreachableZero.detail, /lỗi/);
});

test("market source status names the symbols that could not be fetched", () => {
  const result = buildMarketSourceStatus({
    label: "Crypto",
    hasSymbols: true,
    count: 1,
    missing: ["ABC"],
  });

  assert.equal(result.ok, false);
  assert.equal(result.detail, "1 mã cập nhật, không lấy được: ABC");
});
