"""Tiny helper for surgical, asserted text edits on the model files."""
import sys

_cache = {}


def load(path):
    if path not in _cache:
        _cache[path] = open(path, encoding='utf-8').read()
    return _cache[path]


def rep(path, old, new, count=1):
    s = load(path)
    n = s.count(old)
    if n != count:
        sys.exit(f'EDIT FAILED in {path}: expected {count} match(es), found {n}:\n{old[:300]}')
    _cache[path] = s.replace(old, new)


def save():
    for p, s in _cache.items():
        open(p, 'w', encoding='utf-8', newline='\n').write(s)
    print('saved', ', '.join(_cache))
