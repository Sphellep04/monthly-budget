import { Badge } from "@/components/ui/badge";
import { ScrollArea } from "@/components/ui/scroll-area";
import { formatCents, getBudgetStatus } from "../types";
import type { BudgetSummary } from "../types";

interface AlertsPanelProps {
  summaries: BudgetSummary[];
  alertThreshold?: number;
}

export function AlertsPanel({
  summaries,
  alertThreshold = 80,
}: AlertsPanelProps) {
  const alerts = summaries.filter((s) => {
    const status = getBudgetStatus(s, alertThreshold);
    return status === "warning" || status === "over-budget";
  });

  if (alerts.length === 0) {
    return (
      <div className="px-4 py-3.5 rounded-xl bg-emerald-500/8 border border-emerald-500/20">
        <p className="text-sm font-semibold text-emerald-700 dark:text-emerald-400 font-display leading-none">
          All budgets on track!
        </p>
        <p className="text-xs text-emerald-600/70 dark:text-emerald-500/70 font-body mt-0.5">
          You're within your limits across all categories this month.
        </p>
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-border bg-card shadow-subtle overflow-hidden">
      {/* Header */}
      <div className="flex items-center gap-2.5 px-4 py-3 border-b border-border bg-muted/30">
        <h3 className="text-sm font-semibold font-display text-foreground leading-none">
          Budget Alerts
        </h3>
        <Badge
          variant="outline"
          className="ml-auto text-xs font-bold px-2 py-0.5 rounded-full border bg-warning/10 text-warning border-warning/30 font-mono"
        >
          {alerts.length}
        </Badge>
      </div>

      {/* Alert list */}
      <ScrollArea className="max-h-56">
        <div className="divide-y divide-border/60">
          {alerts.map((s) => {
            const status = getBudgetStatus(s, alertThreshold);
            const effectiveLimitCents = s.budget.limitCents + s.rolloverCents;
            const limit = Number(effectiveLimitCents);
            const spent = Number(s.totalSpentCents);
            const pct =
              limit > 0
                ? (spent > limit ? Math.ceil : Math.round)(
                    (spent / limit) * 100,
                  )
                : 0;
            const isOver = status === "over-budget";

            return (
              <div
                key={s.budget.id.toString()}
                className="flex items-center gap-3 px-4 py-3 hover:bg-muted/20 transition-colors duration-150"
              >
                {/* Name + amounts */}
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-semibold font-display text-foreground truncate leading-none">
                    {s.budget.name}
                  </p>
                  <p className="text-xs text-muted-foreground font-mono mt-0.5 tabular-nums">
                    {formatCents(s.totalSpentCents)}{" "}
                    <span className="text-muted-foreground">of</span>{" "}
                    {formatCents(effectiveLimitCents)}
                  </p>
                </div>

                {/* % + status badge */}
                <div className="flex items-center gap-2 flex-shrink-0">
                  <span
                    className={`font-mono text-xs font-bold tabular-nums ${isOver ? "text-destructive" : "text-warning"}`}
                  >
                    {pct}%
                  </span>
                  <Badge
                    variant="outline"
                    className={`text-xs font-semibold px-2 py-0.5 rounded-full border font-body ${
                      isOver
                        ? "bg-destructive/10 text-destructive border-destructive/30"
                        : "bg-warning/10 text-warning border-warning/30"
                    }`}
                  >
                    {isOver
                      ? "Over"
                      : spent === limit
                        ? "All used"
                        : "Nearly used"}
                  </Badge>
                </div>
              </div>
            );
          })}
        </div>
      </ScrollArea>
    </div>
  );
}
