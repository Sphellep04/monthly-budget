import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { PageTitle } from "../components/Art";
import { DeleteConfirmDialog } from "../components/DeleteConfirmDialog";
import { GoalDialog } from "../components/GoalDialog";
import { QueryErrorState } from "../components/QueryErrorState";
import { SavingsDepositDialog } from "../components/SavingsDepositDialog";
import { SavingsPlanCard } from "../components/SavingsPlanCard";
import {
  useDeleteSavingsGoal,
  useRemoveSavingsDeposit,
  useSavingsDeposits,
  useSavingsGoals,
} from "../hooks/useBudget";
import { activePlan } from "../lib/savingsPlan";
import type { SavingsDeposit, SavingsGoal } from "../types";
import { formatCents, formatMoney } from "../types";

// ─── Goal Progress Bar ────────────────────────────────────────────────────────

function GoalProgressBar({ pct, color }: { pct: number; color: string }) {
  const [mounted, setMounted] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    timer.current = setTimeout(() => setMounted(true), 80);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, []);

  return (
    <div className="h-1.5 bg-muted/70 rounded-full overflow-hidden" aria-hidden>
      <div
        className="h-full rounded-full"
        style={{
          width: mounted ? `${Math.min(pct, 100)}%` : "0%",
          background: color,
          transition: "width 0.75s cubic-bezier(0.4, 0, 0.2, 1)",
        }}
      />
    </div>
  );
}

// ─── Goal Card ────────────────────────────────────────────────────────────────

function GoalCard({
  goal,
  onContribute,
  onEdit,
  onDelete,
}: {
  goal: SavingsGoal;
  onContribute: (goal: SavingsGoal) => void;
  onEdit: (goal: SavingsGoal) => void;
  onDelete: (goal: SavingsGoal) => void;
}) {
  const target = Number(goal.targetCents);
  const saved = Number(goal.savedCents);
  const pct = target > 0 ? (saved / target) * 100 : 0;
  const isComplete = !!goal.completedAt;

  return (
    <div className="relative bg-card border border-border/80 rounded-2xl overflow-hidden flex flex-col shadow-subtle hover:shadow-elevated transition-all duration-200">
      <div className="h-[3px] w-full" style={{ background: goal.color }} />
      <div className="p-5 flex flex-col gap-4 flex-1">
        <div className="flex items-start gap-3">
          <div className="flex-1 min-w-0">
            <h3 className="font-display font-semibold text-sm text-foreground truncate">
              {goal.name}
            </h3>
            {goal.targetDate && (
              <p className="text-xs text-muted-foreground mt-0.5">
                Target:{" "}
                {new Date(goal.targetDate).toLocaleDateString("en-ZA", {
                  day: "numeric",
                  month: "short",
                  year: "numeric",
                })}
              </p>
            )}
          </div>
          {isComplete && (
            <div className="px-2 py-1 rounded-full bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 text-xs font-semibold flex-shrink-0">
              Complete
            </div>
          )}
        </div>

        <div>
          <p className="font-display text-2xl font-bold tabular-nums text-foreground leading-none">
            {formatCents(goal.savedCents)}
          </p>
          <p className="text-xs text-muted-foreground mt-1">
            of {formatCents(goal.targetCents)} target
          </p>
        </div>

        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-display text-muted-foreground tabular-nums">
              {Math.min(pct, 100).toFixed(0)}%
            </span>
          </div>
          <GoalProgressBar pct={pct} color={goal.color} />
        </div>

        <div className="flex gap-2 pt-1">
          <Button
            size="sm"
            variant="outline"
            className="flex-1 h-8 text-xs rounded-lg"
            onClick={() => onContribute(goal)}
            disabled={isComplete}
          >
            Contribute
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="h-8 px-2.5 text-xs rounded-lg"
            onClick={() => onEdit(goal)}
            aria-label="Edit goal"
          >
            Edit
          </Button>
          <Button
            size="sm"
            variant="ghost"
            className="h-8 px-2.5 text-xs rounded-lg hover:text-destructive"
            onClick={() => onDelete(goal)}
            aria-label="Delete goal"
          >
            Delete
          </Button>
        </div>
      </div>
    </div>
  );
}

// ─── Deposit History ──────────────────────────────────────────────────────────

