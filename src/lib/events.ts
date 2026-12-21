import { run } from './sql';

export async function logEvent(
  db: D1Database,
  runId: string | null,
  kind: string,
  detail: string,
): Promise<void> {
  await run(
    db,
    "INSERT INTO events (run_id, kind, detail, created_at) VALUES (?,?,?,datetime('now'))",
    [runId, kind, detail.slice(0, 2000)],
  );
}
