// The player's vault / mantle. src/move_vault.js holds the detector, the path and the reducer; this wires
// them to the game: jump pressed while moving toward a vaultable obstacle starts the move (or, with
// MOVE.autoVault, sprinting into one does), and the move then owns the body until it ends. The capsule is
// placed on the path, the weapon comes down, firing and aiming are locked, and the landing the detector
// chose is checked again against the real collision world, so a move never ends inside geometry or off the
// map; when no plan survives that, the press is an ordinary jump.
import { PLAYER, NOISE } from './config.js';
import { VAULT, createVault, detectVault, vaultPoint, vaultReady, vaultStart, vaultStep } from './move_vault.js';
import { MOVE } from './config_move.js';

const _hit = {};

/**
 * The collision interface src/move_vault.js asks for, answered by the game's own Physics: a ray cast that
 * returns the distance to the first solid (maxDist when nothing is hit, as physics.raycast fills hit.t) and
 * a box overlap test. Nothing here rewrites the collision code; it only adapts the two calls.
 * @param {import('./physics.js').Physics} physics
 * @returns {{ raycast: (ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, max: number) => number,
 *   boxFree: (x: number, y: number, z: number, r: number, h: number) => boolean }}
 */
export function makeVaultQuery(physics) {
  return {
    raycast: (ox, oy, oz, dx, dy, dz, max) => { physics.raycast(ox, oy, oz, dx, dy, dz, max, _hit); return _hit.t; },
    boxFree: (x, y, z, r, h) => physics.boxFree(x, y, z, r, h),
  };
}

/**
 * The same query for whatever Physics the game holds when it is called. The game builds a new Physics
 * with every map (src/main.js), so a query made once must not keep the first one.
 * @param {() => import('./physics.js').Physics} getPhysics
 * @returns {ReturnType<typeof makeVaultQuery>}
 */
export function makeLiveVaultQuery(getPhysics) {
  return {
    raycast: (ox, oy, oz, dx, dy, dz, max) => { getPhysics().raycast(ox, oy, oz, dx, dy, dz, max, _hit); return _hit.t; },
    boxFree: (x, y, z, r, h) => getPhysics().boxFree(x, y, z, r, h),
  };
}

/**
 * Is every sample of the plan's path free? The detector checks the face, the top, the middle of the flat
 * part and the landing, but not what stands in between: a kerb in front of the obstacle (the feet have
 * not risen over it yet) or a railing between the obstacle and the landing (the feet come down through
 * it) both pass it, and the reducer would then stop the move half way, in the air. The capsule is wider
 * than the gap between the samples, so a thin collider cannot hide between two of them.
 * @param {import('./move_vault.js').VaultPlan} plan a plan from detectVault
 * @param {ReturnType<typeof makeVaultQuery>} query
 * @returns {boolean}
 */
export function pathFree(plan, query) {
  const n = MOVE.pathSteps;
  for (let i = 1; i <= n; i++) {
    const p = vaultPoint(plan, i / n);
    if (!query.boxFree(p.x, p.y + VAULT.footEps, p.z, plan.radius, i === n ? VAULT.standH : VAULT.bodyH)) return false;
  }
  return true;
}

/** Is the plan's landing free for a standing player and inside the map? (the detector checks the first) */
export function landingOk(plan, physics, radius, bounds) {
  const e = plan.end;
  if (!physics.boxFree(e.x, e.y + VAULT.footEps, e.z, radius, PLAYER.height)) return false;
  return !bounds || (e.x >= bounds.minX && e.x <= bounds.maxX && e.z >= bounds.minZ && e.z <= bounds.maxZ);
}

export class VaultCtl {
  constructor(player) {
    this.p = player;
    this.s = createVault();
    this.query = makeLiveVaultQuery(() => player.game.physics); // the game swaps its Physics with every map
    this.plan = null;       // the plan of the move that runs / ran last (the reducer drops it when it stops)
    this.refused = '';      // why the last request did not become a move: a detector reason, 'landing', 'path', 'stamina' or ''
    this.hintT = 0; this.autoT = 0;
  }

  get state() { return this.s; }
  get active() { return this.s.active; }

  reset() { this.s = createVault(); this.plan = null; this.refused = ''; this.hintT = 0; this.autoT = 0; }

