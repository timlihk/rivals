// Deterministic controller-level movement trace harness (Review section 4.3).
// Drives real Player.update(), Player.applyCamera(), encodeMove(), stateFx(), and real
// moveBot() / botSlideMove() / tryBotVault() with real Physics colliders and stair flights.
import { Player } from '../../src/player.js';
import { Physics } from '../../src/physics.js';
import { PLAYER, DIFFICULTY } from '../../src/config.js';
import { setMatchRules } from '../../src/rules.js';
import { stairFlight } from '../../src/stair_motion.js';
import { moveBot } from '../../src/bot_move.js';
import { initBotSlide, resetBotSlide } from '../../src/bot_slide.js';
import { encodeMove } from '../../src/move_net.js';
import { stateFx } from '../../src/net_special.js';

const noop = () => {};
const pt = { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; } };
const dir = { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; } };

export const DEFAULT_SETTINGS = Object.freeze({ fov: 80, sens: 1, adsSens: 1, invertY: false, autoLean: false, autoVault: false });

export function makeWorld(solids, rules = 'standard') {
  const g = {
    physics: new Physics(solids),
    map: { bounds: { minX: -100, maxX: 100, minZ: -100, maxZ: 100 } },
    time: 0,
    state: 'live',
    mode: 'duel',
    round: 1,
    myId: 1,
    noiseLog: [],
    noise(x, y, z, loud, srcId) { g.noiseLog.push([+g.time.toFixed(6), x, y, z, loud, srcId]); },
    onPlayerHurt: noop,
    onPlayerDeath: noop,
    panTo: () => 0,
    distTo: () => 0,
    audio: { step: noop, land: noop, jump: noop, hurt: noop, loop: () => ({ set: noop, stop: noop }) },
    fx: { shot: noop, spawn: noop, S: {} },
    arsenal: { current: 'ar', states: { ar: { reloading: false } }, spin: { spin: 0 }, flameT: 0, ads: 0, arcT: 0 },
    gadgets: { lock: { locking: false, locked: false } },
    netSync: { pingField: () => 0 },
  };
  setMatchRules(g, { rp: rules });
  return g;
}

export function makeCam() {
  return {
    position: { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } },
    rotation: { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } },
    fov: 80,
    updateProjectionMatrix: noop,
  };
}

export function makePad(over = {}) {
  const keys = over.keys instanceof Set ? over.keys : new Set(over.keys || []);
  const hits = over.hits instanceof Set ? over.hits : new Set(over.hits || []);
  const vkeys = over.vkeys instanceof Set ? over.vkeys : new Set(over.vkeys || []);
  const inp = {
    keys,
    pressed: hits,
    vkeys,
    touch: !!over.touch,
    moveX: over.moveX || 0,
    moveY: over.moveY || 0,
    mdx: over.mdx || 0,
    mdy: over.mdy || 0,
    btn: over.btn || [false, false, false],
    btnPressed: over.btnPressed || [false, false, false],
    touchHeld: over.touchHeld || { leanL: false, leanR: false, breath: false },
    down(code) {
      if (inp.keys.has(code) || inp.vkeys.has(code)) return true;
      if (!inp.touch) return false;
      if (code === 'KeyW') return inp.moveY > 0.3;
      if (code === 'KeyS') return inp.moveY < -0.3;
      if (code === 'KeyD') return inp.moveX > 0.3;
      if (code === 'KeyA') return inp.moveX < -0.3;
      if (code === 'ShiftLeft') return inp.moveY > 0.93;
      return false;
    },
    hit(code) { return inp.pressed.has(code); },
    setFireLock: noop,
    clearCrouchToggle: noop,
    clearAdsToggle: noop,
  };
  if (over.moveMag !== undefined) inp.moveMag = over.moveMag;
  return inp;
}

function buildScenarioWorld(kind) {
  const floor = { minX: -80, maxX: 80, minY: -2, maxY: 0, minZ: -80, maxZ: 80 };
  if (kind === 'drop25') {
    return [floor, { minX: -5, maxX: 1, minY: 0, maxY: 0.25, minZ: -5, maxZ: 5 }];
  }
  if (kind === 'ledge105') {
    return [floor, { minX: 1, maxX: 4, minY: 0, maxY: 1.05, minZ: -3, maxZ: 3 }];
  }
  if (kind === 'stairs') {
    const f = stairFlight(0, 0, 0, 1, 0, 3, 24, 6.4 / 24, 4 / 24);
    const solids = [floor];
    for (let i = 0; i < 24; i++) {
      solids.push({ minX: i * f.going, maxX: (i + 1) * f.going, minY: 0, maxY: (i + 1) * f.rise, minZ: -1.5, maxZ: 1.5, stair: f });
    }
    return solids;
  }
  if (kind === 'corner') {
    return [floor, { minX: 0, maxX: 4, minY: 0, maxY: 3, minZ: 0, maxZ: 4 }];
  }
  if (kind === 'vault') {
    return [floor, { minX: -1.5, maxX: 1.5, minY: 0, maxY: 1.0, minZ: -2.0, maxZ: -1.7 }];
  }
  if (kind === 'doorway') {
    return [floor, { minX: -2, maxX: 2, minY: 1.28, maxY: 3.0, minZ: -5, maxZ: -2 }];
  }
  if (kind === 'autolean') {
    return [floor, { minX: -2, maxX: 0, minY: 0, maxY: 2.5, minZ: -3.0, maxZ: -2.2 }];
  }
  return [floor];
}

