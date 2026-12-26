// Collision world: axis-aligned boxes. Character movement with step-up, and ray casts for bullets / line of sight.

import { flightAt, stairHeight, station } from './stair_motion.js';
import { GROUND, MV } from './config_move.js';
import { followHeightInto, slideSteep, treadGrade, treadTarget } from './ground_follow.js';
import { eyeStep, leadTarget, surfaceSmooth } from './eye_follow.js';
import { moveNaturalCore } from './physics_swept.js';
import { INDEX_MIN, buildHullIndex, hullsNear } from './physics_index.js';

const EPS = 0.001;

// Slots in physics.ray. The line-of-sight and ray-cast cores read their inputs from this array and write
// their results back into it, so no call on the hot path passes or returns a bare double: V8 boxes those
// on every non-inlined call (a heap allocation per sight check, per bot, per frame).
export const RAY = Object.freeze({
  T: 0, NX: 1, NY: 2, NZ: 3, SOLID: 4,
  OX: 5, OY: 6, OZ: 7, DX: 8, DY: 9, DZ: 10, MAX: 11,
  TX: 12, TY: 13, TZ: 14, // the far end of a line-of-sight probe (losRay() overwrites DX..DZ with the unit
                          // direction, so the point is kept apart from the ray the slab test walks)
});

// Fraction of horizontal travel to enter or exit one slab of an expanded tread.
function edgeFraction(lo, hi, start, delta, entering) {
  if (!delta) return entering ? -Infinity : Infinity;
  const edge = (delta > 0) === entering ? lo : hi;
  return (edge - start) / delta;
}

export class Physics {
  constructor(colliders) {
    this.solids = colliders;
    this.flights = [...new Set(colliders.map(c => c.stair).filter(Boolean))];
    this.ray = new Float64Array(15);
    this._raySolid = null; this._rayWant = false; this._rayBullet = false; this._raySkip = null;
    this._g = null;
    this.mv = new Float64Array(12);
    // The movement loops of a world visit only the hulls near the probe (src/physics_index.js). Decided
    // here, once: a list that starts empty is a scratch view its owner rewrites in place (a bot's near
    // set, src/bot_collision.js), which no index keyed on the list could follow.
    this.indexed = colliders.length >= INDEX_MIN;
    this._ix = null;
  }

  // Candidates for a movement probe over [x0, x1] x [z0, z1]: how many, with their indices into solids
  // (ascending) in this._ix.out and the flat XZ bounds in this._ix.xz; -1 = no index, walk the whole list.
  _near(x0, z0, x1, z1) {
    if (!this.indexed || this.solids.length < INDEX_MIN) return -1;
    let g = this._grid(), ix = g.hx || (g.hx = buildHullIndex(this.solids));
    let n = hullsNear(ix, x0, z0, x1, z1);
    if (n < 0) { // the list was rewritten in place: index it again
      this._g = null; g = this._grid(); ix = g.hx = buildHullIndex(this.solids);
      n = hullsNear(ix, x0, z0, x1, z1);
    }
    this._ix = ix;
    return n;
  }

  // Does the box [x-r,x+r] x [y,y+h] x [z-r,z+r] overlap any solid? Returns true when it does and writes
  // the lowest blocking top, the highest and the lowest one into out.
  _overlapAt(out) {
    const mv = this.mv;
    const x = mv[MV.OV_X], y = mv[MV.OV_Y], z = mv[MV.OV_Z], r = mv[MV.OV_R], h = mv[MV.OV_H];
    const x0 = x - r, x1 = x + r, y1 = y + h, z0 = z - r, z1 = z + r;
    let found = false, minTop = Infinity, maxTop = -Infinity, minBot = Infinity;
    const solids = this.solids, near = this._near(x0, z0, x1, z1);
    const list = near < 0 ? null : this._ix.out, xz = list && this._ix.xz, count = list ? near : solids.length;
    for (let k = 0; k < count; k++) {
      let i = k;
      if (list) { i = list[k]; const o = i * 4; if (x1 <= xz[o] || x0 >= xz[o + 1] || z1 <= xz[o + 2] || z0 >= xz[o + 3]) continue; }
      const c = solids[i];
      if (x1 <= c.minX || x0 >= c.maxX || y1 <= c.minY || y >= c.maxY || z1 <= c.minZ || z0 >= c.maxZ) continue;
      found = true;
      if (c.maxY < minTop) minTop = c.maxY;
      if (c.maxY > maxTop) maxTop = c.maxY;
      if (c.minY < minBot) minBot = c.minY;
    }
    if (out) { out.minTop = minTop; out.maxTop = maxTop; out.minBot = minBot; }
    return found;
  }

