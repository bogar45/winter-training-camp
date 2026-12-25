'use strict';
/* The Army of Two: the land. Cedar Point at sea level with Scituate Light as built in 1811 (a tapering split-granite
   octagon and its small iron lantern), the keeper's Cape and yard, First Cliff across the harbor mouth, the beach, the
   two dunes, the eastern red cedars, a pitch pine and the September plants. Owner: W2a (land).
   Contracts (aot/contracts.md B.3): drawPoint, drawLighthouse(lamp), drawHouse(h), LAND_EARLY, drawShore,
   drawBackDune(between), drawFrontDune; backDuneY, frontDuneY and CEDARS are read by others.
   Looks, sizes and light: art-spec 1.1-1.5, 1.7, 2.1-2.6, 4.8 and 5; facts: bible 4, 5 and 9.1.
   How it is drawn (contracts.md B.7; art-spec 5.3, 5.4):
   - Static land is painted once per integer light state into Art.cache sprites and crossfaded by S.mix. Sharp sprites
     (the point with First Cliff, its boulders and the cast shadows of the tower and house; the tower; the house; the
     yard; each tree; the back dune's shrubs, in groups) use the two zoom buckets of B.7, 1x for z <= 1.15 and 2.6x
     above, built only when in view. The long strips (the beach and both dunes) are one 1x sprite each up to z 1.15;
     above it only their soft sand, dune shading and tree shadows stay a 1x sprite (at three quarters of the device
     scale on a dense screen, res()), and the small sharp things on them (wrack, shells, tufts, the posts) are
     painted live, culled to the view, the shrubs, goldenrod and log of the back dune from 2.6x sprites of their own.
   - The handover (xf): from z 2.45 to 2.75 (XF0, XF1) the sprites fade out over the same painters run live, culled
     to the view, from the two neighbouring states' palettes blended in sRGB at S.mix (memoized at 1/64 of mix),
     which is how the crossfade blends the sprites; from z 2.75 (the cutscenes' close shots) the land is all live
     but First Cliff, which keeps its 2.6x sprite behind its haze.
   - Detail by zoom (art-spec 1.2-1.4) is never cached: mortar courses and joints, shingle courses, glazing bars, door
     planks, brickwork and the fine edges of the trees are a live overlay that fades in over z 1.7-2.3 (the finest over
     2.4-3.1) on top of sprites and live painting alike, so nothing pops at z 1.15 or through the handover.
   - The sun line of art-spec 2.6 (mix 1.3-2) is a multiply pass over the tower and house, the same at every zoom.
   - Live every frame: the lamp (flames, warm panes, halo sprite), lit windows, the open door, chimney smoke, the
     beachgrass (six colour buckets per dune, R4), the goldenrod, a monarch in round 1. The surf on the bar, the point's
     waterline and the swash belong to the sea (W2b; art-spec 1.5, 3.8): the beach sprite is opaque from y BEACH + 4
     with a 3 px feathered top, and the point's land ends at the waterline (y 458).
   - Colours follow the art-spec 2.4 formula, computed here per state from LIGHT and TONES, because a sprite for state
     2 may be built while S.mix is 1 and Art.tone(name, n) has no state argument: tone(base, n, s) for the TONES
     materials (it reproduces every anchor of the 2.4 table), relight(colour, facet, s) for colours that art-spec gives
     as their afternoon look. No gradient, closure, array or colour string is made per frame in play: the palettes
     the live parts read are blended in place (a small set at every zoom, the full set only when painting live). */

// Render-order switch read by render.js (contracts.md B.3, G.4): true = art-spec 4.8, the point, tower, house and the
// story band 'point' before the harbor vessels (layers 7a-7d), and the fog at layer 12 after the beach.
const LAND_EARLY = true;

// The point, tower, house and yard are drawn at GEO's numbers (palettes.js, art-spec 1.1) written out in world units.
// GEO is contracted and does not move; if it ever does, say so at load (a warning, never a throw) so the drawing is
// moved with it.
if (GEO.TOWER.x !== 1188 || GEO.TOWER.base !== 452 || GEO.TOWER.top !== 386 || GEO.HOUSE.x0 !== 1081 || GEO.HOUSE.x1 !== 1143 ||
    GEO.HOUSE.eaves !== 426 || GEO.HOUSE.ridge !== 399 || GEO.DOOR.x !== 1112 || GEO.POINT.water !== 458 || GEO.FIRST_CLIFF.x0 !== 1212)
  console.warn('art-land: GEO differs from the coordinates the land is drawn at');

// The dune ridge lines (world y), read by W3 (the militia stand on backDuneY + 6) and W6. The same lines as before.
const backDuneY = x => 518 + Math.sin(x * .011) * 9 + Math.sin(x * .027 + 1) * 5;
const frontDuneY = x => { let y = 598; for (let i = 0; i < LANES.length; i++) y -= 30 * Math.exp(-Math.pow((x - LANES[i]) / 115, 2)); return y + Math.sin(x * .05) * 2; };

// The back-dune trees (art-spec 1.7): x the trunk, h ground to tip, w half the widest foliage width, y the ground at the
// trunk, front = drawn after the militia (between the rows, art-spec 4.8). x 160 is a pitch pine (pine: true), the rest
// eastern red cedars. x 1150 is the hiding cedar (contracts.md C.3 N5, GEO.HIDE_CEDAR: foliage within x 1122-1178,
// y 428-526, solid over x 1132-1168, y 440-458, its right edge left of x 1170 above y 455).
const CEDARS = [[30, 90, 18, 0], [98, 104, 20, 1], [160, 82, 16, 0], [462, 96, 19, 1], [515, 84, 17, 0], [818, 100, 20, 1],
  [858, 80, 16, 0], [GEO.HIDE_CEDAR.x0 + 28, 102, 28, 1], [1248, 72, 16, 0]].map(([x, h, w, f], i) => {
  const hide = x === GEO.HIDE_CEDAR.x0 + 28, y = hide ? GEO.HIDE_CEDAR.y1 + 4 : backDuneY(x) + (f ? 9 : 3);
  return {x, h: hide ? y - GEO.HIDE_CEDAR.y0 : h, w, y, front: !!f, hide, pine: i === 2, i};
});

