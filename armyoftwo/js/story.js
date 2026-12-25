'use strict';
/* The Army of Two: the story director. Owner: W6 (story, text and screens).
   Plays the five scenes of story-data.js (STORY.scenes: prologue 47.8 s, interlude1 14.6 s, interlude2 13.8 s, epilogue
   39.2 s, defeat 12.4 s) from Story.shots(id), which applies STORY_STAGE (contracts.md B.9.1) to the data. While S.mode is
   'story' it owns S.mix, the camera, every boat, the warship, the lamp, house, moon, stars, the sisters and the fog. It
   draws the card views (the map N1, the chapter card N14, the card of the 1870s N13), the June sepia (N2), the spyglass
   (N7), the caption bar (N15), the name labels and the skip hint, and it builds every sound cue of narrative 2.8 on
   storyBus from the audio.js voices (B.11, C.4). The API below is a contract (aot/contracts.md B.9):
     Story.play(id, onDone)            start scene id (abandons a scene already playing, without calling its onDone)
     Story.update(dt)                  from update() every step while S.mode === 'story'
     Story.camera()                    the scene camera {x, y, z} for this step, or null (update() then keeps S.cam)
     Story.skip(key, phase, zone)      a key (KeyboardEvent.key), 'pointer' or 'blur', and 'down' | 'up' | 'cancel':
                                       hold-to-skip (controls-perf K1): a .6 s hold ends the scene; Escape at once
     Story.finish(skipped)             end the scene: active = false, S.mode = 'between', then onDone() once
     Story.stop()                      abandon the scene without calling onDone ('story' mode becomes 'between')
     Story.seek(t)                     test hook: run the playing scene forward to time t by stepping update(1/60)
     Story.shots(id)                   the shots of STORY.scenes[id] with STORY_STAGE applied (what the director plays)
     Story.hides(name), Story.view()   for render.js (B.5.1, B.5.3)
     Story.drawView(c, P, t, view)     a card view in place of world layers 1-20 (inside the camera)
     Story.drawLayer(c, P, t, band)    world space bands 'sea' | 'point' | 'harbor' | 'dune' | 'ridge' | 'front' (B.5.2)
     Story.drawPost(c, P, t)           screen space over 0..W x 0..HW_Y after layer 21 (sepia, fades)
     Story.drawOverlay(c, t)           screen space after the HUD (spyglass, labels, slate, captions, skip hint)
     Story.beat(name, data)            a story moment during play; nothing to do (the pops are W4's)
     Story.active, id, t, len, onDone, rate, scenes
     Story.cadence                     1 or 2: main.js draws every cadence-th frame; 2 while a sepia shot plays (not
                                       while seeking), so the June memory runs at an old-film half rate (PF13)
   Internal names start with sty or STY (one global scope). The draw functions read state and never change it; every
   act, camera move and sound is run from Story.update. */

// B.9.1: everything the code stages differently from the data, applied by Story.shots(id). cam (an addition to B.9.1,
// contract note 17) sets fields of a shot's camera ends outright, after the zoom factors, and its at, dur and ease.
const STORY_STAGE = {
  zoom: {P6: 1.4, P7: 1.4, P8: 1.4, P9: 1.4, E4: 1.4},
  zoomFrom: {P10: 1.4},
  cam: {
    // ST4: the lighthouse close-ups frame the keeper's door (x 1112) in the middle of the picture, with vessel 3's
    // hull pushed off the left third, and P9 holds still on the door so P10 pulls out from where P9 ends
    P6: {from: {x: 1085}, to: {x: 1100}}, P7: {from: {x: 1100}, to: {x: 1110}}, P8: {from: {x: 1110}, to: {x: 1112}},
    P9: {from: {x: 1112}, to: {x: 1112}}, P10: {from: {x: 1112}}, E4: {from: {x: 1100}, to: {x: 1106}},
    // ST11: I1.1 pushes in all the way to the officer and his spyglass; I1.3 opens on the hoisted barges and only
    // then pulls back wide; I2.1 keeps the chebacco's hull and the lantern above the bar; I2.2 pushes in on the launch
    'I1.1': {from: {x: 680, y: 240, z: 2.5}, to: {x: 707, y: 222, z: 6.5}, at: 0, dur: 4.2, ease: 'io'},
    'I1.3': {from: {x: 640, y: 258, z: 2.4}, to: {x: 640, y: 305, z: 1}, at: 1.6, dur: 2.4, ease: 'io'},
    'I2.1': {from: {y: 398}, to: {y: 396}},
    'I2.2': {from: {x: 640, y: 225, z: 2.4}, to: {x: 700, y: 262, z: 4.6}, at: 0, dur: 5.0, ease: 'io'},
    // D1 pushes in closer and lower than the data (y 419 at z 1.6): the three burning ships, whole, and the sisters
    // fill the frame, with no half warship along the top (y 440 is the lowest framing z 1.8 allows)
    D1: {to: {y: 440, z: 1.8}}, D2: {from: {y: 440, z: 1.8}}
  },
  cut: ['P6', 'I1.2', 'I1.3', 'I2.2', 'I2.3', 'E4'],
  mix: {'I2.1': {from: 1.8, to: 1.9}, 'I2.2': {from: 1.9, to: 1.95}, 'I2.3': {from: 1.95, to: 2.0}},
  acts: {
    'P3 harbor.raiders': {list: [{x: 420, y: 470, face: -1},
      // the towing boat rows out on open water above the gap between the chebacco and the schooner at 760, clear of
      // every sail and smoke column, with the line running down to the chebacco's bow (N17)
      {x: 692, y: 404, face: 1, towing: 600, drift: {dx: 10, dy: -20}},
      {x: 950, y: 474, face: 1}]},
    'P5 warship.place': {cable: 0},
    'P6 rebecca.walk': {to: {x: 1090, y: 454}},
    'P6 abigail.walk': {to: {x: 1104, y: 455}},
    'P10 sisters.run': {to: {r: {x: 1140, y: 455}, a: {x: 1156, y: 456}}},
    // AC18: the three phantom militia read at z 1 without zooming in, up by P11 +1.7 s (the data fades them in over 3 s)
    'P11 militia.ghosts': {alpha: .55, at: .2, dur: 1.5},
    'E1 sisters.place': {r: {x: 1140, y: 455}, a: {x: 1156, y: 456}},
    // ST15: the player's sisters stay a moment into the epilogue (seen at +.8 s, gone by +2 s) while the militia
    // their music conjures holds the dunes; ST9: the gun flashes 1.4 s into E2, once the push has settled (the boom
    // follows the data's 'cannon' cue)
    'E1 gameSisters.fadeOut': {at: .6, dur: 1.4},
    'E2 warship.fireOne': {at: 1.4},
    'E3 warship.standOut': {toScale: .3, toAlpha: .45},         // "and is gone": she fades into the haze offshore
    // ST4 (w6a-8): from the hiding spot behind the cedar's solid foliage (N5) the sisters rise and walk out by dx -48
    // to (1092, 455) and (1108, 456): a brisk walk while the cedar hides them, then slowing to a stop by the house over
    // the last 1.3 s, so each is seen walking in the open (left of x 1125) for 1.3 s or more (0.35-2.8 s); Rebecca lifts
    // her fife as they stop and holds it half a second; AU11: it comes down at 3.3 s, as her phrase ends
    'E4 sisters.place': {r: {x: 1140, y: 455}, a: {x: 1156, y: 456}},
    'E4 sisters.stand': {at: .1, dur: 2.7, rise: .25, stop: 1.3, dx: -48},
    'E4 rebecca.lowerFife': {at: 3.3}
  }
};

// ---------------------------------------------------------------------------------------------------------------------
// Constants

const STY_CARD = {map: true, chapter: true, card1870: true};          // the card views (B.5.3)
const STY_MODKEYS = new Set(['Shift', 'Control', 'Alt', 'Meta', 'AltGraph', 'CapsLock', 'Fn', 'FnLock', 'OS', 'Hyper',
  'Super', 'NumLock', 'ScrollLock', 'Dead', 'Process', 'Unidentified']);                // never a skip press (K1)
// K1: while a shot asks the player to play (a 'game'-voice caption: P11, I2.3, D3) the music keys and the music and
// Huzzah zones never start a skip hold, so a child who starts playing on the call to action keeps the scene
const STY_PLAYKEYS = new Set(['f', 'd', 'j', 'k', 'a', 'l', ' ', 'arrowleft', 'arrowright', '1', '2', '3']);
const STY_PLAYZONES = new Set(['fife', 'drum', 'huzzah']);
const STY_HOLD = .6;            // seconds a press is held to skip (controls-perf K1), on S.clock
const STY_WPS = 2.8;            // ST1: the reading pace the caption windows are sized for (words per second)
const STY_CAPM = .2;            // a fade that must come inside a caption's window leaves it fully up this much past words / STY_WPS
// art-spec 4.7: the system serif stack; IM Fell English goes in front of it only if it has already loaded when a scene
// starts, and the choice holds for the whole scene, so no text is re-laid out mid-scene.
const STY_SYS = '"Iowan Old Style", "Palatino Linotype", Palatino, "Book Antiqua", Georgia, serif';
const STY_LOOK = .3;            // seconds of sound scheduled ahead of the clock (B.11: at most 1 s)
const STY_CHUNK = .5;           // a bed's level is automated in steps of this many seconds
const STY_DASH = [10, 8], STY_SOLID = [];
const STY_TAU = Math.PI * 2;
const STY_PLACE = ['x', 'y', 'scale', 'alpha', 'visible', 'sail', 'aloft', 'cable', 'officer', 'heel', 'ensign', 'vx'];

// Caption voices (N15) from STORY.VOICES: style, size and small caps read from its font strings; the family is ours.
const STY_VOICE = (() => {
  const o = {};
  for (const k in STORY.VOICES) {
    const v = STORY.VOICES[k], m = /(italic\s+)?(\d+)px\s*"([^"]+)"/.exec(v.font || '') || [];
    o[k] = {style: m[1] ? 'italic' : '', px: +m[2] || 27, sc: /\bSC\b/.test(m[3] || ''), color: v.color || '#2a1a0e',
      flourish: v.flourish || ''};
  }
  return o;
})();
// Tag pill fills (N15).
const STY_TAGFILL = (() => {
  const T = STORY.TAGS, o = {};
  o[T.DRAMA] = '#6e1b1c'; o[T.TOLD] = '#1d2f4f'; o[T.TRAD] = '#3f5a3a'; o[T.QUOTE] = '#1d2f4f';
  return o;
})();

// N1, the storybook map (world units of the 1280 x 610 card). The coast runs from the north edge down Cedar Point to the
// light, into the harbor, out to First Cliff and down the south shore; the sea is east.
const STY_COAST = [700, 18, 720, 120, 745, 200, 762, 250, 735, 262, 690, 270, 640, 282, 600, 300, 590, 330, 610, 360,
  660, 372, 720, 366, 760, 350, 768, 338, 790, 352, 800, 380, 795, 420, 812, 460, 806, 520, 790, 592];
const STY_LANDPOLY = [18, 18].concat(STY_COAST, [18, 592]);
const STY_ROUTE = [1180, 330, 900, 300, 775, 296, 700, 315];           // the June route, from the bay into the harbor
const STY_FLAMEPTS = [680, 312, 700, 322, 718, 312];
// [text, px, italic, x, y, align]. Two sit a little off N1's spots so the June marks stay clear: 'Scituate Harbor' low
// in the harbor (N1: y 322, where the flames bloom) and 'sandbar' just above the route (N1: y 298, on the dashes).
const STY_MAPLABELS = [['Cedar Point', 20, 1, 712, 205, 'right'], ['Scituate Light', 18, 0, 742, 238, 'right'],
  ['Scituate Harbor', 20, 1, 676, 349, 'center'], ['First Cliff', 18, 0, 812, 372, 'left'],
  ['sandbar', 14, 1, 792, 285, 'left'], ['Village', 16, 0, 575, 252, 'center'], ['Second Cliff', 14, 0, 826, 462, 'left']];
const STY_BAY = 'Massachusetts Bay';
// N13: the card of the 1870s, [text, px, y] in world units (the card spans (360, 155)-(920, 455)).
const STY_CARDLINES = [['REBECCA W. BATES', 34, 215], ['AGED 83 YEARS', 22, 262], ['ONE OF THE', 20, 300],
  ['AMERICAN ARMY OF TWO', 34, 345], ['IN THE WAR OF 1812', 22, 392]];
const STY_ROT1 = Math.PI / 180;

// ---------------------------------------------------------------------------------------------------------------------
// Runtime state (presentation scratch; the game state the director drives lives in S)

const STY = {
  sc: null, id: null, shots: [], si: -1, shot: null, acts: [], cues: [], gens: [], loops: [], orders: [],
  hide: new Set(), unhide: null, rm: false, seeking: false, ff: false, clock0: 0, burntMean: 735,
  cam: {x: 640, y: 305, z: 1}, tmp: {x: 0, y: 0, z: 1}, pt: {x: 0, y: 0},
  holdKey: null, holdLc: '', holdT0: 0, gameShot: false, seen: false,
  hint: {tx: null, fk: -1, l0: '', l1: '', font: '', y0: 714, y1: 714, rx: 0, ry: 0, r: 8, lw: 2},
  plateA: 0, caps: [], slate: null, slateT0: 0, slateInk: false, touch: false, lastUse: {}, sepiaVg: null, sepiaCtx: null,
  fontKey: -1, fellKey: 0, fellSC: false, serif: STY_SYS, scf: STY_SYS, F: {lab: [], bayX: [], bayW: 0},
  fleeing: 0, hadFlee: false, fired: false, boomed: false, gone: false, door: false, hoistId: 0, propsAt: null, propsTaken: false,
  bus: null, muf: null, mufOff: 20000, dest: null, ring: null, ringEnd: 0, rings: [], nb: null, nbCtx: null, paused: false,
  mc: null, geom: null, capWin: [], tint: null,
  srText: '', mixT0: null, pwEnd: -1e9, pwT: -1e9, pwSi: -1, pwW: null, pwRect: {x0: 0, y0: 0, x1: 0, y1: 0}, pwCam: {x: 0, y: 0, z: 1},
  pwSh: null, pwFk: -1, pwSlate: null, pwHarbor: false
};

function styFig(type, seed) {
  return {type, x: 1112, y: 452, h: null, face: 1, view: 'front', pose: 'stand', ph: 0, seed, alpha: 1, ghost: 0,
    sepia: 0, hold: null, look: 0, wrap: null, on: false, band: 'point', k: 'fig', rest: 'stand', playT0: -1, playT1: -1};
}
const STY_R = styFig('rebecca', 21), STY_A = styFig('abigail', 16), STY_M = styFig('mother', 5);
const STY_FIGS = [STY_R, STY_A, STY_M];
const STY_PROPS = {on: false, alpha: 1, bench: {k: 'bench', x: GEO.BENCH.x, y: GEO.BENCH.y},
  fife: {k: 'fife', x: GEO.BENCH.x, y: GEO.BENCH.y, on: false}, drum: {k: 'drum', x: GEO.DRUM.x, y: GEO.DRUM.y, on: false}};
const STY_PT = [];                                       // the point band's draw list, refilled each frame
const STY_MAP = {lab: 0, route: 0, flames: 0};
const STY_CH = {title: '', sub: '', s: -1};
const STY_C70 = {show: 0, ul: 0, line: '', title: 0, text: '', lineW: 0, tn: '', tk: '', tw: 0};
const STY_HB = {sh: null, vessels: [], far: [], near: [], raiders: [], glow: []};
const STY_MIL = {on: false, o: {xs: [], alpha: 0}};
const STY_LAB = {on: false, r: '', a: '', s: 0, e: 0, rw: 0, aw: 0, rn: '', rk: '', an: '', ak: '', hp: {x: 0, y: 0}};
// the slate picture's cache name, key and width, worked out again only when its text, ink or fonts change
const STY_SLM = {T: null, ink: -1, fk: -1, name: '', key: '', w: 0};
const STY_IRIS = {r: 250};

// While the page is hidden during a scene, the audio clock stops with the game clock (B.9 wiring). The context is
// resumed on return whether or not the scene is still playing (it may have been stopped while hidden). A context that
// refuses (interrupted or closing) rejects the promise; that refusal is caught here, not left unhandled (CD14).
document.addEventListener('visibilitychange', () => {
  STY.holdKey = null;                                 // a key or finger let go while the page was hidden sends no 'up'
  if (!A) return;
  if (document.hidden) {
    if (Story.active && !STY.paused) { STY.paused = true; const pr = A.suspend(); if (pr && pr.catch) pr.catch(() => {}); }
  } else styResume();
});
// The #sr-captions live region (w6b-7, contract note 16): the current caption and its honesty tag as text, written once
// as each caption comes up and cleared when the scene ends or stops; nothing happens when the page has no such element.
function stySr(text) {
  if (text === STY.srText) return;
  STY.srText = text;
  const el = document.getElementById('sr-captions');
  if (el) el.textContent = text;
}
function styResume() {
  if (STY.paused) { STY.paused = false; if (A) { const pr = A.resume(); if (pr && pr.catch) pr.catch(() => {}); } }
}

// ---------------------------------------------------------------------------------------------------------------------
// The director

