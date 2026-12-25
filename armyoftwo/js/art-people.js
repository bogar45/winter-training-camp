'use strict';
/* The Army of Two: figures: the Bates sisters, the phantom militia, portraits, story figures and props.
   Owner: W3 (figures). drawFigure, drawSister, drawCameo, drawGameSisters, drawMilitia, the props, Art.figH and
   peopleUpdate are contracts (aot/contracts.md B.4). The stubs draw today's figures; other types are placeholders. */
const MILITIA = [60, 128, 190, 440, 488, 540, 790, 838, 880, 1135, 1180, 1215, 1255, 240, 700, 1040];
function drawMilitiaman(c, x, y, a, i, t) {
  c.save(); c.globalAlpha = a * .8; c.translate(x, y);
  const s = .9 + hash(i + 33) * .2; c.scale(s, s);
  const halo = c.createRadialGradient(0, -30, 0, 0, -30, 40);
  halo.addColorStop(0, 'rgba(180,210,255,.35)'); halo.addColorStop(1, 'rgba(180,210,255,0)');
  c.fillStyle = halo; c.beginPath(); c.arc(0, -30, 40, 0, Math.PI * 2); c.fill();
  c.fillStyle = '#25385e'; c.beginPath(); c.moveTo(-9, 0); c.lineTo(-7, -34); c.lineTo(7, -34); c.lineTo(9, 0); c.fill();
  c.strokeStyle = 'rgba(255,255,255,.8)'; c.lineWidth = 1.5; c.beginPath(); c.moveTo(-7, -33); c.lineTo(7, -14); c.moveTo(7, -33); c.lineTo(-7, -14); c.stroke();
  c.fillStyle = '#e6c7a8'; c.beginPath(); c.arc(0, -40, 5.5, 0, Math.PI * 2); c.fill();
  const lift = S.huzzahT > 0 ? Math.min(1, S.huzzahT * 2) * 16 : 0;
  if (lift) { c.strokeStyle = '#25385e'; c.lineWidth = 3.5; c.beginPath(); c.moveTo(-5, -30); c.lineTo(lift * .4 - 3, -46 - lift); c.stroke(); }
  c.save(); c.translate(lift * .4, -lift); c.rotate(lift * .03);
  c.fillStyle = '#111'; c.beginPath(); c.moveTo(-10, -44); c.lineTo(0, -52); c.lineTo(10, -44); c.lineTo(0, -46); c.fill();
  c.restore();
  c.strokeStyle = '#2b1d12'; c.lineWidth = 2.2; c.beginPath(); c.moveTo(6, -6); c.lineTo(10, -62); c.stroke();
  c.strokeStyle = '#cfd6e0'; c.lineWidth = 1.2; c.beginPath(); c.moveTo(10, -62); c.lineTo(10.6, -72); c.stroke();
  if (i === 7 && S.meter > 75) { // colours
    c.strokeStyle = '#2b1d12'; c.lineWidth = 2; c.beginPath(); c.moveTo(-10, 0); c.lineTo(-10, -78); c.stroke();
    const w = Math.sin(t * 3) * 3; c.fillStyle = '#e8e2d0'; c.beginPath(); c.moveTo(-10, -78); c.quadraticCurveTo(-24, -76 + w, -38, -78); c.lineTo(-38, -60); c.quadraticCurveTo(-24, -58 + w, -10, -60); c.fill();
    c.fillStyle = '#2e6b3a'; c.beginPath(); c.moveTo(-24, -76); c.lineTo(-28, -64); c.lineTo(-20, -64); c.fill();
  }
  c.restore();
}

