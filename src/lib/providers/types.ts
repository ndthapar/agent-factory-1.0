export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

/** Provider-neutral usage. Every adapter must fill these or leave them null;
 *  a zero here would be indistinguishable from "the provider did not say". */
export interface NormalizedUsage {
  input_tokens: number | null;
  output_tokens: number | null;
  cache_read_tokens: number | null;
  cache_write_tokens: number | null;
  reasoning_tokens: number | null;
}

export interface ProviderResult {
  text: string;
  usage: NormalizedUsage;
}

export interface ProviderCallOpts {
  model: string;
  messages: ChatMessage[];
  apiKey?: string;
  gatewayBase: string;
  maxTokens?: number;
  /** Optional image (base64 png) for vision roles. */
  imageBase64?: string;
}

/** A 2048 cap silently truncates real work mid-sentence. model_routes.max_tokens
 *  overrides this per role; this is only the floor when that column is NULL.
 *  Kept under the streaming threshold so non-streaming calls cannot time out. */
export const DEFAULT_MAX_TOKENS = 16000;

export const EMPTY_USAGE: NormalizedUsage = {
  input_tokens: null,
  output_tokens: null,
  cache_read_tokens: null,
  cache_write_tokens: null,
  reasoning_tokens: null,
};

export function num(v: unknown): number | null {
  return typeof v === 'number' && Number.isFinite(v) ? v : null;
}

/** AI Gateway fronts every vendor at <base>/<provider>/<vendor path>. */
export function baseUrl(gatewayBase: string, provider: string, vendorUrl: string, path: string) {
  const g = gatewayBase.trim();
  if (!g) return vendorUrl + path;
  return `${g.replace(/\/$/, '')}/${provider}${path}`;
}

export class ProviderError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
    this.name = 'ProviderError';
  }
  /** Router falls back on these; everything else is a hard failure. */
  get retryable(): boolean {
    return this.status === 429 || this.status >= 500;
  }
}
