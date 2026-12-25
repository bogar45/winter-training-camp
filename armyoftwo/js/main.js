'use strict';
/* The Army of Two: resize (safe areas and the resolution governor), the frame loop and its pacing, the ?perf=1 panel.
   Owner: W5 (render pipeline). See aot/contracts.md B.1, B.5.4 and B.8; controls-perf R3, F1, T1; art-spec 5.2.

   Resolution governor (R3). The canvas is sized from a pixel budget over the whole viewport (art-spec 5.2): its pixel
   ratio is  min(devicePixelRatio, 2, sqrt(2.3e6 / (viewport CSS px)))  x  the step [1, .85, .72, .6], so #c never
   holds more than 2.3 MP. view.dpr holds that ratio, so deviceScale(), toWorld() and SkySea all see the same scale.
   - Late frames: a rendered frame more than 1.5 display refreshes after the previous rendered one, counted in play and
     scenes only (never in the count-in or right before a note). More than 6 late in the last 90: one step down, at most
     once every 4 s. A step is applied at the top of the next frame, before it renders, so no frame is shown blank.
   - The display refresh is the 10th percentile of the last 120 rAF intervals. It may fall at any time, but rise only
     from the intervals measured while the game is not live (the title, cards, pause: the frames there are cheap, as F1
     renders at half rate), so a steady overload in play is never taken for the display's own rate.
   - Back up between rounds after 15 s of play without a late frame. The first 5 s of live play after a step up are a
     probe: 3 late frames there, or any step down after a step up, lock the step for the session (no more ups).
   - A high-refresh display (refresh under 10 ms) renders on every rAF; when it drops frames, its first step down is to
     render on every other rAF (F1: a steady 60 at 120 Hz), before any resolution step; between rounds it tries the
     full rate again last.
   - Settings quality 'high' pins full resolution, 'low' the lowest step (and drops the paper overlay).
   Frame pacing (F1): one render while paused (again when the web fonts arrive), half the play rate behind DOM cards. */
const GOVERNOR = {
  STEPS: [1, .85, .72, .6], MP: 2.3e6, step: 0, lock: false, alt: false,
  iv: new Float64Array(120), ivN: 0, ivI: 0, sorted: new Float64Array(120),   // the last 120 rAF intervals
  ivq: new Float64Array(120), ivqN: 0, ivqI: 0,                               // the last 120 off play (title, cards, pause)
  cad: 16.67, cadAt: 0, p10: 16.67,      // learned display refresh interval (ms) and the last 10th percentile
  late: new Uint8Array(90), lateI: 0, lateN: 0, lateSum: 0,
  warm: 0, cleanMs: 0, changedAt: -1e9, upAt: -1e9, probeMs: 0, probeLate: 0, mode: '', q: 'auto', downs: 0, ups: 0, lastRender: 0,
  sc: 1,                                 // the scene cadence of the last rendered frame
};
// Resize coalescing (the resize budget): a burst of resize events applies at most every 250 ms, and the final size
// 120 ms after the last event; a governor step or a quality change applies at the top of the next frame (now).
// Every applied size change that changes the device scale marks sharp caches for rebuild.
const RESIZE_Q = {pending: false, now: false, lastEv: 0, applied: -1e9, ds: 0, count: 0, oxCss: 0, oyCss: 0, wCss: 0, iw: 0};
// Frame pacing (F1): div = render every div-th rAF (2 on a high-refresh display that dropped frames; doubled behind a
// card; times Story.cadence while a scene asks for it). sc: the scene's cadence this frame (1 when none).
const PACING = {n: 0, need: true, paused: false, cardEl: null, cardUp: false, fg: 0, div: 1, sc: 1};

