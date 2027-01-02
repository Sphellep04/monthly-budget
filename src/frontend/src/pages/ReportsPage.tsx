import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { PencilSimpleIcon, XIcon } from "@phosphor-icons/react";
import { type ReactNode, useDeferredValue, useMemo, useState } from "react";
import { Cell, Pie, PieChart, ResponsiveContainer } from "recharts";
import { toast } from "sonner";
import { Art, ArtTile } from "../components/Art";
import { ExpenseEditDialog } from "../components/ExpenseEditDialog";
import { QueryErrorState } from "../components/QueryErrorState";
import { ItemsList } from "../components/ReceiptCapture";
import {
  useAllBudgets,
  useGetExpensesInRange,
  useIncomeInRange,
} from "../hooks/useBudget";
import { CATEGORY_COLORS, artFor } from "../lib/categoryStyle";
import { toLocalISODate } from "../lib/localDate";
import {
  countsFrom,
  getMonthStart,
  incomeWindow,
  monthKey,
  monthOf,
} from "../lib/payMonth";
import {
  type BudgetLine,
  type DateRange,
  type PeriodPreset,
  type ReportFilters,
  WEEKDAYS,
  applyFilters,
  bucketByTime,
  budgetByMonth,
  budgetKeyById,
  comparison,
  cumulative,
  daysInclusive,
  inRange,
  percentChange,
  presetRange,
  smoothPath,
  spendingByBudget,
  spendingByWeekday,
  sumCents,
  topPlaces,
  wholeMonths,
} from "../lib/report";
import { buildReportDocument, reportFileName } from "../lib/reportDocument";
import { saveFile } from "../lib/saveFile";
import type { Expense } from "../types";
import { formatCents, formatMoney } from "../types";

// ── Labels ────────────────────────────────────────────────────────────────────

const PRESETS: { key: PeriodPreset; label: string }[] = [
  { key: "month", label: "Month" },
  { key: "quarter", label: "3 months" },
  { key: "year", label: "Year" },
  { key: "custom", label: "Custom" },
];

const NO_FILTERS: ReportFilters = {
  budget: null,
  time: null,
  weekday: null,
  place: null,
};

function formatDate(iso: string, options: Intl.DateTimeFormatOptions): string {
  const [y, m, d = 1] = iso.split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("en-GB", options);
}

const fullDate = (iso: string) =>
  formatDate(iso, { day: "numeric", month: "short", year: "numeric" });

const bucketLabel = (key: string) =>
  key.length === 7
    ? formatDate(key, { month: "long", year: "numeric" })
    : formatDate(key, { weekday: "short", day: "numeric", month: "short" });

const dateLabel = (range: DateRange) =>
  `${fullDate(range.start)} to ${fullDate(range.end)}`;

function rangeLabel(range: DateRange): string {
  const months = wholeMonths(range);
  const month = (iso: string) =>
    formatDate(monthKey(iso), { month: "long", year: "numeric" });
  if (months === 1) return month(range.start);
  if (months === 12 && monthOf(range.start).month === 1)
    return String(monthOf(range.start).year);
  if (months > 1) return `${month(range.start)} to ${month(range.end)}`;
  return dateLabel(range);
}

function changeText(current: bigint, previous: bigint, than: string) {
  const change = percentChange(current, previous);
  if (change == null) return "No earlier spending to compare with";
  if (change === 0) return `Same as ${than}`;
  return `${Math.abs(change)}% ${change > 0 ? "more" : "less"} than ${than}`;
}

function readAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

// ── Pieces ────────────────────────────────────────────────────────────────────

function Panel({
  title,
  className,
  children,
}: {
  title: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section
      className={cn(
        "min-w-0 rounded-3xl border border-border bg-card p-4 md:p-5",
        className,
      )}
    >
      <h2 className="font-display text-lg font-bold text-foreground tracking-tight mb-3">
        {title}
      </h2>
      {children}
    </section>
  );
}

function Kpi({
  label,
  value,
  sub,
  color,
  negative,
}: {
  label: string;
  value: string;
  sub?: string;
  color: string;
  negative?: boolean;
}) {
  return (
    <div
      className="min-w-0 rounded-3xl p-4"
      style={{ backgroundColor: `${color}1A` }}
    >
      <p className="text-sm text-foreground/80">{label}</p>
      <p
        className={cn(
          "font-display text-[1.35rem] md:text-3xl font-bold tracking-tight tabular-nums truncate",
          negative ? "text-destructive" : "text-foreground",
        )}
      >
        {value}
      </p>
      {sub && (
        <p className="text-sm text-foreground/80 mt-0.5 leading-snug">{sub}</p>
      )}
    </div>
  );
}

interface Series {
  key: string;
  name: string;
  color: string;
}

