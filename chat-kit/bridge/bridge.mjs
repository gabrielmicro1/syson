// Local bridge between the SysON Chat panel and this computer's Claude Code CLI.
// Listens on 127.0.0.1 only and answers only the SysON page given in --origin, so the CLI
// (and its login) stays private to this machine. One `claude -p` stream-json process per
// SysON project; the conversation survives a page reload and a bridge restart (--resume).
//
//   node bridge.mjs --cwd <project folder> [--plugin-dir <plugin>] [--port 8090]
//                   [--origin http://localhost:8081] [--mode plan|ask|auto] [--map <projects.json>]
//
// projects.json (optional): { "<SysON project id>": "<folder>" } to run each project in its own folder.

import http from 'node:http';
import { spawn, execFileSync } from 'node:child_process';
import { createInterface } from 'node:readline';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import crypto from 'node:crypto';
import { bundleEntries, zip } from './bundle.mjs';
import { SysmlMcp } from './sysmlmcp.mjs';
import * as sync from './sync.mjs';

const here = path.dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2);
const opt = (name, dflt) => { const i = args.indexOf('--' + name); return i >= 0 ? args[i + 1] : dflt; };
const flag = (name) => args.includes('--' + name);

const PORT = Number(opt('port', '8090'));
const ORIGINS = opt('origin', 'http://localhost:8081,http://127.0.0.1:8081').split(',');
const CWD = opt('cwd', process.cwd());
const PLUGIN_DIR = opt('plugin-dir', null);
// projects.json: { "<project>": "<folder>" } or { "<project>": { "folder": ..., "task": ... } }. Read again on POST /reload.
const MAP = {};
const TASKS = {};
function readMap() {
  if (!opt('map', null) || !fs.existsSync(opt('map'))) return [];
  const m = JSON.parse(fs.readFileSync(opt('map'), 'utf8').replace(/^﻿/, ''));
  for (const [p, v] of Object.entries(m)) {
    MAP[p] = typeof v === 'string' ? v : v.folder;
    if (typeof v === 'object' && v.task) TASKS[p] = path.resolve(v.task); else delete TASKS[p];
  }
  return Object.keys(m);
}
readMap();
const CLAUDE = opt('claude', 'claude');
// The workspace holds models/<model>/ and tasks/<task>/; the task bundle (prompt, inputs, rubric, scenarios) is optional.
const ROOT = path.resolve(opt('root', path.join(CWD, '..', '..')));
const TASK = opt('task', null) ? path.resolve(opt('task')) : null;   // the task of the main model (--cwd)
// The SysON project of the main model (--cwd). A SysON project that is neither it nor in the map has no model folder:
// its panel gets no Claude (which would work in the main model's folder), only a note on /new-model.
const MAIN = opt('project', null);
const known = (project) => !MAIN || project === MAIN || Boolean(MAP[project]) || !/^[0-9a-f-]{36}$/.test(project);
const taskOf = (project) => (MAP[project] ? TASKS[project] || null : TASK);
const rel = (p) => path.relative(ROOT, p).split(path.sep).join('/');
const STATE = path.join(here, 'sessions.json');
const SYSON_URL = opt('syson', 'http://localhost:8081');
// Only these MCP servers (--strict-mcp-config): the chat sees SysON and OpenSysML, not the other servers of this account.
// OpenSysML's MCP server: --sysml-mcp, else SYSML_MCP, else sysml-mcp on the PATH. The live sync reads it too.
const SYSML_MCP = opt('sysml-mcp', process.env.SYSML_MCP || 'sysml-mcp');
process.env.SYSML_MCP = SYSML_MCP;
const PYTHON = opt('python', process.platform === 'win32' ? 'python' : 'python3');
// One MCP config per SysON project: the SysON MCP server is pinned to that project, so a project id Claude remembers
// from an older turn (a project rebuilt since) cannot send its calls elsewhere.
function mcpConfigFor(project) {
  const file = path.join(here, 'mcp-config', `${project.replace(/[^\w-]/g, '_')}.json`);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify({ mcpServers: {
    syson: { command: PYTHON, args: ['-I', path.join(here, '..', 'mcp', 'syson_mcp.py')], env: { SYSON_URL, SYSON_EDITING_CONTEXT: project } },
    ...(SYSML_MCP ? { sysml: { command: SYSML_MCP, args: [] } } : {}) } }, null, 1));
  return file;
}
const HOSTS = new Set([`127.0.0.1:${PORT}`, `localhost:${PORT}`]);

// Permission modes, chosen per project in the panel (like Claude Code's):
//   plan  the model files (.sysml, .kerml) are read only: a change to them is refused and proposed as a plan.
//         Simulations, pages and other files (outputs/) are asked in the panel (Allow / Deny).
//   ask   reads freely; every edit or other command is asked in the panel (Allow / Deny).
//   auto  everything is allowed: edits, every terminal command, every tool.
// Plan is the bridge's own mode on top of the CLI's default one: the CLI's plan mode refuses every write, pages included.
const READ_TOOLS = ['Bash(node *bundle.mjs*)', 'PowerShell(node *bundle.mjs*)', 'Read', 'Grep', 'Glob', 'Skill', 'Task', 'TodoWrite', 'Bash(python -I *)', 'Bash(git status*)', 'Bash(git diff*)', 'Bash(git log*)', 'mcp__sysml__*', 'mcp__syson__*'];
const MODES = {
  plan: { flags: ['--permission-mode', 'default', '--permission-prompt-tool', 'stdio'], tools: READ_TOOLS.filter((t) => t !== 'Bash(python -I *)') },
  ask: { flags: ['--permission-mode', 'default', '--permission-prompt-tool', 'stdio'], tools: READ_TOOLS },
  auto: { flags: ['--permission-mode', 'acceptEdits', '--permission-prompt-tool', 'stdio'], tools: [...READ_TOOLS, 'Edit', 'Write', 'MultiEdit', 'NotebookEdit', 'Bash', 'WebFetch', 'WebSearch'] },
};
const MODEL_FILE = /\.(sysml|kerml)$/i;
// OpenSysML tools that change a document of the workspace.
const MODEL_TOOLS = /^mcp__sysml__(apply_edits|apply_model_edit|rename|format|update_document|migrate|convert|import_data|import_diagram)$/;
const PLAN_PROMPT = {
  plan: ' PLAN MODE is on: do not change the model files (.sysml, .kerml); such a change is refused. Reading, checks, simulations and pages ' +
    'under outputs/ are allowed once the engineer approves them in the panel. When you have a change to the model, call ExitPlanMode with the plan; ' +
    'the engineer approves it in the panel and the mode changes.',
  ask: '', auto: '',
};
// Files the panel may open are served only with this token, which only the SysON page receives (in the history event).
const FILE_TOKEN = crypto.randomBytes(16).toString('hex');
const TYPES = { '.html': 'text/html', '.htm': 'text/html', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg',
  '.gif': 'image/gif', '.pdf': 'application/pdf', '.json': 'application/json', '.csv': 'text/csv', '.txt': 'text/plain', '.md': 'text/plain',
  '.sysml': 'text/plain', '.kerml': 'text/plain', '.dot': 'text/plain', '.log': 'text/plain' };

