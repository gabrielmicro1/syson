"""Run executable scenarios (playbook/scenarios.md) on a SysML v2 model with OpenSysML.

    python run_scenarios.py MODEL.sysml SCENARIO.md [SCENARIO.md ...] --entry QUALIFIED::chainAction
        [--only a,b,c] [--out REPORT.md] [--sysml PATH] [--sample 0.01] [--settle 0.02] [--keep-bench DIR]
        [--html DIR [--html-step 0.02]]

What it does, and why (OpenSysML 0.13 behaviour, checked on small models):
- A state usage owned by an action def is not started when the action runs; the action completes at once.
  So every sub-action of the chain becomes a part (its `in`/`out` become attributes, its states are exhibited).
- No value travels over a `connect` or a `flow`; a `bind` to an attribute does. So every flow between two
  sub-actions of the chain becomes a `bind`.
- A state's `in` parameter of a primitive type keeps the value it had when the state started. So a sampler,
  every --sample seconds, assigns each state input its bound expression again (an ECU task does the same).
- The scenario becomes a state machine that assigns the boundary values at the row times.
Boundary names: a scenario name is an input of the chain that no flow of the chain produces, or an attribute
of such an input (checklist S1.2 (e)); an expected name is an output of a sub-action or an attribute of one.
A dotted path (subAction.out.attr) is accepted for either. What cannot be built is reported, never guessed.
"""
import argparse, os, re, shutil, subprocess, sys, tempfile
from pathlib import Path

KINDS = r'(package|part def|action def|state def|attribute def|enum def|port def|item def|calc def|' \
        r'constraint def|requirement def|action|state|attribute|part|item|port)'
DECL = re.compile(r'^\s*(?:(?:public|private|protected|abstract|variation|in|out|inout|exhibit|perform|ref)\s+)*'
                  + KINDS + r"\s+(?:<'[^']*'>\s+)?('[^']+'|\w+)")


def strip_comments(text):
    """Blank comments and notes (keeping offsets): /* */, //, and doc/comment bodies."""
    out, i, n = list(text), 0, len(text)
    while i < n:
        if text.startswith('/*', i):
            j = text.find('*/', i + 2); j = n if j < 0 else j + 2
            for k in range(i, j):
                if out[k] != '\n': out[k] = ' '
            i = j
        elif text.startswith('//', i):
            j = text.find('\n', i); j = n if j < 0 else j
            for k in range(i, j): out[k] = ' '
            i = j
        elif text[i] in '"':
            j = text.find(text[i], i + 1); i = n if j < 0 else j + 1
        else:
            i += 1
    t = ''.join(out)
    # `doc`, `comment X` and `comment X about Y` lines are left empty by the blanking above; drop their keywords
    return re.sub(r'\b(doc|comment(\s+\w+)?(\s+about\s+[\w:.]+)?)\s*(?=\s)', lambda m: ' ' * len(m.group(0)), t)


class Model:
    """Declarations with qualified names and body spans, from a brace scan of the comment-free text."""
    def __init__(self, text):
        self.text = text
        self.clean = strip_comments(text)
        self.decls = []          # dict(kind, name, qname, start, open, close)
        self.imports = {}        # package qname -> [import statements]
        stack, stmt_start = [], 0
        c = self.clean
        for i, ch in enumerate(c):
            if ch == ';':
                st = c[stmt_start:i]
                if re.match(r'\s*(private\s+|public\s+)?import\b', st) and stack and stack[-1]['kind'] == 'package':
                    self.imports.setdefault(stack[-1]['qname'], []).append(st.strip() + ';')
                stmt_start = i + 1
            elif ch == '{':
                st = c[stmt_start:i]
                m = DECL.match(st)
                d = None
                if m:
                    name = m.group(2).strip("'")
                    parent = stack[-1]['qname'] if stack and stack[-1] else ''
                    d = dict(kind=m.group(1), name=name, qname=(parent + '::' if parent else '') + name,
                             start=stmt_start, open=i, close=None)
                    self.decls.append(d)
                stack.append(d if d else (stack[-1] and dict(stack[-1], anon=True)))
                stmt_start = i + 1
            elif ch == '}':
                d = stack.pop() if stack else None
                if d and not d.get('anon'):
                    d['close'] = i
                stmt_start = i + 1

    def find(self, name, kind=None):
        hits = [d for d in self.decls if (d['qname'] == name or d['qname'].endswith('::' + name) or d['name'] == name)
                and (kind is None or d['kind'] == kind)]
        exact = [d for d in hits if d['qname'] == name]
        return exact or hits

    def body(self, d):
        return self.text[d['open'] + 1:d['close']], self.clean[d['open'] + 1:d['close']]

    def packages_of(self, qname):
        parts = qname.split('::')
        return ['::'.join(parts[:k]) for k in range(1, len(parts))
                if any(d['qname'] == '::'.join(parts[:k]) and d['kind'] == 'package' for d in self.decls)]

    def attribute_names(self, type_name):
        """Attribute names of an attribute/item def, including redefinitions in its body."""
        defs = self.find(type_name.split('::')[-1])
        defs = [d for d in defs if d['kind'] in ('attribute def', 'item def', 'part def', 'port def')]
        if not defs: return []
        _, clean = self.body(defs[0])
        return re.findall(r'\battribute\s+(?::>>\s*)?(\w+)', clean)


