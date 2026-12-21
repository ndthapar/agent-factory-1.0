-- Replace Anthropic display names with real API model ids.
--
-- model_routes and rate_cards must be renamed TOGETHER: costing joins on
-- (provider_id, model) in findRate(), so renaming one table alone silently
-- nulls out every anthropic cost instead of fixing anything.
--
-- Prices are NOT touched -- they were already correct. rate_id is NOT touched:
-- those are stable slugs (anthropic-opus-5) that token_usage.rate_id references.
--
-- Exact equality, never LIKE: 'Claude Sonnet 5' and 'Claude Sonnet 4.6' would
-- both match a careless prefix pattern.
--
--   npx wrangler d1 execute CONTROL_DB --remote --file sql/fix-model-ids.sql

UPDATE model_routes SET model = 'claude-opus-5'     WHERE model = 'Claude Opus 5';
UPDATE model_routes SET model = 'claude-sonnet-5'   WHERE model = 'Claude Sonnet 5';
UPDATE model_routes SET model = 'claude-sonnet-4-6' WHERE model = 'Claude Sonnet 4.6';
UPDATE model_routes SET model = 'claude-haiku-4-5'  WHERE model = 'Claude Haiku 4.5';
UPDATE model_routes SET model = 'claude-fable-5-1'  WHERE model = 'Claude Fable 5.1';

UPDATE model_routes SET fallback_model = 'claude-opus-5'     WHERE fallback_model = 'Claude Opus 5';
UPDATE model_routes SET fallback_model = 'claude-sonnet-5'   WHERE fallback_model = 'Claude Sonnet 5';
UPDATE model_routes SET fallback_model = 'claude-sonnet-4-6' WHERE fallback_model = 'Claude Sonnet 4.6';
UPDATE model_routes SET fallback_model = 'claude-haiku-4-5'  WHERE fallback_model = 'Claude Haiku 4.5';
UPDATE model_routes SET fallback_model = 'claude-fable-5-1'  WHERE fallback_model = 'Claude Fable 5.1';

UPDATE rate_cards SET model = 'claude-opus-5'     WHERE model = 'Claude Opus 5';
UPDATE rate_cards SET model = 'claude-sonnet-5'   WHERE model = 'Claude Sonnet 5';
UPDATE rate_cards SET model = 'claude-sonnet-4-6' WHERE model = 'Claude Sonnet 4.6';
UPDATE rate_cards SET model = 'claude-haiku-4-5'  WHERE model = 'Claude Haiku 4.5';
UPDATE rate_cards SET model = 'claude-fable-5-1'  WHERE model = 'Claude Fable 5.1';
