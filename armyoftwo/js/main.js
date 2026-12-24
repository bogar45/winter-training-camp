'use strict';
/* The Army of Two: loop */
function resize() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  cv.width = Math.round(innerWidth * dpr); cv.height = Math.round(innerHeight * dpr);
  const s = Math.min(innerWidth / W, innerHeight / H);
  view = {s, dpr, ox: (cv.width - W * s * dpr) / 2, oy: (cv.height - H * s * dpr) / 2};
}
addEventListener('resize', resize); resize();
let last = performance.now();
function frame(now) {
  const dt = Math.min(.05, (now - last) / 1000); last = now;
  if (!S.paused) update(dt);
  lastFramePerf = performance.now();
  render(S.clock);
  requestAnimationFrame(frame);
}
titleScreen();
requestAnimationFrame(frame);
if ('serviceWorker' in navigator && location.protocol === 'https:') navigator.serviceWorker.register('sw.js').catch(() => {});
