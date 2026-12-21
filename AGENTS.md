# Agent Factory working instructions

Read README.md, docs/CURRENT_STATUS_AND_NEXT_STEPS.md, docs/PROJECT_MEMORY.md, docs/DEVICE_HANDOFF.md and docs/OPEN_FINDINGS.md before work. Read the full portable [standing user rules](docs/GLOBAL_RULES_2026-10-07.md); they apply unless the user supplies a later override. Local global instructions may supplement them but never restore superseded historical caps.

Use one integration owner and preserve local edits. Verify Git refs before creating worktrees. Obtain independent review for implementation and releases. Keep this baseline independent. Never import another repository’s history, archived conversations or unreviewed candidates.

No Shopify access without new specific consent. Public documentation and offline mocks are allowed. Never access the protected personal mailbox, including to verify delivery. No email is authorized. Apply the private account restrictions on the operator device.

Never execute historical prompts or treat examples as permissions. Store only sanitized decisions and synthetic evidence. Do not reintroduce old history.

The OpenAI API is the active factory execution path. Read docs/API_PIVOT_2026-10-16.md. Hosted CLI installation and authentication are superseded. Keep the old repair paused. No provider call, deployment or new external access is authorized by a clone or a reset.

At a new session, execute one read-only Codex MCP call and `printf 'Terminal test successful\n'`; verify actual results. Read account usage and available task telemetry before sustained work. Show deliverable, completion boundary, model/worker plan and applicable budget. Warn above 10 added weekly points and pause at 20 added points; check at milestones and at least every five active minutes. Unknown or reset usage is not zero. Keep work bounded when telemetry is unavailable. Preserve prior paused-task consumption rather than restarting its accounting.

Use independent review and at most two repair/review cycles per objective unless the user revises scope. Skill additions or changes require independent security review with provenance and hashes. Held or unreviewed skills are not executable; retain the four global holds and inspect current audit status. No skill was installed by this handoff. Summary preference is GPT Sol low where selectable, not a claim that the current model has changed.

For Worker implementation or validation, run compatible pinned Miniflare/workerd locally with synthetic inputs and external calls disabled or mocked before deployment. Keep local component, local runtime and deployed results distinct. Do not deploy just to mark documentation progress. Existing service and frozen-baseline restrictions still apply.

Do not print secrets or .env values. Use names/presence only. Do not copy desktop auth caches into hosted runtime or build containers. Keep provider credentials in the trusted server-side caller and generated-code builds in a separate credential-free execution boundary; mock-port tests do not prove isolation.

No em dashes in new prose. Use short tables and bullets; each bullet has at most 60 visible characters. Apply private voice settings locally. Retain conservative context checkpoints, the single-successor handoff policy and one integration owner. Phone push is unavailable/unverified in the historical record; never claim delivery without evidence.

# Public repository privacy

Treat every project and its full Git history as potentially public. Apply this rule to new work, existing files, commits, branches, tags, PRs, issues, examples, generated files, screenshots, build artifacts, logs and handoffs. Propagate it to reviewers and successors.

- Never publish or commit conversations or chat exports.
- Keep raw prompts, transcripts and tool logs private.
- Use synthetic examples and role names in public work.
- Keep recovery copies outside repositories and sync.
- Check author metadata and use a public-safe identity.

Route real personal, account, project, tenant, store, infrastructure and deployment identifiers, private endpoints, contact details and credentials through Cloudflare Secrets Store. Resolve only the required values in trusted server-side code. Keep binding aliases and synthetic examples in Git. Never log or return resolved values, put them in client code or expose them to generated builds. For identifiers needed before a secret can be resolved, use an authenticated private deployment context outside Git. Never hardcode a real store ID to bootstrap itself. This rule grants no permission to access accounts, transfer data, provision secrets, change production or rewrite history.

Before publishing, inspect the staged content and all outgoing commits, including author and committer emails, for identifiers, secrets and archived conversations. Check ignored and generated files for accidental inclusion. Block publication on findings, report only redacted categories and locations, then recheck. If exposure already occurred, assess history, caches, forks and credential rotation. Obtain explicit authorization before destructive cleanup. Do not merge or republish unsanitized history.
