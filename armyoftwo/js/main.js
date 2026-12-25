'use strict';
/* The Army of Two: resize (safe areas and the resolution governor), the frame loop and its pacing, the ?perf=1 panel.
   Owner: W5 (render pipeline). See aot/contracts.md B.1, B.5.4 and B.8; controls-perf R3, F1, T1; art-spec 5.2.

   Resolution governor (R3). The canvas is sized from a pixel budget: its pixel ratio is
     min(devicePixelRatio, 2, sqrt(2.3e6 / (world CSS px)))  x  the step [1, .85, .72, .6],
   where the world is the letterboxed 1280 x 720 picture (the bars cost one clear after a resize, not a fill a frame).
   view.dpr holds that ratio, so deviceScale(), toWorld() and SkySea all see the same scale. It steps down when more
   than 6 of the last 90 frames came late (an rAF interval over 1.5 display refreshes) in play or a scene, never in the
   count-in or right before a note, at most once every 4 s; it steps back up between rounds after 15 s of play without
   a late frame, and locks if late frames return within 5 s of that. The display refresh is learned from the fastest
   intervals (cards and the title run cheap), so a 30 Hz Low Power display or a 120 Hz one is never taken for a slow
   frame. Settings quality 'high' pins full resolution, 'low' the lowest step (and drops the paper overlay). */
const GOVERNOR = {
  STEPS: [1, .85, .72, .6], MP: 2.3e6, step: 0, lock: false,
  iv: new Float64Array(120), ivN: 0, ivI: 0, sorted: new Float64Array(120),
  cad: 16.67, cadAt: 0,                  // learned display refresh interval (ms)
  late: new Uint8Array(90), lateI: 0, lateN: 0, lateSum: 0,
  warm: 0, cleanMs: 0, changedAt: -1e9, upAt: -1e9, mode: '', q: 'auto', downs: 0, ups: 0, lastRender: 0,
};
// Resize coalescing (the resize budget): a burst of resize events applies at most every 250 ms, and the final size
// 120 ms after the last event. Every applied size change that changes the device scale marks sharp caches for rebuild.
const RESIZE_Q = {pending: false, lastEv: 0, applied: -1e9, ds: 0, count: 0};
// Frame pacing (F1): one render while paused, half rate behind DOM cards, alternate rAFs on a 120 Hz display.
const PACING = {n: 0, need: true, paused: false, cardEl: null, cardUp: false, errAt: -1e9, errMsg: ''};

function govQuality() { const q = Settings.get('quality'); return q === 'high' || q === 'low' ? q : 'auto'; }
function resize() {
  RESIZE_Q.pending = false; RESIZE_Q.applied = performance.now(); RESIZE_Q.count++;
  readSafeArea();
  const iw = Math.max(1, innerWidth), ih = Math.max(1, innerHeight), I = SAFE_AREA;
  const cw = Math.max(1, iw - I.l - I.r), ch = Math.max(1, ih - I.t - I.b);
  const s = Math.min(cw / W, ch / H), full = Math.min(2, window.devicePixelRatio || 1), q = GOVERNOR.q = govQuality();
  let d = q === 'high' ? full : Math.min(full, Math.sqrt(GOVERNOR.MP / (W * s * H * s)));
  d = Math.max(.35, d * GOVERNOR.STEPS[q === 'low' ? GOVERNOR.STEPS.length - 1 : q === 'high' ? 0 : GOVERNOR.step]);
  const bw = Math.max(1, Math.round(iw * d)), bh = Math.max(1, Math.round(ih * d));
  if (cv.width !== bw || cv.height !== bh) { cv.width = bw; cv.height = bh; }
  const oxCss = I.l + (cw - W * s) / 2, oyCss = I.t + (ch - H * s) / 2;
  view.s = s; view.dpr = d; view.ox = Math.round(oxCss * d); view.oy = Math.round(oyCss * d);
  uiResize(full, oxCss, oyCss);   // the screen layers' own full-resolution canvas, when the world is rendered below it
  // C5 phone pads in the letterbox bars, when a touch screen leaves bars at least 60 CSS px wide
  if (touchUI() && W * s < iw - 120) {
    const k = s, padW = Math.min(150, (iw - W * s) / 2 - 14) / k, y0 = 150, y1 = H - 14;
    Layout.pads = {fife: {x: -padW - 7 / k, y: y0, w: padW, h: y1 - y0}, drum: {x: W + 7 / k, y: y0, w: padW, h: y1 - y0}};
  } else Layout.pads = null;
  const ds = deviceScale();
  if (RESIZE_Q.ds && Math.abs(ds - RESIZE_Q.ds) > 1e-6) Art.cache.invalidate('sharp');
  RESIZE_Q.ds = ds;
  RENDER_ST.lbDirty = true; PACING.need = true; GOVERNOR.warm = 30;
}
function onResizeEvent() { RESIZE_Q.pending = true; RESIZE_Q.lastEv = performance.now(); if (RESIZE_Q.lastEv - RESIZE_Q.applied > 250) resize(); }
addEventListener('resize', onResizeEvent); addEventListener('orientationchange', onResizeEvent);
resize();

