import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { XIcon } from "@phosphor-icons/react";
import { type ReactNode, useDeferredValue, useMemo, useState } from "react";
import { QueryErrorState } from "../components/QueryErrorState";
import {
  useAllBudgets,
  useGetExpensesInRange,
  useIncomeInRange,
} from "../hooks/useBudget";
import { downloadCsv } from "../lib/csvExport";
import {
  type DateRange,
  type PeriodPreset,
  type TimeBucket,
  bucketByTime,
  bucketKey,
  budgetKeyById,
  comparison,
  daysInclusive,
  inRange,
  percentChange,
  presetRange,
  spendingByBudget,
  sumCents,
  topPlaces,
  wholeMonths,
} from "../lib/report";
import type { Expense } from "../types";
import { formatCents } from "../types";

// ── Labels ────────────────────────────────────────────────────────────────────

const PRESETS: { key: PeriodPreset; label: string }[] = [
  { key: "month", label: "Month" },
  { key: "quarter", label: "3 months" },
  { key: "year", label: "Year" },
  { key: "custom", label: "Custom" },
];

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

function rangeLabel(range: DateRange): string {
  const months = wholeMonths(range);
  const month = (iso: string) =>
    formatDate(iso, { month: "long", year: "numeric" });
  if (months === 1) return month(range.start);
  if (months === 12 && range.start.endsWith("-01-01"))
    return range.start.slice(0, 4);
  if (months > 1) return `${month(range.start)} to ${month(range.end)}`;
  return `${fullDate(range.start)} to ${fullDate(range.end)}`;
}

// ── Pieces ────────────────────────────────────────────────────────────────────

function Panel({
  title,
  hint,
  splittable,
  children,
}: {
  title: string;
  hint?: string;
  /** May run over several printed pages. */
  splittable?: boolean;
  children: ReactNode;
}) {
  return (
    <section
      className={cn(
        "rounded-2xl border border-border bg-card shadow-subtle p-4 md:p-6",
        !splittable && "break-inside-avoid",
      )}
    >
      <h2 className="font-display text-lg font-semibold text-foreground">
        {title}
      </h2>
      {hint && (
        <p className="text-sm text-muted-foreground mt-0.5 print:hidden">
          {hint}
        </p>
      )}
      <div className="mt-4">{children}</div>
    </section>
  );
}

function Stat({
  label,
  value,
  sub,
  negative,
}: { label: string; value: string; sub?: string; negative?: boolean }) {
  return (
    <div className="min-w-0">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p
        className={cn(
          "font-display text-xl md:text-2xl font-semibold tabular-nums mt-0.5",
          negative ? "text-destructive" : "text-foreground",
        )}
      >
        {value}
      </p>
      {sub && <p className="text-sm text-muted-foreground mt-0.5">{sub}</p>}
    </div>
  );
}

/** "12% more than ..." - more spending isn't always bad, so it isn't coloured. */
function changeText(current: bigint, previous: bigint, than: string) {
  const change = percentChange(current, previous);
  if (change == null) return "No earlier spending to compare with";
  if (change === 0) return `Same as ${than}`;
  return `${Math.abs(change)}% ${change > 0 ? "more" : "less"} than ${than}`;
}