function govQuality() { const q = Settings.get('quality'); return q === 'high' || q === 'low' ? q : 'auto'; }
function resize() {
  RESIZE_Q.pending = false; RESIZE_Q.now = false; RESIZE_Q.applied = performance.now(); RESIZE_Q.count++;
  readSafeArea();
  const iw = Math.max(1, innerWidth), ih = Math.max(1, innerHeight), I = SAFE_AREA;
  const cw = Math.max(1, iw - I.l - I.r), ch = Math.max(1, ih - I.t - I.b);
  const full = Math.min(2, window.devicePixelRatio || 1), q = GOVERNOR.q = govQuality();
  let d = q === 'high' ? full : Math.min(full, Math.sqrt(GOVERNOR.MP / (iw * ih)));
  d = Math.max(.35, d * GOVERNOR.STEPS[q === 'low' ? GOVERNOR.STEPS.length - 1 : q === 'high' ? 0 : GOVERNOR.step]);
  // the picture fits the safe area; its origin is a whole device pixel, and a partly covered last column or row is
  // inside render()'s clip and painted, so no edge shows the bar color (an exactly 16:9 screen shows no bar at all)
  const s = Math.max(1e-4, Math.min(cw / W, ch / H));
  const bw = Math.max(1, Math.round(iw * d)), bh = Math.max(1, Math.round(ih * d));
  if (cv.width !== bw || cv.height !== bh) { cv.width = bw; cv.height = bh; }
  const oxCss = I.l + (cw - W * s) / 2, oyCss = I.t + (ch - H * s) / 2;
  view.s = s; view.dpr = d; view.ox = Math.round(oxCss * d); view.oy = Math.round(oyCss * d);
  RESIZE_Q.oxCss = oxCss; RESIZE_Q.oyCss = oyCss; RESIZE_Q.wCss = W * s; RESIZE_Q.iw = iw;
  uiResize(full, oxCss, oyCss);   // the screen layers' own full-resolution canvas, when the world is rendered below it
  // C5 phone pads in the letterbox bars, inside the safe area (clear of a notch and the rounded corners): a touch
  // screen whose safe bars are at least 60 CSS px wide. Narrower bars get no pads (the rows still take taps).
  const bar = (cw - W * s) / 2;   // each side's safe bar in CSS px (the picture is centered in the safe area)
  if (touchUI() && bar >= 60) {
    const padW = Math.min(150, bar - 14) / s, gap = 7 / s, y0 = 150, y1 = H - 14;
    Layout.pads = {fife: {x: -padW - gap, y: y0, w: padW, h: y1 - y0}, drum: {x: W + gap, y: y0, w: padW, h: y1 - y0}};
  } else Layout.pads = null;
  const ds = deviceScale();
  if (RESIZE_Q.ds && Math.abs(ds - RESIZE_Q.ds) > 1e-6) Art.cache.invalidate('sharp');
  RESIZE_Q.ds = ds;
  // the card follows the picture in the same frame (screens.js also refits on its own resize listener, a moment later)
  if (typeof Screens !== 'undefined' && Screens.fit) Screens.fit();
  RENDER_ST.lbDirty = true; PACING.need = true; GOVERNOR.warm = 30;
}
function onResizeEvent() { RESIZE_Q.pending = true; RESIZE_Q.lastEv = performance.now(); if (RESIZE_Q.lastEv - RESIZE_Q.applied > 250) resize(); }
addEventListener('resize', onResizeEvent); addEventListener('orientationchange', onResizeEvent);
resize();

