'use strict';
/* The Army of Two: audio. Owner: W4 (controls, timing and audio).
   The voices below are frozen contracts (aot/contracts.md B.11): when is AudioContext time (seconds), gains are
   linear, and the optional last argument dest is the node to play into (default master). Callers check A first.
   The mix: every voice -> its bus (band, story) -> master -> compressor -> speakers, and a small room (a short soft
   reverb) on a send from master, so the fife and drum sound like they are played outdoors and not inside a box.
   The music is the clock (controls-perf C2): Sync maps performance.now() time to the AudioContext time being heard;
   during a round S.songCtx0 pins the chart to that clock (atSong, songAt) and clockDt (game.js) follows it. */
let A = null, master = null, noiseBuf = null;
let roomSend = null;                         // W4-internal: the send into the room reverb (null without a convolver)
const VIS_LAT = 1000 / 60;                   // ms from a rAF timestamp to the frame being on screen (about one vsync)
const LOOK = .5;                             // s: the band is scheduled this far ahead, so a stall never stops the music
const quietly = p => { if (p && p.catch) p.catch(() => {}); };   // resume()/suspend() promises may reject; never log
// The audio's own random numbers (mulberry32): how many notes get scheduled depends on the real audio clock, so the
// sound must never draw from the game's random sequence (nor shift the test tools' seeded pictures).
let arng = 0x2545f491;
function arand() { arng = (arng + 0x6D2B79F5) >>> 0; let x = arng; x = Math.imul(x ^ (x >>> 15), x | 1); x ^= x + Math.imul(x ^ (x >>> 7), x | 61); return ((x ^ (x >>> 14)) >>> 0) / 4294967296; }
function initAudio() {
  if (A) { if (A.state === 'suspended' || A.state === 'interrupted') quietly(A.resume()); return; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return;
  try { A = new AC({latencyHint: 'interactive'}); } catch (e) { try { A = new AC(); } catch (e2) { A = null; return; } }
  try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) {}   // iOS: play with the silent switch on
  const ctx = A;
  // iOS 'interrupted' (a call, Siri) or a lost device stops the music mid-round: pause the game with it.
  ctx.onstatechange = () => { if (ctx === A && ctx.state !== 'running' && ctx.state !== 'closed' && S.mode === 'play' && !S.paused) togglePause(); };
  const comp = A.createDynamicsCompressor();
  comp.threshold.value = -14; comp.ratio.value = 4;
  master = A.createGain(); master.gain.value = masterGain();
  master.connect(comp); comp.connect(A.destination);
  noiseBuf = A.createBuffer(1, A.sampleRate, A.sampleRate);
  const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = arand() * 2 - 1;
  try {
    // the room: 0.9 s of soft, darkened noise dying away, after 12 ms of silence (the first reflection)
    const len = Math.floor(A.sampleRate * .9), pre = Math.floor(A.sampleRate * .012), ir = A.createBuffer(2, len, A.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const o = ir.getChannelData(ch); let lp = 0;
      for (let i = pre; i < len; i++) { lp += (arand() * 2 - 1 - lp) * .3; o[i] = lp * Math.pow(1 - i / len, 2.6); }
    }
    const conv = A.createConvolver(); conv.buffer = ir;
    roomSend = A.createGain(); roomSend.gain.value = .14;
    master.connect(roomSend); roomSend.connect(conv); conv.connect(comp);
  } catch (e) { roomSend = null; }
}
// master.gain follows the volume setting (B.11): 0 is mute; the square makes the slider feel even.
function masterGain() { const v = clamp(+Settings.get('volume') || 0, 0, 1); return .85 * v * v; }
function applyVolume() { if (A && master) master.gain.setTargetAtTime(masterGain(), A.currentTime, .03); }
const mtof = m => 440 * Math.pow(2, (m - 69) / 12);

