'use strict';
/* The Army of Two: figures: the Bates sisters, their mother, the British crews and officers, the phantom militia,
   the HUD portrait, the props and the crew sprite atlas. Owner: W3 (figures). drawFigure, drawSister, drawCameo,
   drawGameSisters, drawMilitia, drawMilitiaman, drawFife, drawDrum, drawSpyglass, drawBench, Art.figH, peopleUpdate,
   MILITIA, figureSprite and drawFigureSprite are contracts (aot/contracts.md B.4).

   How a figure is made. Every person is one rig: joints in a small 3D body space (x = the figure's own right, y = up,
   negative as on screen, z = forward; units are percent of the standing height), set by the pose and projected for the
   view (front, back, a three-quarter side). Garments, hair, hats and the things they hold are drawn over the projected
   joints, back to front. Tones follow art-spec 2.4 (base colour times the key and fill light of the time of day), with
   one multiply pass for the shaded side and a thin rim. Small or numerous figures come from the crew atlas (cached
   sprites); the heroes are drawn live. Nothing here changes game state. */

// The 16 places of the phantom militia on the back dune (world x); 'count: meter' uses the first round(meter/100*16).
const MILITIA = [60, 128, 190, 440, 488, 540, 790, 838, 880, 1135, 1180, 1215, 1255, 240, 700, 1040];

// Standing heights in feet (art-spec 1.12). Art.figH(type, y): a figure's standing height in world px at ground line y.
const FIG_FT = {rebecca: 5.25, abigail: 5.05, mother: 5.1, seaman: 5.5, cox: 5.5, marine: 5.7, lieutenant: 5.7,
  midshipman: 4.9, militia: 5.6, militiaCap: 5.6, militiaOfficer: 5.6};
Art.figH = function (type, y) { return Art.ftAt(y) * (FIG_FT[type] || 5.5); };

/* ---------------- Materials and tones (art-spec 2.4) ---------------- */
// Base colours (the flat light of round 1), from art-spec 1.12 and bible 7. Index by FM.name.
const FIG_MAT = [
  'skin', '#E8C3A0', 'skinW', '#D4A27E', 'skinT', '#B88A62', 'skinB', '#8E5E3E', 'skinD', '#5E3B28',
  'hairReb', '#3B2A20', 'hairAbi', '#5A3A24', 'hairBlk', '#1E1612', 'hairBrn', '#4A3020', 'hairGry', '#9A948A', 'hairFair', '#8A6A40',
  'gownReb', '#2E3F66', 'gownRebHi', '#46597F', 'gownAbi', '#9C3126', 'gownMum', '#3A3A44',
  'apronChk', '#3C5A8A', 'apronW', '#EDE6D6', 'apronAbi', '#E6DCC3', 'kerchief', '#F1ECE0', 'shoe', '#2A2420',
  'shawl', '#E6DCC3', 'shawlBd', '#6B4F36', 'shawlGry', '#7F7B73', 'cloak', '#8E2A22', 'cap', '#F4F0E6',
  'slops', '#1F2A44', 'shirtChk', '#3C5A8A', 'shirtW', '#E8E2D2', 'duck', '#E8E2D2', 'ticken', '#C9CCD2', 'tickenSt', '#3C4A6A',
  'neckBlk', '#1A1A1A', 'neckRed', '#8E2A22', 'tar', '#151515', 'tarHi', '#4A4A4A', 'straw', '#CDB574', 'knitR', '#8E2A22',
  'knitB', '#3C4A6A', 'knitW', '#CFC6B0',
  'scarlet', '#B3261E', 'facing', '#1B2440', 'belt', '#F2F0E8', 'brass', '#C9A23A', 'breeches', '#ECE8DE', 'greyTr', '#8A8A86',
  'navy', '#19213A', 'gold', '#C9A227', 'white', '#ECE8DE', 'black', '#1A1A1A', 'stock', '#5A3A24', 'steel', '#8E949A',
  'milBrown', '#6B5B45', 'milDrab', '#7A776F', 'milSlate', '#4A5568', 'frock', '#D9CFB8', 'vestTan', '#8A6A44', 'vestDk', '#4E4034',
  'breechBf', '#B8A47E', 'feltBlk', '#22201E', 'feltBrn', '#4A3A2A', 'plume', '#A82A22', 'sash', '#A0282A', 'coatDk', '#2E2A26',
  'box', '#D8B878', 'brassP', '#B8913A', 'hole', '#3A2412', 'drumSh', '#2F5A55', 'hoop', '#8E2A22', 'rope', '#C8B48A',
  'tug', '#6B4A2E', 'calf', '#E9DFC8', 'stick', '#4A3424', 'leather', '#2A2420', 'bench', '#7A6A55',
  'lips', '#B4655C', 'cheek', '#E0847A', 'eye', '#24160F', 'eyeW', '#F2ECE2', 'mouthIn', '#5A2420'
];
const FIG_NM = FIG_MAT.length / 2, FM = {}, FIG_LIN = new Float32Array(FIG_NM * 3);
for (let i = 0; i < FIG_NM; i++) { FM[FIG_MAT[i * 2]] = i; fgLinInto(FIG_MAT[i * 2 + 1], FIG_LIN, i * 3); }
// '#rrggbb' -> linear-light floats written at out[i..i+2].
function fgLinInto(h, out, i) {
  const n = parseInt(h.slice(1), 16);
  out[i] = Math.pow(((n >> 16) & 255) / 255, 2.2); out[i + 1] = Math.pow(((n >> 8) & 255) / 255, 2.2); out[i + 2] = Math.pow((n & 255) / 255, 2.2);
}
const FIG_HX = []; for (let i = 0; i < 256; i++) FIG_HX.push((i < 16 ? '0' : '') + i.toString(16));
function fgEnc(v) { return v <= 0 ? 0 : v >= 1 ? 255 : Math.round(Math.pow(v, 1 / 2.2) * 255); }
function fgHex(r, g, b) { return '#' + FIG_HX[fgEnc(r)] + FIG_HX[fgEnc(g)] + FIG_HX[fgEnc(b)]; }
// The lighting terms of a figure per light state (art-spec 2.4's facets): [lit side, shaded side]. R1 lights the right
// side and shades the left; R2 is flat, frontal and warm; R3 soft and low; at night the figures are dark with a rim.
const FIG_NF = [[.76, .2], [.93, .5], [.62, .36], [.12, .1]];
// The width of the shaded band (fraction of a part) and the ghost silhouette colours [dark, light] per state.
const FIG_BW = [.42, .3, .26, 0];
const FIG_GHOSTC = ['#232c48', '#66738f', '#262540', '#6a6683', '#1d2139', '#4d5476', '#0e1428', '#34415d'];
const FIG_GL = new Float32Array(24); for (let i = 0; i < 8; i++) fgLinInto(FIG_GHOSTC[i], FIG_GL, i * 3);
const FIG_TMP = new Float32Array(6);
// A tone set: the lit, shaded and deep tone of every material for one light (and sepia or ghost amount), computed
// lazily per material and kept until the light changes. Nothing is computed per frame once a light is steady.
function fgNewTS() {
  return {key: -1, ver: 0, mv: new Int32Array(FIG_NM).fill(-1), lit: new Array(FIG_NM).fill('#000000'), sh: new Array(FIG_NM).fill('#000000'),
    dp: new Array(FIG_NM).fill('#000000'), E: 1, sk: .6, fr: 1, fg: 1, fb: 1, kr: 1, kg: 1, kb: 1, hi: .8, lo: .2, bw: .4, sep: 0, gh: 0,
    g0r: 0, g0g: 0, g0b: 0, g1r: 1, g1g: 1, g1b: 1, mul: '#ffffff', mulW: '#ffffff', rim: 'rgba(255,255,255,0)', rimA: 0, glint: '#ffffff', shad: 'rgba(0,0,0,.3)', night: 0};
}
const FIG_TSL = fgNewTS(), FIG_TSG = fgNewTS(), FIG_TSS = fgNewTS(), FIG_TSA = [], FIG_TSAG = [];
for (let i = 0; i < 4; i++) { FIG_TSA.push(fgNewTS()); FIG_TSAG.push(fgNewTS()); }
let FIG_TS = FIG_TSL;
// Point tone set ts at light L (a LIGHT row or Art.light()), state st blended by f toward st + 1.
function fgLight(ts, L, st, f, sep, gh, key) {
  if (ts.key === key) return ts;
  ts.key = key; ts.ver++;
  fgLinInto(L.key, FIG_TMP, 0); fgLinInto(L.fill, FIG_TMP, 3);
  let m = Math.max(FIG_TMP[0], FIG_TMP[1], FIG_TMP[2], 1e-6);
  ts.kr = FIG_TMP[0] / m; ts.kg = FIG_TMP[1] / m; ts.kb = FIG_TMP[2] / m;
  m = Math.max(FIG_TMP[3], FIG_TMP[4], FIG_TMP[5], 1e-6);
  ts.fr = FIG_TMP[3] / m; ts.fg = FIG_TMP[4] / m; ts.fb = FIG_TMP[5] / m;
  ts.E = L.E; ts.sk = L.shadeK;
  const b = Math.min(3, st + 1), A = FIG_NF[st], B = FIG_NF[b];
  ts.hi = A[0] + (B[0] - A[0]) * f; ts.lo = A[1] + (B[1] - A[1]) * f;
  ts.bw = FIG_BW[st] + (FIG_BW[b] - FIG_BW[st]) * f; ts.night = st === 2 ? f : 0;
  for (let k = 0; k < 3; k++) {
    const a0 = FIG_GL[st * 6 + k], a1 = FIG_GL[b * 6 + k], c0 = FIG_GL[st * 6 + 3 + k], c1 = FIG_GL[b * 6 + 3 + k];
    if (k === 0) { ts.g0r = a0 + (a1 - a0) * f; ts.g1r = c0 + (c1 - c0) * f; }
    else if (k === 1) { ts.g0g = a0 + (a1 - a0) * f; ts.g1g = c0 + (c1 - c0) * f; }
    else { ts.g0b = a0 + (a1 - a0) * f; ts.g1b = c0 + (c1 - c0) * f; }
  }
  ts.sep = sep; ts.gh = gh;
  // The shaded side is a multiply of the lit tone: (fill*shadeK*(1-lo) + key*lo) / (... hi ...), the same for every material.
  const sk = ts.sk, hi = ts.hi, lo = ts.lo;
  let rr = (ts.fr * sk * (1 - lo) + ts.kr * lo) / Math.max(1e-4, ts.fr * sk * (1 - hi) + ts.kr * hi);
  let rg = (ts.fg * sk * (1 - lo) + ts.kg * lo) / Math.max(1e-4, ts.fg * sk * (1 - hi) + ts.kg * hi);
  let rb = (ts.fb * sk * (1 - lo) + ts.kb * lo) / Math.max(1e-4, ts.fb * sk * (1 - hi) + ts.kb * hi);
  if (gh > 0) { rr += (.7 - rr) * gh; rg += (.72 - rg) * gh; rb += (.8 - rb) * gh; }
  if (sep > 0) { const y = (rr + rg + rb) / 3; rr += (y - rr) * sep; rg += (y * .97 - rg) * sep; rb += (y * .92 - rb) * sep; }
  ts.mul = fgHex(Math.min(1, rr), Math.min(1, rg), Math.min(1, rb));
  // the head's shade is warmer (skin scatters light): art-spec 1.12's skin pair #E8C3A0 / #C99A78 is a ratio of .72, .60, .53
  ts.mulW = gh > 0 || sep > 0 ? ts.mul : fgHex(Math.min(1, rr * 1.1), Math.min(1, rg * .83), Math.min(1, rb * .64));
  const ra = Math.min(.9, (L.rimK || 0) * (1 - sep) + gh * .55);
  ts.rimA = ra; ts.rim = rgba(L.rim, +ra.toFixed(3));
  ts.glint = mix(L.key, '#ffffff', .5); ts.shad = rgba(L.shadow, L.shadowA);
  return ts;
}
// The tone set for live drawing now (Art.light() is memoized at 1/64 of mix, so this recomputes only when that steps).
function fgLiveTS(sep, gh) {
  const L = Art.light(), q = L.mix, st = Math.min(2, Math.floor(q)), f0 = q - st, f = f0 * f0 * (3 - 2 * f0);
  if (gh > 0) { const g = Math.round(gh * 8) / 8; return fgLight(FIG_TSG, L, st, f, 0, g, q + g * 16); }
  if (sep > 0) { const s = Math.round(sep * 8) / 8; return fgLight(FIG_TSS, L, st, f, s, 0, q + s * 16); }
  return fgLight(FIG_TSL, L, st, f, 0, 0, q);
}
// The tone set of integer light state s (0..3) for cached sprites; gh 1 = the ghost treatment.
function fgStateTS(s, gh) { return fgLight(gh ? FIG_TSAG[s] : FIG_TSA[s], LIGHT[s], Math.min(2, s), s === 3 ? 1 : 0, 0, gh ? 1 : 0, s + (gh ? 16 : 0)); }
function fgCalc(ts, m) {
  const i = m * 3, br = FIG_LIN[i], bgc = FIG_LIN[i + 1], bb = FIG_LIN[i + 2];
  for (let k = 0; k < 3; k++) {
    const n = k === 0 ? ts.hi : k === 1 ? ts.lo : ts.lo * .4, a = ts.sk * (1 - n);
    let r = ts.E * br * (ts.fr * a + ts.kr * n), g = ts.E * bgc * (ts.fg * a + ts.kg * n), b = ts.E * bb * (ts.fb * a + ts.kb * n);
    if (ts.gh > 0) {
      const y = .2126 * br + .7152 * bgc + .0722 * bb, w = Math.min(1, Math.sqrt(y)) * (k === 0 ? .5 : k === 1 ? .28 : .1);
      r += (ts.g0r + (ts.g1r - ts.g0r) * w - r) * ts.gh; g += (ts.g0g + (ts.g1g - ts.g0g) * w - g) * ts.gh; b += (ts.g0b + (ts.g1b - ts.g0b) * w - b) * ts.gh;
    }
    if (ts.sep > 0) {
      const y = .2126 * r + .7152 * g + .0722 * b;
      r += (Math.min(1, y * 1.2 + .01) - r) * ts.sep; g += (y * .94 - g) * ts.sep; b += (y * .64 - b) * ts.sep;
    }
    const s = fgHex(r, g, b);
    if (k === 0) ts.lit[m] = s; else if (k === 1) ts.sh[m] = s; else ts.dp[m] = s;
  }
  ts.mv[m] = ts.ver;
}
function fgL(m) { const t = FIG_TS; if (t.mv[m] !== t.ver) fgCalc(t, m); return t.lit[m]; }
function fgS(m) { const t = FIG_TS; if (t.mv[m] !== t.ver) fgCalc(t, m); return t.sh[m]; }
function fgD(m) { const t = FIG_TS; if (t.mv[m] !== t.ver) fgCalc(t, m); return t.dp[m]; }

/* ---------------- Recorded paths: the shaded bands (one multiply fill) and the rim (one stroke) ---------------- */
const FIG_SB = new Float32Array(6000), FIG_RB = new Float32Array(3000);
let FIG_SN = 0, FIG_RN = 0;
function sbM(x, y) { if (FIG_SN < 5980) { FIG_SB[FIG_SN++] = 1; FIG_SB[FIG_SN++] = x; FIG_SB[FIG_SN++] = y; } }
function sbL(x, y) { if (FIG_SN < 5980) { FIG_SB[FIG_SN++] = 2; FIG_SB[FIG_SN++] = x; FIG_SB[FIG_SN++] = y; } }
function sbQ(cx, cy, x, y) { if (FIG_SN < 5980) { FIG_SB[FIG_SN++] = 3; FIG_SB[FIG_SN++] = cx; FIG_SB[FIG_SN++] = cy; FIG_SB[FIG_SN++] = x; FIG_SB[FIG_SN++] = y; } }
function sbE(cx, cy, rx, ry, rot, a0, a1, ccw, cont) {
  if (FIG_SN < 5980 && rx > 0 && ry > 0) { const B = FIG_SB; let n = FIG_SN; B[n++] = cont ? 6 : 4; B[n++] = cx; B[n++] = cy; B[n++] = rx; B[n++] = ry; B[n++] = rot; B[n++] = a0; B[n++] = a1; B[n++] = ccw ? 1 : 0; FIG_SN = n; }
}
function sbZ() { if (FIG_SN < 5990) FIG_SB[FIG_SN++] = 5; }
function rbM(x, y) { if (FIG_RN < 2980) { FIG_RB[FIG_RN++] = 1; FIG_RB[FIG_RN++] = x; FIG_RB[FIG_RN++] = y; } }
function rbL(x, y) { if (FIG_RN < 2980) { FIG_RB[FIG_RN++] = 2; FIG_RB[FIG_RN++] = x; FIG_RB[FIG_RN++] = y; } }
function rbQ(cx, cy, x, y) { if (FIG_RN < 2980) { FIG_RB[FIG_RN++] = 3; FIG_RB[FIG_RN++] = cx; FIG_RB[FIG_RN++] = cy; FIG_RB[FIG_RN++] = x; FIG_RB[FIG_RN++] = y; } }
function rbE(cx, cy, rx, ry, rot, a0, a1, ccw) {
  if (FIG_RN < 2980 && rx > 0 && ry > 0) { const B = FIG_RB; let n = FIG_RN; B[n++] = 4; B[n++] = cx; B[n++] = cy; B[n++] = rx; B[n++] = ry; B[n++] = rot; B[n++] = a0; B[n++] = a1; B[n++] = ccw ? 1 : 0; FIG_RN = n; }
}
function fgReplay(g, B, n) {
  g.beginPath();
  for (let i = 0; i < n;) {
    const op = B[i];
    if (op === 1) { g.moveTo(B[i + 1], B[i + 2]); i += 3; }
    else if (op === 2) { g.lineTo(B[i + 1], B[i + 2]); i += 3; }
    else if (op === 3) { g.quadraticCurveTo(B[i + 1], B[i + 2], B[i + 3], B[i + 4]); i += 5; }
    else if (op === 4) { g.moveTo(B[i + 1] + B[i + 3] * Math.cos(B[i + 6]), B[i + 2] + B[i + 4] * Math.sin(B[i + 6])); g.ellipse(B[i + 1], B[i + 2], B[i + 3], B[i + 4], B[i + 5], B[i + 6], B[i + 7], B[i + 8] > 0); i += 9; }
    else if (op === 6) { g.ellipse(B[i + 1], B[i + 2], B[i + 3], B[i + 4], B[i + 5], B[i + 6], B[i + 7], B[i + 8] > 0); i += 9; }
    else { g.closePath(); i += 1; }
  }
}
// Flush the shaded bands recorded so far (multiply) so that parts drawn later are not darkened by them.
function fgFlushShade(g) {
  if (FIG_SN === 0) { FG.warm = 0; return; }
  if (FG.lod >= 1 && FIG_TS.bw > 0) {
    g.globalCompositeOperation = 'multiply'; g.fillStyle = FG.warm ? FIG_TS.mulW : FIG_TS.mul; fgReplay(g, FIG_SB, FIG_SN); g.fill();
    g.globalCompositeOperation = 'source-over';
  }
  FIG_SN = 0; FG.warm = 0;
}
// A band along a limb segment (A to B, width w) on its shaded side (screen left; the underside when level).
function sbLimb(ax, ay, bx, by, w) {
  let dx = bx - ax, dy = by - ay; const d = Math.sqrt(dx * dx + dy * dy); if (d < w * .7) return;
  dx /= d; dy /= d;
  let ox = -dy, oy = dx; if (ox > 0 || (ox === 0 && oy < 0)) { ox = -ox; oy = -oy; }
  if (Math.abs(dx) > .85) { ox = 0; oy = 1; }                    // level: shade the underside
  const k = w * .5 - .15, j = k - w * FIG_TS.bw * 1.1, ins = w * .45;
  const sx = ax + dx * ins, sy = ay + dy * ins, ex = bx - dx * ins, ey = by - dy * ins;
  if (dx * oy - dy * ox > 0) { sbM(sx + ox * k, sy + oy * k); sbL(ex + ox * k, ey + oy * k); sbL(ex + ox * j, ey + oy * j); sbL(sx + ox * j, sy + oy * j); }
  else { sbM(sx + ox * k, sy + oy * k); sbL(sx + ox * j, sy + oy * j); sbL(ex + ox * j, ey + oy * j); sbL(ex + ox * k, ey + oy * k); }
  sbZ();
}

/* ---------------- The rig ---------------- */
// Body-space joints (x = the figure's right, y = up as on screen, z = forward), projected into FX/FY (local screen units)
// and FZ (depth, + = toward us). ELEV: we look slightly down on everyone, so nearer points sit a little lower.
const FJ = new Float32Array(22 * 3), FX = new Float32Array(22), FY = new Float32Array(22), FZ = new Float32Array(22);
const FJ_PEL = 0, FJ_NECK = 1, FJ_HEAD = 2, FJ_SHR = 3, FJ_ELR = 4, FJ_HAR = 5, FJ_SHL = 6, FJ_ELL = 7, FJ_HAL = 8,
  FJ_HPR = 9, FJ_KNR = 10, FJ_FTR = 11, FJ_HPL = 12, FJ_KNL = 13, FJ_FTL = 14, FJ_IA = 15, FJ_IB = 16, FJ_IC = 17, FJ_HEM = 18,
  FJ_WST = 19, FJ_DRM = 20, FJ_DAX = 21, FIG_ELEV = .12;
