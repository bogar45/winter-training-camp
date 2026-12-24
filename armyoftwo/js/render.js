'use strict';
/* The Army of Two: the frame renderer (scene layers, camera, colour grade, HUD) */
function render(t) {
  const P = palette(); S.P = P;
  cx.setTransform(1, 0, 0, 1, 0, 0);
  cx.fillStyle = '#0d1626'; cx.fillRect(0, 0, cv.width, cv.height);
  const sh = S.shake > 0 ? (Math.random() - .5) * S.shake : 0;
  cx.setTransform(view.s * view.dpr, 0, 0, view.s * view.dpr, view.ox + sh, view.oy + sh * .6);
  cx.save(); cx.beginPath(); cx.rect(0, 0, W, H); cx.clip();
  // the painted scene, seen through a gently moving camera
  cx.save();
  const z = S.cam.z, hx = CX / z, hy = CY / z;
  const fx = clamp(S.cam.x, hx, W - hx), fy = clamp(S.cam.y, hy, HW_Y - hy);
  cx.translate(CX, CY); cx.scale(z, z); cx.translate(-fx, -fy);
  drawSky(cx, P, t);
  drawSea(cx, P, t);
  drawFrigateReflection(cx, P, t);
  drawFrigate(cx, P, t);
  const boats = S.boats.slice().sort((a, b) => a.p - b.p);
  for (const b of boats) if (b.p < .82) drawBoat(cx, P, b, t);
  drawParticles(cx, 'back');
  drawFog(cx, P, t);
  for (const s of S.schooners) drawSchooner(cx, P, s, t);
  for (const b of boats) if (b.p >= .82) drawBoat(cx, P, b, t);
  drawFireGlow(cx, t);
  drawShore(cx, P, t);
  drawLighthouse(cx, P, t);
  if (S.mode === 'intro') { drawSister(cx, 1160, 280, 0, t, .3); drawSister(cx, 1216, 280, 1, t + .3, .3); }
  drawBackDune(cx, P, t);
  drawRings(cx);
  if (S.mode !== 'intro') { drawSister(cx, S.sisX - 32, 616, 0, t); drawSister(cx, S.sisX + 34, 619, 1, t + .3); }
  drawFrontDune(cx, P, t);
  if (P.dusk > .6) drawFireflies(cx, P, t);
  drawParticles(cx, 'mid');
  drawPops(cx);
  cx.restore();
  // colour grade: warm tint, landing flash, sepia vignette
  if (P.dusk > 0) { cx.fillStyle = rgba(P.tint, .07 * P.dusk); cx.fillRect(0, 0, W, HW_Y); }
  if (S.flash > 0) { cx.fillStyle = `rgba(255,110,40,${S.flash * .4})`; cx.fillRect(0, 0, W, HW_Y); }
  const vg = cx.createRadialGradient(W / 2, H * .42, H * .3, W / 2, H * .42, H * .95);
  vg.addColorStop(0, 'rgba(60,35,10,0)'); vg.addColorStop(.7, 'rgba(60,35,10,.12)'); vg.addColorStop(1, 'rgba(40,20,6,.55)');
  cx.fillStyle = vg; cx.fillRect(0, 0, W, HW_Y);
  drawHighway(cx, t);
  drawParticles(cx, 'front');
  // paper grain over everything painted
  if (!paperPat) paperPat = cx.createPattern(PAPER, 'repeat');
  cx.save(); cx.globalCompositeOperation = 'multiply'; cx.globalAlpha = .6; cx.fillStyle = paperPat; cx.fillRect(0, 0, W, H); cx.restore();
  drawHUD(cx, t);
  drawCaption(cx, t);
  cx.restore();
}
