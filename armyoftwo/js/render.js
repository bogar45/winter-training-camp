'use strict';
/* The Army of Two: the render pipeline. Owner: W5 (render pipeline).
   The layer list (art-spec 4.8 numbering, plus the story hooks marked s) and the Story hooks are contracts:
   aot/contracts.md B.5. World layers 1-20 are drawn inside the camera transform (world units); layers 21-26 in screen
   space (1280 x 720). A layer whose hide key Story.hides() returns true for is skipped.
   Pipeline rules (controls-perf R2, R6, F1; art-spec 1.13, 5.2):
   - Only the letterbox bars are cleared, and only when something drew there (a resize, a shake): the painted world is
     opaque. Card views, zoom-outs and scenes without the music strip clear the picture first, as a safety net.
   - The picture starts on a whole device pixel and its partly covered last column and row are painted; a camera within
     .002 of zoom 1 snaps to exactly 1, where the camera clamp also pins it to the rest position.
   - The landing shake is a sine of the game clock, in screen units, and off under reduced motion.
   - Layer 24, Art.overlay: paper grain and vignette pre-composited into one opaque multiply layer (art-spec 1.13: it
     only darkens, by at most 18%, warm brown; vignette about 14% at the corners), drawn in one pass. Off at quality
     'low'. Its three variants are built in slices behind the title and the cards.
   - When the resolution governor (main.js) renders the world below the screen's pixel ratio, the music strip, the
     HUD, the scene overlay and the phone pads go to a second, full-resolution canvas stacked above it (the "ui"
     canvas, controls-perf R3 and section 5's optional full-DPR HUD canvas), so text and notes stay crisp at DPR 2.
   - A layer that throws does not take the frame down (E.1.9): every layer is guarded, so one that throws loses only
     itself; the context is unwound without clearing (the picture drawn so far stays) and the layer's clip and camera
     are set up again; the error is rethrown outside the loop at most once per 5 s per message, so tests and consoles
     still see it. */
const RENDER_ST = {
  lbDirty: true, shook: false, boats: [], glSea: false,   // glSea: the last frame's sky and sea came from SkySea (opaque)
  BAR: '#0d1626',                                          // the letterbox bars
  cam: {x: CX, y: CY, z: 1},                               // the camera handed to SkySea.draw (one object, reused)
  ov: {strip: null, full: null, grain: null},   // overlay variants: vignette above the strip | over the whole picture | grain only
  ovJob: {strip: null, full: null, grain: null},   // variants being built, a slice of rows at a time
  ui: {cv: null, cx: null, on: false, d: 1, ox: 0, oy: 0},
  pad: {cv: [null, null, null, null], s: 0, w: 0, h: 0, fg: 0},   // fife, drum, and their pressed glows
  fr: {k: 1, tx: 0, ty: 0, WW: 1, HH: 1, z: 1, fx: CX, fy: CY},   // this frame's world clip and camera
  err: new Map(),                                          // error message -> when it was last rethrown
  // bytes of the screen caches (overlays, HUD, strip, note and pad sprites): counted into Art.cache's 64 MB limit
  cacheBytes() {
    let b = hudBytes();
    for (let i = 0; i < OV_KINDS.length; i++) { const c = this.ov[OV_KINDS[i]]; if (c !== null) b += c.width * c.height * 4; }
    for (let i = 0; i < 4; i++) { const c = this.pad.cv[i]; if (c !== null) b += c.width * c.height * 4; }
    return b;
  },
  // every screen canvas W5 holds besides #c: the caches and the stacked full-resolution canvas (the ?perf=1 panel)
  bytes() { return this.cacheBytes() + (this.ui.cv !== null ? this.ui.cv.width * this.ui.cv.height * 4 : 0); },
};
const OV_KINDS = ['strip', 'full', 'grain'], NO_DASH = [];

/* ---- errors inside the frame ---- */
// Reports a layer's exception: rethrown outside the loop, at most once per 5 s for the same message.
function renderFault(e) {
  const M = RENDER_ST.err, m = String(e && e.message), t = performance.now(), at = M.get(m);
  if (at !== undefined && t - at < 5000) return;
  if (M.size > 32) M.clear();
  M.set(m, t); setTimeout(() => { throw e; }, 0);
}
// Back to the context's base state without clearing it (restore() past the bottom of the stack does nothing).
function unwindCtx(c) {
  for (let i = 0; i < 64; i++) c.restore();
  c.setTransform(1, 0, 0, 1, 0, 0); c.globalAlpha = 1; c.globalCompositeOperation = 'source-over';
  c.shadowBlur = 0; c.shadowOffsetX = 0; c.shadowOffsetY = 0; c.setLineDash(NO_DASH); c.lineDashOffset = 0;
  c.imageSmoothingEnabled = true;
  if (c.filter !== undefined) c.filter = 'none';
}

