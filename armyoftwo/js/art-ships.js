'use strict';
/* The Army of Two: ships and boats: the British warship, her boats and crews, the harbor vessels, reflections.
   Owner: W1 (ships). Contract names (aot/contracts.md B.2): GEO.SHIP_PTS, shipToWorld, shipsUpdate, drawWarship,
   drawWarshipReflection, drawHarborVessel, drawBoat, boatLen, boatYaw. Every other name here is W1-internal.
   Everything draws in world space and never changes game state. Light follows art-spec 2.4: each material is toned
   per integer light state and the states are crossfaded; the static parts are cached sprites in Art.cache (art-spec
   5.3), keyed by the integer light state, in the zoom buckets 1 and 2.6, and drawn live above zoom 2.7. */

// Named points on the warship in ship units (origin at the waterline amidships, +x to the stern, which is screen
// right; +y down), art-spec 4.3. A world point is shipToWorld(S.warship, u.x, u.y, out). This is the one load-time
// write into another file's object that the contract allows (contracts.md A.3): GEO stays a plain, unfrozen object.
// OFFICER is where the officer's feet are: on a carronade slide at the quarterdeck rail, forward of the quarter windows,
// so that he shows from the knees up above the hammock nettings (world about (707, 229) at anchor; narrative Z03).
GEO.SHIP_PTS = {GUN: {x: -40, y: -21}, OFFICER: {x: 108, y: -42.5}, BOOMS: {x: -20, y: -40}, MAIN_YARDARM: {x: 45, y: -120},
  FORE_YARDARM: {x: -79, y: -110}, DAVIT: {x: 118, y: -36}, HAWSE: {x: -140, y: -14}, STERN_STAFF: {x: 142, y: -80},
  MAIN_TRUCK: {x: 8, y: -258}};
// Ship units to world units for warship state W, written into out ({x, y}; no allocation). Returns out. The heel
// (degrees, + = mast tops to the right) turns about the waterline amidships, as drawWarship draws it.
function shipToWorld(W, ux, uy, out) {
  const h = W.heel || 0;
  if (h) { const a = h * Math.PI / 180, ca = Math.cos(a), sa = Math.sin(a), x = ux * ca - uy * sa; uy = ux * sa + uy * ca; ux = x; }
  out.x = W.x + ux * W.scale; out.y = W.y + uy * W.scale; return out;
}

// ------------------------------------------------------------------------------------------------- light and tones
// out(n) = E · base ⊙ (norm(fill) · shadeK · (1 − n) + norm(key) · n), in linear light, for an integer light state
// (art-spec 2.4); n is the lighting term (0 in shade .. 1 in full key). A material keeps a ramp of 97 colours (mix
// quantized to 1/32) built on first use, so nothing is computed per frame. shipQ is the ramp index in use: the integer
// state while a sprite is built, the current mix while drawing live.
const SHIP_LIN = new Float32Array(256);
for (let i = 0; i < 256; i++) { const v = i / 255; SHIP_LIN[i] = v <= .04045 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }
function shipEnc(v) { v = v <= 0 ? 0 : v >= 1 ? 1 : v <= .0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - .055; return Math.round(v * 255); }
function shipHex(r, g, b) { return '#' + (16777216 + (shipEnc(r) << 16) + (shipEnc(g) << 8) + shipEnc(b)).toString(16).slice(1); }
function shipTone(hex, n, st, hz) {
  const L = LIGHT[st], b = hexToRgb(hex), f = hexToRgb(L.fill), k = hexToRgb(L.key);
  const f0 = SHIP_LIN[f[0]], f1 = SHIP_LIN[f[1]], f2 = SHIP_LIN[f[2]], fm = Math.max(f0, f1, f2) || 1;
  const k0 = SHIP_LIN[k[0]], k1 = SHIP_LIN[k[1]], k2 = SHIP_LIN[k[2]], km = Math.max(k0, k1, k2) || 1;
  const s = L.shadeK * (1 - n);
  let r = L.E * SHIP_LIN[b[0]] * (f0 / fm * s + k0 / km * n), g = L.E * SHIP_LIN[b[1]] * (f1 / fm * s + k1 / km * n),
    bl = L.E * SHIP_LIN[b[2]] * (f2 / fm * s + k2 / km * n);
  if (hz) { const h = hexToRgb(L.haze), a = hz * L.hazeK; r = lerp(r, SHIP_LIN[h[0]], a); g = lerp(g, SHIP_LIN[h[1]], a); bl = lerp(bl, SHIP_LIN[h[2]], a); }
  return shipHex(r, g, bl);
}
// Facet lighting terms per state (art-spec 2.4): the ship's side is a front face.
const SHIP_N_SIDE = [.63, .93, .60, .10], SHIP_N_RIGHT = [.78, .82, .45, .10], SHIP_N_LEFT = [.11, .49, .35, .10], SHIP_N_ROOF = [.85, .90, .55, .10];
const SHIP_MATS = [];
let shipQ = 0;
// A material: base colour, lighting term (a number or one per state) and haze (0..1 of the state's haze). fixed: four
// colours given per state instead (lit windows, glows).
function shipMat(base, n, hz, fixed) { SHIP_MATS.push({base, n: typeof n === 'number' ? [n, n, n, n] : n, hz: hz || 0, fixed: fixed || null, ramp: new Array(97)}); return SHIP_MATS.length - 1; }
function shipStateColor(m, st) { return m.fixed ? m.fixed[st] : shipTone(m.base, m.n[st], st, m.hz); }
function shipTn(id) { const s = SHIP_MATS[id].ramp[shipQ]; return s !== undefined ? s : shipTnFill(id); }   // small, so it inlines
function shipTnFill(id) {
  const m = SHIP_MATS[id], a = shipQ >= 96 ? 2 : shipQ >> 5, f = shipQ / 32 - a, A = shipStateColor(m, a);
  return (m.ramp[shipQ] = f <= 0 ? A : mix(A, shipStateColor(m, a + 1), f));
}
function shipSetMix(mx) { shipQ = mx <= 0 ? 0 : mx >= 3 ? 96 : Math.round(mx * 32); }
const shipSmooth01 = v => v <= 0 ? 0 : v >= 1 ? 1 : v * v * (3 - 2 * v);
function shipWrap180(a) { a %= 360; return a > 180 ? a - 360 : a <= -180 ? a + 360 : a; }

// Warship materials (art-spec 1.8); she is about a mile out, so a little haze.
const WSM_HULL = shipMat('#313030', SHIP_N_SIDE, .12), WSM_HULL_D = shipMat('#2c2c2c', .05, .12), WSM_HULL_SKY = shipMat('#4a515c', [.3, .35, .35, .15], .12),
  WSM_HULL_R = shipMat('#3a3836', SHIP_N_RIGHT, .12), WSM_SEAM = shipMat('#1c1c1c', .2, .12),
  WSM_OCH = shipMat('#c9a23a', SHIP_N_SIDE, .12), WSM_OCH_L = shipMat('#dcb850', SHIP_N_ROOF, .12), WSM_OCH_D = shipMat('#a8862e', .15, .12),
  WSM_COP = shipMat('#a8643a', SHIP_N_SIDE, .12), WSM_VERD = shipMat('#5f8a78', SHIP_N_SIDE, .12),
  WSM_NET = shipMat('#d8d2c2', SHIP_N_ROOF, .12), WSM_NET_D = shipMat('#c4bdab', .3, .12),
  WSM_GLASS = shipMat('#2a2f35', SHIP_N_SIDE, .12, ['#3a4552', '#4a4f5c', '#e0a85a', '#ffc861']),
  WSM_GLASS_HI = shipMat('#6f7f90', SHIP_N_SIDE, .12, ['#7d8fa3', '#8f97a6', '#ffd889', '#ffe7a8']),
  WSM_MAST = shipMat('#b59a68', SHIP_N_RIGHT, .12), WSM_MAST_D = shipMat('#8c7650', SHIP_N_LEFT, .12), WSM_BLACK = shipMat('#262626', SHIP_N_SIDE, .12),
  WSM_BLACK_L = shipMat('#4a4a4a', SHIP_N_ROOF, .12), WSM_RIG = shipMat('#2a2622', SHIP_N_SIDE, .12),
  WSM_CAN = shipMat('#e3d9c0', SHIP_N_ROOF, .12), WSM_CAN_M = shipMat('#d8ceb4', SHIP_N_SIDE, .12), WSM_CAN_D = shipMat('#cfc2a3', .18, .12),
  WSM_CAN_F = shipMat('#c9bc9c', .35, .12), WSM_GASK = shipMat('#5a5040', SHIP_N_SIDE, .12),
  WSM_RED = shipMat('#b3261e', SHIP_N_SIDE, .08), WSM_RED_D = shipMat('#b3261e', .25, .08), WSM_WHITE = shipMat('#f2eee4', SHIP_N_SIDE, .08),
  WSM_WHITE_D = shipMat('#f2eee4', .3, .08), WSM_BLUE = shipMat('#1d2a5a', SHIP_N_SIDE, .08), WSM_GEORGE = shipMat('#b8282e', SHIP_N_SIDE, .08),
  WSM_GILT = shipMat('#e0b44a', SHIP_N_RIGHT, .12), WSM_PORT_RED = shipMat('#8e2a22', SHIP_N_SIDE, .12), WSM_FOAM = shipMat('#f7f5ec', SHIP_N_ROOF, .12),
  WSM_WOOD = shipMat('#8a6a48', SHIP_N_SIDE, .12), WSM_WOOD_L = shipMat('#a8916a', SHIP_N_ROOF, .12);
// A tone plus k of the state's rim light (the bright sky, or the moon at night, caught on a top edge).
function shipRim(hex, n, st, k) {
  const a = hexToRgb(shipTone(hex, n, st, 0)), r = hexToRgb(LIGHT[st].rim);
  return shipHex(SHIP_LIN[a[0]] + k * SHIP_LIN[r[0]], SHIP_LIN[a[1]] + k * SHIP_LIN[r[1]], SHIP_LIN[a[2]] + k * SHIP_LIN[r[2]]);
}
const SHIP_RIMK = [0, .08, .3, .4];
// Boat materials (art-spec 1.9). Topsides dark, a pale sheer strake that catches the sky and the moon (it carries
// Q5's 3:1 contrast against the sea at dusk and night), ash oars.
const BTM_SLOPS = shipMat('#1f2a44', SHIP_N_SIDE), BTM_TOP = shipMat('#2b2622', SHIP_N_SIDE), BTM_TOP_D = shipMat('#231f1c', .12), BTM_STRAKE = shipMat('#d8d2c2', SHIP_N_SIDE, 0, SHIP_RIMK.map((k, st) => shipRim('#d8d2c2', SHIP_N_SIDE[st], st, k))),
  BTM_GUNW = shipMat('#5a4632', SHIP_N_ROOF), BTM_IN = shipMat('#8e7656', .35), BTM_FLOOR = shipMat('#5e4c36', .2), BTM_THW = shipMat('#a8916a', SHIP_N_ROOF),
  BTM_OAR = shipMat('#c8b48a', SHIP_N_RIGHT), BTM_OAR_D = shipMat('#a8946c', SHIP_N_LEFT), BTM_GRIP = shipMat('#2a2622', SHIP_N_SIDE), BTM_FOAM = shipMat('#f7f5ec', SHIP_N_ROOF), BTM_SWIRL = shipMat('#cfdde2', .5),
  BTM_SKIN = shipMat('#e8c3a0', SHIP_N_SIDE), BTM_HAT = shipMat('#151515', SHIP_N_SIDE), BTM_STRAW = shipMat('#cdb574', SHIP_N_SIDE),
  BTM_GUN = shipMat('#1a1a1a', SHIP_N_SIDE), BTM_GUN_L = shipMat('#5a5a5a', SHIP_N_ROOF), BTM_SLIDE = shipMat('#6a4a2e', SHIP_N_SIDE),
  BTM_MUSK = shipMat('#5a3a24', SHIP_N_SIDE), BTM_STEEL = shipMat('#a8aeb4', SHIP_N_ROOF), BTM_SHADOW = shipMat('#0c1420', 0, 0, ['#0c1626', '#101624', '#0e1020', '#04060e']),
  BTM_RIG = shipMat('#2a2622', SHIP_N_SIDE);
// Harbor vessel materials (art-spec 1.10, bible 6.2).
const HVM_HULL = shipMat('#262626', SHIP_N_SIDE, .04), HVM_HULL_D = shipMat('#1c1c1c', .1, .04), HVM_HULL_SKY = shipMat('#4a515c', [.3, .35, .35, .15], .04),
  HVM_WHITE = shipMat('#d8d2c2', SHIP_N_SIDE, .04), HVM_OCH = shipMat('#c9a23a', SHIP_N_SIDE, .04), HVM_RAIL = shipMat('#6a5a48', SHIP_N_ROOF, .04),
  HVM_SAIL = shipMat('#dcd3be', SHIP_N_ROOF, .04), HVM_SAIL_M = shipMat('#cfc5ad', SHIP_N_SIDE, .04), HVM_SAIL_D = shipMat('#b8ae96', .2, .04),
  HVM_MAST = shipMat('#9a7c54', SHIP_N_RIGHT, .04), HVM_MAST_D = shipMat('#6a5238', SHIP_N_LEFT, .04), HVM_RIG = shipMat('#2a2622', SHIP_N_SIDE, .04),
  HVM_CHAR = shipMat('#171210', SHIP_N_SIDE, .04), HVM_CHAR_L = shipMat('#3a302a', SHIP_N_ROOF, .04), HVM_WOOD = shipMat('#7a6248', SHIP_N_ROOF, .04),
  HVM_USRED = shipMat('#b22234', SHIP_N_SIDE, .04), HVM_USWHITE = shipMat('#f2eee4', SHIP_N_SIDE, .04), HVM_USBLUE = shipMat('#2b3a78', SHIP_N_SIDE, .04);

// Device pixels per world unit at zoom 1, and the zoom of the context c (the main canvas reads the frame's camera;
// any other canvas is measured from its transform).
function shipZoom(c) {
  if (c === cx && S.camView) return S.camView.z;
  const m = c.getTransform(); return Math.hypot(m.a, m.b) / deviceScale();
}
// The world-to-device mapping of the main canvas this frame (render.js: device = ox + ds·(CX + z·(world − fx))), used
// to put a cached sprite on whole device pixels at zoom 1. Returns false when it cannot be known (shake, other canvas).
const SHIP_SNAP = {x: 0, y: 0};
function shipSnap(c, wx, wy) {
  SHIP_SNAP.x = 0; SHIP_SNAP.y = 0;
  if (c !== cx || !S.camView || S.shake > 0) return false;
  const k = deviceScale() * S.camView.z, dx = view.ox + deviceScale() * CX + k * (wx - S.camView.fx), dy = view.oy + deviceScale() * CY + k * (wy - S.camView.fy);
  SHIP_SNAP.x = (Math.round(dx) - dx) / k; SHIP_SNAP.y = (Math.round(dy) - dy) / k; return true;
}

// ---------------------------------------------------------------------------------------------------- the warship
// A 74-gun third rate at anchor, bow to the left (art-spec 1.8; narrative N3, N4, N7, N10, N11). Ship units.
// The rail: the top of the bulwark and its hammock nettings, rising toward the bow and the stern.
function wsRail(x) { if (x < 0) { const s = Math.max(x, -140) / -140; return -38 - 8 * s * s; } const s = Math.min(x, 132) / 130; return -38 - 10 * s * s; }
// The wales and the gunports rise a little toward the ends with the sheer.
function wsOff(x) { return (wsRail(x) + 38) * .28; }
// Masts (art-spec 1.8): x, lower masthead and top, topmast head and crosstrees, truck, lower-mast width, yards as
// (y, half-length) for lower, topsail, topgallant, the channel height, shroud deadeyes (x from the mast), backstays.
const WS_MASTS = [
  {x: -112, top: -125, ct: -190, tr: -234, w: 4.6, yd: [-110, 33, -165, 24, -215, 15.5], ch: -32, sx: [-9, 1, 11, 21], bs: [27, 35]},
  {x: 8, top: -136, ct: -212, tr: -258, w: 5, yd: [-120, 37, -182, 27.5, -238, 17.5], ch: -32, sx: [-8, 2, 12, 22], bs: [29, 37]},
  {x: 73, top: -101, ct: -160, tr: -187, w: 3.8, yd: [-90, 25.5, -140, 19.5, -176, 12.5], ch: -39, sx: [-6, 2, 10, 18], bs: [21, 28]}];
