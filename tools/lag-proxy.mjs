// Test-only network conditioner: a TCP proxy that sits in front of the match server and delays every
// chunk in both directions, the way a long internet path does. Used by tools/lan-test.mjs (--lag ...).
//   startLagProxy({ target, lag, jitter, stall, stallEvery, loss, port }) -> { port, close() }
//   port: listen there (rejects when it is taken); absent: any free port
//   lag: player-to-player round trip in ms. Each browser socket is one leg in each direction and a
//        relayed message crosses two legs (sender up, receiver down), so every leg gets lag / 4.
//   jitter: ms of extra random delay per leg (0..jitter / 2), order kept (TCP never reorders).
//   stall: ms that every leg is held every stallEvery ms (Wi-Fi hiccup / TCP head-of-line blocking):
//          everything queued in the stall then arrives as one burst.
//   loss: share of chunks that are "retransmitted": they (and everything behind them) wait an extra
//         max(200, lag) ms, which is what a lost TCP segment looks like to the application.
import net from 'node:net';

function delayedPipe(from, to, cfg, clock) {
  let lastAt = 0, timer = null;
  const queue = [];
  const pump = () => {
    timer = null;
    const now = Date.now();
    while (queue.length && queue[0].at <= now) { const q = queue.shift(); if (!to.destroyed) to.write(q.buf); }
    if (queue.length) timer = setTimeout(pump, Math.max(1, queue[0].at - now));
  };
  from.on('data', (buf) => {
    const now = Date.now();
    let at = now + cfg.lag / 4 + (cfg.jitter ? cfg.random() * cfg.jitter / 2 : 0);
    if (cfg.loss > 0 && cfg.random() < cfg.loss) { at += Math.max(200, cfg.lag); cfg.retransmits++; }
    at = Math.max(at, lastAt, clock.blockedUntil);
    lastAt = at;
    queue.push({ at, buf });
    if (!timer) timer = setTimeout(pump, Math.max(1, at - now));
  });
  // a close (FIN) only travels after the data queued before it, so a WebSocket close frame is never lost
  from.on('close', () => { const end = () => to.end(); queue.length ? setTimeout(end, lastAt - Date.now() + 5) : end(); });
  from.on('error', () => to.destroy());
}

export function startLagProxy(o) {
  const cfg = { retransmits: 0, random: o.random || Math.random, lag: o.lag || 0, jitter: o.jitter || 0, loss: o.loss || 0 };
  const clock = { blockedUntil: 0 };
  const socks = new Set();
  let stallTimer = null;
  if (o.stall > 0) {
    const every = o.stallEvery || 9000;
    stallTimer = setInterval(() => { clock.blockedUntil = Date.now() + o.stall; }, every);
  }
  const server = net.createServer((client) => {
    const up = net.connect(o.target, '127.0.0.1');
    client.setNoDelay(true); up.setNoDelay(true);
    socks.add(client); socks.add(up);
    delayedPipe(client, up, cfg, clock);
    delayedPipe(up, client, cfg, clock);
    const gone = () => { socks.delete(client); socks.delete(up); };
    client.on('close', gone); up.on('close', gone);
  });
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(o.port || 0, '127.0.0.1', () => resolve({
      port: server.address().port,
      get retransmits() { return cfg.retransmits; },
      hold(ms) { clock.blockedUntil = Date.now() + ms; },
      condition({ lag = 0, jitter = 0, loss = 0 } = {}) { Object.assign(cfg, { lag, jitter, loss }); },
      close() { if (stallTimer) clearInterval(stallTimer); for (const s of socks) s.destroy(); server.close(); },
    }));
  });
}