function DepositHistory({ goalId }: { goalId: string }) {
  const { data: deposits = [] } = useSavingsDeposits(goalId);
  const remove = useRemoveSavingsDeposit();
  const [removing, setRemoving] = useState<SavingsDeposit | null>(null);
  if (deposits.length === 0) return null;

  const day = (date: string) =>
    new Date(`${date}T12:00:00`).toLocaleDateString("en-GB", {
      day: "numeric",
      month: "long",
      year: "numeric",
    });

  return (
    <section>
      <h2 className="font-display text-xl font-bold tracking-tight mb-3">
        What you moved
      </h2>
      <ul className="rounded-3xl border border-border bg-card divide-y divide-border">
        {deposits.map((d) => (
          <li key={d.id} className="flex items-center gap-3 pl-5 pr-2 py-2">
            <span className="min-w-0 flex-1">
              <span className="block text-base font-semibold tabular-nums">
                {formatCents(d.amountCents)}
              </span>
              <span className="block text-sm text-muted-foreground">
                {day(d.date)}
                {d.amountCents < 0n && ", taken out"}
              </span>
            </span>
            <Button
              variant="ghost"
              className="h-11 rounded-xl text-sm"
              aria-label={`Remove ${formatCents(d.amountCents)} from ${day(d.date)}`}
              onClick={() => setRemoving(d)}
            >
              Remove
            </Button>
          </li>
        ))}
      </ul>
      <DeleteConfirmDialog
        open={!!removing}
        onOpenChange={(v) => !v && setRemoving(null)}
        title="Remove this entry?"
        description={`${removing ? formatMoney(removing.amountCents) : ""} comes off what you've saved here. Your bank isn't changed.`}
        onConfirm={async () => {
          if (!removing) return;
          try {
            await remove.mutateAsync(removing.id);
            toast.success("Entry removed");
            setRemoving(null);
          } catch {
            toast.error("Couldn't remove it. Check your connection.");
          }
        }}
        isPending={remove.isPending}
      />
    </section>
  );
}

// ─── Main Page ────────────────────────────────────────────────────────────────

export function SavingsGoalsPage() {
  const { data: goals = [], isLoading, isError, refetch } = useSavingsGoals();
  const deleteGoal = useDeleteSavingsGoal();
  const [creating, setCreating] = useState<"goal" | "plan" | null>(null);
  const plan = activePlan(goals);
  const others = goals.filter((g) => g !== plan);
  const [contributing, setContributing] = useState<SavingsGoal | null>(null);
  const [editing, setEditing] = useState<SavingsGoal | null>(null);
  const [deleting, setDeleting] = useState<SavingsGoal | null>(null);

  async function handleDelete() {
    if (!deleting) return;
    try {
      await deleteGoal.mutateAsync(deleting.id);
      toast.success("Savings goal deleted");
      setDeleting(null);
    } catch {
      toast.error("Failed to delete savings goal");
    }
  }

  return (
    <div className="p-4 md:p-6 space-y-5 max-w-5xl mx-auto">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <PageTitle
          title="Savings"
          sub="What you're putting aside"
          art="target"
        />
        <Button
          className="h-9 rounded-xl text-xs shadow-elevated"
          onClick={() => setCreating("goal")}
        >
          New Goal
        </Button>
      </div>

      {isError ? (
        <QueryErrorState onRetry={refetch} />
      ) : isLoading ? (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
          {[1, 2, 3].map((k) => (
            <Skeleton key={k} className="h-56 rounded-2xl" />
          ))}
        </div>
      ) : (
        <div className="space-y-6">
          {plan ? (
            <div className="space-y-3">
              <SavingsPlanCard />
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="outline"
                  className="h-11 flex-1 rounded-2xl text-base"
                  onClick={() => setContributing(plan)}
                >
                  Add an amount
                </Button>
                <Button
                  variant="outline"
                  className="h-11 rounded-2xl px-5 text-base"
                  onClick={() => setEditing(plan)}
                >
                  Edit plan
                </Button>
                <Button
                  variant="ghost"
                  className="h-11 rounded-2xl text-base hover:text-destructive"
                  aria-label={`Delete ${plan.name}`}
                  onClick={() => setDeleting(plan)}
                >
                  Delete
                </Button>
              </div>
            </div>
          ) : (
            <div className="rounded-3xl bg-[#E1F3E8] dark:bg-[#12352A] p-5 space-y-4">
              <div>
                <h2 className="font-display text-xl font-bold tracking-tight">
                  Save part of every salary
                </h2>
                <p className="text-base text-muted-foreground mt-1 max-w-prose">
                  Pick an amount to reach and a share of your pay. The app works
                  out how much to move each month and keeps count.
                </p>
              </div>
              <Button
                className="h-12 rounded-2xl px-6 text-base"
                onClick={() => setCreating("plan")}
              >
                Set up a savings plan
              </Button>
            </div>
          )}

          {plan && <DepositHistory goalId={plan.id} />}

          {others.length > 0 && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              {others.map((goal) => (
                <GoalCard
                  key={goal.id}
                  goal={goal}
                  onContribute={setContributing}
                  onEdit={setEditing}
                  onDelete={setDeleting}
                />
              ))}
            </div>
          )}
        </div>
      )}

      <GoalDialog
        open={!!creating || !!editing}
        goal={editing}
        asPlan={creating === "plan"}
        canPlan={!plan || editing?.id === plan.id}
        onClose={() => {
          setCreating(null);
          setEditing(null);
        }}
      />
      <SavingsDepositDialog
        goal={contributing}
        onClose={() => setContributing(null)}
      />
      <DeleteConfirmDialog
        open={!!deleting}
        onOpenChange={(v) => !v && setDeleting(null)}
        title="Delete this savings goal?"
        description={`This will permanently remove "${deleting?.name}" and its progress.`}
        onConfirm={handleDelete}
        isPending={deleteGoal.isPending}
      />
    </div>
  );
}