// Per yard (lower, topsail, topgallant): x offset from the lower mast, yard thickness, furled bundle thickness, bundle
// lift, number of gaskets.
const WS_YX = [0, 1.7, 2.8], WS_YT = [2.5, 2, 1.45], WS_BT = [3, 2.5, 2], WS_BY = [1.1, .9, .7], WS_GN = [9, 7, 5];
// Sprite boxes (ship units): the hull layer (hull, bowsprit, stern staff) and the rig layer (masts, yards, rigging).
const WS_HBOX = {x: -268, y: -104, w: 420, h: 110}, WS_RBOX = {x: -268, y: -268, w: 420, h: 274};
function wsHullPath(g) {
  g.beginPath(); g.moveTo(-146, 0);
  g.bezierCurveTo(-148.5, -9, -151, -18, -151.6, -27); g.lineTo(-150.6, -35.5); g.lineTo(-143, -41); g.lineTo(-139, -46.2);
  for (let x = -130; x <= 130; x += 10) g.lineTo(x, wsRail(x));
  g.lineTo(132, wsRail(132)); g.quadraticCurveTo(136.5, -55, 139.5, -61.5); g.lineTo(143.2, -61.2);
  g.lineTo(142.6, -40); g.quadraticCurveTo(142, -25, 137.5, -18); g.quadraticCurveTo(132, -10, 128.5, 0);
  g.closePath();
}
// A band along the side between heights y0 (top) and y1, following the sheer offset, from x0 to x1.
function wsBand(g, x0, x1, y0, y1) {
  g.moveTo(x0, y0 + wsOff(x0)); for (let x = x0 + 12; x < x1; x += 12) g.lineTo(x, y0 + wsOff(x)); g.lineTo(x1, y0 + wsOff(x1));
  g.lineTo(x1, y1 + wsOff(x1)); for (let x = x1 - 12; x > x0; x -= 12) g.lineTo(x, y1 + wsOff(x)); g.lineTo(x0, y1 + wsOff(x0)); g.closePath();
}
function wsRailBand(g, x0, x1, d0, d1) {
  g.moveTo(x0, wsRail(x0) + d0); for (let x = x0 + 8; x < x1; x += 8) g.lineTo(x, wsRail(x) + d0); g.lineTo(x1, wsRail(x1) + d0);
  g.lineTo(x1, wsRail(x1) + d1); for (let x = x1 - 8; x > x0; x -= 8) g.lineTo(x, wsRail(x) + d1); g.lineTo(x0, wsRail(x0) + d1); g.closePath();
}
function wsUpperPortX(k) { const x = -118 + 16 * k; return Math.abs(x - GEO.SHIP_PTS.GUN.x) < 6 ? GEO.SHIP_PTS.GUN.x : x; }
// The hull layer. det 0: zoom about 1; 1: the 2.6 bucket (copper, nettings, windows, catheads, entry steps); 2: live
// close-ups (seams, carving, port-lid hinges, weathering). res: device px per ship unit.
function wsPaintHull(g, det, res) {
  const px = 1 / res, thin = Math.max(.45, .7 * px);
  // the bowsprit and jib-boom, under the head
  wsSpar(g, -146, -40, -210, -76, 3.8, 2.7); wsSpar(g, -198, -71, -262, -98, 2.1, 1.1);
  g.fillStyle = shipTn(WSM_BLACK); g.fillRect(-211, -78.5, 4, 4.5);
  g.lineCap = 'butt'; g.strokeStyle = shipTn(WSM_BLACK); g.lineWidth = Math.max(1.1, px); g.beginPath(); g.moveTo(-200, -62.5); g.lineTo(-172, -62.5); g.stroke();
  if (det >= 1) {
    g.strokeStyle = shipTn(WSM_RIG); g.lineWidth = thin; g.globalAlpha = .8; g.beginPath();
    g.moveTo(-205, -74); g.lineTo(-150.5, -14);                                   // bobstay
    g.moveTo(-207.5, -75); g.lineTo(-206.5, -63.5); g.lineTo(-261, -97.5);        // martingale and its stay
    g.moveTo(-206.5, -63.5); g.lineTo(-150.5, -22);
    g.moveTo(-209, -77); g.lineTo(-209, -88);                                     // bare jack staff
    g.stroke(); g.globalAlpha = 1;
  }
  // the hull
  g.fillStyle = shipTn(WSM_HULL); wsHullPath(g); g.fill();
  g.save(); wsHullPath(g); g.clip();
  g.fillStyle = shipTn(WSM_HULL_D); g.beginPath(); wsBand(g, -160, 140, -7, 1); g.fill();
  g.fillStyle = shipTn(WSM_HULL_SKY); g.beginPath(); wsRailBand(g, -140, 132, 1.6, 6.5); g.fill();
  g.globalAlpha = .55; g.beginPath(); wsRailBand(g, -140, 132, 6.5, 9); g.fill(); g.globalAlpha = 1;
  // the yellow-ochre wales with their black port lids: the Nelson chequer
  g.fillStyle = shipTn(WSM_OCH); g.beginPath(); wsBand(g, -158, 128, -15, -8); wsBand(g, -158, 118, -27, -20); g.fill();
  g.fillStyle = shipTn(WSM_OCH_L); g.beginPath(); wsBand(g, -158, 128, -15, -14.2); wsBand(g, -158, 118, -27, -26.2); g.fill();
  g.fillStyle = shipTn(WSM_OCH_D); g.beginPath(); wsBand(g, -158, 128, -8.7, -8); wsBand(g, -158, 118, -20.7, -20); g.fill();
  g.fillStyle = shipTn(WSM_HULL);
  g.beginPath();
  for (let k = 0; k < 14; k++) { const x = -112 + 16 * k; g.rect(x - 2.75, -14 + wsOff(x), 5.5, 5); }
  for (let k = 0; k < 14; k++) { const x = wsUpperPortX(k); g.rect(x - 2.5, -25.5 + wsOff(x), 5, 4.5); }
  g.fill();
  if (det >= 1) {   // lid edges catch the light; hinges at close range
    g.fillStyle = shipTn(WSM_HULL_SKY); g.beginPath();
    for (let k = 0; k < 14; k++) { const x = -112 + 16 * k; g.rect(x - 2.75, -14 + wsOff(x), 5.5, .5); }
    for (let k = 0; k < 14; k++) { const x = wsUpperPortX(k); g.rect(x - 2.5, -25.5 + wsOff(x), 5, .45); }
    g.fill();
    if (det >= 2) {
      g.fillStyle = shipTn(WSM_BLACK_L); g.beginPath();
      for (let k = 0; k < 14; k++) { const x = -112 + 16 * k, y = -12.6 + wsOff(x); g.rect(x - 2.2, y, 3.2, .35); g.rect(x - 2.2, y + 2.2, 3.2, .35); }
      for (let k = 0; k < 14; k++) { const x = wsUpperPortX(k), y = -24.3 + wsOff(x); g.rect(x - 2, y, 3, .32); g.rect(x - 2, y + 2, 3, .32); }
      g.fill();
    }
  }
  // quarterdeck carronade ports
  g.fillStyle = shipTn(WSM_HULL_D); g.beginPath(); for (const x of [40, 63, 87, 110]) g.rect(x - 2, -34 + wsOff(x), 4, 3); g.fill();
  g.strokeStyle = shipTn(WSM_HULL_SKY); g.lineWidth = thin; g.beginPath(); for (const x of [40, 63, 87, 110]) g.rect(x - 2, -34 + wsOff(x), 4, 3); g.stroke();
  if (det >= 1) {   // planking seams, the copper at the waterline
    g.strokeStyle = shipTn(WSM_SEAM); g.lineWidth = thin; g.globalAlpha = det >= 2 ? .5 : .35; g.beginPath();
    for (const y of [-2.6, -4.8, -17.5, -29.6, -32.4, -35]) { g.moveTo(-156, y + wsOff(-156)); for (let x = -144; x <= 140; x += 12) g.lineTo(x, y + wsOff(x)); }
    g.stroke(); g.globalAlpha = 1;
    g.fillStyle = shipTn(WSM_COP); g.beginPath(); wsBand(g, -160, 140, -1.7, .5); g.fill();
    g.fillStyle = shipTn(WSM_VERD); g.beginPath();
    for (let i = 0; i < 26; i++) { const x = -144 + i * 10.8 + hash(i + 31) * 6; g.rect(x, -1.6 + wsOff(x), 2 + hash(i + 7) * 4, .9); }
    g.fill();
  }
  if (det >= 2) {   // weathering: faint streaks below the ports, a little wear on the wales
    g.strokeStyle = shipTn(WSM_HULL_SKY); g.lineWidth = thin; g.globalAlpha = .3; g.beginPath();
    for (let k = 0; k < 14; k++) { const x = -112 + 16 * k + 1, y = -9 + wsOff(x); g.moveTo(x, y); g.lineTo(x + .4, y + 6 + hash(k) * 2); }
    for (let k = 0; k < 14; k++) { const x = wsUpperPortX(k) - 1, y = -21 + wsOff(x); g.moveTo(x, y); g.lineTo(x + .3, y + 4.5 + hash(k + 40) * 1.5); }
    g.stroke(); g.globalAlpha = 1;
  }
  g.restore();
  // hammock nettings along the rail
  g.fillStyle = shipTn(WSM_NET_D); g.beginPath(); wsRailBand(g, -132, 117, 0, 2.2); g.fill();
  g.fillStyle = shipTn(WSM_NET); g.beginPath(); wsRailBand(g, -132, 117, -.2, .9); g.fill();
  if (det >= 1) {
    g.strokeStyle = shipTn(WSM_HULL_D); g.lineWidth = thin; g.globalAlpha = .7; g.beginPath();
    for (let x = -128; x <= 114; x += 4.6) { g.moveTo(x, wsRail(x) - .2); g.lineTo(x, wsRail(x) + 2.2); }
    g.stroke(); g.globalAlpha = 1;
  }
  // channels with their deadeyes and chainplates, and the shrouds' lower ends
  for (const m of WS_MASTS) {
    const y = m.ch + wsOff(m.x), x0 = m.x + m.sx[0] - 3, x1 = m.x + m.sx[3] + 3;
    g.fillStyle = shipTn(WSM_HULL_D); g.fillRect(x0, y, x1 - x0, 1.5);
    g.fillStyle = shipTn(WSM_HULL_SKY); g.fillRect(x0, y, x1 - x0, .5);
    g.strokeStyle = shipTn(WSM_HULL_D); g.lineWidth = Math.max(.55, .7 * px); g.beginPath();
    for (const s of m.sx) { g.moveTo(m.x + s, y + 1.2); g.lineTo(m.x + s + 1.2, -15.5 + wsOff(m.x + s)); }
    g.stroke();
    g.strokeStyle = shipTn(WSM_RIG); g.lineWidth = thin; g.globalAlpha = det ? .8 : .6; g.beginPath();
    for (let i = 0; i < 4; i++) { if (!det && (i === 1 || i === 2)) continue; const s = m.sx[i], tx = m.x + (i - 1.5) * 1.4, ty = m.top + 1.5, x = m.x + s, k = (wsRail(x) - y) / (ty - y); g.moveTo(x, y - .6); g.lineTo(x + (tx - x) * k, wsRail(x)); }
    g.stroke(); g.globalAlpha = 1;
    if (det >= 1) { g.fillStyle = shipTn(WSM_BLACK); g.beginPath(); for (const s of m.sx) { g.moveTo(m.x + s + .9, y - .5); g.arc(m.x + s, y - .5, .9, 0, Math.PI * 2); } g.fill(); }
  }
  // the head: the knee of the head (cutwater) with its carved trailboard, the gilt figurehead, the head rails and
  // timbers up to the cathead, which projects forward with its carved end
  g.fillStyle = shipTn(WSM_HULL); g.beginPath();
  g.moveTo(-146.4, -2); g.quadraticCurveTo(-149.5, -13, -156.5, -24.5); g.lineTo(-158.6, -29.2); g.lineTo(-155.6, -30.6);
  g.lineTo(-151.4, -28); g.quadraticCurveTo(-149.6, -18, -146, -8); g.closePath(); g.fill();
  g.fillStyle = shipTn(WSM_OCH); g.beginPath();
  g.moveTo(-148.6, -11.5); g.quadraticCurveTo(-151.4, -18.5, -156.2, -25.6); g.lineTo(-155.2, -27); g.quadraticCurveTo(-150.6, -20, -147.6, -13.4); g.closePath(); g.fill();
  if (det >= 1) { g.fillStyle = shipTn(WSM_OCH_D); g.beginPath(); for (let i = 0; i < 4; i++) { const f = .15 + i * .22, x = lerp(-148.8, -155.4, f), y = lerp(-12.5, -26, f); g.moveTo(x + .5, y); g.arc(x, y, .5, 0, Math.PI * 2); } g.fill(); }
  g.strokeStyle = shipTn(WSM_OCH); g.lineWidth = Math.max(.75, .8 * px); g.lineCap = 'round'; g.beginPath();
  g.moveTo(-155, -34.6); g.quadraticCurveTo(-147, -38.4, -138.6, -43.4);
  g.moveTo(-154.6, -30.6); g.quadraticCurveTo(-146.5, -33.6, -139.4, -37.6);
  if (det >= 1) for (let i = 0; i < 4; i++) { const f = .2 + i * .2, x = lerp(-153.8, -140.4, f); g.moveTo(x, lerp(-31, -37.2, f) - f * f * .6); g.lineTo(x + .3, lerp(-35, -42.6, f) - f * .3); }
  g.stroke();
  // the figurehead: a crowned bust leaning out from the head, gilt
  g.fillStyle = shipTn(WSM_GILT); g.beginPath();
  g.ellipse(-156.2, -32.6, 1.9, 3.3, -.42, 0, Math.PI * 2); g.moveTo(-156.4, -37.4); g.arc(-157.3, -37.6, 1.45, 0, Math.PI * 2);
  g.moveTo(-158.7, -38.9); g.lineTo(-158.3, -40.4); g.lineTo(-157.5, -39.4); g.lineTo(-156.9, -40.6); g.lineTo(-156.2, -39.2); g.lineTo(-155.8, -40.2); g.lineTo(-155.9, -38.6); g.closePath();
  g.fill();
  if (det >= 1) { g.fillStyle = shipTn(WSM_OCH_D); g.beginPath(); g.ellipse(-155.4, -32.2, .85, 2.6, -.42, 0, Math.PI * 2); g.moveTo(-156.4, -37.6); g.arc(-156.9, -37.4, .7, 0, Math.PI * 2); g.fill(); }
  g.fillStyle = shipTn(WSM_BLACK); g.beginPath(); g.moveTo(-137.6, -43.4); g.lineTo(-146.8, -45.4); g.lineTo(-146.8, -47.8); g.lineTo(-137.6, -46.6); g.closePath(); g.fill();
  g.fillStyle = shipTn(WSM_OCH); g.beginPath(); g.moveTo(-147.6, -45.2); g.lineTo(-145.9, -45.4); g.lineTo(-145.9, -47.9); g.lineTo(-147.6, -48); g.closePath(); g.fill();
  g.fillStyle = '#0b0b0b'; g.beginPath(); g.ellipse(GEO.SHIP_PTS.HAWSE.x, GEO.SHIP_PTS.HAWSE.y, 1.6, 1.25, 0, 0, Math.PI * 2); g.fill();
  if (det >= 1) {   // the spare bower stowed at the bow, the entry port and its side steps amidships
    g.strokeStyle = shipTn(WSM_BLACK); g.lineWidth = Math.max(.9, px); g.beginPath();
    g.moveTo(-127, -37); g.lineTo(-118.5, -19.5); g.moveTo(-122.5, -18.2); g.quadraticCurveTo(-118.5, -15.5, -115, -19.8);
    g.moveTo(-129.5, -35.6); g.lineTo(-124.4, -38.4); g.stroke();
    g.fillStyle = shipTn(WSM_OCH); g.fillRect(-8.6, -36 + wsOff(-6), 5.4, 6.4); g.fillStyle = shipTn(WSM_HULL_D); g.fillRect(-7.6, -35 + wsOff(-6), 3.4, 5.4);
    g.fillStyle = shipTn(WSM_WOOD_L); g.beginPath(); for (let y = -28.5; y < -2; y += 2.5) g.rect(-7.8, y, 3.8, .6); g.fill();
  }
  // the stern: quarter piece with two tiers of three windows, the sliver of the square stern, the carved taffrail
  g.fillStyle = shipTn(WSM_HULL); g.beginPath();
  g.moveTo(116.5, -24); g.lineTo(116.5, -48.5); g.quadraticCurveTo(127.5, -52.5, 138.8, -50); g.lineTo(138.8, -24);
  g.quadraticCurveTo(133.5, -19.5, 128.5, -16); g.quadraticCurveTo(122.5, -19.5, 116.5, -24); g.fill();
  g.fillStyle = shipTn(WSM_OCH); g.beginPath(); g.rect(117.8, -47, 20, 21.5); g.moveTo(128.5, -16.5); g.lineTo(130, -18.5); g.lineTo(127, -18.5); g.fill();
  g.fillStyle = shipTn(WSM_HULL_D); g.fillRect(117.8, -37.6, 20, 2);
  g.fillStyle = shipTn(WSM_GLASS); g.beginPath();
  for (const x of [119.4, 125.6, 131.8]) { g.rect(x, -45.6, 4.6, 6.8); g.rect(x, -34.2, 4.6, 6.8); }
  g.rect(139.4, -45.6, 2.2, 6.8); g.rect(139.4, -34.2, 2.2, 6.8);
  g.fill();
  g.fillStyle = shipTn(WSM_GLASS_HI); g.beginPath();
  for (const x of [119.4, 125.6, 131.8]) { g.rect(x, -45.6, 2, 2.4); g.rect(x, -34.2, 2, 2.4); }
  g.fill();
  if (det >= 1) { g.strokeStyle = shipTn(WSM_OCH_D); g.lineWidth = thin; g.beginPath(); for (const x of [121.7, 127.9, 134.1]) { g.moveTo(x, -45.6); g.lineTo(x, -38.8); g.moveTo(x, -34.2); g.lineTo(x, -27.4); } for (const y of [-42.2, -30.8]) { g.moveTo(119.4, y); g.lineTo(136.4, y); } g.stroke(); }
  g.fillStyle = shipTn(WSM_HULL_R); g.beginPath(); g.rect(138.8, -48, 3.8, 1.6); g.rect(138.8, -37.6, 3.8, 2); g.rect(138.8, -26, 3.5, 2); g.fill();
  g.fillStyle = shipTn(WSM_OCH); g.beginPath(); g.moveTo(131.5, -49.5); g.quadraticCurveTo(136.5, -56, 139.5, -61.2); g.lineTo(143, -61); g.lineTo(142.7, -49); g.closePath(); g.fill();
  if (det >= 1) { g.fillStyle = shipTn(WSM_OCH_D); g.beginPath(); for (let i = 0; i < 4; i++) { g.moveTo(134 + i * 2.2, -51.5 - i * 2); g.arc(134 + i * 2.2, -51.5 - i * 2.2, .6, 0, Math.PI * 2); } g.fill(); }
  // the ensign staff
  g.strokeStyle = shipTn(WSM_BLACK); g.lineWidth = Math.max(.9, .8 * px); g.beginPath(); g.moveTo(142, -60); g.lineTo(142, -81); g.stroke();
  // lit windows at dusk and night: a faint warm glow around the stern (built only for those states)
  if (shipQ >= 64) { g.globalAlpha = shipQ >= 96 ? .28 : .2; g.fillStyle = '#ffc861'; g.beginPath(); g.ellipse(129, -37, 13, 10, 0, 0, Math.PI * 2); g.fill(); g.globalAlpha = 1; }
}
// A tapered spar from (x0, y0) to (x1, y1), widths w0 and w1, lit along its upper edge.
function wsSpar(g, x0, y0, x1, y1, w0, w1) {
  const dx = x1 - x0, dy = y1 - y0, l = Math.hypot(dx, dy) || 1, nx = -dy / l, ny = dx / l;
  g.fillStyle = shipTn(WSM_MAST_D); g.beginPath();
  g.moveTo(x0 + nx * w0 / 2, y0 + ny * w0 / 2); g.lineTo(x1 + nx * w1 / 2, y1 + ny * w1 / 2); g.lineTo(x1 - nx * w1 / 2, y1 - ny * w1 / 2); g.lineTo(x0 - nx * w0 / 2, y0 - ny * w0 / 2); g.fill();
  g.fillStyle = shipTn(WSM_MAST); g.beginPath();
  g.moveTo(x0 - nx * w0 * .05, y0 - ny * w0 * .05); g.lineTo(x1 - nx * w1 * .05, y1 - ny * w1 * .05); g.lineTo(x1 - nx * w1 / 2, y1 - ny * w1 / 2); g.lineTo(x0 - nx * w0 / 2, y0 - ny * w0 / 2); g.fill();
}
// A tapered vertical mast segment from y0 (bottom) to y1 (top), half-widths h0 and h1: shade on the left, lit right.
function wsMastSeg(gD, gL, x, y0, y1, h0, h1) {
  gD.moveTo(x - h0, y0); gD.lineTo(x - h1, y1); gD.lineTo(x + h1, y1); gD.lineTo(x + h0, y0); gD.closePath();
  gL.moveTo(x - h0 * .1, y0); gL.lineTo(x - h1 * .1, y1); gL.lineTo(x + h1, y1); gL.lineTo(x + h0, y0); gL.closePath();
}
// The rig layer: masts, tops, yards, standing rigging; the furled sails when furled (sail 0).
function wsPaintRig(g, det, res, furled) {
  const px = 1 / res, rl = Math.max(.5, .62 * px), ra = det === 0 ? .55 : .78;
  g.lineCap = 'round'; g.lineJoin = 'round';
  // stays and spring stays (behind the masts)
  g.strokeStyle = shipTn(WSM_RIG); g.lineWidth = rl; g.globalAlpha = ra; g.beginPath();
  g.moveTo(-111, -123); g.lineTo(-158, -46.8);  g.moveTo(-112.5, -187); g.lineTo(-200, -70.5);
  g.moveTo(-113.5, -206); g.lineTo(-240, -88.7); g.moveTo(-114.6, -229); g.lineTo(-261, -97.6);
  g.moveTo(8, -134); g.lineTo(-107, -39);       g.moveTo(6.4, -210); g.lineTo(-110, -124);
  g.moveTo(5.4, -250); g.lineTo(-112, -188);    g.moveTo(73, -99); g.lineTo(10, -46);
  g.moveTo(71.4, -158); g.lineTo(9, -135);      g.moveTo(70.6, -184); g.lineTo(6.6, -208);
  g.stroke(); g.globalAlpha = 1;
  // masts: lower masts, topmasts and topgallant masts; black mastheads and doublings, tops and crosstrees
  g.fillStyle = shipTn(WSM_MAST_D); g.beginPath();
  const gl = WS_PATH; gl.length = 0;
  for (const m of WS_MASTS) {
    const h = m.w / 2;
    wsMastSeg(g, WS_NULL, m.x, -36, m.top - 9, h, h * .86);
    wsMastSeg(g, WS_NULL, m.x - 1.7, m.top + 2, m.ct - 7, h * .62, h * .5);
    wsMastSeg(g, WS_NULL, m.x - 2.8, m.ct + 1, m.tr, h * .38, h * .26);
  }
  g.fill();
  g.fillStyle = shipTn(WSM_MAST); g.beginPath();
  for (const m of WS_MASTS) {
    const h = m.w / 2;
    wsMastSeg(WS_NULL, g, m.x, -36, m.top - 9, h, h * .86);
    wsMastSeg(WS_NULL, g, m.x - 1.7, m.top + 2, m.ct - 7, h * .62, h * .5);
    wsMastSeg(WS_NULL, g, m.x - 2.8, m.ct + 1, m.tr, h * .38, h * .26);
  }
  g.fill();
  g.fillStyle = shipTn(WSM_BLACK); g.beginPath();
  for (const m of WS_MASTS) {
    const h = m.w / 2;
    g.rect(m.x - h * .86, m.top - 9.5, h * 1.72, 9.5);                  // lower masthead
    g.rect(m.x - 1.7 - h * .5, m.ct - 7.5, h, 7.5);                      // topmast head
    g.rect(m.x - h * .9 - 1, m.top - 11, h * 1.8 + 1.6, 1.8);            // caps
    g.rect(m.x - 1.7 - h * .55 - .6, m.ct - 8.6, h * 1.1 + 1.2, 1.4);
    g.rect(m.x - 6.5, m.top - .2, 14, 2.2);                              // the top, edge-on
    g.rect(m.x - 5.6, m.ct + .4, 8, 1.2);                                // crosstrees
    g.rect(m.x - 2.8 - h * .32, m.tr - 1.4, h * .64, 1.6);               // truck
  }
  g.fill();
  // spanker gaff and boom on the mizzen
  wsSpar(g, 74.5, -98, 120, -112, 1.5, .9); wsSpar(g, 74.5, -42, 150, -44, 1.9, 1.2);
  // standing rigging in front of the masts: lower shrouds, futtock and topmast shrouds, backstays
  g.strokeStyle = shipTn(WSM_RIG); g.lineWidth = rl; g.globalAlpha = ra; g.beginPath();
  for (const m of WS_MASTS) {
    const y = m.ch + wsOff(m.x);
    for (let i = 0; i < 4; i++) { if (!det && (i === 1 || i === 2)) continue; const tx = m.x + (i - 1.5) * 1.4; g.moveTo(m.x + m.sx[i], wsRail(m.x + m.sx[i]) + .4); g.lineTo(tx, m.top + 1.5); }
    for (const k of det ? [-6, -1.5, 3, 7] : [-5, 6]) { g.moveTo(m.x + k, m.top); g.lineTo(m.x - 1.7 + k * .12, m.ct + 1); }
    if (det) { for (const k of [-4.6, 3]) { g.moveTo(m.x - 1.7 + k, m.ct + .6); g.lineTo(m.x - 2.8, m.tr + 9); } g.moveTo(m.x - 6, m.top + .5); g.lineTo(m.x - 2, m.top + 9); g.moveTo(m.x + 7, m.top + .5); g.lineTo(m.x + 2.4, m.top + 9); }
    for (const b of det ? m.bs : [m.bs[1]]) { g.moveTo(m.x - 1.7, m.ct - 3); g.lineTo(m.x + b, wsRail(m.x + b) + .4); }
    if (det) { g.moveTo(m.x - 2.8, m.tr + 8); g.lineTo(m.x + m.bs[1] + 4, wsRail(m.x + m.bs[1] + 4) + .4); }
  }
  g.stroke();
  if (det >= 2) {   // ratlines across the lower and topmast shrouds
    g.globalAlpha = .5; g.beginPath();
    for (const m of WS_MASTS) {
      const xa = m.x + m.sx[0], xb = m.x + m.sx[3], tA = m.x - 2.1, tB = m.x + 2.1, y0 = wsRail(m.x) - 1, y1 = m.top + 4;
      for (let y = y0 - 2; y > y1; y -= 2.4) { const k = (y - y0) / (m.top + 1.5 - y0); g.moveTo(xa + (tA - xa) * k, y); g.lineTo(xb + (tB - xb) * k, y); }
      for (let y = m.top - 3; y > m.ct + 4; y -= 2.2) { const k = (y - m.top) / (m.ct + 1 - m.top); g.moveTo(m.x - 6 + 4.6 * k, y); g.lineTo(m.x + 7 - 8.5 * k, y); }
    }
    g.stroke();
  }
  g.globalAlpha = 1;
  // yards (black, squared), with footropes, lifts and braces nearer
  g.fillStyle = shipTn(WSM_BLACK); g.beginPath();
  for (const m of WS_MASTS) for (let i = 0; i < 3; i++) { const y = m.yd[i * 2], hl = m.yd[i * 2 + 1], t = WS_YT[i]; wsYardPath(g, m.x - WS_YX[i], y, hl, t); }
  g.fill();
  g.fillStyle = shipTn(WSM_BLACK_L); g.beginPath();
  for (const m of WS_MASTS) for (let i = 0; i < 3; i++) { const y = m.yd[i * 2], hl = m.yd[i * 2 + 1], t = WS_YT[i], x = m.x - WS_YX[i]; g.rect(x - hl * .96, y - t / 2, hl * 1.92, Math.max(.35, t * .22)); }
  g.fill();
  if (det >= 1) {
    g.strokeStyle = shipTn(WSM_RIG); g.lineWidth = rl; g.globalAlpha = .65; g.beginPath();
    for (const m of WS_MASTS) for (let i = 0; i < 3; i++) {
      const x = m.x - WS_YX[i], y = m.yd[i * 2], hl = m.yd[i * 2 + 1], hy = [m.top - 6, m.ct - 4, m.tr + 3][i];
      g.moveTo(x - hl, y + .5); g.quadraticCurveTo(x - hl / 2, y + 3.4, x, y + 1.6); g.quadraticCurveTo(x + hl / 2, y + 3.4, x + hl, y + .5);   // footropes
      g.moveTo(x, hy); g.lineTo(x - hl + .5, y - .6); g.moveTo(x, hy); g.lineTo(x + hl - .5, y - .6);                                            // lifts
    }
    if (det >= 2) for (const m of WS_MASTS) for (let i = 0; i < 3; i++) {                                                                       // braces, leading aft
      const x = m.x - WS_YX[i], y = m.yd[i * 2], hl = m.yd[i * 2 + 1], tx = m === WS_MASTS[2] ? 134 : m === WS_MASTS[1] ? 70 + i * 2 : 6 + i * 3;
      g.moveTo(x + hl, y); g.lineTo(tx, m === WS_MASTS[2] ? -52 : y + 18 + i * 6);
    }
    g.stroke(); g.globalAlpha = 1;
  }
  if (!furled) return;
  // the furled sails: a tight bundle on every yard but the crossjack, the jibs along the jib-boom, the spanker brailed in
  g.fillStyle = shipTn(WSM_CAN_D); g.beginPath(); wsBundles(g, 0); g.fill();
  g.fillStyle = shipTn(WSM_CAN_M); g.beginPath(); wsBundles(g, 1); g.fill();
  g.fillStyle = shipTn(WSM_CAN); g.beginPath(); wsBundles(g, 2); g.fill();
  g.strokeStyle = shipTn(WSM_GASK); g.lineWidth = Math.max(.45, .6 * px); g.lineCap = 'butt'; g.beginPath();
  for (const m of WS_MASTS) for (let i = 0; i < 3; i++) {
    if (m === WS_MASTS[2] && i === 0) continue;
    const x = m.x - WS_YX[i], y = m.yd[i * 2], hl = m.yd[i * 2 + 1] - 2, th = WS_BT[i], n = WS_GN[i];
    for (let k = 0; k < n; k++) { const gx = x - hl + (k + .5) * (2 * hl / n); g.moveTo(gx - .5, y - th * .95 - .2); g.lineTo(gx + .6, y + .3); }
  }
  for (let k = 0; k < 6; k++) { const f = (k + .5) / 6, x = -214 - f * 38, y = -80.5 - f * 15.5; g.moveTo(x, y - 1.3); g.lineTo(x + .8, y + 1.1); }
  for (let k = 0; k < 7; k++) { const y = -94 + k * 7.6; g.moveTo(74.5, y); g.lineTo(78, y + .8); }
  g.stroke();
}
const WS_PATH = [], WS_NULL = {moveTo() {}, lineTo() {}, closePath() {}};
function wsYardPath(g, x, y, hl, t) {
  g.moveTo(x - hl, y - t * .3); g.lineTo(x - hl * .3, y - t / 2); g.lineTo(x + hl * .3, y - t / 2); g.lineTo(x + hl, y - t * .3);
  g.lineTo(x + hl, y + t * .3); g.lineTo(x + hl * .3, y + t / 2); g.lineTo(x - hl * .3, y + t / 2); g.lineTo(x - hl, y + t * .3); g.closePath();
}
// The furled bundles: part 0 the whole shape (shade), 1 the upper two thirds, 2 the lit top.
function wsBundles(g, part) {
  const f0 = [0, .3, .62][part];
  for (const m of WS_MASTS) for (let i = 0; i < 3; i++) {
    if (m === WS_MASTS[2] && i === 0) continue;
    const x = m.x - WS_YX[i], y = m.yd[i * 2] - WS_BY[i], hl = m.yd[i * 2 + 1] - 2, th = WS_BT[i], bunt = i < 2 ? .9 : .4;
    const top = y - th, bot = y + th * .25 - (y + th * .25 - top) * f0;
    g.moveTo(x - hl, bot); g.quadraticCurveTo(x - hl - .8, (top + bot) / 2, x - hl + 1, top + .3);
    g.quadraticCurveTo(x - hl * .3, top, x, top - bunt); g.quadraticCurveTo(x + hl * .3, top, x + hl - 1, top + .3);
    g.quadraticCurveTo(x + hl + .8, (top + bot) / 2, x + hl, bot); g.closePath();
  }
  const dy = [0, -.4, -.8][part];
  g.moveTo(-214, -79.2); g.lineTo(-252, -94.8 + dy); g.lineTo(-252.5, -93); g.lineTo(-214, -77.6 + dy * .5); g.closePath();
  g.moveTo(74.2, -97); g.lineTo(77.6 + dy * .4, -96); g.lineTo(78.2 + dy * .4, -47); g.lineTo(74.2, -45); g.closePath();
}
// Sprites. Art.cache builds at most perFrame canvases a frame and otherwise hands back the newest canvas of the same
// name, which after a change of light can be another state. So each painter notes what it has built (SHIP_SPR: name|state
// -> size), and a layer whose state is neither built nor buildable this frame is drawn live for that frame instead.
const SHIP_SPR = new Map(), SHIP_CF_OPT = {res: 1};   // CF_OPT: the crossfade options, one object reused (no allocation a frame)
function shipSprNote(name, st, w, h) { SHIP_SPR.set(name + '|' + st, w * 65536 + h); }
function shipSprHave(name, st, w, h) { return SHIP_SPR.get(name + '|' + st) === Math.max(1, Math.ceil(w)) * 65536 + Math.max(1, Math.ceil(h)); }
// Make sure (name, state) exists at w x h device px: true if it is built (now or before), false if it must wait.
function shipSprEnsure(name, st, w, h, draw) {
  if (shipSprHave(name, st, w, h)) return true;
  if (Art.cache.stats().rebuildsThisFrame >= Art.cache.perFrame) return false;
  Art.cache.get(name, st, w, h, draw); return shipSprHave(name, st, w, h);
}
// The states that mix mx draws with: SPR_ST[0..n-1]. Between golden hour and dusk both 1 and 2 (the climbing line).
const SHIP_SPR_ST = [0, 0];
function shipSprStates(mx) {
  if (mx >= 1 && mx < 2) { let n = 0; if (mx < 1.6) SHIP_SPR_ST[n++] = 1; if (mx > 1.3) SHIP_SPR_ST[n++] = 2; return n; }
  const a = Math.floor(mx), f = mx - a; SHIP_SPR_ST[0] = a; SHIP_SPR_ST[1] = a + 1; return f > 0 && a < 3 ? 2 : 1;
}
// The cached layers: name per (layer, detail), key = light state. Draw functions are made once, never per frame.
const WS_NAMES = {hull: ['ws:hull:1', 'ws:hull:2.6'], rigF: ['ws:rigF:1', 'ws:rigF:2.6'], rigB: ['ws:rigB:1', 'ws:rigB:2.6']};
const WS_DRAW = {};
function wsDrawFn(layer, det) {
  const k = layer + det, name = WS_NAMES[layer][det];
  return WS_DRAW[k] || (WS_DRAW[k] = (g, w, h, st) => {
    const box = layer === 'hull' ? WS_HBOX : WS_RBOX, res = w / box.w, q = shipQ;
    g.setTransform(res, 0, 0, res, -box.x * res, -box.y * res); shipQ = st * 32;
    if (layer === 'hull') wsPaintHull(g, det, res); else wsPaintRig(g, det, res, layer === 'rigF');
    shipQ = q; shipSprNote(name, st, w, h);
  });
}
// Draw a cached layer at mix mx; false if a state it needs is not built yet (the caller draws it live). Between
// golden hour and dusk the light climbs instead of fading (art-spec 2.6): the golden state until mix 1.3, then the
// dusk state from the waterline up to a line that reaches the trucks at 1.6.
function wsLayer(c, layer, det, mx, res) {
  const box = layer === 'hull' ? WS_HBOX : WS_RBOX, name = WS_NAMES[layer][det], draw = wsDrawFn(layer, det), W = box.w * res, H = box.h * res;
  const n = shipSprStates(mx);
  for (let i = 0; i < n; i++) if (!shipSprEnsure(name, SHIP_SPR_ST[i], W, H, draw)) return false;
  if (mx >= 1 && mx < 2) {
    if (mx < 1.6) c.drawImage(Art.cache.get(name, 1, W, H, draw), box.x, box.y, box.w, box.h);
    if (mx > 1.3) {
      const B = Art.cache.get(name, 2, W, H, draw), k = B.height / box.h;
      const yl = mx >= 1.6 ? box.y : lerp(6, -262, (mx - 1.3) / .3), sy = Math.max(0, Math.min(B.height - 1, Math.floor((yl - box.y) * k)));
      c.drawImage(B, 0, sy, B.width, B.height - sy, box.x, box.y + sy / k, box.w, box.h - sy / k);
    }
    return true;
  }
  SHIP_CF_OPT.res = res; Art.cache.crossfade(c, name, mx, box.x, box.y, box.w, box.h, draw, SHIP_CF_OPT);
  return true;
}
// Live square sails (0 < sail <= 1): loosed, they hang in folds below the yards, deeper as sail grows; sheeted home
// (.6, 1], topsails first, then courses and topgallants, they drop to their feet and fill with a belly toward the bow.
const WS_SAILS = [];   // [mast, yard index, foot y, foot half-length, order (0 topsail, 1 course/topgallant)]
for (const [mi, yi, fy, fh, o] of [[0, 0, -50, 35, 1], [0, 1, -112, 32, 0], [0, 2, -167, 23, 1], [1, 0, -54, 39, 1], [1, 1, -122, 36, 0], [1, 2, -184, 26.5, 1], [2, 1, -92, 24.5, 0], [2, 2, -142, 19, 1]]) WS_SAILS.push({m: WS_MASTS[mi], yi, fy, fh, o});
// One square sail's shape for the current sail state into WS_SG: head x, head y, head half-length, foot y, foot
// half-length, belly (toward the bow), f (0 hanging in folds .. 1 sheeted home).
const WS_SG = new Float32Array(7);
function wsSailGeom(q, set, hang) {
  const m = q.m, x = m.x - WS_YX[q.yi], y = m.yd[q.yi * 2] + .8, hl = m.yd[q.yi * 2 + 1] - .6;
  const f = q.o === 0 ? shipSmooth01(set / .55) : shipSmooth01((set - .35) / .65), full = q.fy - y;
  WS_SG[0] = x; WS_SG[1] = y; WS_SG[2] = hl; WS_SG[3] = y + lerp(full * .42 * hang, full, f); WS_SG[4] = lerp(hl * .82, q.fh, f); WS_SG[5] = f * (4 + q.yi * .6); WS_SG[6] = f;
}
// A point on the sail's column u (0 = the forward edge .. 1 = the after edge) at tt (0 head .. 1 foot), into WS_SP.
const WS_SP = {x: 0, y: 0};
function wsSailPt(u, tt) {
  const x = WS_SG[0], y = WS_SG[1], hl = WS_SG[2], yb = WS_SG[3], fh = WS_SG[4], b = WS_SG[5];
  const xt = x - hl + 2 * hl * u, xb = x - b * .2 - fh + 2 * fh * u, xc = (xt + xb) / 2 - b * (1.05 - .75 * u) - (1 - WS_SG[6]) * (u - .5) * 1.5;
  const a = (1 - tt) * (1 - tt), m = 2 * (1 - tt) * tt, e = tt * tt;
  WS_SP.x = a * xt + m * xc + e * xb; WS_SP.y = a * y + m * (y + yb) / 2 + e * yb; return WS_SP;
}
// The region of the sail between columns u0 and u1 (the foot scalloped while it hangs in folds).
function wsSailBand(c, u0, u1, d) {
  const yb = WS_SG[3], f = WS_SG[6];
  wsSailPt(u0, 0); c.moveTo(WS_SP.x, WS_SP.y + d * .3); wsSailPt(u1, 0); c.lineTo(WS_SP.x, WS_SP.y + d * .3);
  for (let i = 1; i <= 4; i++) { wsSailPt(u1, i / 4); c.lineTo(WS_SP.x, WS_SP.y - (i === 4 ? d : 0)); }
  const nf = 4;
  for (let k = nf - 1; k >= 0; k--) { const u = u0 + (u1 - u0) * k / nf; wsSailPt(u, 1); const sag = f < 1 && k % 2 === 0 ? (1 - f) * 2.6 : 0; c.lineTo(WS_SP.x, WS_SP.y - d + sag); }
  for (let i = 3; i >= 1; i--) { wsSailPt(u0, i / 4); c.lineTo(WS_SP.x, WS_SP.y); }
  c.closePath();
}
// Live sails (0 < sail <= 1, N11): loosed, the square sails hang in folds below the yards, deeper as sail grows;
// sheeted home (.6, 1], topsails first, then courses and topgallants, they drop to their feet and fill with a belly
// toward the bow. The jib, fore topmast staysail and spanker set with the topsails, behind the square sails. Each
// square sail in three tones (the forward side turning away from the light in shade, the body, the lit after side),
// with the shadow under its yard, the seams of its cloths, reef bands and the bolt rope along the foot.
function wsSails(c, w, t, det, px) {
  const s = clamp(w.sail, 0, 1); if (s <= 0) return;
  const set = s > .6 ? (s - .6) / .4 : 0, hang = Math.min(1, s / .6);
  if (set > 0) wsForeAft(c, shipSmooth01(set), det, px);
  for (let pass = 0; pass < 3; pass++) {
    c.fillStyle = shipTn(pass === 0 ? WSM_CAN_F : pass === 1 ? WSM_CAN_M : WSM_CAN); c.beginPath();
    for (let i = 0; i < WS_SAILS.length; i++) {
      wsSailGeom(WS_SAILS[i], set, hang); if (WS_SG[3] - WS_SG[1] < .8) continue;
      if (pass === 0) wsSailBand(c, 0, 1, 0); else if (pass === 1) wsSailBand(c, .26, 1, .5); else wsSailBand(c, .56, .95, .9);
    }
    c.fill();
  }
  c.lineWidth = Math.max(.4, .55 * px); c.lineCap = 'butt';
  // the shadow under each yard, the bolt rope along the foot
  c.strokeStyle = shipTn(WSM_CAN_F); c.globalAlpha = .9; c.beginPath();
  for (let i = 0; i < WS_SAILS.length; i++) {
    wsSailGeom(WS_SAILS[i], set, hang); if (WS_SG[3] - WS_SG[1] < .8) continue;
    c.moveTo(WS_SG[0] - WS_SG[2] + .4, WS_SG[1] + .5); c.lineTo(WS_SG[0] + WS_SG[2] - .4, WS_SG[1] + .5);
    if (WS_SG[6] > .5) for (let k = 0; k <= 6; k++) { wsSailPt(k / 6, 1); k ? c.lineTo(WS_SP.x, WS_SP.y - .35) : c.moveTo(WS_SP.x, WS_SP.y - .35); }
  }
  c.stroke();
  if (det >= 1) {   // the cloths' seams, and the folds while they hang; reef bands on the topsails and courses
    c.strokeStyle = shipTn(WSM_CAN_D); c.globalAlpha = .32; c.beginPath();
    for (let i = 0; i < WS_SAILS.length; i++) {
      const q = WS_SAILS[i]; wsSailGeom(q, set, hang); if (WS_SG[3] - WS_SG[1] < 2) continue;
      const n = Math.max(5, Math.round(WS_SG[2] / 2.2));
      for (let k = 1; k < n; k++) { const u = k / n; wsSailPt(u, 0); c.moveTo(WS_SP.x, WS_SP.y + .6); for (let j = 1; j <= 4; j++) { wsSailPt(u, j / 4); c.lineTo(WS_SP.x + (1 - WS_SG[6]) * Math.sin(k * 2.3 + j + t * .7) * .35, WS_SP.y - (j === 4 ? .5 : 0)); } }
      if (WS_SG[6] > .5 && q.yi < 2) for (let r = 1, nr = q.yi === 1 ? 3 : 1; r <= nr; r++) {
        const tt = r * (q.yi === 1 ? .16 : .12); for (let k = 0; k <= 4; k++) { wsSailPt(k / 4, tt); k ? c.lineTo(WS_SP.x, WS_SP.y) : c.moveTo(WS_SP.x, WS_SP.y); }
      }
    }
    c.stroke();
  }
  // the lower shrouds pass outboard of the courses: drawn again over the canvas
  c.strokeStyle = shipTn(WSM_RIG); c.lineWidth = Math.max(.5, .62 * px); c.globalAlpha = det ? .78 : .55; c.lineCap = 'round'; c.beginPath();
  for (let j = 0; j < 3; j++) {
    const m = WS_MASTS[j];
    for (let i = 0; i < 4; i++) { if (!det && (i === 1 || i === 2)) continue; const sx = m.x + m.sx[i]; c.moveTo(sx, wsRail(sx) + .4); c.lineTo(m.x + (i - 1.5) * 1.4, m.top + 1.5); }
  }
  c.stroke();
  c.globalAlpha = 1;
}
// The jib and fore topmast staysail on their stays, and the spanker abaft the mizzen, set (f 0..1).
function wsForeAft(c, f, det, px) {
  c.fillStyle = shipTn(WSM_CAN_F); c.beginPath();
  c.moveTo(-200, -70.5); c.lineTo(lerp(-188, -112.5, f), lerp(-66, -187, f)); c.quadraticCurveTo(lerp(-168, -124, f), lerp(-60, -100, f), lerp(-184, -126, f), lerp(-62, -51, f)); c.quadraticCurveTo(lerp(-192, -160, f), lerp(-64, -56, f), -200, -70.5);
  c.fill();
  c.fillStyle = shipTn(WSM_CAN_M); c.beginPath();
  c.moveTo(-240, -88.7); c.lineTo(lerp(-226, -113.5, f), lerp(-82, -206, f)); c.quadraticCurveTo(lerp(-202, -150, f), lerp(-72, -106, f), lerp(-224, -148, f), lerp(-75, -63, f)); c.quadraticCurveTo(lerp(-232, -196, f), lerp(-80, -70, f), -240, -88.7);
  c.moveTo(75.5, -97); c.lineTo(lerp(80, 119, f), lerp(-99, -111, f)); c.quadraticCurveTo(lerp(84, 141, f), lerp(-70, -76, f), lerp(80, 149, f), -45.5); c.lineTo(75.5, -45); c.closePath();
  c.fill();
  c.fillStyle = shipTn(WSM_CAN); c.beginPath();
  c.moveTo(-236, -88); c.lineTo(lerp(-224, -118, f), lerp(-82, -196, f)); c.quadraticCurveTo(lerp(-212, -162, f), lerp(-78, -110, f), lerp(-222, -176, f), lerp(-78, -76, f)); c.closePath();
  c.moveTo(lerp(78, 96, f), lerp(-97, -104, f)); c.lineTo(lerp(80, 117, f), lerp(-99, -110, f)); c.quadraticCurveTo(lerp(83, 135, f), lerp(-72, -76, f), lerp(80, 144, f), -46.5); c.lineTo(lerp(78, 104, f), -46); c.closePath();
  c.fill();
  if (det >= 1 && f > .3) {   // seams: the head sails' cloths run square to their leeches, the spanker's up and down
    c.strokeStyle = shipTn(WSM_CAN_D); c.lineWidth = Math.max(.4, .55 * px); c.globalAlpha = .3 * f; c.beginPath();
    for (let k = 1; k < 9; k++) { const g = k / 9; c.moveTo(lerp(-240, -113.5, g), lerp(-88.7, -206, g)); c.lineTo(lerp(-240, -148, g) + 6 * g, lerp(-88.7, -63, g) - 2 * g); }
    for (let k = 1; k < 8; k++) { const g = k / 8, xx = lerp(76, 147, g); c.moveTo(xx, lerp(-97.5, -111, g) + 1); c.lineTo(xx + 1.5 * g, -46); }
    c.stroke(); c.globalAlpha = 1;
  }
}
// The Red Ensign at the stern staff and the commission pennant at the main truck, both streaming to screen right
// (art-spec 1.11; H16). cpx: device px per ship unit, for the canton's detail.
function wsFlags(c, w, t, cpx) {
  const dir = S.wind && S.wind.x < 0 ? -1 : 1;
  if (w.ensign !== false) {
    const hx = 142.6, hy = -80.5, fw = 26 * dir, fh = 13, ph = t * Math.PI * 2 * .7;
    const E = WS_FLAG;
    for (let i = 0; i <= 4; i++) { const f = i / 4, wv = Math.sin(ph - i * 1.25) * 1.8 * f, droop = 2.6 * f * f; E[i * 3] = hx + fw * f * (1 - .04 * Math.abs(Math.sin(ph - i))); E[i * 3 + 1] = hy + wv + droop; E[i * 3 + 2] = hy + fh + wv + droop * .7; }
    c.fillStyle = shipTn(WSM_RED); c.beginPath(); c.moveTo(E[0], E[1]);
    for (let i = 1; i <= 4; i++) c.lineTo(E[i * 3], E[i * 3 + 1]);
    for (let i = 4; i >= 0; i--) c.lineTo(E[i * 3], E[i * 3 + 2]);
    c.fill();
    c.fillStyle = shipTn(WSM_RED_D); c.globalAlpha = .55; c.beginPath();   // the fold in shadow
    for (let i = 1; i < 4; i++) if (Math.cos(t * Math.PI * 2 * .7 - i * 1.25) < -.2) { c.moveTo(E[i * 3], E[i * 3 + 1]); c.lineTo(E[i * 3 + 3], E[i * 3 + 4]); c.lineTo(E[i * 3 + 3], E[i * 3 + 5]); c.lineTo(E[i * 3], E[i * 3 + 2]); c.closePath(); }
    c.fill(); c.globalAlpha = 1;
    // the canton: the 1801 Union in the upper hoist quarter, drawn in the quad (hoist top, half-way top, mid-height)
    const ax = E[0], ay = E[1], bx = E[6], by = E[7], dxv = 0, dyv = fh / 2, cw = Math.abs(bx - ax) * cpx;
    c.save(); c.transform(bx - ax, by - ay, dxv, dyv, ax, ay);
    c.fillStyle = shipTn(WSM_BLUE); c.fillRect(0, 0, 1, 1);
    if (cw >= 3) {
      c.lineCap = 'butt';
      c.strokeStyle = shipTn(WSM_WHITE); c.lineWidth = .2; c.beginPath(); c.moveTo(0, 0); c.lineTo(1, 1); c.moveTo(1, 0); c.lineTo(0, 1); c.stroke();
      if (cw >= 10) {   // St Patrick's red saltire, counterchanged
        c.strokeStyle = shipTn(WSM_GEORGE); c.lineWidth = .067; c.beginPath(); c.moveTo(0, .03); c.lineTo(.5, .53); c.moveTo(.5, .47); c.lineTo(1, .97); c.moveTo(1, .03); c.lineTo(.5, .53); c.moveTo(.5, .47); c.lineTo(0, .97); c.stroke();
      }
      c.fillStyle = shipTn(WSM_WHITE); c.fillRect(0, .333, 1, .334); c.fillRect(.4, 0, .2, 1);
      c.fillStyle = shipTn(WSM_GEORGE); c.fillRect(0, .4, 1, .2); c.fillRect(.44, 0, .12, 1);
    }
    c.restore();
  }
  // the pennant: red, St George's cross on white at the hoist, 70 long, tapering from 3 to .5
  const P0 = WS_PEN, n = 10, ph = t * Math.PI * 2 * 1.05;
  for (let i = 0; i <= n; i++) { const f = i / n, wv = Math.sin(ph - i * .85) * 3.2 * f + Math.sin(ph * .43 - i * .4) * 1.2 * f, droop = 7 * f * f; P0[i * 2] = 9 + 70 * f * dir * (1 - .03 * f); P0[i * 2 + 1] = -257 + wv + droop; }
  c.fillStyle = shipTn(WSM_RED); c.beginPath(); c.moveTo(P0[0], P0[1] - 1.5);
  for (let i = 1; i <= n; i++) c.lineTo(P0[i * 2], P0[i * 2 + 1] - lerp(1.5, .25, i / n));
  for (let i = n; i >= 0; i--) c.lineTo(P0[i * 2], P0[i * 2 + 1] + lerp(1.5, .25, i / n));
  c.fill();
  c.fillStyle = shipTn(WSM_WHITE); c.fillRect(P0[0], P0[1] - 1.55, 5 * dir, 3.1);
  if (cpx * 3 >= 3) { c.fillStyle = shipTn(WSM_GEORGE); c.fillRect(P0[0], P0[1] - .4, 5 * dir, .8); c.fillRect(P0[0] + 2.1 * dir, P0[1] - 1.55, .8 * dir, 3.1); }
}
const WS_FLAG = new Float32Array(15), WS_PEN = new Float32Array(22);
// The anchor cable: riding (1) from the hawse to the water at (-168, 0); heaving in, it shortens to up and down;
// at 0 the anchor hangs catted at the cathead.
function wsCable(c, w, px) {
  const k = clamp(w.cable, 0, 1), H = GEO.SHIP_PTS.HAWSE;
  if (k > .02) {
    const wx = lerp(-143, -168, k);
    c.strokeStyle = shipTn(WSM_RIG); c.lineWidth = Math.max(1.1, .8 * px); c.lineCap = 'round'; c.beginPath();
    c.moveTo(H.x - .8, H.y + .6); c.quadraticCurveTo(lerp(-142, -158, k), lerp(-6, -3, k), wx, .4); c.stroke();
    return;
  }
  // catted: the anchor hangs from the cathead by its ring, the stock across the top, the crown and flukes below
  c.strokeStyle = shipTn(WSM_BLACK); c.lineWidth = Math.max(.9, px); c.lineCap = 'round'; c.beginPath();
  c.moveTo(-145.6, -45); c.lineTo(-145.6, -43.2); c.moveTo(-145.6, -42.8); c.lineTo(-145.2, -28.4);
  c.moveTo(-149.4, -27.6); c.quadraticCurveTo(-145.2, -25.6, -141.2, -28.8); c.stroke();
  c.lineWidth = Math.max(1.2, px * 1.3); c.beginPath(); c.moveTo(-149.2, -41.6); c.lineTo(-142, -41.6); c.stroke();
  c.fillStyle = shipTn(WSM_BLACK); c.beginPath(); c.moveTo(-149.8, -27.6); c.lineTo(-150.4, -29.6); c.lineTo(-148.4, -28.2); c.moveTo(-140.6, -28.9); c.lineTo(-140.4, -31); c.lineTo(-142, -29.2); c.fill();
}
// The recall gun (N10): the port opens for 2 s (the inside of the raised lid red, the muzzle out) and a 6 px flash
// shows for 80 ms. Its smoke is five particles made by shipsUpdate.
function wsGun(c, w) {
  const g = w.gun.t; if (!(g >= 0) || g >= 2) return;
  const G = GEO.SHIP_PTS.GUN, y0 = -25.5 + wsOff(G.x), op = shipSmooth01(g / .12) * (1 - shipSmooth01((g - 1.7) / .3));
  c.fillStyle = '#0d0d0d'; c.fillRect(G.x - 2.5, y0, 5, 4.5);
  c.fillStyle = shipTn(WSM_PORT_RED); c.beginPath(); c.moveTo(G.x - 2.5, y0); c.lineTo(G.x + 2.5, y0); c.lineTo(G.x + 2.5 + op * .8, y0 - 4.4 * op); c.lineTo(G.x - 2.5 + op * .8, y0 - 4.4 * op); c.fill();
  c.fillStyle = '#111111'; c.fillRect(G.x - 1.4, y0 + 1.1, 2.8, 2.4);
  if (g < .08) {
    const a = 1 - g / .08 * .6, r = 5;
    c.globalAlpha *= a; c.fillStyle = '#ffe27a'; c.beginPath();
    for (let i = 0; i < 10; i++) { const an = i / 10 * Math.PI * 2, rr2 = i % 2 ? r * .45 : r * (1 + hash(i) * .4); c.lineTo(G.x + Math.cos(an) * rr2, y0 + 2.2 + Math.sin(an) * rr2 * .8); }
    c.fill(); c.fillStyle = '#fff8dc'; c.beginPath(); c.arc(G.x, y0 + 2.2, r * .42, 0, Math.PI * 2); c.fill();
    c.globalAlpha /= a;
  }
}
// Deck figures (z >= 2): seamen along the rail and marines on the quarterdeck, shown head and shoulders above the
// nettings; they haul while boats are hoisted out. Through the crew atlas (contracts B.4.2), 9.4 ship units tall.
const WS_DECK = [[-126, 0, 2], [-117, 0, 5], [-104, 0, 1], [-72, 0, 3], [-58, 0, 6], [-44, 0, 0], [-27, 0, 4], [-12, 0, 7], [28, 0, 2], [46, 0, 5], [70, 1, 1], [80, 1, 3], [90, 1, 6], [100, 0, 0]];
function wsDeck(c, w, t, hb, n) {
  const hoisting = w.hoist && w.hoist.length > 0;
  for (let i = 0; i < n && i < WS_DECK.length; i++) {
    const d = WS_DECK[i], x = d[0], type = d[1] ? 'marine' : 'seaman', haul = hoisting && !d[1] && x > -80 && x < 0;
    const pose = haul ? 'haul' : 'stand', fr = haul ? Math.floor(t * 3 + d[2]) & 7 : Math.floor(t * .35 + d[2] * 1.7) & 7;
    drawFigureSprite(c, figureSprite(type, pose, fr, d[2], haul ? 'side' : 'front', hb), x, wsRail(x) + 5.2, 9.4, 1, d[2] & 1 ? 1 : -1);
  }
}
// Men aloft (N11): up to 24 on the yards, as aloft grows.
const WS_ALOFT = [];
for (let k = 0; k < 24; k++) { const yi = [1, 0, 2][k % 3], mi = [1, 0, 2][Math.floor(k / 3) % 3], side = (Math.floor(k / 9) % 2 ? 1 : -1) * (.3 + (k % 4) * .17); WS_ALOFT.push({mi, yi, side}); }
function wsAloft(c, w, t, hb) {
  const n = Math.round(clamp(w.aloft, 0, 1) * 24);
  for (let k = 0; k < n; k++) {
    const a = WS_ALOFT[k], m = WS_MASTS[a.mi]; if (a.mi === 2 && a.yi === 0) continue;
    const x = m.x - WS_YX[a.yi] + a.side * m.yd[a.yi * 2 + 1], y = m.yd[a.yi * 2] + 4.2;
    drawFigureSprite(c, figureSprite('seaman', 'aloft', (Math.floor(t * 2) + k) & 7, k & 7, 'side', hb), x, y, 9.4, 1, a.side < 0 ? -1 : 1);
  }
}
// The officer (N7) at GEO.SHIP_PTS.OFFICER, 10 ship units tall: .5 at the rail, 1 with the spyglass raised. Live
// (drawFigure) in the close-ups, from the crew atlas otherwise.
const WS_OFF = {type: 'lieutenant', x: 0, y: 0, h: 10, face: 1, view: 'side', pose: 'stand', ph: 0, seed: 2, alpha: 1, hold: null};
function wsOfficer(c, P, t, w, live, hb) {
  const o = clamp(w.officer, 0, 1); if (o <= 0) return;
  const O = GEO.SHIP_PTS.OFFICER, k = shipSmooth01((o - .5) / .5), a = Math.min(1, o / .25);
  if (live) {
    const f = WS_OFF; f.x = O.x; f.y = O.y; f.pose = k > 0 ? 'spyglass' : 'stand'; f.ph = k; f.hold = k > 0 ? 'spyglass' : null; f.alpha = a;
    drawFigure(c, P, t, f);
  } else drawFigureSprite(c, figureSprite('lieutenant', k > 0 ? 'spyglass' : 'stand', Math.round(k * 7), 2, 'side', hb), O.x, O.y, 10, a, 1);
}
// Bow wave and wake while she moves (vx world px/s; − = moving left, bow first).
function wsWake(c, w, px) {
  const v = Math.abs(w.vx || 0); if (v < .5) return;
  const k = Math.min(1, v / 25), fwd = (w.vx || 0) < 0;
  c.fillStyle = shipTn(WSM_FOAM); c.globalAlpha *= .85; c.beginPath();
  if (fwd) { c.moveTo(-146.5, -1.5); c.quadraticCurveTo(-152 - 8 * k, -2.5 - 3 * k, -160 - 14 * k, 1.2); c.quadraticCurveTo(-150, 2.6, -120, 1.6); c.lineTo(-120, .6); c.quadraticCurveTo(-140, .8, -146.5, -1.5); }
  else { c.moveTo(128, -1); c.quadraticCurveTo(140 + 6 * k, -2, 150 + 10 * k, 1); c.lineTo(120, 1.4); c.closePath(); }
  c.fill();
  c.strokeStyle = shipTn(WSM_FOAM); c.lineWidth = Math.max(.6, .9 * px); c.globalAlpha *= .6; c.beginPath();
  if (fwd) { c.moveTo(-110, 1.4); c.lineTo(60, 1.8); c.moveTo(90, 1.6); c.quadraticCurveTo(140, 2.4, 170 + 60 * k, 3.5 + 2 * k); }
  c.stroke(); c.globalAlpha = 1;
}
// Boats being hoisted out (N4), art-spec 1.8's phases of ph: 0-.2 on the booms; .2-.45 lifted on the yard tackles;
// .45-.65 swung out over the side (×1.08) and along to her lane; .65-.9 lowered to the water (world y = SHIP.y + 6,
// where boatXY puts a boat at p 0); .9-1 men climb down the side and file in. A cutter comes down from the quarter
// davits. back: draw the stages still inboard (behind the bulwark), else those outboard.
const WS_HB = {kind: 'barge', st: 'demo', fear: 0, shiver: 0, row: 0, sync: 1, crewF: 0, oars: false, ensign: false, seed: 0, rock: 0, speed: 0, phase: 0, hats: 0, marines: 2, gunCrew: 2, lieutenant: true, cox: true, small: false};
function wsHoist(c, P, t, w, back, hb, px) {
  const sc = w.scale || .62;
  for (const h of w.hoist) {
    const ph = clamp(h.ph, 0, 1), cut = h.kind === 'cutter', km = h.kind === 'launch' ? 1.35 : cut ? 100 / 130 : 1;
    const L1 = 130 * .32 * km / sc, L0 = L1 / 1.08, lx = (SHIP.x + ((h.lane | 0) - 1) * 46 - w.x) / sc, wy = (SHIP.y + 6 - w.y) / sc;
    let x, y, L, inb;
    if (cut) {
      const D = GEO.SHIP_PTS.DAVIT; inb = false;
      x = lerp(D.x - 6, lx, shipSmooth01((ph - .4) / .5)); y = lerp(D.y - 4, wy, shipSmooth01((ph - .25) / .65)); L = lerp(L0, L1, shipSmooth01(ph / .5));
    } else {
      const bx = GEO.SHIP_PTS.BOOMS.x - 10, by = GEO.SHIP_PTS.BOOMS.y, up = shipSmooth01((ph - .2) / .25), sw = shipSmooth01((ph - .45) / .2), dn = shipSmooth01((ph - .65) / .25);
      inb = ph < .45; x = lerp(bx, lx, sw); y = by - 10 * up + (wy - by + 10) * dn; L = lerp(L0, L1, sw);
    }
    if (inb !== back) continue;
    if (!cut && ph >= .2 && ph < .9 && !back) {   // the yard tackles
      c.strokeStyle = shipTn(WSM_RIG); c.lineWidth = Math.max(.5, .6 * px); c.globalAlpha = .8; c.beginPath();
      const F = GEO.SHIP_PTS.FORE_YARDARM, M = GEO.SHIP_PTS.MAIN_YARDARM;
      c.moveTo(F.x, F.y); c.lineTo(x - L * .36, y - L * .07); c.moveTo(M.x, M.y); c.lineTo(x + L * .36, y - L * .07); c.stroke(); c.globalAlpha = 1;
    }
    if (cut && ph < .9 && !back) { const D = GEO.SHIP_PTS.DAVIT; c.strokeStyle = shipTn(WSM_RIG); c.lineWidth = Math.max(.5, .6 * px); c.beginPath(); c.moveTo(D.x - 9, D.y - 6); c.lineTo(x - L * .3, y - L * .07); c.moveTo(D.x + 2, D.y - 6); c.lineTo(x + L * .3, y - L * .07); c.stroke(); }
    const B = WS_HB; B.kind = h.kind || 'barge'; B.seed = (h.id | 0) & 7; B.crewF = ph < .2 ? 0 : ph < .9 ? .15 : lerp(.15, 1, (ph - .9) / .1);
    B.marines = B.kind === 'cutter' ? 0 : 2; B.lieutenant = ph >= .95; B.cox = ph >= .2;
    boatPaint(c, P, t, x, y, L, -90, .24, B, px * sc / sc);
    if (ph >= .9 && !back) {   // men climbing down the side
      const k = (ph - .9) / .1;
      for (let i = 0; i < 3; i++) { const f = clamp(k * 1.6 - i * .3, 0, 1); if (f <= 0 || f >= 1) continue; drawFigureSprite(c, figureSprite(i === 2 && !cut ? 'marine' : 'seaman', 'climb', Math.floor(t * 4 + i) & 7, i, 'back', hb), x + 4 + i * 3, lerp(wsRail(x) + 3, y - 2, f), 9.4, 1, 1); }
    }
  }
}
// The warship (contract B.2). Cached hull and rig sprites (zoom buckets 1 and 2.6) up to zoom 2.7, drawn live above;
// sails, flags, cable, gun, boats being hoisted out and figures are live on top. reflect: a reduced pass for the
// reflection source (no figures, a fixed light state).
function drawWarship(c, P, t, w = S.warship, reflect) {
  if (!w.visible || w.alpha <= 0) return;
  const z = reflect ? reflect.z : shipZoom(c), sc = w.scale || .62, ze = z * sc / .62, live = !reflect && ze > 2.7;
  const det = live ? 2 : ze > 1.35 ? 1 : 0, zb = det === 0 ? 1 : 2.6, hb = ze > 1.8 ? 2.6 : 1;
  const mx = reflect ? reflect.st : clamp(S.mix, 0, 3), res = deviceScale() * zb * .62, px = 1 / (deviceScale() * z * sc);
  const q = shipQ; shipSetMix(mx);
  c.save(); if (w.alpha < 1) c.globalAlpha *= w.alpha;
  let ox = w.x, oy = w.y;
  if (!live && !w.heel && !reflect && Math.abs(z - zb) < .002 && Math.abs(sc - .62) < 1e-6 && shipSnap(c, w.x + WS_RBOX.x * sc, w.y + WS_RBOX.y * sc)) { ox += SHIP_SNAP.x; oy += SHIP_SNAP.y; }
  c.translate(ox, oy); if (w.heel) c.rotate(w.heel * Math.PI / 180); c.scale(sc, sc);
  const sail = clamp(w.sail, 0, 1), furled = sail <= 0;
  if (live || !wsLayer(c, furled ? 'rigF' : 'rigB', det, mx, res)) { c.save(); wsPaintRig(c, live ? 2 : det, 1 / px, furled); c.restore(); }
  if (!furled) wsSails(c, w, t, det, px);
  if (w.hoist && w.hoist.length) wsHoist(c, P, t, w, true, hb, px);
  if (!reflect && ze >= 2) wsDeck(c, w, t, hb, ze >= 2.6 ? 14 : 11);
  if (!reflect) wsOfficer(c, P, t, w, live, hb);
  if (live || !wsLayer(c, 'hull', det, mx, res)) { c.save(); wsPaintHull(c, live ? 2 : det, 1 / px); c.restore(); }
  wsCable(c, w, px);
  wsGun(c, w);
  if (!reflect && w.aloft > 0) wsAloft(c, w, t, hb);
  wsFlags(c, w, t, 1 / px);
  if (w.hoist && w.hoist.length) wsHoist(c, P, t, w, false, hb, px);
  wsWake(c, w, px);
  if (!reflect && mx > 1.6 && mx < 2) {   // dusk: the upper bundles hold a pink light until mix 2.0 (art-spec 2.4)
    c.globalAlpha *= (2 - mx) / .4 * .55; c.fillStyle = '#f0b0a0'; c.beginPath();
    for (const m of WS_MASTS) for (let i = 1; i < 3; i++) { const x = m.x - WS_YX[i], y = m.yd[i * 2] - WS_BY[i], hl = m.yd[i * 2 + 1] - 2.5; c.rect(x - hl, y - WS_BT[i] * .95, hl * 2, .9); }
    c.rect(9, -258.6, 30, 1.2);
    c.fill();
  }
  c.restore();
  shipQ = q;
}

