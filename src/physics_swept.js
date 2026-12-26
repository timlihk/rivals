// Natural movement physics integration (Tier R, zero per-frame allocations).
// Item 10: consistent 120 Hz-substepped Velocity-Verlet vertical integration, 22 cm air lip assist,
// and lip-step impact accounting.
// Item 12: swept 2D AABB horizontal contact resolution with deterministic corner tie-breaking.
import { GROUND, MV } from './config_move.js';
import { followHeightInto, slideSteep } from './ground_follow.js';
import { eyeStep, leadTarget, surfaceSmooth } from './eye_follow.js';

const EPS = 0.001;
const SWEEP_PAD = 1e-4; // m

function tryStepUpAt(phys, body, testX, testZ, subStep, wasGrounded, vyBeforeHoriz) {
  const mv = phys.mv, r = body.r, h = body.h;
  const o = phys._o || (phys._o = {});
  mv[MV.OV_X] = testX; mv[MV.OV_Y] = body.y; mv[MV.OV_Z] = testZ; mv[MV.OV_R] = r; mv[MV.OV_H] = h;
  if (!phys._overlapAt(o)) return false;
  const rise = o.maxTop - body.y;
  if (!(rise > 0 && rise <= subStep)) return false;
  mv[MV.OV_Y] = o.maxTop + EPS;
  if (phys._overlapAt()) return false;
  body.x = testX;
  body.z = testZ;
  body.y = o.maxTop + EPS;
  body.stepped += rise;
  if (body.vy <= 0) {
    if (!wasGrounded && vyBeforeHoriz < -3) body.landSpeed = Math.max(body.landSpeed, -vyBeforeHoriz);
    body.onGround = true;
    body.vy = 0;
  }
  return true;
}

