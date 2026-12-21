import { describe, expect, it } from 'vitest';
import { parseFacts, summarize } from '../src/lib/facts';
import type { FactRow, TaskRow } from '../src/types/control-plane';

const task = {
  task_id: 't1', run_id: 'r1', agent_key: 'a1', role: 'writer', brief: 'b',
  scope_in: null, scope_out: null, output_contract: null, call_budget: null,
  status: 'leased', attempts: 1, lease_owner: null, lease_expires_at: null,
  started_at: null, ended_at: null, result_ref: null, deadline_at: null, error: null,
} as TaskRow;

const fact = (agent_key: string, subject: string, source_url: string | null): FactRow => ({
  run_id: 'r1', task_id: 't1', project_id: 'p1', agent_key, subject, claim: 'c',
  value_num: null, unit: null, as_of: null, confidence: null,
  source_url, source_quote: null, grounding: source_url ? 'tool' : 'model',
});

describe('parseFacts', () => {
  it('marks a sourced fact as tool-grounded', () => {
    const rows = parseFacts('{"subject":"x","claim":"y","source_url":"https://e.com"}', task);
    expect(rows[0]!.grounding).toBe('tool');
  });

  it('marks an unsourced fact as model-grounded', () => {
    const rows = parseFacts('{"subject":"x","claim":"y"}', task);
    expect(rows[0]!.grounding).toBe('model');
  });

  it('still emits one row when the agent ignored the contract', () => {
    const rows = parseFacts('just some prose', task);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.claim).toBe('just some prose');
    expect(rows[0]!.grounding).toBe('model');
  });
});

describe('summarize', () => {
  it('confirms a subject two sourced agents agree on', () => {
    const out = summarize([fact('a1', 's', 'https://e.com'), fact('a2', 's', 'https://f.com')]);
    expect(out[0]!.confidence).toBe('confirmed');
  });

  it('calls a single sourced agent single-source', () => {
    expect(summarize([fact('a1', 's', 'https://e.com')])[0]!.confidence).toBe('single-source');
  });

  it('calls two agreeing but unsourced agents unverified', () => {
    const out = summarize([fact('a1', 's', null), fact('a2', 's', null)]);
    expect(out[0]!.confidence).toBe('unverified');
  });
});

describe('parseFacts on non-object JSON', () => {
  it('treats a bare JSON string as prose rather than writing zero rows', () => {
    // This is the exact 2-byte payload the deepseek adapter bug produced.
    const rows = parseFacts('""', task);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.claim).toBe('""');
  });

  it('falls back to a placeholder only when the output is truly empty', () => {
    const rows = parseFacts('   ', task);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.claim).toBe('(empty model output)');
  });

  it('treats a quoted word as prose', () => {
    const rows = parseFacts('"OK"', task);
    expect(rows).toHaveLength(1);
    expect(rows[0]!.claim).toBe('"OK"');
    expect(rows[0]!.grounding).toBe('model');
  });

  it('treats a JSON array of scalars as prose', () => {
    expect(parseFacts('[1,2,3]', task)).toHaveLength(1);
  });
});
