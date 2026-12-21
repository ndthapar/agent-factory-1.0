import { describe, expect, it } from 'vitest';
import { candidateSql, claimSql, reapSql } from '../src/lib/lease';

describe('lease SQL', () => {
  it('qualifies run_id when scoping to one run', () => {
    // tasks and runs both have run_id; an unqualified ref is a D1 runtime error.
    expect(candidateSql(true)).toContain('AND t.run_id = ?');
    expect(candidateSql(true)).not.toMatch(/AND run_id = \?/);
  });

  it('omits the run scope entirely when unscoped', () => {
    expect(candidateSql(false)).not.toContain('run_id = ?');
  });

  it('qualifies every ambiguous column in the join', () => {
    for (const sql of [candidateSql(true), candidateSql(false)]) {
      const where = sql.slice(sql.indexOf('WHERE'));
      // every status/run_id reference in the WHERE clause carries a table alias
      for (const m of where.matchAll(/(^|[^.\w])(status|run_id)\b/g)) {
        expect(m[1]).toMatch(/[.]|[\s(]/);
        expect(where.slice(Math.max(0, m.index - 2), m.index + 1)).toMatch(/[tr]\.|[\s(]/);
      }
    }
  });

  it('claims only a still-pending row so two instances cannot double-claim', () => {
    expect(claimSql()).toContain("WHERE task_id=? AND status='pending'");
  });

  it('reaps only leases that have actually expired', () => {
    expect(reapSql()).toContain("status='leased'");
    expect(reapSql()).toContain('lease_expires_at < ');
  });
});
