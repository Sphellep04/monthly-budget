import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { useCreateSavingsGoal, useUpdateSavingsGoal } from "../hooks/useBudget";
import { BUDGET_COLORS } from "../lib/categoryStyle";
import { toLocalISODate } from "../lib/localDate";
import type { SavingsGoal } from "../types";

interface Fields {
  name: string;
  target: string;
  targetDate: string;
  color: string;
  isPlan: boolean;
  percent: string;
  startDate: string;
}

function initial(goal: SavingsGoal | null, asPlan: boolean): Fields {
  const today = toLocalISODate();
  const year = today.slice(0, 4);
  return {
    name: goal?.name ?? (asPlan ? `Savings ${year}` : ""),
    target: goal
      ? String(Number(goal.targetCents) / 100)
      : asPlan
        ? "30000"
        : "",
    targetDate: goal ? (goal.targetDate ?? "") : asPlan ? `${year}-12-31` : "",
    color: goal?.color ?? BUDGET_COLORS[0],
    isPlan: goal ? !!goal.savePercent : asPlan,
    percent: String(goal?.savePercent ?? 13),
    // The day after the usual payday, the 25th.
    startDate: goal?.startDate ?? `${today.slice(0, 7)}-26`,
  };
}

/** Adds or edits a savings goal. A goal can also be a plan: a share of pay. */
export function GoalDialog({
  open,
  goal,
  asPlan,
  canPlan,
  onClose,
}: {
  open: boolean;
  goal: SavingsGoal | null;
  asPlan: boolean;
  /** False when another goal is already the plan: there is one at a time. */
  canPlan: boolean;
  onClose: () => void;
}) {
  const create = useCreateSavingsGoal();
  const update = useUpdateSavingsGoal();
  const [f, setF] = useState<Fields>(() => initial(null, false));
  const [error, setError] = useState("");
  const isPending = create.isPending || update.isPending;
  const set = (change: Partial<Fields>) =>
    setF((old) => ({ ...old, ...change }));

  useEffect(() => {
    if (!open) return;
    setF(initial(goal, asPlan));
    setError("");
  }, [open, goal, asPlan]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const cents = Math.round(Number.parseFloat(f.target) * 100);
    const percent = Number.parseFloat(f.percent);
    const isPlan = f.isPlan && canPlan;
    const problem = !f.name.trim()
      ? "Give it a name."
      : !Number.isFinite(cents) || cents <= 0
        ? "Enter a target above N$0."
        : isPlan && !(percent > 0 && percent <= 100)
          ? "Choose a share between 1% and 100%."
          : isPlan && (!f.startDate || !f.targetDate)
            ? "Choose the first day to save and the date to reach it by."
            : isPlan && f.startDate > f.targetDate
              ? "The first day to save must be before the date to reach it by."
              : "";
    setError(problem);
    if (problem) return;

    const input = {
      name: f.name.trim(),
      targetCents: BigInt(cents),
      targetDate: f.targetDate || undefined,
      color: f.color,
      savePercent: isPlan ? percent : undefined,
      startDate: isPlan ? f.startDate : undefined,
    };
    try {
      if (goal) await update.mutateAsync({ id: goal.id, input });
      else await create.mutateAsync(input);
      toast.success(goal ? "Changes saved" : `${input.name} is set up`);
      onClose();
    } catch {
      toast.error("Couldn't save it. Check your connection and try again.");
    }
  }

  const label = "text-base mb-1.5 block";
  const field = "h-12 text-base";

  return (
    <Dialog open={open} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="sm:max-w-md max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="font-display text-xl font-bold">
            {goal
              ? `Edit ${goal.savePercent ? "plan" : "goal"}`
              : asPlan
                ? "Savings plan"
                : "New goal"}
          </DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4 pt-1">
          <div>
            <Label htmlFor="goal-name" className={label}>
              Name
            </Label>
            <Input
              id="goal-name"
              placeholder="New laptop, emergency fund"
              value={f.name}
              onChange={(e) => set({ name: e.target.value })}
              className={field}
            />
          </div>
          <div>
            <Label htmlFor="goal-target" className={label}>
              Target
            </Label>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-base text-muted-foreground pointer-events-none">
                N$
              </span>
              <Input
                id="goal-target"
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0.01"
                value={f.target}
                onChange={(e) => set({ target: e.target.value })}
                className={`${field} pl-11 tabular-nums`}
              />
            </div>
          </div>
          <div>
            <Label htmlFor="goal-date" className={label}>
              Reach it by{f.isPlan && canPlan ? "" : " (optional)"}
            </Label>
            <Input
              id="goal-date"
              type="date"
              value={f.targetDate}
              onChange={(e) => set({ targetDate: e.target.value })}
              className={field}
            />
          </div>

          {canPlan && (
            <div className="rounded-2xl border border-border p-4 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <Label htmlFor="goal-plan" className="text-base">
                  Save part of every salary
                </Label>
                <input
                  id="goal-plan"
                  type="checkbox"
                  checked={f.isPlan}
                  onChange={(e) => set({ isPlan: e.target.checked })}
                  className="h-6 w-6 shrink-0 accent-primary"
                />
              </div>
              {f.isPlan && (
                <>
                  <div>
                    <Label htmlFor="goal-percent" className={label}>
                      Share of your salary
                    </Label>
                    <div className="relative">
                      <Input
                        id="goal-percent"
                        type="number"
                        inputMode="decimal"
                        step="0.5"
                        min="0.5"
                        max="100"
                        value={f.percent}
                        onChange={(e) => set({ percent: e.target.value })}
                        className={`${field} pr-10 tabular-nums`}
                      />
                      <span className="absolute right-4 top-1/2 -translate-y-1/2 text-base text-muted-foreground pointer-events-none">
                        %
                      </span>
                    </div>
                  </div>
                  <div>
                    <Label htmlFor="goal-start" className={label}>
                      First day to save
                    </Label>
                    <Input
                      id="goal-start"
                      type="date"
                      value={f.startDate}
                      onChange={(e) => set({ startDate: e.target.value })}
                      className={field}
                    />
                    <p className="text-sm text-muted-foreground mt-1.5">
                      Then on the same day every month.
                    </p>
                  </div>
                </>
              )}
            </div>
          )}

          {!(f.isPlan && canPlan) && (
            <div>
              <p className={label}>Colour</p>
              <div className="flex flex-wrap gap-2.5">
                {BUDGET_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    aria-pressed={f.color === c}
                    aria-label={`Colour ${c}`}
                    onClick={() => set({ color: c })}
                    className={`w-9 h-9 rounded-full transition-transform ${
                      f.color === c
                        ? "ring-2 ring-offset-2 ring-offset-background ring-foreground/60 scale-110"
                        : ""
                    }`}
                    style={{ backgroundColor: c }}
                  />
                ))}
              </div>
            </div>
          )}

          {error && (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          )}
          <div className="flex gap-3">
            <Button
              type="button"
              variant="outline"
              className="h-11 flex-1 rounded-2xl text-base"
              onClick={onClose}
              disabled={isPending}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              className="h-11 flex-1 rounded-2xl text-base"
              disabled={isPending}
            >
              {isPending ? "Saving…" : "Save"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
