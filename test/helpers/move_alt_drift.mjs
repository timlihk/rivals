// Player probes shared by the braking tests (review Item 2): a grounded Player on a flat floor under a rule
// preset, and the alternating-key drift probe (tap D / A every holdSec for totalSec, return the final x).
import { Player } from '../../src/player.js';
import { makeWorld, makePad, DEFAULT_SETTINGS } from './move_trace.mjs';

const floor = { minX: -80, maxX: 80, minY: -2, maxY: 0, minZ: -80, maxZ: 80 };

export function makePlayer(rules, hz = 60) {
  const g = makeWorld([floor], rules);
  const p = new Player(g);
  g.player = p;
  p.reset(0, 0, 0, 0);
  const dt = 1 / hz;
  p.game.time += dt;
  p.update(dt, makePad(), DEFAULT_SETTINGS);
  return p;
}

export function measureAltDrift(rules, hz, holdSec = 0.1, totalSec = 3.0, firstKey = 'KeyD') {
  const p = makePlayer(rules, hz);
  const dt = 1 / hz;
  const totalFrames = Math.round(totalSec * hz);
  const holdFrames = Math.round(holdSec * hz);
  const secondKey = firstKey === 'KeyD' ? 'KeyA' : 'KeyD';
  for (let i = 0; i < totalFrames; i++) {
    const key = Math.floor(i / holdFrames) % 2 === 0 ? firstKey : secondKey;
    p.game.time += dt;
    p.update(dt, makePad({ keys: [key] }), DEFAULT_SETTINGS);
  }
  return p.body.x;
}
