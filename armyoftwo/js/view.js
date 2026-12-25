'use strict';
/* The Army of Two: the canvas, the view transform, coordinate helpers and the shared HUD layout.
   Owner: W5 (render pipeline). See aot/contracts.md B.8.
   Screen space: the un-zoomed 1280 x 720 game rectangle (HUD, cards, the music strip at y HW_Y..H).
   World space: the 1280 x 610 scene above the strip, seen through the camera S.cam (render() draws it zoomed). */
const cv = document.getElementById('c'), cx = cv.getContext('2d');
let view = {s: 1, ox: 0, oy: 0, dpr: 1};         // written by resize() in main.js: device px = (screen * s) * dpr + (ox, oy)
let lastFrameTs = performance.now();             // rAF timestamp (ms, performance.now() time base) of the frame on screen
// A touch device: touch wording, touch hit zones. One MediaQueryList, made on the first call (R4); it stays live.
let coarseMQ = null;
const touchUI = () => { if (coarseMQ === null) coarseMQ = matchMedia('(pointer:coarse)'); return coarseMQ.matches; };

// A pointer event's client point (CSS px) -> screen space. The name is historical: it does NOT undo the camera.
function toWorld(e) { return {x: (e.clientX * view.dpr - view.ox) / (view.s * view.dpr), y: (e.clientY * view.dpr - view.oy) / (view.s * view.dpr)}; }
// Screen space -> world space through the camera of the last rendered frame (S.camView, stored by render()).
function toScene(p) { const v = S.camView; return v ? {x: (p.x - W / 2) / v.z + v.fx, y: (p.y - HW_Y / 2) / v.z + v.fy} : {x: p.x, y: p.y}; }
// World space -> screen space (the inverse of toScene), for screen-space drawing anchored to a world point.
function fromScene(p) { const v = S.camView; return v ? {x: (p.x - v.fx) * v.z + W / 2, y: (p.y - v.fy) * v.z + HW_Y / 2} : {x: p.x, y: p.y}; }
// World units to device pixels at zoom 1 (multiply by S.cam.z inside the camera): size sprite caches with it. view.dpr
// is the canvas's own pixel ratio, so this already includes the resolution governor's step (R3).
function deviceScale() { return view.s * view.dpr; }
// Safe-area insets in CSS px (controls-perf C5): the notch and home-indicator margins, read from env(safe-area-inset-*)
// through a hidden probe element. resize() refreshes them; callers get a fresh copy.
const SAFE_AREA = {t: 0, r: 0, b: 0, l: 0, el: null, read: false};
function readSafeArea() {
  try {
    if (SAFE_AREA.el === null) {
      const d = SAFE_AREA.el = document.createElement('div');
      d.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none;' +
        'padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)';
      document.body.appendChild(d);
    }
    const st = getComputedStyle(SAFE_AREA.el), px = v => Math.max(0, parseFloat(v) || 0);
    SAFE_AREA.t = px(st.paddingTop); SAFE_AREA.r = px(st.paddingRight); SAFE_AREA.b = px(st.paddingBottom); SAFE_AREA.l = px(st.paddingLeft);
  } catch (e) { SAFE_AREA.t = SAFE_AREA.r = SAFE_AREA.b = SAFE_AREA.l = 0; }
  SAFE_AREA.read = true;
}
function safeInsets() { if (!SAFE_AREA.read) readSafeArea(); return {t: SAFE_AREA.t, r: SAFE_AREA.r, b: SAFE_AREA.b, l: SAFE_AREA.l}; }

// HUD geometry in screen space, shared by hud.js (drawing) and input.js (hit-testing).
const Layout = {
  left: {x: 14, y: 12, w: 390, h: 62},             // round name, score, cameo
  meter: {x: W / 2 - 190, y: 12, w: 380, h: 62},   // phantom-militia meter; tapping it calls the Grand Huzzah
  right: {x: W - 290, y: 12, w: 276, h: 62},       // harbor ships and barges coming
  pause: {x: W - 46, y: 30, w: 18, h: 22},         // the two pause bars (6 px wide, 6 px apart)
  rowSplit: (ROW_Y[0] + ROW_Y[1]) / 2,             // music strip: fife row above this y, drum row below
  rowTop: HW_Y - 4, rowTopTouch: HW_Y - 30,        // where the music rows start for a mouse, and for a finger (C5)
  // C5 phone pads: on a touch screen whose letterbox bars are wide enough (resize() decides), the left bar plays the
  // fife and the right bar the drum. null, or {fife: {x, y, w, h}, drum: {...}}: the drawn pads in screen units (they
  // lie outside 0..W); the whole bar is the hit zone.
  pads: null,
  // What a screen point hits, tested in this order. Returns 'pause' | 'huzzah' | 'fife' | 'drum' | 'field' (the dunes
  // and beach: move to the lane nearest the point) | null. o.touch: use the touch zones. Callers decide what each hit
  // means in each mode. While the pads show, a point in a letterbox bar is that bar's pad (all its height, so a thumb
  // at the top of the right bar never pauses); without pads, bar points fall through as before.
  hit(p, o) {
    if (this.pads !== null && (p.x < 0 || p.x > W)) return p.x < 0 ? 'fife' : 'drum';
    if (p.y < 70 && p.x > W - 80) return 'pause';
    if (p.y < 80 && Math.abs(p.x - W / 2) < 190) return 'huzzah';
    if (p.y >= (o && o.touch ? this.rowTopTouch : this.rowTop)) return p.y < this.rowSplit ? 'fife' : 'drum';
    if (p.y > HORIZON) return 'field';
    return null;
  },
  // The lane (0, 1, 2) nearest to x.
  lane(x) { let b = 0; for (let i = 1; i < 3; i++) if (Math.abs(LANES[i] - x) < Math.abs(LANES[b] - x)) b = i; return b; },
};
