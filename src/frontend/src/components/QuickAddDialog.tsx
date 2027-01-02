import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Link, useNavigate } from "@tanstack/react-router";
import {
  type ChangeEvent,
  type ClipboardEvent,
  useMemo,
  useRef,
  useState,
} from "react";
import { toast } from "sonner";
import { useAuth } from "../hooks/useAuth";
import {
  useAddExpense,
  useBudgets,
  useCategories,
  useCategoryRules,
  useCreateBudget,
  useLearnCategoryRule,
} from "../hooks/useBudget";
import { extractKeyword, suggestCategory } from "../lib/autoCategorize";
import { suggestColor } from "../lib/categoryStyle";
import { toLocalISODate } from "../lib/localDate";
import { monthOf } from "../lib/payMonth";
import type { Reader } from "../lib/readImage";
import { categoryFor } from "../lib/statementSort";
import { parseTransactionText } from "../lib/transactionParser";
import type { Expense } from "../types";
import { CATEGORIES, UNPLANNED_CATEGORY } from "../types";
import { ExpenseEditDialog } from "./ExpenseEditDialog";
import {
  AlreadyAdded,
  type Receipt,
  ReceiptCapture,
  finishedItems,
  receiptMessage,
  uploadReceipt,
} from "./ReceiptCapture";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

function todayIso(): string {
  return toLocalISODate();
}