def transports(model):
    """Signal name -> [(carrier, maxLatency s, period s)] from every def that states a maxLatency (PDUs, frames)."""
    out = {}
    def secs(body, attr):
        m = re.search(r'\b' + attr + r'\s*(?::\s*[\w:]+\s*)?=\s*([\d.]+)\s*\[\s*(ms|s)\s*\]', body)
        return float(m.group(1)) / (1000 if m.group(2) == 'ms' else 1) if m else None
    for d in model.decls:
        if d['kind'] not in ('item def', 'part def', 'port def', 'attribute def') or d['close'] is None: continue
        _, body = model.body(d)
        lat = secs(body, 'maxLatency')
        if lat is None: continue
        names = set()
        for name, typ in re.findall(r'\battribute\s+(\w+)\s*:\s*([\w:]+)', body):
            names.add(name); names.update(model.attribute_names(typ))
        for n in names:
            out.setdefault(n, []).append((d['name'], lat, secs(body, 'period')))
    return out


def top_statements(clean):
    """Statements of a body at depth 0, as (start, end) spans; a statement with a body ends at its '}'."""
    spans, depth, start = [], 0, 0
    for i, ch in enumerate(clean):
        if ch == '{':
            depth += 1
        elif ch == '}':
            depth -= 1
            if depth == 0:
                spans.append((start, i + 1)); start = i + 1
        elif ch == ';' and depth == 0:
            spans.append((start, i + 1)); start = i + 1
    return spans


class BuildError(Exception):
    pass


MEMBER_NAME = re.compile(r'^\s*(?:exhibit\s+)?(?:attribute|state|item|part|calc|constraint|ref)\s+(?::>>\s*)?(\w+)')


def convert_action(model, adef, part_name, findings, _seen=()):
    """An action def as a part def: params -> attributes, states -> exhibited, plus the state input list.
    Members inherited from the action defs it specialises (`:>`) come first, unless it redeclares them."""
    raw, clean = model.body(adef)
    head = model.clean[adef['start']:adef['open']]
    bases = re.findall(r'(?<!:):>(?!>)\s*([\w:]+)', head) + re.findall(r'\bspecializes\s+([\w:]+)', head)
    inherited = []
    for b in bases:
        bd = [d for d in model.find(b.split('::')[-1]) if d['kind'] == 'action def' and d['qname'] not in _seen]
        if len(bd) != 1:
            findings.append(f'{adef["qname"]}: base {b} not found once; its members are not in the bench'); continue
        inherited.append(convert_action(model, bd[0], part_name, findings, _seen + (adef['qname'],)))
    members, state_inputs, outs, ins = [], [], [], []
    for s, e in top_statements(clean):
        st_raw, st = raw[s:e], clean[s:e]
        if not st.strip(): continue
        st_raw = strip_comments(st_raw)
        m = re.match(r'(\s*)(in|out|inout)\s+(attribute\s+|item\s+)?(:>>\s*)?(\w+)', st)
        if m:
            (ins if m.group(2) == 'in' else outs).append(m.group(5))
            st_raw = re.sub(r'^(\s*)(in|out|inout)\s+(attribute\s+|item\s+)?', r'\1attribute ', st_raw, count=1)
        elif re.match(r'\s*(perform\s+)?action\b', st) and not re.match(r'\s*action\s+def\b', st):
            raise BuildError(f'{adef["qname"]} has a sub-action ({st.strip()[:60]}); a nested chain is not flattened yet')
        elif re.match(r'\s*state\s+(\w+)\s*:', st):
            sname = re.match(r'\s*state\s+(\w+)', st).group(1)
            st_raw = re.sub(r'^(\s*)state\b', r'\1exhibit state', st_raw, count=1)
            for pm in re.finditer(r'\bin\s+(?::>>\s*)?(\w+)\s*=\s*([^;]+);', st_raw):
                state_inputs.append((sname, pm.group(1), pm.group(2).strip()))
            st_raw = re.sub(r'\bin\s+(?!:>>)(\w+)\s*=', r'in :>> \1 =', st_raw)
        st_raw = st_raw.replace(adef['name'] + '::', part_name + '::')
        members.append(st_raw.strip())
    state_inputs = [(s, p, e.replace(adef['name'] + '::', part_name + '::')) for s, p, e in state_inputs]
    own = {MEMBER_NAME.match(m).group(1) for m in members if MEMBER_NAME.match(m)}
    # a redefinition (`:>> x`) of an inherited member becomes a declaration with the inherited type
    base_decl = {}
    for bm, _, _, _ in inherited:
        for m in bm:
            mm = re.match(r'^\s*(?:exhibit\s+)?(attribute|state|item|part)\s+(\w+)\s*(:\s*[\w:]+(?:\[[^\]]*\])?)?', m)
            if mm: base_decl[mm.group(2)] = (mm.group(1), mm.group(3) or '')
    def declare(m):
        mm = re.match(r'^(\s*(?:exhibit\s+)?)(attribute|state|item|part)\s+:>>\s*(\w+)', m)
        if not mm: return m
        kind, typ = base_decl.get(mm.group(3), (mm.group(2), ''))
        return f'{mm.group(1)}{mm.group(2)} {mm.group(3)} {typ}' + m[mm.end():]
    members = [declare(m) for m in members]
    for bm, bs, bi, bo in inherited:
        members = [m for m in bm if not (MEMBER_NAME.match(m) and MEMBER_NAME.match(m).group(1) in own)] + members
        state_inputs = [x for x in bs if x[0] not in own] + state_inputs
        ins = [i for i in bi if i not in ins] + ins
        outs = [o for o in bo if o not in outs] + outs
        own |= {MEMBER_NAME.match(m).group(1) for m in bm if MEMBER_NAME.match(m)}
    return members, state_inputs, ins, outs


