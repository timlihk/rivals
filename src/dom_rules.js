// Hold mode rules core: three capture points, score, clock, match end (pure: no DOM, no three.js, no network).
// The host owns one state object and calls step() every tick; guests decode() the host's snapshots and never
// simulate. See the design notes for the rules, the event list and the tick contract.
//
//   state = createState({ points: [[x,y,z] x3], rules: { limit, dur } })
//   state.us        match clock, integer microseconds (so a snapshot round-trips exactly)
//   state.cap[i]    progress, -1 red owned .. 0 neutral .. +1 blue owned, quantised to 1/DOM.capScale
//   state.owner[i]  -1 neutral | 0 blue | 1 red: only changes on a neutralise or a completed capture
//   state.by[i]     team whose players moved the point last step, -1 for nobody (decay or a stale point)
//   step() mutates the state in place (no allocation per tick in steady state) and returns it; the events it
//   produced are in state.ev[0 .. state.evN). Every value is deterministic for the same inputs and dt.
import { DOM } from './dom_config.js';

const CAP = DOM.capScale;
const US = 1e6;                       // microseconds per second
const INT16 = 0x8000;                 // the progress field is int16 on the wire
const N = DOM.points;
const PT_NAMES = ['A', 'B', 'C'];
const STATUS = { neutral: 'neutral', blue: 'blue', red: 'red', contested: 'contested' };
const PHASE = { live: 0, sudden: 1, over: 2 };
export { PT_NAMES, STATUS, PHASE };

const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);
const isTeam = (t) => t === 0 || t === 1;
const isInt = (v) => Number.isInteger(v);
const quant = (v) => Math.round(v * CAP) / CAP; // the wire grid: encode() is then lossless
const DEFAULT_POINTS = [[0, 0, -30], [0, 0, 0], [0, 0, 30]];

export function normRules(raw) {
  const r = raw && typeof raw === 'object' ? raw : {};
  const limit = isInt(r.limit) && r.limit > 0 && r.limit <= DOM.limitMax ? r.limit : DOM.limit;
  const dur = Number.isFinite(r.dur) && r.dur >= DOM.durationMin && r.dur <= DOM.durationMax ? r.dur : DOM.duration;
  return { limit, dur, durUs: Math.round(dur * US) };
}

// A point list: three [x, y, z] triples (or {x, y, z}); anything else falls back to the default shape.
export function normPoints(list) {
  const out = [];
  for (let i = 0; i < N; i++) {
    const p = list && list[i];
    const x = Array.isArray(p) ? p[0] : p && p.x;
    const y = Array.isArray(p) ? p[1] : p && p.y;
    const z = Array.isArray(p) ? p[2] : p && p.z;
    const ok = Number.isFinite(x) && Number.isFinite(z);
    out.push(ok ? [x, Number.isFinite(y) ? y : 0, z] : [...DEFAULT_POINTS[i]]);
  }
  return out;
}

function pooledEvent() { return { type: '', pt: -1, team: -1, ids: [] }; }

export function createState(opts = {}) {
  const points = normPoints(opts.points);
  const state = {
    rules: normRules(opts.rules),
    points,
    us: 0,             // match clock, integer microseconds
    acc: 0,            // score-tick accumulator, integer microseconds
    phase: PHASE.live,
    win: -1,           // 0 blue | 1 red while phase is over, else -1
    score: [0, 0],
    kills: [0, 0],
    cap: [0, 0, 0],
    owner: [-1, -1, -1],
    flip: [0, 0, 0],   // 1 while the current movement is a flip of an owned point (the slower rate)
    by: [-1, -1, -1],
    both: [0, 0, 0],   // both teams had players inside on the last step (contested, host-side HUD)
    count: [[0, 0], [0, 0], [0, 0]],
    inside: [[[], []], [[], []], [[], []]], // living player ids per point per team, reused every step
    warn: [0, 0],      // bit 1: 75 % warning sent, bit 2: match point sent, per team
    ev: [],            // pooled events, refilled every step; do not hold across steps
    evN: 0,
  };
  for (let i = 0; i < DOM.evPool; i++) state.ev.push(pooledEvent());
  return state;
}

