/// <reference types="node" />
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { afterEach, expect, it, vi } from 'vitest';
import type { Env } from '../src/types/env';
vi.mock('cloudflare:workers', () => ({ WorkflowEntrypoint: class { constructor(_ctx: unknown, public env: Env) {} } }));
vi.mock('../src/agents/FactoryAgent', () => ({ FactoryAgent: class {} }));
vi.mock('../src/lib/router', () => ({ callModel: vi.fn() }));
vi.mock('../src/lib/agentHealth', async () => ({ ...await vi.importActual<typeof import('../src/lib/agentHealth')>('../src/lib/agentHealth'), reportOutcome: vi.fn() }));
import app from '../src/index';
import { ControllerWorkflow } from '../src/workflows/controller';
import { callModel } from '../src/lib/router';

const databases: DatabaseSync[] = [];
afterEach(() => { databases.splice(0).forEach(db => db.close()); vi.resetAllMocks(); });
const taxonomy = { version: 'swe-qa-pro-2603.16124v1', status: 'labeled', category_ids: ['0.0', '6.1'] };
function fixture() {
  const sqlite = new DatabaseSync(':memory:'); databases.push(sqlite);
  sqlite.exec(readFileSync('schema.snapshot.sql', 'utf8').replace('CREATE TABLE sqlite_sequence(name,seq);', ''));
  sqlite.exec(readFileSync('sql/migrations/0001-task-taxonomy.sql', 'utf8'));
  const db = { prepare(sql: string) { return { bind(...params: SQLInputValue[]) { return {
    async all() { return { results: sqlite.prepare(sql).all(...params) }; },
    async run() { return { meta: { changes: Number(sqlite.prepare(sql).run(...params).changes) } }; },
  }; } }; } } as unknown as D1Database;
  const env = { CONTROL_DB: db, FACTORY_ADMIN_TOKEN: 'offline', REQUEST_POLICY_JSON: JSON.stringify({ projects: ['local-fixture'], roles: ['coder'] }), CONTROLLER: { create: vi.fn().mockResolvedValue({ id: 'local-workflow' }) }, ARTIFACTS: { put: vi.fn().mockResolvedValue(undefined) } } as unknown as Env;
  const invoke = (path: string, body?: unknown, authorized = true) => app.fetch(new Request('https://fixture.invalid' + path, { method: body ? 'POST' : 'GET', headers: authorized ? { authorization: 'Bearer offline', 'content-type': 'application/json' } : {}, ...(body ? { body: JSON.stringify(body) } : {}) }), env);
  const controller = new ControllerWorkflow({} as ExecutionContext, env) as unknown as { executeTask(id: string): Promise<unknown> };
  return { sqlite, env, invoke, controller };
}
async function prepare(f: ReturnType<typeof fixture>, tools: string[] = []) {
  const response = await f.invoke('/run', { contract_version: '1', project_id: 'local-fixture', goal: 'Taxonomy lifecycle', tasks: [{ agent_key: 'a', role: 'coder', brief: 'Validate request', taxonomy, complexity: 'small', risk: 'low', uncertainty: 'low', required_tools: tools }] });
  expect(response.status).toBe(200);
  return String(f.sqlite.prepare('SELECT task_id FROM tasks').get()!.task_id);
}
it('retains labels, dimensions, model/runtime and success plus failure attempts for category retrieval', async () => {
  const f = fixture(); const taskId = await prepare(f);
  const stored = JSON.parse(String(f.sqlite.prepare('SELECT metadata_json FROM tasks').get()!.metadata_json));
  expect(stored.taxonomy).toEqual(taxonomy); expect(stored.complexity).toBe('small');
  vi.mocked(callModel).mockResolvedValueOnce({ text: 'done', provider: 'offline-provider', model: 'exact-model-id', latency_ms: 1, cost_usd: null, usedFallback: false, usage: { input_tokens: 1, output_tokens: 1, cache_read_tokens: null, cache_write_tokens: null, reasoning_tokens: null } });
  await f.controller.executeTask(taskId);
  vi.mocked(callModel).mockRejectedValueOnce(new Error('offline injected failure'));
  await f.controller.executeTask(taskId);
  const response = await f.invoke('/tasks?project_id=local-fixture&category_id=0.0&taxonomy_version=' + taxonomy.version);
  expect(response.status).toBe(200);
  const body = await response.json() as { tasks: Array<{ taxonomy: unknown; attempts: Array<Record<string, unknown>> }> };
  expect(body.tasks).toHaveLength(1); expect(body.tasks[0]!.taxonomy).toEqual(taxonomy);
  const attempts = body.tasks[0]!.attempts;
  expect(attempts.map(a => a.status).sort()).toEqual(['failed', 'succeeded']);
  const success = attempts.find(a => a.status === 'succeeded')!;
  expect(success.model).toBe('exact-model-id'); expect(success.provider).toBe('offline-provider');
  expect(success.runtime).toBe('agent-factory-model-call/v1');
  expect(success.checks).toEqual({ status: 'not_run', evidence: [] });
  expect(success.review).toEqual({ status: 'not_run', evidence: [] });
  expect(attempts.find(a => a.status === 'failed')!.error).toBe('Task execution failed');
  expect(f.sqlite.prepare('SELECT error FROM tasks').get()?.error).toBe('Task execution failed');
  expect(JSON.stringify(body)).not.toContain('offline injected failure');
  const opts = vi.mocked(callModel).mock.calls[0]![3] as unknown as { routing_context: { taxonomy: unknown; complexity: string; review_required: boolean; provisional: boolean } };
  expect(opts.routing_context.taxonomy).toEqual(taxonomy); expect(opts.routing_context.complexity).toBe('small');
  expect(opts.routing_context.review_required).toBe(true); expect(opts.routing_context.provisional).toBe(true);
  expect(vi.mocked(callModel).mock.calls[0]![1]).toBe('coder');
});
it('cannot use topic labels to authorize unsupported runtime tools', async () => {
  const f = fixture(); const id = await prepare(f, ['repository-write']);
  await f.controller.executeTask(id); expect(callModel).not.toHaveBeenCalled();
  const rows = f.sqlite.prepare('SELECT status,error FROM task_attempts').all();
  expect(rows).toHaveLength(1); expect(rows[0]!.status).toBe('failed'); expect(String(rows[0]!.error)).toContain('required tools');
});
it('protects category retrieval by authentication, approved project and source version', async () => {
  const f = fixture(); await prepare(f);
  expect((await f.invoke('/tasks?project_id=local-fixture&category_id=0.0', undefined, false)).status).toBe(401);
  expect((await f.invoke('/tasks?project_id=unapproved&category_id=0.0&taxonomy_version=' + taxonomy.version)).status).toBe(403);
  expect((await f.invoke('/tasks?project_id=local-fixture&category_id=unknown&taxonomy_version=' + taxonomy.version)).status).toBe(400);
  expect((await f.invoke('/tasks?project_id=local-fixture&category_id=0.0&taxonomy_version=future')).status).toBe(400);
  const empty = await f.invoke('/tasks?project_id=local-fixture&category_id=9.3&taxonomy_version=' + taxonomy.version);
  expect(await empty.json()).toEqual({ tasks: [] });
});

