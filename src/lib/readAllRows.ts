// Fetch complete, deterministically ordered lists before replacing the cache.
// A failure returns no partial list, so a partial response cannot erase cached
// history or make totals appear complete.
export async function readAllRows<T, E>(query: {
  range(from: number, to: number): PromiseLike<{ data: T[] | null; error: E | null }>;
}) {
  const rows: T[] = [];
  const pageSize = 500;
  for (let from = 0; ; from += pageSize) {
    const { data, error } = await query.range(from, from + pageSize - 1);
    if (error) return { data: [] as T[], error };
    rows.push(...(data ?? []));
    if (!data || data.length < pageSize) return { data: rows, error: null };
  }
}
