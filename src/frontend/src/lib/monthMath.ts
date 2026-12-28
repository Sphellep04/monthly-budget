/** Today's day when the month is still running, so it isn't set against a whole one. */
export function dayReached(
  year: number,
  month: number,
  today = new Date(),
): number | undefined {
  return today.getFullYear() === year && today.getMonth() + 1 === month
    ? today.getDate()
    : undefined;
}

/** Shifts a year/month pair by `delta` months (negative to go back). */
export function shiftMonth(
  year: number,
  month: number,
  delta: number,
): { year: number; month: number } {
  const total = year * 12 + (month - 1) + delta;
  return {
    year: Math.floor(total / 12),
    month: (((total % 12) + 12) % 12) + 1,
  };
}
