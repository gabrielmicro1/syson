"""Approximate name-resolution check for qualified references (a::b::c) in a textual SysML v2 file.

Usage: python -I check_references.py <model.sysml> [--allow <file>]

Not a parser. For every qualified name in code (docs, comments and strings ignored) it resolves the
first segment lexically - members of the enclosing namespaces, then members imported into them with
`import X::*` / `import X::**` - and every further segment as an owned member (or a member imported
into that namespace). Declarations are found with a keyword regex (see KW), so features of library
types (e.g. StandardViewDefinitions::GeneralView, ISQ, SI) are skipped when the first segment is not
declared in the file. Unqualified names are out of scope (syside_check.py covers them).
Prints unresolved references. Exit code without --allow: 1 if any unresolved.
With --allow <file> (one qualified path per line, '#' comments; line numbers not used; a line
'typed <usage path> => <definition path>' lets paths below a usage typed by a definition resolve through it):
0 = the unresolved set equals the allow-list, 1 = a new unresolved path, 2 = an allow-list
entry no longer occurs (stale: remove it). An unbalanced '}' is reported, not a crash.
"""
from __future__ import annotations
import re, sys
from pathlib import Path

KW = (r'package|part\s+def|part|item\s+def|item|attribute\s+def|attribute|enum\s+def|enum|port\s+def|port|'
      r'interface\s+def|interface|action\s+def|action|state\s+def|state|use\s+case\s+def|use\s+case|'
      r'requirement\s+def|requirement|constraint\s+def|constraint|verification\s+def|verification|view\s+def|view|'
      r'metadata\s+def|allocation\s+def|allocation|connection\s+def|connection|calc\s+def|calc|objective|dependency|'
      r'occurrence\s+def|occurrence|analysis\s+def|flow|comment|transition|subject|actor|perform\s+action|exhibit\s+state|'
      r'include\s+use\s+case|satisfy|ref\s+part|ref\s+item|end\s+port|end\s+part|end|in|out|inout|event\s+occurrence')
DECL = re.compile(r"^\s*(?:(?:private|public|protected)\s+)?(?:abstract\s+)?(?:(?:in|out|inout|ref|derived|readonly)\s+)*(?:" + KW +
                  r")\s+(?:<'([^']+)'>\s+)?('[^']+'|[A-Za-z_]\w*)")
NAME = r"(?:'[^']+'|[A-Za-z_]\w*)"
CHAIN = re.compile(r"(?<![\w.'])" + NAME + r"(?:::(?:" + NAME + r"|\*\*|\*))+")
IMPORT = re.compile(r"^\s*(?:private|public)\s+import\s+(" + NAME + r"(?:::" + NAME + r")*)::(\*\*|\*)\s*;")
ENUM_LIT = re.compile(r"^\s*(?:enum\s+)?([A-Za-z_]\w*)\s*;")


def strip(lines):
    out, st = [], False
    for l in lines:
        o, i = '', 0
        while i < len(l):
            if st:
                j = l.find('*/', i)
                if j < 0: i = len(l); break
                i, st = j + 2, False
            elif l.startswith('/*', i): st, i = True, i + 2
            elif l.startswith('//', i): break
            elif l[i] == '"':
                j = l.find('"', i + 1); i = len(l) if j < 0 else j + 1
            else: o += l[i]; i += 1
        out.append(o)
    return out


class NS:
    def __init__(self, name, parent):
        self.name, self.parent, self.members, self.imports, self.kind = name, parent, {}, [], None


def build(code):
    root = NS('<root>', None)
    stack = [root]
    refs = []
    for i, c in enumerate(code):
        cur = stack[-1]
        m = DECL.match(c)
        new = None
        for t in re.finditer(r"\bthen\s+(?:perform\s+)?action\s+('[^']+'|[A-Za-z_]\w*)(?!\s*::)", c):   # declared mid-succession
            nm = t.group(1).strip("'")
            new = cur.members.get(nm) or NS(nm, cur)
            cur.members[nm] = new
        if m and not c.strip().startswith(('satisfy', 'include')):
            nm = m.group(2).strip("'")
            new = cur.members.get(nm) or NS(nm, cur)
            cur.members[nm] = new
        elif cur.kind == 'enum' and ENUM_LIT.match(c):
            for nm in re.findall(r'(?:^|;)\s*(?:enum\s+)?([A-Za-z_]\w*)\s*(?=;)', c):   # several literals per line
                cur.members.setdefault(nm, NS(nm, cur))
        im = IMPORT.match(c)
        if im: cur.imports.append((im.group(1), im.group(2), i + 1))
        for ch in re.finditer(CHAIN, c):
            if not IMPORT.match(c): refs.append((ch.group(0), cur, i + 1))
        first = True
        for ch in c:
            if ch == '{':
                if new is not None and first:
                    if re.search(r'\benum\s+def\b', c): new.kind = 'enum'
                    stack.append(new)
                else: stack.append(NS('<anon>', stack[-1]))
                first = False
            elif ch == '}':
                if len(stack) == 1: refs.append(('<unbalanced }>', root, i + 1)); continue
                stack.pop()
        # inline single-line enum bodies: enum def X { a; b; }
        em = re.match(r'^\s*enum\s+def\s+(\w+)\s*\{(.*)\}\s*$', c)
        if em and new is not None:
            for lit in re.findall(r'(\w+)\s*;', em.group(2)): new.members.setdefault(lit, NS(lit, new))
    return root, refs


