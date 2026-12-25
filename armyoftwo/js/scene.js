'use strict';
/* The Army of Two: scene drawing: the palette and the light, the 2D sky and sea, the moon, birds, fog, fire glow,
   rings and particles. Owner: W2b (sky, sea and light). palette(), Art.light, Art.tone, Art.ftAt, Art.shadowXform,
   Art.contactShadow, drawParticles() and the particle types are contracts (aot/contracts.md B.3, B.6).

   The view looks east, out to sea, and the sun is behind the viewer in every round (art-spec 2.1): no sun disc, no
   sun glow and no glitter path. The 2D sky and sea are the fallback for the WebGL painter (gl-sky-sea.js) and are
   built from the same numbers (skyParams below), so a frame with WebGL off differs only in sky and sea detail:
   - the sky: one 4-pixel-wide strip (the gradient, the Earth's shadow, the Belt of Venus and the horizon haze,
     computed by the same formula as the shader) stretched across the frame; recomputed only when the palette changes
   - the clouds: one cached sprite per cloud and light state (Art.cache.crossfade), storybook cumulus with lit tops,
     cool shaded folds and flat bases, and flat streaks low down; a fixed set per state; they drift right with the
     north wind; high cirrus from golden hour on; stars from mix 2.3, the highest first (N12)
   - the sea: a strip of the mean water colour per row (body colour, fresnel reflection of the sky and its clouds,
     shallows, horizon haze), two live layers of wave strokes and, in zoomed views, fine ripples; the surf, swash
     and wet sand are shared with the WebGL path (Scene2D.surf, drawn by both)
   - the moon rising from the sea near x 680 with its broken path (drawMoon, both paths), birds (none at night),
     sea mist (S.fog) and the fire glow of burning vessels
   Drawing allocates next to nothing per frame in steady state: colour strings come from caches keyed by the palette
   object (palette() is memoized), gradients exist only inside cached sprites, and the fog and fire glow are painted
   at a quarter of the device resolution with pre-made unit gradients (controls-perf R8). */
// Per-step visual-only state. Called from update() every step, in every mode. Everything here is a function of t.
function sceneUpdate(dt) {}

/* Painted-paper texture (render.js draws it; W5 owns the grain pass) */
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
const CX = W / 2, CY = HW_Y / 2;
const easeIO = k => k < .5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;

