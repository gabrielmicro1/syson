#!/usr/bin/env node
// The SysON chat kit, for one engineer on their own computer (Windows; macOS written but not tried yet):
//   setup     installs what is missing, asks for the model folder, creates its SysON project  (--check: report only)
//   start     Docker, SysON, the chat bridge with live sync, then SysON in the browser          (--dry-run: print only)
//   stop      stops the bridge and the SysON containers (projects are kept)
//   update    pulls the kit, gets a newer SysON image, restarts                               (--check, --rebuild)
//   reimport  rebuilds the SysON projects from the .sysml files (diagram layout and walkthroughs are lost)  (--yes)
// Everything stays on this computer: SysON answers on 127.0.0.1:8081 and the bridge on 127.0.0.1:8090.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import readline from 'node:readline/promises';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const KIT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const CONFIG = path.join(KIT, 'syson-chat.config.json');
const WIN = process.platform === 'win32';
const MAC = process.platform === 'darwin';
const TOOLS = path.join(os.homedir(), 'SysON-Chat-tools');
const SYSON = 'http://localhost:8081';
const BRIDGE = 'http://127.0.0.1:8090';
const PROJECT_NAME = 'syson-gabe';   // docker compose project; SysON's projects live in its volume syson-gabe_pgdata
const COMPOSE = ['compose', '-f', path.join(KIT, 'docker-compose.yml'), '-p', PROJECT_NAME];
const PYTHON = WIN ? 'python' : 'python3';
const PLUGIN_IN_KIT = path.join(KIT, 'sysml-plugin', 'plugins', 'core');
const SYSML_MCP = WIN ? 'sysml-mcp.exe' : 'sysml-mcp';
const ARCH = process.arch === 'arm64' ? 'arm64' : 'amd64';
const OPENSYSML_URL = 'https://github.com/Open-MBEE/OpenSysML/releases/download/v0.13.0/' +
  (WIN ? 'sysml-mcp-windows-amd64.zip' : `sysml-mcp-${MAC ? 'darwin' : 'linux'}-${ARCH}.tar.gz`);
const PID_FILE = path.join(KIT, 'bridge', 'bridge.pid');
const LOG_FILE = path.join(KIT, 'bridge', 'bridge.log');
const TAR = path.join(KIT, 'syson-chat-image.tar');
const BUILD = path.join(KIT, 'build', 'build.sh');

const [command = 'help', ...rest] = process.argv.slice(2);
const flag = (name) => rest.some((a) => a.replace(/^-+/, '').toLowerCase() === name);
const CHECK = flag('check') || flag('dryrun') || flag('dry-run');

// ---------------------------------------------------------------- small helpers
const color = (n, s) => (process.stdout.isTTY ? `\x1b[${n}m${s}\x1b[0m` : s);
const say = (s = '') => console.log(s);
const step = (s) => say(color(1, s));
const ok = (s) => say(`      ${color(32, 'ok      ')} ${s}`);
const note = (s) => say(`      ${color(33, 'update  ')} ${s}`);
const skip = (s) => say(`      skip     ${s}`);
const missing = [];
const miss = (s) => { say(`      ${color(33, 'MISSING ')} ${s}`); missing.push(s); };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
class Stop extends Error {}
const fail = (s) => { throw new Stop(s); };

function run(cmd, args, opts = {}) {
  const r = spawnSync(cmd, args, { encoding: 'utf8', windowsHide: true, ...opts });
  return { ok: r.status === 0, out: (r.stdout || '').trim(), err: (r.stderr || '').trim() };
}
const live = (cmd, args, opts = {}) => spawnSync(cmd, args, { stdio: 'inherit', windowsHide: true, ...opts }).status === 0;
const has = (cmd) => run(WIN ? 'where' : 'which', [cmd]).ok;
const git = (dir, ...args) => run('git', ['-C', dir, ...args]);

