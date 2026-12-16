"""Consistency checks for a SysML v2 model that follows the team rules (3 layers, inline traceability). Not a parser.
Usage:  python -I check_model.py [model.sysml ...] [--model <name>]
        With no file, the model comes from project.yaml (found from the current folder upwards).
Exit code 1 if a hard check fails. Coverage gaps are warnings. Also checked: FR touch points (satisfy by the system
usage, frNN_realises, expose in the use case view; skipped with a warning when system_usage is not set), PIR exposed with
its part, retired IDs (retired_ids.json next to the model), duplicate short IDs, one "shall" per SR/PIR doc, unique
requirement names, qualified targets resolve, an SR is satisfied only by the system usage and realised by an
srNNNN_implements link or a block requirement (BR-), no requirement is allocated; prints the next free ID per kind.
Derivation is a `#derivation connection` of the RequirementDerivation library (one `end #original`, one or more
`end #derive`); the legacy forms are errors: `dependency derivedFrom`, `import ISQ::*`, a feature typed by an ISQ quantity
value definition (`: ISQ::DurationValue`, write `:> ISQ::duration`), and system properties held in metadata
(`@SafetyIntegrity`, `@SignalEncoding`, `@HardwareComponent`, `@SoftwareComponent`)."""
import re, sys, os
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import project
ARGS = sys.argv[1:]
MODEL = None
if '--model' in ARGS:
    k = ARGS.index('--model'); MODEL = ARGS[k + 1]; del ARGS[k:k + 2]
SYSTEM_USAGE = ''
try:
    PROJ = project.load(os.path.dirname(os.path.abspath(ARGS[0])) if ARGS else '.', MODEL)
    SYSTEM_USAGE = PROJ.system_usage
    FILES = ARGS or [str(PROJ.model_file)]
except project.ProjectError as e:
    if not ARGS: sys.exit(str(e))
    FILES = ARGS
txt = {os.path.basename(f): open(f, encoding='utf-8').read() for f in FILES}
allt = '\n'.join(txt.values())
def strip(t):
    t = re.sub(r'/\*.*?\*/', '', t, flags=re.S); t = re.sub(r'//[^\n]*', '', t); return re.sub(r'"[^"]*"', '', t)
errors, warns = [], []
NAME = r"(?:'[^']+'|\w+)"
QN = r"(?:%s::)*%s" % (NAME, NAME)                 # plain, quoted or qualified name
def last(x): return x.strip().split('::')[-1].strip("'")
for f, t in txt.items():
    s = strip(t)
    if not re.search(r'\bpackage\b', s): errors.append(f'{f}: no package (empty or not a model)')
    if s.count('{') != s.count('}') or s.count('(') != s.count(')'): errors.append(f'{f}: unbalanced braces/parens')
reqs = re.findall(r"requirement <'([^']+)'>\s+('[^']+'|\w+)", allt)   # names may be quoted (FR-)
ids = [i for i, _ in reqs]; name_of = {n.strip("'"): i for i, n in reqs}
for d in {i for i in ids if ids.count(i) > 1}: errors.append(f'duplicate requirement id {d}')
def derivations(text):
    """yield (originals, deriveds, line) for every `#derivation connection` (RequirementDerivation library)"""
    for m in re.finditer(r'#(?:RequirementDerivation::)?derivation\s+connection\b[^{;]*\{', text):
        j, depth = m.end(), 1
        while j < len(text) and depth:
            depth += {'{': 1, '}': -1}.get(text[j], 0); j += 1
        body = text[m.end():j - 1]
        ends = re.findall(r'end\s+#(?:RequirementDerivation::)?(original|derive)\s*(?:::>|references)\s*(%s)\s*;' % QN, body)
        yield ([last(t) for k, t in ends if k == 'original'], [last(t) for k, t in ends if k == 'derive'],
               text[:m.start()].count('\n') + 1)
derived_from = {}   # derived name -> [originals]
for orig, der, ln in derivations(allt):
    if len(orig) != 1: errors.append(f'derivation connection at line {ln}: {len(orig)} "end #original" (exactly one)')
    if not der: errors.append(f'derivation connection at line {ln}: no "end #derive"')
    for d in der: derived_from.setdefault(d, []).extend(orig)
