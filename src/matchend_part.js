// Game mixin for unified match-end tracking, host-authoritative multiplayer sync, personal bests,
// awards, and rendering across Duel, Team Deathmatch, Hold and Capture the Flag. Mixed into Game via src/team_parts.js.
import { coopSummary } from './coop_best.js';
import { MATCHEND } from './config_matchend.js';
import { addDamage, countShot, countHit, shotTotals, psMsg } from './match_stats.js';
import { medalChips, pickMvp } from './hud_summary.js';
import {
  createTracker, noteTrackHit, noteTrackShot, noteTrackKill, noteTrackAlive,
} from './matchend_stats.js';
import { pickAwards } from './matchend_awards.js';
import { loadPersonalBests, savePersonalBests, evaluatePersonalBest } from './matchend_pb.js';
import { packExtraRows, extraById, fullStatsById, packDuelEndRows, duelEndById } from './matchend_net.js';
import { detectMatchendLang, mt } from './matchend_text.js';
import { mountMatchendView } from './matchend_view.js';
import { distBetween, teamHeadline, mergeTeamRow, buildDuelRow } from './matchend_rows.js';
import { ctfBoard, ctfRow } from './matchend_ctf.js';
import { gapOk } from './net_rate.js';
import { NET_LIMITS } from './config_net.js';

let matchSeq = 0;
const MODE_LABEL = { tdm: 'modeTdm', hold: 'modeHold', ctf: 'modeCtf', coop: 'modeCoop' };

function newState(mode = 'duel') {
  return {
    mode, key: (++matchSeq) + ':' + mode, tracker: createTracker(),
    duelAcc: { sh: 0, hi: 0, hd: 0, dmg: 0 }, duelDmgTo: {}, duelBotShots: {}, duelReports: {},
    duelEndAt: 0, duelResend: null, meGap: new Map(), hostExtra: null, hostDuel: null, pbKey: '', pbPrev: null, focusedKey: '',
  };
}

// the primary button takes the keyboard focus once per match, after MATCHEND.focusDelayMs: a key still held
// from play (Space to jump, auto-repeating) must not land on it and start a rematch on its release
function focusPrimary(btn, meState) {
  if (!btn || !meState || meState.focusedKey === meState.key) return;
  meState.focusedKey = meState.key;
  setTimeout(() => {
    if (btn.disabled || typeof btn.focus !== 'function' || btn.closest?.('.hidden')) return;
    try { btn.focus({ preventScroll: true }); } catch { /* not focusable */ }
  }, MATCHEND.focusDelayMs);
}

export class MatchendPart {
  _meEnsure(mode) {
    if (!this._me) this._me = newState(mode || this.mode || 'duel');
    return this._me;
  }

  _meReset(mode) {
    if (this._me?.duelResend) clearTimeout(this._me.duelResend);
    this._me = newState(mode || this.mode || 'duel');
  }

  // Bank current round's arsenal stats before arsenal.reset() in Duel mode.
  _meBankArsenal() {
    if (this.mode !== 'duel') return;
    const M = this._meEnsure('duel'), a = this.arsenal;
    if (!a) return;
    M.duelAcc = {
      sh: M.duelAcc.sh + (a.shots || 0),
      hi: M.duelAcc.hi + (a.hits || 0),
      hd: M.duelAcc.hd + (a.heads || 0),
      dmg: M.duelAcc.dmg + (a.dealt || 0),
    };
  }

  _meDuelLocalShots() {
    const M = this._meEnsure('duel'), a = this.arsenal || {};
    return {
      sh: M.duelAcc.sh + (a.shots || 0),
      hi: M.duelAcc.hi + (a.hits || 0),
      hd: M.duelAcc.hd + (a.heads || 0),
    };
  }

  _meOnBotShot(id) {
    if (this.mode !== 'duel' || this.state !== 'live') return;
    const M = this._meEnsure('duel');
    M.duelBotShots = countShot(M.duelBotShots, id);
    M.tracker = noteTrackShot(M.tracker, id);
  }

