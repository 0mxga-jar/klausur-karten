/* Logik ohne Oberfläche (im Browser und in Node nutzbar). */
(function (wurzel, fabrik) {
  if (typeof module === "object" && module.exports) module.exports = fabrik();
  else wurzel.KKLogik = fabrik();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  var ABSTAND = [1, 3, 7, 14, 30]; // Tage nach „Richtig“, je Stufe
  var WDH_NACH = 4;                // falsche Karte kommt nach so vielen Karten in der Sitzung wieder

  /* Tage seit 1970 in Ortszeit */
  function tagNr(d) { d = d || new Date(); return Math.floor(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()) / 864e5); }
  function tagAusIso(s) { var p = s.split("-"); return Math.floor(Date.UTC(+p[0], p[1] - 1, +p[2]) / 864e5); }

  /* Nächster Pflichttermin; sind alle vorbei, der nächste optionale */
  function naechsterTermin(fach, heute) {
    var kommend = (fach.termine || []).map(function (t) { return { was: t.was, datum: t.datum, optional: !!t.optional, tage: tagAusIso(t.datum) - heute }; })
      .filter(function (t) { return t.tage >= 0; }).sort(function (a, b) { return (a.optional - b.optional) || (a.tage - b.tage); });
    return kommend[0] || null;
  }
  function sortiereFaecher(faecher, heute) {
    return faecher.map(function (f, i) { return { f: f, i: i, t: naechsterTermin(f, heute) }; })
      .sort(function (a, b) { return (a.t ? a.t.tage : 1e6) - (b.t ? b.t.tage : 1e6) || a.i - b.i; });
  }

  /* ---------- Karten ---------- */
  /* note: 0 falsch, 1 unsicher, 2 richtig. Eintrag: {s: Stufe, f: fällig am Tag, l: letzte Note, t: Zeit, n: Anzahl, e: Tag der ersten Bewertung}
     wdh: zweiter Durchgang derselben Karte in der Sitzung, ändert den Termin „morgen“ nicht mehr */
  function bewerte(alt, note, heute, jetzt, wdh) {
    var s = alt ? alt.s : 0, r = { s: s, f: heute + 1, l: note, t: jetzt, n: (alt ? alt.n : 0) + 1, e: alt ? alt.e : heute };
    if (note === 0) r.s = 0;
    else if (wdh) return r;
    else if (note === 1) r.f = heute + 2;
    else { r.s = Math.min(s + 1, ABSTAND.length); r.f = heute + ABSTAND[Math.min(s, ABSTAND.length - 1)]; }
    return r;
  }
  function istFaellig(p, heute) { return !!p && p.f <= heute; }
  function istFehler(p) { return !!p && p.l === 0; }
  function mische(a, zufall) {
    var r = a.slice(), z = zufall || Math.random;
    for (var i = r.length - 1; i > 0; i--) { var j = Math.floor(z() * (i + 1)), t = r[i]; r[i] = r[j]; r[j] = t; }
    return r;
  }
  /* Modus „faellig“: fällige Karten, dann die ersten neuFrei noch nie bewerteten in Deck-Reihenfolge */
  function waehleKarten(ids, fort, modus, heute, neuFrei) {
    if (modus === "fehler") return ids.filter(function (id) { return istFehler(fort[id]); });
    if (modus === "faellig") return ids.filter(function (id) { return istFaellig(fort[id], heute); }).concat(ids.filter(function (id) { return !fort[id]; }).slice(0, neuFrei || 0));
    return ids;
  }
  function neuAm(ids, fort, heute) { return ids.filter(function (id) { return fort[id] && fort[id].e === heute; }).length; }
  /* Bewertet die aktuelle Karte der Sitzung {reihe:[{id,w}], pos, log} und rückt weiter */
  function schritt(sitzung, fort, note, heute, jetzt) {
    var e = sitzung.reihe[sitzung.pos], alt = fort[e.id] || null, ein = -1;
    fort[e.id] = bewerte(alt, note, heute, jetzt, e.w);
    if (note === 0) { ein = Math.min(sitzung.pos + 1 + WDH_NACH, sitzung.reihe.length); sitzung.reihe.splice(ein, 0, { id: e.id, w: 1 }); }
    sitzung.log.push({ id: e.id, alt: alt, note: note, ein: ein, w: e.w ? 1 : 0 });
    sitzung.pos++;
  }
  function zurueck(sitzung, fort) {
    var l = sitzung.log.pop(); if (!l) return false;
    sitzung.pos--;
    if (l.ein >= 0) sitzung.reihe.splice(l.ein, 1);
    if (l.alt) fort[l.id] = l.alt; else delete fort[l.id];
    return true;
  }

  /* ---------- Aufgaben ---------- */
  /* Schlüssel einer Variante aus ihrem Text: bleibt gleich, wenn Varianten umsortiert oder ergänzt werden */
  function schluessel(v) {
    var s = v.aufgabe + "\u0001" + (v.auswahl || []).join("\u0001"), a = 0x811c9dc5, b = 0x1000193;
    for (var i = 0; i < s.length; i++) { a = Math.imul(a ^ s.charCodeAt(i), 16777619); b = Math.imul(b + s.charCodeAt(i), 2654435761) ^ (b >>> 13); }
    return (a >>> 0).toString(36) + (b >>> 0).toString(36);
  }
  var REIHENFOLGE = { 1: [1, 2, 3], 2: [2, 3, 1], 3: [3, 2, 1] };
  function stufen(typ) { return [1, 2, 3].filter(function (s) { return typ.varianten.some(function (v) { return v.stufe === s; }); }); }
  function passendeStufe(typ, wunsch) {
    var da = stufen(typ);
    return (REIHENFOLGE[wunsch] || REIHENFOLGE[2]).filter(function (s) { return da.indexOf(s) >= 0; })[0];
  }
  /* Reihenfolge: ungesehen mit neuer Spielart, sonst ungesehen (je zufällig), zuletzt nicht geschafft,
     am längsten zurückliegend; nie die eben gezeigte. alle: Varianten des ganzen Typs (für gesehene Spielarten) */
  function ziehe(varianten, gesehen, ausser, zufall, alle) {
    var z = zufall || Math.random, arten = {}; gesehen = gesehen || {};
    var c = varianten.filter(function (v) { return v.key !== ausser; });
    if (!c.length) c = varianten;
    (alle || varianten).forEach(function (v) { if (gesehen[v.key] && v.spielart) arten[v.spielart] = 1; });
    var neu = c.filter(function (v) { return !gesehen[v.key]; }), neueArt = neu.filter(function (v) { return v.spielart && !arten[v.spielart]; });
    if (neueArt.length) neu = neueArt;
    if (neu.length) return neu[Math.floor(z() * neu.length)];
    return c.slice().sort(function (a, b) { var x = gesehen[a.key], y = gesehen[b.key]; return (y.r === 0) - (x.r === 0) || x.t - y.t; })[0];
  }
  function zieheVariante(typ, wunsch, gesehen, ausser, zufall) {
    var s = passendeStufe(typ, wunsch);
    return ziehe(typ.varianten.filter(function (v) { return v.stufe === s; }), gesehen, ausser, zufall, typ.varianten);
  }
  function stand(typ, gesehen) {
    var r = { alle: typ.varianten.length, gesehen: 0, geschafft: 0, fehler: 0, arten: 0, artenGesehen: 0 }, arten = {};
    typ.varianten.forEach(function (v) {
      var g = gesehen && gesehen[v.key]; if (g) { r.gesehen++; if (g.r === 1) r.geschafft++; if (g.r === 0) r.fehler++; }
      if (v.spielart) arten[v.spielart] = arten[v.spielart] || !!g;
    });
    Object.keys(arten).forEach(function (a) { r.arten++; if (arten[a]) r.artenGesehen++; });
    return r;
  }
  /* „Nur Fehler“: alle zuletzt nicht geschafften Varianten, älteste zuerst */
  function fehlerAufgaben(typen, fortAuf) {
    var aus = [];
    typen.forEach(function (t) { var g = fortAuf[t.id]; if (g) t.varianten.forEach(function (v) { if (g[v.key] && g[v.key].r === 0) aus.push({ typ: t.id, key: v.key, t: g[v.key].t }); }); });
    return aus.sort(function (a, b) { return a.t - b.t; });
  }
  /* Schwächen: Anteil der Fehler, leicht zur Mitte gezogen, damit 3 von 4 vor 1 von 1 steht */
  function schlechteste(liste) { return liste.filter(function (x) { return x.fehl > 0; }).sort(function (a, b) { return (b.fehl + 1) / (b.n + 2) - (a.fehl + 1) / (a.n + 2) || b.fehl - a.fehl; }); }
  function schwacheTypen(typen, fortAuf) {
    return schlechteste(typen.map(function (t) { var s = stand(t, fortAuf[t.id]); return { typ: t, fehl: s.fehler, n: s.fehler + s.geschafft }; }));
  }
  function schwacheGruppen(decks, fort, aus) {
    var m = {}, r = [];
    decks.forEach(function (d) { d.karten.forEach(function (k) {
      var p = fort[k.id], s = d.id + "\u0001" + (k.gruppe || ""); if (!p || aus[k.id]) return;
      if (!m[s]) r.push(m[s] = { deck: d, gruppe: k.gruppe || "", falsch: 0, unsicher: 0, n: 0, ids: [] });
      var g = m[s]; g.n++; if (p.l === 0) g.falsch++; if (p.l === 1) g.unsicher++; if (p.l < 2) g.ids.push(k.id);
    }); });
    r.forEach(function (g) { g.fehl = g.falsch + g.unsicher / 2; });
    return schlechteste(r);
  }
  /* Lösungsschritte „a) …“, „b) …“ zu Teilaufgaben bündeln; Schritte ohne Buchstaben gehören zur laufenden Teilaufgabe */
  function gliedere(loesung) {
    var aus = [], teil = null;
    (loesung || []).forEach(function (s) {
      var m = /^\s*(?:Teil(?:aufgabe)?\s+)?\(?([a-l])\)\s*(?!und\b|bis\b)(\S[\s\S]*)$/i.exec(s.titel || ""), b = m ? m[1].toLowerCase() : null;
      if (!teil || (b && b !== teil.teil)) aus.push(teil = { teil: b, schritte: [] });
      teil.schritte.push({ titel: m ? m[2] : s.titel, text: s.text });
    });
    return aus;
  }
  /* Gemischt üben: zufällig aus der Hälfte der Typen, die am längsten nicht dran waren */
  function naechsterTyp(ids, fortAuf, ausser, zufall) {
    var z = zufall || Math.random, c = ids.length > 1 ? ids.filter(function (i) { return i !== ausser; }) : ids;
    var zeit = {};
    c.forEach(function (i) { var g = fortAuf[i] || {}; zeit[i] = Object.keys(g).reduce(function (m, k) { return Math.max(m, g[k].t); }, 0); });
    c = mische(c, z).sort(function (a, b) { return zeit[a] - zeit[b]; });
    return c[Math.floor(z() * Math.max(1, Math.ceil(c.length / 2)))];
  }

  /* ---------- Probetest ---------- */
  /* Summe der „(3 P)“ an den Teilaufgaben; null, wenn keine dastehen */
  function punkteImText(v) {
    var m = String(v.aufgabe || "").match(/\(\d+(?:,\d+)?[ \u00a0]P(?:unkte?)?\)/g);
    return m ? m.reduce(function (s, x) { return s + parseFloat(x.slice(1).replace(",", ".")); }, 0) : null;
  }
  function zieheTest(test, typen, karten, fortAuf, zufall) {
    var z = zufall || Math.random, benutzt = {};
    return test.slots.map(function (slot) {
      if (slot.karten) {
        var ks = slot.karten.filter(function (k) { return karten[k]; }), frei = ks.filter(function (k) { return !benutzt[k]; });
        ks = frei.length ? frei : ks;
        if (!ks.length) return null;
        var k = ks[Math.floor(z() * ks.length)]; benutzt[k] = 1;
        return { karte: k, punkte: slot.punkte };
      }
      var ts = (slot.typen || []).filter(function (t) { return typen[t]; }), offen = ts.filter(function (t) { return !benutzt[t]; });
      ts = offen.length ? offen : ts;
      if (!ts.length) return null;
      var typ = typen[ts[Math.floor(z() * ts.length)]]; benutzt[typ.id] = 1;
      var vs = typ.varianten.filter(function (v) { return (slot.stufe || [passendeStufe(typ, 2)]).indexOf(v.stufe) >= 0; });
      if (!vs.length) vs = typ.varianten;
      // Lieber Varianten, deren Punkte im Text zum Platz im Test passen. Gibt es keine, zählen die Punkte aus dem Text.
      var passt = vs.filter(function (v) { var p = punkteImText(v); return p === null || Math.abs(p - slot.punkte) < 0.01; });
      if (passt.length) vs = passt;
      var uebrig = vs.filter(function (v) { return !benutzt[typ.id + "|" + v.key]; });
      var v = ziehe(uebrig.length ? uebrig : vs, fortAuf[typ.id], null, z, typ.varianten); benutzt[typ.id + "|" + v.key] = 1;
      var pt = passt.length ? null : punkteImText(v);
      return { typ: typ.id, key: v.key, punkte: pt && pt >= 0.6 * slot.punkte ? pt : slot.punkte };
    }).filter(Boolean);
  }
  function gleicheMenge(a, b) { return a.length === b.length && a.every(function (x) { return b.indexOf(x) >= 0; }); }

  /* ---------- Fortschritt zusammenführen (neuerer Eintrag gewinnt) ---------- */
  function vereinige(hier, datei) {
    var r = { karten: Object.assign({}, hier.karten), aufgaben: {}, verlauf: hier.verlauf.slice() };
    Object.keys(datei.karten || {}).forEach(function (k) { if (!r.karten[k] || r.karten[k].t < datei.karten[k].t) r.karten[k] = datei.karten[k]; });
    Object.keys(hier.aufgaben).concat(Object.keys(datei.aufgaben || {})).forEach(function (t) {
      var a = Object.assign({}, hier.aufgaben[t]), b = (datei.aufgaben || {})[t] || {};
      Object.keys(b).forEach(function (k) { if (!a[k] || a[k].t < b[k].t) a[k] = b[k]; });
      r.aufgaben[t] = a;
    });
    (datei.verlauf || []).forEach(function (v) { if (!r.verlauf.some(function (w) { return w.t === v.t && w.id === v.id; })) r.verlauf.push(v); });
    r.verlauf.sort(function (a, b) { return b.t - a.t; });
    return r;
  }

  return { tagNr: tagNr, tagAusIso: tagAusIso, naechsterTermin: naechsterTermin, sortiereFaecher: sortiereFaecher, bewerte: bewerte,
    istFaellig: istFaellig, istFehler: istFehler, mische: mische, waehleKarten: waehleKarten, neuAm: neuAm, schritt: schritt, zurueck: zurueck,
    schluessel: schluessel, stufen: stufen, passendeStufe: passendeStufe, zieheVariante: zieheVariante, stand: stand,
    fehlerAufgaben: fehlerAufgaben, schwacheTypen: schwacheTypen, schwacheGruppen: schwacheGruppen, gliedere: gliedere,
    naechsterTyp: naechsterTyp, zieheTest: zieheTest, gleicheMenge: gleicheMenge, vereinige: vereinige };
});
