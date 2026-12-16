// A small stdio MCP client for OpenSysML's sysml-mcp.exe: one server per workspace root, tools called by name.
import { spawn } from 'node:child_process';
import readline from 'node:readline';

// Read when the server starts, after the bridge has set it from --sysml-mcp.
const sysmlMcpPath = () => process.env.SYSML_MCP || 'sysml-mcp';

export class SysmlMcp {
  constructor(root) {
    this.root = root; this.next = 1; this.waiting = new Map();
    this.proc = spawn(sysmlMcpPath(), [], { cwd: root, stdio: ['pipe', 'pipe', 'pipe'], windowsHide: true });
    readline.createInterface({ input: this.proc.stdout }).on('line', (line) => {
      let msg; try { msg = JSON.parse(line); } catch { return; }
      const w = this.waiting.get(msg.id); if (!w) return;
      this.waiting.delete(msg.id);
      msg.error ? w.reject(new Error(msg.error.message)) : w.resolve(msg.result);
    });
    this.proc.stderr.on('data', () => {});
    const fail = (why) => { this.dead = true; for (const w of this.waiting.values()) w.reject(new Error(why)); this.waiting.clear(); };
    this.proc.on('exit', () => fail('sysml-mcp exited'));
    this.proc.on('error', (e) => fail(`could not start sysml-mcp: ${e.message}`));
    this.proc.stdin.on('error', () => {});
    this.ready = this.rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'syson-sync', version: '1' } })
      .then(() => this.proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' }) + '\n'));
  }
  rpc(method, params) {
    if (this.dead) return Promise.reject(new Error('sysml-mcp is not running'));
    const id = this.next++;
    return new Promise((resolve, reject) => {
      this.waiting.set(id, { resolve, reject });
      this.proc.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
    });
  }
  async call(name, args) {
    await this.ready;
    const r = await this.rpc('tools/call', { name, arguments: args });
    const text = (r.content || []).map((c) => c.text || '').join('');
    if (r.isError) throw new Error(text);
    if (r.structuredContent) return r.structuredContent;
    try { return JSON.parse(text); } catch { return text; }
  }
  close() { this.proc.kill(); }
}
