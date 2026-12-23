// Baked gait clips. One blend replaces three.js AnimationMixer on the soldier: quaternion and root
// position tracks are sampled from Float64Arrays and written straight into bone.quaternion._x/_y/_z/_w.
// The hot functions take the player object and small-integer indexes only. Sample time, weights and the
// slerp amount live in typed arrays so a double never crosses a call (that is what V8 was boxing).
// Sequential slerp matches PropertyMixer: each clip mixes by weight / runningTotal, and a bone whose
// clips sum to less than 1 finishes the mix toward the bind pose captured at construction.
import { GAIT, IDLE_CLIP, SOLDIER_LOD } from './soldier_config.js';

const bakedByClips = new WeakMap();
const ACC = new Float64Array(4);
const SMP = new Float64Array(4);
const AL = new Float64Array(1);
const WSUM = new Float64Array(1);
const CLK = new Float64Array(1);
const BLEND = new Float64Array([SOLDIER_LOD.fingerBlend]);
const EPS = 2.220446049250313e-16;

export function isSecondaryBone(name) {
  return name.indexOf('Finger') >= 0 || name.indexOf('Toe') >= 0;
}

function trackOf(clip, bone, suffix) {
  const want = bone + suffix;
  const tracks = clip.tracks;
  for (let i = 0; i < tracks.length; i++) if (tracks[i].name === want) return tracks[i];
  return null;
}

function bake(clips) {
  const hit = bakedByClips.get(clips);
  if (hit) return hit;
  const ordered = [null, null, null, null];
  for (let i = 0; i < clips.length; i++) {
    const c = clips[i];
    if (c.name === IDLE_CLIP) ordered[0] = c;
    else for (let g = 0; g < GAIT.length; g++) if (c.name === GAIT[g].clip) ordered[g + 1] = c;
  }
  for (let i = 0; i < ordered.length; i++) {
    if (!ordered[i]) throw new Error('Soldier clip missing: ' + (i === 0 ? IDLE_CLIP : GAIT[i - 1].clip));
  }
  const names = [];
  for (let c = 0; c < ordered.length; c++) {
    const tracks = ordered[c].tracks;
    for (let t = 0; t < tracks.length; t++) {
      const name = tracks[t].name;
      const dot = name.lastIndexOf('.');
      if (dot < 0) continue;
      const suffix = name.slice(dot);
      if (suffix !== '.quaternion' && suffix !== '.position') continue;
      const bone = name.slice(0, dot);
      let seen = false;
      for (let n = 0; n < names.length; n++) if (names[n] === bone) seen = true;
      if (!seen) names.push(bone);
    }
  }
  const nc = ordered.length;
  const nb = names.length;
  const qTimes = new Array(nb * nc);
  const qValues = new Array(nb * nc);
  const qn = new Int32Array(nb * nc);
  const pTimes = new Array(nb * nc);
  const pValues = new Array(nb * nc);
  const pn = new Int32Array(nb * nc);
  const secondary = new Uint8Array(nb);
  for (let b = 0; b < nb; b++) {
    secondary[b] = isSecondaryBone(names[b]) ? 1 : 0;
    for (let c = 0; c < nc; c++) {
      const at = b * nc + c;
      const qt = trackOf(ordered[c], names[b], '.quaternion');
      const pt = trackOf(ordered[c], names[b], '.position');
      if (qt) {
        qTimes[at] = new Float64Array(qt.times);
        qValues[at] = new Float64Array(qt.values);
        qn[at] = qt.times.length;
      }
      if (pt) {
        pTimes[at] = new Float64Array(pt.times);
        pValues[at] = new Float64Array(pt.values);
        pn[at] = pt.times.length;
      }
    }
  }
  const dur = new Float64Array(nc);
  for (let c = 0; c < nc; c++) dur[c] = ordered[c].duration;
  const out = { names, nc, nb, qTimes, qValues, qn, pTimes, pValues, pn, secondary, dur };
  bakedByClips.set(clips, out);
  return out;
}

