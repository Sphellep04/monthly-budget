import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { useDeleteBudget } from "../hooks/useBudget";
import { artFor } from "../lib/categoryStyle";
import type { Budget } from "../types";
import { formatCents } from "../types";
import { Art, ArtTile } from "./Art";
import { BudgetEditDialog } from "./BudgetEditDialog";
import { DeleteConfirmDialog } from "./DeleteConfirmDialog";
import { QueryErrorState } from "./QueryErrorState";
import { RowActions } from "./RowActions";

interface BudgetListProps {
  budgets: Budget[];
  isLoading: boolean;
  isError?: boolean;
  onRetry?: () => void;
  onAddBudget: () => void;
}

function BudgetRowSkeleton() {
  return (
    <div className="flex items-center gap-4 p-4 rounded-2xl border border-border bg-card shadow-subtle">
      <Skeleton className="w-10 h-10 rounded-xl flex-shrink-0" />
      <div className="flex-1 space-y-2">
        <Skeleton className="h-4 w-32" />
        <Skeleton className="h-3 w-20" />
      </div>
      <Skeleton className="h-5 w-20 rounded-full hidden sm:block" />
      <div className="text-right">
        <Skeleton className="h-4 w-20 mb-1" />
        <Skeleton className="h-3 w-12 ml-auto" />
      </div>
      <Skeleton className="w-8 h-8 rounded-lg" />
    </div>
  );
}

interface BudgetRowProps {
  budget: Budget;
}

function BudgetRow({ budget }: BudgetRowProps) {
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const deleteMutation = useDeleteBudget();

  async function handleDelete() {
    try {
      await deleteMutation.mutateAsync(budget.id);
      setConfirmOpen(false);
    } catch {
      toast.error("Failed to delete budget");
    }
  }

  return (
    <>
      <div className="flex items-center gap-2 p-3 rounded-3xl border border-border bg-card">
        <Link
          to="/budgets/$id"
          params={{ id: budget.id.toString() }}
          className="flex flex-1 min-w-0 items-center gap-3.5 rounded-2xl focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ArtTile
            name={artFor(budget.name, budget.category)}
            color={budget.color}
            className="w-16 h-16"
          />
          <span className="min-w-0">
            <span className="block font-display text-lg font-semibold text-foreground truncate leading-tight">
              {budget.name}
            </span>
            <span className="block text-sm text-muted-foreground truncate">
              {budget.category}
              {budget.rollover ? ", rolls over" : ""}
            </span>
            <span className="block text-base font-semibold text-foreground tabular-nums">
              {formatCents(budget.limitCents)}
            </span>
          </span>
        </Link>
        <RowActions
          name={budget.name}
          onEdit={() => setEditOpen(true)}
          onDelete={() => setConfirmOpen(true)}
        />
      </div>

      <BudgetEditDialog
        budget={budget}
        open={editOpen}
        onOpenChange={setEditOpen}
      />
      <DeleteConfirmDialog
        open={confirmOpen}
        onOpenChange={setConfirmOpen}
        title={`Delete "${budget.name}"?`}
        description="This will permanently remove this budget and all associated expenses. This action cannot be undone."
        onConfirm={handleDelete}
        isPending={deleteMutation.isPending}
      />
    </>
  );
}

export function BudgetList({
  budgets,
  isLoading,
  isError,
  onRetry,
  onAddBudget,
}: BudgetListProps) {
  if (isError) {
    return <QueryErrorState onRetry={onRetry} />;
  }

  if (isLoading) {
    return (
      <div className="space-y-3">
        {[1, 2, 3].map((i) => (
          <BudgetRowSkeleton key={i} />
        ))}
      </div>
    );
  }

  if (budgets.length === 0) {
    return (
      <div className="flex flex-col items-center justify-center py-16 px-6 rounded-2xl border border-dashed border-border bg-card/40 text-center">
        <Art name="wallet" className="w-28 h-28 mb-2" />
        <h3 className="font-display font-bold text-xl text-foreground mb-2">
          No budgets yet
        </h3>
        <p className="text-muted-foreground text-sm text-center mb-7 max-w-xs leading-relaxed">
          Set up your first monthly budget to see where your money goes each
          month.
        </p>
        <Button onClick={onAddBudget} className="button-hover shadow-elevated">
          Create Your First Budget
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {budgets.map((budget) => (
        <BudgetRow key={budget.id.toString()} budget={budget} />
      ))}
    </div>
  );
}