  // the overlap box goes in mv (MV.OV_*) first
  boxFree(x, y, z, r, h) {
    const mv = this.mv;
    mv[MV.OV_X] = x; mv[MV.OV_Y] = y; mv[MV.OV_Z] = z; mv[MV.OV_R] = r; mv[MV.OV_H] = h;
    return !this._overlapAt();
  }

  // body: { x, y, z (feet centre), vx, vy, vz, r, h, onGround }
  move(body, dt, stepHeight, groundView = null) {
    this.mv[MV.DT] = dt; this.mv[MV.STEP] = stepHeight;
    this.moveScratch(body, groundView);
  }

  // Realistic movement integration (Tier R): 120 Hz Velocity-Verlet vertical step, airStepHeight lip assist,
  // and lip-step impact accounting. Standard callers keep move() / moveScratch() untouched.
  moveNatural(body, dt, stepHeight, gravity, airStepHeight, groundView = null) {
    moveNaturalCore(this, body, dt, stepHeight, gravity, airStepHeight, groundView);
  }

  // move() for the per-frame callers: dt and the step height are already in mv (MV.DT, MV.STEP), so the
  // call passes no double that would have to be boxed.
  moveScratch(body, groundView = null) {
    const mv = this.mv, dt = mv[MV.DT], stepHeight = mv[MV.STEP];
    if (stepHeight > 0) slideSteep(body, mv);
    const sp = Math.max(Math.abs(body.vx), Math.abs(body.vy), Math.abs(body.vz)) * dt;
    const eyeSteps = groundView && (body.vx || body.vz) ? Math.ceil(dt * GROUND.sampleHz) : 1;
    const steps = Math.min(12, Math.max(1, eyeSteps, Math.ceil(sp / 0.18)));
    const h = dt / steps;
    if (body.vy > 0) body.onGround = false;
    body.hitWall = false;
    body.landSpeed = 0;
    body.stepped = 0;
    for (let s = 0; s < steps; s++) {
      mv[MV.D] = body.vx * h; this._moveAxis(body, 0);
      mv[MV.D] = body.vz * h; this._moveAxis(body, 2);
      // Only a body already supported at this substep can follow a descending tread.
      // Query the live footprint, including open treads and bullet-transparent platforms.
      if (stepHeight > 0 && body.onGround && body.vy <= 0) {
        // A platform may have risen since the previous tick, even with a floor close below.
        const rise = Math.min(stepHeight, Math.max(0, (body.support?.maxY ?? body.y) - body.y));
        mv[MV.SB_DEPTH] = stepHeight; mv[MV.SB_RISE] = rise; mv[MV.SB_X] = body.x; mv[MV.SB_Z] = body.z;
        const support = this._supportBelow(body);
        if (support) {
          this.setSupport(body, support);
          body.y = support.maxY + (body.stepped ? EPS : 0);
          body.vy = 0;
          if (groundView?.lead && !body.stair) {
            groundView.stair = null;
            const smooth = surfaceSmooth(groundView, body);
            eyeStep(groundView, leadTarget(this, body), body.y, h, smooth, false, groundView.slack);
          } else if (groundView) {
            // on a flight every entity keeps the stair follow (posedBase poses hit volumes from it there)
            if (groundView.lead) surfaceSmooth(groundView, body);
            groundView.stair = body.stair; groundView.feet = body.y; groundView.dt = h; groundView.target = this.viewTargetAt(body, body);
            followHeightInto(groundView, true);
            if (groundView.lead) { groundView.lastTarget = groundView.target; groundView.lastFeet = body.y; }
          }
          continue;
        }
      }
      body.stair = null; body.support = null; body.gradeX = body.gradeZ = 0;
      mv[MV.D] = body.vy * h; this._moveY(body);
      if (groundView?.lead) {
        groundView.stair = null; groundView.lastSupport = null;
        eyeStep(groundView, body.y, body.y, h, true, true);
      } else if (groundView) {
        groundView.feet = body.y; groundView.dt = h; groundView.target = body.y;
        followHeightInto(groundView, false);
      }
    }
  }

