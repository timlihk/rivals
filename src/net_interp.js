// Online play maths (pure: no THREE / DOM; tests in test/net_interp.test.mjs).
//
// SnapBuffer - the other player's state snapshots, drawn a little in the past so there are always two
// snapshots to interpolate between. Each snapshot carries the sender's clock (ts, ms).
//   k (offset)  fastest (receive - ts) seen in the last cfg.window ms: maps sender time onto local time
//   lateness    (receive - ts) - k of each snapshot; target delay = clamp(gap + p95 lateness + margin)
//   lag         local now - render time; slews towards k + target delay at cfg.delaySlew, so a changing
//               delay or offset speeds playback up or down a little instead of jumping
//   page stalls a snapshot handed over after the page itself froze (no frame for longer than cfg.stallMin ms
//               and cfg.stallFrames usual frames: building soldiers, compiling shaders at a match start) waited
//               for the page, not the network, and no frame was drawn meanwhile: it counts for neither the
//               lateness nor the offset (unless nothing else is known yet)
//   warm-up     the first cfg.warmup ms of a sender's snapshots (after a full reset) count for the offset but
//               not the lateness: a sender that is itself still starting a match sends its first few late. Until
//               the warm-up is over (and while the offset is only a guess) a shorter lag is taken at once, the
//               jump of the render time blended like late data, instead of slewing down from a bad start
//   reset(false) a respawn of the same sender: snapshots go, the link estimate (offset, lateness, gap) stays
// FrameClock - the page's frame times (one per page, shared by its buffers), for the page-stall test above.
// Past the newest snapshot it extrapolates along the last velocity for extrapMax ms, then eases to a stop.
// When late data (a burst after a stall, an out-of-order packet) changes where the avatar should be right
// now, the jump is blended in over smoothTau instead of snapping. A move of cfg.teleport m or more between
// two snapshots, faster than cfg.teleportSpeed, is a respawn / teleport: never interpolated across or blended.
//
// NetClock - round trip and clock offset from ping / pong with the relay, whose pong carries its own time
// (NTP style: the offset comes from the quickest recent exchange). net.js stamps messages in that time.

const TAU = Math.PI * 2;

export function angleLerp(a, b, t) {
  let d = (b - a) % TAU;
  if (d > Math.PI) d -= TAU; else if (d < -Math.PI) d += TAU;
  return a + d * t;
}

// ms of travel after e ms of extrapolation: full speed up to cap, then a linear slow-down to zero over ease
export function extrapTime(e, cap, ease) {
  if (!(e > 0)) return 0;
  if (e <= cap) return e;
  const u = Math.min(e - cap, ease);
  return cap + u - (u * u) / (2 * ease);
}

const byNum = (a, b) => a - b;

export function percentile(values, q) {
  if (!values.length) return 0;
  const s = values.slice().sort(byNum);
  return s[Math.min(s.length - 1, Math.floor(q * s.length))];
}

function pctSorted(sorted, q) {
  if (!sorted.length) return 0;
  return sorted[Math.min(sorted.length - 1, Math.floor(q * sorted.length))];
}

const clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const gap3 = (a, b) => Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z);
const DISCRETE = ['g', 'w', 'fx', 'rl', 'mv', 'hp', 'a', 'r'];
const MAX_SNAPS = 120;

function copyDiscrete(src, out) { for (const f of DISCRETE) out[f] = src[f]; out.mvMix = 0; }

export class SnapBuffer {
  // frames: the page's frame clock, shared by every buffer of the page (the game ticks it every frame); a
  // buffer of its own otherwise, ticked by sample()
  constructor(cfg, frames = null) {
    this.cfg = cfg;
    this.frames = frames || new FrameClock();
    this.ownFrames = !frames; // a shared clock is ticked once per frame by the game, never mid-frame here
    this._a = {}; this._b = {};
    this.reset();
  }

  // full (default): a new sender, everything starts again; false: the same sender's new life
  reset(full = true) {
    this.snaps = []; this.lag = null; this.lagSure = false;
    this.lastNow = null; this.rt = null;
    this.ex = 0; this.ey = 0; this.ez = 0;
    this._shownRt = undefined; this.recoverUntil = -Infinity;
    this.hiddenPose = this.resumePose = null; this.drawSerial = this.drawX = undefined;
    if (!full) return;
    this.offs = []; if (!this._late) this._late = []; else this._late.length = 0;
    this.warmFrom = null; this.lastStamp = null; this.lastArrival = null;
    this.kRaw = null; this.kSure = false; this.target = this.cfg.delayMin;
    this.gap = 1000 / 30;
    this.dropped = 0;
  }

