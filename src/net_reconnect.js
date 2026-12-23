// A seat belongs to the living page. Socket loss keeps game and roster state until a new
// connection consumes its token. Navigation out of the page releases the seat explicitly.
export const RECOVERY = Object.freeze({ beat: 1500, timeout: 4800, initial: 250, max: 4000, handshake: 4000 });
// what a page is told when the relay that held its room has restarted (a deploy usually ships a new page too)
// a page that came back after its seat's grace time (a long time in another app, a locked screen): the relay
// closed a host's room, and gave a member's place up (the code still works for a member)
export const AWAY = Object.freeze({
  host: 'You were away too long, so the room closed. Create a new room and share the new code.',
  member: 'You were away too long and lost your place. Join again with the room code.',
});
export const RESTARTED = 'The game server restarted, so the room closed. Refresh the page, then create or join a room again.';
export const backoff = attempt => Math.min(RECOVERY.max, RECOVERY.initial * 2 ** Math.min(attempt, 5));
export const validKey = value => typeof value === 'string' && /^[a-f0-9]{48}$/.test(value);
// 'drop': the network went away on a visible page. The socket is dropped but recovery keeps retrying (and
// expiring) on its own: an 'online' event is not guaranteed to follow, and a visible page left "asleep" waited
// for one forever with "Reconnecting…" on screen.
export function lifecycle(event, hidden, persisted) {
  if (event === 'pagehide' && !persisted) return 'leave';
  if (event === 'offline' && !hidden) return 'drop';
  // resume and pageshow are the direct counterparts of freeze and pagehide: the page is coming back to life,
  // so it wakes even though Chrome can fire resume before the visibilitychange that clears document.hidden
  // (DevTools Page.setWebLifecycleState 'active' never clears it).
  if (event === 'resume' || event === 'pageshow') return 'wake';
  if (event === 'offline' || event === 'freeze' || event === 'pagehide' || (event === 'visibilitychange' && hidden)) return 'sleep';
  return hidden ? 'sleep' : 'wake';
}
export class SeatRecovery {
  constructor(net) {
    this.net = net;
    this.away = new Set();
    this.generation = 0;
  }
  install() {
    if (this.installed || typeof window === 'undefined') return;
    this.installed = true;
    const observe = e => {
      if (!this.token) return;
      const action = lifecycle(e.type, document.hidden, e.persisted);
      if (action === 'leave') return this.net.close();
      this.sleeping = action === 'sleep';
      if (this.sleeping || action === 'drop') this.disconnect();
      else if (this.until && !this.attempting) this.schedule(0);
      else if (this.net.open) this.beat();
    };
    for (const t of ['visibilitychange', 'freeze', 'resume']) document.addEventListener(t, observe);
    for (const t of ['pageshow', 'pagehide', 'online', 'offline']) window.addEventListener(t, observe);
  }
  accept(m) {
    if (!validKey(m.token) || !Number.isSafeInteger(m.grace) || m.grace <= 0) return;
    this.install();
    this.token = m.token;
    this.grace = m.grace;
    this.until = 0;
    this.away = new Set(Array.isArray(m.away) ? m.away.filter(id => this.net.roster.some(p => p.id === id)) : []);
    this.lastPong = this.beatAt = Date.now();
    // the relay process that gave this seat (server.js BOOT); a refusal from another one means it restarted
    this.boot = typeof m.boot === 'string' ? m.boot : null;
    this.restarted = false;
    clearInterval(this.watch);
    this.watch = setInterval(() => this.beat(), RECOVERY.beat);
    this.net.syncPhase?.();
  }
  // the relay's hold for this seat changed (a match started or ended): the window lost() opens next time
  setGrace(ms) {
    if (Number.isSafeInteger(ms) && ms > 0 && ms <= 3600000) this.grace = ms;
  }
  beat() {
    const now = Date.now(), late = now - (this.beatAt || now);
    this.beatAt = now;
    if (!this.net.open || this.until) return;
    this.net.syncPhase?.();
    // A page whose main thread was blocked (a long shader compile on a slow tablet) runs this timer late, maybe
    // before the pongs that waited behind the stall: the socket gets a fresh window instead of being dropped.
    if (late > RECOVERY.timeout) this.lastPong = now;
    if (now - this.lastPong > RECOVERY.timeout) this.disconnect();
    else this.net.measure();
  }
  // a relay error carried its process id: a different one has no rooms from before, so no seat can come back
  relayBoot(boot) {
    if (this.boot && typeof boot === 'string' && boot !== this.boot) this.restarted = true;
  }
  disconnect() {
    const ws = this.net.ws;
    if (!ws) return;
    this.net.ws = null;
    try { ws.close(); } catch { /* transport already failed */ }
    this.net._closed();
  }
  lost() {
    clearInterval(this.watch);
    if (!this.until) {
      this.until = Date.now() + this.grace;
      this.tries = 0;
      this.net.onstatus?.('away', this.net.me);
    }
    if (!this.sleeping && !this.attempting) this.schedule(backoff(this.tries++));
  }
  schedule(ms) {
    clearTimeout(this.retry);
    this.retry = setTimeout(() => this.attempt(), Math.max(0, Math.min(ms, this.until - Date.now())));
  }
  async attempt() {
    const n = this.net, gen = this.generation;
    if (!this.token || this.sleeping || this.attempting || !this.until) return;
    if (Date.now() >= this.until) return n._ended(n.host ? AWAY.host : AWAY.member);
    this.attempting = true;
    try {
      await n.connect('join=' + n.room);
      if (gen !== this.generation || this.sleeping) return;
      await n._request('resume', 'resumed', { room: n.room, id: n.me, token: this.token });
    } catch {
      if (gen === this.generation && this.restarted) return n._ended(RESTARTED);
      if (gen === this.generation) this.disconnect();
    } finally {
      if (gen === this.generation) {
        this.attempting = false;
        if (this.until && !this.sleeping) this.schedule(backoff(this.tries++));
      }
    }
  }
  clear() {
    this.generation++;
    clearTimeout(this.retry); clearInterval(this.watch);
    this.token = null; this.until = 0; this.sleeping = false; this.attempting = false;
    this.away.clear();
  }
}