// Everything else lives in this one namespace (code-map P3: one name per file).
const LandArt = {
  // Facet lighting terms per light state 0-3 (art-spec 2.4): right 235, front 280, left 325 degrees, roofs; 'ground'
  // is level land and dune faces turned to us (between the roofs and the front); 'shade' is skylight only.
  FAC: {R: [.78, .82, .45, .1], F: [.63, .93, .6, .1], L: [.11, .49, .35, .1], roof: [.85, .9, .55, .1],
    ground: [.8, .86, .52, .1], shade: [0, 0, 0, 0]},
  PAL: [null, null, null, null], RGB: [null, null, null, null], LT: [null, null, null, null], HX: [],
  // The palette keys the live parts read at every zoom: lit panes and door, grass, goldenrod, monarch and the detail
  // overlays. LP holds them blended at S.mix; FP holds every key, for painting live (the strips' sharp parts above
  // z 1.15, everything from the start of the handover, XF0). Both blend at the same 1/64 step of the mix, so a key
  // reads the same from either.
  LK: ['gb0', 'gb1', 'gb2', 'gb3', 'gb4', 'gb5', 'seed', 'goldStem', 'goldSh', 'goldLit', 'monarch', 'monarchD',
    'plank', 'plankLine', 'plankL', 'hinge', 'gJ', 'gJd', 'gLich', 'doorD', 'domeLit', 'fl0', 'fl1', 'fl2', 'wallLine',
    'wallDark', 'trim', 'roofLine', 'brickLine', 'brickL', 'logBark', 'woodD', 'bWet', 'cR3', 'pnLit', 'pnSh', 'lx', 'lf'],
  LP: {}, lq: -1, FP: {}, fq: -1, pv: 0,
  // the frame: zoom, device scale, mix (NaN-safe), detail fades, mode, reduced motion, forced cache builds
  z: 1, ds: 1, m: 0, a: 0, a2: 0, mode: '', mo: 1, fk: 1, fb: 0, FBM: 3, fc: -1, live: false, lv: false, ov: 1, ka: 1,
  // the handover from sprites to live paint (xf): it starts at z XF0 and is over at XF1, centred on z 2.6 where the
  // 2.6x sprites are drawn 1:1, and done before the cutscenes' close shots (I1.2 holds z 2.8 for 4.4 s)
  XF0: 2.45, XF1: 2.75,
  vx0: 0, vx1: 1280, vy0: 0, vy1: 720,
  H0: {smoke: 0, windows: 0, door: 0, extras: true},          // drawHouse's house when S.house is missing

  // ---- colour: the art-spec 2.4 formula in linear light (palette builds only; never per frame) ----
  lin(h) {
    const n = parseInt(h.slice(1), 16), o = [0, 0, 0];
    for (let i = 0; i < 3; i++) { const v = ((n >> (16 - 8 * i)) & 255) / 255; o[i] = v <= .04045 ? v / 12.92 : Math.pow((v + .055) / 1.055, 2.4); }
    return o;
  },
  hex(a) {
    let s = '#';
    for (let i = 0; i < 3; i++) {
      const v = clamp(a[i], 0, 1), c = Math.round(255 * (v <= .0031308 ? v * 12.92 : 1.055 * Math.pow(v, 1 / 2.4) - .055));
      s += (c < 16 ? '0' : '') + c.toString(16);
    }
    return s;
  },
  lt(s) {
    if (this.LT[s]) return this.LT[s];
    const L = LIGHT[s], f = this.lin(L.fill), k = this.lin(L.key), mf = Math.max(f[0], f[1], f[2]) || 1, mk = Math.max(k[0], k[1], k[2]) || 1;
    return (this.LT[s] = {E: L.E, sk: L.shadeK, f: [f[0] / mf, f[1] / mf, f[2] / mf], k: [k[0] / mk, k[1] / mk, k[2] / mk]});
  },
  // out(n) = E * base * (norm(fill) * shadeK * (1 - n) + norm(key) * n), channel i
  lf(s, n, i) { const o = this.lt(s); return o.E * (o.f[i] * o.sk * (1 - n) + o.k[i] * n); },
  tone(h, n, s) { const b = this.lin(h); for (let i = 0; i < 3; i++) b[i] *= this.lf(s, n, i); return this.hex(b); },
  // h is the afternoon look on a surface lit n0; the same surface in state s, lit ns
  rl(h, n0, s, ns) { const b = this.lin(h); for (let i = 0; i < 3; i++) b[i] *= this.lf(s, ns, i) / this.lf(0, n0, i); return this.hex(b); },
  relight(h, fac, s) { const F = this.FAC[fac]; return this.rl(h, F[0], s, F[s]); },

  // The palette of light state s: every colour the land uses, plus the light's numbers (shadows, key direction, rim).
  pal(s) {
    if (this.PAL[s]) return this.PAL[s];
    const L = LIGHT[s], F = this.FAC, day = s <= 1, G = TONES.granite;
    const R = (h, f) => this.relight(h, f, s), T = (h, n) => this.tone(h, n, s), hz = (h, k) => mix(h, L.haze, k);
    const P = (h, f) => hz(R(h, f), .08);                 // the point plane: a little aerial haze (about half a mile)
    const C = (h, f) => hz(R(h, f), .25);                 // First Cliff: 25% haze (art-spec 1.5)
    const p = {};
    // the tower: granite faces (art-spec 2.4 anchors) and their sunless versions (the sun line, 2.6); mortar joints
    // read light on the faces the key reaches and dark (shadowed grooves) on the others: fl0-fl2 say which
    p.gL = hz(T(G, F.L[s]), .08); p.gF = hz(T(G, F.F[s]), .08); p.gR = hz(T(G, F.R[s]), .08);
    const g0 = hz(T(G, 0), .08);
    p.gL0 = day ? g0 : p.gL; p.gF0 = day ? g0 : p.gF; p.gR0 = day ? g0 : p.gR;
    p.fl0 = F.L[s]; p.fl1 = F.F[s]; p.fl2 = F.R[s];
    p.gJ = P('#d6d0c3', 'F'); p.gJd = hz(T('#6a665e', F.L[s]), .08); p.gUnder = hz(T('#5e5a54', 0), .08);
    p.gStain = P('#8f8a80', 'F'); p.gLich = P('#8e9a86', 'L');
    p.door = P('#5a4632', 'L'); p.doorD = P('#3a2c1e', 'L'); p.hinge = P('#2b2520', 'L');
    p.ironF = P('#2b2b2b', 'F');
    p.glass = ['#2a2f35', '#2a2f35', '#252832', '#13151c'][s];
    // the lantern glazing: a little bluer than #2A2F35, so that the panes measure #2A2F35 (+-8) by day under both the
    // present post-processing and W5's lighter overlay (art-spec 1.3, H3; the integrator re-measures after W5 merges)
    p.lglass = ['#29323f', '#22303f', '#252832', '#13151c'][s];
    p.lglassR2 = mix(['#4a5560', '#565866', '#3a3c50', '#1b1f2e'][s], p.lglass, .5);   // the sky's reflection
    p.dome = P('#5a3a26', 'roof'); p.domeLit = P('#7a5236', 'R'); p.domeD = P('#3e281a', 'L');
    // the house: weathered shingle walls, silver-grey roof, brick chimney, plank door, small-paned sash
    p.wall = P('#a79c8b', 'F'); p.wallShade = P('#8c8274', 'shade'); p.wall0 = day ? p.wallShade : p.wall;
    p.wallLine = P('#6c6355', 'F'); p.wallLight = P('#bdb3a2', 'F'); p.wallDark = P('#877d6e', 'F');
    p.trim = P('#d8d2c2', 'F'); p.trimD = P('#a59f91', 'F');
    p.roof = P('#9a968e', 'roof'); p.roof0 = day ? hz(this.rl('#9a968e', .85, s, 0), .08) : p.roof;
    p.roofLit = P('#b3aea4', 'roof'); p.roofLine = P('#74706a', 'roof'); p.roofDark = P('#85817a', 'roof');
    p.brick = P('#8e4b3a', 'F'); p.brick0 = day ? hz(this.rl('#8e4b3a', .63, s, 0), .08) : p.brick;
    p.brickCap = P('#6e3a2d', 'roof'); p.brickLine = P('#6a3b2f', 'F'); p.brickL = P('#a8644d', 'F');
    p.brickR = P('#a85c47', 'R'); p.flash = P('#6c6c68', 'roof');
    p.plank = P('#5a4632', 'F'); p.plankLine = P('#3c2f22', 'F'); p.plankL = P('#725a40', 'F');
    p.found = P('#8f8a80', 'F'); p.foundLine = P('#5c5850', 'F');
    p.skyPane = ['#6e7c88', '#a08a72', '#4a4a5e', '#1b1f2b'][s];      // the panes mirror the western sky behind us
    // the yard
    p.wood = P('#8a7b66', 'F'); p.woodD = P('#5e5244', 'L');
    p.logEnd = P('#c2a47e', 'F'); p.logBark = P('#5a4634', 'F');
    p.vault = hz(T('#a29c90', F.F[s]), .08); p.vaultTop = hz(T('#aaa499', F.roof[s]), .08); p.vaultD = hz(T(G, F.L[s]), .08);
    // the point: sand at sea level, cobbles, boulders, foam, the shoal off its tip and the wrack along its shore
    p.sand = P('#dcc9a0', 'ground'); p.sandSh = P('#b9a27a', 'L'); p.sandWet = P('#a3927a', 'ground');
    p.sandPath = P('#e7d8b3', 'roof'); p.sandDk = P('#c4ae84', 'ground');
    p.shoal = mix(P('#c9b895', 'ground'), L.haze, .25); p.wrackP = P('#5e5a44', 'ground');
    p.cob1 = P('#9c948a', 'ground');
    p.bLit = P('#a39d92', 'R'); p.bBase = P('#7f7a72', 'F'); p.bWet = P('#5a5650', 'F');
    p.foam = s === 0 ? '#f4f2ea' : L.whitecap;
    p.grassP = P('#8a9a4e', 'ground'); p.grassPY = P('#c2a65a', 'ground'); p.seedP = P('#cdb47a', 'roof');
    p.goldP = hz(T(TONES.goldenrod, F.R[s]), .08);
    // First Cliff (art-spec 1.5), 25% toward the haze: mown fields with stubble, stone walls, an eroded scarp
    p.clScarp = C('#b59b72', 'R'); p.clScarpSh = C('#8e7756', 'L'); p.clRun = C('#6e5c44', 'L');
    p.clGrass = C('#7e8b55', 'ground'); p.clGrassSh = C('#5f6c3c', 'L'); p.clGrassLit = C('#9aa060', 'roof');
    p.clF1 = C('#a9a160', 'ground'); p.clF2 = C('#8d9a54', 'ground'); p.clF3 = C('#9b9a5c', 'ground');
    p.clHatchL = C('#c4ba7c', 'roof'); p.clHatchD = C('#6c7740', 'L');
    p.clWall = C('#86807a', 'L'); p.clWallLit = C('#bdb6aa', 'R');
    p.clHouse = C('#b0aca4', 'R'); p.clHouseSh = C('#8a867e', 'L'); p.clRoof = C('#55504a', 'roof'); p.clDark = C('#3a3430', 'F');
    p.clTree = C('#5a6a42', 'R'); p.clTreeD = C('#33402a', 'L'); p.clWet = C('#5e5444', 'F');
    // the beach (art-spec 1.5)
    p.bsDry = R(TONES.sand, 'ground'); p.bsDryL = R('#ecdcb3', 'roof'); p.bsSh = R('#c2ab80', 'L'); p.bsWet = R('#b49e7a', 'ground');
    p.bsSheen = mix(p.bsWet, L.haze, .5); p.shell = R('#d8cfbe', 'roof'); p.pebble = R('#8a8277', 'ground');
    p.wrack = R('#5e5a44', 'ground'); p.wrackL = R('#7c7356', 'ground');
    // the dunes
    p.dnTop = R('#e2cd9c', 'roof'); p.dnLit = R('#d6bf8e', 'ground'); p.dnMid = R('#c6ac7b', 'ground'); p.dnSh = R('#a68d61', 'L');
    p.dnHL = R('#efdfb8', 'roof'); p.dnHD = R('#9a8258', 'L');
    p.fdTop = R('#dcc394', 'roof'); p.fdLit = R('#cfb585', 'ground'); p.fdMid = R('#bca071', 'ground'); p.fdSh = R('#9c8257', 'L');
    p.fdDeep = R('#7c6643', 'shade');
    // the cedars: five foliage tones from the shade (#1F2E22) through the base (#2F4632) to the lit (#4C6A44) side,
    // and the sunlit tips (art-spec 1.7)
    p.cR0 = R('#1f2e22', 'shade'); p.cR2 = R(TONES.cedar, 'F'); p.cR4 = R('#4c6a44', 'R');
    p.cR1 = mix(p.cR0, p.cR2, .5); p.cR3 = mix(p.cR2, p.cR4, .5); p.cR5 = R('#62804f', 'R');
    p.cDeep = R('#121c15', 'shade'); p.cFleck = R('#5e5a34', 'R');
    p.bark = R('#6b3f2a', 'F'); p.barkL = R('#8f5c3f', 'R');
    // the pitch pine: needle tufts #3E5A36 on a dark plated trunk #4A3A2E
    p.pnSh = R('#2a3e26', 'shade'); p.pnBase = R('#3e5a36', 'F'); p.pnLit = R('#5f7d48', 'R');
    p.pnTrunk = R('#4a3a2e', 'F'); p.pnTrunkL = R('#6c5644', 'R');
    p.bay = R('#7d8b6a', 'F'); p.bayLit = R('#98a37f', 'R'); p.bayD = R('#56634a', 'shade'); p.bayBerry = R('#b9b8ae', 'roof');
    p.plum = R('#6f7a4e', 'F'); p.plumFruit = R('#5b3a5e', 'F'); p.plumBloom = R('#7d6086', 'R');
    const gb = ['#5c7036', '#7a9446', '#93a14e', '#aaa455', '#c2a65a', '#d6bd72'], gf = ['L', 'ground', 'ground', 'ground', 'ground', 'roof'];
    for (let i = 0; i < 6; i++) p['gb' + i] = R(gb[i], gf[i]);
    p.seed = R('#cdb47a', 'roof'); p.seedD = R('#a08a58', 'ground');
    p.goldLit = R('#f2cf55', 'R'); p.goldSh = R('#a8862a', 'L'); p.goldStem = R('#6e7f3e', 'F');
    p.post = R('#7a6a55', 'F'); p.postL = R('#978469', 'R'); p.postD = R('#53473a', 'L');
    p.smoke = R('#c8c4bc', 'roof'); p.monarch = R('#d8742a', 'R'); p.monarchD = R('#2a2018', 'F');
    // the light's numbers (blended linearly with the colours)
    p.shCol = L.shadow; p.shA = L.shadowA; p.cast = L.cast; p.castRel = L.castRel; p.castL = L.castL;
    p.lx = Math.sin(L.keyAz * Math.PI / 180); p.lf = -Math.cos(L.keyAz * Math.PI / 180);
    p.rim = L.rim; p.rimA = L.rimK; p.night = s === 3 ? 1 : 0;
    const rgb = {};
    for (const k in p) if (typeof p[k] === 'string') { const n = parseInt(p[k].slice(1), 16); rgb[k] = [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
    this.RGB[s] = rgb;
    return (this.PAL[s] = p);
  },
  // Blend the palette keys K (null: all of them) of the two states around mix m into o, in place.
  blend(o, K, m) {
    const q = Math.round(m * 64) / 64, a = Math.floor(q), b = a < 3 ? a + 1 : 3, f = q - a, A = this.pal(a), B = this.pal(b), RA = this.RGB[a], RB = this.RGB[b];
    if (K) for (let i = 0; i < K.length; i++) this.bk(o, K[i], A, B, RA, RB, f);
    else for (const k in A) this.bk(o, k, A, B, RA, RB, f);
  },
  bk(o, k, A, B, RA, RB, f) {
    const v = A[k];
    if (f === 0) { o[k] = v; return; }
    if (typeof v === 'number') { o[k] = v + (B[k] - v) * f; return; }
    const x = RA[k], y = RB[k], X = this.HX;
    o[k] = '#' + X[Math.round(x[0] + (y[0] - x[0]) * f)] + X[Math.round(x[1] + (y[1] - x[1]) * f)] + X[Math.round(x[2] + (y[2] - x[2]) * f)];
  },
  lp() { const q = Math.round(this.m * 64); if (q !== this.lq) { this.lq = q; this.blend(this.LP, this.LK, this.m); } return this.LP; },
  fp() { const q = Math.round(this.m * 64); if (q !== this.fq) { this.fq = q; this.blend(this.FP, null, this.m); this.pv++; } return this.FP; },
  // the palette for the live parts: FP once anything is painted live from it (the handover has begun), else LP
  pp() { return this.z > this.XF0 ? this.fp() : this.lp(); },

  // ---- the frame (every contracted function starts here) ----
  view() {
    const v = S.camView, z = v && v.z > 0 ? v.z : 1, m = S.mix;
    this.z = z; this.m = m >= 0 ? (m < 3 ? m : 3) : 0; this.ds = deviceScale();
    this.a = z <= 1.7 ? 0 : z >= 2.3 ? 1 : this.ss((z - 1.7) / .6);
    this.a2 = z <= 2.4 ? 0 : z >= 3.1 ? 1 : this.ss((z - 2.4) / .7);
    if (v) { this.vx0 = v.fx - CX / z; this.vx1 = v.fx + (W - CX) / z; this.vy0 = v.fy - CY / z; this.vy1 = v.fy + (H - CY) / z; }
    else { this.vx0 = 0; this.vx1 = W; this.vy0 = 0; this.vy1 = H; }
    this.mode = S.mode;
    const rm = !!Settings.get('reducedMotion'); this.mo = rm ? .3 : 1; this.fk = rm ? 0 : 1;
    if (S.clock !== this.fc) { this.fc = S.clock; this.fb = 0; }
    return z;
  },
  ss(u) { return u * u * (3 - 2 * u); },
  vis(x0, y0, x1, y1) { return x1 >= this.vx0 && x0 <= this.vx1 && y1 >= this.vy0 && y0 <= this.vy1; },

  // ---- sprites (Art.cache, contracts.md B.7) ----
  O1: {res: 1}, O2: {res: 2.6}, OS: {res: 1, soft: true}, OH: {res: 1, soft: true}, GBK: ['gb0', 'gb1', 'gb2', 'gb3', 'gb4', 'gb5'],
  // e = {n: [name 1x, name 2.6x], x, y, w, h (whole world units), paint, arg, soft, bits}: the element's sprite for
  // zoom z, crossfaded by S.mix. bits[b] records which light states bucket b has painted.
  // - A 2.6x sprite that has never been built waits while this frame has already built FBM sprites at once (the 1x
  //   one is drawn meanwhile), so a zoom into the point spreads its builds over a few frames.
  // - A cut into a light state the element has not been painted in (story, cards: S.mode is not 'play') frees the
  //   element's sprites so the new state builds at once (up to 2 x FBM elements a frame) instead of one per frame.
  sprite(c, e, z) {
    const m = this.m, a = Math.floor(m);
    let b = e.soft || z <= 1.15 ? 0 : 1, bb = e.bits[b];
    const fbm = this.mode === 'play' ? this.FBM : this.FBM * 2;
    if (b === 1 && bb === 0 && this.fb >= fbm) { b = 0; bb = e.bits[0]; }
    if (bb !== 0 && !(bb & (1 << a)) && this.mode !== 'play' && this.fb < fbm) { Art.cache.invalidate(e.n[b]); e.bits[b] = bb = 0; }
    if (bb === 0) this.fb++;
    const o = b ? this.O2 : e.soft ? this.OS : this.O1;
    o.res = this.res(e, b, this.ds);
    Art.cache.crossfade(c, e.n[b], m, e.x, e.y, e.w, e.h, e.mk[b], o);
  },
  // The scale of element e's sprite in bucket b at device scale ds. The strips' soft parts (sand, dune shading, tree
  // shadows) are only drawn above z 1.15, always magnified, so on a dense screen they keep SRS of its scale (never
  // less than one pixel per world unit): at DPR 2, 56% of the memory of the full scale for a barely softer hatching.
  SRS: .75,
  res(e, b, ds) { return b ? ds * 2.6 : e.soft ? Math.max(Math.min(ds, 1), ds * this.SRS) : ds; },
  el(name, x, y, w, h, paint, arg, soft) {
    const x0 = Math.floor(x), y0 = Math.floor(y), e = {n: ['land:' + name + '@1', 'land:' + name + '@3'], x: x0, y: y0,
      w: Math.ceil(x + w) - x0, h: Math.ceil(y + h) - y0, soft: !!soft, paint, arg, bits: [0, 0], mk: [null, null], bt: [0, 0], sl: 1};
    for (let b = 0; b < 2; b++) e.mk[b] = (g, gw, gh, key) => {
      g.setTransform(gw / e.w, 0, 0, gh / e.h, -e.x * gw / e.w, -e.y * gh / e.h);
      e.bits[b] |= 1 << key;
      LandArt[paint](g, LandArt.pal(key), arg);
    };
    return e;
  },
  // LandArt.prewarm(b, state, ms, rect) (contract note 9): builds ahead, behind a story card, the sprites a shot will
  // draw, so its first frame builds nothing. b 0: the 1x sprites (z up to 1.15), 1: the 2.6x ones and the strips' soft
  // parts (above it, until the handover ends at z 2.75: a shot held at 2.75 or closer paints the land live and needs
  // none); state the integer light state 0-3; rect {x0, y0, x1, y1} the shot's view in world units, taken
  // as at least the least view those sprites serve (grow()). Each missing sprite of an element in it is built through
  // Art.cache.get at the size sprite() asks for and flushed (getImageData) so its raster work is done now, not on the
  // cut. A call stops once ms is spent; after a first build it starts another only when that one's measured cost (from
  // an earlier build of the same sprite in another light) still fits in ms + 2. A heavy sprite (e.sl phases: the hiding
  // cedar, the back dune at 1x) is painted one phase a call into a canvas of its own (SL), then copied into the cache
  // whole, so no call holds a whole heavy build. It also stops when the cache's frame budget holds a build back (get()
  // builds at once only a family's first entry); so call it once a frame until it returns true: nothing left to build.
  prewarm(b, state, ms = 3, rect = this.R0) {
    const t0 = performance.now(), ds = deviceScale(), E = this.PW[b ? 1 : 0], s = state > 0 ? (state < 3 ? state | 0 : 3) : 0;
    const r = this.grow(rect, b), L = this.SL[s * 2 + (b ? 1 : 0)];
    let built = 0;
    // first the chimney smoke's puff and the lantern's halo (drawHouse, lamp): tiny, so they are tried but never hold
    // back the answer when the frame's build budget keeps them for later
    if (!(r.x1 < 1100 || r.x0 > 1226 || r.y1 < 330 || r.y0 > 420)) {
      const n = 52 * ds * (b ? 2 : 1);
      for (let j = 0; j < 2; j++) {
        const nm = j ? 'land:halo' : 'land:puff', key = j ? (b ? 1 : 0) : s, w = j ? n : 32;
        if (Art.cache.has(nm, key, w, w)) continue;
        const cv = Art.cache.get(nm, key, w, w, j ? this.haloSprite : this.puffSprite, this.OH);
        if (Art.cache.has(nm, key, w, w)) { cv.getContext('2d').getImageData(0, 0, 1, 1); built++; }
      }
    }
    for (let i = 0; i < E.length; i++) {
      const e = E[i], k = e.soft ? 0 : b ? 1 : 0;
      if (e.x > r.x1 || e.x + e.w < r.x0 || e.y > r.y1 || e.y + e.h < r.y0) continue;
      const res = this.res(e, k, ds), w = e.w * res, h = e.h * res;
      if (Art.cache.has(e.n[k], s, w, h)) continue;
      const o = k ? this.O2 : e.soft ? this.OS : this.O1;
      o.res = res;
      if (e.sl > 1) {
        // each phase, then the copy (one drawImage), alone at the top of a call
        const gw = Math.ceil(w), gh = Math.ceil(h);
        if (L.e !== e || L.k !== k || L.cv.width !== gw || L.cv.height !== gh) {
          L.e = e; L.k = k; L.ph = 0; L.cv = document.createElement('canvas'); L.cv.width = gw; L.cv.height = gh;
        }
        if (built > 0 || performance.now() - t0 >= ms) return false;
        if (L.ph < e.sl) {
          const g = L.cv.getContext('2d');
          g.setTransform(gw / e.w, 0, 0, gh / e.h, -e.x * gw / e.w, -e.y * gh / e.h);
          this.ph = L.ph; try { this[e.paint](g, this.pal(s), e.arg); } finally { this.ph = -1; }
          g.getImageData(0, 0, 1, 1); L.ph++;
          return false;
        }
        this.SLC = L;
        const cv = Art.cache.get(e.n[k], s, w, h, this.slCopy, o);
        if (!Art.cache.has(e.n[k], s, w, h)) return false;
        cv.getContext('2d').getImageData(0, 0, 1, 1);
        L.e = null; L.cv = null; built++;
        continue;
      }
      const t = performance.now() - t0;
      if (t >= ms || (built > 0 && (e.bt[k] <= 0 || t + e.bt[k] > ms + 2))) return false;
      const cv = Art.cache.get(e.n[k], s, w, h, e.mk[k], o);
      if (!Art.cache.has(e.n[k], s, w, h)) return false;
      cv.getContext('2d').getImageData(0, 0, 1, 1);
      e.bt[k] = performance.now() - t0 - t; built++;
    }
    L.e = null; L.cv = null;
    return true;
  },
  // the sliced build in progress for each light state and b (SL[state * 2 + b]; a caller may warm two states in
  // turn): element e, bucket k, the next phase ph, its canvas cv; SLC the one being copied into the cache; this.ph the
  // phase the painters draw (-1: all of it)
  SL: [0, 1, 2, 3, 4, 5, 6, 7].map(() => ({e: null, k: 0, ph: 0, cv: null})), SLC: null, ph: -1,
  slCopy(g, gw, gh, key) { const L = LandArt.SLC; g.drawImage(L.cv, 0, 0); L.e.bits[L.k] |= 1 << key; },
  // prewarm's rect: one smaller than the least view its sprites serve (b 1: z 2.6, where the 2.6x sprites are drawn
  // 1:1; b 0: z 1.15) is taken as the middle of such a view and grown to it about its center (the camera's focus
  // sits 305/z below a view's top and 415/z above its bottom: the height covers both ways of centering), then kept
  // inside the world as the camera is
  RG: {x0: 0, y0: 0, x1: 0, y1: 0},
  grow(r, b) {
    const G = this.RG, z = b ? 2.6 : 1.15, cx = (r.x0 + r.x1) / 2, cy = (r.y0 + r.y1) / 2;
    G.x0 = Math.min(r.x0, cx - 640 / z); G.x1 = Math.max(r.x1, cx + 640 / z);
    G.y0 = Math.min(r.y0, cy - 360 / z); G.y1 = Math.max(r.y1, cy + 415 / z);
    if (G.x0 < 0) { G.x1 -= G.x0; G.x0 = 0; } else if (G.x1 > W) { G.x0 = Math.max(0, G.x0 - (G.x1 - W)); G.x1 = W; }
    if (G.y0 < 0) { G.y1 -= G.y0; G.y0 = 0; } else if (G.y1 > H) { G.y0 = Math.max(0, G.y0 - (G.y1 - H)); G.y1 = H; }
    return G;
  },
  R0: {x0: 0, y0: 0, x1: W, y1: H},
  // Draw an element when it is in view: its sprite, live paint from z XF1 (this.live tells the painters to cull to
  // the view), and over the handover (XF0-XF1) the live paint under the fading sprite (xf); a far element (First
  // Cliff, behind 25% haze) keeps its 2.6x sprite. this.lv: painted live alone (the details drawn over a sprite are
  // then inline); this.ov: the weight of those details over the sprite. Returns whether anything was drawn.
  put(c, e, z) {
    if (!this.vis(e.x, e.y, e.x + e.w, e.y + e.h)) return false;
    const u = e.far ? 0 : this.xf(z);
    this.lv = u >= 1; this.ov = 1 - u;
    if (u > 0) {
      this.live = true;
      try { this[e.paint](c, this.fp(), e.arg); } finally { this.live = false; }
    }
    if (u < 1) { const ga = c.globalAlpha; c.globalAlpha = ga * (1 - u); this.sprite(c, e, z); c.globalAlpha = ga; }
    return true;
  },
  // How far zoom z is through the handover from sprites to live paint: 0 up to z XF0 (2.45), 1 from XF1 (2.75),
  // smoothstep between (AC8: nothing snaps at the old edge at 2.7)
  xf(z) { return z <= this.XF0 ? 0 : z >= this.XF1 ? 1 : this.ss((z - this.XF0) / (this.XF1 - this.XF0)); },
  // A strip (the beach, the dunes: element e, its soft part es; beach: it has tree shadows) for zoom z. Up to z 1.15
  // the whole strip's 1x sprite (play). Above that only the soft sand and dune shading come from a 1x sprite, where
  // upscaling does not show; the small sharp things on them (wrack, shells, tufts, shrubs, goldenrod, the log, the
  // posts) are painted live over it, culled to the view, so they stay crisp at every zoom; and over the handover the
  // soft sprite fades into the soft part painted live. The beach's tree shadows are in its soft sprite (under the
  // shells and wrack, paintBeach); painted live they fall over them, so they come last, at the handover's share.
  strip(c, e, es, beach, z) {
    if (!this.vis(e.x, e.y, e.x + e.w, e.y + e.h)) return false;
    if (z <= 1.15) { this.sprite(c, e, z); return true; }
    const u = this.xf(z), p = this.fp(), ga = c.globalAlpha;
    try {
      if (u > 0) { this.live = true; this[e.paint](c, p, 1); this.live = false; }
      if (u < 1) { c.globalAlpha = ga * (1 - u); this.sprite(c, es, z); c.globalAlpha = ga; }
      this.live = true; this[e.paint](c, p, 2);
      if (beach && u > 0) { this.ka = u; this[e.paint](c, p, 3); }
    } finally { this.live = false; this.ka = 1; c.globalAlpha = ga; }
    return true;
  },
  // the strips' vertical ramps: made per sprite build, or kept per blended palette while painting live
  GO: [null, null, null], gpv: [-1, -1, -1],
  grad(g, p, i) {
    if (this.live && this.gpv[i] === this.pv) return this.GO[i];
    let gr;
    if (i === 0) {
      gr = g.createLinearGradient(0, 489, 0, 545);
      gr.addColorStop(0, rgba(p.bsWet, 0)); gr.addColorStop(.055, p.bsWet); gr.addColorStop(.15, p.bsWet);
      gr.addColorStop(.3, p.bsDry); gr.addColorStop(.66, p.bsDry); gr.addColorStop(1, p.bsSh);
    } else if (i === 1) {
      gr = g.createLinearGradient(0, 500, 0, 604);
      gr.addColorStop(0, p.dnTop); gr.addColorStop(.2, p.dnLit); gr.addColorStop(.55, p.dnMid); gr.addColorStop(1, p.dnSh);
    } else {
      gr = g.createLinearGradient(0, 562, 0, HW_Y);
      gr.addColorStop(0, p.fdTop); gr.addColorStop(.25, p.fdLit); gr.addColorStop(.65, p.fdMid); gr.addColorStop(1, p.fdSh);
    }
    if (this.live) { this.GO[i] = gr; this.gpv[i] = this.pv; }
    return gr;
  },
  // the x range a strip paints: all of it into a sprite, the view (plus a margin) when live; and whether a band of
  // world y is worth painting (always into a sprite)
  xr0(m) { return this.live ? Math.max(0, Math.floor(this.vx0) - m) : 0; },
  xr1(m) { return this.live ? Math.min(W, Math.ceil(this.vx1) + m) : W; },
  yin(y0, y1) { return !this.live || (y1 >= this.vy0 && y0 <= this.vy1); },

  // ---- cast shadows (art-spec 2.5) for light p; k the ground foreshortening; false when there are none ----
  shear(g, p, y0, k) {
    if (p.cast < .02) return false;
    const r = p.castRel * Math.PI / 180, a = p.castL * Math.sin(r), d = p.castL * Math.cos(r) * k;
    g.translate(0, y0); g.transform(1, 0, a, d, 0, 0); g.translate(0, -y0);
    return true;
  },

  // ---- the sun line (art-spec 2.6) ----
  // While the sun sets behind the land at our backs (mix 1.3 to 1.6) its shadow climbs the tower and the house; from
  // 1.6 the golden-hour light is gone from them and fades into dusk by mix 2. One multiply pass per surface below the
  // line, over sprites and live paint alike: per surface the ratio between the blend with the sunless golden-hour colour
  // and the blend with the lit one (exact for the flat colours, close for their texture), memoized at 1/64 of mix.
  SLK: ['gL', 'gL0', 'gF', 'gF0', 'gR', 'gR0', 'wall', 'wall0', 'roof', 'roof0', 'brick', 'brick0'],
  SLM: ['', '', '', '', '', ''], slq: -1,
  sunLine(c, which) {
    const m = this.m; if (m <= 1.3 || m >= 2) return;
    const sl = Art.light().sunLine; if (!(sl < 1)) return;
    const q = Math.round(m * 64);
    if (q !== this.slq) {
      this.slq = q; this.pal(1); this.pal(2);
      const f = q / 64 - 1, w = 1 - f, R1 = this.RGB[1], R2 = this.RGB[2], X = this.HX;
      for (let i = 0; i < 6; i++) {
        const L1 = R1[this.SLK[i * 2]], U1 = R1[this.SLK[i * 2 + 1]], C2 = R2[this.SLK[i * 2]];
        let s = '#';
        for (let j = 0; j < 3; j++) s += X[Math.round(clamp((w * U1[j] + f * C2[j]) / Math.max(1, w * L1[j] + f * C2[j]), 0, 1) * 255)];
        this.SLM[i] = s;
      }
    }
    c.globalCompositeOperation = 'multiply';
    if (which === 0) {
      // the faces with their pieces of the ledge, then (once the line passes the ledge) the dome and its vent ball
      const yl = 366.5 + sl * 85.5, y = Math.max(386, yl);
      if (y < 452) for (let f = 0; f < 3; f++) {
        c.fillStyle = this.SLM[f]; c.beginPath(); this.tq(c, f, f + 1, y, 452.2);
        if (y < 388.1 && f !== 1) { const xe = this.ex(f === 0 ? 0 : 3, 387); c.rect(f === 0 ? xe - 1.6 : xe - .1, y, 1.7, 388.1 - y); }
        c.fill();
      }
      if (yl < 386) {
        c.fillStyle = this.SLM[4]; c.globalAlpha = clamp((386 - yl) / 8, 0, 1); c.beginPath();
        c.ellipse(1188, 373.2, 9, 4, 0, Math.PI, 2 * Math.PI); c.rect(1178.8, 372.8, 18.4, 1.1); c.moveTo(1189.4, 369.25); c.arc(1188, 369.25, 1.4, 0, 6.283);
        c.fill(); c.globalAlpha = 1;
      }
    } else {
      const y = 385 + sl * 67;
      if (y < 452) { c.fillStyle = this.SLM[3]; c.fillRect(1080.6, Math.max(426, y), 62.8, 452.2 - Math.max(426, y)); }
      if (y < 426.3) { c.fillStyle = this.SLM[4]; c.fillRect(1079, Math.max(399.6, y), 66, 426.3 - Math.max(399.6, y)); }
      if (y < 400.8) { c.fillStyle = this.SLM[5]; c.fillRect(1107.3, Math.max(385, y), 9.4, 400.8 - Math.max(385, y)); }
    }
    c.globalCompositeOperation = 'source-over';
  },

  // ---- the tower (art-spec 1.2) ----
  TE: [-18.95, -7.85, 7.85, 18.95, -11.95, -4.95, 4.95, 11.95],    // face edges at the base (y 452) and the top (386)
  DU0: .212, DU1: .788,                                            // the door across the left face (fractions)
  ex(i, y) { const T = this.TE; return 1188 + T[i] + (T[i + 4] - T[i]) * (452 - y) / 66; },
  // Quads trace clockwise on screen, as rect() and arc() do, so pieces added to one path (the ledge, the ragged block
  // ends) add up under the nonzero rule instead of cancelling where they overlap.
  tq(g, i, j, y0, y1) {          // the band of faces i..j between y0 (top) and y1 (bottom)
    g.moveTo(this.ex(i, y0), y0); g.lineTo(this.ex(j, y0), y0); g.lineTo(this.ex(j, y1), y1); g.lineTo(this.ex(i, y1), y1); g.closePath();
  },
  bq(g, f, y0, y1, u0, u1) {     // a block: fractions u0..u1 across face f, between y0 and y1
    const a1 = this.ex(f, y1), b1 = this.ex(f + 1, y1), a0 = this.ex(f, y0), b0 = this.ex(f + 1, y0);
    g.moveTo(a0 + (b0 - a0) * u0, y0); g.lineTo(a0 + (b0 - a0) * u1, y0); g.lineTo(a1 + (b1 - a1) * u1, y1); g.lineTo(a1 + (b1 - a1) * u0, y1); g.closePath();
  },
  fu(f, u, y) { const a = this.ex(f, y); return a + (this.ex(f + 1, y) - a) * u; },   // x at fraction u across face f
  // Painted batched by colour (one path per colour where the layering allows; contracts D, critic B3).
  paintTower(g, p) {
    const TC = this.TC, J = this.TJ, JI = this.TJI, nc = TC.length - 1, U0 = this.DU0, U1 = this.DU1;
    const xl0 = this.ex(0, 387) - 1.5, xl1 = this.ex(1, 387) - .5, xl2 = this.ex(2, 387) + .5, xl3 = this.ex(3, 387) + 1.5;
    // the three faces as flat facets (never a smooth cylinder), each with its piece of the narrow ledge and, on the
    // outer faces, the ragged ends of the split blocks along the corners
    for (let f = 0; f < 3; f++) {
      g.fillStyle = f === 0 ? p.gL : f === 1 ? p.gF : p.gR; g.beginPath(); this.tq(g, f, f + 1, 386, 452);
      g.rect(f === 0 ? xl0 : f === 1 ? xl1 : xl2, 386, f === 0 ? xl1 - xl0 : f === 1 ? xl2 - xl1 : xl3 - xl2, 2.1);
      if (f !== 1) for (let i = 0; i < nc; i++) {
        const o = (hash(i * 5.7 + f * 45) - .45) * .9, y0 = TC[i + 1] + .2, y1 = TC[i] - .2, xa = this.ex(f === 0 ? 0 : 3, (y0 + y1) / 2);
        if (o > 0) g.rect(f === 0 ? xa - o : xa, y0, o + .3, y1 - y0);
      }
      g.fill();
    }
    // the deep-set openings, a hair of shadow under the step and the ledge: a small window on the front face at 60%
    // of the height; the plank door on the landward (left) face, facing the house, leaning with that face (art-spec 1.2)
    g.fillStyle = p.gUnder; g.globalAlpha = .9; g.beginPath(); g.rect(1186.5, 409.5, 3, 6); this.bq(g, 0, 435.7, 452, U0 - .045, U1 + .045);
    g.rect(1170.1, 452.1, 9, .6); g.rect(xl0 + 1, 388.1, xl3 - xl0 - 2, .9); g.fill(); g.globalAlpha = 1;
    // the window's panes and the lantern's glazing (art-spec 1.3) in one colour
    g.fillStyle = p.lglass; g.beginPath(); g.rect(1187, 410, 2, 5); g.rect(1179.5, 373.5, 17, 11); g.fill();
    g.fillStyle = p.door; g.beginPath(); this.bq(g, 0, 436.4, 452, U0, U1); g.fill();
    // block patches: lighter and darker split stones within +-6% (art-spec 1.2); with the light ones, the stone sill
    // and lintel of the window, the door's lintel and the granite step
    for (let pass = 0; pass < 2; pass++) {
      g.beginPath();
      for (let i = 0; i < nc; i++) for (let f = 0; f < 3; f++) {
        const k0 = JI[(i * 3 + f) * 2], n = JI[(i * 3 + f) * 2 + 1];
        for (let b = 0; b <= n; b++) {
          const tn = hash(i * 31.7 + f * 7.3 + b * 3.1) * 2 - 1;
          if (pass === 0 ? tn < .42 : tn > -.42) continue;
          const y0 = TC[i + 1] + .25, y1 = TC[i] - .25, u0 = b ? J[k0 + b - 1] + .03 : 0, u1 = b < n ? J[k0 + b] - .03 : 1;
          if (f === 0 && y1 > 435.7 && u1 > U0 - .05 && u0 < U1 + .05) continue;        // not over the door
          if (f === 1 && y1 > 409.5 && y0 < 415.5) {                                     // nor the window
            const ym = (y0 + y1) / 2, xa = this.ex(1, ym), xw = this.ex(2, ym) - xa;
            if (xa + xw * u1 > 1186.5 && xa + xw * u0 < 1189.5) continue;
          }
          this.bq(g, f, y0, y1, u0, u1);
        }
      }
      g.fillStyle = pass === 0 ? p.gJ : p.gJd; g.globalAlpha = pass === 0 ? .2 : .17; g.fill();
      if (pass === 0) {
        g.globalAlpha = .85; g.beginPath(); g.rect(1186.3, 415.1, 3.4, .7); g.rect(1186.2, 408.8, 3.6, .7); this.bq(g, 0, 434.6, 435.7, U0 - .09, U1 + .09);
        g.rect(1170.1, 450.7, 9, 1.5); g.fill();
      }
    }
    // the corners where the faces meet, chipped course by course
    g.beginPath();
    for (let e = 1; e < 3; e++) for (let i = 0; i <= nc; i++) { const y = i === nc ? 388 : TC[i], x = this.ex(e, y) + (hash(i * 3.1 + e * 17) - .5) * .5; i ? g.lineTo(x, y) : g.moveTo(x, y); }
    g.strokeStyle = p.gJd; g.lineWidth = .45; g.globalAlpha = .45; g.stroke();
    // the spray-stained base fading up over the lowest 10 px
    g.fillStyle = p.gStain;
    for (let k = 0; k < 2; k++) { g.globalAlpha = k ? .3 : .42; g.beginPath(); this.tq(g, 0, 3, 445.4 + 3.4 * k, 452); g.fill(); }
    g.globalAlpha = 1;
    // the lantern: iron parapet and vent ball, the sky's reflection on the glazing, the bars, the copper dome
    g.fillStyle = p.ironF; g.beginPath(); g.rect(1179.5, 384.5, 17, 1.6); g.moveTo(1189.25, 369.25); g.arc(1188, 369.25, 1.25, 0, 6.283); g.rect(1187.75, 366.5, .5, 1.8); g.fill();
    g.fillStyle = p.lglassR2; g.fillRect(1179.5, 373.6, 17, 3.2);
    this.bars(g, 1, this.live ? this.a : 0);
    g.fillStyle = p.dome; g.beginPath(); g.ellipse(1188, 373.2, 8.9, 3.9, 0, Math.PI, 2 * Math.PI); g.fill();
    g.beginPath(); g.ellipse(1188, 373.2, 8.9, 3.9, 0, -Math.PI * .5, 0); g.ellipse(1190.4, 373.2, 6.5, 3, 0, 0, -Math.PI * .5, true); g.closePath();
    g.fillStyle = p.domeLit; g.globalAlpha = clamp(.35 + p.lx * 1.2, .25, 1); g.fill();
    if (this.live && this.a > 0) { g.globalAlpha = this.a; g.beginPath(); g.arc(1188.45, 368.85, .45, 0, 6.283); g.fill(); }
    g.fillStyle = p.domeD; g.globalAlpha = 1; g.fillRect(1178.8, 372.8, 18.4, 1.1);
    g.beginPath(); g.ellipse(1188, 373.2, 8.9, 3.9, 0, Math.PI, Math.PI * 1.5); g.ellipse(1185.6, 373.2, 6.5, 3, 0, Math.PI * 1.5, Math.PI, true); g.closePath();
    g.globalAlpha = .7; g.fill(); g.globalAlpha = 1;
    // rim light: cool sky on the top edges by day, the moon on the left edges at night (art-spec 2.2)
    if (p.rimA > .01) {
      g.strokeStyle = p.rim; g.lineWidth = .5; g.globalAlpha = p.rimA * (p.night ? 1.6 : 1.2); g.beginPath();
      if (p.night) { g.moveTo(this.ex(0, 451), 451); g.lineTo(this.ex(0, 389), 389); g.moveTo(1179.6, 384.4); g.lineTo(1179.6, 374); g.moveTo(xl0, 387.8); g.lineTo(xl0, 386.2); }
      else { g.moveTo(xl0, 386.2); g.lineTo(xl3, 386.2); g.moveTo(1188 + 8.6 * Math.cos(Math.PI * 1.15), 373.2 + 3.6 * Math.sin(Math.PI * 1.15)); g.ellipse(1188, 373.2, 8.6, 3.6, 0, Math.PI * 1.15, Math.PI * 1.85); }
      g.stroke(); g.globalAlpha = 1;
    }
  },
  // The lantern's glazing bars in dark iron #2B2B2B (art-spec 1.3): k the alpha of the two corner bars between its
  // three faces (structure, at every zoom), a the alpha of the full sash of each face (detail: 2 x 3 panes per face).
  bars(g, k, a) {
    g.strokeStyle = '#2b2b2b';
    if (k > 0) { g.beginPath(); g.moveTo(1184.48, 373.5); g.lineTo(1184.48, 384.5); g.moveTo(1191.52, 373.5); g.lineTo(1191.52, 384.5); g.lineWidth = .7; g.globalAlpha = k; g.stroke(); }
    if (a > 0) {
      g.beginPath();
      g.moveTo(1181.99, 373.5); g.lineTo(1181.99, 384.5); g.moveTo(1188, 373.5); g.lineTo(1188, 384.5); g.moveTo(1194.01, 373.5); g.lineTo(1194.01, 384.5);
      g.moveTo(1179.5, 377.17); g.lineTo(1196.5, 377.17); g.moveTo(1179.5, 380.83); g.lineTo(1196.5, 380.83);
      g.moveTo(1179.5, 373.7); g.lineTo(1196.5, 373.7); g.moveTo(1179.7, 373.5); g.lineTo(1179.7, 384.5); g.moveTo(1196.3, 373.5); g.lineTo(1196.3, 384.5);
      g.lineWidth = .4; g.globalAlpha = a; g.stroke();
    }
    g.globalAlpha = 1;
  },
  // the tower's detail overlay: mortar courses and joints (light where the key reaches a face, dark grooves where it
  // does not), a hair of shadow under each course, lichen, the door's planks and strap hinges, the lantern sash
  detailTower(c, p) {
    const a = this.a, a2 = this.a2, S3 = this.TS, U0 = this.DU0, U1 = this.DU1;
    // light joints on the faces the key reaches; then dark ones on the others, the shadow hairline under each course,
    // the door's planks, its strap hinges and latch, all in the dark joint colour
    c.beginPath();
    for (let f = 0; f < 3; f++) { if ((f === 0 ? p.fl0 : f === 1 ? p.fl1 : p.fl2) < .45) continue; const L = S3[f]; for (let k = 0; k < L.length; k += 4) { c.moveTo(L[k], L[k + 1]); c.lineTo(L[k + 2], L[k + 3]); } }
    c.strokeStyle = p.gJ; c.lineWidth = .34; c.globalAlpha = a * .7; c.stroke();
    c.beginPath();
    for (let f = 0; f < 3; f++) { if ((f === 0 ? p.fl0 : f === 1 ? p.fl1 : p.fl2) >= .45) continue; const L = S3[f]; for (let k = 0; k < L.length; k += 4) { c.moveTo(L[k], L[k + 1]); c.lineTo(L[k + 2], L[k + 3]); } }
    for (let k = 1; k < 4; k++) { const u = U0 + (U1 - U0) * k / 4; c.moveTo(this.fu(0, u, 451.8), 451.8); c.lineTo(this.fu(0, u, 436.7), 436.7); }
    c.strokeStyle = p.gJd; c.globalAlpha = a * .55; c.stroke();
    const H = this.TSH; c.beginPath(); for (let k = 0; k < H.length; k += 4) { c.moveTo(H[k], H[k + 1]); c.lineTo(H[k + 2], H[k + 3]); }
    c.lineWidth = .26; c.globalAlpha = a * .42; c.stroke();
    c.beginPath();
    for (let k = 0; k < 2; k++) { const y = k ? 448.2 : 439.6; c.moveTo(this.fu(0, U0 + .02, y), y); c.lineTo(this.fu(0, U0 + (U1 - U0) * .72, y), y); }
    const kx = this.fu(0, U1 - .1, 444); c.moveTo(kx + .3, 444); c.arc(kx, 444, .3, 0, 6.283);
    c.lineWidth = .5; c.globalAlpha = a * .9; c.stroke();
    if (a2 > 0) {
      c.beginPath();
      // lichen low on the stone where the spray reaches: either side of the door on the landward face, and across the
      // seaward faces (never on the door)
      for (let k = 0; k < 9; k++) {
        const f = k % 3, h = hash(k * 3.3 + 7), r = .6 + hash(k + 40) * .9, y = 438 + hash(k * 1.9 + 2) * 12;
        const u = f ? .12 + h * .76 : h < .5 ? .05 + h * 2 * (U0 - .14) : U1 + .09 + (h - .5) * 2 * (.86 - U1), x = this.fu(f, u, y);
        c.moveTo(x + r, y); c.arc(x, y, r, 0, 6.283);
      }
      c.fillStyle = p.gLich; c.globalAlpha = a2 * .22; c.fill();
    }
    c.globalAlpha = 1;
    if (!this.lv) {          // drawn inline when the tower was painted live
      this.bars(c, 0, a * this.ov);
      c.fillStyle = p.domeLit; c.globalAlpha = a * this.ov; c.beginPath(); c.arc(1188.45, 368.85, .45, 0, 6.283); c.fill(); c.globalAlpha = 1;
    }
  },

  // ---- the keeper's house (art-spec 1.4): a 1.5-story Cape, x 1081-1143, ground 452, eaves 426, ridge 399 ----
  WINX: [1089, 1100, 1124, 1135],
  paintHouse(g, p) {
    const WX = this.WINX, SR = this.SHW, SI = this.SHWI, RR = this.SHR, RI = this.SHRI;
    // walls of weathered grey shingle: lighter and darker shingles (the dark pass also shades the window sills)
    g.fillStyle = p.wall; g.fillRect(1081, 426, 62, 26);
    for (let pass = 0; pass < 2; pass++) {
      g.beginPath();
      for (let r = 0; r < SI.length - 1; r++) {
        const y0 = 428.4 + r * 1.3;
        for (let k = SI[r]; k < SI[r + 1] - 1; k++) {
          const tn = hash(k * 1.37 + 5);
          if (pass === 0 ? tn < .8 : tn > .16) continue;
          g.rect(SR[k] + .15, y0 + .1, SR[k + 1] - SR[k] - .3, 1.3);
        }
      }
      if (pass === 1) for (let i = 0; i < 4; i++) g.rect(WX[i] - 4.2, 444.75, 8.4, .6);
      g.fillStyle = pass === 0 ? p.wallLight : p.wallDark; g.globalAlpha = .4; g.fill();
      if (pass === 1 && this.live && this.a2 > 0) this.streaks(g);
    }
    // the eaves' shadow on the wall top
    g.fillStyle = p.wallShade; g.globalAlpha = .9; g.fillRect(1081, 426, 62, 2.3); g.globalAlpha = 1;
    // worn trim: corner boards, the four window frames and their sills, the door frame
    g.fillStyle = p.trim; g.beginPath(); g.rect(1081, 427, 1.4, 23.6); g.rect(1141.6, 427, 1.4, 23.6); g.rect(1107.7, 432.9, 8.6, 19.1);
    for (let i = 0; i < 4; i++) { g.rect(WX[i] - 3.9, 431, 7.8, 13); g.rect(WX[i] - 4.5, 443.8, 9, .95); }
    g.fill();
    // four 12-over-12 sashes: dark glass with the western sky in the upper panes; the transom over the door
    g.fillStyle = p.glass; g.beginPath(); for (let i = 0; i < 4; i++) g.rect(WX[i] - 3.15, 431.75, 6.3, 11.5); g.rect(1108.5, 433.6, 7, 2.4); g.fill();
    g.fillStyle = p.skyPane; g.beginPath(); for (let i = 0; i < 4; i++) g.rect(WX[i] - 3.15, 431.75, 6.3, 3.3); g.fill();
    this.muntins(g, p.trim, 1, this.live ? .3 + .42 * this.a : .3);
    if (this.live && this.a > 0) this.transom(g, this.a);
    // the plank door; a granite sill of three long stones under the walls and the granite step, a dark gap above the
    // sill and under the step
    g.fillStyle = p.plank; g.fillRect(1108.5, 436.6, 7, 15.4);
    g.fillStyle = p.found; g.beginPath(); g.rect(1080.6, 450.5, 62.8, 1.6); g.rect(1106.5, 451.2, 11, 1.6); g.fill();
    g.fillStyle = p.foundLine; g.beginPath(); g.rect(1081, 450.2, 62, .45); g.rect(1101.2, 450.6, .35, 1.5); g.rect(1123.4, 450.6, .35, 1.5); g.rect(1106.5, 452.75, 11, .45); g.fill();
    // the roof: silver-grey shingle from the eaves to a slightly sagging ridge, overhanging 2 px each side; lighter
    // shingles and the sky's light along the ridge, then darker shingles
    g.beginPath(); g.moveTo(1079, 426.3); g.lineTo(1145, 426.3); g.lineTo(1145, 399); g.quadraticCurveTo(1112, 400.6, 1079, 399); g.closePath();
    g.fillStyle = p.roof; g.fill();
    for (let pass = 0; pass < 2; pass++) {
      g.beginPath();
      for (let r = 0; r < RI.length - 1; r++) {
        const y0 = 400.4 + r * 1.25, sg = 1.6 * (1 - r / (RI.length - 1)) * .5;
        for (let k = RI[r]; k < RI[r + 1] - 1; k++) {
          const tn = hash(k * 2.13 + 11);
          if (pass === 0 ? tn < .74 : tn > .12) continue;
          const xm = (RR[k] + RR[k + 1]) / 2, dy = sg * (1 - Math.pow((xm - 1112) / 33, 2));
          g.rect(RR[k] + .15, y0 + dy + .1, RR[k + 1] - RR[k] - .3, 1.2);
        }
      }
      if (pass === 0) { g.moveTo(1079, 398.8); g.quadraticCurveTo(1112, 400.4, 1145, 398.8); g.lineTo(1145, 399.6); g.quadraticCurveTo(1112, 401.2, 1079, 399.6); g.closePath(); }
      g.fillStyle = pass === 0 ? p.roofLit : p.roofDark; g.globalAlpha = .5; g.fill();
    }
    g.globalAlpha = 1;
    g.fillStyle = p.trimD; g.beginPath(); g.rect(1079, 425.2, 66, 1.3); g.rect(1079.05, 399.2, .7, 26.8); g.rect(1144.25, 399.2, .7, 26.8); g.fill();
    // the central brick chimney: its lit side, the shaded side and the cap, the lead flashing
    g.fillStyle = p.brick; g.fillRect(1108, 386.2, 8, 14.6);
    g.fillStyle = p.brickR; g.globalAlpha = .75; g.fillRect(1115.2, 386.3, .8, 14.4); g.globalAlpha = 1;
    g.fillStyle = p.brickCap; g.beginPath(); g.rect(1107.3, 385, 9.4, 1.45); g.rect(1108, 386.3, .6, 14.4); g.fill();
    g.fillStyle = p.flash; g.fillRect(1107.6, 400.2, 8.8, .9);
    // rim light
    if (p.rimA > .01) {
      g.strokeStyle = p.rim; g.lineWidth = .5; g.globalAlpha = p.rimA * (p.night ? 1.6 : 1.2); g.beginPath();
      if (p.night) { g.moveTo(1079.2, 399.4); g.lineTo(1079.2, 426); g.moveTo(1081.2, 427); g.lineTo(1081.2, 451); g.moveTo(1107.5, 385.2); g.lineTo(1107.5, 399); }
      else { g.moveTo(1079, 398.9); g.quadraticCurveTo(1112, 400.5, 1145, 398.9); g.moveTo(1107.3, 385.1); g.lineTo(1116.7, 385.1); }
      g.stroke(); g.globalAlpha = 1;
    }
  },
  // rain streaks under the sills at weight k (the fill color is set), and the transom's bars (the stroke color is set)
  streaks(g, k = 1) {
    g.beginPath(); for (let i = 0; i < 4; i++) g.rect(this.WINX[i] - 2.6 + hash(i) * 2, 445.3, .9 + hash(i + 4) * .8, 5);
    g.globalAlpha = this.a2 * .22 * k; g.fill(); g.globalAlpha = 1;
  },
  transom(g, a) {
    g.beginPath(); for (let k = 1; k < 5; k++) { const x = 1108.5 + k * 1.4; g.moveTo(x, 433.6); g.lineTo(x, 436); }
    g.lineWidth = .28; g.globalAlpha = a; g.stroke(); g.globalAlpha = 1;
  },
  // The window muntins, 12-over-12 at every zoom (only weight and contrast change): the meeting rail at alpha ar, the
  // bars between the panes at alpha ag.
  muntins(g, col, ar, ag) {
    const WX = this.WINX;
    g.strokeStyle = col;
    if (ar > 0) { g.beginPath(); for (let i = 0; i < 4; i++) { g.moveTo(WX[i] - 3.15, 437.5); g.lineTo(WX[i] + 3.15, 437.5); } g.lineWidth = .5; g.globalAlpha = ar; g.stroke(); }
    if (ag > 0) {
      g.beginPath();
      for (let i = 0; i < 4; i++) {
        const x0 = WX[i] - 3.15;
        g.moveTo(x0 + 2.1, 431.75); g.lineTo(x0 + 2.1, 443.25); g.moveTo(x0 + 4.2, 431.75); g.lineTo(x0 + 4.2, 443.25);
        for (let k = 1; k < 4; k++) { const y = 431.75 + k * 1.4375; g.moveTo(x0, y); g.lineTo(x0 + 6.3, y); g.moveTo(x0, y + 5.75); g.lineTo(x0 + 6.3, y + 5.75); }
      }
      g.lineWidth = .3; g.globalAlpha = ag; g.stroke();
    }
    g.globalAlpha = 1;
  },
  // the house's detail overlay: shingle courses and joints, rain streaks, the sash bars, the door's planks and
  // battens, the roof's courses, the brickwork
  detailHouse(c, p) {
    const a = this.a, a2 = this.a2, RR = this.SHR, RI = this.SHRI;
    // shingle courses, and from z 2.4 the joints between the shingles and the rain streaks under the sills
    const SC = this.HSC; c.beginPath(); for (let k = 0; k < SC.length; k += 4) { c.moveTo(SC[k], SC[k + 1]); c.lineTo(SC[k + 2], SC[k + 3]); }
    c.strokeStyle = p.wallLine; c.lineWidth = .3; c.globalAlpha = a * .55; c.stroke();
    if (a2 > 0) {
      const SJ = this.HSJ; c.beginPath(); for (let k = 0; k < SJ.length; k += 4) { c.moveTo(SJ[k], SJ[k + 1]); c.lineTo(SJ[k + 2], SJ[k + 3]); }
      c.lineWidth = .2; c.globalAlpha = a2 * .32; c.stroke();
      if (!this.lv) { c.fillStyle = p.wallDark; this.streaks(c, this.ov); }
    }
    // the sash bars and the transom's bars (inline when the house was painted live)
    if (!this.lv) { this.muntins(c, p.trim, 0, a * .6 * this.ov); this.transom(c, a * this.ov); }
    // the door's planks, its two battens and the latch
    c.beginPath(); for (let k = 1; k < 4; k++) { const x = 1108.5 + k * 1.75; c.moveTo(x, 436.7); c.lineTo(x, 451.9); }
    c.moveTo(1108.6, 439.6); c.lineTo(1115.4, 439.6); c.moveTo(1108.6, 448.4); c.lineTo(1115.4, 448.4); c.moveTo(1114.82, 444.2); c.arc(1114.5, 444.2, .32, 0, 6.283);
    c.strokeStyle = p.plankLine; c.lineWidth = .3; c.stroke();
    // the roof's courses, and from z 2.4 the joints between its shingles
    c.beginPath();
    for (let r = 1; r < RI.length; r++) { const y = 400.4 + r * 1.25, sg = 1.6 * (1 - r / (RI.length - 1)); c.moveTo(1079.3, y); c.quadraticCurveTo(1112, y + sg, 1144.7, y); }
    c.strokeStyle = p.roofLine; c.lineWidth = .3; c.globalAlpha = a * .6; c.stroke();
    if (a2 > 0) {
      c.beginPath();
      for (let r = 0; r < RI.length - 1; r++) {
        const y0 = 400.4 + r * 1.25, sg = 1.6 * (1 - r / (RI.length - 1)) * .5;
        for (let k = RI[r] + 1; k < RI[r + 1] - 1; k++) { if (hash(k * .77 + 9) < .3) continue; const dy = sg * (1 - Math.pow((RR[k] - 1112) / 33, 2)); c.moveTo(RR[k], y0 + dy + .2); c.lineTo(RR[k] + .05, y0 + dy + .55 + hash(k * 1.7) * .6); }
      }
      c.lineWidth = .2; c.globalAlpha = a2 * .34; c.stroke();
    }
    // the chimney's brick courses and a few lighter bricks
    c.beginPath();
    for (let r = 0; r < 20; r++) { const y = 386.9 + r * .72, o = r % 2 ? .9 : 0; c.moveTo(1108.1, y); c.lineTo(1115.9, y); for (let x = 1108 + o + 1.8; x < 1115.8; x += 1.8) { c.moveTo(x, y); c.lineTo(x, y + .72); } }
    c.strokeStyle = p.brickLine; c.lineWidth = .22; c.globalAlpha = a * .7; c.stroke();
    c.beginPath(); for (let k = 0; k < 14; k++) { const r = Math.floor(hash(k * 3.1 + 1) * 19), x = 1108.2 + hash(k * 7.7 + 2) * 6; c.rect(x, 386.95 + r * .72, 1.6, .62); }
    c.fillStyle = p.brickL; c.globalAlpha = a * .5; c.fill(); c.globalAlpha = 1;
  },

  // ---- the yard (art-spec 1.4 extras): a well sweep, a woodpile and the oil vault. The washing line is left out:
  // its posts stood in the thicket of vessel 3's masts (art-spec 1.10, x 1028 and 1062) ----
  paintYard(g, p) {
    // the oil vault (12 x 18 ft in the 1811 contract): a low split-granite box with a slab roof, 30 x 12 px at
    // x 1040-1070, banked with sand at its foot, partly hidden by the well and the woodpile
    g.fillStyle = p.vault; g.fillRect(1040, 442.4, 30, 9.7);
    g.fillStyle = p.vaultTop; g.beginPath(); g.moveTo(1039, 442.9); g.lineTo(1040.9, 440.1); g.lineTo(1069.1, 440.1); g.lineTo(1071, 442.9); g.closePath(); g.fill();
    // in the granite's shade: the slab's edge and the sweep's stone counterweight
    g.fillStyle = p.vaultD; g.beginPath(); g.rect(1040, 442.9, 30, .8); g.moveTo(1063, 442.4); g.ellipse(1061.6, 442.4, 1.4, 1.1, .3, 0, 6.283); g.fill();
    g.fillStyle = p.sand; g.beginPath(); g.moveTo(1036.5, 452.6); g.quadraticCurveTo(1039, 449.6, 1042.5, 450.6); g.lineTo(1044, 452.6); g.closePath(); g.fill();
    // the well sweep: a plank curb, the post (14 px) with its fork, the 30 px pole on it, the rod and the bucket
    g.fillStyle = p.wood; g.beginPath(); g.rect(1031, 449.6, 8, 4.6); g.rect(1055.9, 439.2, .6, 14.4);
    g.moveTo(1034.5, 426.8); g.lineTo(1061.8, 441.3); g.lineTo(1061.6, 442); g.lineTo(1034.4, 427.6); g.closePath(); g.fill();
    // in the wood's shade: the vault's door, the curb's edges, the post's side, the fork, the rod, the bucket, the
    // chopping block
    g.fillStyle = p.woodD; g.beginPath(); g.rect(1045.2, 445.4, 3.6, 6.7); g.rect(1031, 449.6, 8, .9); g.rect(1031, 449.6, .9, 4.6); g.rect(1055.4, 439.2, .5, 14.4); g.rect(1063.4, 450.6, 2.6, 2.2);
    g.moveTo(1054.7, 439.6); g.lineTo(1054.4, 437.8); g.lineTo(1054.85, 437.8); g.lineTo(1055.15, 439.6); g.closePath();
    g.moveTo(1057.35, 439.6); g.lineTo(1057.65, 437.8); g.lineTo(1057.2, 437.8); g.lineTo(1056.9, 439.6); g.closePath();
    g.rect(1034.55, 427.2, .4, 14);
    g.moveTo(1033.6, 441.2); g.lineTo(1036.2, 441.2); g.lineTo(1035.9, 443.8); g.lineTo(1033.9, 443.8); g.closePath(); g.fill();
    // the woodpile against the house: split logs with their lighter ends; the chopping block's top
    g.fillStyle = p.logBark; g.beginPath(); g.moveTo(1067.6, 452.4); g.lineTo(1067.9, 448.3); g.quadraticCurveTo(1073.5, 444.9, 1079.6, 447.6); g.lineTo(1080, 452.4); g.closePath(); g.fill();
    g.beginPath();
    for (let r = 0; r < 3; r++) for (let k = 0; k < 5 - r; k++) { const x = 1069.4 + k * 2.3 + r * 1.15 + hash(r * 9 + k) * .4, y = 451.3 - r * 1.75; g.moveTo(x + .85, y); g.arc(x, y, .75 + hash(k * 3 + r) * .2, 0, 6.283); }
    g.rect(1063.4, 450.4, 2.6, .6);
    g.fillStyle = p.logEnd; g.fill();
  },
  detailYard(c, p) {
    const a = this.a;
    c.beginPath(); c.moveTo(1040.2, 445.4); c.lineTo(1069.8, 445.4); c.moveTo(1040.2, 448.6); c.lineTo(1069.8, 448.6);
    for (let k = 0; k < 7; k++) { const x = 1043.2 + k * 4.4, o = k % 2 ? 1.6 : 0; c.moveTo(x + o, 443.7); c.lineTo(x + o, 445.4); c.moveTo(x + 2.2 - o, 445.4); c.lineTo(x + 2.2 - o, 448.6); c.moveTo(x + 1.1, 448.6); c.lineTo(x + 1.1, 452); }
    c.moveTo(1031, 451.7); c.lineTo(1039, 451.7);
    c.strokeStyle = p.gJd; c.lineWidth = .28; c.globalAlpha = a * .6; c.stroke();
    c.beginPath(); for (let r = 0; r < 3; r++) for (let k = 0; k < 5 - r; k++) { const x = 1069.4 + k * 2.3 + r * 1.15 + hash(r * 9 + k) * .4, y = 451.3 - r * 1.75; c.moveTo(x + .3, y); c.arc(x, y, .25, 0, 6.283); }
    c.fillStyle = p.logBark; c.globalAlpha = a * .5; c.fill(); c.globalAlpha = 1;
  },

  // ---- Cedar Point (art-spec 1.5): First Cliff beyond the harbor mouth, the low point, shadows, boulders ----
  // far edge yF, top of the bank yB, waterline yN, per world x from 1000 to 1280
  edge(A, x) { const i = clamp(Math.round(x) - 1000, 0, 280); return A[i]; },
  landPath(g, x0, x1) {
    const YF = this.YF, YN = this.YN, a = Math.max(1016, Math.floor(x0)), b = Math.min(1280, Math.ceil(x1));
    g.moveTo(a, this.edge(YN, a));
    for (let x = a; x <= b; x += 2) g.lineTo(x, YF[x - 1000]);
    g.lineTo(b, YF[b - 1000]); g.lineTo(b, YN[b - 1000]);
    for (let x = b; x >= a; x -= 4) g.lineTo(x, YN[x - 1000]);
    g.closePath();
  },
  paintPoint(g, p) {
    const YF = this.YF, YB = this.YB, YN = this.YN;
    // the shoal off the point's tip: pale sand under shallow water (its lace of foam goes with the boulders' foam)
    if (!this.live || this.vis(996, 452, 1024, 462)) {
      g.fillStyle = p.shoal; g.globalAlpha = .5; g.beginPath(); g.ellipse(1011, 458.1, 9.5, .95, -.03, 0, 6.283); g.moveTo(1010.5, 459.6); g.ellipse(1004.5, 459.6, 6, .65, 0, 0, 6.283); g.moveTo(1018, 459.9); g.ellipse(1013, 459.9, 5, .5, 0, 0, 6.283); g.fill();
      g.globalAlpha = 1;
    }
    // the land, the top surface and the bank toward us
    g.beginPath(); this.landPath(g, 1016, 1280); g.fillStyle = p.sand; g.fill();
    g.beginPath();
    for (let x = 1018; x <= 1280; x += 3) g.lineTo(x, YB[x - 1000]);
    for (let x = 1280; x >= 1018; x -= 4) g.lineTo(x, YN[x - 1000]);
    g.closePath(); g.fillStyle = p.sandSh; g.fill();
    g.beginPath();
    for (let x = 1018; x <= 1280; x += 4) g.lineTo(x, YN[x - 1000] - 1.3);
    for (let x = 1280; x >= 1018; x -= 4) g.lineTo(x, YN[x - 1000]);
    g.closePath(); g.fillStyle = p.sandWet; g.fill();
    // wind streaks and hollows on the top surface, the worn path from the door to the shore
    g.beginPath();
    for (let k = 0; k < 26; k++) { const x = 1030 + hash(k * 4.1) * 245, y = this.edge(YF, x) + 1.2 + hash(k * 2.7 + 1) * 5, l = 3 + hash(k + 9) * 7; g.moveTo(x, y); g.lineTo(x + l, y + .25); }
    g.strokeStyle = p.sandDk; g.lineWidth = .7; g.globalAlpha = .55; g.stroke();
    g.beginPath(); g.moveTo(1109.5, 452.4); g.quadraticCurveTo(1104, 454.6, 1101, 457.4); g.lineTo(1106.5, 457.4); g.quadraticCurveTo(1110, 454.6, 1114.5, 452.4); g.closePath();
    g.fillStyle = p.sandPath; g.globalAlpha = .8; g.fill();
    // a wrack line of dried weed at the last high water, running on along the shore toward the harbor mouth
    g.beginPath();
    for (let x = 1140; x < 1279; x += 2.6) { if (hash(x * .37) < .3) { x += 3; continue; } const y = this.edge(YN, x) - 1.9 + Math.sin(x * .11) * .35; g.moveTo(x, y); g.lineTo(x + 1.4 + hash(x) * 1.2, y + (hash(x * 1.7) - .5) * .4); }
    g.strokeStyle = p.wrackP; g.lineWidth = .5; g.globalAlpha = .6; g.stroke(); g.globalAlpha = 1;
    // cast and contact shadows of the tower and the house, on the land only (art-spec 2.5)
    g.save(); g.beginPath(); this.landPath(g, 1016, 1280); g.clip();
    g.fillStyle = p.shCol; g.globalAlpha = p.shA * Math.min(1, p.cast * 1.2);
    g.save();
    if (this.shear(g, p, 452, .08)) {
      g.beginPath(); g.moveTo(1169, 452); g.lineTo(1176, 386); g.lineTo(1179.5, 386); g.lineTo(1179.5, 373); g.lineTo(1188, 366.5); g.lineTo(1196.5, 373);
      g.lineTo(1196.5, 386); g.lineTo(1200, 386); g.lineTo(1207, 452); g.closePath();
      g.moveTo(1079, 452); g.lineTo(1079, 399); g.lineTo(1108, 399.6); g.lineTo(1108, 385); g.lineTo(1116, 385); g.lineTo(1116, 399.6); g.lineTo(1145, 399); g.lineTo(1145, 452); g.closePath();
      g.fill();
    }
    g.restore();
    g.globalAlpha = Math.max(.12, p.shA * .75);
    g.beginPath(); g.ellipse(1188, 452.6, 21, 2.1, 0, 0, 6.283); g.moveTo(1146, 452.7); g.ellipse(1112, 452.7, 34, 1.7, 0, 0, 6.283); g.fill();
    g.globalAlpha = 1; g.restore();
    // the cobble band at the waterline (the dark and the light cobbles go with the boulders' bodies and lit caps)
    const CB = this.CB;
    g.beginPath();
    for (let k = 0; k < CB.length; k += 4) { if (CB[k + 3] !== 0) continue; const x = CB[k], y = CB[k + 1], r = CB[k + 2]; g.moveTo(x + r, y); g.ellipse(x, y, r, r * .72, 0, 0, 6.283); }
    g.fillStyle = p.cob1; g.fill();
    // beachgrass tufts with seed heads, and goldenrod near the house
    this.tufts(g, p, this.PT, .55, p.grassP, p.grassPY, p.seedP);
    g.beginPath();
    for (let k = 0; k < 2; k++) {
      const x = k ? 1209 : 1063.5, y = k ? 452.5 : 454.6;
      for (let s = 0; s < 4; s++) { const a = -1.9 + s * .35; g.moveTo(x + s * .5, y); g.lineTo(x + s * .5 + Math.cos(a) * 3.4, y + Math.sin(a) * 3.8); }
    }
    g.strokeStyle = p.goldStem; g.lineWidth = .35; g.stroke();
    g.beginPath();
    for (let k = 0; k < 2; k++) {
      const x = k ? 1209 : 1063.5, y = k ? 452.5 : 454.6;
      for (let s = 0; s < 4; s++) { const a = -1.9 + s * .35, tx = x + s * .5 + Math.cos(a) * 3.4, ty = y + Math.sin(a) * 3.8; g.moveTo(tx + .8, ty); g.arc(tx, ty, .75, 0, 6.283); }
    }
    g.fillStyle = p.goldP; g.fill();
    // granite boulders seated across the waterline (low tide): rounded domes with a lit cap toward the key, a wet dark
    // band where the water reaches, and a lace of foam ringing each one, behind it and in front
    const BD = this.BD, lx = p.lx;
    g.beginPath();
    for (let k = 0; k < BD.length; k += 4) { const x = BD[k], w = BD[k + 1], r = BD[k + 2]; g.moveTo(x - r * 1.3, w + .1); g.ellipse(x, w + .1, r * 1.3, r * .34, 0, Math.PI, 2 * Math.PI); }
    if (!this.live || this.vis(996, 452, 1024, 462)) { g.moveTo(1002, 458.9); g.quadraticCurveTo(1008, 457.6, 1016, 457.4); g.moveTo(1000, 460.1); g.quadraticCurveTo(1005, 459.2, 1010, 459.3); }
    g.strokeStyle = p.foam; g.lineWidth = .45; g.globalAlpha = .5; g.stroke(); g.globalAlpha = 1;
    g.beginPath();
    for (let k = 0; k < BD.length; k += 4) {
      const x = BD[k], w = BD[k + 1], r = BD[k + 2], o = BD[k + 3];
      g.moveTo(x - r, w + .15); g.ellipse(x, w + .15, r, r * .95, 0, Math.PI, 2 * Math.PI); g.closePath();
      const x2 = x + o * r * .62, r2 = r * .58; g.moveTo(x2 - r2, w + .15); g.ellipse(x2, w + .15, r2, r2 * .9, 0, Math.PI, 2 * Math.PI); g.closePath();
    }
    for (let k = 0; k < CB.length; k += 4) { if (CB[k + 3] !== 1) continue; const x = CB[k], y = CB[k + 1], r = CB[k + 2]; g.moveTo(x + r, y); g.ellipse(x, y, r, r * .72, 0, 0, 6.283); }
    g.fillStyle = p.bBase; g.fill();
    g.beginPath();
    for (let k = 0; k < BD.length; k += 4) {
      const x = BD[k] + (lx * .32 + .06) * BD[k + 2], w = BD[k + 1], r = BD[k + 2];
      g.moveTo(x - r * .62, w - r * .38); g.ellipse(x, w - r * .38, r * .62, r * .5, 0, Math.PI * 1.04, Math.PI * 1.96); g.closePath();
    }
    for (let k = 0; k < CB.length; k += 4) { if (CB[k + 3] !== 2) continue; const x = CB[k], y = CB[k + 1], r = CB[k + 2]; g.moveTo(x + r, y); g.ellipse(x, y, r, r * .72, 0, 0, 6.283); }
    g.fillStyle = p.bLit; g.fill();
    g.beginPath();
    for (let k = 0; k < BD.length; k += 4) { const x = BD[k], w = BD[k + 1], r = BD[k + 2], x2 = x + BD[k + 3] * r * .62; g.rect(Math.min(x - r, x2 - r * .58), w - r * .16, Math.max(x + r, x2 + r * .58) - Math.min(x - r, x2 - r * .58), r * .16 + .2); }
    g.fillStyle = p.bWet; g.globalAlpha = .85; g.fill(); g.globalAlpha = 1;
    g.beginPath();
    for (let k = 0; k < BD.length; k += 4) {
      const x = BD[k], w = BD[k + 1] + .25, r = BD[k + 2] * 1.32, ry = BD[k + 2] * .3;
      g.moveTo(x + r * Math.cos(.2), w + ry * Math.sin(.2)); g.ellipse(x, w, r, ry, 0, .2, 1.4);
      g.moveTo(x + r * Math.cos(1.75), w + ry * Math.sin(1.75)); g.ellipse(x, w, r, ry, 0, 1.75, 2.95);
    }
    g.strokeStyle = p.foam; g.lineWidth = .55; g.globalAlpha = .85; g.stroke(); g.globalAlpha = 1;
  },
  detailPoint(c, p) {
    const BD = this.BD;
    c.beginPath();
    for (let k = 0; k < BD.length; k += 4) { const x = BD[k], w = BD[k + 1], r = BD[k + 2]; if (r < 3) continue; c.moveTo(x - r * .3, w - r * .7); c.lineTo(x + r * .05, w - r * .32); c.lineTo(x + r * .12, w - r * .02); }
    c.strokeStyle = p.bWet; c.lineWidth = .3; c.globalAlpha = this.a * .6; c.stroke(); c.globalAlpha = 1;
  },
  // beachgrass tufts: T = [x, y, h, n] per tuft; hs scales the height; colours green, gold, seed
  tufts(g, p, T, hs, c1, c2, cs) {
    const x0 = this.xr0(10), x1 = this.xr1(10);
    for (let pass = 0; pass < 2; pass++) {
      g.beginPath();
      for (let k = 0; k < T.length; k += 4) {
        const x = T[k], y = T[k + 1], h = T[k + 2] * hs, n = T[k + 3]; if (x < x0 || x > x1) continue;
        for (let b = 0; b < n; b++) {
          if ((b + k) % 2 !== pass) continue;
          const a = (b / (n - 1 || 1) - .5) * 1.5 + .22, tx = x + Math.sin(a) * h * .55, ty = y - Math.cos(a) * h;
          g.moveTo(x + (b - n / 2) * .3, y); g.quadraticCurveTo(x + Math.sin(a) * h * .2, y - h * .55, tx, ty);
        }
      }
      g.strokeStyle = pass ? c2 : c1; g.lineWidth = .4; g.stroke();
    }
    g.beginPath();
    for (let k = 0; k < T.length; k += 4) {
      if (hash(k * .37) < .45 || T[k] < x0 || T[k] > x1) continue;
      const x = T[k], y = T[k + 1], h = T[k + 2] * hs, a = .3, tx = x + Math.sin(a) * h * .6, ty = y - Math.cos(a) * h * 1.08;
      g.moveTo(tx - Math.sin(a) * h * .22, ty + Math.cos(a) * h * .22); g.lineTo(tx, ty);
    }
    g.strokeStyle = cs; g.lineWidth = .65; g.stroke();
  },
  // First Cliff (art-spec 1.5): a grassy drumlin across the harbor mouth, its fields mown to stubble inside stone
  // walls, a farmhouse and a tree on its slope, an eroded scarp toward the sea; 25% haze; lit from the key side
  cliffY(x) { const u = clamp((x - 1212) / 68, 0, 1); return 448 - 38 * (1 - Math.pow(1 - u, 1.8)); },
  paintCliff(g, p) {
    g.beginPath(); g.moveTo(1211, 442.4); for (let x = 1212; x <= 1280; x += 2) g.lineTo(x, this.cliffY(x)); g.lineTo(1280, 442.4); g.closePath();
    g.fillStyle = p.clGrass; g.fill();
    // the fields: the upper two and the long lower one
    const CF = this.CLF;
    for (let f = 0; f < 3; f++) {
      g.beginPath(); for (let k = 0; k < 8; k += 2) k ? g.lineTo(CF[f * 8 + k], CF[f * 8 + k + 1]) : g.moveTo(CF[f * 8], CF[f * 8 + 1]); g.closePath();
      g.fillStyle = f === 0 ? p.clF1 : f === 1 ? p.clF3 : p.clF2; g.fill();
    }
    // the slope turned from the light: a shade wash over the seaward shoulder, lighter toward the key
    g.beginPath(); g.moveTo(1211, 442.4); for (let x = 1212; x <= 1244; x += 2) g.lineTo(x, this.cliffY(x) + .4); g.lineTo(1238, 434); g.lineTo(1232, 442.4); g.closePath();
    g.fillStyle = p.clGrassSh; g.globalAlpha = .35 + .25 * Math.max(0, p.lx); g.fill(); g.globalAlpha = 1;
    // stubble and mowing rows in two values, then the walls of gathered field stones with their lit tops
    const HL = this.CLHL, HD = this.CLHD;
    g.beginPath(); for (let k = 0; k < HL.length; k += 4) { g.moveTo(HL[k], HL[k + 1]); g.lineTo(HL[k + 2], HL[k + 3]); }
    g.strokeStyle = p.clHatchL; g.lineWidth = .45; g.globalAlpha = .55; g.stroke();
    g.beginPath(); for (let k = 0; k < HD.length; k += 4) { g.moveTo(HD[k], HD[k + 1]); g.lineTo(HD[k + 2], HD[k + 3]); }
    g.strokeStyle = p.clHatchD; g.globalAlpha = .45; g.stroke(); g.globalAlpha = 1;
    const WS = this.CLW;
    g.beginPath(); for (let k = 0; k < WS.length; k += 3) { g.moveTo(WS[k] + WS[k + 2], WS[k + 1]); g.arc(WS[k], WS[k + 1], WS[k + 2], 0, 6.283); }
    g.fillStyle = p.clWall; g.fill();
    g.beginPath(); for (let k = 0; k < WS.length; k += 3) { const r = WS[k + 2] * .5; g.moveTo(WS[k] + .12 + r, WS[k + 1] - .18); g.arc(WS[k] + .12, WS[k + 1] - .18, r, 0, 6.283); }
    g.fillStyle = p.clWallLit; g.fill();
    // the eroded scarp: lit and shaded facets, runnels, wet foot, and a lip of grass along its top
    g.beginPath(); g.moveTo(1211, 442.4); for (let x = 1212; x <= 1231; x += 1.5) g.lineTo(x, this.cliffY(x) + .3);
    g.lineTo(1233, 433); g.lineTo(1235.5, 437); g.lineTo(1237, 439.5); g.lineTo(1240, 442.4); g.closePath(); g.fillStyle = p.clScarp; g.fill();
    g.beginPath();
    for (let k = 0; k < 8; k++) { const x = 1213 + k * 2.7 + hash(k + 70) * 1.1, y0 = this.cliffY(x) + 1, w = .7 + hash(k) * .9; g.moveTo(x, y0); g.lineTo(x + w, y0 + 1.5); g.lineTo(x + w * 1.6, 442.3); g.lineTo(x + .2, 442.3); g.closePath(); }
    g.fillStyle = p.clScarpSh; g.fill();
    g.beginPath(); for (let k = 0; k < 8; k++) { const x = 1213.4 + k * 2.7 + hash(k + 70) * 1.1, y0 = this.cliffY(x) + 1.6; g.moveTo(x, y0); g.lineTo(x + .5 + hash(k + 3) * .6, 442.2); }
    g.strokeStyle = p.clRun; g.lineWidth = .35; g.globalAlpha = .7; g.stroke();
    g.fillStyle = p.clWet; g.globalAlpha = .7; g.fillRect(1211, 441.2, 31, 1.3); g.globalAlpha = .35; g.fillRect(1242, 441.6, 38, .9); g.globalAlpha = 1;
    g.beginPath(); g.moveTo(1212, this.cliffY(1212) + .2); for (let x = 1214; x <= 1280; x += 2) g.lineTo(x, this.cliffY(x) + .2);
    for (let k = 0; k < 14; k++) { const x = 1212.5 + k * 1.6, y = this.cliffY(x) + .3; g.moveTo(x, y); g.lineTo(x + .3, y + 1 + hash(k + 20) * .9); }
    g.strokeStyle = p.clGrassLit; g.lineWidth = .7; g.stroke();
    // a farmhouse on the slope: lit front wall, a gable end, a pitched roof and its chimney
    g.fillStyle = p.clHouse; g.fillRect(1263, 420.1, 5.2, 3.1);
    g.fillStyle = p.clHouseSh; g.beginPath(); g.moveTo(1268.2, 423.2); g.lineTo(1268.2, 420.1); g.lineTo(1269.4, 418.4); g.lineTo(1270.6, 420.1); g.lineTo(1270.6, 423.2); g.closePath(); g.fill();
    g.fillStyle = p.clRoof; g.beginPath(); g.moveTo(1263.8, 418.3); g.lineTo(1269.4, 418.3); g.lineTo(1268.2, 420.2); g.lineTo(1262.5, 420.2); g.closePath(); g.rect(1265.4, 417.1, .8, 1.4); g.fill();
    g.fillStyle = p.clDark; g.beginPath(); g.rect(1264, 421, .7, .8); g.rect(1266.8, 421, .7, .8); g.rect(1265.5, 421.4, .7, 1.8); g.rect(1269.1, 421, .6, .8); g.fill();
    // a lone tree of a few lumps, its shaded side away from the key
    g.fillStyle = p.clTreeD; g.beginPath(); g.rect(1251.7, 420.8, .6, 2.2);
    const TL = this.CLT; for (let k = 0; k < TL.length; k += 3) { g.moveTo(TL[k] + TL[k + 2], TL[k + 1]); g.arc(TL[k], TL[k + 1], TL[k + 2], 0, 6.283); }
    g.fill();
    g.fillStyle = p.clTree; g.beginPath();
    for (let k = 0; k < TL.length; k += 3) { const r = TL[k + 2] * .62, x = TL[k] + (.25 + p.lx * .35) * TL[k + 2], y = TL[k + 1] - .3 * TL[k + 2]; g.moveTo(x + r, y); g.arc(x, y, r, 0, 6.283); }
    g.fill();
  },

  // ---- the trees (art-spec 1.7) ----
  // An eastern red cedar is a crown of 25-40 lumpy masses from its own seed (cd.ms: [dx, dy, r, u, q, t, v] per mass,
  // u its place across the crown, t its height in it, v its shape among the MS variants). Painted: the short trunk,
  // a solid dark silhouette (so nothing shows through), each mass's body in one of five tones by how it faces the key
  // (a smooth ramp across the crown, no seam), a soft shadow under each mass, the lit cap on its upper side, a few
  // bronze flecks and, at night, the moon's rim.
  ML: [0, 0, 0, 0, 0, 0],
  lev(p, u, t, q) {
    const L = .36 + u * p.lx * .8 + Math.sqrt(Math.max(0, 1 - u * u)) * Math.max(0, p.lf) * .5 + (t - .5) * .2 + (q - .5) * .4;
    return L < .12 ? 0 : L > .84 ? 4 : Math.round(L * 4.2);
  },
  // the sub-circles of mass i scaled by k, shifted by (ox, oy) radii; only: the upper ones; a pine's tufts are pads,
  // squashed to .6 of their height; the hiding cedar's sprays are upright, 1.35 times as tall as wide, and its two
  // leaders are spires of small pointed sprays (variant 6: a flame of curves, apex 1.6 radii up, leaning downwind by
  // M[i + 4]; 7 and 8: the same flame tipped out to the left or the right by .45 rad about the middle of its foot)
  massPath(g, cd, i, k, ox, oy, only) {
    const M = cd.ms, U = this.MS, x = cd.x + M[i], y = cd.y + M[i + 1], r = M[i + 2], v = M[i + 6], fy = cd.pine ? .6 : cd.hide ? 1.35 : 1, fo = cd.hide ? fy : 1;
    if (v >= 6) {
      const cx = x + ox * r, cy = y + oy * r * fo, w = r * k, h = r * k * (only ? 1.3 : 1.6), b = w * (only ? .2 : .7) - w * .25, fx = cx, fy0 = cy + b;
      const a = v === 7 ? -.45 : v === 8 ? .45 : 0, cs = Math.cos(a), sn = Math.sin(a), up = -h - b, lean = v === 6 ? (M[i + 4] - .5) * .5 * r * k : 0;
      // the points about the foot (fx, fy0): apex (lean, up), corners (+-w, 0), bottom (0, .45 w)
      g.moveTo(fx + lean * cs - up * sn, fy0 + lean * sn + up * cs);
      this.qr(g, fx, fy0, cs, sn, w * .55, up + h * .65, w, 0); this.qr(g, fx, fy0, cs, sn, w * .6, w * .7, 0, w * .45);
      this.qr(g, fx, fy0, cs, sn, -w * .6, w * .7, -w, 0); this.qr(g, fx, fy0, cs, sn, -w * .55, up + h * .65, lean, up); g.closePath();
      return;
    }
    const o = v * 12;
    for (let j = 0; j < 12; j += 3) {
      if (only && U[o + j + 1] > .05) continue;
      const bx = x + (U[o + j] * k + ox) * r, by = y + (U[o + j + 1] * fy * k + oy * fo) * r, rr = U[o + j + 2] * r * k;
      g.moveTo(bx + rr, by);
      if (fy === 1) g.arc(bx, by, rr, 0, 6.283); else g.ellipse(bx, by, rr, rr * fy, 0, 0, 6.283);
    }
  },
  // a quadratic curve through points given about (fx, fy) and turned by the angle whose cosine and sine are cs, sn
  qr(g, fx, fy, cs, sn, ax, ay, bx, by) { g.quadraticCurveTo(fx + ax * cs - ay * sn, fy + ax * sn + ay * cs, fx + bx * cs - by * sn, fy + bx * sn + by * cs); },
  envPath(g, cd, s) {                        // the crown's envelope, scaled by s toward its centre line
    const E = cd.env, x = cd.x, y = cd.y, c = cd.cx;
    g.moveTo(x + c[0] + (E[0] - c[0]) * s, y + E[1]);
    for (let j = 2; j < E.length; j += 2) g.lineTo(x + c[j >> 1] + (E[j] - c[j >> 1]) * s, y + E[j + 1]);
    g.closePath();
  },
  // the solid silhouette: the envelope and the masses that reach its edge (cd.ed; the rest lie inside it and add
  // nothing to the one fill)
  crownPath(g, cd) {
    this.envPath(g, cd, .85);
    const D = cd.ed; for (let j = 0; j < D.length; j++) this.massPath(g, cd, D[j], 1, 0, 0, false);
    // the guaranteed cover over x 1132-1168, y 440-458 (contracts C.3 N5): no hard box but a scalloped patch, the box
    // inset 3 px and sprays of r 3.2 every 5 px or less along its edges (HCOV), never right of x 1169.5
    if (cd.hide) { const C = this.HCOV; g.rect(1135, 443, 30, 12); for (let j = 0; j < C.length; j += 2) { g.moveTo(C[j] + 3.2, C[j + 1]); g.arc(C[j], C[j + 1], 3.2, 0, 6.283); } }
  },
  // The trees T[0..n-1] (cedars), painted color by color: one tree into its sprite, or every cedar of a row in view
  // when painting live, each under its own sway K[i] (a path takes the transform when it is built, so one fill per
  // color serves them all; contracts D, critic B3). A sliced build (prewarm) paints in phase 0 the trunks, the
  // silhouettes and the darkest bodies, in phase 1 the next two bodies, in phase 2 the rest. The hiding cedar painted
  // live (147 sprays, some 2000 curves a frame) fills paths of its own instead, kept while the palette holds
  // (hidePaths), after each color's shared fill: trees never overlap, so the picture is the same.
  paintCedar(g, p, cd) {
    if (cd.pine) { this.paintPine(g, p, cd); return; }
    this.ONE[0] = cd; this.paintTrees(g, p, this.ONE, 1, null);
  },
  ONE: [null], TV: [], TK: new Float32Array(9), TVE: [], PK: new Float32Array(1),
  tx(g, cd, K, i) { if (K) { g.save(); g.translate(0, cd.y); g.transform(1, 0, K[i], 1, 0, 0); g.translate(0, -cd.y); } },
  // the passes (TP): 0-1 the trunks, 2 the silhouette, 3-6 the bodies, 7 their soft shadows, 8 the sunlit tips, 9 the
  // bronze flecks, 10 the moon's rim; a sliced build's phase ph paints passes TP0[ph + 1] to TP1[ph + 1] - 1
  TP0: [0, 0, 4, 6], TP1: [11, 4, 6, 11],
  paintTrees(g, p, T, nt, K) {
    const ph = this.ph, j0 = this.TP0[ph + 1], j1 = this.TP1[ph + 1];
    for (let t = 0; t < nt; t++) { const M = T[t].ms, LV = T[t].lv; for (let i = 0, j = 0; i < M.length; i += 7, j++) LV[j] = this.lev(p, M[i + 3], M[i + 5], M[i + 4]); }
    let hi = -1;
    if (this.live && p === this.FP) for (let t = 0; t < nt; t++) if (T[t].hide) hi = t;
    const HP = hi < 0 ? null : this.hidePaths(T[hi], p), ns = hi < 0 ? nt : nt - 1;
    for (let j = j0; j < j1; j++) {
      if (j === 10 && !(p.night && p.rimA > .01)) continue;
      g.beginPath(); let any = false;
      for (let t = 0; t < nt; t++) { if (t === hi) continue; this.tx(g, T[t], K, t); if (this.treePass(g, j, T[t], p)) any = true; if (K) g.restore(); }
      // (a pass that always filled still does, so the draw calls of a row without the hiding cedar stay as they were)
      if (ns && (any || j < 4 || j === 7 || j === 10)) this.passPaint(g, j, p, null);
      if (HP && HP.n[j]) { this.tx(g, T[hi], K, hi); this.passPaint(g, j, p, HP.P[j]); if (K) g.restore(); }
    }
  },
  // pass j's colour and fill (or the rim's stroke), of the current path or of the Path2D pa
  passPaint(g, j, p, pa) {
    if (j === 10) { g.strokeStyle = p.rim; g.lineWidth = .55; g.globalAlpha = p.rimA * 1.4; if (pa) g.stroke(pa); else g.stroke(); g.globalAlpha = 1; return; }
    g.fillStyle = j === 0 ? p.bark : j === 1 ? p.barkL : j === 2 ? p.cR0 : j === 3 ? p.cR1 : j === 4 ? p.cR2 : j === 5 ? p.cR3 : j === 6 ? p.cR4 : j === 7 ? p.cDeep : j === 8 ? p.cR5 : p.cFleck;
    if (j === 7) g.globalAlpha = .36;
    if (pa) g.fill(pa); else g.fill();
    if (j === 7) g.globalAlpha = 1;
  },
  // pass j of tree cd into the path g (a context or a Path2D): whether it added anything
  treePass(g, j, cd, p) {
    const M = cd.ms, LV = cd.lv, lx = p.lx, x = cd.x, y = cd.y;
    if (j < 2) {
      // the short trunks of shredded red-brown bark (the hiding cedar has two stems grown together), lit on the right
      const h = cd.h, tw = 1.2 + h * .014;
      for (let s = 0; s < cd.stems.length; s += 2) { const sx = x + cd.stems[s], th = h * cd.stems[s + 1]; if (j) g.rect(sx + tw * .1, y - th, tw * .6, th + .5); else g.rect(sx - tw, y - th, tw * 2, th + .5); }
      return cd.stems.length > 0;
    }
    if (j === 2) { this.crownPath(g, cd); return true; }   // the solid silhouette in the deepest shade
    let any = false;
    if (j < 7) {
      // the bodies, darkest first, each shifted toward the light so a dark rim stays on its shaded side; the darkest
      // pass also lightens the crown's core (the crevices between the masses), and each lighter pass carries the lit
      // caps of the masses one tone darker (their upper lumps, toward the key)
      const L = j - 2, ox = lx * .12, oy = -.08, cx = lx * .34 + .04, cy = -.3;
      if (L === 1) { this.envPath(g, cd, .7); any = true; }
      for (let i = 0, k = 0; i < M.length; i += 7, k++) {
        if (LV[k] === L) { this.massPath(g, cd, i, .86, ox, oy, false); any = true; }
        else if (L >= 3 && LV[k] + 1 === L) { this.massPath(g, cd, i, .5, cx, cy, true); any = true; }
      }
      return any;
    }
    if (j === 7) {
      // the soft shadow each lit mass casts on the one below it (the shaded side is dark enough without)
      const sy = cd.hide ? .78 : .58;
      for (let i = 0, k = 0; i < M.length; i += 7, k++) { if (LV[k] < 2) continue; const r = M[i + 2], bx = x + M[i] - lx * .2 * r, by = y + M[i + 1] + sy * r; g.moveTo(bx + r * .62, by); g.ellipse(bx, by, r * .62, r * .22, 0, 0, 6.283); any = true; }
      return any;
    }
    if (j === 8) {
      // the sunlit tips on the brightest masses
      const cx = lx * .34 + .04, cy = -.3;
      for (let i = 0, k = 0; i < M.length; i += 7, k++) if (LV[k] === 4) { this.massPath(g, cd, i, .44, cx * 1.1, cy * 1.15, true); any = true; }
      return any;
    }
    if (j === 9) {
      // a few bronze flecks (old scale leaves)
      for (let i = 0; i < M.length; i += 7) {
        const q = M[i + 4]; if (q < .4 || q > .46) continue;
        const r = M[i + 2], bx = x + M[i] + r * .3, by = y + M[i + 1] - r * .1, rr = Math.min(1, r * .2); g.moveTo(bx + rr, by); g.arc(bx, by, rr, 0, 6.283); any = true;
      }
      return any;
    }
    // rim: the moon at night on the side of each crown facing it (x 680); by day the dark foliage takes none
    const sd = x > 680 ? -1 : 1, a0 = sd > 0 ? -1.2 : Math.PI - .2, a1 = sd > 0 ? .3 : Math.PI + 1.2, fy = cd.hide ? 1.35 : 1;
    for (let i = 0; i < M.length; i += 7) {
      if (M[i + 3] * sd < (cd.hide ? .7 : .5)) continue;     // the hiding cedar's small sprays: only the outermost
      const r = M[i + 2] * .85, bx = x + M[i], by = y + M[i + 1];
      g.moveTo(bx + Math.cos(a0) * r, by + Math.sin(a0) * r * fy);
      if (fy === 1) g.arc(bx, by, r, a0, a1); else g.ellipse(bx, by, r, r * fy, 0, a0, a1);
      any = true;
    }
    return any;
  },
  // The hiding cedar's paths for live painting, in world units (its sway is the context's transform when they are
  // filled): the trunks, the silhouette, the flecks and the rim once; the bodies, their shadows and the tips whenever
  // the blended palette moves on (this.pv: a 1/64 step of the mix), which is what sets their tones and offsets.
  HPK: {P: [], n: new Uint8Array(11), pv: -1},
  hidePaths(cd, p) {
    const H = this.HPK;
    if (!H.P.length) for (let j = 0; j < 11; j++) { H.P.push(null); if (j < 3 || j > 8) { H.P[j] = new Path2D(); H.n[j] = this.treePass(H.P[j], j, cd, p) ? 1 : 0; } }
    if (H.pv !== this.pv) { H.pv = this.pv; for (let j = 3; j < 9; j++) { H.P[j] = new Path2D(); H.n[j] = this.treePass(H.P[j], j, cd, p) ? 1 : 0; } }
    return H;
  },
  // A pitch pine (art-spec 1.7): a crooked, plated trunk and a few bare branches under an open, flat-topped crown of
  // separate needle tufts with the sky between them.
  paintPine(g, p, cd) {
    const T = cd.trunk, B = cd.br, M = cd.ms, x = cd.x, y = cd.y, lx = p.lx;
    g.beginPath();
    for (let k = 0; k < T.length; k += 3) { const w = T[k + 2]; k ? g.lineTo(x + T[k] - w, y + T[k + 1]) : g.moveTo(x + T[k] - w, y + T[k + 1]); }
    for (let k = T.length - 3; k >= 0; k -= 3) g.lineTo(x + T[k] + T[k + 2], y + T[k + 1]);
    g.closePath(); g.fillStyle = p.pnTrunk; g.fill();
    g.beginPath(); for (let k = 0; k < B.length; k += 4) { g.moveTo(x + B[k], y + B[k + 1]); g.quadraticCurveTo(x + (B[k] + B[k + 2]) / 2, y + Math.min(B[k + 1], B[k + 3]) - 1.2, x + B[k + 2], y + B[k + 3]); }
    g.strokeStyle = p.pnTrunk; g.lineWidth = 1.3; g.stroke();
    g.beginPath(); for (let k = 3; k < T.length - 3; k += 3) { g.moveTo(x + T[k] + T[k + 2] * .2, y + T[k + 1]); g.lineTo(x + T[k + 3] + T[k + 5] * .2, y + T[k + 4]); }
    g.strokeStyle = p.pnTrunkL; g.lineWidth = .7; g.stroke();
    const n = M.length;
    g.beginPath(); for (let i = 0; i < n; i += 7) this.massPath(g, cd, i, 1, 0, 0, false); g.fillStyle = p.pnSh; g.fill();
    g.beginPath(); for (let i = 0; i < n; i += 7) this.massPath(g, cd, i, .8, lx * .16, -.12, false); g.fillStyle = p.pnBase; g.fill();
    g.beginPath(); for (let i = 0; i < n; i += 7) { if (M[i + 3] * lx < -.25 && p.lf < .5) continue; this.massPath(g, cd, i, .48, lx * .34 + .05, -.3, true); }
    g.fillStyle = p.pnLit; g.fill();
  },
  // the trees' detail overlay: fine sprays breaking each cedar's edge, needles bristling from the pine's tufts; the
  // trees T[0..n-1] of one kind under their sways K (null: none). The hiding cedar takes none: its small pointed
  // sprays already break its edge
  detailTrees(c, p, T, nt, K) {
    const a2 = this.a2, pine = T[0].pine;
    c.beginPath();
    for (let t = 0; t < nt; t++) {
      const cd = T[t], M = cd.ms; if (cd.hide) continue;
      this.tx(c, cd, K, t);
      for (let i = 0; i < M.length; i += 7) {
        const u = M[i + 3]; if (!pine && Math.abs(u) < .6 && M[i + 5] < .85) continue;
        const r = M[i + 2], bx = cd.x + M[i], by = cd.y + M[i + 1], sd = u < 0 ? -1 : 1;
        for (let j = 0; j < 3; j++) {
          const a = pine ? -2.6 + j * 1.2 + hash(i * .7 + j) * .5 : (sd > 0 ? -1.1 : -2.05) + (hash(i * 1.3 + j * 7.1) - .5) * 1.4, d = r * (pine ? .75 : .8);
          const sx = bx + Math.cos(a) * d, sy = by + Math.sin(a) * d * .9;
          c.moveTo(sx, sy); c.lineTo(sx + Math.cos(a) * r * .34, sy + Math.sin(a) * r * .3);
        }
      }
      if (K) c.restore();
    }
    c.strokeStyle = pine ? p.pnLit : p.cR3; c.lineWidth = .3; c.globalAlpha = a2 * .7; c.stroke(); c.globalAlpha = 1;
  },
  // a tree's cast shadow: its crown and trunk sheared from its foot (k .25 on the back dune); the caller sets alpha
  cedarShadow(g, p, cd) {
    if (this.live && (cd.x + cd.cw < this.vx0 - 8 || cd.x - cd.cw - cd.h * p.castL * .8 > this.vx1 + 8)) return;
    g.save();
    if (this.shear(g, p, cd.y, .25)) {
      g.beginPath();
      if (cd.pine) { for (let i = 0; i < cd.ms.length; i += 7) this.massPath(g, cd, i, 1, 0, 0, false); g.rect(cd.x - 1.4, cd.y - cd.h * .62, 2.8, cd.h * .62); }
      else this.crownPath(g, cd);
      g.fill();
    }
    g.restore();
  },

  // ---- the beach (art-spec 1.5): opaque sand from y BEACH + 4 (a 3 px feathered top) to y 545 (R6) ----
  // part (the strips' parts, see strip()): null all of it, 1 the soft sand, 2 the small sharp things on it (the wrack
  // line, shells and pebbles), 3 the trees' shadows over them. The soft part's sprite carries the shadows too, under
  // the small things, so they crossfade with the sand as the back dune's do in its sprite (a transparent sprite of
  // shadows alone would not: the cache lays a light state over the other at f, it does not fade the first); painted
  // live they come last, over the small things, at this.ka (a sliced build, prewarm: phase 0 the sand and the small
  // things, 1 the shadows)
  paintBeach(g, p, part) {
    const x0 = this.xr0(4), x1 = this.xr1(4), ph = this.ph;
    if ((part === 1 || !part) && ph < 1) this.beachSand(g, p, x0, x1);
    if ((part === 2 || !part) && ph < 1) this.beachBits(g, p, x0, x1);
    // the long tree shadows that reach across the sand (art-spec 2.5; R1 up and left, R2 long up the beach)
    if ((part === 3 || !part || (part === 1 && !this.live)) && ph !== 0 && p.cast > .02) {
      g.save(); g.beginPath(); g.rect(x0, 491, x1 - x0, 54); g.clip();
      g.fillStyle = p.shCol; g.globalAlpha = p.shA * Math.min(1, p.cast * 1.2) * .85 * this.ka;
      for (let i = 0; i < CEDARS.length; i++) this.cedarShadow(g, p, CEDARS[i]);
      g.globalAlpha = 1; g.restore();
    }
  },
  beachSand(g, p, x0, x1) {
    g.fillStyle = this.grad(g, p, 0); g.fillRect(x0, 489, x1 - x0, 56);
    // the sky's sheen on the wet band
    if (this.yin(492, 498)) {
      g.beginPath(); for (let k = 0; k < 70; k++) { const x = hash(k * 3.7 + 1) * W; if (x < x0 - 30 || x > x1) continue; const y = 492.5 + hash(k * 1.3) * 5, l = 8 + hash(k + 5) * 26; g.moveTo(x, y); g.lineTo(x + l, y + .3); }
      g.strokeStyle = p.bsSheen; g.lineWidth = 1; g.globalAlpha = .55; g.stroke(); g.globalAlpha = 1;
    }
    // wind ripples
    const RP = this.RP;
    if (this.yin(505, 546)) {
      g.beginPath(); for (let k = 0; k < RP.length; k += 3) { const x = RP[k]; if (x < x0 - 20 || x > x1) continue; const y = RP[k + 1], l = RP[k + 2]; g.moveTo(x, y); g.quadraticCurveTo(x + l * .5, y - .8, x + l, y); }
      g.strokeStyle = p.bsDryL; g.lineWidth = .8; g.globalAlpha = .6; g.stroke();
      g.beginPath(); for (let k = 0; k < RP.length; k += 3) { const x = RP[k]; if (x < x0 - 20 || x > x1) continue; const y = RP[k + 1] + .9, l = RP[k + 2]; g.moveTo(x + 1, y); g.quadraticCurveTo(x + l * .5, y - .6, x + l - 1, y); }
      g.strokeStyle = p.bsSh; g.lineWidth = .6; g.globalAlpha = .45; g.stroke(); g.globalAlpha = 1;
    }
  },
  beachBits(g, p, x0, x1) {
    // the wrack line of dried weed at high water, then shells and pebbles
    const WR = this.WR;
    if (this.yin(497, 505)) {
      g.beginPath(); for (let k = 0; k < WR.length; k += 3) { const x = WR[k]; if (x < x0 - 6 || x > x1) continue; const y = WR[k + 1], r = WR[k + 2], a = (hash(k) - .5) * .5; g.moveTo(x - r * 1.6, y + a); g.quadraticCurveTo(x, y - .7 - a, x + r * 1.7, y + .2); }
      g.strokeStyle = p.wrack; g.lineWidth = .6; g.globalAlpha = .6; g.stroke();
      g.beginPath(); for (let k = 0; k < WR.length; k += 6) { const x = WR[k] + .5, y = WR[k + 1] + .3, r = .35 + WR[k + 2] * .15; if (x < x0 - 6 || x > x1) continue; g.moveTo(x + r, y); g.arc(x, y, r, 0, 6.283); }
      g.fillStyle = p.wrackL; g.globalAlpha = .7; g.fill(); g.globalAlpha = 1;
    }
    const SD = this.SD;
    for (let pass = 0; pass < 2; pass++) {
      g.beginPath();
      for (let k = 0; k < SD.length; k += 4) { if (SD[k + 3] !== pass) continue; const x = SD[k]; if (x < x0 - 3 || x > x1) continue; const y = SD[k + 1], r = SD[k + 2]; if (this.live && y - 1 > this.vy1) continue; g.moveTo(x + r, y); g.ellipse(x, y, r, r * .6, 0, 0, 6.283); }
      g.fillStyle = pass ? p.pebble : p.shell; g.fill();
    }
  },

  // ---- the back dune (layer 14): ground, sand texture, shrubs, goldenrod, tree shadows ----
  ridgePath(g, f, y1, x0, x1, step) {
    g.moveTo(x0, y1);
    for (let x = x0; x <= x1; x += step) g.lineTo(x, f(x) + (hash(Math.round(x) * .71) - .5) * 2);
    g.lineTo(x1, f(x1)); g.lineTo(x1, y1); g.closePath();
  },
  // part: null all of it, 1 the soft ground and its shading, 2 the sunlit crest and the small sharp things on the face
  // (a sliced build, prewarm: phase 0 the ground and its washes, 1 its shadows, 2 its hatching, 3 the rest)
  paintBackDune(g, p, part) {
    const x0 = this.xr0(8), x1 = this.xr1(8), ph = this.ph;
    if (part !== 2 && ph < 3) this.backDuneGround(g, p, x0, x1);
    if (part !== 1 && (ph < 0 || ph === 3)) this.backDuneBits(g, p, x0, x1);
  },
  backDuneGround(g, p, x0, x1) {
    const ph = this.ph;
    if (ph < 1) { g.beginPath(); this.ridgePath(g, backDuneY, 604, x0, x1, 6); g.fillStyle = this.grad(g, p, 1); g.fill(); }
    g.save(); g.beginPath(); this.ridgePath(g, backDuneY, 604, x0, x1, 6); g.clip();
    // soft washes, like a painter's second layer
    if (ph < 1 && this.yin(525, 604)) {
      g.beginPath(); for (let k = 0; k < 40; k++) { const x = hash(k * 2.3 + 50) * W; if (x < x0 - 60 || x > x1 + 60) continue; const y = backDuneY(x) + 14 + hash(k * 1.7) * 60; g.moveTo(x + 40, y); g.ellipse(x, y, 30 + hash(k + 3) * 40, 5 + hash(k + 8) * 6, 0, 0, 6.283); }
      g.fillStyle = p.dnSh; g.globalAlpha = .12; g.fill(); g.globalAlpha = 1;
    }
    // the trees' cast shadows and contact shadows
    if (ph < 0 || ph === 1) {
      g.fillStyle = p.shCol;
      if (p.cast > .02) { g.globalAlpha = p.shA * Math.min(1, p.cast * 1.2) * .85; for (let i = 0; i < CEDARS.length; i++) this.cedarShadow(g, p, CEDARS[i]); }
      g.globalAlpha = Math.max(.14, p.shA * .7);
      g.beginPath(); for (let i = 0; i < CEDARS.length; i++) { const cd = CEDARS[i], rw = cd.cw * .7; g.moveTo(cd.x + rw, cd.y + .5); g.ellipse(cd.x, cd.y + .5, rw, cd.cw * .12, 0, 0, 6.283); } g.fill();
      g.globalAlpha = 1;
    }
    // sand hatching (light and dark strokes)
    const HB = this.HB;
    for (let pass = ph < 0 || ph === 2 ? 0 : 2; pass < 2; pass++) {
      g.beginPath();
      for (let k = 0; k < HB.length; k += 4) { if (HB[k + 3] !== pass) continue; const x = HB[k]; if (x < x0 - 20 || x > x1) continue; const y = backDuneY(x) + HB[k + 1], l = HB[k + 2]; if (this.live && y - 3 > this.vy1) continue; g.moveTo(x, y); g.quadraticCurveTo(x + l * .5, y - 2.5, x + l, y - .8); }
      g.strokeStyle = pass ? p.dnHD : p.dnHL; g.lineWidth = 1.1; g.globalAlpha = pass ? .4 : .5; g.stroke();
    }
    g.globalAlpha = 1;
    g.restore();
  },
  backDuneBits(g, p, x0, x1) {
    // the sunlit crest
    g.beginPath(); for (let x = x0; x <= x1; x += 6) { const y = backDuneY(x) + (hash(Math.round(x) * .71) - .5) * 2 + .6; x === x0 ? g.moveTo(x, y) : g.lineTo(x, y); }
    g.strokeStyle = p.dnTop; g.lineWidth = 1.4; g.globalAlpha = .8; g.stroke(); g.globalAlpha = 1;
    // dry beachgrass tufts on the dune face, then the small things standing in front of them (items)
    if (this.yin(505, 580)) {
      this.tufts(g, p, this.DTB, 1, p.gb3, p.gb5, p.seedD);
      if (this.live && this.z < this.XF1) this.itemSprites(g, p); else this.items(g, p, -1);
    }
  },
  // The back dune's shrubs, bayberry (grey-green, waxy grey berries) and beach plum (dusky purple fruit), its goldenrod
  // clumps and its log: those of group i (EG, SHG, GCG; LGI the log's group), or all of them (i -1)
  items(g, p, i) {
    this.shrubs(g, p, i < 0 ? this.SHB : this.SHG[i]);
    const GL = i < 0 ? this.GCB : this.GCG[i];
    if (GL.length) this.golds(g, p, GL, 0, 0, this.live);
    if (i < 0 || i === this.LGI) this.log(g, p);
  },
  // a bleached driftwood log half sunk in the dune's face, between the stations and below the sisters' hands (AP10:
  // more than 80 px from every LANES[i]): seated on a contact shadow, rounded and tapering to the left, a sawn end to
  // the right, a broken stub, its underside and the cracks of its grain in the dark tone
  log(g, p) {
    if (!this.live || this.vis(748, 540, 800, 551)) {
      g.fillStyle = p.shCol; g.globalAlpha = Math.max(.14, p.shA * .7);
      g.beginPath(); g.ellipse(775, 548.7, 24.5, 1.4, -.02, 0, 6.283); g.fill(); g.globalAlpha = 1;
      g.fillStyle = p.dnHL; g.beginPath(); g.moveTo(753, 546.1); g.quadraticCurveTo(774, 543, 796.6, 544.4); g.lineTo(797, 547.9);
      g.quadraticCurveTo(774, 546.9, 753, 548.6); g.quadraticCurveTo(750.6, 547.4, 753, 546.1);
      g.moveTo(782.4, 544.4); g.lineTo(785.8, 541.9); g.lineTo(786.9, 542.5); g.lineTo(785, 544.2); g.fill();
      g.strokeStyle = p.dnHD; g.lineWidth = .5; g.beginPath(); g.moveTo(753.4, 548.3); g.quadraticCurveTo(774, 546.6, 796.4, 547.6);
      g.moveTo(785, 544.2); g.lineTo(786.9, 542.5); g.stroke();
      g.globalAlpha = .4; g.lineWidth = .3; g.beginPath(); g.moveTo(758, 546.3); g.quadraticCurveTo(768, 545.1, 779, 545.2);
      g.moveTo(766, 547.3); g.quadraticCurveTo(778, 546.3, 791, 546.4); g.moveTo(788, 545); g.lineTo(794.5, 544.9); g.stroke();
      g.fillStyle = p.dnHD; g.globalAlpha = .5; g.beginPath(); g.ellipse(796.8, 546.15, .75, 1.7, 0, 0, 6.283); g.fill(); g.globalAlpha = 1;
    }
  },
  // The shrubs painted live between z 1.15 and XF1 cost more than all the rest of the dune's small things (some 1500
  // small lumps), and the goldenrod and the log take eight draw calls, so there they all come from 2.6x sprites of
  // their own, one per group of overlapping items (EG); over the handover (XF0-XF1) the live items go under the fading
  // sprites, as in put(). A group whose sprite is not in the cache for this light yet is painted live, and is built
  // (drawn at alpha 0) only in a frame that has forced no other build so far, one group a frame, so they never hold
  // back the cedars' or the house's sprites at a cut. this.live is off while a sprite draws, so a sprite built here
  // holds all of its group's items.
  itemSprites(g, p) {
    const z = this.z, u = this.xf(z), E = this.EG, ga = g.globalAlpha, m = this.m, a = Math.floor(m), res = this.ds * 2.6;
    if (u > 0) this.items(g, p, -1);
    if (u >= 1) return;
    let built = false;
    for (let i = 0; i < E.length; i++) {
      const e = E[i]; if (!this.vis(e.x, e.y, e.x + e.w, e.y + e.h)) continue;
      const w = e.w * res, h = e.h * res, ok = Art.cache.has(e.n[1], a, w, h) && (m === a || Art.cache.has(e.n[1], a + 1, w, h));
      if (!ok && u === 0) this.items(g, p, i);
      if (!ok && (built || this.fb > 0)) continue;
      this.live = false; g.globalAlpha = ok ? ga * (1 - u) : 0;
      this.sprite(g, e, z);
      g.globalAlpha = ga; this.live = true; built = built || !ok;
    }
  },
  paintItems(g, p, i) { this.items(g, p, i); },
  // the shrubs, batched by layer across all of them (8 fills): SH = [x, y, w, h, kind]; kind > .62 is beach plum.
  // Each is a low rounded mound: a dome with lumps along its crown, its body turned to the light, lit lumps up top.
  shrubs(g, p, SH) {
    const x0 = this.xr0(30), x1 = this.xr1(30), lx = p.lx;
    for (let L = 0; L < 8; L++) {
      const plum = L % 2 === 1, layer = L >> 1;
      if (L === 1) continue;                       // both kinds share the dark of their bodies (one fill)
      g.beginPath(); let any = false;
      for (let k = 0; k < SH.length; k += 5) {
        const x = SH[k]; if (x < x0 || x > x1 || (L > 0 && (SH[k + 4] > .62) !== plum)) continue;
        const y = SH[k + 1], w = SH[k + 2], h = SH[k + 3]; any = true;
        if (layer < 3) for (let m = 0; m < 2; m++) {
          // two overlapping domes of different sizes, lumps along their crowns
          const hm = h * (m ? .62 + .25 * hash(x * 3.1) : 1), wm = w * (m ? .5 : .66), cxm = x + w * (m ? .24 : -.14), n = 3 + Math.floor(wm / 5);
          const sh = layer === 0 ? 0 : layer === 1 ? .1 : .2, sc = layer === 0 ? 1 : layer === 1 ? .9 : .5, ox = cxm + lx * hm * sh, oy = y - hm * sh * .8;
          if (layer < 2) { g.moveTo(ox - wm * .5 * sc, y); g.ellipse(ox, y, wm * .5 * sc, hm * .78 * sc, 0, Math.PI, 2 * Math.PI); g.closePath(); }
          for (let j = 0; j < n; j++) {
            const u = (j + .5) / n, a = Math.PI * (1 + u), hj = hash(x * .37 + j + m * 11);
            if (layer === 2 && Math.cos(a) * lx - Math.sin(a) * .8 < .25) continue;
            const r = hm * (.26 + .16 * hj) * (layer === 2 ? .7 : 1), bx = ox + Math.cos(a) * wm * .5 * sc * .82, by = oy + Math.sin(a) * hm * .74 * sc + r * .3;
            g.moveTo(bx + r, by); g.arc(bx, by, r, 0, 6.283);
          }
        } else for (let j = 0; j < 4 + Math.floor(w / 3); j++) {
          const u = hash(x * 1.7 + j) - .5, v = hash(x + j * 2.1), bx = x + u * w * .8, by = y - h * (.15 + .6 * v) * (1 - Math.abs(u) * 1.2), r = plum ? .85 : .55;
          g.moveTo(bx + r, by); g.arc(bx, by, r, 0, 6.283);
        }
      }
      if (!any) continue;
      g.fillStyle = layer === 0 ? p.bayD : layer === 1 ? (plum ? p.plum : p.bay) : layer === 2 ? (plum ? p.plumBloom : p.bayLit) : (plum ? p.plumFruit : p.bayBerry);
      g.globalAlpha = layer === 2 ? (plum ? .5 : .9) : 1; g.fill();
    }
    g.globalAlpha = 1;
  },
  // goldenrod clumps, batched (3 calls): L = [x, y, h]; amp > 0 sways them with the wind (live); cull to the view
  golds(g, p, L, t, amp, cull) {
    const x0 = cull ? this.vx0 - 30 : -1e9, x1 = cull ? this.vx1 + 30 : 1e9;
    for (let pass = 0; pass < 3; pass++) {
      g.beginPath();
      for (let k = 0; k < L.length; k += 3) {
        const x = L[k]; if (x < x0 || x > x1) continue;
        const y = L[k + 1], h = L[k + 2], sw = amp ? (Math.sin(t * 1.4 + x * .02) * .8 + .5) * amp : 0;
        for (let j = 0; j < 5; j++) {
          const a = -.55 + j * .27 + sw * .04, hh = h * (.75 + .3 * hash(x + j)), bx = x + j * .6, sa = Math.sin(a + .3), tx = bx + sa * hh * .55 + sw, ty = y - hh;
          if (pass === 0) { g.moveTo(bx, y); g.quadraticCurveTo(bx + Math.sin(a) * hh * .3, y - hh * .6, tx, ty); continue; }
          for (let q = 0; q < 6; q++) {
            const u = q / 6, px = tx - sa * hh * .38 * u + u * 1.4 + (pass === 2 ? .35 : 0), py = ty + hh * .34 * u - (pass === 2 ? .35 : 0), r = (1.25 - u * .5) * h / 22 * (pass === 2 ? .7 : 1);
            g.moveTo(px + r, py); g.arc(px, py, r, 0, 6.283);
          }
        }
      }
      if (pass === 0) { g.strokeStyle = p.goldStem; g.lineWidth = .55; g.stroke(); }
      else { g.fillStyle = pass === 2 ? p.goldLit : p.goldSh; g.fill(); }
    }
  },

  // ---- the front dune (layer 17; R6: only to HW_Y): ground, texture, the lane posts ----
  // part: null all of it, 1 the soft ground and its shading, 2 the tufts, the crest and the lane posts
  paintFrontDune(g, p, part) {
    const x0 = this.xr0(8), x1 = this.xr1(8);
    if (part !== 2) { g.beginPath(); this.ridgePath(g, frontDuneY, HW_Y, x0, x1, 6); g.fillStyle = this.grad(g, p, 2); g.fill(); }
    g.save(); g.beginPath(); this.ridgePath(g, frontDuneY, HW_Y, x0, x1, 6); g.clip();
    if (part !== 2) this.frontDuneShade(g, p, x0, x1);
    if (part !== 1) this.frontDuneTufts(g, p);
    g.restore();
    if (part !== 1) this.frontDuneTop(g, p, x0, x1);
  },
  frontDuneShade(g, p, x0, x1) {
    g.beginPath(); for (let k = 0; k < 30; k++) { const x = hash(k * 3.1 + 90) * W; if (x < x0 - 60 || x > x1 + 60) continue; const y = frontDuneY(x) + 10 + hash(k * 2.2) * 30; g.moveTo(x + 40, y); g.ellipse(x, y, 34 + hash(k + 1) * 40, 4 + hash(k + 6) * 5, 0, 0, 6.283); }
    g.fillStyle = p.fdSh; g.globalAlpha = .14; g.fill(); g.globalAlpha = 1;
    const HF = this.HF;
    for (let pass = 0; pass < 2; pass++) {
      g.beginPath();
      for (let k = 0; k < HF.length; k += 4) { if (HF[k + 3] !== pass) continue; const x = HF[k]; if (x < x0 - 20 || x > x1) continue; const y = frontDuneY(x) + HF[k + 1], l = HF[k + 2]; g.moveTo(x, y); g.quadraticCurveTo(x + l * .5, y - 3, x + l, y - 1); }
      g.strokeStyle = pass ? p.fdDeep : p.dnHL; g.lineWidth = 1.3; g.globalAlpha = pass ? .35 : .45; g.stroke();
    }
    g.globalAlpha = 1;
  },
  frontDuneTufts(g, p) {
    this.tufts(g, p, this.DTF, 1, p.gb2, p.gb4, p.seedD);
    // the lane posts' shadows (weathered cedar stakes), each sheared from its own foot, in one fill (they are 350 px
    // apart and never overlap)
    if (p.cast > .02) {
      g.beginPath();
      for (let i = 0; i < 3; i++) { const x = LANES[i] + 70, y = frontDuneY(x) + 8; g.save(); this.shear(g, p, y, .45); g.rect(x - 1.6, y - 22, 3.2, 22); g.restore(); }
      g.fillStyle = p.shCol; g.globalAlpha = p.shA * Math.min(1, p.cast * 1.2); g.fill(); g.globalAlpha = 1;
    }
  },
  frontDuneTop(g, p, x0, x1) {
    g.beginPath(); for (let x = x0; x <= x1; x += 6) { const y = frontDuneY(x) + (hash(Math.round(x) * .71) - .5) * 2 + .7; x === x0 ? g.moveTo(x, y) : g.lineTo(x, y); }
    g.strokeStyle = p.fdTop; g.lineWidth = 1.5; g.globalAlpha = .75; g.stroke(); g.globalAlpha = 1;
    // the lane posts: weathered cedar stakes #7A6A55, lit side, cut top, a check or two in the wood
    g.fillStyle = p.post; g.beginPath(); for (let i = 0; i < 3; i++) { const x = LANES[i] + 70, y = frontDuneY(x) + 8; g.rect(x - 1.6, y - 22, 3.2, 22); } g.fill();
    g.fillStyle = p.postL; g.beginPath();
    for (let i = 0; i < 3; i++) { const x = LANES[i] + 70, y = frontDuneY(x) + 8; g.rect(x + .3, y - 22, 1.3, 22); g.moveTo(x - 1.6, y - 22); g.lineTo(x + 1.6, y - 22.9); g.lineTo(x + 1.6, y - 22); g.closePath(); }
    g.fill();
    g.fillStyle = p.postD; g.beginPath(); for (let i = 0; i < 3; i++) { const x = LANES[i] + 70, y = frontDuneY(x) + 8; g.rect(x - 1.6, y - 22, .7, 22); g.rect(x - .5, y - 20, .25, 17); g.rect(x + .85, y - 18, .22, 9); } g.fill();
  },

  // ---- live: beachgrass, the monarch, the lamp ----
  // beachgrass in six colour buckets (R4): G = {x, y, h, lean, ph, n per bucket}; amp the sway in px at h 30
  drawGrass(c, t, p, G, lw, amp) {
    const X = G.x, Y = G.y, Hh = G.h, Le = G.lean, Ph = G.ph, Bk = G.bk, x0 = this.vx0 - 40, x1 = this.vx1 + 40, gust = t * .55;
    for (let b = 0; b < 6; b++) {
      c.beginPath();
      for (let k = Bk[b]; k < Bk[b + 1]; k++) {
        const x = X[k]; if (x < x0 || x > x1) continue;
        const h = Hh[k], s = (Math.sin(t * 1.6 + x * .025 + Ph[k]) * .7 + Math.sin(gust + x * .006) * .5 + .45) * amp * h / 30;
        c.moveTo(x, Y[k]); c.quadraticCurveTo(x + Le[k] * .3 + s * .3, Y[k] - h * .55, x + Le[k] + s, Y[k] - h);
      }
      c.strokeStyle = p[LandArt.GBK[b]]; c.lineWidth = lw; c.stroke();
    }
    c.beginPath();
    for (let k = 0; k < X.length; k++) {
      if (Hh[k] < G.seedH || Ph[k] > 3.4) continue;
      const x = X[k]; if (x < x0 || x > x1) continue;
      const h = Hh[k], s = (Math.sin(t * 1.6 + x * .025 + Ph[k]) * .7 + Math.sin(gust + x * .006) * .5 + .45) * amp * h / 30, tx = x + Le[k] + s, ty = Y[k] - h;
      c.moveTo(x + (Le[k] + s) * .82, Y[k] - h * .8); c.lineTo(tx, ty);
    }
    c.strokeStyle = p.seed; c.lineWidth = lw * 1.7; c.stroke();
  },
  drawMonarch(c, t, p) {
    // a monarch working the goldenrod on the afternoon of round 1 (bible 9.1)
    const mo = this.mo, x = 506 + Math.sin(t * .7 * mo) * 16 + Math.sin(t * 1.9 * mo) * 5, y = frontDuneY(506) - 30 + Math.sin(t * 1.3 * mo) * 6, f = .25 + Math.abs(Math.sin(t * 13 * mo)) * .75;
    c.beginPath(); c.ellipse(x - 1.4 * f, y, 1.6 * f, 1.2, -.4, 0, 6.283); c.ellipse(x + 1.4 * f, y, 1.6 * f, 1.2, .4, 0, 6.283);
    c.fillStyle = p.monarch; c.fill();
    c.beginPath(); c.moveTo(x, y - 1); c.lineTo(x, y + 1.2); c.strokeStyle = p.monarchD; c.lineWidth = .6; c.stroke();
  },
  // world x or y snapped to the device pixel grid of the current camera (so a small bright shape keeps its core)
  snap(v, axis) {
    const V = S.camView; if (!V) return v;
    const o = axis ? V.fy : V.fx, s = axis ? CY : CX, off = axis ? view.oy : view.ox, d = ((v - o) * V.z + s) * this.ds + off;
    return o + ((Math.round(d) - off) / this.ds - s) / V.z;
  },
  // The lamp from lamp = S.lamp (art-spec 1.3, N8): fl 0-5 small whale-oil flames at 45% of the glazing height,
  // spread over 6 px. Below z 2 they read as one glowing bar (a #FFC861 core in a #F59E3B rim and a faint bloom), from
  // z 2 as five flickering flames (crossfaded over z 1.8-2.2); the warm panes; a soft, static halo of radius 26.
  lamp(c, t, lamp, z) {
    const halo = clamp(lamp.halo || 0, 0, 1), fl = clamp(lamp.flames || 0, 0, 5), fy = 379.55, fk = this.fk;
    if (halo > 0) { c.fillStyle = '#8f6232'; c.globalAlpha = .55 * halo; c.fillRect(1179.5, 373.5, 17, 11); c.globalAlpha = 1; }
    if (fl > 0) {
      const u = z <= 1.8 ? 0 : z >= 2.2 ? 1 : this.ss((z - 1.8) / .4);
      if (u < 1) {
        const w = fl >= 1 ? .6 + .75 * (fl - 1) : .6 * fl, cx = this.snap(1185 + .75 * (Math.max(1, fl) - 1), 0), cy = this.snap(fy, 1);
        const k = (1 - u) * (1 - .07 * fk * (.5 + .5 * Math.sin(t * 7.3) * Math.sin(t * 2.9 + 1)));
        c.globalCompositeOperation = 'lighter'; c.fillStyle = '#f59e3b'; c.globalAlpha = .32 * k;
        c.beginPath(); c.ellipse(cx, cy, w + 1.6, 2.3, 0, 0, 6.283); c.fill();
        c.globalCompositeOperation = 'source-over'; c.globalAlpha = .95 * k;
        c.beginPath(); c.ellipse(cx, cy, w + .7, 1.35, 0, 0, 6.283); c.fill();
        c.fillStyle = '#ffc861'; c.globalAlpha = k; c.beginPath(); c.ellipse(cx, cy + .05, Math.max(.4, w), .75, 0, 0, 6.283); c.fill();
        c.globalAlpha = 1;
      }
      if (u > 0) {
        for (let pass = 0; pass < 2; pass++) {
          c.beginPath();
          for (let i = 0; i < 5; i++) {
            const k = clamp(fl - i, 0, 1); if (k <= 0) continue;
            const f = 1 + .1 * fk * Math.sin(t * (6.3 + i * .67) * 6.283 + i * 1.9), x = 1185 + i * 1.5, s = k * f * (pass ? .58 : 1), y = fy + (pass ? .35 : 0) + (1 - k) * .7;
            c.moveTo(x + .6 * s, y); c.ellipse(x, y, .6 * s, 1.3 * s, 0, 0, 6.283);
          }
          c.fillStyle = pass ? '#ffc861' : '#f59e3b'; c.globalAlpha = u; c.fill();
        }
        c.globalAlpha = 1;
      }
    }
    this.bars(c, z < 2.2 ? .45 + .55 * this.ss(clamp((z - 1.8) / .4, 0, 1)) : 1, this.a);
    if (halo > 0) {
      const big = z > 1.15 ? 1 : 0, n = 52 * this.ds * (big ? 2 : 1);
      c.globalAlpha = halo; c.drawImage(Art.cache.get('land:halo', big, n, n, LandArt.haloSprite, LandArt.OH), 1162, fy - 26, 52, 52); c.globalAlpha = 1;
    }
  },
};

// the halo sprite: rgba(255,200,97,.22) at the flames falling softly to nothing at radius 26 (art-spec 1.3)
LandArt.haloSprite = (g, w, h) => {
  const gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
  gr.addColorStop(0, 'rgba(255,200,97,.22)'); gr.addColorStop(.25, 'rgba(255,200,97,.17)'); gr.addColorStop(.5, 'rgba(255,200,97,.1)');
  gr.addColorStop(.75, 'rgba(255,200,97,.04)'); gr.addColorStop(1, 'rgba(255,200,97,0)');
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
};
// a puff of wood smoke for light state key
LandArt.puffSprite = (g, w, h, key) => {
  const p = LandArt.pal(key), gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
  gr.addColorStop(0, rgba(p.smoke, .9)); gr.addColorStop(.55, rgba(p.smoke, .5)); gr.addColorStop(1, rgba(p.smoke, 0));
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
};

// ---- deterministic geometry, made once at load from Art.rng and hash (no Math.random; contracts.md A.3) ----
(function (A) {
  for (let i = 0; i < 256; i++) A.HX.push((i < 16 ? '0' : '') + i.toString(16));
  let r = Art.rng(1811);
  // tower courses: split granite in irregular courses of 2-3.3 px, and the joints of each course on each face
  // (blocks 4-9 px long)
  const tc = []; for (let y = 452; y > 389.4; y -= 2.5 + r() * .8 - (r() < .15 ? .5 : 0)) tc.push(y); tc.push(388);
  A.TC = Float32Array.from(tc);
  const J = [], JI = [];
  for (let i = 0; i < tc.length - 1; i++) for (let f = 0; f < 3; f++) {
    const yb = tc[i], wd = A.ex(f + 1, yb) - A.ex(f, yb); JI.push(J.length, 0);
    for (let x = -(r() * 3.5) - (i % 2) * 2.2 + 4 + r() * 5; x < wd - 1.4; x += 4 + r() * 5) if (x > 1.2) J.push(x / wd);
    JI[JI.length - 1] = J.length - JI[JI.length - 2];
  }
  A.TJ = Float32Array.from(J); A.TJI = Int16Array.from(JI);
  // the tower's mortar for the detail overlay: per face, course lines and block joints as segments [x0, y0, x1, y1]
  // that stop at the window and the door (a joint here and there lost to the weather), and the shadow hairlines
  const nc = tc.length - 1, door = (y, s) => A.fu(0, s ? A.DU1 + .05 : A.DU0 - .05, y);
  const seg = [[], [], []], hl = [];
  const hseg = (L, f, y, inset) => {
    const x0 = A.ex(f, y) + inset, x1 = A.ex(f + 1, y) - inset;
    const c0 = f === 1 && y > 408.6 && y < 416 ? 1186 : f === 0 && y > 434.4 ? door(y, 0) : 0, c1 = c0 === 1186 ? 1190 : c0 ? door(y, 1) : 0;
    if (c0) { if (c0 > x0) L.push(x0, y, c0, y); if (c1 < x1) L.push(c1, y, x1, y); } else L.push(x0, y, x1, y);
  };
  for (let i = 1; i < nc; i++) for (let f = 0; f < 3; f++) { hseg(seg[f], f, tc[i], .15); hseg(hl, f, tc[i] + .38, .2); }
  for (let i = 0; i < nc; i++) for (let f = 0; f < 3; f++) {
    const k0 = JI[(i * 3 + f) * 2], n = JI[(i * 3 + f) * 2 + 1], y0 = tc[i + 1], y1 = tc[i];
    for (let b = 0; b < n; b++) {
      if (hash(i * 13.1 + f * 5.7 + b * 2.3) < .12) continue;
      const u = J[k0 + b], xa = A.fu(f, u, y1), xb = A.fu(f, u, y0);
      if (f === 1 && y1 > 408.4 && y0 < 416.2 && xa > 1185.6 && xa < 1190.4) continue;
      if (f === 0 && y1 > 434.4 && xa > door(y1, 0) - .4 && xa < door(y1, 1) + .4) continue;
      seg[f].push(xa, y1, xb, y0);
    }
  }
  A.TS = seg.map(L => Float32Array.from(L)); A.TSH = Float32Array.from(hl);
  // shingles on the walls (courses of 1.3 px) and the roof (1.25 px)
  const sw = [], swi = [];
  for (let row = 0; row < 17; row++) { swi.push(sw.length); for (let x = 1082.4 - r() * 1.8; x < 1141.6; x += 1.8 + r() * 1.6) sw.push(Math.max(1082.4, x)); sw.push(1141.6); }
  swi.push(sw.length); A.SHW = Float32Array.from(sw); A.SHWI = Int16Array.from(swi);
  const sr = [], sri = [];
  for (let row = 0; row < 21; row++) { sri.push(sr.length); for (let x = 1079.3 - r() * 2.2; x < 1144.7; x += 2.2 + r() * 1.7) sr.push(Math.max(1079.3, x)); sr.push(1144.7); }
  sri.push(sr.length); A.SHR = Float32Array.from(sr); A.SHRI = Int16Array.from(sri);
  // the house walls for the detail overlay: shingle courses and joints that stop at the windows, sills and door
  const OP = []; for (const x of A.WINX) OP.push(x - 4.6, 430.7, x + 4.6, 445.5); OP.push(1107.5, 432.6, 1116.5, 452.6);
  const inOp = (x, y) => { for (let k = 0; k < OP.length; k += 4) if (x > OP[k] && x < OP[k + 2] && y > OP[k + 1] && y < OP[k + 3]) return true; return false; };
  const hsc = [], hsj = [];
  for (let row = 1; row < 17; row++) {
    const y = 428.4 + row * 1.3; let x0 = 1082.4;
    for (let k = 0; k <= OP.length; k += 4) {
      const cut = k < OP.length && y > OP[k + 1] && y < OP[k + 3], xe = k < OP.length ? OP[k] : 1141.6;
      if (k < OP.length && !cut) continue;
      if (xe > x0) hsc.push(x0, y, Math.min(xe, 1141.6), y);
      if (k < OP.length) x0 = Math.max(x0, OP[k + 2]);
    }
  }
  for (let row = 0; row < swi.length - 1; row++) {
    const y0 = 428.4 + row * 1.3;
    for (let k = swi[row] + 1; k < swi[row + 1] - 1; k++) { const x = sw[k]; if (hash(k * .91 + 2) < .35 || inOp(x, y0 + .5)) continue; hsj.push(x, y0 + .15, x + .05, y0 + .5 + hash(k * 1.3) * .75); }
  }
  A.HSC = Float32Array.from(hsc); A.HSJ = Float32Array.from(hsj);
  // the point's edges: far edge yF, top of the bank yB, waterline yN (art-spec 1.1, 1.5: x 1020-1280, y 446-458;
  // the land ends at the waterline, where the sea's foam runs)
  const ss = (a, b, x) => { const u = clamp((x - a) / (b - a), 0, 1); return u * u * (3 - 2 * u); };
  A.YF = new Float32Array(281); A.YB = new Float32Array(281); A.YN = new Float32Array(281);
  for (let i = 0; i <= 280; i++) {
    const x = 1000 + i;
    let f = 458 - 5.5 * ss(1016, 1030, x) - 4.6 * ss(1030, 1085, x) - .8 * ss(1085, 1160, x) - 1 * ss(1160, 1212, x) + .8 * ss(1212, 1280, x);
    f += Math.sin(x * .31) * .3 + Math.sin(x * .73 + 1) * .2;
    const n = 457.75 + Math.sin(x * .045 + .5) * .25 + Math.sin(x * .13) * .12;
    let b = 458 - 1.8 * ss(1016, 1030, x) - .9 * ss(1030, 1110, x) - 1.6 * ss(1110, 1188, x) + .9 * ss(1188, 1280, x) + Math.sin(x * .2) * .25;
    A.YF[i] = Math.min(f, n - .4); A.YN[i] = n; A.YB[i] = clamp(b, A.YF[i] + .5, n - .2);
  }
  // cobbles along the waterline [x, y, r, kind]
  const cb = []; r = Art.rng(4); for (let x = 1019; x < 1280; x += .9 + r() * 1.2) { const n = A.YN[Math.round(x) - 1000]; cb.push(x, n - .5 - r() * 2.3, .35 + r() * .55, Math.floor(r() * 3)); }
  A.CB = Float32Array.from(cb);
  // boulders across the waterline [x, waterline y, r, which side the second lobe sits]
  const bd = [1066, 3, -1, 1093, 2.3, 1, 1128, 4.2, 1, 1159, 3, -1, 1216, 7.6, -1, 1238, 4, 1, 1262, 5.8, 1, 1274, 2.6, -1], BDA = [];
  for (let k = 0; k < bd.length; k += 3) BDA.push(bd[k], A.YN[bd[k] - 1000], bd[k + 1], bd[k + 2]);
  A.BD = Float32Array.from(BDA);
  // beachgrass tufts on the point [x, y, h, n]
  const pt = []; r = Art.rng(9);
  for (let k = 0; k < 46; k++) { const x = 1020 + r() * 258; if (x > 1166 && x < 1210) continue; const f = A.YF[Math.round(x) - 1000], b = A.YB[Math.round(x) - 1000]; pt.push(x, f + .6 + r() * Math.max(.5, b - f - .6), 5 + r() * 4, 3 + Math.floor(r() * 3)); }
  A.PT = Float32Array.from(pt);
  // First Cliff: the three fields (quads), their stubble rows, the stone walls (dots) and the tree's lumps
  const cy = x => A.cliffY(x);
  A.CLF = Float32Array.from([1238.5, cy(1238.5) + 2, 1258.5, cy(1258.5) + 1.8, 1259, 431.2, 1239, 434.3,
    1258.5, cy(1258.5) + 1.8, 1280, cy(1280) + 2, 1280, 425.3, 1259, 431.2,
    1239, 434.3, 1280, 425.3, 1280, 436, 1244, 440.8]);
  const hlL = [], hlD = []; r = Art.rng(61);
  for (let f = 0; f < 3; f++) {
    const Q = A.CLF.subarray(f * 8, f * 8 + 8);
    for (let v = .08; v < .95; v += .085 + r() * .03) {
      const lx0 = lerp(Q[0], Q[6], v), ly0 = lerp(Q[1], Q[7], v), lx1 = lerp(Q[2], Q[4], v), ly1 = lerp(Q[3], Q[5], v);
      for (let s = r() * .08; s < .95; s += .05 + r() * .1) {
        const e = Math.min(.97, s + .04 + r() * .12), L = r() < .55 ? hlL : hlD;
        L.push(lerp(lx0, lx1, s), lerp(ly0, ly1, s) + (r() - .5) * .3, lerp(lx0, lx1, e), lerp(ly0, ly1, e) + (r() - .5) * .3);
        s = e;
      }
    }
  }
  A.CLHL = Float32Array.from(hlL); A.CLHD = Float32Array.from(hlD);
  const wl = [[1238.5, cy(1238.5) + 2, 1239, 434.3], [1239, 434.3, 1259, 431.2], [1259, 431.2, 1280, 425.3], [1258.5, cy(1258.5) + 1.8, 1259, 431.2], [1244, 440.8, 1280, 436]], ws = [];
  r = Art.rng(62);
  for (const w of wl) { const len = Math.hypot(w[2] - w[0], w[3] - w[1]); for (let s = 0; s <= len; s += .75 + r() * .45) { const u = s / len; ws.push(lerp(w[0], w[2], u) + (r() - .5) * .3, lerp(w[1], w[3], u) + (r() - .5) * .3, .3 + r() * .22); } }
  A.CLW = Float32Array.from(ws);
  A.CLT = Float32Array.from([1251.2, 419.9, 1.7, 1253.3, 419.5, 1.75, 1252.3, 418.1, 1.65, 1250.5, 418.8, 1.3, 1254, 418.4, 1.2, 1252.6, 417, 1.1]);
  // beach: ripples [x, y, len], the wrack line [x, y, r], shells and pebbles [x, y, r, kind]
  const rp = []; r = Art.rng(21); for (let k = 0; k < 170; k++) rp.push(r() * W, 507 + r() * 38, 7 + r() * 16);
  A.RP = Float32Array.from(rp);
  const wr = []; r = Art.rng(22);
  for (let x = 0; x < W; x += 1.6 + r() * 3) { if (r() < .25) { x += 6 + r() * 20; continue; } wr.push(x, 500.5 + Math.sin(x * .013) * 1.6 + Math.sin(x * .041) * .8 + r() * 1.4, .8 + r() * 1.5); }
  A.WR = Float32Array.from(wr);
  const sd = []; r = Art.rng(23); for (let k = 0; k < 320; k++) { const y = r() < .4 ? 499 + r() * 6 : 492 + r() * 54; sd.push(r() * W, y, .35 + r() * .65, r() < .55 ? 0 : 1); }
  A.SD = Float32Array.from(sd);
  // back dune: hatch [x, dy, len, kind], shrubs [x, dy, w, h, kind], goldenrod [x, dy, h]
  const hb = []; r = Art.rng(31); for (let k = 0; k < 190; k++) hb.push(r() * W, 6 + r() * 62, 6 + r() * 13, r() < .45 ? 0 : 1);
  A.HB = Float32Array.from(hb);
  const shb = []; r = Art.rng(32);
  for (let k = 0; k < 15; k++) {
    let x = 20 + r() * 1240;
    for (let tries = 0; tries < 6 && CEDARS.some(cd => Math.abs(cd.x - x) < cd.w + 12); tries++) x = 20 + r() * 1240;
    shb.push(x, backDuneY(x) + 5 + r() * 6, 16 + r() * 22, 7 + r() * 7, r());
  }
  A.SHB = Float32Array.from(shb);
  const gcb = [212, 7, 15, 352, 9, 17, 590, 6, 14, 708, 8, 16, 948, 7, 15, 1040, 9, 17, 1205, 7, 14];
  for (let k = 0; k < gcb.length; k += 3) gcb[k + 1] += backDuneY(gcb[k]);
  A.GCB = Float32Array.from(gcb);
  // front dune hatch
  const hf = []; r = Art.rng(41); for (let k = 0; k < 150; k++) hf.push(r() * W, 6 + r() * 34, 7 + r() * 14, r() < .5 ? 0 : 1);
  A.HF = Float32Array.from(hf);
  // dry tufts baked into the dunes [x, y, h, n]
  const dtb = [], dtf = []; r = Art.rng(43);
  for (let k = 0; k < 70; k++) { const x = r() * W; if (CEDARS.some(cd => Math.abs(cd.x - x) < cd.w)) continue; dtb.push(x, backDuneY(x) + 10 + r() * 50, 3.5 + r() * 4, 3 + Math.floor(r() * 3)); }
  for (let k = 0; k < 60; k++) { const x = r() * W; dtf.push(x, frontDuneY(x) + 9 + r() * 26, 4 + r() * 5, 3 + Math.floor(r() * 3)); }
  A.DTB = Float32Array.from(dtb); A.DTF = Float32Array.from(dtf);
  // the live beachgrass: [x, y, h, lean, phase] sorted into six colour buckets
  const blades = (seed, n, yf, dy, hmin, hrng, lean) => {
    const rr = Art.rng(seed), list = [];
    for (let k = 0; k < n; k++) {
      const x = rr() * W, h = hmin + rr() * hrng, depth = rr();
      list.push({x, y: yf(x) + dy + rr() * 3, h, lean: (rr() - .3) * lean * h / 30, ph: rr() * 6.283, b: Math.min(5, Math.floor(depth * 6))});
    }
    list.sort((a, b) => a.b - b.b || a.x - b.x);
    const G = {x: new Float32Array(n), y: new Float32Array(n), h: new Float32Array(n), lean: new Float32Array(n), ph: new Float32Array(n), bk: new Int16Array(7), seedH: hmin + hrng * .55};
    list.forEach((o, k) => { G.x[k] = o.x; G.y[k] = o.y; G.h[k] = o.h; G.lean[k] = o.lean; G.ph[k] = o.ph; });
    for (let b = 0, k = 0; b <= 6; b++) { while (k < n && list[k].b < b) k++; G.bk[b] = k; }
    G.bk[6] = n;
    return G;
  };
  A.GF = blades(51, 430, frontDuneY, 3, 12, 25, 12);
  // The grass is trampled at the three stations (AP8): a front blade whose sweep (root to tip, with its lean and the
  // widest sway of drawFrontDune's amp 4) comes within the sisters' reach there, LANES[i] - 50 to LANES[i] + 58 (S.sisX
  // takes the LANES values; Rebecca's fife reaches 48 px left of it, Abigail's drum 56 px right), rises at most 10 px
  // above the crest under its tip, so no tall blade crosses the sisters, the fife or the drum; the cap eases off over
  // the next 16 px.
  for (let k = 0; k < A.GF.x.length; k++) {
    const x = A.GF.x[k], h = A.GF.h[k], tx = x + A.GF.lean[k], lo = Math.min(x, tx - .1 * h), hi = Math.max(x, tx + .22 * h);
    let d = 1e9;
    for (let i = 0; i < LANES.length; i++) { const a = LANES[i] - 50, b = LANES[i] + 58; d = Math.min(d, hi < a ? a - hi : lo > b ? lo - b : 0); }
    if (d >= 16) continue;
    const cap = A.GF.y[k] - Math.max(frontDuneY(Math.min(tx - .1 * h, x)), frontDuneY(tx + .22 * h)) + 9;
    if (h > cap) A.GF.h[k] = cap + (h - cap) * A.ss(d / 16);
  }
  A.GB = blades(52, 230, backDuneY, 2, 6, 11, 8);
  // goldenrod clumps on the front dune [x, h]
  const gcf = [72, 24, 186, 20, 418, 26, 506, 22, 772, 24, 846, 19, 1086, 25, 1214, 21];
  A.GCF = new Float32Array(gcf.length / 2 * 3);
  for (let k = 0; k < gcf.length / 2; k++) { A.GCF[k * 3] = gcf[k * 2]; A.GCF[k * 3 + 1] = frontDuneY(gcf[k * 2]) + 5; A.GCF[k * 3 + 2] = gcf[k * 2 + 1]; }
  // the shapes of a foliage mass: 6 variants of 4 sub-circles [ox, oy, r] in units of the mass radius (a big centre
  // lump and three around it), so each mass has a lumpy outline of its own
  r = Art.rng(77); const ms = [];
  for (let v = 0; v < 6; v++) {
    ms.push((r() - .5) * .14, (r() - .5) * .1 + .04, .62 + r() * .08);
    const ph = r() * 6.283;
    for (let j = 0; j < 3; j++) { const a = ph + j * 2.094 + (r() - .5) * .6, d = .38 + r() * .14; ms.push(Math.cos(a) * d, Math.sin(a) * d * .8, .42 + r() * .14); }
  }
  A.MS = Float32Array.from(ms);
  // the hiding cedar's cover (contracts C.3 N5): sprays of r 3.2 along the outline of the box x 1132-1168, y 440-458,
  // under 5 px apart, so the box stays solid without a straight edge (right column at x 1166.3, top row at y 441.2)
  const hc = [];
  for (let k = 0; k < 8; k++) { const cx = 1133.8 + k * 32.5 / 7; hc.push(cx, 441.2, cx, 456.8); }
  for (let k = 1; k < 4; k++) { const cy = 441.2 + k * 3.9; hc.push(1133.8, cy, 1166.3, cy); }
  A.HCOV = Float32Array.from(hc);
  // The hiding cedar: an old two-leader tree, a blunt column widest about a third of the way up (48 px at y 498) whose
  // top splits into two pointed leaders, the left one's tip at (1140, 428), the right one's at (1157, 431), each under
  // 10 px wide down to y 436 with a notch between them (x 1146-1151, above y 437). It is dense with small upright
  // sprays (r 3 at the top to 5.5 at the base, 1.35 times as tall as wide); above y 455 its right edge stays left of
  // x 1169.5 so the tower's door shows beside it, and a column of sprays (r 5, x 1163.5) laps over the cover's edge.
  const hideCedar = (cd, rr) => {
    const x = cd.x, y = cd.y, top = GEO.HIDE_CEDAR.y0, bot = GEO.HIDE_CEDAR.y1, X0 = GEO.HIDE_CEDAR.x0, X1 = GEO.HIDE_CEDAR.x1;
    cd.cw = 25;
    // the body's width by height, below y 440 (the old column: no taper)
    const HW = [[440, 1130.5, 1168], [446, 1130, 1168.8], [455, 1129.5, 1169.2], [462, 1128.8, 1170.8], [472, 1128, 1172.5], [485, 1127.4, 1174.4],
      [498, 1127, 1175], [510, 1127.8, 1174.2], [518, 1130, 1172], [524, 1134, 1167], [526, 1138, 1162]];
    const at = (yy, s) => { let i = 0; while (i < HW.length - 2 && HW[i + 1][0] < yy) i++; const A0 = HW[i], A1 = HW[i + 1], f = clamp((yy - A0[0]) / (A1[0] - A0[0]), 0, 1); return lerp(A0[s], A1[s], f); };
    // the envelope [x, y, center line], clockwise on screen from the left tip: the two leaders and the notch, then the
    // body's sides, wavy so that the lighter core inside them has no straight edge. Near the tips it runs just inside
    // the tip sprays, whose curved flanks make the points
    const P = [1140, 429.2, 1140, 1141.5, 431.2, 1140, 1143, 434, 1140, 1143.6, 436.2, 1140, 1146.6, 437.6, 1148.5, 1148.5, 438.2, 1148.5,
      1150.4, 437.6, 1148.5, 1151.7, 436.1, 1157, 1155.2, 433.8, 1157, 1157, 432.2, 1157, 1158.6, 433.8, 1157, 1161.7, 435.9, 1157, 1164.8, 437.9, 1150];
    const wave = yy => .9 * Math.sin(yy * .63) + .5 * Math.sin(yy * 1.7 + 1);
    for (let yy = 440; yy < 524; yy += 2) P.push(at(yy, 2) + wave(yy), yy, 1150);
    P.push(1167, 524, 1150, 1162, 526, 1150, 1138, 526, 1150, 1134, 524, 1150);
    for (let yy = 522; yy >= 440; yy -= 2) P.push(at(yy, 1) - wave(yy + 9), yy, 1150);
    P.push(1131.3, 437.5, 1144, 1135.2, 436.2, 1140, 1136.3, 433.2, 1140, 1138.3, 430.8, 1140);
    const env = [], cx = [];
    for (let k = 0; k < P.length; k += 3) { env.push(P[k] - x, P[k + 1] - y); cx.push(P[k + 2] - x); }
    const mm = [], hgt = yy => clamp((bot - yy) / (bot - top), 0, 1);
    // each spray's place across the crown (u) and its tone offset (q): clumps of neighboring sprays share a tone
    const add = (mx, my, rad, v) => {
      const xl = at(my, 1), xr = at(my, 2); let q = clamp(.5 + .32 * Math.sin(mx * .43 + my * .17) * Math.sin(my * .29 - mx * .11) + (rr() - .5) * .4, 0, 1);
      if (q >= .4 && q <= .46 && mm.length % 35) q = .47;   // a bronze fleck (paintTrees) on one spray in five of those
      mm.push(mx - x, my - y, rad, clamp((mx - (xl + xr) / 2) / ((xr - xl) / 2), -1, 1), q, hgt(my), v);
    };
    // the two leaders, each a spire of small sprays under a pointed tip spray (variant 6, leaning downwind), and the
    // shoulders that carry them out to the body's width at y 440
    const L = [1139.8, 431.1, 1.95, 6, 1156.9, 434, 1.9, 6, 1137, 432.8, 2, 0, 1136.4, 435.4, 2.8, 0, 1140.9, 435, 2.6, 4, 1139.6, 433.4, 1.6, 3,
      1155.2, 437.8, 2.7, 1, 1158.8, 437.4, 2.7, 5, 1156.8, 436, 1.6, 2, 1161, 438.6, 1.7, 3,
      1138.2, 439.6, 3, 3, 1142.4, 439.8, 3, 1, 1153.8, 441, 3, 2, 1160.8, 440.2, 3, 4, 1148.6, 441.6, 3.1, 5,
      1133.4, 440, 3, 4, 1131.4, 440.7, 3, 1, 1165.2, 441.8, 3, 3, 1132.4, 440.4, 1.7, 6, 1166.2, 440.4, 1.8, 6, 1163, 439.4, 1.6, 6];
    // (a leader's sprays take their light across that leader, so each spire has its own lit and shaded side)
    const lead = (mx, my, lim) => { if (my < lim) mm[mm.length - 4] = clamp((mx - (mx < 1148.5 ? 1139.4 : 1157)) / 4.5, -1, 1); };
    for (let k = 0; k < L.length; k += 4) {
      add(L[k], L[k + 1], L[k + 2], L[k + 3]);
      if (L[k + 3] === 6) mm[mm.length - 3] = .7;
      lead(L[k], L[k + 1], 438.5);
    }
    // small round sprays along the leaders' sides and the notch, where the silhouette draws the envelope (.85 of the
    // way to its center lines): one every 1.6-2.1 px, each bulging .35-.7 px past the edge, so the outline there is a
    // run of small curves (none within 2.4 px of a tip, where the tip spray makes the point)
    const T = [], tip = (px, py) => Math.min(Math.hypot(px - 1140, py - 428), Math.hypot(px - 1157, py - 431));
    for (const k of [P.length - 9, P.length - 6, P.length - 3, 0, 3, 6, 9, 12, 15, 18, 21, 24, 27, 30, 33, 36]) T.push(P[k + 2] + (P[k] - P[k + 2]) * .85, P[k + 1]);
    for (let j = 0, run = .9; j + 3 < T.length; j += 2) {
      const ax = T[j], ay = T[j + 1], dx = T[j + 2] - ax, dy = T[j + 3] - ay, len = Math.hypot(dx, dy), nx = dy / len, ny = -dx / len;
      for (; run < len; run += 1.6 + rr() * .5) {
        const px = ax + dx * run / len, py = ay + dy * run / len; if (tip(px, py) < 2.4) continue;
        const rad = 1.25 + rr() * .45, ext = Math.hypot(nx, ny * 1.35) * rad * .95, bump = .35 + rr() * .35;
        const sx = px - nx * (ext - bump), sy = py - ny * (ext - bump); add(sx, sy, rad, Math.floor(rr() * 6)); lead(sx, sy, 440);
      }
      run -= len;
    }
    // the body: the crowns of the two stems grown together, two columns of sprays with a dark seam wandering between
    // them under the notch, in staggered rows from y 444 down; the sprays grow toward the foot, each row's ends reach
    // past the outline, and now and then a spray bridges the seam
    let yy = 444.5, last = false, row = 0;
    while (!last) {
      const rad = Math.min(5.5, (3.1 + 2.3 * Math.pow(1 - hgt(yy) / hgt(444.5), .8)) * (.9 + rr() * .2));
      if (yy + rad * 1.3 >= bot) { yy = bot - rad * 1.3; last = true; }
      const xl = at(yy, 1), xr = at(yy, 2), xs = 1148.6 + (yy - 440) * .03 + Math.sin(yy * .19) * 1.4, gap = 1.1 + rr() * .9, st = row & 1 ? .3 : -.3;
      for (let side = 0; side < 2; side++) {
        const c0 = side ? xs + gap : xl, c1 = side ? xr : xs - gap, wd = c1 - c0, n = Math.max(1, Math.round(wd / (rad * 1.5)));
        for (let j = 0; j < n; j++) {
          const f = n === 1 ? .5 : j / (n - 1), inner = n > 2 && j > 0 && j < n - 1;
          let ax = n === 1 ? (c0 + c1) / 2 : c0 + rad * .75 + f * Math.max(0, wd - rad * 1.5) + (inner ? (st + (rr() - .5) * .6) * rad : 0);
          const my = yy + (rr() - .5) * rad * .4;
          if (my < 455) ax = Math.min(ax, 1169.4 - rad * 1.1);
          ax = clamp(ax, X0 + rad * 1.1, X1 - rad * 1.1);
          add(ax, my, rad, Math.floor(rr() * 6));
        }
      }
      if (row % 3 === 2 && !last) add(xs + (rr() - .5) * 2, yy + rad * .6, rad * .8, Math.floor(rr() * 6));
      yy += rad * 1.3; row++;
    }
    // the column over the cover's right edge
    for (let k = 0; k < 4; k++) add(1163.5, 442.5 + k * 4.9, 5, Math.floor(rr() * 6));
    cd.ms = Float32Array.from(mm); cd.lv = new Int8Array(mm.length / 7); cd.env = Float32Array.from(env); cd.cx = Float32Array.from(cx);
    cd.stems = [-6, (cd.y - bot) / cd.h + .03, 7, (cd.y - bot) / cd.h + .06];
  };
  // each tree: its crown envelope (env, with the centre line cx) and its masses; a cedar's stems; a pine's trunk,
  // branches and tufts
  for (const cd of CEDARS) {
    const rr = Art.rng(100 + cd.i * 17), h = cd.h, w = cd.w;
    if (cd.pine) {
      // a pitch pine 82 px tall: a crooked trunk to 60% of its height, four branches, tufts at their ends and a flat top
      cd.cw = 27;
      cd.trunk = Float32Array.from([0, 0, 2.2, 1.1, -h * .2, 1.9, -.9, -h * .4, 1.6, 1.5, -h * .55, 1.3, .6, -h * .72, 1, -.4, -h * .84, .7]);
      cd.br = Float32Array.from([-.8, -h * .42, -13, -h * .6, 1.4, -h * .56, 14, -h * .7, .8, -h * .7, -9, -h * .84, .2, -h * .8, 8, -h * .92, -.6, -h * .3, -8, -h * .4]);
      const tf = [[-14, -h * .61, 9], [-8.5, -h * .66, 7.5], [-19, -h * .585, 6.2], [14.5, -h * .71, 9], [9, -h * .77, 7.4], [19.5, -h * .69, 6],
        [-9.5, -h * .86, 8.4], [-3.5, -h * .91, 7.6], [8.5, -h * .93, 8.4], [3, -h * .975, 7.6], [13.5, -h * .89, 6.4], [-9, -h * .42, 5.6]];
      const mm = [];
      for (const [dx, dy, rad] of tf) mm.push(dx + (rr() - .5) * 1.2, dy + (rr() - .5) * 1.2, rad * (.9 + rr() * .2), clamp(dx / 18, -1, 1), rr(), clamp((-dy - h * .55) / (h * .45), 0, 1), Math.floor(rr() * 6));
      cd.ms = Float32Array.from(mm); cd.lv = new Int8Array(mm.length / 7); cd.env = new Float32Array(0); cd.cx = new Float32Array(0); cd.stems = [];
      continue;
    }
    if (cd.hide) { hideCedar(cd, rr); continue; }
    // columnar to flame-shaped, widest low in the crown, thinner on the windward (left) side, the tip bent downwind
    const b0 = .1 + rr() * .04, lean = w * (.15 + rr() * .2), ph1 = rr() * 6, ph2 = rr() * 6, sc = Math.max(.8, h / 95);
    const top = cd.y - h, bot = cd.y - b0 * h, rMin = 4 * sc, rMax = 8 * sc; cd.cw = w * 1.08;
    // a blunt, irregular crown: no clean cone (never a spruce or fir), the top rounded off
    const prof = t => t < .28 ? .84 + .16 * t / .28 : Math.pow(Math.max(0, (1 - t) / .72), .52) * (t > .9 ? .55 + 4.5 * (1 - t) : 1);
    const half = (yy, side) => { const t = clamp((bot - yy) / (bot - top), 0, 1); return w * prof(t) * (side < 0 ? .82 : 1.04) * (1 + .13 * Math.sin(t * 11 + ph1 + side) + .07 * Math.sin(t * 27 + ph2)); };
    const ctr = yy => { const t = clamp((bot - yy) / (bot - top), 0, 1); return lean * t * t; };
    const env = [], cx = [];
    // clockwise on screen (down the right side, up the left), the way arc() and rect() turn, so that in one path the
    // envelope, the masses and the cover add up under the nonzero rule instead of cancelling where they overlap
    for (let k = 0; k <= 16; k++) { const yy = top + (bot - top) * Math.pow(k / 16, 1.15); env.push(ctr(yy) + half(yy, 1), yy - cd.y); cx.push(ctr(yy)); }
    for (let k = 16; k >= 0; k--) { const yy = top + (bot - top) * Math.pow(k / 16, 1.15); env.push(ctr(yy) - half(yy, -1), yy - cd.y); cx.push(ctr(yy)); }
    // the masses in rows from the tip down: smaller near the top, bigger and looser toward the base. A mass reaches
    // 1.1 of its radius from its centre (the MS variants), so the rows start one radius below the tip and stop where
    // the lowest masses end at the crown's foot
    const mm = []; let yy = top + rMin * 1.2, last = false;
    while (!last) {
      const t0 = clamp((bot - yy) / (bot - top), 0, 1), rad = (rMin + (rMax - rMin) * Math.pow(1 - t0, .7)) * (.88 + rr() * .24);
      if (yy + rad * .95 >= bot) { yy = bot - rad * .95; last = true; }
      const t = clamp((bot - yy) / (bot - top), 0, 1), xl = ctr(yy) - half(yy, -1), xr = ctr(yy) + half(yy, 1), wd = xr - xl;
      if (wd > .8) {
        const n = Math.max(1, Math.round(wd / (rad * 1.6)));
        for (let j = 0; j < n; j++) {
          const f = n === 1 ? .5 : j / (n - 1), inner = n > 2 && j > 0 && j < n - 1;
          let mx = n === 1 ? (xl + xr) / 2 : xl + rad * .7 + f * Math.max(0, wd - rad * 1.4) + (inner ? (rr() - .5) * rad * .4 : 0);
          const my = yy + (rr() - .5) * rad * .3;      // mx is from the trunk, my is world y
          mm.push(mx, my - cd.y, rad, clamp((mx - ctr(yy)) / Math.max(1, wd / 2), -1, 1), rr(), t, Math.floor(rr() * 6));
        }
      }
      yy += rad * 1.05;
    }
    cd.ms = Float32Array.from(mm); cd.lv = new Int8Array(mm.length / 7); cd.env = Float32Array.from(env); cd.cx = Float32Array.from(cx);
    cd.stems = [w * .02, (cd.y - bot) / h + .03];
  }
  // The masses crownPath draws (cd.ed, offsets into cd.ms). The hiding cedar's silhouette (and its cast shadows)
  // takes only those reaching within 1.5 px of its edge: a spray whose sub-ellipses, grown by 1.5 px along their
  // normals, stay inside the envelope at .85 or the cover box adds nothing to that one nonzero fill (63 of its 147
  // sprays; the pointed ones, variants 6-8, are all at the edge). Fewer subpaths can change how the rasterizer
  // antialiases the outline, by a level or so along it, so the other cedars, with only 5-7 such masses of some 30,
  // keep all of theirs and their pixels.
  for (const cd of CEDARS) {
    if (cd.pine) continue;
    if (!cd.hide) { cd.ed = new Int16Array(cd.ms.length / 7); for (let j = 0; j < cd.ed.length; j++) cd.ed[j] = j * 7; continue; }
    const M = cd.ms, U = A.MS, E = cd.env, C = cd.cx, n = E.length >> 1, fy = cd.hide ? 1.35 : 1, PX = new Float64Array(n), PY = new Float64Array(n), ed = [];
    for (let j = 0; j < n; j++) { PX[j] = cd.x + C[j] + (E[2 * j] - C[j]) * .85; PY[j] = cd.y + E[2 * j + 1]; }
    const inside = (px, py) => {
      if (cd.hide && px >= 1135 && px <= 1165 && py >= 443 && py <= 455) return true;
      let w = false;
      for (let a = 0, b = n - 1; a < n; b = a++) if ((PY[a] > py) !== (PY[b] > py) && px < PX[b] + (PX[a] - PX[b]) * (py - PY[b]) / (PY[a] - PY[b])) w = !w;
      return w;
    };
    for (let i = 0; i < M.length; i += 7) {
      let edge = M[i + 6] >= 6;
      for (let j = 0; j < 12 && !edge; j += 3) {
        const o = M[i + 6] * 12 + j, r = M[i + 2], bx = cd.x + M[i] + U[o] * r, by = cd.y + M[i + 1] + U[o + 1] * fy * r, ra = U[o + 2] * r, rb = ra * fy;
        for (let q = 0; q < 48 && !edge; q++) {
          const t = q * Math.PI / 24, ex = Math.cos(t), ey = Math.sin(t), nx = rb * ex, ny = ra * ey, nl = Math.hypot(nx, ny);
          if (!inside(bx + ra * ex + 1.5 * nx / nl, by + rb * ey + 1.5 * ny / nl)) edge = true;
        }
      }
      if (edge) ed.push(i);
    }
    cd.ed = Int16Array.from(ed);
  }
})(LandArt);

// ---- the element sprites (world rects; contracts.md B.7) ----
LandArt.ECL = LandArt.el('cliff', 1205, 405, 75, 40, 'paintCliff'); LandArt.ECL.far = true;
LandArt.EP = LandArt.el('point', 996, 434, 284, 30, 'paintPoint');
LandArt.ET = LandArt.el('tower', 1164, 362, 48, 94, 'paintTower');
LandArt.EH = LandArt.el('house', 1074, 380, 78, 76, 'paintHouse');
LandArt.EY = LandArt.el('yard', 1024, 422, 62, 34, 'paintYard');
LandArt.EB = LandArt.el('beach', 0, 488, 1280, 57, 'paintBeach', null, true);
LandArt.EBD = LandArt.el('backdune', 0, 496, 1280, 108, 'paintBackDune', null, true);
LandArt.EFD = LandArt.el('frontdune', 0, 556, 1280, 54, 'paintFrontDune', null, true);
// the strips' soft parts, for zooms above 1.15 (strip())
LandArt.EBs = LandArt.el('beachS', 0, 488, 1280, 57, 'paintBeach', 1, true);
LandArt.EBDs = LandArt.el('backduneS', 0, 496, 1280, 108, 'paintBackDune', 1, true);
LandArt.EFDs = LandArt.el('frontduneS', 0, 556, 1280, 54, 'paintFrontDune', 1, true);
LandArt.EC = CEDARS.map(cd => LandArt.el('cedar' + cd.i, cd.x - cd.cw - 5, cd.y - cd.h - 4, cd.cw * 2 + 10, cd.h + 6, 'paintCedar', cd));
// the heaviest sprites to build (some 3-8 ms each at device scale 1-1.6): prewarm() paints them in phases
for (const e of LandArt.EC) if (e.arg.hide) e.sl = 3;
LandArt.EBD.sl = 4; LandArt.EBDs.sl = 3; LandArt.EB.sl = 2; LandArt.EBs.sl = 2;
// the back dune's items in groups for their 2.6x sprites (itemSprites): shrubs, goldenrod clumps and the log whose
// boxes (the reach of their domes, lumps, berries, stems and florets, with a 2-3 px margin) overlap across x share a
// group, so a group's sprite paints them in the order items() does; SHG[i] the group's shrubs, GCG[i] its goldenrod,
// LGI the log's group, EG[i] its element
(A => {
  const SH = A.SHB, GC = A.GCB, bx = [], G = [];
  for (let k = 0; k < SH.length; k += 5) {
    const x = SH[k], y = SH[k + 1], w = SH[k + 2], h = SH[k + 3];
    bx.push([x - .5 * w - .65 * h - 2, y - 1.35 * h - 2, x + .5 * w + .65 * h + 2, y + .6 * h + 2, 0, k]);
  }
  for (let k = 0; k < GC.length; k += 3) { const x = GC[k], y = GC[k + 1], h = GC[k + 2]; bx.push([x - .4 * h - 3, y - 1.2 * h - 3, x + .6 * h + 5, y + 3, 1, k]); }
  bx.push([746, 538, 802, 553, 2, 0]);
  bx.sort((a, b) => a[0] - b[0]);
  for (const q of bx) {
    const g = G[G.length - 1];
    if (g && q[0] <= g[2]) { g[1] = Math.min(g[1], q[1]); g[2] = Math.max(g[2], q[2]); g[3] = Math.max(g[3], q[3]); g[4].push(q); }
    else G.push([q[0], q[1], q[2], q[3], [q]]);
  }
  const pick = (g, kind, src, n) => { const a = []; for (const q of g[4]) if (q[4] === kind) for (let j = 0; j < n; j++) a.push(src[q[5] + j]); return Float32Array.from(a); };
  A.SHG = G.map(g => pick(g, 0, SH, 5)); A.GCG = G.map(g => pick(g, 1, GC, 3));
  A.LGI = G.findIndex(g => g[4].some(q => q[4] === 2));
  A.EG = G.map((g, i) => A.el('items' + i, g[0], g[1], g[2] - g[0], g[3] - g[1], 'paintItems', i));
})(LandArt);
// what prewarm() builds for the 1x sprites and for the zooms above 1.15 (the soft strip parts stay 1x there)
LandArt.PW = [[LandArt.ECL, LandArt.EP, LandArt.ET, LandArt.EH, LandArt.EY, ...LandArt.EC, LandArt.EB, LandArt.EBD, LandArt.EFD],
  [LandArt.ECL, LandArt.EP, LandArt.ET, LandArt.EH, LandArt.EY, ...LandArt.EC, ...LandArt.EG, LandArt.EBs, LandArt.EBDs, LandArt.EFDs]];

// ---- the contracted draw functions (contracts.md B.3) ----

// Cedar Point land, First Cliff, boulders and the cast shadows of the tower and house (layer 7a). The surf on the bar
// and the point's waterline are the sea's (art-spec 1.5, 3.8).
function drawPoint(c, P, t) {
  const L = LandArt; L.fb = 0;
  const z = L.view();
  L.put(c, L.ECL, z);
  if (L.put(c, L.EP, z) && L.a > 0) L.detailPoint(c, L.pp());
}

// The tower and its lantern, lit only from lamp = S.lamp (layer 7b; N8, art-spec 1.2-1.3): five small whale-oil flames
// and a faint static halo; never a beam, a flash, a rotation or a red light, and never from S.mix.
function drawLighthouse(c, P, t, lamp = S.lamp) {
  const L = LandArt, z = L.view();
  if (L.put(c, L.ET, z)) { if (L.a > 0) L.detailTower(c, L.pp()); L.sunLine(c, 0); }
  if (!lamp || !(lamp.flames > 0 || lamp.halo > 0) || !L.vis(1150, 340, 1226, 420)) return;
  L.lamp(c, t, lamp, z);
}

// The keeper's house and yard from h = S.house (layer 7c): smoke 0..1 from the chimney, drifting right with the wind;
// windows 0..1 lamplight; door 0 shut .. 1 open; extras: the yard (well sweep, woodpile, oil vault).
function drawHouse(c, P, t, h = S.house) {
  const L = LandArt, z = L.view();
  h = h || L.H0;
  if (h.extras && L.put(c, L.EY, z) && L.a > 0) L.detailYard(c, L.pp());
  const p = L.pp();
  if (L.put(c, L.EH, z)) {
    if (L.a > 0) L.detailHouse(c, p);
    L.sunLine(c, 1);
    if (h.windows > 0) {
      c.fillStyle = '#ffc861'; c.globalAlpha = .6 * clamp(h.windows, 0, 1); c.beginPath();
      for (let i = 0; i < 4; i++) c.rect(L.WINX[i] - 3.15, 431.75, 6.3, 11.5);
      c.fill(); c.globalAlpha = 1;
      L.muntins(c, '#3a2a1e', .85, .25 + .6 * L.a);
    }
    if (h.door > 0) {
      // the door swings in: the warm dark interior, lit by the lamp within when the windows are
      const k = clamp(h.door, 0, 1);
      c.fillStyle = '#3a2a1e'; c.fillRect(1108.5, 436.6, 7, 15.4);
      if (h.windows > 0) { c.fillStyle = '#6b4a2a'; c.globalAlpha = .55 * clamp(h.windows, 0, 1); c.fillRect(1109.6, 437.2, 5.6, 14.6); c.globalAlpha = 1; }
      c.fillStyle = p.plank; c.fillRect(1108.5, 436.6, 7 * (1 - k * .8), 15.4);
      c.fillStyle = p.plankLine; c.fillRect(1108.5 + 7 * (1 - k * .8) - .4, 436.6, .4, 15.4);
    }
  }
  if (h.smoke > 0 && L.vis(1100, 330, 1170, 392)) {
    // seven puffs from the chimney, the two light states' puffs crossfaded by the mix
    const m = L.m, a = Math.floor(m), b = Math.min(3, a + 1), f = m - a;
    const sa = Art.cache.get('land:puff', a, 32, 32, L.puffSprite, L.OH), sb = f > .004 ? Art.cache.get('land:puff', b, 32, 32, L.puffSprite, L.OH) : null;
    const wx = S.wind ? S.wind.x : 1, ws = S.wind ? S.wind.speed : .4, mo = L.mo;
    for (let k = 0; k < 7; k++) {
      const q = (t * .11 + k / 7) % 1, r = 1.8 + q * 7.5, x = 1112 + q * 30 * wx * (.5 + ws) + Math.sin(t * .9 + k * 2.3) * 1.2 * q * mo, y = 384.5 - q * 32;
      const al = clamp(h.smoke, 0, 1) * .8 * (1 - q) * Math.min(1, q * 7);
      c.globalAlpha = sb ? al * (1 - f) : al; c.drawImage(sa, x - r, y - r, r * 2, r * 2);
      if (sb) { c.globalAlpha = al * f; c.drawImage(sb, x - r, y - r, r * 2, r * 2); }
    }
    c.globalAlpha = 1;
  }
}

// The beach sand (layer 11; R6: only to y 545). Opaque from y BEACH + 4: the swash above it is the sea's.
function drawShore(c, P, t) {
  const L = LandArt, z = L.view();
  L.strip(c, L.EB, L.EBs, true, z);
}

// between(c, P, t): render's militia layer (14m). It is called between the tree rows, so the ghosts stand among the
// cedars (art-spec 4.8), and always before the hiding cedar; this function never draws the militia itself.
function drawBackDune(c, P, t, between = null) {
  const L = LandArt, z = L.view();
  L.strip(c, L.EBD, L.EBDs, false, z);
  // the trees hand over from their sprites to live paint over the handover (L.xf), and start to sway only after it
  const p = L.pp(), u = L.xf(z), live = u > 0, sw = live ? L.ss(clamp((z - L.XF1) / .5, 0, 1)) * L.mo : 0, TV = L.TV, TK = L.TK, TVE = L.TVE;
  for (let pass = 0; pass < 2; pass++) {
    if (pass === 1 && between) between(c, P, t);
    // the row's trees in view: their sprites, or painted live colour by colour with a gentle sway, each crown always
    // leaning downwind (the north wind, screen right); in the handover the live trees under their fading sprites
    let n = 0;
    for (let i = 0; i < CEDARS.length; i++) {
      const cd = CEDARS[i], e = L.EC[i]; if (cd.front !== (pass === 1) || !L.vis(e.x - 3, e.y, e.x + e.w + 3, e.y + e.h)) continue;
      const k = -(.004 + .007 * (.5 + .5 * Math.sin(t * .7 + cd.x * .013)) + .0015 * Math.sin(t * 1.9 + cd.x)) * sw;
      if (cd.pine) {
        L.PK[0] = k;
        if (!live) L.put(c, e, z);
        else {
          L.tx(c, cd, L.PK, 0); L.live = true; try { L.paintPine(c, L.fp(), cd); } finally { L.live = false; c.restore(); }
          if (u < 1) { const ga = c.globalAlpha; c.globalAlpha = ga * (1 - u); L.sprite(c, e, z); c.globalAlpha = ga; }
        }
        if (L.a2 > 0) { L.ONE[0] = cd; L.detailTrees(c, p, L.ONE, 1, live ? L.PK : null); }
        continue;
      }
      if (!live) L.put(c, e, z);
      TV[n] = cd; TK[n] = k; TVE[n] = e; n++;
    }
    if (n && live) {
      L.live = true; try { L.paintTrees(c, L.fp(), TV, n, TK); } finally { L.live = false; }
      if (u < 1) { const ga = c.globalAlpha; c.globalAlpha = ga * (1 - u); for (let j = 0; j < n; j++) L.sprite(c, TVE[j], z); c.globalAlpha = ga; }
    }
    if (n && L.a2 > 0) L.detailTrees(c, p, TV, n, live ? TK : null);
  }
  if (L.vis(0, 480, W, 560)) L.drawGrass(c, t, p, L.GB, 1 - .3 * L.a2, 2.2 * L.mo);
}

// The front dune (layer 17; R6: only to HW_Y), the beachgrass in six colour buckets, goldenrod, the lane posts.
function drawFrontDune(c, P, t) {
  const L = LandArt, z = L.view();
  L.strip(c, L.EFD, L.EFDs, false, z);
  if (!L.vis(0, 520, W, HW_Y)) return;
  const p = L.pp();
  L.golds(c, p, L.GCF, t, 1.6 * L.mo, true);
  L.drawGrass(c, t, p, L.GF, 1.35 - .45 * L.a2, 4 * L.mo);
  if (L.m < 1 && L.vis(470, 540, 540, 590)) { c.globalAlpha = clamp((1 - L.m) * 4, 0, 1); L.drawMonarch(c, t, p); c.globalAlpha = 1; }
}
