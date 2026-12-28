import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useState } from "react";
import { toast } from "sonner";
import {
  useAllBudgets,
  useListBudgets,
  useUpdateExpense,
} from "../hooks/useBudget";
import type { Expense } from "../types";
import { getMonthName } from "../types";

/** Render with the expense's id as `key`, so each one opens with its own values. */
export function ExpenseEditDialog({
  expense,
  onClose,
}: { expense: Expense; onClose: () => void }) {
  const [amountStr, setAmountStr] = useState(
    (Number(expense.amountCents) / 100).toFixed(2),
  );
  const [date, setDate] = useState(expense.date);
  const [notes, setNotes] = useState(expense.notes ?? "");
  const [pickedId, setPickedId] = useState(expense.budgetId.toString());
  const [error, setError] = useState("");
  const update = useUpdateExpense();

  const [year, month] = (date || expense.date).split("-").map(Number);
  const { data: options = [], isLoading } = useListBudgets(year, month);
  const { data: all = [] } = useAllBudgets();
  // Each month has its own row per budget, so a date in another month needs
  // that month's budget of the same name. Without it no total would count it.
  const picked = all.find((b) => b.id.toString() === pickedId);
  const budget =
    options.find((b) => b.id.toString() === pickedId) ??
    options.find(
      (b) => b.name.trim().toLowerCase() === picked?.name.trim().toLowerCase(),
    );

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const amount = Number.parseFloat(amountStr);
    if (!Number.isFinite(amount) || amount <= 0) {
      setError("Enter an amount above N$0.");
      return;
    }
    if (!date) {
      setError("Choose a date.");
      return;
    }
    if (!budget) {
      setError(
        options.length === 0
          ? `${getMonthName(month)} ${year} has no budgets yet. Add one first.`
          : "Choose a budget.",
      );
      return;
    }
    try {
      await update.mutateAsync({
        id: expense.id,
        input: {
          budgetId: budget.id,
          date,
          amountCents: BigInt(Math.round(amount * 100)),
          notes: notes.trim() || undefined,
        },
      });
      toast.success("Expense updated");
      onClose();
    } catch {
      toast.error("Couldn't save the changes", {
        description: "Check your connection and try again.",
      });
    }
  }

  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="font-display text-xl font-bold">
            Edit expense
          </DialogTitle>
          <DialogDescription className="text-sm text-muted-foreground">
            Fix the details or move it to another budget.
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4" noValidate>
          <div>
            <Label htmlFor="edit-expense-amount" className="mb-1.5 block">
              Amount (N$)
            </Label>
            <Input
              id="edit-expense-amount"
              type="number"
              inputMode="decimal"
              min="0.01"
              step="0.01"
              value={amountStr}
              onChange={(e) => setAmountStr(e.target.value)}
              className="h-11 text-base"
            />
          </div>
          <div>
            <Label htmlFor="edit-expense-date" className="mb-1.5 block">
              Date
            </Label>
            <Input
              id="edit-expense-date"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="h-11 text-base"
            />
          </div>
          <div>
            <Label htmlFor="edit-expense-budget" className="mb-1.5 block">
              Budget
            </Label>
            <Select
              value={budget?.id.toString() ?? ""}
              // The picker clears itself while another month's budgets load.
              onValueChange={(id) => id && setPickedId(id)}
              disabled={isLoading || options.length === 0}
            >
              <SelectTrigger
                id="edit-expense-budget"
                className="w-full !h-11 text-base"
              >
                <SelectValue
                  placeholder={
                    options.length === 0 && !isLoading
                      ? `No budgets in ${getMonthName(month)}`
                      : "Choose a budget"
                  }
                />
              </SelectTrigger>
              <SelectContent>
                {options.map((b) => (
                  <SelectItem key={b.id.toString()} value={b.id.toString()}>
                    {b.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div>
            <Label htmlFor="edit-expense-notes" className="mb-1.5 block">
              Notes
            </Label>
            <Input
              id="edit-expense-notes"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="e.g. Checkers"
              className="h-11 text-base"
            />
          </div>
          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <div className="grid grid-cols-2 gap-3 pt-1">
            <Button
              type="button"
              variant="outline"
              className="h-11"
              onClick={onClose}
            >
              Cancel
            </Button>
            <Button type="submit" className="h-11" disabled={update.isPending}>
              {update.isPending ? "Saving…" : "Save changes"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
