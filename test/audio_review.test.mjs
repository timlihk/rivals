// Review locks for the audio graph: node lifetime over a simulated 30-minute match, voice
// stealing, iPad/Safari resume and unlock, decodeAudioData, pan/listener, category mute, mix headroom.
import { describe, test } from 'node:test';
import assert from 'node:assert/strict';
import { AudioSys } from '../src/audio.js';
import { VoicePool } from '../src/audio_voice.js';
import { SoundBank } from '../src/audio_bank.js';
import { slideScrape } from '../src/audio_move.js';
import { dynamicsDb } from '../src/audio_mix.js';
import { WeatherAudio } from '../src/weather_audio.js';
import { decodeAudioData } from '../src/asset_pack.js';
import { impulse } from '../src/audio_ir.js';
import { priority, distGain, fadeBetween } from '../src/audio_space.js';
import { MIX, VOICES, PRIORITY, SPACE, STEPS, GUNS_AUDIO, IR, TIER } from '../src/config_audio.js';

function param(v = 0) {
  return {
    value: v, last: undefined,
    setValueAtTime() {}, linearRampToValueAtTime() {}, exponentialRampToValueAtTime() {},
    setTargetAtTime(x) { this.last = x; }, cancelScheduledValues() {},
  };
}

// Counts live AudioNodes. disconnect() is idempotent. tick(now) fires onended for sources
// whose stop time (or one-shot buffer end) has passed, which is what the production code uses
// to disconnect one-shots. Time is simulated; nothing waits on the wall clock.
// connect() records the destination on `__to` and itself on the destination's `__from`, so a test
// can check which bus a sound joins (the routing is otherwise invisible without rendering).
function countingCtx(sampleRate = 16000) {
  let live = 0, gains = 0, buffers = 0, sources = 0;
  const pending = [];
  const ctx = {
    sampleRate, state: 'running', currentTime: 0, destination: { connect() {}, disconnect() {} },
    listener: {
      positionX: param(), positionY: param(), positionZ: param(),
      forwardX: param(), forwardY: param(), forwardZ: param(-1),
      upX: param(), upY: param(1), upZ: param(),
    },
    get live() { return live; },
    get gains() { return gains; },
    get buffers() { return buffers; },
    get sources() { return sources; },
    tick(now) {
      ctx.currentTime = now;
      for (let i = pending.length - 1; i >= 0; i--) {
        const s = pending[i];
        if (s._ended || s._stopAt > now) continue;
        s._ended = true;
        pending.splice(i, 1);
        if (typeof s.onended === 'function') s.onended();
      }
    },
  };
  function track(extra) {
    live++;
    let dead = false;
    const n = {
      connect(t) {
        (n.__to || (n.__to = [])).push(t);
        if (t) (t.__from || (t.__from = [])).push(n);
      },
      ...extra,
    };
    n.disconnect = () => { if (!dead) { dead = true; live--; } };
    return n;
  }
  function source(extra) {
    sources++;
    const s = track({ onended: null, _stopAt: Infinity, _ended: false, _when: 0, loop: false, buffer: null, ...extra });
    s.start = (when) => {
      s._when = when == null ? ctx.currentTime : when;
      if (!s.loop && s.buffer && Number.isFinite(s.buffer.duration)) s._stopAt = Math.min(s._stopAt, s._when + s.buffer.duration);
    };
    s.stop = (t) => { s._stopAt = t == null ? ctx.currentTime : t; };
    pending.push(s);
    return s;
  }
  ctx.createGain = () => { gains++; return track({ gain: param(1) }); };
  ctx.createBiquadFilter = () => track({ frequency: param(1000), Q: param(1), type: '' });
  ctx.createStereoPanner = () => track({ pan: param(0) });
  ctx.createPanner = () => track({ positionX: param(), positionY: param(), positionZ: param() });
  ctx.createDynamicsCompressor = () => track({ threshold: param(), knee: param(), ratio: param(), attack: param(), release: param() });
  ctx.createConvolver = () => track({ buffer: null });
  ctx.createBufferSource = () => source({ playbackRate: param(1) });
  ctx.createOscillator = () => source({ frequency: param(440), type: 'sine' });
  ctx.createBuffer = (ch, n, sr) => {
    if (sr !== sampleRate) throw new Error('rate');
    buffers++;
    const d = Array.from({ length: ch }, () => new Float32Array(n));
    return {
      numberOfChannels: ch, length: n, sampleRate: sr, duration: n / sr,
      getChannelData: (c) => d[c],
      copyToChannel(src, c) { d[c].set(src); },
    };
  };
  ctx.decodeAudioData = (ab, ok, err) => { if (typeof err === 'function') err(new Error('no decoder')); };
  ctx.resume = () => Promise.resolve();
  ctx.suspend = () => Promise.resolve();
  return ctx;
}

