# Preparing a task

The 1.0 controller accepts prepared requests. The caller defines the goal, project, agent role, scope, output contract and acceptance checks. Use the versioned validator in `src/lib/request.ts`. See [the taxonomy guide](TAXONOMY_LOCAL.md) for label rules and `tests/taxonomyRequest.test.ts` for synthetic request examples.

The controller checks project and role allowlists independently. Keep private values out of the task brief. Only the trusted controller may resolve deployment settings and credentials. A taxonomy label never grants access. The model-call runtime rejects tasks that require unavailable tools.

This baseline does not include a standalone task preparation CLI. Run `npm test` for local request validation.
