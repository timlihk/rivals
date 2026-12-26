// The game's sound. Firearms use recorded CC0 layers (src/audio_samples_data.js) plus synthesised
// mechanical / low layers; steps, impacts, cracks and the rest are pre-rendered from recipes
// (src/audio_bank.js). Every world sound is a placed voice (src/audio_voice.js): distance gain, sound
// travel delay, air absorption, occlusion, HRTF / equal-power panning and indoor / outdoor reverb sends
// (src/audio_world.js), into the bus / reverb / limiter graph of src/audio_mix.js. UI and the special
// weapons still use the small noise / tone synth below, routed into a voice when they happen in the world.
import { LOW_MAG } from './config_gunfeel.js';
import { specialShot, specialSfx, LoopVoice } from './audio_weapons.js';
import { buildMix, ensureReverb, setOutdoor, duck } from './audio_mix.js';
import { SoundBank } from './audio_bank.js';
import { getLang } from './i18n.js';
import { VoicePool, tierOf } from './audio_voice.js';
import { AudioWorld } from './audio_world.js';
import { shot, step, passby, impact, ricochet, casing, bodyFall, breaking, footIndex, cat } from './audio_events.js';
import { catTable, setCat } from './audio_env.js';
import { resolveGait } from './step_climate.js';
import { waterAt } from './step_water.js';
import { STEP_WEATHER, STEP_FOOTING } from './config_steps.js';
import { STEP_SURFACES, stepSurface } from './audio_synth_steps.js';
import { GUNS_AUDIO, PRIORITY, SPACE, MAP_AUDIO, HOOKS, MIX, VOICE_EVOLVE } from './config_audio.js';
import { isRealistic } from './rules.js';
import { groundAt, posOf, unlockOnGesture } from './audio_util.js';
import { hookAudio } from './audio_hooks.js';
import { wantSteps, cutReady } from './audio_step_rec.js';
import { mapStepSurfaces } from './audio_surfaces.js';
import { AudioPack } from './audio_pack.js';
import { Ambience } from './audio_ambience.js';
import { SpaceProbe } from './audio_space_probe.js';
import { Picker } from './audio_variants.js';
import { applyHealth, nearMiss } from './audio_mix_states.js';
import { BreathVoice } from './audio_breath.js';
import { handlingRec, uiRec, exploRec, exploReady } from './audio_rec_fx.js';
import { EXPLO_REC, EXPLO_TAIL } from './config_audio.js';
import { createLocalSteps, resetLocalSteps, tickLocalSteps, classifyLocalStep, makeLocalRng } from './step_local.js';
import { onFlight } from './stair_motion.js';
import { STRIDE } from './config_steps.js';

const WARM_MS = 2.5;   // bank rendering per frame while a queue is waiting
const P = {};          // scratch spatial record for the legacy recipes

export class AudioSys {
  constructor() {
    this.ctx = null;
    this.vol = 0.7;
    this.voice = true;
    this.lastStep = 0;
    this.loops = {};
    this.offline = false;
    this.world = new AudioWorld();
    this.voices = new VoicePool(this);
    this.bank = null;
    this.rnd = Math.random;
    this.wet = 0;
    this.snow = 0;
    this.game = null;
    this._target = null; this._bus = null; this._voice = null; this._planned = '';
    this._cat = { sfx: 1, ui: 1, amb: 1 };   // multipliers on MIX.*, not a replacement for it
    this._mute = { sfx: false, ui: false, amb: false };
    this.mod = catTable();                   // per-category gain points (CATEGORIES in config_audio.js)
    this._panAt = { x: 0, y: 0, z: 0 };      // orient() scratch; not allocated per frame
    this.localRnd = makeLocalRng();
    this.localSteps = createLocalSteps();
    this._localOut = { play: true, actionOverride: '', fromRest: false, gainMul: 1, prominent: true };
    this._stepHint = { vx: 0, vz: 0, yaw: 0, fromRest: false, scuff: false, turn: false, landSpeed: 0, foot: '', stair: 0, x: 0, z: 0, shelter: 0, waterKind: 'none', waterDepth: 0, waterY: 0, actionOverride: '', gainMul: 1, prominent: true, useLocalRnd: false };
    this._plantHint = { vx: 0, vz: 0, yaw: 0, fromRest: false, scuff: false, turn: false, landSpeed: 0, foot: '', stair: 0, x: 0, z: 0, shelter: 0, waterKind: 'none', waterDepth: 0, waterY: 0, actionOverride: 'plant', gainMul: 1, prominent: true, useLocalRnd: true };
    this._landHint = { landSpeed: 0 };
    this._waterOpts = { water: null, mapKey: '', x: 0, y: 0, z: 0, bedY: 0, wet: 0, rain: 0, snow: 0, shelter: 0, grid: null, surf: '', nwWet: 1 };
    this._waterOut = { depth: 0, kind: 'none', surfaceY: 0, film: false };
    this.lastStep = { surf: '', depthKind: 'none', depth: 0, waterY: 0, action: '', rel: '', gainMul: 1, prominent: true };
    this._unlocked = false;
    this.stepEvent = {};   // combatant id -> game time of its last soldier footstep event
    this._unhook = null;
    this.pack = null;      // recorded sound pack (src/audio_pack.js), once the `audio` asset pack is here
    this._packReader = null;
    this.picker = new Picker();
    this.space = new SpaceProbe();
    this.ambience = null;
    this.breath = null;
    this._wx = { rain: 0, wind: 0 };
    this.realistic = false;
    this._footPhys = {
      phys: null, hit: false,
      raycast(ox, oy, oz, dx, dy, dz, max, out) {
        const ok = !!(this.phys && this.phys.raycast(ox, oy, oz, dx, dy, dz, max, out));
        this.hit = ok && !!(out && out.solid);
        return ok;
      },
    };
    unlockOnGesture(this);
  }