// The reflection (contract B.2; art-spec 1.8, Q2; controls-perf R7). The lower 60 world px of the ship are drawn into
// a bounded source canvas (refreshed when the look changes, and at 15 Hz while live parts move), darkened and tinted
// toward the sea; the reflection canvas is rebuilt from it in 2-device-px strips with smooth sub-pixel sine offsets,
// a share of the strips each frame so that every strip is redrawn at 15 Hz; one blit puts it under her waterline.
const reflCv = document.createElement('canvas'); reflCv.width = 2; reflCv.height = 2;
const reflCx = reflCv.getContext('2d');
const wsReflSrc = document.createElement('canvas'); wsReflSrc.width = 2; wsReflSrc.height = 2;
const wsReflSrcCx = wsReflSrc.getContext('2d');
const WS_REFL = {t: -1, ts: -9, st: -1, sail: -1, scale: 0, z: 0, ds: 0, heel: 0, hoist: 0, cable: -1, alpha: -1, x0: 0, n: 0, sh: 2, cur: 0, rw: 0, rh: 0, tint: '', tq: -1, R: {z: 1, st: 0}};
const WS_REFL_DEPTH = 60, WS_REFL_X0 = -270, WS_REFL_X1 = 176;
function drawWarshipReflection(c, P, t, w = S.warship) {
  if (!w.visible || w.alpha <= 0) return;
  const z = shipZoom(c), ds = deviceScale(), k = ds * z, sc = w.scale || .62;
  const rw = Math.max(2, Math.ceil((WS_REFL_X1 - WS_REFL_X0) * sc * k)), rh = Math.max(2, Math.ceil(WS_REFL_DEPTH * k));
  const st = Math.round(clamp(S.mix, 0, 3)), sail = clamp(w.sail, 0, 1), hoist = w.hoist ? w.hoist.length : 0;
  const moving = sail > 0 || hoist > 0 || Math.abs(w.vx || 0) > .5 || (w.gun && w.gun.t >= 0 && w.gun.t < 2) || (z * sc / .62 > 1.35);
  let full = false;
  if (rw !== WS_REFL.rw || rh !== WS_REFL.rh) { reflCv.width = wsReflSrc.width = rw; reflCv.height = wsReflSrc.height = rh; WS_REFL.rw = rw; WS_REFL.rh = rh; full = true; }
  const tq = Math.round(clamp(S.mix, 0, 3) * 16);
  if (full || st !== WS_REFL.st || sail !== WS_REFL.sail || sc !== WS_REFL.scale || z !== WS_REFL.z || ds !== WS_REFL.ds || (w.heel || 0) !== WS_REFL.heel || hoist !== WS_REFL.hoist || w.cable !== WS_REFL.cable || tq !== WS_REFL.tq || (moving && t - WS_REFL.ts >= 1 / 15) || t < WS_REFL.ts) {
    WS_REFL.st = st; WS_REFL.sail = sail; WS_REFL.scale = sc; WS_REFL.z = z; WS_REFL.ds = ds; WS_REFL.heel = w.heel || 0; WS_REFL.hoist = hoist; WS_REFL.cable = w.cable; WS_REFL.ts = t; WS_REFL.tq = tq;
    // the source: the ship from her waterline up REFL_DEPTH world px, at alpha 1, then darkened ×.75 and tinted to the sea
    const g = wsReflSrcCx; g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; g.clearRect(0, 0, rw, rh);
    g.setTransform(k, 0, 0, k, -(w.x + WS_REFL_X0 * sc) * k, -(w.y - WS_REFL_DEPTH) * k);
    const R = WS_REFL.R; R.z = z; R.st = st;
    const a = w.alpha; w.alpha = 1; drawWarship(g, P, t, w, R); w.alpha = a;
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-atop';
    g.globalAlpha = .38; g.fillStyle = P.seaFar || '#5a93b0'; g.fillRect(0, 0, rw, rh);
    g.globalAlpha = .25; g.fillStyle = '#000000'; g.fillRect(0, 0, rw, rh);
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
    full = true;
  }
  // the wavy strips: n of them, a share refreshed each frame so each is redrawn at 15 Hz
  const sh = Math.max(2, rh / 40), n = Math.ceil(rh / sh);
  if (n !== WS_REFL.n || sh !== WS_REFL.sh) { WS_REFL.n = n; WS_REFL.sh = sh; full = true; }
  let m = full || t < WS_REFL.t ? n : Math.min(n, Math.max(1, Math.ceil(n * (t - WS_REFL.t) * 15)));
  WS_REFL.t = t;
  const g = reflCx; g.setTransform(1, 0, 0, 1, 0, 0);
  for (; m > 0; m--) {
    const i = WS_REFL.cur; WS_REFL.cur = (WS_REFL.cur + 1) % n;
    const y = i * sh, d = (i + .5) * sh / k, fade = 1 - d / WS_REFL_DEPTH;
    const dx = (Math.sin(d * .38 + t * 2.1 + Math.sin(t * .63 + d * .09) * 1.4) * (.5 + d * .07) + Math.sin(d * 1.3 - t * 3.1) * .3) * k;
    g.clearRect(0, y, rw, sh + 1);
    if (fade <= 0) continue;
    g.globalAlpha = .5 * Math.pow(fade, 1.3) * (.74 + .26 * Math.sin(d * 1.9 + t * 1.7));
    const sy = rh - y - sh; g.drawImage(wsReflSrc, 0, Math.max(0, sy), rw, Math.min(sh, rh - Math.max(0, sy)), dx, y, rw, Math.min(sh, rh - Math.max(0, sy)));
  }
  g.globalAlpha = 1;
  c.save(); if (w.alpha < 1) c.globalAlpha *= w.alpha;
  c.drawImage(reflCv, 0, 0, rw, rh, w.x + WS_REFL_X0 * sc, w.y + .3, rw / k, rh / k);
  c.restore();
}

