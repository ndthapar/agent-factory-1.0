import { afterEach, describe, expect, it, vi } from 'vitest';
import { callModel, findRate, findRoute, normalizeProvider, resetRouteCache } from '../src/lib/router';
import { fakeD1 } from './fakeD1';
import type { Env } from '../src/types/env';

const routes = [
  {
    role: 'writer', provider_id: 'anthropic', model: 'primary-model',
    fallback_provider_id: 'openai', fallback_model: 'fallback-model',
    max_tokens: null, temperature: null, updated_at: null,
  },
];
const rates = [
  {
    rate_id: 'rc-openai-fallback', provider_id: 'openai', model: 'fallback-model',
    input_per_m: 1, output_per_m: 2, cache_read_per_m: 0, cache_write_per_m: 0,
    batch_discount: null, context_tokens: null, as_of: '2026-09-06',
    source_url: null, confidence: 'verified', notes: null,
  },
];

function envWith(db: D1Database): Env {
  return {
    CONTROL_DB: db,
    AI_GATEWAY_BASE: '',
    REPORT_EMAIL: '',
    ANTHROPIC_API_KEY: 'ak',
    OPENAI_API_KEY: 'ok',
  } as unknown as Env;
}

afterEach(() => {
  resetRouteCache();
  vi.unstubAllGlobals();
});

describe('route selection', () => {
  it('finds the active route for a role', () => {
    expect(findRoute(routes, 'writer')?.model).toBe('primary-model');
    expect(findRoute(routes, 'missing')).toBeNull();
  });

  it('returns null for a role with no route', () => {
    expect(findRoute([{ ...routes[0]!, role: 'other' }], 'writer')).toBeNull();
  });

  it('matches a rate card on provider and model together', () => {
    expect(findRate(rates, 'openai', 'fallback-model')).not.toBeNull();
    expect(findRate(rates, 'anthropic', 'fallback-model')).toBeNull();
  });
});

describe('callModel', () => {
  it('falls back to the fallback pair on a 429 and records usage under it', async () => {
    const { db, writes } = fakeD1({ model_routes: routes, rate_cards: rates });

    const calls: string[] = [];
    vi.stubGlobal('fetch', async (url: string) => {
      calls.push(String(url));
      if (String(url).includes('anthropic')) {
        return new Response('rate limited', { status: 429 });
      }
      return Response.json({
        choices: [{ message: { content: 'OK' } }],
        usage: { prompt_tokens: 1_000_000, completion_tokens: 1_000_000 },
      });
    });

    const res = await callModel(envWith(db), 'writer', [{ role: 'user', content: 'hi' }]);

    expect(calls[0]).toContain('api.anthropic.com');
    expect(calls[1]).toContain('api.openai.com');
    expect(res.usedFallback).toBe(true);
    expect(res.provider).toBe('openai');
    expect(res.model).toBe('fallback-model');
    expect(res.text).toBe('OK');
    // 1M in @ $1 + 1M out @ $2
    expect(res.cost_usd).toBeCloseTo(3, 6);

    const usageWrite = writes.find((w) => w.sql.includes('INSERT INTO token_usage'));
    expect(usageWrite).toBeDefined();
    expect(usageWrite!.params).toContain('openai');
  });

  it('does not fall back when there is no fallback pair', async () => {
    const noFallback = [{ ...routes[0]!, fallback_provider_id: null, fallback_model: null }];
    const { db } = fakeD1({ model_routes: noFallback, rate_cards: [] });
    vi.stubGlobal('fetch', async () => new Response('rate limited', { status: 429 }));

    await expect(callModel(envWith(db), 'writer', [{ role: 'user', content: 'hi' }])).rejects.toThrow(/429/);
  });

  it('throws when the role has no route at all', async () => {
    const { db } = fakeD1({ model_routes: [], rate_cards: [] });
    await expect(callModel(envWith(db), 'nobody', [{ role: 'user', content: 'hi' }])).rejects.toThrow(/no model_routes row/);
  });

  it('routes through the AI gateway base when one is set', async () => {
    const { db } = fakeD1({ model_routes: routes, rate_cards: rates });
    const calls: string[] = [];
    vi.stubGlobal('fetch', async (url: string) => {
      calls.push(String(url));
      return Response.json({ content: [{ type: 'text', text: 'hi' }], usage: { input_tokens: 1, output_tokens: 1 } });
    });

    const env = { ...envWith(db), AI_GATEWAY_BASE: 'https://gateway.example/v1/acct/agent-factory' } as Env;
    await callModel(env, 'writer', [{ role: 'user', content: 'hi' }]);

    expect(calls[0]).toBe('https://gateway.example/v1/acct/agent-factory/anthropic/v1/messages');
  });
});

describe('normalizeProvider', () => {
  it('folds the hyphenated workers-ai spelling used in model_routes', () => {
    expect(normalizeProvider('workers-ai')).toBe('workersai');
    expect(normalizeProvider('workers_ai')).toBe('workersai');
    expect(normalizeProvider('WorkersAI')).toBe('workersai');
  });

  it('folds the gateway spelling of google', () => {
    expect(normalizeProvider('google-ai-studio')).toBe('google');
  });

  it('leaves a known provider alone', () => {
    expect(normalizeProvider('anthropic')).toBe('anthropic');
  });
});
