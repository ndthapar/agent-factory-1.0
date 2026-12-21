import type { PrivateValue } from '../lib/privateValue';
import type { Agent } from 'agents';

/** Hand-written rather than generated: CI must typecheck without a Cloudflare
 *  login, and `wrangler types` needs one. Keep in sync with wrangler.jsonc. */
export interface Env {
  CONTROL_DB: D1Database;
  ARTIFACTS: R2Bucket;
  BROWSER: { quickAction(action: string, options: Record<string, unknown>): Promise<Response> };
  AI: { run(model: string, input: Record<string, unknown>): Promise<unknown> };
  TOKEN_METRICS: AnalyticsEngineDataset;
  AGENT: DurableObjectNamespace<Agent<Env, unknown>>;
  CONTROLLER: Workflow;

  AI_GATEWAY_BASE?: PrivateValue;
  REPORT_EMAIL?: PrivateValue;
  REPORT_FROM?: PrivateValue;

  // Trusted local project and role allowlists; /run fails closed when absent.
  REQUEST_POLICY_JSON?: PrivateValue;

  // Bind only the secrets needed by approved routes.
  FACTORY_ADMIN_TOKEN?: PrivateValue;
  ANTHROPIC_API_KEY?: PrivateValue;
  OPENAI_API_KEY?: PrivateValue;
  GOOGLE_API_KEY?: PrivateValue;
  GITHUB_TOKEN?: PrivateValue;
  RESEND_API_KEY?: PrivateValue;
}
