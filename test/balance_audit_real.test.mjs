// Unit tests for tools/balance-audit-real.mjs and `node tools/balance-audit.mjs --rules=realistic`.
// Verifies every calculated metric directly against the shipped game functions (no re-implementation).
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { WEAPONS, PLAYER } from '../src/config.js';
import { ROUNDS } from '../src/config_ballistics.js';
import { REAL_PEN, REAL_DAMAGE } from '../src/config_rules.js';
import { realDamage, realProfile, trajectory, penetrateReal } from '../src/ballistics_real.js';
import { falloff } from '../src/ballistics_math.js';
import { timeOfFlight, dropAtRange } from '../src/ballistics_flight.js';
import { resolveImpact } from '../src/penetration.js';
import { isArmed, impactDamage } from '../src/ballistics_arm.js';
import { WIND } from '../src/config_world.js';
import {
  REAL_RANGES, auditWeaponRules, auditAllRules, ballisticsCompare,
  windDriftCompare, penetrationBudgetCompare, penetrationCasesCompare,
  standardPenetration, realisticPenetration,
} from '../tools/balance-audit-real.mjs';
import { readyTime, reloadInside } from '../tools/balance-audit.mjs';

const approx = (a, b, tol = 1e-9, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg || ''}: ${a} vs ${b}`);

test('REAL_RANGES matches the requested distances [10, 25, 50, 100, 150]', () => {
  assert.deepEqual(REAL_RANGES, [10, 25, 50, 100, 150]);
});

test('auditWeaponRules matches game damage, falloff, HTK, flight, drop and TTK for Standard and Realistic', () => {
  for (const id of ['ar', 'm4a1', 'ak12', 'qbz191', 'mp7', 'revolver', 'shotgun', 'benelli', 'sniper', 'm82', 'minigun', 'bazooka', 'plasma', 'railgun']) {
    const w = WEAPONS[id];
    for (const rulesId of ['standard', 'realistic']) {
      const res = auditWeaponRules(w, rulesId);
      const dd = rulesId === 'realistic' ? realDamage(w) : w;
      const pellets = w.pellets ?? 1;
      for (const row of res.rows) {
        if (row.far) continue;
        const d = row.d;
        const base = !isArmed(d, w) ? impactDamage(w) : dd.dmg;
        const f = falloff(dd, d);
        approx(row.dmgBody, base * f, 1e-12, `${id} ${rulesId} ${d}m body dmg`);
        approx(row.dmgHead, base * (dd.head ?? 1) * f, 1e-12, `${id} ${rulesId} ${d}m head dmg`);
        approx(row.dmgLimb, base * (dd.limb ?? 1) * f, 1e-12, `${id} ${rulesId} ${d}m limb dmg`);
        assert.equal(row.shotsB, Math.ceil(PLAYER.hp / (row.dmgBody * pellets) - 1e-9));
        assert.equal(row.shotsH, Math.ceil(PLAYER.hp / (row.dmgHead * pellets) - 1e-9));
        assert.equal(row.shotsL, Math.ceil(PLAYER.hp / (row.dmgLimb * pellets) - 1e-9));
        const expectedTtkB = row.flight + readyTime(w) + (row.shotsB - 1) * w.interval + reloadInside(w, row.shotsB);
        approx(row.ttkB, expectedTtkB, 1e-12, `${id} ${rulesId} ${d}m ttkB`);

        if (w.muzzleVel) {
          const r = ROUNDS[w.id] || w;
          if (rulesId === 'realistic') {
            const tr = trajectory(realProfile(r.calibre), d);
            approx(row.flight, tr.t, 1e-12, `${id} real flight`);
            approx(row.drop, tr.drop, 1e-12, `${id} real drop`);
          } else {
            approx(row.flight, timeOfFlight(d, r.muzzleVel, r.dragRate), 1e-12, `${id} std flight`);
            approx(row.drop, dropAtRange(d, r.muzzleVel, r.dragRate, r.gravity), 1e-12, `${id} std drop`);
          }
        }
      }
    }
  }
  assert.equal(auditAllRules().length, Object.keys(WEAPONS).length);
});

test('ballisticsCompare and windDriftCompare match trajectory() across all calibres and weather presets', () => {
  const bRows = ballisticsCompare();
  const wRows = windDriftCompare();
  assert.equal(bRows.length, wRows.length);
  for (const row of bRows) {
    const prof = realProfile(row.calibre);
    for (const cell of row.rows) {
      const tr = trajectory(prof, cell.d);
      approx(cell.realistic.t, tr.t, 1e-12, `${row.calibre} ${cell.d}m t`);
      approx(cell.realistic.drop, tr.drop, 1e-12, `${row.calibre} ${cell.d}m drop`);
    }
  }
  for (const wRow of wRows) {
    const prof = realProfile(wRow.calibre);
    assert.deepEqual(wRow.byWeather.map((x) => x.weather), Object.keys(WIND.presets));
    for (const wx of wRow.byWeather) {
      const speed = WIND.presets[wx.weather].speed;
      for (const cell of wx.rows) {
        const tr = trajectory(prof, cell.d, { wind: [0, speed] });
        approx(cell.driftM, tr.drift, 1e-12, `${wRow.calibre} ${wx.weather} ${cell.d}m drift`);
      }
    }
  }
});

test('penetration tables cover every REAL_PEN material and match penetrateReal() and resolveImpact()', () => {
  const budget = penetrationBudgetCompare();
  assert.deepEqual(budget.map((b) => b.tag), Object.keys(REAL_PEN.factor));
  const cases = penetrationCasesCompare();
  assert.ok(cases.length >= 15);
  for (const mc of cases) {
    for (const [cal, res] of Object.entries(mc.byCalibre)) {
      const directReal = penetrateReal(cal, mc.realTag, Number(mc.name === 'brick wall (0.24 m)' ? 0.24 : res.realistic.cost / (1000 * REAL_PEN.factor[mc.realTag]) || 0), 1);
      if (Number.isFinite(REAL_PEN.factor[mc.realTag])) {
        approx(res.realistic.ratio, directReal.ratio, 1e-9, `${cal} ${mc.name} real ratio`);
      } else {
        assert.equal(res.realistic.pass, false);
      }
      if (mc.stdTag !== 'concrete' && mc.stdTag !== 'steel plate') {
        const rStd = resolveImpact({ calibre: cal, material: mc.stdTag, thickness: mc.thickness, incidence: 0, energyFraction: 1, seed: 1 }, {});
        assert.equal(res.standard.pass, rStd.penetrates && rStd.exitEnergyFraction > 0.15);
      } else {
        assert.equal(res.standard.pass, false);
      }
    }
  }
  // Sanity: realistic allows rifles through 0.20 m concrete while standard blocks them
  const concrete20 = cases.find((c) => c.name.includes('0.20') || c.thickness === 0.2);
  assert.ok(concrete20);
  assert.equal(standardPenetration('5.56', { surface: 'concrete', material: 'concrete', size: [4, 3, 0.2], thickness: 0.2 }).pass, false);
  assert.equal(realisticPenetration('5.56', { surface: 'concrete', material: 'concrete', size: [4, 3, 0.2], thickness: 0.2 }).pass, true);
  assert.ok(REAL_DAMAGE.ar.dmg > WEAPONS.ar.dmg);
});

test('CLI: balance-audit.mjs --rules=realistic prints markdown and --json outputs parseable audit data', () => {
  const md = execFileSync(process.execPath, ['tools/balance-audit.mjs', '--rules=realistic'], { encoding: 'utf8' });
  assert.match(md, /1\. Time to kill & shots to kill/);
  assert.match(md, /2\. Bullet flight time & drop/);
  assert.match(md, /3\. Crosswind drift by weather preset/);
  assert.match(md, /4\. Penetration budget & map cover materials/);
  const raw = execFileSync(process.execPath, ['tools/balance-audit.mjs', '--rules=realistic', '--json'], { encoding: 'utf8' });
  const parsed = JSON.parse(raw);
  assert.deepEqual(parsed.distances, [10, 25, 50, 100, 150]);
  assert.equal(parsed.weapons.length, Object.keys(WEAPONS).length);
  assert.equal(parsed.windDrift[0].byWeather.length, Object.keys(WIND.presets).length);
});
