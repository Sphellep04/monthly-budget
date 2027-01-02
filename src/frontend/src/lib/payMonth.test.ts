import { afterEach, describe, expect, it } from "vitest";
import {
  countsFrom,
  dateOfDay,
  dayNumber,
  daysInMonth,
  dueDate,
  monthOf,
  monthRange,
  monthSpan,
  setMonthStart,
} from "./payMonth";
import { comparison, presetRange, wholeMonths } from "./report";

afterEach(() => setMonthStart(1));

describe("a calendar month", () => {
  it("runs from the 1st to the last day", () => {
    expect(monthRange(2026, 12)).toEqual({
      start: "2026-12-01",
      end: "2026-12-31",
      next: "2027-01-01",
    });
    expect(monthSpan(2026, 12)).toBe("");
    expect(dayNumber("2026-12-31")).toBe(31);
  });
});

describe("a month from payday", () => {
  it("is named for the month it mostly falls in", () => {
    setMonthStart(25);
    expect(monthRange(2027, 1)).toMatchObject({
      start: "2026-12-25",
      end: "2027-01-24",
    });
    expect(monthOf("2026-12-24")).toEqual({ year: 2026, month: 12 });
    expect(monthOf("2026-12-25")).toEqual({ year: 2027, month: 1 });
    expect(monthSpan(2027, 1)).toBe("25 Dec to 24 Jan");
    setMonthStart(2);
    expect(monthRange(2027, 1).start).toBe("2027-01-02");
    expect(monthOf("2027-01-01")).toEqual({ year: 2026, month: 12 });
  });

  it("puts every day in exactly one month, whatever the start", () => {
    for (const start of [1, 2, 15, 16, 25, 28]) {
      setMonthStart(start);
      for (let i = 0; i < 1100; i++) {
        const day = new Date(Date.UTC(2026, 0, 1 + i))
          .toISOString()
          .slice(0, 10);
        const { year, month } = monthOf(day);
        const range = monthRange(year, month);
        expect(day >= range.start && day <= range.end).toBe(true);
        const n = dayNumber(day);
        expect(n).toBeLessThanOrEqual(daysInMonth(year, month));
        expect(dateOfDay(year, month, n).getDate()).toBe(Number(day.slice(8)));
      }
    }
  });

  it("finds a bill's due date inside the month", () => {
    setMonthStart(25);
    expect(dueDate(2027, 1, 1)).toBe("2027-01-01");
    expect(dueDate(2027, 1, 26)).toBe("2026-12-26");
    expect(dueDate(2027, 3, 31)).toBe("2027-02-28");
    setMonthStart(1);
    expect(dueDate(2027, 2, 31)).toBe("2027-02-28");
  });

  it("counts a salary paid a few days early for the coming month", () => {
    setMonthStart(25);
    const pay = (date: string, source = "Salary") =>
      countsFrom({ date, source });
    expect(pay("2026-12-19")).toBe("2026-12-25");
    expect(pay("2026-12-10")).toBe("2026-12-10");
    expect(pay("2026-12-19", "From a friend")).toBe("2026-12-19");
    setMonthStart(1);
    expect(pay("2026-12-31")).toBe("2026-12-31");
  });

  it("carries through to the report's periods", () => {
    setMonthStart(25);
    const today = new Date(2027, 0, 2);
    const range = presetRange("month", today);
    expect(range).toEqual({ start: "2026-12-25", end: "2027-01-24" });
    expect(wholeMonths(presetRange("quarter", today))).toBe(3);
    expect(comparison(range, today).previous).toEqual({
      start: "2026-11-25",
      end: "2026-12-03",
    });
  });
});
