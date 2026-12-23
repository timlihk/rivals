// Who plays on which team (pure: no THREE / DOM). Used by the host's lobby and by mid-match joins.
//   member { id, team (0 blue | 1 red | -1 none), bot?: true, n?: name, diff?: difficulty key }
// Humans decide balance: bots only fill the empty slots and give way when a human arrives. Every function
// returns new data and leaves its input alone.
import { TEAM } from './config_team.js';

const isTeam = (t) => t === 0 || t === 1;
const humansOf = (list) => list.filter((m) => !m.bot);

// [blue, red] member counts (no-team members are not counted)
export function teamCounts(list) {
  const c = [0, 0];
  for (const m of list) if (isTeam(m.team)) c[m.team]++;
  return c;
}

// The humans' side in "Humans vs bots": the team with more humans, blue on a tie (and with nobody yet).
export function humanSide(list) {
  const hum = teamCounts(humansOf(list));
  return hum[1] > hum[0] ? 1 : 0;
}

// Team for a joining human: the smaller team (bots included), then the one with fewer humans, then blue.
// A team is full only when it already has `size` humans (a bot gives its slot up); -1 when both are.
// together ("Humans vs bots"): the humans' side whenever it has room for another human.
export function autoTeam(list, size = TEAM.maxTeam, together = false) {
  const all = teamCounts(list), hum = teamCounts(humansOf(list));
  if (together) {
    const side = humanSide(list);
    if (hum[side] < size) return side;
  }
  const open = [0, 1].filter((t) => hum[t] < size);
  if (!open.length) return -1;
  open.sort((a, b) => all[a] - all[b] || hum[a] - hum[b] || a - b);
  return open[0];
}

// Can human `id` move to toTeam? The target needs room among humans, and the human-count gap after the
// move must stay <= 1 (a move that narrows the gap is always allowed).
export function canSwitch(list, id, toTeam, size = TEAM.maxTeam) {
  const me = list.find((m) => m.id === id);
  if (!me || me.bot || !isTeam(toTeam) || me.team === toTeam) return false;
  const hum = teamCounts(humansOf(list));
  if (hum[toTeam] >= size) return false;
  const next = [...hum];
  next[toTeam]++;
  if (isTeam(me.team)) next[me.team]--;
  const gap = Math.abs(next[0] - next[1]);
  return gap <= 1 || gap < Math.abs(hum[0] - hum[1]);
}

// "Humans vs bots": every human on the humans' side (humanSide), order kept; null when they do not fit
// on one team (more than TEAM.maxTeam humans). The caller grows the team size when needed.
export function gather(list) {
  if (humansOf(list).length > TEAM.maxTeam) return null;
  const side = humanSide(list);
  return list.map((m) => (m.bot || m.team === side ? { ...m } : { ...m, team: side }));
}

// Humans split evenly (difference <= 1) with as few moves as possible: unassigned humans join the smaller
// side, then the last-listed humans of the bigger side cross over. Bots and order are kept.
export function balance(list) {
  const out = list.map((m) => ({ ...m }));
  const hum = teamCounts(humansOf(out));
  for (const m of out) {
    if (m.bot || isTeam(m.team)) continue;
    m.team = hum[1] < hum[0] ? 1 : 0;
    hum[m.team]++;
  }
  while (Math.abs(hum[0] - hum[1]) > 1) {
    const from = hum[0] > hum[1] ? 0 : 1;
    const m = out.findLast((q) => !q.bot && q.team === from);
    m.team = 1 - from;
    hum[from]--; hum[1 - from]++;
  }
  return out;
}

// How many bots each team should have: up to `size` combatants per team, never above TEAM.maxPlayers
// in total (the cap trims the fuller team first). fill: true / false for both teams, or [blue, red].
// size: one number, or [blue, red] when the sides differ (Co-op Survival).
function botTargets(hum, size, fill) {
  const on = Array.isArray(fill) ? [!!fill[0], !!fill[1]] : [!!fill, !!fill], sizes = Array.isArray(size) ? size : [size, size];
  if (!on[0] && !on[1]) return [0, 0];
  const want = [0, 1].map((t) => (on[t] ? Math.max(0, sizes[t] - hum[t]) : 0));
  let room = Math.max(0, TEAM.maxPlayers - hum[0] - hum[1]);
  const got = [0, 0];
  while (room > 0 && (got[0] < want[0] || got[1] < want[1])) {
    const t = got[0] >= want[0] ? 1 : got[1] >= want[1] ? 0 : (hum[0] + got[0] <= hum[1] + got[1] ? 0 : 1);
    got[t]++; room--;
  }
  return got;
}

// a name from the list that nobody uses yet (falls back to "BOT <id>")
function freeName(names, used, id) {
  const n = (names || []).find((x) => !used.has(x));
  return n || `BOT ${id}`.slice(0, TEAM.nameMax);
}

// Bots to add and remove so both teams match the team size.
//   humans: [{ id, team, n? }], bots: current bots [{ id, team, diff, n }], size: 1..TEAM.maxTeam (or [blue, red]),
//   fill: bots on (or [blue, red]), diffs: [blue key, red key], nextId: next unused bot id, names: callsigns to use
// -> { add: [{ id, team, diff, n }], remove: [bot ids, highest first], nextId }. Ids are never reused.
export function fillPlan({ humans = [], bots = [], size = TEAM.maxTeam, fill = true, diffs = [], nextId = TEAM.botId0, names = TEAM.botNames }) {
  const target = botTargets(teamCounts(humans), size, fill);
  const remove = [], kept = [];
  for (const t of [0, 1]) {
    const mine = bots.filter((b) => b.team === t).sort((a, b) => a.id - b.id);
    kept.push(...mine.slice(0, target[t]));
    remove.push(...mine.slice(target[t]).map((b) => b.id));
  }
  remove.push(...bots.filter((b) => !isTeam(b.team)).map((b) => b.id));
  remove.sort((a, b) => b - a);
  const used = new Set([...kept.map((b) => b.n), ...humans.map((h) => h.n)].filter(Boolean));
  const add = [];
  let id = Math.max(nextId, TEAM.botId0);
  for (const t of [0, 1]) {
    const have = kept.filter((b) => b.team === t).length;
    for (let i = have; i < target[t]; i++) {
      const n = freeName(names, used, id);
      used.add(n);
      add.push({ id, team: t, diff: diffs[t] || TEAM.defaultDiff, n });
      id++;
    }
  }
  return { add, remove, nextId: id };
}
