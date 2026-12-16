"""Link-set diff of two textual SysML v2 files (not a parser): do the links survive a revision?

Usage: python -I diff_links.py <before.sysml> <after.sysml> [--rewrite OLD=>NEW ...] [--allow-missing <file>]
       python -I diff_links.py --selftest <model.sysml>

Links compared (one line each, with the path of the declarations that own the line):
  satisfy, verify, perform, allocate (allocation statements), expose (views), derivation ends (`end #original` / `end #derive`), refinesUseCase /
  constrains / other `dependency ... from A to B`, interface `connect`, `flow`, `bind`.
A link of <before> missing in <after> is MISSING (exit 1); a new link in <after> is NEW (listed, no failure).
--rewrite OLD=>NEW applies a plain text replacement to <before> (owner paths and statements; --rewrite-text / --rewrite-owner: only one of them) first, so a
moved element (oldLogical. => systemContext.soi.) does not show every link as missing.
--allow-missing lists substrings (one per line, # comments) of MISSING links that are expected to go.
Why: diff_sysml_extension.py does not see a deleted satisfy or allocation in --map
mode; this tool does. `--selftest` deletes one link of each kind from a copy and requires them to be found.
"""
from __future__ import annotations
import importlib.util, re, sys
from collections import Counter
from pathlib import Path

_spec = importlib.util.spec_from_file_location('dse', str(Path(__file__).with_name('diff_sysml_extension.py')))
_dse = importlib.util.module_from_spec(_spec); _spec.loader.exec_module(_dse)
strip_noise = _dse.strip_noise

DECL = re.compile(r"^\s*(?:(?:private|public|protected)\s+)?(?:#[\w:]+\s+)?(?:abstract\s+)?(?:ref\s+)?"
                  r"(?:package|part|action|state|port|item|attribute|enum|requirement|use\s+case|verification|analysis|"
                  r"view|viewpoint|interface|allocation|connection|flow|constraint|calc|concern|occurrence|metadata)"
                  r"(?:\s+def)?\s+(?:<'[^']*'>\s+)?('[^']+'|[A-Za-z_]\w*)")
KINDS = [('satisfy', re.compile(r"^\s*(?:private\s+)?satisfy\b")),
         ('verify', re.compile(r"^\s*verify\b")),
         ('perform', re.compile(r"^\s*perform\b")),
         ('expose', re.compile(r"^\s*expose\b")),
         ('dependency', re.compile(r"^\s*dependency\b")),
         ('allocate', re.compile(r"\ballocate\b")),
         ('connect', re.compile(r"^\s*interface\b.*\bconnect\b")),
         ('flow', re.compile(r"^\s*(?:succession\s+)?flow\b.*\bfrom\b")),
         ('bind', re.compile(r"^\s*bind\b")),
         ('derivation', re.compile(r"^\s*end\s+#(?:RequirementDerivation::)?(?:original|derive)\b"))]


def links(path: Path):
    """One tuple (kind, owner path, statement text) per link line; a statement that continues on the
    next lines is joined until its ';' or '{'."""
    out, owners, in_comment = [], [], False
    cur = None                      # (kind, owner, [parts]) of an unfinished statement
    for line in path.read_text(encoding='utf-8').splitlines():
        c, in_comment = strip_noise(line, in_comment)
        cs = c.strip()
        if not cs: continue
        m = DECL.match(c)
        name = m.group(1).strip("'") if m else None
        if cur:
            cur[2].append(cs)
            if ';' in cs or '{' in cs:
                out.append((cur[0], cur[1], re.sub(r'\s+', ' ', ' '.join(cur[2])))); cur = None
        else:
            kind = next((k for k, rx in KINDS if rx.search(c) and (k != 'allocate' or cs.startswith('allocation'))
                         and (k in ('allocate',) or rx.match(c))), None)
            if kind:
                owner = '::'.join(o for o in owners if o)
                if ';' in cs or '{' in cs: out.append((kind, owner, re.sub(r'\s+', ' ', cs)))
                else: cur = (kind, owner, [cs])
        first = True
        for ch in c:
            if ch == '{':
                owners.append(name if (m and first) else '')
                first = False
            elif ch == '}' and owners:
                owners.pop()
    return out


def key(item, rewrites):
    kind, owner, text = item
    for o, n, where in rewrites:
        if where in ('text', 'both'): text = text.replace(o, n)
        if where in ('owner', 'both'): owner = owner.replace(o, n)
    return (kind, owner, text.rstrip(';').strip())


def compare(before, after, rewrites=(), allow=()):
    b = Counter(key(i, rewrites) for i in links(Path(before)))
    a = Counter(key(i, ()) for i in links(Path(after)))
    missing = list((b - a).elements())
    new = list((a - b).elements())
    missing = [m for m in missing if not any(s in f'{m[1]} {m[2]}' for s in allow)]
    return b, a, missing, new


def selftest(model):
    lines = Path(model).read_text(encoding='utf-8').splitlines(keepends=True)
    want = {'satisfy': r'^\s*satisfy \w+;', 'allocate': r'^\s*allocation\b.*\ballocate\b', 'expose': r'^\s*expose\b.*;',
            'verify': r'^\s*verify \w+;', 'perform': r'^\s*perform\b.*;', 'derivation': r'^\s*end #derive\b.*;'}
    tmp = Path(model).with_suffix('.selftest.sysml')
    ok = True
    for kind, rx in want.items():
        idx = [i for i, l in enumerate(lines) if re.match(rx, l)]
        if not idx: print(f'selftest {kind}: no sample'); continue
        i = idx[len(idx) // 2]
        mutated = lines[:i] + lines[i + 1:]
        tmp.write_text(''.join(mutated), encoding='utf-8')
        _, _, missing, _ = compare(model, str(tmp))
        hit = any(m[0] == kind for m in missing)
        print(f'selftest {kind}: deleted line {i + 1} -> {"found" if hit else "NOT FOUND"}')
        ok &= hit
    tmp.unlink(missing_ok=True)
    return 0 if ok else 1


def main():
    argv = sys.argv[1:]
    if argv and argv[0] == '--selftest': sys.exit(selftest(argv[1]))
    rewrites, allow = [], []
    i = 2
    while i < len(argv):
        if argv[i] in ('--rewrite', '--rewrite-text', '--rewrite-owner'):
            o, n = argv[i + 1].split('=>')
            rewrites.append((o, n, {'--rewrite': 'both', '--rewrite-text': 'text', '--rewrite-owner': 'owner'}[argv[i]])); i += 2
        elif argv[i] == '--allow-missing':
            allow = [l.strip() for l in Path(argv[i + 1]).read_text(encoding='utf-8').splitlines()
                     if l.strip() and not l.startswith('#')]; i += 2
        else: i += 1
    b, a, missing, new = compare(argv[0], argv[1], rewrites, allow)
    print(f'Links before: {sum(b.values())}; after: {sum(a.values())}')
    print(f'\nMISSING: {len(missing)}')
    for k in missing[:200]: print(f'  {k[0]} in {k[1] or "(root)"}: {k[2][:160]}')
    print(f'\nNEW: {len(new)}')
    for k in new[:50]: print(f'  {k[0]} in {k[1] or "(root)"}: {k[2][:160]}')
    if len(new) > 50: print('  ...')
    sys.exit(1 if missing else 0)


if __name__ == '__main__':
    main()
