import { describe, expect, it } from 'vitest';
import { extractText, extractUsage } from '../src/lib/providers/workersai';

// Shape captured from a live @cf/deepseek-ai/deepseek-v4-flash-0731 call.
const chatShape = {
  choices: [{ message: { role: 'assistant', content: 'OK', reasoning_content: 'thinking' } }],
  usage: { prompt_tokens: 89, completion_tokens: 28, prompt_tokens_details: { cached_tokens: 4 } },
};

describe('extractText', () => {
  it('reads the OpenAI-style chat shape', () => {
    expect(extractText(chatShape)).toBe('OK');
  });

  it('reads the classic text-generation shape', () => {
    expect(extractText({ response: 'hello' })).toBe('hello');
  });

  it('unwraps a raw envelope that still has result', () => {
    expect(extractText({ result: chatShape })).toBe('OK');
  });

  it('returns empty string rather than throwing on an unknown shape', () => {
    expect(extractText({ nope: 1 })).toBe('');
  });

  it('ignores reasoning_content and returns only the answer', () => {
    expect(extractText(chatShape)).not.toContain('thinking');
  });
});

describe('extractUsage', () => {
  it('normalises chat-shape usage including cached tokens', () => {
    const u = extractUsage(chatShape);
    expect(u.input_tokens).toBe(89);
    expect(u.output_tokens).toBe(28);
    expect(u.cache_read_tokens).toBe(4);
  });

  it('yields nulls, not zeros, when the model reports no usage', () => {
    expect(extractUsage({ response: 'x' }).input_tokens).toBeNull();
  });
});
