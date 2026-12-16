"""Viewer pages for a scenario run, written by run_scenarios.py --html DIR [--html-style ...].
Each page holds the run's data and opens in any browser with no network. Styles:
  report  a test-case report: test object, description, preconditions, steps with stimulus, expected,
          observed and verdict, and what happened between steps (printable)
  trace   a bus-trace window: every stimulus, state entry, output change and check in time order, with
          delta times, filters, and a fixed view of every value at a chosen time
  scope   a graphics window: one trace per signal, two measurement cursors and the time between them
  lanes   swim lanes with a cursor
"""
import html
import json
from pathlib import Path

LANES = r"""<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><title>__TITLE__</title>
<style>
:root{--ink:#1d232b;--mute:#6b7480;--line:#e3e6ea;--bg:#fbfbfa;--pass:#1f8a5b;--fail:#c8372d;--cur:#2f5fd0}
*{box-sizing:border-box}body{margin:0;font:14px/1.45 system-ui,-apple-system,"Segoe UI",sans-serif;color:var(--ink);background:var(--bg)}
header{padding:20px 28px 12px;border-bottom:1px solid var(--line);background:#fff}
h1{font-size:19px;margin:0 0 4px}.meta{color:var(--mute);font-size:13px}
.badge{display:inline-block;padding:2px 9px;border-radius:10px;font-size:12px;font-weight:600;margin-left:8px;vertical-align:2px}
.ok{background:#e3f3ea;color:var(--pass)}.ko{background:#fbe6e4;color:var(--fail)}
main{display:grid;grid-template-columns:1fr 300px;gap:0;min-height:0}
#plot{overflow-x:auto;padding:8px 0 16px;background:#fff;border-right:1px solid var(--line)}
aside{padding:16px 18px;font-size:13px;position:sticky;top:0;align-self:start;max-height:100vh;overflow:auto}
aside h2{font-size:12px;text-transform:uppercase;letter-spacing:.06em;color:var(--mute);margin:14px 0 6px}
aside .t{font:600 22px ui-monospace,Consolas,monospace;color:var(--cur)}
.kv{display:flex;justify-content:space-between;gap:8px;padding:2px 0;border-bottom:1px dotted var(--line)}
.kv span:first-child{color:var(--mute);overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.kv span:last-child{font-family:ui-monospace,Consolas,monospace;text-align:right}
svg text{font-family:system-ui,-apple-system,"Segoe UI",sans-serif}
.lane-label{font-size:12px;fill:var(--ink)}.grp{font-size:11px;fill:var(--mute);text-transform:uppercase;letter-spacing:.06em}
.seg-label{font-size:11px;fill:#1d232b;pointer-events:none}.axis{font-size:11px;fill:var(--mute)}
section{padding:18px 28px}table{border-collapse:collapse;width:100%;font-size:13px;background:#fff}
th,td{text-align:left;padding:6px 10px;border-bottom:1px solid var(--line)}th{color:var(--mute);font-weight:500}
tr.row{cursor:pointer}tr.row:hover{background:#f3f6fd}td.v{font-family:ui-monospace,Consolas,monospace}
.pass{color:var(--pass);font-weight:600}.fail{color:var(--fail);font-weight:600}
@media (max-width:1000px){main{grid-template-columns:1fr}#plot{border-right:0}aside{position:static;max-height:none;border-top:1px solid var(--line)}}
ul{margin:6px 0;padding-left:20px;color:#424a55}
</style></head><body><noscript><div style="margin:40px auto;max-width:640px;padding:16px 20px;background:#fff4d6;border:1px solid #f0d58c;color:#3d3000;font:15px Segoe UI,sans-serif;border-radius:6px">This page draws the scenario run with JavaScript, which this viewer does not run. Open the file in Chrome, Edge or Firefox.</div></noscript>
<header><h1 id="title"></h1><div class="meta" id="meta"></div></header>
<main><div id="plot"></div><aside><div class="t" id="tnow">t = 0 s</div><div id="vals"></div></aside></main>
<section><h2 style="font-size:15px;margin:0 0 8px">Expected rows</h2><table id="rows"></table><div id="notes"></div></section>
<script>
const D = __DATA__;
const $ = s => document.querySelector(s), NS = 'http://www.w3.org/2000/svg';
const el = (n, a, p) => { const e = document.createElementNS(NS, n); for (const k in a) e.setAttribute(k, a[k]); if (p) p.appendChild(e); return e; };
const short = v => String(v).replace(/^[\w:]*::/, '');
const num = v => { const m = /^\s*\[?\s*(-?\d+(?:\.\d+)?(?:[eE][-+]?\d+)?)/.exec(v); return m ? +m[1] : null; };
const nPass = D.rows.filter(r => r.ok).length;
$('#title').innerHTML = D.title + ` <span class="badge ${nPass === D.rows.length ? 'ok' : 'ko'}">${nPass} / ${D.rows.length} rows pass</span>`;
$('#meta').textContent = `${D.model} · ${D.level} level · chain ${D.entry}` + (D.partial ? ` · PARTIAL chain (only ${D.partial}): not evidence` : '');

// lanes: [group, name, series [(t, value)], kind]
const end = D.end, lanes = [];
const series = {};
for (const [t, n, v] of D.inputs) (series[n] = series[n] || []).push([t, v]);
for (const n of Object.keys(series).sort()) lanes.push(['Inputs (at the chain)', n, series[n]]);
for (const m of Object.keys(D.states)) lanes.push(['State machines', m, D.states[m].map(([a, b, s]) => [a, s]), 'state']);
for (const n of Object.keys(D.samples).sort()) lanes.push(['Outputs', n, D.samples[n]]);
for (const l of lanes) { const s = l[2]; l[3] = l[3] || (s.length && s.every(([, v]) => num(v) !== null && !/::/.test(v)) ? 'num' : 'cat'); }

const L = 230, R = 24, W = Math.max(520, $('#plot').clientWidth - L - R - 4, 60 * end), LH = 34, GH = 26;
let y = 30; const rowsY = [];
const svg = el('svg', {width: L + W + R, height: 10}, $('#plot'));
const x = t => L + W * t / end;
const palette = ['#dfe9fb', '#fde8c8', '#dcf1e4', '#f6dcea', '#e6e1fa', '#fbe1dc', '#d9eef2', '#eeeadb'];
const colorOf = {}; let ci = 0; const col = v => colorOf[v] || (colorOf[v] = palette[ci++ % palette.length]);
for (let s = 0; s <= end + 1e-9; s += end > 20 ? 5 : end > 8 ? 1 : 0.5) {
  el('line', {x1: x(s), x2: x(s), y1: 22, y2: 99999, stroke: '#eef0f2'}, svg);
  el('text', {x: x(s), y: 14, 'text-anchor': 'middle', class: 'axis'}, svg).textContent = s + ' s';
}
let group = null;
for (const [g, name, s, kind] of lanes) {
  if (g !== group) { group = g; y += 8; el('text', {x: 12, y: y + 12, class: 'grp'}, svg).textContent = g; y += GH - 8; }
  const t = el('text', {x: 20, y: y + LH / 2 + 4, class: 'lane-label'}, svg); t.textContent = name.length > 32 ? '…' + name.slice(-31) : name;
  el('title', {}, t).textContent = name;
  el('line', {x1: L, x2: L + W, y1: y + LH - 2, y2: y + LH - 2, stroke: '#e3e6ea'}, svg);
  if (kind === 'num') {
    const vs = s.map(([, v]) => num(v)), lo = Math.min(...vs), hi = Math.max(...vs), span = hi - lo || 1;
    const Y = v => y + LH - 6 - (LH - 12) * (v - lo) / span;
    let d = '';
    s.forEach(([t0, v], i) => { const t1 = i + 1 < s.length ? s[i + 1][0] : end; d += (i ? 'L' : 'M') + x(t0) + ' ' + Y(num(v)) + 'L' + x(t1) + ' ' + Y(num(v)); });
    el('path', {d, fill: 'none', stroke: '#2f5fd0', 'stroke-width': 1.6}, svg);
    el('text', {x: L - 6, y: y + 10, 'text-anchor': 'end', class: 'axis'}, svg).textContent = hi;
    el('text', {x: L - 6, y: y + LH - 4, 'text-anchor': 'end', class: 'axis'}, svg).textContent = hi === lo ? '' : lo;
  } else {
    // merge equal neighbours, then draw a labelled block per value
    const segs = [];
    s.forEach(([t0, v], i) => { const t1 = kind === 'state' ? D.states[name][i][1] : (i + 1 < s.length ? s[i + 1][0] : end);
      if (segs.length && segs[segs.length - 1][2] === v && Math.abs(segs[segs.length - 1][1] - t0) < 1e-9) segs[segs.length - 1][1] = t1; else segs.push([t0, t1, v]); });
    for (const [a, b, v] of segs) {
      const r = el('rect', {x: x(a), y: y + 5, width: Math.max(1, x(b) - x(a)), height: LH - 12, rx: 3, fill: col(short(v)), stroke: '#c9ced6', 'stroke-width': .6}, svg);
      el('title', {}, r).textContent = `${name} = ${v}  (${+a.toFixed(3)} .. ${+b.toFixed(3)} s)`;
      if (x(b) - x(a) > 7 * short(v).length + 6) el('text', {x: x(a) + 5, y: y + LH / 2 + 3, class: 'seg-label'}, svg).textContent = short(v);
    }
  }
  rowsY.push([name, y]); y += LH;
}
// expected rows: a mark on the output lane at the read time
const laneY = Object.fromEntries(rowsY);
D.rows.forEach((r, i) => {
  const ly = laneY[r.name]; if (ly === undefined) return;
  const g = el('g', {cursor: 'pointer'}, svg); g.onclick = () => setT(r.at);
  el('line', {x1: x(r.t), x2: x(r.at), y1: ly + LH - 4, y2: ly + LH - 4, stroke: r.ok ? '#1f8a5b' : '#c8372d', 'stroke-width': 2, 'stroke-dasharray': '3 2'}, g);
  el('circle', {cx: x(r.at), cy: ly + LH - 4, r: 5, fill: r.ok ? '#1f8a5b' : '#c8372d', stroke: '#fff', 'stroke-width': 1.5}, g);
  el('title', {}, g).textContent = `row t=${r.t}: ${r.name} ${r.expect} → ${r.got} at ${r.at} s (${r.ok ? 'pass' : 'FAIL'})`;
});
svg.setAttribute('height', y + 16);
const cur = el('line', {x1: L, x2: L, y1: 22, y2: y + 6, stroke: '#2f5fd0', 'stroke-width': 1.2}, svg);

const at = (s, t) => { let v = null; for (const [t0, w] of s) { if (t0 <= t + 1e-9) v = w; else break; } return v; };
function setT(t) {
  t = Math.max(0, Math.min(end, t)); cur.setAttribute('x1', x(t)); cur.setAttribute('x2', x(t));
  $('#tnow').textContent = `t = ${t.toFixed(3)} s`;
  let h = '', g = null;
  for (const [gr, name, s, kind] of lanes) {
    if (gr !== g) { g = gr; h += `<h2>${gr}</h2>`; }
    const v = kind === 'state' ? (D.states[name].find(([a, b]) => a <= t && t < b) || [, , '—'])[2] : at(s, t);
    h += `<div class="kv"><span title="${name}">${name}</span><span>${v === null ? '—' : short(v)}</span></div>`;
  }
  $('#vals').innerHTML = h;
}
svg.addEventListener('mousemove', e => { const b = svg.getBoundingClientRect(); const px = e.clientX - b.left; if (px >= L) setT((px - L) / W * end); });
setT(0);

$('#rows').innerHTML = '<tr><th>t [s]</th><th>Expect</th><th>Read at [s]</th><th>Observed</th><th></th></tr>' + D.rows.map(r =>
  `<tr class="row" onclick="setT(${r.at})"><td>${r.t}</td><td class="v">${r.name} ${r.expect}</td><td>${r.at}</td><td class="v">${r.got}</td><td class="${r.ok ? 'pass' : 'fail'}">${r.ok ? 'pass' : 'FAIL'}</td></tr>`).join('');
const notes = [...D.findings.map(f => 'Finding: ' + f), ...D.errors.map(e => 'Run error: ' + e)];
if (notes.length) $('#notes').innerHTML = '<ul>' + notes.map(n => `<li>${n.replace(/</g, '&lt;')}</li>`).join('') + '</ul>';
</script></body></html>
"""