/** Columns over time, split by budget. */
function TimeChart({
  range,
  expenses,
  series,
  keyById,
  selected,
  onSelect,
}: {
  range: DateRange;
  expenses: Expense[];
  series: Series[];
  keyById: Map<bigint, string>;
  selected: string | null;
  onSelect: (key: string | null) => void;
}) {
  const [hovered, setHovered] = useState<string | null>(null);
  const totals = useMemo(
    () => bucketByTime(expenses, range),
    [expenses, range],
  );
  const stacks = useMemo(
    () =>
      series.map((s) => ({
        ...s,
        buckets: bucketByTime(
          expenses.filter(
            (e) => (keyById.get(e.budgetId) ?? "unknown") === s.key,
          ),
          range,
        ),
      })),
    [series, expenses, keyById, range],
  );
  const max = totals.reduce((m, b) => (b.cents > m ? b.cents : m), 0n);
  const shownIndex = totals.findIndex((b) => b.key === (hovered ?? selected));
  const peakIndex = totals.findIndex((b) => b.cents === max);
  const index = shownIndex >= 0 ? shownIndex : peakIndex;
  const readout = totals[index];
  const isMonthly = totals[0]?.key.length === 7;
  const every = Math.max(1, Math.ceil(totals.length / 7));

  return (
    <div>
      <div className="min-h-[3.25rem] mb-2" aria-live="polite">
        {readout && max > 0n ? (
          <>
            <p className="text-base text-foreground">
              <span className="font-semibold tabular-nums">
                {formatCents(readout.cents)}
              </span>{" "}
              <span className="text-muted-foreground">
                {isMonthly ? "in" : "on"} {bucketLabel(readout.key)}
                {shownIndex < 0 && ", the highest"}
              </span>
            </p>
            <p className="flex flex-wrap gap-x-3 text-sm text-muted-foreground">
              {stacks
                .filter((s) => s.buckets[index].cents > 0n)
                .sort((a, b) =>
                  Number(b.buckets[index].cents - a.buckets[index].cents),
                )
                .slice(0, 3)
                .map((s) => (
                  <span
                    key={s.key}
                    className="inline-flex items-center gap-1.5"
                  >
                    <span
                      className="w-2.5 h-2.5 rounded-full"
                      style={{ backgroundColor: s.color }}
                    />
                    {s.name}
                  </span>
                ))}
            </p>
          </>
        ) : (
          <p className="text-base text-muted-foreground">
            Nothing spent in this selection
          </p>
        )}
      </div>
      <div
        className="flex items-end h-52 lg:h-80 border-b border-border"
        onPointerLeave={() => setHovered(null)}
      >
        {totals.map((b, i) => {
          const isSelected = selected === b.key;
          return (
            <button
              key={b.key}
              type="button"
              aria-pressed={isSelected}
              aria-label={`${bucketLabel(b.key)}: ${formatCents(b.cents)}`}
              onClick={() => onSelect(isSelected ? null : b.key)}
              onPointerEnter={() => setHovered(b.key)}
              onFocus={() => setHovered(b.key)}
              onBlur={() => setHovered(null)}
              className={cn(
                "flex-1 h-full flex flex-col justify-end items-center px-px rounded-t transition-opacity focus-visible:outline-none focus-visible:bg-muted",
                selected && !isSelected && "opacity-30",
                !selected && hovered && hovered !== b.key && "opacity-60",
              )}
            >
              {b.cents > 0n && (
                <span
                  className="flex flex-col-reverse gap-px w-full max-w-9 rounded-t-[5px] overflow-hidden"
                  style={{
                    height: `max(${(Number(b.cents) / Number(max)) * 100}%, 4px)`,
                  }}
                >
                  {stacks.map((s) =>
                    s.buckets[i].cents > 0n ? (
                      <span
                        key={s.key}
                        className="block w-full min-h-px"
                        style={{
                          backgroundColor: s.color,
                          flexGrow: Number(s.buckets[i].cents),
                          flexBasis: 0,
                        }}
                      />
                    ) : null,
                  )}
                </span>
              )}
            </button>
          );
        })}
      </div>
      <div className="flex mt-1.5" aria-hidden="true">
        {totals.map((b, i) => (
          <span
            key={b.key}
            className="flex-1 flex justify-center w-0 text-sm text-muted-foreground whitespace-nowrap"
          >
            {i % every === 0
              ? isMonthly
                ? formatDate(b.key, { month: "short" })
                : Number(b.key.slice(8))
              : ""}
          </span>
        ))}
      </div>
    </div>
  );
}