function fjSet(i, x, y, z) { FJ[i * 3] = x; FJ[i * 3 + 1] = y; FJ[i * 3 + 2] = z; }
function fjCopy(i, j, dx, dy, dz) { FJ[i * 3] = FJ[j * 3] + dx; FJ[i * 3 + 1] = FJ[j * 3 + 1] + dy; FJ[i * 3 + 2] = FJ[j * 3 + 2] + dz; }
// Two-bone IK: places joint b between a and the target c (lengths l1, l2), bending toward the pole (px, py, pz).
function fjIK(a, b, c, l1, l2, px, py, pz) {
  const ax = FJ[a * 3], ay = FJ[a * 3 + 1], az = FJ[a * 3 + 2];
  let dx = FJ[c * 3] - ax, dy = FJ[c * 3 + 1] - ay, dz = FJ[c * 3 + 2] - az, d = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-4;
  const mx = (l1 + l2) * .998;
  if (d > mx) { const k = mx / d; dx *= k; dy *= k; dz *= k; d = mx; FJ[c * 3] = ax + dx; FJ[c * 3 + 1] = ay + dy; FJ[c * 3 + 2] = az + dz; }
  const ux = dx / d, uy = dy / d, uz = dz / d, e = Math.min(l1, (l1 * l1 - l2 * l2 + d * d) / (2 * d)), hg = Math.sqrt(Math.max(0, l1 * l1 - e * e));
  let pd = px * ux + py * uy + pz * uz, qx = px - pd * ux, qy = py - pd * uy, qz = pz - pd * uz;
  let ql = Math.sqrt(qx * qx + qy * qy + qz * qz);
  if (ql < .3 * Math.sqrt(px * px + py * py + pz * pz)) { pd = uy; qx = -pd * ux; qy = 1 - pd * uy; qz = -pd * uz; ql = Math.sqrt(qx * qx + qy * qy + qz * qz); }
  ql = ql || 1; qx /= ql; qy /= ql; qz /= ql;
  FJ[b * 3] = ax + ux * e + qx * hg; FJ[b * 3 + 1] = ay + uy * e + qy * hg; FJ[b * 3 + 2] = az + uz * e + qz * hg;
}
function fjProject(phi) {
  const cp = Math.cos(phi), sp = Math.sin(phi);
  for (let i = 0; i < 22; i++) {
    const x = FJ[i * 3], y = FJ[i * 3 + 1], z = FJ[i * 3 + 2], d = x * sp + z * cp;
    FX[i] = -x * cp + z * sp; FZ[i] = d; FY[i] = y + d * FIG_ELEV;
  }
}
// The rig state of the figure being drawn (reused): proportions, pose results and expression.
const FR = {type: '', pose: '', view: 0, ph: 0, seed: 0, face: 1, look: 0, hold: 0, wrap: 0, kind: 0, heads: 7, hero: 0,
  hh: 14, headY: -93, neckY: -84, shY: -81, hipY: -50, shW: 10, hipW: 6, ua: 19, fa: 17, th: 24, sn: 24, chD: 5.5,
  yaw: 0, hyaw: 0, lean: 0, side: 0, nod: 0, htilt: 0, seated: 0, crouch: 0, mouth: 0, brow: 0, eyes: 0, item: 0,
  hatInHand: 0, oarSide: 1, wind: 0, windT: 0, run: 0, hitR: 0, hitL: 0, fingers: 0, cheer: 0, worry: 0, lower: 0,
  skirtSwing: 0, sq: 0, blink: 0, playF: 0};
// Items a figure can hold (FR.item).
const FIG_IT = {none: 0, fife: 1, drum: 2, spyglass: 3, musket: 4, boathook: 5, sword: 6, oar: 7, fowler: 8, dirk: 9};
function fgDims(R, heads, kind) {
  const hh = 100 / heads; R.heads = heads; R.hh = hh; R.kind = kind;
  R.headY = -100 + hh * .5; R.neckY = -100 + hh * 1.1; R.shY = R.neckY + hh * .2;
  R.hipY = -50 + (7 - heads) * 1.9; if (kind === 1) R.hipY -= 1;
  R.th = (-R.hipY - 2) * .5; R.sn = R.th;
  const armL = (R.hipY + 7) - R.shY; R.ua = armL * .54; R.fa = armL * .5;
  R.shW = hh * (kind === 1 ? .6 : .74); R.hipW = kind === 1 ? hh * .52 : hh * .44; R.chD = hh * .38;
}
// Set the joints for R.pose at phase R.ph (body space), then project for the view.
function fgRig(R) {
  const P = R.pose, ph = R.ph, hh = R.hh, tau = Math.PI * 2, s1 = Math.sin(tau * ph), c1 = Math.cos(tau * ph);
  let px = 0, py = R.hipY, pz = 0, lean = 0, side = 0, nod = 0, twist = 0;
  let hrx = R.shW + 1.4, hry = R.hipY + 7.5, hrz = 1.5, hlx = -hrx, hly = hry, hlz = hrz;     // hands (right, left)
  let frx = R.hipW * .55, fry = 0, frz = 1.5, flx = -frx, fly = 0, flz = 1.5;                  // feet
  let kneeP = 1, elbOut = .55, fifeAt = 0, drumAt = 0, itemSet = 0, handsHead = 0, elbDn = 0;
  R.mouth = 0; R.brow = 0; R.seated = 0; R.crouch = 0; R.hatInHand = 0; R.item = R.hold; R.skirtSwing = 0;
  const lk = R.kind === 1 ? .7 : 1;                                                             // a shorter stride in skirts
  switch (P) {
    case 'walk': case 'march': {
      const st = R.th * .5 * lk, lift = 5;
      frz = st * s1; flz = -st * s1; fry = -Math.max(0, c1) * lift; fly = -Math.max(0, -c1) * lift;
      py += .6 - Math.abs(c1) * 1.6; lean = .05; R.skirtSwing = s1;
      hrz = -st * .7 * s1 + 2; hlz = st * .7 * s1 + 2; hry -= 1; hly -= 1;
      if (P === 'march') { lean = .02; itemSet = 2; }
      break;
    }
    case 'run': {
      const st = R.th * .85 * lk, lift = 12;
      frz = st * s1; flz = -st * s1; fry = -Math.max(0, c1) * lift - 1; fly = -Math.max(0, -c1) * lift - 1;
      py += 1.5 - Math.abs(c1) * 3.5; lean = .24; R.skirtSwing = s1 * 1.6;
      hrx = R.shW * .9; hlx = -hrx; hry = R.shY + R.ua * .85; hly = hry; hrz = -12 * s1 + 4; hlz = 12 * s1 + 4; elbOut = .2;
      break;
    }
    case 'crouch': case 'hide': {
      const deep = P === 'hide' ? 1 : 0;
      py = R.hipY * (deep ? .42 : .5); pz = -4; lean = deep ? .55 : .3; nod = deep ? .25 : .08; R.crouch = 1;
      frz = -R.th * .7; fry = 0; flz = R.th * .35; fly = 0; frx = R.hipW * .7; flx = -frx;
      hrx = R.shW * .55; hlx = -R.shW * .45; hry = py - (deep ? 15 : 8); hly = hry - 1.5; hrz = deep ? 12 : 13; hlz = hrz + 1; elbOut = .7;
      break;
    }
    case 'sit': case 'row': case 'steer': {
      R.seated = 1; py = -25 * (R.heads > 6.5 ? 1 : .95); pz = -9; frz = 10; flz = 10; frx = R.hipW * .8; flx = -frx;
      hrx = R.hipW + 1; hlx = -hrx; hry = py - 6; hly = hry; hrz = 6; hlz = 6; lean = -.04;
      if (P === 'row') {
        const k = ph < .45 ? ph / .45 : 1 - (ph - .45) / .55, u = k * k * (3 - 2 * k);
        lean = .5 - .82 * u; const hz = 28 - 21 * u, hy = py - 21 - 9 * u + (ph > .45 ? 2.5 * Math.sin((ph - .45) / .55 * Math.PI) : 0);
        const c0 = 3.5 * R.oarSide; hrx = c0 + 3.6; hlx = c0 - 3.6; hry = hy; hly = hy; hrz = hz; hlz = hz; elbOut = .9;
        frz = 12; flz = 12; R.mouth = u > .6 ? 4 : 0;
      } else if (P === 'steer') {
        hrx = R.shW + 3; hry = py - 10; hrz = -13 + 2 * s1; hlx = -R.hipW; hly = py - 4; hlz = 9;
      }
      break;
    }
    case 'climb': {
      hry = R.shY - 20 + 7 * s1; hly = R.shY - 20 - 7 * s1; hrx = R.shW * .8; hlx = -hrx; hrz = 7; hlz = 7;
      fry = -9 - 8 * Math.max(0, -s1); fly = -9 - 8 * Math.max(0, s1); frz = 5; flz = 5; py -= 4; lean = .08; elbOut = 1;
      break;
    }
    case 'aloft': {
      lean = .62; frz = -7; flz = -7; hrx = R.shW * .7 + 2 * s1; hlx = -R.shW * .7 + 2 * s1;
      hry = R.shY + 15 + 3 * c1; hly = R.shY + 15 - 3 * c1; hrz = 17; hlz = 17;
      break;
    }
    case 'haul': {
      lean = -.32; frz = 9; flz = -9; const k = s1 * 5;
      hrx = 1.5; hlx = -1.5; hry = R.shY + 12 - k * .3; hly = R.shY + 12 + k * .3; hrz = 17 + k; hlz = 17 - k;
      break;
    }
    case 'duck': {
      py = R.hipY * .6; lean = .6; nod = .45; R.crouch = 1; frz = 6; flz = -6; frx = R.hipW; flx = -frx;
      handsHead = 1; elbOut = 1.3;
      break;
    }
    case 'cheer': case 'wave': {
      const wv = 5 * Math.sin(tau * ph);
      hrx = R.shW + 5 + wv; hry = R.shY - R.ua - R.fa * .7; hrz = 3; R.mouth = P === 'cheer' ? 3 : 5;
      if (P === 'cheer') { hlx = -R.shW - 3; hly = R.shY - R.ua * .9; hlz = 4; py -= Math.max(0, s1) * 1.5; }
      R.hatInHand = 1;
      break;
    }
    case 'point': {                                                    // the arm on the side they face points that way
      const reach = (R.ua + R.fa) * .93;
      if (R.face > 0) { hlx = -R.shW - reach * .78; hly = R.shY - 6; hlz = reach * .5; }
      else { hrx = R.shW + reach * .78; hry = R.shY - 6; hrz = reach * .5; }
      R.mouth = 5; nod = -.05;
      break;
    }
    case 'spyglass': {
      hrx = 2.5; hry = R.headY + hh * .06; hrz = hh * .5 + 3; hlx = 1.5; hly = hry + 1.5; hlz = hrz + 11; R.item = FIG_IT.spyglass; itemSet = 3;
      break;
    }
    case 'sword': {
      hrx = R.shW * .9; hry = R.shY - 12; hrz = 14; hlx = -R.shW - .5; hly = R.hipY + 2; hlz = 3; R.item = FIG_IT.sword; itemSet = 4; R.mouth = 5;
      break;
    }
    case 'present': case 'aim': {
      hrx = 4; hry = R.shY + 7; hrz = 6; hlx = 1; hly = R.shY + 6; hlz = 27; nod = .12; side = -.04;
      if (R.item !== FIG_IT.fowler) R.item = FIG_IT.musket; itemSet = 5;
      break;
    }
    case 'look': {
      hlx = -1; hly = R.headY - hh * .18; hlz = hh * .6; R.brow = 1; elbOut = .8;
      break;
    }
    case 'lower': {
      nod = .16; hrx = R.shW * .55; hlx = -R.shW * .5; hry = R.hipY + 4; hly = hry; hrz = 7; hlz = 7;
      break;
    }
    case 'raise': {
      R.mouth = 3; hrx = R.shW * .6; hlx = -R.shW * .7; hry = R.shY + 4; hly = hry; hrz = 13; hlz = 13;
      break;
    }
    default: {                                                                                 // stand, play, carry...
      const br = Math.sin(tau * ph) * .35; py += br * .3; lean = br * .01;
    }
  }
  // instruments in hand (the sisters): playing positions override the arms
  const playing = P === 'play' || ((P === 'run' || P === 'walk' || P === 'stand') && R.hero) ||
    (R.playF > 0 && (P === 'stand' || P === 'walk' || P === 'crouch' || P === 'hide' || P === 'carry'));
  if (R.item === FIG_IT.fife && (playing || P === 'raise')) fifeAt = playing ? 1 : 2;
  if (R.item === FIG_IT.drum) drumAt = 1;
  if (R.lower > 0) { nod += .22 * R.lower; }
  // pelvis and torso
  fjSet(FJ_PEL, px, py, pz);
  const TL = R.hipY - R.neckY;                                                                  // torso length
  const cl = Math.cos(lean), sl = Math.sin(lean);
  fjSet(FJ_NECK, px + Math.sin(side) * -TL, py - TL * cl, pz + TL * sl);
  const ny = FJ[FJ_NECK * 3 + 1], nz = FJ[FJ_NECK * 3 + 2], nx = FJ[FJ_NECK * 3];
  const shd = R.shY - R.neckY, ct = Math.cos(twist), st2 = Math.sin(twist);
  fjSet(FJ_SHR, nx + R.shW * ct, ny + shd * cl, nz - shd * sl - R.shW * st2);
  fjSet(FJ_SHL, nx - R.shW * ct, ny + shd * cl, nz - shd * sl + R.shW * st2);
  const hd = R.headY - R.neckY, hl = lean + nod;
  fjSet(FJ_HEAD, nx + Math.sin(side) * hd * .5, ny + hd * Math.cos(hl), nz - hd * Math.sin(hl) * .95);
  fjSet(FJ_WST, px, py - TL * .45 * cl, pz + TL * .45 * sl);
  fjSet(FJ_HPR, px + R.hipW * .55, py, pz); fjSet(FJ_HPL, px - R.hipW * .55, py, pz);
  // hands that hold instruments (relative to the head or the drum)
  const hx = FJ[FJ_HEAD * 3], hy = FJ[FJ_HEAD * 3 + 1], hz = FJ[FJ_HEAD * 3 + 2];
  if (handsHead) {                                                       // arms over the head, elbows forward
    hrx = hx + hh * .42; hlx = hx - hh * .42; hry = hy - hh * .32; hly = hry; hrz = hz + hh * .15; hlz = hrz;
  }
  if (fifeAt === 1) {
    // the fife at the mouth, level, to her right; the left hand nearer the mouth (art-spec 1.12)
    const mx = hx + hh * .06, my = hy + hh * .25, mz = hz + hh * .42, dx = .985, dy = .1, dz = .14, up = R.fingers * .8;
    fjSet(FJ_IA, mx - dx * 3.5, my - dy * 3.5 - up, mz - dz * 3.5); fjSet(FJ_IB, mx + dx * 20.5, my + dy * 20.5 - up, mz + dz * 20.5);
    hlx = mx + dx * 6.5; hly = my + dy * 6.5 + 1.6 - up; hlz = mz + dz * 6.5 + 1;
    hrx = mx + dx * 15; hry = my + dy * 15 + 1.6 - up; hrz = mz + dz * 15 + 1; elbDn = 1; R.mouth = 1; itemSet = 1;
  } else if (fifeAt === 2) {
    const mx = hx, my = R.shY + 8, mz = 14;
    fjSet(FJ_IA, mx - 11, my, mz); fjSet(FJ_IB, mx + 12, my + 1, mz);
    hlx = mx - 5; hly = my + 1.5; hlz = mz + 1; hrx = mx + 7; hry = my + 2; hrz = mz + 1; itemSet = 1;
  } else if (R.item === FIG_IT.fife && !itemSet) {
    // carried in the right hand
    fjSet(FJ_IA, hrx - .5, hry + 3.5, hrz + 1.5); fjSet(FJ_IB, hrx + 1.5, hry - 19, hrz + 7); itemSet = 1;
  }
  if (drumAt) {
    // slung from the right shoulder to the left thigh; the batter head tilted up toward her right
    // (the gameplay heroes carry it higher, so that it shows above the front dune)
    const dx = -R.hipW * 1.15, dy = R.hipY + 1.5 - (R.crouch ? -6 : 0) - (R.hero ? 10 : 0), dz = 7 + (R.crouch ? 6 : 0);
    fjSet(FJ_DRM, dx, dy, dz); fjSet(FJ_DAX, .42, -1, .5);
    if (playing || P === 'raise') {
      const dt = -hh * .52;
      hrx = dx + 8.5; hry = dy + dt - 9 + R.hitR * 7.5 - (P === 'raise' ? 14 : 0); hrz = dz + 5;
      hlx = dx - 6; hly = dy + dt - 9 + R.hitL * 7.5 - (P === 'raise' ? 14 : 0); hlz = dz + 4; elbOut = .9;
    }
  }
  if (!itemSet && (R.item === FIG_IT.musket || R.item === FIG_IT.fowler || R.item === FIG_IT.boathook || R.item === FIG_IT.oar)) {
    if (R.seated) {                                                      // upright between the knees
      hrx = 1.5; hry = py - 16; hrz = 9; fjSet(FJ_IA, .5, -1, 11); fjSet(FJ_IB, 2, R.item === FIG_IT.fowler ? -100 : -88, 10);
    } else if (P === 'wave' || P === 'cheer') {                          // grounded at the left side: the right hand waves
      hlx = -R.shW - 1.2; hly = R.shY + 26; hlz = 3.4; fjSet(FJ_IA, -R.hipW - 4.6, 0, 3.2); fjSet(FJ_IB, -R.shW - 1.6, R.item === FIG_IT.fowler ? -104 : -90, 3.6);
    } else {                                                             // grounded at the right side
      hrx = R.shW + 1.2; hry = R.shY + 26; hrz = 3.4; fjSet(FJ_IA, R.hipW + 4.6, 0, 3.2); fjSet(FJ_IB, R.shW + 1.6, R.item === FIG_IT.fowler ? -104 : -90, 3.6);
    }
    itemSet = 6;
  }
  if (itemSet === 2) {                                                   // march: shouldered on the left
    hlx = -4.5; hly = R.shY + 22; hlz = 7; fjSet(FJ_IA, -4.5, R.shY + 26, 8.5); fjSet(FJ_IB, -8, R.shY - 34, -13);
  } else if (itemSet === 3) {
    fjSet(FJ_IA, hx + 2, hy - .2, hz + hh * .42); fjSet(FJ_IB, hx + 2, hy - .2, hz + hh * .42 + 24);
  } else if (itemSet === 4) {
    fjSet(FJ_IA, hrx, hry + 1, hrz); fjSet(FJ_IB, hrx + 3, hry - 30, hrz + 14);
  } else if (itemSet === 5) {
    fjSet(FJ_IA, 6, R.shY + 4, -2); fjSet(FJ_IB, 1, R.shY + 3, R.item === FIG_IT.fowler ? 68 : 60);
  }
  if (R.item === FIG_IT.dirk) { fjSet(FJ_IA, -R.hipW - 1, R.hipY + 2, 2); fjSet(FJ_IB, -R.hipW - 3, R.hipY + 13, 4); }
  // arms and legs by IK
  fjSet(FJ_HAR, hrx, hry, hrz); fjSet(FJ_HAL, hlx, hly, hlz);
  if (elbDn) { fjIK(FJ_SHR, FJ_ELR, FJ_HAR, R.ua, R.fa, .9, 1, -.15); fjIK(FJ_SHL, FJ_ELL, FJ_HAL, R.ua, R.fa, -.5, 1, .2); }
  else { fjIK(FJ_SHR, FJ_ELR, FJ_HAR, R.ua, R.fa, elbOut, 1, -.5); fjIK(FJ_SHL, FJ_ELL, FJ_HAL, R.ua, R.fa, -elbOut, 1, -.5); }
  fjSet(FJ_FTR, frx, fry, frz); fjSet(FJ_FTL, flx, fly, flz);
  fjIK(FJ_HPR, FJ_KNR, FJ_FTR, R.th, R.sn, .1, -.2, kneeP);
  fjIK(FJ_HPL, FJ_KNL, FJ_FTL, R.th, R.sn, -.1, -.2, kneeP);
  // the hem of a skirt follows the knees and feet
  const kz = (FJ[FJ_KNR * 3 + 2] + FJ[FJ_KNL * 3 + 2]) * .5, fz = (frz + flz) * .5;
  fjSet(FJ_HEM, R.wind * 1.2, R.crouch ? Math.min(fry, fly) - 1 : -2.2, R.crouch ? kz * .7 : fz * .55 + kz * .15);
  R.lean = lean; R.nod = nod; R.side = side;
  fjProject(R.yaw);
}

/* ---------------- Outfits: who wears what (art-spec 1.12, bible 7) ---------------- */
// Hats, hair, tops and legs (codes). Seeds 0..7 vary the seamen, marines and militia (hats, shirts, skin).
const FH_NONE = 0, FH_ROUND = 1, FH_TALL = 2, FH_STRAW = 3, FH_KNIT = 4, FH_MARINE = 5, FH_BICORNE = 6, FH_CHAPEAU = 7,
  FH_CAP = 8, FH_COCKED = 9, FH_CLOSE = 10, FH_MID = 11;
const FT_SHIRT = 0, FT_JACKET = 1, FT_TAIL = 2, FT_LONG = 3, FT_FROCK = 4, FT_BODICE = 5, FT_COATEE = 6;
const FO = {kind: 0, skin: 0, hair: 0, hairSt: 0, hat: 0, hatM: 0, top: 0, topM: 0, shirtM: 0, shirtChk: 0, vestM: -1, low: 0,
  lowM: 0, stripe: 0, legM: -1, shoeM: 0, neckM: -1, belts: 0, epaul: 0, sash: 0, apron: -1, apronChk: 0, kerchief: 0,
  collarM: -1, buttonM: -1, cuffM: -1, lapelM: -1, edgeM: -1, queue: 0, gown: 0, gownHi: -1, wrap: 0};