def parse_scenario(path):
    text = Path(path).read_text(encoding='utf-8')
    title = (re.search(r'^#\s+(.+)$', text, re.M) or [None, Path(path).stem])[1]
    def table(header_re):
        m = re.search(header_re + r'[^\n]*\n(?:[^\n]*\n)*?\|[-| :]+\|\n((?:\|[^\n]*\|\n?)+)', text)
        if not m: return []
        return [[c.strip() for c in row.strip().strip('|').split('|')] for row in m.group(1).strip().splitlines()]
    init = {r[0]: r[1] for r in table(r'## Initial values') if len(r) >= 2 and r[0] and not r[0].startswith('<')}
    steps = []
    for r in table(r'\| t \[s\]'):
        if len(r) < 3 or not re.match(r'^[\d.]+$', r[0]): continue
        def pairs(cell):
            return [tuple(x.strip() for x in p.split('=', 1)) for p in re.split(r';\s*', cell) if '=' in p]
        within, expect = {}, []
        def checks(cell):
            out = []
            for item in re.split(r';\s*', cell):
                m = re.match(r'^\s*([\w.]+)\s*(>=|<=|!=|=|>|<)\s*(.*?)\s*$', item)
                if m: out.append((m.group(1), m.group(3) if m.group(2) == '=' else f'{m.group(2)} {m.group(3)}'))
            return out
        for n, v in checks(r[2]):
            m = re.match(r'^(.*?)\s+within\s+([\d.]+)\s*(ms|s)\s*$', v)
            if m:
                v = m.group(1).strip(); within[n] = float(m.group(2)) / (1000 if m.group(3) == 'ms' else 1)
            expect.append((n, v))
        steps.append(dict(t=float(r[0]), send=pairs(r[1]), expect=expect, within=within,
                          why=r[3].strip() if len(r) > 3 else ''))
    if not steps:
        raise BuildError(f'{path}: no step rows under "| t [s] | Send | Expect |"')
    m = re.search(r'^#\s+.+\n(.*?)(?=^##\s)', text, re.M | re.S)
    description = m.group(1).strip() if m else ''
    use_case = (re.search(r'^Use case:\s*(.+)$', text, re.M) or [None, ''])[1].strip().strip('"')
    starts = (re.search(r'^Starts from:\s*(.+)$', text, re.M) or [None, ''])[1].strip()
    return dict(title=title, init=init, steps=steps, path=str(path), description=description, init_given=dict(init),
                use_case=use_case, starts_from=starts)