// The q quantile of the first n values of a ring (sorted in a reused array: no allocation).
function govPct(ring, n, q) { const a = GOVERNOR.sorted; a.fill(Infinity); for (let i = 0; i < n; i++) a[i] = ring[i]; a.sort(); return a[Math.min(n - 1, Math.floor(n * q))]; }
function govReset(now) { const G = GOVERNOR; G.changedAt = now; G.cleanMs = 0; G.late.fill(0); G.lateSum = 0; G.lateN = 0; }
function govUp(now) { const G = GOVERNOR; G.ups++; G.upAt = now; G.probeMs = 5000; G.probeLate = 0; govReset(now); }
// One resolution step: applied at the top of the next frame (sharp caches are rebuilt at the frame budget, stale until then).
function govStep(to, now) {
  const G = GOVERNOR;
  if (to === G.step) return;
  if (to > G.step) { G.downs++; if (G.ups > 0) G.lock = true; govReset(now); }   // down after an up: stay here for the session
  else govUp(now);
  G.step = to; RESIZE_Q.pending = true; RESIZE_Q.now = true;
}
function govern(now, iv, rendered) {
  const G = GOVERNOR;
  const live = (S.mode === 'play' || S.mode === 'story') && !S.paused && !PACING.cardUp && !document.hidden;
  if (iv > 0 && iv < 250) {
    G.iv[G.ivI] = iv; G.ivI = (G.ivI + 1) % 120; if (G.ivN < 120) G.ivN++;
    if (!live) { G.ivq[G.ivqI] = iv; G.ivqI = (G.ivqI + 1) % 120; if (G.ivqN < 120) G.ivqN++; }
  }
  // the display refresh, once a second: the 10th percentile of the last 120 intervals when that is shorter (a faster
  // display shows at once); a longer one (a 30 Hz Low Power Mode) is taken only from intervals off play, where the
  // frames are cheap, so a steady overload in play is never learned as the display's own rate
  if (now - G.cadAt > 1000 && G.ivN >= 60) {
    G.cadAt = now;
    const p = G.p10 = govPct(G.iv, G.ivN, .1);
    if (p < G.cad) G.cad = p;
    else if (!live && G.ivqN >= 60) { const pq = govPct(G.ivq, G.ivqN, .1); if (pq > G.cad) G.cad = pq; }
    G.cad = clamp(G.cad, 4, 50);
  }
  const q = govQuality();
  if (q !== G.q) { G.q = q; RESIZE_Q.pending = true; RESIZE_Q.now = true; return; }   // applied before the next render
  if (!live || q !== 'auto') {
    // between rounds: back up after 15 s of clean play, the resolution first, then a high-refresh display's full rate
    if (q === 'auto' && S.mode !== 'play' && S.mode !== 'story' && !G.lock && G.cleanMs > 15000 && now - G.changedAt > 2000) {
      if (G.step > 0) govStep(G.step - 1, now); else if (G.alt) { G.alt = false; govUp(now); }
    }
    G.mode = S.mode; return;
  }
  if (S.mode !== G.mode) { G.mode = S.mode; G.warm = 30; }
  if (!rendered) return;
  if (G.warm > 0) { G.warm--; G.lastRender = now; G.sc = PACING.sc; return; }
  // late: the rendered frame came more than 1.5 of its own intervals (refreshes, times 2 when F1 renders every other
  // rAF, times the scene's cadence when a scene is drawn on every second rAF, or was on the last rendered frame) after
  // the last one
  const span = now - G.lastRender, sc = Math.max(PACING.sc, G.sc); G.lastRender = now; G.sc = PACING.sc;
  if (span <= 0 || span > 250) return;
  const late = span > 1.5 * (G.alt && G.cad < 10 ? 2 : 1) * sc * G.cad ? 1 : 0;
  G.lateSum += late - G.late[G.lateI]; G.late[G.lateI] = late; G.lateI = (G.lateI + 1) % G.late.length; if (G.lateN < G.late.length) G.lateN++;
  if (late) G.cleanMs = 0; else G.cleanMs += span;
  if (G.probeMs > 0) { if (late && ++G.probeLate >= 3) G.lock = true; G.probeMs -= span; }   // the probe after a step up
  if (G.lateSum > 6 && now - G.changedAt > 4000) {
    // never in the count-in (the round's first note, not judged yet, under 4 s away) or right before a note
    const n = S.mode === 'play' ? S.notes[S.ni] : undefined;
    if (n === undefined || n.t - S.clock >= (S.ni === 0 ? 4 : .3)) {
      if (G.cad < 10 && !G.alt) { G.alt = true; G.downs++; if (G.ups > 0) G.lock = true; govReset(now); }   // F1: every other rAF first
      else if (G.step < G.STEPS.length - 1) govStep(G.step + 1, now);
    }
  }
}

