import type {
  Budget,
  CategoryRule,
  Expense,
  Income,
  SavingsDeposit,
} from "../types";
import { UNPLANNED_CATEGORY } from "../types";
import { suggestCategory } from "./autoCategorize";
import type { StatementLine, TransactionKind } from "./bankStatement";
import { artFor } from "./categoryStyle";
import { countsFrom, isSalary, monthKey } from "./payMonth";
import { type SavingsPlan, looksLikeSavings } from "./savingsPlan";

const KIND_CATEGORY: Partial<Record<TransactionKind, string>> = {
  cash: "Cash",
  person: "Sent to people",
  fee: "Bank fees",
  airtime: "Utilities",
};

export interface SortedLine extends StatementLine {
  id: number;
  category: string;
  /** False leaves it out of the import. */
  include: boolean;
  /** An estimate of this salary that's already saved and will be corrected. */
  corrects?: SavedIncome;
  /** Already in the app, from an SMS, a bill or an earlier import. */
  duplicate: boolean;
}

/** What to remember a line by: the number for a person, the shop otherwise. */
export function ruleKeyword(line: Pick<StatementLine, "label">): string | null {
  const phone = line.label.match(/\d{3} \d{3} \d{4}$/)?.[0];
  if (phone) return phone;
  const words = line.label
    .toLowerCase()
    .replace(/^(cashback at|payment to) /, "")
    .split(" ")
    .filter((w) => /[a-z]/.test(w));
  if (words.length === 0) return null;
  // A short first word ("Mr", "The") matches too much on its own.
  return words[0].length >= 5 ? words[0] : words.slice(0, 2).join(" ");
}

export function categoryFor(
  line: Pick<StatementLine, "label" | "kind">,
  rules: CategoryRule[],
): string {
  const suggestion = suggestCategory(line.label, rules);
  if (suggestion?.source === "learned") return suggestion.category;
  return KIND_CATEGORY[line.kind] ?? suggestion?.category ?? UNPLANNED_CATEGORY;
}

const DAY = 86_400_000;
const daysApart = (a: string, b: string) =>
  Math.abs(Date.parse(a) - Date.parse(b)) / DAY;

/**
 * Pairs each line with at most one entry already saved for the same amount
 * within three days, so two equal purchases still count as two. A recurring
 * item is added on its due day, whenever it's really paid, so that one can
 * match anywhere in the month.
 */
function findDuplicates(
  lines: StatementLine[],
  saved: {
    date: string;
    amountCents: bigint;
    recurring: boolean;
    name?: string;
  }[],
): Set<StatementLine> {
  const free = new Set(saved);
  const first = lines.reduce(
    (min, l) => (l.posted < min ? l.posted : min),
    "9999",
  );
  // From before the first line, the same amount is only the same payment
  // when it went to the same place. Otherwise N$200 drawn on the last day of
  // one statement would hide another N$200 on the first day of the next.
  const mayMatch = (entry: (typeof saved)[number], line: StatementLine) =>
    entry.recurring ||
    entry.date >= first ||
    !entry.name ||
    ruleKeyword({ label: entry.name }) === ruleKeyword(line);
  const found = new Set<StatementLine>();
  // Exact days first, so a near match can't take another line's partner.
  for (const reach of [0, 3, "month"] as const) {
    for (const line of lines) {
      if (found.has(line)) continue;
      for (const entry of free) {
        if (
          entry.amountCents === line.amountCents &&
          mayMatch(entry, line) &&
          (reach === "month"
            ? entry.recurring && monthKey(entry.date) === monthKey(line.date)
            : Math.min(
                daysApart(entry.date, line.date),
                daysApart(entry.date, line.posted),
              ) <= reach)
        ) {
          free.delete(entry);
          found.add(line);
          break;
        }
      }
    }
  }
  return found;
}

export type SavedIncome = Pick<
  Income,
  "id" | "source" | "date" | "amountCents" | "recurringIncomeId" | "notes"
>;

/** A salary typed in as a round number, before the real one was known. */
function findEstimate(
  line: StatementLine,
  incomes: SavedIncome[],
): SavedIncome | undefined {
  if (line.direction !== "in" || !isSalary(line.label)) return undefined;
  const month = monthKey(countsFrom({ ...line, source: line.label }));
  const paid = Number(line.amountCents);
  return incomes.find(
    (i) =>
      (isSalary(i.source) || i.recurringIncomeId != null) &&
      monthKey(countsFrom(i)) === month &&
      Math.abs(Number(i.amountCents) - paid) <= paid * 0.15,
  );
}

export function sortStatement(
  lines: StatementLine[],
  rules: CategoryRule[],
  expenses: Pick<
    Expense,
    "date" | "amountCents" | "recurringTemplateId" | "notes"
  >[],
  incomes: SavedIncome[],
  savings?: {
    plan: Pick<SavingsPlan, "startDate">;
    deposits: Pick<SavingsDeposit, "date" | "amountCents">[];
  } | null,
): SortedLine[] {
  // With a plan, transfers are checked against the savings and not spending.
  const isTransfer = (l: StatementLine) => l.kind === "transfer";
  const others = savings ? lines.filter((l) => !isTransfer(l)) : lines;
  const moved = (direction: "in" | "out") =>
    findDuplicates(
      lines.filter((l) => isTransfer(l) && l.direction === direction),
      (savings?.deposits ?? [])
        .filter((d) => d.amountCents > 0n === (direction === "out"))
        .map((d) => ({
          date: d.date,
          amountCents: d.amountCents < 0n ? -d.amountCents : d.amountCents,
          recurring: false,
        })),
    );
  const duplicates = new Set([
    ...findDuplicates(
      others.filter((l) => l.direction === "out"),
      expenses.map((e) => ({
        ...e,
        name: e.notes,
        recurring: e.recurringTemplateId != null,
      })),
    ),
    ...findDuplicates(
      others.filter((l) => l.direction === "in"),
      incomes.map((i) => ({
        ...i,
        name: i.source,
        recurring: i.recurringIncomeId != null,
      })),
    ),
    ...(savings ? [...moved("out"), ...moved("in")] : []),
  ]);
  return lines.map((line, id) => {
    const duplicate = duplicates.has(line);
    return {
      ...line,
      id,
      category: categoryFor(line, rules),
      corrects: duplicate ? undefined : findEstimate(line, incomes),
      duplicate,
      include:
        !duplicate &&
        (!isTransfer(line) ||
          (!!savings &&
            looksLikeSavings(line.label) &&
            line.date.slice(0, 7) >= savings.plan.startDate.slice(0, 7))),
    };
  });
}

/** The month's budget for a line, or null when one has to be created. */
export function budgetFor<T extends Pick<Budget, "name" | "category">>(
  line: Pick<SortedLine, "category" | "label" | "kind">,
  budgets: T[],
): T | null {
  const same = budgets.filter((b) => b.category === line.category);
  // Airtime belongs in "Phone and data" rather than "Water", both Utilities.
  const art = artFor(line.label, line.category);
  return (
    same.find((b) => artFor(b.name, b.category) === art) ?? same[0] ?? null
  );
}
