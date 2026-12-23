import { test } from 'node:test';
import assert from 'node:assert/strict';
import { AudioSys } from '../src/audio.js';
import { BreathVoice, breathSample, readExertion } from '../src/audio_breath.js';
import { BREATH } from '../src/config_audio.js';
import { matchRules } from '../src/rules.js';

function param(v = 0) {
  return {
    value: v, last: undefined,
    setValueAtTime(x) { this.value = x; },
    linearRampToValueAtTime(x) { this.value = x; },
    exponentialRampToValueAtTime(x) { this.value = x; },
    setTargetAtTime(x) { this.value = x; this.last = x; },
    cancelScheduledValues() {},
  };
}

function countingCtx() {
  let gains = 0, filters = 0, sources = 0;
  const node = (extra = {}) => ({ connect() {}, disconnect() {}, ...extra });
  return {
    sampleRate: 24000, state: 'running', currentTime: 0,
    get gains() { return gains; },
    get filters() { return filters; },
    get sources() { return sources; },
    listener: { positionX: param(), positionY: param(), positionZ: param(), forwardX: param(), forwardY: param(), forwardZ: param(-1), upX: param(), upY: param(1), upZ: param() },
    destination: node(),
    createGain: () => { gains++; return node({ gain: param(1) }); },
    createBiquadFilter: () => { filters++; return node({ frequency: param(1000), Q: param(1), gain: param(0), type: '' }); },
    createDynamicsCompressor: () => node({ threshold: param(), knee: param(), ratio: param(), attack: param(), release: param() }),
    createConvolver: () => node({ buffer: null }),
    createBufferSource: () => { sources++; return node({ buffer: null, loop: false, playbackRate: param(1), start() {}, stop() {} }); },
    createOscillator: () => node({ frequency: param(440), type: 'sine', start() {}, stop() {} }),
    createBuffer: (ch, n, sr) => {
      const d = Array.from({ length: ch }, () => new Float32Array(n));
      return { numberOfChannels: ch, length: n, sampleRate: sr, duration: n / sr, getChannelData: (c) => d[c] };
    },
    decodeAudioData: (ab, ok, err) => { if (typeof err === 'function') err(new Error('no')); },
  };
}

test('readExertion reads direct or presentation exertion and safely treats missing/invalid as 0', () => {
  assert.equal(readExertion(null), 0);
  assert.equal(readExertion({}), 0);
  assert.equal(readExertion({ exertion: NaN }), 0);
  assert.equal(readExertion({ exertion: -0.5 }), 0);
  assert.equal(readExertion({ exertion: 1.8 }), 1);
  assert.equal(readExertion({ exertion: 0.65 }), 0.65);
  assert.equal(readExertion({ presentation: { exertion: 0.42 } }), 0.42);
});

test('breathSample: 0.2..0.48 Hz rate, 40/60 inhale/exhale, quieter higher inhale, hold silence, recovery boost', () => {
  const restIn = breathSample(0.2, 0, false, 0, {});
  const restEx = breathSample(0.7, 0, false, 0, {});
  const hardIn = breathSample(0.2, 1, false, 0, {});
  const hardEx = breathSample(0.7, 1, false, 0, {});
  assert.equal(restIn.phase, 'inhale');
  assert.equal(restEx.phase, 'exhale');
  assert.ok(Math.abs(restIn.rate - 0.2) < 1e-9);
  assert.ok(Math.abs(hardEx.rate - 0.48) < 1e-9);
  assert.ok(restIn.gain < restEx.gain, 'inhale is quieter than exhale');
  assert.ok(restIn.hz > restEx.hz, 'exhale is lower-frequency than inhale');
  const dbDelta = 20 * Math.log10(hardEx.gain / restEx.gain);
  assert.ok(Math.abs(dbDelta - (BREATH.maxDb - BREATH.restDb)) < 0.1, `db delta ${dbDelta}`);
  assert.ok(hardIn.gain > restIn.gain);

  // Boundary at 0.40 switches from inhale to exhale
  assert.equal(breathSample(0.399, 0.5, false, 0, {}).phase, 'inhale');
  assert.equal(breathSample(0.4, 0.5, false, 0, {}).phase, 'exhale');

  // Holding breath silences output; post-hold recovery boosts exhale
  const held = breathSample(0.2, 0.9, true, 0, {});
  assert.equal(held.gain, 0);
  const rec = breathSample(0.7, 0.2, false, 0.8, {});
  const noRec = breathSample(0.7, 0.2, false, 0, {});
  assert.ok(rec.gain > noRec.gain);
});

test('BreathVoice: zero nodes in Standard, single reusable chain in Realistic, silent on hold/death, no steady-state allocs', async () => {
  const ctx = countingCtx();
  const A = new AudioSys();
  A.init(ctx);
  await A.ready;
  const stdGame = {
    state: 'live', camera: null, weather: null, fx: null,
    player: { alive: true, hp: 100, exertion: 0.9, stamina: { holding: false, exhale: 0 } },
  };
  const g0 = ctx.gains, f0 = ctx.filters, s0 = ctx.sources;
  for (let i = 0; i < 60; i++) { ctx.currentTime += 0.016; A.update(0.016, stdGame); }
  assert.equal(ctx.gains, g0, 'Standard creates no breathing gain');
  assert.equal(ctx.filters, f0, 'Standard creates no breathing filter');
  assert.equal(ctx.sources, s0, 'Standard creates no breathing source');

  // Switch to Realistic with missing exertion first (must treat as 0 safely)
  const realGame = {
    state: 'live', camera: null, weather: null, fx: null,
    matchRules: matchRules('realistic'),
    player: { alive: true, hp: 100, stamina: { holding: false, exhale: 0 } },
  };
  ctx.currentTime += 0.016;
  A.update(0.016, realGame);
  assert.equal(ctx.gains, g0 + 1);
  assert.equal(ctx.filters, f0 + 1);
  assert.equal(ctx.sources, s0 + 1);
  assert.equal(A.voices.count, 0, 'does not consume VoicePool slots');

  // Exercise sprint exertion, hold breath, release -> exhale, death, respawn over 300 frames with 0 new nodes
  const g1 = ctx.gains, f1 = ctx.filters, s1 = ctx.sources;
  realGame.player.exertion = 0.85;
  for (let i = 0; i < 120; i++) { ctx.currentTime += 0.016; A.update(0.016, realGame); }
  assert.ok(A.breath.nodes.gain.gain.last > 0);

  realGame.player.stamina.holding = true;
  ctx.currentTime += 0.016; A.update(0.016, realGame);
  assert.equal(A.breath.nodes.gain.gain.last, 0, 'holding breath silences breathing');

  realGame.player.stamina.holding = false;
  realGame.player.stamina.exhale = 0.9;
  ctx.currentTime += 0.25; A.update(0.016, realGame);
  assert.ok(A.breath.phase >= BREATH.inhaleFrac, 'releasing hold jumps to exhale');
  assert.ok(A.breath.nodes.gain.gain.last > 0);

  realGame.player.alive = false;
  ctx.currentTime += 0.016; A.update(0.016, realGame);
  assert.equal(A.breath.nodes.gain.gain.last, 0, 'death silences breathing immediately');

  realGame.player.alive = true;
  realGame.player.exertion = 0.2;
  for (let i = 0; i < 180; i++) { ctx.currentTime += 0.016; A.update(0.016, realGame); }
  assert.equal(ctx.gains, g1);
  assert.equal(ctx.filters, f1);
  assert.equal(ctx.sources, s1);
});
