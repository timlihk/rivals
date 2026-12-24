#!/usr/bin/env node
// RIVALS LAN server: serves rivals.html and relays match messages between the players of a room over
// WebSocket (protocol v2: rooms of up to MAX_MEMBERS, member ids, roster, sender id stamped here).
// No dependencies.   usage: node server.js [port]      (default 8080)
//   env: HOST (0.0.0.0), PUBLIC=1 (behind a proxy: no LAN addresses, no room logs), MAX_ROOMS (200),
//        MAX_CLIENTS (500), MAX_MEMBERS (8), RATE_PER_SEC (256), RATE_BURST (512), IDLE_MS (900000)
const http = require('http'), fs = require('fs'), path = require('path'), os = require('os'), crypto = require('crypto');
const { pathToFileURL } = require('url');

const PORT = +(process.argv[2] || process.env.PORT || 8080);
const HOST = process.env.HOST || '0.0.0.0';
// PUBLIC=1: hosted on the internet behind a proxy. Players share the page's own address, so LAN addresses stay private.
const PUBLIC = process.env.PUBLIC === '1';
const MAX_ROOMS = +(process.env.MAX_ROOMS || 200), MAX_CLIENTS = +(process.env.MAX_CLIENTS || 500);
const MAX_MEMBERS = Math.max(2, Math.min(8, +(process.env.MAX_MEMBERS || 8)));
const MAX_BYTES = 262144, NAME_MAX = 12, PROTOCOL = 2;
// Token bucket per socket, same numbers and rules as the edge relay (edge/src/ratelimit.js).
const LIMITS = { ratePerSec: +(process.env.RATE_PER_SEC || 256), burst: +(process.env.RATE_BURST || 512) };
const MSG = {
  noRoom: 'No match has that code. Check with the host.',
  full2: 'That match already has two players.',
  full: (cap) => 'That match is full (' + cap + ' players).',
  busy: 'The server is busy. Try again in a minute.',
  outdated: 'This page is out of date. Refresh to play.',
  kicked: 'The host removed you from the match.',
  // the host's page is away (another app, a locked screen) and its seat is held for it (GRACE): not "busy"
  hostAway: 'The host’s game is not open right now (another app or a locked screen). Ask the host to go back to the game, then join again.',
};
// Close-frame reasons a page reads. 1008 'join limit' is the one src/hud_room_feedback.js maps to its
// "too many wrong codes" text; the edge relay sends the same pair (edge/src/config.js REASON).
const REASON = Object.freeze({ joinLimit: 'join limit' });
let clients = 0;
const FILE = path.join(__dirname, 'rivals.html');
const PACK_DIR = path.join(__dirname, 'packs');
let packResolve = null;
let packManifest = null;
const rooms = new Map();
const ALPHA = 'ABCDEFGHJKLMNPQRSTUVWXYZ';

// Walk parsed JSON before serialization or application coercion. Depth is checked before descent.
const MAX_DEPTH = 24, MAX_VALUES = 8400, MAX_BATCH = 64, BYTES_PER_TOKEN = 2048;
// the same numbers for the parity test (test/relay_parity.test.mjs) and the edge copy (edge/src/wire.js)
const WIRE = Object.freeze({ maxDepth: MAX_DEPTH, maxValues: MAX_VALUES, maxBatch: MAX_BATCH, bytesPerToken: BYTES_PER_TOKEN });
function wireCost(m, bytes, members) {
  let left = MAX_VALUES;
  function safe(value, depth) {
    if (--left < 0 || depth > MAX_DEPTH) return false;
    if (typeof value === 'number') return Number.isFinite(value);
    if (!value || typeof value !== 'object') return true;
    for (const key in value) {
      if (key === '__proto__' || key === 'prototype' || key === 'constructor' || !safe(value[key], depth + 1)) return false;
    }
    return true;
  }
  if (!m || typeof m !== 'object' || Array.isArray(m) || !safe(m, 0)) return 0;
  if (Array.isArray(m.to) && m.to.length > members) return 0;
  const batch = m.t === 'relay' && m.d?.t === 'b' ? m.d.m : undefined;
  if (m.d?.t === 'b' && (!Array.isArray(batch) || !batch.length || batch.length > MAX_BATCH ||
      batch.some(item => !item || typeof item.t !== 'string' || item.t === 'b'))) return 0;
  return Math.max(1, Math.ceil(bytes / BYTES_PER_TOKEN), batch?.length || 0);
}

const SECURITY_HEADERS = {
  'Content-Security-Policy': "default-src 'self'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval'; script-src-attr 'none'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; connect-src 'self' blob: data:; worker-src 'self' blob:; media-src 'self' data: blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'; manifest-src data:",
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'DENY',
  'Referrer-Policy': 'no-referrer',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()',
};

const positive = (name, fallback) => {
  const value = Number(process.env[name]);
  return Number.isSafeInteger(value) && value > 0 ? value : fallback;
};
// misses: wrong codes / failed resumes per socket; addressMisses: the same per address (players on one home
// address shares it); resumes: resume attempts per address; attempts: room openings per address. Per window.
const POLICY = { perAddress: positive('MAX_PER_ADDRESS', 64), addresses: 4096, attempts: 32, misses: 6, addressMisses: 12, resumes: 64, sharedMisses: 48, upgrades: 96, visitors: 16,
  pageReads: 48, packReads: 384, window: 60000, headerMs: positive('HEADER_MS', 10000),
  // 900 s: the same idle limit as the edge relay (edge/src/config.js IDLE_MINUTES 15). A client that sends
  // nothing for this long is dropped; src/net.js keepalives every NET.keepaliveMs keep a quiet lobby alive.
  // pendingMs drops a socket that never speaks; notInRoomMs is the deadline a socket that has spoken but is
  // not in a room yet gets instead (a person mistyping a code), refreshed by each host / join attempt.
  pendingMs: positive('PENDING_MS', 10000), notInRoomMs: positive('NOT_IN_ROOM_MS', 60000),
  idleMs: positive('IDLE_MS', 900000), fragments: 64, buffered: 524288, humanMax: 99 };