function moveHorizontalSwept(phys, body, dx, dz, subStep, wasGrounded, vyBeforeHoriz) {
  if (dx === 0 && dz === 0) return;
  const solids = phys.solids, r = body.r, h = body.h;
  let remX = dx, remZ = dz;

  for (let iter = 0; iter < 3; iter++) {
    if (Math.abs(remX) < 1e-9 && Math.abs(remZ) < 1e-9) break;
    const bx = body.x, by = body.y, bz = body.z, top = by + h;
    let bestT = 1.000001, bestSolid = null, hitX = false, hitZ = false, bestNx = 0, bestNz = 0;

    // Only the hulls the swept footprint can reach (src/physics_index.js), in the list's order. A hull the
    // loop below does not skip is crossed at some t in [0, bestT], so it overlaps the box around the
    // whole sweep; SWEEP_PAD covers the rounding of that argument.
    const ex = bx + remX * bestT, ez = bz + remZ * bestT;
    const qx0 = Math.min(bx, ex) - r - SWEEP_PAD, qx1 = Math.max(bx, ex) + r + SWEEP_PAD;
    const qz0 = Math.min(bz, ez) - r - SWEEP_PAD, qz1 = Math.max(bz, ez) + r + SWEEP_PAD;
    const near = phys._near(qx0, qz0, qx1, qz1);
    const list = near < 0 ? null : phys._ix.out, xz = list && phys._ix.xz, count = list ? near : solids.length;
    for (let k = 0; k < count; k++) {
      let i = k;
      if (list) { i = list[k]; const o = i * 4; if (qx1 < xz[o] || qx0 > xz[o + 1] || qz1 < xz[o + 2] || qz0 > xz[o + 3]) continue; }
      const c = solids[i];
      if (top <= c.minY || by >= c.maxY) continue;
      const ex0 = c.minX - r, ex1 = c.maxX + r;
      const ez0 = c.minZ - r, ez1 = c.maxZ + r;

      let tx0, tx1, nx = 0;
      if (Math.abs(remX) < 1e-12) {
        if (bx <= ex0 || bx >= ex1) continue;
        tx0 = -Infinity; tx1 = Infinity;
      } else {
        if ((bx <= ex0 && remX <= 0) || (bx >= ex1 && remX >= 0)) continue;
        const inv = 1 / remX;
        let a = (ex0 - bx) * inv, b = (ex1 - bx) * inv, sx = -1;
        if (a > b) { const t = a; a = b; b = t; sx = 1; }
        tx0 = a; tx1 = b; nx = sx;
      }

      let tz0, tz1, nz = 0;
      if (Math.abs(remZ) < 1e-12) {
        if (bz <= ez0 || bz >= ez1) continue;
        tz0 = -Infinity; tz1 = Infinity;
      } else {
        if ((bz <= ez0 && remZ <= 0) || (bz >= ez1 && remZ >= 0)) continue;
        const inv = 1 / remZ;
        let a = (ez0 - bz) * inv, b = (ez1 - bz) * inv, sz = -1;
        if (a > b) { const t = a; a = b; b = t; sz = 1; }
        tz0 = a; tz1 = b; nz = sz;
      }

      const tEnter = Math.max(tx0, tz0);
      const tExit = Math.min(tx1, tz1);
      if (tEnter > tExit || tExit <= 0 || tEnter >= bestT) continue;

      if (tEnter >= -1e-7) {
        const tHit = Math.max(0, tEnter);
        if (tHit >= bestT) continue;
        let hX = false, hZ = false;
        if (Math.abs(tx0 - tz0) <= 1e-6 && tx0 > -Infinity && tz0 > -Infinity) {
          if (Math.abs(remX) > Math.abs(remZ)) hZ = true;
          else hX = true;
        } else if (tx0 > tz0) {
          hX = true;
        } else {
          hZ = true;
        }
        bestT = tHit; bestSolid = c; hitX = hX; hitZ = hZ; bestNx = nx; bestNz = nz;
      } else if (bx > ex0 + 1e-7 && bx < ex1 - 1e-7 && bz > ez0 + 1e-7 && bz < ez1 - 1e-7) {
        const px0 = bx - ex0, px1 = ex1 - bx, pz0 = bz - ez0, pz1 = ez1 - bz;
        const penX = Math.min(px0, px1), penZ = Math.min(pz0, pz1);
        bestT = 0; bestSolid = c;
        if (penX <= penZ) {
          hitX = true; hitZ = false; bestNx = px0 <= px1 ? -1 : 1; bestNz = 0;
        } else {
          hitX = false; hitZ = true; bestNx = 0; bestNz = pz0 <= pz1 ? -1 : 1;
        }
      }
    }

    if (!bestSolid) {
      body.x += remX;
      body.z += remZ;
      break;
    }

    if (subStep > 0 && body.vy <= GROUND.airStep) {
      const advT = Math.min(1, bestT + 0.05);
      if (tryStepUpAt(phys, body, body.x + remX * advT, body.z + remZ * advT, subStep, wasGrounded, vyBeforeHoriz)) {
        remX *= (1 - advT);
        remZ *= (1 - advT);
        continue;
      }
    }

    if (bestT > 0) {
      body.x += remX * bestT;
      body.z += remZ * bestT;
    }
    if (hitX) {
      body.x = bestNx < 0 ? bestSolid.minX - r - EPS : bestSolid.maxX + r + EPS;
      body.vx = 0;
      remX = 0;
    } else {
      remX *= (1 - bestT);
    }
    if (hitZ) {
      body.z = bestNz < 0 ? bestSolid.minZ - r - EPS : bestSolid.maxZ + r + EPS;
      body.vz = 0;
      remZ = 0;
    } else {
      remZ *= (1 - bestT);
    }
    body.hitWall = true;
  }
}

