import { describe, expect, it, vi } from 'vitest';
import type { Env } from '../src/types/env';
vi.mock('../src/workflows/controller', () => ({ ControllerWorkflow: class {} }));
vi.mock('../src/agents/FactoryAgent', () => ({ FactoryAgent: class {} }));
import app from '../src/index';
import { fakeD1 } from './fakeD1';

const taxonomy = { version: 'swe-qa-pro-2603.16124v1', status: 'labeled', category_ids: ['0.0', '6.1'] };
const task = { agent_key: 'worker', role: 'coder', brief: 'Validate prepared requests', taxonomy };
const valid = () => ({ contract_version: '1', project_id: 'local-fixture', goal: 'Validation', tasks: [{ ...task }] });
async function submit(body: unknown, policy: unknown = { projects: ['local-fixture'], roles: ['coder'] }) {
  const { db, writes } = fakeD1({});
  const create = vi.fn().mockResolvedValue({ id: 'workflow' });
  const env = { CONTROL_DB: db, FACTORY_ADMIN_TOKEN: 'offline', CONTROLLER: { create }, REQUEST_POLICY_JSON: JSON.stringify(policy) } as unknown as Env;
  const response = await app.fetch(new Request('https://fixture.invalid/run', { method: 'POST', headers: { authorization: 'Bearer offline', 'content-type': 'application/json' }, body: JSON.stringify(body) }), env);
  return { response, writes, create };
}

describe('fixed request acceptance', () => {
  it('accepts versioned labels under approved local role and project configuration', async () => {
    const { response, writes, create } = await submit(valid());
    expect(response.status).toBe(200); expect(writes.length).toBeGreaterThan(0); expect(create).toHaveBeenCalledOnce();
  });
  it('accepts explicit unmapped status', async () => {
    const body = valid(); body.tasks = [{ ...task, taxonomy: { version: taxonomy.version, status: 'unmapped', category_ids: [] } }];
    expect((await submit(body)).response.status).toBe(200);
  });
  it('supports legacy unversioned requests without labels', async () => {
    expect((await submit({ project_id: 'local-fixture', goal: 'Legacy', tasks: [{ agent_key: 'worker', role: 'coder', brief: 'Legacy brief' }] })).response.status).toBe(200);
  });
  const invalid: [string, unknown][] = [
    ['null body', null], ['array body', []], ['number project', { ...valid(), project_id: 5 }],
    ['blank goal', { ...valid(), goal: '  ' }], ['object goal', { ...valid(), goal: {} }],
    ['empty tasks', { ...valid(), tasks: [] }], ['null task', { ...valid(), tasks: [null] }],
    ['blank brief', { ...valid(), tasks: [{ ...task, brief: ' ' }] }],
    ['numeric brief', { ...valid(), tasks: [{ ...task, brief: 3 }] }],
    ['bad scope type', { ...valid(), tasks: [{ ...task, scope_in: [] }] }],
    ['bad budget', { ...valid(), tasks: [{ ...task, call_budget: -1 }] }],
    ['unsupported role', { ...valid(), tasks: [{ ...task, role: 'admin' }] }],
    ['unapproved project', { ...valid(), project_id: 'not-approved' }],
    ['unknown label', { ...valid(), tasks: [{ ...task, taxonomy: { ...taxonomy, category_ids: ['999.9'] } }] }],
    ['bad taxonomy version', { ...valid(), tasks: [{ ...task, taxonomy: { ...taxonomy, version: 'future' } }] }],
    ['missing taxonomy in v1', { ...valid(), tasks: [{ agent_key: 'a', role: 'coder', brief: 'b' }] }],
    ['empty labeled', { ...valid(), tasks: [{ ...task, taxonomy: { ...taxonomy, category_ids: [] } }] }],
    ['unmapped with labels', { ...valid(), tasks: [{ ...task, taxonomy: { ...taxonomy, status: 'unmapped' } }] }],
    ['nonarray labels', { ...valid(), tasks: [{ ...task, taxonomy: { ...taxonomy, category_ids: '0.0' } }] }],
    ['unsupported contract', { ...valid(), contract_version: '2' }],
    ['second invalid task', { ...valid(), tasks: [task, { ...task, brief: '' }] }],
  ];
  it.each(invalid)('rejects %s before writes or dispatch', async (_name, body) => {
    const { response, writes, create } = await submit(body);
    expect([400, 403]).toContain(response.status); expect(writes).toEqual([]); expect(create).not.toHaveBeenCalled();
  });
  it('fails closed for absent approved configuration', async () => {
    const { response, writes, create } = await submit(valid(), {});
    expect(response.status).toBeGreaterThanOrEqual(400); expect(writes).toEqual([]); expect(create).not.toHaveBeenCalled();
  });
});
