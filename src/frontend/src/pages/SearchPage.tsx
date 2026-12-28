import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useCallback, useMemo, useState } from "react";
import { PageTitle } from "../components/Art";
import { QueryErrorState } from "../components/QueryErrorState";
import {
  useAllBudgets,
  useGetExpensesInRange,
  useSearchExpenses,
} from "../hooks/useBudget";
import { toLocalISODate } from "../lib/localDate";
import { formatCents, formatMoney } from "../types";

// ─── Helpers ──────────────────────────────────────────────────────────────────

function todayISO() {
  return toLocalISODate();
}

function daysAgoISO(days: number) {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return toLocalISODate(d);
}

function formatDate(iso: string) {
  const [y, m, d] = iso.split("-");
  return new Date(Number(y), Number(m) - 1, Number(d)).toLocaleDateString(
    "en-GB",
    {
      day: "2-digit",
      month: "short",
      year: "numeric",
    },
  );
}

// ─── Types ────────────────────────────────────────────────────────────────────

interface FilterState {
  query: string;
  budgetName: string; // "" = all. Budgets are new rows each month, joined by name.
  startDate: string;
  endDate: string;
  minAmount: string;
  maxAmount: string;
}

/** Worked out on opening, as an installed app can stay open for days. */
const defaultFilters = (): FilterState => ({
  query: "",
  budgetName: "",
  startDate: daysAgoISO(30),
  endDate: todayISO(),
  minAmount: "",
  maxAmount: "",
});

// ─── Component ────────────────────────────────────────────────────────────────