const FIG_SEA_SKIN = ['skinW', 'skinT', 'skinW', 'skinB', 'skin', 'skinD', 'skinT', 'skinW'];
const FIG_SEA_HAIR = ['hairBrn', 'hairFair', 'hairBlk', 'hairBlk', 'hairBrn', 'hairBlk', 'hairBrn', 'hairGry'];
const FIG_SEA_HAT = [FH_ROUND, FH_STRAW, FH_KNIT, FH_ROUND, FH_KNIT, FH_ROUND, FH_STRAW, FH_KNIT];
const FIG_SEA_KNIT = ['knitR', 'knitR', 'knitR', 'knitR', 'knitB', 'knitB', 'knitW', 'knitW'];
const FIG_MIL_HAT = [FH_ROUND, FH_TALL, FH_ROUND, FH_TALL, FH_ROUND, FH_TALL, FH_ROUND, FH_COCKED];
const FIG_MIL_TOP = [FT_LONG, FT_FROCK, FT_JACKET, FT_LONG, FT_FROCK, FT_LONG, FT_JACKET, FT_LONG];
const FIG_MIL_COAT = ['milBrown', 'frock', 'milSlate', 'milDrab', 'frock', 'milBrown', 'milSlate', 'milDrab'];
function fgOutfit(type, seed) {
  const O = FO, s = seed & 7;
  O.kind = 0; O.skin = FM.skin; O.hair = FM.hairBrn; O.hairSt = 0; O.hat = FH_NONE; O.hatM = FM.tar; O.top = FT_JACKET; O.topM = FM.slops;
  O.shirtM = FM.shirtW; O.shirtChk = 0; O.vestM = -1; O.low = 0; O.lowM = FM.duck; O.stripe = 0; O.legM = -1; O.shoeM = FM.black;
  O.neckM = -1; O.belts = 0; O.epaul = 0; O.sash = 0; O.apron = -1; O.apronChk = 0; O.kerchief = 0; O.collarM = -1; O.buttonM = -1;
  O.cuffM = -1; O.lapelM = -1; O.edgeM = -1; O.queue = 0; O.gown = -1; O.gownHi = -1;
  switch (type) {
    case 'rebecca': O.kind = 1; O.hair = FM.hairReb; O.hairSt = 2; O.top = FT_BODICE; O.gown = FM.gownReb; O.gownHi = FM.gownRebHi;
      O.apron = FM.apronW; O.apronChk = 1; O.kerchief = 1; O.shoeM = FM.shoe; break;
    case 'abigail': O.kind = 1; O.hair = FM.hairAbi; O.hairSt = 3; O.top = FT_BODICE; O.gown = FM.gownAbi; O.apron = FM.apronAbi;
      O.kerchief = 1; O.shoeM = FM.shoe; break;
    case 'mother': O.kind = 1; O.hair = FM.hairBrn; O.hairSt = 4; O.hat = FH_CLOSE; O.hatM = FM.cap; O.top = FT_BODICE; O.gown = FM.gownMum;
      O.apron = FM.apronW; O.kerchief = 1; O.shoeM = FM.shoe; break;
    case 'marine':
      O.skin = s & 1 ? FM.skinW : FM.skin; O.hair = s & 2 ? FM.hairBlk : FM.hairBrn; O.hat = FH_MARINE; O.top = FT_COATEE; O.topM = FM.scarlet;
      O.collarM = FM.facing; O.cuffM = FM.facing; O.lapelM = FM.facing; O.belts = 1; O.buttonM = FM.belt; O.low = s & 1 ? 0 : 1;
      O.lowM = s & 1 ? FM.greyTr : FM.breeches; O.legM = FM.black; O.shirtM = FM.white; break;
    case 'lieutenant':
      O.hair = FM.hairBrn; O.hat = FH_BICORNE; O.top = FT_TAIL; O.topM = FM.navy; O.lapelM = FM.navy; O.edgeM = FM.white; O.cuffM = FM.navy;
      O.buttonM = FM.gold; O.epaul = 1; O.vestM = FM.white; O.low = 1; O.lowM = FM.white; O.legM = FM.white; O.collarM = FM.navy; break;
    case 'midshipman':
      O.skin = FM.skin; O.hair = FM.hairFair; O.hat = FH_MID; O.top = FT_JACKET; O.topM = FM.navy; O.collarM = FM.white; O.buttonM = FM.gold;
      O.vestM = FM.white; O.lowM = FM.white; break;
    case 'cox':
      O.skin = FM[FIG_SEA_SKIN[(s + 2) & 7]]; O.hair = FM[FIG_SEA_HAIR[s]]; O.hat = FH_ROUND; O.topM = FM.slops; O.buttonM = FM.brass;
      O.shirtM = FM.shirtChk; O.shirtChk = 1; O.neckM = FM.neckBlk; O.lowM = s & 1 ? FM.ticken : FM.duck; O.stripe = s & 1; break;
    case 'militia': case 'militiaCap': case 'militiaOfficer': {
      O.skin = FM[s & 1 ? 'skinW' : 'skin']; O.hair = FM[s === 7 ? 'hairGry' : FIG_SEA_HAIR[(s + 3) & 7]]; O.queue = s === 7 ? 1 : 0;
      O.hat = FIG_MIL_HAT[s]; O.hatM = s & 2 ? FM.feltBrn : FM.feltBlk; O.top = FIG_MIL_TOP[s]; O.topM = FM[FIG_MIL_COAT[s]];
      O.vestM = s & 1 ? FM.vestDk : FM.vestTan; O.shirtM = FM.shirtW; O.neckM = s & 2 ? FM.neckBlk : FM.white;
      O.low = s & 1 ? 0 : 1; O.lowM = s & 1 ? FM.milDrab : FM.breechBf; O.legM = s & 1 ? -1 : (s & 2 ? FM.black : FM.white); O.buttonM = FM.brass;
      if (O.topM === FM.milSlate) { O.vestM = FM.vestDk; O.low = 0; O.lowM = FM.frock; O.legM = -1; }   // a slate coat never goes with buff
      if (type === 'militiaCap') {                                    // slate jacket, drab trousers: never blue-and-buff (art-spec 1.12)
        O.hat = FH_CAP; O.hatM = FM.feltBlk; O.top = FT_JACKET; O.topM = FM.milSlate; O.belts = 1;
        O.vestM = FM.vestDk; O.low = 0; O.lowM = FM.milDrab; O.legM = -1;
      }
      else if (type === 'militiaOfficer') { O.hat = FH_CHAPEAU; O.hatM = FM.feltBlk; O.top = FT_LONG; O.topM = FM.coatDk; O.sash = 1; O.vestM = FM.white; O.low = 1; O.lowM = FM.white; O.legM = FM.black; }
      break;
    }
    default: {                                                                                      // seaman
      O.skin = FM[FIG_SEA_SKIN[s]]; O.hair = FM[FIG_SEA_HAIR[s]]; O.queue = s === 0 || s === 3 ? 1 : 0;
      O.hat = FIG_SEA_HAT[s]; O.hatM = O.hat === FH_STRAW ? FM.straw : O.hat === FH_KNIT ? FM[FIG_SEA_KNIT[s]] : FM.tar;
      O.top = s === 1 || s === 4 ? FT_SHIRT : s === 2 || s === 7 ? FT_SHIRT : FT_JACKET; O.topM = FM.slops;
      O.shirtM = s === 1 || s === 4 || s === 6 ? FM.shirtChk : FM.shirtW; O.shirtChk = O.shirtM === FM.shirtChk ? 1 : 0;
      O.lowM = s === 3 || s === 5 || s === 7 ? FM.ticken : FM.duck; O.stripe = O.lowM === FM.ticken ? 1 : 0;
      O.neckM = s & 1 ? FM.neckRed : FM.neckBlk; O.buttonM = O.top === FT_JACKET ? FM.brass : -1; O.shoeM = s === 2 || s === 6 ? FM.skinT : FM.black;
      if (O.shoeM === FM.skinT) O.shoeM = O.skin;                                                // barefoot
    }
  }
  return O;
}

