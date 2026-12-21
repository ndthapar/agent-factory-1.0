import { describe, expect, it } from 'vitest';
import { computeCost, record } from '../src/lib/usage';
import { fakeD1 } from './fakeD1';
import type { NormalizedUsage } from '../src/lib/providers/types';
import type { RateCardRow } from '../src/types/control-plane';

const usage: NormalizedUsage = {
  input_tokens: 1_000_000,
  output_tokens: 500_000,
  cache_read_tokens: 200_000,
  cache_write_tokens: 100_000,
  reasoning_tokens: null,
};

const rate: RateCardRow = {
  rate_id: 'rc-anthropic-test',
  provider_id: 'anthropic',
  model: 'test-model',
  input_per_m: 3,
  output_per_m: 15,
  cache_read_per_m: 0.3,
  cache_write_per_m: 3.75,
  batch_discount: null,
  context_tokens: null,
  as_of: '2026-09-06',
  source_url: null,
  confidence: 'verified',
  notes: null,
};

describe('computeCost', () => {
  it('computes cost from a known rate row', () => {
    // 3.00 + 7.50 + 0.06 + 0.375
    expect(computeCost(usage, rate)).toBeCloseTo(10.935, 6);
  });

  it('returns null when the rate row is missing', () => {
    expect(computeCost(usage, null)).toBeNull();
  });

  it('returns null when the rate row is unverified rather than estimating', () => {
    expect(computeCost(usage, { ...rate, confidence: 'unverified' })).toBeNull();
  });
});

describe('record', () => {
  const ctx = {
    run_id: 'r1', task_id: 't1', project_id: 'p1', agent_key: 'a1', role: 'writer',
    provider_id: 'anthropic', model: 'test-model', latency_ms: 42,
  };

  it('writes a token_usage row with grounding api and the computed cost', async () => {
    const { db, writes } = fakeD1({});
    const points: unknown[] = [];
    const metrics = { writeDataPoint: (p: unknown) => points.push(p) } as unknown as AnalyticsEngineDataset;

    const cost = await record({ db, metrics }, ctx, usage, rate);

    expect(cost).toBeCloseTo(10.935, 6);
    expect(writes).toHaveLength(1);
    expect(writes[0]!.sql).toContain('INSERT INTO token_usage');
    expect(writes[0]!.sql).toContain("'api'");
    expect(writes[0]!.params).toContain(cost);
    expect(points).toHaveLength(1);
  });

  it('still writes the row when the rate is unverified, with cost_usd NULL', async () => {
    const { db, writes } = fakeD1({});
    const cost = await record({ db }, ctx, usage, { ...rate, confidence: 'unverified' });

    expect(cost).toBeNull();
    expect(writes).toHaveLength(1);
    // cost_usd must be null, never a guess.
    const sql = writes[0]!.sql;
    const cols = sql.slice(sql.indexOf('(') + 1, sql.indexOf(')')).split(',').map((c) => c.trim());
    // ts is literal datetime('now'), so bound params start one column later.
    expect(writes[0]!.params[cols.indexOf('cost_usd') - 1]).toBeNull();
  });
});
