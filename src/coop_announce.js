// Co-op Survival calls: what changed between two states (pure: events), and how each one sounds,
// reads and is spoken. The host and every guest compare the states they hold, so all pages announce the same things.
//   events(prev, st)  -> [{ ev: 'wave' | 'clear' | 'backup' | 'charged' | 'won' | 'again' | 'down' | 'up', n?, kind?, beacon?, id?, by? }]
//   sound(audio, name), speak(audio, text)
import { getLang } from './menu_text.js';
import { PHASE, manOf } from './coop_rules.js';

export function events(prev, st) {
  const out = [];
  if (!prev || !st) return out;
  if (st.phase === PHASE.fight && (prev.phase !== PHASE.fight || prev.wave !== st.wave)) out.push({ ev: 'wave', n: st.wave, kind: st.kind, ...(st.beacon ? { beacon: true } : {}) });
  if (st.phase === PHASE.rest && prev.phase === PHASE.fight) out.push({ ev: 'clear', n: st.wave });
  // more enemies than a moment ago in the same fight: the leader called friends in (src/mode_coop.js _coopBackup)
  if (st.phase === PHASE.fight && prev.phase === PHASE.fight && prev.wave === st.wave && st.left > prev.left) out.push({ ev: 'backup', n: st.left - prev.left });
  // a beacon became full (the wave may already be over in the same snapshot, so the count is what tells)
  if ((st.beacons || 0) > (prev.beacons || 0)) out.push({ ev: 'charged', n: st.wave, at: prev.beacon || st.beacon || null });
  if (st.won && !prev.won) out.push({ ev: 'won', n: st.wave });
  if ((st.chance || 0) > (prev.chance || 0)) out.push({ ev: 'again' }); // everybody down: the second chance has begun
  for (const key of Object.keys(st.men)) {
    const id = Number(key), a = manOf(prev, id), b = st.men[key];
    if (b.down && !a.down) out.push({ ev: 'down', id });
    if (b.rv > a.rv && prev.men[key]) out.push({ ev: 'up', id, by: st.phase === PHASE.fight ? a.by : 0 });
  }
  return out;
}

const up = (fs, type = 'triangle', gain = 0.16, gap = 0.1) => fs.map((f0, i) => ({ f0, dur: 0.24, gain, type, delay: i * gap }));
const TONES = {
  wave: [{ f0: 196, f1: 294, dur: 0.45, gain: 0.2, type: 'sawtooth' }, { f0: 294, f1: 392, dur: 0.45, gain: 0.16, type: 'sawtooth', delay: 0.4 }],
  leader: [{ f0: 147, f1: 110, dur: 0.6, gain: 0.24, type: 'sawtooth' }, { f0: 147, f1: 98, dur: 0.8, gain: 0.24, type: 'sawtooth', delay: 0.6 }],
  clear: up([523, 659, 784, 1047]),
  best: up([659, 784, 988, 1319], 'triangle', 0.16, 0.12),
  down: [{ f0: 440, f1: 220, dur: 0.35, gain: 0.18, type: 'square' }, { f0: 440, f1: 220, dur: 0.35, gain: 0.18, type: 'square', delay: 0.4 }],
  up: up([440, 660, 880]),
  tick: [{ f0: 880, dur: 0.08, gain: 0.12, type: 'square' }],
  backup: [{ f0: 330, f1: 220, dur: 0.3, gain: 0.2, type: 'sawtooth' }, { f0: 330, f1: 220, dur: 0.3, gain: 0.2, type: 'sawtooth', delay: 0.32 }, { f0: 330, f1: 196, dur: 0.45, gain: 0.2, type: 'sawtooth', delay: 0.64 }],
  boss: up([392, 523, 659, 784, 1047], 'triangle', 0.18, 0.11),
  pop: [{ f0: 180, f1: 60, dur: 0.22, gain: 0.1, type: 'sine' }, { f0: 2400, f1: 900, dur: 0.3, gain: 0.025, type: 'triangle', delay: 0.05 }],
  charged: [{ f0: 220, f1: 1320, dur: 0.7, gain: 0.2, type: 'sawtooth' }, ...up([784, 1047, 1319], 'triangle', 0.18, 0.1).map((n) => ({ ...n, delay: n.delay + 0.7 }))],
  won: [...up([523, 659, 784, 1047, 784, 1047, 1319], 'triangle', 0.2, 0.16), { f0: 262, dur: 1.4, gain: 0.14, type: 'sawtooth', delay: 1.12 }, { f0: 1568, dur: 1.2, gain: 0.14, type: 'triangle', delay: 1.12 }],
};

export function sound(audio, name) {
  const list = TONES[name];
  if (!audio || !list || typeof audio.tone !== 'function') return;
  const run = () => { for (const n of list) audio.tone(n); };
  if (typeof audio._toUi === 'function') audio._toUi(run); else run();
}

export function speak(audio, text) {
  if (!audio || !audio.voice || !text || typeof window === 'undefined' || !window.speechSynthesis || audio.vol <= 0.01) return;
  if (typeof navigator !== 'undefined' && navigator.webdriver) return; // automated browsers stay silent
  try {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = getLang() === 'zh' ? 'zh-CN' : 'en-GB'; u.rate = 1; u.volume = Math.min(1, audio.vol * 1.1);
    window.speechSynthesis.cancel();
    window.speechSynthesis.speak(u);
  } catch { /* speech is optional */ }
}
