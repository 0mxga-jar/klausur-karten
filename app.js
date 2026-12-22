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
    einst: lade("einst", {}),       // je Fach: Decks, ausgeschaltete Karten, Modus, Stufe, angekreuzte Typen, neue Karten pro Tag
    sitzung: lade("sitzung", {}),   // je Fach: laufender Kartenstapel; „<fach>/schwach“: Stapel aus „Schwächen“
    uebung: lade("uebung", {}),     // offene Aufgabe: „typ:<id>“, „mix:<fach>“, „fehler:<fach>“
    lauf: lade("lauf", null),       // laufender Probetest
    meldung: ""
  };
  function einst(f) {
    var e = S.einst[f] || (S.einst[f] = {});
    e.decks = e.decks || {}; e.aus = e.aus || {}; e.typen = e.typen || {};
    e.auf = e.auf || {}; e.gelesen = e.gelesen || {}; if (e.neu === undefined) e.neu = 20; if (e.mischen === undefined) e.mischen = true; e.stufe = e.stufe || 2;
    return e;
  }

  /* ========== 2 Inhalte laden ==========
     daten/index.json nennt jede Datei mit Hash. Den Cache „kk-daten“ füllt der Service Worker im Hintergrund (sw.js, lade()).
     Hier: Start mit dem gespeicherten Index, JSON je Fach erst beim Öffnen des Fachs lesen, Bilder erst bei Anzeige. */
  var D = { idx: null, faecher: [], fach: {}, typ: {}, karte: {}, rezept: {}, bild: {}, stand: "", komplett: false, laedt: false, prozent: 0, fehlt: 0, netz: true };
  var INDEX = "daten/index.json", neuerIndex = null, unterwegs = {};
  var speicher = window.caches ? caches.open("kk-daten").catch(function () { return null; }) : Promise.resolve(null);
  function adresse(e) { return "daten/" + e.datei + "?h=" + e.hash; }
  function alsJson(r) { if (!r.ok) throw new Error("HTTP " + r.status); return r.json(); }
  function liesJson(e) {
    return speicher.then(function (c) { return c ? c.match(adresse(e)) : null; }).then(function (r) { return r || fetch(adresse(e)); }).then(alsJson).catch(function () { return null; });
  }
  function gespeicherterIndex() { return speicher.then(function (c) { return c ? c.match(INDEX) : null; }).then(function (r) { return r ? r.json() : null; }).catch(function () { return null; }); }
  function rang(a) { return typeof a.reihenfolge === "number" ? a.reihenfolge : 99; } // 0 ist erlaubt: „Überblick“ steht ganz oben
  function nachReihenfolge(a, b) { return rang(a) - rang(b) || (a.id < b.id ? -1 : 1); }

  function uebernimm(idx) {
    return liesJson(idx.dateien.filter(function (e) { return e.art === "faecher"; })[0]).then(function (j) {
      if (!j) throw new Error("Fächerliste fehlt");
      D.idx = idx; D.faecher = j.faecher; D.stand = idx.stand || ""; D.komplett = !!idx.komplett;
      D.fach = {}; D.typ = {}; D.karte = {}; D.rezept = {}; D.bild = {};
      (idx.bilder || []).forEach(function (b) { D.bild[b.datei] = b; });
    });
  }
  function ladeFach(f) {
    if (D.fach[f]) return Promise.resolve();
    if (unterwegs[f]) return unterwegs[f];
    var idx = D.idx;
    return (unterwegs[f] = Promise.all(idx.dateien.filter(function (e) { return e.fach === f; }).map(liesJson)).then(function (teile) {
      delete unterwegs[f];
      if (D.idx !== idx) return ladeFach(f);
      baueFach(f, teile);
    }));
  }
  /* Gleiche Gruppen zusammenziehen (in der Reihenfolge ihres ersten Auftretens), sonst steht eine Überschrift mehrfach in der Liste */
  function nachGruppen(liste) {
    var rang = {}, n = 0;
    liste.forEach(function (x) { var g = x.gruppe || ""; if (rang[g] === undefined) rang[g] = n++; });
    return liste.map(function (x, i) { return [x, i]; }).sort(function (a, b) { return rang[a[0].gruppe || ""] - rang[b[0].gruppe || ""] || a[1] - b[1]; }).map(function (p) { return p[0]; });
  }
  /* Aus den Dateien eines Fachs die Nachschlagetabellen bauen */
  function baueFach(f, teile) {
    var F = D.fach[f] = { karten: [], aufgaben: [], rezepte: [], tests: [], weglassen: [], fehlt: 0 };
    teile.forEach(function (j) {
      if (!j) { F.fehlt++; return; }
      if (!Array.isArray(F[j.art])) return;
      F[j.art].push(j);
      if (j.art === "karten") { j.karten = nachGruppen(j.karten || []); j.karten.forEach(function (k) { k.deck = j.id; k.fehlerTitel = j.fehlerTitel || "Typische Fehler"; D.karte[k.id] = k; }); }
      if (j.art === "rezepte") { j.rezepte = nachGruppen(j.rezepte || []); j.rezepte.forEach(function (r) { D.rezept[r.id] = r; }); }
      if (j.art === "aufgaben") {
        // „nurTest“: Typ kommt nur in Probetests vor (Generalprobe), nicht in Liste, Gemischt, Schwächen und Zählungen
        j.alle = (j.typen || []).filter(function (t) { return t.varianten && t.varianten.length; });
        j.alle.forEach(function (t) { t.varianten.forEach(function (v) { v.key = L.schluessel(v); }); D.typ[t.id] = t; });
        j.typen = j.alle.filter(function (t) { return !t.nurTest; });
      }
    });
    ["karten", "aufgaben", "rezepte", "tests", "weglassen"].forEach(function (a) { F[a].sort(nachReihenfolge); });
  }
  function vergissUnvollstaendige() { Object.keys(D.fach).forEach(function (f) { if (D.fach[f].fehlt) delete D.fach[f]; }); }

  /* ----- Gespräch mit dem Service Worker ----- */
  var zuletztGehoert = 0, zuletztGeprueft = 0;
  function stosseAn() {
    if (!("serviceWorker" in navigator)) return;
    navigator.serviceWorker.ready.then(function (r) {
      if (!r.active) return;
      zuletztGehoert = zuletztGeprueft = Date.now();
      if (!D.komplett) { D.laedt = true; zeigeStatus(); if (r.sync) r.sync.register("lade").catch(function () {}); }
      r.active.postMessage("lade");
    });
  }
  function nachricht(m) {
    if (!m || !m.art) return;
    zuletztGehoert = Date.now();
    if (m.art === "stand") { D.laedt = true; D.prozent = m.prozent; zeigeStatus(); }
    if (m.art !== "fertig") return;
    D.laedt = false; D.fehlt = m.fehlt || 0; D.netz = m.netz !== false; zeigeStatus();
    if (m.komplett) gespeicherterIndex().then(function (idx) {
      if (!idx || !idx.komplett) return;
      if (D.idx && D.idx.version === idx.version) { // nur der Rest ist dazugekommen
        var war = D.komplett; D.komplett = true; zeigeStatus(); if (war) return;
        vergissUnvollstaendige();
      } else neuerIndex = idx;
      if (!beschaeftigt()) zeige(true);
    });
  }
  /* Läuft gerade Karte, Aufgabe oder Test? Dann die Inhalte nicht unter den Fingern austauschen. */
  function beschaeftigt() { var m = /^#\/([^/]+)\/(lernen|aufgabe|gemischt|fehler|testlauf)(\/|$)/.exec(location.hash); return !!m && !!D.fach[m[1]] && !D.fach[m[1]].fehlt; }
  function starte() {
    D.text = "";
    return gespeicherterIndex().then(function (idx) { if (!idx) throw new Error("noch nichts da"); return uebernimm(idx); })
      .catch(function () { return fetch(INDEX, { cache: "no-store" }).then(alsJson).then(function (idx) { idx.komplett = false; return uebernimm(idx); }); })
      .catch(function () { D.text = "Beim ersten Öffnen braucht die App eine Internetverbindung."; })
      .then(function () { zeige(); stosseAn(); });
  }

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
    function eintrag(p) { return D.bild[fach + "/" + p]; }
    return { katex: window.katex, bild: function (p) { var e = eintrag(p); return e ? adresse(e) : "daten/" + fach + "/" + p; }, mass: function (p) { return (eintrag(p) || {}).v; } };
  }
  function md(text, fach, klasse) { return h("div", { "class": "text " + (klasse || ""), html: T.rendere(text, optionen(fach)) }); }
  function zeile(text, fach, tag, klasse) { return h(tag || "span", { "class": klasse, html: T.rendereZeile(text, optionen(fach)) }); }
  /* Graue Info-Zeile: „·“ und „4 P“ nie allein in die nächste Zeile rutschen lassen */
  function info(text, fach, tag, klasse) { return text ? zeile(text.replace(/ · /g, "\u00a0· ").replace(/(\d) P(?![\wäöü])/g, "$1\u00a0P"), fach, tag || "span", klasse || "neben") : null; }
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
  /* „Claude fragen“: Aufgabe, Karte oder Rezept als Text teilen (Handy: Teilen-Menü, dort Claude wählen) oder kopieren. teile: [[Überschrift, Text], …] */
  function fragText(f, bitte, teile) {
    var F = fachVon(f), t = teile.filter(function (x) { return x[1]; }).map(function (x) { return "## " + x[0] + "\n" + x[1]; }).join("\n\n"), bilder = /!\[/.test(t);
    return "Ich lerne für die Klausur „" + (F.voll || F.name) + "“ (TU Berlin, 3. Semester). " + bitte + (bilder ? " Bilder sind hier nur als Beschreibung dabei. Wenn du eins sehen musst, sag es mir, dann schicke ich einen Screenshot." : "") +
      "\n\n" + t.replace(/!\[([^\]]*)\]\([^)]*\)/g, "[Bild: $1]") + "\n\n## Meine Frage\n";
  }
  function fragKnopf(bau) {
    var k = knopf("Claude fragen", function () {
      var t = bau();
      function kopiere() {
        return navigator.clipboard.writeText(t).then(function () { k.textContent = "Kopiert, jetzt bei Claude einfügen"; }).catch(function () { k.textContent = "Kopieren ging nicht"; })
          .then(function () { setTimeout(function () { k.textContent = "Claude fragen"; }, 4000); });
      }
      if (navigator.share && window.matchMedia("(pointer: coarse)").matches) navigator.share({ text: t }).catch(function (e) { if (e.name !== "AbortError") kopiere(); });
      else kopiere();
    }, "still");
    return h("p", { "class": "fragen" }, k);
  }
  function wegText(v) { return (v.loesung || []).map(function (x) { return "**" + (x.titel || "Schritt") + "**\n" + x.text; }).join("\n\n"); }
  function fragAufgabe(f, t, v, mitLoesung) {
    return fragKnopf(function () {
      return fragText(f, mitLoesung() ? "Ich verstehe diese Aufgabe oder ihre Lösung nicht ganz. Erkläre sie mir in normaler Sprache und Schritt für Schritt." : "Ich komme bei dieser Aufgabe nicht weiter. Gib mir zuerst nur einen Tipp für den Anfang, noch nicht die ganze Lösung.",
        [["Aufgabe (" + T.klartext(t.titel) + ")", v.aufgabe + (v.auswahl ? "\n\n" + v.auswahl.map(function (a) { return "- " + a; }).join("\n") : "")], ["Ergebnis", mitLoesung() && v.ergebnis], ["Lösungsweg", mitLoesung() && wegText(v)]]);
    });
  }
  function fragKarte(f, k) {
    return fragKnopf(function () { return fragText(f, "Ich verstehe diese Karteikarte nicht ganz. Erkläre sie mir in normaler Sprache.", [["Frage", k.frage], ["Antwort", k.antwort]]); });
  }
  function datum(iso) { var p = iso.split("-"); return p[2] + "." + p[1] + "." + p[0]; }
  function inTagen(n) { return n === 0 ? "heute" : n === 1 ? "morgen" : "in " + n + " Tagen"; }
  function mehr(n, eins, viele) { return n + " " + (n === 1 ? eins : viele); }
  function zahl(x) { return String(Math.round(x * 100) / 100).replace(".", ","); }
  function geh(ziel) { vorwaerts = true; location.hash = ziel; }
  /* Eigener Verlauf: Nummer je Eintrag in history.state, Adresse dazu in „weg“. Damit gehen die „‹ Zurück“-Knöpfe wirklich
     zurück (statt einen neuen Eintrag anzulegen), und die Zurück-Taste des Handys läuft nie im Kreis. */
  var pos = 0, weg = {}, ersetzt = false;
  function merkeWeg(erstes) {
    var st = history.state;
    if (st && typeof st.i === "number") { pos = st.i; if (erstes) { try { weg = JSON.parse(sessionStorage.getItem("kk.weg")) || {}; } catch (e) { weg = {}; } } }
    else { if (!ersetzt) pos++; try { history.replaceState({ i: pos }, ""); } catch (e) {} }
    ersetzt = false; weg[pos] = location.hash || "#/";
    Object.keys(weg).forEach(function (k) { if (+k > pos) delete weg[k]; });
    try { sessionStorage.setItem("kk.weg", JSON.stringify(weg)); } catch (e) {}
  }
  function davor() { return weg[pos - 1] || ""; }
  function ersetze(ziel) { if ((location.hash || "#/") === ziel) return; if (davor() === ziel) { history.back(); return; } ersetzt = true; location.replace(ziel); }
  function gruppiert(eintraege, bau, ohneTitel) {
    var aus = [], g = null;
    eintraege.forEach(function (e) {
      if ((e.gruppe || "") !== g) { g = e.gruppe || ""; if (g && !ohneTitel) aus.push(h("h3", { "class": "gruppe" }, g)); }
      aus.push(bau(e));
    });
    return aus;
  }
  function suchfeld(fn) {
    var i = h("input", { type: "search", placeholder: "Suchen", "aria-label": "Suchen", autocomplete: "off", oninput: function () { fn(i.value.trim().toLowerCase()); } });
    return i;
  }
  /* Einzeilig, was einzeilig geht: Überschriften (bis 18 px) und Knopfreihen (bis 80 %) etwas verkleinern.
     Alle Knöpfe einer Reihe bekommen dieselbe Größe. Erst alles messen, dann alles setzen. */
  function textbreite(e) { var g = document.createRange(); g.selectNodeContents(e); return g.getBoundingClientRect().width; }
  function passeZeilenAn(w) {
    var titel = w.querySelectorAll("h1, .einzeilig"), reihen = w.querySelectorAll(".reihe, .leiste, .segment"), setzen = [];
    titel.forEach(function (t) { t.style.fontSize = ""; }); reihen.forEach(function (x) { x.style.removeProperty("--kf"); });
    w.classList.add("messen");
    titel.forEach(function (t) {
      if (!t.clientWidth) return;
      var p = t.clientWidth / (textbreite(t) + 1), g0 = parseFloat(getComputedStyle(t).fontSize), g = g0 * p;
      // Überschriften bis 17 px, Listentitel bis 84 %: was dann noch nicht passt, bricht ausgeglichen um
      if (p < 1 && (t.tagName === "H1" ? g >= 17 : p >= 0.84)) setzen.push(function () { t.style.fontSize = Math.floor(g * 10) / 10 + "px"; });
    });
    reihen.forEach(function (x) {
      var p = 1;
      Array.prototype.forEach.call(x.children, function (k) {
        if (!/^(BUTTON|A)$/.test(k.tagName) || !k.clientWidth) return;
        var st = getComputedStyle(k); p = Math.min(p, (k.clientWidth - parseFloat(st.paddingLeft) - parseFloat(st.paddingRight)) / (textbreite(k) + 1));
      });
      if (p < 1 && p >= 0.8) setzen.push(function () { x.style.setProperty("--kf", Math.floor(p * 100) / 100); });
    });
    w.classList.remove("messen");
    setzen.forEach(function (f) { f(); });
  }
  /* Breite Formeln: erst bis 80 % verkleinern, danach im eigenen Kasten scrollen */
  function passeAn(w) {
    passeZeilenAn(w || app);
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
    // Breite Tabelle: erste Spalte bleibt beim Schieben stehen, wenn sie höchstens den halben Kasten braucht
    (w || app).querySelectorAll(".tabelle").forEach(function (k) { var z = k.querySelector("tr > *"); k.classList.toggle("fix", k.classList.contains("weiter") && !k.querySelector(".verlauf") && !!z && z.offsetWidth <= k.clientWidth / 2); });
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
    if (neuerIndex && !beschaeftigt()) { var idx = neuerIndex; neuerIndex = null; uebernimm(idx).catch(function () {}).then(function () { zeige(true); }); return; }
    var hash = location.hash || "#/", teile = hash.slice(2).split("/").map(decodeURIComponent).filter(Boolean);
    var y = window.scrollY;
    if (teile[0] && fachVon(teile[0]) && !D.fach[teile[0]]) {
      var warten = setTimeout(function () { setze(kopf(zurKnopf("Fächer", "#/")), h("p", { "class": "grau" }, "Lädt …")); }, 250);
      ladeFach(teile[0]).then(function () { clearTimeout(warten); if ((location.hash || "#/") === hash) zeige(bleibe); });
      return;
    }
    if (letzte !== hash) offen = false;
    if (letzte !== null && letzte !== hash) rollen[letzte] = rollen["y"] || 0;
    var f = teile[0] && fachVon(teile[0]), ansicht = f && (teile[1] ? ANSICHTEN[teile[1]] : zeigeFach);
    if (teile[0] === "einstellungen") { zeigeEinstellungen(); document.title = "Einstellungen · Klausur-Karten"; }
    else if (!teile.length || !f || !ansicht) { zeigeStart(); document.title = "Klausur-Karten"; }
    else { ansicht(f.id, teile.slice(2).join("/"), f); document.title = f.kurz + " · Klausur-Karten"; }
    window.scrollTo(0, bleibe ? y : (!vorwaerts && letzte !== hash && rollen[hash]) || 0);
    letzte = hash; vorwaerts = false;
  }
  window.addEventListener("scroll", function () { if (location.hash === letzte || !letzte) rollen["y"] = window.scrollY; }, { passive: true });

  /* ----- Start ----- */
  function zeigeStart() {
    if (neuLaden) { neuLaden = false; location.reload(); return; }
    vergissUnvollstaendige();
    var nachTermin = L.sortiereFaecher(D.faecher, L.tagNr()).map(function (x) { return x.f; });
    var listeF = nachTermin.filter(function (f) { return !f.klein; }).map(function (f) {
      return h("a", { "class": "zeile hoch", href: "#/" + f.id }, h("span", { "class": "haupt" }, h("span", { "class": "titel einzeilig" }, f.name)), h("span", { "class": "pfeil" }, "›"));
    });
    // Kleine Bereiche (nur Karten, keine Termine) stehen unauffällig ganz unten
    var kleine = nachTermin.filter(function (f) { return f.klein && D.idx.dateien.some(function (e) { return e.fach === f.id; }); });
    setze(h("header", { "class": "kopf start" }, h("h1", {}, "Klausur-Karten"), h("a", { "class": "zahnrad", href: "#/einstellungen", "aria-label": "Einstellungen", html: ZAHNRAD })),
      S.lauf && fachVon(S.lauf.fach) && reihe(knopf(S.lauf.fertig ? "Auswertung fortsetzen" : "Probetest fortsetzen", function () { geh("#/" + S.lauf.fach + "/testlauf"); }, "primaer")),
      listeF.length ? h("nav", { "class": "liste" }, listeF) : h("p", { "class": "grau" }, D.text || "Inhalte werden geladen …"),
      !listeF.length && !!D.text && reihe(knopf("Erneut versuchen", starte)),
      h("footer", {}, h("p", { id: "meldung", "class": "neben", role: "status" }, S.meldung), h("p", { id: "status", "class": "neben", role: "status" }),
        kleine.map(function (f) { return h("p", {}, h("a", { "class": "klein", href: "#/" + f.id + "/karten" }, f.name)); })));
    S.meldung = "";
    zeigeStatus();
  }
  /* ----- Einstellungen: Hell/Dunkel, Fortschritt sichern, installieren ----- */
  var ZAHNRAD = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h9M19 7h1M4 17h1M11 17h9"/><circle cx="16" cy="7" r="2.6"/><circle cx="8" cy="17" r="2.6"/></svg>';
  function zeigeEinstellungen() {
    var datei = h("input", { type: "file", accept: ".json,application/json", hidden: true, onchange: function () { if (datei.files[0]) ladeFortschritt(datei.files[0]); } });
    var alsApp = window.matchMedia("(display-mode: standalone)").matches;
    function block(titel) { return h("section", { "class": "einstellung" }, h("h2", {}, titel), Array.prototype.slice.call(arguments, 1)); }
    setze(kopf(zurKnopf("Fächer", "#/")), h("h1", {}, "Einstellungen"),
      block("Aussehen", segment("Aussehen", [["hell", "Hell"], ["dunkel", "Dunkel"], ["auto", "Wie Handy"]], window.setzeDesign(), function (d) {
        try { localStorage.setItem("kk.design", d); } catch (e) {} window.setzeDesign(); zeige(true); })),
      block("Fortschritt", reihe(knopf("Sichern", sichereFortschritt), knopf("Laden", function () { datei.click(); })), datei,
        h("p", { "class": "neben" }, "Dein Fortschritt liegt nur auf diesem Gerät. „Sichern“ legt eine Datei in den Download-Ordner, „Laden“ holt sie zurück, zum Beispiel auf einem neuen Handy."),
        h("p", { id: "meldung", "class": "neben", role: "status" }, S.meldung)),
      !alsApp && block("Als App", einbau ? reihe(knopf("App installieren", function () { var e = einbau; einbau = null; e.prompt(); zeige(true); }))
        : h("p", { "class": "neben" }, "Chrome-Menü (⋮) öffnen und „App installieren“ oder „Zum Startbildschirm“ wählen.")),
      block("Inhalte", h("p", { id: "status", "class": "neben", role: "status" })));
    S.meldung = "";
    zeigeStatus();
  }
  var huelleBereit = false, einbau = null; // einbau: Angebot des Browsers, die Seite als App zu installieren
  window.addEventListener("beforeinstallprompt", function (e) { e.preventDefault(); einbau = e; if (inEinstellungen()) zeige(true); });
  window.addEventListener("appinstalled", function () { einbau = null; if (inEinstellungen()) zeige(true); });
  function inEinstellungen() { return location.hash === "#/einstellungen"; }
  function zeigeStatus() {
    var s = document.getElementById("status"); if (!s) return;
    var t = [];
    if (D.stand && inEinstellungen()) t.push("Stand: " + datum(D.stand));
    if (D.laedt) t.push("Lade Inhalte …" + (D.prozent ? " " + D.prozent + " %" : ""));
    else if (D.komplett && huelleBereit) { if (inEinstellungen()) t.push("offline bereit"); }
    else if (D.idx && D.fehlt) t.push(mehr(D.fehlt, "Datei fehlt", "Dateien fehlen") + " noch");
    else if (D.idx && !D.netz) t.push("Laden geht mit Internet weiter");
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
  function kartenVon(f) { return [].concat.apply([], D.fach[f].karten.map(function (d) { return d.karten; })); }
  function schwaechen(f) { return { typen: L.schwacheTypen(typenVon(f), S.aufgaben), gruppen: L.schwacheGruppen(D.fach[f].karten, S.karten, einst(f).aus) }; }
  function istLesetext(d) { return /^Das Fach verstehen/i.test(d.name || ""); }
  function zeigeFach(f, _, F) {
    if (F.klein) { ersetze("#/" + f + "/karten"); return; }
    var d = D.fach[f], heute = L.tagNr(), bereiche = [];
    var karten = kartenVon(f), typen = typenVon(f), rez = rezepteVon(f), tests = testsVon(f), schwach = schwaechen(f), anzahl = schwach.typen.length + schwach.gruppen.length;
    var ueb = d.rezepte.filter(function (x) { return /^Überblick/i.test(x.name || "") && x.rezepte.length; })[0];
    function bereich(name, ziel, text) { bereiche.push(h("a", { "class": "zeile hoch", href: "#/" + f + "/" + ziel }, h("span", { "class": "haupt" }, h("span", { "class": "titel" }, name), h("span", { "class": "neben" }, text)), h("span", { "class": "pfeil" }, "›"))); }
    if (ueb) bereich("Überblick", "rezept/" + ueb.rezepte[0].id, T.klartext(ueb.rezepte[0].info || "zuerst lesen"));
    var verst = d.rezepte.filter(function (x) { return istLesetext(x) && x.rezepte.length; })[0];
    if (verst) { // weiter beim ersten Kapitel, das noch nicht gelesen ist
      var offenK = verst.rezepte.filter(function (x) { return !einst(f).gelesen[x.id]; }), nK = verst.rezepte.length, gK = nK - offenK.length;
      bereich("Verstehen", "rezept/" + (offenK[0] || verst.rezepte[0]).id, gK ? gK + " von " + nK + " Kapiteln gelesen" : mehr(nK, "kurzes Kapitel", "kurze Kapitel") + " zum Lesen");
    }
    if (karten.length) {
      var z = faelligText(f, heute);
      bereich("Karten", "karten", mehr(karten.length, "Karte", "Karten") + (z ? " · " + z : ""));
    }
    if (typen.length) {
      var g = typen.filter(function (t) { return L.stand(t, S.aufgaben[t.id]).geschafft > 0; }).length;
      bereich("Aufgaben", "aufgaben", mehr(typen.length, "Aufgabentyp", "Aufgabentypen") + (g ? " · " + g + " geschafft" : ""));
    }
    if (rez.length) bereich("Rezepte", "rezepte", mehr(rez.length, "Rezept", "Rezepte") + " zum Nachschlagen");
    if (tests.length) bereich("Probetest", "tests", S.lauf && S.lauf.fach === f ? "läuft gerade" : mehr(tests.length, "Test", "Tests") + " auf Zeit");
    if (anzahl) bereich("Schwächen", "schwaechen", [schwach.typen.length && mehr(schwach.typen.length, "Aufgabentyp", "Aufgabentypen"), schwach.gruppen.length && mehr(schwach.gruppen.length, "Kartengruppe", "Kartengruppen")].filter(Boolean).join(" · "));
    setze(h("div", { "class": "fuellt" }, kopf(zurKnopf("Fächer", "#/")), h("h1", {}, F.name),
      bereiche.length ? h("nav", { "class": "liste" }, bereiche) : h("p", { "class": "leer" }, d.fehlt ? "" : "Kommt noch"),
      d.fehlt > 0 && h("p", { "class": "neben" }, mehr(d.fehlt, "Datei fehlt", "Dateien fehlen") + " noch und " + (d.fehlt === 1 ? "wird" : "werden") + " mit Internet nachgeladen."),
      d.weglassen.length > 0 && h("p", {}, h("a", { href: "#/" + f + "/weglassen" }, "Kannst du weglassen"))),
      h("footer", { "class": "termine neben" }, (F.termine || []).slice().sort(function (a, b) { return a.datum < b.datum ? -1 : 1; }).map(function (t) {
        var n = L.tagAusIso(t.datum) - heute, p = t.datum.split("-"), tag = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"][new Date(+p[0], +p[1] - 1, +p[2]).getDay()];
        return [h("span", {}, t.was), h("span", {}, tag + " " + datum(t.datum)), h("span", {}, n < 0 ? "vorbei" : inTagen(n))];
      })));
  }
  function zeigeSchwaechen(f, _, F) {
    var x = schwaechen(f);
    setze(kopf(zurKnopf(F.kurz, "#/" + f)), h("h1", {}, "Schwächen"), h("p", { "class": "neben" }, x.typen.length + x.gruppen.length ? "Schlechteste zuerst. Antippen zum Üben." : "Gerade gibt es keine."),
      x.typen.length > 0 && h("section", {}, h("h2", {}, "Aufgaben"), h("nav", { "class": "liste eng" }, x.typen.slice(0, 12).map(function (s) {
        return h("a", { "class": "zeile", href: "#/" + f + "/aufgabe/" + s.typ.id, onclick: function () { // Schon bewertete Aufgabe nicht noch einmal zeigen
          var u = S.uebung["typ:" + s.typ.id]; if (u && u.note !== null) { delete S.uebung["typ:" + s.typ.id]; sichere("uebung"); }
        } }, h("span", { "class": "haupt" }, zeile(s.typ.titel, f, "span", "typ einzeilig"), h("span", { "class": "neben" }, s.fehl + " von " + s.n + " nicht geschafft")), h("span", { "class": "pfeil" }, "›"));
      }))),
      x.gruppen.length > 0 && h("section", {}, h("h2", {}, "Karten"), h("nav", { "class": "liste eng" }, x.gruppen.slice(0, 12).map(function (g) {
        return h("a", { "class": "zeile", href: "#/" + f + "/lernen/schwach", onclick: function () { starteStapel(f + "/schwach", L.mische(g.ids)); } },
          h("span", { "class": "haupt" }, h("span", { "class": "typ einzeilig" }, g.gruppe || g.deck.name), h("span", { "class": "neben" }, [g.falsch && g.falsch + " falsch", g.unsicher && g.unsicher + " unsicher"].filter(Boolean).join(", ") + (g.gruppe ? "\u00a0· " + g.deck.name : ""))), h("span", { "class": "pfeil" }, "›"));
      }))));
  }
  function zeigeWeglassen(f, _, F) {
    setze(kopf(zurKnopf(F.kurz, "#/" + f)), h("h1", {}, "Kannst du weglassen"),
      D.fach[f].weglassen.map(function (w) {
        return h("section", {}, D.fach[f].weglassen.length > 1 && h("h2", {}, (w.name || "").replace(/:?\s*Kannst du weglassen$/i, "") || w.name), h("ul", { "class": "weglassen" }, (w.punkte || []).map(function (p) {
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
  /* „Fällige“ ist Standard, sobald eine Karte bewertet ist. Eine andere Wahl gilt für den Tag. */
  function modusVon(f) {
    var w = einst(f).wahl, los = kartenVon(f).some(function (k) { return S.karten[k.id]; });
    return w && w.t === L.tagNr() && w.los === los ? w.m : los ? "faellig" : "alle";
  }
  function setzeModus(f, m) { einst(f).wahl = { m: m, t: L.tagNr(), los: kartenVon(f).some(function (k) { return S.karten[k.id]; }) }; }
  function neuHeute(f, heute) { return L.neuAm(kartenVon(f).map(function (k) { return k.id; }), S.karten, heute); }
  function neuFrei(f, heute) { var n = einst(f).neu; return n ? Math.max(0, n - neuHeute(f, heute)) : Infinity; }
  function waehle(f, modus, heute) { return L.waehleKarten(kartenIds(f), S.karten, modus, heute, neuFrei(f, heute)); }
  function faelligText(f, heute, beide) {
    var ids = waehle(f, "faellig", heute), neu = ids.filter(function (id) { return !S.karten[id]; }).length;
    return [beide || ids.length - neu ? ids.length - neu + " fällig" : "", beide || neu ? neu + " neu" : ""].filter(Boolean).join(", ");
  }
  function starteStapel(schluessel, ids, modus) {
    S.sitzung[schluessel] = { reihe: ids.map(function (id) { return { id: id }; }), pos: 0, log: [], modus: modus }; sichere("sitzung");
  }
  /* Ab 6 Decks: nach dem Teil vor dem Doppelpunkt gruppieren („Teil 1: Klausurfragen“) */
  function deckGruppen(decks) {
    var aus = [], m = {};
    decks.forEach(function (d) {
      var t = decks.length > 5 && /^([^:]{1,30}):\s*(.+)$/.exec(d.name), g = t ? t[1] : "";
      if (!m[g]) aus.push(m[g] = { name: g, decks: [] });
      m[g].decks.push({ d: d, name: t ? t[2] : d.name });
    });
    aus.forEach(function (g) { if (!g.name && aus.length > 1) g.name = "Weitere"; });
    return aus;
  }
  function zeigeKarten(f, _, F) {
    var e = einst(f), heute = L.tagNr(), ids = kartenIds(f), s = S.sitzung[f], modus = modusVon(f);
    function n(m) { return waehle(f, m, heute).length; }
    function neu() { sichere("einst"); zeige(true); }
    function deckZeile(x) {
      var d = x.d, fl = d.karten.filter(function (k) { return L.istFaellig(S.karten[k.id], heute); }).length, aus = d.karten.filter(function (k) { return e.aus[k.id]; }).length;
      return h("div", { "class": "zeile" }, haken(deckAn(f, d), function (an) { e.decks[d.id] = an; neu(); }, null, "wahl"),
        h("a", { "class": "oeffnen", href: "#/" + f + "/deck/" + d.id }, h("span", { "class": "haupt" }, h("span", { "class": "typ einzeilig" }, x.name),
          h("span", { "class": "neben" }, mehr(d.karten.length, "Karte", "Karten") + (aus ? " · " + aus + " aus" : "") + (fl ? " · " + fl + " fällig" : ""))), h("span", { "class": "pfeil" }, "›")));
    }
    var anzahl = n(modus), heuteNeu = neuHeute(f, heute), gruppen = deckGruppen(D.fach[f].karten);
    setze(kopf(F.klein ? zurKnopf("Fächer", "#/") : zurKnopf(F.kurz, "#/" + f)), h("h1", {}, F.klein ? F.name : "Karten"),
      s && s.pos < s.reihe.length && reihe(knopf("Fortsetzen (" + (s.pos + 1) + " von " + s.reihe.length + ")", function () { geh("#/" + f + "/lernen"); }, "primaer")),
      h("section", {}, gruppen.length < 2 && h("h2", {}, "Decks"), gruppen.map(function (g) {
        if (gruppen.length < 2) return g.decks.map(deckZeile);
        return h("div", { "class": "block" }, h("div", { "class": "zeile kopfzeile" }, haken(g.decks.every(function (x) { return deckAn(f, x.d); }), function (an) {
          g.decks.forEach(function (x) { e.decks[x.d.id] = an; }); neu();
        }, null, "wahl"), h("h2", { "class": "einzeilig" }, g.name)), g.decks.map(deckZeile));
      })),
      h("section", {}, h("h2", {}, "Modus"),
        segment("Modus", [["alle", "Alle", true, n("alle")], ["fehler", "Nur Fehler", true, n("fehler")], ["faellig", "Fällige", true, n("faellig")]], modus, function (m) { setzeModus(f, m); neu(); }),
        modus === "faellig" && [h("p", {}, faelligText(f, heute, true) + (heuteNeu ? " · heute schon " + heuteNeu + " neue" : "")),
          h("h3", { "class": "abstand" }, "Neue Karten pro Tag"),
          segment("Neue Karten pro Tag", [[10, "10"], [20, "20"], [30, "30"], [0, "alle"]], e.neu, function (x) { e.neu = x; neu(); })],
        haken(e.mischen, function (an) { e.mischen = an; sichere("einst"); }, "Mischen")),
      reihe(knopf("Start", function () {
        var w = waehle(f, modus, heute); if (!w.length) return;
        starteStapel(f, e.mischen ? L.mische(w) : w, modus); geh("#/" + f + "/lernen");
      }, "primaer", { disabled: !anzahl })),
      !anzahl && h("p", { "class": "neben" }, !ids.length ? "Kreuze mindestens ein Deck an." : modus === "faellig" ? "Für heute bist du durch. Weiter üben kannst du über „Alle“." : "Keine Karte zuletzt falsch beantwortet."));
  }

  /* ----- Karten: Lernen ----- */
  function kartenRueckseite(k, f, nachfragen) {
    return [md(k.antwort, f, "antwort"), liste("Muss drinstehen", k.pflicht, f), liste(k.fehlerTitel, k.fehler, f),
      nachfragen && (k.nachfragen || []).length > 0 && h("section", { "class": "abschnitt" }, h("h3", {}, "Nachfragen"), k.nachfragen.map(function (n) {
        return h("details", {}, zeile(n.f, f, "summary"), md(n.a, f));
      }))];
  }
  var tasten = null, offen = false;
  function zeigeLernen(f, art) {
    var ziel = "#/" + f + (art ? "/schwaechen" : "/karten"), s = S.sitzung[art ? f + "/" + art : f]; if (!s) { ersetze(ziel); return; }
    while (s.pos < s.reihe.length && !D.karte[s.reihe[s.pos].id]) s.reihe.splice(s.pos, 1); // Karte gibt es nicht mehr
    var zur = zurKnopf("Übersicht", ziel), vorige = knopf("‹ Vorige", function () {
      if (L.zurueck(s, S.karten)) { sichere("karten"); sichere("sitzung"); offen = false; zeige(); }
    }, "", { disabled: !s.log.length });
    if (s.pos >= s.reihe.length) {
      var erst = s.log.filter(function (l) { return !l.w; }), z = [0, 1, 2].map(function (n) { return erst.filter(function (l) { return l.note === n; }).length; });
      setze(kopf(zur, "", vorige), h("h1", {}, "Stapel durch"), h("p", {}, z[2] + " richtig · " + z[1] + " unsicher · " + z[0] + " falsch"),
        reihe(h("a", { "class": "knopf primaer", href: ziel, "data-zurueck": true }, "Zur Übersicht")));
      return;
    }
    var e = s.reihe[s.pos], k = D.karte[e.id];
    function bewerte(n) {
      L.schritt(s, S.karten, n, L.tagNr(), Date.now());
      sichere("karten"); sichere("sitzung"); offen = false; zeige();
    }
    function auf() { if (offen) return; offen = true; zeichne(); }
    function zeichne() {
      var frage = h("div", { "class": "frageblock", onclick: auf }, md(k.frage, f, "frage"), info(k.info, f, "p", "neben"));
      setze(kopf(zur, (s.pos + 1) + " / " + s.reihe.length, vorige), h("article", {}, e.w && h("p", { "class": "neben" }, "Wiederholung"), frage,
        offen ? [kartenRueckseite(k, f, true), fragKarte(f, k)] : knopf("Tippen für Antwort", auf, "tippflaeche")),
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
    setze(kopf(zurKnopf("Karten", "#/" + f + "/karten"), "", zahlEl), h("h1", {}, d.name), h("p", { "class": "neben" }, "Haken: wird abgefragt · Antippen: ansehen"),
      reihe(knopf("Alle an", function () { alle(true); }), knopf("Alle aus", function () { alle(false); })), reihe(such), box);
  }
  function zeigeKarte(f, id) {
    var k = D.karte[id]; if (!k) { ersetze("#/" + f + "/karten"); return; }
    var d = D.fach[f].karten.filter(function (x) { return x.id === k.deck; })[0], i = d.karten.indexOf(k), e = einst(f);
    function nach(n) { return function () { vorwaerts = true; ersetze("#/" + f + "/karte/" + d.karten[i + n].id); }; }
    setze(kopf(zurKnopf("Deck", "#/" + f + "/deck/" + d.id), (i + 1) + " / " + d.karten.length),
      h("article", {}, md(k.frage, f, "frage"), info(k.info, f, "p", "neben"), kartenRueckseite(k, f, true), fragKarte(f, k)),
      haken(!e.aus[id], function (an) { if (an) delete e.aus[id]; else e.aus[id] = 1; sichere("einst"); }, "Diese Karte abfragen"),
      reihe(knopf("‹ Vorige", nach(-1), "", { disabled: i === 0 }), knopf("Nächste ›", nach(1), "", { disabled: i === d.karten.length - 1 })));
  }

  /* ----- Aufgaben: Liste ----- */
  /* „Nur Fehler“ nimmt auch Aufgaben aus einer Generalprobe, wenn sie nach dem Test übernommen wurden */
  function fehlerVon(f) { return L.fehlerAufgaben([].concat.apply([], D.fach[f].aufgaben.map(function (a) { return a.alle; })), S.aufgaben); }
  function gewaehlteTypen(f) {
    var e = einst(f), alle = typenVon(f).map(function (t) { return t.id; }), w = alle.filter(function (id) { return e.typen[id]; });
    return w.length ? w : alle;
  }
  var LANG = 15; // ab so vielen Typen: Suche und eingeklappte Gruppen
  function nachGruppe(typen) {
    var aus = [], m = {};
    typen.forEach(function (t) { var g = t.gruppe || ""; if (!m[g]) aus.push(m[g] = { name: g, typen: [] }); m[g].typen.push(t); });
    return aus;
  }
  function zeigeAufgaben(f, _, F) {
    var e = einst(f), typen = typenVon(f), lang = typen.length > LANG, box = h("div"), abgleich = [], merker = "a:" + f;
    var mix = knopf("", function () { delete S.uebung["mix:" + f]; geh("#/" + f + "/gemischt"); }, "primaer");
    var nurFehler = knopf("", function () { delete S.uebung["fehler:" + f]; geh("#/" + f + "/fehler"); });
    function beschrifte() {
      var n = fehlerVon(f).length;
      mix.textContent = "Gemischt (" + gewaehlteTypen(f).length + ")"; nurFehler.textContent = "Nur Fehler (" + n + ")"; nurFehler.disabled = !n;
    }
    /* Häkchen für einen oder mehrere Typen; alle Häkchen der Liste gleichen sich danach ab */
    function wahl(ts, was) {
      var w = haken(false, function (an) { ts.forEach(function (t) { if (an) e.typen[t.id] = 1; else delete e.typen[t.id]; }); sichere("einst"); beschrifte(); abgleich.forEach(function (a) { a(); }); }, null, "wahl");
      w.firstChild.setAttribute("aria-label", was);
      function stimmt() { w.firstChild.checked = ts.every(function (t) { return e.typen[t.id]; }); }
      abgleich.push(stimmt); stimmt(); return w;
    }
    function typZeile(t) {
      var s = L.stand(t, S.aufgaben[t.id]);
      return h("div", { "class": "zeile" }, wahl([t], "Mitmischen"), h("a", { "class": "oeffnen", href: "#/" + f + "/aufgabe/" + t.id },
        h("span", { "class": "haupt" }, zeile(t.titel, f, "span", "typ einzeilig"),
          h("span", { "class": "typinfo" }, info(t.info, f, "span", "info") || h("span"), h("span", { "aria-label": s.geschafft + " von " + s.alle + " geschafft" }, s.geschafft + "/" + s.alle)))));
    }
    function gruppe(a, g, sucht, einzige) {
      if (!g.name || einzige) return g.typen.map(typZeile); // nur eine Gruppe in der Datei: die Überschrift der Datei reicht
      if (!lang) return [h("h3", { "class": "gruppe" }, g.name), g.typen.map(typZeile)];
      var key = a.id + "|" + g.name, inhalt = h("div", { "class": "klappinhalt" }), kn = h("button", { type: "button", "class": "klapp", onclick: function () {
        if (e.auf[key]) delete e.auf[key]; else e.auf[key] = 1; sichere("einst"); stelle();
      } }, h("span", { "class": "dreieck" }), h("span", { "class": "haupt einzeilig" }, g.name), h("span", { "class": "neben" }, String(g.typen.length)));
      function stelle() {
        var auf = sucht || !!e.auf[key]; kn.setAttribute("aria-expanded", String(auf)); inhalt.hidden = !auf;
        if (auf && !inhalt.firstChild) { g.typen.map(typZeile).forEach(function (z) { inhalt.appendChild(z); }); if (inhalt.isConnected) passeZeilenAn(inhalt); }
      }
      stelle();
      return [h("div", { "class": "zeile" }, wahl(g.typen, "Gruppe mitmischen"), kn), inhalt];
    }
    function fuelle() {
      var q = suche[merker] || ""; box.textContent = ""; abgleich = [];
      D.fach[f].aufgaben.forEach(function (a) {
        var ts = a.typen.filter(function (t) { return !q || T.klartext([t.titel, t.gruppe || "", t.info || "", a.name].join(" ")).toLowerCase().indexOf(q) >= 0; });
        if (ts.length) box.appendChild(h("section", {}, h("div", { "class": "zeile kopfzeile" }, wahl(ts, "Alle mitmischen"), h("h2", { "class": "einzeilig" }, a.name)), nachGruppe(ts).map(function (g, i, alle) { return gruppe(a, g, !!q, alle.length === 1); })));
      });
      if (!box.firstChild) box.appendChild(h("p", { "class": "grau" }, "Keine Treffer."));
      if (box.isConnected) passeZeilenAn(box);
    }
    var such = suchfeld(function (q) { suche[merker] = q; fuelle(); }); such.value = suche[merker] || "";
    beschrifte(); fuelle();
    var offenMix = S.uebung["mix:" + f];
    setze(kopf(zurKnopf(F.kurz, "#/" + f)), h("h1", {}, "Aufgaben"), reihe(mix, nurFehler),
      offenMix && D.typ[offenMix.typ] && reihe(knopf("Gemischte Übung fortsetzen", function () { geh("#/" + f + "/gemischt"); })),
      h("p", { "class": "neben" }, "Häkchen: mitmischen · rechts: geschafft/alle"),
      lang && reihe(such), box);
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
  /* Teilaufgaben a), b) … überall gleich hervorheben, egal wie sie in den Daten stehen */
  function aufgabeText(v) { return String(v.aufgabe || "").replace(/^([a-l]\))(?=\s)/gm, "**$1**"); }
  function variante(typ, key) { return typ && typ.varianten.filter(function (v) { return v.key === key; })[0]; }
  function zeigeAufgabe(f, typId) {
    if (!D.typ[typId]) { ersetze("#/" + f + "/aufgaben"); return; }
    aufgabe(f, "typ:" + typId, function () { return typId; });
  }
  function zeigeGemischt(f) {
    aufgabe(f, "mix:" + f, function (letzter) { return L.naechsterTyp(gewaehlteTypen(f), S.aufgaben, letzter); });
  }
  /* Nur Fehler: zuletzt nicht geschaffte Varianten, älteste zuerst */
  function zeigeFehler(f) {
    var key = "fehler:" + f;
    function naechste(ausser) {
      var l = fehlerVon(f), x = l.filter(function (a) { return a.key !== ausser; })[0] || l[0];
      if (x) S.uebung[key] = { typ: x.typ, key: x.key, phase: 0, wahl: [], note: null }; else delete S.uebung[key];
      sichere("uebung"); return !!x;
    }
    var u = S.uebung[key];
    if ((!u || !variante(D.typ[u.typ], u.key)) && !naechste(null)) {
      setze(kopf(zurKnopf("Aufgaben", "#/" + f + "/aufgaben")), h("h1", {}, "Nur Fehler"), h("p", {}, "Keine Fehler mehr offen."),
        reihe(h("a", { "class": "knopf primaer", href: "#/" + f + "/aufgaben", "data-zurueck": true }, "Zur Übersicht")));
      return;
    }
    aufgabe(f, key, null, naechste);
  }
  function aufgabe(f, schluessel, naechster, naechsteFeste) {
    var mix = schluessel.indexOf("typ:") !== 0, e = einst(f), u = S.uebung[schluessel];
    if (!naechsteFeste && (!u || !variante(D.typ[u.typ], u.key) || (!mix && u.wunsch !== e.stufe && u.phase === 0))) { u = zieheNeu(schluessel, naechster(null), e.stufe); sichere("uebung"); }
    var t = D.typ[u.typ], v = variante(t, u.key), da = L.stufen(t), st = L.stand(t, S.aufgaben[t.id]);
    function speichern() { sichere("uebung"); }
    function neu() {
      if (u.phase === 0) merke(u.typ, u.key);
      if (naechsteFeste) { naechsteFeste(u.key); zeige(); return; }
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
    var vor = davor(), vomRezept = vor.indexOf("#/" + f + "/rezept/") === 0;
    setze(kopf(vomRezept ? zurKnopf("Rezept", vor) : zurKnopf("Aufgaben", "#/" + f + "/aufgaben"), "", rez && h("a", { "class": "knopf", href: "#/" + f + "/rezept/" + t.rezept, "data-zurueck": vor === "#/" + f + "/rezept/" + t.rezept }, "Rezept")),
      h("h1", { "class": "klein", html: T.rendereZeile(t.titel, optionen(f)) }), info(t.info, f, "p", "neben dicht"),
      h("p", { "class": "neben dicht" }, "Gesehen " + st.gesehen + " von " + st.alle + (st.arten > 1 ? " · Spielarten " + st.artenGesehen + " von " + st.arten : "") + (naechsteFeste ? " · " + STUFE[v.stufe] : "")),
      !naechsteFeste && segment("Stufe", [1, 2, 3].map(function (s) { return [s, STUFE[s], da.indexOf(s) >= 0]; }), v.stufe, function (s) {
        if (s === v.stufe) return; e.stufe = s; sichere("einst"); zieheNeu(schluessel, u.typ, s); speichern(); zeige(true);
      }),
      anhang(t, f), h("article", {}, md(aufgabeText(v), f, "aufgabe"), v.auswahl && auswahl(v, f, u.wahl, mehrfach(t), u.phase > 0, function (w) { u.wahl = w; speichern(); })),
      u.phase === 0 ? reihe(knopf("Neue Aufgabe", neu), knopf(v.auswahl ? "Prüfen" : "Ergebnis zeigen", ergebnis, "primaer"))
        : [h("section", { "class": "ergebnis", id: "ergebnis" }, h("h3", {}, v.auswahl ? (L.gleicheMenge(u.wahl, v.richtig) ? "Richtig" : "Nicht richtig") : "Ergebnis"), md(v.ergebnis, f)),
          u.phase === 1 ? reihe(knopf("Lösungsweg zeigen", function () { u.phase = 2; speichern(); zeige(true); })) : loesungsweg(v, f),
          reihe(knopf("Nicht geschafft", function () { bewerte(0); }, u.note === 0 ? "gewaehlt" : "", { "aria-pressed": String(u.note === 0) }),
            knopf("Geschafft", function () { bewerte(1); }, u.note === 1 ? "gewaehlt" : "", { "aria-pressed": String(u.note === 1) })),
          reihe(knopf("Neue Aufgabe", neu, u.note === null ? "" : "primaer"))], fragAufgabe(f, t, v, function () { return u.phase > 0; }));
  }
  /* Nachschlageblatt, das auch in der echten Klausur beiliegt (Feld „anhang“ an Typ oder Test) */
  function anhang(x, f) { return x.anhang && D.rezept[x.anhang] && h("p", { "class": "neben dicht" }, h("a", { href: "#/" + f + "/rezept/" + x.anhang }, "Beilage zur Klausur öffnen")); }
  /* Mehrfachauswahl nur, wenn der Typ Varianten mit mehreren (oder keinen) richtigen Antworten hat; in Generalproben immer (verrät sonst die Zahl der richtigen) */
  function mehrfach(t) { return !!t.nurTest || t.varianten.some(function (v) { return v.richtig && v.richtig.length !== 1; }); }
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
  /* Schritt-Inhalt erst beim Aufklappen setzen: lange Lösungswege mit vielen Formeln bleiben so schnell */
  function klappe(titel, text, f) {
    var d = h("details", { "class": "schritt", ontoggle: function () { if (d.open && d.children.length < 2) { d.appendChild(md(text, f)); passeAn(d); } } }, zeile(titel, f, "summary"));
    return d;
  }
  function loesungsweg(v, f) {
    var schritte = [], teile = L.gliedere(v.loesung), gegliedert = teile.some(function (t) { return t.teil; });
    var inhalt = teile.map(function (t) {
      var k = t.schritte.map(function (s, i) {
        var d = klappe((gegliedert && t.schritte.length === 1 ? "" : (i + 1) + ". ") + (s.titel || "Schritt"), s.text, f); schritte.push(d); return d;
      });
      return t.teil ? h("section", { "class": "teil" }, h("h4", {}, "Teilaufgabe " + t.teil + ")"), k) : k;
    });
    if (schritte.length === 1) schritte[0].open = true;
    return h("section", { "class": "weg" }, h("h3", {}, "Lösungsweg"),
      v.spielart && h("p", { "class": "neben besonders" }, "Besonderheit: " + (v.spielart === "Standard" ? "keine, Standardfall" : v.spielart)), inhalt,
      schritte.length > 1 && reihe(knopf("Nächster Schritt", function () {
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
        var eins = d.rezepte.length === 1 && /^Überblick/i.test(d.name || ""); // Überblick: ohne doppelte Überschriften
        box.appendChild(h("section", {}, dateien.length > 1 && !eins && h("h2", { "class": "einzeilig" }, d.name), h("div", { "class": "liste" }, gruppiert(treffer, function (r) {
          return h("a", { "class": "zeile", href: "#/" + f + "/rezept/" + r.id }, h("span", { "class": "haupt" }, zeile(r.titel, f, "span", "einzeilig"), info(r.info, f)), h("span", { "class": "pfeil" }, "›"));
        }, eins))));
      });
      if (!n) box.appendChild(h("p", { "class": "grau" }, "Keine Treffer."));
      if (box.isConnected) passeZeilenAn(box);
    }
    fuelle();
    setze(kopf(zurKnopf(F.kurz, "#/" + f)), h("h1", {}, "Rezepte"), reihe(such), box);
  }
  function zeigeRezept(f, id) {
    var r = D.rezept[id]; if (!r) { ersetze("#/" + f + "/rezepte"); return; }
    var buch = D.fach[f].rezepte.filter(function (d) { return istLesetext(d) && d.rezepte.indexOf(r) >= 0; })[0]; // Lesekapitel blättern nur unter sich
    var alle = buch ? buch.rezepte : rezepteVon(f), i = alle.indexOf(r), typen = typenVon(f).filter(function (t) { return t.rezept === id; });
    function nach(n) { return function () { vorwaerts = true; ersetze("#/" + f + "/rezept/" + alle[i + n].id); }; }
    var unten = reihe(knopf("‹ Voriges", nach(-1), "", { disabled: i === 0 }), knopf("Nächstes ›", nach(1), "", { disabled: i === alle.length - 1 }));
    var vor = davor(), m = new RegExp("^#/" + f + "/(aufgabe/|gemischt$|fehler$|testlauf$)").exec(vor), vomFach = vor === "#/" + f;
    setze(kopf(m ? zurKnopf(/testlauf$/.test(vor) ? "Test" : "Aufgabe", vor) : vomFach ? zurKnopf(fachVon(f).kurz, vor) : zurKnopf("Rezepte", "#/" + f + "/rezepte"), (i + 1) + " / " + alle.length), zeile(r.titel, f, "h1"), info(r.info, f, "p", "neben"), h("article", {}, md(r.text, f)),
      typen.map(function (t) { var ziel = "#/" + f + "/aufgabe/" + t.id; return reihe(h("a", { "class": "knopf primaer", href: ziel, "data-zurueck": vor === ziel }, typen.length === 1 ? "Aufgabe dazu" : zeile("Aufgabe dazu: " + t.titel, f))); }),
      fragKnopf(function () { return fragText(f, "Ich verstehe diesen Text nicht ganz. Erkläre ihn mir in normaler Sprache.", [[T.klartext(r.titel), r.text]]); }),
      unten);
    if (buch && !einst(f).gelesen[id] && window.IntersectionObserver) { // unten angekommen = gelesen
      var o = new IntersectionObserver(function (x) { if (x.some(function (y) { return y.isIntersecting; })) { o.disconnect(); einst(f).gelesen[id] = 1; sichere("einst"); } });
      o.observe(unten);
    }
  }

  /* ----- Probetest -----
     lauf = {fach, test, aufgaben: [{typ,key | karte, punkte, wahl, p, ueb}], rest (s, wenn angehalten), ende (Zeitpunkt, wenn läuft),
             puls (App zuletzt offen), start, fertig, dauer}. Alles liegt im Speicher, nach dem Schließen der App geht es weiter. */
  var frisch = true; // App gerade erst geöffnet
  function puls() { var l = S.lauf; if (l && !l.fertig && l.rest === null && !frisch) { l.puls = Date.now(); sichere("lauf"); } }
  document.addEventListener("visibilitychange", puls); window.addEventListener("pagehide", puls);
  function summe(t) { return t.slots.reduce(function (s, x) { return s + (x.punkte || 0); }, 0); }
  /* Generalprobe: Test, der Aufgaben zieht, die es sonst nirgends in der App gibt */
  function generalprobe(t) { return t.slots.some(function (s) { return (s.typen || []).some(function (id) { return D.typ[id] && D.typ[id].nurTest; }); }); }
  function geschrieben(f, id) { var v = S.verlauf.filter(function (x) { return x.fach === f && x.id === id; })[0]; return v ? tagText(new Date(v.t)) : ""; }
  function tagText(d) { return ("0" + d.getDate()).slice(-2) + "." + ("0" + (d.getMonth() + 1)).slice(-2) + "." + d.getFullYear(); }
  function testVon(f, id) { return testsVon(f).filter(function (t) { return t.id === id; })[0]; }
  function verlaufZeilen(f, id) {
    return S.verlauf.filter(function (v) { return v.fach === f && (!id || v.id === id); }).map(function (v) {
      var d = new Date(v.t);
      return h("tr", {}, h("td", {}, id ? tagText(d) : tagText(d).slice(0, 6)), !id && h("td", { "class": "name" }, v.titel),
        h("td", { "class": "rechts" }, zahl(v.punkte) + " / " + zahl(v.max) + " P"), h("td", { "class": "rechts" }, Math.round(100 * v.punkte / v.max) + " %"), !!id && h("td", { "class": "rechts" }, Math.round(v.dauer / 60) + " min")); // in der Übersicht ohne Dauer, sonst wird die Zeile zu breit
    });
  }
  function zeigeTests(f, _, F) {
    var l = S.lauf, alt = verlaufZeilen(f);
    setze(kopf(zurKnopf(F.kurz, "#/" + f)), h("h1", {}, "Probetest"),
      l && reihe(knopf(l.fertig ? "Auswertung fortsetzen" : "Laufenden Test fortsetzen", function () { geh("#/" + l.fach + "/testlauf"); }, "primaer")),
      h("nav", { "class": "liste" }, gruppiert(nachGruppen(testsVon(f)), function (t) {
        var war = generalprobe(t) && geschrieben(f, t.id);
        return h("a", { "class": "zeile hoch", href: "#/" + f + "/test/" + t.id }, h("span", { "class": "haupt" }, h("span", { "class": "titel einzeilig" }, t.titel),
          h("span", { "class": "neben" }, war ? "schon geschrieben am " + war : [t.minuten + " min", mehr(t.slots.length, "Aufgabe", "Aufgaben"), zahl(summe(t)) + " P"].join(" · "))), h("span", { "class": "pfeil" }, "›"));
      })),
      alt.length > 0 && h("section", {}, h("h2", {}, "Letzte Versuche"), h("div", { "class": "tabelle" }, h("table", { "class": "verlauf" }, h("tbody", {}, alt.slice(0, 10))))));
  }
  function zeigeTest(f, id) {
    var t = testVon(f, id); if (!t) { ersetze("#/" + f + "/tests"); return; }
    var alt = verlaufZeilen(f, id), a = L.zieheTest(t, D.typ, D.karte, S.aufgaben), gp = generalprobe(t), war = gp && geschrieben(f, id);
    setze(kopf(zurKnopf("Probetests", "#/" + f + "/tests")), h("h1", {}, t.titel),
      h("p", {}, t.minuten + " min\u00a0· " + mehr(t.slots.length, "Aufgabe", "Aufgaben") + "\u00a0· " + zahl(summe(t)) + "\u00a0P"), t.hinweis && md(t.hinweis, f),
      gp && h("p", {}, h("strong", {}, war ? "Schon geschrieben am " + war + "." : "Generalprobe."), war ? " Die Aufgaben kennst du jetzt, ein zweiter Durchgang ist nur noch Übung." : " Diese Aufgaben siehst du hier zum ersten Mal. Heb sie dir für die letzten Tage vor der Klausur auf."),
      h("p", { "class": "neben" }, "Du rechnest auf Papier. Nach dem Abgeben siehst du Ergebnisse und Lösungswege und trägst deine Punkte selbst ein."),
      reihe(knopf("Start", function () {
        if (S.lauf && !confirm("Es läuft noch ein anderer Test. Verwerfen und neu starten?")) return;
        S.lauf = { fach: f, test: id, aufgaben: a, start: Date.now(), puls: Date.now(), ende: Date.now() + t.minuten * 60000, rest: null, fertig: false };
        frisch = false; sichere("lauf"); geh("#/" + f + "/testlauf");
      }, "primaer", { disabled: !a.length })),
      alt.length > 0 && h("section", {}, h("h2", {}, "Letzte Versuche"), h("div", { "class": "tabelle" }, h("table", { "class": "verlauf" }, h("tbody", {}, alt.slice(0, 10))))));
  }
  function zeitText(s) { var m = Math.abs(s); return (s < 0 ? "+" : "") + Math.floor(m / 60) + ":" + ("0" + Math.floor(m % 60)).slice(-2); }
  function zeigeTestlauf(f) {
    var l = S.lauf, t = l && l.fach === f && testVon(f, l.test);
    if (!t) { ersetze("#/" + f + "/tests"); return; }
    if (l.fertig) { auswertung(f, l, t); return; }
    if (frisch && l.rest === null && l.puls && Date.now() - l.puls > 60000) { zeigeWiedereinstieg(f, l, t); return; }
    frisch = false;
    function rest() { return l.rest !== null ? l.rest : Math.round((l.ende - Date.now()) / 1000); }
    var anz = h("span", { "class": "uhr", role: "timer" });
    function tick() { var r = rest(); anz.textContent = (r < 0 ? "Zeit um " : "") + zeitText(r); }
    function verwerfe() { if (confirm("Diesen Versuch verwerfen?")) { S.lauf = null; sichere("lauf"); ersetze("#/" + f + "/tests"); } }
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
      h("h1", {}, t.titel), t.hinweis && md(t.hinweis, f, "neben"), anhang(t, f),
      pause ? h("p", { "class": "leer" }, "Pause: Uhr steht, Aufgaben verdeckt.") : l.aufgaben.map(function (a, i) {
        return h("section", { "class": "testaufgabe" }, testkopf(i, a), testtext(f, a, false));
      }), reihe(knopf("Verwerfen", verwerfe)));
    tick(); uhr = setInterval(function () { tick(); if (!document.hidden && Date.now() - (l.puls || 0) > 10000) puls(); }, 500);
  }
  /* App war während des Tests zu: Uhr weiterlaufen lassen oder dort weitermachen, wo sie zuging */
  function zeigeWiedereinstieg(f, l, t) {
    var d = new Date(l.puls), jetzt = Math.round((l.ende - Date.now()) / 1000), damals = Math.round((l.ende - l.puls) / 1000);
    function weiter(r) { l.ende = Date.now() + r * 1000; frisch = false; puls(); zeige(); }
    setze(kopf(zurKnopf("Probetests", "#/" + f + "/tests")), h("h1", {}, t.titel), h("p", {}, "Die App war seit " + ("0" + d.getHours()).slice(-2) + ":" + ("0" + d.getMinutes()).slice(-2) + " Uhr geschlossen."),
      reihe(knopf("Ab da weitermachen (Rest " + zeitText(damals) + ")", function () { weiter(damals); }, "primaer")),
      reihe(knopf(jetzt > 0 ? "Uhr lief weiter (Rest " + zeitText(jetzt) + ")" : "Uhr lief weiter (Zeit ist um)", function () { weiter(jetzt); })));
  }
  function testkopf(i, a) { return h("div", { "class": "testkopf" }, h("h2", {}, "Aufgabe " + (i + 1)), h("span", { "class": "neben" }, zahl(a.punkte) + " P")); }
  function testtext(f, a, geprueft) {
    if (a.karte) return D.karte[a.karte] ? md(D.karte[a.karte].frage, f) : h("p", {}, "Karte gibt es nicht mehr.");
    var t = D.typ[a.typ], v = variante(t, a.key); if (!v) return h("p", {}, "Aufgabe gibt es nicht mehr.");
    return [md(aufgabeText(v), f, "aufgabe"), v.auswahl && auswahl(v, f, a.wahl || [], mehrfach(t), geprueft, function (w) { a.wahl = w; sichere("lauf"); })];
  }
  function auswertung(f, l, t) {
    var max = l.aufgaben.reduce(function (s, a) { return s + a.punkte; }, 0), sum = h("span", { "class": "mitte summe" });
    function rechne() { var p = l.aufgaben.reduce(function (s, a) { return s + (a.p || 0); }, 0); sum.textContent = zahl(p) + " / " + zahl(max) + " P · " + Math.round(100 * p / max) + " %"; return p; }
    function punkte(a) {
      var wert = h("output", {}, "");
      function setz(p) { a.p = Math.max(0, Math.min(a.punkte, p)); wert.textContent = zahl(a.p) + " P"; sichere("lauf"); rechne(); beschrifte(); }
      wert.textContent = a.p === undefined ? "– P" : zahl(a.p) + " P";
      return h("div", {}, h("h3", {}, "Deine Punkte"), h("div", { "class": "reihe punkte" }, knopf("0", function () { setz(0); }, "", { "aria-label": "Keine Punkte" }), knopf("−½", function () { setz((a.p || 0) - 0.5); }, "", { "aria-label": "Halber Punkt weniger" }), wert,
        knopf("+½", function () { setz((a.p || 0) + 0.5); }, "", { "aria-label": "Halber Punkt mehr" }), knopf("Alle", function () { setz(a.punkte); }, "", { "aria-label": "Volle Punktzahl" })));
    }
    /* Nicht geschafft = weniger als die Hälfte der Punkte */
    function offeneFehler() { return l.aufgaben.filter(function (a) { return a.p !== undefined && a.p < a.punkte / 2 && !a.ueb && (a.karte ? D.karte[a.karte] : variante(D.typ[a.typ], a.key)); }); }
    var ueb = knopf("", function () {
      offeneFehler().forEach(function (a) {
        a.ueb = 1; if (a.karte) S.karten[a.karte] = L.bewerte(S.karten[a.karte], 0, L.tagNr(), Date.now()); else merke(a.typ, a.key, 0);
      });
      sichere("karten"); sichere("lauf"); beschrifte();
    });
    function beschrifte() { var n = offeneFehler().length, da = l.aufgaben.some(function (a) { return a.ueb; }); ueb.textContent = n || !da ? "In „Nur Fehler“ übernehmen (" + n + ")" : "In „Nur Fehler“ übernommen"; ueb.disabled = !n; }
    l.aufgaben.forEach(function (a) { // Ankreuzfragen wertet die App vor, ändern geht weiterhin
      var v = a.typ && variante(D.typ[a.typ], a.key); if (v && v.auswahl && a.p === undefined) a.p = L.gleicheMenge(a.wahl || [], v.richtig) ? a.punkte : 0;
    });
    beschrifte();
    setze(kopf(zurKnopf("Probetests", "#/" + f + "/tests")), h("h1", {}, "Auswertung"), h("p", { "class": "neben" }, t.titel + " · " + Math.max(1, Math.round(l.dauer / 60)) + " von " + t.minuten + " min"),
      l.aufgaben.map(function (a, i) {
        var k = a.karte && D.karte[a.karte], v = a.typ && variante(D.typ[a.typ], a.key), rez = v && D.typ[a.typ].rezept;
        return h("section", { "class": "testaufgabe" }, testkopf(i, a), testtext(f, a, true),
          k && h("div", { "class": "ergebnis" }, h("h3", {}, "Antwort"), kartenRueckseite(k, f, false)),
          v && h("div", { "class": "ergebnis" }, h("h3", {}, "Ergebnis"), md(v.ergebnis, f)), v && loesungsweg(v, f), v && fragAufgabe(f, D.typ[a.typ], v, function () { return true; }),
          rez && D.rezept[rez] && h("p", {}, h("a", { href: "#/" + f + "/rezept/" + rez }, "Rezept dazu")), punkte(a));
      }),
      h("section", {}, h("h2", {}, "Nicht geschafft"), h("p", { "class": "neben" }, "Alle Aufgaben mit weniger als der Hälfte der Punkte. Du findest sie danach unter „Nur Fehler“ bei Aufgaben und Karten."), reihe(ueb)),
      h("div", { "class": "unten" }, h("div", { "class": "reihe" }, sum, knopf("Speichern", function () {
        var p = rechne();
        S.verlauf.unshift({ t: Date.now(), fach: f, id: t.id, titel: t.titel, punkte: p, max: max, dauer: l.dauer });
        l.aufgaben.forEach(function (a) { if (a.typ && a.p !== undefined && a.p >= a.punkte / 2) merke(a.typ, a.key, 1); });
        S.lauf = null; sichere("verlauf"); sichere("lauf"); ersetze("#/" + f + "/test/" + t.id);
      }, "primaer"))));
    rechne();
  }

  var ANSICHTEN = { karten: zeigeKarten, lernen: zeigeLernen, deck: zeigeDeck, karte: zeigeKarte, aufgaben: zeigeAufgaben, aufgabe: zeigeAufgabe, gemischt: zeigeGemischt, fehler: zeigeFehler, schwaechen: zeigeSchwaechen,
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
    history.pushState({ vollbild: 1, i: pos }, "");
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
    var a = e.target.closest && e.target.closest("a[href^='#']"); if (!a) return;
    if (!a.hasAttribute("data-zurueck")) vorwaerts = true;
    else if (davor() === a.getAttribute("href")) { e.preventDefault(); history.back(); } // derselbe Weg zurück wie die Zurück-Taste
  }, true);
  app.addEventListener("toggle", function (e) { if (e.target.open) passeAn(e.target); }, true);
  document.addEventListener("keydown", function (e) {
    if (!vb.hidden) { if (e.key === "Escape") history.back(); return; }
    if (e.ctrlKey || e.metaKey || e.altKey || /^(INPUT|TEXTAREA)$/.test(e.target.tagName)) return;
    if (/^(BUTTON|A|SUMMARY)$/.test(e.target.tagName) && (e.key === " " || e.key === "Enter")) return;
    if (tasten && tasten(e.key)) e.preventDefault();
  });
  window.addEventListener("hashchange", function () { merkeWeg(); zeige(); });
  var breite = window.innerWidth;
  window.addEventListener("resize", function () { if (window.innerWidth !== breite) { breite = window.innerWidth; passeAn(app); } });
  if (document.fonts && document.fonts.addEventListener) document.fonts.addEventListener("loadingdone", function () { passeAn(app); });

  var neuLaden = false;
  if ("serviceWorker" in navigator) {
    var hatteSw = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener("message", function (e) { nachricht(e.data); });
    navigator.serviceWorker.register("sw.js").then(function () { return navigator.serviceWorker.ready; }).then(function (r) {
      huelleBereit = true; zeigeStatus(); if (r.active) r.active.postMessage("pruefe");
      return r.update(); // sofort nach einer neuen App-Fassung sehen
    }).catch(function () {});
    // Neue App-Fassung: auf der Startseite sofort neu laden, sonst beim nächsten Besuch der Startseite
    navigator.serviceWorker.addEventListener("controllerchange", function () {
      stosseAn();
      if (!hatteSw) { hatteSw = true; return; }
      neuLaden = true; if (!location.hash || location.hash === "#/") zeigeStart();
    });
  }
  if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(function () {});

  if ("scrollRestoration" in history) history.scrollRestoration = "manual";
  merkeWeg(true);
  starte();
  window.addEventListener("online", function () { if (D.idx) stosseAn(); else starte(); });
  document.addEventListener("visibilitychange", function () { if (!document.hidden && D.idx && (!D.komplett || Date.now() - zuletztGeprueft > 18e5)) stosseAn(); });
  // Android beendet den Service Worker manchmal mitten im Laden: dann neu anstoßen, er macht dort weiter
  setInterval(function () { if (D.laedt && !document.hidden && Date.now() - zuletztGehoert > 2e4) stosseAn(); }, 5000);
})();
