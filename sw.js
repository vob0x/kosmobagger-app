// KOSMOBAGGER PWA Service-Worker.
// Alles CACHE-FIRST: Die App oeffnet sofort, auch wenn das Handy sie im Hintergrund beendet hat.
// Eine neue Version laedt im Hintergrund und gilt ab dem naechsten Start. Version bei Release erhoehen.
// Eigener Name: Unter vob0x.github.io liegen mehrere Apps, die sich den Speicher teilen.
// Stand: 26f501a5a52d
const PREFIX = "kosmobagger-app-";
const CACHE = PREFIX + "v87";
// Nur EIGENE alte Zwischenspeicher loeschen (bis v76 hiessen sie kosmobagger-v##; das Schwester-Repo nutzt kosmobagger-v2).
const isOld = k => k !== CACHE && (k.startsWith(PREFIX) || /^kosmobagger-v\d{2,}$/.test(k));
const ASSETS = [
  "./",
  "index.html",
  "style.css",
  "app.js",
  "pwa.js",
  "engine.js",
  "cards.js",
  "voice.js",
  "manifest.webmanifest",
  "cards/ABSCHLEPPER.webp",
  "cards/BAU-1_Schaufel-Helfer.webp",
  "cards/BAU-2_Mini-Bagger.webp",
  "cards/BAU-3_Radlader.webp",
  "cards/BAU-4_Beton-Mischer.webp",
  "cards/BAU-5_Turbo-Bagger.webp",
  "cards/BAU-6_Riesen-Kran.webp",
  "cards/BOOSTER_BAT.webp",
  "cards/BOOSTER_FUEL.webp",
  "cards/KOS-1_Sternen-Funke.webp",
  "cards/KOS-2_Raketen-Flitzer.webp",
  "cards/KOS-3_Mond-Rover.webp",
  "cards/KOS-4_Sternen-Kran.webp",
  "cards/KOS-5_Planeten-Bohrer.webp",
  "cards/KOS-6_Galaxie-Riese.webp",
  "cards/RUECKSEITE.webp",
  "cards/TEC-1_Schrauben-Bot.webp",
  "cards/TEC-2_Helfer-Roboter.webp",
  "cards/TEC-3_Bohr-Roboter.webp",
  "cards/TEC-4_Blitz-Drohne.webp",
  "cards/TEC-5_Mega-Roboter.webp",
  "cards/TEC-6_Boss-Roboter.webp",
  "cards/TRK-1_Flink-Lieferwagen.webp",
  "cards/TRK-2_Flitzer-Truck.webp",
  "cards/TRK-3_Tank-Laster.webp",
  "cards/TRK-4_Schwerlast-Truck.webp",
  "cards/TRK-5_Monster-Truck.webp",
  "cards/TRK-6_Riesen-Schlepper.webp",
  "icons/apple-touch-icon.png",
  "icons/favicon-64.png",
  "icons/icon-192.png",
  "icons/icon-512-maskable.png",
  "icons/icon-512.png",
  "assets/board.webp",
  "assets/hero.webp",
  "assets/intro.mp4",
  "assets/win.mp4",
  "assets/lose.mp4",
  "assets/erklaervideo.mp4",
  "assets/erklaervideo_poster.jpg",
  "assets/batterie.png",
  "assets/kanister.png",
  "assets/kristall.png",
  "assets/kurzregeln.webp",
  "assets/fonts/fredoka-700.woff2",
  "assets/symbole/abschlepper.webp",
  "assets/symbole/allein.webp",
  "assets/symbole/bauen.webp",
  "assets/symbole/buch.webp",
  "assets/symbole/daumen.webp",
  "assets/symbole/eltern.webp",
  "assets/symbole/film.webp",
  "assets/symbole/finger.webp",
  "assets/symbole/geschenk.webp",
  "assets/symbole/haus.webp",
  "assets/symbole/karten.webp",
  "assets/symbole/m-boss.webp",
  "assets/symbole/m-bossflaw.webp",
  "assets/symbole/m-centurion.webp",
  "assets/symbole/m-comeback.webp",
  "assets/symbole/m-fast.webp",
  "assets/symbole/m-first.webp",
  "assets/symbole/m-gesperrt.webp",
  "assets/symbole/m-legend.webp",
  "assets/symbole/m-marathon.webp",
  "assets/symbole/m-master.webp",
  "assets/symbole/m-perfect.webp",
  "assets/symbole/m-shutout.webp",
  "assets/symbole/m-speedrun.webp",
  "assets/symbole/m-streak10.webp",
  "assets/symbole/m-streak20.webp",
  "assets/symbole/m-streak3.webp",
  "assets/symbole/m-streak5.webp",
  "assets/symbole/m-underdog.webp",
  "assets/symbole/m-veteran.webp",
  "assets/symbole/m-worlds.webp",
  "assets/symbole/m-worlds5.webp",
  "assets/symbole/m-worldsflaw.webp",
  "assets/symbole/nochmal.webp",
  "assets/symbole/plus.webp",
  "assets/symbole/pokal.webp",
  "assets/symbole/schloss.webp",
  "assets/symbole/sparschwein.webp",
  "assets/symbole/tipp.webp",
  "assets/symbole/ton.webp",
  "assets/symbole/tonaus.webp",
  "assets/symbole/turbo.webp",
  "assets/symbole/ueben.webp",
  "assets/symbole/weitergeben.webp",
  "assets/symbole/werkzeug.webp",
  "assets/symbole/winken.webp",
  "assets/symbole/zahnrad.webp",
  "assets/symbole/zurueck.webp",
  "assets/symbole/zuzweit.webp",
  "assets/voice/still.mp3",
  "assets/voice/bio-BAU-1.mp3",
  "assets/voice/bio-BAU-2.mp3",
  "assets/voice/bio-BAU-3.mp3",
  "assets/voice/bio-BAU-4.mp3",
  "assets/voice/bio-BAU-5.mp3",
  "assets/voice/bio-BAU-6.mp3",
  "assets/voice/bio-KOS-1.mp3",
  "assets/voice/bio-KOS-2.mp3",
  "assets/voice/bio-KOS-3.mp3",
  "assets/voice/bio-KOS-4.mp3",
  "assets/voice/bio-KOS-5.mp3",
  "assets/voice/bio-KOS-6.mp3",
  "assets/voice/bio-TEC-1.mp3",
  "assets/voice/bio-TEC-2.mp3",
  "assets/voice/bio-TEC-3.mp3",
  "assets/voice/bio-TEC-4.mp3",
  "assets/voice/bio-TEC-5.mp3",
  "assets/voice/bio-TEC-6.mp3",
  "assets/voice/bio-TRK-1.mp3",
  "assets/voice/bio-TRK-2.mp3",
  "assets/voice/bio-TRK-3.mp3",
  "assets/voice/bio-TRK-4.mp3",
  "assets/voice/bio-TRK-5.mp3",
  "assets/voice/bio-TRK-6.mp3",
  "assets/voice/verlassen.mp3",
  "assets/voice/welten.mp3",
  "assets/voice/welten-1.mp3",
  "assets/voice/welten-2.mp3",
  "assets/voice/besetzt.mp3",
  "assets/voice/noch-1.mp3",
  "assets/voice/noch-2.mp3",
  "assets/voice/noch-3.mp3",
  "assets/voice/geht-nicht.mp3",
  "assets/voice/dran-1.mp3",
  "assets/voice/dran-2.mp3",
  "assets/voice/nimm-eins.mp3",
  "assets/voice/nimm-treibstoff.mp3",
  "assets/voice/helle-karte.mp3",
  "assets/voice/zu-wenig.mp3",
  "assets/voice/neu-hier.mp3",
  "assets/voice/hallo.mp3",
  "assets/voice/bleibt-stehen.mp3",
  "assets/voice/antippen.mp3",
  "assets/voice/turbo.mp3",
  "assets/voice/bauen.mp3",
  "assets/voice/weiter.mp3",
  "assets/voice/kristall-noch-1.mp3",
  "assets/voice/groessere-zahl.mp3",
  "assets/voice/geschafft.mp3",
  "assets/voice/weltkraefte-1.mp3",
  "assets/voice/weltkraefte-2.mp3",
  "assets/voice/weltkraefte-3.mp3",
  "assets/voice/gewinnst.mp3",
  "assets/voice/gewinnt-1.mp3",
  "assets/voice/gewinnt-2.mp3",
  "assets/voice/verloren-0.mp3",
  "assets/voice/verloren-1.mp3",
  "assets/voice/verloren-2.mp3",
  "assets/voice/verloren-3.mp3",
  "assets/voice/verloren-4.mp3",
  "assets/voice/neu-weltkraefte.mp3",
  "assets/voice/geschenk.mp3",
  "assets/sfx/clash.wav",
  "assets/sfx/click.wav",
  "assets/sfx/lose.wav",
  "assets/sfx/place.wav",
  "assets/sfx/reveal.wav",
  "assets/sfx/score.wav",
  "assets/sfx/tick.wav",
  "assets/sfx/win.wav"
];
const MEDIA = /\.(png|jpe?g|webp|gif|svg|wav|mp3|ogg|mp4|webm|woff2?)$/i;
// Nur gute, eigene Antworten merken (keine Fehlerseiten).
const keep = (req, res) => { if (res.ok && res.status === 200 && res.type === "basic") { const c = res.clone(); caches.open(CACHE).then(ca => ca.put(req, c)).catch(() => {}); } };
const fromCache = (r, o) => caches.open(CACHE).then(c => c.match(r, o));
// AUSFALLSICHER: einzelne fehlgeschlagene Assets (z. B. ein grosses Video auf langsamer Leitung)
// duerfen das Update NICHT blockieren. Sonst bleibt die alte Version aktiv -> Videos fehlen.
self.addEventListener("install", e => {
  e.waitUntil((async () => {
    const c = await caches.open(CACHE);
    const add = a => c.add(new Request(a, { cache: "no-cache" }));
    await Promise.all(ASSETS.filter(a => !MEDIA.test(a)).map(add));          // Programm: nur vollstaendig, sonst bleibt die alte Version
    await Promise.allSettled(ASSETS.filter(a => MEDIA.test(a)).map(add));    // Bilder, Ton, Film: Fehler egal
    await self.skipWaiting();
  })());
});
self.addEventListener("activate", e => { e.waitUntil(caches.keys().then(ks => Promise.all(ks.filter(isOld).map(k => caches.delete(k)))).then(() => self.clients.claim())); });
self.addEventListener("fetch", e => {
  const req = e.request; if (req.method !== "GET") return;

  // VIDEO-STREAMING: iOS/Safari holt Video per HTTP-Range. Aus dem Cache kaeme sonst faelschlich eine
  // ganze 200-Antwort statt 206 -> die Wiedergabe stockt/setzt staendig neu an. Wir beantworten
  // Range-Anfragen korrekt mit 206 (aus dem Cache, sonst Netz) -> fluessig, auch offline.
  if (req.headers.has("range")) {
    e.respondWith((async () => {
      const range = req.headers.get("range") || "";
      const m = /bytes=(\d+)-(\d*)/.exec(range);
      const cached = await fromCache(req.url, { ignoreVary: true });
      if (!cached || !m) return fetch(req);
      const buf = await cached.arrayBuffer();
      const total = buf.byteLength;
      const start = parseInt(m[1], 10);
      const end = m[2] ? Math.min(parseInt(m[2], 10), total - 1) : total - 1;
      if (start >= total) return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${total}` } });
      const body = buf.slice(start, end + 1);
      return new Response(body, {
        status: 206,
        headers: {
          "Content-Type": cached.headers.get("Content-Type") || "video/mp4",
          "Content-Range": `bytes ${start}-${end}/${total}`,
          "Content-Length": String(body.byteLength),
          "Accept-Ranges": "bytes",
        },
      });
    })());
    return;
  }

  if (new URL(req.url).origin !== self.location.origin) return;
  const nav = req.mode === "navigate" && /\/(index\.html)?$/.test(new URL(req.url).pathname);
  e.respondWith(fromCache(nav ? "index.html" : req).then(hit => hit || fetch(req).then(res => { keep(req, res); return res; })));
});
