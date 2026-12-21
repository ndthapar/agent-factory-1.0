# Standing safeguards

Apply private account restrictions and the public repository privacy rules in [AGENTS.md](../AGENTS.md). Keep project and operator identifiers out of public documentation. Obtain explicit consent for Shopify access. Never interact with the protected mailbox. Do not infer release, messaging or provisioning authority.

Retain the single-owner handoff before half of context and a 60% context ceiling. Verify repository refs before worktree creation. Keep frozen deployments unchanged. Require independent security review with provenance and matching hashes for skills. Keep build-3d-game-rooms, vercel:verification, vercel:marketplace and vercel:knowledge-update on hold.

## Global writing preference, 10 September 2026

Do not use em dashes in new user-facing prose. Apply this across projects, tasks and descendants. Preserve verbatim quotations, historical records and code syntax; do not bulk rewrite archives.

## Cloudflare Worker local testing, 24 September 2026

Apply this rule only when implementing, modifying, or validating a Cloudflare Worker script or project. Do not apply it to unrelated JavaScript, websites, or other Cloudflare services merely because Cloudflare is mentioned.

Test Worker behavior locally with Miniflare/workerd before deployment. Use synthetic inputs matching the actual input contract and mock external services; keep outbound network access disabled or intercepted in local tests. Reuse the project's compatible, pinned tooling and document its commands and versions in the project rather than imposing one global version. If the local runtime cannot exercise a required feature, report the specific gap instead of claiming it passed.

Report local runtime results separately from deployed verification. Passing local tests does not prove deployment or remote behavior. This rule grants no cloud account access, deployment permission, credential access, or skill clearance, and does not override independent review, existing account restrictions, or Shopify consent requirements.

## Global Codex MCP and terminal authorization, 11 September 2026

The user gives standing authorization for all Codex MCP tool calls and terminal commands needed to carry out tasks the user has authorized. Do not request an additional conversational confirmation merely because an in-scope action uses a Codex MCP tool or the terminal. Apply this preference across projects, tasks, sessions and descendants that load these instructions.

This authorizes the execution mechanism within the requested task; it does not expand the task's scope. Preserve the specific account and Shopify restrictions, skill holds and audit gates, independent review and deployment requirements, frozen baselines, and credit purchase or redemption restrictions above.

Host, MCP-server and operating-system approval gates still apply. Do not treat this standing instruction as a response to a pending approval dialog, approve an agent's own gated actions, or bypass an enforced approval. If an enforced gate requires user action, report the concrete request and reason when available. A saved global instruction does not establish that an already-running task has reloaded it or that app permission settings have changed.

## New-session Codex MCP and terminal preflight, 11 September 2026

At the start of every new session, including successors and delegated sessions, perform the checks and load the safeguards below before substantive work:

1. Make one read-only Codex MCP call, preferably `mcp__codex_app__list_projects({})`, and verify that it returns successfully without an error. Do not create another session merely to test connectivity.
2. Make one harmless terminal call: `printf 'Terminal test successful\n'`. Verify the expected output and exit code 0.
3. Apply the local voice and notification preferences privately.
4. Load the response format preference: use tables and bullet points with short sentences. Each bullet point must contain no more than 60 characters of visible text. Preserve the existing minimal spoken-response preference.
5. Load the summary model preference: when a summary is needed, prefer GPT Sol (`gpt-5.6-sol`) with low reasoning effort to reduce compute, where model selection is available. Apply this preference across sessions and pass it to successors. This preference concerns summarization and does not replace model requirements for other work. Do not claim the current session's model has changed unless that change is verified.


6. Load Report-first and usage safeguards below. Before sustained work, record the deliverable, completion boundary, model/worker plan, usage baseline and applicable budget. Show this briefly; routine bounded work does not need another approval.
7. Read current account usage with get_usage_limits and record available task-token telemetry. Missing, stale or reset telemetry is unknown, not zero consumption. Do not start unattended model work without observable usage and stopping checkpoints.

