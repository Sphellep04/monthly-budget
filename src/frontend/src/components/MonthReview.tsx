import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { useMemo } from "react";
import { toast } from "sonner";
import {
  useAllBudgets,
  useApplySuggestedLimits,
  useGetExpensesInRange,
  useIncomeInRange,
  useListBudgets,
  useSavingsPlan,
} from "../hooks/useBudget";
import { artFor } from "../lib/categoryStyle";
import {
  type CoachExpense,
  type Finding,
  reviewMonth,
  suggestLimits,
} from "../lib/coach";
import { toLocalISODate } from "../lib/localDate";
import { shiftMonth } from "../lib/monthMath";
import { formatMoney, getMonthName } from "../types";
import { Art, ArtTile } from "./Art";
import { QueryErrorState } from "./QueryErrorState";

const GROUPS = [
  { tone: "fix", title: "Where it's going wrong" },
  { tone: "watch", title: "Worth watching" },
  { tone: "good", title: "Going well" },
] as const;

export function FindingRow({ finding }: { finding: Finding }) {
  return (
    <li className="flex gap-3.5 p-4">
      <ArtTile name={finding.art} className="w-12 h-12" />
      <div className="min-w-0 flex-1">
        <p className="font-display text-lg font-bold leading-snug text-foreground">
          {finding.title}
        </p>
        <p className="text-base text-muted-foreground mt-0.5 break-words">
          {finding.detail}
        </p>
        {finding.tip && (
          <p className="text-base text-foreground mt-1.5">{finding.tip}</p>
        )}
      </div>
    </li>
  );
}

const pad = (n: number) => String(n).padStart(2, "0");