// ?perf=1: a small panel with frame time, update and render ms, draw calls, cache stats and the governor (T1). It sits
// under the HUD's right panel, at the picture's right edge.
const PERF_PANEL = {on: /[?&]perf=1(&|$)/.test(location.search), el: null, rc: -1, calls: 0, frames: 0, t0: 0, upd: 0, ren: 0, updMax: 0, renMax: 0, dc: 0, dcMax: 0};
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
    Q.el.style.cssText = 'position:fixed;z-index:9;pointer-events:none;white-space:pre;font:11px/1.35 ui-monospace,Menlo,Consolas,monospace;color:#e8f0ff;background:rgba(8,12,22,.72);padding:6px 8px;border-radius:4px';
    document.body.appendChild(Q.el);
  }
  if (Q.rc !== RESIZE_Q.count) {   // below the HUD row (screen y 80), right-aligned to the picture
    const Z = RESIZE_Q; Q.rc = Z.count;
    Q.el.style.right = Math.max(4, Z.iw - Z.oxCss - Z.wCss + 6) + 'px'; Q.el.style.top = Math.round(Z.oyCss + 80 * view.s) + 'px';
  }
  Q.frames++; Q.upd += upd; Q.ren += ren; Q.updMax = Math.max(Q.updMax, upd); Q.renMax = Math.max(Q.renMax, ren);
  Q.dc += Q.calls; Q.dcMax = Math.max(Q.dcMax, Q.calls); Q.calls = 0;
  if (now - Q.t0 < 500) return;
  const G = GOVERNOR, n = Q.frames, pq = x => G.ivN ? govPct(G.iv, G.ivN, x).toFixed(1) : '-', st = Art.cache.stats();
  const au = A ? `audio  base ${((A.baseLatency || 0) * 1000).toFixed(0)} ms  out ${((A.outputLatency || 0) * 1000).toFixed(0)} ms\n` : '';
  Q.el.textContent = `fps    ${(n * 1000 / (now - Q.t0)).toFixed(1)}   refresh ${G.cad.toFixed(1)} ms   render 1/${PACING.div}\n` +
    `frame  p50 ${pq(.5)}  p95 ${pq(.95)} ms\n` +
    `update ${(Q.upd / n).toFixed(2)} ms (max ${Q.updMax.toFixed(1)})\n` +
    `render ${(Q.ren / n).toFixed(2)} ms (max ${Q.renMax.toFixed(1)})\n` +
    `draws  ${(Q.dc / n).toFixed(0)}/frame (max ${Q.dcMax})\n` +
    `cache  ${st.entries} entries ${(st.bytes / 1048576).toFixed(1)} MB  builds ${st.builds}  stale ${st.stale}  evicted ${st.evicted}\n` +
    `screen ${(RENDER_ST.bytes() / 1048576).toFixed(1)} MB (overlay, strip, HUD, ${RENDER_ST.ui.on ? 'full-res canvas' : 'no full-res canvas'})\n` +
    `gov    step ${G.step}${G.alt ? ' alt' : ''}${G.lock ? ' locked' : ''}  q ${G.q}  dpr ${view.dpr.toFixed(2)}/${Math.min(2, devicePixelRatio || 1)}  ${cv.width}x${cv.height} (${(cv.width * cv.height / 1e6).toFixed(2)} MP)\n` +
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
    if (RESIZE_Q.pending && (RESIZE_Q.now || now - RESIZE_Q.lastEv > 120)) resize();   // before the render, never after
    if (PACING.cardEl === null) PACING.cardEl = document.getElementById('overlay');
    const cardUp = PACING.cardUp = PACING.cardEl !== null && !PACING.cardEl.classList.contains('hide');
    if (S.paused !== PACING.paused) { PACING.paused = S.paused; PACING.need = true; }
    if (HUD_FONTS.gen !== PACING.fg) { PACING.fg = HUD_FONTS.gen; PACING.need = true; }   // text repainted in the web font
    // a scene may ask to be drawn on every second rAF (Story.cadence 2, story.js; absent or 1: every rAF it would
    // be drawn anyway). The game still steps on every rAF; the governor counts such a frame neither as a late frame
    // nor as headroom (govern)
    const sc = PACING.sc = Story.active && Story.cadence > 1 ? Story.cadence : 1;
    const div = PACING.div = (GOVERNOR.alt && GOVERNOR.cad < 10 ? 2 : 1) * (cardUp ? 2 : 1) * sc;
    const draw = S.paused ? PACING.need : PACING.need || PACING.n % div === 0;
    const t1 = performance.now();
    if (draw) { PACING.need = false; render(S.clock); }
    const t2 = performance.now();
    // pre-warm the next light state behind cards, the title and card views (B.5.4), on every frame (a smaller budget
    // on the frames that also drew). The next state: S.mixTarget when set; on the title, round 1's; else the round's own
    // state while S.mix is still heading there (the round-intro card has already set S.round), or the round after it
    // (the round-complete card). Then the current and following states, then the overlays.
    if (cardUp || Story.view() !== 'world') {
      const L = LIGHT.length - 1, cur = clamp(Math.round(S.mix), 0, L), r = clamp(S.round, 0, L), up = Math.min(L, r + 1);
      const a = S.mixTarget != null ? clamp(Math.round(S.mixTarget), 0, L) : S.mode === 'title' ? 0 : cur !== r ? r : up;
      const ms = draw ? 2 : 4;
      if (Art.cache.prewarm(a, ms) && Art.cache.prewarm(cur, ms / 2) && Art.cache.prewarm(up, ms / 2)) prepareOverlays(ms);
    }
    govern(now, iv, draw);
    if (PERF_PANEL.on) drawPerfPanel(now, lastFramePerf - t0, draw ? t2 - t1 : 0);
  } catch (e) {
    // the render loop never throws (E.1.9): unwind both contexts WITHOUT clearing them (the picture drawn so far
    // stays), repaint everything on the next frame, and report the error outside the loop (render.js renderFault)
    try { unwindCtx(cx); if (RENDER_ST.ui.cx !== null) unwindCtx(RENDER_ST.ui.cx); } catch (e2) {}
    RENDER_ST.lbDirty = true; PACING.need = true;
    renderFault(e);
  }
  PACING.n++;
  requestAnimationFrame(frame);
}
document.addEventListener('visibilitychange', () => { PACING.need = true; GOVERNOR.warm = 30; });
titleScreen();
requestAnimationFrame(frame);
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