const Story = {
  active: false, id: null, t: 0, len: 0, onDone: null, rate: 1, cadence: 1,
  scenes: (() => {
    const o = {};
    for (const id in STORY.scenes) { const sc = STORY.scenes[id]; o[id] = {len: sc.length, title: sc.title, skippable: sc.skippable !== false}; }
    return o;
  })(),

  shots(id) {
    const memo = this._shots || (this._shots = {});
    if (memo[id]) return memo[id];
    const sc = STORY.scenes[id], T = STORY_STAGE, out = sc ? JSON.parse(JSON.stringify(sc.shots)) : [];
    for (const s of out) {
      const z = T.zoom[s.id], zf = T.zoomFrom[s.id], cm = T.cam[s.id];
      if (s.cam && z) { s.cam.from.z *= z; s.cam.to.z *= z; }
      if (s.cam && zf) s.cam.from.z *= zf;
      if (s.cam && cm) {
        if (cm.from) Object.assign(s.cam.from, cm.from);
        if (cm.to) Object.assign(s.cam.to, cm.to);
        if (cm.at != null) s.cam.at = cm.at;
        if (cm.dur != null) s.cam.dur = cm.dur;
        if (cm.ease) s.cam.ease = cm.ease;
      }
      if (T.cut.includes(s.id)) s.cut = true;
      if (T.mix[s.id] != null) s.mix = JSON.parse(JSON.stringify(T.mix[s.id]));
      for (const a of s.acts || []) { const o = T.acts[s.id + ' ' + a.who + '.' + a.do]; if (o) Object.assign(a, JSON.parse(JSON.stringify(o))); }
    }
    return (memo[id] = out);
  },

  play(id, onDone) {
    const sc = STORY.scenes[id];
    // an unknown id leaves a playing scene alone (and never leaves 'story' mode without a scene)
    if (!sc) { if (!this.active && S.mode === 'story') S.mode = 'between'; if (onDone) onDone(); return; }
    if (this.active) styAbandon();
    hide();
    styReset();
    const r = +Settings.get('storyRate');
    this.rate = r >= .5 && r <= 2 ? r : 1;
    this.active = true; this.id = id; this.t = 0; this.len = sc.length; this.onDone = onDone || null;
    STY.rm = !!Settings.get('reducedMotion');
    STY.sc = sc; STY.id = id; STY.shots = this.shots(id); STY.clock0 = S.clock;
    STY.mixT0 = S.mixTarget;                              // put back when the scene ends (w6a-9)
    STY.pwEnd = STY.pwT = -1e9; STY.pwSi = -1; STY.pwW = null; STY.pwSh = null;
    STY.seen = !!store.get('armyoftwo.seenPrologue', false);
    STY.touch = touchUI();
    S.mode = 'story';
    styEnter(sc.enter || {});
    styTimeline();
    styFonts();
    styAudioStart();
    styShot(0);
    styRun(0, 0);
  },

  update(dt) {
    if (!this.active) return;
    if (STY.holdKey !== null && S.clock - STY.holdT0 >= STY_HOLD) { this.finish(true); return; }   // K1: held .6 s
    if ((view.s < .75) !== ((STY.fontKey & 4) !== 0) && styFontSet() && STY.shot) STY.caps = styCaps(STY.shot);   // ST7 resize
    const d = dt * this.rate;
    this.t = Math.min(this.len, this.t + d);
    styRun(d, dt);
    this.cadence = STY.shot !== null && STY.shot.grade === 'sepia' && !STY.seeking ? 2 : 1;   // PF13
    if (!STY.seeking && !STY.ff) styPrewarm();
    // N15 (ST3): the parchment plate stands only around the captions: it rises (.15 s, as quickly as a caption comes up)
    // just before a caption group and fades out (.4 s) once the group's last caption has gone, so no empty plate lingers
    // under a card or a long pause
    let want = 0;
    for (let i = 0, M = STY.capWin; i < M.length; i++) if (this.t >= M[i][0] && this.t <= M[i][1]) { want = 1; break; }
    if (!STY.seeking && STY.shot !== null) {               // w6b-7: the caption for screen readers, once as it comes up
      const st = this.t - STY.shot.t, C = STY.caps;
      for (let i = 0; i < C.length; i++) if (st >= C[i].from && st <= C[i].to) { if (C[i].sr !== STY.srText) stySr(C[i].sr); break; }
    }
    STY.plateA = want ? Math.min(1, STY.plateA + dt * 6.67) : Math.max(0, STY.plateA - dt * (STY.rm ? 6.67 : 2.5));
    if (A && !STY.bus) styAudioStart();
    styAudio();
    if (this.t >= this.len) this.finish(false);
  },

  camera() {
    if (!this.active) return null;
    const s = STY.shot; if (!s) return null;
    const o = STY.cam;
    if (!s.cam) { if (!STY_CARD[s.view]) return null; o.x = 640; o.y = 305; o.z = 1; return o; }
    return styCamAt(s, this.t - s.t, o, false);
  },

  // Hold-to-skip (controls-perf K1): a key or pointer 'down' starts (or restarts) a hold, its 'up', any 'cancel' or a
  // blur clears it, and update() ends the scene once it has been held STY_HOLD s. Escape skips at once. Kids pressing,
  // tapping or mashing never hold a press that long, so they never skip the history by accident.
  skip(key, phase = 'down', zone = null) {
    if (!this.active || !STY.sc || STY.sc.skippable === false || key == null) return;
    if (key !== 'pointer' && STY_MODKEYS.has(key)) return;
    if (phase === 'cancel' || key === 'blur') { STY.holdKey = null; return; }
    const lc = key === 'pointer' ? key : String(key).toLowerCase();
    if (phase === 'up') { if (STY.holdKey !== null && lc === STY.holdLc) STY.holdKey = null; return; }
    if (phase !== 'down') return;
    if (key === 'Escape') { this.finish(true); return; }
    if (STY.gameShot && (key === 'pointer' ? STY_PLAYZONES.has(zone) : STY_PLAYKEYS.has(lc))) return;
    STY.holdKey = key; STY.holdLc = lc; STY.holdT0 = S.clock;
  },

  stop() {
    if (this.active) styAbandon();
    this.cadence = 1; stySr('');
    if (S.mode === 'story') S.mode = 'between';
  },

  finish(skipped) {
    if (!this.active) return;
    // the prologue counts as seen when it ends, or when it is skipped once its last shot (the hand-off) has begun (ST16)
    const L = STY.shots, seen = this.id === 'prologue' && (!skipped || (L.length > 0 && this.t >= L[L.length - 1].t));
    if (skipped) styFastForward();
    styEndCam();
    styAudioEnd(!!skipped);
    styCleanup(!!skipped);
    if (seen) store.set('armyoftwo.seenPrologue', true);
    STY.holdKey = null; stySr('');
    this.active = false; STY.shot = null; this.cadence = 1;
    S.mode = 'between';
    const f = this.onDone; this.onDone = null;
    if (f) f();
  },

  seek(t) {
    STY.seeking = true;
    try {
      // stops when the scene ends or stops advancing (update() steps the story only while S.mode is 'story')
      let n = 0;
      while (this.active && S.mode === 'story' && this.t < t - 1e-9 && n++ < 200000) { const t0 = this.t; update(1 / 60); if (this.t <= t0) break; }
    } finally { STY.seeking = false; }
  },

  hides(name) {
    if (!this.active || S.mode !== 'story') return false;
    const s = STY.shot; if (!s) return false;
    const card = STY_CARD[s.view] === true;
    if (name === 'grade') return card || s.grade === 'sepia';
    if (name === 'particles' && card) return true;
    if (name === STY.unhide) return false;
    return STY.hide.has(name);
  },

  view() {
    if (!this.active) return 'world';
    const s = STY.shot;
    return s && s.view ? s.view : 'world';
  },

  drawView(c, P, t, view) {
    if (!this.active || S.mode !== 'story') return;
    c.save();
    if (view === 'map') styMap(c, t);
    else if (view === 'chapter') styChapter(c);
    else if (view === 'card1870') styCard70(c);
    c.restore();
  },

  drawLayer(c, P, t, band) {
    if (!this.active || S.mode !== 'story') return;
    if (band === 'point' || band === 'dune') styFigBand(c, P, t, band);
    else if (band === 'harbor') { if (STY_HB.sh && STY_HB.sh === STY.shot) styHarbor(c, P, t); }
    else if (band === 'ridge') { if (STY_MIL.on && STY_MIL.o.alpha > 0 && STY_MIL.o.xs.length) drawMilitia(c, P, t, STY_MIL.o); }
  },

  drawPost(c, P, t) {
    if (!this.active || S.mode !== 'story') return;
    const s = STY.shot; if (!s) return;
    const st = this.t - s.t;
    if (s.grade === 'sepia') { stySepia(c); if (STY_HB.sh === s) styFireTint(c); }
    if (s.fade) {
      const f = styFade(s.fade);
      if (st < f) { c.save(); c.globalAlpha = 1 - st / f; c.fillStyle = '#000'; c.fillRect(0, 0, W, HW_Y); c.restore(); }
    }
  },

  drawOverlay(c, t) {
    if (!this.active || S.mode !== 'story') return;
    const s = STY.shot; if (!s) return;
    const st = this.t - s.t;
    c.save();
    if (s.overlay === 'spyglass') styGlass(c, st);
    if (STY_LAB.on) styLabels(c);
    styBar(c, st);
    stySlate(c);
    styHint(c);
    c.restore();
  },

  beat(name, data) {}       // the pops for these moments are W4's (STORY.text.pops); a scene never starts from play
};

// ---------------------------------------------------------------------------------------------------------------------
// Scene start, timeline and shots

function styReset() {
  for (const f of STY_FIGS) { f.on = false; f.alpha = 1; f.hold = null; f.pose = f.rest = 'stand'; f.ph = 0; f.face = 1; f.view = 'front'; f.band = 'point'; f.playT0 = f.playT1 = -1; }
  STY_PROPS.on = false; STY_PROPS.alpha = 1; STY_PROPS.fife.on = STY_PROPS.drum.on = false;
  STY_PROPS.fife.x = GEO.BENCH.x; STY_PROPS.fife.y = GEO.BENCH.y; STY_PROPS.drum.x = GEO.DRUM.x; STY_PROPS.drum.y = GEO.DRUM.y;
  STY_MAP.lab = STY_MAP.route = STY_MAP.flames = 0;
  STY_CH.title = STY_CH.sub = ''; STY_CH.s = -1;
  STY_C70.show = STY_C70.ul = STY_C70.title = 0; STY_C70.line = STY_C70.text = '';
  STY_HB.sh = null; STY_HB.vessels = []; STY_HB.far = []; STY_HB.near = []; STY_HB.raiders = []; STY_HB.glow = [];
  STY_MIL.on = false; STY_MIL.o.alpha = 0; STY_MIL.o.xs = [];
  STY_LAB.on = false; STY_IRIS.r = 250;
  STY.orders = []; STY.gens = []; STY.loops = []; STY.unhide = null; STY.slate = null; STY.slateT0 = 0; STY.caps = [];
  STY.plateA = 0; STY.holdKey = null; STY.gameShot = false; STY.fleeing = 0; STY.hadFlee = false; STY.fired = false;
  STY.boomed = false; STY.gone = false; STY.door = false; STY.propsAt = null; STY.propsTaken = false; STY.si = -1; STY.shot = null;
}

// C.2: the scene's enter options.
function styEnter(e) {
  if (Array.isArray(e.boats)) S.boats = [];
  if (typeof e.fog === 'number') S.fog = e.fog;
  if (typeof e.meter === 'number') S.meter = e.meter;
  if (e.lamp === 0 || e.lamp === 1 || e.lamp === true || e.lamp === false) S.lamp = newLamp(!!e.lamp);
  if (e.schooners === 'fresh') S.schooners = newSchooners();
  if (e.warship) for (const k of STY_PLACE) if (e.warship[k] !== undefined) S.warship[k] = e.warship[k];
  if (e.ensureFleeing) {
    // only barges still out on the water and plainly seen count (ST15): one already back at the ship (p near 0), or
    // fading out, would leave E1 with no boats rowing away through its caption
    const q = e.ensureFleeing; let n = 0;
    for (const b of S.boats) if ((b.st === 'flee' || b.st === 'turn') && b.p >= .35 && b.alpha > .5) n++;
    for (const a of q.add || []) {
      if (n >= (q.min || 0)) break;
      const b = Object.assign(newBoat(a.lane | 0), {story: true, st: 'flee', alpha: 1, p: a.p != null ? a.p : .5, fear: 1});
      b.yaw = boatYaw(b); S.boats.push(b); n++;
    }
  }
  // the defeat camera's 'burnt' x (contract note 22): the midpoint of the burnt harbor ships' least and greatest x, or
  // 735 when none is burnt, so the frame holds every burning ship (styBurntX still clamps it to the camera's range)
  let x0 = 1e9, x1 = -1e9;
  for (const v of S.schooners) if (v.burnt) { if (v.x < x0) x0 = v.x; if (v.x > x1) x1 = v.x; }
  STY.burntMean = x1 >= x0 ? (x0 + x1) / 2 : 735;
}

// Every act and cue of the scene on one clock: start s = shot.t + at, end e = s + dur, sorted by start.
function styTimeline() {
  STY.acts = []; STY.cues = [];
  for (const sh of STY.shots) {
    for (const a of sh.acts || []) {
      const k = a.who + '.' + a.do, V = STY_VERBS[k] || null, s = sh.t + (a.at || 0);
      const dur = a.dur != null ? a.dur : V && V.dur || 0;
      STY.acts.push({a, sh, k, V, s, e: s + dur, st: 0, u: 0, r: null});
      if (k === 'props.place' && !STY.propsAt) STY.propsAt = a;
    }
    for (const c of sh.sfx || []) STY.cues.push({c, sh, s: sh.t + (c.at || 0), st: 0});
  }
  STY.acts.sort((p, q) => p.s - q.s);
  STY.cues.sort((p, q) => p.s - q.s);
  // the caption groups the plate stands for (ST3), [rise, end] on the scene clock: every caption window, merged with the
  // next one when the gap is under .85 s, so the plate never blinks between two captions. A group's plate starts to rise
  // .35 s before its first caption, but never before that caption's shot, so it arrives with the shot, not under a card.
  const W = [];
  for (const sh of STY.shots) for (const c of sh.captions || []) W.push([sh.t + c.from, sh.t + c.to, Math.max(sh.t, sh.t + c.from - .35)]);
  W.sort((p, q) => p[0] - q[0]);
  const M = STY.capWin = [];
  for (const w of W) { const m = M[M.length - 1]; if (m && w[0] - m[1] < .85) m[1] = Math.max(m[1], w[1]); else M.push([w[2], w[1]]); }
  // the last shot that shows each big cached picture, so its canvas is freed as soon as the scene is done with it
  const L = STY.lastUse = {};
  for (let i = 0; i < STY.shots.length; i++) {
    const sh = STY.shots[i];
    if (sh.view) L[sh.view] = i;
    for (const a of sh.acts || []) if (a.who === 'harbor') L.harbor = i;
  }
  // the bench by the keeper's house stands in the scenes at the point; the props wait there from the first present-day
  // shot of the prologue on (the fife and drum lie where the soldiers left them, N6)
  STY_PROPS.on = STY.id === 'prologue' || STY.id === 'epilogue';
  if (STY.propsAt) {
    const a = STY.propsAt;
    if (a.fife) { STY_PROPS.fife.x = a.fife.x; STY_PROPS.fife.y = a.fife.y; }
    if (a.drum) { STY_PROPS.drum.x = a.drum.x; STY_PROPS.drum.y = a.drum.y; }
  }
}

// The cache names each picture uses (all start with 'story', so styCleanup frees whatever is left at the end).
const STY_CACHES = {map: ['storymap'], chapter: ['storychapter'], card1870: ['storytable', 'storycard', 'storytitle'],
  harbor: ['storysmoke', 'storytint']};
function styShot(i) {
  const s = STY.shots[i]; STY.si = i; STY.shot = s;
  for (const v in STY.lastUse) if (STY.lastUse[v] === i - 1 && STY_CACHES[v]) {
    for (const n of STY_CACHES[v]) Art.cache.invalidate(n);
    if (v === 'harbor') styTintFree();
  }
  STY.hide = new Set(STORY.DEFAULT_HIDE.concat(s.hide || []));
  STY.unhide = null;
  // a slate carries on into the next shot when that shot repeats it, unless its look changes (ink on the paper cards,
  // light on a pill elsewhere): then it comes up afresh in the new look (P2's map slate under P3's sepia harbor)
  const ink = s.view === 'map' || s.view === 'chapter';
  if (s.slate && !(s.slate === STY.slate && s.t - STY.slateT0 < 4.5 && ink === STY.slateInk)) { STY.slate = s.slate; STY.slateT0 = s.t; STY.slateInk = ink; }
  STY.caps = styCaps(s);
  STY.gameShot = false;                                  // the shot asks the player to play (K1: no skip on play keys)
  for (const cp of s.captions || []) if (cp.voice === 'game') STY.gameShot = true;
  if (typeof s.mix === 'number') S.mix = s.mix; else if (s.mix && typeof s.mix === 'object') S.mix = s.mix.from;
  if (STY.propsAt && !STY_PROPS.fife.on && !STY_PROPS.drum.on && (s.view || 'world') === 'world' && s.grade !== 'sepia' && !STY.propsTaken) {
    STY_PROPS.fife.on = STY_PROPS.drum.on = true;
  }
  for (const x of STY.acts) if (x.sh === s && x.st === 0 && x.V && x.V.pre) x.V.pre(x);
}

// One step of the timeline at Story.t: shots, acts (begin, step with progress u, end), mix, actors and boats.
function styRun(d, dt) {
  const t = Story.t, A0 = STY.acts;
  while (STY.si + 1 < STY.shots.length && t >= STY.shots[STY.si + 1].t) styShot(STY.si + 1);
  for (let i = 0; i < A0.length; i++) {
    const x = A0[i];
    if (x.st === 2) continue;
    if (x.s > t) break;
    if (x.st === 0) { x.st = 1; if (x.V && x.V.b) x.V.b(x); }
    const u = x.e > x.s ? Math.min(1, (t - x.s) / (x.e - x.s)) : 1;
    x.u = u;
    if (x.V && x.V.s) x.V.s(x, u, d);
    if (u >= 1) { x.st = 2; if (x.V && x.V.e) x.V.e(x); }
  }
  const s = STY.shot;
  if (s && s.mix && typeof s.mix === 'object') S.mix = s.mix.from + (s.mix.to - s.mix.from) * clamp((t - s.t) / s.dur, 0, 1);
  else if (s && typeof s.mix === 'number') S.mix = s.mix;
  styWindows();
  styActors(t);
  styBoats(d, dt);
  styHarborStep(t, dt);
}
// art-spec 1.4 and N12: the keeper's house windows glow as dusk turns to night (mix 1.8 to 2).
function styWindows() { if (S.house) S.house.windows = clamp((S.mix - 1.8) / .2, 0, 1); }

// A skip: every act still to come runs to its end at once, so the game state is what the scene would have left.
function styFastForward() {
  STY.ff = true;
  for (const x of STY.acts) {
    if (x.st === 2) continue;
    if (x.st === 0) { x.st = 1; if (x.V && x.V.b) x.V.b(x); }
    x.u = 1;
    if (x.V && x.V.s) x.V.s(x, 1, 0);
    x.st = 2; if (x.V && x.V.e) x.V.e(x);
  }
  for (let i = STY.shots.length - 1; i >= 0; i--) {
    const m = STY.shots[i].mix;
    if (typeof m === 'number') { S.mix = m; break; }
    if (m && typeof m === 'object') { S.mix = m.to; break; }
  }
  styWindows();
  STY.ff = false;
}

// The scene's last framing becomes S.cam (a fresh object, so the gameplay camera eases from it).
function styEndCam() {
  const last = STY.shots[STY.shots.length - 1], o = STY.tmp;
  if (last && last.cam) styCamAt(last, 1e6, o, true);
  else if (last && STY_CARD[last.view]) { o.x = 640; o.y = 305; o.z = 1; }
  else { const c = S.cam || STY.cam; o.x = c.x; o.y = c.y; o.z = c.z; }
  S.cam = {x: o.x, y: o.y, z: o.z};
}

function styCleanup(skipped) {
  S.boats = S.boats.filter(b => !b.story && !(skipped && STY.hadFlee && (b.st === 'flee' || b.st === 'turn')));
  if (S.warship && S.warship.hoist) S.warship.hoist.length = 0;
  if (STY.gone) { S.warship.visible = false; S.warship.vx = 0; }
  if (STY.door) S.house.door = 0;
  STY_HB.sh = null; STY_MIL.on = false; STY_LAB.on = false; STY_PROPS.on = false;
  for (const f of STY_FIGS) f.on = false;
  S.mixTarget = STY.mixT0; STY.pwSh = null;                // S.mixTarget as it was before the scene (w6a-9)
  Art.cache.invalidate('story'); styTintFree();
}
function styTintFree() { const T = STY.tint; if (T) { for (const e of [T.cv, T.cv2, T.mA, T.mS]) e.width = e.height = 0; STY.tint = null; } }

function styAbandon() {
  const S0 = Story;
  STY.holdKey = null;
  styEndCam();
  styAudioEnd(true);
  styCleanup(false);
  S0.active = false; S0.onDone = null; S0.cadence = 1; STY.shot = null; stySr('');
}