function stepVerticalVerlet(phys, body, gravity, h) {
  const mv = phys.mv;
  const o = phys._o || (phys._o = {});
  const vyStart = body.vy;
  const vyHalf = vyStart - 0.5 * gravity * h;
  const yBefore = body.y;
  const dy = vyHalf * h;
  const wasOnGround = body.onGround;

  if (dy === 0) {
    mv[MV.OV_X] = body.x; mv[MV.OV_Y] = body.y - 0.02; mv[MV.OV_Z] = body.z; mv[MV.OV_R] = body.r; mv[MV.OV_H] = body.h;
    if (phys._overlapAt(o) && o.maxTop >= body.y - 0.03) {
      body.onGround = true;
      body.vy = 0;
      return;
    }
    body.onGround = false;
    body.vy = vyStart - gravity * h;
    return;
  }

  body.y = yBefore + dy;
  mv[MV.OV_X] = body.x; mv[MV.OV_Y] = body.y; mv[MV.OV_Z] = body.z; mv[MV.OV_R] = body.r; mv[MV.OV_H] = body.h;
  if (!phys._overlapAt(o)) {
    if (dy < 0) body.onGround = false;
    body.vy = vyStart - gravity * h;
    return;
  }

  if (dy <= 0) {
    body.y = o.maxTop;
    const drop = Math.max(0, yBefore - o.maxTop);
    const impact = Math.sqrt(Math.max(0, vyStart * vyStart + 2 * gravity * drop));
    if (!wasOnGround && impact > 3) body.landSpeed = Math.max(body.landSpeed, impact);
    body.vy = 0;
    body.onGround = true;
  } else {
    body.y = o.minBot - body.h - EPS;
    body.vy = 0;
  }
}

export function moveNaturalCore(phys, body, dt, stepHeight, gravity, airStepHeight, groundView = null) {
  const mv = phys.mv;
  mv[MV.DT] = dt;
  mv[MV.STEP] = stepHeight;
  if (stepHeight > 0) slideSteep(body, mv);

  const gravSteps = Math.ceil(dt * GROUND.sampleHz - 1e-9);
  const sp = Math.max(Math.abs(body.vx), Math.abs(body.vy) + gravity * dt, Math.abs(body.vz)) * dt;
  const steps = Math.min(12, Math.max(1, gravSteps, Math.ceil(sp / 0.18)));
  const h = dt / steps;

  if (body.vy > 0) body.onGround = false;
  body.hitWall = false;
  body.landSpeed = 0;
  body.stepped = 0;

  for (let s = 0; s < steps; s++) {
    const subStep = stepHeight > 0 ? (body.onGround ? stepHeight : airStepHeight) : 0;
    const wasGrounded = body.onGround;
    const vyBeforeHoriz = body.vy;

    mv[MV.STEP] = subStep;
    moveHorizontalSwept(phys, body, body.vx * h, body.vz * h, subStep, wasGrounded, vyBeforeHoriz);

    if (stepHeight > 0 && body.onGround && body.vy <= 0) {
      mv[MV.STEP] = stepHeight;
      const rise = Math.min(stepHeight, Math.max(0, (body.support?.maxY ?? body.y) - body.y));
      mv[MV.SB_DEPTH] = stepHeight; mv[MV.SB_RISE] = rise; mv[MV.SB_X] = body.x; mv[MV.SB_Z] = body.z;
      const support = phys._supportBelow(body);
      if (support) {
        phys.setSupport(body, support);
        body.y = support.maxY + (body.stepped ? EPS : 0);
        body.vy = 0;
        if (groundView?.lead && !body.stair) {
          groundView.stair = null;
          const smooth = surfaceSmooth(groundView, body);
          eyeStep(groundView, leadTarget(phys, body), body.y, h, smooth, false, groundView.slack);
        } else if (groundView) {
          if (groundView.lead) surfaceSmooth(groundView, body);
          groundView.stair = body.stair; groundView.feet = body.y; groundView.dt = h; groundView.target = phys.viewTargetAt(body, body);
          followHeightInto(groundView, true);
          if (groundView.lead) { groundView.lastTarget = groundView.target; groundView.lastFeet = body.y; }
        }
        continue;
      }
    }

    body.stair = null; body.support = null; body.gradeX = body.gradeZ = 0;
    stepVerticalVerlet(phys, body, gravity, h);
    if (groundView?.lead) {
      groundView.stair = null; groundView.lastSupport = null;
      eyeStep(groundView, body.y, body.y, h, true, true);
    } else if (groundView) {
      groundView.feet = body.y; groundView.dt = h; groundView.target = body.y;
      followHeightInto(groundView, false);
    }
  }
}
