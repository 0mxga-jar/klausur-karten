# Klausur-Karten

Lern-App (PWA) für vier Klausuren im WiSe 26/27: Karten, Aufgaben mit Lösungsweg, Rezepte und Probetests auf Zeit. Statisches HTML/CSS/JS ohne Build-Schritt. Alle Inhalte sind beim Öffnen schon drin, danach läuft die App offline.

**Installieren (Android):** Seite in Chrome öffnen, warten bis unten „offline bereit“ steht, dann Menü (⋮) → „App installieren“.

**Bedienung**
- **Karten:** Decks ankreuzen, Modus wählen, Start. „Falsch“ kommt in der Sitzung noch einmal und morgen wieder, „Unsicher“ nach 2 Tagen, „Richtig“ nach 1, 3, 7, 14, 30 Tagen. „‹ Vorige“ nimmt die letzte Bewertung zurück. Deckname antippen: alle Karten mit Suche, einzeln an/aus. Laptop: Leertaste, 1/2/3, Pfeil links.
- **Aufgaben:** Typ antippen, auf Papier rechnen, Ergebnis, dann Lösungsweg aufdecken. „Neue Aufgabe“ zieht eine noch nicht gesehene Variante. Mit Häkchen werden nur diese Typen gemischt.
- **Probetest:** zieht zufällig Aufgaben, Uhr läuft (auch bei geschlossener App, außer bei Pause), Punkte trägst du am Ende selbst ein.
- **Fortschritt sichern/laden:** Der Fortschritt liegt nur auf dem Gerät. Beim Laden einer Sicherung gewinnt je Karte der neuere Eintrag.

**Inhalte ändern:** JSON/SVG in `daten/<fach>/` ändern, dann im Material-Repo `werkzeuge/pruefe_daten.py` und `werkzeuge/baue_index.py` ausführen und alles committen. Die App lädt beim nächsten Öffnen mit Netz nur geänderte Dateien nach. Der Fortschritt hängt an den IDs (bei Aufgaben am Aufgabentext) und bleibt erhalten. Termine: `daten/faecher.json`.

**Dateien:** `app.js` (Oberfläche), `logic.js` (Wiederholung, Ziehen, Tests), `text.js` (Markdown und Formeln), `style.css`, `sw.js` (Offline; Version und Dateiliste erzeugt `baue_index.py`), `lib/katex/` (KaTeX 0.19.1, MIT-Lizenz), `daten/index.json` (erzeugt).

**Lokal testen:** `python3 -m http.server 8000` im übergeordneten Ordner, dann `http://localhost:8000/klausur-karten/`.
