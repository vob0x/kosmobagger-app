// Browser-Test: spielt die App in Chromium durch und prueft die Ablaeufe, die frueher Fehler hatten.
//   npm i --no-save playwright && npx playwright install chromium && node test_e2e.mjs
// Optional: CHROME=/pfad/zu/chrome, SHOTS=/ordner (Bildschirmfotos)
import http from "http"; import fs from "fs"; import path from "path"; import { createRequire } from "module"; import { AsyncLocalStorage } from "async_hooks";
const { chromium } = createRequire(process.env.PW_FROM || import.meta.url)("playwright");
const ROOT = path.dirname(new URL(import.meta.url).pathname), SHOTS = process.env.SHOTS;
const TYPES = { html: "text/html", js: "text/javascript", css: "text/css", webp: "image/webp", png: "image/png", jpg: "image/jpeg", mp4: "video/mp4", wav: "audio/wav", woff2: "font/woff2", webmanifest: "application/manifest+json" };
let swSuffix = "";   // simuliert eine neue App-Version
const srv = http.createServer((q, r) => {
  const f = path.join(ROOT, decodeURIComponent(new URL(q.url, "http://x").pathname).replace(/\/$/, "/index.html"));
  if (!f.startsWith(ROOT) || !fs.existsSync(f)) { r.writeHead(404); return r.end(); }
  let b = fs.readFileSync(f); if (f.endsWith("sw.js")) b = b + swSuffix;
  r.writeHead(200, { "Content-Type": TYPES[f.split(".").pop()] || "text/plain", "Cache-Control": "no-store" }); r.end(b);
}).listen(0);
const URL0 = `http://localhost:${srv.address().port}/`;
const browser = await chromium.launch({ executablePath: process.env.CHROME || undefined });
let fails = 0;
const ok = (c, m) => { console.log((c ? "  ok   " : "  FAIL ") + m); if (!c) fails++; };
const errs = [];
const lauf = new AsyncLocalStorage();   // merkt je Test seine Fenster, damit sie danach geschlossen werden

// fast: Pausen kuerzen. window.__said: abgespielte Aufnahmen. window.__ersatz: Saetze, fuer die nur die Geraetestimme blieb (darf es nicht geben).
async function open({ w = 390, h = 844, fast = false, seen = true, store = {}, sw = false, slowVideo = false } = {}) {
  const c = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: true, serviceWorkers: sw ? "allow" : "block" }); lauf.getStore()?.push(c);
  await c.addInitScript(({ fast, seen, store }) => {
    if (!sessionStorage.getItem("t")) { sessionStorage.setItem("t", "1"); if (seen) { localStorage.setItem("kb_tut_seen", "1"); localStorage.setItem("__ohneFilm", "1"); } for (const k in store) localStorage.setItem(k, store[k]); }
    if (fast) { const o = window.setTimeout; window.setTimeout = (f, t, ...a) => o(f, Math.min(t || 0, 30), ...a); }
    // Die meisten Tests brauchen den Startfilm nicht: gleich ueberspringen
    if (localStorage.getItem("__ohneFilm") && !localStorage.getItem("__mitFilm")) new MutationObserver((m, o) => { const b = document.querySelector(".fsskip"); if (b) { o.disconnect(); b.click(); const f = document.querySelector(".fsvideo"); if (f) f.style.display = "none"; } }).observe(document, { childList: true, subtree: true });
    window.__said = []; window.__ersatz = [];
    const play = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () { const m = /assets\/voice\/(.+)$/.exec(this.src); if (m && m[1] !== "still.mp3") window.__said.push(m[1]); return play.call(this); };
    Object.defineProperty(window, "speechSynthesis", { value: { getVoices: () => [{ lang: "de-DE", localService: true, name: "Test" }], addEventListener() {}, cancel() {}, speak(u) { window.__ersatz.push(u.text); console.error("keine Aufnahme: " + u.text); } } });
    window.SpeechSynthesisUtterance = function (t) { this.text = t; };
  }, { fast, seen, store });
  const p = await c.newPage(); p.ext = [];
  p.on("pageerror", e => errs.push(String(e))); p.on("console", m => { if (m.type() === "error") errs.push(m.text()); });
  p.on("request", r => { if (!r.url().startsWith(URL0) && !r.url().startsWith("data:")) p.ext.push(r.url()); });
  await p.goto(URL0); await p.waitForTimeout(300); p.shot = n => SHOTS ? p.screenshot({ path: path.join(SHOTS, n + ".png") }) : 0;
  return p;
}
const income = async p => { await p.waitForSelector("#inFuel", { state: "visible", timeout: 20000 }); await p.click("#inFuel"); };
// Partie bis zum Ergebnis; play=false: das Kind spart immer (verliert)
async function playOut(p, play) {
  for (let i = 0; i < 900; i++) {
    if (await p.$("#againBtn")) return true;
    const did = await p.evaluate(play => {
      const vis = e => e && e.getBoundingClientRect().width > 0;
      const q = s => { const e = document.querySelector(s); return vis(e) ? e : null; };
      const b = q(".fsskip") || q("#goBtn") || q("#inFuel"); if (b) { b.click(); return 1; }
      const a = q(".pbuild") || q(".pgain") || q(".pgainb"); if (a && play) { a.click(); return 1; }
      const c = play && q(".handcard.play .card");
      if (c && q(".psave")) { const r = c.getBoundingClientRect(), o = { bubbles: true, clientX: r.x + 9, clientY: r.y + 9, pointerId: 1 }; c.dispatchEvent(new PointerEvent("pointerdown", o)); document.dispatchEvent(new PointerEvent("pointerup", o)); return 1; }
      const s = q(".psave"); if (s) { s.click(); return 1; }
      return 0;
    }, play);
    await p.waitForTimeout(did ? 25 : 40);
  }
  return false;
}