/* ---------------- The painter ---------------- */
// FG: the drawing context of the figure being painted: lod 0 (a few px) .. 3 (close-up), headPx the head in device px.
const FG = {lod: 2, headPx: 10, t: 0, ghost: 0, rimW: .8, dp: 50, atlas: 0, warm: 0};
const FIG_PK = new Int8Array(16), FIG_PD = new Float32Array(16);
let FIG_PN = 0;
function fgPart(kind, d) { if (FIG_PN < 16) { FIG_PK[FIG_PN] = kind; FIG_PD[FIG_PN] = d; FIG_PN++; } }
const FIG_TAU = Math.PI * 2;
function fgPaint(g, R, O) {
  FIG_SN = 0; FIG_RN = 0; FIG_PN = 0;
  g.lineCap = 'round'; g.lineJoin = 'round';
  const woman = O.kind === 1, cy = Math.cos(R.yaw), backD = -(R.chD + 2) * cy;
  // parts and their depth (+ = nearer); legs sit behind the coat unless the knees come forward
  if (!woman) {
    const lb = R.seated || R.crouch ? 0 : -4;
    fgPart(1, (FZ[FJ_KNR] + FZ[FJ_FTR]) * .5 + lb); fgPart(2, (FZ[FJ_KNL] + FZ[FJ_FTL]) * .5 + lb);
  }
  fgPart(3, (FZ[FJ_PEL] + FZ[FJ_NECK]) * .5);
  fgPart(4, (FZ[FJ_ELR] + FZ[FJ_HAR]) * .5 + 1.5); fgPart(5, (FZ[FJ_ELL] + FZ[FJ_HAL]) * .5 + 1.5);
  fgPart(6, FZ[FJ_HEAD] + 2.5);
  fgPart(9, backD);
  const it = R.item;
  let itD = -99;
  if (it && it !== FIG_IT.drum) { itD = (FZ[FJ_IA] + FZ[FJ_IB]) * .5 + .5; fgPart(7, itD); }
  if (it === FIG_IT.drum) fgPart(8, FZ[FJ_DRM] + 1);
  if (FG.lod >= 1) {
    const hr = it && it !== FIG_IT.dirk ? Math.max(FZ[FJ_HAR] + 1.6, itD + .2) : FZ[FJ_HAR] + 1.6;
    const hl = it === FIG_IT.fife || it === FIG_IT.spyglass || it === FIG_IT.drum || R.pose === 'present' || R.pose === 'aim' || R.pose === 'march' || R.pose === 'wave' || R.pose === 'cheer' ? Math.max(FZ[FJ_HAL] + 1.6, itD + .2) : FZ[FJ_HAL] + 1.6;
    fgPart(10, it === FIG_IT.drum ? Math.max(hr, FZ[FJ_DRM] + 1.2) : hr); fgPart(11, it === FIG_IT.drum ? Math.max(hl, FZ[FJ_DRM] + 1.2) : hl);
  }
  // sort back to front (insertion sort, no allocation)
  for (let i = 1; i < FIG_PN; i++) {
    const k = FIG_PK[i], d = FIG_PD[i]; let j = i - 1;
    while (j >= 0 && FIG_PD[j] > d) { FIG_PK[j + 1] = FIG_PK[j]; FIG_PD[j + 1] = FIG_PD[j]; j--; }
    FIG_PK[j + 1] = k; FIG_PD[j + 1] = d;
  }
  for (let i = 0; i < FIG_PN; i++) {
    const k = FIG_PK[i];
    if (k < 10) fgFlushShade(g);
    switch (k) {
      case 1: fgLeg(g, R, O, FJ_HPR, FJ_KNR, FJ_FTR); break;
      case 2: fgLeg(g, R, O, FJ_HPL, FJ_KNL, FJ_FTL); break;
      case 3: if (woman) fgTorsoWoman(g, R, O); else fgTorsoMan(g, R, O); break;
      case 4: fgArm(g, R, O, FJ_SHR, FJ_ELR, FJ_HAR, 1); break;
      case 5: fgArm(g, R, O, FJ_SHL, FJ_ELL, FJ_HAL, -1); break;
      case 6: fgHead(g, R, O); break;
      case 7: fgItem(g, R, O); break;
      case 8: fgDrumPart(g, R); break;
      case 9: fgBack(g, R, O); break;
      case 10: fgHand(g, R, O, FJ_HAR, FJ_ELR, 1); break;
      case 11: fgHand(g, R, O, FJ_HAL, FJ_ELL, -1); break;
    }
  }
  fgFlushShade(g);
  if (FG.lod >= 1 && FIG_RN > 0 && FIG_TS.rimA > .02) {
    g.strokeStyle = FIG_TS.rim; g.lineWidth = FG.ghost > 0 ? Math.max(FG.rimW, 100 / FG.dp) : FG.rimW; fgReplay(g, FIG_RB, FIG_RN); g.stroke();
  }
}
// Helpers that use the torso frame: u (up the spine) and v (screen right of it), set by fgFrame.
const FF = {px: 0, py: 0, nx: 0, ny: 0, ux: 0, uy: -1, vx: 1, vy: 0, L: 30};
function fgFrame() {
  FF.px = FX[FJ_PEL]; FF.py = FY[FJ_PEL]; FF.nx = FX[FJ_NECK]; FF.ny = FY[FJ_NECK];
  let ux = FF.nx - FF.px, uy = FF.ny - FF.py; const L = Math.sqrt(ux * ux + uy * uy) || 1; ux /= L; uy /= L;
  FF.ux = ux; FF.uy = uy; FF.vx = -uy; FF.vy = ux; FF.L = L;
}
// The point at height a along the spine (0 the pelvis, L the neck) and b across (screen right +).
function ffx(a, b) { return FF.px + FF.ux * a + FF.vx * b; }
function ffy(a, b) { return FF.py + FF.uy * a + FF.vy * b; }
function fgHalfW(r, d) { const c = Math.cos(FR.yaw), s = Math.sin(FR.yaw); return Math.sqrt(r * r * c * c + d * d * s * s); }
// A torso-like shape from level a0 (top, half-width w0) to a1 (bottom, w1), straight sides, rounded shoulders.
function fgTrunk(g, a0, w0, a1, w1, rnd) {
  g.moveTo(ffx(a0, -w0 * .55), ffy(a0, -w0 * .55));
  g.quadraticCurveTo(ffx(a0 + rnd * .2, w0 * .02), ffy(a0 + rnd * .2, w0 * .02), ffx(a0, w0 * .55), ffy(a0, w0 * .55));
  g.quadraticCurveTo(ffx(a0, w0), ffy(a0, w0), ffx(a0 - rnd, w0), ffy(a0 - rnd, w0));
  g.lineTo(ffx(a1, w1), ffy(a1, w1)); g.lineTo(ffx(a1, -w1), ffy(a1, -w1)); g.lineTo(ffx(a0 - rnd, -w0), ffy(a0 - rnd, -w0));
  g.quadraticCurveTo(ffx(a0, -w0), ffy(a0, -w0), ffx(a0, -w0 * .55), ffy(a0, -w0 * .55));
}
// Its shaded band (screen left) and its rim (the shoulder line).
function fgTrunkBand(a0, w0, a1, w1, rnd) {
  const k = FIG_TS.bw * 2.1;
  sbM(ffx(a0 - rnd, -w0 + .2), ffy(a0 - rnd, -w0 + .2)); sbL(ffx(a1, -w1 + .2), ffy(a1, -w1 + .2));
  sbL(ffx(a1, -w1 * (1 - k)), ffy(a1, -w1 * (1 - k))); sbL(ffx(a0 - rnd, -w0 * (1 - k)), ffy(a0 - rnd, -w0 * (1 - k))); sbZ();
}
function fgLeg(g, R, O, hip, kn, ft) {
  const ax = FX[hip], ay = FY[hip], bx = FX[kn], by = FY[kn], cx = FX[ft], cy = FY[ft] - 2.2, lod = FG.lod;
  if (O.low === 1) {                                                  // breeches and stockings (or gaiters)
    const kx = bx + (cx - bx) * .14, ky = by + (cy - by) * .14;
    g.strokeStyle = fgL(O.legM >= 0 ? O.legM : FM.white); g.lineWidth = 5; g.beginPath(); g.moveTo(kx, ky); g.lineTo(cx, cy); g.stroke();
    g.strokeStyle = fgL(O.lowM); g.lineWidth = 7.4; g.beginPath(); g.moveTo(ax, ay); g.lineTo(bx, by); g.lineTo(kx, ky); g.stroke();
    if (lod >= 1) { sbLimb(ax, ay, bx, by, 7.4); sbLimb(kx, ky, cx, cy, 5); }
  } else {                                                            // sailor's wide trousers
    g.strokeStyle = fgL(O.lowM); g.lineWidth = 7.6; g.beginPath(); g.moveTo(ax, ay); g.lineTo(bx, by); g.lineTo(cx, cy); g.stroke();
    if (lod >= 2) {                                                   // flare at the hem
      const dx = cx - bx, dy = cy - by, d = Math.sqrt(dx * dx + dy * dy) || 1, nx = -dy / d * 4.6, ny = dx / d * 4.6;
      g.fillStyle = fgL(O.lowM); g.beginPath(); g.moveTo(cx + nx, cy + ny + 1); g.lineTo(bx + nx * .7, by + ny * .7); g.lineTo(bx - nx * .7, by - ny * .7); g.lineTo(cx - nx, cy - ny + 1); g.fill();
      if (O.stripe && lod >= 3) {
        g.strokeStyle = fgS(FM.tickenSt); g.lineWidth = .45; g.beginPath();
        for (let k = -2; k <= 2; k++) { g.moveTo(ax + nx * k * .3, ay + ny * k * .3); g.lineTo(bx + nx * k * .32, by + ny * k * .32); g.lineTo(cx + nx * k * .4, cy + ny * k * .4); }
        g.stroke();
      }
    }
    if (lod >= 1) { sbLimb(ax, ay, bx, by, 7.6); sbLimb(bx, by, cx, cy, 7.6); }
  }
  // shoe
  const sy = Math.sin(FR.yaw), fx = sy * 2.2;
  g.fillStyle = fgL(O.shoeM); g.beginPath(); g.ellipse(cx + fx, cy + 2, 3 + Math.abs(sy) * 1.8, 1.8, 0, 0, FIG_TAU); g.fill();
}
function fgArm(g, R, O, sh, el, ha, sgn) {
  const ax = FX[sh], ay = FY[sh], bx = FX[el], by = FY[el], cx = FX[ha], cy = FY[ha];
  const woman = O.kind === 1, w = woman ? (R.hero ? 4.3 : 4.6) : 5.6;
  const m = woman ? (O.wrap === 2 ? FM.cloak : O.gown) : (O.top === FT_SHIRT ? O.shirtM : O.top === FT_FROCK ? O.topM : O.topM);
  // stop the sleeve short of the hand
  const dx = cx - bx, dy = cy - by, d = Math.sqrt(dx * dx + dy * dy) || 1, wx = cx - dx / d * 1.6, wy = cy - dy / d * 1.6;
  g.strokeStyle = fgL(m); g.lineWidth = w; g.beginPath(); g.moveTo(ax, ay); g.lineTo(bx, by); g.lineTo(wx, wy); g.stroke();
  if (FG.lod >= 2) {
    if (O.shirtChk && O.top === FT_SHIRT && FG.lod >= 3) {
      g.strokeStyle = fgL(FM.shirtW); g.lineWidth = w * .3; g.setLineDash(FIG_DASH); g.beginPath(); g.moveTo(ax, ay); g.lineTo(bx, by); g.lineTo(wx, wy); g.stroke(); g.setLineDash(FIG_NODASH);
    }
    if (O.cuffM >= 0) {
      g.strokeStyle = fgL(O.cuffM); g.lineWidth = w + .6; g.beginPath(); g.moveTo(wx - dx / d * 3.2, wy - dy / d * 3.2); g.lineTo(wx, wy); g.stroke();
      if (O.edgeM >= 0 && FG.lod >= 3) { g.strokeStyle = fgL(O.edgeM); g.lineWidth = .5; g.beginPath(); g.moveTo(wx - dx / d * 3.2 - dy / d * 3, wy - dy / d * 3.2 + dx / d * 3); g.lineTo(wx - dx / d * 3.2 + dy / d * 3, wy - dy / d * 3.2 - dx / d * 3); g.stroke(); }
    }
  }
  if (FG.lod >= 1) { sbLimb(ax, ay, bx, by, w); sbLimb(bx, by, wx, wy, w); }
  if (O.epaul && sgn > 0 && FG.lod >= 1 && FZ[FJ_SHR] > -R.shW * .7) {   // one plain gold epaulette, on the RIGHT shoulder only
    const ex = ax + (bx - ax) * .06, ey = ay - .5, rot = Math.atan2(FY[FJ_SHR] - FY[FJ_NECK], FX[FJ_SHR] - FX[FJ_NECK]);
    g.fillStyle = fgL(FM.gold); g.beginPath(); g.ellipse(ex, ey, 3, 1.5, rot, 0, FIG_TAU); g.fill();
    if (FG.lod >= 2) { g.strokeStyle = fgL(FM.gold); g.lineWidth = .5; g.beginPath(); for (let i = -2; i <= 2; i++) { g.moveTo(ex + i * 1.15, ey + .9); g.lineTo(ex + i * 1.3, ey + 3.4); } g.stroke(); }
  }
}
const FIG_DASH = [1.2, 1.2], FIG_NODASH = [];
function fgHand(g, R, O, ha, el, sgn) {
  const cx = FX[ha], cy = FY[ha], r = O.kind === 1 ? 2.05 : 2.4;
  g.fillStyle = fgL(O.skin); g.beginPath(); g.ellipse(cx, cy, r, r * 1.08, 0, 0, FIG_TAU); g.fill();
  // fingers on the fife holes when a note sounds; the drumsticks in the hands
  if (R.item === FIG_IT.drum && FR.pose !== 'lower') {
    // each stick aims at its own side of the batter head; a raised stick's tip lifts clear of it
    fgDrumGeo(R);
    const mc = Math.cos(FD.rot), ms = Math.sin(FD.rot), sd = (cx - FD.tx) * mc + (cy - FD.ty) * ms >= 0 ? 1 : -1, hit = sgn > 0 ? R.hitR : R.hitL;
    const dx = FD.tx + mc * FD.rD * .42 * sd, dy = FD.ty + ms * FD.rD * .42 * sd - (1 - Math.min(1, hit)) * 3.5, vx = dx - cx, vy = dy - cy, d = Math.sqrt(vx * vx + vy * vy) || 1;
    const L = Math.min(17, d + .6), ex = cx + vx / d * L, ey = cy + vy / d * L;
    g.strokeStyle = fgL(FM.stick); g.lineWidth = 1.15; g.beginPath(); g.moveTo(cx - vx / d * 2.5, cy - vy / d * 2.5); g.lineTo(ex, ey); g.stroke();
    if (FG.lod >= 2) { g.fillStyle = fgL(FM.stick); g.beginPath(); g.ellipse(ex, ey, 1.05, 1.05, 0, 0, FIG_TAU); g.fill(); }
  } else if (R.item === FIG_IT.drum && FR.pose === 'lower') {
    g.strokeStyle = fgL(FM.stick); g.lineWidth = 1.15; g.beginPath(); g.moveTo(cx, cy - 1); g.lineTo(cx + sgn * 1.5, cy + 13); g.stroke();
  }
  if (FG.lod >= 1 && O.kind === 1) sbE(cx, cy, r, r * 1.08, 0, Math.PI * 1.5, Math.PI * .5, true);
}
// The back layer: coat tails, braid, bun, queue, the cloak and the fringe of a shawl seen from behind.
function fgBack(g, R, O) {
  const cy = Math.cos(R.yaw), sy = Math.sin(R.yaw), hx = FX[FJ_HEAD], hy = FY[FJ_HEAD], hh = R.hh;
  fgFrame();
  if (O.top === FT_TAIL || O.top === FT_COATEE) {
    const len = O.top === FT_TAIL ? FF.L * .82 : FF.L * .3, w = fgHalfW(R.hipW * .9, R.chD * .9);
    const bx = -sy * (R.chD + 1.5);                                   // tails hang behind: offset by the yaw
    g.fillStyle = fgS(O.topM); g.beginPath();
    g.moveTo(ffx(FF.L * .3, -w) + bx * .3, ffy(FF.L * .3, -w)); g.lineTo(ffx(-len, -w * .7) + bx, ffy(-len, -w * .7));
    g.lineTo(ffx(-len, w * .7) + bx, ffy(-len, w * .7)); g.lineTo(ffx(FF.L * .3, w) + bx * .3, ffy(FF.L * .3, w)); g.fill();
    if (O.top === FT_COATEE && FG.lod >= 2) {                         // white turnbacks of the marine's tails
      g.strokeStyle = fgL(FM.belt); g.lineWidth = 1; g.beginPath(); g.moveTo(ffx(-len * .2, 0) + bx, ffy(-len * .2, 0)); g.lineTo(ffx(-len, 0) + bx, ffy(-len, 0)); g.stroke();
    }
  }
  if (O.wrap === 2 && O.kind === 1) {                                 // the red cloak behind her, hood bunched at the neck
    const w0 = fgHalfW(R.shW * 1.25, R.chD * 1.3), w1 = fgHalfW(R.shW * 1.9, R.chD * 2);
    g.fillStyle = fgL(FM.cloak); g.beginPath(); fgTrunk(g, FF.L + 1, w0, -FF.L * .95, w1, 3); g.fill();
    if (FG.lod >= 1) fgTrunkBand(FF.L + 1, w0, -FF.L * .95, w1, 3);
  }
  const back = cy < -.2, lod = FG.lod;
  const hsp = Math.sin(R.hyaw), hcp = Math.cos(R.hyaw);
  if (O.hairSt === 3 && !(hcp > -.2 && hsp < .35)) {                  // Abigail's braid down her back (see fgHead)
    const bx0 = hx - hsp * hh * .3, by0 = hy + hh * .2, sw = Math.sin(FG.t * 1.7) * .8 + R.wind * 1.2;
    fgBraid(g, O, bx0, by0, bx0 - hsp * 1.5 + sw * .3, by0 + hh * .7, bx0 - hsp * 2.2 + sw, by0 + hh * 1.4, hh * .17);
  }
  if (O.queue && (back || Math.abs(sy) > .5)) {                       // a seaman's tarred queue
    g.strokeStyle = fgL(O.hair); g.lineWidth = 1.5; g.beginPath(); g.moveTo(hx - sy * hh * .3, hy + hh * .2); g.lineTo(hx - sy * hh * .45, hy + hh * .85); g.stroke();
  }
}
// The legs, skirt, bodice, apron, kerchief and wraps of the women.
function fgTorsoWoman(g, R, O) {
  fgFrame();
  const lod = FG.lod, cy = Math.cos(R.yaw), sy = Math.sin(R.yaw), hero = R.hero, L = FF.L;
  const aW = L * (hero ? .42 : .38);                                  // the high waist, just under the bust
  const wS = fgHalfW(R.shW + .6, R.chD * 1.05), wW = fgHalfW(R.shW * .76, R.chD * .95);
  // skirt: from the high waist to the hem (FJ_HEM in body space, projected), cross-sections are ellipses
  const wx = ffx(aW, 0), wy = ffy(aW, 0), hmx = FX[FJ_HEM], hmy = FY[FJ_HEM];
  const crouch = R.crouch, hw = fgHalfW(R.hh * (crouch ? 1.15 : .8) + .6, R.hh * (crouch ? 1.1 : .66)) + Math.abs(R.skirtSwing) * 1.5;
  const sw = R.skirtSwing * 2.2 * sy, wind = R.wind * 1.6;
  // shoes peeking out (drawn first; the skirt covers their heels)
  g.fillStyle = fgL(O.shoeM); g.beginPath();
  for (let i = 0; i < 2; i++) {
    const f = i ? FJ_FTL : FJ_FTR, fx = FX[f] + sy * 2.4, fy = FY[f] + .4;
    g.moveTo(fx + 2.6, fy); g.ellipse(fx, fy, 2.6 + Math.abs(sy) * 1.4, 1.35, 0, 0, FIG_TAU);
  }
  g.fill();
  const sk = O.gown;
  g.fillStyle = fgL(sk); g.beginPath();
  g.moveTo(wx - wW, wy);
  g.quadraticCurveTo(wx - wW - 1, (wy + hmy) * .5, hmx - hw + sw - wind * .3, hmy);
  g.quadraticCurveTo(hmx + sw * .5, hmy + hw * .2 + 1.2, hmx + hw + sw + wind, hmy - .6);
  g.quadraticCurveTo(wx + wW + 1 + wind * .3, (wy + hmy) * .5, wx + wW, wy); g.closePath(); g.fill();
  if (lod >= 1) {
    const k = FIG_TS.bw * 1.9;
    sbM(wx - wW + .3, wy + .5); sbQ(wx - wW - .7, (wy + hmy) * .5, hmx - hw + sw - wind * .3 + .4, hmy - .3);
    sbL(hmx - hw * (1 - k) + sw, hmy + hw * .08); sbQ(wx - wW * (1 - k), (wy + hmy) * .5, wx - wW * (1 - k * .8), wy + .5); sbZ();
  }
  if (lod >= 2) {                                                     // folds; lit folds on the indigo gown
    g.strokeStyle = fgS(sk); g.lineWidth = .7; g.beginPath();
    for (let i = -1; i <= 1; i++) { g.moveTo(wx + i * wW * .45, wy + 3); g.quadraticCurveTo(wx + i * wW * .6 + sw * .3, (wy + hmy) * .5, hmx + i * hw * .55 + sw + wind * .5, hmy - 1); }
    g.stroke();
    if (O.gownHi >= 0 && FIG_TS.bw > 0) { g.strokeStyle = fgL(O.gownHi); g.lineWidth = .9; g.beginPath(); g.moveTo(wx + wW * .62, wy + 4); g.quadraticCurveTo(wx + wW * .85, (wy + hmy) * .5, hmx + hw * .72 + sw + wind * .6, hmy - 1.5); g.stroke(); }
  }
  // apron (front of the skirt): from the high waist to below the knee
  if (O.apron >= 0 && cy > -.15) {
    const fr = Math.max(0, cy), ax = wx + sy * wW * .55, ab = wy + (hmy - wy) * .66, aw0 = wW * .78 * (.35 + .65 * fr), aw1 = (wW + (hw - wW) * .66) * .74 * (.35 + .65 * fr);
    const abx = ax + (hmx - wx) * .66 + sy * (hw - wW) * .5 + sw * .6 + wind * .4;
    g.fillStyle = fgL(O.apron); g.beginPath(); g.moveTo(ax - aw0, wy); g.lineTo(ax + aw0, wy); g.lineTo(abx + aw1, ab); g.quadraticCurveTo(abx, ab + 1.6, abx - aw1, ab); g.closePath(); g.fill();
    if (O.apronChk && lod >= 2 && aw0 * FG.dp / 100 > 3) {          // the blue check (art-spec: shows when z >= 2)
      g.save(); g.clip();
      g.strokeStyle = fgL(FM.apronChk); g.globalAlpha *= .55; g.lineWidth = 1.35; g.beginPath();
      for (let x = -aw1 - 1; x <= aw1 + 1; x += 2.7) { g.moveTo(ax + x * aw0 / aw1, wy); g.lineTo(abx + x, ab + 2); }
      for (let y = wy + 1.3; y < ab + 2; y += 2.7) { g.moveTo(ax - aw1 - 4, y); g.lineTo(ax + aw1 + 4, y); }
      g.stroke(); g.restore();
    }
    if (lod >= 1) { const k = FIG_TS.bw * 1.6; sbM(ax - aw0 + .2, wy); sbL(abx - aw1 + .3, ab); sbL(abx - aw1 * (1 - k), ab + .8); sbL(ax - aw0 * (1 - k), wy); sbZ(); }
    // apron strings blowing out to the leeward side (screen right, the wind of art-spec 1.6)
    if (lod >= 2) {
      const tx = wx + wW * .92, f = Math.sin(FG.t * 3.1 + R.seed) * .5;
      g.strokeStyle = fgL(O.apron); g.lineWidth = .8; g.beginPath(); g.moveTo(tx, wy + .8);
      g.quadraticCurveTo(tx + .6 + wind * .5, wy + 3.5, tx + .9 + wind * 1.1 + f, wy + 6.5); g.moveTo(tx, wy + .8); g.quadraticCurveTo(tx + 1.2 + wind * .5, wy + 3, tx + 1.8 + wind * .9 - f, wy + 5.2); g.stroke();
    }
  }
  // bodice
  g.fillStyle = fgL(sk); g.beginPath(); fgTrunk(g, L, wS, aW, wW, 2.2); g.fill();
  if (lod >= 1) fgTrunkBand(L, wS, aW, wW, 2.2);
  // a high-waist seam
  if (lod >= 2) { g.strokeStyle = fgD(sk); g.lineWidth = .55; g.beginPath(); g.moveTo(ffx(aW, -wW), ffy(aW, -wW)); g.lineTo(ffx(aW, wW), ffy(aW, wW)); g.stroke(); }
  // kerchief tucked into the bodice (front) or its point down the back
  if (O.kerchief && O.wrap !== 1) {
    g.fillStyle = fgL(FM.kerchief); g.beginPath();
    if (cy > -.2) {
      const nW = wS * .48, f = Math.max(.2, cy);
      g.moveTo(ffx(L + .8, -nW), ffy(L + .8, -nW)); g.quadraticCurveTo(ffx(L, -wS * .98), ffy(L, -wS * .98), ffx(L - 4.5, -wS * .9), ffy(L - 4.5, -wS * .9));
      g.quadraticCurveTo(ffx(L - 8, -wS * .4 * f), ffy(L - 8, -wS * .4 * f), ffx(aW + 1.5, sy * 2), ffy(aW + 1.5, sy * 2));
      g.quadraticCurveTo(ffx(L - 8, wS * .4 * f), ffy(L - 8, wS * .4 * f), ffx(L - 4.5, wS * .9), ffy(L - 4.5, wS * .9));
      g.quadraticCurveTo(ffx(L, wS * .98), ffy(L, wS * .98), ffx(L + .8, nW), ffy(L + .8, nW)); g.closePath();
    } else {
      g.moveTo(ffx(L + .5, -wS * .95), ffy(L + .5, -wS * .95)); g.lineTo(ffx(L + .5, wS * .95), ffy(L + .5, wS * .95)); g.lineTo(ffx(aW + 3, 0), ffy(aW + 3, 0)); g.closePath();
    }
    g.fill();
    if (lod >= 2 && cy > -.2) {                                       // the crossing edge
      g.strokeStyle = fgS(FM.kerchief); g.lineWidth = .5; g.beginPath(); g.moveTo(ffx(L - 4.5, wS * .9), ffy(L - 4.5, wS * .9)); g.quadraticCurveTo(ffx(L - 8, wS * .2), ffy(L - 8, wS * .2), ffx(aW + 2, -wS * .1), ffy(aW + 2, -wS * .1)); g.stroke();
    }
  }
  // wraps for the cool of the evening: a shawl crossed over the bust and tied behind, or the cloak's front edges
  if (O.wrap === 1) {
    const m = R.seed & 1 ? FM.shawlGry : FM.shawl, nW = wS * .45;
    g.fillStyle = fgL(m); g.beginPath();
    g.moveTo(ffx(L + 1.2, -nW), ffy(L + 1.2, -nW)); g.quadraticCurveTo(ffx(L + .5, -wS - 1.2), ffy(L + .5, -wS - 1.2), ffx(L - 6, -wS - .8), ffy(L - 6, -wS - .8));
    g.lineTo(ffx(aW - 1, -wW * .3), ffy(aW - 1, -wW * .3)); g.lineTo(ffx(aW - 1, wW * .3), ffy(aW - 1, wW * .3));
    g.lineTo(ffx(L - 6, wS + .8), ffy(L - 6, wS + .8)); g.quadraticCurveTo(ffx(L + .5, wS + 1.2), ffy(L + .5, wS + 1.2), ffx(L + 1.2, nW), ffy(L + 1.2, nW)); g.closePath(); g.fill();
    if (lod >= 1) fgTrunkBand(L, wS + 1, aW, wW * .5, 2);
    if (lod >= 2) {
      g.strokeStyle = fgL(R.seed & 1 ? FM.shawlGry : FM.shawlBd); g.lineWidth = .9; g.beginPath();
      g.moveTo(ffx(L - 6, -wS - .4), ffy(L - 6, -wS - .4)); g.lineTo(ffx(aW - .6, -wW * .25), ffy(aW - .6, -wW * .25));
      g.moveTo(ffx(L - 6, wS + .4), ffy(L - 6, wS + .4)); g.lineTo(ffx(aW - .6, wW * .25), ffy(aW - .6, wW * .25)); g.stroke();
    }
  } else if (O.wrap === 2) {
    g.strokeStyle = fgL(FM.cloak); g.lineWidth = 3.2; g.beginPath();
    g.moveTo(ffx(L + .5, -wS * .7), ffy(L + .5, -wS * .7)); g.lineTo(ffx(L - 12, -wS - .5), ffy(L - 12, -wS - .5));
    g.moveTo(ffx(L + .5, wS * .7), ffy(L + .5, wS * .7)); g.lineTo(ffx(L - 12, wS + .5), ffy(L - 12, wS + .5)); g.stroke();
    if (lod >= 2) { g.fillStyle = fgL(FM.kerchief); g.beginPath(); g.ellipse(ffx(L + .3, 0), ffy(L + .3, 0), 1.2, .9, 0, 0, FIG_TAU); g.fill(); }
  }
  // the drum's sling, over the right shoulder to the left hip
  if (R.item === FIG_IT.drum && lod >= 1) {
    g.strokeStyle = fgL(FM.tug); g.lineWidth = 1.5; g.beginPath(); g.moveTo(FX[FJ_SHR] * .8 + FF.nx * .2, FY[FJ_SHR] + .5); g.lineTo(FX[FJ_DRM], FY[FJ_DRM] - R.hh * .45); g.stroke();
  }
  // rim along the shoulders
  if (lod >= 1) { rbM(ffx(L - 2.2, -wS), ffy(L - 2.2, -wS)); rbQ(ffx(L, -wS), ffy(L, -wS), ffx(L + .6, -wS * .5), ffy(L + .6, -wS * .5)); }
}
// The coats, jackets, shirts, belts and sashes of the men.
function fgTorsoMan(g, R, O) {
  fgFrame();
  const lod = FG.lod, cy = Math.cos(R.yaw), sy = Math.sin(R.yaw), L = FF.L, front = cy > .25, back = cy < -.25;
  const wS = fgHalfW(R.shW + 1, R.chD * 1.1), wW = fgHalfW(R.shW * .78, R.chD), wH = fgHalfW(R.hipW * 1.1 + 1, R.chD * 1.05);
  const top = O.top, m = top === FT_SHIRT ? O.shirtM : O.topM;
  const bot = top === FT_LONG ? -L * .62 : top === FT_FROCK ? -L * .48 : top === FT_JACKET || top === FT_COATEE ? -3 : top === FT_TAIL ? L * .2 : -2;
  const wB = top === FT_LONG || top === FT_FROCK ? fgHalfW(R.hipW * 1.5 + 2, R.chD * 1.5) : wH;
  // shirt and waistcoat under an open or cutaway coat
  if (top === FT_TAIL) {
    g.fillStyle = fgL(O.vestM >= 0 ? O.vestM : FM.white); g.beginPath(); fgTrunk(g, L - 1, wS * .7, -2, wH * .95, 2); g.fill();
  }
  g.fillStyle = fgL(m); g.beginPath(); fgTrunk(g, L, wS, bot, top === FT_TAIL ? wW : wB, 3);
  if (top === FT_TAIL && front) {                                    // cut away in front: two narrow fronts down to the waist
    g.fill(); g.fillStyle = fgL(O.vestM >= 0 ? O.vestM : FM.white); g.beginPath();
    g.moveTo(ffx(L - 4, -wS * .22), ffy(L - 4, -wS * .22)); g.lineTo(ffx(L - 4, wS * .22), ffy(L - 4, wS * .22)); g.lineTo(ffx(bot - 1, wW * .5), ffy(bot - 1, wW * .5));
    g.lineTo(ffx(-2, wH * .5), ffy(-2, wH * .5)); g.lineTo(ffx(-2, -wH * .5), ffy(-2, -wH * .5)); g.lineTo(ffx(bot - 1, -wW * .5), ffy(bot - 1, -wW * .5)); g.closePath();
  }
  g.fill();
  if (lod >= 1) fgTrunkBand(L, wS, bot, top === FT_TAIL ? wW : wB, 3);
  if (top === FT_SHIRT && O.shirtChk && lod >= 3) {
    g.save(); g.beginPath(); fgTrunk(g, L, wS, bot, wB, 3); g.clip();
    g.strokeStyle = fgL(FM.shirtW); g.globalAlpha *= .6; g.lineWidth = 1; g.beginPath();
    for (let x = -wS; x <= wS; x += 2.4) { g.moveTo(ffx(L + 2, x), ffy(L + 2, x)); g.lineTo(ffx(bot - 2, x), ffy(bot - 2, x)); }
    for (let a = bot; a <= L + 2; a += 2.4) { g.moveTo(ffx(a, -wS - 2), ffy(a, -wS - 2)); g.lineTo(ffx(a, wS + 2), ffy(a, wS + 2)); }
    g.stroke(); g.restore();
  }
  // trousers' waistband under a shirt
  if (top === FT_SHIRT && lod >= 2) { g.strokeStyle = fgS(O.lowM); g.lineWidth = 1.6; g.beginPath(); g.moveTo(ffx(-1, -wH), ffy(-1, -wH)); g.lineTo(ffx(-1, wH), ffy(-1, wH)); g.stroke(); }
  if (front && lod >= 1) {
    const f = cy, o = sy * wS * .35;                                  // the front's centre moves with the yaw
    if (top === FT_JACKET || top === FT_LONG || top === FT_FROCK) {   // the open neck: shirt and neckerchief
      g.fillStyle = fgL(O.shirtM); g.beginPath(); g.moveTo(ffx(L + .5, o - wS * .3 * f), ffy(L + .5, o - wS * .3 * f)); g.lineTo(ffx(L + .5, o + wS * .3 * f), ffy(L + .5, o + wS * .3 * f));
      g.lineTo(ffx(L * .55, o), ffy(L * .55, o)); g.closePath(); g.fill();
      if (O.vestM >= 0 && top !== FT_FROCK && lod >= 2) {
        g.fillStyle = fgL(O.vestM); g.beginPath(); g.moveTo(ffx(L - 4, o - wS * .22 * f), ffy(L - 4, o - wS * .22 * f)); g.lineTo(ffx(L - 4, o + wS * .22 * f), ffy(L - 4, o + wS * .22 * f));
        g.lineTo(ffx(-1, o + wH * .3 * f), ffy(-1, o + wH * .3 * f)); g.lineTo(ffx(-1, o - wH * .3 * f), ffy(-1, o - wH * .3 * f)); g.closePath(); g.fill();
      }
    }
    if (top === FT_FROCK && lod >= 2) {                               // the frock's fringed cape and belt
      g.strokeStyle = fgS(O.topM); g.lineWidth = .7; g.beginPath(); g.moveTo(ffx(L - 7, -wS), ffy(L - 7, -wS)); g.quadraticCurveTo(ffx(L - 10, o), ffy(L - 10, o), ffx(L - 7, wS), ffy(L - 7, wS)); g.stroke();
      g.strokeStyle = fgL(FM.leather); g.lineWidth = 1.6; g.beginPath(); g.moveTo(ffx(L * .2, -wW), ffy(L * .2, -wW)); g.lineTo(ffx(L * .2, wW), ffy(L * .2, wW)); g.stroke();
    }
    if (O.lapelM >= 0 && lod >= 1) {                                  // facings: the marine's lapels, the officer's lapels
      g.fillStyle = fgL(O.lapelM); g.beginPath();
      for (let sgn = -1; sgn <= 1; sgn += 2) {
        const a = o + sgn * wS * .12 * f, b = o + sgn * wS * .5 * f;
        g.moveTo(ffx(L - 1, a), ffy(L - 1, a)); g.lineTo(ffx(L - 1.5, b), ffy(L - 1.5, b)); g.lineTo(ffx(L * .42, o + sgn * wW * .42 * f), ffy(L * .42, o + sgn * wW * .42 * f)); g.lineTo(ffx(L * .42, o + sgn * wW * .1 * f), ffy(L * .42, o + sgn * wW * .1 * f)); g.closePath();
      }
      g.fill();
      if (O.edgeM >= 0 && lod >= 2) {                                 // white edging at the lapels
        g.strokeStyle = fgL(O.edgeM); g.lineWidth = .5; g.beginPath();
        for (let sgn = -1; sgn <= 1; sgn += 2) { g.moveTo(ffx(L - 1.5, o + sgn * wS * .5 * f), ffy(L - 1.5, o + sgn * wS * .5 * f)); g.lineTo(ffx(L * .42, o + sgn * wW * .42 * f), ffy(L * .42, o + sgn * wW * .42 * f)); }
        g.stroke();
      }
    }
    if (O.buttonM >= 0 && lod >= 2) {
      g.fillStyle = fgL(O.buttonM); g.beginPath();
      const two = O.lapelM >= 0;
      for (let i = 0; i < 5; i++) {
        const a = L - 4 - i * (L * .5 - 4) / 4;
        if (two) { for (let sgn = -1; sgn <= 1; sgn += 2) { const b = o + sgn * wW * .36 * f; g.moveTo(ffx(a, b) + .6, ffy(a, b)); g.ellipse(ffx(a, b), ffy(a, b), .6, .6, 0, 0, FIG_TAU); } }
        else if (i < 4) { const b = o + wW * .1 * f; g.moveTo(ffx(a, b) + .55, ffy(a, b)); g.ellipse(ffx(a, b), ffy(a, b), .55, .55, 0, 0, FIG_TAU); }
      }
      g.fill();
    }
  }
  if (O.belts && lod >= 1 && !(sy > .9 || sy < -.9)) {                // white crossbelts, front and back, with the brass plate
    const f = Math.abs(cy), o = sy * wS * .35 * (front ? 1 : -1);
    g.strokeStyle = fgL(FM.belt); g.lineWidth = 1.5; g.beginPath();
    g.moveTo(ffx(L - 1.5, -wS * .62 * f + o), ffy(L - 1.5, -wS * .62 * f + o)); g.lineTo(ffx(-1, wH * .85 * f + o), ffy(-1, wH * .85 * f + o));
    g.moveTo(ffx(L - 1.5, wS * .62 * f + o), ffy(L - 1.5, wS * .62 * f + o)); g.lineTo(ffx(-1, -wH * .85 * f + o), ffy(-1, -wH * .85 * f + o)); g.stroke();
    if (front && lod >= 2) { const a = L * .52; g.fillStyle = fgL(FM.brass); g.beginPath(); g.ellipse(ffx(a, o * .6), ffy(a, o * .6), 1.3, 1.1, 0, 0, FIG_TAU); g.fill(); }
  }
  if (O.sash && lod >= 1) {                                           // the militia officer's red sash
    g.strokeStyle = fgL(FM.sash); g.lineWidth = 2.6; g.beginPath(); g.moveTo(ffx(L * .1, -wW), ffy(L * .1, -wW)); g.lineTo(ffx(L * .1, wW), ffy(L * .1, wW)); g.stroke();
    if (lod >= 2) { g.lineWidth = 1.2; g.beginPath(); g.moveTo(ffx(L * .1, -wW * .7), ffy(L * .1, -wW * .7)); g.lineTo(ffx(-L * .35, -wW * .95), ffy(-L * .35, -wW * .95)); g.stroke(); }
  }
  if (O.collarM >= 0 && lod >= 2) {                                   // a standing collar (marines, the midshipman's white patches)
    g.fillStyle = fgL(O.collarM); g.beginPath();
    if (O.collarM === FM.white && front) {
      for (let sgn = -1; sgn <= 1; sgn += 2) { const b = sy * wS * .3 + sgn * wS * .34; g.moveTo(ffx(L - .5, b - 1), ffy(L - .5, b - 1)); g.lineTo(ffx(L - .5, b + 1), ffy(L - .5, b + 1)); g.lineTo(ffx(L - 3, b + 1), ffy(L - 3, b + 1)); g.lineTo(ffx(L - 3, b - 1), ffy(L - 3, b - 1)); g.closePath(); }
    } else { g.moveTo(ffx(L + 1.6, -wS * .4), ffy(L + 1.6, -wS * .4)); g.lineTo(ffx(L + 1.6, wS * .4), ffy(L + 1.6, wS * .4)); g.lineTo(ffx(L - 1.2, wS * .46), ffy(L - 1.2, wS * .46)); g.lineTo(ffx(L - 1.2, -wS * .46), ffy(L - 1.2, -wS * .46)); g.closePath(); }
    g.fill();
  }
  if (O.neckM >= 0 && front && lod >= 1) {                            // a knotted neckerchief
    const o = sy * wS * .35;
    g.fillStyle = fgL(O.neckM); g.beginPath(); g.ellipse(ffx(L + .4, o), ffy(L + .4, o), wS * .26, 1.5, Math.atan2(FF.vy, FF.vx), 0, FIG_TAU); g.fill();
    if (lod >= 2) { g.strokeStyle = fgL(O.neckM); g.lineWidth = .9; g.beginPath(); g.moveTo(ffx(L - .5, o), ffy(L - .5, o)); g.lineTo(ffx(L - 5, o - 1), ffy(L - 5, o - 1)); g.moveTo(ffx(L - .5, o), ffy(L - .5, o)); g.lineTo(ffx(L - 4.5, o + 1.3), ffy(L - 4.5, o + 1.3)); g.stroke(); }
  }
  if (back && lod >= 2) { g.strokeStyle = fgS(m); g.lineWidth = .5; g.beginPath(); g.moveTo(ffx(L - 1, 0), ffy(L - 1, 0)); g.lineTo(ffx(bot + 1, 0), ffy(bot + 1, 0)); g.stroke(); }
  if (lod >= 1) { rbM(ffx(L - 3, -wS), ffy(L - 3, -wS)); rbQ(ffx(L, -wS), ffy(L, -wS), ffx(L + .5, -wS * .5), ffy(L + .5, -wS * .5)); }
}
// The head: neck, back hair, skull, hair, face and hat.
function fgHead(g, R, O) {
  const hx = FX[FJ_HEAD], hy = FY[FJ_HEAD], hh = R.hh, ry = hh * .5, psi = R.hyaw, sp = Math.sin(psi), cp = Math.cos(psi);
  const rx = hh * (.41 + .07 * Math.abs(sp)), lod = FG.lod, woman = O.kind === 1, faceOK = FG.headPx >= 8 && lod >= 1;
  const skin = O.skin, hat = R.hatInHand ? FH_NONE : O.hat, hm = O.hair, back = cp < -.3;
  FG.warm = 1;                                                         // this part's shade is flushed with the warm multiply
  // neck
  g.strokeStyle = fgL(skin); g.lineWidth = hh * (woman ? .26 : .33); g.beginPath(); g.moveTo(FX[FJ_NECK], FY[FJ_NECK] + 1.2); g.lineTo(hx + sp * hh * .06, hy + ry * .62); g.stroke();
  // Rebecca's knot, high at the back of the crown (in front of the hair when seen from behind)
  const kx = hx - sp * rx * .88, ky = hy - ry * (.5 + .36 * (1 - Math.abs(sp))) - (back ? ry * .02 : 0);
  if (O.hairSt === 2 && !back) { g.fillStyle = fgL(hm); g.beginPath(); g.ellipse(kx, ky, ry * .4, ry * .34, 0, 0, FIG_TAU); g.fill(); }
  // Abigail's braid: over the front of her left shoulder while that shoulder faces us, else down her back (fgBack)
  if (O.hairSt === 3 && cp > -.2 && sp < .35) {
    const aL = psi + Math.PI / 2, sx = hx + rx * .8 * Math.sin(aL), sy = hy + ry * .3, sw = Math.sin(FG.t * 1.9) * .5 + R.wind * .8;
    const ex = FX[FJ_SHL] * .62 + FX[FJ_NECK] * .38 + sw, ey = FY[FJ_SHL] + hh * 1.05;
    fgBraid(g, O, sx, sy, (sx + ex) * .5 + (FX[FJ_SHL] - FX[FJ_NECK]) * .25, (sy + ey) * .5 - hh * .1, ex, ey, hh * .17);
  }
  // ears (men, short hair), behind the skull
  if (!woman && lod >= 2) {
    g.fillStyle = fgL(skin); g.beginPath();
    for (let sgn = -1; sgn <= 1; sgn += 2) { const a = psi - sgn * 1.57, c = Math.cos(a); if (c > -.2 && c < .97) { const ex = hx + rx * .98 * Math.sin(a); g.moveTo(ex + 1.1, hy + ry * .12); g.ellipse(ex, hy + ry * .12, 1.1, 1.7, 0, 0, FIG_TAU); } }
    g.fill();
  }
  // skull and face
  g.fillStyle = fgL(skin); g.beginPath(); g.ellipse(hx, hy, rx, ry, R.htilt, 0, FIG_TAU);
  if (Math.abs(sp) > .55 && cp > -.3) {                               // nose and chin in profile
    const s = sp > 0 ? 1 : -1, nx0 = hx + s * rx * .97;
    g.moveTo(nx0, hy - ry * .05); g.lineTo(nx0 + s * hh * .085, hy + ry * .26); g.lineTo(nx0 - s * .2, hy + ry * .36); g.closePath();
  }
  g.fill();
  // the shade: one crescent on the side away from the key light, over face and hair alike (flushed after the hat)
  if (lod >= 1 && FIG_TS.bw > 0) {
    const oy = hy - ry * .05, orx = rx * 1.07, ory = ry * 1.06, k = Math.max(.08, 1 - FIG_TS.bw * 1.2);
    sbE(hx, oy, orx, ory, R.htilt, Math.PI * 1.5, Math.PI * .5, true); sbE(hx, oy, orx * k, ory, R.htilt, Math.PI * .5, Math.PI * 1.5, false, true); sbZ();
  }
  // hair: drawn back from a centre parting over the tops of the ears (women), short (men)
  if (hat !== FH_CLOSE || cp > -.2) {
    g.fillStyle = fgL(hm); g.beginPath();
    if (back) {                                                       // from behind: the whole head
      g.ellipse(hx, hy - ry * .06, rx * 1.04, ry * 1.0, 0, 0, FIG_TAU);
    } else {
      const hd = woman ? .12 : .3, hc = woman ? -.5 : -.58, o = -sp * rx * .1;
      g.ellipse(hx + o, hy - ry * .08, rx * 1.05, ry * 1.02, 0, Math.PI * .97, Math.PI * 2.03);
      g.lineTo(hx + rx * 1.03 + o, hy + ry * hd * (1 - Math.max(0, sp) * .6));
      g.quadraticCurveTo(hx + sp * rx * .42 + rx * .62, hy - ry * .6, hx + sp * rx * .45, hy + ry * hc);
      g.quadraticCurveTo(hx + sp * rx * .42 - rx * .62, hy - ry * .6, hx - rx * 1.03 + o, hy + ry * hd * (1 + Math.min(0, sp) * .6));
      g.closePath();
    }
    g.fill();
    if (O.hairSt === 2 && back) {                                     // the knot from behind, with the hair drawn up into it
      g.fillStyle = fgL(hm); g.beginPath(); g.ellipse(kx, ky, ry * .42, ry * .36, 0, 0, FIG_TAU); g.fill();
      if (lod >= 2) { g.strokeStyle = fgD(hm); g.lineWidth = .45; g.beginPath(); g.ellipse(kx, ky, ry * .24, ry * .2, 0, 0, FIG_TAU); for (let i = -1; i <= 1; i++) { g.moveTo(hx + i * rx * .55, hy + ry * .55); g.quadraticCurveTo(hx + i * rx * .45, hy - ry * .2, kx + i * ry * .2, ky + ry * .3); } g.stroke(); }
    }
    if (lod >= 2 && !back && (O.hairSt === 2 || O.hairSt === 3 || O.hairSt === 4)) {
      // the centre parting
      g.strokeStyle = fgD(hm); g.lineWidth = .45; g.beginPath(); g.moveTo(hx + sp * rx * .45, hy - ry * .5); g.lineTo(hx + sp * rx * .18, hy - ry * .98); g.stroke();
      // Rebecca's small curls at the temples
      if (O.hairSt === 2 && Math.abs(sp) < .5) {
        g.fillStyle = fgL(hm); g.beginPath();
        for (let sgn = -1; sgn <= 1; sgn += 2) {
          const a = psi - sgn * .95, c = Math.cos(a); if (c < .12) continue;
          const cx = hx + rx * .9 * Math.sin(a), r1 = ry * .12 * (.5 + .5 * c);
          g.moveTo(cx + r1, hy - ry * .3); g.ellipse(cx, hy - ry * .3, r1, ry * .13, 0, 0, FIG_TAU);
          g.moveTo(cx + sgn * .25 + r1 * .8, hy - ry * .08); g.ellipse(cx + sgn * .25, hy - ry * .08, r1 * .8, ry * .11, 0, 0, FIG_TAU);
        }
        g.fill();
      }
    }
  }
  // face
  if (faceOK && cp > -.12) fgFace(g, R, O, hx, hy, rx, ry, psi);
  else if (lod >= 1 && cp > .2 && woman) {                            // a hint of eyes at mid sizes
    g.fillStyle = fgD(skin); g.globalAlpha *= .5; g.fillRect(hx + sp * rx * .55 - rx * .45, hy + ry * .05, rx * .9, ry * .12); g.globalAlpha *= 2;
  }
  // hat
  if (hat) fgHat(g, R, O, hat, hx, hy - ry * .02, rx, ry, sp, cp);
  // rim on the crown
  if (lod >= 1) rbE(hx, hy, rx, ry, 0, Math.PI * 1.05, Math.PI * 1.45, false);
}
// A plaited braid from (sx, sy) through (cx, cy) to (ex, ey), w wide, with a ribbon tie at the end.
function fgBraid(g, O, sx, sy, cx, cy, ex, ey, w) {
  const hm = O.hair;
  g.strokeStyle = fgL(hm); g.lineWidth = w; g.beginPath(); g.moveTo(sx, sy); g.quadraticCurveTo(cx, cy, ex, ey); g.stroke();
  if (FG.lod >= 2) {                                                  // the plaits: short creases, alternating sides
    g.strokeStyle = fgD(hm); g.lineWidth = w * .13; g.beginPath();
    for (let i = 2; i < 9; i++) {
      const t = i / 9.5, u = 1 - t, x = u * u * sx + 2 * u * t * cx + t * t * ex, y = u * u * sy + 2 * u * t * cy + t * t * ey;
      let tx = 2 * u * (cx - sx) + 2 * t * (ex - cx), ty = 2 * u * (cy - sy) + 2 * t * (ey - cy); const tl = Math.sqrt(tx * tx + ty * ty) || 1; tx /= tl; ty /= tl;
      const s = i & 1 ? 1 : -1, nx = -ty * s * w * .48, ny = tx * s * w * .48;
      g.moveTo(x + nx, y + ny); g.lineTo(x - nx * .15 + tx * w * .45, y - ny * .15 + ty * w * .45);
    }
    g.stroke();
    g.fillStyle = fgL(FM.hoop); g.beginPath(); g.ellipse(ex, ey, w * .62, w * .36, 0, 0, FIG_TAU); g.fill();
    g.fillStyle = fgL(hm); g.beginPath(); g.moveTo(ex - w * .42, ey + w * .25); g.lineTo(ex + w * .1, ey + w * 1.5); g.lineTo(ex + w * .42, ey + w * .25); g.closePath(); g.fill();
  }
}
function fgFace(g, R, O, hx, hy, rx, ry, psi) {
  const lod = FG.lod, big = FG.headPx >= 17, hh = R.hh, woman = O.kind === 1, sp = Math.sin(psi);
  const ey = hy + ry * .12 - R.nod * 2;
  // eyes (closed on a blink, or narrowed when straining)
  g.fillStyle = fgL(FM.eye); g.strokeStyle = fgL(FM.eye); g.lineWidth = .55; g.beginPath();
  let ex0 = 0, ex1 = 0, n = 0;
  for (let sgn = -1; sgn <= 1; sgn += 2) {
    const a = psi - sgn * .42, c = Math.cos(a); if (c < .18) continue;
    const ex = hx + rx * .93 * Math.sin(a) + R.eyes * .5, w = hh * (woman ? .052 : .045) * (.45 + .55 * c), h = hh * (woman ? .068 : .058);
    if (n === 0) ex0 = ex; else ex1 = ex; n++;
    if (R.blink > .5 || R.mouth === 4) { g.moveTo(ex - w * 1.2, ey); g.quadraticCurveTo(ex, ey + h * .5, ex + w * 1.2, ey); }
    else { g.moveTo(ex + w, ey); g.ellipse(ex, ey, w, h, 0, 0, FIG_TAU); }
  }
  if (R.blink > .5 || R.mouth === 4) g.stroke(); else g.fill();
  if (big && R.blink <= .5 && R.mouth !== 4) {                        // a catch-light in each eye
    g.fillStyle = fgL(FM.eyeW); g.beginPath();
    for (let i = 0; i < n; i++) { const ex = (i ? ex1 : ex0) + hh * .016; g.moveTo(ex + hh * .016, ey - hh * .02); g.ellipse(ex, ey - hh * .02, hh * .016, hh * .016, 0, 0, FIG_TAU); }
    g.fill();
  }
  // brows: 1 raised (worry, looking), 2 sad, -1 set (effort)
  if (lod >= 2) {
    g.strokeStyle = fgD(O.hair === FM.hairGry ? FM.hairBrn : O.hair); g.lineWidth = hh * .035; g.beginPath();
    const by = ey - hh * .11 - (R.brow === 1 ? hh * .03 : 0);
    for (let i = 0; i < n; i++) {
      const ex = i ? ex1 : ex0, side = ex < hx + rx * sp * .9 ? -1 : 1, inner = R.brow === 1 || R.brow === 2 ? -hh * .035 : R.brow === -1 ? hh * .03 : 0;
      g.moveTo(ex - side * hh * .07, by + (R.brow === 2 ? hh * .02 : 0)); g.lineTo(ex + side * hh * .045, by + inner * -side * side);
    }
    g.stroke();
  }
  // nose: a shade on the shaded side, and the tip
  const nx = hx + rx * .96 * sp, ny = hy + ry * .34;
  if (lod >= 2 && Math.abs(sp) < .6) { g.strokeStyle = fgD(O.skin); g.lineWidth = hh * .03; g.beginPath(); g.moveTo(nx - hh * .025, ey + hh * .04); g.quadraticCurveTo(nx - hh * .05, ny, nx + hh * .01, ny + hh * .01); g.stroke(); }
  // cheeks
  if (woman && lod >= 2) {
    g.fillStyle = fgL(FM.cheek); const ga = g.globalAlpha; g.globalAlpha = ga * .32; g.beginPath();
    for (let sgn = -1; sgn <= 1; sgn += 2) { const a = psi - sgn * .78, c = Math.cos(a); if (c > .2) { const cx = hx + rx * .86 * Math.sin(a); g.moveTo(cx + hh * .07, ny); g.ellipse(cx, ny, hh * .07 * c, hh * .05, 0, 0, FIG_TAU); } }
    g.fill(); g.globalAlpha = ga;
  }
  // mouth: 0 calm, 1 at the fife, 2 smile, 3 open cheer, 4 strain, 5 calling
  const mx = hx + rx * (Math.abs(sp) > .6 ? .74 : .9) * sp, my = hy + ry * .6, mw = hh * .085 * (.35 + .65 * Math.cos(psi));
  const mo = R.mouth;
  if (mo === 3 || mo === 5) {
    g.fillStyle = fgL(FM.mouthIn); g.beginPath(); g.ellipse(mx, my + (mo === 3 ? hh * .01 : 0), mo === 3 ? mw * 1.05 : mw * .6, mo === 3 ? hh * .06 : hh * .05, 0, 0, FIG_TAU); g.fill();
  } else if (mo !== 1) {
    g.strokeStyle = fgL(mo === 4 ? FM.mouthIn : FM.lips); g.lineWidth = hh * (lod >= 3 ? .032 : .04); g.beginPath();
    if (mo === 2) { g.moveTo(mx - mw, my - hh * .01); g.quadraticCurveTo(mx, my + hh * .05, mx + mw, my - hh * .01); }
    else if (R.brow === 2) { g.moveTo(mx - mw * .8, my + hh * .02); g.quadraticCurveTo(mx, my - hh * .02, mx + mw * .8, my + hh * .02); }
    else { g.moveTo(mx - mw * .75, my); g.quadraticCurveTo(mx, my + hh * .02, mx + mw * .75, my); }
    g.stroke();
  } else if (big) {                                                   // pursed lips at the embouchure
    g.fillStyle = fgL(FM.lips); g.beginPath(); g.ellipse(mx + hh * .01, my - hh * .02, mw * .5, hh * .035, 0, 0, FIG_TAU); g.fill();
  }
}
function fgHat(g, R, O, hat, hx, hy, rx, ry, sp, cp) {
  const m = O.hatM, lod = FG.lod, top = hy - ry, tilt = R.htilt;
  g.fillStyle = fgL(m); g.beginPath();
  switch (hat) {
    case FH_ROUND: case FH_TALL: case FH_MID: case FH_MARINE: {
      const ch = hat === FH_TALL ? ry * 1.05 : hat === FH_MARINE ? ry * .85 : ry * .62, by = top + ry * .42, bw = rx * (hat === FH_MID ? 1.32 : 1.42);
      g.ellipse(hx, by, bw, ry * .22, tilt, 0, FIG_TAU);                  // brim
      g.moveTo(hx - rx * .86, by); g.lineTo(hx - rx * .8, by - ch); g.quadraticCurveTo(hx, by - ch - ry * .2, hx + rx * .8, by - ch); g.lineTo(hx + rx * .86, by); g.closePath();
      g.fill();
      if (m === FM.tar && lod >= 1) { g.fillStyle = fgL(FM.tarHi); g.beginPath(); g.ellipse(hx + rx * .5, by - ch * .55, rx * .14, ch * .36, 0, 0, FIG_TAU); g.fill(); }
      if (lod >= 2 && (hat === FH_MARINE || hat === FH_MID)) {
        // black cockade on the left side, and for the marine a white tuft on the left (art-spec 1.12)
        const lx = hx + cp * rx * .78, ly = by - ch * .45;
        if (cp > -.6) { g.fillStyle = fgL(FM.black); g.beginPath(); g.ellipse(lx, ly, rx * .2 * Math.max(.3, Math.abs(cp)), rx * .2, 0, 0, FIG_TAU); g.fill(); }
        if (hat === FH_MARINE) { g.fillStyle = fgL(FM.belt); g.beginPath(); g.ellipse(lx + cp * .6, by - ch - ry * .15, rx * .16, ry * .32, cp * .3, 0, FIG_TAU); g.fill(); }
      } else if (hat === FH_MARINE && lod >= 1) {
        g.fillStyle = fgL(FM.belt); g.beginPath(); g.ellipse(hx + cp * rx * .78, by - ch - ry * .1, rx * .18, ry * .3, 0, 0, FIG_TAU); g.fill();
      }
      if (lod >= 2 && m !== FM.tar && hat !== FH_MARINE) { g.strokeStyle = fgD(m); g.lineWidth = ry * .14; g.beginPath(); g.moveTo(hx - rx * .85, by - ry * .1); g.lineTo(hx + rx * .85, by - ry * .1); g.stroke(); }
      if (lod >= 1) { sbM(hx - rx * .4, by); sbL(hx - rx * .3, by - ch - ry * .05); sbL(hx - rx * .8 + .2, by - ch); sbL(hx - rx * .86 + .2, by); sbZ(); }
      break;
    }
    case FH_STRAW: {
      const by = top + ry * .4;
      g.ellipse(hx, by, rx * 1.75, ry * .26, tilt, 0, FIG_TAU); g.moveTo(hx - rx * .8, by); g.lineTo(hx - rx * .74, by - ry * .55); g.quadraticCurveTo(hx, by - ry * .72, hx + rx * .74, by - ry * .55); g.lineTo(hx + rx * .8, by); g.closePath(); g.fill();
      if (lod >= 1) { g.strokeStyle = fgL(FM.black); g.lineWidth = ry * .14; g.beginPath(); g.moveTo(hx - rx * .8, by - ry * .1); g.lineTo(hx + rx * .8, by - ry * .1); g.stroke(); }
      break;
    }
    case FH_KNIT: {
      const by = top + ry * .55, flop = -sp * rx * .9 + (cp < 0 ? 0 : rx * .3);
      g.moveTo(hx - rx * 1.04, by); g.quadraticCurveTo(hx - rx * 1.1, top - ry * .5, hx + flop * .3, top - ry * .45); g.quadraticCurveTo(hx + flop + rx * .3, top - ry * .3, hx + flop * 1.2 + rx * .2, by - ry * .1);
      g.lineTo(hx + rx * 1.04, by); g.closePath(); g.fill();
      if (lod >= 2) { g.strokeStyle = fgS(m); g.lineWidth = ry * .2; g.beginPath(); g.moveTo(hx - rx * 1.02, by - ry * .06); g.lineTo(hx + rx * 1.02, by - ry * .06); g.stroke(); }
      break;
    }
    case FH_BICORNE: case FH_CHAPEAU: {
      // fore-and-aft (the RN lieutenant): a crescent in profile, a narrow upright shape from the front; athwart for the chapeau bras
      const along = hat === FH_BICORNE ? Math.abs(sp) : Math.abs(cp), dir = hat === FH_BICORNE ? (sp >= 0 ? 1 : -1) : (cp >= 0 ? 1 : -1);
      const half = rx * (1.75 * along + .32 * (1 - along)), by = top + ry * .38, peak = ry * 1.1;
      g.moveTo(hx - half * dir, by - ry * .1); g.quadraticCurveTo(hx - half * .5 * dir, by - peak * .95, hx, by - peak);
      g.quadraticCurveTo(hx + half * .5 * dir, by - peak * .95, hx + half * dir, by - ry * .1); g.quadraticCurveTo(hx, by + ry * .12, hx - half * dir, by - ry * .1); g.fill();
      if (lod >= 2) {
        const kx = hat === FH_BICORNE ? hx + cp * half * .4 + sp * rx * .1 : hx + sp * rx * .2, ky = by - peak * .5;
        g.fillStyle = fgL(FM.black); g.beginPath(); g.ellipse(kx, ky, rx * .2, rx * .22, 0, 0, FIG_TAU); g.fill();
        g.strokeStyle = fgL(FM.gold); g.lineWidth = .5; g.beginPath(); g.moveTo(kx, ky - rx * .25); g.lineTo(kx, by - ry * .05); g.stroke();
      }
      if (lod >= 1) { sbM(hx, by); sbL(hx, by - peak + .4); sbQ(hx - half * .4, by - peak * .8, hx - half * .9, by - ry * .1); sbZ(); }
      break;
    }
    case FH_CAP: {
      const by = top + ry * .48, ch = ry * 1.5;
      g.moveTo(hx - rx * .9, by); g.lineTo(hx - rx * .86, by - ch); g.lineTo(hx + rx * .86, by - ch); g.lineTo(hx + rx * .9, by); g.closePath(); g.fill();
      if (cp > -.3) { g.beginPath(); g.ellipse(hx + sp * rx * .5, by + ry * .04, rx * .85, ry * .14, 0, 0, Math.PI); g.fill(); }
      g.fillStyle = fgL(FM.plume); g.beginPath(); const px = hx + cp * rx * .5 + sp * rx * .2;
      g.moveTo(px - rx * .22, by - ch + ry * .1); g.quadraticCurveTo(px - rx * .3, by - ch - ry * .7, px + rx * .05, by - ch - ry * 1.05); g.quadraticCurveTo(px + rx * .25, by - ch - ry * .6, px + rx * .22, by - ch + ry * .1); g.fill();
      if (lod >= 2) { g.fillStyle = fgL(FM.brass); g.beginPath(); g.ellipse(hx + sp * rx * .6, by - ch * .45, rx * .2, rx * .25, 0, 0, FIG_TAU); g.fill(); }
      break;
    }
    case FH_COCKED: {                                                 // the one old man's cocked hat (allowed, art-spec 1.12)
      const by = top + ry * .3;
      g.moveTo(hx - rx * 1.5, by - ry * .15); g.quadraticCurveTo(hx - rx * .6, by - ry * .9, hx, by - ry * .78); g.quadraticCurveTo(hx + rx * .6, by - ry * .9, hx + rx * 1.5, by - ry * .15);
      g.lineTo(hx + sp * rx * .5, by + ry * .25); g.closePath(); g.fill();
      break;
    }
    case FH_CLOSE: {                                                  // the mother's small close cap, set back, a frill round the face
      const bx = hx - sp * rx * .2, fx = hx + sp * rx * .5, sd = hy + ry * .18;
      if (cp < -.3) { g.ellipse(hx, hy - ry * .2, rx * 1.08, ry * .98, 0, 0, FIG_TAU); g.fill(); }
      else {
        g.moveTo(bx - rx * 1.04, sd); g.quadraticCurveTo(bx - rx * 1.18, hy - ry * 1.3, bx, hy - ry * 1.22); g.quadraticCurveTo(bx + rx * 1.18, hy - ry * 1.3, bx + rx * 1.04, sd);
        g.quadraticCurveTo(fx + rx * .62, hy - ry * .66, fx, hy - ry * .7); g.quadraticCurveTo(fx - rx * .62, hy - ry * .66, bx - rx * 1.04, sd); g.closePath(); g.fill();
        if (lod >= 1) {                                                 // the frill along the front edge, and its shade
          g.strokeStyle = fgL(m); g.lineWidth = ry * (lod >= 2 ? .2 : .26); g.beginPath(); g.moveTo(bx + rx * 1.04, sd);
          g.quadraticCurveTo(fx + rx * .62, hy - ry * .66, fx, hy - ry * .7); g.quadraticCurveTo(fx - rx * .62, hy - ry * .66, bx - rx * 1.04, sd); g.stroke();
          if (lod >= 2) {
            g.strokeStyle = fgS(m); g.lineWidth = .4; g.beginPath(); g.moveTo(bx + rx * .98, sd - ry * .2);
            g.quadraticCurveTo(fx + rx * .55, hy - ry * .84, fx, hy - ry * .88); g.quadraticCurveTo(fx - rx * .55, hy - ry * .84, bx - rx * .98, sd - ry * .2); g.stroke();
          }
        }
      }
      break;
    }
  }
}
// What the figure holds: muskets with bayonets, fowling pieces, the fife, a spyglass, a sword, a boathook, an oar, a dirk.
function fgItem(g, R, O) {
  const ax = FX[FJ_IA], ay = FY[FJ_IA], bx = FX[FJ_IB], by = FY[FJ_IB], lod = FG.lod, it = R.item;
  const dx = bx - ax, dy = by - ay, d = Math.sqrt(dx * dx + dy * dy) || 1, ux = dx / d, uy = dy / d;
  if (it === FIG_IT.musket || it === FIG_IT.fowler) {
    const fow = it === FIG_IT.fowler, sx = ax + dx * (fow ? .32 : .4), sy = ay + dy * (fow ? .32 : .4);
    const mw = 100 / FG.dp;                                             // units per device pixel
    g.strokeStyle = FG.ghost > 0 ? fgD(FM.stock) : fgL(FM.steel); g.lineWidth = Math.max(fow ? .9 : 1.15, mw * .8); g.beginPath(); g.moveTo(sx, sy); g.lineTo(bx, by);
    if (!fow && FG.ghost > 0) { g.stroke(); g.strokeStyle = FIG_TS.glint; g.lineWidth = Math.max(.9, mw * .7); g.beginPath(); g.moveTo(bx, by); }
    if (!fow) { g.lineTo(bx + ux * 19, by + uy * 19); }                // the bayonet, fixed
    g.stroke();
    g.strokeStyle = fgL(FM.stock); g.lineWidth = Math.max(fow ? 2 : 2.5, mw * 1.1); g.beginPath(); g.moveTo(ax, ay); g.lineTo(ax + dx * .3, ay + dy * .3); g.lineTo(ax + dx * (fow ? .78 : .85), ay + dy * (fow ? .78 : .85)); g.stroke();
    if (lod >= 2) {
      g.strokeStyle = fgL(FM.brass); g.lineWidth = 1.2; g.beginPath(); g.moveTo(ax - ux * .3, ay - uy * .3); g.lineTo(ax + ux * 1.2, ay + uy * 1.2); g.stroke();
      if (!fow && lod >= 3) { g.strokeStyle = fgL(FM.belt); g.lineWidth = .6; g.beginPath(); g.moveTo(ax + dx * .2 - uy * 1.6, ay + dy * .2 + ux * 1.6); g.lineTo(ax + dx * .68 - uy * 1.6, ay + dy * .68 + ux * 1.6); g.stroke(); }
    }
    if ((FG.ghost > 0 || FIG_TS.night > .3) && !FG.atlas) {           // a glint on the bayonet
      const gx = bx + ux * (fow ? 0 : 18), gy = by + uy * (fow ? 0 : 18), k = .5 + .5 * Math.sin(FG.t * 2.3 + R.seed * 1.7);
      g.fillStyle = FIG_TS.glint; g.beginPath(); g.moveTo(gx, gy - 2.6 * k - .8); g.lineTo(gx + .7, gy); g.lineTo(gx, gy + 2.6 * k + .8); g.lineTo(gx - .7, gy); g.closePath();
      g.moveTo(gx - 2 * k - .6, gy); g.lineTo(gx, gy + .55); g.lineTo(gx + 2 * k + .6, gy); g.lineTo(gx, gy - .55); g.closePath(); g.fill();
    }
  } else if (it === FIG_IT.fife) {
    const w = 1.25;
    g.strokeStyle = fgL(FM.box); g.lineWidth = w; g.beginPath(); g.moveTo(ax, ay); g.lineTo(bx, by); g.stroke();
    if (lod >= 1) {
      g.strokeStyle = fgL(FM.brassP); g.lineWidth = w + .35; g.beginPath(); g.moveTo(ax, ay); g.lineTo(ax + ux * 1.6, ay + uy * 1.6); g.moveTo(bx - ux * 1.8, by - uy * 1.8); g.lineTo(bx, by); g.stroke();
    }
    if (lod >= 2) {                                                   // six finger holes and the embouchure
      g.fillStyle = fgL(FM.hole); g.beginPath();
      const k0 = d * .32, step = d * .085;
      for (let i = -1; i < 6; i++) { const t = i < 0 ? d * .14 : k0 + i * step + (i > 2 ? step * .5 : 0), x = ax + ux * t, y = ay + uy * t - .15; g.moveTo(x + .32, y); g.ellipse(x, y, .32, .26, 0, 0, FIG_TAU); }
      g.fill();
    }
  } else if (it === FIG_IT.spyglass) {
    g.strokeStyle = fgL(FM.leather); g.lineWidth = 2.3; g.beginPath(); g.moveTo(ax, ay); g.lineTo(ax + dx * .55, ay + dy * .55); g.stroke();
    g.strokeStyle = fgL(FM.brassP); g.lineWidth = 1.6; g.beginPath(); g.moveTo(ax + dx * .55, ay + dy * .55); g.lineTo(bx, by); g.stroke();
    if (lod >= 2) { g.lineWidth = 2.6; g.beginPath(); g.moveTo(bx - ux * 1.2, by - uy * 1.2); g.lineTo(bx, by); g.moveTo(ax, ay); g.lineTo(ax + ux * 1, ay + uy * 1); g.stroke(); }
  } else if (it === FIG_IT.sword) {
    g.strokeStyle = fgL(FM.steel); g.lineWidth = 1; g.beginPath(); g.moveTo(ax, ay); g.lineTo(bx, by); g.stroke();
    g.strokeStyle = fgL(FM.brass); g.lineWidth = 1.1; g.beginPath(); g.moveTo(ax + ux * 1.5 - uy * 2.2, ay + uy * 1.5 + ux * 2.2); g.lineTo(ax + ux * 1.5 + uy * 2.2, ay + uy * 1.5 - ux * 2.2); g.stroke();
  } else if (it === FIG_IT.boathook || it === FIG_IT.oar) {
    const ex = ax + ux * 92, ey = ay + uy * 92;
    g.strokeStyle = fgL(FM.stock); g.lineWidth = 1.5; g.beginPath(); g.moveTo(ax, ay); g.lineTo(ex, ey); g.stroke();
    if (it === FIG_IT.oar) { g.fillStyle = fgL(FM.stock); g.beginPath(); g.ellipse(ex, ey, 2.4, 9, Math.atan2(uy, ux) + Math.PI / 2, 0, FIG_TAU); g.fill(); }
    else { g.strokeStyle = fgL(FM.steel); g.lineWidth = 1; g.beginPath(); g.moveTo(ex, ey); g.lineTo(ex + ux * 3, ey + uy * 3); g.lineTo(ex + ux * 2 - uy * 2.5, ey + uy * 2 + ux * 2.5); g.stroke(); }
  } else if (it === FIG_IT.dirk) {
    g.strokeStyle = fgL(FM.steel); g.lineWidth = .9; g.beginPath(); g.moveTo(ax, ay); g.lineTo(bx, by); g.stroke();
  }
  // a hat held up in a cheer or a wave
  if (R.hatInHand && O.hat && O.hat !== FH_CLOSE) {
    const hx = FX[FJ_HAR], hy = FY[FJ_HAR] - 2.5;
    g.fillStyle = fgL(O.hatM); g.beginPath(); g.ellipse(hx, hy + 1.5, R.hh * .52, R.hh * .12, .3, 0, FIG_TAU); g.ellipse(hx + .3, hy - 1, R.hh * .3, R.hh * .3, 0, Math.PI, FIG_TAU); g.fill();
  }
}
// The rope-tension drum (art-spec 1.12), its centre FJ_DRM and head normal FJ_DAX: FD holds the projected head.
const FD = {tx: 0, ty: 0, bx: 0, by: 0, rD: 7, rot: 0, minor: 1, nd: 1};
function fgDrumGeo(R) {
  const cx = FX[FJ_DRM], cy = FY[FJ_DRM], cp = Math.cos(R.yaw), sp = Math.sin(R.yaw);
  let ax = FJ[FJ_DAX * 3], ay = FJ[FJ_DAX * 3 + 1], az = FJ[FJ_DAX * 3 + 2];
  const al = Math.sqrt(ax * ax + ay * ay + az * az); ax /= al; ay /= al; az /= al;
  const nd = ax * sp + az * cp, nxs = -ax * cp + az * sp, nys = ay + nd * FIG_ELEV, rD = R.hh * .7, hd = rD * .9;
  FD.rD = rD; FD.nd = nd; FD.rot = Math.atan2(nys, nxs) + Math.PI / 2; FD.minor = Math.max(.08, Math.abs(nd)) * rD;
  FD.tx = cx + nxs * hd; FD.ty = cy + nys * hd; FD.bx = cx - nxs * hd; FD.by = cy - nys * hd;
}
function fgDrumPart(g, R) {
  fgDrumGeo(R);
  const lod = FG.lod, nd = FD.nd, rD = FD.rD, rot = FD.rot, minor = FD.minor, tx = FD.tx, ty = FD.ty, bx = FD.bx, by = FD.by;
  const mx = Math.cos(rot) * rD, my = Math.sin(rot) * rD;
  // shell
  g.fillStyle = fgL(FM.drumSh); g.beginPath(); g.moveTo(tx + mx, ty + my); g.lineTo(bx + mx, by + my); g.ellipse(bx, by, rD, minor, rot, 0, Math.PI, false); g.lineTo(tx - mx, ty - my); g.closePath(); g.fill();
  if (lod >= 1) {
    // hemp rope in Vs between the hoops, and leather tugs
    g.strokeStyle = fgL(FM.rope); g.lineWidth = .7; g.beginPath();
    const n = 7;
    for (let i = 0; i <= n; i++) {
      const a = Math.PI * (i / n), a2 = Math.PI * ((i + .5) / n), c1 = Math.cos(a), s1 = Math.sin(a) * (nd >= 0 ? 1 : -1), c2 = Math.cos(a2), s2 = Math.sin(a2) * (nd >= 0 ? 1 : -1);
      const px = tx + Math.cos(rot) * rD * c1 - Math.sin(rot) * minor * s1, py = ty + Math.sin(rot) * rD * c1 + Math.cos(rot) * minor * s1;
      const qx = bx + Math.cos(rot) * rD * c2 - Math.sin(rot) * minor * s2, qy = by + Math.sin(rot) * rD * c2 + Math.cos(rot) * minor * s2;
      if (i === 0) g.moveTo(px, py); else g.lineTo(px, py);
      if (i < n) g.lineTo(qx, qy);
    }
    g.stroke();
    sbM(tx - mx * .98, ty - my * .98); sbL(bx - mx * .98, by - my * .98); sbL(bx - mx * .5, by - my * .5 + minor * .6); sbL(tx - mx * .5, ty - my * .5 + minor * .6); sbZ();
  }
  // hoops (red) and the calfskin batter head
  g.strokeStyle = fgL(FM.hoop); g.lineWidth = 2; g.beginPath(); g.ellipse(bx, by, rD, minor, rot, 0, Math.PI, false); g.stroke();
  g.fillStyle = fgL(FM.calf); g.beginPath(); g.ellipse(tx, ty, rD, minor, rot, 0, FIG_TAU); g.fill();
  g.strokeStyle = fgL(FM.hoop); g.lineWidth = 2; g.beginPath(); g.ellipse(tx, ty, rD, minor, rot, 0, FIG_TAU); g.stroke();
  if (lod >= 2) { g.strokeStyle = fgL(FM.tug); g.lineWidth = 1.3; g.beginPath(); for (let i = 1; i < 7; i += 2) { const a = Math.PI * (i / 7), s1 = Math.sin(a) * (nd >= 0 ? 1 : -1), px = (tx + bx) * .5 + Math.cos(rot) * rD * Math.cos(a) - Math.sin(rot) * minor * s1, py = (ty + by) * .5 + Math.sin(rot) * rD * Math.cos(a) + Math.cos(rot) * minor * s1; g.moveTo(px, py - 1); g.lineTo(px, py + 1); } g.stroke(); }
}

