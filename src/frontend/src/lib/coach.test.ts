import { describe, expect, it } from "vitest";
import {
  type CoachExpense,
  type CoachInput,
  ordinal,
  reviewMonth,
  suggestLimits,
} from "./coach";

const spend = (
  day: number,
  rands: number,
  category: string,
  notes = "",
  month = 3,
): CoachExpense => ({
  date: `2026-0${month}-${String(day).padStart(2, "0")}`,
  amountCents: BigInt(rands * 100),
  budget: category,
  category,
  notes,
});
const input = (over: Partial<CoachInput>): CoachInput => ({
  year: 2026,
  month: 3,
  today: "2026-04-10",
  expenses: [],
  earlier: [],
  incomes: [],
  budgets: [],
  ...over,
});
const find = (over: Partial<CoachInput>, id: string) =>
  reviewMonth(input(over)).findings.find((f) => f.id === id);
const pay = [{ date: "2026-03-20", amountCents: 1000000n, source: "Salary" }];

describe("reviewMonth", () => {
  it("says nothing about an empty month", () => {
    expect(reviewMonth(input({ incomes: pay })).findings).toEqual([]);
  });

  it("flags spending more than came in, and praises keeping a fifth", () => {
    expect(
      find({ incomes: pay, expenses: [spend(1, 12000, "Housing")] }, "kept"),
    ).toMatchObject({ tone: "fix" });
    expect(
      find({ incomes: pay, expenses: [spend(1, 7000, "Housing")] }, "kept"),
    ).toMatchObject({ tone: "good" });
  });

  it("measures the five days from payday, without rent", () => {
    const expenses = [
      spend(19, 900, "Shopping"),
      spend(20, 3000, "Shopping"),
      spend(24, 1000, "Dining Out"),
      spend(25, 900, "Shopping"),
      spend(21, 4000, "Housing"),
    ];
    expect(find({ incomes: pay, expenses }, "payday")?.title).toContain("40%");
  });

  it("compares an unfinished month with the same days before", () => {
    const earlier = [
      [spend(5, 200, "Shopping", "", 2), spend(27, 2000, "Shopping", "", 2)],
    ];
    const expenses = [spend(6, 500, "Shopping")];
    expect(
      find({ expenses, earlier, today: "2026-03-10" }, "up-Shopping")
        ?.saveCents,
    ).toBe(30000);
    expect(find({ expenses, earlier }, "up-Shopping")).toBeUndefined();
  });

  it("only calls it a repeat payment when it is the same each month", () => {
    const show = (m: number, n = 99) =>
      spend(3, n, "Entertainment", "Showmax", m);
    expect(
      find(
        { expenses: [show(3)], earlier: [[show(2)], [show(1)]] },
        "subscriptions",
      )?.detail,
    ).toContain("Showmax");
    expect(
      find(
        { expenses: [show(3)], earlier: [[show(2)], [show(1, 50)]] },
        "subscriptions",
      ),
    ).toBeUndefined();
  });

  it("notices a salary that's in twice", () => {
    const pay = (rand: number, source: string, day: string) => ({
      date: `2026-03-${day}`,
      source,
      amountCents: BigInt(rand * 100),
    });
    const expenses = [spend(1, 100, "Cash")];
    const real = pay(19100, "Salary", "19");
    expect(
      find({ expenses, incomes: [real, pay(20000, "Pay", "25")] }, "pay-twice")
        ?.tone,
    ).toBe("fix");
    expect(
      find({ expenses, incomes: [real, pay(5000, "Gift", "2")] }, "pay-twice"),
    ).toBeUndefined();
  });

  it("ignores budgets without a limit", () => {
    const expenses = [spend(1, 100, "Cash")];
    const budget = { name: "Cash", category: "Cash", limitCents: 0n };
    expect(
      find({ expenses, budgets: [budget] }, "over-budget"),
    ).toBeUndefined();
    expect(
      find(
        { expenses, budgets: [{ ...budget, limitCents: 5000n }] },
        "over-budget",
      )?.tone,
    ).toBe("fix");
  });

  it("picks the tip worth the most", () => {
    const expenses = [
      spend(1, 900, "Dining Out"),
      spend(2, 900, "Dining Out"),
      ...Array.from({ length: 9 }, (_, i) => spend(i + 1, 50, "Shopping")),
    ];
    expect(reviewMonth(input({ expenses })).best?.id).toBe("dining");
  });
});

describe("suggestLimits", () => {
  it("rounds essentials up and trims the rest by 15%", () => {
    const limits = suggestLimits(
      [[spend(1, 1010, "Groceries"), spend(1, 1000, "Shopping")]],
      1000000,
    );
    expect(limits.map((l) => [l.name, l.limitCents])).toEqual([
      ["Groceries", 105000],
      ["Shopping", 85000],
    ]);
  });

  it("trims further to fit income, but not below half", () => {
    const months = [[spend(1, 5000, "Housing"), spend(1, 5000, "Shopping")]];
    expect(suggestLimits(months, 900000)[1].limitCents).toBe(310000);
    expect(suggestLimits(months, 100000)[1].limitCents).toBe(250000);
  });

  it("skips what has no category", () => {
    expect(suggestLimits([[spend(1, 10, "Unplanned")]], 0)).toEqual([]);
  });
});

it("writes ordinals", () => {
  expect([1, 2, 3, 11, 22, 25].map(ordinal)).toEqual([
    "1st",
    "2nd",
    "3rd",
    "11th",
    "22nd",
    "25th",
  ]);
});
