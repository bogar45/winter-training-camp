'use strict';
/* The Army of Two: scene drawing */
// Per-frame visual-only state (flags, gulls, wakes...). Called from update() every frame, in every mode.
function sceneUpdate(dt) {}
const CLOUDS = Array.from({length: 9}, (_, i) => ({x: hash(i) * 1500 - 100, y: 40 + hash(i + 9) * 140, s: .6 + hash(i + 3) * .9, v: 4 + hash(i + 5) * 8,
  puffs: Array.from({length: 6}, (_, k) => ({dx: (k - 2.5) * 34 + hash(i * 7 + k) * 20, dy: -hash(i * 3 + k) * 26, r: 30 + hash(i * 5 + k) * 26}))}));
const CEDARS = [30, 98, 160, 462, 515, 818, 858, 1150, 1248].map((x, i) => ({x, h: 62 + hash(i + 40) * 46, w: 22 + hash(i + 60) * 12}));
const MILITIA = [60, 128, 190, 440, 488, 540, 790, 838, 880, 1135, 1180, 1215, 1255, 240, 700, 1040];
const GULLS = Array.from({length: 5}, (_, i) => ({x: hash(i + 80) * W, y: 70 + hash(i + 90) * 110, v: 18 + hash(i + 70) * 20, ph: hash(i) * 6, s: .6 + hash(i + 2) * .6}));

/* Painted-paper texture, brush hatching and ambient extras */
const PAPER = (() => {
  const pc = document.createElement('canvas'); pc.width = pc.height = 256; const c = pc.getContext('2d');
  const img = c.createImageData(256, 256);
  for (let i = 0; i < img.data.length; i += 4) {
    const v = 255 - Math.random() * 30 - (Math.random() < .015 ? 36 : 0);
    img.data[i] = v; img.data[i + 1] = v - 4; img.data[i + 2] = v - 12; img.data[i + 3] = 255;
  }
  c.putImageData(img, 0, 0);
  c.strokeStyle = 'rgba(120,90,50,.10)'; c.lineWidth = .7;
  for (let i = 0; i < 70; i++) {
    const x = Math.random() * 256, y = Math.random() * 256, a = Math.random() * Math.PI;
    c.beginPath(); c.moveTo(x, y); c.quadraticCurveTo(x + Math.cos(a) * 10 + 4, y + Math.sin(a) * 10, x + Math.cos(a) * 22, y + Math.sin(a) * 22); c.stroke();
  }
  return pc;
})();
let paperPat = null;
const HATCH = Array.from({length: 260}, (_, i) => ({x: hash(i + 500) * W, d: 6 + hash(i + 900) * 40, len: 7 + hash(i + 700) * 14, light: hash(i + 1100) < .45, back: i < 90}));
const FIREFLIES = Array.from({length: 26}, (_, i) => ({x: hash(i + 1300) * W, y: 470 + hash(i + 1400) * 110, ph: hash(i + 1500) * 6}));
const FOG = Array.from({length: 7}, (_, i) => ({y: HORIZON - 10 + i * 38, v: 6 + hash(i + 1600) * 10, x: hash(i + 1700) * 1400, w: 500 + hash(i + 1800) * 500}));
const reflCv = document.createElement('canvas'); reflCv.width = W; reflCv.height = 300;
const reflCx = reflCv.getContext('2d');
const CX = W / 2, CY = HW_Y / 2;
const easeIO = k => k < .5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;

function palette() {
  const a = Math.floor(S.mix), b = Math.min(2, a + 1), t = S.mix - a, A1 = PALETTES[a], B1 = PALETTES[b], o = {};
  for (const k in A1) o[k] = typeof A1[k] === 'number' ? lerp(A1[k], B1[k], t) : mix(A1[k], B1[k], t);
  return o;
}
const backDuneY = x => 518 + Math.sin(x * .011) * 9 + Math.sin(x * .027 + 1) * 5;
const frontDuneY = x => { let y = 598; for (const L of LANES) y -= 30 * Math.exp(-Math.pow((x - L) / 115, 2)); return y + Math.sin(x * .05) * 2; };