  /**
   * One frame: start a move when asked and possible, run the reducer, place the body.
   * @param {import('./input.js').Input} input
   * @param {number} dt frame time, s
   * @returns {import('./move_vault.js').VaultState} the state after this frame
   */
  update(input, dt) {
    const p = this.p;
    this.autoT -= dt;
    let s = this.s;
    if (!s.active && vaultReady(s) && this._asked(input)) {
      const plan = detectVault(p.body, p.yaw, p.body, this.query);
      const why = !plan.ok ? plan.reason
        : !input.hit('Space') && plan.kind !== 'vault' ? 'manual-mantle'
        : !landingOk(plan, p.game.physics, p.body.r, p.game.map && p.game.map.bounds) ? 'landing'
          : !pathFree(plan, this.query) ? 'path'
          : !input.hit('Space') && p.game.physics.walkablePath(p.body, plan, PLAYER.stepHeight) ? 'walkable' : '';
      this.refused = why || (p.stamina.spend(plan.kind === 'mantle' ? MOVE.mantleCost : MOVE.vaultCost) ? '' : 'stamina');
      if (!this.refused) {
        s = vaultStart(s, plan);
        this.plan = plan;
        this._begin();
      }
    }
    const running = s.active;
    s = vaultStep(s, { query: this.query, cancel: !p.alive || p.frozen, abort: !!input.hit && input.hit('KeyC') }, dt);
    this.s = s;
    if (s.active) this._follow(s);
    else if (running) this._handBack(s);
    this._hint(input, dt);
    return s;
  }

  // jump pressed near an obstacle, or (optionally) sprinting into one
  _asked(input) {
    const p = this.p, b = p.body;
    if (p.pilotLocked || p.stunT > 0 || p.frozen || !p.alive || p.sliding || !b.onGround) return false;
    if (input.hit('Space')) return true;
    if (!(p.game.settings?.autoVault ?? MOVE.autoVault) || !p.sprinting || this.autoT > 0 ||
        Math.hypot(b.vx, b.vz) < MOVE.autoVaultSpeed) return false;
    this.autoT = MOVE.autoVaultEvery;
    return true;
  }

  _begin() {
    const p = this.p, b = p.body;
    p.jumpBuf = 0; p.coyote = 0;      // this press was the move, not a jump
    b.vx = b.vy = b.vz = 0;
    p.game.audio.jump();
  }

  // the move owns the body while it runs: the capsule rides the path, the weapon comes down
  _follow(s) {
    const p = this.p, b = p.body, v = s.pos;
    b.x = v.x; b.y = v.y; b.z = v.z; b.vx = b.vy = b.vz = 0; b.onGround = false;
    p.jumpBuf = 0;
    p.landDipGoal = Math.max(p.landDipGoal || 0, s.camDip);
    p.moveRoll = s.camRoll;
    p.moveLow = s.weaponLow;
  }

  // the move stopped: take its last validated position, then give the body back to the physics
  _handBack(s) {
    const p = this.p, b = p.body, v = s.pos, done = s.ended === 'done', plan = this.plan;
    if (v) { b.x = v.x; b.y = v.y; b.z = v.z; }
    b.vx = b.vy = b.vz = 0;
    b.onGround = done;                // a landing stands on its floor; an abort or a blocked path drops
    if (done && plan && plan.kind === 'vault') { b.vx = plan.dirX * MOVE.exitSpeed; b.vz = plan.dirZ * MOVE.exitSpeed; }
    p.moveRoll = 0; p.moveLow = 0;
    if (!done) return;
    p.landDipGoal = Math.max(p.landDipGoal || 0, MOVE.landDip);
    p.game.audio.land(MOVE.landNoise);
    p.game.noise(b.x, b.y, b.z, NOISE.land, p.game.myId);
  }

  // touch: light the JUMP button while a plan exists (a few times a second; the detector is not free)
  _hint(input, dt) {
    if (!input.touch || typeof input.setVaultHint !== 'function') return;
    this.hintT -= dt;
    if (this.hintT > 0) return;
    this.hintT = MOVE.hintEvery;
    const p = this.p, b = p.body;
    const plan = this.s.active || p.frozen || !b.onGround ? null : detectVault(b, p.yaw, b, this.query);
    input.setVaultHint(!!plan && plan.ok && landingOk(plan, p.game.physics, b.r, p.game.map && p.game.map.bounds) && pathFree(plan, this.query));
  }
}
