import { expect, it, vi } from 'vitest';
import type { Env } from '../src/types/env';
import { keyFor } from '../src/lib/router';
import { fakeD1 } from './fakeD1';
vi.mock('../src/workflows/controller', () => ({ ControllerWorkflow: class {} }));
vi.mock('../src/agents/FactoryAgent', () => ({ FactoryAgent: class {} }));
import app from '../src/index';

const req = (path: string) => new Request('https://fixture.invalid' + path);
it.each(['/runs', '/readout', '/agent/sample', '/tasks'])('guards %s before reading data', async path => {
  const res = await app.fetch(req(path), { FACTORY_ADMIN_TOKEN: { get: async () => 'offline' } } as Env);
  expect(res.status).toBe(401);
});

it('reads the right binding and authorizes the run list', async () => {
  const env = { CONTROL_DB: fakeD1({}).db, FACTORY_ADMIN_TOKEN: { get: async () => 'offline' },
    OPENAI_API_KEY: { get: async () => 'fixture' } } as unknown as Env;
  const request = req('/runs');
  request.headers.set('authorization', 'Bearer offline');
  expect((await app.fetch(request, env)).status).toBe(200);
  expect(await keyFor(env, 'openai')).toBe('fixture');
});

it('fails closed without echoing Secrets Store errors', async () => {
  const bad = { get: async () => { throw new Error('private fixture detail'); } };
  const env = { FACTORY_ADMIN_TOKEN: bad, OPENAI_API_KEY: bad } as unknown as Env;
  const response = await app.fetch(req('/runs'), env);
  expect(response.status).toBe(500);
  expect(await response.text()).not.toContain('private fixture detail');
  await expect(keyFor(env, 'openai')).rejects.toThrow(/^Private configuration unavailable$/);
});