// Legacy standalone copies still host and join by code without the optional pairing directory.
let directory, pairing;
try {
  pairing = require('./src/relay_pair.cjs');
  directory = new pairing.PairDirectory(positive('PAIR_MS', 60000), crypto.webcrypto);
} catch (e) { if (e.code !== 'MODULE_NOT_FOUND') throw e; }
const CONTROL = new Set(['resume', 'seek', 'confirm', 'leave']);
const GRACE = positive('RESUME_MS', 45000), HEARTBEAT = positive('HEARTBEAT_MS', 12000);
// A seat whose page went away while its room has no match running (a duel before Start, a team lobby, an end
// screen) is held this long instead: a host who switched to a chat app to send the code, a locked screen. During a
// match the shorter GRACE stays, because a held seat there keeps the others waiting. The host page says whether its
// match is running ({ t: 'phase', live: 0 | 1 }, see onPhase). Until the host page has said so (an older page, a
// host just promoted) r.live is undefined and GRACE applies, so an old page never gets the long hold mid-match.
const LOBBY_GRACE = positive('LOBBY_RESUME_MS', 180000);
const graceOf = (r) => (r.live === false ? Math.max(GRACE, LOBBY_GRACE) : GRACE);
const secret = () => crypto.randomBytes(24).toString('hex');
// This process's id, in every welcome and every refused resume: a page whose seat came from another process knows
// at once that the relay restarted (a deploy) and its room is gone, instead of retrying the resume until the
// join limit closes it as if it had guessed codes (src/net_reconnect.js relayBoot).
const BOOT = crypto.randomBytes(8).toString('hex');
const secretOK = s => typeof s === 'string' && /^[a-f0-9]{48}$/.test(s);
const equalKey = (a, b) => secretOK(a) && secretOK(b) && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
if (directory) setInterval(() => directory.expire(), Math.min(directory.window, 1000)).unref();
const active = new Map(), visitors = new Map(), attempts = new Map();
function visitorAddress(req, trustedPeer = PUBLIC && process.env.TRUSTED_TUNNEL_IP) {
  const visitor = req.headers['cf-connecting-ip'];
  if (!trustedPeer || req.socket.remoteAddress !== trustedPeer ||
      typeof visitor !== 'string' || !require('node:net').isIP(visitor)) return null;
  return visitor;
}
const quotaSalt = crypto.randomBytes(32);
// budgets are per visitor: an IPv6 address counts as its /64 (relay_pair.cjs addressBucket)
const quotaKey = ip => crypto.createHmac('sha256', quotaSalt).update(pairing?.addressBucket ? pairing.addressBucket(ip) : ip).digest('hex');
const address = req => quotaKey(visitorAddress(req) || req.socket.remoteAddress);
function limited(ip, limit) {
  const entry = attempts.get(ip);
  if (!entry && attempts.size >= POLICY.addresses && attempts.values().next().value.until > Date.now()) return true;
  return entry && entry.until > Date.now() && entry.count >= limit;
}
function admission(ip, limit = POLICY.attempts) {
  const now = Date.now();
  for (const [key, entry] of attempts) {
    if (entry.until > now) break;
    attempts.delete(key);
  }
  let entry = attempts.get(ip);
  if (!entry) {
    if (attempts.size >= POLICY.addresses) return false;
    entry = { until: now + POLICY.window, count: 0 };
    attempts.set(ip, entry);
  }
  return ++entry.count <= limit;
}

function lanAddresses() {
  const out = [];
  const ifs = os.networkInterfaces();
  for (const name of Object.keys(ifs)) {
    for (const a of ifs[name] || []) if (a.family === 'IPv4' && !a.internal) out.push(a.address);
  }
  return out;
}

// ---- HTTP representation negotiation (HTML and /info only) ----
const zlib = require('node:zlib');
function encodings(header) {
  const qualities = new Map();
  for (const item of (header || '').toLowerCase().split(',')) {
    const [coding, parameter] = item.trim().split(/\s*;\s*/);
    const q = parameter === undefined ? 1 : /^q=(?:0(?:\.\d{0,3})?|1(?:\.0{0,3})?)$/.test(parameter) ? Number(parameter.slice(2)) : 0;
    qualities.set(coding, q);
  }
  const q = name => qualities.get(name) ?? (name === 'identity'
    ? (qualities.get('*') === 0 ? 0 : 0.001) : qualities.get('*') || 0);
  return ['br', 'gzip', 'identity'].filter(name => q(name) > 0).sort((a, b) => q(b) - q(a));
}
// Cache only digest promises. The descriptor used for validation is the one served,
// even if the release is replaced between negotiation and the response.
const pageCache = new Map();
const readChunk = require('node:util').promisify(fs.read);
const HASH_CHUNK_BYTES = 64 * 1024;
async function* fileChunks(opened, hash) {
  let offset = 0;
  while (offset < opened.size) {
    const chunk = Buffer.allocUnsafe(Math.min(opened.size - offset, HASH_CHUNK_BYTES));
    const { bytesRead } = await readChunk(opened.fd, chunk, 0, chunk.length, offset);
    if (!bytesRead) throw new Error('File changed during verification');
    offset += bytesRead;
    const bytes = chunk.subarray(0, bytesRead);
    hash.update(bytes);
    yield bytes;
  }
}

