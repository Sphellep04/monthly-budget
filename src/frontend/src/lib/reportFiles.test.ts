import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import type { Budget, Expense, Income } from "../types";
import { budgetKeyById } from "./report";
import { buildReportDocument } from "./reportDocument";
import { buildReportExcel } from "./reportExcel";
import { axisTop, buildReportPdf, printable } from "./reportPdf";

const budget = (id: bigint, name: string, limit: bigint) =>
  ({
    id,
    name,
    limitCents: limit,
    year: 2026n,
    month: 3n,
    color: "#12A15F",
  }) as Budget;
const expense = (budgetId: bigint, date: string, cents: bigint, notes = "") =>
  ({ id: cents, budgetId, date, amountCents: cents, notes }) as Expense;

const budgets = [budget(1n, "Food", 50_000n), budget(2n, "Fun", 0n)];
const make = (filters: string[] = []) =>
  buildReportDocument({
    period: "March 2026",
    span: "",
    range: { start: "2026-03-01", end: "2026-03-31" },
    filters,
    madeOn: "1 Apr 2026",
    perDayCents: 2000,
    change: "",
    expenses: [
      expense(1n, "2026-03-09", 60_000n, "=SUM(1)"),
      expense(2n, "2026-03-02", 2_050n),
    ],
    incomes: [
      { date: "2026-03-25", source: "Salary", amountCents: 100_000n } as Income,
    ],
    budgets,
    keyById: budgetKeyById(budgets),
    colorOf: () => "#12A15F",
  });

describe("report document", () => {
  it("adds up the same way in every part", () => {
    const doc = make();
    const total = (list: { cents: number }[]) =>
      list.reduce((s, x) => s + x.cents, 0);
    expect(doc.spentCents).toBe(62_050);
    expect(total(doc.budgets)).toBe(62_050);
    expect(total(doc.expenses)).toBe(62_050);
    expect(doc.columns.reduce((s, c) => s + c.totalCents, 0)).toBe(62_050);
    expect(doc.expenses[0]).toMatchObject({ what: "Fun", date: "2026-03-02" });
  });

  it("leaves limits out of a narrowed report", () => {
    expect(make().budgets[0].limitCents).toBe(50_000);
    expect(make(["Food"]).budgets[0].limitCents).toBeNull();
  });
});

describe("PDF", () => {
  it("is made without the picture", () => {
    expect(buildReportPdf(make(), null).size).toBeGreaterThan(3000);
  });
  it("keeps accents and drops what the font can't draw", () => {
    expect(printable("Café\u00a0N$5 \u2019 🍕")).toBe("Café N$5 '");
  });
  it("puts the axis at a round number", () => {
    expect(axisTop(450_000)).toBe(500_000);
    expect(axisTop(10_000)).toBe(10_000);
  });
});

describe("Excel", () => {
  it("has live totals, and a note is never run as a formula", async () => {
    const book = new ExcelJS.Workbook();
    const blob = await buildReportExcel(make(), null);
    await book.xlsx.load((await blob.arrayBuffer()) as never);
    expect(book.worksheets.map((w) => w.name)).toEqual([
      "Summary",
      "Expenses",
      "Income",
    ]);
    const list = book.getWorksheet("Expenses");
    expect(list?.getCell("C7").value).toBe("=SUM(1)");
    expect(list?.getCell("E8").value).toMatchObject({ result: 620.5 });
    expect(book.getWorksheet("Summary")?.getCell("C7").value).toMatchObject({
      formula: "C5-C6",
      result: 379.5,
    });
  });
});
