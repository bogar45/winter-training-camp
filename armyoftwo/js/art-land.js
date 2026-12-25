'use strict';
/* The Army of Two: the land. Cedar Point at sea level with Scituate Light as built in 1811 (a tapering split-granite
   octagon and its small iron lantern), the keeper's Cape and yard, First Cliff across the harbor mouth, the bar, the
   beach, the two dunes, the eastern red cedars and the September plants. Owner: W2a (land).
   Contracts (aot/contracts.md B.3): drawPoint, drawLighthouse(lamp), drawHouse(h), LAND_EARLY, drawShore,
   drawBackDune(between), drawFrontDune; backDuneY, frontDuneY and CEDARS are read by others.
   Looks, sizes and light: art-spec 1.1-1.5, 1.7, 2.1-2.6, 4.8 and 5; facts: bible 4, 5 and 9.1.
   How it is drawn (contracts.md B.7; art-spec 5.3, 5.4):
   - Static land is painted once per integer light state into Art.cache sprites and crossfaded by S.mix: the point
     (First Cliff, the land, boulders, the cast shadows of the tower and house), the tower (masonry and the dark
     lantern), the house, the yard, each cedar, the beach and both dunes. The small sprites use three zoom buckets:
     1x for z <= 1.25 (so the 1.09 focus zoom of play never builds anything), 2x below z 2 and 2.6x from z 2 (the
     only one with joints, courses and glazing bars). The long strips (beach and dunes) are a soft 1x sprite in play
     and painted live from z 1.25. Above z 2.7 (cutscenes) everything is painted live with full detail, culled to the
     view, from a palette blended at S.mix (memoized at 1/64 of mix; the same linear blend the crossfade uses).
   - Live every frame: the bar surf, the swash, the lamp (flames, warm panes, halo sprite), lit windows, the open
     door, chimney smoke, the washing, the beachgrass (six colour buckets per dune, R4), the goldenrod, a monarch.
   - Colours follow the art-spec 2.4 formula, computed here per state from LIGHT and TONES, because a sprite for state
     2 may be built while S.mix is 1 and Art.tone(name, n) has no state argument: tone(base, n, s) for the TONES
     materials (it reproduces every anchor of the 2.4 table), relight(colour, facet, s) for colours that art-spec gives
     as their afternoon look. No gradient, closure, array or colour string is made per frame in play. */

// Render-order switch read by render.js (contracts.md B.3, G.4): true = art-spec 4.8, the point, tower, house and the
// story band 'point' before the harbor vessels (layers 7a-7d), and the fog at layer 12 after the beach.
const LAND_EARLY = true;

// The dune ridge lines (world y), read by W3 (the militia stand on backDuneY + 6) and W6. The same lines as before.
const backDuneY = x => 518 + Math.sin(x * .011) * 9 + Math.sin(x * .027 + 1) * 5;
const frontDuneY = x => { let y = 598; for (let i = 0; i < LANES.length; i++) y -= 30 * Math.exp(-Math.pow((x - LANES[i]) / 115, 2)); return y + Math.sin(x * .05) * 2; };

// The back-dune eastern red cedars (art-spec 1.7): x the trunk, h ground to tip, w half the widest foliage width, y the
// ground at the trunk, front = drawn after the militia (between the rows, art-spec 4.8). x 1150 is the hiding cedar
// (contracts.md C.3 N5, GEO.HIDE_CEDAR: foliage x 1122-1178, y 428-526, solid over x 1132-1168, y 440-458).
const CEDARS = [[30, 90, 18, 0], [98, 104, 20, 1], [160, 82, 16, 0], [462, 96, 19, 1], [515, 84, 17, 0], [818, 100, 20, 1],
  [858, 80, 16, 0], [GEO.HIDE_CEDAR.x0 + 28, 102, 28, 1], [1248, 72, 16, 0]].map(([x, h, w, f], i) => {
  const hide = x === GEO.HIDE_CEDAR.x0 + 28, y = hide ? GEO.HIDE_CEDAR.y1 + 4 : backDuneY(x) + (f ? 9 : 3);
  return {x, h: hide ? y - GEO.HIDE_CEDAR.y0 : h, w, y, front: !!f, hide, i};
});