export function QuickAddDialog({ open, onOpenChange }: Props) {
  const [mode, setMode] = useState<"text" | "image">("image");
  const [receipt, setReceipt] = useState<Receipt | null>(null);
  const [receiptNote, setReceiptNote] = useState("");
  const [attachTo, setAttachTo] = useState<Expense | null>(null);
  const [rawText, setRawText] = useState("");
  const [ocrBusy, setOcrBusy] = useState(false);
  const [ocrError, setOcrError] = useState<string | null>(null);
  const { userId } = useAuth();
  const navigate = useNavigate();
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [amountStr, setAmountStr] = useState("");
  const [date, setDate] = useState(todayIso());
  const [merchant, setMerchant] = useState("");
  const [category, setCategory] = useState("");
  const [newBudgetLimitStr, setNewBudgetLimitStr] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const { data: customCategories = [] } = useCategories();
  const { data: categoryRules = [] } = useCategoryRules();
  const { year: targetYear, month: targetMonth } = monthOf(date || todayIso());
  const { data: monthBudgets = [] } = useBudgets(targetYear, targetMonth);
  const createBudget = useCreateBudget();
  const addExpense = useAddExpense();
  const learnRule = useLearnCategoryRule();

  const allCategories = useMemo(
    () => [...CATEGORIES, ...customCategories.map((c) => c.name)],
    [customCategories],
  );

  const matchingBudget = useMemo(
    () => monthBudgets.find((b) => b.category === category),
    [monthBudgets, category],
  );

  function applyParsed(text: string) {
    const parsed = parseTransactionText(text);
    if (parsed.amountCents != null) {
      setAmountStr((Number(parsed.amountCents) / 100).toFixed(2));
    }
    if (parsed.date) setDate(parsed.date);
    if (parsed.merchant) setMerchant(parsed.merchant);

    const suggestion = suggestCategory(parsed.merchant ?? text, categoryRules);
    if (suggestion) setCategory(suggestion.category);
  }

  function handleTextChange(value: string) {
    setRawText(value);
    if (value.trim()) applyParsed(value);
  }

  async function readPictures(files: File[]) {
    setOcrBusy(true);
    setOcrError(null);
    setReceipt(null);
    let reader: Reader | undefined;
    try {
      const [image, screenshot, { readReceipt }, { looksLikeReceipt }] =
        await Promise.all([
          import("../lib/readImage"),
          import("../lib/screenshot"),
          import("../lib/readReceipt"),
          import("../lib/receiptText"),
        ]);
      reader = await image.openReader();

      if (await image.isScreenshot(files[0])) {
        const lines = await screenshot.readScreenshots(reader, files);
        if (lines.length > 1) {
          screenshot.handOver(screenshot.screenshotStatement(lines));
          handleClose(false);
          navigate({ to: "/statement" });
          return;
        }
        const [only] = lines;
        if (only?.direction === "out") {
          setRawText(only.label);
          setAmountStr((Number(only.amountCents) / 100).toFixed(2));
          setDate(only.date);
          setMerchant(only.label);
          setCategory(categoryFor(only, categoryRules));
          return;
        }
      }

      const reading = await readReceipt(reader, files);
      if (!looksLikeReceipt(reading.texts)) {
        const text = reading.texts[reading.texts.length - 1];
        setRawText(text);
        applyParsed(text);
        return;
      }
      if (!reading.totalCents) {
        setOcrError(
          "The total couldn't be read. Lay the slip flat in good light, with nothing over the total, and try again.",
        );
        return;
      }
      setReceipt({ file: reading.file, items: reading.items });
      setReceiptNote(receiptMessage(reading));
      setAmountStr((reading.totalCents / 100).toFixed(2));
      if (reading.date) setDate(reading.date);
      if (reading.shop) {
        setMerchant(reading.shop);
        const suggestion = suggestCategory(reading.shop, categoryRules);
        if (suggestion) setCategory(suggestion.category);
      }
    } catch (e) {
      console.error(e);
      setOcrError(
        "The picture reader couldn't start. Close the app fully, open it again and try once more.",
      );
    } finally {
      await reader?.close();
      setOcrBusy(false);
    }
  }

  function handleFileChange(e: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (files.length > 0) readPictures(files);
  }

  function handlePaste(e: ClipboardEvent<HTMLDivElement>) {
    const item = Array.from(e.clipboardData.items).find((i) =>
      i.type.startsWith("image/"),
    );
    const file = item?.getAsFile();
    if (file) {
      e.preventDefault();
      readPictures([file]);
    }
  }

  function reset() {
    setMode("image");
    setReceipt(null);
    setAttachTo(null);
    setRawText("");
    setOcrError(null);
    setAmountStr("");
    setDate(todayIso());
    setMerchant("");
    setCategory("");
    setNewBudgetLimitStr("");
  }

  function handleClose(v: boolean) {
    if (!v) reset();
    onOpenChange(v);
  }

  async function handleSubmit() {
    const amount = Number.parseFloat(amountStr);
    if (!amountStr || Number.isNaN(amount) || amount <= 0) {
      toast.error("Enter a valid amount.");
      return;
    }
    if (!category) {
      toast.error("Pick a category.");
      return;
    }

    setSubmitting(true);
    try {
      let budgetId = matchingBudget?.id;

      if (!budgetId) {
        let limitCents = 0n;
        if (category !== UNPLANNED_CATEGORY) {
          const limit = Number.parseFloat(newBudgetLimitStr);
          if (!newBudgetLimitStr || Number.isNaN(limit) || limit <= 0) {
            toast.error(
              `No ${category} budget for this month yet - enter a limit to create one.`,
            );
            setSubmitting(false);
            return;
          }
          limitCents = BigInt(Math.round(limit * 100));
        }
        const created = await createBudget.mutateAsync({
          name: category,
          limitCents,
          color: suggestColor(
            category,
            monthBudgets.map((b) => b.color),
          ),
          category,
          year: BigInt(targetYear),
          month: BigInt(targetMonth),
          rollover: false,
        });
        budgetId = created.id;
      }

      await addExpense.mutateAsync({
        budgetId,
        date,
        amountCents: BigInt(Math.round(amount * 100)),
        notes: merchant.trim() || undefined,
        receiptUrl:
          receipt && userId
            ? await uploadReceipt(userId, receipt.file)
            : undefined,
        items: receipt ? finishedItems(receipt.items) : undefined,
      });

      const keyword = extractKeyword(merchant || rawText);
      if (keyword && category !== UNPLANNED_CATEGORY) {
        learnRule.mutate({ keyword, category });
      }

      toast.success("Expense added", {
        description: `${category}: N$${amountStr}`,
      });
      handleClose(false);
    } catch {
      toast.error("Failed to add expense");
    } finally {
      setSubmitting(false);
    }
  }

  const hasParsedSomething = amountStr || merchant || category;
  const canSubmit = amountStr.trim() !== "" && category !== "";

  const totalCents = Math.round((Number.parseFloat(amountStr) || 0) * 100);

  if (attachTo) {
    return (
      <ExpenseEditDialog
        expense={attachTo}
        newReceipt={receipt}
        onClose={() => handleClose(false)}
      />
    );
  }

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="sm:max-w-lg max-h-[90dvh] overflow-y-auto shadow-premium">
        <DialogHeader>
          <DialogTitle className="font-display text-xl font-bold">
            Quick Add
          </DialogTitle>
          <DialogDescription className="text-sm text-muted-foreground">
            Add a receipt, a screenshot or a bank message, and check what's
            filled in.
          </DialogDescription>
        </DialogHeader>

        <Tabs
          value={mode}
          onValueChange={(v) => setMode(v as "text" | "image")}
        >
          <TabsList className="grid grid-cols-2 w-full">
            <TabsTrigger value="image">Photo</TabsTrigger>
            <TabsTrigger value="text">Paste text</TabsTrigger>
          </TabsList>
        </Tabs>

        <p className="text-sm text-muted-foreground">
          Have a whole month?{" "}
          <Link
            to="/statement"
            onClick={() => handleClose(false)}
            className="font-semibold text-primary hover:underline"
          >
            Add a bank statement
          </Link>
        </p>

        {mode === "text" ? (
          <textarea
            value={rawText}
            onChange={(e) => handleTextChange(e.target.value)}
            placeholder="e.g. FNB: Your acc was debited N$150.00 at SHOPRITE WINDHOEK on 03/09/2026"
            rows={3}
            className="w-full rounded-xl border border-border bg-background px-3 py-2 text-sm input-focus resize-none"
          />
        ) : receipt ? (
          <div>
            <ReceiptCapture
              receipt={receipt}
              totalCents={totalCents}
              onChange={setReceipt}
              note={receiptNote}
            />
            <AlreadyAdded
              totalCents={totalCents}
              date={date || todayIso()}
              onAttach={setAttachTo}
            />
          </div>
        ) : (
          <div
            onPaste={handlePaste}
            className="rounded-xl border border-dashed border-border bg-muted/20 px-4 py-6 flex flex-col items-center gap-2 text-center"
          >
            {ocrBusy ? (
              <>
                <Spinner className="w-5 h-5" />
                <p className="text-base" aria-live="polite">
                  Reading it. This can take half a minute.
                </p>
              </>
            ) : (
              <>
                <Button
                  type="button"
                  variant="outline"
                  className="h-11 rounded-2xl text-base"
                  onClick={() => fileInputRef.current?.click()}
                >
                  Choose photos
                </Button>
                <p className="text-sm text-muted-foreground max-w-xs">
                  A receipt, with its card slip if you like, or screenshots of
                  the list in your FNB app. They're read on this device, and
                  only a receipt is kept.
                </p>
              </>
            )}
            <input
              ref={fileInputRef}
              type="file"
              aria-label="Photos"
              accept="image/*"
              multiple
              className="hidden"
              onChange={handleFileChange}
              tabIndex={-1}
            />
          </div>
        )}
        {ocrError && (
          <p role="alert" className="text-sm text-destructive -mt-2">
            {ocrError}
          </p>
        )}

        <div className="space-y-3 pt-1 border-t border-border/60">
          <p className="text-xs font-bold text-muted-foreground pt-3">
            {hasParsedSomething ? "Review before saving" : "Expense details"}
          </p>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="qa-amount" className="text-xs font-medium">
                Amount
              </Label>
              <div className="relative">
                <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground text-sm font-mono pointer-events-none">
                  N$
                </span>
                <Input
                  id="qa-amount"
                  type="number"
                  step="0.01"
                  min="0.01"
                  value={amountStr}
                  onChange={(e) => setAmountStr(e.target.value)}
                  className="pl-9 font-mono"
                />
              </div>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="qa-date" className="text-xs font-medium">
                Date
              </Label>
              <Input
                id="qa-date"
                type="date"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="font-mono"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="qa-merchant" className="text-xs font-medium">
              Merchant / notes
            </Label>
            <Input
              id="qa-merchant"
              value={merchant}
              onChange={(e) => setMerchant(e.target.value)}
              placeholder="e.g. Shoprite Windhoek"
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <Label className="text-xs font-medium">Category</Label>
              {category !== UNPLANNED_CATEGORY && (
                <button
                  type="button"
                  onClick={() => setCategory(UNPLANNED_CATEGORY)}
                  className="text-xs text-primary hover:underline -m-2 p-2"
                >
                  Not sure? Log as unplanned
                </button>
              )}
            </div>
            <Select value={category} onValueChange={setCategory}>
              <SelectTrigger>
                <SelectValue placeholder="Select a category" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value={UNPLANNED_CATEGORY}>Unplanned</SelectItem>
                {allCategories.map((cat) => (
                  <SelectItem key={cat} value={cat}>
                    {cat}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {category &&
            (matchingBudget ? (
              <p className="text-xs text-muted-foreground">
                Will be added to your{" "}
                <span className="font-semibold text-foreground">
                  {matchingBudget.name}
                </span>{" "}
                budget.
              </p>
            ) : category === UNPLANNED_CATEGORY ? (
              <p className="text-xs text-muted-foreground">
                Logged without a specific category, so it's recorded now without
                slowing you down.
              </p>
            ) : (
              <div className="space-y-1.5 rounded-lg bg-amber-500/8 border border-amber-500/20 px-3 py-2.5">
                <Label
                  htmlFor="qa-new-limit"
                  className="text-xs font-medium text-amber-700 dark:text-amber-400"
                >
                  No {category} budget yet this month - set a limit to create
                  one
                </Label>
                <Input
                  id="qa-new-limit"
                  type="number"
                  step="0.01"
                  min="0.01"
                  placeholder="Monthly limit, e.g. 1500.00"
                  value={newBudgetLimitStr}
                  onChange={(e) => setNewBudgetLimitStr(e.target.value)}
                  className="font-mono h-9"
                />
              </div>
            ))}
        </div>

        <div className="flex gap-3 pt-1">
          <Button
            type="button"
            variant="outline"
            className="flex-1 button-hover"
            onClick={() => handleClose(false)}
            disabled={submitting}
          >
            Cancel
          </Button>
          <Button
            type="button"
            className="flex-1 button-hover shadow-elevated"
            onClick={handleSubmit}
            disabled={!canSubmit || submitting}
          >
            {submitting ? (
              <>
                <Spinner className="w-4 h-4 mr-2" />
                Saving…
              </>
            ) : (
              "Add Expense"
            )}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