def build_bench(model, entry, only, scenario, sample, level='logical'):
    findings, transport = [], []
    chains = [d for d in model.find(entry) if d['kind'] in ('action', 'action def')]
    if not chains:
        raise BuildError(f'no action named {entry}')
    chain = chains[0]
    _, cbody = model.body(chain)
    subs = dict(re.findall(r'\baction\s+(\w+)\s*:\s*([\w:]+)\s*[;{]', cbody))
    if only:
        missing = [o for o in only if o not in subs]
        if missing: raise BuildError(f'not sub-actions of {chain["qname"]}: {missing}')
        subs = {k: v for k, v in subs.items() if k in only}
    flows = re.findall(r'\b(?:succession\s+)?flow\s+(?:\w+\s+)?(?:of\s+[\w:]+\s+)?from\s+(\w+)\.(\w+)\s+to\s+(\w+)\.(\w+)', cbody)
    plain = re.findall(r'(?<!succession )\bflow\s+(?:\w+\s+)?from\s+', cbody)
    if plain and not re.search(r'\bsuccession\b', cbody):
        findings.append(f'{chain["qname"]}: {len(plain)} plain `flow` and no succession; the order of the chain is not stated (S2.3 (b))')
    parts, samplers, imports, outs_of, ins_of = [], [], set(), {}, {}
    for name, typ in subs.items():
        defs = [d for d in model.find(typ.split('::')[-1]) if d['kind'] == 'action def']
        if len(defs) != 1:
            raise BuildError(f'action def {typ} of {name}: {"not found" if not defs else "ambiguous"}')
        d = defs[0]
        pname = 'Gen_' + name
        members, sins, ins, outs = convert_action(model, d, pname, findings)
        ins_of[name], outs_of[name] = ins, outs
        for pkg in model.packages_of(d['qname']):
            imports.add(f'private import {pkg}::*;')
            for imp in model.imports.get(pkg, []):
                imports.add(re.sub(r'^(public|private)\s+', 'private ', imp))
        sampler = ''
        if sins:
            assigns = ' '.join(f'assign {s}.{p} := {e};' for s, p, e in sins)
            sampler = ('        exhibit state sampler {\n            entry; then run;\n            state run;\n'
                       f'            transition first run accept after {sample} [SI::s] do action {{ {assigns} }} then run;\n        }}\n')
        parts.append(f'    part def {pname} {{\n' + '\n'.join('        ' + m.replace('\n', '\n    ') for m in members)
                     + '\n' + sampler + '    }\n')
        if not outs:
            findings.append(f'{name} ({typ}) declares no output')
        everything = '\n'.join(members)
        for out in outs:
            decl = next((m for m in members if re.match(r'^\s*attribute\s+(?::>>\s*)?' + out + r'\b', m)), '')
            if decl and '=' not in decl and '{' not in decl and not re.search(r'\b' + out + r'\s*:=', everything) \
                    and not re.search(r'\bbind\s+' + out + r'\b', everything):
                findings.append(f'{name} ({typ}) declares `{out}` but nothing computes it: the chain stops here (S2.3 (e))')
    produced = {(b, i) for a, o, b, i in flows if a in subs and b in subs}
    # the chain's own parameters: `bind sub.in = param;` names a boundary input, `bind param = sub.out;` an output
    chain_in = {(s, i): prm for s, i, prm in re.findall(r'\bbind\s+(\w+)\.(\w+)\s*=\s*(\w+)\s*;', cbody)}
    chain_out = {prm: (s, o) for prm, s, o in re.findall(r'\bbind\s+(\w+)\s*=\s*(\w+)\.(\w+)\s*;', cbody) if s in subs}
    boundary = {}
    for name in subs:
        for i in ins_of[name]:
            if (name, i) not in produced:
                boundary.setdefault(chain_in.get((name, i), i), []).append((name, i))
    # types of boundary inputs, from the first action def that declares them
    def param_type(sub, param):
        d = [x for x in model.find(subs[sub].split('::')[-1]) if x['kind'] == 'action def'][0]
        m = re.search(r'\bin\s+(?:attribute\s+|item\s+)?' + param + r'\s*:\s*([\w:]+)', model.body(d)[1])
        return m.group(1) if m else None
    btype = {k: param_type(*users[0]) for k, users in boundary.items()}
    def optional(sub, param):
        d = [x for x in model.find(subs[sub].split('::')[-1]) if x['kind'] == 'action def'][0]
        heads = [d] + [b for b in model.decls if b['kind'] == 'action def'
                       and re.search(r':>\s*' + re.escape(b['name']) + r'\b', model.clean[d['start']:d['open']])]
        return any(re.search(r'\bin\s+(?:attribute\s+|item\s+)?' + param + r'\s*:\s*[\w:]+\s*\[\s*0\s*\.\.', model.body(h)[1])
                   for h in heads)
    # resolve scenario names to boundary features
    names = set(scenario['init']) | {n for st in scenario['steps'] for n, _ in st['send']}
    drive, fields = {}, {}
    for n in sorted(names):
        if n in boundary:
            drive[n] = 'in_' + n
            continue
        if '.' in n:
            owner, field = n.split('.', 1)
            if owner in boundary and btype[owner] and field in model.attribute_names(btype[owner]):
                fields.setdefault(owner, []).append(field); drive[n] = f'{owner}_{field}'
                continue
            raise BuildError(f'scenario name {n}: {owner} is not an input of the chain with an attribute {field}')
        owners = [i for i in boundary if btype[i] and n in model.attribute_names(btype[i])]
        if len(owners) == 1:
            fields.setdefault(owners[0], []).append(n); drive[n] = f'{owners[0]}_{n}'
        elif len(owners) > 1:
            raise BuildError(f'scenario name {n} is an attribute of several chain inputs: write {", ".join(o + "." + n for o in owners)}')
        else:
            raise BuildError(f'scenario name {n} is neither an input of the chain nor an attribute of one '
                             f'(chain inputs: {sorted(boundary)}); see checklist S1.2 (e)')
    for i in boundary:
        if btype[i] and model.attribute_names(btype[i]):
            unset = [a for a in model.attribute_names(btype[i]) if a not in fields.get(i, [])]
            if fields.get(i) and unset:
                findings.append(f'scenario leaves {i}.{{{", ".join(unset)}}} unset')
    # resolve expected names to outputs
    exp_names = {n for st in scenario['steps'] for n, _ in st['expect']}
    read = {}
    for n in sorted(exp_names):
        head, _, rest = n.partition('.')
        if head in chain_out:
            s, o = chain_out[head]; read[n] = f'{s}.{o}' + (f'.{rest}' if rest else ''); continue
        if '.' in n:
            read[n] = n; continue
        hits = [f'{s}.{o}' for s in subs for o in outs_of[s] if o == n]
        if not hits:
            for s in subs:
                d = [x for x in model.find(subs[s].split('::')[-1]) if x['kind'] == 'action def'][0]
                for o in outs_of[s]:
                    m = re.search(r'\bout\s+(?:attribute\s+|item\s+)?' + o + r'\s*:\s*([\w:]+)', model.body(d)[1])
                    if m and n in model.attribute_names(m.group(1)):
                        hits.append(f'{s}.{o}.{n}')
        if len(hits) != 1:
            raise BuildError(f'expected name {n}: {"no output of the chain has it" if not hits else "ambiguous " + str(hits)}')
        read[n] = hits[0]
    # bench
    var_type = {}
    lines = ['package ScenarioBench {'] + ['    ' + i for i in sorted(imports)] + ['    private import ScalarValues::*;'] + parts
    lines.append('    part def Bench {')
    init = scenario['init']
    for n, v in sorted(drive.items()):
        if v == 'in_' + n:
            val = init.get(n)
            lines.append(f'        attribute {v} : {btype.get(n) or "Anything"}' + (f' := {val};' if val else ';'))
        else:
            val = init.get(n, None)
            lines.append(f'        attribute {v}' + (f' := {val};' if val else ';'))
    for i, fs in fields.items():
        lines.append(f'        attribute in_{i} : {btype[i]} {{ ' + ' '.join(f':>> {f} = {i}_{f};' for f in fs) + ' }')
    missing_in = [i for i in boundary if i not in drive and i not in fields
                  and not all(optional(s, p) for s, p in boundary[i])]
    if missing_in:
        raise BuildError(f'the scenario sets no value for chain input(s) {missing_in}')
    # one value per input: redefined in the part usage (a `bind` between attributes of two parts conflicts)
    for name in subs:
        feeds = [f'attribute :>> {i} = {a}.{o};' for a, o, b, i in flows if b == name and a in subs]
        feeds += [f'attribute :>> {i} = in_{k};' for k, users in boundary.items() for s, i in users
                  if s == name and (k in drive or k in fields)]
        lines.append(f'        part {name} : Gen_{name} {{ ' + ' '.join(feeds) + ' }')
    # physical level: each input reaches the chain after the worst-case latency of the frame that carries it
    delay = {}
    if level == 'physical':
        carried = transports(model)
        for n in sorted(drive):
            hits = carried.get(n, [])
            if hits:
                worst = max(hits, key=lambda h: h[1])
                delay[n] = worst[1]
                transport.append((n, ', '.join(sorted({h[0] for h in hits})), worst[1], worst[2]))
                if len(hits) > 1:
                    findings.append(f'{n} is carried by {len(hits)} frames; the worst latency ({worst[1]:g} s, {worst[0]}) is applied')
            else:
                transport.append((n, None, 0.0, None))
        # each expected output reaches its observer after the frame that carries it, if one does
        scenario['out_delay'] = {}
        for n in sorted(read):
            names = [n.split('.')[0], read[n].split('.')[1]] + n.split('.')[1:]
            hits = next((carried[x] for x in names if x in carried), [])
            if hits:
                worst = max(hits, key=lambda h: h[1])
                scenario['out_delay'][n] = worst[1]
                transport.append((f'{n} (output)', ', '.join(sorted({h[0] for h in hits})), worst[1], worst[2]))
            else:
                transport.append((f'{n} (output)', None, 0.0, None))
    events = {}
    for st in scenario['steps']:
        for n, v in st['send']:
            if st['t'] == 0 and n in init: continue
            if st['t'] == 0:
                raise BuildError('a send at t = 0 must be an initial value (## Initial values)')
            events.setdefault(round(st['t'] + delay.get(n, 0.0), 9), []).append((n, v))
    lines.append('        exhibit state scenario {\n            entry; then r0;\n            state r0;')
    prev, k = 0.0, 0
    for at in sorted(events):
        assigns = ' '.join(f'assign {drive[n]} := {v};' for n, v in events[at])
        lines.append(f'            transition first r{k} accept after {round(at - prev, 9)} [SI::s] do action {{ {assigns} }} then r{k + 1};')
        k += 1; prev = at
        lines.append(f'            state r{k};')
    lines.append('        }\n    }\n    part bench : Bench;\n}')
    # t = 0 sends become initial values
    for st in scenario['steps']:
        if st['t'] == 0:
            for n, v in st['send']:
                init.setdefault(n, v)
    # what the viewer draws as inputs: the value each boundary name holds from each time on (after transport)
    scenario['_inputs'] = sorted([(0.0, n, v) for n, v in init.items()] + [(at, n, v) for at in events for n, v in events[at]],
                                 key=lambda e: (e[1], e[0]))
    return '\n'.join(lines) + '\n', read, findings, transport