// A Bates sister. name 'rebecca' | 'abigail'; o = {x, y (feet), sc = 1.6 (the 62-unit figure's scale: 1.6 in play),
// pose, face, ph, lean, squash, after, hit, wrap} (art-spec 4.5; the stub reads x, y and sc).
function drawSister(c, P, t, name, o) {
  const x = o.x, y = o.y, sc = o.sc != null ? o.sc : 1.6, who = name === 'abigail' ? 1 : 0;
  P = P || S.P;
  c.save(); c.translate(x, y); c.scale(sc, sc);
  const run = S.running > 0 && S.mode === 'play' ? Math.abs(Math.sin(t * 18)) * 4 : 0;
  c.translate(0, -run - (sc > 1 ? beatPulse() * 2 : 0));
  const fife = who === 0, wind = Math.sin(t * 2.2 + who) * 2 + Math.sin(t * 5.3 + who) * .8;
  const dress = fife ? '#365888' : '#8a3a2c', dressD = fife ? '#1f3556' : '#561f17', bodice = fife ? '#2a466e' : '#6e2c22';
  const shawl = fife ? '#cdb489' : '#ddd3bb';
  c.rotate((fife ? -S.animF * 3 : 0) * .02);
  // skirt with folds, lit from the sun side
  const sg = c.createLinearGradient(-17, 0, 17, 0);
  sg.addColorStop(0, dressD); sg.addColorStop(.6, dress); sg.addColorStop(1, mix(dress, P.sunGlow, .2 + P.dusk * .2));
  c.fillStyle = sg; c.beginPath(); c.moveTo(-17 - wind * .6, 0); c.quadraticCurveTo(-14, -26, -9, -50); c.lineTo(9, -50);
  c.quadraticCurveTo(14, -26, 17 - wind * .3, 0); c.quadraticCurveTo(8, 3, 0, 1); c.quadraticCurveTo(-8, 3, -17 - wind * .6, 0); c.fill();
  c.strokeStyle = rgba(dressD, .8); c.lineWidth = .9; c.beginPath();
  for (const fx of [-8, -2, 5, 11]) { c.moveTo(fx * .5, -46); c.quadraticCurveTo(fx * .8 - wind * .2, -22, fx - wind * .3, 0); }
  c.stroke();
  // apron and its tie, blowing in the sea breeze
  c.fillStyle = 'rgba(250,246,232,.93)'; c.beginPath(); c.moveTo(-6, -46); c.lineTo(6, -46); c.lineTo(8 - wind * .2, -4); c.quadraticCurveTo(0, -2, -8 - wind * .3, -4); c.fill();
  c.strokeStyle = 'rgba(250,246,232,.9)'; c.lineWidth = 1.4; c.beginPath(); c.moveTo(-8, -46); c.quadraticCurveTo(-14 - wind, -42, -18 - wind * 1.6, -36 + wind * .5); c.stroke();
  // bodice
  c.fillStyle = bodice; c.beginPath(); c.moveTo(-9, -48); c.lineTo(-8, -64); c.lineTo(8, -64); c.lineTo(9, -48); c.fill();
  // shawl with a fringed end streaming out
  c.fillStyle = shawl; c.beginPath(); c.moveTo(-10, -64); c.quadraticCurveTo(0, -60, 10, -64); c.lineTo(4, -52); c.quadraticCurveTo(0, -50, -4, -52); c.closePath(); c.fill();
  c.beginPath(); c.moveTo(-9, -62); c.quadraticCurveTo(-15 - wind, -56, -20 - wind * 1.5, -50 + wind * .4); c.lineTo(-15 - wind, -50); c.quadraticCurveTo(-11, -54, -7, -58); c.fill();
  c.strokeStyle = shawl; c.lineWidth = .7; c.beginPath();
  for (let i = 0; i < 4; i++) { c.moveTo(-20 - wind * 1.5 + i * 1.6, -50 + wind * .4 + i * .3); c.lineTo(-21 - wind * 1.8 + i * 1.6, -46 + wind * .4); }
  c.stroke();
  // neck, face
  c.fillStyle = '#f1c9a5'; c.fillRect(-2, -68, 4, 5);
  c.beginPath(); c.arc(0, -74, 8, 0, Math.PI * 2); c.fill();
  const hair = fife ? '#5a3a20' : '#8a5a2a', side = fife ? -1 : 1;
  c.fillStyle = hair; c.beginPath(); c.arc(0, -76, 8.5, Math.PI * .95, Math.PI * 2.05); c.fill();
  c.beginPath(); c.arc(-side * 7, -71, 2.4, 0, Math.PI * 2); c.arc(-side * 7.5, -67.5 - wind * .15, 2, 0, Math.PI * 2); c.fill();
  c.fillStyle = 'rgba(225,110,100,.35)'; c.beginPath(); c.arc(side * 4, -71, 2, 0, Math.PI * 2); c.fill();
  c.fillStyle = '#2a1a10'; c.beginPath(); c.arc(side * 3, -74.5, 1.1, 0, Math.PI * 2); c.fill();
  // mob cap with ribbon
  c.fillStyle = '#fbf6ea'; c.beginPath(); c.ellipse(0, -81, 11.5, 6.5, 0, 0, Math.PI * 2); c.fill();
  c.strokeStyle = '#d9cfba'; c.lineWidth = 1; c.beginPath(); c.ellipse(0, -79, 11.5, 4, 0, 0, Math.PI); c.stroke();
  c.strokeStyle = fife ? '#9e2a2b' : '#2c4673'; c.lineWidth = 1.6;
  c.beginPath(); c.moveTo(-10, -79); c.lineTo(10, -79); c.moveTo(-10, -79); c.quadraticCurveTo(-15 - wind, -78, -19 - wind * 1.4, -74 + wind * .3); c.stroke();
  // warm rim light from the sun
  c.strokeStyle = rgba(P.sunGlow, .15 + P.dusk * .55); c.lineWidth = 1.3; c.beginPath();
  c.arc(0, -74, 8, -1.2, .9); c.moveTo(9.5, -48); c.quadraticCurveTo(14.5, -26, 17.5, 0); c.stroke();
  if (fife) {
    const up = S.animF * 2;
    c.strokeStyle = '#c8a268'; c.lineWidth = 3; c.lineCap = 'round'; c.beginPath(); c.moveTo(-4, -70 - up); c.lineTo(-30, -74 - up); c.stroke();
    c.fillStyle = '#3a2412'; for (let i = 0; i < 4; i++) { c.beginPath(); c.arc(-12 - i * 4.5, -71.6 - up - i * .62, .8, 0, Math.PI * 2); c.fill(); }
    c.strokeStyle = bodice; c.lineWidth = 4; c.beginPath(); c.moveTo(-6, -60); c.lineTo(-12, -71 - up); c.moveTo(6, -60); c.lineTo(-22, -72 - up); c.stroke();
    c.fillStyle = '#f1c9a5'; c.beginPath(); c.arc(-12, -71 - up, 1.8, 0, Math.PI * 2); c.arc(-22, -72 - up, 1.8, 0, Math.PI * 2); c.fill();
  } else {
    const dg = c.createLinearGradient(-14, 0, 14, 0); dg.addColorStop(0, '#7e1a1d'); dg.addColorStop(.6, '#b3282b'); dg.addColorStop(1, mix('#b3282b', P.sunGlow, .3));
    c.fillStyle = dg; c.fillRect(-14, -42, 28, 20);
    c.fillStyle = '#e8d5a8'; c.beginPath(); c.ellipse(0, -42, 14, 4, 0, 0, Math.PI * 2); c.fill();
    c.strokeStyle = '#f2e6c8'; c.lineWidth = 1; c.beginPath(); for (let i = 0; i < 5; i++) { c.moveTo(-14 + i * 7, -40); c.lineTo(-10.5 + i * 7, -23); c.lineTo(-7 + i * 7, -40); } c.stroke();
    c.fillStyle = '#5a3a20'; c.fillRect(-14, -42, 28, 2); c.fillRect(-14, -24, 28, 2);
    const hit = S.animD;
    c.strokeStyle = '#3a2412'; c.lineWidth = 2.5; c.lineCap = 'round';
    c.beginPath(); c.moveTo(-8, -52); c.lineTo(-2 - hit * 4, -44 + (1 - hit) * -14); c.moveTo(8, -52); c.lineTo(4, -58 + hit * 12); c.stroke();
    c.strokeStyle = bodice; c.lineWidth = 4; c.beginPath(); c.moveTo(-7, -60); c.lineTo(-9, -52); c.moveTo(7, -60); c.lineTo(9, -52); c.stroke();
    c.fillStyle = '#f1c9a5'; c.beginPath(); c.arc(-9, -52, 1.8, 0, Math.PI * 2); c.arc(9, -52, 1.8, 0, Math.PI * 2); c.fill();
  }
  c.restore();
}