/* ---- R2: the darkening overlay ---- */
// Each pixel darkens by a = 1 - (1 - grain)(1 - vignette), at most .18, toward the warm brown #3c2610: the overlay is
// stored as the multiply color 255 - a (255 - brown), opaque, and drawn with 'multiply', so it can only darken (a dark
// night sky stays dark; bright paper and sky look as under a translucent brown wash).
// grain: what reads as paper at every pixel ratio: soft tooth (value noise on 2 and 4 px lattices), a little fine noise,
// fibers, a few soft specks (a seeded 512 px tile, never Math.random), and mottling on 28 and 90 px lattices computed
// over the whole picture, so the broad texture never repeats. Mostly low frequencies, so an overlay upscaled by the
// pixel ratio keeps its look.
// vignette ('strip': over 0..HW_Y, the strip gets grain only; 'full': over the whole picture, for scenes without the
// strip; 'grain': none, for scene shots that grade themselves).
const OVERLAY_TILE = {d: null, N: 512, m1: null, m2: null, uu: null};
// Value-noise helpers: the interpolation weights of each column (index and smoothstep fraction) are computed once, a
// row's vertical lerps once per row, so a pixel costs a few multiply-adds.
function noiseCols(n, L, wrap) {
  const ix = new Int32Array(n), wx = new Float32Array(n);
  for (let x = 0; x < n; x++) { const g = x / L, x0 = Math.floor(g), f = g - x0; ix[x] = wrap ? x0 % wrap : x0; wx[x] = f * f * (3 - 2 * f); }
  return {ix, wx};
}
// the lattice's row y, lerped vertically into row (cols + 1 values; the last repeats the first when it wraps)
function noiseRow(lat, cols, rows, C, y, row, wrap) {
  const y0 = C.ix[y], sy = C.wx[y], a0 = y0 * cols, a1 = (wrap ? (y0 + 1) % rows : y0 + 1) * cols;
  for (let c = 0; c < cols; c++) row[c] = lat[a0 + c] + (lat[a1 + c] - lat[a0 + c]) * sy;
  if (wrap) row[cols] = row[0];
}
function overlayTile() {
  const T = OVERLAY_TILE;
  if (T.d !== null) return T;
  const N = T.N, r = Art.rng(1814), d = new Float32Array(N * N);
  const c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, N, N);
  g.lineCap = 'round';
  for (let i = 0; i < 230; i++) {
    const x = r() * N, y = r() * N, a = r() * Math.PI, len = 14 + r() * 26, bend = (r() - .5) * 12;
    g.strokeStyle = r() < .5 ? 'rgba(0,0,0,.32)' : 'rgba(0,0,0,.18)'; g.lineWidth = .8 + r() * .7;
    for (let ox = -N; ox <= N; ox += N) for (let oy = -N; oy <= N; oy += N) {   // wrap, so the tile repeats seamlessly
      if (x + ox < -50 || x + ox > N + 50 || y + oy < -50 || y + oy > N + 50) continue;
      const ca = Math.cos(a), sa = Math.sin(a);
      g.beginPath(); g.moveTo(x + ox, y + oy);
      g.quadraticCurveTo(x + ox + ca * len * .5 - sa * bend, y + oy + sa * len * .5 + ca * bend, x + ox + ca * len, y + oy + sa * len); g.stroke();
    }
  }
  for (let i = 0; i < 90; i++) {   // soft specks of pulp and grit, 1.5-3 px
    const x = r() * N, y = r() * N, rad = .8 + r() * 1.2;
    g.fillStyle = 'rgba(0,0,0,.3)'; g.beginPath(); g.arc(x, y, rad, 0, Math.PI * 2); g.fill();
  }
  const fib = g.getImageData(0, 0, N, N).data;
  c.width = c.height = 0;
  // the bulk random values: a seeded xorshift, inline (far cheaper than a call per value)
  let hs = 0x9e3779b9 ^ 1814;
  // the tooth: value noise on lattices of 4 and 2 px, wrapping at N, weighted .6 and .4
  const tooth = new Float32Array(N * N);
  for (let pass = 0; pass < 2; pass++) {
    const L = pass === 0 ? 4 : 2, k = pass === 0 ? .6 : .4;
    const M = N / L, lat = new Float32Array(M * M), C = noiseCols(N, L, M), row = new Float32Array(M + 1);
    for (let i = 0; i < M * M; i++) { hs ^= hs << 13; hs ^= hs >>> 17; hs ^= hs << 5; lat[i] = (hs >>> 0) / 4294967296; }
    for (let y = 0; y < N; y++) {
      noiseRow(lat, M, M, C, y, row, true);
      for (let x = 0, o = y * N; x < N; x++) { const ci = C.ix[x]; tooth[o + x] += k * (row[ci] + (row[ci + 1] - row[ci]) * C.wx[x]); }
    }
  }
  for (let i = 0; i < N * N; i++) {   // a light ground with darker hollows between the bumps of the tooth
    const t = tooth[i];
    hs ^= hs << 13; hs ^= hs >>> 17; hs ^= hs << 5;
    d[i] = .004 + .07 * t * t + .01 * ((hs >>> 0) / 4294967296) + .11 * (1 - fib[i * 4] / 255);
  }
  // the broad mottling, over the whole 1280 x 720 picture (lattices of 28 and 90 px)
  const lattice = L => {
    const cols = Math.ceil(W / L) + 2, rows = Math.ceil(H / L) + 2, v = new Float32Array(cols * rows);
    for (let i = 0; i < v.length; i++) v[i] = r();
    return {cols, rows, v, cx: noiseCols(W, L, 0), cy: noiseCols(H, L, 0), row: new Float32Array(cols)};
  };
  T.m1 = lattice(28); T.m2 = lattice(90);
  T.uu = new Float32Array(W);
  for (let x = 0; x < W; x++) { const u = (x + .5 - W / 2) / (W / 2); T.uu[x] = u * u; }
  T.d = d;
  return T;
}
function overlayJob(kind) {
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const g = c.getContext('2d');
  return {kind, c, g, img: g.createImageData(W, H), y: 0};
}
// Computes the job's rows up to y1 (exclusive); true when the variant is finished (its canvas filled).
function overlayRows(j, y1) {
  const T = overlayTile(), N = T.N, tile = T.d, px = j.img.data, m1 = T.m1, m2 = T.m2, uu = T.uu;
  const vy1 = j.kind === 'full' ? H : HW_Y, hh = vy1 / 2, vig = j.kind !== 'grain';
  const r1 = m1.row, r2 = m2.row, i1 = m1.cx.ix, w1 = m1.cx.wx, i2 = m2.cx.ix, w2 = m2.cx.wx;
  for (let y = j.y; y < y1; y++) {
    noiseRow(m1.v, m1.cols, m1.rows, m1.cy, y, r1, false); noiseRow(m2.v, m2.cols, m2.rows, m2.cy, y, r2, false);
    const v = (y + .5 - hh) / hh, vv = v * v, row = (y % N) * N, vr = vig && y < vy1;
    for (let x = 0, i = y * W * 4; x < W; x++, i += 4) {
      const a1 = i1[x], a2 = i2[x];
      const gr = tile[row + (x % N)] + .022 * (r1[a1] + (r1[a1 + 1] - r1[a1]) * w1[x]) + .024 * (r2[a2] + (r2[a2 + 1] - r2[a2]) * w2[x]);
      let a = gr;
      if (vr) {
        const q = (uu[x] + vv) * .5;
        if (q > .3025) { let t = (Math.sqrt(q) - .55) / .53; if (t > 1) t = 1; a = 1 - (1 - gr) * (1 - .15 * t * t * (3 - 2 * t)); }
      }
      if (a > .18) a = .18;
      px[i] = 255 - a * 195; px[i + 1] = 255 - a * 217; px[i + 2] = 255 - a * 239; px[i + 3] = 255;
    }
  }
  j.y = y1;
  if (y1 < H) return false;
  j.g.putImageData(j.img, 0, 0); j.img = null;
  return true;
}
function overlayTileFree() { const T = OVERLAY_TILE; T.d = T.m1 = T.m2 = T.uu = null; }
// The overlay for this frame (null at quality 'low'); a missing variant is finished at once (about 20 ms, rare: the
// frame loop builds all three behind the title and the cards).
function overlayFor(kind) {
  const O = RENDER_ST.ov, J = RENDER_ST.ovJob;
  if (O[kind] === null) {
    const j = J[kind] !== null ? J[kind] : overlayJob(kind);
    overlayRows(j, H); O[kind] = j.c; J[kind] = null;
    if (OVERLAY_TILE.d !== null && O.strip !== null && O.full !== null && O.grain !== null) overlayTileFree();
  }
  if (kind === 'strip') Art.overlay = O.strip;
  return O[kind];
}
// Builds the missing overlay variants, 24 rows at a time, for at most ms; true when all three exist. The frame loop
// calls it behind the title, the cards and card views, so a scene never waits for one.
function prepareOverlays(ms) {
  const O = RENDER_ST.ov, J = RENDER_ST.ovJob, t0 = performance.now();
  for (let i = 0; i < OV_KINDS.length; i++) {
    const k = OV_KINDS[i];
    if (O[k] !== null) continue;
    if (J[k] === null) J[k] = overlayJob(k);
    const j = J[k];
    while (performance.now() - t0 < ms) {
      if (overlayRows(j, Math.min(H, j.y + 24))) { O[k] = j.c; J[k] = null; break; }
    }
    if (O[k] === null) return false;
  }
  if (OVERLAY_TILE.d !== null) overlayTileFree();   // the tile is only needed to build them
  if (Art.overlay === null) Art.overlay = O.strip;
  return true;
}

