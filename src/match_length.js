// Match length (pure: no THREE / DOM; tests in test/match_length.test.mjs): Standard or Quick.
//   duel   Standard first to RULES.winsNeeded rounds, Quick first to RULES.quickWins. The host's choice travels
//          as wn in the duel 'start' (and 'opts' for the guest's menu) only when it is not Standard, so a
//          standard start is byte for byte what it always was.
//   team   Quick sets the kill and time limits to TEAM.quickKills / TEAM.quickMins (whichever comes first);
//          Hold keeps its score limit at the lowest option. Nothing new on the wire: the limits are already in
//          the lobby's and the start's rules.
// The host's last choice is the saved setting 'length' ('standard' | 'quick').
import { RULES } from './config.js';
import { TEAM } from './config_team.js';
import { DOM } from './dom_config.js';

export const LENGTHS = ['standard', 'quick'];
export const cleanLength = (v) => (v === 'quick' ? 'quick' : 'standard');

// rounds to win a duel of this length
export const winsFor = (len) => (cleanLength(len) === 'quick' ? RULES.quickWins : RULES.winsNeeded);
// the duel 'start' / 'opts' field: {} for Standard
export const wireWins = (len) => (cleanLength(len) === 'quick' ? { wn: RULES.quickWins } : {});
// a received wn: a known length's rounds, else Standard
export const cleanWins = (v) => (v === RULES.quickWins ? v : RULES.winsNeeded);
export const lengthOfWins = (wn) => (wn === RULES.quickWins ? 'quick' : 'standard');

// the team limits of a length (rules fields to merge)
export function teamLimits(len) {
  return cleanLength(len) === 'quick'
    ? { kills: TEAM.quickKills, mins: TEAM.quickMins, limit: Math.min(...DOM.limitOptions) }
    : { kills: TEAM.kills, mins: TEAM.mins, limit: DOM.limit };
}

// which length a team lobby's rules are: 'standard', 'quick' or 'custom' (other kill / time limits)
export function lengthOfRules(r) {
  if (!r) return 'standard';
  if (r.kills === TEAM.quickKills && r.mins === TEAM.quickMins) return 'quick';
  if (r.kills === TEAM.kills && r.mins === TEAM.mins) return 'standard';
  return 'custom';
}
