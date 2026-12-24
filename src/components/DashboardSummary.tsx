import { Card } from "@/components/ui/card";
import { formatPct, signedClass } from "@/engine/money";
import { displayMoney } from "@/lib/display";
import { useUiStore } from "@/lib/ui-store";

/** Tổng quan: NAV là số chính, lãi/lỗ và vốn gốc là phần giải thích cho số đó. */
export function DashboardSummary({
  nav,
  original,
  pnl,
  tplus,
  usdVnd,
}: {
  nav: number;
  original: number;
  pnl: number;
  tplus: number;
  usdVnd: number;
}) {
  const currency = useUiStore((s) => s.currency);
  const money = (v: number) => displayMoney(v, currency, usdVnd);
  const max = Math.max(nav, original, 1);
  const bars = [
    { label: "NAV", value: nav, color: nav >= original ? "bg-profit" : "bg-loss" },
    { label: "Vốn gốc", value: original, color: "bg-navy/45" },
  ];

  return (
    <Card className="p-5 sm:p-7">
      <div className="grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:gap-10">
        <div className="min-w-0">
          <h2 className="text-sm text-muted-foreground">Tài sản ròng (NAV)</h2>
          <p className="mt-1 break-words font-mono text-3xl font-semibold tracking-tight tabular-nums sm:text-5xl">
            {money(nav)}
          </p>
          <p className={`mt-2 font-mono text-base font-medium tabular-nums ${signedClass(pnl)}`}>
            {pnl > 0 ? "+" : ""}
            {money(pnl)}
            {original > 0 ? ` (${formatPct((pnl / original) * 100)})` : ""}
          </p>
          <p className="text-xs text-muted-foreground">
            Lãi / lỗ = NAV (gồm tiền và cổ tức) − vốn gốc
          </p>
        </div>

        <div className="flex min-w-0 flex-col justify-end gap-4">
          {bars.map((b) => (
            <div key={b.label}>
              <div className="flex items-baseline justify-between gap-3 text-sm">
                <span className="text-muted-foreground">{b.label}</span>
                <span className="font-mono tabular-nums">{money(b.value)}</span>
              </div>
              <div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-muted">
                <div
                  className={`h-full rounded-full ${b.color}`}
                  style={{ width: `${Math.max(0, (b.value / max) * 100)}%` }}
                />
              </div>
            </div>
          ))}
        </div>
      </div>

      <dl className="mt-6 grid gap-4 border-t border-border pt-4 sm:grid-cols-2">
        <div>
          <dt className="text-sm text-muted-foreground">NAV trên vốn gốc</dt>
          <dd className="font-mono text-lg font-semibold tabular-nums">
            {original > 0 ? `${(nav / original).toFixed(2)}×` : "—"}
          </dd>
        </div>
        <div>
          <dt className="text-sm text-muted-foreground">T+ đã hạ vốn (lãi ròng đã hoàn tất)</dt>
          <dd className="font-mono text-lg font-semibold tabular-nums">{money(tplus)}</dd>
        </div>
      </dl>
    </Card>
  );
}
