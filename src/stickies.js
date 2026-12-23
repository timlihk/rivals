// LIMPET remote charges: thrown on a short arc, they stick to the first thing they touch (walls, floors,
// props, or the opponent, whom they then ride along with), blink and beep once armed, and all go off
// together (a short chain) when their thrower presses alt-fire. Blasts go through blast.js, so damage,
// self-damage and LAN ownership work like the other explosives.
// owner: the thrower's combatant id; stuck: 'world' or the combatant id it rides on (any combatant).
// LAN: the thrower sends 'stk' { p, v, id, s } for each throw and 'stkb' { id, p, s } for each detonation;
// the other side simulates its copies (keyed by s and id, visual only) and blows them up where the thrower says.
import * as THREE from 'three';
import { NET, STICKY } from './config.js';
import { buildCharge } from './models.js';
import { blast } from './blast.js';

const _hit = {}, _d = new THREE.Vector3(), _n = new THREE.Vector3(), _q = new THREE.Quaternion();
const UP = new THREE.Vector3(0, 1, 0);
const SKIN = 0.03;
const r2 = (v) => Math.round(v * 100) / 100;

export class Stickies {
  constructor(game) {
    this.game = game;
    this.list = [];
    this.nextId = 1;
  }

  // charges a thrower has out (in flight or stuck)
  count(owner) { let n = 0; for (const c of this.list) if (c.owner === owner) n++; return n; }
  armed(owner) { return this.list.filter((c) => c.owner === owner && c.age >= STICKY.arm); }

  spawn(pos, vel, owner, def, id = 0) {
    const g = this.game, mesh = buildCharge(g.MM);
    mesh.traverse((o) => { if (o.isMesh) o.castShadow = true; });
    mesh.position.copy(pos);
    g.scene.add(mesh);
    const c = { id: id || this.nextId++, owner, def, mesh, light: mesh.getObjectByName('light'), pos: pos.clone(), vel: vel.clone(), stuck: null, off: new THREE.Vector3(), age: 0, beepT: STICKY.arm };
    this.list.push(c);
    if (g.mp && g.roster.isMine(owner)) g.net.send({ t: 'stk', p: [r2(pos.x), r2(pos.y), r2(pos.z)], v: [r2(vel.x), r2(vel.y), r2(vel.z)], id: c.id, s: owner });
    return c;
  }

  // fly one charge on its own for t s (a remote copy catching up with the thrower's real one)
  advance(c, t) {
    for (let left = t; left > 1e-4 && !c.stuck; left -= NET.ffStep) { const h = Math.min(NET.ffStep, left); c.age += h; this._fly(c, h); }
  }

  clear() {
    for (const c of this.list) this.game.scene.remove(c.mesh);
    this.list.length = 0;
  }

  // a combatant left: its own charges vanish, charges riding on it drop where it stood
  forget(id) {
    for (const c of this.list) if (c.stuck === id) c.stuck = 'world';
    for (const c of this.list.filter((x) => x.owner === id)) this.game.scene.remove(c.mesh);
    this.list = this.list.filter((x) => x.owner !== id);
  }

  // set off every armed charge of this thrower, one after the other; returns how many
  detonate(owner) {
    const arm = this.armed(owner);
    arm.forEach((c, i) => { c.fuse = i * STICKY.chain; });
    return arm.length;
  }

  // another player's charge (thrower s) went off on their screen
  boom(s, id, p, quiet = false) {
    const c = this.list.find((x) => x.owner === s && x.id === id && !this.game.roster.isMine(s));
    if (!c) return;
    c.pos.set(p[0], p[1], p[2]);
    this._boom(c, quiet);
  }

  update(dt) {
    for (let i = this.list.length - 1; i >= 0; i--) {
      const c = this.list[i];
      c.age += dt;
      if (c.fuse !== undefined) { c.fuse -= dt; if (c.fuse <= 0) { this._boom(c); continue; } }
      if (!c.stuck) this._fly(c, dt);
      else if (c.stuck !== 'world') this._ride(c);
      this._blink(c, dt);
    }
  }

  _fly(c, dt) {
    const g = this.game, def = c.def;
    c.vel.y -= def.gravity * dt;
    const sp = c.vel.length(), step = sp * dt;
    if (sp < 1e-4) return;
    _d.copy(c.vel).multiplyScalar(1 / sp);
    let maxT = step, who = null;
    const wall = g.physics.raycast(c.pos.x, c.pos.y, c.pos.z, _d.x, _d.y, _d.z, step + SKIN, _hit);
    if (wall) maxT = _hit.t;
    // the thrower's targets (a copy of another player's charge sticks to them on this screen too)
    const h = g.roster.rayHit(c.owner, c.pos.x, c.pos.y, c.pos.z, _d.x, _d.y, _d.z, maxT + STICKY.hitRadius);
    if (h) { maxT = h.t; who = h.c; }
    if (!wall && !who) { c.pos.addScaledVector(c.vel, dt); c.mesh.position.copy(c.pos); c.mesh.rotation.x += dt * 9; return; }
    c.pos.addScaledVector(_d, Math.max(0, maxT - SKIN));
    if (who) {
      const body = who.ent.body;
      c.stuck = who.id; c.off.set(c.pos.x - body.x, c.pos.y - body.y, c.pos.z - body.z);
      _n.copy(_d).negate();
    } else { c.stuck = 'world'; _n.set(_hit.nx, _hit.ny, _hit.nz); }
    c.vel.set(0, 0, 0);
    c.mesh.position.copy(c.pos);
    c.mesh.quaternion.copy(_q.setFromUnitVectors(UP, _n));
    g.audio.special('stick', g.distTo(c.pos.x, c.pos.z), g.panTo(c.pos.x, c.pos.z));
  }

  // stuck on a player: follow them (and stay where they fell if they die)
  _ride(c) {
    const rc = this.game.roster.get(c.stuck), who = rc && rc.ent;
    if (!who || !who.alive) { c.stuck = 'world'; return; }
    const b = who.body;
    c.pos.set(b.x + c.off.x, b.y + c.off.y, b.z + c.off.z);
    c.mesh.position.copy(c.pos);
  }

  _blink(c, dt) {
    if (!c.light) return;
    if (c.age < STICKY.arm) { c.light.visible = false; return; }
    c.beepT -= dt;
    c.light.visible = c.beepT > STICKY.beep * 0.6;
    if (c.beepT <= 0) {
      c.beepT = STICKY.beep;
      const g = this.game;
      g.audio.special('beep', g.distTo(c.pos.x, c.pos.z), g.panTo(c.pos.x, c.pos.z));
    }
  }

  _boom(c, quiet = false) {
    const g = this.game, i = this.list.indexOf(c);
    if (i < 0) return;
    this.list.splice(i, 1);
    g.scene.remove(c.mesh);
    if (quiet) return;
    if (g.mp && g.roster.isMine(c.owner)) g.net.send({ t: 'stkb', id: c.id, s: c.owner, p: [r2(c.pos.x), r2(c.pos.y), r2(c.pos.z)] });
    const d = c.def;
    blast(g, c.pos, { radius: d.radius, dmg: d.dmg, owner: c.owner, weapon: d.id, selfMul: d.selfMul, big: false });
  }
}
