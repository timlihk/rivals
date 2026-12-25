// The opponent: a skinned, animated human soldier (assets/soldier.glb) that holds and aims the game's
// third-person weapon models. Clips give the gait; on top of them, every frame and in this order: the legs
// (soldier_legs.js: stride turned onto the direction of travel, planted feet, crouch / jump / landing), the
// body's weight (soldier_body.js: lean, landing dip, breathing; soldier_weight.js: standing stance, stride
// swing of the shoulders, idle drift), the aim through spine and head, hit reactions
// (soldier_react.js), weapon handling (soldier_handling.js: lowered sprint carry, draw, reload, melee, throw)
// and both hands on the weapon. Death hands the skeleton to a ragdoll (soldier_death.js).
// Satisfies the "Character model" contract in the design notes.
import * as THREE from 'three';
import { soldierStates } from './soldier_surfaces.js';
import { withSoldierAsset } from './soldier_asset.js';
import { requireModelMaterials } from './soldier_materials.js';
import { BODY, HANDLING, HEAD_LOOK, HIT_REACT, MODEL_YAW, SOLDIER, SOLDIER_LOD } from './soldier_config.js';
import { cloneGuns, gunLod, ensureWorldGun } from './soldier_guns.js';
import { teamControl, TEAM_IDS } from './soldier_team.js';
import { FACE_COUNT, faceOf, kindIndex } from './soldier_look.js';
import { FaceRig } from './soldier_face_rig.js';
import { TRAVERSE } from './soldier_config.js';
import { faceDistance, hangShift, leanSpine, traverseWeights } from './soldier_traverse.js';
import { Rig } from './soldier_rig.js';
import { Locomotion } from './soldier_motion.js';
import { aimUpperBody, placeGun, gripGun, slideLegs } from './soldier_pose.js';
import { STAIR } from './config_move.js';
import { Legs } from './soldier_legs.js';
import { BodyMotion } from './soldier_body.js';
import { Handling } from './soldier_handling.js';
import { Corpse } from './soldier_death.js';
import { HitReact, hitPart } from './soldier_react.js';
import { skinnedDepthMaterial } from './skinned_depth.js';
import { baseMaterial, flashMaterial } from './soldier_team_shader.js';
import { idleShift, strideSwing } from './soldier_weight.js';
import { HeadLook, manGait } from './soldier_gait.js';

const ease = (rate, dt) => 1 - Math.exp(-rate * dt);

const _cp = new THREE.Vector3(), _sp = new THREE.Vector3();
const _mod = { leanP: 0, leanR: 0, twist: 0, breath: 0, low: 0, hunch: 0, headYaw: 0, headPitch: 0, gestureTwist: 0, lookDown: 0 };
const _swing = { twist: 0, bob: 0, gun: 0 };
let built = 0; // soldiers made so far: each starts as a different man until a match gives him an id

// Distance from the last (perspective) camera that drew the body, for LOD. Shadow cameras are skipped.
// onBeforeRender does not run for a frustum-culled mesh, so a frame with drawn still 0 is off-screen.
// --fixed perf never renders: seen stays 0 and the pose stays full detail.
function trackDistance(mesh, st, root) {
  mesh.onBeforeRender = (renderer, scene, camera) => {
    if (!camera.isPerspectiveCamera) return;
    st.seen = 1;
    st.drawn = 1;
    camera.getWorldPosition(_cp);
    st.camDist = _cp.distanceTo(root.getWorldPosition(_sp));
  };
}

function poseDetail(st) {
  if (st.seen !== 1) return 0;
  if (st.drawn !== 1) return 2;
  const d = st.camDist;
  if (d > SOLDIER_LOD.hold) return 2;
  if (d > SOLDIER_LOD.finger) return 1;
  return 0;
}

