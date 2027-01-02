import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";
import { CaretLeftIcon, CaretRightIcon } from "@phosphor-icons/react";
import { shiftMonth } from "../lib/monthMath";
import { computeDailyPace } from "../lib/pacing";
import { currentMonth, monthSpan } from "../lib/payMonth";
import type { MonthlySummary } from "../types";
import { formatMoney, getMonthName } from "../types";

const ROUND_BUTTON =
  "flex items-center justify-center w-11 h-11 rounded-full border border-white/25 bg-white/15 text-white backdrop-blur-md transition active:scale-95 hover:bg-white/25 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white disabled:opacity-35";

/** Three amounts share one row on a phone, so cents are left to the detail. */
const whole = (cents: bigint) =>
  formatMoney(Math.round(Number(cents) / 100) * 100);

function HeroStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="min-w-0">
      <p className="text-sm text-white/85">{label}</p>
      <p className="font-display text-lg font-semibold tabular-nums truncate">
        {value}
      </p>
    </div>
  );
}

/** Month, what's left to spend, and the three figures behind it. */
export function HomeHero({
  year,
  month,
  summary,
  isLoading,
  onMonthChange,
}: {
  year: number;
  month: number;
  summary?: MonthlySummary;
  isLoading: boolean;
  onMonthChange: (year: number, month: number) => void;
}) {
  const now = currentMonth();
  // One month ahead, so next month's budgets can be checked before it starts.
  const isLatest = year * 12 + month >= now.year * 12 + now.month + 1;
  const go = (delta: number) => {
    const next = shiftMonth(year, month, delta);
    onMonthChange(next.year, next.month);
  };

  const leftCents = summary
    ? Number(summary.totalBudgetCents - summary.totalSpentCents)
    : 0;
  // Months filled in from a bank statement can have spending but no limits.
  const noLimits =
    !!summary &&
    summary.totalBudgetCents === 0n &&
    summary.totalSpentCents > 0n;
  const isOver = !noLimits && leftCents < 0;
  const big = formatMoney(
    noLimits ? summary.totalSpentCents : Math.abs(leftCents),
  );
  const pace = computeDailyPace(year, month, leftCents);
  const incomeCents = summary?.totalIncomeCents ?? 0n;
  const savedCents = summary ? incomeCents - summary.totalSpentCents : 0n;

  const line = !summary
    ? ""
    : summary.budgets.length === 0
      ? "Add a budget to get started"
      : noLimits
        ? "No limits were set for this month"
        : isOver
          ? "More than you planned for this month"
          : pace
            ? pace.daysLeft === 1
              ? "Last day of the month"
              : `${formatMoney(Math.floor(pace.perDayCents))} a day for ${pace.daysLeft} days`
            : `of ${formatMoney(summary.totalBudgetCents)} planned`;

  return (
    <header className="relative isolate overflow-hidden bg-[#033F29] text-white rounded-b-[2.5rem] md:rounded-[2.5rem] -mt-[env(safe-area-inset-top,0px)] pt-[env(safe-area-inset-top,0px)] md:mt-0 md:pt-0">
      <img
        src="/art/hero.webp"
        alt=""
        width={1100}
        height={1270}
        fetchPriority="high"
        className="absolute -z-10 -bottom-20 right-0 w-[118%] max-w-none min-[480px]:w-[80%] min-[480px]:-bottom-40 min-[480px]:[mask-image:linear-gradient(to_right,transparent,black_35%)] md:w-[62%] md:-bottom-28 lg:-bottom-52 select-none"
        draggable={false}
      />
      <div className="flex items-center justify-between px-5 pt-5 md:px-8 md:pt-7 md:justify-start md:gap-4">
        <button
          type="button"
          onClick={() => go(-1)}
          aria-label="Previous month"
          className={ROUND_BUTTON}
        >
          <CaretLeftIcon weight="bold" className="w-5 h-5" />
        </button>
        <p className="text-center md:text-left" aria-live="polite">
          <span className="block font-display text-lg font-semibold">
            {getMonthName(month)} {year}
          </span>
          <span className="block text-sm text-white/80 empty:hidden">
            {monthSpan(year, month)}
          </span>
        </p>
        <button
          type="button"
          onClick={() => go(1)}
          disabled={isLatest}
          aria-label="Next month"
          className={ROUND_BUTTON}
        >
          <CaretRightIcon weight="bold" className="w-5 h-5" />
        </button>
      </div>

      <div className="px-6 pt-6 md:px-8 md:pt-8 min-h-[8.5rem]">
        {isLoading || !summary ? (
          <div className="space-y-3">
            <Skeleton className="h-5 w-28 bg-white/20" />
            <Skeleton className="h-14 w-56 bg-white/20" />
          </div>
        ) : (
          <>
            <p className="text-lg text-white/90">
              {noLimits
                ? "Spent"
                : isOver
                  ? "Over your budgets by"
                  : "Left to spend"}
            </p>
            <h1
              className={cn(
                "font-display font-bold tabular-nums tracking-[-0.04em] leading-[1.1]",
                big.length > 9
                  ? "text-[2.75rem] md:text-6xl"
                  : "text-[3.75rem] md:text-7xl",
              )}
            >
              {big}
            </h1>
            <p className="text-lg text-white/90 mt-1">{line}</p>
          </>
        )}
      </div>

      <div className="mt-32 md:mt-10 p-4 md:p-6">
        <div className="grid grid-cols-3 gap-3 rounded-[1.6rem] border border-white/25 bg-[#033F29]/70 px-4 py-3.5 backdrop-blur-xl md:max-w-xl md:px-6">
          <HeroStat
            label="Income"
            value={incomeCents > 0n ? whole(incomeCents) : "None yet"}
          />
          <HeroStat
            label="Spent"
            value={whole(summary?.totalSpentCents ?? 0n)}
          />
          <HeroStat
            label="Kept"
            value={incomeCents > 0n ? whole(savedCents) : "-"}
          />
        </div>
      </div>
    </header>
  );
}
