import { privateValue } from './lib/privateValue';
import { taskMetadata, retrieveByCategory } from './lib/taxonomyLifecycle';
import { q, run as sqlRun } from './lib/sql';
import { buildReadout } from './lib/readout';
import { logEvent } from './lib/events';
import { forwardToAgent, parseAgentPath } from './lib/agentHealth';
import { reviewUI, visionKeyMissing } from './lib/review';
import { TAXONOMY, TAXONOMY_VERSION, parseRequestPolicy, validateRunRequest } from './lib/request';
import type { Env } from './types/env';

export { ControllerWorkflow } from './workflows/controller';
export { FactoryAgent } from './agents/FactoryAgent';

const VERSION = '0.1.0';

/** Constant-time-ish compare so the admin token cannot be probed byte by byte. */
function tokenOk(header: string | null, secret: string | undefined): boolean {
  if (!secret) return false;
  const given = (header ?? '').replace(/^Bearer\s+/i, '');
  if (given.length !== secret.length) return false;
  let diff = 0;
  for (let i = 0; i < given.length; i++) diff |= given.charCodeAt(i) ^ secret.charCodeAt(i);
  return diff === 0;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    try {
      if (request.method === 'GET' && url.pathname === '/health') {
        const rows = await q<{ n: number }>(
          env.CONTROL_DB,
          "SELECT COUNT(*) AS n FROM sqlite_master WHERE type='table'",
        );
        return Response.json({ ok: true, version: VERSION, tables: rows[0]?.n ?? 0 });
      }

      // Only health is public. Even read-only results can contain identifiers.
      if (!tokenOk(request.headers.get('authorization'), await privateValue(env.FACTORY_ADMIN_TOKEN))) {
        return new Response('unauthorized', { status: 401 });
      }

      if (request.method === 'GET' && url.pathname === '/runs') {
        const runs = await q(
          env.CONTROL_DB,
          `SELECT r.run_id, r.project_id, r.goal, r.status, r.ended_at,
                  SUM(CASE WHEN t.status='pending' THEN 1 ELSE 0 END) AS pending,
                  SUM(CASE WHEN t.status='leased'  THEN 1 ELSE 0 END) AS leased,
                  SUM(CASE WHEN t.status='done'    THEN 1 ELSE 0 END) AS done,
                  SUM(CASE WHEN t.status='failed'  THEN 1 ELSE 0 END) AS failed
             FROM runs r LEFT JOIN tasks t ON t.run_id = r.run_id
            GROUP BY r.run_id
            ORDER BY r.rowid DESC
            LIMIT 20`,
        );
        return Response.json({ runs });
      }

      const agentPath = parseAgentPath(url.pathname);
      if (agentPath) {
        return forwardToAgent(env, agentPath, request);
      }

      if (request.method === 'GET' && url.pathname === '/readout') {
        return Response.json(await buildReadout(env.CONTROL_DB));
      }

      if (request.method === 'GET' && url.pathname === '/tasks') {
        const policy = parseRequestPolicy(await privateValue(env.REQUEST_POLICY_JSON));
        if (!policy.ok) return Response.json({ error: policy.error }, { status: policy.status });
        const projectId = url.searchParams.get('project_id') ?? '';
        if (!policy.value.projects.includes(projectId)) return Response.json({ error: 'Project is not allowed' }, { status: 403 });
        const category = url.searchParams.get('category_id') ?? '';
        if (url.searchParams.get('taxonomy_version') !== TAXONOMY_VERSION || !TAXONOMY.categories.some(c => c.id === category)) {
          return Response.json({ error: 'Unsupported taxonomy version or category' }, { status: 400 });
        }
        return Response.json({ tasks: await retrieveByCategory(env.CONTROL_DB, projectId, category) });
      }

      if (request.method === 'POST' && url.pathname === '/run') {
        let input: unknown;
        try {
          input = await request.json();
        } catch {
          return Response.json({ error: 'Malformed JSON request body' }, { status: 400 });
        }
        const policy = parseRequestPolicy(await privateValue(env.REQUEST_POLICY_JSON));
        if (!policy.ok) return Response.json({ error: policy.error }, { status: policy.status });
        const validated = validateRunRequest(input, policy.value);
        if (!validated.ok) return Response.json({ error: validated.error }, { status: validated.status });
        const body = validated.value;

        const runId = crypto.randomUUID();
        await sqlRun(
          env.CONTROL_DB,
          `INSERT INTO runs (run_id, project_id, goal, controller, status, started_at)
           VALUES (?,?,?,?, 'open', datetime('now'))`,
          [runId, body.project_id, body.goal, 'api'],
        );

        for (const t of body.tasks) {
          await sqlRun(
            env.CONTROL_DB,
            `INSERT INTO tasks
               (task_id, run_id, agent_key, role, brief, scope_in, scope_out,
                output_contract, call_budget, metadata_json, status, attempts)
             VALUES (?,?,?,?,?,?,?,?,?,?, 'pending', 0)`,
            [
              crypto.randomUUID(), runId, t.agent_key, t.role, t.brief,
              t.scope_in ?? null, t.scope_out ?? null,
              t.output_contract ?? null, t.call_budget ?? null, JSON.stringify(taskMetadata(t)),
            ],
          );
        }

        const instance = await env.CONTROLLER.create({ params: { run_id: runId } });
        return Response.json({ run_id: runId, workflow_instance: instance.id, tasks: body.tasks.length });
      }

      if (request.method === 'POST' && url.pathname === '/review') {
        const body = (await request.json()) as {
          url?: string;
          run_id?: string;
          task_id?: string;
        };
        if (!body.url || !body.run_id || !body.task_id) {
          return Response.json({ error: 'url, run_id and task_id are required' }, { status: 400 });
        }

        // Fail before spending a screenshot and two R2 writes on a call that
        // cannot reach a model anyway.
        const missing = await visionKeyMissing(env);
        if (missing) return Response.json({ error: missing }, { status: 503 });

        return Response.json(await reviewUI(env, body.url, body.run_id, body.task_id));
      }

      return new Response('not found', { status: 404 });
    } catch {
      return Response.json({ error: 'Request failed' }, { status: 500 });
    }
  },

  /** Cheap guard: only spin up a Workflow instance when there is actually
   *  pending work, so an idle factory costs one D1 read every 15 minutes. */
  async scheduled(_event: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil(
      (async () => {
        const rows = await q<{ n: number }>(
          env.CONTROL_DB,
          `SELECT COUNT(*) AS n FROM tasks t JOIN runs r ON r.run_id = t.run_id
            WHERE t.status='pending' AND r.status='open'`,
        );
        if ((rows[0]?.n ?? 0) === 0) return;
        try {
          await env.CONTROLLER.create({ params: {} });
        } catch {
          await logEvent(env.CONTROL_DB, null, 'cron_start_failed', 'Workflow start failed');
        }
      })(),
    );
  },
};
