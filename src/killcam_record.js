// Records what the kill replay needs: every combatant's drawn pose (the model's place and
// facing, the eye, aim, speed, crouch, gun, a flying drone) at KILLCAM.rate, the grenades and rockets in flight,
// and every shot and blast as it is shown on this client. A puppet's pose is what its interpolated snapshots
// already drew here, a bot's is local, so the victim's own machine builds the replay from what it already has:
// nothing is added to the network. Writes into the preallocated ring (src/killcam_ring.js): no garbage.
import { KILLCAM } from './config_killcam.js';
import { WEAPONS } from './config.js';
import {
  createRing, clearRing, slotFor, beginSample, writePose, writeItem, pushEvent,
  F_ALIVE, F_GROUND, F_DRONE, F_FLAG, EV_SHOT, EV_BLAST,
} from './killcam_ring.js';

const ITEM_KINDS = ['frag', 'g40', 'rocket', 'bolt', 'arrow', 'other'];
const itemKind = (k) => { const i = ITEM_KINDS.indexOf(k); return i < 0 ? ITEM_KINDS.length - 1 : i; };
export const itemKindName = (i) => ITEM_KINDS[i] || 'other';

// a combatant's flying drone (src/specials_play_net.js dronePose, with its heading): the local slot or the
// pilot's replicated state
function droneOf(sp, id) {
  if (!sp) return null;
  const s = sp.slots && sp.slots.get(id);
  if (s && s.drone && s.drone.present && s.drone.phase !== 'idle') return s.drone;
  const r = sp.remote && sp.remote.get(id);
  return r && r.sd && r.sd.phase && r.sd.phase !== 'idle' ? r.sd : null;
}

export class KillcamRecorder {
  constructor(game, cfg = KILLCAM) {
    this.g = game; this.cfg = cfg;
    this.ring = createRing({ cap: Math.ceil(cfg.keep * cfg.rate) + 2, slots: cfg.slots, items: cfg.items, events: cfg.events });
    this.gunIds = Object.keys(WEAPONS);
    this.gunIndex = new Map(this.gunIds.map((id, i) => [id, i]));
    this.last = -Infinity;
    this.src = { flags: 0, x: 0, y: 0, z: 0, yaw: 0, pitch: 0, ex: 0, ey: 0, ez: 0, vx: 0, vz: 0, crouch: 0, gun: 0, dx: 0, dy: 0, dz: 0, dyaw: 0, dpitch: 0 };
    this.eye = { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; }, setY(y) { this.y = y; return this; } };
    this._off = [];
    this._onShot = (o) => this.shot(o);
    this._onBlast = (e) => this.blast(e);
  }

  // listen to the effects (src/fx.js 'shot' / 'blast'); again after a new arena made a new fx
  attach(fx) {
    if (this.fx === fx) return;
    this.detach();
    this.fx = fx;
    if (fx && typeof fx.on === 'function') this._off = [fx.on('shot', this._onShot), fx.on('blast', this._onBlast)];
  }
  detach() { for (const off of this._off) off(); this._off = []; this.fx = null; }

  reset() { clearRing(this.ring); this.last = -Infinity; }

  gunOf(id) { return this.gunIndex.has(id) ? this.gunIndex.get(id) : 0; }

  // per frame while a match runs: one sample every 1 / rate s of game time
  tick() {
    const g = this.g, now = g.time, step = 1 / this.cfg.rate;
    if (now < this.last) this.reset(); // the clock went back: a new match
    if (!g.roster || !(now - this.last >= step - 1e-6)) return;
    // on the rate's grid while frames keep up (60 fps gives exactly 30 Hz), else from now
    this.last = now - this.last < 2 * step ? this.last + step : now;
    const R = this.ring, i = beginSample(R, now), list = g.roster.list;
    for (let k = 0; k < list.length; k++) {
      const c = list[k];
      if (!c.ent || !c.ent.body) continue;
      const slot = slotFor(R, c.id, now, this.cfg.keep);
      if (slot < 0) continue;
      writePose(R, i, slot, c.ent === g.player ? this._local(c.ent) : this._soldier(c));
    }
    this._items(i);
  }

  _local(p) {
    const s = this.src, b = p.body, e = p.eyePos(this.eye);
    s.flags = (p.alive ? F_ALIVE : 0) | (b.onGround ? F_GROUND : 0) | (p.ctfCarrier ? F_FLAG : 0);
    s.x = b.x; s.y = b.y; s.z = b.z; s.yaw = p.yaw; s.pitch = p.pitch;
    s.ex = e.x; s.ey = e.y; s.ez = e.z; s.vx = b.vx; s.vz = b.vz; s.crouch = p.crouchT || 0;
    s.gun = this.gunOf(this.g.arsenal && this.g.arsenal.current);
    this._drone(this.g.roster.localId);
    return s;
  }

  _soldier(c) {
    const s = this.src, ent = c.ent, b = ent.body, root = ent.model && ent.model.root;
    const e = typeof ent.eye === 'function' ? ent.eye(this.eye) : this.eye.set(b.x, b.y + 1.6, b.z);
    s.flags = (ent.alive ? F_ALIVE : 0) | (b.onGround ? F_GROUND : 0) | (ent.ctfCarrier ? F_FLAG : 0);
    s.x = root ? root.position.x : b.x; s.y = root ? root.position.y : b.y; s.z = root ? root.position.z : b.z;
    s.yaw = ent.yaw; s.pitch = ent.pitch;
    s.ex = e.x; s.ey = e.y; s.ez = e.z; s.vx = b.vx; s.vz = b.vz; s.crouch = ent.crouchT || 0;
    s.gun = this.gunOf(ent.current);
    this._drone(c.id);
    return s;
  }

  _drone(id) {
    const s = this.src, d = droneOf(this.g.specials, id);
    if (!d || !d.pos) { s.dx = s.dy = s.dz = s.dyaw = s.dpitch = 0; return; }
    s.flags |= F_DRONE;
    s.dx = d.pos.x; s.dy = d.pos.y; s.dz = d.pos.z; s.dyaw = d.yaw || 0; s.dpitch = d.pitch || 0;
  }

  _items(i) {
    const g = this.g, R = this.ring;
    const nades = g.nades ? g.nades.list : null, proj = g.proj ? g.proj.list : null;
    if (nades) for (let k = 0; k < nades.length; k++) {
      const n = nades[k];
      if (n.pos) writeItem(R, i, n.pos.x, n.pos.y, n.pos.z, n.owner | 0, itemKind(n.def ? 'g40' : 'frag'));
    }
    if (proj) for (let k = 0; k < proj.length; k++) {
      const p = proj[k];
      if (p.pos) writeItem(R, i, p.pos.x, p.pos.y, p.pos.z, p.owner | 0, itemKind(p.kind));
    }
  }

  // a shot as this client shows it (src/fx.js shot): muzzle and unit direction, exact for remote shooters too
  // (their 'shot' message carries the muzzle and the end points)
  shot(o) {
    if (this.muted || !o || !o.muzzle || !o.dir || !Number.isFinite(o.id)) return;
    const m = o.muzzle, d = o.dir;
    pushEvent(this.ring, this.g.time, EV_SHOT, o.id, m.x, m.y, m.z, d.x, d.y, d.z, this.gunOf(o.weapon));
  }

  // an explosion (src/blast.js): { pos, owner, big }
  blast(e) {
    if (this.muted || !e || !e.pos) return;
    const p = e.pos;
    pushEvent(this.ring, this.g.time, EV_BLAST, e.owner | 0, p.x, p.y, p.z, 0, 0, 0, e.big ? 1 : 0);
  }
}