/** The absolute path of a file inside the model folder, or null when the path leaves it. */
function inside(cwd, rel) {
  const full = path.resolve(cwd, String(rel || ''));
  const root = path.resolve(cwd) + path.sep;
  return full.startsWith(root) ? full : null;
}

const DEFAULT_MODE = MODES[opt('mode', 'ask')] ? opt('mode', 'ask') : 'ask';

// Every turn that changed the model or task folder ends in a git commit, so any change of the chat can be seen and undone.
function git(cwd, ...args) {
  return execFileSync('git', args, { cwd, encoding: 'utf8', windowsHide: true }).trim();
}
function commitTurn(s, cwd) {
  for (const dir of [cwd, taskOf(s.id)].filter((d) => d && fs.existsSync(path.join(d, '.git')))) {
    try {
      git(dir, 'add', '-A');
      const files = git(dir, 'diff', '--cached', '--name-only').split('\n').filter(Boolean);
      if (!files.length) continue;
      const title = (s.lastUser || 'chat turn').split('\n')[0].slice(0, 72);
      git(dir, '-c', 'user.name=SysON chat', '-c', 'user.email=syson-chat@localhost', 'commit', '-q', '-m', `chat: ${title}`);
      emit(s, { kind: 'commit', sha: git(dir, 'rev-parse', '--short', 'HEAD'), files: files.map((f) => rel(path.join(dir, f))) });
      if (dir === cwd) { const models = files.filter((f) => /\.(sysml|kerml)$/i.test(f)); if (models.length) syncToSysON(s, dir, models); }
    } catch (e) {
      emit(s, { kind: 'error', text: `Could not commit the turn: ${e.message.split('\n')[0]}` });
    }
  }
}

// Live sync, file to SysON: the model files the turn changed are diffed against their previous commit, by qualified
// name, and the differences applied to the SysON project as element changes (sync.mjs). Only for a SysON project.
const SYNC = new Set((opt('sync', '') || '').split(',').filter(Boolean));   // projects with live sync on
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const mcps = new Map();
function mcpFor(dir) { if (!mcps.has(dir) || mcps.get(dir).dead) mcps.set(dir, new SysmlMcp(dir)); return mcps.get(dir); }
async function syncToSysON(s, dir, files) {
  if (!UUID.test(s.id) || !SYNC.has(s.id)) return;
  s.syncing = (s.syncing || Promise.resolve()).then(async () => {
    const mcp = mcpFor(dir);
    try {
      const docs = (await mcp.call('workspace_info', {})).documents;
      for (const f of files) {
        const abs = path.join(dir, f);
        const doc = docs.find((d) => d.toLowerCase() === abs.toLowerCase()) || abs;
        let before = '';
        try { before = git(dir, 'show', `HEAD~1:${f.replace(/\\/g, '/')}`); } catch { emit(s, { kind: 'tool', name: 'SysON sync', detail: `${f}: new file, not in SysON` }); continue; }
        const now = fs.existsSync(abs) ? fs.readFileSync(abs, 'utf8') : '';
        let ops = sync.diff(await sync.outline(mcp, doc, before), await sync.outline(mcp, doc, now));
        await mcp.call('close_document', { path: doc }).catch(() => {});
        if (!ops.length) continue;
        emit(s, { kind: 'tool', name: 'SysON sync', detail: `${f}: ${ops.length} change${ops.length > 1 ? 's' : ''} to apply` });
        const during = s.snapshot ? sync.changesSince(s.snapshot, await sync.index(s.id)) : null;
        // A clash: Claude changed in the file an element the engineer changed in SysON during the turn. The engineer's
        // change wins: Claude's is not sent to SysON, and the file gets SysON's version at the next poll, by the name
        // Claude gave it.
        const touched = during ? [...during.renames, ...during.deletes, ...during.replaces].map((x) => x.qn) : [];
        const hits = (q) => q && touched.some((t) => q === t || q.startsWith(t + '::') || t.startsWith(q + '::'));
        // A docs change touches only the element's own docs; a rename, delete or replace also covers what is inside it.
        const clash = ops.filter((o) => o.op !== 'insert' && (o.op === 'docs' ? touched.includes(o.qn) : hits(o.qn) || hits(o.oldQn)));
        for (const o of clash) {
          if (o.op === 'rename') { const parent = o.qn.split('::').slice(0, -1).join('::'); (s.qnMap ||= new Map()).set(o.qn, (parent ? parent + '::' : '') + o.newName); }
          emit(s, { kind: 'error', text: `Conflict on ${o.qn}: it was changed in SysON while Claude changed it in the file. SysON's change is kept; the file follows it.` });
        }
        ops = ops.filter((o) => !clash.includes(o));
        const r = await sync.apply(s.id, ops);
        s.pushed = { during, before: s.snapshot };
        const what = (o) => `${o.op} ${o.qn || (o.parentQn ? o.parentQn + '::' : '') + (o.text.match(/^[^{;]*/)[0].trim().slice(0, 60))}`;
        emit(s, { kind: 'tool', name: 'SysON sync', detail: `${r.done.length} applied${r.done.length ? ': ' + r.done.map(what).join('; ') : ''}` });
        for (const k of r.skipped) emit(s, { kind: 'error', text: `Not synced to SysON: ${what(k.op)} (${k.why})` });
      }
    } catch (e) { emit(s, { kind: 'error', text: `SysON sync failed: ${e.message.split('\n')[0]}` }); }
    await resnap(s);
  });
}

