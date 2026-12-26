// Mode panel: vs bot / with a friend / team battle, the bot's skill (only when a bot is involved: vs bot), and
// the rule preset (Standard / Realistic) with friendly fire under Realistic in team play. The rules go through
// the adapter in src/menu_rules.js (the saved settings 'rules' / 'rulesFF'). A guest in a friend's room sees
// the host's rules, read-only.
import { t, tIn, tx, getLang } from './menu_text.js';
import { createSheet, choice, markChosen, sectionKey, choiceKey } from './menu_sheet.js';
import { getRules, setRules, getFriendlyFire, setFriendlyFire, RULE_CHOICES } from './menu_rules.js';
import { cleanDroneId } from './drone_rules.js';
import { modeKey } from './menu_facts.js';
import { LENGTHS, winsFor, teamLimits, lengthOfWins } from './match_length.js';

const MODES = [['solo', 'modeSolo', 'modeSoloDesc'], ['lan', 'modeLan', 'modeLanDesc'], ['team', 'modeTeam', 'modeTeamDesc'], ['coop', 'modeCoop', 'modeCoopDesc']];
const SKILLS = ['trainee', 'easy', 'normal', 'hard']; // DIFFICULTY keys, easiest first (words: src/text_match.js)

const row = (id, cls = 'row') => { const r = document.createElement('div'); r.className = cls; r.id = id; return r; };

export function buildModeSheet(g, opts) {
  const sheet = createSheet('sheetMode', 'modeTitle', opts);
  const ui = () => { g.audio.ui(); };
  const modeRow = row('modeRow', 'row big');
  for (const [key, title, desc] of MODES) {
    const b = choiceKey('mode', key, title, desc);
    b.addEventListener('click', () => { g.setSetting('mode', key); ui(); });
    modeRow.appendChild(b);
  }
  const diffSec = sectionKey('skill', 'diffSec');
  const diffRow = row('diffRow');
  for (const key of SKILLS) {
    const b = choiceKey('diff', key, key, key + 'Desc');
    b.addEventListener('click', () => { g.setSetting('difficulty', key); ui(); });
    diffRow.appendChild(b);
  }
  const arcade = document.createElement('label'); // the guns bots may draw (src/config.js BOT_KITS_ARCADE)
  arcade.className = 'chk big'; arcade.id = 'botArcadeRow';
  const arcadeBox = document.createElement('input');
  arcadeBox.type = 'checkbox'; arcadeBox.id = 'botArcade';
  arcadeBox.addEventListener('change', () => { g.setSetting('botArcade', arcadeBox.checked); ui(); });
  arcade.append(arcadeBox, document.createTextNode(' '), tx(document.createElement('span'), 'botArcade'));
  const rulesSec = sectionKey('rules', 'rulesSec');
  const rulesRow = row('rulesRow');
  for (const key of RULE_CHOICES) {
    const b = choiceKey('rules', key, key, key + 'Desc');
    b.addEventListener('click', () => { setRules(key); ui(); });
    rulesRow.appendChild(b);
  }
  const ff = document.createElement('label');
  ff.className = 'chk big'; ff.id = 'rulesFFRow';
  const box = document.createElement('input');
  box.type = 'checkbox'; box.id = 'rulesFF';
  box.addEventListener('change', () => { setFriendlyFire(box.checked); ui(); });
  ff.append(box, document.createTextNode(' '), tx(document.createElement('span'), 'friendlyFire'));
  // the drone rule (src/drone_rules.js): ticked = the drone as it was before the sorties
  const dr = document.createElement('label');
  dr.className = 'chk big'; dr.id = 'classicDroneRow';
  const drBox = document.createElement('input');
  drBox.type = 'checkbox'; drBox.id = 'classicDrone';
  drBox.addEventListener('change', () => { g.setSetting('drone', drBox.checked ? 'classic' : 'sortie'); ui(); });
  dr.append(drBox, document.createTextNode(' '), tx(document.createElement('span'), 'classicDrone'));
  // match length: a duel's rounds, a team lobby's first limits (the host can still change them there)
  const lenSec = sectionKey('length', 'lengthSec');
  const lenRow = row('lengthRow');
  const lenKey = { standard: 'lengthStd', quick: 'lengthQuick' };
  for (const key of LENGTHS) {
    const b = choiceKey('len', key, lenKey[key]);
    b.appendChild(document.createElement('small'));
    b.addEventListener('click', () => { g.setSetting('length', key); ui(); });
    lenRow.appendChild(b);
  }
  const note = document.createElement('p');
  note.className = 'note hidden'; note.id = 'rulesNote'; tx(note, 'rulesHost');
  sheet.body.append(sectionKey('modeAsk'), modeRow, diffSec, diffRow, arcade, rulesSec, rulesRow, ff, dr, lenSec, lenRow, note);
  g.yardEntry?.(sheet.body); // the solo practice yard's button (src/mode_tdm.js) ...
  const yardRow = sheet.body.querySelector('#yardRow');
  if (yardRow) modeRow.after(yardRow); // ... right under the modes, so it shows without scrolling at 1280x720

  const syncLength = (mode, guest, hostWins) => {
    const len = guest ? lengthOfWins(hostWins) : g.settings.length === 'quick' ? 'quick' : 'standard';
    markChosen(lenRow, 'len', len);
    for (const b of lenRow.children) {
      const k = b.dataset.len, lim = teamLimits(k), suffix = mode === 'team' ? 'Team' : 'Duel';
      b.querySelector('small').textContent = t(lenKey[k] + suffix, { wins: winsFor(k), kills: lim.kills, mins: lim.mins });
      b.disabled = !!guest;
    }
  };

  const sync = (hostRules, hostWins, hostDrone) => {
    const s = g.settings, mode = modeKey(s.mode);
    const guest = mode === 'lan' && g.net.room && !g.net.host;
    const rules = guest && hostRules ? hostRules : getRules();
    markChosen(modeRow, 'mode', mode);
    markChosen(diffRow, 'diff', s.difficulty);
    markChosen(rulesRow, 'rules', rules);
    // English shows the preset in both languages ("Standard · 标准"); Chinese shows it once
    for (const b of rulesRow.children) {
      const k = b.dataset.rules, zh = getLang() === 'en' ? tIn('zh', k) : '';
      b.querySelector('b').textContent = t(k) + (zh ? ' · ' + zh : '');
    }
    const bot = mode === 'solo' || mode === 'coop'; // co-op: how strong the waves are
    diffSec.hidden = !bot; diffRow.hidden = !bot;
    arcade.hidden = mode === 'lan'; // a team battle's bots draw from the same kits
    arcadeBox.checked = s.botArcade === true;
    for (const b of rulesRow.children) b.disabled = !!guest;
    note.classList.toggle('hidden', !guest);
    ff.hidden = !(mode === 'team' && rules === 'realistic');
    lenSec.hidden = lenRow.hidden = mode === 'coop'; // a run lasts as long as the team does
    box.checked = getFriendlyFire();
    drBox.checked = cleanDroneId(guest ? hostDrone : s.drone) === 'classic';
    drBox.disabled = !!guest;
    syncLength(mode, guest, hostWins);
  };
  return { sheet, sync };
}
