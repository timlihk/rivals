// The rule preset's display name: both languages on the English page, the Chinese once on the Chinese page. The menu's control is in the Mode sheet
// (src/menu_mode.js, through src/menu_rules.js); the host's choice is what a LAN duel or a team lobby starts with.
import { RULE_LABELS } from './config_rules.js';
import { getLang } from './i18n.js';

export const rulesLabel = (id) => {
  const l = RULE_LABELS[id] || RULE_LABELS.standard;
  return getLang() === 'zh' ? l.zh : l.en + ' · ' + l.zh;
};
