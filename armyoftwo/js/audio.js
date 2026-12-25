'use strict';
/* The Army of Two: audio. Owner: W4 (controls, timing and audio).
   The voices below are frozen contracts (aot/contracts.md B.11): when is AudioContext time (seconds), gains are
   linear, and the optional last argument dest is the node to play into (default master). Callers check A first. */
let A = null, master = null, noiseBuf = null;
function initAudio() {
  if (A) { if (A.state === 'suspended') A.resume(); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  A = new AC();
  const comp = A.createDynamicsCompressor();
  comp.threshold.value = -14; comp.ratio.value = 4;
  master = A.createGain(); master.gain.value = .85;
  master.connect(comp); comp.connect(A.destination);
  noiseBuf = A.createBuffer(1, A.sampleRate, A.sampleRate);
  const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
}
const mtof = m => 440 * Math.pow(2, (m - 69) / 12);
// AudioContext time of game-clock time t (S.clock seconds); never in the past.
function atClock(t) { return A.currentTime + Math.max(0, t - S.clock); }
// The story bus (narrative 2.8): every cutscene sound plays into storyBus, one GainNode into master, so a skip can
// silence them all at once. newStoryBus(fade) fades the old bus out over fade seconds, drops it, and returns a new one.
let storyBus = null;
function newStoryBus(fade = .15) {
  if (!A) return null;
  if (storyBus) { const old = storyBus; old.gain.setTargetAtTime(0, A.currentTime, fade / 3); setTimeout(() => old.disconnect(), fade * 1000 + 300); }
  storyBus = A.createGain(); storyBus.connect(master);
  return storyBus;
}
function noise(when, dur, type, freq, q, gain, attack = .002, dest) {
  const src = A.createBufferSource(); src.buffer = noiseBuf;
  const f = A.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
  const g = A.createGain(); g.gain.setValueAtTime(0, when); g.gain.linearRampToValueAtTime(gain, when + attack);
  g.gain.exponentialRampToValueAtTime(.0001, when + dur);
  src.connect(f); f.connect(g); g.connect(dest || master); src.start(when, Math.random() * .5); src.stop(when + dur + .05);
}
function fifeTone(when, midi, dur, gain, dest) {
  const f0 = mtof(midi);
  const o = A.createOscillator(); o.type = 'triangle'; o.frequency.value = f0;
  const o2 = A.createOscillator(); o2.type = 'sine'; o2.frequency.value = f0 * 2;
  const lfo = A.createOscillator(); lfo.frequency.value = 5.6;
  const lg = A.createGain(); lg.gain.setValueAtTime(0, when); lg.gain.linearRampToValueAtTime(f0 * .012, when + .15);
  lfo.connect(lg); lg.connect(o.frequency); lg.connect(o2.frequency);
  const g2 = A.createGain(); g2.gain.value = .18;
  const g = A.createGain();
  g.gain.setValueAtTime(0, when); g.gain.linearRampToValueAtTime(gain, when + .025);
  g.gain.setValueAtTime(gain * .8, when + Math.max(.04, dur - .05)); g.gain.exponentialRampToValueAtTime(.0001, when + dur + .08);
  o.connect(g); o2.connect(g2); g2.connect(g); g.connect(dest || master);
  for (const x of [o, o2, lfo]) { x.start(when); x.stop(when + dur + .12); }
  noise(when, .07, 'bandpass', f0 * 2, 2, gain * .25, .01, dest);
}
function snare(when, gain, dest) {
  noise(when, .16, 'highpass', 1400, .7, gain, .002, dest);
  noise(when, .09, 'bandpass', 3200, 1, gain * .5, .002, dest);
  const o = A.createOscillator(); o.type = 'sine';
  o.frequency.setValueAtTime(210, when); o.frequency.exponentialRampToValueAtTime(110, when + .1);
  const g = A.createGain(); g.gain.setValueAtTime(gain * .9, when); g.gain.exponentialRampToValueAtTime(.0001, when + .14);
  o.connect(g); g.connect(dest || master); o.start(when); o.stop(when + .2);
}
function boom(when, gain, f = 70, dur = .35, dest) {
  const o = A.createOscillator(); o.type = 'sine';
  o.frequency.setValueAtTime(f * 1.6, when); o.frequency.exponentialRampToValueAtTime(f * .7, when + dur);
  const g = A.createGain(); g.gain.setValueAtTime(gain, when); g.gain.exponentialRampToValueAtTime(.0001, when + dur);
  o.connect(g); g.connect(dest || master); o.start(when); o.stop(when + dur + .05);
}
function bassNote(when, midi, dur, dest) {
  const o = A.createOscillator(); o.type = 'triangle'; o.frequency.value = mtof(midi);
  const f = A.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 500;
  const g = A.createGain(); g.gain.setValueAtTime(0, when); g.gain.linearRampToValueAtTime(.09, when + .02);
  g.gain.exponentialRampToValueAtTime(.0001, when + dur);
  o.connect(f); f.connect(g); g.connect(dest || master); o.start(when); o.stop(when + dur + .05);
}
function stick(when, dest) { noise(when, .04, 'highpass', 4000, 1, .3, .002, dest); }
function sour(when, dest) {
  const o = A.createOscillator(); o.type = 'square';
  o.frequency.setValueAtTime(240, when); o.frequency.exponentialRampToValueAtTime(150, when + .12);
  const f = A.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 900;
  const g = A.createGain(); g.gain.setValueAtTime(.05, when); g.gain.exponentialRampToValueAtTime(.0001, when + .14);
  o.connect(f); f.connect(g); g.connect(dest || master); o.start(when); o.stop(when + .2);
}
function cannonSound(when, dest) { noise(when, 1.4, 'lowpass', 380, .8, .5, .005, dest); boom(when, .6, 48, 1.0, dest); }
function whoosh(when, dest) { noise(when, 1.2, 'bandpass', 700, .6, .35, .25, dest); noise(when + .1, 1.6, 'lowpass', 300, .7, .3, .1, dest); }
function fanfare(when, notes, gain = .16, dest) { notes.forEach((m, i) => fifeTone(when + i * .14, m, i === notes.length - 1 ? .5 : .13, gain, dest)); }
function sfx(fn, ...a) { if (A) fn(A.currentTime + .005, ...a); }