// After an install, the new programs are on the PATH of new windows only: read it again (Windows).
function refreshPath() {
  if (!WIN) return;
  const r = run('powershell', ['-NoProfile', '-Command',
    "[Environment]::GetEnvironmentVariable('Path','Machine') + ';' + [Environment]::GetEnvironmentVariable('Path','User')"]);
  if (r.ok && r.out) process.env.Path = r.out;
}

async function ask(question) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  try { return (await rl.question(`      ${question} `)).trim().replace(/^["']|["']$/g, ''); } finally { rl.close(); }
}
const yes = async (question) => /^(y|yes|s|si|sÃƒÆ’Ã†â€™Ãƒâ€ Ã¢â‚¬â„¢ÃƒÆ’Ã¢â‚¬Å¡Ãƒâ€šÃ‚Â­)$/i.test(await ask(`${question} [y/N]`));

function readConfig() {
  if (!fs.existsSync(CONFIG)) return {};
  return JSON.parse(fs.readFileSync(CONFIG, 'utf8').replace(/^\uFEFF/, ''));
}
const saveConfig = (cfg) => fs.writeFileSync(CONFIG, JSON.stringify(cfg, null, 2) + '\n');

async function answers(url) {
  try { return (await fetch(url, { signal: AbortSignal.timeout(3000) })).ok; } catch { return false; }
}
async function waitFor(url, what, tries = 100) {
  say(`      waiting for ${what} ...`);
  for (let i = 0; i < tries; i++) { if (await answers(url)) return true; await sleep(3000); }
  return false;
}

// Tried up to 3 times: after a long import SysON may close a kept-alive connection that fetch then reuses.
async function gql(query, variables = {}) {
  for (let i = 1; ; i++) {
    try {
      const r = await fetch(`${SYSON}/api/graphql`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ query, variables }), signal: AbortSignal.timeout(60000) });
      return await r.json();
    } catch (e) {
      if (i >= 3) throw new Stop(`SysON did not answer (${e.cause?.code || e.message}).`);
      await sleep(2000);
    }
  }
}

// Installs a missing program with winget (Windows) or Homebrew (macOS) when they are there; otherwise says how.
function install(what, winget, brew) {
  if (CHECK) { miss(what); return false; }
  if (WIN && has('winget')) {
    say(`      installing ${what} ...`);
    live('winget', ['install', '-e', '--id', winget, '--accept-package-agreements', '--accept-source-agreements', '--silent']);
    refreshPath();
    return true;
  }
  if (MAC && has('brew')) {
    say(`      installing ${what}: brew install ${brew} ...`);
    if (!live('brew', ['install', ...brew.split(' ')])) fail(`brew could not install ${what}.`);
    return true;
  }
  fail(`${what} is missing. Install it${MAC ? ` (brew install ${brew})` : ''}, then run setup again.`);
}

// ---------------------------------------------------------------- Docker and SysON
const DOCKER_APP = WIN ? 'C:\\Program Files\\Docker\\Docker\\Docker Desktop.exe' : '/Applications/Docker.app';

async function dockerRunning(start) {
  if (!has('docker')) return false;
  if (run('docker', ['info']).ok) return true;
  if (!start) return false;
  if (WIN && fs.existsSync(DOCKER_APP)) spawn(DOCKER_APP, [], { detached: true, stdio: 'ignore' }).unref();
  if (MAC) run('open', ['-a', 'Docker']);
  say('      waiting for Docker Desktop ...');
  for (let i = 0; i < 100; i++) { await sleep(3000); refreshPath(); if (run('docker', ['info']).ok) return true; }
  return false;
}

async function startSyson(cfg) {
  const env = { ...process.env, IMAGE: cfg.image || 'syson-chat:local' };
  if (!live('docker', [...COMPOSE, 'up', '-d'], { env })) fail('Could not start the SysON containers.');
  if (!(await waitFor(SYSON, 'SysON on port 8081'))) fail(`SysON did not answer in 5 minutes: docker logs ${PROJECT_NAME}-app-1`);
}