if derived_from and not re.search(r'import\s+RequirementDerivation::', allt): errors.append('#derivation used without "private import RequirementDerivation::*;"')
# legacy forms, replaced by library usage (book: ch. 45, §24.1, §36.1)
for f, t in txt.items():
    for n, l in enumerate(strip(t).split('\n'), 1):
        if re.search(r'\bdependency\s+derivedFrom\b', l): errors.append(f'{f}:{n}: "dependency derivedFrom" (use a #derivation connection)')
        if re.search(r'\bimport\s+ISQ::\*', l): errors.append(f'{f}:{n}: "import ISQ::*" (qualify: ISQ::<quantity>)')
        mv = re.search(r'\b(?:attribute|in|out|inout|return)\b[^;{]*?:\s*(ISQ\w*::[A-Z]\w*Value)\b', l) or \
             re.search(r'\bimport\s+(ISQ\w*::[A-Z]\w*Value)\b', l)
        if mv: errors.append(f'{f}:{n}: feature typed by {mv.group(1)} (subset the quantity: ":> ISQ::<quantity>")')
        mm = re.search(r'@(SafetyIntegrity|SignalEncoding|HardwareComponent|SoftwareComponent)\b', l)
        if mm: errors.append(f'{f}:{n}: @{mm.group(1)} is metadata about the system (use a typed attribute or a specialised definition)')
upstream_used = {u for v in derived_from.values() for u in v}
other_up = {last(m.group(1)) for m in re.finditer(r'dependency (?:refinesUseCase|constrains) from (%s) to' % QN, allt)}
satisfied = {last(m.group(1)) for m in re.finditer(r'^\s*satisfy (%s)(?: by [^;]+)?;' % QN, allt, re.M)}   # in a Satisfaction package ('by') or in the owning part
objective_names = set(re.findall(r'objective (\w+) \{', allt))   # a derivation original may be an objective
for src in upstream_used | satisfied | set(derived_from):
    if src not in name_of and src not in objective_names: errors.append(f'dependency/satisfy references unknown requirement: {src}')
for i, n in reqs:
    n = n.strip("'"); k = i.split('-')[0]
    if k == 'SR' and n not in derived_from and n not in other_up: warns.append(f'{i} {n}: no upstream link (derivation/refinesUseCase/constrains)')
    if k in ('SR', 'PIR') and n not in satisfied: warns.append(f'{i} {n}: no satisfy')
    if k == 'PIR' and n not in derived_from: warns.append(f'{i} {n}: no derivation')
    # a group counts as used when it or one of its sub-requirements (<id>.k) is derived from
    used_ids = {name_of[u] for u in upstream_used if u in name_of}
    child_used = any(x.startswith(i + '.') for x in used_ids)
    if k in ('REG', 'STD', 'SG') and not re.search(r'\.\d+$', i) and n not in upstream_used and not child_used: warns.append(f'{i} {n}: nothing derives from it')
# Open points live in `comment OpenPoint`, never inside a doc (all layers)
for f, t in txt.items():
    for m in re.finditer(r'doc\s*/\*(.*?)\*/', t, re.S):
        if 'OPEN POINT' in m.group(1):
            errors.append(f'{f}:{t[:m.start()].count(chr(10)) + 1}: "OPEN POINT" inside a doc (use comment OpenPoint)')