  // Only used after an automatic vault already has a valid plan. Try its exact
  // horizontal path with a scratch body so a staircase never takes the hands away.
  walkablePath(body, plan, stepHeight) {
    const b = this._walker || (this._walker = {});
    Object.assign(b, body);
    b.vx = plan.dirX; b.vy = 0; b.vz = plan.dirZ;
    const n = Math.ceil(plan.length / body.r * 2);
    for (let i = 0; i < n; i++) {
      this.move(b, plan.length / n, stepHeight);
      if (b.hitWall || !b.onGround || b.groundSlip) return false;
    }
    return true;
  }

  setSupport(state, support, body = state) {
    state.stair = flightAt(this.flights, body, support);
    if (support?.stair) {
      const f = support.stair;
      state.gradeX = f.dx * f.grade; state.gradeZ = f.dz * f.grade;
    } else if (state.support !== support) treadGrade(this.solids, support, this.mv, state);
    state.support = support;
  }

  // supportBelow() for the bot pose probe: the step height in mv[MV.STEP] is both the probe depth and the
  // rise above the feet.
  supportBelowStep(b) {
    const mv = this.mv;
    mv[MV.SB_DEPTH] = mv[MV.STEP]; mv[MV.SB_RISE] = mv[MV.STEP]; mv[MV.SB_X] = b.x; mv[MV.SB_Z] = b.z;
    return this._supportBelow(b);
  }

  // viewTarget() for the caller that already put the step height in mv[MV.STEP] (src/bot.js pose).
  viewTargetStep(b, contact) { return this.viewTargetAt(b, contact); }

  // Ease into a high isolated riser before contact. Otherwise a 35 cm rise
  // and a 25 cm visual lag cap force an immediate 10 cm camera jump.
  viewTarget(b, contact, stepHeight) {
    this.mv[MV.STEP] = stepHeight;
    return this.viewTargetAt(b, contact);
  }

  viewTargetAt(b, contact) {
    const mv = this.mv, stepHeight = mv[MV.STEP];
    if (contact.stair) return stairHeight(contact.stair, station(contact.stair, b.x, b.z));
    if (contact.gradeX || contact.gradeZ) return treadTarget(b, contact);
    if (!contact.support || !(b.vx || b.vz)) return b.y;
    const t = Math.min(GROUND.anticipate, b.r / Math.hypot(b.vx, b.vz));
    const dx = b.vx * t, dz = b.vz * t, x = b.x + dx, z = b.z + dz;
    mv[MV.SB_DEPTH] = stepHeight; mv[MV.SB_RISE] = stepHeight; mv[MV.SB_X] = x; mv[MV.SB_Z] = z;
    const next = this._supportBelow(b);
    if (!next) return b.y;
    const rise = next.maxY - contact.support.maxY;
    if (Math.abs(rise) <= GROUND.eyeLag) return b.y;
    mv[MV.OV_X] = x; mv[MV.OV_Y] = next.maxY + EPS; mv[MV.OV_Z] = z; mv[MV.OV_R] = b.r; mv[MV.OV_H] = b.h;
    if (this._overlapAt()) return b.y;
    // Time to enter the higher footprint (or leave it on the way down).
    const high = rise > 0 ? next : contact.support;
    const tx = edgeFraction(high.minX - b.r, high.maxX + b.r, b.x, dx, rise > 0);
    const tz = edgeFraction(high.minZ - b.r, high.maxZ + b.r, b.z, dz, rise > 0);
    const fraction = rise > 0 ? Math.max(tx, tz) : Math.min(tx, tz);
    return b.y + rise * (1 - Math.max(0, Math.min(1, fraction))) / 2;
  }

  supportBelow(b, depth, rise = 0, x = b.x, z = b.z) {
    const mv = this.mv;
    mv[MV.SB_DEPTH] = depth; mv[MV.SB_RISE] = rise; mv[MV.SB_X] = x; mv[MV.SB_Z] = z;
    return this._supportBelow(b);
  }

