// Scenes rendered by tools/audio-check.mjs. Listener at (0, 1.6, 0) facing -z unless set; +x is right.
// events: { t (s), call: AudioSys method | 'ownStep' [action, tag] | 'step' [x, y, z, action, tag, rel], args }
const S = [];
const at = (x, z, y = 1.45) => ({ x, y, z });
const shots = (kind, src, n, gap, t0 = 0.05) => Array.from({ length: n }, (_, i) => ({ t: t0 + i * gap, call: 'gunshot', args: [kind, 0, 0, src] }));

// every weapon as heard by its shooter
for (const k of ['ar', 'minigun', 'revolver', 'shotgun', 'sniper', 'bazooka', 'gl', 'railgun', 'plasma', 'crossbow', 'freeze', 'disc', 'homing']) {
  S.push({ name: `own-${k}`, dur: 1.6, events: shots(k, null, 1, 0) });
}
// automatic fire: per-shot variation, and the limiter
S.push({ name: 'own-ar-burst10', dur: 2, view: 2, events: shots('ar', null, 10, 0.1) });
S.push({ name: 'own-minigun-1s', dur: 1.6, view: 1.6, events: shots('minigun', null, 30, 1 / 30) });
// a rifle from the front at growing distance, outdoors
for (const d of [5, 25, 60, 110]) S.push({ name: `ar-${d}m`, dur: 2.6, view: 2.6, note: 'outdoor, in front', events: shots('ar', at(0, -d), 1, 0) });
S.push({ name: 'sniper-60m', dur: 3, view: 3, events: shots('sniper', at(0, -60), 1, 0) });
S.push({ name: 'shotgun-25m', dur: 2.6, view: 2.6, events: shots('shotgun', at(0, -25), 1, 0) });
// environment
S.push({ name: 'ar-25m-indoor', dur: 2.6, view: 2.6, indoor: 1, srcIndoor: 1, note: 'both in a building', events: shots('ar', at(0, -25), 1, 0) });
S.push({ name: 'ar-8m-indoor', dur: 2, view: 2, indoor: 1, srcIndoor: 1, events: shots('ar', at(0, -8), 1, 0) });
S.push({ name: 'ar-25m-occluded', dur: 2.6, view: 2.6, occluded: 1, note: 'wall between', events: shots('ar', at(0, -25), 1, 0) });
S.push({ name: 'ar-25m-partial', dur: 2.6, view: 2.6, occluded: 0.5, note: 'low cover between', events: shots('ar', at(0, -25), 1, 0) });
S.push({ name: 'ar-25m-pier', dur: 3, view: 3, map: 'pier', events: shots('ar', at(0, -25), 1, 0) });
S.push({ name: 'ar-25m-street', dur: 2.6, view: 2.6, map: 'town', events: shots('ar', at(0, -25), 1, 0) });
// direction: right, left, behind (equal-power and HRTF)
S.push({ name: 'ar-10m-right', dur: 1.5, events: shots('ar', at(10, 0), 1, 0) });
S.push({ name: 'ar-10m-left-hrtf', dur: 1.5, hrtf: true, events: shots('ar', at(-10, 0), 1, 0) });
S.push({ name: 'ar-10m-behind', dur: 1.5, events: shots('ar', at(0, 10), 1, 0) });
S.push({ name: 'ar-10m-front', dur: 1.5, events: shots('ar', at(0, -10), 1, 0) });

// footsteps: each surface, each action; the player's own and an enemy 4 m to the left
for (const tag of ['concrete', 'metal', 'wood', 'gravel', 'sand', 'water', 'rubber', 'glass']) {
  S.push({ name: `step-${tag}-walk-foe4m`, dur: 1.2, view: 1.2, events: [0.05, 0.55].map((t) => ({ t, call: 'step', args: [-4, 0, 0, 'walk', tag, 'foe'] })) });
  for (const a of ['walk', 'sprint', 'crouch', 'land']) S.push({ name: `step-${tag}-${a}-own`, dur: 0.6, view: 0.6, events: [{ t: 0.02, call: 'ownStep', args: [a, tag] }] });
}
S.push({ name: 'step-concrete-mate4m', dur: 0.8, events: [{ t: 0.05, call: 'step', args: [-4, 0, 0, 'walk', 'concrete', 'mate'] }] });
S.push({ name: 'step-concrete-foe15m-behind-wall', dur: 0.8, occluded: 1, events: [{ t: 0.05, call: 'step', args: [0, 0, 15, 'walk', 'concrete', 'foe'] }] });
S.push({ name: 'step-concrete-wet-foe4m', dur: 0.8, wet: 0.85, events: [{ t: 0.05, call: 'step', args: [-4, 0, 0, 'walk', 'concrete', 'foe'] }] });

