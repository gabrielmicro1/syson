// The Flow task bundle: prompt, attached files, golden, worked solution and rubric, ready to upload, with a README of what it holds.
// Used by the bridge (GET /bundle) and from the command line, so that Claude can write it for the engineer:
//   node bundle.mjs --task <task folder> --model <model folder> --out <file.zip>
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

// The task bundle the engineer downloads at the end: the model, the latest prompt, file list, inputs and rubric.
export function latest(dir, re) {
  if (!fs.existsSync(dir)) return null;
  const key = (f) => { const m = f.match(/_v(\d+)([a-z]*)/); return m ? Number(m[1]) * 100 + (m[2] ? m[2].charCodeAt(0) - 96 : 0) : -1; };
  const all = fs.readdirSync(dir).filter((f) => re.test(f)).sort((a, b) => key(a) - key(b));
  return all.length ? path.join(dir, all[all.length - 1]) : null;
}
// The task bundle for the Flow platform, in the order its task page asks for it, with a manifest of where each file came from.
export function bundleEntries(cwd, TASK, ROOT) {
  const rel = (p) => path.relative(ROOT, p).split(path.sep).join('/');
  const name = path.basename(TASK || cwd);
  const entries = [], rows = [], warnings = [], described = [];
  const add = (folder, f, note) => {
    if (!f || !fs.existsSync(f)) return;
    const data = fs.readFileSync(f);
    const zipped = `${folder}/${path.basename(f)}`;
    entries.push({ name: `${name}/${zipped}`, data });
    rows.push(`| \`${zipped}\` | ${note} | ${data.length.toLocaleString('en')} |`);
  };
  if (TASK) {
    const prompt = latest(path.join(TASK, 'prompt'), /_prompt_v.*\.(txt|md)$/);
    const pv = prompt && (prompt.match(/_prompt_(v\d+[a-z]*)/) || [])[1];
    const lists = path.join(TASK, 'prompt');
    const list = pv && fs.existsSync(path.join(lists, path.basename(prompt).replace(/_prompt_v.*$/, `_files_${pv}.md`)))
      ? path.join(lists, path.basename(prompt).replace(/_prompt_v.*$/, `_files_${pv}.md`)) : latest(lists, /_files_v.*\.md$/);
    const golden = latest(path.join(TASK, 'golden'), /_golden_v.*\.sysml$/);
    const worked = latest(path.join(TASK, 'golden'), /_worked_solution_v.*\.txt$/);
    const rubric = latest(path.join(TASK, 'rubric'), /_rubric_v.*\.json$/);
    add('1_prompt', prompt, 'prompt shown to the solver');
    // The files uploaded with the prompt: the first column of the table in the file list, nothing else.
    const listText = list ? fs.readFileSync(list, 'utf8') : '';
    const uploaded = [...listText.matchAll(/^\|\s*`([^`]+)`\s*\|/gm)].map((m) => m[1]);
    if (!list) warnings.push('No file list (prompt/<t>_files_v<P>.md): 2_files is empty.');
    for (const f of uploaded) {
      const found = path.join(TASK, 'inputs', f);
      if (fs.existsSync(found)) {
        add('2_files', found, 'attached file');
        // A row that says the file is a byte copy of another one: check that it still is.
        const row = (listText.split('\n').find((l) => l.startsWith(`| \`${f}\``)) || '');
        const copyOf = (row.match(/byte copy of `(?:inputs\/)?([^`]+)`/) || [])[1];
        const other = copyOf && path.join(TASK, 'inputs', copyOf);
        if (other && fs.existsSync(other) && !fs.readFileSync(other).equals(fs.readFileSync(found)))
          warnings.push(`\`${f}\` should be a byte copy of \`inputs/${copyOf}\`, and it is not (${fs.statSync(found).size.toLocaleString('en')} bytes, against ${fs.statSync(other).size.toLocaleString('en')}).`);
      }
      else warnings.push(`The file list names \`${f}\`, which is not in inputs/.`);
    }
    add('3_golden', golden, 'golden model (oracle only)');
    add('3_golden', worked, 'worked solution (platform only)');
    add('4_rubric', rubric, 'rubric');
    const paired = (listText.match(/golden\/([\w.-]+_golden_v[\w]+\.sysml)/) || [])[1];
    if (paired && golden && paired !== path.basename(golden)) warnings.push(`The file list pairs the prompt with \`${paired}\`; the bundle has the newest golden, \`${path.basename(golden)}\`.`);
    if (worked && pv && !path.basename(worked).includes(`_${pv}`)) warnings.push(`The worked solution \`${path.basename(worked)}\` is not of prompt ${pv}.`);
    // Each attached file's description and source, from the file list, for the platform form.
    for (const f of uploaded) {
      const cells = ((listText.split('\n').find((l) => l.startsWith(`| \`${f}\``)) || '').split('|').map((c) => c.trim()));
      if (cells[2]) described.push(`- \`2_files/${f}\`. Description: ${cells[2].replace(/\.?$/, '.')} Source: ${cells[3] || '(none given)'}.`);
    }
  } else warnings.push('No task folder (--task): the zip holds nothing.');
  const readme = [`# ${name}: task for the Flow platform`, '', 'Everything here goes to the task page, as it is.', '',
    '| File | What it is | Bytes |', '|---|---|---|', ...rows, '',
    ...(described.length ? ['## Attached files: description and source', '', ...described, ''] : [])].join('\n');
  entries.unshift({ name: `${name}/README.md`, data: Buffer.from(readme, 'utf8') });
  return { name, entries, warnings };
}
export function zip(entries) { // [{ name, data }] -> Buffer, deflate, no dependencies
  const parts = [], central = []; let offset = 0;
  for (const { name, data } of entries) {
    const n = Buffer.from(name, 'utf8'), body = zlib.deflateRawSync(data), crc = zlib.crc32(data);
    const h = Buffer.alloc(30); h.writeUInt32LE(0x04034b50, 0); h.writeUInt16LE(20, 4); h.writeUInt16LE(0x0800, 6); h.writeUInt16LE(8, 8);
    h.writeUInt32LE(crc, 14); h.writeUInt32LE(body.length, 18); h.writeUInt32LE(data.length, 22); h.writeUInt16LE(n.length, 26);
    const c = Buffer.alloc(46); c.writeUInt32LE(0x02014b50, 0); c.writeUInt16LE(20, 4); c.writeUInt16LE(20, 6); c.writeUInt16LE(0x0800, 8); c.writeUInt16LE(8, 10);
    c.writeUInt32LE(crc, 16); c.writeUInt32LE(body.length, 20); c.writeUInt32LE(data.length, 24); c.writeUInt16LE(n.length, 28); c.writeUInt32LE(offset, 42);
    parts.push(h, n, body); central.push(c, n); offset += 30 + n.length + body.length;
  }
  const cd = Buffer.concat(central), end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(entries.length, 8); end.writeUInt16LE(entries.length, 10);
  end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, cd, end]);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const arg = (k) => { const i = process.argv.indexOf(`--${k}`); return i > 0 ? process.argv[i + 1] : null; };
  const model = path.resolve(arg('model') || '.');
  const task = arg('task') ? path.resolve(arg('task')) : null;
  const { name, entries, warnings } = bundleEntries(model, task, path.resolve(arg('root') || path.join(model, '..', '..')));
  const out = path.resolve(arg('out') || path.join(model, 'outputs', `${name}_flow_bundle.zip`));
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, zip(entries));
  console.log(`${out}: ${entries.length} files`);
  console.log(entries.map((e) => `  ${e.name}`).join('\n'));
  console.log(warnings.length ? `Check before uploading:\n${warnings.map((w) => `- ${w}`).join('\n')}` : 'No problem found.');
}
