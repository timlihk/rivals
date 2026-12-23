// Drones per match (src/drone_stock.js, DRONE.perMatch): each loss kind spends one, a recall refunds, 0 blocks
// the launch, the menu / match end resets, 0 or a non-finite value means unlimited, bots follow the same rule.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DRONE } from '../src/config_specials.js';
import { createDrone, droneStep } from '../src/special_drone.js';
import { stockFull, lostIn, spendStock, spendOnDeath, canLaunch, stockShown, createStock } from '../src/drone_stock.js';

const DT = 1 / 60;
const v = (x, y, z) => ({ x, y, z });
const eye = v(0, 1.6, 0), pilot = v(0, 0, 0);
const fly = { pilot, floorY: 0, lookYaw: 0, lookPitch: 0 };

function airborne() {
  let s = droneStep(createDrone(), { deploy: true, eye, pilot, floorY: 0 }, DT);
  for (let i = 0; i < 40; i++) s = droneStep(s, fly, DT);
  assert.equal(s.phase, 'flying');
  return s;
}

test('the stock is DRONE.perMatch (10); 0, a negative or a non-finite value means unlimited', () => {
  assert.equal(DRONE.perMatch, 10);
  assert.equal(stockFull(), 10);
  assert.equal(stockFull(3), 3);
  assert.equal(stockFull(0), Infinity);
  assert.equal(stockFull(-1), Infinity);
  assert.equal(stockFull(Infinity), Infinity);
  assert.equal(stockFull(NaN), Infinity);
  assert.equal(stockFull(2.7), 2);
});

test('every loss kind spends one drone: shot down, dive, battery; a recall spends nothing', () => {
  let s = airborne();
  s = droneStep(s, { ...fly, damage: DRONE.hp }, DT);
  assert.equal(lostIn(s.events), 1, 'shot down');
  assert.equal(spendStock(10, s.events), 9);

  s = droneStep(airborne(), { ...fly, dive: true }, DT);
  s = droneStep(s, fly, DRONE.diveTime + 0.01);
  assert.ok(s.events.some((e) => e.type === 'destroyed' && e.reason === 'dive'));
  assert.equal(spendStock(10, s.events), 9, 'dive');

  s = droneStep(airborne(), fly, DRONE.batteryMax + 1);
  assert.ok(s.events.some((e) => e.type === 'battery'));
  assert.equal(spendStock(10, s.events), 9, 'battery');

  s = droneStep(airborne(), { ...fly, recall: true }, DT);
  assert.ok(s.events.some((e) => e.type === 'recall'));
  assert.equal(spendStock(10, s.events), 10, 'recall refunds');
  assert.equal(spendStock(0, [{ type: 'destroyed', reason: 'shot' }]), 0, 'never below 0');
  assert.equal(spendStock(Infinity, [{ type: 'battery' }]), Infinity, 'unlimited stays unlimited');
});

test('killed at the controls: the drone that was out is lost; an idle drone is not', () => {
  assert.equal(spendOnDeath(10, 'flying'), 9);
  assert.equal(spendOnDeath(10, 'deploying'), 9);
  assert.equal(spendOnDeath(10, 'diving'), 9);
  assert.equal(spendOnDeath(10, 'idle'), 10);
  assert.equal(spendOnDeath(0, 'flying'), 0);
  assert.equal(spendOnDeath(Infinity, 'flying'), Infinity);
});

test('at 0 the reducer refuses the launch (event refused / empty) and the HUD cannot deploy', () => {
  assert.equal(canLaunch(1), true);
  assert.equal(canLaunch(0), false);
  assert.equal(canLaunch(Infinity), true);
  const idle = droneStep(createDrone(), { eye, pilot, empty: true }, DT);
  assert.equal(idle.hud.canDeploy, false);
  const s = droneStep(createDrone(), { deploy: true, eye, pilot, floorY: 0, empty: true }, DT);
  assert.equal(s.phase, 'idle');
  assert.deepEqual(s.events, [{ type: 'refused', reason: 'empty' }]);
  const ok = droneStep(createDrone(), { deploy: true, eye, pilot, floorY: 0, empty: false }, DT);
  assert.equal(ok.phase, 'deploying');
});

test('stockShown: a number while limited, null while unlimited', () => {
  assert.equal(stockShown(7), 7);
  assert.equal(stockShown(0), 0);
  assert.equal(stockShown(Infinity), null);
});

test('createStock: per combatant id, spends, refunds nothing on recall, resets to full', () => {
  const st = createStock(() => 3);
  assert.equal(st.left(1), 3);
  st.spend(1, [{ type: 'destroyed', reason: 'shot' }]);
  st.spend(1, [{ type: 'recall' }]);
  assert.equal(st.left(1), 2);
  assert.equal(st.left(100), 3, 'another combatant (a bot) has its own stock');
  st.death(100, 'flying');
  assert.equal(st.left(100), 2);
  st.set(1, 0);
  assert.equal(st.left(1), 0);
  assert.equal(st.canLaunch(1), false);
  st.forget(100);
  assert.equal(st.left(100), 3, 'a combatant who left the room starts again (a backfill bot under the same id)');
  st.reset();
  assert.equal(st.left(1), 3, 'match end / a new match: full again');
  st.set(1, 99);
  assert.equal(st.left(1), 3, 'a test hook cannot raise it above full');
  const free = createStock(() => Infinity);
  free.spend(1, [{ type: 'battery' }]);
  assert.equal(free.left(1), Infinity);
  assert.equal(free.canLaunch(1), true);
});
