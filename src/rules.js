// The match's rule preset (src/config_rules.js): the one accessor gameplay code reads. The host's choice travels
// with the match options (duel 'start' rp / rff, team lobby and 'start' rules.rp / rules.rff); an absent or
// unknown id is 'standard', so a standard match sends exactly the messages it always did.
//   cleanRuleId(v)            a known preset id, else 'standard'
//   matchRules(rp, rff)       the frozen preset for a match (rff: reflected friendly fire, realistic team play only)
//   setMatchRules(game, o)    also picks the match's drone (src/drone_rules.js); at match start, from the match state (never from a local setting)
//   rulesOf(game)             what the match runs (standard when nothing was set)
//   respawnDelay(game)        s dead before a respawn in the modes that have one
//   wireRules(o)              the fields to add to an outgoing message / rules object ({} for standard)
//   botDamageScale(rules, D)  an AI bot's damage scale at difficulty D: the preset's table, else D.dmgMul
import { RULE_PRESETS, RULE_DEFAULT } from './config_rules.js';
import { TEAM } from './config_team.js';
import { DIFFICULTY } from './config.js';
import { cleanDroneId } from './drone_rules.js';

const own = (o, k) => typeof k === 'string' && Object.prototype.hasOwnProperty.call(o, k);
export const cleanRuleId = (v) => (own(RULE_PRESETS, v) ? v : RULE_DEFAULT);
const flag = (v) => v === true || v === 1;

const reflected = new Map();
export function matchRules(rp, rff) {
  const id = cleanRuleId(rp), base = RULE_PRESETS[id];
  if (!(id !== RULE_DEFAULT && flag(rff))) return base;
  if (!reflected.has(id)) reflected.set(id, Object.freeze({ ...base, reflectFF: true }));
  return reflected.get(id);
}

export const STANDARD = RULE_PRESETS[RULE_DEFAULT];
export function rulesOf(game) { return (game && game.matchRules) || STANDARD; }
export const isRealistic = (game) => rulesOf(game).id !== RULE_DEFAULT;

export function setMatchRules(game, o) {
  const r = matchRules(o && o.rp, o && o.rff);
  game.matchRules = r;
  game.droneId = cleanDroneId(o && o.drone); // sortie or classic (src/drone_rules.js)
  if (game.roster) game.roster.rules = r;
  return r;
}

// Only a non-standard preset adds fields, so standard messages stay byte for byte what they were.
export function wireRules(o) {
  const id = cleanRuleId(o && o.rp);
  if (id === RULE_DEFAULT) return {};
  return flag(o && o.rff) ? { rp: id, rff: true } : { rp: id };
}

// The host's local choice (saved settings) as match options.
export const settingsRules = (s) => wireRules({ rp: s && s.rules, rff: s && s.rulesFF });

// s dead before a respawn (team modes): the standard delay, shortened in a preset that kills faster
export const respawnDelay = (game) => TEAM.respawn * rulesOf(game).respawnMul;

// realistic team play with friendly fire on: a teammate stops a round or a blade and the shooter is hurt instead
export const reflectFF = (game) => rulesOf(game).reflectFF && game.mode !== 'duel';

// A difficulty's key ('easy' / 'normal' / 'hard'): the table entry itself, or a copy that kept its label.
const diffKey = (D) => Object.keys(DIFFICULTY).find((k) => DIFFICULTY[k] === D || (D && DIFFICULTY[k].label === D.label));
export function botDamageScale(rules, D) {
  const table = rules && rules.botDmgMul;
  if (!table) return D && Number.isFinite(D.dmgMul) ? D.dmgMul : 1;
  const k = diffKey(D);
  return k && Number.isFinite(table[k]) ? table[k] : 1;
}
