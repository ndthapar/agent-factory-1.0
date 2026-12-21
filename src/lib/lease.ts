/** Lease SQL lives here so it can be asserted without the workerd runtime.
 *  Every column must be table-qualified: tasks and runs both have run_id and
 *  status, and an unqualified reference is a D1 "ambiguous column name" error
 *  at runtime, not a compile error. */

export const LEASE_MINUTES = 20;

export function reapSql(): string {
  return `UPDATE tasks SET status='pending', lease_owner=NULL, lease_expires_at=NULL
          WHERE status='leased' AND lease_expires_at IS NOT NULL
            AND lease_expires_at < datetime('now')`;
}

export function candidateSql(scopedToRun: boolean): string {
  return `SELECT t.task_id FROM tasks t
            JOIN runs r ON r.run_id = t.run_id
           WHERE t.status='pending' AND r.status='open'${scopedToRun ? ' AND t.run_id = ?' : ''}
           ORDER BY t.rowid
           LIMIT ?`;
}

export function claimSql(): string {
  return `UPDATE tasks
             SET status='leased', lease_owner=?,
                 lease_expires_at=datetime('now','+${LEASE_MINUTES} minutes'),
                 attempts=attempts+1, started_at=datetime('now')
           WHERE task_id=? AND status='pending'`;
}
