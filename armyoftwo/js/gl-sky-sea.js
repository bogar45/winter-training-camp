'use strict';
/* The Army of Two: the sky and the sea, painted by WebGL fragment shaders.

   CONTRACT (render.js)
   SkySea.draw(c, P, t, cam) is called inside the camera transform (world units). It paints the sky (y 0..HORIZON)
   and the sea (HORIZON down to SEA_Y1 = BEACH + 24) for the visible part of the world into an offscreen WebGL canvas
   at a reduced resolution, c.drawImage()s that under the current transform, and returns true. It returns false (the
   2D painter in scene.js then draws instead) when the URL has ?gl=0, when WebGL is unavailable or only a slow
   software renderer is offered, when a shader fails to compile or link, while the context is lost (it recovers on
   webglcontextrestored), after five frames in a row fail, and when the device turns out to run the 2D painter
   clearly faster (see QUALITY). It never throws.
   SkySea.ok is true while WebGL paints the sky and sea; SkySea.quality is the current resolution scale (GL pixels
   per device pixel); SkySea.error says why WebGL was given up ('' while it is fine); SkySea.canvas is the offscreen
   canvas; SkySea.prepare() finishes start-up at once and skips the fade-in (for tests and captures that stop the
   frame loop; normally start-up runs in slices, see below); SkySea.stats holds the last frame's sizes and the
   start-up cost (initMs in total, sliceMs for the longest slice). After the sky and sea it draws the surf, swash and
   wet sand with the 2D painter's own routine (Scene2D.surf in scene.js), so both paths share them.
   Test switches: ?gl=0 never creates a WebGL context. ?gl=1 keeps WebGL even with a software renderer and disables
   the 2D comparison. ?glq=0.6 fixes the resolution scale (and disables the tuner). ?glmp=1 rounds the shaders'
   coordinates to half floats, to preview GPUs without highp fragment shaders.

   START-UP
   The noise and cloud textures (about 1.6 MB, from fixed seeds) are generated in 13 slices (about 130 ms in all on a
   desktop, 20 ms at most per slice), from setTimeout and from draw(), while the shaders compile (in the background
   where KHR_parallel_shader_compile exists; otherwise their status is only asked for after the textures are done). Until then draw() paints a plain graded sky and sea in 2D (no sun disk); WebGL then fades in over half a
   second. After a lost context is restored, WebGL fades in over the 2D painter the same way. Until then the 2D
   painter (drawSky, drawSea) paints instead.

   TECHNIQUE
   WebGL 1, no extensions; fragment shaders work with mediump (fp16 on iOS) wherever coordinates are not involved,
   and use highp for coordinates where the GPU has it. Every time-dependent value (drift offsets, wave and twinkle
   phases) is wrapped on the CPU in double precision, so the shaders only see small numbers.
   Each frame: (1) the sky shader paints the whole sky, small (256x128, up to twice the frame height): the sea's
   reflection map; three blur passes make 128x64, 64x32 and 32x16 copies, blurred mostly vertically (water streaks
   reflections downward). (2) The sky shader paints the visible sky rows. (3) The sea shader paints the rows from the
   horizon down, blended by its coverage of each row, so the horizon is antialiased and exact.
   Sky: a graded palette sky with the twilight wedge (Earth's shadow, Belt of Venus) around the anti-solar point,
   horizon haze, a perspective cloud deck sampled from a texture of flat-based cumulus clusters (bent by a slow warp,
   lit from the sun's screen direction, cooler bases, the Earth's shadow taking the low clouds first), streaked cirrus
   and a few twinkling stars high up at dusk.
   Sea: ten analytic swells (wave vectors compiled into the shader, deep-water dispersion) plus two scrolling ripple
   maps on a perspective sea plane, with drifting wind patches (calm glassy water and rippled water). Waves are
   band-limited against a reference footprint of REF_CSS CSS pixels, not the GL pixel, so the sea looks the same at
   every resolution scale: a swell fades out before it could alias and its slope variance becomes roughness, which
   blurs the reflection (an explicit blend of the four reflection maps, chosen per pixel, never by mipmap
   derivatives) and tilts the mean surface toward the viewer (so the far sea darkens smoothly where waves vanish).
   The reflected ray samples the reflection maps; Schlick fresnel mixes them over a water colour that runs from
   seaFar to seaNear, lit by the low sun behind the viewer; a few whitecaps on steep crests; a green shallow tint
   before the beach; a crisp horizon haze.
   The canvas covers only the visible world rect (canvas, frame and the part above the opaque music strip) plus a
   2-pixel margin; it grows when needed and shrinks after 3 s of being more than 1.25 times too big.

   QUALITY
   The resolution scale steps through .35/.42/.5/.6/.72/.85/1 (start .5 at devicePixelRatio >= 1.5, else .6).
   Frame intervals are averaged over windows of at least 1.5 s and 20 frames (the first 2.5 s, gaps over 250 ms and
   fades are ignored). A window over 21 ms drops a step; three windows under 17.8 ms raise one. After a drop the old
   level is retried after 30 s; if a level fails again within 8 s of being reached, the wait doubles, up to 240 s.
   There is a 1.5 s cooldown after every change. If the frames are still slow at .35 for three windows, WebGL fades
   out and the 2D painter is timed for one window; if it is clearly faster (15%), WebGL is given up for the session
   (SkySea.error 'slow: ...'), otherwise WebGL fades back in (at most two such checks a session).
   Settings.get('quality'): 'auto' as above; 'low' keeps the scale at .42 or below; 'high' starts at .85, never goes
   below .6 and never gives WebGL up for the 2D painter. Settings.get('reducedMotion') slows the drift of the clouds,
   the swell, the ripples and the twinkle to about a third.

   HISTORICAL LIGHTING
   The view looks east, out to sea, from the dunes at Cedar Point. In every round the sun is behind the viewer, in the
   west: there is no sun disk and no glitter path, the scene is front-lit, and the sea mirrors the eastern sky. After
   sunset the eastern sky shows the Earth's shadow (grey-blue, on the horizon) with the Belt of Venus (rose) above it;
   past civil twilight (sun 4-9.5 degrees down) both merge into the night sky (PALETTES[3]), where the stars come out
   from mix 2.3, highest first (S.stars, or Art.light().stars). The moon is drawn in 2D by drawMoon (scene.js).
   Clouds are lit from behind the viewer: warm faces at low sun, cooler shaded undersides and flat bases; at dusk the
   low clouds sink into the Earth's shadow first. Clouds and cirrus drift right, with the north wind (art-spec 1.6).
   The twilight numbers come from Scene2D.skyParams (scene.js), which the 2D painter uses too.

   PALETTE FIELDS READ (colours are '#rrggbb'; a missing or malformed optional field falls back to its default)
     skyTop, skyMid, skyLow  sky gradient: top of the frame, ~40% up, just above the horizon haze   (required)
     skyMidH       0..1      where skyMid is reached (sky height, 0 horizon, 1 top). Default .32
     glSkyTop, glSkyMid, glSkyLow  optional, this painter only: the eastern sky, when the palette's sky colours
                             describe the 2D fallback's western sunset (that painter has a sun disk; this one looks
                             east, away from the sun). Each falls back to skyTop, skyMid, skyLow
     seaFar, seaNear         water colour at the horizon and at the beach; reflections are mixed over it (required)
     cloud, cloudShade       sunlit and shadowed cloud colour                                    (required)
     cloudBase     colour    the flat cloud bases. Default cloudShade
     dusk          0..1      0 afternoon, .45 golden hour, 1 dusk; every default below derives from it
     sunAz         degrees   sun azimuth from the view direction: 180 = straight behind the viewer, + = to the right.
                             Default 140 + 45*sqrt(dusk): 140 behind-right (south-west), 170 golden hour, 185 dusk
     sunEl         degrees   sun elevation, may be negative. Default 35 at dusk 0, 6 at .45, -3 at 1 (linear between)
     belt          colour    Belt of Venus. Default '#dfa4ad'. Shows as the sun nears and passes the horizon
     shadowBand    colour    Earth's shadow. Default '#66709a'. Shows once the sun is below about +1.5 degrees
     haze          colour    horizon haze. Default skyLow; once the sun is down, mostly a lightened shadowBand
     cover         0..1      cloud cover (the covered fraction of the deck). Default .36 + .1*dusk
     wind          0..1      sea breeze: swell height, ripples, whitecaps and cloud drift speed (drift is integrated
                             over time, so a change of wind never makes the clouds jump). Default .55 - .2*dusk
     night         0..1      0 by day and dusk, 1 at night (PALETTES[3]). Default clamp(S.mix - 2, 0, 1)
     (stars are not a palette field: S.stars, or the LIGHT amount, Art.light().stars)
     cirrus        0..1      thin high cloud, gilded at low sun. Default .25 + .45*dusk
     shallow       colour    shallow water before the beach (y ~440..498). Default seaNear mixed with sea-green
*/
const SkySea = (() => {
  const HZ = HORIZON, SEA_Y1 = BEACH + 24, FOC = 760, MIDX = W / 2;
  const ENV_W = 256, ENV_H = 128, ENV_X0 = -192, ENV_X1 = W + 192, ENV_Y0 = -HZ;  // the sky up to twice the frame, small
  const ENV_UNIT = [3, 5, 6, 7];                                     // texture units of the reflection map and its blurs
  const MARGIN = 2;                                                  // GL pixels rendered beyond the visible rect
  const QL = [.35, .42, .5, .6, .72, .85, 1];                        // resolution scales the tuner steps through
  const REF_CSS = 1;                   // waves and cloud edges are band-limited as if drawn no finer than this (CSS px)
  const FADE_MS = 450;
  const RIP_BIAS = .5;                 // ripple maps are sampled this many mip levels blurrier than the footprint
  const TAU = Math.PI * 2;
  const search = typeof location !== 'undefined' ? location.search : '';
  const OFF = /[?&]gl=0(?:&|$)/.test(search);
  const FORCE = /[?&]gl=1(?:&|$)/.test(search);
  const FIXQ = (() => { const m = /[?&]glq=([\d.]+)/.exec(search); return m ? Math.min(2, Math.max(.1, +m[1])) : 0; })();
  const MP_TEST = /[?&]glmp=1(?:&|$)/.test(search);

  const stats = {gw: 0, gh: 0, capW: 0, capH: 0, eff: 0, pix: 0, x0: 0, y0: 0, x1: 0, y1: 0, initMs: 0, sliceMs: 0};
  const api = {ok: false, quality: 0, error: '', canvas: null, stats, draw, prepare};
  let dead = OFF, gl = null, glc = null, lost = false, ready = false, everReady = false;
  let progs = null, vbo = null, tex = null, fbs = null, extPar = null, maxVP = null;
  let capW = 0, capH = 0, overCap = 0, errRun = 0;
  let alpha = 0, alphaTarget = 1, fadeT = 0;

  /* ---------------- shaders ---------------- */
  const VS = `attribute vec2 aPos;
uniform vec4 uRect;
varying highp vec2 vW;
void main() {
  vW = mix(uRect.xy, uRect.zw, vec2(aPos.x * 0.5 + 0.5, 0.5 - aPos.y * 0.5));
  gl_Position = vec4(aPos, 0.0, 1.0);
}`;
  const f1 = x => { const t = String(+x.toFixed(6)); return /[.e]/.test(t) ? t : t + '.0'; };   // a GLSL float literal
  const HEAD = `precision mediump float;
#ifdef GL_FRAGMENT_PRECISION_HIGH
#define HP highp
#else
#define HP mediump
#endif
#define HZ ${f1(HZ)}
#define FOC ${f1(FOC)}
#define MIDX ${f1(MIDX)}
#define BEACHY ${f1(BEACH)}
${MP_TEST ? `float q16(float x) { float e = exp2(floor(log2(max(abs(x), 6.1e-5)))); return floor(x / e * 1024.0 + 0.5) / 1024.0 * e; }
vec2 q16(vec2 v) { return vec2(q16(v.x), q16(v.y)); }
#define Q(x) q16(x)` : '#define Q(x) (x)'}
varying HP vec2 vW;
uniform sampler2D uNoise;        // tileable fbm: r broad brushwork, g cloud detail, b cirrus streaks, a slow modulation
`;
  // The cloud deck: p = ((x - MIDX) * CKX / (dr * CKA + CKB), CKZ / (dr + CKD)), dr = height above the horizon.
  // CKD keeps the far deck from being squashed into lines; CKA/CKB give a gentle (painted) lateral convergence;
  // CKZ is chosen so the top of the frame keeps the cloud size it had with the plain CKZ' / dr mapping (CKZ' = 36).
  const CKD = 60, CKA = .45, CKB = 85, CKZ = 36 * Math.pow((HZ + CKD) / HZ, 2), CKX = .12;
  const SKY_FS = HEAD + `
#define CKX ${f1(CKX)}
#define CKZ ${f1(CKZ)}
#define CKD ${f1(CKD)}
#define CKA ${f1(CKA)}
#define CKB ${f1(CKB)}
uniform HP vec4 uPix;            // xy world units per GL pixel; z 1 main pass, 0 reflection map; w effective footprint
uniform sampler2D uHash;         // random per texel (nearest)
uniform sampler2D uCloud;        // cumulus clusters: r density, g height in the cloud (0 base, 1 top), b tone
uniform vec4 uSkyTop;            // rgb; w first twinkle phase
uniform vec4 uSkyMid;            // rgb; w second twinkle phase
uniform vec4 uSkyLow;            // rgb; w the height where skyMid is reached
uniform vec4 uHaze;
uniform vec4 uBelt;
uniform vec4 uShadow;
uniform vec4 uCLit;
uniform vec4 uCShade;
uniform vec4 uCHigh;
uniform vec4 uCBase;             // the flat cloud bases
uniform vec4 uTwi;               // x belt, y Earth's shadow, z shadow top (height units), w antisolar azimuth
uniform vec4 uCld;               // x cover threshold, y cloud lod bias (effective footprint), z cirrus, w horizon haze
uniform HP vec4 uCOff;           // cloud drift (wrapped): xy main deck, zw detail
uniform HP vec4 uCOff2;          // xy cirrus drift, zw brushwork drift
uniform vec4 uLight;             // xy light direction on screen (y down), z directional shading, w stars

// (scene.js skyAt is the same formula, for the 2D painter)
vec3 skyGradient(HP vec2 w, float h) {
  float az = atan(float((w.x - MIDX) / FOC));
  float m = uSkyLow.w;
  vec3 c = mix(uSkyLow.rgb, uSkyMid.rgb, smoothstep(-0.04, m + 0.14, h));
  c = mix(c, uSkyTop.rgb, smoothstep(m - 0.04, 1.06, h));
  float wedge = 0.62 + 0.38 * cos(az - uTwi.w);
  float hs = uTwi.z * (0.82 + 0.18 * wedge);
  float belt = uTwi.x * wedge * smoothstep(hs - 0.02, hs + 0.2, h) * (1.0 - smoothstep(hs + 0.3, hs + 0.56, h));
  c = mix(c, uBelt.rgb, belt);
  float shad = uTwi.y * (1.0 - smoothstep(hs - 0.035, hs + 0.03, h));
  c = mix(c, uShadow.rgb, shad);
  c = mix(c, uHaze.rgb, uCld.w * exp(-h * 11.0));
  return c;
}

// The main cloud deck, seen in perspective: a horizontal layer above the sea, lit from behind the viewer.
vec4 cloudDeck(HP vec2 w, float h) {
  HP float dr = max(HZ - w.y, 0.0);
  HP float dv = dr + CKD;
  HP float dx = dr * CKA + CKB;
  HP vec2 p = Q(vec2((w.x - MIDX) * (CKX / dx), CKZ / dv)) + uCOff.xy;
  vec2 wv = texture2D(uNoise, p * 0.5 + vec2(0.31, 0.17)).ra - 0.5;    // a slow warp: no straight flanks, no repeats
  p += wv * vec2(0.09, 0.05);
  vec4 a = texture2D(uCloud, p, uCld.y);
  float det = texture2D(uNoise, p * 3.1 + uCOff.zw, uCld.y).g;
  float pot = a.r + (det - 0.5) * 0.22 * (0.4 + a.r);
  HP float fp = (CKZ * uPix.w) / (dv * dv);                // deck units per effective pixel (vertical)
  float soft = 0.055 + min(float(fp) * 2.0, 0.25);
  float dens = smoothstep(uCld.x - soft, uCld.x + soft, pot);
  // flanks: less cloud toward the sun (sideways on screen) means a sunlit side
  HP vec2 pl = p + vec2(uLight.x * (4.0 + float(dr) * 0.06) * (CKX / dx), 0.0);
  float potl = texture2D(uCloud, pl, 1.0 + uCld.y).r;
  float side = clamp((pot - potl) * 3.0, -1.0, 1.0);
  float lit = 0.55 + 0.45 * ((a.g * 2.0 - 1.0) * -uLight.y + side * abs(uLight.x));
  lit = mix(0.9, lit, uLight.z);
  lit *= 0.8 + 0.2 * smoothstep(uCld.x - 0.05, uCld.x + 0.3, pot);   // thin edges let the sky through
  lit = clamp(lit, 0.0, 1.0);
  lit = mix(lit, floor(lit * 4.0 + 0.5) / 4.0, 0.22);       // a gentle painted banding
  // the Earth's shadow takes the low clouds first
  float esh = uTwi.y * (1.0 - smoothstep(uTwi.z - 0.03, uTwi.z + 0.14, h));
  vec3 c = mix(uCShade.rgb, uCLit.rgb, lit * (1.0 - 0.85 * esh));
  c = mix(c, uCBase.rgb, 0.55 * (1.0 - smoothstep(0.0, 0.35, a.g)));   // the flat, cooler bases
  c = mix(c, uShadow.rgb * (0.82 + 0.3 * lit), esh * 0.8) * (0.95 + 0.1 * a.b);
  return vec4(c, dens * smoothstep(0.0, 0.18, h) * 0.97);
}

// Thin high cloud, streaked by the upper wind, gilded or rosy at low sun.
vec4 cirrus(HP vec2 w, float h) {
  HP float dr = max(HZ - w.y, 0.0);
  HP vec2 p = Q(vec2((w.x - MIDX) * 0.05 / (dr * 0.55 + 70.0), FOC * 0.137 / (dr + CKD)));
  float n = texture2D(uNoise, vec2(p.x, p.y * 3.0) + uCOff2.xy).b;
  float a = smoothstep(0.56, 0.86, n) * uCld.z * smoothstep(0.05, 0.4, h);
  return vec4(uCHigh.rgb, a * 0.55);
}

vec3 starLight(HP vec2 w, float h) {
  HP vec2 g = w * (1.0 / 23.0);
  HP vec2 cell = floor(g);
  vec4 r = texture2D(uHash, (cell + 0.5) * (1.0 / 64.0));
  HP vec2 dd = (g - cell - (0.2 + 0.6 * r.xy)) * 23.0;
  float rad = max(0.6, 0.75 * float(uPix.y));
  float e = min(1.0, 1.1 / (rad * rad));                    // a sharp dot, whatever the buffer scale
  float tw = 0.85 + 0.15 * sin(6.2832 * r.w + uSkyTop.w) * sin(6.2832 * r.z + uSkyMid.w);
  float b = step(0.86, r.z) * (0.25 + 0.75 * r.w * r.w) * e * tw * exp(-float(min(dot(dd, dd), 400.0)) / (rad * rad));
  // N12: about 70 above y 200, fewer and fainter low down; the highest come out first as uLight.w rises
  float vis = clamp((uLight.w - (1.0 - h) * 0.9 + 0.05) / 0.3, 0.0, 1.0) * smoothstep(0.18, 0.28, h) * (0.6 + 0.4 * h);
  return vec3(1.0, 0.96, 0.88) * b * vis;
}

void main() {
  HP vec2 w = Q(vW);
  float h = float(max((HZ - w.y) / HZ, 0.0));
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

  // Swells: long-crested waves running in to the beach (wave vectors per camera height; s = slope amplitude at
  // wind scale 1). Wavelengths fall geometrically, directions are spread irregularly so no two make a regular
  // interference pattern; om follows deep-water dispersion (g = 1.23 camera heights/s^2), slowed for calm.
  const SWELL = (() => {
    const out = [], r = rng(1812), dirs = [-6, 15, -22, 8, -13, 27, -31, 3, 20, -9];
    for (let i = 0; i < dirs.length; i++) {
      const lam = 3.2 * Math.pow(.74, i) * (.94 + .12 * r()), th = (dirs[i] + (r() - .5) * 6) * Math.PI / 180, k = TAU / lam;
      out.push({kx: k * Math.sin(th), ky: -k * Math.cos(th), dx: Math.sin(th), dy: -Math.cos(th), s: .05 + .012 * r(), om: Math.sqrt(1.23 * k) * .72, ph0: r() * TAU});
    }
    return out;
  })();
  const NSW = SWELL.length;
  const SWELL_RMS = Math.sqrt(SWELL.reduce((a, s) => a + s.s * s.s / 2, 0));
  const SEA_FS = HEAD + `
#define ENV_X0 ${f1(ENV_X0)}
#define ENV_IW ${f1(1 / (ENV_X1 - ENV_X0))}
#define ENV_IH ${f1(1 / (HZ - ENV_Y0))}
uniform HP vec4 uPix;            // xy world units per GL pixel; z effective footprint (band limit); w ripple lod bias
uniform sampler2D uWave;         // ripple slopes rg, height b, foam breakup a
uniform sampler2D uEnv0;         // the sky, small, for reflections: sharp
uniform sampler2D uEnv1;         // ... blurred, mostly vertically: sigma ~2.3, 5 and 10 texels of uEnv0
uniform sampler2D uEnv2;
uniform sampler2D uEnv3;
uniform vec4 uSeaFar;            // rgb; w horizon haze strength
uniform vec4 uSeaNear;           // rgb; w shallow tint strength
uniform vec4 uShallow;           // rgb; w front light from the low sun behind the viewer
uniform vec4 uFoam;              // rgb; w whitecaps
uniform vec4 uSeaHaze;           // rgb; w reflectivity
uniform HP vec4 uPh[${Math.ceil(NSW / 4)}];        // swell phases (wrapped)
uniform HP vec4 uROff;           // ripple drift (wrapped), two layers
uniform HP vec4 uNOff;           // xy whitecap life, zw wind patches (wrapped)
uniform vec4 uSea;               // x ripple strength, y swell scale (wind), z roughness tilt, w 1/(crest rms)
uniform vec4 uSun;               // xyz sun direction (x right, y up, z out to sea)

// One swell. rate: its phase change per effective pixel; f: the part drawn; the rest is roughness (un), and the
// drawn part's change from pixel to pixel blurs the mirror (bl), so a resolved wave never aliases in the reflection.
void swell(HP vec2 P, HP vec2 k, vec2 kd, float s, HP float ph, HP float ax, HP float az,
           inout vec2 sl, inout float hgt, inout float un, inout float bl) {
  float rate = float(abs(k.x) * ax + abs(k.y) * az);
  float f = 1.0 - smoothstep(0.15, 1.5, rate);
  float a = s * uSea.y;
  HP float th = dot(k, P) - ph;
  float fa = f * a;
  hgt += fa * float(sin(th));
  sl += kd * (fa * float(cos(th)));
  un += a * a * (1.0 - f * f);
  bl += fa * fa * min(rate * rate, 4.0);
}

void main() {
  HP vec2 w = Q(vW);
  float cover = float(clamp((w.y + 0.5 * uPix.y - HZ) / uPix.y, 0.0, 1.0));
  HP float d = max(w.y - HZ, 0.3);
  HP float id = 1.0 / d;
  HP vec2 P = Q(vec2((w.x - MIDX) * id, min(FOC * id, 2400.0)));     // the sea plane, in camera heights
  HP vec2 Ps = vec2(P.x, min(P.y, 300.0));                           // (swells are long gone beyond 300)
  // the footprint of one effective pixel on the sea plane
  HP float B = uPix.z * id * id;
  HP float ax = uPix.z * id + abs(w.x - MIDX) * B;
  HP float az = FOC * B;
  vec2 sl = vec2(0.0);
  float hgt = 0.0, un = 0.0, bl = 0.0;
${SWELL.map((s, i) => `  swell(Ps, vec2(${f1(s.kx)}, ${f1(s.ky)}), vec2(${f1(s.dx)}, ${f1(s.dy)}), ${f1(s.s)}, uPh[${i >> 2}].${'xyzw'[i & 3]}, ax, az, sl, hgt, un, bl);`).join('\n')}
  // wind patches drift over the water: glassy calms and rippled stretches
  float gust = texture2D(uNoise, P * vec2(0.035, 0.05) + uNOff.zw).a;
  float rs = uSea.x * (0.3 + 1.4 * smoothstep(0.32, 0.78, gust));
  // wind ripples: a mipmapped slope map, its level set by the effective footprint (lod bias uPix.w)
  HP vec2 rp = P * 1.25;
  vec4 r1 = texture2D(uWave, rp + uROff.xy, uPix.w);
  vec4 r2 = texture2D(uWave, vec2(rp.x * 1.7 + rp.y * 0.45, rp.y * 1.6 - rp.x * 0.5) + uROff.zw, uPix.w);
  sl += (r1.xy + r2.xy * 0.8 - 0.9) * rs;
  float rlod = float(log2(max(max(ax, az) * 320.0, 1.0))) + ${f1(RIP_BIAS)};   // the mip level sampled (320 texels per unit)
  float lost = smoothstep(1.0, 5.5, rlod);
  float rv = rs * rs * (0.07 * lost + 0.01 * (1.0 - lost));
  sl *= 0.35 + 0.65 * smoothstep(15.0, 160.0, float(d));          // a calmer far sea
  float rough = sqrt(0.5 * un + rv);
  // waves too fine to draw: the faces turned toward the viewer dominate, and the mirror blurs
  sl.y += uSea.z * rough;
  float sig = sqrt(0.5 * (un + 0.5 * bl) + rv);
  vec3 n = normalize(vec3(-sl.x, 1.0, -sl.y));
  vec3 v = normalize(vec3(float((w.x - MIDX) / FOC), float(-d / FOC), 1.0));
  vec3 r = reflect(v, n);
  float rz = max(r.z, 0.05);
  HP vec2 ev = vec2((MIDX - ENV_X0 + FOC * r.x / rz) * ENV_IW, clamp(FOC * max(r.y, 0.0) / rz * ENV_IH, 0.002, 0.998));
  float b = 389.0 * sig;                                         // blur wanted, in uEnv0 texels (vertical)
  vec3 refl = mix(texture2D(uEnv0, ev).rgb, texture2D(uEnv1, ev).rgb, clamp(b / 2.3, 0.0, 1.0));
  refl = mix(refl, texture2D(uEnv2, ev).rgb, clamp((b - 2.3) / 2.7, 0.0, 1.0));
  refl = mix(refl, texture2D(uEnv3, ev).rgb, clamp((b - 5.0) / 5.0, 0.0, 1.0));
  float cosT = clamp(-dot(v, n), 0.0, 1.0);
  float fres = 0.02 + 0.98 * pow(1.0 - cosT, 5.0);
  float k = float(clamp((w.y - HZ) / (BEACHY - HZ), 0.0, 1.0));
  vec3 body = mix(uSeaFar.rgb, uSeaNear.rgb, k);
  body *= 0.93 + 0.14 * gust;
  body *= 1.0 + uShallow.w * (dot(n, uSun.xyz) - uSun.y);       // faces turned to the low sun behind us
  vec3 col = mix(body, refl, clamp(fres * uSeaHaze.w, 0.0, 1.0));
  // a few whitecaps on the steepest crests, where the wind patches are strong; never smaller than a few pixels
  float life = texture2D(uNoise, P * vec2(0.09, 0.15) + uNOff.xy).a;
  float capPx = float(d * d * (0.3 / FOC) / uPix.z);
  float cap = smoothstep(1.15, 1.9, hgt * uSea.w) * smoothstep(0.56, 0.7, life) * smoothstep(0.38, 0.62, r1.a);
  cap *= uFoam.w * smoothstep(1.5, 4.0, capPx) * smoothstep(0.35, 0.6, gust);
  col = mix(col, uFoam.rgb, cap);
  col = mix(col, uShallow.rgb, uSeaNear.w * smoothstep(BEACHY - 50.0, BEACHY + 6.0, float(w.y)));
  col = mix(col, uSeaHaze.rgb, uSeaFar.w * exp(-float(d) * 0.2));
  gl_FragColor = vec4(col, cover);
}`;
  // Reflection-map blur: 9 taps along v (one source texel apart, gaussian sigma 2.2 taps); the 2:1 reduction adds a
  // 2x2 box through bilinear filtering.
  const BLUR_W = (() => { const w = [0, 1, 2, 3, 4].map(i => Math.exp(-i * i / (2 * 2.2 * 2.2))), s = w[0] + 2 * (w[1] + w[2] + w[3] + w[4]); return w.map(x => x / s); })();
  const BLUR_FS = `precision mediump float;
#ifdef GL_FRAGMENT_PRECISION_HIGH
varying highp vec2 vW;
#else
varying mediump vec2 vW;
#endif
uniform sampler2D uSrc;
uniform vec4 uStep;              // xy: one tap step in source uv
void main() {
  vec2 s = uStep.xy;
  vec4 c = texture2D(uSrc, vW) * ${f1(BLUR_W[0])};
${[1, 2, 3, 4].map(i => `  c += (texture2D(uSrc, vW + s * ${f1(i)}) + texture2D(uSrc, vW - s * ${f1(i)})) * ${f1(BLUR_W[i])};`).join('\n')}
  gl_FragColor = c;
}`;

  /* ---------------- textures (generated once, deterministic, in slices) ---------------- */
  function rng(seed) {
    let a = seed >>> 0;
    return () => { a = (a + 0x6D2B79F5) >>> 0; let x = a; x = Math.imul(x ^ (x >>> 15), x | 1); x ^= x + Math.imul(x ^ (x >>> 7), x | 61); return ((x ^ (x >>> 14)) >>> 0) / 4294967296; };
  }
  function lattice(r, P) { const g = new Float32Array(P * P * 2); for (let i = 0; i < P * P; i++) { const a = r() * TAU; g[i * 2] = Math.cos(a); g[i * 2 + 1] = Math.sin(a); } return g; }
  // adds amp * tileable gradient noise of period P (lattice cells across the N x N texture) to out
  function addNoise(out, N, g, P, amp) {
    const i0 = new Int32Array(N), i1 = new Int32Array(N), fr0 = new Float64Array(N), sm = new Float64Array(N);
    for (let x = 0; x < N; x++) { const u = x / N * P, xi = Math.floor(u), f = u - xi; i0[x] = xi % P; i1[x] = (xi + 1) % P; fr0[x] = f; sm[x] = f * f * f * (f * (f * 6 - 15) + 10); }
    for (let y = 0; y < N; y++) {
      const r0 = i0[y] * P, r1 = i1[y] * P, fy = fr0[y], fy1 = fy - 1, v = sm[y], row = y * N;
      for (let x = 0; x < N; x++) {
        const fx = fr0[x], fx1 = fx - 1, u = sm[x];
        const a = (r0 + i0[x]) << 1, b = (r0 + i1[x]) << 1, c = (r1 + i0[x]) << 1, e = (r1 + i1[x]) << 1;
        const n00 = g[a] * fx + g[a + 1] * fy, n10 = g[b] * fx1 + g[b + 1] * fy;
        const n01 = g[c] * fx + g[c + 1] * fy1, n11 = g[e] * fx1 + g[e + 1] * fy1;
        const top = n00 + (n10 - n00) * u, bot = n01 + (n11 - n01) * u;
        out[row + x] += amp * (top + (bot - top) * v);
      }
    }
  }
  function fbmInto(D, base, oct, gain) { D.f.fill(0); for (let o = 0; o < oct; o++) { const P = base << o; addNoise(D.f, D.N, lattice(D.r, P), P, Math.pow(gain, o)); } }
  function normalise(f, out, ch, N) {
    let lo = 1e9, hi = -1e9; for (let i = 0; i < N * N; i++) { const v = f[i]; if (v < lo) lo = v; if (v > hi) hi = v; }
    const k = 255 / (hi - lo || 1); for (let i = 0; i < N * N; i++) out[i * 4 + ch] = Math.round((f[i] - lo) * k);
  }
  // cumulus: clusters of round puffs with flat bases, domed in the middle (deck texture: u across, v away)
  function clouds(D, k0, k1) {
    const {N, r, cl} = D;
    for (let k = k0; k < k1; k++) {
      const cu = r(), cv = r(), w = .035 + .085 * Math.pow(r(), 1.3), hgt = w * (.7 + .5 * r()), tone = r();
      const nb = 3 + Math.round(w * 80);
      for (let b = 0; b < nb; b++) {
        const t = ((b + .5) / nb) * 2 - 1 + (r() - .5) * .3, dome = Math.sqrt(Math.max(0, 1 - t * t));
        const rad = w * (.2 + .28 * dome) * (.8 + .4 * r());
        const bu = cu + t * w, bv = cv - rad * .6 - hgt * dome * (.25 + .45 * r());
        const cx = bu * N, cy = bv * N, rr = rad * N, x0 = Math.floor(cx), y0 = Math.floor(cy), R = Math.ceil(rr * 2.45);
        for (let dy = -R; dy <= R; dy++) {
          const vv = (y0 + dy) / N, cut = 1 - sstep(cv - .004, cv + .007, vv);
          if (cut <= 0) continue;
          const y = ((y0 + dy) % N + N) % N, fy = (y0 + dy - cy) / rr, top = Math.min(1, Math.max(0, (cv - vv) / (hgt + rad)));
          const gy = Math.exp(-fy * fy) * cut;
          if (gy < .003) continue;
          for (let dx = -R; dx <= R; dx++) {
            const fx = (x0 + dx - cx) / rr, g = Math.exp(-fx * fx) * gy;
            if (g < .003) continue;
            const i = y * N + ((x0 + dx) % N + N) % N;
            cl.D[i] += g; cl.Tt[i] += g * top; cl.Tv[i] += g * tone;
          }
        }
      }
    }
  }
  function cloudPack(D) {
    const {N, cl, cloud, noise} = D;
    for (let i = 0; i < N * N; i++) {
      cloud[i * 4] = Math.round(255 * (1 - Math.exp(-cl.D[i] * 1.3)));
      cloud[i * 4 + 1] = cl.D[i] > 1e-4 ? Math.round(255 * cl.Tt[i] / cl.D[i]) : 0;
      cloud[i * 4 + 2] = cl.D[i] > 1e-4 ? Math.round(255 * cl.Tv[i] / cl.D[i]) : 128;
      cloud[i * 4 + 3] = 255;
    }
    // quantiles of the cloud potential (r + detail), so `cover` maps to a threshold
    const pot = new Float32Array(N * N);
    for (let i = 0; i < N * N; i++) { const c = cloud[i * 4] / 255; pot[i] = c + (noise[((i * 7) % (N * N)) * 4 + 1] / 255 - .5) * .22 * (.4 + c); }
    pot.sort(); D.potQ = new Float32Array(33); for (let i = 0; i <= 32; i++) D.potQ[i] = pot[Math.min(N * N - 1, Math.round(i / 32 * (N * N - 1)))];
    D.cl = null;
  }
  // ripples: a sum of short waves with integer wave numbers (tileable), crests mostly across the view
  function rippleComps(D) {
    const r = D.r, comps = D.comps = [];
    for (let i = 0; i < 36; i++) {
      const km = 4 + Math.pow(r(), 1.4) * 30, ang = (r() - .5) * 1.2 + (r() < .25 ? (r() - .5) * 1.6 : 0);
      let m = Math.round(km * Math.sin(ang)), n = Math.round(km * Math.cos(ang)); if (!m && !n) n = 4;
      comps.push({m, n, a: 1 / Math.pow(Math.hypot(m, n), 1.5), p: r() * TAU});
    }
    D.hx = new Float32Array(D.N * D.N); D.hy = new Float32Array(D.N * D.N); D.hh = new Float32Array(D.N * D.N);
  }
  function ripples(D, i0, i1) {
    const {N, hx, hy, hh} = D, ca = new Float32Array(N), sa = new Float32Array(N), cb = new Float32Array(N), sb = new Float32Array(N);
    for (let ci = i0; ci < i1; ci++) {
      const c = D.comps[ci];
      for (let i = 0; i < N; i++) { const a = TAU * c.m * i / N, b = TAU * c.n * i / N + c.p; ca[i] = Math.cos(a); sa[i] = Math.sin(a); cb[i] = Math.cos(b); sb[i] = Math.sin(b); }
      const ax = c.a * TAU * c.m / N, ay = c.a * TAU * c.n / N, aa = c.a;
      for (let y = 0; y < N; y++) {
        const cby = cb[y], sby = sb[y], row = y * N;
        for (let x = 0; x < N; x++) {
          const C = ca[x] * cby - sa[x] * sby, S = sa[x] * cby + ca[x] * sby, i = row + x;
          hh[i] += aa * C; hx[i] -= ax * S; hy[i] -= ay * S;
        }
      }
    }
  }
  function rippleFinish(D) {
    const {N, hx, hy, hh, wave} = D;
    let ms = 0, mh = 0; for (let i = 0; i < N * N; i++) { ms = Math.max(ms, Math.abs(hx[i]), Math.abs(hy[i])); mh = Math.max(mh, Math.abs(hh[i])); }
    for (let i = 0; i < N * N; i++) { wave[i * 4] = Math.round(127.5 + hx[i] / ms * 127); wave[i * 4 + 1] = Math.round(127.5 + hy[i] / ms * 127); wave[i * 4 + 2] = Math.round(127.5 + hh[i] / mh * 127); }
    D.hx = D.hy = D.hh = D.comps = null;
    fbmInto(D, 16, 3, .6); normalise(D.f, wave, 3, N);
    for (let i = 0; i < D.hash.length; i++) D.hash[i] = Math.floor(D.r() * 256);
    D.f = null;
  }
  let D = null;
  const DATA_STEPS = [
    () => { const N = 256; D = {N, r: rng(1814), f: new Float64Array(N * N), noise: new Uint8Array(N * N * 4), wave: new Uint8Array(N * N * 4), hash: new Uint8Array(64 * 64 * 4), cloud: new Uint8Array(N * N * 4), potQ: null, cl: {D: new Float32Array(N * N), Tt: new Float32Array(N * N), Tv: new Float32Array(N * N)}}; },
    () => { fbmInto(D, 2, 3, .5); normalise(D.f, D.noise, 0, D.N); },     // r: broad soft fbm (sky brushwork)
    () => { fbmInto(D, 8, 4, .55); normalise(D.f, D.noise, 1, D.N); },    // g: cloud detail
    () => { fbmInto(D, 4, 4, .5); normalise(D.f, D.noise, 2, D.N); },     // b: cirrus streaks
    () => { fbmInto(D, 4, 3, .5); normalise(D.f, D.noise, 3, D.N); },     // a: slow modulation
    () => clouds(D, 0, 14), () => clouds(D, 14, 28), () => clouds(D, 28, 40),
    () => cloudPack(D),
    () => { rippleComps(D); ripples(D, 0, 12); }, () => ripples(D, 12, 24), () => ripples(D, 24, 36),
    () => rippleFinish(D)
  ];
  let dataStep = 0, glStage = 0;

  /* ---------------- GL setup ---------------- */
  function initError(msg) { const e = new Error(msg); e.init = true; return e; }
  function shader(type, src) { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); return s; }
  function program(fs) {
    const p = gl.createProgram(), vs = shader(gl.VERTEX_SHADER, VS), f = shader(gl.FRAGMENT_SHADER, fs);
    gl.attachShader(p, vs); gl.attachShader(p, f); gl.bindAttribLocation(p, 0, 'aPos'); gl.linkProgram(p);
    return {p, vs, f};
  }
  function glCompile() {          // stage 0: context, then compile and link without waiting for the result
    if (!gl) {
      glc = api.canvas = document.createElement('canvas'); glc.width = glc.height = 16;
      const opts = {alpha: false, antialias: false, depth: false, stencil: false, premultipliedAlpha: false, preserveDrawingBuffer: false, failIfMajorPerformanceCaveat: !FORCE};
      gl = glc.getContext('webgl', opts) || glc.getContext('experimental-webgl', opts);
      if (!gl) throw initError(FORCE ? 'no WebGL' : 'no WebGL, or only a slow software renderer (?gl=1 forces it)');
      glc.addEventListener('webglcontextlost', e => { e.preventDefault(); lost = true; ready = false; api.ok = false; }, false);
      glc.addEventListener('webglcontextrestored', () => { lost = false; glStage = 0; capW = capH = 0; schedule(); }, false);
    }
    extPar = gl.getExtension('KHR_parallel_shader_compile');
    maxVP = gl.getParameter(gl.MAX_VIEWPORT_DIMS) || [4096, 4096];
    progs = {sky: program(SKY_FS), sea: program(SEA_FS), blur: program(BLUR_FS)};
  }
  function texture(unit, w, h, px, mip, filter, wrap) {
    gl.activeTexture(gl.TEXTURE0 + unit);
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, px);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mip ? gl.LINEAR_MIPMAP_LINEAR : filter);
    if (mip) gl.generateMipmap(gl.TEXTURE_2D);
    return t;
  }
  function glUpload() {           // stage 1 (after the data): textures, reflection-map framebuffers, the triangle
    vbo = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    const N = D.N;
    tex = {noise: texture(0, N, N, D.noise, true, gl.LINEAR, gl.REPEAT), hash: texture(1, 64, 64, D.hash, false, gl.NEAREST, gl.REPEAT),
      wave: texture(2, N, N, D.wave, true, gl.LINEAR, gl.REPEAT), cloud: texture(4, N, N, D.cloud, true, gl.LINEAR, gl.REPEAT), env: []};
    fbs = [];
    for (let i = 0; i < 4; i++) {
      const t = texture(ENV_UNIT[i], ENV_W >> i, ENV_H >> i, null, false, gl.LINEAR, gl.CLAMP_TO_EDGE);
      const fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, fb);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0);
      if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE && !gl.isContextLost()) throw initError('framebuffer incomplete');
      tex.env.push(t); fbs.push(fb);
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.disable(gl.DEPTH_TEST); gl.disable(gl.CULL_FACE); gl.disable(gl.DITHER);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  }
  const SKY_U = ['uRect', 'uPix', 'uNoise', 'uHash', 'uCloud', 'uSkyTop', 'uSkyMid', 'uSkyLow', 'uHaze', 'uBelt', 'uShadow', 'uCLit', 'uCShade', 'uCHigh', 'uCBase', 'uTwi', 'uCld', 'uCOff', 'uCOff2', 'uLight'];
  const SEA_U = ['uRect', 'uPix', 'uNoise', 'uWave', 'uEnv0', 'uEnv1', 'uEnv2', 'uEnv3', 'uSeaFar', 'uSeaNear', 'uShallow', 'uFoam', 'uSeaHaze', 'uPh', 'uROff', 'uNOff', 'uSea', 'uSun'];
  const BLUR_U = ['uRect', 'uSrc', 'uStep'];
  let waitCompile = false;
  function glFinish() {           // stage 2: check the programs (once compiled), find the uniforms
    if (extPar && !waitCompile) for (const k in progs) if (!gl.getProgramParameter(progs[k].p, extPar.COMPLETION_STATUS_KHR)) return false;
    const names = {sky: SKY_U, sea: SEA_U, blur: BLUR_U};
    for (const k in progs) {
      const pr = progs[k];
      if (!gl.getProgramParameter(pr.p, gl.LINK_STATUS)) {
        if (gl.isContextLost()) return false;
        throw initError(`${k} shader: ${gl.getShaderInfoLog(pr.f) || gl.getShaderInfoLog(pr.vs) || gl.getProgramInfoLog(pr.p) || 'link failed'}`);
      }
      for (const n of names[k]) pr[n] = gl.getUniformLocation(pr.p, n);
    }
    const {sky, sea, blur} = progs;
    gl.useProgram(sky.p); gl.uniform1i(sky.uNoise, 0); gl.uniform1i(sky.uHash, 1); gl.uniform1i(sky.uCloud, 4);
    gl.useProgram(sea.p); gl.uniform1i(sea.uNoise, 0); gl.uniform1i(sea.uWave, 2);
    gl.uniform1i(sea.uEnv0, ENV_UNIT[0]); gl.uniform1i(sea.uEnv1, ENV_UNIT[1]); gl.uniform1i(sea.uEnv2, ENV_UNIT[2]); gl.uniform1i(sea.uEnv3, ENV_UNIT[3]);
    gl.useProgram(blur.p); gl.uniform4f(blur.uRect, 0, 1, 1, 0);
    return true;
  }
  // Runs start-up steps until done or `budget` ms have passed. Data steps are pure JS; GL stages wait for a context.
  function pump(budget) {
    const t0 = performance.now();
    while (!dead && !ready) {
      let did = true;
      const s0 = performance.now();
      if (lost) did = false;
      else if (glStage === 0) { glCompile(); glStage = 1; }
      else if (dataStep < DATA_STEPS.length) DATA_STEPS[dataStep++]();
      else if (glStage === 1) { glUpload(); glStage = 2; }
      else if (glStage === 2) { if (glFinish()) { glStage = 3; becomeReady(); } else did = false; }
      const s1 = performance.now(); stats.initMs += s1 - s0; stats.sliceMs = Math.max(stats.sliceMs, s1 - s0);
      if (!did || s1 - t0 > budget) break;
    }
  }
  function becomeReady() {
    ready = true; capW = capH = 0;
    alpha = 0; alphaTarget = 1; fadeT = performance.now(); everReady = true;
    startT = lastT = winT = performance.now(); winN = winSum = 0; probe = 0; slowWins = 0; slowSum = 0;
    if (!FIXQ && !api.quality) { qi = (typeof devicePixelRatio === 'number' && devicePixelRatio >= 1.5) ? 2 : 3; }
    api.quality = FIXQ || QL[qi];
  }
  let timer = 0;
  function schedule() { if (!timer && !dead && !ready && typeof setTimeout === 'function') timer = setTimeout(tick, 0); }
  function tick() { timer = 0; try { pump(8); } catch (e) { fail(e); } schedule(); }
  // Finishes start-up at once (blocking), and skips the fade-in: for tests and captures that cannot wait.
  function prepare() {
    waitCompile = true;
    try { while (!dead && !ready && !lost) { const s = dataStep + glStage; pump(1e9); if (dataStep + glStage === s && !ready) break; } } catch (e) { fail(e); }
    if (ready && !probe) alpha = alphaTarget = 1;
    return ready;
  }
  function fail(e) { dead = true; ready = false; api.ok = false; api.error = String(e && e.message || e); release(); }
  function release() {            // once WebGL is given up, hand its memory back
    try { const x = gl && !gl.isContextLost() && gl.getExtension('WEBGL_lose_context'); if (x) x.loseContext(); } catch (e) { /* nothing to free */ }
  }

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
  const isHex = s => typeof s === 'string' && s.length === 7 && s.charCodeAt(0) === 35;
  const pick = (a, b) => isHex(a) ? a : b;   // optional override
  const sstep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const fr = x => x - Math.floor(x);
  const WHITE = new Float32Array([1, 1, .98]), SEAGREEN = new Float32Array([.42, .69, .62]);
  const phU = new Float32Array(Math.ceil(NSW / 4) * 4);
  const drift = new Float64Array(4); let driftT = NaN;
  const L = {};   // per-frame lighting values
  const GL_COVER = .62;

  function lighting(P, t) {
    Scene2D.skyParams(P, L);           // sun, twilight bands, haze strength, cover, wind, cirrus, night, stars
    const dusk = L.dusk, sunAz = L.sunAz, sunEl = L.sunEl, cover = L.cover, wind = L.wind, mo = Scene2D.motion(), tm = t * mo;
    const az = sunAz * Math.PI / 180, el = sunEl * Math.PI / 180;
    L.sx = Math.cos(el) * Math.sin(az); L.sy = Math.sin(el); L.sz = Math.cos(el) * Math.cos(az);
    const ll = Math.hypot(L.sx, L.sy) || 1;
    L.lx = L.sx / ll; L.ly = -L.sy / ll; L.dir = Math.min(1, ll * 1.25) * (1 - L.night);
    // cover -> threshold through the measured distribution of the cloud potential. The deck is seen in perspective,
    // so it covers more of the frame than of the deck: GL_COVER brings the frame's cover to the palette's (art-spec
    // 1.6), about what the 2D painter's cumulus cover.
    const qx = clamp(1 - cover * GL_COVER, 0, 1) * 32, qa = Math.floor(Math.min(31, qx));
    L.th = D.potQ[qa] + (D.potQ[qa + 1] - D.potQ[qa]) * (qx - qa);
    L.wind = wind; L.dusk = dusk; L.sunEl = sunEl;
    // colours
    L.top = col('skyTop', pick(P.glSkyTop, P.skyTop), '#3f78b8'); L.mid = col('skyMid', pick(P.glSkyMid, P.skyMid), '#8fbde0');
    L.low = col('skyLow', pick(P.glSkyLow, P.skyLow), '#ebe6d2'); L.cb = col('cloudBase', P.cloudBase, P.cloudShade);
    L.far = col('seaFar', P.seaFar, '#5a93b0'); L.near = col('seaNear', P.seaNear, '#1d4f6e');
    L.cl = col('cloud', P.cloud, '#ffffff'); L.cs = col('cloudShade', P.cloudShade, '#c3d2e2');
    L.beltC = col('belt', P.belt, '#dfa4ad'); L.shadC = col('shadowBand', P.shadowBand, '#66709a');
    L.haze = isHex(P.haze) ? col('haze', P.haze, L.low) : mix3(slot('haze'), L.low, mix3(slot('haze0'), L.shadC, WHITE, .22), .9 * L.shadow);
    L.seaHaze = mix3(slot('seaHaze'), L.haze, L.far, .5);
    L.shallow = isHex(P.shallow) ? col('shallow', P.shallow, L.near) : mix3(slot('shallow'), L.near, SEAGREEN, .5 * (1 - .55 * dusk));
    L.foam = mix3(slot('foam'), mix3(slot('foam0'), L.cl, WHITE, .5), L.cs, .35 * dusk);
    L.high = mix3(slot('high'), mix3(slot('high0'), L.cl, WHITE, .35 * (1 - dusk)), L.beltC, .45 * L.belt);
    // Cloud drift is integrated (a change of wind changes the speed, never the position); a stall or a jump of the
    // clock moves the clouds by at most a tenth of a second. Everything else is a plain function of t, wrapped here
    // in double precision so the shaders only see small numbers.
    // The deck moves right (a decreasing texture offset): about 1.7 px/s near the horizon, 2.9 px/s at the top.
    const sp = (.6 + wind) / 1.15 * mo;
    if (!(driftT === driftT)) { drift[0] = fr(-t * .0015 * sp); drift[1] = fr(t * .00015 * mo); drift[2] = fr(-t * .0022 * sp); drift[3] = fr(-t * .0011 * mo); }
    else { const dt = clamp(t - driftT, 0, .1); drift[0] = fr(drift[0] - dt * .0015 * sp); drift[1] = fr(drift[1] + dt * .00015 * mo); drift[2] = fr(drift[2] - dt * .0022 * sp); drift[3] = fr(drift[3] - dt * .0011 * mo); }
    driftT = t;
    L.ci0 = fr(-tm * .0012); L.ci1 = fr(tm * .0004); L.br0 = fr(tm * .0007);
    L.tw0 = (tm * 1.9) % TAU; L.tw1 = (tm * 3.1) % TAU;
    L.r0 = fr(-tm * .02); L.r1 = fr(tm * .03); L.r2 = fr(-tm * .03); L.r3 = fr(tm * .04);
    L.n0 = fr(tm * .0045); L.n1 = fr(-tm * .021); L.n2 = fr(-tm * .0025); L.n3 = fr(-tm * .0042);
    for (let i = 0; i < NSW; i++) { const s = SWELL[i]; phU[i] = (s.ph0 + (s.om * tm) % TAU) % TAU; }
    L.swell = .45 + wind * 1.1;
  }

  /* ---------------- quality tuner, and the comparison with the 2D painter ---------------- */
  let qi = 2, lastT = 0, winT = 0, winN = 0, winSum = 0, goodWins = 0, slowWins = 0, slowSum = 0, coolUntil = 0;
  let ceilIdx = QL.length - 1, ceilUntil = 0, ceilWait = 30000, riseT = -1e9, startT = 0;
  let probe = 0, probes = 0, probeAfter = 0, glMean = 0;    // probe: 0 off, 1 fading out, 2 timing the 2D painter, 3 fading in
  function newWindow(now) { winN = 0; winSum = 0; winT = now; }
  // Settings.get('quality'): the range of levels the tuner may use (R11)
  let qMode = 'auto', qLo = 0, qHi = QL.length - 1;
  function qualityMode() {
    const v = Settings.get('quality'), m = v === 'low' || v === 'high' ? v : 'auto';
    if (m !== qMode) {
      qMode = m; qLo = m === 'high' ? 3 : 0; qHi = m === 'low' ? 1 : QL.length - 1;
      if (m === 'high' && qi < 5) qi = 5;
      qi = Math.max(qLo, Math.min(qHi, qi)); api.quality = FIXQ || QL[qi]; coolUntil = 0;
    }
  }
  function tune(now) {
    if (FIXQ) return;
    const dt = now - lastT; lastT = now;
    if (dt <= 0 || dt > 250 || now - startT < 2500 || (probe !== 2 && alpha < 1)) { newWindow(now); return; }
    winN++; winSum += dt;
    if (now - winT < 1500 || winN < 20) return;
    const mean = winSum / winN; newWindow(now);
    if (probe === 2) {              // the 2D painter's window: keep it only if it is clearly faster
      probes++;
      if (mean < glMean * .85) fail(`slow: WebGL frames ${glMean.toFixed(1)} ms, 2D ${mean.toFixed(1)} ms`);
      else { probe = 3; alphaTarget = 1; probeAfter = now + 120000; slowWins = 0; slowSum = 0; }
      return;
    }
    if (probe || now < coolUntil) return;
    if (mean > 21) {
      goodWins = 0;
      if (qi > qLo) {
        ceilWait = now - riseT < 8000 ? Math.min(240000, ceilWait * 2) : 30000;   // the level just reached failed again
        qi--; ceilIdx = qi; ceilUntil = now + ceilWait; coolUntil = now + 1500; slowWins = 0; slowSum = 0;
      } else if (!FORCE && qMode === 'auto' && probes < 2 && now > probeAfter) {
        slowSum += mean;
        if (++slowWins >= 3) { glMean = slowSum / slowWins; probe = 1; alphaTarget = 0; }
      }
    } else {
      slowWins = 0; slowSum = 0;
      if (mean < 17.8) {
        if (++goodWins >= 3 && qi < qHi && (qi < ceilIdx || now > ceilUntil)) { qi++; riseT = now; goodWins = 0; coolUntil = now + 1500; }
      } else goodWins = 0;
    }
    api.quality = QL[qi];
  }

  /* ---------------- per frame ---------------- */
  function setSkyFrame(u) {       // uniforms shared by both sky passes
    gl.uniform4f(u.uSkyTop, L.top[0], L.top[1], L.top[2], L.tw0); gl.uniform4f(u.uSkyMid, L.mid[0], L.mid[1], L.mid[2], L.tw1);
    gl.uniform4f(u.uSkyLow, L.low[0], L.low[1], L.low[2], L.midH);
    gl.uniform4f(u.uHaze, L.haze[0], L.haze[1], L.haze[2], 0); gl.uniform4f(u.uBelt, L.beltC[0], L.beltC[1], L.beltC[2], 0);
    gl.uniform4f(u.uShadow, L.shadC[0], L.shadC[1], L.shadC[2], 0); gl.uniform4f(u.uCLit, L.cl[0], L.cl[1], L.cl[2], 0);
    gl.uniform4f(u.uCShade, L.cs[0], L.cs[1], L.cs[2], 0); gl.uniform4f(u.uCHigh, L.high[0], L.high[1], L.high[2], 0);
    gl.uniform4f(u.uCBase, L.cb[0], L.cb[1], L.cb[2], 0);
    gl.uniform4f(u.uTwi, L.belt, L.shadow, L.hs, L.anti);
    gl.uniform4f(u.uCOff, drift[0], drift[1], drift[2], drift[3]);
    gl.uniform4f(u.uCOff2, L.ci0, L.ci1, L.br0, 0);
  }
  function setSkyPass(u, x0, y0, x1, y1, pxw, pxh, full, eff) {
    gl.uniform4f(u.uRect, x0, y0, x1, y1);
    gl.uniform4f(u.uPix, pxw, pxh, full ? 1 : 0, eff);
    gl.uniform4f(u.uCld, L.th, Math.log2(eff / pxh), L.cirrus, L.hazeK);
    gl.uniform4f(u.uLight, L.lx, L.ly, L.dir, full ? L.stars : 0);
  }
  function setSea(u, x0, y0, x1, y1, pxw, pxh, eff) {
    gl.uniform4f(u.uRect, x0, y0, x1, y1);
    gl.uniform4f(u.uPix, pxw, pxh, eff, Math.log2(eff / pxh) + RIP_BIAS);
    gl.uniform4f(u.uSeaFar, L.far[0], L.far[1], L.far[2], .3);
    gl.uniform4f(u.uSeaNear, L.near[0], L.near[1], L.near[2], .45);
    gl.uniform4f(u.uShallow, L.shallow[0], L.shallow[1], L.shallow[2], .35 * Math.max(0, Math.cos(L.sunEl * Math.PI / 180)));
    gl.uniform4f(u.uFoam, L.foam[0], L.foam[1], L.foam[2], Math.min(1, L.wind * 1.6));
    gl.uniform4f(u.uSeaHaze, L.seaHaze[0], L.seaHaze[1], L.seaHaze[2], .85);
    gl.uniform4fv(u.uPh, phU);
    gl.uniform4f(u.uROff, L.r0, L.r1, L.r2, L.r3);
    gl.uniform4f(u.uNOff, L.n0, L.n1, L.n2, L.n3);
    gl.uniform4f(u.uSea, .1 + .15 * L.wind, L.swell, .3, 1 / (SWELL_RMS * L.swell));
    gl.uniform4f(u.uSun, L.sx, L.sy, L.sz, 0);
  }
  // Under WebGL while it starts or fades: the 2D painter (scene.js), which WebGL then fades in over.
  function paintUnder(c, P, t) { drawSky(c, P, t); drawSea(c, P, t); }

  function draw(c, P, t, cam) {
    if (dead) return false;
    try {
      if (!P || typeof P !== 'object') P = {};
      if (typeof t !== 'number' || !isFinite(t)) t = 0;
      const now = performance.now();
      if (!ready) {
        if (!lost) { try { pump(6); } catch (e2) { fail(e2); return false; } }
        if (!ready) { api.ok = false; if (everReady || dead || lost) return false; c.save(); paintUnder(c, P, t); c.restore(); return true; }
      }
      if (lost || gl.isContextLost()) { api.ok = false; return false; }
      qualityMode();
      tune(now);
      // fades: start-up, after a restored context, and around the comparison with the 2D painter
      const fdt = Math.min(50, Math.max(0, now - fadeT)); fadeT = now;
      alpha = alpha < alphaTarget ? Math.min(alphaTarget, alpha + fdt / FADE_MS) : Math.max(alphaTarget, alpha - fdt / FADE_MS);
      if (probe === 1 && alpha <= 0) { probe = 2; newWindow(now); }
      if (probe === 3 && alpha >= 1) { probe = 0; newWindow(now); }
      if (probe === 2) { api.ok = false; return false; }
      // the visible world rectangle and its device-pixel density, from the current 2D transform
      let a, e, dd, f;
      if (c.getTransform) { const m = c.getTransform(); a = m.a; dd = m.d; e = m.e; f = m.f; }
      else { const z = cam && cam.z || 1, s = view.s * view.dpr * z; a = dd = s; e = view.ox + (CX - (cam ? cam.x : CX) * z) * view.s * view.dpr; f = view.oy + (CY - (cam ? cam.y : CY) * z) * view.s * view.dpr; }
      if (!(a > 0 && dd > 0)) return false;
      let x0 = -e / a, x1 = (c.canvas.width - e) / a, y0 = -f / dd, y1 = (c.canvas.height - f) / dd;
      let dpr = typeof devicePixelRatio === 'number' && devicePixelRatio > 0 ? devicePixelRatio : 1;
      if (typeof view === 'object' && view && view.s > 0) {
        // the letterboxed frame and the opaque music strip below it (8 device px of slack for the screen shake)
        const k = view.s * (view.dpr || 1), sl = 8, strip = (typeof HW_Y === 'number' ? HW_Y - 3 : H);
        x0 = Math.max(x0, (view.ox - sl - e) / a); x1 = Math.min(x1, (view.ox + W * k + sl - e) / a);
        y0 = Math.max(y0, (view.oy - sl - f) / dd); y1 = Math.min(y1, (view.oy + strip * k + sl - f) / dd);
        dpr = view.dpr || dpr;
      }
      x0 = Math.max(0, x0); x1 = Math.min(W, x1); y0 = Math.max(0, y0); y1 = Math.min(SEA_Y1, y1);
      if (x1 - x0 < .01 || y1 - y0 < .01) { api.ok = true; return true; }
      let q = FIXQ || QL[qi];
      const lim = Math.min((maxVP[0] - 2 * MARGIN - 16) / ((x1 - x0) * a), (maxVP[1] - 2 * MARGIN - 16) / ((y1 - y0) * dd));
      if (q > lim) q = Math.max(.05, lim);
      const gw = Math.max(1, Math.ceil((x1 - x0) * a * q)), gh = Math.max(1, Math.ceil((y1 - y0) * dd * q));
      const pxw = (x1 - x0) / gw, pxh = (y1 - y0) / gh, gw2 = gw + 2 * MARGIN, gh2 = gh + 2 * MARGIN;
      const eff = Math.max(pxh, REF_CSS * dpr / dd);           // the band-limit footprint, in world units
      // the GL canvas grows when needed and shrinks after 3 s of being much too big
      if (gw2 > capW || gh2 > capH) { capW = Math.max(gw2, capW) + 15 & ~15; capH = Math.max(gh2, capH) + 15 & ~15; glc.width = capW; glc.height = capH; overCap = 0; }
      else if (gw2 * gh2 * 1.25 < capW * capH) { if (++overCap > 180) { capW = gw2 + 15 & ~15; capH = gh2 + 15 & ~15; glc.width = capW; glc.height = capH; overCap = 0; } }
      else overCap = 0;
      if (gl.drawingBufferWidth < gw2 || gl.drawingBufferHeight < gh2) {   // the browser gave a smaller buffer
        if (qi > 0) qi--; qLo = Math.min(qLo, qi); api.quality = FIXQ || QL[qi]; capW = capH = 0; api.ok = false; return false;
      }
      lighting(P, t);
      const X0 = x0 - MARGIN * pxw, Y0 = y0 - MARGIN * pxh, X1 = x1 + MARGIN * pxw, Y1 = y1 + MARGIN * pxh;
      const {sky, sea, blur} = progs;
      gl.disable(gl.SCISSOR_TEST); gl.disable(gl.BLEND);
      // 1. the whole sky, small, as a reflection map for the sea, and its blurred copies
      gl.useProgram(sky.p); setSkyFrame(sky);
      const epw = (ENV_X1 - ENV_X0) / ENV_W, eph = (HZ - ENV_Y0) / ENV_H;
      gl.bindFramebuffer(gl.FRAMEBUFFER, fbs[0]); gl.viewport(0, 0, ENV_W, ENV_H);
      setSkyPass(sky, ENV_X0, ENV_Y0, ENV_X1, HZ, epw, eph, false, eph);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      gl.useProgram(blur.p);
      for (let i = 1; i < 4; i++) {
        gl.bindFramebuffer(gl.FRAMEBUFFER, fbs[i]); gl.viewport(0, 0, ENV_W >> i, ENV_H >> i);
        gl.uniform1i(blur.uSrc, ENV_UNIT[i - 1]); gl.uniform4f(blur.uStep, 0, 1 / (ENV_H >> (i - 1)), 0, 0);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      // 2. the visible sky and sea; the horizon row is shared (the sea blends over it by coverage)
      const vy = capH - gh2; gl.viewport(0, vy, gw2, gh2);
      gl.enable(gl.SCISSOR_TEST);
      const j = Math.floor((HZ - Y0) / pxh);          // row (from the top) holding the horizon
      const nSky = j < 0 ? 0 : Math.min(j + 1, gh2), nSea = j >= gh2 ? 0 : gh2 - Math.max(j, 0);
      if (nSky > 0) {
        gl.useProgram(sky.p); gl.scissor(0, vy + gh2 - nSky, gw2, nSky);
        setSkyPass(sky, X0, Y0, X1, Y1, pxw, pxh, true, eff);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
      }
      if (nSea > 0) {
        gl.useProgram(sea.p); gl.scissor(0, vy, gw2, nSea); gl.enable(gl.BLEND);
        setSea(sea, X0, Y0, X1, Y1, pxw, pxh, eff);
        gl.drawArrays(gl.TRIANGLES, 0, 3);
        gl.disable(gl.BLEND);
      }
      gl.disable(gl.SCISSOR_TEST);
      // 3. into the 2D canvas, under the camera transform (over the start-up or 2D painter while fading)
      if (alpha < 1) { c.save(); paintUnder(c, P, t); c.globalAlpha = alpha; }
      const sm = c.imageSmoothingEnabled; c.imageSmoothingEnabled = true;
      c.drawImage(glc, MARGIN, MARGIN, gw, gh, x0, y0, x1 - x0, y1 - y0);
      c.imageSmoothingEnabled = sm;
      if (alpha < 1) c.restore();
      Scene2D.surf(c, P, t);          // the surf, swash and wet sand, shared with the 2D painter
      stats.gw = gw; stats.gh = gh; stats.capW = capW; stats.capH = capH; stats.eff = eff; stats.pix = pxh;
      stats.x0 = x0; stats.y0 = y0; stats.x1 = x1; stats.y1 = y1;
      api.ok = true; errRun = 0;
      return true;
    } catch (err) {
      // a failure while starting is final; a failing frame falls back to 2D, and five in a row give up
      if (err && err.init || ++errRun >= 5) fail(err);
      else api.error = 'frame: ' + String(err && err.message || err);
      api.ok = false;
      return false;
    }
  }

  if (!OFF && typeof document !== 'undefined') schedule();
  return api;
})();
