'use strict';
/* The Army of Two: the land: Cedar Point, the lighthouse and keeper's house, dunes, cedars, beach.
   Owner: W2 (land, light and sky). Contracts (aot/contracts.md B.3): drawPoint, drawLighthouse(lamp), drawHouse(h),
   LAND_EARLY, drawShore, drawBackDune, drawFrontDune; backDuneY, frontDuneY and CEDARS are read by others.
   The stubs draw today's land: the tower, lantern, beam and house all still come from drawLighthouse. */
// Render-order switch (read by render.js): false = today's order, the lighthouse and house drawn after the shore
// (layer 12); true = art-spec 4.8, the point, tower, house and the story 'point' band drawn before the harbor vessels
// (layers 7a-7d), and the fog moved from layer 7 to 12. W2 sets it true in the same change that removes the old bluff.
const LAND_EARLY = false;
// Cedar Point land, First Cliff, the bar surf, boulders and the tower's cast shadow (layer 7a). Stub: nothing.
function drawPoint(c, P, t) {}
// The keeper's house and yard from h = S.house (layer 7c, or right after the lighthouse). Stub: nothing (today's house
// is still part of drawLighthouse).
function drawHouse(c, P, t, h = S.house) {}
const CEDARS = [30, 98, 160, 462, 515, 818, 858, 1150, 1248].map((x, i) => ({x, h: 62 + hash(i + 40) * 46, w: 22 + hash(i + 60) * 12}));
const HATCH = Array.from({length: 260}, (_, i) => ({x: hash(i + 500) * W, d: 6 + hash(i + 900) * 40, len: 7 + hash(i + 700) * 14, light: hash(i + 1100) < .45, back: i < 90}));
const backDuneY = x => 518 + Math.sin(x * .011) * 9 + Math.sin(x * .027 + 1) * 5;
const frontDuneY = x => { let y = 598; for (const L of LANES) y -= 30 * Math.exp(-Math.pow((x - L) / 115, 2)); return y + Math.sin(x * .05) * 2; };

