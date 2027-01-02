import { fetchAllPages } from "../lib/fetchAllPages";
import { shiftMonth as shiftMonthBy } from "../lib/monthMath";
import {
  countsFrom,
  currentMonth,
  dayNumber,
  dueDate,
  incomeWindow,
  monthKey,
  monthRange as payMonthRange,
} from "../lib/payMonth";
import {
  billOccurrencesDue,
  recurringAppliesInMonth,
  resolveBudgetForMonth,
  templateAndOlderCopies,
  withoutSupersededTemplates,
} from "../lib/recurring";
import { supabase } from "../lib/supabaseClient";
import type {
  Account,
  AccountInput,
  AccountType,
  BillPayment,
  BillPaymentInput,
  Budget,
  BudgetSummary,
  BudgetTemplate,
  BudgetTemplateCategory,
  BudgetTemplateInput,
  Category,
  CategoryBreakdownPoint,
  CategoryRule,
  CategoryTrendPoint,
  DailySpendingPoint,
  Expense,
  Income,
  IncomeInput,
  MonthlySummary,
  MonthlyTrendPoint,
  Note,
  ReceiptItem,
  RecurringFrequency,
  RecurringIncome,
  RecurringIncomeInput,
  RecurringTemplate,
  RecurringTemplateInput,
  SavingsGoal,
  SavingsGoalInput,
  UpcomingBill,
  UserSettings,
} from "../types";
import type {
  Backend,
  BudgetInput,
  BulkCreateExpensesInput,
  ExpenseInput,
  SplitExpenseInput,
} from "./Backend";

interface AccountRow {
  id: number | string;
  owner: string;
  name: string;
  type: AccountType;
  balance_cents: string;
  interest_rate_bps: number | null;
  minimum_payment_cents: string | null;
  created_at: string;
}

function mapAccount(row: AccountRow): Account {
  return {
    id: BigInt(row.id),
    owner: row.owner,
    name: row.name,
    type: row.type,
    balanceCents: BigInt(row.balance_cents),
    interestRateBps: row.interest_rate_bps,
    minimumPaymentCents:
      row.minimum_payment_cents != null
        ? BigInt(row.minimum_payment_cents)
        : null,
    createdAt: toEpochMs(row.created_at),
  };
}

const RECEIPTS_BUCKET = "receipts";
const SIGNED_URL_TTL_SECONDS = 60 * 60;

function pad(value: number) {
  return String(value).padStart(2, "0");
}

/** `end` is the first day after the month. */
function monthRange(year: bigint, month: bigint) {
  const { start, next } = payMonthRange(Number(year), Number(month));
  return { start, end: next };
}

function toEpochMs(value: string) {
  return BigInt(new Date(value).getTime());
}

async function toSignedReceiptUrl(
  path: string | null,
): Promise<string | undefined> {
  if (!path) return undefined;
  const { data } = await supabase.storage
    .from(RECEIPTS_BUCKET)
    .createSignedUrl(path, SIGNED_URL_TTL_SECONDS);
  return data?.signedUrl ?? undefined;
}

async function toSignedReceiptUrls(
  paths: string[],
): Promise<Map<string, string>> {
  if (paths.length === 0) return new Map();
  const { data } = await supabase.storage
    .from(RECEIPTS_BUCKET)
    .createSignedUrls(paths, SIGNED_URL_TTL_SECONDS);
  const map = new Map<string, string>();
  for (const entry of data ?? []) {
    if (entry.path && entry.signedUrl) {
      map.set(entry.path, entry.signedUrl);
    }
  }
  return map;
}

/** Use for .single() results (e.g. after an insert) where a null row is a real bug. */
function unwrap<T>(result: {
  data: T | null;
  error: { message: string } | null;
}): T {
  if (result.error) {
    throw new Error(result.error.message);
  }
  if (result.data == null) {
    throw new Error("Expected data in Supabase response but got null");
  }
  return result.data;
}

/** Use for .maybeSingle() results, where a null row means "not found", not an error. */
function unwrapNullable<T>(result: {
  data: T | null;
  error: { message: string } | null;
}): T | null {
  if (result.error) {
    throw new Error(result.error.message);
  }
  return result.data;
}

// ─── Row → app-type mapping ────────────────────────────────────────────────

export interface BudgetRow {
  id: number | string;
  owner: string;
  name: string;
  limit_cents: string;
  color: string;
  category: string;
  year: number;
  month: number;
  rollover: boolean;
  created_at: string;
}

function mapBudget(row: BudgetRow): Budget {
  return {
    id: BigInt(row.id),
    owner: row.owner,
    name: row.name,
    limitCents: BigInt(row.limit_cents),
    color: row.color,
    category: row.category,
    year: BigInt(row.year),
    month: BigInt(row.month),
    rollover: row.rollover,
    createdAt: toEpochMs(row.created_at),
  };
}

interface RecurringTemplateRow {
  id: number | string;
  owner: string;
  budget_id: number | string;
  name: string;
  amount_cents: string;
  day_of_month: number;
  frequency: RecurringFrequency;
  anchor_month: number | null;
  notes: string | null;
  created_at: string;
}

function mapRecurringTemplate(row: RecurringTemplateRow): RecurringTemplate {
  return {
    id: BigInt(row.id),
    owner: row.owner,
    budgetId: BigInt(row.budget_id),
    name: row.name,
    amountCents: BigInt(row.amount_cents),
    dayOfMonth: BigInt(row.day_of_month),
    frequency: row.frequency,
    anchorMonth: row.anchor_month != null ? BigInt(row.anchor_month) : null,
    notes: row.notes ?? undefined,
    createdAt: toEpochMs(row.created_at),
  };
}

interface RecurringIncomeRow {
  id: number | string;
  owner: string;
  source: string;
  amount_cents: string;
  day_of_month: number;
  frequency: RecurringFrequency;
  anchor_month: number | null;
  notes: string | null;
  created_at: string;
}

function mapRecurringIncome(row: RecurringIncomeRow): RecurringIncome {
  return {
    id: BigInt(row.id),
    owner: row.owner,
    source: row.source,
    amountCents: BigInt(row.amount_cents),
    dayOfMonth: BigInt(row.day_of_month),
    frequency: row.frequency,
    anchorMonth: row.anchor_month != null ? BigInt(row.anchor_month) : null,
    notes: row.notes ?? undefined,
    createdAt: toEpochMs(row.created_at),
  };
}

export interface ExpenseRow {
  id: number | string;
  budget_id: number | string;
  owner: string;
  date: string;
  amount_cents: string;
  notes: string | null;
  receipt_url: string | null;
  items?: ReceiptItem[] | null;
  recurring_template_id: number | string | null;
  split_group_id: string | null;
  created_at: string;
}

async function mapExpense(row: ExpenseRow): Promise<Expense> {
  return {
    id: BigInt(row.id),
    budgetId: BigInt(row.budget_id),
    owner: row.owner,
    date: row.date,
    amountCents: BigInt(row.amount_cents),
    notes: row.notes ?? undefined,
    receiptUrl: await toSignedReceiptUrl(row.receipt_url),
    items: row.items ?? undefined,
    recurringTemplateId:
      row.recurring_template_id != null
        ? BigInt(row.recurring_template_id)
        : undefined,
    splitGroupId: row.split_group_id ?? undefined,
    createdAt: toEpochMs(row.created_at),
  };
}

async function mapExpenses(rows: ExpenseRow[]): Promise<Expense[]> {
  const paths = rows
    .map((row) => row.receipt_url)
    .filter((path): path is string => !!path);
  const signedUrls = await toSignedReceiptUrls(paths);
  return rows.map((row) => ({
    id: BigInt(row.id),
    budgetId: BigInt(row.budget_id),
    owner: row.owner,
    date: row.date,
    amountCents: BigInt(row.amount_cents),
    notes: row.notes ?? undefined,
    receiptUrl: row.receipt_url ? signedUrls.get(row.receipt_url) : undefined,
    items: row.items ?? undefined,
    recurringTemplateId:
      row.recurring_template_id != null
        ? BigInt(row.recurring_template_id)
        : undefined,
    splitGroupId: row.split_group_id ?? undefined,
    createdAt: toEpochMs(row.created_at),
  }));
}

interface BillPaymentRow {
  id: string;
  owner: string;
  recurring_template_id: string;
  year: number;
  month: number;
  due_day: number;
  paid_date: string | null;
  paid_amount_cents: string | null;
  notes: string | null;
}

