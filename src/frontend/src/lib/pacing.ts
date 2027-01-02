import { dayReached, daysInMonth } from "./payMonth";

export interface DailyPace {
  daysLeft: number;
  perDayCents: number;
}

/**
 * How much is safe to spend per remaining day this month, so the budget
 * lasts to month-end. Only meaningful for the month actually in progress -
 * a past or future month has no "days left" to pace against, so this
 * returns null for anything but the real current month.
 */
export function computeDailyPace(
  year: number,
  month: number,
  remainingCents: number,
  today: Date = new Date(),
): DailyPace | null {
  const reached = dayReached(year, month, today);
  if (!reached) return null;

  // Inclusive of today: "18 days left" means today plus 17 more.
  const daysLeft = daysInMonth(year, month) - reached + 1;
  const perDayCents = Math.max(remainingCents, 0) / daysLeft;

  return { daysLeft, perDayCents };
}