// --- events -----------------------------------------------------------------------------------------------
function emit(state, type, pt, team, ids) {
  if (state.evN >= state.ev.length) return; // can only happen if DOM.evPool is set below the worst case
  const e = state.ev[state.evN++];
  e.type = type; e.pt = pt; e.team = team;
  e.ids.length = 0;
  if (ids) for (let i = 0; i < ids.length; i++) e.ids.push(ids[i]);
}

// --- inputs -----------------------------------------------------------------------------------------------
function tally(state, inputs) {
  for (let i = 0; i < N; i++) {
    state.count[i][0] = 0; state.count[i][1] = 0;
    state.inside[i][0].length = 0; state.inside[i][1].length = 0;
  }
  if (!inputs || !inputs.length) return;
  const r2 = DOM.radius * DOM.radius;
  for (let k = 0; k < inputs.length; k++) {
    const p = inputs[k];
    if (!p || !p.alive || !isTeam(p.team) || !isInt(p.id)) continue;
    const x = +p.x, z = +p.z;
    if (!Number.isFinite(x) || !Number.isFinite(z)) continue;
    for (let i = 0; i < N; i++) {
      const dx = x - state.points[i][0], dz = z - state.points[i][2];
      if (dx * dx + dz * dz > r2) continue;
      const c = state.count[i];
      if (c[p.team] >= DOM.maxPlayers) continue;
      c[p.team]++;
      state.inside[i][p.team].push(p.id);
    }
  }
}

// metres/s of progress: a neutral point fills one unit in capTime, an owned point flips two units in flipTime.
// Which of the two applies is the point's own `flip` flag, set when a team starts pushing: a point that had an
// owner when the push began takes flipTime for the whole flip (the neutralise half included), a neutral point
// takes capTime. Restoration and decay use whatever the last push used.
const speedOf = (diff) => DOM.speed[diff >= DOM.speedCap ? DOM.speedCap : diff];
// a flip moves two units (1 -> 0 -> -1), so its per-unit rate is 2 / flipTime
const rateOf = (flip) => (flip ? 2 / DOM.flipTime : 1 / DOM.capTime);

// One point's progress this step. Returns the team that moved it, or -1.
function advance(state, i, dt) {
  const b = state.count[i][0], r = state.count[i][1], owner = state.owner[i];
  const prev = state.cap[i];
  let delta = 0, team = -1;
  if (b !== r) {
    team = b > r ? 0 : 1;
    const diff = Math.abs(b - r);
    if (state.by[i] !== team) state.flip[i] = owner !== -1 ? 1 : 0; // a new push: pick its speed
    delta = (team === 0 ? 1 : -1) * rateOf(state.flip[i]) * speedOf(diff) * dt;
  } else if (b === 0 && r === 0) {
    const home = owner === 0 ? 1 : owner === 1 ? -1 : 0;
    const gap = home - prev;
    if (gap !== 0) delta = Math.sign(gap) * Math.min(Math.abs(gap), rateOf(state.flip[i]) * DOM.decay * dt);
  }
  if (delta === 0) return -1;
  const next = quant(clamp(prev + delta, -1, 1));
  if (next === prev) return -1;
  state.cap[i] = next;
  return team;
}

// neutralise / capture transitions and their events (called after the progress moved)
function transition(state, i, team) {
  const owner = state.owner[i], cap = state.cap[i];
  let next = owner;
  if (cap >= 1) next = 0;
  else if (cap <= -1) next = 1;
  else if (owner !== -1 && (owner === 0 ? cap <= 0 : cap >= 0)) next = -1;
  if (next === owner) return -1;
  state.owner[i] = next;
  if (next === -1) {
    const by = team === -1 ? 1 - owner : team; // who took it off the old owner
    emit(state, 'neutralise', i, by, state.inside[i][by]);
  } else emit(state, 'captured', i, next, state.inside[i][next]);
  return next;
}

// --- scoring ----------------------------------------------------------------------------------------------
const leaderOf = (score) => (score[0] === score[1] ? -1 : score[0] > score[1] ? 0 : 1);

function endMatch(state, team) {
  state.phase = PHASE.over;
  state.win = team;
  emit(state, 'win', -1, team, null);
}

