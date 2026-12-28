interface PageResult<T> {
  data: T[] | null;
  error: { message: string } | null;
  count?: number | null;
}

/** Supabase returns at most 1,000 rows per request by default. */
export const PAGE_SIZE = 1000;

/**
 * Reads every row of a query, one page at a time. Without this, anything past
 * the first 1,000 rows is silently missing - from totals, and from backups.
 * `page` must apply a stable order so rows can't move between pages, and
 * should ask for an exact count, which saves a last empty request. It never
 * assumes a short page is the last one, as a project's row limit can be lower.
 */
export async function fetchAllPages<T>(
  page: (from: number, to: number) => PromiseLike<PageResult<unknown>>,
): Promise<T[]> {
  const rows: T[] = [];
  for (;;) {
    const { data, error, count } = await page(
      rows.length,
      rows.length + PAGE_SIZE - 1,
    );
    if (error) throw new Error(error.message);
    if (!data || data.length === 0) return rows;
    for (const row of data as T[]) rows.push(row);
    if (count != null && rows.length >= count) return rows;
  }
}
