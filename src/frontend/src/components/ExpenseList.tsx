import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useState } from "react";
import { toast } from "sonner";
import { useDeleteExpense } from "../hooks/useBudget";
import { useUndoableDelete } from "../hooks/useUndoableDelete";
import { formatCents } from "../types";
import type { Expense } from "../types";
import { ExpenseEditDialog } from "./ExpenseEditDialog";
import { RowActions } from "./RowActions";

interface ExpenseListProps {
  expenses: Expense[];
  isLoading: boolean;
  onAddFirst: () => void;
}

function formatDate(iso: string) {
  const [year, month, day] = iso.split("-").map(Number);
  return new Date(year, month - 1, day).toLocaleDateString("en-GB", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

/** Convert a base64 data URL to a Blob URL so browsers will open it in a new tab */
function openReceiptInTab(dataUrl: string) {
  try {
    const [header, b64] = dataUrl.split(",");
    const mimeMatch = header.match(/:(.*?);/);
    const mime = mimeMatch ? mimeMatch[1] : "image/jpeg";
    const binary = atob(b64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    const blob = new Blob([bytes], { type: mime });
    const blobUrl = URL.createObjectURL(blob);
    const win = window.open(blobUrl, "_blank", "noopener,noreferrer");
    // Revoke after a short delay to allow the tab to load
    setTimeout(() => URL.revokeObjectURL(blobUrl), 10_000);
    if (!win) {
      toast.error("Popup blocked - please allow popups for this site.");
    }
  } catch {
    toast.error("Could not open receipt.");
  }
}

/** Small receipt badge button for expense rows */
function ReceiptBadge({ url }: { url: string }) {
  return (
    <button
      type="button"
      onClick={() => openReceiptInTab(url)}
      title="View receipt"
      className="flex items-center px-2 py-0.5 rounded-md bg-primary/8 border border-primary/20 text-primary hover:bg-primary/15 transition-colors text-xs font-medium shrink-0"
    >
      Receipt
    </button>
  );
}

export function ExpenseList({
  expenses,
  isLoading,
  onAddFirst,
}: ExpenseListProps) {
  const [editing, setEditing] = useState<Expense | null>(null);
  const deleteExpense = useDeleteExpense();
  const { requestDelete, isPending: isPendingDelete } =
    useUndoableDelete<bigint>((id) => {
      deleteExpense.mutate(id, {
        onError: () => toast.error("Failed to delete expense"),
      });
    });

  const visibleExpenses = expenses
    .filter((e) => !isPendingDelete(e.id))
    .sort(
      (a, b) =>
        b.date.localeCompare(a.date) || Number(b.createdAt - a.createdAt),
    );
  const totalCents = visibleExpenses.reduce(
    (sum, e) => sum + e.amountCents,
    BigInt(0),
  );

  if (isLoading) {
    return (
      <div className="space-y-2">
        {[1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-16 rounded-xl" />
        ))}
      </div>
    );
  }

  if (expenses.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-11 text-center gap-3 rounded-2xl border border-dashed border-border bg-muted/20">
        <div>
          <p className="text-foreground font-semibold text-sm mb-0.5">
            No expenses yet
          </p>
          <p className="text-xs text-muted-foreground max-w-[200px]">
            Track your first expense to start monitoring this budget.
          </p>
        </div>
        <Button
          variant="outline"
          size="sm"
          onClick={onAddFirst}
          className="mt-1 button-hover text-xs"
        >
          Add First Expense
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-1">
      {/* Rows */}
      <div className="rounded-2xl border border-border overflow-hidden shadow-subtle bg-card divide-y divide-border">
        {visibleExpenses.map((expense) => (
          <div
            key={expense.id.toString()}
            className="group grid grid-cols-[1fr_auto_auto] gap-2 items-center px-4 py-2.5 hover:bg-muted/30 transition-colors-fast"
          >
            {/* Date + notes + receipt badge */}
            <div className="min-w-0">
              <p className="text-base font-medium text-foreground truncate">
                {expense.notes?.trim() || formatDate(expense.date)}
              </p>
              <div className="flex items-center gap-2 flex-wrap">
                {expense.notes?.trim() && (
                  <p className="text-sm text-muted-foreground">
                    {formatDate(expense.date)}
                  </p>
                )}
                {expense.receiptUrl && (
                  <ReceiptBadge url={expense.receiptUrl} />
                )}
                {expense.splitGroupId && (
                  <span
                    title="Part of a split transaction"
                    className="flex items-center px-2 py-0.5 rounded-md bg-primary/8 border border-primary/20 text-primary text-xs font-medium shrink-0"
                  >
                    Split
                  </span>
                )}
                {expense.id < 0n && (
                  <span
                    title="Saved on this device - will sync once you're back online"
                    className="flex items-center px-2 py-0.5 rounded-md bg-amber-500/10 border border-amber-500/25 text-amber-700 dark:text-amber-400 text-xs font-medium shrink-0"
                  >
                    Pending sync
                  </span>
                )}
              </div>
            </div>

            {/* Amount */}
            <span className="font-mono text-sm font-bold text-foreground tabular-nums pr-1">
              {formatCents(expense.amountCents)}
            </span>

            {/* Nothing on the server to change yet while it's waiting to sync. */}
            {expense.id >= 0n && (
              <RowActions
                name={expense.notes?.trim() || "expense"}
                onEdit={() => setEditing(expense)}
                onDelete={() => requestDelete(expense.id, "Expense")}
              />
            )}
          </div>
        ))}
      </div>

      {editing && (
        <ExpenseEditDialog
          key={editing.id.toString()}
          expense={editing}
          onClose={() => setEditing(null)}
        />
      )}

      {/* Subtotal */}
      <div className="flex items-center justify-between px-4 pt-3 pb-1">
        <span className="text-xs font-medium text-muted-foreground">
          {visibleExpenses.length} expense
          {visibleExpenses.length !== 1 ? "s" : ""} total
        </span>
        <span className="font-mono text-sm font-bold text-foreground tabular-nums">
          {formatCents(totalCents)}
        </span>
      </div>
    </div>
  );
}
