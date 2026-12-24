// RIVALS edge entry point: serves the game page from Workers Static Assets, answers /info, and
// hands each /ws WebSocket straight to the Room Durable Object of its room (the Worker is not in the
// data path). The intent is in the URL: /ws?host=1 opens a new room under a random code,
// /ws?join=CODE goes to that room's object. A bare /ws is a page from before protocol v2.
import { CODE_RE, MSG, CLOSE, limitsFrom, randomCode, roomStub } from './config.js';

import { gate, QUOTA } from './admission.js';
import { SECURITY_HEADERS } from './headers.js';
import pairing from './relay_pair.cjs';
export { Admission } from './admission.js';
export { Room } from './room.js';

const PAGES = new Set(['/', '/index.html', '/rivals.html']);

// The build stamp of the served page, read from the <meta name="build"> that build.mjs writes right after
// <head>. Cached for the life of the isolate (a new deploy restarts the Worker, so the cache never goes stale).
const BUILD_META = /<meta name="build" content="([^"]*)"/;
let cachedBuild = null;
async function buildFromAssets(env, url) {
  if (cachedBuild !== null) return cachedBuild;
  cachedBuild = '';
  try {
    const res = await env.ASSETS.fetch(new Request(new URL('/rivals.html', url)));
    if (!res.ok && res.status !== 304) return cachedBuild;
    const reader = res.body.getReader();
    const chunks = [];
    let got = 0, text = '';
    while (got < 8192) {
      const { value, done } = await reader.read();
      if (done) break;
      chunks.push(value); got += value.byteLength;
      const merged = new Uint8Array(got);
      for (let i = 0, off = 0; i < chunks.length; i++) { merged.set(chunks[i], off); off += chunks[i].byteLength; }
      text = new TextDecoder().decode(merged);
      const m = BUILD_META.exec(text);
      if (m) { cachedBuild = m[1]; break; }
    }
    reader.cancel().catch(() => {});
  } catch { /* asset missing: empty build */ }
  return cachedBuild;
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    try {
      if (url.pathname === '/ws') return await connect(request, env, url);
      if (request.method !== 'GET' && request.method !== 'HEAD') return new Response(null, { status: 405, headers: { allow: 'GET, HEAD' } });
      if (url.pathname === '/info') return await info(url, request.method, env);
      if (PAGES.has(url.pathname)) return await page(request, env, url);
      if (/^\/packs\/pack-[a-z0-9]+(?:-[a-z0-9]+)*-[0-9a-f]{16}\.bin$/.test(url.pathname)) {
        const headers = new Headers(request.headers);
        headers.delete('range');
        const asset = await env.ASSETS.fetch(new Request(request, { headers }));
        if (asset.ok || asset.status === 304) {
          const out = new Headers(asset.headers);
          out.set('cache-control', 'public, max-age=31536000, immutable, no-transform');
          out.set('content-type', 'application/octet-stream');
          out.set('accept-ranges', 'none');
          out.set('x-content-type-options', 'nosniff');
          return new Response(asset.body, { status: asset.status, headers: out });
        }
      }
      return new Response('not found', { status: 404, headers: { 'content-type': 'text/plain', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' } });
    } catch (e) {
      console.error('relay request failed');
      return new Response('server error', { status: 500, headers: { 'content-type': 'text/plain', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' } });
    }
  },
};

// Same shape as server.js in public mode: no LAN addresses, so the page shares its own address; plus the
// served build stamp (server.js reads it from rivals.html, the worker from its static assets).
async function info(url, method, env) {
  const port = Number(url.port) || (url.protocol === 'https:' ? 443 : 80);
  const build = await buildFromAssets(env, url);
  return new Response(method === 'HEAD' ? null : JSON.stringify({ port, build, addresses: [] }), {
    headers: { ...SECURITY_HEADERS, 'content-type': 'application/json', 'cache-control': 'no-store', vary: 'Accept-Encoding' },
  });
}

// One asset, three paths. no-cache (not no-store) lets browsers revalidate with the ETag, so a
// returning player downloads the ~15 MB page only when it has changed.
async function page(request, env, url) {
  const res = await env.ASSETS.fetch(new Request(new URL('/rivals.html', url), request));
  const headers = new Headers(res.headers);
  for (const [k, v] of Object.entries(SECURITY_HEADERS)) headers.set(k, v);
  headers.set('Content-Security-Policy', SECURITY_HEADERS['Content-Security-Policy']
    .replace("connect-src 'self'", "connect-src 'self' " + (url.protocol === 'https:' ? 'wss://' : 'ws://') + url.host));
  // Workers negotiates compression for HTML. Keep the ASSETS body and its encoding intact.
  if (!(headers.get('vary') || '').split(',').some(v => ['accept-encoding', '*'].includes(v.trim().toLowerCase()))) {
    headers.append('vary', 'Accept-Encoding');
  }
  headers.set('cache-control', 'no-cache'); // no no-transform here: it stops the edge compressing the page
  if (res.status === 200) headers.set('content-type', 'text/html; charset=utf-8');
  return new Response(res.body, { status: res.status, headers });
}

// Host: pick a random code and pass the upgrade to that Room with mode=create. The Room answers
// 409 if the code is in use; then try another. Join: pass the upgrade to the named Room, which
// always accepts it and answers the join message itself (a browser cannot read a refused
// upgrade's status). The returned 101 response is piped natively by the runtime.
async function connect(request, env, url) {
  if ((request.headers.get('Upgrade') || '').toLowerCase() !== 'websocket') {
    return new Response('Expected a WebSocket upgrade', { status: 426, headers: { 'content-type': 'text/plain', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' } });
  }
  const origin = request.headers.get('Origin');
  if (origin && origin !== url.origin) return new Response(null, { status: 403 });
  const join = url.searchParams.get('join');
  const host = join === null && url.searchParams.has('host');
  // budgets are per visitor: an IPv6 address counts as its /64 (relay_pair.cjs addressBucket)
  const ip = pairing.addressBucket(request.headers.get('CF-Connecting-IP') || 'local');
  for (let i = 0; i < limitsFrom(env).codeTries; i++) {
    const code = host ? randomCode() : (join || '').toUpperCase().trim();
    const valid = CODE_RE.test(code);
    const lease = await gate(env).reserve(ip, valid ? code : 'invalid', join !== null);
    if (!lease) return new Response('busy', { status: 429 });
    try {
      if (!valid || lease.missing) return errorSocket(join === null ? MSG.outdated : MSG.noRoom, lease, env);
      const dest = new URL('https://room/ws');
      dest.search = new URLSearchParams({ code, mode: host ? 'create' : 'join', lease: lease.id, until: lease.until });
      const res = await roomStub(env, code).fetch(new Request(dest, request));
      if (res.status === 101) return res;
      if (!host || res.status !== 409) { await gate(env).release(lease.id); return res; }
    } catch (err) { await gate(env).release(lease.id); throw err; }
    await gate(env).release(lease.id);
  }
  return new Response('busy', { status: 503 });
}

// A socket that answers its first host / join with an error. An old (v1) page keeps its socket
// open briefly so it can display the refresh message. All pending sockets have a deadline.
function errorSocket(msg, lease, env) {
  const [client, server] = Object.values(new WebSocketPair());
  server.accept();
  const end = () => { try { server.close(CLOSE.refused, 'refused'); } catch { /* already closed */ } };
  const timer = setTimeout(end, QUOTA.pendingMs);
  server.addEventListener('close', () => { clearTimeout(timer); gate(env).release(lease.id).catch(() => {}); }, { once: true });
  server.addEventListener('message', () => {
    try { server.send(JSON.stringify({ t: 'error', msg })); } finally { if (msg !== MSG.outdated) end(); }
  }, { once: true });
  return new Response(null, { status: 101, webSocket: client });
}
