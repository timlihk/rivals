// A receipt can acknowledge only a contact the shooter already saw. No point or zone on the wire.
// A hit on a REMOTE human shows a faint "pending" marker at the shooter's local hit detection and upgrades
// to the full marker + number + sound when the victim's receipt arrives; a refusal, a rejected receipt or
// the receipt timeout drops the pending marker quietly (no number, no kill credit, ever).
import { Vector3 } from 'three';
import { NET, NET_LIMITS } from './config_net.js';

const clip = new Vector3();

// The receipt (and its pending marker) expire after a full player-to-player round trip plus the victim's
// render delay: the same 2x bound the old code used, now against the wider hitWindow.
const pendingMs = () => 2 * NET.hitWindow;

export function visibleContact(g, point) {
  if (!point || !g.camera?.projectionMatrix || !g.player.alive) return false;
  const eye = g.camera.position;
  clip.copy(point).project(g.camera);
  return Math.max(Math.abs(clip.x), Math.abs(clip.y), Math.abs(clip.z)) <= 1 &&
    eye.distanceTo(point) <= (g.weather?.range ?? Infinity) &&
    g.physics.los(eye.x, eye.y, eye.z, point.x, point.y, point.z);
}

// the faint marker (same shape, reduced opacity, no number) and a soft tick, shown at local hit detection
function markPending(g, hit) {
  hit.marker = g.hud?.pendingHit?.(hit.zone === 'head') ?? null;
  g.audio?.pending?.();
}

// remove one pending marker quietly (no number, no sound); keeps the queue entry if asked not to delete
function dropMarker(g, hit) {
  if (!hit || !hit.marker) return;
  g.hud?.dropPending?.(hit.marker);
  hit.marker = null;
}

export function expectReceipt(g, c, point, amount, zone, weapon) {
  const queue = g.pendingHits ??= new Map();
  if (queue.size >= NET_LIMITS.pendingHits) dropPending(g, queue.keys().next().value);
  g.hitSeq = (g.hitSeq || 0) % NET_LIMITS.objId + 1;
  const q = g.hitSeq;
  const hit = { c, point: new Vector3().copy(point), body: new Vector3().copy(c.ent.body),
    max: Math.round(amount * 10) / 10, zone, weapon, life: c.ent.life, local: g.player.life,
    match: g.tdm?.id ?? g.mpId, round: g.round, time: g.time, marker: null };
  queue.set(q, hit);
  markPending(g, hit);
  // a receipt that never comes: drop the marker after the same bound the receipt expires under
  if (g.later) g.later(pendingMs() / 1000, () => dropPending(g, q));
  return q;
}

// remove a pending hit and its marker (refusal, timeout, queue eviction)
export function dropPending(g, q) {
  const hit = g.pendingHits?.get(q);
  if (!hit) return;
  g.pendingHits.delete(q);
  dropMarker(g, hit);
}

// a new round / match: every pending marker goes, so none lingers into the next life
export function clearPendingHits(g) {
  const queue = g.pendingHits;
  if (!queue) return;
  for (const hit of queue.values()) dropMarker(g, hit);
  queue.clear();
}

export function reportLoss(g, d, c, before) {
  const loss = Math.min(d.dmg, before - c.ent.hp);
  if (d.q && loss > 0) g.net.send({ t:'hurtAck', v:d.v, s:d.s, l:d.l, q:d.q, loss, kill:!c.ent.alive });
}

export function receiveReceipt(g, d) {
  const hit = g.pendingHits?.get(d.q);
  if (!hit || d.s !== g.myId || hit.c.id !== d.v || d.l !== hit.life) return;
  g.pendingHits.delete(d.q);
  const c = g.roster.get(d.v), age = g.time - hit.time;
  if (c !== hit.c || c.ent.life !== hit.life || g.player.life !== hit.local ||
      hit.match !== (g.tdm?.id ?? g.mpId) || hit.round !== g.round ||
      age < 0 || age * 1000 > pendingMs() || !(d.loss > 0 && d.loss <= hit.max) ||
      (g.state !== 'live' && !(d.kill && g.state === 'roundEnd')) ||
      !visibleContact(g, hit.point)) { dropMarker(g, hit); return; }
  // Also reject a target that has moved behind cover during the round trip.
  if (!visibleContact(g, hit.body.subVectors(c.ent.body, hit.body).add(hit.point))) { dropMarker(g, hit); return; }
  // confirmed: clear the faint marker, then the full marker + number + normal sound
  dropMarker(g, hit);
  g._hitFeedback(hit.point, d.loss, hit.zone, hit.weapon, d.kill, hit.c.id);
}
