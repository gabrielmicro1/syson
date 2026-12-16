"""Mechanical checks for a SysmlGym rubric JSON (the parts of Task QC a script can decide).

Usage (from the repo root):
    python -I check_rubric.py <rubric.json> <prompt.txt> [input files ...]
Default input files: every *.md and *.dot in tasks/<t>/inputs/.

Checks: the 9 keys, severity/weight bands, penalties >= 3, rank order (severity, then signed weight descending),
every item's `context` starting `Category: <one of the three categories>.`, a reward in each category,
and every `source` quote ('Label: "text"', several quotes allowed) is an exact substring of the labelled file
(Prompt -> the prompt file; any other label -> the input file whose name contains that label, e.g. ConOps).
Exit code 1 if any check fails.
"""
import json, re, sys
from pathlib import Path

KEYS = ['rank', 'severity', 'weight', 'criterion', 'passes_when', 'does_not_pass_when', 'source', 'justification', 'context']
BANDS = {'critical': (6, 10), 'major': (3, 5), 'minor': (1, 2)}
ORDER = {'critical': 0, 'major': 1, 'minor': 2}
CATEGORIES = ['modelling correctness', 'engineering depth', 'engineering correctness']

def read(p): return Path(p).read_text(encoding='utf-8').replace('\r\n', '\n')

if len(sys.argv) < 3:
    sys.exit(__doc__)
rubric_path, prompt_path, *inputs = sys.argv[1:]
if not inputs:
    inputs = sorted(str(p) for g in ('*.md', '*.dot') for p in (Path(prompt_path).parent.parent / 'inputs').glob(g))
items = json.loads(read(rubric_path))
texts = {'prompt': read(prompt_path)}
for f in inputs: texts[Path(f).name.lower()] = read(f)

def target(label):
    l = label.strip().lower()
    if l.startswith('prompt'): return 'prompt'
    if l.startswith('e/e'): return next((k for k in texts if k.endswith('.dot') or '_ee' in k), None)
    return next((k for k in texts if k != 'prompt' and l.split()[0] in k), None)

errors = []
for i, it in enumerate(items, 1):
    tag = f"#{it.get('rank', i)} {str(it.get('criterion', ''))[:50]}"
    missing = [k for k in KEYS if k not in it]
    if missing: errors.append(f'{tag}: missing keys {missing}')
    cat = re.match(r'\s*Category:\s*([^.\n]+)', str(it.get('context', '')), re.I)
    cat = cat and cat.group(1).strip().lower()
    if cat not in CATEGORIES: errors.append(f'{tag}: context does not start with "Category: <{" | ".join(CATEGORIES)}>."')
    it['_cat'] = cat
    sev, w = it.get('severity'), it.get('weight', 0)
    if sev not in BANDS: errors.append(f'{tag}: unknown severity {sev!r}')
    elif not BANDS[sev][0] <= abs(w) <= BANDS[sev][1]: errors.append(f'{tag}: weight {w} outside {sev} band {BANDS[sev]}')
    quotes, label = [], None          # a quote without its own label belongs to the label before it
    for m in re.finditer(r'(?:([A-Za-z][\w ./-]*?):\s*)?"([^"]+)"', it.get('source', '')):
        label = m.group(1) or label
        if label: quotes.append((label, m.group(2)))
    if not quotes: errors.append(f'{tag}: source has no Label: "quote"')
    for label, q in quotes:
        k = target(label)
        if k is None: errors.append(f'{tag}: no file for source label {label!r}')
        elif q.replace('\r\n', '\n') not in texts[k]: errors.append(f'{tag}: {label} quote not found verbatim: "{q[:70]}"')

penalties = sum(1 for it in items if it.get('weight', 0) < 0)
for c in CATEGORIES:
    if not any(it['_cat'] == c and it.get('weight', 0) > 0 for it in items): errors.append(f'no reward in category "{c}"')
if penalties < 3: errors.append(f'only {penalties} penalties (platform minimum 3)')
keyed = [(ORDER.get(it.get('severity'), 9), -it.get('weight', 0)) for it in items]
if keyed != sorted(keyed): errors.append('items are not ordered by severity, then signed weight descending')
ranks = [it.get('rank') for it in items]
if ranks != list(range(1, len(items) + 1)): errors.append('rank is not 1..N in list order')

print(f'{len(items)} items, {penalties} penalties; files: prompt + {", ".join(k for k in texts if k != "prompt") or "none"}')
for e in errors: print('FAIL', e)
print('OK' if not errors else f'{len(errors)} problem(s)')
sys.exit(1 if errors else 0)
