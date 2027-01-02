import { jsPDF } from "jspdf";
import { formatCents, formatMoney } from "../types";
import type { ReportDocument } from "./reportDocument";

/** Draws the report as an A4 document. Sizes are in millimetres. */

const PAGE = { width: 210, height: 297 };
const LEFT = 16;
const RIGHT = PAGE.width - 16;
const WIDTH = RIGHT - LEFT;
const BOTTOM = PAGE.height - 20;

const INK = "#10231B";
const SOFT = "#55665D";
const LINE = "#DCE5E0";
const TINT = "#F2F7F4";
const GREEN = "#0B6B46";
const RED = "#C22B2B";

const MONTHS = "Jan Feb Mar Apr May Jun Jul Aug Sep Oct Nov Dec".split(" ");
const shortDay = (iso: string) =>
  `${Number(iso.slice(8))} ${MONTHS[Number(iso.slice(5, 7)) - 1]}`;
const shortMonth = (key: string) => MONTHS[Number(key.slice(5, 7)) - 1];

/** The built-in font only has Western letters; the rest would print as junk. */
export function printable(text: string): string {
  return text
    .replace(/[\u00a0\u202f\u2009]/g, " ")
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201c\u201d]/g, '"')
    .replace(/[\u2010-\u2015\u2212]/g, "-")
    .normalize("NFC")
    .replace(/[^\x20-\x7e\xa1-\xff]/g, (c) =>
      c.normalize("NFKD").replace(/[^\x20-\x7e]/g, ""),
    )
    .replace(/\s+/g, " ")
    .trim();
}
const money = (cents: number) => printable(formatCents(cents));
const round = (cents: number) => printable(formatMoney(cents));

/** A round number of rand at or above the tallest column. */
export function axisTop(cents: number): number {
  const rand = Math.max(cents / 100, 1);
  const power = 10 ** Math.floor(Math.log10(rand));
  const step = [1, 1.5, 2, 3, 4, 5, 6, 8, 10].find((s) => s * power >= rand);
  return (step ?? 10) * power * 100;
}

