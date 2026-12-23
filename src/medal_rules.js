// Kill medals and the on-screen queue. Pure: no DOM, no THREE, no clock of its own.
// The client feeds events it already has (a kill, a death, a teammate being hurt).
// Each function returns a new state. The input is left unchanged.
//
// Chain medals: a kill within MEDAL.WINDOW seconds of the previous kill continues the chain.
// Exactly 4.0 s still counts. The 2nd kill is DOUBLE, the 3rd TRIPLE, the 4th and after MULTI.
// A death breaks the chain and the streak. STREAK fires only at 3, 5 and 8.
// LONG SHOT is strictly over 60 m. CLOSE CALL is 20 hp or less. SAVIOUR is a kill of the
// enemy who hurt a teammate within the last 2 s (exactly 2 s still counts).
// REVENGE is a kill of the player who last killed you. A fall does not change that target.
// FIRST BLOOD is the first scoring kill of the match. COMEBACK is a kill after 3 deaths in a row.
//
// SAVIOUR needs an ATTRIBUTED hurt: noteAllyHurt takes the time and the enemy that did the damage, never a
// guess at one. Two feeds reach it (src/hud_medals.js MedalBanner.noteAllyHurt): a teammate this client
// simulates (BotSenses.hurt(byId), src/bot_senses.js) and a teammate it does not own, whose attacker is read
// from the 'hit' message every client in the room already receives (src/net_game.js _mpHit; 'hit' v = victim,
// s = shooter, validated by src/net_validate.js senderOk). the design notes 16 has the checks and the limits.
// This module gets no health at all: a health drop must never arm the medal, or it would be awarded for
// whichever enemy the player happens to kill next.

export const MEDAL = Object.freeze({
  WINDOW: 4,
  LONG_M: 60,
  CLOSE_HP: 20,
  SAVIOUR_S: 2,
  COMEBACK_DEATHS: 3,
  SHOW_S: 1.4,
  QUEUE: 2,
});

// Lower index wins a full queue. The two that fit are the ones the banner shows.
export const MEDAL_PRIORITY = Object.freeze([
  'FIRST_BLOOD', 'COMEBACK', 'MULTI', 'TRIPLE', 'DOUBLE',
  'STREAK_8', 'STREAK_5', 'STREAK_3', 'HEADSHOT', 'LONG',
  'REVENGE', 'SAVIOUR', 'CLOSE',
]);

export const MEDAL_LABEL = Object.freeze({
  FIRST_BLOOD: 'FIRST BLOOD',
  COMEBACK: 'COMEBACK',
  MULTI: 'MULTI KILL',
  TRIPLE: 'TRIPLE KILL',
  DOUBLE: 'DOUBLE KILL',
  STREAK_8: 'STREAK 8',
  STREAK_5: 'STREAK 5',
  STREAK_3: 'STREAK 3',
  HEADSHOT: 'HEADSHOT',
  LONG: 'LONG SHOT',
  REVENGE: 'REVENGE',
  SAVIOUR: 'SAVIOUR',
  CLOSE: 'CLOSE CALL',
});

const RANK = new Map(MEDAL_PRIORITY.map((id, i) => [id, i]));
const rank = (id) => (RANK.has(id) ? RANK.get(id) : 99);

export function createMedalState() {
  return {
    streak: 0,
    bestStreak: 0,
    chain: 0,
    chainAt: -1e9,
    deathsRow: 0,
    kills: 0,
    deaths: 0,
    revengeId: 0,
    blooded: false,
    allyHurt: {},
    longest: 0,
    medals: {},
  };
}

// An enemy hurt a teammate at time t. The latest time for that enemy is the one that counts.
// by must be the combatant whose damage landed, as an integer id: a hurt of unknown origin (0, NaN, a
// fractional or missing id, a fall) is not recorded, because SAVIOUR may not be awarded on guesswork.
export function noteAllyHurt(state, { t, by } = {}) {
  const id = typeof by === 'number' ? by : Number(by);
  if (!Number.isInteger(id) || id <= 0 || !Number.isFinite(t)) return state;
  if (state.allyHurt[id] === t) return state;
  return { ...state, allyHurt: { ...state.allyHurt, [id]: t } };
}

// Someone else scored the first kill, so FIRST BLOOD is gone.
export function noteForeignKill(state) {
  if (state.blooded) return state;
  return { ...state, blooded: true };
}

// The local player died. by > 0 is the killer. by 0 is a fall or a suicide:
// the streak breaks, the revenge target stays, and first blood stays open.
export function noteDeath(state, { by = 0 } = {}) {
  const killer = Number.isInteger(by) && by > 0 ? by : 0;
  return {
    ...state,
    deaths: state.deaths + 1,
    deathsRow: state.deathsRow + 1,
    streak: 0,
    chain: 0,
    chainAt: -1e9,
    revengeId: killer || state.revengeId,
    blooded: state.blooded || killer > 0,
  };
}

