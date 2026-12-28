import { createStore, del, set, values } from "idb-keyval";
import type { ExpenseInput } from "../backends/Backend";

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
): Promise<void> {
  const pending: PendingExpense = {
    tempId,
    owner,
    input,
    queuedAt: Date.now(),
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