// Everything else lives in this one namespace (code-map P3: one name per file).
const LandArt = {
  // Facet lighting terms per light state 0-3 (art-spec 2.4): right 235, front 280, left 325 degrees, roofs; 'ground'
  // is level land and dune faces turned to us (between the roofs and the front); 'shade' is skylight only.
  FAC: {R: [.78, .82, .45, .1], F: [.63, .93, .6, .1], L: [.11, .49, .35, .1], roof: [.85, .9, .55, .1],
    ground: [.8, .86, .52, .1], shade: [0, 0, 0, 0]},
  PAL: [null, null, null, null], LT: [null, null, null, null], mq: -100, mp: null,
  z: 1, vx0: 0, vx1: 1280, vy0: 0, vy1: 720,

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
    // the tower: granite faces (art-spec 2.4 anchors), their sunless versions for the sun line (2.6), joints, stain
    p.gL = hz(T(G, F.L[s]), .08); p.gF = hz(T(G, F.F[s]), .08); p.gR = hz(T(G, F.R[s]), .08);
    const g0 = hz(T(G, 0), .08);
    p.gL0 = day ? g0 : p.gL; p.gF0 = day ? g0 : p.gF; p.gR0 = day ? g0 : p.gR;
    p.gJ = P('#d6d0c3', 'F'); p.gJd = hz(T('#77726a', F.L[s]), .08); p.gUnder = hz(T('#5e5a54', 0), .08);
    p.gStain = P('#8f8a80', 'F'); p.gLich = P('#8e9a86', 'L');
    p.door = P('#5a4632', 'L'); p.doorD = P('#3a2c1e', 'L'); p.hinge = P('#2b2520', 'L'); p.step = hz(T(G, F.roof[s]), .08);
    p.ironL = P('#232323', 'L'); p.ironF = P('#2b2b2b', 'F'); p.ironR = P('#353331', 'R');
    p.glass = ['#2a2f35', '#2a2f35', '#252832', '#13151c'][s];
    // the lantern glazing: painted bluer than #2A2F35 so that after the paper grain, the grade and the vignette the
    // panes read #2A2F35 (+-8) on screen by day (art-spec 1.3, H3; measured with the artcheck box at z 1 and z 3.4)
    p.lglass = ['#293444', '#233244', '#252832', '#13151c'][s];
    p.glassR = ['#4a5560', '#565866', '#3a3c50', '#1b1f2e'][s]; p.glassR2 = mix(p.glassR, p.glass, .5); p.lglassR2 = mix(p.glassR, p.lglass, .5);
    p.dome = P('#5a3a26', 'roof'); p.domeLit = P('#7a5236', 'R'); p.domeD = P('#3e281a', 'L'); p.ball = P('#3a2a20', 'F');
    // the house: weathered shingle walls, silver-grey roof, brick chimney, plank door, small-paned sash
    p.wall = P('#a79c8b', 'F'); p.wallShade = P('#8c8274', 'shade'); p.wall0 = day ? p.wallShade : p.wall;
    p.wallLine = P('#6c6355', 'F'); p.wallLight = P('#bdb3a2', 'F'); p.wallDark = P('#877d6e', 'F');
    p.trim = P('#d8d2c2', 'F'); p.trimD = P('#a59f91', 'F');
    p.roof = P('#9a968e', 'roof'); p.roof0 = day ? hz(this.rl('#9a968e', .85, s, 0), .08) : p.roof;
    p.roofLit = P('#b3aea4', 'roof'); p.roofLine = P('#74706a', 'roof'); p.roofDark = P('#85817a', 'roof');
    p.brick = P('#8e4b3a', 'F'); p.brick0 = day ? hz(this.rl('#8e4b3a', .63, s, 0), .08) : p.brick;
    p.brickCap = P('#6e3a2d', 'roof'); p.brickLine = P('#6a3b2f', 'F'); p.brickL = P('#a8644d', 'F');
    p.brickR = P('#a85c47', 'R'); p.brickSh = P('#6e3a2d', 'L'); p.flash = P('#6c6c68', 'roof');
    p.plank = P('#5a4632', 'F'); p.plankLine = P('#3c2f22', 'F'); p.plankL = P('#725a40', 'F');
    p.found = P('#8f8a80', 'F'); p.foundLine = P('#66625a', 'F');
    p.skyPane = ['#6e7c88', '#a08a72', '#4a4a5e', '#1b1f2b'][s];      // the panes mirror the western sky behind us
    // the yard
    p.wood = P('#8a7b66', 'F'); p.woodD = P('#5e5244', 'L'); p.woodL = P('#a89880', 'R');
    p.logEnd = P('#c2a47e', 'F'); p.logBark = P('#5a4634', 'F');
    p.vault = hz(T('#a29c90', F.F[s]), .08); p.vaultTop = hz(T('#aaa499', F.F[s]), .08); p.vaultD = hz(T(G, F.L[s]), .08);
    p.linen = P('#eeeae0', 'F'); p.linenSh = P('#c4c0b8', 'shade'); p.rope = P('#6e6250', 'F');
    // the point: sand at sea level, cobbles, boulders, foam
    p.sand = P('#dcc9a0', 'ground'); p.sand0 = day ? hz(this.rl('#dcc9a0', .8, s, 0), .08) : p.sand;
    p.sandSh = P('#b9a27a', 'L'); p.sandWet = P('#a3927a', 'ground'); p.sandPath = P('#e7d8b3', 'roof'); p.sandDk = P('#c4ae84', 'ground');
    p.cob1 = P('#9c948a', 'ground'); p.cob2 = P('#7f7a72', 'ground'); p.cob3 = P('#b0a89c', 'roof');
    p.bLit = P('#a39d92', 'R'); p.bBase = P('#7f7a72', 'F'); p.bWet = P('#5a5650', 'F');
    p.foam = s === 0 ? '#f4f2ea' : L.whitecap;
    p.grassP = P('#8a9a4e', 'ground'); p.grassPY = P('#c2a65a', 'ground'); p.seedP = P('#cdb47a', 'roof');
    p.goldP = hz(T(TONES.goldenrod, F.R[s]), .08); p.goldPD = P('#a8862a', 'L');
    // First Cliff (art-spec 1.5), 25% toward the haze
    p.clScarp = C('#b59b72', 'R'); p.clScarpSh = C('#8e7756', 'L'); p.clGrass = C('#7e8b55', 'ground'); p.clGrassLit = C('#9aa060', 'roof');
    p.clF1 = C('#a9a160', 'ground'); p.clF2 = C('#8d9a54', 'ground'); p.clF3 = C('#9b9a5c', 'ground'); p.clWall = C('#9c968c', 'ground');
    p.clHouse = C('#a8a49c', 'F'); p.clRoof = C('#4a4440', 'roof'); p.clTree = C('#4a5a3a', 'F'); p.clTreeD = C('#33402a', 'L');
    p.clWet = C('#5e5444', 'F');
    // the bar (art-spec 1.5): blue-green faces under the crests
    p.barFace = ['#6fa3a0', '#7c9c9a', '#5e6a86', '#1e2a44'][s]; p.barCrest = p.foam;
    // the beach (art-spec 1.5)
    p.bsDry = R('#e3cfa0', 'ground'); p.bsDryL = R('#ecdcb3', 'roof'); p.bsSh = R('#c2ab80', 'L'); p.bsWet = R('#b49e7a', 'ground');
    p.bsSheen = mix(p.bsWet, L.haze, .5); p.shell = R('#d8cfbe', 'roof'); p.pebble = R('#8a8277', 'ground');
    p.wrack = R('#5e5a44', 'ground'); p.wrackL = R('#7c7356', 'ground');
    // the dunes
    p.dnTop = R('#e2cd9c', 'roof'); p.dnLit = R('#d6bf8e', 'ground'); p.dnMid = R('#c6ac7b', 'ground'); p.dnSh = R('#a68d61', 'L');
    p.dnDeep = R('#8c7450', 'shade'); p.dnHL = R('#efdfb8', 'roof'); p.dnHD = R('#9a8258', 'L');
    p.fdTop = R('#dcc394', 'roof'); p.fdLit = R('#cfb585', 'ground'); p.fdMid = R('#bca071', 'ground'); p.fdSh = R('#9c8257', 'L');
    p.fdDeep = R('#7c6643', 'shade');
    // plants (art-spec 1.7; bible 9.1)
    p.cBase = R('#2f4632', 'F'); p.cLit = R('#4c6a44', 'R'); p.cLit2 = R('#62804f', 'R'); p.cShade = R('#1f2e22', 'shade');
    p.cDeep = R('#121c15', 'shade'); p.cFleck = R('#5e5a34', 'R');
    p.bark = R('#6b3f2a', 'F'); p.barkL = R('#8f5c3f', 'R'); p.barkD = R('#45281b', 'L');
    p.bay = R('#7d8b6a', 'F'); p.bayLit = R('#98a37f', 'R'); p.bayD = R('#56634a', 'shade'); p.bayBerry = R('#b9b8ae', 'roof');
    p.plum = R('#6f7a4e', 'F'); p.plumD = R('#4e5838', 'shade'); p.plumFruit = R('#5b3a5e', 'F'); p.plumBloom = R('#7d6086', 'R');
    const gb = ['#5c7036', '#7a9446', '#93a14e', '#aaa455', '#c2a65a', '#d6bd72'], gf = ['L', 'ground', 'ground', 'ground', 'ground', 'roof'];
    for (let i = 0; i < 6; i++) p['gb' + i] = R(gb[i], gf[i]);
    p.seed = R('#cdb47a', 'roof'); p.seedD = R('#a08a58', 'ground');
    p.goldLit = R('#f2cf55', 'R'); p.gold = T(TONES.goldenrod, F.F[s]); p.goldSh = R('#a8862a', 'L'); p.goldStem = R('#6e7f3e', 'F');
    p.post = R('#7a6a55', 'F'); p.postL = R('#978469', 'R'); p.postD = R('#53473a', 'L');
    p.smoke = R('#c8c4bc', 'roof'); p.monarch = R('#d8742a', 'R'); p.monarchD = R('#2a2018', 'F');
    // the light's numbers (blended linearly in palMix, like the crossfade)
    p.shCol = L.shadow; p.shA = L.shadowA; p.cast = L.cast; p.castRel = L.castRel; p.castL = L.castL;
    p.lx = Math.sin(L.keyAz * Math.PI / 180); p.lf = -Math.cos(L.keyAz * Math.PI / 180);
    p.rim = L.rim; p.rimA = L.rimK; p.night = s === 3 ? 1 : 0; p.day = day ? 1 : 0;
    return (this.PAL[s] = p);
  },
  // The palette at mix m for live painting: the two neighbouring states blended linearly, memoized at 1/64 of mix.
  palMix(m) {
    const q = Math.round(clamp(m, 0, 3) * 64) / 64;
    if (q === this.mq) return this.mp;
    const a = Math.floor(q), b = Math.min(3, a + 1), f = q - a, A = this.pal(a), B = this.pal(b), o = {};
    for (const k in A) o[k] = f === 0 ? A[k] : typeof A[k] === 'number' ? lerp(A[k], B[k], f) : mix(A[k], B[k], f);
    this.mq = q; return (this.mp = o);
  },

  // ---- the view (live mode culls to it) ----
  view() {
    const v = S.camView, z = v ? v.z : 1;
    this.z = z;
    if (v) { this.vx0 = v.fx - CX / z; this.vx1 = v.fx + CX / z; this.vy0 = v.fy - CY / z; this.vy1 = v.fy + CY / z; }
    else { this.vx0 = 0; this.vx1 = W; this.vy0 = 0; this.vy1 = HW_Y; }
    return z;
  },
  vis(x0, y0, x1, y1) { return x1 >= this.vx0 && x0 <= this.vx1 && y1 >= this.vy0 && y0 <= this.vy1; },

  // ---- sprites (Art.cache, contracts.md B.7) ----
  O1: {res: 1}, OM: {res: 2}, O2: {res: 2.6}, OS: {res: 1, soft: true}, GBK: ['gb0', 'gb1', 'gb2', 'gb3', 'gb4', 'gb5'],
  // e = {n1, nm, n2, x, y, w, h, paint, arg}: crossfade the sprite for zoom z. Sharp sprites have three zoom buckets:
  // z <= 1.25 at 1x (so play's 1.09 focus zoom builds nothing), z < 2 at 2x and z >= 2 at 2.6x; joints, courses and
  // glazing bars are painted only into the last (art-spec 1.2-1.4: when the zoom is 2 or more). Soft strips: 1x.
  sprite(c, e, z) {
    const b = e.soft || z <= 1.25 ? 0 : z < 2 ? 1 : 2, o = e.soft ? this.OS : b === 0 ? this.O1 : b === 1 ? this.OM : this.O2;
    o.res = deviceScale() * (b === 0 ? 1 : b === 1 ? 2 : 2.6);
    Art.cache.crossfade(c, b === 0 ? e.n1 : b === 1 ? e.nm : e.n2, clamp(S.mix, 0, 3), e.x, e.y, e.w, e.h, b === 2 ? e.b2 : e.b1, o);
  },
  el(name, x, y, w, h, paint, arg, soft) {
    const e = {n1: 'land:' + name + '@1', nm: 'land:' + name + '@2', n2: 'land:' + name + '@3', x, y, w, h, soft: !!soft, paint, arg};
    const mk = det => (g, gw, gh, key) => {
      g.setTransform(gw / w, 0, 0, gh / h, -x * gw / w, -y * gh / h);
      LandArt[paint](g, LandArt.pal(key), det, 0, arg);
    };
    e.b1 = mk(0); e.b2 = mk(1);
    return e;
  },
  // draw an element: live above z 2.7 (culled), and the long soft strips live from z 1.25 too (a 2.6x strip would be
  // too big to cache); else its sprite. this.live tells the paint functions to cull to the view.
  put(c, e, z, sy) {
    if (z > 2.7 || (e.soft && z > 1.25)) {
      if (!this.vis(e.x, e.y, e.x + e.w, e.y + e.h)) return;
      this.live = true; this[e.paint](c, this.palMix(S.mix), z > 2.7 ? 2 : 1, sy || 0, e.arg); this.live = false;
    } else this.sprite(c, e, z);
  },
  live: false,
  // the strips' vertical ramps, made once per palette (a palette from palMix lives until mix moves by 1/64)
  GRP: null, GRO: {beach: null, bd: null, fd: null},
  grads(g, p) {
    if (!this.live) this.GRP = null;
    else if (this.GRP === p) return this.GRO;
    const o = this.GRO;
    o.beach = g.createLinearGradient(0, 489, 0, 545);
    o.beach.addColorStop(0, rgba(p.bsWet, 0)); o.beach.addColorStop(.055, p.bsWet); o.beach.addColorStop(.15, p.bsWet);
    o.beach.addColorStop(.3, p.bsDry); o.beach.addColorStop(.66, p.bsDry); o.beach.addColorStop(1, p.bsSh);
    o.bd = g.createLinearGradient(0, 500, 0, 604);
    o.bd.addColorStop(0, p.dnTop); o.bd.addColorStop(.2, p.dnLit); o.bd.addColorStop(.55, p.dnMid); o.bd.addColorStop(1, p.dnSh);
    o.fd = g.createLinearGradient(0, 562, 0, HW_Y);
    o.fd.addColorStop(0, p.fdTop); o.fd.addColorStop(.25, p.fdLit); o.fd.addColorStop(.65, p.fdMid); o.fd.addColorStop(1, p.fdSh);
    if (this.live) this.GRP = p;
    return o;
  },
  // the x range a strip paints: all of it into a sprite, the view (plus a margin) when live
  xr0(m) { return this.live ? Math.max(0, Math.floor(this.vx0) - m) : 0; },
  xr1(m) { return this.live ? Math.min(W, Math.ceil(this.vx1) + m) : W; },
  // the sun line of art-spec 2.6 for an object from yTop to yBase (live only): shade below the returned y; 0 = none
  sunY(yTop, yBase) {
    const sl = Art.light().sunLine;
    return sl >= 1 ? 0 : yTop + sl * (yBase - yTop);
  },

  // ---- cast shadows (art-spec 2.5) for light p; k the ground foreshortening; false when there are none ----
  shear(g, p, y0, k) {
    if (p.cast < .02) return false;
    const r = p.castRel * Math.PI / 180, a = p.castL * Math.sin(r), d = p.castL * Math.cos(r) * k;
    g.translate(0, y0); g.transform(1, 0, a, d, 0, 0); g.translate(0, -y0);
    return true;
  },

  // ---- the tower (art-spec 1.2) ----
  TE: [-18.95, -7.85, 7.85, 18.95, -11.95, -4.95, 4.95, 11.95],    // face edges at the base (y 452) and the top (386)
  ex(i, y) { const T = this.TE; return 1188 + T[i] + (T[i + 4] - T[i]) * (452 - y) / 66; },
  tq(g, i, j, y0, y1) {          // the band of faces i..j between y0 (top) and y1 (bottom)
    g.moveTo(this.ex(i, y1), y1); g.lineTo(this.ex(j, y1), y1); g.lineTo(this.ex(j, y0), y0); g.lineTo(this.ex(i, y0), y0); g.closePath();
  },
  bq(g, f, y0, y1, u0, u1) {     // a block: fractions u0..u1 across face f, between y0 and y1
    const a1 = this.ex(f, y1), b1 = this.ex(f + 1, y1), a0 = this.ex(f, y0), b0 = this.ex(f + 1, y0);
    g.moveTo(a1 + (b1 - a1) * u0, y1); g.lineTo(a1 + (b1 - a1) * u1, y1); g.lineTo(a0 + (b0 - a0) * u1, y0); g.lineTo(a0 + (b0 - a0) * u0, y0); g.closePath();
  },
  fcol(p, f, shade) { return f === 0 ? (shade ? p.gL0 : p.gL) : f === 1 ? (shade ? p.gF0 : p.gF) : (shade ? p.gR0 : p.gR); },
  paintTower(g, p, d, sy) {
    const TC = this.TC, J = this.TJ, JI = this.TJI, nc = TC.length - 1;
    // the three faces, flat facets (never a smooth cylinder), shaded below the sun line when it is climbing
    for (let f = 0; f < 3; f++) {
      g.fillStyle = this.fcol(p, f, 0); g.beginPath(); this.tq(g, f, f + 1, 386, 452); g.fill();
      if (sy > 386) { g.fillStyle = this.fcol(p, f, 1); g.beginPath(); this.tq(g, f, f + 1, Math.min(452, sy), 452); g.fill(); }
    }
    // block patches: lighter and darker split stones within +-6% (art-spec 1.2)
    for (let pass = 0; pass < 2; pass++) {
      g.beginPath();
      for (let i = 0; i < nc; i++) for (let f = 0; f < 3; f++) {
        const k0 = JI[(i * 3 + f) * 2], n = JI[(i * 3 + f) * 2 + 1];
        for (let b = 0; b <= n; b++) {
          const tn = hash(i * 31.7 + f * 7.3 + b * 3.1) * 2 - 1;
          if (pass === 0 ? tn < .42 : tn > -.42) continue;
          this.bq(g, f, TC[i + 1] + .25, TC[i] - .25, b ? J[k0 + b - 1] + .03 : 0, b < n ? J[k0 + b] - .03 : 1);
        }
      }
      g.fillStyle = pass === 0 ? p.gJ : p.gJd; g.globalAlpha = pass === 0 ? .2 : .17; g.fill();
    }
    g.globalAlpha = 1;
    // the spray-stained base fading up over the lowest 8 px
    g.fillStyle = p.gStain;
    for (let k = 0; k < 4; k++) { g.globalAlpha = .62 - k * .15; g.beginPath(); this.tq(g, 0, 3, 450 - 2 * k, 452 - 2 * k); g.fill(); }
    g.globalAlpha = 1;
    if (d >= 1) {
      // mortar: lighter course lines and the joints between blocks; a hair of shadow under each course
      g.beginPath();
      for (let i = 1; i < nc; i++) { const y = TC[i]; for (let f = 0; f < 3; f++) { g.moveTo(this.ex(f, y) + .15, y); g.lineTo(this.ex(f + 1, y) - .15, y); } }
      for (let i = 0; i < nc; i++) for (let f = 0; f < 3; f++) {
        const k0 = JI[(i * 3 + f) * 2], n = JI[(i * 3 + f) * 2 + 1], y0 = TC[i + 1], y1 = TC[i];
        const a0 = this.ex(f, y0), b0 = this.ex(f + 1, y0), a1 = this.ex(f, y1), b1 = this.ex(f + 1, y1);
        for (let b = 0; b < n; b++) { const u = J[k0 + b]; g.moveTo(a1 + (b1 - a1) * u, y1); g.lineTo(a0 + (b0 - a0) * u, y0); }
      }
      g.strokeStyle = p.gJ; g.lineWidth = d === 2 ? .32 : .42; g.globalAlpha = .75; g.stroke();
      g.beginPath();
      for (let i = 1; i < nc; i++) { const y = TC[i] + .38; for (let f = 0; f < 3; f++) { g.moveTo(this.ex(f, y) + .2, y); g.lineTo(this.ex(f + 1, y) - .2, y); } }
      g.strokeStyle = p.gJd; g.lineWidth = .3; g.globalAlpha = .5; g.stroke();
      g.globalAlpha = 1;
      // ragged block ends along the outer edges
      for (let side = 0; side < 2; side++) {
        g.beginPath();
        for (let i = 0; i < nc; i++) {
          const o = (hash(i * 5.7 + side * 91) - .45) * .9, y0 = TC[i + 1] + .2, y1 = TC[i] - .2, e = side ? 3 : 0;
          const xa = this.ex(e, (y0 + y1) / 2);
          if (side) g.rect(xa - .3, y0, .3 + Math.max(0, o), y1 - y0); else g.rect(xa - Math.max(0, o), y0, .3 + Math.max(0, o), y1 - y0);
        }
        g.fillStyle = side ? p.gR : p.gL; g.fill();
      }
      // a faint green-grey lichen bloom low on the left face
      g.beginPath();
      for (let k = 0; k < 9; k++) { const u = hash(k * 3.3 + 7), y = 438 + hash(k * 1.9 + 2) * 12, x = this.ex(0, y) + (this.ex(1, y) - this.ex(0, y)) * u; g.moveTo(x + 1.1, y); g.arc(x, y, .6 + hash(k + 40) * .9, 0, 6.283); }
      g.fillStyle = p.gLich; g.globalAlpha = .22; g.fill(); g.globalAlpha = 1;
    }
    // the edges where the faces meet
    g.beginPath(); g.moveTo(this.ex(1, 452), 452); g.lineTo(this.ex(1, 388), 388); g.moveTo(this.ex(2, 452), 452); g.lineTo(this.ex(2, 388), 388);
    g.strokeStyle = p.gJd; g.lineWidth = d ? .35 : .5; g.globalAlpha = .45; g.stroke(); g.globalAlpha = 1;
    // a small deep-set window on the front face at 60% of the height
    g.fillStyle = p.gUnder; g.fillRect(1186.5, 409.5, 3, 6);
    g.fillStyle = p.glass; g.fillRect(1187, 410, 2, 5);
    g.fillStyle = p.gJ; g.fillRect(1186.3, 415.1, 3.4, .7); g.fillRect(1186.2, 408.8, 3.6, .7);
    // the plank door on the landward (left) face, facing the house, with strap hinges and one granite step
    g.fillStyle = p.gUnder; g.fillRect(1170.9, 435.7, 7.4, 16.3);
    g.fillStyle = p.door; g.fillRect(1171.4, 436.4, 6.4, 15.6);
    g.fillStyle = p.gJ; g.globalAlpha = .7; g.fillRect(1170.3, 434.6, 8.6, 1.1); g.globalAlpha = 1;
    if (d >= 1) {
      g.beginPath(); for (let k = 1; k < 4; k++) { const x = 1171.4 + k * 1.6; g.moveTo(x, 436.6); g.lineTo(x, 451.8); }
      g.strokeStyle = p.doorD; g.lineWidth = .3; g.stroke();
      g.beginPath(); g.moveTo(1171.4, 439.6); g.lineTo(1175.9, 439.6); g.moveTo(1171.4, 448.2); g.lineTo(1175.9, 448.2);
      g.strokeStyle = p.hinge; g.lineWidth = .55; g.stroke();
      g.fillStyle = p.hinge; g.beginPath(); g.arc(1176.9, 444, .3, 0, 6.283); g.fill();
    }
    g.fillStyle = p.step; g.fillRect(1170.1, 450.7, 9, 1.5);
    g.fillStyle = p.gUnder; g.globalAlpha = .6; g.fillRect(1170.1, 452.1, 9, .6); g.globalAlpha = 1;
    // the narrow projecting ledge at the top (no railing; nobody stands on it)
    const xl0 = this.ex(0, 387) - 1.5, xl1 = this.ex(1, 387) - .5, xl2 = this.ex(2, 387) + .5, xl3 = this.ex(3, 387) + 1.5;
    g.fillStyle = p.gL; g.fillRect(xl0, 386, xl1 - xl0, 2.1); g.fillStyle = p.gF; g.fillRect(xl1, 386, xl2 - xl1, 2.1);
    g.fillStyle = p.gR; g.fillRect(xl2, 386, xl3 - xl2, 2.1);
    g.fillStyle = p.gUnder; g.globalAlpha = .7; g.fillRect(xl0 + 1, 388.1, xl3 - xl0 - 2, .9); g.globalAlpha = 1;
    // the lantern (art-spec 1.3): iron parapet, three glazed faces of 2 x 3 panes, copper dome, vent ball, finial
    g.fillStyle = p.ironL; g.fillRect(1179.5, 384.5, 4.98, 1.6); g.fillStyle = p.ironF; g.fillRect(1184.48, 384.5, 7.04, 1.6);
    g.fillStyle = p.ironR; g.fillRect(1191.52, 384.5, 4.98, 1.6);
    g.fillStyle = p.lglass; g.fillRect(1179.5, 373.5, 17, 11);
    g.fillStyle = p.glassR; g.fillRect(1179.5, 373.6, 17, 1.7); g.fillStyle = p.lglassR2; g.fillRect(1179.5, 375.3, 17, 2);
    this.bars(g, p, d);
    g.fillStyle = p.domeD; g.fillRect(1178.8, 372.8, 18.4, 1.1);
    g.fillStyle = p.dome; g.beginPath(); g.ellipse(1188, 373.2, 8.9, 3.9, 0, Math.PI, 2 * Math.PI); g.fill();
    g.beginPath(); g.ellipse(1188, 373.2, 8.9, 3.9, 0, -Math.PI * .5, 0); g.ellipse(1190.4, 373.2, 6.5, 3, 0, 0, -Math.PI * .5, true); g.closePath();
    g.fillStyle = p.domeLit; g.globalAlpha = clamp(.35 + p.lx * 1.2, .25, 1); g.fill();
    g.beginPath(); g.ellipse(1188, 373.2, 8.9, 3.9, 0, Math.PI, Math.PI * 1.5); g.ellipse(1185.6, 373.2, 6.5, 3, 0, Math.PI * 1.5, Math.PI, true); g.closePath();
    g.fillStyle = p.domeD; g.globalAlpha = .7; g.fill(); g.globalAlpha = 1;
    g.fillStyle = p.ball; g.beginPath(); g.arc(1188, 369.25, 1.25, 0, 6.283); g.fill();
    if (d >= 1) { g.fillStyle = p.domeLit; g.beginPath(); g.arc(1188.45, 368.85, .45, 0, 6.283); g.fill(); }
    g.beginPath(); g.moveTo(1188, 368.2); g.lineTo(1188, 366.5); g.strokeStyle = p.ironF; g.lineWidth = .5; g.stroke();
    // rim light: cool sky on the top edges by day, the moon on the left edges at night (art-spec 2.2)
    if (p.rimA > .01) {
      g.strokeStyle = p.rim; g.lineWidth = .5; g.globalAlpha = p.rimA * (p.night ? 1.6 : 1.2); g.beginPath();
      if (p.night) { g.moveTo(this.ex(0, 451), 451); g.lineTo(this.ex(0, 389), 389); g.moveTo(1179.6, 384.4); g.lineTo(1179.6, 374); g.moveTo(xl0, 387.8); g.lineTo(xl0, 386.2); }
      else { g.moveTo(xl0, 386.2); g.lineTo(xl3, 386.2); g.moveTo(1188 + 8.6 * Math.cos(Math.PI * 1.15), 373.2 + 3.6 * Math.sin(Math.PI * 1.15)); g.ellipse(1188, 373.2, 8.6, 3.6, 0, Math.PI * 1.15, Math.PI * 1.85); }
      g.stroke(); g.globalAlpha = 1;
    }
  },
  // the glazing bars: two dark verticals at z 1, the full 2 x 3 sash from z 2 (art-spec 1.3); dark iron #2B2B2B
  bars(g, p, d) {
    g.beginPath();
    g.moveTo(1184.48, 373.5); g.lineTo(1184.48, 384.5); g.moveTo(1191.52, 373.5); g.lineTo(1191.52, 384.5);
    if (d >= 1) {
      g.moveTo(1181.99, 373.5); g.lineTo(1181.99, 384.5); g.moveTo(1188, 373.5); g.lineTo(1188, 384.5); g.moveTo(1194.01, 373.5); g.lineTo(1194.01, 384.5);
      g.moveTo(1179.5, 377.17); g.lineTo(1196.5, 377.17); g.moveTo(1179.5, 380.83); g.lineTo(1196.5, 380.83);
      g.moveTo(1179.5, 373.7); g.lineTo(1196.5, 373.7); g.moveTo(1179.5, 384.3); g.lineTo(1196.5, 384.3);
      g.moveTo(1179.7, 373.5); g.lineTo(1179.7, 384.5); g.moveTo(1196.3, 373.5); g.lineTo(1196.3, 384.5);
    }
    g.strokeStyle = '#2b2b2b'; g.lineWidth = d ? .6 : .85; g.stroke();
  },

  // ---- the keeper's house (art-spec 1.4): a 1.5-story Cape, x 1081-1143, ground 452, eaves 426, ridge 399 ----
  WINX: [1089, 1100, 1124, 1135],
  paintHouse(g, p, d, sy) {
    const WX = this.WINX;
    // walls of weathered grey shingle
    g.fillStyle = p.wall; g.fillRect(1081, 426, 62, 26);
    if (sy && sy < 452) { const y = Math.max(426, sy); g.fillStyle = p.wall0; g.fillRect(1081, y, 62, 452 - y); }
    // weathered shingles: lighter and darker ones
    const SR = this.SHW, SI = this.SHWI;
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
      g.fillStyle = pass === 0 ? p.wallLight : p.wallDark; g.globalAlpha = d ? .45 : .32; g.fill();
    }
    g.globalAlpha = 1;
    if (d >= 1) {
      g.beginPath();
      for (let r = 1; r < SI.length - 1; r++) { const y = 428.4 + r * 1.3; g.moveTo(1082.4, y); g.lineTo(1141.6, y); }
      g.strokeStyle = p.wallLine; g.lineWidth = d === 2 ? .3 : .32; g.globalAlpha = .55; g.stroke();
      if (d === 2) {
        // the joints between shingles: faint and broken, so the wall reads as weathered wood, not brick
        g.beginPath();
        for (let r = 0; r < SI.length - 1; r++) {
          const y0 = 428.4 + r * 1.3;
          for (let k = SI[r] + 1; k < SI[r + 1] - 1; k++) { if (hash(k * .91 + 2) < .35) continue; g.moveTo(SR[k], y0 + .15); g.lineTo(SR[k] + .05, y0 + .5 + hash(k * 1.3) * .75); }
        }
        g.lineWidth = .2; g.globalAlpha = .32; g.stroke();
        // rain streaks below the sills and the door hood
        g.beginPath(); for (let i = 0; i < 4; i++) g.rect(this.WINX[i] - 2.6 + hash(i) * 2, 445.3, .9 + hash(i + 4) * .8, 5);
        g.fillStyle = p.wallDark; g.globalAlpha = .22; g.fill();
      }
      g.globalAlpha = 1;
    }
    // the eaves' shadow on the wall top, corner boards, the fieldstone sill
    g.fillStyle = p.wallShade; g.globalAlpha = .9; g.fillRect(1081, 426, 62, 2.3); g.globalAlpha = 1;
    g.fillStyle = p.trim; g.fillRect(1081, 427, 1.4, 23.6); g.fillRect(1141.6, 427, 1.4, 23.6);
    g.fillStyle = p.found; g.fillRect(1080.6, 450.5, 62.8, 1.6);
    if (d >= 1) {
      g.beginPath(); for (let k = 0; k < 15; k++) { const x = 1081.5 + k * 4.2 + hash(k + 3) * 1.6; g.moveTo(x, 450.6); g.lineTo(x, 452); }
      g.moveTo(1080.6, 451.3); g.lineTo(1143.4, 451.3); g.strokeStyle = p.foundLine; g.lineWidth = .3; g.stroke();
    }
    // four 12-over-12 sashes: worn trim, dark glass with the sky in the upper panes, the meeting rail, sills
    g.fillStyle = p.trim; g.beginPath(); for (let i = 0; i < 4; i++) g.rect(WX[i] - 3.9, 431, 7.8, 13); g.fill();
    g.fillStyle = p.glass; g.beginPath(); for (let i = 0; i < 4; i++) g.rect(WX[i] - 3.15, 431.75, 6.3, 11.5); g.fill();
    g.fillStyle = p.skyPane; g.beginPath(); for (let i = 0; i < 4; i++) g.rect(WX[i] - 3.15, 431.75, 6.3, 2.7); g.fill();
    if (d >= 1) { g.fillStyle = p.glassR2; g.globalAlpha = .5; g.beginPath(); for (let i = 0; i < 4; i++) g.rect(WX[i] - 3.15, 434.45, 6.3, 1.4); g.fill(); g.globalAlpha = 1; }
    this.muntins(g, d, p.trim, 1);
    g.fillStyle = p.trim; g.beginPath(); for (let i = 0; i < 4; i++) g.rect(WX[i] - 4.5, 443.8, 9, .95); g.fill();
    g.fillStyle = p.wallLine; g.globalAlpha = .45; g.beginPath(); for (let i = 0; i < 4; i++) g.rect(WX[i] - 4.2, 444.75, 8.4, .6); g.fill(); g.globalAlpha = 1;
    // the plank door under a five-light transom, and its granite step
    g.fillStyle = p.trim; g.fillRect(1107.7, 432.9, 8.6, 19.1);
    g.fillStyle = p.glass; g.fillRect(1108.5, 433.6, 7, 2.4);
    g.fillStyle = p.plank; g.fillRect(1108.5, 436.6, 7, 15.4);
    if (d >= 1) {
      g.beginPath(); for (let k = 1; k < 5; k++) { const x = 1108.5 + k * 1.4; g.moveTo(x, 433.6); g.lineTo(x, 436); }
      g.strokeStyle = p.trim; g.lineWidth = .28; g.stroke();
      g.beginPath(); for (let k = 1; k < 4; k++) { const x = 1108.5 + k * 1.75; g.moveTo(x, 436.7); g.lineTo(x, 451.9); }
      g.strokeStyle = p.plankLine; g.lineWidth = .3; g.stroke();
      if (d === 2) { g.beginPath(); g.moveTo(1108.6, 439.6); g.lineTo(1115.4, 439.6); g.moveTo(1108.6, 448.4); g.lineTo(1115.4, 448.4); g.strokeStyle = p.plankL; g.lineWidth = .45; g.stroke(); }
      g.fillStyle = p.hinge; g.beginPath(); g.arc(1114.5, 444.2, .32, 0, 6.283); g.fill();
    }
    g.fillStyle = p.step; g.fillRect(1106.5, 451.2, 11, 1.6);
    g.fillStyle = p.gUnder; g.globalAlpha = .55; g.fillRect(1106.5, 452.7, 11, .5); g.globalAlpha = 1;
    // the roof: silver-grey shingle from the eaves to a slightly sagging ridge, overhanging 2 px each side
    g.beginPath(); g.moveTo(1079, 426.3); g.lineTo(1145, 426.3); g.lineTo(1145, 399); g.quadraticCurveTo(1112, 400.6, 1079, 399); g.closePath();
    g.fillStyle = p.roof; g.fill();
    if (sy && sy < 426.3) { const y = Math.max(399.8, sy); g.fillStyle = p.roof0; g.fillRect(1079, y, 66, 426.3 - y); }
    const RR = this.SHR, RI = this.SHRI;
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
      g.fillStyle = pass === 0 ? p.roofLit : p.roofDark; g.globalAlpha = d ? .55 : .4; g.fill();
    }
    g.globalAlpha = 1;
    if (d >= 1) {
      g.beginPath();
      for (let r = 1; r < RI.length; r++) { const y = 400.4 + r * 1.25, sg = 1.6 * (1 - r / (RI.length - 1)); g.moveTo(1079.3, y); g.quadraticCurveTo(1112, y + sg, 1144.7, y); }
      g.strokeStyle = p.roofLine; g.lineWidth = d === 2 ? .3 : .32; g.globalAlpha = .6; g.stroke();
      if (d === 2) {
        g.beginPath();
        for (let r = 0; r < RI.length - 1; r++) {
          const y0 = 400.4 + r * 1.25, sg = 1.6 * (1 - r / (RI.length - 1)) * .5;
          for (let k = RI[r] + 1; k < RI[r + 1] - 1; k++) { if (hash(k * .77 + 9) < .3) continue; const dy = sg * (1 - Math.pow((RR[k] - 1112) / 33, 2)); g.moveTo(RR[k], y0 + dy + .2); g.lineTo(RR[k] + .05, y0 + dy + .55 + hash(k * 1.7) * .6); }
        }
        g.lineWidth = .2; g.globalAlpha = .34; g.stroke();
      }
      g.globalAlpha = 1;
    }
    g.fillStyle = p.trimD; g.fillRect(1079, 425.2, 66, 1.3);
    g.beginPath(); g.moveTo(1079.4, 399.2); g.lineTo(1079.4, 426); g.moveTo(1144.6, 399.2); g.lineTo(1144.6, 426);
    g.strokeStyle = p.trimD; g.lineWidth = .7; g.stroke();
    g.beginPath(); g.moveTo(1079, 399.2); g.quadraticCurveTo(1112, 400.8, 1145, 399.2); g.strokeStyle = p.roofLit; g.lineWidth = .8; g.stroke();
    // the central brick chimney
    g.fillStyle = p.brick; g.fillRect(1108, 386.2, 8, 14.6);
    if (sy && sy < 400.8) { const y = Math.max(386.2, sy); g.fillStyle = p.brick0; g.fillRect(1108, y, 8, 400.8 - y); }
    if (d >= 1) {
      g.beginPath();
      for (let r = 0; r < 20; r++) { const y = 386.9 + r * .72; g.moveTo(1108.1, y); g.lineTo(1115.9, y); }
      if (d === 2) for (let r = 0; r < 20; r++) { const y = 386.9 + r * .72, o = r % 2 ? .9 : 0; for (let x = 1108 + o + 1.8; x < 1115.8; x += 1.8) { g.moveTo(x, y); g.lineTo(x, y + .72); } }
      g.strokeStyle = p.brickLine; g.lineWidth = .22; g.globalAlpha = .7; g.stroke(); g.globalAlpha = 1;
      g.beginPath(); for (let k = 0; k < 14; k++) { const r = Math.floor(hash(k * 3.1 + 1) * 19), x = 1108.2 + hash(k * 7.7 + 2) * 6; g.rect(x, 386.95 + r * .72, 1.6, .62); }
      g.fillStyle = p.brickL; g.globalAlpha = .5; g.fill(); g.globalAlpha = 1;
    }
    g.fillStyle = p.brickR; g.globalAlpha = .75; g.fillRect(1115.2, 386.3, .8, 14.4);
    g.fillStyle = p.brickSh; g.globalAlpha = .7; g.fillRect(1108, 386.3, .6, 14.4); g.globalAlpha = 1;
    g.fillStyle = p.brickCap; g.fillRect(1107.3, 385, 9.4, 1.45);
    g.fillStyle = p.flash; g.fillRect(1107.6, 400.2, 8.8, .9);
    // rim light
    if (p.rimA > .01) {
      g.strokeStyle = p.rim; g.lineWidth = .5; g.globalAlpha = p.rimA * (p.night ? 1.6 : 1.2); g.beginPath();
      if (p.night) { g.moveTo(1079.2, 399.4); g.lineTo(1079.2, 426); g.moveTo(1081.2, 427); g.lineTo(1081.2, 451); g.moveTo(1107.5, 385.2); g.lineTo(1107.5, 399); }
      else { g.moveTo(1079, 398.9); g.quadraticCurveTo(1112, 400.5, 1145, 398.9); g.moveTo(1107.3, 385.1); g.lineTo(1116.7, 385.1); }
      g.stroke(); g.globalAlpha = 1;
    }
  },
  // window muntins (12-over-12): the meeting rail always; verticals from z 2; every pane from z 2.7
  muntins(g, d, col, a) {
    const WX = this.WINX;
    g.beginPath();
    for (let i = 0; i < 4; i++) {
      const x0 = WX[i] - 3.15;
      g.moveTo(x0, 437.5); g.lineTo(x0 + 6.3, 437.5);
      if (d >= 1) { g.moveTo(x0 + 2.1, 431.75); g.lineTo(x0 + 2.1, 443.25); g.moveTo(x0 + 4.2, 431.75); g.lineTo(x0 + 4.2, 443.25); }
      if (d === 2) for (let k = 1; k < 4; k++) { const y = 431.75 + k * 1.44; g.moveTo(x0, y); g.lineTo(x0 + 6.3, y); g.moveTo(x0, y + 5.75); g.lineTo(x0 + 6.3, y + 5.75); }
    }
    g.strokeStyle = col; g.globalAlpha = a; g.lineWidth = d === 2 ? .3 : d ? .38 : .75; g.stroke(); g.globalAlpha = 1;
  },

  // ---- the yard (art-spec 1.4 extras): a well sweep, a woodpile, a washing line, the oil vault ----
  paintYard(g, p, d) {
    // the oil vault (12 x 18 ft in the 1811 contract): a low split-granite box with a slab roof, 30 x 12 px at
    // x 1040-1070, banked with sand at its foot and partly hidden by the well, the washing and the woodpile
    g.fillStyle = p.vault; g.fillRect(1040, 444.2, 30, 7.9);
    g.fillStyle = p.vaultTop; g.beginPath(); g.moveTo(1039.1, 444.6); g.lineTo(1041.2, 441.8); g.lineTo(1068.8, 441.8); g.lineTo(1070.9, 444.6); g.closePath(); g.fill();
    g.fillStyle = p.vaultD; g.fillRect(1040, 444.6, 30, .8);
    if (d >= 1) {
      g.beginPath(); g.moveTo(1040.2, 447.1); g.lineTo(1069.8, 447.1); g.moveTo(1040.2, 449.6); g.lineTo(1069.8, 449.6);
      for (let k = 0; k < 7; k++) { const x = 1043.2 + k * 4.4, o = k % 2 ? 1.6 : 0; g.moveTo(x + o, 445.4); g.lineTo(x + o, 447.1); g.moveTo(x + 2.2 - o, 447.1); g.lineTo(x + 2.2 - o, 449.6); }
      g.moveTo(1048.2, 442.4); g.lineTo(1047.9, 444.5); g.moveTo(1057.8, 442.4); g.lineTo(1057.6, 444.5);
      g.strokeStyle = p.gJd; g.lineWidth = .28; g.globalAlpha = .6; g.stroke(); g.globalAlpha = 1;
    }
    g.fillStyle = p.hinge; g.fillRect(1045.2, 446, 3.6, 6.1);
    g.fillStyle = p.sand; g.beginPath(); g.moveTo(1036.5, 452.6); g.quadraticCurveTo(1039, 449.6, 1042.5, 450.6); g.lineTo(1044, 452.6); g.closePath(); g.fill();
    // the washing-line posts and line (the cloths are live, drawHouse)
    g.fillStyle = p.wood; g.fillRect(1043.4, 439.6, 1.1, 14); g.fillRect(1065.5, 439.4, 1.1, 13.6);
    g.beginPath(); g.moveTo(1044, 440.3); g.quadraticCurveTo(1055, 442, 1066, 440.1); g.strokeStyle = p.rope; g.lineWidth = .35; g.stroke();
    // the well: a plank curb, the sweep post (14 px), the 30 px pole on its fork, the rod and bucket, a counterweight
    g.fillStyle = p.wood; g.fillRect(1031, 449.6, 8, 4.6);
    g.fillStyle = p.woodD; g.fillRect(1031, 449.6, 8, .9); g.fillRect(1031, 449.6, .9, 4.6);
    if (d >= 1) { g.beginPath(); g.moveTo(1031, 451.7); g.lineTo(1039, 451.7); g.strokeStyle = p.woodD; g.lineWidth = .3; g.stroke(); }
    g.fillStyle = p.woodD; g.fillRect(1055.4, 439.2, 1.3, 14.4);
    g.fillStyle = p.wood; g.fillRect(1055.9, 439.2, .6, 14.4);
    g.beginPath(); g.moveTo(1054.9, 439.6); g.lineTo(1054.6, 437.8); g.moveTo(1057.1, 439.6); g.lineTo(1057.4, 437.8); g.strokeStyle = p.woodD; g.lineWidth = .5; g.stroke();
    g.beginPath(); g.moveTo(1034.6, 427.2); g.lineTo(1061.7, 441.6); g.strokeStyle = p.wood; g.lineWidth = .9; g.stroke();
    g.beginPath(); g.moveTo(1034.6, 427.2); g.lineTo(1034.9, 441.2); g.strokeStyle = p.woodD; g.lineWidth = .4; g.stroke();
    g.fillStyle = p.plank; g.beginPath(); g.moveTo(1033.6, 441.2); g.lineTo(1036.2, 441.2); g.lineTo(1035.9, 443.8); g.lineTo(1033.9, 443.8); g.closePath(); g.fill();
    g.fillStyle = p.cob2; g.beginPath(); g.ellipse(1061.6, 442.4, 1.4, 1.1, .3, 0, 6.283); g.fill();
    // the woodpile against the house: split logs with their lighter ends
    g.fillStyle = p.logBark; g.beginPath(); g.moveTo(1067.6, 452.4); g.lineTo(1067.9, 448.3); g.quadraticCurveTo(1073.5, 444.9, 1079.6, 447.6); g.lineTo(1080, 452.4); g.closePath(); g.fill();
    g.beginPath();
    for (let r = 0; r < 3; r++) for (let k = 0; k < 5 - r; k++) { const x = 1069.4 + k * 2.3 + r * 1.15 + hash(r * 9 + k) * .4, y = 451.3 - r * 1.75; g.moveTo(x + .85, y); g.arc(x, y, .75 + hash(k * 3 + r) * .2, 0, 6.283); }
    g.fillStyle = p.logEnd; g.fill();
    if (d >= 1) { g.beginPath(); for (let r = 0; r < 3; r++) for (let k = 0; k < 5 - r; k++) { const x = 1069.4 + k * 2.3 + r * 1.15 + hash(r * 9 + k) * .4, y = 451.3 - r * 1.75; g.moveTo(x + .3, y); g.arc(x, y, .25, 0, 6.283); } g.fillStyle = p.logBark; g.globalAlpha = .5; g.fill(); g.globalAlpha = 1; }
    // a chopping block
    g.fillStyle = p.woodD; g.fillRect(1063.4, 450.6, 2.6, 2.2); g.fillStyle = p.logEnd; g.fillRect(1063.4, 450.4, 2.6, .6);
  },

  // ---- Cedar Point (art-spec 1.5): First Cliff beyond the harbor mouth, the low point, shadows, boulders ----
  // far edge yF, top of the bank yB, waterline yN, per world x from 1000 to 1280
  edge(A, x) { const i = clamp(Math.round(x) - 1000, 0, 280); return A[i]; },
  landPath(g, x0, x1) {
    const YF = this.YF, YN = this.YN, a = Math.max(1016, Math.floor(x0)), b = Math.min(1280, Math.ceil(x1));
    g.moveTo(a, this.edge(YN, a));
    for (let x = a; x <= b; x += 2) g.lineTo(x, YF[x - 1000]);
    g.lineTo(b, YF[b - 1000]); g.lineTo(b, YN[b - 1000] + .4);
    for (let x = b; x >= a; x -= 4) g.lineTo(x, YN[x - 1000] + .4);
    g.closePath();
  },
  paintPoint(g, p, d) {
    const YF = this.YF, YB = this.YB, YN = this.YN;
    this.paintCliff(g, p, d);
    // the land, the top surface and the bank toward us
    g.beginPath(); this.landPath(g, 1016, 1280); g.fillStyle = p.sand; g.fill();
    g.beginPath();
    for (let x = 1018; x <= 1280; x += 3) g.lineTo(x, YB[x - 1000]);
    for (let x = 1280; x >= 1018; x -= 4) g.lineTo(x, YN[x - 1000] + .4);
    g.closePath(); g.fillStyle = p.sandSh; g.fill();
    g.beginPath();
    for (let x = 1018; x <= 1280; x += 4) g.lineTo(x, YN[x - 1000] - 1.3);
    for (let x = 1280; x >= 1018; x -= 4) g.lineTo(x, YN[x - 1000] + .4);
    g.closePath(); g.fillStyle = p.sandWet; g.fill();
    // wind streaks and hollows on the top surface, the worn path from the door to the shore
    g.beginPath();
    for (let k = 0; k < 26; k++) { const x = 1030 + hash(k * 4.1) * 245, y = this.edge(YF, x) + 1.2 + hash(k * 2.7 + 1) * 5, l = 3 + hash(k + 9) * 7; g.moveTo(x, y); g.lineTo(x + l, y + .25); }
    g.strokeStyle = p.sandDk; g.lineWidth = .7; g.globalAlpha = .55; g.stroke(); g.globalAlpha = 1;
    g.beginPath(); g.moveTo(1109.5, 452.4); g.quadraticCurveTo(1104, 454.6, 1101, 457.4); g.lineTo(1106.5, 457.4); g.quadraticCurveTo(1110, 454.6, 1114.5, 452.4); g.closePath();
    g.fillStyle = p.sandPath; g.globalAlpha = .8; g.fill(); g.globalAlpha = 1;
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
    g.beginPath(); g.ellipse(1188, 452.6, 21, 2.1, 0, 0, 6.283); g.fill();
    g.beginPath(); g.ellipse(1112, 452.7, 34, 1.7, 0, 0, 6.283); g.fill();
    g.globalAlpha = 1; g.restore();
    // the cobble band at the waterline
    const CB = this.CB;
    for (let pass = 0; pass < 3; pass++) {
      g.beginPath();
      for (let k = 0; k < CB.length; k += 4) { if (CB[k + 3] !== pass) continue; const x = CB[k], y = CB[k + 1], r = CB[k + 2]; g.moveTo(x + r, y); g.ellipse(x, y, r, r * .72, 0, 0, 6.283); }
      g.fillStyle = pass === 0 ? p.cob1 : pass === 1 ? p.cob2 : p.cob3; g.fill();
    }
    // beachgrass tufts with seed heads, and goldenrod near the house
    this.tufts(g, p, d, this.PT, .55, p.grassP, p.grassPY, p.seedP);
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
    // granite boulders at the waterline (low tide): rounded lobes, lit tops, wet dark bottoms, a broken lace of foam
    const BD = this.BD;
    g.beginPath();
    for (let k = 0; k < BD.length; k += 3) {
      const x = BD[k], y = BD[k + 1], r = BD[k + 2];
      g.moveTo(x + r, y); g.ellipse(x, y, r, r * .6, 0, 0, 6.283);
      g.moveTo(x - r * .5 + r * .55, y + r * .12); g.ellipse(x - r * .5, y + r * .12, r * .55, r * .4, 0, 0, 6.283);
      if (r > 4) { g.moveTo(x + r * .55 + r * .45, y + r * .2); g.ellipse(x + r * .55, y + r * .2, r * .45, r * .3, 0, 0, 6.283); }
    }
    g.fillStyle = p.bBase; g.fill();
    g.beginPath();
    for (let k = 0; k < BD.length; k += 3) {
      const x = BD[k], y = BD[k + 1], r = BD[k + 2];
      g.moveTo(x + r * .18 + r * .74, y - r * .12); g.ellipse(x + r * .18, y - r * .12, r * .74, r * .4, -.06, Math.PI * 1.02, Math.PI * 1.98); g.closePath();
      g.moveTo(x - r * .5 + r * .4, y + r * .02); g.ellipse(x - r * .5, y + r * .02, r * .4, r * .24, 0, Math.PI * 1.1, Math.PI * 1.9); g.closePath();
    }
    g.fillStyle = p.bLit; g.fill();
    g.beginPath();
    for (let k = 0; k < BD.length; k += 3) { const x = BD[k], y = BD[k + 1], r = BD[k + 2]; g.moveTo(x + r * 1.05, y + r * .2); g.ellipse(x, y + r * .2, r * 1.05, r * .38, 0, 0, Math.PI); }
    g.fillStyle = p.bWet; g.fill();
    g.beginPath();
    for (let k = 0; k < BD.length; k += 3) {
      const x = BD[k], y = BD[k + 1] + BD[k + 2] * .5, r = BD[k + 2] * 1.3, ry = BD[k + 2] * .22;
      g.moveTo(x + r * Math.cos(.15), y + ry * Math.sin(.15)); g.ellipse(x, y, r, ry, 0, .15, 1.35);
      g.moveTo(x + r * Math.cos(1.75), y + ry * Math.sin(1.75)); g.ellipse(x, y, r, ry, 0, 1.75, 2.95);
    }
    g.strokeStyle = p.foam; g.lineWidth = .55; g.globalAlpha = .85; g.stroke(); g.globalAlpha = 1;
    if (d >= 1) { g.beginPath(); for (let k = 0; k < BD.length; k += 3) { const x = BD[k], y = BD[k + 1], r = BD[k + 2]; if (r < 3) continue; g.moveTo(x - r * .3, y - r * .45); g.lineTo(x + r * .1, y - r * .1); g.lineTo(x + r * .2, y + r * .3); } g.strokeStyle = p.bWet; g.lineWidth = .3; g.globalAlpha = .6; g.stroke(); g.globalAlpha = 1; }
  },
  // beachgrass tufts: T = [x, y, h, n] per tuft; hs scales the height; colours green, gold, seed
  tufts(g, p, d, T, hs, c1, c2, cs) {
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
      g.strokeStyle = pass ? c2 : c1; g.lineWidth = d === 2 ? .3 : .45; g.stroke();
    }
    g.beginPath();
    for (let k = 0; k < T.length; k += 4) {
      if (hash(k * .37) < .45 || T[k] < x0 || T[k] > x1) continue;
      const x = T[k], y = T[k + 1], h = T[k + 2] * hs, a = .3, tx = x + Math.sin(a) * h * .6, ty = y - Math.cos(a) * h * 1.08;
      g.moveTo(tx - Math.sin(a) * h * .22, ty + Math.cos(a) * h * .22); g.lineTo(tx, ty);
    }
    g.strokeStyle = cs; g.lineWidth = d === 2 ? .55 : .7; g.stroke();
  },
  paintCliff(g, p, d) {
    const yc = x => { const u = clamp((x - 1212) / 68, 0, 1); return 448 - 38 * (1 - Math.pow(1 - u, 1.8)); };
    // the drumlin: grass and fields on top, its foot in the water of the harbor mouth (the bar breaks in front of it)
    g.beginPath(); g.moveTo(1211, 442.4); for (let x = 1212; x <= 1280; x += 2) g.lineTo(x, yc(x)); g.lineTo(1280, 442.4); g.closePath();
    g.fillStyle = p.clGrass; g.fill();
    g.beginPath();
    g.moveTo(1238, yc(1238) + 2.2); g.lineTo(1258, yc(1258) + 2); g.lineTo(1259, 431); g.lineTo(1239, 434); g.closePath();
    g.moveTo(1258, yc(1258) + 2); g.lineTo(1280, yc(1280) + 2.2); g.lineTo(1280, 425); g.lineTo(1259, 431); g.closePath();
    g.fillStyle = p.clF1; g.fill();
    g.beginPath(); g.moveTo(1241, 434.5); g.lineTo(1259, 431.5); g.lineTo(1280, 425.5); g.lineTo(1280, 436); g.lineTo(1244, 441); g.closePath(); g.fillStyle = p.clF2; g.fill();
    g.beginPath(); g.moveTo(1262, 431); g.lineTo(1280, 426); g.lineTo(1280, 431); g.lineTo(1266, 434); g.closePath(); g.fillStyle = p.clF3; g.fill();
    g.beginPath(); g.moveTo(1238.5, yc(1238.5) + 2); g.lineTo(1239, 434.3); g.lineTo(1259, 431.2); g.lineTo(1280, 425.3);
    g.moveTo(1258.5, yc(1258.5) + 1.8); g.lineTo(1259, 431.2); g.moveTo(1244, 440.8); g.lineTo(1280, 436);
    g.strokeStyle = p.clWall; g.lineWidth = .5; g.stroke();
    // the eroded scarp on the sea side, with gullies
    g.beginPath(); g.moveTo(1211, 442.4); for (let x = 1212; x <= 1231; x += 1.5) g.lineTo(x, yc(x) + .3);
    g.lineTo(1233, 433); g.lineTo(1235.5, 437); g.lineTo(1237, 439.5); g.lineTo(1240, 442.4); g.closePath(); g.fillStyle = p.clScarp; g.fill();
    g.beginPath(); for (let k = 0; k < 7; k++) { const x = 1214 + k * 3 + hash(k + 70) * 1.2, y0 = yc(x) + 1; g.moveTo(x, y0); g.lineTo(x + .9 + hash(k) * .8, 442.2); }
    g.strokeStyle = p.clScarpSh; g.lineWidth = d ? .7 : .9; g.stroke();
    g.fillStyle = p.clWet; g.globalAlpha = .7; g.fillRect(1211, 441.2, 31, 1.3); g.globalAlpha = 1;
    // the grassy top edge, one farmhouse and one tree
    g.beginPath(); g.moveTo(1212, yc(1212) + .2); for (let x = 1214; x <= 1280; x += 2) g.lineTo(x, yc(x) + .2); g.strokeStyle = p.clGrassLit; g.lineWidth = .9; g.stroke();
    g.fillStyle = p.clHouse; g.fillRect(1263, 419.6, 6, 3.4);
    g.fillStyle = p.clRoof; g.beginPath(); g.moveTo(1262.4, 419.8); g.lineTo(1264, 417.6); g.lineTo(1268.3, 417.6); g.lineTo(1269.6, 419.8); g.closePath(); g.fill();
    g.fillStyle = p.clTreeD; g.beginPath(); g.arc(1252, 419.6, 2.4, 0, 6.283); g.fill();
    g.fillStyle = p.clTree; g.beginPath(); g.arc(1252.5, 419, 1.8, 0, 6.283); g.fill();
    g.fillStyle = p.clTreeD; g.fillRect(1251.7, 421.4, .6, 1.6);
  },

  // ---- the cedars (art-spec 1.7): columnar, wind-sculpted, each a mass of foliage tufts from its own seed ----
  // A tuft is [dx, dy, r, u, q]: u its place across the crown (-1 left .. 1 right), q a random. Each tuft is painted as
  // a cluster of three sub-blobs (CU), so the crown reads as clumped scale-leaf sprays, not as circles. Layers: the
  // dark silhouette, the body turned to the light, the lit caps, highlights, deep pockets, bronze flecks, fine sprays.
  tuftLit(p, u) { return u * p.lx + Math.sqrt(Math.max(0, 1 - u * u)) * Math.max(0, p.lf) * .75 + .1; },
  tuftPath(g, cd, ox, oy, rs, mode, p, lo, hi) {
    const T = cd.tufts, U = this.CU, x = cd.x, y = cd.y;
    for (let k = 0; k < T.length; k += 5) {
      const r = T[k + 2], q = T[k + 4];
      if (mode) { const L = this.tuftLit(p, T[k + 3]) + (q - .5) * .4; if (L < lo || L > hi) continue; }
      const o = Math.floor(q * 5) * 9, tx = x + T[k] + ox * r, ty = y + T[k + 1] + oy * r;
      for (let j = 0; j < 9; j += 3) {
        if (mode && U[o + j] * p.lx - U[o + j + 1] * .7 < -.15) continue;      // lit caps: only the sub-blobs facing the light
        const bx = tx + U[o + j] * r, by = ty + U[o + j + 1] * r, rr = U[o + j + 2] * r * rs;
        g.moveTo(bx + rr, by); g.arc(bx, by, rr, 0, 6.283);
      }
    }
  },
  paintCedar(g, p, d, sy, cd) {
    const T = cd.tufts, x = cd.x, y = cd.y, h = cd.h, lx = p.lx;
    // the short trunk of shredded red-brown bark (the hiding cedar has two stems grown together)
    for (let s = 0; s < cd.stems.length; s += 2) {
      const sx = x + cd.stems[s], tw = 1.2 + h * .014, th = h * cd.stems[s + 1];
      g.fillStyle = p.barkD; g.fillRect(sx - tw, y - th, tw * 2, th + .5);
      g.fillStyle = p.bark; g.fillRect(sx - tw * .55, y - th, tw * 1.2, th + .5);
      g.fillStyle = p.barkL; g.fillRect(sx + tw * .25, y - th, tw * .45, th + .5);
      if (d >= 1) { g.beginPath(); for (let k = 0; k < 3; k++) { const xx = sx - tw * .6 + k * tw * .55; g.moveTo(xx, y); g.quadraticCurveTo(xx + .3, y - th * .5, xx + .1, y - th); } g.strokeStyle = p.barkD; g.lineWidth = .3; g.stroke(); }
    }
    // 1. the dark silhouette (with fine sprays breaking its edge up close)
    g.beginPath(); this.cedarCore(g, cd, .78); this.tuftPath(g, cd, 0, 0, 1, 0);
    g.fillStyle = p.cShade; g.fill();
    if (d >= 1) {
      g.beginPath();
      for (let k = 0; k < T.length; k += 5) {
        const u = T[k + 3]; if (Math.abs(u) < .75 && T[k + 1] > -h * .9) continue;
        const r = T[k + 2], bx = x + T[k], by = y + T[k + 1], sd = u < 0 ? -1 : 1;
        for (let j = 0; j < 2; j++) { const a = (hash(k * 1.7 + j * 3.1) - .5) * 1.8 - (T[k + 1] < -h * .9 ? sd * .9 : 0), rr = r * (.2 + .12 * hash(k + j * 5)), ex = bx + sd * r * .95 * Math.cos(a), ey = by + r * .8 * Math.sin(a); g.moveTo(ex + rr, ey); g.arc(ex, ey, rr, 0, 6.283); }
      }
      g.fill();
    }
    // 2. the body: the base green, each cluster shifted toward the light (a dark rim stays on the shaded side)
    g.beginPath(); this.tuftPath(g, cd, lx * .2, -.16, .8, 0); g.fillStyle = p.cBase; g.fill();
    // 3. the lit caps on the sides that face the key light (right side in R1, the front in R2)
    g.beginPath(); this.tuftPath(g, cd, lx * .38 + .02, -.32, .48, 1, p, .6, 9); g.fillStyle = p.cLit; g.fill();
    if (d >= 1) {
      // 4. highlights, 5. deep pockets between the tufts
      g.beginPath();
      for (let k = 0; k < T.length; k += 5) { if (T[k + 4] < .6 || this.tuftLit(p, T[k + 3]) < .74) continue; const r = T[k + 2], bx = x + T[k] + (lx * .5 + .05) * r, by = y + T[k + 1] - .5 * r; g.moveTo(bx + r * .2, by); g.arc(bx, by, r * .2, 0, 6.283); }
      g.fillStyle = p.cLit2; g.fill();
      g.beginPath();
      for (let k = 0; k < T.length; k += 5) { if (T[k + 4] > .2) continue; const r = T[k + 2], bx = x + T[k] - (lx * .45 + .1) * r, by = y + T[k + 1] + .6 * r; g.moveTo(bx + r * .26, by); g.ellipse(bx, by, r * .26, r * .17, 0, 0, 6.283); }
      g.fillStyle = p.cDeep; g.globalAlpha = .55; g.fill(); g.globalAlpha = 1;
    }
    // 6. a few bronze flecks (old scale leaves)
    g.beginPath();
    for (let k = 0; k < T.length; k += 5) { const q = T[k + 4]; if (q < .4 || q > .47) continue; const r = T[k + 2], bx = x + T[k] + r * .3, by = y + T[k + 1] - r * .1, rr = Math.min(1, r * .22); g.moveTo(bx + rr, by); g.arc(bx, by, rr, 0, 6.283); }
    g.fillStyle = p.cFleck; g.fill();
    // 7. fine sprays on the lit side up close
    if (d === 2) {
      g.beginPath();
      for (let k = 0; k < T.length; k += 5) {
        if (this.tuftLit(p, T[k + 3]) < .45) continue;
        const r = T[k + 2];
        for (let j = 0; j < 3; j++) { const a = -2.2 + hash(k * 1.3 + j * 7.1) * 2.4, rr = r * (.35 + .4 * hash(k * .7 + j * 3.3)), bx = x + T[k] + Math.cos(a) * rr, by = y + T[k + 1] + Math.sin(a) * rr; g.moveTo(bx, by); g.quadraticCurveTo(bx + .5, by - .6, bx + 1.1, by - .5); }
      }
      g.strokeStyle = p.cLit2; g.lineWidth = .3; g.globalAlpha = .65; g.stroke(); g.globalAlpha = 1;
    }
    // rim: the moon at night on the side of the crown facing it (x 680); by day the dark foliage takes none
    if (p.night && p.rimA > .01) {
      const sd = x > 680 ? -1 : 1, a0 = sd > 0 ? -1 : Math.PI - .3, a1 = sd > 0 ? .4 : Math.PI + 1.1;
      g.beginPath();
      for (let k = 0; k < T.length; k += 5) {
        const r = T[k + 2], bx = x + T[k], by = y + T[k + 1];
        if (T[k + 3] * sd < .55) continue;
        g.moveTo(bx + Math.cos(a0) * r * .9, by + Math.sin(a0) * r * .9); g.arc(bx, by, r * .9, a0, a1);
      }
      g.strokeStyle = p.rim; g.lineWidth = .55; g.globalAlpha = p.rimA * 1.4; g.stroke(); g.globalAlpha = 1;
    }
  },
  // the inner mass of a cedar (env scaled by f, so the tufts hide its straight edges), and for the hiding cedar its
  // guaranteed cover over x 1132-1168, y 440-458 (inset 3 px; the edge tufts cover the rest)
  cedarCore(g, cd, f) {
    const E = cd.env, x = cd.x, y = cd.y, c = cd.cx;
    g.moveTo(x + c[0] + (E[0] - c[0]) * f, y + E[1]);
    for (let k = 2; k < E.length; k += 2) g.lineTo(x + c[k >> 1 & 63] + (E[k] - c[k >> 1 & 63]) * f, y + E[k + 1]);
    g.closePath();
    if (cd.hide) g.rect(1135, 443, 30, 13);
  },
  // a cedar's cast shadow: its envelope sheared from its foot (k .25 on the back dune)
  cedarShadow(g, p, cd) {
    if (this.live && (cd.x + cd.w < this.vx0 - 8 || cd.x - cd.w - cd.h * p.castL * .8 > this.vx1 + 8)) return;
    g.save();
    if (this.shear(g, p, cd.y, .25)) { g.fillStyle = this.shadowRamp(g, p, cd); g.beginPath(); this.cedarCore(g, cd, .78); this.tuftPath(g, cd, 0, 0, 1, 0); g.fill(); }
    g.restore();
  },
  // the shadow's colour, fading a little toward the tip where its edge softens (made per palette: with the strip's
  // sprite, or memoized while painting live)
  SRP: null, SRO: [],
  shadowRamp(g, p, cd) {
    if (this.live) { if (this.SRP !== p) { this.SRP = p; this.SRO.length = 0; } else if (this.SRO[cd.i]) return this.SRO[cd.i]; }
    const gr = g.createLinearGradient(0, cd.y, 0, cd.y - cd.h);
    gr.addColorStop(0, rgba(p.shCol, 1)); gr.addColorStop(1, rgba(p.shCol, .55));
    if (this.live) this.SRO[cd.i] = gr;
    return gr;
  },

  // ---- the beach (art-spec 1.5): opaque sand from y BEACH + 4 (a 3 px feathered top) to y 545 (R6) ----
  paintBeach(g, p, d) {
    const x0 = this.xr0(4), x1 = this.xr1(4);
    g.fillStyle = this.grads(g, p).beach; g.fillRect(x0, 489, x1 - x0, 56);
    // the sky's sheen on the wet band
    g.beginPath(); for (let k = 0; k < 70; k++) { const x = hash(k * 3.7 + 1) * W; if (x < x0 - 30 || x > x1) continue; const y = 492.5 + hash(k * 1.3) * 5, l = 8 + hash(k + 5) * 26; g.moveTo(x, y); g.lineTo(x + l, y + .3); }
    g.strokeStyle = p.bsSheen; g.lineWidth = 1; g.globalAlpha = .55; g.stroke(); g.globalAlpha = 1;
    // wind ripples
    const RP = this.RP;
    g.beginPath(); for (let k = 0; k < RP.length; k += 3) { const x = RP[k]; if (x < x0 - 20 || x > x1) continue; const y = RP[k + 1], l = RP[k + 2]; g.moveTo(x, y); g.quadraticCurveTo(x + l * .5, y - .8, x + l, y); }
    g.strokeStyle = p.bsDryL; g.lineWidth = .8; g.globalAlpha = .6; g.stroke();
    g.beginPath(); for (let k = 0; k < RP.length; k += 3) { const x = RP[k]; if (x < x0 - 20 || x > x1) continue; const y = RP[k + 1] + .9, l = RP[k + 2]; g.moveTo(x + 1, y); g.quadraticCurveTo(x + l * .5, y - .6, x + l - 1, y); }
    g.strokeStyle = p.bsSh; g.lineWidth = .6; g.globalAlpha = .45; g.stroke(); g.globalAlpha = 1;
    // the wrack line of dried weed at high water, then shells and pebbles
    const WR = this.WR;
    g.beginPath(); for (let k = 0; k < WR.length; k += 3) { const x = WR[k]; if (x < x0 - 6 || x > x1) continue; const y = WR[k + 1], r = WR[k + 2], a = (hash(k) - .5) * .5; g.moveTo(x - r * 1.6, y + a); g.quadraticCurveTo(x, y - .7 - a, x + r * 1.7, y + .2); }
    g.strokeStyle = p.wrack; g.lineWidth = .6; g.globalAlpha = .6; g.stroke();
    g.beginPath(); for (let k = 0; k < WR.length; k += 6) { const x = WR[k] + .5, y = WR[k + 1] + .3, r = .35 + WR[k + 2] * .15; if (x < x0 - 6 || x > x1) continue; g.moveTo(x + r, y); g.arc(x, y, r, 0, 6.283); }
    g.fillStyle = p.wrackL; g.globalAlpha = .7; g.fill(); g.globalAlpha = 1;
    const SD = this.SD;
    for (let pass = 0; pass < 2; pass++) {
      g.beginPath();
      for (let k = 0; k < SD.length; k += 4) { if (SD[k + 3] !== pass) continue; const x = SD[k]; if (x < x0 - 3 || x > x1) continue; const y = SD[k + 1], r = SD[k + 2]; g.moveTo(x + r, y); g.ellipse(x, y, r, r * .6, 0, 0, 6.283); }
      g.fillStyle = pass ? p.pebble : p.shell; g.fill();
    }
    // the long cedar shadows that reach across the sand (art-spec 2.5; R1 up and left, R2 long up the beach)
    if (p.cast > .02) {
      g.save(); g.beginPath(); g.rect(x0, 491, x1 - x0, 54); g.clip();
      g.globalAlpha = p.shA * Math.min(1, p.cast * 1.2);
      for (let i = 0; i < CEDARS.length; i++) this.cedarShadow(g, p, CEDARS[i]);
      g.globalAlpha = 1; g.restore();
    }
  },

  // ---- the back dune (layer 14): ground, sand texture, shrubs, goldenrod, cedar shadows ----
  ridgePath(g, f, y1, x0, x1, step) {
    g.moveTo(x0, y1);
    for (let x = x0; x <= x1; x += step) g.lineTo(x, f(x) + (hash(Math.round(x) * .71) - .5) * 2);
    g.lineTo(x1, f(x1)); g.lineTo(x1, y1); g.closePath();
  },
  paintBackDune(g, p, d) {
    const x0 = this.xr0(8), x1 = this.xr1(8);
    g.beginPath(); this.ridgePath(g, backDuneY, 604, x0, x1, 6); g.fillStyle = this.grads(g, p).bd; g.fill();
    g.save(); g.beginPath(); this.ridgePath(g, backDuneY, 604, x0, x1, 6); g.clip();
    // soft washes, like a painter's second layer
    g.beginPath(); for (let k = 0; k < 40; k++) { const x = hash(k * 2.3 + 50) * W; if (x < x0 - 60 || x > x1 + 60) continue; const y = backDuneY(x) + 14 + hash(k * 1.7) * 60; g.moveTo(x + 40, y); g.ellipse(x, y, 30 + hash(k + 3) * 40, 5 + hash(k + 8) * 6, 0, 0, 6.283); }
    g.fillStyle = p.dnSh; g.globalAlpha = .12; g.fill(); g.globalAlpha = 1;
    // the cedars' cast shadows and contact shadows
    if (p.cast > .02) { g.globalAlpha = p.shA * Math.min(1, p.cast * 1.2); for (let i = 0; i < CEDARS.length; i++) this.cedarShadow(g, p, CEDARS[i]); }
    g.fillStyle = p.shCol; g.globalAlpha = Math.max(.14, p.shA * .7);
    g.beginPath(); for (let i = 0; i < CEDARS.length; i++) { const cd = CEDARS[i]; g.moveTo(cd.x + cd.w * .7, cd.y + .5); g.ellipse(cd.x, cd.y + .5, cd.w * .7, cd.w * .12, 0, 0, 6.283); } g.fill();
    g.globalAlpha = 1;
    // sand hatching (light and dark strokes)
    const HB = this.HB;
    for (let pass = 0; pass < 2; pass++) {
      g.beginPath();
      for (let k = 0; k < HB.length; k += 4) { if (HB[k + 3] !== pass) continue; const x = HB[k]; if (x < x0 - 20 || x > x1) continue; const y = backDuneY(x) + HB[k + 1], l = HB[k + 2]; g.moveTo(x, y); g.quadraticCurveTo(x + l * .5, y - 2.5, x + l, y - .8); }
      g.strokeStyle = pass ? p.dnHD : p.dnHL; g.lineWidth = 1.1; g.globalAlpha = pass ? .4 : .5; g.stroke();
    }
    g.globalAlpha = 1;
    g.restore();
    // the sunlit crest
    g.beginPath(); for (let x = x0; x <= x1; x += 6) { const y = backDuneY(x) + (hash(Math.round(x) * .71) - .5) * 2 + .6; x === x0 ? g.moveTo(x, y) : g.lineTo(x, y); }
    g.strokeStyle = p.dnTop; g.lineWidth = 1.4; g.globalAlpha = .8; g.stroke(); g.globalAlpha = 1;
    // dry beachgrass tufts on the dune face; shrubs: bayberry (grey-green, waxy grey berries) and beach plum (dusky
    // purple fruit); goldenrod clumps
    this.tufts(g, p, d, this.DTB, 1, p.gb3, p.gb5, p.seedD);
    this.shrubs(g, p, d, this.SHB);
    this.golds(g, p, d, this.GCB, 0, 0, this.live);
    // a bleached driftwood log
    g.fillStyle = p.dnHL; g.beginPath(); g.moveTo(612, 532); g.quadraticCurveTo(640, 528.6, 668, 531.4); g.lineTo(667, 533.4); g.quadraticCurveTo(640, 531, 613, 534); g.closePath(); g.fill();
    g.strokeStyle = p.dnHD; g.lineWidth = .5; g.beginPath(); g.moveTo(614, 533.6); g.quadraticCurveTo(640, 531.2, 666, 533.2); g.stroke();
  },
  // the shrubs, batched by layer across all of them (8 fills): SH = [x, y, w, h, kind]; kind > .62 is beach plum.
  // Each is a low rounded mound: a dome with lumps along its crown, its body turned to the light, lit lumps up top.
  shrubs(g, p, d, SH) {
    const x0 = this.xr0(30), x1 = this.xr1(30), lx = p.lx;
    for (let L = 0; L < 8; L++) {
      const plum = L % 2 === 1, layer = L >> 1;
      g.beginPath();
      for (let k = 0; k < SH.length; k += 5) {
        const x = SH[k]; if (x < x0 || x > x1 || (SH[k + 4] > .62) !== plum) continue;
        const y = SH[k + 1], w = SH[k + 2], h = SH[k + 3];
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
      g.fillStyle = layer === 0 ? (plum ? p.plumD : p.bayD) : layer === 1 ? (plum ? p.plum : p.bay) : layer === 2 ? (plum ? p.plumBloom : p.bayLit) : (plum ? p.plumFruit : p.bayBerry);
      g.globalAlpha = layer === 2 ? (plum ? .5 : .9) : 1; g.fill();
    }
    g.globalAlpha = 1;
  },
  // goldenrod clumps, batched (3 calls): L = [x, y, h]; amp > 0 sways them with the wind (live); cull to the view
  golds(g, p, d, L, t, amp, cull) {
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
      if (pass === 0) { g.strokeStyle = p.goldStem; g.lineWidth = d === 2 ? .45 : .6; g.stroke(); }
      else { g.fillStyle = pass === 2 ? p.goldLit : p.goldSh; g.fill(); }
    }
  },

  // ---- the front dune (layer 17; R6: only to HW_Y): ground, texture, the lane posts ----
  paintFrontDune(g, p, d) {
    const x0 = this.xr0(8), x1 = this.xr1(8);
    g.beginPath(); this.ridgePath(g, frontDuneY, HW_Y, x0, x1, 6); g.fillStyle = this.grads(g, p).fd; g.fill();
    g.save(); g.beginPath(); this.ridgePath(g, frontDuneY, HW_Y, x0, x1, 6); g.clip();
    g.beginPath(); for (let k = 0; k < 30; k++) { const x = hash(k * 3.1 + 90) * W; if (x < x0 - 60 || x > x1 + 60) continue; const y = frontDuneY(x) + 10 + hash(k * 2.2) * 30; g.moveTo(x + 40, y); g.ellipse(x, y, 34 + hash(k + 1) * 40, 4 + hash(k + 6) * 5, 0, 0, 6.283); }
    g.fillStyle = p.fdSh; g.globalAlpha = .14; g.fill(); g.globalAlpha = 1;
    const HF = this.HF;
    for (let pass = 0; pass < 2; pass++) {
      g.beginPath();
      for (let k = 0; k < HF.length; k += 4) { if (HF[k + 3] !== pass) continue; const x = HF[k]; if (x < x0 - 20 || x > x1) continue; const y = frontDuneY(x) + HF[k + 1], l = HF[k + 2]; g.moveTo(x, y); g.quadraticCurveTo(x + l * .5, y - 3, x + l, y - 1); }
      g.strokeStyle = pass ? p.fdDeep : p.dnHL; g.lineWidth = 1.3; g.globalAlpha = pass ? .35 : .45; g.stroke();
    }
    g.globalAlpha = 1;
    this.tufts(g, p, d, this.DTF, 1, p.gb2, p.gb4, p.seedD);
    // the lane posts' shadows (weathered cedar stakes)
    if (p.cast > .02) {
      g.fillStyle = p.shCol; g.globalAlpha = p.shA * Math.min(1, p.cast * 1.2);
      for (let i = 0; i < 3; i++) { const x = LANES[i] + 70, y = frontDuneY(x) + 8; g.save(); if (this.shear(g, p, y, .45)) { g.beginPath(); g.rect(x - 1.6, y - 22, 3.2, 22); g.fill(); } g.restore(); }
      g.globalAlpha = 1;
    }
    g.restore();
    g.beginPath(); for (let x = x0; x <= x1; x += 6) { const y = frontDuneY(x) + (hash(Math.round(x) * .71) - .5) * 2 + .7; x === x0 ? g.moveTo(x, y) : g.lineTo(x, y); }
    g.strokeStyle = p.fdTop; g.lineWidth = 1.5; g.globalAlpha = .75; g.stroke(); g.globalAlpha = 1;
    // the lane posts: weathered cedar stakes #7A6A55, lit side, cut top
    for (let i = 0; i < 3; i++) {
      const x = LANES[i] + 70, y = frontDuneY(x) + 8;
      g.fillStyle = p.post; g.fillRect(x - 1.6, y - 22, 3.2, 22);
      g.fillStyle = p.postL; g.fillRect(x + .3, y - 22, 1.3, 22);
      g.fillStyle = p.postD; g.fillRect(x - 1.6, y - 22, .7, 22);
      g.fillStyle = p.postL; g.beginPath(); g.moveTo(x - 1.6, y - 22); g.lineTo(x + 1.6, y - 22.9); g.lineTo(x + 1.6, y - 22); g.closePath(); g.fill();
      if (d >= 1) { g.beginPath(); g.moveTo(x - .4, y - 20); g.lineTo(x - .2, y - 3); g.moveTo(x + .9, y - 18); g.lineTo(x + 1, y - 9); g.strokeStyle = p.postD; g.lineWidth = .3; g.stroke(); }
    }
  },

  // ---- live: the bar surf, the swash, beachgrass, goldenrod, the monarch ----
  drawBar(c, t, p) {
    // three broken lines of surf on the bar at the harbor mouth (x 1195-1280), crests advancing and fading (10.5 s)
    for (let row = 0; row < 3; row++) {
      const ph = ((t / 10.5 + row / 3) % 1), y = 439.5 + row * 2.1 + ph * 1.2, a = Math.sin(ph * Math.PI);
      if (a < .05) continue;
      c.beginPath();
      for (let k = 0; k < 6; k++) {
        const x = 1196 + k * 14.5 + hash(row * 13 + k) * 6 + ph * 2, l = 5 + hash(row * 7 + k * 3) * 8;
        if (x > 1279) continue;
        c.moveTo(x, y + .9); c.lineTo(x + l, y + .9); c.lineTo(x + l - 1, y + 2.1); c.lineTo(x + 1, y + 2.1); c.closePath();
      }
      c.fillStyle = p.barFace; c.globalAlpha = a * .7; c.fill();
      c.beginPath();
      for (let k = 0; k < 6; k++) {
        const x = 1196 + k * 14.5 + hash(row * 13 + k) * 6 + ph * 2, l = 5 + hash(row * 7 + k * 3) * 8;
        if (x > 1279) continue;
        c.moveTo(x, y + .9); c.quadraticCurveTo(x + l * .5, y - .3, x + l, y + .9); c.lineTo(x + l - 1.2, y + 1.3); c.quadraticCurveTo(x + l * .5, y + .5, x + 1.2, y + 1.3); c.closePath();
      }
      c.fillStyle = p.barCrest; c.globalAlpha = a * .9; c.fill();
    }
    // the point's waterline lace
    const YN = this.YN, sh = Math.sin(t * .6) * .4;
    c.beginPath();
    for (let x = 1020; x <= 1280; x += 5) { const y = YN[x - 1000] + .6 + sh + Math.sin(x * .09 + t * 1.3) * .35; x === 1020 ? c.moveTo(x, y) : c.lineTo(x, y); }
    c.strokeStyle = p.foam; c.lineWidth = .7; c.globalAlpha = .7; c.stroke(); c.globalAlpha = 1;
  },
  drawSwash(c, t, p, x0, x1) {
    // the swash line runs up to y 490 and back to 480 on a 10.5 s cycle (art-spec 1.5, 3.8): wet glossy sand behind the
    // retreating water down to the opaque sand at BEACH + 4, and a lace of foam on the leading edge
    const ed = 485 - 5 * Math.cos(t * 2 * Math.PI / 10.5), xe = x1 + 16;
    c.beginPath(); c.moveTo(x0, 492.5);
    for (let x = x0; x <= xe; x += 16) c.lineTo(x, ed + Math.sin(x * .021 + t * 1.2) * 1.3 + Math.sin(x * .053 - t * .7) * .7);
    c.lineTo(xe, 492.5); c.closePath();
    c.fillStyle = p.bsWet; c.globalAlpha = .85; c.fill();
    c.beginPath();
    for (let x = x0; x <= xe; x += 16) { const y = ed + Math.sin(x * .021 + t * 1.2) * 1.3 + Math.sin(x * .053 - t * .7) * .7; x === x0 ? c.moveTo(x, y) : c.lineTo(x, y); }
    c.strokeStyle = p.foam; c.lineWidth = 1.5; c.globalAlpha = .85; c.stroke();
    c.beginPath();
    for (let x = x0; x <= xe; x += 16) { const y = ed - 2.4 + Math.sin(x * .03 + t * 1.5) * 1.1; x === x0 ? c.moveTo(x, y) : c.lineTo(x, y); }
    c.lineWidth = .8; c.globalAlpha = .4; c.stroke(); c.globalAlpha = 1;
  },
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
    // a monarch working the goldenrod by day (bible 9.1)
    const x = 506 + Math.sin(t * .7) * 16 + Math.sin(t * 1.9) * 5, y = frontDuneY(506) - 30 + Math.sin(t * 1.3) * 6, f = .25 + Math.abs(Math.sin(t * 13)) * .75;
    c.beginPath(); c.ellipse(x - 1.4 * f, y, 1.6 * f, 1.2, -.4, 0, 6.283); c.ellipse(x + 1.4 * f, y, 1.6 * f, 1.2, .4, 0, 6.283);
    c.fillStyle = p.monarch; c.fill();
    c.beginPath(); c.moveTo(x, y - 1); c.lineTo(x, y + 1.2); c.strokeStyle = p.monarchD; c.lineWidth = .6; c.stroke();
  },
};