// The SysON projects of this setup: the model's, then the extra folders'. Each has a folder and an editing context id.
function projectsOf(cfg) {
  const list = [];
  if (cfg.model) list.push({ folder: cfg.model, entry: cfg });
  for (const e of cfg.extra || []) if (e && e.folder) list.push({ folder: e.folder, entry: e });
  return list;
}

// The .sysml file a folder's project is made from: the largest one, as the bridge's live sync picks it.
function modelFile(folder) {
  const files = fs.readdirSync(folder).filter((f) => /\.sysml$/i.test(f)).map((f) => path.join(folder, f));
  if (!files.length) fail(`No .sysml file in ${folder}.`);
  return files.sort((a, b) => fs.statSync(b).size - fs.statSync(a).size)[0];
}

async function projectExists(ec) {
  if (!ec) return false;
  const r = await gql('query($id:ID!){viewer{editingContext(editingContextId:$id){id}}}', { id: ec });
  return Boolean(r?.data?.viewer?.editingContext);
}

async function projectIdOf(ec) {
  const r = await gql('query{viewer{projects(first:500){edges{node{id currentEditingContext{id}}}}}}');
  const edge = (r?.data?.viewer?.projects?.edges || []).find((e) => e.node.currentEditingContext?.id === ec);
  return edge?.node.id || null;
}

function importProject(folder) {
  const file = modelFile(folder);
  say(`      importing ${path.basename(file)} into a new SysON project ...`);
  const r = run(PYTHON, ['-I', path.join(KIT, 'setup', 'import_model.py'), file, path.basename(folder), '--syson', SYSON]);
  if (!r.ok) fail(`Could not import ${file} into SysON: ${r.err || r.out}`);
  const ids = JSON.parse(r.out.split('\n').pop());
  ok(`SysON project: ${SYSON}/projects/${ids.project}/edit`);
  return ids;
}

// Makes the folder's project new: deletes the old one if it is still in SysON, imports the file, forgets the old sync state.
// Saves the config at once: a later step that fails must not leave a project SysON has but the config forgets.
async function newProject(p, cfg) {
  const old = p.entry.project;
  if (old && (await projectExists(old))) {
    const pid = await projectIdOf(old);
    if (pid) await gql('mutation($i:DeleteProjectInput!){deleteProject(input:$i){__typename}}', { i: { id: crypto.randomUUID(), projectId: pid } });
  }
  const ids = importProject(p.folder);
  p.entry.project = ids.editingContext;
  p.entry.projectId = ids.project;
  if (old) {
    fs.rmSync(path.join(KIT, 'bridge', 'sync-state', `${old}.json`), { force: true });
    moveChat(old, ids.editingContext);
  }
  saveConfig(cfg);
}

// The panel's conversation is kept per SysON project: the new project carries on the old one's (the bridge is stopped).
function moveChat(from, to) {
  const file = path.join(KIT, 'bridge', 'sessions.json');
  if (!fs.existsSync(file)) return;
  const sessions = JSON.parse(fs.readFileSync(file, 'utf8'));
  if (!(from in sessions)) return;
  sessions[to] = sessions[from];
  delete sessions[from];
  fs.writeFileSync(file, JSON.stringify(sessions, null, 1));
}

// ---------------------------------------------------------------- the chat bridge
function bridgeArgs(cfg) {
  const sync = projectsOf(cfg).map((p) => p.entry.project).filter(Boolean);
  const args = [path.join(KIT, 'bridge', 'bridge.mjs'), '--mode', cfg.mode || 'ask', '--cwd', cfg.model,
    '--plugin-dir', cfg.plugin, '--sysml-mcp', path.join(cfg.opensysml, SYSML_MCP), '--python', PYTHON,
    '--map', path.join(KIT, 'bridge', 'map.json')];
  if (cfg.task) args.push('--task', cfg.task);
  if (cfg.workspace) args.push('--root', cfg.workspace);
  if (sync.length) args.push('--sync', sync.join(','));
  return args;
}

