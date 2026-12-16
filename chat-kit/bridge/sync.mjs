// Live sync between a .sysml file and its SysON project, as element deltas (ARCHITECTURE.md, Live sync).
// File to SysON: diff the outline of the last synced text with the new one, by qualified name, and apply
// renames, deletions, replacements and insertions to SysON by element id.
const SYSON = (process.env.SYSON_URL || 'http://localhost:8081').replace(/\/$/, '');
const HEADERS = { 'Content-Type': 'application/json', 'X-XSRF-TOKEN': 'sync', Cookie: 'XSRF-TOKEN=sync' };

// ---------- SysON access ----------
export async function gql(query, variables) {
  const r = await fetch(SYSON + '/api/graphql', { method: 'POST', headers: HEADERS, body: JSON.stringify({ query, variables }) });
  const out = await r.json();
  if (out.errors?.length) throw new Error(out.errors.map((e) => e.message).join('; '));
  return out.data;
}

export async function index(ec) {
  const d = await gql('query i($e:ID!){viewer{editingContext(editingContextId:$e){chatSyncIndex{id kind name qualifiedName ownerId signature}}}}', { e: ec });
  return d.viewer.editingContext.chatSyncIndex;
}

// The light form, for polling: enough to tell whether anything changed.
export async function quickIndex(ec) {
  const d = await gql('query i($e:ID!){viewer{editingContext(editingContextId:$e){chatSyncIndex{id ownerId signature}}}}', { e: ec });
  return d.viewer.editingContext.chatSyncIndex;
}
export const sameState = (full, quick) => full.length === quick.length && quick.every((q, i) => full[i].id === q.id && full[i].ownerId === q.ownerId && full[i].signature === q.signature);

export async function elementText(ec, id) {
  const d = await gql('query t($e:ID!,$i:ID!){viewer{editingContext(editingContextId:$e){chatSyncText(elementId:$i)}}}', { e: ec, i: id });
  return d.viewer.editingContext.chatSyncText;
}

const projectOf = new Map();
async function projectId(ec) {
  if (projectOf.has(ec)) return projectOf.get(ec);
  const projects = await (await fetch(SYSON + '/api/rest/projects')).json();
  for (const p of projects) {
    const d = await gql('query p($p:ID!){viewer{project(projectId:$p){currentEditingContext{id}}}}', { p: p['@id'] });
    projectOf.set(d.viewer.project?.currentEditingContext?.id, p['@id']);
  }
  if (!projectOf.has(ec)) throw new Error(`no SysON project for editing context ${ec}`);
  return projectOf.get(ec);
}

async function commit(ec, change) {
  const p = await projectId(ec);
  const r = await fetch(`${SYSON}/api/rest/projects/${p}/commits`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ '@type': 'Commit', change: [change] }) });
  if (!r.ok) throw new Error(`commit ${r.status}: ${(await r.text()).slice(0, 300)}`);
}
const deleteElement = (ec, id) => commit(ec, { '@type': 'DataVersion', identity: { '@type': 'DataIdentity', '@id': id } });
const renameElement = (ec, id, kind, name) => commit(ec, { '@type': 'DataVersion', identity: { '@type': 'DataIdentity', '@id': id }, payload: { '@type': kind, declaredName: name } });

async function insertText(ec, parentId, text) {
  const d = await gql('mutation m($i:InsertTextualSysMLv2Input!){insertTextualSysMLv2(input:$i){__typename ... on ErrorPayload{messages{body}}}}',
    { i: { id: crypto.randomUUID(), editingContextId: ec, objectId: parentId, textualContent: text } });
  const p = d.insertTextualSysMLv2;
  if (p.__typename === 'ErrorPayload') throw new Error(p.messages.map((m) => m.body).join('; '));
}

// ---------- the file's outline ----------
const quote = (n) => (/^[A-Za-z_][A-Za-z0-9_]*$/.test(n) ? n : `'${n.replace(/\\/g, '\\\\').replace(/'/g, "\\'")}'`);

// The named elements of a text, by qualified name: name, parent, [start, end) offsets, children.
export async function outline(mcp, file, text) {
  await mcp.call('open_document', { path: file, text });
  const { symbols } = await mcp.call('document_symbols', { path: file });
  const lineStart = [0];
  for (let i = 0; i < text.length; i++) if (text[i] === '\n') lineStart.push(i + 1);
  const at = (p) => lineStart[p.line - 1] + p.column - 1;
  const nodes = new Map();
  const walk = (list, parentQn) => {
    for (const s of list || []) {
      const qn = parentQn ? `${parentQn}::${quote(s.name)}` : quote(s.name);
      if (nodes.has(qn)) { nodes.get(qn).ambiguous = true; continue; }
      const n = { qn, name: s.name, parentQn, start: at(s.range.start), end: at(s.range.end), children: [] };
      nodes.set(qn, n);
      nodes.get(parentQn)?.children.push(qn);
      walk(s.children, qn);
    }
  };
  walk(symbols, '');
  return { text, nodes };
}

