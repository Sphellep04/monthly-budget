import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Link, useParams } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { Art } from "../components/Art";
import { BudgetEditDialog } from "../components/BudgetEditDialog";
import { ExpenseForm } from "../components/ExpenseForm";
import { ExpenseList } from "../components/ExpenseList";
import { ImportExpensesDialog } from "../components/ImportExpensesDialog";
import { QueryErrorState } from "../components/QueryErrorState";
import { RecurringTemplateForm } from "../components/RecurringTemplateForm";
import { RecurringTemplateList } from "../components/RecurringTemplateList";
import {
  useBudgetSummary,
  useExpenses,
  useRecurringTemplates,
} from "../hooks/useBudget";
import { artFor } from "../lib/categoryStyle";
import {
  formatCents,
  formatMoney,
  getBudgetStatus,
  getMonthName,
} from "../types";

function AnimatedProgressBar({
  spentCents,
  limitCents,
  status,
  pctNum,
}: {
  spentCents: bigint;
  limitCents: bigint;
  status: "on-track" | "warning" | "over-budget";
  pctNum: number;
}) {
  const barRef = useRef<HTMLDivElement>(null);
  const [rendered, setRendered] = useState(false);

  useEffect(() => {
    const t = setTimeout(() => setRendered(true), 60);
    return () => clearTimeout(t);
  }, []);

  const trackColor =
    status === "over-budget"
      ? "bg-destructive/15"
      : status === "warning"
        ? "bg-warning/15"
        : "bg-muted";

  const fill =
    status === "over-budget"
      ? "bg-destructive"
      : status === "warning"
        ? "bg-amber-500"
        : "bg-primary";

  const pct = Math.min(pctNum, 100);

  return (
    <div className="space-y-2">
      <div
        className={`h-3 rounded-full w-full overflow-hidden ${trackColor} shadow-inner-subtle`}
      >
        <div
          ref={barRef}
          className={`h-full rounded-full ${fill} transition-all duration-700 ease-out relative overflow-hidden`}
          style={{ width: rendered ? `${pct}%` : "0%" }}
        />
      </div>
      <div className="flex items-center justify-between text-xs">
        <span className="text-muted-foreground font-mono">
          {formatCents(spentCents)} of {formatCents(limitCents)}
        </span>
        <span
          className={`font-mono font-semibold tabular-nums ${
            status === "over-budget"
              ? "text-destructive"
              : status === "warning"
                ? "text-warning"
                : "text-primary"
          }`}
        >
          {pctNum}%
        </span>
      </div>
    </div>
  );
}

const STATUS_LABEL: Record<string, string> = {
  "on-track": "On Track",
  warning: "Near Limit",
  "over-budget": "Over Budget",
};

