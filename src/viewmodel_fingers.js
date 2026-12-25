// What the fingers do on top of the fitted grip (viewmodel_hand.js Glove.pose), pure maths (no three.js, no DOM).
// A grip fit is one still pose per weapon and hand. Two things are added, both of which show in filmed frames:
//   switch   the hands ease while a weapon is put away, and close on the one that comes up finger by finger, the
//            little finger first, once it is nearly in place (so the closing happens in the picture)
//   reach    a hand between two holds (on its way to a magazine, a shell, a bolt handle) is open, not frozen in the
//            hold it left
// Both only open a finger away from what it holds, so fingers never go through the weapon, whatever its shape.
// Tried and taken out again because no frame showed them (2026-12-25): a clamp of the hand with every shot (a
// millimetre on fingers that already touch the gun), an idle re-seating of one hand (about 1,300 changed pixels in a
// 1600 x 900 frame against 600 of noise), fingers working with the stride at a run, and a fixed per-weapon share.
// The trigger finger's press on a shot is in viewmodel_hand.js.
import { FP_LIFE } from './viewmodel_config.js';

const clamp01 = (x) => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (t) => { const x = clamp01(t); return x * x * (3 - 2 * x); };
const SIDES = ['r', 'l'];

const hand = () => ({ open: [0, 0, 0, 0], thumb: 0 });
export function createFingerLife() {
  return { r: hand(), l: hand(), id: '', settle: 1 };
}

// One frame. inp: { id, away (0..1: the weapon is lowered for a switch), transit: { r, l } (0..1: the hand's share
// on a part it works, 0 and 1 being the two holds) }. Writes L.r / L.l: open [index..little] and thumb, 0..1.
export function stepFingerLife(L, inp, dt) {
  const C = FP_LIFE;
  if (inp.id !== L.id) { L.id = inp.id; L.settle = 0; }
  if (inp.away > C.settle.from) L.settle = 0;
  else if (L.settle < 1) L.settle = Math.min(1, L.settle + dt / C.settle.time);
  for (const s of SIDES) {
    const o = L[s], tr = inp.transit ? inp.transit[s] || 0 : 0;
    const eased = smooth(inp.away) * C.away;                 // letting go as the weapon goes down
    const reach = Math.sin(Math.PI * clamp01(tr)) * C.reach; // an open hand between two holds
    for (let i = 0; i < 4; i++) {
      // closing in turn: the little finger has closed by `lag` of the time, the index finger takes all of it
      const closing = (1 - smooth((L.settle - C.settle.lag * (3 - i) / 3) / (1 - C.settle.lag))) * C.settle.open;
      // the trigger finger keeps nearer its place
      o.open[i] = clamp01(Math.max(eased, reach, closing) * (i === 0 && s === 'r' ? 0.5 : 1));
    }
    o.thumb = clamp01(Math.max(eased, reach, (1 - smooth(L.settle * 1.6)) * C.settle.open));
  }
  return L;
}
