import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardTitle, CollapsibleCard } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { addTermMonths, formatViDate, remainingDays, todayYmd } from "@/engine/dates";
import { interestForPeriod, periodRate } from "@/engine/bank";
import { displayMoney } from "@/lib/display";
import type { BankDeposit, BankRateUpdate } from "@/engine/types";
import { confirmBankRate, deleteBank, redeemBank } from "@/lib/api/portfolio";
import { usePortfolio, usePortfolioMutation } from "@/lib/use-portfolio";
import { useUiStore } from "@/lib/ui-store";
import { Skeleton } from "@/components/ui/skeleton";
import { useState } from "react";
import { Pencil, Trash2 } from "lucide-react";
import { BucketSummary } from "@/components/BucketSummary";
import { FilterMenu } from "@/components/FilterMenu";
import { askEditPin } from "@/lib/edit-pin";

type BankHistKind = "ALL" | "RENEWAL" | "REDEEM";

type BankHistRow = {
  id: string;
  kind: "RENEWAL" | "REDEEM";
  bankName: string;
  date: string;
  rate: number;
  principal: number;
  interest: number;
  principalAfter: number | null;
};

function buildBankHistory(deposits: BankDeposit[], updates: BankRateUpdate[], asOf = todayYmd()): BankHistRow[] {
  const rows: BankHistRow[] = [];
  for (const d of deposits) {
    if (d.deletedAt) continue;
    let principal = d.principal;
    let periodStart = d.startDate;
    let period = 0;

    while (period < 600) {
      const maturity = addTermMonths(periodStart, d.termMonths);
      const { rate } = periodRate(d, period, updates);

      if (d.status === "REDEEMED" && d.redeemedAt && d.redeemedAt <= maturity) {
        rows.push({
          id: `${d.id}-redeem`,
          kind: "REDEEM",
          bankName: d.bankName,
          date: d.redeemedAt,
          rate,
          principal: d.redeemedPrincipal ?? principal,
          interest: d.redeemedInterest ?? 0,
          principalAfter: null,
        });
        break;
      }

      if (asOf < maturity) break;
      if (!d.autoRollover) break;

      const earned = interestForPeriod(principal, rate, periodStart, maturity);
      rows.push({
        id: `${d.id}-r${period}`,
        kind: "RENEWAL",
        bankName: d.bankName,
        date: maturity,
        rate,
        principal,
        interest: earned,
        principalAfter: principal + earned,
      });
      principal += earned;
      periodStart = maturity;
      period += 1;
    }
  }
  return rows.sort((a, b) => b.date.localeCompare(a.date) || a.bankName.localeCompare(b.bankName));
}

