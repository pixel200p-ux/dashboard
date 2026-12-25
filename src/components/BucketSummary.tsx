import { Card } from "@/components/ui/card";
import { formatPct, formatUsd, signedClass } from "@/engine/money";
import { displayMoney } from "@/lib/display";
import { useUiStore } from "@/lib/ui-store";

/** Tổng quan một danh mục: NAV là số chính, lãi/lỗ, vốn gốc và T+ giải thích cho số đó. */
export function BucketSummary({
  name,
  nav,
  original,
  originalUsd,
  usdVnd,
  tplus = [],
}: {
  name: string;
  nav: number;
  original: number;
  originalUsd?: number;
  usdVnd: number;
  tplus?: { key: string; title: string; amount: number; hint: string }[];
}) {
  const currency = useUiStore((s) => s.currency);
  const money = (v: number) => displayMoney(v, currency, usdVnd);
  // Vốn gốc Crypto khóa theo USD: khi xem USD phải dùng số USD đã khóa, không quy đổi lại từ VND.
  const useUsd = currency === "USD" && originalUsd != null;
  const originalForDisplay = useUsd ? originalUsd * usdVnd : original;
  const pnl = nav - original;
  const shownPnl = useUsd ? nav / usdVnd - originalUsd : pnl;
  const shownOriginal = useUsd ? originalUsd : original;
  const max = Math.max(nav, originalForDisplay, 1);
  const originalText = useUsd ? formatUsd(originalUsd) : money(original);
  const bars = [
    { label: "NAV", text: money(nav), value: nav, color: nav >= original ? "bg-profit" : "bg-loss" },
    { label: `Original ${name}`, text: originalText, value: originalForDisplay, color: "bg-navy/45" },
  ];

  return (
    <Card>
      <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] lg:gap-10">
        <div className="min-w-0">
          <h2 className="text-sm text-muted-foreground">NAV {name}</h2>
          <p className="mt-1 break-words font-mono text-3xl font-semibold tracking-tight tabular-nums sm:text-4xl">
            {money(nav)}
          </p>
          <p className={`mt-1.5 font-mono text-base font-medium tabular-nums ${signedClass(shownPnl)}`}>
            {shownPnl > 0 ? "+" : ""}
            {useUsd ? formatUsd(shownPnl) : money(pnl)}
            {shownOriginal > 0 ? ` (${formatPct((shownPnl / shownOriginal) * 100)})` : ""}
          </p>
          <p className="text-xs text-muted-foreground">Lãi / lỗ = NAV − Original {name}</p>
        </div>

        <div className="flex min-w-0 flex-col justify-end gap-3">
          {bars.map((b) => (
            <div key={b.label}>
              <div className="flex items-baseline justify-between gap-3 text-sm">
                <span className="text-muted-foreground">{b.label}</span>
                <span className="font-mono tabular-nums">{b.text}</span>
              </div>
              <div className="mt-1 h-2 overflow-hidden rounded-full bg-muted">
                <div className={`h-full rounded-full ${b.color}`} style={{ width: `${Math.max(0, (b.value / max) * 100)}%` }} />
              </div>
            </div>
          ))}
        </div>
      </div>

      <dl className="mt-4 flex flex-wrap gap-x-10 gap-y-3 border-t border-border pt-3">
        <div>
          <dt className="text-xs text-muted-foreground">NAV trên vốn gốc</dt>
          <dd className="font-mono text-base font-semibold tabular-nums">
            {original > 0 ? `${(nav / originalForDisplay).toFixed(2)}×` : "—"}
          </dd>
        </div>
        {tplus.map((t) => (
          <div key={t.key}>
            <dt className="text-xs text-muted-foreground" title={t.hint}>{t.title} (lãi ròng đã hoàn tất)</dt>
            <dd className="font-mono text-base font-semibold tabular-nums">{money(t.amount)}</dd>
          </div>
        ))}
      </dl>
    </Card>
  );
}
