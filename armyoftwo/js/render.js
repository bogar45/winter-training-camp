'use strict';
/* The Army of Two: the render pipeline. Owner: W5 (render pipeline).
   The layer list (art-spec 4.8 numbering, plus the story hooks marked s) and the Story hooks are contracts:
   aot/contracts.md B.5. World layers 1-20 are drawn inside the camera transform (world units); layers 21-26 in screen
   space (1280 x 720). A layer whose hide key Story.hides() returns true for is skipped.
   Pipeline rules (controls-perf R2, R6, F1; art-spec 1.13, 5.2):
   - Only the letterbox bars are cleared, and only when something drew there (a resize, a shake): the painted world is
     opaque. Card views, zoom-outs and scenes without the music strip clear the picture first, as a safety net.
   - The world is clipped to whole device pixels; a camera within .002 of zoom 1 snaps to exactly 1 (whole pixels).
   - The landing shake is a sine of the game clock, in screen units, and off under reduced motion.
   - Layer 24, Art.overlay: paper grain and vignette pre-composited into one darkening canvas (warm brown, per-pixel
     alpha at most .18; vignette about .14 at the corners), drawn in one pass. Off at quality 'low'.
   - When the resolution governor (main.js) renders the world below the screen's pixel ratio, the music strip, the
     HUD, the scene overlay and the phone pads go to a second, full-resolution canvas stacked above it (the "ui"
     canvas), so text and notes stay crisp at DPR 2. */
const RENDER_ST = {
  lbDirty: true, shook: false, boats: [], glSea: false,   // glSea: the last frame's sky and sea came from SkySea (opaque)
  ov: {strip: null, full: null, grain: null},   // overlay variants: vignette above the strip | over the whole picture | grain only
  ui: {cv: null, cx: null, on: false, d: 1, ox: 0, oy: 0},
  pad: {cv: [null, null, null, null], s: 0, w: 0, h: 0, fg: 0},   // fife, drum, and their pressed glows
  bytes() {
    let b = hudBytes();
    for (const k in this.ov) if (this.ov[k] !== null) b += this.ov[k].width * this.ov[k].height * 4;
    if (this.ui.cv !== null) b += this.ui.cv.width * this.ui.cv.height * 4;
    for (const c of this.pad.cv) if (c !== null) b += c.width * c.height * 4;
    return b;
  },
};