# SysON syntax pitfalls (each one makes the importer silently drop the rest of the file)
for f, text in txt.items():
    in_if = None
    for n, l in enumerate(text.split('\n'), 1):
        mi = re.match(r'^(\s*)(?:abstract\s+)?interface def\b', l)
        if mi and l.rstrip().endswith('{'): in_if = mi.group(1)
        elif in_if is not None and l == in_if + '}': in_if = None
        elif in_if is not None and re.match(r'^\s*:>>\s+\w+\s*=', l):
            errors.append(f'{f}:{n}: bare ":>>" inside interface def (write "attribute :>> name = ...")')
        mk = re.match(r'^\s*(?:in |out |inout )?(?:attribute|item|part|port) (state|action|part|port|item|flow|view|transition|accept|entry|exit|then|first|in|out|end|ref|bind|connect|allocate|satisfy|verify|requirement|constraint|calc|case|analysis|occurrence|event|message|perform|exhibit|include|assert|assume|require|subject|objective|actor|stakeholder|filter|expose|render|variant|variation|enum|metadata|interface|connection|allocation|individual|snapshot|timeslice|do|if|else|loop|while|until|send|via|to|from|for|import|alias|package|library|standard|private|public|protected|abstract|readonly|derived|nonunique|ordered|redefines|subsets|specializes|conjugates|references|chains|inverse|of|defined|by|typed|featured|default|true|false|null|not|and|or|xor|implies|all|istype|hastype|as|meta|new|this|that|doc|comment|about|locale|rep|language|succession|dependency|binding|return|parallel|decide|merge|fork|join|frame|concern|viewpoint|verification|use|terminate)\s*:', l)
        if mk: errors.append(f'{f}:{n}: feature named with the reserved word "{mk.group(1)}" (SysON syntax error)')
        m = re.match(r"^\s*dependency \w+ from %s to ([^;]+);" % QN, l)
        if m and '.' in m.group(1):
            errors.append(f'{f}:{n}: dependency target uses "." (use "::")')
# Concept-layer regulatory requirements: atomic sub-requirements, EARS statement in doc, provenance in comments
c01 = allt
def req_blocks(text):
    """yield (id, indent, body) for every requirement block, nested ones included"""
    for m in re.finditer(r"^( *)requirement <'((?:REG|STD)-[^']+)'>\s+\w+\s*:[^{]*\{[ \t]*$", text, re.M):
        ind = m.group(1)
        end = re.compile(r'^%s\}' % ind, re.M).search(text, m.end())
        yield m.group(2), ind, text[m.end():end.start()]
CHILD = re.compile(r'\.\d+$')
for rid, ind, body_ in req_blocks(c01):
    d = re.search(r'doc\s*/\*(.*?)\*/', body_, re.S)
    if not d: errors.append(f'{rid}: no doc'); continue
    text_ = d.group(1)
    if re.search(r'Source:|OPEN POINT:', text_): errors.append(f'{rid}: Source/OPEN POINT must be comments, not in doc')
    has_kids = re.search(r"^ *requirement <'" + re.escape(rid) + r"\.\d+'>", body_, re.M) is not None
    if CHILD.search(rid):
        if len(re.findall(r'\bshall\b', text_)) != 1: errors.append(f'{rid}: sub-requirement must contain exactly one "shall"')
    elif has_kids:
        if 'shall' in text_: errors.append(f'{rid}: group parent must not contain "shall" (its sub-requirements do)')
    else:
        if len(re.findall(r'\bshall\b', text_)) != 1: errors.append(f'{rid}: atomic requirement must contain exactly one "shall"')
    if not CHILD.search(rid):
        for c in ('Source', 'Allocation'):
            if not re.search(r'comment %s /\*' % c, body_): errors.append(f'{rid}: missing "comment {c}"')
# Concept-layer use cases and functional requirements (FR-nnnn)
ucs = re.findall(r"use case def <'(UC-\d+)'>\s+(\w+)", c01)
objs = {m.group(1) for m in re.finditer(r'objective (\w+) \{', c01)}
frs = list(re.finditer(r"^(?P<ind>[ \t]*)requirement <'(?P<id>FR-\d+)'> '(?P<nm>[^']+)' : FunctionalRequirement \{(?P<body>.*?)\n(?P=ind)\}", c01, re.S | re.M))
class _FR:  # keep the group numbering used below: 1 = id, 2 = name, 3 = body (tabs or spaces)
    def __init__(self, m): self.m = m
    def group(self, i): return self.m.group(('id', 'nm', 'body')[i - 1])
frs = [_FR(m) for m in frs]
fr_ids = [m.group(1) for m in frs]
if len(fr_ids) != len(set(fr_ids)): errors.append('duplicate FR id')
for m in frs:
    fid, body_ = m.group(1), m.group(3)
    d = re.search(r'doc\s*/\*(.*?)\*/', body_, re.S)
    if not d or len(re.findall(r'\bshall\b', d.group(1))) != 1: errors.append(f'{fid}: functional requirement must contain exactly one "shall"')
    targets = derived_from.get(m.group(2), [])
    if not targets: errors.append(f'{fid}: no derivation'); continue
    if not any(x in objs for x in targets): errors.append(f'{fid}: not derived from a use-case objective')
