// Duel mode: rounds (spawns, mirrored for the guest online), round end, match end and the round timer.
// Mixed into Game (main.js), so game.nextRound() / endRound() / matchEnd() keep working.
import { roundHold } from './round_hold.js';
import { KILLCAM } from './config_killcam.js';
import { DIFFICULTY, PLAYER, RULES, WEAPONS } from './config.js';
import { rulesOf } from './rules.js';
import { roundFacts } from './duel_facts.js';
import { spawnCentre, spawnYaw } from './spawn_facing.js';
import { t, hasText } from './menu_text.js';
import { underdogOf, underdogLine } from './duel_underdog.js';
import { duelPickShow, duelPickEnd } from './duel_pick.js';
import { pickDuelSpawns, duelSpawnLists } from './duel_spawn_pick.js';
import { duelAdaptShow } from './duel_adapt.js';
import { cleanDuelExtra } from './killcam_plan.js';

// a weapon's name in the page's language (src/text_data.js keys; that module is not imported here, since it
// reads the map data, whose spawn modules import this one)
const weaponName = (w) => (hasText('w.' + w.id + '.name') ? t('w.' + w.id + '.name') : w.name);

const INTRO_S = 2.4, NEXT_INTRO_S = 1.3, SHIELD_INTRO_S = 2.2; // s the "Round n" banner stays: the first round, the short count of the later ones, one that names a shield

const BLAST_IDS = ['grenade', 'gl', 'bazooka', 'sticky', 'homing', 'dronebomb'];

export class DuelPart {
  nextRound(forced) {
    const m = this.map;
    if (this.mp) {
      // the host picks the spawns and tells the guest
      if (this.mp.role === 'host') {
        this.round++;
        const flip = this.round % 2 === 0;
        const [LA, LB] = duelSpawnLists(m);
        const [ia, ib] = pickDuelSpawns(this.physics, flip ? LB : LA, flip ? LA : LB); // out of each other's sight
        this.net.send({ t: 'round', n: this.round, flip, ia, ib });
        this._beginRound(flip, ia, ib);
      } else if (forced) {
        // the host's round (or snapshot) is the whole state a round starts from: a recovery wait ends with it (a
        // guest that went away before the first spawn got no snapshot, only this round, and stayed frozen)
        this._waitRound = false; this.awaitDuel = false; this.round = forced.n;
        this._beginRound(!forced.flip, forced.ib, forced.ia); // mirrored: the guest takes the other end
      }
      else {
        this._waitRound = true;
        this.state = 'countdown'; this.countT = 999; this.lastCount = 99;
        this.player.frozen = true;
        this.hud.hideBanner();
        this.hud.banner(t('duel.waiting'), t('duel.forHost'), '', 2);
        if (this._pendingRound) { const d = this._pendingRound; this._pendingRound = null; this.nextRound(d); }
      }
      return;
    }
    this.round++;
    this._waitRound = false;
    const flip = this.round % 2 === 0;
    const [LA, LB] = duelSpawnLists(m);
    const [ia, ib] = pickDuelSpawns(this.physics, flip ? LB : LA, flip ? LA : LB);
    this._beginRound(flip, ia, ib);
  }

  _beginRound(flip, ia, ib) {
    const m = this.map;
    if (this.mp && this.net.host) this.duelSpawn = [flip, ia, ib];
    const ps = (flip ? m.spawnsB : m.spawnsA)[ia];
    const bs = (flip ? m.spawnsA : m.spawnsB)[ib];
    // Each duelist opens the round looking at the other end, unless that end is a wall behind cover
    // (src/spawn_facing.js: the map's fixed end yaw stays the default, a cramped one is turned).
    const py = spawnYaw(this.physics, m, ps, spawnCentre(flip ? m.spawnsA : m.spawnsB), flip ? m.yawB : m.yawA);
    const by = spawnYaw(this.physics, m, bs, spawnCentre(flip ? m.spawnsB : m.spawnsA), flip ? m.yawA : m.yawB);
    this.player.reset(ps[0], ps[1], ps[2], py);
    this.player.frozen = true;
    this.bot.reset(bs[0], bs[1], bs[2], by, DIFFICULTY[this.settings.difficulty]);
    this.netSync.reset();
    if (this.round <= 1 && this.score[0] === 0 && this.score[1] === 0) this._meReset?.('duel');
    else this._meBankArsenal?.();
    this.arsenal.reset();
    this.input.resetToggles();
    this.lastHurtInfo = null;
    this.clearPendingHits?.();
    this.fx.reset();
    this.ballistics.reset();
    this.destruct.reset(this.round); // the map whole again (src/destruct.js); r of the 'dx' messages
    this.trails.reset();
    this._clearGrenades();
    this._clearProjectiles();
    this.roundTime = m.roundTime || RULES.roundTime;
    this.seek.reset();
    this.state = 'countdown';
    this.countT = (this.round > 1 ? RULES.nextCountdown : RULES.countdown) + 0.7;
    this.countdownEndsAt = performance.now() + this.countT * 1000;
    this.lastCount = 99;
    this.timeScale = 1;
    this.hud.hideBanner();
    const wins = this.winsNeeded || RULES.winsNeeded; // the match length (main.js _enterDuelScene)
    const mp = this.score[0] === wins - 1 || this.score[1] === wins - 1;
    const shield = underdogLine(underdogOf(this), t); // whoever is two rounds or more behind takes less damage, and both are told
    const intro = { title: t('duel.round', { n: this.round }), sub: (mp ? t('duel.matchPoint') : t('duel.firstTo', { n: wins })) + (shield ? ' · ' + shield : ''), say: mp ? t('say.matchPoint') : t('say.round', { n: this.round }), dur: shield ? SHIELD_INTRO_S : this.round > 1 ? NEXT_INTRO_S : INTRO_S };
    // the first round of a start is begun behind the loading overlay: its intro waits until the overlay has gone
    // (main.js startMatch / _duelWaiting call _releaseRoundIntro); between rounds it plays at once
    this._roundIntro = null;
    if (this.deploying) this._roundIntro = intro;
    else this._playRoundIntro(intro);
  }