const Scene2D = (() => {
  const HZ = HORIZON, SEA_Y1 = BEACH + 24, FOC = 760, MIDX = W / 2, TAU = Math.PI * 2, DEG = Math.PI / 180;
  const sst = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const num = (v, d) => typeof v === 'number' && isFinite(v) ? v : d;
  const fr = x => x - Math.floor(x);
  const isHex = s => typeof s === 'string' && s.length === 7 && s.charCodeAt(0) === 35;

  /* ---------------- colours ---------------- */
  const HEX2 = []; for (let i = 0; i < 256; i++) HEX2.push((i < 16 ? '0' : '') + i.toString(16));
  const c8 = v => v <= 0 ? 0 : v >= 255 ? 255 : Math.round(v);
  const hexOf = (r, g, b) => '#' + HEX2[c8(r)] + HEX2[c8(g)] + HEX2[c8(b)];
  function parseHex(s, out, o) {     // '#rrggbb' -> out[o..o+2] (0..255); false if malformed
    if (!isHex(s)) return false;
    let n = 0;
    for (let i = 1; i < 7; i++) { const c = s.charCodeAt(i), v = c >= 48 && c <= 57 ? c - 48 : c >= 97 && c <= 102 ? c - 87 : c >= 65 && c <= 70 ? c - 55 : -1; if (v < 0) return false; n = n * 16 + v; }
    out[o] = n >> 16 & 255; out[o + 1] = n >> 8 & 255; out[o + 2] = n & 255; return true;
  }
  const RGB = new Map();                // colour string -> Float64Array(3), 0..255; cleared when it grows large
  const GREY = new Float64Array([128, 128, 128]);
  function rgb(s) {
    let o = RGB.get(s); if (o) return o;
    o = new Float64Array(3); if (!parseHex(s, o, 0)) return GREY;
    if (RGB.size > 3000) RGB.clear();
    RGB.set(s, o); return o;
  }
  function mixHex(a, b, t) {
    if (!(t > 0) || a === b) return a; if (t >= 1) return b;
    const A = rgb(a), B = rgb(b); return hexOf(A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t);
  }
  // working colours: Float64Array(3), 0..1 sRGB (the shaders mix in this space too)
  const col3 = () => new Float64Array(3);
  const set3 = (o, s) => { const c = rgb(s); o[0] = c[0] / 255; o[1] = c[1] / 255; o[2] = c[2] / 255; return o; };
  const mix3 = (o, a, b, k) => { o[0] = a[0] + (b[0] - a[0]) * k; o[1] = a[1] + (b[1] - a[1]) * k; o[2] = a[2] + (b[2] - a[2]) * k; return o; };
  const LIN = new Float64Array(256);
  for (let i = 0; i < 256; i++) { const c = i / 255; LIN[i] = c <= .04045 ? c / 12.92 : Math.pow((c + .055) / 1.055, 2.4); }
  const toS = v => 255 * (v <= 0 ? 0 : v >= 1 ? 1 : v <= .0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - .055);

  /* ---------------- palette() ---------------- */
  let palQ = NaN, palNow = null;
  function blendPalette(q) {
    const a = Math.floor(q), b = Math.min(PALETTES.length - 1, a + 1), t = q - a, A = PALETTES[a], B = PALETTES[b], o = {};
    for (const k in A) {
      const x = A[k], y = B[k];
      o[k] = typeof x === 'number' ? (typeof y === 'number' ? x + (y - x) * t : x) : isHex(x) && isHex(y) ? mixHex(x, y, t) : x;
    }
    return o;
  }
  function palette() {
    const q = Math.round(clamp(num(S.mix, 0), 0, PALETTES.length - 1) * 64) / 64;
    if (q !== palQ || !palNow) { palQ = q; palNow = blendPalette(q); }
    return palNow;
  }
  const mixQ = () => Math.round(clamp(num(S.mix, 0), 0, PALETTES.length - 1) * 64) / 64;

  /* ---------------- Art.light ---------------- */
  // The LIGHT states blended with smoothstep at 1/64 of mix; one shared object, rebuilt only when that changes.
  const LN = Object.assign({mix: -1, sunLine: 1, castA: LIGHT[0].shadowA}, LIGHT[0]);
  let LA = 0, LB = 0, LF = 0;           // the two light states and the smoothstep fraction behind LN
  function light() {
    const q = Math.round(clamp(num(S.mix, 0), 0, LIGHT.length - 1) * 64) / 64;
    if (q === LN.mix) return LN;
    const a = Math.min(LIGHT.length - 2, Math.floor(q)), f0 = q - a, f = f0 * f0 * (3 - 2 * f0), A = LIGHT[a], B = LIGHT[a + 1];
    for (const k in A) { const x = A[k], y = B[k]; LN[k] = typeof x === 'number' ? x + (y - x) * f : mixHex(x, y, f); }
    LN.mix = q; LN.sunLine = 1 - clamp((q - 1.3) / .3, 0, 1);
    LN.stars = sst(2.3, 3, q);                                  // art-spec 2.6: the first stars from mix 2.3
    LN.castA = LN.shadowA * clamp(LN.cast, 0, 1) * LN.sunLine;  // cast shadows fade with the sunset line
    LA = f >= 1 ? a + 1 : a; LB = Math.min(LIGHT.length - 1, a + 1); LF = f >= 1 ? 0 : f;
    return LN;
  }

  /* ---------------- Art.tone ---------------- */
  // out(n) = E * base (x) (norm(fill) * shadeK * (1 - n) + norm(key) * n), in linear light (art-spec 2.4); norm divides
  // a colour by its largest channel. Cached per material, n step (1/32) and facet, as the four states' colours; the
  // live colour is their crossfade at Art.light()'s blend, rebuilt only when the light changes.
  const FACETS = {R: [.78, .82, .45, .10], F: [.63, .93, .60, .10], L: [.11, .49, .35, .10], roof: [.85, .90, .55, .10]};
  const FIDX = {lit: 32, shade: 0, R: 33, F: 34, L: 35, roof: 36};
  const FNAME = ['R', 'F', 'L', 'roof'];
  const LSTATE = LIGHT.map(L => {
    const key = new Float64Array(3), fill = new Float64Array(3), k = rgb(L.key), f = rgb(L.fill);
    for (let i = 0; i < 3; i++) { key[i] = LIN[k[i]]; fill[i] = LIN[f[i]]; }
    const km = Math.max(key[0], key[1], key[2]) || 1, fm = Math.max(fill[0], fill[1], fill[2]) || 1;
    for (let i = 0; i < 3; i++) { key[i] /= km; fill[i] /= fm; }
    return {key, fill, E: L.E, shadeK: L.shadeK};
  });
  const TONE = new Map();
  function toneOf(name, n) {
    let T = TONE.get(name);
    if (!T) {
      const h = typeof name === 'string' ? (TONES[name] || (isHex(name) ? name : null)) : null, lin = h ? new Float64Array(3) : null;
      if (lin) { const c = rgb(h); for (let i = 0; i < 3; i++) lin[i] = LIN[c[i]]; }
      T = {lin, slots: []}; if (TONE.size < 2000) TONE.set(name, T);
    }
    if (!T.lin) return '#ff00ff';
    let i = 32;
    if (typeof n === 'number') i = n >= 1 ? 32 : n > 0 ? Math.round(n * 32) : 0;
    else if (n !== undefined) { const j = FIDX[n]; i = j === undefined ? 32 : j; }
    let e = T.slots[i];
    if (!e) {
      e = T.slots[i] = {q: -1, hex: '', s: new Float64Array(12)};
      for (let s = 0; s < 4; s++) {
        const L = LSTATE[Math.min(s, LSTATE.length - 1)], nn = i <= 32 ? i / 32 : FACETS[FNAME[i - 33]][s];
        for (let ch = 0; ch < 3; ch++) e.s[s * 3 + ch] = toS(L.E * T.lin[ch] * (L.fill[ch] * L.shadeK * (1 - nn) + L.key[ch] * nn));
      }
    }
    const Lt = light();
    if (e.q !== Lt.mix) { const a = LA * 3, b = LB * 3, f = LF, s = e.s; e.q = Lt.mix; e.hex = hexOf(s[a] + (s[b] - s[a]) * f, s[a + 1] + (s[b + 1] - s[a + 1]) * f, s[a + 2] + (s[b + 2] - s[a + 2]) * f); }
    return e.hex;
  }

  /* ---------------- shadows ---------------- */
  const CSH = [];                       // contact-shadow sprites, one per light state (64 x 16, soft)
  function cshadowSprite(s) {
    let cv = CSH[s]; if (cv) return cv;
    cv = CSH[s] = document.createElement('canvas'); cv.width = 64; cv.height = 16;
    const g = cv.getContext('2d'), gr = g.createRadialGradient(32, 8, 0, 32, 8, 32), col = LIGHT[s].shadow;
    gr.addColorStop(0, rgba(col, 1)); gr.addColorStop(.45, rgba(col, .92)); gr.addColorStop(.77, rgba(col, .45)); gr.addColorStop(1, rgba(col, 0));
    g.setTransform(1, 0, 0, .25, 0, 6); g.fillStyle = gr; g.fillRect(0, -24, 64, 64);
    return cv;
  }
  function contactShadow(c, x, y, w, a = 1) {
    const L = light(), al = L.shadowA * a;
    if (!(al > 0) || !(w > 0)) return;
    const ga = c.globalAlpha, hw = w * .39, hh = w * .0975;   // the sprite is 1.3 x the 0.6w x 0.15w ellipse
    c.globalAlpha = ga * al * (LF > 0 ? 1 - LF : 1);
    c.drawImage(cshadowSprite(LA), x - hw, y - hh, hw * 2, hh * 2);
    if (LF > 0 && LB !== LA) { c.globalAlpha = ga * al * LF; c.drawImage(cshadowSprite(LB), x - hw, y - hh, hw * 2, hh * 2); }
    c.globalAlpha = ga;
  }

  /* ---------------- the sky's light, shared with the WebGL painter ---------------- */
  // Everything both painters derive from a palette: where the sun is, the twilight bands, the haze, clouds, stars.
  function starAmount() { const s = S.stars; return typeof s === 'number' && isFinite(s) ? clamp(s, 0, 1) : light().stars; }
  function skyParams(P, o) {
    const dusk = clamp(num(P.dusk, 0), 0, 1);
    const sunAz = num(P.sunAz, 140 + 45 * Math.sqrt(dusk));
    const sunEl = num(P.sunEl, dusk <= .45 ? 35 - 29 * dusk / .45 : 6 - 9 * (dusk - .45) / .55);
    const deep = 1 - sst(-4, -9.5, sunEl);          // past civil twilight the bands merge into the night sky
    o.dusk = dusk; o.sunAz = sunAz; o.sunEl = sunEl; o.night = clamp(num(P.night, num(S.mix, 0) - 2), 0, 1);
    o.shadow = sst(1.5, -2.5, sunEl) * deep;        // the Earth's shadow, once the sun is down
    o.belt = .92 * sst(7, -1.5, sunEl) * deep;      // the Belt of Venus above it
    o.hs = Math.tan((Math.max(0, -sunEl) * 1.15 + .9) * DEG) * FOC / HZ;   // the shadow's top edge (sky height units)
    o.anti = (sunAz - 180) * DEG;                   // the anti-solar azimuth, relative to the view
    o.hazeK = .5 + .2 * (1 - dusk);
    o.midH = clamp(num(P.skyMidH, .32), .1, .9);    // the height where skyMid is reached
    o.cover = clamp(num(P.cover, .36 + .1 * dusk), 0, 1);
    o.wind = clamp(num(P.wind, .55 - .2 * dusk), 0, 1);
    o.cirrus = clamp(num(P.cirrus, .25 + .45 * dusk), 0, 1);
    o.stars = starAmount();
    return o;
  }
  // The sky colour at height h (0 horizon, 1 the top of the frame) and azimuth az (radians, 0 ahead); the shader's
  // skyGradient (gl-sky-sea.js) is the same formula.
  const SC = {top: col3(), mid: col3(), low: col3(), haze: col3(), belt: col3(), shad: col3(), cl: col3(), cb: col3(), cs: col3(),
    far: col3(), near: col3(), shallow: col3(), seaHaze: col3(), t0: col3(), t1: col3(), t2: col3()};
  function skyAt(o, h, az, out) {
    const m = o.midH;
    mix3(out, SC.low, SC.mid, sst(-.04, m + .14, h)); mix3(out, out, SC.top, sst(m - .04, 1.06, h));
    const wedge = .62 + .38 * Math.cos(az - o.anti), hs = o.hs * (.82 + .18 * wedge);
    mix3(out, out, SC.belt, o.belt * wedge * sst(hs - .02, hs + .2, h) * (1 - sst(hs + .3, hs + .56, h)));
    mix3(out, out, SC.shad, o.shadow * (1 - sst(hs - .035, hs + .03, h)));
    return mix3(out, out, SC.haze, o.hazeK * Math.exp(-h * 11));
  }
  const AZS = [-6, -4, -2, 0, 2, 4, 6].map(i => Math.atan(i * 106.7 / FOC));   // azimuths across the frame
  function skyMean(o, h, out) {                      // averaged across the frame
    out[0] = out[1] = out[2] = 0; const t = SC.t2;
    for (let i = 0; i < AZS.length; i++) { skyAt(o, h, AZS[i], t); out[0] += t[0]; out[1] += t[1]; out[2] += t[2]; }
    out[0] /= AZS.length; out[1] /= AZS.length; out[2] /= AZS.length; return out;
  }
  // The mean colour of a sea row: body colour, the fresnel reflection of the (blurred, cloudy) sky, the shallows tint
  // and the horizon haze, as the sea shader averages out (calibrated against it: TILT, BLUR).
  const TILT = .045, BLUR = 38;
  function seaRow(o, y, out) {
    const d = Math.max(y - HZ, .3), dl = d / FOC, k = clamp((y - HZ) / (BEACH - HZ), 0, 1);
    const hp = d + 2 * TILT * FOC * (1 - .35 * k);   // the sky height (px) the mean wave face reflects
    const r = SC.t0; r[0] = r[1] = r[2] = 0; let ws = 0;
    for (let i = -3; i <= 3; i++) {
      const h = Math.max(0, (hp + i * BLUR * .5) / HZ), wt = Math.exp(-i * i / 4.5), s = skyMean(o, h, SC.t1);
      mix3(s, s, SC.cl, o.cover * sst(0, .18, h) * .9 * (h > 1.6 ? 0 : 1));
      r[0] += s[0] * wt; r[1] += s[1] * wt; r[2] += s[2] * wt; ws += wt;
    }
    r[0] /= ws; r[1] /= ws; r[2] /= ws;
    const cosT = (dl + TILT) / Math.sqrt((1 + dl * dl) * (1 + TILT * TILT)), fres = .02 + .98 * Math.pow(1 - cosT, 5);
    mix3(out, SC.far, SC.near, k);
    mix3(out, out, r, clamp(fres * .85, 0, 1));
    mix3(out, out, SC.shallow, .45 * sst(BEACH - 50, BEACH + 6, y));
    return mix3(out, out, SC.seaHaze, .3 * Math.exp(-d * .2));
  }
  const SKYL = {}, WHITE3 = new Float64Array([1, 1, .98]), SEAGREEN3 = new Float64Array([.42, .69, .62]);
  function loadColours(P, o) {
    set3(SC.top, isHex(P.glSkyTop) ? P.glSkyTop : P.skyTop); set3(SC.mid, isHex(P.glSkyMid) ? P.glSkyMid : P.skyMid);
    set3(SC.low, isHex(P.glSkyLow) ? P.glSkyLow : P.skyLow);
    set3(SC.belt, isHex(P.belt) ? P.belt : '#dfa4ad'); set3(SC.shad, isHex(P.shadowBand) ? P.shadowBand : '#66709a');
    if (isHex(P.haze)) set3(SC.haze, P.haze); else { mix3(SC.haze, SC.shad, WHITE3, .22); mix3(SC.haze, SC.low, SC.haze, .9 * o.shadow); }
    set3(SC.far, P.seaFar); set3(SC.near, P.seaNear);
    set3(SC.cl, P.cloud); set3(SC.cs, P.cloudShade); set3(SC.cb, isHex(P.cloudBase) ? P.cloudBase : P.cloudShade);
    mix3(SC.cl, SC.cs, SC.cl, .78);                 // the mean cloud: mostly lit faces
    if (isHex(P.shallow)) set3(SC.shallow, P.shallow); else mix3(SC.shallow, SC.near, SEAGREEN3, .5 * (1 - .55 * o.dusk));
    mix3(SC.seaHaze, SC.haze, SC.far, .5);
  }

  /* ---------------- the sky and sea strip (2D) ---------------- */
  const NS = 128, NE = 256, STRIP_H = NS + NE + 4;
  const strip = {cv: null, g: null, img: null, P: null};
  function stripFor(P) {
    if (strip.P === P && strip.cv) return strip.cv;
    if (!strip.cv) { strip.cv = document.createElement('canvas'); strip.cv.width = 4; strip.cv.height = STRIP_H; strip.g = strip.cv.getContext('2d'); strip.img = strip.g.createImageData(4, STRIP_H); }
    strip.P = P;
    const o = skyParams(P, SKYL), d = strip.img.data, c = SC.t0, out = col3();
    loadColours(P, o);
    const put = (row, v) => { for (let x = 0; x < 4; x++) { const i = (row * 4 + x) * 4; d[i] = c8(v[0] * 255); d[i + 1] = c8(v[1] * 255); d[i + 2] = c8(v[2] * 255); d[i + 3] = 255; } };
    for (let i = 0; i < NS; i++) { const y = i * HZ / (NS - 1); skyMean(o, (HZ - y) / HZ, out); put(i + 1, out); if (i === 0) put(0, out); if (i === NS - 1) put(NS + 1, out); }
    for (let j = 0; j < NE; j++) { const y = HZ + j * (SEA_Y1 - HZ) / (NE - 1); seaRow(o, y, out); put(NS + 3 + j, out); if (j === 0) put(NS + 2, out); if (j === NE - 1) put(NS + 3 + NE, out); }
    strip.g.putImageData(strip.img, 0, 0);
    return strip.cv;
  }

  /* ---------------- per-palette colour strings ---------------- */
  const PC = {P: null, waveLight: '', waveDark: '', fog: '', moonPath: ''};
  function colours(P) {
    if (PC.P === P) return PC;
    PC.P = P;
    PC.waveLight = mixHex(isHex(P.horizon) ? P.horizon : P.skyLow, '#ffffff', .25 * (1 - num(P.night, 0)));
    PC.waveDark = mixHex(P.seaNear, isHex(P.glSkyTop) ? P.glSkyTop : P.skyTop, .35);
    PC.fog = mixHex(isHex(P.horizon) ? P.horizon : P.skyLow, '#ffffff', .3 * (1 - num(P.dusk, 0)));
    return PC;
  }

  /* ---------------- clouds (2D) ---------------- */
  // Fair-weather cumulus in three depth bands (smaller and flatter toward the horizon) and a few flat streaks low
  // down. Each light state shows a fixed set: the first round(cover * 26) cumulus in the join order (R1 8, R2 9,
  // R3 10, night 6) and ST_N streaks, so a still frame never holds a half-faded cloud; between states the clouds that
  // join or leave fade with the mix. World units; they drift right with the wind (art-spec 1.6).
  const CPAD = 240, CSPAN = W + 2 * CPAD;
  const CL_N = PALETTES.map(p => Math.round(num(p.cover, .3) * 26)), ST_N = [2, 3, 5, 3];
  function mkCloud(k, type, yb, w, h, f, r, u) {
    const cd = {type, x0: u * CSPAN - CPAD, yb, w, h, f, v: (1.5 + 1.4 * f) * (.85 + .3 * r()), seed: 1 + Math.floor(r() * 1e6), ord: 0,
      name: 'cloud2d:' + k, shape: null, draw: null, built: [false, false, false, false], vis: 0, x: 0};
    cd.draw = (g, cw, ch, st) => { cd.built[st] = true; paintCloud(g, cd, st, cw); };
    return cd;
  }
  const CLOUDS = (() => {
    const r = Art.rng(9147), out = [];
    const bands = [{n: 5, y0: 64, y1: 104}, {n: 6, y0: 118, y1: 166}, {n: 6, y0: 180, y1: 222}];
    let k = 0;
    for (let bi = 0; bi < bands.length; bi++) {
      const b = bands[bi];
      for (let i = 0; i < b.n; i++, k++) {
        const yb = b.y0 + (b.y1 - b.y0) * r(), f = (HZ - yb) / HZ;
        const w = (80 + 230 * f) * (.75 + .5 * r()), h = Math.min(yb * .78, w * (.2 + .2 * f) * (.85 + .3 * r()));
        out.push(mkCloud(k, 0, yb, w, h, f, r, (i + .15 + .7 * r()) / b.n));
      }
    }
    // the order in which the cumulus join as the cover rises: interleaved across the bands
    const order = [0, 6, 12, 2, 8, 14, 4, 10, 16, 1, 7, 13, 3, 9, 15, 5, 11];
    for (let i = 0; i < order.length; i++) out[order[i]].ord = i;
    // flat streaks just above the horizon
    for (let i = 0; i < 5; i++, k++) {
      const yb = 192 + 40 * r(), f = (HZ - yb) / HZ;
      const cd = mkCloud(k, 1, yb, 120 + 170 * r(), 8 + 6 * r(), f, r, (i + .2 + .6 * r()) / 5); cd.ord = i; out.push(cd);
    }
    return out;
  })();
  function cloudVis(cd, q) {
    const a = Math.floor(q), b = Math.min(3, a + 1), N = cd.type ? ST_N : CL_N, va = cd.ord < N[a] ? 1 : 0, vb = cd.ord < N[b] ? 1 : 0;
    return va + (vb - va) * (q - a);
  }
  // The shape: lobes (x, y, r) above a flat base at y 0, in a space whose y is squashed by ar when drawn (streaks).
  function cloudShape(cd) {
    if (cd.shape) return cd.shape;
    const r = Art.rng(cd.seed), w = cd.w, st = cd.type === 1, ar = st ? .24 : 1, H = cd.h / ar, pf = [];
    let nk = 0;   // the knobs come last in pf
    if (st) {
      // a streak: two or three long low runs with gaps
      const runs = 2 + Math.floor(r() * 2);
      let x = -w / 2;
      for (let k = 0; k < runs; k++) {
        const len = (w / runs) * (.7 + .4 * r()), rr = H * (.3 + .12 * r()), n = Math.max(2, Math.round(len / (rr * 1.1)));
        for (let i = 0; i < n; i++) { const u = (i + .5) / n, d = Math.sin(u * Math.PI); pf.push(Math.min(w / 2 - rr, x + rr + (len - 2 * rr) * u), -rr * .5 - d * H * .2 * r(), rr * (.4 + .6 * d)); }
        x += len + w * .04 * r();
      }
    } else {
      // the flat base: a row of low lobes whose bottoms the base line cuts off
      const rb = H * .24, nb = Math.max(1, Math.round((w - 2 * rb) / (rb * 1.2)));
      for (let i = 0; i <= nb; i++) pf.push(-w / 2 + rb + (w - 2 * rb) * i / nb + (r() - .5) * rb * .4, -rb * (.5 + .25 * r()), rb * (.8 + .35 * r()));
      // the domes, biggest toward a crown off the middle
      const crown = (r() - .5) * .6, n = 3 + Math.round(w / 42);
      for (let i = 0; i < n; i++) {
        const t = -1 + 2 * (i + .5) / n + (r() - .5) * .3, d = Math.max(0, 1 - Math.abs(t - crown) / (1.15 + Math.abs(crown)));
        const rad = H * (.15 + .27 * Math.pow(d, .8)) * (.75 + .5 * r());
        pf.push(clamp(t * w / 2, -w / 2 + rad, w / 2 - rad), -rad * .4 - Math.pow(d, .9) * H * (.32 + .14 * r()), rad);
      }
      // knobs on the highest domes: the cauliflower top
      const m = 1 + Math.floor(r() * 3), nd = pf.length; nk = m;
      for (let j = 0; j < m; j++) {
        let bi = 0, by = 1e9;
        for (let i = (nb + 1) * 3; i < nd; i += 3) { const top = pf[i + 1] - pf[i + 2] + r() * H * .3; if (top < by) { by = top; bi = i; } }
        const R = pf[bi + 2], a = -Math.PI / 2 + (r() - .5) * 2.4, kr = R * (.4 + .2 * r());
        pf.push(pf[bi] + Math.cos(a) * (R - kr * .5), pf[bi + 1] + Math.sin(a) * (R - kr * .5), kr);
      }
    }
    let x0 = 1e9, y0 = 1e9, x1 = -1e9;
    for (let i = 0; i < pf.length; i += 3) { x0 = Math.min(x0, pf[i] - pf[i + 2]); x1 = Math.max(x1, pf[i] + pf[i + 2]); y0 = Math.min(y0, pf[i + 1] - pf[i + 2]); }
    // painting order: the knobs (set back on the crown) first, then the low lobes, so each higher lobe's lit edge
    // overlaps the shaded rim of the one below
    const nl = pf.length / 3, idx = [];
    for (let i = nl - nk; i < nl; i++) idx.push(i);
    const rest = []; for (let i = 0; i < nl - nk; i++) rest.push(i);
    rest.sort((a, b) => pf[b * 3 + 1] - pf[a * 3 + 1]);
    for (const i of rest) idx.push(i);
    const out = []; for (const i of idx) out.push(pf[i * 3], pf[i * 3 + 1], pf[i * 3 + 2]);
    cd.shape = {pf: out, ar, H, x0: x0 - 2, y0: y0 - 2, x1: x1 + 2, y1: 1.2 / ar};
    return cd.shape;
  }
  const CL_LX = [.34, .14, .05, -.06], CL_LY = [-.55, -.32, -.12, -.2];   // where the light falls on the clouds
  function paintCloud(g, cd, st, cw) {
    const sh = cloudShape(cd), Pk = PALETTES[st], s = cw / (sh.x1 - sh.x0), pf = sh.pf, ar = sh.ar, H = sh.H;
    let lit = Pk.cloud, base = isHex(Pk.cloudBase) ? Pk.cloudBase : Pk.cloudShade, shade = Pk.cloudShade;
    if (st === 2) {   // dusk: the Earth's shadow takes the low clouds first (art-spec 2.3)
      const es = sst(166, 204, cd.yb);
      if (es > 0) { lit = mixHex(lit, '#6a6e8c', es); base = mixHex(base, '#59607e', es); shade = mixHex(shade, '#4c5270', es); }
    }
    const ll = Math.hypot(CL_LX[st], CL_LY[st]) || 1, lx = CL_LX[st] / ll, ly = CL_LY[st] / ll;
    const rc = mixHex(lit, shade, .55), clear = rgba(rc, 0), rimBig = rgba(rc, .5), rimSmall = rgba(rc, .22);
    g.setTransform(s, 0, 0, s * ar, -sh.x0 * s, -sh.y0 * s * ar);
    g.save(); g.beginPath(); g.rect(sh.x0, sh.y0, sh.x1 - sh.x0, -sh.y0); g.clip();
    // each lobe: lit, with a soft shaded rim on the side away from the light; a higher lobe's crisp lit edge then
    // reads against the rim of the lobe below (the folds)
    for (let i = 0; i < pf.length; i += 3) {
      const x = pf[i], y = pf[i + 1], R = pf[i + 2], gx = x + lx * R * .35, gy = y + ly * R * .35;
      g.beginPath(); g.arc(x, y, R, 0, TAU);
      g.fillStyle = lit; g.fill();
      const gr = g.createRadialGradient(gx, gy, R * .2, gx, gy, R * 1.36);
      gr.addColorStop(0, clear); gr.addColorStop(.5, clear); gr.addColorStop(1, R > H * .2 ? rimBig : rimSmall);
      g.fillStyle = gr; g.fill();
    }
    g.globalCompositeOperation = 'source-atop';
    // the lower part cools into the flat base
    const bh = H * .6, bg = g.createLinearGradient(0, -bh, 0, 0);
    bg.addColorStop(0, rgba(base, 0)); bg.addColorStop(.45, rgba(base, .5)); bg.addColorStop(.78, rgba(mixHex(base, shade, .25), .95)); bg.addColorStop(1, mixHex(base, shade, .6));
    g.fillStyle = bg; g.fillRect(sh.x0, -bh, sh.x1 - sh.x0, bh);
    g.restore();
  }
  const COPT = {soft: true, res: 1};
  // Two sprite resolutions: the play view, and zoomed views (cutscenes), at most 3 device px per world unit.
  function cloudRes() { const z = S.cam && S.cam.z > 0 ? S.cam.z : 1; return Math.min(3, deviceScale() * (z >= 1.6 ? 2 : 1)); }
  // The sprites a frame needs are built at once when they are missing (the first frame in a new light state, single
  // frames in tests): Art.cache.prewarm forces them; otherwise the cache builds one per frame and hands back the
  // newest canvas of the name, which may be another light state. A new resolution drops the family, so the next
  // frame builds every visible sprite at the new size instead of showing a stale state.
  function ensureStates(list, q, res, prefix) {
    if (list.res !== res) {
      const had = list.res; list.res = res;
      if (had) { Art.cache.invalidate(prefix); for (let i = 0; i < list.length; i++) list[i].built.fill(false); return; }
    }
    const a = Math.floor(q), b = Math.min(LIGHT.length - 1, a + 1), f = q - a;
    let ma = false, mb = false;
    for (let i = 0; i < list.length; i++) { const e = list[i]; if (!e.vis) continue; if (!e.built[a]) ma = true; if (f > 0 && b !== a && !e.built[b]) mb = true; }
    if (ma) Art.cache.prewarm(a, 60);
    if (mb) Art.cache.prewarm(b, 60);
  }
  function drawClouds(c, P, t, o, tm) {
    const q = mixQ(), ga = c.globalAlpha;
    COPT.res = cloudRes();
    for (let i = 0; i < CLOUDS.length; i++) {
      const cd = CLOUDS[i]; cd.vis = 0;
      const al = cloudVis(cd, q);           // opaque when shown: no star may shine through a cumulus
      if (al <= .01) continue;
      const sh = cloudShape(cd), x = fr((cd.x0 + CPAD + tm * cd.v) / CSPAN) * CSPAN - CPAD, bx = x + sh.x0;
      if (bx > W + 4 || bx + sh.x1 - sh.x0 < -4) continue;
      cd.vis = al; cd.x = bx;
    }
    ensureStates(CLOUDS, q, COPT.res, 'cloud2d:');
    for (let i = CLOUDS.length - 1; i >= 0; i--) {          // far (low) first, near (high) last
      const cd = CLOUDS[i]; if (!cd.vis) continue;
      const sh = cd.shape; c.globalAlpha = ga * cd.vis * (cd.type ? .8 : 1);
      Art.cache.crossfade(c, cd.name, q, cd.x, cd.yb + sh.y0 * sh.ar, sh.x1 - sh.x0, (sh.y1 - sh.y0) * sh.ar, cd.draw, COPT);
    }
    c.globalAlpha = ga;
  }
  // High cirrus: a few long streaks, gilded at golden hour and rosy at dusk (palette cirrus 0 in the afternoon).
  const CIRRUS = (() => {
    const r = Art.rng(4321), out = [];
    for (let i = 0; i < 3; i++) {
      const cr = {x0: i * 560 + r() * 240 - 200, y: 30 + r() * 60, w: 300 + r() * 160, h: 26 + r() * 14, v: 1.1 + r() * .5, seed: 50 + i, name: 'cirrus2d:' + i, draw: null, built: [false, false, false, false], vis: 0, x: 0};
      cr.draw = (g, w, h, st) => { cr.built[st] = true; paintCirrus(g, cr, st, w); };
      out.push(cr);
    }
    return out;
  })();
  function paintCirrus(g, cr, st, cw) {
    const s = cw / cr.w, r = Art.rng(cr.seed), Pk = PALETTES[st];
    const col = st === 2 ? mixHex(Pk.cloud, Pk.belt, .35) : st === 3 ? mixHex(Pk.cloud, '#5a6080', .5) : mixHex(Pk.cloud, '#ffffff', .4);
    g.setTransform(s, 0, 0, s, 0, 0); g.lineCap = 'round'; g.strokeStyle = col;
    for (let i = 0; i < 16; i++) {
      const x = r() * cr.w * .7, y = cr.h * (.2 + .6 * r()), len = cr.w * (.18 + .3 * r()), lw = .7 + 2.2 * r() * r();
      g.globalAlpha = .12 + .3 * r(); g.lineWidth = lw; g.beginPath(); g.moveTo(x, y + 3);
      g.quadraticCurveTo(x + len * .5, y - 3 - r() * 5, x + len, y - 6 - r() * 4); g.stroke();
    }
  }
  function drawCirrus(c, o, tm) {
    if (o.cirrus <= .02) return;
    const q = mixQ(), ga = c.globalAlpha; COPT.res = Math.min(2, cloudRes());
    for (const cr of CIRRUS) {
      const span = W + cr.w + 200, x = fr((cr.x0 + cr.w + 100 + tm * cr.v) / span) * span - cr.w - 100;
      cr.vis = x > W || x + cr.w < 0 ? 0 : 1; cr.x = x;
    }
    ensureStates(CIRRUS, q, COPT.res, 'cirrus2d:');
    c.globalAlpha = ga * clamp(o.cirrus * 1.4, 0, 1);
    for (const cr of CIRRUS) if (cr.vis) Art.cache.crossfade(c, cr.name, q, cr.x, cr.y, cr.w, cr.h, cr.draw, COPT);
    c.globalAlpha = ga;
  }
  // Stars (N12): 70 seeded points above y 200, fewer toward the horizon; the highest come out first (from mix 2.3).
  const STARS = (() => {
    const r = Art.rng(1822), a = new Float32Array(70 * 4);
    for (let i = 0; i < 70; i++) { a[i * 4] = r() * W; a[i * 4 + 1] = 3 + 197 * Math.pow(r(), 1.35); a[i * 4 + 2] = .6 + .8 * r() * r(); a[i * 4 + 3] = r() < .5 ? 0 : 1; }
    return a;
  })();
  function drawStars(c, amount, t) {
    if (amount <= .005) return;
    const z = S.cam && S.cam.z > 0 ? S.cam.z : 1, zs = 1 / Math.pow(z, .7), ga = c.globalAlpha;
    c.fillStyle = '#fff6e2';
    for (let g = 0; g < 6; g++) {
      const band = g >> 1, tw = g & 1, vis = clamp((amount - band * .27) / .3, 0, 1);
      if (vis <= 0) continue;
      c.globalAlpha = ga * vis * (band === 2 ? .62 : band === 1 ? .8 : .9) * (1 + .15 * Math.sin(TAU * (tw ? .71 : .37) * t + g * 1.7));
      c.beginPath();
      for (let i = 0; i < 70; i++) {
        const y = STARS[i * 4 + 1], b = y < 70 ? 0 : y < 140 ? 1 : 2;
        if (b !== band || STARS[i * 4 + 3] !== tw) continue;
        const x = STARS[i * 4], rr = STARS[i * 4 + 2] * zs;
        c.moveTo(x + rr, y); c.arc(x, y, rr, 0, TAU);
      }
      c.fill();
    }
    c.globalAlpha = ga;
  }
  const motion = () => (Settings.get('reducedMotion') ? .35 : 1);
  function sky2D(c, P, t) {
    const cv = stripFor(P), o = SKYL, sm = c.imageSmoothingEnabled, tm = t * motion();
    c.imageSmoothingEnabled = true;
    c.drawImage(cv, 1.5, 1.5, 1, (NS - 1) * (HZ + 1) / HZ, 0, 0, W, HZ + 1);
    c.imageSmoothingEnabled = sm;
    o.stars = starAmount();
    drawStars(c, o.stars, t);
    drawCirrus(c, o, tm);
    drawClouds(c, P, t, o, tm);
  }

  /* ---------------- the sea (2D) ---------------- */
  // Wave strokes: light ones (faces tilted away, mirroring the bright low sky) and dark ones (faces toward us,
  // mirroring the deeper sky), smaller and denser toward the horizon, drifting right; three shimmer groups each.
  const WAVES = (() => {
    const r = Art.rng(777), n = 120, a = new Float32Array(n * 2 * 5);
    for (let i = 0; i < n * 2; i++) { a[i * 5] = Math.pow((i % n + r()) / n, 1.55); a[i * 5 + 1] = r() * (W + 120); a[i * 5 + 2] = .6 + .8 * r(); a[i * 5 + 3] = r() * TAU; a[i * 5 + 4] = Math.floor(r() * 3); }
    return a;
  })();
  function drawWaves(c, P, t) {
    const pc = colours(P), ga = c.globalAlpha, wind = clamp(num(P.wind, .5), 0, 1), n = WAVES.length / 10;
    for (let layer = 0; layer < 2; layer++) {
      c.fillStyle = layer ? pc.waveDark : pc.waveLight;
      for (let g = 0; g < 3; g++) {
        c.globalAlpha = ga * (layer ? .3 : .34) * (.6 + .4 * Math.sin(t * .8 + g * 2.1 + layer));
        c.beginPath();
        for (let i = layer * n; i < (layer + 1) * n; i++) {
          if (WAVES[i * 5 + 4] !== g) continue;
          const u = WAVES[i * 5], y0 = HZ + 1.5 + u * (BEACH - 18 - HZ), d = y0 - HZ;
          const x = fr((WAVES[i * 5 + 1] + t * (1.2 + d * .045) * (.5 + wind)) / (W + 120)) * (W + 120) - 60;
          const ph = WAVES[i * 5 + 3], y = y0 + Math.sin(t * (.7 + u * .6) + ph) * (.15 + d * .008);
          const l = (1.6 + d * .17) * WAVES[i * 5 + 2] * (.75 + .25 * Math.sin(t * .5 + ph * 2)), th = .22 + d * .0105;
          c.moveTo(x - l, y); c.quadraticCurveTo(x, y - th * 2, x + l, y); c.quadraticCurveTo(x, y + th * .6, x - l, y);
        }
        c.fill();
      }
    }
    c.globalAlpha = ga;
  }
  // Zoomed views (cutscenes, z > 1.3): fine ripples on a hashed grid over the visible sea, so close-ups keep a
  // wave texture (art-spec Q3). Rows get taller and cells wider toward the viewer; the grid drifts right.
  function ih(x, y) { let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; }
  function drawRipples(c, P, t) {
    const z = S.cam && S.cam.z > 0 ? S.cam.z : 1, k = sst(1.3, 2.2, z);
    if (k <= .01) return;
    const m = c.getTransform(), a = m.a, d = m.d;
    if (!(a > 0 && d > 0)) return;
    const vx0 = Math.max(0, -m.e / a), vx1 = Math.min(W, (c.canvas.width - m.e) / a), vy0 = Math.max(HZ + 1, -m.f / d), vy1 = Math.min(BEACH - 10, (c.canvas.height - m.f) / d);
    if (vx1 <= vx0 || vy1 <= vy0) return;
    const pc = colours(P), ga = c.globalAlpha, wind = clamp(num(P.wind, .5), 0, 1);
    for (let layer = 0; layer < 2; layer++) {
      c.fillStyle = layer ? pc.waveDark : pc.waveLight;
      c.globalAlpha = ga * k * (layer ? .24 : .25) * (.7 + .3 * Math.sin(t * .9 + layer * 2.3));
      c.beginPath();
      let y = HZ + 2, row = 0;
      while (y < vy1) {
        const dd = y - HZ, step = .8 + dd * .028;
        if (y > vy0 - 3) {
          const cw = 5 + dd * .15, sh = t * (1.2 + dd * .045) * (.5 + wind), c0 = Math.floor((vx0 - sh) / cw) - 1, c1 = Math.ceil((vx1 - sh) / cw) + 1;
          for (let ci = c0; ci <= c1; ci++) {
            const h1 = ih(ci, row); if ((h1 < .5 ? 0 : 1) !== layer) continue;
            const h2 = ih(ci + 7919, row); if (h2 > .8) continue;
            const x = ci * cw + sh + ((h1 * 2) % 1) * cw * .7, yy = y + (h2 - .5) * step * .5 + Math.sin(t * 1.1 + h2 * 9) * (.1 + dd * .005);
            const l = (1 + dd * .075) * (.6 + .9 * h2), th = .14 + dd * .006;
            c.moveTo(x - l, yy); c.quadraticCurveTo(x, yy - th * 2, x + l, yy); c.quadraticCurveTo(x, yy + th * .6, x - l, yy);
          }
        }
        y += step; row++;
      }
      c.fill();
    }
    c.globalAlpha = ga;
  }
  function sea2D(c, P, t) {
    const cv = stripFor(P), sm = c.imageSmoothingEnabled;
    c.imageSmoothingEnabled = true;
    c.drawImage(cv, 1.5, NS + 3.5, 1, NE - 1, 0, HZ, W, SEA_Y1 - HZ);
    c.imageSmoothingEnabled = sm;
    drawWaves(c, P, t * motion());
    drawRipples(c, P, t * motion());
    surf(c, P, t);
  }

  /* ---------------- surf, swash and wet sand (both paths) ---------------- */
  // art-spec 1.5 and 3.8: 2-3 surf lines at y 472-486 arriving in sets (10.5 s), the swash running up to y 490 and
  // back with wet glossy sand behind it, the bar's broken surf (x 1195-1280, y 438-452) and the point's waterline.
  const SETP = 10.5;
  const swashY = (x, ph) => 485 + 4.6 * Math.sin(ph - x * .0042) + .8 * Math.sin(x * .021 + 1.3) + .45 * Math.sin(x * .057 + ph * .3);
  const SURF = {q: -1, foam: '', bar: '', face: '', faceBar: '', wet: ''};
  function surfColours(L) {
    if (SURF.q === L.mix) return SURF;
    SURF.q = L.mix; SURF.foam = L.whitecap; SURF.bar = mixHex(L.whitecap, '#f4f2ea', .5);
    SURF.face = toneOf('#6fa3a0', .7); SURF.faceBar = toneOf('#6fa3a0', .8); SURF.wet = toneOf('wetSand', .85);
    return SURF;
  }
  function surf(c, P, t) {
    const L = light(), sc = surfColours(L), tm = t * motion(), ph = TAU * tm / SETP, ga = c.globalAlpha, foam = sc.foam;
    const lw = c.lineWidth, cap = c.lineCap, join = c.lineJoin;
    c.lineCap = 'round'; c.lineJoin = 'round';
    // surf lines, advancing toward the beach; broken where the set is weak
    for (let i = 0; i < 3; i++) {
      const u = fr(tm / SETP + i / 3), a = Math.pow(Math.sin(Math.PI * u), .8), yb = 471 + u * 13;
      if (a < .04) continue;
      for (let pass = 0; pass < 2; pass++) {
        c.strokeStyle = pass ? foam : sc.face;
        c.globalAlpha = ga * a * (pass ? .82 : .4); c.lineWidth = pass ? 1.1 + u * 1.2 : 2.6;
        c.beginPath(); let on = false;
        for (let x = -16; x <= W + 16; x += 16) {
          const e = .5 + .5 * Math.sin(TAU * (tm / SETP + x * .002 + i * .29)), y = yb + .9 * Math.sin(x * .013 + i * 2.1) + (pass ? 0 : 1.6);
          if (e > .3 && !(x > 1010 && yb < 476)) { on ? c.lineTo(x, y) : c.moveTo(x, y); on = true; } else on = false;
        }
        c.stroke();
      }
    }
    // foam left behind the breakers, drifting in
    c.globalAlpha = ga * .22; c.strokeStyle = foam; c.lineWidth = 3.2; c.beginPath();
    for (let x = -16; x <= W + 16; x += 16) { const y = 479 + 1.2 * Math.sin(x * .017 + ph * .5) + 1.5 * Math.sin(ph + x * .003); x < 0 ? c.moveTo(x, y) : c.lineTo(x, y); }
    c.stroke();
    // wet sand behind the retreating swash, with a sky sheen on its upper edge
    c.globalAlpha = ga; c.fillStyle = sc.wet; c.beginPath(); c.moveTo(-16, 497);
    for (let x = -16; x <= W + 16; x += 16) c.lineTo(x, swashY(x, ph) + 1);
    c.lineTo(W + 16, 497); c.closePath(); c.fill();
    c.globalAlpha = ga * .38; c.strokeStyle = isHex(P.horizon) ? P.horizon : P.skyLow; c.lineWidth = 1.6; c.beginPath();
    for (let x = -16; x <= W + 16; x += 16) { const y = swashY(x, ph) + 2.2; x < 0 ? c.moveTo(x, y) : c.lineTo(x, y); }
    c.stroke();
    // the thin sheet of the swash and its lace of foam on the leading edge (brightest as it runs up)
    const run = Math.cos(ph);
    c.globalAlpha = ga * .3; c.strokeStyle = foam; c.lineWidth = 3; c.beginPath();
    for (let x = -16; x <= W + 16; x += 16) { const y = swashY(x, ph) - 1.4; x < 0 ? c.moveTo(x, y) : c.lineTo(x, y); }
    c.stroke();
    c.globalAlpha = ga * (.5 + .35 * Math.max(0, run)); c.lineWidth = 1.1; c.beginPath();
    for (let x = -16; x <= W + 16; x += 12) { const y = swashY(x, ph) + .2 * Math.sin(x * .31); x < 0 ? c.moveTo(x, y) : c.lineTo(x, y); }
    c.stroke();
    // the bar at the harbor mouth: broken crests over blue-green faces
    for (let pass = 0; pass < 2; pass++) {
      c.strokeStyle = pass ? sc.bar : sc.faceBar; c.lineWidth = pass ? .9 : 1.8;
      c.globalAlpha = ga * (pass ? .85 : .45); c.beginPath();
      for (let i = 0; i < 3; i++) {
        const u = fr(tm / SETP + .45 + i / 3), y = 440 + u * 10 + (pass ? 0 : 1.1);
        let on = false;
        for (let x = 1195; x <= 1284; x += 6) {
          const e = Math.sin(x * .19 + i * 1.7 + u * 4) + Math.sin(Math.PI * u) - .25;
          if (e > 0) { on ? c.lineTo(x, y + .5 * Math.sin(x * .3)) : c.moveTo(x, y); on = true; } else on = false;
        }
      }
      c.stroke();
    }
    // the point's waterline
    c.globalAlpha = ga * .45; c.strokeStyle = foam; c.lineWidth = .9; c.beginPath();
    let on = false;
    for (let x = 1020; x <= 1284; x += 6) {
      const y = 458.6 + .55 * Math.sin(x * .05 + ph * .8);
      if (Math.sin(x * .11) + Math.sin(x * .037 + 1) > -.6) { on ? c.lineTo(x, y) : c.moveTo(x, y); on = true; } else on = false;
    }
    c.stroke();
    c.globalAlpha = ga; c.lineWidth = lw; c.lineCap = cap; c.lineJoin = join;
  }

  /* ---------------- the moon (N12) ---------------- */
  const MOON = {halo: null, glow: null, column: null, disc: [], cols: []};
  function moonSprites() {
    if (MOON.halo) return;
    const mk = (n, stops) => { const cv = document.createElement('canvas'); cv.width = cv.height = n; const g = cv.getContext('2d'), gr = g.createRadialGradient(n / 2, n / 2, 0, n / 2, n / 2, n / 2); for (const s of stops) gr.addColorStop(s[0], s[1]); g.fillStyle = gr; g.fillRect(0, 0, n, n); return cv; };
    MOON.halo = mk(160, [[0, 'rgba(247,217,160,.18)'], [.32, 'rgba(247,217,160,.12)'], [.65, 'rgba(247,217,160,.04)'], [1, 'rgba(247,217,160,0)']]);
    MOON.glow = mk(160, [[0, 'rgba(242,166,90,.18)'], [.4, 'rgba(242,166,90,.1)'], [.75, 'rgba(242,166,90,.03)'], [1, 'rgba(242,166,90,0)']]);
    for (let i = 0; i <= 32; i++) MOON.cols.push(mixHex('#f2a65a', '#f7d9a0', i / 32));
    // the soft column of light under the broken path: brightest across its middle, fading at the sides and far end
    const cv = document.createElement('canvas'); cv.width = 64; cv.height = 128;
    const g = cv.getContext('2d'), gx = g.createLinearGradient(0, 0, 64, 0);
    gx.addColorStop(0, 'rgba(247,217,160,0)'); gx.addColorStop(.5, 'rgba(247,217,160,1)'); gx.addColorStop(1, 'rgba(247,217,160,0)');
    g.fillStyle = gx; g.fillRect(0, 0, 64, 128);
    const gy = g.createLinearGradient(0, 0, 0, 128); gy.addColorStop(0, 'rgba(0,0,0,.35)'); gy.addColorStop(.3, 'rgba(0,0,0,1)'); gy.addColorStop(1, 'rgba(0,0,0,.15)');
    g.globalCompositeOperation = 'destination-in'; g.fillStyle = gy; g.fillRect(0, 0, 64, 128);
    MOON.column = cv;
  }
  const MPN = 14, MPATH = (() => {   // the broken path: 14 strokes from the horizon toward the beach (art-spec 3.8)
    const r = Art.rng(1814 + 94), a = new Float32Array(MPN * 4);
    for (let i = 0; i < MPN; i++) { a[i * 4] = (i + .3 + .4 * r()) / MPN; a[i * 4 + 1] = r() * 2 - 1; a[i * 4 + 2] = .7 + .6 * r(); a[i * 4 + 3] = r() * TAU; }
    return a;
  })();
  function moon(c, P, t, m) {
    if (!m || !(m.a > 0)) return;
    moonSprites();
    const a = clamp(m.a, 0, 1), x = num(m.x, 680), y = num(m.y, 262), R = 26, ga = c.globalAlpha;
    const k = clamp((262 - y) / 38, 0, 1), col = MOON.cols[Math.round(k * 32)], up = clamp((HZ + R - y) / (2 * R), 0, 1);
    // the glow low in the east (art-spec 2.3) and the halo
    c.globalAlpha = ga * a * (.4 + .6 * up); c.drawImage(MOON.glow, x - 120, 240 - 120, 240, 240);
    c.save(); c.beginPath(); c.rect(x - 90, y - 90, 180, HZ - (y - 90)); c.clip();
    c.globalAlpha = ga * a * up; c.drawImage(MOON.halo, x - 70, y - 70, 140, 140);
    // the disc, clipped at the horizon: amber when it rises, pale gold by y 224; the 5% dark limb upper left
    c.globalAlpha = ga * a; c.fillStyle = col; c.beginPath(); c.arc(x, y, R, 0, TAU); c.fill(); c.clip();
    c.globalAlpha = ga * a * .26; c.fillStyle = '#9a7464'; c.beginPath(); c.arc(x, y, R + 1, 0, TAU); c.arc(x + 1.5, y + 1.5, R + .4, 0, TAU); c.fill('evenodd');
    c.globalAlpha = ga * a * .13; c.fillStyle = '#7a5a48'; c.beginPath();
    c.moveTo(x + 4 + 7, y - 6); c.ellipse(x + 4, y - 6, 7, 5, .5, 0, TAU); c.moveTo(x - 5 + 6, y + 6); c.ellipse(x - 5, y + 6, 6, 4.5, -.3, 0, TAU);
    c.moveTo(x + 8 + 4, y + 8); c.ellipse(x + 8, y + 8, 4, 3.4, 0, 0, TAU); c.moveTo(x - 9 + 3.5, y - 4); c.ellipse(x - 9, y - 4, 3.5, 3, .2, 0, TAU);
    c.fill();
    c.restore();
    // the broken path on the sea: a soft column, then glints widening toward the beach and shimmering
    const mo = motion(), tt = t * mo, y1 = BEACH - 40;
    c.globalAlpha = ga * a * up * .2; c.drawImage(MOON.column, x - 20, HZ + 1, 40, y1 - HZ);
    c.fillStyle = MOON.cols[Math.round((.5 + .5 * k) * 32)];
    for (let g = 0; g < 2; g++) {
      c.globalAlpha = ga * a * up * (.5 + .2 * Math.sin(tt * 1.3 + g * Math.PI));
      c.beginPath();
      for (let i = g; i < MPN; i += 2) {
        const u = MPATH[i * 4], py = HZ + 2.5 + Math.pow(u, 1.5) * (y1 - 6 - HZ), d = py - HZ;
        const px = x + MPATH[i * 4 + 1] * (1.5 + d * .06) + Math.sin(tt * .9 + MPATH[i * 4 + 3]) * (.6 + d * .012);
        const l = (3.5 + d * .17) * MPATH[i * 4 + 2], th = .55 + d * .011;
        c.moveTo(px - l, py); c.quadraticCurveTo(px, py - th * 2, px + l, py); c.quadraticCurveTo(px, py + th, px - l, py);
      }
      c.fill();
    }
    c.globalAlpha = ga;
  }

  /* ---------------- birds (art-spec 1.6) ---------------- */
  // Terns (R1-R2), laughing gulls, one or two herring gulls, a line of cormorants low over the water every 50 s and
  // sanderlings at the swash; none at night. At most 12 on screen. Paths, one fill per colour.
  const BIRDS = (() => {
    const r = Art.rng(3301), out = [];
    const add = (sp, n, y0, y1, s0, s1, v0, v1) => { for (let i = 0; i < n; i++) out.push({sp, x0: r() * (W + 240), y: y0 + (y1 - y0) * r(), s: s0 + (s1 - s0) * r(), v: (v0 + (v1 - v0) * r()) * (r() < .7 ? 1 : -1), ph: r() * TAU, f: 2.6 + r() * .8}); };
    add(0, 4, 150, 236, 6, 9, 24, 40);      // common terns
    add(1, 4, 90, 210, 8, 12, 20, 32);      // laughing gulls
    add(2, 2, 60, 150, 12, 16, 22, 30);     // herring gulls
    return out;
  })();
  function wing(c, x, y, s, flap, dir) {        // a bird seen side-on at a distance: two crescent wings and a body
    const tip = -flap * .3 * s, wr = s * .5;
    c.moveTo(x - wr, y + tip); c.quadraticCurveTo(x - wr * .45, y - s * .12 + tip * .4, x, y);
    c.quadraticCurveTo(x - wr * .4, y + s * .05 + tip * .2, x - wr, y + tip);
    c.moveTo(x + wr, y + tip); c.quadraticCurveTo(x + wr * .45, y - s * .12 + tip * .4, x, y);
    c.quadraticCurveTo(x + wr * .4, y + s * .05 + tip * .2, x + wr, y + tip);
    c.moveTo(x + dir * s * .16, y + s * .02); c.ellipse(x, y + s * .02, s * .16, s * .05, 0, 0, TAU);
  }
  function tips(c, x, y, s, flap) { const tip = -flap * .3 * s, wr = s * .5; c.moveTo(x - wr, y + tip); c.lineTo(x - wr * .78, y + tip * .8 - s * .05); c.lineTo(x - wr * .8, y + tip * .85 + s * .03); c.moveTo(x + wr, y + tip); c.lineTo(x + wr * .78, y + tip * .8 - s * .05); c.lineTo(x + wr * .8, y + tip * .85 + s * .03); }
  function birdPos(b, tm) { return fr((b.x0 + tm * b.v) / (W + 240)) * (W + 240) - 120; }
  function extras(c, P, t) {
    const q = mixQ(), tm = t * motion();
    const day = 1 - sst(2.1, 2.5, q);              // none at night
    if (day <= 0) return;
    const ga = c.globalAlpha, zs = 1;
    for (let sp = 0; sp < 3; sp++) {           // terns, laughing gulls, herring gulls; lit by the key light
      const on = sp === 0 ? 1 - sst(1.5, 2, q) : 1;
      if (on <= 0) continue;
      c.globalAlpha = ga * day * on;
      c.fillStyle = sp === 0 ? toneOf('#f2f1ec', .8) : sp === 1 ? toneOf('#6e7178', .75) : toneOf('#a9aeb4', .8);
      c.beginPath();
      for (const b of BIRDS) if (b.sp === sp) { const x = birdPos(b, tm), y = b.y + Math.sin(tm * .5 + b.ph) * 5; wing(c, x, y, b.s * zs, Math.sin(tm * b.f * TAU * (sp ? .55 : 1) + b.ph), b.v > 0 ? 1 : -1); }
      c.fill();
      c.fillStyle = '#1b1b1d'; c.beginPath();
      for (const b of BIRDS) if (b.sp === sp) {
        const x = birdPos(b, tm), y = b.y + Math.sin(tm * .5 + b.ph) * 5, fl = Math.sin(tm * b.f * TAU * (sp ? .55 : 1) + b.ph);
        if (sp === 0) { const d = b.v > 0 ? 1 : -1; c.moveTo(x + d * b.s * .2, y - b.s * .01); c.arc(x + d * b.s * .14, y - b.s * .01, b.s * .06, 0, TAU); }
        else tips(c, x, y, b.s, fl);
      }
      c.fill();
    }
    // cormorants: a dark line low over the water, every 50 s
    const cyc = fr(tm / 50), cx0 = -140 + cyc * 50 * 50;
    if (cx0 < W + 140) {
      c.globalAlpha = ga * day; c.fillStyle = toneOf('#22262a', .5); c.beginPath();
      for (let i = 0; i < 6; i++) {
        const x = cx0 - i * 17 - (i & 1) * 4, y = 276 + i * 1.6 + Math.sin(tm * .7 + i) * 1.2, fl = Math.sin(tm * 5.2 * TAU / 2 + i * 1.3), s = 7.5;
        wing(c, x, y, s, fl * .7, 1); c.moveTo(x + s * .45, y - .2); c.ellipse(x + s * .3, y - .2, s * .2, s * .045, -.08, 0, TAU);
      }
      c.fill();
    }
    // sanderlings running with the swash
    const ph = TAU * tm / SETP, sx = 300 + 140 * Math.sin(tm * .011);
    c.globalAlpha = ga * day * .95; c.fillStyle = toneOf('#e9e6dc', .8); c.beginPath();
    for (let i = 0; i < 6; i++) { const x = sx + i * 7.5 + (i * 37 % 5), y = swashY(x, ph) + 2.6 + (i & 1) * .8; c.moveTo(x + 1.1, y); c.ellipse(x, y, 1.1, .75, 0, 0, TAU); }
    c.fill();
    c.globalAlpha = ga;
  }

  /* ---------------- quarter-resolution atmosphere: fog and fire glow (R8) ---------------- */
  const ATM = {cv: null, g: null, cw: 0, ch: 0, white: null, fire: null, x0: 0, y0: 0, qw: 0, qh: 0, kx: 1, ky: 1};
  function atmBegin(c, bx0, by0, bx1, by1) {
    const m = c.getTransform(), a = m.a, d = m.d;
    if (!(a > 0 && d > 0)) return false;
    const x0 = Math.max(bx0, -m.e / a, 0), x1 = Math.min(bx1, (c.canvas.width - m.e) / a, W), y0 = Math.max(by0, -m.f / d), y1 = Math.min(by1, (c.canvas.height - m.f) / d, HW_Y);
    if (x1 - x0 < 1 || y1 - y0 < 1) return false;
    const kx = a / 4, ky = d / 4, qw = Math.ceil((x1 - x0) * kx) + 2, qh = Math.ceil((y1 - y0) * ky) + 2;
    if (!ATM.cv || qw > ATM.cw || qh > ATM.ch) {
      if (!ATM.cv) { ATM.cv = document.createElement('canvas'); }
      ATM.cw = Math.max(ATM.cw, qw + 31 & ~31); ATM.ch = Math.max(ATM.ch, qh + 31 & ~31); ATM.cv.width = ATM.cw; ATM.cv.height = ATM.ch;
      ATM.g = ATM.cv.getContext('2d');
      ATM.white = ATM.g.createRadialGradient(0, 0, 0, 0, 0, 1);
      ATM.white.addColorStop(0, 'rgba(255,255,255,1)'); ATM.white.addColorStop(.45, 'rgba(255,255,255,.62)'); ATM.white.addColorStop(.75, 'rgba(255,255,255,.22)'); ATM.white.addColorStop(1, 'rgba(255,255,255,0)');
      ATM.fire = ATM.g.createRadialGradient(0, 0, 0, 0, 0, 1);
      ATM.fire.addColorStop(0, 'rgba(255,170,80,1)'); ATM.fire.addColorStop(.35, 'rgba(255,140,50,.6)'); ATM.fire.addColorStop(.7, 'rgba(240,96,44,.2)'); ATM.fire.addColorStop(1, 'rgba(240,90,30,0)');
    }
    const g = ATM.g;
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1; g.clearRect(0, 0, qw, qh);
    ATM.x0 = x0; ATM.y0 = y0; ATM.qw = qw; ATM.qh = qh; ATM.kx = kx; ATM.ky = ky;
    return true;
  }
  function atmBlob(fill, x, y, rx, ry, a) {      // a soft ellipse through the pre-made unit gradient
    const g = ATM.g; g.globalAlpha = a; g.fillStyle = fill;
    g.setTransform(ATM.kx * rx, 0, 0, ATM.ky * ry, (x - ATM.x0) * ATM.kx, (y - ATM.y0) * ATM.ky); g.fillRect(-1, -1, 2, 2);
  }
  function atmEnd(c, op, a) {
    const sm = c.imageSmoothingEnabled, gco = c.globalCompositeOperation, ga = c.globalAlpha;
    c.imageSmoothingEnabled = true; c.globalCompositeOperation = op; c.globalAlpha = ga * a;
    c.drawImage(ATM.cv, 0, 0, ATM.qw, ATM.qh, ATM.x0, ATM.y0, ATM.qw / ATM.kx, ATM.qh / ATM.ky);
    c.imageSmoothingEnabled = sm; c.globalCompositeOperation = gco; c.globalAlpha = ga;
  }
  // Sea mist (S.fog): banks drifting right with the wind over a thin veil, thicker toward the shore
  const FOGB = (() => { const r = Art.rng(1606), o = []; for (let i = 0; i < 12; i++) o.push({y: HZ - 2 + i * 20 + r() * 10, rx: 260 + r() * 280, ry: 14 + i * 3.5 + r() * 10, x0: r() * 2000, v: 5 + r() * 9, a: .45 + r() * .3}); return o; })();
  function fog(c, P, t) {
    const k = clamp(num(S.fog, 0), 0, 1);
    if (k < .01 || !atmBegin(c, -40, HZ - 40, W + 40, BEACH + 20)) return;
    const tm = t * motion();
    atmBlob(ATM.white, W / 2, 400, 1000, 150, .26);
    for (const f of FOGB) {
      const span = W + 2 * f.rx, x = fr((f.x0 + tm * f.v) / span) * span - f.rx;
      atmBlob(ATM.white, x, f.y, f.rx, f.ry, f.a);
    }
    const g = ATM.g; g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-in';
    g.fillStyle = colours(P).fog; g.fillRect(0, 0, ATM.qw, ATM.qh); g.globalCompositeOperation = 'source-over';
    atmEnd(c, 'source-over', .85 * k);
  }
  function fireGlow(c, t, list) {
    if (!list || !list.length) return;
    let bx0 = 1e9, by0 = 1e9, bx1 = -1e9, by1 = -1e9, any = false;
    for (let i = 0; i < list.length; i++) {
      const s = list[i], k = Math.min(1, s && s.burn || 0);
      if (!(k > 0) || !isFinite(s.x) || !isFinite(s.y)) continue;
      const sc = s.scale > 0 ? s.scale : 1, R = 170 * k * sc * 1.05, E = 220 * k * sc;
      bx0 = Math.min(bx0, s.x - Math.max(R, E)); bx1 = Math.max(bx1, s.x + Math.max(R, E)); by0 = Math.min(by0, s.y - 20 * sc - R); by1 = Math.max(by1, s.y - 20 * sc + R, s.y - 8 * sc + E * .17); any = true;
    }
    if (!any || !atmBegin(c, bx0, by0, bx1, by1)) return;
    for (let i = 0; i < list.length; i++) {
      const s = list[i], k = Math.min(1, s && s.burn || 0);
      if (!(k > 0) || !isFinite(s.x) || !isFinite(s.y)) continue;
      const sc = s.scale > 0 ? s.scale : 1, fl = .8 + Math.sin(t * 9 + (s.lane != null ? s.lane : i)) * .12 + Math.sin(t * 23 + i) * .08, r = 170 * k * fl * sc;
      atmBlob(ATM.fire, s.x, s.y - 20 * sc, r, r, .42 * k);
      atmBlob(ATM.fire, s.x, s.y - 8 * sc, 220 * k * sc, 220 * k * sc * .16, .45 * k * fl);
    }
    atmEnd(c, 'lighter', 1);
  }

  /* ---------------- rings ---------------- */
  const RING_C = ['#ffe18c', '#ff8c78', '#ffffff'];
  function rings(c) {
    const rs = S.rings; if (!rs || !rs.length) return;
    const ga = c.globalAlpha, lw = c.lineWidth;
    for (const r of rs) {
      const ln = r.lane === 0 ? 0 : r.lane === 1 ? 1 : 2;
      c.globalAlpha = ga * clamp(r.life * (ln < 2 ? .7 : .6), 0, 1); c.strokeStyle = RING_C[ln]; c.lineWidth = r.big ? 3.5 : 2;
      c.beginPath(); c.ellipse(r.x, r.y, Math.max(0, r.r), Math.max(0, r.r * .45), 0, Math.PI * 1.05, Math.PI * 1.95); c.stroke();
    }
    c.globalAlpha = ga; c.lineWidth = lw;
  }

  /* ---------------- particles (B.3) ---------------- */
  // Batched: every particle of a layer gets a key (type, colour, age, alpha step); one sort, then one path and one
  // fill per key (smoke two: a soft fringe, then the body). Smoke puffs are lumpy, lighten with age and take the
  // light; flames are tongues; fire, embers and the gun flash add light.
  const PT = {smoke: 1, fire: 2, ember: 3, mist: 4, hat: 5, dust: 6, foam: 7, splash: 8, spark: 9, flash: 10, note: 11};
  const PL = ['', 'back', 'back', 'mid', 'mid', 'mid', 'mid', 'back', 'back', 'front', 'back', 'mid'];
  const NA = 8, FIRE_IN = 12;
  const PCOL = new Map(), PCL = ['#ffffff'];
  function pci(s) {
    if (!isHex(s)) return 0;
    let i = PCOL.get(s); if (i !== undefined) return i;
    if (PCL.length >= 63) return 0;
    i = PCL.length; PCL.push(s); PCOL.set(s, i); return i;
  }
  const SMOKE_AGE = [];                 // per colour index: 4 colours from fresh to dispersed
  function smokeCol(ci, ab) {
    let a = SMOKE_AGE[ci]; if (!a) { a = SMOKE_AGE[ci] = []; const base = PCL[ci], far = mixHex(base, '#8a8278', .55); for (let i = 0; i < 4; i++) a.push(mixHex(base, far, i / 3)); }
    return toneOf(a[ab], .85);
  }
  const KEYS = new Float64Array(8192);
  let flashSprite = null;
  function flashGlow() {
    if (flashSprite) return flashSprite;
    const cv = document.createElement('canvas'); cv.width = cv.height = 64;
    const g = cv.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, 'rgba(255,246,200,1)'); gr.addColorStop(.25, 'rgba(255,226,150,.7)'); gr.addColorStop(.6, 'rgba(255,190,110,.18)'); gr.addColorStop(1, 'rgba(255,170,90,0)');
    g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    return (flashSprite = cv);
  }
  const FONTS = [];
  const fontFor = s => { const i = clamp(Math.round(s), 4, 96); return FONTS[i] || (FONTS[i] = i + 'px Georgia'); };
  // A smoke puff: a main lobe and two smaller ones, their places fixed per particle by its lifetime (max)
  function puff(c, p, k) {
    const r = p.size * k; if (!(r > 0)) return;
    const x = p.x, y = p.y, h = ((p.max * 13.37 + (p.ph || 0)) % 1 + 1) % 1;
    c.moveTo(x + r, y); c.arc(x, y, r, 0, TAU);
    const r2 = r * (.55 + .2 * h), a2 = -2.2 + h * 1.4;
    c.moveTo(x + Math.cos(a2) * r * .7 + r2, y + Math.sin(a2) * r * .7); c.arc(x + Math.cos(a2) * r * .7, y + Math.sin(a2) * r * .7, r2, 0, TAU);
    const r3 = r * (.45 + .15 * (1 - h)), a3 = -.6 - h;
    c.moveTo(x + Math.cos(a3) * r * .75 + r3, y + Math.sin(a3) * r * .75); c.arc(x + Math.cos(a3) * r * .75, y + Math.sin(a3) * r * .75, r3, 0, TAU);
  }
  function particles(c, layer) {
    const ps = S.parts; if (!ps || !ps.length) return;
    const ga = c.globalAlpha, gco = c.globalCompositeOperation;
    let n = 0;
    for (let i = 0; i < ps.length && n < KEYS.length - 2; i++) {
      const p = ps[i], ty = PT[p.type] || 0;
      if (!ty || (p.layer || PL[ty]) !== layer) continue;
      const a = clamp(p.life / p.max, 0, 1);
      if (!(a > 0) || !isFinite(p.x) || !isFinite(p.y)) continue;
      if (ty === 5) {               // a hat: a few per game, drawn one by one
        c.save(); c.translate(p.x, p.y); c.rotate(p.rot || 0); c.globalAlpha = ga * a; c.fillStyle = '#111111'; c.beginPath(); c.ellipse(0, 0, p.size, p.size * .45, 0, Math.PI, Math.PI * 2); c.fill(); c.fillStyle = '#d9ad4a'; c.fillRect(-1, -p.size * .38, 2, 2); c.restore();
        continue;
      }
      if (ty === 10) {              // the gun flash: a glow and a hot core, one or two at a time
        const r = Math.max(2, p.size || 6);
        c.globalCompositeOperation = 'lighter'; c.globalAlpha = ga * a; c.drawImage(flashGlow(), p.x - r * 1.6, p.y - r * 1.6, r * 3.2, r * 3.2);
        c.globalCompositeOperation = gco; c.fillStyle = isHex(p.c) ? p.c : '#fff2b0'; c.beginPath(); c.arc(p.x, p.y, r * .3, 0, TAU); c.fill();
        continue;
      }
      if (ty === 11) {              // a note: its glyph
        const gl = p.glyph || (typeof p.g === 'string' ? p.g : ''); if (!gl) continue;
        c.globalAlpha = ga * a; c.fillStyle = isHex(p.c) ? p.c : '#ffffff'; c.font = fontFor(p.size || 20); c.textAlign = 'center';
        c.fillText(gl, p.x + Math.sin(p.life * 6) * 6, p.y);
        continue;
      }
      const ci = ty === 4 || ty === 7 ? 0 : ty === 8 ? pci('#f7f5ec') : pci(p.c), ab = Math.min(NA - 1, Math.floor(a * NA));
      const age = ty === 1 ? Math.min(3, Math.floor((1 - a) * 4)) : 0;
      KEYS[n++] = (((ty * 64 + ci) * 4 + age) * NA + ab) * 8192 + i;
      if (ty === 2) KEYS[n++] = (((FIRE_IN * 64 + ci) * 4) * NA + ab) * 8192 + i;
    }
    c.globalAlpha = ga; c.globalCompositeOperation = gco;
    if (!n) return;
    const ks = KEYS.subarray(0, n); ks.sort();
    let j = 0;
    while (j < n) {
      const key = Math.floor(ks[j] / 8192), ab = key % NA, age = Math.floor(key / NA) % 4, ci = Math.floor(key / (NA * 4)) % 64, ty = Math.floor(key / (NA * 4 * 64));
      const al = (ab + .5) / NA;
      let fill, k = 1, op = 'source-over';
      if (ty === 1) { fill = smokeCol(ci, age); k = .42; }
      else if (ty === 2) { fill = '#f0602c'; k = .55; op = 'lighter'; }
      else if (ty === FIRE_IN) { fill = '#ffe08a'; k = .9; op = 'lighter'; }
      else if (ty === 3) { fill = PCL[ci]; op = 'lighter'; }
      else if (ty === 4) { fill = toneOf('#ffffff', .85); k = .3; }
      else if (ty === 6) { fill = toneOf(PCL[ci], .85); k = .5; }
      else if (ty === 7) { fill = toneOf('#ffffff', .85); k = .5; }
      else if (ty === 8) { fill = toneOf('#f7f5ec', .9); }
      else if (ty === 10) { fill = ci ? PCL[ci] : '#fff2b0'; }
      else fill = PCL[ci];
      c.fillStyle = fill; c.globalCompositeOperation = op;
      const j0 = j;
      if (ty === 1) {                // smoke: the soft fringe first
        c.globalAlpha = ga * al * k * .32; c.beginPath();
        while (j < n && Math.floor(ks[j] / 8192) === key) { const p = ps[ks[j] % 8192]; j++; puff(c, p, 1.3); }
        c.fill(); j = j0;
      }
      c.globalAlpha = ga * al * k; c.beginPath();
      while (j < n && Math.floor(ks[j] / 8192) === key) {
        const p = ps[ks[j] % 8192]; j++;
        if (ty === 7) { c.rect(p.x, p.y, p.size * 3, Math.max(1, p.size * .6)); continue; }
        if (ty === 1) { puff(c, p, .92); continue; }
        let x = p.x, r = p.size;
        if (ty === 2 || ty === FIRE_IN) {   // a flame tongue, licking up and leaning with the wind
          r *= ty === FIRE_IN ? .5 : 1; if (!(r > 0)) continue;
          const y = p.y, lean = r * .35;
          c.moveTo(x + lean, y - r * 1.9); c.quadraticCurveTo(x + r * 1.05, y - r * .2, x, y + r * .9); c.quadraticCurveTo(x - r * 1.05, y - r * .2, x + lean, y - r * 1.9);
          continue;
        }
        if (ty === 3) x += Math.sin(p.life * 5 + (p.ph || 0)) * 4;
        else if (ty === 9) r *= clamp(p.life / p.max, 0, 1);
        if (!(r > 0)) continue;
        c.moveTo(x + r, p.y); c.arc(x, p.y, r, 0, TAU);
      }
      c.fill();
    }
    c.globalAlpha = ga; c.globalCompositeOperation = gco;
  }

  return {palette, light, tone: toneOf, contactShadow, skyParams, skyAt, starAmount, sky: sky2D, sea: sea2D, surf, moon,
    extras, fog, fireGlow, rings, particles, motion, CLOUDS, mixQ};
})();