// The HUD portrait (screen space): an oval of half-width r at (x, y). who: null = both sisters, or 'rebecca' |
// 'abigail' (the stub always draws both). t: the animation clock.
function drawCameo(c, x, y, r, P, who, t) {
  const ry = r * 12 / 13;
  c.save(); c.beginPath(); c.ellipse(x, y, r, ry, 0, 0, Math.PI * 2); c.clip();
  const g = c.createLinearGradient(0, y - ry, 0, y + ry); g.addColorStop(0, P.skyMid); g.addColorStop(1, P.dune);
  c.fillStyle = g; c.fillRect(x - 30, y - 30, 60, 60);
  drawSister(c, P, t, 'rebecca', {x: x - 10, y: y + 52, sc: .78}); drawSister(c, P, t + .3, 'abigail', {x: x + 11, y: y + 54, sc: .78});
  c.restore();
  c.strokeStyle = '#8a6418'; c.lineWidth = 2.5; c.beginPath(); c.ellipse(x, y, r, ry, 0, 0, Math.PI * 2); c.stroke();
}

// The phantom militia among the cedars: more appear as the meter fills (render layer 14m, hidden in scenes).
// With o = {xs: [world x, ...], alpha = 1}: a scene's own ghosts at those places on the back dune (militia.ghosts).
function drawMilitia(c, P, t, o) {
  if (o) {
    const a = o.alpha != null ? o.alpha : 1; if (a <= 0) return;
    (o.xs || []).forEach((mx, i) => drawMilitiaman(c, mx, backDuneY(mx) + 6 + Math.sin(t * 2 + i) * .8, a, i, t));
    return;
  }
  const count = S.huzzahT > 0 ? MILITIA.length : Math.round(S.meter / 100 * MILITIA.length);
  for (let i = 0; i < MILITIA.length; i++) {
    const tgt = i < count ? 1 : 0;
    S.militiaA[i] = lerp(S.militiaA[i], tgt, .08);
    const a = S.militiaA[i];
    if (a < .02) continue;
    const mx = MILITIA[i], my = backDuneY(mx) + 6 + Math.sin(t * 2 + i) * .8 - beatPulse() * (i % 2 ? 2.5 : 1.5);
    drawMilitiaman(c, mx, my, a, i, t);
  }
}

