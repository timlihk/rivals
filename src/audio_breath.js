// First-person breathing / exertion voice (src/audio.js, realistic preset only).
// Reuses a single looping filtered-noise chain on sys.sfx (no per-frame allocation, no VoicePool slot).
// Reads optional numeric `exertion` (0..1) from player.exertion or player.presentation.exertion (missing -> 0),
// plus existing stamina.holding and stamina.exhale recovery.
import { BREATH } from './config_audio.js';

const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);

export function readExertion(player) {
  if (!player) return 0;
  const raw = Number.isFinite(player.exertion)
    ? player.exertion
    : (player.presentation && Number.isFinite(player.presentation.exertion) ? player.presentation.exertion : 0);
  return Number.isFinite(raw) ? clamp01(raw) : 0;
}

// Evaluate instantaneous breath phase, gain, and filter target at normalized cycle `phase` (0..1).
export function breathSample(phase, exertion, holding, exhaleRecovery, out = {}) {
  const B = BREATH;
  const ex = Number.isFinite(exertion) ? clamp01(exertion) : 0;
  const rate = B.restHz + (B.maxHz - B.restHz) * ex;
  if (holding) {
    out.phase = 'hold';
    out.rate = rate;
    out.gain = 0;
    out.hz = B.exhaleHz[0];
    out.q = B.exhaleQ;
    return out;
  }
  const r = phase % 1;
  const p = r < 0 ? r + 1 : r;
  const inhale = p < B.inhaleFrac;
  const u = inhale ? p / B.inhaleFrac : (p - B.inhaleFrac) / (1 - B.inhaleFrac);
  const s = Math.sin(Math.PI * u);
  const env = s * Math.sqrt(Math.max(0, s));
  const db = B.restDb + (B.maxDb - B.restDb) * ex + B.filterCompDb;
  const baseGain = Math.pow(10, db / 20);
  if (inhale) {
    out.phase = 'inhale';
    out.gain = baseGain * B.inhaleMul * env;
    out.hz = B.inhaleHz[0] + (B.inhaleHz[1] - B.inhaleHz[0]) * ex;
    out.q = B.inhaleQ;
  } else {
    const rec = Number.isFinite(exhaleRecovery) && exhaleRecovery > 0 ? Math.min(1, exhaleRecovery) : 0;
    const boost = rec > 0 ? Math.pow(10, (B.exhaleBoostDb * rec) / 20) : 1;
    out.phase = 'exhale';
    out.gain = baseGain * boost * env;
    out.hz = B.exhaleHz[0] + (B.exhaleHz[1] - B.exhaleHz[0]) * ex;
    out.q = B.exhaleQ;
  }
  out.rate = rate;
  return out;
}

export class BreathVoice {
  constructor(sys) {
    this.sys = sys;
    this.nodes = null;
    this.phase = 0;
    this.wasHolding = false;
    this._lastGain = -1;
    this._lastHz = -1;
    this._lastQ = -1;
    this._s = {};
  }

  _build() {
    const sys = this.sys, ctx = sys.ctx;
    if (!ctx || !sys.noiseBuf || !sys.sfx || this.nodes) return;
    const src = ctx.createBufferSource();
    src.buffer = sys.noiseBuf;
    src.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = BREATH.inhaleHz[0];
    filter.Q.value = BREATH.inhaleQ;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    src.connect(filter);
    filter.connect(gain);
    gain.connect(sys.sfx);
    src.start();
    this.nodes = { src, filter, gain };
    this._lastGain = 0;
    this._lastHz = BREATH.inhaleHz[0];
    this._lastQ = BREATH.inhaleQ;
  }

  update(dt, game) {
    const sys = this.sys;
    if (!sys.live() || !sys.noiseBuf || !sys.sfx) return;
    const p = game && game.player;
    const active = !!(sys.realistic && game && game.state === 'live' && p && p.alive);
    const now = sys.ctx.currentTime;
    if (!active) {
      if (this.nodes && this._lastGain !== 0) {
        this.nodes.gain.gain.setTargetAtTime(0, now, BREATH.holdFade);
        this._lastGain = 0;
      }
      this.wasHolding = false;
      this.phase = 0;
      return;
    }
    if (!this.nodes) this._build();
    const ex = readExertion(p);
    const st = p.stamina;
    const holding = !!(st && st.holding);
    const exhaleRec = st && Number.isFinite(st.exhale) ? st.exhale : 0;
    if (this.wasHolding && !holding) this.phase = BREATH.inhaleFrac;
    this.wasHolding = holding;
    if (!holding && dt > 0 && Number.isFinite(dt)) {
      const exRate = BREATH.restHz + (BREATH.maxHz - BREATH.restHz) * ex;
      this.phase = (this.phase + dt * exRate) % 1;
    }
    const s = breathSample(this.phase, ex, holding, exhaleRec, this._s);
    const n = this.nodes;
    if (holding) {
      if (this._lastGain !== 0) {
        n.gain.gain.setTargetAtTime(0, now, BREATH.holdFade);
        this._lastGain = 0;
      }
      return;
    }
    if (Math.abs(s.hz - this._lastHz) >= BREATH.minFreqStep) {
      n.filter.frequency.setTargetAtTime(s.hz, now, BREATH.stepTau);
      this._lastHz = s.hz;
    }
    if (Math.abs(s.q - this._lastQ) >= 0.05) {
      n.filter.Q.value = s.q;
      this._lastQ = s.q;
    }
    if (Math.abs(s.gain - this._lastGain) >= BREATH.minGainStep) {
      n.gain.gain.setTargetAtTime(s.gain, now, BREATH.stepTau);
      this._lastGain = s.gain;
    }
  }
}