  _playRoundIntro(intro) {
    this.hud.banner(intro.title, intro.sub, '', intro.dur);
    this.audio.say(intro.say);
  }

  // after the overlay has gone: the held intro of the round now counting down (dropped if the start went elsewhere)
  _releaseRoundIntro() {
    const intro = this._roundIntro;
    if (!intro || this.deploying) return;
    this._roundIntro = null;
    if (this.state === 'countdown') this._playRoundIntro(intro);
  }

  // extra: s this round end grows by for the loser's kill replay: the replay's own
  // number offline and on the host, the host's number on the guest; 0 unless inside KILLCAM.duelExtraMax
  endRound(winner, info, extra) {
    if (this.state !== 'live') return;
    const grow = cleanDuelExtra(extra);
    if (this.input?.aimToggle && !this.input.touch && this.input.clearAdsToggle) this.input.clearAdsToggle();
    this.state = 'roundEnd';
    this.roundEndT = RULES.roundEnd + grow;
    this.timeScale = 0.3;
    const win = winner === 'player';
    if (winner === 'player') this.score[0]++;
    else if (winner === 'bot') this.score[1]++;
    this.hud.setScore(this.score[0], this.score[1]);
    let sub = '';
    if (winner === 'draw') sub = t('duel.subEven');
    else if (info.weapon === 'fall') sub = t(win ? 'duel.subFoeFell' : 'duel.subLanding');
    else if (info.timeout) sub = t('duel.subHealth');
    else if (win) {
      const wd = WEAPONS[info.weapon];
      const w = info.weapon === 'grenade' ? t('duel.wFrag') : info.weapon === 'dronebomb' ? t('feed.droneBomb') : info.weapon === 'knife' ? t(info.lethal ? 'duel.wBackstab' : 'duel.wKnife') : wd ? weaponName(wd) : t('duel.wLethal');
      sub = t(info.head ? 'duel.subWithHead' : 'duel.subWith', { w });
    } else sub = t(BLAST_IDS.includes(info.weapon) ? 'duel.subBlast' : info.weapon === 'flamer' ? 'duel.subFlamer' : info.weapon === 'tesla' ? 'duel.subTesla' : this.mp ? 'duel.subByPlayer' : 'duel.subBySoldier');
    const facts = winner !== 'draw' && rulesOf(this).hud.foeHealth ? this._roundFacts(win) : ''; // a second line: how close it was
    this.hud.banner(t(winner === 'draw' ? 'duel.draw' : win ? 'duel.roundWon' : 'duel.roundLost'), facts ? sub + '\n' + facts : sub, winner === 'draw' ? 'result' : win ? 'result win' : 'result lose', RULES.roundEnd); // 'result': beside the fight, not over it (index.html)
    this.roundNote = facts ? t(win ? 'duel.roundWon' : 'duel.roundLost') + ' · ' + facts : ''; // the between-rounds card shows it (src/duel_pick.js)
    const line = facts && typeof document !== 'undefined' && document.getElementById?.('banner')?.querySelector('p');
    if (line) line.style.whiteSpace = 'pre-line'; // the facts on their own line
    if (winner !== 'draw') { this.audio.roundEnd(win); this.audio.say(t(win ? 'say.roundWon' : 'say.roundLost')); }
    this._meOnDuelRoundEnd?.(winner, info);
    const wins = this.winsNeeded || RULES.winsNeeded;
    if (this.score[0] < wins && this.score[1] < wins) duelPickShow(this, this.player?.alive === false); // src/duel_pick.js
    if (KILLCAM.duel !== true) return;
    if (grow > 0 && winner === 'bot') this.killcam?.duelBegin?.(); // the loser's replay, inside the longer round end
    else this.killcam?.duelDrop?.();
  }