function samplePlayer(p, cam) {
  const b = p.body;
  p.eyePos(pt);
  p.aimDir(dir);
  return [
    b.x, b.y, b.z, b.vx, b.vy, b.vz,
    b.onGround ? 1 : 0, b.h, b.r,
    p.sprinting ? 1 : 0, p.crouching ? 1 : 0, p.sliding ? 1 : 0,
    p.lean, p.vaultPhase, p.stamina.value, p.landSlow, p.ads,
    pt.x, pt.y, pt.z, dir.x, dir.y, dir.z,
    cam.position.x, cam.position.y, cam.position.z, cam.fov,
    p.moveCode(), stateFx(p.game),
  ];
}

function runPlayerTrace(solids, start, yaw, hz, frames, stepFn, { rules = 'standard', settings = DEFAULT_SETTINGS } = {}) {
  const g = makeWorld(solids, rules);
  const p = new Player(g);
  g.player = p;
  p.reset(start[0], start[1], start[2], yaw);
  const cam = makeCam();
  const dt = 1 / hz;
  const rows = [];
  for (let i = 0; i < frames; i++) {
    const { input, st } = stepFn(i, dt, p);
    g.time += dt;
    p.update(dt, input, st || settings);
    p.applyCamera(cam, st || settings, g.time);
    rows.push(samplePlayer(p, cam));
  }
  return { rows, noise: g.noiseLog };
}

function makeFakeBot(solids, start, yaw, path, rules = 'standard') {
  const g = makeWorld(solids, rules);
  const bot = {
    id: 100,
    game: g,
    body: { x: start[0], y: start[1], z: start[2], vx: 0, vy: 0, vz: 0, r: PLAYER.radius, h: PLAYER.height, onGround: true, stair: null, support: null, gradeX: 0, gradeZ: 0 },
    yaw,
    pitch: 0,
    alive: true,
    diff: { ...DIFFICULTY.hard, simple: false },
    crouching: false,
    crouchT: 0,
    crouchEase: null,
    sliding: false,
    slide: 0,
    lean: 0,
    hurtSlow: 0,
    shrinkBody: 1,
    escapeUntil: 0,
    switchCd: 1,
    current: 'ar',
    weapons: { ar: { def: { moveMul: 1, scope: false, auto: true }, reloading: false, ammo: 30, cooldown: 0 } },
    senses: { visible: false, hurtT: 0, passT: 0, suppression: 0, mem: { valid: false } },
    brain: { goal: 'patrol', crouch: false, speed: PLAYER.sprint, coverNode: null, dest: null, relocating: false, ctx: { underFire: false } },
    gun: { react: 0, settleT: 0, burstLeft: 0, burstShot: 0 },
    path,
    pi: 0,
    vaultState: null,
    vaultReadyAt: 0,
  };
  initBotSlide(bot);
  resetBotSlide(bot);
  return bot;
}

function runBotTrace(rules = 'standard') {
  const solids = [
    { minX: -80, maxX: 80, minY: -2, maxY: 0, minZ: -80, maxZ: 80 },
    { minX: 4, maxX: 5, minY: 0, maxY: 0.9, minZ: -2, maxZ: 2 },
  ];
  const path = [{ x: 2, z: 0, h: 0 }, { x: 4.5, z: 0, h: 0.9, jump: true }, { x: 9, z: 0, h: 0 }, { x: 15, z: 0, h: 0 }];
  const bot = makeFakeBot(solids, [0, 0, 0], -Math.PI / 2, path, rules);
  const dt = 1 / 60;
  const rows = [];
  for (let i = 0; i < 180; i++) {
    bot.game.time += dt;
    if (i === 120) { bot.brain.goal = 'cover'; bot.brain.coverNode = { x: 15, z: 0 }; bot.forceSlide = true; }
    moveBot(bot, dt);
    const b = bot.body;
    const v = bot.vaultState;
    rows.push([
      b.x, b.y, b.z, b.vx, b.vy, b.vz,
      b.onGround ? 1 : 0, b.h, bot.crouchT,
      bot.sliding ? 1 : 0, v?.active ? 1 : 0, v?.phase || 0,
      encodeMove(bot.lean || 0, v?.active ? v.phase : 0, v?.active ? 'vault' : ''),
    ]);
  }
  return { rows, noise: bot.game.noiseLog };
}