export function BudgetDetailPage() {
  const { id } = useParams({ strict: false }) as { id: string };
  const budgetId = BigInt(id ?? "0");
  const [expenseFormOpen, setExpenseFormOpen] = useState(false);
  const [importDialogOpen, setImportDialogOpen] = useState(false);
  const [editOpen, setEditOpen] = useState(false);
  const [recurringFormOpen, setRecurringFormOpen] = useState(false);
  const [editingTemplate, setEditingTemplate] = useState<bigint | null>(null);

  const {
    data: summary,
    isLoading: summaryLoading,
    isError: summaryError,
    refetch: refetchSummary,
  } = useBudgetSummary(budgetId);
  const { data: expenses = [], isLoading: expensesLoading } =
    useExpenses(budgetId);
  const { data: templates = [], isLoading: templatesLoading } =
    useRecurringTemplates(budgetId);

  if (summaryError) {
    return (
      <div className="p-4 md:p-8 max-w-2xl mx-auto">
        <QueryErrorState
          title="Couldn't load this budget"
          onRetry={refetchSummary}
        />
      </div>
    );
  }

  if (summaryLoading) {
    return (
      <div className="p-4 md:p-8 space-y-5 max-w-2xl mx-auto">
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-52 rounded-2xl" />
        <Skeleton className="h-64 rounded-2xl" />
      </div>
    );
  }

  if (!summary) {
    return (
      <div className="p-4 md:p-8 max-w-2xl mx-auto text-center py-16">
        <p className="text-foreground font-medium mb-1">Budget not found</p>
        <p className="text-muted-foreground text-sm mb-6">
          This budget may have been deleted.
        </p>
        <Link to="/budgets">
          <Button variant="outline" size="sm">
            Back to Budgets
          </Button>
        </Link>
      </div>
    );
  }

  const status = getBudgetStatus(summary);
  const spentCents = summary.totalSpentCents;
  const limitCents = summary.budget.limitCents + summary.rolloverCents;
  const noLimit = limitCents <= 0n;
  const remainingCents = noLimit ? 0n : limitCents - spentCents;
  const pctNum =
    Number(limitCents) > 0
      ? Math.round((Number(spentCents) / Number(limitCents)) * 100)
      : 0;
  const isUsedUp = limitCents > 0n && spentCents >= limitCents;

  return (
    <div className="p-4 md:p-8 space-y-6 max-w-2xl mx-auto page-enter">
      <div
        className="relative rounded-[2rem] px-4 pt-4 pb-6 text-center"
        style={{ backgroundColor: `${summary.budget.color}1F` }}
      >
        <div className="flex items-center justify-between">
          <Button
            asChild
            variant="secondary"
            className="h-11 rounded-full px-4"
          >
            <Link to="/budgets">All budgets</Link>
          </Button>
          <Button
            variant="secondary"
            className="h-11 rounded-full px-5"
            onClick={() => setEditOpen(true)}
          >
            Edit
          </Button>
        </div>
        <Art
          name={artFor(summary.budget.name, summary.budget.category)}
          className="w-48 h-48 mx-auto"
        />
        <h1 className="font-display text-3xl font-bold text-foreground tracking-tight mt-1 break-words">
          {summary.budget.name}
        </h1>
        <p className="text-base text-foreground/80">
          {getMonthName(Number(summary.budget.month))}{" "}
          {Number(summary.budget.year)},{" "}
          {noLimit ? "no limit set" : STATUS_LABEL[status].toLowerCase()}
        </p>
      </div>

      <div className="rounded-3xl border border-border bg-card">
        <div className="p-5 space-y-5">
          {/* Amount stats */}
          <div className="grid grid-cols-3 gap-px bg-border rounded-xl overflow-hidden shadow-inner-subtle">
            {[
              {
                label: "Spent",
                value: formatMoney(spentCents),
                className: "text-foreground",
              },
              {
                label: "Limit",
                value: noLimit ? "None" : formatMoney(limitCents),
                className: "text-muted-foreground",
              },
              {
                label: remainingCents >= BigInt(0) ? "Remaining" : "Over by",
                value: noLimit
                  ? "-"
                  : formatMoney(
                      remainingCents < BigInt(0)
                        ? -remainingCents
                        : remainingCents,
                    ),
                className:
                  remainingCents < BigInt(0)
                    ? "text-destructive"
                    : Number(remainingCents) < Number(limitCents) / 4
                      ? "text-warning"
                      : "text-primary",
              },
            ].map(({ label, value, className }) => (
              <div key={label} className="bg-card px-2 py-3 text-center">
                <p className="text-xs text-muted-foreground font-semibold mb-1">
                  {label}
                </p>
                <p
                  className={`font-mono text-base sm:text-lg font-bold tabular-nums ${className}`}
                >
                  {value}
                </p>
              </div>
            ))}
          </div>

          {summary.rolloverCents > 0n && (
            <p className="text-xs text-muted-foreground -mt-1">
              Includes {formatCents(summary.rolloverCents)} rolled over from
              last month.
            </p>
          )}

          {/* Progress bar */}
          {noLimit ? (
            <p className="text-sm text-muted-foreground">
              This budget has no limit yet. Tap Edit to set one.
            </p>
          ) : (
            <AnimatedProgressBar
              spentCents={spentCents}
              limitCents={limitCents}
              status={status}
              pctNum={pctNum}
            />
          )}
        </div>
      </div>

      {/* Overspent warning */}
      {isUsedUp && (
        <div
          className="flex items-start gap-3 rounded-xl border border-destructive/30 bg-destructive/8 px-4 py-3 shadow-subtle"
          role="alert"
        >
          <div>
            <p className="text-sm font-semibold text-destructive">
              {remainingCents < 0n ? "Over budget" : "At your limit"}
            </p>
            <p className="text-xs text-destructive/80 mt-0.5">
              {remainingCents < 0n ? (
                <>
                  You've exceeded the {formatCents(limitCents)} limit by{" "}
                  <span className="font-mono font-semibold">
                    {formatCents(-remainingCents)}
                  </span>
                  . Consider adjusting your spending or increasing this budget.
                </>
              ) : (
                <>
                  You've spent the full {formatCents(limitCents)} limit for this
                  budget. Anything more this month will put you over.
                </>
              )}
            </p>
          </div>
        </div>
      )}

      {/* Expenses section */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <h2 className="font-display text-base font-bold text-foreground">
              Expenses
            </h2>
            <div className="h-px w-12 bg-border" />
          </div>
          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              className="button-hover"
              onClick={() => setImportDialogOpen(true)}
            >
              Import CSV
            </Button>
            <Button
              size="sm"
              className="button-hover shadow-subtle"
              onClick={() => setExpenseFormOpen(true)}
            >
              Add
            </Button>
          </div>
        </div>
        <ExpenseList
          expenses={expenses}
          isLoading={expensesLoading}
          onAddFirst={() => setExpenseFormOpen(true)}
        />
      </div>

      {/* Recurring section */}
      <div className="space-y-4">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <h2 className="font-display text-base font-bold text-foreground">
              Recurring
            </h2>
            <Badge
              variant="outline"
              className="text-xs px-2 py-0 bg-primary/8 text-primary border-primary/20"
            >
              Auto-monthly
            </Badge>
          </div>
          <Button
            size="sm"
            variant="outline"
            className="button-hover"
            onClick={() => {
              setEditingTemplate(null);
              setRecurringFormOpen(true);
            }}
          >
            Add
          </Button>
        </div>
        <RecurringTemplateList
          templates={templates}
          isLoading={templatesLoading}
          budgetId={budgetId}
          onEdit={(templateId) => {
            setEditingTemplate(templateId);
            setRecurringFormOpen(true);
          }}
        />
      </div>

      <BudgetEditDialog
        budget={summary.budget}
        open={editOpen}
        onOpenChange={setEditOpen}
      />
      <ExpenseForm
        budgetId={budgetId}
        year={Number(summary.budget.year)}
        month={Number(summary.budget.month)}
        open={expenseFormOpen}
        onOpenChange={setExpenseFormOpen}
      />
      <ImportExpensesDialog
        budgetId={budgetId}
        year={Number(summary.budget.year)}
        month={Number(summary.budget.month)}
        open={importDialogOpen}
        onOpenChange={setImportDialogOpen}
      />
      <RecurringTemplateForm
        budgetId={budgetId}
        templateId={editingTemplate}
        templates={templates}
        open={recurringFormOpen}
        onOpenChange={(open) => {
          setRecurringFormOpen(open);
          if (!open) setEditingTemplate(null);
        }}
      />
    </div>
  );
}
