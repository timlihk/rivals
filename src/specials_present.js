import {DRONE, GRAPPLE, SPECIALS_FX as FX} from './config_specials.js';
import {droneInRange} from './specials_logic.js';
import {t} from './menu_text.js';
import {droneTune} from './drone_rules.js';
import {isReducedMotionSetting} from './access_motion.js';
import {droneHudHints, grappleHudHint} from './keybind_hints.js';
import {bombAid, bombHint, remoteCarries} from './dronebomb_play.js';
import {pilotAids, markShown} from './pilot_view.js';

export function animateDevice(ars, m, slot, dt, firing) {
  if (!m || !slot) return;
  const p = m.parts;
  if (p.hook) {
    const g = slot.grapple, out = g.phase !== 'idle' && (g.phase !== 'released' || g.t < GRAPPLE.retractTime);
    p.hook.visible = !out;
    if (out) p.spool.rotation.x += dt * (g.phase === 'flying' ? 28 : -14);
    if (g.events.some(e => e.type === 'fire')) m.devicePressAt = ars.game.time;
    if (g.events.some(e => e.type === 'fire' || e.type === 'release')) {
      ars.kick = .042;
      ars.kickRot = .13;
    }
  }
  if (p.dock) {
    const d = slot.drone;
    p.dock.visible = (d.phase === 'idle' && d.cooldown <= 0) || d.phase === 'deploying';
    const lift = d.phase === 'deploying' ? Math.min(1, d.t / DRONE.deployTime) : 0;
    p.dock.position.y = .039 + lift * .24;
    p.dock.position.z = -.062 - lift * .24;
    if (d.events.some(e => e.type === 'deploy')) {
      m.devicePressAt = ars.game.time;
      ars.kick = .025;
      ars.kickRot = -.085;
    }
  }
  if (p.cell && firing) {
    if (slot.beamFrame === ars.game.time) m.beamPressAt = ars.game.time;
    p.cell.rotation.z += dt * 10;
    p.lens.scale.setScalar(1.15 + .12 * Math.sin(ars.game.time * 28));
    ars.kickRot = .018 + .012 * Math.sin(ars.game.time * 25);
  } else if (p.lens)
    p.lens.scale.setScalar(1);
}

function addIndicator(sp, camera, world, label, team) {
  const pos = sp._v.copy(world).project(camera);
  if (Math.abs(pos.z) > 1 || Math.abs(pos.x) > 1 || Math.abs(pos.y) > 1) return;
  const i = sp._markTmp.length;
  const pip = sp._markPool[i] ||= {};
  const el = sp.g.renderer.domElement;
  pip.x = (pos.x * .5 + .5) * el.clientWidth;
  pip.y = (.5 - pos.y * .5) * el.clientHeight;
  pip.label = label;
  pip.team = team;
  sp._markTmp.push(pip);
}

function markTargets(sp, marks, owner, camera) {
  const roster = sp.g.roster;
  if (!marks || !roster || !camera) return;
  for (const mark of marks) {
    const target = roster.get(mark.id);
    if (!target?.ent?.alive || !roster.hostile(owner, mark.id, false) ||
        !roster.hostile(sp.g.myId, mark.id, false))
      continue;
    const body = target.ent.body;
    if (!markShown(sp, mark.id, camera, body)) continue; // nothing through cover, nothing under Realistic
    addIndicator(sp, camera, sp._v.set(body.x, body.y + body.h, body.z), '◇ MARK', -1);
  }
}

function identifyDrone(sp, owner, position, cam) {
  // At 30 m the entire hull covers only a few pixels on the tablet. Show its
  // identity next to the lights when the observer actually looks at the craft.
  const eye = cam.position;
  const range = eye.distanceTo(position);
  if (range < FX.identifyNear || range > DRONE.maxRange) return;
  sp._v.copy(position).project(cam);
  if (Math.abs(sp._v.x) > FX.identifyCone || Math.abs(sp._v.y) > FX.identifyCone || Math.abs(sp._v.z) > 1) return;
  if (!sp.g.physics.los(eye.x, eye.y, eye.z, position.x, position.y, position.z)) return;
  addIndicator(sp, cam, position, 'DRONE  ' + Math.round(range) + ' m', sp._team(owner));
}

