import { readdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const usage = 'node relink.mjs PLAYLIST MUSIC_DIRECTORY [NEW_PLAYLIST]';
const key = s => s.normalize('NFC').toLowerCase();
async function main(args) {
  if (args[0] === '--help') return console.log(usage);
  if (![2, 3].includes(args.length)) throw Error(usage);
  const [input, root, output] = args;
  const index = new Map();
  async function visit(dir) {
    for (const entry of await readdir(dir, { withFileTypes: true })) {
      const file = path.join(dir, entry.name);
      if (entry.isDirectory()) await visit(file);
      if (!entry.isFile()) continue;
      const name = key(entry.name);
      if (!index.has(name)) index.set(name, []);
      index.get(name).push(file);
    }
  }
  const bytes = await readFile(input);
  const source = new TextDecoder('utf-8', { fatal: true }).decode(bytes);
  if (/^#EXT-X-/m.test(source)) throw Error('HLS streaming manifests are unsupported.');
  await visit(path.resolve(root));
  const lines = source.split(/(\r\n|\n|\r)/);
  const issues = [];
  let matched = 0;
  for (let i = 0; i < lines.length; i += 2) {
    const line = lines[i];
    if (!line.trim() || line.startsWith('#') || /^https?:\/\//i.test(line)) continue;
    const portablePath = line.replaceAll('\\', '/');
    const parts = portablePath.split('/').reverse().map(key);
    const originalPath = path.resolve(path.dirname(input), portablePath);
    let best = 0, winners = [];
    for (const file of index.get(parts[0]) ?? []) {
      if (file === originalPath) {
        winners = [file];
        break;
      }
      const elements = path.relative(root, file).split(path.sep).reverse();
      let n = 0;
      while (n < elements.length && key(elements[n]) === parts[n]) n++;
      if (n > best) { best = n; winners = []; }
      if (n === best) winners.push(file);
    }
    if (winners.length !== 1) {
      issues.push({ line: i / 2 + 1, entry: line, candidates: winners.sort() });
      continue;
    }
    matched++;
    if (output) {
      const relative = path.relative(path.dirname(path.resolve(output)), winners[0]).split(path.sep).join('/');
      lines[i] = relative.startsWith('#') ? './' + relative : relative;
    }
  }
  if (output && !issues.length) {
    const bom = bytes.subarray(0, 3).equals(Buffer.from([239,187,191])) ? '\uFEFF' : '';
    await writeFile(output, bom + lines.join(''), { flag: 'wx' });
  }
  console.log(JSON.stringify({ matched, issues, saved: issues.length ? null : output ?? null }, null, 2));
  if (issues.length) process.exitCode = 1;
}
main(process.argv.slice(2)).catch(error => { console.error(error.message); process.exitCode = 2; });
