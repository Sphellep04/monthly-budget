import { Skeleton } from "@/components/ui/skeleton";
import { useMemo, useState } from "react";
import { useGetExpensesInRange } from "../hooks/useBudget";
import { artFor } from "../lib/categoryStyle";
import type { BudgetSummary, Expense } from "../types";
import { UNPLANNED_CATEGORY, formatCents } from "../types";
import { ArtTile } from "./Art";
import { ExpenseEditDialog } from "./ExpenseEditDialog";

const VISIBLE_COUNT = 6;

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

function formatRelativeDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  const date = new Date(y, m - 1, d);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const diffDays = Math.round((today.getTime() - date.getTime()) / 86400000);
  if (diffDays === 0) return "today";
  if (diffDays === 1) return "yesterday";
  if (diffDays > 1 && diffDays < 7) return `${diffDays} days ago`;
  return date.toLocaleDateString("en-ZA", { day: "numeric", month: "short" });
}

export function RecentTransactions({
  year,
  month,
  budgets,
}: {
  year: number;
  month: number;
  budgets: BudgetSummary[];
}) {
  const startDate = `${year}-${pad2(month)}-01`;
  const daysInMonth = new Date(year, month, 0).getDate();
  const endDate = `${year}-${pad2(month)}-${pad2(daysInMonth)}`;
  const { data: expenses, isLoading } = useGetExpensesInRange(
    startDate,
    endDate,
  );

  const [editing, setEditing] = useState<Expense | null>(null);
  const budgetById = useMemo(
    () => new Map(budgets.map((bs) => [bs.budget.id, bs.budget])),
    [budgets],
  );

  const recent = useMemo(() => {
    if (!expenses) return [];
    return [...expenses]
      .sort((a, b) => {
        const byDate = b.date.localeCompare(a.date);
        return byDate !== 0 ? byDate : Number(b.createdAt - a.createdAt);
      })
      .slice(0, VISIBLE_COUNT);
  }, [expenses]);

  if (isLoading) {
    return (
      <div className="space-y-2">
        {[1, 2, 3].map((k) => (
          <Skeleton key={k} className="h-16 rounded-2xl" />
        ))}
      </div>
    );
  }

  if (recent.length === 0) return null;

  return (
    <>
      <ul>
        {recent.map((expense) => {
          const budget = budgetById.get(expense.budgetId);
          return (
            <li key={expense.id.toString()}>
              <button
                type="button"
                onClick={() => setEditing(expense)}
                disabled={expense.id < 0n}
                className="w-full text-left flex items-center gap-3.5 rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <ArtTile
                  name={artFor(budget?.name, budget?.category)}
                  color={budget?.color}
                />
                <div className="flex flex-1 min-w-0 items-center gap-3 py-3.5 border-b border-border">
                  <div className="min-w-0 flex-1">
                    <p className="text-base font-semibold text-foreground truncate">
                      {expense.notes?.trim() || budget?.name || "Expense"}
                    </p>
                    <p className="text-sm text-muted-foreground truncate">
                      {budget?.category === UNPLANNED_CATEGORY
                        ? "Not sorted yet"
                        : (budget?.name ?? "Unknown budget")}
                      , {formatRelativeDate(expense.date)}
                    </p>
                  </div>
                  <span className="text-base font-semibold text-foreground tabular-nums whitespace-nowrap">
                    {formatCents(expense.amountCents)}
                  </span>
                </div>
              </button>
            </li>
          );
        })}
      </ul>
      {editing && (
        <ExpenseEditDialog
          key={editing.id.toString()}
          expense={editing}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  );
}