def segs(path):
    return [s.strip("'") for s in re.findall(NAME, path)]


def member(ns, name, seen=None):
    """Owned or imported member of ns."""
    if name in ns.members: return ns.members[name]
    seen = seen or set()
    if id(ns) in seen: return None
    seen.add(id(ns))
    for path, wild, _ in ns.imports:
        tgt = resolve(path, ns, seen)
        if tgt is None: continue
        if name in tgt.members: return tgt.members[name]
        if wild == '**':
            stack = list(tgt.members.values())
            while stack:
                x = stack.pop()
                if name in x.members: return x.members[name]
                stack.extend(x.members.values())
        r = member_public(tgt, name, seen)
        if r is not None: return r
    return None


def member_public(ns, name, seen):
    # members re-exported by public imports of ns
    for path, wild, _ in ns.imports:
        pass
    return None


def resolve(path, scope, seen=None):
    s = segs(path)
    ns, cur = None, scope
    while cur is not None:
        ns = member(cur, s[0], set(seen or ()))
        if ns is not None: break
        cur = cur.parent
    if ns is None: return None
    for x in s[1:]:
        nxt = member(ns, x, set(seen or ()))
        if nxt is None: return None
        ns = nxt
    return ns


def main():
    lines = Path(sys.argv[1]).read_text(encoding='utf-8').split('\n')
    code = strip(lines)
    if not any(re.search(r'\bpackage\b', c) for c in code):
        print(f'{sys.argv[1]}: no package (empty or not a model)'); sys.exit(1)
    root, refs = build(code)
    declared = set()
    def walk(n):
        declared.add(n.name)
        for m in n.members.values(): walk(m)
    walk(root)
    typed = []      # 'typed <usage path> => <def path>' lines of the allow file: a usage typed by a definition (the script does not follow typing)
    if '--allow' in sys.argv:
        f0 = Path(sys.argv[sys.argv.index('--allow') + 1])
        for l in f0.read_text(encoding='utf-8').splitlines():
            l = l.split('#')[0].strip()
            if l.startswith('typed ') and '=>' in l:
                u, d = [x.strip() for x in l[6:].split('=>')]
                typed.append((u, d))
    def via_typing(path):
        for u, d in typed:
            if path == u or path.startswith(u + '::'):
                return d + path[len(u):]
        return None
    bad = []
    for path, scope, ln in refs:
        if path == '<unbalanced }>': bad.append(f"{ln}: unbalanced '}}'"); continue
        s = segs(path)
        if s[0] not in declared: continue          # library namespace (ISQ, SI, StandardViewDefinitions, ...)
        if resolve(path.rstrip(':*'), scope) is None:
            alt = via_typing(path.rstrip(':*'))
            if alt is not None and resolve(alt, scope) is not None: continue
            bad.append(f'{ln}: {path}')
    for c_ns in [root]:
        pass
    # imports
    def imports(n):
        for path, wild, ln in n.imports:
            if segs(path)[0] in declared and resolve(path, n) is None: bad.append(f'{ln}: import {path}::{wild}')
        for m in n.members.values(): imports(m)
    imports(root)
    allow = None
    if '--allow' in sys.argv:
        f = Path(sys.argv[sys.argv.index('--allow') + 1])
        allow = {l.split('#')[0].strip() for l in f.read_text(encoding='utf-8').splitlines()
                 if not l.strip().startswith('typed ')} - {''}
    paths = {b.split(': ', 1)[1] for b in bad}
    for b in sorted(bad, key=lambda x: int(x.split(':')[0])):
        tag = 'ALLOWED   ' if allow is not None and b.split(': ', 1)[1] in allow else 'UNRESOLVED'
        print(tag, b)
    print(f'{len(refs)} qualified references checked; {len(bad)} unresolved')
    if allow is None: sys.exit(1 if bad else 0)
    new, stale = paths - allow, allow - paths
    for p in sorted(stale): print('STALE ALLOW-LIST ENTRY', p)
    print(f'allow-list: {len(allow)} entries; {len(new)} new unresolved; {len(stale)} stale')
    sys.exit(1 if new else 2 if stale else 0)


if __name__ == '__main__':
    main()
