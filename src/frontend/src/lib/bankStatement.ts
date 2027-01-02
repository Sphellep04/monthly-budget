/**
 * Reads an FNB Namibia PDF statement. The PDF is turned into positioned text
 * by readPdf.ts; everything here is pure so it can be tested without a file.
 */

/** A piece of text and where it sits on the page, in PDF points. */
export interface TextPiece {
  text: string;
  x: number;
  y: number;
  width: number;
}

export type TransactionKind =
  | "purchase"
  | "cash"
  | "airtime"
  | "person"
  | "fee"
  | "transfer"
  | "income";

export interface StatementLine {
  /** The day the bank posted it. */
  posted: string;
  /** The day it happened, kept inside the posted month so totals still match. */
  date: string;
  /** Short name, e.g. "Checkers Grove" or "Pay2Cell to 081 234 5678". */
  label: string;
  kind: TransactionKind;
  direction: "in" | "out";
  amountCents: bigint;
  /** Balance afterwards; negative means overdrawn. */
  balanceCents: bigint | null;
  /** What the bank will charge for this one with next month's service fees. */
  chargeCents: bigint;
}

export interface Statement {
  start: string;
  end: string;
  openingCents: bigint | null;
  closingCents: bigint | null;
  lines: StatementLine[];
  /** True when the opening balance plus every line gives the closing balance. */
  addsUp: boolean;
  /** True for a screenshot, where there's no balance to check against. */
  fromPicture?: boolean;
}

export class StatementError extends Error {}

const MONTHS = [
  "jan",
  "feb",
  "mar",
  "apr",
  "may",
  "jun",
  "jul",
  "aug",
  "sep",
  "oct",
  "nov",
  "dec",
];
const MONEY = /^([\d,]+\.\d{2})\s*(Cr|Dr)?$/i;
const DAY_MONTH = /^(\d{1,2})\s+([A-Za-z]{3})$/;
const PERIOD =
  /Statement Period\s*:\s*(\d{1,2}) ([A-Za-z]+) (\d{4}) to (\d{1,2}) ([A-Za-z]+) (\d{4})/i;

