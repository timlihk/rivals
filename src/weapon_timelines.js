// Sound / animation timelines of the player's weapons (weapons.js): reload events as [fraction, fn]
// pairs over the reload, and the sniper's bolt cycle after a shot (open, eject, close, each with a
// small jolt of the view so the cycle is felt even while scoped).
import { SERVICE_BASE } from './config_service.js';
import { ejectBrass } from './viewmodel_fx.js';

// a handling sound and the knock the hands feel with it (src/recoil_feel.js)
const worker = (ars, A) => (name) => { A[name](); ars.feel?.nudge(name, ars.ads); };
const MAG = (work) => [[0.12, () => work('magOut')], [0.55, () => work('magIn')], [0.82, () => work('bolt')]];

export function reloadEvents(ars, id) {
  const g = ars.game, A = g.audio, work = worker(ars, A);
  // Detachable magazines and individual shells emit their sound when the inventory changes.
  if (ars.states[id].def.chamber || ars.states[id].def.shellReload) return [];
  switch (SERVICE_BASE[id] || id) {
    case 'revolver':
      ars.cylTarget += Math.PI * 4;
      return [[0.15, () => { work('magOut'); ejectBrass(g, ars.models.revolver, g.player, 'magnum', 6); }], [0.6, () => work('magIn')], [0.85, () => work('bolt')]];
    case 'bazooka': return [[0.12, () => work('magOut')], [0.55, () => work('magIn')], [0.86, () => work('bolt')]];
    case 'gl': return [[0.5, () => { A.special('drum'); ars.feel?.nudge('shellIn', ars.ads); ars.drumTarget += Math.PI / 3; }]];
    case 'crossbow': return [[0.12, () => A.special('cock')], [0.6, () => A.click(1900, 0.3)], [0.8, () => { A.special('nock'); ars.feel?.nudge('shellIn', ars.ads); }]];
    case 'flamer': return [[0.12, () => work('magOut')], [0.55, () => { work('magIn'); A.special('hiss'); }], [0.86, () => A.special('ignite')]];
    case 'minigun': return [[0.1, () => work('magOut')], [0.5, () => work('magIn')], [0.8, () => work('bolt')]];
    case 'railgun': case 'plasma': return MAG(work);
    default: return [];
  }
}

// casing: the spent case the bolt throws (CASINGS.types key); the LONGBOW's .338 by default.
export function sniperCycle(ars, player, model, casing = 'lapua') {
  const g = ars.game, A = g.audio;
  const jolt = (p, r) => { player.addRecoil(p, r); player.shake = Math.min(2, player.shake + 0.12); };
  ars._startTl('bolt', 0.85, [
    [0.1, () => { A.special('boltOpen'); ars.feel?.nudge('boltOpen', ars.ads); jolt(0.35, -0.5); }],
    [0.4, () => ejectBrass(g, model, player, casing)],
    [0.56, () => { A.special('boltClose'); ars.feel?.nudge('boltClose', ars.ads); jolt(-0.25, 0.35); }],
  ]);
}