export function BankPage() {
  const { data, isPending } = usePortfolio();
  const currency = useUiStore((s) => s.currency);
  const openBank = useUiStore((s) => s.openBank);
  const rateMut = usePortfolioMutation((d: Parameters<typeof confirmBankRate>[0]) => confirmBankRate(d), "Đã lưu lãi suất");
  const redeemMut = usePortfolioMutation((d: Parameters<typeof redeemBank>[0]) => redeemBank(d), "Đã tất toán sổ");
  const delMut = usePortfolioMutation((d: Parameters<typeof deleteBank>[0]) => deleteBank(d), "Đã xóa sổ");
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [histFilter, setHistFilter] = useState<BankHistKind>("ALL");

  if (isPending || !data) return <Skeleton className="h-64" />;
  const usd = data.state.usdVnd;
  const histAll = buildBankHistory(data.ledger.banks, data.ledger.bankRates);
  const histRows = histAll.filter((r) => histFilter === "ALL" || r.kind === histFilter);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-semibold tracking-tight">Bank</h1>
          <p className="text-sm text-muted-foreground">Nhiều sổ, nhiều ngân hàng. Gần đáo hạn lên trên.</p>
        </div>
        <Button onClick={() => openBank()}>Mở sổ</Button>
      </div>
      <BucketSummary
        name="Bank"
        nav={data.state.navByBucket.BANK}
        original={data.state.originalByBucket.BANK}
        usdVnd={usd}
      />
      <div className="grid gap-3 sm:grid-cols-2">
        {data.state.banks.map((b) => (
          <Card key={b.id} className="space-y-3">
            <div className="flex items-start justify-between gap-2">
              <CardTitle className="min-w-0 break-words">{b.bankName}</CardTitle>
              <Badge tone={b.remainingDays <= 5 ? "warn" : "navy"}>Còn {b.remainingDays} ngày</Badge>
            </div>
            <div>
              <p className="font-mono text-2xl font-semibold tabular-nums">{displayMoney(b.currentPrincipal, currency, usd)}</p>
              <p className="text-xs text-muted-foreground">Gốc hiện tại</p>
            </div>
            <div>
              <div className="h-1.5 overflow-hidden rounded-full bg-muted">
                <div
                  className={`h-full rounded-full ${b.remainingDays <= 5 ? "bg-warn" : "bg-navy/60"}`}
                  style={{
                    width: `${Math.min(100, Math.max(0, (1 - b.remainingDays / Math.max(1, remainingDays(b.currentPeriodStart, b.maturityDate))) * 100))}%`,
                  }}
                />
              </div>
              <div className="mt-1 flex justify-between gap-2 text-xs tabular-nums text-muted-foreground">
                <span>{formatViDate(b.currentPeriodStart)}</span>
                <span>{b.termMonths} tháng</span>
                <span>{formatViDate(b.maturityDate)}</span>
              </div>
            </div>
            <dl className="grid grid-cols-3 gap-2 border-t border-border pt-3 text-sm">
              <div>
                <dt className="text-xs text-muted-foreground">Lãi suất</dt>
                <dd className="font-mono tabular-nums">{b.currentRate}%</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Lãi dồn</dt>
                <dd className="break-words font-mono tabular-nums">{displayMoney(b.accumulatedInterest, currency, usd)}</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Tái tục</dt>
                <dd>{b.autoRollover ? "Có" : "Không"} · {b.renewalCount} lần</dd>
              </div>
            </dl>
            {b.rateUnconfirmed && <p className="text-xs text-warn">Chưa nhập lãi suất kỳ này</p>}
            {(b.remainingDays <= 5 || b.rateUnconfirmed) && (
              <form
                className="flex gap-2"
                onSubmit={async (e) => {
                  e.preventDefault();
                  const pin = await askEditPin();
                  if (!pin) return;
                  rateMut.mutate({
                    data: {
                      depositId: b.id,
                      periodNumber: b.rateUnconfirmed ? b.renewalCount : b.renewalCount + 1,
                      interestRate: Number(draft[b.id] ?? b.currentRate),
                      pin,
                    },
                  });
                }}
              >
                <Input
                  className="w-28"
                  value={draft[b.id] ?? String(b.currentRate)}
                  onChange={(e) => setDraft((d) => ({ ...d, [b.id]: e.target.value }))}
                />
                <Button size="sm" type="submit">
                  Lãi suất mới
                </Button>
              </form>
            )}
            <div className="flex flex-wrap items-center justify-end gap-1.5">
              <Button
                size="sm"
                variant="outline"
                onClick={async () => {
                  if (!window.confirm(`Tất toán sổ ${b.bankName}?`)) return;
                  const pin = await askEditPin();
                  if (pin) redeemMut.mutate({ data: { id: b.id, pin } });
                }}
              >
                Tất toán
              </Button>
              <Button
                size="icon"
                variant="outline"
                className="h-8 w-8 min-h-8 p-0"
                title="Sửa"
                aria-label="Sửa"
                onClick={() => openBank(b.id)}
              >
                <Pencil />
              </Button>
              <Button
                size="icon"
                variant="ghost"
                className="h-8 w-8 min-h-8 p-0"
                title="Xóa"
                aria-label="Xóa"
                onClick={async () => {
                  const pin = await askEditPin();
                  if (pin) delMut.mutate({ data: { id: b.id, pin } });
                }}
              >
                <Trash2 />
              </Button>
            </div>
          </Card>
        ))}
      </div>
      {data.state.banks.length === 0 && (
        <Card>
          <p className="text-sm text-muted-foreground">Chưa có sổ tiết kiệm.</p>
        </Card>
      )}

            <CollapsibleCard
        title="Lịch sử giao dịch"
        defaultOpen
        headerAction={
          <FilterMenu
            value={histFilter}
            onChange={setHistFilter}
            options={[
              { id: "ALL", label: "Tất cả" },
              { id: "RENEWAL", label: "Tái tục" },
              { id: "REDEEM", label: "Tất toán" },
            ]}
          />
        }
      >
        <div className="table-scroll">
          <table className="stack-table w-full text-left text-sm">
            <thead className="text-xs text-muted-foreground">
              <tr className="border-b border-border">
                <th className="px-2 py-2">Ngân hàng</th>
                <th className="px-2 py-2">Loại</th>
                <th className="px-2 py-2">Ngày</th>
                <th className="px-2 py-2 text-right">Lãi suất</th>
                <th className="px-2 py-2 text-right">Gốc</th>
                <th className="px-2 py-2 text-right">Lãi</th>
                <th className="px-2 py-2 text-right">Gốc sau</th>
              </tr>
            </thead>
            <tbody>
              {histRows.map((r) => (
                <tr key={r.id} className="border-b border-border/70">
                  <td data-label="Ngân hàng" className="px-2 py-2">{r.bankName}</td>
                  <td data-label="Loại" className="px-2 py-2">
                    <Badge tone={r.kind === "REDEEM" ? "navy" : "muted"}>
                      {r.kind === "REDEEM" ? "Tất toán" : "Tái tục"}
                    </Badge>
                  </td>
                  <td data-label="Ngày" className="px-2 py-2">{formatViDate(r.date)}</td>
                  <td data-label="Lãi suất" className="px-2 py-2 text-right font-mono">{r.rate}%</td>
                  <td data-label="Gốc" className="px-2 py-2 text-right font-mono">{displayMoney(r.principal, currency, usd)}</td>
                  <td data-label="Lãi" className="px-2 py-2 text-right font-mono">{displayMoney(r.interest, currency, usd)}</td>
                  <td data-label="Gốc sau" className="px-2 py-2 text-right font-mono">
                    {r.principalAfter != null ? displayMoney(r.principalAfter, currency, usd) : "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {histRows.length === 0 && (
            <p className="py-6 text-center text-sm text-muted-foreground">
              {histAll.length === 0
                ? "Chưa có lần tái tục hoặc tất toán."
                : "Không có dòng nào khớp bộ lọc."}
            </p>
          )}
        </div>
      </CollapsibleCard>
    </div>
  );
}
