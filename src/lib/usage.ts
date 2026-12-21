import { run } from './sql';
import type { NormalizedUsage } from './providers/types';
import type { RateCardRow } from '../types/control-plane';

export interface UsageContext {
  run_id: string | null;
  task_id: string | null;
  project_id: string | null;
  agent_key: string | null;
  role: string | null;
  provider_id: string;
  model: string;
  latency_ms: number | null;
  /** 'primary' or 'fallback:<reason>' -- why this pair answered. */
  router_reason?: string | null;
}

/**
 * Cost from a rate card, or null. Never a guess.
 * A missing rate row and an 'unverified' rate row are the same thing here: we do
 * not know the price, so cost_usd stays NULL and the readout keeps it out of any
 * verified total rather than quietly inventing a number.
 */
export function computeCost(u: NormalizedUsage, rate: RateCardRow | null): number | null {
  if (!rate) return null;
  if ((rate.confidence ?? '').toLowerCase() === 'unverified') return null;

  const per = (tokens: number | null, perM: number | null): number | null => {
    if (tokens === null || perM === null) return null;
    return (tokens / 1_000_000) * perM;
  };

  const parts = [
    per(u.input_tokens, rate.input_per_m),
    per(u.output_tokens, rate.output_per_m),
    per(u.cache_read_tokens, rate.cache_read_per_m),
    per(u.cache_write_tokens, rate.cache_write_per_m),
  ];

  // If we could not price a single component, we cannot price the call.
  if (parts.every((p) => p === null)) return null;
  return parts.reduce<number>((acc, p) => acc + (p ?? 0), 0);
}

interface Deps {
  db: D1Database;
  metrics?: AnalyticsEngineDataset;
}

export async function record(
  deps: Deps,
  ctx: UsageContext,
  usage: NormalizedUsage,
  rate: RateCardRow | null,
): Promise<number | null> {
  const cost = computeCost(usage, rate);

  // grounding='api' because the token counts came from the provider response,
  // not from a tokenizer estimate. That is true even when cost_usd is NULL.
  await run(
    deps.db,
    `INSERT INTO token_usage
       (ts, run_id, task_id, project_id, agent_key, role, provider_id, model,
        input_tokens, output_tokens, cache_read_tokens, cache_write_tokens,
        reasoning_tokens, cost_usd, latency_ms, rate_id, router_reason,
        source, grounding)
     VALUES (datetime('now'),?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,'api','api')`,
    [
      ctx.run_id, ctx.task_id, ctx.project_id, ctx.agent_key, ctx.role,
      ctx.provider_id, ctx.model,
      usage.input_tokens, usage.output_tokens, usage.cache_read_tokens,
      usage.cache_write_tokens, usage.reasoning_tokens,
      cost, ctx.latency_ms, rate?.rate_id ?? null, ctx.router_reason ?? null,
    ],
  );

  deps.metrics?.writeDataPoint({
    blobs: [ctx.provider_id, ctx.model, ctx.role ?? '', ctx.run_id ?? '', ctx.agent_key ?? ''],
    doubles: [
      usage.input_tokens ?? 0,
      usage.output_tokens ?? 0,
      usage.cache_read_tokens ?? 0,
      usage.cache_write_tokens ?? 0,
      cost ?? 0,
    ],
    indexes: [ctx.project_id ?? 'unknown'],
  });

  return cost;
}
