// The waves of Co-op Survival (pure): how many enemies, which kinds and how strong.
//   waveKind(n, drones)                    'mixed' | 'rush' | 'marks' | 'drones' | 'leader' | 'heavy' | 'final'
//   hasBeacon(n)                           this wave has a beacon to charge (COOP.beacon); beaconMul(n): its size factor
//   waveSize(n, humans, kind, more)        enemies in the wave (more: a beacon wave's multiplier)
//   aliveMax(n, humans)                    of them on the field at once
//   planWave(n, { humans, base, drones, rnd }) -> { n, kind, queue: [{ kind, diff }] }  in order of arrival
//   enemyDiff(kind, key, table)            the DIFFICULTY entry a bot of this kind plays with
//   takenOf(kind, n)                       its damage multiplier
import { COOP } from './config_coop.js';

const clamp01 = (v) => Math.min(1, Math.max(0, v));

export function waveKind(n, drones = true) {
  const o = COOP.opening, k = n <= o.length ? o[Math.max(0, n - 1)] : COOP.cycle[(n - o.length - 1) % COOP.cycle.length];
  return k === 'drones' && !drones ? 'mixed' : k; // the room switched special weapons off
}

export function waveSize(n, humans = 1, kind = 'mixed', more = 1) {
  const S = COOP.size, mul = S.humansMul[Math.min(S.humansMul.length - 1, Math.max(1, humans))] * (kind === 'leader' ? S.leaderShare : kind === 'heavy' ? S.heavyShare : kind === 'final' ? COOP.finale.share : 1);
  return Math.min(S.max, Math.max(1, Math.round((S.base + S.perWave * (n - 1)) * mul * more)));
}

export const hasBeacon = (n) => !!COOP.beacon && COOP.beacon.waves.includes(n);
// how much bigger this wave is for having a beacon (COOP.beacon.sizeMul: one number, or one per beacon wave)
export function beaconMul(n) {
  if (!hasBeacon(n)) return 1;
  const m = COOP.beacon.sizeMul, i = COOP.beacon.waves.indexOf(n);
  return Array.isArray(m) ? m[Math.min(i, m.length - 1)] ?? 1 : m;
}

export function aliveMax(n, humans = 1) {
  const base = COOP.alive[Math.min(COOP.alive.length, Math.max(1, n)) - 1];
  return Math.min(COOP.reds, base + (humans > 1 ? COOP.aliveExtra : 0));
}

// one enemy's difficulty key at this level (wave + the lobby's own difficulty)
export function pickDiff(level, rnd) {
  const elite = COOP.eliteMax * clamp01((level - COOP.eliteFrom + 1) / (COOP.eliteFull - COOP.eliteFrom + 1));
  if (level >= COOP.eliteFrom && rnd() < elite) return 'hard';
  const normal = level < COOP.normalFrom ? 0 : clamp01((level - COOP.normalFrom + 1) / (COOP.normalFull - COOP.normalFrom + 1));
  return rnd() < normal ? 'normal' : 'easy';
}

// a room set to TRAINEE meets TRAINEE soldiers where a ROOKIE room meets ROOKIE ones (the rest of the wave plan is the same)
const lowest = (d, base) => (d === 'easy' && base === 'trainee' ? 'trainee' : d);

// the kinds of a wave of `size` enemies, in order of arrival
function kindsOf(kind, n, size) {
  const at = (every, k, from = 0) => (i) => (i >= from && (i - from) % every === 0 ? k : null);
  const pickers = {
    mixed: n === 1 ? [] : [at(3, 'rusher', 1), ...(n > 4 ? [at(5, 'marksman', 3)] : []), ...(n >= COOP.mixedHeavyFrom ? [at(6, 'heavy', 5)] : [])],
    rush: [(i) => (i % 4 === 3 ? 'soldier' : 'rusher')],
    marks: [at(2, 'marksman', 0)],
    heavy: [at(2, 'heavy', 0)],
    drones: [at(2, 'pilot', 0), at(4, 'rusher', 1)],
    leader: [(i) => (i === Math.min(2, size - 1) ? 'leader' : null), at(4, 'rusher', 1)],
    final: [(i) => (i === Math.min(3, size - 1) ? 'leader' : null), at(4, 'rusher', 1), at(5, 'heavy', 2)],
  }[kind];
  return Array.from({ length: size }, (_, i) => pickers.reduce((k, f) => k || f(i), null) || 'soldier');
}

export function planWave(n, { humans = 1, base = 'easy', drones = true, rnd = Math.random } = {}) {
  const kind = waveKind(n, drones), level = n + (COOP.baseLevel[base] ?? 0);
  const queue = kindsOf(kind, n, waveSize(n, humans, kind, beaconMul(n))).map((k) => {
    const d = pickDiff(level, rnd);
    return { kind: k, diff: lowest(k === 'leader' && d === 'easy' && level >= COOP.leaderNormal ? 'normal' : d, base) };
  });
  return { n, kind, queue, beacon: hasBeacon(n), final: kind === 'final' };
}

export function takenOf(kind, n) {
  const K = COOP.kinds[kind] || COOP.kinds.soldier;
  if (kind === 'leader') return Math.max(COOP.leaderFloor, K.taken * COOP.leaderTough ** Math.max(0, Math.floor(n / COOP.cycle.length) - 1) * (waveKind(n) === 'final' ? COOP.finale.taken : 1));
  return K.taken * (n <= COOP.gentle ? COOP.gentleTaken : 1);
}

// the level's own numbers with this kind's way of fighting on top (a new object: DIFFICULTY is shared)
export function enemyDiff(kind, key, table) {
  const D = table[key] || table.easy, K = COOP.kinds[kind] || COOP.kinds.soldier;
  const speed = Math.min(K.speedMax ?? Infinity, D.speed * K.speed);
  if (kind === 'rusher') return { ...D, speed, cover: 0, retreatHp: 0, crouch: 0, flank: 0, aimSigma: D.aimSigma * 1.25, grenades: 0 };
  if (kind === 'leader') return { ...D, speed, retreatHp: 0, grenades: Math.max(1, D.grenades) };
  if (kind === 'heavy') return { ...D, speed, cover: 0, retreatHp: 0, crouch: 0, flank: 0, grenades: 0 };
  if (kind === 'marksman') return { ...D, speed, reaction: Math.max(COOP.marks.react, D.reaction) }; // the red line first, then the shot
  return { ...D, speed };
}

// The leader's call for help: the enemies that join the wave when a leader's health (0..1) has fallen to
// COOP.boss.backupAt, once a wave; in the last wave to each step of COOP.finale.backupAt in turn.
// called: how many calls this wave has had (false / true count as 0 / 1). -> [{ kind, diff }] ([]: not now)
export function leaderBackup({ hp, called, base = 'easy', wave = 1, room = Infinity, final = false, rnd = Math.random } = {}) {
  const B = COOP.boss, F = final && COOP.finale, steps = F ? F.backupAt : B ? [B.backupAt] : [], names = F ? F.backup : B && B.backup;
  const at = steps[Number(called) || 0];
  if (!B || at === undefined || !(hp > 0) || hp > at || !Array.isArray(names)) return [];
  const level = wave + (COOP.baseLevel[base] ?? 0);
  return names.slice(0, Math.max(0, room)).map((kind) => ({ kind, diff: lowest(pickDiff(level, rnd), base) }));
}

// how much bigger than an ordinary soldier this kind is drawn (hit volumes follow the drawn body)
export const kindScale = (kind) => (COOP.sizes && COOP.kinds[kind] && COOP.kinds[kind].scale) || 1;