// ---- the element sprites (world rects; contracts.md B.7) ----
LandArt.EP = LandArt.el('point', 1000, 404, 280, 62, 'paintPoint');
LandArt.ET = LandArt.el('tower', 1164, 362, 48, 94, 'paintTower');
LandArt.EH = LandArt.el('house', 1074, 380, 78, 76, 'paintHouse');
LandArt.EY = LandArt.el('yard', 1024, 422, 62, 34, 'paintYard');
LandArt.EB = LandArt.el('beach', 0, 488, 1280, 57, 'paintBeach', null, true);
LandArt.EBD = LandArt.el('backdune', 0, 496, 1280, 108, 'paintBackDune', null, true);
LandArt.EFD = LandArt.el('frontdune', 0, 556, 1280, 54, 'paintFrontDune', null, true);
LandArt.EC = CEDARS.map(cd => LandArt.el('cedar' + cd.i, cd.x - cd.w - 8, cd.y - cd.h - 4, cd.w * 2 + 16, cd.h + 8, 'paintCedar', cd));

// ---- deterministic geometry, made once at load from Art.rng and hash (no Math.random; contracts.md A.3) ----
(function (A) {
  let r = Art.rng(1811);
  // tower courses (2.6-3.2 px) and the joints of each course on each face
  const tc = []; for (let y = 452; y > 389.2; y -= 2.6 + r() * .6) tc.push(y); tc.push(388);
  A.TC = Float32Array.from(tc);
  const J = [], JI = [];
  for (let i = 0; i < tc.length - 1; i++) for (let f = 0; f < 3; f++) {
    const yb = tc[i], wd = A.ex(f + 1, yb) - A.ex(f, yb); JI.push(J.length, 0);
    for (let x = -(r() * 3.5) - (i % 2) * 2.2 + 4.6 + r() * 3.6; x < wd - 1.4; x += 4.6 + r() * 3.6) if (x > 1.2) J.push(x / wd);
    JI[JI.length - 1] = J.length - JI[JI.length - 2];
  }
  A.TJ = Float32Array.from(J); A.TJI = Int16Array.from(JI);
  // shingles on the walls (courses of 1.3 px) and the roof (1.25 px)
  const sw = [], swi = [];
  for (let row = 0; row < 17; row++) { swi.push(sw.length); for (let x = 1082.4 - r() * 1.8; x < 1141.6; x += 1.8 + r() * 1.6) sw.push(Math.max(1082.4, x)); sw.push(1141.6); }
  swi.push(sw.length); A.SHW = Float32Array.from(sw); A.SHWI = Int16Array.from(swi);
  const sr = [], sri = [];
  for (let row = 0; row < 21; row++) { sri.push(sr.length); for (let x = 1079.3 - r() * 2.2; x < 1144.7; x += 2.2 + r() * 1.7) sr.push(Math.max(1079.3, x)); sr.push(1144.7); }
  sri.push(sr.length); A.SHR = Float32Array.from(sr); A.SHRI = Int16Array.from(sri);
  // the point's edges: far edge yF, top of the bank yB, waterline yN (art-spec 1.1, 1.5: x 1020-1280, y 446-458)
  const ss = (a, b, x) => { const u = clamp((x - a) / (b - a), 0, 1); return u * u * (3 - 2 * u); };
  A.YF = new Float32Array(281); A.YB = new Float32Array(281); A.YN = new Float32Array(281);
  for (let i = 0; i <= 280; i++) {
    const x = 1000 + i;
    let f = 458 - 5.5 * ss(1016, 1030, x) - 4.6 * ss(1030, 1085, x) - .8 * ss(1085, 1160, x) - 1 * ss(1160, 1212, x) + .8 * ss(1212, 1280, x);
    f += Math.sin(x * .31) * .3 + Math.sin(x * .73 + 1) * .2;
    const n = 458 + Math.sin(x * .045 + .5) * .5 + Math.sin(x * .13) * .3;
    let b = 458 - 1.8 * ss(1016, 1030, x) - .9 * ss(1030, 1110, x) - 1.6 * ss(1110, 1188, x) + .9 * ss(1188, 1280, x) + Math.sin(x * .2) * .25;
    A.YF[i] = Math.min(f, n - .2); A.YN[i] = n; A.YB[i] = clamp(b, A.YF[i] + .5, n);
  }
  // cobbles along the waterline [x, y, r, kind]
  const cb = []; r = Art.rng(4); for (let x = 1019; x < 1280; x += .9 + r() * 1.2) { const n = A.YN[Math.round(x) - 1000]; cb.push(x, n - .4 - r() * 2.4, .35 + r() * .55, Math.floor(r() * 3)); }
  A.CB = Float32Array.from(cb);
  // boulders at the waterline [x, y, r]
  A.BD = Float32Array.from([1066, 458.4, 3.2, 1093, 458.8, 2.4, 1128, 458.6, 4.4, 1159, 459, 3.1, 1216, 458.4, 8.6, 1238, 459.2, 4.2, 1262, 458.6, 6.2, 1274, 459.4, 2.6]);
  // beachgrass tufts on the point [x, y, h, n]
  const pt = []; r = Art.rng(9);
  for (let k = 0; k < 46; k++) { const x = 1020 + r() * 258; if (x > 1166 && x < 1210) continue; const f = A.YF[Math.round(x) - 1000], b = A.YB[Math.round(x) - 1000]; pt.push(x, f + .6 + r() * Math.max(.5, b - f - .6), 5 + r() * 4, 3 + Math.floor(r() * 3)); }
  A.PT = Float32Array.from(pt);
  // the two cloths on the washing line: [xa, xb, ya, yb, height] with ya, yb on the line's sag
  const lineY = x => { const s = (x - 1044) / 22; return (1 - s) * (1 - s) * 440.3 + 2 * (1 - s) * s * 442 + s * s * 440.1; };
  A.CL = Float32Array.from([1047.2, 1052.6, lineY(1047.2), lineY(1052.6), 5.4, 1057.4, 1063.4, lineY(1057.4), lineY(1063.4), 4.4]);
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
  A.GB = blades(52, 230, backDuneY, 2, 6, 11, 8);
  // goldenrod clumps on the front dune [x, h]
  const gcf = [72, 24, 186, 20, 418, 26, 506, 22, 772, 24, 846, 19, 1086, 25, 1214, 21];
  A.GCF = new Float32Array(gcf.length / 2 * 3);
  for (let k = 0; k < gcf.length / 2; k++) { A.GCF[k * 3] = gcf[k * 2]; A.GCF[k * 3 + 1] = frontDuneY(gcf[k * 2]) + 5; A.GCF[k * 3 + 2] = gcf[k * 2 + 1]; }
  // the sub-blob clusters of a tuft: 5 sets of 3 circles [ox, oy, rr] in units of the tuft radius
  r = Art.rng(77); const cu = [];
  for (let k = 0; k < 5; k++) for (let j = 0; j < 3; j++) { const a = j * 2.1 + r() * 1.2 + k, dd = j ? .35 + r() * .2 : r() * .12; cu.push(Math.cos(a) * dd, Math.sin(a) * dd * .85 - (j ? .05 : 0), j ? .5 + r() * .16 : .66 + r() * .1); }
  A.CU = Float32Array.from(cu);
  // each cedar: its crown envelope (env, with the centre line cx), its tufts, its stems
  for (const cd of CEDARS) {
    const rr = Art.rng(100 + cd.i * 17), h = cd.h, w = cd.w, ph1 = rr() * 6, ph2 = rr() * 6, b0 = .1 + rr() * .04;
    const lean = (cd.hide ? 0 : w * (.15 + rr() * .2));
    let half, ctr, top, bot;
    if (cd.hide) {
      // the hiding cedar: an old two-leader tree, blunt-crowned; foliage x 1122-1178, y 428-526; its right edge stays
      // left of x 1170 above y 455 so the tower's door still shows beside it
      top = GEO.HIDE_CEDAR.y0; bot = GEO.HIDE_CEDAR.y1;
      const HW = [[428, 1146, 1154], [430, 1139, 1158], [433, 1133, 1163], [437, 1130, 1167], [441, 1129, 1168.6], [455, 1128, 1168.6], [462, 1125, 1172],
        [476, 1122, 1177], [500, 1123, 1178], [518, 1126, 1175], [526, 1131, 1169]];
      const at = yy => { let i = 0; while (i < HW.length - 2 && HW[i + 1][0] < yy) i++; const A0 = HW[i], A1 = HW[i + 1], f = clamp((yy - A0[0]) / (A1[0] - A0[0]), 0, 1); return [lerp(A0[1], A1[1], f), lerp(A0[2], A1[2], f)]; };
      half = (yy, side) => { const e = at(yy); return side < 0 ? cd.x - e[0] : e[1] - cd.x; };
      ctr = () => 0;
    } else {
      top = cd.y - h; bot = cd.y - b0 * h;
      const prof = t => t < .2 ? .8 + .2 * t / .2 : Math.pow(Math.max(0, (1 - t) / .8), .62);
      half = (yy, side) => { const t = clamp((bot - yy) / (bot - top), 0, 1); return w * prof(t) * (side < 0 ? .8 : 1.04) * (1 + .1 * Math.sin(t * 11 + ph1) + .06 * Math.sin(t * 27 + ph2)); };
      ctr = yy => { const t = clamp((bot - yy) / (bot - top), 0, 1); return lean * t * t; };
    }
    const env = [], cx = [];
    for (let k = 0; k <= 16; k++) { const yy = top + (bot - top) * Math.pow(k / 16, 1.15); env.push(ctr(yy) - half(yy, -1), yy - cd.y); cx.push(ctr(yy)); }
    for (let k = 16; k >= 0; k--) { const yy = top + (bot - top) * Math.pow(k / 16, 1.15); env.push(ctr(yy) + half(yy, 1), yy - cd.y); cx.push(ctr(yy)); }
    // tufts in rows from the crown down: smaller near the top, bigger and looser toward the base
    const tf = []; let yy = top + 1.6;
    while (yy < bot + 1) {
      const t = clamp((bot - yy) / (bot - top), 0, 1), rad = (cd.hide ? 3.1 + 2.4 * (1 - t) : (1.9 + 3.4 * (1 - t)) * Math.max(.8, h / 95)) * (.9 + rr() * .2);
      const xl = ctr(yy) - half(yy, -1), xr = ctr(yy) + half(yy, 1), wd = xr - xl;
      if (wd > .6) {
        const n = Math.max(1, Math.round(wd / (rad * 1.3)));
        for (let j = 0; j < n; j++) {
          const f = n === 1 ? .5 : j / (n - 1), edge = j === 0 || j === n - 1;
          let dx = xl + rad * .55 + f * Math.max(0, wd - rad * 1.1) + (edge ? 0 : (rr() - .5) * rad * .6);
          const dy = yy - cd.y + (rr() - .5) * rad * .5, r0 = rad * (edge ? .82 + rr() * .2 : .9 + rr() * .25);
          if (cd.hide && cd.y + dy < 455 && cd.x + dx + r0 * .9 > 1170) dx = 1170 - r0 * .9 - cd.x;
          tf.push(dx, dy, r0, clamp((dx - ctr(yy)) / Math.max(1, wd / 2), -1, 1), rr());
        }
      }
      yy += rad * (cd.hide ? .95 : 1.05);
    }
    cd.tufts = Float32Array.from(tf); cd.env = Float32Array.from(env); cd.cx = Float32Array.from(cx);
    cd.stems = cd.hide ? [-6, (cd.y - bot) / h + .03, 7, (cd.y - bot) / h + .06] : [lean * .02, b0 + .03];
  }
})(LandArt);