function drawSky(c, P, t) {
  let g = c.createLinearGradient(0, 0, 0, HORIZON);
  g.addColorStop(0, P.skyTop); g.addColorStop(.62, P.skyMid); g.addColorStop(1, P.skyLow);
  c.fillStyle = g; c.fillRect(0, 0, W, HORIZON + 2);
  if (P.dusk > .6) {
    for (let i = 0; i < 40; i++) {
      const a = (P.dusk - .6) * 2.5 * (.4 + .6 * Math.abs(Math.sin(t * 1.5 + i)));
      c.fillStyle = `rgba(255,250,235,${a * .7 * (1 - hash(i + 200) * .5)})`;
      c.fillRect(hash(i + 100) * W, hash(i + 150) * 90, 1.6, 1.6);
    }
  }
  const sx = 990, sy = P.sunY;
  g = c.createRadialGradient(sx, sy, 0, sx, sy, 330);
  g.addColorStop(0, rgba(P.sunGlow, .75)); g.addColorStop(.25, rgba(P.sunGlow, .3)); g.addColorStop(1, rgba(P.sunGlow, 0));
  c.fillStyle = g; c.fillRect(0, 0, W, HORIZON + 2);
  c.save(); c.beginPath(); c.rect(0, 0, W, HORIZON); c.clip();
  c.fillStyle = P.sun; c.beginPath(); c.arc(sx, sy, 34, 0, Math.PI * 2); c.fill();
  c.restore();
  // clouds
  for (const cl of CLOUDS) {
    const x = ((cl.x + t * cl.v) % 1600) - 160, y = cl.y;
    for (const pass of [0, 1]) {
      for (const p of cl.puffs) {
        const px = x + p.dx * cl.s, py = y + p.dy * cl.s + (pass ? 0 : 10 * cl.s), r = p.r * cl.s;
        const gg = c.createRadialGradient(px, py, r * .2, px, py, r);
        const col = pass ? P.cloud : P.cloudShade;
        gg.addColorStop(0, rgba(col, pass ? .85 : .7)); gg.addColorStop(.7, rgba(col, pass ? .45 : .35)); gg.addColorStop(1, rgba(col, 0));
        c.fillStyle = gg; c.beginPath(); c.arc(px, py, r, 0, Math.PI * 2); c.fill();
      }
    }
  }
  // gulls
  c.strokeStyle = P.dusk > .5 ? 'rgba(40,30,50,.8)' : 'rgba(60,60,70,.8)'; c.lineWidth = 1.8; c.lineCap = 'round';
  for (const gl of GULLS) {
    const x = ((gl.x + t * gl.v) % (W + 100)) - 50, y = gl.y + Math.sin(t * .7 + gl.ph) * 8, f = Math.sin(t * 6 + gl.ph) * 5 * gl.s, w = 10 * gl.s;
    c.beginPath(); c.moveTo(x - w, y - f); c.quadraticCurveTo(x - w / 2, y - 4 * gl.s, x, y); c.quadraticCurveTo(x + w / 2, y - 4 * gl.s, x + w, y - f); c.stroke();
  }
  // far headland
  c.fillStyle = P.land;
  c.beginPath(); c.moveTo(0, HORIZON + 1);
  for (let x = 0; x <= 360; x += 20) c.lineTo(x, HORIZON - 14 * Math.sin(Math.PI * x / 360) - Math.sin(x * .09) * 2);
  c.lineTo(360, HORIZON + 1); c.fill();
}