// Prewarm before story cuts (w6a-9; AC7, PF7): build what the next shot shows before the cut, so a cut never shows a
// stale light state or spends a long frame building. Called from update(), never while seeking.
//   card view (map, chapter, the 1870s card): S.mixTarget names the next world shot's state, every frame, so main.js
//     prewarms it behind the card; in the last 1.5 s before a world shot the land inside that shot's first frame is
//     built (LandArt.prewarm);
//   world shot: the next shot's light states, unless this shot already sits on them (a whole-number mix: the steady
//     shots of the prologue and the epilogue); a shot mid-crossfade (the interludes) or a change of state (E4 -> E5)
//     prewarms every registered picture of the coming states, a little each frame, until all are built;
//   any shot, in its last 1.5 s: the next shot's harbor smoke, fire tint and slate, one picture a frame (P2 -> P3).
// The building runs once per frame: stepGame splits a slow frame into catch-up steps that come within a millisecond
// of each other, so a step that follows the last prewarm by under 1 ms and under .1 s of story time is skipped (a
// test loop that steps update() without frames still gets a call every .1 s). It never runs in a shot's first .25 s,
// which keeps it off the frames right after a cut.
function styPrewarm() {
  const i = STY.si, s = STY.shots[i], nx = STY.shots[i + 1];
  if (!s) return;
  const card = !!STY_CARD[s.view];
  if (STY.pwSi !== i) {                                   // the next world shot and its state, once per shot
    STY.pwSi = i; STY.pwW = null;
    for (let j = i + 1; j < STY.shots.length && card; j++) if (!STY_CARD[STY.shots[j].view]) { STY.pwW = STY.shots[j]; break; }
  }
  const w = STY.pwW, wm = w !== null ? styMixOf(w) : null;
  if (card) S.mixTarget = wm !== null ? wm : STY.mixT0;
  const now = performance.now();
  if ((now - STY.pwEnd < 1 && Story.t - STY.pwT < .1 && Story.t >= STY.pwT) || Story.t - s.t < .25) return;
  STY.pwT = Story.t;
  const late = nx !== undefined && nx.t - Story.t <= 1.5;
  if (card) {
    if (late && w === nx && !styPrewarmLand(nx, wm)) { STY.pwEnd = performance.now(); return; }
  } else if (nx) {
    const m = styMixOf(nx), st = typeof s.mix === 'number' && Math.round(s.mix) === s.mix ? s.mix : -1;
    if (m !== null) {
      const hi = Math.ceil(m), lo = Math.floor(m);
      if (hi !== st || lo !== st) { if (Art.cache.prewarm(hi, 1.5) && lo !== hi) Art.cache.prewarm(lo, .75); }
    }
  }
  if (late) styPrewarmNext(nx);
  STY.pwEnd = performance.now();
}
// A shot's light state at its start (its mix, or mix.from), or null when it keeps the light it finds ('keep', none).
function styMixOf(s) {
  const m = s.mix;
  return typeof m === 'number' ? m : m && typeof m === 'object' && typeof m.from === 'number' ? m.from : null;
}
// The last 1.5 s of a card view before the world shot nx: the land inside nx's first frame (w2a's LandArt.prewarm, 3 ms
// a frame); true once it is all built (or there is no LandArt.prewarm).
function styPrewarmLand(nx, m) {
  const c = nx.cam ? styCamAt(nx, 0, STY.pwCam, true) : null;
  if (!c || typeof LandArt === 'undefined' || !LandArt.prewarm) return true;
  const R = STY.pwRect, z = c.z || 1, state = Math.round(m === null ? S.mix : m);
  R.x0 = c.x - 640 / z; R.x1 = c.x + 640 / z; R.y0 = c.y - 305 / z; R.y1 = c.y + 305 / z;
  return LandArt.prewarm(z >= 1.15 ? 1 : 0, state, 3, R);
}
// The last 1.5 s of a shot: the next shot's harbor smoke (styHarbor's pictures), its fire tint when it is sepia
// (styFireTint's sprite) and its slate (stySlate's picture, in the look that shot gives it), one a frame, each flushed
// (getImageData) so the cut does not pay for rasterizing either.
function styPrewarmNext(nx) {
  if (STY.pwSh !== nx || STY.pwFk !== STY.fontKey) {    // worked out once per coming shot
    STY.pwSh = nx; STY.pwFk = STY.fontKey; STY.pwSlate = null; STY.pwHarbor = false;
    for (const a of nx.acts || []) if (a.who === 'harbor') STY.pwHarbor = true;
    if (nx.slate && !(nx.slate === STY.slate && nx.t - STY.slateT0 < 4.5 && STY.slateInk === (nx.view === 'map' || nx.view === 'chapter'))) {
      const T = nx.slate, ink = nx.view === 'map' || nx.view === 'chapter' ? 1 : 0;
      STY.pwSlate = {name: 'storyslate:' + T + ink, key: STY.fontKey + '|' + ink + T, w: Math.ceil(styMeasure(STY.F.slate, T)) + 32};
    }
  }
  let cv = null;
  if (STY.pwHarbor) {
    const k = Math.min(deviceScale() * 1.65, 2.5), w = 150 * k, h = 360 * k;
    if (!Art.cache.has('storysmoke0', 0, w, h)) cv = Art.cache.get('storysmoke0', 0, w, h, stySmokeDraw);
    else if (!Art.cache.has('storysmoke1', 1, w, h)) cv = Art.cache.get('storysmoke1', 1, w, h, stySmokeDraw);
    else if (nx.grade === 'sepia' && !Art.cache.has('storytintA', 0, 64, 64)) cv = Art.cache.get('storytintA', 0, 64, 64, styTintDrawA);
    else if (nx.grade === 'sepia' && !Art.cache.has('storytintS', 0, 64, 64)) cv = Art.cache.get('storytintS', 0, 64, 64, styTintDrawS);
  }
  const L = STY.pwSlate;
  if (cv === null && L !== null) {
    const k = deviceScale();
    if (!Art.cache.has(L.name, L.key, L.w * k, 44 * k)) cv = Art.cache.get(L.name, L.key, L.w * k, 44 * k, stySlateDraw);
  }
  if (cv !== null) cv.getContext('2d').getImageData(0, 0, 1, 1);
}

function styCamAt(s, st, o, still) {
  const c = s.cam, f = c.from, e = c.to, at = c.at || 0, dur = c.dur != null ? c.dur : s.dur;
  let u = dur > 0 ? (st - at) / dur : (st >= at ? 1 : 0);
  if (STY.rm) u = st >= at ? 1 : 0;                       // reduced motion: a cut to the end framing
  u = u < 0 ? 0 : u > 1 ? 1 : u;
  const k = styEase(c.ease, u), z0 = f.z || 1, z1 = e.z || 1, z = z0 * Math.pow(z1 / z0, k);
  const fx = f.x === 'burnt' ? styBurntX(z0) : f.x, ex = e.x === 'burnt' ? styBurntX(z1) : e.x;
  o.x = fx + (ex - fx) * k; o.y = f.y + (e.y - f.y) * k; o.z = z;
  if (c.shake && !STY.rm && !still) {                     // N7: the officer's hand, in screen px
    const a = (c.shake.amp || 5) / 5;
    o.x += a * (5 * Math.sin(STY_TAU * .4 * st) + 3 * Math.sin(STY_TAU * .7 * st + 1)) / z;
    o.y += a * 4 * Math.sin(STY_TAU * .5 * st + 2) / z;
  }
  return o;
}
function styBurntX(z) { const hx = 640 / z; return clamp(STY.burntMean, hx, 1280 - hx); }
function styEase(e, u) { return e === 'io' ? u * u * (3 - 2 * u) : e === 'out' ? 1 - (1 - u) * (1 - u) : e === 'in' ? u * u : u; }
// Progress 0..1 of a walk at a steady pace that slows evenly to a stop over its last b (0..1) of the time.
function styStopK(w, b) {
  if (b <= 0 || w < 1 - b) return w / (1 - b / 2);
  const q = w - 1 + b;
  return (1 - b + q - q * q / (2 * b)) / (1 - b / 2);
}
function styEaseD(e, u) { return e === 'io' ? 6 * u * (1 - u) : e === 'out' ? 2 * (1 - u) : e === 'in' ? 2 * u : 1; }
function styToward(v, to, step) { return v < to ? Math.min(to, v + step) : Math.max(to, v - step); }
// narrative 2.9: with reduced motion every fade is at most .15 s (caption timings stay as they are)
function styFade(d) { return STY.rm ? Math.min(d, .15) : d; }

// ---------------------------------------------------------------------------------------------------------------------
// The act verbs (C.1). Each is {dur (default), pre(x) at its shot's start, b(x) at its start, s(x, u, d) each step with
// progress u, e(x) at its end}; x = {a (the act), sh (its shot), s, e (scene times), r (scratch)}.

const STY_VERBS = {
  'map.labels': {s(x, u) { STY_MAP.lab = u; }},
  'map.route': {s(x, u) { STY_MAP.route = u; }},
  'map.flames': {s(x, u) { STY_MAP.flames = u; }},
  'chapter.title': {b(x) { STY_CH.title = x.a.title || x.a.text || ''; STY_CH.sub = x.a.sub || ''; STY_CH.s = x.s; }},
  'card1870.show': {s(x, u) { STY_C70.show = u; }},
  'card1870.underline': {b(x) { STY_C70.line = x.a.line || ''; }, s(x, u) { STY_C70.ul = u; }},
  'card1870.title': {b(x) {
    const T = STY_C70.text = x.a.text || '';
    STY_C70.tn = 'storytitle'; STY_C70.tk = T + '|' + STY.fontKey; STY_C70.tw = Math.ceil(styMeasure(STY.F.title, T)) + 48;
  }, s(x, u) { STY_C70.title = u; }},
  'harbor.vessels': {b(x) { styHarborVessels(x.a.list || [], x.sh); }},
  'harbor.raiders': {b(x) { styHarborRaiders(x.a.list || [], x.sh); }},

  'warship.place': {b(x) { const a = x.a, w = S.warship; for (const k of STY_PLACE) if (a[k] !== undefined) w[k] = a[k]; }},
  'warship.glide': {
    b(x) { x.r = {x0: S.warship.x}; },
    s(x, u) {
      const a = x.a, w = S.warship, dur = x.e - x.s, k = styEase(a.ease, u);
      w.x = x.r.x0 + (a.toX - x.r.x0) * k;
      w.vx = u < 1 && dur > 0 ? (a.toX - x.r.x0) * styEaseD(a.ease, u) / dur * Story.rate : 0;
    },
    e(x) { S.warship.x = x.a.toX; S.warship.vx = 0; }},
  'warship.furl': {b(x) { x.r = {s0: S.warship.sail}; }, s(x, u) { stySail(x, u); }},
  'warship.makeSail': {b(x) { x.r = {s0: S.warship.sail}; }, s(x, u) { stySail(x, u); }},
  'warship.anchor': {b(x) {
    const w = S.warship; w.cable = 1; w.vx = 0;
    if (STY.ff) return;
    const p = shipToWorld(w, GEO.SHIP_PTS.HAWSE.x, 0, STY.pt);
    for (let i = 0; i < 10; i++) {                      // seeded, so every playing of the scene splashes alike
      const h1 = hash(i * 3.1 + 1), h2 = hash(i * 3.1 + 2), h3 = hash(i * 3.1 + 3), h4 = hash(i * 3.1 + 4);
      S.parts.push({type: 'splash', x: p.x + (h1 * 6 - 3) * w.scale, y: w.y + 1, vx: (h2 * 52 - 26) * w.scale, vy: -(35 + h3 * 45) * w.scale,
        life: .7, max: .7, size: (1.2 + h4 * 1.4) * w.scale, c: '#eef3f1'});
    }
  }},
  'warship.weigh': {b(x) { x.r = {c0: S.warship.cable}; }, s(x, u) { S.warship.cable = x.r.c0 * (1 - u); }},
  'warship.aloft': {b(x) { x.r = {a0: S.warship.aloft}; }, s(x, u) { S.warship.aloft = lerp(x.r.a0, x.a.to != null ? x.a.to : 1, u); }},
  'warship.officer': {
    pre(x) { if (x.s > x.sh.t) S.warship.officer = Math.max(S.warship.officer, .5); },
    b(x) { x.r = {o0: Math.max(S.warship.officer, .5)}; },
    s(x, u) { S.warship.officer = lerp(x.r.o0, 1, styEase('io', u)); }},
  'warship.fireOne': {b(x) {
    if (!STY.ff && !STY.fired && S.warship.gun.t < 0) { S.warship.gun.t = 0; STY.fired = true; }
    // the boom comes boomDelay s later (N10); the data's own 'cannon' cue plays it, so add one only if it is missing
    const at = x.s + (x.a.boomDelay != null ? x.a.boomDelay : 5);
    if (!STY.cues.some(q => q.c.cue === 'cannon')) { STY.cues.push({c: {cue: 'cannon'}, sh: x.sh, s: at, st: 0}); STY.cues.sort((p, q) => p.s - q.s); }
  }},
  'warship.standOut': {
    b(x) { const w = S.warship; x.r = {x0: w.x, y0: w.y, s0: w.scale, a0: w.alpha}; },
    s(x, u) {
      const a = x.a, w = S.warship, r = x.r, k = u * u, dur = x.e - x.s;
      const tx = a.toX != null ? a.toX : r.x0, ty = a.toY != null ? a.toY : r.y0;
      w.x = lerp(r.x0, tx, k); w.y = lerp(r.y0, ty, k);
      w.scale = lerp(r.s0, a.toScale != null ? a.toScale : r.s0, k); w.alpha = lerp(r.a0, a.toAlpha != null ? a.toAlpha : r.a0, k);
      w.vx = u < 1 && dur > 0 ? (tx - r.x0) * 2 * u / dur * Story.rate : 0;
    },
    e(x) { S.warship.vx = 0; STY.gone = true; }},
  'warship.hoistOut': {dur: 1.4,
    b(x) {
      const dur = x.e - x.s; let hold = null;
      for (const y of STY.acts) if (y.sh === x.sh && y.k === 'boats.marinesBoard') hold = y;
      x.r = {dur, list: (x.a.boats || []).map(o => {
        const kind = o.kind || 'barge';
        return {lane: o.lane | 0, kind, delay: o.delay || 0, h: null, done: false, hold: hold && (!hold.a.kind || hold.a.kind === kind) ? hold : null};
      })};
      let end = x.s;
      for (const o of x.r.list) end = Math.max(end, x.s + o.delay + dur, o.hold ? o.hold.e : 0);
      x.e = end;
    },
    s(x) {
      const t = STY.ff ? Infinity : Story.t, r = x.r, H = S.warship.hoist;
      for (const o of r.list) {
        if (o.done) continue;
        const lt = r.dur > 0 ? (t - x.s - o.delay) / r.dur : 1;
        if (lt < 0) continue;
        if (!o.h) { o.h = {id: ++STY.hoistId, kind: o.kind, lane: o.lane, ph: 0}; if (o.hold) o.h.marines = o.hold.a.n || 3; H.push(o.h); }
        let ph = Math.min(1, lt);
        if (o.hold && t < o.hold.e && ph > .95) ph = .95;        // the marines file in (B.2)
        o.h.ph = ph;
        if (ph >= 1) { const i = H.indexOf(o.h); if (i >= 0) H.splice(i, 1); o.done = true; styHandOff(o); }
      }
    }},
  'boats.row': {b(x) {
    const a = x.a, od = {lanes: a.lanes || null, kind: a.kind || null, rate: a.rate || 0, max: a.max != null ? a.max : 1};
    STY.orders.push(od);
    for (const b of S.boats) if (b.story && b.st === 'demo' && b.wx == null) styOrder(od, b);
  }},
  'boats.marinesBoard': {dur: .8},
  'boats.flee': {
    b(x) { STY.fleeing++; STY.hadFlee = true; },
    s(x, u, d) { styFlee(x.a.rate != null ? x.a.rate : .06, d); },
    e(x) { STY.fleeing = Math.max(0, STY.fleeing - 1); }},
  'boats.fadeAtShip': {dur: 1.2,
    b(x) { const L = []; for (const b of S.boats) if (b.story || b.st === 'flee' || b.st === 'turn') L.push({b, a0: b.alpha}); x.r = L; },
    s(x, u) { for (const o of x.r) o.b.alpha = o.a0 * (1 - u); },
    e(x) { const gone = new Set(x.r.map(o => o.b)); S.boats = S.boats.filter(b => !gone.has(b)); }},

  'house.smoke': {b() { S.house.smoke = Math.max(S.house.smoke || 0, .8); }},
  'lamp.set': {b(x) { S.lamp = newLamp(!!x.a.on); }},
  'lamp.light': {dur: 1.25, s(x, u) {
    const n = x.a.flames || 5, gap = x.a.gap || .25, e = u * (x.e - x.s);
    if (u >= 1) { S.lamp.flames = n; return; }
    const k = Math.min(n, Math.floor(e / gap) + 1);
    S.lamp.flames = Math.min(n, k - 1 + Math.min(1, (e - (k - 1) * gap) / .1));
  }},
  'lamp.halo': {dur: 1.5, b(x) { x.r = {h0: S.lamp.halo || 0}; }, s(x, u) { S.lamp.halo = lerp(x.r.h0, x.a.to != null ? x.a.to : 1, u); }},
  'stars.fadeIn': {dur: 1.5, b(x) { x.r = {s0: S.stars == null ? 0 : S.stars}; }, s(x, u) { S.stars = lerp(x.r.s0, 1, u); }},
  'moon.rise': {dur: 5,
    pre(x) { const a = x.a; S.moon.x = a.x != null ? a.x : S.moon.x; S.moon.y = a.y0 != null ? a.y0 : S.moon.y; S.moon.a = 0; },
    s(x, u) { const a = x.a; if (a.x != null) S.moon.x = a.x; S.moon.y = lerp(a.y0, a.y1, u); S.moon.a = Math.min(1, u * 2.5); }},

  'sisters.place': {b(x) {
    const a = x.a;
    if (a.inside) { STY_R.on = STY_A.on = false; return; }
    styPlaceFig(STY_R, a.r, a, 'fife'); styPlaceFig(STY_A, a.a, a, 'drum');
  }},
  'rebecca.walk': {dur: 1, b(x) { styWalkB(x, STY_R); }, s(x, u, d) { styWalkS(x, STY_R, u, d); }, e(x) { styWalkE(x, STY_R); }},
  'abigail.walk': {dur: 1, b(x) { styWalkB(x, STY_A); }, s(x, u, d) { styWalkS(x, STY_A, u, d); }, e(x) { styWalkE(x, STY_A); }},
  'mother.place': {dur: .4,
    b(x) { const a = x.a, f = STY_M; f.on = true; f.x = a.x != null ? a.x : GEO.DOOR.x; f.y = a.y != null ? a.y : GEO.DOOR.y; f.alpha = 0; f.face = -1; f.pose = f.rest = 'stand'; f.view = 'front'; f.band = a.band || 'point'; },
    s(x, u) { STY_M.alpha = u; }},
  'sisters.turn': {b(x) { STY_R.face = STY_A.face = x.a.face < 0 ? -1 : 1; }},
  'rebecca.turn': {b(x) { STY_R.face = x.a.face < 0 ? -1 : 1; }},
  'rebecca.gesture': {dur: .6, b(x) { STY_R.pose = 'point'; }, e(x) { if (STY_R.pose === 'point') STY_R.pose = STY_R.rest; }},
  'rebecca.pickUp': {b(x) { styPickUp(x, STY_R); }},
  'abigail.pickUp': {b(x) { styPickUp(x, STY_A); }},
  'sisters.run': {dur: 2,
    b(x) { const to = x.a.to || {}; x.r = [styMoveRec(STY_R, to.r), styMoveRec(STY_A, to.a)]; for (const m of x.r) if (m) { m.f.pose = 'run'; m.f.view = 'side'; m.f.face = m.x1 >= m.x0 ? 1 : -1; } },
    s(x, u, d) { const k = u * .7 + .3 * styEase('io', u); for (const m of x.r) if (m) { m.f.x = lerp(m.x0, m.x1, k); m.f.y = lerp(m.y0, m.y1, k); m.f.ph = (m.f.ph + d * 2) % 1; } },
    e(x) { for (const m of x.r) if (m) { m.f.x = m.x1; m.f.y = m.y1; m.f.pose = m.f.rest = 'stand'; m.f.view = 'front'; m.f.ph = 0; } }},
  'sisters.crouch': {dur: .5,
    b() { for (const f of [STY_R, STY_A]) { f.pose = f.rest = 'crouch'; f.ph = 0; f.view = 'front'; } },
    s(x, u) { STY_R.ph = STY_A.ph = u; }},
  'sisters.stand': {dur: .8,
    b(x) { const dx = x.a.dx || 0; x.r = [STY_R, STY_A].map(f => ({f, x0: f.x, x1: f.x + dx})); },
    s(x, u, d) {
      // N5: they rise (for the act's rise seconds, else the first 30%), then walk out by dx (ST4): at a steady pace
      // while the cedar still hides them, slowing to a stop over its last stop seconds (else 40% of the walk), their
      // steps quicker the faster they go
      const T = x.e - x.s, r = T > 0 ? clamp((x.a.rise != null ? x.a.rise : .3 * T) / T, 0, .9) : 0;
      const b = T > 0 && x.a.stop != null ? clamp(x.a.stop / (T * (1 - r)), 0, 1) : .4;
      for (const m of x.r) {
        const f = m.f;
        if (u < r) { f.pose = 'stand'; f.ph = 0; continue; }
        const nx = lerp(m.x0, m.x1, styStopK((u - r) / (1 - r), b)), sp = d > 0 ? Math.abs(nx - f.x) / d : 0;
        f.x = nx; f.pose = u < 1 ? 'walk' : 'stand'; f.view = 'side';
        if (m.x1 !== m.x0) f.face = m.x1 > m.x0 ? 1 : -1;
        f.ph = (f.ph + d * clamp(.7 + sp / 22, .7, 1.6)) % 1;
      }
    },
    e(x) {
      const lower = STY.acts.some(y => y.sh === x.sh && y.k === 'rebecca.lowerFife' && y.st === 0);
      for (const m of x.r) { const f = m.f; f.x = m.x1; f.view = 'front'; f.ph = 0; f.pose = f.rest = f === STY_R && lower ? 'play' : 'stand'; }
    }},
  'rebecca.lowerFife': {dur: .6, b() { STY_R.pose = STY_R.rest = 'lower'; STY_R.ph = 0; }, s(x, u) { STY_R.ph = styEase('io', u); }},
  'sisters.fadeOut': {dur: .6,
    b(x) { x.r = [STY_R.alpha, STY_A.alpha, STY_M.alpha, STY_PROPS.alpha]; },
    s(x, u) { STY_R.alpha = x.r[0] * (1 - u); STY_A.alpha = x.r[1] * (1 - u); STY_M.alpha = x.r[2] * (1 - u); STY_PROPS.alpha = x.r[3] * (1 - u); },
    e() { STY_R.on = STY_A.on = STY_M.on = false; STY_PROPS.on = false; if (STY.door) S.house.door = 0; }},
  'sisters.label': {dur: 3.2, b(x) {
    STY_LAB.on = true; STY_LAB.r = x.a.r || ''; STY_LAB.a = x.a.a || ''; STY_LAB.s = x.s; STY_LAB.e = x.e;
    STY_LAB.rw = styMeasure(STY.F.label, STY_LAB.r) + 18; STY_LAB.aw = styMeasure(STY.F.label, STY_LAB.a) + 18;
    STY_LAB.rn = 'storytag:' + STY_LAB.r; STY_LAB.rk = STY.fontKey + '|' + STY_LAB.r;
    STY_LAB.an = 'storytag:' + STY_LAB.a; STY_LAB.ak = STY.fontKey + '|' + STY_LAB.a;
  }},
  'props.place': {b(x) {
    const a = x.a, P = STY_PROPS;
    if (a.fife) { P.fife.x = a.fife.x; P.fife.y = a.fife.y; P.fife.on = true; }
    if (a.drum) { P.drum.x = a.drum.x; P.drum.y = a.drum.y; P.drum.on = true; }
    P.on = true;
  }},

  'gameSisters.fadeIn': {dur: .8,
    pre(x) { if (x.s > x.sh.t) S.sisters.alpha = 0; },
    b(x) {
      const lane = x.a.lane != null ? x.a.lane | 0 : S.lane;
      S.lane = lane; S.sisX = LANES[lane]; S.sisV = 0; STY.unhide = 'gameSisters';
      x.r = {a0: STY.ff ? 0 : S.sisters.alpha};
    },
    s(x, u) { S.sisters.alpha = lerp(x.r.a0, 1, u); }},
  'gameSisters.fadeOut': {dur: .6, b(x) { x.r = {a0: S.sisters.alpha}; }, s(x, u) { S.sisters.alpha = x.r.a0 * (1 - u); }},
  'gameSisters.lower': {dur: .7, b(x) { x.r = {l0: S.sisters.lower || 0}; }, s(x, u) { S.sisters.lower = lerp(x.r.l0, 1, styEase('io', u)); }},
  'gameSisters.raise': {dur: .7, b(x) { x.r = {l0: S.sisters.lower || 0}; }, s(x, u) { S.sisters.lower = lerp(x.r.l0, 0, styEase('io', u)); }},
  'militia.ghosts': {dur: 3,
    b(x) {
      const a = x.a, o = STY_MIL.o, full = a.alpha != null ? a.alpha : 1;
      o.xs = a.xs ? a.xs.slice() : MILITIA.slice(0, Math.round(clamp(S.meter, 0, 100) / 100 * MILITIA.length));
      x.r = {a0: a.fade ? full : 0, a1: a.fade ? 0 : full};
      STY_MIL.on = true;
    },
    s(x, u) { STY_MIL.o.alpha = lerp(x.r.a0, x.r.a1, u); },
    e(x) { if (x.r.a1 <= 0) STY_MIL.on = false; }},
  'spyglass.iris': {b(x) { STY_IRIS.r = x.a.r || 250; }}
};

