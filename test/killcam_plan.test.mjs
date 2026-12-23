// The kill replay's decisions (src/killcam_plan.js): on / off, the host rule on the wire, the fit inside the
// respawn wait per mode and preset, the clock with its slow end, the aim blends and the zoom.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  killcamOn, killcamRule, cleanKillcam, withKillcam, planReplay, clipLead, replayClock, lookAngles, aimMix,
  lockWeight, shotWeight, replayFov, framedFov, zoomWeight, zoomFov, weaponName,
} from '../src/killcam_plan.js';
import { KILLCAM } from '../src/config_killcam.js';
import { TEAM } from '../src/config_team.js';
import { RULE_PRESETS } from '../src/config_rules.js';
import { normRules } from '../src/tdm_rules.js';
import { cleanRules } from '../src/net_validate_lobby.js';

const near = (a, b, e = 1e-9) => assert.ok(Math.abs(a - b) <= e, `${a} vs ${b}`);
const base = { on: true, mode: 'tdm', kind: 'shot', killer: 101, victim: 1 };

test('on: the player setting, the host rule and the mode all have to allow it', () => {
  assert.equal(killcamOn({}, {}, 'tdm'), true, 'no setting saved yet: on');
  assert.equal(killcamOn({ killcam: true }, null, 'hold'), true);
  assert.equal(killcamOn({ killcam: false }, {}, 'tdm'), false);
  assert.equal(killcamOn({ killcam: true }, { kc: false }, 'tdm'), false);
  assert.equal(killcamOn({ killcam: true }, {}, 'duel'), false, 'the duel ends the round: no replay');
  assert.equal(killcamOn(null, {}, 'tdm'), false);
});

test('host rule: only kc false travels; malformed values are refused', () => {
  assert.deepEqual(killcamRule({ kc: false }), { kc: false });
  assert.deepEqual(killcamRule({ kc: 0 }), { kc: false });
  assert.deepEqual(killcamRule({ kc: true }), {});
  assert.deepEqual(killcamRule({}), {});
  assert.deepEqual(cleanKillcam({}), {});
  assert.deepEqual(cleanKillcam({ kc: 1 }), {});
  assert.deepEqual(cleanKillcam({ kc: false }), { kc: false });
  assert.equal(cleanKillcam({ kc: 'no' }), null);
  assert.equal(cleanKillcam({ kc: {} }), null);
});

test('host rule through the lobby rules and the wire validation', () => {
  assert.equal(normRules({ kc: false }).kc, false);
  assert.equal('kc' in normRules({ kc: true }), false);
  const ok = { kills: TEAM.kills, mins: TEAM.mins };
  assert.equal(cleanRules({ ...ok, kc: false }).kc, false);
  assert.equal('kc' in cleanRules(ok), false, 'an old host: no field, replay on');
  assert.equal(cleanRules({ ...ok, kc: 'x' }), null);
});

test('lobby setter: off adds kc false, on removes it, no change is null', () => {
  const r = { kills: 25, specials: true };
  const off = withKillcam(r, false);
  assert.deepEqual(off, { kills: 25, specials: true, kc: false });
  assert.notEqual(off, r);
  assert.equal(withKillcam(off, false), null);
  assert.deepEqual(withKillcam(off, true), { kills: 25, specials: true });
  assert.equal(withKillcam(r, true), null);
  assert.equal(withKillcam(r, 'off'), null);
});

test('standard team play: the 4 s wait holds a lead of almost 3 s, ending before the respawn', () => {
  const wait = TEAM.respawn * RULE_PRESETS.standard.respawnMul;
  const p = planReplay({ ...base, wait });
  assert.ok(p);
  assert.ok(p.lead >= 2.9 && p.lead <= KILLCAM.lead, 'lead ' + p.lead);
  assert.ok(p.wall <= wait - KILLCAM.margin + 1e-9, 'wall ' + p.wall + ' within ' + wait);
  near(p.wall, p.lead + p.tail + p.slowLast * (1 / p.slowRate - 1));
});