# ---------------------------------------------------------------- shared by the pages below
HELPERS = r"""
const D = __DATA__;
const $ = s => document.querySelector(s);
const esc = s => String(s === null || s === undefined ? '' : s).replace(/[&<>"]/g, c => ({'&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;'}[c]));
const short = v => String(v === null || v === undefined ? '—' : v).replace(/^[\w:]*::/, '');
const num = v => { const m = /^\s*\[?\s*(-?\d+(?:\.\d+)?(?:[eE][-+]?\d+)?)/.exec(v); return m && !/::/.test(v) ? +m[1] : null; };
const fmt = t => (+t).toFixed(3);
const nPass = D.rows.filter(r => r.ok).length, verdict = nPass === D.rows.length && !D.errors.length;
function scenarios(el) {
  if (!el || D.others.length < 2) { if (el) el.remove(); return; }
  el.innerHTML = D.others.map(([t, f]) => `<option value="${esc(f)}" ${f === D.page ? 'selected' : ''}>${esc(t)}</option>`).join('');
  el.onchange = () => { location.href = el.value; };
}
const stepWhy = s => s.why || (s.send.length ? s.send.map(([n, v]) => `${n} = ${short(v)}`).join(', ') : 'start');
function useCase(el) {
  if (!D.use_case && !D.starts_from) { el.remove(); return; }
  el.innerHTML = (D.use_case ? `<div><span class="uc-k">Use case</span>${esc(D.use_case)}</div>` : '') +
    (D.starts_from ? `<div><span class="uc-k">Starts from</span>${esc(D.starts_from)}</div>` : '');
}
"""

