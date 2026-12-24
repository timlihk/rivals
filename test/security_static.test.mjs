import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import fs from 'node:fs/promises';
import http from 'node:http';
import net from 'node:net';
import path from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { connect, hostRoom } from './helpers/relay_client.mjs';
import { freePort } from '../tools/net-lib.mjs';

const root = path.resolve(import.meta.dirname, '..');
async function fixturePort() {
  if (process.env.RIVALS_SECURITY_PORT) return Number(process.env.RIVALS_SECURITY_PORT);
  return freePort();
}
const port = await fixturePort(), base = 'http://127.0.0.1:' + port;
function request(target, method = 'GET', headers = {}) {
  return new Promise((resolve, reject) => {
    const req = http.request(base, { path: target, method, headers, agent: false }, res => {
      const chunks = [];
      res.on('data', c => chunks.push(c));
      res.on('end', () => resolve({ status: res.statusCode, headers: res.headers, body: Buffer.concat(chunks).toString() }));
    });
    req.once('error', reject); req.end();
  });
}

test('Node serves only intended files and retains capacity after a refused admission', { timeout: 20000 }, async t => {
  const dir = await fs.mkdtemp(path.join(root, '.security-fixture-'));
  t.after(() => fs.rm(dir, { recursive: true, force: true }));
  await fs.mkdir(path.join(dir, 'packs'));
  await fs.mkdir(path.join(dir, 'src'));
  for (const file of ['server.js', 'src/asset_pack_static.js', 'src/asset_pack_format.js'])
    await fs.copyFile(path.join(root, file), path.join(dir, file));
  const hash = '1'.repeat(64), file = 'pack-test-' + hash.slice(0, 16) + '.bin', body = '0123456789abcdef';
  await fs.writeFile(path.join(dir, 'rivals.html'), 'fixture');
  await fs.writeFile(path.join(dir, 'packs', file), body);
  await fs.writeFile(path.join(dir, 'packs/manifest.json'), JSON.stringify({
    packs: { test: { name: 'test', file, sha256: hash, bytes: body.length } }
  }));
  // PENDING_MS is the admission deadline of a socket that never says anything (production 10 s).
  // NOT_IN_ROOM_MS is the deadline of a socket that has spoken but is not in a room yet (production 60 s).
  const proc = spawn(process.execPath, [path.join(dir, 'server.js'), String(port)], {
    env: { HOST: '127.0.0.1', PUBLIC: '1', TRUSTED_TUNNEL_IP: '127.0.0.1', MAX_ROOMS: '1', MAX_CLIENTS: '2', MAX_PER_ADDRESS: '4', HEADER_MS: '400', PENDING_MS: '2000', NOT_IN_ROOM_MS: '3000' }, stdio: ['ignore', 'pipe', 'pipe']
  });
  const exited = once(proc, 'exit');
  t.after(async () => { proc.kill(); await exited; });
  assert.equal(await Promise.race([once(proc.stdout, 'data').then(() => true), exited.then(() => false)]), true);
  const page = await request('/');
  assert.equal(page.body, 'fixture');
  // no-cache, not no-store: the strong ETag revalidates the 24 MB page instead of downloading it again
  assert.equal(page.headers['cache-control'], 'no-cache, no-transform'); // no-transform: the proxy must not inject its beacon
  assert.match(page.headers.etag, /^"[0-9a-f]{64}"$/);
  const revalidated = await request('/', 'GET', { 'if-none-match': page.headers.etag });
  assert.equal(revalidated.status, 304);
  assert.equal(revalidated.body, '');
  assert.equal(page.headers['x-content-type-options'], 'nosniff');
  assert.equal(page.headers['referrer-policy'], 'no-referrer');
  assert.match(page.headers['permissions-policy'], /microphone=\(\)/);
  assert.match(page.headers['content-security-policy'], /frame-ancestors 'none'/);
  assert.match(page.headers['content-security-policy'], /'wasm-unsafe-eval'/);
  assert.ok(!page.headers['content-security-policy'].includes("'unsafe-eval'"));
  const sidecar = path.join(dir, 'rivals.html.br');
  await fs.writeFile(sidecar, 'incomplete release');
  assert.equal((await request('/', 'GET', { 'accept-encoding': 'br' })).body, 'fixture');
  await fs.unlink(sidecar);
  await fs.symlink(path.join(dir, 'rivals.html'), sidecar);
  assert.equal((await request('/', 'GET', { 'accept-encoding': 'br' })).body, 'fixture');
  for (const pathname of ['/packs/../rivals.html', '/packs/%2e%2e/rivals.html', '/packs/%252e%252e/foo', '//[']) {
    assert.equal((await request(pathname)).status, 400, pathname);
  }
  const packed = await request('/packs/' + file, 'GET', { Range: 'bytes=1-2' });
  assert.equal(packed.body, body);
  assert.equal(packed.status, 200);
  assert.equal(packed.headers['accept-ranges'], 'none');
  assert.match(packed.headers['cache-control'], /immutable/);
  assert.equal(packed.headers['content-type'], 'application/octet-stream');
  await fs.rename(path.join(dir, 'packs'), path.join(dir, 'other'));
  await fs.symlink(path.join(dir, 'other'), path.join(dir, 'packs'));
  assert.equal((await request('/packs/' + file)).status, 404);
  await fs.unlink(path.join(dir, 'rivals.html'));
  await fs.symlink(path.join(dir, 'other', file), path.join(dir, 'rivals.html'));
  assert.equal((await request('/')).status, 404);

  const { h } = await hostRoom(base, { name: { toString: null }, cap: [] });
  const second = await connect(base);
  second.send({ t: 'host', v: 2 });
  assert.equal((await second.type('error')).t, 'error');
  await assert.rejects(connect(base));
  await second.close();
  const probe = await connect(base);
  probe.send({ t: 'ping', ts: { valueOf: 1 } });
  probe.send({ t: 'ping', ts: 1 });
  assert.equal((await probe.type('pong')).ts, 1);
  await probe.close(); await h.close();
  // An unclaimed upgrade that has spoken is not dropped at PENDING_MS any more: it is held for the
  // not-in-room deadline (NOT_IN_ROOM_MS) and ends with the clean 1008 'join limit' close the page maps,
  // so a slow person sees the refusal instead of "Disconnected" (test/relay_join_deadline.test.mjs).
  const idle = await connect(base);
  const pingedAt = Date.now();
  idle.send({ t: 'ping', ts: 0 });
  await idle.type('pong');
  const expired = await idle.closedP;
  const waited = Date.now() - pingedAt;
  assert.ok(waited >= 2500, 'a socket that spoke outlives PENDING_MS (2 s here): ' + waited);
  assert.equal(expired.code, 1008, 'the not-in-room deadline closes cleanly, not with a 1006 destroy');
  assert.equal(expired.reason, 'join limit');

  const partial = net.connect(port, '127.0.0.1');
  await once(partial, 'connect');
  partial.write('GET / HTTP/1.1\r\n');
  await once(partial, 'close');

  // 127.0.0.1 is the trusted tunnel here: it is held to the process cap (MAX_CLIENTS + MAX_PER_ADDRESS = 6),
  // not to MAX_PER_ADDRESS, because every visitor shares it (test/relay_visitor_caps.test.mjs)
  const sockets = [];
  for (let n = 0; n < 6; n++) {
    const sock = net.connect(port, '127.0.0.1');
    await once(sock, 'connect'); sockets.push(sock);
  }
  await assert.rejects(request('/info'));
  for (const sock of sockets) sock.destroy();
  await delay(20);
  assert.equal((await request('/info')).status, 200);

  for (let n = 0; n < 6; n++) {
    const guest = await connect(base);
    guest.send({ t: 'join', v: 2, room: 'NONE' });
    assert.equal((await guest.type('error')).t, 'error');
    await guest.close();
  }
  // A tunnel with a missing or mismatched peer address still admits a different player.
  const family = await hostRoom(base);
  const member = await connect(base);
  member.send({ t: 'join', room: family.room, v: 2 });
  assert.equal((await member.type('joined')).t, 'joined');
  await member.close(); await family.h.close();

  const visitor = { headers: { 'cf-connecting-ip': '192.0.2.12' } };
  for (let n = 0; n < 6; n++) {
    const miss = await connect(base, '', visitor);
    miss.send({ t: 'join', v: 2, room: 'NONE' });
    await miss.type('error');
    await miss.close();
  }
  const reconnect = await connect(base, '', visitor);
  reconnect.send({ t: 'join', v: 2, room: 'NONE' });
  assert.equal((await reconnect.closedP).code, 1008, 'a per-address join limit must close with 1008, not kill the socket (1006)');
  const other = await connect(base, '', { headers: { 'cf-connecting-ip': '192.0.2.13' } });
  other.send({ t: 'host', v: 2 });
  await other.type('hosted');
  await other.close();

  const limited = await connect(base);
  for (let n = 0; n < 6; n++) {
    limited.send({ t: 'join', v: 2, room: 'NONE' });
    await limited.type('error');
  }
  limited.send({ t: 'join', v: 2, room: 'NONE' });
  assert.equal((await limited.closedP).code, 1008, 'a per-connection join limit must close with 1008, not kill the socket (1006)');
});
