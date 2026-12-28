import type { Budget, Expense } from "../types";
import { toLocalISODate } from "./localDate";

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
  const y = today.getFullYear();
  const m = today.getMonth();
  const [from, to] =
    preset === "month"
      ? [new Date(y, m + offset, 1), new Date(y, m + offset + 1, 0)]
      : preset === "quarter"
        ? // The last three months, including this one.
          [
            new Date(y, m - 2 + offset * 3, 1),
            new Date(y, m + 1 + offset * 3, 0),
          ]
        : [new Date(y + offset, 0, 1), new Date(y + offset, 11, 31)];
  return { start: toLocalISODate(from), end: toLocalISODate(to) };
}

/** How many whole calendar months a range covers, or 0 if it isn't whole months. */
export function wholeMonths({ start, end }: DateRange): number {
  const from = parse(start);
  const to = parse(end);
  const endsMonth =
    to.getDate() === new Date(to.getFullYear(), to.getMonth() + 1, 0).getDate();
  if (from.getDate() !== 1 || !endsMonth) return 0;
  return (
    (to.getFullYear() - from.getFullYear()) * 12 +
    to.getMonth() -
    from.getMonth() +
    1
  );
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
  const from = parse(range.start);
  const previousStart = months
    ? toLocalISODate(new Date(from.getFullYear(), from.getMonth() - months, 1))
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
  return daysInclusive(range) <= MAX_DAILY ? date : date.slice(0, 7);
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
      if (month < range.start.slice(0, 7) || month > range.end.slice(0, 7))
        continue;
      const l = line(b.name);
      l.limitCents = (l.limitCents ?? 0n) + b.limitCents;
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