# ---------------------------------------------------------------- A: test-case report
REPORT = r"""<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><title>__TITLE__</title>
<style>
:root{--ink:#1c2430;--mute:#677180;--line:#dfe3e8;--pass:#17804f;--fail:#c22f25;--head:#f4f6f8}
*{box-sizing:border-box}body{margin:0;font:14px/1.5 "Segoe UI",system-ui,sans-serif;color:var(--ink);background:#eef1f4}
.page{max-width:1100px;margin:24px auto;background:#fff;border:1px solid var(--line);border-radius:6px;overflow:hidden}
.top{display:flex;justify-content:space-between;align-items:flex-start;gap:20px;padding:22px 28px;border-bottom:3px solid var(--ink)}
.top h1{margin:0 0 4px;font-size:20px}.top .meta{color:var(--mute);font-size:13px}
.verdict{font:700 15px "Segoe UI",sans-serif;padding:8px 16px;border-radius:4px;color:#fff;white-space:nowrap}
.verdict.ok{background:var(--pass)}.verdict.ko{background:var(--fail)}
section{padding:18px 28px;border-bottom:1px solid var(--line)}
h2{font-size:13px;text-transform:uppercase;letter-spacing:.07em;color:var(--mute);margin:0 0 10px}
.desc{white-space:pre-wrap;margin:0}.warn{background:#fff4d6;border:1px solid #f0d58c;padding:8px 12px;border-radius:4px;margin-top:10px}
.grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(320px,1fr));gap:0 28px}
.kv{display:flex;justify-content:space-between;gap:12px;padding:4px 0;border-bottom:1px dotted var(--line);font-size:13px}
.kv span:last-child{font-family:Consolas,ui-monospace,monospace;text-align:right;overflow-wrap:anywhere}
table{width:100%;border-collapse:collapse;font-size:13px}th{background:var(--head);text-align:left;font-weight:600;padding:7px 10px;border-bottom:1px solid var(--line)}
td{padding:7px 10px;border-bottom:1px solid var(--line);vertical-align:top}.mono{font-family:Consolas,ui-monospace,monospace}
.step td{border-top:2px solid #c9d0d8;background:#fafbfc;font-weight:600}
.res{font-weight:700}.res.ok{color:var(--pass)}.res.ko{color:var(--fail)}
tr.ko td{background:#fdf0ef}
details summary{cursor:pointer;color:var(--mute);font-size:12px;padding:2px 0}
.ev{font-family:Consolas,ui-monospace,monospace;font-size:12px;color:#424b57;padding:1px 0}
.ev b{display:inline-block;width:52px;color:var(--mute);font-weight:400}.tag{display:inline-block;width:46px;font-size:11px;color:#fff;border-radius:3px;text-align:center;margin-right:8px}
.tag.in{background:#3a6fd8}.tag.state{background:#b07a12}.tag.out{background:#5a6472}
ul{margin:0;padding-left:20px}
.uc{background:#f2f6fd;border-left:4px solid #3a6fd8;font-size:15px}.uc div{margin:3px 0}
.uc-k{display:inline-block;width:110px;font-size:12px;text-transform:uppercase;letter-spacing:.06em;color:#3a6fd8;font-weight:600}
.why{font-weight:400;font-style:italic;color:#3a4656;font-family:"Segoe UI",sans-serif;margin-top:3px}
@media print{body{background:#fff}.page{border:0;margin:0}}
</style></head><body><noscript><div style="margin:40px auto;max-width:640px;padding:16px 20px;background:#fff4d6;border:1px solid #f0d58c;color:#3d3000;font:15px Segoe UI,sans-serif;border-radius:6px">This page draws the scenario run with JavaScript, which this viewer does not run. Open the file in Chrome, Edge or Firefox.</div></noscript><div class="page">
<div class="top"><div><select id="scn" title="Scenario of this run" style="margin-bottom:8px;font:13px Segoe UI,sans-serif;padding:3px 6px"></select><h1 id="title"></h1><div class="meta" id="meta"></div></div><div id="verdict" class="verdict"></div></div>
<section class="uc" id="uc"></section>
<section><h2>Test object</h2><div class="grid" id="object"></div><div id="partial"></div></section>
<section id="descsec"><h2>Description</h2><p class="desc" id="desc"></p></section>
<section><h2>Preconditions (t = 0)</h2><div class="grid" id="pre"></div><div id="transport"></div></section>
<section><h2>Test steps</h2><table id="steps"></table></section>
<section id="notesec"><h2>Findings and run errors</h2><ul id="notes"></ul></section>
</div><script>
__HELPERS__
$('#title').innerHTML = D.title; scenarios($('#scn'));
$('#meta').textContent = `${D.rows.length} checks · ${nPass} passed · ${D.rows.length - nPass} failed`;
$('#verdict').textContent = verdict ? 'PASSED' : 'FAILED'; $('#verdict').classList.add(verdict ? 'ok' : 'ko');
$('#object').innerHTML = [['Model', D.model], ['Chain under test', D.entry], ['Level', D.level]].map(([k, v]) => `<div class="kv"><span>${k}</span><span>${esc(v)}</span></div>`).join('');
if (D.partial) $('#partial').innerHTML = `<div class="warn"><b>Partial chain</b> (only ${esc(D.partial)}): a debugging run, not evidence for the checklist.</div>`;
useCase($('#uc'));
const rest = D.description.split('\n').filter(l => !/^(Use case|Starts from):/.test(l)).join('\n').trim();
if (rest) $('#desc').textContent = rest; else $('#descsec').remove();
$('#pre').innerHTML = D.init.map(([k, v]) => `<div class="kv"><span>${esc(k)}</span><span title="${esc(v)}">${esc(short(v))}</span></div>`).join('');
if (D.transport.length) $('#transport').innerHTML = '<h2 style="margin-top:16px">Transport (physical level, worst case)</h2><table><tr><th>Signal</th><th>Frame</th><th>Delay [s]</th><th>Period [s]</th></tr>' +
  D.transport.map(([s, f, d, p]) => `<tr><td class="mono">${esc(s)}</td><td>${f ? esc(f) : '<span style="color:#677180">none: arrives at once</span>'}</td><td>${d}</td><td>${p === null ? '' : p}</td></tr>`).join('') + '</table>';
const times = D.steps.map(s => s.t);
let h = '<tr><th style="width:56px">Step</th><th style="width:70px">t [s]</th><th>Stimulus / expected</th><th style="width:90px">Read at [s]</th><th>Observed</th><th style="width:70px">Result</th></tr>';
D.steps.forEach((s, i) => {
  const next = i + 1 < times.length ? times[i + 1] : D.end + 1;
  const stim = s.send.length ? s.send.map(([n, v]) => `${esc(n)} = ${esc(v)}`).join('<br>') : '<span style="color:#677180">no stimulus</span>';
  const rs = D.rows.filter(r => r.t === s.t), ok = rs.every(r => r.ok);
  h += `<tr class="step"><td>${i + 1}</td><td>${s.t}</td><td class="mono">${s.why ? `<div class="why" style="margin:0 0 4px">${esc(s.why)}</div>` : ''}${stim}</td><td></td><td></td><td class="res ${ok ? 'ok' : 'ko'}">${rs.length ? (ok ? 'pass' : 'FAIL') : ''}</td></tr>`;
  for (const r of rs) h += `<tr class="${r.ok ? '' : 'ko'}"><td></td><td></td><td class="mono">expect ${esc(r.name)} ${esc(r.expect)}</td><td>${r.at}</td><td class="mono">${esc(r.got)}</td><td class="res ${r.ok ? 'ok' : 'ko'}">${r.ok ? 'pass' : 'FAIL'}</td></tr>`;
  const ev = D.events.filter(e => e.kind !== 'check' && e.t >= s.t - 1e-9 && e.t < next - 1e-9 && !(e.t === 0 && e.kind === 'in'));
  if (ev.length) h += `<tr><td></td><td colspan="5"><details><summary>What happened until ${next > D.end ? 'the end' : next + ' s'} (${ev.length} events)</summary>` +
    ev.map(e => `<div class="ev"><b>${fmt(e.t)}</b><span class="tag ${e.kind}">${{in: 'input', state: 'state', out: 'output'}[e.kind]}</span>${esc(e.name)}: ${esc(short(e.prev))} → <strong>${esc(short(e.value))}</strong></div>`).join('') + '</details></td></tr>';
});
$('#steps').innerHTML = h;
const notes = [...D.findings.map(f => 'Finding: ' + f), ...D.errors.map(e => 'Run error: ' + e)];
if (notes.length) $('#notes').innerHTML = notes.map(n => `<li>${esc(n)}</li>`).join(''); else $('#notesec').remove();
</script></body></html>
"""

