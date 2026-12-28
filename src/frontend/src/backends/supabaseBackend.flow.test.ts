import { beforeEach, describe, expect, it, vi } from "vitest";

type Row = Record<string, unknown>;
const db: Record<string, Row[]> = {};
const removedFiles: string[] = [];
let nextId = 1000;

/** Just enough of supabase-js for the backend, including the 1,000 row cap. */
function from(table: string) {
  const filters: ((r: Row) => boolean)[] = [];
  let action: "select" | "insert" | "update" | "delete" = "select";
  let payload: Row[] = [];
  let range: [number, number] | null = null;
  let single = false;
  let head = false;
  const add = (f: (r: Row) => boolean) => {
    filters.push(f);
    return q;
  };
  const run = () => {
    db[table] ??= [];
    let rows: Row[];
    if (action === "insert") {
      rows = payload.map((r) => ({
        id: nextId++,
        created_at: "2026-12-01",
        ...r,
      }));
      db[table].push(...rows);
    } else {
      rows = db[table].filter((r) => filters.every((f) => f(r)));
      if (action === "update")
        for (const r of rows) Object.assign(r, payload[0]);
      if (action === "delete")
        db[table] = db[table].filter((r) => !rows.includes(r));
    }
    const count = rows.length;
    if (range) rows = rows.slice(range[0], range[1] + 1);
    rows = rows.slice(0, 1000);
    return {
      data: head ? null : single ? (rows[0] ?? null) : rows,
      error: null,
      count,
    };
  };
  const q = {
    select: (_c?: string, o?: { head?: boolean }) => {
      head = !!o?.head;
      return q;
    },
    insert: (r: Row | Row[]) => {
      action = "insert";
      payload = [r].flat();
      return q;
    },
    upsert: (r: Row | Row[]) => q.insert(r),
    update: (r: Row) => {
      action = "update";
      payload = [r];
      return q;
    },
    delete: () => {
      action = "delete";
      return q;
    },
    eq: (k: string, v: unknown) => add((r) => String(r[k]) === String(v)),
    in: (k: string, v: unknown[]) =>
      add((r) => v.map(String).includes(String(r[k]))),
    gte: (k: string, v: string) => add((r) => String(r[k]) >= v),
    lt: (k: string, v: string) => add((r) => String(r[k]) < v),
    lte: (k: string, v: string) => add((r) => String(r[k]) <= v),
    order: () => q,
    range: (a: number, b: number) => {
      range = [a, b];
      return q;
    },
    maybeSingle: () => {
      single = true;
      return q;
    },
    single: () => q.maybeSingle(),
    // biome-ignore lint/suspicious/noThenProperty: supabase-js query builders are thenables
    then: (ok: (v: unknown) => unknown, bad?: (e: unknown) => unknown) =>
      Promise.resolve().then(run).then(ok, bad),
  };
  return q;
}

vi.mock("../lib/supabaseClient", () => ({
  supabase: {
    from: (t: string) => from(t),
    storage: {
      from: () => ({
        remove: async (paths: string[]) => {
          removedFiles.push(...paths);
          return { error: null };
        },
        createSignedUrls: async () => ({ data: [] }),
      }),
    },
  },
}));

const { createSupabaseBackend } = await import("./supabaseBackend");
const api = createSupabaseBackend("me");

const budget = (id: number, name: string, year: number, month: number) => ({
  id,
  owner: "me",
  name,
  year,
  month,
  limit_cents: "500000",
  color: "#000",
  category: name,
  rollover: false,
  created_at: "2026-01-01",
});
const template = (id: number, budget_id: number, extra: Row = {}) => ({
  id,
  owner: "me",
  budget_id,
  name: "Flat",
  amount_cents: "400000",
  day_of_month: 1,
  frequency: "monthly",
  anchor_month: null,
  notes: null,
  created_at: "2026-01-01",
  ...extra,
});
const expense = (id: number, budget_id: number, date: string, extra = {}) => ({
  id,
  owner: "me",
  budget_id,
  date,
  amount_cents: "100",
  notes: null,
  receipt_url: null,
  recurring_template_id: null,
  split_group_id: null,
  created_at: "2026-01-01",
  ...extra,
});

beforeEach(() => {
  for (const key of Object.keys(db)) delete db[key];
  removedFiles.length = 0;
});

