import { describe, expect, it } from "vitest";
import {
  billOccurrencesDue,
  resolveBudgetForMonth,
  templateAndOlderCopies,
  withoutSupersededTemplates,
} from "./recurring";

const budgets = [
  { id: 1, name: "Rent", year: 2026, month: 11 },
  { id: 2, name: "Rent", year: 2026, month: 12 },
  { id: 3, name: "rent ", year: 2027, month: 1 },
  { id: 4, name: "Food", year: 2027, month: 1 },
];
const template = (id: number, budget_id: number, name = "Flat", day = 1) => ({
  id,
  budget_id,
  name,
  day_of_month: day,
});

describe("resolveBudgetForMonth", () => {
  it("finds the same-named budget in a later month", () => {
    expect(resolveBudgetForMonth(template(9, 1), budgets, 2027, 1)?.id).toBe(3);
  });

  it("returns the template's own budget in its own month", () => {
    expect(resolveBudgetForMonth(template(9, 1), budgets, 2026, 11)?.id).toBe(
      1,
    );
  });

  it("returns nothing when that month has no such budget", () => {
    expect(
      resolveBudgetForMonth(template(9, 1), budgets, 2027, 2),
    ).toBeUndefined();
  });
});

describe("withoutSupersededTemplates", () => {
  it("keeps only the newest copy of a bill re-entered each month", () => {
    const kept = withoutSupersededTemplates(
      [template(1, 1), template(2, 2, "flat"), template(3, 3)],
      budgets,
    );
    expect(kept.map((t) => t.id)).toEqual([3]);
  });

  it("keeps different bills, and two of the same on one budget", () => {
    const all = [
      template(1, 3),
      template(2, 3),
      template(3, 1, "Flat", 15),
      template(4, 1, "Garage"),
      template(5, 4),
    ];
    expect(withoutSupersededTemplates(all, budgets)).toEqual(all);
  });
});

describe("templateAndOlderCopies", () => {
  it("includes older copies but never newer or unrelated ones", () => {
    const all = [
      template(1, 1),
      template(2, 2),
      template(3, 3),
      template(4, 1, "Garage"),
    ];
    expect(templateAndOlderCopies(all[1], all, budgets)).toEqual([1, 2]);
  });
});

describe("billOccurrencesDue", () => {
  const bill = (
    day_of_month: number,
    frequency: "monthly" | "quarterly" | "annually" = "monthly",
    anchor_month: number | null = null,
  ) => ({ day_of_month, frequency, anchor_month });

  it("flags a bill due on the 1st at the end of the month before", () => {
    const due = billOccurrencesDue(bill(1), new Date(2026, 11, 30), 3);
    expect(due.map((d) => [d.year, d.month, d.day, d.daysUntilDue])).toEqual([
      [2026, 12, 1, -29],
      [2027, 1, 1, 2],
    ]);
  });

  it("ignores annual and quarterly bills outside their months", () => {
    const today = new Date(2026, 11, 10);
    expect(billOccurrencesDue(bill(10, "annually", 6), today, 7)).toEqual([]);
    expect(billOccurrencesDue(bill(10, "quarterly", 2), today, 7)).toEqual([]);
    expect(billOccurrencesDue(bill(10, "quarterly", 3), today, 7)).toHaveLength(
      1,
    );
  });

  it("moves day 31 to the last day of a shorter month", () => {
    const due = billOccurrencesDue(bill(31), new Date(2027, 1, 27), 3);
    expect(due[0]).toMatchObject({ month: 2, day: 28, daysUntilDue: 1 });
  });
});