function palette() { return Scene2D.palette(); }
// Art.light(P): the light for the 2D art, the LIGHT states (palettes.js) blended at S.mix with smoothstep, memoized at
// 1/64 of mix (one shared object; it allocates only when that changes). P is accepted for art-spec compatibility and
// not read. Fields are LIGHT's, plus mix (the quantized mix), sunLine (art-spec 2.6: the fraction of each object's
// height still in sunlight: 1 until mix 1.3, 0 from mix 1.6) and castA (the alpha for cast shadows: shadowA, fading
// out with the sunset line). stars follows art-spec 2.6 (0 until mix 2.3, 1 at night). Angles blend linearly.
Art.light = function (P) { return Scene2D.light(); };
// Art.tone(name, n): a material colour (TONES, or any '#rrggbb' base) lit for the current state (art-spec 2.4): n is
// 0..1 (0 in shade, 1 in full key; default 1) or a facet 'lit' | 'shade' | 'R' | 'F' | 'L' | 'roof'. Cached per
// state and crossfaded; an unknown name is '#ff00ff'.
Art.tone = function (name, n) { return Scene2D.tone(name, n); };
// Art.ftAt(y): pixels per foot at ground line y (art-spec 1.1): 2.6 at the point and house, 5.0 from the back dune down.
Art.ftAt = function (y) { return y <= 456 ? 2.6 : y >= 526 ? 5 : 2.6 + (y - 456) / 70 * 2.4; };
// Art.shadowXform(c, y0, h, k): shears c so that a silhouette drawn standing on ground line y0 (height h, world units)
// becomes its cast shadow (art-spec 2.5); k is the ground foreshortening there (.08 at the point, .12 beach, .25 back
// dune, .45 the heroes). Returns false, changing nothing, when the light casts no shadows (from the sunset line at mix
// 1.6, dusk, night). Fill the sheared silhouette with Art.light().shadow at Art.light().castA (on land only).
Art.shadowXform = function (c, y0, h, k) {
  const L = Scene2D.light(); if (!(L.castA > .004) || !(h > 0)) return false;
  const r = L.castRel * Math.PI / 180, dx = -h * L.castL * Math.sin(r), dy = -h * L.castL * Math.cos(r) * k;
  c.translate(0, y0); c.transform(1, 0, -dx / h, -dy / h, 0, 0); c.translate(0, -y0);
  return true;
};
// Art.contactShadow(c, x, y, w, a): the soft ellipse (0.6w x 0.15w) under feet or a keel at (x, y), w the object's
// width, a 0..1; a cached sprite per light state in the state's shadow colour, at shadowA x a.
Art.contactShadow = function (c, x, y, w, a = 1) { Scene2D.contactShadow(c, x, y, w, a); };