  _supportBelow(b) {
    const mv = this.mv, depth = mv[MV.SB_DEPTH], rise = mv[MV.SB_RISE], x = mv[MV.SB_X], z = mv[MV.SB_Z];
    const lo = b.y - depth - EPS, hi = b.y + rise + EPS;
    const x0 = x - b.r, x1 = x + b.r, z0 = z - b.r, z1 = z + b.r;
    let top = -Infinity, support = null;
    // (candidates come in the list's order: of two tops at one height the earlier collider still wins)
    const solids = this.solids, near = this._near(x0, z0, x1, z1);
    const list = near < 0 ? null : this._ix.out, xz = list && this._ix.xz, count = list ? near : solids.length;
    for (let k = 0; k < count; k++) {
      let i = k;
      if (list) { i = list[k]; const o = i * 4; if (x1 <= xz[o] || x0 >= xz[o + 1] || z1 <= xz[o + 2] || z0 >= xz[o + 3]) continue; }
      const c = solids[i];
      if (c.maxY <= top || c.maxY < lo || c.maxY > hi ||
          x1 <= c.minX || x0 >= c.maxX || z1 <= c.minZ || z0 >= c.maxZ) continue;
      top = c.maxY; support = c;
    }
    return support;
  }

  _moveAxis(body, axis) {
    const mv = this.mv, d = mv[MV.D], stepHeight = mv[MV.STEP];
    if (d === 0) return;
    const r = body.r;
    if (axis === 0) body.x += d; else body.z += d;
    const o = this._o || (this._o = {});
    mv[MV.OV_X] = body.x; mv[MV.OV_Y] = body.y; mv[MV.OV_Z] = body.z; mv[MV.OV_R] = r; mv[MV.OV_H] = body.h;
    if (!this._overlapAt(o)) return;
    // Step up onto a low obstacle. A body on the ground always may; a body in the air only while it
    // is within GROUND.airStep of level with the lip, so a jump that barely clears a ledge still
    // catches it on the way up or down instead of sliding off the face. A rising body keeps its arc:
    // support is reported only once it is no longer moving up, so nothing lands in mid-air.
    if (stepHeight > 0 && body.vy <= GROUND.airStep) {
      const rise = o.maxTop - body.y;
      if (rise > 0 && rise <= stepHeight) {
        const oldY = body.y;
        body.y = o.maxTop + EPS;
        mv[MV.OV_Y] = body.y;
        if (!this._overlapAt()) {
          body.stepped += rise;
          if (body.vy <= 0) { body.onGround = true; body.vy = 0; }
          return;
        }
        body.y = oldY;
      }
    }
    // push back out along the movement axis
    const x0 = body.x - r, x1 = body.x + r, z0 = body.z - r, z1 = body.z + r;
    let lim = d > 0 ? Infinity : -Infinity;
    const solids = this.solids, near = this._near(x0, z0, x1, z1);
    const list = near < 0 ? null : this._ix.out, xz = list && this._ix.xz, count = list ? near : solids.length;
    for (let k = 0; k < count; k++) {
      let i = k;
      if (list) { i = list[k]; const o = i * 4; if (x1 <= xz[o] || x0 >= xz[o + 1] || z1 <= xz[o + 2] || z0 >= xz[o + 3]) continue; }
      const c = solids[i];
      if (x1 <= c.minX || x0 >= c.maxX || body.y + body.h <= c.minY || body.y >= c.maxY || z1 <= c.minZ || z0 >= c.maxZ) continue;
      if (axis === 0) { if (d > 0) { if (c.minX < lim) lim = c.minX; } else if (c.maxX > lim) lim = c.maxX; }
      else if (d > 0) { if (c.minZ < lim) lim = c.minZ; } else if (c.maxZ > lim) lim = c.maxZ;
    }
    if (axis === 0) { body.x = d > 0 ? lim - r - EPS : lim + r + EPS; body.vx = 0; }
    else { body.z = d > 0 ? lim - r - EPS : lim + r + EPS; body.vz = 0; }
    body.hitWall = true;
  }

