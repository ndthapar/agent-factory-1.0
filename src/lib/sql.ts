/** Thin D1 wrapper. Exists to force parameterized queries and to catch the two
 *  things that silently corrupt writes to this D1: non-ASCII in literals, and
 *  more than 3 UNION ALL branches in one statement. */

/** D1 rejects some non-ASCII in string literals; fail in dev rather than write mojibake. */
export function assertAscii(sql: string): void {
  // eslint-disable-next-line no-control-regex
  const bad = sql.match(/[^\x00-\x7F]/);
  if (bad) {
    throw new Error(`non-ASCII character ${JSON.stringify(bad[0])} in SQL literal`);
  }
}

export function assertUnionLimit(sql: string): void {
  const branches = (sql.match(/\bUNION\s+ALL\b/gi) ?? []).length;
  if (branches > 3) {
    throw new Error(`${branches + 1} UNION ALL branches; max 3 per statement`);
  }
}

/** Double single quotes for the rare literal that cannot be parameterized. */
export function esc(value: string): string {
  return value.replace(/'/g, "''");
}

export async function q<T>(db: D1Database, sql: string, params: unknown[] = []): Promise<T[]> {
  assertAscii(sql);
  assertUnionLimit(sql);
  const res = await db
    .prepare(sql)
    .bind(...(params as never[]))
    .all<T>();
  return res.results ?? [];
}

export async function one<T>(
  db: D1Database,
  sql: string,
  params: unknown[] = [],
): Promise<T | null> {
  const rows = await q<T>(db, sql, params);
  return rows[0] ?? null;
}

export async function run(db: D1Database, sql: string, params: unknown[] = []): Promise<D1Result> {
  assertAscii(sql);
  assertUnionLimit(sql);
  return db
    .prepare(sql)
    .bind(...(params as never[]))
    .run();
}
