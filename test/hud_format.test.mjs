// Pure formatting helpers of the team lobby and HUD (src/hud_team_format.js): clock, kill feed line model,
// scoreboard order, lobby roster slots and the team map list.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  fmtClock, clockLow, sortRows, splitTeams, feedModel, weaponTag, pingLevel, rosterSlots, teamFull,
  mapChoices, endTitle, tagFade,
} from '../src/hud_team_format.js';
import { setLang } from '../src/menu_text.js';

test('clock is m:ss, rounds up, never negative', () => {
  assert.equal(fmtClock(461), '7:41');
  assert.equal(fmtClock(460.2), '7:41');
  assert.equal(fmtClock(5), '0:05');
  assert.equal(fmtClock(720), '12:00');
  assert.equal(fmtClock(-3), '0:00');
  assert.equal(fmtClock(NaN), '0:00');
  assert.equal(clockLow(30), true);
  assert.equal(clockLow(31), false);
  assert.equal(clockLow(0), false);
});

test('scoreboard rows: kills desc, then fewer deaths, then name; input untouched', () => {
  const rows = [
    { id: 1, name: 'B', k: 3, d: 2 }, { id: 2, name: 'A', k: 5, d: 4 },
    { id: 3, name: 'C', k: 3, d: 1 }, { id: 4, name: 'A', k: 3, d: 1 },
  ];
  const copy = JSON.stringify(rows);
  assert.deepEqual(sortRows(rows).map((r) => r.id), [2, 4, 3, 1]);
  assert.equal(JSON.stringify(rows), copy);
  const [b, r] = splitTeams([{ id: 1, team: 1, k: 1, d: 0 }, { id: 2, team: 0, k: 0, d: 0 }, { id: 3, team: 0, k: 2, d: 0 }, { id: 4, team: -1 }]);
  assert.deepEqual(b.map((x) => x.id), [3, 2]);
  assert.deepEqual(r.map((x) => x.id), [1]);
  assert.deepEqual(sortRows(null), []);
});

test('weapon tag: short name, fall, unknown ids', () => {
  const W = { ar: { short: 'CARBINE', name: 'KR-7' }, knife: { name: 'COMBAT KNIFE' } };
  assert.equal(weaponTag('ar', W), 'CARBINE');
  assert.equal(weaponTag('knife', W), 'COMBAT KNIFE');
  assert.equal(weaponTag('fall', W), 'FALL');
  assert.equal(weaponTag('zzz', W), 'ZZZ');
  assert.equal(weaponTag(undefined, W), '');
});

test('weapon tag: the generic "gun" fallback (death card, kill feed) goes through the text lookup', () => {
  const W = { m4: { short: 'M4A1' } };
  try {
    assert.equal(weaponTag('gun', W), 'GUN');
    setLang('zh');
    assert.equal(weaponTag('gun', W), '枪械', 'no English GUN after the Chinese 击杀者 label');
    assert.equal(weaponTag('m4', W), 'M4A1', 'real designations stay as printed');
  } finally {
    setLang('en');
  }
});

test('feed model: kill line, own names emphasised, system text line', () => {
  const W = { ar: { short: 'CARBINE' } };
  const m = feedModel({ killer: 'ADA', killerTeam: 0, victim: 'IVY', victimTeam: 1, weapon: 'ar', head: true }, 'IVY', W);
  assert.equal(m.kind, 'kill');
  assert.deepEqual(m.killer, { name: 'ADA', team: 0, me: false });
  assert.deepEqual(m.victim, { name: 'IVY', team: 1, me: true });
  assert.equal(m.tag, 'CARBINE');
  assert.equal(m.head, true);
  const t = feedModel({ text: 'IVY left' }, 'ADA', W);
  assert.deepEqual(t, { kind: 'text', text: 'IVY left' });
  const odd = feedModel({ killer: 7, victim: null, weapon: 'fall' }, '', W);
  assert.equal(odd.killer.name, '7');
  assert.equal(odd.victim.name, '?');
  assert.equal(odd.killer.team, -1);
  assert.equal(feedModel(null, '', W), null);
});