// ---- the music clock (C2) ----
// heardCtx(perfMs): the AudioContext time whose sound reaches the ear at performance.now() time perfMs, from the
// output timestamp (or the reported latencies) less the player's own audio offset (C3). ok: the context runs and its
// clock moves. off is smoothed (quantization) but snaps on a jump (start, resume, glitch).
const Sync = {
  off: null, ok: false, lastCt: -1, lastMove: 0,
  sample(perfNow) {
    const a = A;
    if (!a || a.state !== 'running') { this.ok = false; return; }
    const ct = a.currentTime;
    if (ct !== this.lastCt) { this.lastCt = ct; this.lastMove = perfNow; }
    else if (perfNow - this.lastMove > 250) { this.ok = false; return; }      // the audio clock has stopped
    let s = null;
    const o = a.getOutputTimestamp ? a.getOutputTimestamp() : null;
    if (o && o.performanceTime > 0 && o.contextTime > 0 && Math.abs(o.performanceTime - perfNow) < 500 && Math.abs(o.contextTime - ct) < .5)
      s = o.contextTime - o.performanceTime / 1000;
    if (s == null) s = ct - (a.outputLatency || 0) - (a.baseLatency || 0) - perfNow / 1000;
    if (this.off == null || Math.abs(s - this.off) > .04) this.off = s;
    else this.off += (s - this.off) * .05;
    this.ok = true;
  },
  heardCtx(perfMs) { return perfMs / 1000 + this.off - Settings.audioOffset(); }
};
// The song clock of the round: S.songCtx0 is the AudioContext time heard when the chart is at S.origin (null = not
// running: no audio, or the frame clock cannot be trusted). atSong(tt): when to play chart time tt; songAt(perfMs):
// the chart time being heard at perfMs. anchorSong(ts): start it so the frame of rAF time ts keeps its S.clock.
function songLive() { return S.songCtx0 != null && A != null && Sync.ok; }
function atSong(tt) { return S.songCtx0 + (tt - S.origin); }
function songAt(perfMs) { return S.origin + Sync.heardCtx(perfMs) - S.songCtx0; }
function anchorSong(ts) { S.songCtx0 = Sync.heardCtx(ts + VIS_LAT) + (S.origin - S.clock); }
// Outside the song clock, game time t maps to AudioContext time t + clockK: smoothed once a frame by trackClock (so
// cues do not jitter with the frame), and latency-compensated like the song when frames are real (heard = seen).
let clockK = null;
function trackClock(frameTs, real) {
  if (!A || !Sync.ok) { clockK = null; return; }
  const k = (real ? Sync.heardCtx(frameTs + VIS_LAT) : A.currentTime) - S.clock;
  clockK = clockK == null || Math.abs(k - clockK) > .05 ? k : clockK + (k - clockK) * .1;
}
function clockOff() { return clockK != null ? clockK : A.currentTime - S.clock; }
// AudioContext time of game-clock time t (S.clock seconds); never in the past. During a round this is the song clock.
function atClock(t) {
  const now = A.currentTime, c = songLive() ? atSong(t) : t + clockOff();
  return c > now ? c : now;
}

// The band bus (C2): one GainNode per round, so notes already queued can be silenced on quit or at the end.
let bandBus = null;
function newBandBus() {
  if (!A) return null;
  stopBand(.06);
  bandBus = A.createGain(); bandBus.connect(master);
  return bandBus;
}
function stopBand(fade = .25) {
  if (!bandBus) return;
  const old = bandBus; bandBus = null;
  if (!A || A.state !== 'running') { old.disconnect(); return; }    // a suspended context would play them on resume
  old.gain.setTargetAtTime(0, A.currentTime, fade / 3); setTimeout(() => old.disconnect(), fade * 1000 + 400);
}
// The story bus (narrative 2.8): every cutscene sound plays into storyBus, one GainNode into master, so a skip can
// silence them all at once. newStoryBus(fade) fades the old bus out over fade seconds, drops it, and returns a new one.
let storyBus = null;
function newStoryBus(fade = .15) {
  if (!A) return null;
  if (storyBus) { const old = storyBus; old.gain.setTargetAtTime(0, A.currentTime, fade / 3); setTimeout(() => old.disconnect(), fade * 1000 + 300); }
  storyBus = A.createGain(); storyBus.connect(master);
  return storyBus;
}