export const MOVE_SCENARIOS = {
  walkStop: (rules = 'standard') => runPlayerTrace(
    buildScenarioWorld('flat'), [0, 0, 0], 0, 60, 90,
    (i) => ({ input: makePad({ keys: i < 45 ? ['KeyW'] : [] }) }),
    { rules },
  ),
  altDrift100ms: (rules = 'standard') => runPlayerTrace(
    buildScenarioWorld('flat'), [0, 0, 0], 0, 60, 180,
    (i) => ({ input: makePad({ keys: [Math.floor(i / 6) % 2 === 0 ? 'KeyD' : 'KeyA'] }) }),
    { rules },
  ),
  diagWalk: (rules = 'standard') => runPlayerTrace(
    buildScenarioWorld('flat'), [0, 0, 0], 0.4, 60, 60,
    () => ({ input: makePad({ keys: ['KeyW', 'KeyD'] }) }),
    { rules },
  ),
  touchSprint58_59: (rules = 'standard') => runPlayerTrace(
    buildScenarioWorld('flat'), [0, 0, 0], 0, 60, 60,
    (i) => {
      const px = i % 2 === 0 ? 58 : 59;
      const m = Math.max(0, Math.min(1, (px / 62 - 0.08) / 0.92));
      return { input: makePad({ touch: true, moveX: 0, moveY: m, moveMag: m }) };
    },
    { rules },
  ),
  adsWalk: (rules = 'standard') => runPlayerTrace(
    buildScenarioWorld('flat'), [0, 0, 0], 0, 60, 60,
    () => ({ input: makePad({ keys: ['KeyW'], btn: [false, false, true] }) }),
    { rules },
  ),
  drop25_30: (rules = 'standard') => runPlayerTrace(
    buildScenarioWorld('drop25'), [-1, 0.25, 0], -Math.PI / 2, 30, 45,
    (i) => ({ input: makePad({ keys: ['KeyW'], hits: i === 2 ? ['Space'] : [] }) }),
    { rules },
  ),
  drop25_60: (rules = 'standard') => runPlayerTrace(
    buildScenarioWorld('drop25'), [-1, 0.25, 0], -Math.PI / 2, 60, 90,
    (i) => ({ input: makePad({ keys: ['KeyW'], hits: i === 4 ? ['Space'] : [] }) }),
    { rules },
  ),
  drop25_120: (rules = 'standard') => runPlayerTrace(
    buildScenarioWorld('drop25'), [-1, 0.25, 0], -Math.PI / 2, 120, 180,
    (i) => ({ input: makePad({ keys: ['KeyW'], hits: i === 8 ? ['Space'] : [] }) }),
    { rules },
  ),
  airStrafe: (rules = 'standard') => runPlayerTrace(
    buildScenarioWorld('flat'), [0, 0, 0], 0, 60, 100,
    (i) => {
      if (i < 30) return { input: makePad({ keys: ['KeyW', 'ShiftLeft'] }) };
      if (i === 30) return { input: makePad({ keys: ['KeyW', 'ShiftLeft'], hits: ['Space'] }) };
      return { input: makePad({ keys: ['KeyD'] }) };
    },
    { rules },
  ),
  stairsClimb: (rules = 'standard') => runPlayerTrace(
    buildScenarioWorld('stairs'), [-1, 0, 0], -Math.PI / 2, 60, 180,
    () => ({ input: makePad({ keys: ['KeyW'] }) }),
    { rules },
  ),
  corner60: (rules = 'standard') => runPlayerTrace(
    buildScenarioWorld('corner'), [-0.364, 0, -0.360], 0, 60, 30,
    () => ({ input: makePad({ keys: ['KeyS', 'KeyD'] }) }),
    { rules },
  ),
  vaultWall: (rules = 'standard') => runPlayerTrace(
    buildScenarioWorld('vault'), [0, 0, -1.2], 0, 60, 80,
    (i) => ({ input: makePad({ keys: ['KeyW'], hits: i === 2 ? ['Space'] : [] }) }),
    { rules },
  ),
  slideJump: (rules = 'standard') => runPlayerTrace(
    buildScenarioWorld('flat'), [0, 0, 0], 0, 60, 120,
    (i) => {
      if (i < 30) return { input: makePad({ keys: ['KeyW', 'ShiftLeft'] }) };
      if (i === 30) return { input: makePad({ keys: ['KeyW', 'ShiftLeft', 'KeyC'], hits: ['KeyC'] }) };
      if (i === 40) return { input: makePad({ keys: ['KeyW'], hits: ['Space'] }) };
      return { input: makePad({ keys: ['KeyW'] }) };
    },
    { rules },
  ),
  crouchDoorway: (rules = 'standard') => runPlayerTrace(
    buildScenarioWorld('doorway'), [0, 0, 0], 0, 60, 100,
    (i) => ({ input: makePad({ keys: i >= 10 ? ['KeyW', 'KeyC'] : ['KeyW'] }) }),
    { rules },
  ),
  autoLeanCorner: (rules = 'standard') => runPlayerTrace(
    buildScenarioWorld('autolean'), [-0.15, 0, -1.2], 0, 60, 50,
    () => ({ input: makePad({ btn: [false, false, true] }), st: { ...DEFAULT_SETTINGS, autoLean: true } }),
    { rules },
  ),
  botStandard: (rules = 'standard') => runBotTrace(rules),
};

export function runAllMoveScenarios(rules = 'standard') {
  const out = {};
  for (const [k, fn] of Object.entries(MOVE_SCENARIOS)) out[k] = fn(rules);
  return out;
}
