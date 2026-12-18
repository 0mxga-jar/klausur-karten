/* Markdown-light + KaTeX (siehe FORMAT.md). Läuft im Browser und in Node (Prüfwerkzeug, Heft).
   KKText.rendere(text, { katex, bild: fn(pfad) -> url, mass: fn(pfad) -> Breite/Höhe, strikt: fn }) liefert HTML; aller Text wird escaped. */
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

  /* vor, nach: Klammer, Anführungszeichen, Satzzeichen direkt an einer Formel im Text. Sie kommen in den ersten bzw. letzten
     (unteilbaren) Formelteil, damit sie nie allein in einer Zeile stehen. */
  function formelHtml(f, o, vor, nach) {
    var html;
    try {
      html = o.katex.renderToString(f.tex, { displayMode: f.block, throwOnError: !!o.wirf, strict: o.strikt || "ignore", output: "html", trust: false });
    } catch (e) {
      if (o.wirf) throw e;
      html = "<code>" + esc(f.tex) + "</code>";
    }
    var basis = '<span class="katex-base">', i = html.indexOf(basis), ende = html.length - 21; // 21 = drei schließende </span>
    function satz(x) { return '<span class="satz">' + x + "</span>"; }
    if (i < 0 || html.slice(ende) !== "</span></span></span>") html = (vor || "") + html + (nach || "");
    else {
      if (nach) html = html.slice(0, ende) + satz(nach) + html.slice(ende);
      if (vor) html = html.slice(0, i + basis.length) + satz(vor) + html.slice(i + basis.length);
    }
    return '<span class="' + (f.block ? "fd" : "fi") + '">' + html + "</span>";
  }

  function zeile(s, formeln, o) {
    var codes = []; // Code zuerst herausnehmen, damit Sternchen darin (2*3*t) kein Kursiv auslösen
    var h = esc(s)
      .replace(/`([^`\n]+)`/g, function (m, c) { codes.push(c); return "\uE003" + (codes.length - 1) + "\uE004"; })
      .replace(/\*\*(?=\S)([\s\S]+?)\*\*(?!\*)/g, "<strong>$1</strong>")
      .replace(/(^|[^*\wπσ])\*(?![\s*])([^*\n]+?)\*(?![\w*])/g, "$1<em>$2</em>") // π*, σ* sind Orbitale, kein Kursiv
      .replace(/\uE003(\d+)\uE004/g, function (m, i) { return "<code>" + codes[+i] + "</code>"; });
    h = h.replace(/(\d) (?=(?:P|min|s|h|°C|°|%|K|kg|g|mg|m|cm|mm|µm|nm|km|L|ml|mL|kW|W|MW|kWh|bar|mbar|Pa|kPa|MPa|J|kJ|MJ|Hz|MHz|ppm|mol|V|mV|A|mA)(?![\wäöüÄÖÜß]))/g, "$1\u00a0"); // Zahl und Einheit nicht trennen
    h = h.replace(/\n/g, "<br>");
    h = h.replace(new RegExp("([(„]*)" + A + "(\\d+)" + Z + "([.,;:!?)“%]*)", "g"), function (m, vor, i, nach) {
      return formeln[+i].block ? vor + formelHtml(formeln[+i], o) + nach : formelHtml(formeln[+i], o, vor, nach);
    });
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
  /* Tabellenzelle mit Zahl (und Einheit) oder kurzer Kopf („T in °C“): nicht umbrechen */
  function istZahl(c, formeln) {
    var t = c.replace(/\*/g, "").replace(new RegExp("^" + A + "(\\d+)" + Z), function (m, i) { return formeln[+i].tex; }).replace(/[{}]/g, "");
    return /^[-+−–±≈<>]?\s*\d/.test(t) && t.length <= 40 && t.split(/\s+/).length <= 4;
  }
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
        // In der App (mass vorhanden) erst laden, wenn das Bild in die Nähe kommt; das Seitenverhältnis hält den Platz frei
        var v = o.mass && o.mass(m[2]);
        aus.push('<figure class="bild"><img' + (o.mass ? ' loading="lazy" decoding="async"' : "") + (v ? ' style="aspect-ratio:auto ' + (+v) + '"' : "") + ' src="' + esc(o.bild ? o.bild(m[2]) : m[2]) + '" alt="' + esc(m[1]) + '"></figure>');
        i++; continue;
      }
      if ((m = z.match(/^\s*#{1,4}\s+(.*)$/))) { leere(); aus.push("<h4>" + zeile(m[1], formeln, o) + "</h4>"); i++; continue; }
      if (z.indexOf("|") >= 0 && i + 1 < zeilen.length && zeilen[i + 1].indexOf("|") >= 0 && TRENN.test(zeilen[i + 1])) {
        leere();
        var kopf = zellen(z);
        var richtung = zellen(zeilen[i + 1]).map(function (c) { return /^:.*:$/.test(c) ? "mitte" : /:$/.test(c) ? "rechts" : ""; });
        var zelle = function (tag) { return function (c, k) {
          var kl = [richtung[k], (tag === "th" ? c.length < 10 : istZahl(c, formeln)) && "wert"].filter(Boolean).join(" ");
          return "<" + tag + (kl ? ' class="' + kl + '"' : "") + ">" + zeile(c, formeln, o) + "</" + tag + ">"; }; };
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
  /* Für Suche und Listen: Text ohne Auszeichnung, Formeln näherungsweise in Unicode */
  var ZEICHEN = { cdot: "·", times: "×", pm: "±", approx: "≈", neq: "≠", ne: "≠", leq: "≤", le: "≤", geq: "≥", ge: "≥", ll: "≪", gg: "≫", to: "→", rightarrow: "→", rightleftharpoons: "⇌", Rightarrow: "⇒", Leftrightarrow: "⇔", infty: "∞", partial: "∂", nabla: "∇",
    int: "∫", sum: "Σ", prod: "Π", sqrt: "√", propto: "∝", circ: "°", in: "∈", ldots: "…", dots: "…", cdots: "…", alpha: "α", beta: "β", gamma: "γ", delta: "δ", epsilon: "ε", varepsilon: "ε", zeta: "ζ", eta: "η", theta: "θ", vartheta: "ϑ", kappa: "κ",
    lambda: "λ", mu: "μ", nu: "ν", xi: "ξ", pi: "π", rho: "ρ", sigma: "σ", tau: "τ", varphi: "φ", phi: "φ", chi: "χ", psi: "ψ", omega: "ω", Gamma: "Γ", Delta: "Δ", Theta: "Θ", Lambda: "Λ", Pi: "Π", Sigma: "Σ", Phi: "Φ", Psi: "Ψ", Omega: "Ω", lVert: "‖", rVert: "‖" };
  function formelText(t) {
    function lz(g, i) { return /[A-Za-z]/.test(g.charAt(i - 1)) ? " " : ""; } // sonst klebt der Bruch am Befehl davor (\\int\\frac)
    function kl(x) { x = x.trim(); return /^.+[-+ ]/.test(x) ? "(" + x + ")" : x; } // Summen im Bruch klammern
    return t.replace(/\\(?:d?t?frac)\s*\{([^{}]*)\}\s*\{([^{}]*)\}/g, function (m, z, n, i, g) { return lz(g, i) + kl(z) + "/" + kl(n); }).replace(/\\(?:d?t?frac)\s*(\d)\s*(\w)/g, function (m, z, n, i, g) { return lz(g, i) + z + "/" + n; }).replace(/\\(dot|ddot|bar|vec|hat|tilde)\s*\{?(\\?[A-Za-z]+)\}?/g, function (m, a, x) {
      var z = { dot: "\u0307", ddot: "\u0308", bar: "\u0304", vec: "\u20d7", hat: "\u0302", tilde: "\u0303" }[a]; x = x[0] === "\\" ? ZEICHEN[x.slice(1)] || x.slice(1) : x; return x[0] + z + x.slice(1); })
      .replace(/\\(?:mathrm|text|mathbf|mathit|operatorname|left|right|big|Big|displaystyle|begin\{[^}]*\}|end\{[^}]*\}|underline|quad|qquad)(?![A-Za-z])/g, " ").replace(/\\[,;:! ]/g, " ").replace(/\\\\|&/g, " ")
      .replace(/\\([A-Za-z]+)/g, function (m, n) { return ZEICHEN[n] || n; })
      .replace(/([\^_])(?:\{([-−+\d]+)\}|(\d))/g, function (m, art, lang, kurz) { var v = art === "^" ? "⁰¹²³⁴⁵⁶⁷⁸⁹⁻⁺" : "₀₁₂₃₄₅₆₇₈₉₋₊"; return (lang || kurz).replace(/./g, function (c) { return v["0123456789-+".indexOf(c === "−" ? "-" : c)]; }); })
      .replace(/([\^_])\{([^{}]{2,})\}/g, "$1($2)").replace(/\s*([·×])\s*/g, "$1").replace(/[{}\\]/g, "").replace(/\s+/g, " ").trim();
  }
  function klartext(text) {
    var t = trenne(text);
    return t.text.replace(/!\[[^\]]*\]\([^)]*\)/g, "").replace(/\*\*|`/g, "").replace(/\n+/g, " ")
      .replace(new RegExp(A + "(\\d+)" + Z, "g"), function (m, i) { return formelText(t.formeln[+i].tex); }).replace(/\uE002/g, "$").trim();
  }
  function bilder(text) {
    var r = [], re = /!\[([^\]]*)\]\(([^)]*)\)/g, m;
    while ((m = re.exec(String(text || "")))) r.push({ alt: m[1], pfad: m[2], eigeneZeile: true });
    return r;
  }
  return { rendere: rendere, rendereZeile: rendereZeile, trenne: trenne, klartext: klartext, bilder: bilder, esc: esc };
});