test('ping level', () => {
  assert.equal(pingLevel(40, 120, 220), '');
  assert.equal(pingLevel(150, 120, 220), 'warn');
  assert.equal(pingLevel(300, 120, 220), 'bad');
  assert.equal(pingLevel(undefined, 120, 220), '');
});

test('roster slots: members, then bots, then empty places up to the team size', () => {
  const lobby = {
    size: 3,
    members: [{ id: 1, n: 'ADA', team: 0 }, { id: 2, n: 'IVY', team: 1 }, { id: 3, n: 'SAM', team: 0 }],
    bots: [{ id: 100, n: 'ACE', team: 1, diff: 'easy' }],
  };
  const blue = rosterSlots(lobby, 0);
  assert.deepEqual(blue.map((s) => s.kind + ':' + (s.id ?? '')), ['member:1', 'member:3', 'empty:']);
  const red = rosterSlots(lobby, 1);
  assert.deepEqual(red.map((s) => s.kind + ':' + (s.id ?? '')), ['member:2', 'bot:100', 'empty:']);
  // more players than the size: everyone listed, no empty places
  assert.equal(rosterSlots({ size: 1, members: lobby.members, bots: [] }, 0).length, 2);
  assert.deepEqual(rosterSlots({}, 0), []);
  assert.equal(teamFull(lobby, 0), false);
  assert.equal(teamFull({ ...lobby, size: 2 }, 0), true);
});

test('map choices hide the narrow maps above the narrow team size, but keep the current one', () => {
  const maps = { pier: { name: 'PIER' }, lane: { name: 'LANE' }, plaza: { name: 'PLAZA', large: true } };
  const order = ['pier', 'lane', 'plaza'];
  assert.deepEqual(mapChoices(order, maps, 2, ['lane'], 2, 'pier').map((c) => c.key), ['pier', 'lane', 'plaza']);
  assert.deepEqual(mapChoices(order, maps, 3, ['lane'], 2, 'pier').map((c) => c.key), ['pier', 'plaza']);
  const kept = mapChoices(order, maps, 4, ['lane'], 2, 'lane');
  assert.deepEqual(kept.map((c) => [c.key, c.disabled]), [['pier', false], ['lane', true], ['plaza', false]]);
  assert.equal(kept[2].label, 'PLAZA · LARGE');
});

test('end title for my team', () => {
  assert.deepEqual(endTitle(0, 0), { title: 'Victory', cls: 'win' });
  assert.deepEqual(endTitle(1, 0), { title: 'Defeat', cls: 'lose' });
  assert.deepEqual(endTitle('draw', 1), { title: 'Draw', cls: 'draw' });
  assert.deepEqual(endTitle(0, -1), { title: 'Blue wins', cls: 'win' });
});

test('tag fade: full near, dimmer far, zero beyond the limit', () => {
  assert.equal(tagFade(5, 60), 1);
  assert.equal(tagFade(61, 60), 0);
  const mid = tagFade(40, 60);
  assert.ok(mid < 1 && mid > 0.3);
  assert.ok(tagFade(60, 60) >= 0.3);
});

// Bughunt3: the real-gun labels were mixed case ('Barrett M82', 'Benelli M4') next to 'CARBINE' and 'M4A1'
test('weapon tag: every weapon of the game is upper case, like the majority of labels', async () => {
  const { WEAPONS } = await import('../src/config.js');
  for (const id of Object.keys(WEAPONS)) {
    const tag = weaponTag(id, WEAPONS);
    assert.equal(tag, tag.toUpperCase(), id + ' tag ' + tag);
  }
  assert.equal(weaponTag('m82', WEAPONS), 'BARRETT M82');
  assert.equal(weaponTag('x', { x: { short: 'Mixed' } }), 'MIXED');
});