// The element's text with each named child replaced by a marker: what belongs to the element itself.
function ownText(o, n) {
  let out = '', pos = n.start;
  for (const c of n.children.map((q) => o.nodes.get(q)).sort((a, b) => a.start - b.start)) {
    out += o.text.slice(pos, c.start) + ' '; pos = c.end;
  }
  return (out + o.text.slice(pos, n.end)).replace(/\s+/g, ' ').trim();
}
const DOC = /\bdoc\b\s*(\/\*[\s\S]*?\*\/)/g;
const withoutDocs = (t) => t.replace(DOC, 'doc');
const docsOf = (t) => [...t.matchAll(DOC)].map((m) => m[0]);
const sliceOf = (o, n) => o.text.slice(n.start, n.end);
const esc = (t) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// The operations that turn the old outline into the new one.
export function diff(a, b) {
  const ops = [];
  const renamed = new Map();   // old qn -> new qn, for renamed elements and everything under them
  // Renames: under the same parent, one removed and one added element whose own text differs only by the name.
  for (const [qn, nb] of b.nodes) {
    if (a.nodes.has(qn) || !(nb.parentQn === '' || a.nodes.has(nb.parentQn))) continue;
    const pa = nb.parentQn === '' ? [...a.nodes.values()].filter((n) => n.parentQn === '') : a.nodes.get(nb.parentQn).children.map((q) => a.nodes.get(q));
    const target = ownText(b, nb);
    const match = pa.find((na) => !b.nodes.has(na.qn) && !renamed.has(na.qn) && ownText(a, na).replace(new RegExp(`\\b${na.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`), nb.name) === target);
    if (match) {
      ops.push({ op: 'rename', qn: match.qn, newName: nb.name });
      for (const q of a.nodes.keys()) if (q === match.qn || q.startsWith(match.qn + '::')) renamed.set(q, qn + q.slice(match.qn.length));
    }
  }
  const renames = ops.map((o) => [a.nodes.get(o.qn).name, o.newName]);
  const oldQn = new Map([...a.nodes.keys()].map((q) => [renamed.get(q) || q, q]));   // new-side qn -> old qn
  const covered = (qn, set) => { for (let p = qn; p; p = b.nodes.get(p)?.parentQn ?? a.nodes.get(p)?.parentQn) if (set.has(p)) return true; return false; };
  const replaced = new Set();
  // Changes inside an element that both sides have.
  for (const [qn, nb] of b.nodes) {
    const na = a.nodes.get(oldQn.get(qn));
    if (!na) continue;
    const ta = ownText(a, na), tb = ownText(b, nb);
    // References follow a rename in SysON (same id): read the old text with the new names.
    const ta2 = renames.reduce((t, [from, to]) => t.replace(new RegExp(`(?<![\\w'])${esc(from)}(?![\\w'])`, 'g'), to), ta);
    if (ta2 === tb) continue;
    if (withoutDocs(ta2) === withoutDocs(tb)) ops.push({ op: 'docs', qn, docs: docsOf(tb) });
    else { ops.push({ op: 'replace', qn, oldQn: oldQn.get(qn), parentQn: nb.parentQn, text: sliceOf(b, nb) }); replaced.add(qn); }
  }
  const newQn = new Set(b.nodes.keys());
  for (const [q, na] of a.nodes) {
    const now = renamed.get(q) || q;
    if (newQn.has(now)) continue;
    const parentNow = na.parentQn ? (renamed.get(na.parentQn) || na.parentQn) : '';
    if (parentNow === '' || (b.nodes.has(parentNow) && oldQn.has(parentNow))) if (!covered(parentNow, replaced)) ops.push({ op: 'delete', qn: q });
  }
  for (const [qn, nb] of b.nodes) {
    if (oldQn.has(qn)) continue;
    if ((nb.parentQn === '' || oldQn.has(nb.parentQn)) && !covered(nb.parentQn, replaced) && !ops.some((o) => o.op === 'rename' && renamed.get(o.qn) === qn))
      ops.push({ op: 'insert', parentQn: nb.parentQn, text: sliceOf(b, nb) });
  }
  const order = { rename: 0, delete: 1, docs: 2, replace: 3, insert: 4 };
  return ops.sort((x, y) => order[x.op] - order[y.op]);
}