def norm(v):
    v = v.strip()
    if v.startswith('[') and v.endswith(']'): v = v[1:-1].strip()
    return v


def matches(expected, observed):
    e, o = norm(expected), norm(observed)
    op = re.match(r'^(>=|<=|!=|>|<)\s*(.*)$', e)
    if op and op.group(1) != '!=':
        n = re.compile(r'^\s*(-?[\d.]+(?:[eE][-+]?\d+)?)')
        if not (n.match(op.group(2)) and n.match(o)): return False
        a, b = float(n.match(o).group(1)), float(n.match(op.group(2)).group(1))
        return {'>': a > b, '<': a < b, '>=': a >= b, '<=': a <= b}[op.group(1)]
    if op:
        return not matches(op.group(2), observed)
    tol = 0.0
    m = re.match(r'^(.*?)\s*(?:±|\+-)\s*([\d.eE+-]+)\s*$', e)
    if m: e, tol = m.group(1).strip(), float(m.group(2))
    num = re.compile(r'^\s*(-?[\d.]+(?:[eE][-+]?\d+)?)')
    if num.match(e) and num.match(o):
        return abs(float(num.match(e).group(1)) - float(num.match(o).group(1))) <= tol + 1e-9
    if '::' in o and '::' not in e:
        o = o.split('::')[-1]
    return e == o