// ---- the contracted draw functions (contracts.md B.3) ----

// Cedar Point land, First Cliff, the bar surf, boulders and the cast shadows of the tower and house (layer 7a).
function drawPoint(c, P, t) {
  const z = LandArt.view();
  LandArt.put(c, LandArt.EP, z);
  if (LandArt.vis(1190, 436, 1280, 462)) LandArt.drawBar(c, t, LandArt.palMix(S.mix));
}

// The tower and its lantern, lit only from lamp = S.lamp (layer 7b; N8, art-spec 1.2-1.3): five small whale-oil flames
// and a faint static halo; never a beam, a flash, a rotation or a red light, and never from S.mix.
function drawLighthouse(c, P, t, lamp = S.lamp) {
  const z = LandArt.view();
  LandArt.put(c, LandArt.ET, z, z > 2.7 ? LandArt.sunY(366.5, 452) : 0);
  if (!lamp || !(lamp.flames > 0 || lamp.halo > 0) || !LandArt.vis(1150, 340, 1226, 420)) return;
  const halo = clamp(lamp.halo || 0, 0, 1), fl = clamp(lamp.flames || 0, 0, 5), fy = 379.55;
  // the panes take a warm wash, then the flames, then the bars over them
  if (halo > 0) { c.fillStyle = '#6b4a2a'; c.globalAlpha = .5 * halo; c.fillRect(1179.5, 373.5, 17, 11); c.globalAlpha = 1; }
  if (fl > 0) {
    for (let pass = 0; pass < 2; pass++) {
      c.beginPath();
      for (let i = 0; i < 5; i++) {
        const k = clamp(fl - i, 0, 1); if (k <= 0) continue;
        const f = 1 + .1 * Math.sin(t * (6.3 + i * .67) * 6.283 + i * 1.9), x = 1185 + i * 1.5, s = k * f * (pass ? .58 : 1), y = fy + (pass ? .35 : 0) + (1 - k) * .7;
        c.moveTo(x + .6 * s, y); c.ellipse(x, y, .6 * s, 1.3 * s, 0, 0, 6.283);
      }
      c.fillStyle = pass ? '#ffc861' : '#f59e3b'; c.fill();
    }
  }
  LandArt.bars(c, null, z > 2.7 ? 2 : z >= 2 ? 1 : 0);
  if (halo > 0) {
    const big = z > 1.25 ? 1 : 0, n = 52 * deviceScale() * (big ? 2 : 1);
    c.globalAlpha = halo; c.drawImage(Art.cache.get('land:halo', big, n, n, LandArt.haloSprite, LandArt.OS), 1162, fy - 26, 52, 52); c.globalAlpha = 1;
  }
}
// the halo sprite: rgba(255,200,97,.22) at the flames falling to nothing at radius 26 (art-spec 1.3)
LandArt.haloSprite = (g, w, h) => {
  const gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
  gr.addColorStop(0, 'rgba(255,200,97,.22)'); gr.addColorStop(.3, 'rgba(255,200,97,.13)'); gr.addColorStop(.65, 'rgba(255,200,97,.045)'); gr.addColorStop(1, 'rgba(255,200,97,0)');
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
};
// a puff of wood smoke for light state key
LandArt.puffSprite = (g, w, h, key) => {
  const p = LandArt.pal(key), gr = g.createRadialGradient(w / 2, h / 2, 0, w / 2, h / 2, w / 2);
  gr.addColorStop(0, rgba(p.smoke, .9)); gr.addColorStop(.55, rgba(p.smoke, .5)); gr.addColorStop(1, rgba(p.smoke, 0));
  g.fillStyle = gr; g.fillRect(0, 0, w, h);
};

