# Local setup and handoff

Start with a fresh clone of this baseline. Never merge or restore the history of an earlier repository. Recreate needed changes as reviewed, sanitized patches. Keep private recovery material outside project and sync folders.

Use Node.js 24, Python 3, Git and the committed npm lockfile. Local tests use synthetic fixtures. Do not run the migration command during setup. It performs remote schema introspection. Keep any schema export private.

## Identifiers and configuration

Publish only synthetic values and logical binding names. Put private identifiers, project allowlists, contact details, gateway addresses and keys in Cloudflare Secrets Store. Trusted code reads a secret binding with `await binding.get()`. Never send the result to a browser, untrusted task, model prompt, log or generated build.

Wrangler needs a target and a store ID before a Worker can read secrets. Resolve those bootstrap settings in a private authenticated deployment context. Keep the generated Wrangler configuration outside Git. Use private local configuration for real D1, bucket, dataset and workflow targets. Never put a real store ID in a tracked example.

Review the exact binding permissions and verify local behavior with external requests disabled before any authorized release. A successful dry run does not prove a binding exists in production.

## Local privacy checks

Inspect the scripts before activating hooks. If this clone has no other hook configuration, run `git config --local core.hooksPath .githooks`. The commit hook scans the Git index. The push hook checks every commit reachable from each outgoing tip. CI checks the history of its checked-out commit. These pattern checks complement review and a dedicated secret scanner. They cannot detect every personal detail or content embedded in images.

## Offline Worker test

Use the lockfile versions of Wrangler, Miniflare and workerd. With a temporary directory outside the repository, run `npx wrangler deploy --dry-run --outdir "$TEMP_DIR"` followed by `node scripts/check-runtime.mjs "$TEMP_DIR/index.js"`. The test uses synthetic Secrets Store and D1 bindings with outbound requests blocked. Check the binding names in `src/types/env.ts`. When enabling reporting, configure both sender and recipient through private bindings. The public configuration has no schedule. Set schedules only in a reviewed private deployment configuration.

The controller requires an admin credential for every route except health. Set the approved provider and policy bindings for the selected role. Treat direct string values as offline test fixtures only. The public configuration is for local checks only.
