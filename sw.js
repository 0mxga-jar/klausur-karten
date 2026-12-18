/* Service Worker. VERSION und HUELLE schreibt werkzeuge/baue_index.py, nicht von Hand ändern.
   App-Hülle: aus dem Cache, neue Fassung kommt mit neuer VERSION.
   Inhalte (daten/…?h=HASH): lädt lade() im Hintergrund in den Cache „kk-daten“, Fortsetzung nach Abbruch. */
/* ANFANG ERZEUGT */
var VERSION = "kk-huelle-07d2a640f5";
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
var DATEN = "kk-daten", INDEX = "daten/index.json", GLEICHZEITIG = 6;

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
// Die App fragt bei jedem Start nach; fehlende Teile der Hülle werden nachgeladen
self.addEventListener("message", function (e) {
  if (e.data === "pruefe") e.waitUntil(fuelle(true).catch(function () {}));
  if (e.data === "lade") e.waitUntil(lade().catch(function () {}));
});
// Hintergrund-Sync: Android startet das Laden neu, sobald wieder Netz da ist, auch bei geschlossener App
self.addEventListener("sync", function (e) { if (e.tag === "lade") e.waitUntil(lade()); });

/* ---------- Inhalte laden ----------
   daten/index.json nennt jede Datei mit Hash (h), Größe (b). Was schon im Cache liegt, wird übersprungen.
   Der Index im Cache trägt „komplett“. Erst wenn alles Neue da ist, ersetzt er den alten vollständigen Stand. */
var laeuft = null, prozent = 0;
function sende(m) {
  return self.clients.matchAll({ includeUncontrolled: true, type: "window" }).then(function (cs) {
    cs.forEach(function (c) { if (c.url.indexOf(self.registration.scope) === 0) c.postMessage(m); });
  });
}
function lade() {
  if (laeuft) { sende({ art: "stand", prozent: prozent }); return laeuft; }
  prozent = 0;
  laeuft = laufe().then(function (m) { laeuft = null; sende(m); if (!m.komplett) throw new Error("unvollständig"); },
    function (f) { laeuft = null; sende({ art: "fertig", komplett: false, netz: false }); throw f; });
  return laeuft;
}
function alsAntwort(idx) { return new Response(JSON.stringify(idx), { headers: { "Content-Type": "application/json" } }); }
function adresse(e) { return "daten/" + e.datei + "?h=" + e.hash; }
function voll(u) { return new URL(u, self.location.href).href; }
function laufe() {
  return caches.open(DATEN).then(function (c) {
    return Promise.all([
      fetch(INDEX, { cache: "no-store" }).then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); }),
      c.match(INDEX).then(function (r) { return r ? r.json() : null; }), c.keys()
    ]).then(function (x) {
      var idx = x[0], alt = x[1], da = {}, liste = idx.dateien.concat(idx.bilder || []);
      x[2].forEach(function (k) { da[k.url] = 1; });
      var offen = liste.filter(function (e) { return !da[voll(adresse(e))]; }), altGut = alt && alt.komplett;
      function groesse(l) { return l.reduce(function (s, e) { return s + (e.b || 20000); }, 0); }
      var alles = groesse(liste) || 1, fertig = alles - groesse(offen), fehlt = 0, netz = true, i = 0;
      if (altGut && alt.version === idx.version && !offen.length) return { art: "fertig", komplett: true, version: idx.version };
      function melde() { var p = Math.min(99, Math.floor(100 * fertig / alles)); if (p !== prozent) { prozent = p; sende({ art: "stand", prozent: p }); } }
      melde();
      function arbeiter() {
        if (i >= offen.length || !netz) return Promise.resolve();
        var e = offen[i++];
        return hole(c, e).catch(function (f) {
          fehlt++;
          // Kein Netz mehr: aufhören, beim nächsten Versuch geht es hier weiter
          if (f instanceof TypeError) return fetch(INDEX, { cache: "no-store" }).catch(function () { netz = false; });
        }).then(function () { fertig += e.b || 20000; melde(); return arbeiter(); });
      }
      var kette = altGut ? Promise.resolve() : c.put(INDEX, alsAntwort(Object.assign({}, idx, { komplett: false })));
      return kette.then(function () {
        var w = []; while (w.length < GLEICHZEITIG) w.push(arbeiter()); return Promise.all(w);
      }).then(function () {
        if (fehlt || !netz) return { art: "fertig", komplett: false, netz: netz, fehlt: fehlt };
        return c.put(INDEX, alsAntwort(Object.assign({}, idx, { komplett: true }))).then(function () {
          var gut = {}; gut[voll(INDEX)] = 1; liste.forEach(function (e) { gut[voll(adresse(e))] = 1; });
          return Promise.all(x[2].filter(function (k) { return !gut[k.url]; }).map(function (k) { return c.delete(k); }));
        }).then(function () { return { art: "fertig", komplett: true, version: idx.version }; });
      });
    });
  });
}
function hole(c, e) {
  return fetch(adresse(e), { cache: "reload" }).then(function (r) {
    if (!r.ok) throw new Error("HTTP " + r.status);
    return r.arrayBuffer();
  }).then(function (buf) {
    return crypto.subtle.digest("SHA-256", buf).then(function (h) {
      var hex = Array.prototype.map.call(new Uint8Array(h), function (b) { return (b + 256).toString(16).slice(1); }).join("");
      if (hex.slice(0, e.hash.length) !== e.hash) throw new Error("noch alter Stand auf dem Server");
      var typ = /\.svg$/.test(e.datei) ? "image/svg+xml" : /\.json$/.test(e.datei) ? "application/json" : "";
      return c.put(adresse(e), new Response(buf, typ ? { headers: { "Content-Type": typ } } : {}));
    });
  });
}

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