Execute both calls, rather than describing them or relying on a previous session's results. These preflight checks are explicitly authorized without additional conversational confirmation. Keep returned project details out of routine status messages. Report only what each result establishes: successful read-only MCP access and terminal execution do not prove that every other operation has permission.

If a check fails or requires enforced approval, report which check failed, the verified reason when available, and any required user action. Follow the standing blocker-notification rule without claiming unverified delivery. Do not bypass a gate or repeatedly retry an unchanged blocker; continue authorized work that does not depend on the failed capability. Preserve all existing account restrictions, Shopify consent requirements and other standing boundaries. Propagate this preflight requirement to future sessions and descendants.

## Report-first and usage safeguards, user request 14 September 2026

These safeguards apply across projects, tasks, workers and successors. The user requested them after a usable prior readout was obscured by extended importer development and review. They replace conflicting earlier no-usage-stop wording. Preserve account restrictions, independent review, skill holds and deployment consent.

1. Deliver usable results first. Inspect existing reports and data before collecting more. Provide qualified partial results with source dates and gaps. Define completion around the requested deliverable; secondary dataset completeness must not block an otherwise usable report.
2. Keep scope explicit. Obtain approval before adding datasets, building new import infrastructure or expanding a reporting task into open-ended engineering. Routine fixes already within an authorized coding task remain allowed. Stop when the agreed deliverable is done.
3. Bound repair cycles. Default to at most two repair-and-review cycles for the same objective. If unresolved, checkpoint the evidence, explain the remaining defect and seek a revised scope/budget before more cycles. Never weaken validation or independent review to declare success. Unchanged failures require new evidence before retrying.
4. Monitor shared usage. Record the relevant account-wide weekly baseline and reset time before sustained work. Check at each milestone, before additional delegation/repair cycles, and at least every five minutes of active model work. Record task and worker token counts when available; do not equate tokens with account percentages or attribute shared usage solely to this task.
5. User-selected session thresholds. Warn when a session exceeds 10% of the total weekly allowance, measured as more than 10 additional weekly percentage points from its recorded starting baseline. Pause further model work when session consumption reaches 20% of the total weekly allowance, measured as 20 additional weekly percentage points. These replace the earlier +1-point warning, +2-point pause and 20%-remaining pause; there is no separate remaining-allowance cutoff. Include delegated workers, retries and monitoring in the same session accounting, and carry accumulated consumption across context successors rather than resetting it. Account-wide deltas are a conservative proxy when session attribution is unavailable; disclose concurrent-task ambiguity and use reliable attributed usage when available. Check at milestones and at least every five active minutes. Retain the two-cycle repair-and-review limit. A user-specified token ceiling also applies when measurable. If telemetry fails, is stale, resets or changes discontinuously, preserve prior consumption and reconcile it; unknown usage is not zero. Pause unattended model work if its usage cannot be observed. These instructions do not create a hard billing cap.
6. Coordinate one shared budget. The integration owner aggregates workers, retries, summaries and monitoring under the same task budget. Successors inherit accumulated usage and the original boundary. Use the smallest useful worker set. Prefer GPT Sol low for summaries where selectable; do not claim an unverified model change. Avoid repeated model-generated status summaries and tight monitoring loops; prefer callbacks or inexpensive deterministic notifications.
7. Make pauses real. At a threshold or unresolved cycle boundary, stop new model dispatch, save a resumable checkpoint and report the result, usage and required decision. Bring owned collection processes to a safe durable boundary when feasible; do not claim every background process stopped without verification. Do not automatically resume a budget-paused task after reset or a new session. No credit purchase/redemption or provider-limit bypass is authorized. Use the standing blocker notification rule and disclose unavailable phone push.
8. Preserve limits honestly. These are agent instructions, not an installed billing cap or OS process controller. Do not promise a hard spending ceiling from delayed telemetry. Long unattended execution needs enforceable checkpoints; if unavailable, keep work bounded and interactive. Closing the laptop is not evidence that a task was cancelled.