/* ---- the stacked full-resolution canvas for the screen layers ---- */
// main.js's resize() calls it with the screen's pixel ratio d (view.dpr is the world's) and the world's CSS origin.
function uiResize(d, oxCss, oyCss) {
  const U = RENDER_ST.ui, want = view.dpr < d * .9;
  if (want) {
    if (U.cv === null) {
      U.cv = document.createElement('canvas');
      U.cv.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;display:block;pointer-events:none';
      const z = getComputedStyle(cv).zIndex; if (z !== 'auto') U.cv.style.zIndex = z;   // right above #c, under the cards
      cv.parentNode.insertBefore(U.cv, cv.nextSibling);
      U.cx = U.cv.getContext('2d');
    }
    const bw = Math.max(1, Math.round(innerWidth * d)), bh = Math.max(1, Math.round(innerHeight * d));
    if (U.cv.width !== bw || U.cv.height !== bh) { U.cv.width = bw; U.cv.height = bh; }
    U.cv.style.display = 'block';
    U.d = d; U.ox = Math.round(oxCss * d); U.oy = Math.round(oyCss * d);
  } else if (U.cv !== null && U.on) { U.cv.width = U.cv.height = 0; U.cv.style.display = 'none'; }
  U.on = want;
}

/* ---- C5 phone pads in the letterbox bars ---- */
function padSprites(s, w, h) {
  const Q = RENDER_ST.pad;
  if (Q.s === s && Q.w === w && Q.h === h && Q.fg === HUD_FONTS.gen) return Q.cv;
  for (let i = 0; i < 4; i++) {
    const c = Q.cv[i] || (Q.cv[i] = document.createElement('canvas')); c.width = Math.ceil(w * s); c.height = Math.ceil(h * s);
    const g = c.getContext('2d'); g.setTransform(s, 0, 0, s, 0, 0);
    if (i > 1) {   // pressed: a warm wash and a thick border in the lane's color
      g.fillStyle = i === 2 ? 'rgba(226,167,46,.32)' : 'rgba(176,40,40,.24)'; rr(g, 2, 2, w - 4, h - 4, 14); g.fill();
      g.strokeStyle = i === 2 ? '#e2a72e' : '#b02828'; g.lineWidth = 6; rr(g, 5, 5, w - 10, h - 10, 11); g.stroke();
      continue;
    }
    g.fillStyle = 'rgba(244,231,198,.9)'; rr(g, 2, 2, w - 4, h - 4, 14); g.fill();
    g.strokeStyle = i === 0 ? '#8a6418' : '#8e2224'; g.lineWidth = 3; rr(g, 4, 4, w - 8, h - 8, 12); g.stroke();
    g.save(); g.translate(w / 2, h / 2 - 16); g.scale(1.5, 1.5); paintNote(g, i, false); g.restore();
    g.textAlign = 'center'; g.fillStyle = '#4a2e14'; g.font = '26px "IM Fell English SC", Georgia';
    g.fillText(i === 0 ? 'Fife' : 'Drum', w / 2, h / 2 + 34);
  }
  Q.s = s; Q.w = w; Q.h = h; Q.fg = HUD_FONTS.gen;
  return Q.cv;
}
// The pads in the letterbox bars (C5). clear: the canvas keeps last frame's pixels (the world canvas), so each pad's
// rect is cleared to the bar color first. none: a story scene is playing: the rects are only cleared (on the stacked
// canvas, already clear, nothing is drawn), so the bars stay plain until the scene ends.
function drawPads(c, s, ox, oy, clear, none) {
  const L = Layout.pads; if (L === null) return;
  const spr = padSprites(s, L.fife.w, L.fife.h);
  c.setTransform(1, 0, 0, 1, 0, 0);
  for (let i = 0; i < 2; i++) {
    const r = i === 0 ? L.fife : L.drum, X = Math.round(ox + r.x * s), Y = Math.round(oy + r.y * s);
    if (clear) { c.fillStyle = RENDER_ST.BAR; c.fillRect(X, Y, spr[i].width, spr[i].height); }
    if (none) continue;
    c.drawImage(spr[i], X, Y);
    const a = i === 0 ? S.animF : S.animD;
    if (a > .01) { c.globalAlpha = Math.min(1, a); c.drawImage(spr[2 + i], X, Y); c.globalAlpha = 1; }
  }
}