function mapBillPayment(row: BillPaymentRow): BillPayment {
  return {
    id: row.id,
    owner: row.owner,
    recurringTemplateId: row.recurring_template_id,
    year: BigInt(row.year),
    month: BigInt(row.month),
    dueDay: BigInt(row.due_day),
    paidDate: row.paid_date ? toEpochMs(row.paid_date) : undefined,
    paidAmountCents:
      row.paid_amount_cents != null ? BigInt(row.paid_amount_cents) : undefined,
    notes: row.notes ?? undefined,
  };
}

export interface IncomeRow {
  id: number | string;
  owner: string;
  source: string;
  amount_cents: string;
  date: string;
  notes: string | null;
  recurring_income_id: number | string | null;
  created_at: string;
}

function mapIncome(row: IncomeRow): Income {
  return {
    id: BigInt(row.id),
    owner: row.owner,
    source: row.source,
    amountCents: BigInt(row.amount_cents),
    date: row.date,
    notes: row.notes ?? undefined,
    recurringIncomeId:
      row.recurring_income_id != null
        ? BigInt(row.recurring_income_id)
        : undefined,
    createdAt: toEpochMs(row.created_at),
  };
}

interface SavingsGoalRow {
  id: string;
  owner: string;
  name: string;
  target_cents: string;
  saved_cents: string;
  target_date: string | null;
  color: string;
  save_percent?: number | string | null;
  start_date?: string | null;
  created_at: string;
  completed_at: string | null;
}

function mapSavingsGoal(row: SavingsGoalRow): SavingsGoal {
  return {
    id: row.id,
    owner: row.owner,
    name: row.name,
    targetCents: BigInt(row.target_cents),
    savedCents: BigInt(row.saved_cents),
    targetDate: row.target_date ?? undefined,
    color: row.color,
    savePercent: row.save_percent ? Number(row.save_percent) : undefined,
    startDate: row.start_date ?? undefined,
    createdAt: toEpochMs(row.created_at),
    completedAt: row.completed_at ? toEpochMs(row.completed_at) : undefined,
  };
}

interface BudgetTemplateCategoryRow {
  id: number | string;
  budget_template_id: string;
  owner: string;
  name: string;
  limit_cents: string;
  color: string;
  category: string;
  sort_order: number;
}

function mapBudgetTemplateCategory(
  row: BudgetTemplateCategoryRow,
): BudgetTemplateCategory {
  return {
    name: row.name,
    limitCents: BigInt(row.limit_cents),
    color: row.color,
    category: row.category,
  };
}

interface BudgetTemplateRow {
  id: string;
  owner: string;
  name: string;
  created_at: string;
}

function mapBudgetTemplate(
  row: BudgetTemplateRow,
  categories: BudgetTemplateCategoryRow[],
): BudgetTemplate {
  return {
    id: row.id,
    owner: row.owner,
    name: row.name,
    createdAt: toEpochMs(row.created_at),
    categories: categories
      .sort((a, b) => a.sort_order - b.sort_order)
      .map(mapBudgetTemplateCategory),
  };
}

interface CategoryRow {
  id: number | string;
  owner: string;
  name: string;
  created_at: string;
}

function mapCategory(row: CategoryRow): Category {
  return {
    id: BigInt(row.id),
    name: row.name,
  };
}

interface CategoryRuleRow {
  id: number | string;
  owner: string;
  keyword: string;
  category: string;
  created_at: string;
}

function mapCategoryRule(row: CategoryRuleRow): CategoryRule {
  return {
    id: BigInt(row.id),
    keyword: row.keyword,
    category: row.category,
  };
}

interface NoteRow {
  id: string;
  owner: string;
  title: string;
  content: string;
  created_at: string;
  updated_at: string;
}

function mapNote(row: NoteRow): Note {
  return {
    id: row.id,
    title: row.title,
    content: row.content,
    createdAt: toEpochMs(row.created_at),
    updatedAt: toEpochMs(row.updated_at),
  };
}

// ─── Aggregation helpers ────────────────────────────────────────────────────

/** Unused amount (floored at 0) from a same-named budget in the previous month. */
function computeRolloverCents(
  budget: Budget,
  previousBudgetRows: BudgetRow[],
  previousExpenseRows: ExpenseRow[],
): bigint {
  if (!budget.rollover) return 0n;
  const prevRow = previousBudgetRows.find((row) => row.name === budget.name);
  if (!prevRow) return 0n;
  const prevSpent = previousExpenseRows
    .filter((row) => BigInt(row.budget_id) === BigInt(prevRow.id))
    .reduce((sum, row) => sum + BigInt(row.amount_cents), 0n);
  const leftover = BigInt(prevRow.limit_cents) - prevSpent;
  return leftover > 0n ? leftover : 0n;
}

export function aggregateMonthlySummary(
  year: bigint,
  month: bigint,
  budgetRows: BudgetRow[],
  expenseRows: ExpenseRow[],
  incomeRows: IncomeRow[],
  previousBudgetRows: BudgetRow[] = [],
  previousExpenseRows: ExpenseRow[] = [],
): MonthlySummary {
  const budgets = budgetRows.map(mapBudget);
  const budgetSummaries: BudgetSummary[] = budgets.map((budget) => {
    const totalSpentCents = expenseRows
      .filter((row) => BigInt(row.budget_id) === budget.id)
      .reduce((sum, row) => sum + BigInt(row.amount_cents), 0n);
    const rolloverCents = computeRolloverCents(
      budget,
      previousBudgetRows,
      previousExpenseRows,
    );
    return {
      budget,
      totalSpentCents,
      remainingCents: budget.limitCents + rolloverCents - totalSpentCents,
      rolloverCents,
    };
  });

  const totalBudgetCents = budgetSummaries.reduce(
    (sum, s) => sum + s.budget.limitCents + s.rolloverCents,
    0n,
  );
  const totalSpentCents = budgetSummaries.reduce(
    (sum, s) => sum + s.totalSpentCents,
    0n,
  );
  const totalIncomeCents = incomeRows.reduce(
    (sum, row) => sum + BigInt(row.amount_cents),
    0n,
  );

  return {
    year,
    month,
    totalBudgetCents,
    totalSpentCents,
    totalIncomeCents,
    budgets: budgetSummaries,
  };
}

/** What was spent on each budget, optionally only up to a day of the month. */
export function spentByBudget(
  budgetRows: Pick<BudgetRow, "id" | "name" | "color">[],
  expenseRows: {
    date: string;
    budget_id: number | string;
    amount_cents: number | string;
  }[],
  throughDay = 31,
): CategoryBreakdownPoint[] {
  const spent = new Map<string, bigint>();
  for (const e of expenseRows) {
    if (dayNumber(e.date) > throughDay) continue;
    const key = String(e.budget_id);
    spent.set(key, (spent.get(key) ?? 0n) + BigInt(e.amount_cents));
  }
  return budgetRows.map((row) => ({
    budgetId: String(row.id),
    name: row.name,
    amountCents: spent.get(String(row.id)) ?? 0n,
    color: row.color,
  }));
}

/** A month's income, with pay that came a few days early. */
async function loadIncomeRows(
  userId: string,
  start: string,
  end: string,
): Promise<IncomeRow[]> {
  const rows = unwrap(
    await supabase
      .from("incomes")
      .select("*")
      .eq("owner", userId)
      .gte("date", incomeWindow(start))
      .lt("date", end),
  ) as IncomeRow[];
  return rows.filter((row) => {
    const from = countsFrom(row);
    return from >= start && from < end;
  });
}

