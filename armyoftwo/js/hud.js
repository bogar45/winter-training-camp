'use strict';
/* The Army of Two: the HUD panels and the music strip (highway). Owner: W5 (render pipeline).
   Panel geometry comes from Layout (view.js), which input.js also uses for hit-testing (aot/contracts.md B.8).
   Both keep today's layout and meaning (art-spec Q5). What never changes is painted once into private canvases at the
   target canvas's own device resolution and blitted at whole device pixels (R4, R9): the strip's paper, rules and
   labels, the three panels. Text that changes (score, counts, the meter line) is repainted only when it changes, the
   cameo at 12 Hz. The note heads are sprites too, drawn at each note's sub-pixel x so they glide evenly. Live each
   frame: the beat lines (two paths), the targets, the hit pops, the meter bar, the count-in. These caches are screen
   furniture, not Art.cache entries; render.js counts their bytes into Art.cache's limit (RENDER_ST.cacheBytes(), set
   as Art.cache.ext every frame). */

// The canvas the HUD draws on: device px per screen unit, the whole-pixel origin, the frame's whole-pixel shake, and
// the screen transform in use (render() sets them every frame; drawn without render(), they follow view).
const HUD_RES = {s: 0, ox: 0, oy: 0, sx: 0, sy: 0, tx: 0, ty: 0};
function hudFrame() { const R = HUD_RES; if (R.s === 0) { R.s = deviceScale(); R.ox = Math.round(view.ox); R.oy = Math.round(view.oy); R.sx = R.sy = 0; R.tx = R.ox; R.ty = R.oy; } }
// A private cache of the screen rect (x, y, w, h): repainted when its key or the scale changes; paint(g) draws in
// screen units. Blitted 1:1 at whole device pixels, so it looks exactly like drawing it in place. The cache holds its
// rect relative to the origin (rx, ry: whole device px from HUD_RES.ox/oy, which are whole), so a resize that moves
// the picture but keeps the scale (a browser tab bar, Split View, a wider window) blits it at the new origin.
// HUD_FONTS.gen counts finished web-font loads: text painted with the fallback font before "IM Fell English"
// arrived is repainted once it has (base drew text live, so it switched fonts on the next frame); main.js also
// redraws a paused picture when it changes.
const HUD_CACHES = [], HUD_FONTS = {gen: 0};
if (document.fonts && document.fonts.addEventListener) document.fonts.addEventListener('loadingdone', () => { HUD_FONTS.gen++; });
function hudCache(x, y, w, h) { const e = {x, y, w, h, cv: null, g: null, key: NaN, s: 0, fg: 0, rx: 0, ry: 0}; HUD_CACHES.push(e); return e; }
function hudReady(e, key, paint) {
  const s = HUD_RES.s;
  if (e.key === key && e.s === s && e.fg === HUD_FONTS.gen && e.cv !== null) return e;
  // the rect's whole-pixel bounds relative to the origin (the origin is whole, so they depend on the scale only)
  const X0 = e.x * s, Y0 = e.y * s, rx = Math.floor(X0), ry = Math.floor(Y0);
  const w = Math.max(1, Math.ceil(X0 + e.w * s) - rx), h = Math.max(1, Math.ceil(Y0 + e.h * s) - ry);
  if (e.cv === null) { e.cv = document.createElement('canvas'); }
  if (e.cv.width !== w || e.cv.height !== h) { e.cv.width = w; e.cv.height = h; e.g = e.cv.getContext('2d'); }
  else { if (e.g === null) e.g = e.cv.getContext('2d'); e.g.setTransform(1, 0, 0, 1, 0, 0); e.g.clearRect(0, 0, w, h); }
  e.g.setTransform(s, 0, 0, s, -rx, -ry);
  paint(e.g, key);
  e.key = key; e.s = s; e.fg = HUD_FONTS.gen; e.rx = rx; e.ry = ry;
  return e;
}
function hudBlit(c, e, a) {
  const R = HUD_RES, X = R.ox + e.rx + R.sx, Y = R.oy + e.ry + R.sy;
  c.setTransform(1, 0, 0, 1, 0, 0);
  if (a !== 1) { c.globalAlpha = a; c.drawImage(e.cv, X, Y); c.globalAlpha = 1; }
  else c.drawImage(e.cv, X, Y);
  c.setTransform(R.s, 0, 0, R.s, R.tx, R.ty);
}
function hudBytes() {
  let b = 0;
  for (let i = 0; i < HUD_CACHES.length; i++) { const c = HUD_CACHES[i].cv; if (c !== null) b += c.width * c.height * 4; }
  for (let i = 0; i < 4; i++) { const c = NOTE_SPR.cv[i]; if (c !== null) b += c.width * c.height * 4; }
  return b;
}
const HUD_TAU = Math.PI * 2;

