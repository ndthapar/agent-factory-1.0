/**
 * Row shapes for CONTROL_DB, generated from the live sqlite_master on
 * 2026-09-06 (29 tables). Verified by `npm run migrate`, which diffs
 * REQUIRED_COLUMNS below against the real schema and exits 1 on drift.
 *
 * Nothing here creates, drops or alters a table. Reads and inserts only.
 *
 * Names that differ from the build spec, and bit us:
 *   token_usage.provider_id  (not provider);  token_usage.ts (not created_at)
 *   artifacts.uri            (not r2_key)
 *   subscriptions.vendor/plan/monthly_usd     (not name/usd_month)
 *   cloud_bills.vendor/amount_usd/period_end  (not service/usd/billed_at)
 *   reviews.score/findings/artifact_uri       (not score_total/blockers/fixes)
 *   skills.name              (not title)
 *   model_routes has no status column; routing_policy is keyed by task_class
 */

/** Open vocabulary. The live DB already contains api, docs, estimate and stated
 *  alongside the values this codebase writes, so this stays widenable rather
 *  than a closed union that would reject real rows. */
export type Grounding =
  | 'api' | 'model' | 'tool' | 'docs' | 'stated' | 'estimate'
  | (string & {});
export type RunStatus = 'open' | 'done' | 'failed';
export type TaskStatus = 'pending' | 'leased' | 'done' | 'failed';

export interface RunRow {
  run_id: string;
  project_id: string;
  goal: string;
  controller: string | null;
  status: RunStatus;
  stop_condition: string | null;
  max_agents: number | null;
  started_at: string | null;
  ended_at: string | null;
  summary_ref: string | null;
}

export interface TaskRow {
  metadata_json?: string | null;
  task_id: string;
  run_id: string;
  agent_key: string;
  role: string | null;
  brief: string;
  scope_in: string | null;
  scope_out: string | null;
  output_contract: string | null;
  call_budget: number | null;
  deadline_at: string | null;
  status: TaskStatus;
  lease_owner: string | null;
  lease_expires_at: string | null;
  attempts: number;
  started_at: string | null;
  ended_at: string | null;
  result_ref: string | null;
  error: string | null;
}

export interface FactRow {
  fact_id?: number;
  run_id: string | null;
  task_id: string | null;
  project_id: string | null;
  agent_key: string | null;
  subject: string;
  claim: string;
  value_num: number | null;
  unit: string | null;
  as_of: string | null;
  confidence: string | null;
  source_url: string | null;
  source_quote: string | null;
  grounding: Grounding;
  agree_n?: number | null;
  risk_tier?: string | null;
}

export interface ArtifactRow {
  artifact_id?: number;
  run_id: string | null;
  task_id: string | null;
  project_id: string | null;
  kind: string | null;
  /** NOT NULL. R2 object key for this factory. */
  uri: string;
  bytes: number | null;
  sha256: string | null;
  note: string | null;
  created_at?: string | null;
}

export interface EventRow {
  event_id?: number;
  run_id: string | null;
  actor: string | null;
  kind: string | null;
  detail: string | null;
  created_at?: string | null;
}

export interface TokenUsageRow {
  usage_id?: number;
  ts?: string | null;
  run_id: string | null;
  task_id: string | null;
  agent_key: string | null;
  project_id: string | null;
  provider_id: string;
  model: string;
  role: string | null;
  service_tier: string | null;
  input_tokens: number | null;
  output_tokens: number | null;
  cache_read_tokens: number | null;
  cache_write_tokens: number | null;
  reasoning_tokens: number | null;
  latency_ms: number | null;
  cost_usd: number | null;
  rate_id: string | null;
  router_reason: string | null;
  /** NOT NULL, defaults 'manual'. We always write 'api'. */
  source: string;
  /** NOT NULL, defaults 'estimate'. We always write 'api'. */
  grounding: Grounding;
}

export interface ModelRouteRow {
  role: string;
  provider_id: string;
  model: string;
  fallback_provider_id: string | null;
  fallback_model: string | null;
  max_tokens: number | null;
  temperature: number | null;
  updated_at: string | null;
}

