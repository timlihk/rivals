// Minimal relay protocol v2 client for tests (Node's global WebSocket): queues incoming JSON messages and
// waits for matching ones. Shared by test/relay_v2.test.mjs (server.js) and edge/test (wrangler dev).
export const V = 2;

export async function connect(base, intent = '', options) {
  const ws = new WebSocket(base.replace(/^http/, 'ws') + '/ws' + (intent ? '?' + intent : ''), options);
  const inbox = [];
  const waiters = [];
  let closed = null;
  ws.onmessage = (e) => {
    const m = JSON.parse(e.data);
    const i = waiters.findIndex((w) => w.pred(m));
    if (i >= 0) waiters.splice(i, 1)[0].resolve(m); else inbox.push(m);
  };
  const closedP = new Promise((r) => { ws.onclose = (e) => { closed = { code: e.code, reason: e.reason }; r(closed); }; });
  await new Promise((resolve, reject) => { ws.onopen = resolve; ws.onerror = () => reject(new Error('ws error')); });
  const c = {
    ws,
    send: (o) => ws.send(typeof o === 'string' ? o : JSON.stringify(o)),
    next(pred = () => true, ms = 3000) {
      const i = inbox.findIndex(pred);
      if (i >= 0) return Promise.resolve(inbox.splice(i, 1)[0]);
      return new Promise((resolve, reject) => {
        const w = { pred, resolve: (m) => { clearTimeout(w.to); resolve(m); } };
        w.to = setTimeout(() => { waiters.splice(waiters.indexOf(w), 1); reject(new Error('timeout waiting for message')); }, ms);
        waiters.push(w);
      });
    },
    type: (t, ms) => c.next((m) => m.t === t, ms),
    // resolves true if no message matching pred arrives within ms
    async none(pred = () => true, ms = 400) { try { await c.next(pred, ms); return false; } catch { return true; } },
    inbox,
    get closed() { return closed; },
    closedP,
    close: () => { try { ws.close(); } catch { /* ignore */ } return closedP; },
  };
  return c;
}

// opts: { name, cap }
export async function hostRoom(base, opts = {}) {
  const h = await connect(base, 'host=1');
  h.send({ t: 'host', v: V, ...opts });
  const hello = await h.type('hosted');
  return { h, room: hello.room, hello };
}

// reply: the joined message or the error
export async function joinRoom(base, room, opts = {}) {
  const g = await connect(base, 'join=' + encodeURIComponent(room));
  g.send({ t: 'join', v: V, room, ...opts });
  return { g, reply: await g.next((m) => m.t === 'joined' || m.t === 'error') };
}