// ---------- applying to SysON ----------
function byQn(entries) {
  const m = new Map(), roots = [];
  for (const e of entries) {
    if (!e.ownerId) roots.push(e);
    if (e.qualifiedName && e.name) m.set(e.qualifiedName, m.has(e.qualifiedName) ? null : e);
  }
  return { m, root: roots[0] };
}

// Applies the operations; returns { done: [...], skipped: [{op, why}] }. log(line) reports progress.
export async function apply(ec, ops, log = () => {}) {
  const done = [], skipped = [];
  let idx = byQn(await index(ec));
  const find = (qn) => (qn === '' ? idx.root : idx.m.get(qn));
  for (const o of ops) {
    try {
      if (o.op === 'rename') {
        const e = find(o.qn); if (!e) throw new Error('not in SysON');
        await renameElement(ec, e.id, e.kind, o.newName);
        idx = byQn(await index(ec));
      } else if (o.op === 'delete') {
        const e = find(o.qn); if (!e) throw new Error('not in SysON');
        await deleteElement(ec, e.id);
      } else if (o.op === 'docs') {
        const e = find(o.qn); if (!e) throw new Error('not in SysON');
        const entries = await index(ec);
        for (const d of entries.filter((x) => x.ownerId && x.kind === 'Documentation')) {
          const membership = entries.find((x) => x.id === d.ownerId);
          if (d.ownerId === e.id || membership?.ownerId === e.id) await deleteElement(ec, d.id);
        }
        for (const t of o.docs) await insertText(ec, e.id, t);
      } else if (o.op === 'replace') {
        const e = find(o.oldQn) || find(o.qn); const p = find(o.parentQn);
        if (!e || !p) throw new Error('not in SysON');
        if (/Definition$/.test(e.kind)) throw new Error(`a ${e.kind} changed: replacing it would untype its usages`);
        await deleteElement(ec, e.id);
        await insertText(ec, p.id, o.text);
      } else if (o.op === 'insert') {
        const p = find(o.parentQn); if (!p) throw new Error(`parent ${o.parentQn || '(root)'} not in SysON`);
        await insertText(ec, p.id, o.text);
      }
      done.push(o); log(`${o.op} ${o.qn || o.parentQn + '::…'}`);
    } catch (err) { skipped.push({ op: o, why: err.message }); log(`skipped ${o.op} ${o.qn || o.parentQn}: ${err.message}`); }
  }
  return { done, skipped };
}

// ---------- SysON to the file ----------
// The changes made in SysON since the last snapshot, as named-element operations. Unnamed elements (memberships,
// typings, docs, expressions) count as a change of their nearest named owner.
export function changesSince(prev, now) {
  const P = new Map(prev.map((e) => [e.id, e])), N = new Map(now.map((e) => [e.id, e]));
  const named = (m, id) => { for (let e = m.get(id); e; e = m.get(e.ownerId)) if (e.name && e.qualifiedName) return e; return null; };
  const renames = [], deletes = [], inserts = [], touched = new Map();
  // Memberships that only carry a named element added or removed: they are part of that insert or delete.
  const carriers = new Set([...now.filter((e) => e.name && !P.has(e.id)).map((e) => e.ownerId), ...prev.filter((e) => e.name && !N.has(e.id)).map((e) => e.ownerId)]);
  for (const [id, e] of N) {
    const p = P.get(id);
    if (!p) {
      if (e.name && e.qualifiedName) { const owner = named(N, e.ownerId); if (owner && P.has(owner.id)) inserts.push({ id, ownerQn: owner.qualifiedName, qn: e.qualifiedName }); }
      else if (!carriers.has(id)) { const owner = named(N, e.ownerId); if (owner && P.has(owner.id)) touched.set(owner.id, owner); }
    } else if (p.name !== e.name && p.name && e.name) renames.push({ id, qn: p.qualifiedName, newName: e.name });
    else if (p.signature !== e.signature || p.ownerId !== e.ownerId) { const t = named(N, id); if (t && P.has(t.id)) touched.set(t.id, t); }
  }
  for (const [id, p] of P) {
    if (N.has(id)) continue;
    if (p.name && p.qualifiedName) { if (N.has(named(P, p.ownerId)?.id)) deletes.push({ id, qn: p.qualifiedName }); }
    else if (!carriers.has(id)) { const t = named(N, p.ownerId); if (t && P.has(t.id)) touched.set(t.id, t); }
  }
  // An element inserted or deleted here also shows as touched owners: keep only touches not explained by those.
  const inside = (qn, list) => list.some((x) => qn === x.qn || qn.startsWith(x.qn + '::'));
  const insertedIds = new Set(inserts.map((x) => x.id));
  const replaces = [...touched.values()].filter((t) => !insertedIds.has(t.id) && !inside(t.qualifiedName, inserts) && !inserts.some((x) => x.ownerQn === t.qualifiedName && t.kind.endsWith('Membership')))
    .map((t) => ({ id: t.id, qn: t.qualifiedName }));
  // Keep only the outermost of nested inserts and replaces.
  const outer = (list) => list.filter((x) => !list.some((y) => y !== x && x.qn.startsWith(y.qn + '::')));
  return { renames, deletes, inserts: outer(inserts), replaces: outer(replaces).filter((r) => !inside(r.qn, inserts)) };
}

