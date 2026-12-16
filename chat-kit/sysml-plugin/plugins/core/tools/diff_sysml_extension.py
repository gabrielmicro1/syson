"""Element-level diff of two textual SysML v2 files (not a parser).

Usage: python -I diff_sysml_extension.py <baseline.sysml> <candidate.sysml>
       python -I diff_sysml_extension.py <baseline.sysml> <candidate.sysml> --map <id_map.csv>
       python -I diff_sysml_extension.py <baseline.sysml> <candidate.sysml> --expect <expected.csv>
         (kind,element rows; exit 0 only if every change is listed and every listed change happened.
          Link survival is checked by diff_links.py.)

Extension mode (default): an element whose own text only gained lines (no line changed or deleted)
is EXTENDED, not MODIFIED - e.g. a new port, satisfy or transition inside an existing definition,
which the checklist allows. EXTENDED rows are listed for review and do not fail the gate.
Map mode (--map, for a restructure/renumbering): the CSV (kind,old_id,new_id,element; kind NAME
= renamed identifier) is applied to the baseline, qualified references are reduced to their last
segment on both sides and imports are ignored; elements are matched by (name, short ID). A clean
report (0 removed / modified / extended) means the same elements with the same text.

Tracks named definitions, packages, requirements, use cases, verification cases and views
(see KINDS); part/port/action usages are not tracked, so read the text diff for those.
Reports ADDED, REMOVED, MODIFIED and RENAMED elements by qualified name, plus DANGLING
references: old names of removed/renamed elements still used in the candidate.
An element is MODIFIED when its own text changes (header, doc, attributes, dependencies,
untracked children); a change inside a nested tracked element is reported on that element
only. Packages are compared on their own lines too (header, imports and every untracked usage
directly in them: satisfy, flow, allocate, connect, part usages with their bodies, dependencies,
expose), so a deleted satisfy or allocation is MODIFIED. In --map mode
packages are still compared through their children only. A rename is detected
when the short ID <'...'> is kept, or when the body without the name is unchanged and unique.
Exit code 1 if anything was removed, modified or renamed (the additive-extension gate).
"""
from __future__ import annotations
import csv, difflib, hashlib, re, sys
from pathlib import Path

KINDS = (r'package|part\s+def|action\s+def|state\s+def|interface\s+def|port\s+def|item\s+def|'
         r'attribute\s+def|enum\s+def|constraint\s+def|calc\s+def|metadata\s+def|occurrence\s+def|'
         r'connection\s+def|flow\s+def|allocation\s+def|concern\s+def|requirement\s+def|requirement|'
         r'use\s+case\s+def|use\s+case|verification\s+def|verification|analysis\s+def|'
         r'viewpoint\s+def|view\s+def|view')
DECL = re.compile(r'^\s*(?:(?:private|public|protected)\s+)?(?:abstract\s+)?(?:' + KINDS + r')\s+'
                  r"(?:<'?([^>']+)'?>\s+)?(?:'([^']+)'|([A-Za-z_][\w-]*))")
PACKAGE = re.compile(r'^\s*(?:(?:private|public)\s+)?package\b')
WORD = re.compile(r"'[^']+'|[A-Za-z_][\w-]*")


def strip_noise(line: str, in_comment: bool):
    """Drop /* */ and // comments and string literals, so braces and names inside them are ignored."""
    out, i = [], 0
    while i < len(line):
        if in_comment:
            j = line.find('*/', i)
            if j < 0: return ''.join(out), True
            i, in_comment = j + 2, False
        elif line.startswith('/*', i): in_comment, i = True, i + 2
        elif line.startswith('//', i): break
        elif line[i] == '"':
            j = line.find('"', i + 1); i = len(line) if j < 0 else j + 1
        else: out.append(line[i]); i += 1
    return ''.join(out), in_comment


def elements(path: Path):
    lines = path.read_text(encoding='utf-8').splitlines()
    code, in_comment = [], False
    for line in lines:
        c, in_comment = strip_noise(line, in_comment); code.append(c)
    out = {}
    scopes = []      # one entry per open brace: tracked element name or None
    stack = []       # open tracked elements: (qualified name, scope depth of their body)
    for i, line in enumerate(lines):
        c, m = code[i], DECL.match(code[i])
        q = None
        if m:
            name = m.group(2) or m.group(3)
            q = '::'.join([n for n in scopes if n] + [name])
            out[q] = {'id': m.group(1), 'name': name, 'kind': 'package' if PACKAGE.match(c) else 'element',
                      'line': line.strip(), 'own': [], 'code': [], 'text': [], 'start': i + 1}
        owner = q or (stack[-1][0] if stack else None)
        if owner:
            e = out[owner]
            e['own'].append(line.strip())
            e['code'].append(c.strip())
            if c.strip() != line.strip(): e['text'].append(line.strip())   # doc / comment / string text
        first = True
        for ch in c:
            if ch == '{':
                scopes.append(out[q]['name'] if (q and first) else None)
                if q and first: stack.append((q, len(scopes)))
                first = False
            elif ch == '}' and scopes:
                if stack and stack[-1][1] == len(scopes): stack.pop()
                scopes.pop()
    for e in out.values():
        body = '\n'.join(e['own'])
        e['digest'] = hashlib.sha256(body.encode()).hexdigest()
        unnamed = re.sub(r"(?<![\w'])" + re.escape(e['name']) + r"(?![\w'])", '<NAME>', body)
        e['shape'] = hashlib.sha256(unnamed.encode()).hexdigest()
    return out, code


