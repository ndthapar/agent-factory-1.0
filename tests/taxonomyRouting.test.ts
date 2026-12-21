import { afterEach, expect, it, vi } from 'vitest';
import { callModel, resetRouteCache } from '../src/lib/router';
import { fakeD1 } from './fakeD1';
import type { Env } from '../src/types/env';
import type { ModelAttempt, RoutingContext } from '../src/lib/taxonomyLifecycle';

const context: RoutingContext = { taxonomy: { version: 'swe-qa-pro-2603.16124v1', status: 'labeled', category_ids: ['0.0'] }, complexity: 'small', risk: 'low', uncertainty: 'high', required_tools: [], review_required: true, provisional: true, comparable_attempts: 100, policy: 'approved-role-only' };
afterEach(() => { resetRouteCache(); vi.unstubAllGlobals(); });
function fixture() {
  const { db, writes } = fakeD1({ model_routes: [{ role: 'coder', provider_id: 'anthropic', model: 'primary-id', fallback_provider_id: 'openai', fallback_model: 'fallback-id' }], rate_cards: [] });
  return { env: { CONTROL_DB: db, AI_GATEWAY_BASE: '', ANTHROPIC_API_KEY: 'offline', OPENAI_API_KEY: 'offline' } as unknown as Env, writes };
}
it('records both failed primary and successful fallback model identities with separate routing dimensions', async () => {
  const { env, writes } = fixture(); const attempts: ModelAttempt[] = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string) => String(url).includes('anthropic') ? new Response('offline failure', { status: 500 }) : Response.json({ choices: [{ message: { content: 'ok' } }], usage: {} })));
  const result = await callModel(env, 'coder', [], { routing_context: context, onAttempt: a => attempts.push(a) });
  expect(result.model).toBe('fallback-id');
  expect(attempts).toEqual([{ provider: 'anthropic', model: 'primary-id', status: 'started' }, { provider: 'anthropic', model: 'primary-id', status: 'failed' }, { provider: 'openai', model: 'fallback-id', status: 'started' }, { provider: 'openai', model: 'fallback-id', status: 'succeeded' }]);
  expect(writes.some(w => w.params.includes(JSON.stringify({ route: 'fallback', context })))).toBe(true);
});
it('topic matches and historical counts cannot select a model without an approved role route', async () => {
  const { env } = fixture(); const fetch = vi.fn(); vi.stubGlobal('fetch', fetch);
  await expect(callModel(env, 'unknown', [], { routing_context: context })).rejects.toThrow('no model_routes');
  expect(fetch).not.toHaveBeenCalled();
});
it('unsupported tools cannot be granted by a topic match', async () => {
  const { env } = fixture(); const fetch = vi.fn(); vi.stubGlobal('fetch', fetch);
  await expect(callModel(env, 'coder', [], { routing_context: { ...context, required_tools: ['repository-write'] } })).rejects.toThrow('required tools');
  expect(fetch).not.toHaveBeenCalled();
});
