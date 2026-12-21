"""Fail on common privacy leaks in the Git index or an outgoing commit range."""
import re
import subprocess
import sys


def git(*args, data=None):
    return subprocess.check_output(['git', *args], input=data)


blocked = re.compile(
    r'(^|/)(project-context|evidence|private|\.codex|chat[-_ ]?exports?|'
    r'conversations?|transcripts?|sessions?|\.env[^/]*|\.dev\.vars[^/]*|auth\.json)(/|$)'
    r'|\.(jsonl|log|bundle|p12|pem|key|patch|zip|tgz|gz|b64)$', re.I)
patterns = {
    'email': rb'[\w.+-]+@(?!(?:[\w-]+\.)*(?:invalid|example|example\.com|users\.noreply\.github\.com)\b)[\w.-]+\.[a-z]{2,}',
    'local path': rb'(?:/(?:Users|home)/|[a-z]:[\\/]+Users[\\/]+)[a-z0-9._-]+',
    'tenant hostname': rb'[\w-]+\.(?:workers\.dev|pages\.dev|vercel\.app)\b',
    'resource ID': rb'(?<![a-f0-9])(?:[a-f0-9]{32}|(?!00000000-0000-0000-0000-000000000000)[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12})(?![a-f0-9])',
    'credential': rb'(?:sk-|gh[pousr]_|github_pat_)[a-z0-9_-]{20,}|BEGIN (?:[A-Z0-9 ]+ )?PRIVATE KEY',
    'private config': rb'["\x27]?(?:account_id|database_id|store_id|zone_id|project_id|REPORT_EMAIL|AI_GATEWAY_BASE)["\x27]?\s*[:=]\s*["\x27](?!(?:0{8}-|example|fixture|local-|offline|test|https://gateway\.example|private|outside|unauthorized|stored|not-approved|denied|string|p["\x27]))[^"\x27\r\n]{6,}["\x27]',
    'chat export': rb'"(?:mapping|messages|turns)"\s*:\s*[\[{][\s\S]{0,1600}"(?:user|assistant|userMessage|agentMessage)"',
    'conversation': rb'"(?:role|type)"\s*:\s*"(?:userMessage|agentMessage|user|assistant)"|^<\|(?:im_start|im_end)\|>',
}
rules = {k: re.compile(v, re.I | re.M) for k, v in patterns.items()}
objects = {}
findings = set()


def add(name, oid):
    if blocked.search(name) or name.lower().endswith((".tar", ".tgz", ".bak", ".sqlite", ".har")):
        findings.add('private path')
    objects[oid] = name


if len(sys.argv) > 1:
    for commit in git('rev-list', *sys.argv[1:]).splitlines():
        add('commit metadata', commit)
        for line in git('ls-tree', '-rz', commit).split(b'\0'):
            if line:
                meta, name = line.split(b'\t', 1)
                add(name.decode(errors='replace'), meta.split()[2])
else:
    for line in git('ls-files', '-sz').split(b'\0'):
        if line:
            meta, name = line.split(b'\t', 1)
            add(name.decode(errors='replace'), meta.split()[1])

stream = git('cat-file', '--batch', data=b''.join(oid + b'\n' for oid in objects))
offset = 0
for oid, name in objects.items():
    end = stream.index(b'\n', offset)
    size = int(stream[offset:end].split()[2])
    content = name.encode() + b'\n' + stream[end + 1:end + 1 + size]
    offset = end + 2 + size
    for label, pattern in rules.items():
        if pattern.search(content):
            findings.add(label)
if findings:
    sys.exit('Publication blocked. Review locally for ' + ', '.join(sorted(findings)))
print('Privacy checks passed for', len(objects), 'Git objects.')