// The keeper's house and yard from h = S.house (layer 7c): smoke 0..1 from the chimney, drifting right with the wind;
// windows 0..1 lamplight; door 0 shut .. 1 open; extras: the yard (well sweep, woodpile, washing line, oil vault).
function drawHouse(c, P, t, h = S.house) {
  const z = LandArt.view(), live = z > 2.7, p = LandArt.palMix(S.mix), d = live ? 2 : z >= 2 ? 1 : 0;
  if (h.extras) LandArt.put(c, LandArt.EY, z);
  LandArt.put(c, LandArt.EH, z, live ? LandArt.sunY(385, 452) : 0);
  if (h.windows > 0) {
    c.fillStyle = '#ffc861'; c.globalAlpha = .6 * clamp(h.windows, 0, 1); c.beginPath();
    for (let i = 0; i < 4; i++) c.rect(LandArt.WINX[i] - 3.15, 431.75, 6.3, 11.5);
    c.fill(); c.globalAlpha = 1;
    LandArt.muntins(c, d, '#3a2a1e', .85);
  }
  if (h.door > 0) {
    // the door swings in: the warm dark interior, lit by the lamp within when the windows are
    const k = clamp(h.door, 0, 1);
    c.fillStyle = '#3a2a1e'; c.fillRect(1108.5, 436.6, 7, 15.4);
    if (h.windows > 0) { c.fillStyle = '#6b4a2a'; c.globalAlpha = .55 * clamp(h.windows, 0, 1); c.fillRect(1109.6, 437.2, 5.6, 14.6); c.globalAlpha = 1; }
    c.fillStyle = p.plank; c.fillRect(1108.5, 436.6, 7 * (1 - k * .8), 15.4);
    c.fillStyle = p.plankLine; c.fillRect(1108.5 + 7 * (1 - k * .8) - .4, 436.6, .4, 15.4);
  }
  if (h.extras && LandArt.vis(1040, 436, 1070, 452)) {
    // two cloths pegged on the line, their free edges blowing right with the north wind
    const wd = (S.wind ? S.wind.x : 1) * (.7 + (S.wind ? S.wind.speed : .4)), C = LandArt.CL;
    c.beginPath();
    for (let k = 0; k < 2; k++) {
      const xa = C[k * 5], xb = C[k * 5 + 1], ya = C[k * 5 + 2], yb = C[k * 5 + 3], hh = C[k * 5 + 4], fl = (Math.sin(t * (3.1 + k * .9) + k * 2) * .5 + .8) * wd, wv = Math.sin(t * 4.3 + k) * .35;
      c.moveTo(xa, ya); c.lineTo(xb, yb); c.lineTo(xb + fl * 1.5, yb + hh - .4 + wv); c.quadraticCurveTo((xa + xb) / 2 + fl * 1.3, ya + hh + .5 - wv, xa + fl * 1.1, ya + hh);
      c.closePath();
    }
    c.fillStyle = p.linen; c.fill();
    if (d >= 1) {
      c.beginPath();
      for (let k = 0; k < 2; k++) { const xa = C[k * 5], xb = C[k * 5 + 1], ya = C[k * 5 + 2], hh = C[k * 5 + 4], fl = (Math.sin(t * (3.1 + k * .9) + k * 2) * .5 + .8) * wd, xm = xa * .45 + xb * .55; c.moveTo(xm, ya + .3); c.quadraticCurveTo(xm + fl * .5, ya + hh * .5, xm + fl * 1.25, ya + hh - .1); }
      c.strokeStyle = p.linenSh; c.lineWidth = .35; c.stroke();
    }
  }
  if (h.smoke > 0 && LandArt.vis(1100, 330, 1170, 392)) {
    const sp = Art.cache.get('land:puff', Math.round(clamp(S.mix, 0, 3)), 32, 32, LandArt.puffSprite, LandArt.OS);
    const wx = S.wind ? S.wind.x : 1, ws = S.wind ? S.wind.speed : .4;
    for (let k = 0; k < 7; k++) {
      const a = (t * .11 + k / 7) % 1, r = 1.8 + a * 7.5, x = 1112 + a * 30 * wx * (.5 + ws) + Math.sin(t * .9 + k * 2.3) * 1.2 * a, y = 384.5 - a * 32;
      c.globalAlpha = clamp(h.smoke, 0, 1) * .8 * (1 - a) * Math.min(1, a * 7);
      c.drawImage(sp, x - r, y - r, r * 2, r * 2);
    }
    c.globalAlpha = 1;
  }
}

