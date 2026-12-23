// The fixed part of the audio graph (built once per AudioContext):
//   voices -> sfx bus ------------------\
//   voices -> sends -> indoor reverb -----> duck low-pass -> duck gain -> mix -> compressor -> limiter --\
//   voices -> sends -> outdoor reverb ---/                                ^                            |
//   blasts (around the duck they cause) ------------------------------/
//   ui, ambience (-> gunfire dip), weather ------------------------------/                             > volume -> output limiter -> out
//   someone else's feet -> step bus -> gentle limiter -------------------------------------------------/
// Two shared convolvers carry every reverb (no per-sound convolver). The duck stage muffles and lowers the
// world for a moment after a nearby blast (the ears shutting down), with an optional faint ringing tone. After
// it, the mix-state stage (low health, near miss) acts on the same world path, never on enemy feet or UI.
// Footsteps are gameplay information, so they take a sidechain-free path: the gunfire compressor cannot
// duck them, their own gentle limiter holds a stampede, and the output limiter catches the sum of both
// paths. The volume gain (`sys.master`) is the last stage so that both paths follow setVolume().
import { MIX, IR } from './config_audio.js';
import { impulse } from './audio_ir.js';

export function buildMix(sys, { deferReverb = false } = {}) {
  const ctx = sys.ctx;
  const gain = (v) => { const g = ctx.createGain(); g.gain.value = v; return g; };
  const comp = (P) => {
    const c = ctx.createDynamicsCompressor();
    c.threshold.value = P.threshold; c.knee.value = P.knee; c.ratio.value = P.ratio; c.attack.value = P.attack; c.release.value = P.release;
    return c;
  };
  sys.comp = comp(MIX.comp);
  sys.limiter = comp(MIX.limit);
  sys.mixIn = gain(1); // everything the gunfire compressor sees
  sys.mixIn.connect(sys.comp); sys.comp.connect(sys.limiter);
  sys.master = gain(sys.vol);
  sys.outLimit = comp(MIX.outLimit);
  sys.mixOut = gain(MIX.out); sys.limiter.connect(sys.mixOut); sys.mixOut.connect(sys.master); sys.master.connect(sys.outLimit); sys.outLimit.connect(ctx.destination);
  sys.steps = gain(MIX.steps);
  sys.stepLimit = comp(MIX.stepLimit);
  sys.steps.connect(sys.stepLimit); sys.stepLimit.connect(sys.master); // around the compressor, before the volume
  sys.duckF = ctx.createBiquadFilter();
  sys.duckF.type = 'lowpass'; sys.duckF.frequency.value = 22000; sys.duckF.Q.value = 0.5;
  sys.duckG = gain(1);
  const hp = ctx.createBiquadFilter(); // DC / sub-sonic build-up of rapid fire never reaches the speakers
  hp.type = 'highpass'; hp.frequency.value = MIX.highpass; hp.Q.value = 0.7;
  // mix states (src/audio_mix_states.js): low-health low-pass and dip, near-miss dip; enemy feet and UI skip them
  sys.stateF = ctx.createBiquadFilter();
  sys.stateF.type = 'lowpass'; sys.stateF.frequency.value = 22000; sys.stateF.Q.value = 0.5;
  sys.stateG = gain(1); sys.missG = gain(1);
  sys.duckF.connect(hp); hp.connect(sys.duckG); sys.duckG.connect(sys.stateF); sys.stateF.connect(sys.stateG);
  sys.stateG.connect(sys.missG); sys.missG.connect(sys.mixIn);
  sys.sfx = gain(MIX.sfx); sys.sfx.connect(sys.duckF);
  // blasts skip the duck they cause (the ears shut after the bang, not before it), then join the same mix
  sys.blast = gain(MIX.blast);
  const bh = ctx.createBiquadFilter(); bh.type = 'highpass'; bh.frequency.value = MIX.highpass; bh.Q.value = 0.7;
  sys.blast.connect(bh); bh.connect(sys.stateF);
  sys.uiBus = gain(MIX.ui); sys.uiBus.connect(sys.mixIn);
  sys.amb = gain(MIX.amb); sys.ambDuck = gain(1);
  let head = sys.amb;
  for (const C of MIX.ambCarve) {
    const f = ctx.createBiquadFilter();
    f.type = 'peaking'; f.frequency.value = C.hz; f.Q.value = C.q; if (f.gain) f.gain.value = C.db;
    head.connect(f); head = f;
  }
  head.connect(sys.ambDuck); sys.ambDuck.connect(sys.duckF);
  sys.weatherBus = gain(MIX.weather); sys.weatherBus.connect(sys.mixIn);
  sys.revIn = ctx.createConvolver();
  if (!deferReverb) sys.revIn.buffer = irBuffer(ctx, IR.indoor);
  const ri = gain(MIX.reverb.indoor); sys.revIn.connect(ri); ri.connect(cut(ctx, MIX.reverb.hp, sys.duckF));
  sys.revOut = ctx.createConvolver();
  sys.revOutKind = '';
  if (!deferReverb) setOutdoor(sys, 'open');
  const ro = gain(MIX.reverb.outdoor); sys.revOut.connect(ro); ro.connect(cut(ctx, MIX.reverb.hp, sys.duckF));
  sys.reverb = sys.revOut; // legacy name (sounds made with rev: x)
}

