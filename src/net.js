// LAN / online play: a tiny WebSocket client for relay protocol v2 (server.js or the edge relay).
// A room has up to `cap` members with relay-assigned ids; the relay keeps the roster, stamps the sender id
// (f) on every relayed message and broadcasts unless a message names its receivers (to).
//   host / join   the socket is opened per room, with the intent in the URL (/ws?host=1, /ws?join=CODE),
//                 which the edge relay needs to reach the right room object; server.js ignores it
//   clock         the relay's pong carries its time (st): NetClock keeps the offset to it, so every game
//                 message is stamped with server time (d.ts, ms) and receivers compute ages in one timebase
//   rate          at most rate.maxSendHz frames a second (the duel: NET.maxSendHz): messages queued in between
//                 go out together as one { t: 'b', m: [...] } (the relay charges both bytes
//                 and logical actions). tickMode (team rooms): nothing is sent early; the game's state tick calls flush(),
//                 so each tick is one frame, and a queue with no tick behind it goes out one tick later.
//   keepalive     the relay closes a socket that sends nothing for 900 s (server.js POLICY.idleMs, edge
//                 IDLE_MINUTES). Nothing else is sent while a lobby waits, an end screen is open or the page is
//                 hidden, so Net pings on its own timer every NET.keepaliveMs while the socket is open, whatever
//                 the game state. The pong is answered like any other but kept out of the clock estimate.
import { NET, NET_LIMITS } from './config_net.js';
import { SeatRecovery, validKey, RECOVERY } from './net_reconnect.js';
import { NetClock } from './net_interp.js';

const now = () => performance.now();
const PROTOCOL = 2;
const PING_BURST = 4, PING_BURST_GAP = 120; // pings right after hosting / joining, to settle the clock offset
const MSG_DOWN = 'Disconnected from the LAN server.';

export class Net {
  constructor() {
    this.recovery = new SeatRecovery(this);
    this.ws = null; this.room = null;
    this.me = 0;           // my member id in the room (0: not in a room)
    this.hostId = 0;       // the host's member id
    this.roster = [];      // [{ id, n }] in join order
    this.on = null;        // (msg, fromId) => void   game messages from other members
    this.onstatus = null;
    this.matchLive = null; // () => boolean, set by the game: the host tells the relay (syncPhase)  // (status, info) => void  'peer' (id) | 'left' (id) | 'roster' | 'error' (msg) | 'closed' (role)
    this.clock = new NetClock(NET);
    this._wait = {};
    this._burstT = null;
    this._keepT = null; this._ka = new Set(); // the keepalive timer and the pings waiting for a pong
    this.outbox = []; this.direct = new Map(); this._lastFlush = -1e9; this._flushT = null;
    this.rate = { stateHz: NET.stateHz, maxSendHz: NET.maxSendHz }; // set by the game (config_net.js netRates)
    this.tickMode = false;
  }
  get open() { return !!this.ws && this.ws.readyState === 1; }
  get host() { return !!this.me && this.me === this.hostId; }
  // duel-era view of the roster: 'host' | 'guest' | null
  // The host page tells the relay whether its match is running ({ t: 'phase', live }), once per change and again
  // on each new socket: the relay then holds a lost seat for the lobby grace or the shorter match one (server.js
  // onPhase). Called by the recovery beat; a relay without it ignores the message.
  syncPhase() {
    if (!this.open || !this.host || !this.recovery.token || typeof this.matchLive !== 'function') return;
    const live = this.matchLive() ? 1 : 0;
    if (this._phase?.ws === this.ws && this._phase.live === live) return;
    this._phase = { ws: this.ws, live };
    this.ws.send(JSON.stringify({ t: 'phase', live }));
  }
  get role() { return this.room ? (this.host ? 'host' : 'guest') : null; }
  set role(v) { /* legacy assignment: the role follows the roster's host */ }
  get others() { return this.roster.filter((m) => m.id !== this.me).map((m) => m.id); }
  get other() { return this.others[0]; } // the other member of a duel room
  get peer() { return !!this.room && this.others.length > 0; }
  // round trip to the relay (ms), smoothed
  get ping() { return this.clock.rtt; }
  // Relay epoch ms; local epoch for control messages during the first handshake.
  serverNow() { return now() + (this.clock.offset ?? performance.timeOrigin); }