function writeMap(cfg) {
  const map = {};
  for (const e of cfg.extra || []) if (e && e.project && e.folder) map[e.project] = e.folder;
  fs.writeFileSync(path.join(KIT, 'bridge', 'map.json'), JSON.stringify(map, null, 1));
}

async function startBridge(cfg) {
  if (await answers(`${BRIDGE}/health`)) { ok('the bridge is already running'); return; }
  writeMap(cfg);
  const log = fs.openSync(LOG_FILE, 'a');
  fs.writeSync(log, `\n==== ${new Date().toISOString()} start\n`);
  const child = spawn(process.execPath, bridgeArgs(cfg), { cwd: KIT, detached: true, stdio: ['ignore', log, log], windowsHide: true });
  fs.writeFileSync(PID_FILE, String(child.pid));
  child.unref();
  for (let i = 0; i < 20 && !(await answers(`${BRIDGE}/health`)); i++) await sleep(1000);
  if (!(await answers(`${BRIDGE}/health`))) fail(`The bridge did not start: see ${LOG_FILE}`);
  ok('the bridge is running');
}

// Stops only the bridge this kit started (its process id is in bridge/bridge.pid).
async function stopBridge() {
  if (!fs.existsSync(PID_FILE)) { if (await answers(`${BRIDGE}/health`)) skip('a bridge started some other way is running: close it by hand'); return; }
  const pid = Number(fs.readFileSync(PID_FILE, 'utf8'));
  try { process.kill(pid); say('      stopped the bridge (an answer still being written is cut off)'); } catch { /* already gone */ }
  fs.rmSync(PID_FILE, { force: true });
  for (let i = 0; i < 10 && (await answers(`${BRIDGE}/health`)); i++) await sleep(500);
}

function openBrowser(url) {
  if (WIN) run('cmd', ['/c', 'start', '', url]);
  else run(MAC ? 'open' : 'xdg-open', [url]);
}

