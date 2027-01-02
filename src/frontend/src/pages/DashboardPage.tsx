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
import { currentMonth } from "../lib/payMonth";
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

export function DashboardPage() {
  const now = currentMonth();
  const [year, setYear] = useState(now.year);
  const [month, setMonth] = useState(now.month);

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

  const isCurrentMonth = year === now.year && month === now.month;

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
      </div>
    </div>
  );
}
