#!/usr/bin/env python3
"""Buendelt cards.js + engine.js + voice.js + app.js + style.css + index.html zu EINER
selbst-enthaltenen KOSMOBAGGER.html (laeuft per Doppelklick, ohne Server).
Die ES-Module-Schluesselwoerter (import/export) werden entfernt, damit alles als
ein klassisches <script> laeuft (file:// erlaubt keine Modul-Imports)."""
import hashlib
import re
from pathlib import Path

HIER = Path(__file__).resolve().parent

def strip_module(js):
    out = []
    for line in js.splitlines():
        if re.match(r"\s*import\s.+from\s+[\"'].+[\"'];?\s*$", line):
            continue                                   # import-Zeile weg
        line = re.sub(r"^\s*export\s+(const|class|function|let|var)\s", r"\1 ", line)
        out.append(line)
    return "\n".join(out)

cards = strip_module((HIER / "cards.js").read_text(encoding="utf-8"))
engine = strip_module((HIER / "engine.js").read_text(encoding="utf-8"))
voice = strip_module((HIER / "voice.js").read_text(encoding="utf-8"))
app = strip_module((HIER / "app.js").read_text(encoding="utf-8"))
css = (HIER / "style.css").read_text(encoding="utf-8")
html = (HIER / "index.html").read_text(encoding="utf-8")

bundle = "\n\n".join(["// ==== cards ====", cards, "// ==== engine ====", engine, "// ==== voice ====", voice, "// ==== app ====", app])

html = html.replace('<link rel="stylesheet" href="style.css" />', f"<style>\n{css}\n</style>")
html = html.replace('<script type="module" src="app.js"></script>', f"<script>\n{bundle}\n</script>")

# Einzeldatei laeuft per file:// -> ohne Service-Worker und ohne CSP (dort gaebe es kein 'self')
html = html.replace('<script src="pwa.js"></script>\n', "")
html = re.sub(r'<!-- Nur eigene Dateien.*?-->\n<meta http-equiv="Content-Security-Policy"[^>]*>\n', "", html, flags=re.S)
assert "app.js" not in re.sub(r"<script>.*</script>", "", html, flags=re.S), "Einbettung unvollstaendig"

(HIER / "KOSMOBAGGER.html").write_text(html, encoding="utf-8")
print("KOSMOBAGGER.html gebaut:", len((HIER / "KOSMOBAGGER.html").read_text(encoding='utf-8')), "Zeichen")

# Der Service-Worker liefert alles aus dem Zwischenspeicher. Nur wenn sich sw.js aendert, holen Geraete die neue
# Version. Darum steht hier eine Pruefsumme des Programms: So kann kein Update unbemerkt ausbleiben.
shell = ["index.html", "style.css", "app.js", "pwa.js", "engine.js", "cards.js", "voice.js", "manifest.webmanifest"]
stand = hashlib.sha256(b"".join((HIER / f).read_bytes() for f in shell)).hexdigest()[:12]
sw = HIER / "sw.js"
text, n = re.subn(r'(?m)^// Stand: .*$', f"// Stand: {stand}", sw.read_text(encoding="utf-8"))
assert n == 1, "Zeile '// Stand:' fehlt in sw.js"
sw.write_text(text, encoding="utf-8")
