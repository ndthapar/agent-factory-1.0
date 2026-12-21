// Run on the Wrangler dry-run bundle with synthetic bindings only.
import { Miniflare, convertV4MiniflareOptions } from 'miniflare';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';

let externalCalls = 0;
const mf = new Miniflare(convertV4MiniflareOptions({
  cf: false,
  modules: true,
  script: readFileSync(process.argv[2], 'utf8'),
  compatibilityDate: '2026-09-06',
  compatibilityFlags: ['nodejs_compat'],
  d1Databases: ['CONTROL_DB'],
  secretsStoreSecrets: {
    FACTORY_ADMIN_TOKEN: { store_id: 'fixture', secret_name: 'admin' },
    REQUEST_POLICY_JSON: { store_id: 'fixture', secret_name: 'policy' },
  },
  outboundService() {
    externalCalls++;
    return new Response(null, { status: 403 });
  },
}));
try {
  const seed = async (name, value) => (await mf.getSecretsStoreSecretAPI(name))().create(value);
  await seed('FACTORY_ADMIN_TOKEN', 'offline');
  await seed('REQUEST_POLICY_JSON', JSON.stringify({ projects: ['fixture'], roles: ['code'] }));
  const db = await mf.getD1Database('CONTROL_DB');
  await db.exec('CREATE TABLE runs(run_id,project_id,goal,status,ended_at)');
  await db.exec('CREATE TABLE tasks(run_id,status)');
  const get = (path, headers = {}) => mf.dispatchFetch('https://fixture.invalid' + path, { headers });
  assert.equal((await get('/health')).status, 200);
  for (const route of ['/runs', '/agent/test', '/readout', '/tasks']) {
    assert.equal((await get(route)).status, 401);
  }
  const headers = { authorization: 'Bearer offline' };
  const runs = await get('/runs', headers);
  assert.equal(runs.status, 200);
  assert.deepEqual(await runs.json(), { runs: [] });
  assert.equal((await get('/tasks?project_id=outside', headers)).status, 403);
  assert.equal(externalCalls, 0);
  console.log('Private routes, admin secret and policy checked offline.');
} finally {
  await mf.dispose();
}
