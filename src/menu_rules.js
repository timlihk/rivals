// The menu's adapter to the match rule preset (Standard / Realistic, src/config_rules.js) and its friendly-fire
// option. The Mode sheet reads and writes only through these calls. The values are the saved settings
// 'rules' / 'rulesFF' (src/settings_load.js): a solo match and a host's room start with them (src/rules.js
// settingsRules); a guest's own choice does not travel.
import { RULE_IDS, RULE_DEFAULT } from './config_rules.js';

export const RULE_CHOICES = RULE_IDS;
let game = null;

export function bindRules(g) { game = g; }
export const getRules = () => (game && RULE_IDS.includes(game.settings.rules) ? game.settings.rules : RULE_DEFAULT);
export function setRules(id) { if (game) game.setSetting('rules', RULE_IDS.includes(id) ? id : RULE_DEFAULT); }
export const getFriendlyFire = () => !!game && game.settings.rulesFF === true;
export function setFriendlyFire(on) { if (game) game.setSetting('rulesFF', !!on); }
