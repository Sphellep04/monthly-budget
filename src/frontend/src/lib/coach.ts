import { formatMoney } from "../types";
import type { ArtName } from "./categoryStyle";
import { artFor } from "./categoryStyle";
import { dayNumber, isInMonth, isSalary } from "./payMonth";

/**
 * Looks through a month and says where the money is leaking, in plain words.
 * Simple rules on your own figures: nothing is sent anywhere, and every
 * finding shows the numbers it came from.
 */

export interface CoachExpense {
  date: string;
  amountCents: bigint;
  notes?: string;
  /** The budget's name; months are joined by it. */
  budget: string;
  category: string;
}

export interface CoachInput {
  year: number;
  month: number;
  /** Today, as YYYY-MM-DD. Compares like with like in an unfinished month. */
  today: string;
  expenses: CoachExpense[];
  /** The months before, newest first. Empty months are ignored. */
  earlier: CoachExpense[][];
  incomes: { date: string; amountCents: bigint; source: string }[];
  budgets: { name: string; category: string; limitCents: bigint }[];
}

export interface Finding {
  id: string;
  tone: "fix" | "watch" | "good";
  title: string;
  detail: string;
  tip?: string;
  /** The tip on its own, for when it stands without the title. */
  headline?: string;
  /** Roughly what following the tip is worth each month. */
  saveCents?: number;
  art: ArtName;
}

export interface Review {
  incomeCents: number;
  spentCents: number;
  /** Most useful first: things to fix, then to watch, then what went well. */
  findings: Finding[];
  /** The tip worth the most money. */
  best: Finding | null;
}

/** Costs that can't simply be cut, so they never get a "spend less" tip. */
const ESSENTIAL = new Set([
  "Housing",
  "Groceries",
  "Utilities",
  "Transportation",
  "Health",
  "Education",
]);

const SMALL_CENTS = 10_000;
const PAYDAY_DAYS = 5;

const total = (list: { amountCents: bigint }[]) =>
  list.reduce((sum, e) => sum + Number(e.amountCents), 0);
const share = (part: number, whole: number) =>
  whole > 0 ? Math.round((part / whole) * 100) : 0;
/** Advice is a rough figure, so it's rounded to N$10. */
const roughly = (cents: number) => Math.round(cents / 1000) * 1000;
const rand = (cents: number) => formatMoney(Math.round(cents / 100) * 100);
const dayOf = (date: string) => Number(date.slice(8, 10));

function groupBy<T>(list: T[], key: (item: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const item of list) {
    const k = key(item);
    const group = groups.get(k);
    if (group) group.push(item);
    else groups.set(k, [item]);
  }
  return groups;
}