const GAME = { camera: null, qualityLevel: 'medium', touchMode: true, weather: null, fx: null, time: 0 };

function patchGlobals(values) {
  const prev = {};
  for (const k of Object.keys(values)) {
    prev[k] = Object.getOwnPropertyDescriptor(globalThis, k);
    Object.defineProperty(globalThis, k, { configurable: true, writable: true, value: values[k] });
  }
  return () => {
    for (const k of Object.keys(values)) {
      if (prev[k]) Object.defineProperty(globalThis, k, prev[k]);
      else delete globalThis[k];
    }
  };
}

describe('audio review', { concurrency: false }, () => {
  test('voices: touch cap is 10, a burst stays within cap+over, a crack steals an own shot and a footstep does not', () => {
    assert.equal(VOICES.touch, 10);
    assert.equal(VOICES.over, 2);
    assert.equal(PRIORITY.own, 25);
    assert.ok(PRIORITY.crack > PRIORITY.own);
    assert.ok(priority(PRIORITY.shot, 1) < PRIORITY.own);
    assert.ok(priority(PRIORITY.stepFoe, 1) < PRIORITY.own);
    assert.ok(priority(PRIORITY.explosion, 1) > PRIORITY.own);
    assert.ok(priority(PRIORITY.explosion, 0.2) < PRIORITY.own);
    const ctx = countingCtx();
    const sys = { ctx, sfx: { connect() {} }, revIn: null, revOut: null, relPan: () => 0, _panAt: { x: 0, y: 0, z: 0 } };
    const V = new VoicePool(sys);
    V.setQuality('ultra', false);
    assert.equal(V.cap, VOICES.ultra);
    V.setQuality('ultra', true);
    assert.equal(V.cap, VOICES.touch);
    assert.ok(V.cap < VOICES.ultra);
    V.cap = 4;
    const open = (prio) => V.open({ prio, at: 0, dur: 5, pos: null, gain: 1, cutoff: 0, sendIn: 0, sendOut: 0 });
    for (let i = 0; i < 4; i++) open(1);
    for (let i = 0; i < 20; i++) open(50);
    assert.ok(V.count <= 4 + VOICES.over, 'live ' + V.count);
    assert.ok(V.stolen > 0);
    V.cap = 2;
    V.live.length = 0; V.stolen = 0; V.dropped = 0;
    open(PRIORITY.own); open(PRIORITY.own);
    assert.equal(open(priority(PRIORITY.stepFoe, 1)), null);
    assert.ok(open(PRIORITY.crack));
    assert.equal(V.stolen, 1);
  });

  test('listener keeps a real zero; stereo pan follows the listener and ignores a reused position object', () => {
    const A = new AudioSys();
    const L = {
      positionX: param(), positionY: param(), positionZ: param(),
      forwardX: param(), forwardY: param(), forwardZ: param(),
      upX: param(), upY: param(), upZ: param(),
    };
    A.ctx = { listener: L };
    A.world.x = 0; A.world.y = 1.6; A.world.z = 0;
    A.world.dx = 1; A.world.dy = 0; A.world.dz = 0;
    A.world.ux = 0; A.world.uy = 1; A.world.uz = 0;
    A._listener();
    assert.equal(L.forwardX.value, 1);
    assert.equal(L.forwardZ.value, 0);
    A.world.dx = 0; A.world.dy = 1; A.world.dz = 0;
    A._listener();
    assert.equal(L.forwardY.value, 1);
    assert.equal(L.forwardZ.value, 0);
    let orient = null;
    A.ctx = { listener: { setPosition() {}, setOrientation: (...a) => { orient = a; } } };
    A.world.dx = undefined; A.world.dy = undefined; A.world.dz = undefined;
    A.world.ux = undefined; A.world.uy = undefined; A.world.uz = undefined;
    A._listener();
    assert.deepEqual(orient.slice(0, 3), [0, 0, -1]);
    assert.deepEqual(orient.slice(3), [0, 1, 0]);

    const ctx = countingCtx();
    A.ctx = ctx;
    A.sfx = { connect() {} };
    A.revIn = null; A.revOut = null;
    A.world.fx = 0; A.world.fz = -1; A.world.x = 0; A.world.z = 0;
    A.voices.hrtf = false;
    const POS = { x: 5, y: 0, z: 0 };
    const ahead = A.voices.open({ prio: 1, at: 0, dur: 5, pos: { x: 0, y: 0, z: -5 }, gain: 1, cutoff: 0, sendIn: 0, sendOut: 0 });
    assert.ok(ahead.panNode);
    assert.ok(Math.abs(ahead.panNode.pan.value) < 1e-6);
    const v = A.voices.open({ prio: 1, at: 0, dur: 5, pos: POS, gain: 1, cutoff: 0, sendIn: 0, sendOut: 0 });
    assert.ok(v.panNode);
    const side = v.panNode.pan.value;
    assert.ok(side > 0.5);
    POS.x = -40;
    A.voices.orient();
    assert.equal(v.px, 5);
    assert.ok(Math.abs(v.panNode.pan.value - side) < 1e-6);
    A.world.fx = 1; A.world.fz = 0;
    A.voices.orient();
    assert.ok(Math.abs(v.panNode.pan.value) < 1e-6);
  });

  test('decodeAudioData uses the promise form, then a fresh buffer for the callback form', async () => {
    const buf = { numberOfChannels: 1, length: 2, sampleRate: 48000, duration: 2 / 48000, getChannelData: () => new Float32Array([0.2, 0]) };
    const bank = (decode) => new SoundBank({ sampleRate: 48000, createBuffer: () => ({}), decodeAudioData: decode });
    const calls = [];
    const promised = await bank((ab) => { calls.push(ab.byteLength); return Promise.resolve(buf); })._decodeOne(new Uint8Array([1, 2, 3, 4]).buffer);
    assert.equal(promised, buf);
    assert.deepEqual(calls, [4]);

    let n = 0;
    const fallen = await bank((ab, ok) => {
      n++;
      if (typeof ok !== 'function') return Promise.reject(new Error('detached'));
      ok(buf);
    })._decodeOne(new ArrayBuffer(8));
    assert.equal(fallen, buf);
    assert.equal(n, 2);

    const missing = await bank((ab, ok, err) => { if (typeof ok !== 'function') throw new TypeError('cb'); ok ? ok(buf) : err(new Error('x')); })._decodeOne(new ArrayBuffer(4));
    assert.equal(missing, buf);
    const none = await bank((ab, ok, err) => { err(new Error('no decoder')); })._decodeOne(new ArrayBuffer(4));
    assert.equal(none, null);
  });

  test('category volume and mute hit sfx / ui / amb and do not replace ui()', async () => {
    const ctx = countingCtx();
    const A = new AudioSys();
    A.init(ctx);
    await A.ready;
    assert.equal(typeof A.ui, 'function');
    assert.equal(A.setCategory('weather', 0.2), false);
    assert.equal(A.setCategory('sfx', 0.5), true);
    assert.ok(Math.abs(A.sfx.gain.last - MIX.sfx * 0.5) < 1e-9);
    assert.equal(A.muteCategory('sfx', true), true);
    assert.equal(A.sfx.gain.last, 0);
    assert.equal(A.muteCategory('ui', true), true);
    assert.equal(A.uiBus.gain.last, 0);
    assert.equal(typeof A.ui, 'function');
    A.muteCategory('ui', false);
    A.setCategory('ui', 2);
    assert.ok(Math.abs(A.uiBus.gain.last - MIX.ui) < 1e-9);
    A.setCategory('amb', 0);
    assert.equal(A.amb.gain.last, 0);
  });

  test('suspended context drops events; a running one plays, and a crack steals the own shot', async () => {
    const ctx = countingCtx();
    ctx.state = 'suspended';
    const A = new AudioSys();
    A.rnd = () => 0.5;
    A.init(ctx);
    await A.ready;
    assert.equal(A.offline, false);
    const n = A.voices.count;
    A.gunshot('ar', 0, 0, { x: 4, y: 1.5, z: -6 });
    A.ui(false);
    A.explosion(3, 0, { x: 2, y: 0, z: 2 });
    assert.equal(A.voices.count, n);
    ctx.state = 'running';
    A.gunshot('ar');
    const own = A.voices.live[A.voices.live.length - 1];
    assert.ok(own);
    assert.ok(Math.abs(own.prio - priority(PRIORITY.own, GUNS_AUDIO.ar.level)) < 1e-6);
    A.voices.cap = A.voices.count;
    const stolen = A.voices.stolen, dropped = A.voices.dropped;
    A.whiz(0, 1, 3, 1.6, 1, 900);
    assert.equal(A.voices.stolen, stolen + 1);
    A.footstepAt({ x: 6, y: 0, z: 1 }, 'sprint', 2);
    assert.ok(A.voices.dropped > dropped);
  });

  test('no AudioContext and an offline context', async () => {
    const bare = new AudioSys();
    assert.doesNotThrow(() => {
      bare.init();
      bare.gunshot('ar'); bare.explosion(1, 0); bare.ui(); bare.step(true); bare.hurt();
      bare.setVolume(0.2); bare.setCategory('sfx', 0.4); bare.muteCategory('amb', true);
      bare.update(0.016, GAME);
    });
    assert.equal(bare.ctx, null);
    assert.equal(bare.setCategory('nope', 1), false);

    const ctx = countingCtx();
    ctx.state = 'suspended';
    ctx.startRendering = () => Promise.resolve();
    const A = new AudioSys();
    A.init(ctx);
    await A.ready;
    assert.equal(A.offline, true);
    A.gunshot('ar');
    assert.ok(A.voices.count > 0);
  });

  test('one of each one-shot disconnects back to the standing graph', async () => {
    const ctx = countingCtx();
    const A = new AudioSys();
    A.rnd = () => 0.37;
    A.init(ctx);
    await A.ready;
    ctx.tick(0);
    const base = ctx.live;
    A.gunshot('ar');
    A.gunshot('ar', 0, 0, { x: 4, y: 1.5, z: -8 });
    A.footstepAt({ x: 3, y: 0, z: 2 }, 'sprint', 1);
    A.impact('concrete', 2, 0.1, 2, false);
    A.magOut(); A.magIn(); A.bolt();
    A.explosion(3, 0.2, { x: 5, y: 0, z: 4 });
    A.dryFire(); A.ui(false); A.hurt(); A.hit(true);
    const scrape = slideScrape(A, 'metal', 0.4, 2, 0.5);
    assert.ok(scrape);
    scrape.stop();
    assert.ok(ctx.live > base);
    ctx.tick(20);
    A.voices.sweep(20);
    assert.equal(ctx.live, base);
  });

  test('30-minute event stream does not grow the graph, and update allocates nothing', async () => {
    const ctx = countingCtx();
    const A = new AudioSys();
    A.rnd = () => 0.37;
    A.init(ctx);
    await A.ready;
    ctx.tick(0);
    const base = ctx.live;
    const marks = [];
    const steps = 3600; // 0.5 s of match time each = 30 min
    for (let i = 0; i < steps; i++) {
      const now = i * 0.5;
      ctx.tick(now);
      GAME.time = now;
      const k = i % 9;
      if (k === 0) A.gunshot('ar');
      else if (k === 1) A.gunshot('ar', 0, 0, { x: 3 + (i % 5), y: 1.5, z: -6 });
      else if (k === 2) A.footstepAt({ x: 2, y: 0, z: 4 }, i % 2 ? 'sprint' : 'walk', 1);
      else if (k === 3) A.impact(i % 2 ? 'metal' : 'concrete', 1, 0, 2, false);
      else if (k === 4) { A.magOut(); A.magIn(); A.bolt(); }
      else if (k === 5) A.explosion(3, 0.4, { x: 6, y: 0, z: 3 });
      else if (k === 6) { A.dryFire(); A.ui(i % 2 === 0); A.hit(false); }
      else if (k === 7) A.hurt();
      else {
        const h = slideScrape(A, i % 2 ? 'metal' : 'concrete', 0.35, 1.5, -0.4);
        if (h && i % 4 === 0) h.stop();
      }
      if (i % 40 === 0) {
        for (let p = 0; p < 8; p++) {
          A.gunshot('ar', 0, 0, { x: 2 + p, y: 1.5, z: -3 - p });
          A.footstepAt({ x: 4 + p, y: 0, z: 2 }, 'sprint', 1);
        }
      }
      A.update(0.5, GAME);
      if (i % 120 === 0) marks.push(ctx.live);
    }
    const end = steps * 0.5 + 15;
    ctx.tick(end);
    A.voices.sweep(end);
    assert.equal(ctx.live, base, 'nodes left after 30 min');
    assert.ok(marks.length >= 8);
    const steady = marks[2], last = marks[marks.length - 1];
    assert.ok(last <= steady + 80, `live nodes drifted ${steady} -> ${last}`);
    assert.equal(A.voices.cap, VOICES.touch);
    assert.equal(A.voices.hrtf, false);
    const g0 = ctx.gains, b0 = ctx.buffers, s0 = ctx.sources;
    for (let i = 0; i < 240; i++) A.update(0.016, GAME);
    assert.equal(ctx.gains, g0);
    assert.equal(ctx.buffers, b0);
    assert.equal(ctx.sources, s0);
    assert.equal(ctx.live, base);
  });

  test('iPad Safari: unlock, visibility, interrupted, audioSession', async () => {
    const listeners = {};
    const win = { addEventListener(type, fn) { listeners[type] = fn; } };
    const doc = { hidden: false, fn: null, addEventListener(ev, fn) { if (ev === 'visibilitychange') this.fn = fn; } };
    const session = { type: 'auto' };
    const restore = patchGlobals({ window: win, document: doc, navigator: { audioSession: session } });
    try {
      const ctx = countingCtx();
      ctx.state = 'running';
      let resumes = 0, suspends = 0;
      ctx.addEventListener = (ev, fn) => { listeners[ev] = fn; };
      ctx.resume = () => { resumes++; return Promise.resolve(); };
      ctx.suspend = () => { suspends++; ctx.state = 'suspended'; if (listeners.statechange) listeners.statechange(); return Promise.resolve(); };
      const A = new AudioSys();
      A.init(ctx);
      await A.ready;
      ctx.tick(0);
      const base = ctx.live;
      assert.equal(session.type, 'playback');

      doc.hidden = true;
      ctx.state = 'running';
      doc.fn();
      assert.equal(suspends, 1);
      assert.equal(resumes, 0);
      assert.equal(ctx.state, 'suspended');

      doc.hidden = false;
      doc.fn();
      assert.equal(resumes, 1);

      resumes = 0;
      ctx.state = 'interrupted';
      listeners.statechange();
      assert.equal(resumes, 1);
      doc.hidden = true;
      listeners.statechange();
      assert.equal(resumes, 1);

      doc.hidden = false;
      A._unlocked = false;
      ctx.state = 'suspended';
      listeners.statechange();
      assert.equal(resumes, 1);
      A._unlocked = true;
      listeners.statechange();
      assert.equal(resumes, 2);
      ctx.state = 'closed';
      listeners.statechange();
      assert.equal(resumes, 2);

      ctx.state = 'running';
      listeners.pointerdown();
      assert.equal(A._unlocked, true);
      assert.equal(ctx.live, base);
      ctx.state = 'suspended';
      listeners.pointerdown();
      assert.ok(ctx.live === base + 2);
      listeners.pointerdown();
      assert.equal(ctx.live, base + 2);
      ctx.tick(1);
      assert.equal(ctx.live, base);
      assert.equal(A._unlocking, false);

      session.type = 'ambient';
      const off = countingCtx();
      off.startRendering = () => Promise.resolve();
      const B = new AudioSys();
      B.init(off);
      assert.equal(B.offline, true);
      assert.equal(session.type, 'ambient');
    } finally {
      restore();
    }
  });

  // the eight-shot arithmetic the review used; both the gun bus and the step bus read from it
  function mixLevels() {
    const d = 2, reach = GUNS_AUDIO.ar.reach, master = 0.7;
    const near = fadeBetween(d, SPACE.far[0] * reach, SPACE.far[1] * reach);
    const mech = fadeBetween(d, SPACE.mech[0], SPACE.mech[1]);
    const thump = fadeBetween(d, SPACE.thump[0], SPACE.thump[1]);
    const layers = GUNS_AUDIO.ar.body * near + (1 - near) * 1.2 + mech * 0.7 + thump * 0.8;
    const shotIn = layers * distGain(d, reach) * MIX.sfx;
    const eight = shotIn * 8;
    const inDb = 20 * Math.log10(eight);
    const burstDb = dynamicsDb(inDb, MIX.comp.threshold, MIX.comp.knee, MIX.comp.ratio) + 20 * Math.log10(master);
    const ownIn = 20 * Math.log10((GUNS_AUDIO.ar.body + 1 + 1) * MIX.sfx);
    const ownDb = dynamicsDb(ownIn, MIX.comp.threshold, MIX.comp.knee, MIX.comp.ratio) + 20 * Math.log10(master);
    const stepIn = STEPS.action.sprint.gain * STEPS.foe * distGain(10, STEPS.reach) * MIX.steps * master;
    const trim = 20 * Math.log10(MIX.out); // guns pass it, steps do not
    return { eight, inDb, burstDb: burstDb + trim, ownDb: ownDb + trim, ownIn, stepIn, stepDb: 20 * Math.log10(stepIn), master };
  }

  test('mix: eight close shots stay under the limiter, and enemy footsteps keep their level in the burst', async () => {
    const L = mixLevels();
    assert.ok(L.eight > 1, 'the dry sum is hot before the compressor');
    assert.ok(L.burstDb < 0, 'burst out ' + L.burstDb);
    assert.ok(L.burstDb <= MIX.limit.threshold, 'limiter threshold is above the settled level ' + L.burstDb);
    const kneeLo = MIX.comp.threshold - MIX.comp.knee / 2;
    assert.equal(dynamicsDb(kneeLo, MIX.comp.threshold, MIX.comp.knee, MIX.comp.ratio), kneeLo);
    // one foe sprint at 10 m, on its own bus with its own gentle limiter: the 8-shot burst cannot duck it
    const stepDb = L.stepDb;
    const stepOut = dynamicsDb(stepDb, MIX.stepLimit.threshold, MIX.stepLimit.knee, MIX.stepLimit.ratio);
    assert.ok(stepOut > -30, 'foe sprint during the burst is ' + stepOut.toFixed(1) + ' dB');
    assert.ok(stepOut < L.burstDb, 'the burst must still lead the footsteps ' + stepOut.toFixed(1));
    // nominal gains only: the recorded layers put the rendered shot 5 dB (peak) and 11 dB (short-term loudness) over this
    // step, so the model may sit under it by no more than MIX.out takes off
    assert.ok(L.ownDb > stepOut + 0.5 + 20 * Math.log10(MIX.out), `own shot ${L.ownDb.toFixed(1)} above the footstep ${stepOut.toFixed(1)}`);
    assert.ok(L.ownDb <= MIX.limit.threshold, 'own shot ' + L.ownDb);
    // eight simultaneous footsteps: the gentle limiter holds them, and both paths sum under the output limiter
    const eightSteps = dynamicsDb(stepDb + 20 * Math.log10(8), MIX.stepLimit.threshold, MIX.stepLimit.knee, MIX.stepLimit.ratio);
    const sumDb = 20 * Math.log10(10 ** (eightSteps / 20) + 10 ** (L.burstDb / 20));
    assert.ok(sumDb < 0, 'both paths sum to ' + sumDb.toFixed(1) + ' dB');
    assert.ok(sumDb <= MIX.outLimit.threshold, 'the output limiter is not needed at ' + sumDb.toFixed(1) + ' dB');
    const ownWalk = STEPS.action.walk.gain * STEPS.own * MIX.sfx * L.master;
    const amb = (0.035 + 0.012) * MIX.amb * L.master;
    assert.ok(ownWalk > amb);
    assert.ok(stepDb > 20 * Math.log10(amb));
  });

  test('mix graph: footsteps bypass the gunfire compressor and pass through the output limiter', async () => {
    const ctx = countingCtx();
    const A = new AudioSys();
    A.init(ctx);
    await A.ready;
    ctx.tick(0);
    assert.ok(A.steps && A.stepLimit && A.outLimit && A.mixIn, 'the mix has a step bus and an output limiter');
    assert.ok(Math.abs(A.steps.gain.value - MIX.steps) < 1e-9);
    assert.ok(A.comp.__to.includes(A.limiter), 'compressor -> limiter');
    assert.ok(A.limiter.__to.includes(A.mixOut), 'limiter -> gunfire trim');
    assert.ok(A.mixOut.__to.includes(A.master), 'gunfire trim -> volume');
    assert.ok(!A.stepLimit.__to.includes(A.mixOut), 'the trim does not lower the footsteps');
    assert.ok(A.master.__to.includes(A.outLimit), 'volume -> output limiter');
    assert.ok(A.outLimit.__to.includes(ctx.destination));
    assert.ok(A.stepLimit.__to.includes(A.master), 'the step limiter joins after the compressor');
    assert.ok(!A.stepLimit.__to.includes(A.comp));
    assert.ok(!A.stepLimit.__to.includes(A.sfx));
    // a foe step arrives on the step bus; the player's own step still goes through the sfx bus
    const steps0 = (A.steps.__from || []).length, sfx0 = (A.sfx.__from || []).length;
    A.footstepAt({ x: 6, y: 0, z: 1 }, 'sprint', 2);
    assert.ok((A.steps.__from || []).length > steps0, 'foe footstep on the step bus');
    assert.equal((A.sfx.__from || []).length, sfx0, 'foe footstep not on the sfx bus');
    A.footstepAt({ x: 6, y: 0, z: 1 }, 'walk', 2);
    assert.ok((A.steps.__from || []).length > steps0 + 1, 'a mate / foe footstep on the step bus');
    const sfx1 = (A.sfx.__from || []).length;
    A.step(true);
    assert.ok((A.sfx.__from || []).length > sfx1, 'own footstep still on the sfx bus');
  });

  test('weather: rain and thunder use MIX.weather, and the thunder one-shot releases its nodes', async () => {
    const ctx = countingCtx();
    const A = new AudioSys();
    A.init(ctx);
    await A.ready;
    ctx.tick(0);
    assert.ok(A.weatherBus, 'the mix has a weather bus');
    assert.ok(Math.abs(A.weatherBus.gain.value - MIX.weather) < 1e-9);
    assert.equal(A.setCategory('weather', 0.2), false, 'audio.js still owns no weather category');
    const W = new WeatherAudio(A);
    W.update(0.8, 0.5, 0, 0.5);
    assert.ok(W.nodes);
    assert.ok(W.nodes.rainG.__to.includes(A.weatherBus), 'rain joins the weather bus');
    assert.ok(W.nodes.windG.__to.includes(A.weatherBus), 'wind joins the weather bus');
    assert.ok(!W.nodes.rainG.__to.includes(A.master));
    assert.ok(W.nodes.rainG.gain.last > 0);
    W.update(0, 0, 0, 0);
    assert.equal(W.nodes.rainG.gain.last, 0);
    const n0 = ctx.live;
    const before = (A.weatherBus.__from || []).length;
    W.thunder(0.3, 1);
    assert.ok(ctx.live > n0, 'thunder built its chain');
    assert.ok((A.weatherBus.__from || []).length > before, 'thunder joins the weather bus');
    ctx.tick(20);
    assert.equal(ctx.live, n0, 'thunder nodes left connected');
  });

  test('special-weapon loops hold a pooled voice on the sfx bus and free on stop', async () => {
    const ctx = countingCtx();
    const A = new AudioSys();
    A.init(ctx);
    await A.ready;
    ctx.tick(0);
    const base = ctx.live, voices0 = A.voices.count;
    assert.equal(A.loop('spinDrone').kind, 'spin');
    assert.equal(A.loop('flameFoe3').kind, 'flame');
    assert.equal(A.loop('arcFoe3').kind, 'arc');
    const flame = A.loop('flame');
    flame.set(1, 0.4, 1);
    assert.ok(flame.nodes && flame.voice);
    assert.equal(A.voices.count, voices0 + 1, 'a loop holds a voice');
    assert.ok(A.voices.live.includes(flame.voice));
    assert.ok(flame.voice.out.__to.includes(A.sfx), 'the loop joins the sfx bus');
    assert.ok(!flame.voice.out.__to.includes(A.master));
    assert.ok(flame.nodes.gain.gain.last > 0);
    assert.ok(flame.nodes.pan, 'the loop keeps its own panner');
    // stop: the level fades and the voice + chain are freed by the pool's sweep
    flame.set(0);
    assert.equal(flame.nodes, null);
    assert.equal(flame.voice, null, 'the loop gives its voice back');
    ctx.tick(ctx.currentTime + 1);
    A.voices.sweep(ctx.currentTime);
    assert.equal(ctx.live, base, 'loop nodes left connected');
    assert.equal(A.voices.count, voices0);
    // recycling: the same key builds a fresh chain
    const again = A.loop('flame');
    assert.equal(again, flame);
    again.set(0.5);
    assert.ok(again.nodes);
    assert.equal(A.voices.count, voices0 + 1);
    again.set(0);
    ctx.tick(ctx.currentTime + 1);
    A.voices.sweep(ctx.currentTime);
    assert.equal(ctx.live, base);
    // at the voice cap a loop is dropped (silent) rather than opened unbounded
    A.voices.cap = 1;
    const spin = A.loop('spin');
    A.voices.open({ prio: PRIORITY.crack, tier: TIER.crack, at: A.ctx.currentTime, dur: 99, pos: null, gain: 1, cutoff: 0, sendIn: 0, sendOut: 0 });
    assert.equal(A.voices.count, 1);
    spin.set(1);
    assert.equal(spin.nodes, null);
    assert.equal(A.voices.count, 1);
    // an owner that stops calling set() is reaped: the slot does not live forever
    A.voices.cap = VOICES.touch;
    A.voices.stopAll();
    ctx.tick(ctx.currentTime + 1);
    A.voices.sweep(ctx.currentTime);
    assert.equal(ctx.live, base);
    const arc = A.loop('arc');
    arc.set(1);
    assert.ok(arc.nodes);
    assert.equal(A.voices.count, 1);
    ctx.tick(ctx.currentTime + 5);
    A.voices.sweep(ctx.currentTime);
    assert.equal(A.voices.count, 0, 'a stale loop keeps its slot');
    assert.equal(ctx.live, base, 'a stale loop keeps its nodes');
    arc.set(1); // the next frame rebuilds it
    assert.ok(arc.nodes);
    arc.set(0);
    ctx.tick(ctx.currentTime + 1);
    A.voices.sweep(ctx.currentTime);
    assert.equal(ctx.live, base);
    arc.set(0.005); // below the build threshold: no chain is made for a level nobody can hear
    assert.equal(arc.nodes, null);
  });

  test('loops free on death, round end and map change', async () => {
    const ctx = countingCtx();
    const A = new AudioSys();
    A.init(ctx);
    await A.ready;
    ctx.tick(0);
    const base = ctx.live, voices0 = A.voices.count;
    A.loop('spinFoe3').set(1, -0.3, 0.5);
    A.loop('flame').set(0.8);
    A.loop('spinDrone').set(0.4);
    assert.equal(A.voices.count, voices0 + 3);
    A.silenceLoops(); // stopFoeGun (death / bot reset), mode_duel round end, matchEnd, toMenu
    ctx.tick(ctx.currentTime + 1);
    A.voices.sweep(ctx.currentTime);
    assert.equal(ctx.live, base, 'loop nodes left connected after silenceLoops');
    assert.equal(A.voices.count, voices0);
    for (const k of Object.keys(A.loops)) assert.equal(A.loops[k].nodes, null, k + ' still has nodes');
    // the next map: a fresh loop, a new sweep, nothing behind
    A.loop('arc').set(1);
    assert.ok(A.voices.count > voices0);
    A.silenceLoops();
    A.update(0.016, GAME);
    ctx.tick(ctx.currentTime + 1);
    A.voices.sweep(ctx.currentTime);
    assert.equal(ctx.live, base);
  });

  test('asset pack decodes with the promise form on a copy, then the callback form on a fresh copy', async () => {
    const decoded = { duration: 1 };
    const calls = [];
    const promised = await decodeAudioData({ decodeAudioData: (ab) => { calls.push(ab.byteLength); return Promise.resolve(decoded); } }, new Uint8Array([1, 2, 3, 4]).buffer);
    assert.equal(promised, decoded);
    assert.deepEqual(calls, [4]);
    let n = 0;
    const fallen = await decodeAudioData({
      decodeAudioData: (ab, ok) => {
        n++;
        if (typeof ok !== 'function') return Promise.reject(new Error('detached'));
        ok(decoded);
      },
    }, new ArrayBuffer(8));
    assert.equal(fallen, decoded);
    assert.equal(n, 2, 'one promise call, then one callback call');
    const none = await decodeAudioData({ decodeAudioData: (ab, ok, err) => err(new Error('no decoder')) }, new ArrayBuffer(4));
    assert.equal(none, null);
    assert.equal(await decodeAudioData(null, new ArrayBuffer(4)), null);
    assert.equal(await decodeAudioData({}, new ArrayBuffer(4)), null);
  });

  test('convolver IR peak is 1 when the recipe peaks hotter than full scale', () => {
    const raw = impulse(48000, IR.indoor);
    let rawPeak = 0;
    for (let c = 0; c < 2; c++) for (let i = 0; i < raw[c].length; i++) rawPeak = Math.max(rawPeak, Math.abs(raw[c][i]));
    assert.ok(rawPeak > 1, 'indoor recipe peak ' + rawPeak);
    const ctx = countingCtx(48000);
    const A = new AudioSys();
    A.init(ctx);
    const peak = (b) => {
      let p = 0;
      for (let c = 0; c < b.numberOfChannels; c++) {
        const x = b.getChannelData(c);
        for (let i = 0; i < x.length; i++) p = Math.max(p, Math.abs(x[i]));
      }
      return p;
    };
    const indoor = peak(A.revIn.buffer);
    assert.ok(indoor <= 1.00001, 'indoor buffer ' + indoor);
    assert.ok(Math.abs(indoor - 1) < 1e-4);
    assert.ok(peak(A.revOut.buffer) <= 1);
  });
});