  _moveY(body) {
    const mv = this.mv, d = mv[MV.D];
    const o = this._o || (this._o = {});
    if (d === 0) {
      // still need a ground probe so onGround stays accurate
      mv[MV.OV_X] = body.x; mv[MV.OV_Y] = body.y - 0.02; mv[MV.OV_Z] = body.z; mv[MV.OV_R] = body.r; mv[MV.OV_H] = body.h;
      if (this._overlapAt(o)) { if (o.maxTop >= body.y - 0.03) { body.onGround = true; return; } }
      body.onGround = false;
      return;
    }
    body.y += d;
    mv[MV.OV_X] = body.x; mv[MV.OV_Y] = body.y; mv[MV.OV_Z] = body.z; mv[MV.OV_R] = body.r; mv[MV.OV_H] = body.h;
    if (!this._overlapAt(o)) {
      if (d < 0) body.onGround = false;
      return;
    }
    if (d <= 0) {
      body.y = o.maxTop;
      if (!body.onGround && body.vy < -3) body.landSpeed = -body.vy;
      body.vy = 0;
      body.onGround = true;
    } else {
      body.y = o.minBot - body.h - EPS;
      body.vy = 0;
    }
  }

  // Ray cast against solids. dir must be normalised. Fills hit {t, solid, nx, ny, nz}. Returns true on hit.
  raycast(ox, oy, oz, dx, dy, dz, maxDist, hit, bulletFaces = false, skip = null) {
    const r = this.ray;
    r[RAY.OX] = ox; r[RAY.OY] = oy; r[RAY.OZ] = oz;
    r[RAY.DX] = dx; r[RAY.DY] = dy; r[RAY.DZ] = dz; r[RAY.MAX] = maxDist;
    this._rayWant = !!hit; this._rayBullet = !!bulletFaces; this._raySkip = skip;
    const found = this._raySlabs();
    if (hit) {
      hit.t = r[RAY.T]; hit.solid = this._raySolid;
      hit.nx = r[RAY.NX]; hit.ny = r[RAY.NY]; hit.nz = r[RAY.NZ];
    }
    return found;
  }

  // The slab test itself: ray in RAY.OX..RAY.MAX, out RAY.T / RAY.NX..RAY.NZ, RAY.SOLID (index, -1 none)
  // and the blocking box in _raySolid. An unknown hit object (visibility only) stops at the first blocker.
  _raySlabs() {
    const r = this.ray;
    // Boolean rays (line of sight, occlusion) only need "blocked?" — never the hit details, the
    // skip solid or the bullet-face path, and their answer does not depend on the order solids are
    // visited in. Answer them from the spatial grid (same slab arithmetic, any blocker); the nearest
    // solid the grid finds first is irrelevant to a yes/no result. Bullet hit queries (wantHit) and
    // skipped/bullet-face rays stay on the full ordered scan so their nearest-hit result is unchanged.
    if (!this._rayWant && !this._rayBullet && !this._raySkip) return this._raySlabsGrid();
    const ox = r[RAY.OX], oy = r[RAY.OY], oz = r[RAY.OZ];
    const dx = r[RAY.DX], dy = r[RAY.DY], dz = r[RAY.DZ], maxDist = r[RAY.MAX];
    const bulletFaces = this._rayBullet, skip = this._raySkip, wantHit = this._rayWant;
    let best = maxDist, bestC = null, bestI = -1, bAxis = 0, bSign = 0;
    // Reject boxes outside the swept segment before the three slab divisions.
    // The tolerance keeps exact face/edge hits in the narrow phase.
    const ex = ox + dx * maxDist, ey = oy + dy * maxDist, ez = oz + dz * maxDist;
    const xl = Math.min(ox, ex) - EPS, xh = Math.max(ox, ex) + EPS;
    const yl = Math.min(oy, ey) - EPS, yh = Math.max(oy, ey) + EPS;
    const zl = Math.min(oz, ez) - EPS, zh = Math.max(oz, ez) + EPS;
    // The walking hull may have a more detailed bed or rim for rays: the grid's box list holds those parts in the
    // solids' order, with the parent index for callers that look the hit up in the live solids list. The bounds
    // are read from its flat copy (_grid): the solids are objects of many different shapes, and reading a number
    // field through such a megamorphic site makes V8 allocate a fresh heap number each time (measured: these two
    // ray loops made up to 265 KB of garbage a frame with eight soldiers on Old Town).
    const g = this._grid(), boxes = g.boxes, bb = g.bb, owner = g.owner;
    for (let k = 0, o = 0; k < boxes.length; k++, o += 6) {
      const minX = bb[o], maxX = bb[o + 1], minY = bb[o + 2], maxY = bb[o + 3], minZ = bb[o + 4], maxZ = bb[o + 5];
      if (maxX < xl || minX > xh || maxZ < zl || minZ > zh || maxY < yl || minY > yh) continue;
      const c = boxes[k];
      if (c.bulletPass || c === skip) continue;
      let tmin = 0, tmax = best, axis = -1, sign = 0;
      if (dx > -1e-9 && dx < 1e-9) { if (ox < minX || ox > maxX) continue; }
      else {
        const inv = 1 / dx;
        let t1 = (minX - ox) * inv, t2 = (maxX - ox) * inv, s = -1;
        if (t1 > t2) { const t = t1; t1 = t2; t2 = t; s = 1; }
        if (t1 > tmin || (bulletFaces && t1 === 0 && axis < 0)) { tmin = t1; axis = 0; sign = s; }
        if (t2 < tmax) tmax = t2;
        if (tmin > tmax) continue;
      }
      if (dy > -1e-9 && dy < 1e-9) { if (oy < minY || oy > maxY) continue; }
      else {
        const inv = 1 / dy;
        let t1 = (minY - oy) * inv, t2 = (maxY - oy) * inv, s = -1;
        if (t1 > t2) { const t = t1; t1 = t2; t2 = t; s = 1; }
        if (t1 > tmin || (bulletFaces && t1 === 0 && axis < 0)) { tmin = t1; axis = 1; sign = s; }
        if (t2 < tmax) tmax = t2;
        if (tmin > tmax) continue;
      }
      if (dz > -1e-9 && dz < 1e-9) { if (oz < minZ || oz > maxZ) continue; }
      else {
        const inv = 1 / dz;
        let t1 = (minZ - oz) * inv, t2 = (maxZ - oz) * inv, s = -1;
        if (t1 > t2) { const t = t1; t1 = t2; t2 = t; s = 1; }
        if (t1 > tmin || (bulletFaces && t1 === 0 && axis < 0)) { tmin = t1; axis = 2; sign = s; }
        if (t2 < tmax) tmax = t2;
        if (tmin > tmax) continue;
      }
      if (axis === -1) continue; // ray starts inside this solid
      if (!wantHit) return true; // visibility queries only need the first blocker
      best = tmin; bestC = c; bestI = owner[k]; bAxis = axis; bSign = sign;
    }
    r[RAY.T] = best; this._raySolid = bestC; r[RAY.SOLID] = bestI;
    r[RAY.NX] = bAxis === 0 ? bSign : 0; r[RAY.NY] = bAxis === 1 ? bSign : 0; r[RAY.NZ] = bAxis === 2 ? bSign : 0;
    return bestC !== null;
  }