  // Called from hits.js game.hit for every mode (Duel, TDM, Hold).
  _meOnHit(c, shooterId, zone, hp0, alive0) {
    if (this.state !== 'live' || !alive0 || !c || !c.ent) return;
    const R = this.roster;
    if (!R || !R.hostile(shooterId, c.id, false)) return; // enemies only: friendly fire is no damage, assist or hit
    const M = this._meEnsure(this.mode);
    const loss = Math.max(0, hp0 - Math.max(0, c.ent.hp));
    if (this.mode !== 'duel') {
      if (!this.isHost) return;
      M.tracker = noteTrackHit(M.tracker, {
        victim: c.id, shooter: shooterId, life: c.ent.life, time: this.time || 0, dmg: loss, head: zone === 'head', hostile: true,
      });
      return;
    }
    // Duel mode
    const s = R.get(shooterId);
    if (s && s.kind === 'bot' && R.isMine(shooterId)) {
      M.duelBotShots = countHit(M.duelBotShots, shooterId, zone === 'head');
    }
    if (R.isMine(c.id) && !c.ent.remote && loss > 0) {
      M.duelDmgTo = addDamage(M.duelDmgTo, shooterId, loss, c.id);
      M.tracker = noteTrackHit(M.tracker, {
        victim: c.id, shooter: shooterId, life: c.ent.life, time: this.time || 0,
        dmg: loss, head: zone === 'head', hostile: true, recordHit: false, recordDmg: true,
      });
    }
  }

  // Host observes a remote-to-remote hit in _mpHit so assists between remote humans are tracked.
  _meOnRemoteHit(c, shooterId) {
    if (!this.isHost || this.mode === 'duel' || this.state !== 'live' || !c || !c.ent) return;
    if (!this.roster?.hostile(shooterId, c.id, false)) return; // friendly fire: no assist
    const M = this._meEnsure(this.mode);
    M.tracker = noteTrackHit(M.tracker, {
      victim: c.id, shooter: shooterId, life: c.ent.life, time: this.time || 0, dmg: 1, hostile: true,
    });
  }

  // Host records a kill in TDM / Hold for streaks, longest kill, and assists.
  _meOnKill(k) {
    if (!this.isHost || !this.tdm || !k) return;
    const M = this._meEnsure(this.mode);
    const vTeam = this._tdmTeamOf(k.v), sTeam = this._tdmTeamOf(k.s);
    const hostile = k.s > 0 && k.s !== k.v && vTeam >= 0 && sTeam >= 0 && vTeam !== sTeam;
    const sc = this.roster?.get(k.s), vc = this.roster?.get(k.v);
    const distM = hostile && !MATCHEND.noRangeWeapons.includes(k.w) ? distBetween(sc?.ent?.body, vc?.ent?.body) : 0;
    M.tracker = noteTrackKill(M.tracker, {
      victim: k.v, shooter: k.s, life: k.l, time: this.time || 0, distM, hostile, streak: !MATCHEND.noStreakWeapons.includes(k.w),
      teamOf: (id) => this._tdmTeamOf(id),
    });
  }

  // Accumulate time alive during live play (host for team/Hold; both/host for duel).
  _meTickAlive(dt) {
    if (!(dt > 0) || this.state !== 'live' || !this.roster) return;
    if (this.mode !== 'duel') {
      if (!this.isHost || !this.tdm || this.tdm.over || this.tdm.counting || this.tdm.practice) return;
    }
    const M = this._meEnsure(this.mode);
    const away = this.net?.recovery?.away;
    const aliveIds = [];
    for (const c of this.roster.list) {
      const e = c && c.ent;
      if (!e || !e.alive) continue;
      if (e.remote && !c.seen && this.mode !== 'duel') continue;
      if (e.remote && away?.has(c.owner)) continue;
      aliveIds.push(c.id);
    }
    M.tracker = noteTrackAlive(M.tracker, aliveIds, dt);
  }

