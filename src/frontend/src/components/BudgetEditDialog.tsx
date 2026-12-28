import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { toast } from "sonner";
import { useListBudgets, useUpdateBudget } from "../hooks/useBudget";
import type { Budget } from "../types";
import { getMonthName } from "../types";
import { BudgetForm } from "./BudgetForm";

export function BudgetEditDialog({
  budget,
  open,
  onOpenChange,
}: {
  budget: Budget;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { data: sameMonth = [] } = useListBudgets(
    Number(budget.year),
    Number(budget.month),
  );
  const update = useUpdateBudget();

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="font-display text-xl font-bold">
            Edit {budget.name}
          </DialogTitle>
          <DialogDescription className="text-muted-foreground text-sm">
            Changes apply to {getMonthName(Number(budget.month))}. A new name is
            used in every month, so your reports and bills stay together.
          </DialogDescription>
        </DialogHeader>
        <BudgetForm
          initial={budget}
          others={sameMonth.filter((b) => b.id !== budget.id)}
          isPending={update.isPending}
          onCancel={() => onOpenChange(false)}
          onSubmit={async (values) => {
            try {
              await update.mutateAsync({ budget, values });
              toast.success("Budget updated");
              onOpenChange(false);
            } catch {
              toast.error("Couldn't save the changes", {
                description: "Please try again.",
              });
            }
          }}
        />
      </DialogContent>
    </Dialog>
  );
}
