// One roster column of the team lobby (BLUE or RED): rows keyed by combatant id, updated in place so a
// render with an unchanged roster touches nothing. Names are set with textContent only.
import { DIFFICULTY } from './config.js';
import { NET } from './config_net.js';
import { rosterSlots, teamFull, pingLevel } from './hud_team_format.js';
import { el, button, setText, setAttr, setHidden, call } from './hud_dom.js';
import { t, tx } from './menu_text.js';
import { shownName } from './name_text.js';
import { diffLabel as diffWord } from './text_data.js';

const CROWN = '<svg viewBox="0 0 18 14" aria-hidden="true"><path d="M1 12h16l1-9-5 4-4-6-4 6-5-4z" fill="currentColor"/></svg>';
const TEAM_CLS = ['blue', 'red'];
const teamName = (team) => t(team === 0 ? 'team.blue' : 'team.red');
const diffLabel = (k) => (DIFFICULTY[k] ? diffWord(k) : String(k || '').toUpperCase());

function newRow() {
  const r = el('div', 'lb-row');
  const crown = el('span', 'crown');
  crown.innerHTML = CROWN; // static icon, no data
  crown.setAttribute('data-t-title', 'host'); crown.title = t('host');
  const nm = el('span', 'nm');
  nm.setAttribute('translate', 'no'); // a player's or bot's name is the same in every language
  r.append(nm, crown, tx(el('span', 'badge you'), 'hudYou'), el('span', 'badge bot'), tx(el('span', 'badge old'), 'lb.oldVersion'),
    el('span', 'ping'), el('span', 'rdy'));
  const mv = button('lb-act move', '⇄'), kick = button('lb-act kick', '✕');
  mv.dataset.act = 'move'; kick.dataset.act = 'kick';
  r.append(mv, kick);
  return r;
}

const part = (r, cls) => r.querySelector('.' + cls.replace(/ /g, '.'));

// fills one row from its slot; ctx: { me, hostId, isHost, build, offline, team, fill }
function fillRow(r, slot, ctx) {
  const m = slot.m || {};
  const empty = slot.kind === 'empty', bot = slot.kind === 'bot', member = slot.kind === 'member';
  const me = member && m.id === ctx.me;
  r.classList.toggle('empty', empty);
  r.classList.toggle('me', me);
  r.classList.toggle('isbot', bot);
  if (empty) delete r.dataset.id; else r.dataset.id = String(m.id);
  setText(part(r, 'nm'), empty ? t(ctx.fill ? 'lb.botJoins' : 'lb.openSlot') : shownName(m.n, me));
  if (empty) part(r, 'nm').removeAttribute('translate'); else part(r, 'nm').setAttribute('translate', 'no');
  setHidden(part(r, 'crown'), !(member && m.id === ctx.hostId));
  setHidden(part(r, 'badge you'), !me);
  const b = part(r, 'badge bot');
  setHidden(b, !bot);
  setText(b, bot ? t('lb.botBadge', { skill: diffLabel(m.diff) }) : '');
  setHidden(part(r, 'badge old'), !(member && ctx.build && m.ver && m.ver !== ctx.build));
  const ping = part(r, 'ping');
  const showPing = member && !ctx.offline && Number.isFinite(m.ping) && m.id !== ctx.me;
  setText(ping, showPing ? Math.round(m.ping) + ' ms' : '');
  const pcls = 'ping' + (showPing ? ' ' + pingLevel(m.ping, NET.pingWarn, NET.pingBad) : ' hidden');
  if (ping.className.trim() !== pcls.trim()) ping.className = pcls;
  const rdy = part(r, 'rdy');
  setHidden(rdy, !member);
  rdy.classList.toggle('on', member && !!m.ready);
  rdy.title = t(member && m.ready ? 'lb.isReady' : 'lb.notReady');
  const ctl = ctx.isHost && member && !me;
  const mv = part(r, 'lb-act move'), kick = part(r, 'lb-act kick');
  setHidden(mv, !ctl); setHidden(kick, !ctl || ctx.offline);
  const moveTo = t('lb.moveTo', { team: teamName(1 - ctx.team) });
  setAttr(mv, 'aria-label', moveTo);
  mv.title = moveTo;
  setAttr(kick, 'aria-label', t('lb.kick'));
  kick.title = t('lb.kick');
}

export class RosterColumn {
  // team: 0 blue, 1 red. cb: () => callbacks object of the lobby view
  constructor(team, cb) {
    this.team = team;
    this.rows = new Map();
    this.el = el('section', 'lb-col ' + TEAM_CLS[team]);
    const head = el('div', 'lb-colhead');
    head.append(el('i', 'tm-mk ' + (team === 0 ? 'd' : 'c')), tx(el('b'), team === 0 ? 'team.blue' : 'team.red'), el('span', 'cnt'));
    this.count = head.lastChild;
    this.list = el('div', 'lb-list');
    this.list.id = team === 0 ? 'lobbyBlue' : 'lobbyRed';
    this.join = button('tm-join', t('lb.joinTeam', { team: teamName(team) }), team === 0 ? 'joinBlue' : 'joinRed');
    this.el.append(head, this.list, this.join);
    this.join.addEventListener('click', () => call(cb().onWant, { team }));
    this.list.addEventListener('click', (e) => {
      const b = e.target.closest('button[data-act]');
      const row = b && b.closest('.lb-row');
      if (!row || !row.dataset.id) return;
      const id = Number(row.dataset.id);
      if (b.dataset.act === 'move') call(cb().onMove, id, 1 - team);
      else if (b.dataset.act === 'kick') call(cb().onKick, id);
    });
  }

  render(lobby, ctx) {
    const c = { ...ctx, team: this.team, fill: !!lobby.fill && lobby.mode !== 'coop' }; // co-op seats wait for friends, not bots
    const slots = rosterSlots(lobby, this.team);
    const keys = slots.map((s) => (s.kind === 'empty' ? 'e' + s.slot : s.kind[0] + s.id));
    for (const [k, r] of this.rows) if (!keys.includes(k)) { r.remove(); this.rows.delete(k); }
    keys.forEach((k, i) => {
      let r = this.rows.get(k);
      if (!r) { r = newRow(); this.rows.set(k, r); }
      fillRow(r, slots[i], c);
      if (this.list.children[i] !== r) this.list.insertBefore(r, this.list.children[i] || null);
    });
    const filled = slots.filter((s) => s.kind !== 'empty').length;
    setText(this.count, filled + ' / ' + (lobby.size || 0));
    const mine = (lobby.members || []).find((m) => m && m.id === ctx.me);
    const off = (mine && mine.team === this.team) || teamFull(lobby, this.team);
    if (this.join.disabled !== off) this.join.disabled = off;
    const team = teamName(this.team);
    setText(this.join, t(mine && mine.team === this.team ? 'lb.youAre' : teamFull(lobby, this.team) ? 'lb.teamFull' : 'lb.joinTeam', { team }));
  }
}