def uc_block_of(uid, un):
    return c01.split(f"use case def <'{uid}'> {un}", 1)[1].split('use case def <', 1)[0]
for uid, un in ucs:
    seg = c01.split(f"use case def <'{uid}'> {un}", 1)[1].split('use case def <', 1)[0]
    if 'include use case' in seg and 'perform action' not in seg: continue   # umbrella use case: groups the scenarios
    if not re.search(r"expose (?:[\w']+::)*%s;" % un, c01): errors.append(f'{uid}: no view exposing the use case')
    if not re.search(r"use case def <'%s'> %s \{.*?perform action \w+" % (uid, un), c01, re.S): errors.append(f'{uid}: no performed action flow')
    # each use case must be the target of at least one FR
    uc_objs = set(re.findall(r'objective (\w+) \{', uc_block_of(uid, un)))
    if not any(set(derived_from.get(m.group(2), [])) & uc_objs for m in frs): errors.append(f'{uid}: no functional requirement derived from its objective')
# ---- structural rules ----
import json
code_all = strip(allt)
def block_at(text, pos):
    """Body text of the {...} block whose header starts at pos (comments/strings skipped for brace counting)."""
    i = text.find('{', pos); semi = text.find(';', pos)
    if i < 0 or (0 <= semi < i): return ''
    depth, j, n = 0, i, len(text)
    while j < n:
        if text.startswith('/*', j): j = text.find('*/', j) + 2; continue
        if text.startswith('//', j): j = text.find('\n', j); continue
        c = text[j]
        if c == '"': j = text.find('"', j + 1) + 1; continue
        if c == '{': depth += 1
        elif c == '}':
            depth -= 1
            if depth == 0: return text[i + 1:j]
        j += 1
    return text[i + 1:]
def line_no(pos): return allt[:pos].count('\n') + 1
# (3) retired IDs: never reused, retired name never used outside comments
rpath = os.path.join(os.path.dirname(os.path.abspath(FILES[0])), 'retired_ids.json')
retired = json.load(open(rpath, encoding='utf-8')) if os.path.exists(rpath) else {}
for rid, info in retired.items():
    if re.search(r"<'%s'>" % re.escape(rid), allt): errors.append(f'retired ID {rid} reused (retired {info.get("date")}, see retired_ids.json)')
    nm = info.get('name')
    if nm and re.search(r"(?<![\w'])'?%s'?(?![\w'])" % re.escape(nm), code_all): errors.append(f"retired name '{nm}' ({rid}) still used in code")
# (4) duplicate short IDs of every kind; highest number and next free per kind (retired IDs count)
all_ids = re.findall(r"<'([A-Z]+(?:-[A-Z]+)?-\d+(?:\.\d+)?)'>", allt)
for d in sorted({i for i in all_ids if all_ids.count(i) > 1}): errors.append(f'duplicate short ID {d}')
id_max = {}
for i in list(all_ids) + list(retired):
    m = re.match(r'([A-Z]+(?:-[A-Z]+)?)-(\d+)', i)
    if m: id_max[m.group(1)] = max(id_max.get(m.group(1), 0), int(m.group(2)))
# (5) SR / PIR: a doc with exactly one "shall"; unique requirement names
for m in re.finditer(r"requirement <'((?:SR|PIR)-\d+)'>\s+('[^']+'|\w+)", allt):
    body_ = block_at(allt, m.end())
    d = re.search(r'doc\s*/\*(.*?)\*/', body_, re.S)
    if not d: errors.append(f'{m.group(1)} {m.group(2)}: no doc (line {line_no(m.start())})')
    elif len(re.findall(r'\bshall\b', d.group(1))) != 1: errors.append(f'{m.group(1)} {m.group(2)}: doc must contain exactly one "shall" (line {line_no(m.start())})')
seen_names = {}
for i, n in reqs: seen_names.setdefault(n, []).append(i)
for n, l in seen_names.items():
    if len(l) > 1: errors.append(f'requirement name {n} used by {", ".join(l)}')
# dotted dependency targets on statements that span several lines (the per-line rule above misses them)
for m in re.finditer(r'dependency\s+\w+\s+from\s+%s\s+to(\s+[^;]+);' % QN, code_all):
    if '\n' in m.group(1).rstrip() and '.' in m.group(1): errors.append(f'dependency target uses "." (use "::"): {" ".join(m.group(1).split())[:80]}')