  // Boolean-ray slab test over a spatial grid: identical arithmetic to _raySlabs with wantHit=false,
  // bulletFaces=false and skip=null (the only state _raySlabs routes here), but it only visits the cells
  // the swept segment passes through instead of every solid. The result is the same yes/no: a box is
  // visited iff its XZ footprint overlaps the swept XZ segment, which the per-box test (same EPS bounds)
  // then narrows to the exact slab crossing.
  _raySlabsGrid() {
    const r = this.ray, ox = r[RAY.OX], oy = r[RAY.OY], oz = r[RAY.OZ];
    const dx = r[RAY.DX], dy = r[RAY.DY], dz = r[RAY.DZ], maxDist = r[RAY.MAX];
    const ex = ox + dx * maxDist, ey = oy + dy * maxDist, ez = oz + dz * maxDist;
    const xl = Math.min(ox, ex) - EPS, xh = Math.max(ox, ex) + EPS;
    const yl = Math.min(oy, ey) - EPS, yh = Math.max(oy, ey) + EPS;
    const zl = Math.min(oz, ez) - EPS, zh = Math.max(oz, ez) + EPS;
    const g = this._grid();
    let cx0 = Math.floor((xl - g.x0) * g.inv), cx1 = Math.floor((xh - g.x0) * g.inv);
    let cz0 = Math.floor((zl - g.z0) * g.inv), cz1 = Math.floor((zh - g.z0) * g.inv);
    if (cx0 < 0) cx0 = 0; if (cx1 >= g.nx) cx1 = g.nx - 1;
    if (cz0 < 0) cz0 = 0; if (cz1 >= g.nz) cz1 = g.nz - 1;
    if (cx0 > cx1 || cz0 > cz1) return false;
    const cells = g.cells, boxes = g.boxes, bb = g.bb, nx = g.nx;
    for (let cz = cz0; cz <= cz1; cz++) {
      const row = cz * nx;
      for (let cx = cx0; cx <= cx1; cx++) {
        const cell = cells[row + cx];
        if (!cell) continue;
        for (let k = 0; k < cell.length; k++) {
          const bi = cell[k], o = bi * 6; // the flat copy of the bounds: see _raySlabs
          const minX = bb[o], maxX = bb[o + 1], minY = bb[o + 2], maxY = bb[o + 3], minZ = bb[o + 4], maxZ = bb[o + 5];
          if (maxX < xl || minX > xh || maxZ < zl || minZ > zh || maxY < yl || minY > yh) continue;
          if (boxes[bi].bulletPass) continue;
          let tmin = 0, tmax = maxDist, axis = -1;
          if (dx > -1e-9 && dx < 1e-9) { if (ox < minX || ox > maxX) continue; }
          else {
            const inv = 1 / dx;
            let t1 = (minX - ox) * inv, t2 = (maxX - ox) * inv;
            if (t1 > t2) { const t = t1; t1 = t2; t2 = t; }
            if (t1 > tmin) { tmin = t1; axis = 0; }
            if (t2 < tmax) tmax = t2;
            if (tmin > tmax) continue;
          }
          if (dy > -1e-9 && dy < 1e-9) { if (oy < minY || oy > maxY) continue; }
          else {
            const inv = 1 / dy;
            let t1 = (minY - oy) * inv, t2 = (maxY - oy) * inv;
            if (t1 > t2) { const t = t1; t1 = t2; t2 = t; }
            if (t1 > tmin) { tmin = t1; axis = 1; }
            if (t2 < tmax) tmax = t2;
            if (tmin > tmax) continue;
          }
          if (dz > -1e-9 && dz < 1e-9) { if (oz < minZ || oz > maxZ) continue; }
          else {
            const inv = 1 / dz;
            let t1 = (minZ - oz) * inv, t2 = (maxZ - oz) * inv;
            if (t1 > t2) { const t = t1; t1 = t2; t2 = t; }
            if (t1 > tmin) { tmin = t1; axis = 2; }
            if (t2 < tmax) tmax = t2;
            if (tmin > tmax) continue;
          }
          if (axis === -1) continue;
          return true;
        }
      }
    }
    return false;
  }

