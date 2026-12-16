"""Normalise SysML v2 text so a SysON export can be diffed against the model.

Usage:
  python -I normalise_syson_export.py <file-or-dir> [more ...] [--wrap PACKAGE] -o <out.sysml>

Run it on BOTH sides (the model and the export), then diff the two outputs with
diff_sysml_extension.py. It removes what a SysON Download loses or rewrites, so only
real edits remain:
  * `//` comments (SysON drops them);
  * every `dependency ... ;` statement (SysON drops them: refinesUseCase, constrains, implements);
  * metadata annotations `@X { ... }`, `@X;`, `#X` (SysON drops the values);
  * layout: block comments are joined onto one line with leading `*` removed, a `doc` or
    `comment X` line is joined with its comment, lines are stripped, blank lines dropped,
    a leading `public` (the default visibility) is removed.
Not normalised: import paths SysON may re-qualify, and element order; read those in the diff.
A directory input reads every *.sysml in it, sorted by name (multi-file exports). `--wrap`
wraps the result in `package PACKAGE { ... }`, so a multi-file export of the layer packages
gets the same qualified names as the single-file model (e.g. --wrap CabinFan).
"""
from __future__ import annotations
import argparse, re
from pathlib import Path


def segments(text: str):
    """Split text into ('code'|'string'|'block'|'line', chunk) segments."""
    out, i, start, n = [], 0, 0, len(text)
    while i < n:
        if text.startswith('/*', i):
            j = text.find('*/', i + 2); j = n if j < 0 else j + 2
            kind = 'block'
        elif text.startswith('//', i):
            j = text.find('\n', i); j = n if j < 0 else j
            kind = 'line'
        elif text[i] == '"':
            j = text.find('"', i + 1); j = n if j < 0 else j + 1
            kind = 'string'
        elif text[i] == "'":                    # unrestricted names may contain // or /*
            j = text.find("'", i + 1); j = n if j < 0 else j + 1
            kind = 'string'
        else:
            i += 1; continue
        if start < i: out.append(('code', text[start:i]))
        out.append((kind, text[i:j])); i = start = j
    if start < n: out.append(('code', text[start:]))
    return out


def tidy_block(chunk: str) -> str:
    body = chunk[2:-2] if chunk.endswith('*/') else chunk[2:]
    words = [re.sub(r'^(\s*\*)+', '', ln).strip() for ln in body.splitlines()]
    return '/* ' + ' '.join(w for w in words if w) + ' */'


def normalise(text: str) -> str:
    keep, code = [], []
    for kind, chunk in segments(text):
        if kind == 'line': continue
        if kind == 'code': code.append(chunk); continue
        keep.append(tidy_block(chunk) if kind == 'block' else chunk)
        code.append(f'\x00{len(keep) - 1}\x00')    # placeholder, has no ; { } or newline
    s = ''.join(code)
    s = re.sub(r'\bdependency\b[^;{}]*;', '', s)
    s = re.sub(r'@\s*[\w:]+\s*\{[^{}]*\}', '', s)
    s = re.sub(r'@\s*[\w:]+\s*;', '', s)
    s = re.sub(r'#\s*[A-Za-z_][\w:]*', '', s)
    s = re.sub(r'\x00(\d+)\x00', lambda m: keep[int(m.group(1))], s)
    lines = [re.sub(r'[ \t]+', ' ', ln).strip() for ln in s.splitlines()]
    lines = [re.sub(r'^public\s+', '', ln) for ln in lines if ln and ln != ';']   # public is the default
    out = []
    for ln in lines:      # `doc` / `comment X` alone on a line, text on the next: join (SysON writes one line)
        if out and ln.startswith('/*') and re.fullmatch(r'(doc|comment)(\s+\S+)?', out[-1]):
            out[-1] += ' ' + ln
        else:
            out.append(ln)
    return '\n'.join(out) + '\n'


def main():
    ap = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    ap.add_argument('inputs', nargs='+')
    ap.add_argument('--wrap', help='wrap the result in this outer package')
    ap.add_argument('-o', '--out', required=True)
    a = ap.parse_args()
    files = []
    for p in map(Path, a.inputs):
        files += sorted(p.glob('*.sysml')) if p.is_dir() else [p]
    text = '\n'.join(f.read_text(encoding='utf-8') for f in files)
    if a.wrap: text = f'package {a.wrap} {{\n{text}\n}}\n'
    Path(a.out).write_text(normalise(text), encoding='utf-8')
    print(f'{len(files)} file(s) -> {a.out}')


if __name__ == '__main__':
    main()