/* ---- R2: the darkening overlay ---- */
// alpha = 1 - (1 - grain)(1 - vignette), capped at .18, color #3c2610 (a warm brown, so the darkening stays warm).
// grain: fine paper noise, soft mottling, rare specks and fibres, from a seeded 256 px tile (never Math.random).
// vignette ('strip': over 0..HW_Y as before, the strip gets grain only; 'full': over the whole picture, for scenes
// without the strip; 'grain': none, for scene shots that grade themselves).
const OVERLAY_TILE = {d: null};
function overlayTile() {
  if (OVERLAY_TILE.d !== null) return OVERLAY_TILE.d;
  const N = 256, r = Art.rng(1814), d = new Float32Array(N * N);
  const c = document.createElement('canvas'); c.width = c.height = N; const g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, N, N);
  g.strokeStyle = 'rgba(0,0,0,.38)'; g.lineWidth = .7;
  for (let i = 0; i < 70; i++) {
    const x = r() * N, y = r() * N, a = r() * Math.PI;
    for (let ox = -N; ox <= N; ox += N) for (let oy = -N; oy <= N; oy += N) {   // wrap, so the tile repeats seamlessly
      if (x + ox < -30 || x + ox > N + 30 || y + oy < -30 || y + oy > N + 30) continue;
      g.beginPath(); g.moveTo(x + ox, y + oy); g.quadraticCurveTo(x + ox + Math.cos(a) * 10 + 4, y + oy + Math.sin(a) * 10, x + ox + Math.cos(a) * 22, y + oy + Math.sin(a) * 22); g.stroke();
    }
  }
  const fib = g.getImageData(0, 0, N, N).data;
  c.width = c.height = 0;
  // mottling: value noise on a 16 px lattice, smoothly interpolated (wraps at 256)
  const L = 16, M = N / L, lat = new Float32Array(M * M), tooth = new Float32Array(N * N / 4);
  for (let i = 0; i < M * M; i++) lat[i] = r();
  for (let i = 0; i < N * N / 4; i++) tooth[i] = r();   // 2 px paper tooth
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const gx = x / L, gy = y / L, x0 = Math.floor(gx), y0 = Math.floor(gy), fx = gx - x0, fy = gy - y0;
    const sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
    const a = lat[(y0 % M) * M + x0 % M], b = lat[(y0 % M) * M + (x0 + 1) % M], cc = lat[((y0 + 1) % M) * M + x0 % M], dd = lat[((y0 + 1) % M) * M + (x0 + 1) % M];
    const mot = (a + (b - a) * sx) + ((cc + (dd - cc) * sx) - (a + (b - a) * sx)) * sy;
    const i = y * N + x;
    const tq = .55 * r() + .45 * tooth[(y >> 1) * (N >> 1) + (x >> 1)];   // squared: a light ground with darker tooth
    d[i] = .006 + .11 * tq * tq + .02 * mot + (r() < .012 ? .05 : 0) + .09 * (1 - fib[i * 4] / 255);
  }
  return (OVERLAY_TILE.d = d);
}
function buildOverlay(kind) {
  const OW = W, OH = H, tile = overlayTile(), N = 256;
  const c = document.createElement('canvas'); c.width = OW; c.height = OH;
  const g = c.getContext('2d'), img = g.createImageData(OW, OH), px = img.data;
  const vy1 = kind === 'full' ? H : HW_Y, cy = vy1 / 2, hw = W / 2, hh = vy1 / 2;
  for (let y = 0; y < OH; y++) {
    const v = (y + .5 - cy) / hh, row = (y % N) * N, vig = kind !== 'grain' && y < vy1;
    for (let x = 0; x < OW; x++) {
      const gr = tile[row + (x % N)];
      let av = 0;
      if (vig) { const u = (x + .5 - hw) / hw, dd = Math.sqrt((u * u + v * v) * .5), t = clamp((dd - .55) / .53, 0, 1); av = .15 * t * t * (3 - 2 * t); }
      const a = Math.min(.18, 1 - (1 - gr) * (1 - av)), i = (y * OW + x) * 4;
      px[i] = 60; px[i + 1] = 38; px[i + 2] = 16; px[i + 3] = Math.round(a * 255);
    }
  }
  g.putImageData(img, 0, 0);
  return c;
}
// The overlay for this frame (null at quality 'low'); builds a missing variant (about 20 ms, once).
function overlayFor(kind) {
  const O = RENDER_ST.ov;
  if (O[kind] === null) O[kind] = buildOverlay(kind);
  if (kind === 'strip') Art.overlay = O.strip;
  return O[kind];
}
// Builds one missing overlay variant; the frame loop calls it while cards are up, so a scene never waits for one.
function prepareOverlays() {
  const O = RENDER_ST.ov;
  for (const k of ['strip', 'full', 'grain']) if (O[k] === null) { overlayFor(k); return false; }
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
function drawPads(c, s, ox, oy, clear) {
  const L = Layout.pads; if (L === null) return;
  const spr = padSprites(s, L.fife.w, L.fife.h);
  c.setTransform(1, 0, 0, 1, 0, 0);
  for (let i = 0; i < 2; i++) {
    const r = i === 0 ? L.fife : L.drum, X = Math.round(ox + r.x * s), Y = Math.round(oy + r.y * s);
    if (clear) { c.fillStyle = '#0d1626'; c.fillRect(X, Y, spr[i].width, spr[i].height); }
    c.drawImage(spr[i], X, Y);
    const a = i === 0 ? S.animF : S.animD;
    if (a > .01) { c.globalAlpha = Math.min(1, a); c.drawImage(spr[2 + i], X, Y); c.globalAlpha = 1; }
  }
}

function render(t) {
  const P = palette(); S.P = P;
  Art.cache.tick();
  const R = RENDER_ST, U = R.ui, k = deviceScale(), sv = Story.view(), noStrip = Story.hides('highway');
  // F1: the landing shake, a sine of the clock (screen units scaled to device px), never under reduced motion
  let shx = 0, shy = 0;
  if (S.shake > 0 && !Settings.get('reducedMotion')) { const a = S.shake * .5; shx = a * Math.sin(S.clock * 83); shy = a * .6 * Math.sin(S.clock * 61 + 1.7); }
  const shaking = shx !== 0 || shy !== 0, X0 = view.ox, Y0 = view.oy, WW = Math.floor(W * k + 1e-6), HH = Math.floor(H * k + 1e-6);
  const tx = X0 + shx * k, ty = Y0 + shy * k;
  // R6: clear the letterbox bars only when something drew there; clear the picture only where it may not be painted
  cx.setTransform(1, 0, 0, 1, 0, 0); cx.fillStyle = '#0d1626';
  if (shaking || R.shook) cx.fillRect(0, 0, cv.width, cv.height);
  else if (R.lbDirty) {
    if (Y0 > 0) cx.fillRect(0, 0, cv.width, Y0);
    if (Y0 + HH < cv.height) cx.fillRect(0, Y0 + HH, cv.width, cv.height - Y0 - HH);
    if (X0 > 0) cx.fillRect(0, Y0, X0, HH);
    if (X0 + WW < cv.width) cx.fillRect(X0 + WW, Y0, cv.width - X0 - WW, HH);
  }
  // the 2D sea fallback leaves a seam at the shoreline (the sea rect ends at BEACH + 4, under semi-transparent foam), so
  // without the GL sky and sea the picture is cleared as before
  if (!shaking) { if (sv !== 'world' || S.cam.z < 1 || !R.glSea) cx.fillRect(X0, Y0, WW, HH); else if (noStrip) cx.fillRect(X0, Y0 + Math.floor(HW_Y * k), WW, HH - Math.floor(HW_Y * k)); }
  R.lbDirty = false; R.shook = shaking;
  cx.save(); cx.beginPath(); cx.rect(shaking ? tx : X0, shaking ? ty : Y0, WW, HH); cx.clip();
  cx.setTransform(k, 0, 0, k, tx, ty);
  cx.save();
  let z = S.cam.z; if (Math.abs(z - 1) < .002) z = 1;   // R6: zoom 1 within .002 is exactly 1, on whole pixels
  const hx = CX / z, hy = CY / z;
  const fx = clamp(S.cam.x, hx, W - hx), fy = clamp(S.cam.y, hy, HW_Y - hy);
  if (S.camView) { S.camView.fx = fx; S.camView.fy = fy; S.camView.z = z; } else S.camView = {fx, fy, z};
  cx.translate(CX, CY); cx.scale(z, z); cx.translate(-fx, -fy);
  if (sv !== 'world') Story.drawView(cx, P, t, sv);       // a full-card view (map, chapter, card1870) replaces 1-20
  else renderWorld(cx, P, t, fx, fy, z);
  cx.restore();
  // 21: grade (dusk tint, landing flash) over the scene area; the vignette is part of the overlay (24)
  const grade = !Story.hides('grade');
  if (grade) {
    if (P.dusk > 0) { cx.fillStyle = rgba(P.tint, .07 * P.dusk); cx.fillRect(0, 0, W, HW_Y); }
    if (S.flash > 0) { cx.fillStyle = rgba('#ff6e28', S.flash * .4); cx.fillRect(0, 0, W, HW_Y); }
  }
  Story.drawPost(cx, P, t);                                // 21s: scene post pass over 0..W x 0..HW_Y (sepia, fades, iris)
  // the screen layers go to the full-resolution canvas when the world is rendered below the screen's pixel ratio
  let ui = cx, us = k;
  if (U.on) {
    ui = U.cx; us = view.s * U.d;
    ui.setTransform(1, 0, 0, 1, 0, 0); ui.clearRect(0, 0, U.cv.width, U.cv.height);
    ui.save(); ui.beginPath(); ui.rect(U.ox + shx * us, U.oy + shy * us, Math.floor(W * us + 1e-6), Math.floor(H * us + 1e-6)); ui.clip();
    ui.setTransform(us, 0, 0, us, U.ox + shx * us, U.oy + shy * us);
  }
  const HR = HUD_RES; HR.s = us; HR.ox = U.on ? U.ox : X0; HR.oy = U.on ? U.oy : Y0;
  HR.sx = Math.round(shx * us); HR.sy = Math.round(shy * us); HR.tx = HR.ox + shx * us; HR.ty = HR.oy + shy * us;
  if (!noStrip) drawHighway(ui, t);                        // 22
  if (!Story.hides('particles')) drawParticles(ui, 'front'); // 23
  if (GOVERNOR.q !== 'low') {                              // 24: paper grain and vignette, one pass
    const ov = overlayFor(!grade ? 'grain' : noStrip ? 'full' : 'strip');
    if (U.on && !noStrip) {
      cx.drawImage(ov, 0, 0, W, HW_Y, 0, 0, W, HW_Y);
      ui.drawImage(ov, 0, HW_Y, W, H - HW_Y, 0, HW_Y, W, H - HW_Y);
    } else cx.drawImage(ov, 0, 0, W, H);
  }
  if (!Story.hides('hud')) drawHUD(ui, t);                 // 25 (drawHUD itself draws only in play and between)
  Story.drawOverlay(ui, t);                                // 26: captions, bottom bar, labels, skip hint (screen space)
  if (U.on) ui.restore();
  cx.restore();
  if (Layout.pads !== null) drawPads(ui, us, U.on ? U.ox : X0, U.on ? U.oy : Y0, !U.on);   // C5, in the bars
}

// World layers 1-20, inside the camera transform. (fx, fy, z) is the clamped camera of this frame.
function renderWorld(c, P, t, fx, fy, z) {
  if (!(RENDER_ST.glSea = SkySea.draw(c, P, t, {x: fx, y: fy, z}))) { drawSky(c, P, t); drawSea(c, P, t); }   // 1, 2
  drawMoon(c, P, t);                                                                       // 2a: moon (N12)
  if (!Story.hides('birds')) drawSkyExtras(c, P, t);                                       // 2b: gulls, far headland
  if (!Story.hides('warship')) { drawWarshipReflection(c, P, t); drawWarship(c, P, t); }   // 3, 4
  Story.drawLayer(c, P, t, 'sea');                                                         // 4s
  // the boats far to near (a stable insertion sort into a reused array: no per-frame allocation)
  const boats = RENDER_ST.boats; boats.length = 0;
  if (!Story.hides('boats')) for (let i = 0; i < S.boats.length; i++) {
    const b = S.boats[i]; let j = boats.length; boats.push(b);
    while (j > 0 && boats[j - 1].p > b.p) { boats[j] = boats[j - 1]; j--; }
    boats[j] = b;
  }
  for (let i = 0; i < boats.length; i++) if (boats[i].p < .82) drawBoat(c, P, t, boats[i]);   // 5: far boats
  if (!Story.hides('particles')) drawParticles(c, 'back');                                 // 6
  if (!LAND_EARLY && !Story.hides('fog')) drawFog(c, P, t);                                // 7 (today's place)
  drawPoint(c, P, t);                                                                      // 7a
  if (LAND_EARLY) drawLand(c, P, t);                                                       // 7b-7d
  if (!Story.hides('schooners')) for (let i = 0; i < S.schooners.length; i++) drawHarborVessel(c, P, t, S.schooners[i]); // 8
  Story.drawLayer(c, P, t, 'harbor');                                                      // 8s
  for (let i = 0; i < boats.length; i++) if (boats[i].p >= .82) drawBoat(c, P, t, boats[i]);  // 9: near boats
  drawFireGlow(c, t);                                                                      // 10
  drawShore(c, P, t);                                                                      // 11
  if (!LAND_EARLY) drawLand(c, P, t);                                                      // 12 (today's place)
  if (LAND_EARLY && !Story.hides('fog')) drawFog(c, P, t);                                 // 12 (art-spec 4.8)
  Story.drawLayer(c, P, t, 'dune');                                                        // 13
  drawBackDune(c, P, t, drawMilitiaLayer);                                                 // 14, with 14m inside
  Story.drawLayer(c, P, t, 'ridge');                                                       // 14s
  if (!Story.hides('rings')) drawRings(c);                                                 // 15
  if (!Story.hides('gameSisters')) drawGameSisters(c, P, t);                               // 16
  drawFrontDune(c, P, t);                                                                  // 17
  if (P.dusk > .6 && !Story.hides('fireflies')) drawFireflies(c, P, t);                    // 18
  if (!Story.hides('particles')) drawParticles(c, 'mid');                                  // 19
  Story.drawLayer(c, P, t, 'front');                                                       // 19s
  if (!Story.hides('pops')) drawPops(c);                                                   // 20
}
// 14m: the gameplay ghost militia. drawBackDune calls it between its cedar rows (contracts.md B.5.1; stub: after them).
function drawMilitiaLayer(c, P, t) { if (!Story.hides('militia')) drawMilitia(c, P, t); }

// The tower, the house and the story actors standing at the house (layers 7b, 7c, 7d), wherever LAND_EARLY puts them.
function drawLand(c, P, t) {
  drawLighthouse(c, P, t, S.lamp);                                                         // 7b
  drawHouse(c, P, t, S.house);                                                             // 7c
  Story.drawLayer(c, P, t, 'point');                                                       // 7d
}