export function ensureReverb(sys) {
  if (!sys || !sys.ctx) return;
  if (sys.revIn && !sys.revIn.buffer) sys.revIn.buffer = irBuffer(sys.ctx, IR.indoor);
  if (sys.revOut && !sys.revOutKind) setOutdoor(sys, 'open');
}

// a high-pass in front of `to` (keeps the reverbs from booming); returns its input
function cut(ctx, hz, to) {
  const f = ctx.createBiquadFilter();
  f.type = 'highpass'; f.frequency.value = hz; f.Q.value = 0.6;
  f.connect(to);
  return f;
}

function irBuffer(ctx, P) {
  const ch = impulse(ctx.sampleRate, P);
  // Echoes are mixed hot (impulse() adds gain * 6). A peak above 1 makes MIX.reverb lie and
  // can spike the master. Scale down to 1; a quieter tail is left as it is.
  let peak = 0;
  for (let c = 0; c < 2; c++) {
    const x = ch[c];
    for (let i = 0; i < x.length; i++) {
      const a = x[i] < 0 ? -x[i] : x[i];
      if (a > peak) peak = a;
    }
  }
  const s = peak > 1 ? 1 / peak : 1;
  const b = ctx.createBuffer(2, ch[0].length, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const src = ch[c], dst = b.getChannelData(c);
    if (s === 1) dst.set(src);
    else for (let i = 0; i < src.length; i++) dst[i] = src[i] * s;
  }
  return b;
}

// Static DynamicsCompressor curve in dB (the spec knee). The live node is what plays;
// tests use this to check a bus sum without rendering.
export function dynamicsDb(xDb, threshold, knee, ratio) {
  if (!(knee > 0)) return xDb <= threshold ? xDb : threshold + (xDb - threshold) / ratio;
  const half = knee * 0.5;
  if (xDb < threshold - half) return xDb;
  if (xDb > threshold + half) return threshold + (xDb - threshold) / ratio;
  const n = xDb - threshold + half;
  return xDb + ((1 / ratio - 1) * n * n) / (2 * knee);
}

// switch the outdoor reverb's character (per map: open field, yard, street)
export function setOutdoor(sys, kind) {
  if (!sys.revOut || sys.revOutKind === kind || !IR[kind]) return false;
  const t0 = performance.now();
  sys.revOut.buffer = irBuffer(sys.ctx, IR[kind]);
  sys.revOutKind = kind;
  sys.irMs = performance.now() - t0;
  return true;
}

// a blast at distance d: muffle the world, then let it come back; very close also rings
export function duck(sys, d) {
  const D = MIX.duck, ctx = sys.ctx;
  if (!ctx || d > D.radius) return;
  const k = 1 - d / D.radius, t = ctx.currentTime;
  const f = sys.duckF.frequency, g = sys.duckG.gain;
  const cut = D.cutoff + (22000 - D.cutoff) * (1 - k * k);
  f.cancelScheduledValues(t); f.setValueAtTime(Math.min(f.value, cut), t);
  f.setValueAtTime(Math.min(f.value, cut), t + D.hold * k);
  f.exponentialRampToValueAtTime(22000, t + D.hold * k + D.release * k);
  g.cancelScheduledValues(t); g.setValueAtTime(Math.min(g.value, 1 - (1 - D.gain) * k), t);
  g.setValueAtTime(Math.min(g.value, 1 - (1 - D.gain) * k), t + D.hold * k);
  g.linearRampToValueAtTime(1, t + D.hold * k + D.release * k);
  if (d < D.ringRadius) {
    const o = ctx.createOscillator(), rg = ctx.createGain();
    o.frequency.value = D.ringHz;
    rg.gain.setValueAtTime(0.0001, t);
    rg.gain.linearRampToValueAtTime(D.ring * (1 - d / D.ringRadius), t + 0.05);
    rg.gain.exponentialRampToValueAtTime(0.0001, t + 2.2);
    o.connect(rg); rg.connect(sys.uiBus);
    o.start(t); o.stop(t + 2.3);
    o.onended = () => { o.disconnect(); rg.disconnect(); };
  }
}
