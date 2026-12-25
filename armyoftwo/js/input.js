'use strict';
/* The Army of Two: input. Owner: W4 (controls, timing and audio). See aot/contracts.md B.8 and B.10.
   cv, cx, view, toWorld, toScene, touchUI and the HUD hit zones (Layout) live in view.js (W5).
   Every tap is judged at the moment the player made it (the event's own timestamp, C1), and during a round against
   the music heard at that moment (C2), less the player's own tap offset (C3). */
let lastFramePerf = performance.now();          // kept: the test tools assign it; the clock of the fallback below
let inputReady = document.readyState !== 'loading';                     // listeners wait for every script (P6)
addEventListener('DOMContentLoaded', () => { inputReady = true; });
// The performance.now() time of an event: its timeStamp when that is sane (WebKit has reported drifting and offset
// timestamps in some setups), else now. No event (tests and bots call press(lane)) means now.
function eventTime(e) {
  const now = performance.now(), ts = e && e.timeStamp;
  return ts > 0 && ts <= now + 2 && now - ts < 1000 ? ts : now;
}
// The chart time of an input. e (optional) is the DOM event.
// - During a round with the song clock running: the chart time being heard when the player tapped.
// - With real frame times: the time on screen when the player tapped (the frame of lastFrameTs shows S.clock from
//   lastFrameTs + VIS_LAT on).
// - Otherwise (no audio clock and a synthetic frame clock, as in the test tools): the old wall-clock estimate.
function inputClock(e) {
  const ts = eventTime(e), off = e ? Settings.inputOffset() : 0;
  if (S.mode === 'play' && songLive()) return songAt(ts) - off;
  if (e && frameTrust) return S.clock + clamp((ts - lastFrameTs - VIS_LAT) / 1000, -.1, .1) - off;
  return S.clock + clamp((ts - lastFramePerf) / 1000, 0, .05) - off;
}
function beatPulse() { if (S.mode !== 'play') return 0; const x = (S.clock - S.origin) / (S.e8 * 2); if (x < -4) return 0; return Math.max(0, 1 - (x - Math.floor(x)) * 3.5); }
function laneOfSisters() { let best = 0; for (let i = 1; i < 3; i++) if (Math.abs(LANES[i] - S.sisX) < Math.abs(LANES[best] - S.sisX)) best = i; return best; }
// Where a press shows: the far end of Rebecca's fife (lane 0) or Abigail's drum head (lane 1) as drawn in the last
// frame (heroAnchor, B.4; before the pair's first frame, its estimate at S.sisX). The rings and the notes start there.
// One point, refilled per press.
const RING_PT = {x: 0, y: 0};

