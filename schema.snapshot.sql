-- _cf_KV
CREATE TABLE _cf_KV (
        key TEXT PRIMARY KEY,
        value BLOB
      ) WITHOUT ROWID;

-- anti_patterns
CREATE TABLE anti_patterns (ap_id INTEGER PRIMARY KEY AUTOINCREMENT, scope TEXT, symptom TEXT NOT NULL, cause TEXT, fix TEXT, recipe_id TEXT, seen_count INTEGER DEFAULT 1, last_seen TEXT DEFAULT (datetime('now')));

-- artifacts
CREATE TABLE artifacts (artifact_id INTEGER PRIMARY KEY AUTOINCREMENT, run_id TEXT, task_id TEXT, project_id TEXT, kind TEXT, uri TEXT NOT NULL, bytes INTEGER, sha256 TEXT, note TEXT, created_at TEXT DEFAULT (datetime('now')));

-- campaigns
CREATE TABLE campaigns (campaign_id TEXT PRIMARY KEY, project_id TEXT NOT NULL, channel_id TEXT NOT NULL, goal TEXT, voice_id TEXT, status TEXT DEFAULT 'draft', kpi TEXT, kpi_value REAL, cost_usd REAL DEFAULT 0, approval TEXT DEFAULT 'auto', created_at TEXT DEFAULT (datetime('now')), last_run_at TEXT);

-- channels
CREATE TABLE channels (channel_id TEXT PRIMARY KEY, name TEXT NOT NULL, automated_posting TEXT NOT NULL, api_available INTEGER DEFAULT 1, price_note TEXT, rules_note TEXT, status TEXT DEFAULT 'candidate', confidence TEXT DEFAULT 'unverified', as_of TEXT);

-- cloud_bills
CREATE TABLE cloud_bills (bill_id INTEGER PRIMARY KEY AUTOINCREMENT, vendor TEXT NOT NULL, period_start TEXT, period_end TEXT, amount_usd REAL NOT NULL, grounding TEXT NOT NULL DEFAULT 'estimate', fetched_at TEXT DEFAULT (datetime('now')), note TEXT);

-- evals
CREATE TABLE evals (eval_id INTEGER PRIMARY KEY AUTOINCREMENT, target_type TEXT NOT NULL, target_id TEXT NOT NULL, target_version INTEGER, suite TEXT, metric TEXT, score REAL, passed INTEGER, judge TEXT, ran_at TEXT DEFAULT (datetime('now')), notes TEXT);

-- events
CREATE TABLE events (event_id INTEGER PRIMARY KEY AUTOINCREMENT, run_id TEXT, actor TEXT, kind TEXT, detail TEXT, created_at TEXT DEFAULT (datetime('now')));

-- facts
CREATE TABLE facts (fact_id INTEGER PRIMARY KEY AUTOINCREMENT, run_id TEXT, task_id TEXT, project_id TEXT, agent_key TEXT, subject TEXT NOT NULL, claim TEXT NOT NULL, value_num REAL, unit TEXT, as_of TEXT, confidence TEXT DEFAULT 'unverified', source_url TEXT, supersedes INTEGER, created_at TEXT DEFAULT (datetime('now')), source_quote TEXT, grounding TEXT DEFAULT 'model', entailment_ok INTEGER, verifier_agent TEXT, agree_n INTEGER DEFAULT 1, risk_tier TEXT DEFAULT 'T2');

-- memory
CREATE TABLE memory (memory_id INTEGER PRIMARY KEY AUTOINCREMENT, scope TEXT NOT NULL, kind TEXT NOT NULL, key TEXT NOT NULL, body TEXT NOT NULL, source TEXT, pinned INTEGER DEFAULT 0, expires_at TEXT, updated_at TEXT DEFAULT (datetime('now')));

-- messages
CREATE TABLE messages (msg_id INTEGER PRIMARY KEY AUTOINCREMENT, run_id TEXT, from_agent TEXT, to_agent TEXT, kind TEXT, body TEXT, read_at TEXT, created_at TEXT DEFAULT (datetime('now')));

-- model_routes
CREATE TABLE model_routes (role TEXT PRIMARY KEY, provider_id TEXT NOT NULL, model TEXT NOT NULL, fallback_provider_id TEXT, fallback_model TEXT, max_tokens INTEGER, temperature REAL, updated_at TEXT DEFAULT (datetime('now')));

-- projects
CREATE TABLE projects (project_id TEXT PRIMARY KEY, name TEXT NOT NULL, d1_database_id TEXT, d1_database_name TEXT, r2_bucket TEXT, kv_namespace_id TEXT, status TEXT DEFAULT 'active', notes TEXT, created_at TEXT DEFAULT (datetime('now')));

-- providers
CREATE TABLE providers (provider_id TEXT PRIMARY KEY, vendor TEXT, base_url TEXT, auth_ref TEXT, status TEXT DEFAULT 'active', notes TEXT);

-- rate_cards
CREATE TABLE rate_cards (rate_id TEXT PRIMARY KEY, provider_id TEXT NOT NULL, model TEXT NOT NULL, input_per_m REAL, output_per_m REAL, cache_read_per_m REAL, cache_write_per_m REAL, batch_discount REAL, context_tokens INTEGER, as_of TEXT NOT NULL, source_url TEXT, confidence TEXT DEFAULT 'unverified', notes TEXT);

-- reviews
CREATE TABLE reviews (review_id INTEGER PRIMARY KEY AUTOINCREMENT, run_id TEXT, task_id TEXT, project_id TEXT, artifact_uri TEXT NOT NULL, builder_family TEXT, reviewer_family TEXT, reviewer_model TEXT, rubric_id TEXT, verdict TEXT, score REAL, findings TEXT, fix_task_id TEXT, created_at TEXT DEFAULT (datetime('now')));