// Lining figures. IM Fell's figures are old style: its 1 is a small capital I, its 0 a small o, so '11 / 11' reads as
// 'II / II'. Words keep IM Fell English SC; a label's number runs (digits with their commas and points, a '×' before
// them, a ' / ' between two of them) are set in a lining serif at HUD_NUM.k of the label's size, on the same baseline
// (its figures stand about as tall as IM Fell's capitals). Labels are painted into the HUD's private caches when they
// change, so this runs then, never per frame; each width is measured once per text and font (again after a web font
// arrives: HUD_FONTS.gen).
const HUD_NUM = {k: .95, fam: '"Times New Roman", "Liberation Serif", "Nimbus Roman", serif', gen: -1, w: new Map(), f: new Map(),
  a: new Int32Array(24), b: new Int32Array(24), n: new Uint8Array(24)};
function hudNumFont(size, italic) {
  const key = italic ? -size : size; let f = HUD_NUM.f.get(key);
  if (f === undefined) { f = (italic ? 'italic ' : '') + Math.round(size * HUD_NUM.k * 10) / 10 + 'px ' + HUD_NUM.fam; HUD_NUM.f.set(key, f); }
  return f;
}
function hudTextW(g, font, t) {
  const R = HUD_NUM;
  if (R.gen !== HUD_FONTS.gen) { R.gen = HUD_FONTS.gen; R.w.clear(); }
  const k = font + '|' + t; let w = R.w.get(k);
  if (w === undefined) { g.font = font; w = g.measureText(t).width; if (R.w.size >= 512) R.w.clear(); R.w.set(k, w); }
  return w;
}
function hudDigit(s, i) { const c = s.charCodeAt(i); return c >= 48 && c <= 57; }
function hudNumAt(s, i) { return hudDigit(s, i) || (s.charCodeAt(i) === 215 && hudDigit(s, i + 1)); }
// Splits s into word and number runs: HUD_NUM.a/b hold each run's bounds, n is 1 for a number run. Returns the count.
function hudRuns(s) {
  const R = HUD_NUM, L = s.length; let k = 0, i = 0;
  while (i < L && k < 24) {
    const a = i, num = hudNumAt(s, i);
    i++;
    if (num) {
      while (i < L) {
        const c = s.charCodeAt(i);
        if (c >= 48 && c <= 57) i++;
        else if ((c === 44 || c === 46) && hudDigit(s, i + 1)) i++;
        else if (c === 32 && s.charCodeAt(i + 1) === 47 && s.charCodeAt(i + 2) === 32 && hudDigit(s, i + 3)) i += 3;
        else break;
      }
    } else while (i < L && !hudNumAt(s, i)) i++;
    R.a[k] = a; R.b[k] = i; R.n[k] = num ? 1 : 0; k++;
  }
  return k;
}
// fillText for a HUD label in font (size px, its family IM Fell), its number runs in lining figures; align 'left',
// 'center' or 'right' as textAlign would place the whole label; stroke: strokeText instead (a halo, with the caller's
// lineWidth and strokeStyle). Returns the label's width.
function hudFill(g, s, x, y, font, size, align, italic, stroke) {
  const R = HUD_NUM, k = hudRuns(s), nf = hudNumFont(size, italic);
  let w = 0;
  for (let j = 0; j < k; j++) w += hudTextW(g, R.n[j] ? nf : font, s.slice(R.a[j], R.b[j]));
  let X = align === 'center' ? x - w / 2 : align === 'right' ? x - w : x;
  g.textAlign = 'left';
  for (let j = 0; j < k; j++) {
    const f = R.n[j] ? nf : font, t = s.slice(R.a[j], R.b[j]);
    g.font = f; if (stroke) g.strokeText(t, X, y); else g.fillText(t, X, y);
    X += hudTextW(g, f, t);
  }
  return w;
}

// ---- the music strip (layer 22) ----
const STRIP_C = {bg: hudCache(0, HW_Y - 3, W, H - HW_Y + 3), labels: hudCache(0, ROW_Y[0] - 20, 120, ROW_Y[1] + 24 - (ROW_Y[0] - 20)),
  combo: hudCache(HIT_X - 120, HW_Y - 42, 240, 36), comboN: -1, comboTxt: '', hint: ['F', 'J'], beatBar: 'rgba(70,45,20,.35)', beatOff: 'rgba(70,45,20,.12)'};