# ---------------------------------------------------------------- B: bus-trace window
TRACE = r"""<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><title>__TITLE__</title>
<style>
*{box-sizing:border-box}html,body{height:100%}body{margin:0;background:#1b1d21;color:#d6d9de;font:13px Consolas,"Cascadia Mono",ui-monospace,monospace;display:flex;flex-direction:column}
.bar{display:flex;gap:14px;align-items:center;padding:6px 12px;background:#2a2d33;border-bottom:1px solid #3a3e45;flex-wrap:wrap}
.bar b{color:#fff;font-family:"Segoe UI",sans-serif;font-size:14px}.bar label{cursor:pointer;user-select:none}
.btn{background:#3a3f47;border:1px solid #4a505a;color:#d6d9de;padding:3px 10px;border-radius:3px;cursor:pointer;font:inherit}.btn.on{background:#3d6fd8;border-color:#3d6fd8;color:#fff}
input[type=text]{background:#15171a;border:1px solid #4a505a;color:#d6d9de;padding:3px 8px;font:inherit;width:180px}
.v{padding:2px 8px;border-radius:3px;font-family:"Segoe UI",sans-serif;font-weight:700}.v.ok{background:#1f6f45;color:#fff}.v.ko{background:#a8322a;color:#fff}
#pre{background:#202227;border-bottom:1px solid #3a3e45;padding:8px 12px;display:none;max-height:40vh;overflow:auto}
#pre.open{display:block}#pre h3{margin:6px 0;font:600 12px "Segoe UI",sans-serif;color:#9aa3ad;text-transform:uppercase;letter-spacing:.06em}
#pre .cols{columns:3 320px;column-gap:24px}#pre div.l{break-inside:avoid;display:flex;justify-content:space-between;gap:10px;border-bottom:1px dotted #33373e;padding:1px 0}
#pre .desc{font-family:"Segoe UI",sans-serif;color:#c3c8cf;white-space:pre-wrap;margin:4px 0 8px}
.wrap{flex:1;overflow:auto}table{border-collapse:collapse;width:100%}
th{position:sticky;top:0;background:#2a2d33;color:#9aa3ad;font-weight:400;text-align:left;padding:3px 10px;border-bottom:1px solid #3a3e45;white-space:nowrap}
td{padding:1px 10px;white-space:nowrap;border-bottom:1px solid #24262b}tr:hover td{background:#262a31}tr.sel td{background:#2c3a55}
td.t{color:#8fb7ff;text-align:right}td.d{color:#6d7580;text-align:right}
.k-in td.k{color:#58c4dc}.k-state td.k{color:#e5b85a}.k-out td.k{color:#a9d47a}
.k-check.ok td{background:#163524}.k-check.ko td{background:#4a1d1a}.k-check td.k{color:#fff;font-weight:700}
td.val{color:#fff}td.prev{color:#6d7580}
.foot{padding:4px 12px;background:#2a2d33;border-top:1px solid #3a3e45;color:#9aa3ad;font-size:12px;display:flex;gap:18px}
#slider{width:260px}
.uc{background:#1f2a3d;border-bottom:1px solid #34496e;padding:7px 12px;font-family:"Segoe UI",sans-serif;color:#e4ebf7}
.uc div{margin:2px 0}.uc-k{display:inline-block;width:100px;font-size:11px;text-transform:uppercase;letter-spacing:.06em;color:#8fb7ff}
tr.k-step td{background:#263247;color:#cfe0ff;font-family:"Segoe UI",sans-serif;font-weight:600;border-top:1px solid #3b4f72}
</style></head><body><noscript><div style="margin:40px auto;max-width:640px;padding:16px 20px;background:#fff4d6;border:1px solid #f0d58c;color:#3d3000;font:15px Segoe UI,sans-serif;border-radius:6px">This page draws the scenario run with JavaScript, which this viewer does not run. Open the file in Chrome, Edge or Firefox.</div></noscript>
<div class="bar"><select id="scn" title="Scenario of this run" style="max-width:340px;background:#353a42;color:#e4ebf7;border:1px solid #474d57;padding:3px 6px;border-radius:3px;font:13px Segoe UI,sans-serif"></select><b id="title"></b><span id="verdict" class="v"></span>
<button class="btn" id="bpre">Preconditions ▾</button>
<span><button class="btn on" id="mchrono">Chronological</button><button class="btn" id="mfixed">Fixed</button></span>
<label><input type="checkbox" data-k="step" checked> Steps</label><label><input type="checkbox" data-k="in" checked> Stimulus</label><label><input type="checkbox" data-k="state" checked> States</label>
<label><input type="checkbox" data-k="out" checked> Outputs</label><label><input type="checkbox" data-k="check" checked> Checks</label>
<input type="text" id="q" placeholder="filter signal…">
<span id="fixedctl" style="display:none">at <input type="range" id="slider" min="0" step="0.001"> <span id="tat"></span> s</span>
</div>
<div class="uc" id="uc"></div>
<div id="pre"></div>
<div class="wrap"><table><thead id="head"></thead><tbody id="body"></tbody></table></div>
<div class="foot"><span id="count"></span><span id="meta"></span></div>
<script>
__HELPERS__
$('#title').innerHTML = D.title; scenarios($('#scn'));
$('#verdict').textContent = verdict ? `PASSED ${nPass}/${D.rows.length}` : `FAILED ${D.rows.length - nPass}/${D.rows.length}`; $('#verdict').classList.add(verdict ? 'ok' : 'ko');
$('#meta').textContent = `${D.model} · ${D.level} level · ${D.entry}` + (D.partial ? ` · PARTIAL (only ${D.partial})` : '');
$('#pre').innerHTML = (D.description ? `<div class="desc">${esc(D.description)}</div>` : '') + '<h3>Initial values</h3><div class="cols">' +
  D.init.map(([k, v]) => `<div class="l"><span>${esc(k)}</span><span title="${esc(v)}">${esc(short(v))}</span></div>`).join('') + '</div>' +
  (D.transport.length ? '<h3>Transport</h3><div class="cols">' + D.transport.map(([s, f, d]) => `<div class="l"><span>${esc(s)}</span><span>${f ? esc(f) + ' +' + d + ' s' : 'wired'}</span></div>`).join('') + '</div>' : '') +
  (D.findings.length || D.errors.length ? '<h3>Findings and run errors</h3>' + [...D.findings, ...D.errors].map(f => `<div>${esc(f)}</div>`).join('') : '');
$('#bpre').onclick = () => $('#pre').classList.toggle('open');
useCase($('#uc'));
const STEPS = D.steps.map((s, i) => ({t: s.t, kind: 'step', i, why: stepWhy(s), checks: D.rows.filter(r => r.t === s.t)}));
const ALL = [...STEPS, ...D.events].sort((a, b) => a.t - b.t || (a.kind === 'step' ? -1 : b.kind === 'step' ? 1 : 0));
const KIND = {in: 'Tx  stimulus', state: 'St  state', out: 'Rx  output', check: 'Chk'};
let mode = 'chrono';
const shown = () => new Set([...document.querySelectorAll('[data-k]')].filter(c => c.checked).map(c => c.dataset.k));
function chrono() {
  $('#head').innerHTML = '<tr><th>Time [s]</th><th>Δt [s]</th><th>Type</th><th>Source</th><th>Signal</th><th>Value</th><th>Previous / expected</th></tr>';
  const ks = shown(), q = $('#q').value.toLowerCase(); let prev = null, n = 0, h = '';
  for (const e of ALL) {
    if (e.kind === 'step') { if (!ks.has('step')) continue; const ok = e.checks.every(r => r.ok);
      h += `<tr class="k-step"><td class="t">${(+e.t).toFixed(6)}</td><td colspan="6">Step ${e.i + 1} · ${esc(e.why)} ${e.checks.length ? (ok ? '· <span style="color:#7be0a5">pass</span>' : '· <span style="color:#ff8a80">FAIL</span>') : ''}</td></tr>`; continue; }
    if (!ks.has(e.kind) || (q && !e.name.toLowerCase().includes(q))) continue;
    const dt = prev === null ? '' : (e.t - prev).toFixed(6); prev = e.t; n++;
    const cls = `k-${e.kind}` + (e.kind === 'check' ? (e.ok ? ' ok' : ' ko') : '');
    const kind = e.kind === 'check' ? (e.ok ? 'Chk PASS' : 'Chk FAIL') : KIND[e.kind];
    const other = e.kind === 'check' ? `expect ${esc(e.expect)} (row t=${e.step})` : esc(short(e.prev));
    h += `<tr class="${cls}"><td class="t">${(+e.t).toFixed(6)}</td><td class="d">${dt}</td><td class="k">${kind}</td><td>${esc(e.src)}</td><td>${esc(e.name)}</td><td class="val" title="${esc(e.value)}">${esc(short(e.value))}</td><td class="prev">${other}</td></tr>`;
  }
  $('#body').innerHTML = h; $('#count').textContent = `${n} of ${D.events.length} events`;
}
function fixed() {
  const T = +$('#slider').value; $('#tat').textContent = (+T).toFixed(3);
  $('#head').innerHTML = '<tr><th>Type</th><th>Source</th><th>Signal</th><th>Value at t</th><th>Since [s]</th><th>Changes</th></tr>';
  const ks = shown(), q = $('#q').value.toLowerCase(), last = new Map();
  for (const e of D.events) { if (e.kind === 'check' || e.t > T + 1e-9) continue; const k = e.kind + '|' + e.name; const o = last.get(k) || {n: 0}; last.set(k, {e, n: o.n + 1}); }
  let h = '';
  for (const [k, {e, n}] of [...last].sort()) {
    if (!ks.has(e.kind) || (q && !e.name.toLowerCase().includes(q))) continue;
    h += `<tr class="k-${e.kind}"><td class="k">${KIND[e.kind]}</td><td>${esc(e.src)}</td><td>${esc(e.name)}</td><td class="val">${esc(short(e.value))}</td><td class="t">${fmt(e.t)}</td><td class="d">${n}</td></tr>`;
  }
  for (const r of D.rows) if (ks.has('check') && r.at <= T + 1e-9)
    h += `<tr class="k-check ${r.ok ? 'ok' : 'ko'}"><td class="k">${r.ok ? 'Chk PASS' : 'Chk FAIL'}</td><td>row t=${r.t}</td><td>${esc(r.name)}</td><td class="val">${esc(short(r.got))}</td><td class="t">${fmt(r.at)}</td><td class="d">expect ${esc(r.expect)}</td></tr>`;
  $('#body').innerHTML = h; $('#count').textContent = `values at t = ${(+T).toFixed(3)} s`;
}
const draw = () => mode === 'chrono' ? chrono() : fixed();
$('#slider').max = D.end; $('#slider').value = D.end;
$('#mchrono').onclick = () => { mode = 'chrono'; $('#mchrono').classList.add('on'); $('#mfixed').classList.remove('on'); $('#fixedctl').style.display = 'none'; draw(); };
$('#mfixed').onclick = () => { mode = 'fixed'; $('#mfixed').classList.add('on'); $('#mchrono').classList.remove('on'); $('#fixedctl').style.display = ''; draw(); };
document.querySelectorAll('[data-k]').forEach(c => c.onchange = draw); $('#q').oninput = draw; $('#slider').oninput = draw;
$('#body').onclick = e => { const tr = e.target.closest('tr'); if (!tr || mode !== 'chrono') return; document.querySelectorAll('tr.sel').forEach(x => x.classList.remove('sel')); tr.classList.add('sel'); };
draw();
</script></body></html>
"""

