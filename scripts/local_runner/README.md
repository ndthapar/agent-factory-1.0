# Local single-task coding runner


This is a local, trusted-operator runner. The parent prepares a detached Git worktree, starts one Codex CLI writer under `workspace-write` with noninteractive approval handling, checks its actual changes, runs fixed commands and invokes a separate `read-only` reviewer. It never publishes or connects to the hosted workflow lease.

Run with Python 3 on macOS or another Unix environment with `fcntl`, Git, `ps` and Codex CLI:

```sh
python3 -B scripts/local_runner/runner.py /absolute/path/assignment.json --evidence /absolute/path/jobs
```

The operator-owned assignment supplies `id`, `repository`, an explicit `base` commit/ref, `prompt`, explicit `allowed_files`, fixed argv arrays in `checks`, and optionally `trusted_files` mapping destination paths to local acceptance inputs. Do not accept assignments or check commands directly from an untrusted model or public request. Check commands execute with parent permissions. Source refs are checked without fetching. Existing integration changes are not copied implicitly; work starts from the named commit.

The repository lock prevents simultaneous runner jobs against the same source repository. Worker processes inherit ownership. Ordinary descendants are terminated before verification, with escalation when necessary. Workers must not create detached sessions or background services. This is not containment for deliberately hostile executables. Git worktrees separate changes; the OS sandbox supplies a separate boundary. The optional node_modules link reuses existing dependencies and is not an isolation boundary.

`verified` requires an actual allowed patch, every trusted check passing, unchanged candidate files through checks/review, and a structured independent approval with no unresolved findings. Zero CLI exit or a final prose claim cannot satisfy that gate. Tests and other trusted overlays are hashed and kept separate from the deliverable patch. New deliverable files are included. Each attempt retains its own logs, patch and review artifacts. A verified repeat validates candidate and evidence hashes before returning the existing receipt.

After interruption or failure, inspect `receipt.json`, the working copy and attempt logs. Explicit recovery rechecks the preserved candidate without automatically launching another writer:

```sh
python3 -B scripts/local_runner/runner.py /absolute/path/assignment.json --evidence /absolute/path/jobs --resume
```

A changed assignment or trusted input cannot reuse the same job identity. Concrete repairs are made by the integration owner or a separately authorized bounded repair assignment, followed by fresh checks and review. Failed attempts remain evidence. Receipts and hashes detect changes relative to their recorded digests; they are not immutable storage.

Recovery tests use controlled local subprocesses and a fake reviewer response. They establish runner gate behavior, not real model quality. The separate smoke evidence and taxonomy job use the actual installed Codex CLI and reviewer.

```sh
python3 -B scripts/local_runner/test_runner.py
```

No Shopify, prohibited email account, remote push, hosted migration, deployment, provider purchase or credit reset is authorized by invoking this runner. Child desktop MCP availability must be checked independently and unavailable tools reported accurately. Held or pending skills remain unavailable.