/* ---------------- Setting up one figure ---------------- */
const FIG_HOLD = {fife: FIG_IT.fife, drum: FIG_IT.drum, spyglass: FIG_IT.spyglass, musket: FIG_IT.musket, boathook: FIG_IT.boathook,
  sword: FIG_IT.sword, oar: FIG_IT.oar, fowler: FIG_IT.fowler};
// Poses each type knows (contracts.md B.4); anything else draws 'stand'.
const FIG_POSE_OK = {
  rebecca: 'stand walk run crouch hide play carry point lower raise look', abigail: 'stand walk run crouch hide play carry point lower raise look',
  mother: 'stand wave look', seaman: 'row stand climb aloft haul duck cheer', cox: 'sit steer point stand', marine: 'sit stand present duck',
  lieutenant: 'stand point spyglass sword sit', midshipman: 'stand sit', militia: 'stand march aim wave', militiaCap: 'stand march aim wave',
  militiaOfficer: 'stand march aim wave'};
const FIG_POSE_SET = {};
for (const k in FIG_POSE_OK) { const o = {}; for (const p of FIG_POSE_OK[k].split(' ')) o[p] = 1; FIG_POSE_SET[k] = o; }
// Fill FR and FO for a figure, run the rig. hold: an FIG_IT code or -1 for the type's default.
function fgSetup(type, pose, view, ph, seed, face, hold, look, wrap, play) {
  const R = FR, ok = FIG_POSE_SET[type] || FIG_POSE_SET.seaman;
  if (!ok[pose]) pose = 'stand';
  const O = fgOutfit(type, seed), woman = O.kind === 1;
  O.wrap = wrap === 'shawl' || wrap === 1 ? 1 : wrap === 'cloak' || wrap === 2 ? 2 : 0;
  if (!woman) O.wrap = 0;
  fgDims(R, woman ? (type === 'abigail' ? 6.4 : 6.6) : type === 'midshipman' ? 6.2 : 7, O.kind);
  R.type = type; R.pose = pose; R.ph = ph - Math.floor(ph); R.seed = seed & 7; R.face = face === -1 ? -1 : 1; R.look = look; R.wrap = O.wrap;
  R.playF = play > 0 ? 1 : 0; R.hero = 0; R.htilt = 0; R.eyes = 0; R.blink = 0; R.lower = 0; R.hitR = 0; R.hitL = 0; R.fingers = 0; R.cheer = 0; R.worry = 0;
  R.wind = S.wind ? S.wind.x * (.4 + S.wind.speed) : 1;
  const f = R.face;
  R.yaw = view === 'back' ? Math.PI - .2 * f : view === 'side' ? f * 1.2 : .2 * f;
  R.hyaw = R.yaw + clamp(look, -1, 1) * .9;
  R.oarSide = view === 'front' ? -f : f;
  // what they hold: the caller's choice, else the type's own
  let it = hold >= 0 ? hold : 0;
  if (hold < 0) {
    if (type.startsWith('militia')) it = type === 'militiaOfficer' ? 0 : (R.seed === 2 || R.seed === 4 || R.seed === 7 ? FIG_IT.fowler : FIG_IT.musket);
    else if (type === 'marine') it = pose === 'duck' ? 0 : FIG_IT.musket;
    else if (type === 'midshipman') it = FIG_IT.dirk;
    else if (type === 'rebecca' && (pose === 'play' || pose === 'carry' || pose === 'raise' || pose === 'lower')) it = FIG_IT.fife;
    else if (type === 'abigail' && (pose === 'play' || pose === 'carry' || pose === 'raise' || pose === 'lower')) it = FIG_IT.drum;
  }
  if (type === 'militiaOfficer' && pose === 'aim') { R.pose = 'sword'; it = FIG_IT.sword; }
  if (type.startsWith('militia') && it === FIG_IT.musket && pose === 'aim' && R.seed === 7) it = FIG_IT.fowler;
  R.hold = it;
  fgRig(R);
  return O;
}
// LOD from the standing height in device px.
function fgLod(dp) {
  FG.dp = dp; FG.lod = dp < 11 ? 0 : dp < 27 ? 1 : dp < 66 ? 2 : 3; FG.headPx = dp / FR.heads; FG.rimW = clamp(110 / dp, .35, 1.6);
}
// A simplified silhouette of the rigged figure (cast shadows, after-images).
function fgSilhouette(g) {
  const hx = FX[FJ_HEAD], hy = FY[FJ_HEAD], r = FR.hh * .5, w = FR.shW;
  g.beginPath(); g.moveTo(hx + r, hy); g.ellipse(hx, hy, r * .86, r, 0, 0, FIG_TAU);
  g.moveTo(FX[FJ_SHL] - 1, FY[FJ_SHL]); g.lineTo(FX[FJ_SHR] + 1, FY[FJ_SHR]);
  if (FO.kind === 1) { g.lineTo(FX[FJ_HEM] + FR.hh * .95, FY[FJ_HEM]); g.lineTo(FX[FJ_HEM] - FR.hh * .95, FY[FJ_HEM]); }
  else { g.lineTo(FX[FJ_HPR] + 2.5, FY[FJ_HPR]); g.lineTo(FX[FJ_KNR] + 2.5, FY[FJ_KNR]); g.lineTo(FX[FJ_FTR] + 2, FY[FJ_FTR]); g.lineTo(FX[FJ_FTL] - 2, FY[FJ_FTL]); g.lineTo(FX[FJ_KNL] - 2.5, FY[FJ_KNL]); g.lineTo(FX[FJ_HPL] - 2.5, FY[FJ_HPL]); }
  g.closePath();
  g.moveTo(FX[FJ_SHR], FY[FJ_SHR]); g.lineTo(FX[FJ_ELR], FY[FJ_ELR]); g.lineTo(FX[FJ_HAR], FY[FJ_HAR]); g.lineTo(FX[FJ_HAR] + 1, FY[FJ_HAR] + 1); g.lineTo(FX[FJ_ELR] + 2, FY[FJ_ELR]); g.lineTo(FX[FJ_SHR] + 2, FY[FJ_SHR] + 2); g.closePath();
  g.moveTo(FX[FJ_SHL], FY[FJ_SHL]); g.lineTo(FX[FJ_ELL], FY[FJ_ELL]); g.lineTo(FX[FJ_HAL], FY[FJ_HAL]); g.lineTo(FX[FJ_HAL] - 1, FY[FJ_HAL] + 1); g.lineTo(FX[FJ_ELL] - 2, FY[FJ_ELL]); g.lineTo(FX[FJ_SHL] - 2, FY[FJ_SHL] + 2); g.closePath();
}
function fgDevScale(c) { const m = c.getTransform(); return Math.sqrt(Math.abs(m.a * m.d - m.b * m.c)) || 1; }