async function computeMonthlySummary(
  userId: string,
  year: bigint,
  month: bigint,
): Promise<MonthlySummary> {
  const { start, end } = monthRange(year, month);

  const budgetRows = unwrap(
    await supabase
      .from("budgets")
      .select("*")
      .eq("owner", userId)
      .eq("year", Number(year))
      .eq("month", Number(month)),
  ) as BudgetRow[];

  const expenseRows = await fetchAllPages<ExpenseRow>((from, to) =>
    supabase
      .from("expenses")
      .select("*", { count: "exact" })
      .eq("owner", userId)
      .gte("date", start)
      .lt("date", end)
      .order("id")
      .range(from, to),
  );

  const incomeRows = await loadIncomeRows(userId, start, end);

  let previousBudgetRows: BudgetRow[] = [];
  let previousExpenseRows: ExpenseRow[] = [];
  if (budgetRows.some((row) => row.rollover)) {
    const prev = shiftMonth(year, month, 1);
    const prevRange = monthRange(prev.year, prev.month);
    previousBudgetRows = unwrap(
      await supabase
        .from("budgets")
        .select("*")
        .eq("owner", userId)
        .eq("year", Number(prev.year))
        .eq("month", Number(prev.month)),
    ) as BudgetRow[];
    previousExpenseRows = await fetchAllPages<ExpenseRow>((from, to) =>
      supabase
        .from("expenses")
        .select("*", { count: "exact" })
        .eq("owner", userId)
        .gte("date", prevRange.start)
        .lt("date", prevRange.end)
        .order("id")
        .range(from, to),
    );
  }

  return aggregateMonthlySummary(
    year,
    month,
    budgetRows,
    expenseRows,
    incomeRows,
    previousBudgetRows,
    previousExpenseRows,
  );
}

function shiftMonth(currentYear: bigint, currentMonth: bigint, index: number) {
  let year = Number(currentYear);
  let month = Number(currentMonth) - index;
  while (month <= 0) {
    month += 12;
    year -= 1;
  }
  return { year: BigInt(year), month: BigInt(month) };
}

/** Ordered oldest -> newest: [currentMonth - (months-1), ..., currentMonth]. */
function buildMonthList(
  currentYear: bigint,
  currentMonth: bigint,
  months: bigint,
) {
  const count = Number(months);
  return Array.from({ length: count }, (_, i) =>
    shiftMonth(currentYear, currentMonth, count - 1 - i),
  );
}

// ─── Backend factory ────────────────────────────────────────────────────────

interface BudgetRef {
  id: number | string;
  name: string;
  year: number;
  month: number;
}

/** The calendar month a due date lands in, which yearly bills go by. */
const dueMonth = (year: number, month: number, dayOfMonth: number) =>
  Number(dueDate(year, month, dayOfMonth).slice(5, 7));

const monthIndex = (year: number, month: number) => year * 12 + month;

