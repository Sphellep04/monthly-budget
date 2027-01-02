import type { Income, SavingsGoal } from "../types";
import { isSalary } from "./payMonth";

/**
 * Works out a savings plan: a share of every salary, moved on the same day
 * each month until the target date. Pure, so the sums can be tested.
 */

export interface SavingsPlan extends SavingsGoal {
  savePercent: number;
  startDate: string;
  targetDate: string;
}

/** The goal being saved for each payday, if there is one. */
export function activePlan(goals: SavingsGoal[]): SavingsPlan | null {
  return (
    (goals.find(
      (g) => g.savePercent && g.startDate && g.targetDate && !g.completedAt,
    ) as SavingsPlan | undefined) ?? null
  );
}

export interface PlanStatus {
  /** The last salary seen; 0 when there isn't one yet. */
  salaryCents: number;
  /** The share of that salary, or an even split when there's no salary yet. */
  amountCents: number;
  savedCents: number;
  /** What should be saved by today. */
  expectedCents: number;
  /** Still to move to be on plan; 0 when on track or ahead. */
  behindCents: number;
  /** The next day to save, or null when the last one has passed. */
  nextDate: string | null;
  /** Days to save on, over the whole plan. */
  saves: number;
  /** Where the plan ends up if every remaining amount is saved. */
  forecastCents: number;
  /** Saved from each payday left, this still reaches the target. */
  neededCents: number;
  /** The same as a share of the salary, or null without one. */
  neededPercent: number | null;
}

type Pay = Pick<Income, "date" | "amountCents" | "source">;

/** Up to the next N$10, so it's an easy amount to transfer. */
const upTo10 = (cents: number) => Math.ceil(cents / 1000) * 1000;

/** The day to save in each month of the plan. */
export function saveDates(startDate: string, targetDate: string): string[] {
  const [year, month, day] = startDate.split("-").map(Number);
  const dates: string[] = [];
  for (let i = 0; i < 600; i++) {
    const m = month - 1 + i;
    const y = year + Math.floor(m / 12);
    const last = new Date(y, (m % 12) + 1, 0).getDate();
    const date = `${y}-${String((m % 12) + 1).padStart(2, "0")}-${String(Math.min(day, last)).padStart(2, "0")}`;
    if (date > targetDate) break;
    dates.push(date);
  }
  return dates;
}

/** Salary by month. Without one named salary, the biggest payer is used. */
function salaries(incomes: Pay[]): Map<string, number> {
  let pay = incomes.filter((i) => isSalary(i.source));
  if (pay.length === 0 && incomes.length > 0) {
    const biggest = incomes.reduce((a, b) =>
      b.amountCents > a.amountCents ? b : a,
    );
    pay = incomes.filter((i) => i.source === biggest.source);
  }
  const months = new Map<string, number>();
  for (const i of pay) {
    const key = i.date.slice(0, 7);
    months.set(key, (months.get(key) ?? 0) + Number(i.amountCents));
  }
  return months;
}

export function planStatus(
  plan: SavingsPlan,
  incomes: Pay[],
  today: string,
): PlanStatus {
  const target = Number(plan.targetCents);
  const saved = Number(plan.savedCents);
  const dates = saveDates(plan.startDate, plan.targetDate);
  const byMonth = salaries(incomes.filter((i) => i.date <= today));
  const latest = [...byMonth.keys()].sort().pop();
  const salary = latest ? (byMonth.get(latest) ?? 0) : 0;
  const share = (cents: number) => upTo10((cents * plan.savePercent) / 100);
  const amount = salary
    ? share(salary)
    : upTo10(target / Math.max(dates.length, 1));

  const past = dates.filter((d) => d <= today);
  const expected = Math.min(
    target,
    past.reduce((sum, d) => {
      const own = byMonth.get(d.slice(0, 7));
      return sum + (own ? share(own) : amount);
    }, 0),
  );
  const behind = Math.max(0, expected - saved);
  const ahead = dates.length - past.length;
  // A missed payday can still be made up today, so it counts as one more.
  const left = ahead + (behind > 0 ? 1 : 0);
  const needed = upTo10(Math.max(0, target - saved) / Math.max(left, 1));

  return {
    salaryCents: salary,
    amountCents: amount,
    savedCents: saved,
    expectedCents: expected,
    behindCents: behind,
    nextDate: dates.find((d) => d > today) ?? null,
    saves: dates.length,
    forecastCents: saved + behind + amount * ahead,
    neededCents: needed,
    neededPercent: salary ? Math.ceil((needed / salary) * 100) : null,
  };
}

/** True when a transfer's wording says it's for savings. */
export function looksLikeSavings(label: string): boolean {
  return /sav|pocket|invest|deposit|notice|32 ?day|\be?-?call\b/i.test(label);
}