  // The simulation can tick twice for one tablet draw (battery saver). Charge catch-up movement
  // against the last submitted pose. Standalone callers without a render counter present every sample.
  _presented(serial) {
    if (this.lastNow !== null && (serial === undefined || serial !== this.drawSerial)) {
      this.drawX = this.shownX; this.drawY = this.shownY; this.drawZ = this.shownZ;
    }
    this.drawSerial = serial;
  }

  visibility(hidden, serial) {
    this._presented(serial);
    if (hidden) {
      if (this.lastNow !== null && !this.hiddenPose) this.hiddenPose = [this.drawX ?? this.shownX, this.drawY ?? this.shownY, this.drawZ ?? this.shownZ];
    } else {
      this.resumePose = this.hiddenPose; this.hiddenPose = null;
    }
  }

  get size() { return this.snaps.length; }
  // current interpolation delay in ms (render time behind the fastest path)
  get delay() { return this.lag === null ? this.target : this.lag - this.kRaw; }

  // s: { ts, x, y, z, vx, vy, vz, yaw, pitch, g, w, fx, hp, a, r }; now: local ms on arrival.
  // Returns false for a duplicate, a malformed snapshot or one far older than what is on screen.
  push(s, now) {
    const c = this.cfg, list = this.snaps;
    if (!Number.isFinite(s.ts) || !Number.isFinite(now) || !Number.isFinite(s.x + s.y + s.z)) { this.dropped++; return false; }
    for (let i = list.length - 1; i >= 0; i--) if (list[i].ts === s.ts) { this.dropped++; return false; }
    if (this.rt !== null && s.ts < this.rt - c.keep) { this.dropped++; return false; }
    this._clock(s.ts, now);
    const before = this.rt !== null && list.length ? this._raw(this.rt, this._a) : null;
    let i = list.length;
    while (i > 0 && list[i - 1].ts > s.ts) i--;
    list.splice(i, 0, s);
    s.cut = i > 0 && this._jumped(list[i - 1], s);
    if (i + 1 < list.length) list[i + 1].cut = this._jumped(s, list[i + 1]);
    if (i === list.length - 1 && i > 0 && !s.cut) this.gap += (Math.min(250, s.ts - list[i - 1].ts) - this.gap) * 0.1;
    const next = list[i + 1];
    const teleported = this.rt !== null && s.ts <= this.rt && (s.cut || (next && next.cut && next.ts <= this.rt));
    this._trim();
    if (teleported) { this.ex = this.ey = this.ez = 0; this.recoverUntil = -Infinity; }
    else if (before) this._blend(before, this._raw(this.rt, this._b));
    return true;
  }

  // a move no one can run: at least cfg.teleport m, faster than cfg.teleportSpeed m/s
  _jumped(a, b) {
    const d = gap3(a, b);
    return d >= this.cfg.teleport && d * 1000 / Math.max(1, b.ts - a.ts) > this.cfg.teleportSpeed;
  }

  _warming(now) { return this.warmFrom === null || now - this.warmFrom < this.cfg.warmup; }

