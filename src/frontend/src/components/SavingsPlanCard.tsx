import { Button } from "@/components/ui/button";
import { Link } from "@tanstack/react-router";
import { useState } from "react";
import { useSavingsPlan } from "../hooks/useBudget";
import { type SavingsPlan, saveDates } from "../lib/savingsPlan";
import { formatMoney } from "../types";
import { Art } from "./Art";
import { SavingsDepositDialog } from "./SavingsDepositDialog";

const dayMonth = (date: string) =>
  new Date(`${date}T12:00:00`).toLocaleDateString("en-GB", {
    day: "numeric",
    month: "long",
  });

/** One block per payday, filled by how much of the target is saved. */
function Blocks({ plan }: { plan: SavingsPlan }) {
  const dates = saveDates(plan.startDate, plan.targetDate);
  const done =
    (Number(plan.savedCents) / Number(plan.targetCents)) * dates.length;
  // Past two years the blocks are too thin to count, so it's one bar.
  const blocks = dates.length > 24 ? [""] : dates;
  const filled = blocks.length === 1 ? done / dates.length : done;
  // A few rand into the next block would only look like a smudge.
  const share = (i: number) => {
    const part = Math.max(0, Math.min(1, filled - i));
    return blocks.length > 1 && part < 0.1 ? 0 : part;
  };
  return (
    <div
      className="flex gap-1"
      role="img"
      aria-label={`${formatMoney(plan.savedCents)} saved of ${formatMoney(plan.targetCents)}`}
    >
      {blocks.map((date, i) => (
        <span key={date} className="flex-1 min-w-0">
          <span className="block h-7 rounded-md overflow-hidden bg-[#0B6B46]/15 dark:bg-white/15">
            <span
              className="block h-full bg-[#0B6B46] dark:bg-[#4CC38A]"
              style={{
                width: `${share(i) * 100}%`,
              }}
            />
          </span>
          {date && blocks.length <= 12 && (
            <span className="block text-center text-xs text-[#2F5A48] dark:text-[#B9D9CB] mt-1">
              {new Date(`${date}T12:00:00`).toLocaleDateString("en-GB", {
                month: "narrow",
              })}
            </span>
          )}
        </span>
      ))}
    </div>
  );
}

/** The savings plan and the next thing to do. Nothing without a plan. */
export function SavingsPlanCard({ onHome = false }: { onHome?: boolean }) {
  const { plan, status } = useSavingsPlan();
  const [adding, setAdding] = useState(false);
  if (!plan || !status) return null;

  const { amountCents, behindCents, nextDate, salaryCents } = status;
  const due = behindCents > 0;
  const missed = behindCents > amountCents;
  const short = status.forecastCents < Number(plan.targetCents);

  const title = missed
    ? `${formatMoney(behindCents)} behind`
    : due
      ? `Move ${formatMoney(behindCents)} to savings`
      : nextDate
        ? `${formatMoney(amountCents)} on ${dayMonth(nextDate)}`
        : "All paydays done";
  const detail = missed
    ? `Move it when you can, or save ${formatMoney(status.neededCents)} each payday from here to still reach ${formatMoney(plan.targetCents)}.`
    : !salaryCents
      ? "An even split for now. Add your salary and it becomes your share of it."
      : due
        ? `That's ${plan.savePercent}% of your ${formatMoney(salaryCents)} salary. Do it before you spend.`
        : short
          ? `${plan.savePercent}% gets you to ${formatMoney(status.forecastCents)}. ${status.neededPercent}% would reach ${formatMoney(plan.targetCents)}.`
          : `${plan.savePercent}% of your salary. At this rate you'll have ${formatMoney(status.forecastCents)} by ${dayMonth(plan.targetDate)}.`;

  return (
    <section
      aria-label={plan.name}
      className="rounded-3xl bg-[#E1F3E8] dark:bg-[#12352A] p-5"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h2 className="text-base text-[#2F5A48] dark:text-[#B9D9CB]">
            {onHome ? (
              <Link
                to="/savings-goals"
                className="underline-offset-4 hover:underline"
              >
                {plan.name}
              </Link>
            ) : (
              plan.name
            )}
          </h2>
          <p className="font-display text-3xl font-bold tracking-tight tabular-nums text-foreground">
            {formatMoney(plan.savedCents)}
          </p>
          <p className="text-base text-[#2F5A48] dark:text-[#B9D9CB]">
            saved of {formatMoney(plan.targetCents)}
          </p>
        </div>
        <Art name="coins" className="w-20 h-20 shrink-0 -mt-1" />
      </div>
      <div className="mt-4">
        <Blocks plan={plan} />
      </div>
      <p className="font-display text-xl font-bold tracking-tight text-foreground mt-4">
        {title}
      </p>
      <p className="text-base text-[#2F5A48] dark:text-[#B9D9CB] mt-0.5">
        {detail}
      </p>
      {due && (
        <Button
          className="mt-4 h-12 w-full rounded-2xl text-base"
          onClick={() => setAdding(true)}
        >
          I've moved it
        </Button>
      )}
      <SavingsDepositDialog
        goal={adding ? plan : null}
        suggestedCents={behindCents}
        onClose={() => setAdding(false)}
      />
    </section>
  );
}
