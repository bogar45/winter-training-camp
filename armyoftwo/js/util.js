'use strict';
/* The Army of Two: shared helpers: math, colours, the Art toolkit and its cache, storage. Owner: W5 (render pipeline).
   Everything here is a contract (aot/contracts.md B.7); keep the signatures. */
const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const rand = (a, b) => a + Math.random() * (b - a);
function hash(n) { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); }
function hexToRgb(h) { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255]; }
function mix(a, b, t) { const A = hexToRgb(a), B = hexToRgb(b); return '#' + A.map((v, i) => Math.round(lerp(v, B[i], t)).toString(16).padStart(2, '0')).join(''); }
function rgba(h, a) { const [r, g, b] = hexToRgb(h); return `rgba(${r},${g},${b},${a})`; }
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
  overlay: null,      // R2: the pre-composited grain and vignette canvas (W5); null = drawn live, as today
  light: null, tone: null, ftAt: null, figH: null, shadowXform: null, contactShadow: null,   // attached later (above)
  // Offscreen canvases for cached art (art-spec 5.3, controls-perf R5). An entry is (name, key): name is the family
  // ('cloud:3', 'ship', 'map'), key the variant (light state 0-3, zoom bucket, ...). draw(g, w, h, key) paints the
  // empty w x h device-pixel canvas through its 2D context g. Never keep a returned canvas across frames.
  cache: {
    LIMIT: 64 * 1024 * 1024, perFrame: 1, left: 1, rebuilt: 0, bytes: 0, map: new Map(), last: new Map(), warm: new Map(),
    // The canvas for (name, key). It is built now if this frame's build budget allows (perFrame builds; tick() resets
    // it) or if name has no canvas yet; otherwise the newest canvas of the same name is returned (stale) and the
    // build happens on a later frame. opt.soft marks a soft layer (it survives invalidate('sharp')).
    get(name, key, w, h, draw, opt) {
      w = Math.max(1, Math.ceil(w)); h = Math.max(1, Math.ceil(h));
      const id = name + '|' + key; let e = this.map.get(id);
      if (e && e.w === w && e.h === h) { this.map.delete(id); this.map.set(id, e); return e.cv; }
      const old = this.last.get(name);
      if (this.left <= 0 && old) return old.cv;
      this.left--; this.rebuilt++;
      if (e) this.free(id, e);
      const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
      draw(cv.getContext('2d'), w, h, key);
      e = {cv, w, h, name, soft: !!(opt && opt.soft)};
      this.map.set(id, e); this.last.set(name, e); this.bytes += w * h * 4;
      for (const [k, v] of this.map) { if (this.bytes <= this.LIMIT) break; if (v !== e) this.free(k, v); }
      return cv;
    },
    // Draws entry name into the rect (x, y, w, h) of the current transform, crossfading the integer light states
    // floor(mix) and the next one by the fraction of mix. The canvases are w x h times opt.res (default deviceScale())
    // device pixels; draw receives the state as its key. Registered names are what prewarm() builds.
    crossfade(c, name, mix, x, y, w, h, draw, opt) {
      const a = Math.floor(mix), b = Math.min(LIGHT.length - 1, a + 1), f = mix - a, s = (opt && opt.res) || deviceScale();
      let r = this.warm.get(name); if (!r) this.warm.set(name, r = {});
      r.w = w * s; r.h = h * s; r.draw = draw; r.opt = opt;
      c.drawImage(this.get(name, a, r.w, r.h, draw, opt), x, y, w, h);
      if (f > 0 && b !== a) { const ga = c.globalAlpha; c.globalAlpha = ga * f; c.drawImage(this.get(name, b, r.w, r.h, draw, opt), x, y, w, h); c.globalAlpha = ga; }
    },
    // Builds the given light state of every name registered by crossfade(), at most ms of work per call (call it
    // each frame behind cards). Returns true when nothing is left to build.
    prewarm(state, ms = 4) {
      const t0 = performance.now();
      for (const [name, r] of this.warm) {
        if (this.map.has(name + '|' + state)) continue;
        if (performance.now() - t0 > ms) return false;
        this.left = Math.max(this.left, 1); this.get(name, state, r.w, r.h, r.draw, r.opt);
      }
      return true;
    },
    // Frees entries: what undefined or 'all' = everything; 'sharp' = entries not marked soft; 'soft' = soft entries;
    // anything else = the names that start with it. W5 calls invalidate('sharp') when the device scale changes.
    invalidate(what) {
      for (const [k, e] of this.map) if (!what || what === 'all' || (what === 'sharp' ? !e.soft : what === 'soft' ? e.soft : e.name.startsWith(what))) this.free(k, e);
    },
    free(k, e) { this.bytes -= e.w * e.h * 4; this.map.delete(k); if (this.last.get(e.name) === e) this.last.delete(e.name); e.cv.width = e.cv.height = 0; },
    tick() { this.left = this.perFrame; this.rebuilt = 0; },          // render() calls it once per frame
    stats() { return {bytes: this.bytes, entries: this.map.size, rebuildsThisFrame: this.rebuilt}; },
  },
};
const store = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
};
