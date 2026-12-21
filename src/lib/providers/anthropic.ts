import { baseUrl, DEFAULT_MAX_TOKENS, EMPTY_USAGE, num, ProviderError } from './types';
import type { ProviderCallOpts, ProviderResult } from './types';

const VENDOR = 'https://api.anthropic.com';

export async function callAnthropic(o: ProviderCallOpts): Promise<ProviderResult> {
  if (!o.apiKey) throw new ProviderError('ANTHROPIC_API_KEY not set', 401);

  const system = o.messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n\n');
  const rest = o.messages.filter((m) => m.role !== 'system');
  const content: unknown[] = [];
  if (o.imageBase64) {
    content.push({
      type: 'image',
      source: { type: 'base64', media_type: 'image/png', data: o.imageBase64 },
    });
  }
  const lastUser = rest.map((m) => m.content).join('\n\n');
  content.push({ type: 'text', text: lastUser });

  const res = await fetch(baseUrl(o.gatewayBase, 'anthropic', VENDOR, '/v1/messages'), {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      'x-api-key': o.apiKey,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: o.model,
      max_tokens: o.maxTokens ?? DEFAULT_MAX_TOKENS,
      ...(system ? { system } : {}),
      messages: [{ role: 'user', content }],
    }),
  });

  if (!res.ok) throw new ProviderError(`anthropic ${res.status}`, res.status);
  const j = (await res.json()) as Record<string, never>;

  const u = (j.usage ?? {}) as Record<string, unknown>;
  const blocks = (j.content ?? []) as Array<{ type: string; text?: string }>;
  return {
    text: blocks.filter((b) => b.type === 'text').map((b) => b.text ?? '').join(''),
    usage: {
      ...EMPTY_USAGE,
      input_tokens: num(u.input_tokens),
      output_tokens: num(u.output_tokens),
      cache_read_tokens: num(u.cache_read_input_tokens),
      cache_write_tokens: num(u.cache_creation_input_tokens),
    },
  };
}