  // Duel round ended: record kill/streak/distance, send guest 'ps' online, and host 'me' on final round.
  _meOnDuelRoundEnd(winner, info = {}) {
    const M = this._meEnsure('duel');
    const meId = this.myId || 1;
    const foeId = (this.bot && this.bot.id) || (meId + 1);
    if (winner === 'player' || winner === 'bot') {
      const killer = winner === 'player' ? meId : foeId;
      const victim = winner === 'player' ? foeId : meId;
      // a fall, the clock or the loser's own blast ends the round without a kill
      const isKill = !info.timeout && info.weapon !== 'fall' && !info.self && info.by !== victim;
      const distM = isKill && !MATCHEND.noRangeWeapons.includes(info.weapon) ? distBetween(this.player?.body, this.bot?.body) : 0;
      M.tracker = noteTrackKill(M.tracker, {
        victim, shooter: isKill ? killer : 0, life: this.round || 1, time: this.time || 0, distM, hostile: isKill,
      });
    }
    if (this.mp) {
      if (this.mp.role === 'guest') {
        const msg = psMsg(this._meDuelLocalShots(), M.duelDmgTo, [meId, foeId]);
        this.net.send(msg);
        this.net.flush?.();
      } else if (this.mp.role === 'host') {
        const wins = this.winsNeeded || 5;
        if (this.score[0] >= wins || this.score[1] >= wins) this._meSendDuelEnd();
      }
    }
  }

  _meDuelHostRows() {
    const M = this._meEnsure('duel');
    const meId = this.myId || 1;
    const foeId = (this.bot && this.bot.id) || (meId + 1);
    const guestRep = M.duelReports[foeId] || null;
    const shots = {
      [meId]: this._meDuelLocalShots(),
      [foeId]: guestRep ? { sh: guestRep.sh, hi: guestRep.hi, hd: guestRep.hd } : shotTotals(M.duelBotShots, foeId),
    };
    const dmgMe = this.mp
      ? (guestRep?.dm?.[meId] ?? (M.duelAcc.dmg + (this.arsenal?.dealt || 0)))
      : (M.duelDmgTo[meId] ?? (M.duelAcc.dmg + (this.arsenal?.dealt || 0)));
    const dmgFoe = M.duelDmgTo[foeId] ?? this.taken ?? 0;
    return packDuelEndRows({
      ids: [meId, foeId],
      tracker: M.tracker,
      shots,
      dmgByShooter: { [meId]: dmgMe, [foeId]: dmgFoe },
    });
  }

  _meSendDuelEnd() {
    if (!this.mp || this.mp.role !== 'host' || this.mode !== 'duel') return;
    const rows = this._meDuelHostRows();
    this.net.send({ t: 'me', ts: Math.round(this.net.serverNow?.() || Date.now()), rows });
    this.net.flush?.();
  }

  _meOnDuelPs(d, f) {
    if (this.mode !== 'duel' || !this.isHost) return;
    const M = this._meEnsure('duel');
    if (M.duelEndAt && performance.now() - M.duelEndAt > MATCHEND.duelGraceMs) return;
    M.duelReports = { ...M.duelReports, [f]: { sh: d.sh, hi: d.hi, hd: d.hd, dm: d.dm } };
    if (this.state === 'matchEnd' && !M.duelResend) {
      M.duelResend = setTimeout(() => {
        M.duelResend = null;
        if (this.state === 'matchEnd' && this.mode === 'duel') {
          this._meSendDuelEnd();
          this._meShowDuelEnd(this.score[0] > this.score[1]);
        }
      }, MATCHEND.duelResendMs);
    }
  }

  _meNow() { return performance.now(); }

  // a guest: the host's final duel table ('me', cleaned, host-only). Only rows of this duel's two players, and
  // no faster than the host's honest resend gap (NET_LIMITS.meGapMs).
  _meOnDuelEndMsg(d) {
    if (this.mode !== 'duel' || this.isHost || !d || !Array.isArray(d.rows)) return;
    const ids = new Set([this.myId, this.bot?.id]);
    if (!d.rows.every((r) => ids.has(r[0]))) return;
    const M = this._meEnsure('duel');
    if (!gapOk(M.meGap, 'me', this._meNow(), NET_LIMITS.meGapMs)) return;
    M.hostDuel = d.rows;
    if (this.state === 'matchEnd') this._meShowDuelEnd(this.score[0] > this.score[1]);
  }

