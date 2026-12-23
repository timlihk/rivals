// Raw WebSocket client for tools/net-fuzz.mjs: a plain TCP socket that does the upgrade itself, so the fuzzer
// can send frames a browser never would (bad lengths, unmasked, reserved bits, endless fragments) and can stop
// reading or writing at will (slow and half-open clients). Only ever pointed at a relay the fuzzer started.
import net from 'node:net';
import crypto from 'node:crypto';

export const OP = { cont: 0, text: 1, binary: 2, close: 8, ping: 9, pong: 10 };

// one client frame: masked unless told otherwise; len overrides the length field (a lie about the size)
export function frame(op, payload, { fin = true, mask = true, rsv = 0, len } = {}) {
  const data = Buffer.isBuffer(payload) ? payload : Buffer.from(String(payload));
  const size = len ?? data.length;
  const ext = size < 126 ? 0 : size < 65536 ? 2 : 8;
  const head = Buffer.alloc(2 + ext + (mask ? 4 : 0));
  head[0] = (fin ? 0x80 : 0) | (rsv & 0x70) | (op & 15);
  head[1] = (mask ? 0x80 : 0) | (ext === 0 ? size : ext === 2 ? 126 : 127);
  if (ext === 2) head.writeUInt16BE(size, 2);
  if (ext === 8) head.writeBigUInt64BE(BigInt(size), 2);
  if (!mask) return Buffer.concat([head, data]);
  const key = crypto.randomBytes(4);
  key.copy(head, 2 + ext);
  const body = Buffer.alloc(data.length);
  for (let i = 0; i < data.length; i++) body[i] = data[i] ^ key[i & 3];
  return Buffer.concat([head, body]);
}

// the upgrade request; headers: extra request headers (a visitor address for the trusted-tunnel mode)
export function upgradeRequest(port, headers = {}, path = '/ws') {
  const key = crypto.randomBytes(16).toString('base64');
  const lines = [`GET ${path} HTTP/1.1`, `Host: 127.0.0.1:${port}`, 'Upgrade: websocket', 'Connection: Upgrade',
    `Sec-WebSocket-Key: ${key}`, 'Sec-WebSocket-Version: 13', `Origin: http://127.0.0.1:${port}`];
  for (const [k, v] of Object.entries(headers)) lines.push(`${k}: ${v}`);
  return lines.join('\r\n') + '\r\n\r\n';
}

// parse server frames (unmasked, as RFC 6455 requires) out of a growing buffer
function readFrames(state, chunk, onText) {
  state.buf = Buffer.concat([state.buf, chunk]);
  for (;;) {
    const b = state.buf;
    if (b.length < 2) return;
    let len = b[1] & 127, off = 2;
    if (len === 126) { if (b.length < 4) return; len = b.readUInt16BE(2); off = 4; }
    else if (len === 127) { if (b.length < 10) return; len = Number(b.readBigUInt64BE(2)); off = 10; }
    if (b.length < off + len) return;
    const op = b[0] & 15, body = b.subarray(off, off + len);
    state.buf = b.subarray(off + len);
    if (op === OP.text) onText(body.toString('utf8'));
    if (op === OP.close) state.closeCode = len >= 2 ? body.readUInt16BE(0) : 1005;
  }
}

// open a raw socket and finish the upgrade; resolves { sock, send, sendRaw, inbox, closed } or null when refused
export function rawConnect(port, { headers = {}, timeoutMs = 3000 } = {}) {
  return new Promise((resolve) => {
    const sock = net.connect(port, '127.0.0.1');
    const state = { buf: Buffer.alloc(0), upgraded: false, closeCode: null };
    const inbox = [];
    let done = false;
    const finish = (v) => { if (!done) { done = true; clearTimeout(t); resolve(v); } };
    const t = setTimeout(() => { sock.destroy(); finish(null); }, timeoutMs);
    sock.on('error', () => finish(null));
    sock.on('close', () => { state.closed = true; finish(null); });
    sock.on('connect', () => sock.write(upgradeRequest(port, headers)));
    sock.on('data', (chunk) => {
      if (state.upgraded) { readFrames(state, chunk, (s) => inbox.push(s)); return; }
      state.buf = Buffer.concat([state.buf, chunk]);
      const end = state.buf.indexOf('\r\n\r\n');
      if (end < 0) return;
      if (!state.buf.subarray(0, 12).toString().includes('101')) { sock.destroy(); finish(null); return; }
      const rest = state.buf.subarray(end + 4);
      state.buf = Buffer.alloc(0);
      state.upgraded = true;
      if (rest.length) readFrames(state, rest, (s) => inbox.push(s));
      finish({
        sock, inbox, state,
        send: (o) => { if (!sock.destroyed) sock.write(frame(OP.text, typeof o === 'string' ? o : JSON.stringify(o))); },
        sendRaw: (buf) => { if (!sock.destroyed) sock.write(buf); },
        close: () => sock.destroy(),
      });
    });
  });
}

// wait until pred matches a parsed inbox message (JSON), or null after ms
export async function waitFor(client, pred, ms = 2000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    for (let i = 0; i < client.inbox.length; i++) {
      let m = null;
      try { m = JSON.parse(client.inbox[i]); } catch { /* not JSON */ }
      if (m && pred(m)) { client.inbox.splice(0, i + 1); return m; }
    }
    if (client.state.closed) return null;
    await new Promise((r) => setTimeout(r, 10));
  }
  return null;
}