  // create (or resume) the context. ctx: an OfflineAudioContext for tools/audio-check.mjs
  init(ctx) {
    if (this.ctx) { if (this.ctx.state !== 'running' && !this.offline) this.ctx.resume().catch(() => {}); return; }
    const hadCtx = !!ctx;
    if (!ctx) {
      const AC = typeof window !== 'undefined' && (window.AudioContext || window.webkitAudioContext);
      if (!AC) return;
      try { ctx = new AC({ latencyHint: 'interactive' }); } catch (e) { try { ctx = new AC(); } catch (e2) { return; } }
    } else this.offline = typeof ctx.startRendering === 'function';
    this.ctx = ctx;
    const t0 = performance.now();
    const defer = !hadCtx && !this.offline;
    buildMix(this, { deferReverb: defer });
    const len = ctx.sampleRate * 2, buf = ctx.createBuffer(1, len, ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    this.noiseBuf = buf;
    this.bank = new SoundBank(ctx);
    this.ready = !defer
      ? this.bank.decode()
      : new Promise((resolve) => {
          setTimeout(() => { this.bank?.decode().then(resolve, () => resolve(0)); }, 0);
        });
    this.ambience = new Ambience(this);
    this.breath = new BreathVoice(this);
    if (this._packReader) this._makePack();
    this.initMs = performance.now() - t0;
    if (!this.offline) {
      this.ambience.start();
      this._playbackSession();
      if (typeof document !== 'undefined' && document.addEventListener) document.addEventListener('visibilitychange', () => this._visibility());
      if (typeof ctx.addEventListener === 'function') ctx.addEventListener('statechange', () => this._onState());
    }
  }

  live() { return !!this.ctx && (this.ctx.state === 'running' || this.offline); }

  // the `audio` asset pack's reader (src/asset_pack_boot.js), or null when it is released. Before the context
  // exists the reader is kept and used at init(). decode: optional (ArrayBuffer) => Promise<AudioBuffer|null>.
  attachPack(reader, decode = null) {
    this._packReader = reader && reader.names ? reader : null;
    this._packDecode = decode;
    if (this.pack) { this.pack.dispose(); this.pack = null; }
    if (this.ctx) this._makePack();
    return !!this._packReader;
  }

  _makePack() {
    if (!this._packReader || !this.bank) return;
    this.pack = new AudioPack(this, this._packReader, this._packDecode);
    this.pack.wantCore();
    if (this.ambience) this.ambience.onPack();
    wantSteps(this, this._surfaces);
  }

  _visibility() {
    const c = this.ctx;
    if (!c || this.offline) return;
    if (document.hidden) { if (c.state === 'running') c.suspend().catch(() => {}); } else if (c.state !== 'running' && c.state !== 'closed') c.resume().catch(() => {});
  }

  // 'interrupted' is set by iOS when the page is backgrounded or the device locks (MDN
  // BaseAudioContext.state). A suspended context we already unlocked is the same recovery.
  // Never resume while hidden: visibilitychange just called suspend(), and its statechange
  // would undo that. resume() rejects outside a gesture sometimes; the tap unlock remains.
  _onState() {
    const c = this.ctx;
    if (!c || this.offline || this._pageHidden()) return;
    if (c.state === 'running') { this._unlocked = true; return; }
    if (c.state === 'interrupted' || (c.state === 'suspended' && this._unlocked)) c.resume().catch(() => {});
  }

  _pageHidden() { return typeof document !== 'undefined' && !!document.hidden; }

  // Experimental (MDN AudioSession.type). 'playback' maps to a solo media session. The
  // ring/silent switch is not detectable from JS and is not named by MDN; this is the
  // closest lever, and only where the browser exposes navigator.audioSession.
  _playbackSession() {
    try {
      const nav = typeof navigator !== 'undefined' ? navigator : null;
      const s = nav && nav.audioSession;
      if (s && s.type !== 'playback') s.type = 'playback';
    } catch (e) { /* not supported, or the setter refused */ }
  }

  setVolume(v) {
    this.vol = v;
    if (this.master) this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.02);
  }

  // sfx / ui / amb only. Weather has no bus of its own (see weather_audio.js). `ui` is the
  // click method, so the bus is uiBus and must not be looked up as this[name].
  setCategory(name, v) {
    if (!this._knownCat(name)) return false;
    const x = Number(v);
    if (!Number.isFinite(x)) return false;
    this._cat[name] = x < 0 ? 0 : x > 1 ? 1 : x;
    this._applyCat(name);
    return true;
  }

  muteCategory(name, on) {
    if (!this._knownCat(name)) return false;
    this._mute[name] = !!on;
    this._applyCat(name);
    return true;
  }

  // a category gain point (steps, shots, impacts, handling, explo) 0..2, for weather masking and the like;
  // applies to sounds that start afterwards. Returns false for an unknown name or a non-number.
  setMod(name, v) { return setCat(this.mod, name, v); }

  _knownCat(name) { return name === 'sfx' || name === 'ui' || name === 'amb'; }

  _applyCat(name) {
    const bus = name === 'ui' ? this.uiBus : name === 'sfx' ? this.sfx : this.amb;
    if (!bus || !this.ctx) return;
    const g = MIX[name] * (this._mute[name] ? 0 : this._cat[name]);
    bus.gain.setTargetAtTime(g, this.ctx.currentTime, 0.02);
  }

