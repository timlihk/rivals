// One Durable Object per room code (protocol v2). Every browser socket of the room connects to this
// object directly and is accepted with the Hibernation API, so a quiet lobby costs nothing.
//
// The Worker forwards /ws?host=1 here with mode=create (409 if the code is in use) and /ws?join=CODE
// with mode=join (always accepted; the join message is answered with joined or an error + close).
// State lives only in socket attachments, so it survives hibernation without storage writes:
//   pending socket { code, pend: 'host' | 'join', seen }
//   member         { code, id, n (name), host (bool), cap, nx (next id), seen }
// Member ids grow in join order and are never reused while the room exists: nx is written into
// every member's attachment on each join. Join order = id order, so the earliest-joined remaining
// member (lowest id) becomes host when the host leaves. The room ends when its last socket goes.
import { DurableObject } from 'cloudflare:workers';
import { CODE_RE, MSG, CLOSE, REASON, PROTOCOL, limitsFrom, messageBytes, cleanName, capOf } from './config.js';
import { newBucket, take } from './ratelimit.js';

import { wireCost, BYTES_PER_TOKEN } from './wire.js';
import { gate, QUOTA } from './admission.js';

import pairing from './relay_pair.cjs';
const newBoot = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), b => b.toString(16).padStart(2, '0')).join('');
const phaseOK = (m, bytes) => bytes <= 64 && Object.keys(m).every(k => k === 't' || k === 'live') && (m.live === 0 || m.live === 1);
const secret = () => Array.from(crypto.getRandomValues(new Uint8Array(24)), b => b.toString(16).padStart(2, '0')).join('');
const equalKey = (a, b) => pairing.keyOK(a) && pairing.keyOK(b) &&
  crypto.subtle.timingSafeEqual(new TextEncoder().encode(a), new TextEncoder().encode(b));
const CONTROL = new Set(['resume', 'seek', 'confirm', 'leave']);
const OPEN = 1;
const SEEN_EVERY_MS = 60000;
const json = (obj) => JSON.stringify(obj);
const reply = (status, msg) => new Response(json({ msg }), { status, headers: { 'content-type': 'application/json' } });
const isOpen = (ws) => !!ws && ws.readyState === OPEN;
const safeClose = (ws, code, reason) => { try { ws.close(code, reason); } catch (e) { /* already closed */ } };
const safeSend = (ws, text) => { if (isOpen(ws)) { try { ws.send(text); } catch (e) { /* closing */ } } };