function award(state) {
  const own = [0, 0];
  for (let i = 0; i < N; i++) if (state.owner[i] !== -1) own[state.owner[i]]++;
  const before = leaderOf(state.score);
  for (let t = 0; t < 2; t++) {
    if (!own[t]) continue;
    state.score[t] += own[t] * (own[t] === N ? DOM.allPointsMul : 1);
  }
  const after = leaderOf(state.score);
  if (after !== before) emit(state, 'lead', -1, after, null);
  for (let t = 0; t < 2; t++) {
    if (!(state.warn[t] & 1) && state.score[t] >= state.rules.limit * DOM.closeAt) {
      state.warn[t] |= 1;
      emit(state, 'close', -1, t, null);
    }
    if (!(state.warn[t] & 2) && state.score[t] >= state.rules.limit - DOM.matchPoint) {
      state.warn[t] |= 2;
      emit(state, 'matchpoint', -1, t, null);
    }
  }
  // Limit: one team over it wins; both over it in the same tick is a tie only if the scores are level, which
  // then goes to sudden death rather than to whichever team step() happened to award first.
  const over = [];
  for (let t = 0; t < 2; t++) if (state.score[t] >= state.rules.limit) over.push(t);
  if (over.length === 2 && state.score[0] === state.score[1]) {
    state.phase = PHASE.sudden;
    emit(state, 'sudden', -1, -1, null);
    return;
  }
  if (over.length) endMatch(state, state.score[0] > state.score[1] ? 0 : 1);
}

// The clock ran out: the higher score wins, a tie goes to sudden death (the next capture wins).
function timeout(state) {
  if (state.score[0] === state.score[1]) {
    state.phase = PHASE.sudden;
    emit(state, 'sudden', -1, -1, null);
    return;
  }
  endMatch(state, state.score[0] > state.score[1] ? 0 : 1);
}

// --- public API -------------------------------------------------------------------------------------------
// inputs: [{ id, team (0 | 1), alive, x, z }], one entry per combatant, reused by the caller every tick.
// dt: seconds for this tick (fixed step). Returns the same state object, mutated.
export function step(state, inputs, dt) {
  state.evN = 0;
  const dus = Math.round(dt * US);
  if (!(dus > 0) || state.phase === PHASE.over) return state;
  state.us += dus;
  if (state.us >= state.rules.durUs && state.phase === PHASE.live) timeout(state);
  if (state.phase === PHASE.over) return state; // the clock decided: points are frozen
  tally(state, inputs);
  let captured = -1;
  for (let i = 0; i < N; i++) {
    const both = state.count[i][0] > 0 && state.count[i][1] > 0;
    const prevBy = state.by[i];
    const team = advance(state, i, dt);
    state.by[i] = team;
    if (team !== -1 && team !== prevBy) emit(state, 'capture', i, team, state.inside[i][team]);
    if (both && !state.both[i]) emit(state, 'contest', i, -1, null);
    state.both[i] = both ? 1 : 0;
    if (transition(state, i, team) !== -1) captured = state.owner[i] === -1 ? captured : state.owner[i];
  }
  if (state.phase === PHASE.sudden) {
    // the next capture ends it (scores are frozen from here on)
    if (captured !== -1) { endMatch(state, captured); return state; }
    return state;
  }
  state.acc += dus;
  const every = DOM.scoreEvery * US;
  while (state.acc >= every) {
    state.acc -= every;
    award(state);
    if (state.phase === PHASE.over) break;
  }
  return state;
}

// A kill is counted for the killer's team and never scores. Friendly kills and suicides change nothing.
export function noteKill(state, shooterTeam, victimTeam) {
  if (!isTeam(shooterTeam) || !isTeam(victimTeam) || shooterTeam === victimTeam) return state;
  state.kills[shooterTeam] = Math.min(DOM.killMax, state.kills[shooterTeam] + 1);
  return state;
}

export const pointStatus = (state, i) => {
  const cap = state.cap[i], owner = state.owner[i];
  if (owner !== -1 && cap === (owner === 0 ? 1 : -1)) return owner === 0 ? STATUS.blue : STATUS.red;
  if (owner === -1 && cap === 0) return STATUS.neutral;
  return STATUS.contested;
};

