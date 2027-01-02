import type { Budget, Expense } from "../types";
import { toLocalISODate } from "./localDate";
import { shiftMonth } from "./monthMath";
import { monthKey, monthOf, monthRange } from "./payMonth";

export type PeriodPreset = "month" | "quarter" | "year" | "custom";

export interface DateRange {
  /** Both inclusive, YYYY-MM-DD. */
  start: string;
  end: string;
}

function parse(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
}

function addDays(iso: string, days: number): string {
  const d = parse(iso);
  d.setDate(d.getDate() + days);
  return toLocalISODate(d);
}

export function daysInclusive({ start, end }: DateRange): number {
  const utc = (iso: string) => Date.parse(`${iso}T00:00:00Z`);
  return Math.round((utc(end) - utc(start)) / 86_400_000) + 1;
}

/** `offset` steps back (negative) or forward from the period containing today. */
export function presetRange(
  preset: Exclude<PeriodPreset, "custom">,
  today: Date,
  offset = 0,
): DateRange {
  const now = monthOf(today);
  if (preset === "year") {
    const year = now.year + offset;
    return { start: monthRange(year, 1).start, end: monthRange(year, 12).end };
  }
  // Three months means the last three, including this one.
  const count = preset === "quarter" ? 3 : 1;
  const last = shiftMonth(now.year, now.month, offset * count);
  const first = shiftMonth(last.year, last.month, 1 - count);
  return {
    start: monthRange(first.year, first.month).start,
    end: monthRange(last.year, last.month).end,
  };
}

/** How many whole months a range covers, or 0 if it isn't whole months. */
export function wholeMonths({ start, end }: DateRange): number {
  const from = monthOf(start);
  const to = monthOf(end);
  if (
    monthRange(from.year, from.month).start !== start ||
    monthRange(to.year, to.month).end !== end
  )
    return 0;
  return (to.year - from.year) * 12 + to.month - from.month + 1;
}

/**
 * The period to compare with, and how far into this one we are. A month still
 * in progress is compared with the same number of days of the month before -
 * 10 days of spending against 30 would always look like good news.
 */
export function comparison(
  range: DateRange,
  today: Date,
): { current: DateRange; previous: DateRange } {
  const now = toLocalISODate(today);
  const inProgress = range.start <= now && now < range.end;
  const current = inProgress ? { start: range.start, end: now } : range;

  const months = wholeMonths(range);
  const from = monthOf(range.start);
  const before = shiftMonth(from.year, from.month, -months);
  const previousStart = months
    ? monthRange(before.year, before.month).start
    : addDays(range.start, -daysInclusive(range));
  const previousEnd = addDays(range.start, -1);
  if (!inProgress) {
    return { current, previous: { start: previousStart, end: previousEnd } };
  }
  const sameDay = addDays(previousStart, daysInclusive(current) - 1);
  return {
    current,
    previous: {
      start: previousStart,
      end: sameDay < previousEnd ? sameDay : previousEnd,
    },
  };
}

export const sumCents = (expenses: Expense[]): bigint =>
  expenses.reduce((sum, e) => sum + e.amountCents, 0n);

export const inRange = (expenses: Expense[], range: DateRange): Expense[] =>
  expenses.filter((e) => e.date >= range.start && e.date <= range.end);

export interface TimeBucket {
  /** YYYY-MM-DD for a day, YYYY-MM for a month. */
  key: string;
  cents: bigint;
}

/** Longest range still drawn day by day. */
const MAX_DAILY = 62;

export function bucketKey(date: string, range: DateRange): string {
  return daysInclusive(range) <= MAX_DAILY ? date : monthKey(date);
}

/** One entry per day (or per month for long ranges), including empty ones. */
export function bucketByTime(
  expenses: Expense[],
  range: DateRange,
): TimeBucket[] {
  const totals = new Map<string, bigint>();
  const count = daysInclusive(range);
  for (let i = 0; i < count; i++) {
    totals.set(bucketKey(addDays(range.start, i), range), 0n);
  }
  for (const e of expenses) {
    const key = bucketKey(e.date, range);
    const total = totals.get(key);
    if (total != null) totals.set(key, total + e.amountCents);
  }
  return Array.from(totals, ([key, cents]) => ({ key, cents }));
}

const nameKey = (name: string) => name.trim().toLowerCase();

export interface BudgetLine {
  key: string;
  name: string;
  cents: bigint;
  count: number;
  previousCents: bigint;
  /** Combined limit over the range, or null when it isn't whole months. */
  limitCents: bigint | null;
}

/**
 * Spending per budget. Every month has its own row for "Groceries", so they
 * are joined by name - otherwise a three-month report lists it three times.
 */
