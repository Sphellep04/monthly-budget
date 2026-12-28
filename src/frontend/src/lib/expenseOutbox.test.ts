import { describe, expect, it } from "vitest";
import type { Expense } from "../types";
import { type PendingExpense, findAlreadySaved } from "./expenseOutbox";

const at = Date.UTC(2027, 0, 5, 12);
const input = { budgetId: 1n, date: "2027-01-05", amountCents: 5000n };
const item: PendingExpense = {
  tempId: -1n,
  input,
  queuedAt: at,
  maybeSent: true,
};
const saved = (over: Partial<Expense> = {}): Expense => ({
  ...input,
  id: 9n,
  owner: "me",
  createdAt: BigInt(at - 2000),
  ...over,
});

describe("findAlreadySaved", () => {
  it("finds the one the lost reply was about", () => {
    expect(findAlreadySaved(item, [saved()])?.id).toBe(9n);
  });

  it("sends it when nothing went out, or nothing matches", () => {
    expect(
      findAlreadySaved({ ...item, maybeSent: false }, [saved()]),
    ).toBeUndefined();
    for (const other of [
      { amountCents: 5001n },
      { notes: "Lunch" },
      { createdAt: BigInt(at - 3_600_000) },
    ]) {
      expect(findAlreadySaved(item, [saved(other)])).toBeUndefined();
    }
  });

  it("counts each saved expense once", () => {
    expect(findAlreadySaved(item, [saved()], new Set([9n]))).toBeUndefined();
  });
});
