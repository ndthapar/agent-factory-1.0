/** Minimal D1 stand-in: route SQL to canned rows by substring match, and record
 *  every write so tests can assert on what was inserted. */
export interface Write {
  sql: string;
  params: unknown[];
}

export function fakeD1(tables: Record<string, unknown[]>) {
  const writes: Write[] = [];

  const match = (sql: string): unknown[] => {
    const s = sql.toLowerCase();
    for (const [name, rows] of Object.entries(tables)) {
      if (new RegExp(`\\bfrom\\s+${name}\\b`).test(s)) return rows;
    }
    return [];
  };

  const db = {
    prepare(sql: string) {
      return {
        bind(...params: unknown[]) {
          return {
            async all<T>() {
              return { results: match(sql) as T[], success: true, meta: {} };
            },
            async run() {
              writes.push({ sql, params });
              return { success: true, meta: { changes: 1 } };
            },
          };
        },
      };
    },
  } as unknown as D1Database;

  return { db, writes };
}
