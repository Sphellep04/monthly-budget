import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Spinner } from "@/components/ui/spinner";
import { Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { AlertsPanel } from "../components/AlertsPanel";
import { Art } from "../components/Art";
import { BudgetCard } from "../components/BudgetCard";
import { GapComparisonCard } from "../components/GapComparisonCard";
import { HomeHero } from "../components/HomeHero";
import { NextBillCard } from "../components/NextBillCard";
import { PaceCard } from "../components/PaceCard";
import { QueryErrorState } from "../components/QueryErrorState";
import { RecentTransactions } from "../components/RecentTransactions";
import { SavingsFloorCard } from "../components/SavingsFloorCard";
import { SavingsPlanCard } from "../components/SavingsPlanCard";
import { TopInsightBanner } from "../components/TopInsightBanner";
import { useActorOrMock } from "../hooks/useActorOrMock";
import { useMonthlySummary, useUserSettings } from "../hooks/useBudget";
import type { Expense } from "../types";
import { getMonthName } from "../types";

function BudgetGridSkeleton() {
  return (
    <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3">
      {(["a", "b", "c", "d", "e", "f"] as const).map((k) => (
        <Skeleton key={k} className="h-56 rounded-[1.75rem]" />
      ))}
    </div>
  );
}

function EmptyState() {
  return (
    <div className="flex flex-col items-center justify-center py-16 px-8 text-center rounded-2xl border border-dashed border-border bg-card">
      <Art name="wallet" className="w-28 h-28 mb-3" />
      <h3 className="font-display font-bold text-xl text-foreground mb-2 tracking-tight">
        No budgets set up yet
      </h3>
      <p className="text-sm text-muted-foreground max-w-sm mb-8 font-body leading-relaxed">
        Create your first budget category to start tracking spending. It only
        takes a minute, and you'll see exactly where your money goes.
      </p>

      <Link to="/budgets">
        <Button className="font-body px-6 h-10 rounded-xl shadow-elevated button-hover transition-spring">
          Create your first budget
        </Button>
      </Link>
    </div>
  );
}

function ExportCsvButton({
  year,
  month,
  summary,
}: {
  year: number;
  month: number;
  summary: ReturnType<typeof useMonthlySummary>["data"];
}) {
  const [isExporting, setIsExporting] = useState(false);
  const { actor } = useActorOrMock();

  const handleExport = async () => {
    if (!summary || !actor) return;
    setIsExporting(true);
    try {
      const monthName = getMonthName(month).toLowerCase();
      const filename = `budget-${monthName}-${year}.csv`;
      const lines: string[] = [];

      lines.push("=== BUDGET SUMMARY ===");
      lines.push(
        "Category,Budget Limit (N$),Amount Spent (N$),Remaining (N$),% Used",
      );
      for (const bs of summary.budgets) {
        const limit = Number(bs.budget.limitCents + bs.rolloverCents) / 100;
        const spent = Number(bs.totalSpentCents) / 100;
        const remaining = Number(bs.remainingCents) / 100;
        const pct = limit > 0 ? Math.round((spent / limit) * 100) : 0;
        lines.push(
          `"${bs.budget.name}",${limit.toFixed(2)},${spent.toFixed(2)},${remaining.toFixed(2)},${pct}%`,
        );
      }
      const totalLimit = Number(summary.totalBudgetCents) / 100;
      const totalSpent = Number(summary.totalSpentCents) / 100;
      const totalPct =
        totalLimit > 0 ? Math.round((totalSpent / totalLimit) * 100) : 0;
      lines.push(
        `"TOTAL",${totalLimit.toFixed(2)},${totalSpent.toFixed(2)},${(totalLimit - totalSpent).toFixed(2)},${totalPct}%`,
      );
      lines.push("");
      lines.push("=== DETAILED EXPENSES ===");
      lines.push("Date,Category,Amount (N$),Notes");

      const monthPad = String(month).padStart(2, "0");
      const monthPrefix = `${year}-${monthPad}`;

      for (const bs of summary.budgets) {
        const rawExpenses = await actor.listExpenses(bs.budget.id);
        const expenses = (rawExpenses as unknown as Expense[]).filter((e) =>
          e.date.startsWith(monthPrefix),
        );
        lines.push(`"--- ${bs.budget.name} ---","","",""`);
        if (expenses.length === 0) {
          lines.push(`"(no expenses)","","",""`);
        } else {
          for (const expense of expenses.sort((a, b) =>
            a.date.localeCompare(b.date),
          )) {
            const amount = Number(expense.amountCents) / 100;
            const notes = expense.notes
              ? `"${expense.notes.replace(/"/g, '""')}"`
              : "";
            lines.push(
              `"${expense.date}","${bs.budget.name}",${amount.toFixed(2)},${notes}`,
            );
          }
        }
      }

      const blob = new Blob([lines.join("\n")], { type: "text/csv" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      a.click();
      URL.revokeObjectURL(url);
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <Button
      variant="outline"
      size="sm"
      className="gap-2 font-body h-9 px-3.5 rounded-xl border-border hover:border-primary/40 hover:bg-primary/5 transition-smooth shadow-subtle"
      onClick={handleExport}
      disabled={!summary || !actor || isExporting}
    >
      {isExporting && <Spinner className="h-4 w-4" />}
      {isExporting ? "Exporting…" : "Export CSV"}
    </Button>
  );
}

export function DashboardPage() {
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);

  const {
    data: summary,
    isLoading,
    isError,
    refetch,
  } = useMonthlySummary(year, month);
  const { data: userSettings, isError: settingsError } = useUserSettings();
  const alertThreshold = userSettings?.alertThresholdPercent ?? 80;

  useEffect(() => {
    if (settingsError) {
      console.error("Failed to load user settings, using defaults");
      toast.error("Couldn't load your settings", {
        description: "Using default alert thresholds for now.",
      });
    }
  }, [settingsError]);

  const budgets = summary?.budgets ?? [];
  const hasBudgets = budgets.length > 0;

  const isCurrentMonth =
    year === now.getFullYear() && month === now.getMonth() + 1;

  return (
    <div className="page-enter md:p-6 max-w-6xl mx-auto">
      <HomeHero
        year={year}
        month={month}
        summary={summary}
        isLoading={isLoading}
        onMonthChange={(y, m) => {
          setYear(y);
          setMonth(m);
        }}
      />

      <div className="px-5 md:px-1 pt-7 pb-8 space-y-8">
        {isCurrentMonth && <SavingsPlanCard onHome />}
        <section>
          <div className="flex items-baseline justify-between mb-3.5">
            <h2 className="font-display text-2xl font-bold text-foreground tracking-tight">
              Budgets
            </h2>
            <Link
              to="/budgets"
              className="text-base font-medium text-primary hover:underline underline-offset-4"
            >
              {hasBudgets ? "See all" : "Add one"}
            </Link>
          </div>
          {isError ? (
            <QueryErrorState onRetry={refetch} />
          ) : isLoading ? (
            <BudgetGridSkeleton />
          ) : hasBudgets ? (
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 md:gap-4">
              {budgets.map((bs) => (
                <BudgetCard
                  key={bs.budget.id.toString()}
                  summary={bs}
                  alertThreshold={alertThreshold}
                />
              ))}
            </div>
          ) : (
            <EmptyState />
          )}
        </section>

        <div className="grid gap-5 lg:grid-cols-2 items-start">
          {summary && hasBudgets && (
            <PaceCard year={year} month={month} summary={summary} />
          )}
          <div className="grid gap-5">
            {isCurrentMonth && <NextBillCard />}
            {budgets.some((s) => s.budget.limitCents > 0n) && (
              <AlertsPanel
                summaries={budgets}
                alertThreshold={alertThreshold}
              />
            )}
          </div>
        </div>

        {hasBudgets && (
          <section>
            <div className="flex items-baseline justify-between mb-1">
              <h2 className="font-display text-2xl font-bold text-foreground tracking-tight">
                Recent
              </h2>
              <Link
                to="/reports"
                className="text-base font-medium text-primary hover:underline underline-offset-4"
              >
                Full report
              </Link>
            </div>
            <RecentTransactions year={year} month={month} budgets={budgets} />
          </section>
        )}

        {/* The floor doesn't depend on budgets being set up. */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 empty:hidden">
          {hasBudgets && <GapComparisonCard year={year} month={month} />}
          <SavingsFloorCard year={year} month={month} />
        </div>
        {hasBudgets && <TopInsightBanner year={year} month={month} />}
        {hasBudgets && (
          <ExportCsvButton year={year} month={month} summary={summary} />
        )}
      </div>
    </div>
  );
}