// M: weapon material set. opts.team: 0 | 1 | -1 or 'blue' | 'red' (armband, helmet band, uniform tint),
// changeable later with api.setTeam(); omit for the classic solo opponent. api.tagAnchor (Object3D above
// the head, for name tags) exists once the asset is ready.
// Many soldiers can be built: guns, geometry, textures and team materials are shared between them.
export function buildSoldier(M, opts = {}) {
  requireModelMaterials(M); // the guns come from the arena's shared set: name the missing world, not 'anod'
  const root = new THREE.Group();
  root.name = 'soldier';
  root.userData.dynamicActor = true;
  const torso = new THREE.Object3D(); // proxy: bot.js adds flinch / recoil to torso.rotation.x after update
  root.add(torso);
  const gunHolder = new THREE.Group();
  root.add(gunHolder);
  const guns = cloneGuns(M, gunHolder);
  const parts = [];
  const st = { gun: 'ar', yaw: 0, aimPitch: 0, crouch: 0, air: 0, ready: false, rig: null, loco: null, corpse: null,
    camDist: 0.1, seen: 0, drawn: 0, react: new HitReact(), flashT: 0, body: null, baseMat: null, slide: 0, team: opts.team ?? -1, teamCtl: null,
    kind: 0, face: (built++ * 7) % FACE_COUNT, faceRig: null, man: null, head: new HeadLook(),
    peekBase: new THREE.Vector3(), wasPeeking: false, legs: null, motion: new BodyMotion(), handling: new Handling() };

  const setMan = () => { st.man = manGait(st.face); st.head.seed = st.man.seed; };
  setMan();
  const api = {
    root, parts, torso, guns, dead: false, state: st, team: null, tagAnchor: null,
    setGun(id) {
      const next = guns[id] ? id : 'ar';
      if (next !== st.gun && st.ready && !api.dead) st.handling.draw(); // a new weapon comes up from the low carry
      st.gun = next;
      for (const k of Object.keys(guns)) guns[k].group.visible = false;
      guns[next].group.visible = true;
    },
    // A hit landed (soldier_hitinfo.js): zone 'head' | 'body' | 'limb', point: world {x, y, z} or null,
    // dx, dz: world direction the round travels (unit), amount: damage, blast: an explosion.
    hit(zone, point, dx, dz, amount, blast) {
      if (api.dead || !st.ready) return;
      const s = Math.sin(st.yaw), c = Math.cos(st.yaw), k = root.scale.x;
      let lx = null, ly = 0;
      if (point) { const px = point.px - root.position.x, pz = point.pz - root.position.z; lx = (px * c - pz * s) / k; ly = (point.py - root.position.y) / k; }
      const part = hitPart(zone, lx, ly);
      st.react.kick(part, dx * c - dz * s, dx * s + dz * c, lx === null ? 0 : Math.max(-1, Math.min(1, lx / 0.18)), amount, blast);
      if (st.body) { st.flashT = HIT_REACT.flashTime; st.body.material = flashMaterial(st.baseMat); }
      st.faceRig.jolt(amount / HIT_REACT.refDamage);
    },
    // weapon handling seen by others: a shot (raises a lowered weapon; a knife slashes), a grenade throw,
    // and the reload's progress (0..1, or -1 when not reloading; shell = one cycle per shell)
    fired() { st.handling.fired(guns[st.gun].carry.kind === 'knife'); },
    throwNow() { st.handling.throwNow(); },
    reloading(f, shell) { st.handling.reload(f, shell); },
    // slide: 0..1 slide strength (bot.slide); the legs stop striding and take the slide pose
    update(dt, vx, vz, yaw, pitch, onGround, crouch = 0, slide = 0, move = null) {
      if (api.dead) { api.updateDead(dt); return; }
      // a NaN from the caller would poison the skeleton (and the corpse) for good; hold the last good pose
      if (!Number.isFinite(yaw)) yaw = st.yaw; else st.yaw = yaw;
      if (!Number.isFinite(pitch)) pitch = st.aimPitch;
      if (!Number.isFinite(vx + vz)) { vx = 0; vz = 0; }
      if (!Number.isFinite(crouch)) crouch = 0;
      if (!Number.isFinite(slide)) slide = 0;
      root.rotation.y = yaw;
      if (!st.ready) return;
      ensureWorldGun(api, st.gun);
      const w = guns[st.gun];
      gunLod(w, st.camDist);
      const detail = poseDetail(st);
      st.drawn = 0;
      st.rig.detail = detail;
      st.loco.detail = detail;
      const snap = dt === 0;
      // the frame a round leaves, the weapon stays on the line it was fired along: the shooter's aim has already
      // jumped by the game's recoil, and the model follows it from the next frame on (see Handling.fired)
      st.aimPitch += (pitch - st.aimPitch) * (snap ? 1 : st.handling.shot ? 0 : ease(SOLDIER.aimRate, dt));
      st.crouch += (crouch - st.crouch) * (snap ? 1 : ease(SOLDIER.crouchRate, dt));
      st.air += ((onGround ? 0 : 1) - st.air) * (snap ? 1 : ease(onGround ? SOLDIER.landRate : SOLDIER.airRate, dt));
      st.slide += (slide - st.slide) * (snap ? 1 : ease(SOLDIER.crouchRate * 1.5, dt));
      root.updateMatrixWorld(true);
      const k = root.scale.x, M = st.motion, H = st.handling, L = st.legs, carry = w.carry, man = st.man;
      // sliding: the feet glide, so the stride slows to a stop instead of skating at slide speed
      const glide = 1 - Math.min(1, st.slide * 1.5);
      if (st.wasPeeking) st.rig.chest[0].position.copy(st.peekBase);
      st.wasPeeking = !!move?.lean;
      const travel = move?.kind ? traverseWeights(move.vaultPhase, move.kind === 'mantle', move) : null;
      st.loco.update(dt, vx * glide, vz * glide, yaw, onGround, k);
      if (detail === 0) st.faceRig.update(dt); // the face is too small to read past the finger LOD
      M.update(dt, vx / k, vz / k, yaw, root.position.y / k, onGround, st.crouch, root);
      H.update(dt, M.sprint, carry.kind);
      st.react.step(dt);
      const I = L.in, stand = 1 - st.slide;
      I.hip = st.loco.hip; I.stride = st.loco.stride; I.scale = st.loco.scale; I.back = st.loco.back;
      I.crouch = st.crouch * stand; I.air = st.air; I.vy = M.vy; I.ground = onGround && st.slide < 0.3;
      I.drop = M.drop * stand;
      // moving with the weapon up: the knees stay bent under a level upper body
      I.drop += (SOLDIER.glide * (1 - H.low) * Math.min(1, Math.hypot(vx, vz) / (k * SOLDIER.glideAt)) + man.drop * L.stand) * stand * (onGround ? 1 : 0);
      I.width = man.width;
      I.shiftX = onGround ? -BODY.stepShift * Math.sin(2*Math.PI*st.loco.phase) *
        Math.min(1,Math.hypot(vx,vz)/(k*BODY.shiftSpeed))*stand : 0; I.shiftZ = 0; I.pitch = M.pitch * man.lean * stand; I.roll = M.roll * stand;
      I.stair = I.ground && !travel ? move?.stair : null;
      I.vx = vx; I.vz = vz; I.legsYaw = st.loco.legsYaw; I.pivot = Math.abs(M.twist) > .005;
      if (I.ground && !travel) I.drop += move?.stairDrop || 0;
      if (I.stair) {
        const uphillFacing = -Math.sin(yaw)*I.stair.dx - Math.cos(yaw)*I.stair.dz;
        I.pitch -= uphillFacing * STAIR.bodyLean * I.stair.grade;
      }
      I.speed = Math.hypot(vx, vz); I.buckleL = 0; I.buckleR = 0;
      // standing: the weight drifts slowly from one leg to the other over the planted boots
      I.shiftX += idleShift(M.swayT, L.stand * (1 - st.crouch) * stand);
      if (move?.lean) I.shiftX += move.lean * TRAVERSE.hipShare / k;
      I.travel = travel; I.fold = travel ? TRAVERSE.fold * travel.fold : 0;
      if (travel && travel.kind === 'mantle') {
        travel.shift = hangShift(faceDistance(root, travel.grip), travel.near) / k;
        I.drop += TRAVERSE.mantle.drop * travel.hang; I.shiftZ -= travel.shift;
      }
      else if (travel) I.drop += TRAVERSE.vault.hipDrop * travel.tuck;
      st.react.legs(I);
      L.solve(dt);
      slideLegs(st.rig, st.loco.hip, st.slide);
      // the shoulders swing against the hips with each stride and the weapon rides the footfalls; the aim line
      // itself stays where the soldier is pointing
      strideSwing(st.loco.phase, onGround && !travel ? Math.min(1, I.speed / (k * BODY.runSpeed)) * stand * glide : 0, _swing);
      _swing.twist *= man.swing; _swing.gun *= man.swing;
      st.head.update(dt, M.turn, H.fireT < HEAD_LOOK.calmAfter || H.reloadF >= 0 || H.low > 0.5 && M.sprint < 0.5 ? 1 : 0, I.speed / k, man.head);
      _mod.leanP = I.pitch + H.lean; _mod.leanR = M.roll * stand; _mod.twist = H.twist + M.twist + _swing.twist; _mod.gestureTwist = H.twist;
      _mod.hunch = (SOLDIER.hunch + man.hunch) * stand; _mod.headYaw = travel ? 0 : st.head.yaw; _mod.headPitch = travel ? 0 : st.head.pitch;
      _mod.leanP += HANDLING.recoil.shoulder*H.kick; _mod.twist -= HANDLING.recoil.twist*H.kick; // the firing shoulder is driven back
      _mod.lookDown = HANDLING.reloadLook*H.cant; _mod.breath = M.breath; _mod.low = carry.cfg.low ? H.low : 0;
      if (travel) _mod.low = Math.max(_mod.low, travel.plant);
      aimUpperBody(st.rig, carry, st.aimPitch, torso.rotation.x, _mod);
      st.react.upper(st.rig);
      if (st.wasPeeking) leanSpine(st.rig, move.lean, move.eyeHeight, st.peekBase);
      if (st.flashT > 0 && (st.flashT -= dt) <= 0 && st.body) st.body.material = st.baseMat;
      const carryLow = H.low;
      if (travel) H.low = Math.max(carryLow, travel.plant);
      placeGun(st.rig, w, st.aimPitch, H, M.swayX + st.react.gunPitch() + _swing.bob, M.swayY + st.react.gunYaw() + _swing.gun, travel);
      gripGun(st.rig, w, H, travel);
      H.low = carryLow;
      torso.rotation.x = 0;
    },
    muzzleWorld(out) {
      const w = guns[st.gun];
      out.copy(w.muzzle);
      return w.group.localToWorld(out);
    },
    // impulseDirXZ: {x, z} (or Vector3) direction the hit pushes the body. env (optional, from bot.js):
    // { floorAt(x, y, z) -> floor height, clear(x, y, z, dx, dz, max) -> free distance }.
    // info (optional): { vel, zone, point, power, blast, from } of the killing shot (soldier_hitinfo.js).
    die(impulseDirXZ, env, info) {
      if (api.dead) return;
      api.dead = true;
      if (st.body) { st.body.material = st.baseMat; st.flashT = 0; }
      if (!st.ready) return;
      st.corpse = st.corpse || new Corpse(st.rig);
      st.corpse.start(impulseDirXZ, env, guns[st.gun], root, info, st.legs.f);
    },
    updateDead(dt) {
      if (st.corpse && st.ready) { st.corpse.update(dt); if (poseDetail(st) === 0) st.faceRig.update(dt, 1); st.drawn = 0; }
    },
    blast(pos, radius, power, physics) {
      return !!(api.dead && st.corpse && st.ready && st.corpse.blastImpulse(pos, radius, power, physics));
    },
    revive() {
      api.dead = false;
      if (!st.ready) return;
      if (st.corpse) st.corpse.stop();
      st.wasPeeking = false;
      st.rig.restoreBind();
      st.loco.reset(root.rotation.y);
      st.react.reset(); st.legs.reset(); st.motion.reset(); st.handling.reset(); st.faceRig.reset(); st.head.reset();
      api.setGun(st.gun);
    },
    showHitboxes(on) { for (const p of parts) p.visible = !!on; },
    // team: 0 (blue) | 1 (red) | -1 (none); also 'blue' / 'red' / null. Safe before the asset is ready.
    setTeam(team) {
      st.team = team;
      api.team = st.teamCtl ? st.teamCtl.set(team) : (typeof team === 'number' ? TEAM_IDS[team] || null : team || null);
      return api.team;
    },
    // kind: an enemy kind of KIT.kinds (kit colours) or null for the ordinary soldier. Safe before the asset is ready.
    setKind(kind) {
      const k = kindIndex(kind);
      if (k !== st.kind) { st.kind = k; if (st.teamCtl) st.teamCtl.look(st.kind, st.face); }
    },
    // the man himself (skin tone, how faded his cloth is), from a combatant id: the same on every page
    setFace(id) {
      api.setFaceNumber(faceOf(id));
    },
    // a face number directly (0 .. FACE_COUNT - 1): the kill replay's stand-ins, the review tools
    setFaceNumber(face) {
      st.face = ((face | 0) % FACE_COUNT + FACE_COUNT) % FACE_COUNT;
      setMan();
      if (st.teamCtl) st.teamCtl.look(st.kind, st.face);
    },
  };

  withSoldierAsset(({ scene, clips }) => {
    const holder = new THREE.Group();
    holder.rotation.y = MODEL_YAW;
    holder.add(scene);
    root.add(holder);
    st.teamCtl = teamControl(scene);
    if (st.teamCtl) { api.tagAnchor = st.teamCtl.anchor; st.teamCtl.look(st.kind, st.face); api.team = st.teamCtl.set(st.team); }
    scene.traverse((o) => { if (o.isSkinnedMesh) { trackDistance(o, st, root); st.body = o; st.baseMat = baseMaterial(o.material); o.customDepthMaterial ||= skinnedDepthMaterial(); } });
    const rig = new Rig(scene, root);
    st.faceRig = new FaceRig(scene, built);
    for (const p of rig.hits) parts.push(p);
    soldierStates.set(root, st);
    st.rig = rig;
    st.loco = new Locomotion(scene, opts.gaitClips ? opts.gaitClips(clips) : clips);
    st.loco.reset(root.rotation.y);
    st.legs = new Legs(rig);
    st.ready = true;
    api.update(0, 0, 0, root.rotation.y, st.aimPitch, true, st.crouch);
    if (api.dead) { api.dead = false; api.die({ x: 0, z: 1 }); }
  });
  api.setGun('ar');
  root.userData.buildSoldier = buildSoldier; // for the screenshot harness (spawning extra soldiers)
  return api;
}
