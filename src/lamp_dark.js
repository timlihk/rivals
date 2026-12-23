// Reactive lamp lighting: when any breakable lamp fitting (lampFit) or glass lamp globe breaks,
// extinguishes its analytic shader glow (pierLamps, townLampOn, scLampTex/scOutOn, pkLampOn, hkLight,
// hkDeadLamps, nwDeadPools, NightLights wxLamp) on every client, emits a brief electrical spark/flicker
// when broken live, and restores everything cleanly on round reset.
import * as THREE from 'three';
import { LAMP_DARK } from './config_lighting.js';
import { PIER_LAMPS, setPierLamp, resetPierLamps } from './pier_light.js';
import { LAMPS as TOWN_LAMPS, setTownLamp, resetTownLamps } from './town_history.js';
import { SC_OUT_SLOTS, setSchoolIndoorLamp, setSchoolCanopyLamp, setSchoolOutLamp, resetSchoolLamps } from './school_light.js';
import { PEAK_LAMP_SLOTS, setPeakLamp, resetPeakLamps } from './peak_indoor.js';
import { setHkStreetLamp, resetHkLight } from './hk_light.js';
import { addHkDeadLamp, resetHkDeadLamps } from './hk_surface.js';
import { addNamwaiDeadPool, resetNamwaiDeadPools } from './namwai_materials.js';

const LAMP_NAME = /lamp|bulb|lantern|globe/i;
const _pos = new THREE.Vector3(), _dir = new THREE.Vector3(0, -1, 0), _sparkCol = new THREE.Color(...LAMP_DARK.sparkColor);

export function boxCenter(b) {
  return [(b.minX + b.maxX) * 0.5, (b.minY + b.maxY) * 0.5, (b.minZ + b.maxZ) * 0.5];
}

export function isLampDef(def) {
  if (!def) return false;
  if (def.kind === 'lampFit') return true;
  if (def.kind === 'glassware') {
    const m = def.mat;
    if (!m) return false;
    if (typeof m.emissiveIntensity === 'number' && m.emissiveIntensity > 0.4) return true;
    return LAMP_NAME.test(m.name || '');
  }
  return false;
}

// The 34 analytic lamp positions matching src/town_history.js townLampOn[0..33].
let _townSlots = null;
export function townLampSlots() {
  if (_townSlots) return _townSlots;
  const slots = [];
  const L = TOWN_LAMPS;
  // 0..6: row 0 (z = 5.5, phase 12, lx = -52 + i * 16)
  for (let i = 0; i < 7; i++) slots.push([-52 + i * L.lantern.pitch, L.lantern.y, L.lantern.rows[0][0]]);
  // 7..13: row 1 (z = -5.5, phase 4, lx = -44 + i * 16)
  for (let i = 0; i < 7; i++) slots.push([-44 + i * L.lantern.pitch, L.lantern.y, L.lantern.rows[1][0]]);
  // 14..17: alley lamps (bit 0: x > 0, bit 1: z > 0)
  for (let j = 0; j < 4; j++) slots.push([(j & 1 ? 1 : -1) * L.alley.x, L.alley.y, (j & 2 ? 1 : -1) * L.alley.z]);
  // 18..33: shop bracket lamps (k = 0 west, k = 1 east mirror; fi = 0..3; si = 0 -, 1 +)
  for (let k = 0; k < 2; k++) {
    const m = k === 0 ? 1 : -1;
    for (const [fx, fz, s] of L.shop.fronts) {
      for (const sg of [-1, 1]) slots.push([m * (fx + sg * s), L.shop.y, m * (fz - L.shop.out)]);
    }
  }
  _townSlots = slots;
  return slots;
}

export function schoolGridIndex(x, z, step) {
  const N = LAMP_DARK.schoolGridSize, H = N >> 1;
  return [
    Math.max(0, Math.min(N - 1, Math.floor(x / step) + H)),
    Math.max(0, Math.min(N - 1, Math.floor(z / step) + H)),
  ];
}

export function matchLampSlot(x, y, z, slots, radius = LAMP_DARK.matchRadius) {
  let best = -1, bestD2 = radius * radius;
  for (let i = 0; i < slots.length; i++) {
    const s = slots[i];
    const sx = Array.isArray(s) ? s[0] : s.x, sy = Array.isArray(s) ? s[1] : s.y, sz = Array.isArray(s) ? s[2] : s.z;
    const dx = sx - x, dy = sy - y, dz = sz - z;
    const d2 = dx * dx + dy * dy + dz * dz;
    if (d2 < bestD2) { bestD2 = d2; best = i; }
  }
  return best;
}

// Brief electrical sputter when a lamp breaks live; strictly 0 at or past duration.
export function flickerGain(age, duration, seed = 1) {
  if (!(duration > 0) || age >= duration) return 0;
  const u = Math.max(0, age / duration);
  const pulse = Math.sin(age * Math.PI * 2 * LAMP_DARK.flickerHz + seed * 3.7);
  return pulse > 0.15 ? (1 - u) * 0.85 : 0;
}

