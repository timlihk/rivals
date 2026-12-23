// Capture the Flag calls: a short tone per kind of event, the line on the HUD and in the feed,
// and the announcer's voice in the page's language (English or Chinese; the system voice for that language,
// as the Settings' announcer switch allows). Automated test browsers stay silent, as audio.say does.
import { t, getLang, callKey } from './ctf_text.js';

const TONES = {
  alarm: [{ f0: 880, dur: 0.12, gain: 0.16, type: 'square' }, { f0: 660, dur: 0.12, gain: 0.16, type: 'square', delay: 0.14 },
    { f0: 880, dur: 0.12, gain: 0.16, type: 'square', delay: 0.28 }, { f0: 660, dur: 0.18, gain: 0.16, type: 'square', delay: 0.42 }],
  take: [{ f0: 523, dur: 0.12, gain: 0.15, type: 'triangle' }, { f0: 659, dur: 0.12, gain: 0.15, type: 'triangle', delay: 0.1 },
    { f0: 784, dur: 0.22, gain: 0.15, type: 'triangle', delay: 0.2 }],
  drop: [{ f0: 240, f1: 110, dur: 0.28, gain: 0.2, type: 'sawtooth' }],
  ret: [{ f0: 660, f1: 990, dur: 0.18, gain: 0.14, type: 'triangle' }, { f0: 990, dur: 0.16, gain: 0.1, type: 'triangle', delay: 0.18 }],
  win: [523, 659, 784, 1047].map((f, i) => ({ f0: f, dur: 0.3, gain: 0.17, type: 'triangle', delay: i * 0.11 })),
  lose: [523, 440, 349, 262].map((f, i) => ({ f0: f, dur: 0.3, gain: 0.15, type: 'triangle', delay: i * 0.12 })),
  beep: [{ f0: 990, dur: 0.3, gain: 0.18, type: 'square' }],
};

// the tone and the HUD tone ('good' / 'bad') of an event as team myTeam hears it
export function toneOf(flagTeam, ev, myTeam) {
  const ours = flagTeam === myTeam;
  if (ev === 'take' || ev === 'pick') return ours ? ['alarm', 'bad'] : ['take', 'good'];
  if (ev === 'drop') return ['drop', ours ? 'good' : 'bad'];
  if (ev === 'return' || ev === 'auto') return ['ret', ours ? 'good' : 'bad'];
  if (ev === 'capture') return ours ? ['lose', 'bad'] : ['win', 'good'];
  return ['beep', ''];
}

function play(audio, name) {
  const list = TONES[name];
  if (!audio || !list || typeof audio.tone !== 'function') return;
  const run = () => { for (const n of list) audio.tone(n); };
  if (typeof audio._toUi === 'function') audio._toUi(run); else run();
}

function speak(audio, text) {
  if (!audio || !audio.voice || !text || typeof window === 'undefined' || !window.speechSynthesis || audio.vol <= 0.01) return;
  if (typeof navigator !== 'undefined' && navigator.webdriver) return;
  try {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = getLang() === 'zh' ? 'zh-CN' : 'en-GB'; u.rate = 1.05; u.volume = Math.min(1, audio.vol * 1.1);
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(u);
  } catch (e) { /* speech is optional */ }
}

// one flag event: game, the HUD (CtfHud), flagTeam, ev name, mine (this player did it)
export function announce(game, hud, flagTeam, ev, mine) {
  const me = game.roster && game.roster.local, myTeam = me ? me.team : 0;
  const key = callKey(flagTeam, ev, myTeam, mine);
  if (!key) return '';
  const text = t(key), [tone, mood] = toneOf(flagTeam, ev, myTeam);
  if (hud) hud.setCall(text, mood);
  if (game.hudTeam) game.hudTeam.feed({ text });
  play(game.audio, tone);
  speak(game.audio, text);
  return key;
}

export function announceOvertime(game, hud) {
  const text = t('ctfOvertime');
  if (hud) hud.setCall(text, '');
  if (game.hudTeam) game.hudTeam.feed({ text });
  play(game.audio, 'beep');
  speak(game.audio, text);
}