  // the clock offset (fastest packet in the window) and the delay that covers the late ones
  // (offs: [receive, offset, kind] per snapshot; kind 0 after a page stall, 1 during warm-up or a compressed burst, 2 on time)
  _clock(ts, now) {
    const c = this.cfg, offs = this.offs, off = now - ts;
    if (this.warmFrom === null) this.warmFrom = now;
    // TCP releases many snapshots together after one lost segment. They still contain valid poses
    // and clock minima, but counting every queued byte as an independent jitter sample pins p95 high.
    const compressed = this.lastStamp !== null && now - this.lastArrival < (ts - this.lastStamp) * c.burstRatio;
    if (this.lastStamp === null || ts > this.lastStamp) { this.lastArrival = now; this.lastStamp = ts; }
    offs.push(now, off, this.frames.stalled(now, c) ? 0 : this._warming(now) || compressed ? 1 : 2);
    let cut = 0;
    while (cut < offs.length && offs[cut] < now - c.window) cut += 3;
    if (cut) { offs.copyWithin(0, cut); offs.length -= cut; }
    let k = Infinity, kAny = Infinity;
    for (let i = 1; i < offs.length; i += 3) { kAny = Math.min(kAny, offs[i]); if (offs[i + 1]) k = Math.min(k, offs[i]); }
    this.kSure = k < Infinity;
    // If every packet in the window waited for a frozen renderer, retain the previously observed
    // fastest path; the oldest packet in the new burst can have spent seconds in the browser.
    this.kRaw = this.kSure ? k : Math.min(this.kRaw ?? Infinity, kAny);
    const late = this._late;
    late.length = 0;
    for (let i = 1; i < offs.length; i += 3) if (offs[i + 1] === 2) late.push(offs[i] - this.kRaw);
    late.sort(byNum);
    this.target = clamp(this.gap + pctSorted(late, 0.95) + c.delayMargin, c.delayMin, c.delayMax);
    // nothing drawn yet from a guessed lag: take the newest guess (sample re-times a lag already in use)
    if (this.lag === null || (!this.lagSure && this.lastNow === null)) this.lag = this.kRaw + this.target;
  }

  // the lag is still a guess (warm-up, or an offset known only from snapshots that waited for a frozen page):
  // a shorter one is taken at once, the jump of the render time blended like late data
  _retime(now) {
    const want = this.kRaw + this.target;
    this.lagSure = this.kSure && !this._warming(now);
    if (want >= this.lag) return;
    const from = now - this.lag, to = now - want;
    if (!this._cutBetween(from, to)) this._blend(this._raw(from, this._a), this._raw(to, this._b));
    this.lag = want;
  }

  // late data moved the avatar's spot for the time on screen: keep showing the old spot and fade the difference
  _blend(before, after) {
    this.ex += before.x - after.x; this.ey += before.y - after.y; this.ez += before.z - after.z;
  }

  _trim() {
    const list = this.snaps, keepFrom = this.rt === null ? -Infinity : this.rt - this.cfg.keep;
    while (list.length > 2 && (list[1].ts < keepFrom || list.length > MAX_SNAPS)) list.shift();
  }

  // The avatar for local time `now` (ms) -> out (position, velocity m/s, yaw, pitch, flags, rt = render time
  // in the sender's clock, extrap = ms past the newest snapshot). null while empty.
  sample(now, out, drawSerial) {
    const c = this.cfg;
    if (this.ownFrames) this.frames.tick(now);
    if (!this.snaps.length) return null;
    this._presented(drawSerial);
    if (!this.lagSure) this._retime(now);
    const elapsed = this.lastNow === null ? 0 : now - this.lastNow;
    const resumed = this.resumePose !== null || (now >= this.recoverUntil &&
      elapsed > Math.max(c.resumeMin, this.frames.dt * c.stallFrames));
    if (resumed) { this.recoverUntil = now + c.resumeWindow; this.recoverySpeed = c.catchUp; }
    if (this.lastNow !== null) {
      const dt = clamp(now - this.lastNow, 0, 100), step = c.delaySlew * dt;
      this.lag += clamp(this.kRaw + this.target - this.lag, -step, step);
      this._fade(dt, now < this.recoverUntil);
    }
    this.lastNow = now;
    this.rt = now - this.lag;
    const prevRt = this._shownRt;
    this._raw(this.rt, out);
    // crossing a teleport: show it at once, drop any blend still running
    if (prevRt !== undefined && this._cutBetween(prevRt, this.rt)) {
      this.ex = this.ey = this.ez = 0; this.recoverUntil = -Infinity;
    } else if (resumed) {
      // Sampling a later render time can itself jump past buffered motion even when no push()
      // changed the previous raw pose. Anchor to what the player last saw, for either delivery order.
      if (this.resumePose) [this.drawX, this.drawY, this.drawZ] = this.resumePose;
      const dx = (this.drawX ?? this.shownX) - out.x;
      const dy = (this.drawY ?? this.shownY) - out.y;
      const dz = (this.drawZ ?? this.shownZ) - out.z;
      // A slow but otherwise accurate frame already within the step budget should keep moving.
      if (this.resumePose || Math.hypot(dx - this.ex, dy - this.ey, dz - this.ez) > c.resumeStep) {
        this.ex = dx; this.ey = dy; this.ez = dz;
      }
    }
    this.resumePose = null;
    this._shownRt = this.rt;
    out.x += this.ex; out.y += this.ey; out.z += this.ez;
    if (now < this.recoverUntil) this._limitRecoveryStep(out);
    this.shownX = out.x; this.shownY = out.y; this.shownZ = out.z;
    out.rt = this.rt;
    return out;
  }