function iso(year: number, month: number, day: number): string {
  return `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function monthNumber(name: string): number {
  return MONTHS.indexOf(name.slice(0, 3).toLowerCase()) + 1;
}

/** Cents with FNB's sign: "Cr" is in your favour, anything else is not. */
function money(text: string): { cents: bigint; credit: boolean } | null {
  const match = text.trim().match(MONEY);
  if (!match) return null;
  return {
    cents: BigInt(match[1].replace(/[,.]/g, "")),
    credit: /^cr$/i.test(match[2] ?? ""),
  };
}

function signed(text: string): bigint | null {
  const value = money(text);
  return value && (value.credit ? value.cents : -value.cents);
}

function toRows(page: TextPiece[]): TextPiece[][] {
  const rows: TextPiece[][] = [];
  const pieces = page
    .filter((p) => p.text.trim())
    .sort((a, b) => b.y - a.y || a.x - b.x);
  for (const piece of pieces) {
    const row = rows[rows.length - 1];
    if (row && Math.abs(row[0].y - piece.y) < 3) row.push(piece);
    else rows.push([piece]);
  }
  for (const row of rows) row.sort((a, b) => a.x - b.x);
  return rows;
}

const right = (p: TextPiece) => p.x + p.width;

/** Statement dates have no year: take the one that falls in the period. */
function withYear(text: string, start: string, end: string): string | null {
  const match = text.trim().match(DAY_MONTH);
  if (!match) return null;
  const month = monthNumber(match[2]);
  if (!month) return null;
  const endYear = Number(end.slice(0, 4));
  const candidate = iso(endYear, month, Number(match[1]));
  return candidate > end && start.slice(0, 4) !== end.slice(0, 4)
    ? iso(endYear - 1, month, Number(match[1]))
    : candidate;
}

/** 264812345678 becomes 081 234 5678, the way people write it. */
function localPhone(digits: string): string {
  const n = `0${digits.slice(-9)}`;
  return `${n.slice(0, 3)} ${n.slice(3, 6)} ${n.slice(6)}`;
}

/** Drops the price, branch number and trailing digits FNB adds to shop names. */
function shopName(raw: string): string {
  return (
    raw
      .replace(/^\d+\.\d{2}\s+/, "")
      .replace(/\s+\d{3,}(?=\s|$)/g, "")
      .replace(/(?<=[a-z])\d{4,}$/i, "")
      .replace(/\s+/g, " ")
      .trim() || "Card purchase"
  );
}

export function describe(
  raw: string,
  direction: "in" | "out",
): { label: string; kind: TransactionKind } {
  const text = raw.replace(/\s+/g, " ").trim();
  const phone = text.match(/\b264\d{9}\b/)?.[0];

  // Money moving between your own accounts is neither spending nor income.
  if (
    /\btransfer (to|from)\b/i.test(text) ||
    (direction === "out" && /\bint(erest)? paid to\b/i.test(text))
  ) {
    return { kind: "transfer", label: text.replace(/^fnb (app|ob)\s+/i, "") };
  }

  if (direction === "in") {
    if (/salar|wages/i.test(text)) return { kind: "income", label: "Salary" };
    if (/\bint(erest)?\b.*\bpaid\b|interest/i.test(text)) {
      return { kind: "income", label: "Interest" };
    }
    const from =
      text.match(/^pay ?2 ?cell credit (.+)$/i)?.[1] ??
      text.match(/\bpayment from (.+)$/i)?.[1];
    return {
      kind: "income",
      label: from ? `From ${from}` : text || "Money in",
    };
  }

  // FNB draws the names of its own fees as pictures, so they arrive empty.
  if (
    !text ||
    /^#|\b(fees?|transaction duty|charges?|penalty interest|tax on interest)\b/i.test(
      text,
    )
  ) {
    return { kind: "fee", label: text.replace(/^#/, "") || "Bank fee" };
  }
  if (/^airtime/i.test(text)) {
    return {
      kind: "airtime",
      label: phone ? `Airtime ${localPhone(phone)}` : "Airtime",
    };
  }
  const cashback = text.match(/^card cashback (?:cashb )?(.+)$/i);
  if (cashback) {
    return { kind: "cash", label: `Cashback at ${shopName(cashback[1])}` };
  }
  if (/^(atm|cash withdrawal|ewallet cash)/i.test(text)) {
    return { kind: "cash", label: "ATM withdrawal" };
  }
  if (/^(pay ?2 ?cell|send money|ewallet)/i.test(text)) {
    const how = /^pay/i.test(text)
      ? "Pay2Cell"
      : /^send/i.test(text)
        ? "Send Money"
        : "eWallet";
    return {
      kind: "person",
      label: phone ? `${how} to ${localPhone(phone)}` : how,
    };
  }
  const paid = text.match(/\b(?:payment|pmt) to (.+)$/i);
  if (paid) return { kind: "person", label: `Payment to ${paid[1]}` };

  return {
    kind: "purchase",
    label: shopName(
      text.replace(/^(pos|card) purchase( with cashback)?\s*/i, ""),
    ),
  };
}

export function parseFnbStatement(pages: TextPiece[][]): Statement {
  const text = pages
    .flat()
    .map((p) => p.text)
    .join("\n");
  if (!text.trim()) {
    throw new StatementError(
      "This PDF has no text in it, so it's probably a scan or a photo. Download the statement from the FNB app instead.",
    );
  }
  const period = text.match(PERIOD);
  if (!period || !/fnb|first national bank/i.test(text)) {
    throw new StatementError(
      "This doesn't look like an FNB statement. For another bank, download the statement as CSV or OFX.",
    );
  }
  const start = iso(+period[3], monthNumber(period[2]), +period[1]);
  const end = iso(+period[6], monthNumber(period[5]), +period[4]);

  const lines: StatementLine[] = [];
  let openingCents: bigint | null = null;
  let closingCents: bigint | null = null;
  let columns: { amount: number; balance: number; charge: number } | null =
    null;

  for (const row of pages.flatMap(toRows)) {
    const find = (name: string) => row.find((p) => p.text.trim() === name);
    const amountHead = find("Amount");
    const balanceHead = find("Balance");
    if (amountHead && balanceHead) {
      columns = {
        amount: right(amountHead),
        balance: right(balanceHead),
        charge: right(balanceHead) + 50,
      };
      continue;
    }

    const labelAt = row.findIndex((p) =>
      /^(Opening|Closing) Balance$/i.test(p.text.trim()),
    );
    if (labelAt !== -1) {
      const value = row
        .slice(labelAt + 1)
        .map((p) => signed(p.text))
        .find((v) => v !== null);
      if (value != null) {
        if (/^opening/i.test(row[labelAt].text.trim())) openingCents ??= value;
        else closingCents ??= value;
      }
      continue;
    }

    if (!columns) continue;
    const posted = withYear(row[0].text, start, end);
    if (!posted) continue;

    const cells: Partial<Record<"amount" | "balance" | "charge", string>> = {};
    const words: string[] = [];
    for (const piece of row.slice(1)) {
      if (!money(piece.text)) {
        words.push(piece.text.trim());
        continue;
      }
      const edge = right(piece);
      const nearest = (["amount", "balance", "charge"] as const).reduce(
        (best, key) =>
          Math.abs((columns?.[key] ?? 0) - edge) <
          Math.abs((columns?.[best] ?? 0) - edge)
            ? key
            : best,
      );
      cells[nearest] = piece.text;
    }

    const amount = money(cells.amount ?? "");
    if (!amount || amount.cents === 0n) continue;
    const direction = amount.credit ? "in" : "out";
    // The second column holds the card number and the day it was used.
    const reference = words[1] ?? "";
    const usedOn = reference.match(/(\d{1,2} [A-Za-z]{3})$/)?.[1];
    const spent = usedOn ? withYear(usedOn, start, end) : null;

    lines.push({
      posted,
      date:
        spent && spent <= posted && spent.slice(0, 7) === posted.slice(0, 7)
          ? spent
          : posted,
      ...describe(words[0] ?? "", direction),
      direction,
      amountCents: amount.cents,
      balanceCents: cells.balance ? signed(cells.balance) : null,
      chargeCents: money(cells.charge ?? "")?.cents ?? 0n,
    });
  }

  if (lines.length === 0) {
    throw new StatementError(
      "No transactions were found in this statement. If it does have some, FNB may have changed its layout.",
    );
  }

  return {
    start,
    end,
    openingCents,
    closingCents,
    lines,
    addsUp:
      openingCents !== null &&
      closingCents !== null &&
      lines.reduce(
        (sum, l) =>
          sum + (l.direction === "in" ? l.amountCents : -l.amountCents),
        openingCents,
      ) === closingCents,
  };
}

export interface StatementFacts {
  /** The lowest the balance went, and when. */
  lowest: { cents: bigint; date: string } | null;
  /** Charges building up this month, by what caused them, largest first. */
  charges: { kind: TransactionKind; count: number; cents: bigint }[];
  chargesCents: bigint;
  /** True when no card purchase was charged for. */
  cardIsFree: boolean;
}

export function statementFacts({ lines }: Statement): StatementFacts {
  let lowest: StatementFacts["lowest"] = null;
  const byKind = new Map<TransactionKind, { count: number; cents: bigint }>();
  for (const line of lines) {
    if (
      line.balanceCents !== null &&
      (!lowest || line.balanceCents < lowest.cents)
    ) {
      lowest = { cents: line.balanceCents, date: line.posted };
    }
    if (line.chargeCents > 0n) {
      const found = byKind.get(line.kind) ?? { count: 0, cents: 0n };
      found.count++;
      found.cents += line.chargeCents;
      byKind.set(line.kind, found);
    }
  }
  const charges = Array.from(byKind, ([kind, v]) => ({ kind, ...v })).sort(
    (a, b) => Number(b.cents - a.cents),
  );
  const purchases = lines.filter((l) => l.kind === "purchase");
  return {
    lowest,
    charges,
    chargesCents: charges.reduce((sum, c) => sum + c.cents, 0n),
    cardIsFree:
      purchases.length > 0 && purchases.every((l) => l.chargeCents === 0n),
  };
}