/** What the month's numbers say, and limits to try next. */
export function MonthReview({ year, month }: { year: number; month: number }) {
  const now = new Date();
  const from = shiftMonth(year, month, -3);
  const start = `${from.year}-${pad(from.month)}-01`;
  const end = `${year}-${pad(month)}-${pad(new Date(year, month, 0).getDate())}`;
  const expenses = useGetExpensesInRange(start, end);
  const income = useIncomeInRange(start, end);
  const allBudgets = useAllBudgets();
  const savePercent = useSavingsPlan().plan?.savePercent ?? 0;
  const applyLimits = useApplySuggestedLimits();

  // Late in the month, plan the next one; otherwise the one we're in.
  const target = shiftMonth(
    now.getFullYear(),
    now.getMonth() + 1,
    now.getDate() >= 20 ? 1 : 0,
  );
  const targetBudgets = useListBudgets(target.year, target.month);

  const result = useMemo(() => {
    if (!expenses.data || !income.data || !allBudgets.data) return null;
    const budgets = new Map(allBudgets.data.map((b) => [b.id.toString(), b]));
    const inMonth = (y: number, m: number): CoachExpense[] =>
      expenses.data
        .filter((e) => e.date.startsWith(`${y}-${pad(m)}`))
        .map((e) => {
          const budget = budgets.get(e.budgetId.toString());
          return {
            date: e.date,
            amountCents: e.amountCents,
            notes: e.notes,
            budget: budget?.name ?? "Unplanned",
            category: budget?.category ?? "Unplanned",
          };
        });
    const today = toLocalISODate();
    const months = [0, -1, -2, -3].map((back) => {
      const m = shiftMonth(year, month, back);
      return { ...m, expenses: inMonth(m.year, m.month) };
    });
    const review = reviewMonth({
      year,
      month,
      today,
      expenses: months[0].expenses,
      earlier: months.slice(1).map((m) => m.expenses),
      incomes: income.data.filter((i) =>
        i.date.startsWith(`${year}-${pad(month)}`),
      ),
      budgets: allBudgets.data.filter(
        (b) => Number(b.year) === year && Number(b.month) === month,
      ),
    });
    // Only finished months say what a whole month costs.
    const finished = months.filter(
      (m) =>
        m.expenses.length > 0 && !today.startsWith(`${m.year}-${pad(m.month)}`),
    );
    const monthlyIncome =
      finished.reduce(
        (sum, m) =>
          sum +
          income.data
            .filter((i) => i.date.startsWith(`${m.year}-${pad(m.month)}`))
            .reduce((s, i) => s + Number(i.amountCents), 0),
        0,
      ) / Math.max(finished.length, 1);
    return {
      review,
      monthlyIncome,
      limits: suggestLimits(
        finished.map((m) => m.expenses),
        monthlyIncome,
        Math.max(10, savePercent) / 100,
      ),
    };
  }, [expenses.data, income.data, allBudgets.data, savePercent, year, month]);

  if (expenses.isError || income.isError || allBudgets.isError) {
    return (
      <QueryErrorState
        onRetry={() => {
          expenses.refetch();
          income.refetch();
          allBudgets.refetch();
        }}
      />
    );
  }
  if (!result) return <Skeleton className="h-72 rounded-3xl" />;

  const { review, limits, monthlyIncome } = result;
  if (review.findings.length === 0) {
    return (
      <div className="flex flex-col items-center text-center rounded-3xl border border-border bg-card px-6 py-10">
        <Art name="idea" className="w-24 h-24" />
        <p className="font-display text-xl font-bold mt-2">
          {review.spentCents > 0
            ? "Nothing stands out"
            : `Nothing to review for ${getMonthName(month)}`}
        </p>
        <p className="text-base text-muted-foreground mt-1 max-w-sm">
          {review.spentCents > 0
            ? "No problems found so far this month."
            : "Add expenses or a bank statement and the review appears here."}
        </p>
      </div>
    );
  }

  const set = new Set(
    (targetBudgets.data ?? [])
      .filter((b) => b.limitCents > 0n)
      .map((b) => b.name.trim().toLowerCase()),
  );
  const toSet = limits.filter((l) => !set.has(l.name.trim().toLowerCase()));
  const planned = toSet.reduce((sum, l) => sum + l.limitCents, 0);

  async function handleApply() {
    try {
      await applyLimits.mutateAsync({ ...target, limits: toSet });
      toast.success(`${getMonthName(target.month)}'s limits are set`, {
        description: "Change any of them in Budgets.",
      });
    } catch {
      toast.error("Couldn't set the limits", {
        description: "Check your connection and try again.",
      });
    }
  }

  return (
    <div className="space-y-6">
      {review.best && (
        <section className="rounded-3xl bg-[#033F29] text-white p-5 md:p-6 flex items-center gap-4">
          <div className="min-w-0 flex-1">
            <p className="text-base text-white/90">If you change one thing</p>
            <p className="font-display text-2xl font-bold leading-tight mt-1">
              {review.best.headline}
            </p>
          </div>
          <Art name={review.best.art} className="w-20 h-20 shrink-0" />
        </section>
      )}

      {GROUPS.map(({ tone, title }) => {
        const list = review.findings.filter((f) => f.tone === tone);
        if (list.length === 0) return null;
        return (
          <section key={tone}>
            <h2 className="font-display text-xl font-bold tracking-tight mb-3">
              {title}
            </h2>
            <ul className="rounded-3xl border border-border bg-card divide-y divide-border">
              {list.map((f) => (
                <FindingRow key={f.id} finding={f} />
              ))}
            </ul>
          </section>
        );
      })}

      {toSet.length > 0 && targetBudgets.data && (
        <section>
          <h2 className="font-display text-xl font-bold tracking-tight">
            Limits to try in {getMonthName(target.month)}
          </h2>
          <p className="text-base text-muted-foreground mt-1 mb-3">
            Essentials stay at what you normally spend. The rest is trimmed.
            {monthlyIncome > planned && set.size === 0
              ? ` That leaves about ${formatMoney(Math.floor((monthlyIncome - planned) / 10_000) * 10_000)} of your usual income.`
              : ""}
          </p>
          <ul className="rounded-3xl border border-border bg-card divide-y divide-border">
            {toSet.map((l) => (
              <li key={l.name} className="flex items-center gap-3 px-4 py-3">
                <ArtTile
                  name={artFor(l.name, l.category)}
                  className="w-11 h-11"
                />
                <span className="min-w-0 flex-1">
                  <span className="block text-base font-semibold truncate">
                    {l.name}
                  </span>
                  <span className="block text-sm text-muted-foreground">
                    {formatMoney(Math.round(l.averageCents / 100) * 100)} a
                    month now
                  </span>
                </span>
                <span
                  className={cn(
                    "font-display text-lg font-bold tabular-nums",
                    l.limitCents < l.averageCents && "text-primary",
                  )}
                >
                  {formatMoney(l.limitCents)}
                </span>
              </li>
            ))}
          </ul>
          <Button
            onClick={handleApply}
            disabled={applyLimits.isPending}
            className="mt-3 h-12 w-full rounded-2xl text-base"
          >
            {applyLimits.isPending
              ? "Setting limits…"
              : `Use these limits for ${getMonthName(target.month)}`}
          </Button>
        </section>
      )}
    </div>
  );
}
