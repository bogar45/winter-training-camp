'use strict';
/* The Army of Two: scene drawing: palettes, sky, sea, fog, glows, particles, the 2D light. Owner: W2 (land, light and
   sky). palette(), Art.light, Art.tone, Art.ftAt, Art.shadowXform, Art.contactShadow, drawParticles() and the particle types are contracts (aot/contracts.md B.3, B.6). */
// Per-step visual-only state (flags, gulls, wakes...). Called from update() every step, in every mode.
function sceneUpdate(dt) {}
const CLOUDS = Array.from({length: 9}, (_, i) => ({x: hash(i) * 1500 - 100, y: 40 + hash(i + 9) * 140, s: .6 + hash(i + 3) * .9, v: 4 + hash(i + 5) * 8,
  puffs: Array.from({length: 6}, (_, k) => ({dx: (k - 2.5) * 34 + hash(i * 7 + k) * 20, dy: -hash(i * 3 + k) * 26, r: 30 + hash(i * 5 + k) * 26}))}));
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
const FIREFLIES = Array.from({length: 26}, (_, i) => ({x: hash(i + 1300) * W, y: 470 + hash(i + 1400) * 110, ph: hash(i + 1500) * 6}));
const FOG = Array.from({length: 7}, (_, i) => ({y: HORIZON - 10 + i * 38, v: 6 + hash(i + 1600) * 10, x: hash(i + 1700) * 1400, w: 500 + hash(i + 1800) * 500}));
const CX = W / 2, CY = HW_Y / 2;
const easeIO = k => k < .5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;

function palette() {
  const a = Math.floor(S.mix), b = Math.min(PALETTES.length - 1, a + 1), t = S.mix - a, A1 = PALETTES[a], B1 = PALETTES[b], o = {};
  for (const k in A1) o[k] = typeof A1[k] === 'number' ? lerp(A1[k], B1[k], t) : mix(A1[k], B1[k], t);
  return o;
}
// Art.light(P): the light for the 2D art, the LIGHT states (palettes.js) blended at S.mix with smoothstep, memoized at
// 1/64 of mix (it allocates only when that changes). P is accepted for art-spec compatibility and not read. Fields are
// LIGHT's, plus mix (the quantized mix) and sunLine (art-spec 2.6: the fraction of each object's height still in
// sunlight: 1 until mix 1.3, 0 from mix 1.6). Angles blend linearly.
const LIGHT_NOW = Object.assign({mix: -1, sunLine: 1}, LIGHT[0]);
Art.light = function (P) {
  const q = Math.round(clamp(S.mix, 0, LIGHT.length - 1) * 64) / 64;
  if (q === LIGHT_NOW.mix) return LIGHT_NOW;
  const a = Math.min(LIGHT.length - 2, Math.floor(q)), f0 = q - a, f = f0 * f0 * (3 - 2 * f0), A = LIGHT[a], B = LIGHT[a + 1];
  for (const k in A) LIGHT_NOW[k] = typeof A[k] === 'number' ? lerp(A[k], B[k], f) : mix(A[k], B[k], f);
  LIGHT_NOW.mix = q; LIGHT_NOW.sunLine = 1 - clamp((q - 1.3) / .3, 0, 1);
  return LIGHT_NOW;
};
// Art.tone(name, n): a material colour (TONES) lit for the current state: n is 0..1 (0 in shade, 1 in full key) or a
// facet 'lit' | 'shade' | 'R' | 'F' | 'L' (art-spec 2.4). Stub: the base colour, unlit.
Art.tone = function (name, n) { return TONES[name] || '#ff00ff'; };
// Art.ftAt(y): pixels per foot at ground line y (art-spec 1.1): 2.6 at the point and house, 5.0 from the back dune down.
Art.ftAt = function (y) { return y <= 456 ? 2.6 : y >= 526 ? 5 : 2.6 + (y - 456) / 70 * 2.4; };
// Art.shadowXform(c, y0, h, k): shears c so that a silhouette drawn standing on ground line y0 (height h, world units)
// becomes its cast shadow (art-spec 2.5); k is the ground foreshortening there (.08 at the point, .12 beach, .25 back
// dune, .45 the heroes). Returns false, changing nothing, when the light casts no shadows (dusk, night).
Art.shadowXform = function (c, y0, h, k) {
  const L = Art.light(); if (L.cast < .5 || h <= 0) return false;
  const r = L.castRel * Math.PI / 180, dx = -h * L.castL * Math.sin(r), dy = -h * L.castL * Math.cos(r) * k;
  c.translate(0, y0); c.transform(1, 0, -dx / h, -dy / h, 0, 0); c.translate(0, -y0);
  return true;
};
// Art.contactShadow(c, x, y, w, a): the soft ellipse under feet or a keel at (x, y), w the object's width, a 0..1.
// Stub: a plain ellipse (W2 makes it a cached sprite).
Art.contactShadow = function (c, x, y, w, a = 1) {
  const L = Art.light(); c.fillStyle = rgba(L.shadow, L.shadowA * a);
  c.beginPath(); c.ellipse(x, y, w * .3, w * .075, 0, 0, Math.PI * 2); c.fill();
};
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
}
// Drawn over the sky and sea whichever painter made them (WebGL or 2D): gulls and the far headland.
// 2a (contracts.md B.3, N12): the moon, its halo and its broken path on the sea, drawn in 2D right after the sky and sea
// in both paths (SkySea draws no moon). m = S.moon {x, y, a}: nothing while a is 0. Stub: nothing. W2 implements.
function drawMoon(c, P, t, m = S.moon) {}

