// The callout director (pure; tests in test/voice_director.test.mjs): game events raise lines, the director says
// at most one at a time, the most important first, and keeps the squad quiet most of the time:
//   a cooldown per line kind and per speaker, a gap between lines, a budget of lines per window, a hold while a
//   line is being spoken, and an age after which a waiting line is stale and dropped. Urgent lines (a grenade,
//   the match result) skip the gap and the budget and may cut in on a less important line.
//   raise(ev, now)          ev { kind, speaker, distM? (m from the listener to what the line is about), ... }
//                           -> true if it waits to be said
//   next(now)               -> the line to say now (removed from the queue, recorded) or null; .cut: it interrupts
//   hold(now, secs, prio)   the floor is taken for secs (clamped to VOICE.minHold..maxHold)
//   release(now)            the line ended early (the speech engine's end event)
import { VOICE, VOICE_LINES } from './config_voice.js';

const CONTACT = new Set(['spot', 'hurt', 'lowHp', 'manDown', 'nadeWarn', 'air']);

export class VoiceDirector {
  constructor(lines = VOICE_LINES, cfg = VOICE) {
    this.L = lines; this.V = cfg;
    this.reset();
  }

  reset() {
    this.pending = [];
    this.lastKind = new Map();
    this.lastSpeaker = new Map();
    this.lastAt = -1e9;
    this.holdUntil = -1e9;
    this.curPrio = 0;
    this.said = [];
    this.contactT = -1e9;
  }

  inContact(now) { return now - this.contactT <= this.V.contactWindow; }

  raise(ev, now) {
    const L = ev && this.L[ev.kind];
    if (!L) return false;
    if (L.relM > 0 && Number.isFinite(ev.distM) && ev.distM > L.relM) return false;
    if (CONTACT.has(ev.kind)) this.contactT = now;
    if (L.contact && !this.inContact(now)) return false;
    const item = { ...ev, at: now, prio: L.prio };
    const rest = this.pending.filter((p) => !(p.kind === ev.kind && p.speaker === ev.speaker));
    rest.push(item);
    if (rest.length > this.V.pending) {
      const drop = rest.reduce((lo, p) => (p.prio < lo.prio || (p.prio === lo.prio && p.at < lo.at) ? p : lo));
      this.pending = rest.filter((p) => p !== drop);
      return drop !== item;
    }
    this.pending = rest;
    return true;
  }

  _fresh(now) {
    this.pending = this.pending.filter((p) => now - p.at <= this.L[p.kind].maxAge);
    this.said = this.said.filter((t) => now - t < this.V.window);
  }

  // may p be said now? busy: a line is still being spoken
  _allowed(p, now, busy) {
    const L = this.L[p.kind], V = this.V, urgent = p.prio >= V.urgent;
    if (now - (this.lastKind.get(p.kind) ?? -1e9) < L.cd) return false;
    if (now - (this.lastSpeaker.get(p.speaker) ?? -1e9) < V.speakerCd && p.prio < V.speakerSkip) return false;
    if (busy) return urgent && p.prio > this.curPrio;
    if (urgent) return true;
    return now - this.lastAt >= V.gap && this.said.length < V.budget;
  }

  next(now) {
    this._fresh(now);
    if (!this.pending.length) return null;
    const busy = now < this.holdUntil;
    const order = [...this.pending].sort((a, b) => b.prio - a.prio || a.at - b.at);
    const pick = order.find((p) => this._allowed(p, now, busy));
    if (!pick) return null;
    this.pending = this.pending.filter((p) => p !== pick);
    this.lastKind.set(pick.kind, now);
    this.lastSpeaker.set(pick.speaker, now);
    this.lastAt = now;
    this.said.push(now);
    return { ...pick, cut: busy };
  }

  hold(now, secs, prio = 0) {
    const s = Math.min(this.V.maxHold, Math.max(this.V.minHold, Number.isFinite(secs) ? secs : 0));
    this.holdUntil = now + s;
    this.curPrio = prio;
  }

  release(now) { if (this.holdUntil > now) this.holdUntil = now; this.curPrio = 0; }
}

// seconds a sentence takes to say, for the hold when the speech engine reports no end
export function speechSecs(text, cfg = VOICE) {
  return Math.min(cfg.maxHold, Math.max(cfg.minHold, String(text || '').length * cfg.estSecsPerChar));
}
