import { cn } from "@/lib/utils";
import { Link } from "@tanstack/react-router";
import { artFor } from "../lib/categoryStyle";
import type { BudgetSummary } from "../types";
import { formatMoney, getBudgetStatus } from "../types";
import { Art } from "./Art";

export function BudgetCard({
  summary,
  alertThreshold = 80,
}: { summary: BudgetSummary; alertThreshold?: number }) {
  const { budget, totalSpentCents, remainingCents, rolloverCents } = summary;
  const limitCents = budget.limitCents + rolloverCents;
  const pct =
    limitCents > 0n ? (Number(totalSpentCents) / Number(limitCents)) * 100 : 0;
  const noLimit = limitCents <= 0n;
  const isOver = !noLimit && remainingCents < 0n;
  const isNear =
    !isOver &&
    remainingCents > 0n &&
    getBudgetStatus(summary, alertThreshold) === "warning";

  return (
    <Link
      to="/budgets/$id"
      params={{ id: budget.id.toString() }}
      className="group flex flex-col rounded-[1.75rem] p-4 transition hover:-translate-y-0.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
      style={{ backgroundColor: `${budget.color}1C` }}
    >
      <Art
        name={artFor(budget.name, budget.category)}
        className="h-28 w-full transition-transform duration-300 group-hover:scale-105"
      />
      <span className="mt-2 text-sm text-foreground/80 truncate">
        {budget.name}
      </span>
      <span className="font-display text-[1.35rem] leading-tight font-bold tracking-tight tabular-nums text-foreground">
        {noLimit
          ? formatMoney(totalSpentCents)
          : remainingCents === 0n
            ? "All used"
            : formatMoney(isOver ? -remainingCents : remainingCents)}
      </span>
      <span
        className={cn(
          "text-sm",
          isOver
            ? "text-destructive font-semibold"
            : isNear
              ? "text-warning font-semibold"
              : "text-foreground/80",
        )}
      >
        {noLimit
          ? "spent, no limit set"
          : isOver
            ? "over budget"
            : isNear
              ? "left, nearly used"
              : `of ${formatMoney(limitCents)}${remainingCents === 0n ? "" : " left"}`}
      </span>
      <span
        aria-hidden="true"
        className="block h-1.5 rounded-full bg-foreground/10 mt-2.5 overflow-hidden"
      >
        <span
          className="block h-full rounded-full"
          style={{
            width: `${Math.min(pct, 100)}%`,
            backgroundColor: isOver
              ? "oklch(var(--destructive))"
              : budget.color,
          }}
        />
      </span>
    </Link>
  );
}
