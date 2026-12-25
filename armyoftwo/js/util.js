'use strict';
/* The Army of Two: shared helpers: math, colors, the Art toolkit and its cache, storage. Owner: W5 (render pipeline).
   Everything here is a contract (aot/contracts.md B.7); keep the signatures. */
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const rand = (a, b) => a + Math.random() * (b - a);
function hash(n) { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); }

/* Colors without garbage (controls-perf R4). Every helper below returns exactly what it returned before the memo:
   - hexToRgb parses each '#rrggbb' once; the array it returns is shared, so never mutate it.
   - mix(a, b, t) computes its channels as always and looks the '#rrggbb' string up by the resulting color (a 24-bit
     integer key), so a continuously changing t (palette eases, flicker) allocates only for colors not seen before, and
     a hit allocates nothing.
   - rgba(h, a) remembers its string per color and alpha. Alpha is quantized to 1/255: a canvas stores color alpha
     in 8 bits (measured: any alpha a and round(255 a) / 255 paint identical pixels), so this is exact. It is finer than
     the 1/64 contracts.md B.7 names (a REQUEST to the contract records why).
   The memos are bounded (every insert counts): past their caps they are emptied and refill with the colors in use. */
const COLOR_CACHE = {rgb: new Map(), mix: new Map(), rgba: new Map(), hex2: [], nMix: 0, nRgba: 0, clears: 0, MAX_RGB: 4096, MAX_MIX: 16384, MAX_RGBA: 20000};
for (let i = 0; i < 256; i++) COLOR_CACHE.hex2.push((i < 16 ? '0' : '') + i.toString(16));
function hexToRgb(h) {
  const M = COLOR_CACHE.rgb; let v = M.get(h);
  if (v === undefined) {
    const n = parseInt(h.slice(1), 16); v = [(n >> 16) & 255, (n >> 8) & 255, n & 255];
    if (M.size >= COLOR_CACHE.MAX_RGB) { M.clear(); COLOR_CACHE.clears++; }
    M.set(h, v);
  }
  return v;
}
function mix(a, b, t) {
  const A = hexToRgb(a), B = hexToRgb(b);
  const r = Math.round(A[0] + (B[0] - A[0]) * t), g = Math.round(A[1] + (B[1] - A[1]) * t), bl = Math.round(A[2] + (B[2] - A[2]) * t);
  if (r >= 0 && r <= 255 && g >= 0 && g <= 255 && bl >= 0 && bl <= 255) {   // NaN fails every test
    const C = COLOR_CACHE, key = (r << 16) | (g << 8) | bl;
    let s = C.mix.get(key);
    if (s === undefined) {
      if (C.nMix >= C.MAX_MIX) { C.mix.clear(); C.nMix = 0; C.clears++; }
      const X = C.hex2; s = '#' + X[r] + X[g] + X[bl]; C.mix.set(key, s); C.nMix++;
    }
    return s;
  }
  return '#' + [r, g, bl].map(v => v.toString(16).padStart(2, '0')).join('');   // out of range or NaN: as it always was
}
function rgba(h, a) {
  const q = Math.round(a * 255);
  if (!(q >= -1e9 && q <= 1e9)) { const [r, g, b] = hexToRgb(h); return `rgba(${r},${g},${b},${a})`; }   // NaN or infinite: unmemoized
  const C = COLOR_CACHE, k = q < 0 ? 0 : q > 255 ? 255 : q;   // the canvas clamps alpha to 0..1 anyway
  let row = C.rgba.get(h);
  if (row !== undefined) { const s = row[k]; if (s !== undefined) return s; }
  if (C.nRgba >= C.MAX_RGBA) { C.rgba.clear(); C.nRgba = 0; C.clears++; row = undefined; }
  if (row === undefined) { row = []; C.rgba.set(h, row); }
  const v = hexToRgb(h), s = row[k] = 'rgba(' + v[0] + ',' + v[1] + ',' + v[2] + ',' + (k / 255) + ')';
  C.nRgba++;
  return s;
}
// k in -1..1: toward black (k < 0) or white (k > 0) by |k|. Returns '#rrggbb'.
function shade(h, k) { return k >= 0 ? mix(h, '#ffffff', k) : mix(h, '#000000', -k); }
// S.mix as two discrete palettes and a fraction, for caches built per palette and crossfaded (draw palette a, then b at
// globalAlpha f). Returns one shared object: read it at once.
const PAL_BLEND = {a: 0, b: 0, f: 0};
function palBlend(m = S.mix) { const a = Math.floor(m); PAL_BLEND.a = a; PAL_BLEND.b = Math.min(PALETTES.length - 1, a + 1); PAL_BLEND.f = m - a; return PAL_BLEND; }
function rr(c, x, y, w, h, r) { c.beginPath(); c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r); c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath(); }
// The art toolkit of art-spec.md 4.1: one namespace shared by every drawing file (contracts.md B.7). util.js creates it
// with W5's members (rgba, rng, cache, overlay); scene.js (W2) attaches light, tone, ftAt, shadowXform and
// contactShadow, and art-people.js (W3) attaches figH, each at load time. GEO comes from palettes.js (W2).
const Art = {
  GEO, rgba,
  // A seeded generator (mulberry32) returning numbers in [0, 1): use it, never Math.random, for anything made at load.
  rng(seed) {
    let a = seed >>> 0;
    return () => { a = (a + 0x6D2B79F5) >>> 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  },
  overlay: null,      // R2: the pre-composited grain and vignette canvas, set by render.js on its first frame (null before)
  light: null, tone: null, ftAt: null, figH: null, shadowXform: null, contactShadow: null,   // attached later (above)
  /* Offscreen canvases for cached art (art-spec 5.3, controls-perf R5; contracts.md B.7). An entry is (name, key):
     name is the family ('cloud:3', 'ship', 'map'), key the variant (light state 0-3, zoom bucket, ...; numbers, or
     strings that already exist: build no key strings per frame). draw(g, w, h, key) paints the empty w x h device-pixel
     canvas through its 2D context g. Never keep a returned canvas across frames.
     The rebuild policy (binding for every cache user): key by the INTEGER light state, crossfade fractional mixes, at
     most perFrame (1) builds per frame (a family's first build is always immediate; otherwise the entry's own older
     canvas, or else the newest canvas of its family, is returned stale until a later frame builds it), sharp layers at
     the zoom buckets zb(z) = 1 | 2.6 and live above z 2.7, soft layers at z 1, LIMIT 64 MB with eviction in priority
     order, least recently used within a priority (pick(), below). A hit allocates nothing (two Map lookups). LIMIT
     also covers W5's screen caches (the paper overlay, the HUD and strip caches: ext, set by render() every frame), so
     the D budget "caches <= 64 MB" holds for the sum. */
  cache: {
    LIMIT: 64 * 1024 * 1024, perFrame: 1, left: 1, rebuilt: 0, bytes: 0, ext: 0, n: 0, frame: 0, MAXSIDE: 8192, warned: false,
    fams: new Map(),                 // name -> {name, map: Map(key -> entry), newest}
    warm: new Map(), warmList: [],   // names registered by crossfade(), for prewarm()
    st: {builds: 0, hits: 0, stale: 0, evicted: 0, prewarmed: 0, peak: 0, ms: 0, msFrame: 0, evT: [0, 0, 0, 0, 0, 0]},
    // A canvas side in whole device px: a size that is not a finite positive number (NaN from a bad input, 0, huge)
    // becomes a valid one, so the byte count and eviction stay sound and the entry does not rebuild every frame.
    side(v) { v = Math.ceil(v); return v >= 1 && v <= this.MAXSIDE ? v : v > this.MAXSIDE ? this.MAXSIDE : 1; },
    get(name, key, w, h, draw, opt) {
      const w1 = this.side(w), h1 = this.side(h);
      if (!this.warned && (w1 !== Math.ceil(w) || h1 !== Math.ceil(h))) { this.warned = true; console.warn('Art.cache.get(' + name + '): size ' + w + ' x ' + h + ' clamped'); }
      w = w1; h = h1;
      let f = this.fams.get(name);
      if (f === undefined) { f = {name, map: new Map(), newest: null}; this.fams.set(name, f); }
      let e = f.map.get(key);
      if (e !== undefined && e.w === w && e.h === h && !e.dirty) { e.used = this.frame; e.zb = this.zbNow; e.seg = this.seg; this.st.hits++; return e.cv; }
      if (this.left <= 0 && (e !== undefined || f.newest !== null)) {
        const old = e !== undefined ? e : f.newest; old.used = this.frame; old.zb = this.zbNow; old.seg = this.seg; this.st.stale++; return old.cv;
      }
      this.left--; this.rebuilt++; this.st.builds++;
      if (e !== undefined) this.free(f, key, e);
      const t0 = performance.now();
      const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
      draw(cv.getContext('2d'), w, h, key);
      const dt = performance.now() - t0; this.st.ms += dt; this.st.msFrame += dt;
      e = {cv, w, h, key, soft: !!(opt && opt.soft), dirty: false, used: this.frame, zb: this.zbNow, seg: this.seg};
      f.map.set(key, e); f.newest = e; this.n++; this.bytes += w * h * 4;
      if (this.bytes > this.st.peak) this.st.peak = this.bytes;
      if (this.bytes + this.ext > this.LIMIT) this.evict(e);
      return cv;
    },
    // True when (name, key) is built at w x h device px (rounded as get() rounds) and not marked for rebuild, so get()
    // would hand it back without a build. Allocates nothing; for painters that draw live rather than show a stale state.
    has(name, key, w, h) {
      const f = this.fams.get(name), e = f === undefined ? undefined : f.map.get(key);
      return e !== undefined && !e.dirty && e.w === this.side(w) && e.h === this.side(h);
    },
    // True when family name holds an entry for key at any size, dirty or not: what get() hands back for that key while
    // the frame's build budget is spent (its own older canvas, at its old size). False for unknown names. Allocates
    // nothing. (rebuilt, above, is the number of builds so far this frame; tick() resets it. Read-only for callers.)
    hasKey(name, key) { const f = this.fams.get(name); return f !== undefined && f.map.has(key); },
    // Draws entry name into the rect (x, y, w, h) of the current transform, crossfading the integer light states
    // floor(mix) and the next one by the fraction of mix (clamped to the states that exist; NaN draws state 0). The
    // canvases are w x h times opt.res (default deviceScale()) device pixels; draw receives the state as its key.
    // Registered names are what prewarm() builds.
    crossfade(c, name, mix, x, y, w, h, draw, opt) {
      const L = LIGHT.length - 1, m = mix >= 0 ? (mix <= L ? mix : L) : 0;
      const a = Math.floor(m), b = Math.min(L, a + 1), f = m - a, res = opt && opt.res, s = res || deviceScale();
      let r = this.warm.get(name);
      if (r === undefined) { r = {name, w: 0, h: 0, res: 0, draw: null, opt: null, used: 0}; this.warm.set(name, r); this.warmList.push(r); }
      r.w = w; r.h = h; r.res = res || 0; r.draw = draw; r.opt = opt; r.used = this.frame;
      c.drawImage(this.get(name, a, w * s, h * s, draw, opt), x, y, w, h);
      if (f > 0 && b !== a) { const ga = c.globalAlpha; c.globalAlpha = ga * f; c.drawImage(this.get(name, b, w * s, h * s, draw, opt), x, y, w, h); c.globalAlpha = ga; }
    },
    // Builds the given light state of every name registered by crossfade() and drawn in the last WARM_AGE frames, at
    // the current device scale, spending at most ms of work per call (the frame loop calls it every frame while a card
    // or a card view is up). Its builds do not use up the frame's own build budget. Returns true when nothing is left.
    // It never thrashes at the cap: a build that would pass LIMIT may only free entries that rank below the one it
    // builds in the eviction order (evictFor; rank(), below), so an entry drawn or built in the last OFF_N frames (tier
    // 5) is never freed for it. When the entries below cannot make the room, prewarm stops for this call (true: nothing
    // it can do).
    WARM_AGE: 1200,
    prewarm(state, ms = 4) {
      const t0 = performance.now(), ds = deviceScale();
      for (let i = 0; i < this.warmList.length; i++) {
        const r = this.warmList[i];
        if (r.draw === null || this.frame - r.used > this.WARM_AGE) continue;
        const s = r.res || ds, w = this.side(r.w * s), h = this.side(r.h * s);
        const f = this.fams.get(r.name), e = f === undefined ? undefined : f.map.get(state);
        if (e !== undefined && e.w === w && e.h === h && !e.dirty) continue;
        if (performance.now() - t0 > ms) return false;
        const need = w * h * 4 - (e !== undefined ? e.w * e.h * 4 : 0);
        if (this.bytes + this.ext + need > this.LIMIT) {
          this.setRank();
          if (!this.evictFor(need, this.rank(true, state, s / ds < 1.3 ? 1 : 2.6, this.seg, this.frame), e)) return true;
        }
        const left = this.left, rebuilt = this.rebuilt;
        this.left = 1; this.get(r.name, state, w, h, r.draw, r.opt);
        this.left = left; this.rebuilt = rebuilt; this.st.prewarmed++;
      }
      return true;
    },
    // Frees entries that rank below rmax (never keep, nor one drawn in this frame), in eviction order, until need more
    // bytes fit under LIMIT. Frees nothing and returns false when all such entries together cannot make the room.
    evictFor(need, rmax, keep) {
      const over = this.bytes + this.ext + need - this.LIMIT;
      if (over <= 0) return true;
      this.setRank();
      const ds = deviceScale(); let avail = 0;
      for (const f of this.fams.values()) {
        const r = this.warm.get(f.name), zf = r === undefined ? -1 : (r.res > 0 ? r.res / ds : 1) < 1.3 ? 1 : 2.6;
        for (const e of f.map.values()) {
          if (e === keep || e.used >= this.frame) continue;
          const k = e.key;
          if (this.rank(zf > 0 && (k === 0 || k === 1 || k === 2 || k === 3), k, zf < 0 ? e.zb : zf, e.seg, e.used) < rmax) avail += e.w * e.h * 4;
        }
      }
      if (avail < over) return false;
      while (this.bytes + this.ext + need > this.LIMIT && this.pick(keep, this.frame, rmax)) this.drop();
      return this.bytes + this.ext + need <= this.LIMIT;
    },
    // what undefined or 'all' = everything, or the names that start with what: freed now (and dropped from prewarm).
    // 'sharp' = entries not marked soft, 'soft' = soft entries: marked for rebuild. They are rebuilt at the frame budget
    // and shown (stale) until then, so a resolution change never leaves a hole or builds everything in one frame.
    // W5 calls invalidate('sharp') when the device scale changes.
    invalidate(what) {
      if (what === 'sharp' || what === 'soft') {
        const soft = what === 'soft';
        for (const f of this.fams.values()) for (const e of f.map.values()) if (e.soft === soft) e.dirty = true;
        return;
      }
      const all = !what || what === 'all';
      for (const f of this.fams.values()) {
        if (!all && !f.name.startsWith(what)) continue;
        for (const [k, e] of f.map) this.free(f, k, e);
        this.fams.delete(f.name);
      }
      for (let i = this.warmList.length - 1; i >= 0; i--) {
        const r = this.warmList[i];
        if (all || r.name.startsWith(what)) { this.warm.delete(r.name); this.warmList.splice(i, 1); }
      }
    },
    free(f, k, e) {
      this.bytes -= e.w * e.h * 4; this.n--; f.map.delete(k);
      if (f.newest === e) { f.newest = null; for (const o of f.map.values()) { f.newest = o; break; } }
      e.cv.width = e.cv.height = 0;
    },
    // Frees entries in eviction order until the cache is under LIMIT; never one drawn since frame lim (default: in this
    // frame), nor keep (the one just built).
    evict(keep, lim = this.frame) { while (this.bytes + this.ext > this.LIMIT && this.pick(keep, lim)) this.drop(); },
    /* The eviction order, least recently used first within each tier. It keeps what the next frames draw, judged by
       what the cache can see: the light (S.mix and S.mixTarget only move forward within a game, from state 0 on the
       title to 3 in the epilogue), the camera's zoom bucket and the shot. lo and hi: the floor of the lower and the
       ceil of the higher of S.mix and S.mixTarget.
       0. a light state below lo (the families crossfade() draws are keyed by the light state, contracts.md B.7): the
          light has passed it, so only a new game draws it again;
       1. an entry of a close-up bucket (2.6, or 0 above z 2.7) that is not this shot's: first those of another bucket
          than the camera's, then those of the camera's last drawn in an earlier shot (a shot: below);
       2. a light state above hi + 1, the furthest first (hi + 1, the next state, is what the card prewarm builds for
          the next scene: it ranks with tier 4);
       3. under a close-up, an entry of the camera's bucket not drawn in the last OFF_N frames: zoomed or panned off
          the screen as the shot moves on;
       4. an entry of bucket 1 (the play zoom) not drawn in the last OFF_N frames: under a close-up, what the cut back
          to the play zoom draws (every scene ends there; keeping these over tier 3 saves about 500 stale returns at
          the I1.3 cut, DPR 2), and what the cards prewarmed;
       5. an entry drawn in the last OFF_N frames: what the shot draws.
       Within tiers 3 and 4 the state the light is heading to (hi, while the mix is between lo and hi) goes last: the
       light only moves on toward it. An entry's bucket: for a family that crossfade() draws, its resolution over the
       device scale (under 1.3: bucket 1, the ships' .62 included; else 2.6); for any other family, the camera's
       bucket when it was last drawn. A shot (seg) begins when the camera's bucket or S.mode changes, or the zoom
       jumps by more than 12% in one frame (a cut); tick() keeps it. rank() gives tier * 8 + the order within it;
       pick() finds the victim of lowest rank below rmax (default: any) and stores it in vf (its family), ve and vt
       (its tier): no allocation; false when there is none. stats().evictedByTier counts the evictions of each tier:
       a tier-5 eviction means nothing else could go. */
    vf: null, ve: null, vt: 0, zbNow: 1, seg: 0, segZ: 1, segMode: '', OFF_N: 8,
    rk: {lo: 0, hi: 0, cb: 1, seg: 0, off: 0},
    setRank() {
      const R = this.rk, L = LIGHT.length - 1, m = S.mix, mt = S.mixTarget;
      let a = m >= 0 && m <= L ? m : 0, b = a;
      if (mt !== null && mt !== undefined && mt >= 0 && mt <= L) { if (mt < a) a = mt; if (mt > b) b = mt; }
      R.lo = Math.floor(a); R.hi = Math.ceil(b); R.cb = this.zbNow; R.seg = this.seg; R.off = this.frame - this.OFF_N;
    },
    // lk: the entry is keyed by the light state k (a family crossfade() draws); z its bucket, seg its shot, u its last
    // use. Uses rk (setRank()).
    rank(lk, k, z, seg, u) {
      const R = this.rk;
      if (lk && k < R.lo) return 4;
      if (z !== 1 && z !== R.cb) return 12;
      if (z !== 1 && seg !== R.seg) return 13;
      if (lk && k > R.hi + 1) return 20 - k;
      if (u >= R.off) return 44;
      return (z === R.cb && R.cb !== 1 ? 28 : 36) + (lk && k === R.hi && R.hi > R.lo ? 1 : 0);
    },
    pick(keep, lim, rmax = 64) {
      this.setRank();
      const ds = deviceScale();
      let bf = null, be = null, br = rmax;
      for (const f of this.fams.values()) {
        const r = this.warm.get(f.name), zf = r === undefined ? -1 : (r.res > 0 ? r.res / ds : 1) < 1.3 ? 1 : 2.6;
        for (const e of f.map.values()) {
          if (e === keep || e.used >= lim) continue;
          const k = e.key, q = this.rank(zf > 0 && (k === 0 || k === 1 || k === 2 || k === 3), k, zf < 0 ? e.zb : zf, e.seg, e.used);
          if (q < br || (q === br && be !== null && e.used < be.used)) { br = q; bf = f; be = e; }
        }
      }
      this.vf = bf; this.ve = be; this.vt = br >> 3;
      return be !== null;
    },
    drop() { const e = this.ve; this.free(this.vf, e.key, e); this.st.evT[this.vt]++; this.vf = this.ve = null; this.st.evicted++; },
    // render() calls it once per frame. The camera's zoom bucket comes from the last frame's S.camView; a new shot
    // begins when that bucket or S.mode changes or the zoom jumps by more than 12% (NaN counts as a jump). When the
    // screen caches (ext) grew past what LIMIT leaves for art, as the HUD's do at a round's start, art is freed here in
    // eviction order rather than at its next build; what the last frame drew stays, so a screen too big for LIMIT on its
    // own cannot empty the cache.
    tick() {
      this.left = this.perFrame; this.rebuilt = 0; this.frame++; this.st.msFrame = 0;
      const v = S.camView, z = v !== null && v !== undefined && v.z > 0 ? v.z : 1, b = this.zb(z), q = z / this.segZ;
      if (b !== this.zbNow || S.mode !== this.segMode || !(q <= 1.12 && q >= 1 / 1.12)) { this.seg++; this.segMode = S.mode; }
      this.zbNow = b; this.segZ = z;
      if (this.bytes + this.ext > this.LIMIT) this.evict(null, this.frame - 1);
    },
    // evictedByTier is the live count array (read it; it is not a copy, so stats() allocates nothing for it).
    stats() {
      const s = this.st;
      return {bytes: this.bytes, entries: this.n, rebuildsThisFrame: this.rebuilt, families: this.fams.size, builds: s.builds, hits: s.hits,
        stale: s.stale, evicted: s.evicted, prewarmed: s.prewarmed, peakBytes: s.peak, buildMs: Math.round(s.ms * 10) / 10,
        buildMsThisFrame: Math.round(s.msFrame * 100) / 100, limit: this.LIMIT, screenBytes: this.ext, evictedByTier: s.evT};
    },
    // The zoom bucket for sharp cached art at camera zoom z (B.7): 1 up to z 1.15 (the play focus zoom upscales it a
    // little), 2.6 up to 2.7 (drawn downscaled), 0 above it: draw live.
    zb(z) { return z <= 1.15 ? 1 : z <= 2.7 ? 2.6 : 0; },
  },
};
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
};