  // Uniform XZ grid of the slab-test boxes (hulls expanded into their parts), rebuilt lazily when the
  // solids list changes (a prop breaking splices it out, a reset restores it — both change its length).
  _grid() {
    const solids = this.solids;
    const g = this._g;
    if (g && g.solids === solids && g.count === solids.length) return g;
    const boxes = [], own = [];
    let minX = Infinity, minZ = Infinity, maxX = -Infinity, maxZ = -Infinity;
    for (let i = 0; i < solids.length; i++) {
      const hull = solids[i];
      if (hull.parts) {
        for (let p = 0; p < hull.parts.length; p++) {
          const c = hull.parts[p]; boxes.push(c); own.push(i);
          if (c.minX < minX) minX = c.minX; if (c.maxX > maxX) maxX = c.maxX;
          if (c.minZ < minZ) minZ = c.minZ; if (c.maxZ > maxZ) maxZ = c.maxZ;
        }
      } else {
        boxes.push(hull); own.push(i);
        if (hull.minX < minX) minX = hull.minX; if (hull.maxX > maxX) maxX = hull.maxX;
        if (hull.minZ < minZ) minZ = hull.minZ; if (hull.maxZ > maxZ) maxZ = hull.maxZ;
      }
    }
    // bb: [minX, maxX, minY, maxY, minZ, maxZ] of every box, owner: its index in solids (a part's is its hull's)
    const bb = new Float64Array(boxes.length * 6), owner = Int32Array.from(own);
    for (let k = 0, o = 0; k < boxes.length; k++, o += 6) {
      const c = boxes[k];
      bb[o] = c.minX; bb[o + 1] = c.maxX; bb[o + 2] = c.minY; bb[o + 3] = c.maxY; bb[o + 4] = c.minZ; bb[o + 5] = c.maxZ;
    }
    if (!boxes.length) { this._g = { solids, count: solids.length, boxes, bb, owner, cells: [], nx: 1, nz: 1, inv: 1, x0: 0, z0: 0 }; return this._g; }
    const span = Math.max(maxX - minX, maxZ - minZ, 1);
    const cell = Math.max(4, Math.min(64, span / 64));
    const inv = 1 / cell;
    const nx = Math.max(1, Math.ceil((maxX - minX) * inv) + 1);
    const nz = Math.max(1, Math.ceil((maxZ - minZ) * inv) + 1);
    const cells = new Array(nx * nz);
    for (let bi = 0; bi < boxes.length; bi++) {
      const c = boxes[bi];
      const cx0 = Math.floor((c.minX - minX) * inv), cx1 = Math.floor((c.maxX - minX) * inv);
      const cz0 = Math.floor((c.minZ - minZ) * inv), cz1 = Math.floor((c.maxZ - minZ) * inv);
      for (let cz = cz0; cz <= cz1; cz++) {
        const row = cz * nx;
        for (let cx = cx0; cx <= cx1; cx++) {
          const ci = row + cx;
          (cells[ci] || (cells[ci] = [])).push(bi);
        }
      }
    }
    this._g = { solids, count: solids.length, boxes, bb, owner, cells, nx, nz, inv, x0: minX, z0: minZ };
    return this._g;
  }

