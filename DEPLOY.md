# KOSMOBAGGER als PWA auf GitHub Pages veröffentlichen

Dieser Ordner ist eine **installierbare, offline-fähige PWA**. Auf GitHub Pages läuft sie
über HTTPS und lässt sich auf iPhone/iPad/Android/Mac/Windows „als App" hinzufügen.

## Einmalig veröffentlichen

1. Auf **github.com** ein **neues, leeres Repository** anlegen (z. B. `kosmobagger`) —
   ohne README/Lizenz/.gitignore.
2. In diesem Ordner (`07_App`) im Terminal (das Repo ist schon initialisiert & committet):
   ```
   git remote add origin https://github.com/<DEIN-NAME>/kosmobagger.git
   git branch -M main
   git push -u origin main
   ```
3. Im Repo: **Settings → Pages → Source: „Deploy from a branch" → Branch `main` / `/(root)`
   → Save.**
4. Nach ~1 Minute live unter **https://<DEIN-NAME>.github.io/kosmobagger/**

## Installieren
- **iPhone/iPad (Safari):** Teilen → „Zum Home-Bildschirm".
- **Android (Chrome):** Menü → „App installieren".
- **Mac/Windows (Chrome/Edge):** Installations-Symbol in der Adressleiste.

Danach läuft alles **offline** (Service-Worker cached App + alle 28 Karten + Icons).

## Aktualisieren
Dateien ändern → `python3 build_app.py` → `npm test` → committen → pushen. Und in **`sw.js`** die
`CACHE`-Version hochzählen (`v78` → `v79`, ebenso `APP_VERSION` in `app.js`), damit installierte Geräte die
neue Fassung laden. Das Präfix `kosmobagger-app-` nicht ändern: Andere Apps unter derselben
github.io-Adresse teilen sich den Speicher.

Eine neue Version wird erst im Menü geladen, nie mitten in einer Partie.

Kartenbilder liegen als **WebP** in `cards/` (Druckdateien bleiben in `05_Pipeline/out/`). Neue Bilder mit
Qualität 88 umwandeln und die Namen in `cards.js` und `sw.js` eintragen.

**Vorlesestimme:** Jeder gesprochene Satz ist eine Aufnahme in `assets/voice/` (ElevenLabs, Modell Eleven v4,
Stimme «Arthur»). Zuordnung: `voice.js`, gesprochener Wortlaut: `assets/voice/texte.json`. Wer einen Satz oder
eine Kartengeschichte ändert, muss sie neu aufnehmen; `node test_voice.mjs` meldet fehlende oder veraltete Aufnahmen.
Zum Sprechen ß statt ss schreiben («große», «Straße»), sonst wird der Vokal zu kurz.

## Gut zu wissen
- **Einstieg ist `index.html`** (modulare Fassung, lädt `app.js`/`engine.js`/`cards.js`/`voice.js`).
  Für den reinen Doppelklick ohne Server gibt es weiterhin `KOSMOBAGGER.html` (gebündelt).
- Alle Pfade sind **relativ** — die App funktioniert an jedem Pages-Unterpfad.
- Dev-Werkzeuge im Ordner (`build_app.py`, `make_pwa_icons.py`, `test_*.mjs`) stören das
  Hosting nicht; sie werden einfach mit ausgeliefert (oder du löschst sie vor dem Push).
