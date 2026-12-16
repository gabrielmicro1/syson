"""Review page of a SysmlGym task bundle: what the solver receives (prompt, attached files) and how it is graded (rubric),
section by section, each with a verdict and a comment box. The engineer copies all comments at the bottom and pastes them
into the chat. One HTML file, no network, opens in any browser; entries are kept in that browser only.

  python -I task_review_page.py tasks/<t> [--out tasks/<t>/reviews/task_review.html] [--title "..."] [--extra notes.md ...]

Reads the bundle as sysmlgym-task-qc describes it: the newest prompt/<t>_prompt_v<P>.txt, its file list
prompt/<t>_files_v<P>.md (the table of uploaded files with description and source), those files from inputs/, and the
newest rubric/<t>_rubric_v<R>.json. A Markdown file is shown with one review box per H2 section, a picture is embedded,
any other file (a model sent as .txt) is listed with its size. --extra adds a Markdown document (review findings, notes)
after the rubric, with one box.
"""
import argparse
import base64
import html
import json
import re
import sys
from pathlib import Path

PICTURES = {'.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.svg': 'image/svg+xml'}


def version_key(p):
    """v3 < v3b < v10: the number, then the letter."""
    m = re.search(r'_v(\d+)([a-z]*)', p.name)
    return (int(m.group(1)), m.group(2)) if m else (-1, '')


def newest(folder, pattern):
    found = sorted(folder.glob(pattern), key=version_key) if folder.exists() else []
    return found[-1] if found else None


def inline(t):
    t = html.escape(t)
    t = re.sub(r'`([^`]+)`', r'<code>\1</code>', t)
    t = re.sub(r'\*\*([^*]+)\*\*', r'<strong>\1</strong>', t)
    return t


def md(text):
    """The Markdown the bundle uses: tables, bullet and numbered lists, H3/H4 and paragraphs."""
    out, lines, i = [], text.replace('\r\n', '\n').split('\n'), 0
    while i < len(lines):
        line = lines[i]
        if line.startswith('|'):
            rows = []
            while i < len(lines) and lines[i].startswith('|'):
                rows.append([c.strip() for c in lines[i].strip().strip('|').split('|')]); i += 1
            body = [r for r in rows[1:] if not all(re.fullmatch(r':?-+:?', c) for c in r)]
            out.append('<div class="scroll"><table><thead><tr>' + ''.join(f'<th>{inline(c)}</th>' for c in rows[0]) + '</tr></thead><tbody>'
                       + ''.join('<tr>' + ''.join(f'<td>{inline(c)}</td>' for c in r) + '</tr>' for r in body) + '</tbody></table></div>')
            continue
        bullet = re.match(r'(\s*)(- |\d+\. )', line)
        if bullet:
            tag = 'ol' if bullet.group(2)[0].isdigit() else 'ul'
            out.append(f'<{tag}>')
            while i < len(lines) and re.match(r'\s*(- |\d+\. )', lines[i]):
                out.append(f'<li>{inline(re.sub(r"^\s*(- |\d+\. )", "", lines[i]))}</li>'); i += 1
            out.append(f'</{tag}>'); continue
        heading = re.match(r'(#{3,6}) (.+)', line)
        if heading:
            out.append(f'<h4>{inline(heading.group(2))}</h4>')
        elif line.strip():
            out.append(f'<p>{inline(line)}</p>')
        i += 1
    return '\n'.join(out)


def box(key, label):
    label = html.escape(label)
    return (f'<div class="fb" data-key="{key}" data-label="{label}"><label for="v-{key}">Your verdict</label>'
            f'<select id="v-{key}"><option value="">Not reviewed</option><option>OK</option><option>Change</option></select>'
            f'<label for="c-{key}" class="sr">Comment on {label}</label>'
            f'<textarea id="c-{key}" rows="4" placeholder="Comment on: {label}"></textarea></div>')


def file_table(text):
    """Rows of the file list whose first cell is a file name in backticks: name, description, source."""
    rows = []
    for line in text.replace('\r\n', '\n').split('\n'):
        m = re.match(r'\|\s*`([^`]+)`\s*\|(.*)', line)
        if m:
            cells = [c.strip() for c in m.group(2).strip().strip('|').split('|')]
            rows.append((m.group(1), cells[0] if cells else '', cells[1] if len(cells) > 1 else ''))
    return rows