// Writes SysON's changes into the file. Returns the list of what was written.
// tr(qn): the name the file uses for what SysON knew as qn (after a conflicting rename in the file, see the bridge).
export async function writeToFile(mcp, doc, ec, ch, tr = (q) => q) {
  const written = [], failed = [];
  const ops = [...ch.renames.map((r) => ({ id: r.id, kind: 'rename', target: tr(r.qn), newName: r.newName })), ...ch.deletes.map((d) => ({ id: d.id, kind: 'delete', target: tr(d.qn) }))];
  const fsm = await import('node:fs');
  for (const op of ops) {
    // The server edits what it has parsed: hold the file's current text open first, so it is parsed and current.
    await mcp.call('open_document', { path: doc, text: fsm.readFileSync(doc, 'utf8') });
    try {
      const { id, ...operation } = op;
      const r = await mcp.call('apply_model_edit', { path: doc, operations: [operation], apply: true });
      if (r.refused?.length) throw new Error(JSON.stringify(r.refused[0]).slice(0, 200));
      written.push(`${op.kind} ${op.target}${op.newName ? ' → ' + op.newName : ''}`);
    } catch (e) { failed.push({ id: op.id, why: `${op.kind} ${op.target}: ${e.message}` }); }
    await mcp.call('close_document', { path: doc }).catch(() => {});
  }
  const fs = await import('node:fs');
  for (const x of [...ch.replaces, ...ch.inserts]) {
   try {
    const text = await elementText(ec, x.id);
    if (!text) throw new Error(`no text for ${x.qn}`);
    const cur = fs.readFileSync(doc, 'utf8');
    const o = await outline(mcp, doc, cur);
    await mcp.call('close_document', { path: doc }).catch(() => {});
    const indentAt = (pos) => cur.slice(cur.lastIndexOf('\n', pos - 1) + 1, pos).match(/^\s*/)[0];
    let next;
    if (x.ownerQn === undefined) {   // replace the element's text
      const n = o.nodes.get(tr(x.qn)); if (!n) throw new Error(`${tr(x.qn)} not in the file`);
      const ind = indentAt(n.start);
      next = cur.slice(0, n.start) + text.trim().split('\n').join('\n' + ind) + cur.slice(n.end);
      written.push(`update ${x.qn}`);
    } else {                         // insert into the owner's body
      const n = o.nodes.get(tr(x.ownerQn)); if (!n) throw new Error(`${tr(x.ownerQn)} not in the file`);
      const ind = indentAt(n.start), body = sliceText(cur, n), inner = ind + '    ';
      const lines = text.trim().split('\n').map((l) => inner + l).join('\n');
      if (body.trimEnd().endsWith('}')) { const close = n.start + body.lastIndexOf('}'); next = cur.slice(0, close).trimEnd() + '\n' + lines + '\n' + ind + cur.slice(close); }
      else if (body.trimEnd().endsWith(';')) { const semi = n.start + body.lastIndexOf(';'); next = cur.slice(0, semi) + ' {\n' + lines + '\n' + ind + '}' + cur.slice(semi + 1); }
      else throw new Error(`cannot insert into ${x.ownerQn}`);
      written.push(`add ${x.qn}`);
    }
    fs.writeFileSync(doc, next);
   } catch (e) { failed.push({ id: x.id, why: `${x.ownerQn === undefined ? 'update' : 'add'} ${x.qn}: ${e.message}` }); }
  }
  return { written, failed };
}
const sliceText = (t, n) => t.slice(n.start, n.end);
