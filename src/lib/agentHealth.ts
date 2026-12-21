import type { Env } from '../types/env';

/** Durable Object stubs need an absolute URL, but the host is never resolved --
 *  it only has to parse. */
const STUB_ORIGIN = 'https://factory-agent.internal';

export interface AgentPath {
  key: string;
  rest: string;
}

/** /agent/:key            -> { key, rest: '/' }
 *  /agent/:key/outcome    -> { key, rest: '/outcome' }
 *  Anything else          -> null */
export function parseAgentPath(pathname: string): AgentPath | null {
  const m = pathname.match(/^\/agent\/([^/]+)(\/.*)?$/);
  if (!m) return null;
  const key = decodeURIComponent(m[1]!);
  if (!key) return null;
  return { key, rest: m[2] ?? '/' };
}

/** One durable instance per agent_key, addressed by name so the same key always
 *  lands on the same object. */
export function agentStub(env: Env, agentKey: string) {
  return env.AGENT.get(env.AGENT.idFromName(agentKey));
}

export function forwardToAgent(env: Env, path: AgentPath, request: Request): Promise<Response> {
  const url = new URL(path.rest, STUB_ORIGIN);
  return agentStub(env, path.key).fetch(
    new Request(url, {
      method: request.method,
      headers: request.headers,
      body: request.method === 'GET' || request.method === 'HEAD' ? null : request.body,
    }),
  );
}

/**
 * Record a task outcome against the agent's health counters.
 *
 * Deliberately swallows its own failure: these counters are observability, and a
 * task that genuinely succeeded must not be marked failed because a Durable
 * Object was briefly unreachable.
 */
export async function reportOutcome(
  env: Env,
  agentKey: string,
  runId: string,
  ok: boolean,
): Promise<void> {
  try {
    await agentStub(env, agentKey).fetch(
      new Request(new URL('/outcome', STUB_ORIGIN), {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ ok, run_id: runId, agent_key: agentKey }),
      }),
    );
  } catch {
    // health counters are best-effort; the task result is authoritative
  }
}
