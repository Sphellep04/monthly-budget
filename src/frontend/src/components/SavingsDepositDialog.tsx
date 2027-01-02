import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { useAddSavingsDeposit } from "../hooks/useBudget";
import { toLocalISODate } from "../lib/localDate";
import type { SavingsGoal } from "../types";

/** Records money that was moved to savings. It doesn't move any itself. */
export function SavingsDepositDialog({
  goal,
  suggestedCents = 0,
  onClose,
}: {
  goal: SavingsGoal | null;
  suggestedCents?: number;
  onClose: () => void;
}) {
  const add = useAddSavingsDeposit();
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState("");
  const [error, setError] = useState("");
  // One id per opening, so trying again after a lost signal adds it once.
  const id = useRef("");
  const openFor = goal?.id;

  // biome-ignore lint/correctness/useExhaustiveDependencies: only fill in on opening, not when the suggestion changes underneath.
  useEffect(() => {
    if (!openFor) return;
    id.current = crypto.randomUUID();
    setAmount(suggestedCents > 0 ? String(suggestedCents / 100) : "");
    setDate(toLocalISODate());
    setError("");
  }, [openFor]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!goal) return;
    const cents = Math.round(Number.parseFloat(amount) * 100);
    if (!Number.isFinite(cents) || cents <= 0) {
      setError("Enter an amount above N$0.");
      return;
    }
    if (!date || date > toLocalISODate()) {
      setError("Choose today or an earlier day.");
      return;
    }
    setError("");
    try {
      await add.mutateAsync({
        id: id.current,
        goalId: goal.id,
        date,
        amountCents: BigInt(cents),
      });
      toast.success(`Added to ${goal.name}`);
      onClose();
    } catch {
      toast.error("Couldn't add it. Check your connection and try again.");
    }
  }

  return (
    <Dialog open={!!goal} onOpenChange={(v) => !v && onClose()}>
      <DialogContent className="max-w-sm">
        <DialogHeader>
          <DialogTitle className="font-display text-xl font-bold">
            Add to {goal?.name}
          </DialogTitle>
        </DialogHeader>
        <form onSubmit={handleSubmit} className="space-y-4 pt-1">
          <div>
            <Label htmlFor="deposit-amount" className="text-base mb-1.5 block">
              Amount you moved
            </Label>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-base text-muted-foreground pointer-events-none">
                N$
              </span>
              <Input
                id="deposit-amount"
                type="number"
                inputMode="decimal"
                step="0.01"
                min="0.01"
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="pl-11 h-12 text-base tabular-nums"
              />
            </div>
          </div>
          <div>
            <Label htmlFor="deposit-date" className="text-base mb-1.5 block">
              Day
            </Label>
            <Input
              id="deposit-date"
              type="date"
              value={date}
              onChange={(e) => setDate(e.target.value)}
              className="h-12 text-base"
            />
          </div>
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
            >
              Cancel
            </Button>
            <Button
              type="submit"
              className="h-11 flex-1 rounded-2xl text-base"
              disabled={add.isPending}
            >
              {add.isPending ? "Adding…" : "Add"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
