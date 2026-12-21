/// <reference types="node" />
import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Env } from '../src/types/env';

vi.mock('cloudflare:workers', () => ({
  WorkflowEntrypoint: class {
    constructor(_ctx: unknown, public env: Env) {}
  },
}));
vi.mock('../src/lib/router', () => ({ callModel: vi.fn() }));
vi.mock('../src/lib/agentHealth', () => ({ reportOutcome: vi.fn() }));

import { callModel } from '../src/lib/router';
import { ControllerWorkflow } from '../src/workflows/controller';

const databases: DatabaseSync[] = [];
afterEach(() => {
  databases.splice(0).forEach(db => db.close());
  vi.resetAllMocks();
  vi.unstubAllGlobals();
});

function fixture(statuses: string[]) {
  const sqlite = new DatabaseSync(':memory:');
  databases.push(sqlite);
  sqlite.exec(`
    CREATE TABLE runs (run_id TEXT PRIMARY KEY, project_id TEXT, status TEXT, ended_at TEXT, summary_ref TEXT);
    CREATE TABLE tasks (task_id TEXT PRIMARY KEY, run_id TEXT, status TEXT, error TEXT);
    CREATE TABLE facts (run_id TEXT, subject TEXT, claim TEXT, source_url TEXT, agent_key TEXT);
    CREATE TABLE artifacts (run_id TEXT, task_id TEXT, kind TEXT, uri TEXT, created_at TEXT);
    CREATE TABLE events (run_id TEXT, kind TEXT, detail TEXT, created_at TEXT);
    INSERT INTO runs (run_id, project_id, status) VALUES ('r1','test','open');
  `);
  statuses.forEach((status, i) => sqlite.prepare('INSERT INTO tasks VALUES (?,?,?,?)')
    .run(`t${i}`, 'r1', status, status === 'failed' ? 'model unavailable' : null));
  const db = {
    prepare(sql: string) {
      return { bind(...params: SQLInputValue[]) {
        return {
          async all() { return { results: sqlite.prepare(sql).all(...params) }; },
          async run() { return { meta: { changes: Number(sqlite.prepare(sql).run(...params).changes) } }; },
        };
      } };
    },
  } as unknown as D1Database;
  const put = vi.fn().mockResolvedValue(undefined);
  const env = { CONTROL_DB: db, ARTIFACTS: { put }, REPORT_EMAIL: '', AI_GATEWAY_BASE: '' } as unknown as Env;
  const controller = new ControllerWorkflow({} as ExecutionContext, env);
  // Exercise the real finalization/report methods with real SQL and isolated storage.
  const completion = controller as unknown as {
    consolidate(runId: string): Promise<'done' | 'failed' | null>;
    report(runId: string, status: 'done' | 'failed'): Promise<void>;
  };
  return { sqlite, put, env, controller, completion };
}

describe('run completion', () => {
  it.each([['failed'], ['done', 'failed'], ['failed', 'failed']])(
    'fails a terminal run containing failed tasks: %j', async (...statuses) => {
      const { sqlite, completion } = fixture(statuses);
      expect(await completion.consolidate('r1')).toBe('failed');
      expect(sqlite.prepare('SELECT status FROM runs').get()?.status).toBe('failed');
      expect(sqlite.prepare("SELECT error FROM tasks WHERE status='failed'").get()?.error).toBe('model unavailable');
    },
  );

  it('marks a run done only when all tasks succeeded', async () => {
    const { sqlite, completion, put } = fixture(['done', 'done']);
    expect(await completion.consolidate('r1')).toBe('done');
    expect(sqlite.prepare('SELECT status, summary_ref FROM runs').get()).toMatchObject({ status:'done', summary_ref:'summaries/r1.json' });
    expect(put).toHaveBeenCalledOnce();
  });

  it.each([[], ['pending'], ['done', 'leased'], ['failed', 'pending'], ['unexpected']])(
    'keeps incomplete or empty runs open: %j', async (...statuses) => {
      const { sqlite, completion, put } = fixture(statuses);
      expect(await completion.consolidate('r1')).toBeNull();
      expect(sqlite.prepare('SELECT status FROM runs').get()?.status).toBe('open');
      expect(put).not.toHaveBeenCalled();
    },
  );

  it.each(['done', 'failed'] as const)('reports the actual %s outcome', async status => {
    const { sqlite, completion, env } = fixture([status]);
    env.REPORT_FROM = { get: async () => 'sender@example.invalid' };
    env.REPORT_EMAIL = 'test@example.invalid';
    env.RESEND_API_KEY = 'offline-placeholder';
    const fetch = vi.fn().mockResolvedValue(new Response('{}', { status:200 }));
    vi.stubGlobal('fetch', fetch);
    await completion.report('r1', status);
    const body = JSON.parse(fetch.mock.calls[0]![1].body);
    expect(body.subject).toContain(status);
    expect(sqlite.prepare('SELECT kind FROM events').get()?.kind).toBe(`run_${status}`);
    expect(callModel).not.toHaveBeenCalled();
  });
});
