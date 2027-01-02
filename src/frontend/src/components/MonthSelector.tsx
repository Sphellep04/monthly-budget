import { Button } from "@/components/ui/button";
import { useState } from "react";
import { currentMonth, monthSpan } from "../lib/payMonth";
import { getMonthName } from "../types";

interface MonthSelectorProps {
  year: number;
  month: number;
  onChange: (year: number, month: number) => void;
  /** How many months past this one can be opened, e.g. to plan ahead. */
  monthsAhead?: number;
}

export function MonthSelector({
  year,
  month,
  onChange,
  monthsAhead = 0,
}: MonthSelectorProps) {
  const now = currentMonth();
  const isCurrentMonth = year === now.year && month === now.month;
  const span = monthSpan(year, month);
  const atLatest = year * 12 + month >= now.year * 12 + now.month + monthsAhead;
  const [direction, setDirection] = useState<"left" | "right" | null>(null);

  function goBack() {
    setDirection("left");
    if (month === 1) {
      onChange(year - 1, 12);
    } else {
      onChange(year, month - 1);
    }
    setTimeout(() => setDirection(null), 300);
  }

  function goForward() {
    if (atLatest) return;
    setDirection("right");
    if (month === 12) {
      onChange(year + 1, 1);
    } else {
      onChange(year, month + 1);
    }
    setTimeout(() => setDirection(null), 300);
  }

  const labelAnim =
    direction === "left"
      ? "animate-[slide-up_0.22s_ease_both]"
      : direction === "right"
        ? "animate-[slide-up_0.22s_ease_both]"
        : "";

  return (
    <div className="flex items-center gap-0.5 bg-card border border-border rounded-xl px-1 py-1 shadow-subtle">
      <Button
        variant="ghost"
        size="sm"
        className="h-8 px-2.5 text-xs rounded-lg hover:bg-muted transition-spring active:scale-95 text-muted-foreground"
        onClick={goBack}
        aria-label="Previous month"
      >
        Prev
      </Button>

      <div className="flex items-center gap-2 px-3 min-w-[156px] flex-1 justify-center overflow-hidden">
        <div className={`flex items-center gap-2 ${labelAnim}`}>
          <div className="flex flex-col items-center leading-none">
            <span className="text-sm font-semibold text-foreground font-display tracking-tight">
              {getMonthName(month)}
              {span && ` ${year}`}
            </span>
            <span className="text-xs text-muted-foreground font-mono tabular-nums mt-0.5">
              {span || year}
            </span>
          </div>
          {isCurrentMonth && (
            <span className="text-xs font-bold bg-primary text-primary-foreground rounded-md px-1.5 py-0.5 leading-none shadow-subtle">
              Now
            </span>
          )}
        </div>
      </div>

      <Button
        variant="ghost"
        size="sm"
        className="h-8 px-2.5 text-xs rounded-lg hover:bg-muted transition-spring active:scale-95 disabled:opacity-30 text-muted-foreground"
        onClick={goForward}
        disabled={atLatest}
        aria-label="Next month"
      >
        Next
      </Button>
    </div>
  );
}
