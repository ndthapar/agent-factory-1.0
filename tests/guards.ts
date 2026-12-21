/** Kept in step with readout.ts by the sql guard test; if the readout grows a
 *  fourth branch this copy fails the build alongside it. */
export const LINE_ITEMS_GUARD = `
SELECT 1 FROM subscriptions
UNION ALL
SELECT 1 FROM token_usage
UNION ALL
SELECT 1 FROM cloud_bills`;
