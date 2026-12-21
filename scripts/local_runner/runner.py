"""Parent-owned, local one-job Codex harness. Assignments are trusted operator input."""
import argparse
import fcntl
import hashlib
import json
import os
from pathlib import Path
import re
import signal
import subprocess
import sys
import time


def digest(data):
    return hashlib.sha256(data).hexdigest()


def save(path, value):
    tmp = path.with_suffix('.tmp')
    tmp.write_text(json.dumps(value, indent=2) + '\n')
    os.replace(tmp, path)


def git(repo, *args):
    return subprocess.check_output(['git', '-C', str(repo), *args], stderr=subprocess.PIPE)


def snapshot(repo, trusted=()):
    names = git(repo, 'ls-files', '-co', '--exclude-standard', '-z').decode().split('\0')
    result = {}
    for name in sorted((set(names) | set(trusted)) - {''}):
        p = repo / name
        if name == 'node_modules':
            continue  # Explicit dependency link, not candidate source.
        if p.is_symlink():
            result[name] = 'symlink:' + os.readlink(p)
        elif p.is_file():
            result[name] = digest(p.read_bytes()) + ':' + str(p.stat().st_mode & 0o777)
    return result


def cleanup_group(pgid):
    """Reap ordinary worker descendants before verifying or releasing ownership.

    Detached session escape is forbidden by the worker contract; this is not a
    substitute for OS containment against deliberately hostile executables.
    """
    def live_members():
        rows = subprocess.check_output(['ps', '-axo', 'pgid=,stat='], text=True)
        return any(int(parts[0]) == pgid and not parts[1].startswith('Z')
                   for line in rows.splitlines() if len(parts := line.split()) >= 2)
    for sig in (signal.SIGTERM, signal.SIGKILL):
        if not live_members():
            return
        try:
            os.killpg(pgid, sig)
        except ProcessLookupError:
            return
        until = time.monotonic() + 2
        while time.monotonic() < until:
            if not live_members():
                return
            time.sleep(.02)
    if live_members():
        raise RuntimeError('worker process group still active; manual cleanup required')


