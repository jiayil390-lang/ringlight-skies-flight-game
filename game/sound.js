"use strict";
/* Ringlight Skies — synthesized WebAudio effects, no audio files. */
window.SkySound = (() => {
  let ctx = null;
  let muted = false;

  function ensure() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
    }
    if (ctx.state === "suspended") ctx.resume();
    return ctx;
  }

  function tone(freq, dur, type, gain, when, slideTo) {
    if (muted) return;
    const ac = ensure();
    if (!ac) return;
    const t0 = ac.currentTime + (when || 0);
    const osc = ac.createOscillator();
    const g = ac.createGain();
    osc.type = type || "sine";
    osc.frequency.setValueAtTime(freq, t0);
    if (slideTo) osc.frequency.exponentialRampToValueAtTime(slideTo, t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(gain || 0.16, t0 + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    osc.connect(g).connect(ac.destination);
    osc.start(t0);
    osc.stop(t0 + dur + 0.05);
  }

  const SCALE = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.51];

  return {
    unlock() { ensure(); },
    toggleMute() { muted = !muted; return muted; },
    get muted() { return muted; },
    ring(combo) {
      const base = SCALE[Math.min(combo, SCALE.length - 1)];
      tone(base, 0.32, "sine", 0.2);
      tone(base * 1.5, 0.4, "sine", 0.14, 0.06);
      tone(base * 2, 0.5, "triangle", 0.1, 0.12);
    },
    perfect() { tone(1567.98, 0.45, "sine", 0.16, 0.05); tone(2093, 0.55, "sine", 0.1, 0.12); },
    star() { tone(1318.51, 0.22, "triangle", 0.15); tone(1760, 0.3, "triangle", 0.12, 0.07); },
    miss() { tone(220, 0.28, "sawtooth", 0.05, 0, 160); },
    hit() {
      tone(140, 0.4, "sawtooth", 0.18, 0, 55);
      tone(90, 0.5, "square", 0.1, 0.02, 45);
    },
    boost() { tone(330, 0.35, "sine", 0.07, 0, 660); },
    win() { [523.25, 659.25, 783.99, 1046.5, 1318.51].forEach((f, i) => tone(f, 0.55, "triangle", 0.17, i * 0.13)); },
    lose() { [392, 329.63, 261.63, 196].forEach((f, i) => tone(f, 0.5, "triangle", 0.15, i * 0.16)); },
  };
})();
