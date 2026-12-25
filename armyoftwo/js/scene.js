'use strict';
/* The Army of Two: scene drawing: the palette and the light, the 2D sky and sea, the clouds, stars and surf (both
   painters), the moon, birds, fog, fire glow, rings and particles. Owner: W2b (sky, sea and light). palette(),
   Art.light, Art.tone, Art.ftAt, Art.shadowXform, Art.contactShadow, drawParticles() and the particle types are
   contracts (aot/contracts.md B.3, B.6).

   The view looks east, out to sea, and the sun is behind the viewer in every round (art-spec 2.1): no sun disc, no
   sun glow and no glitter path. The 2D sky and sea are the fallback for the WebGL painter (gl-sky-sea.js). Both are
   built from the same numbers (skyParams, seaGrade), and everything with a shape is drawn here for both, so a frame
   with WebGL off differs only in the sky's brushwork and the sea's detail:
   - the sky: one 4-pixel-wide strip (the gradient, the Earth's shadow, the Belt of Venus and the horizon haze,
     computed by the same formula as the shader) stretched across the frame; recomputed only when the palette changes
   - the sky overlay (skyOverlay, both painters): stars from mix 2.3, the highest first (N12); cirrus wisps from
     golden hour on; storybook cumulus (cached sprites, one per cloud and light state) with lit caps, cool folds and
     flat grey-blue bases, and flat streaks low down, all drifting right with the north wind; the 1 px horizon seam
   - the sea: a strip of the mean water colour per row (body colour, fresnel reflection of the sky and its clouds,
     shallows, horizon haze, graded toward art-spec 2.3's rows), two live layers of wave strokes and, in zoomed views,
     fine ripples
   - the surf, swash and wet sand (surf, both painters): broken foam arriving in sets, the swash and its lace
   - the moon rising from the sea near x 680 with its broken path (drawMoon, both paths), birds (none at night),
     sea mist (S.fog) and the fire glow of burning vessels
   Drawing allocates next to nothing per frame in steady state: colour strings come from caches keyed by the palette
   object (palette() is memoized), gradients exist only inside cached sprites, and the fog and fire glow are painted
   at a quarter of the device resolution with pre-made unit gradients (controls-perf R8). Every motion runs on one
   clock (mclock): S.clock, slowed to .35 while Settings reducedMotion is on, with no jump when it is toggled. */
// Per-step visual-only state. Called from update() every step, in every mode. Everything here is a function of t.
function sceneUpdate(dt) {}

const CX = W / 2, CY = HW_Y / 2;
// No reader in the game; kept while the integrator's probe lists it among scene.js's names (w2b-10).
const easeIO = k => k < .5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;