// One governor step: the canvas is resized at once (sharp caches are rebuilt at the frame budget, stale until then).
function govStep(to, now) {
  if (to === GOVERNOR.step) return;
  if (to > GOVERNOR.step) GOVERNOR.downs++; else { GOVERNOR.ups++; GOVERNOR.upAt = now; }
  GOVERNOR.step = to; GOVERNOR.changedAt = now; GOVERNOR.cleanMs = 0; GOVERNOR.late.fill(0); GOVERNOR.lateSum = 0; GOVERNOR.lateN = 0;
  resize();
}
function govern(now, iv, rendered) {
  const G = GOVERNOR;
  if (iv > 0 && iv < 250) { G.iv[G.ivI] = iv; G.ivI = (G.ivI + 1) % G.iv.length; if (G.ivN < G.iv.length) G.ivN++; }
  // the display refresh: the 10th percentile of the last 120 intervals, falling at once, rising slowly
  if (now - G.cadAt > 1000 && G.ivN >= 60) {
    G.cadAt = now; const a = G.sorted.subarray(0, G.ivN); a.set(G.iv.subarray(0, G.ivN)); a.sort();
    const p = a[Math.floor(G.ivN * .1)];
    G.cad = p < G.cad ? p : G.cad + (p - G.cad) * .1; G.cad = clamp(G.cad, 4, 50);
  }
  const q = govQuality();
  if (q !== G.q) { G.q = q; resize(); return; }
  const live = (S.mode === 'play' || S.mode === 'story') && !S.paused && !PACING.cardUp && !document.hidden;
  if (!live || q !== 'auto') {
    // between rounds: step back up after 15 s of clean play
    if (q === 'auto' && S.mode !== 'play' && S.mode !== 'story' && G.step > 0 && !G.lock && G.cleanMs > 15000 && now - G.changedAt > 2000) govStep(G.step - 1, now);
    G.mode = S.mode; return;
  }
  if (S.mode !== G.mode) { G.mode = S.mode; G.warm = 30; }
  if (!rendered) return;
  if (G.warm > 0) { G.warm--; G.lastRender = now; return; }
  // late: the rendered frame came more than 1.5 refreshes after the previous rendered frame (2 on alternate rAFs)
  const span = now - G.lastRender, alt = G.cad < 10 ? 2 : 1; G.lastRender = now;
  if (span <= 0 || span > 250) return;
  const late = span > 1.5 * alt * G.cad ? 1 : 0;
  G.lateSum += late - G.late[G.lateI]; G.late[G.lateI] = late; G.lateI = (G.lateI + 1) % G.late.length; if (G.lateN < G.late.length) G.lateN++;
  if (late) { if (now - G.upAt < 5000 && G.ups > 0) G.lock = true; G.cleanMs = 0; } else G.cleanMs += span;
  if (G.lateSum > 6 && G.step < G.STEPS.length - 1 && now - G.changedAt > 4000) {
    const countIn = S.mode === 'play' && S.countIn.length && S.clock < S.countIn[S.countIn.length - 1] + .5;
    const n = S.mode === 'play' ? S.notes[S.ni] : null, soon = n && n.t - S.clock < .3;
    if (!countIn && !soon) govStep(G.step + 1, now);
  }
}