function stySail(x, u) {
  const w = S.warship;
  w.sail = lerp(x.r.s0, x.a.to != null ? x.a.to : 1, u);
  w.heel = 3 * clamp((w.sail - .6) / .4, 0, 1);
}
function styPlaceFig(f, p, a, inst) {
  if (!p) return;
  f.on = true; f.x = p.x; f.y = p.y; f.alpha = 1; f.face = -1; f.view = 'front'; f.band = a.band || 'point';
  f.pose = f.rest = a.pose || 'stand'; f.ph = f.pose === 'crouch' ? 1 : 0;
  if (a.inst) f.hold = inst;
}
function styMoveRec(f, p) { return p ? {f, x0: f.x, y0: f.y, x1: p.x, y1: p.y} : null; }
function styWalkB(x, f) {
  const a = x.a, from = a.from || {x: f.x, y: f.y}, to = a.to || from;
  const door = Math.abs(from.x - GEO.DOOR.x) < 3 && Math.abs(from.y - GEO.DOOR.y) < 3;
  x.r = {x0: from.x, y0: from.y, x1: to.x, y1: to.y, door};
  f.on = true; f.x = from.x; f.y = from.y; f.pose = 'walk'; f.view = 'side'; f.band = a.band || f.band || 'point';
  if (to.x !== from.x) f.face = to.x > from.x ? 1 : -1;
  if (door) { f.alpha = 0; if (!STY.ff) { S.house.door = 1; STY.door = true; } }
}
function styWalkS(x, f, u, d) {
  const r = x.r;
  f.x = lerp(r.x0, r.x1, u); f.y = lerp(r.y0, r.y1, u);
  f.ph = (f.ph + d * 1.1) % 1;                        // 2.2 steps a second (N5)
  if (r.door) f.alpha = Math.min(1, u * (x.e - x.s) / .2);
}
function styWalkE(x, f) { f.x = x.r.x1; f.y = x.r.y1; f.alpha = 1; f.pose = f.rest = f.hold ? 'carry' : 'stand'; f.view = 'front'; f.ph = 0; }
// N6: the prop leaves the ground for the sister's hands. A sound of hers later in the same shot (the try of the fife,
// the tap on the drum) gets a short 'play' pose around it.
function styPickUp(x, f) {
  const item = x.a.item || (f === STY_R ? 'fife' : 'drum');
  f.hold = item; f.pose = f.rest = 'carry';
  if (STY_PROPS[item]) STY_PROPS[item].on = false;
  STY.propsTaken = true;
  const want = item === 'fife' ? 'fifeNote' : 'snare';
  for (const c of x.sh.sfx || []) {
    const s = x.sh.t + (c.at || 0);
    if (c.cue === want && s > x.s) { f.playT0 = s - .12; f.playT1 = s + (c.dur || .25) + .2; break; }
  }
}
function styActors(t) {
  for (let i = 0; i < STY_FIGS.length; i++) {
    const f = STY_FIGS[i];
    if (!f.on || f.playT0 < 0) continue;
    if (t >= f.playT0 && t < f.playT1) { if (f.pose === 'carry') f.pose = 'play'; }
    else if (t >= f.playT1) { if (f.pose === 'play') f.pose = f.rest; f.playT0 = f.playT1 = -1; }
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// Boats (N18, B.2): story boats never land or score; the game's own boat update does not run in a scene.

function styHandOff(o) {
  const b = Object.assign(newBoat(o.lane, o.kind), {story: true, st: 'demo', alpha: 1, row: 0, p: 0});
  if (o.kind === 'launch' || o.hold) b.crew = {marines: o.hold ? o.hold.a.n || 3 : 3, lieutenant: true, cox: true, gun: o.kind === 'launch'};
  for (const od of STY.orders) styOrder(od, b);
  b.yaw = boatYaw(b);
  S.boats.push(b);
}
function styOrder(od, b) {
  if (od.lanes && od.lanes.indexOf(b.lane) < 0) return;
  if (od.kind && od.kind !== (b.kind || 'barge')) return;
  b.rowRate = od.rate; b.rowMax = od.max; b.row = od.rate > 0 ? 1 : 0;
}
function styFlee(rate, d) {
  const L = S.boats;
  for (let i = L.length - 1; i >= 0; i--) {
    const b = L[i];
    if (b.st === 'turn') b.st = 'flee';
    if (b.st !== 'flee') continue;
    b.p -= rate * d;
    if (b.p <= .05) b.alpha = Math.max(0, b.alpha - d * 2.5);
    if (b.alpha <= 0) L.splice(i, 1);
  }
}
function styBoats(d, dt) {
  const L = S.boats;
  for (let i = L.length - 1; i >= 0; i--) {
    const b = L[i];
    b.t = (b.t || 0) + dt;
    if (b.story && b.st === 'demo') { if (b.rowRate > 0 && b.p < b.rowMax) b.p = Math.min(b.rowMax, b.p + b.rowRate * d); }
    else if ((b.st === 'flee' || b.st === 'turn') && !STY.fleeing) {
      // kept fleeing boats go on fleeing as they did in play (game.js), when no boats.flee act drives them
      if (b.st === 'turn') b.st = 'flee';
      b.p -= d / 7;
      if (b.p < .12) b.alpha = Math.max(0, b.p / .12);
      if (b.p <= .01) { L.splice(i, 1); continue; }
    }
    if (b.wx == null) { const y = boatYaw(b); b.yaw = b.st === 'flee' ? styToward(b.yaw || 0, y, 225 * dt) : y; }
  }
}

// The June harbor (N17): ten vessels on the beach line, nine burning and one towed off, and three raiders. The near
// ones float at STY_JUNE_Y, the same waterline as S.schooners (y 474 after w4-5), so they ride in the water, not on
// the sand (AC11); the far ones stay at 466.
const STY_JUNE_Y = 474;
function styHarborVessels(list, sh) {
  const H = STY_HB;
  H.sh = sh;
  H.vessels = list.map((v, i) => {
    const far = !!v.far, burn = v.burn || 0, y = far ? 466 : STY_JUNE_Y;
    return {x: v.x, y, x0: v.x, y0: y, dx: 0, dy: 0, kind: v.kind || 'schooner',
      scale: far ? .55 : 1, face: v.face || (i % 3 === 1 ? -1 : 1), burn, flames: burn > 0, burnt: false,
      towed: !!v.towed, furled: true, bob: (i * 1.7) % 6.28, far, sway: i * 1.3, smk: i % 2, hk: .86 + .24 * hash(i + .5)};
  });
  H.far = H.vessels.filter(v => v.far);
  H.near = H.vessels.filter(v => !v.far);
  // the glow of the fires, in four clusters (drawFireGlow makes two gradients an entry)
  const near = H.near.filter(v => v.burn > 0), far = H.far.filter(v => v.burn > 0), G = [];
  const group = (vs, y, sc) => { if (!vs.length) return; let sx = 0; for (const v of vs) sx += v.x; G.push({x: sx / vs.length, y, burn: 1, scale: sc, lane: -1}); };
  group(near.filter(v => v.x < 600), STY_JUNE_Y - 2, 1.15); group(near.filter(v => v.x >= 600 && v.x < 1000), STY_JUNE_Y - 2, 1.15);
  group(near.filter(v => v.x >= 1000), STY_JUNE_Y, .85); group(far, 466, .75);
  H.glow = G;
}
function styHarborRaiders(list, sh) {
  const H = STY_HB;
  H.sh = sh;
  H.raiders = list.map(r => {
    const b = Object.assign(newBoat(0, 'barge'), {story: true, st: 'demo', wx: r.x, wy: r.y, ws: .55, yaw: (r.face < 0 ? -1 : 1) * 90,
      row: 1, alpha: 1, crew: {marines: 2, lieutenant: true, cox: true}});
    b.x0 = r.x; b.y0 = r.y; b.dx = r.drift ? r.drift.dx || 0 : 0; b.dy = r.drift ? r.drift.dy || 0 : 0; b.towV = null;
    if (r.towing != null) {
      let v = null;
      for (const q of H.vessels) if (!v || Math.abs(q.x0 - r.towing) < Math.abs(v.x0 - r.towing)) v = q;
      // a towed vessel follows bow first: she turns her bow (on the left at face 1, art-spec 1.10) to the boat
      if (v) { b.towV = v; v.dx = b.dx; v.dy = b.dy; v.face = r.x > v.x0 ? -1 : 1; b.tow = {x: 0, y: 0}; styTowPt(b); }
    }
    return b;
  });
}
// The tow line's far end: the towed vessel's stem head (half her hull length, art-spec 1.10, from her center).
const STY_HALF = {sloop: 50, schooner: 59, chebacco: 40};
function styTowPt(b) { const v = b.towV; b.tow.x = v.x - v.face * (STY_HALF[v.kind] || 50) * v.scale; b.tow.y = v.y - 8 * v.scale; }
function styHarborStep(t, dt) {
  const H = STY_HB;
  if (!H.sh || H.sh !== STY.shot) return;
  const u = clamp((t - H.sh.t) / H.sh.dur, 0, 1), V = H.vessels, R = H.raiders;
  for (let i = 0; i < V.length; i++) { const v = V[i]; if (v.dx || v.dy) { v.x = v.x0 + v.dx * u; v.y = v.y0 + v.dy * u; } }
  for (let i = 0; i < R.length; i++) {
    const b = R[i];
    b.wx = b.x0 + b.dx * u; b.wy = b.y0 + b.dy * u; b.t = (b.t || 0) + dt;
    if (b.towV) styTowPt(b);
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// Fonts and captions

function styFont(style, px, sc) {
  return (sc && !STY.fellSC ? 'small-caps ' : '') + (style ? style + ' ' : '') + px + 'px ' + (sc ? STY.scf : STY.serif);
}
// At play(): IM Fell English joins the stack only if both its roman and italic faces have loaded (a face still loading
// would swap in mid-scene), its small caps face only if loaded. fontKey (0-7) keys the cached text pictures: bit 0 IM
// Fell, bit 1 its small caps, bit 2 a phone-sized view (view.s < .75), where the honesty tags and the skip hint are
// 1.25 times larger (ST7). A resize mid-scene changes only bit 2 (styFontSet from update()), never the typeface.
function styFonts() {
  let ro = false, it = false, sc = false;
  try {
    document.fonts.forEach(f => {
      if (f.status !== 'loaded') return;
      const n = f.family.replace(/["']/g, '');
      if (n === 'IM Fell English') { if (f.style === 'italic') it = true; else ro = true; } else if (n === 'IM Fell English SC') sc = true;
    });
  } catch (e) {}
  STY.fellKey = (ro && it ? 1 : 0) + (sc ? 2 : 0);
  styFontSet();
}
// The fonts for fontKey = fellKey + 4 when the view is phone-sized; false when the key has not changed.
function styFontSet() {
  const small = view.s < .75, key = STY.fellKey + (small ? 4 : 0);
  if (key === STY.fontKey) return false;
  const fell = (STY.fellKey & 1) !== 0, sc = (STY.fellKey & 2) !== 0, ts = small ? 1.25 : 1;
  STY.fontKey = key; STY.fellSC = sc;
  STY.serif = fell ? '"IM Fell English", ' + STY_SYS : STY_SYS;
  STY.scf = sc ? '"IM Fell English SC", ' + STY.serif : STY.serif;
  const F = STY.F;
  // ST7: the honesty tags 16 px (small caps) and the skip hint 18 px, read at a glance (1.25 times on a phone)
  F.tag = styFont('', 16 * ts, true); F.slate = styFont('italic', 20, false); F.hint = styFont('italic', 18 * ts, false);
  F.label = styFont('', 16, false); F.ch1 = styFont('', 64, false); F.ch2 = styFont('italic', 28, false);
  F.title = styFont('italic', 44, false); F.bay = styFont('italic', 30, false); F.small = styFont('italic', 13, false);
  F.compass = styFont('', 16, false); F.card34 = styFont('', 34, true);
  F.lab = STY_MAPLABELS.map(L => styFont(L[2] ? 'italic' : '', L[1], false));
  // 'Massachusetts Bay', letter-spaced by 4 px: each letter's x, centered on (1030, 200)
  const g = styMC(); g.font = F.bay; let w = 0; const xs = [];
  for (const ch of STY_BAY) { xs.push(w); w += g.measureText(ch).width + 4; }
  w -= 4; F.bayX = xs.map(x => 1030 - w / 2 + x); F.bayW = w;
  g.font = F.card34; STY_C70.lineW = g.measureText('AMERICAN ARMY OF TWO').width;
  return true;
}
function styMC() { if (!STY.mc) STY.mc = document.createElement('canvas').getContext('2d'); return STY.mc; }
function styMeasure(font, text) { const g = styMC(); g.font = font; return g.measureText(text).width; }
// Wraps at maxW: one line if it fits, else the most even two lines (a break after punctuation preferred), else greedy.
function styWrap(text, font, maxW) {
  const g = styMC(); g.font = font;
  if (g.measureText(text).width <= maxW) return [text];
  const w = text.split(' ');
  let best = null, score = Infinity;
  for (let i = 1; i < w.length; i++) {
    const a = w.slice(0, i).join(' '), b = w.slice(i).join(' '), m = Math.max(g.measureText(a).width, g.measureText(b).width);
    if (m > maxW) continue;
    const sc = m - (/[,.;:!?]$/.test(a) ? 70 : 0);
    if (sc < score) { score = sc; best = [a, b]; }
  }
  if (best) return best;
  const lines = []; let line = '';
  for (const x of w) { const tr = line ? line + ' ' + x : x; if (line && g.measureText(tr).width > maxW) { lines.push(line); line = x; } else line = tr; }
  if (line) lines.push(line);
  return lines;
}
// N15: each caption of a shot, wrapped once, with its voice and tag, and its fades (w6a-1, ST1). The data sizes each
// window [from, to] for STY_WPS words a second, so the caption stands fully up through all of it, with its fades in the
// pads around it (never past its shot, nor into a neighbour's half of a gap): it fades in over the first half of the pad
// before it and is fully up from then on (at most .15 s early), and it fades out over the pad after it. Only where a pad
// is too short for a fade, the fade takes spare time inside the window, beyond words / STY_WPS + STY_CAPM. p0..p1 is
// the full-opacity span, r0 the fade-in start, f1 the fade-out end (shot time).
function styCaps(s) {
  const out = [], L = s.captions || [], fd = styFade(.25), dur = s.dur || 0;
  for (let j = 0; j < L.length; j++) {
    const cp = L[j], pv = L[j - 1], nx = L[j + 1];
    const v = STY_VOICE[cp.voice] || STY_VOICE.narrator;
    let text = cp.text || '';
    if (cp.voice === 'rebecca' && !/[“"]/.test(text)) text = '“' + text + '”';       // N15: in curly quotes
    text = text.replace(/([“‘])(?=[“‘])|([’”])(?=[’”])/g, '$1$2\u200a');                  // a hair space between nested quotes
    if (v.flourish) text = v.flourish + '  ' + text + '  ' + v.flourish;
    let px = v.px, font = styFont(v.style, px, v.sc), lines = styWrap(text, font, 930);
    while (lines.length > 2 && px > 19) { px--; font = styFont(v.style, px, v.sc); lines = styWrap(text, font, 930); }
    const tag = cp.tag || null;
    const lo = Math.max(0, pv ? (cp.from - pv.to) / 2 : cp.from), hi = Math.max(0, nx ? (nx.from - cp.to) / 2 : dur - cp.to);
    const fiOut = Math.min(fd, lo, Math.max(lo / 2, .067)), lead = Math.min(lo - fiOut, .15), foOut = Math.min(fd, hi);
    const spare = (cp.to - cp.from) + lead - (cp.text || '').split(/\s+/).length / STY_WPS - STY_CAPM;
    const short = (fiOut < .067 ? 1 : 0) + (foOut < .067 ? 1 : 0), inside = short ? Math.max(0, spare / short) : 0;
    const fiIn = fiOut < .067 ? Math.min(fd - fiOut, inside) : 0, foIn = foOut < .067 ? Math.min(fd - foOut, inside) : 0;
    out.push({from: cp.from, to: cp.to, lines, font, px, color: v.color, tag, tagW: tag ? styMeasure(STY.F.tag, tag) + 22 : 0,
      fill: STY_TAGFILL[tag] || '#1d2f4f', gold: tag === STORY.TAGS.QUOTE, sr: (cp.text || '') + (tag ? ' (' + tag + ')' : ''),
      r0: cp.from - lead - fiOut, p0: cp.from - lead + fiIn, p1: cp.to - foIn, f1: cp.to + foOut});
  }
  return out;
}
// A caption's own opacity at shot time st (0 outside r0..f1); styBar multiplies it by the plate's.
function styCapAlpha(cp, st) {
  if (st < cp.r0 || st > cp.f1) return 0;
  if (st < cp.p0) return cp.p0 > cp.r0 ? (st - cp.r0) / (cp.p0 - cp.r0) : 0;
  if (st > cp.p1) return cp.f1 > cp.p1 ? (cp.f1 - st) / (cp.f1 - cp.p1) : 0;
  return 1;
}

// ---------------------------------------------------------------------------------------------------------------------
// Drawing: world bands

// The point plane (y 446-456): the small sisters, the mother, the bench, the fife and the drum, sorted by feet y (B.5.2).
function styFigBand(c, P, t, band) {
  const L = STY_PT; L.length = 0;
  for (let i = 0; i < STY_FIGS.length; i++) { const f = STY_FIGS[i]; if (f.on && f.alpha > 0 && f.band === band) L.push(f); }
  const pr = STY_PROPS;
  if (band === 'point' && pr.on && pr.alpha > 0) { L.push(pr.bench); if (pr.fife.on) L.push(pr.fife); if (pr.drum.on) L.push(pr.drum); }
  if (!L.length) return;
  for (let i = 1; i < L.length; i++) { const e = L[i]; let j = i - 1; while (j >= 0 && L[j].y > e.y) { L[j + 1] = L[j]; j--; } L[j + 1] = e; }
  for (let i = 0; i < L.length; i++) {
    const e = L[i];
    if (e.k === 'fig') { drawFigure(c, P, t, e); continue; }
    const a = pr.alpha;
    if (a < 1) { c.save(); c.globalAlpha *= a; }
    if (e.k === 'bench') drawBench(c, P, e.x, e.y);
    // the fife lies on the seat (AC5): drawBench's seat top is y - 2.024 at GEO.BENCH, less about half the fife's line
    else if (e.k === 'fife') drawFife(c, P, e.x, e.y - 2.32, 4.2, .04);
    else drawDrum(c, P, e.x, e.y);
    if (a < 1) c.restore();
  }
}

function styHarbor(c, P, t) {
  const H = STY_HB, k = Math.min(deviceScale() * 1.65, 2.5), F = H.far, N = H.near, R = H.raiders;
  const s0 = Art.cache.get('storysmoke0', 0, 150 * k, 360 * k, stySmokeDraw), s1 = Art.cache.get('storysmoke1', 1, 150 * k, 360 * k, stySmokeDraw);
  styHarborSmoke(c, s0, s1, F, t);
  for (let i = 0; i < F.length; i++) drawHarborVessel(c, P, t, F[i]);
  for (let i = 0; i < R.length; i++) drawBoat(c, P, t, R[i]);
  styHarborSmoke(c, s0, s1, N, t);
  for (let i = 0; i < N.length; i++) drawHarborVessel(c, P, t, N[i]);
  if (H.glow.length) drawFireGlow(c, t, H.glow);
}
// N17: a dark column of smoke over each burning vessel, rising high past the horizon, leaning downwind and swaying a
// little; two variants and a height of .86-1.1 per vessel, so no two columns match.
function styHarborSmoke(c, s0, s1, list, t) {
  const ga = c.globalAlpha;
  for (let i = 0; i < list.length; i++) {
    const v = list[i];
    if (!(v.burn > 0)) continue;
    const s = v.scale, q = s * v.hk, sw = STY.rm ? 0 : Math.sin(t * .5 + v.sway) * 2.5 * s;
    c.globalAlpha = ga * .9 * v.burn;
    c.drawImage(v.smk ? s1 : s0, v.x - 40 * q + sw, v.y - 12 * s - 350 * q, 150 * q, 360 * q);
  }
  c.globalAlpha = ga;
}
// The smoke sprite, 150 x 360 world units, its foot at (40, 350): soft puffs that widen, pale and thin away to nothing
// as they rise 300 units, bending to the right (the light westerly of art-spec 1.6), from #3A3028 at the fire to
// #6E655C aloft (art-spec 1.10), with a paler rim on the upwind side for volume. Every puff stays inside the canvas.
function stySmokeDraw(g, w, h, key) {
  g.scale(w / 150, h / 360);
  const rnd = Art.rng(key ? 977 : 612), N = 34;
  for (let pass = 0; pass < 2; pass++) {
    for (let i = 0; i < N; i++) {
      const f = i / (N - 1), r = 6 + f * 28 + rnd() * 4;
      const x = clamp(40 + f * 6 + f * f * 62 + (rnd() - .5) * (4 + f * 12) - pass * (3 + f * 5), r + 1, 149 - r);
      const y = Math.max(r + 1, 344 - f * 300 - pass * 3 + (rnd() - .5) * 6);
      const a = pass ? .09 * (1 - f) : (.62 * Math.pow(1 - f, 1.1) + .04) * (f > .8 ? (1 - f) / .2 : 1);
      const col = pass ? '150,138,124' : Math.round(58 + 52 * f) + ',' + Math.round(48 + 53 * f) + ',' + Math.round(40 + 52 * f);
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, 'rgba(' + col + ',' + a.toFixed(3) + ')'); gr.addColorStop(.55, 'rgba(' + col + ',' + (a * .6).toFixed(3) + ')');
      gr.addColorStop(1, 'rgba(' + col + ',0)');
      g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, STY_TAU); g.fill();
    }
  }
}

// ---------------------------------------------------------------------------------------------------------------------
// Drawing: card views (world units, inside the camera)

// The map is drawn at its closest zoom (P2 ends at 1.15), capped near 4.5 megapixels, and freed after P2 (styShot).
function styMap(c, t) {
  const k = Math.min(deviceScale() * 1.16, 2.4);
  c.drawImage(Art.cache.get('storymap', STY.fontKey, 1280 * k, 610 * k, styMapDraw), 0, 0, 1280, 610);
  if (STY_MAP.route > 0) styRoute(c, STY_MAP.route);
  if (STY_MAP.flames > 0) styMapFlames(c, t, STY_MAP.flames);
  if (STY_MAP.lab > 0) {
    c.globalAlpha = styEase('io', STY_MAP.lab);
    c.drawImage(Art.cache.get('storymaplab', STY.fontKey, 690 * k, 320 * k, styMapLabelDraw), 520, 160, 690, 320);
    c.globalAlpha = 1;
  }
}
// The place names, drawn once into a picture of the map area (520, 160)-(1210, 480) that fades in as one.
function styMapLabelDraw(g, w) {
  const F = STY.F;
  g.setTransform(w / 690, 0, 0, w / 690, -520 * w / 690, -160 * w / 690);
  g.fillStyle = '#3b2a1a'; g.textBaseline = 'alphabetic';
  g.font = F.bay; g.textAlign = 'left';
  for (let i = 0; i < STY_BAY.length; i++) if (STY_BAY[i] !== ' ') g.fillText(STY_BAY[i], F.bayX[i], 200);
  for (let i = 0; i < STY_MAPLABELS.length; i++) {
    const L = STY_MAPLABELS[i];
    g.font = F.lab[i]; g.textAlign = L[5]; g.fillText(L[0], L[3], L[4]);
  }
}
// The June route (N1): a dashed red line drawn out to its leading end, three boat marks riding it.
function styRoute(c, u) {
  const R = STY_ROUTE, G = styGeom(), d = G.routeLen * u;
  c.beginPath(); c.moveTo(R[0], R[1]);
  let left = d, i = 0;
  for (; i < R.length - 2; i += 2) {
    const sl = G.routeSeg[i / 2];
    if (left <= sl) { const f = left / sl; c.lineTo(R[i] + (R[i + 2] - R[i]) * f, R[i + 1] + (R[i + 3] - R[i + 1]) * f); break; }
    c.lineTo(R[i + 2], R[i + 3]); left -= sl;
  }
  c.setLineDash(STY_DASH); c.lineCap = 'butt'; c.lineJoin = 'round'; c.strokeStyle = '#9e2a2b'; c.lineWidth = 3; c.stroke();
  c.setLineDash(STY_SOLID);
  c.fillStyle = '#2a1a0e';
  for (let b = 0; b < 3; b++) {
    const db = d - b * 40; if (db < 0) break;
    styAlong(db, STY.pt);
    c.beginPath(); c.ellipse(STY.pt.x, STY.pt.y, 3.5, 1.5, STY.pt.a, 0, STY_TAU); c.fill();
  }
}
function styAlong(d, o) {
  const R = STY_ROUTE, G = styGeom();
  let left = d;
  for (let i = 0; i < R.length - 2; i += 2) {
    const sl = G.routeSeg[i / 2];
    if (left <= sl || i === R.length - 4) {
      const f = Math.min(1, left / sl); o.x = R[i] + (R[i + 2] - R[i]) * f; o.y = R[i + 1] + (R[i + 3] - R[i + 1]) * f;
      o.a = Math.atan2(R[i + 3] - R[i + 1], R[i + 2] - R[i]); return o;
    }
    left -= sl;
  }
  return o;
}
// Three flame marks bloom at the end of the route, flickering by ±10% at 6-9 Hz (none with reduced motion).
function styMapFlames(c, t, u) {
  for (let i = 0; i < 3; i++) {
    const x = STY_FLAMEPTS[i * 2], y = STY_FLAMEPTS[i * 2 + 1];
    const b = clamp(u * 1.6 - i * .25, 0, 1); if (b <= 0) continue;
    const grow = b < 1 ? 1 - Math.pow(1 - b, 3) * (1 - 1.7 * b) : 1;          // a little overshoot as it blooms
    const fl = STY.rm ? 1 : 1 + .1 * Math.sin(t * STY_TAU * (6 + i * 1.4) + i * 2.1);
    styTear(c, x, y, grow * fl, '#c2452d');
    styTear(c, x, y, grow * fl * .55, '#e8a33a');
  }
}
function styTear(c, x, y, s, col) {
  c.beginPath(); c.moveTo(x, y - 10 * s);
  c.bezierCurveTo(x + 4.2 * s, y - 5 * s, x + 3.4 * s, y, x, y);
  c.bezierCurveTo(x - 3.4 * s, y, x - 4.2 * s, y - 5 * s, x, y - 10 * s);
  c.fillStyle = col; c.fill();
}

// Static geometry, built once: the wobbly coast, its water-side normals, the route lengths, fibers, grain.
function styGeom() {
  if (STY.geom) return STY.geom;
  const P = STY_COAST, rnd = Art.rng(1814), pts = [];
  for (let i = 0; i < P.length - 2; i += 2) {
    const x0 = P[i], y0 = P[i + 1], x1 = P[i + 2], y1 = P[i + 3], L = Math.hypot(x1 - x0, y1 - y0), n = Math.max(1, Math.round(L / 12));
    const nx = (y1 - y0) / L, ny = -(x1 - x0) / L;
    for (let j = 0; j < n; j++) { const f = j / n, wob = i === 0 && j === 0 ? 0 : (rnd() * 2 - 1) * 1.5; pts.push(x0 + (x1 - x0) * f + nx * wob, y0 + (y1 - y0) * f + ny * wob); }
  }
  pts.push(P[P.length - 2], P[P.length - 1]);
  const nrm = [];
  for (let i = 0; i < pts.length; i += 2) {
    const a = Math.max(0, i - 2), b = Math.min(pts.length - 2, i + 2), dx = pts[b] - pts[a], dy = pts[b + 1] - pts[a + 1], L = Math.hypot(dx, dy) || 1;
    nrm.push(dy / L, -dx / L);
  }
  const R = STY_ROUTE, seg = []; let len = 0;
  for (let i = 0; i < R.length - 2; i += 2) { const l = Math.hypot(R[i + 2] - R[i], R[i + 3] - R[i + 1]); seg.push(l); len += l; }
  const fib = new Path2D(), fr = Art.rng(77);
  for (let i = 0; i < 60; i++) { const x = 20 + fr() * 1240, y = 20 + fr() * 570, a = fr() * Math.PI, l = 6 + fr() * 22; fib.moveTo(x, y); fib.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); }
  const grain = new Path2D(), gl = new Path2D(), gr = Art.rng(1876);
  for (let i = 0; i < 46; i++) {
    const y0 = 8 + i * 13.2 + gr() * 6, amp = 1 + gr() * 2.5, ph = gr() * 6, P2 = gr() < .5 ? grain : gl;
    P2.moveTo(0, y0);
    for (let x = 0; x <= 1280; x += 40) P2.lineTo(x, y0 + Math.sin(x * .006 + ph) * amp + Math.sin(x * .021 + ph * 2) * amp * .4);
  }
  return (STY.geom = {pts, nrm, routeSeg: seg, routeLen: len, fib, grain, grain2: gl});
}

function styLandPath(g) {
  const G = styGeom(), p = G.pts;
  g.moveTo(18, 18);
  for (let i = 0; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]);
  g.lineTo(18, 592); g.closePath();
}
function styInLand(x, y) {
  const P = STY_LANDPOLY; let ins = false;
  for (let i = 0, j = P.length - 2; i < P.length; j = i, i += 2) {
    const xi = P[i], yi = P[i + 1], xj = P[j], yj = P[j + 1];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) ins = !ins;
  }
  return ins;
}
function styCoastX(y, i0, i1) {          // x of the coast polyline at height y, between vertices i0..i1 of STY_COAST
  const P = STY_COAST;
  for (let i = i0; i < i1; i++) {
    const ya = P[i * 2 + 1], yb = P[i * 2 + 3];
    if ((y - ya) * (y - yb) <= 0 && ya !== yb) return P[i * 2] + (P[i * 2 + 2] - P[i * 2]) * (y - ya) / (yb - ya);
  }
  return P[i1 * 2];
}

// The map's static picture: paper, sea with water-lines and hatching, the land with its inked coast and stipple, the
// marks (the light, the cliffs, the bar, the village and its wharves, a compass rose), "Not to scale", fibers, vignette.
function styMapDraw(g, w, h) {
  g.setTransform(w / 1280, 0, 0, h / 610, 0, 0);
  const G = styGeom(), p = G.pts, n = G.nrm, INK = '#4a3420';
  g.fillStyle = '#eadbb8'; g.fillRect(0, 0, 1280, 610);
  g.fillStyle = '#d9c9a3'; g.fillRect(18, 18, 1244, 574);
  // mottled paper
  const mr = Art.rng(92);
  for (let i = 0; i < 16; i++) {
    const x = mr() * 1280, y = mr() * 610, r = 60 + mr() * 160, dark = mr() < .5;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, dark ? 'rgba(120,90,40,.07)' : 'rgba(255,248,225,.10)'); gr.addColorStop(1, 'rgba(120,90,40,0)');
    g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  // water-lines along the coast and six wavy hatch lines out in the bay, clipped to the sea
  g.save(); g.beginPath(); g.rect(18, 18, 1244, 574); styLandPath(g); g.clip('evenodd');
  g.lineJoin = 'round'; g.lineCap = 'round';
  [[5, .34], [10, .22], [16, .13], [23, .07]].forEach(([dd, al]) => {
    g.beginPath();
    for (let i = 0; i < p.length; i += 2) { const x = p[i] + n[i] * dd, y = p[i + 1] + n[i + 1] * dd; if (i) g.lineTo(x, y); else g.moveTo(x, y); }
    g.strokeStyle = 'rgba(74,52,32,' + al + ')'; g.lineWidth = 1; g.stroke();
  });
  const hr = Art.rng(31);
  g.beginPath();
  for (const y0 of [70, 140, 262, 336, 408, 562]) {
    const x0 = 880 + hr() * 40, x1 = 1232 - hr() * 30;
    g.moveTo(x0, y0);
    for (let x = x0; x <= x1; x += 6) g.lineTo(x, y0 + Math.sin((x - x0) / 36 * STY_TAU) * 2.2);
  }
  g.strokeStyle = 'rgba(74,52,32,.25)'; g.lineWidth = 1.1; g.stroke();
  g.restore();
  // the land, its stipple and the inked coast
  g.beginPath(); styLandPath(g); g.fillStyle = '#e3cfa0'; g.fill();
  const sr = Art.rng(2024), dots = new Path2D();
  for (let i = 0; i < 2600; i++) {
    const x = 20 + sr() * 790, y = 20 + sr() * 570;
    if (!styInLand(x, y)) continue;
    let dm = 1e9; for (let j = 0; j < p.length; j += 8) { const dx = p[j] - x, dy = p[j + 1] - y, q = dx * dx + dy * dy; if (q < dm) dm = q; }
    dm = Math.sqrt(dm);
    if (sr() > (dm < 26 ? .8 : dm < 70 ? .28 : .05)) continue;
    const r = .5 + sr() * .5; dots.moveTo(x + r, y); dots.arc(x, y, r, 0, STY_TAU);
  }
  g.fillStyle = 'rgba(90,64,36,.28)'; g.fill(dots);
  g.beginPath(); for (let i = 0; i < p.length; i += 2) { if (i) g.lineTo(p[i], p[i + 1]); else g.moveTo(p[i], p[i + 1]); }
  g.strokeStyle = INK; g.lineWidth = 2.5; g.lineJoin = 'round'; g.lineCap = 'round'; g.stroke();
  // First Cliff (and Second Cliff): hachures pointing inland
  g.beginPath();
  for (let y = 344; y <= 394; y += 8.5) { const x = styCoastX(y, 13, 16) - 1.5; g.moveTo(x, y); g.lineTo(x - 9, y + 2.2); }
  for (let y = 440; y <= 482; y += 9) { const x = styCoastX(y, 16, 18) - 1.5; g.moveTo(x, y); g.lineTo(x - 7, y + 1.8); }
  g.strokeStyle = INK; g.lineWidth = 1.2; g.stroke();
  // the bar across the mouth: 2 px dots every 7 px
  g.beginPath();
  for (let i = 0; i <= 10; i++) { const f = i / 10.86, x = 772 + 6 * f, y = 258 + 76 * f; g.moveTo(x + 1.1, y); g.arc(x, y, 1.1, 0, STY_TAU); }
  g.fillStyle = INK; g.fill();
  // the village and its wharves
  g.beginPath();
  for (const [x, y] of [[556, 262], [571, 271], [588, 263], [600, 280], [583, 287]]) {
    g.rect(x - 3, y - 2.5, 6, 5); g.moveTo(x - 3.6, y - 2.5); g.lineTo(x, y - 5.6); g.lineTo(x + 3.6, y - 2.5);
  }
  g.fillStyle = 'rgba(74,52,32,.18)'; g.fill(); g.strokeStyle = INK; g.lineWidth = 1; g.stroke();
  g.beginPath(); g.moveTo(614, 293); g.lineTo(618, 302); g.moveTo(622, 290.6); g.lineTo(626, 299.6); g.moveTo(630, 288.2); g.lineTo(634, 297.2);
  g.lineWidth = 1.6; g.stroke();
  // Scituate Light: a small tapered tower with its lantern, unlit
  g.beginPath(); g.moveTo(757.5, 250); g.lineTo(758.6, 238); g.lineTo(761.4, 238); g.lineTo(762.5, 250); g.closePath();
  g.fillStyle = '#3b2a1a'; g.fill();
  g.fillRect(758.5, 234.6, 3, 3.2); g.beginPath(); g.moveTo(758, 234.8); g.lineTo(760, 232.4); g.lineTo(762, 234.8); g.fill();
  g.fillStyle = '#eadbb8'; g.fillRect(759.3, 235.4, 1.4, 1.6);
  // a compass rose at (1160, 500), radius 40, north up
  styCompass(g, 1160, 500, 40, INK);
  g.fillStyle = '#3b2a1a'; g.textBaseline = 'alphabetic';
  // the note sits left of the rose and above the wave line, inside the frame for all of P1 and P2's push-in (AC19)
  g.font = STY.F.small; g.textAlign = 'right'; g.fillText('Not to scale', 1100, 548);
  // fibers, vignette and the border rules
  g.strokeStyle = 'rgba(60,40,20,.06)'; g.lineWidth = 1; g.stroke(G.fib);
  const vg = g.createRadialGradient(640, 305, 300, 640, 305, 760);
  vg.addColorStop(0, 'rgba(60,35,10,0)'); vg.addColorStop(1, 'rgba(60,35,10,.35)');
  g.fillStyle = vg; g.fillRect(0, 0, 1280, 610);
  g.strokeStyle = '#6b4a2b'; g.lineWidth = 2; g.strokeRect(18, 18, 1244, 574);
  g.globalAlpha = .6; g.lineWidth = .8; g.strokeRect(23.5, 23.5, 1233, 563); g.globalAlpha = 1;
}
function styCompass(g, x, y, r, ink) {
  g.save(); g.translate(x, y);
  g.strokeStyle = ink; g.lineWidth = .9;
  g.beginPath(); g.arc(0, 0, r * .74, 0, STY_TAU); g.stroke();
  g.beginPath(); g.arc(0, 0, r * .8, 0, STY_TAU); g.lineWidth = .5; g.stroke();
  for (let q = 0; q < 8; q++) {
    const a = q * Math.PI / 4 - Math.PI / 2, big = q % 2 === 0, L = big ? r : r * .58, hw = big ? r * .17 : r * .11;
    const cx = Math.cos(a), sy = Math.sin(a), px = -sy, py = cx;
    // each point in two halves: one inked, one paper with an inked edge
    g.beginPath(); g.moveTo(0, 0); g.lineTo(cx * L, sy * L); g.lineTo(cx * r * .2 + px * hw, sy * r * .2 + py * hw); g.closePath();
    g.fillStyle = ink; g.fill();
    g.beginPath(); g.moveTo(0, 0); g.lineTo(cx * L, sy * L); g.lineTo(cx * r * .2 - px * hw, sy * r * .2 - py * hw); g.closePath();
    g.fillStyle = '#efe3c4'; g.fill(); g.lineWidth = .8; g.stroke();
  }
  g.beginPath(); g.arc(0, 0, 2.2, 0, STY_TAU); g.fillStyle = ink; g.fill();
  g.font = STY.F.compass; g.textAlign = 'center'; g.textBaseline = 'alphabetic'; g.fillStyle = '#3b2a1a'; g.fillText('N', 0, -r - 6);
  g.restore();
}

// The card bases (art-spec 5.3: screen resolution, key 'none'), each freed after its last shot (styShot).
function styCardRes() { return Math.min(deviceScale(), 2.4); }
function styChapterDraw(g, w, h) {
  const G = styGeom();
  g.setTransform(w / 1280, 0, 0, h / 610, 0, 0);
  g.fillStyle = '#eadbb8'; g.fillRect(0, 0, 1280, 610);
  styPaperMottle(g);
  g.strokeStyle = 'rgba(60,40,20,.06)'; g.lineWidth = 1; g.stroke(G.fib);
  g.strokeStyle = '#6b4a2b'; g.lineWidth = 2; g.strokeRect(18, 18, 1244, 574);
  g.globalAlpha = .6; g.lineWidth = .8; g.strokeRect(23.5, 23.5, 1233, 563); g.globalAlpha = 1;
}
function styTableDraw(g, w, h) {
  const G = styGeom();
  g.setTransform(w / 1280, 0, 0, h / 610, 0, 0);
  g.fillStyle = '#2a1e14'; g.fillRect(0, 0, 1280, 610);
  g.lineWidth = 1; g.strokeStyle = 'rgba(255,226,190,.035)'; g.stroke(G.grain);
  g.strokeStyle = 'rgba(0,0,0,.22)'; g.stroke(G.grain2);
  const lg = g.createRadialGradient(640, 290, 40, 640, 300, 560);
  lg.addColorStop(0, 'rgba(255,196,120,.16)'); lg.addColorStop(.55, 'rgba(255,170,90,.05)'); lg.addColorStop(1, 'rgba(255,170,90,0)');
  g.fillStyle = lg; g.fillRect(0, 0, 1280, 610);
  const vg = g.createRadialGradient(640, 305, 260, 640, 305, 780);
  vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.55)');
  g.fillStyle = vg; g.fillRect(0, 0, 1280, 610);
}
// Paper mottling and its vignette, in card units (the caller sets the transform).
function styPaperMottle(g) {
  const mr = Art.rng(93);
  for (let i = 0; i < 14; i++) {
    const x = mr() * 1280, y = mr() * 610, r = 80 + mr() * 180, dark = mr() < .5;
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, dark ? 'rgba(120,90,40,.08)' : 'rgba(255,248,225,.12)'); gr.addColorStop(1, 'rgba(120,90,40,0)');
    g.fillStyle = gr; g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  const vg = g.createRadialGradient(640, 305, 300, 640, 305, 760);
  vg.addColorStop(0, 'rgba(60,35,10,0)'); vg.addColorStop(1, 'rgba(60,35,10,.38)');
  g.fillStyle = vg; g.fillRect(0, 0, 1280, 610);
}

// N14: the chapter card. The title fades up, the rule grows out from its diamond, then the line below fades in; the
// line is at full strength 1.0 s in, so it holds for 2.4 s of the 3.4 s card (ST12).
function styChapter(c) {
  const st = STY_CH.s >= 0 ? Story.t - STY_CH.s : 0, F = STY.F, k = styCardRes();
  c.drawImage(Art.cache.get('storychapter', 'none', 1280 * k, 610 * k, styChapterDraw), 0, 0, 1280, 610);
  if (!STY_CH.title) return;
  const a1 = styEase('io', clamp((st - .1) / .7, 0, 1)), a2 = styEase('io', clamp((st - .3) / .45, 0, 1)), a3 = styEase('io', clamp((st - .5) / .5, 0, 1));
  c.fillStyle = '#3b2a1a'; c.textAlign = 'center'; c.textBaseline = 'alphabetic';
  if (a1 > 0) { c.globalAlpha = a1; c.font = F.ch1; c.fillText(STY_CH.title, 640, 270 + (1 - a1) * 6); }
  if (a2 > 0) {
    const hw = 120 * a2;
    c.globalAlpha = 1; c.strokeStyle = '#3b2a1a'; c.lineWidth = 1.4;
    c.beginPath(); c.moveTo(640 - hw, 310); c.lineTo(634, 310); c.moveTo(646, 310); c.lineTo(640 + hw, 310); c.stroke();
    c.beginPath(); c.moveTo(640, 305.5); c.lineTo(644.5, 310); c.lineTo(640, 314.5); c.lineTo(635.5, 310); c.closePath();
    if (hw > 4) { c.moveTo(640 - hw + 2.2, 310); c.arc(640 - hw, 310, 2.2, 0, STY_TAU); c.moveTo(640 + hw + 2.2, 310); c.arc(640 + hw, 310, 2.2, 0, STY_TAU); }
    c.fillStyle = '#3b2a1a'; c.fill();
  }
  if (a3 > 0 && STY_CH.sub) { c.globalAlpha = a3; c.font = F.ch2; c.fillText(STY_CH.sub, 640, 355); }
  c.globalAlpha = 1;
}

// N13: the card of the 1870s on a dark tabletop, tilted 1 degree; E7's gold underline and the title below it.
function styCard70(c) {
  const kb = styCardRes();
  c.drawImage(Art.cache.get('storytable', 'none', 1280 * kb, 610 * kb, styTableDraw), 0, 0, 1280, 610);
  const a = styEase('out', STY_C70.show);
  if (a > 0) {
    const k = deviceScale(), cv = Art.cache.get('storycard', STY.fontKey, 616 * k, 356 * k, styCardDraw);
    c.save(); c.translate(640, 305); c.rotate(STY_ROT1);
    const s = 1.025 - .025 * a; c.scale(s, s); c.globalAlpha = a;
    c.drawImage(cv, -308, -178, 616, 356);
    if (STY_C70.ul > 0) {
      const w = STY_C70.lineW, u = styEase('io', STY_C70.ul), y = 345 - 305 + 9;
      c.beginPath(); c.moveTo(-w / 2, y); c.lineTo(-w / 2 + w * u, y + .6 * u);
      c.strokeStyle = '#c9a646'; c.lineWidth = 3; c.lineCap = 'round'; c.stroke();
    }
    c.restore();
  }
  if (STY_C70.title > 0 && STY_C70.text) {
    // E7's title with its soft shadow, drawn once into a picture (no shadow blur per frame)
    const b = styEase('io', STY_C70.title), k = deviceScale(), w = STY_C70.tw;
    c.globalAlpha = b;
    c.drawImage(Art.cache.get(STY_C70.tn, STY_C70.tk, w * k, 84 * k, styTitleDraw), 640 - w / 2, 520 + (1 - b) * 5 - 52, w, 84);
    c.globalAlpha = 1;
  }
}
function styTitleDraw(g, w, h, key) {
  const k = h / 84, T = key.slice(0, key.lastIndexOf('|'));
  g.setTransform(k, 0, 0, k, 0, 0);
  g.font = STY.F.title; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
  g.shadowColor = 'rgba(0,0,0,.6)'; g.shadowBlur = 8 * k; g.shadowOffsetY = 2 * k;
  g.fillStyle = '#f1ece0'; g.fillText(T, w / k / 2, 52);
}
function styCardDraw(g, w, h) {
  const k = w / 616; g.setTransform(k, 0, 0, k, 0, 0);
  const x = 28, y = 28, cw = 560, ch = 300, ink = '#2a2420';
  g.save(); g.shadowColor = 'rgba(0,0,0,.55)'; g.shadowBlur = 18 * k; g.shadowOffsetX = 3 * k; g.shadowOffsetY = 7 * k;
  g.fillStyle = '#f1ece0'; rr(g, x, y, cw, ch, 3); g.fill(); g.restore();
  const lg = g.createLinearGradient(x, y, x + cw, y + ch);
  lg.addColorStop(0, 'rgba(255,255,248,.35)'); lg.addColorStop(1, 'rgba(196,164,104,.16)');
  g.fillStyle = lg; rr(g, x, y, cw, ch, 3); g.fill();
  g.save(); rr(g, x, y, cw, ch, 3); g.clip();
  g.shadowColor = 'rgba(120,90,40,.6)'; g.shadowBlur = 12 * k; g.strokeStyle = 'rgba(120,90,40,.55)'; g.lineWidth = 6;
  rr(g, x - 3, y - 3, cw + 6, ch + 6, 4); g.stroke();
  const fr = Art.rng(1877);
  for (let i = 0; i < 9; i++) {
    const fx = x + fr() * cw, fy = y + fr() * ch, r = 2 + fr() * 7, gr = g.createRadialGradient(fx, fy, 0, fx, fy, r);
    gr.addColorStop(0, 'rgba(150,110,50,.10)'); gr.addColorStop(1, 'rgba(150,110,50,0)'); g.fillStyle = gr; g.fillRect(fx - r, fy - r, r * 2, r * 2);
  }
  g.restore();
  g.strokeStyle = 'rgba(42,36,32,.5)'; g.lineWidth = 1; g.strokeRect(x + 10.5, y + 10.5, cw - 21, ch - 21);
  g.fillStyle = ink; g.textAlign = 'center'; g.textBaseline = 'alphabetic';
  for (const [s, px, yy] of STY_CARDLINES) { g.font = styFont('', px, true); g.fillText(s, x + cw / 2, y + (yy - 155)); }
  const tag = STORY.TAGS.RECREATED; g.font = styFont('', 14, false);
  const tw = g.measureText(tag).width + 14, px0 = x + cw - 18 - tw, py0 = y + 18;
  g.fillStyle = '#e2d6bf'; rr(g, px0, py0, tw, 20, 4); g.fill(); g.strokeStyle = ink; g.lineWidth = 1; g.stroke();
  g.fillStyle = ink; g.fillText(tag, px0 + tw / 2, py0 + 14.5);
}

// ---------------------------------------------------------------------------------------------------------------------
// Drawing: post pass and overlay (screen space)

// N2: the June memory in sepia, without ctx.filter: saturation, then multiply, vignette, flicker and frame.
function stySepia(c) {
  c.save();
  c.globalCompositeOperation = 'saturation';
  if (c.globalCompositeOperation === 'saturation') { c.globalAlpha = .85; c.fillStyle = '#808080'; c.fillRect(0, 0, W, HW_Y); }
  c.globalCompositeOperation = 'multiply'; c.globalAlpha = .35; c.fillStyle = '#704a1e'; c.fillRect(0, 0, W, HW_Y);
  c.globalCompositeOperation = 'source-over'; c.globalAlpha = 1;
  if (!STY.sepiaVg || STY.sepiaCtx !== c) {             // one gradient, made once and filled each frame (art-spec 5.3)
    const vg = c.createRadialGradient(640, 305, 300, 640, 305, 760);
    vg.addColorStop(0, 'rgba(40,22,8,0)'); vg.addColorStop(1, 'rgba(40,22,8,.55)');
    STY.sepiaVg = vg; STY.sepiaCtx = c;
  }
  c.fillStyle = STY.sepiaVg; c.fillRect(0, 0, W, HW_Y);
  if (!STY.rm) { const f = .04 * hash(Math.floor(S.clock / .08)); if (f > .004) { c.globalAlpha = f; c.fillStyle = '#fff3d6'; c.fillRect(0, 0, W, HW_Y); } }
  c.globalAlpha = 1; c.strokeStyle = '#3b2a1a'; c.lineWidth = 2; rr(c, 14, 14, W - 28, HW_Y - 28, 10); c.stroke();
  c.restore();
}

// ST19, AP2: the June fires hand-tinted over the sepia, like an old hand-colored print. Around each burning vessel, in
// a 55 x 28 ellipse (radii, times the vessel's scale) 24 above its waterline, each channel c of a pixel that is lighter
// than the knee G0 gains f * KA * (c - G0) of red and loses f * KS * (c - G0) of green and blue, f being the falloff of
// the cached sprites (1 at the middle, nothing at the rim) with a slow flicker, none with reduced motion. So the flames
// and the smoke, sails and water they light go orange, while everything as dark as the cedars, hulls and spars in
// front of the fire keeps its sepia (reg2; a 'color' blend warmed the cedar crowns too). The work is done once over
// the union of the ellipses: the falloffs in KA and in KS go onto black in two small masks (one unit a pixel); the
// frame's pixels are copied into a scratch canvas, raised to G0 ('lighten') and lowered by it ('difference'), which
// leaves (c - G0) or nothing; a copy of that is multiplied by each mask, the one taken off with 'difference' and the
// other added with 'lighter'. Where those blends are missing, the orange sprite is laid on with 'screen' at .3.
const STY_TINTG = 'rgb(97,97,97)';                                          // G0 .38
function styFireTint(c) {
  const V = STY_HB.vessels, cv = S.camView, fx = cv ? cv.fx : S.cam.x, fy = cv ? cv.fy : S.cam.y, z = cv ? cv.z : S.cam.z;
  let ux0 = 1e9, uy0 = 1e9, ux1 = -1e9, uy1 = -1e9;
  for (let i = 0; i < V.length; i++) {
    const v = V[i]; if (!(v.burn > 0)) continue;
    const sc = v.scale || 1, rx = 55 * sc * z, ry = 28 * sc * z, sx = 640 + (v.x - fx) * z, sy = 305 + (v.y - 24 * sc - fy) * z;
    if (sx - rx < ux0) ux0 = sx - rx; if (sx + rx > ux1) ux1 = sx + rx; if (sy - ry < uy0) uy0 = sy - ry; if (sy + ry > uy1) uy1 = sy + ry;
  }
  ux0 = Math.max(0, ux0); uy0 = Math.max(0, uy0); ux1 = Math.min(W, ux1); uy1 = Math.min(HW_Y, uy1);
  if (ux1 <= ux0 || uy1 <= uy0) return;
  const T = styTintScratch();
  if (T === null) {
    const spr = Art.cache.get('storytint', 0, 64, 64, styTintDraw);
    c.save(); c.globalCompositeOperation = 'screen';
    for (let i = 0; i < V.length; i++) {
      const v = V[i]; if (!(v.burn > 0)) continue;
      const sc = v.scale || 1, rx = 55 * sc * z, ry = 28 * sc * z, sx = 640 + (v.x - fx) * z, sy = 305 + (v.y - 24 * sc - fy) * z;
      c.globalAlpha = .3 * (STY.rm ? 1 : .85 + .15 * Math.sin(S.clock * 1.7 + v.sway)); c.drawImage(spr, sx - rx, sy - ry, rx * 2, ry * 2);
    }
    c.restore(); return;
  }
  // the masks, padded by 2 units of black so that they cover the scratch rectangle whole
  const mx0 = Math.floor(ux0) - 2, my0 = Math.floor(uy0) - 2, mw = Math.ceil(ux1) + 2 - mx0, mh = Math.ceil(uy1) + 2 - my0;
  if (T.mA.width < mw || T.mA.height < mh) { T.mA.width = T.mS.width = Math.max(T.mA.width, mw); T.mA.height = T.mS.height = Math.max(T.mA.height, mh); }
  for (let k = 0; k < 2; k++) {
    const gm = k === 0 ? T.gA : T.gS, spr = k === 0 ? Art.cache.get('storytintA', 0, 64, 64, styTintDrawA) : Art.cache.get('storytintS', 0, 64, 64, styTintDrawS);
    gm.globalCompositeOperation = 'source-over'; gm.globalAlpha = 1; gm.fillStyle = '#000'; gm.fillRect(0, 0, T.mA.width, T.mA.height);
    for (let i = 0; i < V.length; i++) {
      const v = V[i]; if (!(v.burn > 0)) continue;
      const sc = v.scale || 1, rx = 55 * sc * z, ry = 28 * sc * z, sx = 640 + (v.x - fx) * z, sy = 305 + (v.y - 24 * sc - fy) * z;
      gm.globalAlpha = STY.rm ? 1 : .85 + .15 * Math.sin(S.clock * 1.7 + v.sway);
      gm.drawImage(spr, sx - rx - mx0, sy - ry - my0, rx * 2, ry * 2);
    }
  }
  // the scratch rectangle in the canvas's pixels, inside the masks'
  const ds = cv && typeof cv.ds === 'number' ? cv.ds : deviceScale();             // device px per screen unit, and the
  const ox = cv && typeof cv.ox === 'number' ? cv.ox : view.ox, oy = cv && typeof cv.oy === 'number' ? cv.oy : view.oy;   // picture's origin
  const src = c.canvas, mdx = ox + mx0 * ds, mdy = oy + my0 * ds;
  const x0 = Math.max(0, Math.ceil(mdx)), y0 = Math.max(0, Math.ceil(mdy));
  const w = Math.min(src.width, Math.floor(mdx + mw * ds)) - x0, h = Math.min(src.height, Math.floor(mdy + mh * ds)) - y0;
  if (w <= 0 || h <= 0) return;
  if (T.cv.width < w || T.cv.height < h) { T.cv.width = T.cv2.width = Math.max(T.cv.width, w); T.cv.height = T.cv2.height = Math.max(T.cv.height, h); }
  // in this order each canvas that is read is used up before it is drawn on again, so the browser copies none of them
  const g = T.g, g2 = T.g2, qx = mdx - x0, qy = mdy - y0, qw = mw * ds, qh = mh * ds;
  g.globalAlpha = 1; g.globalCompositeOperation = 'copy'; g.drawImage(src, x0, y0, w, h, 0, 0, w, h);
  g.fillStyle = STY_TINTG; g.globalCompositeOperation = 'lighten'; g.fillRect(0, 0, w, h); g.globalCompositeOperation = 'difference'; g.fillRect(0, 0, w, h);
  g2.globalAlpha = 1; g2.globalCompositeOperation = 'copy'; g2.drawImage(T.cv, 0, 0, w, h, 0, 0, w, h);
  g2.globalCompositeOperation = 'multiply'; g2.drawImage(T.mS, 0, 0, mw, mh, qx, qy, qw, qh);
  c.save(); c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1;
  c.globalCompositeOperation = 'difference'; c.drawImage(T.cv2, 0, 0, w, h, x0, y0, w, h);
  g.globalCompositeOperation = 'multiply'; g.drawImage(T.mA, 0, 0, mw, mh, qx, qy, qw, qh);
  c.globalCompositeOperation = 'lighter'; c.drawImage(T.cv, 0, 0, w, h, x0, y0, w, h);
  c.restore();
}
// The tint's scratch canvases (the key and its copy at the canvas's resolution, the two masks at one unit a pixel),
// made at the first tinted frame and grown as needed; STY.tint, freed with the harbor's pictures. null where a blend
// is missing.
function styTintScratch() {
  if (STY.tint === null) {
    const C = [0, 1, 2, 3].map(() => { const e = document.createElement('canvas'); e.width = e.height = 64; return e; });
    const X = C.map(e => e.getContext('2d')); let ok = X.every(x => !!x);
    if (ok) { const g = X[0]; for (const op of ['lighten', 'difference', 'multiply', 'lighter']) { g.globalCompositeOperation = op; if (g.globalCompositeOperation !== op) ok = false; } g.globalCompositeOperation = 'source-over'; }
    STY.tint = ok ? {cv: C[0], g: X[0], cv2: C[1], g2: X[1], mA: C[2], gA: X[2], mS: C[3], gS: X[3]} : false;
  }
  return STY.tint || null;
}
// the falloff sprites: orange for the 'screen' fallback; KA .5 of red, and KS .2 of green and .9 of blue, for the masks
function styTintDraw(g, w) { styTintGrad(g, w, '249,119,6'); }
function styTintDrawA(g, w) { styTintGrad(g, w, '128,0,0'); }
function styTintDrawS(g, w) { styTintGrad(g, w, '0,51,230'); }
function styTintGrad(g, w, rgb) {
  const r = w / 2, gr = g.createRadialGradient(r, r, 0, r, r, r);
  gr.addColorStop(0, 'rgba(' + rgb + ',1)'); gr.addColorStop(.5, 'rgba(' + rgb + ',.6)'); gr.addColorStop(1, 'rgba(' + rgb + ',0)');
  g.fillStyle = gr; g.fillRect(0, 0, w, w);
}

// N7: the spyglass view: black outside a circle (an evenodd fill, no clip), ringed in brass.
function styGlass(c, st) {
  const R = Math.max(.5, STY_IRIS.r * (STY.rm ? 1 : Math.min(1, st / .3)));    // reduced motion: no iris opening
  c.fillStyle = '#000'; c.beginPath(); c.rect(0, 0, W, HW_Y); c.arc(640, 305, R, 0, STY_TAU); c.fill('evenodd');
  const k = deviceScale(), cv = Art.cache.get('storyglass', 0, 560 * k, 560 * k, styGlassDraw), s = R / 250;
  c.drawImage(cv, 640 - 280 * s, 305 - 280 * s, 560 * s, 560 * s);
}
function styGlassDraw(g, w) {
  const k = w / 560; g.setTransform(k, 0, 0, k, 0, 0); g.translate(280, 280);
  const vg = g.createRadialGradient(0, 0, 250 * .78, 0, 0, 250);
  vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,.35)');
  g.fillStyle = vg; g.beginPath(); g.arc(0, 0, 250, 0, STY_TAU); g.fill();
  g.beginPath(); g.arc(0, 0, 255, 0, STY_TAU); g.strokeStyle = '#b8913a'; g.lineWidth = 10; g.stroke();
  g.beginPath(); g.arc(0, 0, 259.5, 0, STY_TAU); g.strokeStyle = 'rgba(40,28,10,.8)'; g.lineWidth = 1.5; g.stroke();
  g.beginPath(); g.arc(0, 0, 251, Math.PI * 1.08, Math.PI * 1.42); g.strokeStyle = 'rgba(255,236,180,.55)'; g.lineWidth = 2.2; g.stroke();
  g.beginPath(); g.arc(0, 0, 250, 0, STY_TAU); g.strokeStyle = '#5a4520'; g.lineWidth = 2; g.stroke();
  g.beginPath(); g.arc(-70, -95, 46, Math.PI * 1.05, Math.PI * 1.45); g.strokeStyle = 'rgba(255,255,255,.07)'; g.lineWidth = 9; g.lineCap = 'round'; g.stroke();
}

// N5: the name labels of P7, small parchment tags with a leader line to each sister's head, anchored through
// fromScene() (B.5.3).
function styLabels(c) {
  const L = STY_LAB, e = Story.t, fd = styFade(.3);
  if (e < L.s || e > L.e) return;
  const a = Math.min(1, (e - L.s) / fd, (L.e - e) / fd), v = S.camView;
  if (a <= 0 || !v) return;
  styTag(c, STY_R, L.r, L.rw, L.rn, L.rk, -1, a);
  styTag(c, STY_A, L.a, L.aw, L.an, L.ak, 1, a);
  c.globalAlpha = 1;
}
function styTag(c, f, text, w, name, key, side, a) {
  if (!f.on || !text) return;
  const q = STY_LAB.hp; q.x = f.x; q.y = f.y - (f.h != null ? f.h : Art.figH(f.type, f.y));
  const hp = fromScene(q), hx = hp.x, hy = hp.y;
  const bx = clamp(side < 0 ? hx - 40 - w : hx + 40, 8, W - 8 - w), by = clamp(hy - 70, 70, HW_Y - 40), k = deviceScale();
  c.globalAlpha = a;
  c.beginPath(); c.moveTo(side < 0 ? bx + w - 10 : bx + 10, by + 24); c.lineTo(hx, hy - 4);
  c.strokeStyle = 'rgba(42,26,14,.75)'; c.lineWidth = 1.2; c.stroke();
  c.drawImage(Art.cache.get(name, key, (w + 4) * k, 28 * k, styTagDraw), bx - 2, by - 2, w + 4, 28);
}
// A name tag (parchment, rule, name), w + 4 by 28 units; key = fontKey|name (one cache name per tag, so a new tag
// never shows another's stale picture for a frame).
function styTagDraw(g, w, h, key) {
  const k = h / 28, tw = w / k - 4, text = key.slice(key.indexOf('|') + 1);
  g.setTransform(k, 0, 0, k, 2 * k, 2 * k);
  g.fillStyle = '#eadbb8'; rr(g, 0, 0, tw, 24, 4); g.fill();
  g.strokeStyle = '#6b4a2b'; g.lineWidth = 1.2; g.stroke();
  g.font = STY.F.label; g.textBaseline = 'alphabetic'; g.textAlign = 'center';
  g.fillStyle = '#2a1a0e'; g.fillText(text, tw / 2, 17);
}

// N15: the bottom bar, the parchment plate, the caption in its voice and the tag pill.
function styBar(c, st) {
  c.globalAlpha = 1;
  c.fillStyle = '#120d09'; c.fillRect(0, 610, W, 110);
  c.fillStyle = '#5a4520'; c.fillRect(0, 610, W, 1);
  const pa = STY.plateA; if (pa <= .002) return;
  const k = deviceScale();
  c.globalAlpha = pa; c.drawImage(Art.cache.get('storyplate', 0, 1016 * k, 102 * k, styPlateDraw), 132, 614, 1016, 102);
  c.textAlign = 'center'; c.textBaseline = 'alphabetic';
  const C = STY.caps;
  for (let j = 0; j < C.length; j++) {
    const cp = C[j], a = styCapAlpha(cp, st) * pa; if (a <= 0) continue;
    c.globalAlpha = a; c.font = cp.font; c.fillStyle = cp.color;
    const n = cp.lines.length, y0 = 665 - (n - 1) * 16 + cp.px * .34;
    for (let i = 0; i < n; i++) c.fillText(cp.lines[i], 640, y0 + i * 32);
    if (cp.tag) {
      const w = cp.tagW, x = 1130 - w;
      c.fillStyle = cp.fill; rr(c, x, 611, w, 23, 11.5); c.fill();
      if (cp.gold) { c.strokeStyle = '#c9a646'; c.lineWidth = 1.5; c.stroke(); }
      c.font = STY.F.tag; c.fillStyle = '#f6eedc'; c.fillText(cp.tag, x + w / 2, 628);
    }
  }
  c.globalAlpha = 1;
}
function styPlateDraw(g, w) {
  const k = w / 1016; g.setTransform(k, 0, 0, k, 0, 0);
  const x = 8, y = 8, pw = 1000, ph = 86;
  g.save(); g.shadowColor = 'rgba(0,0,0,.6)'; g.shadowBlur = 6 * k; g.shadowOffsetY = 2 * k;
  g.fillStyle = '#eadbb8'; rr(g, x, y, pw, ph, 6); g.fill(); g.restore();
  g.save(); rr(g, x, y, pw, ph, 6); g.clip();
  const mr = Art.rng(1610);
  for (let i = 0; i < 10; i++) {
    const cx = x + mr() * pw, cy = y + mr() * ph, r = 30 + mr() * 70, gr = g.createRadialGradient(cx, cy, 0, cx, cy, r);
    gr.addColorStop(0, mr() < .5 ? 'rgba(120,90,40,.06)' : 'rgba(255,250,232,.10)'); gr.addColorStop(1, 'rgba(120,90,40,0)');
    g.fillStyle = gr; g.fillRect(cx - r, cy - r, r * 2, r * 2);
  }
  const fib = new Path2D();
  for (let i = 0; i < 40; i++) { const fx = x + mr() * pw, fy = y + mr() * ph, an = mr() * Math.PI, l = 4 + mr() * 14; fib.moveTo(fx, fy); fib.lineTo(fx + Math.cos(an) * l, fy + Math.sin(an) * l); }
  g.strokeStyle = 'rgba(60,40,20,.07)'; g.lineWidth = 1; g.stroke(fib);
  g.shadowColor = 'rgba(90,60,25,.45)'; g.shadowBlur = 8 * k; g.strokeStyle = 'rgba(90,60,25,.4)'; g.lineWidth = 4;
  rr(g, x - 2, y - 2, pw + 4, ph + 4, 7); g.stroke();
  g.restore();
  g.strokeStyle = '#6b4a2b'; g.lineWidth = 2; rr(g, x + 1, y + 1, pw - 2, ph - 2, 5.5); g.stroke();
}

// The slate: top left, appears with its shot, fades in .4 s, holds 3.5 s, fades out .6 s (N15; .15 s fades with
// reduced motion). Ink on the paper cards; elsewhere light text with a soft shadow, drawn once into a picture.
function stySlate(c) {
  if (!STY.slate) return;
  const e = Story.t - STY.slateT0; if (e < 0 || e > 4.5) return;
  const fi = styFade(.4), fo = styFade(.6), a = e < fi ? e / fi : e > 4.5 - fo ? (4.5 - e) / fo : 1;
  const s = STY.shot, ink = s && (s.view === 'map' || s.view === 'chapter') ? 1 : 0, k = deviceScale(), T = STY.slate, m = STY_SLM;
  if (m.T !== T || m.ink !== ink || m.fk !== STY.fontKey) {
    m.T = T; m.ink = ink; m.fk = STY.fontKey; m.name = 'storyslate:' + T + ink; m.key = STY.fontKey + '|' + ink + T;
    m.w = Math.ceil(styMeasure(STY.F.slate, T)) + 32;
  }
  c.globalAlpha = a;
  c.drawImage(Art.cache.get(m.name, m.key, m.w * k, 44 * k, stySlateDraw), 8, 16, m.w, 44);
  c.globalAlpha = 1;
}
// The slate picture: w by 44 units, its text at (16, 28) (the slate's baseline sits at y 44 on the screen). Ink on the
// paper cards; elsewhere light text on a soft dark pill (AC3, ST18), so it reads over white cumulus, the sepia harbor
// and the night sky alike.
function stySlateDraw(g, w, h, key) {
  const k = h / 44, i = key.indexOf('|'), ink = key[i + 1] === '1', T = key.slice(i + 2);
  g.setTransform(k, 0, 0, k, 0, 0);
  g.font = STY.F.slate; g.textAlign = 'left'; g.textBaseline = 'alphabetic';
  if (ink) g.fillStyle = '#2a1a0e';
  else {
    g.fillStyle = 'rgba(18,13,9,.6)'; rr(g, 4, 4, w / k - 8, 36, 18); g.fill();
    g.shadowColor = 'rgba(0,0,0,.7)'; g.shadowBlur = 7 * k; g.shadowOffsetY = 1.5 * k; g.fillStyle = '#f6eedc';
  }
  g.fillText(T, 16, 28);
}

// The skip hint, right-aligned at (1270, 714). On a first viewing of the prologue it comes up after 3 s. While a press
// is held (K1) it shows at full alpha, with a ring 14 px left of the text that fills clockwise over the .6 s hold.
// reg1: the skip hint and its hold ring keep to the bar's corner right of the caption plate (which ends at x 1148, its
// glow included): one line with the ring before it if that fits, else one line with the ring above it, else the most
// even two lines with the ring before them, else two lines with the ring above, at a smaller size if even they are too
// wide. Worked out once per text and font key.
function styHintLay(text) {
  const L = STY.hint;
  if (L.tx === text && L.fk === STY.fontKey) return L;
  const ts = STY.fontKey & 4 ? 1.25 : 1, XR = 1270, room = XR - 1150, side = 23 * ts + .5;    // ring 8 + stroke 1 + gap 14
  let px = 18 * ts, font = STY.F.hint;
  const w1 = styMeasure(font, text), two = styWrap(text, font, w1 - .01);
  let n = 1, w = w1, above = false;
  if (w1 > room - side) {
    const w2 = two.length === 2 ? Math.max(styMeasure(font, two[0]), styMeasure(font, two[1])) : w1;
    if (w1 <= room) above = true;
    else if (two.length === 2) { n = 2; w = w2; above = w2 > room - side; } else above = true;
    if (w > room) {
      px = Math.floor(px * room / w); font = styFont('italic', px, false);
      w = n === 2 ? Math.max(styMeasure(font, two[0]), styMeasure(font, two[1])) : styMeasure(font, text);
    }
  }
  const lh = Math.round(px * 1.15);
  L.tx = text; L.fk = STY.fontKey; L.font = font; L.r = 8 * ts; L.lw = 2 * ts;
  L.l0 = n === 2 ? two[0] : text; L.l1 = n === 2 ? two[1] : ''; L.y1 = 714; L.y0 = n === 2 ? 714 - lh : 714;
  if (above) { L.rx = XR - w / 2; L.ry = L.y0 - .75 * px - 14 * ts; } else { L.rx = XR - w - 14 * ts; L.ry = (L.y0 + L.y1) / 2 - .35 * px; }
  return L;
}
function styHint(c) {
  if (!STY.sc || STY.sc.skippable === false) return;
  const sk = (STORY.text && STORY.text.skip) || {}, held = STY.holdKey !== null;
  const text = STY.touch ? sk.touch || 'Hold to skip' : sk.keys || 'Hold any key to skip';
  let a = .85;
  if (held) a = 1;
  else if (!STY.seen && STY.id === 'prologue') { const e = Story.t; a = e < 3 ? 0 : e < 5 ? .425 * (e - 3) : .85; }
  if (a <= 0) return;
  const L = styHintLay(text);
  c.globalAlpha = a; c.font = L.font; c.textAlign = 'right'; c.textBaseline = 'alphabetic'; c.fillStyle = '#eadfc6';
  if (L.l1) c.fillText(L.l0, 1270, L.y0);
  c.fillText(L.l1 || L.l0, 1270, L.y1);
  if (held) {
    const u = clamp((S.clock - STY.holdT0) / STY_HOLD, 0, 1);
    c.strokeStyle = '#eadfc6'; c.lineWidth = L.lw; c.lineCap = 'butt';
    c.globalAlpha = .25; c.beginPath(); c.arc(L.rx, L.ry, L.r, 0, STY_TAU); c.stroke();
    if (u > 0) { c.globalAlpha = 1; c.beginPath(); c.arc(L.rx, L.ry, L.r, -Math.PI / 2, -Math.PI / 2 + u * STY_TAU); c.stroke(); }
  }
  c.globalAlpha = 1;
}

// ---------------------------------------------------------------------------------------------------------------------
// Sound (narrative 2.8, B.11, C.4). Cue times follow the scene clock: a cue at scene time s plays at
// atClock(sceneStartClock + s / rate). One-shots are scheduled at most STY_LOOK s ahead; repeating cues are generators
// stepped each frame; the surf and wind beds are filtered loops of W6's own noise whose level is automated STY_CHUNK s
// at a time. Everything plays into the muffle filter in front of storyBus, except ring-outs, which play into a gain of
// their own on master: on a normal end they play on under the next card; a skip fades them with the bus (narrative 2.8).

// Every start time sits half a sample frame past a frame boundary. A GainNode starts at gain 1 and the voices close it
// with setValueAtTime(0, when), so a noise burst whose start lands exactly on a frame (as any cue that is due "now"
// does, at A.currentTime) lets its first full-scale sample through: a click. Half a frame in, the gain is shut first.
function styWhen(s) { const r = A.sampleRate; return (Math.ceil(atClock(STY.clock0 + s / Story.rate) * r - .001) + .5) / r; }
function styTau(T) { return (S.clock - STY.clock0 + (T - A.currentTime)) * Story.rate; }

// W6's own noise: 4 s, seeded, made once per AudioContext at the first scene (never at load).
function styNoiseBuf() {
  if (STY.nb && STY.nbCtx === A) return STY.nb;
  const n = Math.floor(A.sampleRate * 4), b = A.createBuffer(1, n, A.sampleRate), d = b.getChannelData(0), rnd = Art.rng(1814);
  for (let i = 0; i < n; i++) d[i] = rnd() * 2 - 1;
  STY.nb = b; STY.nbCtx = A;
  return b;
}
// noise() of audio.js on W6's buffer, its gain node shut before the first sample (see styWhen).
function styNoise(when, dur, type, freq, q, gain, attack, D) {
  const src = A.createBufferSource(), f = A.createBiquadFilter(), g = A.createGain();
  src.buffer = styNoiseBuf();
  f.type = type; f.frequency.value = freq; f.Q.value = q;
  g.gain.value = 0; g.gain.setValueAtTime(0, when); g.gain.linearRampToValueAtTime(gain, when + attack);
  g.gain.exponentialRampToValueAtTime(.0001, when + dur);
  src.connect(f); f.connect(g); g.connect(D); src.start(when, Math.random() * 3.4); src.stop(when + dur + .05);
}

function styAudioStart() {
  STY.gens = []; STY.loops = [];
  STY.bus = STY.muf = STY.dest = STY.ring = null; STY.ringEnd = 0;
  if (!A || !master) return;
  STY.bus = newStoryBus(.3);
  if (!STY.bus) return;
  // AU1: the story's voices were written quiet (a scene measured -30 LUFS against -18 for a round), so the bus and the
  // ring-outs stand 8 dB up; the master compressor and limiter keep the peaks in hand
  STY.bus.gain.value = 2.5;
  // the muffle (B.11): open, it sits safely below Nyquist (a biquad at Nyquist is only marginally stable and clicks)
  STY.mufOff = Math.min(20000, A.sampleRate * .45);
  const f = A.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = STY.mufOff; f.Q.value = .707; f.connect(STY.bus);
  STY.muf = f; STY.dest = f;
  // the ring-out gains of earlier scenes are let go once their last note is over (no timers: a hidden page pauses the
  // audio clock, not setTimeout)
  for (let i = STY.rings.length - 1; i >= 0; i--) if (A.currentTime > STY.rings[i].end) { STY.rings[i].n.disconnect(); STY.rings.splice(i, 1); }
  STY.ring = A.createGain(); STY.ring.gain.value = 2.5; STY.ring.connect(master);
  // a scene that opens in the world with no bed of its own (the epilogue: the tune, then the gun) gets a quiet surf
  // under it, so the long wait for the boom is not dead silence; a later surf cue takes it over
  const s0 = STY.shots[0];
  if (s0 && !STY_CARD[s0.view] && !(s0.sfx || []).some(c => c.loop || c.cue === 'surf' || c.cue === 'wind')) {
    styBed('surf', {gain: .14, fadeIn: 1.5}, Math.max(0, Story.t));
  }
}

function styAudio() {
  const t = Story.t, live = !!(A && STY.bus) && !STY.seeking && !STY.ff, hz = t + STY_LOOK * Story.rate;
  for (let i = 0, Q = STY.cues; i < Q.length; i++) {
    const q = Q[i];
    if (q.st) continue;
    if (q.s > hz) break;
    q.st = 1;
    if (A && STY.bus) styCue(q.c, q.s, live && q.s >= t - .12, q.sh);
  }
  if (!A || !STY.bus) return;
  for (let i = STY.gens.length - 1; i >= 0; i--) { const g = STY.gens[i]; styGen(g, hz, t, live); if (g.done) STY.gens.splice(i, 1); }
  if (live) for (let i = STY.loops.length - 1; i >= 0; i--) { const L = STY.loops[i]; styLoop(L, A.currentTime + STY_LOOK); if (L.done) STY.loops.splice(i, 1); }
}

// One cue at scene time s of shot sh. play = false: too late or seeking; repeating cues still set up their state.
function styCue(c, s, play, sh) {
  const k = c.cue, D = STY.dest;
  if (k === 'wind' || k === 'surf') { styBed(k, c, s); return; }
  if (k === 'crackle' || k === 'oars') { styRepeat(k, c, s); return; }
  if (k === 'drumBeat' || k === 'fifePhrase' || k === 'drumRoll' || k === 'steps' || k === 'capstan' || k === 'gulls' || k === 'flame') { styGenStart(k, c, s, sh); return; }
  if (k === 'muffle') { STY.muf.frequency.setValueAtTime(c.on ? 1200 : STY.mufOff, play ? styWhen(s) : A.currentTime); return; }
  if (k === 'cannon') { if (STY.boomed) return; STY.boomed = true; }
  if (!play) return;
  const w = styWhen(s), gn = c.gain;
  switch (k) {
    case 'cannon': cannonSound(w, D); break;
    case 'anchorSplash':                                   // the splash, then the hemp cable running out (no chain)
      styNoise(w, .5, 'lowpass', 950, .7, .34, .005, D); styNoise(w + .02, .22, 'bandpass', 2200, .8, .07, .004, D);
      styNoise(w + .18, 1.1, 'lowpass', 230, .6, .16, .09, D); boom(w + .06, .16, 52, .7, D); break;
    case 'clink': styPing(w, 2400, .05, D); styPing(w + .006, 3100, .035, D); break;
    case 'creak': styCreak(w, 180, 140, .3, .045, D); break;
    case 'door': styNoise(w, .03, 'highpass', 3200, 1, .13, .001, D); styCreak(w + .05, 230, 160, .38, .04, D); boom(w + .42, .12, 85, .12, D); break;
    case 'drumLift': boom(w, .09, 210, .07, D); styNoise(w + .03, .13, 'bandpass', 3100, 1.4, .05, .004, D); break;
    // E7's "soft fanfare" (the data gives it .1, level with the fife phrase before it)
    case 'fanfare': fanfare(w, c.notes || [67, 71, 74, 79], gn != null ? gn : .1, D); break;
    case 'fifeNote': fifeTone(w, c.midi || 79, c.dur || .25, gn != null ? gn : .08, D); break;
    case 'paper': styNoise(w, .3, 'highpass', 2600, .5, .08, .02, D); styNoise(w + .09, .16, 'bandpass', 4200, 1.4, .045, .01, D); break;
    case 'sails': for (let i = 0; i < 3; i++) styNoise(w + i * .3, .36, 'lowpass', 320 + i * 70, .7, .16 - i * .02, .04, D); break;
    case 'snare': snare(w, gn != null ? gn : .2, D); break;
    case 'sourFall': sour(w, D); styGlide(w + .16, 784, 523, .6, .05, D); break;
    case 'splash': styNoise(w, .45, 'lowpass', 1300, .7, .22, .005, D); styNoise(w + .02, .28, 'bandpass', 2600, .8, .07, .005, D); break;
    case 'stick': { const g = A.createGain(); g.gain.value = (gn != null ? gn : .3) / .3; g.connect(D); stick(w, g); break; }
  }
}

function styPing(w, f, gain, D) {
  const o = A.createOscillator(), g = A.createGain(); o.type = 'sine'; o.frequency.value = f;
  g.gain.setValueAtTime(0, w); g.gain.linearRampToValueAtTime(gain, w + .003); g.gain.exponentialRampToValueAtTime(.0001, w + .28);
  o.connect(g); g.connect(D); o.start(w); o.stop(w + .32);
}
function styCreak(w, f0, f1, dur, gain, D) {
  const o = A.createOscillator(), f = A.createBiquadFilter(), g = A.createGain();
  o.type = 'sawtooth'; o.frequency.setValueAtTime(f0, w); o.frequency.exponentialRampToValueAtTime(f1, w + dur);
  f.type = 'bandpass'; f.frequency.value = 900; f.Q.value = 2.2;
  g.gain.setValueAtTime(0, w); g.gain.linearRampToValueAtTime(gain, w + .04); g.gain.setValueAtTime(gain * .8, w + dur * .7); g.gain.exponentialRampToValueAtTime(.0001, w + dur);
  o.connect(f); f.connect(g); g.connect(D); o.start(w); o.stop(w + dur + .05);
}
function styGlide(w, f0, f1, dur, gain, D) {
  const o = A.createOscillator(), g = A.createGain(); o.type = 'triangle';
  o.frequency.setValueAtTime(f0, w); o.frequency.exponentialRampToValueAtTime(f1, w + dur);
  g.gain.setValueAtTime(0, w); g.gain.linearRampToValueAtTime(gain, w + .03); g.gain.exponentialRampToValueAtTime(.0001, w + dur + .1);
  o.connect(g); g.connect(D); o.start(w); o.stop(w + dur + .15);
}
function styGull(w, D) {
  for (let j = 0; j < 2; j++) {
    const t0 = w + j * .17, o = A.createOscillator(), f = A.createBiquadFilter(), g = A.createGain(), l = A.createOscillator(), lg = A.createGain();
    o.type = 'triangle'; o.frequency.setValueAtTime(1400 - j * 80, t0); o.frequency.exponentialRampToValueAtTime(900, t0 + .16);
    l.frequency.value = 19; lg.gain.value = 28; l.connect(lg); lg.connect(o.frequency);
    f.type = 'bandpass'; f.frequency.value = 1250; f.Q.value = 1.1;
    g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(.032, t0 + .012); g.gain.exponentialRampToValueAtTime(.0001, t0 + .19);
    o.connect(f); f.connect(g); g.connect(D);
    o.start(t0); l.start(t0); o.stop(t0 + .22); l.stop(t0 + .22);
  }
}

// Generators: drumBeat, fifePhrase, drumRoll, steps, capstan, gulls, flame (and crackle, oars below). Tempos are in real
// time (the scene clock runs at Story.rate, so a scene-time interval is the real one times rate).
function styGenStart(k, c, s, sh) {
  const r = Story.rate, ring = !!c.ringOut;
  let D = ring ? STY.ring : STY.dest, gate = null;
  if (c.lowpass) {
    // a muffled tune is heard from one point of view (I1.2, through the spyglass): it ends with its shot, .12 s fade
    const f = A.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = c.lowpass; f.Q.value = .7;
    gate = A.createGain(); f.connect(gate); gate.connect(D); D = f;
  }
  const g = {k, next: s, end: Infinity, n: Infinity, i: 0, int: .1 * r, gain: c.gain != null ? c.gain : .1, dest: D, ring, done: false, t0: s, gate};
  if (k === 'drumBeat' || k === 'fifePhrase') {
    const bpm = c.bpm || 92, beat = 60 / bpm * r;
    // start on the beat of a drum already playing at this tempo (P10 into P11), and a new drum takes over from it
    for (const o of STY.gens) if (o.k === 'drumBeat' && !o.done && Math.abs(o.int - beat) < 1e-6 && o.next <= s + beat) {
      g.next = g.t0 = o.t0 + Math.ceil((s - o.t0) / beat - 1e-6) * beat;
      if (k === 'drumBeat') o.end = g.next;
    }
    if (k === 'drumBeat') {
      g.int = beat; g.n = c.beats || (c.until ? Infinity : 8);
      if (c.until === 'sceneEnd') g.end = Story.len;
    } else {
      g.notes = []; for (const m of c.measures || [0, 1]) for (const nt of MEL_MEASURES[m] || []) g.notes.push(nt);
      g.n = g.notes.length; g.e8 = 60 / bpm / 2; g.flat7 = !!c.flat7;
    }
  } else if (k === 'drumRoll') { g.int = r / 16; g.end = s + (c.dur || 2); g.from = c.from != null ? c.from : .04; g.to = c.to != null ? c.to : .1; }
  else if (k === 'steps') { g.int = (c.fast ? .25 : .5) * r; g.end = s + (c.dur || 1); }
  else if (k === 'capstan') { g.int = r / 3; g.end = s + (c.dur || 1); }
  else if (k === 'gulls') { g.n = c.n || 1; g.int = .85 * r; }
  else if (k === 'flame') { g.n = c.n || 5; g.int = c.gap || .25; }
  if (gate && sh) g.end = Math.min(g.end, sh.t + sh.dur);
  STY.gens.push(g);
}
// crackle and oars: repeating noise events with a level (gain, fadeIn) that a later cue of the same name ramps (to, fade).
function styRepeat(k, c, s) {
  let old = null;
  for (const o of STY.gens) if (o.k === k && !o.done) old = o;
  if (c.to != null && !c.loop && c.dur == null) {                       // a ramp of the playing one
    if (old) { old.r0 = styLvl(old, s); old.r1 = c.to; old.rt0 = s; old.rt1 = s + (c.fade || .5); }
    return;
  }
  if (old && k === 'crackle') { old.r0 = styLvl(old, s); old.r1 = c.gain != null ? c.gain : .1; old.rt0 = s; old.rt1 = s + Math.max(.3, c.fadeIn || .4); return; }
  if (old) old.end = s;
  const r = Story.rate;
  STY.gens.push({k, next: s, end: c.loop ? Infinity : s + (c.dur || 2), n: Infinity, i: 0, int: k === 'oars' ? 60 / 26 * r : r / 12,
    gain: c.gain != null ? c.gain : .05, t0: s, fadeIn: c.fadeIn || 0, r0: 0, r1: 0, rt0: 0, rt1: 0, dbl: !!c.double, dest: STY.dest, ring: false, done: false, gate: null});
}
function styLvl(L, s) {
  let g;
  if (L.rt1 > L.rt0 && s >= L.rt0) g = s >= L.rt1 ? L.r1 : L.r0 + (L.r1 - L.r0) * (s - L.rt0) / (L.rt1 - L.rt0);
  else g = L.gain * (L.fadeIn > 0 ? clamp((s - L.t0) / L.fadeIn, 0, 1) : 1);
  return g;
}
function styGen(g, hz, t, live) {
  let guard = 0;
  while (!g.done && g.next <= hz && guard++ < 64) {
    if (g.next >= g.end || g.i >= g.n) { styGenDone(g, live); break; }
    if (g.rt1 > 0 && g.r1 <= 0 && g.next >= g.rt1) { styGenDone(g, live); break; }
    if (live && g.next >= t - .1) styEmit(g, styWhen(g.next), g.next);
    styAdvance(g);
  }
  if (!g.done && (g.next >= g.end || g.i >= g.n)) styGenDone(g, live);
}
// A generator is spent. A muffled one shuts its gate at its end (its shot's cut), so its last notes do not ring over.
function styGenDone(g, live) {
  g.done = true;
  if (g.gate && live && g.end < Infinity) { const w = Math.max(A.currentTime, styWhen(g.end) - .12); g.gate.gain.setValueAtTime(1, w); g.gate.gain.linearRampToValueAtTime(0, w + .12); }
}
function styAdvance(g) {
  const r = Story.rate;
  if (g.k === 'fifePhrase') g.next += g.notes[g.i][1] * g.e8 * r;
  else if (g.k === 'crackle') g.next += g.int * (.45 + Math.random() * 1.1);
  else if (g.k === 'gulls') g.next += g.int * (.75 + Math.random() * .5);
  else g.next += g.int;
  g.i++;
}
function styEmit(g, w, s) {
  const D = g.dest, gn = g.gain;
  if (g.ring) STY.ringEnd = Math.max(STY.ringEnd, w + 1);
  switch (g.k) {
    case 'fifePhrase': {
      const nt = g.notes[g.i]; let m = nt[0] + 12;
      if (g.flat7 && (m === 78 || m === 66)) m--;                     // the older turn of the tune: F natural (bible 10.1)
      fifeTone(w, m, nt[1] * g.e8 * .92, gn, D); break;
    }
    case 'drumBeat': {                                                  // a plain march beat; a flam on 1 and 3
      const b = g.i % 4, acc = b === 0 ? 1 : b === 2 ? .85 : .66;
      if ((b === 0 || b === 2) && w - .028 > A.currentTime) snare(w - .028, gn * .42, D);
      snare(w, gn * acc, D); boom(w, gn * .5 * acc, 96, .17, D); break;
    }
    case 'drumRoll': {
      const u = clamp((s - g.t0) / Math.max(.01, g.end - g.t0), 0, 1), v = (g.from + (g.to - g.from) * u) * (.8 + Math.random() * .4);
      styNoise(w + (Math.random() - .5) * .008, .065, 'bandpass', 2100, .9, v, .002, D);
      if (g.i % 4 === 0) boom(w, v * .35, 150, .06, D);
      break;
    }
    case 'steps': styNoise(w, .07, 'lowpass', 430, .8, .07, .004, D); styNoise(w + .01, .09, 'bandpass', 1700, .7, .022, .006, D); break;
    case 'capstan':
      styNoise(w, .026, 'bandpass', 2600, 4, .1, .001, D); boom(w, .05, 150, .07, D);
      if (g.i % 2) styNoise(w + .05, .22, 'bandpass', 520, 5, .05, .02, D);
      break;
    case 'gulls': styGull(w, D); break;
    case 'flame': styNoise(w, .15, 'lowpass', 380, .7, .14, .012, D); styNoise(w, .12, 'bandpass', 900, .6, .035, .01, D); break;
    case 'crackle': {
      const v = styLvl(g, s); if (v <= .001) break;
      if (Math.random() < .1) styNoise(w, .09, 'bandpass', 700 + Math.random() * 600, 1.2, v * 1.3, .002, D);
      else styNoise(w, .015 + Math.random() * .035, 'highpass', 2500 + Math.random() * 3500, .7, v * (.3 + Math.random() * .7), .001, D);
      break;
    }
    case 'oars': {                                                      // the thole creaks, the blades bite, drips (26 a minute)
      for (let j = 0; j < (g.dbl ? 2 : 1); j++) {
        const w0 = w + j * .45, v = gn * (j ? .8 : 1);
        styNoise(w0, .1, 'bandpass', 1400, 7, v * .55, .01, D); styNoise(w0 + .14, .28, 'bandpass', 800, .8, v, .02, D); styNoise(w0 + .55, .24, 'highpass', 3000, .6, v * .25, .03, D);
      }
      break;
    }
  }
}

// The surf and wind beds: one looping source of W6's noise through a filter and a gain node (no seams), its level
// (and the surf's filter) automated STY_CHUNK s at a time, at most STY_LOOK s ahead; stopped at the scene's end.
function styBed(k, c, s) {
  let L = null;
  for (const o of STY.loops) if (o.k === k && !o.done) L = o;
  if (L) { if (c.gain != null) { L.r0 = styLvl(L, s); L.r1 = c.gain; L.rt0 = s; L.rt1 = s + Math.max(.6, c.fadeIn || 1); } return; }
  if (c.gain == null) return;
  const f = A.createBiquadFilter(), g = A.createGain(), src = A.createBufferSource();
  if (k === 'surf') { f.type = 'lowpass'; f.frequency.value = 480; f.Q.value = .6; } else { f.type = 'bandpass'; f.frequency.value = 420; f.Q.value = .9; }
  const until = Math.max(A.currentTime, styWhen(s));
  g.gain.value = 0; g.gain.setValueAtTime(0, until);
  src.buffer = styNoiseBuf(); src.loop = true;
  src.connect(f); f.connect(g); g.connect(STY.dest); src.start(until, Math.random() * 3.9);
  STY.loops.push({k, src, f, g, gain: c.gain, t0: s, fadeIn: c.fadeIn || (k === 'surf' ? 1.2 : .8), r0: 0, r1: 0, rt0: 0, rt1: 0, until, done: false, ph: Math.random() * 6});
}
function stySwell(L, s) {
  return L.k === 'surf' ? .62 + .38 * Math.sin(STY_TAU * s / 8 + L.ph) : .78 + .14 * Math.sin(STY_TAU * s / 11 + L.ph) + .08 * Math.sin(STY_TAU * s / 4.3 + 1);
}
function styLoop(L, until) {
  if (L.until < A.currentTime) L.until = A.currentTime;
  let guard = 0;
  while (L.until < until && guard++ < 8) {
    const T1 = L.until + STY_CHUNK, s = styTau(T1), sw = stySwell(L, s);
    L.g.gain.linearRampToValueAtTime(Math.max(0, styLvl(L, s) * sw), T1);
    if (L.k === 'surf') L.f.frequency.linearRampToValueAtTime(300 + 420 * sw, T1);
    L.until = T1;
    if (L.rt1 > 0 && L.r1 <= 0 && s >= L.rt1) { L.done = true; L.src.stop(T1 + .05); break; }
  }
}

// The end of a scene: ring-outs are scheduled to their end now; on a normal end they play on under the next card (their
// gain is let go at a later scene's start, once they are over), and a skip fades them with the bus (narrative 2.8). The
// beds get .75 s more level and stop once the bus has faded (.5 s, or .15 s after a skip) as newStoryBus replaces it.
function styAudioEnd(skipped) {
  styResume();
  if (A && STY.bus) {
    for (const g of STY.gens) {
      if (!g.ring || g.done) continue;
      let guard = 0;
      while (!(g.next >= g.end || g.i >= g.n) && guard++ < 400) { if (!skipped && g.next >= Story.t - .1 && !STY.seeking) styEmit(g, styWhen(g.next), g.next); styAdvance(g); }
    }
    const now = A.currentTime;
    if (!skipped) for (const L of STY.loops) styLoop(L, now + .75);
    for (const L of STY.loops) if (!L.done) L.src.stop(now + (skipped ? .5 : 1.1));
    if (skipped) STY.ring.gain.setTargetAtTime(0, now, .05);
    STY.rings.push({n: STY.ring, end: skipped ? now + .6 : Math.max(now, STY.ringEnd) + .3});
    newStoryBus(skipped ? .15 : .5);
  }
  STY.bus = STY.muf = STY.dest = STY.ring = null; STY.gens = []; STY.loops = [];
}