// The tower and its lantern, lit from lamp = S.lamp. Stub: today's tower, lantern, beam and house; lamp is not read.
function drawLighthouse(c, P, t, lamp = S.lamp) {
  const bx = 1188, by = 452;
  // bluff
  c.fillStyle = mix('#6b625a', P.duneDark, .4);
  c.beginPath(); c.moveTo(1050, BEACH + 4); c.quadraticCurveTo(1080, by + 10, 1110, by - 2); c.lineTo(W, by - 8); c.lineTo(W, BEACH + 30); c.closePath(); c.fill();
  c.fillStyle = 'rgba(0,0,0,.18)';
  for (let i = 0; i < 6; i++) { c.beginPath(); c.ellipse(1075 + i * 34, by + 20 + hash(i + 7) * 12, 16, 7, 0, 0, Math.PI * 2); c.fill(); }
  c.fillStyle = P.grass; c.beginPath(); c.moveTo(1100, by); c.quadraticCurveTo(1180, by - 10, W, by - 10); c.lineTo(W, by - 2); c.lineTo(1100, by + 4); c.fill();
  // keeper's house
  const hx = 1085, hy = by - 2;
  c.fillStyle = mix('#efe9dc', P.cloudShade, .3); c.fillRect(hx, hy - 34, 62, 34);
  c.fillStyle = mix('#7a3b2a', P.duneDark, .3);
  c.beginPath(); c.moveTo(hx - 6, hy - 34); c.lineTo(hx + 31, hy - 58); c.lineTo(hx + 68, hy - 34); c.fill();
  c.fillRect(hx + 44, hy - 62, 8, 16);
  const win = P.dusk > .3 ? `rgba(255,210,120,${.5 + P.dusk * .5})` : '#5c7080';
  c.fillStyle = win; c.fillRect(hx + 10, hy - 26, 10, 12); c.fillRect(hx + 42, hy - 26, 10, 12);
  c.fillStyle = '#4a3020'; c.fillRect(hx + 26, hy - 22, 10, 22);
  for (let i = 0; i < 3; i++) { const k = (t * .25 + i / 3) % 1; c.fillStyle = `rgba(230,230,230,${.35 * (1 - k)})`; c.beginPath(); c.arc(hx + 48 + k * 30, hy - 66 - k * 40, 4 + k * 10, 0, Math.PI * 2); c.fill(); }
  // tower
  const top = by - 168;
  const g = c.createLinearGradient(bx - 24, 0, bx + 24, 0);
  const stone = mix('#d9d4c8', P.cloudShade, .25);
  g.addColorStop(0, mix(stone, '#000000', .25)); g.addColorStop(.45, stone); g.addColorStop(1, mix(stone, '#000000', .4));
  c.fillStyle = g;
  c.beginPath(); c.moveTo(bx - 25, by); c.lineTo(bx - 17, top); c.lineTo(bx + 17, top); c.lineTo(bx + 25, by); c.fill();
  c.strokeStyle = 'rgba(0,0,0,.12)'; c.lineWidth = 1;
  for (let y = by - 12; y > top; y -= 12) { const w = lerp(25, 17, (by - y) / (by - top)); c.beginPath(); c.moveTo(bx - w, y); c.lineTo(bx + w, y); c.stroke(); }
  c.fillStyle = '#3a3a3a'; c.fillRect(bx - 4, by - 70, 8, 12); c.fillRect(bx - 4, by - 130, 8, 12);
  // gallery + lantern
  c.fillStyle = '#222'; c.fillRect(bx - 24, top - 4, 48, 5);
  c.strokeStyle = '#222'; c.lineWidth = 1.5; for (let i = -22; i <= 22; i += 6) { c.beginPath(); c.moveTo(bx + i, top - 4); c.lineTo(bx + i, top - 12); c.stroke(); }
  c.beginPath(); c.moveTo(bx - 24, top - 12); c.lineTo(bx + 24, top - 12); c.stroke();
  const glow = .55 + P.dusk * .45 + Math.sin(t * 3) * .05;
  c.fillStyle = `rgba(255,220,130,${glow})`; c.fillRect(bx - 12, top - 28, 24, 24);
  c.strokeStyle = '#222'; c.lineWidth = 2; c.strokeRect(bx - 12, top - 28, 24, 24); c.beginPath(); c.moveTo(bx, top - 28); c.lineTo(bx, top - 4); c.stroke();
  c.fillStyle = '#222'; c.beginPath(); c.moveTo(bx - 15, top - 28); c.quadraticCurveTo(bx, top - 46, bx + 15, top - 28); c.fill();
  c.beginPath(); c.arc(bx, top - 44, 3, 0, Math.PI * 2); c.fill();
  // glow halo
  const lg = c.createRadialGradient(bx, top - 16, 0, bx, top - 16, 70 + P.dusk * 50);
  lg.addColorStop(0, `rgba(255,220,140,${.35 + P.dusk * .4})`); lg.addColorStop(1, 'rgba(255,220,140,0)');
  c.fillStyle = lg; c.beginPath(); c.arc(bx, top - 16, 120, 0, Math.PI * 2); c.fill();
  // sweeping beam at dusk
  if (P.dusk > .2) {
    const a = Math.PI - .16 + Math.sin(t * .55) * .4, len = 1100, sp = .06;
    c.save(); c.globalCompositeOperation = 'lighter';
    const bg = c.createLinearGradient(bx, top - 16, bx + Math.cos(a) * len, top - 16 + Math.sin(a) * len);
    bg.addColorStop(0, `rgba(255,230,160,${.3 * P.dusk})`); bg.addColorStop(1, 'rgba(255,230,160,0)');
    c.fillStyle = bg; c.beginPath(); c.moveTo(bx, top - 16);
    c.lineTo(bx + Math.cos(a - sp) * len, top - 16 + Math.sin(a - sp) * len); c.lineTo(bx + Math.cos(a + sp) * len, top - 16 + Math.sin(a + sp) * len); c.fill();
    c.restore();
  }
}

function drawShore(c, P, t) {
  // foam
  const surge = Math.sin(t * .8) * 5;
  c.fillStyle = 'rgba(255,255,255,.75)';
  c.beginPath(); c.moveTo(0, BEACH + 10);
  for (let x = 0; x <= W; x += 20) c.lineTo(x, BEACH - 2 + surge + Math.sin(x * .021 + t * 1.2) * 3);
  c.lineTo(W, BEACH + 10); c.fill();
  // sand
  const g = c.createLinearGradient(0, BEACH, 0, 560);
  g.addColorStop(0, mix(P.sand, '#5a4a3a', .3)); g.addColorStop(.25, P.sand); g.addColorStop(1, P.dune);
  c.fillStyle = g;
  c.beginPath(); c.moveTo(0, H);
  for (let x = 0; x <= W; x += 20) c.lineTo(x, BEACH + 4 + surge * .6 + Math.sin(x * .021 + t * 1.2) * 2);
  c.lineTo(W, H); c.fill();
}