// The snapshot after the bridge itself changed SysON: SysON's state, except the elements the engineer changed in
// SysON meanwhile, which keep their earlier entries so the next poll still writes them into the file.
// The snapshot is kept on disk, so SysON edits made while the bridge was down still reach the file at the next start.
const SNAPS = path.join(here, 'sync-state');
const snapFile = (s) => path.join(SNAPS, `${s.id}.json`);
function setSnapshot(s, list) {
  s.snapshot = list;
  try { fs.mkdirSync(SNAPS, { recursive: true }); fs.writeFileSync(snapFile(s), JSON.stringify(list)); } catch { /* kept in memory */ }
}
function loadSnapshot(s) { try { return JSON.parse(fs.readFileSync(snapFile(s), 'utf8')); } catch { return null; } }

async function resnap(s) {
  const now = await sync.index(s.id).catch(() => null);
  if (!now) return;
  const keep = s.pushed?.during, before = new Map((s.pushed?.before || []).map((e) => [e.id, e]));
  if (keep && before.size) {
    const m = new Map(now.map((e) => [e.id, e]));
    for (const x of [...keep.renames, ...keep.replaces]) if (before.has(x.id)) m.set(x.id, before.get(x.id));
    for (const x of keep.inserts) m.delete(x.id);
    for (const x of keep.deletes) if (before.has(x.id)) m.set(x.id, before.get(x.id));
    setSnapshot(s, [...m.values()]);
  } else setSnapshot(s, now);
  s.pushed = null;
}

// Live sync, SysON to file: every few seconds, while no turn runs, SysON's changes since the snapshot are written into
// the model file and committed as "syson: ...". The model file is the largest .sysml at the top of the model folder.
const POLL_MS = 5000;
function modelFile(dir) {
  const f = fs.readdirSync(dir).filter((n) => /\.sysml$/i.test(n)).map((n) => path.join(dir, n));
  return f.sort((a, b) => fs.statSync(b).size - fs.statSync(a).size)[0];
}
async function pollSysON(s) {
  if (!SYNC.has(s.id) || !s.cwd || s.busy || s.polling) return;
  s.polling = true;
  try {
    await s.syncing;
    if (!s.snapshot) s.snapshot = loadSnapshot(s);
    if (!s.snapshot) { await resnap(s); console.log(`[${s.id}] sync: snapshot of ${s.snapshot?.length} elements`); return; }
    if (sync.sameState(s.snapshot, await sync.quickIndex(s.id))) return;
    const now = await sync.index(s.id);
    const ch = sync.changesSince(s.snapshot, now);
    if (![ch.renames, ch.deletes, ch.inserts, ch.replaces].some((l) => l.length)) return;
    const file = modelFile(s.cwd);
    if (!file) return;
    const mcp = mcpFor(s.cwd);
    const docs = (await mcp.call('workspace_info', {})).documents;
    const doc = docs.find((d) => d.toLowerCase() === file.toLowerCase()) || file;
    const tr = (q) => { for (const [from, to] of s.qnMap || []) if (q === from || q.startsWith(from + '::')) return to + q.slice(from.length); return q; };
    const { written, failed: tried } = await sync.writeToFile(mcp, doc, s.id, ch, tr);
    if (!tried.length) s.qnMap = null;
    // A change that still fails after 3 polls is given up: reported once, and SysON and the file differ there.
    s.tries ||= new Map();
    const failed = [];
    for (const f of tried) {
      const n = (s.tries.get(f.id) || 0) + 1; s.tries.set(f.id, n);
      if (n < 3) failed.push(f);
      else { s.tries.delete(f.id); emit(s, { kind: 'error', text: `Gave up writing a SysON change into the file: ${f.why}. SysON and the file differ there: fix it in one of them.` }); }
    }
    // Elements whose change could not be written keep their old snapshot entry, so the next poll tries them again.
    const prev = new Map(s.snapshot.map((e) => [e.id, e])), next = new Map(now.map((e) => [e.id, e]));
    for (const f of failed) { if (prev.has(f.id)) next.set(f.id, prev.get(f.id)); else next.delete(f.id); }
    setSnapshot(s, [...next.values()]);
    const text = failed.length ? `SysON change not written to the file yet (tried again in a few seconds): ${failed.map((f) => f.why).join('; ')}` : null;
    if (text && s.writeError !== text) emit(s, { kind: 'error', text });
    s.writeError = text;
    if (!written.length) return;
    if (fs.existsSync(path.join(s.cwd, '.git'))) {
      git(s.cwd, 'add', '-A', '--', path.basename(file));
      git(s.cwd, '-c', 'user.name=SysON', '-c', 'user.email=syson@localhost', 'commit', '-q', '-m', `syson: ${written.join('; ').slice(0, 200)}`);
      emit(s, { kind: 'tool', name: 'SysON sync', detail: `into ${path.basename(file)}: ${written.join('; ')}` });
      emit(s, { kind: 'commit', sha: git(s.cwd, 'rev-parse', '--short', 'HEAD'), files: [rel(file)] });
    }
  } catch (e) { if (s.lastPollError !== e.message) console.log(`[${s.id}] sync poll: ${e.message}`); s.lastPollError = e.message; }
  finally { s.polling = false; }
}
setInterval(() => { for (const s of sessions.values()) if (s.cwd) pollSysON(s); }, POLL_MS);

