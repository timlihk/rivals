// In-match HUD for team play: top bar "BLUE 12 · 7:41 · 9 RED" with alive dots,
// kill feed, scoreboard, name tags, spawn shield, respawn screen and end screen. A view only, driven by
// plain data from the TDM game code; the duel HUD in hud.js stays untouched (show() swaps the top bars).
// Colours come from TEAMS in src/soldier_config.js through --tm-blue / --tm-red (setPalette).
import { TEAMS } from './soldier_config.js';
import { applyPaletteVars } from './access_colors.js';
import { fmtClock, clockLow } from './hud_team_format.js';
import { injectTeamCss } from './hud_team_css.js';
import { injectLobbyCss } from './hud_lobby_css.js';
import { KillFeed } from './hud_feed.js';
import { ScoreBoard } from './hud_scoreboard.js';
import { NameTags } from './hud_tags.js';
import { RespawnView } from './hud_respawn.js';
import { EndView } from './hud_end_team.js';
import { el, setText, setHidden } from './hud_dom.js';
import { tx, t as tt } from './menu_text.js';

const TEXT_LIFT = 0.35; // team colours are lightened by this share toward white for text on dark panels
const triple = (rgb, lift) => rgb.map((c) => Math.round(255 * Math.min(1, c + (1 - c) * lift))).join(',');
const css = (rgb, lift) => 'rgb(' + triple(rgb, lift) + ')';

function side(team) {
  const s = el('div', 'tt-side ' + (team === 0 ? 'blue' : 'red'));
  const row = el('div', 'tt-row');
  const mk = el('i', 'tm-mk ' + (team === 0 ? 'd' : 'c'));
  const label = tx(el('b'), team === 0 ? 'team.blue' : 'team.red'), score = el('span', null, '0');
  score.id = team === 0 ? 'tmBlue' : 'tmRed';
  if (team === 0) row.append(mk, label, score); else row.append(score, label, mk);
  const dots = el('div', 'tt-dots');
  const mine = el('small');
  s.append(row, dots, mine);
  return { s, score, dots, mine };
}

export class TeamHud {
  constructor(game) {
    this.game = game;
    injectLobbyCss(); // the --tm-* colour variables live there
    injectTeamCss();
    const hud = document.getElementById('hud') || document.body;
    this.top = el('div', 'hidden');
    this.top.id = 'tmTop';
    this.sides = [side(0), side(1)];
    const mid = el('div', 'tt-mid');
    this.clock = el('div', null, '0:00');
    this.clock.id = 'tmClock';
    mid.appendChild(this.clock);
    this.top.append(this.sides[0].s, mid, this.sides[1].s);
    this.tagsView = new NameTags(hud, game);
    this.feedView = new KillFeed(hud);
    this.board = new ScoreBoard(hud);
    this.prot = el('div', 'hidden');
    this.prot.id = 'tmProtect';
    this.prot.appendChild(tx(el('b'), 'tm.shield'));
    this.shimmer = el('div', 'hidden');
    this.shimmer.id = 'tmShimmer';
    hud.append(this.top, this.shimmer, this.prot);
    this.respawnView = new RespawnView(game);
    this.endView = new EndView(game);
    this.on = false;
    this.aliveKey = '';
    this.setPalette(TEAMS.palette || 'standard');
    this.show(false);
  }

  // 'standard' | 'deutan' | 'tritan' | 'contrast' (legacy 'colorblind' maps to 'deutan')
  setPalette(name) {
    this.palette = applyPaletteVars(name);
  }

  // switch the top bar between the duel view and the team view; off also hides every team overlay
  show(on) {
    this.on = !!on;
    setHidden(this.top, !on);
    setHidden(this.feedView.el, !on);
    setHidden(this.tagsView.el, !on);
    const duelTop = document.getElementById('top');
    if (duelTop) duelTop.style.display = on ? 'none' : '';
    const inp = this.game.input;
    if (inp && typeof inp.setScoreVisible === 'function') inp.setScoreVisible(on);
    if (!on) { this.board.set(false); this.tagsView.clear(); this.protect(false); this.crosshairMate(false); this.respawnView.hide(); }
  }

  setScore(blue, red, myTeam) {
    setText(this.sides[0].score, Number.isFinite(blue) ? blue : 0);
    setText(this.sides[1].score, Number.isFinite(red) ? red : 0);
    this.sides.forEach((s, t) => { s.s.classList.toggle('mine', myTeam === t); setText(s.mine, myTeam === t ? tt('tm.yours') : ''); });
  }

  setClock(secondsLeft) {
    setText(this.clock, fmtClock(secondsLeft));
    this.clock.classList.toggle('low', clockLow(secondsLeft));
  }

  // alive dots per team: arrays of booleans
  setAlive(blue, red) {
    const key = JSON.stringify([blue, red]);
    if (key === this.aliveKey) return;
    this.aliveKey = key;
    [blue, red].forEach((list, t) => {
      const arr = Array.isArray(list) ? list : [];
      this.sides[t].dots.replaceChildren(...arr.map((a) => el('i', a ? '' : 'dead')));
    });
  }

  feed(ev) { this.feedView.push(ev); }
  setMe(name) { this.feedView.myName = name == null ? '' : String(name); }
  scoreboard(visible, data) { this.board.set(!!visible && this.on, data); }
  tags(camera, items, aim) { if (this.on) this.tagsView.update(camera, items, aim); }
  crosshairMate(on) { const c = document.getElementById('crosshair'); if (c) c.classList.toggle('mate', !!on); }
  respawn(o) { this.respawnView.set(o || {}); }
  protect(on) { setHidden(this.prot, !on); setHidden(this.shimmer, !on); }
  end(o) { this.endView.set(o || {}); }
  update(dt) { this.feedView.update(dt); }

  reset() {
    this.feedView.clear();
    this.board.clear();
    this.tagsView.clear();
    this.respawnView.hide();
    this.endView.hide();
    this.protect(false);
    this.crosshairMate(false);
    this.aliveKey = '';
    this.setAlive([], []);
    this.setScore(0, 0, -1);
    this.setClock(0);
  }
}