# (6) qualified satisfy targets and refinesUseCase targets resolve
req_names = {n.strip("'") for _, n in reqs}
for m in re.finditer(r'^\s*satisfy ((?:[\w\']+::)+)(\'[^\']+\'|\w+)(?: by [^;]+)?;', code_all, re.M):
    if m.group(2).strip("'") not in req_names: errors.append(f'satisfy references unknown requirement: {m.group(1)}{m.group(2)}')
uc_names = set(re.findall(r"use case def <'UC-\d+'>\s+(\w+)", allt))
for m in re.finditer(r'dependency refinesUseCase from \S+ to ([^;]+);', code_all):
    for t in m.group(1).split(','):
        if t.strip().split('::')[-1] not in uc_names: errors.append(f'refinesUseCase target is not a use case: {t.strip()}')
if not SYSTEM_USAGE: warns.append('system_usage not set in project.yaml: FR touch points not checked')
# (1) FR touch points: satisfy ... by the system usage; frNN_realises with the FR's number; expose in each realised use case's view
uc_block = {}
all_views = [block_at(allt, m.start()) for m in re.finditer(r"\bview\s+(?!def\b)(?:'[^']+'|\w+)[^;{]*\{", allt)]
for m in re.finditer(r"use case def <'(UC-\d+)'>\s+(\w+)", allt): uc_block[m.group(2)] = block_at(allt, m.end())
for m in re.finditer(r"requirement <'FR-(\d+)'>\s+'([^']+)'", allt):
    num, nm = m.group(1), m.group(2)
    q = re.escape(nm)
    if not SYSTEM_USAGE: continue
    if not re.search(r"^\s*satisfy (?:[\w']+::)*'%s' by %s;" % (q, re.escape(SYSTEM_USAGE)), code_all, re.M): errors.append(f"FR-{num} '{nm}': no 'satisfy ... by {SYSTEM_USAGE}'")
    real = [(r.group(1), r.group(2).strip())
            for r in re.finditer(r"dependency fr(\d+)_realises\w* from (?:[\w']+::)*'%s' to ([^;]+);" % q, code_all)]
    if not real: errors.append(f"FR-{num} '{nm}': no frNN_realises dependency"); continue
    for n_, tgt in real:
        if int(n_) != int(num): errors.append(f"FR-{num} '{nm}': realises dependency named fr{n_} (number mismatch)")
        uc = tgt.split('::')[-1]
        if uc not in uc_block: errors.append(f"FR-{num} '{nm}': realises unknown use case {tgt}"); continue
        shows = re.compile(r"expose (?:[\w']+::)*'%s';" % q)
        if not shows.search(uc_block[uc]) and not any(shows.search(v) and re.search(r"expose (?:[\w']+::)*%s;" % uc, v) for v in all_views): errors.append(f"FR-{num} '{nm}': not exposed in the view of {uc}")
# (1b) SR satisfaction and realisation (book §32.4: the satisfier becomes the subject, so it conforms to it)
sr_blocks = {m.group(2).strip("'"): (m.group(1), block_at(allt, m.end()))
             for m in re.finditer(r"requirement <'(SR-\d+)'>\s+('[^']+'|\w+)", allt)}
vehicle_level = {n for n, (_, b) in sr_blocks.items() if re.search(r'comment Allocation /\*[^*]*Level:\s*(?:Vehicle|Process)', b)}
for n, (i, _) in sr_blocks.items():
    q = r"(?:[\w']+::)*'?%s'?" % re.escape(n)
    for m in re.finditer(r'^\s*satisfy %s(?: by ([^;]+))?;' % q, code_all, re.M):
        by = (m.group(1) or '').strip()
        if n in vehicle_level: continue
        if not SYSTEM_USAGE: continue
        if by != SYSTEM_USAGE:
            errors.append(f'{i} {n}: satisfied by {by or "its owning element"} (an SR is satisfied by the system usage {SYSTEM_USAGE}; a block takes an SR by realising it or through a block requirement)')
    br_orig = any(n in derived_from.get(b_, []) for b_ in name_of if name_of[b_].startswith('BR-'))
    impl = re.findall(r'dependency sr(\d+)_implements\w* from [^;]+? to %s;' % q, code_all)
    for k_ in impl:
        if int(k_) != int(i.split('-')[1]): errors.append(f'{i} {n}: implements dependency named sr{k_} (number mismatch)')
    if not impl and not br_orig and n not in vehicle_level:
        warns.append(f'{i} {n}: no srNNNN_implements link and no block requirement (no logical block owns it)')