const T = {
  async "Verlassen waehrend des Aufdeckens"() {
    const p = await open(); await p.click("#startBtn"); await income(p); await p.waitForSelector(".psave"); await p.click(".psave");
    await p.waitForTimeout(900); await p.click("#menuBtn"); await p.click("#mbLeave"); await p.waitForTimeout(7500);
    ok(await p.isVisible("#startBtn") && !(await p.isVisible("#overlay")), "nach dem Verlassen bleibt das Menue frei");
  },
  async "Weiterspielen haelt das Spiel an"() {
    const p = await open(); await p.click("#startBtn"); await income(p); await p.waitForSelector(".psave"); await p.click(".psave");
    await p.waitForTimeout(900); await p.click("#menuBtn"); await p.waitForTimeout(6500);
    ok(await p.isVisible("#leaveDlg") && !(await p.isVisible("#inFuel")), "Spiel steht still, solange gefragt wird"); await p.shot("verlassen");
    await p.click("#mbStay"); await p.waitForSelector("#inFuel", { state: "visible", timeout: 12000 }); ok(true, "danach geht es weiter");
  },
  async "Zwei Spieler sehen fremde Karten nicht"() {
    const p = await open({ fast: true }); await p.click('[data-val="hot"]'); await p.click("#startBtn");
    const open1 = () => p.$$eval("#meArea .mehand .card:not(.back)", e => e.length);
    ok(await p.isVisible("#goBtn") && await open1() === 0, "Start mit Weitergabe, keine Karte offen");
    let leak = 0, pass = 0, last = null;
    for (let i = 0; i < 260 && !(await p.$("#againBtn")); i++) {
      // Blick und Tipp im selben Schritt, sonst wechselt die Anzeige dazwischen und die Pruefung irrt sich
      const st = await p.evaluate(() => { const v = s => { const e = document.querySelector(s); return !!e && e.getBoundingClientRect().width > 0; };
        const r = { go: v("#goBtn"), who: v("#goBtn") ? document.querySelector("#overlay h2").textContent : null, open: document.querySelectorAll("#meArea .mehand .card:not(.back)").length, name: document.querySelector("#meArea .pname").textContent };
        for (const s of [".fsskip", "#goBtn", "#inFuel", ".psave"]) { if (v(s)) { document.querySelector(s).click(); r.tap = s; break; } } return r; });
      if (st.go) { pass++; last = st.who; if (st.open) { leak++; console.log("      Leck:", JSON.stringify(st)); } } else if (st.open && last && !last.startsWith(st.name.trim())) { leak++; console.log("      Leck:", last, JSON.stringify(st)); }
      await p.waitForTimeout(25);
      if (pass > 8) break;
    }
    ok(pass > 4 && leak === 0, `keine offenen fremden Karten (${pass} Weitergaben, ${leak} Lecks)`);
  },
  async "Stumm gilt ueberall und bleibt"() {
    const p = await open(); await p.click("#muteBtn"); await p.click("#videoBtn"); await p.waitForTimeout(400);
    ok(await p.$eval(".fsvideo video", v => v.muted), "Film ist stumm"); await p.reload(); await p.waitForTimeout(300);
    ok(await p.$eval("#muteBtn", e => e.classList.contains("muted")), "nach Neustart noch stumm");
  },
  async "Filme laufen mit Ton"() {
    const p = await open({ seen: false }); await p.waitForSelector(".fsvideo video"); await p.waitForTimeout(700);
    const st = () => p.$eval(".fsvideo video", v => ({ laut: !v.muted, laeuft: !v.paused, t: v.currentTime }));
    const a = await st(), knopf = await p.isVisible(".fsstart"); await p.shot("filmstart");
    ok(a.laut && a.laeuft !== knopf, `Startfilm: ${knopf ? "wartet mit Startknopf, statt stumm zu laufen" : "laeuft mit Ton"}`);
    if (knopf) { await p.click(".fsstart"); await p.waitForTimeout(700); const b = await st(); ok(b.laut && b.laeuft && b.t > 0 && !(await p.isVisible(".fsstart")), "nach dem Tipp laeuft er mit Ton"); }
    await p.click(".fsskip"); await p.waitForTimeout(600); await p.click("#tofferNo"); await p.waitForTimeout(200);
    await p.click("#videoBtn"); await p.waitForTimeout(700); const c = await st(); ok(c.laut && c.laeuft && !(await p.isVisible(".fsstart")), "weitere Filme starten sofort mit Ton");
  },
  async "Startfilm bei jedem Start"() {
    const p = await open(); await p.click("#startBtn"); await income(p); await p.waitForSelector(".psave"); await p.evaluate(() => localStorage.setItem("__mitFilm", "1"));
    for (const art of ["neue Sitzung", "gleiche Sitzung"]) {
      let q = p; if (art === "neue Sitzung") { q = await p.context().newPage(); await q.addInitScript(() => { sessionStorage.setItem("t", "1"); }); await q.goto(URL0); } else await p.reload();
      await q.waitForSelector(".fsvideo video"); await q.waitForTimeout(500);
      ok(await q.$eval(".fsvideo video", v => /intro/.test(v.src) && !v.muted) && !(await q.evaluate(() => document.body.classList.contains("playing"))), art + ": Film mit Ton, Partie wartet");
      await q.click(".fsskip"); await q.waitForSelector(".psave", { state: "visible" }); ok(true, art + ": danach geht die Partie weiter"); if (q !== p) await q.close();
    }
    const r = await open({ seen: false, store: { kb_tut_seen: "1" } }); await r.waitForSelector(".fsvideo"); if (await r.isVisible(".fsstart")) await r.click(".fsstart");
    await r.waitForSelector(".fsvideo", { state: "detached", timeout: 25000 }); await r.waitForTimeout(600);
    ok(await r.isVisible("#startBtn") && await r.$eval("#introwrap video", v => !v.paused && v.muted), "Film laeuft ganz durch, dann Menue mit stummem Hintergrund");
  },
  async "Startfilm trotz Ladefehler"() {
    const c = await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, serviceWorkers: "block" }); const p = await c.newPage(); let n = 0;
    await p.route("**/assets/intro.mp4", r => n++ ? r.continue() : r.abort()); await p.goto(URL0); await p.waitForTimeout(1800);
    ok(n > 1 && await p.$eval(".fsvideo video", v => v.readyState >= 2 && !v.error), "Startfilm wird nach einem Ladefehler neu geladen");
  },
  async "Tablet sieht aus wie das Handy"() {
    await Promise.all([[1180, 820], [820, 1180], [1024, 768], [1133, 744], [744, 1133], [1366, 1024], [1024, 1366]].map(async ([w, h]) => {
      const p = await open({ w, h }); const klein = await p.$$eval(".menu-box button", (es, H) => { const b = es.map(e => e.getBoundingClientRect()); return b.every(r => r.top >= 0 && r.bottom <= H && r.height >= 40) && document.querySelector(".menu-box").getBoundingClientRect().bottom <= H + 1; }, h);
      await p.click("#startBtn"); await income(p); await p.waitForSelector(".psave"); await p.waitForTimeout(900);
      const r = await p.evaluate(() => { const q = s => document.querySelector(s).getBoundingClientRect(), W = innerWidth, H = innerHeight, me = q("#meSlot"), op = q("#oppSlot"), hit = (a, b) => a.left < b.right - 2 && b.left < a.right - 2 && a.top < b.bottom - 2 && b.top < a.bottom - 2;
        const hand = [...document.querySelectorAll("#meArea .mehand .card")].map(e => e.getBoundingClientRect()), knopf = q(".psave"), score = q("#oppArea .crystals b"), mine = q("#meArea .crystals b"), home = q("#menuBtn"), mute = q("#muteBtn");
        return { seite: op.right <= me.left + 1, drin: hand.every(c => c.left >= -8 && c.right <= W + 8 && c.top >= 0 && c.bottom <= H + 14), frei: !hand.some(c => hit(c, me) || hit(c, knopf)) && !hit(score, home) && !hit(score, mute) && !hit(mine, home) && !hit(mine, mute) && !hit(me, op), score: score.height }; });
      ok(klein && r.drin && r.frei && r.score >= 24 && r.seite === w > h, `${w}x${h}: ${JSON.stringify({ menue: klein, ...r })}`); await p.shot(`tablet-${w}`); await p.context().close();
    }));
  },
  async "Handkarten quer auf gleicher Hoehe"() {
    const gr = [[667, 375], [740, 320], [844, 390], [932, 430], [1180, 820], [1366, 1024]];
    // Nur zwei Seiten aufs Mal, sonst faellt das Tongeraet des Testrechners aus
    await Promise.all([0, 1].map(async () => { for (let g; (g = gr.shift());) {
      const [w, h] = g;
      const p = await open({ w, h }); await p.click("#startBtn"); await income(p); await p.waitForSelector(".psave"); await p.waitForTimeout(900);
      const mass = () => p.evaluate(() => {
        const q = e => e.getBoundingClientRect(), m = r => (r.top + r.bottom) / 2, me = q(document.querySelector("#meSlot"));
        const hand = [...document.querySelectorAll("#meArea .mehand .handcard")].map(q), b = [...document.querySelectorAll("#actionbar .pbtn")].map(q);
        return { achse: Math.round(Math.abs((Math.min(...hand.map(r => r.top)) + Math.max(...hand.map(r => r.bottom))) / 2 - m(me))), knopf: Math.round(Math.min(...b.map(r => r.height))), n: b.length,
          drin: b.every(r => r.bottom <= innerHeight && r.right <= innerWidth + 1 && r.left >= me.right - 2), frei: b.every(r => hand.every(c => c.bottom <= r.top + 2)),
          karten: hand.every(c => c.left >= me.right - 2 && c.right <= innerWidth + 1) };
      });
      const a = await mass(); ok(a.achse <= 3 && a.knopf >= 56 && a.drin && a.frei && a.karten, `${w}x${h}: ${JSON.stringify(a)}`); await p.shot(`achse-${w}`);
      // Gesicherte Partie umbauen: Abschlepper gegen stehende Maschine ergibt vier Knoepfe, Maschine mit Batterie drei
      await p.evaluate(() => {
        const s = JSON.parse(localStorage.kb_game), [x, y] = s.g.players;
        const hol = (pl, id) => { for (const st of [pl.hand, pl.deck]) { const i = st.findIndex(c => c[0] === id); if (i >= 0) return st.splice(i, 1)[0]; } };
        const neu = ["ABSCHLEPPER", "BAU-2", "KOS-3"].map(id => hol(x, id)); x.deck.push(...x.hand); x.hand = neu;
        Object.assign(x, { fuel: 3, bat: 2, income: "fuel", pending: null }); y.slot = hol(y, "TRK-2"); y.pending = { type: "none" };
        localStorage.kb_game = JSON.stringify(s);
      });
      await p.reload(); await p.waitForSelector(".psave"); await p.waitForTimeout(700);
      for (const [i, n] of [[0, 4], [1, 3]]) {
        const r = await (await p.$$(".handcard .card"))[i].boundingBox(); await p.mouse.click(r.x + r.width / 2, r.y + r.height / 2); await p.waitForTimeout(450);
        const d = await mass(); await p.shot(`achse-${w}-${n}`);
        ok(d.n === n && d.drin && d.frei && d.knopf >= 56, `${w}x${h} mit ${n} Knoepfen: ${JSON.stringify(d)}`); await p.click(".pback"); await p.waitForTimeout(200);
      }
      await p.context().close();
    } }));
  },
  async "Ergebnis im Querformat ohne Scrollen"() {
    await Promise.all([[844, 390], [667, 375], [740, 320]].map(async ([w, h]) => {
      const p = await open({ fast: true, w, h, store: { kb_cfg: '{"target":3}' } }); await p.click("#startBtn"); await playOut(p, true); await p.waitForTimeout(200);
      const mass = () => p.evaluate(() => { const o = document.querySelector("#overlay"), b = [...document.querySelectorAll("#overlay-inner, #againBtn, #menu2, .resextra > *")].map(e => e.getBoundingClientRect()); return o.scrollHeight <= o.clientHeight && b.every(r => r.top >= 0 && r.bottom <= innerHeight && r.right <= innerWidth); });
      const normal = await mass();
      // schlimmster Fall: Geschenkkarte, neues Modul und fuenf Erfolge auf einmal
      await p.evaluate(() => { const ach = '<div class="achpop"><span class="achpe"><img class="achmedal" src="assets/symbole/m-first.webp"></span><span class="acht"><b>Makellos gegen Boss</b><span>x</span></span></div>';
        const r = document.querySelector(".result"); r.classList.add("hasextra"); r.querySelector(".resextra")?.remove();
        r.insertAdjacentHTML("beforeend", '<div class="resextra"><div class="giftbox open"><div class="glcard glossy" style="background-image:url(cards/KOS-3_Mond-Rover.webp)"></div><b>Neue Glanzkarte:<br>Planeten-Bohrer</b></div><div class="unlockbanner">Neu: Weltkräfte!</div><div class="achunlocks"><div class="achunlead">Neuer Erfolg!</div>' + ach.repeat(5) + "</div></div>"); });
      await p.waitForTimeout(700); const voll = await mass(); await p.shot("quer" + w); ok(normal && voll, `${w}x${h}: normal ${normal}, mit allen Belohnungen ${voll}`);
    }));
  },
  async "Update unterbricht keine Partie"() {
    const p = await open({ sw: true }); await p.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 20000 }); await p.reload(); await p.waitForTimeout(500);
    await p.evaluate(async () => { const c = await caches.open("zeiterfassung-v3"); await c.put("/fremd", new Response("x")); });
    await p.click("#startBtn"); await p.evaluate(() => { window.__same = 1; }); swSuffix = "\n// neu";
    await p.evaluate(() => navigator.serviceWorker.getRegistration().then(r => r.update())); await p.waitForFunction(() => window.kbUpdateWaiting, null, { timeout: 25000 });
    ok(await p.evaluate(() => window.__same) === 1 && await p.isVisible("#inFuel"), "Partie laeuft weiter");
    await p.click("#menuBtn"); await p.click("#mbLeave"); await p.waitForTimeout(700); ok(await p.evaluate(() => window.__same) === 1, "auch im Menue laedt die App nicht von selbst neu");
    await p.reload(); await p.waitForTimeout(500); ok(await p.evaluate(async () => !window.__same && !window.kbUpdateWaiting), "neue Version gilt ab dem naechsten Start");
    ok(await p.evaluate(() => caches.has("zeiterfassung-v3")), "Speicher anderer Apps bleibt unberuehrt");
    await p.context().setOffline(true); await p.reload(); await p.waitForTimeout(600); await p.click("#startBtn"); ok(await p.isVisible("#inFuel"), "ohne Internet spielbar");
    console.log("       Zwischenspeicher:", await p.evaluate(async () => { const c = await caches.open("kosmobagger-app-v87"); let n = 0; for (const k of await c.keys()) n += (await (await c.match(k)).blob()).size; return Math.round(n / 1e6) + " MB"; }));
  },
  async "Uebungsrunde: das Kind spielt selbst"() {
    for (const k of ["tinBat", "tinFuel"]) {
      const p = await open({ fast: true, seen: false }); await p.click(".fsskip"); await p.waitForSelector("#tofferYes", { state: "visible" }); if (k === "tinBat") await p.shot("angebot"); await p.click("#tofferYes");
      await p.click(".coachtap"); await p.click("#" + k); await p.waitForSelector(".coach.guide"); await p.waitForTimeout(400); if (k === "tinBat") await p.shot("ueben1");
      await p.mouse.click(195, 330); await p.waitForTimeout(150); ok(await p.$("#actionbar .pbtn") === null, "Tipp daneben loest keinen Zug aus");
      const b = await (await p.$(".mehand .card")).boundingBox(); await p.mouse.click(b.x + b.width / 2, b.y + b.height / 2); await p.waitForTimeout(200); if (k === "tinBat") await p.shot("ueben2");
      await p.click(k === "tinBat" ? ".pturbo" : ".pbuild");
      for (let i = 0; i < 200 && !(await p.$("#tmenu")); i++) { const t = await p.$(".coachtap"); if (t) await t.click().catch(() => {}); await p.waitForTimeout(40); }
      ok(!!(await p.$("#tmenu")), `Uebungsrunde gewonnen (${k})`); ok((await p.evaluate(() => window.__said.length)) >= 4, "wird vorgelesen");
    }
  },
  async "Alle Aufnahmen lassen sich abspielen"() {
    const p = await open();
    const r = await p.evaluate(async () => {
      const fs = [...(await (await fetch("sw.js")).text()).matchAll(/assets\/voice\/[\w-]+\.mp3/g)].map(m => m[0]);
      const d = await Promise.all(fs.map(f => new Promise(res => { const a = new Audio(f); a.onloadedmetadata = () => res([f, a.duration]); a.onerror = () => res([f, 0]); })));
      return { n: fs.length, bad: d.filter(([f, s]) => !(s > (f.includes("still") ? 0.05 : 0.4) && s < 45)), bios: d.filter(([f, s]) => f.includes("bio-") && s > 12).length };
    });
    ok(r.n === 63 && !r.bad.length && r.bios === 24, `${r.n} Dateien, 24 Geschichten ${JSON.stringify(r.bad)}`);
    await p.click("#glossyBtn"); await p.click('.glcell[data-id="BAU-1"]'); await p.click(".saybtn"); await p.waitForTimeout(900);
    ok((await p.evaluate(() => window.__said)).join() === "bio-BAU-1.mp3", "Karte liest ihre Geschichte vor"); await p.shot("karte");
    await p.click("#zoomClose"); await p.waitForTimeout(100);
  },
  async "Verlieren ist freundlich und bringt etwas"() {
    const p = await open({ fast: true, store: { kb_cfg: '{"ai":0.97,"target":3}' } }); await p.click("#startBtn"); ok(await playOut(p, false), "Partie zu Ende"); await p.waitForTimeout(200); await p.shot("verloren");
    const t = await p.innerText("#overlay"); ok(/Gut gespielt/.test(t) && !(await p.$("#overlay img[src*=pokal]")), "freundlicher Text, kein Pokal"); ok((await p.$$(".giftdots .on")).length === 1, "zaehlt fuer das Geschenk");
    for (let i = 0; i < 2; i++) { await p.click("#againBtn"); await p.waitForSelector("#againBtn", { state: "detached" }).catch(() => {}); await playOut(p, false); await p.waitForTimeout(150); }
    await p.shot("geschenk"); ok(!!(await p.$(".giftbox.open")), "3. Partie schenkt eine Glanzkarte");
    ok(await p.evaluate(() => JSON.parse(localStorage.kb_ach).gifts.length) === 1, "Geschenk gespeichert");
  },
  async "Glanzkarten durchblaettern"() {
    const p = await open({ store: { kb_ach: '{"unlocked":{"first":1}}' } }); await p.click("#glossyBtn"); await p.click('.glcell[data-id="BAU-2"]');
    const name = () => p.innerText(".zoomname"); const swipe = async (from, to, y = 250) => { const c = await p.context().newCDPSession(p); const t = (type, x) => c.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });
      await t("touchStart", from); for (let i = 1; i <= 6; i++) await t("touchMove", from + (to - from) * i / 6); await t("touchEnd"); await p.waitForTimeout(350); };
    await p.waitForTimeout(400); await p.shot("blaettern"); await swipe(260, 90); ok(await name() === "Radlader", "nach links wischen zeigt die naechste Karte");
    await swipe(120, 300); await swipe(120, 300); ok(await name() === "Schaufel-Helfer", "nach rechts wischen zeigt die vorige"); await swipe(200, 180); ok(await name() === "Schaufel-Helfer", "kleiner Wackler blaettert nicht");
    await p.click("#zoomPrev"); ok(await name() === "Monster-Truck", "Pfeil blaettert, vor der ersten kommt die letzte");
    await p.evaluate(() => sessionStorage.clear()); await p.evaluate(() => { sessionStorage.setItem("t", "1"); }); await p.reload(); await p.waitForTimeout(400);
    ok(await p.isVisible(".zoomname") && await name() === "Monster-Truck", "nach Neustart wieder dieselbe Karte");
    await p.click("#zoomClose"); ok(await p.evaluate(() => { const c = document.querySelector('.glcell[data-id="TRK-5"]').getBoundingClientRect(), g = document.querySelector(".glgrid").getBoundingClientRect(); return c.top >= g.top - 2 && c.bottom <= g.bottom + 2; }), "Uebersicht steht bei dieser Karte");
    await p.click("#glClose"); await p.reload(); await p.waitForTimeout(300); ok(!(await p.isVisible("#overlay")), "geschlossene Seite bleibt zu");
    const q = await open({ w: 740, h: 360 }); await q.click("#glossyBtn"); await q.click('.glcell[data-id="BAU-1"]'); await q.waitForTimeout(400); await q.shot("blaettern-quer");
  },
  async "Partie geht nach Beenden im Hintergrund weiter"() {
    // Handy beendet die App: gleicher Speicher, aber neue Sitzung (sessionStorage leer)
    const kill = async p => { const c = p.context(); await p.close(); const q = await c.newPage(); q.on("pageerror", e => errs.push(String(e))); await q.addInitScript(() => sessionStorage.setItem("t", "1")); await q.goto(URL0); await q.waitForTimeout(400); q.shot = n => SHOTS ? q.screenshot({ path: path.join(SHOTS, n + ".png") }) : 0; return q; };
    const state = p => p.evaluate(() => { const s = JSON.parse(localStorage.kb_game); return JSON.stringify(s.g); });
    let p = await open({ fast: true }); await p.click("#startBtn");
    for (let i = 0; i < 2; i++) { await income(p); await p.waitForSelector(".psave"); await p.click(".psave"); await p.waitForSelector("#inFuel", { state: "visible", timeout: 20000 }); }
    const a = await state(p), cards = await p.$$eval("#meArea .handcard .card", e => e.map(x => x.style.backgroundImage).join());
    p = await kill(p); await p.shot("fortgesetzt");
    ok(!(await p.isVisible("#startBtn")) && await p.isVisible("#inFuel"), "direkt zurueck am Tisch");
    ok(await state(p) === a && JSON.parse(a).round === 3 && await p.$$eval("#meArea .handcard .card", e => e.map(x => x.style.backgroundImage).join()) === cards, "Runde, Punkte und Karten wie vorher");
    await income(p); await p.waitForSelector(".psave"); p = await kill(p);
    ok(await p.isVisible(".psave") && !(await p.isVisible("#inFuel")), "schon genommenes Einkommen gibt es nicht doppelt");
    await p.click(".psave"); await p.waitForTimeout(900); p = await kill(p); ok(await playOut(p, true), "auch nach Abbruch beim Aufdecken spielbar bis zum Ende");
    const games = await p.evaluate(() => JSON.parse(localStorage.kb_ach).games); p = await kill(p);
    ok(await p.isVisible("#startBtn") && games === 1 && await p.evaluate(() => JSON.parse(localStorage.kb_ach).games) === 1, "fertige Partie zaehlt einmal, danach Menue");
    await p.click("#startBtn"); await income(p); await p.click("#menuBtn"); await p.click("#mbLeave"); p = await kill(p); ok(await p.isVisible("#startBtn"), "verlassene Partie bleibt weg");
    await p.evaluate(s => { const g = JSON.parse(s); g.players[0].crystals = 99; localStorage.kb_game = JSON.stringify({ v: 1, t: Date.now(), ui: { mode: "ai", modules: g.opts.modules, ai: "auto" }, g }); }, a); p = await kill(p);
    ok(await p.isVisible("#startBtn") && await p.evaluate(() => !localStorage.kb_game), "kaputter Spielstand wird verworfen");
    let h = await open({ fast: true }); await h.click('[data-val="hot"]'); await h.click("#startBtn"); await h.click("#goBtn"); await income(h); await h.waitForSelector(".psave"); h = await kill(h);
    ok(await h.isVisible("#goBtn") && await h.$$eval("#meArea .mehand .card:not(.back)", e => e.length) === 0, "zu zweit: zuerst weitergeben, keine Karte offen");
  },
  async "Ganze Partien ohne Fehler"() {
    const a = await open({ fast: true, w: 820, h: 1180, store: { kb_wins_m2: "9", kb_cfg: '{"target":3}' } });
    await a.click("#setBtn"); await a.shot("einstellungen"); await a.click('[data-val="3"][class=""], [data-opt="modules"] [data-val="3"]'); await a.click("#setClose"); await a.click("#startBtn");
    await a.shot("welten"); for (let i = 0; i < 3; i++) await a.click("#tn"); await a.click('[data-w="BAU"]'); await a.click('[data-w="TRUCKS"]'); await a.click("#wpGo"); ok(await playOut(a, true), "Partie mit Weltkraeften"); await a.waitForTimeout(150); await a.shot("ergebnis");
    const b = await open({ fast: true, w: 844, h: 390 }); await b.click("#startBtn"); ok(await playOut(b, true), "Partie im Handy-Querformat"); ok(a.ext.length + b.ext.length === 0, "keine fremden Server");
  },
  async "Nichts ragt aus dem Bild"() {
    for (const [w, h] of [[320, 568], [375, 667], [390, 844], [844, 390], [667, 375], [820, 1180], [1180, 820]]) {
      const p = await open({ w, h, store: { kb_ach: '{"unlocked":{"first":1}}' } });
      const out = async sel => p.$$eval(sel, (es, W) => es.filter(e => { const r = e.getBoundingClientRect(); return r.width && (r.left < -1 || r.right > W + 1); }).length, w);
      const menu = await p.$$eval(".menu-box button", (es, H) => es.filter(e => { const r = e.getBoundingClientRect(); return r.bottom > H + 1 || r.top < 0; }).length, h);
      await p.click("#achBtn"); await p.waitForTimeout(400); const a = await out(".achcell"); const inBox = await p.evaluate(() => { const b = document.querySelector("#overlay-inner").getBoundingClientRect(); return [...document.querySelectorAll(".achcell")].every(e => e.getBoundingClientRect().right <= b.right); }); if (w === 390) await p.shot("erfolge"); await p.click("#achClose");
      await p.click("#startBtn"); await income(p); await p.waitForTimeout(1300);
      const g = await p.$$eval("#meArea .card, #actionbar button, .slot", (es, [W, H]) => es.filter(e => { const r = e.getBoundingClientRect(); return r.left < -6 || r.right > W + 6 || r.top < 0 || r.bottom > H + 12 || r.width < 50; }).length, [w, h]);
      ok(!menu && !a && inBox && !g, `${w}x${h}: Menue ${menu}, Erfolge ${a}/${inBox}, Spiel ${g}`); await p.context().close();
    }
  },
  async "Elternbereich und Sicherungscode"() {
    const p = await open({ store: { kb_ach: '{"unlocked":{"first":1},"wins":4,"games":7,"gifts":["KOS-3"]}', kb_wins_m2: "5" } });
    const enter = async () => { await p.click("#parentBtn"); await p.fill("#pgIn", "1"); await p.click("#pgOk"); ok(!(await p.$("#paCode")), "falsches Ergebnis kommt nicht hinein"); const [a, b] = (await p.innerText(".parents p")).match(/\d+/g).map(Number); ok(a >= 6 && a <= 9 && b >= 6 && b <= 9, "Aufgabe mit einstelligen Zahlen"); await p.fill("#pgIn", String(a * b)); await p.click("#pgOk"); };
    await p.evaluate(() => { navigator.share = async d => { window.__share = d; }; }); await enter(); await p.shot("eltern");
    await p.click("#paShare"); ok(await p.evaluate(() => window.__share.url) === URL0, "Teilen gibt den Link zur App weiter");
    await p.evaluate(() => { navigator.share = async () => { throw new DOMException("", "AbortError"); }; }); await p.click("#paShare"); ok(await p.innerText("#paShareMsg") === "", "Abbrechen zeigt keinen Fehler");
    await p.evaluate(() => { navigator.share = undefined; Object.defineProperty(navigator, "clipboard", { configurable: true, value: { writeText: async t => { window.__clip = t; } } }); }); await p.click("#paShare"); await p.waitForTimeout(100); ok(await p.evaluate(() => window.__clip) === URL0 && /kopiert/.test(await p.innerText("#paShareMsg")), "ohne Teilen-Menue wird der Link kopiert"); await p.click("#paShow"); const code = await p.inputValue("#paCode");
    await p.click("#paReset"); await p.click("#paReset"); ok(await p.evaluate(() => localStorage.kb_ach === undefined), "zurueckgesetzt");
    await p.fill("#paCode", "KB1.quatsch"); await p.click("#paLoad"); ok(/ungültig/.test(await p.innerText("#paMsg")), "falscher Code abgelehnt");
    const evil = "KB1." + Buffer.from(JSON.stringify({ kb_ach: JSON.stringify({ unlocked: { "<img src=x onerror=alert(1)>": 1 }, wins: "<b>", gifts: ["<script>"] }), kb_wins_m2: "<i>x" })).toString("base64");
    await p.fill("#paCode", evil); await p.click("#paLoad"); ok(!(await p.evaluate(() => JSON.stringify(localStorage))).includes("<"), "manipulierter Code wird bereinigt");
    await p.fill("#paCode", code); await p.click("#paLoad"); const s = await p.evaluate(() => [JSON.parse(localStorage.kb_ach), localStorage.kb_wins_m2]);
    ok(s[0].unlocked.first && s[0].wins === 4 && s[0].gifts[0] === "KOS-3" && s[1] === "5", "Spielstand wiederhergestellt");
  },
};
const only = process.argv[2];
// Hoechstens 6 Tests gleichzeitig: Sonst geht dem Rechner das Tongeraet aus, und Filme brechen ab.
const queue = Object.entries(T).filter(([n]) => !only || n.includes(only));
await Promise.all(Array.from({ length: 6 }, async () => {
  for (let t; (t = queue.shift());) {
    const [n, f] = t, offen = [];
    await lauf.run(offen, async () => { try { await f(); } catch (e) { ok(false, `${n}: ${String(e.message).split("\n").slice(0, 3).join(" | ")}`); } });
    await Promise.all(offen.map(c => c.close().catch(() => {})));
  }
}));
const real = errs.filter(e => !/Failed to load resource|ERR_INTERNET/.test(e)); ok(!real.length, "keine Fehler in der Konsole" + (real.length ? ": " + [...new Set(real)].slice(0, 4).join(" || ") : ""));
await browser.close(); srv.close(); console.log(fails ? `\n${fails} FEHLER` : "\nAlle Browser-Tests bestanden."); process.exit(fails ? 1 : 0);
