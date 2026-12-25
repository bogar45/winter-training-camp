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
  // the master bus ends in a safety limiter (fast, hard knee, 20:1 from -4 dBFS): below about -6 dBFS everything
  // passes as before (masterGain .70 with this curve's make-up gain gives m1's level), and stacked cues (a rout of
  // four barges and a drum hit) stay under -1 dBFS instead of clipping
  const comp = A.createDynamicsCompressor();
  comp.threshold.value = -4; comp.knee.value = 0; comp.ratio.value = 20; comp.attack.value = .001; comp.release.value = .1;
  master = A.createGain(); master.gain.value = masterGain();
  master.connect(comp); comp.connect(A.destination);
  fifeWaveFor(A);
  noiseBuf = A.createBuffer(1, A.sampleRate * 4, A.sampleRate);   // 4 s, so long beds can use it too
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
function masterGain() { const v = clamp(+Settings.get('volume') || 0, 0, 1); return .70 * v * v; }
function applyVolume(tc = .03) { if (A && master) master.gain.setTargetAtTime(masterGain(), A.currentTime, tc); }
// Pausing the sound without a click (contract note 11; screens.js and story.js call these): audioPause() fades master
// to silence (time constant 8 ms) and suspends the context 60 ms later if it is still paused then; audioResume()
// resumes the context and brings the volume back (applyVolume, time constant 25 ms: there within about 120 ms). No
// arguments, safe to call twice, nothing to do without audio.
let audioPaused = false, audioPauseT = 0;
function audioPause() {
  if (!A || audioPaused) return;
  audioPaused = true;
  const ctx = A;
  if (master) { master.gain.cancelScheduledValues(ctx.currentTime); master.gain.setTargetAtTime(0, ctx.currentTime, .008); }
  clearTimeout(audioPauseT);
  audioPauseT = setTimeout(() => { if (audioPaused && ctx === A && ctx.state === 'running') quietly(ctx.suspend()); }, 60);
}
function audioResume() {
  if (!A) return;
  audioPaused = false; clearTimeout(audioPauseT);
  if (A.state !== 'running' && A.state !== 'closed') quietly(A.resume());
  applyVolume(.025);
}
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
// One eighth of the band at AudioContext time at: eighth q of the song (the tune repeats every 64). The guide fife
// plays the melody at the player's own octave (bible 10.3: one fife, high and bright), so a hit joins it in unison:
// softly (GUIDE.gain) under the notes the player has to play, so a hit stands out, and fuller (GUIDE.full) where the
// chart leaves the tune to the band. Each guide note has its own gain, and a hit on the note it is sounding hands it
// to the player (duckGuide). Under it the soft bass (a modern addition, kept quiet) and the low drum on each downbeat.
const GUIDE = {gain: .04, full: .07, ring: [], i: 0};            // ring: the last 16 guide notes {k0, k1 eighths, g}
for (let i = 0; i < 16; i++) GUIDE.ring.push({k0: -1, k1: -1, g: null});
// Whether the round's chart has a fife note for the player on eighths q0..q1 (S.notes is sorted by time).
function chartFife(q0, q1) {
  const N = S.notes, t0 = S.origin + (q0 - .25) * S.e8, t1 = S.origin + (q1 + .25) * S.e8;
  let lo = 0, hi = N.length;
  while (lo < hi) { const mid = (lo + hi) >> 1; if (N[mid].t < t0) lo = mid + 1; else hi = mid; }
  for (let i = lo; i < N.length && N[i].t <= t1; i++) if (N[i].lane === 0) return true;
  return false;
}
function bandEighth(at, q, dest) {
  const pos = q % 64, e = q % 8, m = Math.floor(pos / 8);
  if (MEL[pos] != null) {
    const g = A.createGain(); g.connect(dest);
    fifeTone(at, MEL[pos] + 12, MEL_LEN[pos] * S.e8 * .92, chartFife(q, q + MEL_LEN[pos] - 1) ? GUIDE.gain : GUIDE.full, g);
    const r = GUIDE.ring[GUIDE.i = (GUIDE.i + 1) % 16]; r.k0 = q; r.k1 = q + MEL_LEN[pos] - 1; r.g = g;
  }
  if (e === 0 || e === 4) bassNote(at, ROOTS[m][e / 4], S.e8 * 3.6, dest);
  if (e === 0) boom(at, .16, 65, .3, dest);
}
// A hit on the fife note at eighth k: the guide note sounding there fades out at once (or never starts), so the
// player's note is the one fife heard.
function duckGuide(k) {
  for (const r of GUIDE.ring) if (r.g && k >= r.k0 && k <= r.k1) { r.g.gain.setTargetAtTime(0, A.currentTime, .012); r.g = null; }
}
// The player's own fife (input.js: hits, empty presses, the title toy) is one voice, as a fife is: each note plays
// through its own GainNode, and the next one fades the note before it out over 15 ms (a linear ramp, so it is gone,
// not merely quieter, when the fade ends). Two of the player's notes never sound together.
let lastHitG = null;
function playerFife(when, midi, dur, gain) {
  const now = A.currentTime;
  if (lastHitG) { lastHitG.gain.setValueAtTime(1, now); lastHitG.gain.linearRampToValueAtTime(0, now + .015); }
  const g = lastHitG = A.createGain(); g.connect(master);
  fifeTone(when, midi, dur, gain, g);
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
// A burst of filtered noise from a random place in the shared buffer. The gain is shut before its first automation
// (R70: a browser may pass the node's default gain of 1 on the start frame, a click).
function noise(when, dur, type, freq, q, gain, attack = .002, dest) {
  const src = A.createBufferSource(); src.buffer = noiseBuf;
  const f = A.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
  const g = A.createGain(); g.gain.value = 0; g.gain.setValueAtTime(0, when); g.gain.linearRampToValueAtTime(gain, when + attack);
  g.gain.exponentialRampToValueAtTime(.0001, when + Math.max(dur, attack + .01));
  src.connect(f); f.connect(g); g.connect(dest || master);
  src.start(when, arand() * Math.max(0, noiseBuf.duration - dur - .06)); src.stop(when + dur + .05);
}
// The fife (bible 10.3: high, bright and breathy). Its tone is one wave with the fife's harmonics (fifeWaveFor: H1 1,
// H2 .35, H3 .2, H4 .1, H5 .06, H6 .03), scooping up to pitch over 35 ms; long notes (.45 s and more) bloom a vibrato of
// 9 cents from .15 s on. A chiff of breath at the start, and the breath itself (fifeBreath) as a broad band around
// 3.5 kHz that lasts the note. The level eases off through the note and releases smoothly.
let fifeWave = null, fifeWaveCtx = null;
function fifeWaveFor(ctx) {
  if (fifeWaveCtx !== ctx) { fifeWave = ctx.createPeriodicWave(new Float32Array(7), new Float32Array([0, 1, .35, .2, .1, .06, .03])); fifeWaveCtx = ctx; }
  return fifeWave;
}
function fifeTone(when, midi, dur, gain, dest) {
  const f0 = mtof(midi), out = dest || master, hold = Math.max(.04, dur - .05);
  const o = A.createOscillator(); o.setPeriodicWave(fifeWaveFor(A));
  o.frequency.setValueAtTime(f0 * .985, when); o.frequency.exponentialRampToValueAtTime(f0, when + .035);
  const end = when + dur + .12;
  if (dur >= .45) {
    const lfo = A.createOscillator(); lfo.frequency.value = 5.6;
    const lg = A.createGain(); lg.gain.setValueAtTime(0, when + .15); lg.gain.linearRampToValueAtTime(9, when + .4);
    lfo.connect(lg); lg.connect(o.detune); lfo.start(when); lfo.stop(end);
  }
  const g = A.createGain();
  g.gain.setValueAtTime(0, when); g.gain.linearRampToValueAtTime(gain, when + .022);
  g.gain.linearRampToValueAtTime(gain * .8, when + hold);
  g.gain.exponentialRampToValueAtTime(.0001, when + dur + .09);
  o.connect(g); g.connect(out);
  o.start(when); o.stop(end);
  noise(when, .07, 'bandpass', f0 * 2, 2, gain * .25, .008, dest);
  fifeBreath(when, dur, hold, gain * .25, dest);
}
// The breath under a fife note: noise band-passed around 3.5 kHz (Q .6) with the note's own envelope (hold: where the
// tone's level has eased to .8), looping the noise buffer so it lasts however long the note is.
function fifeBreath(when, dur, hold, gain, dest) {
  const src = A.createBufferSource(); src.buffer = noiseBuf; src.loop = true;
  const f = A.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 3500; f.Q.value = .6;
  const g = A.createGain(); g.gain.value = 0;
  g.gain.setValueAtTime(0, when); g.gain.linearRampToValueAtTime(gain, when + .03);
  g.gain.linearRampToValueAtTime(gain * .8, when + Math.max(hold, .031)); g.gain.exponentialRampToValueAtTime(.0001, when + dur + .09);
  src.connect(f); f.connect(g); g.connect(dest || master);
  src.start(when, arand() * noiseBuf.duration); src.stop(when + dur + .12);
}
// The field drum (bible 10.3: a rope-tension drum with gut snares, deeper and woolier than a modern snare): the
// stick's crack, the gut snares' rattle in two bands (the lower one rings on, which is the wool), and the shell's body.
function snare(when, gain, dest) {
  noise(when, .035, 'highpass', 3000, .7, gain * 1.2, .001, dest);
  noise(when, .26, 'bandpass', 1800, .9, gain * 1.9, .002, dest);
  noise(when, .14, 'bandpass', 3500, 1.1, gain * .9, .002, dest);
  const o = A.createOscillator(); o.type = 'triangle';
  o.frequency.setValueAtTime(185, when); o.frequency.exponentialRampToValueAtTime(140, when + .1);
  const g = A.createGain(); g.gain.setValueAtTime(0, when); g.gain.linearRampToValueAtTime(gain * .6, when + .002);
  g.gain.exponentialRampToValueAtTime(.0001, when + .17);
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
function stick(when, dest, gain = .3) { noise(when, .04, 'highpass', 4000, 1, gain, .002, dest); }
// Small voices the scenes share with the game, ported from story.js's own copies so they sound the same: a struck
// bell-like ping, a sawtooth creak through a 900 Hz band (timbers, a door), a triangle sweep (a falling call) and a
// gull's two cries.
function ping(when, freq, gain, dest) {
  const o = A.createOscillator(), g = A.createGain(); o.type = 'sine'; o.frequency.value = freq;
  g.gain.value = 0; g.gain.setValueAtTime(0, when); g.gain.linearRampToValueAtTime(gain, when + .003); g.gain.exponentialRampToValueAtTime(.0001, when + .28);
  o.connect(g); g.connect(dest || master); o.start(when); o.stop(when + .32);
}
function creak(when, f0, f1, dur, gain, dest) {
  const o = A.createOscillator(), f = A.createBiquadFilter(), g = A.createGain();
  o.type = 'sawtooth'; o.frequency.setValueAtTime(f0, when); o.frequency.exponentialRampToValueAtTime(f1, when + dur);
  f.type = 'bandpass'; f.frequency.value = 900; f.Q.value = 2.2;
  g.gain.value = 0; g.gain.setValueAtTime(0, when); g.gain.linearRampToValueAtTime(gain, when + .04);
  g.gain.setValueAtTime(gain * .8, when + dur * .7); g.gain.exponentialRampToValueAtTime(.0001, when + dur);
  o.connect(f); f.connect(g); g.connect(dest || master); o.start(when); o.stop(when + dur + .05);
}
function sweep(when, f0, f1, dur, gain, dest) {
  const o = A.createOscillator(), g = A.createGain(); o.type = 'triangle';
  o.frequency.setValueAtTime(f0, when); o.frequency.exponentialRampToValueAtTime(f1, when + dur);
  g.gain.value = 0; g.gain.setValueAtTime(0, when); g.gain.linearRampToValueAtTime(gain, when + .03); g.gain.exponentialRampToValueAtTime(.0001, when + dur + .1);
  o.connect(g); g.connect(dest || master); o.start(when); o.stop(when + dur + .15);
}
function gull(when, dest) {
  for (let j = 0; j < 2; j++) {
    const t0 = when + j * .17, o = A.createOscillator(), f = A.createBiquadFilter(), g = A.createGain(), l = A.createOscillator(), lg = A.createGain();
    o.type = 'triangle'; o.frequency.setValueAtTime(1400 - j * 80, t0); o.frequency.exponentialRampToValueAtTime(900, t0 + .16);
    l.frequency.value = 19; lg.gain.value = 28; l.connect(lg); lg.connect(o.frequency);
    f.type = 'bandpass'; f.frequency.value = 1250; f.Q.value = 1.1;
    g.gain.value = 0; g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(.032, t0 + .012); g.gain.exponentialRampToValueAtTime(.0001, t0 + .19);
    o.connect(f); f.connect(g); g.connect(dest || master);
    o.start(t0); l.start(t0); o.stop(t0 + .22); l.stop(t0 + .22);
  }
}
// The Grand Huzzah's cheer: a crowd of men shouting the period cry "huz-ZAY!" (bible 10.3; vowel 'ah' gives
// "huz-ZAH"). Seven sawtooth voices at 160-260 Hz, each a little detuned and late (up to 120 ms), rise 10% in pitch
// over .4 s and fall back a little; two band-pass formants glide from the "huz" vowel into the "ZAY" one, a little
// of the bare voices gives them chest, and noise makes their breath, the h and the buzz of the z.
const CHEER_F = {ay: [[620, 480, 400], [1200, 1900, 2150]], ah: [[560, 700, 760], [1450, 1250, 1150]]};
function huzzahCheer(when, dest, vowel = 'ay', gain = .12) {
  const out = A.createGain(); out.gain.value = 1; out.connect(dest || master);
  const bus = A.createGain(), F = CHEER_F[vowel] || CHEER_F.ay;
  for (let k = 0; k < 2; k++) {
    const bp = A.createBiquadFilter(), g = A.createGain();
    bp.type = 'bandpass'; bp.Q.value = k ? 6 : 4;
    bp.frequency.setValueAtTime(F[k][0], when); bp.frequency.setValueAtTime(F[k][0], when + .13);
    bp.frequency.linearRampToValueAtTime(F[k][1], when + .3); bp.frequency.linearRampToValueAtTime(F[k][2], when + 1);
    g.gain.value = k ? 3.9 : 5.3;
    bus.connect(bp); bp.connect(g); g.connect(out);
  }
  const chest = A.createBiquadFilter(), cg = A.createGain(); chest.type = 'lowpass'; chest.frequency.value = 380; cg.gain.value = .6;
  bus.connect(chest); chest.connect(cg); cg.connect(out);
  for (let i = 0; i < 7; i++) {
    const t0 = when + arand() * .12, f0 = 160 + arand() * 100, v = gain / 7, o = A.createOscillator(), g = A.createGain();
    o.type = 'sawtooth'; o.detune.value = (arand() - .5) * 30;
    o.frequency.setValueAtTime(f0, t0); o.frequency.exponentialRampToValueAtTime(f0 * 1.1, t0 + .4); o.frequency.exponentialRampToValueAtTime(f0 * 1.04, t0 + 1);
    g.gain.value = 0; g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(v * .7, t0 + .05);              // "huz"
    g.gain.linearRampToValueAtTime(v * .35, t0 + .16);             // closing on the z
    g.gain.linearRampToValueAtTime(v, t0 + .26);                   // "ZAY"
    g.gain.setValueAtTime(v, t0 + .62); g.gain.exponentialRampToValueAtTime(.0001, t0 + 1.08);
    o.connect(g); g.connect(bus); o.start(t0); o.stop(t0 + 1.12);
  }
  noise(when + .02, 1.05, 'lowpass', 3000, .5, gain * .2, .08, bus);       // breath through the same mouths
  noise(when, .09, 'highpass', 1200, .7, gain * .25, .02, out);              // the h
  noise(when + .13, .13, 'bandpass', 4800, 1.2, gain * .4, .015, out);       // the z
}
// A missed note (B.11): a short, soft flub in the fife's own band, where it is heard over the bass and the drum: a
// triangle near 700 Hz sagging 6% over 90 ms, with a breath of noise at 1.5 kHz. Peak gain .11 (at .06 it measured
// under -36 dB A, too quiet to tell a miss by ear; .11 gives -32, still 12 dB under a fife hit).
function sour(when, dest) {
  const o = A.createOscillator(); o.type = 'triangle';
  o.frequency.setValueAtTime(700, when); o.frequency.exponentialRampToValueAtTime(658, when + .09);
  const g = A.createGain(); g.gain.value = 0; g.gain.setValueAtTime(0, when); g.gain.linearRampToValueAtTime(.11, when + .006);
  g.gain.setValueAtTime(.11, when + .085); g.gain.exponentialRampToValueAtTime(.0001, when + .18);
  o.connect(g); g.connect(dest || master); o.start(when); o.stop(when + .21);
  noise(when, .15, 'bandpass', 1500, 1.2, .08, .008, dest);
}
// The recall gun (N10), heard from a mile off: the high crack is lost over the water, leaving a dull report and thud
// (kept in the 100-600 Hz a tablet or phone speaker can play), a deep boom under them, a rolling rumble and, most of
// a second later, its echo off the shore.
function cannonSound(when, dest) {
  noise(when, .45, 'bandpass', 520, .7, 1.05, .004, dest);
  noise(when, .25, 'bandpass', 170, 1, .42, .003, dest);
  boom(when + .03, .12, 58, 1.1, dest);
  noise(when + .03, 2.3, 'lowpass', 480, .7, .26, .05, dest);
  noise(when + .15, 3, 'lowpass', 190, .8, .12, .3, dest);
  noise(when + .85, 1.7, 'lowpass', 420, .7, .11, .1, dest);
  boom(when + .85, .05, 70, .7, dest);
}
function whoosh(when, dest) { noise(when, 1.2, 'bandpass', 700, .6, .35, .25, dest); noise(when + .1, 1.6, 'lowpass', 300, .7, .3, .1, dest); }
function fanfare(when, notes, gain = .16, dest) { for (let i = 0; i < notes.length; i++) fifeTone(when + i * .14, notes[i], i === notes.length - 1 ? .5 : .13, gain, dest); }
function sfx(fn, ...a) { if (A) fn(A.currentTime + .005, ...a); }