function press(lane, e) {
  if (S.mode === 'title') {
    initAudio();
    if (lane === 0) { S.animF = 1; let k = S.toyK % 64; while (MEL[k] == null) k = (k + 1) % 64; S.toyK = k + 1; if (A) playerFife(A.currentTime, MEL[k] + 12, .28, .2); }
    else { S.animD = 1; if (A) snare(A.currentTime, .35); }
    S.toy = Math.min(70, S.toy + 9);
    heroAnchor(lane, RING_PT);
    S.rings.push({x: RING_PT.x, y: RING_PT.y, r: 10, life: 1, lane, big: false});
    return;
  }
  if (S.mode !== 'play' || S.paused) return;
  const t = inputClock(e);
  if (lane === 0) S.animF = 1; else S.animD = 1;
  let best = null, bd = 9;
  for (let i = S.ni; i < S.notes.length; i++) {
    const n = S.notes[i];
    if (n.t > t + GOOD) break;
    if (n.st !== 0 || n.lane !== lane) continue;
    const d = Math.abs(n.t - t);
    if (d < bd) { bd = d; best = n; }
  }
  heroAnchor(lane, RING_PT);
  const sx = RING_PT.x, sy = RING_PT.y;
  if (best && bd <= GOOD) {
    const perfect = bd <= PERFECT;
    best.st = 1; best.ht = S.clock;
    if (e) S.stats.errs.push(t - best.t);          // the player's own timing, for Settings.autoTune (C3)
    S.combo++; S.maxCombo = Math.max(S.maxCombo, S.combo);
    const call = S.combo === 10 ? 'Steady!' : S.combo === 25 ? 'Fearsome!' : S.combo === 50 ? 'Legendary!' : S.combo === 100 ? 'The whole county marches!' : '';
    if (call) { pop(call, S.sisX, 418, '#ffe08a', 38); if (A) gridFanfare([91, 95, 98], .12); }
    const mult = 1 + Math.min(2, Math.floor(S.combo / 10) * .5);
    S.score += Math.round((perfect ? 300 : 120) * mult);
    S.stats[perfect ? 'perfect' : 'good']++;
    S.meter = clamp(S.meter + (perfect ? 3.6 : 2.2) + Math.min(2, S.combo * .04), 0, 100);
    if (A) {
      if (lane === 0) {
        // the melody note's own length (AU2): the hit ends where the tune's next note begins, on the song clock when it
        // runs, so it never sounds over a note of another pitch; .17 leads the guide by a few dB in the mix (AU4)
        const k = Math.round((best.t - S.origin) / S.e8), len = MEL_LEN[((k % 64) + 64) % 64] || 1;
        const end = songLive() ? atSong(best.t + len * S.e8) : A.currentTime + len * S.e8 * .92;
        duckGuide(k); playerFife(A.currentTime, best.midi + 12, Math.max(.06, end - A.currentTime - .06), .17);
      } else snare(A.currentTime, .38);
    }
    scare(perfect ? 1 : .55);
    if (perfect) {
      // a note flies to the lead barge of the lane the sisters chose (C4: intent, not where they happen to be)
      let tb = null;
      for (const b of S.boats) if (b.st === 'row' && !b.story && b.lane === S.lane && (!tb || b.p > tb.p)) tb = b;
      if (tb) { const q = boatXY(tb), ty = q.y - 40 * boatScale(tb); S.parts.push({type: 'note', x: sx, y: sy, vx: (q.x - sx) / .6, vy: (ty - sy) / .6, life: .6, max: .6, size: 22, c: lane ? '#ffb4a4' : '#ffe08a', glyph: '♪'}); }
    }
    S.rings.push({x: sx, y: sy, r: 10, life: 1, lane, big: perfect});
    pop(perfect ? 'Huzzah!' : 'Good', S.sisX, JUDGE_Y, perfect ? '#ffe08a' : '#ffffff', perfect ? 30 : 24, true);
    burst(HIT_X, ROW_Y[lane], lane === 0 ? '#ffd36b' : '#ff6b5a', perfect ? 16 : 9);
    if (lane === 0) for (let k = 0; k < 2; k++) S.parts.push({type: 'note', x: sx, y: sy, vx: rand(-20, 20), vy: rand(-60, -40), life: 1.6, max: 1.6, size: rand(18, 26), c: '#fff3c4', glyph: perfect ? '♫' : '♪'});
  } else {
    if (A) { if (lane === 0) playerFife(A.currentTime, melAt(Math.floor((t - S.origin) / S.e8)) + 12, .1, .07); else snare(A.currentTime, .14); }
    if (!(resumeLeft() > 0)) meterLoss(1);                       // drumming along with a resume count-in is free
  }
}

