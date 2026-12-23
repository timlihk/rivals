// Reticle data and mil ranging maths (pure: no THREE, no DOM). Split out of src/aim_optics.js so both files
// stay small; the aim_optics module re-exports everything here, so import from aim_optics.js.
// Reticle angles are in mrad (milliradians: 1 mrad = 0.001 rad, i.e. 1 m at 1000 m), with the aiming point
// at (0, 0), +x right and +y up.

import { numerics } from './mathx.js';

/**
 * @typedef {object} ReticleLine a straight stadia, in mrad from the aiming point
 * @property {'x'|'y'} axis 'x' = horizontal line, 'y' = vertical line
 * @property {number} atMrad position on the other axis
 * @property {number} fromMrad start along `axis`
 * @property {number} toMrad end along `axis`
 * @property {number} weight stroke weight, 1 = thin stadia
 */
/**
 * @typedef {object} ReticleMark a dot or tick centred at (xMrad, yMrad)
 * @property {'dot'|'tick'} kind
 * @property {number} xMrad
 * @property {number} yMrad
 * @property {number} sizeMrad diameter (dot) or length (tick)
 */

const { finite, positive } = numerics('aim_optics');

function line(axis, atMrad, fromMrad, toMrad, weight = 1) {
  return { axis, atMrad, fromMrad, toMrad, weight };
}

// a dot every mrad along both axes, out to `count` mrad either side of the centre
function milMarks(count, sizeMrad) {
  const out = [];
  for (let i = 1; i <= count; i++) for (const s of [1, -1]) {
    out.push({ kind: 'dot', xMrad: 0, yMrad: s * i, sizeMrad }, { kind: 'dot', xMrad: s * i, yMrad: 0, sizeMrad });
  }
  return out;
}

/**
 * Reticle descriptions as data: line positions in mrad with the aiming point at (0, 0). The BDC ladder
 * runs below the centre (negative y); the mil-dot grid is symmetric.
 */
export const RETICLES = {
  post: {
    id: 'post', label: 'Iron sight post', unit: 'mrad',
    lines: [line('y', 0, -12, -2.5, 3), line('x', 0, -1.2, 1.2)],
    marks: [],
  },
  dot: {
    id: 'dot', label: 'Red dot', unit: 'mrad',
    lines: [],
    marks: [{ kind: 'dot', xMrad: 0, yMrad: 0, sizeMrad: 1.4 }],
  },
  holo: {
    id: 'holo', label: 'Circle-dot holographic', unit: 'mrad', ringMrad: 9.4,
    lines: [],
    marks: [{ kind: 'dot', xMrad: 0, yMrad: 0, sizeMrad: 0.5 }],
  },
  mildot: {
    id: 'mildot', label: 'Mil-dot', unit: 'mrad', stepMrad: 1, postFromMrad: 6, halfWidthMrad: 9,
    lines: [
      line('y', 0, -9, 9), line('x', 0, -9, -1), line('x', 0, 1, 9),
      line('x', 0, -9, -6, 3), line('x', 0, 6, 9, 3), line('y', 0, -9, -6, 3), line('y', 0, 6, 9, 3),
    ],
    marks: milMarks(8, 0.2),
  },
  mildot_hash: {
    id: 'mildot_hash', label: 'DMR mil hash', unit: 'mrad', stepMrad: 1,
    lines: Array.from({ length: 16 }, (_, i) => {
      const n = i < 8 ? i - 8 : i - 7, w = n % 2 ? 0.6 : 0.95;
      return [line('x', n, -w, w), line('y', n, -w, w)];
    }).flat(),
    marks: [],
  },
  bdc: {
    id: 'bdc', label: 'BDC stadia', unit: 'mrad', stepMrad: 1,
    lines: [
      line('y', 0, -7.5, 5), line('x', 0, -9, -1.5), line('x', 0, 1.5, 9),
      line('x', -2, -1.4, 1.4), line('x', -3, -1.8, 1.8), line('x', -4, -2.2, 2.2),
      line('x', -5, -1.4, 1.4), line('x', -6, -2.4, 2.4), line('x', -7, -1.6, 1.6),
    ],
    marks: [{ kind: 'dot', xMrad: 0, yMrad: 0, sizeMrad: 0.16 }],
  },
};

/**
 * Reticle data by id.
 * @param {string} id 'post' | 'dot' | 'holo' | 'mildot' | 'bdc'
 * @returns {{ id: string, label: string, unit: string, lines: ReticleLine[], marks: ReticleMark[] }}
 */
export function getReticle(id) {
  const r = RETICLES[id];
  if (!r) throw new RangeError('aim_optics: unknown reticle ' + id);
  return r;
}

/**
 * Distance from the apparent height of a target on a mil reticle: range = height * 1000 / mils.
 * @param {number} targetHeightM true target height, m (1.8 for a standing man)
 * @param {number} heightMils height seen on the reticle, mrad, > 0
 * @returns {number} range, m
 */
export function rangeFromMils(targetHeightM, heightMils) {
  positive(targetHeightM, 'targetHeightM');
  positive(heightMils, 'heightMils');
  return (targetHeightM * 1000) / heightMils;
}

/**
 * Apparent height of a target on a mil reticle at a known range (inverse of {@link rangeFromMils}).
 * @param {number} targetHeightM true target height, m
 * @param {number} rangeM range, m, > 0
 * @returns {number} apparent height, mrad
 */
export function milsFromRange(targetHeightM, rangeM) {
  positive(targetHeightM, 'targetHeightM');
  positive(rangeM, 'rangeM');
  return (targetHeightM * 1000) / rangeM;
}

/**
 * Hold-over for a known bullet drop: the angle the muzzle must be raised above the target, in mrad
 * (positive = aim that many mils above the point of impact). Ballistics are out of scope: the drop in
 * metres is an input.
 * @param {number} dropM bullet drop at the range, m (negative = the round is still rising)
 * @param {number} rangeM range, m, > 0
 * @returns {number} hold-over, mrad (+ up)
 */
export function holdOverMils(dropM, rangeM) {
  finite(dropM, 'dropM');
  positive(rangeM, 'rangeM');
  return (dropM * 1000) / rangeM;
}
