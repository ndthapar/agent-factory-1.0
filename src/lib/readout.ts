import { q } from './sql';

export interface LineItem {
  kind: string;
  item: string;
  usd_month: number | null;
  grounding: string;
  status: string | null;
}

export interface Total {
  grounding: string;
  usd_month: number | null;
  line_items: number;
  unpriced_rows: number;
}

export interface Readout {
  generated_at: string;
  line_items: LineItem[];
  totals: Total[];
  note: string;
}

/**
 * Statement 1. Three branches, the maximum this D1 tolerates in one statement.
 * Each grouped branch is wrapped in a subquery so its GROUP BY cannot leak into
 * the compound select.
 */
const LINE_ITEMS_SQL = `
SELECT kind, item, usd_month, grounding, status FROM (
  SELECT 'subscription' AS kind,
         vendor || COALESCE(' / ' || plan, '') AS item,
         monthly_usd AS usd_month,
         grounding AS grounding,
         status AS status
  FROM subscriptions
  WHERE status IN ('active','planned')
)
UNION ALL
SELECT kind, item, usd_month, grounding, status FROM (
  SELECT 'tokens' AS kind,
         provider_id || '/' || model AS item,
         SUM(cost_usd) AS usd_month,
         grounding AS grounding,
         'active' AS status
  FROM token_usage
  WHERE ts >= datetime('now','-30 days')
  GROUP BY provider_id, model, grounding
)
UNION ALL
SELECT kind, item, usd_month, grounding, status FROM (
  SELECT 'cloud' AS kind,
         vendor AS item,
         SUM(amount_usd) AS usd_month,
         grounding AS grounding,
         'active' AS status
  FROM cloud_bills
  WHERE COALESCE(period_end, fetched_at) >= datetime('now','-35 days')
  GROUP BY vendor, grounding
)
ORDER BY grounding, kind, item`;

/**
 * Statement 2. Totals stay partitioned by grounding on purpose: an 'estimate'
 * subtotal must never be summed into an 'api' one, so the caller is handed the
 * partition rather than a single number it would be tempted to trust.
 */
const TOTALS_SQL = `
SELECT grounding,
       SUM(usd_month) AS usd_month,
       COUNT(*) AS line_items,
       SUM(CASE WHEN usd_month IS NULL THEN 1 ELSE 0 END) AS unpriced_rows
FROM (${LINE_ITEMS_SQL.replace(/ORDER BY[\s\S]*$/, '')})
GROUP BY grounding
ORDER BY grounding`;

export async function buildReadout(db: D1Database): Promise<Readout> {
  const [line_items, totals] = await Promise.all([
    q<LineItem>(db, LINE_ITEMS_SQL),
    q<Total>(db, TOTALS_SQL),
  ]);

  return {
    generated_at: new Date().toISOString(),
    line_items,
    totals,
    note:
      'Totals are partitioned by grounding and must not be added together. ' +
      'usd_month NULL means the rate card did not price that row; it is excluded from its subtotal.',
  };
}
