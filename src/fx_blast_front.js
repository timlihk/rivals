// The opening of every explosion (src/fx_blast.js, src/fx_heavy.js): flipbook fireballs, the dust skirt and
// pressure shell of the shock front, and streaked jets of soil or grit torn out of the surface.
import * as THREE from 'three';
import { TILE } from './fx_atlas.js';
import { KIND } from './fx_fireball.js';
import { FIREBALL } from './fx_look.js';

const p = new THREE.Vector3(), v = new THREE.Vector3(), side = new THREE.Vector3();
const dirt = new THREE.Color(), UP = new THREE.Vector3(0, 1, 0);
const JET = { pos: p, vel: v, color: dirt, life: 0, size0: 0, size1: 0, alpha: 1, additive: false, gravity: 0, drag: 0, tile: TILE.streak, stretch: 0, rot: 0, wind: 0, open: 1 };

// c: { recipe, counts, dust, floor?, water?, flashOn, open, rand, normal? }  floor undefined: a burst in mid-air
export function blastFront(fx, centre, c) {
  const { recipe: R, counts, rand, open } = c, n = c.normal || UP, F = fx.fireballs;
  if (F) {
    const B = R.ball, start = c.flashOn ? 0 : FIREBALL.reducedStart, heat = B.heat * (c.flashOn ? 1 : FIREBALL.reducedHeat);
    for (let i = 0; i < counts.balls; i++) {
      const main = i === 0, a = rand() * Math.PI * 2, reach = main ? 0 : B.spread * (0.6 + rand() * 0.6);
      side.set(Math.cos(a), 0.15 + rand() * 0.5, Math.sin(a)).addScaledVector(n, -side.dot(n) * 0.8);
      p.copy(centre).addScaledVector(n, B.lift * (main ? 1 : 0.55)).addScaledVector(side, reach);
      v.copy(side).multiplyScalar(main ? 0 : B.out).addScaledVector(UP, B.rise[0] + rand() * B.rise[1]);
      const size = (B.size[0] + rand() * B.size[1]) * (main ? 1 : B.sideSize * (0.75 + rand() * 0.5));
      F.spawn({ kind: i % 2 ? KIND.bookA : KIND.bookB, pos: p, vel: v, size0: size * 0.72, size1: size * (B.swell || 1.12), life: B.life[0] + rand() * B.life[1], flame: (B.flame || 0) * (0.85 + rand() * 0.3),
        delay: main ? 0 : B.delay * i * rand(), rot: (rand() - 0.5) * (main ? 0.5 : 2.4), spin: (rand() - 0.5) * 0.3, flip: rand() < 0.5 ? -1 : 1,
        start, heat, alpha: B.alpha, open, floor: c.floor, color: c.dust });
    }
    if (c.flashOn) F.spawn({ kind: KIND.shell, pos: centre, size0: R.shell.size[0], size1: R.shell.size[1], life: R.shell.life, alpha: R.shell.alpha, open, color: c.dust });
  }
  if (c.floor === undefined || c.water) return;
  p.set(centre.x, c.floor + 0.06, centre.z);
  F?.spawn({ kind: KIND.skirt, pos: p, size0: R.skirt.size[0], size1: R.skirt.size[1], life: R.skirt.life, alpha: R.skirt.alpha, rot: rand() * 6.28, open, color: c.dust });
  dirt.copy(c.dust).multiplyScalar(R.jetTone);
  for (let i = 0; i < counts.jets; i++) {
    const a = rand() * Math.PI * 2, out = R.jetSpeed[0] + rand() ** 2 * R.jetSpeed[1], steep = rand();
    v.set(Math.cos(a) * out * (1 - steep * 0.65), R.jetUp[0] + steep * R.jetUp[1], Math.sin(a) * out * (1 - steep * 0.65));
    p.set(centre.x, c.floor + 0.1, centre.z).addScaledVector(v, 0.02);
    JET.life = R.jetLife[0] + rand() * R.jetLife[1]; JET.size0 = R.jetSize[0]; JET.size1 = R.jetSize[1] * (0.6 + rand() * 0.7);
    JET.alpha = R.jetAlpha; JET.drag = R.jetDrag; JET.gravity = R.jetGrav; JET.stretch = R.jetStretch * (0.6 + rand() * 0.9); JET.open = open;
    fx.particles.spawn(JET);
  }
}