async function digestFile(opened, encoding) {
  const hash = crypto.createHash('sha256'), decoded = crypto.createHash('sha256');
  const chunks = fileChunks(opened, hash);
  if (encoding) {
    const decoder = encoding === 'br' ? zlib.createBrotliDecompress() : zlib.createGunzip();
    await require('node:stream/promises').pipeline(chunks, decoder, async stream => {
      for await (const chunk of stream) decoded.update(chunk);
    });
  } else {
    for await (const _ of chunks) { /* fileChunks updates the wire digest */ }
  }
  const digest = hash.digest('hex');
  return { etag: '"' + digest + '"', source: encoding ? decoded.digest('hex') : digest };
}

async function representation(file, encoding) {
  const opened = openRegular(file);
  if (!opened) return null;
  try {
    let cached = pageCache.get(file);
    if (!cached || cached.key !== opened.key) {
      cached = { key: opened.key, value: digestFile(opened, encoding) };
      pageCache.set(file, cached);
    }
    return { ...opened, ...await cached.value };
  } catch {
    fs.closeSync(opened.fd);
    return null;
  }
}

async function sendRepresentation(req, res, infoBody) {
  const page = infoBody == null, plain = page ? await representation(FILE) : null;
  if (page && !plain) { res.writeHead(404).end('not found'); return; }
  let chosen;
  try {
    for (const name of encodings(req.headers['accept-encoding'])) {
      let rep = plain, body;
      if (page && name !== 'identity') {
        rep = await representation(FILE + (name === 'br' ? '.br' : '.gz'), name);
        if (!rep) continue;
        if (rep.source !== plain.source) { fs.closeSync(rep.fd); continue; }
        chosen = rep;
      } else if (!page) {
        const bytes = Buffer.from(infoBody);
        body = name === 'br' ? zlib.brotliCompressSync(bytes) : name === 'gzip' ? zlib.gzipSync(bytes) : bytes;
        rep = { size: body.length, etag: '"' + crypto.createHash('sha256').update(body).digest('hex') + '"' };
      }
      const headers = { 'content-type': page ? 'text/html; charset=utf-8' : 'application/json',
        // no-cache, as the edge worker does: the strong ETag above lets a returning player revalidate the
        // page instead of downloading the whole 24 MB again; no-store would forbid even that. no-transform: a
        // proxy in front must not rewrite the page (some append an analytics script, which
        // the policy above refuses with a console error on every visit).
        'cache-control': page ? 'no-cache, no-transform' : 'no-store', vary: 'Accept-Encoding', etag: rep.etag, 'content-length': rep.size };
      if (name !== 'identity') headers['content-encoding'] = name;
      const tags = (req.headers['if-none-match'] || '').split(',').map(t => t.trim().replace(/^W\//, ''));
      const unchanged = tags.includes(rep.etag) || tags.includes('*');
      if (res.destroyed) return;
      res.writeHead(unchanged ? 304 : 200, headers);
      if (unchanged || req.method === 'HEAD' || !page) res.end(unchanged || req.method === 'HEAD' ? undefined : body);
      else {
        pipeOpened(res, rep);
        rep.fd = null; // the response stream owns this descriptor
      }
      return;
    }
    res.writeHead(406, { vary: 'Accept-Encoding' }).end();
  } finally {
    if (plain?.fd != null) fs.closeSync(plain.fd);
    if (chosen?.fd != null) fs.closeSync(chosen.fd);
  }
}

// The build stamp of the served page, read from the <meta name="build"> that build.mjs writes right after
// <head>. Cached on the file's identity key, so a replaced rivals.html is re-read on the next /info.
const buildCache = { key: null, build: '' };
function servedBuild() {
  const opened = openRegular(FILE);
  if (!opened) return '';
  if (buildCache.key === opened.key) { fs.closeSync(opened.fd); return buildCache.build; }
  try {
    const head = Buffer.alloc(4096);
    const n = fs.readSync(opened.fd, head, 0, head.length, 0);
    const m = /<meta name="build" content="([^"]*)"/.exec(head.toString('utf8', 0, n));
    buildCache.key = opened.key;
    buildCache.build = m ? m[1] : '';
  } finally {
    fs.closeSync(opened.fd);
  }
  return buildCache.build;
}

const server = http.createServer(function (req, res) {
  for (const [key, value] of Object.entries(SECURITY_HEADERS)) res.setHeader(key, value);
  res.setHeader('cache-control', 'no-store');
  const pathname = requestPath(req.url);
  if (!['GET', 'HEAD'].includes(req.method)) {
    res.writeHead(405, { allow: 'GET, HEAD' }); res.end('method not allowed'); return;
  }
  if (pathname === '/info') {
    sendRepresentation(req, res, JSON.stringify({ port: PORT, build: servedBuild(), addresses: PUBLIC || req.headers['cf-ray'] || req.headers['x-forwarded-for'] ? [] : lanAddresses() })).catch(() => res.destroy()); return;
  }
  if (['/', '/index.html', '/rivals.html'].includes(pathname)) {
    if (req.method === 'GET' && !admission('page:' + address(req), POLICY.pageReads)) {
      res.writeHead(429); res.end(); return;
    }
    const host = req.headers.host;
    if (typeof host === 'string' && /^(?:[a-z0-9.-]+|\[[a-f0-9:]+\])(?::[0-9]+)?$/i.test(host)) {
      // Explicit WS origins for Safari versions that treat WebSockets separately from 'self'.
      res.setHeader('Content-Security-Policy', SECURITY_HEADERS['Content-Security-Policy']
        .replace("connect-src 'self'", "connect-src 'self' ws://" + host + ' wss://' + host));
    }
    sendRepresentation(req, res).catch(() => res.destroy()); return;
  }
  if (tryPack(req, res)) return;
  res.writeHead(404, { 'content-type': 'text/plain' });
  res.end('not found');
});