  // per frame (main.js update): listener, quality, map reverb, wetness, voice clean-up, bank warm-up
  update(dt, game) {
    this.game = game;
    this.realistic = isRealistic(game);
    if (!this._unhook && game.fx) this._unhook = hookAudio(this, game);
    if (!this.ctx) return;
    const W = this.world;
    W.sync(game);
    this._listener();
    this.voices.orient();
    if (this.realistic) this.voices.refresh(this.ctx.currentTime);
    const q = game.qualityLevel || 'medium', touch = !!game.touchMode;
    if (q !== this._q || touch !== this._touch) {
      this._q = q; this._touch = touch;
      this.voices.setQuality(q, touch);
      this.voices.hrtf = !!SPACE.hrtf[touch ? 'touch' : q];
    }
    const wx = game.weather;
    const tw = wx && wx.p ? wx.p.wet || 0 : 0, ts = wx && wx.p ? wx.p.snow || 0 : 0;
    const k = dt > 0 ? 1 - Math.exp(-STEP_WEATHER.follow * dt) : 1;
    this.wet += (tw - this.wet) * k;
    this.snow += (ts - this.snow) * k;
    if (W.mapKey && this._planned !== W.mapKey) {
      this._planned = W.mapKey;
      ensureReverb(this);
      setOutdoor(this, (MAP_AUDIO[W.mapKey] || MAP_AUDIO.default).outdoor);
      this.space.clear();
      this.ambience.setMap(W.mapKey);
      this._surfaces = [stepKey(W.map.ground), ...(W.map.steps || []), 'concrete', 'metal', 'wood', 'water'].filter((s, i, a) => a.indexOf(s) === i);
      this.bank.plan(this._surfaces);
      wantSteps(this, this._surfaces);
    }
    this.voices.sweep(this.ctx.currentTime);
    // the surfaces this map really has, once its colliders exist (a new Physics per arena build)
    if (W.physics && W.physics !== this._laterFor && this._surfaces && this.bank.planLater && W.physics.solids && W.physics.solids.length) {
      this._laterFor = W.physics;
      this.bank.planLater(this._surfaces, mapStepSurfaces(W.physics.solids, W.map));
    }
    if (this.bank.queue.length || (this.bank.later && this.bank.later.length)) this.bank.warm(WARM_MS);
    const pl = game && game.player;
    if (pl && pl.body && (!game.state || game.state === 'live')) {
      if (tickLocalSteps(this.localSteps, pl, dt, game.time || 0) && this.live()) {
        this._playLocalPlant(pl);
      }
    }
    this._rich(game, dt);
  }

  // per frame: pack decodes, space probes, ambience, the low-health state, breathing
  _rich(game, dt = 0) {
    const now = this.ctx.currentTime, wx = game.weather, a = wx && wx.p && wx.p.audio;
    if (this.pack) {
      if (game?.state === 'live') {
        this._packTick = ((this._packTick || 0) + 1) % 4;
        if (!this._shotFrame && this._packTick === 0) this.pack.tick(1);
      } else this.pack.tick();
      if (!this._shotFrame) cutReady(this, this._surfaces);
    }
    this._shotFrame = false;
    if (this.realistic && this.world.physics) this.space.warm(this.world.x, this.world.y - 1.5, this.world.z, now);
    this.space.update(this.world.physics, now);
    this._wx.rain = a ? a.rain || 0 : 0; this._wx.wind = a ? a.wind || 0 : 0;
    if (this.ambience) this.ambience.update(now, this._wx);
    const p = game.player, playing = game.state !== 'menu' && p && p.alive;
    applyHealth(this, playing && Number.isFinite(p.hp) ? p.hp : Infinity);
    if (this.breath) this.breath.update(dt, game);
  }

  async prepareForMap(mapKey, map, { deadlineMs = 2500 } = {}) {
    this.init();
    if (!this.ctx || !this.bank) return false;
    ensureReverb(this);
    const stopAt = performance.now() + deadlineMs;
    const pause = () => new Promise(r => setTimeout(r, 0));
    if (this.ready) {
      let timer;
      try {
        await Promise.race([
          this.ready,
          new Promise(r => { timer = setTimeout(r, Math.max(0, Math.min(1200, stopAt - performance.now()))); }),
        ]);
      } finally { if (timer !== undefined) clearTimeout(timer); }
    }
    if (mapKey && this._planned !== mapKey) {
      this._planned = mapKey;
      setOutdoor(this, (MAP_AUDIO[mapKey] || MAP_AUDIO.default).outdoor);
      this.space.clear();
      this.ambience?.setMap(mapKey);
      const surfaces = map ? [stepKey(map.ground), ...(map.steps || []), 'concrete', 'metal', 'wood', 'water'].filter((s, i, a) => a.indexOf(s) === i) : STEP_SURFACES;
      this._surfaces = surfaces;
      this.bank.plan(surfaces);
      wantSteps(this, surfaces);
    }
    while (this.bank.queue.length && performance.now() < stopAt) {
      this.bank.warm(6);
      if (this.bank.queue.length && performance.now() < stopAt) await pause();
    }
    this.ambience?.onPack?.();
    if (this.pack && this.pack.queue.length && performance.now() < stopAt) {
      while (this.pack.queue.length && performance.now() < stopAt) {
        const batch = this.pack.queue.splice(0, 6);
        let timer;
        try {
          await Promise.race([
            this.pack.load(batch),
            new Promise(r => { timer = setTimeout(r, Math.max(10, stopAt - performance.now())); }),
          ]);
        } finally { if (timer !== undefined) clearTimeout(timer); }
      }
    }
    return true;
  }

