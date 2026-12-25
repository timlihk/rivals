// What everybody sees and hears of a drone being hit and shot down (sorties only: a tune with `warn`; the classic
// drone says nothing, as before). The pilot's page decides that its drone is gone, so it also tells the others: the
// state message carries `sx` [x, y, z, shooterId] for a moment (as the dive's `se` does). Every page pops the wreck
// there once; the shooter's page adds DRONE DOWN.
import * as THREE from 'three';
import { DRONE } from './config_specials.js';
import { droneTune } from './drone_rules.js';
import { droneInRange } from './specials_logic.js';

const PIECES = 7, PIECE = { size: 0.05, life: 2.2, up: 2.4, side: 4 }; // the wreck's bits: count, m, s, m/s
const GREY = [0.05, 0.055, 0.06];
const CRASH = { range: 60, gain: 0.3 };                                // m the crash is heard, loudness close by
const _at = new THREE.Vector3(), _vel = new THREE.Vector3();
const r2 = (n) => Math.round(n * 100) / 100;

/** The pilot's page (the host for its bots): the drone was shot down at pos by slot.droneHitBy. */
export function noteDown(sp, ownerId, pos) {
  const slot = sp.slots.get(ownerId), warn = droneTune(sp.g).warn;
  if (!slot || !warn) return;
  const by = Number.isInteger(slot.droneHitBy) ? slot.droneHitBy : 0;
  slot.down = [r2(pos.x), r2(pos.y), r2(pos.z), by];
  slot.downUntil = sp.g.time + warn.downHold;
  showDown(sp, ownerId, pos, by);
}

/** A remote pilot's state: play its shot-down record once, if it is near the drone's last accepted pose. */
export function readDown(sp, id, rec, sx) {
  const warn = droneTune(sp.g).warn, fresh = !!sx && !rec.down;
  rec.down = !!sx;
  if (!fresh || !warn || !rec.sd) return;
  const pos = { x: sx[0], y: sx[1], z: sx[2] };
  if (droneInRange(rec.sd.pos, pos, warn.downSlack, DRONE.radius)) showDown(sp, id, pos, sx[3]);
}

function showDown(sp, ownerId, pos, by) {
  const g = sp.g;
  _at.set(pos.x, pos.y, pos.z);
  if (g.fx?.energyHit) g.fx.energyHit(_at, 0, 1, 0, [2.6, 1.1, .3]);
  g.fx?.drones?.down(_at); // the airframe falls, smoking, and lies where it lands (src/fx_drone.js)
  if (g.fx?.addDebris) for (let i = 0; i < PIECES; i++) {
    _vel.set((Math.random() - .5) * PIECE.side, Math.random() * PIECE.up, (Math.random() - .5) * PIECE.side);
    g.fx.addDebris(_at, _vel, PIECE.size, GREY, PIECE.life, sp._floor(pos.x, pos.y, pos.z));
  }
  crash(g, pos);
  if (by !== g.myId || ownerId === g.myId) return;
  g.hud?.hitmarker?.('kill');
  g.audio?.kill?.();
  sp.droneNote?.('down');
}

function crash(g, pos) {
  const near = Math.max(0, 1 - g.distTo?.(pos.x, pos.z) / CRASH.range);
  if (!(near > 0) || !g.audio?.tone) return;
  const gain = CRASH.gain * near * near, pan = g.panTo(pos.x, pos.z);
  g.audio.tone({ f0: 900, f1: 70, dur: .55, gain, type: 'sawtooth', pan });
  g.audio.noise?.({ type: 'bandpass', f0: 1700, f1: 300, q: .7, dur: .35, gain, pan, rev: .3 });
}

/** The local shooter's round met a drone: the ordinary hit marker, number and tick (src/hits.js). */
export function droneHitFeedback(g, point, dmg) {
  if (!droneTune(g).warn || g.state !== 'live') return;
  if (point) g.hud?.num?.(point, dmg, false);
  g.hud?.hitmarker?.('hit');
  g.audio?.hit?.(false);
}
