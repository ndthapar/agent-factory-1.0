import { privateValue } from './privateValue';
import type { RoutingContext, ModelAttempt } from './taxonomyLifecycle';
import { q } from './sql';
import { record } from './usage';
import { callAnthropic } from './providers/anthropic';
import { callOpenAI } from './providers/openai';
import { callGoogle } from './providers/google';
import { callWorkersAI } from './providers/workersai';
import { ProviderError } from './providers/types';
import type { ChatMessage, ProviderResult } from './providers/types';
import type { Env } from '../types/env';
import type { ModelRouteRow, RateCardRow } from '../types/control-plane';

export interface Routes {
  routes: ModelRouteRow[];
  rates: RateCardRow[];
  loadedAt: number;
}

const TTL_MS = 5 * 60 * 1000;
let cache: Routes | null = null;

/** Exposed so tests can start from a known state. */
export function resetRouteCache(): void {
  cache = null;
}

export async function loadRoutes(db: D1Database, now = Date.now()): Promise<Routes> {
  if (cache && now - cache.loadedAt < TTL_MS) return cache;

  // routing_policy is deliberately not read: nothing consumes it, and querying
  // it on every cache miss was pure cost. Re-add the read at the point a caller
  // actually needs default_role / escalate_to_role.
  const [routes, rates] = await Promise.all([
    q<ModelRouteRow>(db, 'SELECT * FROM model_routes'),
    q<RateCardRow>(db, 'SELECT * FROM rate_cards'),
  ]);

  cache = { routes, rates, loadedAt: now };
  return cache;
}

export function findRoute(routes: ModelRouteRow[], role: string): ModelRouteRow | null {
  // role is the PRIMARY KEY of model_routes; there is no status column to filter.
  return routes.find((r) => r.role === role) ?? null;
}

export function findRate(
  rates: RateCardRow[],
  provider: string,
  model: string,
): RateCardRow | null {
  return rates.find((r) => r.provider_id === provider && r.model === model) ?? null;
}

/** model_routes stores provider_id as 'workers-ai' (hyphenated). Normalise here
 *  so the adapter switch has exactly one spelling to match. */
export function normalizeProvider(providerId: string): string {
  const p = providerId.trim().toLowerCase();
  if (p === 'workers-ai' || p === 'workersai' || p === 'workers_ai') return 'workersai';
  if (p === 'google-ai-studio' || p === 'google') return 'google';
  return p;
}

export async function keyFor(env: Env, provider: string): Promise<string | undefined> {
  switch (normalizeProvider(provider)) {
    case 'anthropic':
      return privateValue(env.ANTHROPIC_API_KEY);
    case 'openai':
      return privateValue(env.OPENAI_API_KEY);
    case 'google':
      return privateValue(env.GOOGLE_API_KEY);
    default:
      return undefined;
  }
}

export interface CallOpts {
  routing_context?: RoutingContext;
  onAttempt?: (attempt: ModelAttempt) => void;
  run_id?: string | null;
  task_id?: string | null;
  project_id?: string | null;
  agent_key?: string | null;
  maxTokens?: number;
  imageBase64?: string;
}

export interface CallResult {
  text: string;
  usage: ProviderResult['usage'];
  provider: string;
  model: string;
  latency_ms: number;
  cost_usd: number | null;
  usedFallback: boolean;
}

async function dispatch(
  env: Env,
  provider: string,
  model: string,
  messages: ChatMessage[],
  opts: CallOpts,
): Promise<ProviderResult> {
  const common = {
    model,
    messages,
    apiKey: await keyFor(env, provider),
    gatewayBase: (await privateValue(env.AI_GATEWAY_BASE)) ?? '',
    maxTokens: opts.maxTokens,
    imageBase64: opts.imageBase64,
  };
  switch (normalizeProvider(provider)) {
    case 'anthropic':
      return callAnthropic(common);
    case 'openai':
      return callOpenAI(common);
    case 'google':
      return callGoogle(common);
    case 'workersai':
      return callWorkersAI(env.AI, model, messages, opts.maxTokens);
    default:
      throw new ProviderError(`unknown provider_id ${provider}`, 400);
  }
}

/**
 * The single door every model call goes through, so that no call can escape
 * without a token_usage row. Falls back to the route's fallback pair on 429 or
 * any provider-side failure, then records usage under whichever pair answered.
 */
export async function callModel(
  env: Env,
  role: string,
  messages: ChatMessage[],
  opts: CallOpts = {},
): Promise<CallResult> {
  if (opts.routing_context?.required_tools.length) throw new Error('Model-call runtime cannot supply required tools');
  const { routes, rates } = await loadRoutes(env.CONTROL_DB);
  const route = findRoute(routes, role);
  if (!route) throw new Error(`no model_routes row for role ${role}`);

  const started = Date.now();
  let provider = route.provider_id;
  let model = route.model;
  let usedFallback = false;
  let result: ProviderResult;

  const invoke = async (options: CallOpts): Promise<ProviderResult> => {
    opts.onAttempt?.({ provider, model, status: 'started' });
    try {
      const response = await dispatch(env, provider, model, messages, options);
      opts.onAttempt?.({ provider, model, status: 'succeeded' });
      return response;
    } catch (error) {
      opts.onAttempt?.({ provider, model, status: 'failed' });
      throw error;
    }
  };
  try {
    result = await invoke({ ...opts, maxTokens: opts.maxTokens ?? route.max_tokens ?? undefined });
  } catch (err) {
    const retryable = err instanceof ProviderError ? err.retryable || err.status === 401 : true;
    if (!retryable || !route.fallback_provider_id || !route.fallback_model) throw err;

    provider = route.fallback_provider_id;
    model = route.fallback_model;
    usedFallback = true;
    result = await invoke(opts);
  }

  const latency_ms = Date.now() - started;
  const cost_usd = await record(
    { db: env.CONTROL_DB, metrics: env.TOKEN_METRICS },
    {
      run_id: opts.run_id ?? null,
      task_id: opts.task_id ?? null,
      project_id: opts.project_id ?? null,
      agent_key: opts.agent_key ?? null,
      role,
      provider_id: provider,
      model,
      latency_ms,
      router_reason: opts.routing_context
        ? JSON.stringify({ route: usedFallback ? 'fallback' : 'primary', context: opts.routing_context })
        : usedFallback ? 'fallback' : 'primary',
    },
    result.usage,
    findRate(rates, provider, model),
  );

  return { ...result, provider, model, latency_ms, cost_usd, usedFallback };
}
