// Exposure from the rendered image, and the sun's visibility for the lens glare, at no extra pass.
// The bloom's bright pass already reads the whole HDR frame. Its output alpha is unused, so a block of
// METER.grid x (METER.grid + 1) texels in its corner carries the readings: a grid of log luminances over the
// frame (four taps each), and one row of taps on and round the sun's screen position. The block is read back
// by a GPU reduction in the composer. Standalone users without display passes use a pixel-pack buffer.
// A map turns it on with `meter: { ref }` in its daylight table (src/pier_sky.js); `ref` is the average
// scene luminance at which the map's authored exposure stands unchanged.
import * as THREE from 'three';
import { RENDER } from './config_render.js';
import { unbindPixelPack } from './weapon_thumbs.js';
import { mapLook } from './map_look.js';
import { EXPOSURE } from './config_camera.js';

const M = RENDER.meter, N = M.grid;
const PATCH = `
  if (meterOn > 0.5 && gl_FragCoord.x < ${N}.0 && gl_FragCoord.y < ${N + 1}.0) {
    vec2 mc = floor(gl_FragCoord.xy);
    float mv = 0.0;
    if (mc.y < ${N}.0) {
      vec2 g = (mc + 0.5) / ${N}.0;
      for (int i = 0; i < 4; i++) {
        vec2 o = (vec2(float(i / 2), mod(float(i), 2.0)) - 0.5) / ${2 * N}.0;
        mv += log2(max(luminance(texture2D(tDiffuse, g + o).rgb), 0.0005));
      }
      mv *= 0.25;
    } else {
      float a = mc.x * 0.8976;
      vec2 p = meterSun.xy + (mc.x < 0.5 ? vec2(0.0) : vec2(cos(a), sin(a)) * meterSun.zw);
      if (p.x > 0.0 && p.x < 1.0 && p.y > 0.0 && p.y < 1.0) mv = min(luminance(texture2D(tDiffuse, p).rgb), 64.0);
    }
    gl_FragColor.a = mv;
  }
}`;

// Pure parts (tested in test/exposure_meter.test.mjs, test/camlayer_exposure.test.mjs).
// Weight of a grid cell at (dx, dy) from the frame's centre (each -0.5..0.5): a gaussian spot on a flat floor.
export const meterWeight = (dx, dy, centre = M.centre, width = M.centreWidth ?? 9) => 1 + centre * Math.exp(-(dx * dx + dy * dy) * width);
// Centre-weighted mean of the grid's log2 luminances. clip = [lo, hi] (log2): each cell is clamped first, so a
// bright sky can pull the average up by at most hi - log2(ref) stops (src/config_camera.js EXPOSURE.highClip).
export function meterLog(values, n = N, centre = M.centre, clip = null) {
  let sum = 0, weight = 0;
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const w = meterWeight((x + .5) / n - .5, (y + .5) / n - .5, centre);
    const v = clip ? Math.min(clip[1], Math.max(clip[0], values[y * n + x])) : values[y * n + x];
    sum += v * w; weight += w;
  }
  return sum / weight;
}
// The clip window round a map's reference.
export const meterClip = (ref, e = EXPOSURE) => [Math.log2(ref) - e.shadowClip, Math.log2(ref) + e.highClip];
// EV offset for a scene whose log-average luminance is 2^logAvg, on a map calibrated at `ref`, inside `range`.
export const meterTarget = (logAvg, ref, m = M, range = null) => Math.min(range ? range[1] : m.maxEv, Math.max(range ? range[0] : m.minEv, (Math.log2(ref) - logAvg) * m.strength));
export const meterStep = (ev, target, dt, tau = M.tau) => ev + (target - ev) * (1 - Math.exp(-Math.max(0, dt) / tau));
// The eye's adaptation: toward a brighter scene (the target stops down) fast, toward a darker one slowly.
export const adaptStep = (ev, target, dt, e = EXPOSURE) => meterStep(ev, target, dt, target < ev ? e.tauBright : e.tauDark);
// Clamp of the correction: the map look's own `meter.range`, the night's, or the default.
export function meterRange(lighting, cfg, e = EXPOSURE) {
  if (!e.image) return [0, 0]; // the light volume adapts the eye; the meter only watches the sun
  if ((lighting.meterRefK ?? 1) < 1) return cfg?.range ? [e.night[0], Math.min(e.night[1], cfg.range[1])] : e.night; // a map's cap holds at night too
  return cfg?.range || [e.minEv, e.maxEv];
}
// A map's meter: its look's `meter`, or the camera layer's reference for a map that had none (School, Peak).
export function meterConfig(lighting, e = EXPOSURE) {
  const own = mapLook(lighting)?.meter;
  if (own) return own;
  const ref = e.refs[lighting.mapId];
  if (!ref) return null;
  return typeof ref === 'number' ? { ref } : ref;
}
// Share of the sun taps that see the disc.
export function sunSeen(taps, level = M.sunLevel) {
  let s = 0;
  for (const v of taps) s += Math.min(1, Math.max(0, v / level));
  return s / taps.length;
}