function pushCount(counts, id) {
  return { ...counts, [id]: (counts[id] || 0) + 1 };
}

// ev: { t, victim, head, dist, hp, enemy }. enemy: false is a team hit and changes nothing.
// Returns { state, medals } where medals is the ids earned by this one kill, best first.
export function noteKill(state, ev = {}) {
  if (ev.enemy === false) return { state, medals: [] };
  const t = Number.isFinite(ev.t) ? ev.t : 0;
  const dist = Number.isFinite(ev.dist) && ev.dist > 0 ? ev.dist : 0;
  const hp = Number.isFinite(ev.hp) ? ev.hp : 100;
  const victim = Number.isInteger(ev.victim) ? ev.victim : (Number(ev.victim) || 0);
  const medals = [];

  let blooded = state.blooded;
  if (!blooded) {
    medals.push('FIRST_BLOOD');
    blooded = true;
  }
  if (state.deathsRow >= MEDAL.COMEBACK_DEATHS) medals.push('COMEBACK');

  const inChain = state.chain > 0 && t - state.chainAt <= MEDAL.WINDOW;
  const chain = inChain ? state.chain + 1 : 1;
  if (chain === 2) medals.push('DOUBLE');
  else if (chain === 3) medals.push('TRIPLE');
  else if (chain >= 4) medals.push('MULTI');

  const streak = state.streak + 1;
  if (streak === 3) medals.push('STREAK_3');
  else if (streak === 5) medals.push('STREAK_5');
  else if (streak === 8) medals.push('STREAK_8');

  if (ev.head) medals.push('HEADSHOT');
  if (dist > MEDAL.LONG_M) medals.push('LONG');
  if (state.revengeId && victim === state.revengeId) medals.push('REVENGE');
  // Only an attributed hurt (noteAllyHurt above) can arm this: never an inferred or unattributed one.
  const hurtAt = state.allyHurt[victim];
  if (Number.isFinite(hurtAt) && t - hurtAt >= 0 && t - hurtAt <= MEDAL.SAVIOUR_S) medals.push('SAVIOUR');
  if (hp <= MEDAL.CLOSE_HP) medals.push('CLOSE');

  let counts = state.medals;
  for (let i = 0; i < medals.length; i++) counts = pushCount(counts, medals[i]);
  const ordered = medals.slice().sort((a, b) => rank(a) - rank(b));

  return {
    state: {
      ...state,
      blooded,
      chain,
      chainAt: t,
      streak,
      bestStreak: streak > state.bestStreak ? streak : state.bestStreak,
      kills: state.kills + 1,
      deathsRow: 0,
      longest: dist > state.longest ? dist : state.longest,
      medals: counts,
    },
    medals: ordered,
  };
}

export function emptyQueue() {
  return { items: [], token: 1 };
}

// Keep at most MEDAL.QUEUE medals. The one on screen stays put. A new medal replaces the
// waiting one only when it ranks higher. ids may be unsorted; the best are kept.
// An unchanged queue is returned as the same object.
export function enqueueMedals(queue, ids) {
  const ranked = (ids || []).filter((id) => RANK.has(id)).slice().sort((a, b) => rank(a) - rank(b));
  if (!ranked.length) return queue;
  let items = queue.items;
  let token = queue.token || 1;
  let changed = false;
  const copy = () => { if (!changed) { items = items.slice(); changed = true; } };
  for (let i = 0; i < ranked.length; i++) {
    const id = ranked[i];
    if (items.length < MEDAL.QUEUE) {
      copy();
      const left = items.length === 0 ? MEDAL.SHOW_S : null;
      items = [...items, { id, left, token: token++ }];
      continue;
    }
    if (rank(id) < rank(items[1].id)) {
      copy();
      items = [items[0], { id, left: null, token: token++ }];
    }
  }
  if (!changed) return queue;
  return { items, token };
}

// Advance the head medal. A large dt walks through the waiting one as well.
// dt <= 0 returns the same queue. Exactly SHOW_S retires the head.
export function tickQueue(queue, dt) {
  if (!(dt > 0) || !queue.items.length) return queue;
  let items = queue.items;
  let remain = dt;
  while (items.length && remain > 0) {
    const head = items[0];
    const have = head.left == null ? MEDAL.SHOW_S : head.left;
    const left = have - remain;
    if (left > 1e-9) return { items: [{ ...head, left }, ...items.slice(1)], token: queue.token };
    remain -= have;
    items = items.slice(1);
    if (items.length && items[0].left == null) items = [{ ...items[0], left: MEDAL.SHOW_S }, ...items.slice(1)];
  }
  return { items, token: queue.token };
}
