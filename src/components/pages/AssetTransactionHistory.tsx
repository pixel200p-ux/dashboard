import type { Dispatch, SetStateAction } from "react";
import { Pencil, Trash2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { CollapsibleCard } from "@/components/ui/card";
import { formatViDayMonth } from "@/engine/dates";
import { displayMoney, displayPrice } from "@/lib/display";
import { formatQty } from "@/engine/money";
import type {
  AssetType,
  LedgerSnapshot,
  PortfolioState,
  Transaction,
} from "@/engine/types";
import type { DisplayCurrency } from "@/lib/ui-store";

type AssetTransactionHistoryProps = {
  assetType: AssetType;
  txs: Transaction[];
  ledger: LedgerSnapshot;
  state: PortfolioState;
  currency: DisplayCurrency;
  usd: number;
  txFilterSymbols: string[];
  setTxFilterSymbols: Dispatch<SetStateAction<string[]>>;
  showTxFilter: boolean;
  setShowTxFilter: Dispatch<SetStateAction<boolean>>;
  collapsedTxYears: Record<string, boolean>;
  setCollapsedTxYears: Dispatch<SetStateAction<Record<string, boolean>>>;
  editTx: (transaction: Transaction) => void;
  setDeleteTarget: Dispatch<
    SetStateAction<{ transaction: Transaction; symbol: string } | null>
  >;
};

export function AssetTransactionHistory({
  assetType,
  txs,
  ledger,
  state,
  currency,
  usd,
  txFilterSymbols,
  setTxFilterSymbols,
  showTxFilter,
  setShowTxFilter,
  collapsedTxYears,
  setCollapsedTxYears,
  editTx,
  setDeleteTarget,
}: AssetTransactionHistoryProps) {
  return (
    <>
      {(() => {
        const txSymbols = Array.from(
          new Set(
            txs
              .map((t) => ledger.assets.find((a) => a.id === t.assetId)?.symbol)
              .filter(Boolean) as string[],
          ),
        ).sort();
        const filteredTxs =
          txFilterSymbols.length > 0
            ? txs.filter((t) => {
                const a = ledger.assets.find((a) => a.id === t.assetId);
                return a && txFilterSymbols.includes(a.symbol);
              })
            : txs;
        const sortedTxs = filteredTxs
          .slice()
          .sort(
            (a, b) =>
              b.txDate.localeCompare(a.txDate) ||
              b.createdAt.localeCompare(a.createdAt),
          );
        const transactionYears: { year: string; items: Transaction[] }[] = [];
        for (const transaction of sortedTxs) {
          const year = transaction.txDate.slice(0, 4);
          const last = transactionYears[transactionYears.length - 1];
          if (last?.year === year) last.items.push(transaction);
          else transactionYears.push({ year, items: [transaction] });
        }

        return (
          <CollapsibleCard
            title="Lịch sử giao dịch"
            defaultOpen={false}
            headerAction={
              (assetType === "STOCK" || assetType === "CRYPTO") &&
              txSymbols.length > 0 ? (
                <Button
                  size="sm"
                  variant={txFilterSymbols.length > 0 ? "secondary" : "ghost"}
                  className="h-8 text-xs px-3 font-medium"
                  onClick={(e) => {
                    e.stopPropagation();
                    setShowTxFilter((prev) => !prev);
                  }}
                >
                  {txFilterSymbols.length > 0
                    ? `Đã lọc (${txFilterSymbols.length})`
                    : "Lọc mã"}
                </Button>
              ) : undefined
            }
          >
            {showTxFilter &&
              (assetType === "STOCK" || assetType === "CRYPTO") &&
              txSymbols.length > 0 && (
                <div className="flex flex-wrap gap-1.5 p-3 border-b border-border bg-muted/20">
                  <span className="text-xs text-muted-foreground self-center mr-1">
                    Lọc theo:
                  </span>
                  {txSymbols.map((sym) => {
                    const active = txFilterSymbols.includes(sym);
                    return (
                      <Button
                        key={sym}
                        size="sm"
                        variant={active ? "default" : "outline"}
                        className="h-7 text-xs rounded-full px-3"
                        onClick={() =>
                          setTxFilterSymbols((prev) =>
                            prev.includes(sym)
                              ? prev.filter((s) => s !== sym)
                              : [...prev, sym],
                          )
                        }
                      >
                        {sym}
                      </Button>
                    );
                  })}
                  {txFilterSymbols.length > 0 && (
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-7 text-xs rounded-full px-3 text-muted-foreground hover:text-foreground"
                      onClick={() => setTxFilterSymbols([])}
                    >
                      Bỏ lọc
                    </Button>
                  )}
                </div>
              )}
            <div className="max-h-125 overflow-y-auto pr-1">
              {transactionYears.length === 0 ? (
                <p className="py-6 text-center text-sm text-muted-foreground">
                  Chưa có giao dịch.
                </p>
              ) : (
                <div className="space-y-4">
                  {transactionYears.map((group) => {
                    const byDate = group.items.reduce<
                      Record<string, Transaction[]>
                    >((acc, transaction) => {
                      acc[transaction.txDate] ??= [];
                      acc[transaction.txDate].push(transaction);
                      return acc;
                    }, {});
                    const isCollapsed = !!collapsedTxYears[group.year];

                    return (
                      <section key={group.year} className="relative last:mb-0">
                        <button
                          type="button"
                          aria-expanded={!isCollapsed}
                          onClick={() =>
                            setCollapsedTxYears((prev) => ({
                              ...prev,
                              [group.year]: !prev[group.year],
                            }))
                          }
                          className="flex w-full items-baseline gap-2 border-b border-border py-1.5 text-left"
                        >
                          <span className="text-base font-semibold tabular-nums">{group.year}</span>
                          <span className="text-xs text-muted-foreground">{group.items.length} lệnh</span>
                          <span className="ml-auto text-xs text-muted-foreground">{isCollapsed ? "Mở" : "Thu gọn"}</span>
                        </button>

                        {!isCollapsed && (
                          <div className="divide-y divide-border/60">
                            {Object.entries(byDate).map(
                              ([date, transactions]) => (
                                <div key={date} className="grid gap-1 py-2 sm:grid-cols-[4.5rem_minmax(0,1fr)] sm:gap-3">
                                  <div className="pt-1.5 text-sm font-semibold tabular-nums">
                                    {formatViDayMonth(date)}
                                  </div>

                                  <div className="min-w-0">
                                    {transactions.map((transaction) => {
                                      const asset = ledger.assets.find(
                                        (item) =>
                                          item.id === transaction.assetId,
                                      );
                                      const typeLabel =
                                        transaction.txType === "BUY"
                                          ? "MUA"
                                          : transaction.txType === "SELL"
                                            ? "BÁN"
                                            : transaction.txType ===
                                                "CASH_DIVIDEND"
                                              ? "CỔ TỨC TIỀN"
                                              : "CỔ TỨC CỔ PHIẾU";
                                      const tone =
                                        transaction.txType === "BUY"
                                          ? "profit"
                                          : transaction.txType === "SELL"
                                            ? "loss"
                                            : "muted";
                                      const buyLotCost =
                                        transaction.txType === "BUY" &&
                                        assetType === "STOCK"
                                          ? state.holdings
                                              .find(
                                                (holding) =>
                                                  holding.assetId ===
                                                  transaction.assetId,
                                              )
                                              ?.buyLotCosts.find(
                                                (lot) =>
                                                  lot.buyTxId ===
                                                  transaction.id,
                                              )
                                          : undefined;
                                      const displayedBuyPrice =
                                        buyLotCost && transaction.price != null
                                          ? buyLotCost.adjustedPrice
                                          : transaction.price;

                                      return (
                                        <div
                                          key={transaction.id}
                                          className="py-1"
                                        >
                                          <div className="flex items-start justify-between gap-3">
                                            <div className="min-w-0 flex-1">
                                              <div className="flex flex-wrap items-center gap-1.5">
                                                <Badge tone={tone}>
                                                  {typeLabel}
                                                </Badge>
                                                <span className="text-sm font-semibold">
                                                  {asset?.symbol ?? "—"}
                                                </span>
                                                {transaction.tradeTplus && (
                                                  <Badge tone="navy">T+</Badge>
                                                )}
                                              </div>
                                              <p className="mt-0.5 text-[13px] leading-5 tabular-nums text-muted-foreground">
                                                SL{" "}
                                                {transaction.quantity != null
                                                  ? formatQty(
                                                      transaction.quantity,
                                                      assetType,
                                                    )
                                                  : "—"}
                                                {" · "}
                                                {displayedBuyPrice != null
                                                  ? displayPrice(
                                                      displayedBuyPrice,
                                                      assetType,
                                                      currency,
                                                      usd,
                                                    )
                                                  : displayMoney(
                                                      transaction.amount,
                                                      currency,
                                                      usd,
                                                    )}
                                                {buyLotCost &&
                                                  transaction.price != null &&
                                                  Math.abs(
                                                    buyLotCost.adjustedPrice -
                                                      transaction.price,
                                                  ) > 0.5 && (
                                                    <span className="ml-1 text-[10px] text-muted-foreground">
                                                      (giá vốn đã điều chỉnh)
                                                    </span>
                                                  )}
                                              </p>
                                            </div>
                                            <div className="flex shrink-0 gap-1">
                                              <Button
                                                size="icon"
                                                variant="outline"
                                                className="h-8 w-8 min-h-8 p-0"
                                                title="Sửa"
                                                aria-label="Sửa"
                                                onClick={() =>
                                                  editTx(transaction)
                                                }
                                              >
                                                <Pencil />
                                              </Button>
                                              <Button
                                                size="icon"
                                                variant="ghost"
                                                className="h-8 w-8 min-h-8 p-0"
                                                title="Xóa"
                                                aria-label="Xóa"
                                                onClick={() =>
                                                  setDeleteTarget({
                                                    transaction,
                                                    symbol: asset?.symbol ?? "",
                                                  })
                                                }
                                              >
                                                <Trash2 />
                                              </Button>
                                            </div>
                                          </div>
                                        </div>
                                      );
                                    })}
                                  </div>
                                </div>
                              ),
                            )}
                          </div>
                        )}
                      </section>
                    );
                  })}
                </div>
              )}
            </div>
          </CollapsibleCard>
        );
      })()}
    </>
  );
}