// bullets passing, then the shot from 80 m arriving later (supersonic round: crack first, report after)
S.push({ name: 'nearmiss-1m-then-report-80m', dur: 1.2, view: 1.2, events: [{ t: 0.08, call: 'whiz', args: [0.6, 1, 0.8, 1.6, 0, 880] }, { t: 0.0, call: 'gunshot', args: ['ar', 0, 0, at(-20, -77)] }] });
S.push({ name: 'nearmiss-3m', dur: 0.6, events: [{ t: 0.02, call: 'whiz', args: [-0.6, 3, -3, 1.6, 0, 880] }] });
S.push({ name: 'whiz-subsonic-1m', dur: 0.6, events: [{ t: 0.02, call: 'whiz', args: [0.6, 1, 1, 1.6, 0, 300] }] });
S.push({ name: 'ricochet-6m', dur: 1, events: [{ t: 0.02, call: 'ricochet', args: [3, 0.5, -5] }] });
for (const m of ['concrete', 'metal', 'wood', 'dirt', 'glass', 'water', 'flesh', 'rubber']) S.push({ name: `impact-${m}-6m`, dur: 0.7, events: [{ t: 0.02, call: 'impact', args: [m, 2, 1, -6, false] }] });
for (const [type, mat] of [['rifle', 'concrete'], ['rifle', 'metal'], ['rifle', 'wood'], ['rifle', 'dirt'], ['shell', 'concrete'], ['lapua', 'concrete']]) {
  S.push({ name: `casing-${type}-${mat}`, dur: 0.8, events: [{ t: 0.02, call: 'casing', args: [type, 0.6, 0, -0.4, mat, mat === 'dirt' ? 'gravel' : mat] }] });
}
for (const [k, l] of [['glass', 1], ['glass', 2], ['vglass', 2], ['crate', 1], ['tyre', 1], ['lamp', 1]]) S.push({ name: `break-${k}-${l}-8m`, dur: 1.8, view: 1.8, events: [{ t: 0.02, call: 'destruct', args: [k, l, at(3, -7, 1)] }] });
S.push({ name: 'bodyfall-5m', dur: 1, events: [{ t: 0.02, call: 'bodyFall', args: [2, 0, -4.5] }] });
S.push({ name: 'explosion-5m-duck', dur: 3, view: 3, events: [{ t: 0.02, call: 'explosion', args: [5, 0, at(0, -5, 0.5)] }, ...shots('ar', null, 6, 0.25, 0.4)] });

// 8-soldier firefight: own rifle plus 7 others at 6-70 m, 3 s of fire, footsteps; limiter and voice cap
const fight = [];
const foes = [[-6, -8, 'ar'], [12, -20, 'ar'], [-25, -30, 'minigun'], [30, -45, 'shotgun'], [-40, -55, 'sniper'], [8, -70, 'ar'], [20, 10, 'revolver']];
foes.forEach(([x, z, k], i) => {
  const gap = k === 'minigun' ? 1 / 25 : k === 'ar' ? 0.1 : k === 'shotgun' ? 0.8 : k === 'sniper' ? 1.2 : 0.45;
  for (let t = 0.05 + i * 0.037; t < 3; t += gap) fight.push({ t, call: 'gunshot', args: [k, 0, 0, at(x, z)] });
  for (let t = 0.2 + i * 0.05; t < 3; t += 0.36) fight.push({ t, call: 'step', args: [x, 0, z, 'sprint', 'concrete', i % 2 ? 'mate' : 'foe'] });
});
for (let t = 0.1; t < 3; t += 0.1) fight.push({ t, call: 'gunshot', args: ['ar', 0, 0, null] });
S.push({ name: 'firefight-8', dur: 4, view: 4, cap: 22, note: 'medium voice cap', events: fight });
S.push({ name: 'firefight-8-ipad', dur: 4, view: 4, cap: 16, note: 'touch voice cap', events: fight });

export const SCENES = S;