it('rechecks revoked authorization for legacy tasks without taxonomy metadata', async () => {
  const f = fixture(); const id = await prepare(f);
  f.sqlite.prepare('UPDATE tasks SET metadata_json=NULL WHERE task_id=?').run(id);
  f.env.REQUEST_POLICY_JSON = JSON.stringify({ projects: [], roles: ['coder'] });
  await f.controller.executeTask(id);
  expect(callModel).not.toHaveBeenCalled();
  expect(f.sqlite.prepare('SELECT status,error FROM tasks WHERE task_id=?').get(id)).toMatchObject({ status: 'failed', error: 'Task project or role is not currently allowed' });
});
it('retrieves historical task reviews whose project_id is null through the authorized run', async () => {
  const f = fixture(); const id = await prepare(f);
  const runId = String(f.sqlite.prepare('SELECT run_id FROM tasks').get()!.run_id);
  f.sqlite.prepare('INSERT INTO reviews (run_id,task_id,artifact_uri,verdict,findings) VALUES (?,?,?,?,?)').run(runId, id, 'offline-review', 'fix', '{"fixes":["test"]}');
  const response = await f.invoke('/tasks?project_id=local-fixture&category_id=0.0&taxonomy_version=' + taxonomy.version);
  const body = await response.json() as { tasks: Array<{ task_reviews: Array<{ verdict: string }> }> };
  expect(body.tasks[0]!.task_reviews[0]!.verdict).toBe('fix');
});
it('review-generated repair tasks inherit taxonomy and future reviews store project scope', async () => {
  const { reviewUI, RUBRIC_SKILL_ID } = await import('../src/lib/review');
  const f = fixture(); const id = await prepare(f);
  const runId = String(f.sqlite.prepare('SELECT run_id FROM tasks').get()!.run_id);
  f.env.REQUEST_POLICY_JSON = JSON.stringify({ projects: ['local-fixture'], roles: ['coder', 'vision-review'] });
  f.env.BROWSER = { quickAction: vi.fn(async (action: string) => action === 'screenshot' ? new Response('offline-png') : Response.json({ markdown: 'offline fixture' })) };
  f.sqlite.prepare('INSERT INTO skills (skill_id,name,description,body,status) VALUES (?,?,?,?,?)').run(RUBRIC_SKILL_ID, 'Offline fixture', 'Local review fixture', 'Offline rubric', 'active');
  vi.mocked(callModel).mockResolvedValueOnce({ text: '{"score_total":70,"blockers":[],"fixes":["adjust spacing"],"verdict":"fix"}', provider: 'offline', model: 'review-model', latency_ms: 1, cost_usd: null, usedFallback: false, usage: { input_tokens: null, output_tokens: null, cache_read_tokens: null, cache_write_tokens: null, reasoning_tokens: null } });
  await reviewUI(f.env, 'https://fixture.invalid', runId, id);
  const review = f.sqlite.prepare('SELECT project_id,fix_task_id FROM reviews').get()!;
  expect(review.project_id).toBe('local-fixture');
  const repair = f.sqlite.prepare('SELECT brief,metadata_json FROM tasks WHERE task_id=?').get(String(review.fix_task_id))!;
  expect(repair.brief).not.toContain('fixture.invalid');
  expect(JSON.parse(String(repair.metadata_json)).taxonomy).toEqual(taxonomy);
});
it.each(['mismatched-run', 'revoked-reviewer-role', 'malformed-policy'])('rejects review %s before browser or model work', async scenario => {
  const { reviewUI } = await import('../src/lib/review');
  const f = fixture(); const id = await prepare(f);
  const runId = String(f.sqlite.prepare('SELECT run_id FROM tasks').get()!.run_id);
  const browser = vi.fn(); f.env.BROWSER = { quickAction: browser };
  f.env.REQUEST_POLICY_JSON = scenario === 'malformed-policy' ? '{' : JSON.stringify({ projects: ['local-fixture'], roles: scenario === 'revoked-reviewer-role' ? ['coder'] : ['coder', 'vision-review'] });
  await expect(reviewUI(f.env, 'https://fixture.invalid', scenario === 'mismatched-run' ? 'other-run' : runId, id)).rejects.toThrow();
  expect(browser).not.toHaveBeenCalled(); expect(callModel).not.toHaveBeenCalled();
  expect(f.sqlite.prepare('SELECT COUNT(*) n FROM reviews').get()!.n).toBe(0);
  expect(f.sqlite.prepare('SELECT COUNT(*) n FROM tasks').get()!.n).toBe(1);
});