// Per-step hook (contract B.2), every mode: the recall gun's clock and its smoke, and the boats' own animation clocks
// (the drawn yaw, swung through side-on within .8 s, and the stroke phase). Never moves the ship or touches S.boats.
const WS_GUNSEEN = {o: null, t: -1}, WS_PT = {x: 0, y: 0};
function shipsUpdate(dt) {
  const w = S.warship, g = w.gun;
  if (g.t >= 0) {
    if ((g !== WS_GUNSEEN.o || g.t < WS_GUNSEEN.t) && g.t < .5) wsGunSmoke(w);
    WS_GUNSEEN.o = g; g.t += dt; WS_GUNSEEN.t = g.t;
  }
  for (const b of S.boats) boatTick(b, dt);
}
// Five overlapping puffs at the open port, drifting right with the wind and up (N10; art-spec 1.13, H14, H16).
function wsGunSmoke(w) {
  const G = GEO.SHIP_PTS.GUN, dir = S.wind && S.wind.x < 0 ? -1 : 1, sp = S.wind ? .5 + S.wind.speed * 1.25 : 1;
  shipToWorld(w, G.x, G.y - 2, WS_PT);
  for (let i = 0; i < 5; i++) S.parts.push({type: 'smoke', x: WS_PT.x + (i - 2) * 1.6 * w.scale / .62, y: WS_PT.y + (hash(i + 3) - .5) * 2, vx: dir * (6 * sp + i * .5), vy: -2 - hash(i + 9) * 1.2, life: 4, max: 4, size: 3 + i * .45, grow: 2.75, c: '#f2efe8'});
}