# ---------------------------------------------------------------- C: graphics window with measurement cursors
SCOPE = r"""<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><title>__TITLE__</title>
<style>
*{box-sizing:border-box}html,body{height:100%}body{margin:0;background:#16181c;color:#d3d7dd;font:13px "Segoe UI",system-ui,sans-serif;display:flex;flex-direction:column}
.bar{display:flex;gap:16px;align-items:center;padding:7px 14px;background:#24272d;border-bottom:1px solid #353941;flex-wrap:wrap}
.bar b{font-size:14px;color:#fff}.v{padding:2px 8px;border-radius:3px;font-weight:700}.v.ok{background:#1f6f45;color:#fff}.v.ko{background:#a8322a;color:#fff}
.hint{color:#8a929c;font-size:12px}.btn{background:#353a42;border:1px solid #474d57;color:#d3d7dd;padding:3px 10px;border-radius:3px;cursor:pointer}
main{flex:1;display:grid;grid-template-columns:330px 1fr;min-height:0}
#list{overflow:auto;border-right:1px solid #353941;background:#1c1f24}
#list h3 .find{background:none;border:0;color:#8a929c;cursor:pointer;font-size:12px;padding:0 0 0 6px}#list h3 .find:hover,#list h3 .find.on{color:#ffd166}
#sq{display:block;margin:2px 12px 6px;width:calc(100% - 24px);background:#15171a;border:1px solid #4a505a;color:#d3d7dd;padding:3px 8px;font:12px Segoe UI,sans-serif;border-radius:3px}
.chd{font-family:Consolas,monospace;text-transform:none;letter-spacing:0}.chd b{font-weight:600}
#list h3{margin:10px 12px 4px;font-size:11px;color:#8a929c;text-transform:uppercase;letter-spacing:.07em;display:flex;justify-content:space-between}
.sig{display:grid;grid-template-columns:10px 16px 1fr 96px;gap:6px;align-items:center;padding:3px 12px;cursor:pointer;font-size:12px}
.sig:hover{background:#262a31}.sig.off{opacity:.4}.sig.drag{opacity:.3}.sig.over-a{box-shadow:inset 0 2px 0 #ffd166}.sig.over-b{box-shadow:inset 0 -2px 0 #ffd166}
.sig .grip{color:#596170;cursor:grab;margin-left:-8px;margin-right:-2px}.sig:hover .grip{color:#c3c8cf}.sw{width:12px;height:12px;border-radius:2px}
.sig .n{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.sig .c{font-family:Consolas,monospace;text-align:right;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.sig .c1{color:#ffd166}
#plotwrap{overflow:auto;position:relative;user-select:none}svg text{font-family:Consolas,monospace}
#log{height:30vh;overflow:auto;border-top:1px solid #353941;background:#1b1d21;font:12px Consolas,ui-monospace,monospace}
#log table{border-collapse:collapse;width:100%}#log th{position:sticky;top:0;z-index:2;background:#24272d;color:#8a929c;font-weight:400;text-align:left;padding:3px 10px}
#log td{padding:1px 10px;white-space:nowrap;border-bottom:1px solid #22252a;cursor:pointer}#log tr:hover td{background:#262a31}
#log td.t{color:#8fb7ff;text-align:right}#log td.d{color:#6d7580;text-align:right}#log td.v{color:#fff}#log td.p{color:#6d7580}
#log tr.k-in td.k{color:#58c4dc}#log tr.k-state td.k{color:#e5b85a}#log tr.k-out td.k{color:#a9d47a}
#log tr.k-check.ok td{background:#163524}#log tr.k-check.ko td{background:#4a1d1a}
#log tr.k-step td{background:#263247;color:#cfe0ff;font-family:'Segoe UI',sans-serif;font-weight:600}
#log .tog{display:inline-block;width:16px;color:#8fb7ff;cursor:pointer}#log .all{background:none;border:1px solid #474d57;color:#8a929c;border-radius:3px;font:11px Segoe UI,sans-serif;padding:0 6px;margin-left:6px;cursor:pointer}#log .all:hover{color:#fff}
#log .n{color:#8a929c;font-weight:400}#log tr.k-step td.t{text-align:left;padding-left:4px}
#log tr.k-step.selstep td{background:#6b5410;color:#fff}#log tr.past td{opacity:.45}#log tr.cur td{background:#5a4a12!important;opacity:1;color:#fff}
#meas{background:#24272d;border-top:1px solid #353941;padding:6px 14px;font-family:Consolas,monospace;font-size:12px;display:flex;gap:24px}
#pre{display:none;padding:10px 14px;background:#1c1f24;border-bottom:1px solid #353941;max-height:35vh;overflow:auto;font-size:12px}
.uc{background:#1f2a3d;border-bottom:1px solid #34496e;padding:7px 14px;color:#e4ebf7}.uc div{margin:2px 0}
.uc-k{display:inline-block;width:100px;font-size:11px;text-transform:uppercase;letter-spacing:.06em;color:#8fb7ff}
#pre.open{display:block}#pre .cols{columns:3 300px}#pre .l{display:flex;justify-content:space-between;border-bottom:1px dotted #30343b;break-inside:avoid;font-family:Consolas,monospace}
</style></head><body><noscript><div style="margin:40px auto;max-width:640px;padding:16px 20px;background:#fff4d6;border:1px solid #f0d58c;color:#3d3000;font:15px Segoe UI,sans-serif;border-radius:6px">This page draws the scenario run with JavaScript, which this viewer does not run. Open the file in Chrome, Edge or Firefox.</div></noscript>
<div class="bar"><select id="scn" title="Scenario of this run" style="max-width:340px;background:#353a42;color:#e4ebf7;border:1px solid #474d57;padding:3px 6px;border-radius:3px;font:13px Segoe UI,sans-serif"></select><b id="title"></b><span id="verdict" class="v"></span><button class="btn" id="bpre">Preconditions ▾</button>
<select id="stepsel" title="Step of the scenario" style="background:#353a42;color:#e4ebf7;border:1px solid #474d57;padding:3px 6px;border-radius:3px;max-width:380px"></select>
<span class="hint">click the plot: place the cursor (the list shows every value there) · ←/→: cursor to the previous or next event · click a log row: jump to it · pick a step (list or Steps lane): zoom to it · wheel: zoom · drag: pan · double-click: fit · click a signal name to hide or show it, drag it to move it</span></div>
<div class="uc" id="uc"></div>
<div id="pre"></div>
<main><div id="list"></div><div id="plotwrap"><svg id="svg"></svg></div></main>
<div id="meas"></div>
<div id="log"></div>
<script>
__HELPERS__
$('#title').innerHTML = D.title; scenarios($('#scn'));
$('#verdict').textContent = verdict ? `PASSED ${nPass}/${D.rows.length}` : `FAILED ${D.rows.length - nPass}/${D.rows.length}`; $('#verdict').classList.add(verdict ? 'ok' : 'ko');
$('#pre').innerHTML = `<div style="color:#8a929c;margin-bottom:6px">${esc(D.model)} · ${esc(D.level)} level · ${esc(D.entry)}${D.partial ? ' · <b style="color:#ffb3a8">PARTIAL chain (only ' + esc(D.partial) + ')</b>' : ''}</div>` +
  (D.description ? `<div style="white-space:pre-wrap;margin-bottom:8px">${esc(D.description)}</div>` : '') +
  '<div class="cols">' + D.init.map(([k, v]) => `<div class="l"><span>${esc(k)}</span><span>${esc(short(v))}</span></div>`).join('') + '</div>';
$('#bpre').onclick = () => { $('#pre').classList.toggle('open'); draw(); };
useCase($('#uc'));
const COLORS = ['#ffd166', '#7cc6ff', '#a6e07a', '#ff8fa3', '#c9a7ff', '#6ee7d6', '#ffad66', '#9fb4ff', '#e6e08a', '#ff9de2'];
const sigs = [];
const add = (group, name, series, span) => { if (!span) series = series.filter(([, v], i) => i === 0 || v !== series[i - 1][1]);
  const s = {group, name, series, span, on: true, color: COLORS[sigs.length % COLORS.length]};
  s.kind = series.every(([, v]) => num(v) !== null) ? 'num' : series.every(([, v]) => /^(true|false)$/.test(v)) ? 'bool' : 'enum'; sigs.push(s); return s; };
const ins = {}; for (const [t, n, v] of D.inputs) (ins[n] = ins[n] || []).push([t, v]);
// outputs first (what the scenario checks), then states, then stimulus; a stimulus that never changes starts hidden
for (const n of Object.keys(D.samples).sort()) add('Outputs', n, D.samples[n], false);
for (const m of Object.keys(D.states)) add('States', m, D.states[m].map(([a, b, s]) => [a, s]), true);
for (const n of Object.keys(ins).sort()) { const s = add('Stimulus', n, ins[n], false); if (new Set(ins[n].map(x => x[1])).size < 2) s.on = false; }
let v0 = 0, v1 = D.end, c1 = null;
const at = (s, t) => { let v = null; for (const [t0, w] of s.series) { if (t0 <= t + 1e-9) v = w; else break; } return v; };
function list() {
  const cur = c1 === null ? null : [...D.steps].reverse().find(s => s.t <= c1 + 1e-9);
  let h = cur ? `<h3><span>Step at cursor</span></h3><div style="padding:2px 12px 6px;font-size:12px;color:#cfe0ff">S${D.steps.indexOf(cur) + 1} · ${esc(stepWhy(cur))}</div>` : '', g = null;
  ordered().forEach(s => { const i = sigs.indexOf(s);
    if (s.group === 'Stimulus' && sq && !s.name.toLowerCase().includes(sq.toLowerCase())) return;
    if (s.group !== g) { g = s.group; h += `<h3><span>${g}${g === 'Stimulus' ? `<button class="find ${findOpen ? 'on' : ''}" id="find" title="Search the stimulus signals">&#128269;</button>` : ''}</span><span class="chd" style="color:#ffd166">${c1 === null ? '' : '@ ' + fmt(c1) + ' s'}</span></h3>`;
      if (g === 'Stimulus' && findOpen) h += `<input id="sq" placeholder="search a signal…" value="${esc(sq)}">`; }
    h += `<div class="sig ${s.on ? '' : 'off'}" data-i="${i}" draggable="true" title="${esc(s.name)}: click to hide or show, drag to move"><span class="grip">⋮⋮</span><span class="sw" style="background:${s.color}"></span><span class="n">${esc(s.name)}</span><span class="c c1" title="value at the cursor">${c1 === null ? '' : esc(short(at(s, c1)))}</span></div>`; });
  if (!g || (sq && g !== 'Stimulus' && sigs.some(s => s.group === 'Stimulus'))) {
    if (!h.includes('id="find"')) h += `<h3><span>Stimulus<button class="find on" id="find" title="Search the stimulus signals">&#128269;</button></span></h3><input id="sq" placeholder="search a signal…" value="${esc(sq)}"><div style="padding:2px 12px;color:#8a929c;font-size:12px">no match</div>`; }
  const focused = document.activeElement && document.activeElement.id === 'sq';
  $('#list').innerHTML = h;
  if ($('#find')) $('#find').onclick = e => { e.stopPropagation(); findOpen = !findOpen; if (!findOpen) sq = ''; list(); if (findOpen) $('#sq').focus(); };
  if ($('#sq')) { $('#sq').oninput = e => { sq = e.target.value; list(); }; $('#sq').onclick = e => e.stopPropagation();
    if (focused) { const q = $('#sq'); q.focus(); q.setSelectionRange(q.value.length, q.value.length); } }
  document.querySelectorAll('.sig').forEach(d => {
    d.onclick = () => { const s = sigs[+d.dataset.i]; s.on = !s.on; draw(); };
    d.ondragstart = e => { dragSig = sigs[+d.dataset.i]; d.classList.add('drag'); e.dataTransfer.effectAllowed = 'move'; };
    d.ondragend = () => { dragSig = null; draw(); };
    d.ondragover = e => { const s = sigs[+d.dataset.i]; if (!dragSig || s === dragSig || s.group !== dragSig.group) return; e.preventDefault();
      const below = e.offsetY > d.clientHeight / 2; d.classList.toggle('over-b', below); d.classList.toggle('over-a', !below); };
    d.ondragleave = () => d.classList.remove('over-a', 'over-b');
    d.ondrop = e => { e.preventDefault(); const s = sigs[+d.dataset.i]; if (!dragSig || s === dragSig) return;
      const below = e.offsetY > d.clientHeight / 2; sigs.splice(sigs.indexOf(dragSig), 1);
      sigs.splice(sigs.indexOf(s) + (below ? 1 : 0), 0, dragSig); if (dragSig.on !== s.on) dragSig.on = s.on; dragSig = null; logKey = ''; draw(); };
  });
}
// each group keeps its order; within a group the shown signals come first, the hidden ones below them
let dragSig = null, findOpen = false, sq = '';
function ordered() { const gs = [...new Set(sigs.map(s => s.group))];
  return gs.flatMap(g => [...sigs.filter(s => s.group === g && s.on), ...sigs.filter(s => s.group === g && !s.on)]); }
const NS = 'http://www.w3.org/2000/svg', svg = $('#svg');
const el = (n, a, p) => { const e = document.createElementNS(NS, n); for (const k in a) e.setAttribute(k, a[k]); (p || svg).appendChild(e); return e; };
const L = 8; let W = 800; const x = t => L + (t - v0) / (v1 - v0) * W;
function draw() {
  list(); svg.innerHTML = '';
  W = Math.max(400, $('#plotwrap').clientWidth - 24); const H = 44, SH = 40, top = 26 + SH; let y = top;
  svg.setAttribute('width', W + 20);
  const step = [0.001, 0.002, 0.005, 0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10].find(s => (v1 - v0) / s <= 12) || 20;
  const on = ordered().filter(s => s.on), h = top + on.length * H + 30; svg.setAttribute('height', h);
  for (let k = Math.ceil(v0 / step); k * step <= v1 + 1e-9; k++) { const t = k * step; el('line', {x1: x(t), x2: x(t), y1: top - 6, y2: h - 22, stroke: '#2a2e35'}); el('text', {x: x(t), y: 14, fill: '#8a929c', 'font-size': 11, 'text-anchor': 'middle'}).textContent = +t.toFixed(3) + ' s'; }
  const clip = el('clipPath', {id: 'c'}); el('rect', {x: L, y: 0, width: W, height: h}, clip);
  const G = el('g', {'clip-path': 'url(#c)'});
  // the steps of the scenario, each a block from its time to the next, with its why
  D.steps.forEach((s, i) => { const a = s.t, b = i + 1 < D.steps.length ? D.steps[i + 1].t : D.end, xa = x(a), xb = x(b);
    const ok = D.rows.filter(r => r.t === s.t).every(r => r.ok), g = el('g', {style: 'cursor:pointer'}, G);
    if (i === selStep) el('rect', {x: xa, y: 20, width: Math.max(1, xb - xa), height: h - 40, fill: '#ffd16612', stroke: '#ffd166', 'stroke-width': 1}, G);
    g.addEventListener('click', ev => { ev.stopPropagation(); pick(i === selStep ? null : i); });
    g.addEventListener('mouseup', ev => ev.stopPropagation());
    el('rect', {x: xa + 1, y: 24, width: Math.max(1, xb - xa - 2), height: SH - 8, rx: 3, fill: i === selStep ? '#6b5410' : '#263247', stroke: ok ? '#3b4f72' : '#ff5a4e'}, g);
    el('line', {x1: xa, x2: xa, y1: 24, y2: h - 22, stroke: '#3b4f72', 'stroke-dasharray': '4 3'}, g);
    const label = `S${i + 1} ${stepWhy(s)}`, fit = Math.floor((xb - xa - 12) / 6.6);
    if (fit > 3) el('text', {x: xa + 6, y: 24 + SH / 2, fill: '#cfe0ff', 'font-size': 11, 'font-family': 'Segoe UI,sans-serif'}, g).textContent = label.length > fit ? label.slice(0, fit - 1) + '…' : label;
    el('title', {}, g).textContent = label; });
  for (const s of on) {
    el('line', {x1: L, x2: L + W, y1: y + H - 4, y2: y + H - 4, stroke: '#262a31'}, G);
    const seg = s.series.map(([t0, v], i) => [t0, i + 1 < s.series.length ? s.series[i + 1][0] : (s.span ? D.states[s.name][i][1] : D.end), v]);
    if (s.kind === 'num') {
      const vs = seg.map(r => num(r[2])), lo = Math.min(...vs), hi = Math.max(...vs), sp = hi - lo || 1, Y = v => y + H - 10 - (H - 20) * (v - lo) / sp;
      let d = ''; seg.forEach(([a, b, v], i) => d += (i ? 'L' : 'M') + x(a) + ' ' + Y(num(v)) + 'L' + x(b) + ' ' + Y(num(v)));
      el('path', {d, fill: 'none', stroke: s.color, 'stroke-width': 1.6}, G);
      el('text', {x: L + W - 2, y: y + 10, fill: '#6d7580', 'font-size': 10, 'text-anchor': 'end'}, G).textContent = lo === hi ? `${lo}` : `${lo} … ${hi}`;
    } else if (s.kind === 'bool') {
      let d = ''; seg.forEach(([a, b, v], i) => { const yy = v === 'true' ? y + 8 : y + H - 10; d += (i ? 'L' : 'M') + x(a) + ' ' + yy + 'L' + x(b) + ' ' + yy; });
      el('path', {d, fill: 'none', stroke: s.color, 'stroke-width': 1.6}, G);
    } else {
      for (const [a, b, v] of seg) { const xa = x(a), xb = x(b); if (xb < L || xa > L + W) continue; const m = Math.min(4, (xb - xa) / 2);
        el('path', {d: `M${xa} ${y + H / 2 - 2}L${xa + m} ${y + 8}L${xb - m} ${y + 8}L${xb} ${y + H / 2 - 2}L${xb - m} ${y + H - 12}L${xa + m} ${y + H - 12}Z`, fill: s.color + '22', stroke: s.color, 'stroke-width': 1}, G);
        const xs = Math.max(L, xa), xe = Math.min(L + W, xb);
        if (xe - xs > 7 * short(v).length + 10) el('text', {x: xs + 8, y: y + H / 2 + 2, fill: s.color, 'font-size': 11}, G).textContent = short(v); }
    }
    s.y = y; y += H;
  }
  for (const r of D.rows) { const s = on.find(q => q.name === r.name); if (!s) continue; const xx = x(r.at); if (xx < L || xx > L + W) continue;
    const g = el('g', {}); el('path', {d: `M${xx - 5} ${h - 8}L${xx + 5} ${h - 8}L${xx} ${h - 17}Z`, fill: r.ok ? '#2fbf71' : '#ff5a4e'}, g);
    el('line', {x1: xx, x2: xx, y1: s.y + 4, y2: s.y + H - 6, stroke: r.ok ? '#2fbf71' : '#ff5a4e', 'stroke-dasharray': '2 2'}, g);
    el('title', {}, g).textContent = `row t=${r.t}: ${r.name} ${r.expect} → ${r.got} (${r.ok ? 'pass' : 'FAIL'})`; }
  for (const [c, col] of [[c1, '#ffd166']]) if (c !== null && x(c) >= L && x(c) <= L + W) el('line', {x1: x(c), x2: x(c), y1: top - 8, y2: h - 20, stroke: col, 'stroke-width': 1.3});
  log();
  $('#meas').innerHTML = `<span style="color:#ffd166">Cursor ${c1 === null ? '— (click the plot)' : fmt(c1) + ' s'}</span><span style="color:#8a929c">view ${fmt(v0)} … ${fmt(v1)} s</span>`;
}
const tOf = e => v0 + (e.clientX - svg.getBoundingClientRect().left - L) / W * (v1 - v0);
let drag = null;
svg.onmousedown = e => drag = {x: e.clientX, a: v0, b: v1, moved: false};
window.onmousemove = e => { if (!drag) return; const dx = e.clientX - drag.x; if (Math.abs(dx) > 3) drag.moved = true; if (!drag.moved) return;
  const span = drag.b - drag.a; v0 = Math.min(Math.max(0, drag.a - dx / W * span), D.end - span); v1 = v0 + span; draw(); };
window.onmouseup = e => { if (drag && !drag.moved && e.target.closest && e.target.closest('svg')) { const t = Math.max(0, Math.min(D.end, tOf(e))); c1 = t; draw(); } drag = null; };
svg.onwheel = e => { e.preventDefault(); const t = tOf(e), k = e.deltaY > 0 ? 1.25 : 0.8; v0 = Math.max(0, t - (t - v0) * k); v1 = Math.min(D.end, t + (v1 - t) * k); if (v1 - v0 < 0.005) v1 = v0 + 0.005; draw(); };
svg.ondblclick = () => { v0 = 0; v1 = D.end; draw(); };
// the trace log: every event of the shown signals; cursor 1 walks it like a trace window
const STEPROWS = D.steps.map((s, i) => ({t: s.t, kind: 'step', i, name: '', why: stepWhy(s), checks: D.rows.filter(r => r.t === s.t)}));
const LOG = [...STEPROWS, ...D.events].sort((a, b) => a.t - b.t || (a.kind === 'step' ? -1 : b.kind === 'step' ? 1 : 0));
const shownEv = () => { const on = new Set(sigs.filter(s => s.on).map(s => s.name)); return LOG.filter(e => e.kind === 'step' || on.has(e.name)); };
const KIND = {in: 'Tx stimulus', state: 'St state', out: 'Rx output'};
let logKey = '', selStep = null;
const collapsed = new Set();
$('#stepsel').innerHTML = '<option value="">All steps</option>' + D.steps.map((s, i) => `<option value="${i}">S${i + 1} · t=${s.t} s · ${esc(stepWhy(s))}</option>`).join('');
$('#stepsel').onchange = e => pick(e.target.value === '' ? null : +e.target.value);
function pick(i) {
  selStep = i; $('#stepsel').value = i === null ? '' : String(i);
  if (i === null) { v0 = 0; v1 = D.end; }
  else { const a = D.steps[i].t, b = i + 1 < D.steps.length ? D.steps[i + 1].t : D.end, pad = (b - a) * 0.08;
    v0 = Math.max(0, a - pad); v1 = Math.min(D.end, b + pad); c1 = a; }
  draw();
}
function log() {
  const ev = shownEv(), key = sigs.map(s => s.on ? 1 : 0).join('') + '|' + c1 + '|' + selStep + '|' + [...collapsed].join(',');
  if (key === logKey) return; logKey = key;
  let cur = -1; if (c1 !== null) ev.forEach((e, i) => { if (e.kind !== 'step' && e.t <= c1 + 1e-9) cur = i; });
  // a collapsed step hides its events; the step row then carries the cursor mark when the cursor is inside it
  const count = {}; let s0 = -1; ev.forEach(e => { if (e.kind === 'step') s0 = e.i; else count[s0] = (count[s0] || 0) + 1; });
  const curStep = (() => { let k = -1; ev.forEach((e, i) => { if (e.kind === 'step' && i <= cur) k = e.i; }); return k; })();
  let h = '<table><tr><th>Time [s]</th><th>Δt [s]</th><th>Type</th><th>Signal</th><th>Value</th><th>Previous / expected<span style="float:right"><button class="all" data-all="1" title="Collapse every step">collapse all</button><button class="all" data-all="0" title="Expand every step">expand all</button></span></th></tr>', prev = null, si = -1;
  ev.forEach((e, i) => {
    if (e.kind === 'step') { const ok = e.checks.every(r => r.ok), shut = collapsed.has(e.i); si = e.i;
      h += `<tr class="k-step${e.i === selStep ? ' selstep' : ''}${shut && e.i === curStep ? ' cur' : ''}" data-t="${e.t}" data-step="${e.i}" ${shut && e.i === curStep ? 'id="cur"' : ''}><td class="t"><span class="tog" data-tog="${e.i}" title="${shut ? 'Expand' : 'Collapse'} this step">${shut ? '▸' : '▾'}</span>${(+e.t).toFixed(6)}</td><td colspan="5">Step ${e.i + 1} · ${esc(e.why)}${e.checks.length ? (ok ? ' · pass' : ' · FAIL') : ''}${shut ? ` <span class="n">(${count[e.i] || 0} events hidden)</span>` : ''}</td></tr>`; return; }
    if (collapsed.has(si)) return;
    const dt = prev === null ? '' : (e.t - prev).toFixed(6); prev = e.t;
    const cls = `k-${e.kind}` + (e.kind === 'check' ? (e.ok ? ' ok' : ' ko') : '') + (i === cur ? ' cur' : c1 !== null && e.t > c1 + 1e-9 ? '' : c1 !== null ? ' past' : '');
    const kind = e.kind === 'check' ? (e.ok ? 'Chk PASS' : 'Chk FAIL') : KIND[e.kind];
    const other = e.kind === 'check' ? `expect ${esc(e.expect)} (row t=${e.step})` : esc(short(e.prev));
    h += `<tr class="${cls}" data-t="${e.t}" ${i === cur ? 'id="cur"' : ''}><td class="t">${(+e.t).toFixed(6)}</td><td class="d">${dt}</td><td class="k">${kind}</td><td>${esc(e.name)}</td><td class="v" title="${esc(e.value)}">${esc(short(e.value))}</td><td class="p">${other}</td></tr>`;
  });
  $('#log').innerHTML = h + '</table>';
  const c = document.getElementById('cur'); if (c) c.scrollIntoView({block: 'center'});
}
$('#log').onclick = e => {
  const all = e.target.closest('[data-all]'); if (all) { collapsed.clear(); if (all.dataset.all === '1') D.steps.forEach((s, i) => collapsed.add(i)); draw(); return; }
  const tog = e.target.closest('[data-tog]'); if (tog) { const i = +tog.dataset.tog; collapsed.has(i) ? collapsed.delete(i) : collapsed.add(i); draw(); return; }
  const tr = e.target.closest('tr[data-t]'); if (!tr) return; if (tr.dataset.step !== undefined) { pick(+tr.dataset.step); return; } const t = +tr.dataset.t; c1 = t; follow(t); draw(); };
function follow(t) { const span = v1 - v0; if (t < v0 || t > v1) { v0 = Math.max(0, Math.min(D.end - span, t - span / 2)); v1 = v0 + span; } }
window.onkeydown = e => {
  if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return; e.preventDefault();
  const ts = [...new Set(shownEv().filter(x => x.kind !== 'step').map(x => x.t))].sort((a, b) => a - b);
  const now = c1 === null ? -1 : c1;
  const t = e.key === 'ArrowRight' ? ts.find(x => x > now + 1e-9) : [...ts].reverse().find(x => x < now - 1e-9);
  if (t === undefined) return; c1 = t; follow(t); draw();
};
window.onresize = draw; draw();
</script></body></html>
"""