// Per-step hook, called from update() in every mode (after sceneUpdate). Stub: nothing to do (F1 moves the militia
// fade-in, S.militiaA, here from drawMilitia).
function peopleUpdate(dt) {}

// The two gameplay sisters at the dunes (render layer 16), drawn from S.sisX, S.sisters, S.lean, S.runPhase.
const GS_R = {x: 0, y: 616}, GS_A = {x: 0, y: 619};
function drawGameSisters(c, P, t) {
  const g = S.sisters; if (g.alpha <= 0) return;
  if (g.alpha < 1) { c.save(); c.globalAlpha *= g.alpha; }
  GS_R.x = S.sisX - 32; GS_A.x = S.sisX + 34;
  drawSister(c, P, t, 'rebecca', GS_R); drawSister(c, P, t + .3, 'abigail', GS_A);
  if (g.alpha < 1) c.restore();
}

// Standing heights in feet (art-spec 1.12). Art.figH(type, y): a figure's standing height in world px at ground line y.
const FIG_FT = {rebecca: 5.25, abigail: 5.05, mother: 5.1, seaman: 5.5, cox: 5.5, marine: 5.7, lieutenant: 5.7,
  midshipman: 4.9, militia: 5.6, militiaCap: 5.6, militiaOfficer: 5.6};