// ------------------------------------------------------------------------------------------------------ the boats
// Boat units are fractions of the hull length L (art-spec 1.9). Each kind's hull is 7 stations from stern (−.5) to
// bow (+.5): u, gunwale half-beam, sheer height above the water, waterline half-beam.
const BOAT_KINDS = {
  barge: {u: [-.5, -.4, -.25, 0, .25, .4, .5], g: [.058, .08, .092, .095, .086, .056, .004], h: [.075, .062, .054, .05, .055, .068, .09], wl: [.03, .062, .082, .086, .074, .036, 0], rows: 10, banked: 1},
  launch: {u: [-.5, -.4, -.25, 0, .25, .4, .5], g: [.072, .096, .11, .114, .104, .07, .006], h: [.086, .072, .064, .06, .065, .08, .1], wl: [.04, .074, .098, .103, .089, .045, 0], rows: 16, banked: 2},
  cutter: {u: [-.5, -.4, -.25, 0, .25, .4, .5], g: [.07, .094, .11, .114, .1, .064, .005], h: [.08, .068, .06, .056, .062, .075, .094], wl: [.038, .072, .096, .1, .086, .04, 0], rows: 6, banked: 2}};
// Hull length L in world px at the boat's current scale (art-spec 1.9: barge 130 at boatScale 1, launch ×1.35, cutter 100).
function boatLen(b) { return boatScale(b) * (b.kind === 'launch' || b.boss ? 175.5 : b.kind === 'cutter' ? 100 : 130); }
// The boat's yaw in degrees (contract B.2; art-spec 1.9): 0 = bow toward the viewer, +90 = bow to screen right, ±180 =
// stern toward the viewer. Pure. Rowing in, |yaw| 25-60 toward the lane, from the path's direction; leaving the ship
// (p < .08) she turns from side-on (−90: parallel to the warship, bow left like hers); fleeing, |yaw| 120-155 (the
// stern quarter, rowing back toward the ship). A posed story boat keeps its own yaw. drawBoat swings the drawn yaw
// to a new value through side-on within .8 s.
function boatYaw(b) {
  if (b.wx != null && b.yaw != null) return b.yaw;
  const lane = clamp(b.lane | 0, 0, LANES.length - 1), p = clamp(b.p || 0, 0, 1);
  const dx = LANES[lane] - 10 - SHIP.x - (lane - 1) * 46, dy = (BEACH - 10 - SHIP.y) * 1.27 * Math.pow(Math.max(p, .02), .15);
  const a0 = Math.atan2(dx, dy) * 180 / Math.PI, sg = a0 >= 0 ? 1 : -1, a = sg * clamp(Math.abs(a0), 25, 60);
  if (b.st === 'flee' || b.st === 'turn') return -sg * clamp(180 - Math.abs(a) * 1.1, 120, 155);
  if (b.st === 'landed' || p >= .08) return a;
  return lerp(-90, a, shipSmooth01(p / .08));
}
// Per-boat animation clocks, kept by W1 (never on the boat): the drawn yaw and the stroke phase.
const BOAT_CLK = new WeakMap();
function boatTargetYaw(b) { return b.wx != null ? (b.yaw != null ? b.yaw : -90) : (b.yaw || boatYaw(b)); }
function boatTick(b, dt) {
  let k = BOAT_CLK.get(b);
  if (!k) { k = {yaw: boatTargetYaw(b), ph: ((b.ph || 0) * .618) % 1}; BOAT_CLK.set(b, k); }
  const tgt = boatTargetYaw(b);
  if (b.wx != null) k.yaw = tgt;
  else {
    let d = shipWrap180(tgt - k.yaw);
    if (Math.abs(k.yaw) < 90 && Math.abs(tgt) > 90 && d * (k.yaw || -1) < 0) d += d > 0 ? -360 : 360;   // through side-on
    const step = 300 * dt; k.yaw = Math.abs(d) <= step ? tgt : shipWrap180(k.yaw + Math.sign(d) * step);
  }
  const row = b.row != null ? b.row : 1, fleeing = b.st === 'flee' || b.st === 'turn';
  if (row > 0 && b.st !== 'landed') k.ph = (k.ph + dt / 2.3 * (fleeing ? 1.25 : 1 + (b.fear || 0) * .15)) % 1;
}
// The boat view drawn by boatPaint (one reused object, filled from the boat by drawBoat).
const BOAT_V = {kind: 'barge', st: 'row', fear: 0, shiver: 0, row: 1, sync: 1, crewF: 1, oars: true, ensign: true, seed: 0, rock: 0, speed: 1, phase: 0, hats: 0, marines: 2, gunCrew: 2, lieutenant: true, cox: true, small: false};
const BOAT_P = new Float32Array(96), BOAT_Y = {s: 0, c: 1, kd: .25, L: 1, x: 0, y: 0, t: 0.5};
function boatPt(i, u, v, w) { BOAT_P[i * 2] = BOAT_Y.x + (u * BOAT_Y.s - v * BOAT_Y.c) * BOAT_Y.L; BOAT_P[i * 2 + 1] = BOAT_Y.y + ((u * BOAT_Y.c + v * BOAT_Y.s) * BOAT_Y.kd - w) * BOAT_Y.L; }
function boatStation(K, u) {   // gunwale half-beam, sheer, waterline half-beam at u, interpolated; into BOAT_S
  const U = K.u; let i = 0; while (i < U.length - 2 && u > U[i + 1]) i++;
  const f = clamp((u - U[i]) / (U[i + 1] - U[i]), 0, 1); BOAT_S.g = lerp(K.g[i], K.g[i + 1], f); BOAT_S.h = lerp(K.h[i], K.h[i + 1], f); BOAT_S.wl = lerp(K.wl[i], K.wl[i + 1], f); return BOAT_S;
}
const BOAT_S = {g: 0, h: 0, wl: 0};
// Crew layouts (boat units, u from stern to bow): rowers face the stern; lieutenant, coxswain and marines face the bow.
// type, u, v (− = port), pose role: 'row' | 'cox' | 'lt' | 'mar' | 'mid' | 'gun'.
const BOAT_CREW = {barge: [], launch: [], cutter: []};
for (let k = 0; k < 10; k++) BOAT_CREW.barge.push({type: 'seaman', u: .27 - k * .058, v: k % 2 ? .024 : -.024, role: 'row', oar: k % 2 ? -1 : 1});
BOAT_CREW.barge.push({type: 'cox', u: -.42, v: 0, role: 'cox'}, {type: 'lieutenant', u: -.335, v: .018, role: 'lt'}, {type: 'marine', u: .36, v: -.028, role: 'mar'}, {type: 'marine', u: .41, v: .026, role: 'mar'}, {type: 'marine', u: .315, v: .03, role: 'mar'}, {type: 'marine', u: .45, v: -.012, role: 'mar'});
for (let k = 0; k < 8; k++) for (const s of [-1, 1]) BOAT_CREW.launch.push({type: 'seaman', u: .2 - k * .062, v: s * .046, role: 'row', oar: s});
BOAT_CREW.launch.push({type: 'cox', u: -.43, v: 0, role: 'cox'}, {type: 'lieutenant', u: -.36, v: .02, role: 'lt'}, {type: 'seaman', u: .29, v: .045, role: 'gun'}, {type: 'seaman', u: .29, v: -.045, role: 'gun'}, {type: 'marine', u: -.29, v: -.05, role: 'mar'}, {type: 'marine', u: -.29, v: .05, role: 'mar'}, {type: 'marine', u: -.25, v: .052, role: 'mar'}, {type: 'marine', u: -.25, v: -.052, role: 'mar'});
for (let k = 0; k < 3; k++) for (const s of [-1, 1]) BOAT_CREW.cutter.push({type: 'seaman', u: .2 - k * .13, v: s * .045, role: 'row', oar: s});
BOAT_CREW.cutter.push({type: 'cox', u: -.42, v: 0, role: 'cox'}, {type: 'midshipman', u: -.33, v: .02, role: 'mid'});
const BOAT_CREW_ORDER = new Int16Array(32), BOAT_CREW_D = new Float32Array(32);
// Oar stroke at phase f (0..1; art-spec 1.9, 26 a minute): catch, drive with the blade buried, finish, feathered
// recovery 0.05 L up. Writes the sweep angle (deg, + = blade toward the bow) and the blade height into BOAT_OAR.
const BOAT_OAR = {th: 0.5, wb: 0.5, feather: 0.5, f: 0.5};
function boatOarAt(f) {
  if (f < .45) { BOAT_OAR.th = 38 - 66 * shipSmooth01(f / .45); BOAT_OAR.wb = f < .05 ? lerp(.02, -.008, f / .05) : -.008; BOAT_OAR.feather = 0; }
  else if (f < .53) { BOAT_OAR.th = -28; BOAT_OAR.wb = lerp(-.008, .046, (f - .45) / .08); BOAT_OAR.feather = (f - .45) / .08; }
  else { BOAT_OAR.th = -28 + 66 * shipSmooth01((f - .53) / .47); BOAT_OAR.wb = f > .93 ? lerp(.046, .02, (f - .93) / .07) : .046; BOAT_OAR.feather = f > .95 ? 1 - (f - .95) / .05 : 1; }
}
// Draw one boat: waterline center (x, y), hull length L (current units), yaw, depth factor kd, view V. px: current
// units per device px. Back to front: water shadow and wake, far oars, outer far side, interior, thwarts, crew, near
// side, near oars, splashes and bow wave, ensign. A boat under 85 screen px long (V.small) is drawn with fewer passes
// and a simple crew in four fills (art-spec 5.1's budget); larger ones in full, the crew through the atlas.
let BOAT_PX = 1;
function boatLw(q) { return Math.max(q * BOAT_Y.L, .7 * BOAT_PX); }
// Hull bands for boatSide, (w0, w1, f0, f1) each: 0 the whole side, 1 the turn of the bilge in shadow.
const BOAT_BANDS = new Float64Array([1, 0, 1, 0, .4, 0, .4, 0]);
function boatSide(c, K, sgn, band) {   // a band along one side: from (w0 · beam, f0 · sheer) to (w1, f1) of each station
  const U = K.u, n = U.length, w0 = BOAT_BANDS[band * 4], w1 = BOAT_BANDS[band * 4 + 1], f0 = BOAT_BANDS[band * 4 + 2], f1 = BOAT_BANDS[band * 4 + 3];
  for (let i = 0; i < n; i++) { boatPt(0, U[i], sgn * lerp(K.wl[i], K.g[i], w0), K.h[i] * f0); i ? c.lineTo(BOAT_P[0], BOAT_P[1]) : c.moveTo(BOAT_P[0], BOAT_P[1]); }
  for (let i = n - 1; i >= 0; i--) { boatPt(0, U[i], sgn * lerp(K.wl[i], K.g[i], w1), K.h[i] * f1); c.lineTo(BOAT_P[0], BOAT_P[1]); }
}
const BOAT_STRAKE_F = [.52, .7];
// One boat: waterline center (x, y), hull length L (current units), yaw, depth factor kd, view V. px: current units
// per device px. Back to front: water shadow and wake, far oars, outer far side, interior, thwarts, crew, near side,
// pale strake, gunwale, the launch's carronade, near oars, bow wave, ensign. The parts take the projection from BOAT_Y
// (and the clock BOAT_Y.t, the pixel size BOAT_PX) so that no numbers are passed between them (allocation-free in play).
function boatPaint(c, P, t, x, y, L, yaw, kd, V, px) {
  const K = BOAT_KINDS[V.kind] || BOAT_KINDS.barge, a = yaw * Math.PI / 180;
  BOAT_Y.s = Math.sin(a); BOAT_Y.c = Math.cos(a); BOAT_Y.kd = kd; BOAT_Y.L = L; BOAT_Y.x = x; BOAT_Y.y = y; BOAT_Y.t = t; BOAT_PX = px;
  const near = BOAT_Y.s >= 0 ? 1 : -1, devL = L / px, small = V.small = devL / view.dpr < 85;
  const fleeView = BOAT_Y.c < -.45, sideView = Math.abs(BOAT_Y.c) <= .45;
  if (V.rock) { c.save(); c.translate(x, y); c.rotate(V.rock); c.translate(-x, -y); }
  boatShadow(c, K, near);
  if (V.speed > .02) boatWake(c, V);
  if (V.oars) boatOars(c, K, V, -near);   // the far side's oars, behind the hull
  boatInside(c, K, V, near);
  boatCrewMask(V);   // the crew, far to near
  if (small) boatMiniCrew(c, t, K, V, L, near); else boatCrew(c, P, t, K, V, L, px, near, devL, fleeView, sideView);
  boatNear(c, K, V, near);
  if (V.kind === 'launch') boatGun(c, V);
  if (V.oars) boatOars(c, K, V, near);
  if (V.speed > .02) boatBowWave(c, V);
  if (V.ensign) boatEnsign(c, K, V);
  if (V.rock) c.restore();
}
// water shadow: the near side's silhouette flipped, squashed ×.5, broken by ripples (art-spec 1.9)
function boatShadow(c, K, near) {
  const U = K.u, n = U.length, L = BOAT_Y.L, t = BOAT_Y.t;
  c.fillStyle = shipTn(BTM_SHADOW); c.globalAlpha = .25 * (c.globalAlpha); c.beginPath();
  for (let i = 0; i < n; i++) { boatPt(0, U[i], near * K.wl[i], 0); i ? c.lineTo(BOAT_P[0], BOAT_P[1]) : c.moveTo(BOAT_P[0], BOAT_P[1]); }
  for (let i = n - 1; i >= 0; i--) { boatPt(0, U[i], near * K.g[i], -K.h[i] * .5); c.lineTo(BOAT_P[0] + Math.sin(i * 2.1 + t * 2) * .012 * L, BOAT_P[1] + (i % 2) * .008 * L); }
  c.fill(); c.globalAlpha /= .25;
}
// wake: two faint lines spreading from her quarters and a few broken dashes in her track, with the speed
function boatWake(c, V) {
  const sp = V.speed, wa = .3 * sp, t = BOAT_Y.t;
  c.strokeStyle = shipTn(BTM_FOAM); c.lineWidth = boatLw(.0035 + .0025 * sp); c.globalAlpha *= wa; c.beginPath();
  for (let sd = -1; sd <= 1; sd += 2) {
    boatPt(0, -.46, sd * .035, 0); boatPt(1, -.6, sd * .08, 0); boatPt(2, -.5 - .3 * sp, sd * (.1 + .05 * sp), 0);
    c.moveTo(BOAT_P[0], BOAT_P[1]); c.quadraticCurveTo(BOAT_P[2], BOAT_P[3], BOAT_P[4], BOAT_P[5]);
  }
  if (!V.small) for (let i = 0; i < 3; i++) { const u0 = -.56 - i * .09 * (.6 + sp), j = Math.sin(t * 2.2 + i * 1.7) * .012; boatPt(0, u0, j - .014, 0); boatPt(1, u0 - .045, j + .012, 0); c.moveTo(BOAT_P[0], BOAT_P[1]); c.lineTo(BOAT_P[2], BOAT_P[3]); }
  c.stroke(); c.globalAlpha /= wa;
}
// the far side's outer planking (shows when she is end-on), the bottom boards, the inside of the far side, thwarts
function boatInside(c, K, V, near) {
  const U = K.u, n = U.length, small = V.small;
  if (!small) { c.fillStyle = shipTn(BTM_TOP_D); c.beginPath(); boatSide(c, K, -near, 0); c.fill(); }
  c.fillStyle = shipTn(BTM_FLOOR); c.beginPath();
  for (let i = 0; i < n; i++) { boatPt(0, U[i], near * K.g[i], K.h[i]); i ? c.lineTo(BOAT_P[0], BOAT_P[1]) : c.moveTo(BOAT_P[0], BOAT_P[1]); }
  for (let i = n - 1; i >= 0; i--) { boatPt(0, U[i], -near * K.g[i], K.h[i]); c.lineTo(BOAT_P[0], BOAT_P[1]); }
  c.fill();
  if (small) return;
  c.fillStyle = shipTn(BTM_IN); c.beginPath();
  for (let i = 0; i < n; i++) { boatPt(0, U[i], -near * K.g[i], K.h[i]); i ? c.lineTo(BOAT_P[0], BOAT_P[1]) : c.moveTo(BOAT_P[0], BOAT_P[1]); }
  for (let i = n - 1; i >= 0; i--) { boatPt(0, U[i], -near * K.g[i] * .82, K.h[i] - .05); c.lineTo(BOAT_P[0], BOAT_P[1]); }
  c.fill();
  c.strokeStyle = shipTn(BTM_GUNW); c.lineWidth = boatLw(.008); c.lineJoin = 'round'; c.beginPath();
  for (let i = 0; i < n; i++) { boatPt(0, U[i], -near * K.g[i], K.h[i]); i ? c.lineTo(BOAT_P[0], BOAT_P[1]) : c.moveTo(BOAT_P[0], BOAT_P[1]); }
  c.stroke();
  c.strokeStyle = shipTn(BTM_THW); c.lineWidth = boatLw(.02 * Math.max(BOAT_Y.kd, .3)); c.beginPath();
  const nt = K.banked === 2 ? K.rows / 2 : K.rows;
  for (let k = 0; k < nt; k++) { const u = K.banked === 2 ? (V.kind === 'launch' ? .2 - k * .062 : .2 - k * .13) - .012 : .27 - k * .058 - .012; boatStation(K, u); boatPt(0, u, -BOAT_S.g * .92, BOAT_S.h - .012); boatPt(1, u, BOAT_S.g * .92, BOAT_S.h - .012); c.moveTo(BOAT_P[0], BOAT_P[1]); c.lineTo(BOAT_P[2], BOAT_P[3]); }
  c.stroke();
}
// the near side: topsides with the turn of the bilge in shadow, the strakes' seams, the pale sheer strake, the
// gunwale; the transom when the stern is toward us
function boatNear(c, K, V, near) {
  const U = K.u, n = U.length, L = BOAT_Y.L, px = BOAT_PX;
  c.fillStyle = shipTn(BTM_TOP); c.beginPath(); boatSide(c, K, near, 0); c.fill();
  if (!V.small) {
    c.fillStyle = shipTn(BTM_TOP_D); c.beginPath(); boatSide(c, K, near, 1); c.fill();
    if (L / px > 110) {
      c.strokeStyle = shipTn(BTM_TOP_D); c.lineWidth = Math.max(.0025 * L, .5 * px); c.beginPath();
      for (let j = 0; j < 2; j++) { const f = BOAT_STRAKE_F[j]; for (let i = 1; i < n - 1; i++) { boatPt(0, U[i], near * lerp(K.wl[i], K.g[i], f), K.h[i] * f); i > 1 ? c.lineTo(BOAT_P[0], BOAT_P[1]) : c.moveTo(BOAT_P[0], BOAT_P[1]); } }
      c.stroke();
    }
  }
  const stern = BOAT_Y.c < -.05;
  if (stern) {   // transom
    c.fillStyle = shipTn(BTM_TOP_D); c.beginPath(); boatPt(0, -.5, -K.g[0], K.h[0]); boatPt(1, -.5, K.g[0], K.h[0]); boatPt(2, -.47, K.wl[0], .012); boatPt(3, -.47, -K.wl[0], .012);
    c.moveTo(BOAT_P[0], BOAT_P[1]); c.lineTo(BOAT_P[2], BOAT_P[3]); c.lineTo(BOAT_P[4], BOAT_P[5]); c.lineTo(BOAT_P[6], BOAT_P[7]); c.fill();
  }
  c.fillStyle = shipTn(BTM_STRAKE); c.beginPath();
  for (let i = 0; i < n; i++) { boatPt(0, U[i], near * K.g[i] * 1.002, K.h[i] - .006); i ? c.lineTo(BOAT_P[0], BOAT_P[1]) : c.moveTo(BOAT_P[0], BOAT_P[1]); }
  for (let i = n - 1; i >= 0; i--) { boatPt(0, U[i], near * (K.g[i] * .985), K.h[i] - .02); c.lineTo(BOAT_P[0], BOAT_P[1]); }
  if (stern) { boatPt(0, -.5, -K.g[0], K.h[0] - .006); boatPt(1, -.5, K.g[0], K.h[0] - .006); boatPt(2, -.499, K.g[0] * .98, K.h[0] - .02); boatPt(3, -.499, -K.g[0] * .98, K.h[0] - .02); c.moveTo(BOAT_P[0], BOAT_P[1]); c.lineTo(BOAT_P[2], BOAT_P[3]); c.lineTo(BOAT_P[4], BOAT_P[5]); c.lineTo(BOAT_P[6], BOAT_P[7]); c.closePath(); }
  c.fill();
  c.strokeStyle = shipTn(BTM_GUNW); c.lineWidth = boatLw(.009); c.lineJoin = 'round'; c.beginPath();
  for (let i = 0; i < n; i++) { boatPt(0, U[i], near * K.g[i], K.h[i]); i ? c.lineTo(BOAT_P[0], BOAT_P[1]) : c.moveTo(BOAT_P[0], BOAT_P[1]); }
  if (stern) { boatPt(1, -.5, -K.g[0], K.h[0]); c.lineTo(BOAT_P[2], BOAT_P[3]); }
  c.stroke();
}
// the launch's carronade on its slide in the bow, pointing forward (it never fires)
function boatGun(c, V) {
  const L = BOAT_Y.L, small = V.small;
  boatPt(0, .37, 0, .07); boatPt(1, .47, 0, .072); boatPt(2, .36, 0, .085); boatPt(3, .5, 0, .086);
  if (!small) { c.strokeStyle = shipTn(BTM_SLIDE); c.lineWidth = boatLw(.03); c.beginPath(); c.moveTo(BOAT_P[0], BOAT_P[1]); c.lineTo(BOAT_P[2], BOAT_P[3]); c.stroke(); }
  c.strokeStyle = shipTn(BTM_GUN); c.lineWidth = boatLw(.034); c.lineCap = 'round'; c.beginPath(); c.moveTo(BOAT_P[4], BOAT_P[5]); c.lineTo(BOAT_P[6], BOAT_P[7]); c.stroke();
  if (!small) { c.strokeStyle = shipTn(BTM_GUN_L); c.lineWidth = boatLw(.009); c.beginPath(); c.moveTo(BOAT_P[4], BOAT_P[5] - .012 * L); c.lineTo(BOAT_P[6], BOAT_P[7] - .012 * L); c.stroke(); }
}
// bow wave
function boatBowWave(c, V) {
  const L = BOAT_Y.L, sp = V.speed;
  c.fillStyle = shipTn(BTM_FOAM); c.globalAlpha *= .8; c.beginPath();
  boatPt(0, .5, 0, 0); boatPt(1, .36, .075, -.004); boatPt(2, .36, -.075, -.004); boatPt(3, .56 + .05 * sp, 0, .01);
  c.moveTo(BOAT_P[2], BOAT_P[3]); c.quadraticCurveTo(BOAT_P[6], BOAT_P[7], BOAT_P[2] * .3 + BOAT_P[0] * .7, BOAT_P[3] * .3 + BOAT_P[1] * .7 - .006 * L);
  c.quadraticCurveTo(BOAT_P[6], BOAT_P[7] + .01 * L * sp, BOAT_P[2], BOAT_P[3]);
  c.moveTo(BOAT_P[4], BOAT_P[5]); c.quadraticCurveTo(BOAT_P[6], BOAT_P[7], BOAT_P[4] * .3 + BOAT_P[0] * .7, BOAT_P[5] * .3 + BOAT_P[1] * .7 - .006 * L);
  c.quadraticCurveTo(BOAT_P[6], BOAT_P[7] + .01 * L * sp, BOAT_P[4], BOAT_P[5]);
  c.fill(); c.globalAlpha /= .8;
}
// a small Red Ensign on the stern staff, streaming to screen right
function boatEnsign(c, K, V) {
  const L = BOAT_Y.L, px = BOAT_PX, small = V.small;
  boatPt(0, -.5, 0, K.h[0]); boatPt(1, -.52, 0, K.h[0] + .1);
  if (!small) { c.strokeStyle = shipTn(BTM_RIG); c.lineWidth = boatLw(.005); c.beginPath(); c.moveTo(BOAT_P[0], BOAT_P[1]); c.lineTo(BOAT_P[2], BOAT_P[3]); c.stroke(); }
  const fx = BOAT_P[2], fy = BOAT_P[3], fw = .062 * L * (S.wind && S.wind.x < 0 ? -1 : 1), fh = .031 * L, wv = Math.sin(BOAT_Y.t * 4.4 + V.seed) * .006 * L;
  c.fillStyle = shipTn(WSM_RED); c.beginPath(); c.moveTo(fx, fy); c.quadraticCurveTo(fx + fw * .5, fy + wv, fx + fw, fy + wv * 1.6 + .003 * L); c.lineTo(fx + fw, fy + fh + wv * 1.6 + .003 * L); c.quadraticCurveTo(fx + fw * .5, fy + fh + wv, fx, fy + fh);
  if (small) { c.moveTo(BOAT_P[0], BOAT_P[1]); c.lineTo(BOAT_P[0] + .004 * L, BOAT_P[1]); c.lineTo(fx + .004 * L, fy); c.lineTo(fx, fy); }   // the staff, in the same fill
  c.fill();
  c.fillStyle = shipTn(WSM_BLUE); c.fillRect(fx, fy, fw * .45, fh * .5);
  if (Math.abs(fw) / px > 14) { c.fillStyle = shipTn(WSM_WHITE); c.fillRect(fx, fy + fh * .19, fw * .45, fh * .12); c.fillRect(fx + fw * .19, fy, fw * .07, fh * .5); }
}
// Which crew members show (BOAT_CREW_ON[k]): the marines up to crew.marines, the lieutenant and coxswain if aboard, the
// launch's gun crew up to crew.gun, and while a hoisted boat fills up only a share (crewF) of the rest.
const BOAT_CREW_ON = new Uint8Array(32);
function boatCrewMask(V) {
  const crew = BOAT_CREW[V.kind] || BOAT_CREW.barge; let mar = 0, gun = 0;
  for (let k = 0; k < crew.length; k++) {
    const m = crew[k]; let on = 1;
    if (m.role === 'mar') on = mar++ < V.marines ? 1 : 0;
    else if (m.role === 'gun') on = gun++ < V.gunCrew ? 1 : 0;
    else if (m.role === 'lt' || m.role === 'mid') on = V.lieutenant ? 1 : 0;
    else if (m.role === 'cox') on = V.cox ? 1 : 0;
    if (on && V.crewF < 1 && hash(k * 3.1 + 1) > V.crewF) on = 0;
    BOAT_CREW_ON[k] = on;
  }
}
// The crew of a small boat in four fills: blue jackets, scarlet coats, faces, hats. Rowers sway with the stroke; a
// man whose hat has blown off (bit k of V.hats) shows his hair.
function boatMiniCrew(c, t, K, V, L, near) {
  const crew = BOAT_CREW[V.kind] || BOAT_CREW.barge, scared = V.fear > .55 && V.shiver > .15;
  const bs = BOAT_Y.s, bc = BOAT_Y.c, kd = BOAT_Y.kd, x0 = BOAT_Y.x, y0 = BOAT_Y.y;
  for (let pass = 0; pass < 4; pass++) {
    c.fillStyle = shipTn(pass === 0 ? BTM_SLOPS : pass === 1 ? WSM_RED : pass === 2 ? BTM_SKIN : BTM_HAT); c.beginPath();
    for (let k = 0; k < crew.length; k++) {
      if (!BOAT_CREW_ON[k]) continue;
      const m = crew[k], row = m.role === 'row', farRow = row && m.v * near < 0, stand = m.role === 'cox' || m.role === 'lt' || m.role === 'mid';
      if (farRow && pass < 2) continue;
      if (pass === 3 && (V.hats >> k) & 1) continue;
      if ((pass === 0 && m.role === 'mar') || (pass === 1 && m.role !== 'mar')) continue;
      const duck = scared && (m.role === 'mar' || (row && k % 3 === 0)), lean = row && V.row > 0 ? -Math.cos(V.phase * Math.PI * 2) * .014 : 0;
      const top = stand ? .155 : duck ? .07 : .1, hw = .015 * L, u = m.u, v = m.v, ua = u + lean;
      // boatPt written out (no numbers passed in calls): the seat (u, v, .035) and the head (u + lean, v, top)
      const sx = Math.fround(x0 + (u * bs - v * bc) * L), sy = Math.fround(y0 + ((u * bc + v * bs) * kd - .035) * L), hx = Math.fround(x0 + (ua * bs - v * bc) * L);
      if (pass < 2) { const hy = Math.fround(y0 + ((ua * bc + v * bs) * kd - top) * L); c.moveTo(sx - hw, sy); c.lineTo(hx - hw * .8, hy + hw * .4); c.quadraticCurveTo(hx, hy - hw * .3, hx + hw * .8, hy + hw * .4); c.lineTo(sx + hw, sy); c.closePath(); }
      else { const r = (pass === 2 ? .0125 : .014) * L, hy = Math.fround(y0 + ((ua * bc + v * bs) * kd - (top + .017)) * L) - (pass === 3 ? .009 * L : 0); c.moveTo(hx + r, hy); if (pass === 2) c.arc(hx, hy, r, 0, Math.PI * 2); else c.ellipse(hx, hy, r, r * .5, 0, Math.PI, Math.PI * 2); }
    }
    c.fill();
  }
}
// One side's oars, once per draw, into BOAT_OP (BOAT_OPN floats per rower, projected): the handle, the end of the loom (where it
// enters the water, or the blade root while the blade is out), the blade tip, the splash point at the catch, the drip
// point off the feathered blade, the swirl point, the stroke phase, and 1 while the blade is out. Returns the count.
const BOAT_OPN = 14, BOAT_OP = new Float32Array(24 * BOAT_OPN);
function boatOarPrep(K, V, sd) {
  const crew = BOAT_CREW[V.kind] || BOAT_CREW.barge, row = V.row, bs = BOAT_Y.s, bc = BOAT_Y.c, kd = BOAT_Y.kd, L = BOAT_Y.L, x0 = BOAT_Y.x, y0 = BOAT_Y.y; let n = 0;
  // the projection of boatPt, written out: x = x0 + (u·s − v·c)·L, y = y0 + ((u·c + v·s)·kd − w)·L
  for (let k = 0; k < crew.length; k++) {
    const m = crew[k]; if (m.role !== 'row' || m.oar !== sd) continue;
    boatOarFor(V, m, k, row); const f = BOAT_OAR.f, o = n * BOAT_OPN; boatStation(K, m.u + .012);
    const ut = m.u + .012, vt = sd * BOAT_S.g, wt = BOAT_S.h + .008, r = BOAT_OAR.th * Math.PI / 180, ss = Math.sin(r), cs = Math.cos(r), wb = BOAT_OAR.wb;
    let u = ut - .12 * ss, v = vt - sd * .12 * cs, w = wt + .03;                       // handle
    BOAT_OP[o] = x0 + (u * bs - v * bc) * L; BOAT_OP[o + 1] = y0 + ((u * bc + v * bs) * kd - w) * L;
    u = ut + .35 * ss; v = vt + sd * .35 * cs;                                           // blade tip
    BOAT_OP[o + 4] = x0 + (u * bs - v * bc) * L; BOAT_OP[o + 5] = y0 + ((u * bc + v * bs) * kd - wb) * L;
    if (wb < 0) {   // in the water: the loom runs down to where it enters
      const e = wt / (wt - wb) * .34; u = ut + e * ss; v = vt + sd * e * cs;
      BOAT_OP[o + 2] = x0 + (u * bs - v * bc) * L; BOAT_OP[o + 3] = y0 + (u * bc + v * bs) * kd * L; BOAT_OP[o + 13] = 0;
    } else {        // out: to the blade root
      u = ut + .27 * ss; v = vt + sd * .27 * cs; w = wt + (wb - wt) * (.27 / .34);
      BOAT_OP[o + 2] = x0 + (u * bs - v * bc) * L; BOAT_OP[o + 3] = y0 + ((u * bc + v * bs) * kd - w) * L; BOAT_OP[o + 13] = 1;
    }
    u = ut + .31 * ss; v = vt + sd * .31 * cs;                                           // the splash at the catch
    BOAT_OP[o + 6] = x0 + (u * bs - v * bc) * L; BOAT_OP[o + 7] = y0 + (u * bc + v * bs) * kd * L;
    const d = ((f - .56) / .34 * 2.5) % 1; u = ut + .3 * ss; v = vt + sd * .3 * cs;       // drips, and the swirl
    BOAT_OP[o + 8] = x0 + (u * bs - v * bc) * L; BOAT_OP[o + 9] = y0 + ((u * bc + v * bs) * kd - (wb * (1 - d) - .004)) * L;
    BOAT_OP[o + 10] = BOAT_OP[o + 8]; BOAT_OP[o + 11] = y0 + (u * bc + v * bs) * kd * L;
    BOAT_OP[o + 12] = f; n++;
  }
  return n;
}
// The oars of one side (sd ±1 = starboard/port), in a real stroke: catch, drive, finish, feathered recovery, all in
// time (b.sync spreads the phases when frightened), with splashes at the catch, swirls and drips.
function boatOars(c, K, V, sd) {
  const n = boatOarPrep(K, V, sd), L = BOAT_Y.L, px = BOAT_PX, far = sd !== (BOAT_Y.s >= 0 ? 1 : -1), oc = far ? BTM_OAR_D : BTM_OAR;
  c.strokeStyle = shipTn(oc); c.lineWidth = Math.max(.0065 * L, (far ? .55 : .7) * px); c.lineCap = 'round'; c.beginPath();
  let blades = 0;
  for (let i = 0, o = 0; i < n; i++, o += BOAT_OPN) { c.moveTo(BOAT_OP[o], BOAT_OP[o + 1]); c.lineTo(BOAT_OP[o + 2], BOAT_OP[o + 3]); blades += BOAT_OP[o + 13]; }
  c.stroke();
  if (blades && !V.small) {   // the blades out of the water: feathered flat on the recovery
    c.strokeStyle = shipTn(oc); c.lineCap = 'butt'; c.beginPath();
    for (let i = 0, o = 0; i < n; i++, o += BOAT_OPN) if (BOAT_OP[o + 13]) { c.moveTo(BOAT_OP[o + 2], BOAT_OP[o + 3]); c.lineTo(BOAT_OP[o + 4], BOAT_OP[o + 5]); }
    c.lineWidth = Math.max(.014 * L * Math.max(BOAT_Y.kd, .25) * 3, .8 * px); c.stroke();
  }
  // splashes at the catch, swirls while the blades pull, drips off the feathered blades
  if (V.row > 0) {
    c.fillStyle = shipTn(BTM_FOAM); c.beginPath();
    for (let i = 0, o = 0; i < n; i++, o += BOAT_OPN) {
      const f = BOAT_OP[o + 12];
      if (f < .09) { const s = (1 - f / .09) * .014 * L + .5 * px, x = BOAT_OP[o + 6], y = BOAT_OP[o + 7]; c.moveTo(x + s, y - s * .5); c.ellipse(x, y - s * .5, s, s * .7, 0, 0, Math.PI * 2); }
      else if (f > .56 && f < .9) { const s = .0022 * L + .25 * px, x = BOAT_OP[o + 8], y = BOAT_OP[o + 9]; c.moveTo(x + s, y); c.arc(x, y, s, 0, Math.PI * 2); }
    }
    c.fill();
    if (V.small) return;
    c.strokeStyle = shipTn(BTM_SWIRL); c.lineWidth = Math.max(.004 * L, .5 * px); c.globalAlpha *= .6; c.beginPath();
    for (let i = 0, o = 0; i < n; i++, o += BOAT_OPN) {
      const f = BOAT_OP[o + 12]; if (f < .05 || f > .7) continue;
      const s = .016 * L * (.5 + f), x = BOAT_OP[o + 10], y = BOAT_OP[o + 11];
      c.moveTo(x + s, y); c.ellipse(x, y, s, s * BOAT_Y.kd * 1.4, 0, 0, Math.PI * 2);
    }
    c.stroke(); c.globalAlpha /= .6;
  }
}
// This oar's phase (sync spreads them) into BOAT_OAR (BOAT_OAR.f the phase). Stopped (row 0): level, blades just clear.
function boatOarFor(V, m, k, row) {
  if (row <= 0) { BOAT_OAR.th = 0; BOAT_OAR.wb = .02; BOAT_OAR.feather = 1; BOAT_OAR.f = .5; return; }
  const f = ((V.phase + (1 - V.sync) * (hash(k * 7.3 + V.seed) - .5) * .5) % 1 + 1) % 1;
  boatOarAt(f); BOAT_OAR.f = f;
}
// The crew through the crew atlas (contracts B.4.1-B.4.2): standing 0.20·L; rowers and the far side's men are drawn
// far to near; the rowers on the far side show heads only (art-spec 1.9). Muskets are drawn here while the atlas is
// a stub (no canvas); W3's marine sprites carry their own.
function boatCrew(c, P, t, K, V, L, px, near, devL, fleeView, sideView) {
  const crew = BOAT_CREW[V.kind] || BOAT_CREW.barge, h = .2 * L, hb = devL > 150 ? 2.6 : 1;
  let n = 0;
  for (let k = 0; k < crew.length; k++) {
    if (!BOAT_CREW_ON[k]) continue;
    const m = crew[k];
    boatPt(0, m.u, m.v, 0); BOAT_CREW_D[n] = (m.u * BOAT_Y.c + m.v * BOAT_Y.s); BOAT_CREW_ORDER[n++] = k;
  }
  for (let i = 1; i < n; i++) { const o = BOAT_CREW_ORDER[i], d = BOAT_CREW_D[i]; let j = i - 1; while (j >= 0 && BOAT_CREW_D[j] > d) { BOAT_CREW_ORDER[j + 1] = BOAT_CREW_ORDER[j]; BOAT_CREW_D[j + 1] = BOAT_CREW_D[j]; j--; } BOAT_CREW_ORDER[j + 1] = o; BOAT_CREW_D[j + 1] = d; }
  // heads of the far-side rowers, in one pass
  c.fillStyle = shipTn(BTM_SKIN); c.beginPath();
  for (let i = 0; i < n; i++) { const m = crew[BOAT_CREW_ORDER[i]]; if (m.role !== 'row' || m.v * near >= 0) continue; boatPt(0, m.u, m.v, .12); const r = .015 * L; c.moveTo(BOAT_P[0] + r, BOAT_P[1]); c.arc(BOAT_P[0], BOAT_P[1], r, 0, Math.PI * 2); }
  c.fill();
  c.fillStyle = shipTn(BTM_HAT); c.beginPath();
  for (let i = 0; i < n; i++) { const m = crew[BOAT_CREW_ORDER[i]]; if (m.role !== 'row' || m.v * near >= 0) continue; if ((V.hats >> BOAT_CREW_ORDER[i]) & 1) continue; boatPt(0, m.u, m.v, .131); const r = .017 * L; c.moveTo(BOAT_P[0] + r, BOAT_P[1]); c.ellipse(BOAT_P[0], BOAT_P[1], r, r * .5, 0, Math.PI, Math.PI * 2); }
  c.fill();
  const scared = V.fear > .55 && V.shiver > .15;
  for (let i = 0; i < n; i++) {
    const k = BOAT_CREW_ORDER[i], m = crew[k];
    if (m.role === 'row' && m.v * near < 0) continue;
    const towardBow = m.role !== 'row';
    // facing: bow-facers look the way she heads; rowers face the stern
    let view, face = 1;
    if (sideView) { view = 'side'; face = (towardBow ? 1 : -1) * (BOAT_Y.s >= 0 ? 1 : -1); }
    else view = (BOAT_Y.c > 0) === towardBow ? 'front' : 'back';
    let pose, fr = 0;
    if (m.role === 'row') { if (V.row > 0 && V.oars) { boatOarFor(V, m, k, V.row); pose = 'row'; fr = Math.floor(BOAT_OAR.f * 8) & 7; } else pose = 'sit'; if (scared && k % 3 === 0) pose = 'duck'; }
    else if (m.role === 'cox') pose = 'steer';
    else if (m.role === 'lt') pose = V.st === 'row' && V.speed > .3 && V.fear < .6 ? 'point' : 'stand';
    else if (m.role === 'mid') pose = 'stand';
    else if (m.role === 'mar') pose = scared ? 'duck' : 'sit';
    else pose = 'sit';
    boatPt(0, m.u, m.v, -.015);
    boatStation(K, m.u); boatPt(1, m.u, near * BOAT_S.wl, .006); if (BOAT_P[1] > BOAT_P[3]) BOAT_P[1] = BOAT_P[3];   // feet never below the near side
    const spr = figureSprite(m.type, pose, fr, (k + V.seed) & 7, view, hb);
    drawFigureSprite(c, spr, BOAT_P[0], BOAT_P[1], h, 1, face);
    if (m.role === 'mar' && !spr.cv && pose !== 'duck') {   // musket upright with its bayonet (stub atlas only)
      boatPt(1, m.u + .01, m.v + .012, .05); boatPt(2, m.u + .012, m.v + .012, .19); boatPt(3, m.u + .012, m.v + .012, .225);
      c.strokeStyle = shipTn(BTM_MUSK); c.lineWidth = Math.max(.007 * L, .6 * px); c.beginPath(); c.moveTo(BOAT_P[2], BOAT_P[3]); c.lineTo(BOAT_P[4], BOAT_P[5]); c.stroke();
      c.strokeStyle = shipTn(BTM_STEEL); c.lineWidth = Math.max(.003 * L, .45 * px); c.beginPath(); c.moveTo(BOAT_P[4], BOAT_P[5]); c.lineTo(BOAT_P[6], BOAT_P[7]); c.stroke();
    }
  }
}
// One boat (contract B.2), gameplay or story: boatXY, boatScale and boatLen place and size it; the look comes from
// kind, st, fear, yaw (the drawn yaw from boatTick, swung through side-on), row, sync, crew, hats, alpha. b.tow
// draws a tow line from her stern to that world point; rowing gameplay boats show the fear bar (as before).
const BOAT_FONT = [];
function drawBoat(c, P, t, b) {
  const al = b.alpha != null ? b.alpha : 1; if (al <= 0) return;
  const q = boatXY(b), s = boatScale(b), L = boatLen(b), kind = b.kind || (b.boss ? 'launch' : 'barge');
  const p = b.wx != null ? clamp((s - .32) / .88, 0, 1) : clamp(b.p || 0, 0, 1), kd = .22 + .1 * p;
  const clk = BOAT_CLK.get(b), yaw = shipWrap180(b.wx != null ? (b.yaw != null ? b.yaw : -90) : clk ? clk.yaw : boatTargetYaw(b));
  const st = b.st || 'row', row = b.row != null ? b.row : 1, fear = b.fear || 0;
  const V = BOAT_V; V.kind = kind; V.st = st; V.fear = fear; V.row = st === 'landed' ? 0 : row; V.sync = b.sync != null ? b.sync : 1;
  V.oars = true; V.ensign = kind !== 'cutter'; V.seed = Math.floor((b.ph || 0) * 10) & 7; V.hats = b.hats || 0; V.shiver = b.shiver || 0;
  V.phase = clk ? clk.ph : (t / 2.3 + (b.ph || 0) * .618) % 1; V.crewF = 1; V.lieutenant = !b.crew || b.crew.lieutenant !== false; V.cox = !b.crew || b.crew.cox !== false;
  V.marines = b.crew && b.crew.marines != null ? b.crew.marines : kind === 'cutter' ? 0 : 2; V.gunCrew = b.crew && b.crew.gun != null ? b.crew.gun : 2;
  V.speed = st === 'landed' ? 0 : row * (st === 'flee' || st === 'turn' ? 1 : st === 'row' || st === 'demo' ? .8 : .5);
  V.rock = (fear > .3 ? Math.sin(t * 2.6 + (b.ph || 0)) * 3 * Math.PI / 180 * fear : 0) + (V.shiver > 0 ? Math.sin(t * 31) * .012 * Math.min(1, V.shiver * 2) : 0);
  const shx = V.shiver > 0 || fear > .6 ? Math.sin(t * 50) * 1.2 * s * Math.min(1, V.shiver * 2 + (fear > .6 ? .3 : 0)) : 0;
  const px = 1 / (deviceScale() * shipZoom(c)), q2 = shipQ; shipSetMix(clamp(S.mix, 0, 3));
  c.save(); if (al < 1) c.globalAlpha *= al;
  if (b.tow) {
    const a = yaw * Math.PI / 180; BOAT_Y.s = Math.sin(a); BOAT_Y.c = Math.cos(a); BOAT_Y.kd = kd; BOAT_Y.L = L; BOAT_Y.x = q.x; BOAT_Y.y = q.y; boatPt(0, -.5, 0, .06);
    c.strokeStyle = shipTn(BTM_RIG); c.lineWidth = Math.max(.008 * L, .8 * px); c.lineCap = 'round'; c.beginPath(); c.moveTo(BOAT_P[0], BOAT_P[1]);
    c.quadraticCurveTo((BOAT_P[0] + b.tow.x) / 2, Math.max(BOAT_P[1], b.tow.y) + .04 * L, b.tow.x, b.tow.y); c.stroke();
  }
  boatPaint(c, P, t, q.x + shx, q.y, L, yaw, kd, V, px);
  c.restore();
  shipQ = q2;
  // the fear bar, as before, above the boat
  if (st === 'row' && fear > .02) {
    const big = b.boss || kind === 'launch', bw = 70 * Math.max(.6, s), bx = q.x - bw / 2, by = q.y - .34 * L - 12;
    c.fillStyle = 'rgba(20,16,12,.55)'; rr(c, bx - 2, by - 2, bw + 4, 9, 4); c.fill();
    c.fillStyle = big ? '#e8c050' : fear > .7 ? '#ffe07a' : '#f4e7c6'; rr(c, bx, by, bw * Math.min(1, fear), 5, 2.5); c.fill();
    if (fear > .7) { const fs = Math.round(22 * Math.max(.7, s)); c.fillStyle = '#ffe07a'; c.font = BOAT_FONT[fs] || (BOAT_FONT[fs] = fs + 'px "IM Fell English SC", Georgia'); c.textAlign = 'center'; c.fillText('!', q.x, by - 6 + Math.sin(t * 10) * 2); }
  }
}