def rubric_html(path):
    items = json.loads(path.read_text(encoding='utf-8'))
    if isinstance(items, dict):
        items = items.get('items') or items.get('criteria') or []
    head = '<tr><th>#</th><th>Severity</th><th>Weight</th><th>Criterion</th></tr>'
    rows = []
    for n, it in enumerate(items, 1):
        weight = it.get('weight', '')
        details = ''.join(f'<p><strong>{label}:</strong> {inline(str(it[k]))}</p>' for k, label in
                          (('passes_when', 'Passes when'), ('does_not_pass_when', 'Does not pass when'), ('source', 'Source'), ('justification', 'Justification'))
                          if it.get(k))
        rows.append(f'<tr class="{"pen" if isinstance(weight, (int, float)) and weight < 0 else ""}"><td>{it.get("rank", n)}</td><td>{inline(str(it.get("severity", "")))}</td>'
                    f'<td>{weight}</td><td>{inline(str(it.get("criterion", "")))}<details><summary>Details</summary>{details}</details></td></tr>')
    total = sum(it.get('weight', 0) for it in items if isinstance(it.get('weight'), (int, float)) and it['weight'] > 0)
    return (f'<p class="note">{len(items)} items, {sum(1 for it in items if isinstance(it.get("weight"), (int, float)) and it["weight"] < 0)} penalties, '
            f'{total} points of reward ({path.name}).</p><div class="scroll"><table class="rub"><thead>{head}</thead><tbody>{"".join(rows)}</tbody></table></div>')


CSS = r"""
:root{--paper:#f4f5f2;--card:#fff;--ink:#1c2422;--muted:#5d6a66;--line:#d3d9d4;--accent:#0b6b5c;--accent-soft:#dcefe9;--warn:#a4541a;
  --body:system-ui,"Segoe UI",sans-serif;--mono:ui-monospace,Consolas,monospace;--display:Georgia,"Times New Roman",serif}
@media (prefers-color-scheme: dark){:root{--paper:#141a19;--card:#1c2423;--ink:#e6ece9;--muted:#9aa8a3;--line:#33403d;--accent:#5cc7b2;--accent-soft:#1f3833;--warn:#e0a060;color-scheme:dark}}
*{box-sizing:border-box} html{scroll-behavior:smooth}
body{margin:0;background:var(--paper);color:var(--ink);font:16px/1.55 var(--body)}
.wrap{max-width:1120px;margin:0 auto;padding:28px 20px 80px;display:grid;grid-template-columns:minmax(0,1fr);gap:28px}
@media(min-width:980px){.wrap{grid-template-columns:220px minmax(0,1fr)} nav{position:sticky;top:20px;align-self:start;max-height:calc(100vh - 40px);overflow:auto}}
header{grid-column:1/-1;border-bottom:2px solid var(--ink);padding-bottom:14px}
h1{font:600 30px/1.15 var(--display);margin:0 0 6px} header p{margin:0;color:var(--muted);max-width:70ch}
nav ol{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:2px;font-size:14px}
nav a{color:var(--ink);text-decoration:none;display:flex;gap:8px;align-items:center;padding:4px 6px;border-radius:4px}
nav a:hover,nav a:focus-visible{background:var(--accent-soft);outline:none}
nav .dot{width:9px;height:9px;border-radius:50%;border:1.5px solid var(--muted);flex:none}
nav .dot.ok{background:var(--accent);border-color:var(--accent)} nav .dot.change{background:var(--warn);border-color:var(--warn)}
nav .grp{font:600 11px/1 var(--body);letter-spacing:.08em;text-transform:uppercase;color:var(--muted);margin:14px 6px 4px}
main{display:flex;flex-direction:column;gap:36px;min-width:0}
h2{font:600 22px/1.2 var(--display);margin:0 0 4px} .what{color:var(--muted);margin:0 0 14px;max-width:70ch}
h3{font:600 18px/1.25 var(--body);margin:0 0 8px} h4{font:600 15px/1.3 var(--body);margin:18px 0 6px}
p,li{max-width:72ch} ul,ol{padding-left:22px;margin:8px 0}
.sec,.card{background:var(--card);border:1px solid var(--line);border-radius:6px;padding:18px 20px}
.stack{display:flex;flex-direction:column;gap:14px}
pre.prompt{font:14px/1.6 var(--mono);white-space:pre-wrap;margin:0;border-left:3px solid var(--accent);padding-left:14px}
code{font:13px var(--mono);background:var(--accent-soft);padding:1px 4px;border-radius:3px}
.scroll{overflow-x:auto} table{border-collapse:collapse;font-size:14px;min-width:100%}
th,td{border-bottom:1px solid var(--line);padding:6px 10px;text-align:left;vertical-align:top} th{font-weight:600;color:var(--muted)}
table.rub tr.pen td:nth-child(3){color:var(--warn);font-weight:600} details{margin-top:4px;color:var(--muted)} details p{margin:4px 0}
img{max-width:100%;height:auto;background:#fff;border-radius:4px}
.note{color:var(--muted)}
.fb{margin-top:16px;padding-top:12px;border-top:1px dashed var(--line);display:grid;grid-template-columns:auto 220px;gap:8px 10px;align-items:center;justify-content:space-between}
.fb label{font-size:13px;color:var(--muted)} .fb textarea{grid-column:1/-1;width:100%;min-height:7.5em;resize:vertical}
.sr{position:absolute;left:-9999px}
select,textarea,button{font:inherit;color:var(--ink);background:var(--paper);border:1px solid var(--line);border-radius:4px;padding:6px 8px}
select:focus-visible,textarea:focus-visible,button:focus-visible{outline:2px solid var(--accent);outline-offset:1px}
button{background:var(--accent);color:var(--card);border-color:var(--accent);font-weight:600;cursor:pointer;padding:8px 14px}
#out{width:100%;font:13px/1.5 var(--mono);min-height:140px}
.row{display:flex;gap:12px;align-items:center;flex-wrap:wrap} #status{color:var(--muted);font-size:14px}
"""

