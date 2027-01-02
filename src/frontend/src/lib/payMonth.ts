import { useSyncExternalStore } from "react";
import { toLocalISODate } from "./localDate";
import { shiftMonth } from "./monthMath";

/**
 * A month can start on any day from the 1st to the 28th, set in Settings.
 * Starting after the 15th, it's named for the month it mostly falls in: from
 * the 25th, "January" is 25 December to 24 January. Everything that asks
 * which month a day is in, or where a month begins and ends, comes here.
 */

const STORAGE_KEY = "budgetwise-month-start";
const DAY_MS = 86_400_000;

function clampStart(value: unknown): number {
  const day = Math.trunc(Number(value));
  return day >= 1 && day <= 28 ? day : 1;
}

function readStart(): number {
  try {
    return clampStart(window.localStorage.getItem(STORAGE_KEY));
  } catch {
    return 1;
  }
}

let startDay = readStart();
const listeners = new Set<() => void>();

export const getMonthStart = () => startDay;

/** Returns true when it changed, so loaded figures are out of date. */
export function setMonthStart(value: number): boolean {
  const next = clampStart(value);
  if (next === startDay) return false;
  startDay = next;
  try {
    // Kept on the device so the first screen is right before settings load.
    window.localStorage.setItem(STORAGE_KEY, String(next));
  } catch {
    // Storage unavailable: it's read from the settings again next time.
  }
  for (const listener of listeners) listener();
  return true;
}

export function useMonthStart(): number {
  return useSyncExternalStore((listener) => {
    listeners.add(listener);
    return () => listeners.delete(listener);
  }, getMonthStart);
}

export interface YearMonth {
  year: number;
  month: number;
}

const pad = (n: number) => String(n).padStart(2, "0");
const parse = (iso: string) => {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, m - 1, d);
};
const utc = (iso: string) => Date.parse(`${iso.slice(0, 10)}T00:00:00Z`);
const lastDay = (year: number, month: number) =>
  new Date(year, month, 0).getDate();

/** First and last day, both included, and the first day of the next month. */
export function monthRange(year: number, month: number) {
  const first = (y: number, m: number) => {
    const from = startDay > 15 ? shiftMonth(y, m, -1) : { year: y, month: m };
    return `${from.year}-${pad(from.month)}-${pad(startDay)}`;
  };
  const after = shiftMonth(year, month, 1);
  const next = first(after.year, after.month);
  const end = parse(next);
  end.setDate(end.getDate() - 1);
  return { start: first(year, month), end: toLocalISODate(end), next };
}

export function monthOf(date: string | Date): YearMonth {
  const [year, month, day] = (
    typeof date === "string" ? date : toLocalISODate(date)
  )
    .split("-")
    .map(Number);
  const back = day < startDay ? -1 : 0;
  return shiftMonth(year, month, startDay > 15 ? back + 1 : back);
}

export const currentMonth = () => monthOf(new Date());

/** "2027-01" for any day in that month. */
export function monthKey(date: string): string {
  const { year, month } = monthOf(date);
  return `${year}-${pad(month)}`;
}

export const isInMonth = (date: string, year: number, month: number) =>
  monthKey(date) === `${year}-${pad(month)}`;

export function daysInMonth(year: number, month: number): number {
  const { start, next } = monthRange(year, month);
  return Math.round((utc(next) - utc(start)) / DAY_MS);
}

/** 1 for the first day of its month, however that month starts. */
export function dayNumber(date: string): number {
  const { year, month } = monthOf(date);
  return (
    Math.round((utc(date) - utc(monthRange(year, month).start)) / DAY_MS) + 1
  );
}

/** How far into the month today is, or undefined for any other month. */
export function dayReached(
  year: number,
  month: number,
  today = new Date(),
): number | undefined {
  const iso = toLocalISODate(today);
  return isInMonth(iso, year, month) ? dayNumber(iso) : undefined;
}

/** The date of the nth day of a month: the opposite of `dayNumber`. */
export function dateOfDay(year: number, month: number, day: number): Date {
  const date = parse(monthRange(year, month).start);
  date.setDate(date.getDate() + day - 1);
  return date;
}

/** When something due on, say, the 1st falls in a month. */
export function dueDate(
  year: number,
  month: number,
  dayOfMonth: number,
): string {
  const { start, end } = monthRange(year, month);
  const on = (iso: string) => {
    const [y, m] = iso.split("-").map(Number);
    return `${y}-${pad(m)}-${pad(Math.min(dayOfMonth, lastDay(y, m)))}`;
  };
  const early = on(start);
  return early >= start ? early : on(end);
}

const shortDay = (iso: string) =>
  parse(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" });

/** "25 Dec to 24 Jan", or nothing for an ordinary calendar month. */
export function monthSpan(year: number, month: number): string {
  if (startDay === 1) return "";
  const { start, end } = monthRange(year, month);
  return `${shortDay(start)} to ${shortDay(end)}`;
}

export const isSalary = (source: string) => /salar|wage/i.test(source);

/** Pay can come early, before a weekend or a holiday. */
const EARLY_DAYS = 7;

/**
 * The day an income counts from. A salary paid up to a week before the month
 * starts belongs to that month, or one would have two and the next none.
 */
export function countsFrom(income: { date: string; source: string }): string {
  if (startDay === 1 || !isSalary(income.source)) return income.date;
  const { year, month } = monthOf(income.date);
  const { next } = monthRange(year, month);
  return (utc(next) - utc(income.date)) / DAY_MS <= EARLY_DAYS
    ? next
    : income.date;
}

/** The dates to load so `countsFrom` can find pay that came early. */
export function incomeWindow(start: string): string {
  if (startDay === 1) return start;
  const from = parse(start);
  from.setDate(from.getDate() - EARLY_DAYS);
  return toLocalISODate(from);
}
