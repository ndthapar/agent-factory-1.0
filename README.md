# Agent Factory 1.0

This repository starts from a single baseline commit. The 1.0 label identifies the source baseline. The unattended build workflow is still in development.

**Noncommercial use only.** Agent Factory is source-available under the [PolyForm Noncommercial License 1.0.0](LICENSE). Commercial use requires separate written permission from the copyright holder. Third-party materials retain their own terms.

Required Notice: Copyright 2026 the author of Agent Factory

Agent Factory coordinates scoped coding tasks, checks changes against fixed tests and collects independent review. The Cloudflare controller handles model calls and task records. The local coding runner has demonstrated edits and review. Connecting these parts into a reliable unattended build remains open.

## Start here

| Guide | Purpose |
| --- | --- |
| [Architecture](docs/ARCHITECTURE.md) | Responsibilities and trust boundaries |
| [Status](docs/CURRENT_STATUS_AND_NEXT_STEPS.md) | Shipped work and next milestone |
| [Project memory](docs/PROJECT_MEMORY.md) | Decisions and privacy policy |
| [Local setup](docs/DEVICE_HANDOFF.md) | Synthetic configuration and checks |
| [Open findings](docs/OPEN_FINDINGS.md) | Gaps that still need evidence |
| [Working instructions](AGENTS.md) | Safety and publication rules |

## Local checks

Use Node.js 24 and the committed lockfile. Run `npm ci`, `npm run typecheck`, `npm run lint` and `npm test`. Use `python3 scripts/check-public.py` to inspect staged files before committing.

The public configuration uses placeholders. Never deploy it as a production configuration. Store private identifiers and credentials in Cloudflare Secrets Store. Keep chat archives, raw logs, real deployment configuration and recovery material out of Git.
