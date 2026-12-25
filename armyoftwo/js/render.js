'use strict';
/* The Army of Two: the render pipeline. Owner: W5 (render pipeline).
   The layer list (art-spec 4.8 numbering, plus the story hooks marked s) and the Story hooks are contracts:
   aot/contracts.md B.5. World layers 1-20 are drawn inside the camera transform (world units); layers 21-26 in screen
   space (1280 x 720). A layer whose hide key Story.hides() returns true for is skipped. */
function render(t) {
  const P = palette(); S.P = P;
  Art.cache.tick();
  cx.setTransform(1, 0, 0, 1, 0, 0);
  cx.fillStyle = '#0d1626'; cx.fillRect(0, 0, cv.width, cv.height);
  const sh = S.shake > 0 ? (Math.random() - .5) * S.shake : 0;
  cx.setTransform(view.s * view.dpr, 0, 0, view.s * view.dpr, view.ox + sh, view.oy + sh * .6);
  cx.save(); cx.beginPath(); cx.rect(0, 0, W, H); cx.clip();
  cx.save();
  const z = S.cam.z, hx = CX / z, hy = CY / z;
  const fx = clamp(S.cam.x, hx, W - hx), fy = clamp(S.cam.y, hy, HW_Y - hy);
  if (S.camView) { S.camView.fx = fx; S.camView.fy = fy; S.camView.z = z; } else S.camView = {fx, fy, z};
  cx.translate(CX, CY); cx.scale(z, z); cx.translate(-fx, -fy);
  const sv = Story.view();
  if (sv !== 'world') Story.drawView(cx, P, t, sv);       // a full-card view (map, chapter, card1870) replaces 1-20
  else renderWorld(cx, P, t, fx, fy, z);
  cx.restore();
  // 21: grade (dusk tint, landing flash, vignette) over the scene area; a scene's own grade may replace it
  if (!Story.hides('grade')) {
    if (P.dusk > 0) { cx.fillStyle = rgba(P.tint, .07 * P.dusk); cx.fillRect(0, 0, W, HW_Y); }
    if (S.flash > 0) { cx.fillStyle = `rgba(255,110,40,${S.flash * .4})`; cx.fillRect(0, 0, W, HW_Y); }
    const vg = cx.createRadialGradient(W / 2, H * .42, H * .3, W / 2, H * .42, H * .95);
    vg.addColorStop(0, 'rgba(60,35,10,0)'); vg.addColorStop(.7, 'rgba(60,35,10,.12)'); vg.addColorStop(1, 'rgba(40,20,6,.55)');
    cx.fillStyle = vg; cx.fillRect(0, 0, W, HW_Y);
  }
  Story.drawPost(cx, P, t);                                // 21s: scene post pass over 0..W x 0..HW_Y (sepia, fades, iris)
  if (!Story.hides('highway')) drawHighway(cx, t);         // 22
  if (!Story.hides('particles')) drawParticles(cx, 'front'); // 23
  if (!paperPat) paperPat = cx.createPattern(PAPER, 'repeat');   // 24: paper grain over the whole W x H
  cx.save(); cx.globalCompositeOperation = 'multiply'; cx.globalAlpha = .6; cx.fillStyle = paperPat; cx.fillRect(0, 0, W, H); cx.restore();
  if (!Story.hides('hud')) drawHUD(cx, t);                 // 25 (drawHUD itself draws only in play and between)
  Story.drawOverlay(cx, t);                                // 26: captions, bottom bar, labels, skip hint (screen space)
  cx.restore();
}

// World layers 1-20, inside the camera transform. (fx, fy, z) is the clamped camera of this frame.
function renderWorld(c, P, t, fx, fy, z) {
  if (!SkySea.draw(c, P, t, {x: fx, y: fy, z})) { drawSky(c, P, t); drawSea(c, P, t); }   // 1, 2
  drawMoon(c, P, t);                                                                       // 2a: moon (N12)
  if (!Story.hides('birds')) drawSkyExtras(c, P, t);                                       // 2b: gulls, far headland
  if (!Story.hides('warship')) { drawWarshipReflection(c, P, t); drawWarship(c, P, t); }   // 3, 4
  Story.drawLayer(c, P, t, 'sea');                                                         // 4s
  const boats = Story.hides('boats') ? [] : S.boats.slice().sort((a, b) => a.p - b.p);
  for (const b of boats) if (b.p < .82) drawBoat(c, P, t, b);                              // 5: far boats
  if (!Story.hides('particles')) drawParticles(c, 'back');                                 // 6
  if (!LAND_EARLY && !Story.hides('fog')) drawFog(c, P, t);                                // 7 (today's place)
  drawPoint(c, P, t);                                                                      // 7a
  if (LAND_EARLY) drawLand(c, P, t);                                                       // 7b-7d
  if (!Story.hides('schooners')) for (const s of S.schooners) drawHarborVessel(c, P, t, s); // 8
  Story.drawLayer(c, P, t, 'harbor');                                                      // 8s
  for (const b of boats) if (b.p >= .82) drawBoat(c, P, t, b);                             // 9: near boats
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
