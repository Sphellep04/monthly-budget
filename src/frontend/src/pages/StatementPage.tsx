import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Spinner } from "@/components/ui/spinner";
import { cn } from "@/lib/utils";
import { CaretDownIcon } from "@phosphor-icons/react";
import { Link, useNavigate } from "@tanstack/react-router";
import { type ChangeEvent, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { ArtTile, PageTitle } from "../components/Art";
import { FindingRow, MonthReview } from "../components/MonthReview";
import {
  useCategories,
  useCategoryRules,
  useGetExpensesInRange,
  useImportStatement,
  useIncomeInRange,
  useLearnCategoryRule,
  useSavingsDeposits,
  useSavingsGoals,
} from "../hooks/useBudget";
import {
  type Statement,
  StatementError,
  type StatementLine,
  parseFnbStatement,
  statementFacts,
} from "../lib/bankStatement";
import { artFor, suggestColor } from "../lib/categoryStyle";
import type { Finding } from "../lib/coach";
import { ordinal } from "../lib/coach";
import { parseExpensesCsv } from "../lib/csvImport";
import { shiftDays, toLocalISODate } from "../lib/localDate";
import { parseExpensesOfx } from "../lib/ofxImport";
import { monthOf, monthRange } from "../lib/payMonth";
import { PdfPasswordError, readPdf } from "../lib/readPdf";
import { daysInclusive } from "../lib/report";
import { activePlan } from "../lib/savingsPlan";
import {
  clearHandedOver,
  handedOver,
  readScreenshots,
  screenshotStatement,
} from "../lib/screenshot";
import {
  type SortedLine,
  ruleKeyword,
  sortStatement,
} from "../lib/statementSort";
import {
  CATEGORIES,
  UNPLANNED_CATEGORY,
  formatCents,
  formatMoney,
  getMonthName,
} from "../types";

/** CSV and OFX files only give the money going out, with no balances. */
function fromRows(text: string, isOfx: boolean): Statement {
  const { rows, errors } = isOfx
    ? parseExpensesOfx(text)
    : parseExpensesCsv(text);
  if (rows.length === 0) {
    throw new StatementError(
      errors[0] ?? "No transactions were found in this file.",
    );
  }
  const dates = rows.map((r) => r.date).sort();
  return {
    start: dates[0],
    end: dates[dates.length - 1],
    openingCents: null,
    closingCents: null,
    addsUp: false,
    lines: rows.map(
      (r): StatementLine => ({
        posted: r.date,
        date: r.date,
        label: r.notes || "Card purchase",
        kind: "purchase",
        direction: "out",
        amountCents: r.amountCents,
        balanceCents: null,
        chargeCents: 0n,
      }),
    ),
  };
}

const shortDate = (date: string) =>
  `${Number(date.slice(8))} ${getMonthName(Number(date.slice(5, 7))).slice(0, 3)}`;
const sum = (lines: StatementLine[]) =>
  lines.reduce((s, l) => s + l.amountCents, 0n);
const plural = (n: number, word: string) => `${n} ${word}${n !== 1 ? "s" : ""}`;

const CHARGE_NAMES: Partial<Record<StatementLine["kind"], string>> = {
  person: "sending money",
  cash: "drawing cash",
  airtime: "buying airtime",
};

/** Things only the statement shows, because the app doesn't keep balances. */
function statementFindings(statement: Statement): Finding[] {
  const { lowest, charges, chargesCents, cardIsFree } =
    statementFacts(statement);
  const findings: Finding[] = [];
  if (lowest && lowest.cents < 20_000n) {
    const day = `${ordinal(Number(lowest.date.slice(8)))} of ${getMonthName(Number(lowest.date.slice(5, 7)))}`;
    findings.push({
      id: "lowest",
      tone: "fix",
      title:
        lowest.cents < 0n
          ? `You were ${formatMoney(-lowest.cents)} overdrawn`
          : `You were down to ${formatMoney(lowest.cents)}`,
      detail: `That was on the ${day}.`,
      tip: "Leave a small amount in the account that you don't touch, so the end of the month isn't this tight.",
      art: "cal",
    });
  }
  if (chargesCents > 0n) {
    const count = charges.reduce((n, c) => n + c.count, 0);
    findings.push({
      id: "charges",
      tone: "watch",
      title: `${formatMoney(chargesCents)} in charges is building up`,
      detail: `${plural(count, "transaction")} had a charge: ${charges
        .map(
          (c) =>
            `${formatMoney(c.cents)} for ${CHARGE_NAMES[c.kind] ?? "other payments"}`,
        )
        .join(
          ", ",
        )}. The bank takes it with next month's fees, so it isn't added now.`,
      tip: cardIsFree
        ? "Paying by card had no charge, so use it instead of cash where you can."
        : undefined,
      art: "receipt",
    });
  }
  return findings;
}

export function StatementPage() {
  const navigate = useNavigate();
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [locked, setLocked] = useState<{ data: ArrayBuffer } | null>(null);
  const [password, setPassword] = useState("");
  const [statement, setStatement] = useState<Statement | null>(handedOver);
  useEffect(clearHandedOver, []);
  const [lines, setLines] = useState<SortedLine[] | null>(null);
  const [learned, setLearned] = useState<Map<string, string>>(new Map());
  const [open, setOpen] = useState<string | null>(UNPLANNED_CATEGORY);
  const [saved, setSaved] = useState(0);
  const depositIds = useRef(new Map<number, string>());

  const { data: custom = [] } = useCategories();
  const rules = useCategoryRules();
  // Whole months, as a recurring bill may sit earlier than its payment.
  const first = monthOf(statement?.start ?? toLocalISODate());
  const start = statement
    ? shiftDays(monthRange(first.year, first.month).start, -8)
    : "";
  const end = statement ? shiftDays(statement.end, 31) : "";
  const expenses = useGetExpensesInRange(start, end, !!statement && !lines);
  const incomes = useIncomeInRange(start, end, !!statement && !lines);
  const goals = useSavingsGoals();
  const plan = activePlan(goals.data ?? []);
  const deposits = useSavingsDeposits(plan?.id);
  const importStatement = useImportStatement();
  const learnRule = useLearnCategoryRule();

  // Sort once everything it's checked against has arrived.
  useEffect(() => {
    if (!statement || lines || !rules.data) return;
    if (!expenses.data || !incomes.data || !goals.data) return;
    if (plan && !deposits.data) return;
    if (expenses.isPlaceholderData || incomes.isPlaceholderData) return;
    if (expenses.isFetching || incomes.isFetching) return;
    // Goals may still be the copy kept on the device.
    if (goals.isFetching || deposits.isFetching) return;
    setLines(
      sortStatement(
        statement.lines,
        rules.data,
        expenses.data,
        incomes.data,
        plan && deposits.data ? { plan, deposits: deposits.data } : null,
      ),
    );
  }, [
    statement,
    lines,
    rules.data,
    expenses.data,
    incomes.data,
    goals.data,
    plan,
    deposits.data,
    expenses.isPlaceholderData,
    incomes.isPlaceholderData,
    expenses.isFetching,
    incomes.isFetching,
    goals.isFetching,
    deposits.isFetching,
  ]);

  const categories = useMemo(
    () => [
      ...new Set([
        UNPLANNED_CATEGORY,
        ...CATEGORIES,
        ...custom.map((c) => c.name),
      ]),
    ],
    [custom],
  );

  /** Moves between own accounts, which count towards the savings plan. */
  const isSaving = (l: SortedLine) => !!plan && l.kind === "transfer";

  /** The same id on every try, so a retry can't add a deposit twice. */
  function depositId(line: number): string {
    const id = depositIds.current.get(line) ?? crypto.randomUUID();
    depositIds.current.set(line, id);
    return id;
  }

  function reset() {
    depositIds.current.clear();
    setStatement(null);
    setLines(null);
    setLocked(null);
    setPassword("");
    setError(null);
    setLearned(new Map());
    setOpen(UNPLANNED_CATEGORY);
    setSaved(0);
  }

  async function read(data: ArrayBuffer, pass?: string) {
    setBusy(true);
    setError(null);
    try {
      setStatement(parseFnbStatement(await readPdf(data, pass)));
      setLocked(null);
      setPassword("");
    } catch (e) {
      if (e instanceof PdfPasswordError) {
        setLocked({ data });
        if (e.wrong) setError("That password didn't open it. Try again.");
      } else {
        setLocked(null);
        setError(
          e instanceof StatementError
            ? e.message
            : "Couldn't open that file. Check your connection, then download the statement again.",
        );
      }
    } finally {
      setBusy(false);
    }
  }

  async function handleFile(e: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
    const file = files[0];
    if (!file) return;
    reset();
    const pictures = files.filter((f) => f.type.startsWith("image/"));
    if (pictures.length > 0) {
      setBusy(true);
      try {
        const { openReader } = await import("../lib/readImage");
        const reader = await openReader();
        const found = await readScreenshots(reader, pictures).finally(
          reader.close,
        );
        if (found.length > 0) setStatement(screenshotStatement(found));
        else
          setError(
            "No transactions could be read. Use a screenshot of the list in your FNB app, with the name, date and amount showing.",
          );
      } catch {
        setError(
          "The picture reader couldn't start. Close the app fully, open it again and try once more.",
        );
      } finally {
        setBusy(false);
      }
      return;
    }
    if (/\.(csv|ofx|qfx)$/i.test(file.name)) {
      try {
        setStatement(fromRows(await file.text(), !/\.csv$/i.test(file.name)));
      } catch (err) {
        setError(
          err instanceof StatementError
            ? err.message
            : "Couldn't read that file.",
        );
      }
      return;
    }
    await read(await file.arrayBuffer());
  }

  /** Moves a line, and every other line from the same shop or person. */
  function moveTo(line: SortedLine, category: string) {
    const keyword = ruleKeyword(line);
    setLines(
      (all) =>
        all?.map((l) =>
          l.id === line.id ||
          (keyword &&
            l.direction === "out" &&
            l.kind === line.kind &&
            ruleKeyword(l) === keyword)
            ? { ...l, category }
            : l,
        ) ?? null,
    );
    if (keyword) setLearned((m) => new Map(m).set(keyword, category));
  }

  function toggle(id: number) {
    setLines(
      (all) =>
        all?.map((l) => (l.id === id ? { ...l, include: !l.include } : l)) ??
        null,
    );
  }

  async function handleSave() {
    const ticked = lines?.filter((l) => l.include) ?? [];
    const moves = ticked.filter(isSaving);
    const chosen = ticked.filter((l) => !isSaving(l));
    try {
      await importStatement.mutateAsync({
        expenses: chosen.filter((l) => l.direction === "out"),
        corrections: chosen.flatMap(({ corrects, ...l }) =>
          corrects
            ? [
                {
                  id: corrects.id,
                  input: {
                    source: corrects.source,
                    notes: corrects.notes,
                    amountCents: l.amountCents,
                    // A repeating one is found again by its date.
                    date:
                      corrects.recurringIncomeId != null
                        ? corrects.date
                        : l.date,
                  },
                },
              ]
            : [],
        ),
        incomes: chosen
          .filter((l) => l.direction === "in" && !l.corrects)
          .map((l) => ({
            source: l.label,
            amountCents: l.amountCents,
            date: l.date,
          })),
        deposits: plan
          ? moves.map((l) => ({
              id: depositId(l.id),
              goalId: plan.id,
              date: l.date,
              amountCents:
                l.direction === "out" ? l.amountCents : -l.amountCents,
            }))
          : [],
      });
    } catch {
      toast.error("Couldn't save the statement", {
        description:
          "Check your connection, then choose the file again. Anything already saved is skipped.",
      });
      return;
    }
    for (const [keyword, category] of learned) {
      if (category !== UNPLANNED_CATEGORY)
        learnRule.mutate({ keyword, category });
    }
    if (statement?.fromPicture) {
      toast.success(`${plural(ticked.length, "transaction")} added`);
      navigate({ to: "/" });
      return;
    }
    setSaved(ticked.length);
    window.scrollTo({ top: 0 });
  }

  const picker = (
    <input
      ref={inputRef}
      type="file"
      aria-label="Bank statement file"
      multiple
      accept=".pdf,.csv,.ofx,.qfx,application/pdf,text/csv,image/*"
      className="hidden"
      onChange={handleFile}
    />
  );
  const shell = "max-w-3xl mx-auto p-4 md:p-6 space-y-6 page-enter";

  // ── Saved: what the month says ──
  if (statement && saved > 0) {
    const { year, month } = monthOf(
      shiftDays(statement.start, Math.floor(daysInclusive(statement) / 2)),
    );
    const extra = statementFindings(statement);
    return (
      <div className={shell}>
        <PageTitle
          title={`${getMonthName(month)} review`}
          sub={`${plural(saved, "transaction")} added`}
          art="idea"
        />
        {extra.length > 0 && (
          <section>
            <h2 className="font-display text-xl font-bold tracking-tight mb-3">
              From your statement
            </h2>
            <ul className="rounded-3xl border border-border bg-card divide-y divide-border">
              {extra.map((f) => (
                <FindingRow key={f.id} finding={f} />
              ))}
            </ul>
          </section>
        )}
        <MonthReview year={year} month={month} />
        <div className="flex gap-3">
          <Button
            variant="outline"
            className="h-12 flex-1 rounded-2xl text-base"
            onClick={reset}
          >
            Add another
          </Button>
          <Button asChild className="h-12 flex-1 rounded-2xl text-base">
            <Link to="/reports">Open report</Link>
          </Button>
        </div>
      </div>
    );
  }

  // ── Choose a file ──
  if (!statement || !lines) {
    const loadFailed =
      !!statement &&
      [expenses, incomes, rules, goals, deposits].some((q) => q.isError);
    return (
      <div className={shell}>
        <PageTitle
          title="Bank statement"
          sub="Fill in a whole month at once"
          art="receipt"
        />
        {picker}
        {loadFailed ? (
          <div className="rounded-3xl border border-border bg-card p-5 space-y-3">
            <p className="text-base">
              Couldn't check what's already in the app. You need to be online to
              add a statement.
            </p>
            <Button
              className="h-11 rounded-2xl"
              onClick={() => {
                expenses.refetch();
                incomes.refetch();
                rules.refetch();
                goals.refetch();
                if (plan) deposits.refetch();
              }}
            >
              Try again
            </Button>
          </div>
        ) : locked && !busy ? (
          <form
            className="rounded-3xl border border-border bg-card p-5 space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              read(locked.data, password);
            }}
          >
            <label htmlFor="pdf-password" className="block text-base">
              This statement has a password. Banks often use your ID number.
              It's only used to open the file and isn't saved.
            </label>
            <Input
              id="pdf-password"
              type="password"
              autoComplete="off"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="h-12 text-base"
            />
            <Button
              type="submit"
              disabled={!password}
              className="h-12 w-full rounded-2xl text-base"
            >
              Open statement
            </Button>
          </form>
        ) : (
          <button
            type="button"
            disabled={busy || !!statement}
            onClick={() => inputRef.current?.click()}
            className="w-full rounded-3xl border-2 border-dashed border-border bg-card px-5 py-12 flex flex-col items-center gap-2 text-center hover:border-primary/50 transition-colors"
          >
            {busy || statement ? (
              <>
                <Spinner className="w-6 h-6" />
                <span className="text-base">Reading your statement…</span>
              </>
            ) : (
              <>
                <span className="font-display text-xl font-bold">
                  Choose a statement or screenshots
                </span>
                <span className="text-base text-muted-foreground">
                  FNB PDF, screenshots of the list in your FNB app, or CSV and
                  OFX from any bank
                </span>
              </>
            )}
          </button>
        )}
        {error && (
          <p role="alert" className="text-base text-destructive">
            {error}
          </p>
        )}
        <p className="text-base text-muted-foreground">
          The file or picture is read on this device. It isn't uploaded or kept.
          Only the transactions you choose are saved to your account, without
          your account or card number.
        </p>
      </div>
    );
  }

  // ── Check and save ──
  const chosen = lines.filter((l) => l.include);
  const savings = lines.filter((l) => isSaving(l) && !l.duplicate);
  const out = lines.filter(
    (l) => l.direction === "out" && !l.duplicate && !isSaving(l),
  );
  const groups = categories
    .map((name) => ({ name, lines: out.filter((l) => l.category === name) }))
    .filter((g) => g.lines.length > 0)
    .sort((a, b) =>
      a.name === UNPLANNED_CATEGORY
        ? -1
        : b.name === UNPLANNED_CATEGORY
          ? 1
          : Number(sum(b.lines) - sum(a.lines)),
    );
  const incomeLines = lines.filter(
    (l) => l.direction === "in" && !l.duplicate && !isSaving(l),
  );
  const duplicates = lines.filter((l) => l.duplicate);
  const toSort = out.filter((l) => l.category === UNPLANNED_CATEGORY).length;

  const renderLine = (l: SortedLine) => (
    <li key={l.id} className="px-4 py-3">
      <div className="flex items-center gap-3">
        <input
          type="checkbox"
          checked={l.include}
          onChange={() => toggle(l.id)}
          aria-label={`Add ${l.label}, ${formatCents(l.amountCents)}`}
          className="h-6 w-6 shrink-0 accent-primary"
        />
        <span className={cn("min-w-0 flex-1", !l.include && "opacity-60")}>
          <span className="block text-base truncate">{l.label}</span>
          <span className="block text-sm text-muted-foreground">
            {shortDate(l.date)}
            {isSaving(l) && l.direction === "in" && ", taken out"}
            {l.corrects &&
              `. You had ${formatMoney(l.corrects.amountCents)} for this, so it will be corrected.`}
          </span>
        </span>
        <span
          className={cn(
            "text-base font-semibold tabular-nums shrink-0",
            !l.include && "line-through opacity-60",
          )}
        >
          {formatCents(l.amountCents)}
        </span>
      </div>
      {l.direction === "out" && !l.duplicate && !isSaving(l) && (
        <select
          value={l.category}
          onChange={(e) => moveTo(l, e.target.value)}
          aria-label={`Category for ${l.label}`}
          className="mt-2 ml-9 h-10 w-[calc(100%-2.25rem)] rounded-xl border border-border bg-background px-3 text-base text-foreground"
        >
          {categories.map((c) => (
            <option key={c} value={c}>
              {c === UNPLANNED_CATEGORY ? "Choose a category" : c}
            </option>
          ))}
        </select>
      )}
    </li>
  );

  const renderGroup = (
    key: string,
    title: string,
    list: SortedLine[],
    tile: React.ReactNode,
  ) => (
    <li key={key}>
      <button
        type="button"
        aria-expanded={open === key}
        onClick={() => setOpen(open === key ? null : key)}
        className="flex w-full items-center gap-2.5 min-[380px]:gap-3 px-3 min-[380px]:px-4 py-3 text-left"
      >
        {tile}
        <span className="min-w-0 flex-1">
          <span className="block text-base font-semibold">{title}</span>
          <span className="block text-sm text-muted-foreground">
            {plural(list.length, "item")}
          </span>
        </span>
        <span className="text-base font-bold tabular-nums">
          {key === "duplicates"
            ? ""
            : formatMoney(Math.round(Number(sum(list)) / 100) * 100)}
        </span>
        <CaretDownIcon
          weight="bold"
          className={cn(
            "w-4 h-4 shrink-0 text-muted-foreground transition-transform",
            open === key && "rotate-180",
          )}
        />
      </button>
      {open === key && (
        <ul className="border-t border-border divide-y divide-border bg-muted/30">
          {list.map(renderLine)}
        </ul>
      )}
    </li>
  );

  return (
    <div className={shell}>
      <PageTitle
        title="Check and save"
        sub={`${shortDate(statement.start)} to ${shortDate(statement.end)} ${statement.end.slice(0, 4)}`}
        art="receipt"
      />
      {picker}

      <div className="rounded-3xl border border-border bg-card p-5">
        <div className="grid grid-cols-2 gap-4">
          {[
            ["Money in", lines.filter((l) => l.direction === "in")] as const,
            ["Money out", lines.filter((l) => l.direction === "out")] as const,
          ].map(([label, list]) => (
            <div key={label}>
              <p className="text-base text-muted-foreground">{label}</p>
              <p className="font-display text-lg min-[380px]:text-2xl font-bold tabular-nums tracking-tight">
                {formatMoney(sum(list))}
              </p>
            </div>
          ))}
        </div>
        {statement.fromPicture && (
          <p className="text-base mt-3 text-muted-foreground">
            {plural(statement.lines.length, "transaction")} read from your
            picture. Compare the amounts, as pictures can be misread.
          </p>
        )}
        {statement.closingCents !== null && (
          <p
            className={cn(
              "text-base mt-3",
              statement.addsUp ? "text-muted-foreground" : "text-destructive",
            )}
          >
            {statement.addsUp
              ? `All ${statement.lines.length} transactions were read, and they add up to your closing balance.`
              : "These don't add up to your closing balance, so a line may be missing. Compare the list with your statement."}
          </p>
        )}
      </div>

      {out.length > 0 && (
        <section>
          <h2 className="font-display text-xl font-bold tracking-tight">
            Money out
          </h2>
          <p className="text-base text-muted-foreground mt-1 mb-3">
            {toSort > 0
              ? `${toSort} need${toSort === 1 ? "s" : ""} a category. Pick one and it's remembered for next time.`
              : "Everything has a category. Tap a group to check or move something."}
          </p>
          <ul className="rounded-3xl border border-border bg-card divide-y divide-border overflow-hidden">
            {groups.map((g) =>
              renderGroup(
                g.name,
                g.name === UNPLANNED_CATEGORY ? "To sort" : g.name,
                g.lines,
                <ArtTile
                  name={artFor(g.name, g.name)}
                  color={suggestColor(g.name)}
                  className="w-12 h-12"
                />,
              ),
            )}
          </ul>
        </section>
      )}

      {plan && savings.length > 0 && (
        <section>
          <h2 className="font-display text-xl font-bold tracking-tight">
            Between your accounts
          </h2>
          <p className="text-base text-muted-foreground mt-1 mb-3">
            Tick the ones that went to or from {plan.name}. They don't count as
            spending.
          </p>
          <ul className="rounded-3xl border border-border bg-card divide-y divide-border overflow-hidden">
            {savings.map(renderLine)}
          </ul>
        </section>
      )}

      {(incomeLines.length > 0 || duplicates.length > 0) && (
        <section>
          <h2 className="font-display text-xl font-bold tracking-tight mb-3">
            Everything else
          </h2>
          <ul className="rounded-3xl border border-border bg-card divide-y divide-border overflow-hidden">
            {incomeLines.length > 0 &&
              renderGroup(
                "in",
                "Money in",
                incomeLines,
                <ArtTile name="coins" className="w-12 h-12" />,
              )}
            {duplicates.length > 0 &&
              renderGroup(
                "duplicates",
                "Already in the app",
                duplicates,
                <ArtTile name="note" className="w-12 h-12" />,
              )}
          </ul>
        </section>
      )}

      <div className="space-y-3">
        <Button
          onClick={handleSave}
          disabled={chosen.length === 0 || importStatement.isPending}
          className="h-12 w-full rounded-2xl text-base"
        >
          {importStatement.isPending
            ? "Saving…"
            : chosen.length === 0
              ? "Nothing new to add"
              : `Add ${plural(chosen.length, "transaction")}`}
        </Button>
        <Button
          variant="ghost"
          onClick={() => inputRef.current?.click()}
          disabled={importStatement.isPending}
          className="h-11 w-full rounded-2xl text-base"
        >
          Choose a different file
        </Button>
      </div>
    </div>
  );
}
