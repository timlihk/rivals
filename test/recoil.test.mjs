import test from 'node:test';
import assert from 'node:assert/strict';
import { RecoilState, patternKick, RECOVER_DELAY } from '../src/recoil.js';
import { WEAPONS } from '../src/config.js';
import { RECOIL_RETURN } from '../src/config_gunfeel.js';

const half = () => 0.5; // jitter-free
const pat = WEAPONS.ar.recoil;

test('pattern is deterministic: climb eases off and the drift repeats', () => {
  const a = [], b = [];
  const r1 = new RecoilState(), r2 = new RecoilState();
  for (let i = 0; i < 30; i++) { a.push({ ...r1.kick(pat, 1, half, {}) }); b.push({ ...r2.kick(pat, 1, half, {}) }); }
  assert.deepEqual(a, b);
  assert.ok(a[0].pitch > a[10].pitch && a[10].pitch > a[29].pitch * 0.99);
  assert.ok(Math.abs(a[29].pitch - pat.upEnd) < 0.02);
  const p1 = patternKick(pat, 3, {}), p2 = patternKick(pat, 3 + pat.sidePeriod, {});
  assert.ok(Math.abs(p1.yaw - p2.yaw) < 1e-9, 'drift is periodic');
});

test('jitter is small next to the pattern', () => {
  const r = new RecoilState();
  const k = r.kick(pat, 1, () => 0.999, {});
  assert.ok(Math.abs(k.pitch - pat.up) <= pat.jitter);
});

test('a 30-round spray climbs several degrees and only part of it recovers', () => {
  const r = new RecoilState();
  let climb = 0;
  for (let i = 0; i < 30; i++) { climb += r.kick(pat, 0.8, half, {}).pitch; r.update(WEAPONS.ar.interval, {}); }
  assert.ok(climb > 4 && climb < 9, `climb ${climb}`);
  let back = 0;
  const o = {};
  for (let i = 0; i < 180; i++) back += r.update(1 / 60, o).pitch;
  assert.ok(Math.abs(back - climb * pat.recover) < 0.05, `recovered ${back} of ${climb}`);
  assert.ok(back < climb * 0.5, 'less than half comes back by itself');
});

test('no recovery while still firing, then the pattern restarts after a pause', () => {
  const r = new RecoilState(), o = {};
  r.kick(pat, 1, half, {});
  assert.equal(r.update(RECOVER_DELAY * 0.5, o).pitch, 0);
  for (let i = 0; i < 5; i++) r.kick(pat, 1, half, {});
  assert.equal(r.index, 6);
  r.update(pat.reset + 0.01, o);
  assert.equal(r.index, 0);
  const first = r.kick(pat, 1, half, {});
  assert.ok(Math.abs(first.pitch - patternKick(pat, 0, {}).pitch) < 1e-9);
});

test('modifier scales the kick', () => {
  const a = new RecoilState().kick(pat, 1, half, {}), b = new RecoilState().kick(pat, 0.5, half, {});
  assert.ok(Math.abs(b.pitch - a.pitch * 0.5) < 1e-9);
});

// the standard rules' return (RECOIL_RETURN): all of the climb, soon, and never past where the player aims
const spray = (r, n = 8) => { let climb = 0; for (let i = 0; i < n; i++) { climb += r.kick(pat, 1, half, {}).pitch; r.update(WEAPONS.ar.interval, {}); } return climb; };
const settle = (r, secs) => { let back = 0; const o = {}; for (let t = 0; t < secs; t += 1 / 60) back += r.update(1 / 60, o).pitch; return back; };

test('standard return: a burst climbs as before and is home within half a second', () => {
  const a = new RecoilState(), b = new RecoilState(); b.back = RECOIL_RETURN;
  const climb = spray(a);
  assert.equal(spray(b), climb, 'the climb while firing is unchanged');
  assert.ok(climb - settle(b, 0.5) < 0.1 * climb);
  assert.ok(climb - settle(a, 0.5) > 0.5 * climb, 'the partial return is still there without it');
});

test('standard return: what the player pulled down is not taken twice', () => {
  const r = new RecoilState(); r.back = RECOIL_RETURN;
  const climb = spray(r);
  r.compensate(-climb * 0.75, 0);
  assert.ok(Math.abs(settle(r, 2) - climb * 0.25) < 0.01);
  const q = new RecoilState(); q.back = RECOIL_RETURN;
  spray(q); q.compensate(-20, 0);
  assert.equal(settle(q, 1), 0, 'a full pull or a flick away leaves the aim alone');
  const u = new RecoilState(); u.back = RECOIL_RETURN;
  const c = spray(u); u.compensate(5, 0);
  assert.ok(Math.abs(settle(u, 2) - c) < 0.01, 'moving with the climb changes nothing');
});
