/* Klausur-Karten – Oberfläche. Logik: logic.js (KKLogik), Text/Formeln: text.js (KKText).
   Aufbau: 1 Speicher, 2 Inhalte laden, 3 Hilfen, 4 Ansichten je Bereich, 5 Vollbild, 6 Start.
   Adressen: #/fach/bereich/id – die Zurück-Taste des Handys funktioniert dadurch überall. */
(function () {
  "use strict";
  var L = window.KKLogik, T = window.KKText;
  var STUFE = { 1: "Einstieg", 2: "Klausur", 3: "Schwerer" };
  var app = document.getElementById("app");

  /* ========== 1 Speicher ========== */
  function lade(k, d) { try { var v = localStorage.getItem("kk." + k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }
  function sichere(k) { try { localStorage.setItem("kk." + k, JSON.stringify(S[k])); } catch (e) { S.meldung = "Speichern fehlgeschlagen: Der Speicher des Browsers ist voll oder gesperrt."; } }
  var S = {
    karten: lade("karten", {}),     // Karten-ID -> {s,f,l,t,n}
    aufgaben: lade("aufgaben", {}), // Typ-ID -> {Schlüssel der Variante: {t, r}}; r: 1 geschafft, 0 nicht, null nur gesehen
    verlauf: lade("verlauf", []),   // Probetests
    einst: lade("einst", {}),       // je Fach: Decks, ausgeschaltete Karten, Modus, Stufe, angekreuzte Typen
    sitzung: lade("sitzung", {}),   // je Fach: laufender Kartenstapel
    uebung: lade("uebung", {}),     // offene Aufgabe je Typ bzw. „mix:<fach>“
    lauf: lade("lauf", null),       // laufender Probetest
    meldung: ""
  };
  function einst(f) {
    var e = S.einst[f] || (S.einst[f] = {});
    e.decks = e.decks || {}; e.aus = e.aus || {}; e.typen = e.typen || {};
    e.modus = e.modus || "alle"; if (e.mischen === undefined) e.mischen = true; e.stufe = e.stufe || 2;
    return e;
  }

  /* ========== 2 Inhalte laden ==========
     daten/index.json nennt jede Datei mit Hash. Dateien liegen im Cache „kk-daten“ unter daten/<datei>?h=<hash>.
     Start: gespeicherter Stand sofort, danach im Hintergrund Geändertes nachladen. */
  var D = { faecher: [], fach: {}, typ: {}, karte: {}, rezept: {}, bild: {}, stand: "", komplett: false, laedt: false, text: "" };
  var INDEX = "daten/index.json";
  var speicher = window.caches ? caches.open("kk-daten").catch(function () { return null; }) : Promise.resolve(null);
  function adresse(e) { return "daten/" + e.datei + "?h=" + e.hash; }
  function pruefsumme(buf) {
    if (!window.crypto || !crypto.subtle) return Promise.resolve(null);
    return crypto.subtle.digest("SHA-256", buf).then(function (h) {
      return Array.prototype.map.call(new Uint8Array(h), function (b) { return (b + 256).toString(16).slice(1); }).join("").slice(0, 12);
    });
  }
  function holeDatei(c, e) {
    return (c ? c.match(adresse(e)) : Promise.resolve(null)).then(function (da) {
      if (da) return;
      return fetch(adresse(e), { cache: c ? "reload" : "default" }).then(function (r) {
        if (!r.ok) throw new Error(e.datei + ": HTTP " + r.status);
        return r.arrayBuffer().then(function (buf) {
          return pruefsumme(buf).then(function (h) {
            if (h && h !== e.hash) throw new Error(e.datei + ": noch alter Stand auf dem Server");
            var typ = /\.svg$/.test(e.datei) ? "image/svg+xml" : /\.json$/.test(e.datei) ? "application/json" : r.headers.get("Content-Type") || "";
            if (c) return c.put(adresse(e), new Response(buf, { headers: { "Content-Type": typ } }));
          });
        });
      });
    });
  }
  function liesJson(c, e) {
    return (c ? c.match(adresse(e)) : Promise.resolve(null)).then(function (r) { return r || fetch(adresse(e)); })
      .then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); })
      .then(function (j) { return { e: e, j: j }; }).catch(function () { return null; });
  }
  function nachReihenfolge(a, b) { return (a.reihenfolge || 99) - (b.reihenfolge || 99) || (a.id < b.id ? -1 : 1); }

  /* Aus den Dateien die Nachschlagetabellen bauen */
  function baueDaten(idx, teile) {
    var N = { faecher: [], fach: {}, typ: {}, karte: {}, rezept: {}, bild: {} };
    (idx.bilder || []).forEach(function (b) { N.bild[b.datei] = b.hash; });
    teile.forEach(function (x) { if (x && x.j.faecher) N.faecher = x.j.faecher; });
    N.faecher.forEach(function (f) { N.fach[f.id] = { karten: [], aufgaben: [], rezepte: [], tests: [], weglassen: [] }; });
    teile.forEach(function (x) {
      var j = x && x.j, f = x && x.e.fach, F = N.fach[f];
      if (!F || !F[j.art]) return;
      F[j.art].push(j);
      if (j.art === "karten") { j.karten = j.karten || []; j.karten.forEach(function (k) { k.deck = j.id; k.fach = f; N.karte[k.id] = k; }); }
      if (j.art === "rezepte") { j.rezepte = j.rezepte || []; j.rezepte.forEach(function (r) { r.fach = f; N.rezept[r.id] = r; }); }
      if (j.art === "aufgaben") {
        j.typen = (j.typen || []).filter(function (t) { return t.varianten && t.varianten.length; });
        j.typen.forEach(function (t) { t.fach = f; t.datei = j.id; t.varianten.forEach(function (v) { v.key = L.schluessel(v); }); N.typ[t.id] = t; });
      }
    });
    Object.keys(N.fach).forEach(function (f) { Object.keys(N.fach[f]).forEach(function (a) { N.fach[f][a].sort(nachReihenfolge); }); });
    ["faecher", "fach", "typ", "karte", "rezept", "bild"].forEach(function (k) { D[k] = N[k]; });
    D.stand = idx.stand || ""; D.version = idx.version;
  }
  function ladeAus(c, idx) {
    return Promise.all(idx.dateien.map(function (e) { return liesJson(c, e); })).then(function (teile) { baueDaten(idx, teile); });
  }
  function ladeGespeichert() {
    return speicher.then(function (c) {
      return c ? c.match(INDEX).then(function (r) { return r ? r.json() : null; }).then(function (idx) {
        if (!idx) return null;
        return ladeAus(c, idx).then(function () { D.komplett = !!idx.komplett; return idx; });
      }) : null;
    }).catch(function () { return null; });
  }
  function aktualisiere(alt) {
    if (D.laedt) return Promise.resolve();
    D.laedt = true; D.text = ""; zeigeStatus();
    return speicher.then(function (c) {
      return fetch(INDEX, { cache: "no-store" }).then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); }).then(function (idx) {
        var liste = idx.dateien.concat(idx.bilder || []), fertig = 0, fehlt = [], i = 0;
        function arbeiter() {
          if (i >= liste.length) return Promise.resolve();
          var e = liste[i++];
          return holeDatei(c, e).catch(function (err) { fehlt.push(err.message || e.datei); }).then(function () {
            fertig++; D.text = "Lädt " + fertig + " von " + liste.length; zeigeStatus(); return arbeiter();
          });
        }
        return Promise.all([1, 2, 3, 4, 5, 6].map(arbeiter)).then(function () {
          D.text = fehlt.length ? fehlt.length + (fehlt.length === 1 ? " Datei fehlt" : " Dateien fehlen") + " noch, nächster Versuch beim nächsten Öffnen" : "";
          // Unvollständig geladen: alten vollständigen Stand behalten
          if (fehlt.length && alt && alt.komplett) return;
          idx.komplett = !fehlt.length;
          var neu = !alt || alt.version !== idx.version || !alt.komplett;
          return (c ? c.put(INDEX, new Response(JSON.stringify(idx), { headers: { "Content-Type": "application/json" } })) : Promise.resolve()).then(function () {
            if (c && idx.komplett) return raeumeAuf(c, liste);
          }).then(function () { return neu ? ladeAus(c, idx) : null; }).then(function () {
            D.komplett = idx.komplett && !!c;
            if (neu) { D.laedt = false; if (!beschaeftigt()) zeige(true); }
          });
        });
      });
    }).catch(function () {
      if (!D.faecher.length) D.text = "Beim ersten Öffnen braucht die App eine Internetverbindung.";
    }).then(function () { D.laedt = false; zeigeStatus(); if (!D.faecher.length) zeige(true); });
  }
  function raeumeAuf(c, liste) {
    var gut = {}; liste.forEach(function (e) { gut[new URL(adresse(e), location.href).href] = 1; });
    gut[new URL(INDEX, location.href).href] = 1;
    return c.keys().then(function (ks) { return Promise.all(ks.filter(function (k) { return !gut[k.url]; }).map(function (k) { return c.delete(k); })); });
  }
  /* Läuft gerade Karte, Aufgabe oder Test? Dann die Ansicht nicht unter den Fingern austauschen. */
  function beschaeftigt() { return /\/(lernen|aufgabe|gemischt|testlauf)(\/|$)/.test(location.hash); }

  /* ========== 3 Hilfen ========== */
  function h(tag, attr) {
    var e = document.createElement(tag), i;
    Object.keys(attr || {}).forEach(function (k) {
      var v = attr[k];
      if (v === undefined || v === null || v === false) return;
      if (k === "html") e.innerHTML = v;
      else if (k.slice(0, 2) === "on") e.addEventListener(k.slice(2), v);
      else if (k === "checked" || k === "disabled" || k === "value") e[k] = v;
      else e.setAttribute(k, v === true ? "" : v);
    });
    for (i = 2; i < arguments.length; i++) (function haenge(c) {
      if (c === null || c === undefined || c === false) return;
      if (Array.isArray(c)) c.forEach(haenge); else e.appendChild(typeof c === "object" ? c : document.createTextNode(c));
    })(arguments[i]);
    return e;
  }
  function optionen(fach) {
    return { katex: window.katex, bild: function (p) { var d = fach + "/" + p; return "daten/" + d + (D.bild[d] ? "?h=" + D.bild[d] : ""); } };
  }
  function md(text, fach, klasse) { return h("div", { "class": "text " + (klasse || ""), html: T.rendere(text, optionen(fach)) }); }
  function zeile(text, fach, tag, klasse) { return h(tag || "span", { "class": klasse, html: T.rendereZeile(text, optionen(fach)) }); }
  function knopf(text, fn, klasse, attr) { return h("button", Object.assign({ type: "button", "class": klasse, onclick: fn }, attr || {}), text); }
  function reihe() { return h("div", { "class": "reihe" }, Array.prototype.slice.call(arguments)); }
  function kopf(links, mitte, rechts) {
    return h("header", { "class": "leiste" }, links || h("span"), h("span", { "class": "mitte" }, mitte || ""), rechts || h("span"));
  }
  function zurKnopf(text, ziel) { return h("a", { "class": "knopf", href: ziel, "data-zurueck": true }, "‹ " + text); }
  function segment(name, werte, aktuell, fn) {
    return h("div", { "class": "segment", role: "radiogroup", "aria-label": name }, werte.map(function (w) {
      return h("button", { type: "button", role: "radio", "aria-checked": String(w[0] === aktuell), disabled: w[2] === false, onclick: function () { fn(w[0]); } }, h("span", {}, w[1]), w[3] !== undefined && h("span", { "class": "zahl" }, String(w[3])));
    }));
  }
  function haken(an, fn, text, klasse) {
    var i = h("input", { type: "checkbox", checked: an, onchange: function () { fn(i.checked); } });
    return h("label", { "class": klasse || "haken" }, i, text && h("span", {}, text));
  }
  function liste(titel, punkte, fach) {
    if (!punkte || !punkte.length) return null;
    return h("section", { "class": "abschnitt" }, h("h3", {}, titel), h("ul", {}, punkte.map(function (p) { return zeile(p, fach, "li"); })));
  }
  function datum(iso) { var p = iso.split("-"); return p[2] + "." + p[1] + "." + p[0]; }
  function inTagen(n) { return n === 0 ? "heute" : n === 1 ? "morgen" : "in " + n + " Tagen"; }
  function mehr(n, eins, viele) { return n + " " + (n === 1 ? eins : viele); }
  function zahl(x) { return String(Math.round(x * 100) / 100).replace(".", ","); }
  function geh(ziel) { vorwaerts = true; location.hash = ziel; }
  function gruppiert(eintraege, bau) {
    var aus = [], g = null;
    eintraege.forEach(function (e) {
      if ((e.gruppe || "") !== g) { g = e.gruppe || ""; if (g) aus.push(h("h3", { "class": "gruppe" }, g)); }
      aus.push(bau(e));
    });
    return aus;
  }
  function suchfeld(fn) {
    var i = h("input", { type: "search", placeholder: "Suchen", "aria-label": "Suchen", autocomplete: "off", oninput: function () { fn(i.value.trim().toLowerCase()); } });
    return i;
  }
  /* Breite Formeln: erst bis 80 % verkleinern, danach im eigenen Kasten scrollen */
  function passeAn(w) {
    (w || app).querySelectorAll(".fd, .fi").forEach(function (f) {
      var k = f.firstChild; if (!k || !f.parentNode.clientWidth) return;
      if (f.className.indexOf("fi") === 0) {
        f.classList.remove("breit");
        var p = f.parentNode; while (p && getComputedStyle(p).display === "inline") p = p.parentNode;
        if (p && !p.closest(".tabelle")) { var b = f.getBoundingClientRect(), g = p.getBoundingClientRect(); if (b.width > g.width + 1 || b.right > g.right + 1 || b.left < g.left - 1) f.classList.add("breit"); }
        return;
      }
      k.style.fontSize = "";
      var platz = f.clientWidth, i = f.querySelector(".katex"); if (!platz || !i) return;
      var breit = i.scrollWidth;
      if (breit > platz) k.style.fontSize = Math.max(0.8, Math.floor(platz / breit * 98) / 100) + "em";
    });
    // Grauer Rand nur dort, wo es wirklich weitergeht
    (w || app).querySelectorAll(".fd, .fi.breit, .tabelle").forEach(function (k) { k.classList.toggle("weiter", k.scrollWidth > k.clientWidth + 1); });
  }

  /* ========== 4 Ansichten ========== */
  var vorwaerts = false, rollen = {}, letzte = null, uhr = null;

  function setze() {
    var kinder = Array.prototype.slice.call(arguments);
    app.textContent = "";
    kinder.forEach(function haenge(k) { if (Array.isArray(k)) k.forEach(haenge); else if (k) app.appendChild(k); });
    passeAn(app);
  }
  function fachVon(id) { return D.faecher.filter(function (f) { return f.id === id; })[0]; }
  function typenVon(f) { return [].concat.apply([], D.fach[f].aufgaben.map(function (a) { return a.typen; })); }
  function rezepteVon(f) { return [].concat.apply([], D.fach[f].rezepte.map(function (a) { return a.rezepte; })); }
  function testsVon(f) { return [].concat.apply([], D.fach[f].tests.map(function (a) { return a.tests || []; })); }

  /* Bleibt dieselbe Adresse, zeichnet die Ansicht neu (bleibeOben=false behält die Rollposition) */
  function zeige(bleibe) {
    clearInterval(uhr); uhr = null; tasten = null;
    var hash = location.hash || "#/", teile = hash.slice(2).split("/").map(decodeURIComponent).filter(Boolean);
    var y = window.scrollY;
    if (letzte !== hash) offen = false;
    if (letzte !== null && letzte !== hash) rollen[letzte] = rollen["y"] || 0;
    var f = teile[0] && fachVon(teile[0]), ansicht = f && (teile[1] ? ANSICHTEN[teile[1]] : zeigeFach);
    if (!teile.length || !f || !ansicht) { zeigeStart(); document.title = "Klausur-Karten"; }
    else { ansicht(f.id, teile[2], f); document.title = f.kurz + " · Klausur-Karten"; }
    window.scrollTo(0, bleibe ? y : (!vorwaerts && letzte !== hash && rollen[hash]) || 0);
    letzte = hash; vorwaerts = false;
  }
  window.addEventListener("scroll", function () { if (location.hash === letzte || !letzte) rollen["y"] = window.scrollY; }, { passive: true });

  /* ----- Start ----- */
  function zeigeStart() {
    if (neuLaden) { neuLaden = false; location.reload(); return; }
    var heute = L.tagNr();
    var listeF = L.sortiereFaecher(D.faecher, heute).map(function (x) {
      return h("a", { "class": "zeile hoch", href: "#/" + x.f.id },
        h("span", { "class": "haupt" }, h("span", { "class": "titel" }, x.f.name),
          h("span", { "class": "neben" }, x.t ? x.t.was + " · " + datum(x.t.datum) : "Alle Termine vorbei")),
        h("span", { "class": "rand" }, x.t ? inTagen(x.t.tage) : ""));
    });
    var datei = h("input", { type: "file", accept: ".json,application/json", hidden: true, onchange: function () { if (datei.files[0]) ladeFortschritt(datei.files[0]); } });
    setze(h("header", { "class": "kopf" }, h("h1", {}, "Klausur-Karten")),
      listeF.length ? h("nav", { "class": "liste" }, listeF) : h("p", { "class": "grau" }, D.laedt ? "Inhalte werden geladen …" : D.text || "Keine Inhalte gefunden."),
      !listeF.length && !D.laedt && reihe(knopf("Erneut versuchen", function () { aktualisiere(null); })),
      h("footer", {}, reihe(knopf("Fortschritt sichern", sichereFortschritt), knopf("Fortschritt laden", function () { datei.click(); })), datei,
        h("p", { id: "meldung", "class": "neben", role: "status" }, S.meldung), h("p", { id: "status", "class": "neben", role: "status" })));
    S.meldung = "";
    zeigeStatus();
  }
  var huelleBereit = false;
  function zeigeStatus() {
    var s = document.getElementById("status"); if (!s) return;
    var t = [];
    if (D.stand) t.push("Stand: " + datum(D.stand));
    if (D.laedt && D.text) t.push(D.text);
    else if (D.komplett && huelleBereit) t.push("offline bereit");
    if (!D.laedt && D.text && D.faecher.length) t.push(D.text);
    s.textContent = t.join(" · ");
  }
  function sichereFortschritt() {
    var inhalt = { app: "klausur-karten", v: 1, erstellt: new Date().toISOString(), karten: S.karten, aufgaben: S.aufgaben, verlauf: S.verlauf, einst: S.einst };
    var d = new Date(), iso = d.getFullYear() + "-" + ("0" + (d.getMonth() + 1)).slice(-2) + "-" + ("0" + d.getDate()).slice(-2);
    var url = URL.createObjectURL(new Blob([JSON.stringify(inhalt)], { type: "application/json" }));
    var a = h("a", { href: url, download: "klausur-karten-fortschritt-" + iso + ".json" });
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(function () { URL.revokeObjectURL(url); }, 10000);
    melde("Gesichert als Datei im Download-Ordner.");
  }
  function ladeFortschritt(datei) {
    datei.text().then(function (t) {
      var j = JSON.parse(t); if (!j || j.app !== "klausur-karten") throw new Error("keine Fortschrittsdatei dieser App");
      var n = L.vereinige(S, j); S.karten = n.karten; S.aufgaben = n.aufgaben; S.verlauf = n.verlauf;
      Object.keys(j.einst || {}).forEach(function (f) { if (!S.einst[f]) S.einst[f] = j.einst[f]; });
      ["karten", "aufgaben", "verlauf", "einst"].forEach(sichere);
      melde("Fortschritt geladen und mit dem vorhandenen zusammengeführt.");
    }).catch(function (e) { melde("Laden fehlgeschlagen: " + e.message); });
  }
  function melde(t) { var m = document.getElementById("meldung"); if (m) m.textContent = t; }

  /* ----- Fach ----- */
  function zeigeFach(f, _, F) {
    var d = D.fach[f], heute = L.tagNr(), bereiche = [];
    var karten = [].concat.apply([], d.karten.map(function (k) { return k.karten; })), typen = typenVon(f), rez = rezepteVon(f), tests = testsVon(f);
    function bereich(name, ziel, text) { bereiche.push(h("a", { "class": "zeile hoch", href: "#/" + f + "/" + ziel }, h("span", { "class": "haupt" }, h("span", { "class": "titel" }, name), h("span", { "class": "neben" }, text)), h("span", { "class": "pfeil" }, "›"))); }
    if (karten.length) {
      var fl = karten.filter(function (k) { return L.istFaellig(S.karten[k.id], heute); }).length;
      bereich("Karten", "karten", mehr(karten.length, "Karte", "Karten") + (fl ? " · " + fl + " fällig" : ""));
    }
    if (typen.length) {
      var g = typen.filter(function (t) { return L.stand(t, S.aufgaben[t.id]).geschafft > 0; }).length;
      bereich("Aufgaben", "aufgaben", mehr(typen.length, "Aufgabentyp", "Aufgabentypen") + (g ? " · " + g + " geschafft" : ""));
    }
    if (rez.length) bereich("Rezepte", "rezepte", mehr(rez.length, "Rezept", "Rezepte") + " zum Nachschlagen");
    if (tests.length) bereich("Probetest", "tests", S.lauf && S.lauf.fach === f ? "läuft gerade" : mehr(tests.length, "Test", "Tests") + " auf Zeit");
    setze(kopf(zurKnopf("Fächer", "#/")), h("h1", {}, F.name),
      h("dl", { "class": "termine" }, (F.termine || []).map(function (t) {
        var n = L.tagAusIso(t.datum) - heute;
        return h("div", { "class": t.optional ? "optional" : "" }, h("dt", {}, t.was), h("dd", {}, datum(t.datum)), h("dd", {}, n < 0 ? "vorbei" : inTagen(n)));
      })),
      bereiche.length ? h("nav", { "class": "liste" }, bereiche) : h("p", { "class": "leer" }, "Kommt noch"),
      d.weglassen.length > 0 && h("p", {}, h("a", { href: "#/" + f + "/weglassen" }, "Kannst du weglassen")));
  }
  function zeigeWeglassen(f, _, F) {
    setze(kopf(zurKnopf(F.kurz, "#/" + f)), h("h1", {}, "Kannst du weglassen"),
      D.fach[f].weglassen.map(function (w) {
        return h("section", {}, D.fach[f].weglassen.length > 1 && h("h2", {}, w.name), h("ul", { "class": "weglassen" }, (w.punkte || []).map(function (p) {
          return h("li", {}, zeile(p.was, f, "strong"), p.warum && md(p.warum, f, "neben"));
        })));
      }));
  }

  /* ----- Karten: Auswahl ----- */
  function deckAn(f, d) { var e = einst(f).decks[d.id]; return e === undefined ? d.standard !== false : e; }
  function kartenIds(f) {
    var aus = einst(f).aus, ids = [];
    D.fach[f].karten.forEach(function (d) { if (deckAn(f, d)) d.karten.forEach(function (k) { if (!aus[k.id]) ids.push(k.id); }); });
    return ids;
  }
  function zeigeKarten(f, _, F) {
    var e = einst(f), heute = L.tagNr(), ids = kartenIds(f), s = S.sitzung[f];
    function n(m) { return L.waehleKarten(ids, S.karten, m, heute).length; }
    function neu() { sichere("einst"); zeige(true); }
    var anzahl = n(e.modus);
    setze(kopf(zurKnopf(F.kurz, "#/" + f)), h("h1", {}, "Karten"),
      s && s.pos < s.reihe.length && reihe(knopf("Fortsetzen (" + (s.pos + 1) + " von " + s.reihe.length + ")", function () { geh("#/" + f + "/lernen"); }, "primaer")),
      h("section", {}, h("h2", {}, "Decks"), D.fach[f].karten.map(function (d) {
        var fl = d.karten.filter(function (k) { return L.istFaellig(S.karten[k.id], heute); }).length, aus = d.karten.filter(function (k) { return e.aus[k.id]; }).length;
        return h("div", { "class": "zeile" }, haken(deckAn(f, d), function (an) { e.decks[d.id] = an; neu(); }, null, "wahl"),
          h("a", { "class": "oeffnen", href: "#/" + f + "/deck/" + d.id }, h("span", { "class": "haupt" }, h("span", {}, d.name),
            h("span", { "class": "neben" }, mehr(d.karten.length, "Karte", "Karten") + (aus ? " · " + aus + " aus" : "") + (fl ? " · " + fl + " fällig" : ""))), h("span", { "class": "pfeil" }, "›")));
      })),
      h("section", {}, h("h2", {}, "Modus"),
        segment("Modus", [["alle", "Alle", true, n("alle")], ["fehler", "Nur Fehler", true, n("fehler")], ["faellig", "Fällige", true, n("faellig")]], e.modus, function (m) { e.modus = m; neu(); }),
        haken(e.mischen, function (an) { e.mischen = an; sichere("einst"); }, "Mischen")),
      reihe(knopf("Start", function () {
        var w = L.waehleKarten(kartenIds(f), S.karten, e.modus, heute); if (!w.length) return;
        S.sitzung[f] = { reihe: (e.mischen ? L.mische(w) : w).map(function (id) { return { id: id }; }), pos: 0, log: [], modus: e.modus };
        sichere("sitzung"); geh("#/" + f + "/lernen");
      }, "primaer", { disabled: !anzahl })),
      !anzahl && h("p", { "class": "neben" }, !ids.length ? "Kreuze mindestens ein Deck an." : e.modus === "faellig" ? "Heute ist nichts fällig. Neue Karten lernst du über „Alle“." : "Keine Karte zuletzt falsch beantwortet."));
  }

  /* ----- Karten: Lernen ----- */
  function kartenRueckseite(k, f, nachfragen) {
    return [md(k.antwort, f, "antwort"), liste("Muss drinstehen", k.pflicht, f), liste("Dafür gab es Abzug", k.fehler, f),
      nachfragen && (k.nachfragen || []).length > 0 && h("section", { "class": "abschnitt" }, h("h3", {}, "Nachfragen"), k.nachfragen.map(function (n) {
        return h("details", {}, zeile(n.f, f, "summary"), md(n.a, f));
      }))];
  }
  var tasten = null, offen = false;
  function zeigeLernen(f) {
    var s = S.sitzung[f]; if (!s) { location.replace("#/" + f + "/karten"); return; }
    while (s.pos < s.reihe.length && !D.karte[s.reihe[s.pos].id]) s.reihe.splice(s.pos, 1); // Karte gibt es nicht mehr
    var zur = zurKnopf("Übersicht", "#/" + f + "/karten"), vorige = knopf("‹ Vorige", function () {
      if (L.zurueck(s, S.karten)) { sichere("karten"); sichere("sitzung"); offen = false; zeige(); }
    }, "", { disabled: !s.log.length });
    if (s.pos >= s.reihe.length) {
      var erst = s.log.filter(function (l) { return !l.w; }), z = [0, 1, 2].map(function (n) { return erst.filter(function (l) { return l.note === n; }).length; });
      setze(kopf(zur, "", vorige), h("h1", {}, "Stapel durch"), h("p", {}, z[2] + " richtig · " + z[1] + " unsicher · " + z[0] + " falsch"),
        reihe(h("a", { "class": "knopf primaer", href: "#/" + f + "/karten", "data-zurueck": true }, "Zur Übersicht")));
      return;
    }
    var e = s.reihe[s.pos], k = D.karte[e.id];
    function bewerte(n) {
      L.schritt(s, S.karten, n, L.tagNr(), Date.now());
      sichere("karten"); sichere("sitzung"); offen = false; zeige();
    }
    function auf() { if (offen) return; offen = true; zeichne(); }
    function zeichne() {
      var frage = h("div", { "class": "frageblock", onclick: auf }, md(k.frage, f, "frage"), k.info && zeile(k.info, f, "p", "neben"));
      setze(kopf(zur, (s.pos + 1) + " / " + s.reihe.length, vorige), h("article", {}, e.w && h("p", { "class": "neben" }, "Wiederholung"), frage,
        offen ? [kartenRueckseite(k, f, true)] : knopf("Tippen für Antwort", auf, "tippflaeche")),
        offen && h("div", { "class": "unten" }, reihe(knopf("Falsch", function () { bewerte(0); }), knopf("Unsicher", function () { bewerte(1); }), knopf("Richtig", function () { bewerte(2); }))),
        h("p", { "class": "fuss" }, deckName(f, k.deck) + (k.gruppe ? " · " + k.gruppe : "")));
    }
    tasten = function (t) {
      if (!offen && (t === " " || t === "Enter")) { auf(); return true; }
      if (offen && "123".indexOf(t) >= 0) { bewerte(+t - 1); return true; }
      if (t === "ArrowLeft") { vorige.click(); return true; }
    };
    zeichne();
  }
  function deckName(f, id) { return (D.fach[f].karten.filter(function (d) { return d.id === id; })[0] || {}).name || ""; }

  /* ----- Deck-Ansicht und einzelne Karte ----- */
  var suche = {};
  function zeigeDeck(f, id) {
    var d = D.fach[f].karten.filter(function (x) { return x.id === id; })[0]; if (!d) { zeigeKarten(f, null, fachVon(f)); return; }
    var e = einst(f), box = h("div", { "class": "liste" }), such = suchfeld(function (q) { suche[id] = q; fuelle(); });
    such.value = suche[id] || "";
    function fuelle() {
      var q = suche[id] || "", treffer = d.karten.filter(function (k) {
        if (!k.suchtext) k.suchtext = T.klartext([k.frage, k.antwort, k.gruppe || ""].join(" ")).toLowerCase();
        return !q || k.suchtext.indexOf(q) >= 0;
      });
      box.textContent = "";
      if (!treffer.length) box.appendChild(h("p", { "class": "grau" }, "Keine Treffer."));
      gruppiert(treffer, function (k) {
        var p = S.karten[k.id], z = h("div", { "class": "zeile" + (e.aus[k.id] ? " aus" : "") }, haken(!e.aus[k.id], function (an) {
          if (an) delete e.aus[k.id]; else e.aus[k.id] = 1; sichere("einst"); z.classList.toggle("aus", !an); zaehl();
        }, null, "wahl"), h("a", { "class": "oeffnen", href: "#/" + f + "/karte/" + k.id }, h("span", { "class": "haupt" }, zeile(T.klartext(k.frage), f),
          (k.info || p) && h("span", { "class": "neben" }, [p && ["zuletzt falsch", "zuletzt unsicher", "zuletzt richtig"][p.l], k.info].filter(Boolean).join(" · ")))));
        return z;
      }).forEach(function (x) { box.appendChild(x); });
    }
    var zahlEl = h("span");
    function zaehl() { zahlEl.textContent = d.karten.filter(function (k) { return !e.aus[k.id]; }).length + " von " + d.karten.length + " an"; }
    function alle(an) { d.karten.forEach(function (k) { if (an) delete e.aus[k.id]; else e.aus[k.id] = 1; }); sichere("einst"); zaehl(); fuelle(); }
    zaehl(); fuelle();
    setze(kopf(zurKnopf("Karten", "#/" + f + "/karten"), "", zahlEl), h("h1", {}, d.name), h("p", { "class": "neben" }, "Haken: Karte wird abgefragt. Text antippen: Karte ansehen."),
      reihe(knopf("Alle an", function () { alle(true); }), knopf("Alle aus", function () { alle(false); })), reihe(such), box);
  }
  function zeigeKarte(f, id) {
    var k = D.karte[id]; if (!k) { location.replace("#/" + f + "/karten"); return; }
    var d = D.fach[f].karten.filter(function (x) { return x.id === k.deck; })[0], i = d.karten.indexOf(k), e = einst(f);
    function nach(n) { return function () { vorwaerts = true; location.replace("#/" + f + "/karte/" + d.karten[i + n].id); }; }
    setze(kopf(zurKnopf("Deck", "#/" + f + "/deck/" + d.id), (i + 1) + " / " + d.karten.length),
      h("article", {}, md(k.frage, f, "frage"), k.info && zeile(k.info, f, "p", "neben"), kartenRueckseite(k, f, true)),
      haken(!e.aus[id], function (an) { if (an) delete e.aus[id]; else e.aus[id] = 1; sichere("einst"); }, "Diese Karte abfragen"),
      reihe(knopf("‹ Vorige", nach(-1), "", { disabled: i === 0 }), knopf("Nächste ›", nach(1), "", { disabled: i === d.karten.length - 1 })));
  }

  /* ----- Aufgaben: Liste ----- */
  function gewaehlteTypen(f) {
    var e = einst(f), alle = typenVon(f).map(function (t) { return t.id; }), w = alle.filter(function (id) { return e.typen[id]; });
    return w.length ? w : alle;
  }
  function zeigeAufgaben(f, _, F) {
    var e = einst(f), mix = h("button", { type: "button", "class": "primaer", onclick: function () { delete S.uebung["mix:" + f]; geh("#/" + f + "/gemischt"); } });
    function beschrifte() {
      var n = typenVon(f).filter(function (t) { return e.typen[t.id]; }).length;
      mix.textContent = "Gemischt üben (" + (n ? mehr(n, "Typ", "Typen") : "alle Typen") + ")";
    }
    beschrifte();
    var offenMix = S.uebung["mix:" + f];
    setze(kopf(zurKnopf(F.kurz, "#/" + f)), h("h1", {}, "Aufgaben"), reihe(mix),
      offenMix && D.typ[offenMix.typ] && reihe(knopf("Gemischte Übung fortsetzen", function () { geh("#/" + f + "/gemischt"); })),
      h("p", { "class": "neben" }, "Häkchen: nur diese Typen mischen. Titel antippen: gezielt üben."),
      D.fach[f].aufgaben.map(function (a) {
        var kaesten = [];
        var alle = haken(a.typen.length && a.typen.every(function (t) { return e.typen[t.id]; }), function (an) {
          a.typen.forEach(function (t, i) { if (an) e.typen[t.id] = 1; else delete e.typen[t.id]; kaesten[i].firstChild.checked = an; }); sichere("einst"); beschrifte();
        }, null, "wahl");
        return h("section", {}, h("div", { "class": "zeile kopfzeile" }, alle, h("h2", {}, a.name)), gruppiert(a.typen, function (t) {
          var s = L.stand(t, S.aufgaben[t.id]), w = haken(!!e.typen[t.id], function (an) {
            if (an) e.typen[t.id] = 1; else delete e.typen[t.id]; sichere("einst"); beschrifte();
            alle.firstChild.checked = a.typen.every(function (x) { return e.typen[x.id]; });
          }, null, "wahl");
          kaesten.push(w);
          return h("div", { "class": "zeile" }, w, h("a", { "class": "oeffnen", href: "#/" + f + "/aufgabe/" + t.id },
            h("span", { "class": "haupt" }, zeile(t.titel, f), t.info && zeile(t.info, f, "span", "neben")),
            h("span", { "class": "rand neben" }, h("span", {}, s.gesehen + " von " + s.alle + " gesehen"), h("span", {}, s.geschafft + " geschafft"))));
        }));
      }));
  }

  /* ----- Aufgaben: eine Aufgabe -----
     u = {typ, key, wunsch, phase: 0 Aufgabe | 1 Ergebnis | 2 Lösungsweg, wahl: [], note} */
  function merke(typ, key, r) {
    var g = S.aufgaben[typ] || (S.aufgaben[typ] = {}), a = g[key];
    g[key] = { t: Date.now(), r: r === undefined ? (a ? a.r : null) : r }; sichere("aufgaben");
  }
  function zieheNeu(schluessel, typId, wunsch, ausser) {
    var v = L.zieheVariante(D.typ[typId], wunsch, S.aufgaben[typId], ausser);
    return (S.uebung[schluessel] = { typ: typId, key: v.key, wunsch: wunsch, phase: 0, wahl: [], note: null });
  }
  function variante(typ, key) { return typ && typ.varianten.filter(function (v) { return v.key === key; })[0]; }
  function zeigeAufgabe(f, typId) {
    if (!D.typ[typId]) { location.replace("#/" + f + "/aufgaben"); return; }
    aufgabe(f, "typ:" + typId, function () { return typId; });
  }
  function zeigeGemischt(f) {
    aufgabe(f, "mix:" + f, function (letzter) { return L.naechsterTyp(gewaehlteTypen(f), S.aufgaben, letzter); });
  }
  function aufgabe(f, schluessel, naechster) {
    var mix = schluessel.indexOf("mix:") === 0, e = einst(f), u = S.uebung[schluessel];
    if (!u || !variante(D.typ[u.typ], u.key) || (!mix && u.wunsch !== e.stufe && u.phase === 0)) { u = zieheNeu(schluessel, naechster(null), e.stufe); sichere("uebung"); }
    var t = D.typ[u.typ], v = variante(t, u.key), da = L.stufen(t);
    function speichern() { sichere("uebung"); }
    function neu() {
      if (u.phase === 0) merke(u.typ, u.key);
      var n = naechster(u.typ); zieheNeu(schluessel, n, e.stufe, n === u.typ ? u.key : null); speichern(); zeige();
    }
    function bewerte(r) { u.note = r; merke(u.typ, u.key, r); speichern(); zeige(true); }
    function ergebnis() {
      u.phase = 1;
      if (v.auswahl) u.note = L.gleicheMenge(u.wahl, v.richtig) ? 1 : 0;
      merke(u.typ, u.key, v.auswahl ? u.note : undefined); speichern(); zeige(true);
      var z = document.getElementById("ergebnis"); if (z) z.scrollIntoView({ block: "nearest" });
    }
    var rez = t.rezept && D.rezept[t.rezept];
    setze(kopf(zurKnopf("Aufgaben", "#/" + f + "/aufgaben"), "", rez && h("a", { "class": "knopf", href: "#/" + f + "/rezept/" + t.rezept }, "Rezept")),
      h("h1", { "class": "klein", html: T.rendereZeile(t.titel, optionen(f)) }), t.info && zeile(t.info, f, "p", "neben"),
      segment("Stufe", [1, 2, 3].map(function (s) { return [s, STUFE[s], da.indexOf(s) >= 0]; }), v.stufe, function (s) {
        if (s === v.stufe) return; e.stufe = s; sichere("einst"); zieheNeu(schluessel, u.typ, s); speichern(); zeige(true);
      }),
      h("article", {}, md(v.aufgabe, f, "aufgabe"), v.auswahl && auswahl(v, f, u.wahl, mehrfach(t), u.phase > 0, function (w) { u.wahl = w; speichern(); })),
      u.phase === 0 ? reihe(knopf("Neue Aufgabe", neu), knopf(v.auswahl ? "Prüfen" : "Ergebnis zeigen", ergebnis, "primaer"))
        : [h("section", { "class": "ergebnis", id: "ergebnis" }, h("h3", {}, v.auswahl ? (L.gleicheMenge(u.wahl, v.richtig) ? "Richtig" : "Nicht richtig") : "Ergebnis"), md(v.ergebnis, f)),
          u.phase === 1 ? reihe(knopf("Lösungsweg zeigen", function () { u.phase = 2; speichern(); zeige(true); })) : loesungsweg(v, f),
          reihe(knopf("Nicht geschafft", function () { bewerte(0); }, u.note === 0 ? "gewaehlt" : "", { "aria-pressed": String(u.note === 0) }),
            knopf("Geschafft", function () { bewerte(1); }, u.note === 1 ? "gewaehlt" : "", { "aria-pressed": String(u.note === 1) })),
          reihe(knopf("Neue Aufgabe", neu, u.note === null ? "" : "primaer"))]);
  }
  /* Mehrfachauswahl nur, wenn der Typ Varianten mit mehreren (oder keinen) richtigen Antworten hat */
  function mehrfach(t) { return t.varianten.some(function (v) { return v.richtig && v.richtig.length !== 1; }); }
  function auswahl(v, f, wahl, viele, geprueft, fn) {
    var box = h("div", { "class": "auswahl", role: viele ? "group" : "radiogroup" });
    function zeichne() {
      box.textContent = "";
      if (viele) box.appendChild(h("p", { "class": "neben" }, "Eine oder mehrere Antworten können richtig sein."));
      v.auswahl.forEach(function (a, i) {
        var an = wahl.indexOf(i) >= 0, ok = v.richtig.indexOf(i) >= 0, marke = geprueft ? (ok ? (an ? "richtig" : "wäre richtig") : an ? "falsch" : "") : "";
        box.appendChild(h("button", { type: "button", role: viele ? "checkbox" : "radio", "aria-checked": String(an), disabled: geprueft,
          "class": "option" + (viele ? " viele" : "") + (geprueft && ok ? " ok" : "") + (geprueft && an && !ok ? " nein" : ""), onclick: function () {
            wahl = viele ? (an ? wahl.filter(function (x) { return x !== i; }) : wahl.concat(i)) : [i]; fn(wahl); zeichne(); passeAn(box);
          } }, h("span", { "class": "marke" }), zeile(a, f, "span", "wort"), marke && h("span", { "class": "neben" }, marke)));
      });
    }
    zeichne(); return box;
  }
  function loesungsweg(v, f) {
    var schritte = v.loesung.map(function (s, i) {
      return h("details", { "class": "schritt" }, zeile((i + 1) + ". " + (s.titel || "Schritt"), f, "summary"), md(s.text, f));
    });
    if (schritte.length === 1) { schritte[0].open = true; return h("section", { "class": "weg" }, h("h3", {}, "Lösungsweg"), schritte); }
    return h("section", { "class": "weg" }, h("h3", {}, "Lösungsweg"), schritte, reihe(knopf("Nächster Schritt", function () {
      var n = schritte.filter(function (s) { return !s.open; })[0]; if (n) n.open = true;
    }), knopf("Alle Schritte", function () { var zu = schritte.some(function (s) { return !s.open; }); schritte.forEach(function (s) { s.open = zu; }); })));
  }

  /* ----- Rezepte ----- */
  function zeigeRezepte(f, _, F) {
    var box = h("div"), such = suchfeld(function (q) { suche["r:" + f] = q; fuelle(); }); such.value = suche["r:" + f] || "";
    function fuelle() {
      var q = suche["r:" + f] || "", dateien = D.fach[f].rezepte, n = 0; box.textContent = "";
      dateien.forEach(function (d) {
        var treffer = d.rezepte.filter(function (r) {
          if (!r.suchtext) r.suchtext = T.klartext([r.titel, r.gruppe || "", r.text].join(" ")).toLowerCase();
          return !q || r.suchtext.indexOf(q) >= 0;
        });
        n += treffer.length; if (!treffer.length) return;
        box.appendChild(h("section", {}, dateien.length > 1 && h("h2", {}, d.name), h("div", { "class": "liste" }, gruppiert(treffer, function (r) {
          return h("a", { "class": "zeile", href: "#/" + f + "/rezept/" + r.id }, h("span", { "class": "haupt" }, zeile(r.titel, f), r.info && zeile(r.info, f, "span", "neben")), h("span", { "class": "pfeil" }, "›"));
        }))));
      });
      if (!n) box.appendChild(h("p", { "class": "grau" }, "Keine Treffer."));
    }
    fuelle();
    setze(kopf(zurKnopf(F.kurz, "#/" + f)), h("h1", {}, "Rezepte"), reihe(such), box);
  }
  function zeigeRezept(f, id) {
    var r = D.rezept[id]; if (!r) { location.replace("#/" + f + "/rezepte"); return; }
    var alle = rezepteVon(f), i = alle.indexOf(r), typen = typenVon(f).filter(function (t) { return t.rezept === id; });
    function nach(n) { return function () { vorwaerts = true; location.replace("#/" + f + "/rezept/" + alle[i + n].id); }; }
    setze(kopf(zurKnopf("Rezepte", "#/" + f + "/rezepte"), (i + 1) + " / " + alle.length), zeile(r.titel, f, "h1"), r.info && zeile(r.info, f, "p", "neben"), h("article", {}, md(r.text, f)),
      typen.map(function (t) { return reihe(h("a", { "class": "knopf primaer", href: "#/" + f + "/aufgabe/" + t.id }, typen.length === 1 ? "Aufgabe dazu" : zeile("Aufgabe dazu: " + t.titel, f))); }),
      reihe(knopf("‹ Voriges", nach(-1), "", { disabled: i === 0 }), knopf("Nächstes ›", nach(1), "", { disabled: i === alle.length - 1 })));
  }

  /* ----- Probetest -----
     lauf = {fach, test, aufgaben: [{typ,key | karte, punkte, wahl, p}], rest (s, wenn angehalten), ende (Zeitpunkt, wenn läuft), start, fertig, dauer} */
  function summe(t) { return t.slots.reduce(function (s, x) { return s + (x.punkte || 0); }, 0); }
  function testVon(f, id) { return testsVon(f).filter(function (t) { return t.id === id; })[0]; }
  function verlaufZeilen(f, id) {
    return S.verlauf.filter(function (v) { return v.fach === f && (!id || v.id === id); }).map(function (v) {
      var d = new Date(v.t);
      return h("tr", {}, h("td", {}, ("0" + d.getDate()).slice(-2) + "." + ("0" + (d.getMonth() + 1)).slice(-2) + "." + d.getFullYear()), !id && h("td", {}, v.titel),
        h("td", { "class": "rechts" }, zahl(v.punkte) + " / " + zahl(v.max) + " P"), h("td", { "class": "rechts" }, Math.round(100 * v.punkte / v.max) + " %"), h("td", { "class": "rechts" }, Math.round(v.dauer / 60) + " min"));
    });
  }
  function zeigeTests(f, _, F) {
    var l = S.lauf, alt = verlaufZeilen(f);
    setze(kopf(zurKnopf(F.kurz, "#/" + f)), h("h1", {}, "Probetest"),
      l && reihe(knopf(l.fertig ? "Auswertung fortsetzen" : "Laufenden Test fortsetzen", function () { geh("#/" + l.fach + "/testlauf"); }, "primaer")),
      h("nav", { "class": "liste" }, testsVon(f).map(function (t) {
        return h("a", { "class": "zeile hoch", href: "#/" + f + "/test/" + t.id }, h("span", { "class": "haupt" }, h("span", { "class": "titel" }, t.titel),
          h("span", { "class": "neben" }, [t.minuten + " min", mehr(t.slots.length, "Aufgabe", "Aufgaben"), zahl(summe(t)) + " P"].join(" · "))), h("span", { "class": "pfeil" }, "›"));
      })),
      alt.length > 0 && h("section", {}, h("h2", {}, "Letzte Versuche"), h("div", { "class": "tabelle" }, h("table", { "class": "verlauf" }, h("tbody", {}, alt.slice(0, 10))))));
  }
  function zeigeTest(f, id) {
    var t = testVon(f, id); if (!t) { location.replace("#/" + f + "/tests"); return; }
    var alt = verlaufZeilen(f, id), a = L.zieheTest(t, D.typ, D.karte, S.aufgaben);
    setze(kopf(zurKnopf("Probetests", "#/" + f + "/tests")), h("h1", {}, t.titel),
      h("p", {}, t.minuten + " Minuten · " + mehr(t.slots.length, "Aufgabe", "Aufgaben") + " · " + zahl(summe(t)) + " Punkte"), t.hinweis && md(t.hinweis, f),
      h("p", { "class": "neben" }, "Du rechnest auf Papier. Nach dem Abgeben siehst du Ergebnisse und Lösungswege und trägst deine Punkte selbst ein."),
      reihe(knopf("Start", function () {
        if (S.lauf && !confirm("Es läuft noch ein anderer Test. Verwerfen und neu starten?")) return;
        S.lauf = { fach: f, test: id, aufgaben: a, start: Date.now(), ende: Date.now() + t.minuten * 60000, rest: null, fertig: false };
        sichere("lauf"); geh("#/" + f + "/testlauf");
      }, "primaer", { disabled: !a.length })),
      alt.length > 0 && h("section", {}, h("h2", {}, "Letzte Versuche"), h("div", { "class": "tabelle" }, h("table", { "class": "verlauf" }, h("tbody", {}, alt.slice(0, 10))))));
  }
  function zeitText(s) { var m = Math.abs(s); return (s < 0 ? "+" : "") + Math.floor(m / 60) + ":" + ("0" + Math.floor(m % 60)).slice(-2); }
  function zeigeTestlauf(f) {
    var l = S.lauf, t = l && l.fach === f && testVon(f, l.test);
    if (!t) { location.replace("#/" + f + "/tests"); return; }
    if (l.fertig) { auswertung(f, l, t); return; }
    function rest() { return l.rest !== null ? l.rest : Math.round((l.ende - Date.now()) / 1000); }
    var anz = h("span", { "class": "uhr", role: "timer" });
    function tick() { var r = rest(); anz.textContent = (r < 0 ? "Zeit um " : "") + zeitText(r); }
    function verwerfe() { if (confirm("Diesen Versuch verwerfen?")) { S.lauf = null; sichere("lauf"); location.replace("#/" + f + "/tests"); } }
    var pause = l.rest !== null;
    setze(h("div", { "class": "oben" }, kopf(knopf(pause ? "Weiter" : "Pause", function () {
      if (l.rest === null) l.rest = rest(); else { l.ende = Date.now() + l.rest * 1000; l.rest = null; }
      sichere("lauf"); zeige(true);
    }), anz, knopf("Abgeben", function () {
      if (!confirm("Abgeben und Lösungen ansehen?")) return;
      l.dauer = t.minuten * 60 - rest(); l.fertig = true;
      l.aufgaben.forEach(function (a) { if (a.typ) { merke(a.typ, a.key); var v = variante(D.typ[a.typ], a.key); if (v && v.auswahl) a.p = L.gleicheMenge(a.wahl || [], v.richtig) ? a.punkte : 0; } });
      sichere("lauf"); zeige();
    }, "primaer"))),
      h("h1", {}, t.titel), t.hinweis && md(t.hinweis, f, "neben"),
      pause ? h("p", { "class": "leer" }, "Pause. Die Aufgaben sind ausgeblendet, die Uhr steht.") : l.aufgaben.map(function (a, i) {
        return h("section", { "class": "testaufgabe" }, testkopf(i, a), testtext(f, a, false));
      }), reihe(knopf("Verwerfen", verwerfe)));
    tick(); uhr = setInterval(tick, 500);
  }
  function testkopf(i, a) { return h("div", { "class": "testkopf" }, h("h2", {}, "Aufgabe " + (i + 1)), h("span", { "class": "neben" }, zahl(a.punkte) + " P")); }
  function testtext(f, a, geprueft) {
    if (a.karte) return D.karte[a.karte] ? md(D.karte[a.karte].frage, f) : h("p", {}, "Karte gibt es nicht mehr.");
    var t = D.typ[a.typ], v = variante(t, a.key); if (!v) return h("p", {}, "Aufgabe gibt es nicht mehr.");
    return [md(v.aufgabe, f, "aufgabe"), v.auswahl && auswahl(v, f, a.wahl || [], mehrfach(t), geprueft, function (w) { a.wahl = w; sichere("lauf"); })];
  }
  function auswertung(f, l, t) {
    var max = l.aufgaben.reduce(function (s, a) { return s + a.punkte; }, 0), sum = h("span", { "class": "mitte summe" });
    function rechne() { var p = l.aufgaben.reduce(function (s, a) { return s + (a.p || 0); }, 0); sum.textContent = zahl(p) + " / " + zahl(max) + " P · " + Math.round(100 * p / max) + " %"; return p; }
    function punkte(a) {
      var wert = h("output", {}, "");
      function setz(p) { a.p = Math.max(0, Math.min(a.punkte, p)); wert.textContent = zahl(a.p) + " P"; sichere("lauf"); rechne(); }
      wert.textContent = a.p === undefined ? "– P" : zahl(a.p) + " P";
      return h("div", {}, h("h3", {}, "Deine Punkte"), h("div", { "class": "reihe punkte" }, knopf("0", function () { setz(0); }, "", { "aria-label": "Keine Punkte" }), knopf("−½", function () { setz((a.p || 0) - 0.5); }, "", { "aria-label": "Halber Punkt weniger" }), wert,
        knopf("+½", function () { setz((a.p || 0) + 0.5); }, "", { "aria-label": "Halber Punkt mehr" }), knopf("Alle", function () { setz(a.punkte); }, "", { "aria-label": "Volle Punktzahl" })));
    }
    setze(kopf(zurKnopf("Probetests", "#/" + f + "/tests")), h("h1", {}, "Auswertung"), h("p", { "class": "neben" }, t.titel + " · " + Math.max(1, Math.round(l.dauer / 60)) + " von " + t.minuten + " min"),
      l.aufgaben.map(function (a, i) {
        var k = a.karte && D.karte[a.karte], v = a.typ && variante(D.typ[a.typ], a.key), rez = v && D.typ[a.typ].rezept;
        return h("section", { "class": "testaufgabe" }, testkopf(i, a), testtext(f, a, true),
          k && h("div", { "class": "ergebnis" }, h("h3", {}, "Antwort"), kartenRueckseite(k, f, false)),
          v && h("div", { "class": "ergebnis" }, h("h3", {}, "Ergebnis"), md(v.ergebnis, f)), v && loesungsweg(v, f),
          rez && D.rezept[rez] && h("p", {}, h("a", { href: "#/" + f + "/rezept/" + rez }, "Rezept dazu")), punkte(a));
      }),
      h("div", { "class": "unten" }, h("div", { "class": "reihe" }, sum, knopf("Speichern", function () {
        var p = rechne();
        S.verlauf.unshift({ t: Date.now(), fach: f, id: t.id, titel: t.titel, punkte: p, max: max, dauer: l.dauer });
        l.aufgaben.forEach(function (a) { if (a.typ && a.p !== undefined) merke(a.typ, a.key, a.p >= a.punkte / 2 ? 1 : 0); });
        S.lauf = null; sichere("verlauf"); sichere("lauf"); location.replace("#/" + f + "/test/" + t.id);
      }, "primaer"))));
    rechne();
  }

  var ANSICHTEN = { karten: zeigeKarten, lernen: zeigeLernen, deck: zeigeDeck, karte: zeigeKarte, aufgaben: zeigeAufgaben, aufgabe: zeigeAufgabe, gemischt: zeigeGemischt,
    rezepte: zeigeRezepte, rezept: zeigeRezept, tests: zeigeTests, test: zeigeTest, testlauf: zeigeTestlauf, weglassen: zeigeWeglassen };

  /* ========== 5 Vollbild für Bilder: −/+, zwei Finger, Doppeltipp ========== */
  var vb = document.getElementById("vollbild"), vbI = document.getElementById("vb-inhalt"), vbB = vbI.firstElementChild, zoom = 1;
  function setzeZoom(z, x, y) {
    var alt = zoom, r = vbI.getBoundingClientRect(); z = Math.max(0.5, Math.min(6, z));
    x = x === undefined ? r.width / 2 : x - r.left; y = y === undefined ? r.height / 2 : y - r.top;
    var px = (vbI.scrollLeft + x) / alt, py = (vbI.scrollTop + y) / alt;
    zoom = z; vbB.style.width = vbB.dataset.basis * z + "px"; vbI.scrollLeft = px * z - x; vbI.scrollTop = py * z - y;
  }
  function oeffneBild(img) {
    vbB.src = img.src; vbB.alt = img.alt; vb.hidden = false; document.body.style.overflow = "hidden";
    var v = (img.naturalWidth || 1) / (img.naturalHeight || 1), b = vbI.clientWidth - 32, ho = vbI.clientHeight - 32;
    vbB.dataset.basis = Math.max(200, Math.min(b, ho * v)); zoom = 1; setzeZoom(1);
    history.pushState({ vollbild: 1 }, "");
  }
  function schliesseBild() { vb.hidden = true; document.body.style.overflow = ""; }
  window.addEventListener("popstate", function () { if (!vb.hidden) schliesseBild(); });
  document.getElementById("vb-zu").onclick = function () { history.back(); };
  document.getElementById("vb-kleiner").onclick = function () { setzeZoom(zoom / 1.4); };
  document.getElementById("vb-groesser").onclick = function () { setzeZoom(zoom * 1.4); };
  vbI.addEventListener("dblclick", function (e) { setzeZoom(zoom > 1.2 ? 1 : 2.5, e.clientX, e.clientY); });
  var griff = null;
  function abstand(e) { return Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY); }
  vbI.addEventListener("touchstart", function (e) { if (e.touches.length === 2) griff = { d: abstand(e), z: zoom }; }, { passive: true });
  vbI.addEventListener("touchmove", function (e) {
    if (!griff || e.touches.length !== 2) return; e.preventDefault();
    setzeZoom(griff.z * abstand(e) / griff.d, (e.touches[0].clientX + e.touches[1].clientX) / 2, (e.touches[0].clientY + e.touches[1].clientY) / 2);
  }, { passive: false });
  vbI.addEventListener("touchend", function (e) { if (e.touches.length < 2) griff = null; });

  /* ========== 6 Start ========== */
  app.addEventListener("click", function (e) {
    var b = e.target.closest && e.target.closest("figure.bild img"); if (b) { e.stopPropagation(); oeffneBild(b); return; }
    var a = e.target.closest && e.target.closest("a[href^='#']"); if (a && !a.hasAttribute("data-zurueck")) vorwaerts = true;
  }, true);
  app.addEventListener("toggle", function (e) { if (e.target.open) passeAn(e.target); }, true);
  document.addEventListener("keydown", function (e) {
    if (!vb.hidden) { if (e.key === "Escape") history.back(); return; }
    if (e.ctrlKey || e.metaKey || e.altKey || /^(INPUT|TEXTAREA)$/.test(e.target.tagName)) return;
    if (/^(BUTTON|A|SUMMARY)$/.test(e.target.tagName) && (e.key === " " || e.key === "Enter")) return;
    if (tasten && tasten(e.key)) e.preventDefault();
  });
  window.addEventListener("hashchange", function () { zeige(); });
  var breite = window.innerWidth;
  window.addEventListener("resize", function () { if (window.innerWidth !== breite) { breite = window.innerWidth; passeAn(app); } });
  if (document.fonts && document.fonts.addEventListener) document.fonts.addEventListener("loadingdone", function () { passeAn(app); });

  var neuLaden = false;
  if ("serviceWorker" in navigator) {
    var hatteSw = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.register("sw.js").then(function () { return navigator.serviceWorker.ready; }).then(function (r) {
      huelleBereit = true; zeigeStatus(); if (r.active) r.active.postMessage("pruefe");
      return r.update(); // sofort nach einer neuen App-Fassung sehen
    }).catch(function () {});
    // Neue App-Fassung: auf der Startseite sofort neu laden, sonst beim nächsten Besuch der Startseite
    navigator.serviceWorker.addEventListener("controllerchange", function () {
      if (!hatteSw) { hatteSw = true; return; }
      neuLaden = true; if (!location.hash || location.hash === "#/") zeigeStart();
    });
  }
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {});

  var gespeichert = null;
  ladeGespeichert().then(function (idx) { gespeichert = idx; if (idx) zeige(); return aktualisiere(idx); });
  window.addEventListener("online", function () { if (!D.komplett || D.text) aktualisiere(D.komplett ? gespeichert : null); });
})();