// ---------------------------------------------------------------- setup
async function setup() {
  const cfg = readConfig();
  if (CHECK) say('Checking only: nothing is installed or changed.');

  step('[1/7] Docker Desktop');
  if (has('docker') || fs.existsSync(DOCKER_APP)) ok('Docker Desktop');
  else if (install('Docker Desktop', 'Docker.DockerDesktop', '--cask docker')) {
    say(WIN ? '      Docker Desktop is installed. Restart Windows, open Docker Desktop once to accept its terms, then run setup again.'
      : '      Docker Desktop is installed. Open it once to accept its terms, then run setup again.');
    return;
  }
  const dockerUp = await dockerRunning(!CHECK);
  if (dockerUp) ok('Docker is running'); else if (CHECK) say('      (Docker is not running now; start opens it)'); else fail('Docker Desktop did not start.');

  step('[2/7] Git, Node.js, Python');
  if (has('git')) ok('Git'); else install('Git', 'Git.Git', 'git');
  ok(`Node.js ${process.version}`);
  const py = has(PYTHON) && /Python 3\.(1\d|[2-9]\d)/.test(run(PYTHON, ['--version']).out);
  if (py) ok(`Python 3 (${PYTHON})`); else install('Python 3.10+', 'Python.Python.3.12', 'python');

  step('[3/7] Claude Code');
  // Through the shell on Windows: Claude Code may be claude.cmd (npm), which Node starts only that way.
  const claude = () => (WIN ? run('claude auth status', [], { shell: true }) : run('claude', ['auth', 'status']));
  if (has('claude')) ok('Claude Code'); else install('Claude Code', 'Anthropic.ClaudeCode', '--cask claude-code');
  if (has('claude')) {
    let status = null;
    try { status = JSON.parse(claude().out); } catch { /* not JSON: not logged in or an old version */ }
    if (status?.loggedIn) ok(`logged in (${status.authMethod})`);
    else if (CHECK) miss('Claude Code login');
    else { say('      Log in with your own Claude account in the window that opens; setup continues afterwards.'); (WIN ? live('claude auth login', [], { shell: true }) : live('claude', ['auth', 'login'])); }
  }

  step('[4/7] sysml plugin, OpenSysML');
  let plugin = cfg.plugin;
  if (!(plugin && fs.existsSync(path.join(plugin, '.claude-plugin', 'plugin.json')))) plugin = PLUGIN_IN_KIT;
  if (fs.existsSync(path.join(plugin, '.claude-plugin', 'plugin.json'))) ok(`sysml plugin: ${plugin}`); else miss('sysml plugin (chat-kit/sysml-plugin)');
  cfg.plugin = plugin;
  let osml = cfg.opensysml;
  if (!(osml && fs.existsSync(path.join(osml, SYSML_MCP)))) osml = findFile(path.join(TOOLS, 'OpenSysML'), SYSML_MCP);
  if (osml) ok(`OpenSysML: ${osml}`);
  else if (CHECK) miss('OpenSysML');
  else osml = await downloadOpenSysml();
  cfg.opensysml = osml;

  step('[5/7] SysON image');
  cfg.image = cfg.image || 'syson-chat:local';
  const haveImage = dockerUp && run('docker', ['image', 'inspect', cfg.image]).ok;
  if (haveImage) ok(`image ${cfg.image}`);
  else if (CHECK) miss(`image ${cfg.image}${fs.existsSync(TAR) ? ' (syson-chat-image.tar is here: setup loads it)' : ' (setup can build it)'}`);
  else if (fs.existsSync(TAR)) {
    say('      loading the SysON image from syson-chat-image.tar (a few minutes) ...');
    if (!live('docker', ['load', '-i', TAR])) fail('docker load failed.');
    ok(`image ${cfg.image}`);
  } else if (canBuild()) {
    say('      The SysON image is not on this computer. It can be built from this repository: 10-20 minutes,');
    say('      with JDK 21, Maven, Node, Docker and gh logged in with the read:packages scope.');
    if (!(await yes('Build it now?'))) fail('Build it later with build/build.sh, or put syson-chat-image.tar next to setup, then run setup again.');
    buildImage();
  } else fail(`The SysON image ${cfg.image} is missing: put syson-chat-image.tar next to setup, then run setup again.`);

  step('[6/7] Folders');
  let model = cfg.model;
  if (!(model && fs.existsSync(model))) {
    if (CHECK) { miss('model folder'); model = null; } else model = await ask('Folder of the model (it holds the .sysml file; it may be a new folder with an empty .sysml):');
  }
  if (model) {
    model = path.resolve(model);
    if (!fs.existsSync(model)) fail(`No folder ${model}.`);
    ok(`model: ${modelFile(model)}`);
    cfg.model = model;
    // The bridge commits every chat turn and every SysON edit: the model folder must be its own git repository
    // (a folder inside another repository would send the commits there).
    const top = git(model, 'rev-parse', '--show-toplevel');
    const own = top.ok && path.resolve(top.out).toLowerCase() === model.toLowerCase();
    if (own) ok('model folder is a git repository');
    else if (CHECK) miss('git repository in the model folder');
    else {
      git(model, 'init', '-q'); git(model, 'add', '-A');
      git(model, '-c', 'user.name=SysON chat', '-c', 'user.email=syson-chat@localhost', 'commit', '-q', '-m', 'Model as given to setup');
      ok('model folder is now a git repository');
    }
  }
  if (!cfg.task && !CHECK && !cfg.taskAsked) {
    const task = await ask('Folder of the task (prompt, inputs, rubric); leave empty if there is none:');
    if (task) cfg.task = path.resolve(task);
    cfg.taskAsked = true;
  }
  if (cfg.task) { if (fs.existsSync(cfg.task)) ok(`task: ${cfg.task}`); else fail(`No folder ${cfg.task}.`); }
  else say('      no task folder (the panel then has no task bundle and no task review)');
  if (!cfg.workspace && cfg.model) {
    // The panel opens only files under the workspace: the folder that holds both the model and the task.
    let ws = path.dirname(cfg.model);
    if (cfg.task) while (ws && !(cfg.task.toLowerCase() + path.sep).startsWith(ws.toLowerCase() + path.sep) && ws !== path.dirname(ws)) ws = path.dirname(ws);
    cfg.workspace = ws;
  }
  cfg.mode = cfg.mode || 'ask';
  cfg.extra = cfg.extra || [];

  step('[7/7] SysON project');
  if (CHECK) {
    if (!cfg.project) miss('SysON project of the model');
    else if (dockerUp && (await answers(SYSON)) && !(await projectExists(cfg.project))) miss('SysON project (not in SysON any more: start re-imports it)');
    else ok(`SysON project ${cfg.project}`);
  } else if (cfg.model) {
    await startSyson(cfg);
    for (const p of projectsOf(cfg)) {
      if (await projectExists(p.entry.project)) ok(`SysON project of ${path.basename(p.folder)}`); else await newProject(p, cfg);
    }
  }

  if (CHECK) {
    if (missing.length) { say(); say(`Missing: ${missing.join(', ')}. Run setup without --check to install them.`); process.exitCode = 1; }
    else { say(); say('Everything is in place.'); }
    return;
  }
  saveConfig(cfg);
  say(`Saved ${CONFIG}`);
  shortcut();
  say(`Setup done. Start with ${WIN ? 'the "SysON Chat" shortcut on the desktop (or syson-chat.bat)' : 'syson-chat.command'}.`);
}

