import { EMPTY_USAGE, num } from './types';
import type { ChatMessage, ProviderResult } from './types';

interface AiBinding {
  run(model: string, input: Record<string, unknown>): Promise<unknown>;
}

/**
 * Workers AI has two response shapes and the binding does not normalise them:
 * older text-generation models return {response}, while chat models return an
 * OpenAI-style {choices:[{message:{content}}]}. Reading only `response` silently
 * yields an empty string on the chat models -- which looks like a model that
 * answered with nothing rather than an adapter bug.
 */
export function extractText(out: Record<string, unknown>): string {
  // Some paths hand back the raw envelope instead of the unwrapped result.
  const root = (out.result && typeof out.result === 'object' ? out.result : out) as Record<
    string,
    unknown
  >;

  if (typeof root.response === 'string') return root.response;

  const choices = root.choices;
  if (Array.isArray(choices)) {
    const text = choices
      .map((c) => {
        const msg = (c as { message?: { content?: unknown } }).message;
        return typeof msg?.content === 'string' ? msg.content : '';
      })
      .join('');
    if (text) return text;
  }

  if (typeof root.output_text === 'string') return root.output_text;
  return '';
}

export function extractUsage(out: Record<string, unknown>) {
  const root = (out.result && typeof out.result === 'object' ? out.result : out) as Record<
    string,
    unknown
  >;
  const u = (root.usage ?? {}) as Record<string, unknown>;
  const pd = (u.prompt_tokens_details ?? {}) as Record<string, unknown>;
  return {
    ...EMPTY_USAGE,
    input_tokens: num(u.prompt_tokens),
    output_tokens: num(u.completion_tokens),
    cache_read_tokens: num(pd.cached_tokens),
  };
}

/** Workers AI goes through the binding, not fetch, so it needs no key and no
 *  gateway rewrite; billing is on the account either way. */
export async function callWorkersAI(
  ai: AiBinding,
  model: string,
  messages: ChatMessage[],
  maxTokens = 2048,
): Promise<ProviderResult> {
  const out = (await ai.run(model, {
    messages: messages.map((m) => ({ role: m.role, content: m.content })),
    max_tokens: maxTokens,
  })) as Record<string, unknown>;

  return { text: extractText(out), usage: extractUsage(out) };
}