STYLES = {'report': REPORT, 'trace': TRACE, 'scope': SCOPE, 'lanes': LANES}


def events(inputs, states, samples, rows):
    """Every change, in time order: stimulus (in), state entries, output changes, checks."""
    ev, last, none = [], {}, object()
    for t, n, v in sorted(inputs, key=lambda e: (e[0], e[1])):
        if last.get(n, none) != v:
            ev.append(dict(t=t, kind='in', src='scenario', name=n, value=v, prev=last.get(n)))
            last[n] = v
    for m, spans in states.items():
        prev = None
        for a, b, s in spans:
            if s != prev:
                ev.append(dict(t=a, kind='state', src=m.split('.')[0], name=m, value=s, prev=prev))
                prev = s
    for n, s in samples.items():
        prev = None
        for t, v in s:
            if v != prev:
                ev.append(dict(t=t, kind='out', src='chain', name=n, value=v, prev=prev))
                prev = v
    for t, n, v, got, ok, at in rows:
        ev.append(dict(t=at, kind='check', src='scenario', name=n, value=got,
                       expect=(v if v[:1] in '<>!' else f'= {v}'), ok=ok, step=t))
    order = {'in': 0, 'state': 1, 'out': 2, 'check': 3}
    return sorted(ev, key=lambda e: (round(e['t'], 9), order[e['kind']], e['name']))


