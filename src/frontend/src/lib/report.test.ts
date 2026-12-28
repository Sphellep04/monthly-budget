import { describe, expect, it } from "vitest";
import type { Budget, Expense } from "../types";
import { csvField } from "./csvExport";
import {
  bucketByTime,
  comparison,
  percentChange,
  presetRange,
  spendingByBudget,
  topPlaces,
  wholeMonths,
} from "./report";

const budget = (id: number, name: string, year: number, month: number) =>
  ({
    id: BigInt(id),
    name,
    year: BigInt(year),
    month: BigInt(month),
    limitCents: 1000n,
  }) as Budget;
const spend = (budgetId: number, date: string, cents: number, notes?: string) =>
  ({
    id: 1n,
    budgetId: BigInt(budgetId),
    date,
    amountCents: BigInt(cents),
    notes,
  }) as Expense;

describe("periods", () => {
  it("steps through months across a year end", () => {
    const today = new Date(2027, 0, 31);
    expect(presetRange("month", today, -1)).toEqual({
      start: "2026-12-01",
      end: "2026-12-31",
    });
    expect(presetRange("quarter", today)).toEqual({
      start: "2026-11-01",
      end: "2027-01-31",
    });
    expect(presetRange("year", today, -1)).toEqual({
      start: "2026-01-01",
      end: "2026-12-31",
    });
  });

  it("knows which ranges are whole months", () => {
    expect(wholeMonths({ start: "2026-11-01", end: "2027-01-31" })).toBe(3);
    expect(wholeMonths({ start: "2027-02-01", end: "2027-02-27" })).toBe(0);
  });

  it("compares a month in progress with the same days before", () => {
    const range = { start: "2027-02-01", end: "2027-02-28" };
    expect(comparison(range, new Date(2027, 1, 10))).toEqual({
      current: { start: "2027-02-01", end: "2027-02-10" },
      previous: { start: "2027-01-01", end: "2027-01-10" },
    });
    expect(comparison(range, new Date(2027, 5, 1)).previous).toEqual({
      start: "2027-01-01",
      end: "2027-01-31",
    });
  });

  it("never reads past the end of a shorter month", () => {
    const march = { start: "2027-03-01", end: "2027-03-31" };
    expect(comparison(march, new Date(2027, 2, 30)).previous).toEqual({
      start: "2027-02-01",
      end: "2027-02-28",
    });
  });

  it("compares a custom range with the same number of days before it", () => {
    const week = { start: "2027-01-04", end: "2027-01-10" };
    expect(comparison(week, new Date(2027, 5, 1)).previous).toEqual({
      start: "2026-12-28",
      end: "2027-01-03",
    });
  });
});

describe("bucketByTime", () => {
  it("uses days for a month and months for a year, with empty ones", () => {
    const days = bucketByTime([spend(1, "2027-02-03", 500)], {
      start: "2027-02-01",
      end: "2027-02-28",
    });
    expect(days).toHaveLength(28);
    expect(days[2]).toEqual({ key: "2027-02-03", cents: 500n });
    const months = bucketByTime([spend(1, "2027-02-03", 500)], {
      start: "2027-01-01",
      end: "2027-12-31",
    });
    expect(months).toHaveLength(12);
    expect(months[1]).toEqual({ key: "2027-02", cents: 500n });
  });
});

describe("spendingByBudget", () => {
  it("joins each month's budget of the same name, with a combined limit", () => {
    const lines = spendingByBudget(
      [spend(1, "2027-01-05", 700), spend(2, "2027-02-05", 900)],
      [spend(3, "2026-12-05", 400)],
      [
        budget(1, "Food", 2027, 1),
        budget(2, "food", 2027, 2),
        budget(3, "Food", 2026, 12),
      ],
      { start: "2027-01-01", end: "2027-02-28" },
    );
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({
      cents: 1600n,
      count: 2,
      previousCents: 400n,
      limitCents: 2000n,
    });
  });

  it("shows no limit for part of a month", () => {
    const [line] = spendingByBudget(
      [spend(1, "2027-01-05", 700)],
      [],
      [budget(1, "Food", 2027, 1)],
      { start: "2027-01-01", end: "2027-01-15" },
    );
    expect(line.limitCents).toBeNull();
  });
});

it("groups places by note, ignoring case and blanks", () => {
  const places = topPlaces([
    spend(1, "2027-01-01", 100, "Spar"),
    spend(1, "2027-01-02", 300, "SPAR "),
    spend(1, "2027-01-03", 200, "Engen"),
    spend(1, "2027-01-04", 999),
  ]);
  expect(places.map((p) => [p.name, p.cents, p.count])).toEqual([
    ["Spar", 400n, 2],
    ["Engen", 200n, 1],
  ]);
});

it("has no percentage when there's nothing to compare with", () => {
  expect(percentChange(500n, 0n)).toBeNull();
  expect(percentChange(150n, 100n)).toBe(50);
});

it("stops a note from running as an Excel formula", () => {
  expect(csvField('=HYPERLINK("x")')).toBe(`"'=HYPERLINK(""x"")"`);
  expect(csvField("-12.50")).toBe('"-12.50"');
});
