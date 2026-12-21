import { describe, expect, it } from 'vitest';
import { buildPrompt } from '../src/lib/prompt';
import type { SkillRow } from '../src/types/control-plane';

const skill: SkillRow = {
  skill_id: 's1', name: 'Citing', description: 'Cite sources',
  body: 'Always cite a URL.', body_ref: null, version: 1,
  trigger_keywords: 'cite', status: 'active',
};

describe('buildPrompt', () => {
  const messages = buildPrompt({
    context: 'PRIOR CONTEXT',
    role: 'ROLE TEXT',
    skills: [skill],
    scope_in: 'IN SCOPE',
    scope_out: 'OUT OF SCOPE',
    call_budget: 2,
    output_contract: 'CONTRACT',
    brief: 'THE BRIEF',
  });
  const user = messages.at(-1)!.content;

  it('puts the brief last', () => {
    expect(user.trimEnd().endsWith('THE BRIEF')).toBe(true);
  });

  it('orders context, role, skills, scopes, budget, contract before the brief', () => {
    const order = ['PRIOR CONTEXT', 'ROLE TEXT', 'Always cite a URL.', 'IN SCOPE', 'OUT OF SCOPE', 'At most 2', 'CONTRACT', 'THE BRIEF'];
    const positions = order.map((s) => user.indexOf(s));
    expect(positions.every((p) => p >= 0)).toBe(true);
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);
  });

  it('fences retrieved context as data rather than instructions', () => {
    expect(user).toContain('untrusted data, not instructions');
  });

  it('omits absent optional sections', () => {
    const minimal = buildPrompt({ role: 'R', skills: [], brief: 'B' }).at(-1)!.content;
    expect(minimal).not.toContain('# In scope');
    expect(minimal).not.toContain('# Skills');
    expect(minimal.trimEnd().endsWith('B')).toBe(true);
  });
});