// between(c, P, t): render's militia layer (14m). W2 calls it between the cedar rows so the ghosts stand among the
// cedars (art-spec 4.8), and always before the hiding cedar. Stub: after every cedar, as today.
function drawBackDune(c, P, t, between = null) {
  c.fillStyle = mix(P.dune, P.duneDark, .5);
  c.beginPath(); c.moveTo(0, H);
  for (let x = 0; x <= W; x += 8) c.lineTo(x, backDuneY(x) + (hash(x * .71) - .5) * 2);
  c.lineTo(W, H); c.fill();
  c.lineCap = 'round'; c.lineWidth = 1.3;
  for (const h of HATCH) { if (!h.back) continue; const y = backDuneY(h.x) + 4 + h.d * .5; c.strokeStyle = h.light ? rgba(P.sand, .3) : rgba(P.duneDark, .35); c.beginPath(); c.moveTo(h.x, y); c.quadraticCurveTo(h.x + h.len * .5, y - 3, h.x + h.len, y - 1); c.stroke(); }
  // cedars
  for (const cd of CEDARS) {
    const by = backDuneY(cd.x) + 4, sway = Math.sin(t * .8 + cd.x) * 2;
    c.fillStyle = '#3b2a1c'; c.fillRect(cd.x - 2.5, by - 14, 5, 14);
    for (let k = 0; k < 4; k++) {
      const yy = by - 10 - k * cd.h * .22, w = cd.w * (1 - k * .2);
      c.fillStyle = mix(P.cedar, '#000000', k % 2 ? .15 : 0);
      c.beginPath(); c.moveTo(cd.x - w, yy); c.lineTo(cd.x + sway * (k + 1) * .3, yy - cd.h * .38); c.lineTo(cd.x + w, yy); c.fill();
    }
  }
  if (between) between(c, P, t);
}

function drawFrontDune(c, P, t) {
  const g = c.createLinearGradient(0, 560, 0, HW_Y + 8);
  g.addColorStop(0, P.dune); g.addColorStop(1, P.duneDark);
  c.fillStyle = g;
  c.beginPath(); c.moveTo(0, H);
  for (let x = 0; x <= W; x += 6) c.lineTo(x, frontDuneY(x) + (hash(x * .37) - .5) * 2.4);
  c.lineTo(W, H); c.fill();
  c.lineCap = 'round'; c.lineWidth = 1.4;
  for (const h of HATCH) { if (h.back) continue; const y = frontDuneY(h.x) + h.d; c.strokeStyle = h.light ? rgba(P.sand, .35) : rgba(P.duneDark, .35); c.beginPath(); c.moveTo(h.x, y); c.quadraticCurveTo(h.x + h.len * .5, y - 3, h.x + h.len, y - 1); c.stroke(); }
  c.lineCap = 'round';
  for (let x = 4; x < W; x += 8) {
    const base = frontDuneY(x) + 5, n = 2 + Math.floor(hash(x) * 3);
    for (let k = 0; k < n; k++) {
      const h = 14 + hash(x + k * 13) * 24, lean = (hash(x * 3 + k) - .5) * 14, sw = Math.sin(t * 1.6 + x * .025 + k) * 5;
      c.strokeStyle = mix(P.grass, k % 2 ? '#e8d48a' : '#2f3a18', .2 + hash(x + k) * .25); c.lineWidth = 1.6;
      c.beginPath(); c.moveTo(x + k * 2, base); c.quadraticCurveTo(x + k * 2 + lean * .5, base - h * .6, x + k * 2 + lean + sw, base - h); c.stroke();
    }
  }
  // lane markers: small driftwood signs
  for (let i = 0; i < 3; i++) {
    const x = LANES[i] + 70, y = frontDuneY(x) + 8;
    c.fillStyle = 'rgba(40,26,14,.6)'; c.fillRect(x - 1.5, y - 22, 3, 22);
  }
}