def write_html(path, *, title, model, level, entry, rows, samples, inputs, states, findings, errors,
               style='report', description='', partial='', init=None, transport=(), steps=(), use_case='', starts_from='', others=()):
    if style not in STYLES:
        raise ValueError(f'unknown viewer style {style}: {", ".join(STYLES)}')
    end = max([r[5] for r in rows] + [t for s in samples.values() for t, _ in s] + [t for t, _, _ in inputs] + [0.5])
    data = dict(
        title=html.escape(title), description=description, model=model, level=level,
        use_case=use_case, starts_from=starts_from, page=Path(path).name, others=[[t, f] for t, f in others],
        entry=entry, partial=partial,
        end=round(end, 6), init=[[k, v] for k, v in (init or {}).items()],
        transport=[[s, f, d, p] for s, f, d, p in transport],
        steps=[dict(t=s['t'], send=[[n, v] for n, v in s['send']], why=s.get('why', '')) for s in steps],
        rows=[dict(t=t, name=n, expect=(v if v[:1] in '<>!' else f'= {v}'), got=got, ok=ok, at=at)
              for t, n, v, got, ok, at in rows],
        samples={n: [[t, v] for t, v in s] for n, s in samples.items()},
        inputs=[[t, n, v] for t, n, v in inputs],
        states={m: [[a, b, s] for a, b, s in spans] for m, spans in states.items()},
        events=events(inputs, states, samples, rows),
        findings=findings, errors=[e.strip()[:300] for e in errors[:10]])
    payload = json.dumps(data, ensure_ascii=False).replace('</', '<\\/')
    page = STYLES[style].replace('__HELPERS__', HELPERS)
    Path(path).write_text(page.replace('__TITLE__', html.escape(title)).replace('__DATA__', payload), encoding='utf-8')