JS = r"""
const K=document.body.dataset.store; let st={};
try{st=JSON.parse(localStorage.getItem(K)||'{}')}catch(e){}
const boxes=[...document.querySelectorAll('.fb')];
function save(){try{localStorage.setItem(K,JSON.stringify(st))}catch(e){} paint()}
function paint(){
  for(const b of boxes){const k=b.dataset.key,s=st[k]||{};const d=document.querySelector('nav a[href="#'+k+'"] .dot');
    if(d){d.className='dot'+(s.v==='OK'?' ok':s.v==='Change'?' change':'')}}
  const lines=[];let n=0;
  for(const b of boxes){const s=st[b.dataset.key]||{};if(s.v||s.c){n++;lines.push('['+(s.v||'no verdict')+'] '+b.dataset.label+(s.c?'\n  '+s.c.replace(/\n/g,'\n  '):''))}}
  document.getElementById('out').value=lines.length?lines.join('\n\n'):'Nothing entered yet.';
  document.getElementById('count').textContent=n+' of '+boxes.length+' sections have a verdict or a comment';
}
for(const b of boxes){const k=b.dataset.key,v=b.querySelector('select'),c=b.querySelector('textarea');const s=st[k]||{};v.value=s.v||'';c.value=s.c||'';
  const up=()=>{st[k]={v:v.value,c:c.value.trim()};save()};v.addEventListener('change',up);c.addEventListener('input',up)}
document.getElementById('copy').addEventListener('click',async()=>{const o=document.getElementById('out'),s=document.getElementById('status');
  try{await navigator.clipboard.writeText(o.value);s.textContent='Copied. Paste it into the chat.'}catch(e){o.focus();o.select();s.textContent='Copy was blocked. The text is selected: press Ctrl+C.'}});
paint();
"""


