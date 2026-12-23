// Night lights for the weather hook (src/weather_surface.js): finds the map's lamp heads (lamp posts,
// flood masts) from the meshes that use the lamp material, and every few frames points the hook's
// lamp slots at the ones nearest the camera. Also the soft fill around the player's eye and the
// soldier rim. All analytic and unshadowed: no THREE lights are added, so nothing recompiles.
import * as THREE from 'three';
import { WEATHER } from './config.js';
import { WX_UNIFORMS, WX_MAX_LAMPS } from './weather_surface.js';

const _v = new THREE.Vector3();
const CELL = 2;        // m, vertex clustering grid for lamp heads
const MERGE = 3.2;     // m, heads closer than this are one lamp (a mast's bar of four)
const MIN_Y = 2.5;     // m above the lowest ground, below that it is a vehicle lamp

// Lamp heads as [{ x, y, z }] from every mesh drawn with `lampMat`.
export function findLamps(root, lampMat) {
  const cells = new Map();
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    if (!o.isMesh || o.material !== lampMat || !o.geometry.attributes.position) return;
    const pos = o.geometry.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      _v.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
      const k = Math.floor(_v.x / CELL) + ',' + Math.floor(_v.y / CELL) + ',' + Math.floor(_v.z / CELL);
      const c = cells.get(k) || { x: 0, y: 0, z: 0, n: 0 };
      c.x += _v.x; c.y += _v.y; c.z += _v.z; c.n++;
      cells.set(k, c);
    }
  });
  const pts = [...cells.values()].map((c) => ({ x: c.x / c.n, y: c.y / c.n, z: c.z / c.n, n: c.n }));
  const out = [];
  for (const p of pts) {
    const near = out.find((q) => Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z) < MERGE);
    if (!near) { out.push({ ...p }); continue; }
    const n = near.n + p.n;
    Object.assign(near, { x: (near.x * near.n + p.x * p.n) / n, y: (near.y * near.n + p.y * p.n) / n, z: (near.z * near.n + p.z * p.n) / n, n });
  }
  return out;
}

export class NightLights {
  constructor() { this.lamps = []; this.timer = 0; this.n = 0; this.saved = null; this.sv = [new THREE.Color(), new THREE.Color(), new THREE.Color()]; }

  // `groundY(x, z)` gives the floor under a lamp (its height above that sets the pool radius).
  onMap(root, lampMat, groundY) {
    this.lamps = findLamps(root, lampMat).map((l) => {
      const h = l.y - groundY(l.x, l.y - 0.5, l.z);
      return { x: l.x, y: l.y - 0.3, z: l.z, h, r: Math.min(20, Math.max(8, 3 + h * 1.4)), broken: false };
    }).filter((l) => l.h > MIN_Y);
    this.timer = 0;
  }

  // Mark the nearest night lamp within `radius` metres as broken (or restored) and refresh slots immediately.
  setLampBroken(x, y, z, broken, radius = 2.4) {
    let best = null, bestD2 = radius * radius;
    for (const l of this.lamps) {
      const dx = l.x - x, dy = l.y + 0.3 - y, dz = l.z - z;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 < bestD2) { bestD2 = d2; best = l; }
    }
    if (!best) return false;
    best.broken = !!broken;
    this.timer = 0;
    return true;
  }

  resetBroken() {
    for (const l of this.lamps) l.broken = false;
    this.timer = 0;
  }

  // p: the weather preset (p.night = { lamp, fill, fillR, rim, solAmb } or undefined); q: quality multiplier.
  update(dt, eye, p, q) {
    const U = WX_UNIFORMS, nt = p.night;
    if (!nt) {
      U.wxLampN.value = 0; this.n = 0;
      for (const c of [U.wxFillCol, U.wxRimCol, U.wxSolAmb]) c.value.setRGB(0, 0, 0);
      return;
    }
    U.wxFill.value.set(eye.x, eye.y, eye.z, nt.fillR);
    U.wxFillCol.value.fromArray(nt.fill);
    U.wxFillK.value = nt.fillK ?? 1;
    U.wxRimCol.value.fromArray(nt.rim);
    U.wxSolAmb.value.fromArray(nt.solAmb);
    U.wxLampCol.value.fromArray(nt.lamp);
    this.timer -= dt;
    if (this.timer > 0) return;
    this.timer = 0.25;
    const max = Math.min(WX_MAX_LAMPS, Math.round(WEATHER.nightLamps * q));
    const near = this.lamps
      .filter((l) => !l.broken)
      .map((l) => ({ l, d: Math.hypot(l.x - eye.x, l.z - eye.z) - l.r }))
      .sort((a, b) => a.d - b.d).slice(0, max);
    near.forEach(({ l }, i) => U.wxLamp.value[i].set(l.x, l.y, l.z, l.r));
    this.n = near.length;
    U.wxLampN.value = this.n;
  }

  // The viewmodel scene shares the hook but lives in its own coordinates: no world lights on it.
  mute(on) {
    const U = WX_UNIFORMS;
    if (on) {
      this.saved = U.wxLampN.value; U.wxLampN.value = 0;
      [U.wxFillCol, U.wxRimCol, U.wxSolAmb].forEach((c, i) => { this.sv[i].copy(c.value); c.value.setRGB(0, 0, 0); });
      return;
    }
    if (this.saved === null) return;
    U.wxLampN.value = this.saved;
    [U.wxFillCol, U.wxRimCol, U.wxSolAmb].forEach((c, i) => c.value.copy(this.sv[i]));
    this.saved = null;
  }
}
