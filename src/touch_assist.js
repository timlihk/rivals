import { Vector3 } from 'three';
import { MOBILE as M } from './config_touch.js';
import { hostForbidsAssist } from './access_ban.js';

const A = M.assist;
const limit = (v, r) => Math.max(-r, Math.min(r, v));
export function assistWeight(strength, distance, speed, unstable) {
  return (
    (strength === 'medium' ? 1 : strength === 'low' ? 0.5 : 0) *
    Math.max(0, 1 - distance / A.range) *
    Math.max(0, 1 - speed / A.speedFade) *
    (unstable ? A.mobileFade : 1)
  );
}
export function dwell(state, id, weapon, dt, required) {
  if (!id || state.id !== id || state.weapon !== weapon) state.time = 0;
  else state.time += Math.min(A.maxDt, dt);
  state.id = id;
  state.weapon = weapon;
  return !!id && state.time >= required;
}
// The pose may lean or fold while the collider stays upright. Aiming at the
// rendered torso lets the single hit test and the player's reticle agree.
function torsoCenter(ent, out) {
  const parts = ent.model?.parts;
  if (parts) for (let i = 0; i < parts.length; i++) {
    const part = parts[i];
    if (part.parent?.name === 'Bip01_Spine1') return out.setFromMatrixPosition(part.matrixWorld);
  }
  return ent.chest(out);
}
export function smokeBetween(g, o, v, end) {
  const batch = g.fx.particles.normal;
  for (let i = 0; i < batch.n; i++) {
    const p = batch.parts[i];
    if (p.tile !== A.smokeTile) continue;
    const x = p.x - o.x,
      y = p.y - o.y,
      z = p.z - o.z;
    const t = Math.max(0, Math.min(end, x * v.x + y * v.y + z * v.z));
    const radius = Math.max(p.size0, p.size1) * 0.5;
    if ((x - v.x * t) ** 2 + (y - v.y * t) ** 2 + (z - v.z * t) ** 2 < radius * radius) return true;
  }
  const atmos = g.weather?.atmos;
  if (atmos?.smoke?.visible) {
    const positions = atmos.smoke.geometry.attributes.aEmit.array,
      u = atmos.smokeU;
    const life = u.uLife1.value,
      drift = life * 0.35 + life * life * 0.045;
    const wind = u.uWindV.value,
      width = u.uSize1.value + life * 0.12;
    for (let i = 0; i < atmos.emitters; i++) {
      const n = i * 4,
        x = positions[n],
        y = positions[n + 1],
        z = positions[n + 2];
      let lo = 0,
        hi = end;
      for (let axis = 0; axis < 3; axis++) {
        const origin = axis === 0 ? o.x : axis === 1 ? o.y : o.z,
          dir = axis === 0 ? v.x : axis === 1 ? v.y : v.z;
        const start = axis === 0 ? x : axis === 1 ? y : z;
        const span = axis === 0 ? wind.x * drift : axis === 1 ? u.uRise.value * life * 1.3 : wind.y * drift;
        const min = start + Math.min(0, span) - width,
          max = start + Math.max(0, span) + width;
        if (Math.abs(dir) < 1e-8) {
          if (origin < min || origin > max) {
            hi = -1;
            break;
          }
        } else {
          const a = (min - origin) / dir,
            b = (max - origin) / dir;
          lo = Math.max(lo, Math.min(a, b));
          hi = Math.min(hi, Math.max(a, b));
        }
      }
      if (lo <= hi) return true;
    }
  }
  return false;
}