export function createMeter(renderer, bloom, gpu = null) {
  const mat = bloom.materialHighPassFilter;
  mat.uniforms.meterOn = { value: 0 };
  mat.uniforms.meterSun = { value: new THREE.Vector4(-1, -1, 0, 0) };
  const at = mat.fragmentShader.lastIndexOf('}');
  mat.fragmentShader = mat.fragmentShader.slice(0, at).replace('uniform float smoothWidth;', 'uniform float smoothWidth;\nuniform float meterOn; uniform vec4 meterSun;') + PATCH;
  mat.needsUpdate = true;
  const buffer = new Uint16Array(N * (N + 1) * 4), logs = new Float32Array(N * N), taps = new Float32Array(N);
  const sunNdc = new THREE.Vector3(), lastPos = new THREE.Vector3(), lastDir = new THREE.Vector3(), dir = new THREE.Vector3();
  let pending = false, failed = false, cut = true, fresh = false, target = 0, seenTarget = 0, serial = 0, tick = 0;
  const state = { ev: 0, sun: 0, sunUv: new THREE.Vector2(-1, -1), on: false, logAvg: 0 };
  const read = (ref, range) => {
    const rt = bloom.renderTargetBright, mine = ++serial, wasCut = cut;
    pending = true;
    const p = renderer.readRenderTargetPixelsAsync(rt, 0, 0, N, N + 1, buffer);
    unbindPixelPack(renderer); // three r170 leaves PIXEL_PACK_BUFFER bound across its await
    p.then(() => {
      unbindPixelPack(renderer);
      pending = false;
      if (mine !== serial) return;
      for (let i = 0; i < N * N; i++) logs[i] = THREE.DataUtils.fromHalfFloat(buffer[i * 4 + 3]);
      for (let i = 0; i < N; i++) taps[i] = THREE.DataUtils.fromHalfFloat(buffer[(N * N + i) * 4 + 3]);
      state.logAvg = meterLog(logs, N, M.centre, meterClip(ref));
      target = meterTarget(state.logAvg, ref, M, range);
      seenTarget = sunSeen(taps);
      fresh = true;
      if (wasCut) { state.ev = target; state.sun = seenTarget; cut = false; }
    }, () => { unbindPixelPack(renderer); pending = false; failed = true; });
  };
  return {
    state, gpu,
    // Before the frame is drawn: where the sun is on screen, and one step of adaptation. Returns the exposure factor.
    frame(camera, lighting, dt) {
      const cfg = meterConfig(lighting);
      state.on = !!cfg && bloom.enabled && !failed;
      mat.uniforms.meterOn.value = state.on ? 1 : 0;
      if (!state.on) { gpu?.reset(); state.ev = 0; state.sun = 0; cut = true; return 1; }
      camera.getWorldDirection(dir);
      if (lastPos.distanceToSquared(camera.position) > M.cutMove * M.cutMove || lastDir.dot(dir) < M.cutTurn) { cut = true; serial++; }
      lastPos.copy(camera.position); lastDir.copy(dir);
      sunNdc.copy(lighting.sunDir).multiplyScalar(1e4).add(camera.position).project(camera);
      const inFront = lighting.sunDir.dot(dir) > 0.05;
      state.sunUv.set(inFront ? sunNdc.x * .5 + .5 : -1, inFront ? sunNdc.y * .5 + .5 : -1);
      const ry = M.sunRing / Math.max(1e-3, camera.fov);
      mat.uniforms.meterSun.value.set(state.sunUv.x, state.sunUv.y, ry / camera.aspect, ry);
      if (gpu) {
        state.sun = cut ? 0 : 1; // glare is modulated by the GPU result in the display pass
        return 1;
      }
      if (!cut && fresh) {
        state.ev = adaptStep(state.ev, target, dt);
        state.sun = meterStep(state.sun, seenTarget, dt, M.sunTau);
      }
      return Math.pow(2, state.ev);
    },
    // After the frame: ask for the block the bright pass just wrote.
    sample(lighting, dt) {
      const cfg = meterConfig(lighting);
      if (!state.on || !cfg || pending) return;
      const refresh = ++tick % M.every === 0 || cut;
      if (gpu) {
        gpu.sample(cfg.ref * (lighting.meterRefK ?? 1), dt, cut, refresh, meterRange(lighting, cfg)); // meterRefK: the weather's night (src/weather.js)
        cut = false;
        return;
      }
      if (!refresh) return;
      try { read(cfg.ref * (lighting.meterRefK ?? 1), meterRange(lighting, cfg)); } catch { failed = true; pending = false; }
    },
    reset() {
      gpu?.reset();
      serial++; pending = false; failed = false; cut = true; fresh = false; tick = 0;
      target = 0; seenTarget = 0; state.ev = 0; state.sun = 0;
    },
  };
}
