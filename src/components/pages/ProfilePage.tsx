import { Card, CardDesc, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { formatViDate } from "@/engine/dates";
import { displayMoney } from "@/lib/display";
import { useMilestones, useProfile, useSaveProfile } from "@/lib/use-profile";
import { usePortfolio } from "@/lib/use-portfolio";
import { PROFILE_SEASON_BG, resolveProfileSeason, type ProfileSeason } from "@/constants/seasons";
import { useUiStore } from "@/lib/ui-store";
import { UserRound, ChevronDown, ChevronUp, Pencil } from "lucide-react";
import React, { useEffect, useMemo, useState } from "react";
import { FilterMenu } from "@/components/FilterMenu";
import { saveSharedLoginTheme } from "@/lib/api/login-theme";
import { PetHome } from "@/components/InteractiveDragon";

async function readImage(file: File, maxEdge: number): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const context = canvas.getContext("2d");
  if (!context) {
    bitmap.close();
    throw new Error("Không khởi tạo được context canvas");
  }
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => {
      if (!blob) return reject(new Error("Lỗi khi chuyển đổi ảnh"));
      const reader = new FileReader();
      reader.onloadend = () => resolve(reader.result as string);
      reader.onerror = () => reject(new Error("Không đọc được blob ảnh"));
      reader.readAsDataURL(blob);
    }, "image/jpeg", 0.92);
  });
}

type TxStat = {
  open: number;
  closed: number;
  buys: number;
  sells: number;
  bankOpen: number;
  bankClosed: number;
};

const emptyStat: TxStat = {
  open: 0,
  closed: 0,
  buys: 0,
  sells: 0,
  bankOpen: 0,
  bankClosed: 0,
};

function StatRow({ label, stats, total = false }: { label: string; stats: TxStat; total?: boolean }) {
  const cell = (value: number, extra = "") => (
    <td className={`py-2 ${value === 0 ? "text-muted-foreground" : ""} ${extra}`}>{value}</td>
  );
  return (
    <tr className={`border-t border-border/70 ${total ? "text-lg font-bold" : "text-sm"}`}>
      <th scope="row" className="py-2 text-left font-sans text-sm font-semibold">{label}</th>
      {cell(stats.open)}
      {cell(stats.closed)}
      {cell(stats.buys, stats.buys ? "text-profit" : "")}
      {cell(stats.sells, stats.sells ? "text-loss" : "")}
      {cell(stats.bankOpen, "border-l border-border")}
      {cell(stats.bankClosed)}
    </tr>
  );
}