// cream on a dark halo (the pops' halo), so it reads over sand and grass
function paintCombo(g) {
  const C = STRIP_C, f = '26px "IM Fell English SC", Georgia';
  g.lineJoin = 'round'; g.lineWidth = POP_M.haloW(26); g.strokeStyle = 'rgba(20,12,6,.6)';
  hudFill(g, C.comboTxt, HIT_X, HW_Y - 14, f, 26, 'center', false, true);
  g.fillStyle = '#fff3cf'; hudFill(g, C.comboTxt, HIT_X, HW_Y - 14, f, 26, 'center', false);
}
function paintStripBg(g) {
  const gr = g.createLinearGradient(0, HW_Y, 0, H);
  gr.addColorStop(0, '#efdfb4'); gr.addColorStop(1, '#d9c08a');
  g.fillStyle = gr; g.fillRect(0, HW_Y, W, H - HW_Y);
  g.fillStyle = '#5a3a1e'; g.fillRect(0, HW_Y - 3, W, 5);
  g.fillStyle = 'rgba(90,58,30,.15)'; g.fillRect(0, (ROW_Y[0] + ROW_Y[1]) / 2 - .5, W, 1);
  // staff lines on the fife row, the dashed drum line
  g.strokeStyle = 'rgba(70,45,20,.18)'; g.lineWidth = 1;
  for (let i = -2; i <= 2; i++) { g.beginPath(); g.moveTo(HIT_X - 30, ROW_Y[0] + i * 6); g.lineTo(W, ROW_Y[0] + i * 6); g.stroke(); }
  g.strokeStyle = 'rgba(70,45,20,.22)'; g.setLineDash([6, 6]); g.beginPath(); g.moveTo(HIT_X - 30, ROW_Y[1]); g.lineTo(W, ROW_Y[1]); g.stroke(); g.setLineDash([]);
}
function paintStripLabels(g, touch) {
  g.textAlign = 'left'; g.fillStyle = '#4a2e14';
  g.font = '22px "IM Fell English SC", Georgia';
  g.fillText('Fife', 14, ROW_Y[0] + 2); g.fillText('Drum', 14, ROW_Y[1] + 2);
  g.font = 'italic 13px "IM Fell English", Georgia'; g.fillStyle = 'rgba(74,46,20,.75)';
  g.fillText(touch ? 'tap this row' : 'key F', 14, ROW_Y[0] + 18); g.fillText(touch ? 'tap this row' : 'key J', 14, ROW_Y[1] + 18);
}
// The note heads as sprites: [fife, drum, fife missed, drum missed], each NOTE_SPR.size screen units square.
const NOTE_SPR = {cv: [null, null, null, null], s: 0, fg: 0, size: 46};
function noteSprites() {
  const s = HUD_RES.s;
  if (NOTE_SPR.s === s && NOTE_SPR.fg === HUD_FONTS.gen) return NOTE_SPR.cv;
  const n = Math.ceil(NOTE_SPR.size * s / 2) * 2;
  for (let i = 0; i < 4; i++) {
    const cv = NOTE_SPR.cv[i] || (NOTE_SPR.cv[i] = document.createElement('canvas'));
    cv.width = cv.height = n; const g = cv.getContext('2d');
    g.setTransform(s, 0, 0, s, n / 2, n / 2);
    paintNote(g, i & 1, i > 1);
  }
  NOTE_SPR.s = s; NOTE_SPR.fg = HUD_FONTS.gen;
  return NOTE_SPR.cv;
}
function paintNote(c, lane, missed) {
  if (lane === 0) {
    c.fillStyle = missed ? '#9a8f7a' : '#e2a72e'; c.beginPath(); c.ellipse(0, 0, 18, 14, -.3, 0, HUD_TAU); c.fill();
    c.strokeStyle = missed ? '#6a5f4a' : '#7a520e'; c.lineWidth = 2; c.stroke();
    c.fillStyle = missed ? '#5a5040' : '#3a2408'; c.font = 'bold 20px Georgia'; c.textAlign = 'center'; c.fillText('♪', 0, 7);
  } else {
    c.fillStyle = missed ? '#9a8f7a' : '#b3282b'; c.beginPath(); c.arc(0, 0, 17, 0, HUD_TAU); c.fill();
    c.strokeStyle = missed ? '#6a5f4a' : '#5a1012'; c.lineWidth = 2.5; c.stroke();
    c.strokeStyle = '#f2e6c8'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(-11, -6); c.lineTo(-5, 6); c.lineTo(0, -6); c.lineTo(5, 6); c.lineTo(11, -6); c.stroke();
  }
}
function drawHighway(c, t) {
  hudFrame();
  const touch = touchUI() ? 1 : 0;
  hudBlit(c, hudReady(STRIP_C.bg, 0, paintStripBg), 1);
  if (S.mode === 'play') {
    // beat lines: the bar lines and the beat lines, one path each
    const beat = S.e8 * 2, k0 = Math.floor((t - S.origin) / beat) - 1;
    for (let pass = 0; pass < 2; pass++) {
      let any = false; c.beginPath();
      for (let k = k0; k < k0 + 14; k++) {
        const bt = S.origin + k * beat, x = HIT_X + (bt - t) * PX_PER_S;
        if (x < HIT_X - 40 || x > W) continue;
        const bar = ((k % 4) + 4) % 4 === 0;
        if (bar !== (pass === 0)) continue;
        c.rect(x - (bar ? 1 : .5), HW_Y + 6, bar ? 2 : 1, H - HW_Y - 12); any = true;
      }
      if (any) { c.fillStyle = pass === 0 ? STRIP_C.beatBar : STRIP_C.beatOff; c.fill(); }
    }
  }
  // targets
  const bp = beatPulse() * .8;
  for (let l = 0; l < 2; l++) {
    const y = ROW_Y[l], flash = (l === 0 ? S.animF : S.animD) + bp, r = 22 + flash * 3;
    c.fillStyle = rgba('#ffffff', .35 + flash * .5); c.beginPath(); c.arc(HIT_X, y, r, 0, HUD_TAU); c.fill();
    c.strokeStyle = l === 0 ? '#8a6418' : '#8e2224'; c.lineWidth = 3; c.stroke();
    c.lineWidth = 1.5; c.beginPath(); c.arc(HIT_X, y, 15, 0, HUD_TAU); c.stroke();
  }
  // notes: sprites at the notes' own (sub-pixel) x, so they glide at an even speed (whole pixels would step 7, 7, 8, 7
  // px a frame at 430 px/s); the rows' y is whole. A hit note's pop is drawn live, so it stays crisp as it grows.
  if (S.mode === 'play') {
    const spr = noteSprites(), s = HUD_RES.s, half = spr[0].width / 2, horizon = (W - HIT_X + 40) / PX_PER_S;
    let hints = false;
    c.setTransform(1, 0, 0, 1, 0, 0);
    for (let i = Math.max(0, S.ni - 30); i < S.notes.length; i++) {
      const n = S.notes[i];
      if (n.t > t + horizon) break;
      const y = ROW_Y[n.lane], Y = Math.round(HUD_RES.ty + y * s);
      if (n.st === 1) {   // the hit pop: grows to 1.8x and fades over .25 s, at the target
        const k = (t - n.ht) / .25; if (k > 1) continue;
        const sc = s * (1 + k * .8);
        c.globalAlpha = 1 - k; c.setTransform(sc, 0, 0, sc, HUD_RES.tx + HIT_X * s, Y);
        paintNote(c, n.lane, false);
        c.globalAlpha = 1; c.setTransform(1, 0, 0, 1, 0, 0);
        continue;
      }
      const x = HIT_X + (n.t - t) * PX_PER_S, X = HUD_RES.tx + x * s - half;
      if (n.st === 2 || n.st === 3) {
        // missed (the grey sprite) or forgiven after a stalled frame (its own color): fades over .4 s, and never shows
        // left of the strip's edge (HIT_X - 40, where the beat lines end), so it never crosses the row labels. A
        // pending note is never clipped: a late tap can still hit it about 90 px left of the circle.
        const a = clamp(1 - (t - n.ht) / .4, 0, 1), im = spr[n.lane + (n.st === 2 ? 2 : 0)], L = HUD_RES.tx + (HIT_X - 40) * s;
        if (a <= 0 || X + im.width <= L) continue;
        c.globalAlpha = a;
        if (X >= L) c.drawImage(im, X, Y - half);
        else { const cut = L - X; c.drawImage(im, cut, 0, im.width - cut, im.height, L, Y - half, im.width - cut, im.height); }
        c.globalAlpha = 1;
        continue;
      }
      if (x < -30) continue;
      c.drawImage(spr[n.lane], X, Y - half);
      if (S.round === 0 && n.st === 0 && n.t - S.origin < S.e8 * 32) hints = true;
    }
    c.setTransform(s, 0, 0, s, HUD_RES.tx, HUD_RES.ty);
    if (hints) {   // round 1's first bars: which key (or a tap) plays each note
      c.font = 'bold 19px Georgia'; c.textAlign = 'left';
      for (let i = Math.max(0, S.ni - 30); i < S.notes.length; i++) {
        const n = S.notes[i];
        if (n.t > t + horizon) break;
        if (n.st !== 0 || !(n.t - S.origin < S.e8 * 32)) continue;
        const x = HIT_X + (n.t - t) * PX_PER_S; if (x < -30) continue;
        c.fillStyle = n.lane ? '#8e2224' : '#7a520e'; c.fillText(touch ? 'tap' : STRIP_C.hint[n.lane], x + 22, ROW_Y[n.lane] + 7);
      }
    }
  }
  // labels
  hudBlit(c, hudReady(STRIP_C.labels, touch, paintStripLabels), 1);
  // combo: a cached label, repainted when the count changes
  if (S.combo >= 5 && S.mode === 'play') {
    if (STRIP_C.comboN !== S.combo) { STRIP_C.comboN = S.combo; STRIP_C.comboTxt = S.combo + ' in a row'; }
    hudBlit(c, hudReady(STRIP_C.combo, S.combo, paintCombo), 1);
  }
}
// ---- the HUD panels (layer 25) ----
function panel(c, x, y, w, h) {
  c.fillStyle = 'rgba(244,231,198,.88)'; rr(c, x, y, w, h, 6); c.fill();
  c.strokeStyle = 'rgba(90,58,30,.7)'; c.lineWidth = 1.5; rr(c, x + 3, y + 3, w - 6, h - 6, 4); c.stroke();
}
const HUD_C = {
  fixed: hudCache(0, 0, W, 82),            // the three panels, the fixed labels, the meter track, the pause bars
  text: hudCache(0, 0, W, 82),             // round name, score, streak, ships, barges coming (repainted on change)
  meter: hudCache(W / 2 - 190, 16, 380, 28),   // the meter line (blitted with the pulse as alpha)
  cameo: hudCache(21, 16, 58, 55),          // the sisters' portrait, repainted 12 times a second
  sig: [NaN, NaN, NaN, NaN, NaN, NaN],         // what the text layer shows: round, score, mult, left, total, burnt mask
  msig: [NaN, NaN, NaN], mstate: 0, men: 0, score: '', round: '', count: '',
  spawnRound: -1, spawnStats: null,         // the round and the game (its S.stats object) that S.spawns was built for
  grad: null, gradReady: null, flame: [0, 0, 0], countIn: ['One…', 'Two…', 'Ready…', 'Play!'],
};
function paintHudFixed(g) {
  const LL = Layout.left, LM = Layout.meter, LR = Layout.right, LP = Layout.pause;
  panel(g, LL.x, LL.y, LL.w, LL.h); panel(g, LM.x, LM.y, LM.w, LM.h); panel(g, LR.x, LR.y, LR.w, LR.h);
  g.fillStyle = 'rgba(40,30,20,.25)'; rr(g, LM.x + 18, 46, LM.w - 36, 14, 7); g.fill();
  g.textAlign = 'left'; g.fillStyle = '#2a1a0e'; g.font = '16px "IM Fell English SC", Georgia';
  g.fillText('Harbor ships', W - 278, 33);
  g.textAlign = 'right'; g.fillStyle = '#6e1b1c'; g.fillText('Barges coming', W - 66, 33);
  g.fillStyle = '#2a1a0e'; g.fillRect(LP.x, LP.y, 6, LP.h); g.fillRect(LP.x + LP.w - 6, LP.y, 6, LP.h);
}
function paintHudText(g) {
  const Q = HUD_C, sg = Q.sig;
  g.fillStyle = '#6e1b1c'; hudFill(g, Q.round, 86, 37, '20px "IM Fell English SC", Georgia', 20, 'left', false);
  g.fillStyle = '#2a1a0e'; hudFill(g, Q.score, 86, 64, '24px "IM Fell English SC", Georgia', 24, 'left', false);
  g.fillStyle = '#5a4129'; hudFill(g, sg[2] > 1 ? '×' + sg[2] + ' streak bonus' : 'points', 392, 63, 'italic 14px "IM Fell English", Georgia', 14, 'right', true);
  for (let i = 0; i < 3; i++) {
    const burnt = (sg[5] >> i) & 1, x = W - 270 + i * 34, y = 56;
    g.fillStyle = burnt ? '#2a2020' : '#2d4a3e'; g.beginPath(); g.moveTo(x - 12, y - 4); g.lineTo(x + 14, y - 4); g.lineTo(x + 9, y + 3); g.lineTo(x - 8, y + 3); g.fill();
    g.strokeStyle = burnt ? '#2a2020' : '#4a3626'; g.lineWidth = 2; g.beginPath(); g.moveTo(x, y - 4); g.lineTo(x, y - 18); g.stroke();
    if (!burnt) { g.fillStyle = '#f2e9d4'; g.beginPath(); g.moveTo(x + 1, y - 17); g.lineTo(x + 1, y - 6); g.lineTo(x + 10, y - 6); g.fill(); }
  }
  g.fillStyle = '#6e1b1c'; hudFill(g, Q.count, W - 66, 62, '26px "IM Fell English SC", Georgia', 26, 'right', false);
}
function paintHudMeter(g) {
  const Q = HUD_C, st = Q.mstate;
  g.textAlign = 'center'; g.font = '18px "IM Fell English SC", Georgia';
  if (st === 1) { g.fillStyle = '#6e1b1c'; g.fillText(Q.msig[2] ? 'Grand Huzzah ready! Tap here!' : 'Grand Huzzah ready! Press SPACE!', W / 2, 35); }
  else if (st === 2) { g.fillStyle = '#9e2a2b'; g.fillText('The British grow bold! Play on!', W / 2, 35); }
  else { g.fillStyle = '#1d2f4f'; hudFill(g, Q.men > 0 ? `The British hear ${Q.men.toLocaleString()} militiamen` : 'The British hear… nothing yet', W / 2, 35, '18px "IM Fell English SC", Georgia', 18, 'center', false); }
}
function paintHudCameo(g, k) { drawCameo(g, 50, 43, 26, S.P, null, k / 12); }

