import type { RecurringFrequency } from "../types";
import { shiftMonth } from "./monthMath";
import { dueDate, monthOf } from "./payMonth";

/** Whether a recurring item with this frequency/anchor should generate an occurrence in `month`. */
export function recurringAppliesInMonth(
  frequency: RecurringFrequency,
  anchorMonth: number | null,
  month: number,
): boolean {
  if (frequency === "monthly" || anchorMonth == null) return true;
  if (frequency === "annually") return month === anchorMonth;
  // quarterly: recurs every 3 months from the anchor
  return (((month - anchorMonth) % 3) + 3) % 3 === 0;
}

type Id = number | string;

interface TemplateLike {
  id: Id;
  budget_id: Id;
  name: string;
  day_of_month: number;
}

interface BudgetLike {
  id: Id;
  name: string;
  year: number;
  month: number;
}

const normalize = (name: string) => name.trim().toLowerCase();

/**
 * Budgets are new rows every month, so a recurring template's budget_id only
 * ever points at the month it was created in. The budget's name is what
 * carries over, so that's how a template finds its budget in other months.
 */
export function resolveBudgetForMonth<B extends BudgetLike>(
  template: TemplateLike,
  budgets: B[],
  year: number,
  month: number,
): B | undefined {
  const own = budgets.find((b) => String(b.id) === String(template.budget_id));
  if (!own) return undefined;
  if (own.year === year && own.month === month) return own;
  return budgets.find(
    (b) =>
      b.year === year &&
      b.month === month &&
      normalize(b.name) === normalize(own.name),
  );
}

/** Identifies "the same bill" entered again on a later month's budget. */
function repeatKey(template: TemplateLike, budget: BudgetLike): string {
  return JSON.stringify([
    normalize(budget.name),
    normalize(template.name),
    template.day_of_month,
  ]);
}

/**
 * Drops templates that were typed in again on a later month's budget. Before
 * templates carried over between months, re-creating them each month was the
 * only way to keep a bill going - without this, every one of those copies
 * would now apply at once. Two templates on the same month's budget are kept.
 */
export function withoutSupersededTemplates<T extends TemplateLike>(
  templates: T[],
  budgets: BudgetLike[],
): T[] {
  const budgetById = new Map(budgets.map((b) => [String(b.id), b]));
  const monthIndex = (t: T) => {
    const b = budgetById.get(String(t.budget_id));
    return b ? b.year * 12 + b.month : -1;
  };
  const latest = new Map<string, number>();
  for (const t of templates) {
    const budget = budgetById.get(String(t.budget_id));
    if (!budget) continue;
    const key = repeatKey(t, budget);
    latest.set(key, Math.max(latest.get(key) ?? -1, monthIndex(t)));
  }
  return templates.filter((t) => {
    const budget = budgetById.get(String(t.budget_id));
    return !budget || latest.get(repeatKey(t, budget)) === monthIndex(t);
  });
}

/** The ids of `template` plus every older copy of it that it supersedes. */
export function templateAndOlderCopies<T extends TemplateLike>(
  template: T,
  templates: T[],
  budgets: BudgetLike[],
): Id[] {
  const budgetById = new Map(budgets.map((b) => [String(b.id), b]));
  const budget = budgetById.get(String(template.budget_id));
  if (!budget) return [template.id];
  const key = repeatKey(template, budget);
  const index = budget.year * 12 + budget.month;
  return templates
    .filter((t) => {
      if (String(t.id) === String(template.id)) return true;
      const b = budgetById.get(String(t.budget_id));
      return !!b && b.year * 12 + b.month < index && repeatKey(t, b) === key;
    })
    .map((t) => t.id);
}

export interface BillOccurrence {
  year: number;
  month: number;
  day: number;
  daysUntilDue: number;
}

/**
 * This month's and next month's due dates for a recurring bill that are
 * overdue or due within `within` days. Next month only counts once its due
 * date is inside the window, so a bill due on the 1st is flagged on the 30th.
 */
export function billOccurrencesDue(
  template: {
    day_of_month: number;
    frequency: RecurringFrequency;
    anchor_month: number | null;
  },
  today: Date,
  within: number,
): BillOccurrence[] {
  const todayUtc = Date.UTC(
    today.getFullYear(),
    today.getMonth(),
    today.getDate(),
  );
  const result: BillOccurrence[] = [];
  const now = monthOf(today);
  for (const offset of [0, 1]) {
    const { year, month } = shiftMonth(now.year, now.month, offset);
    const [dueYear, dueMonth, day] = dueDate(year, month, template.day_of_month)
      .split("-")
      .map(Number);
    if (
      !recurringAppliesInMonth(
        template.frequency,
        template.anchor_month,
        dueMonth,
      )
    )
      continue;
    const daysUntilDue = Math.round(
      (Date.UTC(dueYear, dueMonth - 1, day) - todayUtc) / 86_400_000,
    );
    if (daysUntilDue <= within) result.push({ year, month, day, daysUntilDue });
  }
  return result;
}
