// Spoken lines through the browser's speech synthesis.
// Only voices that run on this device are used (SpeechSynthesisVoice.localService): a network voice would send
// the line's text to an online service. No voice for the language -> available() is false and the callout
// falls back to the caption and the radio click. Novelty voices (VOICE_SKIP: Bubbles, Zarvox, ...) are skipped.
// Automated browsers stay silent (the system voice ignores Chrome's mute), except with ?vospeak, which speaks at volume 0 so a tool can time the calls.
//   warm()                         read the voice list (it may arrive late: 'voiceschanged')
//   available(lang)                a local voice for 'en' / 'zh' exists and speech is allowed
//   speak(text, lang, slot, vol, onEnd) -> true if it was handed to the engine; slot picks voice and profile
//   stop()                         cut whatever is being said
import { VOICE_PROFILES, VOICE_SKIP } from './config_voice.js';

export class Speech {
  constructor(win = typeof window === 'undefined' ? null : window, opts = {}) {
    this.synth = win && win.speechSynthesis ? win.speechSynthesis : null;
    this.Utter = win && win.SpeechSynthesisUtterance ? win.SpeechSynthesisUtterance : null;
    const nav = win && win.navigator;
    this.measure = !!opts.measure;
    this.allowed = !!this.synth && !!this.Utter && (!(nav && nav.webdriver) || this.measure);
    this.byLang = { en: [], zh: [] };
    this.calls = 0; this.maxMs = 0; this.sumMs = 0;
    this._onVoices = () => this._read();
  }

  warm() {
    if (!this.allowed) return;
    this._read();
    try { this.synth.addEventListener?.('voiceschanged', this._onVoices); } catch (e) { /* old engines */ }
  }

  _read() {
    let list = [];
    try { list = this.synth.getVoices() || []; } catch (e) { list = []; }
    const plain = (v) => !VOICE_SKIP.some((s) => String(v.name || '').startsWith(s));
    const local = list.filter((v) => v && v.localService !== false && typeof v.lang === 'string' && plain(v));
    const of = (p) => local.filter((v) => v.lang.toLowerCase().startsWith(p));
    const zh = of('zh');
    this.byLang = { en: of('en'), zh: [...zh.filter((v) => /cn|hans/i.test(v.lang)), ...zh.filter((v) => !/cn|hans/i.test(v.lang))] };
  }

  available(lang) { return this.allowed && (this.byLang[lang] || []).length > 0; }

  speak(text, lang, slot, vol, onEnd) {
    if (!this.available(lang) || !text) return false;
    const voices = this.byLang[lang], n = Math.abs(slot | 0);
    const prof = VOICE_PROFILES[n % VOICE_PROFILES.length];
    const t0 = performance.now();
    try {
      const u = new this.Utter(text);
      u.voice = voices[n % voices.length];
      u.lang = u.voice.lang;
      u.pitch = prof.pitch; u.rate = prof.rate;
      u.volume = this.measure ? 0 : Math.max(0, Math.min(1, vol));
      if (onEnd) { u.onend = onEnd; u.onerror = onEnd; }
      this.synth.cancel();
      this.synth.speak(u);
    } catch (e) { return false; }
    const ms = performance.now() - t0;
    this.calls++; this.sumMs += ms; if (ms > this.maxMs) this.maxMs = ms;
    return true;
  }

  stop() { if (this.synth && this.allowed) { try { this.synth.cancel(); } catch (e) { /* nothing to stop */ } } }
}