export function buildReportPdf(
  doc: ReportDocument,
  header: string | null,
): Blob {
  const pdf = new jsPDF({ unit: "mm", format: "a4", compress: true });
  pdf.setProperties({
    title: `Spending report, ${doc.period}`,
    creator: "BudgetWise",
  });
  let y = 0;

  const text = (
    value: string,
    x: number,
    at: number,
    {
      size = 10,
      color = INK,
      bold = false,
      align = "left",
      max,
    }: {
      size?: number;
      color?: string;
      bold?: boolean;
      align?: "left" | "right" | "center";
      max?: number;
    } = {},
  ) => {
    pdf.setFont("helvetica", bold ? "bold" : "normal");
    pdf.setFontSize(size);
    pdf.setTextColor(color);
    let shown = printable(value);
    if (max && pdf.getTextWidth(shown) > max) {
      while (shown && pdf.getTextWidth(`${shown}...`) > max)
        shown = shown.slice(0, -1);
      shown = `${shown.trimEnd()}...`;
    }
    pdf.text(shown, x, at, { align });
  };
  const rule = (at: number, color = LINE, weight = 0.2) => {
    pdf.setDrawColor(color);
    pdf.setLineWidth(weight);
    pdf.line(LEFT, at, RIGHT, at);
  };
  const box = (
    x: number,
    at: number,
    w: number,
    h: number,
    color: string,
    radius = 0,
  ) => {
    if (w <= 0 || h <= 0) return;
    pdf.setFillColor(color);
    const r = Math.min(radius, w / 2, h / 2);
    pdf.roundedRect(x, at, w, h, r, r, "F");
  };
  const nextPage = () => {
    pdf.addPage();
    y = 22;
  };
  /** Starts a new page when the next part doesn't fit on this one. */
  const need = (height: number) => {
    if (y + height > BOTTOM) nextPage();
  };
  const heading = (title: string, keepWith: number) => {
    need(keepWith + 12);
    text(title, LEFT, y + 5, { size: 14, bold: true });
    y += 11;
  };

  // ── Top ──
  box(0, 0, PAGE.width, 64, "#033F29");
  if (header) pdf.addImage(header, "JPEG", 0, 0, PAGE.width, 64);
  else text("BudgetWise", LEFT, 18, { size: 16, bold: true, color: "#fff" });
  text("Spending report", LEFT, 39, { size: 11, color: "#CFE6DA" });
  text(doc.period, LEFT, 50, {
    size: doc.period.length > 24 ? 17 : 26,
    bold: true,
    color: "#FFFFFF",
  });
  const under = [
    doc.span,
    doc.filters.length > 0 && `only ${doc.filters.join(", ")}`,
  ].filter(Boolean);
  if (under.length > 0) {
    text(under.join(", "), LEFT, 57, {
      size: 10,
      color: "#CFE6DA",
      max: 110,
    });
  }

  // ── Main figures ──
  const kept = doc.incomeCents - doc.spentCents;
  const whole = doc.incomeCents > 0 && doc.filters.length === 0;
  const share = Math.round((Math.abs(kept) / (doc.incomeCents || 1)) * 100);
  const figures = [
    { label: "Spent", value: round(doc.spentCents), note: doc.change },
    {
      label: "Income",
      value: doc.incomeCents > 0 ? round(doc.incomeCents) : "None",
      note: doc.incomeCents > 0 ? `${doc.incomes.length} received` : "",
    },
    whole
      ? {
          label: kept < 0 ? "Short by" : "Kept",
          value: round(Math.abs(kept)),
          note: `${share}% of your income`,
          color: kept < 0 ? RED : GREEN,
        }
      : {
          label: "Expenses",
          value: String(doc.expenses.length),
          note: "",
        },
    {
      label: "A day, on average",
      value: round(Math.round(doc.perDayCents / 100) * 100),
      note: whole ? `${doc.expenses.length} expenses` : "",
    },
  ];
  y = 76;
  const col = WIDTH / figures.length;
  figures.forEach((f, i) => {
    const x = LEFT + i * col + (i > 0 ? 5 : 0);
    if (i > 0) {
      pdf.setDrawColor(LINE);
      pdf.setLineWidth(0.2);
      pdf.line(LEFT + i * col, y - 3, LEFT + i * col, y + 17);
    }
    text(f.label, x, y, { size: 9.5, color: SOFT });
    text(f.value, x, y + 7.5, {
      size: 17,
      bold: true,
      color: "color" in f ? f.color : INK,
      max: col - 7,
    });
    pdf.setFont("helvetica", "normal");
    pdf.setFontSize(8.5);
    const note: string[] = pdf.splitTextToSize(printable(f.note), col - 8);
    note.slice(0, 2).forEach((line, n) => {
      text(line, x, y + 12.5 + n * 3.8, { size: 8.5, color: SOFT });
    });
  });
  y += 28;

  // ── Over time ──
  if (doc.spentCents > 0 && doc.columns.length > 1) {
    heading(doc.byMonth ? "Spending by month" : "Spending by day", 60);
    const height = 46;
    const x0 = LEFT + 18;
    const top = axisTop(Math.max(...doc.columns.map((c) => c.totalCents)));
    for (const part of [0, 0.5, 1]) {
      const at = y + height * (1 - part);
      pdf.setDrawColor(part === 0 ? "#9DB0A6" : LINE);
      pdf.setLineWidth(0.2);
      pdf.line(x0, at, RIGHT, at);
      text(round(top * part), x0 - 3, at + 1, {
        size: 8,
        color: SOFT,
        align: "right",
      });
    }
    const slot = (RIGHT - x0) / doc.columns.length;
    const bar = Math.min(slot * 0.72, 14);
    const every = Math.ceil(doc.columns.length / 16);
    doc.columns.forEach((c, i) => {
      const x = x0 + slot * i + (slot - bar) / 2;
      let base = y + height;
      for (const p of c.parts) {
        const h = (p.cents / top) * height;
        base -= h;
        box(x, base, bar, h, p.color);
      }
      if (i % every === 0) {
        text(
          doc.byMonth ? shortMonth(c.key) : String(Number(c.key.slice(8))),
          x + bar / 2,
          y + height + 5,
          { size: 8, color: SOFT, align: "center" },
        );
      }
    });
    y += height + 15;
  }

  // ── Budgets ──
  if (doc.budgets.length > 0) {
    heading("Where it went", 24);
    const limits = doc.budgets.some((b) => b.limitCents != null);
    const end = limits ? [RIGHT - 62, RIGHT - 34, RIGHT] : [RIGHT - 20, RIGHT];
    const columnHeads = () => {
      const style = { size: 8.5, color: SOFT, align: "right" } as const;
      text("Budget", LEFT, y, { size: 8.5, color: SOFT });
      text("Spent", end[0], y, style);
      text(limits ? "Limit" : "Share", end[1], y, style);
      if (limits) text("Left", end[2], y, style);
      y += 2.5;
      rule(y);
    };
    columnHeads();
    const max = Math.max(
      ...doc.budgets.map((b) => Math.max(b.cents, b.limitCents ?? 0)),
      1,
    );
    const barX = LEFT + 46;
    const barW = end[0] - 27 - barX;
    for (const b of doc.budgets) {
      if (y + 9 > BOTTOM) {
        nextPage();
        columnHeads();
      }
      const at = y + 5.8;
      box(LEFT, at - 2.9, 3, 3, b.color, 1.5);
      text(b.name, LEFT + 5.5, at, { max: 38 });
      box(barX, at - 3, barW, 3.4, "#E9F0EC", 1.7);
      box(
        barX,
        at - 3,
        Math.max((b.cents / max) * barW, b.cents > 0 ? 1.5 : 0),
        3.4,
        b.color,
        1.7,
      );
      if (b.limitCents != null) {
        box(
          barX + (b.limitCents / max) * barW - 0.6,
          at - 4,
          0.9,
          5.4,
          INK,
          0.4,
        );
      }
      text(money(b.cents), end[0], at, { align: "right", bold: true });
      if (limits) {
        const left = (b.limitCents ?? 0) - b.cents;
        text(b.limitCents == null ? "-" : round(b.limitCents), end[1], at, {
          align: "right",
          color: SOFT,
        });
        text(
          b.limitCents == null
            ? "-"
            : left < 0
              ? `${money(-left)} over`
              : money(left),
          end[2],
          at,
          {
            align: "right",
            color: left < 0 && b.limitCents != null ? RED : INK,
          },
        );
      } else {
        text(
          `${Math.round((b.cents / (doc.spentCents || 1)) * 100)}%`,
          end[1],
          at,
          { align: "right", color: SOFT },
        );
      }
      y += 9;
      rule(y);
    }
    if (limits) {
      text("The dark mark on each bar is the limit.", LEFT, y + 5, {
        size: 8.5,
        color: SOFT,
      });
      y += 5;
    }
    y += 11;
  }

  /** A table that carries its column names over to every page it reaches. */
  const table = (
    title: string,
    cols: { name: string; x: number; align?: "right"; max?: number }[],
    rows: { cells: string[]; dot?: string }[],
    total?: string,
  ) => {
    heading(title, 24);
    const names = () => {
      box(LEFT, y, WIDTH, 7.5, GREEN, 1.5);
      for (const c of cols)
        text(c.name, c.x, y + 5, {
          size: 9,
          bold: true,
          color: "#FFFFFF",
          align: c.align,
        });
      y += 7.5;
    };
    names();
    rows.forEach((row, i) => {
      if (y + 7 > BOTTOM) {
        nextPage();
        names();
      }
      if (i % 2 === 1) box(LEFT, y, WIDTH, 7, TINT);
      row.cells.forEach((cell, n) => {
        const c = cols[n];
        const dot = row.dot && n === 2;
        if (dot) box(c.x, y + 2.3, 2.4, 2.4, row.dot as string, 1.2);
        text(cell, c.x + (dot ? 4.5 : 0), y + 4.8, {
          size: 9.5,
          align: c.align,
          max: c.max,
        });
      });
      y += 7;
    });
    if (total) {
      need(9);
      rule(y, INK, 0.4);
      text("Total", LEFT + 3, y + 5.8, { bold: true });
      text(total, RIGHT - 3, y + 5.8, { bold: true, align: "right" });
      y += 9;
    }
    y += 9;
  };

  if (doc.months) {
    const { keys, rows } = doc.months;
    const first = LEFT + 36;
    const step = (RIGHT - 3 - first) / keys.length;
    const plain = (cents: number) =>
      cents === 0 ? "-" : round(Math.round(cents / 100) * 100).slice(2);
    heading("Month by month, in N$", 24);
    box(LEFT, y, WIDTH, 7.5, GREEN, 1.5);
    keys.forEach((k, i) => {
      text(shortMonth(k), first + step * (i + 1), y + 5, {
        size: 8.5,
        bold: true,
        color: "#FFFFFF",
        align: "right",
      });
    });
    y += 7.5;
    const totals = keys.map((_, i) =>
      rows.reduce((sum, r) => sum + r.cents[i], 0),
    );
    const all = [...rows, { name: "Total", cents: totals }];
    all.forEach((r, i) => {
      need(7);
      const isTotal = i === rows.length;
      if (isTotal) rule(y, INK, 0.4);
      else if (i % 2 === 1) box(LEFT, y, WIDTH, 7, TINT);
      text(r.name, LEFT + 3, y + 4.8, { size: 9, bold: isTotal, max: 30 });
      r.cents.forEach((c, n) => {
        text(plain(c), first + step * (n + 1), y + 4.8, {
          size: keys.length > 9 ? 7 : 9,
          bold: isTotal,
          align: "right",
        });
      });
      y += 7;
    });
    y += 9;
  }

  const amount = { name: "Amount", x: RIGHT - 3, align: "right" as const };
  if (doc.places.length > 0) {
    table(
      "Top places",
      [
        { name: "Place", x: LEFT + 3, max: 95 },
        { name: "Times", x: LEFT + 125, align: "right" },
        amount,
      ],
      doc.places.map((p) => ({
        cells: [p.name, String(p.count), money(p.cents)],
      })),
    );
  }
  if (doc.incomes.length > 0 && doc.filters.length === 0) {
    table(
      "Money in",
      [
        { name: "Date", x: LEFT + 3 },
        { name: "From", x: LEFT + 26, max: 105 },
        amount,
      ],
      doc.incomes.map((i) => ({
        cells: [shortDay(i.date), i.source, money(i.cents)],
      })),
      money(doc.incomeCents),
    );
  }
  if (doc.expenses.length > 0) {
    table(
      "Every expense",
      [
        { name: "Date", x: LEFT + 3 },
        { name: "What", x: LEFT + 26, max: 72 },
        { name: "Budget", x: LEFT + 102, max: 38 },
        amount,
      ],
      doc.expenses.map((e) => ({
        cells: [shortDay(e.date), e.what, e.budget, money(e.cents)],
        dot: e.color,
      })),
      money(doc.spentCents),
    );
  }

  // ── Foot of every page ──
  const pages = pdf.getNumberOfPages();
  for (let i = 1; i <= pages; i++) {
    pdf.setPage(i);
    if (i > 1) {
      text("BudgetWise", LEFT, 12, { size: 9, bold: true, color: GREEN });
      text(`Spending report, ${doc.period}`, RIGHT, 12, {
        size: 9,
        color: SOFT,
        align: "right",
      });
    }
    rule(PAGE.height - 14);
    text(`Made on ${doc.madeOn}`, LEFT, PAGE.height - 9, {
      size: 8.5,
      color: SOFT,
    });
    text(`Page ${i} of ${pages}`, RIGHT, PAGE.height - 9, {
      size: 8.5,
      color: SOFT,
      align: "right",
    });
  }
  return pdf.output("blob");
}