def run(sysml, model_path, bench_path, scenario, read, settle, step=None):
    """Run the bench; with step, also sample every expected output each step seconds for the viewer."""
    cmds = ['%trace record', '%instantiate ScenarioBench::bench', '%state ScenarioBench::Bench::scenario bench']
    clock, checks = 0.0, []
    reads = sorted(((st['t'] + st.get('within', {}).get(n, settle), i, st['t'], n, v)
                    for i, st in enumerate(scenario['steps']) for n, v in st['expect']))
    # an output carried by a frame is seen at the deadline only if the chain produced it one frame latency earlier
    od = scenario.get('out_delay', {})
    reads = sorted((round(at - od.get(n, 0.0), 9), i, t0, n, v, at) for at, i, t0, n, v in reads)
    points = [(evat, 0, (t0, n, v, target)) for evat, _, t0, n, v, target in reads]
    if step:
        end = max([r[5] for r in reads] + [st['t'] for st in scenario['steps']]) + 1.0
        k = 0
        while k * step <= end and k < 4000:
            points += [(round(k * step, 9), 1, n) for n in sorted(read)]; k += 1
    points.sort(key=lambda p: (p[0], p[1]))
    samples = {n: [] for n in read}
    for evat, kind, item in points:
        if kind == 0:
            t0, n, v, target = item
            if od.get(n) and evat <= t0:
                checks.append((t0, n, v, None, target)); continue      # the frame alone exceeds the budget
        if evat > clock:
            cmds.append(f'%advance {round(evat - clock, 9)}'); clock = evat
        if kind == 0:
            cmds.append(f'%eval bench.{read[n]}'); checks.append((t0, n, v, f'bench.{read[n]}', target))
        else:
            cmds.append(f'%eval bench.{read[item]}'); checks.append((evat, item, None, f'bench.{read[item]}', 'sample'))
    cmds.append('%render-run timeline limit=1000000')
    p = subprocess.run([sysml, str(model_path), str(bench_path)], input='\n'.join(cmds) + '\n',
                       capture_output=True, text=True, encoding='utf-8', errors='replace', timeout=900)
    out = p.stdout + p.stderr
    lines = out.splitlines()
    values = []
    for idx, ln in enumerate(lines):
        m = re.match(r'^[✓✗] (bench\..+)$', ln)
        if m:
            nxt = lines[idx + 1] if idx + 1 < len(lines) else ''
            values.append((m.group(1), nxt.split('=', 1)[1].strip() if nxt.strip().startswith('=') else nxt.strip()))
        elif ln.startswith('error') and 'bench.' in ln:
            values.append((ln, ln))
    errors = [ln for ln in lines if re.search(r'failed to start|failed:|panic|^error', ln)]
    tl = p.stdout[p.stdout.find('run - timeline'):] if 'run - timeline' in p.stdout else ''
    tl = tl.split('not represented:')[0]
    blocks = re.split(r'\n(?=ScenarioBench::)', tl)
    tl = '\n'.join(b for b in blocks if not re.match(r"ScenarioBench::bench\.('?\w+'?\.)?(sampler|scenario)\b", b))
    tl = re.sub(r'\d+\.\d{4,}', lambda m: f'{round(float(m.group()), 3):g}', tl)
    rows, vi = [], iter(values)
    for t, n, v, path, at in checks:
        if path is None:
            rows.append((t, n, v, 'output frame latency alone exceeds the budget', False, at)); continue
        got = next(vi, (path, '<no value>'))[1]
        if at == 'sample':
            samples[n].append((t, got)); continue
        rows.append((t, n, v, got, matches(v, got), at))
    rows.sort(key=lambda r: (r[0], r[5]))
    run.samples = samples
    run.states = parse_timeline(tl)
    return rows, tl.strip(), errors


