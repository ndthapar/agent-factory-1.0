import { baseUrl, DEFAULT_MAX_TOKENS, EMPTY_USAGE, num, ProviderError } from './types';
import type { ProviderCallOpts, ProviderResult } from './types';

const VENDOR = 'https://generativelanguage.googleapis.com';

export async function callGoogle(o: ProviderCallOpts): Promise<ProviderResult> {
  if (!o.apiKey) throw new ProviderError('GOOGLE_API_KEY not set', 401);

  const system = o.messages.filter((m) => m.role === 'system').map((m) => m.content).join('\n\n');
  const parts: unknown[] = [
    { text: o.messages.filter((m) => m.role !== 'system').map((m) => m.content).join('\n\n') },
  ];
  if (o.imageBase64) {
    parts.push({ inline_data: { mime_type: 'image/png', data: o.imageBase64 } });
  }

  const path = `/v1beta/models/${o.model}:generateContent`;
  const res = await fetch(baseUrl(o.gatewayBase, 'google-ai-studio', VENDOR, path), {
    method: 'POST',
    headers: { 'content-type': 'application/json', 'x-goog-api-key': o.apiKey },
    body: JSON.stringify({
      contents: [{ role: 'user', parts }],
      ...(system ? { systemInstruction: { parts: [{ text: system }] } } : {}),
      generationConfig: { maxOutputTokens: o.maxTokens ?? DEFAULT_MAX_TOKENS },
    }),
  });

  if (!res.ok) throw new ProviderError(`google ${res.status}`, res.status);
  const j = (await res.json()) as Record<string, never>;

  const m = (j.usageMetadata ?? {}) as Record<string, unknown>;
  const cands = (j.candidates ?? []) as Array<{ content?: { parts?: Array<{ text?: string }> } }>;
  return {
    text: (cands[0]?.content?.parts ?? []).map((p) => p.text ?? '').join(''),
    usage: {
      ...EMPTY_USAGE,
      input_tokens: num(m.promptTokenCount),
      output_tokens: num(m.candidatesTokenCount),
      cache_read_tokens: num(m.cachedContentTokenCount),
      reasoning_tokens: num(m.thoughtsTokenCount),
    },
  };
}