function ShareChart({
  lines,
  colorOf,
  selected,
  onSelect,
}: {
  lines: BudgetLine[];
  colorOf: (key: string) => string;
  selected: string | null;
  onSelect: (key: string | null) => void;
}) {
  const data = lines
    .filter((l) => l.cents > 0n)
    .map((l) => ({ key: l.key, name: l.name, value: Number(l.cents) }));
  const total = data.reduce((sum, d) => sum + d.value, 0);
  if (total === 0) {
    return (
      <p className="text-base text-muted-foreground py-10 text-center">
        Nothing spent in this selection
      </p>
    );
  }
  const focus = data.find((d) => d.key === selected) ?? data[0];
  const toggle = (key: string) => onSelect(selected === key ? null : key);

  return (
    <div>
      <div className="relative h-52" aria-hidden="true">
        <ResponsiveContainer width="100%" height="100%">
          <PieChart>
            <Pie
              data={data}
              dataKey="value"
              innerRadius="66%"
              outerRadius="100%"
              startAngle={90}
              endAngle={-270}
              paddingAngle={data.length > 1 ? 1.5 : 0}
              cornerRadius={4}
              stroke="none"
              isAnimationActive={false}
              onClick={(_, i) => toggle(data[i].key)}
              className="cursor-pointer outline-none"
            >
              {data.map((d) => (
                <Cell
                  key={d.key}
                  fill={colorOf(d.key)}
                  fillOpacity={selected && selected !== d.key ? 0.25 : 1}
                />
              ))}
            </Pie>
          </PieChart>
        </ResponsiveContainer>
        <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
          <span className="font-display text-3xl font-bold text-foreground">
            {Math.round((focus.value / total) * 100)}%
          </span>
          <span className="text-sm text-muted-foreground max-w-28 truncate">
            {focus.name}
          </span>
        </div>
      </div>
      <ul className="mt-3">
        {data.map((d) => (
          <li key={d.key}>
            <button
              type="button"
              aria-pressed={selected === d.key}
              onClick={() => toggle(d.key)}
              className={cn(
                "w-full min-h-10 flex items-center gap-2.5 rounded-xl px-2 text-left text-base hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                selected === d.key && "bg-muted font-semibold",
              )}
            >
              <span
                className="w-3 h-3 rounded-full shrink-0"
                style={{ backgroundColor: colorOf(d.key) }}
              />
              <span className="flex-1 truncate">{d.name}</span>
              <span className="tabular-nums whitespace-nowrap">
                {formatMoney(d.value)}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Each budget's spending with its limit marked on the same scale. */
function LimitChart({
  lines,
  colorOf,
  selected,
  onSelect,
}: {
  lines: BudgetLine[];
  colorOf: (key: string) => string;
  selected: string | null;
  onSelect: (key: string | null) => void;
}) {
  const max = lines.reduce(
    (m, l) => Math.max(m, Number(l.cents), Number(l.limitCents ?? 0n)),
    1,
  );
  return (
    <ul className="space-y-1">
      {lines.map((l) => {
        const over = l.limitCents != null && l.cents > l.limitCents;
        return (
          <li key={l.key}>
            <button
              type="button"
              aria-pressed={selected === l.key}
              onClick={() => onSelect(selected === l.key ? null : l.key)}
              className={cn(
                "w-full rounded-xl px-2 py-2 text-left hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                selected && selected !== l.key && "opacity-45",
              )}
            >
              <span className="flex justify-between gap-3 text-base">
                <span className="font-medium truncate">{l.name}</span>
                <span className="font-semibold tabular-nums whitespace-nowrap">
                  {formatMoney(l.cents)}
                </span>
              </span>
              <span className="relative block h-3 rounded-full bg-muted my-1.5">
                <span
                  className="absolute inset-y-0 left-0 rounded-full"
                  style={{
                    width: `${(Number(l.cents) / max) * 100}%`,
                    backgroundColor: colorOf(l.key),
                  }}
                />
                {l.limitCents != null && (
                  <span
                    className="absolute -inset-y-1 w-[3px] rounded-full bg-foreground ring-2 ring-card"
                    style={{
                      left: `calc(${(Number(l.limitCents) / max) * 100}% - 3px)`,
                    }}
                  />
                )}
              </span>
              {l.limitCents != null && (
                <span
                  className={cn(
                    "block text-sm",
                    over
                      ? "text-destructive font-medium"
                      : "text-muted-foreground",
                  )}
                >
                  {over
                    ? `${formatMoney(l.cents - l.limitCents)} over ${formatMoney(l.limitCents)}`
                    : l.cents === l.limitCents
                      ? `All of ${formatMoney(l.limitCents)} used`
                      : `${formatMoney(l.limitCents - l.cents)} left of ${formatMoney(l.limitCents)}`}
                </span>
              )}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

function WeekdayChart({
  expenses,
  selected,
  onSelect,
}: {
  expenses: Expense[];
  selected: number | null;
  onSelect: (day: number | null) => void;
}) {
  const totals = spendingByWeekday(expenses);
  const max = totals.reduce((m, v) => (v > m ? v : m), 0n);
  return (
    <ul className="space-y-1.5">
      {WEEKDAYS.map((day, i) => (
        <li key={day}>
          <button
            type="button"
            aria-pressed={selected === i}
            onClick={() => onSelect(selected === i ? null : i)}
            className={cn(
              "w-full min-h-9 flex items-center gap-3 rounded-xl text-base hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
              selected != null && selected !== i && "opacity-45",
            )}
          >
            <span className="w-10 text-left text-muted-foreground">
              {day.slice(0, 3)}
            </span>
            <span className="flex-1 h-5">
              <span
                className="block h-full rounded-md bg-[#0FA3B5]"
                style={{
                  width:
                    max > 0n
                      ? `${(Number(totals[i]) / Number(max)) * 100}%`
                      : 0,
                }}
              />
            </span>
            <span className="tabular-nums text-right whitespace-nowrap">
              {formatMoney(totals[i])}
            </span>
          </button>
        </li>
      ))}
    </ul>
  );
}

const LINE_W = 320;
const LINE_H = 140;

/** This period's running total against the one before. */
function RunningTotal({
  current,
  previous,
  range,
  previousRange,
  until,
}: {
  current: Expense[];
  previous: Expense[];
  range: DateRange;
  previousRange: DateRange;
  until: string;
}) {
  // Every day, even for a year, so the two lines share one scale.
  const perDay = (list: Expense[], r: DateRange) => {
    const out: number[] = Array(daysInclusive(r)).fill(0);
    for (const e of list) {
      const i = daysInclusive({ start: r.start, end: e.date }) - 1;
      if (i >= 0 && i < out.length) out[i] += Number(e.amountCents);
    }
    return cumulative(out);
  };
  const length = Math.max(
    daysInclusive(range),
    daysInclusive(previousRange),
    2,
  );
  const now = perDay(current, range).slice(
    0,
    daysInclusive({ start: range.start, end: until }),
  );
  const before = perDay(previous, previousRange);
  const max = Math.max(
    now[now.length - 1] ?? 0,
    before[before.length - 1] ?? 0,
    1,
  );
  // About 60 points is as smooth as the eye can tell.
  const toPath = (values: number[]) => {
    const step = Math.max(1, Math.floor(values.length / 60));
    const points: [number, number][] = [];
    values.forEach((v, i) => {
      if (i % step === 0 || i === values.length - 1)
        points.push([
          (i / (length - 1)) * LINE_W,
          LINE_H - (v / max) * (LINE_H - 8),
        ]);
    });
    return { d: smoothPath(points), end: points[points.length - 1] };
  };
  const a = toPath(now);
  const b = toPath(before);

  return (
    <div>
      <svg
        viewBox={`0 -6 ${LINE_W} ${LINE_H + 8}`}
        className="w-full h-auto overflow-visible"
        role="img"
        aria-label={`Running total ${formatCents(now[now.length - 1] ?? 0)}, against ${formatCents(before[before.length - 1] ?? 0)} for the period before`}
      >
        <defs>
          <linearGradient id="run-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#12A15F" stopOpacity="0.28" />
            <stop offset="1" stopColor="#12A15F" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path
          d={`M0 ${LINE_H}H${LINE_W}`}
          className="stroke-border"
          strokeWidth="1"
        />
        <path
          d={b.d}
          fill="none"
          stroke="#D99A00"
          strokeWidth="2.5"
          strokeDasharray="1 6"
          strokeLinecap="round"
        />
        {a.end && (
          <>
            <path
              d={`${a.d}L${a.end[0]} ${LINE_H}L0 ${LINE_H}Z`}
              fill="url(#run-fill)"
            />
            <path
              d={a.d}
              fill="none"
              stroke="#12A15F"
              strokeWidth="3"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <circle
              cx={a.end[0]}
              cy={a.end[1]}
              r="5.5"
              fill="#12A15F"
              className="stroke-card"
              strokeWidth="2.5"
            />
          </>
        )}
      </svg>
      <div className="grid grid-cols-2 gap-3 mt-3 text-base">
        <p>
          <span className="block h-1 w-8 rounded-full bg-[#12A15F] mb-1" />
          <span className="block font-semibold tabular-nums">
            {formatMoney(now[now.length - 1] ?? 0)}
          </span>
          <span className="block text-sm text-muted-foreground">
            This period
          </span>
        </p>
        <p>
          <span className="block w-8 border-t-4 border-dotted border-[#D99A00] mb-1" />
          <span className="block font-semibold tabular-nums">
            {formatMoney(before[before.length - 1] ?? 0)}
          </span>
          <span className="block text-sm text-muted-foreground">
            The whole period before
          </span>
        </p>
      </div>
    </div>
  );
}

/** Budgets down, months across; the stronger the colour, the more was spent. */
function MonthMatrix({
  lines,
  expenses,
  range,
  keyById,
  colorOf,
}: {
  lines: BudgetLine[];
  expenses: Expense[];
  range: DateRange;
  keyById: Map<bigint, string>;
  colorOf: (key: string) => string;
}) {
  const { months, cells } = budgetByMonth(expenses, range, keyById);
  const totals = months.map((m) =>
    lines.reduce((sum, l) => sum + (cells.get(`${l.key}|${m}`) ?? 0n), 0n),
  );
  return (
    <div className="overflow-x-auto -mx-4 px-4 md:-mx-5 md:px-5">
      <table className="w-full border-separate border-spacing-1 text-sm tabular-nums">
        <thead>
          <tr className="text-muted-foreground">
            <th className="text-left font-medium">Budget</th>
            {months.map((m) => (
              <th key={m} className="font-medium text-right px-2">
                {formatDate(m, { month: "short" })}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {lines.map((l) => {
            const max = months.reduce(
              (m, k) => Math.max(m, Number(cells.get(`${l.key}|${k}`) ?? 0n)),
              1,
            );
            return (
              <tr key={l.key}>
                <th className="text-left font-medium text-foreground pr-2 max-w-36 truncate">
                  {l.name}
                </th>
                {months.map((m) => {
                  const v = Number(cells.get(`${l.key}|${m}`) ?? 0n);
                  const strength = Math.round((v / max) * 70 + 12);
                  return (
                    <td
                      key={m}
                      className="rounded-lg px-2 py-2 text-right text-foreground whitespace-nowrap"
                      style={
                        v > 0
                          ? {
                              backgroundColor: `${colorOf(l.key)}${strength.toString(16).padStart(2, "0")}`,
                            }
                          : undefined
                      }
                    >
                      {v > 0
                        ? formatMoney(Math.round(v / 100) * 100).slice(2)
                        : "-"}
                    </td>
                  );
                })}
              </tr>
            );
          })}
          <tr className="font-semibold">
            <th className="text-left">Total</th>
            {totals.map((t, i) => (
              <td key={months[i]} className="text-right px-2 whitespace-nowrap">
                {formatMoney((t / 100n) * 100n).slice(2)}
              </td>
            ))}
          </tr>
        </tbody>
      </table>
    </div>
  );
}

function ExpenseTable({
  expenses,
  styleOf,
}: {
  expenses: Expense[];
  styleOf: (e: Expense) => { name: string; category: string; color: string };
}) {
  const [sort, setSort] = useState<"date" | "amount">("date");
  const [visible, setVisible] = useState(25);
  const [editing, setEditing] = useState<Expense | null>(null);
  const sorted = useMemo(
    () =>
      [...expenses].sort((a, b) =>
        sort === "amount"
          ? Number(b.amountCents - a.amountCents)
          : b.date.localeCompare(a.date),
      ),
    [expenses, sort],
  );

  return (
    <div>
      <div className="flex gap-2 mb-1">
        {(["date", "amount"] as const).map((key) => (
          <button
            key={key}
            type="button"
            aria-pressed={sort === key}
            onClick={() => setSort(key)}
            className={cn(
              "min-h-11 px-4 rounded-full text-base font-medium transition-colors",
              sort === key
                ? "bg-foreground text-background"
                : "bg-muted text-foreground",
            )}
          >
            {key === "date" ? "Newest first" : "Largest first"}
          </button>
        ))}
      </div>
      <ul>
        {sorted.map((e, i) => {
          const { name, category, color } = styleOf(e);
          return (
            <li
              key={e.id.toString()}
              className={cn(
                "items-center gap-3.5",
                i < visible ? "flex" : "hidden",
              )}
            >
              <ArtTile
                name={artFor(name, category)}
                color={color}
                className="w-12 h-12"
              />
              <div className="flex flex-1 min-w-0 items-center gap-3 py-3 border-b border-border">
                <div className="min-w-0 flex-1">
                  <p className="text-base font-medium text-foreground truncate">
                    {e.notes?.trim() || name}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {fullDate(e.date)}
                    {e.notes?.trim() ? `, ${name}` : ""}
                    {e.receiptUrl && (
                      <>
                        {", "}
                        <a
                          href={e.receiptUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="text-primary underline underline-offset-2"
                        >
                          receipt
                        </a>
                      </>
                    )}
                  </p>
                  <ItemsList items={e.items} />
                </div>
                <span className="text-base font-semibold text-foreground tabular-nums whitespace-nowrap">
                  {formatCents(e.amountCents)}
                </span>
                {e.id >= 0n && (
                  <Button
                    variant="ghost"
                    size="icon"
                    className="size-10 -mr-2 rounded-full text-muted-foreground"
                    aria-label={`Edit ${e.notes?.trim() || name}`}
                    onClick={() => setEditing(e)}
                  >
                    <PencilSimpleIcon className="size-5" />
                  </Button>
                )}
              </div>
            </li>
          );
        })}
      </ul>
      {editing && (
        <ExpenseEditDialog
          key={editing.id.toString()}
          expense={editing}
          onClose={() => setEditing(null)}
        />
      )}
      {sorted.length > visible && (
        <Button
          variant="outline"
          className="w-full h-11 mt-3"
          onClick={() => setVisible((v) => v + 100)}
        >
          Show more ({sorted.length - visible} left)
        </Button>
      )}
    </div>
  );
}

// ── Page ──────────────────────────────────────────────────────────────────────

export function ReportsPage() {
  const [today] = useState(() => new Date());
  const [preset, setPreset] = useState<PeriodPreset>("month");
  const [offset, setOffset] = useState(0);
  const [custom, setCustom] = useState(() => presetRange("month", today));
  const [filters, setFilters] = useState<ReportFilters>(NO_FILTERS);
  const [search, setSearch] = useState("");
  const [exporting, setExporting] = useState<"pdf" | "xlsx" | null>(null);
  const query = useDeferredValue(search.trim().toLowerCase());
  const filterBy = (change: Partial<ReportFilters>) =>
    setFilters((f) => ({ ...f, ...change }));

  const range = useMemo(
    () => (preset === "custom" ? custom : presetRange(preset, today, offset)),
    [preset, custom, today, offset],
  );
  const isValid = !!range.start && !!range.end && range.start <= range.end;
  const compare = comparison(
    isValid ? range : presetRange("month", today),
    today,
  );
  // The full period before, for the running total; `compare` trims it to match.
  const previousRange = {
    start: compare.previous.start,
    end: wholeMonths(range)
      ? comparison(range, new Date(9999, 0, 1)).previous.end
      : compare.previous.end,
  };

  const currentQuery = useGetExpensesInRange(range.start, range.end, isValid);
  const previousQuery = useGetExpensesInRange(
    previousRange.start,
    previousRange.end,
    isValid,
  );
  const incomeQuery = useIncomeInRange(
    isValid ? incomeWindow(range.start) : range.start,
    range.end,
    isValid,
  );
  const budgetsQuery = useAllBudgets();
  const queries = [currentQuery, previousQuery, incomeQuery, budgetsQuery];
  const isLoading = queries.some((q) => q.isLoading);
  const isError = queries.some((q) => q.isError && q.data == null);
  const isStale = queries.some((q) => q.isPlaceholderData);

  const expenses = currentQuery.data ?? [];
  const previousAll = previousQuery.data ?? [];
  const budgets = budgetsQuery.data ?? [];

  const keyById = useMemo(() => budgetKeyById(budgets), [budgets]);
  const byId = useMemo(() => new Map(budgets.map((b) => [b.id, b])), [budgets]);
  // The newest month's colour, so a budget is one colour across the report.
  const colorByKey = useMemo(() => {
    const newestFirst = [...budgets].sort((a, b) =>
      Number(b.year * 12n + b.month - (a.year * 12n + a.month)),
    );
    const colors = new Map<string, string>();
    for (const b of newestFirst) {
      const key = keyById.get(b.id) ?? "";
      if (!colors.has(key)) colors.set(key, b.color);
    }
    return colors;
  }, [budgets, keyById]);
  const colorOf = (key: string) => colorByKey.get(key) ?? CATEGORY_COLORS.Other;
  const styleOf = (e: Expense) => {
    const b = byId.get(e.budgetId);
    return {
      name: b?.name ?? "Unknown",
      category: b?.category ?? "",
      color: colorOf(keyById.get(e.budgetId) ?? ""),
    };
  };

  const view = (except?: keyof ReportFilters) =>
    applyFilters(expenses, filters, range, keyById, except);
  const selected = view();
  // A bar in this period has no twin in the last one, so drop that filter.
  const previous = applyFilters(
    previousAll,
    { ...filters, time: null },
    previousRange,
    keyById,
  );
  const listed = query
    ? selected.filter((e) =>
        `${e.notes ?? ""} ${styleOf(e).name} ${e.items?.map((i) => i.name).join(" ") ?? ""}`
          .toLowerCase()
          .includes(query),
      )
    : selected;

  const allLines = spendingByBudget(expenses, [], budgets, range);
  const series = allLines
    .filter((l) => l.cents > 0n)
    .map((l) => ({ key: l.key, name: l.name, color: colorOf(l.key) }));
  const isPartial =
    filters.time != null || filters.weekday != null || filters.place != null;
  const lines = spendingByBudget(view("budget"), [], budgets, range)
    // A limit covers the whole period, so it means nothing for part of one.
    .map((l) => (isPartial ? { ...l, limitCents: null } : l))
    .filter((l) => l.cents > 0n || (l.limitCents != null && !isPartial));
  const places = topPlaces(view("place"), 6);

  const total = sumCents(selected);
  // Pay that came early counts in the month it's for.
  const incomes = (incomeQuery.data ?? []).filter((i) => {
    const from = wholeMonths(range) ? countsFrom(i) : i.date;
    return from >= range.start && from <= range.end;
  });
  const income = incomes.reduce((sum, i) => sum + i.amountCents, 0n);
  const saved = income - sumCents(expenses);
  const than =
    preset === "custom"
      ? "the period before"
      : compare.current.end === range.end
        ? rangeLabel(compare.previous)
        : preset === "year"
          ? "by this point last year"
          : preset === "month"
            ? "by this point last month"
            : "by this point in the 3 months before";
  const change = changeText(
    sumCents(inRange(selected, compare.current)),
    sumCents(inRange(previous, compare.previous)),
    than,
  );
  const perDay = Math.round(
    Number(sumCents(inRange(selected, compare.current))) /
      daysInclusive(compare.current),
  );
  const biggest = selected.reduce<Expense | null>(
    (m, e) => (!m || e.amountCents > m.amountCents ? e : m),
    null,
  );
  const hasFilter = Object.values(filters).some((f) => f != null);
  const isMultiMonth = wholeMonths(range) > 1;

  function choosePeriod(next: PeriodPreset, nextOffset = 0) {
    if (next === "custom") setCustom(range);
    setPreset(next);
    setOffset(nextOffset);
    filterBy({ time: null });
  }

  async function handleExport(kind: "pdf" | "xlsx") {
    setExporting(kind);
    try {
      const doc = buildReportDocument({
        period: rangeLabel(range),
        span: getMonthStart() > 1 && wholeMonths(range) ? dateLabel(range) : "",
        range,
        filters: [
          filters.budget &&
            (allLines.find((l) => l.key === filters.budget)?.name ?? "Unknown"),
          filters.time && bucketLabel(filters.time),
          filters.weekday != null && `${WEEKDAYS[filters.weekday]}s`,
          filters.place,
        ].filter((f): f is string => !!f),
        madeOn: fullDate(toLocalISODate(today)),
        perDayCents: perDay,
        change: filters.time ? "" : change,
        expenses: selected,
        incomes,
        budgets,
        keyById,
        colorOf,
      });
      // The pictures are a nicety: without them the file is still complete.
      const art = await fetch(
        kind === "pdf" ? "/export/header.jpg" : "/export/logo.png",
      )
        .then((r) => (r.ok ? r.blob() : null))
        .catch(() => null);
      const blob =
        kind === "pdf"
          ? (await import("../lib/reportPdf")).buildReportPdf(
              doc,
              art && (await readAsDataUrl(art)),
            )
          : await (await import("../lib/reportExcel")).buildReportExcel(
              doc,
              art && (await art.arrayBuffer()),
            );
      await saveFile(blob, reportFileName(doc, kind));
    } catch (e) {
      console.error(e);
      toast.error("Couldn't make the file", {
        description: "Check your connection and try again.",
      });
    } finally {
      setExporting(null);
    }
  }

  return (
    <div className="page-enter p-4 md:p-6 max-w-7xl mx-auto space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <Art
            name="idea"
            className="hidden min-[380px]:block w-16 h-16 md:w-20 md:h-20 shrink-0"
          />
          <div className="min-w-0">
            <h1 className="font-display text-3xl font-bold text-foreground tracking-tight">
              Report
            </h1>
            <p className="text-base text-muted-foreground">
              {isValid ? rangeLabel(range) : "Choose two dates"}
            </p>
            {isValid && getMonthStart() > 1 && wholeMonths(range) > 0 && (
              <p className="text-sm text-muted-foreground">
                {dateLabel(range)}
              </p>
            )}
          </div>
        </div>
        <div className="flex gap-2 shrink-0">
          {(["pdf", "xlsx"] as const).map((kind) => (
            <Button
              key={kind}
              variant="outline"
              className="h-11 px-3"
              onClick={() => handleExport(kind)}
              disabled={
                !isValid || isStale || !!exporting || selected.length === 0
              }
            >
              {exporting === kind
                ? "Making…"
                : kind === "pdf"
                  ? "PDF"
                  : "Excel"}
            </Button>
          ))}
        </div>
      </div>

      {/* Period */}
      <div className="flex flex-col md:flex-row md:items-center gap-3">
        <div className="grid grid-cols-4 gap-1 rounded-full bg-muted p-1 md:w-[26rem]">
          {PRESETS.map((p) => (
            <button
              key={p.key}
              type="button"
              aria-pressed={preset === p.key}
              onClick={() => choosePeriod(p.key)}
              className={cn(
                "min-h-11 rounded-full text-[0.9375rem] font-semibold transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                preset === p.key
                  ? "bg-card text-foreground shadow-elevated"
                  : "text-muted-foreground hover:text-foreground",
              )}
            >
              {p.label}
            </button>
          ))}
        </div>
        {preset === "custom" ? (
          <div className="grid grid-cols-2 gap-3">
            {(["start", "end"] as const).map((side) => (
              <label
                key={side}
                htmlFor={`report-${side}`}
                className="text-sm text-muted-foreground"
              >
                {side === "start" ? "From" : "To"}
                <Input
                  id={`report-${side}`}
                  type="date"
                  value={custom[side]}
                  onChange={(e) => {
                    setCustom({ ...custom, [side]: e.target.value });
                    filterBy({ time: null });
                  }}
                  className="mt-1 h-11 text-base text-foreground"
                />
              </label>
            ))}
            {!isValid && (
              <p className="col-span-2 text-sm text-destructive">
                The end date must be on or after the start date.
              </p>
            )}
          </div>
        ) : (
          <div className="flex gap-2">
            <Button
              variant="outline"
              className="h-11 flex-1 md:flex-none px-5"
              onClick={() => choosePeriod(preset, offset - 1)}
            >
              Earlier
            </Button>
            <Button
              variant="outline"
              className="h-11 flex-1 md:flex-none px-5"
              onClick={() => choosePeriod(preset, offset + 1)}
              disabled={offset >= 0}
            >
              Later
            </Button>
          </div>
        )}
      </div>

      {!isValid ? null : isError ? (
        <QueryErrorState
          title="Couldn't load your report"
          onRetry={() => {
            for (const q of queries) q.refetch();
          }}
        />
      ) : isLoading ? (
        <div className="space-y-4">
          <Skeleton className="h-28 rounded-3xl" />
          <Skeleton className="h-72 rounded-3xl" />
          <Skeleton className="h-72 rounded-3xl" />
        </div>
      ) : expenses.length === 0 && income === 0n ? (
        <div className="rounded-3xl border border-dashed border-border py-12 px-6 text-center">
          <Art name="receipt" className="w-28 h-28 mx-auto mb-2" />
          <p className="font-display text-xl font-semibold text-foreground">
            Nothing recorded for this period
          </p>
          <p className="text-base text-muted-foreground mt-1">
            Add an expense with the + button and it will show up here.
          </p>
        </div>
      ) : (
        <div
          className={cn(
            "space-y-4 transition-opacity",
            isStale && "opacity-60",
          )}
        >
          {/* Always here, so tapping a chart never makes the page jump. */}
          <div
            className="flex items-center gap-2 min-h-11 overflow-x-auto"
            aria-live="polite"
          >
            {hasFilter ? (
              <>
                {filters.budget && (
                  <FilterChip onClear={() => filterBy({ budget: null })}>
                    {allLines.find((l) => l.key === filters.budget)?.name ??
                      "Unknown"}
                  </FilterChip>
                )}
                {filters.time && (
                  <FilterChip onClear={() => filterBy({ time: null })}>
                    {bucketLabel(filters.time)}
                  </FilterChip>
                )}
                {filters.weekday != null && (
                  <FilterChip onClear={() => filterBy({ weekday: null })}>
                    {WEEKDAYS[filters.weekday]}s
                  </FilterChip>
                )}
                {filters.place && (
                  <FilterChip onClear={() => filterBy({ place: null })}>
                    {filters.place}
                  </FilterChip>
                )}
                <button
                  type="button"
                  onClick={() => setFilters(NO_FILTERS)}
                  className="min-h-11 px-2 text-base font-medium text-primary whitespace-nowrap"
                >
                  Clear all
                </button>
              </>
            ) : (
              <p className="text-base text-muted-foreground">
                Tap anything in a chart to filter the whole report.
              </p>
            )}
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 md:gap-4">
            <Kpi
              label={hasFilter ? "Spent, filtered" : "Spent"}
              value={formatMoney(total)}
              sub={filters.time ? undefined : change}
              color="#E8562F"
            />
            <Kpi
              label="Income"
              value={income > 0n ? formatMoney(income) : "None yet"}
              sub={
                income > 0n
                  ? saved >= 0n
                    ? `${formatMoney(saved)} left over`
                    : `${formatMoney(-saved)} short`
                  : undefined
              }
              color="#12A15F"
              negative={income > 0n && saved < 0n}
            />
            <Kpi
              label="A day, on average"
              value={formatMoney(perDay)}
              sub={`${selected.length} expense${selected.length !== 1 ? "s" : ""}`}
              color="#2F6FDE"
            />
            <Kpi
              label="Biggest expense"
              value={biggest ? formatMoney(biggest.amountCents) : "-"}
              sub={
                biggest
                  ? biggest.notes?.trim() || styleOf(biggest).name
                  : undefined
              }
              color="#7C4DEB"
            />
          </div>

          <div className="grid lg:grid-cols-12 gap-4 items-stretch">
            <Panel
              title={isMultiMonth ? "Spending by month" : "Spending by day"}
              className="lg:col-span-8"
            >
              <TimeChart
                range={range}
                expenses={view("time")}
                series={series}
                keyById={keyById}
                selected={filters.time}
                onSelect={(time) => filterBy({ time })}
              />
            </Panel>
            <Panel title="Where it went" className="lg:col-span-4">
              <ShareChart
                lines={lines}
                colorOf={colorOf}
                selected={filters.budget}
                onSelect={(budget) => filterBy({ budget })}
              />
            </Panel>

            <Panel
              title={isPartial ? "By budget" : "Against your limits"}
              className="lg:col-span-5"
            >
              <LimitChart
                lines={lines}
                colorOf={colorOf}
                selected={filters.budget}
                onSelect={(budget) => filterBy({ budget })}
              />
            </Panel>
            <div className="grid gap-4 lg:col-span-7">
              <Panel title="Running total">
                <RunningTotal
                  current={selected}
                  previous={previous}
                  range={range}
                  previousRange={previousRange}
                  until={compare.current.end}
                />
              </Panel>

              <Panel title="Days of the week">
                <WeekdayChart
                  expenses={view("weekday")}
                  selected={filters.weekday}
                  onSelect={(weekday) => filterBy({ weekday })}
                />
              </Panel>
            </div>

            <Panel
              title="Top places"
              className={isMultiMonth ? "lg:col-span-5" : "lg:col-span-12"}
            >
              {places.length > 0 ? (
                <ol className="space-y-1.5">
                  {places.map((p) => (
                    <li key={p.name}>
                      <button
                        type="button"
                        aria-pressed={filters.place === p.name}
                        onClick={() =>
                          filterBy({
                            place: filters.place === p.name ? null : p.name,
                          })
                        }
                        className={cn(
                          "relative w-full min-h-12 flex items-center justify-between gap-3 rounded-xl px-3 text-left text-base overflow-hidden bg-muted/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                          filters.place &&
                            filters.place !== p.name &&
                            "opacity-45",
                        )}
                      >
                        <span
                          className="absolute inset-y-0 left-0 bg-[#D6409F]/20"
                          style={{
                            width: `${(Number(p.cents) / Number(places[0].cents)) * 100}%`,
                          }}
                        />
                        <span className="relative truncate font-medium">
                          {p.name}
                          <span className="font-normal text-muted-foreground">
                            , {p.count} time{p.count !== 1 ? "s" : ""}
                          </span>
                        </span>
                        <span className="relative font-semibold tabular-nums whitespace-nowrap">
                          {formatMoney(p.cents)}
                        </span>
                      </button>
                    </li>
                  ))}
                </ol>
              ) : (
                <p className="text-base text-muted-foreground">
                  Add a note, such as the shop's name, to your expenses and the
                  places will show here.
                </p>
              )}
            </Panel>

            {isMultiMonth && (
              <Panel title="Month by month, N$" className="lg:col-span-7">
                <MonthMatrix
                  lines={lines.filter((l) => l.cents > 0n)}
                  expenses={view("budget")}
                  range={range}
                  keyById={keyById}
                  colorOf={colorOf}
                />
              </Panel>
            )}

            <Panel title="Expenses" className="lg:col-span-12">
              <Input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search notes, budgets or items"
                aria-label="Search expenses"
                className="text-base h-11 mb-3"
              />
              {query && (
                <p className="text-base text-muted-foreground mb-3">
                  {listed.length} match{listed.length !== 1 ? "es" : ""},{" "}
                  {formatCents(sumCents(listed))} in total
                </p>
              )}
              {listed.length > 0 ? (
                <ExpenseTable expenses={listed} styleOf={styleOf} />
              ) : (
                <p className="text-base text-muted-foreground py-6 text-center">
                  No expenses match.
                </p>
              )}
            </Panel>
          </div>
        </div>
      )}
    </div>
  );
}

function FilterChip({
  children,
  onClear,
}: { children: ReactNode; onClear: () => void }) {
  return (
    <button
      type="button"
      onClick={onClear}
      className="inline-flex shrink-0 items-center gap-2 min-h-11 rounded-full bg-foreground text-background pl-4 pr-3.5 text-base font-medium"
    >
      {children}
      <XIcon weight="bold" className="w-4 h-4" aria-label="Remove filter" />
    </button>
  );
}
