// Generált hangok, letöltendő fájl nélkül. A kitaláló nem látja a kijelzőt, neki ez a visszajelzés.
let ctx = null;
let enabled = true;

export function setSound(on) { enabled = on; }

/** Érintésből kell hívni, különben az iOS nem engedi a hangot. */
export function unlock() {
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  ctx ??= new AC();
  if (ctx.state !== 'running') ctx.resume().catch(() => {});
}

function tone(freq, at, dur, { type = 'triangle', gain = 0.35, to = freq } = {}) {
  const t = ctx.currentTime + at;
  const osc = ctx.createOscillator();
  const amp = ctx.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, t);
  osc.frequency.exponentialRampToValueAtTime(to, t + dur);
  amp.gain.setValueAtTime(0.0001, t);
  amp.gain.exponentialRampToValueAtTime(gain, t + 0.012);
  amp.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(amp).connect(ctx.destination);
  osc.start(t);
  osc.stop(t + dur + 0.03);
}

const SOUNDS = {
  count: () => tone(440, 0, 0.16),
  go: () => tone(880, 0, 0.4),
  correct: () => { tone(784, 0, 0.14); tone(1175, 0.11, 0.3); },
  pass: () => tone(330, 0, 0.28, { type: 'sawtooth', gain: 0.16, to: 165 }),
  tick: () => tone(1000, 0, 0.06, { type: 'square', gain: 0.12 }),
  over: () => { tone(392, 0, 0.22, { type: 'square', gain: 0.2 }); tone(294, 0.24, 0.22, { type: 'square', gain: 0.2 }); tone(196, 0.48, 0.6, { type: 'square', gain: 0.2 }); },
};

export function play(name) {
  if (!enabled || !ctx) return;
  if (ctx.state !== 'running') ctx.resume().catch(() => {});
  SOUNDS[name]?.();
}