TOKEN = re.compile(r"'[^']*'|\"[^\"]*\"|[\w.-]+|\S")


def only_insertions(a, b):
    """True when b is a with lines inserted (no line of a changed or deleted)."""
    ops = difflib.SequenceMatcher(None, a, b, autojunk=False).get_opcodes()
    return all(t in ('equal', 'insert') for t, *_ in ops)


def only_token_insertions(a, b):
    """True when b is a with tokens inserted: catches a one-line usage reflowed to take a new
    port (`part x { port p; }` -> `part x { port p;` / `port q;` / `}`). Any deleted or
    replaced token still fails."""
    ta, tb = TOKEN.findall('\n'.join(a)), TOKEN.findall('\n'.join(b))
    ops = difflib.SequenceMatcher(None, ta, tb, autojunk=False).get_opcodes()
    return all(t in ('equal', 'insert') for t, *_ in ops)


QUAL = re.compile(r"(?:(?:'[^']+'|[A-Za-z_]\w*)::)+(?='[^']+'|[A-Za-z_]\w*|\*)")


def main_map(bpath, cpath, mpath):
    ids, names = {}, {}
    with open(mpath, encoding='utf-8') as f:
        for r in csv.DictReader(f):
            (names if r['kind'] == 'NAME' else ids)[r['old_id']] = r['new_id']
    id_rx = (re.compile(r"(?<![\w.-])(" + '|'.join(re.escape(k) for k in sorted(ids, key=len, reverse=True)) + r")(?![\w-]|\.\d)")
             if ids else None)    # a map without ID rows (a revision that renumbers nothing) has no ID pattern
    nm_rx = [(re.compile(r"(?<![\w])" + re.escape(o) + r"(?![\w])"), n) for o, n in names.items()]
    def norm(line, translate):
        if translate:
            if id_rx: line = id_rx.sub(lambda m: ids[m.group(1)], line)
            line = line.replace("'Functional Requirements'", names.get('Functional Requirements', "'Functional Requirements'"))
            for rx, n in nm_rx: line = rx.sub(n, line)
        return QUAL.sub('', line)
    def load(path, translate):
        els, _ = elements(Path(path))
        out = {}
        for q, e in els.items():
            name = e['name']
            if translate:
                name = names.get(name.strip("'"), name)
            key = (name, ids.get(e['id'], e['id']) if translate else e['id'])
            own = [norm(l, translate) for l in e['own'] if not re.match(r'(private|public)\s+import', l)]
            if e['kind'] == 'package': own = []          # containers: membership compared through their children
            out.setdefault(key, []).append((q, own, e['start']))
        return out
    base, cand = load(bpath, True), load(cpath, False)
    removed, added, modified, extended = [], [], [], []
    for k in sorted(set(base) | set(cand), key=str):
        b, c = base.get(k, []), cand.get(k, [])
        for i in range(max(len(b), len(c))):
            if i >= len(c): removed.append(f'{b[i][0]}'); continue
            if i >= len(b): added.append(f'{c[i][0]}  (line {c[i][2]})'); continue
            if b[i][1] != c[i][1]:
                (extended if only_insertions(b[i][1], c[i][1]) else modified).append(f'{c[i][0]}  (line {c[i][2]})')
    print(f'Baseline elements: {sum(map(len, base.values()))}; candidate elements: {sum(map(len, cand.values()))}')
    for label, rows in [('ADDED', added), ('REMOVED', removed), ('MODIFIED', modified), ('EXTENDED', extended)]:
        print(f'\n{label}: {len(rows)}')
        for r in rows: print('  ' + r)
    sys.exit(1 if removed or modified or extended else 0)


