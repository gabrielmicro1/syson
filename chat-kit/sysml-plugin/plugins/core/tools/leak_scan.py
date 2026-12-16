"""Find private content before a repo is shared.

Usage: python -I leak_scan.py [root] [--deny <file>] [--source <folder>]
--deny    one regular expression per line (case-insensitive, # comments). Keep this file OUTSIDE the shared repo.
--source  a private project: any run of 8 words from its models/, tasks/ or playbook/ text is reported.
Exit code 1 on any hit, 2 when there was nothing to check (missing folder, no patterns and no source text).
"""
import argparse, re, sys
from pathlib import Path

N = 8
TEXT = {'.md', '.txt', '.sysml', '.kerml', '.dot', '.json', '.py', '.js', '.yaml', '.yml', '.csv', '.html', '.svg', ''}
SKIP_DIRS = {'.git', '__pycache__', '.superpowers'}

def files(root):
    for p in sorted(Path(root).rglob('*')):
        if p.is_file() and p.suffix.lower() in TEXT and not SKIP_DIRS & set(p.relative_to(root).parts):
            yield p

def words(text):
    """(word, line number) pairs"""
    return [(w.lower(), n) for n, line in enumerate(text.split('\n'), 1) for w in re.findall(r"[A-Za-z0-9_']+", line)]

def read_deny(path):
    return [l.strip() for l in Path(path).read_text(encoding='utf-8-sig').splitlines() if l.strip() and not l.startswith('#')]

def source_shingles(source):
    out = set()
    for top in ('models', 'tasks', 'playbook'):
        base = Path(source) / top
        if not base.is_dir(): continue
        for p in files(base):
            if 'checklist' in p.relative_to(source).as_posix().lower(): continue   # checklists are shared on purpose
            w = [x for x, _ in words(p.read_text(encoding='utf-8', errors='replace'))]
            out.update(tuple(w[i:i + N]) for i in range(len(w) - N + 1))
    return out

def scan(root, deny, source=None):
    patterns = [re.compile(d, re.I) for d in deny]
    shingles = source_shingles(source) if source else set()
    hits = []
    for p in files(root):
        rel = p.relative_to(root).as_posix()
        text = p.read_text(encoding='utf-8', errors='replace')
        for n, line in enumerate(text.split('\n'), 1):
            for rx in patterns:
                if rx.search(line) or (n == 1 and rx.search(rel)): hits.append(f'{rel}:{n}: matches {rx.pattern}')
        if shingles and not p.name.startswith('.git'):
            w, last = words(text), -1
            for i in range(len(w) - N + 1):
                if i > last and tuple(x for x, _ in w[i:i + N]) in shingles:
                    hits.append(f'{rel}:{w[i][1]}: copies source text "{" ".join(x for x, _ in w[i:i + N])}"')
                    last = i + N - 1
    return hits

def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument('root', nargs='?', default='.'); ap.add_argument('--deny'); ap.add_argument('--source')
    a = ap.parse_args()
    root, source = Path(a.root), Path(a.source) if a.source else None
    deny = read_deny(a.deny) if a.deny else []
    if not any(True for _ in files(root)) or not (deny or (source and source_shingles(source))):
        print('leak scan: NOT RUN, nothing to check (folder missing or empty, or no deny patterns and no source text)')
        return 2
    hits = scan(root, deny, source)
    print('\n'.join(hits) if hits else 'leak scan: clean')
    return 1 if hits else 0

if __name__ == '__main__':
    sys.exit(main())