server.maxConnections = MAX_CLIENTS + POLICY.perAddress;
server.headersTimeout = POLICY.headerMs;
server.requestTimeout = POLICY.headerMs;
server.on('connection', socket => {
  const ip = quotaKey(socket.remoteAddress);
  const count = active.get(ip) || 0;
  // every visitor behind the tunnel shares its one address: that peer gets the process cap (maxConnections)
  // and each visitor its own caps at the request and the upgrade (POLICY.visitors, pageReads, upgrades)
  const tunnel = PUBLIC && !!process.env.TRUSTED_TUNNEL_IP && socket.remoteAddress === process.env.TRUSTED_TUNNEL_IP;
  if (count >= POLICY.perAddress && !tunnel) return socket.destroy();
  active.set(ip, count + 1);
  const deadline = setTimeout(() => socket.destroy(), POLICY.headerMs);
  socket.headerDeadline = deadline;
  socket.once('close', () => {
    clearTimeout(deadline);
    const remaining = active.get(ip) - 1;
    if (remaining) active.set(ip, remaining); else active.delete(ip);
  });
});
server.prependListener('request', req => clearTimeout(req.socket.headerDeadline));

// ---- minimal WebSocket (RFC 6455): text frames, ping/pong, close ----
function sendFrame(socket, op, data) {
  if (!socket.writable || socket.writableEnded) return;
  if (socket.writableLength + data.length > POLICY.buffered) return socket.destroy();
  const len = data.length;
  let head;
  if (len < 126) head = Buffer.from([0x80 | op, len]);
  else if (len < 65536) { head = Buffer.alloc(4); head[0] = 0x80 | op; head[1] = 126; head.writeUInt16BE(len, 2); }
  else { head = Buffer.alloc(10); head[0] = 0x80 | op; head[1] = 127; head.writeUInt32BE(0, 2); head.writeUInt32BE(len, 6); }
  socket.write(Buffer.concat([head, data]));
}
function sendText(c, text) { if (c && !c.gone) sendFrame(c.socket, 1, Buffer.from(text)); }
function sendJSON(c, obj) { sendText(c, JSON.stringify(obj)); }
function drop(socket) {
  if (socket.destroyed || socket.writableEnded) return;
  socket.end();
  const deadline = setTimeout(() => socket.destroy(), 1000);
  socket.once('close', () => clearTimeout(deadline));
}
// close frame with a status code (1008 policy, 1009 too big, 4003 kicked), then end the socket
function closeWith(socket, code, reason) {
  if ([1002, 1008, 1009, 4003, 4004].includes(code)) socket.terminal = true;
  const body = Buffer.alloc(2 + Buffer.byteLength(reason || ''));
  body.writeUInt16BE(code, 0); if (reason) body.write(reason, 2);
  try { sendFrame(socket, 8, body); } catch (e) { /* ignore */ }
  drop(socket);
}
function attach(socket, onText, onClose, controlAllowed) {
  const header = Buffer.alloc(14);
  let used = 0, needed = 2, payload = null, filled = 0, op, fin;
  let parts = [], partLen = 0, closed = false, deadline;
  const finish = () => { if (!closed) { closed = true; clearTimeout(deadline); onClose(); } };
  const reject = (code, reason) => { closeWith(socket, code, reason); finish(); };
  socket.on('data', chunk => {
    let offset = 0;
    while (!closed && !socket.writableEnded && offset < chunk.length) {
      if (!deadline) deadline = setTimeout(() => socket.destroy(), POLICY.pendingMs);
      if (!payload) {
        const n = Math.min(needed - used, chunk.length - offset);
        chunk.copy(header, used, offset, offset + n); used += n; offset += n;
        if (used < needed) continue;
        const marker = header[1] & 127;
        if (needed === 2) {
          needed += 4 + (marker === 126 ? 2 : marker === 127 ? 8 : 0);
          continue;
        }
        fin = !!(header[0] & 128); op = header[0] & 15;
        if (marker === 127 && header.readUInt32BE(2)) return reject(1009, 'message too big');
        const size = marker === 127 ? header.readUInt32BE(6) : marker === 126 ? header.readUInt16BE(2) : marker;
        if (size > MAX_BYTES || (op === 0 && partLen + size > MAX_BYTES)) return reject(1009, 'message too big');
        if (!(header[1] & 128) || (header[0] & 112) || ![0, 1, 8, 9, 10].includes(op) ||
            (op >= 8 && (!fin || size > 125)) || (op === 0 && !parts.length) ||
            (op === 1 && parts.length)) return reject(1002, 'invalid frame');
        if ((op === 0 || op >= 9 || !fin) && (!controlAllowed() || parts.length >= POLICY.fragments))
          return reject(1008, 'frame limit');
        payload = Buffer.allocUnsafe(size); filled = 0;
      }
      const n = Math.min(payload.length - filled, chunk.length - offset);
      for (let i = 0; i < n; i++) payload[filled + i] = chunk[offset + i] ^ header[needed - 4 + ((filled + i) & 3)];
      offset += n; filled += n;
      if (filled < payload.length) continue;
      if (op === 8) { closeWith(socket, 1000, ''); return finish(); }
      if (op === 9) sendFrame(socket, 10, payload);
      if (op < 2) {
        if (!fin || parts.length) { parts.push(payload); partLen += filled; }
        if (fin) {
          onText((parts.length ? Buffer.concat(parts, partLen) : payload).toString('utf8'));
          parts = []; partLen = 0;
        }
      }
      used = 0; needed = 2; payload = null;
      if (!parts.length) { clearTimeout(deadline); deadline = null; }
    }
  });
  socket.on('close', finish);
  socket.on('error', finish);
  // The HTTP server hands the upgraded socket over half-open-capable: a peer that sends FIN without a close
  // frame (a crashed tab, a killed app) would otherwise sit in CLOSE_WAIT, still counted, until POLICY.idleMs.
  socket.on('end', () => { finish(); socket.destroy(); });
}

