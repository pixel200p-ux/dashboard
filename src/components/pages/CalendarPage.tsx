import { Button } from "@/components/ui/button";
import { Card, CardDesc, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import {
  nextOccurrence,
  occursOn,
  prevOccurrence,
  type CalendarEvent,
} from "@/engine/calendar";
import {
  formatViDate,
  remainingDays,
  toDate,
  ymd,
} from "@/engine/dates";
import { deleteCalendarEvent, saveCalendarEvent } from "@/lib/api/calendar";
import { useCalendar, useCalendarMutation } from "@/lib/use-calendar";
import { useTodayYmd } from "@/lib/use-today";
import { cn } from "@/lib/utils";
import { addDays, addMonths, format, getDay, startOfMonth, subMonths } from "date-fns";
import { CalendarDays, ChevronLeft, ChevronRight, History, Pencil, Plus, Trash2 } from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import { askEditPin } from "@/lib/edit-pin";
import { CalendarHistoryDialog } from "@/components/pages/CalendarHistoryDialog";

const WEEK = ["T2", "T3", "T4", "T5", "T6", "T7", "CN"];
const WEEKDAY = ["Chủ nhật", "Thứ Hai", "Thứ Ba", "Thứ Tư", "Thứ Năm", "Thứ Sáu", "Thứ Bảy"];

type Draft = {
  id?: string;
  title: string;
  eventDate: string;
  yearly: boolean;
  notes: string;
};

export function CalendarPage() {
  const { data, isPending } = useCalendar();
  const today = useTodayYmd();

  const [cursor, setCursor] = useState(() => startOfMonth(new Date()));
  const [selected, setSelected] = useState(today);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [collapsedYears, setCollapsedYears] = useState<Record<string, boolean>>({});

  const [jumpOpen, setJumpOpen] = useState(false);
  const [jumpText, setJumpText] = useState("");
  const [eventDateText, setEventDateText] = useState("");
  const [historyOpen, setHistoryOpen] = useState(false);

  function goToDate(iso: string) {
    setSelected(iso);
    setCursor(startOfMonth(toDate(iso)));
  }

  function parseJumpDate(raw: string): string | null {
    const t = raw.trim();
    if (/^\d{4}-\d{2}-\d{2}$/.test(t)) {
      const d = new Date(`${t}T00:00:00`);
      if (Number.isNaN(d.getTime())) return null;
      if (
        d.getFullYear() !== Number(t.slice(0, 4)) ||
        d.getMonth() + 1 !== Number(t.slice(5, 7)) ||
        d.getDate() !== Number(t.slice(8, 10))
      ) return null;
      return t;
    }
    const m = t.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/);
    if (!m) return null;
    const dd = m[1].padStart(2, "0");
    const mm = m[2].padStart(2, "0");
    let year = m[3];
    if (year.length === 2) {
      const n = Number(year);
      year = String(n >= 70 ? 1900 + n : 2000 + n);
    }
    const iso = `${year}-${mm}-${dd}`;
    const d = new Date(`${iso}T00:00:00`);
    if (Number.isNaN(d.getTime())) return null;
    if (
      d.getFullYear() !== Number(year) ||
      d.getMonth() + 1 !== Number(mm) ||
      d.getDate() !== Number(dd)
    ) return null;
    return iso;
  }

  function applyJump() {
    const iso = parseJumpDate(jumpText);
    if (!iso) return;
    goToDate(iso);
    setJumpOpen(false);
    setJumpText("");
  }

  function applyEventDate() {
    const iso = parseJumpDate(eventDateText);
    if (!iso) return false;
    setDraft((c) => (c ? { ...c, eventDate: iso } : c));
    return true;
  }

  const saveFn = useCallback(
    (d: Parameters<typeof saveCalendarEvent>[0]) => saveCalendarEvent(d),
    [],
  );
  const deleteFn = useCallback(
    (d: Parameters<typeof deleteCalendarEvent>[0]) => deleteCalendarEvent(d),
    [],
  );
  const saveMut = useCalendarMutation(saveFn);
  const delMut = useCalendarMutation(deleteFn, "Đã xóa mốc");

  const events = useMemo(() => data ?? [], [data]);

  const cells = useMemo(() => {
    const start = startOfMonth(cursor);
    const pad = (getDay(start) + 6) % 7;
    const begin = addDays(start, -pad);
    return Array.from({ length: 42 }, (_, i) => ymd(addDays(begin, i)));
  }, [cursor]);

  const marksByDate = useMemo(() => {
    const map = new Map<string, CalendarEvent[]>();
    for (const iso of cells) map.set(iso, events.filter((ev) => occursOn(ev, iso)));
    return map;
  }, [cells, events]);

  const hotDates = useMemo(() => {
    const set = new Set<string>();
    for (const ev of events) {
      const n = nextOccurrence(ev, today);
      if (n && remainingDays(today, n) <= 3) set.add(n);
    }
    return set;
  }, [events, today]);

  const onSelected = useMemo(
    () => events.filter((ev) => occursOn(ev, selected)),
    [events, selected],
  );

  const cursorYm = useMemo(() => ymd(cursor).slice(0, 7), [cursor]);
  const monthLabel = useMemo(() => format(cursor, "MM/yyyy"), [cursor]);

  const upcoming = useMemo(() => {
    return events
      .map((ev) => {
        const occur = nextOccurrence(ev, today);
        return occur ? { ev, occur, days: remainingDays(today, occur) } : null;
      })
      .filter((x): x is { ev: CalendarEvent; occur: string; days: number } => Boolean(x))
      .sort(
        (a, b) =>
          a.occur.localeCompare(b.occur) || a.ev.title.localeCompare(b.ev.title),
      );
  }, [events, today]);

  const past = useMemo(() => {
    return events
      .map((ev) => {
        const occur = prevOccurrence(ev, today);
        return occur ? { ev, occur } : null;
      })
      .filter((x): x is { ev: CalendarEvent; occur: string } => Boolean(x))
      .sort((a, b) => b.occur.localeCompare(a.occur))
      .slice(0, 10);
  }, [events, today]);

  const historyYears = useMemo(() => {
    const rows: { ev: CalendarEvent; occur: string }[] = [];
    const endY = Number(today.slice(0, 4));
    for (const ev of events) {
      if (!ev.yearly) {
        if (ev.eventDate <= today) rows.push({ ev, occur: ev.eventDate });
        continue;
      }
      const startY = Number(ev.eventDate.slice(0, 4));
      const mmdd = ev.eventDate.slice(5);
      for (let y = endY; y >= startY; y--) {
        const leap = y % 4 === 0 && (y % 100 !== 0 || y % 400 === 0);
        const occur = mmdd === "02-29" && !leap ? `${y}-02-28` : `${y}-${mmdd}`;
        if (occur <= today) rows.push({ ev, occur });
      }
    }
    rows.sort((a, b) => b.occur.localeCompare(a.occur) || a.ev.title.localeCompare(b.ev.title));
    const groups: { year: string; items: typeof rows }[] = [];
    for (const row of rows) {
      const year = row.occur.slice(0, 4);
      const last = groups[groups.length - 1];
      if (last && last.year === year) last.items.push(row);
      else groups.push({ year, items: [row] });
    }
    return groups;
  }, [events, today]);

  function openNew(date = selected) {
    setDraft({ title: "", eventDate: date, yearly: false, notes: "" });
    setEventDateText(formatViDate(date));
  }

  function openEdit(ev: CalendarEvent) {
    setDraft({
      id: ev.id,
      title: ev.title,
      eventDate: ev.eventDate,
      yearly: ev.yearly,
      notes: ev.notes ?? "",
    });
    setEventDateText(formatViDate(ev.eventDate));
  }

  function closeDraft() {
    setDraft(null);
    setEventDateText("");
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!draft) return;
    const title = draft.title.trim();
    if (!title) return;
    const parsedEventDate = parseJumpDate(eventDateText);
    if (!parsedEventDate) return;
    const pin = draft.id ? await askEditPin() : null;
    if (draft.id && !pin) return;

    saveMut.mutate(
      {
        data: {
          id: draft.id,
          pin: draft.id ? pin ?? undefined : undefined,
          title,
          eventDate: parsedEventDate,
          yearly: draft.yearly,
          notes: draft.notes.trim() || undefined,
        },
      },
      { onSuccess: () => closeDraft() },
    );
  }

  if (isPending) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-24 rounded-2xl" />
        <Skeleton className="h-145 rounded-2xl" />
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col gap-5 overflow-hidden">
      <div className="grid min-h-0 flex-1 gap-4 lg:grid-cols-[minmax(0,1.9fr)_minmax(0,1fr)] lg:grid-rows-[minmax(0,1fr)] lg:overflow-hidden">
        <Card className="flex min-h-0 flex-col p-3 sm:p-4">
          <div className="mb-3 flex shrink-0 flex-wrap items-center gap-2">
            <h1
              className="mr-auto cursor-default text-2xl font-semibold tracking-tight tabular-nums"
              title="Nhấp đúp để về hôm nay"
              onDoubleClick={() => goToDate(today)}
            >
              Tháng {monthLabel}
            </h1>
            <div className="flex items-center gap-1">
              <Button type="button" variant="outline" size="icon" aria-label="Tháng trước"
                onClick={() => setCursor((d) => startOfMonth(subMonths(d, 1)))}>
                <ChevronLeft className="h-4 w-4" />
              </Button>
              <Button type="button" variant="outline" onClick={() => goToDate(today)}>Hôm nay</Button>
              <Button type="button" variant="outline" size="icon" aria-label="Tháng sau"
                onClick={() => setCursor((d) => startOfMonth(addMonths(d, 1)))}>
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
            <div className="flex w-full gap-1 sm:w-auto">
              {jumpOpen ? (
                <Input
                  autoFocus
                  aria-label="Đến ngày"
                  className="w-36"
                  placeholder="dd/mm/yyyy"
                  value={jumpText}
                  onChange={(e) => setJumpText(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") applyJump();
                    if (e.key === "Escape") {
                      setJumpOpen(false);
                      setJumpText("");
                    }
                  }}
                  onBlur={applyJump}
                />
              ) : (
                <Button type="button" variant="outline" className="flex-1 gap-1.5 sm:flex-none" onClick={() => setJumpOpen(true)}>
                  <CalendarDays className="h-4 w-4" />
                  Đến ngày
                </Button>
              )}
              <Button type="button" variant="outline" className="flex-1 gap-1.5 sm:flex-none" onClick={() => setHistoryOpen(true)}>
                <History className="h-4 w-4" />
                Lịch sử
              </Button>
            </div>
          </div>

          <div className="grid shrink-0 grid-cols-7 border-b border-border pb-1.5 text-center text-xs font-semibold text-muted-foreground">
            {WEEK.map((d, index) => (
              <div key={d} className={cn(index === 6 && "text-loss")}>{d}</div>
            ))}
          </div>

          <div
            className="grid min-h-0 flex-1 grid-cols-7"
            style={{ gridTemplateRows: "repeat(6, minmax(3rem, 1fr))" }}
          >
            {cells.map((iso) => {
              const inMonth = iso.slice(0, 7) === cursorYm;
              const marks = marksByDate.get(iso) ?? [];
              const isToday = iso === today;
              const isSel = iso === selected;
              const hot = hotDates.has(iso);

              return (
                <button
                  key={iso}
                  type="button"
                  aria-pressed={isSel}
                  aria-label={[formatViDate(iso), ...marks.map((ev) => ev.title)].join(", ")}
                  onClick={() => setSelected(iso)}
                  onDoubleClick={() => openNew(iso)}
                  className={cn(
                    "flex min-h-0 min-w-0 flex-col items-center gap-0.5 overflow-hidden border-b border-border/60 p-1 text-sm transition-colors hover:bg-muted md:items-stretch",
                    !inMonth && "text-muted-foreground opacity-55",
                    isSel && "rounded-lg bg-primary/10 ring-2 ring-inset ring-primary hover:bg-primary/10",
                  )}
                >
                  <span
                    className={cn(
                      "grid h-6 w-6 shrink-0 place-items-center rounded-full font-medium tabular-nums md:self-start",
                      isToday && "bg-primary font-bold text-primary-foreground",
                    )}
                  >
                    {Number(iso.slice(8))}
                  </span>
                  {marks.length > 0 && (
                    <>
                      <span className="flex gap-1 md:hidden">
                        {marks.slice(0, 3).map((ev) => (
                          <span key={ev.id} className={cn("h-1.5 w-1.5 rounded-full", hot ? "bg-warn" : "bg-primary")} />
                        ))}
                      </span>
                      <span className="hidden min-h-0 flex-col gap-0.5 text-left md:flex">
                        {marks.slice(0, 2).map((ev) => (
                          <span
                            key={ev.id}
                            className={cn(
                              "truncate rounded px-1 text-[11px] leading-4 text-foreground",
                              hot ? "bg-warn/25" : "bg-primary/10",
                            )}
                          >
                            {ev.title}
                          </span>
                        ))}
                        {marks.length > 2 && (
                          <span className="px-1 text-[10px] leading-3 text-muted-foreground">+{marks.length - 2} mốc</span>
                        )}
                      </span>
                    </>
                  )}
                </button>
              );
            })}
          </div>
        </Card>

        <div className="flex min-h-0 min-w-0 flex-col gap-4 lg:overflow-y-auto">
          <Card className="shrink-0">
            <div className="flex items-center justify-between gap-3">
              <CardTitle className="tabular-nums">
                {WEEKDAY[getDay(toDate(selected))]}, {formatViDate(selected)}
              </CardTitle>
              <Button type="button" className="shrink-0 gap-1.5" onClick={() => openNew(selected)}>
                <Plus className="h-4 w-4" />
                Thêm mốc
              </Button>
            </div>
            {onSelected.length === 0 ? (
              <p className="mt-2 text-sm text-muted-foreground">Chưa có mốc trong ngày này.</p>
            ) : (
              <ul className="mt-2 divide-y divide-border/70">
                {onSelected.map((ev) => (
                  <li key={ev.id} className="flex items-start gap-2 py-2">
                    <div className="min-w-0 flex-1 break-words">
                      <p className="text-sm font-medium">{ev.title}</p>
                      {ev.notes && <p className="text-xs text-muted-foreground">{ev.notes}</p>}
                    </div>
                    {ev.source !== "CORPORATE_ACTION" && (
                      <div className="flex shrink-0 gap-1">
                        <Button size="icon" variant="ghost" className="h-9 w-9" title="Sửa" aria-label="Sửa" onClick={() => openEdit(ev)}>
                          <Pencil className="h-4 w-4" />
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          className="h-9 w-9 hover:text-loss"
                          title="Xóa"
                          aria-label="Xóa"
                          onClick={async () => {
                            const pin = await askEditPin();
                            if (pin) delMut.mutate({ data: { id: ev.id, pin } });
                          }}
                        >
                          <Trash2 className="h-4 w-4" />
                        </Button>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </Card>

          <Card className="shrink-0">
            <CardTitle>Sắp tới</CardTitle>
            <CardDesc>{upcoming.length} mốc, kể cả mốc lặp năm sau</CardDesc>
            <ul className="mt-2 divide-y divide-border/70">
              {upcoming.length === 0 && (
                <li className="py-2 text-sm text-muted-foreground">Chưa có mốc phía trước.</li>
              )}
              {upcoming.map(({ ev, occur, days }) => (
                <li key={ev.id}>
                  <button type="button" onClick={() => goToDate(occur)} className="flex w-full items-center gap-3 rounded-md py-2 text-left hover:bg-muted">
                    <span className="min-w-0 flex-1 break-words">
                      <span className="block text-sm font-medium">{ev.title}</span>
                      <span className="block text-xs tabular-nums text-muted-foreground">{formatViDate(occur)}</span>
                    </span>
                    <span className={cn("shrink-0 rounded-md px-2 py-1 text-xs font-semibold tabular-nums", days <= 3 ? "bg-warn/25" : "text-muted-foreground")}>
                      {days <= 0 ? "Hôm nay" : `Còn ${days} ngày`}
                    </span>
                  </button>
                </li>
              ))}
            </ul>
          </Card>

          <Card className="shrink-0">
            <CardTitle>Đã qua</CardTitle>
            <CardDesc>10 mốc gần nhất</CardDesc>
            <ul className="mt-2 divide-y divide-border/70">
              {past.length === 0 && (
                <li className="py-2 text-sm text-muted-foreground">Chưa có mốc đã qua.</li>
              )}
              {past.map(({ ev, occur }) => (
                <li key={`${ev.id}:${occur}`}>
                  <button type="button" onClick={() => goToDate(occur)} className="flex w-full items-baseline justify-between gap-3 rounded-md py-2 text-left hover:bg-muted">
                    <span className="min-w-0 break-words text-sm">{ev.title}</span>
                    <span className="shrink-0 text-xs tabular-nums text-muted-foreground">{formatViDate(occur)}</span>
                  </button>
                </li>
              ))}
            </ul>
          </Card>
        </div>
      </div>

      {/* ── Dialog ──────────────────────────────────────── */}
      <Dialog open={!!draft} onOpenChange={(open) => { if (!open) closeDraft(); }}>
        <DialogContent
          title={draft?.id ? "Sửa mốc" : "Thêm mốc"}
          className="bg-white border-[#E2E8F0] dark:border-[#334155] dark:bg-[#162238]"
        >
          {draft && (
            <form className="space-y-4" onSubmit={submit}>
              <div className="rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-3 dark:border-[#334155] dark:bg-[#0F172A]">
                <p className="text-xs leading-5 text-[#64748B] dark:text-[#94A3B8]">
                  Tiêu đề sẽ vào câu thông báo: «Hôm nay là …» / «Còn 3 ngày nữa đến …»
                </p>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-[#0F172A] dark:text-[#94A3B8]">
                  Tiêu đề
                </Label>
                <Input
                  className="h-10 rounded-xl border-[#E2E8F0] bg-white text-[#0F172A] focus-visible:border-[#0F172A] focus-visible:ring-2 focus-visible:ring-[#0F172A]/10 dark:border-[#334155] dark:bg-[#0F172A] dark:text-white dark:focus-visible:border-[#94A3B8] dark:focus-visible:ring-[#334155]"
                  value={draft.title}
                  onChange={(e) => setDraft({ ...draft, title: e.target.value })}
                  placeholder="ngày họp FED"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-[#0F172A] dark:text-[#94A3B8]">
                  Ngày
                </Label>
                <div className="flex gap-2">
                  <Input
                    className="h-10 flex-1 rounded-xl border-[#E2E8F0] bg-white text-[#0F172A] focus-visible:border-[#0F172A] focus-visible:ring-2 focus-visible:ring-[#0F172A]/10 dark:border-[#334155] dark:bg-[#0F172A] dark:text-white dark:focus-visible:border-[#94A3B8] dark:focus-visible:ring-[#334155]"
                    placeholder="dd/mm/yyyy"
                    value={eventDateText}
                    onChange={(e) => {
                      const value = e.target.value;
                      setEventDateText(value);
                      const iso = parseJumpDate(value);
                      if (iso) {
                        setDraft((c) => (c ? { ...c, eventDate: iso } : c));
                      }
                    }}
                    onBlur={applyEventDate}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        applyEventDate();
                      }
                      if (e.key === "Escape") {
                        setEventDateText(formatViDate(draft.eventDate));
                      }
                    }}
                    required
                  />
                  <Button
                    type="button"
                    variant="outline"
                    className="h-10 shrink-0 rounded-xl border-[#E2E8F0] bg-[#F8FAFC] px-3 text-[#0F172A] hover:bg-[#E2E8F0] dark:border-[#334155] dark:bg-[#354969] dark:text-[#94A3B8] dark:hover:bg-[#0F172A] dark:hover:text-white"
                    onClick={() => {
                      setEventDateText(formatViDate(selected));
                      setDraft((c) => (c ? { ...c, eventDate: selected } : c));
                    }}
                    title="Dùng ngày đang chọn"
                  >
                    <CalendarDays className="h-4 w-4" />
                  </Button>
                </div>
                <p className="text-[11px] text-[#64748B] dark:text-[#94A3B8]">
                  Nhập dd/mm/yyyy hoặc dd-mm-yyyy
                </p>
              </div>

              <div className="flex items-center justify-between gap-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3.5 py-3 dark:border-[#334155] dark:bg-[#0F172A]">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-[#0F172A] dark:text-white">Lặp hàng năm</p>
                  <p className="mt-0.5 text-xs leading-5 text-[#64748B] dark:text-[#94A3B8]">
                    Cùng ngày mỗi năm (vd. đáo hạn phái sinh)
                  </p>
                </div>
                <Switch
                  checked={draft.yearly}
                  onCheckedChange={(v) => setDraft({ ...draft, yearly: v })}
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold text-[#0F172A] dark:text-[#94A3B8]">
                  Ghi chú (tùy chọn)
                </Label>
                <Input
                  className="h-10 rounded-xl border-[#E2E8F0] bg-white text-[#0F172A] focus-visible:border-[#0F172A] focus-visible:ring-2 focus-visible:ring-[#0F172A]/10 dark:border-[#334155] dark:bg-[#0F172A] dark:text-white dark:focus-visible:border-[#94A3B8] dark:focus-visible:ring-[#334155]"
                  value={draft.notes}
                  onChange={(e) => setDraft({ ...draft, notes: e.target.value })}
                />
              </div>

              {/* Submit Button */}
              <Button
                type="submit"
                className="h-10 w-full rounded-xl bg-[#0F172A] font-medium text-white shadow-sm transition hover:bg-[#354969] dark:bg-white dark:text-[#0F172A] dark:shadow-none dark:hover:bg-[#E2E8F0]"
                disabled={saveMut.isPending}
              >
                {saveMut.isPending ? "Đang lưu..." : "Lưu mốc"}
              </Button>
            </form>
          )}
        </DialogContent>
      </Dialog>

      <CalendarHistoryDialog
        open={historyOpen}
        onOpenChange={setHistoryOpen}
        historyYears={historyYears}
        collapsedYears={collapsedYears}
        setCollapsedYears={setCollapsedYears}
        goToDate={goToDate}
      />
    </div>
  );
}
