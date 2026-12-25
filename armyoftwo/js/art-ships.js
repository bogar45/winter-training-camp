'use strict';
/* The Army of Two: ships and boats: the British warship, her boats and crews, the harbor vessels, reflections.
   Owner: W1 (ships). Every function here is a contract (aot/contracts.md B.2); all draw in world space.
   The stubs draw today's pictures; the fields they do not show yet are listed in the contract. */
// Named points on the warship in ship units (origin at the waterline amidships, +x to the stern, which is screen
// right; +y down), art-spec 4.3. A world point is shipToWorld(S.warship, u.x, u.y, out). This is the one load-time
// write into another file's object that the contract allows (contracts.md A.3): GEO stays a plain, unfrozen object.
GEO.SHIP_PTS = {GUN: {x: -40, y: -21}, OFFICER: {x: 137, y: -30}, BOOMS: {x: -20, y: -40}, MAIN_YARDARM: {x: 45, y: -120},
  FORE_YARDARM: {x: -79, y: -110}, DAVIT: {x: 118, y: -36}, HAWSE: {x: -140, y: -14}, STERN_STAFF: {x: 142, y: -80},
  MAIN_TRUCK: {x: 8, y: -258}};
// Ship units to world units for warship state W, written into out ({x, y}; no allocation). Returns out.
function shipToWorld(W, ux, uy, out) { out.x = W.x + ux * W.scale; out.y = W.y + uy * W.scale; return out; }
const reflCv = document.createElement('canvas'); reflCv.width = W; reflCv.height = 300;
const reflCx = reflCv.getContext('2d');
// Per-step hook, called from update() in every mode (after sceneUpdate). Advances the recall gun's clock.
function shipsUpdate(dt) { const g = S.warship.gun; if (g.t >= 0) g.t += dt; }
// The British warship (a 74), drawn from w = S.warship (narrative N3, N4, N7, N10, N11).
function drawWarship(c, P, t, w = S.warship) {
  if (!w.visible || w.alpha <= 0) return;
  const bob = Math.sin(t * .9) * 1.2, rot = Math.sin(t * .7) * .012;
  c.save(); if (w.alpha < 1) c.globalAlpha *= w.alpha;
  c.translate(w.x, w.y + bob); c.rotate(rot); c.scale(w.scale, w.scale);
  const dark = mix('#1b1712', P.skyTop, .25), sail = mix('#efe6d2', P.cloudShade, .35);
  const sailG = c.createLinearGradient(-200, 0, 200, 0);
  sailG.addColorStop(0, mix(sail, '#3a3048', .3)); sailG.addColorStop(.55, sail); sailG.addColorStop(1, mix(sail, P.sunGlow, .5));
  // masts & rigging
  c.strokeStyle = dark; c.lineWidth = 3;
  const masts = [[-70, 175], [10, 200], [80, 160]];
  for (const [mx, mh] of masts) { c.beginPath(); c.moveTo(mx, -10); c.lineTo(mx, -mh); c.stroke(); }
  c.lineWidth = 1; c.strokeStyle = rgba(dark, .7);
  c.beginPath(); c.moveTo(-150, -22); c.lineTo(-70, -175); c.lineTo(10, -200); c.lineTo(80, -160); c.lineTo(140, -30); c.stroke();
  c.beginPath(); c.moveTo(-160, -30); c.lineTo(-250, -20); c.stroke(); // bowsprit
  c.lineWidth = 3; c.strokeStyle = dark; c.beginPath(); c.moveTo(-140, -24); c.lineTo(-215, -40); c.stroke();
  // sails
  for (const [mx, mh] of masts) {
    const tiers = 3, sw0 = mh * .5;
    for (let k = 0; k < tiers; k++) {
      const top = -mh + 12 + k * (mh - 30) / tiers, bot = top + (mh - 40) / tiers - 4, w = sw0 * (.55 + k * .22);
      const billow = 5 + Math.sin(t * 1.3 + k + mx) * 1.5;
      c.fillStyle = sailG;
      c.beginPath(); c.moveTo(mx - w / 2, top); c.lineTo(mx + w / 2, top);
      c.quadraticCurveTo(mx + w / 2 + billow, (top + bot) / 2, mx + w / 2 + 3, bot);
      c.lineTo(mx - w / 2 - 3, bot); c.quadraticCurveTo(mx - w / 2 - billow * .4, (top + bot) / 2, mx - w / 2, top); c.fill();
      c.fillStyle = 'rgba(0,0,0,.08)'; c.fillRect(mx - w / 2, bot - 4, w, 4);
      c.strokeStyle = dark; c.lineWidth = 2.5; c.beginPath(); c.moveTo(mx - w / 2 - 5, top); c.lineTo(mx + w / 2 + 5, top); c.stroke();
    }
  }
  // jib
  c.fillStyle = sailG; c.beginPath(); c.moveTo(-75, -160); c.lineTo(-205, -38); c.lineTo(-140, -32); c.closePath(); c.fill();
  // ensign + pennant
  const wave = Math.sin(t * 4) * 3;
  c.fillStyle = '#1f3a7a'; c.beginPath(); c.moveTo(150, -66); c.lineTo(184, -64 + wave); c.lineTo(184, -42 + wave); c.lineTo(150, -44); c.fill();
  c.strokeStyle = '#fff'; c.lineWidth = 3; c.beginPath(); c.moveTo(150, -66); c.lineTo(184, -42 + wave); c.moveTo(184, -64 + wave); c.lineTo(150, -44); c.stroke();
  c.strokeStyle = '#c8242a'; c.lineWidth = 1.6; c.beginPath(); c.moveTo(150, -66); c.lineTo(184, -42 + wave); c.moveTo(184, -64 + wave); c.lineTo(150, -44); c.stroke();
  c.strokeStyle = '#fff'; c.lineWidth = 5; c.beginPath(); c.moveTo(167, -66); c.lineTo(167, -43 + wave); c.moveTo(150, -55); c.lineTo(184, -53 + wave); c.stroke();
  c.strokeStyle = '#c8242a'; c.lineWidth = 2.6; c.beginPath(); c.moveTo(167, -66); c.lineTo(167, -43 + wave); c.moveTo(150, -55); c.lineTo(184, -53 + wave); c.stroke();
  c.strokeStyle = dark; c.lineWidth = 2; c.beginPath(); c.moveTo(150, -18); c.lineTo(150, -70); c.stroke();
  c.strokeStyle = '#c8242a'; c.lineWidth = 2; c.beginPath(); c.moveTo(10, -200); c.quadraticCurveTo(30, -198 + wave, 52, -202 + wave * 1.5); c.stroke();
  // hull
  c.fillStyle = '#16120e';
  c.beginPath(); c.moveTo(-170, -34); c.quadraticCurveTo(-150, -8, -130, 10); c.lineTo(130, 10); c.quadraticCurveTo(155, -8, 160, -44); c.lineTo(140, -40); c.lineTo(-160, -30); c.closePath(); c.fill();
  c.strokeStyle = rgba(P.sunGlow, .55); c.lineWidth = 2.5; c.beginPath(); c.moveTo(-168, -33); c.lineTo(158, -43); c.stroke();
  c.fillStyle = '#d9ad4a'; c.fillRect(-150, -24, 290, 6); c.fillRect(-140, -10, 275, 5);
  c.fillStyle = '#16120e';
  for (let i = 0; i < 14; i++) { c.fillRect(-132 + i * 19.5, -23, 9, 5); c.fillRect(-124 + i * 19, -9.5, 8, 4.5); }
  // stub placeholders (nothing in today's game sets these): boats being hoisted out, the recall gun's flash and smoke
  for (const h of w.hoist) { const k = clamp(h.ph, 0, 1); c.fillStyle = '#5a3a22'; c.fillRect(-40, -40 + k * 50, 40, 8); }
  if (w.gun.t >= 0) {
    const g = w.gun.t, gp = GEO.SHIP_PTS.GUN;
    if (g >= 0 && g < .08) { c.fillStyle = '#fff6c0'; c.beginPath(); c.arc(gp.x, gp.y, 10, 0, Math.PI * 2); c.fill(); }
    if (g >= 0 && g < 4) { c.fillStyle = `rgba(240,240,235,${.9 * (1 - g / 4)})`; for (let i = 0; i < 5; i++) { c.beginPath(); c.arc(gp.x - g * 10 - i * 6, gp.y - g * 3, 5 + g * 5, 0, Math.PI * 2); c.fill(); } }
  }
  c.restore();
}