function drawSea(c, P, t) {
  let g = c.createLinearGradient(0, HORIZON, 0, BEACH);
  g.addColorStop(0, P.seaFar); g.addColorStop(1, P.seaNear);
  c.fillStyle = g; c.fillRect(0, HORIZON, W, BEACH - HORIZON + 4);
  // horizon haze
  g = c.createLinearGradient(0, HORIZON - 6, 0, HORIZON + 30);
  g.addColorStop(0, rgba(P.skyLow, .0)); g.addColorStop(.3, rgba(P.skyLow, .5)); g.addColorStop(1, rgba(P.skyLow, 0));
  c.fillStyle = g; c.fillRect(0, HORIZON - 6, W, 36);
  // sun path
  const sx = 990;
  g = c.createLinearGradient(sx - 140, 0, sx + 140, 0);
  g.addColorStop(0, rgba(P.sunGlow, 0)); g.addColorStop(.5, rgba(P.sunGlow, .22 + P.dusk * .15)); g.addColorStop(1, rgba(P.sunGlow, 0));
  c.fillStyle = g; c.fillRect(sx - 140, HORIZON, 280, BEACH - HORIZON);
  // wave lines
  c.lineCap = 'round';
  for (let i = 0; i < 22; i++) {
    const f = i / 21, y0 = HORIZON + 4 + Math.pow(f, 1.6) * (BEACH - HORIZON - 8), amp = 1 + f * 4, freq = .03 - f * .018;
    c.strokeStyle = `rgba(255,255,255,${.06 + f * .1})`; c.lineWidth = .8 + f * 1.8;
    c.beginPath();
    for (let x = -10; x <= W + 10; x += 16) {
      const y = y0 + Math.sin(x * freq + t * (1 + f) + i * 1.7) * amp + Math.sin(x * freq * 2.3 - t * .8 + i) * amp * .4;
      x < 0 ? c.moveTo(x, y) : c.lineTo(x, y);
    }
    c.stroke();
  }
  // glitter
  for (let i = 0; i < 90; i++) {
    const yf = hash(i + 300), y = HORIZON + 3 + Math.pow(yf, 1.3) * (BEACH - HORIZON - 10), spread = 30 + yf * 160;
    const x = sx + (hash(i + 400) - .5) * spread * 2, a = Math.sin(t * 3 + i * 1.3);
    if (a > .4) { c.fillStyle = rgba(P.sun, (a - .4) * 1.4); c.fillRect(x, y, 2 + yf * 6, 1.2 + yf); }
  }
}

function drawFrigate(c, P, t) {
  const bob = Math.sin(t * .9) * 1.2, rot = Math.sin(t * .7) * .012;
  c.save(); c.translate(SHIP.x, SHIP.y + bob); c.rotate(rot); c.scale(.62, .62);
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
  c.restore();
}

function drawFrigateReflection(c, P, t) {
  reflCx.setTransform(1, 0, 0, 1, 0, 0); reflCx.clearRect(0, 0, W, 300);
  drawFrigate(reflCx, P, t);
  const axis = SHIP.y + 7, span = 130, x0 = 360, w = 560;
  c.save();
  for (let d = 0; d < span; d += 3) {
    const sy = axis - d - 3; if (sy < 0) break;
    c.globalAlpha = .3 * (1 - d / span);
    const dx = Math.sin(d * .22 + t * 2.4) * (1 + d * .035);
    c.drawImage(reflCv, x0, sy, w, 3, x0 + dx, axis + d * .9, w, 3);
  }
  c.restore();
}
function drawFog(c, P, t) {
  if (S.fog < .01) return;
  for (const f of FOG) {
    const span = W + f.w * 2, x = ((f.x + t * f.v) % span) - f.w;
    c.save(); c.translate(x, f.y); c.scale(1, .22);
    const g = c.createRadialGradient(0, 0, 0, 0, 0, f.w / 2);
    g.addColorStop(0, rgba(P.skyLow, .6 * S.fog)); g.addColorStop(1, rgba(P.skyLow, 0));
    c.fillStyle = g; c.beginPath(); c.arc(0, 0, f.w / 2, 0, Math.PI * 2); c.fill(); c.restore();
  }
}
function drawFireGlow(c, t) {
  c.save(); c.globalCompositeOperation = 'lighter';
  for (const s of S.schooners) {
    if (!s.burnt) continue;
    const k = s.burn < 7 ? 1 : Math.max(.25, 1 - (s.burn - 7) / 10);
    const fl = .8 + Math.sin(t * 9 + s.lane) * .12 + Math.sin(t * 23) * .08, r = 170 * k * fl;
    const g = c.createRadialGradient(s.x, s.y - 20, 0, s.x, s.y - 20, r);
    g.addColorStop(0, `rgba(255,140,50,${.35 * k})`); g.addColorStop(1, 'rgba(255,90,20,0)');
    c.fillStyle = g; c.beginPath(); c.arc(s.x, s.y - 20, r, 0, Math.PI * 2); c.fill();
    c.save(); c.translate(s.x, s.y - 8); c.scale(1, .16);
    const g2 = c.createRadialGradient(0, 0, 0, 0, 0, 220 * k);
    g2.addColorStop(0, `rgba(255,150,60,${.4 * k * fl})`); g2.addColorStop(1, 'rgba(255,150,60,0)');
    c.fillStyle = g2; c.beginPath(); c.arc(0, 0, 220 * k, 0, Math.PI * 2); c.fill(); c.restore();
  }
  c.restore();
}
function drawFireflies(c, P, t) {
  const k = (P.dusk - .6) / .4;
  c.save(); c.globalCompositeOperation = 'lighter';
  for (const f of FIREFLIES) {
    const x = f.x + Math.sin(t * .5 + f.ph) * 30, y = f.y + Math.sin(t * .8 + f.ph * 2) * 14;
    const a = k * Math.max(0, Math.sin(t * 1.7 + f.ph * 3));
    if (a < .05) continue;
    const g = c.createRadialGradient(x, y, 0, x, y, 9);
    g.addColorStop(0, `rgba(255,240,140,${a})`); g.addColorStop(1, 'rgba(255,240,140,0)');
    c.fillStyle = g; c.beginPath(); c.arc(x, y, 9, 0, Math.PI * 2); c.fill();
  }
  c.restore();
}

