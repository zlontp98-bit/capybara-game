// Звуки синтезируются на месте, файлов нет.
let ctx, out, noise;
export function wakeAudio() {
  if (!ctx) {
    const A = window.AudioContext || window.webkitAudioContext; if (!A) return;
    ctx = new A(); out = ctx.createDynamicsCompressor(); out.connect(ctx.destination);
    noise = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate); const d = noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ctx.state === 'suspended') ctx.resume();
}
function env(vol, len, pan) {
  const g = ctx.createGain(), t = ctx.currentTime; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + len);
  const p = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
  if (p) { p.pan.value = Math.max(-1, Math.min(1, pan)); g.connect(p); p.connect(out); } else g.connect(out);
  return g;
}
function hiss(vol, len, freq, pan = 0) { const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(); s.buffer = noise; f.type = 'lowpass'; f.frequency.value = freq; s.connect(f); f.connect(env(vol, len, pan)); s.start(0, Math.random() * 0.5, len); }
function tone(a, b, vol, len, type = 'sine', pan = 0, at = 0) { const o = ctx.createOscillator(), t = ctx.currentTime + at; o.type = type; o.frequency.setValueAtTime(a, t); o.frequency.exponentialRampToValueAtTime(b, t + len); const g = ctx.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + len); o.connect(g); g.connect(env(1, at + len + 0.05, pan)); o.start(t); o.stop(t + len); }
export const sfx = {
  shot(w, dist, pan, quiet) { if (!ctx) return; const v = (quiet ? 0.12 : 0.7) / (1 + dist * 0.09), big = w === 5 || w === 7 || w === 3; hiss(v, big ? 0.45 : 0.18, quiet ? 1400 : 5200 / (1 + dist * 0.06), pan); tone(big ? 130 : 190, 40, v * 0.8, 0.14, 'triangle', pan); },
  bite(d, pan) { if (!ctx) return; hiss(0.3 / (1 + d), 0.08, 3000, pan); },
  hit(dead) { if (!ctx) return; tone(dead ? 700 : 1100, dead ? 1400 : 900, 0.16, dead ? 0.16 : 0.06, 'square'); },
  hurt() { if (!ctx) return; tone(900, 320, 0.25, 0.2, 'sawtooth'); },
  squeal(d, pan) { if (!ctx) return; const v = 0.25 / (1 + d * 0.12); tone(1200, 1900, v, 0.12, 'sine', pan); tone(1700, 700, v, 0.25, 'sine', pan, 0.12); },
  cash() { if (!ctx) return; tone(1300, 1300, 0.08, 0.07, 'square'); tone(1750, 1750, 0.08, 0.14, 'square', 0, 0.07); },
  siren() { if (!ctx) return; tone(420, 880, 0.2, 0.5, 'sawtooth'); tone(880, 420, 0.2, 0.5, 'sawtooth', 0, 0.5); },
  go() { if (!ctx) return; tone(520, 520, 0.15, 0.15, 'triangle'); tone(780, 780, 0.15, 0.3, 'triangle', 0, 0.15); },
};