// ---- rate limit: returns a new bucket each call (no mutation) ----
function take(bucket, now, cost = 1) {
  const tokens = Math.min(LIMITS.burst, bucket.tokens + ((now - bucket.t) / 1000) * LIMITS.ratePerSec);
  if (tokens >= cost) return { bucket: { tokens: tokens - cost, t: now, drops: tokens >= LIMITS.burst ? 0 : bucket.drops }, allowed: true, kill: false };
  const drops = bucket.drops + 1;
  return { bucket: { tokens, t: now, drops }, allowed: false, kill: drops > LIMITS.burst };
}

// ---- rooms: code -> { code, cap, hostId, next, members: Map id -> client (insertion = join order) } ----
const cleanName = (n, id) => (typeof n === 'string' ? n : '').replace(/[\u0000-\u001f\u007f-\u009f\p{Cf}]/gu, '').trim().slice(0, NAME_MAX).trim() || 'PLAYER ' + id;
const capOf = (v) => { const n = typeof v === 'number' ? Math.floor(v) : NaN; return Number.isFinite(n) && n >= 2 ? Math.min(n, MAX_MEMBERS) : MAX_MEMBERS; };
const rosterOf = (r) => ({ t: 'roster', host: r.hostId, members: Array.from(r.members.values(), (m) => ({ id: m.id, n: m.name })) });
const welcome = (r, c, t) => ({ t, v: PROTOCOL, room: r.code, me: c.id, host: r.hostId, roster: rosterOf(r).members,
  ...(c.token ? { token: c.token, grace: graceOf(r), boot: BOOT, away: [...r.members.values()].filter(m => m.gone).map(m => m.id) } : {}) });
function newCode() {
  let code;
  do { code = ''; for (let i = 0; i < 4; i++) code += ALPHA[crypto.randomInt(ALPHA.length)]; } while (rooms.has(code));
  return code;
}
function broadcast(r, obj, except) { const text = JSON.stringify(obj); for (const m of r.members.values()) if (m !== except) sendText(m, text); }

// A socket that never speaks is dropped (POLICY.pendingMs). Once a valid frame arrives it is a client:
// one that is not in a room is held by the join-attempt budget (c.misses / limited) and by this deadline
// instead, long enough for a person to mistype a code and try again. Every host / join attempt pushes it
// back (the budget still caps that), and it ends with the same clean 1008 'join limit' close the budget
// uses, which the page shows as its wrong-code cooldown, never a 1006 destroy.
function armNotInRoom(c) {
  clearTimeout(c.pending); c.pending = null;
  clearTimeout(c.hold);
  c.hold = setTimeout(() => { c.hold = null; closeWith(c.socket, 1008, REASON.joinLimit); }, POLICY.notInRoomMs);
}
// a member (or a gone socket) has no pending or not-in-room deadline
function clearDeadlines(c) {
  clearTimeout(c.pending); c.pending = null; clearTimeout(c.hold); c.hold = null;
}

function addMember(r, c, name, recovery) {
  clearDeadlines(c); c.room = r.code; c.id = r.next++; c.name = cleanName(name, c.id);
  if (recovery === 1 && pairing) enableRecovery(c);
  r.members.set(c.id, c);
}

function enableRecovery(c) {
  c.token = secret();
  c.lastBeat = Date.now();
  c.beat = setInterval(() => { if (Date.now() - c.lastBeat >= HEARTBEAT) c.socket.destroy(); }, Math.min(HEARTBEAT, 2000));
}

function depart(c) {
  clearInterval(c.beat);
  directory?.remove(c.pairId);
  const r = rooms.get(c.room);
  if (!r || !c.token || c.socket.terminal || r.members.get(c.id) !== c) return leave(c);
  if (r.hostId === c.id) r.adUntil = 0;
  holdSeat(r, c, graceOf(r));
  broadcast(r, { t: 'away', id: c.id });
}

function holdSeat(r, c, ms) {
  clearTimeout(c.expire);
  c.until = Date.now() + ms;
  c.expire = setTimeout(() => expireSeat(r, c), ms);
}

// The host page's match state ({ t: 'phase', live: 0 | 1 }). A change tells every page the grace a lost seat now
// gets ({ t: 'grace', ms }: its own reconnect window); a match that starts cuts seats already held for the lobby to
// GRACE from now, so a member gone during the lobby cannot hold up the match for minutes.
function onPhase(c, m) {
  const r = rooms.get(c.room), live = m.live === 1;
  if (!r || r.hostId !== c.id || r.live === live) return;
  const before = graceOf(r);
  r.live = live;
  if (live) for (const seat of r.members.values()) if (seat.gone && seat.until > Date.now() + GRACE) holdSeat(r, seat, GRACE);
  if (graceOf(r) !== before) broadcast(r, { t: 'grace', ms: graceOf(r) });
}
const phaseOK = (m, bytes) => bytes <= 64 && Object.keys(m).every(k => k === 't' || k === 'live') && (m.live === 0 || m.live === 1);

function expireSeat(r, c) {
  if (rooms.get(r.code) !== r || r.members.get(c.id) !== c) return;
  if (r.hostId !== c.id) return leave(c);
  rooms.delete(r.code);
  for (const member of r.members.values()) {
    clearTimeout(member.expire);
    clearInterval(member.beat);
    directory?.remove(member.pairId);
    member.token = null;
    if (member.gone) continue;
    sendJSON(member, { t: 'ended', msg: 'Host did not reconnect. Match ended.' });
    closeWith(member.socket, 4004, 'host timeout');
  }
}