def main():
    if '--map' in sys.argv:
        i = sys.argv.index('--map'); return main_map(sys.argv[1], sys.argv[2], sys.argv[i + 1])
    base, _ = elements(Path(sys.argv[1]))
    cand, cand_code = elements(Path(sys.argv[2]))
    removed, added, renamed = set(base) - set(cand), set(cand) - set(base), []
    by_id = {}
    for k in added:
        if cand[k]['id']: by_id.setdefault(cand[k]['id'], []).append(k)
    for k in sorted(removed):                     # 1. same short ID
        hits = by_id.get(base[k]['id'] or '', [])
        if len(hits) == 1 and hits[0] in added:
            renamed.append((k, hits[0])); added.discard(hits[0])
    removed -= {o for o, _ in renamed}
    old_shapes, new_shapes = {}, {}               # 2. same body without the name, unique on both sides
    for k in removed: old_shapes.setdefault(base[k]['shape'], []).append(k)
    for k in added: new_shapes.setdefault(cand[k]['shape'], []).append(k)
    for s, olds in old_shapes.items():
        news = new_shapes.get(s, [])
        if len(olds) == 1 and len(news) == 1:
            renamed.append((olds[0], news[0])); removed.discard(olds[0]); added.discard(news[0])
    renamed.sort()
    # Packages too: their own lines hold every package-level usage (satisfy, flow, allocate,
    # connect, part usages and their bodies, realises dependencies, expose). Lines only
    # added -> EXTENDED; a deleted or changed line -> MODIFIED.
    both = [k for k in set(base) & set(cand) if base[k]['digest'] != cand[k]['digest']]
    extended = sorted(k for k in both if only_insertions(base[k]['own'], cand[k]['own']))
    # reflow: code tokens only inserted AND every doc/comment line of the baseline kept verbatim
    reflowed = sorted(k for k in both if k not in extended
                      and only_token_insertions(base[k]['code'], cand[k]['code'])
                      and only_insertions(base[k]['text'], cand[k]['text']))
    extended = sorted(extended + reflowed)
    modified = sorted(k for k in both if k not in extended)
    # a rename found by short ID may also have changed the body
    modified += [f'{o} -> {n}' for o, n in renamed if base[o]['kind'] != 'package' and base[o]['shape'] != cand[n]['shape']]

    uses = {}
    for i, c in enumerate(cand_code):
        for w in WORD.findall(c): uses.setdefault(w.strip("'"), []).append(i + 1)
    gone = {base[k]['name'] for k in removed} | {base[o]['name'] for o, _ in renamed}
    declared = {e['name'] for e in cand.values()}
    dangling = sorted(f"{n}: lines {uses[n][:10]}{' ...' if len(uses[n]) > 10 else ''}"
                      for n in gone if n in uses and n not in declared)

    def fmt(d, k):
        return f"{k}  <'{d[k]['id']}'>  (line {d[k]['start']})" if d[k]['id'] else f"{k}  (line {d[k]['start']})"
    print(f'Baseline elements: {len(base)}; candidate elements: {len(cand)}')
    for label, rows in [('ADDED', [fmt(cand, k) for k in sorted(added)]),
                        ('REMOVED', [fmt(base, k) for k in sorted(removed)]),
                        ('MODIFIED', [fmt(cand, k) if k in cand else k for k in modified]),
                        ('EXTENDED (lines added inside an existing element; review)',
                         [fmt(cand, k) + ('  [reflowed: tokens inserted into an existing line]' if k in reflowed else '')
                          for k in extended]),
                        ('RENAMED', [f'{o} -> {n}  (line {cand[n]["start"]})' for o, n in renamed]),
                        ('DANGLING REFERENCES (old names still used in candidate)', dangling)]:
        print(f'\n{label}: {len(rows)}')
        for row in rows: print('  ' + row)
    if '--expect' in sys.argv:
        # Every REMOVED / MODIFIED / RENAMED element must be listed in the expected-change
        # CSV (kind,element; element = qualified name, or a prefix ending in '*'), and every listed row
        # must have happened. EXTENDED rows are not checked.
        i = sys.argv.index('--expect')
        want = []
        with open(sys.argv[i + 1], encoding='utf-8') as f:
            for r in csv.DictReader(f): want.append((r['kind'].strip().upper(), r['element'].strip()))
        seen = ([('REMOVED', k) for k in removed] + [('MODIFIED', k.split(' -> ')[0]) for k in modified]
                + [('RENAMED', o) for o, _ in renamed])
        _id = re.compile(r"\s+<'[^']+'>$")   # a trailing short-name tag is not part of the identity
        def hit(w, s_):
            a, b = _id.sub('', w[1]), _id.sub('', s_)
            return b.startswith(a[:-1]) if a.endswith('*') else b == a
        unexpected = [s_ for s_ in seen if not any(w[0] == s_[0] and hit(w, s_[1]) for w in want)]
        unused = [w for w in want if not any(w[0] == s_[0] and hit(w, s_[1]) for s_ in seen)]
        print(f'\nEXPECT: {len(want)} listed, {len(seen)} observed')
        for k, n in unexpected: print(f'  UNEXPECTED {k}: {n}')
        for k, n in unused: print(f'  NOT CHANGED {k}: {n}')
        sys.exit(1 if unexpected or unused else 0)
    sys.exit(1 if removed or modified or renamed else 0)


if __name__ == '__main__':
    main()