/* ---------------- drawFigure: every small person, live ---------------- */
// f = {type, x, y, h, face, view, pose, ph, seed, alpha, ghost, sepia, hold, look, wrap} (contracts.md B.4). Extra,
// optional: f.cast, the ground foreshortening k for a cast shadow (default: on the land planes when h is null);
// f.play, truthy = the sisters play the instrument they hold while they stand, walk, crouch or hide (default: held).
function drawFigure(c, P, t, f) {
  const a = f.alpha != null ? +f.alpha : 1; if (!(a > 0)) return;
  const type = FIG_FT[f.type] ? f.type : 'seaman', x = +f.x || 0, y = +f.y || 0;
  const h = f.h != null ? +f.h : Art.figH(type, y); if (!(h > 0)) return;
  const gh = f.ghost === true ? 1 : clamp(+f.ghost || 0, 0, 1), sep = clamp(+f.sepia || 0, 0, 1);
  const hold = f.hold ? (FIG_HOLD[f.hold] || 0) : -1;
  const O = fgSetup(type, f.pose || 'stand', f.view || 'front', +f.ph || 0, f.seed | 0, f.face, hold, +f.look || 0, f.wrap || 0, f.play);
  FIG_TS = fgLiveTS(sep, gh); FG.t = t; FG.ghost = gh;
  fgLod(h * fgDevScale(c));
  // a cast shadow and contact shadow on land (R1, R2)
  const kc = f.cast != null ? +f.cast : (f.h == null ? (y < 470 ? .08 : y < 505 ? .12 : y < 560 ? .25 : .45) : 0);
  if (kc > 0 && gh < .5) {
    c.save();
    if (Art.shadowXform(c, y, h, kc)) {
      c.translate(x, y); c.scale(h / 100, h / 100); c.globalAlpha *= a; c.fillStyle = FIG_TS.shad; fgSilhouette(c); c.fill();
    }
    c.restore();
    Art.contactShadow(c, x, y, h * .32, a * .8);
  }
  c.save(); c.translate(x, y); c.scale(h / 100, h / 100);
  if (a < 1) c.globalAlpha *= a;
  fgPaint(c, FR, O);
  c.restore();
}