  _listener() {
    const L = this.ctx.listener, W = this.world;
    if (!L) return;
    // `||` treated a real 0 as missing, so facing +X (dz = 0) or straight up jumped the image.
    let fx = Number.isFinite(W.dx) ? W.dx : 0, fy = Number.isFinite(W.dy) ? W.dy : 0, fz = Number.isFinite(W.dz) ? W.dz : 0;
    let ux = Number.isFinite(W.ux) ? W.ux : 0, uy = Number.isFinite(W.uy) ? W.uy : 0, uz = Number.isFinite(W.uz) ? W.uz : 0;
    if (fx * fx + fy * fy + fz * fz < 1e-8) { fx = 0; fy = 0; fz = -1; }
    if (ux * ux + uy * uy + uz * uz < 1e-8) { ux = 0; uy = 1; uz = 0; }
    if (L.positionX) {
      L.positionX.value = W.x; L.positionY.value = W.y; L.positionZ.value = W.z;
      L.forwardX.value = fx; L.forwardY.value = fy; L.forwardZ.value = fz;
      L.upX.value = ux; L.upY.value = uy; L.upZ.value = uz;
    } else {
      L.setPosition(W.x, W.y, W.z);
      L.setOrientation(fx, fy, fz, ux, uy, uz);
    }
  }

  // stereo pan (-1..1) of a world point relative to the listener's facing
  relPan(p) {
    const W = this.world, dx = p.x - W.x, dz = p.z - W.z, d = Math.hypot(dx, dz) || 1;
    return Math.max(-1, Math.min(1, (-W.fz * dx + W.fx * dz) / d));
  }

  // a world point from the old (distance, pan) arguments, in front of the listener
  _guess(dist, pan) {
    const W = this.world, a = Math.asin(Math.max(-1, Math.min(1, pan / 0.8))), c = Math.cos(a), s = Math.sin(a);
    return { x: W.x + dist * (W.fx * c - W.fz * s), y: W.y, z: W.z + dist * (W.fz * c + W.fx * s) };
  }

  // ---------------------------------------------------------------- the small synth (UI, special weapons)
  // returns panner / send created here, so the caller can disconnect them. A placed voice
  // already has its own panner and sends; the chain just joins v.input.
  _out(node, pan, rev) {
    const ctx = this.ctx;
    let n = node;
    if (this._target) { n.connect(this._target); return null; }
    let panner = null, send = null;
    if (pan && ctx.createStereoPanner) {
      panner = ctx.createStereoPanner();
      panner.pan.value = Math.max(-1, Math.min(1, pan));
      n.connect(panner); n = panner;
    }
    n.connect(this._bus || this.sfx);
    if (rev) { send = ctx.createGain(); send.gain.value = rev; n.connect(send); send.connect(this.revOut); }
    return (panner || send) ? { panner, send } : null;
  }

  // keep a one-shot chain on the current voice, or disconnect it when the source ends
  _keep(src, a, b, extra) {
    const v = this._voice;
    if (v) {
      v.srcs.push(src);
      if (a) v.nodes.push(a);
      if (b) v.nodes.push(b);
      if (extra && extra.panner) v.nodes.push(extra.panner);
      if (extra && extra.send) v.nodes.push(extra.send);
      return;
    }
    src.onended = () => { drop(src); drop(a); drop(b); if (extra) { drop(extra.panner); drop(extra.send); } };
  }