function slerpIntoAcc() {
  const t = AL[0];
  let x0 = ACC[0], y0 = ACC[1], z0 = ACC[2], w0 = ACC[3];
  const x1 = SMP[0], y1 = SMP[1], z1 = SMP[2], w1 = SMP[3];
  if (t <= 0) return;
  if (t >= 1) { ACC[0] = x1; ACC[1] = y1; ACC[2] = z1; ACC[3] = w1; return; }
  if (w0 !== w1 || x0 !== x1 || y0 !== y1 || z0 !== z1) {
    let s = 1 - t;
    let tt = t;
    const cos = x0 * x1 + y0 * y1 + z0 * z1 + w0 * w1;
    const dir = cos >= 0 ? 1 : -1;
    const sqrSin = 1 - cos * cos;
    if (sqrSin > EPS) {
      const sin = Math.sqrt(sqrSin);
      const len = Math.atan2(sin, cos * dir);
      s = Math.sin(s * len) / sin;
      tt = Math.sin(t * len) / sin;
    }
    const tDir = tt * dir;
    x0 = x0 * s + x1 * tDir;
    y0 = y0 * s + y1 * tDir;
    z0 = z0 * s + z1 * tDir;
    w0 = w0 * s + w1 * tDir;
    if (s === 1 - tt) {
      const f = 1 / Math.sqrt(x0 * x0 + y0 * y0 + z0 * z0 + w0 * w0);
      x0 *= f; y0 *= f; z0 *= f; w0 *= f;
    }
  }
  ACC[0] = x0; ACC[1] = y0; ACC[2] = z0; ACC[3] = w0;
}

function copySample(values, offset) {
  SMP[0] = values[offset];
  SMP[1] = values[offset + 1];
  SMP[2] = values[offset + 2];
  SMP[3] = values[offset + 3];
}

function sample4(times, values, n, cursors, ci) {
  const t = CLK[0];
  if (n <= 1 || t <= times[0]) { cursors[ci] = 1; copySample(values, 0); return; }
  if (t >= times[n - 1]) { cursors[ci] = n; copySample(values, (n - 1) * 4); return; }
  let i1 = cursors[ci];
  if (!(i1 >= 1 && i1 < n && times[i1 - 1] <= t && t < times[i1])) {
    let lo = 0, hi = n;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (t < times[mid]) hi = mid; else lo = mid + 1;
    }
    i1 = lo;
    cursors[ci] = i1;
  }
  const t0 = times[i1 - 1], t1 = times[i1];
  AL[0] = t1 > t0 ? (t - t0) / (t1 - t0) : 0;
  copySample(values, (i1 - 1) * 4);
  const base0 = ACC[0], base1 = ACC[1], base2 = ACC[2], base3 = ACC[3];
  ACC[0] = SMP[0]; ACC[1] = SMP[1]; ACC[2] = SMP[2]; ACC[3] = SMP[3];
  copySample(values, i1 * 4);
  slerpIntoAcc();
  SMP[0] = ACC[0]; SMP[1] = ACC[1]; SMP[2] = ACC[2]; SMP[3] = ACC[3];
  ACC[0] = base0; ACC[1] = base1; ACC[2] = base2; ACC[3] = base3;
}

function sample3(times, values, n, cursors, ci) {
  const t = CLK[0];
  let i1 = 1;
  if (n <= 1 || t <= times[0]) i1 = 1;
  else if (t >= times[n - 1]) i1 = n;
  else {
    i1 = cursors[ci];
    if (!(i1 >= 1 && i1 < n && times[i1 - 1] <= t && t < times[i1])) {
      let lo = 0, hi = n;
      while (lo < hi) {
        const mid = (lo + hi) >>> 1;
        if (t < times[mid]) hi = mid; else lo = mid + 1;
      }
      i1 = lo;
    }
  }
  cursors[ci] = i1;
  const o0 = (i1 - 1) * 3, o1 = (n <= 1 ? 0 : i1) * 3;
  if (n <= 1 || t <= times[0]) { SMP[0] = values[0]; SMP[1] = values[1]; SMP[2] = values[2]; return; }
  if (t >= times[n - 1]) {
    const o = (n - 1) * 3;
    SMP[0] = values[o]; SMP[1] = values[o + 1]; SMP[2] = values[o + 2];
    return;
  }
  const t0 = times[i1 - 1], t1 = times[i1];
  const a = t1 > t0 ? (t - t0) / (t1 - t0) : 0;
  const s = 1 - a;
  SMP[0] = values[o0] * s + values[o1] * a;
  SMP[1] = values[o0 + 1] * s + values[o1 + 1] * a;
  SMP[2] = values[o0 + 2] * s + values[o1 + 2] * a;
}

