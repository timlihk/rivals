// Moving parts of the special weapons in first person (called from viewmodel.js animateParts) and on
// the opponent's third-person gun: minigun barrels, grenade-launcher drum, crossbow string and loaded
// bolt, flamethrower pilot light, and the round-2 parts: glowing cores / coils (glow, free-turning spin
// rings), the loaded disc, the pod's rockets and lock screen, the held charge, its light and the detonator
// button. Part names come from the builders (weapon_models_*.js).
import { clamp, damp } from './config.js';
import { FP_CHARGE } from './viewmodel_config.js';

const smooth = (t) => t * t * (3 - 2 * t);
const seg = (a, b, x) => smooth(clamp((x - a) / (b - a), 0, 1));
const _o = { spin: 0, drum: 0, loaded: true, reloadF: -1, flame: false, dt: 0, firing: false, ammo: 0, lock: 0, charge: true, press: false };
const SCREEN = { idle: [0.1, 0.5, 0.2], locking: [1.0, 0.7, 0.1], locked: [1.0, 0.12, 0.08] };

// m: weapon model (view model or third-person gun); o: { spin (rad), drum (rad), loaded, reloadF (0..1 or
// -1 when not reloading), flame (bool), dt, firing (lightning / orbs), ammo, lock (0..1), charge (a charge
// in hand), press (detonator pressed) }
export function poseSpecialParts(m, o) {
  const P = m.parts;
  if (P.glow || P.rockets || P.screen || P.disc) poseRound2(m, P, o);
  else if (P.spin) P.spin.rotation.z = o.spin;
  if (P.drum) P.drum.rotation.z = o.drum;
  if (P.arrow) P.arrow.visible = o.loaded && !(o.reloadF >= 0 && o.reloadF < 0.75);
  if (P.string && m.stringTravel) {
    if (m.baseStringZ === undefined) m.baseStringZ = P.string.position.z;
    // released after the shot; drawn back again in the first half of the reload
    const released = o.reloadF >= 0 ? 1 - seg(0.15, 0.6, o.reloadF) : o.loaded ? 0 : 1;
    P.string.position.z = m.baseStringZ - m.stringTravel * released;
  }
  if (P.pilot) {
    const k = o.flame ? 1.6 + Math.random() * 0.8 : 0.8 + Math.random() * 0.4;
    P.pilot.scale.setScalar(k);
  }
}

// first-person view model of the Arsenal
export function animateSpecial(ars, dt, st, m) {
  ars.drumAngle = damp(ars.drumAngle, ars.drumTarget, 14, dt);
  _o.spin = ars.spin.angle; _o.drum = ars.drumAngle;
  _o.loaded = st.ammo > 0;
  _o.reloadF = st.reloading ? st.reloadT / st.reloadDur : -1;
  _o.flame = ars.flameT > 0;
  _o.dt = dt; _o.firing = ars.arcT > 0 || (st.def.projectile === 'frost' && st.cooldown > 0);
  _o.ammo = st.ammo; _o.lock = ars.game.gadgets ? ars.game.gadgets.lock.p : 0;
  _o.charge = st.ammo > 0 && !(ars.chargeOut > 0) && !st.reloading; _o.press = ars.detonateT > 0;
  poseSpecialParts(m, _o);
  poseCharge(m, _o);
  // the hand that holds a charge (it rides the part: viewmodel_grips.js follow.ride) goes down out of the picture
  // when it is empty and brings the next one up, instead of waiting open and empty in the middle of the view
  const c = m.parts.charge;
  if (c) {
    if (m.baseChargeY === undefined) m.baseChargeY = c.position.y;
    m.chargeDown = damp(m.chargeDown || 0, _o.charge ? 0 : 1, _o.charge ? FP_CHARGE.up : FP_CHARGE.down, dt);
    c.position.y = m.baseChargeY - FP_CHARGE.drop * smooth(clamp(m.chargeDown, 0, 1));
  }
}

// energy cores, rings, disc, rockets, lock screen and the charge in hand
function poseRound2(m, P, o) {
  const dt = o.dt || 0;
  m.heat = damp(m.heat || 0, o.firing ? 1 : 0, o.firing ? 30 : 6, dt);
  m.ring = (m.ring || 0) + dt * (2 + 14 * m.heat);
  if (P.spin) P.spin.rotation.z = m.ring;
  const gm = P.glow && P.glow.material;
  if (gm && gm.emissiveIntensity !== undefined) gm.emissiveIntensity = 0.4 + m.heat * (3 + Math.random() * 1.5);
  if (P.disc) { P.disc.visible = o.loaded && o.reloadF < 0; P.disc.rotation.y = m.ring * 2; }
  if (P.rockets) P.rockets.forEach((r, i) => { r.visible = i < o.ammo && !(o.reloadF >= 0 && i >= Math.floor(o.reloadF * P.rockets.length)); });
  if (P.screen && P.screen.material && P.screen.material.emissive) {
    const c = o.lock >= 1 ? SCREEN.locked : o.lock > 0 ? SCREEN.locking : SCREEN.idle;
    P.screen.material.emissive.setRGB(c[0], c[1], c[2]);
  }
}

// held charge, its blinking light and the detonator button (no glow part on the charges)
export function poseCharge(m, o) {
  const P = m.parts;
  if (P.charge) P.charge.visible = o.charge;
  if (P.light) P.light.visible = o.charge && (performance.now() % 800) < 400;
  if (P.button) {
    if (m.baseButtonY === undefined) m.baseButtonY = P.button.position.y;
    P.button.position.y = m.baseButtonY - (o.press ? 0.004 : 0);
  }
}