function onResume(c, m) {
  if (c.room || c.misses >= POLICY.misses || !admission('resume:' + c.ip, POLICY.resumes) || limited(c.ip, c.shared ? POLICY.sharedMisses : POLICY.addressMisses))
    return closeWith(c.socket, 1008, REASON.joinLimit);
  const r = rooms.get(m.room), seat = r?.members.get(m.id);
  // the token of the previous welcome still counts until the page has used the new one (lostToken)
  const tokenOK = (s) => equalKey(s.token, m.token) || equalKey(s.prevToken, m.token);
  if (seat && !seat.gone && tokenOK(seat))
    return sendJSON(c, {t:'error', msg:'Seat unavailable.', boot: BOOT}); // a half-open old transport still owns this seat
  if (m.v !== PROTOCOL || !seat?.gone || !(seat.until > Date.now()) || !tokenOK(seat)) {
    c.misses++; admission(c.ip);
    return sendJSON(c, { t: 'error', msg: 'Seat unavailable.', boot: BOOT });
  }
  clearTimeout(seat.expire); clearDeadlines(c);
  // the new token is in the 'resumed' welcome; if that reply is lost (a second interruption) the page still has
  // the old one, which keeps working until this socket speaks (onText clears it)
  const prevToken = equalKey(seat.token, m.token) ? seat.token : seat.prevToken;
  seat.token = null; seat.prevToken = null;
  Object.assign(c, { room: r.code, id: seat.id, name: seat.name });
  r.members.set(c.id, c);
  enableRecovery(c);
  c.prevToken = prevToken;
  sendJSON(c, welcome(r, c, 'resumed'));
  broadcast(r, { t: 'back', id: c.id }, c);
}

async function onPair(c, m) {
  const r = rooms.get(c.room);
  if (!directory || !r || r.hostId !== c.id || !c.token || r.members.size >= r.cap ||
      (m.last !== undefined && !secretOK(m.last))) return sendJSON(c, { t: 'error', msg: 'Pairing unavailable. Try the room code.' });
  const now = Date.now();
  if (!(c.pairUntil > now)) { c.pairCount = 0; c.pairUntil = now + directory.window; }
  if (++c.pairCount > 8) return sendJSON(c, { t: 'error', msg: MSG.busy });
  const address = await directory.address(c.shared ? null : c.ip);
  const last = m.last && await directory.address('partner:' + m.last);
  if (c.gone || rooms.get(c.room) !== r || r.hostId !== c.id) return;
  if (m.t === 'seek') { r.invite = secret(); r.adUntil = Date.now() + directory.window; }
  sendJSON(c, directory.act(c.pairId, address, { room: r.code, invite: r.invite, name: m.name, created: r.created, last }, m.t === 'confirm'));
}

function leave(c) {
  clearInterval(c.beat); clearTimeout(c.expire);
  directory?.remove(c.pairId);
  c.token = null; c.prevToken = null;
  const r = rooms.get(c.room);
  const id = c.id;
  c.room = null; c.id = 0;
  if (!r || r.members.get(id) !== c) return;
  r.members.delete(id);
  if (!r.members.size) { rooms.delete(r.code); if (!PUBLIC) console.log('  room ' + r.code + ' closed'); return; }
  if (r.hostId === id) {
    r.adUntil = 0;
    const next = [...r.members.values()].find(member => !member.gone);
    if (!next) {
      for (const seat of r.members.values()) { clearTimeout(seat.expire); seat.token = null; }
      rooms.delete(r.code);
      return;
    }
    r.hostId = next.id;
    const before = graceOf(r);
    r.live = undefined; // unknown until the new host's page says (GRACE meanwhile)
    if (graceOf(r) !== before) broadcast(r, { t: 'grace', ms: graceOf(r) });
  }
  broadcast(r, rosterOf(r));
  broadcast(r, { t: 'peer', on: false, id });
}

function onHost(c, m) {
  if (m.v !== PROTOCOL) return sendJSON(c, { t: 'error', msg: MSG.outdated });
  if (!c.room) armNotInRoom(c); // an attempt by someone not in a room yet: give them the minute again
  const ownRoom = rooms.get(c.room);
  if (ownRoom) {
    if (ownRoom.hostId === c.id) return sendJSON(c, welcome(ownRoom, c, 'hosted'));
    return sendJSON(c, { t: 'error', msg: MSG.busy });
  }
  if (rooms.size >= MAX_ROOMS) return sendJSON(c, { t: 'error', msg: MSG.busy });
  if (!admission('host:' + c.ip)) return sendJSON(c, { t: 'error', msg: MSG.busy });
  leave(c);
  const r = { code: newCode(), cap: capOf(m.cap), hostId: 1, next: 1, members: new Map() };
  rooms.set(r.code, r);
  r.partner = secret();
  r.created = Date.now();
  addMember(r, c, m.name, m.recover);
  sendJSON(c, welcome(r, c, 'hosted'));
  if (!PUBLIC) console.log('  room ' + r.code + ' opened (up to ' + r.cap + ' players)');
}

