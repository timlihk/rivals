// Synthesised sounds of the round-2 weapons (used through audio_weapons.js): shots of the freeze ray,
// disc launcher, homing pod and charge throw, their world noises (disc ping, frost hit, charge stick and
// beep), lock-on tones for the shooter and the warning for the target, and the lightning crackle loop.

export function specialShot2(a, kind, att, pan, delay) {
  switch (kind) {
    case 'freeze':
      a.tone({ f0: 1400, f1: 500, dur: 0.18, gain: 0.18 * att, pan, type: 'triangle', delay });
      a.noise({ type: 'highpass', f0: 4000, dur: 0.2, gain: 0.12 * att, pan, delay });
      return true;
    case 'disc':
      a.tone({ f0: 260, f1: 700, dur: 0.14, gain: 0.22 * att, pan, type: 'sawtooth', delay });
      a.noise({ type: 'bandpass', f0: 1800, q: 1.2, dur: 0.1, gain: 0.2 * att, pan, delay });
      return true;
    case 'homing':
      a.tone({ f0: 110, f1: 55, dur: 0.3, gain: 0.6 * att, pan, delay });
      a.noise({ type: 'lowpass', f0: 1400, f1: 400, dur: 0.6, gain: 0.5 * att, pan, rev: 0.4, delay });
      return true;
    case 'sticky':
      a.noise({ type: 'bandpass', f0: 600, q: 1, dur: 0.12, gain: 0.12 * att, pan, delay });
      return true;
    case 'tesla': return true; // the crackle loop carries it
    default: return false;
  }
}

export function specialSfx2(a, name, att, pan) {
  switch (name) {
    case 'ping': a.tone({ f0: 1900, f1: 1500, dur: 0.12, gain: 0.25 * att, pan, type: 'triangle' }); a.noise({ type: 'highpass', f0: 3000, dur: 0.04, gain: 0.15 * att, pan }); break;
    case 'frost': a.noise({ type: 'highpass', f0: 3000, f1: 6000, dur: 0.25, gain: 0.25 * att, pan }); a.tone({ f0: 2400, f1: 3200, dur: 0.15, gain: 0.08 * att, pan, type: 'sine' }); break;
    case 'stick': a.noise({ type: 'lowpass', f0: 900, dur: 0.06, gain: 0.35 * att, pan }); a.click(1200, 0.25 * att); break;
    case 'beep': a.tone({ f0: 1650, f1: 1650, dur: 0.06, gain: 0.16 * att, pan, type: 'square' }); break;
    case 'detonate': a.click(2600, 0.3); a.tone({ f0: 900, f1: 900, dur: 0.05, gain: 0.1, type: 'square' }); break;
    case 'lockBeep': a.tone({ f0: 1250, f1: 1250, dur: 0.05, gain: 0.14, type: 'square' }); break;
    case 'lockTone': a.tone({ f0: 1650, f1: 1650, dur: 0.11, gain: 0.14, type: 'square' }); break;
    case 'warn': a.tone({ f0: 880, f1: 660, dur: 0.12, gain: 0.2, type: 'square' }); break;
    case 'zap': a.noise({ type: 'bandpass', f0: 2600, q: 0.8, dur: 0.07, gain: 0.3 * att, pan }); break;
    default: break;
  }
}

// lightning crackle: bright noise chopped by a fast square LFO, with a mains-like buzz under it.
// Returns its nodes and running sources so the owner (src/audio_weapons.js LoopVoice) can free them.
export function buildArcVoice(ctx, noiseBuf, filter) {
  const src = ctx.createBufferSource();
  src.buffer = noiseBuf; src.loop = true;
  filter.type = 'bandpass'; filter.frequency.value = 2400; filter.Q.value = 0.6;
  const chop = ctx.createGain(); chop.gain.value = 0.6;
  const lfo = ctx.createOscillator(); lfo.type = 'square'; lfo.frequency.value = 23;
  const lg = ctx.createGain(); lg.gain.value = 0.5;
  lfo.connect(lg); lg.connect(chop.gain); lfo.start();
  src.connect(chop); chop.connect(filter);
  const buzz = ctx.createOscillator(); buzz.type = 'sawtooth'; buzz.frequency.value = 100;
  const bg = ctx.createGain(); bg.gain.value = 0.12;
  buzz.connect(bg); bg.connect(filter); buzz.start();
  src.start();
  return { src, lfo, buzz, chop, lg, bg };
}
