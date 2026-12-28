import { createStore, del, set, values } from "idb-keyval";
import type { ExpenseInput } from "../backends/Backend";
import type { Expense } from "../types";

const store = createStore("budgetwise-expense-outbox", "pending");

export interface PendingExpense {
  /**
   * Negative so it can never collide with a real (positive bigserial)
   * expense id, and stringifies to the same value used as the IndexedDB
   * key - the query cache entry and the outbox record are correlated by
   * this one value instead of needing two separate ids kept in sync.
   */
  tempId: bigint;
  /** Who saved it. Missing on entries queued before this was recorded. */
  owner?: string;
  input: ExpenseInput;
  queuedAt: number;
  /**
   * The request went out but no answer came back, so it may have been saved.
   * False when the device was offline and nothing was sent.
   */
  maybeSent?: boolean;
}

/** Allows for a phone's clock being off from the server's. */
const CLOCK_SLACK_MS = 10 * 60 * 1000;

/**
 * Finds the expense a lost reply left behind, so it isn't sent again. It has
 * to be identical and saved around the time this one was queued.
 */
export function findAlreadySaved(
  item: PendingExpense,
  saved: Expense[],
  taken: Set<bigint> = new Set(),
): Expense | undefined {
  if (!item.maybeSent) return undefined;
  const { input, queuedAt } = item;
  return saved.find(
    (e) =>
      !taken.has(e.id) &&
      e.budgetId === input.budgetId &&
      e.date === input.date &&
      e.amountCents === input.amountCents &&
      (e.notes ?? "") === (input.notes ?? "") &&
      Math.abs(Number(e.createdAt) - queuedAt) <= CLOCK_SLACK_MS,
  );
}

let counter = 0;

/** A unique negative id for the optimistic cache entry / outbox key pair. */
export function makeTempExpenseId(): bigint {
  counter += 1;
  return -(BigInt(Date.now()) * 1_000_000n + BigInt(counter));
}

export async function enqueuePendingExpense(
  tempId: bigint,
  owner: string,
  input: ExpenseInput,
  maybeSent = false,
): Promise<void> {
  const pending: PendingExpense = {
    tempId,
    owner,
    input,
    queuedAt: Date.now(),
    maybeSent,
  };
  await set(tempId.toString(), pending, store);
}

/** Only this user's entries, so a shared device never syncs them to someone else. */
export async function listPendingExpenses(
  owner: string,
): Promise<PendingExpense[]> {
  const pending = await values<PendingExpense>(store);
  return pending.filter((item) => item.owner == null || item.owner === owner);
}

export async function removePendingExpense(tempId: bigint): Promise<void> {
  await del(tempId.toString(), store);
}

let running: Promise<void> | null = null;

/**
 * Runs one sync at a time. App start and the "online" event can both ask for
 * one within moments, and two running together would each send the same
 * queued expense. The lock covers other open tabs as well, where supported.
 */
export function runExclusiveFlush(work: () => Promise<void>): Promise<void> {
  if (running) return running;
  const run = async () => {
    try {
      if (navigator.locks) {
        await navigator.locks.request("budgetwise-expense-outbox", work);
      } else {
        await work();
      }
    } finally {
      running = null;
    }
  };
  running = run();
  return running;
}