  // Host packs extended rows (mx) for TDM / Hold 'end' and late 'sc'.
  _meExtraRows() {
    const T = this.tdm;
    if (!T || !this.isHost) return undefined;
    // the same combatants as the host's stat rows (st), which keep the ones still playing when more than
    // TEAM.scRowsMax ever took part (mode_tdm_stats.js fitRows)
    const st = this._statRows?.();
    const ids = Array.isArray(st) && st.length ? st.map((r) => r[0])
      : [...new Set([...T.names.keys(), ...Object.keys(T.score.tab).map(Number)])];
    const M = this._meEnsure(this.mode);
    const board = this.mode === 'hold' ? this.dom?.board : this.mode === 'ctf' ? ctfBoard(this.ctf?.tally) : null;
    return packExtraRows({ ids, tracker: M.tracker, holdBoard: board }); // CTF: [cap, def, holdS] = captures, returns, carrier kills
  }

  _meTakeExtra(mx) {
    const M = this._meEnsure(this.mode);
    M.hostExtra = mx;
    if (this.tdm && this.tdm.over && this.state === 'matchEnd') this._tdmEndScreen();
  }

  _meRowExtras() {
    const M = this._meEnsure(this.mode);
    if (!this.isHost) return extraById(M.hostExtra);
    return extraById(this._meExtraRows());
  }

  // Evaluate personal bests idempotently for this match (safe across late host resends).
  _meEvalPb(localRow, mode, won, lang) {
    const M = this._meEnsure(mode);
    if (M.pbKey !== M.key) {
      M.pbPrev = loadPersonalBests();
      M.pbKey = M.key;
    }
    const res = evaluatePersonalBest(M.pbPrev, localRow || {}, { mode, won, lang });
    savePersonalBests(res.nextPb);
    return res.highlight;
  }

  // Build the unified view model for TDM / Hold (called from hud_end_team.js).
  _meTeamModel(o) {
    const lang = detectMatchendLang();
    const mode = ['hold', 'ctf', 'coop'].includes(this.mode) ? this.mode : 'tdm';
    const M = this._meEnsure(mode);
    const stFull = fullStatsById(this._statRows?.());
    const ex = this._meRowExtras();
    const rawRows = Array.isArray(o?.rows) ? o.rows : [];
    const rows = rawRows.map((r) => mergeTeamRow(r, stFull, ex)).filter(Boolean).map((r) => (mode === 'ctf' ? ctfRow(r) : r));

    const sc = Array.isArray(o?.score) ? o.score : [0, 0];
    const headline = teamHeadline(o?.win, o?.myTeam, lang);
    const localRow = rows.find((r) => r.me) || rows.find((r) => r.id === this.myId) || null;
    const won = o?.win === o?.myTeam;
    const pb = this._meEvalPb(localRow, mode, won, lang);
    const { awards, byPlayer } = pickAwards(rows, { mode, localId: this.myId, lang });
    const snap = this.hud?.medals?.snapshot?.();
    const medals = medalChips(snap?.medals);
    const mvpId = o?.mvp || pickMvp(rows, 'kills').id;

    const run = mode === 'coop' && this.coop ? coopSummary(this.coop) : {}; // Co-op Survival: how far, how many points
    // a Survive together run is won only when the mission was (every run ends with win: 0, the players' side)
    const career = this.hud?.career?.finish(localRow, { mode, won: mode === 'coop' ? !!this.coop?.st.won : won, map: this.mapKey, humans: this.roster.list.filter((c) => c.kind !== 'bot').length }) || null;
    return {
      mode, lang, teamed: true,
      headline,
      modeLabel: mt(MODE_LABEL[mode], null, lang),
      sub: '',
      leftLabel: mt('teamBlue', null, lang),
      rightLabel: mt('teamRed', null, lang),
      scoreLeft: sc[0] ?? 0,
      scoreRight: sc[1] ?? 0,
      pb, awards, byPlayer, rows, mvpId, medals, career, ...run,
      focus: (btn) => focusPrimary(btn, M),
    };
  }