  connect(intent) {
    if (this.open) return Promise.resolve();
    return new Promise((resolve, reject) => {
      let done = false;
      const proto = location.protocol === 'https:' ? 'wss:' : 'ws:';
      let ws;
      try { ws = new WebSocket(proto + '//' + location.host + '/ws' + (intent ? '?' + intent : '')); } catch (e) { reject(new Error('Could not open a connection to the LAN server')); return; }
      this.ws = ws;
      const timer = setTimeout(() => { if (!done) { ws.close(); reject(new Error(MSG_DOWN)); } }, RECOVERY.handshake);
      ws.onopen = () => { clearTimeout(timer); if (this.ws !== ws) { ws.close(); reject(new Error(MSG_DOWN)); return; } done = true; this._startKeepalive(ws); resolve(); };
      ws.onerror = () => { clearTimeout(timer); if (!done) { done = true; reject(new Error('Cannot reach the LAN server. Start it with "node server.js" and open the page from the address it prints.')); } };
      ws.onclose = e => {
        clearTimeout(timer);
        // why the relay closed it, recorded before anything reacts to the close (hud_room_feedback.js reads it)
        this.closes = (this.closes || 0) + 1;
        this.lastClose = { code: e?.code, reason: e?.reason };
        if (!done) reject(new Error(MSG_DOWN));
        if (this.ws !== ws) return;
        if ([1008, 1009, 4003].includes(e?.code)) this.recovery.clear();
        this._closed();
      };
      ws.onmessage = (e) => { if (this.ws === ws) this._recv(e.data); };
    });
  }
  _closed() {
    const was = this.role;
    this.ws = null;
    for (const k of Object.keys(this._wait)) this._wait[k].reject(new Error(MSG_DOWN));
    this._wait = {};
    if (this.recovery.token) {
      this._dropOutbox(); this._stopKeepalive(); this._ka.clear();
      clearInterval(this._burstT);
      this.recovery.lost();
      return;
    }
    this._reset();
    if (was && this.onstatus) this.onstatus('closed', was);
  }
  _ended(message) {
    const role = this.role;
    this._drop();
    if (role) this.onstatus?.('ended', message);
  }
  _reset() {
    this.recovery.clear();
    this.clock.reset(); this.resumeTs = -Infinity;
    this._dropOutbox();
    if (this._burstT) { clearInterval(this._burstT); this._burstT = null; }
    this._stopKeepalive(); this._ka.clear();
    this.ws = null; this.room = null; this.me = 0; this.hostId = 0; this.roster = [];
  }
  _recv(raw) {
    let m;
    try { m = JSON.parse(raw); } catch (e) { return; }
    if (!m || typeof m !== 'object') return;
    if (m.t === 'ended') { this._ended('Host did not reconnect. Match ended.'); return; }
    if (m.t === 'grace') { this.recovery.setGrace(m.ms); return; } // the relay's hold for a lost seat changed
    if (m.t === 'away' || m.t === 'back') {
      if (!this.roster.some(p => p.id === m.id)) return;
      if (m.t === 'away') this.recovery.away.add(m.id); else this.recovery.away.delete(m.id);
      this.onstatus?.(m.t, m.id); return;
    }
    if (m.t === 'partner' && validKey(m.key)) {
      try { localStorage.setItem('rivals.lastPartner', m.key); } catch { /* private mode */ }
      return;
    }
    if (m.t === 'relay') { this._deliver(m.d, m.f); return; }
    if (m.t === 'pong') {
      this.recovery.lastPong = Date.now();
      // a keepalive pong says the socket is alive; it is not a clock sample of its own (measure() is)
      if (this._ka.delete(m.ts)) return;
      this.clock.add(m.ts, m.st, now()); return;
    }
    if (m.t === 'error' && m.boot !== undefined) this.recovery.relayBoot(m.boot);
    const reply = m.t === 'error' ? this._pending() : m.t === 'waiting' ? 'offer' : m.t;
    const w = this._wait[reply];
    if (w) delete this._wait[reply];
    if (['hosted','joined','resumed'].includes(m.t)) {
      const previous = this.roster;
      if (m.t === 'resumed' && (!w || m.room !== this.room || m.me !== this.me || !validKey(m.token))) {
        w?.reject(new Error('Invalid seat response')); return;
      }
      this.room = m.room; this.me = m.me; this.hostId = m.host; this.roster = Array.isArray(m.roster) ? m.roster : [];
      this.recovery.accept(m);
      if (m.t === 'resumed') {
        this.resume();
        this.onstatus?.('resumed', this.me);
        if (previous.some(p => !this.roster.some(member => member.id === p.id))) {
          this.onstatus?.('roster');
          for (const p of previous) if (!this.roster.some(member => member.id === p.id)) this.onstatus?.('left', p.id);
        }
      }
      if (w) w.resolve(m);
    } else if (m.t === 'roster') {
      this.hostId = m.host; this.roster = Array.isArray(m.members) ? m.members : [];
      for (const id of this.recovery.away) if (!this.roster.some(p => p.id === id)) this.recovery.away.delete(id);
      if (this.onstatus) this.onstatus('roster');
    } else if (m.t === 'peer') {
      if (this.onstatus) this.onstatus(m.on ? 'peer' : 'left', m.id);
    } else if (['confirmed','offer','waiting'].includes(m.t)) { w?.resolve(m);
    } else if (m.t === 'error') {
      if (w) w.reject(new Error(m.msg || 'Server error'));
      else if (this.onstatus) this.onstatus('error', m.msg);
    }
  }
  // Retain the established offset while fresh pings are in flight. Ignore pongs sent before
  // suspension and timestamp the visibility boundary in the same clock as incoming game messages.
  resume() {
    if (!this.open) return;
    this.clock.resume(now());
    this.resumeTs = this.serverNow();
    this._pingBurst();
  }
  _deliver(d, f) {
    if (!this.on || !d) return;
    if (d.t === 'b') {
      if (!Array.isArray(d.m) || d.m.length > NET_LIMITS.batch || d.m.some(x => x?.t === 'b')) return;
      for (const x of d.m) this._message(x, f);
    } else this._message(d, f);
  }
  stalePresentation(ts) {
    return document.hidden || ts < this.resumeTs ||
      (this.clock.offset !== null && this.serverNow() - ts > NET.maxRewind);
  }
  _message(d, f) {
    if (!d || typeof d.t !== 'string') return;
    if ((d.t === 'st' || d.t === 'S' || d.t === 'fire') && !Number.isFinite(d.ts)) return;
    // Discard old presentation data individually in mixed frames. Score, deaths, world state and
    // projectile identities still reach their normal handlers in order.
    if (d.t === 'fire' && this.stalePresentation(d.ts)) return;
    if ((d.t === 'st' || d.t === 'S') && (d.ts < this.resumeTs - NET.delayMax ||
        (document.hidden && this.clock.offset !== null && this.serverNow() - d.ts > NET.delayMax))) return;
    this.on(d, f);
  }
  _pending() { return Object.keys(this._wait)[0]; }
  _request(type, reply, extra) {
    return new Promise((resolve, reject) => {
      const to = setTimeout(() => { delete this._wait[reply]; reject(new Error('The LAN server did not answer')); }, 5000);
      this._wait[reply] = { resolve: (m) => { clearTimeout(to); resolve(m); }, reject: (e) => { clearTimeout(to); reject(e); } };
      this.ws.send(JSON.stringify(Object.assign({ t: type, v: PROTOCOL }, extra)));
    });
  }
  // a new socket for each host / join; a refused one is closed quietly (the caller shows the error). The same
  // request pressed again while it is on its way (a double tap) is that request, not a second socket: a second
  // one used to close the first after the relay had already seated it, leaving a held ghost seat for 45 s.
  _enter(intent, type, reply, extra) {
    const key = type + ':' + (extra.room || '') + ':' + (extra.invite || '');
    if (this._entering?.key === key) return this._entering.promise;
    const promise = this._enterNew(intent, type, reply, extra);
    const entering = this._entering = { key, promise };
    const done = () => { if (this._entering === entering) this._entering = null; };
    promise.then(done, done);
    return promise;
  }
  async _enterNew(intent, type, reply, extra) {
    this.close();
    const generation = this.recovery.generation, seq = this._enterSeq;
    try {
      await this.connect(intent);
      if (generation !== this.recovery.generation) throw new Error(MSG_DOWN);
      const m = await this._request(type, reply, extra);
      this._pingBurst();
      return m;
    } catch (e) {
      if (generation === this.recovery.generation) {
        // no answer in time: the relay may still have seated this socket (a slow welcome), and a seat with a token
        // is held for its grace time (up to minutes in a lobby). Leaving says it is not coming back.
        if (this.open) { try { this.ws.send(JSON.stringify({ t: 'leave' })); } catch { /* already closing */ } }
        this._drop();
      }
      // another host / join or a Leave replaced this attempt: its failure is not news for the player
      if (seq !== this._enterSeq) e.superseded = true;
      throw e;
    }
  }
  // opts: { name, cap }  cap = most members (2 for a duel; the relay's maximum when absent)
  hostRoom(opts = {}) { return this._enter('host=1', 'host', 'hosted', { recover: 1, name: opts.name, cap: opts.cap }); }
  joinRoom(code, opts = {}) {
    const room = String(code || '').toUpperCase().trim();
    return this._enter('join=' + encodeURIComponent(room), 'join', 'joined', { room, recover: 1, name: opts.name, invite: opts.invite });
  }
  seek(last, name) { return this._request('seek', 'offer', { last, name }); }
  confirm() { return this._request('confirm', 'confirmed', {}); }
  kick(id) { if (this.open && this.host) this.ws.send(JSON.stringify({ t: 'kick', id })); }