def parse_timeline(tl):
    """State spans per machine from the text timeline: {machine: [(t0, t1, state)]}."""
    out, cur = {}, None
    for ln in tl.splitlines():
        m = re.match(r'^ScenarioBench::bench\.(\S+)', ln)
        if m:
            cur = m.group(1).replace("'", ''); out[cur] = []; continue
        m = re.match(r'^\s+([\d.eE+-]+)\s*\.\.\s*([\d.eE+-]+)\s+(\S+)', ln)
        if m and cur is not None:
            out[cur].append((float(m.group(1)), float(m.group(2)), m.group(3)))
    return {k: v for k, v in out.items() if v}


def strict_errors(sysml, model_path):
    p = subprocess.run([sysml, '-strict', '-validate', str(model_path)], capture_output=True, text=True,
                       encoding='utf-8', errors='replace', timeout=900)
    return len(re.findall(r'\berror\[', p.stdout + p.stderr))


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__.split('\n')[0])
    ap.add_argument('model'); ap.add_argument('scenarios', nargs='+')
    ap.add_argument('--entry', required=True, help='qualified name of the chain action usage')
    ap.add_argument('--only', default='', help='comma-separated sub-actions to keep')
    ap.add_argument('--out', help='report file (Markdown); default stdout')
    ap.add_argument('--sysml', default=os.environ.get('OPENSYSML_CLI') or shutil.which('sysml'))
    ap.add_argument('--sample', type=float, default=0.01, help='sampler period [s]')
    ap.add_argument('--settle', type=float, default=0.02, help='read each row this long after its time [s]')
    ap.add_argument('--level', choices=('logical', 'physical'), default='logical',
                    help='physical: each input arrives after the maxLatency of the frame that carries it')
    ap.add_argument('--keep-bench', help='directory to keep the generated bench files')
    ap.add_argument('--html', help='directory for one viewer page per scenario (<scenario>.html)')
    ap.add_argument('--html-step', type=float, default=0.02, help='output sampling period of the viewer [s]')
    ap.add_argument('--html-style', default='report', help='report | trace | scope | lanes, or several comma-separated')
    a = ap.parse_args(argv)
    if not a.sysml:
        sys.exit('OpenSysML CLI not found: set OPENSYSML_CLI or pass --sysml')
    model = Model(Path(a.model).read_text(encoding='utf-8'))
    report = [f'# Scenario run: {Path(a.model).name} ({a.level} level)', '', f'Chain: `{a.entry}`' + (f' (only {a.only})' if a.only else '')]
    n_err = strict_errors(a.sysml, a.model)
    if a.only:
        report.append('**Partial chain** (`--only`): a debugging aid, not evidence for S3.9 or P1.6; '
                      'scenarios count only when they drive the whole chain from the system boundary.')
    report.append(f'OpenSysML strict: {"0 errors" if not n_err else f"{n_err} errors"} (not the parse gate: Pilot is, scenarios.md step 1)')
    ok_all = True
    pages = []
    for sp in a.scenarios:
        sc = parse_scenario(sp)
        report += ['', f'## {sc["title"]}', '']
        try:
            bench, read, findings, transport = build_bench(model, a.entry, [x for x in a.only.split(',') if x], sc,
                                                           a.sample, a.level)
        except BuildError as e:
            report.append(f'**Not run.** {e}'); ok_all = False; continue
        tmp = Path(a.keep_bench) if a.keep_bench else Path(tempfile.mkdtemp())
        tmp.mkdir(parents=True, exist_ok=True)
        bp = tmp / (Path(sp).stem + '_bench.sysml'); bp.write_text(bench, encoding='utf-8')
        rows, tl, errors = run(a.sysml, a.model, bp, sc, read, a.settle, a.html_step if a.html else None)
        if a.html:
            hd = Path(a.html); hd.mkdir(parents=True, exist_ok=True)
            styles = [s.strip() for s in a.html_style.split(',') if s.strip()]
            for style in styles:
                page = hd / (Path(sp).stem + ('' if len(styles) == 1 else f'_{style}') + '.html')
                pages.append((page, style, dict(style=style, title=sc['title'], description=sc.get('description', ''), model=Path(a.model).name,
                           use_case=sc.get('use_case', ''), starts_from=sc.get('starts_from', ''),
                           level=a.level, entry=a.entry, partial=a.only, init=sc.get('init_given', {}), transport=transport, steps=sc['steps'],
                           rows=rows, samples=run.samples, inputs=sc.get('_inputs', []), states=run.states,
                           findings=findings, errors=errors)))
                report.append(f'Viewer: `{page}`')
        if transport:
            report += ['Transport (physical level, worst case; an output is read one frame latency before its deadline):', '',
                       '| Signal | Frame | Delay [s] | Period [s] |', '|---|---|---|---|']
            for n, fr, lat, per in transport:
                report.append(f'| {n} | {fr or "none found: arrives at once"} | {lat:g} | {"" if per is None else f"{per:g}"} |')
            report.append('')
        report += ['| t [s] | Expect | Read at [s] | Observed | |', '|---|---|---|---|---|']
        for t, n, v, got, ok, at in rows:
            shown = v if re.match(r'^(>=|<=|!=|>|<)\s', v) else f'= {v}'
            report.append(f'| {t:g} | {n} {shown} | {at:g} | {got} | {"pass" if ok else "**FAIL**"} |')
            ok_all &= ok
        for f in findings: report.append(f'- Finding: {f}')
        for e in errors[:10]: report.append(f'- Run error: `{e.strip()[:300]}`')
        if errors: ok_all = False
        report += ['', '```', tl, '```']
    if pages:
        sys.path.insert(0, str(Path(__file__).resolve().parent))
        from scenario_viewer import write_html
        for page, style, kw in pages:
            others = [(k['title'], p.name) for p, s, k in pages if s == style]
            write_html(page, others=others, **kw)
    text = '\n'.join(report) + '\n'
    if a.out: Path(a.out).write_text(text, encoding='utf-8')
    else: sys.stdout.write(text)
    return 0 if ok_all else 1


if __name__ == '__main__':
    sys.exit(main())
