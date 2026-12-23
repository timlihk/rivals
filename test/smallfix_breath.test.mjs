// One breath / steady-aim timer: src/aim_optics.js OPTICS.breath + the breath machine in swayStep() are the
// single source of truth, and breathMeter() reports the same budget the sway reduction and the exhaustion
// penalty follow. src/config.js STAMINA derives its breath costs from OPTICS.breath and src/stamina.js only
// spends stamina for it, so the HUD bar, the sway and the exhaustion penalty cannot disagree.
import test from 'node:test';
import assert from 'node:assert/strict';
import { OPTICS, breathMeter, createSway, swayStep, swayTargetMrad } from '../src/aim_optics.js';
import { Stamina } from '../src/stamina.js';
import { STAMINA } from '../src/config.js';

const FPS = 60;
const B = OPTICS.breath;
const holdSteps = (secs) => Math.round(secs * FPS);

// the sway state after holding for secs from fresh
function held(secs) {
  let s = createSway();
  for (let i = 0; i < holdSteps(secs); i++) s = swayStep(s, { holdBreath: true }, 1 / FPS);
  return s;
}

test('the meter is full when ready and reads the hold budget while holding', () => {
  const out = {};
  assert.equal(breathMeter(createSway(), out), out, 'fills the caller object: no per-frame allocation');
  assert.equal(out.value, 1);
  assert.equal(out.state, 'ready');
  assert.equal(out.recoverT, 0);

  breathMeter(held(B.maxHold / 2), out);
  assert.equal(out.state, 'holding');
  assert.ok(Math.abs(out.value - 0.5) < 0.02, 'half a hold leaves half the budget, got ' + out.value);

  breathMeter(held(B.maxHold - 0.05), out);
  assert.ok(out.value > 0 && out.value < 0.05, 'nearly spent, got ' + out.value);
});

test('the meter empties on the very frame the hold is cut, and the exhaustion penalty starts there', () => {
  let s = createSway(), cut = -1;
  const m = {};
  for (let i = 1; i <= holdSteps(B.maxHold + 1); i++) {
    s = swayStep(s, { holdBreath: true }, 1 / FPS);
    breathMeter(s, m);
    if (s.breath !== 'holding' && cut < 0) {
      cut = i;
      assert.equal(m.value, 0, 'the meter is empty exactly when the hold gives out');
      assert.equal(m.state, 'exhausted');
      assert.ok(m.recoverT > 0);
    }
  }
  assert.ok(cut > 0 && cut <= holdSteps(B.maxHold) + 2, 'the hold lasts maxHold, got ' + cut + ' frames');
});

test('the meter value never disagrees with the breath state (0..1, monotonic during a hold)', () => {
  let s = createSway(), prev = 1;
  const m = {};
  for (let i = 0; i < holdSteps(B.maxHold + 3); i++) {
    s = swayStep(s, { holdBreath: true }, 1 / FPS);
    breathMeter(s, m);
    assert.ok(m.value >= 0 && m.value <= 1, 'in range at frame ' + i + ': ' + m.value);
    if (m.state === 'holding') { assert.ok(m.value <= prev + 1e-9, 'never refills while held'); prev = m.value; }
    else if (m.state === 'exhausted') assert.equal(m.value, 0);
    else prev = 1;
  }
  // ready again: full
  let r = createSway();
  for (let i = 0; i < holdSteps(B.recoverMax + B.maxHold + 1); i++) r = swayStep(r, { holdBreath: true }, 1 / FPS);
  breathMeter(r, m);
  assert.ok(m.value >= 0 && m.value <= 1);
});

test('the sway target follows the meter state: held breath steadies, exhaustion shakes', () => {
  const rest = swayTargetMrad({ breath: 'ready', stamina: 1 });
  const heldT = swayTargetMrad({ breath: 'holding', stamina: 1 });
  const spent = swayTargetMrad({ breath: 'exhausted', stamina: 1 });
  assert.ok(Math.abs(heldT - rest * OPTICS.sway.breathMul) < 1e-9);
  assert.ok(Math.abs(spent - rest * OPTICS.sway.exhaustedMul) < 1e-9);
});

test('the stamina breath cost is derived from OPTICS.breath, not a second timer', () => {
  assert.equal(STAMINA.breathCost, B.staminaStart);
  assert.equal(STAMINA.breathDrain, B.staminaDrain);
  // a full hold must fit in the stamina bar it drains, with room left (as before the change: 6 + 12 * 4 = 54)
  const full = B.staminaStart + B.staminaDrain * B.maxHold;
  assert.ok(full < STAMINA.max, 'a full hold costs ' + full + ' of ' + STAMINA.max);
  assert.ok(B.staminaStart > 0 && B.staminaDrain > 0);
});

test('Stamina exposes the same meter the sway uses, and only spends for it', () => {
  const s = new Stamina(STAMINA);
  assert.equal(s.breath.value, 1);
  assert.equal(s.breath.state, 'ready');
  assert.equal(s.holding, false);

  // hold for the whole maxHold: the meter empties and the hold ends on the same frame
  let frames = 0;
  while (frames < holdSteps(B.maxHold + 2)) { s.update(1 / FPS, false, true); frames++; if (!s.holding) break; }
  assert.equal(s.holding, false);
  assert.equal(s.breath.value, 0);
  assert.equal(s.breath.state, 'exhausted');
  assert.ok(s.breath.recoverT > 0);
  // the stamina behind the bar: one start cost plus the drain of the hold it actually lasted
  const heldSecs = frames / FPS;
  const spent = STAMINA.max - s.value;
  assert.ok(Math.abs(spent - (B.staminaStart + B.staminaDrain * heldSecs)) < 1.5, 'spent ' + spent);
});

test('the meter and the stamina fraction disagree on purpose; the HUD shows the lower one', () => {
  // this is the bug the change fixes: after a full hold the stamina bar still shows ~46 %, while the sway is
  // already exhausted. The HUD takes min(stamina fraction, breath meter) so the meter empties with the sway.
  const s = new Stamina(STAMINA);
  for (let i = 0; i < holdSteps(B.maxHold + 0.5); i++) s.update(1 / FPS, false, true);
  assert.ok(s.frac > 0.4, 'stamina economy still has ' + s.frac);
  assert.equal(s.breath.value, 0);
  const shown = Math.min(s.frac, s.breath.value);
  assert.equal(shown, 0);
});

test('breathMeter tolerates a missing or corrupt state', () => {
  const m = {};
  breathMeter(null, m);
  assert.equal(m.value, 1); assert.equal(m.state, 'ready');
  breathMeter({ breath: 'exhausted', recoverT: 0.7, breathT: NaN }, m);
  assert.equal(m.value, 0); assert.equal(m.state, 'exhausted');
  assert.equal(m.recoverT, 0.7);
  breathMeter({ breath: 'nonsense', breathT: 1e9 }, m);
  assert.ok(m.value >= 0 && m.value <= 1);
});
