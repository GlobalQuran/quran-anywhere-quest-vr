/* Global Quran VR service worker: keeps the app itself (the page, scripts, fonts, frames) so it opens at once and offline.
   The Qur'an text, translations and recitations come from the Global Quran API / CDN and are NOT cached here; offline mode (offline.js) saves them in its own bucket "gqvr-offline", which this file never deletes. */
const V = "gqvr-9";
const SHELL = ["./", "index.html", "vr.css", "vr.js", "offline.js", "manifest.webmanifest", "data/surahs.json", "vendor/three.module.min.js", "vendor/qrcode.mjs",
  "fonts/AmiriQuran-Regular.ttf", "fonts/sura_names.woff2", "img/icons/icon-192.png", "img/icons/icon-512.png"];
self.addEventListener("install", e => { e.waitUntil(caches.open(V).then(c => c.addAll(SHELL)).then(() => self.skipWaiting())); });
self.addEventListener("activate", e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(k => k !== V && k !== "gqvr-offline").map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", e => {
  const r = e.request, u = new URL(r.url);
  if (r.method !== "GET" || u.origin !== location.origin) return;           // the API, audio and CDN go straight to the network
  if (r.mode === "navigate") { e.respondWith(fetch(r).then(x => { const c = x.clone(); caches.open(V).then(k => k.put("index.html", c)); return x; }).catch(() => caches.match("index.html"))); return; }
  e.respondWith(fetch(r).then(x => { if (x.ok) { const c = x.clone(); caches.open(V).then(k => k.put(r, c)); } return x; }).catch(() => caches.match(r, { ignoreSearch: false }).then(m => m || caches.match(new URL(r.url).pathname.slice(1), { ignoreSearch: true }))));   // network first so an update shows at once, the saved copy when offline
});