// The sisters dash between the three dunes (called every step from update()): an exact, frame-rate independent
// damped spring toward the chosen dune (controls-perf C4: w 26, at most 3600 px/s), so the new lane counts in about
// 67 ms (one lane) or 150-167 ms (two). Damping .9 rather than C4's .8: the dash ends without overshooting (.8 skidded
// 5 px past the dune and then snapped back in one frame), settling within 1 px in about 230 ms (one lane) or 320 ms
// (two), where it snaps. Turning back mid-dash sheds most of the speed, so the pair answers the new direction at once.
// S.running 1 while dashing, then decays at 6/s; S.arriveT: seconds since the pair last arrived at a lane (B.1);
// S.lean: radians about the feet, + = head to screen right; S.runPhase: the run cycle in cycles, wrapping at 1.
const SIS = {w: 26, z: .9, vmax: 3600, snap: 1, snapV: 60, turn: .35};
function updateSisters(dt) {
  const target = LANES[S.lane];
  if (S.lastLane !== S.lane) {
    S.lastLane = S.lane;
    if (S.sisV * (target - S.sisX) < 0 && Math.abs(S.sisV) > 1000) S.sisV *= SIS.turn;      // turning back mid-dash
    if (S.mode === 'play') kickDust(S.sisX, -Math.sign(target - S.sisX));
  }
  S.arriveT += dt;
  if ((S.sisX !== target || S.sisV !== 0) && dt > 0) {
    const w = SIS.w, z = SIS.z, wd = w * Math.sqrt(1 - z * z);
    const e = S.sisX - target, a = Math.exp(-z * w * dt), cs = Math.cos(wd * dt), sn = Math.sin(wd * dt);
    const B = (S.sisV + z * w * e) / wd;
    let nx = target + a * (e * cs + B * sn);
    S.sisV = a * (-z * w * (e * cs + B * sn) + wd * (B * cs - e * sn));
    const lim = SIS.vmax * dt; nx = S.sisX + clamp(nx - S.sisX, -lim, lim); S.sisV = clamp(S.sisV, -SIS.vmax, SIS.vmax);
    S.sisX = nx;
    if (Math.abs(S.sisX - target) < SIS.snap && Math.abs(S.sisV) < SIS.snapV) { S.sisX = target; S.sisV = 0; S.arriveT = 0; }
  }
  const sp = Math.abs(S.sisV);
  S.running = sp > 40 ? 1 : Math.max(0, S.running - dt * 6);
  S.lean = lerp(S.lean, clamp(S.sisV / SIS.vmax, -1, 1) * .2, 1 - Math.exp(-dt * 18));
  if (Math.abs(S.lean) < 1e-4) S.lean = 0;
  S.runPhase = (S.runPhase + dt * (6 + sp / 160) / (2 * Math.PI)) % 1;
}

// Move one lane (dir -1 | 1) or to lane abs. It steps from the lane the sisters are heading for, so a quick double
// press moves two lanes (input buffering).
function move(dir, abs) {
  if (S.mode !== 'play' || S.paused) return;
  const nl = abs != null ? abs : clamp(S.lane + dir, 0, 2);
  if (nl !== S.lane) { S.lane = nl; S.running = 1; }
}

const KEYMAP = {KeyF: e => press(0, e), KeyD: e => press(0, e), KeyJ: e => press(1, e), KeyK: e => press(1, e),
  ArrowLeft: () => move(-1), ArrowRight: () => move(1), KeyA: () => move(-1), KeyL: () => move(1),
  Digit1: () => move(0, 0), Digit2: () => move(0, 1), Digit3: () => move(0, 2), Space: () => grandHuzzah()};
