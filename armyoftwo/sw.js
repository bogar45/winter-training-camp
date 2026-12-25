// The Army of Two: the offline cache. Owner: W6 (story, text and screens). ASSETS and the CACHE name are written by
// swsync.py from index.html's script tags: a new CACHE name for every change to any of these files.
// Install fetches every file fresh (cache: 'reload' skips the browser's own HTTP cache) and stores them as one set; if
// any file fails, nothing is stored and the old set stays in use. After that every file is served from the set, so the
// page and its scripts always come from the same version, online or not. A new version installs beside the old one,
// takes over, and the old set is deleted. Anything outside the set goes to the network; an offline page load falls
// back to the cached index.html.
const CACHE = 'armyoftwo-v4';
const ASSETS = ['./', './index.html', './manifest.webmanifest', './icon-180.png', './icon-512.png', './js/config.js', './js/story-data.js', './js/palettes.js', './js/util.js', './js/view.js', './js/settings.js', './js/audio.js', './js/state.js', './js/input.js', './js/game.js', './js/scene.js', './js/art-land.js', './js/art-ships.js', './js/art-people.js', './js/gl-sky-sea.js', './js/hud.js', './js/render.js', './js/screens.js', './js/story.js', './js/main.js'];
self.addEventListener('install', e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(ASSETS.map(a => new Request(a, {cache: 'reload'})))).then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('armyoftwo-') && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  e.respondWith((async () => {
    const c = await caches.open(CACHE), hit = await c.match(req, {ignoreSearch: true});
    if (hit) return hit;
    try { return await fetch(req); } catch (err) {
      const page = req.mode === 'navigate' && await c.match('./index.html');
      if (page) return page;
      throw err;
    }
  })());
});