def execute(assignment, evidence, resume=False, worker_command=None, reviewer_command=None):
    """Command overrides exist only for parent-owned recovery tests, never job JSON."""
    repo = Path(assignment['repository']).resolve()
    base = git(repo, 'rev-parse', assignment['base'] + '^{commit}').decode().strip()
    # Revalidate refs without fetching or printing remotes/credentials.
    git(repo, 'status', '--porcelain')
    git(repo, 'for-each-ref', '--format=%(refname) %(objectname)', 'refs/heads', 'refs/remotes')
    job_id = assignment['id']
    if not re.fullmatch('[a-zA-Z0-9_-]{1,80}', job_id):
        raise ValueError('invalid job id')
    allowed = set(assignment['allowed_files'])
    if not allowed or any(Path(p).is_absolute() or '..' in Path(p).parts for p in allowed):
        raise ValueError('allowed_files must be explicit relative file paths')
    if any(p.startswith(('.git/', 'node_modules/')) or p in ('.git', 'node_modules') for p in allowed):
        raise ValueError('Git and dependency paths cannot be edited')
    trusted_bytes = {name: Path(source).read_bytes() for name, source in assignment.get('trusted_files', {}).items()}
    trusted_hashes = {name: digest(data) for name, data in trusted_bytes.items()}
    fingerprint = digest(json.dumps({**assignment, 'resolved_base': base, 'trusted_hashes': trusted_hashes}, sort_keys=True).encode())
    def snap(path):
        return snapshot(path, trusted_hashes)
    common = Path(git(repo, 'rev-parse', '--path-format=absolute', '--git-common-dir').decode().strip())
    evidence = Path(evidence).resolve()
    evidence.mkdir(parents=True, exist_ok=True)
    job = evidence / job_id
    with (common / 'local-runner.lock').open('a+') as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            return {'id': job_id, 'state': 'busy', 'reason': 'Another runner or its child still holds repository ownership'}
        job.mkdir(exist_ok=True)
        receipt = job / 'receipt.json'
        state = json.loads(receipt.read_text()) if receipt.exists() else None
        if state and state['fingerprint'] != fingerprint:
            raise ValueError('job id already belongs to a different assignment')
        if state and state['state'] == 'verified':
            if snap(Path(state['checkout'])) != state['candidate']:
                raise ValueError('verified candidate changed; prior receipt cannot be reused')
            for name, expected in state.get('artifacts', {}).items():
                artifact = job / name
                if not artifact.is_file() or digest(artifact.read_bytes()) != expected:
                    raise ValueError('verified evidence missing or changed: ' + name)
            if not state.get('artifacts'):
                raise ValueError('verified receipt has no artifact manifest')
            return state
        if state and not resume:
            return {**state, 'reason': 'Inspect persisted state and use explicit --resume; no worker restarted'}
        checkout = Path(state['checkout']) if state else job / 'checkout'
        if not state:
            state = {'id': job_id, 'fingerprint': fingerprint, 'base': base, 'checkout': str(checkout),
                     'state': 'preparing', 'history': [], 'checks': [], 'runtime': sys.version, 'trusted_hashes': trusted_hashes}
        attempt = job / ('attempt-' + str(len(state['history'])))
        attempt.mkdir()
        def transition(status, **extra):
            state.update(extra, state=status)
            state['history'].append({'state': status, 'at': time.time()})
            save(receipt, state)
        def command(args, name, stdin=None):
            with (attempt / (name + '.stdout')).open('w') as out, (attempt / (name + '.stderr')).open('w') as err:
                proc = subprocess.Popen(args, cwd=checkout, stdin=subprocess.PIPE if stdin else subprocess.DEVNULL,
                                        stdout=out, stderr=err, start_new_session=True, pass_fds=(lock.fileno(),))
                state['process'] = {'pid': proc.pid, 'command': args, 'evidence': str(attempt.relative_to(job) / name)}
                save(receipt, state)
                try:
                    proc.communicate(stdin.encode() if stdin else None)
                except BaseException:
                    cleanup_group(proc.pid)
                    proc.wait(timeout=5)
                    raise
                cleanup_group(proc.pid)
                state['process']['exit'] = proc.returncode
                save(receipt, state)
                return proc.returncode
        try:
            if not checkout.exists():
                transition('preparing')
                subprocess.run(['git', '-C', str(repo), 'worktree', 'add', '--detach', str(checkout), base], check=True, capture_output=True)
                deps = repo / 'node_modules'
                if deps.exists():
                    (checkout / 'node_modules').symlink_to(deps, target_is_directory=True)
                for relative, data in trusted_bytes.items():
                    path = Path(relative)
                    if path.is_absolute() or '..' in path.parts or relative in allowed:
                        raise ValueError('invalid trusted file path')
                    target = checkout / path
                    target.parent.mkdir(parents=True, exist_ok=True)
                    target.write_bytes(data)
                state['initial'] = snap(checkout)
                save(job / 'assignment.json', assignment)
                transition('prepared')
            elif 'initial' not in state:
                raise ValueError('incomplete setup requires operator inspection; existing checkout preserved')
            if not resume:
                transition('working')
                prompt = assignment['prompt'] + '\nYou ARE the coding worker. Do not delegate. Edit only: ' + ', '.join(sorted(allowed)) + '. Do not edit tests or Git metadata. Do not launch background processes or detach processes from the worker process group. Parent runs independent review. Follow AGENTS.md; do not access accounts, Shopify or deploy. Do not use held/pending skills. Run terminal preflight and exact desktop Codex MCP preflight if available; otherwise report unavailable without substituting connectors.'
                args = worker_command or ['codex', 'exec', '-s', 'workspace-write', '-c', 'approval_policy="never"', '--ephemeral', '--json', '-']
                code = command(args, 'worker', prompt)
                if code:
                    transition('blocked', reason='Worker exited unsuccessfully; inspect worker evidence before recovery')
                    return state
            # Resume intentionally verifies existing edits; never silently relaunches a writer.
            transition('verifying')
            current = snap(checkout)
            changed = {p for p in current.keys() | state['initial'].keys() if current.get(p) != state['initial'].get(p)}
            state['changed_files'] = sorted(changed)
            if not changed or changed - allowed:
                transition('failed', reason='No deliverable or edits outside allowed files', candidate=current)
                return state
            if git(checkout, 'rev-parse', 'HEAD').decode().strip() != base:
                raise ValueError('worker changed Git HEAD')
            patch = git(checkout, 'diff', '--binary', base, '--', *sorted(changed))
            tracked = set(git(checkout, 'ls-files', '-z').decode().split('\0'))
            for name in sorted(changed - tracked):
                p = checkout / name
                if p.is_symlink():
                    raise ValueError('new symlinks cannot be deliverables')
                diff = subprocess.run(['git', 'diff', '--no-index', '--binary', '--', '/dev/null', name], cwd=checkout, capture_output=True)
                if diff.returncode not in (0, 1):
                    raise ValueError('failed to package new file')
                patch += diff.stdout
            (attempt / 'candidate.patch').write_bytes(patch)
            state['patch_sha256'] = digest(patch)
            state['candidate'] = current
            state['checks'] = []
            for i, args in enumerate(assignment['checks']):
                code = command(args, 'check-' + str(i))
                state['checks'].append({'args': args, 'exit': code, 'output': str(attempt.relative_to(job) / ('check-' + str(i)))})
                if snap(checkout) != current:
                    raise ValueError('verification mutated candidate')
                if code:
                    transition('failed', reason='Trusted acceptance check failed')
                    return state
            if not state['checks']:
                raise ValueError('no trusted checks supplied')
            transition('reviewing')
            schema = {'type': 'object', 'properties': {'verdict': {'type': 'string', 'enum': ['approved', 'changes_required']}, 'findings': {'type': 'array', 'items': {'type': 'string'}}}, 'required': ['verdict', 'findings'], 'additionalProperties': False}
            save(attempt / 'review-schema.json', schema)
            review_path = attempt / 'review.json'
            if review_path.exists():
                review_path.unlink()
            args = reviewer_command or ['codex', 'exec', '-s', 'read-only', '-c', 'approval_policy="never"', '--ephemeral', '--json', '--output-schema', str(attempt / 'review-schema.json'), '-o', str(review_path), '-']
            prompt = 'You ARE the independent read-only reviewer. Do not delegate or edit. Follow AGENTS.md and all account/skill boundaries. Run terminal preflight; exact Codex desktop MCP if present, otherwise report unavailable, no substitute connector. Review this exact candidate against the assignment below using actual files and git diff, including untracked allowed files. Return approved only without unresolved findings. Assignment: ' + json.dumps(assignment)
            code = command(args, 'reviewer', prompt)
            if snap(checkout) != current:
                raise ValueError('review mutated candidate')
            if code or not review_path.exists():
                transition('blocked', reason='Independent reviewer did not produce required evidence')
                return state
            review = json.loads(review_path.read_text())
            state['review'] = review
            if review.get('verdict') != 'approved' or review.get('findings') != []:
                transition('failed', reason='Independent review has unresolved findings')
                return state
            state['artifacts'] = {str(p.relative_to(job)): digest(p.read_bytes()) for p in attempt.iterdir() if p.is_file()}
            transition('verified', reason='Actual allowed patch, unchanged candidate, trusted checks and independent review passed')
        except (KeyboardInterrupt, SystemExit):
            transition('interrupted', reason='Execution interrupted; edits preserved; inspect then explicitly resume verification')
        except (OSError, subprocess.SubprocessError, ValueError, RuntimeError) as exc:
            transition('blocked', reason=str(exc))
        return state


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('assignment')
    parser.add_argument('--evidence', required=True)
    parser.add_argument('--resume', action='store_true', help='Inspect first. Reverify existing candidate without relaunching worker.')
    args = parser.parse_args()
    signal.signal(signal.SIGTERM, lambda *_: (_ for _ in ()).throw(KeyboardInterrupt()))
    result = execute(json.loads(Path(args.assignment).read_text()), args.evidence, args.resume)
    print(json.dumps(result, indent=2))
    return 0 if result['state'] == 'verified' else 1


if __name__ == '__main__':
    sys.exit(main())