// The beach sand (layer 11; R6: only to y 545) and the swash at its edge.
function drawShore(c, P, t) {
  const z = LandArt.view();
  LandArt.put(c, LandArt.EB, z);
  if (LandArt.vis(0, 478, W, 494)) LandArt.drawSwash(c, t, LandArt.palMix(S.mix), Math.max(0, Math.floor(LandArt.vx0 / 16) * 16), Math.min(W, LandArt.vx1));
}

// between(c, P, t): render's militia layer (14m). It is called between the cedar rows, so the ghosts stand among the
// cedars (art-spec 4.8), and always before the hiding cedar; this function never draws the militia itself.
function drawBackDune(c, P, t, between = null) {
  const z = LandArt.view(), p = LandArt.palMix(S.mix);
  LandArt.put(c, LandArt.EBD, z);
  for (let pass = 0; pass < 2; pass++) {
    if (pass === 1 && between) between(c, P, t);
    for (let i = 0; i < CEDARS.length; i++) {
      const cd = CEDARS[i]; if (cd.front !== (pass === 1)) continue;
      const e = LandArt.EC[i]; if (!LandArt.vis(e.x - 4, e.y, e.x + e.w + 4, e.y + e.h)) continue;
      // a gentle sway: the crown leans with the north wind (screen right) and breathes a little
      const k = -(Math.sin(t * .7 + cd.x * .013) * .011 + Math.sin(t * 1.9 + cd.x) * .003 + .004);
      c.save(); c.translate(0, cd.y); c.transform(1, 0, k, 1, 0, 0); c.translate(0, -cd.y);
      LandArt.put(c, e, z); c.restore();
    }
  }
  if (LandArt.vis(0, 480, W, 560)) LandArt.drawGrass(c, t, p, LandArt.GB, z > 2.7 ? .7 : 1, 2.2);
}

// The front dune (layer 17; R6: only to HW_Y), the beachgrass in six colour buckets, goldenrod, the lane posts.
function drawFrontDune(c, P, t) {
  const z = LandArt.view(), live = z > 2.7, p = LandArt.palMix(S.mix);
  LandArt.put(c, LandArt.EFD, z);
  if (!LandArt.vis(0, 520, W, HW_Y)) return;
  LandArt.golds(c, p, live ? 2 : 0, LandArt.GCF, t, 1.6, true);
  LandArt.drawGrass(c, t, p, LandArt.GF, live ? .9 : 1.35, 4);
  if (S.mix < 1.6 && LandArt.vis(470, 540, 540, 590)) LandArt.drawMonarch(c, t, p);
}