/** The first word or two of the note, so branches of one shop count together. */
function place(notes = ""): string {
  const words = notes
    .toLowerCase()
    .replace(/[^a-z0-9.&' -]/g, " ")
    .split(/\s+/)
    .filter(Boolean);
  return (words[0]?.length ?? 0) >= 5 ? words[0] : words.slice(0, 2).join(" ");
}

export function reviewMonth(input: CoachInput): Review {
  const { year, month, today, expenses, incomes, budgets } = input;
  const spent = total(expenses);
  const income = total(incomes);
  const empty = { incomeCents: income, spentCents: spent };
  if (expenses.length === 0) return { ...empty, findings: [], best: null };

  const isCurrent = isInMonth(today, year, month);
  const lastDay = isCurrent ? dayNumber(today) : 31;
  const earlier = input.earlier
    .filter((m) => m.length > 0)
    .map((m) => m.filter((e) => dayNumber(e.date) <= lastDay));

  const findings: Finding[] = [];
  const add = (f: Finding) => findings.push(f);

  // ── Money in against money out ──
  if (income > 0) {
    const kept = income - spent;
    const rate = share(kept, income);
    if (kept < 0) {
      add({
        id: "kept",
        tone: "fix",
        title: `You spent ${rand(-kept)} more than came in`,
        detail: `${rand(income)} came in and ${rand(spent)} went out.`,
        art: "wallet",
      });
    } else if (!isCurrent) {
      add({
        id: "kept",
        tone: rate >= 20 ? "good" : rate < 10 ? "fix" : "watch",
        title: `You kept ${rate}% of what came in`,
        detail: `${rand(income)} came in, ${rand(spent)} went out, and ${rand(kept)} was left.`,
        tip:
          rate < 20
            ? "Move your savings out on payday, before you spend. Even 10% is a good start."
            : undefined,
        art: "coins",
      });
    }
  }

  // ── The same pay twice ──
  const pays = incomes
    .filter((i) => Number(i.amountCents) >= 200_000)
    .sort((a, b) => Number(b.amountCents) - Number(a.amountCents));
  if (
    pays.length >= 2 &&
    pays.slice(0, 2).some((i) => isSalary(i.source)) &&
    Number(pays[1].amountCents) >= Number(pays[0].amountCents) * 0.85
  ) {
    add({
      id: "pay-twice",
      tone: "fix",
      title: "Your salary may be counted twice",
      detail: `There's ${rand(Number(pays[0].amountCents))} on the ${ordinal(dayOf(pays[0].date))} and ${rand(Number(pays[1].amountCents))} on the ${ordinal(dayOf(pays[1].date))}.`,
      tip: "If one is an estimate you typed in, delete it under Bills and income.",
      art: "coins",
    });
  }

  // ── The days after payday ──
  const pay = incomes.reduce<CoachInput["incomes"][number] | null>(
    (best, i) => (!best || i.amountCents > best.amountCents ? i : best),
    null,
  );
  const payCents = Number(pay?.amountCents ?? 0);
  if (pay && payCents >= income / 2) {
    const from = isInMonth(pay.date, year, month) ? dayNumber(pay.date) : 1;
    const until = from + PAYDAY_DAYS - 1;
    const after = expenses.filter(
      (e) =>
        dayNumber(e.date) >= from &&
        dayNumber(e.date) <= until &&
        e.category !== "Housing",
    );
    const rate = share(total(after), payCents);
    if (rate >= 25) {
      const biggest = [...after].sort(
        (a, b) => Number(b.amountCents) - Number(a.amountCents),
      )[0];
      add({
        id: "payday",
        tone: rate >= 40 ? "fix" : "watch",
        title: `${rate}% of your pay was gone within ${PAYDAY_DAYS} days`,
        detail: `${rand(payCents)} came in on the ${ordinal(dayOf(pay.date))}, and ${rand(total(after))} of it was spent in the days right after, not counting rent. The biggest was ${rand(Number(biggest.amountCents))}${biggest.notes ? ` (${biggest.notes})` : ""}.`,
        tip: "Wait a week before buying anything big after payday. If you still want it then, buy it.",
        art: "cal",
      });
    }
  }

  // ── Over budget ──
  const byBudget = groupBy(expenses, (e) => e.budget);
  const over = budgets
    .filter((b) => b.limitCents > 0n)
    .map((b) => ({
      ...b,
      by: total(byBudget.get(b.name) ?? []) - Number(b.limitCents),
    }))
    .filter((b) => b.by > 0)
    .sort((a, b) => b.by - a.by);
  if (over.length > 0) {
    add({
      id: "over-budget",
      tone: "fix",
      title:
        over.length === 1
          ? `${over[0].name} went over budget`
          : `${over.length} budgets went over`,
      detail: `${over
        .slice(0, 3)
        .map((b) => `${b.name} by ${rand(b.by)}`)
        .join(", ")}.`,
      art: artFor(over[0].name, over[0].category),
    });
  } else if (!isCurrent && budgets.some((b) => b.limitCents > 0n)) {
    add({
      id: "over-budget",
      tone: "good",
      title: "Every budget held",
      detail: "Nothing with a limit went over it this month.",
      art: "target",
    });
  }

  // ── Up on what's usual ──
  if (earlier.length > 0) {
    const rises = Array.from(byBudget, ([name, list]) => {
      const usual =
        earlier.reduce(
          (sum, m) => sum + total(m.filter((e) => e.budget === name)),
          0,
        ) / earlier.length;
      return { name, category: list[0].category, now: total(list), usual };
    })
      .filter((r) => r.usual > 0 && r.now - r.usual >= 15_000)
      .filter((r) => r.now >= r.usual * 1.25)
      .sort((a, b) => b.now - b.usual - (a.now - a.usual));
    for (const r of rises.slice(0, 2)) {
      add({
        id: `up-${r.name}`,
        tone: ESSENTIAL.has(r.category) ? "watch" : "fix",
        title: `${r.name} is ${share(r.now - r.usual, r.usual)}% above usual`,
        detail: `${rand(r.now)}${isCurrent ? " so far" : ""}, when ${rand(r.usual)} is normal${isCurrent ? " by this day" : ""}.`,
        headline: `Getting ${r.name} back to normal is worth about ${rand(roughly(r.now - r.usual))}`,
        tip: `Going back to normal is worth about ${rand(roughly(r.now - r.usual))}.`,
        saveCents: roughly(r.now - r.usual),
        art: artFor(r.name, r.category),
      });
    }
  }

  // ── Eating out against groceries ──
  const inCategory = (c: string) => expenses.filter((e) => e.category === c);
  const dining = inCategory("Dining Out");
  const groceries = total(inCategory("Groceries"));
  if (dining.length >= 2 && total(dining) >= groceries * 0.6) {
    const save = roughly(total(dining) / 3);
    add({
      id: "dining",
      tone: total(dining) > groceries ? "fix" : "watch",
      title:
        total(dining) > groceries
          ? "You spent more eating out than on groceries"
          : "Eating out is close to your grocery bill",
      detail: `${rand(total(dining))} over ${dining.length} meals out, about ${rand(total(dining) / dining.length)} each. Groceries were ${rand(groceries)}.`,
      headline: `Eating out a third less saves about ${rand(save)} a month`,
      tip: `Cutting it by a third saves about ${rand(save)} a month.`,
      saveCents: save,
      art: "dish",
    });
  }

  // ── Cash ──
  const cash = inCategory("Cash");
  if (cash.length >= 3 || share(total(cash), spent) >= 10) {
    add({
      id: "cash",
      tone: "watch",
      title: `${rand(total(cash))} went out as cash`,
      detail: `${cash.length} withdrawal${cash.length !== 1 ? "s" : ""}, ${share(total(cash), spent)}% of your spending. The app can't see what it was spent on.`,
      tip: "Pay by card where you can, or draw once a week, so you know where it goes.",
      art: "coins",
    });
  }

  // ── Sending money ──
  const people = inCategory("Sent to people");
  if (share(total(people), spent) >= 15) {
    const [who, theirs] = Array.from(
      groupBy(people, (e) => e.notes ?? ""),
    ).sort((a, b) => total(b[1]) - total(a[1]))[0];
    add({
      id: "people",
      tone: share(total(people), spent) >= 30 ? "fix" : "watch",
      title: `${share(total(people), spent)}% of your spending was sent to people`,
      detail: `${rand(total(people))} in ${people.length} payment${people.length !== 1 ? "s" : ""}.${who ? ` The most was ${rand(total(theirs))}: ${who}.` : ""}`,
      tip: "If some of this is rent or shopping, move it to that category. Give the rest a monthly limit, so helping others is planned too.",
      art: "wallet",
    });
  }

  // ── Bank fees ──
  const fees = total(inCategory("Bank fees"));
  if (fees >= 5_000) {
    add({
      id: "fees",
      tone: fees >= 20_000 ? "fix" : "watch",
      title: `The bank took ${rand(fees)} in fees`,
      detail: `At this rate that's ${rand(fees * 12)} a year.`,
      tip: "Sending money and drawing cash often come with a charge each time. Fewer, bigger ones cost less.",
      art: "receipt",
    });
  }

  // ── Small purchases ──
  const small = expenses.filter(
    (e) =>
      Number(e.amountCents) < SMALL_CENTS &&
      e.category !== "Bank fees" &&
      e.category !== "Housing",
  );
  if (small.length >= 8 && share(total(small), spent) >= 5) {
    const save = roughly(total(small) / 3);
    add({
      id: "small",
      tone: "watch",
      title: `${small.length} small purchases added up to ${rand(total(small))}`,
      detail: "Each was under N$100, so they're easy to miss.",
      headline: `Skipping one small purchase in three saves about ${rand(save)} a month`,
      tip: `Skipping one in three saves about ${rand(save)} a month.`,
      saveCents: save,
      art: "bag",
    });
  }

  // ── One shop, many visits ──
  const visits = Array.from(
    groupBy(
      expenses.filter(
        (e) =>
          e.notes &&
          !["Cash", "Bank fees", "Sent to people", "Housing"].includes(
            e.category,
          ),
      ),
      (e) => place(e.notes),
    ).values(),
  )
    .filter((list) => list.length >= 5)
    .sort((a, b) => total(b) - total(a))[0];
  if (visits) {
    add({
      id: "visits",
      tone: "watch",
      title: `${visits.length} trips to ${visits[0].notes}`,
      detail: `${rand(total(visits))} in total, about ${rand(total(visits) / visits.length)} each time.`,
      tip: "One planned shop a week usually costs less than many quick stops.",
      art: artFor(visits[0].budget, visits[0].category),
    });
  }

  // ── The same amount every month ──
  if (input.earlier.filter((m) => m.length > 0).length >= 2) {
    const repeats = expenses.filter(
      (e) =>
        e.notes &&
        !ESSENTIAL.has(e.category) &&
        !["Cash", "Bank fees", "Sent to people"].includes(e.category) &&
        input.earlier
          .slice(0, 2)
          .every((m) =>
            m.some(
              (p) =>
                place(p.notes) === place(e.notes) &&
                p.amountCents === e.amountCents,
            ),
          ),
    );
    if (repeats.length > 0) {
      add({
        id: "subscriptions",
        tone: "watch",
        title: `${rand(total(repeats))} a month on repeat payments`,
        detail: `${Array.from(new Set(repeats.map((e) => e.notes))).join(", ")}. That's ${rand(total(repeats) * 12)} a year.`,
        tip: "Cancel any you haven't used this month.",
        art: "phone",
      });
    }
  }

  // ── One big thing ──
  const big = expenses
    .filter((e) => !ESSENTIAL.has(e.category) && e.category !== "Cash")
    .sort((a, b) => Number(b.amountCents) - Number(a.amountCents))[0];
  if (big && share(Number(big.amountCents), spent) >= 12) {
    add({
      id: "big",
      tone: "watch",
      title: `One payment was ${share(Number(big.amountCents), spent)}% of the month`,
      detail: `${rand(Number(big.amountCents))}${big.notes ? `: ${big.notes}` : ""} on the ${ordinal(dayOf(big.date))}.`,
      tip: "For the next big one, start a savings goal and spread it over a few months.",
      art: "target",
    });
  }

  // ── Not sorted yet ──
  const unsorted = inCategory("Unplanned");
  if (share(total(unsorted), spent) >= 10) {
    add({
      id: "unsorted",
      tone: "watch",
      title: `${rand(total(unsorted))} has no category yet`,
      detail: `${unsorted.length} expense${unsorted.length !== 1 ? "s" : ""}. Sort them and this review gets more accurate.`,
      art: "box3",
    });
  }

  const order = { fix: 0, watch: 1, good: 2 };
  findings.sort((a, b) => order[a.tone] - order[b.tone]);
  const best =
    findings
      .filter((f) => f.saveCents)
      .sort((a, b) => (b.saveCents ?? 0) - (a.saveCents ?? 0))[0] ?? null;
  return { ...empty, findings, best };
}

export function ordinal(n: number): string {
  const suffix =
    n % 100 >= 11 && n % 100 <= 13
      ? "th"
      : (["th", "st", "nd", "rd"][n % 10] ?? "th");
  return `${n}${suffix}`;
}

export interface SuggestedLimit {
  name: string;
  category: string;
  averageCents: number;
  limitCents: number;
}

/**
 * Limits for a coming month, from finished months. Essentials get their
 * average, rounded up; the rest gets 15% less. When that still leaves less
 * than the share to save, the rest is trimmed further, but never below half.
 */
export function suggestLimits(
  months: CoachExpense[][],
  incomeCents: number,
  saveShare = 0.1,
): SuggestedLimit[] {
  const used = months.filter((m) => m.length > 0);
  if (used.length === 0) return [];
  const groups = groupBy(
    used.flat().filter((e) => e.category !== "Unplanned"),
    (e) => e.budget,
  );
  const lines = Array.from(groups, ([name, list]) => ({
    name,
    category: list[0].category,
    averageCents: Math.round(total(list) / used.length),
  }));
  const fixed = (c: string) => ESSENTIAL.has(c) || c === "Bank fees";
  const upTo50 = (cents: number) =>
    Math.max(5_000, Math.ceil(cents / 5_000) * 5_000);

  const essentials = lines
    .filter((l) => fixed(l.category))
    .reduce((sum, l) => sum + upTo50(l.averageCents), 0);
  const rest = lines
    .filter((l) => !fixed(l.category))
    .reduce((sum, l) => sum + l.averageCents, 0);
  const room = incomeCents * (1 - saveShare) - essentials;
  const factor =
    incomeCents > 0 && rest > 0
      ? Math.max(0.5, Math.min(0.85, room / rest))
      : 0.85;

  return lines
    .map((l) => ({
      ...l,
      limitCents: fixed(l.category)
        ? upTo50(l.averageCents)
        : Math.max(
            5_000,
            Math.floor((l.averageCents * factor) / 5_000) * 5_000,
          ),
    }))
    .sort((a, b) => b.limitCents - a.limitCents);
}