function drawLighthouse(c, P, t) {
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

function drawSchooner(c, P, s, t) {
  const bob = Math.sin(t * 1.3 + s.bob) * 1.5, burnt = s.burnt;
  c.save(); c.translate(s.x, s.y + bob); c.rotate(Math.sin(t + s.bob) * .02);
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
    const w = Math.sin(t * 4 + s.bob) * 2;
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
  c.fillStyle = 'rgba(0,0,0,.12)'; c.beginPath(); c.ellipse(s.x, s.y + 12, 60, 5, 0, 0, Math.PI * 2); c.fill();
}

function drawBoat(c, P, b, t) {
  const {x, y} = boatXY(b), s = boatScale(b);
  const dir = b.st === 'flee' ? -1 : 1;
  const facing = (LANES[b.lane] - SHIP.x) >= 0 ? 1 : -1;
  const shiver = b.shiver > 0 || b.fear > .6 ? Math.sin(t * 50) * 1.2 : 0;
  c.save(); c.globalAlpha = b.alpha;
  c.translate(x + shiver * s, y); const bs = b.boss ? 1.2 : 1; c.scale(s * facing * dir * bs, s * bs);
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
  if (b.boss) { c.fillStyle = '#e8c050'; c.fillRect(-64, -4, 130, 3); c.fillRect(-40, 4, 90, 2); c.fillStyle = '#7a1418'; c.fillRect(-30, -44, 60, 4); c.fillStyle = '#e8c050'; c.fillRect(-30, -45, 60, 1.5); }
  c.fillStyle = 'rgba(0,0,0,.25)'; c.fillRect(-56, 6, 104, 4);
  c.restore();
  // fear meter
  if (b.st === 'row' && b.fear > .02) {
    const bw = 70 * Math.max(.6, s), bx = x - bw / 2, by = y - 95 * s - 10;
    c.fillStyle = 'rgba(20,16,12,.55)'; rr(c, bx - 2, by - 2, bw + 4, 9, 4); c.fill();
    c.fillStyle = b.boss ? '#e8c050' : b.fear > .7 ? '#ffe07a' : '#f4e7c6'; rr(c, bx, by, bw * b.fear, 5, 2.5); c.fill();
    if (b.fear > .7) { c.fillStyle = '#ffe07a'; c.font = `${Math.round(22 * Math.max(.7, s))}px "IM Fell English SC", Georgia`; c.textAlign = 'center'; c.fillText('!', x, by - 6 + Math.sin(t * 10) * 2); }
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

function drawBackDune(c, P, t) {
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
  // phantom militia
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

function drawSister(c, x, y, who, t, sc = 1.6) {
  const P = S.P;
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

function drawCameo(c, x, y, t) {
  c.save(); c.beginPath(); c.ellipse(x, y, 26, 24, 0, 0, Math.PI * 2); c.clip();
  const g = c.createLinearGradient(0, y - 24, 0, y + 24); g.addColorStop(0, S.P.skyMid); g.addColorStop(1, S.P.dune);
  c.fillStyle = g; c.fillRect(x - 30, y - 30, 60, 60);
  drawSister(c, x - 10, y + 52, 0, t, .78); drawSister(c, x + 11, y + 54, 1, t + .3, .78);
  c.restore();
  c.strokeStyle = '#8a6418'; c.lineWidth = 2.5; c.beginPath(); c.ellipse(x, y, 26, 24, 0, 0, Math.PI * 2); c.stroke();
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

function drawRings(c) {
  for (const r of S.rings) {
    c.strokeStyle = r.lane === 0 ? `rgba(255,225,140,${r.life * .7})` : r.lane === 1 ? `rgba(255,140,120,${r.life * .7})` : `rgba(255,255,255,${r.life * .6})`;
    c.lineWidth = r.big ? 3.5 : 2;
    c.beginPath(); c.ellipse(r.x, r.y, r.r, r.r * .45, 0, Math.PI * 1.05, Math.PI * 1.95); c.stroke();
  }
}

function drawParticles(c, layer) {
  for (const p of S.parts) {
    const a = clamp(p.life / p.max, 0, 1);
    const L = p.type === 'spark' ? 'front' : (p.type === 'note' || p.type === 'ember' || p.type === 'mist' || p.type === 'hat') ? 'mid' : 'back';
    if (L !== layer) continue;
    if (p.type === 'ember') { c.fillStyle = rgba(p.c, a); c.beginPath(); c.arc(p.x + Math.sin(p.life * 5 + p.ph) * 4, p.y, p.size, 0, Math.PI * 2); c.fill(); continue; }
    if (p.type === 'hat') { c.save(); c.translate(p.x, p.y); c.rotate(p.rot); c.globalAlpha = a; c.fillStyle = '#111'; c.beginPath(); c.ellipse(0, 0, p.size, p.size * .45, 0, Math.PI, Math.PI * 2); c.fill(); c.fillStyle = '#d9ad4a'; c.fillRect(-1, -p.size * .38, 2, 2); c.restore(); continue; }
    if (p.type === 'mist') { c.fillStyle = `rgba(255,255,255,${a * .3})`; c.beginPath(); c.arc(p.x, p.y, p.size, 0, Math.PI * 2); c.fill(); continue; }
    if (p.type === 'smoke') { c.fillStyle = rgba(p.c, a * .45); c.beginPath(); c.arc(p.x, p.y, p.size, 0, Math.PI * 2); c.fill(); }
    else if (p.type === 'fire') {
      const g = c.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.size);
      g.addColorStop(0, `rgba(255,240,170,${a})`); g.addColorStop(.5, `rgba(255,130,30,${a * .8})`); g.addColorStop(1, 'rgba(200,40,10,0)');
      c.fillStyle = g; c.beginPath(); c.arc(p.x, p.y, p.size, 0, Math.PI * 2); c.fill();
    }
    else if (p.type === 'flash') { c.fillStyle = `rgba(255,240,180,${a})`; c.beginPath(); c.arc(p.x, p.y, p.size, 0, Math.PI * 2); c.fill(); }
    else if (p.type === 'foam') { c.fillStyle = `rgba(255,255,255,${a * .5})`; c.fillRect(p.x, p.y, p.size * 3, Math.max(1, p.size * .6)); }
    else if (p.type === 'splash' || p.type === 'spark') { c.fillStyle = p.type === 'spark' ? rgba(p.c, a) : `rgba(255,255,255,${a})`; c.beginPath(); c.arc(p.x, p.y, p.size * (p.type === 'spark' ? a : 1), 0, Math.PI * 2); c.fill(); }
    else if (p.type === 'note') { c.fillStyle = rgba(p.c, a); c.font = `${p.size}px Georgia`; c.textAlign = 'center'; c.fillText(p.g, p.x + Math.sin(p.life * 6) * 6, p.y); }
  }
}
