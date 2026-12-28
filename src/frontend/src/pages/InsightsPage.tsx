import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { motion } from "motion/react";
import { useState } from "react";
import { PageTitle } from "../components/Art";
import { MonthReview } from "../components/MonthReview";
import { MonthSelector } from "../components/MonthSelector";
import { QueryErrorState } from "../components/QueryErrorState";
import {
  useCategoryBreakdown,
  useDailySpending,
  useMonthlySummary,
  useMonthlyTrend,
} from "../hooks/useBudget";
import type { Insight } from "../lib/insights";
import { computeInsights } from "../lib/insights";
import { dayReached } from "../lib/monthMath";
import { getMonthName } from "../types";

// ─── Colour maps ──────────────────────────────────────────────────────────────

const VALUE_COLOR_CLASSES: Record<Insight["color"], string> = {
  primary: "text-primary",
  warning: "text-warning",
  danger: "text-destructive",
  success: "text-success",
  info: "text-foreground",
};

// ─── Insight Card ─────────────────────────────────────────────────────────────

function InsightCard({
  insight,
  index,
}: {
  insight: Insight;
  index: number;
}) {
  const valueColor = VALUE_COLOR_CLASSES[insight.color];

  return (
    <motion.div
      initial={{ opacity: 0, y: 18 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.35, delay: index * 0.07 }}
      className="bg-card border border-border rounded-2xl p-5 shadow-sm hover:shadow-elevated transition-smooth flex flex-col gap-3"
    >
      <div className="flex items-start gap-3">
        <div className="flex-1 min-w-0">
          <p className="text-xs font-semibold text-muted-foreground leading-none mb-1">
            {insight.title}
          </p>
          <p
            className={`text-xl font-bold font-display leading-tight ${valueColor}`}
          >
            {insight.value}
          </p>
        </div>
        {insight.direction && insight.direction !== "neutral" && (
          <Badge
            variant="outline"
            className={`text-xs font-bold flex-shrink-0 ${insight.direction === "up" ? "border-destructive/40 text-destructive bg-destructive/8" : "border-[oklch(0.6_0.18_142_/_0.4)] text-success bg-[oklch(0.6_0.18_142_/_0.08)]"}`}
          >
            {insight.direction === "up" ? "Rising" : "Falling"}
          </Badge>
        )}
      </div>
      <p className="text-sm text-muted-foreground leading-relaxed">
        {insight.subtext}
      </p>
    </motion.div>
  );
}

// ─── Skeleton loader ──────────────────────────────────────────────────────────

function InsightsLoader() {
  return (
    <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
      {(["a", "b", "c", "d", "e", "f"] as const).map((k) => (
        <div
          key={k}
          className="bg-card border border-border rounded-2xl p-5 space-y-3"
        >
          <div className="flex items-center gap-3">
            <Skeleton className="w-9 h-9 rounded-xl" />
            <div className="flex-1 space-y-1.5">
              <Skeleton className="h-3 w-24" />
              <Skeleton className="h-6 w-40" />
            </div>
          </div>
          <Skeleton className="h-4 w-full" />
          <Skeleton className="h-4 w-4/5" />
        </div>
      ))}
    </div>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export function InsightsPage() {
  const now = new Date();
  const trend12 = useMonthlyTrend(12);
  const [picked, setPicked] = useState<{ year: number; month: number }>();
  // Opens on the latest month that has any spending in it.
  const latest = trend12.data?.filter((p) => p.totalSpentCents > 0n).at(-1);
  const currYear = picked?.year ?? Number(latest?.year ?? now.getFullYear());
  const currMonth =
    picked?.month ?? Number(latest?.month ?? now.getMonth() + 1);
  const prevMonth = currMonth === 1 ? 12 : currMonth - 1;
  const prevYear = currMonth === 1 ? currYear - 1 : currYear;
  const prevPrevMonth = prevMonth === 1 ? 12 : prevMonth - 1;
  const prevPrevYear = prevMonth === 1 ? prevYear - 1 : prevYear;

  const breakdownCurr = useCategoryBreakdown(currYear, currMonth);
  const reached = dayReached(currYear, currMonth);
  const breakdownPrev = useCategoryBreakdown(prevYear, prevMonth, reached);
  const breakdownPrevPrev = useCategoryBreakdown(
    prevPrevYear,
    prevPrevMonth,
    reached,
  );
  const dailyCurr = useDailySpending(currYear, currMonth);
  const dailyPrev = useDailySpending(prevYear, prevMonth);

  // We use monthly summary to check we have actual data
  const monthlySummary = useMonthlySummary(currYear, currMonth);

  const isLoading =
    trend12.isLoading ||
    breakdownCurr.isLoading ||
    breakdownPrev.isLoading ||
    breakdownPrevPrev.isLoading ||
    dailyCurr.isLoading ||
    dailyPrev.isLoading ||
    monthlySummary.isLoading;

  const isError =
    trend12.isError ||
    breakdownCurr.isError ||
    breakdownPrev.isError ||
    breakdownPrevPrev.isError ||
    dailyCurr.isError ||
    dailyPrev.isError ||
    monthlySummary.isError;

  const retryAll = () => {
    trend12.refetch();
    breakdownCurr.refetch();
    breakdownPrev.refetch();
    breakdownPrevPrev.refetch();
    dailyCurr.refetch();
    dailyPrev.refetch();
    monthlySummary.refetch();
  };

  const insights =
    !isLoading &&
    trend12.data &&
    breakdownCurr.data &&
    breakdownPrev.data &&
    breakdownPrevPrev.data &&
    dailyCurr.data &&
    dailyPrev.data
      ? computeInsights({
          now: { year: currYear, month: currMonth },
          trend12: trend12.data,
          currentBreakdown: breakdownCurr.data,
          prevBreakdown: breakdownPrev.data,
          prevPrevBreakdown: breakdownPrevPrev.data,
          dailyCurrent: dailyCurr.data,
          dailyPrev: dailyPrev.data,
          currMonth,
          currYear,
        })
      : [];

  return (
    <div>
      {/* Page header */}
      <div className="px-4 md:px-6 pt-6 pb-1">
        <motion.div
          initial={{ opacity: 0, x: -10 }}
          animate={{ opacity: 1, x: 0 }}
          transition={{ duration: 0.3 }}
        >
          <PageTitle
            title="Insights"
            sub="What your money is telling you"
            art="idea"
          />
        </motion.div>
      </div>

      {/* Content */}
      <div className="px-4 md:px-6 py-6 max-w-7xl mx-auto">
        <div className="max-w-3xl mx-auto space-y-6 mb-8">
          <MonthSelector
            year={currYear}
            month={currMonth}
            onChange={(year, month) => setPicked({ year, month })}
          />
          <MonthReview year={currYear} month={currMonth} />
          {insights.length > 0 && (
            <h2 className="font-display text-xl font-bold tracking-tight">
              Patterns around {getMonthName(currMonth)}
            </h2>
          )}
        </div>
        {isError ? (
          <QueryErrorState onRetry={retryAll} />
        ) : isLoading ? (
          <InsightsLoader />
        ) : insights.length === 0 ? null : (
          <>
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {insights.map((insight, i) => (
                <InsightCard key={insight.id} insight={insight} index={i} />
              ))}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
