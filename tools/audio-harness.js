// Browser side of tools/audio-check.mjs (bundled by it with esbuild): renders game sounds through the real
// AudioSys graph into an OfflineAudioContext. window.renderScene(scene) -> { sr, l: base64 f32, r, stats }.
// scene: { dur, listener: {x,y,z,fx,fz}, indoor 0..1, srcIndoor 0..1, occluded: 0 | 0.5 | 1, hrtf, wet,
//          map, events: [{ t, call: 'method', args: [...] }] }  (methods of AudioSys)
import { AudioSys } from '../src/audio.js';
import { MAP_AUDIO } from '../src/config_audio.js';
import { setOutdoor } from '../src/audio_mix.js';
import { step } from '../src/audio_events.js';
import { materialOf } from '../src/impact_material.js';

const SR = 48000;
const b64 = (f32) => { const u = new Uint8Array(f32.buffer); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };

window.renderScene = async (sc) => {
  const ctx = new OfflineAudioContext(2, Math.round(SR * sc.dur), SR);
  const A = new AudioSys();
  A.vol = sc.vol ?? 0.7;
  A.init(ctx);
  await A.ready;
  const W = A.world, L = sc.listener || {};
  W.x = L.x ?? 0; W.y = L.y ?? 1.6; W.z = L.z ?? 0; W.fx = L.fx ?? 0; W.fz = L.fz ?? -1;
  W.dx = W.fx; W.dy = 0; W.dz = W.fz; W.ux = 0; W.uy = 1; W.uz = 0;
  W.indoor = sc.indoor || 0;
  W.sourceIndoor = () => sc.srcIndoor || 0;
  const occ = sc.occluded || 0;
  W.physics = { los: (ax, ay) => (occ === 0 ? true : occ === 0.5 ? ay > W.y + 0.5 : false), raycast: () => false };
  W.map = MAP_AUDIO[sc.map || 'pier'];
  setOutdoor(A, W.map.outdoor);
  A.voices.hrtf = !!sc.hrtf;
  A.voices.cap = sc.cap || 32;
  A.wet = sc.wet || 0;
  A._listener();
  let seed = 12345;
  A.rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const t0 = performance.now();
  let maxVoices = 0, maxNodes = 0;
  const census = () => { maxVoices = Math.max(maxVoices, A.voices.count); let n = 0; for (const v of A.voices.live) n += v.nodes.length + v.srcs.length; maxNodes = Math.max(maxNodes, n); };
  // ownStep [action, tag] / step [x, y, z, action, tag, rel]: footsteps on a chosen surface
  const fire = (e) => {
    const a = e.args || [];
    if (e.call === 'ownStep') step(A, null, a[0], materialOf(a[1]), a[1], 'own');
    else if (e.call === 'step') step(A, { x: a[0], y: a[1], z: a[2] }, a[3], materialOf(a[4]), a[4], a[5] || 'foe');
    else A[e.call](...a);
    census();
  };
  const groups = new Map();                       // events by render quantum (suspend needs distinct times)
  for (const e of sc.events || []) {
    const q = Math.max(0, Math.round(e.t * SR / 128));
    if (!groups.has(q)) groups.set(q, []);
    groups.get(q).push(e);
  }
  const callMs = [];
  const run = (list) => { for (const e of list) { const c0 = performance.now(); fire(e); callMs.push(performance.now() - c0); } };
  for (const [q, list] of groups) {
    if (q === 0) run(list);
    else ctx.suspend(q * 128 / SR).then(() => { run(list); ctx.resume(); });
  }
  const buf = await ctx.startRendering();
  const renderMs = performance.now() - t0;
  return {
    sr: SR, l: b64(buf.getChannelData(0)), r: b64(buf.getChannelData(1)),
    stats: { renderMs, genMs: A.bank.genMs, started: A.voices.started, dropped: A.voices.dropped, stolen: A.voices.stolen, maxVoices, maxNodes, callMs: callMs.length ? callMs.reduce((a, b) => a + b, 0) / callMs.length : 0, samples: Object.keys(A.bank.samples).length },
  };
};
window.harnessReady = true;