  // A second expensive draw during catch-up must not spend several frames of movement at once.
  // Carry the clipped part as residual error so subsequent draws still converge to the current state.
  _limitRecoveryStep(out) {
    if (this.drawX === undefined) return;
    const dx = out.x - this.drawX, dy = out.y - this.drawY, dz = out.z - this.drawZ;
    const length = Math.hypot(dx, dy, dz);
    if (length <= this.cfg.resumeStep) return;
    const excess = 1 - this.cfg.resumeStep / length;
    this.ex -= dx * excess; this.ey -= dy * excess; this.ez -= dz * excess;
    out.x -= dx * excess; out.y -= dy * excess; out.z -= dz * excess;
  }

  // Normal correction is speed-limited. A long frame permits one larger correction over resumeEase.
  _fade(dt, recovering) {
    const c = this.cfg, len = Math.hypot(this.ex, this.ey, this.ez);
    if (len < 1e-6) return;
    if (recovering) this.recoverySpeed = Math.max(this.recoverySpeed, len * 1000 / c.resumeEase);
    const speed = recovering ? this.recoverySpeed : c.catchUp;
    const keep = Math.max(Math.exp(-dt / (recovering ? c.resumeTau : c.smoothTau)), 1 - speed * dt / (1000 * len));
    this.ex *= keep; this.ey *= keep; this.ez *= keep;
  }

  _cutBetween(t0, t1) {
    for (const x of this.snaps) if (x.cut && x.ts > t0 && x.ts <= t1) return true;
    return false;
  }

  // unsmoothed state at sender time rt
  _raw(rt, out) {
    const list = this.snaps, n = list.length;
    let i = n - 1;
    while (i > 0 && list[i].ts > rt) i--;
    const a = list[i];
    // At a snapshot use the segment's velocity too. A one-frame zero here
    // releases a moving soldier's planted foot in the middle of its stance.
    if (rt < a.ts || (i < n - 1 && list[i + 1].cut)) return this._hold(a, out, 0);
    if (i < n - 1) return this._lerp(a, list[i + 1], (rt - a.ts) / (list[i + 1].ts - a.ts), out);
    return this._extrap(a, n > 1 ? list[n - 2] : null, rt - a.ts, out);
  }

  _hold(a, out, extrap) {
    out.x = a.x; out.y = a.y; out.z = a.z; out.vx = 0; out.vy = 0; out.vz = 0;
    out.yaw = a.yaw; out.pitch = a.pitch; out.extrap = extrap;
    copyDiscrete(a, out);
    return out;
  }

  _lerp(a, b, t, out) {
    const dt = Math.max(1, b.ts - a.ts) / 1000;
    out.x = a.x + (b.x - a.x) * t; out.y = a.y + (b.y - a.y) * t; out.z = a.z + (b.z - a.z) * t;
    out.vx = (b.x - a.x) / dt; out.vy = (a.vy || 0) + ((b.vy || 0) - (a.vy || 0)) * t; out.vz = (b.z - a.z) / dt;
    out.yaw = angleLerp(a.yaw, b.yaw, t); out.pitch = a.pitch + (b.pitch - a.pitch) * t; out.extrap = 0;
    copyDiscrete(a, out);
    if (a.mv !== b.mv) { out.mvNext = b.mv; out.mvMix = t; }
    return out;
  }