export function ProfilePage() {
  const { data: profile, isPending } = useProfile();
  const { data: marks, isPending: marksPending } = useMilestones();
  const { data: portfolio } = usePortfolio();
  const save = useSaveProfile();
  const usd = portfolio?.state.usdVnd ?? 25000;
  const theme = useUiStore((s) => s.theme);
  const loginTheme = useUiStore((s) => s.loginTheme);
  const season = resolveProfileSeason(loginTheme);

  const avaRef = React.useRef<HTMLInputElement>(null);

  const [nameDraft, setNameDraft] = useState<string | null>(null);
  const [editingName, setEditingName] = useState(false);
  const [kindFilter, setKindFilter] = useState("ALL");
  const [previousSeason, setPreviousSeason] = useState<ProfileSeason | null>(null);
  const [seasonTransitioning, setSeasonTransitioning] = useState(false);
  const [seasonMenuOpen, setSeasonMenuOpen] = useState(false);
  const [coverExpanded, setCoverExpanded] = useState(false);
  const [petExpanded, setPetExpanded] = useState(false);
  const dragonAtHome = useUiStore((state) => state.dragonAtHome);
  const dragonFacingUp = useUiStore((state) => state.dragonFacingUp);
  const setDragonFacingUp = useUiStore((state) => state.setDragonFacingUp);

  useEffect(() => {
    if (previousSeason === null || previousSeason === season) return;
    const frame = requestAnimationFrame(() => setSeasonTransitioning(true));
    const timeout = window.setTimeout(() => {
      setPreviousSeason(null);
      setSeasonTransitioning(false);
    }, 700);
    return () => {
      cancelAnimationFrame(frame);
      window.clearTimeout(timeout);
    };
  }, [previousSeason, season]);

  useEffect(() => {
    const current = PROFILE_SEASON_BG[season];
    const light = new Image();
    const dark = new Image();
    light.src = current.light;
    dark.src = current.dark;
  }, [season]);

  const selectSeason = (nextSeason: ProfileSeason) => {
    if (nextSeason === season) return;
    setPreviousSeason(season);
    useUiStore.getState().setLoginTheme(nextSeason);
    void saveSharedLoginTheme(nextSeason);
    setSeasonMenuOpen(false);
  };

  const { txStats, yearStats } = useMemo(() => {
    const empty = { txStats: emptyStat, yearStats: [] as { year: string; stats: TxStat }[] };
    if (!portfolio) return empty;

    const txs = portfolio.ledger.transactions.filter((t) => !t.deletedAt);
    const tplusLeft = new Map<string, number>();
    for (const h of portfolio.state.holdings) {
      for (const lot of h.openLots) {
        tplusLeft.set(lot.buyTxId, (tplusLeft.get(lot.buyTxId) ?? 0) + lot.qtyRemaining);
      }
    }
    const coreOpen = new Set(portfolio.state.holdings.filter((h) => h.coreQty > 0).map((h) => h.assetId));
    const banks = portfolio.ledger.banks.filter((b) => !b.deletedAt);
    const activeIds = new Set(portfolio.state.banks.filter((b) => b.status === "ACTIVE").map((b) => b.id));

    function yearOf(iso?: string | null) {
      return iso && iso.length >= 4 ? iso.slice(0, 4) : null;
    }

    function isBuyOpen(b: (typeof txs)[number]) {
      if (b.tradeTplus) return (tplusLeft.get(b.id) ?? 0) > 0;
      return Boolean(b.assetId && coreOpen.has(b.assetId));
    }

    function count(year?: string): TxStat {
      const buys = txs.filter((t) => t.txType === "BUY" && (!year || yearOf(t.txDate) === year));
      const sells = txs.filter((t) => t.txType === "SELL" && (!year || yearOf(t.txDate) === year));
      let open = 0;
      for (const b of buys) if (isBuyOpen(b)) open += 1;
      const bankOpen = banks.filter((b) => activeIds.has(b.id) && (!year || yearOf(b.startDate) === year)).length;
      const bankClosed = banks.filter((b) => !activeIds.has(b.id) && (!year || yearOf(b.startDate) === year)).length;
      return { open, closed: Math.max(0, buys.length - open), buys: buys.length, sells: sells.length, bankOpen, bankClosed };
    }

    const years = new Set<string>();
    for (const t of txs) {
      const y = yearOf(t.txDate);
      if (y) years.add(y);
    }
    for (const b of banks) {
      const y = yearOf(b.startDate);
      if (y) years.add(y);
    }

    return {
      txStats: count(),
      yearStats: [...years].sort((a, b) => b.localeCompare(a)).map((year) => ({ year, stats: count(year) })),
    };
  }, [portfolio]);

  const timeline = useMemo(() => {
    const list = (marks ?? []).filter((m) => {
      if (kindFilter === "ALL") return true;
      if (kindFilter === "nav" || kindFilter === "orig" || kindFilter === "pnl" || kindFilter === "tplus") return m.kind === kindFilter;
      return m.bucket === kindFilter;
    });
    const order: string[] = [];
    const map = new Map<string, typeof list>();
    for (const m of list) {
      if (!map.has(m.date)) {
        map.set(m.date, []);
        order.push(m.date);
      }
      map.get(m.date)!.push(m);
    }
    return order.map((date) => ({ date, items: map.get(date)! }));
  }, [marks, kindFilter]);

  if (isPending || !profile) return <Skeleton className="h-96" />;

  const name = nameDraft ?? profile.displayName;
  const handleSaveName = () => {
    const next = name.trim() || "pixel200p";
    if (next !== profile.displayName) {
      save.mutate({ data: { displayName: next } }, { onSuccess: () => { setNameDraft(null); setEditingName(false); } });
    } else {
      setNameDraft(null); setEditingName(false);
    }
  };

  return (
    <div className="profile-page relative min-h-dvh w-full bg-transparent text-foreground">
      <div className="mx-auto w-full px-3 pb-6 pt-4 md:px-6 md:pt-6 xl:px-8">
        <div className="overflow-hidden rounded-2xl border border-border/60 bg-[#3d4d41] shadow-sm">
          <div
            className={`profile-cover-season relative transition-[min-height] duration-500 ease-out ${coverExpanded ? "min-h-[360px] md:min-h-[760px]" : "min-h-[180px] md:min-h-[380px]"}`}
            style={{
              "--profile-bg-light": `url(${PROFILE_SEASON_BG[season].light})`,
              "--profile-bg-dark": `url(${PROFILE_SEASON_BG[season].dark})`,
            } as React.CSSProperties}
          >
            {previousSeason && (
              <div
                aria-hidden
                className={`absolute inset-0 bg-cover bg-center transition-opacity duration-700 ease-out ${seasonTransitioning ? "opacity-0" : "opacity-100"}`}
                style={{
                  backgroundImage: `url(${PROFILE_SEASON_BG[previousSeason][theme]})`,
                } as React.CSSProperties}
              />
            )}
            <div
              className="absolute inset-0 bg-cover bg-center"
              style={{ backgroundImage: `url(${PROFILE_SEASON_BG[season][theme]})` }}
              aria-hidden
            />
            <div className="pointer-events-none absolute inset-0 z-[1] bg-gradient-to-t from-black/60 via-transparent via-45% to-transparent" />
            <div className="absolute right-3 top-3 z-10">
              <button
                type="button"
                aria-label={`Mùa ${season}. Nhấn để đổi mùa`}
                aria-expanded={seasonMenuOpen}
                onClick={() => setSeasonMenuOpen((open) => !open)}
                className="h-10 w-10 rounded-full border-2 border-white/90 bg-cover bg-center shadow-lg ring-2 ring-black/10 transition hover:scale-105"
                style={{ backgroundImage: `url(${PROFILE_SEASON_BG[season][theme]})` }}
              />
              {seasonMenuOpen && (
  <div className="absolute right-0 top-12 z-30 flex flex-row-reverse items-center gap-1.5 rounded-2xl border border-white/20 bg-black/60 p-1.5 shadow-xl backdrop-blur-md md:w-12 md:flex-col md:gap-1 md:p-1">
    {(Object.keys(PROFILE_SEASON_BG) as ProfileSeason[])
      .filter((item) => item !== season)
      .map((item) => (
        <button
          key={item}
          type="button"
          aria-label={`Chọn mùa ${item}`}
          aria-pressed={season === item}
          onClick={(event) => {
            event.stopPropagation();
            selectSeason(item);
          }}
          onPointerUp={(event) => event.stopPropagation()}
          className={`h-9 w-9 shrink-0 rounded-full border bg-cover bg-center transition-transform hover:scale-110 ${
            season === item
              ? "border-white ring-2 ring-white/60"
              : "border-white/40"
          }`}
          style={{
            backgroundImage: `url(${PROFILE_SEASON_BG[item][theme]})`,
            backgroundSize: "cover",
            backgroundPosition: "center",
          }}
        />
      ))}
  </div>
)}
            </div>
            <div className="absolute inset-x-0 bottom-0 z-[2] flex items-end gap-3 px-4 pb-4 md:gap-4 md:px-6 md:pb-5">
            <button
              type="button"
              aria-label={coverExpanded ? "Thu gọn ảnh nền" : "Mở rộng ảnh nền"}
              aria-expanded={coverExpanded}
              onClick={() => setCoverExpanded((expanded) => !expanded)}
              className="absolute bottom-3 right-3 z-20 grid h-10 w-10 place-items-center rounded-full border border-white/40 bg-black/35 text-white shadow-lg backdrop-blur-md transition hover:scale-105 hover:bg-black/55"
            >
              {coverExpanded ? <ChevronUp className="h-5 w-5" /> : <ChevronDown className="h-5 w-5" />}
            </button>
              <button
                type="button"
                aria-label="Đổi ảnh đại diện"
                className="profile-hero-avt pointer-events-auto relative h-16 w-16 overflow-hidden rounded-full border-2 border-background/80 bg-card/80 shadow-md backdrop-blur-sm md:h-20 md:w-20"
                onClick={() => avaRef.current?.click()}
              >
                {profile.avatarData ? (
                  <img src={profile.avatarData} alt="Avatar" className="h-full w-full object-cover" />
                ) : (
                  <div className="grid h-full w-full place-items-center">
                    <UserRound className="h-7 w-7 text-muted-foreground" />
                  </div>
                )}
              </button>

              <div className="profile-hero-name min-w-0 flex-1 pb-1 md:pb-2">
                {editingName ? (
                  <form onSubmit={(e) => { e.preventDefault(); handleSaveName(); }}>
                    <Input
                      autoFocus
                      aria-label="Tên hiển thị"
                      value={name}
                      onChange={(e) => setNameDraft(e.target.value)}
                      onBlur={handleSaveName}
                      className="h-9 max-w-xs bg-background/90 text-lg font-bold md:text-xl"
                    />
                  </form>
                ) : (
                  <div className="flex items-center gap-1 text-white">
                    <h1
                      className="cursor-text truncate text-xl font-bold tracking-tight text-white [text-shadow:0_1px_8px_rgb(0_0_0/0.6)] md:text-3xl"
                      onDoubleClick={() => setEditingName(true)}
                    >
                      {profile.displayName}
                    </h1>
                    <button
                      type="button"
                      aria-label="Đổi tên hiển thị"
                      onClick={() => setEditingName(true)}
                      className="grid h-9 w-9 shrink-0 place-items-center rounded-full opacity-80 transition hover:bg-black/40 hover:opacity-100"
                    >
                      <Pencil className="h-4 w-4 drop-shadow" />
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>

        <input
          ref={avaRef}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) {
              const data = await readImage(f, 512);
              save.mutate({ data: { avatarData: data } });
            }
          }}
        />

        <div className="mt-4 grid gap-2.5 lg:grid-cols-12 lg:gap-3">
          <Card className="profile-card lg:col-span-12">
            <CardTitle>Thống kê lệnh</CardTitle>
            <CardDesc>Không tính lệnh đã xóa</CardDesc>
            <table className="mt-3 w-full table-fixed text-right tabular-nums [&_td]:pl-1.5 [&_thead_th]:pl-1.5">
              <thead className="text-xs text-muted-foreground">
                <tr>
                  <td className="w-[16%]" />
                  <th scope="colgroup" colSpan={4} className="border-b border-border pb-1 text-center font-semibold">
                    Giao dịch
                  </th>
                  <th scope="colgroup" colSpan={2} className="border-b border-l border-border pb-1 text-center font-semibold">
                    Sổ Ngân hàng
                  </th>
                </tr>
                <tr className="align-bottom">
                  <th scope="col" className="py-1.5 text-left font-medium">Năm</th>
                  <th scope="col" className="py-1.5 font-medium">Đang mở</th>
                  <th scope="col" className="py-1.5 font-medium">Đã chốt</th>
                  <th scope="col" className="py-1.5 font-medium">Mua</th>
                  <th scope="col" className="py-1.5 font-medium">Bán</th>
                  <th scope="col" className="border-l border-border py-1.5 font-medium">Đang gửi</th>
                  <th scope="col" className="py-1.5 font-medium">Tất toán</th>
                </tr>
              </thead>
              <tbody className="font-mono">
                <StatRow label="Tất cả" stats={txStats} total />
                {yearStats.map(({ year, stats }) => (
                  <StatRow key={year} label={year} stats={stats} />
                ))}
              </tbody>
            </table>
          </Card>

          <Card className="profile-card lg:col-span-8">
            <div className="flex items-start justify-between gap-3">
              <div>
                <CardTitle>Performance history</CardTitle>
                <CardDesc>Mốc đã đạt, mới nhất ở trên</CardDesc>
              </div>
              <FilterMenu
                value={kindFilter}
                onChange={setKindFilter}
                options={[
                  { id: "ALL", label: "All" },
                  { id: "nav", label: "NAV" },
                  { id: "orig", label: "Original" },
                  { id: "pnl", label: "Lãi/lỗ" },
                  { id: "tplus", label: "T+" },
                  { id: "DCDS", label: "DCDS" },
                  { id: "ETF", label: "ETF" },
                  { id: "VPS", label: "VPS" },
                  { id: "SSI", label: "SSI" },
                  { id: "CRYPTO", label: "Crypto" },
                  { id: "BANK", label: "Bank" },
                ]}
              />
            </div>

            <div data-profile-scroll className="mt-3 border-t border-border">
              {marksPending && <p className="pt-3 text-sm text-muted-foreground">Đang tính mốc…</p>}
              {!marksPending && timeline.length === 0 && (
                <p className="pt-3 text-sm text-muted-foreground">
                  {kindFilter === "ALL" ? "Chưa có mốc nào. Mốc xuất hiện khi đã có snapshot giá." : "Chưa có mốc cho bộ lọc này."}
                </p>
              )}
              <ol className="divide-y divide-border/70">
                {timeline.map((g) => (
                  <li key={g.date} className="grid gap-1 py-3 sm:grid-cols-[7.5rem_minmax(0,1fr)] sm:gap-4">
                    <p className="text-sm font-semibold tabular-nums">{formatViDate(g.date)}</p>
                    <ul className="space-y-1.5">
                      {g.items.map((m, idx) => (
                        <li key={`${m.id}-${idx}`} className="flex flex-wrap items-baseline justify-between gap-x-4">
                          <span className="text-sm text-muted-foreground">{m.label}</span>
                          <span className="ml-auto font-mono text-sm font-semibold tabular-nums">
                            {displayMoney(m.value, "VND", usd)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </li>
                ))}
              </ol>
            </div>
          </Card>

          <Card
            data-pet-home=""
            className={`profile-card relative lg:col-span-4 flex h-auto min-h-60 flex-col overflow-hidden border-border bg-card p-4 shadow-(--shadow-card) ${petExpanded ? "min-h-[50dvh]" : ""} ${dragonAtHome ? "touch-none" : ""}`}
          >
            <div className="relative z-10 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  aria-label={
                    dragonFacingUp
                      ? "Hướng đầu rồng lên; nhấn để bật bám chuột"
                      : "Hướng đầu rồng xuống; nhấn để tắt bám chuột"
                  }
                  aria-pressed={!dragonFacingUp}
                  onClick={() => setDragonFacingUp(!dragonFacingUp)}
                  className="text-[#0a2540] dark:text-white"
                >
                  <svg
                    viewBox="-32 -18 46 36"
                    className="h-7 w-7"
                    aria-hidden="true"
                    style={{
                      transform: `rotate(${dragonFacingUp ? -90 : 90}deg)`,
                    }}
                  >
                    <path
                      fill={theme === "dark" ? "#ffffff" : "#0a2540"}
                      d="M-21.05,-8.25Q-13.6 -15.95 -1.3 -12.1Q-7.85 -8.5 -5.85 -4.35Q-2.3 -4.85 10.5 0.15Q0 4.35 -5.85 3.65Q-7.85 7.75 -1.25 12.45Q-13.6 15.2 -21.05 7.5Q-29.55 4.05 -30.2 -0.35Q-29.55 -4.8 -21.05 -8.25"
                    />
                    <path
                      fill={theme === "dark" ? "#0a2540" : "#ffffff"}
                      d="M-28.9,-1.1L-28.55 -1.95Q-28.1 -3.1 -27.25 -2.95L-26.7 -2.95Q-27.7 -1.65 -28.9 -1.1M-18.35,-1.8Q-15.1 -10.3 -9.6 -6.05Q-15.1 -6.2 -18.35 -1.8M-18.35,1.1Q-15.1 5.45 -9.6 5.35Q-15.1 9.55 -18.35 1.1M-26.7,2.2L-27.25 2.25Q-28.1 2.4 -28.55 1.2L-28.9 0.35Q-27.7 0.9 -26.7 2.2"
                    />
                  </svg>
                </button>
                <div>
                  <CardTitle className="text-sm font-semibold text-[#0a2540] dark:text-white">
                    PET
                  </CardTitle>
                </div>
              </div>
            </div>
            <PetHome
              expanded={petExpanded}
              onExpandedChange={setPetExpanded}
            />
          </Card>
        </div>
      </div>
    </div>
  );
}