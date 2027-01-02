import type { Budget, Expense, Income } from "../types";
import {
  type DateRange,
  bucketByTime,
  budgetByMonth,
  spendingByBudget,
  sumCents,
  topPlaces,
  wholeMonths,
} from "./report";

/** Everything the PDF and the Excel file show, worked out once for both. */
export interface ReportDocument {
  /** "December 2026" or "1 Dec 2026 to 9 Dec 2026". */
  period: string;
  /** The exact days, when a month doesn't start on the 1st. */
  span: string;
  range: DateRange;
  /** What the report was narrowed to, if anything. */
  filters: string[];
  madeOn: string;
  spentCents: number;
  incomeCents: number;
  /** Spending so far divided by the days so far. */
  perDayCents: number;
  /** "8% more than by this point last month". */
  change: string;
  byMonth: boolean;
  columns: {
    key: string;
    totalCents: number;
    parts: { color: string; cents: number }[];
  }[];
  budgets: {
    name: string;
    color: string;
    count: number;
    cents: number;
    limitCents: number | null;
  }[];
  places: { name: string; count: number; cents: number }[];
  /** Only for a report over several months. */
  months: { keys: string[]; rows: { name: string; cents: number[] }[] } | null;
  incomes: { date: string; source: string; cents: number }[];
  expenses: {
    date: string;
    what: string;
    budget: string;
    color: string;
    cents: number;
  }[];
}

export function buildReportDocument(input: {
  period: string;
  span: string;
  range: DateRange;
  filters: string[];
  madeOn: string;
  perDayCents: number;
  change: string;
  expenses: Expense[];
  incomes: Income[];
  budgets: Budget[];
  keyById: Map<bigint, string>;
  colorOf: (key: string) => string;
}): ReportDocument {
  const { expenses, incomes, budgets, range, keyById, colorOf } = input;
  const isFiltered = input.filters.length > 0;
  const keyOf = (e: Expense) => keyById.get(e.budgetId) ?? "unknown";
  const names = new Map(budgets.map((b) => [b.id, b.name]));

  const lines = spendingByBudget(expenses, [], budgets, range)
    // A limit covers all of a budget's spending, not a selection of it.
    .map((l) => (isFiltered ? { ...l, limitCents: null } : l))
    .filter((l) => l.cents > 0n || l.limitCents != null);
  const stacks = lines
    .filter((l) => l.cents > 0n)
    .map((l) => ({
      color: colorOf(l.key),
      buckets: bucketByTime(
        expenses.filter((e) => keyOf(e) === l.key),
        range,
      ),
    }));
  const columns = bucketByTime(expenses, range).map((b, i) => ({
    key: b.key,
    totalCents: Number(b.cents),
    parts: stacks
      .map((s) => ({ color: s.color, cents: Number(s.buckets[i].cents) }))
      .filter((p) => p.cents > 0),
  }));

  let months: ReportDocument["months"] = null;
  if (wholeMonths(range) > 1) {
    const grid = budgetByMonth(expenses, range, keyById);
    months = {
      keys: grid.months,
      rows: lines
        .filter((l) => l.cents > 0n)
        .map((l) => ({
          name: l.name,
          cents: grid.months.map((m) =>
            Number(grid.cells.get(`${l.key}|${m}`) ?? 0n),
          ),
        })),
    };
  }

  return {
    period: input.period,
    span: input.span,
    range,
    filters: input.filters,
    madeOn: input.madeOn,
    perDayCents: input.perDayCents,
    change: input.change,
    spentCents: Number(sumCents(expenses)),
    incomeCents: incomes.reduce((sum, i) => sum + Number(i.amountCents), 0),
    byMonth: columns[0]?.key.length === 7,
    columns,
    budgets: lines.map((l) => ({
      name: l.name,
      color: colorOf(l.key),
      count: l.count,
      cents: Number(l.cents),
      limitCents: l.limitCents == null ? null : Number(l.limitCents),
    })),
    places: topPlaces(expenses, 8).map((p) => ({
      ...p,
      cents: Number(p.cents),
    })),
    months,
    incomes: [...incomes]
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((i) => ({
        date: i.date,
        source: i.source,
        cents: Number(i.amountCents),
      })),
    expenses: [...expenses]
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((e) => {
        const budget = names.get(e.budgetId) ?? "Unknown";
        return {
          date: e.date,
          what: e.notes?.trim() || budget,
          budget,
          color: colorOf(keyOf(e)),
          cents: Number(e.amountCents),
        };
      }),
  };
}

export const reportFileName = (doc: ReportDocument, extension: string) =>
  `BudgetWise ${doc.period}.${extension}`;