function findFile(dir, name) {
  if (!fs.existsSync(dir)) return null;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isFile() && e.name === name) return dir;
    if (e.isDirectory()) { const f = findFile(full, name); if (f) return f; }
  }
  return null;
}

async function downloadOpenSysml() {
  const dest = path.join(TOOLS, 'OpenSysML');
  fs.mkdirSync(dest, { recursive: true });
  const archive = path.join(dest, path.basename(OPENSYSML_URL));
  say(`      downloading OpenSysML 0.13.0 (${path.basename(OPENSYSML_URL)}) from its GitHub release ...`);
  const r = await fetch(OPENSYSML_URL);
  if (!r.ok) fail(`Could not download ${OPENSYSML_URL} (${r.status}).`);
  fs.writeFileSync(archive, Buffer.from(await r.arrayBuffer()));
  if (!live('tar', ['-xf', archive, '-C', dest])) fail(`Could not unpack ${archive}.`);
  fs.rmSync(archive);
  const found = findFile(dest, SYSML_MCP);
  if (!found) fail(`The OpenSysML download has no ${SYSML_MCP}.`);
  if (!WIN) fs.chmodSync(path.join(found, SYSML_MCP), 0o755);
  ok(`OpenSysML: ${found}`);
  return found;
}

// ---------------------------------------------------------------- the image, built from this repository
function bash() {
  if (!WIN) return 'bash';
  // Git for Windows' bash, not WSL's: git.exe sits in <Git>\cmd, bash.exe in <Git>\bin.
  const gitExe = run('where', ['git']).out.split(/\r?\n/)[0];
  const b = gitExe && path.join(path.dirname(path.dirname(gitExe)), 'bin', 'bash.exe');
  return b && fs.existsSync(b) ? b : null;
}
const repoTop = () => { const r = git(KIT, 'rev-parse', '--show-toplevel'); return r.ok ? path.resolve(r.out) : null; };
const canBuild = () => Boolean(bash() && fs.existsSync(BUILD) && repoTop() && fs.existsSync(path.join(repoTop(), 'backend')));
function buildImage() {
  say(`      building the SysON image; logs in ${path.join(KIT, 'build', 'logs')} ...`);
  if (!live(bash(), [BUILD])) fail(`The build failed: see ${path.join(KIT, 'build', 'logs')}.`);
}