export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.limits = limitsFrom(env);
    this.sql = ctx.storage.sql;
    this.sql.exec('CREATE TABLE IF NOT EXISTS parked (id INTEGER PRIMARY KEY, seat TEXT)');
    this.parked = new Map(this.sql.exec('SELECT id,seat FROM parked').toArray().map(row => [row.id, JSON.parse(row.seat)]));
    // boot: this room's id (server.js BOOT): a new room under the same code gets a new one, so a page whose seat
    // came from an earlier room stops resuming at once. live: the host page's match phase ('0' | '1', absent =
    // not said), for the parking grace.
    this.sql.exec('CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT)');
    this.meta = new Map(this.sql.exec('SELECT k,v FROM meta').toArray().map(row => [row.k, row.v]));
    if (!this.meta.get('boot')) this.setMeta('boot', newBoot());
    this.atts = new Map();       // ws -> attachment cache
    // tests: NO_ATTACHMENT_CACHE=1 reads every attachment back from the socket, as after a wake-up
    this.cacheAtts = String(env.NO_ATTACHMENT_CACHE || '') !== '1';
    this.buckets = new Map();    // ws -> rate-limit bucket (memory only: a wake-up starts a full bucket)
    this.lastSeen = new WeakMap(); // per socket since wake-up, persisted periodically in its attachment
  }

  // ---------------------------------------------------------------- entry point (from the Worker)
  async fetch(request) {
    const url = new URL(request.url);
    const code = url.searchParams.get('code') || '';
    const mode = url.searchParams.get('mode');
    if (!CODE_RE.test(code)) return reply(400, 'bad code');
    if ((request.headers.get('Upgrade') || '').toLowerCase() !== 'websocket') return reply(426, 'expected websocket');
    if (url.pathname !== '/ws') return reply(404, 'not found');
    const lease = url.searchParams.get('lease'), until = Number(url.searchParams.get('until'));
    if (!lease || !(until > Date.now())) return reply(403, 'missing reservation');
    const pending = { code, lease, until, pendingUntil: Date.now() + QUOTA.pendingMs };
    if (this.sockets().length >= this.limits.maxMembers + 2) return reply(429, 'busy');
    if (mode === 'create') {
      if (this.sockets().length || this.parked.size) return reply(409, 'in use');
      return this.accept({ ...pending, pend: 'host' });
    }
    if (mode === 'join') return this.accept({ ...pending, pend: 'join' });
    return reply(400, 'bad mode');
  }

  async accept(att) {
    const [client, server] = Object.values(new WebSocketPair());
    this.ctx.acceptWebSocket(server, ['m']);
    this.setAtt(server, { ...att, seen: Date.now() });
    await this.armAlarm();
    return new Response(null, { status: 101, webSocket: client });
  }

  // ---------------------------------------------------------------- hibernation handlers
  async webSocketMessage(ws, msg) {
    let att = this.att(ws);
    if (!att || att.gone) return;
    if (!att.lease) return this.refuse(ws, MSG.outdated); // attachment predates admission
    if (Date.now() >= att.until) return this.refuse(ws, MSG.busy);
    // a socket that spoke and still is not a member waited too long; one that never spoke is just late
    if (att.pend && Date.now() >= att.pendingUntil) return att.held ? this.expire(ws) : this.refuse(ws, MSG.busy);
    if (!att.token) this.touch(ws, att);
    const bytes = typeof msg === 'string' && msg.length > this.limits.maxBytes
      ? msg.length : messageBytes(msg, BYTES_PER_TOKEN);
    if (bytes > this.limits.maxBytes) { safeClose(ws, CLOSE.tooBig, 'message too big'); return this.onGone(ws); }
    const now = Date.now();
    const byteCost = Math.max(1, Math.ceil(bytes / BYTES_PER_TOKEN));
    const r = take(this.buckets.get(ws) || newBucket(this.limits, now), this.limits, now, byteCost);
    this.buckets.set(ws, r.bucket);
    if (r.kill) { safeClose(ws, CLOSE.policy, 'too many messages'); return this.onGone(ws); }
    if (!r.allowed || typeof msg !== 'string') return;
    let m;
    try { m = JSON.parse(msg); } catch (e) { return; }
    const cost = wireCost(m, bytes, this.limits.maxMembers);
    if (!cost) return;
    if (cost > byteCost) {
      const extra = take(r.bucket, this.limits, now, cost - byteCost);
      this.buckets.set(ws, extra.bucket);
      if (extra.kill) { safeClose(ws, CLOSE.policy, 'too many messages'); return this.onGone(ws); }
      if (!extra.allowed) return;
    }
    if (att.pend === undefined && att.id === undefined) return this.refuse(ws, MSG.outdated); // a socket from the v1 relay
    if (att.id === undefined) this.speak(ws, att); // it spoke: no longer a socket that never said anything
    if (att.prevToken && m.t !== 'resume') { att = { ...att, prevToken: null }; this.setAtt(ws, att); } // it has its new token
    if ((m.t === 'host' || m.t === 'join') && m.recover !== undefined && m.recover !== 1)
      return safeSend(ws, json({ t: 'error', msg: 'Invalid room request.' }));
    if (CONTROL.has(m.t) && (bytes > 256 || !pairing.validControl(m))) return safeSend(ws, json({ t: 'error', msg: 'Invalid room request.' }));
    if (m.t === 'resume' && att.id !== undefined) return safeSend(ws, json({t:'error', msg:'Seat unavailable.'}));
    if (m.t === 'resume') return this.resumeSeat(ws, att, m);
    if (m.t === 'leave' && att.id) { this.onGone(ws); return safeClose(ws, 1000, 'left'); }
    if (m.t === 'seek' || m.t === 'confirm') return this.pair(ws, att, m);
    if (m.t === 'relay') return this.relay(ws, att, m);
    if (m.t === 'ping' && Number.isFinite(m.ts)) {
      if (att.token) this.touch(ws, att);
      return safeSend(ws, json({ t: 'pong', ts: m.ts, st: now }));
    }
    if (m.t === 'host') return this.host(ws, att, m);
    if (m.t === 'join') return this.join(ws, att, m);
    if (m.t === 'kick') return this.kick(att, m);
    if (m.t === 'phase' && phaseOK(m, bytes)) return this.phase(att, m);
  }

  async webSocketClose(ws, code, reason) {
    safeClose(ws, 1000, 'bye');
    this.onGone(ws, true);
    this.atts.delete(ws);
  }

  async webSocketError(ws, err) {
    this.onGone(ws, true);
    this.atts.delete(ws);
  }

  // A socket of ours has gone (closed, errored, kicked, or dropped by a limit). Idempotent.
  onGone(ws, recover = false) {
    const att = this.att(ws);
    this.buckets.delete(ws);
    if (!att || att.gone) return;
    this.setAtt(ws, { ...att, gone: true });
    if (recover && att.token && att.until > Date.now()) {
      const seat = { ...att, adUntil: 0, expires: Math.min(att.until, Date.now() + this.grace()) };
      this.parked.set(att.id, seat);
      this.sql.exec('INSERT OR REPLACE INTO parked VALUES (?,?)', att.id, json(seat));
      this.ctx.waitUntil(this.armAlarm(seat.expires));
      this.ctx.waitUntil(gate(this.env).park(att.lease, seat.expires));
      this.broadcast({ t: 'away', id: att.id });
      return;
    }
    if (att.lease) this.ctx.waitUntil(gate(this.env).release(att.lease));
    if (att.id === undefined) return;
    const rest = this.members();
    if (!rest.length) {
      if (att.host) for (const seat of this.parked.values()) this.removeSeat(seat);
      return;
    }
    if (att.host && !rest.some((w) => this.att(w).host)) {
      this.setAtt(rest[0], { ...this.att(rest[0]), host: true });
      this.setLive(undefined); // unknown until the new host's page says (RESUME_MS meanwhile)
    }
    this.broadcast(this.roster(rest));
    this.broadcast({ t: 'peer', on: false, id: att.id });
  }

  removeSeat(seat) {
    this.parked.delete(seat.id);
    this.sql.exec('DELETE FROM parked WHERE id=?', seat.id);
    this.ctx.waitUntil(gate(this.env).release(seat.lease));
  }

  expireSeat(seat) {
    this.removeSeat(seat);
    if (seat.host) {
      for (const other of this.parked.values()) this.removeSeat(other);
      for (const ws of this.sockets()) {
        safeSend(ws, json({ t: 'ended', msg: 'Host did not reconnect. Match ended.' }));
        this.setAtt(ws, { ...this.att(ws), id: undefined });
        this.onGone(ws);
        safeClose(ws, CLOSE.refused, 'host timeout');
      }
    } else {
      this.broadcast(this.roster(this.members()));
      this.broadcast({ t: 'peer', on: false, id: seat.id });
    }
  }

  resumeSeat(ws, att, m) {
    // the token of the previous welcome still counts until the page has used the new one (server.js prevToken)
    const tokenOK = (a) => equalKey(a.token, m.token) || equalKey(a.prevToken, m.token);
    const boot = { boot: this.meta.get('boot') };
    if (!this.parked.has(m.id) && this.members().some(w => {
      const a = this.att(w);
      return a.id === m.id && tokenOK(a);
    })) return this.refuse(ws, 'Seat unavailable.', boot);
    const seat = this.parked.get(m.id);
    if (m.v !== PROTOCOL || att.pend !== 'join' || att.code !== m.room || !seat || seat.expires <= Date.now() || !tokenOK(seat)) {
      this.ctx.waitUntil(gate(this.env).failedResume(att.lease));
      return this.refuse(ws, 'Seat unavailable.', boot);
    }
    this.removeSeat(seat);
    const prevToken = equalKey(seat.token, m.token) ? seat.token : seat.prevToken;
    this.setAtt(ws, { ...seat, token: secret(), prevToken, lease: att.lease, until: att.until, seen: Date.now() });
    safeSend(ws, json(this.welcome('resumed', ws)));
    this.broadcast({ t: 'back', id: seat.id }, ws);
  }

  async pair(ws, att, m) {
    const now = Date.now(), fresh = !(att.pairUntil > now);
    const count = fresh ? 1 : att.pairCount + 1;
    if (count > 8) return safeSend(ws, json({t:'error', msg:MSG.busy}));
    att = { ...att, pairUntil: fresh ? now + this.limits.pairMs : att.pairUntil, pairCount: count };
    this.setAtt(ws, att);
    if (!att.host || !att.token || (m.t === 'seek' && !pairing.nameOK(m.name)) || this.members().length + this.parked.size >= att.cap ||
        (m.last !== undefined && !pairing.keyOK(m.last))) return safeSend(ws, json({ t: 'error', msg: 'Pairing unavailable. Try the room code.' }));
    const invite = m.t === 'seek' ? secret() : att.invite;
    if (m.t === 'seek') this.setAtt(ws, { ...att, invite, adUntil: Date.now() + this.limits.pairMs });
    safeSend(ws, json(await gate(this.env).pair(att.lease, { room: att.code, invite, name: m.name, created: att.created, last: m.last }, m.t === 'confirm')));
  }

  // ---------------------------------------------------------------- protocol
  host(ws, att, m) {
    if (m.v !== PROTOCOL) return this.refuse(ws, MSG.outdated);
    if (att.id !== undefined && att.host) return safeSend(ws, json(this.welcome('hosted', ws)));
    if (att.pend !== 'host' || this.members().length || this.parked.size) return this.refuse(ws, MSG.busy);
    this.setMeta('boot', newBoot()); // a new room: pages of an earlier one under this code stop resuming
    this.setLive(undefined, false);
    this.setAtt(ws, { lease: att.lease, until: att.until, code: att.code, id: 1, partner: secret(), created: Date.now(), token: m.recover === 1 ? secret() : null, n: cleanName(m.name, 1), host: true, cap: capOf(m.cap, this.limits.maxMembers), nx: 2, seen: Date.now() });
    safeSend(ws, json(this.welcome('hosted', ws)));
  }

  join(ws, att, m) {
    if (m.v !== PROTOCOL) return this.refuse(ws, MSG.outdated);
    const code = (typeof m.room === 'string' ? m.room : '').toUpperCase().trim();
    if (code !== att.code) return this.refuse(ws, MSG.noRoom);
    if (att.id !== undefined) return safeSend(ws, json(this.welcome('joined', ws)));
    const members = this.members();
    const hostParked = [...this.parked.values()].some(s => s.host);
    if (att.pend !== 'join' || (!members.length && !hostParked)) return this.refuse(ws, MSG.noRoom);
    const first = members.map(w => this.att(w)).find(a => a.host);
    if (!first && hostParked) return this.refuse(ws, MSG.hostAway); // its seat is held: the room still exists
    if (!first || (m.invite !== undefined && (!(first.adUntil > Date.now()) || !equalKey(first.invite, m.invite))))
      return this.refuse(ws, MSG.noRoom);
    const cap = first.cap;
    if (members.length + this.parked.size >= cap) return this.refuse(ws, cap === 2 ? MSG.full2 : MSG.full(cap));
    const id = members.reduce((n, w) => Math.max(n, this.att(w).nx || 0, this.att(w).id + 1), 1);
    if (id >= 100) return this.refuse(ws, MSG.busy);
    for (const w of members) this.setAtt(w, { ...this.att(w), nx: id + 1 });
    for (const parked of this.parked.values()) {
      const updated = { ...parked, nx: id + 1 };
      this.parked.set(parked.id, updated);
      this.sql.exec('UPDATE parked SET seat=? WHERE id=?', json(updated), parked.id);
    }
    this.setAtt(ws, { lease: att.lease, until: att.until, code: att.code, id, partner: first.partner, token: m.recover === 1 ? secret() : null, n: cleanName(m.name, id), host: false, cap, nx: id + 1, seen: Date.now() });
    safeSend(ws, json(this.welcome('joined', ws)));
    const all = this.members();
    if (all.length + this.parked.size >= cap && first.invite) {
      const host = all.find(w => this.att(w).host);
      this.setAtt(host, { ...this.att(host), adUntil: 0 });
      this.ctx.waitUntil(gate(this.env).unpublish(first.lease));
    }
    for (const member of all) if (this.att(member).token && first.partner) safeSend(member, json({ t: 'partner', key: first.partner }));
    this.broadcast(this.roster(all), ws);
    this.broadcast({ t: 'peer', on: true, id }, ws);
  }

  // f (sender id) is stamped here; to: one member id or an array of them, absent = everyone else
  relay(ws, att, m) {
    if (att.id === undefined) return;
    const out = json({ t: 'relay', f: att.id, d: m.d });
    if (m.to === undefined || m.to === null) return this.broadcast(out, ws);
    const want = new Set((Array.isArray(m.to) ? m.to.slice(0, this.limits.maxMembers) : [m.to]));
    for (const w of this.members()) if (w !== ws && want.has(this.att(w).id)) safeSend(w, out);
  }

  kick(att, m) {
    if (att.id === undefined || !att.host || m.id === att.id) return;
    const target = this.members().find((w) => this.att(w).id === m.id);
    if (!target) {
      const seat = this.parked.get(m.id);
      if (seat) this.expireSeat(seat);
      return;
    }
    safeSend(target, json({ t: 'error', msg: MSG.kicked }));
    safeClose(target, CLOSE.kicked, 'kicked');
    this.onGone(target);
  }

  // The host page's match phase ({ t: 'phase', live: 0 | 1 }, server.js onPhase): a seat parked while no match
  // runs is held for lobbyGraceMs, during a match for graceMs. A match that starts cuts longer holds to graceMs.
  phase(att, m) {
    if (att.id === undefined || !att.host) return;
    const live = m.live === 1 ? '1' : '0';
    if (this.meta.get('live') === live) return;
    this.setLive(live);
    if (live !== '1') return;
    const cut = Date.now() + this.limits.graceMs;
    for (const seat of [...this.parked.values()]) {
      if (seat.expires <= cut) continue;
      const updated = { ...seat, expires: cut };
      this.parked.set(seat.id, updated);
      this.sql.exec('UPDATE parked SET seat=? WHERE id=?', json(updated), seat.id);
      this.ctx.waitUntil(gate(this.env).park(seat.lease, cut));
      this.ctx.waitUntil(this.armAlarm(cut));
    }
  }

  grace() { return this.meta.get('live') === '0' ? Math.max(this.limits.graceMs, this.limits.lobbyGraceMs) : this.limits.graceMs; }

  // the phase ('0' | '1' | undefined); pages hear the grace a lost seat now gets when it changes
  setLive(live, tell = true) {
    const before = this.grace();
    if (live === undefined) { this.meta.delete('live'); this.sql.exec("DELETE FROM meta WHERE k='live'"); }
    else this.setMeta('live', live);
    if (tell && this.grace() !== before) this.broadcast({ t: 'grace', ms: this.grace() });
  }

  setMeta(k, v) {
    this.meta.set(k, v);
    this.sql.exec('INSERT OR REPLACE INTO meta VALUES (?,?)', k, v);
  }

  // error message, then close: a refused socket never becomes a member
  refuse(ws, msg, extra) {
    safeSend(ws, json({ t: 'error', msg, ...extra }));
    safeClose(ws, CLOSE.refused, 'refused');
    this.onGone(ws);
  }

  // A socket that was accepted but never became a member ends the way server.js ends it: 1008 'join limit',
  // which the page shows as the wrong-code cooldown, not a drop the browser reports as "Disconnected".
  expire(ws) {
    safeClose(ws, CLOSE.policy, REASON.joinLimit);
    this.onGone(ws);
  }

  // A pending socket that has spoken is not a socket that never spoke (QUOTA.pendingMs): it gets the
  // not-in-room window (a person's minute, limits.notInRoomMs) once, on its first valid frame.
  speak(ws, att) {
    if (att.id !== undefined || att.held) return;
    this.setAtt(ws, { ...att, held: true, pendingUntil: Date.now() + this.limits.notInRoomMs });
  }

  roster(members) {
    const seats = members.map(w => this.att(w)).concat([...this.parked.values()]).sort((a,b) => a.id - b.id);
    return { t: 'roster', host: seats.find(a => a.host)?.id || 0, members: seats.map(a => ({ id: a.id, n: a.n })) };
  }

  welcome(t, ws) {
    const r = this.roster(this.members());
    return { t, v: PROTOCOL, room: this.att(ws).code, me: this.att(ws).id, host: r.host, roster: r.members,
      ...(this.att(ws).token ? { token: this.att(ws).token, grace: this.grace(), boot: this.meta.get('boot'), away: [...this.parked.keys()] } : {}) };
  }

  broadcast(obj, except) {
    const out = typeof obj === 'string' ? obj : json(obj);
    for (const w of this.members()) if (w !== except) safeSend(w, out);
  }

  // ---------------------------------------------------------------- state helpers
  sockets() {
    return this.ctx.getWebSockets().filter((w) => isOpen(w) && this.att(w) && !this.att(w).gone);
  }
  // members in join order (= id order)
  members() {
    return this.sockets().filter((w) => this.att(w).id !== undefined).sort((a, b) => this.att(a).id - this.att(b).id);
  }
  att(ws) {
    if (this.atts.has(ws)) return this.atts.get(ws);
    let a = null;
    try { a = ws.deserializeAttachment(); } catch (e) { a = null; }
    if (a && this.cacheAtts) this.atts.set(ws, a);
    return a;
  }
  setAtt(ws, a) {
    if (this.cacheAtts) this.atts.set(ws, a);
    try { ws.serializeAttachment(a); } catch (e) { /* socket released */ }
  }
  touch(ws, att) {
    const now = Date.now();
    this.lastSeen.set(ws, now);
    if (now - (att.seen || 0) > Math.min(SEEN_EVERY_MS, (att.token ? this.limits.heartbeatMs : this.limits.idleMs) / 3)) this.setAtt(ws, { ...att, seen: now });
  }

  // ---------------------------------------------------------------- idle timeout
  async armAlarm(deadline = Infinity) {
    const next = Math.min(deadline, Date.now() + Math.min(QUOTA.pendingMs, this.limits.heartbeatMs, this.limits.checkMs, this.limits.idleMs));
    const existing = await this.ctx.storage.getAlarm();
    if (existing == null || existing > next) await this.ctx.storage.setAlarm(next);
  }

  async alarm() {
    const now = Date.now();
    let next = Infinity;
    for (const seat of this.parked.values()) {
      if (seat.expires <= now) this.expireSeat(seat);
      else next = Math.min(next, seat.expires);
    }
    for (const ws of this.sockets()) {
      const a = this.att(ws);
      const idleAt = (this.lastSeen.get(ws) ?? a.seen) + (a.token ? Math.min(this.limits.idleMs, this.limits.heartbeatMs) : this.limits.idleMs);
      const pendAt = a.pend && a.id === undefined ? (a.pendingUntil ?? now) : Infinity;
      const deadline = Math.min(a.until ?? now, pendAt, idleAt);
      if (deadline > now) { next = Math.min(next, deadline); continue; }
      // a socket that spoke and waited too long for its room is refused politely; anything else is idle
      if (pendAt <= idleAt && a.held) safeClose(ws, CLOSE.policy, REASON.joinLimit);
      else safeClose(ws, CLOSE.idle, 'idle');
      this.onGone(ws, idleAt <= now && a.until > now);
    }
    for (const seat of this.parked.values()) next = Math.min(next, seat.expires);
    if (Number.isFinite(next)) await this.ctx.storage.setAlarm(Math.min(next, now + this.limits.checkMs));
  }
}