  // Every collision box (hull parts expanded, bullet-passable ones included) whose XZ footprint may overlap
  // [x0,x1] x [z0,z1], written into out; returns how many. A box spanning several grid cells is listed once.
  boxesNear(x0, z0, x1, z1, out) {
    const g = this._grid();
    if (!g.stamp || g.stamp.length !== g.boxes.length) { g.stamp = new Uint32Array(g.boxes.length); g.tick = 0; }
    const tick = g.tick = (g.tick + 1) >>> 0 || 1;
    let cx0 = Math.floor((x0 - g.x0) * g.inv), cx1 = Math.floor((x1 - g.x0) * g.inv);
    let cz0 = Math.floor((z0 - g.z0) * g.inv), cz1 = Math.floor((z1 - g.z0) * g.inv);
    if (cx0 < 0) cx0 = 0; if (cx1 >= g.nx) cx1 = g.nx - 1;
    if (cz0 < 0) cz0 = 0; if (cz1 >= g.nz) cz1 = g.nz - 1;
    let n = 0;
    for (let cz = cz0; cz <= cz1; cz++) for (let cx = cx0; cx <= cx1; cx++) {
      const cell = g.cells[cz * g.nx + cx];
      if (!cell) continue;
      for (let k = 0; k < cell.length; k++) {
        const bi = cell[k];
        if (g.stamp[bi] === tick) continue;
        g.stamp[bi] = tick;
        out[n++] = g.boxes[bi];
      }
    }
    return n;
  }

  // True when nothing solid lies between two points.
  los(ax, ay, az, bx, by, bz) {
    const r = this.ray;
    r[RAY.OX] = ax; r[RAY.OY] = ay; r[RAY.OZ] = az;
    r[RAY.TX] = bx; r[RAY.TY] = by; r[RAY.TZ] = bz;
    return this.losRay();
  }

  // los() for hot callers with two { x, y, z } points on hand (no double arguments to box).
  losVec(a, b) {
    const r = this.ray;
    r[RAY.OX] = a.x; r[RAY.OY] = a.y; r[RAY.OZ] = a.z;
    r[RAY.TX] = b.x; r[RAY.TY] = b.y; r[RAY.TZ] = b.z;
    return this.losRay();
  }

  // los() for hot callers that fill physics.ray themselves: RAY.OX..RAY.OZ is the eye point, RAY.TX..TZ the
  // target. One origin can be probed at several targets without re-filling it.
  losRay() {
    const r = this.ray;
    let dx = r[RAY.TX] - r[RAY.OX], dy = r[RAY.TY] - r[RAY.OY], dz = r[RAY.TZ] - r[RAY.OZ];
    const d = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (d < 1e-4) return true;
    dx /= d; dy /= d; dz /= d;
    r[RAY.DX] = dx; r[RAY.DY] = dy; r[RAY.DZ] = dz; r[RAY.MAX] = d - 0.02;
    this._rayWant = false; this._rayBullet = false; this._raySkip = null;
    return !this._raySlabs();
  }

  // Height of the surface below a point.
  groundY(x, y, z) {
    const hit = this._gh || (this._gh = {});
    if (this.raycast(x, y, z, 0, -1, 0, 30, hit)) return y - hit.t;
    return 0;
  }
};
