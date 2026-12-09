import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, writeFile, readFile, rm } from 'node:fs/promises';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

test('repair resolves album suffixes, preserves presentation and rejects uncertain matches', async t => {
  const dir = await mkdtemp(path.join(tmpdir(), 'playlist-'));
  t.after(() => rm(dir, {recursive:true, force:true}));
  const run = (...args) => spawnSync(process.execPath, [fileURLToPath(new URL('relink.mjs', import.meta.url)), ...args], {cwd:dir, encoding:'utf8'});
  for (const album of ['A','B']) {
    await mkdir(path.join(dir,'Music',album), {recursive:true});
    await writeFile(path.join(dir,'Music',album,'Été.flac'), '');
  }
  const playlist = '\uFEFF#EXTM3U\r\n#EXTINF:42,Été\r\nD:\\Old\\B\\E\u0301te\u0301.flac\r\nhttps://example.org/radio\r\n';
  await writeFile(path.join(dir,'old.m3u8'), playlist);
  assert.equal(run('old.m3u8','Music').status, 0);
  assert.equal(run('old.m3u8','Music','out.m3u8').status, 0);
  assert.equal(await readFile(path.join(dir,'out.m3u8'),'utf8'), playlist.replace(/D:.*flac/, 'Music/B/Été.flac'));
  assert.equal(run('old.m3u8','Music','out.m3u8').status, 2);
  await writeFile(path.join(dir,'Music','A','local.m3u8'), 'Été.flac\n');
  assert.equal(run('Music/A/local.m3u8','Music','moved.m3u8').status, 0);
  assert.equal(await readFile(path.join(dir,'moved.m3u8'),'utf8'), 'Music/A/Été.flac\n');
  await writeFile(path.join(dir,'old.m3u8'), 'Été.flac\nmissing.mp3\n');
  const failed = run('old.m3u8','Music','partial.m3u8');
  assert.equal(failed.status, 1);
  assert.deepEqual(JSON.parse(failed.stdout).issues.map(i => i.candidates.length), [2,0]);
  await assert.rejects(readFile(path.join(dir,'partial.m3u8')), {code:'ENOENT'});
});