export interface RateCardRow {
  rate_id: string;
  provider_id: string;
  model: string;
  input_per_m: number | null;
  output_per_m: number | null;
  cache_read_per_m: number | null;
  cache_write_per_m: number | null;
  batch_discount: number | null;
  context_tokens: number | null;
  as_of: string;
  source_url: string | null;
  confidence: string | null;
  notes: string | null;
}

export interface RoutingPolicyRow {
  task_class: string;
  default_role: string;
  escalate_to_role: string | null;
  strategy: string | null;
  max_cost_usd: number | null;
  confidence_threshold: number | null;
  risk_tier: string | null;
  notes: string | null;
  updated_at: string | null;
}

export interface SkillRow {
  skill_id: string;
  name: string;
  description: string;
  trigger_keywords: string | null;
  body: string | null;
  body_ref: string | null;
  version: number | null;
  status: string;
}

export interface ReviewRow {
  review_id?: number;
  run_id: string | null;
  task_id: string | null;
  project_id: string | null;
  /** NOT NULL. */
  artifact_uri: string;
  builder_family: string | null;
  reviewer_family: string | null;
  reviewer_model: string | null;
  rubric_id: string | null;
  verdict: string | null;
  score: number | null;
  /** JSON blob: {blockers, fixes}. There is no separate column for either. */
  findings: string | null;
  fix_task_id: string | null;
}

/** Every column this codebase reads or writes. `npm run migrate` asserts each
 *  one exists; add to this list whenever a query grows a column. */
export const REQUIRED_COLUMNS: Record<string, string[]> = {
  runs: ['run_id', 'project_id', 'goal', 'controller', 'status', 'started_at', 'ended_at', 'summary_ref'],
  tasks: [
    'task_id', 'run_id', 'agent_key', 'role', 'brief', 'scope_in', 'scope_out',
    'output_contract', 'call_budget', 'status', 'lease_owner', 'lease_expires_at',
    'attempts', 'started_at', 'ended_at', 'result_ref', 'error', 'metadata_json',
  ],
  task_attempts: ['attempt_id', 'task_id', 'run_id', 'project_id', 'status', 'metadata_json', 'provider', 'model', 'runtime', 'routing_json', 'model_attempts_json', 'checks_json', 'review_json', 'result_ref', 'error', 'created_at'],
  facts: [
    'run_id', 'task_id', 'project_id', 'agent_key', 'subject', 'claim', 'value_num',
    'unit', 'as_of', 'confidence', 'source_url', 'source_quote', 'grounding',
  ],
  artifacts: ['run_id', 'task_id', 'project_id', 'kind', 'uri', 'bytes', 'note'],
  events: ['run_id', 'actor', 'kind', 'detail'],
  token_usage: [
    'ts', 'run_id', 'task_id', 'agent_key', 'project_id', 'provider_id', 'model', 'role',
    'input_tokens', 'output_tokens', 'cache_read_tokens', 'cache_write_tokens',
    'reasoning_tokens', 'latency_ms', 'cost_usd', 'rate_id', 'router_reason',
    'source', 'grounding',
  ],
  model_routes: ['role', 'provider_id', 'model', 'fallback_provider_id', 'fallback_model', 'max_tokens'],
  rate_cards: [
    'rate_id', 'provider_id', 'model', 'input_per_m', 'output_per_m',
    'cache_read_per_m', 'cache_write_per_m', 'confidence',
  ],
  skills: ['skill_id', 'name', 'description', 'trigger_keywords', 'body', 'status'],
  reviews: [
    'run_id', 'task_id', 'artifact_uri', 'builder_family', 'reviewer_family',
    'reviewer_model', 'rubric_id', 'verdict', 'score', 'findings', 'fix_task_id',
  ],
  subscriptions: ['sub_id', 'vendor', 'plan', 'monthly_usd', 'status', 'grounding'],
  cloud_bills: ['vendor', 'period_start', 'period_end', 'amount_usd', 'grounding', 'fetched_at'],
  tool_recipes: ['recipe_id', 'capability', 'intent', 'description', 'status'],
  anti_patterns: ['scope', 'symptom', 'cause', 'fix', 'recipe_id'],
};
