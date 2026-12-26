// The picture tools' page server (tools/real-shots.mjs serve): the page asked for is the page tested. It used to
// send <dir>/rivals.html whatever --html named, so a build kept beside an older rivals.html was judged on that one.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { serve } from '../tools/real-shots.mjs';

async function withServer(pick, check) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'rivals-serve-'));
  fs.mkdirSync(path.join(dir, 'packs'));
  fs.writeFileSync(path.join(dir, 'rivals.html'), 'old build');
  fs.writeFileSync(path.join(dir, 'single.html'), 'new build');
  fs.writeFileSync(path.join(dir, 'packs/a.bin'), 'pack');
  const server = await serve(pick(dir), 0);
  const get = async (name) => { const r = await fetch(`http://127.0.0.1:${server.address().port}${name}`); return r.ok ? r.text() : r.status; };
  try { await check(get); } finally { server.closeAllConnections(); server.close(); fs.rmSync(dir, { recursive: true, force: true }); }
}

test('serve: a page is sent as /rivals.html whatever its file name, with the packs beside it', () =>
  withServer((dir) => path.join(dir, 'single.html'), async (get) => {
    assert.equal(await get('/rivals.html?q=high'), 'new build');
    assert.equal(await get('/packs/a.bin'), 'pack');
    assert.equal(await get('/single.html'), 404);
  }));

test('serve: a directory serves its rivals.html', () =>
  withServer((dir) => dir, async (get) => assert.equal(await get('/rivals.html'), 'old build')));

test('picture tools hand serve() the page, not its directory', () => {
  const root = path.resolve(import.meta.dirname, '../tools');
  const bad = fs.readdirSync(root, { recursive: true }).filter((f) => String(f).endsWith('.mjs')
    && /serve\(path\.dirname\(/.test(fs.readFileSync(path.join(root, f), 'utf8')));
  assert.deepEqual(bad, []);
});