export function SearchPage() {
  const [defaults] = useState(defaultFilters);
  const [filters, setFilters] = useState<FilterState>(defaults);
  const [submitted, setSubmitted] = useState(false);

  const { data: allBudgets = [] } = useAllBudgets();
  const budgetNames = useMemo(
    () => [...new Set(allBudgets.map((b) => b.name))].sort(),
    [allBudgets],
  );

  // Build search params - only search once user has interacted or use default date range
  const searchParams = useMemo(() => {
    const minAmt =
      filters.minAmount !== ""
        ? Number.parseFloat(filters.minAmount)
        : undefined;
    const maxAmt =
      filters.maxAmount !== ""
        ? Number.parseFloat(filters.maxAmount)
        : undefined;
    return {
      startDate: filters.startDate,
      endDate: filters.endDate,
      query: filters.query.trim() || undefined,
      minAmountCents: minAmt,
      maxAmountCents: maxAmt,
    };
  }, [filters]);

  const hasActiveFilters =
    filters.query !== "" ||
    filters.budgetName !== "" ||
    filters.startDate !== defaults.startDate ||
    filters.endDate !== defaults.endDate ||
    filters.minAmount !== "" ||
    filters.maxAmount !== "";

  // Use searchExpenses when any filter is active, else getExpensesInRange for default 30-day view
  const shouldSearch = hasActiveFilters || submitted;
  const {
    data: searchResults,
    isLoading: searchLoading,
    isError: searchError,
    refetch: refetchSearch,
  } = useSearchExpenses(shouldSearch ? searchParams : null);
  const {
    data: defaultResults,
    isLoading: defaultLoading,
    isError: defaultError,
    refetch: refetchDefault,
  } = useGetExpensesInRange(
    defaults.startDate,
    defaults.endDate,
    !shouldSearch,
  );

  // Build budget lookup map
  const budgetMap = useMemo(() => {
    const map: Record<
      string,
      { name: string; category: string; color: string }
    > = {};
    for (const b of allBudgets) {
      map[b.id.toString()] = {
        name: b.name,
        category: b.category,
        color: b.color,
      };
    }
    return map;
  }, [allBudgets]);

  const results = useMemo(
    () =>
      ((shouldSearch ? searchResults : defaultResults) ?? [])
        .filter(
          (e) =>
            filters.budgetName === "" ||
            budgetMap[e.budgetId.toString()]?.name === filters.budgetName,
        )
        .sort((a, b) => b.date.localeCompare(a.date)),
    [
      shouldSearch,
      searchResults,
      defaultResults,
      filters.budgetName,
      budgetMap,
    ],
  );
  const isLoading = shouldSearch ? searchLoading : defaultLoading;
  const isError = shouldSearch ? searchError : defaultError;
  const retry = shouldSearch ? refetchSearch : refetchDefault;

  const totalCents = useMemo(
    () => results.reduce((sum, e) => sum + Number(e.amountCents), 0),
    [results],
  );

  const set = useCallback(
    <K extends keyof FilterState>(key: K, val: FilterState[K]) => {
      setFilters((prev) => ({ ...prev, [key]: val }));
      setSubmitted(true);
    },
    [],
  );

  const clearFilters = useCallback(() => {
    setFilters(defaults);
    setSubmitted(false);
  }, [defaults]);

  return (
    <div className="flex flex-col min-h-screen bg-background">
      {/* Page header */}
      <div className="px-4 md:px-6 pt-6 pb-1">
        <div className="max-w-5xl mx-auto">
          <PageTitle
            title="Search"
            sub="Find any expense by name, date or amount"
            art="glass"
          />
        </div>
      </div>

      <div className="flex-1 px-4 md:px-6 py-6 max-w-5xl mx-auto w-full space-y-6">
        {/* Filter panel */}
        <div className="bg-card border border-border rounded-xl shadow-subtle p-5 space-y-4">
          <div className="flex items-center justify-between mb-1">
            <div className="text-sm font-semibold text-foreground">Filters</div>
            {hasActiveFilters && (
              <Button
                variant="ghost"
                size="sm"
                onClick={clearFilters}
                className="h-7 px-2 text-xs text-muted-foreground hover:text-destructive"
              >
                Clear all
              </Button>
            )}
          </div>

          {/* Text search */}
          <div className="space-y-1.5">
            <Label
              htmlFor="search-query"
              className="text-xs text-muted-foreground font-medium"
            >
              Keyword
            </Label>
            <Input
              id="search-query"
              placeholder="Search by notes or description…"
              value={filters.query}
              onChange={(e) => set("query", e.target.value)}
              className="h-9 text-sm bg-background border-input"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {/* Category filter */}
            <div className="space-y-1.5">
              <Label
                htmlFor="search-category"
                className="text-xs text-muted-foreground font-medium"
              >
                Category
              </Label>
              <select
                id="search-category"
                value={filters.budgetName}
                onChange={(e) => set("budgetName", e.target.value)}
                className="w-full h-9 rounded-md border border-input bg-background px-3 text-sm focus:outline-none focus:ring-2 focus:ring-ring/60 text-foreground"
              >
                <option value="">All categories</option>
                {budgetNames.map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </select>
            </div>

            {/* Start date */}
            <div className="space-y-1.5">
              <Label
                htmlFor="search-start"
                className="text-xs text-muted-foreground font-medium"
              >
                From date
              </Label>
              <Input
                id="search-start"
                type="date"
                value={filters.startDate}
                max={filters.endDate}
                onChange={(e) => set("startDate", e.target.value)}
                className="h-9 text-sm bg-background border-input"
              />
            </div>

            {/* End date */}
            <div className="space-y-1.5">
              <Label
                htmlFor="search-end"
                className="text-xs text-muted-foreground font-medium"
              >
                To date
              </Label>
              <Input
                id="search-end"
                type="date"
                value={filters.endDate}
                min={filters.startDate}
                max={todayISO()}
                onChange={(e) => set("endDate", e.target.value)}
                className="h-9 text-sm bg-background border-input"
              />
            </div>

            {/* Amount range */}
            <div className="space-y-1.5">
              <Label className="text-xs text-muted-foreground font-medium">
                Amount (N$)
              </Label>
              <div className="flex items-center gap-1.5">
                <Input
                  placeholder="Min"
                  type="number"
                  min={0}
                  value={filters.minAmount}
                  onChange={(e) => set("minAmount", e.target.value)}
                  className="h-9 text-sm bg-background border-input w-full"
                />
                <span className="text-muted-foreground text-xs flex-shrink-0">
                  –
                </span>
                <Input
                  placeholder="Max"
                  type="number"
                  min={0}
                  value={filters.maxAmount}
                  onChange={(e) => set("maxAmount", e.target.value)}
                  className="h-9 text-sm bg-background border-input w-full"
                />
              </div>
            </div>
          </div>
        </div>

        {/* Summary stats */}
        {!isLoading && results.length > 0 && (
          <div className="grid grid-cols-2 gap-4">
            <div className="bg-card border border-border rounded-xl p-4 shadow-subtle">
              <p className="text-xs text-muted-foreground font-medium mb-1">
                Results
              </p>
              <p className="text-xl md:text-2xl font-display font-bold tabular-nums text-foreground">
                {results.length}
              </p>
              <p className="text-xs text-muted-foreground mt-0.5">
                expenses found
              </p>
            </div>
            <div className="bg-card border border-border rounded-xl p-4 shadow-subtle">
              <p className="text-xs text-muted-foreground font-medium mb-1">
                Total Spent
              </p>
              <p className="text-xl md:text-2xl font-display font-bold tabular-nums text-primary">
                {formatMoney(totalCents)}
              </p>
              <p className="text-xs text-muted-foreground mt-0.5">
                across all results
              </p>
            </div>
          </div>
        )}

        {/* Results */}
        <div className="bg-card border border-border rounded-xl shadow-subtle overflow-hidden">
          <div className="px-5 py-3.5 border-b border-border flex items-center justify-between">
            <span className="text-sm font-semibold text-foreground">
              {hasActiveFilters || submitted
                ? "Search Results"
                : "Last 30 Days"}
            </span>
            {!isLoading && (
              <span className="text-xs text-muted-foreground">
                {results.length} expense{results.length !== 1 ? "s" : ""}
              </span>
            )}
          </div>

          {isError ? (
            <div className="p-5">
              <QueryErrorState onRetry={retry} />
            </div>
          ) : isLoading ? (
            <div className="p-5 space-y-3">
              {[1, 2, 3, 4, 5].map((i) => (
                <Skeleton key={i} className="h-12 rounded-lg" />
              ))}
            </div>
          ) : results.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-16 px-6 text-center">
              <h3 className="font-semibold text-base text-foreground mb-1">
                No expenses found
              </h3>
              <p className="text-sm text-muted-foreground max-w-xs">
                {hasActiveFilters
                  ? "Try adjusting your filters - change the date range, clear the keyword, or select a different category."
                  : "No expenses were recorded in the last 30 days. Start adding expenses to your budgets!"}
              </p>
              {hasActiveFilters && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={clearFilters}
                  className="mt-4"
                >
                  Clear filters
                </Button>
              )}
            </div>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/30 hover:bg-muted/30">
                    <TableHead className="text-xs font-semibold text-muted-foreground w-28">
                      Date
                    </TableHead>
                    <TableHead className="text-xs font-semibold text-muted-foreground">
                      Category
                    </TableHead>
                    <TableHead className="text-xs font-semibold text-muted-foreground">
                      Notes
                    </TableHead>
                    <TableHead className="text-xs font-semibold text-muted-foreground text-right w-28">
                      Amount
                    </TableHead>
                    <TableHead className="text-xs font-semibold text-muted-foreground w-16 text-center">
                      Receipt
                    </TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {results.map((expense, _idx) => {
                    const budget = budgetMap[expense.budgetId.toString()];
                    return (
                      <TableRow
                        key={expense.id.toString()}
                        className="hover:bg-muted/30 transition-colors duration-150"
                      >
                        <TableCell className="text-xs text-muted-foreground font-mono">
                          {formatDate(expense.date)}
                        </TableCell>
                        <TableCell>
                          <div className="min-w-0">
                            <p className="text-sm font-medium text-foreground truncate">
                              {budget?.name ?? "Unknown"}
                            </p>
                            {budget && (
                              <p className="text-xs text-muted-foreground truncate">
                                {budget.category}
                              </p>
                            )}
                          </div>
                        </TableCell>
                        <TableCell className="max-w-xs">
                          {expense.notes ? (
                            <p
                              className="text-sm text-foreground/80 truncate"
                              title={expense.notes}
                            >
                              {expense.notes}
                            </p>
                          ) : (
                            <span className="text-xs text-muted-foreground italic">
                              No notes
                            </span>
                          )}
                        </TableCell>
                        <TableCell className="text-right">
                          <span className="font-mono font-semibold text-sm text-foreground">
                            {formatCents(expense.amountCents)}
                          </span>
                        </TableCell>
                        <TableCell className="text-center">
                          {expense.receiptUrl ? (
                            <a
                              href={expense.receiptUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                            >
                              <Badge
                                variant="secondary"
                                className="text-xs px-1.5 py-0.5 cursor-pointer hover:bg-primary/10 transition-colors"
                              >
                                View
                              </Badge>
                            </a>
                          ) : (
                            <span className="text-muted-foreground/30 text-xs">
                              -
                            </span>
                          )}
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
