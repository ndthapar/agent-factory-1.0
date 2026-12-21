-- Verified against the live schema on 2026-09-06 via `npm run migrate`.
-- Run after the Worker is deployed and you know its URL:
--   npx wrangler d1 execute CONTROL_DB --remote --file sql/seed-after-deploy.sql

INSERT OR REPLACE INTO tool_recipes
  (recipe_id, capability, intent, description, input_schema, example_args,
   preconditions, output_shape, success_criteria, side_effect_class,
   idempotent_hint, status, created_at)
VALUES (
  'factory-post-run',
  'agent-factory',
  'Start a multi-agent run',
  'POST /run on the agent-factory Worker. Inserts one runs row plus one tasks row per entry and starts a ControllerWorkflow instance. Requires the FACTORY_ADMIN_TOKEN bearer token.',
  '{"project_id":"string","goal":"string","tasks":[{"agent_key":"string","role":"string","brief":"string","scope_in":"string?","scope_out":"string?","output_contract":"string?","call_budget":"integer?"}]}',
  '{"project_id":"example-project","goal":"smoke","tasks":[{"agent_key":"smoke","role":"cheap-extract","brief":"Reply with exactly the word OK","output_contract":"plain text","call_budget":1}]}',
  'role must exist in model_routes; the provider for that route must have its API key set as a Worker secret',
  '{"run_id":"string","workflow_instance":"string","tasks":"integer"}',
  'HTTP 200 with a run_id, and within one workflow pass runs.status=done with a token_usage row carrying grounding=api',
  'write',
  'no',
  'active',
  datetime('now')
);

-- Anti-patterns hit while building this, in the order they bit.
INSERT INTO anti_patterns (scope, symptom, cause, fix, recipe_id) VALUES
('wrangler',
 'Wrangler fails with a permission error that looks like an auth problem',
 'Running wrangler from ~ makes it walk into ~/.Trash while searching for config',
 'cd into the project directory before every wrangler command',
 'factory-post-run'),

('agent-tooling',
 'Cloudflare work declared blocked on missing credentials when it was not',
 'Reached for wrangler, hit the missing CLOUDFLARE_API_TOKEN, and never tried the Cloudflare MCP connector, which authenticates separately via the user OAuth session',
 'For reads (D1 query, schema introspection, listing resources) try the MCP connector first; it needs no API token. Only deploy, secret put and bucket creation actually require wrangler.',
 'factory-post-run'),

('schema',
 'Code written against column names taken from a prose spec fails at runtime',
 'The spec named token_usage.provider, artifacts.r2_key, subscriptions.name, reviews.score_total; the live schema has provider_id, uri, vendor, score',
 'Introspect sqlite_master before writing any type, and keep REQUIRED_COLUMNS in control-plane.ts so npm run migrate fails on drift',
 'factory-post-run'),

('router',
 'Provider dispatch silently falls through to unknown provider_id',
 'model_routes stores workers-ai with a hyphen; the adapter switch matched workersai',
 'Normalise provider_id through normalizeProvider() before the switch',
 'factory-post-run'),

('testing',
 'Vitest suite fails to collect rather than to assert',
 'A module importing cloudflare:workers cannot be loaded outside workerd',
 'Keep pure logic in its own module (lib/facts.ts, lib/events.ts) and let the Workflow class import it',
 'factory-post-run'),

('npm',
 'npm ci rejects a lockfile that npm install just produced',
 'npm 11 installs vite 5.4 optional lightningcss peer without recording it',
 'Run rm -rf node_modules && npm ci locally before trusting a lockfile; vitest 5 avoids vite 5 entirely',
 'factory-post-run'),

('ci-tooling',
 'gh run watch --exit-status returned 0 for a run whose conclusion was failure',
 'The watcher exit code does not reliably reflect the run conclusion',
 'Confirm with gh run list --json conclusion, never the watcher exit code',
 'factory-post-run'),

('sql',
 'A grouped branch of a UNION ALL groups the wrong rows',
 'GROUP BY binds to its own branch and ORDER BY to the whole compound select',
 'Wrap each grouped branch in a subquery inside the compound select',
 'factory-post-run');
