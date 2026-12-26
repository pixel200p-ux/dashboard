import test from "node:test";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

const NAME = "0018_etf_symbol_e1vfvn30.sql";
const dir = new URL("../migrations/", import.meta.url);

for (const alreadyHasReal of [false, true]) {
  test(`ETF -> E1VFVN30 keeps history (existing E1VFVN30: ${alreadyHasReal})`, async () => {
    const db = new PGlite();
    for (const file of (await readdir(dir)).filter((f) => f.endsWith(".sql") && f < NAME).sort()) {
      await db.exec(await readFile(new URL(file, dir), "utf8"));
    }
    const addAsset = (symbol) =>
      db.query(
        "insert into assets (id, account_id, symbol, name, asset_type, currency, current_price) values ($1,'etf',$2,$2,'ETF','VND',30000)",
        [`etf:${symbol}`, symbol],
      );
    const addBuy = (id, symbol) =>
      db.query(
        "insert into transactions (id, account_id, asset_id, tx_type, tx_date, quantity, price) values ($1,'etf',$2,'BUY','2026-01-02',10,25000)",
        [id, `etf:${symbol}`],
      );
    await addAsset("ETF");
    await addBuy("old", "ETF");
    await db.exec("insert into price_snapshots (asset_id, as_of, price) values ('etf:ETF','2026-01-02',25000)");
    if (alreadyHasReal) {
      await addAsset("E1VFVN30");
      await addBuy("real", "E1VFVN30");
    }

    await db.exec(await readFile(new URL(NAME, dir), "utf8"));

    const assets = await db.query("select id, name from assets where asset_type = 'ETF'");
    assert.deepEqual(assets.rows, [{ id: "etf:E1VFVN30", name: "E1VFVN30" }]);
    const tx = await db.query("select distinct asset_id from transactions");
    assert.deepEqual(tx.rows, [{ asset_id: "etf:E1VFVN30" }]);
    const snaps = await db.query("select asset_id from price_snapshots");
    assert.deepEqual(snaps.rows, [{ asset_id: "etf:E1VFVN30" }]);
    await db.close();
  });
}
