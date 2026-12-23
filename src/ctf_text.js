// Capture the Flag words: the table is src/text_ctf.js, registered with the one lookup
// (src/i18n.js via src/text_all.js), so t() answers in the page's language as everywhere else.
//   t(key, vars)              the word in the page's language
//   callKey(flagTeam, ev, myTeam, mine)  the announcement key for a flag event as one team hears it
import { t, getLang } from './menu_text.js';
import { CTF_TEXT } from './text_ctf.js';

export { CTF_TEXT };
export { t, getLang };

// ev: ctf_rules EV_NAME ('take', 'pick', 'drop', 'return', 'auto', 'capture'); mine: I did it
export function callKey(flagTeam, ev, myTeam, mine) {
  const ours = flagTeam === myTeam;
  if (ev === 'take' || ev === 'pick') return ours ? 'ctfOurTaken' : mine ? 'ctfYouTake' : 'ctfWeTake';
  if (ev === 'drop') return ours ? 'ctfOurDropped' : 'ctfTheirDropped';
  if (ev === 'return' || ev === 'auto') return ours ? 'ctfOurReturned' : 'ctfTheirReturned';
  if (ev === 'capture') return ours ? 'ctfTheyCapture' : 'ctfWeCapture';
  return '';
}
