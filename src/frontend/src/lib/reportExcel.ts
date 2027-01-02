import ExcelJS from "exceljs";
import type { ReportDocument } from "./reportDocument";

/** Builds the report as a workbook whose totals are live formulas. */

const argb = (hex: string) => `FF${hex.slice(1).toUpperCase()}`;
const GREEN = argb("#0B6B46");
const DARK = argb("#033F29");
const TINT = argb("#F2F7F4");
const LINE = argb("#DCE5E0");
const INK = argb("#10231B");
const SOFT = argb("#55665D");
const WHITE = argb("#FFFFFF");
const MONEY = '"N$"#,##0.00;[Red]-"N$"#,##0.00';
const DAY = "d mmm yyyy";
const FONT = "Arial";

/** Excel keeps dates in UTC, so this stays on the same day everywhere. */
const toDate = (iso: string) => new Date(`${iso.slice(0, 10)}T00:00:00Z`);
const rand = (cents: number) => cents / 100;
const sum = (list: { cents: number }[]) =>
  rand(list.reduce((s, x) => s + x.cents, 0));
const fill = (color: string): ExcelJS.Fill => ({
  type: "pattern",
  pattern: "solid",
  fgColor: { argb: color },
});

export async function buildReportExcel(
  doc: ReportDocument,
  logo: ArrayBuffer | null,
): Promise<Blob> {
  const book = new ExcelJS.Workbook();
  book.creator = "BudgetWise";
  book.created = new Date();
  const logoId = logo
    ? book.addImage({ buffer: logo as never, extension: "png" })
    : null;

  /** A sheet with the green band on top. Content starts at row 5. */
  const sheet = (name: string, title: string, widths: number[]) => {
    const ws = book.addWorksheet(name, {
      views: [{ showGridLines: false }],
      pageSetup: {
        paperSize: 9,
        fitToPage: true,
        fitToWidth: 1,
        fitToHeight: 0,
        margins: {
          left: 0.5,
          right: 0.5,
          top: 0.5,
          bottom: 0.6,
          header: 0.3,
          footer: 0.3,
        },
      },
      headerFooter: {
        oddFooter: `&L&9Made on ${doc.madeOn}&R&9Page &P of &N`,
      },
    });
    ws.columns = [2, ...widths].map((width) => ({
      width,
      style: { font: { name: FONT, size: 11, color: { argb: INK } } },
    }));
    for (const [row, height] of [
      [1, 38],
      [2, 24],
      [3, 20],
    ]) {
      ws.getRow(row).height = height;
      for (let c = 1; c <= widths.length + 1; c++)
        ws.getCell(row, c).fill = fill(DARK);
    }
    if (logoId != null) {
      ws.addImage(logoId, {
        tl: { col: 1, row: 0.35 } as ExcelJS.Anchor,
        ext: { width: 137, height: 24 },
      });
    } else {
      ws.getCell("B1").value = "BudgetWise";
      ws.getCell("B1").font = {
        name: FONT,
        size: 15,
        bold: true,
        color: { argb: WHITE },
      };
    }
    ws.getCell("B2").value = title;
    ws.getCell("B2").font = {
      name: FONT,
      size: 16,
      bold: true,
      color: { argb: WHITE },
    };
    ws.getCell("B3").value = [
      doc.period,
      doc.span,
      doc.filters.length > 0 && `only ${doc.filters.join(", ")}`,
    ]
      .filter(Boolean)
      .join(", ");
    ws.getCell("B3").font = {
      name: FONT,
      size: 11,
      color: { argb: argb("#CFE6DA") },
    };
    return ws;
  };

  interface Column {
    name: string;
    format?: string;
  }
  /** Returns the first and last data rows. */
  const table = (
    ws: ExcelJS.Worksheet,
    top: number,
    columns: Column[],
    rows: ExcelJS.CellValue[][],
  ) => {
    columns.forEach((c, i) => {
      const cell = ws.getCell(top, i + 2);
      cell.value = c.name;
      cell.fill = fill(GREEN);
      cell.font = { name: FONT, size: 11, bold: true, color: { argb: WHITE } };
      cell.alignment = {
        vertical: "middle",
        horizontal: c.format && c.format !== DAY ? "right" : "left",
        indent: 1,
      };
    });
    ws.getRow(top).height = 22;
    rows.forEach((row, r) => {
      ws.getRow(top + 1 + r).height = 19;
      row.forEach((value, i) => {
        const cell = ws.getCell(top + 1 + r, i + 2);
        cell.value = value;
        const { format } = columns[i];
        if (format) cell.numFmt = format;
        cell.alignment = {
          vertical: "middle",
          horizontal: format && format !== DAY ? "right" : "left",
          indent: 1,
        };
        cell.border = { bottom: { style: "thin", color: { argb: LINE } } };
        if (r % 2 === 1) cell.fill = fill(TINT);
      });
    });
    return { first: top + 1, last: top + rows.length };
  };
  const totalRow = (
    ws: ExcelJS.Worksheet,
    row: number,
    cells: (ExcelJS.CellValue | null)[],
  ) => {
    ws.getRow(row).height = 22;
    cells.forEach((value, i) => {
      const cell = ws.getCell(row, i + 2);
      cell.value = value;
      cell.font = { name: FONT, size: 11, bold: true, color: { argb: INK } };
      cell.border = { top: { style: "medium", color: { argb: INK } } };
      cell.alignment = {
        vertical: "middle",
        horizontal: i === 0 ? "left" : "right",
        indent: 1,
      };
      if (i > 0) cell.numFmt = MONEY;
    });
  };

  // The lists come first in the code, as the summary adds them up.
  const summary = sheet("Summary", "Spending report", [26, 17, 17, 17, 14]);
  const list = sheet("Expenses", "Every expense", [15, 44, 24, 18]);
  const e = table(
    list,
    5,
    [
      { name: "Date", format: DAY },
      { name: "What" },
      { name: "Budget" },
      { name: "Amount", format: MONEY },
    ],
    doc.expenses.map((x) => [toDate(x.date), x.what, x.budget, rand(x.cents)]),
  );
  list.autoFilter = { from: { row: 5, column: 2 }, to: { row: 5, column: 5 } };
  list.views = [{ state: "frozen", ySplit: 5, showGridLines: false }];
  list.pageSetup.printTitlesRow = "5:5";
  const amounts = `Expenses!$E$${e.first}:$E$${Math.max(e.last, e.first)}`;
  const names = `Expenses!$D$${e.first}:$D$${Math.max(e.last, e.first)}`;
  totalRow(list, e.last + 1, [
    "Total",
    null,
    null,
    {
      // Follows the filter, so picking one budget gives that budget's total.
      formula: `SUBTOTAL(109,E${e.first}:E${Math.max(e.last, e.first)})`,
      result: sum(doc.expenses),
    },
  ]);

  let income: ExcelJS.CellValue = rand(doc.incomeCents);
  if (doc.incomes.length > 0) {
    const ws = sheet("Income", "Money in", [15, 44, 18]);
    const r = table(
      ws,
      5,
      [
        { name: "Date", format: DAY },
        { name: "From" },
        { name: "Amount", format: MONEY },
      ],
      doc.incomes.map((i) => [toDate(i.date), i.source, rand(i.cents)]),
    );
    ws.views = [{ state: "frozen", ySplit: 5, showGridLines: false }];
    totalRow(ws, r.last + 1, [
      "Total",
      null,
      { formula: `SUM(D${r.first}:D${r.last})`, result: sum(doc.incomes) },
    ]);
    income = {
      formula: `SUM(Income!$D$${r.first}:$D$${r.last})`,
      result: rand(doc.incomeCents),
    };
  }

  if (doc.months) {
    const { keys, rows } = doc.months;
    const ws = sheet("Months", "Month by month", [
      26,
      ...keys.map(() => 15),
      17,
    ]);
    const letter = (i: number) => ws.getColumn(i).letter;
    const end = letter(keys.length + 2);
    const r = table(
      ws,
      5,
      [
        { name: "Budget" },
        ...keys.map((k) => ({
          name: toDate(`${k}-01`).toLocaleDateString("en-GB", {
            month: "short",
            year: "2-digit",
            timeZone: "UTC",
          }),
          format: MONEY,
        })),
        { name: "Total", format: MONEY },
      ],
      rows.map((row, i) => [
        row.name,
        ...row.cents.map(rand),
        {
          formula: `SUM(C${6 + i}:${end}${6 + i})`,
          result: rand(row.cents.reduce((a, b) => a + b, 0)),
        },
      ]),
    );
    ws.views = [
      { state: "frozen", xSplit: 2, ySplit: 5, showGridLines: false },
    ];
    ws.pageSetup.orientation = "landscape";
    totalRow(ws, r.last + 1, [
      "Total",
      ...[...keys, "all"].map((_, i) => ({
        formula: `SUM(${letter(i + 3)}${r.first}:${letter(i + 3)}${r.last})`,
        result: rand(
          rows.reduce(
            (s, row) =>
              s +
              (i < keys.length
                ? row.cents[i]
                : row.cents.reduce((a, b) => a + b, 0)),
            0,
          ),
        ),
      })),
    ]);
  }

  // ── Summary ──
  const isWhole = doc.filters.length === 0;
  const figures: [string, ExcelJS.CellValue][] = [
    ["Spent", { formula: `SUM(${amounts})`, result: rand(doc.spentCents) }],
    ["A day, on average", rand(Math.round(doc.perDayCents))],
  ];
  if (isWhole) {
    figures.unshift(["Income", income]);
    figures.splice(2, 0, [
      "Kept",
      {
        formula: "C5-C6",
        result: rand(doc.incomeCents - doc.spentCents),
      },
    ]);
  }
  figures.forEach(([label, value], i) => {
    const row = 5 + i;
    summary.getRow(row).height = 24;
    const name = summary.getCell(row, 2);
    name.value = label;
    name.font = { name: FONT, size: 11, color: { argb: SOFT } };
    name.alignment = { vertical: "middle", indent: 1 };
    const cell = summary.getCell(row, 3);
    cell.value = value;
    cell.numFmt = MONEY;
    cell.font = { name: FONT, size: 13, bold: true, color: { argb: INK } };
    cell.alignment = { vertical: "middle", horizontal: "right", indent: 1 };
  });

  const top = 5 + figures.length + 1;
  const hasLimits = doc.budgets.some((b) => b.limitCents != null);
  const b = table(
    summary,
    top,
    [
      { name: "Budget" },
      { name: "Spent", format: MONEY },
      ...(hasLimits
        ? [
            { name: "Limit", format: MONEY },
            { name: "Left", format: MONEY },
          ]
        : []),
      { name: "Share", format: "0%" },
    ],
    doc.budgets.map((x, i) => {
      const row = top + 1 + i;
      const limits: ExcelJS.CellValue[] = hasLimits
        ? x.limitCents == null
          ? [null, null]
          : [
              rand(x.limitCents),
              {
                formula: `D${row}-C${row}`,
                result: rand(x.limitCents - x.cents),
              },
            ]
        : [];
      return [
        x.name,
        {
          formula: `SUMIFS(${amounts},${names},B${row})`,
          result: rand(x.cents),
        },
        ...limits,
        {
          formula: `IF(SUM(${amounts})=0,0,C${row}/SUM(${amounts}))`,
          result: doc.spentCents ? x.cents / doc.spentCents : 0,
        },
      ];
    }),
  );
  // The colour each budget has in the app.
  doc.budgets.forEach((x, i) => {
    summary.getCell(top + 1 + i, 1).fill = fill(argb(x.color));
  });
  if (doc.budgets.length > 0) {
    const share = summary.getColumn(hasLimits ? 6 : 4).letter;
    summary.addConditionalFormatting({
      ref: `${share}${b.first}:${share}${b.last}`,
      rules: [
        {
          type: "dataBar",
          priority: 1,
          gradient: false,
          cfvo: [
            { type: "num", value: 0 },
            { type: "num", value: 1 },
          ],
          color: { argb: argb("#A9DCC1") },
        } as unknown as ExcelJS.ConditionalFormattingRule,
      ],
    });
    const total = (c: string, cents: number) => ({
      formula: `SUM(${c}${b.first}:${c}${b.last})`,
      result: rand(cents),
    });
    const limit = doc.budgets.reduce((s, x) => s + (x.limitCents ?? 0), 0);
    const left = doc.budgets.reduce(
      (s, x) => s + (x.limitCents == null ? 0 : x.limitCents - x.cents),
      0,
    );
    totalRow(summary, b.last + 1, [
      "Total",
      total("C", doc.spentCents),
      ...(hasLimits ? [total("D", limit), total("E", left)] : []),
      null,
    ]);
  }

  if (doc.places.length > 0) {
    table(
      summary,
      b.last + 4,
      [
        { name: "Top places" },
        { name: "Spent", format: MONEY },
        { name: "Times", format: "0" },
      ],
      doc.places.map((p) => [p.name, rand(p.cents), p.count]),
    );
  }

  const buffer = await book.xlsx.writeBuffer();
  return new Blob([buffer as ArrayBuffer], {
    type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  });
}
