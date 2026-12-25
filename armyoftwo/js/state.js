'use strict';
/* The Army of Two: game state, charts and round set-up. Owner: W4 (controls, timing and audio).
   The fields marked "contract" below are shared state; their meaning is frozen in aot/contracts.md B.1. */
const S = {
  mode: 'title', clock: 0, round: 0, mix: 0, score: 0, combo: 0, maxCombo: 0, meter: 0,
  lane: 1, sisX: LANES[1], running: 0, notes: [], ni: 0, boats: [], spawns: [], parts: [], rings: [], pops: [],
  schooners: [], shake: 0, origin: 0, e8: .3, schedK: 0, endT: -1, stats: null, animF: 0, animD: 0,
  countIn: [], militiaA: new Array(16).fill(0), best: 0, diff: store.get('armyoftwo.diff', 'recruit'), paused: false,
  cam: {x: W / 2, y: HW_Y / 2, z: 1}, focus: null, toy: 0, toyK: 0, huzzahT: 0, fog: 0, flash: 0, P: PALETTES[0],
  // contract: scene state that story acts change and the art draws (defaults draw today's scene)
  warship: newWarship(), lamp: newLamp(false), house: newHouse(), moon: newMoon(), stars: null, wind: {x: 1, speed: .4},
  sisters: newSisters(),
  // contract: controls state (C4), the pre-warm blend target (R5) and the last frame's camera (written by render)
  sisV: 0, lean: 0, runPhase: 0, lastLane: 1, arriveT: 9, mixTarget: null, camView: null,
  // the song clock (C2): AudioContext time heard at chart time S.origin (null = not running), and the chart time up
  // to which notes that slipped by during a stall are forgiven
  songCtx0: null, graceUntil: -1
};
// The warship (narrative N3; art-spec 1.8 and 4.3). Gameplay keeps her at anchor: sails furled, cable out. x, y: world
// position of the waterline amidships; scale .62 in play; alpha; visible; sail 0 furled, (0, .6] loosed, (.6, 1] sheeted
// home; aloft 0..1 men on the yards; cable 1 riding to the anchor .. 0 anchor catted; officer 0 hidden, .5 at the rail,
// 1 spyglass raised (N7); hoist: boats being hoisted out, [{id, kind: 'barge' | 'launch' | 'cutter', lane, ph: 0..1}]
// (N4); heel: degrees, + = mast tops to the right; gun.t: seconds since the recall gun fired (-1 = not fired; N10;
// shipsUpdate advances it); ensign: false only if a shot needs her bare; vx: world px/s while she moves (bow wave).
function newWarship() {
  return {x: SHIP.x, y: SHIP.y, scale: .62, alpha: 1, visible: true, sail: 0, aloft: 0, cable: 1, officer: 0, hoist: [],
    heel: 0, gun: {t: -1}, ensign: true, vx: 0};
}
// The lantern (N8): flames 0..5 small flames lit, halo 0..1 the faint steady halo. Dark by day, lit at sunset.
function newLamp(lit) { return lit ? {flames: 5, halo: 1} : {flames: 0, halo: 0}; }
// The keeper's house (art-spec 4.2): smoke 0..1 chimney smoke; windows 0..1 warm lamplight; door 0 shut .. 1 open;
// extras: the yard things (bench, woodpile).
function newHouse() { return {smoke: .5, windows: 0, door: 0, extras: true}; }
// The moon (N12): x, y its center in world units (clipped at HORIZON); a 0..1 how far it shows. S.stars: null = the
// LIGHT table's amount for S.mix, or 0..1 set by a scene. S.wind: x the direction (+1 = blowing to screen right, the
// wind of art-spec 1.6) and speed 0..1, for smoke, flags and cloud drift.
function newMoon() { return {x: 680, y: 262, a: 0}; }
// The gameplay sisters (layer 16): alpha 0..1; lower 0 playing .. 1 instruments lowered (the defeat scene).
function newSisters() { return {alpha: 1, lower: 0}; }
// burn 0..1: fire intensity (W4 derives it from burnT, seconds since ignition); burnt: set when a barge lands (B.1, B.3).
// y 474: the waterline of all three (contract note 5), so water shows under their keels.
function newSchooners() { return GEO.VESSELS.map((v, i) => ({x: v.x, y: 474, burn: 0, burnT: 0, burnt: false, lane: i, bob: Math.random() * 6, kind: v.kind})); }
S.schooners = newSchooners();
// errs: the signed timing errors (s, + = late) of the player's hits this round, for Settings.autoTune (C3)
function newStats() { return {perfect: 0, good: 0, miss: 0, repelled: 0, landed: 0, closeCalls: 0, closest: 0, huzzahs: 0, boss: false, panic: 0, maxMen: 0, errs: []}; }