function drawSkyExtras(c, P, t) {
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
// The glow of burning vessels (layer 10; B.3): every entry of list with burn > 0, strength min(1, burn). W6 passes its
// own list (the June harbor, band 'harbor'); entries may carry scale (default 1) and lane (the flicker phase).
function drawFireGlow(c, t, list = S.schooners) {
  c.save(); c.globalCompositeOperation = 'lighter';
  for (let i = 0; i < list.length; i++) {
    const s = list[i], k = Math.min(1, s.burn || 0);
    if (!(k > 0)) continue;
    const sc = s.scale || 1, fl = .8 + Math.sin(t * 9 + (s.lane != null ? s.lane : i)) * .12 + Math.sin(t * 23) * .08, r = 170 * k * fl * sc;
    const gy = s.y - 20 * sc, g = c.createRadialGradient(s.x, gy, 0, s.x, gy, r);
    g.addColorStop(0, `rgba(255,140,50,${.35 * k})`); g.addColorStop(1, 'rgba(255,90,20,0)');
    c.fillStyle = g; c.beginPath(); c.arc(s.x, gy, r, 0, Math.PI * 2); c.fill();
    c.save(); c.translate(s.x, s.y - 8 * sc); c.scale(sc, .16 * sc);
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

function drawRings(c) {
  for (const r of S.rings) {
    c.strokeStyle = r.lane === 0 ? `rgba(255,225,140,${r.life * .7})` : r.lane === 1 ? `rgba(255,140,120,${r.life * .7})` : `rgba(255,255,255,${r.life * .6})`;
    c.lineWidth = r.big ? 3.5 : 2;
    c.beginPath(); c.ellipse(r.x, r.y, r.r, r.r * .45, 0, Math.PI * 1.05, Math.PI * 1.95); c.stroke();
  }
}

// Particles (B.3). Layer by type unless p.layer says otherwise: front = spark (screen space, the hit line), mid = note,
// ember, mist, hat, dust; back = the rest. Notes draw p.glyph (the old field name g is still read).
function drawParticles(c, layer) {
  for (const p of S.parts) {
    const a = clamp(p.life / p.max, 0, 1);
    const L = p.layer || (p.type === 'spark' ? 'front' : (p.type === 'note' || p.type === 'ember' || p.type === 'mist' || p.type === 'hat' || p.type === 'dust') ? 'mid' : 'back');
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
    else if (p.type === 'dust') { c.fillStyle = rgba(p.c, a * .5); c.beginPath(); c.arc(p.x, p.y, p.size, 0, Math.PI * 2); c.fill(); }
    else if (p.type === 'foam') { c.fillStyle = `rgba(255,255,255,${a * .5})`; c.fillRect(p.x, p.y, p.size * 3, Math.max(1, p.size * .6)); }
    else if (p.type === 'splash' || p.type === 'spark') { c.fillStyle = p.type === 'spark' ? rgba(p.c, a) : `rgba(255,255,255,${a})`; c.beginPath(); c.arc(p.x, p.y, p.size * (p.type === 'spark' ? a : 1), 0, Math.PI * 2); c.fill(); }
    else if (p.type === 'note') { c.fillStyle = rgba(p.c, a); c.font = `${p.size}px Georgia`; c.textAlign = 'center'; c.fillText(p.glyph || p.g, p.x + Math.sin(p.life * 6) * 6, p.y); }
  }
}