// Pages to open (viewer pages, plots, reports): the ones the turn wrote under the model folder, and the ones its answer names.
const PAGE = /\.(html?|svg|png|jpe?g|pdf|zip)$/i;
function pagesOfTurn(s) {
  const found = new Map();
  const walk = (dir, depth) => {
    if (depth > 4 || !fs.existsSync(dir)) return;
    for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
      if (e.name.startsWith('.') || e.name === 'node_modules') continue;
      const f = path.join(dir, e.name);
      if (e.isDirectory()) walk(f, depth + 1);
      else if (PAGE.test(e.name) && fs.statSync(f).mtimeMs >= (s.turnStart || 0) - 1000) found.set(f, true);
    }
  };
  walk(path.join(s.cwd, 'outputs'), 0);
  for (const m of (s.turnText || '').matchAll(/[\w./\\:-]+\.(?:html?|svg|png|pdf|zip)\b/gi)) {
    const f = path.isAbsolute(m[0]) ? path.normalize(m[0]) : path.join(s.cwd, m[0]);
    if (fs.existsSync(f) && inside(ROOT, rel(f))) found.set(f, true);
  }
  // A scenario run writes scope, trace and report pages: the panel shows the scope one, the others stay in the folder.
  const scoped = new Set([...found.keys()].filter((f) => /_scope\.html?$/i.test(f)).map((f) => f.replace(/_scope\.html?$/i, '')));
  const files = [...found.keys()].filter((f) => !f.startsWith(path.join(s.cwd, 'attachments')))
    .filter((f) => !scoped.has(f.replace(/_(trace|report|lanes)\.html?$/i, '')) || /_scope\.html?$/i.test(f))
    .sort((a, b) => (/_scope\./.test(b) ? 1 : 0) - (/_scope\./.test(a) ? 1 : 0) || a.localeCompare(b)).slice(0, 24).map(rel);
  if (files.length) emit(s, { kind: 'pages', files });
}



const saved = fs.existsSync(STATE) ? JSON.parse(fs.readFileSync(STATE, 'utf8')) : {};
const sessions = new Map(); // project -> { proc, sessionId, clients:Set, history:[], busy }

function save() {
  const out = {};
  for (const [p, s] of sessions) out[p] = { sessionId: s.sessionId, mode: s.mode, history: s.history.slice(-200) };
  fs.writeFileSync(STATE, JSON.stringify({ ...saved, ...out }, null, 1));
}

function session(project) {
  if (!sessions.has(project)) {
    const old = saved[project] || {};
    sessions.set(project, { id: project, cwd: MAP[project] || CWD, proc: null, sessionId: old.sessionId || null, clients: new Set(), history: old.history || [], busy: false, uploads: new Map(), pending: new Map(), mode: MODES[old.mode] ? old.mode : DEFAULT_MODE });
  }
  return sessions.get(project);
}

function emit(s, ev, keep = true) {
  if (keep) s.history.push(ev);
  const line = `data: ${JSON.stringify(ev)}\n\n`;
  for (const res of s.clients) res.write(line);
}