Art.figH = function (type, y) { return Art.ftAt(y) * (FIG_FT[type] || 5.5); };
// The figure API (art-spec 4.5): one small person, feet at (f.x, f.y) in the current transform. f = {type, x, y,
// h (standing height in the current transform's units, contracts.md B.4.1: required inside a ship or boat transform;
// null = Art.figH(type, y), right for world space only), face (1 faces screen right, -1 left), view ('front' |
// 'back' | 'side'), pose, ph (0..1 cycle phase), seed, alpha, ghost (0..1, the militia treatment), sepia (0..1, for
// figures on cards), hold, look (-1..1), wrap}. Types and poses: contracts.md B.4. Stub: the sisters and militia are
// today's drawings scaled to h; other types are placeholder pills; ghost and sepia are not shown yet.
const FIG_COAT = {mother: '#3a3a44', seaman: '#1f2a44', cox: '#1f2a44', marine: '#b3261e', lieutenant: '#19213a', midshipman: '#19213a'};
const FIG_SIS = {x: 0, y: 0, sc: 1};
function drawFigure(c, P, t, f) {
  const a = f.alpha != null ? f.alpha : 1; if (a <= 0) return;
  const x = f.x, y = f.y, h = f.h != null ? f.h : Art.figH(f.type, y);
  c.save();
  if (f.face === -1) { c.translate(x, 0); c.scale(-1, 1); c.translate(-x, 0); }
  if (f.type.startsWith('militia')) {
    const k = h / 46; c.translate(x, y); c.scale(k, k); c.translate(-x, -y);
    drawMilitiaman(c, x, y, a, f.seed || 0, t);
  } else if (f.type === 'rebecca' || f.type === 'abigail') {
    if (a < 1) c.globalAlpha *= a;
    FIG_SIS.x = x; FIG_SIS.y = y; FIG_SIS.sc = h / 62; drawSister(c, P, t, f.type, FIG_SIS);
  } else {
    if (a < 1) c.globalAlpha *= a;
    const w = h * .26;
    c.fillStyle = FIG_COAT[f.type] || '#3a3a3a'; rr(c, x - w / 2, y - h * .82, w, h * .82, w / 2); c.fill();
    c.fillStyle = '#e8c3a0'; c.beginPath(); c.arc(x, y - h * .9, h * .09, 0, Math.PI * 2); c.fill();
  }
  c.restore();
}

// The crew atlas (art-spec 5.3; contracts.md B.4.2): the small figures drawn many times a frame (boat crews, deck
// figures, militia) come from cached sprites. figureSprite(type, pose, frame, seed, view, hBucket) -> a handle
// {type, pose, frame, seed, view, hb, key, cv, ax, ay, h}: cv the canvas for the current light state (Art.cache
// family 'crew', integer keys), (ax, ay) the feet and h the standing height in canvas pixels; frame 0..7, seed 0..7,
// view 'front' | 'back' | 'side', hBucket 1 | 2.6 (B.7's zoom buckets). The handle is reused: never keep cv across
// frames. drawFigureSprite(c, spr, x, y, h, alpha = 1, face = 1): spr with its feet at (x, y), h tall, in the current
// transform. Stub: no canvas yet (cv null); drawFigureSprite draws the figure live with drawFigure.
const FIG_TYPES = ['rebecca', 'abigail', 'mother', 'seaman', 'cox', 'marine', 'lieutenant', 'midshipman', 'militia', 'militiaCap', 'militiaOfficer'];
const FIG_POSES = ['stand', 'walk', 'run', 'crouch', 'hide', 'play', 'carry', 'point', 'lower', 'raise', 'look', 'wave', 'row', 'climb',
  'aloft', 'haul', 'duck', 'cheer', 'sit', 'steer', 'present', 'spyglass', 'sword', 'march', 'aim'];