// The warship's reflection: the ship redrawn into reflCv, copied below her waterline in wobbling strips.
function drawWarshipReflection(c, P, t, w = S.warship) {
  if (!w.visible || w.alpha <= 0) return;
  const k = w.scale / .62;
  reflCx.setTransform(1, 0, 0, 1, 0, 0); reflCx.clearRect(0, 0, W, 300);
  drawWarship(reflCx, P, t, w);
  const axis = w.y + 7, span = 130 * k, x0 = w.x - 280 * k, ww = 560 * k;
  c.save();
  for (let d = 0; d < span; d += 3) {
    const sy = axis - d - 3; if (sy < 0) break;
    c.globalAlpha = .3 * (1 - d / span);
    const dx = Math.sin(d * .22 + t * 2.4) * (1 + d * .035);
    c.drawImage(reflCv, x0, sy, ww, 3, x0 + dx, axis + d * .9, ww, 3);
  }
  c.restore();
}
// One harbor vessel: the gameplay three (S.schooners, layer 8) and the June harbor of N17. v = {x, y (waterline centre),
// kind: 'sloop' | 'schooner' | 'chebacco', scale = 1, face = 1 (-1 mirrors), burn = 0 (0..1 fire intensity), burnt,
// flames (true: W1 draws the flames on the hull; only vessels with no fire particles, i.e. the June harbor. The
// gameplay three burn with W4's particles), towed, furled = true, bob = 0 (phase)}. Stub: every kind is drawn as
// today's schooner; burn, flames and towed are not shown yet.
function drawHarborVessel(c, P, t, v) {
  const vb = v.bob || 0, vs = v.scale || 1, vf = v.face || 1;
  const bob = Math.sin(t * 1.3 + vb) * 1.5, burnt = v.burnt;
  c.save(); c.translate(v.x, v.y + bob); c.rotate(Math.sin(t + vb) * .02); if (vs !== 1 || vf !== 1) c.scale(vs * vf, vs);
  const hull = burnt ? '#1a1412' : mix('#2d4a3e', P.duneDark, .25), mast = burnt ? '#120e0c' : '#4a3626';
  // masts
  c.strokeStyle = mast; c.lineWidth = 3;
  if (burnt) { c.beginPath(); c.moveTo(-14, -10); c.lineTo(-18, -44); c.moveTo(18, -10); c.lineTo(28, -30); c.stroke(); }
  else {
    c.beginPath(); c.moveTo(-14, -10); c.lineTo(-14, -82); c.moveTo(20, -10); c.lineTo(20, -76); c.stroke();
    const ssg = c.createLinearGradient(-50, 0, 50, 0); ssg.addColorStop(0, mix('#e9dfc8', P.cloudShade, .55)); ssg.addColorStop(1, mix('#f4ead2', P.sunGlow, .35));
    c.fillStyle = ssg;
    c.beginPath(); c.moveTo(-12, -78); c.lineTo(-12, -16); c.lineTo(16, -18); c.quadraticCurveTo(6, -50, -12, -78); c.fill();
    c.beginPath(); c.moveTo(22, -72); c.lineTo(22, -16); c.lineTo(50, -18); c.quadraticCurveTo(40, -46, 22, -72); c.fill();
    c.beginPath(); c.moveTo(-16, -78); c.lineTo(-52, -18); c.lineTo(-20, -18); c.fill();
    // flag: 15 stripes, 15 stars
    const w = Math.sin(t * 4 + vb) * 2;
    c.fillStyle = '#b22234'; c.fillRect(20, -88 + w * .3, 18, 11);
    c.fillStyle = '#fff'; for (let i = 0; i < 3; i++) c.fillRect(20, -86 + i * 3.6 + w * .3, 18, 1.4);
    c.fillStyle = '#2b3a78'; c.fillRect(20, -88 + w * .3, 8, 6);
  }
  c.fillStyle = hull;
  c.beginPath(); c.moveTo(-58, -14); c.quadraticCurveTo(-48, 6, -36, 8); c.lineTo(44, 8); c.quadraticCurveTo(56, 0, 60, -16); c.closePath(); c.fill();
  if (!burnt) { c.fillStyle = '#e0c27a'; c.fillRect(-52, -12, 108, 3); }
  else { c.fillStyle = `rgba(255,120,40,${.4 + Math.sin(t * 7) * .2})`; for (let i = 0; i < 5; i++) c.fillRect(-40 + i * 20, -6, 6, 3); }
  c.restore();
  // reflection
  c.fillStyle = 'rgba(0,0,0,.12)'; c.beginPath(); c.ellipse(v.x, v.y + 12, 60 * vs, 5 * vs, 0, 0, Math.PI * 2); c.fill();
}

