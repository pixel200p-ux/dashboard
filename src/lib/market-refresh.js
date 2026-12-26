/**
 * Resolve the price used during a single button-triggered market refresh.
 * Stock / ETF / Crypto use the live market fetch result if available.
 * DCDS uses the NAV fetched from Fmarket.
 * Returns undefined when the source gave nothing, so the old price and its timestamp stay untouched.
 *
 * @param {{ assetType?: string, symbol?: string | null }} asset
 * @param {Record<string, number> | undefined} stockPx
 * @param {Record<string, number> | undefined} cryptoPx
 * @param {number} [dcdsNav]
 * @returns {number | undefined}
 */
export function resolveRefreshPrice(asset, stockPx, cryptoPx, dcdsNav) {
  if (!asset) return undefined;

  const assetSymbol = typeof asset.symbol === "string" ? asset.symbol.toUpperCase() : "";

  if (asset.assetType === "CRYPTO") {
    if (!assetSymbol || !cryptoPx) return undefined;
    const value = cryptoPx[normalizeCryptoSymbol(assetSymbol)];
    return typeof value === "number" && value > 0 ? value : undefined;
  }

  if (asset.assetType === "STOCK" || asset.assetType === "ETF") {
    if (!assetSymbol || !stockPx) return undefined;
    const value = stockPx[assetSymbol];
    return typeof value === "number" && value > 0 ? value : undefined;
  }

  if (asset.assetType === "DCDS") {
    return typeof dcdsNav === "number" && dcdsNav > 0 ? dcdsNav : undefined;
  }

  return undefined;
}

/**
 * @param {string} symbol
 * @returns {string}
 */
export function normalizeCryptoSymbol(symbol) {
  const normalized = symbol.replace(/\s+/g, "").toUpperCase();
  const [base, quote, ...extra] = normalized.split("/");
  if (base && quote && extra.length === 0 && ["USD", "USDT", "USDC", "BUSD"].includes(quote)) {
    return base;
  }
  return normalized;
}
