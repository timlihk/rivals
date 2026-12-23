// Procedural movement sounds that do not fit in src/audio.js: the slide scrape, in the same style
// (filtered noise + short tones through the shared AudioSys graph). Surface = collider `surface` under the
// feet ('metal' | 'wood' | 'rubber' | 'sand' | 'concrete' | 'stone' | '').
const SURF = {
  metal: { f0: 2900, f1: 1500, q: 2.4, gain: 0.15, ring: 1650 },
  wood: { f0: 950, f1: 520, q: 1.2, gain: 0.2, ring: 0 },
  rubber: { f0: 600, f1: 380, q: 0.9, gain: 0.14, ring: 0 },
  sand: { f0: 1900, f1: 800, q: 0.6, gain: 0.24, ring: 0 },
  waterFilm: { f0: 2800, f1: 1200, q: 0.65, gain: 0.26, ring: 0, water: true, splashHz: 2600, splashGain: 0.34, sloshHz: 650, sloshGain: 0.14 },
  water: { f0: 2300, f1: 900, q: 0.6, gain: 0.36, ring: 0, water: true, splashHz: 2000, splashGain: 0.48, sloshHz: 480, sloshGain: 0.26 },
  waterDeep: { f0: 1500, f1: 580, q: 0.55, gain: 0.42, ring: 0, water: true, splashHz: 1350, splashGain: 0.55, sloshHz: 320, sloshGain: 0.38 },
  hard: { f0: 1500, f1: 700, q: 0.75, gain: 0.22, ring: 0 }, // concrete, stone, unknown
};

const surf = (s) => SURF[s] || SURF.hard;
const drop = (n) => { if (n) { try { n.disconnect(); } catch (e) { /* already */ } } };

// A scrape that fades over dur s (the expected slide time). Returns a handle whose stop() cuts it short,
// or null with no running audio. dist (m) and pan (-1..1) place a sound made by the opponent.
export function slideScrape(audio, surface, dur, dist = 0, pan = 0) {
  const ctx = audio.ctx;
  if (!ctx || ctx.state !== 'running' || !audio.noiseBuf) return null;
  const S = surf(surface), att = 1 / (1 + dist * 0.09), t = ctx.currentTime;
  const src = ctx.createBufferSource();
  src.buffer = audio.noiseBuf; src.loop = true;
  const f = ctx.createBiquadFilter();
  f.type = 'bandpass'; f.Q.value = S.q;
  f.frequency.setValueAtTime(S.f0, t);
  f.frequency.exponentialRampToValueAtTime(S.f1, t + dur);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(S.gain * att, t + 0.04);
  g.gain.setTargetAtTime(S.gain * att * 0.55, t + 0.06, dur * 0.4);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur + 0.12);
  src.connect(f); f.connect(g);
  const extra = audio._out(g, pan, 0.06);
  src.start(t, Math.random() * 1.5);
  src.stop(t + dur + 0.2);
  src.onended = () => { drop(src); drop(f); drop(g); if (extra) { drop(extra.panner); drop(extra.send); } };
  // the drop onto the ground: wet splash + slosh on water, low thud + ring on dry ground
  if (S.water) {
    audio.noise({ type: 'bandpass', f0: S.splashHz, f1: S.splashHz * 0.55, q: 0.7, dur: 0.22, gain: S.splashGain * att, pan });
    audio.noise({ type: 'highpass', f0: 2400, dur: 0.16, gain: S.splashGain * 0.45 * att, pan });
    audio.noise({ type: 'lowpass', f0: S.sloshHz, dur: 0.28, gain: S.sloshGain * att, pan });
  } else {
    audio.noise({ type: 'lowpass', f0: 320, dur: 0.14, gain: 0.32 * att, pan });
    if (S.ring) audio.tone({ f0: S.ring, f1: S.ring * 0.8, dur: Math.min(0.5, dur), gain: 0.025 * att, type: 'triangle', pan });
  }
  return {
    stop() {
      try {
        const n = ctx.currentTime;
        g.gain.cancelScheduledValues(n);
        g.gain.setValueAtTime(Math.max(0.0002, g.gain.value), n);
        g.gain.exponentialRampToValueAtTime(0.0001, n + 0.09);
        src.stop(n + 0.12);
      } catch (e) { /* already stopped */ }
    },
  };
}
