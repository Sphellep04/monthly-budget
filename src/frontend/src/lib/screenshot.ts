import { type Statement, type StatementLine, describe } from "./bankStatement";
import { toLocalISODate } from "./localDate";
import type { Reader, TextLine } from "./readImage";

/**
 * Reads the list of transactions in a screenshot of the FNB app: a name, the
 * date under it and the amount on the right, with a minus for money out.
 */

const MONTHS = "jan feb mar apr may jun jul aug sep oct nov dec".split(" ");
// "31 Oct 2026" is often read as "310ct 2026".
const DATE =
  /(\d{1,2})\s*(jan|feb|mar|apr|may|jun|jul|aug|sep|[o0]ct|nov|dec)[a-z]*\.?\s*(\d{4})/i;
const AMOUNT = /N\s?[$S]\s?(-)?\s?(\d[\d ,]*)[.,](\d{2})(?!\d)/i;

function readDate(text: string): string | null {
  const match = text.match(DATE);
  if (!match) return null;
  const month = MONTHS.indexOf(match[2].toLowerCase().replace("0", "o")) + 1;
  const date = `${match[3]}-${String(month).padStart(2, "0")}-${match[1].padStart(2, "0")}`;
  return Number(match[1]) >= 1 && Number(match[1]) <= 31 ? date : null;
}

/** Account numbers are left out; a phone number has its own place. */
const tidy = (name: string) =>
  name
    .replace(/N\s?\$.*$/, "")
    .replace(/\b(?!264\d{9}\b)\d{6,}\b[. ]*/g, "")
    .replace(/[.\u2026\s]+$/, "")
    .trim();

/** Pairs each date with the name above it and the amount beside them. */
export function linesFromColumns(
  left: TextLine[],
  right: TextLine[],
  today = toLocalISODate(),
): StatementLine[] {
  const amounts = right.flatMap((line) => {
    const match = line.text.match(AMOUNT);
    return match
      ? [
          {
            middle: (line.top + line.bottom) / 2,
            out: !!match[1],
            cents: BigInt(match[2].replace(/\D/g, "") + match[3]),
          },
        ]
      : [];
  });
  const sorted = [...left].sort((a, b) => a.top - b.top);
  const lines: StatementLine[] = [];
  for (const [i, line] of sorted.entries()) {
    const date = readDate(line.text);
    const above = sorted[i - 1];
    if (!date || date > today || !above || readDate(above.text)) continue;
    const height = line.bottom - line.top;
    if (line.top - above.bottom > height * 2) continue;
    const amount = amounts.find(
      (a) => a.middle >= above.top && a.middle <= line.bottom,
    );
    if (!amount || amount.cents === 0n) continue;
    const direction = amount.out ? "out" : "in";
    lines.push({
      posted: date,
      date,
      ...describe(tidy(above.text), direction),
      direction,
      amountCents: amount.cents,
      balanceCents: null,
      chargeCents: 0n,
    });
  }
  return lines;
}

const same = (a: StatementLine, b: StatementLine) =>
  a.date === b.date &&
  a.amountCents === b.amountCents &&
  a.direction === b.direction &&
  a.label === b.label;

/**
 * Joins screenshots of one long list. Where the end of one is repeated at the
 * start of the next, those are the same transactions seen twice.
 */
export function joinScreens(screens: StatementLine[][]): StatementLine[] {
  const overlap = (a: StatementLine[], b: StatementLine[]) => {
    for (let n = Math.min(a.length, b.length); n > 0; n--) {
      if (b.slice(0, n).every((l, i) => same(l, a[a.length - n + i]))) return n;
    }
    return 0;
  };
  let all: StatementLine[] = [];
  for (const next of screens) {
    const after = overlap(all, next);
    const before = overlap(next, all);
    all =
      before > after
        ? [...next, ...all.slice(before)]
        : [...all, ...next.slice(after)];
  }
  return all;
}

export function screenshotStatement(lines: StatementLine[]): Statement {
  const dates = lines.map((l) => l.date).sort();
  return {
    start: dates[0],
    end: dates[dates.length - 1],
    openingCents: null,
    closingCents: null,
    addsUp: false,
    fromPicture: true,
    lines: [...lines].sort((a, b) => a.date.localeCompare(b.date)),
  };
}

/** The transactions in the pictures; empty when they don't show a list. */
export async function readScreenshots(
  reader: Reader,
  files: Blob[],
): Promise<StatementLine[]> {
  const screens: StatementLine[][] = [];
  for (const file of files) {
    // The name can run far to the right, so the two areas overlap.
    const left = await reader.read(file, { from: 0, to: 0.72, mode: "11" });
    const right = await reader.read(file, { from: 0.6, to: 1, mode: "11" });
    screens.push(linesFromColumns(left, right));
  }
  return joinScreens(screens);
}

// Quick add hands a list over to the statement page to be checked there.
let waiting: Statement | null = null;
export const handOver = (statement: Statement) => {
  waiting = statement;
};
export const handedOver = () => waiting;
/** Only once the page shows: React can throw away a first attempt at it. */
export const clearHandedOver = () => {
  waiting = null;
};