/* ---------------- The gameplay-size sisters ---------------- */
// drawSister(c, P, t, name, o): o = {x, y (feet), sc = 1.6 (scale of the 62-unit figure, about 99 px), pose ('play'),
// face, ph, lean (radians about the feet), squash 0..1, after (after-image alpha), hit ({lane, t}), wrap}. Extra,
// optional (drawGameSisters sets them): hitR, hitL (stick down 0..1), fingers 0..1, cheer, worry, look, lower, blink,
// vx (px/s, for the after-images), sepia, shadow (truthy: the cast shadow on the front dune).
function drawSister(c, P, t, name, o) {
  if (!o) return;
  const abi = name === 'abigail', sc = o.sc != null ? +o.sc : 1.6; if (!(sc > 0)) return;
  const h = sc * 62 * (abi ? FIG_FT.abigail / FIG_FT.rebecca : 1), type = abi ? 'abigail' : 'rebecca';
  const pose = o.pose || 'play';
  const O = fgSetup(type, pose === 'play' ? 'stand' : pose, 'front', o.ph != null ? +o.ph : t * .35 + (abi ? .4 : 0), abi ? 1 : 0, o.face || 1, abi ? FIG_IT.drum : FIG_IT.fife, +o.look || 0, o.wrap || 0);
  // hero proportions: 5.5 heads (Rebecca), 5.2 (Abigail) (art-spec 1.12)
  const R = FR;
  fgDims(R, abi ? 5.2 : 5.5, 1);
  R.hero = 1; R.pose = pose === 'stand' ? 'play' : pose; R.hold = abi ? FIG_IT.drum : FIG_IT.fife;
  R.hitR = +o.hitR || 0; R.hitL = +o.hitL || 0; R.fingers = +o.fingers || 0; R.lower = +o.lower || 0; R.blink = +o.blink || 0;
  if (o.hit && o.hit.t != null && !o.hitR && !o.hitL) { const k = clamp(1 - (+o.hit.t || 0) * 7, 0, 1); R.hitR = k; }
  if (R.lower > .5) R.pose = 'lower';
  fgRig(R);
  if (o.cheer > 0) { R.mouth = R.item === FIG_IT.fife && R.pose === 'play' ? 1 : 3; R.brow = 0; if (R.pose !== 'play') R.mouth = 3; }
  if (o.worry > 0 && !(o.cheer > 0)) R.brow = 1;
  if (R.pose === 'lower') { R.brow = 2; R.mouth = 0; }
  FIG_TS = fgLiveTS(+o.sepia || 0, 0); FG.t = t; FG.ghost = 0;
  fgLod(h * fgDevScale(c));
  const sq = clamp(+o.squash || 0, 0, 1), lean = +o.lean || 0;
  if (o.shadow) {
    c.save(); c.beginPath(); c.rect(o.x - h * 2.5, 569, h * 4, 80); c.clip();
    if (Art.shadowXform(c, o.y, h, .45)) { c.translate(o.x, o.y); c.scale(h / 100, h / 100); c.fillStyle = FIG_TS.shad; c.beginPath(); fgSilhouette(c); c.fill(); }
    c.restore();
  }
  // after-images while dashing (C4): two faint silhouettes trailing behind
  const af = +o.after || 0;
  if (af > .01) {
    const dir = (o.vx || 0) >= 0 ? -1 : 1, ga = c.globalAlpha;
    c.fillStyle = fgL(O.gown);
    for (let i = 1; i <= 2; i++) {
      c.save(); c.globalAlpha = ga * af * (i === 1 ? .5 : .25); c.translate(o.x + dir * i * 15 * sc / 1.6, o.y); c.rotate(lean * .7); c.scale(h / 100, h / 100); fgSilhouette(c); c.fill(); c.restore();
    }
  }
  c.save(); c.translate(o.x, o.y); if (lean) c.rotate(lean);
  if (sq > 0) c.scale(1 + sq * .07, 1 - sq * .09);
  c.scale(h / 100, h / 100);
  fgPaint(c, R, O);
  c.restore();
}
// The playable pair, from S.sisX, S.sisV, S.lean, S.runPhase, S.running, S.arriveT, S.animF/S.animD and S.sisters
// (contracts.md B.1, C4). Until W4's spring lands the motion fields stay 0, so peopleUpdate keeps its own estimate.
// They stand at y 616/619 (art-spec 1.1) but at sc 2 (about 124 px) rather than 1.6: the front dune's ridge (y 568 at the
// lanes) hides everything below it, and at 1.6 only the heads and shoulders showed, without the drum.
const GS_SC = 2, GS_DX = 28;
const GS_R = {x: 0, y: 616, sc: GS_SC, pose: 'play', face: 1, ph: 0, lean: 0, squash: 0, after: 0, hit: null, wrap: 0, hitR: 0, hitL: 0, fingers: 0, cheer: 0, worry: 0, look: 0, lower: 0, blink: 0, vx: 0, shadow: 1};
const GS_A = {x: 0, y: 619, sc: GS_SC, pose: 'play', face: 1, ph: 0, lean: 0, squash: 0, after: 0, hit: null, wrap: 0, hitR: 0, hitL: 0, fingers: 0, cheer: 0, worry: 0, look: 0, lower: 0, blink: 0, vx: 0, shadow: 1};
const FIG_GS = {px: NaN, v: 0, rph: 0, hand: 0, prevD: 0, hitR: 0, hitL: 0, cheer: 0, rep: -1, blinkT: 2.3, blink: 0, worry: 0, look: 0, arr: 9, prevSign: 0, fadeT: 0};
function drawGameSisters(c, P, t) {
  const g = S.sisters; if (!g || !(g.alpha > 0)) return;
  const G = FIG_GS, v = S.sisV || G.v, run = clamp(S.running || 0, 0, 1);
  const lean = S.sisV ? (S.lean || 0) : clamp(v / 3600, -1, 1) * .2, rph = S.sisV || S.runPhase ? (S.runPhase || 0) : G.rph;
  const moving = run > .35 && Math.abs(v) > 60;
  const arr = S.arriveT != null && S.arriveT < 9 && S.sisV !== 0 ? S.arriveT : G.arr, squash = arr < .14 ? Math.sin(arr / .14 * Math.PI) : 0;
  const bp = beatPulse(), lower = g.lower || 0;
  const wrap = S.round === 2 && S.mode === 'play' ? 'shawl' : 0;
  for (let i = 0; i < 2; i++) {
    const o = i ? GS_A : GS_R;
    o.x = S.sisX + (i ? GS_DX : -GS_DX); o.y = (i ? 619 : 616) + (moving ? 0 : bp * 1.2);
    o.pose = moving ? 'run' : 'play'; o.ph = moving ? rph + (i ? .5 : 0) : t * .32 + i * .37;
    o.lean = lean * (moving ? 1 : .4); o.squash = Math.max(squash, moving ? 0 : bp * .35); o.after = Math.abs(v) > 2500 ? .32 : 0; o.vx = v;
    o.fingers = i ? 0 : S.animF || 0; o.hitR = i ? G.hitR : 0; o.hitL = i ? G.hitL : 0;
    o.cheer = G.cheer > 0 || S.huzzahT > 0 ? 1 : 0; o.worry = G.worry; o.look = moving ? clamp(v / 1500, -1, 1) * .5 : G.look * (i ? .8 : 1);
    o.lower = lower; o.blink = G.blink; o.wrap = i && wrap ? 'shawl' : wrap; o.face = 1;
  }
  if (g.alpha < 1) { c.save(); c.globalAlpha *= g.alpha; }
  drawSister(c, P, t, 'rebecca', GS_R); drawSister(c, P, t + .3, 'abigail', GS_A);
  if (g.alpha < 1) c.restore();
}

/* ---------------- Per-step hook ---------------- */
// peopleUpdate(dt): the militia fade (S.militiaA, F1) and the sisters' own small state (drum hands, cheers, blinks,
// worry, a motion estimate while W4's spring fields are absent). It changes nothing outside W3's own state.
function peopleUpdate(dt) {
  if (!(dt > 0)) return;
  const k = 1 - Math.exp(-dt * 5), count = S.huzzahT > 0 ? MILITIA.length : Math.round(clamp(S.meter || 0, 0, 100) / 100 * MILITIA.length);
  if (S.militiaA) for (let i = 0; i < S.militiaA.length; i++) S.militiaA[i] += ((i < count ? 1 : 0) - S.militiaA[i]) * k;
  const G = FIG_GS;
  // motion estimate (px/s) and run phase from S.sisX
  if (G.px !== G.px) G.px = S.sisX;
  const vRaw = (S.sisX - G.px) / dt; G.px = S.sisX;
  G.v += (vRaw - G.v) * (1 - Math.exp(-dt * 30));
  if (Math.abs(G.v) < 5) G.v = 0;
  G.rph = (G.rph + dt * (6 + Math.abs(G.v) / 160) / FIG_TAU) % 1;
  const sg = Math.abs(G.v) > 60 ? Math.sign(G.v) : 0;
  if (sg === 0 && G.prevSign !== 0) G.arr = 0; else G.arr = Math.min(9, G.arr + dt);
  G.prevSign = sg;
  // the drum: each stroke (S.animD jumps up) comes from the other hand
  const d = S.animD || 0;
  if (d > G.prevD + .3) G.hand ^= 1;
  G.prevD = d;
  const strike = Math.max(0, d * 1.25 - .25);
  G.hitR = G.hand ? strike : Math.max(0, G.hitR - dt * 8) * .5; G.hitL = G.hand ? Math.max(0, G.hitL - dt * 8) * .5 : strike;
  // a cheer for every barge turned back
  const rep = S.stats ? S.stats.repelled : 0;
  if (G.rep >= 0 && rep > G.rep) G.cheer = 1.1;
  G.rep = rep; G.cheer = Math.max(0, G.cheer - dt);
  // blinks every few seconds (deterministic)
  G.blinkT -= dt; if (G.blinkT <= 0) { G.blink = .13; G.blinkT = 2.4 + hash(Math.floor(S.clock * 3.1)) * 3; }
  G.blink = Math.max(0, G.blink - dt);
  // worry: the nearest rowing barge is close in; look toward the most threatening one
  let worst = 0, lane = -1;
  if (S.boats) for (const b of S.boats) if (b.st === 'row' && b.p > worst) { worst = b.p; lane = b.lane; }
  G.worry = worst > .78 ? 1 : 0;
  const tl = lane >= 0 ? clamp((LANES[lane] - S.sisX) / 500, -1, 1) * (worst > .5 ? 1 : 0) : 0;
  G.look += (tl - G.look) * (1 - Math.exp(-dt * 4));
}

/* ---------------- The HUD portrait ---------------- */
// drawCameo(c, x, y, r, P, who, t): an oval of half-width r at (x, y), screen space. The portraits are cached per light
// state and expression (Art.cache.crossfade: one drawImage, two while the light blends); the expression follows play.
const FIG_CAM_NAMES = [], FIG_CAM_DRAW = [];
for (let w = 0; w < 3; w++) for (let e = 0; e < 3; e++) {
  FIG_CAM_NAMES.push('cameo:' + w + ':' + e);
  FIG_CAM_DRAW.push((g, W, H, key) => fgCameoPaint(g, W, H, key, w, e));
}
const FIG_CAM = {r: 26, ry: 24};
function drawCameo(c, x, y, r, P, who, t) {
  const w = who === 'rebecca' ? 1 : who === 'abigail' ? 2 : 0, G = FIG_GS;
  const e = (G.cheer > 0 || S.huzzahT > 0) ? 1 : G.worry > 0 ? 2 : 0, ry = r * 12 / 13;
  FIG_CAM.r = r; FIG_CAM.ry = ry;
  const idx = w * 3 + e;
  Art.cache.crossfade(c, FIG_CAM_NAMES[idx], clamp(S.mix, 0, LIGHT.length - 1), x - r - 2, y - ry - 2, r * 2 + 4, ry * 2 + 4, FIG_CAM_DRAW[idx]);
}
function fgCameoPaint(g, W, H, key, who, expr) {
  const s = deviceScale(), r = (W / s - 4) / 2, ry = r * 12 / 13, PP = PALETTES[clamp(key | 0, 0, PALETTES.length - 1)];
  g.save(); g.scale(s, s); g.translate(r + 2, ry + 2);
  g.save(); g.beginPath(); g.ellipse(0, 0, r, ry, 0, 0, FIG_TAU); g.clip();
  const bg = g.createLinearGradient(0, -ry, 0, ry); bg.addColorStop(0, PP.skyMid); bg.addColorStop(.62, PP.skyLow || PP.skyMid); bg.addColorStop(.63, PP.dune); bg.addColorStop(1, PP.duneDark || PP.dune);
  g.fillStyle = bg; g.fillRect(-r - 2, -ry - 2, r * 2 + 4, ry * 2 + 4);
  FIG_TS = fgStateTS(clamp(key | 0, 0, 3), 0); FG.t = 1.3; FG.ghost = 0;
  const one = who > 0, list = one ? (who === 1 ? 1 : 2) : 3;
  for (let i = 0; i < 2; i++) {
    if (!(list & (1 << i))) continue;
    // a head-and-shoulders portrait: the head in the upper half of the oval, the instrument below
    const abi = i === 1, h = one ? r * 4.0 : r * 3.3, hx = one ? 0 : (abi ? r * .43 : -r * .36);
    const top = -ry * (one ? .72 : abi ? .58 : .78), feet = top + h * (abi ? FIG_FT.abigail / FIG_FT.rebecca : 1);
    fgSetup(abi ? 'abigail' : 'rebecca', 'stand', 'front', .2, abi ? 1 : 0, 1, abi ? FIG_IT.drum : FIG_IT.fife, abi ? -.3 : .3, key === 2 ? 'shawl' : 0);
    fgDims(FR, abi ? 5.2 : 5.5, 1); FR.hero = 1; FR.pose = abi ? 'play' : 'raise'; FR.hold = abi ? FIG_IT.drum : FIG_IT.fife; FR.wind = .8;
    if (expr === 1 && abi) FR.hitR = .9;
    fgRig(FR);
    FR.mouth = expr === 1 ? 3 : expr === 2 ? 0 : 2; FR.brow = expr === 2 ? 1 : 0;
    if (expr === 2) FR.hyaw = FR.yaw - .42;                             // both glance out to sea
    fgLod(Math.max(80, h * s));
    g.save(); g.translate(hx, feet); g.scale(h / 100 * (abi ? FIG_FT.abigail / FIG_FT.rebecca : 1), h / 100 * (abi ? FIG_FT.abigail / FIG_FT.rebecca : 1)); fgPaint(g, FR, FO); g.restore();
  }
  // a soft vignette inside the frame
  const vg = g.createRadialGradient(0, 0, r * .55, 0, 0, r * 1.05); vg.addColorStop(0, 'rgba(40,24,10,0)'); vg.addColorStop(1, 'rgba(40,24,10,.38)');
  g.fillStyle = vg; g.fillRect(-r - 2, -ry - 2, r * 2 + 4, ry * 2 + 4);
  g.restore();
  g.strokeStyle = '#8a6418'; g.lineWidth = 2.5; g.beginPath(); g.ellipse(0, 0, r, ry, 0, 0, FIG_TAU); g.stroke();
  g.strokeStyle = 'rgba(255,236,190,.45)'; g.lineWidth = .8; g.beginPath(); g.ellipse(0, 0, r - 1.4, ry - 1.4, 0, Math.PI * 1.1, Math.PI * 1.9); g.stroke();
  g.restore();
}

/* ---------------- The crew atlas (art-spec 5.3; contracts.md B.4.2) ---------------- */
// figureSprite(type, pose, frame, seed, view, hBucket) -> one handle per argument set, cached under an integer key.
// Each handle owns up to ten cells (two facings x five sizes), painted lazily into 512 x 256 device-px pages kept in
// Art.cache (family 'crew', key = light state 0..3). drawFigureSprite picks the size whose standing height is just
// above the drawn one (never more than about 2x downscaling), and crossfades two light states while the light blends.
const FIG_TYPES = ['rebecca', 'abigail', 'mother', 'seaman', 'cox', 'marine', 'lieutenant', 'midshipman', 'militia', 'militiaCap', 'militiaOfficer'];
const FIG_POSES = ['stand', 'walk', 'run', 'crouch', 'hide', 'play', 'carry', 'point', 'lower', 'raise', 'look', 'wave', 'row', 'climb',
  'aloft', 'haul', 'duck', 'cheer', 'sit', 'steer', 'present', 'spyglass', 'sword', 'march', 'aim'];
const FIG_LV = [17, 34, 68, 120, 168], FIG_PW = 512, FIG_PH = 256, FIG_CMAX = 6000;
const FIG_SPR = new Map();
const FC_PAGE = new Int16Array(FIG_CMAX), FC_SX = new Int16Array(FIG_CMAX), FC_SY = new Int16Array(FIG_CMAX), FC_SW = new Int16Array(FIG_CMAX),
  FC_SH = new Int16Array(FIG_CMAX), FC_AX = new Float32Array(FIG_CMAX), FC_AY = new Float32Array(FIG_CMAX), FC_LI = new Int16Array(FIG_CMAX),
  FC_LV = new Int8Array(FIG_CMAX), FC_FACE = new Int8Array(FIG_CMAX), FC_GX = new Float32Array(FIG_CMAX), FC_GY = new Float32Array(FIG_CMAX),
  FC_SPR = new Array(FIG_CMAX).fill(null);