// 'Run here!' (CT6): on Young Recruit, and in round 1 on Veteran, a pulsing gold chevron and 'Run here!' over the dune
// of the lane where the leading rowing barge (the largest p, past .35) is, once that lead has been out of the sisters'
// lane (S.lane) for .3 s. While it shows, it moves to a new lead's lane only when that lead has held for .3 s, so two
// barges trading the lead never make it flicker; it goes as soon as the sisters arrive at its dune. It is HUD state
// (S.clock times), never game state. One cached sprite (tip of the chevron at its origin), one drawImage while shown.
const RUN_HINT = {spr: hudCache(-66, -50, 132, 56), text: 'Run here!', Y: 552, on: false, lane: -1, cand: -1, candT: 0,
  outT: 0, onT: 0, offT: -1e9, fadeLane: -1};
function paintRunHint(g) {
  g.lineJoin = 'round'; g.lineCap = 'round';
  g.beginPath(); g.moveTo(-13, -16); g.lineTo(0, -4); g.lineTo(13, -16);
  g.lineWidth = 9; g.strokeStyle = 'rgba(20,12,6,.6)'; g.stroke();
  g.lineWidth = 5; g.strokeStyle = '#ffd25a'; g.stroke();
  g.font = popFont(24); g.textAlign = 'center';
  g.lineWidth = POP_M.haloW(24); g.strokeStyle = 'rgba(20,12,6,.6)'; g.strokeText(RUN_HINT.text, 0, -24);
  g.fillStyle = '#ffe08a'; g.fillText(RUN_HINT.text, 0, -24);
  g.lineCap = 'butt'; g.lineJoin = 'miter';
}
function drawRunHint(c, t) {
  const M = RUN_HINT, now = S.clock;
  if (S.mode !== 'play' || S.paused || (S.diff !== 'recruit' && S.round !== 0)) {
    M.on = false; M.lane = M.cand = -1; M.outT = now; M.offT = -1e9; return;
  }
  let lead = -1, lp = .35;
  for (let i = 0; i < S.boats.length; i++) { const b = S.boats[i]; if (b.st === 'row' && !b.story && b.p > lp) { lp = b.p; lead = b.lane; } }
  if (lead !== M.cand) { M.cand = lead; M.candT = now; }
  if (!M.on) {
    M.lane = lead;
    if (lead < 0 || lead === S.lane) M.outT = now;
    else if (now - M.outT >= .3) { M.on = true; M.onT = now; }
  } else {
    if (now - M.candT >= .3) M.lane = M.cand;
    if (M.lane < 0 || (S.lane === M.lane && Math.abs(S.sisX - LANES[M.lane]) < 14)) {
      if (M.lane >= 0) M.fadeLane = M.lane;
      M.on = false; M.offT = now; M.outT = now; M.lane = lead;
    } else M.fadeLane = M.lane;
  }
  let a = 0, lane = -1;
  if (M.on) { a = Math.min(1, (now - M.onT) / .15); lane = M.lane; }
  else if (now - M.offT < .12 && M.fadeLane >= 0) { a = 1 - (now - M.offT) / .12; lane = M.fadeLane; }
  if (a <= 0 || lane < 0) return;
  const still = !!Settings.get('reducedMotion'), ph = Math.sin(t * 9.4);
  if (!still) a *= .82 + .18 * ph;
  // over the dune where the world draws it (render.js: device = ox + shake ds + ds (C + z (world - f))); the shake comes
  // in through HUD_RES.tx and ty, which carry it for the whole HUD
  const V = S.camView, z = V ? V.z : 1, fx = V ? V.fx : CX, fy = V ? V.fy : CY;
  const sx = CX + z * (LANES[lane] - fx), sy = CY + z * (M.Y - fy) + (still ? 0 : 2.5 * ph);
  const R = HUD_RES, e = hudReady(M.spr, 0, paintRunHint);
  c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = a;
  c.drawImage(e.cv, Math.round(R.tx + sx * R.s) + e.rx, Math.round(R.ty + sy * R.s) + e.ry);
  c.globalAlpha = 1; c.setTransform(R.s, 0, 0, R.s, R.tx, R.ty);
}
function drawHUD(c, t) {
  if (S.mode !== 'play' && S.mode !== 'between') return;
  hudFrame();
  const Q = HUD_C, sg = Q.sig, play = S.mode === 'play';
  hudBlit(c, hudReady(Q.fixed, 0, paintHudFixed), 1);
  // the cameo keeps today's animation, sampled at 12 Hz
  hudBlit(c, hudReady(Q.cameo, Math.floor(t * 12), paintHudCameo), 1);
  // text layer: repainted only when what it shows changes. Under a round card, once the next round is introduced
  // (S.round has moved on, or a new game has begun, and startRound has not rebuilt S.spawns yet), the count shows
  // that round's whole total. The card after a round ends still shows how that round went.
  let left = 0, total = S.spawns.length, burnt = 0, rowing = false;
  if (play) { Q.spawnRound = S.round; Q.spawnStats = S.stats; }
  for (let i = 0; i < S.boats.length; i++) if (S.boats[i].st === 'row') { left++; rowing = true; }
  if (!play && (S.round !== Q.spawnRound || S.stats !== Q.spawnStats)) left = total = totalBoats(S.round);
  else for (let i = 0; i < S.spawns.length; i++) if (!S.spawns[i].done) left++;
  for (let i = 0; i < 3; i++) if (S.schooners[i].burnt) burnt |= 1 << i;
  const mult = 1 + Math.min(2, Math.floor(S.combo / 10) * .5);
  if (sg[0] !== S.round || sg[1] !== S.score || sg[2] !== mult || sg[3] !== left || sg[4] !== total || sg[5] !== burnt) {
    if (sg[0] !== S.round) Q.round = `Round ${S.round + 1}: ${ROUNDS[S.round].name}`;
    if (sg[1] !== S.score) Q.score = S.score.toLocaleString();
    if (sg[3] !== left || sg[4] !== total) Q.count = `${left} / ${total}`;
    sg[0] = S.round; sg[1] = S.score; sg[2] = mult; sg[3] = left; sg[4] = total; sg[5] = burnt;
    Q.text.key = NaN;
  }
  hudBlit(c, hudReady(Q.text, 0, paintHudText), 1);
  // burning ships flicker
  for (let i = 0; i < 3; i++) if ((burnt >> i) & 1) { c.fillStyle = rgba('#ff7828', .6 + Math.sin(t * 8 + i) * .3); c.beginPath(); c.arc(W - 270 + i * 34 + 2, 48, 4, 0, HUD_TAU); c.fill(); }
  // the meter line
  const ready = S.meter >= 99 && play, men = Math.round(S.meter * 9.5), touch = touchUI() ? 1 : 0;
  const st = ready ? 1 : S.meter < 15 && play && rowing ? 2 : 0;
  if (Q.msig[0] !== st || Q.msig[1] !== (st === 0 ? men : -1) || Q.msig[2] !== touch) {
    Q.msig[0] = st; Q.msig[1] = st === 0 ? men : -1; Q.msig[2] = touch; Q.mstate = st; Q.men = men; Q.meter.key = NaN;
  }
  hudBlit(c, hudReady(Q.meter, 0, paintHudMeter), st === 1 ? .75 + Math.sin(t * 8) * .25 : st === 2 ? .8 + Math.sin(t * 6) * .2 : 1);
  // the meter bar
  const LM = Layout.meter, mx = LM.x, mw = LM.w;
  if (Q.grad === null) {
    Q.grad = c.createLinearGradient(mx + 18, 0, mx + mw - 18, 0); Q.grad.addColorStop(0, '#2c4673'); Q.grad.addColorStop(1, '#6f9de0');
    Q.gradReady = c.createLinearGradient(mx + 18, 0, mx + mw - 18, 0); Q.gradReady.addColorStop(0, '#b8860b'); Q.gradReady.addColorStop(1, '#ffe08a');
  }
  c.fillStyle = ready ? Q.gradReady : Q.grad; rr(c, mx + 18, 46, Math.max(14, (mw - 36) * S.meter / 100), 14, 7); c.fill();
  drawRunHint(c, t);
  // count-in (S.e8, S.origin and S.countIn are state.js fields outside the contract: a REQUEST to W4 asks for them).
  // After Resume (game.js resumeLeft(): seconds until the band comes back in, 0 when no resume count-in plays):
  // 'Ready…' while more than a beat is left, 'Play!' in the last beat. Never during the round's opening count-in.
  if (play) {
    const beat = S.e8 * 2, ci = S.countIn;
    let label = '';
    if (t < S.origin + beat * .5) {
      if (ci) for (let i = 0; i < 4; i++) if (t >= ci[i]) label = Q.countIn[i];
      if (t >= S.origin - beat * .1) label = 'Play!';
    } else {
      const rl = typeof resumeLeft === 'function' ? resumeLeft() : 0;
      if (rl > 0) label = rl > beat ? Q.countIn[2] : 'Play!';
    }
    if (label) {   // cream on the pops' dark halo, so it reads where it crosses the warship's hull
      c.textAlign = 'center'; c.font = '64px "IM Fell English SC", Georgia';
      c.lineJoin = 'round'; c.lineWidth = POP_M.haloW(64); c.strokeStyle = 'rgba(20,12,6,.6)'; c.strokeText(label, W / 2, 230);
      c.fillStyle = '#fff4d4'; c.fillText(label, W / 2, 230); c.lineJoin = 'miter';
    }
  }
}

