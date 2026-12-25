'use strict';
/* The Army of Two: constants: the world's geometry, difficulty and rounds, the tune. Owner: W6 (story, text and
   screens) for the words; the numbers are shared contracts (aot/contracts.md A.1, B.13): change none without a request.
   The words of ROUNDS (name, sub, tip, fact, note) equal STORY.text.rounds (story-data.js, narrative 3.2) exactly;
   hud.js reads ROUNDS[S.round].name. config.js loads before story-data.js, so they are literals here. */
const W = 1280, H = 720;
const HORIZON = 250, BEACH = 488;
const LANES = [270, 620, 950];
const SHIP = {x: 640, y: 255};
const HW_Y = 610, HIT_X = 150, PX_PER_S = 430;
const ROW_Y = [HW_Y + 29, HW_Y + 83];
let PERFECT = 0.075, GOOD = 0.16;
// meterMiss and meterDecay (optional; game.js defaults 3.5 and 2): what a miss takes from the militia meter, and what
// it loses each second. A Young Recruit's misses cost less and the meter drains slower, so a player still finding the
// beat keeps the barges afraid; a Veteran plays by the defaults.
const DIFFS = {
  recruit: {name: 'Young Recruit', blurb: 'roomier timing, slower barges', perfect: .09, good: .2, travel: 1.25, fear: 1.2, meterMiss: 1.5, meterDecay: 1},
  veteran: {name: 'Veteran', blurb: 'tight timing, faster barges', perfect: .07, good: .15, travel: 1, fear: 1}
};

const ROUNDS = [
  {name: "The Barges Come", sub: "Afternoon · Scituate Light, September 1814", bpm: 92, boats: 4, interval: 9, travel: 27,
   tip: "Run to the dune in front of a barge. Your music frightens the boat straight ahead the most.",
   fact: "Some tellings say the barges were after two vessels loaded with flour at the wharf.",
   note: "In the game there are many barges. In the story there were two."},
  {name: "The Barges Come Again", sub: "Golden hour · The sun sinks toward the harbor", bpm: 104, boats: 6, interval: 7, travel: 23,
   tip: "The tune quickens, and extra fife notes join in. Keep your streak going to grow the phantom militia.",
   fact: "In 1814 Scituate Light was only three years old, and shorter than it is today.",
   note: "This second try is made up for the game."},
  {name: "The Last Barges", sub: "Dusk · The sky darkens over the sea", bpm: 116, boats: 9, interval: 5.2, travel: 19,
   tip: "Last of all comes the warship’s great launch, with a gun in her bow. Run between the dunes and play your hearts out.",
   fact: "In 1814 Scituate Light showed one steady light. It did not flash or sweep.",
   note: "The dusk attack and the great launch are made up for the game."}
];


/* Yankee Doodle, in eighth notes: [midi, length] */
const MEL_MEASURES = [
  [[67,1],[67,1],[69,1],[71,1],[67,1],[71,1],[69,1],[62,1]],
  [[67,1],[67,1],[69,1],[71,1],[67,2],[66,2]],
  [[67,1],[67,1],[69,1],[71,1],[72,1],[71,1],[69,1],[67,1]],
  [[66,1],[62,1],[64,1],[66,1],[67,2],[67,2]],
  [[64,1],[66,1],[64,1],[62,1],[64,1],[66,1],[67,2]],
  [[62,1],[64,1],[62,1],[60,1],[59,2],[62,2]],
  [[64,1],[66,1],[64,1],[62,1],[64,1],[66,1],[67,1],[64,1]],
  [[62,1],[67,1],[66,1],[69,1],[67,2],[67,2]]
];
const ROOTS = [[43,43],[43,50],[43,48],[50,43],[48,43],[43,50],[48,43],[50,43]];
const MEL = [], MEL_LEN = [];
(() => { let i = 0; for (const m of MEL_MEASURES) for (const [n, d] of m) { MEL[i] = n; MEL_LEN[i] = d; for (let k = 1; k < d; k++) { MEL[i + k] = null; } i += d; } })();
function melAt(pos) { pos = ((pos % 64) + 64) % 64; while (MEL[pos] == null) pos = (pos + 63) % 64; return MEL[pos]; }