function render(t) {
  const P = palette(); S.P = P;
  Art.cache.tick();
  const R = RENDER_ST, U = R.ui, F = R.fr, k = deviceScale(), sv = Story.view(), noStrip = Story.hides('highway'), grade = !Story.hides('grade');
  Art.cache.ext = R.cacheBytes();
  // screen caches that grew past what LIMIT leaves for art (the HUD's at a round's start): art is freed now, not at its
  // next build; what the last frame drew stays, so a screen too big for LIMIT on its own cannot empty the cache
  if (Art.cache.bytes + Art.cache.ext > Art.cache.LIMIT) Art.cache.evict(null, Art.cache.frame - 1);
  // F1: the landing shake, a sine of the clock (screen units scaled to device px), never under reduced motion
  let shx = 0, shy = 0;
  if (S.shake > 0 && !Settings.get('reducedMotion')) { const a = S.shake * .5; shx = a * Math.sin(S.clock * 83); shy = a * .6 * Math.sin(S.clock * 61 + 1.7); }
  // the picture: from the whole device pixel (X0, Y0); a partly covered last column or row is inside the clip, so it
  // is painted (with the world's edge) and never left in the bar color
  const shaking = shx !== 0 || shy !== 0, X0 = view.ox, Y0 = view.oy;
  const WW = Math.max(1, Math.min(cv.width - X0, Math.ceil(W * k - 1e-6))), HH = Math.max(1, Math.min(cv.height - Y0, Math.ceil(H * k - 1e-6)));
  F.k = k; F.tx = X0 + shx * k; F.ty = Y0 + shy * k; F.WW = WW; F.HH = HH;
  // 0 (R6): clear the letterbox bars only when something drew there; clear the picture only where it may not be painted
  cx.setTransform(1, 0, 0, 1, 0, 0); cx.fillStyle = R.BAR;
  if (shaking || R.shook) cx.fillRect(0, 0, cv.width, cv.height);
  else if (R.lbDirty) {
    if (Y0 > 0) cx.fillRect(0, 0, cv.width, Y0);
    if (Y0 + HH < cv.height) cx.fillRect(0, Y0 + HH, cv.width, cv.height - Y0 - HH);
    if (X0 > 0) cx.fillRect(0, Y0, X0, HH);
    if (X0 + WW < cv.width) cx.fillRect(X0 + WW, Y0, cv.width - X0 - WW, HH);
  }
  // the world (GL or 2D sky and sea, then the land) paints every pixel of the picture at zoom 1 and above, the strip
  // the rest; a card view, a zoom below 1, or a shot without the strip leaves pixels the clear must cover
  if (!shaking) { if (sv !== 'world' || S.cam.z < 1) cx.fillRect(X0, Y0, WW, HH); else if (noStrip) cx.fillRect(X0, Y0 + Math.floor(HW_Y * k), WW, HH - Math.floor(HW_Y * k)); }
  R.lbDirty = false; R.shook = shaking;
  // the camera: zoom 1 within .002 is exactly 1 (R6), where the clamp pins it to the rest position
  let z = S.cam.z; if (Math.abs(z - 1) < .002) z = 1;
  const hx = CX / z, hy = CY / z;
  F.z = z; F.fx = clamp(S.cam.x, hx, W - hx); F.fy = clamp(S.cam.y, hy, HW_Y - hy);
  // S.camView (contracts.md, w5-15): the world-to-device mapping of this frame, device = ox + shake·ds + ds·(C + z·(world -
  // f)) with C = (CX, CY): fx, fy and z the camera, ds the device px per world unit at z 1, ox and oy the picture's
  // whole-pixel origin, shake the shake offset's length in world px (0 when none; shakeX, shakeY its parts), ctx the
  // context the camera was applied to
  let V = S.camView;
  if (!V || V.ds === undefined) V = S.camView = {fx: 0, fy: 0, z: 1, ds: 1, ox: 0, oy: 0, shake: 0, shakeX: 0, shakeY: 0, ctx: null};
  V.fx = F.fx; V.fy = F.fy; V.z = z; V.ds = k; V.ox = X0; V.oy = Y0;
  V.shake = shaking ? Math.hypot(shx, shy) : 0; V.shakeX = shx; V.shakeY = shy; V.ctx = cx;
  // layers 1-21s, on the world canvas; each layer guarded (worldRecover)
  worldClip(cx);
  worldCamera(cx);
  if (sv !== 'world') { try { Story.drawView(cx, P, t, sv); } catch (e) { worldRecover(cx, e, true); } }   // a full-card view (map, chapter, card1870) replaces 1-20
  else renderWorld(cx, P, t, F.fx, F.fy, z);
  cx.restore();
  try {
    // 21: grade (dusk tint, landing flash) over the scene area; the vignette is part of the overlay (24)
    if (grade) {
      if (P.dusk > 0) { cx.fillStyle = rgba(P.tint, .07 * P.dusk); cx.fillRect(0, 0, W, HW_Y); }
      if (S.flash > 0) { cx.fillStyle = rgba('#ff6e28', S.flash * .4); cx.fillRect(0, 0, W, HW_Y); }
    }
    Story.drawPost(cx, P, t);                              // 21s: scene post pass over 0..W x 0..HW_Y (sepia, fades, iris)
  } catch (e) { worldRecover(cx, e, false); }
  cx.restore();
  // layers 22-26 in screen space: on the world canvas, or on the full-resolution canvas when the world is rendered below
  // the screen's pixel ratio; each guarded (a layer that throws loses only itself)
  let ui = cx, us = k, uox = X0, uoy = Y0;
  if (U.on) {
    ui = U.cx; us = view.s * U.d; uox = U.ox; uoy = U.oy;
    ui.setTransform(1, 0, 0, 1, 0, 0); ui.clearRect(0, 0, U.cv.width, U.cv.height);
  }
  const HR = HUD_RES; HR.s = us; HR.ox = uox; HR.oy = uoy;
  HR.sx = Math.round(shx * us); HR.sy = Math.round(shy * us); HR.tx = uox + shx * us; HR.ty = uoy + shy * us;
  uiClip(ui);
  for (let L = 22; L <= 26; L++) {
    try {
      if (L === 22) { if (!noStrip) drawHighway(ui, t); }                          // 22
      else if (L === 23) { if (!Story.hides('particles')) drawFront(ui, !noStrip); }   // 23
      else if (L === 24) { if (GOVERNOR.q !== 'low') drawPaper(ui, !grade ? 'grain' : noStrip ? 'full' : 'strip', !noStrip); }   // 24
      else if (L === 25) { if (!Story.hides('hud')) drawHUD(ui, t); }             // 25 (drawHUD itself draws only in play and between)
      else Story.drawOverlay(ui, t);                                                // 26: captions, bottom bar, labels, skip hint
    } catch (e) { renderFault(e); unwindCtx(ui); if (ui !== cx) unwindCtx(cx); uiClip(ui); }
  }
  ui.restore();
  if (Layout.pads !== null) {                                // C5, in the bars; plain bars under a story scene
    try { drawPads(ui, us, uox, uoy, !U.on, S.mode === 'story'); } catch (e) { renderFault(e); unwindCtx(ui); }
  }
}
// The frame's world clip (in device px) and its camera, set up again after a layer threw.
function worldClip(c) { const F = RENDER_ST.fr; c.save(); c.beginPath(); c.rect(F.tx, F.ty, F.WW, F.HH); c.clip(); c.setTransform(F.k, 0, 0, F.k, F.tx, F.ty); }
function worldCamera(c) { const F = RENDER_ST.fr; c.save(); c.translate(CX, CY); c.scale(F.z, F.z); c.translate(-F.fx, -F.fy); }
function worldRecover(c, e, cam) { renderFault(e); unwindCtx(c); worldClip(c); if (cam) worldCamera(c); }
function uiClip(c) { const H2 = HUD_RES, s = H2.s; c.save(); c.beginPath(); c.rect(H2.tx, H2.ty, Math.ceil(W * s - 1e-6), Math.ceil(H * s - 1e-6)); c.clip(); c.setTransform(s, 0, 0, s, H2.tx, H2.ty); }
// 23: the front particles. With the stacked canvas, those over the scene go on the world canvas, so the paper (24)
// lies over them as it does at full resolution, and those over the strip go on the stacked canvas, above the strip.
// Without the strip the whole frame is scene, so all of them go on the world canvas. drawParticles' y band (world
// units, contracts.md B.3) skips a particle wholly outside its canvas's part; each canvas is still clipped to its
// part, so one that straddles HW_Y is cut there.
function drawFront(ui, strip) {
  if (ui === cx) { drawParticles(cx, 'front'); return; }
  const F = RENDER_ST.fr;
  cx.save(); cx.setTransform(F.k, 0, 0, F.k, F.tx, F.ty); cx.beginPath(); cx.rect(0, 0, W, strip ? HW_Y : H); cx.clip();
  drawParticles(cx, 'front', -Infinity, strip ? HW_Y : Infinity); cx.restore();
  if (strip) { ui.save(); ui.beginPath(); ui.rect(0, HW_Y, W, H - HW_Y); ui.clip(); drawParticles(ui, 'front', HW_Y, Infinity); ui.restore(); }
}
// 24: paper grain and vignette in one multiply pass. With the stacked full-resolution canvas the scene's part goes on
// the world canvas, under everything on the stacked one, and the strip's part over the strip on the stacked canvas,
// where the strip is opaque. Without the strip (story shots) all of it goes on the world canvas: a multiply onto the
// stacked canvas's transparent pixels would paint the paper itself.
function drawPaper(ui, kind, strip) {
  const ov = overlayFor(kind), F = RENDER_ST.fr;
  if (ui === cx) { ui.globalCompositeOperation = 'multiply'; ui.drawImage(ov, 0, 0, W, H); ui.globalCompositeOperation = 'source-over'; return; }
  cx.setTransform(F.k, 0, 0, F.k, F.tx, F.ty); cx.globalCompositeOperation = 'multiply';
  if (!strip) cx.drawImage(ov, 0, 0, W, H);
  else {
    cx.drawImage(ov, 0, 0, W, HW_Y, 0, 0, W, HW_Y);
    ui.globalCompositeOperation = 'multiply'; ui.drawImage(ov, 0, HW_Y, W, H - HW_Y, 0, HW_Y, W, H - HW_Y); ui.globalCompositeOperation = 'source-over';
  }
  cx.globalCompositeOperation = 'source-over'; cx.setTransform(1, 0, 0, 1, 0, 0);
}