// ---- pops (layer 20, world space): the timing words, the calls and the story barks ----
// Every pop reads on any ground (sky, sea, sail, sand): a light fill gets a dark halo stroked under its letters, dark
// ink a cream one. A story bark (p.bark, set by game.js bark()) sits on a parchment ribbon in dark ink, so no mast or
// oar behind it runs through its letters. Fonts, inks and ribbon widths are memoized (a width per font size and text,
// measured again after a web font arrives), so a frame allocates nothing.
const POP_FONT = new Map(), POP_INK = new Map(), POP_W = new Map(), POP_M = {gen: -1, ink: '#2b1a0c', haloW: sz => Math.max(3, sz * .16)};
function popFont(size) { let f = POP_FONT.get(size); if (f === undefined) { f = size + 'px "IM Fell English SC", Georgia'; POP_FONT.set(size, f); } return f; }
function popLin(v) { v /= 255; return v <= .04045 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }
// true for a dark ink (relative luminance under .18), which takes the cream halo
function popDarkInk(col) {
  let v = POP_INK.get(col);
  if (v === undefined) { const q = hexToRgb(col); v = .2126 * popLin(q[0]) + .7152 * popLin(q[1]) + .0722 * popLin(q[2]) < .18; POP_INK.set(col, v); }
  return v;
}
function popWidth(c, size, text) {
  if (POP_M.gen !== HUD_FONTS.gen) { POP_M.gen = HUD_FONTS.gen; POP_W.clear(); }
  let m = POP_W.get(size); if (m === undefined) { m = new Map(); POP_W.set(size, m); }
  let w = m.get(text);
  if (w === undefined) { w = c.measureText(text).width; if (m.size >= 64) m.clear(); m.set(text, w); }
  return w;
}
function drawPops(c) {
  c.textAlign = 'center'; c.lineJoin = 'round';
  for (let i = 0; i < S.pops.length; i++) {
    const p = S.pops[i], a = clamp(p.life / .4, 0, 1), sz = p.size;
    c.font = popFont(sz);
    if (p.bark) {
      // the ribbon: 10 px of parchment either side of the words, from above the capitals to below the baseline
      const w = popWidth(c, sz, p.text) + 20, h = Math.round(sz * 1.16), x = p.x - w / 2, y = p.y - Math.round(sz * .9);
      rr(c, x, y, w, h, Math.min(8, h / 3));
      c.fillStyle = rgba('#efe4c8', .85 * a); c.fill();
      c.lineWidth = 1; c.strokeStyle = rgba('#6e1b1c', .5 * a); c.stroke();
      c.fillStyle = rgba(POP_M.ink, a); c.fillText(p.text, p.x, p.y);
      continue;
    }
    c.lineWidth = POP_M.haloW(sz);
    c.strokeStyle = popDarkInk(p.c) ? rgba('#fff4d6', .75 * a) : rgba('#140c06', .6 * a);
    c.strokeText(p.text, p.x, p.y);
    c.fillStyle = rgba(p.c, a); c.fillText(p.text, p.x, p.y);
  }
  c.lineJoin = 'miter';
}