// ?perf=1: a small panel with frame time, update and render ms, draw calls, cache stats and the governor (T1).
const PERF_PANEL = {on: /[?&]perf=1(&|$)/.test(location.search), el: null, calls: 0, frames: 0, t0: 0, upd: 0, ren: 0, updMax: 0, renMax: 0, dc: 0, dcMax: 0};
if (PERF_PANEL.on) {
  const P2 = CanvasRenderingContext2D.prototype;
  for (const m of ['fill', 'stroke', 'fillRect', 'strokeRect', 'fillText', 'strokeText', 'drawImage', 'putImageData']) {
    const f = P2[m]; P2[m] = function () { PERF_PANEL.calls++; return f.apply(this, arguments); };
  }
}
function drawPerfPanel(now, upd, ren) {
  const Q = PERF_PANEL;
  if (Q.el === null) {
    Q.el = document.createElement('div'); Q.t0 = now;
    Q.el.style.cssText = 'position:fixed;right:6px;top:84px;z-index:9;pointer-events:none;white-space:pre;font:11px/1.35 ui-monospace,Menlo,Consolas,monospace;color:#e8f0ff;background:rgba(8,12,22,.72);padding:6px 8px;border-radius:4px';
    document.body.appendChild(Q.el);
  }
  Q.frames++; Q.upd += upd; Q.ren += ren; Q.updMax = Math.max(Q.updMax, upd); Q.renMax = Math.max(Q.renMax, ren);
  Q.dc += Q.calls; Q.dcMax = Math.max(Q.dcMax, Q.calls); Q.calls = 0;
  if (now - Q.t0 < 500) return;
  const G = GOVERNOR, n = Q.frames, a = G.sorted.subarray(0, G.ivN); a.set(G.iv.subarray(0, G.ivN)); a.sort();
  const pq = x => G.ivN ? a[Math.min(G.ivN - 1, Math.floor(G.ivN * x))].toFixed(1) : '-', st = Art.cache.stats();
  const au = A ? `audio  base ${((A.baseLatency || 0) * 1000).toFixed(0)} ms  out ${((A.outputLatency || 0) * 1000).toFixed(0)} ms\n` : '';
  Q.el.textContent = `fps    ${(n * 1000 / (now - Q.t0)).toFixed(1)}   refresh ${G.cad.toFixed(1)} ms\n` +
    `frame  p50 ${pq(.5)}  p95 ${pq(.95)} ms\n` +
    `update ${(Q.upd / n).toFixed(2)} ms (max ${Q.updMax.toFixed(1)})\n` +
    `render ${(Q.ren / n).toFixed(2)} ms (max ${Q.renMax.toFixed(1)})\n` +
    `draws  ${(Q.dc / n).toFixed(0)}/frame (max ${Q.dcMax})\n` +
    `cache  ${st.entries} entries ${(st.bytes / 1048576).toFixed(1)} MB  builds ${st.builds}  stale ${st.stale}  evicted ${st.evicted}\n` +
    `screen ${(RENDER_ST.bytes() / 1048576).toFixed(1)} MB (overlay, strip, HUD)\n` +
    `gov    step ${G.step}${G.lock ? ' locked' : ''}  q ${G.q}  dpr ${view.dpr.toFixed(2)}/${Math.min(2, devicePixelRatio || 1)}  ${cv.width}x${cv.height} (${(cv.width * cv.height / 1e6).toFixed(2)} MP)\n` +
    `       late ${G.lateSum}/90  down ${G.downs} up ${G.ups}  resizes ${RESIZE_Q.count}\n` + au +
    `mode   ${S.mode}${S.paused ? ' paused' : ''}  mix ${S.mix.toFixed(2)}  z ${S.cam.z.toFixed(2)}`;
  Q.frames = 0; Q.upd = Q.ren = Q.updMax = Q.renMax = Q.dc = Q.dcMax = 0; Q.t0 = now;
}

// A frame (B.1): the game steps on every unpaused frame; the picture is drawn when F1's pacing says so.
let last = performance.now();
function frame(now) {
  try {
    const iv = now - last;
    const dt = clockDt(iv / 1000, now); last = now;
    const t0 = performance.now();
    if (!S.paused) stepGame(dt);
    lastFramePerf = performance.now(); lastFrameTs = now;
    if (RESIZE_Q.pending && now - RESIZE_Q.lastEv > 120) resize();
    if (PACING.cardEl === null) PACING.cardEl = document.getElementById('overlay');
    const cardUp = PACING.cardUp = PACING.cardEl !== null && !PACING.cardEl.classList.contains('hide');
    if (S.paused !== PACING.paused) { PACING.paused = S.paused; PACING.need = true; }
    const odd = (PACING.n & 1) === 1;
    let draw;
    if (S.paused) draw = PACING.need;                     // the paused picture stands still: draw it once
    else if (cardUp) draw = !odd || PACING.need;          // behind a card: half rate
    else draw = GOVERNOR.cad >= 10 || !odd || PACING.need;     // a 120 Hz display: every other rAF
    const t1 = performance.now();
    if (draw) { PACING.need = false; render(S.clock); }
    const t2 = performance.now();
    // pre-warm the next light state behind cards, the title and card views (B.5.4), on the frames that did not draw.
    // The next state: S.mixTarget when set; on the title, round 1's; else the round's own state while S.mix is still
    // heading there (the round-intro card has already set S.round), or the round after it (the round-complete card).
    if (cardUp || Story.view() !== 'world') {
      const L = LIGHT.length - 1, cur = clamp(Math.round(S.mix), 0, L), r = clamp(S.round, 0, L), up = Math.min(L, r + 1);
      const a = S.mixTarget != null ? clamp(Math.round(S.mixTarget), 0, L) : S.mode === 'title' ? 0 : cur !== r ? r : up;
      if ((!draw || !cardUp) && Art.cache.prewarm(a, 4) && Art.cache.prewarm(cur, 2) && Art.cache.prewarm(up, 2)) prepareOverlays();
    }
    govern(now, iv, draw);
    if (PERF_PANEL.on) drawPerfPanel(now, lastFramePerf - t0, draw ? t2 - t1 : 0);
  } catch (e) {
    // the render loop never throws (one exception would freeze the game): reset the context, rethrow the error
    // outside the loop (at most once per 5 s for the same message, so tests and consoles still see it), carry on
    try { if (cx.reset) cx.reset(); else { for (let i = 0; i < 64; i++) cx.restore(); cx.setTransform(1, 0, 0, 1, 0, 0); } } catch (e2) {}
    RENDER_ST.lbDirty = true;
    const m = String(e && e.message), t = performance.now();
    if (m !== PACING.errMsg || t - PACING.errAt > 5000) { PACING.errMsg = m; PACING.errAt = t; setTimeout(() => { throw e; }, 0); }
  }
  PACING.n++;
  requestAnimationFrame(frame);
}
document.addEventListener('visibilitychange', () => { PACING.need = true; GOVERNOR.warm = 30; });
titleScreen();
requestAnimationFrame(frame);
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