  // queue a game message; to: a member id or [ids] (absent: everyone else in the room)
  send(d, to) {
    if (!this.open || this.recovery.until || !this.peer || !d) return;
    // A buffered pose cannot change timebases halfway through a life. Send the next current
    // state after the first pong instead of accumulating provisional states during startup.
    if ((d.t === 'st' || d.t === 'S') && this.clock.offset === null) return;
    const m = d.ts === undefined ? { ...d, ts: Math.round(this.serverNow()) } : d;
    if (to === undefined || to === null) this.outbox.push(m);
    else { const k = JSON.stringify(to); this.direct.set(k, (this.direct.get(k) || []).concat([m])); }
    if (this.tickMode) { if (!this._flushT) this._flushT = setTimeout(() => { this._flushT = null; this.flush(); }, 1000 / this.rate.stateHz); return; }
    const wait = this._lastFlush + 1000 / this.rate.maxSendHz - now();
    if (wait <= 0) this.flush();
    else if (!this._flushT) this._flushT = setTimeout(() => { this._flushT = null; this.flush(); }, wait);
  }
  // send what is queued now: one frame for everyone (one message, or one batch), one per addressed group
  flush() {
    if (this._flushT && this.tickMode) { clearTimeout(this._flushT); this._flushT = null; }
    if (!this.outbox.length && !this.direct.size) return;
    if (this.open && this.peer) {
      if (this.outbox.length) this._frame(this.outbox);
      for (const [k, list] of this.direct) this._frame(list, JSON.parse(k));
    }
    this.outbox = []; this.direct = new Map();
    this._lastFlush = now();
  }
  _frame(list, to) {
    if (list.length > NET_LIMITS.batch) {
      for (let i = 0; i < list.length; i += NET_LIMITS.batch) this._frame(list.slice(i, i + NET_LIMITS.batch), to);
      return;
    }
    const d = list.length === 1 ? list[0] : { t: 'b', m: list };
    this.ws.send(JSON.stringify(to === undefined ? { t: 'relay', d } : { t: 'relay', d, to }));
  }
  // straight out, past the queue; stamped like send(), since every schema needs ts
  sendNow(d, to) {
    if (!this.open || this.recovery.until || !this.peer || !d) return;
    const m = d.ts === undefined ? { ...d, ts: Math.round(this.serverNow()) } : d;
    this._frame([m], to === null ? undefined : to);
  }
  _dropOutbox() { this.outbox = []; this.direct = new Map(); if (this._flushT) { clearTimeout(this._flushT); this._flushT = null; } }
  // ping the relay (answered by the relay itself with its clock)
  measure() { if (this.open) this.ws.send(JSON.stringify({ t: 'ping', ts: now() })); }
  // Keepalive: one ping per NET.keepaliveMs while this socket is open, independent of the game state. The
  // relay's own idle timer is reset by any frame from us, which is exactly what this is for.
  _keepalive() {
    if (!this.open) { this._stopKeepalive(); return; }
    const ts = now();
    this._ka.add(ts);
    if (this._ka.size > 8) this._ka.delete(this._ka.values().next().value);
    try { this.ws.send(JSON.stringify({ t: 'ping', ts, ka: 1 })); } catch (e) { this._stopKeepalive(); }
  }
  _startKeepalive(ws) {
    this._stopKeepalive();
    this._keepT = setInterval(() => { if (this.ws === ws && this.open) this._keepalive(); else this._stopKeepalive(); }, NET.keepaliveMs);
  }
  _stopKeepalive() { if (this._keepT) { clearInterval(this._keepT); this._keepT = null; } }
  _pingBurst() {
    if (this._burstT) clearInterval(this._burstT);
    let n = 0;
    this.measure();
    this._burstT = setInterval(() => { if (++n >= PING_BURST) { clearInterval(this._burstT); this._burstT = null; } this.measure(); }, PING_BURST_GAP);
  }
  // detach and close the current socket without status callbacks
  _drop() {
    const ws = this.ws;
    for (const w of Object.values(this._wait)) w.reject(new Error(MSG_DOWN));
    this._wait = {};
    this._reset();
    if (ws) { ws.onclose = null; ws.onmessage = null; ws.onerror = null; try { ws.close(); } catch (e) { /* ignore */ } }
  }
  close() {
    this._enterSeq = (this._enterSeq || 0) + 1;
    this._entering = null;
    this.flush();
    // also before the welcome came back: the relay may already have seated this socket (a seat with a token
    // is held for its grace time when the socket just drops), so leaving says it is not coming back
    if (this.open) this.ws.send(JSON.stringify({ t: 'leave' }));
    this._drop();
  }
}
