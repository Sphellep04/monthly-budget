import { useDailySpending } from "../hooks/useBudget";
import { dateOfDay, dayReached, daysInMonth } from "../lib/payMonth";
import { cumulative, smoothPath } from "../lib/report";
import type { MonthlySummary } from "../types";
import { formatMoney } from "../types";

const W = 320;
const H = 120;

/** Spending so far against an even pace through the month. */
export function PaceCard({
  year,
  month,
  summary,
}: { year: number; month: number; summary: MonthlySummary }) {
  const { data: daily } = useDailySpending(year, month);
  const plan = Number(summary.totalBudgetCents);
  if (!daily || plan <= 0) return null;

  const days = daysInMonth(year, month);
  const reached = dayReached(year, month);
  const isCurrent = reached != null;
  const lastDay = reached ?? days;
  const byDay = Array.from({ length: lastDay }, (_, i) =>
    Number(daily.find((d) => Number(d.day) === i + 1)?.amountCents ?? 0n),
  );
  const running = cumulative(byDay);
  const spent = running[running.length - 1] ?? 0;
  if (spent === 0) return null;

  const diff = Math.round((plan * lastDay) / days) - spent;
  const max = Math.max(plan, spent);
  const x = (day: number) => ((day - 1) / (days - 1)) * W;
  const y = (cents: number) => H - (cents / max) * (H - 8);
  const path = smoothPath(running.map((cents, i) => [x(i + 1), y(cents)]));
  const over = diff < 0;

  return (
    <section className="rounded-3xl border border-border bg-card p-5 shadow-subtle">
      <h2 className="font-display text-xl font-bold text-foreground tracking-tight">
        {formatMoney(Math.abs(diff))} {over ? "ahead of" : "under"} your{" "}
        {isCurrent ? "pace" : "plan"}
      </h2>
      <p className="text-sm text-muted-foreground mt-0.5">
        {over
          ? "Spending is running faster than an even month"
          : `${formatMoney(spent)} spent of ${formatMoney(plan)} planned`}
      </p>
      <svg
        viewBox={`0 -8 ${W} ${H + 12}`}
        className="w-full h-auto mt-4 overflow-visible"
        role="img"
        aria-label={`${formatMoney(spent)} spent by day ${lastDay} of ${days}, of ${formatMoney(plan)} planned`}
      >
        <defs>
          <linearGradient id="pace-fill" x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#2F6FDE" stopOpacity="0.3" />
            <stop offset="1" stopColor="#2F6FDE" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path
          d={`M0 ${H}L${W} ${y(plan)}`}
          className="stroke-muted-foreground"
          strokeWidth="1.25"
          strokeDasharray="3 5"
          fill="none"
        />
        <path d={`${path}L${x(lastDay)} ${H}L0 ${H}Z`} fill="url(#pace-fill)" />
        <path
          d={path}
          fill="none"
          stroke="#2F6FDE"
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle
          cx={x(lastDay)}
          cy={y(spent)}
          r="6"
          fill="#2F6FDE"
          className="stroke-card"
          strokeWidth="3"
        />
      </svg>
      <div className="flex justify-between text-sm text-muted-foreground mt-1">
        <span>{dateOfDay(year, month, 1).getDate()}</span>
        <span>The dotted line is an even pace</span>
        <span>{dateOfDay(year, month, days).getDate()}</span>
      </div>
    </section>
  );
}