const Scene2D = (() => {
  const HZ = HORIZON, SEA_Y1 = BEACH + 24, FOC = 760, TAU = Math.PI * 2, DEG = Math.PI / 180;
  const sst = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const num = (v, d) => typeof v === 'number' && isFinite(v) ? v : d;
  const fr = x => x - Math.floor(x);
  const isHex = s => typeof s === 'string' && s.length === 7 && s.charCodeAt(0) === 35;
  const hexOr = (s, d) => isHex(s) ? s : d;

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

  /* ---------------- the motion clock ---------------- */
  // Every motion in the sky and sea runs on mclock(t): t itself, or t slowed to .35 while reducedMotion is on (rebased
  // when the setting changes, so nothing jumps). A pure function of t between toggles.
  const MC = {k: -1, t0: 0, m0: 0};
  const motion = () => (Settings.get('reducedMotion') ? .35 : 1);
  function mclock(t) {
    const k = motion();
    if (k !== MC.k) { if (MC.k < 0) { MC.t0 = 0; MC.m0 = 0; } else { MC.m0 += (t - MC.t0) * MC.k; MC.t0 = t; } MC.k = k; }
    return MC.m0 + (t - MC.t0) * k;
  }

  /* ---------------- palette() ---------------- */
  // Every field blends linearly between neighbouring entries, except between golden hour and dusk: there the sky's
  // fields (SKY_KEYS) keep their golden values until mix 1.55 and turn over 1.55-2.0, and sunEl passes +1.5 degrees
  // (where the Earth's shadow and the Belt of Venus begin) at mix 1.6. That is art-spec 2.6 (the sunset line runs
  // 1.3-1.6, the Earth's shadow rises 1.6-2.0) and the bible's blue eastern sky until sunset.
  const SKY_KEYS = new Set(['skyTop', 'skyMid', 'skyLow', 'horizon', 'glSkyTop', 'glSkyMid', 'glSkyLow', 'skyMidH', 'belt',
    'shadowBand', 'haze', 'cloud', 'cloudBase', 'cloudShade', 'cover', 'cirrus', 'seaFar', 'seaNear', 'sea252', 'sea300',
    'sea400', 'shallow', 'seaBodyFar', 'seaBodyNear', 'sunAz']);
  const skyT = (a, t) => a === 1 ? sst(.55, 1, t) : t;
  const elT = t => t <= .6 ? t / .6 * (10 / 14.5) : (10 + (t - .6) / .4 * 4.5) / 14.5;   // golden 11.5 -> 1.5 at .6 -> -3
  // the mix for the cloud sprites, which crossfade the integer light states: held golden until 1.55 like the sky
  const cloudQ = q => q > 1 && q < 2 ? 1 + skyT(1, q - 1) : q;
  let palQ = NaN, palNow = null;
  function blendPalette(q) {
    const a = Math.floor(q), b = Math.min(PALETTES.length - 1, a + 1), t = q - a, ts = skyT(a, t), A = PALETTES[a], B = PALETTES[b], o = {};
    for (const k in A) {
      const x = A[k], y = B[k], f = SKY_KEYS.has(k) ? ts : t;
      o[k] = typeof x === 'number' ? (typeof y === 'number' ? x + (y - x) * f : x) : isHex(x) && isHex(y) ? mixHex(x, y, f) : x;
    }
    if (a === 1 && typeof A.sunEl === 'number' && typeof B.sunEl === 'number') o.sunEl = A.sunEl + (B.sunEl - A.sunEl) * elT(t);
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
  // live colour is their crossfade at Art.light()'s blend, rebuilt only when the light changes. The cache is cleared
  // when it passes 2000 materials (callers should pass TONES names or fixed '#rrggbb' bases, never colours made per
  // frame). An unknown name is magenta, with one console warning per name.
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
  const TONE = new Map(), WARNED = new Set();
  function toneOf(name, n) {
    let T = TONE.get(name);
    if (!T) {
      const h = typeof name === 'string' ? (TONES[name] || (isHex(name) ? name : null)) : null, lin = h ? new Float64Array(3) : null;
      if (lin) { const c = rgb(h); for (let i = 0; i < 3; i++) lin[i] = LIN[c[i]]; }
      else if (WARNED.size < 50 && !WARNED.has(String(name))) { WARNED.add(String(name)); console.warn('Art.tone: unknown material ' + name); }
      if (TONE.size >= 2000) TONE.clear();
      T = {lin, slots: []}; TONE.set(name, T);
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

  /* ---------------- the visible world rect ---------------- */
  // What the frame shows of the world, in world units, and device px per world unit: from render's camera
  // (S.camView, with 8 screen px of slack for the screen shake) for the main canvas, from the context's transform for
  // any other one. No allocation.
  const VR = {x0: 0, y0: 0, x1: W, y1: H, k: 1};
  function visRect(c) {
    const cv = S.camView;
    if (c === cx && cv && cv.z > 0) {
      const z = cv.z, sl = 8 / z; VR.x0 = cv.fx - CX / z - sl; VR.x1 = cv.fx + (W - CX) / z + sl; VR.y0 = cv.fy - CY / z - sl; VR.y1 = cv.fy + (H - CY) / z + sl; VR.k = deviceScale() * z;
      return VR;
    }
    const m = c.getTransform(), a = m.a, d = m.d;
    if (!(a > 0 && d > 0)) { VR.x0 = 0; VR.x1 = W; VR.y0 = 0; VR.y1 = H; VR.k = 1; return VR; }
    VR.x0 = -m.e / a; VR.x1 = (c.canvas.width - m.e) / a; VR.y0 = -m.f / d; VR.y1 = (c.canvas.height - m.f) / d; VR.k = a;
    return VR;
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
    o.shadow = sst(1.5, -2.5, sunEl) * deep;        // the Earth's shadow, once the sun is down (mix 1.6-2.0)
    o.belt = o.shadow;                              // the Belt of Venus above it, rising with it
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
    far: col3(), near: col3(), shallow: col3(), seaHaze: col3(), s252: col3(), s300: col3(), s400: col3(),
    t0: col3(), t1: col3(), t2: col3(), tg: col3(), tr: col3(), tc: col3()};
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
  // The mean colour of a sea row as the water makes it: body colour, the fresnel reflection of the (blurred, cloudy)
  // sky, the shallows tint and the horizon haze, as the sea shader averages out (calibrated against it: TILT, BLUR).
  const TILT = .045, BLUR = 38;
  // The WebGL sea mirrors less from CALM.y down (k of its fresnel reflection, eased in over CALM.y +- CALM.h): a calmer
  // play sea. seaRow(..., true) models that, and seaCalm gives the WebGL rows the difference back, so they still
  // average the 2D strip's (which keeps the full reflection: its waves are strokes, not reflections).
  const CALM = {y: 330, h: 18, k: .55};
  function seaRow(o, y, out, calm) {
    const d = Math.max(y - HZ, .3), dl = d / FOC, k = clamp((y - HZ) / (BEACH - HZ), 0, 1);
    const hp = d + 2 * TILT * FOC * (1 - .35 * k);   // the sky height (px) the mean wave face reflects
    const r = SC.t0; r[0] = r[1] = r[2] = 0; let ws = 0;
    for (let i = -3; i <= 3; i++) {
      const h = Math.max(0, (hp + i * BLUR * .5) / HZ), wt = Math.exp(-i * i / 4.5), s = skyMean(o, h, SC.t1);
      mix3(s, s, SC.cl, o.cover * sst(0, .18, h) * .9 * (1 - sst(.85, 1.05, h)));   // the clouds (the frame's sky only)
      r[0] += s[0] * wt; r[1] += s[1] * wt; r[2] += s[2] * wt; ws += wt;
    }
    r[0] /= ws; r[1] /= ws; r[2] /= ws;
    const cosT = (dl + TILT) / Math.sqrt((1 + dl * dl) * (1 + TILT * TILT)), fres = .02 + .98 * Math.pow(1 - cosT, 5);
    mix3(out, SC.far, SC.near, k);
    mix3(out, out, r, clamp(fres * .85 * (calm ? 1 + (CALM.k - 1) * sst(CALM.y - CALM.h, CALM.y + CALM.h, y) : 1), 0, 1));
    mix3(out, out, SC.shallow, .45 * sst(BEACH - 50, BEACH + 6, y));
    return mix3(out, out, SC.seaHaze, .3 * Math.exp(-d * .2));
  }
  // art-spec 2.3's rows: the colour row y should average, from P.sea252, sea300, sea400 and shallow (teal from y 434).
  // Both painters move each row gradeW(y) of the way from seaRow toward it (GRADE out at sea, all the way in the
  // shallows): the 2D strip directly, the WebGL sea by adding the same offset to every pixel of the row (seaGrade), so
  // its detail stays its own.
  const GRADE = .75;
  const gradeW = y => GRADE + (1 - GRADE) * sst(420, 462, y);
  function seaTarget(y, out) {
    if (y <= 300) return mix3(out, SC.s252, SC.s300, clamp((y - 252) / 48, 0, 1));
    if (y <= 400) return mix3(out, SC.s300, SC.s400, (y - 300) / 100);
    return mix3(out, SC.s400, SC.shallow, sst(434, 462, y));
  }
  const SKYL = {}, SKYG = {}, WHITE3 = new Float64Array([1, 1, .98]), SEAGREEN3 = new Float64Array([.42, .69, .62]);
  function loadColours(P, o) {
    set3(SC.top, hexOr(P.glSkyTop, P.skyTop)); set3(SC.mid, hexOr(P.glSkyMid, P.skyMid)); set3(SC.low, hexOr(P.glSkyLow, P.skyLow));
    set3(SC.belt, hexOr(P.belt, '#dfa4ad')); set3(SC.shad, hexOr(P.shadowBand, '#66709a'));
    if (isHex(P.haze)) set3(SC.haze, P.haze); else { mix3(SC.haze, SC.shad, WHITE3, .22); mix3(SC.haze, SC.low, SC.haze, .9 * o.shadow); }
    set3(SC.far, hexOr(P.seaBodyFar, P.seaFar)); set3(SC.near, hexOr(P.seaBodyNear, P.seaNear));
    set3(SC.cl, P.cloud); set3(SC.cs, P.cloudShade); set3(SC.cb, hexOr(P.cloudBase, P.cloudShade));
    mix3(SC.cl, SC.cs, SC.cl, .78);                 // the mean cloud: mostly lit faces
    if (isHex(P.shallow)) set3(SC.shallow, P.shallow); else mix3(SC.shallow, SC.near, SEAGREEN3, .5 * (1 - .55 * o.dusk));
    mix3(SC.seaHaze, SC.haze, SC.far, .5);
    set3(SC.s252, hexOr(P.sea252, P.seaFar)); set3(SC.s300, hexOr(P.sea300, P.seaFar)); set3(SC.s400, hexOr(P.sea400, P.seaNear));
  }
  // The per-row offsets the WebGL sea adds (rgb 0..1 and y in w, at GRADE_Y), for palette P
  const GRADE_Y = [250, 258, 270, 290, 320, 360, 410, 446, 466, 512];
  const GR = {P: null, v: new Float32Array(GRADE_Y.length * 4), c: new Float32Array(GRADE_Y.length * 4)};
  function seaGrade(P) {
    if (GR.P === P) return GR.v;
    GR.P = P;
    const o = skyParams(P, SKYG); loadColours(P, o);
    for (let i = 0; i < GRADE_Y.length; i++) {
      const y = GRADE_Y[i]; seaRow(o, y, SC.tr); seaTarget(y, SC.tg); seaRow(o, y, SC.tc, true);
      const gw = gradeW(y);
      for (let ch = 0; ch < 3; ch++) { GR.v[i * 4 + ch] = (SC.tg[ch] - SC.tr[ch]) * gw; GR.c[i * 4 + ch] = SC.tr[ch] - SC.tc[ch]; }
      GR.v[i * 4 + 3] = GR.c[i * 4 + 3] = y;
    }
    return GR.v;
  }
  // what the calm costs the WebGL rows at GRADE_Y (rgb 0..1, y in w): the mean the reflection no longer gives
  function seaCalm(P) { seaGrade(P); return GR.c; }

  /* ---------------- the sky and sea strip (2D) ---------------- */
  const NS = 128, NE = 256, STRIP_H = NS + NE + 4;
  const strip = {cv: null, g: null, img: null, P: null};
  function stripFor(P) {
    if (strip.P === P && strip.cv) return strip.cv;
    if (!strip.cv) { strip.cv = document.createElement('canvas'); strip.cv.width = 4; strip.cv.height = STRIP_H; strip.g = strip.cv.getContext('2d'); strip.img = strip.g.createImageData(4, STRIP_H); }
    strip.P = P;
    const o = skyParams(P, SKYL), d = strip.img.data, out = SC.tr;
    loadColours(P, o);
    const put = (row, v) => { for (let x = 0; x < 4; x++) { const i = (row * 4 + x) * 4; d[i] = c8(v[0] * 255); d[i + 1] = c8(v[1] * 255); d[i + 2] = c8(v[2] * 255); d[i + 3] = 255; } };
    for (let i = 0; i < NS; i++) { const y = i * HZ / (NS - 1); skyMean(o, (HZ - y) / HZ, out); put(i + 1, out); if (i === 0) put(0, out); if (i === NS - 1) put(NS + 1, out); }
    for (let j = 0; j < NE; j++) {
      const y = HZ + j * (SEA_Y1 - HZ) / (NE - 1); seaRow(o, y, out); mix3(out, out, seaTarget(y, SC.tg), gradeW(y));
      put(NS + 3 + j, out); if (j === 0) put(NS + 2, out); if (j === NE - 1) put(NS + 3 + NE, out);
    }
    strip.g.putImageData(strip.img, 0, 0);
    return strip.cv;
  }
  function skyStrip(c, P) {
    const cv = stripFor(P), sm = c.imageSmoothingEnabled;
    c.imageSmoothingEnabled = true;
    c.drawImage(cv, 1.5, 1.5, 1, (NS - 1) * (HZ + 1) / HZ, 0, 0, W, HZ + 1);
    c.imageSmoothingEnabled = sm;
  }
  function seaStrip(c, P) {
    const cv = stripFor(P), sm = c.imageSmoothingEnabled;
    c.imageSmoothingEnabled = true;
    c.drawImage(cv, 1.5, NS + 3.5, 1, NE - 1, 0, HZ, W, SEA_Y1 - HZ);
    c.imageSmoothingEnabled = sm;
  }

  /* ---------------- per-palette colour strings ---------------- */
  const PC = {P: null, waveLight: '', waveDark: '', fog: '', seam: '', chopL: '', chopD: '', chopM: ''};
  function colours(P) {
    if (PC.P === P) return PC;
    PC.P = P;
    const hz = hexOr(P.horizon, P.skyLow), dusk = clamp(num(P.dusk, 0), 0, 1);
    PC.waveLight = mixHex(hz, '#ffffff', .25 * (1 - num(P.night, 0)));
    PC.waveDark = mixHex(hexOr(P.sea400, P.seaNear), hexOr(P.glSkyTop, P.skyTop), .35);
    // the chop's tones (drawChop): sea252 lightened, sea400 darkened, and the moonlit ones toward the moon path's gold
    PC.chopL = mixHex(hexOr(P.sea252, hexOr(P.seaFar, '#7f9fb0')), '#ffffff', .2);
    PC.chopD = mixHex(hexOr(P.sea400, hexOr(P.seaNear, '#3f6f80')), '#000000', .28);
    PC.chopM = mixHex(PC.chopL, '#f6cc8e', .55);
    // sea mist: the horizon whitened by day, a lifted horizon colour at dusk
    PC.fog = mixHex(mixHex(hz, '#ffffff', .3), mixHex(mixHex(hz, P.skyLow, .45), '#ffffff', .1), dusk);
    PC.seam = mixHex(hz, '#ffffff', .2);
    return PC;
  }

  /* ---------------- clouds, cirrus, stars and the horizon seam (both painters) ---------------- */
  // Fair-weather cumulus in three depth bands (smaller, flatter and hazier toward the horizon) and flat streaks low
  // down; from golden hour on, a few cirrus wisps high up, below the HUD. Each light state shows a fixed set (CL_N
  // cumulus in join order, ST_N streaks, CI_N wisps), near art-spec 1.6's cover (R1 30%, R2 35%, R3 40% of the sky),
  // so a still frame never holds a half-faded cloud; between states the clouds that join or leave fade with the mix.
  // World units; they drift right with the north wind at 1.5-3 px/s (art-spec 1.6).
  // Cache (contracts.md B.7): one soft family per cloud ('cloud2d:k', 'cirrus2d:k') keyed by the integer light state
  // and crossfaded, at the z-1 device scale (at most 2 device px per unit), so Art.cache builds at most one per frame
  // at its budget and shows the stale canvas meanwhile. Two guards keep a family's first build (always immediate) from
  // piling up: a cloud that joins while the mix is between states (in play or a story) waits for a frame in which no
  // sky sprite was built; and zoomed cutscene shots (from z 1.8) use a second family per cloud at the 2.6 bucket
  // ('cloud2dz:k'), built one per frame, the z-1 sprite standing in (upscaled) until it exists.
  const CPAD = 240, CSPAN = W + 2 * CPAD;
  const CL_N = [13, 15, 17, 9], ST_N = [2, 3, 5, 3], CI_N = [0, 2, 3, 1];
  const CO = {soft: true, res: 1}, CZ = {soft: true, res: 2.6};
  const SHADOW_Y = 196;                 // the Earth's shadow's top edge on the dusk clouds (art-spec 2.6, at mix 2)
  let skyBuilds = 0, zoomOn = false, overlayT = NaN, overlayQ = 0, cloudGen = 0, skyFrame = 0;
  function beginFrame() { skyBuilds = 0; skyFrame++; }
  const gated = q => q > Math.floor(q) && (S.mode === 'play' || S.mode === 'story');
  function mkCloud(k, type, yb, w, h, f, r, u) {
    const cd = {type, x0: u * CSPAN - CPAD, yb, w, h, f, v: (1.5 + 1.5 * f) * (.85 + .3 * r()), seed: 1 + Math.floor(r() * 1e6), ord: 0,
      name: 'cloud2d:' + k, zname: 'cloud2dz:' + k, shape: null, draw: null, zdraw: null, has: false, zhas: false, vis: 0, x: 0, zf: false, seen: -1e9, cb: 0};
    // every build bumps cloudGen, so the sea's reflection of the clouds (cloudEnv) is redrawn with the new sprite
    cd.draw = (g, cw, ch, st) => { cloudGen++; cd.has = true; cd.cb |= 1 << st; skyBuilds++; paintCloud(g, cd, st, cw, false); };
    cd.zdraw = (g, cw, ch, st) => { cd.zhas = true; skyBuilds++; paintCloud(g, cd, st, cw, true); };
    return cd;
  }
  const CLOUDS = (() => {
    const r = Art.rng(9147), out = [];
    const bands = [{n: 6, y0: 70, y1: 108}, {n: 7, y0: 118, y1: 168}, {n: 7, y0: 178, y1: 224}];
    let k = 0;
    for (const b of bands) for (let i = 0; i < b.n; i++, k++) {
      const yb = b.y0 + (b.y1 - b.y0) * r(), f = (HZ - yb) / HZ;
      const w = (70 + 300 * f) * (.75 + .5 * r()), h = Math.min(yb * .8, w * (.2 + .24 * f) * (.85 + .3 * r()));
      out.push(mkCloud(k, 0, yb, w, h, f, r, (i + .15 + .7 * r()) / b.n));
    }
    // the order in which the cumulus join as the cover rises: interleaved across the bands
    const order = [0, 7, 14, 2, 9, 16, 4, 11, 18, 1, 8, 15, 3, 10, 17, 5, 12, 19, 6, 13];
    for (let i = 0; i < order.length; i++) out[order[i]].ord = i;
    // flat streaks low over the horizon, each of its own length, thickness and place
    const so = [0, 3, 1, 4, 2, 5];
    for (let i = 0; i < 6; i++, k++) {
      const yb = 200 + 38 * r(), f = (HZ - yb) / HZ;
      const cd = mkCloud(k, 1, yb, 110 + 170 * r() * r() + 70 * r(), 5 + 7 * r(), f, r, (i + .2 + .6 * r()) / 6); cd.ord = so[i]; out.push(cd);
    }
    return out;
  })();
  function cloudVis(cd, q) {
    const a = Math.floor(q), b = Math.min(3, a + 1), N = cd.type ? ST_N : CL_N, va = cd.ord < N[a] ? 1 : 0, vb = cd.ord < N[b] ? 1 : 0;
    return va + (vb - va) * (q - a);
  }
  // The shape: lobes (x, y, rx, ry; a cumulus lobe is round) above a base at y 0, in painting order (top to bottom,
  // so each lower lobe's lit top overlaps the shaded underside of the one above it: the folds), the phases of the
  // base's gentle undulation, and the sprite's bounds.
  function cloudShape(cd) {
    if (cd.shape) return cd.shape;
    const r = Art.rng(cd.seed), w = cd.w, H = cd.h, L = [];
    if (cd.type === 1) {
      // a streak: puffs along a gently bowed line, with gaps, tapering toward both ends
      const n = 3 + Math.floor(r() * 4), bow = (r() - .5) * H * .8;
      let x = -w / 2;
      for (let i = 0; i < n; i++) {
        const u = (i + .5) / n, tap = .35 + .65 * Math.pow(Math.sin(Math.PI * u), .7), len = w / n * (.8 + .5 * r());
        const rx = len * .62 * tap, ry = H * .5 * (.6 + .4 * r()) * Math.pow(tap, .6);
        L.push(clamp(x + len * .5, -w / 2 + rx, w / 2 - rx), -ry * .9 + bow * Math.sin(Math.PI * u) * .5, rx, ry);
        x += len * (r() < .25 ? 1.15 : .92);
      }
    } else {
      // the flat base: a row of low lobes whose bottoms the base line cuts off
      const rb = H * (.2 + .06 * r()), nb = Math.max(2, Math.round((w - 2 * rb) / (rb * 1.3)));
      for (let i = 0; i <= nb; i++) { const R = rb * (.8 + .45 * r()); L.push(-w / 2 + rb + (w - 2 * rb) * i / nb + (r() - .5) * rb * .5, -R * (.42 + .28 * r()), R, R); }
      // the heap: domes biggest toward a crown off the middle, sometimes with a second, lower crown
      const crown = (r() - .5) * .7, two = r() < .45, crown2 = crown + (crown > 0 ? -1 : 1) * (.6 + .3 * r()), n = 3 + Math.round(w / 36);
      for (let i = 0; i < n; i++) {
        const t = -1 + 2 * (i + .5) / n + (r() - .5) * .25;
        const d = Math.max(0, 1 - Math.abs(t - crown) / (1.05 + Math.abs(crown)), two ? .72 * (1 - Math.abs(t - crown2) / .55) : 0);
        const R = H * (.15 + .31 * Math.pow(d, .8)) * (.8 + .4 * r());
        L.push(clamp(t * w / 2, -w / 2 + R * .85, w / 2 - R * .85), -R * .36 - Math.pow(d, .9) * H * (.33 + .14 * r()), R, R);
      }
      // the cauliflower top: knobs on the upper rims of the highest domes
      const m = 2 + Math.floor(r() * 3), nd = L.length;
      for (let j = 0; j < m; j++) {
        let bi = (nb + 1) * 4, by = 1e9;
        for (let i = (nb + 1) * 4; i < nd; i += 4) { const top = L[i + 1] - L[i + 2] + r() * H * .35; if (top < by) { by = top; bi = i; } }
        const R = L[bi + 2], a = -Math.PI / 2 + (r() - .5) * 2.2, kr = R * (.32 + .22 * r());
        L.push(L[bi] + Math.cos(a) * (R - kr * .45), L[bi + 1] + Math.sin(a) * (R - kr * .45), kr, kr);
      }
    }
    let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
    for (let i = 0; i < L.length; i += 4) { x0 = Math.min(x0, L[i] - L[i + 2]); x1 = Math.max(x1, L[i] + L[i + 2]); y0 = Math.min(y0, L[i + 1] - L[i + 3]); y1 = Math.max(y1, L[i + 1] + L[i + 3]); }
    const idx = []; for (let i = 0; i < L.length / 4; i++) idx.push(i);
    idx.sort((a, b) => L[a * 4 + 1] - L[b * 4 + 1]);
    const pf = new Float32Array(L.length);
    for (let j = 0; j < idx.length; j++) for (let e = 0; e < 4; e++) pf[j * 4 + e] = L[idx[j] * 4 + e];
    cd.shape = {pf, H, x0: x0 - 3, y0: y0 - 3, x1: x1 + 3, y1: cd.type === 1 ? y1 + 3 : 2.5, ph1: r() * TAU, ph2: r() * TAU};
    return cd.shape;
  }
  const CL_LX = [.34, .14, .05, -.06], CL_LY = [-.55, -.32, -.12, -.2];   // toward the key light, on screen
  const DUSK_LOW = ['#6a6e8c', '#59607e', '#474c69'];   // lit, base and shade in the Earth's shadow (art-spec 2.3)
  const DUSK_F = 7;                     // half the depth of the shadow's soft edge on a cloud, in world px
  let duskCv = null;                    // a scratch canvas for that edge, made on first use and kept for every build
  const baseY = (sh, x) => .8 * Math.sin(x * .085 + sh.ph1) + .45 * Math.sin(x * .23 + sh.ph2);   // the base's undulation
  // The heaped clouds' gradients are in unit space (each lobe, underside or edge is scaled from them), so any build
  // can use them: kept here by their colours and light, a build in a light state seen before makes none. At most 24
  // are kept (past that the memo starts over), besides the dusk greys' (CGK), made at load below.
  const CG = new Map(), CGK = new Map();
  let cgKeep = false;
  function cgGet(k) { const v = CGK.get(k); return v !== undefined ? v : CG.get(k); }
  function cgSet(k, v) { if (cgKeep) CGK.set(k, v); else { if (CG.size >= 24) CG.clear(); CG.set(k, v); } }
  function lobeGrads(g, lit, cool, lx, ly) {
    const key = 'L' + lit + cool + lx + ',' + ly;
    let e = cgGet(key);
    if (e === undefined) {
      const ux = -lx * .35, uy = -ly * .3 + .38, vx = lx * .3, vy = ly * .36;
      e = {ux, uy, vx, vy, gs: g.createRadialGradient(ux, uy, 0, ux, uy, 1), gc: g.createRadialGradient(vx, vy, 0, vx, vy, 1.05)};
      e.gs.addColorStop(0, rgba(cool, .5)); e.gs.addColorStop(.55, rgba(cool, .3)); e.gs.addColorStop(1, rgba(cool, 0));
      e.gc.addColorStop(0, lit); e.gc.addColorStop(.4, lit); e.gc.addColorStop(.72, rgba(lit, .45)); e.gc.addColorStop(1, rgba(lit, 0));
      cgSet(key, e);
    }
    return e;
  }
  function undersideGrad(g, base, shade) {   // top to bottom of the unit square
    const key = 'U' + base + shade;
    let gr = cgGet(key);
    if (gr === undefined) {
      const dk = mixHex(base, shade, .25);
      gr = g.createLinearGradient(0, 0, 0, 1);
      gr.addColorStop(0, rgba(base, 0)); gr.addColorStop(.45, rgba(base, .32)); gr.addColorStop(.72, rgba(base, .72)); gr.addColorStop(.84, rgba(base, .95)); gr.addColorStop(1, rgba(dk, 1));
      cgSet(key, gr);
    }
    return gr;
  }
  function edgeGrad(g) {                     // the dusk edge's fade, top to bottom of the unit square
    let gr = cgGet('E');
    if (gr === undefined) { gr = g.createLinearGradient(0, 0, 0, 1); gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, '#000000'); cgSet('E', gr); }
    return gr;
  }
  // The dusk greys' gradients (a cloud in the Earth's shadow: colours and light that never change), made at load so
  // that a build at dusk makes no more than its own light state's: no cloud build makes more than three. Should the
  // canvas fail here, they are made on first use.
  try {
    const g = document.createElement('canvas').getContext('2d');
    if (g) {
      cgKeep = true;
      const ll = Math.hypot(CL_LX[2], CL_LY[2]) || 1;
      lobeGrads(g, DUSK_LOW[0], mixHex(DUSK_LOW[0], DUSK_LOW[2], .92), CL_LX[2] / ll, CL_LY[2] / ll);
      undersideGrad(g, DUSK_LOW[1], DUSK_LOW[2]); edgeGrad(g);
    }
  } catch (e) { /* made on first use */ }
  cgKeep = false;
  // the body: the union of the lobes in a half-lit tone; then, lobe by lobe from the top, a soft cool shadow on the
  // side away from the light and a soft sunlit cap toward it, so the lit top of each lower lobe stands in front of the
  // shaded underside of the one above it (the folds). Only the silhouette is crisp; no lobe is outlined.
  function lobes(g, sh, lit, base, shade, lx, ly, streak, zoom) {
    const pf = sh.pf;
    if (streak) {                       // soft puffs, lit along the top (not in close-ups), feathered all round
      const sb = mixHex(lit, base, .4), sd = mixHex(lit, base, .75);
      // one gradient for every puff, in the unit circle each puff is scaled from
      const gr = g.createRadialGradient(0, -.25, 0, 0, 0, 1);
      gr.addColorStop(0, zoom ? sb : lit); gr.addColorStop(.34, rgba(sb, .96)); gr.addColorStop(.6, rgba(sd, .68)); gr.addColorStop(.8, rgba(sd, .3)); gr.addColorStop(1, rgba(sd, 0));
      g.fillStyle = gr;
      for (let i = 0; i < pf.length; i += 4) { g.save(); g.translate(pf[i], pf[i + 1]); g.scale(pf[i + 2], pf[i + 3]); g.fillRect(-1, -1, 2, 2); g.restore(); }
      return;
    }
    const body = mixHex(lit, shade, .42), cool = mixHex(lit, shade, .92);
    g.fillStyle = body; g.beginPath();
    for (let i = 0; i < pf.length; i += 4) { g.moveTo(pf[i] + pf[i + 2], pf[i + 1]); g.arc(pf[i], pf[i + 1], pf[i + 2], 0, TAU); }
    g.fill();
    const gco = g.globalCompositeOperation; g.globalCompositeOperation = 'source-atop';
    // each lobe's cool shadow and sunlit cap, from the two gradients of the unit circle each lobe is scaled from
    const e = lobeGrads(g, lit, cool, lx, ly), ux = e.ux, uy = e.uy, vx = e.vx, vy = e.vy, gs = e.gs, gc = e.gc;
    for (let i = 0; i < pf.length; i += 4) {
      const R = pf[i + 2];
      g.save(); g.translate(pf[i], pf[i + 1]); g.scale(R, R);
      g.fillStyle = gs; g.fillRect(ux - 1, uy - 1, 2, 2);
      g.fillStyle = gc; g.fillRect(vx - 1.05, vy - 1.05, 2.1, 2.1);
      g.restore();
    }
    g.globalCompositeOperation = gco;
  }
  // the lower part cooling into the flat grey-blue base: the bottom sixth in the base colour
  function underside(g, sh, base, shade) {
    const top = -sh.H * .6;
    g.save(); g.translate(0, top); g.scale(1, 1 - top);   // the unit square's 0..1 on top..1
    g.fillStyle = undersideGrad(g, base, shade); g.fillRect(sh.x0, 0, sh.x1 - sh.x0, (3 - top) / (1 - top)); g.restore();
  }
  function paintCloud(g, cd, st, cw, zoom) {
    const sh = cloudShape(cd), Pk = PALETTES[st], s = cw / (sh.x1 - sh.x0), streak = cd.type === 1;
    const ll = Math.hypot(CL_LX[st], CL_LY[st]) || 1, lx = CL_LX[st] / ll, ly = CL_LY[st] / ll;
    let lit = Pk.cloud, base = hexOr(Pk.cloudBase, Pk.cloudShade), shade = Pk.cloudShade;
    g.setTransform(s, 0, 0, s, -sh.x0 * s, -sh.y0 * s);
    g.save();
    if (!streak) {                      // the flat, gently undulating base
      g.beginPath(); g.moveTo(sh.x0, sh.y0); g.lineTo(sh.x1, sh.y0);
      for (let x = sh.x1; x > sh.x0 - 3; x -= 3) g.lineTo(x, baseY(sh, x));
      g.closePath(); g.clip();
    }
    // dusk: the Earth's shadow takes the low clouds first (art-spec 2.3, 2.6): greys below its edge, pink above, the
    // edge soft over 2 * DUSK_F px as on the sky's shadow band
    const line = st === 2 ? SHADOW_Y - cd.yb : 1e9, allLow = line < sh.y0 - DUSK_F;
    let someLow = !allLow && line - DUSK_F < (streak ? sh.y1 : 1);
    if (allLow) { lit = DUSK_LOW[0]; base = DUSK_LOW[1]; shade = DUSK_LOW[2]; }
    else if (someLow && streak) {       // a streak is thin: one blend of both, by where its middle lies in the edge
      const k = sst(line - DUSK_F, line + DUSK_F, (sh.y0 + sh.y1) / 2);
      lit = mixHex(lit, DUSK_LOW[0], k); base = mixHex(base, DUSK_LOW[1], k); shade = mixHex(shade, DUSK_LOW[2], k); someLow = false;
    }
    lobes(g, sh, lit, base, shade, lx, ly, streak, zoom);
    if (someLow) {                      // the cloud again in the shadow's greys, faded in down through the edge
      const w = g.canvas.width, h = g.canvas.height;
      if (!duskCv) duskCv = document.createElement('canvas');
      if (duskCv.width < w || duskCv.height < h) { duskCv.width = Math.max(duskCv.width, w); duskCv.height = Math.max(duskCv.height, h); }
      const d = duskCv.getContext('2d');
      d.setTransform(1, 0, 0, 1, 0, 0); d.globalCompositeOperation = 'source-over'; d.globalAlpha = 1; d.clearRect(0, 0, w, h);
      d.setTransform(s, 0, 0, s, -sh.x0 * s, -sh.y0 * s);
      lobes(d, sh, DUSK_LOW[0], DUSK_LOW[1], DUSK_LOW[2], lx, ly, streak, zoom);
      const e0 = line - DUSK_F, e2 = 2 * DUSK_F;   // the unit square's 0..1 on the edge's depth
      d.globalCompositeOperation = 'destination-in'; d.fillStyle = edgeGrad(d);
      d.save(); d.translate(0, e0); d.scale(1, e2); d.fillRect(sh.x0 - 1, (sh.y0 - 1 - e0) / e2, sh.x1 - sh.x0 + 2, (sh.y1 - sh.y0 + 2) / e2); d.restore();
      d.globalCompositeOperation = 'source-over';
      g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.drawImage(duskCv, 0, 0, w, h, 0, 0, w, h); g.restore();
      base = DUSK_LOW[1]; shade = DUSK_LOW[2];
    }
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-atop';
    if (!streak) underside(g, sh, base, shade);
    const hz = .34 * Math.pow(1 - cd.f, 2);   // the distant clouds sit deeper in the haze
    if (hz > .01) { g.globalAlpha = hz; g.fillStyle = hexOr(Pk.horizon, Pk.skyLow); g.fillRect(sh.x0, sh.y0, sh.x1 - sh.x0, sh.y1 - sh.y0); g.globalAlpha = 1; }
    g.restore();
    if (!streak) {                      // a soft edge to the base
      g.globalCompositeOperation = 'destination-out'; g.globalAlpha = .45; g.lineWidth = 1.3; g.strokeStyle = '#000000'; g.beginPath();
      for (let x = sh.x0 - 3; x <= sh.x1 + 3; x += 3) { const y = baseY(sh, x) + .35; x > sh.x0 - 3 ? g.lineTo(x, y) : g.moveTo(x, y); }
      g.stroke(); g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1;
    }
  }
  function drawClouds(c, q, tm) {
    const ga = c.globalAlpha, gate = gated(q);
    for (let i = 0; i < CLOUDS.length; i++) {
      const cd = CLOUDS[i]; cd.vis = 0;
      const al = cloudVis(cd, q);           // opaque when shown: no star may shine through a cumulus
      if (al <= .01) continue;
      const sh = cloudShape(cd), x = fr((cd.x0 + CPAD + tm * cd.v) / CSPAN) * CSPAN - CPAD + sh.x0;
      if (x > VR.x1 + 2 || x + sh.x1 - sh.x0 < VR.x0 - 2 || cd.yb + sh.y0 > VR.y1 || cd.yb + sh.y1 < VR.y0) continue;
      cd.vis = al; cd.x = x; cd.seen = skyFrame;
    }
    for (let i = CLOUDS.length - 1; i >= 0; i--) {          // far (low) first, near (high) last
      const cd = CLOUDS[i]; if (!cd.vis) continue;
      if (!cd.has && gate && skyBuilds > 0) { cd.vis = 0; continue; }   // joins on a later frame
      const sh = cd.shape, y = cd.yb + sh.y0, w = sh.x1 - sh.x0, h = sh.y1 - sh.y0;
      // zoomed: the sharper copy once it exists (one new one a frame), the z-1 sprite upscaled until then
      cd.zf = zoomOn && (cd.zhas || skyBuilds === 0);
      cloudSprite(c, cd, q, ga * cd.vis, cd.x, y, w, h);
    }
    c.globalAlpha = ga;
  }
  // One cloud's sprite at alpha a, the light states crossfaded. A streak is soft all over, so the usual crossfade (the
  // later state at alpha f over the earlier one, opaque) would thicken its edges into a rim; it gets each state at its
  // own share instead, (1 - f) and f, which keeps the edges and leaves the middle a little thinner while the mix moves.
  function cloudSprite(c, cd, q, a, x, y, w, h) {
    const nm = cd.zf ? cd.zname : cd.name, dr = cd.zf ? cd.zdraw : cd.draw, op = cd.zf ? CZ : CO, s0 = Math.floor(q), f = q - s0;
    if (cd.type === 1 && f > 0 && s0 < 3) {
      c.globalAlpha = a * (1 - f); Art.cache.crossfade(c, nm, s0, x, y, w, h, dr, op);
      c.globalAlpha = a * f; Art.cache.crossfade(c, nm, s0 + 1, x, y, w, h, dr, op);
      return;
    }
    c.globalAlpha = a; Art.cache.crossfade(c, nm, q, x, y, w, h, dr, op);
  }
  // The clouds drawn again over the moon's disc (centre x, y, radius R; clipped at the horizon), with the moon's halo
  // sprite over them (alpha ha, radius HR) as on the sky around the disc
  function cloudsOver(c, x, y, R, t, halo, ha, HR) {
    if (overlayT !== t) return;
    const ga = c.globalAlpha, q = overlayQ, bx = x - R - 1, by = y - R - 1, bw = 2 * R + 2, bh = Math.min(HZ, y + R + 1) - by;
    let any = false;
    for (let i = CLOUDS.length - 1; i >= 0; i--) {
      const cd = CLOUDS[i]; if (!cd.vis) continue;
      const sh = cd.shape, cy = cd.yb + sh.y0, cw = sh.x1 - sh.x0, ch = sh.y1 - sh.y0;
      if (cd.x > bx + bw || cd.x + cw < bx || cy > by + bh || cy + ch < by) continue;
      if (!any) { c.save(); c.beginPath(); c.rect(bx, by, bw, bh); c.clip(); c.beginPath(); c.arc(x, y, R + .5, 0, TAU); c.clip(); any = true; }
      cloudSprite(c, cd, q, ga * cd.vis, cd.x, cy, cw, ch);
    }
    if (any) { c.globalAlpha = ga * ha; c.drawImage(halo, x - HR, y - HR, 2 * HR, 2 * HR); c.restore(); }
    c.globalAlpha = ga;
  }
  // The clouds for the WebGL sea's reflection map (gl-sky-sea.js): drawn into the 2D context g of a gw x gh layer that
  // spans world x ex0..ex1, the horizon on its top row and world y ey0 on its bottom row. Only clouds drawn on screen
  // in the last 90 frames, and only in light states whose sprite the screen has built (cd.cb), so the layer never asks
  // for a build of its own; a state not built yet is left out until it is.
  function cloudEnv(g, gw, gh, ex0, ex1, ey0, t) {
    const q = cloudQ(mixQ()), tm = mclock(t), sx = gw / (ex1 - ex0), sy = gh / (HZ - ey0);
    const a = Math.floor(q), b = Math.min(3, a + 1), f = q - a;
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1; g.clearRect(0, 0, gw, gh);
    g.setTransform(sx, 0, 0, -sy, -ex0 * sx, HZ * sy);
    for (let i = CLOUDS.length - 1; i >= 0; i--) {
      const cd = CLOUDS[i]; if (!cd.has || skyFrame - cd.seen > 90) continue;
      const ha = cd.cb >> a & 1, hb = cd.cb >> b & 1, m = ha && (f === 0 || hb) ? q : ha ? a : hb ? b : -1;
      if (m < 0) continue;
      const al = cloudVis(cd, q); if (al <= .01) continue;
      const sh = cd.shape, x = fr((cd.x0 + CPAD + tm * cd.v) / CSPAN) * CSPAN - CPAD + sh.x0;
      g.globalAlpha = al;
      Art.cache.crossfade(g, cd.name, m, x, cd.yb + sh.y0, sh.x1 - sh.x0, sh.y1 - sh.y0, cd.draw, CO);
    }
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1;
  }
  // High cirrus (art-spec 1.6): two or three wisps from golden hour on, gilded at golden hour and rosy at dusk, at
  // y 84-170, below the HUD; strands at alpha .35-.6.
  const CIRRUS = (() => {
    const r = Art.rng(4321), out = [];
    for (let i = 0; i < 3; i++) {
      const cr = {x0: i * 590 + r() * 220 - 160, y: 84 + r() * 36, w: 170 + r() * 90, h: 44 + r() * 16, v: 1.2 + r() * .5, seed: 50 + i, ord: [1, 0, 2][i],
        name: 'cirrus2d:' + i, draw: null, has: false};
      cr.draw = (g, w, h, st) => { cr.has = true; skyBuilds++; paintCirrus(g, cr, st, w); };
      out.push(cr);
    }
    return out;
  })();
  function paintCirrus(g, cr, st, cw) {
    const s = cw / cr.w, r = Art.rng(cr.seed), Pk = PALETTES[st], w = cr.w, h = cr.h;
    const col = st === 2 ? mixHex(Pk.cloud, Pk.belt, .3) : st === 3 ? mixHex(Pk.cloud, '#5a6080', .45) : mixHex(Pk.cloud, '#ffffff', .45);
    g.setTransform(s, 0, 0, s, 0, 0);
    // a mare's tail: a soft veil swept down and away to the left from a denser head high on the right, combed into fine
    // fibres along a bowed spine (a quadratic from the head through the bow to the tail) that fan out toward the tail
    const hx = w * (.8 + .1 * r()), hy = h * (.18 + .1 * r()), tx = w * (.04 + .06 * r()), ty = h * (.7 + .14 * r());
    const mx = hx - w * (.25 + .1 * r()), my = hy + h * (.02 + .08 * r());
    const X = u => (1 - u) * (1 - u) * hx + 2 * u * (1 - u) * mx + u * u * tx, Y = u => (1 - u) * (1 - u) * hy + 2 * u * (1 - u) * my + u * u * ty;
    const gr = g.createRadialGradient(0, 0, 0, 0, 0, 1);   // one, for every puff of the veil scaled from the unit circle
    gr.addColorStop(0, rgba(col, .26)); gr.addColorStop(.6, rgba(col, .12)); gr.addColorStop(1, rgba(col, 0));
    g.fillStyle = gr;
    for (let i = 0; i < 6; i++) {
      const u = (i + .5) / 6, x = X(u), y = Y(u) + h * .12 * u, rx = w * (.13 + .04 * Math.sin(Math.PI * u)), ry = h * (.2 + .14 * u);
      g.save(); g.translate(x, y); g.scale(rx, ry); g.fillRect(-1, -1, 2, 2); g.restore();
    }
    g.lineCap = 'round'; g.lineJoin = 'round'; g.strokeStyle = col;
    const n = 14 + Math.floor(r() * 6);
    for (let i = 0; i < n; i++) {
      const o = (r() - .5) * h * .5, u0 = r() * .3, u1 = .6 + .4 * r(), ph = r() * TAU, wv = h * (.01 + .02 * r());
      g.globalAlpha = .2 + .25 * r(); g.lineWidth = .5 + .9 * r();
      g.beginPath();
      for (let k = 0; k <= 14; k++) {
        const u = u0 + (u1 - u0) * k / 14, x = X(u), y = Y(u) + o * (.45 + .9 * u) + Math.sin(u * 8 + ph) * wv;
        k ? g.lineTo(x, y) : g.moveTo(x, y);
      }
      g.stroke();
    }
    g.globalAlpha = 1;
  }
  function drawCirrus(c, o, q, tm) {
    if (o.cirrus <= .02) return;
    const ga = c.globalAlpha, a = Math.floor(q), b = Math.min(3, a + 1), k = clamp(o.cirrus * 2, 0, 1), gate = gated(q);
    for (const cr of CIRRUS) {
      const va = cr.ord < CI_N[a] ? 1 : 0, vb = cr.ord < CI_N[b] ? 1 : 0, al = (va + (vb - va) * (q - a)) * k;
      if (al <= .01) continue;
      const span = W + cr.w + 200, x = fr((cr.x0 + cr.w + 100 + tm * cr.v) / span) * span - cr.w - 100;
      if (x > VR.x1 || x + cr.w < VR.x0 || cr.y > VR.y1 || cr.y + cr.h < VR.y0) continue;
      if (!cr.has && gate && skyBuilds > 0) continue;
      c.globalAlpha = ga * al;
      Art.cache.crossfade(c, cr.name, q, x, cr.y, cr.w, cr.h, cr.draw, CO);
    }
    c.globalAlpha = ga;
  }
  // Stars (N12): 70 seeded points above y 200, fewer toward the horizon, r .6-1.4 (never under 1.2 device px across),
  // alpha .3-.9 twinkling +-15% at .37 and .71 Hz; the highest come out first (from mix 2.3).
  const STARS = (() => {
    const r = Art.rng(1822), a = new Float32Array(70 * 4);
    for (let i = 0; i < 70; i++) { a[i * 4] = r() * W; a[i * 4 + 1] = 3 + 197 * Math.pow(r(), 1.35); a[i * 4 + 2] = .6 + .8 * r() * r(); a[i * 4 + 3] = r() < .5 ? 0 : 1; }
    return a;
  })();
  function drawStars(c, amount, t) {
    if (amount <= .005) return;
    const z = Math.max(.25, VR.k / Math.max(.01, deviceScale())), zs = 1 / Math.pow(z, .7), mn = .62 / Math.max(.25, VR.k), ga = c.globalAlpha;
    c.fillStyle = '#fff6e2';
    for (let g = 0; g < 6; g++) {
      const band = g >> 1, tw = g & 1, vis = clamp((amount - band * .27) / .3, 0, 1);
      if (vis <= 0) continue;
      c.globalAlpha = ga * vis * (band === 2 ? .62 : band === 1 ? .8 : .9) * (1 + .15 * Math.sin(TAU * (tw ? .71 : .37) * t + g * 1.7));
      c.beginPath();
      for (let i = 0; i < 70; i++) {
        const y = STARS[i * 4 + 1], b = y < 70 ? 0 : y < 140 ? 1 : 2;
        if (b !== band || STARS[i * 4 + 3] !== tw) continue;
        const x = STARS[i * 4]; if (x < VR.x0 - 3 || x > VR.x1 + 3 || y < VR.y0 - 3 || y > VR.y1 + 3) continue;
        const rr = Math.max(mn, STARS[i * 4 + 2] * zs);
        c.moveTo(x + rr, y); c.arc(x, y, rr, 0, TAU);
      }
      c.fill();
    }
    c.globalAlpha = ga;
  }
  // Over either painter's sky: the stars, the cirrus, the cumulus and streaks, the 1 px seam where the haze meets the
  // sky (art-spec 2). gl-sky-sea.js calls it after its own sky and sea, with band: the depth (world units) on either
  // side of the horizon to draw crisp from the 2D strip first.
  const SKYO = {};
  function skyOverlay(c, P, t, band) {
    visRect(c);
    if (VR.y0 > HZ + 1 || VR.x1 < 0 || VR.x0 > W) return;      // no sky in view
    if (band > 0) horizonBand(c, P, band);
    const o = skyParams(P, SKYO), q = cloudQ(mixQ()), tm = mclock(t), z = VR.k / Math.max(.01, deviceScale()), ds = deviceScale();
    zoomOn = zoomOn ? z > 1.6 : z >= 1.8;
    // the sprites' resolution follows the device scale up at once, and down only past 30% (the governor's x.72 steps
    // keep the sprites they have, drawn a little downscaled, instead of rebuilding every cloud)
    const cr = Math.min(2, Math.max(.25, Math.ceil(ds * 4) / 4)), zr = Math.min(4, Math.ceil(ds * 2.6 * 4) / 4);
    if (cr > CO.res || cr < CO.res * .7) CO.res = cr;
    if (zr > CZ.res || zr < CZ.res * .7) CZ.res = zr;
    drawStars(c, o.stars, tm);
    drawCirrus(c, o, q, tm);
    drawClouds(c, q, tm);
    overlayT = t; overlayQ = q;
    const ga = c.globalAlpha, sh = Math.max(.25, 1 / z), x0 = Math.max(-2, VR.x0 - 2);
    c.globalAlpha = ga * .6; c.fillStyle = colours(P).seam; c.fillRect(x0, HZ - sh, Math.min(W + 2, VR.x1 + 2) - x0, sh);
    c.globalAlpha = ga;
  }
  function sky2D(c, P, t) { beginFrame(); skyStrip(c, P); skyOverlay(c, P, t); }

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
          if (y0 < VR.y0 - 4 || y0 > VR.y1 + 4) continue;
          const x = fr((WAVES[i * 5 + 1] + t * (1.2 + d * .045) * (.5 + wind)) / (W + 120)) * (W + 120) - 60;
          const ph = WAVES[i * 5 + 3], y = y0 + Math.sin(t * (.7 + u * .6) + ph) * (.15 + d * .008);
          const l = (1.6 + d * .17) * WAVES[i * 5 + 2] * (.75 + .25 * Math.sin(t * .5 + ph * 2)), th = .22 + d * .0105;
          if (x + l < VR.x0 || x - l > VR.x1) continue;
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
    const z = VR.k / Math.max(.01, deviceScale()), k = sst(1.3, 2.2, z);
    if (k <= .01) return;
    const vx0 = Math.max(0, VR.x0), vx1 = Math.min(W, VR.x1), vy0 = Math.max(HZ + 1, VR.y0), vy1 = Math.min(BEACH - 10, VR.y1);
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
  // Chop (play zoom, fading out as the ripples come in): short wave strokes over y 280-460, lighter ones from sea252
  // and darker ones from sea400, longer, taller and denser toward the beach, in three bands drifting right at their
  // depths' speeds. Drawn live, as paths on a 1/CHQ px grid (integers: no boxed doubles, as the surf's): cached tiles
  // of them held 1-4 MB per light state at DPR 2, in a cache already at its limit. Six fills, one per tone and
  // strength. With the night (P.night) they fade, and the light ones come back only under the moon's path (S.moon),
  // as moonlit chop toward the path's colour, strongest at its middle (three fills): the open night sea stays smooth.
  const CHOP_Y = [280, 340, 400, 460], CHOP_N = [150, 130, 110], CHQ = 64;
  const CHOP = (() => {
    // nearer the beach some come in short broken runs along a crest (up to three strokes of one tone, end to end with
    // uneven gaps); each stroke has one of three strengths, the dark ones stronger toward the beach. Per stroke: x
    // (centre, before the drift), y and half length in world px; y, half length and the two control heights in grid
    // units; its band. Sorted by pass (tone * 3 + strength): pass p holds o[p] .. o[p + 1] - 1.
    const n = CHOP_N[0] + CHOP_N[1] + CHOP_N[2], tmp = [];
    const DK = [[0, 0, 1], [0, 1, 2], [1, 1, 2]];    // a dark stroke's pass strength by band and drawn strength
    for (let b = 0; b < 3; b++) {
      const r = Art.rng(4211 + b), y0 = CHOP_Y[b], bh = CHOP_Y[b + 1] - y0;
      for (let i = 0; i < CHOP_N[b];) {
        const v = Math.pow(r(), .8), y = y0 + 2 + v * (bh - 4), u = (y - CHOP_Y[0]) / (CHOP_Y[3] - CHOP_Y[0]), dark = r() < .5 ? 0 : 3;
        let x = r() * W;
        for (let m = 1 + Math.floor(r() * (1 + 2 * u)); m > 0 && i < CHOP_N[b]; m--, i++) {
          const l = (4 + 11 * u) * (.45 + .8 * r()), yy = y + (r() - .5) * .8, st = Math.floor(r() * 3);
          const th = 1.2 + .7 * (yy - CHOP_Y[0]) / (CHOP_Y[3] - CHOP_Y[0]);
          tmp.push({x: x + l, y: yy, l, th, b, p: dark ? 3 + DK[b][st] : st});
          x += 2 * l + (1 + 8 * u) * (.3 + 1.4 * r());
        }
      }
    }
    tmp.sort((p, q) => p.p - q.p || p.b - q.b || p.x - q.x);
    const o = {x: new Float32Array(n), y: new Float32Array(n), l: new Float32Array(n), iy: new Int32Array(n), il: new Int32Array(n),
      iu: new Int32Array(n), id: new Int32Array(n), b: new Uint8Array(n), o: new Int32Array(7)};
    for (let i = 0; i < n; i++) {
      const e = tmp[i];
      o.x[i] = e.x; o.y[i] = e.y; o.l[i] = e.l; o.b[i] = e.b;
      o.iy[i] = Math.round(e.y * CHQ); o.il[i] = Math.round(e.l * CHQ); o.iu[i] = Math.round((e.y - e.th * 2) * CHQ); o.id[i] = Math.round((e.y + e.th * .6) * CHQ);
      o.o[e.p + 1] = i + 1;
    }
    for (let p = 1; p < 7; p++) if (o.o[p] < o.o[p - 1]) o.o[p] = o.o[p - 1];
    return o;
  })();
  const CHOP_A = [.21, .315, .42, .2, .33, .46];       // each pass's alpha: light, then dark, by strength
  const CHOP_OFF = new Float64Array(3);                 // each band's drift this frame (world px)
  let chopMx = 680, chopMw = 0;                         // the moon's path this frame: x, and its strength
  // one pass's strokes into the current path: every copy in view (lv < 0), or the light strokes under the moon's path
  // (the copy nearest it) whose strength there, their own less one beyond .55 and two beyond .85 of the path's half
  // width, is lv
  function chopPath(c, p, lv) {
    const C = CHOP, X = C.x, vx0 = VR.x0, vx1 = VR.x1, vy0 = VR.y0 - 3, vy1 = VR.y1 + 3, mx = chopMx;
    for (let i = C.o[p], e = C.o[p + 1]; i < e; i++) {
      const y = C.y[i]; if (y < vy0 || y > vy1) continue;
      const l = C.l[i], base = X[i] + CHOP_OFF[C.b[i]];
      let xc, xe;
      if (lv < 0) { xc = base - W * Math.floor((base + l - vx0) / W); xe = vx1 + l; }
      else {
        const hw = 4 + .3 * (y - HZ);
        let dx = base - mx; dx -= W * Math.round(dx / W);
        const ad = dx < 0 ? -dx : dx;
        if (ad > hw || p - (ad > .85 * hw ? 2 : ad > .55 * hw ? 1 : 0) !== lv) continue;
        xc = mx + dx; if (xc + l < vx0 || xc - l > vx1) continue;
        xe = xc;
      }
      const iy = C.iy[i], il = C.il[i], iu = C.iu[i], id = C.id[i];
      for (; xc <= xe; xc += W) {
        const ix = xc * CHQ | 0;
        c.moveTo(ix - il, iy); c.quadraticCurveTo(ix, iu, ix + il, iy); c.quadraticCurveTo(ix, id, ix - il, iy);
      }
    }
  }
  function drawChop(c, P, tm) {
    const z = VR.k / Math.max(.01, deviceScale()), k = 1 - sst(1.3, 2.2, z);
    if (k <= .01 || VR.y1 < CHOP_Y[0] - 3 || VR.y0 > CHOP_Y[3] + 3 || VR.x1 < 0 || VR.x0 > W) return;
    const pc = colours(P), ga = c.globalAlpha, wind = clamp(num(P.wind, .5), 0, 1), nt = clamp(num(P.night, 0), 0, 1);
    for (let b = 0; b < 3; b++) CHOP_OFF[b] = fr(tm * (1.2 + (CHOP_Y[b] + 30 - HZ) * .045) * (.5 + wind) / W) * W;
    // the moon's path (as moon() places it): its x, and how much of it shows (the disc's alpha and how far it is up)
    const m = S.moon;
    chopMw = 0;
    if (nt > 0 && m && m.a > 0) {
      if (!moonQ) moonGeo();
      chopMx = num(m.x, mX); chopMw = clamp(m.a, 0, 1) * clamp((HZ + mR - num(m.y, mY0)) / (2 * mR), 0, 1);
    }
    c.save(); c.scale(1 / CHQ, 1 / CHQ);
    const kd = ga * k * (1 - nt);
    if (kd > .004) for (let p = 0; p < 6; p++) {
      const a = kd * CHOP_A[p] * (.8 + .2 * Math.sin(tm * .6 + p * 2.1));
      if (a > .004) { c.globalAlpha = a; c.fillStyle = p < 3 ? pc.chopL : pc.chopD; c.beginPath(); chopPath(c, p, -1); c.fill(); }
    }
    // moonlit chop: the light strokes under the path, each at its strength there (three fills)
    const am = ga * k * nt * chopMw;
    if (am > .004) {
      c.fillStyle = pc.chopM;
      for (let lv = 0; lv < 3; lv++) {
        c.globalAlpha = am * CHOP_A[lv] * 1.15 * (.85 + .15 * Math.sin(tm * .9 + lv * 1.9)); c.beginPath();
        for (let p = lv; p < 3; p++) chopPath(c, p, lv);
        c.fill();
      }
    }
    c.restore();
    c.globalAlpha = ga;
  }
  // the 2D sea without its surf (gl-sky-sea.js paints it under its fades), and with it
  function seaBody(c, P, t) {
    seaStrip(c, P);
    visRect(c);
    if (VR.y1 < HZ || VR.y0 > SEA_Y1) return;
    const tm = mclock(t);
    drawChop(c, P, tm);
    drawWaves(c, P, tm);
    drawRipples(c, P, tm);
  }
  function sea2D(c, P, t) { seaBody(c, P, t); surf(c, P, t); }

  /* ---------------- surf, swash and wet sand (both painters) ---------------- */
  // art-spec 1.5 and 3.8, placed by GEO.SURF, GEO.BAR and GEO.POINT: the beach break (three lines arriving in sets
  // every 10.5 s and advancing from y0 to y1, each a broken run of tapered foam dashes over a darker wave face, fullest
  // where the set envelope peaks), the foam they leave behind, the swash running up to swash1 and back with wet glossy
  // sand behind it, the bar's broken crests and the point's waterline with spray at the boulders, all lit with the key
  // light's foam colour. Only what is in view is drawn, sampled finer when zoomed.
  const swashY = (x, ph) => { const G = GEO.SURF; return (G.swash0 + G.swash1) / 2 + (G.swash1 - G.swash0) * .46 * Math.sin(ph - x * .0042) + .8 * Math.sin(x * .021 + 1.3) + .45 * Math.sin(x * .057 + ph * .3); };
  const SURF = {q: -1, foam: '', bar: '', face: '', faceBar: '', wet: '', sheen: '', P: null};
  function surfColours(L, P) {
    if (SURF.q === L.mix && SURF.P === P) return SURF;
    SURF.q = L.mix; SURF.P = P; SURF.foam = L.whitecap; SURF.bar = mixHex(L.whitecap, '#f4f2ea', .5);
    SURF.face = toneOf('#6fa3a0', .7); SURF.faceBar = toneOf('#6fa3a0', .8); SURF.wet = toneOf('wetSand', .85);
    // at night the toned wet sand would take the warm key's amber; there it is the state's own sand with N12's blue
    // cast (halfway to the night tint), 15% darker than dry sand (no change before the night blend starts)
    const nt = clamp(num(P.night, 0), 0, 1);
    if (nt > 0) SURF.wet = mixHex(SURF.wet, mixHex(mixHex(P.sand, P.tint, .5), '#000000', .15), nt);
    SURF.sheen = hexOr(P.horizon, P.skyLow);
    return SURF;
  }
  // Allocation (perf PF11): V8 boxes a double each time one crosses a call it has not inlined, a canvas call included.
  // So the surf hands its paths to the canvas as integers on a grid of 1/SQ world px (the context is scaled by 1/SQ
  // for it: `v * SQ | 0`), samples the swash once per world px per frame into SWY (read, interpolated, by every loop
  // that follows the swash), hashes with ihi (an integer; times IH it is ih's value to within 1e-9) and keeps its
  // inner-loop math inline. At play zoom the foam dots behind the breakers are one cached strip per seed.
  const SQ = 64, IH = 1 / 1073741824;
  function ihi(x, y) { let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return (h ^ (h >>> 16)) >>> 2; }
  const SWY = new Float64Array(1600), SWX = {i0: 0, n1: 0};
  // GEO's numbers for the surf, read on first use (nobody changes GEO at run time, contracts A.3). Read from GEO every
  // frame they cost a deopt loop: GEO.POINT's map gets deprecated by field generalizations in objects elsewhere that
  // share its map tree, is never migrated, and each optimized surf deopted at its first GEO.POINT read.
  let geoQ = false, gY0 = 471, gY1 = 484, gSw0 = 480, gSw1 = 490, gWet = 497, gPer = 10.5;
  let gBx0 = 0, gBx1 = 0, gBy0 = 0, gBy1 = 0, gPx0 = 0, gPx1 = 0, gPw = 0;
  function surfGeo() {
    const G = GEO.SURF, B = GEO.BAR, P = GEO.POINT;
    gY0 = G.y0; gY1 = G.y1; gSw0 = G.swash0; gSw1 = G.swash1; gWet = G.wet; gPer = num(G.period, 10.5);
    gBx0 = B.x0; gBx1 = B.x1; gBy0 = B.y0; gBy1 = B.y1; gPx0 = P.x0; gPx1 = P.x1; gPw = P.water; geoQ = true;
  }
  function swashFill(x0, x1, ph) {      // swashY(x, ph) at the integers x0 - 48 .. x1 + 48
    const m = (gSw0 + gSw1) / 2, a = (gSw1 - gSw0) * .46, i0 = Math.floor(x0) - 48;
    const n = Math.min(SWY.length, Math.ceil(x1) + 49 - i0);
    SWX.i0 = i0; SWX.n1 = n - 1;
    for (let i = 0; i < n; i++) { const x = i0 + i; SWY[i] = m + a * Math.sin(ph - x * .0042) + .8 * Math.sin(x * .021 + 1.3) + .45 * Math.sin(x * .057 + ph * .3); }
  }
  // A broken row of foam along a centre line (RY: the swash plus yb when sw, else a wobbling line at yb): tapered
  // dashes lo..hi long in cells of cw, each grown or shrunk by its hash against the set's strength there (so none
  // pops), w at most wide; one path (on the 1/SQ grid), filled by the caller.
  const RY = {yb: 0, amp: 0, sd: 0, tm: 0, sw: false};
  const YS = new Float32Array(200), HS = new Float32Array(200);
  function foamRow(c, x0, x1, cw, lo, hi, w, on, seed, setPh, step, xcut) {
    const c0 = Math.floor(x0 / cw) - Math.ceil(hi / cw) - 1, c1 = Math.ceil(x1 / cw);
    const sw = RY.sw, yb = RY.yb, amp = RY.amp, sd = RY.sd, tm = RY.tm, i0 = SWX.i0, u1 = SWX.n1 - 1;
    for (let ci = c0; ci <= c1; ci++) {
      const h1 = ihi(ci, seed) * IH, h2 = ihi(ci, seed + 1) * IH, xs = (ci + ihi(ci, seed + 2) * IH * .7) * cw, len = lo + (hi - lo) * h1 * h1, xe = xs + len;
      if (xe < x0 || xs > x1 || xe > xcut) continue;
      const e = .5 + .5 * Math.sin(TAU * (setPh + xs * .002)), gs = (on * (.3 + .7 * e) - h2) * 5, g = gs < 0 ? 0 : gs > 1 ? 1 : gs;
      if (g <= .05) continue;
      const ww = .5 * w * (.6 + .8 * e) * g, n = Math.min(199, Math.max(2, Math.ceil(len / step)));
      for (let j = 0; j <= n; j++) {
        const s = j / n, x = xs + len * s;
        let y;
        if (sw) { let u = x - i0; u = u < 0 ? 0 : u > u1 ? u1 : u; const k = u | 0; y = SWY[k] + (SWY[k + 1] - SWY[k]) * (u - k) + yb; }
        else y = yb + amp * (1.4 * Math.sin(x * .011 + sd * 2.1 + tm * .21) + .9 * Math.sin(x * .031 + sd * 1.3 - tm * .33)) + .4 * Math.sin(x * .21 + sd + tm * .9) + .22 * Math.sin(x * .53 + sd * 3 - tm * 1.3);
        const hh = ww * Math.pow(Math.sin(Math.PI * s), .55) * (1 + .4 * Math.sin(x * .37 + seed) * Math.sin(x * .13 + ci));
        YS[j] = y; HS[j] = hh;
        if (j) c.lineTo(x * SQ | 0, (y - hh) * SQ | 0); else c.moveTo(x * SQ | 0, (y - hh) * SQ | 0);
      }
      for (let j = n; j >= 0; j--) c.lineTo((xs + len * j / n) * SQ | 0, (YS[j] + HS[j] * .8) * SQ | 0);
      c.closePath();
    }
  }
  // The foam the breakers leave behind: dots on a hashed grid (cells 7 x 2.2 from y 476 to 484, on with p .3, radius
  // .35-.8) for each of the 8 seeds the sets cycle through. DOTS[k]: x, y, r per dot, built once per seed. At play
  // zoom they are drawn from a cached strip (DOT_DRAW), else live (dotsLive, on the grid). The strip is one family,
  // 'surfdots', keyed by light state and holding the seed in dotK: when the seed changes (once a set period) the
  // family is freed, so the cache holds one strip per light state in use (a family per seed held up to 5 MB at DPR 2).
  const DOTS = [], DOT_X0 = -16, DOT_W = W + 32, DOT_Y0 = 472, DOT_H = 16, DOT_O = {res: 1};
  let dotK = -1;
  function dotList(k) {
    if (DOTS[k]) return DOTS[k];
    const seed = 9 + k * 11, cw = 7, rh = 2.2, p = .3, r0 = .35, r1 = .8, out = [];
    const c0 = Math.floor(DOT_X0 / cw) - 1, c1 = Math.ceil((DOT_X0 + DOT_W) / cw);
    for (let row = 0, y = 476; y <= 484; row++, y += rh) {
      for (let ci = c0; ci <= c1; ci++) {
        const h = ih(ci, seed + row); if (h > p) continue;
        out.push((ci + ih(ci + 31, seed + row)) * cw, y + (ih(ci, seed + row + 77) - .5) * rh, r0 + (r1 - r0) * (h / p));
      }
    }
    return (DOTS[k] = new Float32Array(out));
  }
  function dotsLive(c, k, x0, x1) {
    const D = dotList(k);
    for (let i = 0; i < D.length; i += 3) {
      const x = D[i]; if (x < x0 - 2 || x > x1 + 2) continue;
      const y = D[i + 1] * SQ | 0, r = D[i + 2];
      c.moveTo((x + r * 1.6) * SQ | 0, y); c.ellipse(x * SQ | 0, y, r * 1.6 * SQ | 0, r * SQ | 0, 0, 0, TAU);
    }
  }
  const DOT_DRAW = (g, w, h, st) => {
    const D = dotList(dotK < 0 ? 0 : dotK), sx = w / DOT_W, sy = h / DOT_H;
    g.setTransform(sx, 0, 0, sy, -DOT_X0 * sx, -DOT_Y0 * sy);
    g.fillStyle = LIGHT[Math.max(0, Math.min(LIGHT.length - 1, st | 0))].whitecap; g.beginPath();
    for (let i = 0; i < D.length; i += 3) { const x = D[i], y = D[i + 1], r = D[i + 2]; g.moveTo(x + r * 1.6, y); g.ellipse(x, y, r * 1.6, r, 0, 0, TAU); }
    g.fill();
  };
  function surf(c, P, t) {
    if (!geoQ) surfGeo();
    const SETP = gPer;
    visRect(c);
    if (VR.y1 < gBy0 - 4 || VR.y0 > gWet + 2 || VR.x1 < -16 || VR.x0 > W + 16) return;
    const L = light(), sc = surfColours(L, P), tm = mclock(t), ph = TAU * tm / SETP, ga = c.globalAlpha, foam = sc.foam;
    const z = VR.k / Math.max(.01, deviceScale()), step = clamp(6 / z, 1.5, 8), x0 = Math.max(-16, VR.x0 - 4), x1 = Math.min(W + 16, VR.x1 + 4);
    const beach = VR.y1 >= gY0 - 4 && VR.y0 <= gWet + 2;
    swashFill(x0, x1, ph);
    const i0 = SWX.i0;
    c.save(); c.scale(1 / SQ, 1 / SQ);
    if (beach) {
      // the beach break: three lines, the wave face first, then its broken foam
      RY.sw = false; RY.tm = tm;
      for (let i = 0; i < 3; i++) {
        const v = tm / SETP + i / 3, u = fr(v), cyc = Math.floor(v), a = Math.pow(Math.sin(Math.PI * u), .8), yb = gY0 + u * (gY1 - gY0);
        if (a < .04) continue;
        const seed = 101 + i * 37 + cyc * 13, xcut = yb < 476 ? gPx0 - 10 : 1e9, setPh = tm / SETP + i * .29;
        RY.yb = yb + 1.6; RY.amp = .55 + .25 * u; RY.sd = i * 2.1 + cyc * .7;
        c.globalAlpha = ga * a * .4; c.fillStyle = sc.face; c.beginPath();
        foamRow(c, x0, x1, 30, 14, 48, 2.8, .95, seed, setPh, step, xcut); c.fill();
        RY.yb = yb;
        c.globalAlpha = ga * a * .85; c.fillStyle = foam; c.beginPath();
        foamRow(c, x0, x1, 22, 6, 40, 1.3 + 1.3 * u, .9, seed, setPh, step, xcut); c.fill();
      }
      // the foam left behind the breakers, drifting in (the strip is drawn in world units, outside the grid)
      const dk = Math.floor(tm / SETP) & 7;
      if (z < 1.05) {
        const dr = Math.min(2, Math.max(.5, Math.ceil(deviceScale() * 4) / 4));   // as the clouds': down only past 30%
        if (dr > DOT_O.res || dr < DOT_O.res * .7) DOT_O.res = dr;
        if (dk !== dotK) { if (dotK >= 0) Art.cache.invalidate('surfdots'); dotK = dk; }
        c.restore(); c.globalAlpha = ga * .3;
        Art.cache.crossfade(c, 'surfdots', LA + LF, DOT_X0, DOT_Y0, DOT_W, DOT_H, DOT_DRAW, DOT_O);
        c.globalAlpha = ga; c.save(); c.scale(1 / SQ, 1 / SQ);
      } else { c.globalAlpha = ga * .3; c.fillStyle = foam; c.beginPath(); dotsLive(c, dk, x0, x1); c.fill(); }
      // wet sand behind the retreating swash, with a sky sheen just below its edge (outlines every s15 px)
      const s15 = Math.max(1, Math.round(step * 1.5)) | 0, xa = Math.floor(x0) | 0;
      let xb = xa;
      c.globalAlpha = ga; c.fillStyle = sc.wet; c.beginPath(); c.moveTo(xa * SQ, gWet * SQ | 0);
      for (let x = xa; x <= x1 + s15; x += s15) { c.lineTo(x * SQ, (SWY[x - i0] + 1) * SQ | 0); xb = x; }
      c.lineTo(xb * SQ, gWet * SQ | 0); c.closePath(); c.fill();
      RY.sw = true; RY.yb = 2.2;
      c.globalAlpha = ga * .38; c.fillStyle = sc.sheen; c.beginPath();
      foamRow(c, x0, x1, 26, 10, 44, 1.5, .8, 401, tm / SETP, step, 1e9); c.fill();
      // the thin sheet of the swash, and its lace of foam on the leading edge (brightest as it runs up)
      const run = Math.cos(ph);
      c.globalAlpha = ga * .3; c.fillStyle = foam; c.beginPath(); c.moveTo(xa * SQ, (SWY[xa - i0] - 2.9) * SQ | 0);
      for (let x = xa + s15; x <= xb; x += s15) c.lineTo(x * SQ, (SWY[x - i0] - 2.9) * SQ | 0);
      for (let x = xb; x >= xa; x -= s15) c.lineTo(x * SQ, (SWY[x - i0] + .2) * SQ | 0);
      c.closePath(); c.fill();
      c.globalAlpha = ga * (.5 + .35 * Math.max(0, run)); c.beginPath();
      RY.yb = 0;
      foamRow(c, x0, x1, 9, 3, 11, 1, .85, 433, tm / SETP, step, 1e9);
      for (let k = Math.floor(x0 / 3.5); k * 3.5 <= x1; k++) {
        const h = ihi(k, 811) * IH; if (h > .6) continue;
        const u = k * 3.5 - i0, ku = u | 0, r = .35 + .35 * h;
        const y = (SWY[ku] + (SWY[ku + 1] - SWY[ku]) * (u - ku) - .6 - 1.8 * ihi(k, 812) * IH) * SQ | 0;
        c.moveTo((k * 3.5 + r * 1.5) * SQ | 0, y); c.ellipse(k * 224, y, r * 1.5 * SQ | 0, r * SQ | 0, 0, 0, TAU);
      }
      c.fill();
    }
    // the bar at the harbor mouth: short broken crests over blue-green faces, arriving with the sets
    if (VR.x1 >= gBx0 && VR.y1 >= gBy0 - 2 && VR.y0 <= gBy1 + 4) {
      RY.sw = false; RY.amp = .25; RY.tm = tm;
      for (let pass = 0; pass < 2; pass++) {
        c.fillStyle = pass ? sc.bar : sc.faceBar; c.globalAlpha = ga * (pass ? .85 : .45); c.beginPath();
        for (let i = 0; i < 3; i++) {
          const v = tm / SETP + .45 + i / 3, u = fr(v), cyc = Math.floor(v), a = Math.sin(Math.PI * u);
          if (a < .08) continue;
          RY.yb = gBy0 + 2 + u * (gBy1 - gBy0 - 2) + (pass ? 0 : 1.1); RY.sd = i * 1.7 + cyc;
          foamRow(c, Math.max(gBx0, x0), Math.min(gBx1 + 4, x1), 9, 3, 14, (pass ? .9 : 1.9) * (.5 + .5 * a), .9, 601 + i * 19 + cyc * 7, v + .2, step, gBx1 + 6);
        }
        c.fill();
      }
    }
    // the point's waterline, and spray where the sets break on its boulders
    if (VR.x1 >= gPx0 && VR.y1 >= gPw - 4 && VR.y0 <= gPw + 3) {
      RY.sw = false; RY.yb = gPw + .6; RY.amp = .3; RY.sd = 5.3; RY.tm = tm;
      c.globalAlpha = ga * .5; c.fillStyle = foam; c.beginPath();
      foamRow(c, Math.max(gPx0, x0), Math.min(gPx1 + 4, x1), 14, 5, 22, 1, .9, 701, tm / SETP + .2, step, gPx1 + 6);
      for (let k = 0; k < 7; k++) {
        const bx = gPx0 + 22 + k * 37 + 11 * ihi(k, 709) * IH, e = Math.sin(TAU * (tm / SETP + bx * .002 + .2));
        if (e < .35 || bx < x0 - 6 || bx > x1 + 6) continue;
        const s = (e - .35) / .65, r = .45 + .4 * s;
        for (let j = 0; j < 4; j++) {
          const x = bx + (ihi(k, 710 + j) * IH - .5) * 7, y = (gPw - s * (1 + 2.6 * ihi(k, 720 + j) * IH)) * SQ | 0;
          c.moveTo((x + r) * SQ | 0, y); c.arc(x * SQ | 0, y, r * SQ | 0, 0, TAU);
        }
      }
      c.fill();
    }
    c.restore(); c.globalAlpha = ga;
  }
  /* ---------------- the moon (N12) ---------------- */
  // GEO.MOON: it rises from the sea at x 680 (centre y0 262, clipped at the horizon), amber at first and pale gold by
  // y1 224, with its halo, a glow low in the east and its broken path on the sea. A cloud passing it hides the disc.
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
  // Each stroke of the path is broken into 1-3 dashes (at least 2 below y 300) whose lengths and gaps are hashed and
  // scaled to the stroke's extent: MDASH[i * 12] the count, [+1] the brightness level, [+2..+7] start and end of each
  // dash as fractions of the stroke, [+8..+10] each dash's rise or fall in units of the stroke's thickness (a fleck on
  // its own wave). Levels: 0 in the dim pass (alpha .5), 1 in the bright one (.67), 2 in both (.83, still two fills);
  // neighbouring strokes never share a level.
  const MDASH = (() => {
    const a = new Float32Array(MPN * 12), y1 = BEACH - 40, q = [0, 0, 0, 0, 0];
    for (let i = 0, prev = -1; i < MPN; i++) {
      const o = i * 12, py = HZ + 2.5 + Math.pow(MPATH[i * 4], 1.5) * (y1 - 6 - HZ);
      let n = 1 + Math.floor(ih(i, 951) * 3), lv = Math.floor(ih(i, 952) * 3), tot = 0;
      if (py > 300 && n < 2) n = 2;
      if (lv === prev) lv = (lv + 1) % 3;
      prev = lv; a[o] = n; a[o + 1] = lv;
      for (let j = 0; j < 2 * n - 1; j++) { q[j] = j & 1 ? .15 + .15 * ih(i * 8 + j, 953) : .3 + .25 * ih(i * 8 + j, 954); tot += q[j]; }
      for (let j = 0, f = 0; j < 2 * n - 1; j++) { if (!(j & 1)) a[o + 2 + j] = f; f += q[j] / tot; if (!(j & 1)) a[o + 3 + j] = f; }
      for (let j = 0; j < n; j++) a[o + 8 + j] = (ih(i * 8 + j, 955) - .5) * 1.6;
    }
    return a;
  })();
  // GEO.MOON's numbers for the chop's moonlit path (drawChop), read on first use (as surfGeo)
  let moonQ = false, mX = 680, mY0 = 262, mR = 26;
  function moonGeo() { const G = GEO.MOON; mX = num(G.x, 680); mY0 = num(G.y0, 262); mR = num(G.r, 26); moonQ = true; }
  function moon(c, P, t, m) {
    if (!m || !(m.a > 0)) return;
    moonSprites();
    const G = GEO.MOON, a = clamp(m.a, 0, 1), y0 = num(G.y0, 262), x = num(m.x, num(G.x, 680)), y = num(m.y, y0), R = num(G.r, 26), HR = num(G.halo, 70), ga = c.globalAlpha;
    const k = clamp((y0 - y) / Math.max(1, y0 - num(G.y1, 224)), 0, 1), col = MOON.cols[Math.round(k * 32)], up = clamp((HZ + R - y) / (2 * R), 0, 1);
    // the glow low in the east (art-spec 2.3) and the halo
    const GR = HR * 1.72, hc = HR * 1.3, s = R / 26;
    c.globalAlpha = ga * a * (.4 + .6 * up); c.drawImage(MOON.glow, x - GR, HZ - 10 - GR, 2 * GR, 2 * GR);
    c.save(); c.beginPath(); c.rect(x - hc, y - hc, 2 * hc, HZ - (y - hc)); c.clip();
    c.globalAlpha = ga * a * up; c.drawImage(MOON.halo, x - HR, y - HR, 2 * HR, 2 * HR);
    // the disc, clipped at the horizon: amber when it rises, pale gold by y1; the 5% dark limb upper right
    c.globalAlpha = ga * a; c.fillStyle = col; c.beginPath(); c.arc(x, y, R, 0, TAU); c.fill(); c.clip();
    c.globalAlpha = ga * a * .26; c.fillStyle = '#9a7464'; c.beginPath(); c.arc(x, y, R + s, 0, TAU); c.arc(x - 1.5 * s, y + 1.5 * s, R + .4 * s, 0, TAU); c.fill('evenodd');
    c.globalAlpha = ga * a * .13; c.fillStyle = '#7a5a48'; c.beginPath();
    c.moveTo(x + 11 * s, y - 6 * s); c.ellipse(x + 4 * s, y - 6 * s, 7 * s, 5 * s, .5, 0, TAU); c.moveTo(x + s, y + 6 * s); c.ellipse(x - 5 * s, y + 6 * s, 6 * s, 4.5 * s, -.3, 0, TAU);
    c.moveTo(x + 12 * s, y + 8 * s); c.ellipse(x + 8 * s, y + 8 * s, 4 * s, 3.4 * s, 0, 0, TAU); c.moveTo(x - 5.5 * s, y - 4 * s); c.ellipse(x - 9 * s, y - 4 * s, 3.5 * s, 3 * s, .2, 0, TAU);
    c.fill();
    c.restore();
    c.globalAlpha = ga;
    cloudsOver(c, x, y, R, t, MOON.halo, a * up, HR);
    // the broken path on the sea: a soft column, then glints widening toward the beach and shimmering
    const tt = mclock(t), y1 = BEACH - 40;
    c.globalAlpha = ga * a * up * .2; c.drawImage(MOON.column, x - 20, HZ + 1, 40, y1 - HZ);
    c.fillStyle = MOON.cols[Math.round((.5 + .5 * k) * 32)];
    const sh = a * up * (1 + .06 * Math.sin(tt * 1.3));   // the whole path breathes; its levels keep apart
    c.save(); c.scale(1 / SQ, 1 / SQ);                        // integer path coordinates, as the surf's (PF11)
    for (let g = 0; g < 2; g++) {
      c.globalAlpha = ga * sh * (g ? .67 : .5);
      c.beginPath();
      for (let i = 0; i < MPN; i++) {
        const o = i * 12, lv = MDASH[o + 1];
        if (lv !== 2 && lv !== g) continue;
        const u = MPATH[i * 4], py = HZ + 2.5 + Math.pow(u, 1.5) * (y1 - 6 - HZ), d = py - HZ;
        const px = x + MPATH[i * 4 + 1] * (1.5 + d * .06) + Math.sin(tt * .9 + MPATH[i * 4 + 3]) * (.6 + d * .012);
        const l = (3.5 + d * .17) * MPATH[i * 4 + 2], th = .55 + d * .011, x0 = px - l;
        for (let j = 0, n = MDASH[o]; j < n; j++) {     // a short fleck is thinner than a long one
          const fa = MDASH[o + 2 + 2 * j], fb = MDASH[o + 3 + 2 * j], xa = x0 + 2 * l * fa, xb = x0 + 2 * l * fb, xm = (xa + xb) / 2;
          const tj = th * (.6 + .4 * Math.min(1, (fb - fa) * 2.5)), yj = py + MDASH[o + 8 + j] * th;
          const ia = xa * SQ | 0, ib = xb * SQ | 0, im = xm * SQ | 0, iy = yj * SQ | 0;
          c.moveTo(ia, iy); c.quadraticCurveTo(im, (yj - tj * 2) * SQ | 0, ib, iy); c.quadraticCurveTo(im, (yj + tj) * SQ | 0, ia, iy);
        }
      }
      c.fill();
    }
    c.restore();
    c.globalAlpha = ga;
  }

  /* ---------------- birds (art-spec 1.6) ---------------- */
  // Three common terns (R1-R2) that now and then dive into the sea with a small splash, two laughing gulls, a herring
  // gull, a line of four cormorants low over the water every 50 s (the gulls and one tern keep away while it passes)
  // and five sanderlings at the swash: never more than 12 on screen, and none at night. Paths, one fill per colour.
  const BIRDS = (() => {
    const r = Art.rng(3301), out = [];
    const add = (sp, n, y0, y1, s0, s1, v0, v1) => { for (let i = 0; i < n; i++) out.push({sp, i, x0: r() * (W + 240), y: y0 + (y1 - y0) * r(), s: s0 + (s1 - s0) * r(), v: (v0 + (v1 - v0) * r()) * (r() < .7 ? 1 : -1), ph: r() * TAU, f: 2.6 + r() * .8,
      dp: 17 + 9 * r(), d0: r() * 30, sea: 268 + 32 * r()}); };
    add(0, 3, 196, 236, 6, 9, 24, 40);      // common terns
    add(1, 2, 90, 210, 8, 12, 20, 32);      // laughing gulls
    add(2, 1, 60, 150, 12, 16, 22, 30);     // a herring gull
    return out;
  })();
  const DIVE = 2.8;                     // a tern's dive: .7 s down, .3 s under, 1.8 s back up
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
  const BP = {x: 0, y: 0, fl: 0, vis: 1, dv: -1};
  function birdAt(b, tm) {              // where a bird is (BP), its wing beat, and for a tern where it is in a dive
    const fl = Math.sin(tm * b.f * TAU * (b.sp ? .55 : 1) + b.ph);
    BP.x = birdPos(b, tm); BP.y = b.y + Math.sin(tm * .5 + b.ph) * 5; BP.fl = fl; BP.vis = 1; BP.dv = -1;
    if (b.sp === 0) {
      const u = fr((tm + b.d0) / b.dp) * b.dp;
      if (u < DIVE) {
        BP.dv = u;
        if (u < .7) { const k = u / .7; BP.y += (b.sea - BP.y) * k * k; BP.fl = -.9; }
        else if (u < 1) { BP.y = b.sea; BP.vis = 0; }
        else { const k = sst(1, DIVE, u); BP.y = b.sea + (BP.y - b.sea) * k; BP.fl = Math.sin(tm * b.f * 1.4 * TAU + b.ph); }
      }
    }
    return BP;
  }
  function extras(c, P, t) {
    const q = mixQ(), tm = mclock(t);
    const day = 1 - sst(2.1, 2.5, q);              // none at night
    if (day <= 0) return;
    const ga = c.globalAlpha;
    // the cormorants' pass: every 50 s, entering 2 s into the cycle at 48 px/s
    const sp50 = fr(tm / 50) * 50, cx0 = -140 + (sp50 - 2) * 48, away = sst(0, 2, sp50) * (1 - sst(31.5, 33.5, sp50));
    for (let sp = 0; sp < 3; sp++) {           // terns, laughing gulls, herring gulls; lit by the key light
      const on = sp === 0 ? 1 - sst(1.5, 2, q) : 1;
      if (on <= 0) continue;
      c.fillStyle = sp === 0 ? toneOf('#f2f1ec', .8) : sp === 1 ? toneOf('#6e7178', .75) : toneOf('#a9aeb4', .8);
      for (let pass = 0; pass < 2; pass++) {
        if (pass) c.fillStyle = '#1b1b1d';
        for (let h = 0; h < 2; h++) {          // the birds that keep away from the cormorants, then the rest
          const al = h ? 1 - away : 1;
          if (al <= .01) continue;
          c.globalAlpha = ga * day * on * al; c.beginPath();
          for (const b of BIRDS) {
            if (b.sp !== sp || (sp === 1 || (sp === 0 && b.i === 0) ? 1 : 0) !== h) continue;
            const bp = birdAt(b, tm); if (!bp.vis) continue;
            if (!pass) wing(c, bp.x, bp.y, b.s, bp.fl, b.v > 0 ? 1 : -1);
            else if (sp === 0) { const d = b.v > 0 ? 1 : -1; c.moveTo(bp.x + d * b.s * .2, bp.y - b.s * .01); c.arc(bp.x + d * b.s * .14, bp.y - b.s * .01, b.s * .06, 0, TAU); }
            else tips(c, bp.x, bp.y, b.s, bp.fl);
          }
          c.fill();
        }
      }
      if (sp === 0 && on > 0) {                // a tern's splash: a 4 px burst of white water
        c.globalAlpha = ga * day * on; c.fillStyle = '#f7f5ec'; c.beginPath();
        for (const b of BIRDS) {
          if (b.sp !== 0) continue;
          const bp = birdAt(b, tm); if (bp.dv < .68 || bp.dv > 1.5) continue;
          const k = (bp.dv - .68) / .82, h = 4 * Math.sin(Math.PI * Math.min(1, k * 1.6)), x = bp.x, y = b.sea;
          c.moveTo(x - 1.6, y); c.quadraticCurveTo(x - .5, y - h * .7, x, y - h); c.quadraticCurveTo(x + .5, y - h * .7, x + 1.6, y); c.closePath();
          c.moveTo(x - 2.4 * k - .8 + .7, y - h * .45); c.arc(x - 2.4 * k - .8, y - h * .45, .7, 0, TAU);
          c.moveTo(x + 2.4 * k + .8 + .7, y - h * .5); c.arc(x + 2.4 * k + .8, y - h * .5, .7, 0, TAU);
          c.moveTo(x + 2.6, y + .3); c.ellipse(x, y + .3, 2.6, .6, 0, 0, TAU);
        }
        c.fill();
      }
    }
    // the cormorants: a dark line low over the water
    if (cx0 > -140 && cx0 < W + 140) {
      c.globalAlpha = ga * day; c.fillStyle = toneOf('#22262a', .5); c.beginPath();
      for (let i = 0; i < 4; i++) {
        const x = cx0 - i * 17 - (i & 1) * 4, y = 272 + i * 1.6 + Math.sin(tm * .7 + i) * 1.2, fl = Math.sin(tm * 5.2 * TAU / 2 + i * 1.3), s = 7.5;
        wing(c, x, y, s, fl * .7, 1); c.moveTo(x + s * .45, y - .2); c.ellipse(x + s * .3, y - .2, s * .2, s * .045, -.08, 0, TAU);
      }
      c.fill();
    }
    // sanderlings running with the swash
    const ph = TAU * tm / num(GEO.SURF.period, 10.5), sx = 300 + 140 * Math.sin(tm * .011);
    c.globalAlpha = ga * day * .95; c.fillStyle = toneOf('#e9e6dc', .8); c.beginPath();
    for (let i = 0; i < 5; i++) { const x = sx + i * 7.5 + (i * 37 % 5), y = swashY(x, ph) + 2.6 + (i & 1) * .8; c.moveTo(x + 1.1, y); c.ellipse(x, y, 1.1, .75, 0, 0, TAU); }
    c.fill();
    c.globalAlpha = ga;
  }

  /* ---------------- quarter-resolution atmosphere: fog and fire glow (R8) ---------------- */
  // A buffer at a quarter of the device resolution over the part of a world rect that is in view; soft blobs are
  // painted into it through a pre-made unit gradient and the buffer is drawn over the frame, smoothed.
  const mkAtm = () => ({cv: null, g: null, cw: 0, ch: 0, white: null, fire: null, x0: 0, y0: 0, qw: 0, qh: 0, kx: 1, ky: 1});
  const ATM = mkAtm(), FOGA = mkAtm();
  let AB = ATM;                         // the buffer atmBlob paints into
  const AR = {x0: 0, y0: 0, qw: 0, qh: 0, kx: 1, ky: 1};
  function atmRect(bx0, by0, bx1, by1) {         // the part of the world rect in view (VR), as a buffer would hold it
    const x0 = Math.max(bx0, VR.x0, 0), x1 = Math.min(bx1, VR.x1, W), y0 = Math.max(by0, VR.y0), y1 = Math.min(by1, VR.y1, HW_Y);
    if (x1 - x0 < 1 || y1 - y0 < 1) return false;
    AR.kx = AR.ky = VR.k / 4; AR.x0 = x0; AR.y0 = y0; AR.qw = Math.ceil((x1 - x0) * AR.kx) + 2; AR.qh = Math.ceil((y1 - y0) * AR.ky) + 2;
    return true;
  }
  function atmUse(A) {                           // buffer A takes that rect, cleared, and atmBlob paints into it
    const qw = AR.qw, qh = AR.qh;
    if (!A.cv || qw > A.cw || qh > A.ch) {
      if (!A.cv) A.cv = document.createElement('canvas');
      A.cw = Math.max(A.cw, qw + 31 & ~31); A.ch = Math.max(A.ch, qh + 31 & ~31); A.cv.width = A.cw; A.cv.height = A.ch;
      A.g = A.cv.getContext('2d');
      A.white = A.g.createRadialGradient(0, 0, 0, 0, 0, 1);
      A.white.addColorStop(0, 'rgba(255,255,255,1)'); A.white.addColorStop(.45, 'rgba(255,255,255,.62)'); A.white.addColorStop(.75, 'rgba(255,255,255,.22)'); A.white.addColorStop(1, 'rgba(255,255,255,0)');
      A.fire = A.g.createRadialGradient(0, 0, 0, 0, 0, 1);
      A.fire.addColorStop(0, 'rgba(255,170,80,1)'); A.fire.addColorStop(.35, 'rgba(255,140,50,.6)'); A.fire.addColorStop(.7, 'rgba(240,96,44,.2)'); A.fire.addColorStop(1, 'rgba(240,90,30,0)');
    }
    const g = A.g;
    g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1; g.clearRect(0, 0, qw, qh);
    A.x0 = AR.x0; A.y0 = AR.y0; A.qw = qw; A.qh = qh; A.kx = AR.kx; A.ky = AR.ky; AB = A;
  }
  function atmBlob(fill, x, y, rx, ry, a) {      // a soft ellipse through the pre-made unit gradient
    const A = AB, g = A.g; g.globalAlpha = a; g.fillStyle = fill;
    g.setTransform(A.kx * rx, 0, 0, A.ky * ry, (x - A.x0) * A.kx, (y - A.y0) * A.ky); g.fillRect(-1, -1, 2, 2);
  }
  function atmEnd(A, c, op, a) {
    const sm = c.imageSmoothingEnabled, gco = c.globalCompositeOperation, ga = c.globalAlpha;
    c.imageSmoothingEnabled = true; c.globalCompositeOperation = op; c.globalAlpha = ga * a;
    c.drawImage(A.cv, 0, 0, A.qw, A.qh, A.x0, A.y0, A.qw / A.kx, A.qh / A.ky);
    c.imageSmoothingEnabled = sm; c.globalCompositeOperation = gco; c.globalAlpha = ga;
  }
  // Sea mist (S.fog, art-spec 3.6): a veil densest over the horizon (rising about 15 px above it, so the line goes
  // soft) and thinning toward the shore, with banks drifting right with the wind, low and faint on the near water; the
  // horizon colour whitened by day, lifted at dusk. Repainted at most 15 times a second while the view holds still.
  const FOGB = (() => {
    const r = Art.rng(1606), o = [];
    for (let i = 0; i < 8; i++) o.push({y: HZ + 4 + i * 9 + r() * 6, rx: 260 + r() * 280, ry: 10 + i * 1.8 + r() * 6, x0: r() * 2000, v: 5 + r() * 9, a: .45 + r() * .3});
    for (let i = 0; i < 3; i++) o.push({y: 330 + i * 45 + r() * 12, rx: 300 + r() * 260, ry: 18 + r() * 10, x0: r() * 2000, v: 6 + r() * 8, a: .25 + r() * .15});
    return o;
  })();
  const FOGS = {t: -1e9, P: null};
  function fog(c, P, t) {
    const k = clamp(num(S.fog, 0), 0, 1);
    if (k < .01) return;
    visRect(c);
    if (!atmRect(-40, HZ - 40, W + 40, BEACH + 20)) return;
    const A = FOGA, a = Math.min(1, 1.6 * k);
    if (A.cv && FOGS.P === P && Math.abs(t - FOGS.t) < 1 / 15 && AR.x0 === A.x0 && AR.y0 === A.y0 && AR.qw === A.qw && AR.qh === A.qh && AR.kx === A.kx) { atmEnd(A, c, 'source-over', a); return; }
    atmUse(A); FOGS.P = P; FOGS.t = t;
    const tm = mclock(t);
    atmBlob(A.white, W / 2, HZ + 16, 1500, 50, 1);
    atmBlob(A.white, W / 2, HZ - 2, 1500, 20, .7);
    atmBlob(A.white, W / 2, 380, 1500, 110, .3);
    for (const f of FOGB) {
      const span = W + 2 * f.rx, x = fr((f.x0 + tm * f.v) / span) * span - f.rx;
      atmBlob(A.white, x, f.y, f.rx, f.ry, f.a);
    }
    const g = A.g; g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-in';
    g.fillStyle = colours(P).fog; g.fillRect(0, 0, A.qw, A.qh); g.globalCompositeOperation = 'source-over';
    atmEnd(A, c, 'source-over', a);
  }
  // The glow of burning vessels (layer 10, B.3): every entry of list with burn > 0, strength min(1, burn), radius
  // 170 x burn x scale, at quarter resolution, and a broken warm reflection on the water at each waterline. With part
  // 'sand' it draws instead a faint warm wash on the sand around each fire from mix 1.8 (for a call after the shore).
  function fireGlow(c, t, list, part) {
    if (!list || !list.length) return;
    const sand = part === 'sand', ks = sand ? sst(1.8, 2.2, mixQ()) : 1;
    if (ks <= 0) return;
    visRect(c);
    let bx0 = 1e9, by0 = 1e9, bx1 = -1e9, by1 = -1e9, any = false;
    for (let i = 0; i < list.length; i++) {
      const s = list[i], k = s ? Math.min(1, s.burn || 0) : 0;
      if (!(k > 0) || !isFinite(s.x) || !isFinite(s.y)) continue;
      const sc = s.scale > 0 ? s.scale : 1;
      if (sand) { bx0 = Math.min(bx0, s.x - 130 * sc); bx1 = Math.max(bx1, s.x + 130 * sc); by0 = Math.min(by0, s.y - 16 * sc); by1 = Math.max(by1, s.y + 42 * sc); any = true; continue; }
      const R = 170 * k * sc * 1.05, E = 220 * k * sc;
      bx0 = Math.min(bx0, s.x - Math.max(R, E)); bx1 = Math.max(bx1, s.x + Math.max(R, E)); by0 = Math.min(by0, s.y - 20 * sc - R); by1 = Math.max(by1, s.y - 20 * sc + R, s.y - 8 * sc + E * .17); any = true;
    }
    if (!any || !atmRect(bx0, by0, bx1, by1)) return;
    atmUse(ATM);
    const tm = mclock(t);
    for (let i = 0; i < list.length; i++) {
      const s = list[i], k = s ? Math.min(1, s.burn || 0) : 0;
      if (!(k > 0) || !isFinite(s.x) || !isFinite(s.y)) continue;
      const sc = s.scale > 0 ? s.scale : 1, fl = .8 + Math.sin(tm * 9 + (s.lane != null ? s.lane : i)) * .12 + Math.sin(tm * 23 + i) * .08, r = 170 * k * fl * sc;
      if (sand) { atmBlob(ATM.fire, s.x, s.y + 12 * sc, 125 * sc, 26 * sc, .22 * k * fl * ks); continue; }
      atmBlob(ATM.fire, s.x, s.y - 20 * sc, r, r, .42 * k);
      atmBlob(ATM.fire, s.x, s.y - 8 * sc, 220 * k * sc, 220 * k * sc * .16, .45 * k * fl);
    }
    atmEnd(ATM, c, 'lighter', 1);
    if (sand) return;
    // the reflection: short warm strokes on the water below each fire, broken by the waves and shimmering
    const gco = c.globalCompositeOperation, ga = c.globalAlpha;
    c.globalCompositeOperation = 'lighter'; c.fillStyle = '#ff9a4a';
    for (let i = 0; i < list.length; i++) {
      const s = list[i], k = s ? Math.min(1, s.burn || 0) : 0;
      if (!(k > 0) || !isFinite(s.x) || !isFinite(s.y)) continue;
      const sc = s.scale > 0 ? s.scale : 1, fl = .8 + Math.sin(tm * 9 + (s.lane != null ? s.lane : i)) * .12 + Math.sin(tm * 23 + i) * .08;
      const yb = s.y - 1, ye = Math.min(s.y + 22 * sc, BEACH + 4);
      if (ye <= yb) continue;
      c.globalAlpha = ga * .3 * k * fl; c.beginPath();
      for (let j = 0; j < 6; j++) {
        const y = yb + (ye - yb) * (j + .5) / 6 + .6 * Math.sin(tm * 2.1 + j * 1.9);
        const l = (5 + 2.2 * j) * sc * (.6 + .4 * Math.sin(tm * 3.3 + j * 2.7 + i)), x = s.x + Math.sin(tm * 1.7 + j * 1.3 + i) * 2.5 * sc, th = (.5 + .12 * j) * sc;
        c.moveTo(x - l, y); c.quadraticCurveTo(x, y - th * 2, x + l, y); c.quadraticCurveTo(x, y + th, x - l, y);
      }
      c.fill();
    }
    c.globalCompositeOperation = gco; c.globalAlpha = ga;
  }

  /* ---------------- rings ---------------- */
  const RING_C = ['#ffe18c', '#ff8c78', '#ffffff'];
  function rings(c) {
    const rs = S.rings; if (!rs || !rs.length) return;
    const ga = c.globalAlpha, lw = c.lineWidth;
    for (const r of rs) {
      if (!r) continue;
      const ln = r.lane === 0 ? 0 : r.lane === 1 ? 1 : 2;
      c.globalAlpha = ga * clamp(r.life * (ln < 2 ? .7 : .6), 0, 1); c.strokeStyle = RING_C[ln]; c.lineWidth = r.big ? 3.5 : 2;
      c.beginPath(); c.ellipse(r.x, r.y, Math.max(0, r.r), Math.max(0, r.r * .45), 0, Math.PI * 1.05, Math.PI * 1.95); c.stroke();
    }
    c.globalAlpha = ga; c.lineWidth = lw;
  }

  /* ---------------- particles (B.3) ---------------- */
  // Batched: every particle of a layer gets a key (type, colour, age, alpha step); one sort, then one path and one
  // fill per key (smoke two: a soft fringe, then the body). Smoke puffs are lumpy, lighten with age and take the
  // light; flames are tongues; fire and embers add light. Hats, the gun flash and notes are drawn one by one after the
  // batches. At most 8192 entries of S.parts are read (game.js keeps far fewer). With a band [y0, y1) (drawn space, world
  // units; contract note 14) a particle wholly outside it is skipped: p.y + r < y0 or p.y - r >= y1, r its drawn
  // radius with any glow (a smoke puff's lobes, a flame's tip, the flash's glow, a note's glyph).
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
  const KEYS = new Float64Array(8192), KV = [], SOLO = new Int32Array(256);
  function sortedKeys(n) {              // KEYS[0..n) sorted, through a view made once per power of two (padded with +Infinity)
    let m = 8, b = 3; while (m < n) { m *= 2; b++; }
    for (let i = n; i < m; i++) KEYS[i] = Infinity;
    const v = KV[b] || (KV[b] = KEYS.subarray(0, m)); v.sort(); return v;
  }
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
  function particles(c, layer, y0 = -Infinity, y1 = Infinity) {
    const ps = S.parts; if (!ps || !ps.length) return;
    const ga = c.globalAlpha, gco = c.globalCompositeOperation, N = Math.min(ps.length, 8192), band = y0 > -Infinity || y1 < Infinity;
    let n = 0, ns = 0;
    for (let i = 0; i < N && n < 8190; i++) {
      const p = ps[i]; if (!p) continue;
      const ty = PT[p.type] || 0;
      if (!ty || (p.layer || PL[ty]) !== layer) continue;
      const a = clamp(p.life / p.max, 0, 1);
      if (!(a > 0) || !isFinite(p.x) || !isFinite(p.y)) continue;
      if (band) {
        const sz = +p.size > 0 ? +p.size : 0;
        const r = ty === 1 || ty === 2 ? sz * 1.9 : ty === 10 ? 1.6 * Math.max(2, sz || 6) : ty === 11 ? (sz || 20) : ty === 7 ? Math.max(1, sz) : ty === 5 ? sz + 2 : sz;
        if (p.y + r < y0 || p.y - r >= y1) continue;
      }
      if (ty === 5 || ty === 10 || ty === 11) { if (ns < SOLO.length) SOLO[ns++] = i; continue; }
      const ci = ty === 4 || ty === 7 ? 0 : ty === 8 ? pci('#f7f5ec') : pci(p.c), ab = Math.min(NA - 1, Math.floor(a * NA));
      const age = ty === 1 ? Math.min(3, Math.floor((1 - a) * 4)) : 0;
      KEYS[n++] = (((ty * 64 + ci) * 4 + age) * NA + ab) * 8192 + i;
      if (ty === 2) KEYS[n++] = (((FIRE_IN * 64 + ci) * 4) * NA + ab) * 8192 + i;
    }
    if (n) {
      const ks = sortedKeys(n);
      let j = 0;
      while (j < n) {
        const key = Math.floor(ks[j] / 8192), ab = key % NA, age = Math.floor(key / NA) % 4, ci = Math.floor(key / (NA * 4)) % 64, ty = Math.floor(key / (NA * 4 * 64));
        const al = (ab + 1) / NA;
        let fill, k = 1, op = 'source-over';
        if (ty === 1) { fill = smokeCol(ci, age); k = .42; }
        else if (ty === 2) { fill = '#f0602c'; k = .55; op = 'lighter'; }
        else if (ty === FIRE_IN) { fill = '#ffe08a'; k = .9; op = 'lighter'; }
        else if (ty === 3) { fill = PCL[ci]; op = 'lighter'; }
        else if (ty === 4) { fill = toneOf('#ffffff', .85); k = .3; }
        else if (ty === 6) { fill = toneOf(PCL[ci], .85); k = .5; }
        else if (ty === 7) { fill = toneOf('#ffffff', .85); k = .5; }
        else if (ty === 8) { fill = toneOf('#f7f5ec', .9); }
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
          if (ty === 7) { const sz = Math.max(0, p.size); c.rect(p.x, p.y, sz * 3, Math.max(1, sz * .6)); continue; }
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
      c.globalCompositeOperation = gco;
    }
    if (ns) {                           // hats, the gun flash and notes, one by one, over the batches
      const font = c.font, ta = c.textAlign;
      for (let h = 0; h < ns; h++) {
        const p = ps[SOLO[h]], ty = PT[p.type], a = clamp(p.life / p.max, 0, 1), sz = Math.max(0, num(p.size, 0));
        if (ty === 5) {
          c.save(); c.translate(p.x, p.y); c.rotate(p.rot || 0); c.globalAlpha = ga * a; c.fillStyle = '#111111'; c.beginPath(); c.ellipse(0, 0, sz, sz * .45, 0, Math.PI, Math.PI * 2); c.fill(); c.fillStyle = '#d9ad4a'; c.fillRect(-1, -sz * .38, 2, 2); c.restore();
        } else if (ty === 10) {
          const r = Math.max(2, sz || 6);
          c.globalCompositeOperation = 'lighter'; c.globalAlpha = ga * a; c.drawImage(flashGlow(), p.x - r * 1.6, p.y - r * 1.6, r * 3.2, r * 3.2);
          c.globalCompositeOperation = gco; c.fillStyle = isHex(p.c) ? p.c : '#fff2b0'; c.beginPath(); c.arc(p.x, p.y, r * .3, 0, TAU); c.fill();
        } else {
          const gl = p.glyph || (typeof p.g === 'string' ? p.g : ''); if (!gl) continue;
          c.globalAlpha = ga * a; c.fillStyle = isHex(p.c) ? p.c : '#ffffff'; c.font = fontFor(sz || 20); c.textAlign = 'center';
          c.fillText(gl, p.x + Math.sin(p.life * 6) * 6, p.y);
        }
      }
      c.font = font; c.textAlign = ta;
    }
    c.globalAlpha = ga; c.globalCompositeOperation = gco;
  }

  // The horizon drawn crisp over the WebGL frame (whose reduced resolution softens it): the 2D strip's rows within e
  // world units above and below it.
  function horizonBand(c, P, e) {
    if (!(e > 0)) return;
    const cv = stripFor(P), sm = c.imageSmoothingEnabled, x0 = Math.max(-2, VR.x0 - 2), x1 = Math.min(W + 2, VR.x1 + 2);
    if (x1 <= x0) return;
    c.imageSmoothingEnabled = true;
    c.drawImage(cv, 1.5, 1.5 + (HZ - e) * (NS - 1) / HZ, 1, e * (NS - 1) / HZ, x0, HZ - e, x1 - x0, e);
    c.drawImage(cv, 1.5, NS + 3.5, 1, e * (NE - 1) / (SEA_Y1 - HZ), x0, HZ, x1 - x0, e);
    c.imageSmoothingEnabled = sm;
  }

  return {palette, light, tone: toneOf, contactShadow, skyParams, skyAt, starAmount, sky: sky2D, sea: sea2D, surf, moon,
    extras, fog, fireGlow, rings, particles, motion, mclock, mixQ, cloudQ, CLOUDS, CIRRUS, skyStrip, seaStrip, seaBody,
    skyOverlay, seaGrade, seaCalm, CALM, GRADE_Y, cloudEnv, cloudGen: () => cloudGen, beginFrame, visRect};
})();

function palette() { return Scene2D.palette(); }
// Art.light(P): the light for the 2D art, the LIGHT states (palettes.js) blended at S.mix with smoothstep, memoized at
// 1/64 of mix (one shared object; it allocates only when that changes). P is accepted for art-spec compatibility and
// not read. Fields are LIGHT's, plus mix (the quantized mix), sunLine (art-spec 2.6: the fraction of each object's
// height still in sunlight: 1 until mix 1.3, 0 from mix 1.6), castA (the alpha cast shadows have now: shadowA x cast,
// fading out with the sunset line) and stars (art-spec 2.6: 0 until mix 2.3, 1 at night). Angles blend linearly.
Art.light = function (P) { return Scene2D.light(); };
// Art.tone(name, n): a material colour (TONES, or any fixed '#rrggbb' base) lit for the current state (art-spec 2.4):
// n is 0..1 (0 in shade, 1 in full key; default 1) or a facet 'lit' | 'shade' | 'R' | 'F' | 'L' | 'roof'. Cached per
// state and crossfaded; an unknown name is '#ff00ff' (with one console warning).
Art.tone = function (name, n) { return Scene2D.tone(name, n); };
// Art.ftAt(y): pixels per foot at ground line y (art-spec 1.1): 2.6 at the point and house, 5.0 from the back dune down.
Art.ftAt = function (y) { return y <= 456 ? 2.6 : y >= 526 ? 5 : 2.6 + (y - 456) / 70 * 2.4; };
// Art.shadowXform(c, y0, h, k): shears c so that a silhouette drawn standing on ground line y0 (height h, world units)
// becomes its cast shadow (art-spec 2.5); k is the ground foreshortening there (.08 at the point, .12 beach, .25 back
// dune, .45 the heroes). It also scales c.globalAlpha by castA / shadowA, so a shadow filled with Art.light().shadow
// at shadowA fades out with the sunset line (mix 1.3-1.6) instead of popping off. Returns false, changing nothing,
// once the light casts no shadows (from mix 1.6: dusk, night). Call it inside save() / restore(); land only.
Art.shadowXform = function (c, y0, h, k) {
  const L = Scene2D.light(); if (!(L.castA > .004) || !(h > 0)) return false;
  const r = L.castRel * Math.PI / 180, dx = -h * L.castL * Math.sin(r), dy = -h * L.castL * Math.cos(r) * k;
  c.translate(0, y0); c.transform(1, 0, -dx / h, -dy / h, 0, 0); c.translate(0, -y0);
  if (L.shadowA > 0) c.globalAlpha *= clamp(L.castA / L.shadowA, 0, 1);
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
// Fog by S.fog 0..1: a veil over the horizon and soft banks over the sea, drifting right, at quarter resolution (R8).
function drawFog(c, P, t) { Scene2D.fog(c, P, t); }
// The glow of burning vessels (layer 10; B.3): every entry of list with burn > 0, strength min(1, burn), radius
// 170 x burn x scale, at quarter resolution (R8), with a warm reflection on the water. W6 passes its own list; entries
// may carry scale (default 1) and lane (the flicker phase). Optional part 'sand': the warm wash the fires cast on the
// sand at dusk and night, for a call right after drawShore (layer 11).
function drawFireGlow(c, t, list = S.schooners, part) { Scene2D.fireGlow(c, t, list, part); }
// Fireflies are gone (art-spec 1.13: the lamp halo, lit windows and the first stars replace them); the call and its
// hide key stay valid.
function drawFireflies(c, P, t) {}
function drawRings(c) { Scene2D.rings(c); }
// Particles (B.3). Layer by type unless p.layer says otherwise: front = spark (screen space, the hit line), mid = note,
// ember, mist, hat, dust; back = the rest. Notes draw p.glyph (the old field name g is still read as a glyph).
function drawParticles(c, layer, y0 = -Infinity, y1 = Infinity) { Scene2D.particles(c, layer, y0, y1); }