  // past the newest snapshot: its velocity (measured between the last two, else the reported one)
  _extrap(a, prev, e, out) {
    const c = this.cfg, span = prev ? a.ts - prev.ts : 0;
    let vx, vy, vz;
    if (prev && !a.cut && span >= 5 && span <= 250) { vx = (a.x - prev.x) / span; vy = (a.y - prev.y) / span; vz = (a.z - prev.z) / span; }
    else { vx = (a.vx || 0) / 1000; vy = (a.vy || 0) / 1000; vz = (a.vz || 0) / 1000; }
    if (a.g) vy = 0;
    const speed = Math.hypot(vx, vy, vz);
    const travel = extrapTime(e, c.extrapMax, c.extrapEase);
    const te = speed ? Math.min(travel, c.extrapDistance / speed) : travel;
    const k = te < travel ? 0 : e <= c.extrapMax ? 1 : Math.max(0, 1 - (e - c.extrapMax) / c.extrapEase);
    this._hold(a, out, e);
    out.x += vx * te; out.y += vy * te; out.z += vz * te;
    out.vx = vx * 1000 * k; out.vy = vy * 1000 * k; out.vz = vz * 1000 * k;
    return out;
  }
}

// The page's frames: when the last one ran, how long the gap before it was and how long frames usually take
// (a low percentile of the last FRAME_SAMPLES gaps, so a run of heavy frames at a match start does not count
// as usual while a slower device soon does). A snapshot handed over more than the stall limit (cfg.stallMin ms
// and cfg.stallFrames usual frames) after the last frame, or in the frame right after such a gap (the browser
// runs the frame before the messages that queued during the freeze), waited for a frozen page.
const FRAME_SAMPLES = 60, FRAME_Q = 0.3;
export class FrameClock {
  constructor() { this.at = null; this.gap = 0; this.dt = 1000 / 60; this.gaps = []; this._rank = []; }
  tick(now) {
    if (this.at !== null) {
      const dt = now - this.at;
      if (dt < 1) return; // the same frame again (several buffers share the clock)
      this.gap = dt;
      this.gaps.push(dt);
      if (this.gaps.length > FRAME_SAMPLES) this.gaps.shift();
      const rank = this._rank, gaps = this.gaps, n = gaps.length;
      rank.length = n;
      for (let i = 0; i < n; i++) rank[i] = gaps[i];
      rank.sort(byNum);
      this.dt = pctSorted(rank, FRAME_Q);
    }
    this.at = now;
  }
  stalled(now, cfg) {
    if (this.at === null) return false;
    const lim = Math.max(cfg.stallMin, cfg.stallFrames * this.dt);
    return now - this.at > lim || this.gap > lim;
  }
}

export class NetClock {
  constructor(cfg) { this.cfg = cfg; this.reset(); }
  reset() { this.rtt = 0; this.n = 0; this.offset = null; this.samples = []; this.since = -Infinity; }
  resume(now) { this.since = now; }

  // s: our send time, r: their clock when they answered, e: our receive time (ms). False if implausible.
  add(s, r, e) {
    const rtt = e - s;
    if (s < this.since || !Number.isFinite(rtt + r) || rtt < 0 || rtt > 10000) return false;
    const off = r - (s + e) / 2;
    // A frozen clock (performance.now() paused during a device sleep / suspend) reports rtt 0 with an
    // offset that jumped: the relay's clock ran on while this page's stood still. The offset only drifts
    // by microseconds between samples, so a jump past the rewind window can only be that; the minimum-rtt
    // selection below would otherwise pin the corrupted offset for the whole sample window and every hit
    // would be refused for both sides (net_validate_play.js playable). The same stall is guarded for the
    // snapshot clock by FrameClock.stalled(); this is the relay clock's equivalent.
    if (this.offset !== null && rtt === 0 && Math.abs(off - this.offset) > this.cfg.maxRewind) return false;
    this.rtt = this.n ? this.rtt + (rtt - this.rtt) * this.cfg.rttAlpha : rtt;
    this.n++;
    this.samples.push({ rtt, off });
    if (this.samples.length > 8) this.samples.shift();
    let best = this.samples[0];
    for (const x of this.samples) if (x.rtt < best.rtt) best = x;
    this.offset = best.off;
    return true;
  }

  get oneWay() { return this.rtt / 2; }
  // their clock reading peerTs as our clock, or null before the first pong
  toLocal(peerTs) { return this.offset === null || !Number.isFinite(peerTs) ? null : peerTs - this.offset; }
  // ms since the other side stamped peerTs (falls back to half the round trip)
  age(peerTs, now) {
    const t = this.toLocal(peerTs);
    return t === null ? this.oneWay : now - t;
  }
}