function onJoin(c, m) {
  if (m.v !== PROTOCOL) return sendJSON(c, { t: 'error', msg: MSG.outdated });
  if (!c.room) armNotInRoom(c); // a wrong code is an attempt: the not-in-room deadline starts over
  const code = (typeof m.room === 'string' ? m.room : '').toUpperCase().trim();
  if (c.room && c.room !== code) return sendJSON(c, { t: 'error', msg: MSG.busy });
  if (c.misses >= POLICY.misses || limited(c.ip, c.shared ? POLICY.sharedMisses : POLICY.addressMisses)) return closeWith(c.socket, 1008, REASON.joinLimit);
  const r = rooms.get(code);
  if (!r) { c.misses++; admission(c.ip); return sendJSON(c, { t: 'error', msg: MSG.noRoom }); }
  if (m.invite !== undefined && (!(r.adUntil > Date.now()) || !equalKey(r.invite, m.invite))) return sendJSON(c, { t: 'error', msg: MSG.noRoom });
  if (r.members.get(r.hostId)?.gone) return sendJSON(c, { t: 'error', msg: MSG.hostAway });
  if (r.next > POLICY.humanMax && c.room !== code) return sendJSON(c, { t: 'error', msg: MSG.busy });
  if (c.room === code) return sendJSON(c, welcome(r, c, 'joined')); // already in it: same id, same room
  if (r.members.size >= r.cap) return sendJSON(c, { t: 'error', msg: r.cap === 2 ? MSG.full2 : MSG.full(r.cap) });
  leave(c);
  addMember(r, c, m.name, m.recover);
  sendJSON(c, welcome(r, c, 'joined'));
  if (r.members.size === r.cap) { directory?.remove(r.members.get(r.hostId).pairId); r.adUntil = 0; }
  for (const member of r.members.values()) if (member.token) sendJSON(member, { t: 'partner', key: r.partner });
  broadcast(r, rosterOf(r), c);
  broadcast(r, { t: 'peer', on: true, id: c.id }, c);
  if (!PUBLIC && r.members.size >= r.cap) console.log('  room ' + code + ' is full');
}

function onRelay(c, m) {
  const r = rooms.get(c.room);
  if (!r) return;
  const text = JSON.stringify({ t: 'relay', f: c.id, d: m.d });
  if (m.to === undefined || m.to === null) { for (const o of r.members.values()) if (o !== c) sendText(o, text); return; }
  const ids = Array.isArray(m.to) ? m.to.slice(0, MAX_MEMBERS) : [m.to];
  const seen = new Set();
  for (const id of ids) {
    const o = r.members.get(id);
    if (o && o !== c && !seen.has(id)) { seen.add(id); sendText(o, text); }
  }
}

function onKick(c, m) {
  const r = rooms.get(c.room);
  if (!r || r.hostId !== c.id || m.id === c.id) return;
  const o = r.members.get(m.id);
  if (!o) return;
  sendJSON(o, { t: 'error', msg: MSG.kicked });
  leave(o);
  if (!o.gone) closeWith(o.socket, 4003, 'kicked');
}

function onText(c, text) {
  const now = Date.now();
  const bytes = Buffer.byteLength(text), byteCost = Math.max(1, Math.ceil(bytes / BYTES_PER_TOKEN));
  const lim = take(c.bucket, now, byteCost);
  c.bucket = lim.bucket;
  if (lim.kill) { closeWith(c.socket, 1008, 'too many messages'); c.gone = true; leave(c); return; }
  if (!lim.allowed) return;
  let m;
  try { m = JSON.parse(text); } catch (e) { return; }
  const cost = wireCost(m, bytes, MAX_MEMBERS);
  if (!cost) return;
  if (cost > byteCost) {
    const extra = take(c.bucket, now, cost - byteCost);
    c.bucket = extra.bucket;
    if (extra.kill) return closeWith(c.socket, 1008, 'too many messages');
    if (!extra.allowed) return;
  }
  if (c.pending) armNotInRoom(c); // it spoke: no longer a socket that never said anything
  if (c.prevToken && m.t !== 'resume') c.prevToken = null; // it has the token of its 'resumed' welcome
  if ((m.t === 'host' || m.t === 'join') && m.recover !== undefined && m.recover !== 1)
    return sendJSON(c, { t: 'error', msg: 'Invalid room request.' });
  if (CONTROL.has(m.t) && (bytes > 256 || !pairing || !pairing.validControl(m))) return sendJSON(c, { t: 'error', msg: 'Invalid room request.' });
  if (m.t === 'ping' && Number.isFinite(m.ts)) c.lastBeat = now;
  if (m.t === 'resume') onResume(c, m);
  else if (m.t === 'leave' && c.room) { leave(c); closeWith(c.socket, 1000, 'left'); }
  else if (m.t === 'seek' || m.t === 'confirm') onPair(c, m).catch(() => sendJSON(c, { t: 'error', msg: MSG.busy }));
  else if (m.t === 'relay') onRelay(c, m);
  else if (m.t === 'ping' && Number.isFinite(m.ts)) sendJSON(c, { t: 'pong', ts: m.ts, st: now });
  else if (m.t === 'host') onHost(c, m);
  else if (m.t === 'join') onJoin(c, m);
  else if (m.t === 'kick') onKick(c, m);
  else if (m.t === 'phase' && phaseOK(m, bytes)) onPhase(c, m);
}

server.on('upgrade', function (req, socket, head) {
  clearTimeout(socket.headerDeadline);
  const origin = req.headers.origin;
  if (origin && (!URL.canParse(origin) || new URL(origin).host !== req.headers.host)) return drop(socket);
  const key = req.headers['sec-websocket-key'];
  if (clients >= MAX_CLIENTS) { drop(socket); return; }
  // /ws or /ws?host=1 / ?join=CODE (the intent matters to the edge relay only; here the first message decides)
  if (req.method !== 'GET' || req.headers['sec-websocket-version'] !== '13' ||
      typeof key !== 'string' || !/^[A-Za-z0-9+/]{22}==$/.test(key) || String(req.headers.upgrade || '').toLowerCase() !== 'websocket' || !/^\/ws(\?|$)/.test(req.url || '')) { drop(socket); return; }
  const visitor = visitorAddress(req);
  const ip = quotaKey(visitor || socket.remoteAddress);
  if (!admission('upgrade:' + ip, POLICY.upgrades)) return drop(socket);
  if (visitor) {
    const count = visitors.get(ip) || 0;
    if (count >= POLICY.visitors) return drop(socket);
    visitors.set(ip, count + 1);
    socket.once('close', () => {
      const n = visitors.get(ip) - 1;
      if (n) visitors.set(ip, n); else visitors.delete(ip);
    });
  }
  const accept = crypto.createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64');
  socket.write('HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ' + accept + '\r\n\r\n');
  socket.setNoDelay(true);
  const c = { socket: socket, room: null, id: 0, name: '', gone: false, bucket: { tokens: LIMITS.burst, t: Date.now(), drops: 0 } };
  c.pairId = secret(); c.ip = ip; c.misses = 0;
  c.shared = PUBLIC && !visitor;
  c.pending = setTimeout(() => socket.destroy(), POLICY.pendingMs);
  socket.setTimeout(POLICY.idleMs, () => socket.destroy());
  clients++;
  attach(socket, function (text) { if (!c.gone) onText(c, text); }, function () { clearDeadlines(c); clients--; c.gone = true; depart(c); }, () => {
    const limit = take(c.bucket, Date.now());
    c.bucket = limit.bucket; return limit.allowed;
  });
  if (head.length) socket.emit('data', head);
});