// ---------------------------------------------------------------- start, stop
async function start() {
  const cfg = readConfig();
  if (!cfg.model) fail('No syson-chat.config.json: run setup first.');
  if (CHECK) {
    say(`image:  ${cfg.image}`);
    say(`bridge: node ${bridgeArgs(cfg).map((a) => (/\s/.test(a) ? `"${a}"` : a)).join(' ')}`);
    return;
  }
  step('[1/4] Docker');
  if (!(await dockerRunning(true))) fail('Docker Desktop did not start in 5 minutes.');
  step('[2/4] SysON');
  await startSyson(cfg);
  // Projects SysON no longer has (a new database): imported again from their files, with the bridge stopped,
  // since it keeps the conversations and the sync by project.
  for (const p of projectsOf(cfg)) {
    if (p.entry.project && (await projectExists(p.entry.project))) continue;
    await stopBridge();
    say(`      the SysON project of ${path.basename(p.folder)} is not in SysON: importing it from the file`);
    await newProject(p, cfg);
  }
  step('[3/4] Chat bridge with live sync');
  await startBridge(cfg);
  step('[4/4] Opening SysON');
  openBrowser(SYSON);
}

async function stop() {
  await stopBridge();
  live('docker', [...COMPOSE, 'stop']);
  say(`Stopped. SysON's projects are kept in the Docker volume ${PROJECT_NAME}_pgdata.`);
}

// ---------------------------------------------------------------- update
function updateRepo(dir, what) {
  const top = git(dir, 'rev-parse', '--show-toplevel');
  if (!top.ok) return skip(`${what} is not a git checkout`);
  const t = top.out;
  const branch = git(t, 'rev-parse', '--abbrev-ref', 'HEAD').out;
  const upstream = git(t, 'rev-parse', '--abbrev-ref', '@{u}');
  if (!upstream.ok) return skip(`${what} (branch ${branch} follows no GitHub branch)`);
  if (!git(t, 'fetch', '-q').ok) return skip(`${what} (could not reach GitHub)`);
  const behind = Number(git(t, 'rev-list', '--count', `HEAD..${upstream.out}`).out);
  const ahead = Number(git(t, 'rev-list', '--count', `${upstream.out}..HEAD`).out);
  if (!behind) return ok(`${what} (${branch} is up to date)`);
  if (ahead) return skip(`${what} has ${ahead} commit(s) of its own on ${branch}: merge by hand`);
  if (git(t, 'status', '--porcelain', '--untracked-files=no').out) return skip(`${what} has uncommitted changes: commit or discard them, then update again`);
  note(`${what}: ${behind} new commit(s) on ${upstream.out}`);
  git(t, 'log', '--oneline', `HEAD..${upstream.out}`).out.split('\n').slice(0, 10).forEach((l) => say(`               ${l}`));
  if (CHECK) return false;
  if (!git(t, 'merge', '-q', '--ff-only', upstream.out).ok) fail(`Could not update ${what}.`);
  return true;
}