function TimeChart({
  buckets,
  selected,
  onSelect,
}: {
  buckets: TimeBucket[];
  selected: string | null;
  onSelect: (key: string | null) => void;
}) {
  const [hovered, setHovered] = useState<string | null>(null);
  const max = buckets.reduce((m, b) => (b.cents > m ? b.cents : m), 0n);
  const shown = buckets.find((b) => b.key === (hovered ?? selected));
  const peak = buckets.find((b) => b.cents === max);
  const readout = shown ?? peak;
  const isMonthly = buckets[0]?.key.length === 7;
  // About six labels, whatever the number of bars.
  const every = Math.max(1, Math.ceil(buckets.length / 6));

  return (
    <div>
      <p className="text-sm text-muted-foreground mb-3" aria-live="polite">
        {readout && max > 0n ? (
          <>
            {!shown && "Highest: "}
            <span className="font-semibold text-foreground tabular-nums">
              {formatCents(readout.cents)}
            </span>{" "}
            {isMonthly ? "in" : "on"} {bucketLabel(readout.key)}
          </>
        ) : (
          "Nothing spent in this period"
        )}
      </p>
      <div
        className="flex items-end h-40 border-b border-border"
        onPointerLeave={() => setHovered(null)}
      >
        {buckets.map((b) => {
          const isSelected = selected === b.key;
          const height = max > 0n ? (Number(b.cents) / Number(max)) * 100 : 0;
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
              className="group flex-1 h-full flex items-end justify-center px-px focus-visible:outline-none focus-visible:bg-muted"
            >
              <span
                className={cn(
                  "block w-full max-w-7 rounded-t bg-primary transition-opacity",
                  selected && !isSelected && "opacity-30",
                  !selected && hovered && hovered !== b.key && "opacity-60",
                )}
                style={{ height: b.cents > 0n ? `max(${height}%, 3px)` : 0 }}
              />
            </button>
          );
        })}
      </div>
      <div className="flex mt-1.5" aria-hidden="true">
        {buckets.map((b, i) => (
          <span
            key={b.key}
            className="flex-1 flex justify-center w-0 text-xs text-muted-foreground whitespace-nowrap"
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

function ExpenseTable({
  expenses,
  nameOf,
}: { expenses: Expense[]; nameOf: (e: Expense) => string }) {
  const [sort, setSort] = useState<"date" | "amount">("date");
  const [visible, setVisible] = useState(25);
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
      <div className="flex gap-2 mb-2 print:hidden">
        {(["date", "amount"] as const).map((key) => (
          <button
            key={key}
            type="button"
            aria-pressed={sort === key}
            onClick={() => setSort(key)}
            className={cn(
              "min-h-10 px-3 rounded-lg text-sm font-medium border transition-colors",
              sort === key
                ? "bg-primary text-primary-foreground border-primary"
                : "border-border text-muted-foreground hover:text-foreground",
            )}
          >
            {key === "date" ? "Newest first" : "Largest first"}
          </button>
        ))}
      </div>
      <ul className="divide-y divide-border">
        {sorted.map((e, i) => (
          <li
            key={e.id.toString()}
            // The rest stay out of sight until asked for, but always print.
            className={cn(
              "items-start gap-3 py-3 break-inside-avoid print:flex",
              i < visible ? "flex" : "hidden",
            )}
          >
            <div className="min-w-0 flex-1">
              <p className="text-base text-foreground truncate">
                {e.notes?.trim() || nameOf(e)}
              </p>
              <p className="text-sm text-muted-foreground">
                {fullDate(e.date)}
                {e.notes?.trim() ? `, ${nameOf(e)}` : ""}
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
            </div>
            <span className="font-mono text-base font-semibold text-foreground tabular-nums whitespace-nowrap">
              {formatCents(e.amountCents)}
            </span>
          </li>
        ))}
      </ul>
      {sorted.length > visible && (
        <Button
          variant="outline"
          className="w-full mt-3 print:hidden"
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
  const [budgetFilter, setBudgetFilter] = useState<string | null>(null);
  const [timeFilter, setTimeFilter] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const query = useDeferredValue(search.trim().toLowerCase());

  const range =
    preset === "custom" ? custom : presetRange(preset, today, offset);
  const isValid = !!range.start && !!range.end && range.start <= range.end;
  const compare = comparison(isValid ? range : custom, today);

  const currentQuery = useGetExpensesInRange(range.start, range.end, isValid);
  const previousQuery = useGetExpensesInRange(
    compare.previous.start,
    compare.previous.end,
    isValid,
  );
  const incomeQuery = useIncomeInRange(range.start, range.end, isValid);
  const budgetsQuery = useAllBudgets();
  const queries = [currentQuery, previousQuery, incomeQuery, budgetsQuery];
  const isLoading = queries.some((q) => q.isLoading);
  const isError = queries.some((q) => q.isError && q.data == null);
  const isStale = queries.some((q) => q.isPlaceholderData);

  const expenses = currentQuery.data ?? [];
  const previous = previousQuery.data ?? [];
  const budgets = budgetsQuery.data ?? [];

  const keyById = useMemo(() => budgetKeyById(budgets), [budgets]);
  const nameById = useMemo(
    () => new Map(budgets.map((b) => [b.id, b.name])),
    [budgets],
  );
  const nameOf = (e: Expense) => nameById.get(e.budgetId) ?? "Unknown";
  const inBudget = (e: Expense) =>
    !budgetFilter || (keyById.get(e.budgetId) ?? "unknown") === budgetFilter;
  const inTime = (e: Expense) =>
    !timeFilter || bucketKey(e.date, range) === timeFilter;

  // Each chart ignores its own filter, so the other choices stay visible.
  const forTimeChart = expenses.filter(inBudget);
  const forBudgets = expenses.filter(inTime);
  const selected = forTimeChart.filter(inTime);
  const listed = query
    ? selected.filter((e) =>
        `${e.notes ?? ""} ${nameOf(e)}`.toLowerCase().includes(query),
      )
    : selected;

  const buckets = isValid ? bucketByTime(forTimeChart, range) : [];
  const allLines = spendingByBudget(
    forBudgets,
    timeFilter ? [] : previous,
    budgets,
    range,
  );
  const lines = allLines.filter((l) => l.cents > 0n || l.limitCents != null);
  const maxLine = lines.reduce((m, l) => (l.cents > m ? l.cents : m), 0n);
  const places = topPlaces(selected);

  const total = sumCents(selected);
  const income = (incomeQuery.data ?? []).reduce(
    (sum, i) => sum + i.amountCents,
    0n,
  );
  const saved = income - sumCents(expenses);
  const elapsed = daysInclusive(compare.current);
  const isInProgress = compare.current.end !== range.end;
  const than =
    preset === "custom"
      ? "the period before"
      : isInProgress
        ? preset === "year"
          ? "by this point last year"
          : preset === "month"
            ? "by this point last month"
            : "by this point in the 3 months before"
        : rangeLabel(compare.previous);

  const budgetName = allLines.find((l) => l.key === budgetFilter)?.name;
  const hasFilter = !!budgetFilter || !!timeFilter;

  function choosePeriod(next: PeriodPreset, nextOffset = 0) {
    if (next === "custom") setCustom(range);
    setPreset(next);
    setOffset(nextOffset);
    setTimeFilter(null);
  }

  function handleExport() {
    downloadCsv(
      `budgetwise-${range.start}-to-${range.end}.csv`,
      ["Date", "Budget", "Amount (N$)", "Notes"],
      [...listed]
        .sort((a, b) => a.date.localeCompare(b.date))
        .map((e) => [
          e.date,
          nameOf(e),
          (Number(e.amountCents) / 100).toFixed(2),
          e.notes ?? "",
        ]),
    );
  }

  return (
    <div className="page-enter p-4 md:p-6 max-w-4xl mx-auto space-y-5">
      <div className="flex items-end justify-between gap-3">
        <div className="min-w-0">
          <h1 className="font-display text-3xl font-bold text-foreground tracking-tight">
            Report
          </h1>
          <p className="text-base text-muted-foreground mt-1">
            {isValid ? rangeLabel(range) : "Choose a start and end date"}
          </p>
        </div>
        <div className="flex gap-2 shrink-0 print:hidden">
          <Button
            variant="outline"
            onClick={handleExport}
            disabled={listed.length === 0}
          >
            CSV
          </Button>
          <Button
            variant="outline"
            onClick={() => window.print()}
            disabled={expenses.length === 0}
          >
            Print
          </Button>
        </div>
      </div>

      {/* Period */}
      <div className="space-y-3 print:hidden">
        <div className="grid grid-cols-4 gap-1 rounded-xl border border-border bg-card p-1">
          {PRESETS.map((p) => (
            <button
              key={p.key}
              type="button"
              aria-pressed={preset === p.key}
              onClick={() => choosePeriod(p.key)}
              className={cn(
                "min-h-10 rounded-lg text-sm font-semibold transition-colors",
                preset === p.key
                  ? "bg-primary text-primary-foreground"
                  : "text-muted-foreground hover:text-foreground hover:bg-muted",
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
                    setTimeFilter(null);
                  }}
                  className="mt-1 text-base text-foreground"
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
          <div className="flex justify-between gap-2">
            <Button
              variant="outline"
              onClick={() => choosePeriod(preset, offset - 1)}
            >
              Earlier
            </Button>
            <Button
              variant="outline"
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
        <div className="space-y-5">
          <Skeleton className="h-36 rounded-2xl" />
          <Skeleton className="h-64 rounded-2xl" />
          <Skeleton className="h-72 rounded-2xl" />
        </div>
      ) : expenses.length === 0 && income === 0n ? (
        <div className="rounded-2xl border border-dashed border-border py-16 px-6 text-center">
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
            "space-y-5 transition-opacity",
            isStale && "opacity-60",
          )}
        >
          {/* What's being shown */}
          {hasFilter && (
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-sm text-muted-foreground">
                Showing only
              </span>
              {budgetFilter && (
                <FilterChip onClear={() => setBudgetFilter(null)}>
                  {budgetName ?? "Unknown"}
                </FilterChip>
              )}
              {timeFilter && (
                <FilterChip onClear={() => setTimeFilter(null)}>
                  {bucketLabel(timeFilter)}
                </FilterChip>
              )}
            </div>
          )}

          {/* Headline */}
          <section className="rounded-2xl border border-border bg-card shadow-subtle p-4 md:p-6 break-inside-avoid">
            <p className="text-sm text-muted-foreground">
              {hasFilter ? "Spent, filtered" : "Spent"}
            </p>
            <p className="font-display text-4xl md:text-5xl font-bold text-foreground tabular-nums mt-1">
              {formatCents(total)}
            </p>
            {!timeFilter && (
              <p className="text-base text-muted-foreground mt-1.5">
                {changeText(
                  sumCents(inRange(forTimeChart, compare.current)),
                  sumCents(previous.filter(inBudget)),
                  than,
                )}
              </p>
            )}
            <div className="grid grid-cols-2 md:grid-cols-4 gap-x-4 gap-y-5 mt-5 pt-5 border-t border-border">
              {hasFilter ? (
                <Stat
                  label="Share of spending"
                  value={`${Math.round((Number(total) / Math.max(Number(sumCents(expenses)), 1)) * 100)}%`}
                />
              ) : (
                <>
                  <Stat
                    label="Income"
                    value={income > 0n ? formatCents(income) : "None yet"}
                  />
                  <Stat
                    label="Left over"
                    value={income > 0n ? formatCents(saved) : "-"}
                    negative={income > 0n && saved < 0n}
                    sub={
                      income > 0n
                        ? `${Math.round((Number(saved) / Number(income)) * 100)}% of income`
                        : "Needs income"
                    }
                  />
                </>
              )}
              {!timeFilter && (
                <Stat
                  label="A day, on average"
                  value={formatCents(
                    Math.round(
                      Number(sumCents(inRange(selected, compare.current))) /
                        elapsed,
                    ),
                  )}
                />
              )}
              <Stat label="Expenses" value={String(selected.length)} />
            </div>
          </section>

          <Panel
            title={
              buckets[0]?.key.length === 7 ? "Month by month" : "Day by day"
            }
            hint="Tap a bar to see only that part of the report."
          >
            <TimeChart
              buckets={buckets}
              selected={timeFilter}
              onSelect={setTimeFilter}
            />
          </Panel>

          <Panel
            title="Where it went"
            hint="Tap a budget to see its days and expenses."
          >
            <ul className="space-y-1">
              {lines.map((l) => {
                const isSelected = budgetFilter === l.key;
                const share =
                  maxLine > 0n ? (Number(l.cents) / Number(maxLine)) * 100 : 0;
                const limit = timeFilter ? null : l.limitCents;
                const over = limit != null && l.cents > limit;
                return (
                  <li key={l.key}>
                    <button
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => setBudgetFilter(isSelected ? null : l.key)}
                      className={cn(
                        "w-full text-left rounded-xl px-3 py-2.5 -mx-3 transition-all hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60",
                        isSelected && "bg-muted",
                        budgetFilter && !isSelected && "opacity-50",
                      )}
                      style={{ width: "calc(100% + 1.5rem)" }}
                    >
                      <span className="flex items-baseline justify-between gap-3">
                        <span className="text-base font-medium text-foreground truncate">
                          {l.name}
                        </span>
                        <span className="font-mono text-base font-semibold text-foreground tabular-nums whitespace-nowrap">
                          {formatCents(l.cents)}
                        </span>
                      </span>
                      <span className="block h-2 rounded-full bg-muted mt-1.5 overflow-hidden">
                        <span
                          className="block h-full rounded-full bg-primary"
                          style={{ width: `${share}%` }}
                        />
                      </span>
                      <span className="flex flex-wrap justify-between gap-x-3 mt-1 text-sm text-muted-foreground">
                        <span>
                          {l.count} expense{l.count !== 1 ? "s" : ""}
                        </span>
                        {limit != null && (
                          <span className={cn(over && "text-destructive")}>
                            {over
                              ? `${formatCents(l.cents - limit)} over budget`
                              : l.cents === limit
                                ? "All of it used"
                                : `${formatCents(limit - l.cents)} left of ${formatCents(limit)}`}
                          </span>
                        )}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </Panel>

          {places.length > 1 && (
            <Panel
              title="Top places"
              hint="From the notes on your expenses. Tap one to search for it."
            >
              <ol className="divide-y divide-border">
                {places.map((p) => (
                  <li key={p.name}>
                    <button
                      type="button"
                      onClick={() => setSearch(p.name)}
                      className="w-full min-h-12 flex items-center justify-between gap-3 text-left hover:text-primary focus-visible:outline-none focus-visible:underline"
                    >
                      <span className="min-w-0">
                        <span className="block text-base truncate">
                          {p.name}
                        </span>
                        <span className="block text-sm text-muted-foreground">
                          {p.count} time{p.count !== 1 ? "s" : ""}
                        </span>
                      </span>
                      <span className="font-mono text-base font-semibold tabular-nums whitespace-nowrap">
                        {formatCents(p.cents)}
                      </span>
                    </button>
                  </li>
                ))}
              </ol>
            </Panel>
          )}

          <Panel title="Expenses" splittable>
            <div className="relative mb-3 print:hidden">
              <Input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search notes or budgets"
                aria-label="Search expenses"
                className="text-base h-11"
              />
            </div>
            {query && (
              <p className="text-sm text-muted-foreground mb-3">
                {listed.length} match{listed.length !== 1 ? "es" : ""},{" "}
                {formatCents(sumCents(listed))} in total
              </p>
            )}
            {listed.length > 0 ? (
              <ExpenseTable expenses={listed} nameOf={nameOf} />
            ) : (
              <p className="text-base text-muted-foreground py-6 text-center">
                No expenses match.
              </p>
            )}
          </Panel>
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
      className="inline-flex items-center gap-2 min-h-10 rounded-full bg-primary/10 text-primary pl-4 pr-3 text-sm font-semibold hover:bg-primary/15"
    >
      {children}
      <XIcon weight="bold" className="w-3.5 h-3.5" aria-label="Remove filter" />
    </button>
  );
}