// Raw path only: WHATWG URL collapses ".." and decodes %2e before the gate can refuse them.
function requestPath(raw) {
  const s = typeof raw === 'string' && raw ? raw : '/';
  let end = s.length;
  const q = s.indexOf('?');
  const h = s.indexOf('#');
  if (q >= 0) end = q;
  if (h >= 0 && h < end) end = h;
  return s.slice(0, end) || '/';
}

function tryPack(req, res) {
  if (!packResolve) return false;
  let hit;
  try { hit = packResolve(requestPath(req.url), packManifest); }
  catch (e) { return false; }
  if (!hit || hit.status === 404) return false;
  if (!hit.ok) {
    const status = hit.status === 400 ? 400 : hit.status;
    res.writeHead(status, { 'content-type': 'text/plain', 'cache-control': 'no-store' });
    res.end(status === 400 ? 'bad request' : 'not found');
    return true;
  }
  servePack(req, res, hit);
  return true;
}

function openRegular(file, bytes) {
  let fd;
  try {
    fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
    const st = fs.fstatSync(fd);
    if (st.isFile() && (bytes === undefined || st.size === bytes)) return { fd, size: st.size, key: [st.dev, st.ino, st.ctimeMs, st.size].join('/') };
  } catch { /* absent, symlink, or inaccessible */ }
  if (fd !== undefined) fs.closeSync(fd);
  return null;
}

function streamFile(req, res, opened, type, cache) {
  res.writeHead(200, { 'content-type': type, 'cache-control': cache, 'content-length': opened.size, 'accept-ranges': 'none' });
  if (req.method === 'HEAD') { fs.closeSync(opened.fd); res.end(); return; }
  pipeOpened(res, opened);
}

function pipeOpened(res, opened) {
  const stream = fs.createReadStream(null, { fd: opened.fd, start: 0 });
  res.once('close', () => stream.destroy());
  stream.on('error', () => res.destroy());
  stream.pipe(res);
}

function servePack(req, res, hit) {
  if (req.method === 'GET' && !admission('pack:' + address(req), POLICY.packReads)) {
    res.writeHead(429); res.end(); return;
  }
  let opened;
  try {
    if (fs.realpathSync(PACK_DIR) === PACK_DIR && path.basename(hit.file) === hit.file)
      opened = openRegular(path.join(PACK_DIR, hit.file), hit.bytes);
  } catch { /* missing directory */ }
  if (!opened) { res.writeHead(404); res.end('not found'); return; }
  streamFile(req, res, opened, hit.contentType, hit.cacheControl);
}

// Import failure must not kill a relay that copied only server.js (lan-test, mp-test).
async function loadPackGate() {
  try {
    const href = pathToFileURL(path.join(__dirname, 'src', 'asset_pack_static.js')).href;
    const mod = await import(href);
    if (mod && typeof mod.resolvePackRequest === 'function') packResolve = mod.resolvePackRequest;
  } catch (e) {
    packResolve = null;
    return;
  }
  const manifestPath = path.join(PACK_DIR, 'manifest.json');
  try {
    if (fs.realpathSync(PACK_DIR) !== PACK_DIR) return;
    const opened = openRegular(manifestPath);
    if (!opened) return;
    let parsed;
    try { if (opened.size <= MAX_BYTES) parsed = JSON.parse(fs.readFileSync(opened.fd, 'utf8')); }
    finally { fs.closeSync(opened.fd); }
    if (parsed && typeof parsed === 'object' && parsed.packs && typeof parsed.packs === 'object') packManifest = parsed;
  } catch (e) {
    packManifest = null;
  }
}

function start() {
  server.listen(PORT, HOST, function () {
    // the time since the process started tells a slow restart on the host apart from slow work in this file
    const ready = ' (ready ' + Math.round(process.uptime() * 1000) + ' ms after process start)';
    if (PUBLIC) { console.log('RIVALS server (public mode) listening on ' + HOST + ':' + PORT + ready); return; }
    const addrs = lanAddresses();
    console.log('RIVALS LAN server is running');
    console.log('  On this computer:   http://localhost:' + PORT);
    if (addrs.length) for (const a of addrs) console.log('  On the other device: http://' + a + ':' + PORT + '   (same Wi-Fi / network)');
    else console.log('  (No network address found: connect the computer to Wi-Fi or Ethernet.)');
    console.log('Press Ctrl+C to stop.');
  });
}

if (require.main === module) loadPackGate().then(start, start);
module.exports = { attach, wireCost, sendFrame, visitorAddress,
  // the constants the parity test compares with the edge relay (test/relay_parity.test.mjs)
  PROTOCOL, MAX_BYTES, NAME_MAX, MAX_MEMBERS, ALPHA, LIMITS, POLICY, WIRE, MSG, REASON, SECURITY_HEADERS };
