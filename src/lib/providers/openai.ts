import { baseUrl, DEFAULT_MAX_TOKENS, EMPTY_USAGE, num, ProviderError } from './types';
import type { ProviderCallOpts, ProviderResult } from './types';

const VENDOR = 'https://api.openai.com';

export async function callOpenAI(o: ProviderCallOpts): Promise<ProviderResult> {
  if (!o.apiKey) throw new ProviderError('OPENAI_API_KEY not set', 401);

  const messages = o.messages.map((m) => {
    if (m.role === 'user' && o.imageBase64) {
      return {
        role: m.role,
        content: [
          { type: 'text', text: m.content },
          {
            type: 'image_url',
            image_url: { url: `data:image/png;base64,${o.imageBase64}` },
          },
        ],
      };
    }
    return { role: m.role, content: m.content };
  });

  const res = await fetch(baseUrl(o.gatewayBase, 'openai', VENDOR, '/v1/chat/completions'), {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${o.apiKey}` },
    body: JSON.stringify({ model: o.model, messages, max_completion_tokens: o.maxTokens ?? DEFAULT_MAX_TOKENS }),
  });

  if (!res.ok) throw new ProviderError(`openai ${res.status}`, res.status);
  const j = (await res.json()) as Record<string, never>;

  const u = (j.usage ?? {}) as Record<string, unknown>;
  const pd = (u.prompt_tokens_details ?? {}) as Record<string, unknown>;
  const cd = (u.completion_tokens_details ?? {}) as Record<string, unknown>;
  const choices = (j.choices ?? []) as Array<{ message?: { content?: string } }>;
  return {
    text: choices[0]?.message?.content ?? '',
    usage: {
      ...EMPTY_USAGE,
      input_tokens: num(u.prompt_tokens),
      output_tokens: num(u.completion_tokens),
      cache_read_tokens: num(pd.cached_tokens),
      reasoning_tokens: num(cd.reasoning_tokens),
    },
  };
}