// ------------------------------------------------------------------------------------------- the harbor vessels
// Sloops, schooners and Chebacco boats of Scituate in 1814 (art-spec 1.10, bible 6.2), riding bow-left to the north
// wind, sails furled on their booms, black topsides with a thin stripe, no masthead flags. Units: world px at scale 1,
// x from the hull's center (bow at −x), y up from the waterline (negative). Each kind: hull half-length, sheer at the
// bow, lowest and stern, masts [x, height, rake], booms [x0, x1, y], bowsprit end (or null).
const HV_KINDS = {
  sloop: {hl: 50, bowH: 13.5, midH: 9.5, sternH: 11.5, midX: 8, stem: [-50, -44], stern: [48, 44], masts: [[-16, 105, .03]], booms: [[-15, 56, -15.5]], gaffs: [[-15, 36, -21]], sprit: [-84, -21], stripe: 'w'},
  schooner: {hl: 59, bowH: 15, midH: 10.5, sternH: 13, midX: 12, stem: [-59, -52], stern: [57, 52], masts: [[-22, 98, .07], [14, 108, .075]], booms: [[-21, 10, -16.5], [15, 66, -17.5]], gaffs: [[-21, 2, -22], [15, 50, -23.5]], sprit: [-96, -23], stripe: 'o'},
  chebacco: {hl: 40, bowH: 12, midH: 9, sternH: 15, midX: -2, stem: [-40, -37], stern: [40, 33], masts: [[-22, 60, .05], [12, 66, .06]], booms: [[-21, 2, -14.5], [13, 38, -15.5]], gaffs: [[-21, -3, -19.5], [13, 30, -20.5]], sprit: null, stripe: 'o', pink: true}};