// World layers 1-20, inside the camera transform. (fx, fy, z) is the clamped camera of this frame. Each layer is
// guarded: one that throws is reported and skipped, the others still draw (E.1.9).
const WORLD_STEPS = 28;
function renderWorld(c, P, t, fx, fy, z) {
  const cam = RENDER_ST.cam; cam.x = fx; cam.y = fy; cam.z = z;
  // the boats far to near (a stable insertion sort into a reused array: no per-frame allocation)
  const boats = RENDER_ST.boats; boats.length = 0;
  if (!Story.hides('boats')) for (let i = 0; i < S.boats.length; i++) {
    const b = S.boats[i]; let j = boats.length; boats.push(b);
    while (j > 0 && boats[j - 1].p > b.p) { boats[j] = boats[j - 1]; j--; }
    boats[j] = b;
  }
  for (let i = 0; i < WORLD_STEPS; i++) {
    try { worldLayer(c, P, t, i, boats); } catch (e) { worldRecover(c, e, true); }
  }
}
function worldLayer(c, P, t, i, boats) {
  switch (i) {
    case 0: {   // 1, 2: the GL sky and sea, else (also when SkySea throws) the 2D ones
      let gl = false;
      try { gl = !!SkySea.draw(c, P, t, RENDER_ST.cam); } catch (e) { worldRecover(c, e, true); }
      RENDER_ST.glSea = gl;
      if (!gl) { drawSky(c, P, t); drawSea(c, P, t); }
      return;
    }
    case 1: drawMoon(c, P, t); return;                                                   // 2a: moon (N12)
    case 2: if (!Story.hides('birds')) drawSkyExtras(c, P, t); return;                   // 2b: birds over the sea and the swash
    case 3: if (!Story.hides('warship')) drawWarshipReflection(c, P, t); return;         // 3
    case 4: if (!Story.hides('warship')) drawWarship(c, P, t); return;                   // 4
    case 5: Story.drawLayer(c, P, t, 'sea'); return;                                     // 4s
    case 6: for (let j = 0; j < boats.length; j++) if (boats[j].p < .82) drawBoat(c, P, t, boats[j]); return;   // 5: far boats
    case 7: if (!Story.hides('particles')) drawParticles(c, 'back'); return;             // 6
    case 8: if (!LAND_EARLY && !Story.hides('fog')) drawFog(c, P, t); return;            // 7 (today's place)
    case 9: drawPoint(c, P, t); return;                                                  // 7a
    case 10: if (LAND_EARLY) drawLand(c, P, t); return;                                  // 7b-7d
    case 11: {   // 8: near boats behind the harbor vessels, then the vessels. The boats have their own guard, so one that
      // throws never takes the vessels with it; after a throw the boats not reached here go to layer 9 instead (the one
      // that threw, marked 2, is not tried again this frame). nearBehind clears the marks before anything can throw.
      try {
        const bh = nearBehind(boats);
        for (let j = 0; j < boats.length; j++) if (bh[j] === 1) { bh[j] = 2; drawBoat(c, P, t, boats[j]); }
      } catch (e) { const bh = NEAR_B.behind; for (let j = 0; j < bh.length; j++) if (bh[j] === 1) bh[j] = 0; worldRecover(c, e, true); }
      if (!Story.hides('schooners')) for (let j = 0; j < S.schooners.length; j++) drawHarborVessel(c, P, t, S.schooners[j]);
      return;
    }
    case 12: Story.drawLayer(c, P, t, 'harbor'); return;                                 // 8s
    case 13: { const bh = NEAR_B.behind; for (let j = 0; j < boats.length; j++) if (boats[j].p >= .82 && bh[j] === 0) drawBoat(c, P, t, boats[j]); return; }   // 9: near boats
    case 14: drawFireGlow(c, t); return;                                                 // 10
    case 15: drawShore(c, P, t); return;                                                 // 11
    case 16: if (!LAND_EARLY) drawLand(c, P, t); return;                                 // 12 (today's place)
    case 17: if (LAND_EARLY && !Story.hides('fog')) drawFog(c, P, t); return;            // 12 (art-spec 4.8)
    case 18: Story.drawLayer(c, P, t, 'dune'); return;                                   // 13
    case 19: drawBackDune(c, P, t, drawMilitiaLayer); return;                            // 14, with 14m inside
    case 20: Story.drawLayer(c, P, t, 'ridge'); return;                                  // 14s
    case 21: if (!Story.hides('rings')) drawRings(c); return;                            // 15
    case 22: if (!Story.hides('gameSisters')) drawGameSisters(c, P, t); return;          // 16
    case 23: drawFrontDune(c, P, t); return;                                             // 17
    case 24: if (P.dusk > .6 && !Story.hides('fireflies')) drawFireflies(c, P, t); return;   // 18
    case 25: if (!Story.hides('particles')) drawParticles(c, 'mid'); return;             // 19
    case 26: Story.drawLayer(c, P, t, 'front'); return;                                  // 19s
    case 27: if (!Story.hides('pops')) drawPops(c); return;                              // 20
  }
}
// 8 and 9: a near boat (p >= .82) whose waterline lies above the waterline of the harbor vessel nearest it in x (its
// y, S.schooners[i].y) is behind that vessel, so the vessel's bow and bowsprit go over it: it is drawn in layer 8
// before the vessels, the others in layer 9 after them. A landing barge (p >= .98) is always in front, whatever the
// vessels' y. Marks NEAR_B.behind[j] for boats[j] (a reused array: 1 behind, 2 drawn behind, 0 in front). None while
// the vessels are hidden. No allocation a frame: boatXY (B.2, the one position formula) returns a new {x, y}, so it is
// not called per boat. A posed story boat is at (b.wx, b.wy) (B.2). A boat rowing its path comes down the screen as p
// grows, so with the vessels on one waterline (contracts note 5: one y for all three) "behind" is "p below the p
// where boatXY's y reaches that line", found once per lane and line by bisection on a reused probe boat. Vessels at
// different heights fall back to boatXY per boat.
const NEAR_B = {behind: new Uint8Array(32), vy: NaN, pv: new Float64Array(8), probe: {lane: 0, p: 0, wx: null, wy: null}};
function nearP(lane, vy) {
  const q = NEAR_B.probe; let lo = .82, hi = .98;
  q.lane = lane; q.p = lo; if (boatXY(q).y >= vy) return lo;
  q.p = hi; if (boatXY(q).y < vy) return hi;
  for (let i = 0; i < 18; i++) { q.p = (lo + hi) / 2; if (boatXY(q).y < vy) lo = q.p; else hi = q.p; }
  return hi;
}
function nearVesselY(vs, x) {
  let v = vs[0], d = Math.abs(v.x - x);
  for (let i = 1; i < vs.length; i++) { const e = Math.abs(vs[i].x - x); if (e < d) { d = e; v = vs[i]; } }
  return v.y;
}
function nearBehind(boats) {
  const B = NEAR_B, vs = S.schooners, n = boats.length;
  if (B.behind.length < n) B.behind = new Uint8Array(n * 2);
  const bh = B.behind; bh.fill(0, 0, n);
  if (Story.hides('schooners') || vs.length === 0) return bh;
  const vy = vs[0].y; let one = vy === vy;
  for (let i = 1; i < vs.length; i++) if (vs[i].y !== vy) one = false;
  if (one && vy !== B.vy) { B.vy = vy; for (let l = 0; l < LANES.length && l < B.pv.length; l++) B.pv[l] = nearP(l, vy); }
  for (let j = 0; j < n; j++) {
    const b = boats[j]; if (b.p < .82 || b.p >= .98) continue;
    if (b.wx != null) { if (b.wy < nearVesselY(vs, b.wx)) bh[j] = 1; }
    else if (one && b.lane >= 0 && b.lane < LANES.length && b.lane < B.pv.length) { if (b.p < B.pv[b.lane]) bh[j] = 1; }
    else { const q = boatXY(b); if (q.y < nearVesselY(vs, q.x)) bh[j] = 1; }
  }
  return bh;
}
// 14m: the gameplay ghost militia. drawBackDune calls it between its cedar rows, before the hiding cedar (contracts.md
// B.5.1), so the ghosts stand among the trees.
function drawMilitiaLayer(c, P, t) { if (!Story.hides('militia')) drawMilitia(c, P, t); }

// The tower, the house and the story actors standing at the house (layers 7b, 7c, 7d), wherever LAND_EARLY puts them.
function drawLand(c, P, t) {
  drawLighthouse(c, P, t, S.lamp);                                                         // 7b
  drawHouse(c, P, t, S.house);                                                             // 7c
  Story.drawLayer(c, P, t, 'point');                                                       // 7d
}
