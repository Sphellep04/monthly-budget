import type {
  Account,
  AccountInput,
  BillPayment,
  BillPaymentInput,
  Budget,
  BudgetTemplate,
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
  RecurringIncome,
  RecurringIncomeInput,
  RecurringTemplate,
  RecurringTemplateInput,
  ReceiptItem,
  SavingsDeposit,
  SavingsGoal,
  SavingsGoalInput,
  UpcomingBill,
  UserSettings,
} from "../types";

export interface BudgetInput {
  name: string;
  limitCents: bigint;
  color: string;
  category: string;
  year: bigint;
  month: bigint;
  rollover: boolean;
}

export interface ExpenseInput {
  budgetId: bigint;
  date: string;
  amountCents: bigint;
  notes?: string;
  receiptUrl?: string;
  items?: ReceiptItem[];
}

export interface ExpenseSplitInput {
  budgetId: bigint;
  amountCents: bigint;
}

export interface SplitExpenseInput {
  date: string;
  notes?: string;
  receiptUrl?: string;
  items?: ReceiptItem[];
  splits: ExpenseSplitInput[];
}

export interface BulkExpenseRow {
  date: string;
  amountCents: bigint;
  notes?: string;
}

export interface BulkCreateExpensesInput {
  budgetId: bigint;
  rows: BulkExpenseRow[];
}

/** Contract implemented by supabaseBackend.ts and consumed by useBudget.ts / useTemplates.ts. */
export interface Backend {
  /** All or none. Sending a deposit's id again doesn't add it twice. */
  addSavingsDeposits(deposits: SavingsDeposit[]): Promise<void>;
  applyBudgetTemplate(
    templateId: string,
    year: bigint,
    month: bigint,
  ): Promise<Budget[]>;
  applyRecurringIncomes(year: bigint, month: bigint): Promise<Income[]>;
  applyRecurringTemplates(year: bigint, month: bigint): Promise<Expense[]>;

  createAccount(input: AccountInput): Promise<Account>;
  createBillPayment(input: BillPaymentInput): Promise<BillPayment>;
  createBudget(input: BudgetInput): Promise<Budget>;
  /** Adds them all, or none if anything goes wrong. */
  createBudgets(inputs: BudgetInput[]): Promise<void>;
  createBudgetTemplate(input: BudgetTemplateInput): Promise<BudgetTemplate>;
  createCategory(name: string): Promise<Category>;
  createExpense(input: ExpenseInput): Promise<Expense>;
  createExpensesBulk(input: BulkCreateExpensesInput): Promise<Expense[]>;
  createSplitExpense(input: SplitExpenseInput): Promise<Expense[]>;
  createIncome(input: IncomeInput): Promise<Income>;
  /** Adds a statement's expenses together, then its income together. */
  importTransactions(
    expenses: ExpenseInput[],
    incomes: IncomeInput[],
  ): Promise<void>;
  createNote(title: string, content: string): Promise<Note>;
  createRecurringIncome(input: RecurringIncomeInput): Promise<RecurringIncome>;
  createRecurringTemplate(
    input: RecurringTemplateInput,
  ): Promise<RecurringTemplate>;
  createSavingsGoal(input: SavingsGoalInput): Promise<SavingsGoal>;

  /** Upserts a keyword -> category mapping; re-learning an existing keyword overwrites its category. */
  learnCategoryRule(keyword: string, category: string): Promise<CategoryRule>;
  deleteCategoryRule(id: bigint): Promise<boolean>;

  deleteAccount(id: bigint): Promise<boolean>;
  deleteBillPayment(id: string): Promise<boolean>;
  deleteBudget(id: bigint): Promise<boolean>;
  deleteBudgetTemplate(id: string): Promise<boolean>;
  deleteCategory(id: bigint): Promise<boolean>;
  deleteExpense(id: bigint): Promise<boolean>;
  deleteIncome(id: bigint): Promise<boolean>;
  deleteNote(id: string): Promise<boolean>;
  deleteRecurringIncome(id: bigint): Promise<boolean>;
  deleteRecurringTemplate(id: bigint): Promise<boolean>;
  deleteSavingsGoal(id: string): Promise<boolean>;

  exportAllData(): Promise<string>;