// Point inside Hillside School interior voids (matching src/school_light.js scIn).
function schoolIsIndoor(x, y, z) {
  const a = Math.abs(x);
  return (z > 23 && a > 18 && a < 46 && y < 8.4)
    || (z > -3 && z < 13 && a > 24 && a < 46 && y > 3.8 && y < 7.8)
    || (z < -9 && z > -27 && y > 7.8 && ((a < 13 && y < 18.7) || (a > 22 && a < 46 && y < 11.6)));
}

export class LampDark {
  constructor(game) {
    this.game = game;
    this.mapKey = '';
    this.links = new Map(); // def index -> { c:[x,y,z], actions:[{ set(gain), ... }] }
    this.flicker = [];
  }

  _resetAllShaders() {
    resetPierLamps();
    resetTownLamps();
    resetSchoolLamps();
    resetPeakLamps();
    resetHkLight();
    resetHkDeadLamps();
    resetNamwaiDeadPools();
    this.game?.weather?.lights?.resetBroken?.();
  }

  onMap(defs) {
    this.links.clear();
    this.flicker.length = 0;
    this.mapKey = this.game?.mapKey || '';
    this._resetAllShaders();
    if (!defs) return;
    const mk = this.mapKey;
    const tSlots = mk === 'town' ? townLampSlots() : null;
    for (let i = 0; i < defs.length; i++) {
      const def = defs[i];
      if (!isLampDef(def) || !def.box) continue;
      const c = boxCenter(def.box), [x, y, z] = c;
      const actions = [];
      if (mk === 'pier') {
        const idx = matchLampSlot(x, y, z, PIER_LAMPS, LAMP_DARK.matchRadius);
        if (idx >= 0) actions.push({ set: (g) => setPierLamp(idx, g), flicker: true });
      } else if (mk === 'town') {
        const idx = matchLampSlot(x, y, z, tSlots, LAMP_DARK.matchRadius);
        if (idx >= 0) actions.push({ set: (g) => setTownLamp(idx, g), flicker: true });
      } else if (mk === 'school') {
        if (schoolIsIndoor(x, y, z)) {
          actions.push({ set: (g) => setSchoolIndoorLamp(x, y, z, g), flicker: true });
        } else {
          const oi = matchLampSlot(x, y, z, SC_OUT_SLOTS, LAMP_DARK.schoolOutRadius);
          if (oi >= 0) actions.push({ set: (g) => setSchoolOutLamp(oi, g), flicker: true });
          else if (y < LAMP_DARK.schoolCanopyMaxY) actions.push({ set: (g) => setSchoolCanopyLamp(x, z, g), flicker: true });
        }
      } else if (mk === 'peak') {
        const idx = matchLampSlot(x, y, z, PEAK_LAMP_SLOTS, LAMP_DARK.matchRadius);
        if (idx >= 0) actions.push({ set: (g) => setPeakLamp(idx, g), flicker: true });
      } else if (mk === 'hkcentral') {
        actions.push({
          set: (g) => {
            if (g > 0) return;
            const hitStreet = setHkStreetLamp(x, z, false, LAMP_DARK.nightMatchRadius);
            if (!hitStreet && y < LAMP_DARK.hkSoffitMaxY) addHkDeadLamp(x, y, z, LAMP_DARK.hkDeadRadius);
          },
          flicker: false,
        });
      } else if (mk === 'namwai') {
        actions.push({
          set: (g) => { if (g <= 0) addNamwaiDeadPool(x, z, LAMP_DARK.nwPoolRadius); },
          flicker: false,
        });
      }
      this.links.set(i, { c, actions });
    }
  }

  onBreak(id, def, silent = false) {
    const entry = this.links.get(id);
    if (!entry && !isLampDef(def)) return;
    const c = entry ? entry.c : (def?.box ? boxCenter(def.box) : null);
    if (!c) return;
    const [x, y, z] = c;
    // Night-weather analytic lamp pool (all 9 maps)
    this.game?.weather?.lights?.setLampBroken?.(x, y, z, true, LAMP_DARK.nightMatchRadius);
    if (entry) {
      for (const a of entry.actions) {
        if (!silent && a.flicker && LAMP_DARK.flickerSecs > 0) {
          this.flicker.push({ set: a.set, age: 0, dur: LAMP_DARK.flickerSecs, seed: id + 1 });
          a.set(flickerGain(0.01, LAMP_DARK.flickerSecs, id + 1));
        } else {
          a.set(0);
        }
      }
    }
    if (!silent && this.game?.fx) {
      const fx = this.game.fx;
      _pos.set(x, y, z);
      fx.sparks?.(_pos, _dir, LAMP_DARK.sparkCount, _sparkCol);
      fx.flash?.(_pos, 0xffd28a, LAMP_DARK.sparkFlashPeak, LAMP_DARK.sparkFlashDist, LAMP_DARK.sparkFlashLife, false);
    }
  }

  tick(dt) {
    if (!this.flicker.length) return;
    const step = dt > 0 && Number.isFinite(dt) ? Math.min(dt, 0.1) : 0;
    let alive = 0;
    for (let i = 0; i < this.flicker.length; i++) {
      const f = this.flicker[i];
      f.age += step;
      if (f.age >= f.dur) { f.set(0); continue; }
      f.set(flickerGain(f.age, f.dur, f.seed));
      this.flicker[alive++] = f;
    }
    this.flicker.length = alive;
  }

  reset() {
    this.flicker.length = 0;
    this._resetAllShaders();
  }
}
