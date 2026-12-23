// Visual recoil (no THREE / DOM): damped springs that a shot kicks and that settle by themselves.
// The camera part rotates only the rendered view (Arsenal.applyFeel), never player.pitch / yaw, so the
// aim, hit registration, bots and the netcode see exactly what the spray pattern in src/recoil.js gives.
// The view-model part drives the first-person gun's setback / rise / roll / side (src/viewmodel.js).
import { FEEL_CLASS, FEEL_ADS, FEEL_HAND, FEEL_NUDGE, FEEL_FLINCH, GUNS } from './config_gunfeel.js';

export const STEP = 1 / 240; // s, fixed sub-step

// Peak displacement of a spring kicked from rest with velocity v0, as a share of v0 / omega.
export function peakFactor(z) {
  if (z >= 1) return Math.exp(-1); // critically damped limit
  const s = Math.sqrt(1 - z * z);
  return Math.exp((-z / s) * Math.atan2(s, z));
}

// Exact discrete solution of x'' = -k x - c x' over one STEP (any stiffness stays stable and accurate).
export class Spring {
  constructor(k = 400, z = 0.5) { this.x = 0; this.v = 0; this.set(k, z); }
  set(k, z) {
    // k <= 0 (or NaN) has no oscillation to damp: without the floor the exact solution divides 0 by 0 and
    // every later frame would carry NaN into the camera rotation and the gun's transform
    const kk = k > 1e-6 ? k : 1e-6;
    const zz = Number.isFinite(z) ? Math.min(0.999, Math.max(0.05, z)) : 0.5, w = Math.sqrt(kk), a = zz * w, wd = w * Math.sqrt(1 - zz * zz);
    const e = Math.exp(-a * STEP), co = Math.cos(wd * STEP), si = Math.sin(wd * STEP);
    this.w = w; this.pf = peakFactor(zz);
    // [x', v'] = [[xx, xv], [vx, vv]] . [x, v]
    this.xx = e * (co + (a / wd) * si); this.xv = (e * si) / wd;
    this.vx = (-e * w * w * si) / wd; this.vv = e * (co - (a / wd) * si);
  }
  // kick so that the first swing peaks at about `amount` from rest
  kick(amount) { if (Number.isFinite(amount)) this.v += (amount * this.w) / this.pf; }
  step() {
    const x = this.x, v = this.v;
    this.x = this.xx * x + this.xv * v;
    this.v = this.vx * x + this.vv * v;
  }
  reset() { this.x = 0; this.v = 0; }
}

const sgn = (rnd) => (rnd() < 0.5 ? -1 : 1);
const amt = (rnd) => 0.6 + rnd() * 0.4; // shot-to-shot variation of the kick
const HAND = ['hBack', 'hRise', 'hRoll', 'hDrop', 'hHead']; // reload knocks, flinches: their own slow springs
const CHANNELS = ['camP', 'camY', 'camR', 'back', 'rise', 'roll', 'side', ...HAND];

export class FeelState {
  constructor() {
    for (const c of CHANNELS) this[c] = new Spring();
    for (const c of HAND) this[c].set(FEEL_HAND.k, FEEL_HAND.z);
    this.cls = null;
    this.acc = 0;
  }

  // the feel class of a weapon id (null: no recoil feel, e.g. the knife)
  static classOf(id) {
    const g = GUNS[id];
    return g && g.feel ? FEEL_CLASS[g.feel] || null : null;
  }

  _tune(cls) {
    if (cls === this.cls) return;
    this.cls = cls;
    for (const c of ['camP', 'camY', 'camR']) this[c].set(cls.cam.k, cls.cam.z);
    for (const c of ['back', 'rise', 'roll', 'side']) this[c].set(cls.vm.k, cls.vm.z);
  }

  // One shot of weapon `id`. mul: stance multiplier (src/weapons.js _recoilMul), ads 0..1, rnd() in [0, 1).
  // Returns the class used (for the caller's camera shake) or null.
  kick(id, mul, ads, rnd) {
    const cls = FeelState.classOf(id);
    if (!cls) return null;
    this._tune(cls);
    const ck = mul * (1 - ads * (1 - FEEL_ADS.cam)), vk = mul * (1 - ads * (1 - FEEL_ADS.vm));
    this.camP.kick(cls.cam.pitch * ck * amt(rnd));
    this.camY.kick(cls.cam.yaw * ck * sgn(rnd) * amt(rnd));
    this.camR.kick(cls.cam.roll * ck * sgn(rnd) * amt(rnd));
    this.back.kick(cls.vm.back * vk * amt(rnd));
    this.rise.kick(cls.vm.rise * vk * amt(rnd));
    this.roll.kick(cls.vm.roll * vk * sgn(rnd) * amt(rnd));
    this.side.kick(cls.vm.side * vk * sgn(rnd) * amt(rnd));
    return cls;
  }

  // the hands work the gun: name is a FEEL_NUDGE entry (unknown names do nothing)
  nudge(name, ads = 0) {
    const n = FEEL_NUDGE[name];
    if (!n) return false;
    const k = 1 - ads * (1 - FEEL_HAND.ads);
    this.hBack.kick(n.back * k); this.hRise.kick(n.rise * k); this.hRoll.kick(n.roll * k); this.hDrop.kick(n.drop * k);
    return true;
  }

  // hit, or a round passing close. side: -1 (from the left) .. 1 (from the right), strength 0..1.35
  flinch(side, strength, ads = 0) {
    if (!(strength > 0) || !Number.isFinite(side)) return;
    const F = FEEL_FLINCH, room = Math.max(0, 1 - Math.abs(this.hRise.x / F.rise) - Math.abs(this.hHead.x / F.head));
    const s = strength * room, k = s * (1 - ads * (1 - FEEL_HAND.ads));
    this.hBack.kick(F.back * k); this.hRise.kick(F.rise * k); this.hRoll.kick(F.roll * side * k); this.hDrop.kick(F.drop * k);
    this.hHead.kick(F.head * side * s);
  }

  update(dt) {
    if (!(dt > 0) || !Number.isFinite(dt)) return;
    this.acc = Math.min(this.acc + dt, 0.1);
    while (this.acc >= STEP) {
      for (let i = 0; i < CHANNELS.length; i++) this[CHANNELS[i]].step();
      this.acc -= STEP;
    }
  }

  reset() { for (const c of CHANNELS) this[c].reset(); this.acc = 0; }
}
