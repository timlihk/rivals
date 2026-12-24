// Team Deathmatch end and the way back. Mixed into Game.
//   _tdmEnd(win)       the match is over (host verdict, the host's 'end', or the client safety): state
//                      'matchEnd', end screen (winner, MVP, full table with every player's damage, headshots
//                      and accuracy), input unlocked, touch controls hidden.
//   end screen         Rematch (host: a new 'start' with the same lobby), Back to lobby (a host brings everyone
//                      back: lobby live false), Main menu (leaves the room).
//   _tdmAbort(text)    the match stops early (the host left): everyone back to the lobby with a banner.
//   adaptive bots      the host records each Team Deathmatch result against bots (src/adapt_diff.js); after two
//                      one-sided ones in a row the host's end screen offers "Make bots easier / harder", which
//                      moves the enemy side's difficulty one level for the next match (only on the press).
import { mvp } from './tdm_rules.js';
import { statsById } from './match_stats.js';
import { setLive, applySet } from './lobby_state.js';
import { DIFFICULTY } from './config.js';
import { t } from './menu_text.js';
import { diffLabel } from './text_data.js';
import { humansSide, oneSided, nextStreak, adaptOffer, NO_STREAK } from './adapt_diff.js';

const teamName = (team) => t(team === 0 ? 'adapt.blue' : 'adapt.red');
const level = (k) => (DIFFICULTY[k] ? diffLabel(k) : String(k));

const acc = (s) => (s.shots ? Math.min(1, s.hits / s.shots) : 0);

export class TdmEndPart {
  _tdmEnd(win) {
    const T = this.tdm;
    if (!T || T.over) return;
    T.over = { win, at: performance.now() };
    if (this.isHost && this.lobby && this.teamCtx) this._adaptRecord();
    if (T.dead === null && this.player.alive) this._tdmAddStats();
    this.state = 'matchEnd';
    this.paused = false;
    this.audio.silenceLoops();
    this.timeScale = 1;
    this.spectate.end();
    const ht = this.hudTeam, me = this.roster.local, myTeam = me ? me.team : -1;
    ht.respawn({ show: false });
    ht.scoreboard(false);
    ht.protect(false);
    this.hud.show('hud', false);
    this.hud.show('pause', false);
    const home = typeof document !== 'undefined' && document.getElementById?.('settingsHome');
    if (home && this.hud.settingsEl) home.appendChild(this.hud.settingsEl);
    this.hud.setScope(false);
    this.arsenal.root.visible = false;
    this.input.clearAdsToggle?.();
    this.input.resetMagicMouseMatch?.();
    this.input.matchActive = false;
    this.input.setTouchVisible(false);
    this.input.unlock();
    this._tdmEndScreen();
    if (this.isHost && this.teamCtx?.online) this._lobbyBroadcast?.(); // anyone waiting in the lobby learns it is over
    const won = win === myTeam;
    this.audio.matchEnd(won);
    this.audio.say(this.mode === 'coop' ? (this.coop?.st.won ? t('coop.sayWon') : t('coop.sayEnd', { n: this.coop?.st.wave ?? 0 })) : t(win === 'draw' ? 'say.draw' : won ? 'say.victory' : 'say.defeat'));
    if (win !== 'draw') this.callouts?.matchEnd(won);
  }

  _tdmEndScreen() {
    const T = this.tdm, me = this.roster.local, s = T.stats, by = statsById(this._statRows());
    // every row from the host's stats (mode_tdm_stats.js); without them (the host never sent its 'end') only
    // my own row, from my arsenal, as before
    const rows = this._tdmRows().map((r) => (by[r.id] ? { ...r, ...by[r.id] } : r.me ? { ...r, dmg: s.dealt, heads: s.heads, acc: acc(s) } : r));
    this.hudTeam.end({
      show: true, win: T.over.win, myTeam: me ? me.team : -1, score: [...T.score.k], rows, mvp: mvp(T.score),
      isHost: this.isHost, adapt: this._adaptView(), onRematch: () => this._tdmRematch(), onLobby: () => this._tdmBackToLobby(), onMenu: () => this.teamLeave(),
    });
  }

  // the host's record of this match: one-sided against bots, or not (a mixed match or Hold resets the streak)
  _adaptRecord() {
    const T = this.tdm;
    const ros = this.roster.list.map((c) => ({ team: c.team, bot: c.kind === 'bot' }));
    const side = this.mode === 'tdm' ? humansSide(ros) : -1;
    this._adapt = nextStreak(this._adapt, oneSided(T.score.k, side, T.rules ? T.rules.kills : Infinity));
    this._adaptSide = side;
    this._adaptDone = null;
  }

  // what the end screen shows: { label, note, done } or null
  _adaptView() {
    if (!this.isHost || !this.lobby || !this.teamCtx) return null;
    if (this._adaptDone) return { done: true, note: this._adaptDone };
    const side = this._adaptSide;
    if (side !== 0 && side !== 1) return null;
    const enemy = 1 - side, o = adaptOffer(this._adapt, this.lobby.diff[enemy]);
    if (!o) return null;
    return {
      label: t(o.dir === 'easier' ? 'adapt.easier' : 'adapt.harder'),
      note: t(o.dir === 'easier' ? 'adapt.noteEasier' : 'adapt.noteHarder', { team: teamName(enemy), from: level(o.from), to: level(o.to) }),
      onPress: () => this._adaptPress(enemy, o.to),
    };
  }

  _adaptPress(enemy, to) {
    if (!this.isHost || !this.lobby) return;
    this._lobbySet(applySet(this.lobby, 'diff' + enemy, to));
    this._adapt = NO_STREAK;
    this._adaptDone = t('adapt.done', { team: teamName(enemy), to: level(to) });
    if (this.tdm && this.tdm.over) this._tdmEndScreen();
  }

  _tdmRematch() {
    if (!this.isHost) return;
    if (this.lobby && this.teamCtx) { this._teamStartMatch(); return; }
    const L = this._tdmLast;
    if (L) this.teamStart({ map: L.map, wx: L.wx, rules: L.rules, dur: L.dur, roster: L.roster, mode: L.mode, limit: L.rules && L.rules.limit });
  }

  // Back to lobby: the host ends the match for everyone (lobby live false); others just go to the lobby
  _tdmBackToLobby() {
    if (!this.lobby || !this.teamCtx) { this.teamStop(); return; }
    if (this.isHost) this._lobbySet(setLive(this.lobby, false));
    this._teamToLobby();
  }

  // the match stops early: back to the lobby with a banner (the room and its code stay)
  _tdmAbort(text) {
    if (!this.tdm && this.mode === 'duel') return;
    this._teamToLobby();
    this.hud.toast(text, 4000);
    if (this.teamCtx) this.teamCtx.status = text;
    this._lobbyRender();
  }
}