export function createSupabaseBackend(userId: string): Backend {
  function loadBudgetRefs(): Promise<BudgetRef[]> {
    return fetchAllPages<BudgetRef>((from, to) =>
      supabase
        .from("budgets")
        .select("id, name, year, month", { count: "exact" })
        .eq("owner", userId)
        .order("id")
        .range(from, to),
    );
  }

  async function loadRecurring() {
    const [templates, budgets] = await Promise.all([
      fetchAllPages<RecurringTemplateRow>((from, to) =>
        supabase
          .from("recurring_templates")
          .select("*", { count: "exact" })
          .eq("owner", userId)
          .order("id")
          .range(from, to),
      ),
      loadBudgetRefs(),
    ]);
    return { templates, budgets };
  }

  // The Bills page asks for every budget's templates at once, and all of
  // those calls need the same two lists.
  let recurringInFlight: ReturnType<typeof loadRecurring> | null = null;
  function loadRecurringShared() {
    recurringInFlight ??= loadRecurring().finally(() => {
      recurringInFlight = null;
    });
    return recurringInFlight;
  }

  /** The templates in force in a month: none added later, no older copies. */
  function templatesInForce(
    { templates, budgets }: Awaited<ReturnType<typeof loadRecurring>>,
    year: number,
    month: number,
  ): RecurringTemplateRow[] {
    const budgetById = new Map(budgets.map((b) => [String(b.id), b]));
    const started = templates.filter((t) => {
      const budget = budgetById.get(String(t.budget_id));
      return (
        !!budget &&
        monthIndex(budget.year, budget.month) <= monthIndex(year, month)
      );
    });
    return withoutSupersededTemplates(started, budgets);
  }

  return {
    async applyRecurringIncomes(year, month) {
      const templateRows = unwrap(
        await supabase
          .from("recurring_incomes")
          .select("*")
          .eq("owner", userId),
      ) as RecurringIncomeRow[];
      if (templateRows.length === 0) return [];

      const rowsToUpsert = templateRows
        .filter((t) =>
          recurringAppliesInMonth(
            t.frequency,
            t.anchor_month,
            dueMonth(Number(year), Number(month), t.day_of_month),
          ),
        )
        .map((t) => {
          return {
            owner: userId,
            source: t.source,
            amount_cents: t.amount_cents,
            date: dueDate(Number(year), Number(month), t.day_of_month),
            notes: t.notes,
            recurring_income_id: t.id,
          };
        });
      if (rowsToUpsert.length === 0) return [];

      const inserted = unwrap(
        await supabase
          .from("incomes")
          .upsert(rowsToUpsert, {
            onConflict: "owner,recurring_income_id,date",
            ignoreDuplicates: true,
          })
          .select(),
      ) as IncomeRow[];
      return inserted.map(mapIncome);
    },

    async applyBudgetTemplate(templateId, year, month) {
      const templateRow = unwrapNullable(
        await supabase
          .from("budget_templates")
          .select("*")
          .eq("owner", userId)
          .eq("id", templateId)
          .maybeSingle(),
      ) as BudgetTemplateRow | null;
      if (!templateRow) return [];

      const categoryRows = unwrap(
        await supabase
          .from("budget_template_categories")
          .select("*")
          .eq("owner", userId)
          .eq("budget_template_id", templateId),
      ) as BudgetTemplateCategoryRow[];

      const existingRows = unwrap(
        await supabase
          .from("budgets")
          .select("*")
          .eq("owner", userId)
          .eq("year", Number(year))
          .eq("month", Number(month)),
      ) as BudgetRow[];

      // Carry rollover forward: if a budget with this name ever had rollover
      // enabled, keep it on when the template recreates it, instead of
      // silently resetting to off every time the template is reapplied.
      const rolloverRows = unwrap(
        await supabase
          .from("budgets")
          .select("name")
          .eq("owner", userId)
          .eq("rollover", true),
      ) as { name: string }[];
      const namesWithRollover = new Set(rolloverRows.map((r) => r.name));

      const createdBudgets: Budget[] = [];
      for (const category of categoryRows) {
        const alreadyExists = existingRows.some(
          (row) =>
            row.category === category.category && row.name === category.name,
        );
        if (alreadyExists) continue;

        const inserted = unwrap(
          await supabase
            .from("budgets")
            .insert({
              owner: userId,
              name: category.name,
              limit_cents: category.limit_cents,
              color: category.color,
              category: category.category,
              year: Number(year),
              month: Number(month),
              rollover: namesWithRollover.has(category.name),
            })
            .select()
            .single(),
        ) as BudgetRow;
        createdBudgets.push(mapBudget(inserted));
      }
      return createdBudgets;
    },

    async applyRecurringTemplates(yearBig, monthBig) {
      const year = Number(yearBig);
      const month = Number(monthBig);
      const recurring = await loadRecurring();
      const due = templatesInForce(recurring, year, month)
        .filter((t) =>
          recurringAppliesInMonth(
            t.frequency,
            t.anchor_month,
            dueMonth(year, month, t.day_of_month),
          ),
        )
        .flatMap((template) => {
          const budget = resolveBudgetForMonth(
            template,
            recurring.budgets,
            year,
            month,
          );
          // No budget with this name yet this month: it's applied as soon as
          // one is created, rather than landing on an old month's budget
          // where it wouldn't count towards any total.
          return budget ? [{ template, budget }] : [];
        });
      if (due.length === 0) return [];

      const { start, end } = monthRange(yearBig, monthBig);
      const existing = await fetchAllPages<{
        id: number | string;
        budget_id: number | string;
        recurring_template_id: number | string;
      }>((from, to) =>
        supabase
          .from("expenses")
          .select("id, budget_id, recurring_template_id", { count: "exact" })
          .eq("owner", userId)
          .in(
            "recurring_template_id",
            due.map(({ template }) => template.id),
          )
          .gte("date", start)
          .lt("date", end)
          .order("id")
          .range(from, to),
      );
      const thisMonthBudgetIds = new Set(
        recurring.budgets
          .filter((b) => b.year === year && b.month === month)
          .map((b) => String(b.id)),
      );

      const changed: ExpenseRow[] = [];
      const rowsToUpsert: Record<string, unknown>[] = [];
      for (const { template, budget } of due) {
        const applied = existing.filter(
          (e) => String(e.recurring_template_id) === String(template.id),
        );
        if (applied.length === 0) {
          rowsToUpsert.push({
            owner: userId,
            budget_id: budget.id,
            date: dueDate(year, month, template.day_of_month),
            amount_cents: template.amount_cents,
            notes: template.notes,
            recurring_template_id: template.id,
          });
          continue;
        }
        // Earlier versions filed these under the month the template was
        // created in. Move this month's onto this month's budget.
        const misfiled = applied.filter(
          (e) => !thisMonthBudgetIds.has(String(e.budget_id)),
        );
        if (misfiled.length > 0) {
          changed.push(
            ...(unwrap(
              await supabase
                .from("expenses")
                .update({ budget_id: budget.id })
                .eq("owner", userId)
                .in(
                  "id",
                  misfiled.map((e) => e.id),
                )
                .select(),
            ) as ExpenseRow[]),
          );
        }
      }

      if (rowsToUpsert.length > 0) {
        changed.push(
          ...(unwrap(
            await supabase
              .from("expenses")
              .upsert(rowsToUpsert, {
                onConflict: "owner,recurring_template_id,date",
                ignoreDuplicates: true,
              })
              .select(),
          ) as ExpenseRow[]),
        );
      }
      return mapExpenses(changed);
    },

    async addSavingsDeposits(deposits) {
      if (deposits.length === 0) return;
      const { error } = await supabase.rpc("add_savings_deposits", {
        deposits: deposits.map((d) => ({
          id: d.id,
          goal_id: d.goalId,
          date: d.date,
          amount_cents: d.amountCents.toString(),
        })),
      });
      if (error) throw new Error(error.message);
    },

    async createAccount(input: AccountInput) {
      const inserted = unwrap(
        await supabase
          .from("accounts")
          .insert({
            owner: userId,
            name: input.name,
            type: input.type,
            balance_cents: input.balanceCents.toString(),
            interest_rate_bps: input.interestRateBps,
            minimum_payment_cents:
              input.minimumPaymentCents?.toString() ?? null,
          })
          .select()
          .single(),
      ) as AccountRow;
      return mapAccount(inserted);
    },

    async createBillPayment(input: BillPaymentInput) {
      const inserted = unwrap(
        await supabase
          .from("bill_payments")
          .insert({
            owner: userId,
            recurring_template_id: input.recurringTemplateId,
            year: Number(input.year),
            month: Number(input.month),
            due_day: Number(input.dueDay),
            paid_date:
              input.paidDate != null
                ? new Date(Number(input.paidDate)).toISOString()
                : null,
            paid_amount_cents: input.paidAmountCents?.toString() ?? null,
            notes: input.notes ?? null,
          })
          .select()
          .single(),
      ) as BillPaymentRow;
      return mapBillPayment(inserted);
    },

    async createBudget(input: BudgetInput) {
      const inserted = unwrap(
        await supabase
          .from("budgets")
          .insert({
            owner: userId,
            name: input.name,
            limit_cents: input.limitCents.toString(),
            color: input.color,
            category: input.category,
            year: Number(input.year),
            month: Number(input.month),
            rollover: input.rollover,
          })
          .select()
          .single(),
      ) as BudgetRow;
      return mapBudget(inserted);
    },

    async createBudgets(inputs: BudgetInput[]) {
      if (inputs.length === 0) return;
      unwrap(
        await supabase
          .from("budgets")
          .insert(
            inputs.map((input) => ({
              owner: userId,
              name: input.name,
              limit_cents: input.limitCents.toString(),
              color: input.color,
              category: input.category,
              year: Number(input.year),
              month: Number(input.month),
              rollover: input.rollover,
            })),
          )
          .select(),
      );
    },

    async createBudgetTemplate(input: BudgetTemplateInput) {
      const templateRow = unwrap(
        await supabase
          .from("budget_templates")
          .insert({ owner: userId, name: input.name })
          .select()
          .single(),
      ) as BudgetTemplateRow;

      const categoryRows =
        input.categories.length > 0
          ? (unwrap(
              await supabase
                .from("budget_template_categories")
                .insert(
                  input.categories.map((category, index) => ({
                    budget_template_id: templateRow.id,
                    owner: userId,
                    name: category.name,
                    limit_cents: category.limitCents.toString(),
                    color: category.color,
                    category: category.category,
                    sort_order: index,
                  })),
                )
                .select(),
            ) as BudgetTemplateCategoryRow[])
          : [];

      return mapBudgetTemplate(templateRow, categoryRows);
    },

    async createCategory(name: string) {
      const inserted = unwrap(
        await supabase
          .from("categories")
          .insert({ owner: userId, name })
          .select()
          .single(),
      ) as CategoryRow;
      return mapCategory(inserted);
    },

    async createExpense(input: ExpenseInput) {
      const row = {
        owner: userId,
        budget_id: input.budgetId,
        date: input.date,
        amount_cents: input.amountCents.toString(),
        notes: input.notes ?? null,
        receipt_url: input.receiptUrl ?? null,
      };
      const insert = (values: typeof row & { items?: ReceiptItem[] }) =>
        supabase.from("expenses").insert(values).select().single();
      let result = await insert(
        input.items?.length ? { ...row, items: input.items } : row,
      );
      // Before migration 0023 there's no place for the items. The expense and
      // its photo still matter more.
      if (result.error?.code === "PGRST204" && input.items?.length)
        result = await insert(row);
      return mapExpense(unwrap(result) as ExpenseRow);
    },

    async createExpensesBulk(input: BulkCreateExpensesInput) {
      if (input.rows.length === 0) return [];
      const inserted = unwrap(
        await supabase
          .from("expenses")
          .insert(
            input.rows.map((row) => ({
              owner: userId,
              budget_id: input.budgetId,
              date: row.date,
              amount_cents: row.amountCents.toString(),
              notes: row.notes ?? null,
              receipt_url: null,
            })),
          )
          .select(),
      ) as ExpenseRow[];
      return mapExpenses(inserted);
    },

    async createSplitExpense(input: SplitExpenseInput) {
      const splitGroupId = crypto.randomUUID();
      const inserted = unwrap(
        await supabase
          .from("expenses")
          .insert(
            input.splits.map((split, i) => ({
              owner: userId,
              budget_id: split.budgetId,
              date: input.date,
              amount_cents: split.amountCents.toString(),
              notes: input.notes ?? null,
              receipt_url: input.receiptUrl ?? null,
              // The items belong to the whole receipt, so they're kept once.
              ...(i === 0 && input.items?.length && { items: input.items }),
              split_group_id: splitGroupId,
            })),
          )
          .select(),
      ) as ExpenseRow[];
      return mapExpenses(inserted);
    },

    async importTransactions(expenses: ExpenseInput[], incomes: IncomeInput[]) {
      if (expenses.length > 0) {
        unwrap(
          await supabase
            .from("expenses")
            .insert(
              expenses.map((e) => ({
                owner: userId,
                budget_id: e.budgetId,
                date: e.date,
                amount_cents: e.amountCents.toString(),
                notes: e.notes ?? null,
                receipt_url: null,
              })),
            )
            .select("id"),
        );
      }
      if (incomes.length > 0) {
        unwrap(
          await supabase
            .from("incomes")
            .insert(
              incomes.map((i) => ({
                owner: userId,
                source: i.source,
                amount_cents: i.amountCents.toString(),
                date: i.date,
                notes: i.notes ?? null,
              })),
            )
            .select("id"),
        );
      }
    },

    async createIncome(input: IncomeInput) {
      const inserted = unwrap(
        await supabase
          .from("incomes")
          .insert({
            owner: userId,
            source: input.source,
            amount_cents: input.amountCents.toString(),
            date: input.date,
            notes: input.notes ?? null,
          })
          .select()
          .single(),
      ) as IncomeRow;
      return mapIncome(inserted);
    },

    async createNote(title, content) {
      const inserted = unwrap(
        await supabase
          .from("notes")
          .insert({ owner: userId, title, content })
          .select()
          .single(),
      ) as NoteRow;
      return mapNote(inserted);
    },

    async createRecurringIncome(input: RecurringIncomeInput) {
      const inserted = unwrap(
        await supabase
          .from("recurring_incomes")
          .insert({
            owner: userId,
            source: input.source,
            amount_cents: input.amountCents.toString(),
            day_of_month: Number(input.dayOfMonth),
            frequency: input.frequency,
            anchor_month:
              input.anchorMonth != null ? Number(input.anchorMonth) : null,
            notes: input.notes ?? null,
          })
          .select()
          .single(),
      ) as RecurringIncomeRow;
      return mapRecurringIncome(inserted);
    },

    async createRecurringTemplate(input: RecurringTemplateInput) {
      const inserted = unwrap(
        await supabase
          .from("recurring_templates")
          .insert({
            owner: userId,
            budget_id: input.budgetId,
            name: input.name,
            amount_cents: input.amountCents.toString(),
            day_of_month: Number(input.dayOfMonth),
            frequency: input.frequency,
            anchor_month:
              input.anchorMonth != null ? Number(input.anchorMonth) : null,
            notes: input.notes ?? null,
          })
          .select()
          .single(),
      ) as RecurringTemplateRow;
      return mapRecurringTemplate(inserted);
    },

    async createSavingsGoal(input: SavingsGoalInput) {
      const inserted = unwrap(
        await supabase
          .from("savings_goals")
          .insert({
            owner: userId,
            name: input.name,
            target_cents: input.targetCents.toString(),
            saved_cents: "0",
            target_date: input.targetDate ?? null,
            color: input.color,
            save_percent: input.savePercent ?? null,
            start_date: input.startDate ?? null,
          })
          .select()
          .single(),
      ) as SavingsGoalRow;
      return mapSavingsGoal(inserted);
    },

    async learnCategoryRule(keyword: string, category: string) {
      const normalized = keyword.trim().toLowerCase();
      const upserted = unwrap(
        await supabase
          .from("category_rules")
          .upsert(
            { owner: userId, keyword: normalized, category },
            { onConflict: "owner,keyword" },
          )
          .select()
          .single(),
      ) as CategoryRuleRow;
      return mapCategoryRule(upserted);
    },

    async deleteCategoryRule(id) {
      const { data, error } = await supabase
        .from("category_rules")
        .delete()
        .eq("owner", userId)
        .eq("id", id)
        .select();
      if (error) throw new Error(error.message);
      return (data?.length ?? 0) > 0;
    },

    async deleteAccount(id) {
      const { data, error } = await supabase
        .from("accounts")
        .delete()
        .eq("owner", userId)
        .eq("id", id)
        .select();
      if (error) throw new Error(error.message);
      return (data?.length ?? 0) > 0;
    },

    async deleteBillPayment(id) {
      const { data, error } = await supabase
        .from("bill_payments")
        .delete()
        .eq("owner", userId)
        .eq("id", id)
        .select();
      if (error) throw new Error(error.message);
      return (data?.length ?? 0) > 0;
    },

    async deleteBudget(id) {
      const { data, error } = await supabase
        .from("budgets")
        .delete()
        .eq("owner", userId)
        .eq("id", id)
        .select();
      if (error) throw new Error(error.message);
      return (data?.length ?? 0) > 0;
    },

    async deleteBudgetTemplate(id) {
      const { data, error } = await supabase
        .from("budget_templates")
        .delete()
        .eq("owner", userId)
        .eq("id", id)
        .select();
      if (error) throw new Error(error.message);
      return (data?.length ?? 0) > 0;
    },

    async deleteCategory(id) {
      const { data, error } = await supabase
        .from("categories")
        .delete()
        .eq("owner", userId)
        .eq("id", id)
        .select();
      if (error) throw new Error(error.message);
      return (data?.length ?? 0) > 0;
    },

    async deleteExpense(id) {
      const existingRow = unwrapNullable(
        await supabase
          .from("expenses")
          .select("receipt_url")
          .eq("owner", userId)
          .eq("id", id)
          .maybeSingle(),
      ) as { receipt_url: string | null } | null;

      const { data, error } = await supabase
        .from("expenses")
        .delete()
        .eq("owner", userId)
        .eq("id", id)
        .select();
      if (error) throw new Error(error.message);
      const deleted = (data?.length ?? 0) > 0;

      if (deleted && existingRow?.receipt_url) {
        // The parts of a split expense share one photo - keep it until the
        // last of them is gone.
        const { count, error: countError } = await supabase
          .from("expenses")
          .select("id", { count: "exact", head: true })
          .eq("owner", userId)
          .eq("receipt_url", existingRow.receipt_url);
        if (countError || count !== 0) return deleted;
        await supabase.storage
          .from(RECEIPTS_BUCKET)
          .remove([existingRow.receipt_url]);
      }
      return deleted;
    },

    async deleteIncome(id) {
      const { data, error } = await supabase
        .from("incomes")
        .delete()
        .eq("owner", userId)
        .eq("id", id)
        .select();
      if (error) throw new Error(error.message);
      return (data?.length ?? 0) > 0;
    },

    async deleteNote(id) {
      const { data, error } = await supabase
        .from("notes")
        .delete()
        .eq("owner", userId)
        .eq("id", id)
        .select();
      if (error) throw new Error(error.message);
      return (data?.length ?? 0) > 0;
    },

    async deleteRecurringIncome(id) {
      const { data, error } = await supabase
        .from("recurring_incomes")
        .delete()
        .eq("owner", userId)
        .eq("id", id)
        .select();
      if (error) throw new Error(error.message);
      return (data?.length ?? 0) > 0;
    },

    async deleteRecurringTemplate(id) {
      const { templates, budgets } = await loadRecurring();
      const template = templates.find((t) => BigInt(t.id) === id);
      if (!template) return false;
      // Older copies of the same bill go too, or the next one back would
      // take its place and the bill would never go away.
      const { data, error } = await supabase
        .from("recurring_templates")
        .delete()
        .eq("owner", userId)
        .in("id", templateAndOlderCopies(template, templates, budgets))
        .select();
      if (error) throw new Error(error.message);
      return (data?.length ?? 0) > 0;
    },

    async deleteSavingsGoal(id) {
      const { data, error } = await supabase
        .from("savings_goals")
        .delete()
        .eq("owner", userId)
        .eq("id", id)
        .select();
      if (error) throw new Error(error.message);
      return (data?.length ?? 0) > 0;
    },

    async exportAllData() {
      const readAll = (table: string) =>
        fetchAllPages<Record<string, unknown>>((from, to) =>
          supabase
            .from(table)
            .select("*", { count: "exact" })
            .eq("owner", userId)
            .order("id")
            .range(from, to),
        );

      const [
        budgets,
        expenses,
        recurringTemplates,
        recurringIncomes,
        billPayments,
        incomes,
        savingsGoals,
        savingsDeposits,
        budgetTemplates,
        budgetTemplateCategories,
        notes,
        categories,
        accounts,
        categoryRules,
        userSettings,
      ] = await Promise.all([
        readAll("budgets"),
        readAll("expenses"),
        readAll("recurring_templates"),
        readAll("recurring_incomes"),
        readAll("bill_payments"),
        readAll("incomes"),
        readAll("savings_goals"),
        readAll("savings_deposits"),
        readAll("budget_templates"),
        readAll("budget_template_categories"),
        readAll("notes"),
        readAll("categories"),
        readAll("accounts"),
        readAll("category_rules"),
        supabase
          .from("user_settings")
          .select("*")
          .eq("owner", userId)
          .maybeSingle()
          .then((r) => unwrapNullable(r)),
      ]);

      return JSON.stringify(
        {
          version: 4,
          budgets,
          expenses,
          recurringTemplates,
          recurringIncomes,
          billPayments,
          incomes,
          savingsGoals,
          savingsDeposits,
          budgetTemplates,
          budgetTemplateCategories,
          notes,
          categories,
          accounts,
          categoryRules,
          userSettings: userSettings ?? {
            alert_threshold_percent: 80,
            savings_floor_cents: 0,
          },
        },
        null,
        2,
      );
    },

    async getBillPayment(id) {
      const row = unwrapNullable(
        await supabase
          .from("bill_payments")
          .select("*")
          .eq("owner", userId)
          .eq("id", id)
          .maybeSingle(),
      ) as BillPaymentRow | null;
      return row ? mapBillPayment(row) : null;
    },

    async getBudget(id) {
      const row = unwrapNullable(
        await supabase
          .from("budgets")
          .select("*")
          .eq("owner", userId)
          .eq("id", id)
          .maybeSingle(),
      ) as BudgetRow | null;
      return row ? mapBudget(row) : null;
    },

    async getBudgetTemplate(id) {
      const templateRow = unwrapNullable(
        await supabase
          .from("budget_templates")
          .select("*")
          .eq("owner", userId)
          .eq("id", id)
          .maybeSingle(),
      ) as BudgetTemplateRow | null;
      if (!templateRow) return null;

      const categoryRows = unwrap(
        await supabase
          .from("budget_template_categories")
          .select("*")
          .eq("owner", userId)
          .eq("budget_template_id", id),
      ) as BudgetTemplateCategoryRow[];

      return mapBudgetTemplate(templateRow, categoryRows);
    },

    async getCategoryBreakdown(year, month, throughDay) {
      const { start, end } = monthRange(year, month);
      const [budgetRows, expenseRows] = await Promise.all([
        supabase
          .from("budgets")
          .select("*")
          .eq("owner", userId)
          .eq("year", Number(year))
          .eq("month", Number(month))
          .then((r) => unwrap(r) as BudgetRow[]),
        fetchAllPages<{
          date: string;
          budget_id: number | string;
          amount_cents: string;
        }>((from, to) =>
          supabase
            .from("expenses")
            .select("date, budget_id, amount_cents", { count: "exact" })
            .eq("owner", userId)
            .gte("date", start)
            .lt("date", end)
            .order("id")
            .range(from, to),
        ),
      ]);
      return spentByBudget(budgetRows, expenseRows, throughDay);
    },

    async getCategoryBreakdownForRange(startDate, endDate) {
      const expenseRows = await fetchAllPages<ExpenseRow>((from, to) =>
        supabase
          .from("expenses")
          .select("*", { count: "exact" })
          .eq("owner", userId)
          .gte("date", startDate)
          .lte("date", endDate)
          .order("id")
          .range(from, to),
      );

      const totals = new Map<string, bigint>();
      for (const row of expenseRows) {
        const key = String(row.budget_id);
        totals.set(key, (totals.get(key) ?? 0n) + BigInt(row.amount_cents));
      }

      const budgetIds = Array.from(totals.keys());
      if (budgetIds.length === 0) return [];

      const budgetRows = unwrap(
        await supabase
          .from("budgets")
          .select("*")
          .eq("owner", userId)
          .in("id", budgetIds),
      ) as BudgetRow[];
      const budgetsById = new Map(
        budgetRows.map((row) => [String(row.id), row]),
      );

      return Array.from(totals.entries()).map(
        ([budgetId, amountCents]): CategoryBreakdownPoint => {
          const budget = budgetsById.get(budgetId);
          return {
            budgetId,
            name: budget?.name ?? "Unknown",
            amountCents,
            color: budget?.color ?? "#64748b",
          };
        },
      );
    },

    async getCategoryTrend(budgetId, months, currentYear, currentMonth) {
      const budgetRow = unwrapNullable(
        await supabase
          .from("budgets")
          .select("*")
          .eq("owner", userId)
          .eq("id", budgetId)
          .maybeSingle(),
      ) as BudgetRow | null;
      if (!budgetRow) return [];
      const budget = mapBudget(budgetRow);

      const monthList = buildMonthList(currentYear, currentMonth, months);

      // Budgets are recreated as a fresh row each month (their own id, own
      // limit), so trending "this budget" across months means matching by
      // owner+name, not just the one budgetId the caller passed in -- that
      // id only ever identifies the current month's row.
      const sameNameRows = unwrap(
        await supabase
          .from("budgets")
          .select("id, year, month, limit_cents")
          .eq("owner", userId)
          .eq("name", budget.name),
      ) as {
        id: number | string;
        year: number;
        month: number;
        limit_cents: number | string;
      }[];
      // Each month keeps the limit it had, not this month's.
      const limitByMonthKey = new Map(
        sameNameRows.map((b) => [`${b.year}-${pad(b.month)}`, b.limit_cents]),
      );
      const idByMonthKey = new Map(
        sameNameRows.map((b) => [`${b.year}-${pad(b.month)}`, b.id]),
      );
      const relevantIds = monthList
        .map(({ year, month }) =>
          idByMonthKey.get(`${Number(year)}-${pad(Number(month))}`),
        )
        .filter((id): id is number | string => id != null);

      const { start } = monthRange(monthList[0].year, monthList[0].month);
      const { end } = monthRange(
        monthList[monthList.length - 1].year,
        monthList[monthList.length - 1].month,
      );

      const expenseRows =
        relevantIds.length > 0
          ? await fetchAllPages<{ date: string; amount_cents: string }>(
              (from, to) =>
                supabase
                  .from("expenses")
                  .select("date, amount_cents", { count: "exact" })
                  .eq("owner", userId)
                  .in("budget_id", relevantIds)
                  .gte("date", start)
                  .lt("date", end)
                  .order("id")
                  .range(from, to),
            )
          : [];

      return monthList.map(({ year, month }): CategoryTrendPoint => {
        const key = `${Number(year)}-${pad(Number(month))}`;
        const spentCents = expenseRows
          .filter((row) => monthKey(row.date) === key)
          .reduce((sum, row) => sum + BigInt(row.amount_cents), 0n);
        return {
          year,
          month,
          budgetId,
          budgetName: budget.name,
          spentCents,
          limitCents: BigInt(limitByMonthKey.get(key) ?? 0),
        };
      });
    },

    async getDailySpending(year, month) {
      const { start, end } = monthRange(year, month);
      const expenseRows = await fetchAllPages<{
        date: string;
        amount_cents: string;
      }>((from, to) =>
        supabase
          .from("expenses")
          .select("date, amount_cents", { count: "exact" })
          .eq("owner", userId)
          .gte("date", start)
          .lt("date", end)
          .order("id")
          .range(from, to),
      );

      const totalsByDay = new Map<number, bigint>();
      for (const row of expenseRows) {
        const day = dayNumber(row.date);
        totalsByDay.set(
          day,
          (totalsByDay.get(day) ?? 0n) + BigInt(row.amount_cents),
        );
      }

      const points: DailySpendingPoint[] = [];
      for (const [day, amountCents] of totalsByDay.entries()) {
        if (amountCents > 0n) {
          points.push({ day: BigInt(day), amountCents });
        }
      }
      return points.sort((a, b) => Number(a.day - b.day));
    },

    async getExpense(id) {
      const row = unwrapNullable(
        await supabase
          .from("expenses")
          .select("*")
          .eq("owner", userId)
          .eq("id", id)
          .maybeSingle(),
      ) as ExpenseRow | null;
      return row ? await mapExpense(row) : null;
    },

    async getExpensesInRange(startDate, endDate) {
      const rows = await fetchAllPages<ExpenseRow>((from, to) =>
        supabase
          .from("expenses")
          .select("*", { count: "exact" })
          .eq("owner", userId)
          .gte("date", startDate)
          .lte("date", endDate)
          .order("id")
          .range(from, to),
      );
      return mapExpenses(rows);
    },

    async getIncome(id) {
      const row = unwrapNullable(
        await supabase
          .from("incomes")
          .select("*")
          .eq("owner", userId)
          .eq("id", id)
          .maybeSingle(),
      ) as IncomeRow | null;
      return row ? mapIncome(row) : null;
    },

    async getMonthlySummary(year, month) {
      return computeMonthlySummary(userId, year, month);
    },

    async getMonthlyTrend(months, currentYear, currentMonth) {
      const monthList = buildMonthList(currentYear, currentMonth, months);
      const { start } = monthRange(monthList[0].year, monthList[0].month);
      const { end } = monthRange(
        monthList[monthList.length - 1].year,
        monthList[monthList.length - 1].month,
      );

      const [budgetRows, expenseRows] = await Promise.all([
        loadBudgetRefs(),
        fetchAllPages<{
          date: string;
          budget_id: number | string;
          amount_cents: string;
        }>((from, to) =>
          supabase
            .from("expenses")
            .select("date, budget_id, amount_cents", { count: "exact" })
            .eq("owner", userId)
            .gte("date", start)
            .lt("date", end)
            .order("id")
            .range(from, to),
        ),
      ]);

      return monthList.map(({ year, month }): MonthlyTrendPoint => {
        const budgetIdsThisMonth = new Set(
          budgetRows
            .filter((b) => b.year === Number(year) && b.month === Number(month))
            .map((b) => String(b.id)),
        );
        const key = `${Number(year)}-${pad(Number(month))}`;
        const totalSpentCents = expenseRows
          .filter(
            (e) =>
              monthKey(e.date) === key &&
              budgetIdsThisMonth.has(String(e.budget_id)),
          )
          .reduce((sum, e) => sum + BigInt(e.amount_cents), 0n);
        return { year, month, totalSpentCents };
      });
    },

    async getRecurringIncome(id) {
      const row = unwrapNullable(
        await supabase
          .from("recurring_incomes")
          .select("*")
          .eq("owner", userId)
          .eq("id", id)
          .maybeSingle(),
      ) as RecurringIncomeRow | null;
      return row ? mapRecurringIncome(row) : null;
    },

    async getRecurringTemplate(id) {
      const row = unwrapNullable(
        await supabase
          .from("recurring_templates")
          .select("*")
          .eq("owner", userId)
          .eq("id", id)
          .maybeSingle(),
      ) as RecurringTemplateRow | null;
      return row ? mapRecurringTemplate(row) : null;
    },

    async getSavingsGoal(id) {
      const row = unwrapNullable(
        await supabase
          .from("savings_goals")
          .select("*")
          .eq("owner", userId)
          .eq("id", id)
          .maybeSingle(),
      ) as SavingsGoalRow | null;
      return row ? mapSavingsGoal(row) : null;
    },

    async getUpcomingBills(withinDays) {
      const today = new Date();
      const now = currentMonth();
      const next = shiftMonthBy(now.year, now.month, 1);
      const [recurring, paymentRows] = await Promise.all([
        loadRecurring(),
        supabase
          .from("bill_payments")
          .select("*")
          .eq("owner", userId)
          .in("year", [now.year, next.year])
          .in("month", [now.month, next.month])
          .then((r) => unwrap(r) as BillPaymentRow[]),
      ]);
      const budgetNames = new Map(
        recurring.budgets.map((b) => [String(b.id), b.name]),
      );

      return templatesInForce(recurring, now.year, now.month)
        .flatMap((template) =>
          billOccurrencesDue(template, today, Number(withinDays))
            .filter(
              (due) =>
                !paymentRows.some(
                  (p) =>
                    String(p.recurring_template_id) === String(template.id) &&
                    p.year === due.year &&
                    p.month === due.month &&
                    p.paid_date != null,
                ),
            )
            .map(
              (due): UpcomingBill => ({
                id: `${template.id}-${due.year}-${pad(due.month)}`,
                name: template.name,
                amountCents: BigInt(template.amount_cents),
                dueDay: BigInt(due.day),
                budgetName:
                  budgetNames.get(String(template.budget_id)) ?? "Unknown",
                daysUntilDue: due.daysUntilDue,
              }),
            ),
        )
        .sort((a, b) => a.daysUntilDue - b.daysUntilDue);
    },

    async getUserSettings() {
      const row = unwrapNullable(
        await supabase
          .from("user_settings")
          .select("*")
          .eq("owner", userId)
          .maybeSingle(),
      ) as {
        alert_threshold_percent: number;
        savings_floor_cents: string | number;
        month_start_day?: number;
      } | null;
      return {
        alertThresholdPercent: row?.alert_threshold_percent ?? 80,
        savingsFloorCents: BigInt(row?.savings_floor_cents ?? 0),
        monthStartDay: row?.month_start_day ?? 1,
      } satisfies UserSettings;
    },

    async importAllData(json) {
      const parsed = JSON.parse(json);
      const { error } = await supabase.rpc("import_all_data", {
        payload: parsed,
      });
      if (error) throw new Error(error.message);
      return true;
    },

    async listAccounts() {
      const rows = unwrap(
        await supabase
          .from("accounts")
          .select("*")
          .eq("owner", userId)
          .order("name"),
      ) as AccountRow[];
      return rows.map(mapAccount);
    },

    async listAllBudgets() {
      const rows = await fetchAllPages<BudgetRow>((from, to) =>
        supabase
          .from("budgets")
          .select("*", { count: "exact" })
          .eq("owner", userId)
          .order("id")
          .range(from, to),
      );
      return rows.map(mapBudget);
    },

    async listBillPayments(year, month) {
      const rows = unwrap(
        await supabase
          .from("bill_payments")
          .select("*")
          .eq("owner", userId)
          .eq("year", Number(year))
          .eq("month", Number(month)),
      ) as BillPaymentRow[];
      return rows.map(mapBillPayment);
    },

    async listBudgets(year, month) {
      const rows = unwrap(
        await supabase
          .from("budgets")
          .select("*")
          .eq("owner", userId)
          .eq("year", Number(year))
          .eq("month", Number(month)),
      ) as BudgetRow[];
      return rows.map(mapBudget);
    },

    async listBudgetTemplates() {
      const [templateRows, categoryRows] = await Promise.all([
        supabase
          .from("budget_templates")
          .select("*")
          .eq("owner", userId)
          .then((r) => unwrap(r) as BudgetTemplateRow[]),
        supabase
          .from("budget_template_categories")
          .select("*")
          .eq("owner", userId)
          .then((r) => unwrap(r) as BudgetTemplateCategoryRow[]),
      ]);

      return templateRows.map((templateRow) =>
        mapBudgetTemplate(
          templateRow,
          categoryRows.filter((c) => c.budget_template_id === templateRow.id),
        ),
      );
    },

    async listCategories() {
      const rows = unwrap(
        await supabase
          .from("categories")
          .select("*")
          .eq("owner", userId)
          .order("name"),
      ) as CategoryRow[];
      return rows.map(mapCategory);
    },

    async listCategoryRules() {
      const rows = unwrap(
        await supabase
          .from("category_rules")
          .select("*")
          .eq("owner", userId)
          .order("keyword"),
      ) as CategoryRuleRow[];
      return rows.map(mapCategoryRule);
    },

    async listExpenses(budgetId) {
      const rows = await fetchAllPages<ExpenseRow>((from, to) =>
        supabase
          .from("expenses")
          .select("*", { count: "exact" })
          .eq("owner", userId)
          .eq("budget_id", budgetId)
          .order("id")
          .range(from, to),
      );
      return mapExpenses(rows);
    },

    async listExpensesWithReceipts() {
      const rows = await fetchAllPages<ExpenseRow>((from, to) =>
        supabase
          .from("expenses")
          .select("*", { count: "exact" })
          .eq("owner", userId)
          .not("receipt_url", "is", null)
          .order("date", { ascending: false })
          .order("id")
          .range(from, to),
      );
      return mapExpenses(rows);
    },

    async listIncome(year, month) {
      const { start, end } = monthRange(year, month);
      return (await loadIncomeRows(userId, start, end)).map(mapIncome);
    },

    async listIncomeInRange(startDate, endDate) {
      const rows = await fetchAllPages<IncomeRow>((from, to) =>
        supabase
          .from("incomes")
          .select("*", { count: "exact" })
          .eq("owner", userId)
          .gte("date", startDate)
          .lte("date", endDate)
          .order("id")
          .range(from, to),
      );
      return rows.map(mapIncome);
    },

    async listNotes() {
      const rows = unwrap(
        await supabase.from("notes").select("*").eq("owner", userId),
      ) as NoteRow[];
      return rows.map(mapNote);
    },

    async listRecurringIncomes() {
      const rows = unwrap(
        await supabase
          .from("recurring_incomes")
          .select("*")
          .eq("owner", userId),
      ) as RecurringIncomeRow[];
      return rows.map(mapRecurringIncome);
    },

    async listRecurringTemplates(budgetId) {
      const recurring = await loadRecurringShared();
      const budget = recurring.budgets.find((b) => BigInt(b.id) === budgetId);
      if (!budget) return [];
      const { year, month } = budget;
      return templatesInForce(recurring, year, month)
        .filter(
          (t) =>
            resolveBudgetForMonth(t, recurring.budgets, year, month) ===
              budget || String(t.budget_id) === String(budget.id),
        )
        .map(mapRecurringTemplate);
    },

    async listSavingsDeposits(goalId) {
      const rows = await fetchAllPages<{
        id: string;
        goal_id: string;
        date: string;
        amount_cents: string | number;
      }>((from, to) =>
        supabase
          .from("savings_deposits")
          .select("*", { count: "exact" })
          .eq("owner", userId)
          .eq("goal_id", goalId)
          .order("date", { ascending: false })
          .order("id")
          .range(from, to),
      );
      return rows.map((r) => ({
        id: r.id,
        goalId: r.goal_id,
        date: r.date,
        amountCents: BigInt(r.amount_cents),
      }));
    },

    async removeSavingsDeposit(id) {
      const { error } = await supabase.rpc("remove_savings_deposit", {
        deposit_id: id,
      });
      if (error) throw new Error(error.message);
    },

    async listSavingsGoals() {
      const rows = unwrap(
        await supabase.from("savings_goals").select("*").eq("owner", userId),
      ) as SavingsGoalRow[];
      return rows.map(mapSavingsGoal);
    },

    async searchExpenses(
      startDate,
      endDate,
      queryText,
      minAmountCents,
      maxAmountCents,
    ) {
      const rows = await fetchAllPages<ExpenseRow>((from, to) => {
        let query = supabase
          .from("expenses")
          .select("*", { count: "exact" })
          .eq("owner", userId)
          .gte("date", startDate)
          .lte("date", endDate);

        if (minAmountCents != null) {
          query = query.gte("amount_cents", minAmountCents.toString());
        }
        if (maxAmountCents != null) {
          query = query.lte("amount_cents", maxAmountCents.toString());
        }
        if (queryText) {
          query = query.ilike(
            "notes",
            // "50%" should find "50%", not everything after 50.
            `%${queryText.replace(/[\\%_]/g, "\\$&")}%`,
          );
        }

        return query.order("id").range(from, to);
      });
      return mapExpenses(rows);
    },

    async updateAccount(id, input: AccountInput) {
      const { data, error } = await supabase
        .from("accounts")
        .update({
          name: input.name,
          type: input.type,
          balance_cents: input.balanceCents.toString(),
          interest_rate_bps: input.interestRateBps,
          minimum_payment_cents: input.minimumPaymentCents?.toString() ?? null,
        })
        .eq("owner", userId)
        .eq("id", id)
        .select()
        .maybeSingle();
      if (error) throw new Error(error.message);
      return data ? mapAccount(data as AccountRow) : null;
    },

    async updateBillPayment(id, input: BillPaymentInput) {
      const { data, error } = await supabase
        .from("bill_payments")
        .update({
          recurring_template_id: input.recurringTemplateId,
          year: Number(input.year),
          month: Number(input.month),
          due_day: Number(input.dueDay),
          paid_date:
            input.paidDate != null
              ? new Date(Number(input.paidDate)).toISOString()
              : null,
          paid_amount_cents: input.paidAmountCents?.toString() ?? null,
          notes: input.notes ?? null,
        })
        .eq("owner", userId)
        .eq("id", id)
        .select()
        .maybeSingle();
      if (error) throw new Error(error.message);
      return data ? mapBillPayment(data as BillPaymentRow) : null;
    },

    async updateBudget(id, input: BudgetInput) {
      const { data, error } = await supabase
        .from("budgets")
        .update({
          name: input.name,
          limit_cents: input.limitCents.toString(),
          color: input.color,
          category: input.category,
          year: Number(input.year),
          month: Number(input.month),
          rollover: input.rollover,
        })
        .eq("owner", userId)
        .eq("id", id)
        .select()
        .maybeSingle();
      if (error) throw new Error(error.message);
      return data ? mapBudget(data as BudgetRow) : null;
    },

    async renameBudgets(ids, name) {
      if (ids.length === 0) return;
      const { error } = await supabase
        .from("budgets")
        .update({ name })
        .eq("owner", userId)
        .in("id", ids.map(String));
      if (error) throw new Error(error.message);
    },

    async updateBudgetTemplate(id, input: BudgetTemplateInput) {
      const { data: templateRow, error: templateError } = await supabase
        .from("budget_templates")
        .update({ name: input.name })
        .eq("owner", userId)
        .eq("id", id)
        .select()
        .maybeSingle();
      if (templateError) throw new Error(templateError.message);
      if (!templateRow) return null;

      await supabase
        .from("budget_template_categories")
        .delete()
        .eq("owner", userId)
        .eq("budget_template_id", id);

      const categoryRows =
        input.categories.length > 0
          ? (unwrap(
              await supabase
                .from("budget_template_categories")
                .insert(
                  input.categories.map((category, index) => ({
                    budget_template_id: id,
                    owner: userId,
                    name: category.name,
                    limit_cents: category.limitCents.toString(),
                    color: category.color,
                    category: category.category,
                    sort_order: index,
                  })),
                )
                .select(),
            ) as BudgetTemplateCategoryRow[])
          : [];

      return mapBudgetTemplate(templateRow as BudgetTemplateRow, categoryRows);
    },

    async updateExpense(id, input: ExpenseInput) {
      const { data, error } = await supabase
        .from("expenses")
        .update({
          budget_id: input.budgetId,
          date: input.date,
          amount_cents: input.amountCents.toString(),
          notes: input.notes ?? null,
          // Left alone unless given: what the app holds is a temporary link to
          // the photo, not the path stored here.
          ...(input.receiptUrl !== undefined && {
            receipt_url: input.receiptUrl,
          }),
          ...(input.items !== undefined && { items: input.items }),
        })
        .eq("owner", userId)
        .eq("id", id)
        .select()
        .maybeSingle();
      if (error) throw new Error(error.message);
      return data ? mapExpense(data as ExpenseRow) : null;
    },

    async updateIncome(id, input: IncomeInput) {
      const { data, error } = await supabase
        .from("incomes")
        .update({
          source: input.source,
          amount_cents: input.amountCents.toString(),
          date: input.date,
          notes: input.notes ?? null,
        })
        .eq("owner", userId)
        .eq("id", id)
        .select()
        .maybeSingle();
      if (error) throw new Error(error.message);
      return data ? mapIncome(data as IncomeRow) : null;
    },

    async updateNote(id, title, content) {
      const { data, error } = await supabase
        .from("notes")
        .update({
          title,
          content,
          updated_at: new Date().toISOString(),
        })
        .eq("owner", userId)
        .eq("id", id)
        .select()
        .maybeSingle();
      if (error) throw new Error(error.message);
      return data ? mapNote(data as NoteRow) : null;
    },

    async updateRecurringIncome(id, input: RecurringIncomeInput) {
      const { data, error } = await supabase
        .from("recurring_incomes")
        .update({
          source: input.source,
          amount_cents: input.amountCents.toString(),
          day_of_month: Number(input.dayOfMonth),
          frequency: input.frequency,
          anchor_month:
            input.anchorMonth != null ? Number(input.anchorMonth) : null,
          notes: input.notes ?? null,
        })
        .eq("owner", userId)
        .eq("id", id)
        .select()
        .maybeSingle();
      if (error) throw new Error(error.message);
      return data ? mapRecurringIncome(data as RecurringIncomeRow) : null;
    },

    async updateRecurringTemplate(id, input: RecurringTemplateInput) {
      const { data, error } = await supabase
        .from("recurring_templates")
        .update({
          name: input.name,
          day_of_month: Number(input.dayOfMonth),
          amount_cents: input.amountCents.toString(),
          // budget_id stays as it was: it records the month the bill started.
          frequency: input.frequency,
          anchor_month:
            input.anchorMonth != null ? Number(input.anchorMonth) : null,
          notes: input.notes ?? null,
        })
        .eq("owner", userId)
        .eq("id", id)
        .select()
        .maybeSingle();
      if (error) throw new Error(error.message);
      return data ? mapRecurringTemplate(data as RecurringTemplateRow) : null;
    },

    async updateSavingsGoal(id, input: SavingsGoalInput) {
      const { data, error } = await supabase
        .from("savings_goals")
        .update({
          name: input.name,
          target_cents: input.targetCents.toString(),
          target_date: input.targetDate ?? null,
          color: input.color,
          save_percent: input.savePercent ?? null,
          start_date: input.startDate ?? null,
        })
        .eq("owner", userId)
        .eq("id", id)
        .select()
        .maybeSingle();
      if (error) throw new Error(error.message);
      return data ? mapSavingsGoal(data as SavingsGoalRow) : null;
    },

    async updateMonthStartDay(day) {
      const { error } = await supabase.rpc("set_month_start_day", { day });
      if (error) throw new Error(error.message);
    },

    async updateUserSettings(settings) {
      const { error } = await supabase.from("user_settings").upsert({
        owner: userId,
        alert_threshold_percent: settings.alertThresholdPercent,
        savings_floor_cents: settings.savingsFloorCents.toString(),
      });
      if (error) throw new Error(error.message);
    },
  };
}