  noise(o) {
    const ctx = this.ctx;
    if (!this.live()) return;
    const t = ctx.currentTime + (o.delay || 0);
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf; src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = o.type || 'bandpass';
    f.frequency.setValueAtTime(o.f0, t);
    if (o.f1) f.frequency.exponentialRampToValueAtTime(o.f1, t + o.dur);
    f.Q.value = o.q || 0.8;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(Math.max(0.0002, o.gain), t + (o.attack || 0.002));
    g.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);
    src.connect(f); f.connect(g);
    this._keep(src, f, g, this._out(g, o.pan, o.rev));
    src.start(t, Math.random() * 1.5);
    src.stop(t + o.dur + 0.05);
  }

  tone(o) {
    const ctx = this.ctx;
    if (!this.live()) return;
    const t = ctx.currentTime + (o.delay || 0);
    const osc = ctx.createOscillator();
    osc.type = o.type || 'sine';
    osc.frequency.setValueAtTime(o.f0, t);
    if (o.f1) osc.frequency.exponentialRampToValueAtTime(o.f1, t + o.dur);
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(Math.max(0.0002, o.gain), t + (o.attack || 0.003));
    g.gain.exponentialRampToValueAtTime(0.0001, t + o.dur);
    osc.connect(g);
    this._keep(osc, g, null, this._out(g, o.pan, o.rev));
    osc.start(t);
    osc.stop(t + o.dur + 0.05);
  }

  // run synth calls fn(delay) inside a placed voice at pos (or straight to the sfx bus for the player)
  // mul: a category gain point (cat()) for the placed voice
  _placed(pos, reach, weight, dur, fn, mul = 1, bus = null) {
    if (!this.live()) return;
    if (!pos) { fn(0, false); return; }
    this.world.place(pos.x, pos.y, pos.z, reach, P);
    const evolve = !!(this.realistic && reach > 0 && dur >= VOICE_EVOLVE.minDur);
    const v = this.voices.open({ prio: weight * P.gain * mul, tier: tierOf(weight), at: this.ctx.currentTime + P.delay, dur, pos, gain: P.gain * mul, baseGain: mul, reach, evolve, cutoff: P.cutoff, sendIn: P.sendIn, sendOut: P.sendOut, bus });
    if (!v) return;
    this._voice = v;
    this._target = v.input;
    try { fn(P.delay, P.dist > 14); } finally { this._target = null; this._voice = null; }
  }
  _toUi(fn) { this._bus = this.uiBus; try { fn(); } finally { this._bus = null; } }

  // ---------------------------------------------------------------- weapons
  // kind: weapon id; dist / pan: legacy placement; src: the shooter (entity with a body, or {x,y,z}) or null
  gunshot(kind, dist = 0, pan = 0, src = null) {
    this._shotFrame = true;
    const pos = src ? posOf(src, 1.45) : dist > 0 ? this._guess(dist, pan) : null;
    if (GUNS_AUDIO[kind] && shot(this, kind, pos)) return;
    this._placed(pos, kind === 'crossbow' ? 0.5 : 1.2, pos ? PRIORITY.shot : PRIORITY.own, 2, (delay, far) => {
      if (!specialShot(this, kind, 1, 0, delay, far)) return;
      if (kind !== 'crossbow' && kind !== 'flamer' && far) this.noise({ type: 'lowpass', f0: 600, dur: 0.32, gain: 0.22, rev: 0.6, delay: delay + 0.03 });
    });
  }
  dryFire() { if (!handlingRec(this, 'dry')) this.noise({ type: 'bandpass', f0: 3200, q: 3, dur: 0.03, gain: 0.25 }); }
  click(f = 2600, gain = 0.22, delay = 0) { this.noise({ type: 'bandpass', f0: f, q: 4, dur: 0.035, gain, delay }); this.tone({ f0: f * 0.5, dur: 0.02, gain: gain * 0.4, type: 'square', delay }); }
  // weapon handling of a combatant (src: entity with a body) is placed in the world and quiet; without src
  // it is the player's own, unplaced
  _at(src, fn) {
    if (!src || !(src.body || Number.isFinite(src.x))) { fn(0); return; }
    const k = this.world.relation(src.team) === 'mate' ? SPACE.mate : 1;
    this._placed(posOf(src, 1.2), SPACE.handling * k, PRIORITY.misc, 1, (delay) => fn(delay), cat(this, 'handling'));
  }
  // handling: the recorded AR-15 magazine / charging handle clips when decoded, else the synth
  _handling(name, gain, src, fallback) {
    if (handlingRec(this, name, src)) return;
    const b = this.bank && this.bank.handling(name);
    if (!b || !this.live()) { this._at(src, fallback); return; }
    let v;
    if (src && (src.body || Number.isFinite(src.x))) {
      const p = posOf(src, 1.2);
      this.world.place(p.x, p.y, p.z, SPACE.handling, P);
      v = this.voices.open({ prio: PRIORITY.misc * P.gain, tier: tierOf(PRIORITY.misc), at: this.ctx.currentTime + P.delay, dur: 0.6, pos: p, gain: gain * P.gain * cat(this, 'handling'), cutoff: P.cutoff, sendIn: P.sendIn, sendOut: P.sendOut });
    } else v = this.voices.open({ prio: PRIORITY.own, tier: tierOf(PRIORITY.own), at: this.ctx.currentTime, dur: 0.6, pos: null, gain: gain * cat(this, 'handling'), cutoff: 0, sendIn: 0.05, sendOut: 0.05 });
    this.voices.layer(v, b, 1, 1 + (this.rnd() - 0.5) * 0.06);
  }
  magOut(src) { this._handling('magOut', 0.32, src, (d) => { this.click(1800, 0.25, d); this.noise({ type: 'bandpass', f0: 900, q: 1.2, dur: 0.09, gain: 0.16, delay: d + 0.03 }); }); }
  magIn(src) { this._handling('magIn', 0.4, src, (d) => { this.noise({ type: 'bandpass', f0: 1100, q: 1.5, dur: 0.07, gain: 0.22, delay: d }); this.click(2900, 0.3, d + 0.05); }); }
  bolt(src) { this._handling('bolt', 0.38, src, (d) => { this.click(2200, 0.28, d); this.noise({ type: 'bandpass', f0: 1500, q: 2, dur: 0.12, gain: 0.14, delay: d + 0.06 }); this.click(3100, 0.3, d + 0.2); }); }
  pump(src) { if (!handlingRec(this, 'pump', src)) this._at(src, (d) => { this.noise({ type: 'bandpass', f0: 1000, q: 1.4, dur: 0.08, gain: 0.3, delay: d }); this.noise({ type: 'bandpass', f0: 1500, q: 1.4, dur: 0.08, gain: 0.32, delay: d + 0.14 }); }); }
  shellIn(src) { if (!handlingRec(this, 'shellIn', src)) this._at(src, (d) => { this.click(2100, 0.26, d); this.noise({ type: 'bandpass', f0: 800, q: 1.5, dur: 0.05, gain: 0.14, delay: d + 0.02 }); }); }
  swap(src) { if (!handlingRec(this, 'swap', src)) this._at(src, (d) => { this.noise({ type: 'bandpass', f0: 700, q: 0.8, dur: 0.12, gain: 0.14, delay: d }); this.click(2400, 0.14, d + 0.1); }); }
  swish(hit) {
    this.noise({ type: 'bandpass', f0: 700, f1: 3200, q: 1.2, dur: 0.14, gain: 0.3 });
    if (hit) { this.noise({ type: 'lowpass', f0: 900, dur: 0.12, gain: 0.6 }); this.tone({ f0: 240, f1: 90, dur: 0.1, gain: 0.5 }); }
  }
  // a round passing the player: pan (legacy), miss m, closest point (x, y, z), speed m/s
  whiz(pan = 0, miss, x, y, z, speed) {
    if (Number.isFinite(miss) && Number.isFinite(x)) { passby(this, miss, { x, y, z }, speed || 880); return; }
    this.noise({ type: 'bandpass', f0: 3400, f1: 900, q: 5, dur: 0.12, gain: 0.2, pan });
  }
  // the short world dip of a round passing within MIX_STATES.nearMiss.miss m (passby calls it too)
  nearMissDip(miss) { return this.live() && nearMiss(this, miss); }
  concussion(amount) { if (amount > 0 && this.ctx) duck(this, MIX.duck.radius * (1 - amount)); }
  explosion(dist = 0, pan = 0, at = null, muffle = true) {
    const pos = at ? posOf(at, 0.5) : dist > 0 ? this._guess(dist, pan) : null;
    if (muffle && this.ctx) duck(this, dist);
    // recorded close / far blast and debris (src/audio_rec_fx.js) over the synthesis, which then steps back
    const k = this.live() && exploReady(this) ? EXPLO_REC.synth : 1, d = pos ? Math.hypot(pos.x - this.world.x, pos.y - this.world.y, pos.z - this.world.z) : 0;
    this._placed(pos, 2.2, PRIORITY.explosion, 3, (delay) => {
      this.noise({ type: 'lowpass', f0: 900, f1: 120, dur: 1.1, gain: 1.4 * k, rev: 0.9, delay });
      this.tone({ f0: 95, f1: 26, dur: 0.7, gain: 1.3, delay });
      this.noise({ type: 'highpass', f0: 2500, dur: 0.07, gain: 0.5 * k, delay });
      const T = EXPLO_TAIL, far = 1 + T.farMore * Math.min(1, d / T.at);
      this.noise({ type: 'lowpass', f0: T.f0, f1: T.f1, dur: T.dur, gain: T.gain * far, attack: T.attack, rev: T.rev, delay: delay + T.delay });
      if (k !== 1) exploRec(this, this._voice, d);
    }, cat(this, 'explo'), this.blast);
  }
  bounce(dist, pan) { const att = 1 / (1 + dist * 0.08); this.noise({ type: 'bandpass', f0: 1900, q: 3, dur: 0.05, gain: 0.3 * att, pan }); }
  special(name, dist, pan) { if (!((name === 'boltOpen' || name === 'boltClose') && handlingRec(this, name))) specialSfx(this, name, dist, pan); }
  // looping voice by key ('spin', 'flame' for the player; 'spinFoe<id>', 'flameFoe<id>', 'arcFoe<id>' per opponent)
  silenceLoops() { for (const k of Object.keys(this.loops)) this.loops[k].set(0); }
  loop(key) { return this.loops[key] || (this.loops[key] = new LoopVoice(this, key.startsWith('spin') ? 'spin' : key.startsWith('arc') ? 'arc' : 'flame')); }
  pin(src) { this._at(src, (d) => { this.click(3600, 0.25, d); this.noise({ type: 'bandpass', f0: 2400, q: 2, dur: 0.06, gain: 0.12, delay: d + 0.04 }); }); }

  // ---------------------------------------------------------------- world hooks (GUNFEEL / CHARACTERS call these)
  impact(material, x, y, z, big = false) { impact(this, material, { x, y, z }, big); }
  ricochet(x, y, z) { ricochet(this, { x, y, z }); }
  // a spent case landing: type 'rifle' | 'r762' | 'magnum' | 'shell' | 'lapua'; material / tag of the ground ('' = look it up)
  casing(type, x, y, z, material = '', tag = '') {
    const g = material ? null : groundAt(this.world.physics, x, y + 0.05, z);
    casing(this, type, { x, y, z }, material || (g && g.material) || '', tag || (g && g.tag) || '');
  }
  // one landing of a case at speed m/s (the effects' casing event): a single tink scaled by the speed
  tink(type, x, y, z, material, speed) {
    const k = Math.min(1, Math.max(0, (speed - HOOKS.tinkMin) / (HOOKS.tinkFull - HOOKS.tinkMin)));
    if (k > 0) casing(this, type, { x, y, z }, material === 'water' ? 'water' : material, '', k, true);
  }
  // a breakable reached damage level `level` at p (src/destruct.js calls this when it exists)
  destruct(kind, level, p) { if (p) breaking(this, kind, level, { x: p.x, y: p.y, z: p.z }); }
  bodyFall(x, y, z) { const g = groundAt(this.world.physics, x, y, z); bodyFall(this, { x, y, z }, g.material, g.tag); }
  // Resolve water depth and fill the reusable _stepHint scratch record (no per-step allocation).
  _fillStepHint(hint, g, x, y, z, shelter) {
    const W = this.world, M = W.map || {}, t = g.tag || M.ground || '';
    const foot = g.foot || (hint && hint.foot) || '';
    const surf = stepSurface(g.material, (M.stepTags && M.stepTags[t]) || t, foot);
    const o = this._waterOpts;
    o.water = W.water; o.mapKey = W.mapKey || '';
    o.x = x; o.y = y; o.z = z; o.bedY = g.y;
    o.wet = this.wet || 0; o.rain = W.rain || 0; o.snow = this.snow || 0;
    o.shelter = shelter || 0; o.grid = W.grid; o.surf = surf; o.nwWet = W.nwWet ?? 1;
    const w = waterAt(o, this._waterOut);
    const sh = this._stepHint;
    sh.vx = hint && hint.vx != null ? hint.vx : null;
    sh.vz = hint && hint.vz != null ? hint.vz : null;
    sh.yaw = hint && hint.yaw != null ? hint.yaw : null;
    sh.fromRest = !!(hint && hint.fromRest);
    sh.scuff = !!(hint && hint.scuff);
    sh.turn = !!(hint && hint.turn);
    sh.landSpeed = (hint && hint.landSpeed) || 0;
    sh.foot = foot;
    sh.stair = g.stair || (hint && hint.stair) || 0;
    sh.x = x; sh.z = z; sh.shelter = shelter;
    sh.waterKind = w.kind; sh.waterDepth = w.depth; sh.waterY = w.surfaceY;
    sh.actionOverride = (hint && hint.actionOverride) || '';
    sh.gainMul = hint && Number.isFinite(hint.gainMul) ? hint.gainMul : 1;
    sh.prominent = !(hint && hint.prominent === false);
    sh.useLocalRnd = !!(hint && hint.useLocalRnd);
    return sh;
  }

  _playLocalPlant(pl) {
    const b = pl.body, fi = this.localSteps.plantFoot;
    const g = groundAt(this.world.physics, b.x, b.y, b.z);
    const shelter = this.world.grid ? this.world.sourceIndoor(b.x, b.y, b.z) : this.world.indoor;
    this._plantHint.vx = b.vx; this._plantHint.vz = b.vz; this._plantHint.yaw = pl.yaw || 0;
    this._plantHint.actionOverride = 'plant'; this._plantHint.gainMul = 1;
    this._plantHint.prominent = true; this._plantHint.useLocalRnd = (this.rnd === Math.random);
    const sh = this._fillStepHint(this._plantHint, g, b.x, b.y, b.z, shelter);
    step(this, b, 'plant', g.material, g.tag, 'own', pl.shrinkPitch || 1, fi, sh);
  }

  // a footstep of any combatant: ent with body / team, or {x,y,z}; action walk | sprint | crouch | land
  footstepAt(ent, action = 'walk', team = -1, at = null, foot = -1, hint = null) {
    const p = at || posOf(ent, 0), g = groundAt(this.world.physics, p.x, p.y, p.z);
    const shelter = this.world.sourceIndoor(p.x, p.y, p.z);
    const sh = this._fillStepHint(hint, g, p.x, p.y, p.z, shelter);
    step(this, p, action, g.material, g.tag, this.world.relation(ent && Number.isInteger(ent.team) ? ent.team : team), ent?.shrinkPitch || 1, foot, sh);
    if (sh.waterKind === 'ankle' || sh.waterKind === 'knee') this.game?.fx?.footSplash?.(p.x, sh.waterY, p.z, sh.waterKind, action);
  }

  // ---------------------------------------------------------------- feedback (UI bus: never ducked or placed)
  // weight 0..1 (src/hit_feel.js): a heavy hit has more body under the tick
  hit(head, weight = 0) {
    this._toUi(() => {
      if (head) { this.tone({ f0: 2500, dur: 0.12, gain: 0.26 }); this.tone({ f0: 3750, dur: 0.16, gain: 0.14 }); this.noise({ type: 'highpass', f0: 5000, dur: 0.03, gain: 0.14 }); this.tone({ f0: 420, f1: 170, dur: 0.06, gain: 0.16 }); }
      else { this.tone({ f0: 1500, f1: 1100, dur: 0.05, gain: 0.3 }); this.noise({ type: 'bandpass', f0: 2600, q: 2, dur: 0.03, gain: 0.26 }); this.tone({ f0: 320, f1: 140, dur: 0.05 + 0.03 * weight, gain: 0.18 + 0.2 * weight }); }
    });
  }
  // the kill: one low thump on the shot itself, a bright ring for a head, then the rising three notes
  kill(head) { this._toUi(() => {
    this.tone({ f0: 180, f1: 62, dur: 0.15, gain: 0.42 }); this.noise({ type: 'bandpass', f0: 2100, q: 1.4, dur: 0.035, gain: 0.2 });
    if (head) this.tone({ f0: 2500, dur: 0.14, gain: 0.16 });
    this.tone({ f0: 520, dur: 0.16, gain: 0.2, type: 'triangle' }); this.tone({ f0: 780, dur: 0.26, gain: 0.2, type: 'triangle', delay: 0.09 }); this.tone({ f0: 1040, dur: 0.4, gain: 0.16, type: 'triangle', delay: 0.18 }); }); }
  // the last rounds of a magazine: a light click over the shot that rises as it empties (left: rounds still in)
  magLow(left) {
    const k = 1 - Math.max(0, Math.min(1, left / (LOW_MAG.rounds - 1)));
    const mix = ([a, b]) => a + (b - a) * k;
    this._toUi(() => this.noise({ type: 'bandpass', f0: mix(LOW_MAG.hz), q: 6, dur: 0.025, gain: mix(LOW_MAG.gain) }));
  }
  // the soft tick behind a pending (unconfirmed) hit marker: quieter and shorter than hit(), never a number
  pending() { this._toUi(() => { this.tone({ f0: 1300, dur: 0.03, gain: 0.05 }); }); }
  hurt() { this.noise({ type: 'lowpass', f0: 500, dur: 0.16, gain: 0.7 }); this.tone({ f0: 110, f1: 60, dur: 0.16, gain: 0.5 }); }
  // footsteps: the player's own (no ent), or a combatant's (ent: bot / remote soldier with body and team)
  step(run, pan = 0, dist = 0, ent = null, foot = -1, hint = null) {
    const fi = footIndex(foot);
    if (ent && ent.body) {
      const ev = this.stepEvent[ent.id];
      if (ev !== undefined && this.game && Math.abs((this.game.time || 0) - ev) < HOOKS.fresh) return; // its legs make the sound
      const action = isRealistic(this.game) && ent.crouching ? 'crouch' : run ? 'sprint' : 'walk';
      this.footstepAt(ent, action, -1, null, fi, hint);
      return;
    }
    const pl = this.game && this.game.player;
    if (pl && pl.body) {
      const b = pl.body, side = fi === 0 ? -1 : fi === 1 ? 1 : 0, phys = this.world.physics;
      let sx = b.x, sz = b.z, g;
      if (side !== 0 && phys) {
        const yaw = hint && Number.isFinite(hint.yaw) ? hint.yaw : (Number.isFinite(pl.yaw) ? pl.yaw : 0);
        const lat = side * STEP_FOOTING.footOffset;
        const fx = b.x + Math.cos(yaw) * lat, fz = b.z - Math.sin(yaw) * lat;
        this._footPhys.phys = phys;
        this._footPhys.hit = false;
        g = groundAt(this._footPhys, fx, b.y, fz);
        if (this._footPhys.hit && Math.abs(g.y - b.y) <= 0.35) { sx = fx; sz = fz; }
        else g = groundAt(phys, b.x, b.y, b.z);
      } else {
        g = groundAt(phys, b.x, b.y, b.z);
      }
      const onStair = !!(onFlight(b.stair, b.x, b.z) || g.stair || (hint && hint.stair));
      const lc = classifyLocalStep(this.localSteps, pl, !!run, hint, onStair, this.game?.time || 0, this._localOut);
      if (!lc.play) return;
      const shelter = this.world.grid ? this.world.sourceIndoor(sx, b.y, sz) : this.world.indoor;
      const sh = this._fillStepHint(hint, g, sx, b.y, sz, shelter);
      sh.fromRest = lc.fromRest || !!(hint && hint.fromRest);
      sh.gainMul = lc.gainMul;
      sh.prominent = lc.prominent;
      sh.actionOverride = lc.actionOverride;
      sh.useLocalRnd = (this.rnd === Math.random);
      const action = lc.actionOverride || resolveGait(!!run, !!pl.crouching, sh);
      step(this, b, action, g.material, g.tag, 'own', pl.shrinkPitch || 1, fi, sh);
      if (sh.waterKind === 'ankle' || sh.waterKind === 'knee') this.game?.fx?.footSplash?.(sx, sh.waterY, sz, sh.waterKind, action);
      return;
    }
    if (dist > 0) { this.footstepAt(this._guess(dist, pan), run ? 'sprint' : 'walk'); return; }
    step(this, null, resolveGait(!!run, false, hint), '', '', 'own', 1, fi, hint);
  }
  land(v, ent = null) {
    if (ent && ent.body) { this.footstepAt(ent, 'land', -1, null, -1, { landSpeed: v }); return; }
    const pl = this.game && this.game.player;
    if (pl && pl.body && v > 2) {
      if (v >= STRIDE.landReset && this.localSteps) this.localSteps.pendingFirst = false;
      const b = pl.body, g = groundAt(this.world.physics, b.x, b.y, b.z);
      this._landHint.landSpeed = v;
      const shelter = this.world.grid ? this.world.sourceIndoor(b.x, b.y, b.z) : this.world.indoor;
      const sh = this._fillStepHint(this._landHint, g, b.x, b.y, b.z, shelter);
      step(this, b, 'land', g.material, g.tag, 'own', pl.shrinkPitch || 1, -1, sh);
      if (sh.waterKind === 'ankle' || sh.waterKind === 'knee') this.game?.fx?.footSplash?.(b.x, sh.waterY, b.z, sh.waterKind, 'land');
    }
    this.tone({ f0: 90, f1: 45, dur: 0.12, gain: Math.min(0.4, v * 0.03) });
  }
  jump() { this.noise({ type: 'bandpass', f0: 500, q: 0.8, dur: 0.07, gain: 0.07 }); }
  // the higher partials carry it on a tablet speaker, which has nothing at 60 Hz
  heartbeat() { this._toUi(() => { this.tone({ f0: 62, f1: 40, dur: 0.13, gain: 0.5 }); this.tone({ f0: 55, f1: 36, dur: 0.14, gain: 0.38, delay: 0.2 }); this.tone({ f0: 150, f1: 95, dur: 0.07, gain: 0.1 }); this.tone({ f0: 135, f1: 85, dur: 0.07, gain: 0.07, delay: 0.2 }); }); }
  ui(hover) { if (!uiRec(this, hover ? 'hover' : 'click')) this._toUi(() => this.tone({ f0: hover ? 880 : 660, dur: 0.04, gain: hover ? 0.05 : 0.1, type: 'triangle' })); }
  beep(final) { if (uiRec(this, final ? 'go' : 'tick') && !final) return; this._toUi(() => { this.tone({ f0: final ? 990 : 660, dur: final ? 0.35 : 0.09, gain: 0.22, type: 'square' }); if (final) this.tone({ f0: 1485, dur: 0.35, gain: 0.1, type: 'triangle' }); }); }
  roundEnd(win) {
    if (uiRec(this, win ? 'roundWin' : 'roundLose')) return;
    const notes = win ? [523, 659, 784, 1047] : [440, 392, 330, 262];
    this._toUi(() => notes.forEach((f, i) => this.tone({ f0: f, dur: 0.32, gain: 0.17, type: 'triangle', delay: i * 0.11 })));
  }
  matchEnd(win) {
    if (uiRec(this, win ? 'matchWin' : 'matchLose')) return;
    const notes = win ? [523, 659, 784, 1047, 1319, 1568] : [392, 349, 311, 262, 233, 196];
    this._toUi(() => notes.forEach((f, i) => { this.tone({ f0: f, dur: 0.6, gain: 0.18, type: 'triangle', delay: i * 0.15 }); this.tone({ f0: f / 2, dur: 0.6, gain: 0.1, type: 'sawtooth', delay: i * 0.15 }); }));
  }

  say(text) {
    if (!this.voice || typeof window === 'undefined' || !window.speechSynthesis || this.vol <= 0.01) return;
    if (typeof navigator !== 'undefined' && navigator.webdriver) return; // automated test browsers stay silent: the system voice ignores Chrome's mute
    try {
      const u = new SpeechSynthesisUtterance(text);
      u.rate = 1.08; u.pitch = 0.75; u.volume = Math.min(1, this.vol * 1.1);
      u.lang = getLang() === 'zh' ? 'zh-CN' : 'en-US'; // the system voice of the game's language
      window.speechSynthesis.cancel();
      window.speechSynthesis.speak(u);
    } catch (e) { /* speech is optional */ }
  }
}

const stepKey = (ground) => (ground === 'gravel' || ground === 'sand' || ground === 'grass' ? ground : ground === 'wood' ? 'wood' : 'concrete');
function drop(n) { if (n) { try { n.disconnect(); } catch (e) { /* already */ } } }
