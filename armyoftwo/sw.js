// The Army of Two: the offline cache. Owner: W6 (story, text and screens). swsync.py writes ASSETS from index.html's
// script tags. The CACHE name is changed by hand (or by swsync.py when it is given a version), and it must change on
// every deploy that changes any of these files: the browser installs a new version only when this file's bytes change.
// Install fetches every file fresh (cache: 'reload' skips the browser's own HTTP cache) and stores them as one set; if
// any file fails, the half-made set is deleted and the old set stays in use. After that every file is served from the
// set, so the page and its scripts always come from the same version, online or not. Each page load also asks the
// browser to look for a new sw.js; a new version installs beside the old one, takes over, the old set is deleted, and
// the next load runs it. Anything outside the set goes to the network; an offline page load falls back to the cached
// index.html.
const CACHE = 'armyoftwo-91cf6850';
const ASSETS = ['./', './index.html', './manifest.webmanifest', './icon-180.png', './icon-512.png', './icon-512-maskable.png', './fonts/IMFellEnglish-Italic.woff2', './fonts/IMFellEnglish-Regular.woff2', './fonts/IMFellEnglishSC-Regular.woff2', './js/config.js', './js/story-data.js', './js/palettes.js', './js/util.js', './js/view.js', './js/settings.js', './js/audio.js', './js/state.js', './js/input.js', './js/game.js', './js/scene.js', './js/art-land.js', './js/art-ships.js', './js/art-people.js', './js/gl-sky-sea.js', './js/hud.js', './js/render.js', './js/screens.js', './js/story.js', './js/main.js'];
self.addEventListener('install', e => {
  e.waitUntil(caches.has(CACHE).then(had => caches.open(CACHE)
    .then(c => c.addAll(ASSETS.map(a => new Request(a, {cache: 'reload'}))))
    .catch(err => (had ? Promise.resolve() : caches.delete(CACHE)).then(() => { throw err; })))   // keep a set in use
    .then(() => self.skipWaiting()));
});
self.addEventListener('activate', e => {
  e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k.startsWith('armyoftwo-') && k !== CACHE).map(k => caches.delete(k))))
    .then(() => self.clients.claim()));
});
self.addEventListener('fetch', e => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== location.origin) return;
  if (req.mode === 'navigate') e.waitUntil(self.registration.update().catch(() => {}));   // offline: no news, no error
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