// Install on this touch player's arsenal only. Sample after player movement,
// before weapon input. The same validated segment feeds all three assists.
export function attachAssist(g, input, p, room) {
  const ar = g.arsenal,
    update = ar.update,
    cone = ar._cone;
  const eye = new Vector3(),
    aim = new Vector3(),
    chest = new Vector3(),
    point = new Vector3(),
    ray = new Vector3(),
    lastChest = new Vector3();
  const hit = { point: new Vector3(), candidate: { point: new Vector3() } },
    wall = {},
    candidates = [];
  const clock = { id: 0, weapon: '', time: 0 };
  let lastShotId = 0, lastShotWeapon = '', lastShotTime = -Infinity;
  let tracked = null,
    missedHip = null,
    magnet = 0,
    dwelling = false,
    corrected = false,
    automatic = false,
    pulling = false;
  // Bullets are pooled. Mark only assisted launches, clearing the mark every
  // time a slot is reused. A moving head can enter the flight path after launch.
  const flight = g.ballistics,
    take = flight._take,
    impact = flight._hit;
  flight._take = function () {
    const b = take.call(this);
    b.touchAssisted = corrected || automatic || pulling;
    corrected = false;
    return b;
  };
  flight._hit = function (b, h, dx, dz) {
    if (b.touchAssisted && (b.pens || !g.roster.hostile(b.owner, h.c.id, false))) {
      b.on = false;
      return;
    }
    if (b.touchAssisted && h.zone === 'head') h.zone = 'body';
    return impact.call(this, b, h, dx, dz);
  };
  ar._cone = function (dir, spread, out) {
    cone.call(this, dir, spread, out);
    corrected = !!magnet && out.distanceToSquared(ray) <= magnet * magnet;
    if (corrected) out.copy(ray);
    return out;
  };
  function sample(dt, player, preset, previousTarget) {
    const id = ar.current,
      auto = M.auto[id];
    if (!auto && id !== 'sniper' && id !== 'm82' && id !== 'qbu203') return false;
    const assisted = preset === 'assisted';
    const radius = assisted ? A.assistedNear : A.near;
    const hip = assisted && p.auto && auto && !input.btn[0] && !input.btn[2] && !input.adsOn && !ar.ads;
    player.eyePos(eye);
    player.aimDir(aim);
    let count = 0;
    for (let j = 0; j < g.roster.list.length; j++) {
      const c = g.roster.list[j];
      if (!c.ent?.alive || !g.roster.hostile(g.myId, c.id, false) || c.ent.protectedUntil > g.time) continue;
      (assisted ? torsoCenter(c.ent, chest) : c.ent.chest(chest)).sub(eye);
      const t = chest.dot(aim);
      if (t <= 0 || t > A.range) continue;
      const x = aim.x * t - chest.x,
        y = aim.y * t - chest.y,
        z = aim.z * t - chest.z;
      const lateral = Math.hypot(x, z),
        k = lateral > A.bodyWidth ? A.bodyWidth / lateral : 1;
      const cy = limit(y, A.bodyHeight);
      const error = Math.hypot(x * (1 - k), y - cy, z * (1 - k)) / t;
      if (error > radius) continue;
      const cand = candidates[count] || (candidates[count] = {
        c: null, error: 0, distance: 0, direct: false, order: 0,
        px: 0, py: 0, pz: 0, rx: 0, ry: 0, rz: 0,
      });
      cand.c = c;
      cand.error = error;
      cand.distance = t;
      cand.order = j;
      // Shoulders, arms and the lower torso can intersect the reticle outside
      // the small magnetism box. Only the actual hit volume can start the dwell.
      cand.direct = hip && t <= auto[0] && lateral <= A.hipWidth && Math.abs(y) <= A.hipHeight;
      cand.px = chest.x + eye.x;
      cand.py = chest.y + eye.y;
      cand.pz = chest.z + eye.z;
      ray.set(chest.x + x * k, chest.y + cy, chest.z + z * k).normalize();
      cand.rx = ray.x;
      cand.ry = ray.y;
      cand.rz = ray.z;
      count++;
    }
    if (!count) return false;
    for (let i = 1; i < count; i++) {
      const cur = candidates[i];
      let j = i - 1;
      while (j >= 0) {
        const prev = candidates[j];
        if (
          prev.error < cur.error ||
          (prev.error === cur.error &&
            (prev.distance < cur.distance || (prev.distance === cur.distance && prev.order < cur.order)))
        ) break;
        candidates[j + 1] = prev;
        j--;
      }
      candidates[j + 1] = cur;
    }
    let best = radius,
      target = null,
      distance = 0,
      direct = false,
      nextMissed = null;
    for (let i = 0; i < count; i++) {
      const cand = candidates[i];
      const candDirect = cand.direct && missedHip !== cand.c;
      point.set(cand.px, cand.py, cand.pz);
      // A hand-aimed shot passing near the head keeps its natural trajectory.
      // It must pass the actual reticle ray before any correction is considered.
      const highManual = input.btn[0] && aim.y * cand.distance > point.y - eye.y + A.bodyHeight;
      if (candDirect || highManual) ray.copy(aim);
      else if (cand.error > A.magnet || (assisted && !cand.error)) ray.copy(point).sub(eye).normalize();
      else ray.set(cand.rx, cand.ry, cand.rz);
      const reach = cand.distance + 1;
      const h = g.roster.rayHit(g.myId, eye.x, eye.y, eye.z, ray.x, ray.y, ray.z, reach, true, hit);
      if (!nextMissed && candDirect && (!h || h.c !== cand.c)) nextMissed = cand.c;
      if (
        !h ||
        h.c !== cand.c ||
        (h.zone !== 'body' && h.zone !== 'limb') ||
        g.physics.raycast(eye.x, eye.y, eye.z, ray.x, ray.y, ray.z, h.t, null, true) ||
        g.destruct?.firstPane(eye.x, eye.y, eye.z, ray.x, ray.y, ray.z, h.t, wall, null) ||
        smokeBetween(g, eye, ray, h.t)
      )
        continue;
      best = cand.error;
      distance = cand.distance;
      target = cand.c;
      direct = candDirect;
      missedHip = null;
      break;
    }
    if (!target) {
      missedHip = nextMissed;
      return false;
    }
    const b = target.ent.body;
    const weight = assistWeight(
      p.strength,
      distance,
      Math.hypot(b.vx || 0, b.vz || 0),
      player.sprinting || !player.body.onGround
    );
    const near = 1 - best / radius;
    const following = preset === 'assisted' && previousTarget === target.ent;
    const travelYaw = following ? Math.atan2(point.x - eye.x, point.z - eye.z)
      - Math.atan2(lastChest.x - eye.x, lastChest.z - eye.z) : 0;
    tracked = target.ent;
    lastChest.copy(point);
    input.touchSlow = direct ? 1 - A.onTargetSlowdown * Math.sqrt(weight) : 1 - (preset === 'assisted' ? A.assistedSlowdown : A.slowdown) * weight * near;
    magnet =
      best <= A.magnet * weight * (ar.ads ? A.scoped : 1)
        ? A.magnet * weight * (ar.ads ? A.scoped : 1)
        : 0;
    if (preset === 'assisted' && (input.moveX || input.moveY || input.mdx || input.mdy)) {
      const step = A.pull * Math.min(dt, A.maxDt) * weight * near;
      // Only steer toward the verified portion of the body, including at a corner.
      const yaw = Math.atan2(-ray.x, -ray.z) - Math.atan2(-aim.x, -aim.z) +
        Math.atan2(Math.sin(travelYaw), Math.cos(travelYaw)) * weight;
      const pitch = Math.asin(ray.y) - Math.asin(aim.y);
      const dy = Math.atan2(Math.sin(yaw), Math.cos(yaw)),
        mag = Math.hypot(dy, pitch);
      const k = mag ? Math.min(1, step / mag) : 0;
      pulling = k > 0 && mag > 1e-8;
      player.yaw += dy * k;
      player.pitch += pitch * k;
    }
    const eligibility = assistWeight(
      'medium',
      distance,
      Math.hypot(b.vx || 0, b.vz || 0),
      player.sprinting || !player.body.onGround
    );
    const eligible =
      eligibility > 0 &&
      preset === 'assisted' &&
      p.auto &&
      direct &&
      auto &&
      distance <= auto[0] &&
      !input.adsOn &&
      !ar.ads;
    dwelling = !!eligible;
    // A brief recoil displacement interrupts firing immediately. Reacquiring
    // the same visible opponent during the burst needs a shorter confirmation.
    const age = g.time - lastShotTime;
    const continuing = age >= 0 && age <= A.reacquireTime && target.id === lastShotId && id === lastShotWeapon;
    return eligible && dwell(clock, target.id, id, dt, continuing ? A.reacquireDwell : auto[1]);
  }
  ar.update = function (dt, i, player, canAct) {
    magnet = 0;
    pulling = false;
    input.touchSlow = 1;
    const preset = room.local(),
      st = this.states[this.current];
    const active =
      canAct &&
      !hostForbidsAssist(g) &&
      input.touchPointer &&
      input.touchOn &&
      !input.locked &&
      !g.paused &&
      g.state === 'live' &&
      !document.hidden &&
      !input._fireLock &&
      !player.pilotLocked && !player.vaulter?.active && !(player.stunT > 0) &&
      !st.reloading &&
      !this.switchDir &&
      !this.throwT &&
      !i.hit('KeyR') &&
      !i.hit('swap');
    const previousTarget = tracked;
    tracked = null;
    dwelling = false;
    const shoot = active && preset !== 'pro' && preset !== 'mouse' && sample(dt, player, preset, previousTarget);
    if (!dwelling) clock.id = 0;
    update.call(this, dt, i, player, canAct);
    if (
      shoot &&
      !i.btn[0] &&
      !i.btnPressed[0] &&
      !this.switchDir &&
      !st.reloading &&
      st.ammo > 0 &&
      player.alive &&
      this.current === clock.weapon
    ) {
      automatic = true;
      try {
        if (this.tryFire(player)) {
          lastShotId = clock.id;
          lastShotWeapon = clock.weapon;
          lastShotTime = g.time;
        }
      } finally {
        automatic = false;
      }
    }
    magnet = 0;
    pulling = false;
  };
}
