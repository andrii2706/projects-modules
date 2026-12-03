/**
 * The rows of `UPDATE … RETURNING` / `DELETE … RETURNING` through DataSource.query: the driver of Postgres in
 * TypeORM gives `[rows, count]` for these (and just the rows for SELECT / INSERT).
 */
export function returned<T>(result: unknown): T[] {
  if (Array.isArray(result) && result.length === 2 && Array.isArray(result[0]) && typeof result[1] === 'number') {
    return result[0] as T[];
  }
  return (result ?? []) as T[];
}
