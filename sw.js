/* Service Worker. VERSION und HUELLE schreibt werkzeuge/baue_index.py, nicht von Hand ändern.
   App-Hülle: aus dem Cache, neue Fassung kommt mit neuer VERSION.
   Inhalte (daten/…?h=HASH): lädt app.js in den Cache „kk-daten“, hier nur Ausgabe. */
/* ANFANG ERZEUGT */
var VERSION = "kk-huelle-0f01e08413";
var HUELLE = [
 "./",
 "index.html",
 "style.css",
 "text.js",
 "logic.js",
 "app.js",
 "manifest.webmanifest",
 "icons/icon-192.png",
 "icons/icon-512.png",
 "icons/icon-maskable-512.png",
 "lib/katex/fonts/KaTeX_AMS-Regular.woff2",
 "lib/katex/fonts/KaTeX_Caligraphic-Bold.woff2",
 "lib/katex/fonts/KaTeX_Caligraphic-Regular.woff2",
 "lib/katex/fonts/KaTeX_Fraktur-Bold.woff2",
 "lib/katex/fonts/KaTeX_Fraktur-Regular.woff2",
 "lib/katex/fonts/KaTeX_Main-Bold.woff2",
 "lib/katex/fonts/KaTeX_Main-BoldItalic.woff2",
 "lib/katex/fonts/KaTeX_Main-Italic.woff2",
 "lib/katex/fonts/KaTeX_Main-Regular.woff2",
 "lib/katex/fonts/KaTeX_Math-BoldItalic.woff2",
 "lib/katex/fonts/KaTeX_Math-Italic.woff2",
 "lib/katex/fonts/KaTeX_SansSerif-Bold.woff2",
 "lib/katex/fonts/KaTeX_SansSerif-Italic.woff2",
 "lib/katex/fonts/KaTeX_SansSerif-Regular.woff2",
 "lib/katex/fonts/KaTeX_Script-Regular.woff2",
 "lib/katex/fonts/KaTeX_Size1-Regular.woff2",
 "lib/katex/fonts/KaTeX_Size2-Regular.woff2",
 "lib/katex/fonts/KaTeX_Size3-Regular.woff2",
 "lib/katex/fonts/KaTeX_Size4-Regular.woff2",
 "lib/katex/fonts/KaTeX_Typewriter-Regular.woff2",
 "lib/katex/katex.min.css",
 "lib/katex/katex.min.js"
];
/* ENDE ERZEUGT */
var DATEN = "kk-daten";

function fuelle(nurFehlende) {
  return caches.open(VERSION).then(function (c) {
    return Promise.all(HUELLE.map(function (u) {
      return (nurFehlende ? c.match(u) : Promise.resolve(null)).then(function (da) {
        if (da) return;
        return fetch(new Request(u, { cache: "reload" })).then(function (r) {
          if (!r.ok) throw new Error(u + ": HTTP " + r.status);
          return c.put(u, r);
        });
      });
    }));
  });
}
self.addEventListener("install", function (e) { e.waitUntil(fuelle(false).then(function () { return self.skipWaiting(); })); });
self.addEventListener("activate", function (e) {
  // Nur eigene Caches löschen: andere Apps derselben Adresse (github.io) teilen sich den Speicher
  e.waitUntil(caches.keys().then(function (ks) {
    return Promise.all(ks.filter(function (k) { return k.indexOf("kk-") === 0 && k !== VERSION && k !== DATEN; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});
// Die App fragt bei jedem Start nach; fehlende Teile werden nachgeladen
self.addEventListener("message", function (e) { if (e.data === "pruefe") e.waitUntil(fuelle(true).catch(function () {})); });
self.addEventListener("fetch", function (e) {
  var url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  if (url.pathname.indexOf("/daten/") >= 0) {
    if (!url.searchParams.has("h")) return; // index.json: immer Netz, die App hat eine eigene Kopie
    e.respondWith(caches.open(DATEN).then(function (c) { return c.match(e.request.url); }).then(function (m) { return m || fetch(e.request); }));
    return;
  }
  e.respondWith(caches.open(VERSION).then(function (c) {
    return c.match(e.request.mode === "navigate" ? "./" : e.request, { ignoreSearch: true });
  }).then(function (m) { return m || fetch(e.request); }));
});