function totalBoats(r) { let n = ROUNDS[r].boats; if (r >= 1) for (let i = 0; i < ROUNDS[r].boats - 1; i++) if (i % 3 === 2) n++; return n; }
function buildChart(r) {
  const R = ROUNDS[r], e8 = S.e8, notes = [];
  const lastSpawn = 2 + (R.boats - 1) * R.interval;
  const measures = Math.ceil((lastSpawn + R.travel * 3 + 20) / (e8 * 8)) + 4;
  for (let m = 0; m < measures; m++) {
    for (let e = 0; e < 8; e++) {
      const pos = (m % 8) * 8 + e, t = S.origin + (m * 8 + e) * e8, warm = m < 2;
      let fife = e === 2 || e === 6, drum = e === 0 || e === 4;
      if (r >= 1 && !warm) {
        if (e === 3 && m % 2 === 1) drum = true;
        if (e === 7 && MEL[pos] != null && m % 2 === 0) fife = true;
      }
      if (r >= 2 && !warm) {
        if (e === 7 && MEL[pos] != null) fife = true;
        if (e === 5 && m % 4 === 2) drum = true;
        if (e === 1 && MEL[pos] != null && m % 2 === 0) fife = true;
      }
      if (fife) notes.push({t, lane: 0, midi: melAt(pos), st: 0, ht: 0});
      if (drum) notes.push({t, lane: 1, st: 0, ht: 0});
    }
  }
  return notes;
}

// A fresh game (contracts.md B.1). It leaves S.mix, S.fog and the camera (S.cam, S.focus) alone: they ease back on
// their own, scenes set them, and the title resets them (titleScreen).
function resetGame() {
  const D = DIFFS[S.diff] || DIFFS.recruit; PERFECT = D.perfect; GOOD = D.good;
  S.score = 0; S.combo = 0; S.maxCombo = 0; S.meter = 0; S.round = 0; S.stats = newStats();
  S.schooners = newSchooners(); S.boats = []; S.parts = []; S.pops = [];
  S.warship = newWarship(); S.lamp = newLamp(false); S.house = newHouse(); S.moon = newMoon(); S.stars = null; S.sisters = newSisters();
  S.mixTarget = null; S.shake = 0; S.flash = 0;
  S.sisV = 0; S.lean = 0; S.lastLane = S.lane;          // C4: no dust puff for a lane chosen before the game
  S.songCtx0 = null; S.graceUntil = -1; fled = 0; resetClockState();
}

function startRound(r) {
  const R = ROUNDS[r];
  S.round = r; S.e8 = 60 / R.bpm / 2;
  const beat = S.e8 * 2;
  // the lead-in is longer than the player's audio offset, so the first count-in click is never in the past (C3)
  S.origin = S.clock + beat * 4 + .5 + Math.max(0, Settings.audioOffset());
  S.notes = buildChart(r); S.ni = 0; S.schedK = 0; S.endT = -1; S.graceUntil = -1;
  // the song clock (C2): a fresh band bus, and the chart pinned to the music heard when this frame is seen (unless the
  // player's settings ask for the old frame clock: clock 'legacy')
  S.songCtx0 = null; resetClockState(); legacyClock = Settings.get('clock') === 'legacy';
  if (A) { newBandBus(); Sync.sample(performance.now()); if (Sync.ok && frameTrust && !legacyClock) anchorSong(lastFrameTs); }
  S.boats = S.boats.filter(b => b.st === 'landed');
  S.spawns = [];
  const order = r === 0 ? [1, 0, 2, 1] : [];
  let prev = -1, prev2 = -1;
  for (let i = 0; i < R.boats; i++) {
    let lane = order[i];
    if (lane == null) { do { lane = Math.floor(Math.random() * 3); } while (lane === prev && lane === prev2); }
    prev2 = prev; prev = lane;
    if (r >= 1 && i % 3 === 2 && i < R.boats - 1) { S.spawns.push({t: 2 + i * R.interval + .6, lane: (lane + 1 + Math.floor(Math.random() * 2)) % 3, done: false}); }
    S.spawns.push({t: 2 + i * R.interval + (i ? rand(-.8, .8) : 0) + (r === 2 && i === R.boats - 1 ? 3 : 0), lane, done: false, boss: r === 2 && i === R.boats - 1});
  }
  S.countIn = [];
  for (let i = 0; i < 4; i++) {
    const t = S.origin - beat * (4 - i);
    S.countIn.push(t);
    if (A) stick(atClock(t), bandBus);
  }
  S.lamp = newLamp(r === 2); S.sisters = newSisters(); S.mixTarget = null;
  S.mode = 'play';
}