async function update() {
  const cfg = readConfig();
  if (!cfg.model) fail('No syson-chat.config.json: run setup first.');
  if (CHECK) say('Checking only: nothing is downloaded or restarted.');
  let changed = false;

  step('[1/3] Kit and sysml plugin');
  changed = updateRepo(KIT, 'kit (with the sysml plugin)') === true || changed;
  if (cfg.plugin && !path.resolve(cfg.plugin).startsWith(KIT)) changed = updateRepo(cfg.plugin, 'sysml plugin') === true || changed;

  step('[2/3] SysON image');
  const image = cfg.image || 'syson-chat:local';
  if (!(await dockerRunning(false))) skip('Docker is not running: start it, then update again');
  else {
    const created = run('docker', ['image', 'inspect', '-f', '{{.Created}}', image]);
    if (fs.existsSync(TAR) && (!created.ok || fs.statSync(TAR).mtime > new Date(created.out))) {
      note(`image ${image} from syson-chat-image.tar`);
      if (!CHECK) { if (!live('docker', ['load', '-i', TAR])) fail('docker load failed.'); changed = true; }
    } else if (image.includes('/')) {
      // A published image (registry/name:tag): pull it; Docker downloads only what changed.
      if (CHECK) say(`      check    docker pull ${image}`);
      else {
        const before = run('docker', ['image', 'inspect', '-f', '{{.Id}}', image]).out;
        if (!live('docker', ['pull', '-q', image])) fail(`docker pull ${image} failed.`);
        if (run('docker', ['image', 'inspect', '-f', '{{.Id}}', image]).out !== before) { note(`image ${image}`); changed = true; } else ok(`image ${image}`);
      }
    } else if (canBuild()) {
      // Built here from the SysON source: compare the commit the image was built from with the source now.
      const built = run('docker', ['image', 'inspect', '-f', '{{index .Config.Labels "syson-chat.commit"}}', image]).out;
      const stale = !built || built === '<no value>' || !git(repoTop(), 'diff', '--quiet', built, 'HEAD', '--', 'backend', 'frontend').ok;
      if (!stale) ok(`image ${image} (built from the current SysON source)`);
      else if (flag('rebuild') && !CHECK) { note(`image ${image}: building from the SysON source (10-20 minutes)`); buildImage(); changed = true; }
      else note(`image ${image} is older than the SysON source: run update with --rebuild to build it`);
    } else ok(`image ${image} (no newer image to get)`);
  }

  step('[3/3] Restart');
  if (CHECK) { say(changed ? '      SysON and the bridge would restart' : '      nothing to restart'); return; }
  await stopBridge();
  await start();
}

// ---------------------------------------------------------------- reimport
async function reimport() {
  const cfg = readConfig();
  if (!cfg.model) fail('No syson-chat.config.json: run setup first.');
  const list = projectsOf(cfg);
  say('This rebuilds the SysON project of each model folder from its .sysml file:');
  list.forEach((p) => say(`  - ${p.folder}`));
  say('The model itself is kept (it is the file). Lost: the layout of diagrams you arranged by hand, and the walkthrough.');
  if (!flag('yes') && !(await yes('Continue?'))) return;
  if (!(await dockerRunning(true))) fail('Docker is not running.');
  await stopBridge();
  await startSyson(cfg);
  for (const p of list) await newProject(p, cfg);
  saveConfig(cfg);
  await startBridge(cfg);
  say('Done.');
}

// ---------------------------------------------------------------- desktop shortcut (Windows)
function shortcut() {
  if (!WIN) return;
  // Written every time, so it follows the kit when the kit moves.
  const ps = `$l = Join-Path ([Environment]::GetFolderPath('Desktop')) 'SysON Chat.lnk'; ` +
    `$s = (New-Object -ComObject WScript.Shell).CreateShortcut($l); $s.TargetPath = '${path.join(KIT, 'syson-chat.bat').replace(/'/g, "''")}'; $s.Arguments = 'start'; ` +
    `$s.WorkingDirectory = '${KIT.replace(/'/g, "''")}'; $s.Save(); Write-Output $l`;
  const r = run('powershell', ['-NoProfile', '-Command', ps]);
  if (r.out) say(`Desktop shortcut: ${r.out}`);
}

// ----------------------------------------------------------------
const COMMANDS = { setup, start, stop, update, reimport };
if (!COMMANDS[command]) {
  say('Usage: node setup/kit.mjs setup|start|stop|update|reimport [--check] [--dry-run] [--rebuild] [--yes]');
  process.exit(command === 'help' ? 0 : 1);
}
try {
  await COMMANDS[command]();
} catch (e) {
  say(); say(color(31, e instanceof Stop ? e.message : e.stack || String(e)));
  process.exitCode = 1;
}