// 1-2: the 2D fallback sky and sea (render.js calls them when SkySea.draw returns false).
function drawSky(c, P, t) { Scene2D.sky(c, P, t); }
function drawSea(c, P, t) { Scene2D.sea(c, P, t); }
// 2a (contracts.md B.3, N12): the moon, its halo and its broken path on the sea, drawn in 2D right after the sky and
// sea in both paths (SkySea draws no moon). m = S.moon {x, y, a}: nothing while a is 0.
function drawMoon(c, P, t, m = S.moon) { Scene2D.moon(c, P, t, m); }
// 2b: birds over the sea and at the swash (art-spec 1.6); no land on the eastern horizon. Hide key 'birds'.
function drawSkyExtras(c, P, t) { Scene2D.extras(c, P, t); }
// Fog by S.fog 0..1: soft banks over the sea, drifting right, painted at quarter resolution (R8).
function drawFog(c, P, t) { Scene2D.fog(c, P, t); }
// The glow of burning vessels (layer 10; B.3): every entry of list with burn > 0, strength min(1, burn), radius
// 170 x burn x scale, at quarter resolution (R8). W6 passes its own list; entries may carry scale (default 1) and lane
// (the flicker phase).
function drawFireGlow(c, t, list = S.schooners) { Scene2D.fireGlow(c, t, list); }
// Fireflies are gone (art-spec 1.13: the lamp halo, lit windows and the first stars replace them); the call and its
// hide key stay valid.
function drawFireflies(c, P, t) {}
function drawRings(c) { Scene2D.rings(c); }
// Particles (B.3). Layer by type unless p.layer says otherwise: front = spark (screen space, the hit line), mid = note,
// ember, mist, hat, dust; back = the rest. Notes draw p.glyph (the old field name g is still read as a glyph).
function drawParticles(c, layer) { Scene2D.particles(c, layer); }