const FIG_SPR = new Map(), FIG_SPR_F = {type: 'seaman', x: 0, y: 0, h: 0, pose: 'stand', ph: 0, seed: 0, view: 'front', alpha: 1, face: 1};
function figureSprite(type, pose, frame, seed, view, hBucket) {
  const v = view === 'back' ? 1 : view === 'side' ? 2 : 0;
  const key = (((((FIG_TYPES.indexOf(type) + 1) * 32 + FIG_POSES.indexOf(pose) + 1) * 8 + (frame & 7)) * 8 + (seed & 7)) * 3 + v) * 2 + (hBucket > 1.5 ? 1 : 0);
  let s = FIG_SPR.get(key);
  if (!s) { s = {type, pose, frame: frame & 7, seed: seed & 7, view: view || 'front', hb: hBucket > 1.5 ? 2.6 : 1, key, cv: null, ax: 0, ay: 0, h: 0}; FIG_SPR.set(key, s); }
  return s;
}
function drawFigureSprite(c, spr, x, y, h, alpha = 1, face = 1) {
  if (!spr || alpha <= 0) return;
  const f = FIG_SPR_F;
  f.type = spr.type; f.pose = spr.pose; f.ph = spr.frame / 8; f.seed = spr.seed; f.view = spr.view;
  f.x = x; f.y = y; f.h = h; f.alpha = alpha; f.face = face;
  drawFigure(c, S.P, S.clock, f);
}

// Props (art-spec 4.6; narrative N6), world space. Fife and spyglass: (x, y) is the centre, len the length, ang the
// angle (0 = level), ext 0..1 the spyglass draw tube. Drum: (x, y) the bottom centre, d the diameter, tilt (radians),
// beat 0..1 bounces the sticks. Bench: (x, y) the ground under the seat's centre, len its length. Stubs: plain shapes.
function drawFife(c, P, x, y, len = 4.2, ang = 0) {
  c.save(); c.translate(x, y); c.rotate(ang);
  c.fillStyle = '#d8b878'; c.fillRect(-len / 2, -len * .06, len, len * .12);
  c.fillStyle = '#b8913a'; c.fillRect(-len / 2, -len * .06, len * .1, len * .12); c.fillRect(len * .4, -len * .06, len * .1, len * .12);
  c.restore();
}
function drawDrum(c, P, x, y, d = 4, tilt = 0, beat = 0) {
  c.save(); c.translate(x, y); c.rotate(tilt);
  c.fillStyle = '#2f5a55'; c.fillRect(-d / 2, -d, d, d);
  c.fillStyle = '#8e2a22'; c.fillRect(-d / 2, -d, d, d * .14); c.fillRect(-d / 2, -d * .14, d, d * .14);
  c.fillStyle = '#e9dfc8'; c.beginPath(); c.ellipse(0, -d, d / 2, d * .15, 0, 0, Math.PI * 2); c.fill();
  c.restore();
}
function drawSpyglass(c, P, x, y, len = 6, ang = 0, ext = 1) {
  c.save(); c.translate(x, y); c.rotate(ang);
  const l1 = len * (.55 + .45 * ext);
  c.fillStyle = '#2a2420'; c.fillRect(-len / 2, -len * .07, len * .55, len * .14);
  c.fillStyle = '#b8913a'; c.fillRect(-len / 2 + len * .55, -len * .05, l1 - len * .55, len * .1);
  c.restore();
}
function drawBench(c, P, x, y, len = 11) {
  c.fillStyle = '#7a6a55'; c.fillRect(x - len / 2, y - len * .14, len, len * .14);
  c.fillRect(x - len * .42, y - len * .1, len * .08, len * .1); c.fillRect(x + len * .34, y - len * .1, len * .08, len * .1);
}