function blendBone(player, bi) {
  const nc = player.nc;
  const base = bi * nc;
  const weights = player.weights;
  const times = player.times;
  const qn = player.qn;
  const cursors = player.qCursor;
  let any = 0;
  WSUM[0] = 0;
  for (let c = 0; c < nc; c++) {
    const w = weights[c];
    const at = base + c;
    if (w <= 1e-8 || qn[at] === 0) continue;
    CLK[0] = times[c];
    sample4(player.qTimes[at], player.qValues[at], qn[at], cursors, at);
    if (any === 0) {
      ACC[0] = SMP[0]; ACC[1] = SMP[1]; ACC[2] = SMP[2]; ACC[3] = SMP[3];
      WSUM[0] = w;
      any = 1;
    } else {
      WSUM[0] += w;
      AL[0] = w / WSUM[0];
      slerpIntoAcc();
    }
  }
  const o = bi * 4;
  const bind = player.bindQ;
  if (any === 0) {
    ACC[0] = bind[o]; ACC[1] = bind[o + 1]; ACC[2] = bind[o + 2]; ACC[3] = bind[o + 3];
  } else if (WSUM[0] < 1) {
    SMP[0] = bind[o]; SMP[1] = bind[o + 1]; SMP[2] = bind[o + 2]; SMP[3] = bind[o + 3];
    AL[0] = 1 - WSUM[0];
    slerpIntoAcc();
  }
  if (player.secondary[bi] === 1) {
    const hold = player.holdQ;
    const detail = player.detail;
    if (detail >= 2) {
      ACC[0] = hold[o]; ACC[1] = hold[o + 1]; ACC[2] = hold[o + 2]; ACC[3] = hold[o + 3];
    } else if (detail === 1) {
      SMP[0] = ACC[0]; SMP[1] = ACC[1]; SMP[2] = ACC[2]; SMP[3] = ACC[3];
      ACC[0] = hold[o]; ACC[1] = hold[o + 1]; ACC[2] = hold[o + 2]; ACC[3] = hold[o + 3];
      AL[0] = BLEND[0];
      slerpIntoAcc();
      hold[o] = ACC[0]; hold[o + 1] = ACC[1]; hold[o + 2] = ACC[2]; hold[o + 3] = ACC[3];
    } else {
      hold[o] = ACC[0]; hold[o + 1] = ACC[1]; hold[o + 2] = ACC[2]; hold[o + 3] = ACC[3];
    }
  }
  const q = player.bones[bi].quaternion;
  q._x = ACC[0]; q._y = ACC[1]; q._z = ACC[2]; q._w = ACC[3];

  any = 0;
  WSUM[0] = 0;
  const pn = player.pn;
  const pc = player.pCursor;
  for (let c = 0; c < nc; c++) {
    const w = weights[c];
    const at = base + c;
    if (w <= 1e-8 || pn[at] === 0) continue;
    CLK[0] = times[c];
    sample3(player.pTimes[at], player.pValues[at], pn[at], pc, at);
    if (any === 0) {
      ACC[0] = SMP[0]; ACC[1] = SMP[1]; ACC[2] = SMP[2];
      WSUM[0] = w;
      any = 1;
    } else {
      WSUM[0] += w;
      const mix = w / WSUM[0];
      const s = 1 - mix;
      ACC[0] = ACC[0] * s + SMP[0] * mix;
      ACC[1] = ACC[1] * s + SMP[1] * mix;
      ACC[2] = ACC[2] * s + SMP[2] * mix;
    }
  }
  if (any === 0) return;
  const bp = player.bindP;
  const po = bi * 3;
  if (WSUM[0] < 1) {
    const s = WSUM[0];
    const u = 1 - s;
    ACC[0] = ACC[0] * s + bp[po] * u;
    ACC[1] = ACC[1] * s + bp[po + 1] * u;
    ACC[2] = ACC[2] * s + bp[po + 2] * u;
  }
  const p = player.bones[bi].position;
  // Vector3 stores x/y/z as own fields. _x is the quaternion slot and does not move the bone.
  p.x = ACC[0]; p.y = ACC[1]; p.z = ACC[2];
}

