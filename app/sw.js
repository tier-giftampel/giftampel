/*
 * Tier-Giftampel – Offline-Speicher der Web-App.
 * Bei jeder neuen Version CACHE hochzählen, dann holt sich jedes Handy beim nächsten Öffnen die neuen Dateien.
 * Anfragen an Open Food Facts werden nicht zwischengespeichert.
 */
var CACHE = "giftampel-web-2.0";
var FILES = [
  "./", "index.html", "style.css", "logik.js", "fachlogik.js", "scanner.js", "speicher.js", "app.js",
  "produkte.js", "rezepte.js", "gassi.js", "tiere.js", "pflanze.js", "manifest.webmanifest",
  "data/giftliste.json", "data/giftliste_i18n.json", "data/texte.json", "data/rezepte.json",
  "icons/icon-192.png", "icons/icon-512.png", "icons/apple-touch-icon.png"
];

self.addEventListener("install", function (e) {
  // cache: "reload" – sonst kämen nach einem Update noch alte Dateien aus dem Browser-Zwischenspeicher
  e.waitUntil(caches.open(CACHE).then(function (c) {
    return c.addAll(FILES.map(function (f) { return new Request(f, { cache: "reload" }); }));
  }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener("activate", function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k.indexOf("giftampel-web-") === 0 && k !== CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

self.addEventListener("fetch", function (e) {
  var url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== self.location.origin) return;
  e.respondWith(caches.match(e.request, { ignoreSearch: true }).then(function (hit) {
    return hit || fetch(e.request);
  }));
});
