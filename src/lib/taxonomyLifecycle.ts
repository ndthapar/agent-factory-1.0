import { q, run } from './sql';
import { TAXONOMY_VERSION, validateRunRequest } from './request';
import type { TaskSpec, TaskTaxonomy } from './request';
import type { TaskRow } from '../types/control-plane';

export interface TaskMetadata {
  taxonomy: TaskTaxonomy;
  complexity: string | null;
  risk: string | null;
  uncertainty: string | null;
  required_tools: string[];
}
export interface RoutingContext extends TaskMetadata {
  review_required: true;
  provisional: true;
  comparable_attempts: number;
  policy: 'approved-role-only';
}
export interface ModelAttempt {
  provider: string;
  model: string;
  status: 'started' | 'succeeded' | 'failed';
}
export const RUNTIME = 'agent-factory-model-call/v1';
const notRun = () => ({ status: 'not_run', evidence: [] });

export function taskMetadata(task: TaskSpec): TaskMetadata {
  return { taxonomy: task.taxonomy, complexity: task.complexity ?? null, risk: task.risk ?? null,
    uncertainty: task.uncertainty ?? null, required_tools: task.required_tools ?? [] };
}

/** Legacy rows are explicitly unmapped at read time; no topic labels are invented. */
export function readMetadata(task: TaskRow): TaskMetadata | null {
  if (task.metadata_json == null) return { taxonomy: { version: TAXONOMY_VERSION, status: 'unmapped', category_ids: [] }, complexity: null, risk: null, uncertainty: null, required_tools: [] };
  const value: unknown = JSON.parse(task.metadata_json);
  if (typeof value !== 'object' || value === null) throw new Error('Invalid stored task metadata');
  const metadata = value as Record<string, unknown>;
  const input = { ...task, taxonomy: metadata.taxonomy,
    complexity: metadata.complexity ?? undefined, risk: metadata.risk ?? undefined,
    uncertainty: metadata.uncertainty ?? undefined, required_tools: metadata.required_tools };
  const result = validateRunRequest({ contract_version: '1', project_id: 'stored', goal: 'stored', tasks: [input] }, { projects: ['stored'], roles: [task.role] });
  if (!result.ok) throw new Error('Invalid stored task metadata: ' + result.error);
  return taskMetadata(result.value.tasks[0]!);
}

export async function routingContext(db: D1Database, projectId: string, metadata: TaskMetadata): Promise<RoutingContext> {
  const rows = await q<{ n: number }>(db,
    `SELECT COUNT(*) AS n FROM task_attempts a
     WHERE a.project_id=? AND json_extract(a.metadata_json,'$.taxonomy.version')=?
       AND EXISTS (SELECT 1 FROM json_each(a.metadata_json,'$.taxonomy.category_ids') j
                   WHERE j.value IN (SELECT value FROM json_each(?)))`,
    [projectId, metadata.taxonomy.version, JSON.stringify(metadata.taxonomy.category_ids)]);
  // Comparable topic counts are context, not evidence of capability or permission.
  return { ...metadata, review_required: true, provisional: true,
    comparable_attempts: rows[0]?.n ?? 0, policy: 'approved-role-only' };
}

export async function recordAttempt(db: D1Database, task: TaskRow, projectId: string, metadata: TaskMetadata,
  routing: RoutingContext | null, models: ModelAttempt[], result: { status: 'succeeded' | 'failed'; provider?: string; model?: string; result_ref?: string; error?: string }) {
  await run(db,
    `INSERT INTO task_attempts (attempt_id,task_id,run_id,project_id,status,metadata_json,provider,model,
      runtime,routing_json,model_attempts_json,checks_json,review_json,result_ref,error)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
    [crypto.randomUUID(), task.task_id, task.run_id, projectId, result.status, JSON.stringify(metadata),
      result.provider ?? models.at(-1)?.provider ?? null, result.model ?? models.at(-1)?.model ?? null,
      RUNTIME, JSON.stringify(routing), JSON.stringify(models), JSON.stringify(notRun()), JSON.stringify(notRun()),
      result.result_ref ?? null, result.error ?? null]);
}

interface AttemptRow {
  status: string; provider: string | null; model: string | null; runtime: string;
  metadata_json: string; routing_json: string; model_attempts_json: string;
  checks_json: string; review_json: string; error: string | null;
  [key: string]: unknown;
}

export async function retrieveByCategory(db: D1Database, projectId: string, categoryId: string) {
  const tasks = await q<TaskRow>(db,
    `SELECT t.* FROM tasks t JOIN runs r ON r.run_id=t.run_id
      WHERE r.project_id=? AND json_extract(t.metadata_json,'$.taxonomy.version')=?
        AND EXISTS (SELECT 1 FROM json_each(t.metadata_json,'$.taxonomy.category_ids') WHERE value=?)
      ORDER BY t.rowid DESC LIMIT 100`, [projectId, TAXONOMY_VERSION, categoryId]);
  return Promise.all(tasks.map(async task => {
    const attempts = await q<AttemptRow>(db, 'SELECT * FROM task_attempts WHERE task_id=? AND project_id=? ORDER BY rowid', [task.task_id, projectId]);
    const reviews = await q(db, 'SELECT v.* FROM reviews v JOIN tasks t ON t.task_id=v.task_id JOIN runs r ON r.run_id=t.run_id WHERE v.task_id=? AND v.run_id=t.run_id AND r.project_id=? ORDER BY v.review_id', [task.task_id, projectId]);
    return { task_id: task.task_id, run_id: task.run_id, status: task.status, ...readMetadata(task),
      attempts: attempts.map(row => ({ ...row, metadata: JSON.parse(row.metadata_json), routing: JSON.parse(row.routing_json),
        model_attempts: JSON.parse(row.model_attempts_json), checks: JSON.parse(row.checks_json), review: JSON.parse(row.review_json) })),
      // Historical UI reviews are task-level evidence; do not misattribute them to a coding attempt.
      task_reviews: reviews };
  }));
}