export class ClipPlayer {
  constructor(root, clips) {
    const baked = bake(clips);
    const nb = baked.nb;
    const nc = baked.nc;
    const bones = [];
    const keep = [];
    for (let b = 0; b < nb; b++) {
      const obj = root.getObjectByName(baked.names[b]);
      if (!obj) continue;
      keep.push(b);
      bones.push(obj);
    }
    const n = bones.length;
    this.nb = n;
    this.nc = nc;
    this.bones = bones;
    this.secondary = new Uint8Array(n);
    this.qTimes = new Array(n * nc);
    this.qValues = new Array(n * nc);
    this.qn = new Int32Array(n * nc);
    this.pTimes = new Array(n * nc);
    this.pValues = new Array(n * nc);
    this.pn = new Int32Array(n * nc);
    this.qCursor = new Int32Array(n * nc);
    this.pCursor = new Int32Array(n * nc);
    this.bindQ = new Float64Array(n * 4);
    this.bindP = new Float64Array(n * 3);
    this.holdQ = new Float64Array(n * 4);
    this.weights = new Float64Array(nc);
    this.times = new Float64Array(nc);
    this.dur = baked.dur;
    this.dt = 0.1;
    this.dt = 0;
    this.detail = 0;
    for (let i = 0; i < n; i++) {
      const src = keep[i];
      this.secondary[i] = baked.secondary[src];
      for (let c = 0; c < nc; c++) {
        const from = src * nc + c;
        const to = i * nc + c;
        this.qTimes[to] = baked.qTimes[from];
        this.qValues[to] = baked.qValues[from];
        this.qn[to] = baked.qn[from];
        this.pTimes[to] = baked.pTimes[from];
        this.pValues[to] = baked.pValues[from];
        this.pn[to] = baked.pn[from];
        this.qCursor[to] = 1;
        this.pCursor[to] = 1;
      }
      const obj = bones[i];
      const q = obj.quaternion;
      const x = q._x, y = q._y, z = q._z, w = q._w;
      q._x = 0.1; q._y = 0.1; q._z = 0.1; q._w = 1.1;
      q._x = x; q._y = y; q._z = z; q._w = w;
      const o = i * 4;
      this.bindQ[o] = x; this.bindQ[o + 1] = y; this.bindQ[o + 2] = z; this.bindQ[o + 3] = w;
      this.holdQ[o] = x; this.holdQ[o + 1] = y; this.holdQ[o + 2] = z; this.holdQ[o + 3] = w;
      const p = obj.position;
      const px = p.x, py = p.y, pz = p.z;
      p.x = 0.1; p.y = 0.1; p.z = 0.1;
      p.x = px; p.y = py; p.z = pz;
      const po = i * 3;
      this.bindP[po] = px; this.bindP[po + 1] = py; this.bindP[po + 2] = pz;
    }
  }

  step() {
    const dur = this.dur[0];
    let t = this.times[0] + this.dt;
    if (dur > 0) {
      t = t % dur;
      if (t < 0) t += dur;
    }
    this.times[0] = t;
    const n = this.nb;
    for (let i = 0; i < n; i++) blendBone(this, i);
  }
}