  // Render the unified match-end view on #end (Duel mode: vs bot or 1v1 online).
  _meShowDuelEnd(win) {
    if (typeof document === 'undefined') return;
    const screen = document.getElementById('end');
    const card = screen && screen.querySelector('.card');
    const btns = card && card.querySelector('.btns');
    if (!screen || !card) return;
    if (!this._meDuelView) this._meDuelView = mountMatchendView(screen, card, btns);
    const M = this._meEnsure('duel');
    M.duelEndAt = M.duelEndAt || performance.now();
    if (this.mp && this.mp.role === 'host') this._meSendDuelEnd();

    const lang = detectMatchendLang();
    const meId = this.myId || 1;
    const foeId = (this.bot && this.bot.id) || (meId + 1);
    const foeEl = document.getElementById('foeName');
    const rawFoe = foeEl && foeEl.textContent ? foeEl.textContent : 'SOLDIER';
    const foeName = (!this.mp && rawFoe.toUpperCase() === 'SOLDIER') ? mt('soldierBot', null, lang) : rawFoe;
    const rawMe = this.roster?.local?.name || 'YOU';
    const myName = rawMe.toUpperCase() === 'YOU' ? mt('you', null, lang) : rawMe;
    const hostSynced = !!(this.mp && !this.isHost && M.hostDuel);
    const by = duelEndById(hostSynced ? M.hostDuel : this._meDuelHostRows());
    const snap = this.hud?.medals?.snapshot?.();
    const myData = by[meId] || {};
    const foeData = by[foeId] || {};

    const score = this.score || [0, 0];
    const myRow = buildDuelRow({ id: meId, name: myName, team: 0, bot: false, me: true, data: myData, snap, score, taken: this.taken, hostSynced });
    const foeRow = buildDuelRow({ id: foeId, name: foeName, team: 1, bot: !this.mp, me: false, data: foeData, snap, score, taken: this.taken, hostSynced });

    const rows = [myRow, foeRow].filter(Boolean);
    const draw = (this.score?.[0] ?? 0) === (this.score?.[1] ?? 0);
    const headline = draw
      ? { title: mt('draw', null, lang), cls: 'draw' }
      : win ? { title: mt('victory', null, lang), cls: 'win' } : { title: mt('defeat', null, lang), cls: 'lose' };
    const sub = draw ? mt('duelSubDraw', null, lang) : win ? mt('duelSubWin', null, lang) : mt('duelSubLose', null, lang);
    const pb = this._meEvalPb(myRow, 'duel', !!win && !draw, lang);
    const { awards, byPlayer } = pickAwards(rows, { mode: 'duel', localId: meId, lang });
    const medals = medalChips(snap?.medals);
    const mvpId = pickMvp(rows, 'rounds').id;
    const career = this.hud?.career?.finish(myRow, { mode: 'duel', won: !!win && !draw, map: this.mapKey, humans: this.mp ? 2 : 1 }) || null;

    // Keep legacy #endTitle and button labels localized
    const titleEl = document.getElementById('endTitle');
    if (titleEl) { titleEl.textContent = headline.title; titleEl.className = headline.cls; }
    const againBtn = document.getElementById('againBtn');
    const menuBtn = document.getElementById('menuBtn');
    if (againBtn) againBtn.textContent = mt('playAgain', null, lang);
    if (menuBtn) menuBtn.textContent = mt('mainMenu', null, lang);

    this._meDuelView.set({
      mode: 'duel', lang, teamed: false,
      headline,
      modeLabel: mt('modeDuel', null, lang),
      sub,
      leftLabel: myName,
      rightLabel: foeName,
      scoreLeft: this.score?.[0] ?? 0,
      scoreRight: this.score?.[1] ?? 0,
      pb, awards, byPlayer, rows, mvpId, medals, career,
    });
    focusPrimary(againBtn, M);
  }
}