const HV_BOX = {x: -104, y: -114, w: 184, h: 126};
// sheer (deck edge) height at x for kind K, as a negative y
function hvSheer(K, x) {
  if (x <= K.midX) { const f = (x - K.midX) / (-K.hl - K.midX); return -(K.midH + (K.bowH - K.midH) * f * f); }
  const f = (x - K.midX) / (K.hl - K.midX); return -(K.midH + (K.sternH - K.midH) * Math.pow(Math.min(1, f), K.pink ? 2.6 : 2));
}
function hvHullPath(g, K) {
  g.beginPath(); g.moveTo(K.stem[1], 0);
  g.quadraticCurveTo(K.stem[0] + 1.5, -K.bowH * .45, K.stem[0], -K.bowH);
  for (let x = K.stem[0] + 6; x < K.stern[0]; x += 6) g.lineTo(x, hvSheer(K, x));
  if (K.pink) { g.lineTo(K.stern[0] - 2, hvSheer(K, K.stern[0] - 2)); g.quadraticCurveTo(K.stern[0] + 1.5, -K.sternH - 1, K.stern[0] + 1, -K.sternH + 1.5); g.quadraticCurveTo(K.stern[0] - 2, -K.sternH * .4, K.stern[1], 0); }
  else { g.lineTo(K.stern[0], -K.sternH); g.lineTo(K.stern[0] + .8, -K.sternH + 1.2); g.lineTo(K.stern[1], 0); }
  g.closePath();
}
// One vessel into g at the origin (sprite or live). stage 0 intact, 1 charred with masts standing, 2 charred and the
// masts down; fall 0..1 eases a falling mast (live only). det 0/1/2 adds detail.
function hvPaint(g, K, stage, det, px, fall) {
  const thin = Math.max(.45, .7 * px), charred = stage > 0;
  // water shadow under the hull (the sea darkens a little under her: art-spec 1.10 and 2.5)
  g.fillStyle = shipTn(BTM_SHADOW); g.globalAlpha = .2; g.beginPath(); g.moveTo(K.stem[1] - 2, .5);
  for (let x = K.stem[1]; x <= K.stern[1] + 2; x += 6) g.lineTo(x, -hvSheer(K, x) * .45 + Math.sin(x * .5) * .6);
  g.lineTo(K.stern[1] + 3, .5); g.closePath(); g.fill(); g.globalAlpha = 1;
  // masts, booms, gaffs, furled sails, rigging (behind the hull's near side)
  const masts = K.masts;
  for (let i = 0; i < masts.length; i++) {
    const m = masts[i], down = stage === 2 ? 1 : fall || 0;
    if (down >= 1 && i === masts.length - 1) continue;   // the main mast lies across the hull (drawn after)
    let top = m[1];
    if (charred && down >= 1) top = i === 0 ? m[1] * .42 : m[1] * .3;   // broken stumps
    const bx = m[0], by = hvSheer(K, bx) + 1, tx = bx + top * m[2], ty = -top, w0 = top > 70 ? 2.8 : 2.4;
    g.fillStyle = shipTn(charred ? HVM_CHAR : HVM_MAST_D); g.beginPath(); g.moveTo(bx - w0 / 2, by); g.lineTo(tx - w0 * .3, ty); g.lineTo(tx + w0 * .3, ty); g.lineTo(bx + w0 / 2, by); g.fill();
    g.fillStyle = shipTn(charred ? HVM_CHAR_L : HVM_MAST); g.beginPath(); g.moveTo(bx, by); g.lineTo(tx, ty); g.lineTo(tx + w0 * .3, ty); g.lineTo(bx + w0 / 2, by); g.fill();
    if (!charred || down < 1) { g.fillStyle = shipTn(charred ? HVM_CHAR : HVM_HULL); g.fillRect(tx - 1.2, ty - 1.2, 2.4, 2); }
  }
  // standing rigging: forestay, shrouds, spring stay, topping lifts
  if (stage < 2 && !fall) {
    g.strokeStyle = shipTn(HVM_RIG); g.lineWidth = thin; g.globalAlpha = charred ? .35 : .6; g.beginPath();
    const m0 = masts[0], t0x = m0[0] + m0[1] * m0[2] * .94, t0y = -m0[1] * .94;
    if (K.sprit) { g.moveTo(t0x, t0y); g.lineTo(K.sprit[0] + 3, K.sprit[1] + 1); } else { g.moveTo(t0x, t0y); g.lineTo(K.stem[0] + 1.5, -K.bowH); }
    for (const m of masts) { const tx = m[0] + m[1] * m[2] * .8, ty = -m[1] * .8; g.moveTo(tx, ty); g.lineTo(m[0] - 5, hvSheer(K, m[0] - 5)); g.moveTo(tx, ty); g.lineTo(m[0] + 5, hvSheer(K, m[0] + 5)); }
    if (masts.length > 1) { const m1 = masts[1]; g.moveTo(t0x, t0y); g.lineTo(m1[0] + m1[1] * m1[2] * .96, -m1[1] * .96); }
    for (let i = 0; i < K.booms.length; i++) { const b = K.booms[i], m = masts[i]; g.moveTo(m[0] + m[1] * m[2] * .92, -m[1] * .92); g.lineTo(b[1] - 1, b[2]); }
    const ml = masts[masts.length - 1]; g.moveTo(ml[0] + ml[1] * ml[2] * .96, -ml[1] * .96); g.lineTo(K.stern[0] - 4, -K.sternH);
    g.stroke(); g.globalAlpha = 1;
  }
  // booms with the furled sails and lowered gaffs (charred: blackened remains)
  for (let i = 0; i < K.booms.length; i++) {
    const b = K.booms[i], gf = K.gaffs[i];
    if (stage === 2 && i === K.booms.length - 1) continue;
    g.fillStyle = shipTn(charred ? HVM_CHAR : HVM_MAST_D); g.fillRect(b[0], b[2], b[1] - b[0], 1.6);
    if (!charred) {
      g.fillStyle = shipTn(HVM_SAIL_D); g.beginPath(); hvBundle(g, b[0] + 1.5, b[1] - 3, b[2], 4.2); g.fill();
      g.fillStyle = shipTn(HVM_SAIL_M); g.beginPath(); hvBundle(g, b[0] + 1.5, b[1] - 3, b[2] - .9, 3.2); g.fill();
      g.fillStyle = shipTn(HVM_SAIL); g.beginPath(); hvBundle(g, b[0] + 2, b[1] - 4, b[2] - 2.4, 1.8); g.fill();
      if (det >= 1) { g.strokeStyle = shipTn(HVM_RIG); g.lineWidth = thin; g.globalAlpha = .55; g.beginPath(); for (let x = b[0] + 5; x < b[1] - 4; x += 6.5) { g.moveTo(x, b[2] - 4.3); g.lineTo(x + 1, b[2] + .3); } g.stroke(); g.globalAlpha = 1; }
    } else { g.fillStyle = shipTn(HVM_CHAR_L); g.beginPath(); for (let x = b[0] + 2; x < b[1] - 5; x += 5) g.rect(x, b[2] - 1.6 - hash(x) * 1.4, 2.4, 1.6 + hash(x) * 1.4); g.fill(); }
    g.fillStyle = shipTn(charred ? HVM_CHAR : HVM_MAST_D); g.fillRect(gf[0], gf[2] - (charred ? -2.2 : 0), gf[1] - gf[0], 1.3);
  }
  // the bowsprit with the jib furled along it
  if (K.sprit) {
    const sx = K.stem[0] + .5, sy = -K.bowH + .6;
    g.strokeStyle = shipTn(charred ? HVM_CHAR : HVM_MAST_D); g.lineWidth = 2.1; g.lineCap = 'round'; g.beginPath(); g.moveTo(sx + 4, sy + 1); g.lineTo(K.sprit[0], K.sprit[1]); g.stroke();
    if (!charred) { g.strokeStyle = shipTn(HVM_SAIL_M); g.lineWidth = 2.4; g.beginPath(); g.moveTo(sx - 4, sy - 1.6); g.lineTo(K.sprit[0] + 6, K.sprit[1] - 1.4); g.stroke(); }
  }
  // the hull: black topsides, the sky on the upper strake, the stripe, the rail; charred, the paint is gone
  g.fillStyle = shipTn(charred ? HVM_CHAR : HVM_HULL); hvHullPath(g, K); g.fill();
  g.save(); hvHullPath(g, K); g.clip();
  if (!charred) {
    g.fillStyle = shipTn(HVM_HULL_D); g.fillRect(-K.hl - 5, -3, 2 * K.hl + 10, 3.5);
    g.fillStyle = shipTn(HVM_HULL_SKY); g.beginPath(); g.moveTo(K.stem[0] - 2, -K.bowH + .6);
    for (let x = K.stem[0]; x <= K.stern[0] + 2; x += 6) g.lineTo(x, hvSheer(K, x) + .6);
    for (let x = K.stern[0] + 2; x >= K.stem[0] - 2; x -= 6) g.lineTo(x, hvSheer(K, x) + 3);
    g.fill();
    g.fillStyle = shipTn(K.stripe === 'w' ? HVM_WHITE : HVM_OCH); g.beginPath();
    for (let x = K.stem[0] - 2; x <= K.stern[0] + 2; x += 6) g.lineTo(x, hvSheer(K, x) + 3.4);
    for (let x = K.stern[0] + 2; x >= K.stem[0] - 2; x -= 6) g.lineTo(x, hvSheer(K, x) + 4.6);
    g.fill();
    if (det >= 1) { g.strokeStyle = shipTn(HVM_HULL_D); g.lineWidth = thin; g.globalAlpha = .6; g.beginPath(); for (const d of [6.5, 8.6]) { g.moveTo(K.stem[0], hvSheer(K, K.stem[0]) + d); for (let x = K.stem[0] + 6; x <= K.stern[0]; x += 6) g.lineTo(x, Math.min(-1, hvSheer(K, x) + d)); } g.stroke(); g.globalAlpha = 1; }
  } else {
    g.fillStyle = shipTn(HVM_CHAR_L); g.beginPath();
    for (let i = 0; i < 9; i++) { const x = -K.hl + 6 + i * K.hl * .22 + hash(i + 2) * 4; g.rect(x, hvSheer(K, x) + 1 + hash(i) * 4, 3 + hash(i + 5) * 5, .8); }
    g.fill();
  }
  g.restore();
  g.strokeStyle = shipTn(charred ? HVM_CHAR_L : HVM_RAIL); g.lineWidth = Math.max(.8, px); g.beginPath();
  for (let x = K.stem[0]; x <= K.stern[0] + .5; x += 6) { if (charred && hash(x * .7) > .62) { g.moveTo(x + 6, hvSheer(K, x + 6)); continue; } x === K.stem[0] ? g.moveTo(x, hvSheer(K, x)) : g.lineTo(x, hvSheer(K, x)); }
  g.stroke();
  if (det >= 1 && !charred) {   // a small cabin trunk aft and the tiller
    const cx0 = K.stern[0] - (K.pink ? 22 : 26); g.fillStyle = shipTn(HVM_WOOD); g.fillRect(cx0, hvSheer(K, cx0) - 2.2, 13, 2.4);
    g.strokeStyle = shipTn(HVM_WOOD); g.lineWidth = Math.max(.7, px); g.beginPath(); g.moveTo(K.stern[0] - 2, -K.sternH - .5); g.lineTo(K.stern[0] - 10, hvSheer(K, K.stern[0] - 10) - 1.6); g.stroke();
  }
  // fallen (stage 2) or falling main mast, lying across the hull toward the stern
  if (stage === 2 || fall > 0) {
    const m = masts[masts.length - 1], an = lerp(0, 1.36, stage === 2 ? 1 : shipSmooth01(fall)), L0 = m[1] * .78;
    const bx = m[0], by = hvSheer(K, bx) + 1, tx = bx + Math.sin(an) * L0, ty = by - Math.cos(an) * L0;
    g.strokeStyle = shipTn(HVM_CHAR); g.lineWidth = 2.4; g.lineCap = 'round'; g.beginPath(); g.moveTo(bx, by); g.lineTo(tx, ty); g.stroke();
    g.strokeStyle = shipTn(HVM_CHAR_L); g.lineWidth = .9; g.beginPath(); g.moveTo(bx + .6, by - .6); g.lineTo(tx + .6, ty - .6); g.stroke();
  }
}
function hvBundle(g, x0, x1, y, th) {
  g.moveTo(x0, y); g.quadraticCurveTo(x0 - 1.2, y - th * .5, x0 + 1, y - th);
  for (let x = x0 + 5; x < x1 - 2; x += 5) g.quadraticCurveTo(x - 2.5, y - th - .7, x, y - th + .2);
  g.lineTo(x1 - 1, y - th * .8); g.quadraticCurveTo(x1 + .6, y - th * .4, x1, y); g.closePath();
}
const HV_NAMES = {}, HV_DRAW = {};
for (const k in HV_KINDS) for (let s = 0; s < 3; s++) for (let d = 0; d < 2; d++) {
  const id = k + s + d; HV_NAMES[id] = 'hv:' + k + ':' + s + ':' + (d ? '2.6' : '1');
  HV_DRAW[id] = (g, w, h, st) => { const res = w / HV_BOX.w, q = shipQ; g.setTransform(res, 0, 0, res, -HV_BOX.x * res, -HV_BOX.y * res); shipQ = st * 32; hvPaint(g, HV_KINDS[k], s, d, 1 / res, 0); shipQ = q; shipSprNote(HV_NAMES[id], st, w, h); };
}
// One harbor vessel (contract B.2). v = {x, y (waterline center), kind, scale = 1, face = 1 (−1 mirrors), burn = 0,
// flames = false, burnt, towed, furled = true, bob = 0}. Charring follows burn (and burnt): the paint goes, the
// seams glow, the sails burn away, and the masts come down as a burnt-out fire dies (burn below .6). Flames (and their
// smoke) only when v.flames: the gameplay vessels burn with W4's particles (contracts B.3, one fire owner).
function drawHarborVessel(c, P, t, v) {
  const K = HV_KINDS[v.kind] || HV_KINDS.sloop, vs = v.scale || 1, vf = v.face === -1 ? -1 : 1, burn = clamp(v.burn || 0, 0, 1);
  const charring = v.burnt ? 1 : burn, stage = charring < .45 ? 0 : v.burnt && burn < .5 ? 2 : 1;
  const fall = v.burnt && burn >= .5 && burn < .6 ? (.6 - burn) / .1 : 0;
  const z = shipZoom(c), ze = z * vs, det = ze > 1.35 ? 1 : 0, live = ze > 2.7 || fall > 0, mx = clamp(S.mix, 0, 3);
  const res = deviceScale() * (det ? 2.6 : 1), px = 1 / (deviceScale() * z * vs), q = shipQ; shipSetMix(mx);
  const bob = Math.sin(t * 1.1 + (v.bob || 0)) * .7;
  let ox = v.x, oy = v.y + bob;
  if (!live && vf === 1 && vs === 1 && Math.abs(z - 1) < .002 && shipSnap(c, v.x + HV_BOX.x, v.y + bob + HV_BOX.y)) { ox += SHIP_SNAP.x; oy += SHIP_SNAP.y; }
  c.save(); c.translate(ox, oy); if (vs !== 1 || vf !== 1) c.scale(vs * vf, vs);
  if (!v.towed) {   // the riding line, slanting into the wind from the bow
    c.strokeStyle = shipTn(HVM_RIG); c.lineWidth = Math.max(.7, .9 * px); c.globalAlpha = .75; c.beginPath();
    c.moveTo(K.stem[0] + 3, -K.bowH * .55); c.quadraticCurveTo(K.stem[0] - 8, -K.bowH * .25, K.stem[0] - 17, .8); c.stroke(); c.globalAlpha = 1;
  } else {   // towed: a little wash at the bow
    c.fillStyle = shipTn(BTM_FOAM); c.globalAlpha = .6; c.beginPath(); c.moveTo(K.stem[1] + 2, -.5); c.quadraticCurveTo(K.stem[0] - 6, -1.6, K.stem[0] - 9, .8); c.quadraticCurveTo(K.stem[0], 1.6, K.stem[1] + 8, .9); c.fill(); c.globalAlpha = 1;
  }
  if (live || !hvSprite(c, (v.kind in HV_KINDS ? v.kind : 'sloop') + stage + det, mx, res)) { c.save(); hvPaint(c, K, stage, live ? 2 : det, px, fall); c.restore(); }
  // glowing seams while she burns or smolders
  if (charring > .3 && burn > 0) {
    const pu = .55 + .45 * Math.sin(t * 6.3 + (v.bob || 0) * 3) * Math.sin(t * 2.1 + 1);
    c.strokeStyle = '#ff8a3a'; c.lineWidth = Math.max(.7, px); c.globalAlpha = clamp(burn * (.5 + .5 * pu), 0, 1); c.beginPath();
    for (let i = 0; i < 7; i++) { const x = -K.hl + 7 + i * K.hl * .27, y = hvSheer(K, x) + 3 + (i % 3) * 2.2; c.moveTo(x, y); c.lineTo(x + 4 + hash(i) * 6, y + .3); }
    c.stroke(); c.globalAlpha = 1;
  }
  // the small 15-stripe ensign on a stern staff: the middle gameplay vessel only (art-spec 1.10)
  if (v.lane === 1 && !v.burnt && burn <= 0 && v.kind === 'schooner') hvEnsign(c, K, t, px, vf);
  if (v.flames && burn > 0) hvFlames(c, K, t, burn, v.bob || 0, vf);
  c.restore();
  shipQ = q;
}
// The cached vessel at mix mx (a plain crossfade of the light states); false if a state is not built yet.
function hvSprite(c, id, mx, res) {
  const name = HV_NAMES[id], draw = HV_DRAW[id], W = HV_BOX.w * res, H = HV_BOX.h * res, a = Math.floor(mx), n = mx > a && a < 3 ? 2 : 1;
  for (let i = 0; i < n; i++) if (!shipSprEnsure(name, a + i, W, H, draw)) return false;
  SHIP_CF_OPT.res = res; Art.cache.crossfade(c, name, mx, HV_BOX.x, HV_BOX.y, HV_BOX.w, HV_BOX.h, draw, SHIP_CF_OPT);
  return true;
}
function hvEnsign(c, K, t, px, vf) {
  const sx = K.stern[0] - 1, sy = -K.sternH;
  c.strokeStyle = shipTn(HVM_RIG); c.lineWidth = Math.max(.6, .7 * px); c.beginPath(); c.moveTo(sx, sy); c.lineTo(sx, sy - 15); c.stroke();
  const fw = 11 * vf, fh = 6.4, wv = Math.sin(t * 4.1) * .8, x0 = sx, y0 = sy - 15;
  c.save(); c.transform(fw, wv * .25, 0, fh, x0, y0);
  c.fillStyle = shipTn(HVM_USRED); c.fillRect(0, 0, 1, 1);
  c.fillStyle = shipTn(HVM_USWHITE); for (let i = 1; i < 7; i += 2) c.fillRect(0, i / 7, 1, 1 / 7);
  c.fillStyle = shipTn(HVM_USBLUE); c.fillRect(0, 0, .42, 4 / 7);
  c.restore();
}
// Flames on the hull and the furled sails, sized by burn, with a dark smoke column drifting right (June harbor, N17;
// art-spec 1.10 colours): a bed of fire along the deck, tongues licking up from it and from the sails on the booms,
// a flame climbing each mast, sparks, and the smoke billowing up and away downwind. Deterministic from t; no particles.
function hvFlames(c, K, t, burn, seed, vf) {
  const dir = (S.wind && S.wind.x < 0 ? -1 : 1) * vf, ga = c.globalAlpha;
  // smoke: dark puffs low, lighter and wider higher up, leaning downwind
  for (let pass = 0; pass < 2; pass++) {
    c.fillStyle = pass ? '#6e655c' : '#3a3028'; c.globalAlpha = ga * (pass ? .34 : .5) * burn; c.beginPath();
    for (let i = 0; i < 12; i++) {
      const a = (t * .16 + i / 12 + seed * .13) % 1; if ((a < .45) === !!pass) continue;
      const r = (7 + a * 24) * (.55 + .45 * burn), x = (hash(i + seed * 7) - .5) * K.hl * .5 + dir * (a * a * 72 + a * 10), y = -K.midH - 8 - a * 92;
      c.moveTo(x + r, y); c.arc(x, y, r, 0, Math.PI * 2);
    }
    c.fill();
  }
  c.globalAlpha = ga;
  // the bed of fire along the deck
  c.fillStyle = '#f0602c'; c.beginPath();
  c.moveTo(-K.hl * .86, hvSheer(K, -K.hl * .86) + 2.5);
  for (let x = -K.hl * .86; x <= K.hl * .86; x += K.hl * .17) { const fl = Math.sin(t * 9 + x * .7 + seed) * 1.3; c.lineTo(x, hvSheer(K, x) - 2.5 * burn - fl - 1); }
  c.lineTo(K.hl * .86, hvSheer(K, K.hl * .86) + 2.5); c.closePath();
  c.fill();
  // tongues of flame: from the deck, from the furled sails on the booms, and up each mast
  for (let layer = 0; layer < 3; layer++) {
    c.fillStyle = layer === 0 ? '#f0602c' : layer === 1 ? '#ffb347' : '#ffe08a'; c.globalAlpha = ga * (layer === 0 ? .92 : 1); c.beginPath();
    const sc = layer === 0 ? 1 : layer === 1 ? .7 : .4;
    for (let i = 0; i < 7; i++) {   // deck
      const x = -K.hl * .8 + i * K.hl * 1.6 / 6 + (hash(i * 3 + seed) - .5) * 5, base = hvSheer(K, x) + 1.5;
      hvTongue(c, x, base, (9 + hash(i + 11) * 13) * burn * sc, (3.6 + hash(i + 5) * 2.2) * sc, t, i + seed * 3, dir);
    }
    for (let j = 0; j < K.booms.length; j++) {   // the sails on the booms
      const b = K.booms[j];
      for (let i = 0; i < 3; i++) { const x = lerp(b[0] + 4, b[1] - 5, (i + .5) / 3); hvTongue(c, x, b[2] + 1, (8 + hash(i + j * 5 + seed) * 10) * burn * sc, 3 * sc, t, 20 + i + j * 4 + seed, dir); }
    }
    for (let j = 0; j < K.masts.length; j++) {   // a flame running up each mast
      const m = K.masts[j], h = m[1] * (.2 + .18 * burn) * (.8 + .2 * Math.sin(t * 3.1 + j + seed));
      hvTongue(c, m[0] + h * m[2] * .3, K.booms[j] ? K.booms[j][2] : -12, h * sc, 3.4 * sc, t, 40 + j + seed, dir);
    }
    c.fill();
  }
  c.globalAlpha = ga;
  // sparks
  c.fillStyle = '#ffd27a'; c.beginPath();
  for (let i = 0; i < 6; i++) { const a = (t * .55 + i / 6 + seed * .31) % 1, x = (hash(i * 5 + seed) - .5) * K.hl * 1.2 + dir * a * 26, y = -K.midH - 10 - a * 60, r = .9 * (1 - a) + .3; c.moveTo(x + r, y); c.arc(x, y, r, 0, Math.PI * 2); }
  c.fill();
}
// One flickering tongue of flame (into the current path), leaning downwind.
function hvTongue(c, x, base, hh, ww, t, k, dir) {
  if (hh < .5) return;
  const fl = 1 + Math.sin(t * (7 + (k % 5)) + k * 1.7) * .18 + Math.sin(t * 13.1 + k) * .08, h = hh * fl, lean = dir * h * .28;
  c.moveTo(x - ww, base);
  c.bezierCurveTo(x - ww * 1.1, base - h * .45, x - ww * .25 + lean * .4, base - h * .6, x + lean * .7 - ww * .15, base - h * .78);
  c.quadraticCurveTo(x + lean, base - h * 1.02, x + lean * 1.05 + ww * .1, base - h);
  c.bezierCurveTo(x + ww * .5 + lean * .5, base - h * .62, x + ww * 1.15, base - h * .4, x + ww, base);
  c.closePath();
}