// ---- the voices (frozen signatures, B.11) ----
function noise(when, dur, type, freq, q, gain, attack = .002, dest) {
  const src = A.createBufferSource(); src.buffer = noiseBuf;
  const f = A.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
  const g = A.createGain(); g.gain.setValueAtTime(0, when); g.gain.linearRampToValueAtTime(gain, when + attack);
  g.gain.exponentialRampToValueAtTime(.0001, when + Math.max(dur, attack + .01));
  src.connect(f); f.connect(g); g.connect(dest || master); src.start(when, arand() * .5); src.stop(when + dur + .05);
}
// The fife: a breathy scoop up to pitch, the octave above, vibrato that blooms on long notes, a chiff of breath at
// the start and a little breath under the tone. The level eases off through the note and releases smoothly.
function fifeTone(when, midi, dur, gain, dest) {
  const f0 = mtof(midi), out = dest || master, hold = Math.max(.04, dur - .05);
  const o = A.createOscillator(); o.type = 'triangle';
  o.frequency.setValueAtTime(f0 * .985, when); o.frequency.exponentialRampToValueAtTime(f0, when + .035);
  const o2 = A.createOscillator(); o2.type = 'sine';
  o2.frequency.setValueAtTime(f0 * 1.97, when); o2.frequency.exponentialRampToValueAtTime(f0 * 2, when + .035);
  const lfo = A.createOscillator(); lfo.frequency.value = 5.6;
  const lg = A.createGain(); lg.gain.setValueAtTime(0, when); lg.gain.linearRampToValueAtTime(f0 * .011, when + Math.min(.3, .06 + dur * .5));
  lfo.connect(lg); lg.connect(o.frequency); lg.connect(o2.frequency);
  const g2 = A.createGain(); g2.gain.value = .2;
  const g = A.createGain();
  g.gain.setValueAtTime(0, when); g.gain.linearRampToValueAtTime(gain, when + .022);
  g.gain.linearRampToValueAtTime(gain * .8, when + hold);
  g.gain.exponentialRampToValueAtTime(.0001, when + dur + .09);
  o.connect(g); o2.connect(g2); g2.connect(g); g.connect(out);
  const end = when + dur + .12;
  o.start(when); o.stop(end); o2.start(when); o2.stop(end); lfo.start(when); lfo.stop(end);
  noise(when, .07, 'bandpass', f0 * 2, 2, gain * .25, .008, dest);
  noise(when, dur + .04, 'bandpass', f0 * 3, 4, gain * .05, .03, dest);
}
// The field drum: the stick's crack, the gut snares' rattle and the shell's body.
function snare(when, gain, dest) {
  noise(when, .03, 'highpass', 4200, .7, gain * .45, .001, dest);
  noise(when, .17, 'bandpass', 2300, .6, gain * .95, .002, dest);
  noise(when, .09, 'bandpass', 3800, 1, gain * .35, .002, dest);
  const o = A.createOscillator(); o.type = 'triangle';
  o.frequency.setValueAtTime(200, when); o.frequency.exponentialRampToValueAtTime(118, when + .11);
  const g = A.createGain(); g.gain.setValueAtTime(0, when); g.gain.linearRampToValueAtTime(gain * .85, when + .002);
  g.gain.exponentialRampToValueAtTime(.0001, when + .16);
  o.connect(g); g.connect(dest || master); o.start(when); o.stop(when + .2);
}
function boom(when, gain, f = 70, dur = .35, dest) {
  const o = A.createOscillator(); o.type = 'sine';
  o.frequency.setValueAtTime(f * 1.6, when); o.frequency.exponentialRampToValueAtTime(f * .7, when + dur);
  const g = A.createGain(); g.gain.setValueAtTime(0, when); g.gain.linearRampToValueAtTime(gain, when + .003);
  g.gain.exponentialRampToValueAtTime(.0001, when + dur);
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
  const g = A.createGain(); g.gain.setValueAtTime(0, when); g.gain.linearRampToValueAtTime(.05, when + .004);
  g.gain.exponentialRampToValueAtTime(.0001, when + .14);
  o.connect(f); f.connect(g); g.connect(dest || master); o.start(when); o.stop(when + .2);
}
// The recall gun (N10), heard from a mile off: the crack is lost over the water, leaving a deep thump, a rolling
// rumble and, most of a second later, its echo off the shore.
function cannonSound(when, dest) {
  boom(when, .75, 42, 1.4, dest);
  noise(when, 2.4, 'lowpass', 260, .7, .5, .03, dest);
  noise(when + .12, 3.2, 'lowpass', 140, .8, .3, .35, dest);
  noise(when + .85, 1.9, 'lowpass', 200, .7, .16, .12, dest);
  boom(when + .85, .22, 38, 1.0, dest);
}
function whoosh(when, dest) { noise(when, 1.2, 'bandpass', 700, .6, .35, .25, dest); noise(when + .1, 1.6, 'lowpass', 300, .7, .3, .1, dest); }
function fanfare(when, notes, gain = .16, dest) { for (let i = 0; i < notes.length; i++) fifeTone(when + i * .14, notes[i], i === notes.length - 1 ? .5 : .13, gain, dest); }
function sfx(fn, ...a) { if (A) fn(A.currentTime + .005, ...a); }