function paintHud(sp, mine) {
  const g = sp.g, cam = g.camera;
  sp._markTmp.length = 0;
  markTargets(sp, mine?.drone.marks, g.myId, cam);
  bombAid(sp, mine, cam, addIndicator);
  for (const [id, rec] of sp.remote) {
    if (!rec.sd || !g.roster.get(id)?.ent?.alive || g.time - rec.at >= FX.beamHold) continue;
    if (!g.roster.hostile(g.myId, id, false)) markTargets(sp, rec.sd.marks, id, cam);
    if (cam) identifyDrone(sp, id, rec.sd.pos, cam);
  }
  const grapple = g.arsenal.current === 'grapple' && mine?.grapple;
  const info = sp._hudInfo;
  pilotAids(sp, mine, cam, info); // the pilot's own body and the soldiers the camera sees (src/pilot_view.js)
  info.drone = mine?.drone.hud;
  info.droneNone = g.arsenal.current === 'drone' && mine?.drone.phase === 'idle' && !sp.stock.canLaunch(g.myId);
  info.shrink = mine?.shrink.hud;
  info.altitude = mine ? mine.drone.pos.y - (sp._din.floorY || 0) : 0;
  info.fov = cam ? cam.fov : 0;
  info.touch = !!(g.input && g.input.touch);
  const dh = droneHudHints(g.keybinds || g.input?.bindings, info.touch);
  info.fireKey = dh.fireKey;
  info.diveKey = info.touch ? t('drone.tap') : dh.diveKey;
  info.climbKey = dh.climbKey;
  info.descendKey = dh.descendKey;
  info.recallKey = dh.recallKey;
  info.sortie = !!droneTune(g).warn;
  info.boostKey = dh.boostKey;
  info.boostS = mine?.drone.boost?.cd || 0;
  info.bodyHp = g.player?.hp;
  info.hurt = info.sortie && sp._pilotHurtAt > g.time - .3;
  info.waitS = info.sortie && (g.arsenal.current === 'drone' || sp._autoSide?.st === 'on') && mine?.drone.phase === 'idle' ? mine.drone.cooldown : 0; // also while the sidearm stands in for it (src/drone_autoside.js)
  info.calm = isReducedMotionSetting(g.settings);
  info.bombHint = bombHint(mine?.drone.hud, info.touch, dh.bombKey);
  info.grapple.hint = grapple && grapple.phase !== 'idle'
    ? grappleHudHint(grapple.nearLedge, grapple.kind, g.keybinds || g.input?.bindings, info.touch)
    : '';
  sp.hud.sync(info);
}

function putRope(sp, index, ent, end, length, taut) {
  const rec = sp._ropes[index];
  if (!rec || !end || !length) return index;
  Object.assign(rec.a, sp._muzzle(ent, sp._v));
  Object.assign(rec.b, end);
  rec.len = length;
  rec.taut = taut;
  rec.on = true;
  return index + 1;
}

function putDrone(sp, index, state, team, bomb, id) {
  const rec = sp._drones[index];
  if (!rec || !state?.pos || state.phase === 'idle') return index;
  Object.assign(rec, state.pos);
  rec.yaw = state.yaw || 0;
  rec.pitch = state.pitch || 0;
  rec.roll = state.roll || 0;
  rec.team = team === 1 ? 1 : 0;
  rec.bomb = !!bomb; // the grenade still hangs under it (src/dronebomb_play.js)
  rec.id = id; rec.phase = state.phase; rec.vel = state.vel; // the buzz and the warnings (src/drone_alerts.js)
  rec.on = true;
  return index + 1;
}

export function paintWorld(sp, dt) {
  sp._painted = true;
  for (const r of sp._ropes) r.on = false;
  for (const d of sp._drones) d.on = false;
  let ropes = 0, drones = 0;
  sp._fpRope = -1;
  const g = sp.g, mine = sp.slots.get(g.myId);
  for (const c of g.roster?.list || []) {
    if (!c.ent?.alive) continue;
    if (!c.ent.remote) {
      const slot = sp.slots.get(c.id);
      if (!slot) continue;
      const gr = slot.grapple;
      if (gr.phase !== 'idle' && (gr.phase !== 'released' || gr.t < GRAPPLE.retractTime) &&
          (c.ent !== g.player || g.arsenal.current === 'grapple')) {
        const index = ropes;
        ropes = putRope(sp, ropes, c.ent, gr.rope.end, gr.rope.length, gr.rope.taut);
        if (c.ent === g.player && ropes > index) sp._fpRope = index;
      }
      if (c.ent !== g.player || sp._holdCam) drones = putDrone(sp, drones, slot.drone, c.team, slot.drone.bomb?.left > 0, c.id);
      continue;
    }
    const remote = sp.remote.get(c.id);
    if (!remote) continue;
    const gr = remote.sg;
    if (gr?.anchor && gr.phase !== 'idle' && droneInRange(c.ent.body, gr.anchor, GRAPPLE.range, 3)) {
      ropes = putRope(sp, ropes, c.ent, gr.anchor, gr.length, gr.phase === 'reeling' || gr.phase === 'attached');
    }
    if (remote.sb && g.time - remote.at < FX.beamHold) {
      const a = sp._muzzle(c.ent, sp._v), b = remote.sb;
      sp._noteBeam(a.x, a.y, a.z, b[0], b[1], b[2]);
    }
    drones = putDrone(sp, drones, remote.sd, c.team, remoteCarries(sp, c.id, remote), c.id);
  }
  sp.draw?.sync(sp._view, dt, sp.cheap());
  paintHud(sp, mine);
  for (const beam of sp._beams) beam.on = false;
}
