/**
 * @param {"DCDS" | "ETF" | string | undefined} kind
 * @param {string | undefined} explicitSymbol
 * @returns {string}
 */
export function defaultSymbolForKind(kind, explicitSymbol) {
  const value = typeof explicitSymbol === "string" ? explicitSymbol.trim() : "";
  if (value) return value.toUpperCase();
  if (kind === "DCDS") return "DCDS";
  if (kind === "ETF") return "E1VFVN30";
  return "";
}
