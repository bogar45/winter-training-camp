'use strict';
/* The Army of Two: the sky and the sea, painted by WebGL fragment shaders.

   CONTRACT (render.js)
   SkySea.draw(c, P, t, cam) is called inside the camera transform (world units). It paints the sky (y 0..HORIZON)
   and the sea (HORIZON down to SEA_Y1 = BEACH + 24) for the visible part of the world into an offscreen WebGL canvas
   at a reduced resolution, c.drawImage()s that under the current transform, and returns true. It returns false (the
   2D painter in scene.js then draws instead) when the URL has ?gl=0, when WebGL is unavailable, when a shader fails
   to compile or link, while the context is lost (it recovers on webglcontextrestored) and after any error. It never
   throws. SkySea.ok is true once a frame has been painted, SkySea.quality is the current resolution scale (GL pixels
   per device pixel), SkySea.error says why WebGL was given up, SkySea.canvas is the offscreen canvas. Test switches:
   ?glq=0.6 fixes the resolution scale; ?glmp=1 rounds shader coordinates to half floats, to preview mediump GPUs.

   TECHNIQUE
   Three full-screen triangles a frame, WebGL 1, no extensions. (1) The sky shader paints the whole sky, small
   (256x128, up to twice the frame height), into a mipmapped texture: the sea's reflection map. (2) The sky shader
   paints the visible sky rows; (3) the sea shader paints the rows from the horizon down, blended by its coverage of
   each pixel row, so the horizon is antialiased and exact. Sky: a graded palette sky with the twilight wedge (Earth's
   shadow, Belt of Venus) around the anti-solar point, horizon haze, a perspective cloud deck sampled from a texture
   of flat-based cumulus clusters (lit from the sun's screen direction, cooler bases, the Earth's shadow taking the low
   clouds), streaked cirrus and a few twinkling stars. Sea: six analytic swells and two scrolling ripple maps on a
   perspective plane; each wave fades out before it can alias and its slope then blurs the reflection instead (a mip
   bias). The reflected ray samples the reflection map; Schlick fresnel mixes it over the water body, lit by the low
   sun behind the viewer; whitecaps on steep crests, a green shallow tint and a crisp horizon haze. All noise is
   generated at start-up; all time dependence is wrapped on the CPU, so the shaders only see small numbers.
   The canvas covers only the visible world rect plus a 2-pixel margin, at a resolution scale between .35 and 1 that
   adapts to the frame rate with hysteresis, and grows or shrinks only when needed.

   HISTORICAL LIGHTING
   The view looks east, out to sea, from the dunes at Cedar Point. In every round the sun is behind the viewer, in the
   west: there is no sun disk and no glitter path, the scene is front-lit, and the sea mirrors the eastern sky. After
   sunset the eastern sky shows the Earth's shadow (grey-blue, on the horizon) with the Belt of Venus (rose) above it.
   Clouds are lit from behind the viewer: warm faces at low sun, cooler shaded undersides; at dusk the low clouds
   sink into the Earth's shadow first.

   PALETTE FIELDS READ (colours are '#rrggbb'; a missing or malformed optional field falls back to its default)
     skyTop, skyMid, skyLow  sky gradient: top of the frame, ~40% up, just above the horizon haze   (required)
     glSkyTop, glSkyMid, glSkyLow  optional, this painter only: the eastern sky, when the palette's sky colours
                             describe the 2D fallback's western sunset (that painter has a sun disk; this one looks
                             east, away from the sun). Each falls back to skyTop, skyMid, skyLow
     seaFar, seaNear         water colour at the horizon and at the beach; reflections are mixed over it (required)
     cloud, cloudShade       sunlit and shadowed cloud colour                                    (required)
     dusk          0..1      0 afternoon, .45 golden hour, 1 dusk; every default below derives from it
     sunAz         degrees   sun azimuth from the view direction: 180 = straight behind the viewer, + = to the right.
                             Default 140 + 45*sqrt(dusk): 140 behind-right (south-west), 170 golden hour, 185 dusk
     sunEl         degrees   sun elevation, may be negative. Default 35 at dusk 0, 6 at .45, -3 at 1 (linear between)
     belt          colour    Belt of Venus. Default '#dfa4ad'. Shows as the sun nears and passes the horizon
     shadowBand    colour    Earth's shadow. Default '#66709a'. Shows once the sun is below about +1.5 degrees
     haze          colour    horizon haze. Default skyLow; once the sun is down, mostly a lightened shadowBand
     cover         0..1      cloud cover. Default .36 + .1*dusk
     wind          0..1      sea breeze: waves, ripples, whitecaps and cloud drift. Default .55 - .2*dusk
     stars         0..1      stars, only high in the sky. Default smoothstep(.62, 1, dusk)
     cirrus        0..1      thin high cloud, gilded at low sun. Default .25 + .45*dusk
     shallow       colour    shallow water before the beach (y ~440..498). Default seaNear mixed with sea-green
*/
const SkySea = (() => {
  const HZ = HORIZON, SEA_Y1 = BEACH + 24, FOC = 760, MIDX = W / 2;
  const ENV_W = 256, ENV_H = 128, ENV_X0 = -192, ENV_X1 = W + 192, ENV_Y0 = -HZ;  // the sky up to twice the frame, small: reflections
  const MARGIN = 2;                                                  // GL pixels rendered beyond the visible rect
  const QL = [.35, .42, .5, .6, .72, .85, 1];                        // resolution scales the tuner steps through
  const TAU = Math.PI * 2;
  const search = typeof location !== 'undefined' ? location.search : '';
  const OFF = /[?&]gl=0(?:&|$)/.test(search);
  const FIXQ = (() => { const m = /[?&]glq=([\d.]+)/.exec(search); return m ? Math.min(2, Math.max(.1, +m[1])) : 0; })();
  const MP_TEST = /[?&]glmp=1(?:&|$)/.test(search);                  // test: round coordinates to fp16 in the shaders

  const api = {ok: false, quality: 0, error: '', canvas: null, draw};
  let dead = OFF, gl = null, glc = null, lost = false, inited = false;
  let skyP = null, seaP = null, vbo = null, texNoise = null, texWave = null, texHash = null, texEnv = null, texCloud = null, fbEnv = null;
  let data = null, potQ = null;
  let capW = 0, capH = 0, overCap = 0;
  let qi = 2, lastT = 0, winT = 0, winN = 0, winSum = 0, goodWins = 0, coolUntil = 0, ceilIdx = QL.length - 1, ceilUntil = 0, ceilWait = 30000, startT = 0;

  /* ---------------- shaders ---------------- */
  const VS = `attribute vec2 aPos;
uniform vec4 uRect;
varying highp vec2 vW;
void main() {
  vW = mix(uRect.xy, uRect.zw, vec2(aPos.x * 0.5 + 0.5, 0.5 - aPos.y * 0.5));
  gl_Position = vec4(aPos, 0.0, 1.0);
}`;
  const HEAD = `precision mediump float;
#ifdef GL_FRAGMENT_PRECISION_HIGH
#define HP highp
#else
#define HP mediump
#endif
#define HZ ${HZ.toFixed(1)}
#define FOC ${FOC.toFixed(1)}
#define MIDX ${MIDX.toFixed(1)}
#define BEACHY ${BEACH.toFixed(1)}
#define CKX 0.12
#define CKZ 36.0
${MP_TEST ? `float q16(float x) { float e = exp2(floor(log2(max(abs(x), 6.1e-5)))); return floor(x / e * 1024.0 + 0.5) / 1024.0 * e; }
vec2 q16(vec2 v) { return vec2(q16(v.x), q16(v.y)); }
#define Q(x) q16(x)` : '#define Q(x) (x)'}
varying HP vec2 vW;
uniform HP vec4 uPix;            // x, y: world units per GL pixel; z: 1 main pass, 0 reflection map
uniform sampler2D uNoise;        // tileable fbm: r broad brushwork, g cloud detail, b cirrus streaks, a slow modulation
`;
  const SKY_FS = HEAD + `
uniform sampler2D uHash;         // random per texel (nearest)
uniform sampler2D uCloud;        // cumulus clusters: r density, g height in the cloud (0 base, 1 top), b tone
uniform vec3 uSkyTop;
uniform vec3 uSkyMid;
uniform vec3 uSkyLow;
uniform vec3 uHaze;
uniform vec3 uBelt;
uniform vec3 uShadow;
uniform vec3 uCLit;
uniform vec3 uCShade;
uniform vec3 uCHigh;
uniform vec4 uTwi;               // x belt, y Earth's shadow, z shadow top (height units), w antisolar azimuth
uniform vec4 uCld;               // x cover threshold, y edge softness, z cirrus, w horizon haze
uniform HP vec4 uCOff;           // cloud drift (wrapped): xy main deck, zw detail
uniform HP vec4 uCOff2;          // xy cirrus drift, zw brushwork drift
uniform vec4 uLight;             // xy light direction on screen (y down), z directional shading, w stars
uniform vec4 uStarPh;            // xy twinkle phases (wrapped)

vec3 skyGradient(HP vec2 w, float h) {
  float az = atan((w.x - MIDX) / FOC);
  vec3 c = mix(uSkyLow, uSkyMid, smoothstep(-0.04, 0.46, h));
  c = mix(c, uSkyTop, smoothstep(0.28, 1.06, h));
  float wedge = 0.62 + 0.38 * cos(az - uTwi.w);
  float hs = uTwi.z * (0.82 + 0.18 * wedge);
  float belt = uTwi.x * wedge * smoothstep(hs - 0.03, hs + 0.09, h) * (1.0 - smoothstep(hs + 0.08, hs + 0.62, h));
  c = mix(c, uBelt, belt);
  float shad = uTwi.y * (1.0 - smoothstep(hs - 0.035, hs + 0.03, h));
  c = mix(c, uShadow, shad);
  c = mix(c, uHaze, uCld.w * exp(-h * 11.0));
  return c;
}

// The main cloud deck, seen in perspective: a horizontal layer above the sea, lit from behind the viewer.
vec4 cloudDeck(HP vec2 w, float h) {
  HP float d = max(HZ - w.y, 3.0);
  HP float dx = d * 0.55 + 70.0;                            // painted, not wide-angle: little convergence
  HP vec2 p = Q(vec2((w.x - MIDX) * CKX / dx, CKZ / d));
  vec4 a = texture2D(uCloud, p + uCOff.xy);
  float det = texture2D(uNoise, p * 3.1 + uCOff.zw).g;
  float pot = a.r + (det - 0.5) * 0.22 * (0.4 + a.r);
  HP float fp = CKZ / (d * d) * uPix.y;            // deck texture units per GL pixel (vertical)
  float soft = uCld.y + min(float(fp) * 2.0, 0.25);
  float dens = smoothstep(uCld.x - soft, uCld.x + soft, pot);
  // flanks: less cloud toward the sun (sideways on screen) means a sunlit side
  HP vec2 pl = p + vec2(uLight.x * (4.0 + d * 0.06) * CKX / dx, 0.0);
  float potl = texture2D(uCloud, pl + uCOff.xy, 1.0).r;
  float side = clamp((pot - potl) * 3.0, -1.0, 1.0);
  float lit = 0.55 + 0.45 * ((a.g * 2.0 - 1.0) * -uLight.y + side * abs(uLight.x));
  lit = mix(0.9, lit, uLight.z);
  lit *= 0.8 + 0.2 * smoothstep(uCld.x - 0.05, uCld.x + 0.3, pot);   // thin edges let the sky through
  lit = clamp(lit, 0.0, 1.0);
  lit = mix(lit, floor(lit * 4.0 + 0.5) / 4.0, 0.22);       // a gentle painted banding
  // the Earth's shadow takes the low clouds first
  float esh = uTwi.y * (1.0 - smoothstep(uTwi.z - 0.03, uTwi.z + 0.14, h));
  vec3 c = mix(uCShade, uCLit, lit * (1.0 - 0.85 * esh));
  c = mix(c, uCShade, 0.4 * (1.0 - smoothstep(0.0, 0.35, a.g)));   // cooler, shaded bases
  c = mix(c, uShadow * (0.82 + 0.3 * lit), esh * 0.8) * (0.95 + 0.1 * a.b);
  return vec4(c, dens * smoothstep(0.0, 0.18, h) * 0.97);
}

// Thin high cloud, streaked by the upper wind, gilded or rosy at low sun.
vec4 cirrus(HP vec2 w, float h) {
  HP float d = max(HZ - w.y, 3.0);
  HP vec2 p = Q(vec2((w.x - MIDX) * 0.05 / (d * 0.55 + 70.0), FOC * 0.11 / d));
  float n = texture2D(uNoise, vec2(p.x, p.y * 3.0) + uCOff2.xy).b;
  float a = smoothstep(0.56, 0.86, n) * uCld.z * smoothstep(0.05, 0.4, h);
  return vec4(uCHigh, a * 0.55);
}

vec3 starLight(HP vec2 w, float h) {
  HP vec2 g = w * (1.0 / 23.0);
  HP vec2 cell = floor(g);
  vec4 r = texture2D(uHash, (cell + 0.5) * (1.0 / 64.0));
  HP vec2 dd = (g - cell - (0.2 + 0.6 * r.xy)) * 23.0;
  float rad = max(0.6, 0.75 * uPix.y);
  float e = min(1.0, 1.1 / (rad * rad));                    // a sharp dot, whatever the buffer scale
  float tw = 0.75 + 0.25 * sin(6.2832 * r.w + uStarPh.x) * sin(6.2832 * r.z + uStarPh.y);
  float b = step(0.8, r.z) * (0.2 + 0.8 * r.w * r.w * r.w) * e * tw * exp(-float(dot(dd, dd)) / (rad * rad));
  return vec3(1.0, 0.96, 0.88) * b * uLight.w * smoothstep(0.45, 0.85, h);
}

void main() {
  HP vec2 w = Q(vW);
  float h = max((HZ - w.y) / HZ, 0.0);
  vec3 c = skyGradient(w, h);
  if (uPix.z > 0.5) {
    float br = texture2D(uNoise, vec2(w.x * 0.0011, w.y * 0.006) + uCOff2.zw).r;
    c *= 1.0 + (br - 0.5) * 0.06;
    if (uLight.w > 0.0) c += starLight(w, h);
  }
  vec4 hi = cirrus(w, h);
  c = mix(c, hi.rgb, hi.a);
  vec4 cl = cloudDeck(w, h);
  c = mix(c, cl.rgb, cl.a);
  gl_FragColor = vec4(c, 1.0);
}`;
  const SEA_FS = HEAD + `
uniform sampler2D uWave;         // ripple slopes rg, height b, foam breakup a
uniform sampler2D uEnv;          // the sky, small, for reflections
uniform vec3 uSeaFar;
uniform vec3 uSeaNear;
uniform vec3 uShallow;
uniform vec3 uFoam;
uniform vec3 uSeaHaze;
uniform HP vec4 uSwell[6];       // xy wave vector, z amplitude, w phase (wrapped)
uniform HP vec4 uROff;           // ripple drift (wrapped), two layers
uniform HP vec4 uNOff;           // xy whitecap life, zw gusts (wrapped)
uniform vec4 uSea;               // x ripple strength, y whitecaps, z reflectivity, w grazing bias
uniform vec4 uSea2;              // x 1/swell amplitude sum, y haze, z shallow, w front light
uniform vec4 uSun;               // xyz sun direction (x right, y up, z out to sea)
uniform HP vec4 uEnvMap;         // x reflection-map world x0, y 1/width

void main() {
  HP vec2 w = Q(vW);
  float cover = clamp((w.y + 0.5 * uPix.y - HZ) / uPix.y, 0.0, 1.0);
  HP float d = max(w.y - HZ, 0.3);
  HP float id = 1.0 / d;
  HP vec2 P = Q(vec2((w.x - MIDX) * id, min(FOC * id, 2400.0)));
  // long swells running in to the beach, faded out where they would alias
  HP float B = uPix.y * id * id;
  HP float ax = uPix.x * id + abs(w.x - MIDX) * B;
  HP float az = FOC * B;
  vec2 sl = vec2(0.0);
  float hgt = 0.0, unres = 0.0;
  for (int i = 0; i < 6; i++) {
    HP vec4 s = uSwell[i];
    HP float ph = Q(dot(s.xy, P) - s.w);
    float rate = float(abs(s.x) * ax + abs(s.y) * az);
    float f = 1.0 - smoothstep(0.12, 1.3, rate); f *= f;
    float a = s.z * f;
    hgt += a * sin(ph);
    sl += s.xy * (a * cos(ph));
    unres += s.z * s.z * float(dot(s.xy, s.xy)) * (1.0 - f * f);   // slope variance too fine to draw
  }
  // wind ripples: a mipmapped slope map, so they smooth out with distance
  HP vec2 rp = P * 1.25;
  vec4 r1 = texture2D(uWave, rp + uROff.xy);
  vec4 r2 = texture2D(uWave, vec2(rp.x * 1.7 + rp.y * 0.45, rp.y * 1.6 - rp.x * 0.5) + uROff.zw);
  sl += (r1.xy + r2.xy * 0.8 - 0.9) * uSea.x;
  float rlod = log2(max(float(max(ax, az)) * 400.0, 1.0));
  sl *= 0.45 + 0.55 * smoothstep(20.0, 160.0, float(d));     // a calmer far sea
  float sig = sqrt(unres * 0.5) + uSea.x * 0.22 * smoothstep(1.0, 6.0, rlod);
  // far away we only see the wave faces turned toward us: they mirror higher, bluer sky
  sl.y += uSea.w * (1.0 - 0.8 * smoothstep(0.0, 170.0, float(d)));
  vec3 n = normalize(vec3(-sl.x, 1.0, -sl.y));
  vec3 v = normalize(vec3((w.x - MIDX) / FOC, -d / FOC, 1.0));
  vec3 r = reflect(v, n);
  float rz = max(r.z, 0.05);
  vec2 ev = vec2((MIDX + FOC * r.x / rz - uEnvMap.x) * uEnvMap.y, clamp(FOC * max(r.y, 0.0) / (rz * HZ) * 0.5, 0.002, 0.998));
  vec3 refl = texture2D(uEnv, ev, log2(1.0 + 390.0 * sig)).rgb;   // waves too small to draw blur the mirror instead
  float cosT = clamp(-dot(v, n), 0.0, 1.0);
  float fres = 0.02 + 0.98 * pow(1.0 - cosT, 5.0);
  float k = clamp((w.y - HZ) / (BEACHY - HZ), 0.0, 1.0);
  vec3 body = mix(uSeaFar, uSeaNear, k);
  float gust = texture2D(uNoise, P * vec2(0.035, 0.05) + uNOff.zw).a;
  body *= 0.93 + 0.14 * gust;
  body *= 1.0 + uSea2.w * (dot(n, uSun.xyz) - uSun.y);       // faces turned to the low sun behind us
  vec3 col = mix(body, refl, clamp(fres * uSea.z, 0.0, 1.0));
  // a few whitecaps on the crests
  float life = texture2D(uNoise, P * vec2(0.09, 0.15) + uNOff.xy).a;
  float cap = smoothstep(0.45, 0.85, hgt * uSea2.x) * smoothstep(0.6, 0.72, life) * smoothstep(0.3, 0.62, r1.a);
  cap *= uSea.y * (1.0 - smoothstep(18.0, 55.0, float(P.y)));
  col = mix(col, uFoam, cap);
  col = mix(col, uShallow, uSea2.z * smoothstep(BEACHY - 50.0, BEACHY + 6.0, float(w.y)));
  col = mix(col, uSeaHaze, uSea2.y * exp(-float(d) * 0.2));
  gl_FragColor = vec4(col, cover);
}`;

  /* ---------------- textures (generated once, deterministic) ---------------- */
  function rng(seed) {
    let a = seed >>> 0;
    return () => { a = (a + 0x6D2B79F5) >>> 0; let x = a; x = Math.imul(x ^ (x >>> 15), x | 1); x ^= x + Math.imul(x ^ (x >>> 7), x | 61); return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };
  }
  function lattice(r, P) { const g = new Float32Array(P * P * 2); for (let i = 0; i < P * P; i++) { const a = r() * TAU; g[i * 2] = Math.cos(a); g[i * 2 + 1] = Math.sin(a); } return g; }
  // tileable gradient noise; x, y in lattice cells, period P
  function gnoise(g, P, x, y) {
    const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
    const x0 = ((xi % P) + P) % P, y0 = ((yi % P) + P) % P, x1 = (x0 + 1) % P, y1 = (y0 + 1) % P;
    const a = (y0 * P + x0) * 2, b = (y0 * P + x1) * 2, c = (y1 * P + x0) * 2, e = (y1 * P + x1) * 2;
    const n00 = g[a] * fx + g[a + 1] * fy, n10 = g[b] * (fx - 1) + g[b + 1] * fy;
    const n01 = g[c] * fx + g[c + 1] * (fy - 1), n11 = g[e] * (fx - 1) + g[e + 1] * (fy - 1);
    const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
    const top = n00 + (n10 - n00) * u, bot = n01 + (n11 - n01) * u;
    return top + (bot - top) * v;
  }
  function fbmMaker(r, base, oct, gain) {
    const L = []; for (let o = 0; o < oct; o++) L.push({P: base << o, g: lattice(r, base << o), a: Math.pow(gain, o)});
    return (u, v) => { let s = 0; for (const l of L) s += l.a * gnoise(l.g, l.P, u * l.P, v * l.P); return s; };
  }
  function normalise(f, out, ch, N) {
    let lo = 1e9, hi = -1e9; for (let i = 0; i < N * N; i++) { const v = f[i]; if (v < lo) lo = v; if (v > hi) hi = v; }
    const k = 255 / (hi - lo || 1); for (let i = 0; i < N * N; i++) out[i * 4 + ch] = Math.round((f[i] - lo) * k);
  }
  function makeData() {
    const N = 256, r = rng(1814), noise = new Uint8Array(N * N * 4), wave = new Uint8Array(N * N * 4), hash = new Uint8Array(64 * 64 * 4);
    const f = new Float32Array(N * N), cloud = new Uint8Array(N * N * 4);
    // noise r: broad soft fbm (sky brushwork)
    const br = fbmMaker(r, 2, 3, .5);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) f[y * N + x] = br(x / N, y / N);
    normalise(f, noise, 0, N);
    const det = fbmMaker(r, 8, 4, .55);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) f[y * N + x] = det(x / N, y / N);
    normalise(f, noise, 1, N);
    const st = fbmMaker(r, 4, 4, .5);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) f[y * N + x] = st(x / N, y / N);
    normalise(f, noise, 2, N);
    const sl = fbmMaker(r, 4, 3, .5);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) f[y * N + x] = sl(x / N, y / N);
    normalise(f, noise, 3, N);
    // cumulus: clusters of round puffs with flat bases, domed in the middle (deck texture: u across, v away)
    const D = new Float32Array(N * N), Tw = new Float32Array(N * N), Tt = new Float32Array(N * N), Tv = new Float32Array(N * N);
    for (let k = 0; k < 40; k++) {
      const cu = r(), cv = r(), w = .035 + .085 * Math.pow(r(), 1.3), hgt = w * (.7 + .5 * r()), tone = r();
      const nb = 3 + Math.round(w * 80);
      for (let b = 0; b < nb; b++) {
        const t = ((b + .5) / nb) * 2 - 1 + (r() - .5) * .3, dome = Math.sqrt(Math.max(0, 1 - t * t));
        const rad = w * (.2 + .28 * dome) * (.8 + .4 * r());
        const bu = cu + t * w, bv = cv - rad * .6 - hgt * dome * (.25 + .45 * r());
        const R = Math.ceil(rad * 3 * N), cx = bu * N, cy = bv * N, rr = rad * N, x0 = Math.floor(cx), y0 = Math.floor(cy);
        for (let dy = -R; dy <= R; dy++) {
          const vv = (y0 + dy) / N, cut = 1 - sstep(cv - .004, cv + .007, vv);
          if (cut <= 0) continue;
          const y = ((y0 + dy) % N + N) % N, fy = (y0 + dy - cy) / rr, top = Math.min(1, Math.max(0, (cv - vv) / (hgt + rad)));
          for (let dx = -R; dx <= R; dx++) {
            const fx = (x0 + dx - cx) / rr, g = Math.exp(-(fx * fx + fy * fy)) * cut;
            if (g < .003) continue;
            const i = y * N + ((x0 + dx) % N + N) % N;
            D[i] += g; Tw[i] += g; Tt[i] += g * top; Tv[i] += g * tone;
          }
        }
      }
    }
    for (let i = 0; i < N * N; i++) {
      cloud[i * 4] = Math.round(255 * (1 - Math.exp(-D[i] * 1.3)));
      cloud[i * 4 + 1] = Tw[i] > 1e-4 ? Math.round(255 * Tt[i] / Tw[i]) : 0;
      cloud[i * 4 + 2] = Tw[i] > 1e-4 ? Math.round(255 * Tv[i] / Tw[i]) : 128;
      cloud[i * 4 + 3] = 255;
    }
    // quantiles of the cloud potential (r + detail), so `cover` maps to a threshold
    const pot = new Float32Array(N * N);
    for (let i = 0; i < N * N; i++) { const c = cloud[i * 4] / 255; pot[i] = c + (noise[((i * 7) % (N * N)) * 4 + 1] / 255 - .5) * .22 * (.4 + c); }
    pot.sort(); potQ = new Float32Array(33); for (let i = 0; i <= 32; i++) potQ[i] = pot[Math.min(N * N - 1, Math.round(i / 32 * (N * N - 1)))];
    // ripples: a sum of short waves with integer wave numbers (tileable), crests mostly across the view
    const comps = [];
    for (let i = 0; i < 36; i++) {
      const km = 4 + Math.pow(r(), 1.4) * 30, ang = (r() - .5) * 1.2 + (r() < .25 ? (r() - .5) * 1.6 : 0);
      let m = Math.round(km * Math.sin(ang)), n = Math.round(km * Math.cos(ang)); if (!m && !n) n = 4;
      comps.push({m, n, a: 1 / Math.pow(Math.hypot(m, n), 1.5), p: r() * TAU});
    }
    const hx = new Float32Array(N * N), hy = new Float32Array(N * N), hh = new Float32Array(N * N);
    const ca = new Float32Array(N), sa = new Float32Array(N), cb = new Float32Array(N), sb = new Float32Array(N);
    for (const c of comps) {
      for (let i = 0; i < N; i++) { const a = TAU * c.m * i / N, b = TAU * c.n * i / N + c.p; ca[i] = Math.cos(a); sa[i] = Math.sin(a); cb[i] = Math.cos(b); sb[i] = Math.sin(b); }
      const kx = TAU * c.m / N, ky = TAU * c.n / N;
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
        const C = ca[x] * cb[y] - sa[x] * sb[y], S = sa[x] * cb[y] + ca[x] * sb[y], i = y * N + x;
        hh[i] += c.a * C; hx[i] -= c.a * kx * S; hy[i] -= c.a * ky * S;
      }
    }
    let ms = 0; for (let i = 0; i < N * N; i++) ms = Math.max(ms, Math.abs(hx[i]), Math.abs(hy[i]));
    let mh = 0; for (let i = 0; i < N * N; i++) mh = Math.max(mh, Math.abs(hh[i]));
    for (let i = 0; i < N * N; i++) { wave[i * 4] = Math.round(127.5 + hx[i] / ms * 127); wave[i * 4 + 1] = Math.round(127.5 + hy[i] / ms * 127); wave[i * 4 + 2] = Math.round(127.5 + hh[i] / mh * 127); }
    const fo = fbmMaker(r, 16, 3, .6);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) f[y * N + x] = fo(x / N, y / N);
    normalise(f, wave, 3, N);
    for (let i = 0; i < hash.length; i++) hash[i] = Math.floor(r() * 256);
    return {N, noise, wave, hash, cloud};
  }

  /* ---------------- GL setup ---------------- */
  function compile(type, src) {
    const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
    if (!gl.getShaderParameter(s, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error('shader: ' + gl.getShaderInfoLog(s));
    return s;
  }
  function program(fs, names) {
    const p = gl.createProgram();
    gl.attachShader(p, compile(gl.VERTEX_SHADER, VS)); gl.attachShader(p, compile(gl.FRAGMENT_SHADER, fs));
    gl.bindAttribLocation(p, 0, 'aPos'); gl.linkProgram(p);
    if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error('link: ' + gl.getProgramInfoLog(p));
    const u = {p}; for (const n of names) u[n] = gl.getUniformLocation(p, n);
    return u;
  }
  function texture(w, h, px, mip, filter, wrap) {
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, px);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : filter);
    if (mip) gl.generateMipmap(gl.TEXTURE_2D);
    return t;
  }
  const SKY_U = ['uRect', 'uPix', 'uNoise', 'uHash', 'uCloud', 'uSkyTop', 'uSkyMid', 'uSkyLow', 'uHaze', 'uBelt', 'uShadow', 'uCLit', 'uCShade', 'uCHigh', 'uTwi', 'uCld', 'uCOff', 'uCOff2', 'uLight', 'uStarPh'];
  const SEA_U = ['uRect', 'uPix', 'uNoise', 'uWave', 'uEnv', 'uSeaFar', 'uSeaNear', 'uShallow', 'uFoam', 'uSeaHaze', 'uSwell', 'uROff', 'uNOff', 'uSea', 'uSea2', 'uSun', 'uEnvMap'];
  function setupGL() {
    skyP = program(SKY_FS, SKY_U); seaP = program(SEA_FS, SEA_U);
    vbo = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.activeTexture(gl.TEXTURE0); texNoise = texture(data.N, data.N, data.noise, true, gl.LINEAR, gl.REPEAT);
    gl.activeTexture(gl.TEXTURE1); texHash = texture(64, 64, data.hash, false, gl.NEAREST, gl.REPEAT);
    gl.activeTexture(gl.TEXTURE2); texWave = texture(data.N, data.N, data.wave, true, gl.LINEAR, gl.REPEAT);
    gl.activeTexture(gl.TEXTURE3); texEnv = texture(ENV_W, ENV_H, null, true, gl.LINEAR, gl.CLAMP_TO_EDGE);
    gl.activeTexture(gl.TEXTURE4); texCloud = texture(data.N, data.N, data.cloud, true, gl.LINEAR, gl.REPEAT);
    fbEnv = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fbEnv);
    gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, texEnv, 0);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE && !gl.isContextLost()) throw new Error('framebuffer incomplete');
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.useProgram(skyP.p); gl.uniform1i(skyP.uNoise, 0); gl.uniform1i(skyP.uHash, 1); gl.uniform1i(skyP.uCloud, 4);
    gl.useProgram(seaP.p); gl.uniform1i(seaP.uNoise, 0); gl.uniform1i(seaP.uWave, 2); gl.uniform1i(seaP.uEnv, 3);
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.disable(gl.DITHER);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    capW = capH = 0;
  }
  function init() {
    inited = true;
    glc = api.canvas = document.createElement('canvas'); glc.width = glc.height = 16;
    const opts = {alpha: false, antialias: false, depth: false, stencil: false, premultipliedAlpha: false, preserveDrawingBuffer: false};
    gl = glc.getContext('webgl', opts) || glc.getContext('experimental-webgl', opts);
    if (!gl) throw new Error('no WebGL');
    glc.addEventListener('webglcontextlost', e => { e.preventDefault(); lost = true; api.ok = false; }, false);
    glc.addEventListener('webglcontextrestored', () => { try { setupGL(); lost = false; } catch (e) { fail(e); } }, false);
    data = makeData();
    setupGL();
    qi = FIXQ ? 0 : ((typeof devicePixelRatio === 'number' && devicePixelRatio >= 1.5) ? 2 : 3);
    api.quality = FIXQ || QL[qi];
  }
  function fail(e) { dead = true; api.ok = false; api.error = String(e && e.message || e); }

  /* ---------------- palette ---------------- */
  const C = {};   // name -> Float32Array(3), parsed once per distinct string
  const CS = {};
  function hex(s, out) {
    if (typeof s !== 'string' || s.length !== 7 || s.charCodeAt(0) !== 35) return false;
    let n = 0;
    for (let i = 1; i < 7; i++) { const c = s.charCodeAt(i), v = c >= 48 && c <= 57 ? c - 48 : c >= 97 && c <= 102 ? c - 87 : c >= 65 && c <= 70 ? c - 55 : -1; if (v < 0) return false; n = n * 16 + v; }
    out[0] = (n >> 16 & 255) / 255; out[1] = (n >> 8 & 255) / 255; out[2] = (n & 255) / 255; return true;
  }
  function col(name, s, def) {  // returns a cached Float32Array for palette field `name`
    let o = C[name]; if (!o) { o = C[name] = new Float32Array(3); CS[name] = null; }
    if (CS[name] !== s) { CS[name] = s; if (!hex(s, o)) { if (typeof def === 'string') hex(def, o); else if (def) o.set(def); else o.fill(.5); CS[name] = null; } }
    return o;
  }
  const tmp = {};
  function slot(n) { return tmp[n] || (tmp[n] = new Float32Array(3)); }
  function mix3(out, a, b, k) { out[0] = a[0] + (b[0] - a[0]) * k; out[1] = a[1] + (b[1] - a[1]) * k; out[2] = a[2] + (b[2] - a[2]) * k; return out; }
  const num = (v, d) => typeof v === 'number' && isFinite(v) ? v : d;
  const pick = (a, b) => typeof a === 'string' && a.length === 7 && a.charCodeAt(0) === 35 ? a : b;   // optional override
  const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const WHITE = new Float32Array([1, 1, .98]), SEAGREEN = new Float32Array([.42, .69, .62]);
  const SWELL = [[2.6, -9, .07], [1.6, 13, .075], [1.05, -21, .08], [.68, 6, .085], [.44, 27, .08], [.29, -14, .075]];
  const swellU = new Float32Array(24);
  const L = {};   // per-frame lighting values

  function lighting(P, t) {
    const dusk = clamp(num(P.dusk, 0), 0, 1);
    const sunAz = num(P.sunAz, 140 + 45 * Math.sqrt(dusk));
    const sunEl = num(P.sunEl, dusk <= .45 ? 35 - 29 * dusk / .45 : 6 - 9 * (dusk - .45) / .55);
    const cover = clamp(num(P.cover, .36 + .1 * dusk), 0, 1), wind = clamp(num(P.wind, .55 - .2 * dusk), 0, 1);
    L.stars = clamp(num(P.stars, sstep(.62, 1, dusk)), 0, 1);
    L.cirrus = clamp(num(P.cirrus, .25 + .45 * dusk), 0, 1);
    const az = sunAz * Math.PI / 180, el = sunEl * Math.PI / 180;
    L.sx = Math.cos(el) * Math.sin(az); L.sy = Math.sin(el); L.sz = Math.cos(el) * Math.cos(az);
    const ll = Math.hypot(L.sx, L.sy) || 1;
    L.lx = L.sx / ll; L.ly = -L.sy / ll; L.dir = Math.min(1, ll * 1.25);
    L.shadow = sstep(1.5, -2.5, sunEl); L.belt = .92 * sstep(7, -1.5, sunEl);
    L.hs = Math.tan((Math.max(0, -sunEl) * 1.15 + .9) * Math.PI / 180) * FOC / HZ;
    L.anti = (sunAz - 180) * Math.PI / 180;
    // cover -> threshold through the measured distribution of the cloud potential
    const qx = clamp(1 - cover, 0, 1) * 32, qa = Math.floor(Math.min(31, qx));
    L.th = potQ[qa] + (potQ[qa + 1] - potQ[qa]) * (qx - qa);
    L.wind = wind; L.dusk = dusk; L.sunEl = sunEl;
    // colours
    L.top = col('skyTop', pick(P.glSkyTop, P.skyTop), '#3f78b8'); L.mid = col('skyMid', pick(P.glSkyMid, P.skyMid), '#8fbde0');
    L.low = col('skyLow', pick(P.glSkyLow, P.skyLow), '#ebe6d2');
    L.far = col('seaFar', P.seaFar, '#5a93b0'); L.near = col('seaNear', P.seaNear, '#1d4f6e');
    L.cl = col('cloud', P.cloud, '#ffffff'); L.cs = col('cloudShade', P.cloudShade, '#c3d2e2');
    L.beltC = col('belt', P.belt, '#dfa4ad'); L.shadC = col('shadowBand', P.shadowBand, '#66709a');
    L.haze = typeof P.haze === 'string' ? col('haze', P.haze, L.low) : mix3(slot('haze'), L.low, mix3(slot('haze0'), L.shadC, WHITE, .22), .9 * L.shadow);
    L.seaHaze = mix3(slot('seaHaze'), L.haze, L.far, .5);
    L.shallow = typeof P.shallow === 'string' ? col('shallow', P.shallow, L.near) : mix3(slot('shallow'), L.near, SEAGREEN, .5 * (1 - .55 * dusk));
    L.foam = mix3(slot('foam'), mix3(slot('foam0'), L.cl, WHITE, .5), L.cs, .35 * dusk);
    L.high = mix3(slot('high'), mix3(slot('high0'), L.cl, WHITE, .35 * (1 - dusk)), L.beltC, .45 * L.belt);
    // drift and wave phases, wrapped in double precision here so the shaders only see small numbers
    const fr = x => x - Math.floor(x);
    L.co0 = fr(t * .0021 * (.6 + wind)); L.co1 = fr(t * .0006); L.co2 = fr(t * .0034 * (.6 + wind)); L.co3 = fr(-t * .0011);
    L.ci0 = fr(t * .0016); L.ci1 = fr(t * .0004); L.br0 = fr(t * .0007); L.br1 = 0;
    L.tw0 = (t * 1.9) % TAU; L.tw1 = (t * 3.1) % TAU;
    L.r0 = fr(t * .013); L.r1 = fr(-t * .047); L.r2 = fr(-t * .021); L.r3 = fr(-t * .062);
    L.n0 = fr(t * .0045); L.n1 = fr(-t * .021); L.n2 = fr(t * .0019); L.n3 = fr(-t * .0042);
    let asum = 0;
    for (let i = 0; i < 6; i++) {
      const [lam, dir, st] = SWELL[i], k = TAU / lam, th = dir * Math.PI / 180, a = st / k * (.45 + wind * 1.1);
      const om = Math.sqrt(1.23 * k) * .72;
      swellU[i * 4] = k * Math.sin(th); swellU[i * 4 + 1] = -k * Math.cos(th); swellU[i * 4 + 2] = a; swellU[i * 4 + 3] = (om * t) % TAU;
      asum += a;
    }
    L.asum = asum;
  }

  /* ---------------- quality tuner ---------------- */
  function tune(now) {
    if (FIXQ) return;
    const dt = now - lastT; lastT = now;
    if (dt <= 0 || dt > 250 || now - startT < 2500) { winN = 0; winSum = 0; winT = now; return; }
    winN++; winSum += dt;
    if (now - winT < 1500 || winN < 20) return;
    const mean = winSum / winN; winN = 0; winSum = 0; winT = now;
    if (now < coolUntil) return;
    if (mean > 21 && qi > 0) {
      if (now < ceilUntil + 1000 && qi - 1 < ceilIdx) ceilWait = Math.min(240000, ceilWait * 2); else ceilWait = 30000;
      qi--; ceilIdx = qi; ceilUntil = now + ceilWait; goodWins = 0; coolUntil = now + 1500;
    } else if (mean < 17.8) {
      if (++goodWins >= 3 && qi < QL.length - 1 && (qi < ceilIdx || now > ceilUntil)) { qi++; goodWins = 0; coolUntil = now + 1500; }
    } else goodWins = 0;
    api.quality = QL[qi];
  }

  /* ---------------- per frame ---------------- */
  function setSkyUniforms(u, x0, y0, x1, y1, pxw, pxh, full) {
    gl.uniform4f(u.uRect, x0, y0, x1, y1);
    gl.uniform4f(u.uPix, pxw, pxh, full ? 1 : 0, 0);
    gl.uniform3fv(u.uSkyTop, L.top); gl.uniform3fv(u.uSkyMid, L.mid); gl.uniform3fv(u.uSkyLow, L.low);
    gl.uniform3fv(u.uHaze, L.haze); gl.uniform3fv(u.uBelt, L.beltC); gl.uniform3fv(u.uShadow, L.shadC);
    gl.uniform3fv(u.uCLit, L.cl); gl.uniform3fv(u.uCShade, L.cs); gl.uniform3fv(u.uCHigh, L.high);
    gl.uniform4f(u.uTwi, L.belt, L.shadow, L.hs, L.anti);
    gl.uniform4f(u.uCld, L.th, .055, L.cirrus, .5 + .2 * (1 - L.dusk));
    gl.uniform4f(u.uCOff, L.co0, L.co1, L.co2, L.co3);
    gl.uniform4f(u.uCOff2, L.ci0, L.ci1, L.br0, L.br1);
    gl.uniform4f(u.uLight, L.lx, L.ly, L.dir, full ? L.stars : 0);
    gl.uniform4f(u.uStarPh, L.tw0, L.tw1, 0, 0);
  }
  function setSeaUniforms(u, x0, y0, x1, y1, pxw, pxh) {
    gl.uniform4f(u.uRect, x0, y0, x1, y1);
    gl.uniform4f(u.uPix, pxw, pxh, 1, 0);
    gl.uniform3fv(u.uSeaFar, L.far); gl.uniform3fv(u.uSeaNear, L.near); gl.uniform3fv(u.uShallow, L.shallow);
    gl.uniform3fv(u.uFoam, L.foam); gl.uniform3fv(u.uSeaHaze, L.seaHaze);
    gl.uniform4fv(u.uSwell, swellU);
    gl.uniform4f(u.uROff, L.r0, L.r1, L.r2, L.r3);
    gl.uniform4f(u.uNOff, L.n0, L.n1, L.n2, L.n3);
    gl.uniform4f(u.uSea, .1 + .12 * L.wind, L.wind * 1.3, .85, .02 + .03 * L.wind);
    gl.uniform4f(u.uSea2, 1 / L.asum, .3, .45, .35 * Math.max(0, Math.cos(L.sunEl * Math.PI / 180)));
    gl.uniform4f(u.uSun, L.sx, L.sy, L.sz, 0);
    gl.uniform4f(u.uEnvMap, ENV_X0, 1 / (ENV_X1 - ENV_X0), 0, 0);
  }

  function draw(c, P, t, cam) {
    if (dead) return false;
    try {
      if (!inited) { init(); startT = performance.now(); }
      if (lost || gl.isContextLost()) { api.ok = false; return false; }
      const now = performance.now(); tune(now);
      // the visible world rectangle and its device-pixel density, from the current 2D transform
      let a, e, dd, f;
      if (c.getTransform) { const m = c.getTransform(); a = m.a; dd = m.d; e = m.e; f = m.f; }
      else { const z = cam && cam.z || 1, s = view.s * view.dpr * z; a = dd = s; e = view.ox + (CX - (cam ? cam.x : CX) * z) * view.s * view.dpr; f = view.oy + (CY - (cam ? cam.y : CY) * z) * view.s * view.dpr; }
      if (!(a > 0 && dd > 0)) return false;
      const cw = c.canvas.width, ch = c.canvas.height;
      const x0 = Math.max(0, -e / a), x1 = Math.min(W, (cw - e) / a), y0 = Math.max(0, -f / dd), y1 = Math.min(SEA_Y1, (ch - f) / dd);
      if (x1 - x0 < .01 || y1 - y0 < .01) return true;
      const q = FIXQ || QL[qi], gw = Math.max(1, Math.ceil((x1 - x0) * a * q)), gh = Math.max(1, Math.ceil((y1 - y0) * dd * q));
      const pxw = (x1 - x0) / gw, pxh = (y1 - y0) / gh, gw2 = gw + 2 * MARGIN, gh2 = gh + 2 * MARGIN;
      // the GL canvas grows when needed and shrinks after a few seconds of being much too big
      if (gw2 > capW || gh2 > capH) { capW = Math.max(gw2, capW) + 15 & ~15; capH = Math.max(gh2, capH) + 15 & ~15; glc.width = capW; glc.height = capH; overCap = 0; }
      else if (gw2 * gh2 * 1.6 < capW * capH) { if (++overCap > 180) { capW = gw2 + 15 & ~15; capH = gh2 + 15 & ~15; glc.width = capW; glc.height = capH; overCap = 0; } }
      else overCap = 0;
      lighting(P, t);
      const X0 = x0 - MARGIN * pxw, Y0 = y0 - MARGIN * pxh, X1 = x1 + MARGIN * pxw, Y1 = y1 + MARGIN * pxh;
      // 1. the whole sky, small, as a reflection map for the sea
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbEnv); gl.viewport(0, 0, ENV_W, ENV_H);
      gl.disable(gl.SCISSOR_TEST); gl.disable(gl.BLEND);
      gl.useProgram(skyP.p);
      setSkyUniforms(skyP, ENV_X0, ENV_Y0, ENV_X1, HZ, (ENV_X1 - ENV_X0) / ENV_W, (HZ - ENV_Y0) / ENV_H, false);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      gl.activeTexture(gl.TEXTURE3); gl.generateMipmap(gl.TEXTURE_2D);
      // 2. the visible sky and sea; the horizon row is shared (the sea blends over it by coverage)
      const vy = capH - gh2; gl.viewport(0, vy, gw2, gh2);
      gl.enable(gl.SCISSOR_TEST);
      const j = Math.floor((HZ - Y0) / pxh);          // row (from the top) holding the horizon
      const nSky = j < 0 ? 0 : Math.min(j + 1, gh2), nSea = j >= gh2 ? 0 : gh2 - Math.max(j, 0);
      if (nSky > 0) {
        gl.scissor(0, vy + gh2 - nSky, gw2, nSky);
        setSkyUniforms(skyP, X0, Y0, X1, Y1, pxw, pxh, true);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
      if (nSea > 0) {
        gl.scissor(0, vy, gw2, nSea); gl.enable(gl.BLEND);
        gl.useProgram(seaP.p);
        setSeaUniforms(seaP, X0, Y0, X1, Y1, pxw, pxh);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.disable(gl.BLEND);
      }
      gl.disable(gl.SCISSOR_TEST);
      const sm = c.imageSmoothingEnabled; c.imageSmoothingEnabled = true;
      c.drawImage(glc, MARGIN, MARGIN, gw, gh, x0, y0, x1 - x0, y1 - y0);
      c.imageSmoothingEnabled = sm;
      api.ok = true;
      return true;
    } catch (err) {
      fail(err);
      return false;
    }
  }
  return api;
})();