describe("recurring bills across months", () => {
  it("counts a bill set up in November in January's total, once", async () => {
    db.budgets = [budget(1, "Rent", 2026, 11), budget(2, "Rent", 2027, 1)];
    db.recurring_templates = [template(7, 1)];

    await api.applyRecurringTemplates(2027n, 1n);
    await api.applyRecurringTemplates(2027n, 1n);

    expect(db.expenses).toHaveLength(1);
    const summary = await api.getMonthlySummary(2027n, 1n);
    expect(summary.totalSpentCents).toBe(400000n);
    expect(await api.listRecurringTemplates(2n)).toHaveLength(1);
  });

  it("waits for the month's budget instead of using an old one", async () => {
    db.budgets = [budget(1, "Rent", 2026, 11)];
    db.recurring_templates = [template(7, 1)];
    await api.applyRecurringTemplates(2027n, 1n);
    expect(db.expenses ?? []).toHaveLength(0);

    db.budgets.push(budget(2, "Rent", 2027, 1));
    await api.applyRecurringTemplates(2027n, 1n);
    expect(db.expenses).toHaveLength(1);
    expect(db.expenses[0].budget_id).toBe(2);
  });

  it("moves an expense an earlier version filed under the old month", async () => {
    db.budgets = [budget(1, "Rent", 2026, 11), budget(2, "Rent", 2026, 12)];
    db.recurring_templates = [template(7, 1)];
    db.expenses = [expense(50, 1, "2026-12-01", { recurring_template_id: 7 })];
    await api.applyRecurringTemplates(2026n, 12n);
    expect(db.expenses).toHaveLength(1);
    expect(db.expenses[0].budget_id).toBe(2);
  });

  it("doesn't add a bill again after its date was edited", async () => {
    db.budgets = [budget(1, "Rent", 2026, 12)];
    db.recurring_templates = [template(7, 1)];
    db.expenses = [expense(50, 1, "2026-12-03", { recurring_template_id: 7 })];
    await api.applyRecurringTemplates(2026n, 12n);
    expect(db.expenses).toHaveLength(1);
  });

  it("applies a bill re-entered every month only once, and deletes it fully", async () => {
    db.budgets = [
      budget(1, "Rent", 2026, 11),
      budget(2, "Rent", 2026, 12),
      budget(3, "Rent", 2027, 1),
    ];
    db.recurring_templates = [template(7, 1), template(8, 2)];
    await api.applyRecurringTemplates(2027n, 1n);
    expect(db.expenses.map((e) => e.recurring_template_id)).toEqual([8]);

    // November still shows the copy it had at the time.
    expect((await api.listRecurringTemplates(1n)).map((t) => t.id)).toEqual([
      7n,
    ]);
    await api.deleteRecurringTemplate(8n);
    expect(db.recurring_templates).toHaveLength(0);
  });
});

describe("more than 1,000 expenses", () => {
  it("are all in the backup and in the month's total", async () => {
    db.budgets = [budget(1, "Food", 2026, 12)];
    db.expenses = Array.from({ length: 2300 }, (_, i) =>
      expense(i + 1, 1, "2026-12-05"),
    );
    const backup = JSON.parse(await api.exportAllData());
    expect(backup.expenses).toHaveLength(2300);
    const summary = await api.getMonthlySummary(2026n, 12n);
    expect(summary.totalSpentCents).toBe(230000n);
  });
});

describe("split expense receipts", () => {
  it("keeps the photo until the last part is deleted", async () => {
    db.expenses = [
      expense(1, 1, "2026-12-05", { receipt_url: "me/slip.jpg" }),
      expense(2, 2, "2026-12-05", { receipt_url: "me/slip.jpg" }),
    ];
    await api.deleteExpense(1n);
    expect(removedFiles).toEqual([]);
    await api.deleteExpense(2n);
    expect(removedFiles).toEqual(["me/slip.jpg"]);
  });
});

describe("reading a report's data", () => {
  it("returns only income dated inside the range, both ends included", async () => {
    db.incomes = ["2026-12-31", "2027-01-01", "2027-01-31", "2027-02-01"].map(
      (date, i) => ({
        id: i + 1,
        owner: "me",
        source: "Salary",
        amount_cents: 100,
        date,
        notes: null,
        created_at: "2026-12-01",
      }),
    );
    const rows = await api.listIncomeInRange("2027-01-01", "2027-01-31");
    expect(rows.map((r) => r.id)).toEqual([2n, 3n]);
  });
});
