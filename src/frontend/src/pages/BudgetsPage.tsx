import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useState } from "react";
import { toast } from "sonner";
import { PageTitle } from "../components/Art";
import { BudgetForm, type BudgetFormValues } from "../components/BudgetForm";
import { BudgetList } from "../components/BudgetList";
import { MonthSelector } from "../components/MonthSelector";
import {
  useBudgets,
  useCopyPreviousBudgets,
  useCreateBudget,
  useListBudgets,
} from "../hooks/useBudget";
import { shiftMonth } from "../lib/monthMath";
import { currentMonth } from "../lib/payMonth";
import { formatMoney, getMonthName } from "../types";

export function BudgetsPage() {
  const now = currentMonth();
  const [year, setYear] = useState(now.year);
  const [month, setMonth] = useState(now.month);
  const {
    data: budgets,
    isLoading,
    isError,
    refetch,
  } = useBudgets(year, month);
  const createBudget = useCreateBudget();
  const [dialogOpen, setDialogOpen] = useState(false);
  const previous = shiftMonth(year, month, -1);
  const { data: previousBudgets = [] } = useListBudgets(
    previous.year,
    previous.month,
  );
  const copyBudgets = useCopyPreviousBudgets();

  async function handleCopy() {
    try {
      const count = await copyBudgets.mutateAsync({ year, month });
      toast.success(
        `Copied ${count} budget${count !== 1 ? "s" : ""} from ${getMonthName(previous.month)}`,
      );
    } catch {
      toast.error("Couldn't copy the budgets", {
        description: "Nothing was added. Please try again.",
      });
    }
  }

  const totalLimit = budgets.reduce((acc, b) => acc + Number(b.limitCents), 0);

  async function handleAddBudget(values: BudgetFormValues) {
    try {
      await createBudget.mutateAsync({
        name: values.name,
        limitCents: values.limitCents,
        category: values.category,
        color: values.color,
        year: BigInt(year),
        month: BigInt(month),
        rollover: values.rollover,
      });
      toast.success("Budget created", {
        description: `"${values.name}" is ready.`,
      });
      setDialogOpen(false);
    } catch {
      toast.error("Failed to create budget", {
        description: "Please try again.",
      });
    }
  }

  return (
    <div className="max-w-3xl mx-auto p-4 md:p-6 space-y-6 page-enter">
      {/* Page header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <PageTitle
          title="Budgets"
          sub={`Your limits for ${getMonthName(month)} ${year}`}
          art="wallet"
        />
        <Button
          onClick={() => setDialogOpen(true)}
          className="self-start sm:self-auto button-hover shadow-elevated"
        >
          New Budget
        </Button>
      </div>

      {/* Month navigator */}
      <MonthSelector
        year={year}
        month={month}
        monthsAhead={1}
        onChange={(y, m) => {
          setYear(y);
          setMonth(m);
        }}
      />

      {/* Start a new month from the last one */}
      {!isLoading &&
        !isError &&
        budgets.length === 0 &&
        previousBudgets.length > 0 && (
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-2xl border border-primary/25 bg-primary/5 px-5 py-4">
            <p className="text-sm text-foreground">
              Start {getMonthName(month)} with {getMonthName(previous.month)}'s{" "}
              {previousBudgets.length} budget
              {previousBudgets.length !== 1 ? "s" : ""}. You can change the
              limits afterwards.
            </p>
            <Button
              onClick={handleCopy}
              disabled={copyBudgets.isPending}
              className="self-start sm:self-auto shrink-0"
            >
              {copyBudgets.isPending ? "Copying…" : "Copy budgets"}
            </Button>
          </div>
        )}

      {/* Summary strip */}
      {!isLoading && budgets.length > 0 && (
        <div className="grid grid-cols-2 gap-3 slide-up">
          <div className="rounded-2xl bg-card border border-border px-5 py-4 shadow-subtle relative overflow-hidden group">
            <p className="text-xs text-muted-foreground font-semibold mb-2">
              Total Budgets
            </p>
            <p className="font-display text-2xl md:text-3xl font-bold text-foreground tabular-nums truncate">
              {budgets.length}
            </p>
          </div>
          <div className="rounded-2xl bg-card border border-border px-5 py-4 shadow-subtle relative overflow-hidden">
            <p className="text-xs text-muted-foreground font-semibold mb-2">
              Combined Limit
            </p>
            <p className="font-display text-2xl md:text-3xl font-bold text-foreground tabular-nums truncate">
              {formatMoney(totalLimit)}
            </p>
          </div>
        </div>
      )}

      {/* Budget list */}
      <section>
        <div className="flex items-center gap-3 mb-4">
          <h2 className="font-display text-xs font-bold text-muted-foreground">
            {getMonthName(month)} Budgets
          </h2>
          <div className="flex-1 h-px bg-border" />
        </div>
        <BudgetList
          budgets={budgets}
          isLoading={isLoading}
          isError={isError}
          onRetry={refetch}
          onAddBudget={() => setDialogOpen(true)}
        />
      </section>

      {/* Add Budget Dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent
          className="max-w-md shadow-premium"
          onInteractOutside={(e) => {
            if (createBudget.isPending) e.preventDefault();
          }}
        >
          <DialogHeader>
            <DialogTitle className="font-display text-xl font-bold">
              New Budget
            </DialogTitle>
            <DialogDescription className="text-muted-foreground text-sm">
              Create a spending limit for {getMonthName(month)} {year}.
            </DialogDescription>
          </DialogHeader>
          <BudgetForm
            others={budgets}
            onSubmit={handleAddBudget}
            onCancel={() => setDialogOpen(false)}
            isPending={createBudget.isPending}
          />
        </DialogContent>
      </Dialog>
    </div>
  );
}