// keyNav: the player is using the keyboard (the last input was a key, not a pointer), so a card that redraws itself
// gives the focus back to the control that was pressed (Settings.open).
let keyNav = false;
addEventListener('pointerdown', () => { keyNav = false; }, true);
// A scene's skip hold (B.10): the keys (e.code, or e.key when a keyboard gives no code) and the primary pointer that
// went down in the scene and are not up yet. Only their ups and cancels go to Story.skip, so a key that started the
// scene from a card (Enter) or a finger already on the glass never ends, or counts as, a press of the scene.
const skipKeys = new Set();
let skipPtr = null;
addEventListener('keydown', e => {
  if (!inputReady || e.repeat) return;                         // key repeats never reach the game (K1)
  if (e.ctrlKey || e.metaKey || e.altKey) return;              // browser shortcuts pass through, never judged (C1)
  keyNav = true;
  // a playing scene takes every key (B.10); once it has ended (S.mode is never left at 'story'), keys reach the cards.
  // Story.skip(key, phase, zone): a key held down skips (K1's hold-to-skip; the director times the hold), so each key
  // goes down here and up in the keyup listener below.
  if (S.mode === 'story' && Story.active) { e.preventDefault(); skipKeys.add(e.code || e.key); Story.skip(e.key, 'down', null); return; }
  if (S.mode === 'calibrate') { Settings.calKey(e); return; }
  const tg = e.target, a = document.activeElement, shown = !overlay.classList.contains('hide');
  if (shown && e.code === 'Escape') {                          // Escape presses the card's way back (data-esc), if any
    const b = card.querySelector('[data-esc]'); if (b) { e.preventDefault(); b.click(); return; }
  }
  if (tg && tg.tagName === 'INPUT') return;                    // a settings slider keeps its keys
  if (shown) {
    // B.10: Enter or Space presses the control the player has focused (Tab), by the browser's own activation, or else
    // the card's first button
    const focused = a && a !== document.body && card.contains(a) && /^(BUTTON|A|SELECT|TEXTAREA)$/.test(a.tagName);
    if (e.code === 'Enter' || e.code === 'Space') {
      if (focused) return;
      const b = card.querySelector('.btn'); if (b) { e.preventDefault(); b.click(); } return;
    }
  } else if (a && a !== document.body && card.contains(a)) a.blur();   // a hidden card's button never takes a key
  if ((e.code === 'Escape' || e.code === 'KeyP') && S.mode === 'play') { togglePause(); return; }
  const f = KEYMAP[e.code]; if (f) { e.preventDefault(); f(e); }
});
// A key let go during a scene ends its hold (B.10), whatever modifiers are down by then: a hold must never outlive its
// key. (e.key may differ from the down's, 'F' for 'f' after a Shift: the director compares keys case-insensitively.)
addEventListener('keyup', e => {
  if (!skipKeys.delete(e.code || e.key) || !inputReady || S.mode !== 'story' || !Story.active) return;
  e.preventDefault(); Story.skip(e.key, 'up', null);
});
// K1: leaving the window (another app, a notification) pauses a round, and lets go of a scene's skip hold (the key or
// finger that held it may come up where the page never hears it)
addEventListener('blur', () => {
  if (!inputReady) return;
  if (S.mode === 'play' && !S.paused) togglePause();
  else if (S.mode === 'story' && Story.active) { skipKeys.clear(); skipPtr = null; Story.skip('blur', 'cancel', null); }
});

