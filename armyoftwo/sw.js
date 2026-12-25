// Offline cache. Serves the cached copy right away and refreshes it in the background.
const CACHE = 'armyoftwo-v3';
const ASSETS = ['./', './index.html', './manifest.webmanifest', './icon-180.png', './icon-512.png', './js/config.js', './js/story-data.js', './js/palettes.js', './js/util.js', './js/view.js', './js/settings.js', './js/audio.js', './js/state.js', './js/input.js', './js/game.js', './js/scene.js', './js/art-land.js', './js/art-ships.js', './js/art-people.js', './js/gl-sky-sea.js', './js/hud.js', './js/render.js', './js/screens.js', './js/story.js', './js/main.js'];
self.addEventListener('install', e => { e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS))); self.skipWaiting(); });
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith(caches.open(CACHE).then(async c => {
    const hit = await c.match(req, {ignoreSearch: true});
    const net = fetch(req).then(r => { if (r.ok) c.put(req, r.clone()); return r; }).catch(() => hit);
    return hit || net;
  }));
});
