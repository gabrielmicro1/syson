"""Differential syntax/name check with the SysIDE parser bundled in the SysON container.

Usage: python -I syside_check.py <baseline.sysml> <candidate.sysml>

SysON validates uploads with syside-cli.js but gives up on large files ("could not be checked for
syntax errors"). This runs the same parser inside the running SysON container (docker compose in
syson), without a time limit. The container has no SysML standard library, so every library
name is reported unresolved; those reports are the same for both files and cancel out.
Messages are matched as a multiset keyed by (kind, source text, enclosing
declaration), so a fixed error cannot hide a new one, and every unmatched candidate message is
printed at its own line. Unmatched messages are split into:
  NEW           fails: a name unresolved in the candidate but not in the baseline, or a message kind
                seen fewer than NOISE_MIN times in the baseline;
  library noise listed, does not fail: frequent kinds caused by the missing standard library
                (typing, implicit specialization) and names already unresolved in the baseline.
Exit code 1 when there is at least one NEW message.
"""
from __future__ import annotations
import collections, os, re, subprocess, sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
NOISE_MIN = 20     # a message kind seen at least this often in the baseline is library noise
# Kinds caused by the missing standard library even though they can be rarer than NOISE_MIN: guards typed ': Boolean'
# (no ScalarValues), state definitions, assignments and 'accept after' (no States, BaseFunctions, ISQ).
LIBRARY_KINDS = {'TransitionFeature of kind guard must be a boolean expression.',
                 "Could not find implicit definition specialization for StateDefinition '*'",
                 "Could not find implicit usage specialization for AssignmentActionUsage '*'",
                 'An after expression must be a DurationValue.'}
# Whole message families caused by a missing library, matched by prefix: operator typing and implicit specialization.
LIBRARY_PREFIXES = ('Could not find operator expression type ', 'Could not find implicit ')
DECL = re.compile(r"^(\s*)(?:(?:private|public|abstract|ref|in|out|inout)\s+)*(?:package|part|port|item|attribute|action|state|"
                  r"requirement|constraint|view|use\s+case|verification|interface|connection|allocation|enum|metadata|"
                  r"occurrence|calc|flow|transition|dependency)(?:\s+def)?\s+(?:<'[^']+'>\s+)?('[^']+'|\w+)")


def enclosing(lines, ln):
    """Name of the nearest declaration at or above line ln, indented no deeper than that line."""
    if not 0 < ln <= len(lines): return '?'
    ind = len(lines[ln - 1]) - len(lines[ln - 1].lstrip())
    for j in range(ln - 1, -1, -1):
        m = DECL.match(lines[j])
        if m and len(m.group(1)) <= ind: return m.group(2)
    return '<root>'


class _R:
    def __init__(self, p): self.stdout = p.stdout.decode('utf-8', errors='replace')


def run(cmd, **kw):
    # binary capture: text mode on Windows can cut the output short
    return _R(subprocess.run(cmd, capture_output=True, **kw))


def container():
    cid = run(['docker', 'compose', 'ps', '-q', 'app'], cwd=HERE).stdout.strip()
    if not cid: sys.exit('SysON container not running (docker compose up -d in syson)')
    return cid


def check(cid, path, name):
    run(['docker', 'cp', str(path), f'{cid}:/tmp/sx/{name}.sysml'])
    r = run(['docker', 'exec', cid, 'sh', '-c',
             f'cd /tmp/sx && (test -f syside-cli.js || unzip -o -q /syson-application.jar BOOT-INF/lib/syson-sysml-import-*.jar '
             f'&& unzip -o -q BOOT-INF/lib/syson-sysml-import-*.jar syside-cli.js) && node syside-cli.js dump {name}.sysml -v >/dev/null 2>{name}.msgs; cat {name}.msgs'])   # file, not pipe: node exits before flushing pipes
    msgs = []
    for l in r.stdout.splitlines():
        m = re.match(r'^line (\d+): (.*)$', l)
        if not m: continue
        text = m.group(2)
        key, _, src = text.partition(' [')        # the bracketed source text may span lines: drop it
        key = re.sub(r"'[^']*'", "'*'", key) if key.startswith('Could not find implicit') else key
        msgs.append((int(m.group(1)), key, src.rstrip(']')[:60]))
    return msgs


def main():
    base, cand = Path(sys.argv[1]), Path(sys.argv[2])
    cid = container()
    run(['docker', 'exec', cid, 'mkdir', '-p', '/tmp/sx'])
    b, c = check(cid, base, 'base'), check(cid, cand, 'cand')
    bl = base.read_text(encoding='utf-8').split('\n'); cl = cand.read_text(encoding='utf-8').split('\n')
    kinds = collections.Counter(m for _, m, _ in b)
    unresolved_base = {m for _, m, _ in b if m.startswith('Could not resolve reference')}
    pool = collections.Counter((m, src, enclosing(bl, ln)) for ln, m, src in b)
    new, noise = [], []
    for ln, m, src in c:
        k = (m, src, enclosing(cl, ln))
        if pool[k] > 0: pool[k] -= 1; continue
        lib = m in unresolved_base if m.startswith('Could not resolve reference') else (kinds[m] >= NOISE_MIN or m in LIBRARY_KINDS or m.startswith(LIBRARY_PREFIXES))
        (noise if lib else new).append(f'{ln} in {k[2]}: {m} [{src}]')
    print(f'NEW ({len(new)}):')
    for x in new: print('  ' + x)
    print(f'library noise, unmatched ({len(noise)}):')
    for x in noise[:15]: print('  ' + x)
    if len(noise) > 15: print(f'  ... {len(noise) - 15} more')
    cb = collections.Counter(m for _, m, _ in b); cc = collections.Counter(m for _, m, _ in c)
    up = sum(1 for m in cc if cc[m] > cb.get(m, 0))
    print(f'baseline messages: {len(b)}; candidate messages: {len(c)}; kinds with more occurrences: {up}; NEW: {len(new)}')
    sys.exit(1 if new else 0)


if __name__ == '__main__':
    main()
