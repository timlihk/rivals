// Physical blast impulse for living actors (owner-authoritative) and local camera shake.
// Every client runs blast() at the same detonation point (boom / pboom / stkb); each client
// applies the horizontal stagger knock ONLY to combatants it owns (roster.isMine), so the
// resulting motion stays synced through the ordinary st / S state streams and resets cleanly.
import * as THREE from 'three';
import { EFFECTS, clamp } from './config.js';
import { COMBAT as C, BLAST } from './config_combat.js';
import { sampleBurst } from './frag_exposure.js';
import { teamHeld } from './team_countdown.js';

const _o = new THREE.Vector3(), _v = new THREE.Vector3(), _burst = {};

export function blastCameraShake(game, pos, o) {
  const p = game.player;
  if (!p || !p.body) return;
  const b = p.body;
  const near = o.big ? EFFECTS.shakeNear : o.frag ? BLAST.fragShake : EFFECTS.shakeSmall;
  const dist = Math.hypot(pos.x - b.x, pos.y - b.y, pos.z - b.z);
  const f = clamp(1 - dist / EFFECTS.shakeFar, 0, 1);
  if (f <= 0) return;
  const oy = pos.y + BLAST.originLift;
  const eyeY = typeof p.eyeY === 'function' ? b.y + p.eyeY() : b.y + 1.4;
  const clear = !game.physics?.los || game.physics.los(pos.x, oy, pos.z, b.x, eyeY, b.z);
  const amt = near * f * (clear ? 1 : BLAST.shakeCoverMul);
  p.shake = Math.min(EFFECTS.shakeMax, (p.shake || 0) + amt);
}

export function blastActorImpulse(game, pos, o) {
  if (game.state !== 'live' || teamHeld(game)) return;
  const R = game.roster, phys = game.physics;
  if (!R || !R.list || !phys) return;
  const oy = pos.y + BLAST.originLift;
  _o.set(pos.x, oy, pos.z);
  const core = o.frag ? C.core : 0;
  const baseSpeed = o.big ? BLAST.actorSpeedBig : BLAST.actorSpeedSmall;
  const bounds = game.map?.bounds;

  for (const c of R.list) {
    if (!R.isMine(c.id)) continue;
    const e = c.ent;
    if (!e || !e.alive || !e.body) continue;
    if (e.protectedUntil > game.time || e.vaulter?.active || e.vaultState?.active) continue;
    const b = e.body;
    const chest = typeof e.chest === 'function' ? e.chest(_v) : _v.set(b.x, b.y + 1.2, b.z);
    sampleBurst(phys, _o, chest, b, o.radius, _burst, game.fx?.water, core);
    const exp = Math.max(_burst.damage, _burst.pressure);
    if (exp < BLAST.actorMinExposure) continue;

    let dx = b.x - pos.x, dz = b.z - pos.z;
    let hl = Math.hypot(dx, dz);
    if (hl < 1e-4) { dx = -Math.sin(e.yaw || 0); dz = -Math.cos(e.yaw || 0); hl = 1; }
    let ux = dx / hl, uz = dz / hl;

    // Never push outward across a map boundary margin
    if (bounds) {
      const m = BLAST.actorBoundMargin;
      if ((ux < 0 && b.x <= bounds.minX + m) || (ux > 0 && b.x >= bounds.maxX - m)) ux = 0;
      if ((uz < 0 && b.z <= bounds.minZ + m) || (uz > 0 && b.z >= bounds.maxZ - m)) uz = 0;
      const ul = Math.hypot(ux, uz);
      if (ul < 1e-4) continue;
      ux /= ul; uz /= ul;
    }

    let speed = baseSpeed * exp * (c.id === o.owner ? BLAST.actorSelfMul : 1);

    // Ledge-drop guard: if standing near an open drop (e.g. Pier edge, Bridge rail), clamp knock so we stagger in place
    if (b.onGround && typeof phys.raycast === 'function') {
      const px = b.x + ux * BLAST.actorLedgeProbe;
      const pz = b.z + uz * BLAST.actorLedgeProbe;
      if (!phys.raycast(px, b.y + 0.3, pz, 0, -1, 0, BLAST.actorLedgeDrop + 0.3)) {
        speed *= BLAST.actorLedgeScale;
      }
    }

    const vx0 = Number.isFinite(b.vx) ? b.vx : 0;
    const vz0 = Number.isFinite(b.vz) ? b.vz : 0;
    const curSp = Math.hypot(vx0, vz0);
    const cap = Math.max(curSp, BLAST.actorMaxTotalSpeed);
    let nx = vx0 + ux * speed, nz = vz0 + uz * speed;
    const nSp = Math.hypot(nx, nz);
    if (nSp > cap) { const k = cap / nSp; nx *= k; nz *= k; }
    b.vx = nx; b.vz = nz;
    e.hurtSlow = Math.max(e.hurtSlow || 0, BLAST.actorStaggerSlow * exp);
    e._blastKnockedAt = game.time;
    if (c.kind === 'bot' && e.model?.hit) {
      e.model.hit('body', null, ux, uz, Math.max(BLAST.actorStaggerMinDmg, (o.dmg || 100) * exp), true);
    }
  }
}

export function blastRagdolls(game, pos, o) {
  const R = game.roster;
  if (!R || !R.list || !pos) return;
  const r = o.radius * BLAST.ragdollRadiusMul;
  const power = o.big ? BLAST.ragdollBigPower : BLAST.ragdollSmallPower;
  const t = game.time || 0;
  for (const c of R.list) {
    const e = c.ent;
    if (!e) continue;
    if (e.alive && e.body) {
      const d = Math.hypot(e.body.x - pos.x, e.body.y - pos.y, e.body.z - pos.z);
      if (d < r) {
        const bl = e._lastBlast || (e._lastBlast = { x: 0, y: 0, z: 0, radius: 0, big: false, t: -9 });
        bl.x = pos.x; bl.y = pos.y; bl.z = pos.z; bl.radius = o.radius; bl.big = !!o.big; bl.t = t;
      }
      continue;
    }
    if (!e.alive && e.model?.blast) {
      e.model.blast(pos, r, power, game.physics);
    }
  }
}