  getBillPayment(id: string): Promise<BillPayment | null>;
  getBudget(id: bigint): Promise<Budget | null>;
  getBudgetTemplate(id: string): Promise<BudgetTemplate | null>;
  /** What was spent on each of the month's budgets, up to `throughDay`. */
  getCategoryBreakdown(
    year: bigint,
    month: bigint,
    throughDay?: number,
  ): Promise<CategoryBreakdownPoint[]>;
  getCategoryBreakdownForRange(
    startDate: string,
    endDate: string,
  ): Promise<CategoryBreakdownPoint[]>;
  getCategoryTrend(
    budgetId: bigint,
    months: bigint,
    currentYear: bigint,
    currentMonth: bigint,
  ): Promise<CategoryTrendPoint[]>;
  getDailySpending(
    year: bigint,
    month: bigint,
  ): Promise<DailySpendingPoint[]>;
  getExpense(id: bigint): Promise<Expense | null>;
  getExpensesInRange(startDate: string, endDate: string): Promise<Expense[]>;
  getIncome(id: bigint): Promise<Income | null>;
  getMonthlySummary(year: bigint, month: bigint): Promise<MonthlySummary>;
  getMonthlyTrend(
    months: bigint,
    currentYear: bigint,
    currentMonth: bigint,
  ): Promise<MonthlyTrendPoint[]>;
  getRecurringIncome(id: bigint): Promise<RecurringIncome | null>;
  getRecurringTemplate(id: bigint): Promise<RecurringTemplate | null>;
  getSavingsGoal(id: string): Promise<SavingsGoal | null>;
  getUpcomingBills(withinDays: bigint): Promise<UpcomingBill[]>;
  getUserSettings(): Promise<UserSettings>;

  importAllData(json: string): Promise<boolean>;

  listAccounts(): Promise<Account[]>;
  listAllBudgets(): Promise<Budget[]>;
  listBillPayments(year: bigint, month: bigint): Promise<BillPayment[]>;
  listBudgets(year: bigint, month: bigint): Promise<Budget[]>;
  listBudgetTemplates(): Promise<BudgetTemplate[]>;
  listCategories(): Promise<Category[]>;
  listCategoryRules(): Promise<CategoryRule[]>;
  listExpenses(budgetId: bigint): Promise<Expense[]>;
  listExpensesWithReceipts(): Promise<Expense[]>;
  listIncome(year: bigint, month: bigint): Promise<Income[]>;
  listIncomeInRange(startDate: string, endDate: string): Promise<Income[]>;
  listNotes(): Promise<Note[]>;
  listRecurringIncomes(): Promise<RecurringIncome[]>;
  listRecurringTemplates(budgetId: bigint): Promise<RecurringTemplate[]>;
  listSavingsDeposits(goalId: string): Promise<SavingsDeposit[]>;
  listSavingsGoals(): Promise<SavingsGoal[]>;
  removeSavingsDeposit(id: string): Promise<void>;

  searchExpenses(
    startDate: string,
    endDate: string,
    queryText: string | null,
    minAmountCents: bigint | null,
    maxAmountCents: bigint | null,
  ): Promise<Expense[]>;

  updateAccount(id: bigint, input: AccountInput): Promise<Account | null>;
  updateBillPayment(
    id: string,
    input: BillPaymentInput,
  ): Promise<BillPayment | null>;
  updateBudget(id: bigint, input: BudgetInput): Promise<Budget | null>;
  renameBudgets(ids: bigint[], name: string): Promise<void>;
  updateBudgetTemplate(
    id: string,
    input: BudgetTemplateInput,
  ): Promise<BudgetTemplate | null>;
  updateExpense(id: bigint, input: ExpenseInput): Promise<Expense | null>;
  updateIncome(id: bigint, input: IncomeInput): Promise<Income | null>;
  updateNote(id: string, title: string, content: string): Promise<Note | null>;
  updateRecurringIncome(
    id: bigint,
    input: RecurringIncomeInput,
  ): Promise<RecurringIncome | null>;
  updateRecurringTemplate(
    id: bigint,
    input: RecurringTemplateInput,
  ): Promise<RecurringTemplate | null>;
  updateSavingsGoal(
    id: string,
    input: SavingsGoalInput,
  ): Promise<SavingsGoal | null>;
  /** Also moves what's already saved into the months it then belongs to. */
  updateMonthStartDay(day: number): Promise<void>;
  updateUserSettings(
    settings: Omit<UserSettings, "monthStartDay">,
  ): Promise<void>;
}
