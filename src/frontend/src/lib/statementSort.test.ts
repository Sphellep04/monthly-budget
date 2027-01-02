import { describe, expect, it } from "vitest";
import type { StatementLine } from "./bankStatement";
import {
  budgetFor,
  categoryFor,
  ruleKeyword,
  sortStatement,
} from "./statementSort";

const line = (over: Partial<StatementLine> = {}): StatementLine => ({
  posted: "2026-03-05",
  date: "2026-03-04",
  label: "Checkers Grove",
  kind: "purchase",
  direction: "out",
  amountCents: 10000n,
  balanceCents: null,
  chargeCents: 0n,
  ...over,
});

describe("sorting a statement", () => {
  it("uses the shop, then the kind of payment, then Unplanned", () => {
    expect(categoryFor(line(), [])).toBe("Groceries");
    expect(
      categoryFor(line({ kind: "cash", label: "Cashback at Spar" }), []),
    ).toBe("Cash");
    expect(categoryFor(line({ label: "Zzz" }), [])).toBe("Unplanned");
  });

  it("follows what was learned about a person's number", () => {
    const rent = line({ kind: "person", label: "Pay2Cell to 081 123 4567" });
    const keyword = ruleKeyword(rent) as string;
    expect(keyword).toBe("081 123 4567");
    const rules = [{ id: 1n, keyword, category: "Housing" }];
    expect(categoryFor(rent, rules)).toBe("Housing");
    expect(
      categoryFor({ ...rent, label: "Pay2Cell to 081 999 9999" }, rules),
    ).toBe("Sent to people");
  });

  it("remembers a shop by enough of its name", () => {
    expect(ruleKeyword({ label: "Checkers Grove" })).toBe("checkers");
    expect(ruleKeyword({ label: "Mr Price Home" })).toBe("mr price");
  });

  it("leaves out what's already saved, one for one", () => {
    const sorted = sortStatement(
      [line(), line(), line({ amountCents: 5000n })],
      [],
      [{ date: "2026-03-02", amountCents: 10000n }],
      [],
    );
    expect(sorted.map((l) => l.duplicate)).toEqual([true, false, false]);
    expect(sorted.map((l) => l.include)).toEqual([false, true, true]);
  });

  it("knows a recurring bill paid later in the month", () => {
    const paid = line({ date: "2026-03-25", posted: "2026-03-25" });
    const bill = { date: "2026-03-01", amountCents: 10000n };
    const isDuplicate = (saved: Parameters<typeof sortStatement>[2][number]) =>
      sortStatement([paid], [], [saved], [])[0].duplicate;
    expect(isDuplicate({ ...bill, recurringTemplateId: 1n })).toBe(true);
    expect(isDuplicate(bill)).toBe(false);
    expect(
      isDuplicate({ ...bill, date: "2026-02-25", recurringTemplateId: 1n }),
    ).toBe(false);
  });

  it("doesn't match money in with money out, and skips own transfers", () => {
    const [income, own] = sortStatement(
      [
        line({ direction: "in", kind: "income" }),
        line({ kind: "transfer", amountCents: 1n }),
      ],
      [],
      [{ date: "2026-03-04", amountCents: 10000n }],
      [],
    );
    expect(income.include).toBe(true);
    expect(own.include).toBe(false);
  });

  it("puts airtime in the phone budget, not the water one", () => {
    const budgets = [
      { name: "Water", category: "Utilities" },
      { name: "Phone and data", category: "Utilities" },
    ];
    const airtime = {
      category: "Utilities",
      label: "Airtime 081 123 4567",
      kind: "airtime" as const,
    };
    expect(budgetFor(airtime, budgets)?.name).toBe("Phone and data");
    expect(budgetFor({ ...airtime, category: "Cash" }, budgets)).toBeNull();
  });
});

describe("transfers with a savings plan", () => {
  const sorted = (
    label: string,
    date: string,
    deposits: { date: string; amountCents: bigint }[] = [],
  ) =>
    sortStatement(
      [line({ kind: "transfer", label, date, posted: date })],
      [],
      [],
      [],
      { plan: { startDate: "2026-03-26" }, deposits },
    )[0];

  it("ticks a move to savings from the plan's first month", () => {
    expect(sorted("Transfer To Savings", "2026-03-26").include).toBe(true);
    expect(sorted("Transfer To Savings", "2026-02-26").include).toBe(false);
    expect(sorted("Transfer To Cheque", "2026-03-26").include).toBe(false);
  });

  it("doesn't count one that was already added by hand", () => {
    const byHand = [{ date: "2026-03-27", amountCents: 10000n }];
    expect(sorted("Transfer To Savings", "2026-03-26", byHand)).toMatchObject({
      duplicate: true,
      include: false,
    });
    const takenOut = [{ date: "2026-03-27", amountCents: -10000n }];
    expect(
      sorted("Transfer To Savings", "2026-03-26", takenOut).duplicate,
    ).toBe(false);
  });
});

describe("across two statements", () => {
  const first = { date: "2026-02-27", amountCents: 20000n };
  const next = line({
    label: "Cashback at Demo",
    date: "2026-03-01",
    posted: "2026-03-01",
    amountCents: 20000n,
  });
  const isDuplicate = (notes?: string) =>
    sortStatement([next], [], [{ ...first, notes }], [])[0].duplicate;

  it("keeps the same amount at another place", () => {
    expect(isDuplicate("Payment to Somebody")).toBe(false);
    expect(isDuplicate("Cashback at Demo")).toBe(true);
    expect(isDuplicate()).toBe(true);
  });

  it("corrects a salary that was typed in as an estimate", () => {
    const pay = line({
      kind: "income",
      direction: "in",
      label: "Salary",
      date: "2026-03-20",
      posted: "2026-03-20",
      amountCents: 1_910_000n,
    });
    const typed = (amountCents: bigint, source = "My salary") => ({
      id: 7n,
      source,
      date: "2026-03-25",
      amountCents,
    });
    const sorted = (i: ReturnType<typeof typed>) =>
      sortStatement([pay], [], [], [i])[0];
    expect(sorted(typed(2_000_000n)).corrects?.id).toBe(7n);
    expect(sorted(typed(2_000_000n)).include).toBe(true);
    expect(sorted(typed(900_000n)).corrects).toBeUndefined();
    expect(sorted(typed(2_000_000n, "Sold a phone")).corrects).toBeUndefined();
  });
});
