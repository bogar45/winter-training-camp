'use strict';
/* The Army of Two: input. Owner: W4 (controls, timing and audio). See aot/contracts.md B.8 and B.10.
   cv, cx, view, toWorld, toScene, touchUI and the HUD hit zones (Layout) live in view.js (W5). */
let lastFramePerf = performance.now();          // kept: the test tools assign it; C1 judges from lastFrameTs instead
// The chart time of an input. e (optional) is the DOM event; tests call press(lane) with no event.
function inputClock(e) { return S.clock + clamp((performance.now() - lastFramePerf) / 1000, 0, .05); }
function beatPulse() { if (S.mode !== 'play') return 0; const x = (S.clock - S.origin) / (S.e8 * 2); if (x < -4) return 0; return Math.max(0, 1 - (x - Math.floor(x)) * 3.5); }
function laneOfSisters() { let best = 0; for (let i = 1; i < 3; i++) if (Math.abs(LANES[i] - S.sisX) < Math.abs(LANES[best] - S.sisX)) best = i; return best; }

function press(lane, e) {
  if (S.mode === 'title') {
    initAudio();
    if (lane === 0) { S.animF = 1; let k = S.toyK % 64; while (MEL[k] == null) k = (k + 1) % 64; S.toyK = k + 1; if (A) fifeTone(A.currentTime, MEL[k] + 12, .28, .2); }
    else { S.animD = 1; if (A) snare(A.currentTime, .35); }
    S.toy = Math.min(70, S.toy + 9);
    S.rings.push({x: S.sisX + (lane ? 36 : -84), y: 520, r: 10, life: 1, lane, big: false});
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
  const sx = S.sisX + (lane === 0 ? -84 : 36);
  if (best && bd <= GOOD) {
    const perfect = bd <= PERFECT;
    best.st = 1; best.ht = S.clock;
    S.combo++; S.maxCombo = Math.max(S.maxCombo, S.combo);
    const call = {10: 'Steady!', 25: 'Fearsome!', 50: 'Legendary!', 100: 'The whole county marches!'}[S.combo];
    if (call) { pop(call, S.sisX, 418, '#ffe08a', 38); if (A) fanfare(A.currentTime + .05, [79, 83, 86]); }
    const mult = 1 + Math.min(2, Math.floor(S.combo / 10) * .5);
    S.score += Math.round((perfect ? 300 : 120) * mult);
    S.stats[perfect ? 'perfect' : 'good']++;
    S.meter = clamp(S.meter + (perfect ? 3.6 : 2.2) + Math.min(2, S.combo * .04), 0, 100);
    if (A) { if (lane === 0) fifeTone(A.currentTime, best.midi + 12, S.e8 * 1.5, .2); else snare(A.currentTime, .38); }
    scare(perfect ? 1 : .55);
    if (perfect) {
      const sl = laneOfSisters(), tb = S.boats.filter(b => b.st === 'row' && b.lane === sl).sort((a, b) => b.p - a.p)[0];
      if (tb) { const q = boatXY(tb), ty = q.y - 40 * boatScale(tb); S.parts.push({type: 'note', x: sx, y: 486, vx: (q.x - sx) / .6, vy: (ty - 486) / .6, life: .6, max: .6, size: 22, c: lane ? '#ffb4a4' : '#ffe08a', glyph: '♪'}); }
    }
    S.rings.push({x: sx, y: 520, r: 10, life: 1, lane, big: perfect});
    pop(perfect ? 'Huzzah!' : 'Good', S.sisX, 470, perfect ? '#ffe08a' : '#ffffff', perfect ? 30 : 24, true);
    burst(HIT_X, ROW_Y[lane], lane === 0 ? '#ffd36b' : '#ff6b5a', perfect ? 16 : 9);
    if (lane === 0) for (let k = 0; k < 2; k++) S.parts.push({type: 'note', x: sx, y: 486, vx: rand(-20, 20), vy: rand(-60, -40), life: 1.6, max: 1.6, size: rand(18, 26), c: '#fff3c4', glyph: perfect ? '♫' : '♪'});
  } else {
    if (A) { if (lane === 0) fifeTone(A.currentTime, melAt(Math.floor((t - S.origin) / S.e8)) + 12, .1, .07); else snare(A.currentTime, .14); }
    S.meter = clamp(S.meter - 1, 0, 100);
  }
}

// The sisters dash between the three dunes (called every frame from update()).
// S.running 1 while dashing, then decays; S.arriveT: seconds since the pair last arrived at a lane (B.1).
function updateSisters(dt) {
  const target = LANES[S.lane];
  const dx = target - S.sisX;
  S.arriveT += dt;
  if (Math.abs(dx) > 1) { S.sisX += Math.sign(dx) * Math.min(Math.abs(dx), 1500 * dt); S.running = 1; }
  else { if (S.running === 1) S.arriveT = 0; S.sisX = target; S.running = Math.max(0, S.running - dt * 6); }
}

function move(dir, abs) {
  if (S.mode !== 'play' || S.paused) return;
  const nl = abs != null ? abs : clamp(S.lane + dir, 0, 2);
  if (nl !== S.lane) { S.lane = nl; S.running = 1; }
}

const KEYMAP = {KeyF: () => press(0), KeyD: () => press(0), KeyJ: () => press(1), KeyK: () => press(1),
  ArrowLeft: () => move(-1), ArrowRight: () => move(1), KeyA: () => move(-1), KeyL: () => move(1),
  Digit1: () => move(0, 0), Digit2: () => move(0, 1), Digit3: () => move(0, 2), Space: () => grandHuzzah()};
addEventListener('keydown', e => {
  if (e.repeat) return;
  // a playing scene takes every key (B.10); once it has ended (S.mode is never left at 'story'), keys reach the cards
  if (S.mode === 'story' && Story.active) { e.preventDefault(); Story.skip(e.key); return; }
  if ((e.code === 'Enter' || e.code === 'Space') && !overlay.classList.contains('hide')) {
    const b = card.querySelector('.btn'); if (b) { e.preventDefault(); b.click(); } return;
  }
  if ((e.code === 'Escape' || e.code === 'KeyP') && S.mode === 'play') { togglePause(); return; }
  const f = KEYMAP[e.code]; if (f) { e.preventDefault(); f(); }
});

cv.addEventListener('pointerdown', e => {
  e.preventDefault();
  if (S.mode === 'story' && Story.active) { if (e.isPrimary !== false) Story.skip('pointer'); return; }   // multi-touch = one press
  const p = toWorld(e), h = Layout.hit(p);
  if (S.mode === 'title') { if (h === 'fife' || h === 'drum') press(h === 'fife' ? 0 : 1, e); return; }
  if (S.mode !== 'play') return;
  if (h === 'pause') { togglePause(); return; }
  if (h === 'huzzah') { grandHuzzah(); return; }
  if (h === 'fife' || h === 'drum') { press(h === 'fife' ? 0 : 1, e); return; }
  if (h === 'field') move(0, Layout.lane(p.x));    // C5: Layout.lane(toScene(p).x), drags and flicks
});
