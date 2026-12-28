import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Spinner } from "@/components/ui/spinner";
import { useMemo, useState } from "react";
import { useCategories } from "../hooks/useBudget";
import { BUDGET_COLORS, suggestColor } from "../lib/categoryStyle";
import { CATEGORIES } from "../types";

export interface BudgetFormValues {
  name: string;
  limitCents: bigint;
  category: string;
  color: string;
  rollover: boolean;
}

interface BudgetFormProps {
  onSubmit: (values: BudgetFormValues) => Promise<void>;
  onCancel: () => void;
  isPending?: boolean;
  /** The budget being edited; leave out to add a new one. */
  initial?: BudgetFormValues;
  /** The same month's other budgets, so names and colours stay distinct. */
  others?: { name: string; color: string }[];
}

function FieldError({ id, message }: { id?: string; message: string }) {
  return (
    <p id={id} className="text-xs text-destructive mt-1 slide-up">
      {message}
    </p>
  );
}

function FieldLabel({
  children,
  htmlFor,
}: { children: React.ReactNode; htmlFor?: string }) {
  return (
    <Label
      htmlFor={htmlFor}
      className="text-xs font-bold text-muted-foreground mb-1.5 block"
    >
      {children}
    </Label>
  );
}

export function BudgetForm({
  onSubmit,
  onCancel,
  isPending = false,
  initial,
  others = [],
}: BudgetFormProps) {
  const [name, setName] = useState(initial?.name ?? "");
  const [limitDollars, setLimitDollars] = useState(
    initial ? (Number(initial.limitCents) / 100).toFixed(2) : "",
  );
  const [category, setCategory] = useState(initial?.category ?? "");
  // Until one is picked by hand, the colour follows the category.
  const [pickedColor, setPickedColor] = useState(initial?.color ?? null);
  const color =
    pickedColor ??
    suggestColor(
      category,
      others.map((o) => o.color),
    );
  const [rollover, setRollover] = useState(initial?.rollover ?? false);
  const [errors, setErrors] = useState<
    Partial<Record<"name" | "limit" | "category", string>>
  >({});

  const { data: customCategories = [] } = useCategories();
  const categoryOptions = useMemo(() => {
    const custom = customCategories.map((c) => c.name);
    return [...CATEGORIES, ...custom.filter((c) => !CATEGORIES.includes(c))];
  }, [customCategories]);

  function validate() {
    const errs: typeof errors = {};
    if (!name.trim()) errs.name = "Budget name is required.";
    else if (
      others.some(
        (o) => o.name.trim().toLowerCase() === name.trim().toLowerCase(),
      )
    )
      errs.name = "This month already has a budget with that name.";
    const parsed = Number.parseFloat(limitDollars);
    if (!limitDollars || Number.isNaN(parsed) || parsed <= 0)
      errs.limit = "Enter a positive amount.";
    if (!category) errs.category = "Please select a category.";
    return errs;
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    const errs = validate();
    if (Object.keys(errs).length > 0) {
      setErrors(errs);
      return;
    }
    setErrors({});
    const limitCents = BigInt(
      Math.round(Number.parseFloat(limitDollars) * 100),
    );
    await onSubmit({
      name: name.trim(),
      limitCents,
      category,
      color,
      rollover,
    });
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-5" noValidate>
      {/* Budget Name */}
      <div>
        <FieldLabel htmlFor="budget-name">Budget Name</FieldLabel>
        <Input
          id="budget-name"
          placeholder="e.g. Grocery Fund"
          value={name}
          onChange={(e) => setName(e.target.value)}
          disabled={isPending}
          aria-invalid={!!errors.name}
          aria-describedby={errors.name ? "budget-name-error" : undefined}
          className={`input-focus h-10 ${errors.name ? "border-destructive focus:border-destructive focus:ring-destructive/15" : ""}`}
        />
        {errors.name && (
          <FieldError id="budget-name-error" message={errors.name} />
        )}
      </div>

      {/* Monthly Limit */}
      <div>
        <FieldLabel htmlFor="budget-limit">Monthly Limit</FieldLabel>
        <div className="relative">
          <div className="absolute left-3 top-1/2 -translate-y-1/2 flex items-center pointer-events-none">
            <span className="text-muted-foreground text-sm font-mono font-medium">
              N$
            </span>
          </div>
          <Input
            id="budget-limit"
            type="number"
            min="0.01"
            step="0.01"
            placeholder="0.00"
            value={limitDollars}
            onChange={(e) => setLimitDollars(e.target.value)}
            disabled={isPending}
            className={`pl-10 input-focus h-10 font-mono ${errors.limit ? "border-destructive focus:border-destructive focus:ring-destructive/15" : ""}`}
            aria-invalid={!!errors.limit}
            aria-describedby={errors.limit ? "budget-limit-error" : undefined}
          />
        </div>
        {errors.limit && (
          <FieldError id="budget-limit-error" message={errors.limit} />
        )}
      </div>

      {/* Category */}
      <div>
        <FieldLabel>Category</FieldLabel>
        <Select
          value={category}
          onValueChange={setCategory}
          disabled={isPending}
        >
          <SelectTrigger
            aria-invalid={!!errors.category}
            aria-describedby={
              errors.category ? "budget-category-error" : undefined
            }
            className={`input-focus h-10 ${errors.category ? "border-destructive" : ""}`}
          >
            <SelectValue placeholder="Select a category" />
          </SelectTrigger>
          <SelectContent className="shadow-premium">
            {categoryOptions.map((cat) => (
              <SelectItem key={cat} value={cat}>
                {cat}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {errors.category && (
          <FieldError id="budget-category-error" message={errors.category} />
        )}
      </div>

      {/* Color */}
      <div>
        <FieldLabel>Colour</FieldLabel>
        <div
          className="flex flex-wrap gap-2.5 p-3 rounded-xl bg-muted/40 border border-border"
          aria-label="Budget colour"
        >
          {BUDGET_COLORS.map((c) => (
            <button
              key={c}
              type="button"
              aria-pressed={color.toUpperCase() === c}
              onClick={() => setPickedColor(c)}
              disabled={isPending}
              className={`w-8 h-8 rounded-full transition-spring focus-visible-ring ${
                color.toUpperCase() === c
                  ? "ring-2 ring-offset-2 ring-foreground/60 scale-110"
                  : "hover:scale-110 hover:ring-2 hover:ring-offset-1 hover:ring-foreground/30"
              }`}
              style={{ backgroundColor: c }}
              aria-label={`Colour ${BUDGET_COLORS.indexOf(c) + 1}`}
            />
          ))}
        </div>
      </div>

      {/* Rollover */}
      <div className="flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl bg-muted/40 border border-border/60">
        <div className="min-w-0">
          <p className="text-sm font-medium text-foreground">
            Roll over unused amount
          </p>
          <p className="text-xs text-muted-foreground mt-0.5">
            Next month's limit gets a boost from what's left of this one.
          </p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={rollover}
          aria-label="Roll over unused amount to next month"
          onClick={() => setRollover((r) => !r)}
          disabled={isPending}
          className={`relative flex-shrink-0 w-10 h-6 rounded-full transition-colors duration-150 ${
            rollover ? "bg-primary" : "bg-muted-foreground/25"
          }`}
        >
          <span
            className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow-sm transition-transform duration-150 ${
              rollover ? "translate-x-4" : ""
            }`}
          />
        </button>
      </div>

      {/* Actions */}
      <div className="flex justify-end gap-3 pt-1">
        <Button
          type="button"
          variant="outline"
          onClick={onCancel}
          disabled={isPending}
          className="button-hover"
        >
          Cancel
        </Button>
        <Button
          type="submit"
          disabled={isPending}
          className="button-hover shadow-elevated min-w-[110px]"
        >
          {isPending ? (
            <>
              <Spinner className="w-4 h-4 mr-2" />
              Saving…
            </>
          ) : initial ? (
            "Save changes"
          ) : (
            "Add budget"
          )}
        </Button>
      </div>
    </form>
  );
}