let FIG_CN = 0;
const FIG_PAGES = [];                // {name, lv, shelfY, shelfH, x, n, build, cv: [4], st: [4]}
const FIG_CVI = new WeakMap();       // page canvas -> {p, s, f: Uint8Array} (which cells are painted in it)
const FIG_AT = {stamp: -1, t: -1, left: 0, painted: 0, drawn: 0};
function figureSprite(type, pose, frame, seed, view, hBucket) {
  const ti = FIG_TYPES.indexOf(type), pi = FIG_POSES.indexOf(pose), v = view === 'back' ? 1 : view === 'side' ? 2 : 0, hb = hBucket > 1.5 ? 1 : 0;
  const key = (((((ti + 1) * 32 + pi + 1) * 8 + (frame & 7)) * 8 + (seed & 7)) * 3 + v) * 2 + hb;
  let s = FIG_SPR.get(key);
  if (!s) {
    s = {type: ti >= 0 ? type : 'seaman', pose: pi >= 0 ? pose : 'stand', frame: frame & 7, seed: seed & 7, view: v === 1 ? 'back' : v === 2 ? 'side' : 'front',
      hb: hb ? 2.6 : 1, key, cv: null, ax: 0, ay: 0, h: 0, sx: 0, sy: 0, sw: 0, sh: 0, ghost: ti >= 8 ? 1 : 0, cells: new Int16Array(10).fill(-1)};
    FIG_SPR.set(key, s);
  }
  return s;
}
// A new frame (the paint budget resets): S.clock moved or some time passed.
function fgAtTick() {
  const now = performance.now();
  if (S.clock !== FIG_AT.stamp || now - FIG_AT.t > 40) { FIG_AT.stamp = S.clock; FIG_AT.t = now; FIG_AT.left = 9; }
}
// The cell of handle s for facing fi and size lv: assigned on first use (bounds from the rig, shelf-packed into pages).
function fgCellFor(s, fi, lv) {
  const slot = fi * 5 + lv; let ci = s.cells[slot];
  if (ci >= 0 || FIG_CN >= FIG_CMAX) return ci;
  fgSetup(s.type, s.pose, s.view, s.frame / 8, s.seed, fi ? -1 : 1, -1, 0, 0);
  // bounds of everything drawn, in rig units
  let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
  for (let i = 0; i < 22; i++) {
    if ((i === FJ_IA || i === FJ_IB || i === FJ_IC) && !FR.item) continue;
    if ((i === FJ_DRM || i === FJ_DAX) && FR.item !== FIG_IT.drum) continue;
    if (i === FJ_DAX || i === FJ_IC) continue;
    x0 = Math.min(x0, FX[i]); x1 = Math.max(x1, FX[i]); y0 = Math.min(y0, FY[i]); y1 = Math.max(y1, FY[i]);
  }
  const hh = FR.hh, hx = FX[FJ_HEAD], hy = FY[FJ_HEAD];
  x0 = Math.min(x0, hx - hh * .85, FX[FJ_HAR] - 4, FX[FJ_HAL] - 4); x1 = Math.max(x1, hx + hh * .85, FX[FJ_HAR] + 4, FX[FJ_HAL] + 4);
  y0 = Math.min(y0, hy - hh * 1.35);
  if (FR.hatInHand) { y0 = Math.min(y0, FY[FJ_HAR] - hh * .7); x0 = Math.min(x0, FX[FJ_HAR] - hh * .7); x1 = Math.max(x1, FX[FJ_HAR] + hh * .7); }
  if (FR.item) {
    const dx = FX[FJ_IB] - FX[FJ_IA], dy = FY[FJ_IB] - FY[FJ_IA], d = Math.sqrt(dx * dx + dy * dy) || 1;
    const ext = FR.item === FIG_IT.musket ? 21 : FR.item === FIG_IT.oar || FR.item === FIG_IT.boathook ? 98 - d : FR.item === FIG_IT.drum ? 0 : 3;
    const ex = FX[FJ_IB] + dx / d * ext, ey = FY[FJ_IB] + dy / d * ext;
    x0 = Math.min(x0, ex - 4, FX[FJ_IA] - 3); x1 = Math.max(x1, ex + 4, FX[FJ_IA] + 3); y0 = Math.min(y0, ey - 4); y1 = Math.max(y1, ey + 4);
    FC_GX[FIG_CN] = FX[FJ_IB] + dx / d * (FR.item === FIG_IT.musket ? 18 : 0); FC_GY[FIG_CN] = FY[FJ_IB] + dy / d * (FR.item === FIG_IT.musket ? 18 : 0);
  } else { FC_GX[FIG_CN] = 0; FC_GY[FIG_CN] = 0; }
  if (FR.item === FIG_IT.drum) { x0 = Math.min(x0, FX[FJ_DRM] - hh); x1 = Math.max(x1, FX[FJ_DRM] + hh); y1 = Math.max(y1, FY[FJ_DRM] + hh); }
  const mg = s.ghost ? 3 + 4.5 / Math.max(.17, FIG_LV[lv] / 100) : 3;
  x0 -= mg; x1 += mg; y0 -= mg; y1 = Math.max(y1, 4) + mg - 1;
  const H = FIG_LV[lv], k = H / 100, w = Math.ceil((x1 - x0) * k) + 2, h = Math.min(FIG_PH, Math.ceil((y1 - y0) * k) + 2);
  if (w > FIG_PW) return -1;
  // shelf packing among this size's pages
  let p = -1;
  for (let i = 0; i < FIG_PAGES.length; i++) {
    const pg = FIG_PAGES[i]; if (pg.lv !== lv) continue;
    if (pg.x + w <= FIG_PW && h <= pg.shelfH) { p = i; break; }
    if (pg.shelfY + pg.shelfH + h <= FIG_PH) { pg.shelfY += pg.shelfH; pg.shelfH = h; pg.x = 0; p = i; break; }
  }
  if (p < 0) { p = FIG_PAGES.length; fgNewPage(lv, h); }
  const pg = FIG_PAGES[p];
  ci = FIG_CN++;
  FC_PAGE[ci] = p; FC_SX[ci] = pg.x; FC_SY[ci] = pg.shelfY; FC_SW[ci] = w; FC_SH[ci] = h; FC_AX[ci] = 1 - x0 * k; FC_AY[ci] = 1 - y0 * k;
  FC_LI[ci] = pg.n++; FC_LV[ci] = lv; FC_FACE[ci] = fi ? -1 : 1; FC_SPR[ci] = s;
  pg.x += w + 1;
  s.cells[slot] = ci;
  return ci;
}
function fgNewPage(lv, h) {
  const p = FIG_PAGES.length, pg = {name: 'crew:' + p, lv, shelfY: 0, shelfH: h, x: 0, n: 0, build: null, cv: [null, null, null, null], stamp: [-1, -1, -1, -1]};
  pg.build = (g, w, hh, key) => { FIG_CVI.set(g.canvas, {p, s: key | 0, f: new Uint8Array(1024)}); };
  FIG_PAGES.push(pg);
}
// The canvas of page p for light state st (once per page and state per frame), or null.
function fgPageCanvas(p, st) {
  const pg = FIG_PAGES[p];
  let cv = pg.cv[st];
  if (pg.stamp[st] !== FIG_AT.stamp || !cv || cv.width === 0) {
    cv = Art.cache.get(pg.name, st, FIG_PW, FIG_PH, pg.build); pg.cv[st] = cv; pg.stamp[st] = FIG_AT.stamp;
  }
  return cv && cv.width > 0 ? cv : null;
}
// Paint cell ci into its page canvas cv at light state st.
function fgPaintCell(ci, cv, st) {
  const g = cv.getContext('2d'), s = FC_SPR[ci], sx = FC_SX[ci], sy = FC_SY[ci], k = FIG_LV[FC_LV[ci]] / 100;
  g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(sx, sy, FC_SW[ci], FC_SH[ci]);
  g.save(); g.beginPath(); g.rect(sx, sy, FC_SW[ci], FC_SH[ci]); g.clip();
  g.translate(sx + FC_AX[ci], sy + FC_AY[ci]); g.scale(k, k);
  const O = fgSetup(s.type, s.pose, s.view, s.frame / 8, s.seed, FC_FACE[ci], -1, 0, 0);
  FIG_TS = fgStateTS(st, s.ghost); FG.t = 1.1 + s.seed; FG.ghost = s.ghost; FG.atlas = 1;
  fgLod(FIG_LV[FC_LV[ci]]);
  if (s.ghost) {                                                       // a soft halo of the key light around the phantom
    g.strokeStyle = FIG_TS.glint; g.fillStyle = FIG_TS.glint; g.lineJoin = 'round';
    for (let i = 0; i < 3; i++) { g.globalAlpha = .06 + i * .045; g.lineWidth = (3 - i) * 2.4 / Math.max(.5, k * .9); g.beginPath(); fgSilhouette(g); g.stroke(); }
    g.globalAlpha = 1;
  }
  fgPaint(g, FR, O); FG.atlas = 0;
  g.restore();
  FIG_AT.painted++;
}
// The canvas holding cell ci painted at state st, painting it now if the budget allows; else null.
function fgCellCanvas(ci, st, force) {
  const cv = fgPageCanvas(FC_PAGE[ci], st); if (!cv) return null;
  const inf = FIG_CVI.get(cv); if (!inf) return null;
  if (inf.f[FC_LI[ci]]) return inf.s === st ? cv : null;
  if (inf.s !== st) return null;
  const cost = FC_LV[ci] + 1;
  if (!force && FIG_AT.left < cost && FIG_AT.left < 9) return null;
  FIG_AT.left -= cost; fgPaintCell(ci, cv, st); inf.f[FC_LI[ci]] = 1;
  return cv;
}
// Any painted canvas for cell ci (another light state), used for a frame or two while the right one is painted.
function fgCellStale(ci) {
  const pg = FIG_PAGES[FC_PAGE[ci]];
  for (let st = 0; st < 4; st++) { const cv = pg.cv[st]; if (cv && cv.width > 0) { const inf = FIG_CVI.get(cv); if (inf && inf.f[FC_LI[ci]]) return cv; } }
  return null;
}
function fgBlit(c, cv, ci, x, y, h) {
  const kk = h / FIG_LV[FC_LV[ci]];
  c.drawImage(cv, FC_SX[ci], FC_SY[ci], FC_SW[ci], FC_SH[ci], x - FC_AX[ci] * kk, y - FC_AY[ci] * kk, FC_SW[ci] * kk, FC_SH[ci] * kk);
}
// drawFigureSprite(c, spr, x, y, h, alpha = 1, face = 1): spr with its feet at (x, y), h tall in the current transform's
// units. Extra, optional: k, the device px per unit of the current transform (saves reading the transform).
function drawFigureSprite(c, spr, x, y, h, alpha = 1, face = 1, k) {
  if (!spr || !(alpha > 0) || !(h > 0)) return;
  fgAtTick();
  if (k == null) k = fgDevScale(c);
  const dp = h * k, maxLv = spr.hb > 1.5 ? 4 : 3;
  let lv = dp <= 19 ? 0 : dp <= 38 ? 1 : dp <= 76 ? 2 : dp <= 134 ? 3 : 4; if (lv > maxLv) lv = maxLv;
  const fi = face === -1 ? 1 : 0, L = Art.light(), q = L.mix, a = Math.min(3, Math.floor(q)), b = Math.min(3, a + 1), f0 = q - a, f = f0 * f0 * (3 - 2 * f0);
  let ci = fgCellFor(spr, fi, lv);
  if (ci < 0) return;
  let cvA = fgCellCanvas(ci, a), cvB = f > .004 && b !== a ? fgCellCanvas(ci, b) : null;
  if (!cvA) {                                                         // not painted yet: a neighbouring size, or another light
    for (let d = 1; d <= 2 && !cvA; d++) for (let s2 = -1; s2 <= 1 && !cvA; s2 += 2) {
      const l2 = lv + d * s2; if (l2 < 0 || l2 > maxLv) continue;
      const c2 = spr.cells[fi * 5 + l2]; if (c2 >= 0) { const cv = fgCellCanvas(c2, a); if (cv) { ci = c2; cvA = cv; } }
    }
    if (!cvA) { cvA = fgCellStale(ci); cvB = null; }
    if (!cvA) cvA = fgCellCanvas(ci, a, true);                          // nothing painted anywhere yet: paint it now
    if (!cvA) return;
  }
  spr.cv = cvA; spr.ax = FC_SX[ci] + FC_AX[ci]; spr.ay = FC_SY[ci] + FC_AY[ci]; spr.h = FIG_LV[FC_LV[ci]];
  spr.sx = FC_SX[ci]; spr.sy = FC_SY[ci]; spr.sw = FC_SW[ci]; spr.sh = FC_SH[ci];
  const ga = c.globalAlpha;
  if (cvB) {                                                          // crossfade so the blend equals a lerp of the two lights
    const aA = alpha * (1 - f) / (1 - alpha * f);
    c.globalAlpha = ga * aA; fgBlit(c, cvA, ci, x, y, h);
    c.globalAlpha = ga * alpha * f; fgBlit(c, cvB, ci, x, y, h);
  } else { c.globalAlpha = ga * alpha; fgBlit(c, cvA, ci, x, y, h); }
  c.globalAlpha = ga;
  FIG_AT.drawn++;
}

/* ---------------- The phantom militia (art-spec 1.12: ghosts among the cedars) ---------------- */
const FIG_MIL_TYPE = [], FIG_MIL_SEED = [];
for (let i = 0; i < 16; i++) { FIG_MIL_TYPE.push(i === 4 ? 'militiaOfficer' : i === 2 || i === 10 ? 'militiaCap' : 'militia'); FIG_MIL_SEED.push((i * 5 + 3) & 7); }
const FIG_GLINT = new Float32Array(48);
let FIG_GN = 0;
// drawMilitiaman(c, x, y, a, i, t): ghost number i (0..15) with its feet at world (x, y), alpha a.
function drawMilitiaman(c, x, y, a, i, t) {
  FIG_GN = 0; fgMilitiaman(c, x, y, a, i | 0, t, (S.camView ? S.camView.z : 1) * deviceScale()); fgGlints(c, t);
}
function fgMilitiaman(c, x, y, a, i, t, k) {
  if (!(a > .01)) return;
  const n = i & 15, type = FIG_MIL_TYPE[n], seed = FIG_MIL_SEED[n], h = Art.figH(type, y);
  const wave = S.huzzahT > 0, fr = wave ? (Math.floor(t * 7 + n) & 3) * 2 : 0;
  const spr = figureSprite(type, wave ? 'wave' : 'stand', fr, seed, 'front', 1);
  const face = n & 1 ? -1 : 1, ga = a * (.62 + .04 * (n % 3));
  drawFigureSprite(c, spr, x, y, h, ga, face, k);
  // the glint on the bayonet tip, collected for one fill
  const ci = spr.cells[(face === -1 ? 5 : 0) + (h * k <= 19 ? 0 : h * k <= 38 ? 1 : h * k <= 76 ? 2 : 3)];
  if (ci >= 0 && (FC_GX[ci] || FC_GY[ci]) && FIG_GN < 45) {
    const tw = .5 + .5 * Math.sin(t * 2.6 + n * 2.1);
    if (tw > .35) { FIG_GLINT[FIG_GN++] = x + FC_GX[ci] * h / 100; FIG_GLINT[FIG_GN++] = y + FC_GY[ci] * h / 100; FIG_GLINT[FIG_GN++] = tw * Math.min(1, a * 1.4); }
  }
}
// Paint (within the frame's budget) the standing ghost's cell for its size and the current light, without drawing it.
function fgPrefetch(type, seed, face, dp) {
  fgAtTick();
  const spr = figureSprite(type, 'stand', 0, seed, 'front', 1), lv = dp <= 19 ? 0 : dp <= 38 ? 1 : dp <= 76 ? 2 : 3;
  const ci = fgCellFor(spr, face === -1 ? 1 : 0, lv); if (ci < 0) return;
  fgCellCanvas(ci, Math.min(3, Math.floor(Art.light().mix)));
}
function fgGlints(c, t) {
  if (FIG_GN === 0) return;
  FIG_TS = fgLiveTS(0, 0);
  c.fillStyle = FIG_TS.glint; c.beginPath();
  for (let j = 0; j < FIG_GN; j += 3) {
    const x = FIG_GLINT[j], y = FIG_GLINT[j + 1], s = FIG_GLINT[j + 2] * 1.6;
    c.moveTo(x, y - s * 1.4); c.lineTo(x + s * .3, y - s * .3); c.lineTo(x + s * 1.2, y); c.lineTo(x + s * .3, y + s * .3); c.lineTo(x, y + s * 1.2); c.lineTo(x - s * .3, y + s * .3); c.lineTo(x - s * 1.2, y); c.lineTo(x - s * .3, y - s * .3); c.closePath();
  }
  const ga = c.globalAlpha; c.globalAlpha = ga * .85; c.fill(); c.globalAlpha = ga;
  FIG_GN = 0;
}
// drawMilitia(c, P, t, o): no o = gameplay (S.militiaA, faded by peopleUpdate); o = {xs, alpha} = a scene's ghosts.
function drawMilitia(c, P, t, o) {
  const k = (S.camView ? S.camView.z : 1) * deviceScale(), bp = beatPulse();
  FIG_GN = 0;
  if (o) {
    const a = o.alpha != null ? +o.alpha : 1; if (!(a > 0) || !o.xs) return;
    for (let i = 0; i < o.xs.length; i++) { const mx = o.xs[i]; fgMilitiaman(c, mx, backDuneY(mx) + 6 + Math.sin(t * 2 + i) * .5, a, i + 3, t, k); }
    fgGlints(c, t);
    return;
  }
  const A = S.militiaA; if (!A) return;
  // spare paint budget goes to the standing ghosts that have not risen yet, so that they are ready when they do
  if (S.mode === 'play') for (let i = 0; i < MILITIA.length && FIG_AT.left > 4; i++) if (A[i] < .02) fgPrefetch(FIG_MIL_TYPE[i], FIG_MIL_SEED[i], i & 1 ? -1 : 1, Art.figH(FIG_MIL_TYPE[i], backDuneY(MILITIA[i])) * k);
  for (let i = 0; i < MILITIA.length; i++) {
    const a = A[i]; if (a < .02) continue;
    const mx = MILITIA[i], my = backDuneY(mx) + 6 + (1 - a) * 7 - bp * (i % 2 ? 1.6 : 1);
    fgMilitiaman(c, mx, my, a, i, t, k);
  }
  fgGlints(c, t);
}

/* ---------------- Props (art-spec 1.0, 1.12, 4.6), world space ---------------- */
// Fife: (x, y) its centre, len its length, ang its angle. Boxwood with brass ferrules and six holes.
function drawFife(c, P, x, y, len = 4.2, ang = 0) {
  FIG_TS = fgLiveTS(0, 0);
  const ux = Math.cos(ang), uy = Math.sin(ang), hx = ux * len / 2, hy = uy * len / 2, w = len * .12;
  c.lineCap = 'round'; c.strokeStyle = fgL(FM.box); c.lineWidth = w; c.beginPath(); c.moveTo(x - hx, y - hy); c.lineTo(x + hx, y + hy); c.stroke();
  c.strokeStyle = fgL(FM.brassP); c.lineWidth = w * 1.25; c.beginPath(); c.moveTo(x - hx, y - hy); c.lineTo(x - hx * .86, y - hy * .86); c.moveTo(x + hx * .86, y + hy * .86); c.lineTo(x + hx, y + hy); c.stroke();
  if (len * fgDevScale(c) > 14) {
    c.fillStyle = fgL(FM.hole); c.beginPath();
    for (let i = -1; i < 6; i++) { const t = i < 0 ? -.36 : -.1 + i * .085 + (i > 2 ? .04 : 0), px = x + ux * len * t, py = y + uy * len * t; c.moveTo(px + w * .25, py); c.ellipse(px, py, w * .25, w * .2, ang, 0, FIG_TAU); }
    c.fill();
  }
}
// Drum: (x, y) the bottom centre, d the diameter, tilt (radians), beat 0..1 bounces the sticks resting on the head.
function drawDrum(c, P, x, y, d = 4, tilt = 0, beat = 0) {
  FIG_TS = fgLiveTS(0, 0);
  const r = d / 2, e = r * .32, hgt = d * .95;
  c.save(); c.translate(x, y); c.rotate(tilt);
  c.fillStyle = fgL(FM.drumSh); c.beginPath(); c.moveTo(-r, -hgt); c.lineTo(-r, 0); c.ellipse(0, 0, r, e, 0, Math.PI, 0, true); c.lineTo(r, -hgt); c.closePath(); c.fill();
  c.fillStyle = fgS(FM.drumSh); c.beginPath(); c.moveTo(-r, -hgt); c.lineTo(-r, 0); c.ellipse(0, 0, r, e, 0, Math.PI, Math.PI * 1.35, true); c.lineTo(-r * .45, -hgt); c.closePath(); c.fill();
  c.strokeStyle = fgL(FM.rope); c.lineWidth = d * .035; c.beginPath();
  for (let i = 0; i <= 6; i++) { const a0 = Math.PI * (i / 6), a1 = Math.PI * ((i + .5) / 6); const px = -Math.cos(a0) * r, py = -hgt + Math.sin(a0) * e, qx = -Math.cos(a1) * r, qy = Math.sin(a1) * e; if (i === 0) c.moveTo(px, py); else c.lineTo(px, py); if (i < 6) c.lineTo(qx, qy); }
  c.stroke();
  c.strokeStyle = fgL(FM.hoop); c.lineWidth = d * .09; c.beginPath(); c.ellipse(0, 0, r, e, 0, 0, Math.PI); c.stroke();
  c.fillStyle = fgL(FM.calf); c.beginPath(); c.ellipse(0, -hgt, r, e, 0, 0, FIG_TAU); c.fill();
  c.strokeStyle = fgL(FM.hoop); c.beginPath(); c.ellipse(0, -hgt, r, e, 0, 0, FIG_TAU); c.stroke();
  const lift = beat * d * .25;
  c.strokeStyle = fgL(FM.stick); c.lineWidth = d * .05; c.lineCap = 'round'; c.beginPath();
  c.moveTo(-r * .7, -hgt - e * .2 - lift); c.lineTo(r * .55, -hgt - e * .9 - lift * .4); c.moveTo(-r * .5, -hgt - e * .9 - lift * .4); c.lineTo(r * .75, -hgt - e * .1 - lift); c.stroke();
  c.restore();
}
// Spyglass: (x, y) its centre, len its length, ang, ext 0..1 the draw tube.
function drawSpyglass(c, P, x, y, len = 6, ang = 0, ext = 1) {
  FIG_TS = fgLiveTS(0, 0);
  const ux = Math.cos(ang), uy = Math.sin(ang), x0 = x - ux * len / 2, y0 = y - uy * len / 2, l1 = len * .55, lt = len * (.55 + .45 * clamp(ext, 0, 1));
  c.lineCap = 'butt';
  c.strokeStyle = fgL(FM.leather); c.lineWidth = len * .14; c.beginPath(); c.moveTo(x0, y0); c.lineTo(x0 + ux * l1, y0 + uy * l1); c.stroke();
  c.strokeStyle = fgL(FM.brassP); c.lineWidth = len * .1; c.beginPath(); c.moveTo(x0 + ux * l1, y0 + uy * l1); c.lineTo(x0 + ux * lt, y0 + uy * lt); c.stroke();
  c.lineWidth = len * .16; c.beginPath(); c.moveTo(x0, y0); c.lineTo(x0 + ux * len * .06, y0 + uy * len * .06); c.moveTo(x0 + ux * (lt - len * .05), y0 + uy * (lt - len * .05)); c.lineTo(x0 + ux * lt, y0 + uy * lt); c.stroke();
  c.lineCap = 'round';
}
// Bench: (x, y) the ground under the seat's centre (GEO.BENCH), len its length.
function drawBench(c, P, x, y, len = 11) {
  FIG_TS = fgLiveTS(0, 0);
  const th = len * .14, seat = y - len * .1;
  c.fillStyle = fgS(FM.bench); c.fillRect(x - len * .42, seat, len * .08, len * .1); c.fillRect(x + len * .34, seat, len * .08, len * .1);
  c.fillStyle = fgL(FM.bench); c.fillRect(x - len / 2, seat - th * .6, len, th * .6);
  c.fillStyle = fgS(FM.bench); c.fillRect(x - len / 2, seat - th * .12, len, th * .2);
}