function start(project, s) {
  const cwd = MAP[project] || CWD;
  const TASK = taskOf(project);
  s.cwd = cwd;
  const a = ['-p', '--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose', '--include-partial-messages',
    ...MODES[s.mode].flags, '--allowedTools', MODES[s.mode].tools.join(','), '--append-system-prompt',
    'You are answering inside a chat panel of SysON, the SysML v2 web modeler. The mcp__syson__ tools always act on the project open in ' +
    'SysON: they take no project id (ignore any id from earlier turns). Keep answers short and readable in a narrow panel. The .sysml file in the working folder is ' +
    'the source of truth; SysON holds an import of it. To show the engineer something in SysON (a view, elements, a review of the model), ' +
    'build a walkthrough with mcp__syson__upload_walkthrough: full qualified names from the root package, view_type for each view, and fix any ' +
    'notFound names before you answer. Say in one line what the walkthrough shows; the panel adds a button that opens it. ' +
    'To ask the engineer a question, ask it in your answer with numbered options. Files the engineer attaches are under attachments/. ' +
    'Save files the engineer should open (simulation results, plots, reports) under outputs/ in the model folder: the panel lists every ' +
    'file a turn changed with an Open link.' +
    ' Never publish an artifact or write pages outside the model folder: the engineer opens pages from the panel, and only files under the ' +
    'model folder get an Open button. Simulation results are shown in the trace viewer of the plugin (scope, trace and report pages written by ' +
    `its tools/run_scenarios.py --html${PLUGIN_DIR ? `, plugin folder ${PLUGIN_DIR}` : ''}), not in a summary page you write yourself.` +
    (TASK ? ` The task bundle of this model is ${TASK}: prompt/, inputs/, rubric/, golden/. Its executable scenarios and the exact run command ` +
      'are in bench/viewer_scenarios/ (README.md); run them from the model folder into outputs/scenarios/, then list the scope pages. ' +
      'If a scenario the engineer asks for is not there, write it in the same format first (playbook/scenarios.md). bench/scenarios.md and ' +
      'bench/bench_report.md hold the older golden/Opus/Sol comparison bench, which has no viewer pages.' : '') +
    (TASK ? ` When the engineer asks for the task bundle or zip, or says the model is done, write it with: node "${path.join(here, 'bundle.mjs')}" ` +
      `--task "${TASK}" --model . --out outputs/${path.basename(TASK)}_flow_bundle.zip ; it holds the prompt, the attached files, the golden, the worked ` +
      'solution and the rubric, ready to upload to Flow, with a README.md of what it holds. Tell the engineer every line the command prints under "Check before uploading".' : '') + PLAN_PROMPT[s.mode],
    '--mcp-config', mcpConfigFor(project), '--strict-mcp-config', '--disallowedTools', 'AskUserQuestion,Artifact,ArtifactComments,ArtifactData,ArtifactCheck'];
  if (PLUGIN_DIR) a.push('--plugin-dir', PLUGIN_DIR);
  if (TASK) a.push('--add-dir', TASK);
  if (s.sessionId) a.push('--resume', s.sessionId);
  const proc = spawn(CLAUDE, a, { cwd, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
  s.proc = proc;
  proc.on('error', (e) => { // e.g. no claude on the PATH
    console.error(`[${project}] could not start claude: ${e.message}`);
    s.proc = null;
    if (s.busy) { s.busy = false; emit(s, { kind: 'error', text: `Could not start Claude Code (${e.message}).` }); emit(s, { kind: 'status', state: 'idle' }, false); }
  });
  proc.stdin.on('error', () => {}); // the CLI may exit while a message is being written
  s.procMode = s.mode; // the mode its tools and prompt were started with
  createInterface({ input: proc.stdout }).on('line', (line) => onLine(s, line));
  createInterface({ input: proc.stderr }).on('line', (line) => line.trim() && console.error(`[${project}] ${line}`));
  proc.on('exit', (code) => {
    s.proc = null;
    cancelPending(s);
    if (s.busy) { s.busy = false; emit(s, { kind: 'error', text: `Claude stopped (exit ${code}).` }); emit(s, { kind: 'status', state: 'idle' }, false); }
    save();
  });
  console.log(`[${project}] claude started (${s.mode}) in ${cwd}${s.sessionId ? ' (resume ' + s.sessionId + ')' : ''}`);
  return proc;
}

function onLine(s, line) {
  let m; try { m = JSON.parse(line); } catch { return; }
  if (s.awaiting && m.type !== 'system') { emit(s, { kind: 'received', id: s.awaiting }); s.awaiting = null; }
  if (m.session_id && m.session_id !== s.sessionId) { s.sessionId = m.session_id; save(); }
  if (m.type === 'control_request' && m.request?.subtype === 'can_use_tool') {
    // The CLI asks before a tool the mode does not allow: the panel shows it and the engineer answers.
    const q = m.request;
    if (s.mode === 'plan' && (MODEL_TOOLS.test(q.tool_name) || MODEL_FILE.test(String(q.input?.file_path || q.input?.notebook_path || '')))) {
      s.proc.stdin.write(JSON.stringify({ type: 'control_response', response: { subtype: 'success', request_id: m.request_id, response: {
        behavior: 'deny', message: 'Plan mode: the model files are read only. Call ExitPlanMode with the change as a plan.' } } }) + '\n');
      emit(s, { kind: 'tool', name: 'Blocked', detail: `plan mode, model is read only (${q.display_name || q.tool_name})` });
      return;
    }
    s.pending.set(m.request_id, { input: q.input, suggestions: q.permission_suggestions || [] });
    if (q.tool_name === 'ExitPlanMode') {
      emit(s, { kind: 'plan', id: m.request_id, plan: String(q.input?.plan || '') });
      return;
    }
    emit(s, { kind: 'permission', id: m.request_id, tool: q.display_name || q.tool_name, detail: q.description || summarize(q.input),
      preview: preview(q.tool_name, q.input), canAllowEdits: s.mode !== 'plan' && (q.permission_suggestions || []).some((x) => x.type === 'setMode' && x.mode === 'acceptEdits') });
    return;
  }
  if (m.type === 'stream_event') {
    const e = m.event;
    if (!m.parent_tool_use_id && e?.type === 'content_block_delta' && e.delta?.type === 'text_delta') emit(s, { kind: 'delta', text: e.delta.text }, false);
  } else if (m.type === 'assistant' && !m.parent_tool_use_id) {
    for (const b of m.message?.content || []) {
      if (b.type === 'text' && b.text.trim()) { emit(s, { kind: 'text', text: b.text }); s.turnText = (s.turnText || '') + '\n' + b.text; }
      else if (b.type === 'tool_use') {
        emit(s, { kind: 'tool', name: b.name.replace(/^mcp__syson__/, 'SysON '), detail: summarize(b.input) });
        if (b.name === 'mcp__syson__upload_walkthrough') s.uploads.set(b.id, b.input?.walkthrough?.title || 'Walkthrough');
      }
    }
  } else if (m.type === 'user' && !m.parent_tool_use_id) {
    for (const b of m.message?.content || []) {
      if (b.type !== 'tool_result' || !s.uploads.has(b.tool_use_id)) continue;
      const title = s.uploads.get(b.tool_use_id); s.uploads.delete(b.tool_use_id);
      const text = Array.isArray(b.content) ? b.content.map((c) => c.text || '').join('') : String(b.content || '');
      try { const r = JSON.parse(text); if (r.uploaded) emit(s, { kind: 'walkthrough', title, steps: r.steps, notFound: r.notFound || [] }); } catch { /* not a result */ }
    }
  } else if (m.type === 'result') {
    s.busy = false;
    if (m.is_error) emit(s, { kind: 'error', text: String(m.result || m.subtype) });
    commitTurn(s, s.cwd);
    pagesOfTurn(s);
    emit(s, { kind: 'done', seconds: Math.round((m.duration_ms || 0) / 1000), denied: (m.permission_denials || []).map((d) => d.tool_name) });
    emit(s, { kind: 'status', state: 'idle' }, false);
    save();
    // A plan approved in the panel changed the mode: the next message starts the CLI again (--resume) with that mode's tools and prompt.
    if (s.procMode !== s.mode && s.proc) s.proc.kill();
  }
}

function links(project) {
  const task = taskOf(project);
  const review = task && path.join(task, 'reviews', 'task_review.html');
  return { bundle: !!task, taskReview: review && fs.existsSync(review) ? rel(review) : null };
}

function preview(tool, input) {
  if (!input) return '';
  if (tool === 'Edit') return `- ${String(input.old_string || '').slice(0, 400)}\n+ ${String(input.new_string || '').slice(0, 400)}`;
  if (tool === 'Write') return String(input.content || '').slice(0, 600);
  if (tool === 'Bash') return String(input.command || '').slice(0, 600);
  return JSON.stringify(input).slice(0, 600);
}

function answer(project, id, decision) {
  const s = session(project);
  const p = s.pending.get(id);
  if (!p || !s.proc) return false;
  s.pending.delete(id);
  let response;
  if (decision === 'deny') response = { behavior: 'deny', message: 'The engineer denied this in the SysON chat panel.' };
  else {
    response = { behavior: 'allow', updatedInput: p.input };
    const next = { 'allow-edits': 'auto', 'approve-auto': 'auto', 'approve-ask': 'ask' }[decision];
    if (next) {
      response.updatedPermissions = [{ type: 'setMode', mode: next === 'auto' ? 'acceptEdits' : 'default', destination: 'session' }];
      s.mode = next;
      emit(s, { kind: 'mode', mode: next });
    }
  }
  s.proc.stdin.write(JSON.stringify({ type: 'control_response', response: { subtype: 'success', request_id: id, response } }) + '\n');
  emit(s, { kind: 'permission_result', id, allowed: decision !== 'deny' });
  save();
  return true;
}

function cancelPending(s) {
  for (const id of s.pending.keys()) emit(s, { kind: 'permission_result', id, allowed: false });
  s.pending.clear();
}

function setMode(project, mode) {
  const s = session(project);
  if (!MODES[mode] || s.busy) return false;
  s.mode = mode;
  if (s.proc) s.proc.kill(); // restarts with the new flags on the next message; --resume keeps the conversation
  emit(s, { kind: 'mode', mode });
  save();
  return true;
}

function summarize(input) {
  if (!input) return '';
  const v = input.file_path || input.path || input.pattern || input.command || input.skill || input.description || input.query || input.text || input.walkthrough?.title || '';
  return String(v).slice(0, 160);
}

function send(project, text) {
  const s = session(project);
  if (s.busy) return false;
  if (!known(project)) {
    const id = crypto.randomUUID();
    emit(s, { kind: 'user', id, text });
    emit(s, { kind: 'received', id });
    emit(s, { kind: 'text', text: 'This SysON project has no model folder on this computer, so the chat does not work on it. ' +
      'Make a model with `/new-model <name>` (or `/fork-model` from another model\'s project), then open its project.' });
    emit(s, { kind: 'done', seconds: 0, denied: [] });
    return true;
  }
  const proc = s.proc || start(project, s);
  s.busy = true;
  s.lastUser = text;
  s.turnStart = Date.now();
  s.turnText = '';
  const id = crypto.randomUUID();
  s.awaiting = id;
  emit(s, { kind: 'user', id, text });
  emit(s, { kind: 'status', state: 'running' }, false);
  proc.stdin.write(JSON.stringify({ type: 'user', message: { role: 'user', content: [{ type: 'text', text }] } }) + '\n');
  return true;
}

// Panel commands the bridge runs itself, without Claude: they make a model folder and its SysON project with the kit.
//   /new-model <name> [--no-task]                 a model from scratch
//   /fork-model <name> [<tag or commit>] [--no-task] [--full]   a copy of the model of the open project, at its latest version
//                                                 or the one given; the rest of its folder goes to reference/ (--full: kept as is)
const KIT = path.join(here, '..', 'setup', 'kit.mjs');
const PANEL_COMMAND = /^\/(new-model|fork-model)\b(.*)$/s;
const USAGE = {
  'new-model': 'Usage: `/new-model <name>` makes a new empty model, its SysON project and a task folder (add `--no-task` to skip it).',
  'fork-model': 'Usage: `/fork-model <name> [<tag or commit>]` copies the model of this project, at its latest version or the one given, ' +
    'with its git history, into a new model with its own SysON project and task folder (add `--no-task` to skip it). ' +
    'Only the .sysml files stay at the top; the rest of the source folder goes to `reference/<source>/` (add `--full` to keep it as it is).',
};
function panelCommand(project, text) {
  const m = PANEL_COMMAND.exec(text.trim());
  if (!m) return null;
  const s = session(project);
  if (s.busy) return false;
  const [cmd, words] = [m[1], m[2].trim().split(/\s+/).filter(Boolean)];
  const noTask = words.includes('--no-task');
  const full = words.includes('--full');
  const [name, ref, ...more] = words.filter((w) => w !== '--no-task' && w !== '--full');
  const id = crypto.randomUUID();
  emit(s, { kind: 'user', id, text });
  emit(s, { kind: 'received', id });
  const finish = (ev) => { if (ev) emit(s, ev); emit(s, { kind: 'done', seconds: 0, denied: [] }); emit(s, { kind: 'status', state: 'idle' }, false); s.busy = false; };
  if (!name || more.length || (cmd === 'new-model' && (ref || full))) { finish({ kind: 'text', text: USAGE[cmd] }); return true; }
  if (cmd === 'fork-model' && !known(project)) { finish({ kind: 'text', text: 'This SysON project has no model folder to fork: run `/fork-model` from the project of the model you want to copy.' }); return true; }
  const args = [KIT, cmd === 'new-model' ? 'new' : 'fork', '--name', name, noTask ? '--no-task' : '--task', '--no-browser'];
  if (cmd === 'fork-model') args.push('--from', s.cwd || MAP[project] || CWD, '--ref', ref || 'HEAD', ...(full ? ['--full'] : []));
  s.busy = true;
  emit(s, { kind: 'status', state: 'running' }, false);
  emit(s, { kind: 'tool', name: 'Kit', detail: cmd === 'new-model' ? `new model ${name}` : `fork of ${path.basename(s.cwd || CWD)} at ${ref || 'its latest version'} as ${name}` });
  const out = [];
  const child = spawn(process.execPath, args, { cwd: path.dirname(KIT), windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
  for (const stream of [child.stdout, child.stderr]) {
    createInterface({ input: stream }).on('line', (raw) => {
      const line = raw.replace(/\x1b\[[0-9;]*m/g, '').trim();
      if (!line) return;
      out.push(line);
      if (/^(ok|importing|fork:|model:|task folder|kept)/.test(line)) emit(s, { kind: 'tool', name: 'Kit', detail: line.replace(/^ok\s+/, '') });
    });
  }
  child.on('error', (e) => finish({ kind: 'error', text: `Could not run the kit: ${e.message}` }));
  child.on('close', (code) => {
    const result = out.filter((l) => l.startsWith('RESULT ')).map((l) => JSON.parse(l.slice(7))).pop();
    if (code !== 0 || !result) { finish({ kind: 'error', text: out.filter((l) => !/^(ok|importing|Container|waiting|warning|note)/.test(l)).pop() || `The kit stopped (exit ${code}).` }); return; }
    reload();
    finish({ kind: 'text', text: `${cmd === 'new-model' ? 'New model' : 'Fork'} **${name}** is ready: \`${rel(result.folder)}\`` +
      (result.task ? `, task folder \`${rel(result.task)}\`` : '') + (result.ref ? `, from version ${result.ref.slice(0, 8)} (git tag \`baseline\`)` + (full ? '' : '; the rest of the source folder is in `reference/`') : ', git tag `baseline`') +
      `.\n\n[Open it in SysON](${SYSON_URL}/projects/${result.projectId}/edit): this panel then works on it, with its own conversation and live sync.` });
  });
  return true;
}

// The slash commands the panel lists when the engineer types "/": the panel's own, then the plugin's skills the engineer
// can call (name, arguments and description from each SKILL.md). Skills that need a browser the panel has no access to are left out.
const PANEL_ONLY_SKILLS = new Set(['syson-walkthrough']);
function pluginCommands() {
  if (!PLUGIN_DIR) return [];
  let plugin = 'plugin';
  try { plugin = JSON.parse(fs.readFileSync(path.join(PLUGIN_DIR, '.claude-plugin', 'plugin.json'), 'utf8')).name || plugin; } catch { /* default name */ }
  const dir = path.join(PLUGIN_DIR, 'skills');
  const out = [];
  for (const name of fs.existsSync(dir) ? fs.readdirSync(dir).sort() : []) {
    let text;
    try { text = fs.readFileSync(path.join(dir, name, 'SKILL.md'), 'utf8'); } catch { continue; }
    const head = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text.replace(/^﻿/, ''));
    if (!head) continue;
    const field = (k) => { const m = new RegExp(`^${k}:\\s*(.*)$`, 'm').exec(head[1]); return m ? m[1].trim().replace(/^["']|["']$/g, '') : ''; };
    if (field('user-invocable') === 'false' || PANEL_ONLY_SKILLS.has(name)) continue;
    out.push({ name: `${plugin}:${field('name') || name}`, args: field('argument-hint'), description: field('description') });
  }
  return out;
}
const COMMANDS = [
  { name: 'new-model', args: '<name> [--no-task]', description: 'Make a new empty model: its folder, git, SysON project with live sync, and a task folder.' },
  { name: 'fork-model', args: '<name> [<tag or commit>] [--no-task] [--full]', description: 'Copy the model of this project, at its latest version or the one given, with its history, into a new model to make new tasks from. The rest of its folder goes to reference/.' },
  ...pluginCommands(),
];

// New models from the kit: their folders, tasks and live sync, without restarting the bridge.
function reload() {
  for (const p of readMap()) {
    SYNC.add(p);
    const s = session(p);
    s.cwd = MAP[p];
  }
}

function stop(project) {
  const s = session(project);
  if (s.proc) s.proc.kill();
  return true;
}

function body(req) {
  return new Promise((ok, ko) => {
    let d = ''; req.on('data', (c) => { d += c; if (d.length > 200000) req.destroy(); });
    req.on('end', () => { try { ok(JSON.parse(d || '{}')); } catch (e) { ko(e); } });
  });
}

http.createServer(async (req, res) => {
  const origin = req.headers.origin;
  // Only this computer, only the SysON page: wrong Host (DNS rebinding) or a foreign Origin is refused.
  if (!HOSTS.has(req.headers.host) || (origin && !ORIGINS.includes(origin))) { res.writeHead(403).end(); return; }
  if (origin) { res.setHeader('Access-Control-Allow-Origin', origin); res.setHeader('Vary', 'Origin'); }
  if (req.method === 'OPTIONS') {
    res.writeHead(204, { 'Access-Control-Allow-Methods': 'GET, POST', 'Access-Control-Allow-Headers': 'Content-Type' }).end(); return;
  }
  const url = new URL(req.url, `http://127.0.0.1:${PORT}`);
  const project = url.searchParams.get('project') || 'default';
  try {
    if (req.method === 'GET' && url.pathname === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify({ ok: true, cwd: MAP[project] || CWD, mode: session(project).mode }));
    } else if (req.method === 'GET' && url.pathname === '/commands') {
      res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(COMMANDS));
    } else if (req.method === 'GET' && url.pathname === '/events') {
      const s = session(project);
      res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache', Connection: 'keep-alive' });
      res.write(`data: ${JSON.stringify({ kind: 'history', events: s.history, busy: s.busy, mode: s.mode, fileToken: FILE_TOKEN, links: links(project) })}\n\n`);
      s.clients.add(res);
      // The SysON page opened the panel: have Claude Code running before the first message.
      if (origin && !s.proc && known(project)) start(project, s);
      const ping = setInterval(() => res.write(': ping\n\n'), 20000);
      req.on('close', () => { clearInterval(ping); s.clients.delete(res); });
    } else if (req.method === 'POST' && url.pathname === '/message') {
      if (!origin) { res.writeHead(403).end(); return; }
      const { text } = await body(req);
      if (!text || !String(text).trim()) { res.writeHead(400).end(); return; }
      const handled = panelCommand(project, String(text));
      res.writeHead((handled ?? send(project, String(text))) ? 202 : 409).end();
    } else if (req.method === 'POST' && url.pathname === '/reload') {
      // From the kit on this computer only: a web page always sends an Origin.
      if (origin) { res.writeHead(403).end(); return; }
      reload();
      res.writeHead(204).end();
    } else if (req.method === 'POST' && url.pathname === '/permission') {
      if (!origin) { res.writeHead(403).end(); return; }
      const { id, decision } = await body(req);
      res.writeHead(['allow', 'deny', 'allow-edits', 'approve-ask', 'approve-auto'].includes(decision) && answer(project, String(id), decision) ? 202 : 409).end();
    } else if (req.method === 'GET' && url.pathname === '/file') {
      // Opened in a new tab (no Origin header): the token proves the link came from the SysON page. The page moves to
      // /files/<token>/<path> so that its relative links (a viewer's other scenarios and styles) resolve next to it.
      const full = url.searchParams.get('token') === FILE_TOKEN ? inside(ROOT, url.searchParams.get('path')) : null;
      if (!full || !fs.existsSync(full)) { res.writeHead(404).end(); return; }
      res.writeHead(302, { Location: `/files/${FILE_TOKEN}/${rel(full).split('/').map(encodeURIComponent).join('/')}`, 'Cache-Control': 'no-store' }).end();
    } else if (req.method === 'GET' && url.pathname.startsWith('/files/')) {
      const [, , token, ...parts] = url.pathname.split('/');
      let wanted = null;
      try { wanted = parts.map(decodeURIComponent).join('/'); } catch { /* bad escape */ }
      const full = token === FILE_TOKEN && wanted ? inside(ROOT, wanted) : null;
      if (!full || !fs.existsSync(full) || !fs.statSync(full).isFile()) { res.writeHead(404).end(); return; }
      const type = TYPES[path.extname(full).toLowerCase()] || 'application/octet-stream';
      const headers = { 'Content-Type': type, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'no-store' };
      if (type === 'application/octet-stream') headers['Content-Disposition'] = `attachment; filename="${path.basename(full)}"`;
      if (type === 'text/html' || type === 'image/svg+xml') headers['Content-Security-Policy'] = "default-src 'self' 'unsafe-inline' data:; connect-src 'none'";
      res.writeHead(200, headers);
      fs.createReadStream(full).pipe(res);
    } else if (req.method === 'GET' && url.pathname === '/bundle') {
      if (url.searchParams.get('token') !== FILE_TOKEN) { res.writeHead(404).end(); return; }
      const { name, entries } = bundleEntries(MAP[project] || CWD, taskOf(project), ROOT);
      res.writeHead(200, { 'Content-Type': 'application/zip', 'Content-Disposition': `attachment; filename="${name}_bundle.zip"`, 'Cache-Control': 'no-store' }).end(zip(entries));
    } else if (req.method === 'POST' && url.pathname === '/upload') {
      // Raw file body, at most 50 MB, saved under attachments/ in the model folder.
      if (!origin) { res.writeHead(403).end(); return; }
      const cwd = MAP[project] || CWD;
      const name = path.basename(String(url.searchParams.get('name') || '')).replace(/[^\w.\- ]/g, '_');
      if (!name || name.startsWith('.')) { res.writeHead(400).end(); return; }
      const chunks = []; let size = 0;
      for await (const c of req) { size += c.length; if (size > 50 * 1024 * 1024) { res.writeHead(413).end(); return; } chunks.push(c); }
      fs.mkdirSync(path.join(cwd, 'attachments'), { recursive: true });
      fs.writeFileSync(path.join(cwd, 'attachments', name), Buffer.concat(chunks));
      res.writeHead(201, { 'Content-Type': 'application/json' }).end(JSON.stringify({ path: `attachments/${name}` }));
    } else if (req.method === 'POST' && url.pathname === '/mode') {
      if (!origin) { res.writeHead(403).end(); return; }
      const { mode } = await body(req);
      res.writeHead(setMode(project, String(mode)) ? 202 : 409).end();
    } else if (req.method === 'POST' && url.pathname === '/stop') {
      if (!origin) { res.writeHead(403).end(); return; }
      res.writeHead(stop(project) ? 202 : 409).end();
    } else if (req.method === 'POST' && url.pathname === '/reset') {
      if (!origin) { res.writeHead(403).end(); return; }
      const s = session(project); if (s.proc) s.proc.kill();
      s.sessionId = null; s.history = []; delete saved[project]; save();
      emit(s, { kind: 'history', events: [], busy: false, mode: s.mode, fileToken: FILE_TOKEN, links: links(project) }, false);
      res.writeHead(202).end();
    } else {
      res.writeHead(404).end();
    }
  } catch (e) {
    res.writeHead(500).end(String(e));
  }
}).listen(PORT, '127.0.0.1', () => {
  console.log(`SysON chat bridge on http://127.0.0.1:${PORT}, cwd ${CWD}, origins ${ORIGINS.join(' ')}`);
  // Warm start: the conversations of SysON projects (their id is a UUID) get Claude Code started now, not at their first message.
  for (const project of Object.keys(saved).filter((p) => /^[0-9a-f-]{36}$/.test(p) && saved[p].sessionId && known(p))) start(project, session(project));
});

for (const p of SYNC) session(p);   // mapped projects are synced even before their chat opens