// Safe respawn anchors for a team: its owned points, minus any point an enemy is pushing right now.
// The forward-respawn rule (src/spawn_forward.js) may use these instead of the base spawns.
export function anchors(state, team) {
  const out = [];
  if (!isTeam(team)) return out;
  for (let i = 0; i < N; i++) {
    if (state.owner[i] !== team) continue;
    if (state.by[i] === 1 - team) continue;
    const p = state.points[i];
    out.push({ pt: i, name: PT_NAMES[i], x: p[0], y: p[1], z: p[2] });
  }
  return out;
}

// The points in the shape src/dom_bot.js wants: { x, z, owner, contested, by, progress }. `out` is reused.
export function pointInfo(state, out = []) {
  for (let i = 0; i < N; i++) {
    const p = out[i] || (out[i] = {});
    p.x = state.points[i][0];
    p.z = state.points[i][2];
    p.owner = state.owner[i];
    p.contested = state.both[i] === 1;
    p.by = state.by[i];
    p.progress = state.cap[i];
    p.blue = state.count[i][0];
    p.red = state.count[i][1];
  }
  out.length = N;
  return out;
}

// null while the match runs, else { win: 0 | 1 }
export const verdict = (state) => (state.phase === PHASE.over ? { win: state.win } : null);

// --- wire format ------------------------------------------------------------------------------------------
// 18 bytes: version, 3 x int16 progress, scores, kills, flags (phase + winner), owners, flip flags and the
// elapsed time in microseconds.
// encode() is lossless: decode(encode(state)) equals the state it came from. The clock's t0 and duration are
// broadcast once by the host with the match start (as Team Deathmatch does), not on every snapshot.
export const WIRE_BYTES = 18;
export const WIRE_VERSION = 1;

const byte = (v) => clamp(Math.round(v), 0, DOM.limitMax);

export function encode(state, out) {
  const a = out && out.length >= WIRE_BYTES ? out : new Uint8Array(WIRE_BYTES);
  a[0] = WIRE_VERSION;
  for (let i = 0; i < N; i++) {
    const v = clamp(Math.round(state.cap[i] * CAP), -CAP, CAP);
    a[1 + i * 2] = v & 255;
    a[2 + i * 2] = (v >> 8) & 255;
  }
  a[7] = byte(state.score[0]); a[8] = byte(state.score[1]);
  a[9] = byte(state.kills[0]); a[10] = byte(state.kills[1]);
  const win = state.win === 0 ? 1 : state.win === 1 ? 2 : 0;
  a[11] = (state.phase & 3) | (win << 2);
  let owners = 0, flips = 0;
  for (let i = 0; i < N; i++) {
    owners |= ((state.owner[i] + 1) & 3) << (i * 2);
    flips |= (state.flip[i] ? 1 : 0) << i;
  }
  a[12] = owners;
  a[13] = flips;
  const us = clamp(Math.round(state.us), 0, 0xffffffff);
  a[14] = us & 255; a[15] = (us >> 8) & 255; a[16] = (us >> 16) & 255; a[17] = (us >>> 24) & 255;
  return a;
}

// opts: the same { points, rules } the host started with (they are not on the wire). null when invalid.
export function decode(bytes, opts = {}) {
  if (!bytes || bytes.length < WIRE_BYTES || bytes[0] !== WIRE_VERSION) return null;
  const n = DOM.points;
  const cap = [], owner = [], flip = [];
  for (let i = 0; i < n; i++) {
    let v = bytes[1 + i * 2] | (bytes[2 + i * 2] << 8);
    if (v >= INT16) v -= 2 * INT16;
    if (v < -CAP || v > CAP) return null;
    cap.push(v / CAP);
    const o = (bytes[12] >> (i * 2)) & 3;
    if (o > 2) return null;
    owner.push(o - 1);
    flip.push((bytes[13] >> i) & 1);
  }
  const phase = bytes[11] & 3, win = (bytes[11] >> 2) & 3;
  if (phase > 2 || win > 2) return null;
  const state = createState(opts);
  for (let i = 0; i < n; i++) { state.cap[i] = cap[i]; state.owner[i] = owner[i]; state.flip[i] = flip[i]; }
  state.score[0] = bytes[7]; state.score[1] = bytes[8];
  state.kills[0] = bytes[9]; state.kills[1] = bytes[10];
  state.phase = phase;
  state.win = win === 0 ? -1 : win - 1;
  state.us = (bytes[14] | (bytes[15] << 8) | (bytes[16] << 16) | (bytes[17] << 24)) >>> 0;
  return state;
}
