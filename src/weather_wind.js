// Wind for the world's moving parts. One uniform set (direction, strength with gusts, time) updated once a
// frame from the weather preset (WIND in config_world.js); every swaying thing does its motion in its vertex
// shader from it, so there is no per-object CPU work:
//   swayHook(k)   plants (weeds, shrubs): bend downwind by aWind^2 (0 at the root, 1 at the tip) * k m
//   flagHook      cloth on a pole: streams downwind, droops in calm air, ripples (aFlag: u along, v up, len, h)
import * as THREE from 'three';
import { WIND } from './config_world.js';
import { withAO } from './materials.js';

const wrapPos = (v, p) => { const r = v % p; return r < 0 ? r + p : r; };

export const WIND_U = {
  wxWind: { value: new THREE.Vector4(1, 0, 0, 0) }, // dirX, dirZ, strength 0..1, time
  wxFlagPhase: { value: 0 },
  wxSeaWind: { value: new THREE.Vector4(Math.cos(WIND.presets.clear.dir), Math.sin(WIND.presets.clear.dir), WIND.presets.clear.speed / WIND.ref, 0) },
  wxSeaDrift: { value: new THREE.Vector2(0, 0) },
};

const FLAG_PHASE_WRAP = 20 * Math.PI; // exact common period for sin(ph) and sin(1.7 * ph)
const SEA_PHASE_WRAP = 20 * Math.PI;  // exact common period for sea wave frequencies 1.7, 2.1, 2.4
const state = {
  t: 0, elapsed: 0, key: 'clear', mix: null, flagPhase: 0, prevStr: null,
  seaDirX: Math.cos(WIND.presets.clear.dir), seaDirZ: Math.sin(WIND.presets.clear.dir),
  seaStr: WIND.presets.clear.speed / WIND.ref, seaPhase: 0, seaDriftX: 0, seaDriftZ: 0,
  prevSeaRate: null, prevSeaAdvX: null, prevSeaAdvZ: null,
};
export function setWindPreset(key) {
  state.mix = null;
  state.key = WIND.presets[key] ? key : 'clear';
  const p = WIND.presets[state.key], s = WIND.sea;
  state.seaDirX = Math.cos(p.dir);
  state.seaDirZ = Math.sin(p.dir);
  state.seaStr = Math.min(1, p.speed / WIND.ref);
  state.prevSeaRate = s.phaseBase + s.phaseWind * state.seaStr;
  const adv = s.advBase + s.advWind * state.seaStr;
  state.prevSeaAdvX = state.seaDirX * adv;
  state.prevSeaAdvZ = state.seaDirZ * adv;
  WIND_U.wxSeaWind.value.set(state.seaDirX, state.seaDirZ, state.seaStr, state.seaPhase);
}
// a weather change in progress (src/weather_change.js): the wind moves from preset a to b (k 0..1); the sea
// follows on its own time constant, so nothing is reset here
export function setWindMix(a, b, k) {
  const pa = WIND.presets[a] || WIND.presets.clear, pb = WIND.presets[b] || WIND.presets.clear;
  const l = (x, y) => x + (y - x) * k;
  state.mix = { speed: l(pa.speed, pb.speed), dir: l(pa.dir, pb.dir), gust: l(pa.gust, pb.gust) };
}
// once a frame (src/weather.js frame); returns the current wind speed in m/s for other users (dust, smoke)
export function updateWind(dt) {
  const p = state.mix || WIND.presets[state.key] || WIND.presets.clear, s = WIND.sea;
  // dt feeds the gust phase and the clock every swaying vertex reads: NaN or Infinity there (a lost frame, a
  // NaN timeScale) leaves the whole uniform NaN and every plant, flag, cable and dust mote leaves the screen
  const step = dt > 0 && dt < WIND.timeWrap ? dt : 0;
  state.elapsed += step;
  state.t = (state.t + step) % WIND.timeWrap;
  const [a, b] = WIND.gustPeriod, et = state.elapsed;
  const g = 0.5 + 0.5 * Math.sin((et * 2 * Math.PI) / a) * Math.sin((et * 2 * Math.PI) / b + 1.3);
  const speed = p.speed * (1 + p.gust * (g - 0.5) * 2);
  const strength = Math.min(1, speed / WIND.ref);
  const dirX = Math.cos(p.dir), dirZ = Math.sin(p.dir);
  const prevS = state.prevStr === null ? strength : state.prevStr;
  if (step > 0) {
    state.flagPhase = (state.flagPhase + 0.5 * ((6 + 9 * prevS) + (6 + 9 * strength)) * step) % FLAG_PHASE_WRAP;
    const alpha = 1 - Math.exp(-step / s.tau);
    state.seaDirX += (dirX - state.seaDirX) * alpha;
    state.seaDirZ += (dirZ - state.seaDirZ) * alpha;
    const dLen = Math.hypot(state.seaDirX, state.seaDirZ) || 1;
    state.seaDirX /= dLen; state.seaDirZ /= dLen;
    state.seaStr += (strength - state.seaStr) * alpha;
    const rate = s.phaseBase + s.phaseWind * state.seaStr;
    const prevR = state.prevSeaRate === null ? rate : state.prevSeaRate;
    state.seaPhase = (state.seaPhase + 0.5 * (prevR + rate) * step) % SEA_PHASE_WRAP;
    state.prevSeaRate = rate;
    const adv = s.advBase + s.advWind * state.seaStr;
    const advX = state.seaDirX * adv, advZ = state.seaDirZ * adv;
    const prevAx = state.prevSeaAdvX === null ? advX : state.prevSeaAdvX;
    const prevAz = state.prevSeaAdvZ === null ? advZ : state.prevSeaAdvZ;
    state.seaDriftX = wrapPos(state.seaDriftX + 0.5 * (prevAx + advX) * step, s.advWrap);
    state.seaDriftZ = wrapPos(state.seaDriftZ + 0.5 * (prevAz + advZ) * step, s.advWrap);
    state.prevSeaAdvX = advX; state.prevSeaAdvZ = advZ;
  }
  state.prevStr = strength;
  WIND_U.wxWind.value.set(dirX, dirZ, strength, state.t);
  WIND_U.wxFlagPhase.value = state.flagPhase;
  WIND_U.wxSeaWind.value.set(state.seaDirX, state.seaDirZ, state.seaStr, state.seaPhase);
  WIND_U.wxSeaDrift.value.set(state.seaDriftX, state.seaDriftZ);
  return speed;
}
export const windSpeed = () => WIND_U.wxWind.value.z * WIND.ref;