test('realistic preset: the shorter wait shortens the replay, never the respawn', () => {
  const wait = TEAM.respawn * RULE_PRESETS.realistic.respawnMul;
  const p = planReplay({ ...base, wait });
  assert.ok(p, 'still long enough to show');
  assert.ok(p.wall <= wait - KILLCAM.margin + 1e-9);
  assert.ok(p.lead < KILLCAM.lead);
});

test('a long wait (Hold) plays the full lead; a wait too short leaves the replay out', () => {
  assert.equal(planReplay({ ...base, mode: 'hold', wait: 12 }).lead, KILLCAM.lead);
  assert.equal(planReplay({ ...base, wait: 1.2 }), null);
  const tight = planReplay({ ...base, wait: KILLCAM.margin + KILLCAM.tail + KILLCAM.minLead + 0.05 });
  assert.ok(tight, 'the slow part goes first');
  assert.equal(tight.slowLast, 0);
});

test('no replay: falls, own blasts, no killer, the victim as killer, the duel, switched off', () => {
  assert.equal(planReplay({ ...base, wait: 4, kind: 'fall' }), null);
  assert.equal(planReplay({ ...base, wait: 4, kind: 'self' }), null);
  assert.equal(planReplay({ ...base, wait: 4, killer: 0 }), null);
  assert.equal(planReplay({ ...base, wait: 4, killer: 1 }), null);
  assert.equal(planReplay({ ...base, wait: 4, mode: 'duel' }), null);
  assert.equal(planReplay({ ...base, wait: 4, on: false }), null);
  assert.equal(planReplay({ ...base, wait: NaN }), null);
  assert.ok(planReplay({ ...base, wait: 4, kind: 'blast' }));
  assert.ok(planReplay({ ...base, wait: 4, kind: 'melee' }));
});

test('clipLead: cut to the history there is, or nothing when too little', () => {
  const p = planReplay({ ...base, wait: 4 });
  assert.equal(clipLead(p, 10), p);
  const c = clipLead(p, 1.5);
  assert.equal(c.lead, 1.5);
  assert.ok(c.wall < p.wall);
  assert.equal(clipLead(p, 0.5), null);
  assert.equal(clipLead(null, 3), null);
});

test('clock: real time, then slow motion to the hit, then the tail, never past it', () => {
  const p = { lead: 3, tail: 0.5, slowLast: 0.4, slowRate: 0.5, wall: 3 + 0.5 + 0.4 };
  near(replayClock(p, 0), -3);
  near(replayClock(p, 2.6), -0.4);
  near(replayClock(p, 3.0), -0.2);
  near(replayClock(p, 3.4), 0);
  near(replayClock(p, 3.6), 0.2);
  near(replayClock(p, 10), 0.5);
  near(replayClock(p, -1), -3);
});

test('look angles follow the player camera convention (yaw 0 looks down -z)', () => {
  const o = {};
  lookAngles(0, 0, -1, o); near(o.yaw, 0); near(o.pitch, 0);
  lookAngles(1, 0, 0, o); near(o.yaw, -Math.PI / 2);
  lookAngles(0, 1, -1, o); near(o.pitch, Math.PI / 4);
  assert.equal(lookAngles(0, 0, 0, o), false);
});

test('aim mix goes the short way and clamps its weight', () => {
  const o = {};
  aimMix({ yaw: Math.PI - 0.1, pitch: 0 }, { yaw: -Math.PI + 0.1, pitch: 0.4 }, 0.5, o);
  near(Math.abs(o.yaw), Math.PI, 1e-9); near(o.pitch, 0.2);
  aimMix({ yaw: 0, pitch: 0 }, { yaw: 1, pitch: 1 }, 3, o);
  near(o.yaw, 1);
});