-- routing_policy
CREATE TABLE routing_policy (task_class TEXT PRIMARY KEY, default_role TEXT NOT NULL, escalate_to_role TEXT, strategy TEXT DEFAULT 'direct', max_cost_usd REAL, confidence_threshold REAL, risk_tier TEXT DEFAULT 'T2', notes TEXT, updated_at TEXT DEFAULT (datetime('now')));

-- runs
CREATE TABLE runs (run_id TEXT PRIMARY KEY, project_id TEXT NOT NULL, goal TEXT NOT NULL, controller TEXT, status TEXT NOT NULL DEFAULT 'open', stop_condition TEXT, max_agents INTEGER, started_at TEXT DEFAULT (datetime('now')), ended_at TEXT, summary_ref TEXT);

-- skills
CREATE TABLE skills (skill_id TEXT PRIMARY KEY, name TEXT NOT NULL, description TEXT NOT NULL, trigger_keywords TEXT, body TEXT, body_ref TEXT, parent_skill_id TEXT, version INTEGER DEFAULT 1, status TEXT DEFAULT 'candidate', uses INTEGER DEFAULT 0, wins INTEGER DEFAULT 0, fails INTEGER DEFAULT 0, provenance_run TEXT, created_at TEXT DEFAULT (datetime('now')), last_used_at TEXT);

-- sqlite_sequence
CREATE TABLE sqlite_sequence(name,seq);

-- state
CREATE TABLE state (scope TEXT NOT NULL, key TEXT NOT NULL, value TEXT, version INTEGER NOT NULL DEFAULT 1, updated_by TEXT, updated_at TEXT DEFAULT (datetime('now')), PRIMARY KEY (scope, key));

-- subscriptions
CREATE TABLE subscriptions (sub_id TEXT PRIMARY KEY, vendor TEXT NOT NULL, plan TEXT, monthly_usd REAL, billing_day INTEGER, status TEXT DEFAULT 'active', started_on TEXT, grounding TEXT NOT NULL DEFAULT 'estimate', verified_at TEXT, purpose TEXT, notes TEXT);

-- tasks
CREATE TABLE tasks (task_id TEXT PRIMARY KEY, run_id TEXT NOT NULL, agent_key TEXT NOT NULL, role TEXT, brief TEXT NOT NULL, scope_in TEXT, scope_out TEXT, output_contract TEXT, call_budget INTEGER, deadline_at TEXT, status TEXT NOT NULL DEFAULT 'pending', lease_owner TEXT, lease_expires_at TEXT, attempts INTEGER DEFAULT 0, started_at TEXT, ended_at TEXT, result_ref TEXT, error TEXT);

-- token_usage
CREATE TABLE token_usage (usage_id INTEGER PRIMARY KEY AUTOINCREMENT, ts TEXT DEFAULT (datetime('now')), run_id TEXT, task_id TEXT, agent_key TEXT, project_id TEXT, provider_id TEXT NOT NULL, model TEXT NOT NULL, role TEXT, service_tier TEXT DEFAULT 'standard', input_tokens INTEGER DEFAULT 0, output_tokens INTEGER DEFAULT 0, cache_read_tokens INTEGER DEFAULT 0, cache_write_tokens INTEGER DEFAULT 0, reasoning_tokens INTEGER DEFAULT 0, latency_ms INTEGER, cost_usd REAL, rate_id TEXT, router_reason TEXT, escalations INTEGER DEFAULT 0, quality_signal TEXT, source TEXT NOT NULL DEFAULT 'manual', grounding TEXT NOT NULL DEFAULT 'estimate');

-- tool_bindings
CREATE TABLE tool_bindings (binding_id INTEGER PRIMARY KEY AUTOINCREMENT, recipe_id TEXT NOT NULL, provider_id TEXT NOT NULL, tool_name TEXT NOT NULL, schema_version TEXT, notes TEXT);

-- tool_recipes
CREATE TABLE tool_recipes (recipe_id TEXT PRIMARY KEY, capability TEXT NOT NULL, intent TEXT NOT NULL, description TEXT NOT NULL, input_schema TEXT, example_args TEXT, preconditions TEXT, output_shape TEXT, success_criteria TEXT, side_effect_class TEXT DEFAULT 'read', idempotent_hint TEXT DEFAULT 'unknown', ttl_days INTEGER, last_verified_at TEXT, uses INTEGER DEFAULT 0, wins INTEGER DEFAULT 0, fails INTEGER DEFAULT 0, schema_version TEXT, source_run TEXT, status TEXT DEFAULT 'candidate', created_at TEXT DEFAULT (datetime('now')));

-- verification_policy
CREATE TABLE verification_policy (risk_tier TEXT PRIMARY KEY, applies_to TEXT, required_checks TEXT, min_grounding TEXT, abstain_rule TEXT, max_extra_calls INTEGER);

-- voice_exemplars
CREATE TABLE voice_exemplars (ex_id INTEGER PRIMARY KEY AUTOINCREMENT, voice_id TEXT NOT NULL, content_type TEXT NOT NULL, polarity TEXT NOT NULL DEFAULT 'gold', text TEXT NOT NULL, note TEXT, created_at TEXT DEFAULT (datetime('now')));

-- voice_profile
CREATE TABLE voice_profile (voice_id TEXT NOT NULL, version INTEGER NOT NULL DEFAULT 1, name TEXT, tone_sliders TEXT, banned_phrases TEXT, required_phrases TEXT, reading_level TEXT, formatting_rules TEXT, notes TEXT, status TEXT DEFAULT 'active', updated_at TEXT DEFAULT (datetime('now')), PRIMARY KEY (voice_id, version));