const DECL = 'uniform vec4 wxWind;\n';
const FLAG_DECL = DECL + 'uniform float wxFlagPhase;\n';
// plants: aWind 0 at the root .. 1 at the top; k = metres the top moves at full wind
export function swayHook(k) {
  const kk = Number.isFinite(k) ? k : 0; // a NaN amplitude would be written into the shader as "NaN"
  return (shader) => {
    shader.uniforms.wxWind = WIND_U.wxWind;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\n' + DECL + 'attribute float aWind;')
      .replace('#include <begin_vertex>', ['#include <begin_vertex>',
        '{ float wph = dot(transformed.xz, vec2(0.71, 0.53)); float ws = aWind * aWind * wxWind.z * ' + kk.toFixed(3) + ';',
        '  float wb = 0.55 + 0.45 * sin(wxWind.w * 1.9 + wph), wf = sin(wxWind.w * 5.3 + wph * 2.1);',
        '  transformed.xz += wxWind.xy * ws * wb + vec2(-wxWind.y, wxWind.x) * ws * 0.3 * wf; transformed.y -= ws * ws * 0.4; }'].join('\n'));
  };
}

// cloth on a pole. position = the attachment point at the pole top; aFlag = (u 0..1 along, v 0..1 down, len, h)
const FLAG_VS = [
  '{ float u = aFlag.x, v = aFlag.y, s = 0.25 + 0.75 * wxWind.z;',
  '  vec3 dn = normalize(vec3(wxWind.x * s, -(1.0 - s) * 1.4, wxWind.y * s));', // the cloth's long axis
  '  vec3 sd = normalize(vec3(-wxWind.y, 0.0, wxWind.x));',
  '  float ph = wxFlagPhase - u * 9.0 + dot(position.xz, vec2(0.3, 0.7));',
  '  float rip = sin(ph) * u * (0.08 + 0.12 * wxWind.z) * aFlag.z + sin(ph * 1.7 + v * 3.0) * u * 0.03 * aFlag.z;',
  '  transformed = position + dn * u * aFlag.z + vec3(0.0, -v * aFlag.w, 0.0) + sd * rip;',
  '  objectNormal = normalize(sd - dn * cos(ph) * u * 0.6); }',
].join('\n');
export function flagHook(shader) {
  shader.uniforms.wxWind = WIND_U.wxWind;
  shader.uniforms.wxFlagPhase = WIND_U.wxFlagPhase;
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\n' + FLAG_DECL + 'attribute vec4 aFlag;')
    .replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\n#ifndef WX_FLAG_N\n#define WX_FLAG_N\n#endif')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\n' + FLAG_VS);
}
// depth material for the shadow pass of a flag (the same motion)
export function flagDepth() {
  const m = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking });
  m.onBeforeCompile = (s) => {
    s.uniforms.wxWind = WIND_U.wxWind;
    s.uniforms.wxFlagPhase = WIND_U.wxFlagPhase;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + FLAG_DECL + 'attribute vec4 aFlag;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvec3 objectNormal = vec3(0.0);\n' + FLAG_VS);
  };
  return m;
}

// adds the sway to a (prop) material once
export function makeSway(mat, k) {
  if (!mat || mat.userData.wxSway) return mat;
  const kk = Number.isFinite(k) ? k : 0;
  mat.userData.wxSway = true;
  withAO(mat, mat.userData.aoKey || 'prop', swayHook(kk));
  mat.userData.aoKey = (mat.userData.aoKey || 'prop') + '|sway' + kk;
  return mat;
}