export function spendingByBudget(
  current: Expense[],
  previous: Expense[],
  budgets: Budget[],
  range: DateRange,
): BudgetLine[] {
  const nameById = new Map(budgets.map((b) => [b.id, b.name]));
  const nameOf = (e: Expense) => nameById.get(e.budgetId) ?? "Unknown";
  const lines = new Map<string, BudgetLine>();
  const line = (name: string) => {
    const key = nameKey(name);
    let found = lines.get(key);
    if (!found) {
      found = {
        key,
        name: name.trim(),
        cents: 0n,
        count: 0,
        previousCents: 0n,
        limitCents: null,
      };
      lines.set(key, found);
    }
    return found;
  };

  for (const e of current) {
    const l = line(nameOf(e));
    l.cents += e.amountCents;
    l.count++;
  }
  for (const e of previous) line(nameOf(e)).previousCents += e.amountCents;

  if (wholeMonths(range) > 0) {
    for (const b of budgets) {
      const month = `${b.year}-${String(b.month).padStart(2, "0")}`;
      if (month < monthKey(range.start) || month > monthKey(range.end))
        continue;
      const l = line(b.name);
      // A zero limit means none was set, not "spend nothing".
      if (b.limitCents > 0n) l.limitCents = (l.limitCents ?? 0n) + b.limitCents;
    }
  }

  return Array.from(lines.values()).sort(
    (a, b) =>
      Number(b.cents - a.cents) || Number(b.previousCents - a.previousCents),
  );
}

export function budgetKeyById(budgets: Budget[]): Map<bigint, string> {
  return new Map(budgets.map((b) => [b.id, nameKey(b.name)]));
}

export interface PlaceLine {
  name: string;
  cents: bigint;
  count: number;
}

/** Where the money went, using each expense's note (the shop, for bank imports). */
export function topPlaces(expenses: Expense[], limit = 5): PlaceLine[] {
  const places = new Map<string, PlaceLine>();
  for (const e of expenses) {
    const name = e.notes?.trim();
    if (!name) continue;
    const found = places.get(nameKey(name)) ?? { name, cents: 0n, count: 0 };
    found.cents += e.amountCents;
    found.count++;
    places.set(nameKey(name), found);
  }
  return Array.from(places.values())
    .sort((a, b) => Number(b.cents - a.cents))
    .slice(0, limit);
}

/** Whole-percent change, or null when there's nothing to compare with. */
export function percentChange(current: bigint, previous: bigint) {
  if (previous === 0n) return null;
  return Math.round((Number(current - previous) / Number(previous)) * 100);
}

export function cumulative(values: number[]): number[] {
  let total = 0;
  return values.map((v) => {
    total += v;
    return total;
  });
}

/**
 * A curve through every point that never dips between two of them, so a
 * running total can't look as if money came back.
 */
export function smoothPath(points: [number, number][]): string {
  if (points.length === 0) return "";
  const f = (n: number) => n.toFixed(1);
  let d = `M${f(points[0][0])} ${f(points[0][1])}`;
  for (let i = 1; i < points.length; i++) {
    const [x0, y0] = points[i - 1];
    const [x1, y1] = points[i];
    const mid = (x0 + x1) / 2;
    d += `C${f(mid)} ${f(y0)} ${f(mid)} ${f(y1)} ${f(x1)} ${f(y1)}`;
  }
  return d;
}

/** Monday first. */
export const WEEKDAYS = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
];

export const weekdayOf = (iso: string): number => (parse(iso).getDay() + 6) % 7;

export function spendingByWeekday(expenses: Expense[]): bigint[] {
  const totals = WEEKDAYS.map(() => 0n);
  for (const e of expenses) totals[weekdayOf(e.date)] += e.amountCents;
  return totals;
}

export interface ReportFilters {
  budget: string | null;
  time: string | null;
  weekday: number | null;
  place: string | null;
}

/**
 * Applies every filter except the one a chart sets itself, so the chart you
 * tapped keeps its other bars and you can switch straight to another.
 */
export function applyFilters(
  expenses: Expense[],
  filters: ReportFilters,
  range: DateRange,
  keyById: Map<bigint, string>,
  except?: keyof ReportFilters,
): Expense[] {
  const { budget, time, weekday, place } = filters;
  return expenses.filter(
    (e) =>
      (except === "budget" ||
        budget == null ||
        (keyById.get(e.budgetId) ?? "unknown") === budget) &&
      (except === "time" ||
        time == null ||
        bucketKey(e.date, range) === time) &&
      (except === "weekday" ||
        weekday == null ||
        weekdayOf(e.date) === weekday) &&
      (except === "place" ||
        place == null ||
        nameKey(e.notes ?? "") === nameKey(place)),
  );
}

/** Each budget's total per month, for ranges longer than one month. */
export function budgetByMonth(
  expenses: Expense[],
  range: DateRange,
  keyById: Map<bigint, string>,
): { months: string[]; cells: Map<string, bigint> } {
  const months: string[] = [];
  const last = monthKey(range.end);
  let { year, month } = monthOf(range.start);
  for (let key = monthKey(range.start); key <= last; ) {
    months.push(key);
    ({ year, month } = shiftMonth(year, month, 1));
    key = `${year}-${String(month).padStart(2, "0")}`;
  }
  const cells = new Map<string, bigint>();
  for (const e of expenses) {
    const key = `${keyById.get(e.budgetId) ?? "unknown"}|${monthKey(e.date)}`;
    cells.set(key, (cells.get(key) ?? 0n) + e.amountCents);
  }
  return { months, cells };
}
