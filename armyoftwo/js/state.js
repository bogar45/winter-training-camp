'use strict';
/* The Army of Two: state */
const S = {
  mode: 'title', clock: 0, round: 0, mix: 0, score: 0, combo: 0, maxCombo: 0, meter: 0,
  lane: 1, sisX: LANES[1], running: 0, notes: [], ni: 0, boats: [], spawns: [], parts: [], rings: [], pops: [],
  schooners: [], shake: 0, origin: 0, e8: .3, schedK: 0, endT: -1, stats: null, animF: 0, animD: 0,
  countIn: [], nextCannon: 6, militiaA: new Array(16).fill(0), best: 0, diff: store.get('armyoftwo.diff', 'recruit'), paused: false,
  cam: {x: W / 2, y: HW_Y / 2, z: 1}, focus: null, toy: 0, toyK: 0, huzzahT: 0, fog: 0, flash: 0, introT: 0, P: PALETTES[0]
};
function newSchooners() { return LANES.map((x, i) => ({x: x + 112, y: 482, burn: 0, burnt: false, lane: i, bob: Math.random() * 6})); }
S.schooners = newSchooners();
function newStats() { return {perfect: 0, good: 0, miss: 0, repelled: 0, landed: 0, closeCalls: 0, closest: 0, huzzahs: 0, boss: false, panic: 0, maxMen: 0}; }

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

function resetGame() {
  const D = DIFFS[S.diff] || DIFFS.recruit; PERFECT = D.perfect; GOOD = D.good;
  S.score = 0; S.combo = 0; S.maxCombo = 0; S.meter = 0; S.round = 0; S.stats = newStats();
  S.schooners = newSchooners(); S.boats = []; S.parts = []; S.pops = [];
}

function startRound(r) {
  const R = ROUNDS[r];
  S.round = r; S.e8 = 60 / R.bpm / 2;
  const beat = S.e8 * 2;
  S.origin = S.clock + beat * 4 + .5;
  S.notes = buildChart(r); S.ni = 0; S.schedK = 0; S.endT = -1;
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
    if (A) stick(atClock(t));
  }
  if (r === 0) S.fog = Math.max(S.fog, .8);
  S.mode = 'play';
}
