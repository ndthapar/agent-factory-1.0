import { describe, expect, it } from 'vitest';
import { parseAgentPath } from '../src/lib/agentHealth';

describe('parseAgentPath', () => {
  it('parses a bare agent path', () => {
    expect(parseAgentPath('/agent/smoke')).toEqual({ key: 'smoke', rest: '/' });
  });

  it('parses a sub-path', () => {
    expect(parseAgentPath('/agent/smoke/outcome')).toEqual({ key: 'smoke', rest: '/outcome' });
  });

  it('decodes an encoded key', () => {
    expect(parseAgentPath('/agent/my%20agent')?.key).toBe('my agent');
  });

  it('does not match other routes', () => {
    for (const p of ['/health', '/runs', '/readout', '/review', '/agent', '/agent/']) {
      expect(parseAgentPath(p)).toBeNull();
    }
  });

  it('does not let a key escape its segment', () => {
    // The key is a single path segment, so a slash starts `rest` instead.
    expect(parseAgentPath('/agent/a/b/c')).toEqual({ key: 'a', rest: '/b/c' });
  });
});