def build(task, title=None, extras=()):
    name = task.name
    prompt = newest(task / 'prompt', '*_prompt_v*.txt') or newest(task / 'prompt', '*_prompt_v*.md')
    if not prompt:
        raise SystemExit(f'no prompt in {task / "prompt"}')
    pv = re.search(r'_prompt_(v\d+[a-z]*)', prompt.name).group(1)
    listed = task / 'prompt' / (prompt.name.replace(f'_prompt_{pv}', f'_files_{pv}').rsplit('.', 1)[0] + '.md')
    file_list = listed if listed.exists() else newest(task / 'prompt', '*_files_v*.md')
    rubric = newest(task / 'rubric', '*_rubric_v*.json')
    nav = [('Prompt', [('prompt', 'Prompt text')])]
    main = [f'<section id="prompt"><h2>Prompt</h2><p class="what">The exact text shown to the solver ({html.escape(prompt.name)}).</p>'
            f'<div class="card"><pre class="prompt">{html.escape(prompt.read_text(encoding="utf-8").strip())}</pre>{box("prompt", "Prompt text")}</div></section>']
    rows = file_table(file_list.read_text(encoding='utf-8')) if file_list else []
    if not rows and (task / 'inputs').exists():   # no file list yet: every input is shown
        rows = [(p.name, '', '') for p in sorted((task / 'inputs').iterdir()) if p.is_file()]
    for n, (fname, desc, source) in enumerate(rows, 1):
        path = task / 'inputs' / fname
        key, items = f'f{n}', []
        what = ' '.join(x for x in (inline(desc), f'Source: {inline(source)}' if source else '') if x) or 'Attached file.'
        if not path.exists():
            body = f'<div class="card"><p class="note">Named in the file list, but not in inputs/.</p>{box(key, fname)}</div>'
            items.append((key, fname))
        elif path.suffix.lower() == '.md':
            text = path.read_text(encoding='utf-8').replace('\r\n', '\n')
            parts = re.split(r'^## (.+)$', text, flags=re.M)
            head = re.sub(r'^# .+\n?', '', parts[0], count=1).strip()
            cards = [f'<div class="card">{md(head)}</div>'] if head else []
            for m, (h, sec) in enumerate(zip(parts[1::2], parts[2::2]), 1):
                k = f'{key}-{m}'
                items.append((k, h))
                cards.append(f'<section id="{k}" class="sec"><h3>{inline(h)}</h3>{md(sec.strip())}{box(k, f"{fname}: {h}")}</section>')
            if not items:
                items.append((key, fname))
                cards = [f'<div class="card">{md(text)}{box(key, fname)}</div>']
            body = f'<div class="stack">{"".join(cards)}</div>'
        elif path.suffix.lower() in PICTURES:
            data = base64.b64encode(path.read_bytes()).decode()
            body = (f'<div class="card"><img alt="{html.escape(desc or fname)}" src="data:{PICTURES[path.suffix.lower()]};base64,{data}">'
                    f'{box(key, fname)}</div>')
            items.append((key, fname))
        else:
            raw = path.read_bytes()
            body = (f'<div class="card"><p>{len(raw):,} bytes, {raw.count(b"\n") + 1:,} lines. Not shown here: open it from the task folder.</p>'
                    f'{box(key, fname)}</div>')
            items.append((key, fname))
        main.append(f'<section id="{key}"><h2>{html.escape(fname)}</h2><p class="what">{what}</p>{body}</section>')
        nav.append((fname, items))
    if rubric:
        main.append(f'<section id="rubric"><h2>Rubric</h2><div class="card">{rubric_html(rubric)}{box("rubric", "Rubric")}</div></section>')
    else:
        main.append('<section id="rubric"><h2>Rubric</h2><div class="card"><p class="note">No rubric yet: this page is built again once it exists.</p></div></section>')
    rest = [('rubric', 'Rubric')] if rubric else []
    for n, extra in enumerate(extras, 1):
        key = f'x{n}'
        text = extra.read_text(encoding='utf-8')
        h = (re.search(r'^# (.+)$', text, re.M) or [None, extra.stem])[1]
        main.append(f'<section id="{key}"><h2>{inline(h)}</h2><div class="card">{md(re.sub(r"^# .+\n?", "", text, count=1))}{box(key, h)}</div></section>')
        rest.append((key, h))
    nav.append(('Grading', rest + [('send', 'Send comments')]))
    main.append('<section id="send"><h2>Send comments</h2><div class="card stack"><p id="count" class="note"></p>'
                '<label for="out" class="sr">All comments as text</label><textarea id="out" readonly></textarea>'
                '<div class="row"><button id="copy" type="button">Copy all comments</button><span id="status" role="status"></span></div></div></section>')
    nav_html = ''.join(f'<div class="grp">{html.escape(g)}</div><ol>' + ''.join(
        f'<li><a href="#{k}">{"" if k == "send" else "<span class=dot></span>"}{html.escape(lbl)}</a></li>' for k, lbl in items) + '</ol>' for g, items in nav if items)
    title = title or f'{name.replace("_", " ").capitalize()}: task review'
    return f"""<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>{html.escape(title)}</title><style>{CSS}</style></head><body data-store="task-review-{html.escape(name)}"><div class="wrap">
<header><h1>{html.escape(title)}</h1>
<p>What the solver will receive, section by section, and how it is graded. Set a verdict and write a comment where you want a change, then copy all comments at the bottom and paste them into the chat. Your entries are kept in this browser only.</p></header>
<nav aria-label="Sections">{nav_html}</nav>
<main>{''.join(main)}</main></div><script>{JS}</script></body></html>"""


def main():
    ap = argparse.ArgumentParser(description=__doc__.split('\n\n')[0])
    ap.add_argument('task', type=Path, help='the task folder, tasks/<t>')
    ap.add_argument('--out', type=Path, help='default: <task>/reviews/task_review.html')
    ap.add_argument('--title')
    ap.add_argument('--extra', type=Path, action='append', default=[], help='a Markdown document to add after the rubric')
    a = ap.parse_args()
    page = build(a.task, a.title, a.extra)
    out = a.out or a.task / 'reviews' / 'task_review.html'
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(page, encoding='utf-8', newline='\n')
    print(f'{out}: {len(page):,} bytes')


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8')
    main()
