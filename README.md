# Klausur-Karten

Lern-App (PWA) für vier Klausuren im WiSe 26/27: Karten, Aufgaben mit Lösungsweg, Rezepte und Probetests auf Zeit, dazu eine kleine Mathe-Auffrischung. Statisches HTML/CSS/JS ohne Build-Schritt. Nach dem ersten Laden läuft die App offline.

**Installieren (Android):** Seite in Chrome öffnen, warten bis unten „offline bereit“ steht, dann Menü (⋮) → „App installieren“.

**Bedienung**
- **Fachseite:** oben „Überblick“ (zuerst lesen), ganz unten klein die Termine. Die „‹“-Knöpfe gehen denselben Weg zurück wie die Zurück-Taste des Handys.
- **Karten:** Decks ankreuzen, Modus wählen, Start. „Fällige“ (Standard nach der ersten Bewertung) = fällige Karten plus neue bis zur Zahl „Neue Karten pro Tag“; eine andere Wahl gilt für den Tag. „Falsch“ kommt in der Sitzung noch einmal und morgen wieder, „Unsicher“ nach 2 Tagen, „Richtig“ nach 1, 3, 7, 14, 30 Tagen. „‹ Vorige“ nimmt die letzte Bewertung zurück. Deckname antippen: alle Karten mit Suche, einzeln an/aus. Laptop: Leertaste, 1/2/3, Pfeil links.
- **Aufgaben:** Typ antippen, auf Papier rechnen, Ergebnis, dann Lösungsweg aufdecken. „Neue Aufgabe“ zieht zuerst ungesehene Varianten mit neuer Spielart, dann übrige ungesehene, dann nicht geschaffte, dann die älteste. Mit Häkchen werden bei „Gemischt“ nur diese Typen gezogen. „Nur Fehler“ zeigt alles, was zuletzt nicht geschafft war. Ab 16 Typen: Suche und einklappbare Gruppen.
- **Schwächen** (erscheint, sobald es welche gibt): Aufgabentypen und Kartengruppen mit den schlechtesten Ergebnissen, antippen übt sie direkt.
- **Probetest:** zieht zufällig Aufgaben, die Uhr läuft, Pause möglich. War die App zwischendurch zu, fragt sie, ob die Uhr weiterlief oder ab dort weitergeht. Punkte in halben Schritten trägst du selbst ein; Aufgaben unter der Hälfte lassen sich in „Nur Fehler“ übernehmen. Tests sind nach `gruppe` gegliedert. **Generalprobe:** Tests mit Aufgaben, die es sonst nirgends in der App gibt (Typen mit `"nurTest": true`); vor dem Start steht der Hinweis, sie aufzuheben, danach „schon geschrieben am …“.
- **Einstellungen** (Symbol oben rechts auf der Startseite): Hell/Dunkel/Wie Handy (`kk.design`), Fortschritt sichern und laden, App installieren, Stand der Inhalte.
- **Fortschritt sichern/laden:** Der Fortschritt liegt nur auf dem Gerät. Beim Laden einer Sicherung gewinnt je Karte der neuere Eintrag.

**Inhalte ändern:** JSON/SVG in `daten/<fach>/` ändern, dann im Material-Repo `werkzeuge/pruefe_daten.py` und `werkzeuge/baue_index.py` ausführen (auch nach Änderungen an App-Dateien) und alles committen. Die App lädt beim nächsten Öffnen mit Netz nur geänderte Dateien nach und wechselt erst auf den neuen Stand, wenn er vollständig ist. Der Fortschritt hängt an den IDs (bei Aufgaben am Aufgabentext) und bleibt erhalten. Termine und Fachnamen: `daten/faecher.json` (`"klein": true` = nur Karten, Link ganz unten auf der Startseite). `reihenfolge: 0` steht ganz oben; die Rezeptdatei mit dem Namen „Überblick“ ist zusätzlich die erste Zeile der Fachseite. Gleiche `gruppe` wird in Listen zusammengezogen.

**Dateien:** `app.js` (Oberfläche), `logic.js` (Wiederholung, Ziehen, Schwächen, Tests), `text.js` (Markdown und Formeln), `style.css`, `sw.js` (Offline, lädt Inhalte im Hintergrund und setzt nach Abbruch fort; Version und Dateiliste erzeugt `baue_index.py`), `lib/katex/` (KaTeX 0.19.1, MIT-Lizenz), `daten/index.json` (erzeugt: Dateien mit Hash, Größe, Seitenverhältnis). JSON wird je Fach erst beim Öffnen des Fachs gelesen, Bilder erst bei Anzeige. Gespeichert wird in `localStorage` unter `kk.*`.

**Lokal testen:** `python3 -m http.server 8000` im übergeordneten Ordner, dann `http://localhost:8000/klausur-karten/`.
