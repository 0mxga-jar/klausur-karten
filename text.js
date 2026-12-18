/* Markdown-light + KaTeX (siehe FORMAT.md). Läuft im Browser und in Node (Prüfwerkzeug, Heft).
   KKText.rendere(text, { katex, bild: fn(pfad) -> url, strikt: fn }) liefert HTML; aller Text wird escaped. */
(function (wurzel, fabrik) {
  if (typeof module === "object" && module.exports) module.exports = fabrik();
  else wurzel.KKText = fabrik();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  var A = "\uE000", Z = "\uE001", DOLLAR = "\uE002";
  var FORMEL = /\\\$|\$\$([\s\S]+?)\$\$|\$((?:\\[^\n]|[^$\\\n])+?)\$/g;

  function esc(s) {
    return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }

  /* Formeln durch Platzhalter ersetzen, damit Markdown-Regeln sie nicht anfassen */
  function trenne(text) {
    var formeln = [];
    var t = String(text === undefined || text === null ? "" : text).replace(/\r\n?/g, "\n").replace(FORMEL, function (m, block, zeile) {
      if (m === "\\$") return DOLLAR;
      formeln.push({ tex: (block !== undefined ? block : zeile).trim(), block: block !== undefined });
      return A + (formeln.length - 1) + Z;
    });
    return { text: t, formeln: formeln };
  }

  function formelHtml(f, o) {
    var html;
    try {
      html = o.katex.renderToString(f.tex, { displayMode: f.block, throwOnError: !!o.wirf, strict: o.strikt || "ignore", output: "html", trust: false });
    } catch (e) {
      if (o.wirf) throw e;
      html = "<code>" + esc(f.tex) + "</code>";
    }
    return '<span class="' + (f.block ? "fd" : "fi") + '">' + html + "</span>";
  }

  function zeile(s, formeln, o) {
    var h = esc(s)
      .replace(/`([^`\n]+)`/g, "<code>$1</code>")
      .replace(/\*\*(?=\S)([\s\S]+?)\*\*/g, "<strong>$1</strong>")
      .replace(/(^|[^*\w])\*(?![\s*])([^*\n]+?)\*(?![\w*])/g, "$1<em>$2</em>");
    // kein Umbruch zwischen Formel und Satzzeichen
    h = h.replace(new RegExp("([(„])" + A, "g"), "$1\u2060" + A).replace(new RegExp(Z + "([.,;:!?)“%])", "g"), Z + "\u2060$1");
    h = h.replace(/\n/g, "<br>");
    h = h.replace(new RegExp(A + "(\\d+)" + Z, "g"), function (m, i) { return formelHtml(formeln[+i], o); });
    return h.replace(/\uE002/g, "$");
  }
  /* Zeilenumbrüche direkt neben abgesetzten Formeln entfernen */
  function absatz(s, formeln, o) {
    s = s.trim().replace(new RegExp("\\n?[ \\t]*" + A + "(\\d+)" + Z + "[ \\t]*\\n?", "g"), function (m, i) {
      return formeln[+i].block ? A + i + Z : m;
    });
    return zeile(s, formeln, o);
  }

  var BILD = /^\s*!\[([^\]]*)\]\(([^)\s]+)\)\s*$/;
  var PUNKT = /^(\s*)([-*•]|\d+[.)])\s+(.*)$/;
  var TRENN = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/;
  function einzug(z) { return z.match(/^\s*/)[0].replace(/\t/g, "    ").length; }
  function zellen(z) { return z.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map(function (c) { return c.trim(); }); }

  function bloecke(zeilen, formeln, o) {
    var aus = [], puffer = [], i = 0;
    function leere() {
      if (puffer.length) aus.push("<p>" + absatz(puffer.join("\n"), formeln, o) + "</p>");
      puffer = [];
    }
    while (i < zeilen.length) {
      var z = zeilen[i], m;
      if (!z.trim()) { leere(); i++; continue; }
      if ((m = z.match(BILD))) {
        leere();
        aus.push('<figure class="bild"><img src="' + esc(o.bild ? o.bild(m[2]) : m[2]) + '" alt="' + esc(m[1]) + '"></figure>');
        i++; continue;
      }
      if ((m = z.match(/^\s*#{1,4}\s+(.*)$/))) { leere(); aus.push("<h4>" + zeile(m[1], formeln, o) + "</h4>"); i++; continue; }
      if (z.indexOf("|") >= 0 && i + 1 < zeilen.length && zeilen[i + 1].indexOf("|") >= 0 && TRENN.test(zeilen[i + 1])) {
        leere();
        var kopf = zellen(z);
        var richtung = zellen(zeilen[i + 1]).map(function (c) { return /^:.*:$/.test(c) ? "mitte" : /:$/.test(c) ? "rechts" : ""; });
        var zelle = function (tag) { return function (c, k) {
          return "<" + tag + (richtung[k] ? ' class="' + richtung[k] + '"' : "") + ">" + zeile(c, formeln, o) + "</" + tag + ">"; }; };
        var t = kopf.some(function (c) { return c; }) ? "<thead><tr>" + kopf.map(zelle("th")).join("") + "</tr></thead>" : "";
        t += "<tbody>"; i += 2;
        while (i < zeilen.length && zeilen[i].trim() && zeilen[i].indexOf("|") >= 0) { t += "<tr>" + zellen(zeilen[i]).map(zelle("td")).join("") + "</tr>"; i++; }
        aus.push('<div class="tabelle"><table>' + t + "</tbody></table></div>");
        continue;
      }
      if ((m = z.match(PUNKT))) {
        leere();
        var basis = einzug(z), zahl = /\d/.test(m[2]), punkte = [], start = parseInt(m[2], 10);
        while (i < zeilen.length) {
          var p = zeilen[i].match(PUNKT);
          if (p && einzug(zeilen[i]) <= basis + 1) {
            if (/\d/.test(p[2]) !== zahl) break;
            punkte.push([p[3]]); i++; continue;
          }
          if (!zeilen[i].trim()) { // Leerzeile: Liste geht weiter, wenn ein Punkt oder eingerückter Text folgt
            var n = i; while (n < zeilen.length && !zeilen[n].trim()) n++;
            if (n >= zeilen.length) { i = n; break; }
            var q = zeilen[n].match(PUNKT);
            if (einzug(zeilen[n]) > basis + 1 || (q && einzug(zeilen[n]) >= basis && /\d/.test(q[2]) === zahl)) {
              if (einzug(zeilen[n]) > basis + 1) punkte[punkte.length - 1].push("");
              i = n; continue;
            }
            break;
          }
          if (BILD.test(zeilen[i]) && einzug(zeilen[i]) <= basis + 1) break;
          punkte[punkte.length - 1].push(zeilen[i].replace(new RegExp("^\\s{0," + (basis + 3) + "}"), "")); i++;
        }
        aus.push((zahl ? "<ol" + (start !== 1 ? ' start="' + start + '"' : "") + ">" : "<ul>") + punkte.map(function (pz) {
          var innen = bloecke(pz, formeln, o);
          return "<li>" + (innen.length && /^<p>/.test(innen[0]) ? innen[0].replace(/^<p>|<\/p>$/g, "") + innen.slice(1).join("") : innen.join("")) + "</li>";
        }).join("") + (zahl ? "</ol>" : "</ul>"));
        continue;
      }
      puffer.push(z); i++;
    }
    leere();
    return aus;
  }

  function rendere(text, o) {
    var t = trenne(text);
    return bloecke(t.text.split("\n"), t.formeln, o).join("");
  }
  /* Eine einzelne Zeile ohne Absatz (Titel, Listenpunkte) */
  function rendereZeile(text, o) {
    var t = trenne(text);
    return zeile(t.text.trim(), t.formeln, o);
  }
  /* Für Suche und Listen: Text ohne Auszeichnung */
  function klartext(text) {
    var t = trenne(text);
    return t.text.replace(/!\[[^\]]*\]\([^)]*\)/g, "").replace(/\*\*|`/g, "").replace(/\n+/g, " ")
      .replace(new RegExp(A + "(\\d+)" + Z, "g"), function (m, i) { return t.formeln[+i].tex.replace(/\\(mathrm|text|left|right|,|;|!)/g, "").replace(/[{}\\]/g, ""); }).trim();
  }
  function bilder(text) {
    var r = [], re = /!\[([^\]]*)\]\(([^)]*)\)/g, m;
    while ((m = re.exec(String(text || "")))) r.push({ alt: m[1], pfad: m[2], eigeneZeile: true });
    return r;
  }
  return { rendere: rendere, rendereZeile: rendereZeile, trenne: trenne, klartext: klartext, bilder: bilder, esc: esc };
});