// Pointers (C5). The music rows answer at once and take several fingers; the dunes follow a finger or the mouse
// (captured, so a drag may leave the canvas), and a quick flick moves one lane. On a phone whose letterbox bars are
// wide enough, the left bar is a fife pad and the right bar a drum pad (W5 draws them).
const drags = new Map();                                       // pointerId -> {x0, lx, lt, v, moved, lane0}
// A touch in a letterbox bar is that bar's pad only while the pads are drawn (Layout.pads, set by main.js resize).
// Where they are not (a notched phone's bars are too narrow for them) a touch in a bar does nothing at all: no note,
// no ring, no dash, no pause.
function padHit(p, touch) {
  return touch && Layout.pads && (p.x < 0 || p.x > W) ? (p.x < 0 ? 'fife' : 'drum') : null;
}
cv.addEventListener('pointerdown', e => {
  e.preventDefault();
  if (!inputReady) return;
  const touch = e.pointerType === 'touch', p = toWorld(e), h = touch && (p.x < 0 || p.x > W) ? padHit(p, touch) : Layout.hit(p, {touch});
  // a scene: a finger or button held down skips (B.10), and the zone it came down on tells the director a tap on the
  // music rows from one on the sea. Primary pointers only (a multi-touch gesture is one press), captured so that the
  // up always comes back here.
  if (S.mode === 'story' && Story.active) {
    if (e.isPrimary !== false) { skipPtr = e.pointerId; try { cv.setPointerCapture(e.pointerId); } catch (err) {} Story.skip('pointer', 'down', h); }
    return;
  }
  if (S.mode === 'calibrate') { Settings.calTap(e); return; }
  if (S.mode === 'title') { if (h === 'fife' || h === 'drum') press(h === 'fife' ? 0 : 1, e); return; }
  if (S.mode !== 'play') return;
  if (h === 'pause') { togglePause(); return; }
  if (S.paused) return;
  if (h === 'huzzah') { grandHuzzah(); return; }
  if (h === 'fife' || h === 'drum') { press(h === 'fife' ? 0 : 1, e); return; }
  if (h === 'field') {
    const q = toScene(p);                                      // through the camera of the last frame (focus zooms)
    try { cv.setPointerCapture(e.pointerId); } catch (err) {}
    drags.set(e.pointerId, {x0: q.x, lx: q.x, lt: eventTime(e), v: null, moved: false, lane0: S.lane});
    move(0, Layout.lane(q.x));                                 // provisional: a flick replaces it
  }
}, {passive: false});
cv.addEventListener('pointermove', e => {
  const d = drags.get(e.pointerId);
  if (!d || S.mode !== 'play' || S.paused) return;
  const x = toScene(toWorld(e)).x, cur = S.lane, nxt = clamp(cur + Math.sign(x - LANES[cur]), 0, 2);
  dragSpeed(d, x, eventTime(e));
  // hysteresis: the finger must cross 60% of the way to the next dune
  if (nxt !== cur && Math.abs(x - LANES[cur]) > .6 * Math.abs(LANES[nxt] - LANES[cur])) { move(0, nxt); d.moved = true; }
});
// the finger's recent speed (world px/ms), smoothed over the last few moves (the browser may merge moves per frame)
function dragSpeed(d, x, t) {
  if (!(t > d.lt) || x === d.lx) return;
  const v = (x - d.lx) / (t - d.lt); d.v = d.v == null ? v : d.v * .4 + v * .6; d.lx = x; d.lt = t;
}
function endDrag(e) {
  // a scene's skip hold ends with its pointer: lifted ('up'), or taken away by the browser ('cancel')
  if (skipPtr !== null && e.pointerId === skipPtr) {
    skipPtr = null;
    if (S.mode === 'story' && Story.active) Story.skip('pointer', e.type === 'pointerup' ? 'up' : 'cancel', null);
  }
  const d = drags.get(e.pointerId); if (!d) return;
  drags.delete(e.pointerId);
  if (e.type !== 'pointerup' || d.moved || S.mode !== 'play' || S.paused) return;
  // a flick moves one lane from where the pair stood when the finger came down (it replaces the tap's move): 50 world
  // px or more, still moving at .8 px/ms or more when the finger lifts
  const x = toScene(toWorld(e)).x, t = eventTime(e); dragSpeed(d, x, t);
  const dx = x - d.x0, v = t - d.lt < 80 && d.v != null ? d.v : 0;
  if (Math.abs(dx) > 50 && Math.abs(v) > .8 && Math.sign(v) === Math.sign(dx)) move(0, clamp(d.lane0 + Math.sign(dx), 0, 2));
}
cv.addEventListener('pointerup', endDrag); cv.addEventListener('pointercancel', endDrag); cv.addEventListener('lostpointercapture', endDrag);
cv.addEventListener('contextmenu', e => e.preventDefault());
document.addEventListener('gesturestart', e => e.preventDefault());   // Safari pinch (with touch-action: none)
// Audio unlocks on the gestures WebKit accepts (C5): pointerup, touchend or a key, until the context runs.
function unlockAudio(e) {
  if (!inputReady || !e.isTrusted || S.paused) return;
  initAudio();
  if (A && A.state === 'running') { removeEventListener('pointerup', unlockAudio, true); removeEventListener('touchend', unlockAudio, true); removeEventListener('keydown', unlockAudio, true); }
}
addEventListener('pointerup', unlockAudio, true); addEventListener('touchend', unlockAudio, true); addEventListener('keydown', unlockAudio, true);