test('weights: the lock reaches 1 at the hit; a shot steers only near its own time', () => {
  assert.equal(lockWeight(-KILLCAM.lockS - 0.1), 0);
  assert.equal(lockWeight(0), 1);
  assert.equal(lockWeight(0.3), 1);
  assert.ok(lockWeight(-KILLCAM.lockS / 2) > 0.3 && lockWeight(-KILLCAM.lockS / 2) < 0.7);
  assert.equal(shotWeight(5, 5), 1);
  assert.equal(shotWeight(5, 5 + KILLCAM.shotBlend), 0);
  assert.ok(shotWeight(5, 5 + KILLCAM.shotBlend / 2) > 0);
});

test('zoom: none up close, narrower far away, never under minFov', () => {
  assert.equal(replayFov(80, 10), 80);
  assert.equal(replayFov(80, null), 80);
  const f80 = replayFov(80, 80);
  assert.ok(f80 < 40 && f80 > KILLCAM.minFov, 'sniper at 80 m: ' + f80);
  assert.equal(replayFov(80, 5000), KILLCAM.minFov);
  // the victim's angular size at 80 m with the zoom equals that at refDist without it
  const ang = (fov, d) => 1 / (d * Math.tan((fov * Math.PI) / 360));
  near(ang(f80, 80), ang(80, KILLCAM.refDist), 1e-9);
});

test('close-up: the victim fills frameShare of the view at any distance, never wider than the player fov', () => {
  const share = (fov, d) => KILLCAM.bodyH / (2 * d * Math.tan((fov * Math.PI) / 360));
  assert.equal(framedFov(80, 3), 80, 'a 3 m kill already fills more than the share: the player fov');
  assert.ok(share(80, 3) >= KILLCAM.frameShare);
  for (const d of [10, 40, 80]) near(share(framedFov(80, d), d), KILLCAM.frameShare, 1e-9);
  assert.equal(framedFov(80, 1000), KILLCAM.tightMinFov, 'the narrowest close-up');
  assert.equal(framedFov(80, null), 80);
  assert.equal(framedFov(80, -1), 80);
});

test('close-up: the zoom starts zoomFrom s before the hit, is complete zoomTo s before it and holds', () => {
  assert.equal(zoomWeight(-KILLCAM.zoomFrom - 1), 0);
  assert.equal(zoomWeight(-KILLCAM.zoomFrom), 0);
  assert.equal(zoomWeight(-KILLCAM.zoomTo), 1);
  assert.equal(zoomWeight(0.3), 1, 'through the fall');
  near(zoomWeight(-(KILLCAM.zoomFrom + KILLCAM.zoomTo) / 2), 0.5, 1e-9);
  assert.ok(KILLCAM.zoomFrom < KILLCAM.lockS, 'the aim is already turning onto the victim when the zoom starts');
  near(zoomFov(80, 10, 0), 80, 1e-9); near(zoomFov(80, 10, 1), 10, 1e-9);
  const mid = zoomFov(80, 10, 0.5), tan = (f) => Math.tan((f * Math.PI) / 360);
  near(tan(mid), (tan(80) + tan(10)) / 2, 1e-12);
});

test('weapon name: from WEAPONS, the frag from GRENADE.name, nothing lower-case from an id', () => {
  assert.equal(weaponName('grenade'), 'Frag grenade');
  assert.equal(weaponName('sniper'), 'LONGBOW .338');
  assert.equal(weaponName('__proto__'), '__proto__', 'no prototype lookup');
  assert.equal(weaponName(undefined), '');
});

test('kill-streak kills (sentry, air strike) show no replay: names match the streak weapons', async () => {
  const { STREAK_WEAPONS } = await import('../src/config_streaks.js');
  const { KILLCAM } = await import('../src/config_killcam.js');
  assert.deepEqual([...KILLCAM.noReplayWeapons].sort(), Object.values(STREAK_WEAPONS).sort());
});
