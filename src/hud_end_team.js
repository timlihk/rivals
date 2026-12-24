// End-of-match screen for team play (#tmEnd): VICTORY / DEFEAT / DRAW for my team, the final score, the MVP
// and the full per-player table (with damage / headshots / accuracy when given), then Rematch (host only),
// Back to lobby and Main menu. Names are set with textContent.
import { endTitle } from './hud_team_format.js';
import { teamTables } from './hud_scoreboard.js';
import { el, button, setText, setHidden, setDisabled, call } from './hud_dom.js';
import { t, tx } from './menu_text.js';
import { mountSummary, teamSummary } from './hud_summary.js';
import { mountMatchendView } from './matchend_view.js';
import { mt } from './matchend_text.js';
import { holdEndButtons } from './end_guard.js';

const hasExtra = (rows) => (rows || []).some((r) => r && (Number.isFinite(r.dmg) || Number.isFinite(r.heads) || Number.isFinite(r.acc)));

export class EndView {
  constructor(game) {
    this.game = game;
    this.el = el('div', 'screen center hidden');
    this.el.id = 'tmEnd';
    const card = el('div', 'card');
    this.title = el('h2');
    this.title.id = 'tmEndTitle';
    this.score = el('div', 'te-score');
    this.mvp = el('div', 'te-mvp');
    this.cols = el('div', 'te-cols');
    const btns = el('div', 'btns');
    this.rematch = button('cta', t('rematch'), 'tmRematch');
    this.lobby = tx(button('ghost', '', 'tmLobby'), 'end.toLobby');
    this.menu = tx(button('ghost', '', 'tmMenu'), 'mainMenu');
    btns.append(this.rematch, this.lobby, this.menu);
    // the host's adaptive-bots offer (mode_tdm_end.js _adaptView): one button and a line
    this.adapt = el('div', 'te-adapt');
    this.adaptNote = el('span');
    this.adaptBtn = button('ghost', t('adapt.easier'), 'tmAdapt');
    this.adapt.append(this.adaptNote, this.adaptBtn);
    setHidden(this.adapt, true);
    card.append(this.title, this.score, this.mvp, this.cols, this.adapt, btns);
    this.kc = mountSummary(card, btns);
    this.me = mountMatchendView(this.el, card, this.adapt);
    this.el.appendChild(card);
    document.body.appendChild(this.el);
    this.o = {};
    const ui = () => { const a = this.game.audio; if (a && a.init) { a.init(); a.ui(); } };
    this.rematch.addEventListener('click', () => { if (this.o.isHost) { ui(); call(this.o.onRematch); } });
    this.lobby.addEventListener('click', () => { ui(); call(this.o.onLobby); });
    this.menu.addEventListener('click', () => { ui(); call(this.o.onMenu); });
    this.adaptBtn.addEventListener('click', () => { const a = this.o.adapt; if (this.o.isHost && a && a.onPress) { ui(); call(a.onPress); } });
  }

  // o: { show, win: 0|1|'draw', myTeam, score: [b, r], rows, mvp: id, isHost, onRematch, onLobby, onMenu }
  set(o = {}) {
    this.o = o;
    holdEndButtons(this.el, !!o.show && this.el.classList.contains('hidden'));
    setHidden(this.el, !o.show);
    if (!o.show) return;
    const head = endTitle(o.win, o.myTeam);
    setText(this.title, head.title);
    this.title.className = head.cls;
    const sc = Array.isArray(o.score) ? o.score : [0, 0];
    this.score.replaceChildren(el('small', null, t('team.blue')), el('span', 't0', String(sc[0] ?? 0)), document.createTextNode('–'),
      el('span', 't1', String(sc[1] ?? 0)), el('small', null, t('team.red')));
    const rows = Array.isArray(o.rows) ? o.rows : [];
    const best = rows.find((r) => r && r.id === o.mvp);
    setHidden(this.mvp, !best);
    if (best) this.mvp.replaceChildren(el('span', 'star', '★'), document.createTextNode('MVP'), el('b', null, String(best.name ?? '?')),
      document.createTextNode(t('lbs.killsN', { n: Math.round(best.k || 0) })));
    this.cols.replaceChildren(...teamTables(rows, { extra: hasExtra(rows), mvp: o.mvp, end: true }));
    const a = o.isHost ? o.adapt : null;
    setHidden(this.adapt, !a);
    if (a) { setText(this.adaptNote, a.note || ''); setText(this.adaptBtn, a.label || ''); setHidden(this.adaptBtn, !!a.done); }
    setDisabled(this.rematch, !o.isHost);
    setText(this.rematch, mt(o.isHost ? 'playAgain' : 'waitingHost')); // Back to lobby / Main menu: tx labels above
    this.kc.set(teamSummary(this.game, o));
    const meModel = this.game?._meTeamModel?.(o);
    if (meModel && this.me) {
      setText(this.title, meModel.headline.title);
      this.title.className = meModel.headline.cls;
      this.me.set(meModel);
      meModel.focus?.(this.rematch);
    }
  }

  get visible() { return !this.el.classList.contains('hidden'); }
  hide() { setHidden(this.el, true); }
}