for m in re.finditer(r'^\s*(?:private\s+)?allocat(?:e|ion\b[^;]*?\ballocate)\s+([^;]+?)\s+to\b', code_all, re.M):
    if last(m.group(1)) in name_of: errors.append(f'requirement {last(m.group(1))} is allocated (a requirement is satisfied, derived or realised, never allocated)')
for i, n in reqs:
    if i.startswith('BR-') and not derived_from.get(n.strip("'")): errors.append(f'{i} {n}: block requirement not derived from an SR')
# (2) PIR touch point: one view exposes the PIR and a part usage that satisfies it
views = [(m.group(1), block_at(allt, m.start())) for m in re.finditer(r"\bview '([^']+)'[^;{]*\{", allt)]
view_exp = [(v, {e.split('::')[-1].strip("'") for e in re.findall(r'expose ([^;]+);', strip(b))}) for v, b in views]
lines_all = allt.split('\n')
OWNER = re.compile(r"^(\s*)(?:(?:private|public)\s+)?(?:abstract\s+)?(?:ref\s+)?part\s+(def\s+)?('[^']+'|\w+)")
def satisfiers(name):
    """Names of the elements that satisfy requirement `name`: the target of `satisfy name by x;`, or the element that
    owns `satisfy name;`. An owning part def counts together with every part usage typed by it."""
    out = set()
    for k, l in enumerate(lines_all):
        m = re.match(r"\s*satisfy (?:[\w']+::)*'?%s'?(?: by ([^;]+))?;" % re.escape(name), l)
        if not m: continue
        if m.group(1):
            out.add(re.split(r'\.|::', m.group(1).strip())[-1].strip("'")); continue
        ind = len(l) - len(l.lstrip())
        for j in range(k - 1, -1, -1):
            lj = lines_all[j]
            if not lj.strip() or len(lj) - len(lj.lstrip()) >= ind: continue
            pm = OWNER.match(lj)
            if pm:
                owner = pm.group(3).strip("'"); out.add(owner)
                if pm.group(2):   # a part def: its usages satisfy too
                    out |= set(re.findall(r"\bpart\s+(\w+)\s*(?:\[[^\]]*\])?\s*:\s*(?:[\w']+::)*%s\b" % re.escape(owner), code_all))
            break                 # the nearest enclosing declaration decides, part or not
    return out
for m in re.finditer(r"requirement <'(PIR-\d+)'>\s+(\w+)", allt):
    pid, nm = m.group(1), m.group(2)
    parts = satisfiers(nm)
    if not any(nm in ex and (parts & ex) for _, ex in view_exp):
        warns.append(f'{pid} {nm}: no view exposes it together with a part that satisfies it ({", ".join(sorted(parts)) or "none"})')
by_kind = {}
for i in ids: by_kind[i.split('-')[0]] = by_kind.get(i.split('-')[0], 0) + 1
print('requirements by kind:', by_kind)
print('derivation links:', sum(len(v) for v in derived_from.values()),
      '| refinesUseCase:', len(re.findall(r'dependency refinesUseCase', allt)),
      '| satisfy:', len(re.findall(r'^\s*satisfy ', allt, re.M)),
      '| constrains:', len(re.findall(r'dependency constrains', allt)),
      '| imports:', len(re.findall(r'^\s*(?:private|public) import', allt, re.M)))
print('next free ID:', ', '.join(f'{k}-{v + 1:0{4 if k in ("REG", "STD", "FR", "SR", "PIR") else 3}d}' for k, v in sorted(id_max.items())),
      '| retired:', ', '.join(retired) or 'none')
for e in errors: print('ERROR', e)
for w in warns: print('WARN ', w)
print('OK' if not errors else 'FAILED', f'({len(errors)} errors, {len(warns)} warnings)')
sys.exit(1 if errors else 0)