// One boat (an S.boats entry, gameplay or story): position from boatXY(b), size from boatScale(b); a story boat posed
// with explicit wx, wy (and ws, yaw) is drawn there. b.tow = {x, y}: draw a tow line to that point (not in the stub).
// Missing fields take newBoat()'s defaults: no kind = a barge (the title's two demo boats are plain literals).
function drawBoat(c, P, t, b) {
  const {x, y} = boatXY(b), s = boatScale(b);
  const dir = b.st === 'flee' ? -1 : 1;
  const facing = b.wx != null ? (b.yaw < 0 ? -1 : 1) : (LANES[b.lane] - SHIP.x) >= 0 ? 1 : -1;
  drawBoatAt(c, P, b, x, y, s, b.wx != null ? facing : facing * dir, t);
}
// Hull length L in world px at the boat's current scale (art-spec 1.9: barge 130 at boatScale 1, launch x1.35, cutter 100).
function boatLen(b) { return boatScale(b) * (b.kind === 'launch' || b.boss ? 175.5 : b.kind === 'cutter' ? 100 : 130); }
// The boat's yaw in degrees from its motion and state (0 = bow toward the viewer, +90 = bow to screen right, 180 =
// stern toward the viewer); pure, used by update() (W4) and the director. Stub: 45 toward its lane while rowing in,
// 140 when fleeing; a posed story boat keeps its own yaw.
function boatYaw(b) {
  if (b.wx != null && b.yaw != null) return b.yaw;
  const side = (LANES[b.lane] - SHIP.x) >= 0 ? 1 : -1;
  return side * (b.st === 'flee' ? 140 : 45);
}
// W1-internal (not a contract): the boat picture at (x, y), scale s, face 1 | -1 (bow right | left).
function drawBoatAt(c, P, b, x, y, s, face, t) {
  const shiver = b.shiver > 0 || b.fear > .6 ? Math.sin(t * 50) * 1.2 : 0;
  const big = b.boss || b.kind === 'launch';
  c.save(); c.globalAlpha = b.alpha;
  c.translate(x + shiver * s, y); const bs = big ? 1.2 : 1; c.scale(s * face * bs, s * bs);
  // wake
  if (b.st !== 'landed') {
    c.strokeStyle = 'rgba(255,255,255,.55)'; c.lineWidth = 3;
    for (let i = 0; i < 3; i++) { const k = (t * 1.2 + i / 3) % 1; c.globalAlpha = b.alpha * (1 - k) * .7; c.beginPath(); c.moveTo(-60 - k * 60, 10 + k * 4); c.lineTo(-30 - k * 40, 10); c.stroke(); }
    c.globalAlpha = b.alpha;
  }
  // oars (far side)
  const rate = b.st === 'flee' ? 9 : 4.5 + b.fear * 2 + (S.meter < 15 ? 2.5 : 0);
  const rowers = 5;
  c.strokeStyle = '#6b4a2e'; c.lineWidth = 3; c.lineCap = 'round';
  for (let i = 0; i < rowers; i++) {
    const rx = -36 + i * 17, a = Math.sin(t * rate + b.ph) * .6;
    if (b.st === 'landed') continue;
    c.beginPath(); c.moveTo(rx + 4, -10); c.lineTo(rx + 4 + Math.sin(a) * 30, 16 + Math.cos(a) * 3); c.stroke();
  }
  // rowers
  for (let i = 0; i < rowers; i++) {
    const rx = -36 + i * 17, lean = b.st === 'landed' ? 0 : Math.sin(t * rate + b.ph) * 3;
    c.save(); c.translate(rx, -6); c.rotate(lean * .05);
    c.fillStyle = '#c0282d'; c.fillRect(-5, -18, 10, 16);
    c.strokeStyle = '#fff'; c.lineWidth = 1.6; c.beginPath(); c.moveTo(-5, -18); c.lineTo(5, -4); c.moveTo(5, -18); c.lineTo(-5, -4); c.stroke();
    c.fillStyle = '#f0c8a0'; c.beginPath(); c.arc(0, -23, 4.5, 0, Math.PI * 2); c.fill();
    if (s > .6) { c.fillStyle = '#2a1a10'; c.fillRect(2, -24.5, 1.3, 1.3); c.fillStyle = 'rgba(200,80,70,.5)'; c.fillRect(1.5, -21.5, 2, 1); }
    c.fillStyle = '#151515'; c.fillRect(-4.5, -33, 9, 8); c.fillRect(-6, -26, 12, 2);
    c.fillStyle = '#fff'; c.fillRect(-1, -36, 2, 4);
    c.restore();
  }
  if (s > .5) { c.lineCap = 'round'; for (let i = 0; i < 3; i++) { const mx = 50 + i * 4; c.strokeStyle = '#3a2614'; c.lineWidth = 2; c.beginPath(); c.moveTo(mx, -4); c.lineTo(mx + 6 + i, -40); c.stroke(); c.strokeStyle = '#d8dde4'; c.lineWidth = 1; c.beginPath(); c.moveTo(mx + 6 + i, -40); c.lineTo(mx + 7.5 + i, -50); c.stroke(); } }
  // officer at stern
  c.save(); c.translate(-54, -8);
  c.fillStyle = '#a3171c'; c.fillRect(-6, -24, 12, 22);
  c.fillStyle = '#e8c050'; c.fillRect(-8, -24, 4, 3); c.fillRect(4, -24, 4, 3);
  c.fillStyle = '#f0c8a0'; c.beginPath(); c.arc(0, -29, 5, 0, Math.PI * 2); c.fill();
  c.fillStyle = '#111'; c.beginPath(); c.ellipse(0, -34, 10, 3.5, 0, Math.PI, Math.PI * 2); c.fill();
  c.strokeStyle = '#ddd'; c.lineWidth = 2; c.beginPath(); c.moveTo(6, -18); c.lineTo(b.st === 'flee' ? -20 : 22, b.st === 'flee' ? -30 : -40); c.stroke();
  c.restore();
  // union flag on staff
  c.strokeStyle = '#3a2a1a'; c.lineWidth = 2; c.beginPath(); c.moveTo(-64, -8); c.lineTo(-64, -48); c.stroke();
  const fw = Math.sin(t * 5 + b.ph) * 2;
  c.fillStyle = '#1f3a7a'; c.fillRect(-88, -48 + fw * .2, 24, 15);
  c.strokeStyle = '#fff'; c.lineWidth = 3; c.beginPath(); c.moveTo(-76, -48); c.lineTo(-76, -33); c.moveTo(-88, -40.5); c.lineTo(-64, -40.5); c.stroke();
  c.strokeStyle = '#c8242a'; c.lineWidth = 1.6; c.beginPath(); c.moveTo(-76, -48); c.lineTo(-76, -33); c.moveTo(-88, -40.5); c.lineTo(-64, -40.5); c.stroke();
  // hull
  c.fillStyle = '#5a3a22';
  c.beginPath(); c.moveTo(-66, -8); c.quadraticCurveTo(-60, 12, -40, 14); c.lineTo(46, 14); c.quadraticCurveTo(62, 6, 68, -12); c.closePath(); c.fill();
  c.fillStyle = '#7d5634'; c.fillRect(-64, -9, 130, 4);
  c.fillStyle = rgba(S.P.sunGlow, .35 + S.P.dusk * .25); c.fillRect(-64, -9, 130, 1.5);
  if (big) { c.fillStyle = '#e8c050'; c.fillRect(-64, -4, 130, 3); c.fillRect(-40, 4, 90, 2); c.fillStyle = '#7a1418'; c.fillRect(-30, -44, 60, 4); c.fillStyle = '#e8c050'; c.fillRect(-30, -45, 60, 1.5); }
  c.fillStyle = 'rgba(0,0,0,.25)'; c.fillRect(-56, 6, 104, 4);
  c.restore();
  // fear meter
  if (b.st === 'row' && b.fear > .02) {
    const bw = 70 * Math.max(.6, s), bx = x - bw / 2, by = y - 95 * s - 10;
    c.fillStyle = 'rgba(20,16,12,.55)'; rr(c, bx - 2, by - 2, bw + 4, 9, 4); c.fill();
    c.fillStyle = big ? '#e8c050' : b.fear > .7 ? '#ffe07a' : '#f4e7c6'; rr(c, bx, by, bw * b.fear, 5, 2.5); c.fill();
    if (b.fear > .7) { c.fillStyle = '#ffe07a'; c.font = `${Math.round(22 * Math.max(.7, s))}px "IM Fell English SC", Georgia`; c.textAlign = 'center'; c.fillText('!', x, by - 6 + Math.sin(t * 10) * 2); }
  }
}