  // the local player was killed: s the round end would grow by for the replay (0: none to show, or the flag off)
  _replayExtra(info) { return KILLCAM.duel === true ? cleanDuelExtra(this.killcam?.duelDeath?.(info)) : 0; }

  // this round in numbers (src/duel_facts.js): the arsenal's counters are per round (reset in _beginRound)
  _roundFacts(win) {
    const a = this.arsenal;
    if (!a || !this.bot || !this.player) return '';
    const lost = PLAYER.hp - Math.max(0, this.bot.hp);
    const f = roundFacts({ win, dealt: Math.min(a.dealt, lost), hits: a.hits, shots: a.shots, myHp: this.player.hp, foeHp: this.bot.hp });
    return f ? t(f.key, f.vars) : '';
  }

  matchEnd() {
    duelPickEnd(this, false);
    this.state = 'matchEnd';
    this.paused = false;
    this.audio.silenceLoops();
    this.timeScale = 1;
    const win = this.score[0] > this.score[1];
    this.hud.show('hud', false);
    this.hud.show('pause', false);
    const home = typeof document !== 'undefined' && document.getElementById?.('settingsHome');
    if (home && this.hud.settingsEl) home.appendChild(this.hud.settingsEl);
    this.hud.setScope(false);
    this.hud.showEnd(win, this.score[0], this.score[1], { shots: this.arsenal.shots, hits: this.arsenal.hits, heads: this.arsenal.heads, dealt: this.arsenal.dealt, taken: this.taken });
    this._meShowDuelEnd?.(win);
    duelAdaptShow(this); // one-sided against the bot: offer the next level down or up (src/duel_adapt.js)
    this.audio.matchEnd(win);
    this.audio.say(t(win ? 'say.victory' : 'say.defeat'));
    this.arsenal.root.visible = false;
    this.input.clearAdsToggle?.();
    this.input.resetMagicMouseMatch?.();
    this.input.setTouchVisible(false);
    this.input.unlock();
  }

  // the local player killed the opponent (hits.js): the round is won
  onFoeKilled(c, info) { this.hud.medals?.noteKill(c, info); if (this.mode === 'duel') this.endRound('player', info); }

  // the local player died (Player.damage): offline the round is lost; online the host decides
  // ('dead' v: me, s: the last shooter, l: the life that ended)
  onPlayerDeath() {
    this.hud.medals?.noteDeath(this.lastHurtInfo);
    if (this.input?.aimToggle && !this.input.touch && this.input.clearAdsToggle) this.input.clearAdsToggle();
    if (this.mode !== 'duel') return; // team play: mode_tdm*.js / mode_hold.js
    const info = this.lastHurtInfo || { weapon: 'gun' }, x = this._replayExtra(info);
    if (this.mp) {
      // online the host's number is the round end of both pages: the guest only asks (kc)
      if (this.mp.role === 'host') { this.endRound('bot', info, x); this.net.send({ t: 'end', w: 'guest', info, n: this.round, ...(x > 0 ? { x } : {}) }); }
      else this.net.send({ t: 'dead', info, r: this.round, v: this.myId, s: this.bot.id, l: this.player.life, ...(x > 0 ? { kc: 1 } : {}) });
      return;
    }
    this.endRound('bot', info, x);
  }

  // round timer: a time-out goes to the healthier side (decided by the host online)
  _roundClock(sdt) {
    if (this.mode === 'tdm') return; // team play: mode_tdm.js
    const p = this.player;
    if (!roundHold(this, sdt)) this.roundTime -= sdt; // a drone in the air: the clock waits (src/round_hold.js)
    this._meTickAlive?.(sdt);
    if (this.state === 'live' && this.roundTime <= 0 && !(this.mp && this.mp.role !== 'host')) {
      // online the guest's health arrives as the shown whole number (net_states.js displayHp): compare the host's
      // the same way, or equal health (60.5 each) gave the guest the round
      const mine = this.mp ? Math.max(0, Math.ceil(p.hp)) : p.hp;
      const w = mine > this.bot.hp ? 'player' : this.bot.hp > mine ? 'bot' : 'draw';
      this.endRound(w, { timeout: true });
      if (this.mp) this.net.send({ t: 'end', w: w === 'player' ? 'host' : w === 'bot' ? 'guest' : 'draw', timeout: true, n: this.round });
    }
  }

  // after the round-end banner: next round, or the end of the match
  _roundEndClock(dt) {
    if (this.mode === 'tdm') return; // team play: mode_tdm.js
    this.roundEndT -= dt;
    if (this.roundEndT <= 0) {
      const wins = this.winsNeeded || RULES.winsNeeded;
      if (this.score[0] >= wins || this.score[1] >= wins) this.matchEnd();
      else this.nextRound();
    }
  }
}
