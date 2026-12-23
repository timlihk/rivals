// Capture the Flag in the kill replay (src/killcam_flags.js): a recorded carrier wears the enemy flag, a flag
// nobody carried in the recording keeps its live place only at its base; a fallen carrier's flag lies where it fell.
import test from 'node:test';
import assert from 'node:assert/strict';
import { KillcamFlags } from '../src/killcam_flags.js';
import { FLAG } from '../src/ctf_rules.js';
import { killcamOn } from '../src/killcam_plan.js';

const mesh = () => ({ visible: true, position: { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } }, rotation: { set() {} } });
const view = () => ({ flags: [{ root: mesh() }, { root: mesh() }], beams: [0, 1].map(() => ({ drop: mesh(), ring: mesh(), carry: mesh() })) });
const st = (s0, s1) => ({ flags: [{ s: s0 }, { s: s1 }] });
const hider = () => { const hidden = []; return { hidden, hide: (m) => { if (m.visible) { m.visible = false; hidden.push(m); } } }; };

test('a recorded carrier of team 0 wears team 1 flag on its back, whatever the live state', () => {
  const f = new KillcamFlags(), v = view(), h = hider();
  f.clear(); f.carry(0, { x: 10, y: 0, z: 5, yaw: 0 });
  f.place(v, st(FLAG.home, FLAG.dropped), h.hide);
  const r = v.flags[1].root;
  assert.equal(r.visible, true);
  assert.ok(Math.abs(r.position.x - 10) < 0.01 && r.position.y > 0.5 && r.position.z > 5, 'on the back, above the feet');
  assert.equal(v.flags[0].root.visible, true, 'the other flag at home stays');
  assert.ok(h.hidden.includes(v.beams[1].drop), 'the live dropped marker is hidden');
});

test('nobody carries it in the recording: home stays, a flag carried or dropped now is hidden', () => {
  const v = view(), h = hider(), f = new KillcamFlags();
  f.clear(); f.place(v, st(FLAG.carried, FLAG.dropped), h.hide);
  assert.equal(v.flags[0].root.visible, false, 'carried by someone now: not where the replay is');
  assert.equal(v.flags[1].root.visible, false, 'dropped later: not yet');
  const v2 = view(), h2 = hider();
  f.place(v2, st(FLAG.home, FLAG.home), h2.hide);
  assert.equal(h2.hidden.length, 0, 'flags at home stay');
});

test('a carrier that falls drops the flag where it fell, even if someone picked it up since', () => {
  const f = new KillcamFlags(), v = view(), h = hider();
  f.clear(); f.carry(0, { x: 18, y: 0, z: 9, yaw: 1 }, true);
  f.place(v, st(FLAG.home, FLAG.carried), h.hide);
  const r = v.flags[1].root;
  assert.equal(r.visible, true);
  assert.deepEqual([r.position.x, r.position.y, r.position.z], [18, 0, 9], 'on the ground where it fell, not on the back');
  assert.ok(h.hidden.includes(v.beams[1].carry), "the live carrier's column is hidden");
});

test('the replay plays in Capture the Flag', () => {
  assert.equal(killcamOn({}, {}, 'ctf'), true);
});
