import { Game, TANK_MAX, BAT_MAX, WORLD_POWERS } from "./engine.js";
import { CARD_BACK, WORLD_COLORS, MACHINES } from "./cards.js";
import { VOICE_FILES } from "./voice.js";

const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
const sleep = ms => new Promise(r => setTimeout(r, ms));

// ---------- Kleiner Speicher-Helfer (nur auf diesem Geraet) ----------
const Store = {
  get(k, d = null) { try { const v = localStorage.getItem(k); return v === null || v === undefined ? d : v; } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} },
};

// ---------- Spielfluss-Waechter ----------
// Jede Pause im Spielablauf laeuft ueber wait(): Solange der "Spiel verlassen?"-Dialog offen ist, steht
// das Spiel still. Wurde die Partie verlassen, liefert wait() false -> der alte Ablauf endet sofort
// (sonst tauchte das Einkommens-Fenster Sekunden spaeter ueber dem Menue auf).
let leaveGate = null;
async function wait(ms, g) { await sleep(ms); while (leaveGate) await leaveGate; return !!g && game === g; }

// ---------- Sound v2 (Web Audio: Hall, geschichtete Impacts, FM-Glocken) ----------
const Snd = (() => {
  let ctx = null, master = null, verbGain = null, noiseBuf = null, muted = Store.get("kb_muted") === "1", buffers = {};
  const NAMES = ["click", "tick", "place", "reveal", "clash", "score", "win", "lose"];
  function init() {
    if (ctx) return;
    try {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      master = ctx.createGain(); master.gain.value = 0.9;
      const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 3;
      master.connect(comp); comp.connect(ctx.destination);
      const verb = ctx.createConvolver(); verb.buffer = impulse(2.0, 3.2);
      verbGain = ctx.createGain(); verbGain.gain.value = 0.32; verb.connect(verbGain); verbGain.connect(master);
      Snd._verb = verb;
      const n = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate), d = n.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; noiseBuf = n;
      loadSamples();
    } catch (e) { ctx = null; }
  }
  function loadSamples() {
    for (const nm of NAMES) {
      fetch(`assets/sfx/${nm}.wav`).then(r => r.ok ? r.arrayBuffer() : Promise.reject())
        .then(b => ctx.decodeAudioData(b)).then(buf => { buffers[nm] = buf; }).catch(() => {});
    }
  }
  function play(nm, g = 0.9) {
    if (muted || !ctx || !buffers[nm]) return false;
    const s = ctx.createBufferSource(); s.buffer = buffers[nm];
    const a = ctx.createGain(); a.gain.value = g; s.connect(a); a.connect(master);
    s.start(); return true;
  }
  function impulse(dur, decay) {
    const rate = ctx.sampleRate, len = rate * dur, b = ctx.createBuffer(2, len, rate);
    for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay); }
    return b;
  }
  const t = () => ctx.currentTime;
  function voice(type, f0, dur, g, { to = null, wet = 0.5, dest = null } = {}) {
    const o = ctx.createOscillator(), a = ctx.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t());
    if (to) o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t() + dur);
    a.gain.setValueAtTime(0.0001, t()); a.gain.exponentialRampToValueAtTime(g, t() + 0.008);
    a.gain.exponentialRampToValueAtTime(0.0001, t() + dur);
    o.connect(a); a.connect(dest || master); if (Snd._verb) { const s = ctx.createGain(); s.gain.value = wet; a.connect(s); s.connect(Snd._verb); }
    o.start(); o.stop(t() + dur + 0.05);
  }
  function noise(dur, g, { lp = null, hp = null, wet = 0.4 } = {}) {
    const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true; let node = s;
    if (lp) { const f = ctx.createBiquadFilter(); f.type = "lowpass"; f.frequency.value = lp; node.connect(f); node = f; }
    if (hp) { const f = ctx.createBiquadFilter(); f.type = "highpass"; f.frequency.value = hp; node.connect(f); node = f; }
    const a = ctx.createGain(); a.gain.setValueAtTime(g, t()); a.gain.exponentialRampToValueAtTime(0.0001, t() + dur);
    node.connect(a); a.connect(master); if (Snd._verb) { const w = ctx.createGain(); w.gain.value = wet; a.connect(w); w.connect(Snd._verb); }
    s.start(); s.stop(t() + dur + 0.05);
  }
  function bell(freq, dur, g, delay = 0) {
    const st = t() + delay, car = ctx.createOscillator(), mod = ctx.createOscillator(), mg = ctx.createGain(), a = ctx.createGain();
    car.frequency.value = freq; mod.frequency.value = freq * 2.007; mg.gain.value = freq * 1.6; mod.connect(mg); mg.connect(car.frequency);
    a.gain.setValueAtTime(0.0001, st); a.gain.exponentialRampToValueAtTime(g, st + 0.006); a.gain.exponentialRampToValueAtTime(0.0001, st + dur);
    car.connect(a); a.connect(master); if (Snd._verb) { const w = ctx.createGain(); w.gain.value = 0.6; a.connect(w); w.connect(Snd._verb); }
    car.start(st); car.stop(st + dur + 0.05); mod.start(st); mod.stop(st + dur + 0.05);
  }
  const ok = () => ctx && !muted;
  return {
    resume() { init(); try { ctx.resume(); } catch (e) {} },
    toggle() { muted = !muted; Store.set("kb_muted", muted ? "1" : "0"); if (master) master.gain.setTargetAtTime(muted ? 0 : 0.9, ctx.currentTime, 0.02); return muted; },
    get muted() { return muted; },
    click() { if (!ok()) return; if (play("click", 0.6)) return; voice("triangle", 540, 0.09, 0.10, { to: 400, wet: 0.25 }); },
    hover() { if (!ok()) return; voice("sine", 760, 0.05, 0.04, { to: 940, wet: 0.2 }); },
    place() { if (!ok()) return; if (play("place", 0.95)) return; voice("sine", 190, 0.2, 0.28, { to: 62 }); noise(0.11, 0.2, { lp: 1700 }); voice("triangle", 520, 0.09, 0.08, { to: 300, wet: 0.3 }); },
    tick() { if (!ok()) return; if (play("tick", 0.6)) return; voice("square", 900, 0.05, 0.07, { to: 850, wet: 0.2 }); },
    reveal() { if (!ok()) return; if (play("reveal", 0.85)) return; noise(0.34, 0.14, { hp: 500, lp: 5200 }); voice("sawtooth", 200, 0.4, 0.10, { to: 1000, wet: 0.5 }); },
    clash() { if (!ok()) return; if (play("clash", 1.0)) return; voice("sine", 150, 0.55, 0.55, { to: 34, wet: 0.7 }); noise(0.2, 0.4, { lp: 2600 }); voice("square", 320, 0.22, 0.16, { to: 110 }); voice("sawtooth", 1000, 0.28, 0.09, { to: 420, wet: 0.6 }); },
    score() { if (!ok()) return; if (play("score", 0.9)) return;[784, 988, 1319, 1568].forEach((f, i) => bell(f, 0.6, 0.14, i * 0.085)); },
    win() { if (!ok()) return; if (play("win", 0.95)) return; const ch = [[523, 659, 784], [587, 740, 880], [659, 831, 988], [784, 988, 1175]]; ch.forEach((c, i) => setTimeout(() => { if (ok()) c.forEach(f => voice("sawtooth", f, 0.55, 0.075, { wet: 0.6 })); }, i * 160)); [1047, 1319, 1568, 2093].forEach((f, i) => bell(f, 0.7, 0.12, 0.72 + i * 0.12)); },
    lose() { if (!ok()) return; if (play("lose", 0.9)) return;[392, 311, 262, 196].forEach((f, i) => voice("sawtooth", f, 0.4, 0.13, { to: f * 0.6, wet: 0.5 })); },
  };
})();

// ---------- Vorlesen (feste Tonaufnahmen) ----------
// Jeder Satz liegt als Datei in assets/voice (Zuordnung in voice.js, Kartengeschichten: bio-<Karte>.mp3).
// Mehrere Saetze mit "|" trennen, sie laufen nacheinander. Fehlt eine Aufnahme, springt die Geraetestimme ein,
// aber nur eine, die AUF dem Geraet laeuft (localService): So geht kein Text an fremde Server.
const Voice = (() => {
  const DIR = "assets/voice/";
  const syn = typeof speechSynthesis !== "undefined" ? speechSynthesis : null;
  const au = typeof Audio === "function" ? new Audio() : null;
  let voice = null, on = Store.get("kb_voice", "1") === "1", run = 0, files = null;
  function pick() {
    try {
      const de = syn.getVoices().filter(v => /^de([-_]|$)/i.test(v.lang) && v.localService);
      voice = de.find(v => /CH/i.test(v.lang)) || de.find(v => v.default) || de[0] || null;
    } catch (e) { voice = null; }
  }
  if (syn) { pick(); if (syn.addEventListener) syn.addEventListener("voiceschanged", pick); }
  const clean = t => String(t).replace(/<[^>]*>/g, "").replace(/[^\p{L}\p{N}\s.,:;!?«»„“"'+\-–]/gu, " ").replace(/\+(\d)/g, "plus $1").replace(/\s+/g, " ").trim();
  const fileFor = t => {
    if (!files) {
      files = new Map(Object.entries(VOICE_FILES).map(([k, f]) => [clean(k), f]));
      for (const m of MACHINES) files.set(clean(bioText(m)), `bio-${m.id}.mp3`);
    }
    return files.get(clean(t));
  };
  function device(text) {
    if (!syn || !voice) return;
    try { const u = new SpeechSynthesisUtterance(clean(text)); u.voice = voice; u.lang = voice.lang; u.rate = 0.92; syn.speak(u); } catch (e) {}
  }
  // iOS spielt Ton erst nach einem Tipp: beim ersten Tipp kurz eine stille Datei abspielen.
  if (au && document.addEventListener) {
    au.preload = "auto";
    document.addEventListener("click", () => { if (au.paused && !au.src) { au.src = DIR + "still.mp3"; const p = au.play(); if (p && p.catch) p.catch(() => {}); } }, { once: true });
    document.addEventListener("visibilitychange", () => { if (document.hidden) api.stop(); });
  }
  const api = {
    stop() { run++; try { if (au) au.pause(); if (syn) syn.cancel(); } catch (e) {} },
    // tapped: das Kind hat den Lautsprecher angetippt -> auch wenn automatisches Vorlesen aus ist
    say(text, tapped = false) {
      if (Snd.muted || (!on && !tapped)) return;
      this.stop();
      const me = run, parts = String(text).split("|").map(t => t.trim()).filter(Boolean), list = parts.map(fileFor);
      if (!au || list.some(f => !f)) return device(parts.join(" "));
      let i = 0;
      const failed = e => { if (me === run && !(e && (e.name === "AbortError" || e.name === "NotAllowedError"))) { run++; device(parts.slice(i - 1).join(" ")); } };
      const next = () => {
        if (me !== run || i >= list.length) return;
        au.src = DIR + list[i++]; const p = au.play(); if (p && p.catch) p.catch(failed);
      };
      au.onended = next; next();
    },
    get on() { return on; },
    set on(v) { on = !!v; Store.set("kb_voice", on ? "1" : "0"); if (!on) this.stop(); },
  };
  return api;
})();
const esc = t => String(t).replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");
// Lautsprecher-Knopf: liest den Text (nochmal) vor.
const sayBtn = text => `<button type="button" class="saybtn" data-say="${esc(text)}" aria-label="Vorlesen"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 9v6h4l5 4V5L8 9z" fill="currentColor"/><path d="M16 8.5a5 5 0 0 1 0 7M18.5 6a8.5 8.5 0 0 1 0 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></button>`;
if (document.addEventListener) document.addEventListener("click", e => {
  const b = e.target && e.target.closest && e.target.closest(".saybtn"); if (!b || !b.dataset || !b.dataset.say) return;
  e.stopPropagation(); e.preventDefault(); Voice.say(b.dataset.say, true);
}, true);

function confetti() {
  const cv = document.createElement("canvas"); cv.className = "confetti";
  const ctx = cv.getContext && cv.getContext("2d");
  if (!ctx || typeof requestAnimationFrame !== "function") return;   // headless: still no crash
  cv.width = innerWidth; cv.height = innerHeight; document.body.appendChild(cv);
  const cols = ["#ffcf3f", "#57d0e8", "#37c86a", "#ff5a5a", "#6b83d6", "#fff"];
  const P = [...Array(160)].map(() => ({ x: Math.random() * cv.width, y: -20 - Math.random() * cv.height * .5, r: 4 + Math.random() * 7, vy: 2 + Math.random() * 4.5, vx: -2.5 + Math.random() * 5, c: cols[~~(Math.random() * cols.length)], a: Math.random() * 6 }));
  const t0 = performance.now();
  (function loop(t) {
    ctx.clearRect(0, 0, cv.width, cv.height);
    for (const p of P) { p.x += p.vx; p.y += p.vy; p.a += .12; ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.a); ctx.fillStyle = p.c; ctx.fillRect(-p.r / 2, -p.r / 2, p.r, p.r * .6); ctx.restore(); }
    if (t - t0 < 4200) requestAnimationFrame(loop); else cv.remove();
  })(t0);
}

// ---------- FX: animierter Weltraum-Hintergrund + Partikel + Screen-Shake ----------
const FX = (() => {
  let bg, bgc, fx, fxc, W = 0, H = 0, on = false, stars = [], neb = [], parts = [];
  function ensure() {
    if (on) return true;
    if (typeof document === "undefined" || typeof requestAnimationFrame !== "function") return false;
    bg = document.createElement("canvas"); bg.id = "bg";
    fx = document.createElement("canvas"); fx.id = "fx";
    bgc = bg.getContext && bg.getContext("2d"); fxc = fx.getContext && fx.getContext("2d");
    if (!bgc || !fxc) return false;
    document.body.insertBefore(bg, document.body.firstChild); document.body.appendChild(fx);
    resize(); window.addEventListener("resize", resize);
    for (let i = 0; i < 220; i++) stars.push({ x: Math.random(), y: Math.random(), z: Math.random(), tw: Math.random() * 6, s: Math.random() * 0.02 });
    for (let i = 0; i < 6; i++) neb.push({ x: Math.random(), y: Math.random(), r: 0.28 + Math.random() * 0.45, h: [214, 265, 192, 150][~~(Math.random() * 4)], p: Math.random() * 6 });
    on = true; requestAnimationFrame(loop); return true;
  }
  function resize() { W = innerWidth; H = innerHeight; [bg, fx].forEach(c => { c.width = W; c.height = H; }); }
  function loop(t) {
    bgc.clearRect(0, 0, W, H);
    for (const n of neb) { const g = bgc.createRadialGradient(n.x * W, n.y * H, 0, n.x * W, n.y * H, n.r * Math.max(W, H)); const a = 0.05 + 0.03 * Math.sin(t / 2600 + n.p); g.addColorStop(0, `hsla(${n.h},70%,55%,${a})`); g.addColorStop(1, "transparent"); bgc.fillStyle = g; bgc.fillRect(0, 0, W, H); }
    for (const s of stars) { s.y += s.s / 60; if (s.y > 1) s.y = 0; const x = s.x * W, y = s.y * H, a = 0.35 + 0.65 * Math.abs(Math.sin(t / 700 + s.tw)), r = s.z * 1.6 + 0.3; bgc.fillStyle = `rgba(200,220,255,${a * s.z})`; bgc.beginPath(); bgc.arc(x, y, r, 0, 7); bgc.fill(); }
    fxc.clearRect(0, 0, W, H);
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i]; p.vy += p.g; p.vx *= 0.99; p.x += p.vx; p.y += p.vy; p.life--; const al = Math.max(0, p.life / p.max);
      if (p.ring) { fxc.strokeStyle = `rgba(${p.c},${al})`; fxc.lineWidth = p.lw * al + 0.6; fxc.beginPath(); fxc.arc(p.x, p.y, p.r0 + p.r * (1 - al), 0, 7); fxc.stroke(); }
      else { fxc.fillStyle = `rgba(${p.c},${al})`; fxc.save(); fxc.translate(p.x, p.y); p.a += p.va; fxc.rotate(p.a); fxc.fillRect(-p.s / 2, -p.s / 2, p.s, p.s * (p.long ? 2.6 : 0.75)); fxc.restore(); }
      if (p.life <= 0) parts.splice(i, 1);
    }
    requestAnimationFrame(loop);
  }
  const push = o => { if (ensure()) parts.push(o); };
  return {
    start() { ensure(); },
    burst(x, y, c, n = 26, { spread = 8, g = 0.28, long = false } = {}) { if (!ensure()) return; for (let i = 0; i < n; i++) { const a = Math.random() * 7, sp = 1 + Math.random() * spread; parts.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 2, g, life: 34 + Math.random() * 34, max: 68, s: 3 + Math.random() * 5, a: Math.random() * 7, va: -0.25 + Math.random() * 0.5, c, long }); } },
    ring(x, y, c, r0 = 12) { push({ ring: true, x, y, vx: 0, vy: 0, g: 0, life: 32, max: 32, r: 150, r0, lw: 7, c, a: 0, va: 0 }); },
    sparkle(x, y, c, n = 20) { if (!ensure()) return; for (let i = 0; i < n; i++) { const a = Math.random() * 7, sp = 1 + Math.random() * 4.5; parts.push({ x, y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp, g: 0.03, life: 34 + Math.random() * 28, max: 62, s: 2 + Math.random() * 3, a: 0, va: 0.3, c, long: true }); } },
    rain(c) { if (!ensure()) return; for (let i = 0; i < 160; i++) parts.push({ x: Math.random() * W, y: -20 - Math.random() * H * 0.5, vx: -1 + Math.random() * 2, vy: 2 + Math.random() * 4.5, g: 0.03, life: 150 + Math.random() * 120, max: 220, s: 4 + Math.random() * 6, a: Math.random() * 7, va: 0.15, c: c || ["255,207,63", "87,208,232", "55,200,106", "255,90,90"][~~(Math.random() * 4)], long: false }); },
  };
})();

function shake(power = 1) {
  const el = $("#table"); if (!el) return;
  el.style.animation = "none"; void el.offsetWidth;
  el.style.animation = `shake ${0.16 + 0.06 * power}s cubic-bezier(.36,.07,.19,.97)`;
  el.style.setProperty("--sh", (5 + 7 * power) + "px");
}
function flashScreen() {
  let f = $("#flash"); if (!f) { f = document.createElement("div"); f.id = "flash"; document.body.appendChild(f); }
  f.classList.remove("on"); void f.offsetWidth; f.classList.add("on");
}
function centerOf(sel) { const r = ($(sel) || {}).getBoundingClientRect ? $(sel).getBoundingClientRect() : null; return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : { x: innerWidth / 2, y: innerHeight / 2 }; }

// Animationen nur im echten Browser (headless: kein requestAnimationFrame -> No-op)
function fxOn() { return typeof document !== "undefined" && typeof requestAnimationFrame === "function"; }
function floatText(x, y, text, color, big) {
  if (!fxOn() || x == null) return;
  const d = document.createElement("div"); d.className = "floattext" + (big ? " xl" : "");   // NICHT "big" — das ist die Button-Klasse!
  d.textContent = text; d.style.left = x + "px"; d.style.top = y + "px"; if (color) d.style.color = color;
  document.body.appendChild(d); setTimeout(() => d.remove(), 2300);
}
// Laesst die zuletzt gefuellte Zelle einer Anzeige kraeftig aufpoppen + Funken.
function flashNewCell(sel, rgb) {
  const t = $(sel); if (!t || !t.classList) return;
  t.classList.remove("pulse"); void t.offsetWidth; t.classList.add("pulse");
  const on = t.querySelectorAll(".cell.on"); const last = on[on.length - 1];
  if (last) { last.classList.remove("justfilled"); void last.offsetWidth; last.classList.add("justfilled"); }
  const c = centerOf(sel); FX.ring(c.x, c.y, rgb || "255,224,130", 9); FX.sparkle(c.x, c.y, rgb || "255,232,150", 16);
}
function flyToken(img, toSel, from) {
  if (!fxOn()) return;
  const to = centerOf(toSel), s = from || { x: innerWidth / 2, y: innerHeight / 2 };
  const im = document.createElement("img"); im.className = "flytoken"; im.src = img;
  im.style.left = s.x + "px"; im.style.top = s.y + "px"; document.body.appendChild(im);
  requestAnimationFrame(() => { im.style.left = to.x + "px"; im.style.top = to.y + "px"; im.style.transform = "translate(-50%,-50%) scale(.55)"; im.style.opacity = "0"; });
  setTimeout(() => { im.remove(); flashNewCell(toSel); }, 560);   // beim Ankommen: neue Zelle poppt deutlich auf
}

// Grosser Kristall zum Durchkommen: poppt gross auf, haelt kurz, fliegt dann in den Zaehler.
function bigCrystalPop(x, y, toSel) {
  if (!fxOn()) return;
  FX.ring(x, y, "120,225,255", 13); FX.sparkle(x, y, "150,235,255", 28);
  const im = document.createElement("img"); im.className = "bigcrystal"; im.src = "assets/kristall.png";
  im.style.left = x + "px"; im.style.top = y + "px"; document.body.appendChild(im);
  setTimeout(() => {                       // vom grossen Standbild zum Zaehler fliegen
    im.style.animation = "none"; im.style.transform = "translate(-50%,-50%) scale(1.25)"; im.style.opacity = "1"; void im.offsetWidth;
    const to = centerOf(toSel);
    im.style.transition = "left .6s cubic-bezier(.4,.1,.2,1),top .6s cubic-bezier(.4,.1,.2,1),transform .6s,opacity .6s";
    im.style.left = to.x + "px"; im.style.top = to.y + "px"; im.style.transform = "translate(-50%,-50%) scale(.34)"; im.style.opacity = ".15";
  }, 620);
  setTimeout(() => { im.remove(); flashNewCell(toSel, "120,225,255"); }, 1280);
}

// Karte legen: hebt von der Hand ab, schwebt hoch ueber die Flaeche zum Bauplatz
// und setzt dort verdeckt auf (kein flaches Rutschen).
function flyCardToSlot(card) {
  return new Promise(res => {
    if (!fxOn() || !card) return res();
    const src = document.querySelector(`#meArea .mehand .card[data-uid="${card.uid}"]`);
    const slot = $("#meSlot");
    if (!src || !slot || !src.getBoundingClientRect || !slot.getBoundingClientRect) return res();
    const r = src.getBoundingClientRect(), t = slot.getBoundingClientRect();
    if (!r.width || !t.width) return res();
    const g = document.createElement("div");
    g.className = "flycard hover";
    g.style.backgroundImage = `url("${card.img}")`;
    g.style.left = r.left + "px"; g.style.top = r.top + "px";
    g.style.width = r.width + "px"; g.style.height = r.height + "px";
    document.body.appendChild(g);
    src.style.visibility = "hidden";
    requestAnimationFrame(() => {            // Ziel-Position/-Groesse; das Abheben macht die CSS-Animation
      g.style.left = t.left + "px"; g.style.top = t.top + "px";
      g.style.width = t.width + "px"; g.style.height = t.height + "px";
    });
    setTimeout(() => { g.style.backgroundImage = `url("${CARD_BACK}")`; }, 640);  // dreht sich beim Aufsetzen verdeckt
    setTimeout(() => { g.classList.add("land"); }, 800);                          // kurzes Aufsetzen
    setTimeout(() => { g.remove(); res(); }, 1000);
  });
}

// ---------- Welten-Effekte im Kampf ----------
function hexRgb(h) { const n = parseInt(String(h).slice(1), 16); return `${(n >> 16) & 255},${(n >> 8) & 255},${n & 255}`; }
function wRgb(card) { const c = card && WORLD_COLORS[card.world]; return c ? hexRgb(c) : "255,207,63"; }

// Jede Welt kaempft anders: Kosmos funkelt, Bau schuettet Schutt,
// Trucks qualmen und spruehen Funken, Technik entlaedt Energie.
function worldFx(card, p, strong = false) {
  if (!card || !p) return;
  const c = wRgb(card), n = strong ? 26 : 16;
  switch (card.world) {
    case "KOSMOS":
      FX.sparkle(p.x, p.y, c, n + 10);
      FX.sparkle(p.x, p.y, "200,225,255", n - 4);
      if (strong) FX.ring(p.x, p.y, c, 10);
      break;
    case "BAU":
      FX.burst(p.x, p.y, c, n, { spread: 7, g: 0.62 });            // Schutt faellt
      FX.burst(p.x, p.y, "158,146,124", n - 6, { spread: 3.5, g: 0.04 });  // Staubwolke
      break;
    case "TRUCKS":
      FX.burst(p.x, p.y, "122,124,138", n, { spread: 3.2, g: -0.05 });     // Qualm steigt
      FX.burst(p.x, p.y, "255,150,60", n - 4, { spread: 10, g: 0.5, long: true }); // Funken
      if (strong) FX.burst(p.x, p.y, c, 10, { spread: 8, g: 0.35 });
      break;
    case "TECHNIK":
      FX.sparkle(p.x, p.y, c, n + 6);
      FX.burst(p.x, p.y, "150,255,210", n - 4, { spread: 12, g: 0.02, long: true }); // Energie-Arcs
      if (strong) FX.ring(p.x, p.y, c, 8);
      break;
    default:
      FX.burst(p.x, p.y, c, n, { spread: 8 });
  }
}

const cfg = { mode: "ai", modules: 1, target: 5, ai: "auto" };
try {   // letzte Einstellungen wiederherstellen (nur bekannte Werte)
  const c = JSON.parse(Store.get("kb_cfg", "{}")) || {};
  if (["ai", "hot"].includes(c.mode)) cfg.mode = c.mode;
  if ([3, 5].includes(c.target)) cfg.target = c.target;
  if (["auto", 0.6, 0.85, 0.97].includes(c.ai)) cfg.ai = c.ai;
} catch (e) {}
const saveCfg = () => Store.set("kb_cfg", JSON.stringify({ mode: cfg.mode, target: cfg.target, ai: cfg.ai }));
let game = null;
let persp = 0;          // aus wessen Sicht der Tisch gerade gezeigt wird
let glossyIds = new Set();   // freigeschaltete Glanzkarten (Karten-IDs), aus den Erfolgen berechnet

// ---------- Freischaltung (im Geraet gespeichert) ----------
// Modul 1 und 2 sind von Anfang an frei. Modul 3 nach 5 Siegen in Modul 2 (nur Siege gegen den Computer zaehlen).
const Prog = (() => {
  const KEY = m => "kb_wins_m" + m;
  const TH = { 3: 5 };
  const get = m => { try { return Math.max(0, +(localStorage.getItem(KEY(m)) || 0) || 0); } catch (e) { return 0; } };
  const set = (m, v) => { try { localStorage.setItem(KEY(m), v); } catch (e) {} };
  return {
    wins: get,
    unlocked: m => m <= 2 ? true : get(m - 1) >= TH[m],
    need: m => TH[m] || 0,
    have: m => get(m - 1),
    addWin(m) {                       // gibt neu freigeschaltetes Modul zurueck (oder 0)
      if (m !== 1 && m !== 2) return 0;
      const b3 = this.unlocked(3);
      set(m, get(m) + 1);
      if (!b3 && this.unlocked(3)) return 3;
      return 0;
    },
  };
})();
const MOD_LABEL = { 1: "Nur Treibstoff", 2: "Mit Batterien", 3: "Mit Weltkräften" };   // im Regelheft: Modul 1, 2, 3

// ---------- Mitwachsende Staerke ("Auto") ----------
// Beginnt leicht. Zwei Siege in Folge -> eine Stufe staerker, zwei Niederlagen in Folge -> eine Stufe leichter.
const Auto = (() => {
  const LV = [0.6, 0.85, 0.97];
  const load = () => {
    try { const a = JSON.parse(Store.get("kb_auto", "null")); if (a) return { l: Math.min(2, Math.max(0, a.l | 0)), s: a.s | 0 }; } catch (e) {}
    return { l: Ach.state().wins >= 3 ? 1 : 0, s: 0 };     // wer schon gewonnen hat, startet auf Mittel
  };
  return {
    level: () => LV[load().l],
    record(won) {
      const a = load();
      a.s = won ? Math.max(0, a.s) + 1 : Math.min(0, a.s) - 1;
      if (a.s >= 2) { a.l = Math.min(2, a.l + 1); a.s = 0; } else if (a.s <= -2) { a.l = Math.max(0, a.l - 1); a.s = 0; }
      Store.set("kb_auto", JSON.stringify(a));
    },
  };
})();
const aiLevelNow = () => cfg.ai === "auto" ? Auto.level() : cfg.ai;

// ---------- Erfolge / Sticker (im Geraet gespeichert) ----------
// Kindgerechte Belohnungen. Nur Spiele gegen den Computer zaehlen. Speicherung: localStorage (mit Fallback).
const ACHS = [
  { id: "first",    emoji: "🏆", name: "Erster Sieg",      desc: "Gewinne dein erstes Spiel." },
  { id: "streak3",  emoji: "🔥", name: "Drei in Folge",    desc: "Gewinne 3 Spiele hintereinander." },
  { id: "streak5",  emoji: "⚡", name: "Fünf in Folge",    desc: "Gewinne 5 Spiele hintereinander." },
  { id: "comeback", emoji: "💪", name: "Comeback",         desc: "Gewinne, obwohl der Gegner fast am Ziel war." },
  { id: "shutout",  emoji: "🛡️", name: "Blütenweiss",       desc: "Gewinne, ohne dass der Gegner einen Kristall holt." },
  { id: "fast",     emoji: "🚀", name: "Blitzsieg",        desc: "Gewinne besonders schnell." },
  { id: "boss",     emoji: "👾", name: "Boss besiegt",     desc: "Gewinne gegen den starken Computer." },
  { id: "worlds",   emoji: "🌍", name: "Weltenherrscher",  desc: "Gewinne ein Spiel mit Weltkräften." },
  { id: "veteran",  emoji: "🎖️", name: "Stammspieler",     desc: "Spiele 10 Partien." },
  { id: "streak10", emoji: "🌟", name: "Zehn in Folge",    desc: "Gewinne 10 Spiele hintereinander." },
  { id: "master",   emoji: "👑", name: "Grossmeister",     desc: "Gewinne insgesamt 25 Spiele." },
  { id: "marathon", emoji: "⏱️", name: "Ausdauer",         desc: "Gewinne ein besonders langes Spiel." },
  { id: "bossflaw", emoji: "🥇", name: "Makellos gegen Boss", desc: "Schlage den starken Computer ohne Gegenkristall." },
  { id: "worlds5",  emoji: "🪐", name: "Welten-Kenner",    desc: "Gewinne 5 Spiele mit Weltkräften." },
  { id: "worldsflaw", emoji: "🌟", name: "Weltmeister",     desc: "Gewinne mit Weltkräften, ohne dass der Gegner einen Kristall holt." },
  { id: "underdog", emoji: "🐺", name: "Underdog",          desc: "Schlage den starken Computer nach einem Rückstand." },
  // --- Exklusiv (besonders selten, edlerer Rahmen) ---
  { id: "speedrun", emoji: "🏁", name: "Perfekter Lauf",    desc: "Gewinne fast ohne Zeitverlust — kaum mehr Runden als Kristalle.", elite: true },
  { id: "legend",   emoji: "💎", name: "Legende",           desc: "Gewinne insgesamt 50 Spiele.", elite: true },
  { id: "streak20", emoji: "🌠", name: "Zwanzig in Folge",  desc: "Gewinne 20 Spiele hintereinander.", elite: true },
  { id: "centurion", emoji: "🏛️", name: "Hundert Duelle",   desc: "Spiele 100 Partien.", elite: true },
  { id: "perfect",  emoji: "✨", name: "Makelloser Blitz",  desc: "Gewinne blitzschnell UND ohne einen Gegenkristall.", elite: true },
];
const GIFT_EVERY = 3;   // jede 3. Partie schenkt eine Glanzkarte, egal ob gewonnen oder verloren
const Ach = (() => {
  const KEY = "kb_ach";
  const num = v => Math.min(1e15, Math.max(0, Math.floor(+v) || 0));
  // Nur bekannte Felder und Kennungen uebernehmen: Der Speicher kann aus einem Sicherungscode stammen.
  const load = () => {
    let r = {}; try { r = JSON.parse(localStorage.getItem(KEY) || "{}") || {}; } catch (e) {}
    const s = { unlocked: {}, streak: num(r.streak), games: num(r.games), wins: num(r.wins), worldWins: num(r.worldWins),
      giftProg: Math.min(GIFT_EVERY - 1, num(r.giftProg)), gifts: [] };
    for (const a of ACHS) if (r.unlocked && r.unlocked[a.id]) s.unlocked[a.id] = num(r.unlocked[a.id]) || 1;
    if (Array.isArray(r.gifts)) s.gifts = MACHINES.map(m => m.id).filter(id => r.gifts.includes(id));
    return s;
  };
  const save = s => { try { localStorage.setItem(KEY, JSON.stringify(s)); } catch (e) {} };
  return {
    all: () => ACHS,
    state: load,
    count: () => Object.keys(load().unlocked || {}).length,
    // Eine gespielte Partie zaehlt fuer das naechste Geschenk. Liefert { prog, card } (card: neue Glanzkarte oder null).
    gift() {
      const s = load(), have = computeGlossy(), next = MACHINES_SORTED.slice().sort((a, b) => a.kraft - b.kraft).find(m => !have.has(m.id));
      if (!next) return { prog: 0, card: null, done: true };
      s.giftProg++;
      let card = null;
      if (s.giftProg >= GIFT_EVERY) { s.giftProg = 0; s.gifts.push(next.id); card = next; }
      save(s);
      return { prog: card ? GIFT_EVERY : s.giftProg, card };
    },
    // Ergebnis einer Partie verbuchen. Gibt Liste NEU freigeschalteter Erfolge zurueck (Objekte aus ACHS).
    record({ won, round, target, oppC, level, modules }) {
      const s = load();
      s.unlocked = s.unlocked || {};
      s.games = (s.games || 0) + 1;
      if (won) { s.wins = (s.wins || 0) + 1; s.streak = (s.streak || 0) + 1; }
      else s.streak = 0;
      const fresh = [];
      const earn = id => { if (!s.unlocked[id]) { s.unlocked[id] = Date.now(); fresh.push(id); } };
      if (won) {
        earn("first");
        if (s.streak >= 3) earn("streak3");
        if (s.streak >= 5) earn("streak5");
        if (oppC >= target - 1) earn("comeback");
        if (oppC === 0) earn("shutout");
        if (round <= target + 3) earn("fast");
        if (level >= 0.9) earn("boss");
        if (modules >= 3) earn("worlds");
        if (s.streak >= 10) earn("streak10");
        if (s.wins >= 25) earn("master");
        if (round >= 18) earn("marathon");
        if (level >= 0.9 && oppC === 0) earn("bossflaw");
        if (modules >= 3) { s.worldWins = (s.worldWins || 0) + 1; if (s.worldWins >= 5) earn("worlds5"); }
        if (modules >= 3 && oppC === 0) earn("worldsflaw");
        if (level >= 0.9 && oppC >= target - 1) earn("underdog");
        if (round <= target + 1) earn("speedrun");
        if (oppC === 0 && round <= target + 1) earn("perfect");
        if (s.wins >= 50) earn("legend");
        if (s.streak >= 20) earn("streak20");
      }
      if (s.games >= 10) earn("veteran");
      if (s.games >= 100) earn("centurion");
      save(s);
      return fresh.map(id => ACHS.find(a => a.id === id)).filter(Boolean);
    },
  };
})();
// Erfolgs-Medaillen als echte Vektor-Grafik (SVG) — pro Erfolg eigene Farbe + Symbol, gesperrt = graue Medaille mit Schloss.
const ACH_ART = {
  first:    { core: ["#ffe680", "#f5a81c"], glyph: '<path d="M35 30h30v7c0 12-7 18-15 18s-15-6-15-18z" fill="#fff"/><path d="M35 33c-8 0-11 4-11 9s4 8 10 8" fill="none" stroke="#fff" stroke-width="3.5"/><path d="M65 33c8 0 11 4 11 9s-4 8-10 8" fill="none" stroke="#fff" stroke-width="3.5"/><rect x="46" y="54" width="8" height="9" fill="#fff"/><rect x="37" y="62" width="26" height="6" rx="3" fill="#fff"/>' },
  streak3:  { core: ["#ffd27a", "#ef6c1a"], glyph: '<path d="M50 26c9 10 7 17 4 22 5-1 6-7 5-11 5 6 6 14 1 21-4 6-10 8-10 8s-16-3-16-19c0-8 6-13 6-13 0 5 3 7 5 6 3-2 3-9-1-15 2 0 5 3 6 8 2-4 0-9-1-13z" fill="#fff"/>' },
  streak5:  { core: ["#ff9d5c", "#d63a1e"], glyph: '<g fill="#fff"><path d="M50 24c7 9 5 15 3 19 5-2 6-7 5-11 5 6 5 14 0 20 6-2 8-9 8-9 3 5 3 12-2 17-4 5-17 8-17 8s-15-4-15-18c0-7 5-11 5-11 0 4 3 5 4 4 2-2 2-8-1-13 2 0 4 2 5 6 2-3 1-8-2-12 3 0 6 3 7 6 1-3 0-8-3-10z"/></g>' },
  comeback: { core: ["#a6e88a", "#2f9e46"], glyph: '<path d="M50 26l19 21H57v17H43V47H31z" fill="#fff"/>' },
  shutout:  { core: ["#8fe3e0", "#1f8f9c"], glyph: '<path d="M50 26l18 7v15c0 15-18 24-18 24s-18-9-18-24V33z" fill="#fff"/><path d="M42 47l6 6 12-13" fill="none" stroke="#1f8f9c" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"/>' },
  fast:     { core: ["#9cc3ff", "#3667d6"], glyph: '<path d="M50 24c9 7 12 18 12 27l-4 8H42l-4-8c0-9 3-20 12-27z" fill="#fff"/><circle cx="50" cy="42" r="5" fill="#3667d6"/><path d="M40 60l-6 12 10-5zM60 60l6 12-10-5z" fill="#fff"/>' },
  boss:     { core: ["#d8a6ff", "#7b3fd6"], glyph: '<path d="M30 42l7 8 6-16 7 14 7-14 6 16 7-8-4 22H34z" fill="#fff"/><rect x="34" y="62" width="32" height="7" rx="2" fill="#fff"/>' },
  worlds:   { core: ["#a9b6ff", "#4b52c8"], glyph: '<circle cx="50" cy="47" r="15" fill="#fff"/><ellipse cx="50" cy="47" rx="24" ry="8" fill="none" stroke="#fff" stroke-width="3.5" transform="rotate(-20 50 47)"/><path d="M40 44c4 3 16 3 20 0M42 52c4-2 12-2 16 0" stroke="#4b52c8" stroke-width="2.5" fill="none"/>' },
  veteran:  { core: ["#ffd9a0", "#c8822e"], glyph: '<path d="M50 26l6 15 16 1-12 10 4 16-14-9-14 9 4-16-12-10 16-1z" fill="#fff"/>' },
  streak10: { core: ["#ffcf6a", "#e8471a"], glyph: '<path d="M50 22l7 18 18 7-18 7-7 18-7-18-18-7 18-7z" fill="#fff"/><circle cx="50" cy="47" r="5" fill="#e8471a"/>' },
  master:   { core: ["#ffe680", "#dca000"], glyph: '<path d="M26 60l-4-24 15 11 13-17 13 17 15-11-4 24z" fill="#fff"/><rect x="26" y="62" width="48" height="7" rx="2" fill="#fff"/>' },
  marathon: { core: ["#a6e88a", "#2f9e46"], glyph: '<circle cx="50" cy="52" r="19" fill="none" stroke="#fff" stroke-width="5"/><path d="M50 52V38" stroke="#fff" stroke-width="5" stroke-linecap="round"/><path d="M50 52l10 6" stroke="#fff" stroke-width="4" stroke-linecap="round"/><rect x="43" y="22" width="14" height="7" rx="3" fill="#fff"/>' },
  bossflaw: { core: ["#d8a6ff", "#6a2fc0"], glyph: '<path d="M50 26l18 7v14c0 15-18 24-18 24s-18-9-18-24V33z" fill="#fff"/><path d="M50 40l3 7 8 1-6 5 2 8-7-4-7 4 2-8-6-5 8-1z" fill="#6a2fc0"/>' },
  worlds5:  { core: ["#a9b6ff", "#3f46c0"], glyph: '<circle cx="50" cy="49" r="14" fill="#fff"/><ellipse cx="50" cy="49" rx="26" ry="9" fill="none" stroke="#fff" stroke-width="3.5" transform="rotate(-18 50 49)"/><circle cx="73" cy="35" r="3.5" fill="#fff"/>' },
  worldsflaw: { core: ["#9fd8ff", "#2f6ad6"], glyph: '<path d="M50 24l7 15 16 2-12 11 3 16-14-8-14 8 3-16-12-11 16-2z" fill="#fff"/><circle cx="50" cy="46" r="6" fill="#2f6ad6"/>' },
  underdog: { core: ["#c9d2e6", "#5a6478"], glyph: '<circle cx="50" cy="57" r="11" fill="#fff"/><circle cx="37" cy="45" r="5" fill="#fff"/><circle cx="50" cy="40" r="5" fill="#fff"/><circle cx="63" cy="45" r="5" fill="#fff"/>' },
  speedrun: { core: ["#bfe0ff", "#2f6ad6"], glyph: '<path d="M34 26v46" stroke="#fff" stroke-width="4" stroke-linecap="round"/><path d="M39 30h30v22H39z" fill="#fff"/><g fill="#2f6ad6"><rect x="39" y="30" width="7.5" height="5.5"/><rect x="54" y="30" width="7.5" height="5.5"/><rect x="46.5" y="35.5" width="7.5" height="5.5"/><rect x="61.5" y="35.5" width="7.5" height="5.5"/><rect x="39" y="41" width="7.5" height="5.5"/><rect x="54" y="41" width="7.5" height="5.5"/><rect x="46.5" y="46.5" width="7.5" height="5.5"/><rect x="61.5" y="46.5" width="7.5" height="5.5"/></g>' },
  legend:   { core: ["#eafcff", "#8a5cff"], glyph: '<path d="M32 41h36l-18 30z" fill="#fff"/><path d="M32 41l8-13h20l8 13" fill="none" stroke="#fff" stroke-width="4" stroke-linejoin="round"/><path d="M40 28L50 71 60 28M32 41h36" stroke="#c9b8ff" stroke-width="1.8" fill="none"/>' },
  streak20: { core: ["#eafcff", "#7a5cff"], glyph: '<path d="M50 22l6 16 16 6-16 6-6 16-6-16-16-6 16-6z" fill="#fff"/><path d="M74 25l2 5 5 2-5 2-2 5-2-5-5-2 5-2z" fill="#fff"/><path d="M24 60l1.6 4 4 1.6-4 1.6-1.6 4-1.6-4-4-1.6 4-1.6z" fill="#fff"/>' },
  centurion: { core: ["#eafcff", "#6a7cff"], glyph: '<path d="M24 40l26-15 26 15z" fill="#fff"/><rect x="30" y="42" width="6" height="24" fill="#fff"/><rect x="47" y="42" width="6" height="24" fill="#fff"/><rect x="64" y="42" width="6" height="24" fill="#fff"/><rect x="25" y="68" width="50" height="6" rx="1.5" fill="#fff"/>' },
  perfect:  { core: ["#eafcff", "#3aa0ff"], glyph: '<path d="M50 20l4 22 22 4-22 4-4 22-4-22-22-4 22-4z" fill="#fff"/><path d="M50 35l2.5 12.5L65 50l-12.5 2.5L50 65l-2.5-12.5L35 50l12.5-2.5z" fill="#3aa0ff"/>' },
};
function achSVG(id, on) {
  const a = ACH_ART[id] || { core: ["#ccc", "#999"], glyph: "" };
  const meta = ACHS.find(x => x.id === id);
  const elite = on && !!(meta && meta.elite);   // exklusive Erfolge -> Diamant-Rahmen + extra Funkeln
  const uid = id + (on ? "1" : "0");
  const ring = on ? (elite ? ["#eafcff", "#8a5cff"] : ["#fff4c4", "#e7a11a"]) : ["#9aa3b8", "#5c6478"];
  const core = on ? a.core : ["#7c8398", "#565d70"];
  const inner = on ? a.glyph
    : '<rect x="37" y="47" width="26" height="19" rx="4" fill="#cdd5e8"/><path d="M42 47v-6a8 8 0 0 1 16 0v6" fill="none" stroke="#cdd5e8" stroke-width="4.5"/><circle cx="50" cy="55" r="3" fill="#4a5570"/><rect x="48.5" y="55" width="3" height="6" rx="1.5" fill="#4a5570"/>';
  const sparks = on ? (elite
    ? '<g fill="#fff"><path d="M80 22l2 5 5 2-5 2-2 5-2-5-5-2 5-2z"/><path d="M22 64l1.5 4 4 1.5-4 1.5-1.5 4-1.5-4-4-1.5 4-1.5z"/><path d="M78 66l1.5 4 4 1.5-4 1.5-1.5 4-1.5-4-4-1.5 4-1.5z"/><path d="M21 30l1.3 3.4 3.4 1.3-3.4 1.3-1.3 3.4-1.3-3.4-3.4-1.3 3.4-1.3z"/></g>'
    : '<g fill="#fff"><path d="M80 22l2 5 5 2-5 2-2 5-2-5-5-2 5-2z"/><path d="M22 64l1.5 4 4 1.5-4 1.5-1.5 4-1.5-4-4-1.5 4-1.5z"/></g>') : '';
  return `<svg viewBox="0 0 100 100" class="achmedal${on ? " on" : ""}" aria-hidden="true">`
    + `<defs><radialGradient id="c${uid}" cx="38%" cy="30%" r="80%"><stop offset="0" stop-color="${core[0]}"/><stop offset="1" stop-color="${core[1]}"/></radialGradient>`
    + `<linearGradient id="r${uid}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${ring[0]}"/><stop offset="1" stop-color="${ring[1]}"/></linearGradient></defs>`
    + `<circle cx="50" cy="50" r="47" fill="url(#r${uid})"/><circle cx="50" cy="50" r="47" fill="none" stroke="rgba(255,255,255,.5)" stroke-width="1.5"/>`
    + (elite ? `<circle cx="50" cy="50" r="45" fill="none" stroke="#eafcff" stroke-width="2" opacity=".85"/>` : "")
    + `<circle cx="50" cy="50" r="34" fill="url(#c${uid})"/><circle cx="50" cy="50" r="34" fill="none" stroke="rgba(0,0,0,.22)" stroke-width="1.5"/>`
    + inner
    + `<ellipse cx="42" cy="33" rx="19" ry="11" fill="rgba(255,255,255,.25)"/>`
    + sparks + `</svg>`;
}
// Erfolge-Uebersicht (Sticker-Sammlung): alle Erfolge, freigeschaltet farbig, sonst als Schloss.
function showAchievements() {
  const s = Ach.state(), u = s.unlocked || {};
  const cells = Ach.all().map(a => {
    const on = !!u[a.id];
    return `<div class="achcell${on ? " on" : ""}"><div class="achbig">${achSVG(a.id, on)}</div>`
      + `<b>${a.name}</b><span>${a.desc}</span></div>`;
  }).join("");
  showOverlay(`<div class="achscreen"><h2>🏅 Erfolge <small>${Ach.count()}/${Ach.all().length}</small></h2>`
    + `<div class="achgrid">${cells}</div>`
    + `<button class="big" id="achClose">Zurück</button></div>`);
  const c = $("#achClose"); if (c) c.onclick = () => { Snd.click(); hideOverlay(); };
}

// ---------- Glanzkarten (Holo-Foil, an Erfolge gekoppelt) ----------
// Jeder Erfolg schaltet die Glanzversion GENAU EINER Maschine frei (thematische Zuordnung).
const GLOSSY_BY_ACH = {
  first: "BAU-1", veteran: "BAU-2", comeback: "BAU-4", marathon: "BAU-5", legend: "BAU-6",
  speedrun: "KOS-1", fast: "KOS-2", worldsflaw: "KOS-4", worlds5: "KOS-5", worlds: "KOS-6",
  shutout: "TEC-1", master: "TEC-2", perfect: "TEC-4", bossflaw: "TEC-5", boss: "TEC-6",
  underdog: "TRK-1", streak3: "TRK-2", streak5: "TRK-3", streak10: "TRK-4", centurion: "TRK-5", streak20: "TRK-6",
};
// Die 3 verbleibenden Karten kommen über Sammel-Meilensteine (Anzahl freigeschalteter Erfolge).
const GLOSSY_MILESTONES = [{ n: 5, card: "BAU-3" }, { n: 10, card: "KOS-3" }, { n: 15, card: "TEC-3" }];
function computeGlossy() {
  const u = (Ach.state().unlocked) || {}, cnt = Object.keys(u).length, set = new Set();
  for (const [ach, card] of Object.entries(GLOSSY_BY_ACH)) if (u[ach]) set.add(card);
  for (const m of GLOSSY_MILESTONES) if (cnt >= m.n) set.add(m.card);
  for (const id of Ach.state().gifts) set.add(id);
  return set;
}
function refreshGlossy() { glossyIds = computeGlossy(); }
function glossyUnlockLabel(cardId) {
  for (const [ach, c] of Object.entries(GLOSSY_BY_ACH)) if (c === cardId) { const a = ACHS.find(x => x.id === ach); return a ? a.name : ""; }
  const m = GLOSSY_MILESTONES.find(x => x.card === cardId); return m ? `${m.n} Erfolge` : "";
}
// Kurze Storytelling-Bio pro Maschine (fuers Kind, beim Antippen einer Karte).
const BIO = {
  "BAU-1": "Schaufel-Helfer ist der Kleinste auf der Baustelle — und der Fleissigste. Schon im Morgengrauen buddelt er die ersten Löcher, damit der Mini-Bagger nachher mehr Platz hat. Sein grosser Traum? Einmal so hoch hinaus wie der Riesen-Kran! Bis dahin übt er jeden Tag: schaufeln, schieben, schuften. Und wenn abends alle müde sind, winkt er noch fröhlich mit seiner Schaufel.",
  "BAU-2": "Klein, wendig und ein kleiner Frechdachs: Der Mini-Bagger buddelt die tiefsten Löcher der ganzen Baustelle. Am liebsten gräbt er dort, wo der Schaufel-Helfer schon vorgearbeitet hat — dann geht's doppelt schnell. Manchmal buddelt er so tief, dass der Radlader den Aushub kaum noch wegschaffen kann. Dann lacht der Mini-Bagger und ruft: „Weitergraben!“",
  "BAU-3": "Sand, Steine, Schnee — der Radlader schaufelt jeden Haufen zur Seite, als wäre es nichts. Was der Mini-Bagger ausgräbt, lädt er blitzschnell auf den Schwerlast-Truck. Ein eingespieltes Team! Sein breites Schild glänzt in der Sonne, und wenn ein Berg im Weg ist, sagt er nur: „Kein Problem“ — und schiebt ihn beiseite.",
  "BAU-4": "Rrrr — die grosse Trommel dreht sich den ganzen Tag. Der Beton-Mischer rührt den besten Beton der Stadt, glatt wie Schokopudding. Ohne ihn könnte der Riesen-Kran keine Häuser bauen! Nur schwindlig darf er nicht werden vom vielen Drehen. Darum summt er ein Lied und mischt im Takt: eins, zwei, drei — fertig ist der Brei.",
  "BAU-5": "Ein Bagger mit Turbo-Antrieb — Feuer frei! Wo andere gemütlich graben, wirbelt der Turbo-Bagger den Staub nur so auf. Am liebsten liefert er sich ein Wettrennen mit dem Flitzer-Truck: einmal um die Baustelle, wer ist schneller? Meistens endet es unentschieden und beide kichern. Danach gräbt er in Rekordzeit das nächste Fundament.",
  "BAU-6": "Der höchste Kran weit und breit — sein Haken kratzt fast an den Wolken. Der Riesen-Kran hebt ganze Häuser hoch, als wären es Bauklötze. Den Beton bekommt er vom Beton-Mischer, die schweren Teile vom Schwerlast-Truck. Und der kleine Schaufel-Helfer? Der schaut jeden Tag bewundernd nach oben und ruft: „So gross will ich auch mal werden!“",
  "KOS-1": "Ein winziger Funke aus dem All, flink wie eine Sternschnuppe. Der Sternen-Funke saust zwischen den Planeten hin und her und verteilt gute Laune. Die glitzernden Kristalle, die der Planeten-Bohrer findet, bringt er allen anderen. Klein ist er — aber er träumt gross: Eines Tages will er so mächtig leuchten wie der Galaxie-Riese!",
  "KOS-2": "Zisch — schon weg! Der Raketen-Flitzer ist die schnellste Rakete des Weltalls. Nur der Flitzer-Truck traut sich, gegen ihn anzutreten — einmal rund um den Mond! Wenn der Raketen-Flitzer startet, ziehen bunte Schweife durch den Himmel, und die kleinen Sterne klatschen Beifall. Bremsen? Kennt er nicht.",
  "KOS-3": "Hoppel, hoppel über die Mondkrater! Der Mond-Rover erkundet fremde Welten und sammelt die schönsten Steine. Am liebsten ist er mit dem Planeten-Bohrer unterwegs: Der bohrt tief, der Mond-Rover kullert hinterher und schaut, was zum Vorschein kommt. Abends parkt er unterm Sternenhimmel und zählt die leuchtenden Punkte, bis er einschläft.",
  "KOS-4": "Was der Riesen-Kran auf der Erde ist, ist der Sternen-Kran im Weltall: Er hebt Satelliten, Kometen und sogar müde Monde zurück an ihren Platz. Kein Gewicht ist ihm zu schwer. Wenn der Galaxie-Riese ein neues Sternbild baut, reicht ihm der Sternen-Kran die Sterne — einen nach dem anderen, ganz vorsichtig.",
  "KOS-5": "Brumm — mitten durch den Planeten! Der Planeten-Bohrer gräbt sich durch Fels und Eis und findet die funkelndsten Kristalle des Universums. Die schenkt er dem Sternen-Funke, der sie überallhin bringt. Auf der Erde hat er einen Freund: den Bohr-Roboter. Wenn die beiden zusammen bohren, wackelt der ganze Planet.",
  "KOS-6": "So gross wie eine ganze Galaxie! Wenn der Galaxie-Riese auftaucht, machen sogar die Sterne grosse Augen. Er ist der Chef des Kosmos — so wie der Boss-Roboter der Chef der Roboter ist. Doch trotz seiner Grösse ist er sanft: Er passt auf den kleinen Sternen-Funke auf und lässt ihn auf seiner Schulter durchs Weltall mitreiten.",
  "TEC-1": "Klein, aber mit tausend Schrauben in den Taschen: Der Schrauben-Bot repariert alles, was klemmt, quietscht oder wackelt — sogar den riesigen Mega-Roboter, wenn dem mal eine Schraube locker ist. Die Ersatzteile bringt ihm der Flink-Lieferwagen. Manchmal schraubt er so eifrig, dass er selber ein bisschen klappert. Aber funktionieren tut er immer!",
  "TEC-2": "Immer freundlich, immer bereit: Der Helfer-Roboter packt überall mit an. Er reicht Werkzeug, trägt Kisten und muntert alle auf. Am liebsten hilft er dem Boss-Roboter — der ist zwar der Chef, aber ohne seinen Helfer wäre selbst er aufgeschmissen. „Zusammen schaffen wir alles!“, sagt der Helfer-Roboter und winkt mit beiden Armen gleichzeitig.",
  "TEC-3": "Mit seinem Riesen-Bohrer knackt der Bohr-Roboter jeden Fels. Bohren ist sein Lieblingssport — je härter der Stein, desto grösser die Freude. Sein bester Kumpel wohnt im Weltall: der Planeten-Bohrer. Wenn die beiden sich per Funk verabreden und gleichzeitig loslegen, hört man das Rumpeln bis zum Mond. Danach gibt's Öl zur Belohnung.",
  "TEC-4": "Wusch — die Blitz-Drohne saust durch die Luft und sprüht dabei kleine Funken. Sie ist die Späherin der Roboter: Sie fliegt voraus, schaut, wo es langgeht, und meldet alles dem Boss-Roboter. Fangen kann sie keiner, denn sie ist schneller als ein Wimpernschlag. Nur zum Aufladen hält sie kurz — dann geht's im Zickzack wieder los.",
  "TEC-5": "Ein riesiger Roboter mit Superkräften: Wenn der Mega-Roboter die Fäuste ballt, wackelt der ganze Boden. Er ist die rechte Hand vom Boss-Roboter — die beiden sind fast unschlagbar. Und wenn dem Mega-Roboter mal eine Schraube locker ist? Dann kommt der kleine Schrauben-Bot angeflitzt und zieht sie wieder fest. Gross und Klein, Hand in Hand.",
  "TEC-6": "Der Chef aller Roboter — stark, schlau und fast unbesiegbar. Der Boss-Roboter kommandiert die ganze Technik-Truppe: die Blitz-Drohne späht, der Mega-Roboter räumt, der Helfer-Roboter reicht das Werkzeug. Nur einer ist noch grösser als er: der Galaxie-Riese aus dem Weltall. Wenn die beiden sich träfen — das wäre das grösste Duell aller Zeiten!",
  "TRK-1": "Klein, flink und immer pünktlich: Der Flink-Lieferwagen bringt Pakete schneller als der Wind. Am wichtigsten ist seine Lieferung an den Schrauben-Bot — ohne die Ersatzteile könnte der ja nichts reparieren! Kein Weg ist ihm zu weit, kein Stau zu lang. Er kennt jede Abkürzung und pfeift dabei ein fröhliches Lied.",
  "TRK-2": "Ein Truck, der rast wie ein Rennwagen! Reifen quietschen, Motor brummt — der Flitzer-Truck liebt das Tempo. Auf der Erde fordert er den Turbo-Bagger heraus, im Weltall sogar den Raketen-Flitzer. Ob er je gewinnt? Egal — Hauptsache, der Fahrtwind kitzelt im Kühlergrill. Am Ziel dreht er eine Ehrenrunde und hupt zweimal.",
  "TRK-3": "Voll getankt und startklar: Der Tank-Laster hat immer genug Treibstoff dabei — für sich und für alle anderen. Geht einem Truck unterwegs der Sprit aus, ist er sofort zur Stelle: „Nachschub kommt!“ Ohne ihn stünde die halbe Strasse still. Darum ist er überall gern gesehen und wird liebevoll „der Lebensretter der Landstrasse“ genannt.",
  "TRK-4": "Zieht die schwersten Anhänger, ohne ins Schwitzen zu kommen — ein echter Kraftprotz. Der Schwerlast-Truck karrt Beton, Stahl und Steine zur Baustelle, wo der Riesen-Kran schon wartet. Und der Radlader lädt ihm alles auf. Sein Motto: „Je schwerer, desto lieber!“ Nur beim Monster-Truck wird er ein bisschen neidisch — der hat noch dickere Räder.",
  "TRK-5": "Riesige Räder, riesiger Spass! Der Monster-Truck rollt über alles drüber — bumm, bumm, bumm. Kein Hügel ist ihm zu hoch, keine Pfütze zu tief. Der Schwerlast-Truck schaut neidisch auf seine dicken Reifen, und der Riesen-Schlepper nennt ihn stolz „kleiner Bruder“, obwohl er der Stärkste aller Trucks ist. Wenn er hüpft, wackelt die ganze Strasse!",
  "TRK-6": "Der längste Truck der ganzen Strasse — vorne der Motor, hinten kein Ende in Sicht. Der Riesen-Schlepper schleppt ganze Häuserzeilen von einer Stadt zur nächsten und hupt dabei fröhlich: tuut-tuut! Kinder winken ihm zu, weil er so lang ist, dass man beim Zählen der Räder durcheinanderkommt. Sein grosser Bruder im Herzen? Der Monster-Truck.",
};
function bioText(m) { return `${m.name}. ${BIO[m.id] || ""}`; }   // so steht es auch in der Aufnahme bio-<Karte>.mp3
const WORLD_IDX = { BAU: 0, KOSMOS: 1, TECHNIK: 2, TRUCKS: 3 };
// Sammlung nach Welt, dann nach STÄRKE sortieren (fixt Rot: Riesen-Schlepper 5 vor Monster-Truck 6).
const MACHINES_SORTED = MACHINES.slice().sort((a, b) => (WORLD_IDX[a.world] - WORLD_IDX[b.world]) || (a.kraft - b.kraft));
function machineById(id) { return MACHINES.find(m => m.id === id); }
// Karte gross betrachten (+ Bio). Freigeschaltete glänzen, gesperrte zeigen den nötigen Erfolg.
function showCardZoom(id) {
  const m = machineById(id); if (!m) return;
  const on = glossyIds.has(id);
  const foil = on ? '<div class="foil"></div><div class="foilsheen"></div>' : "";
  const lock = on ? "" : `<div class="zoomlock">🔒 Freispielen: ${glossyUnlockLabel(id)}</div>`;
  showOverlay(`<div class="zoomscreen">`
    + `<div class="zoomcard${on ? " glossy" : ""}" style="background-image:url('${m.img}')">${foil}</div>`
    + `<h2 class="zoomname">${m.name}</h2>`
    + sayBtn(bioText(m))
    + `<p class="zoombio">${BIO[id] || ""}</p>${lock}`
    + `<button class="big" id="zoomClose">Zurück</button></div>`);
  const c = $("#zoomClose"); if (c) c.onclick = () => { Voice.stop(); Snd.click(); showGlossy(); };
}
function showGlossy() {
  refreshGlossy();
  const have = MACHINES.filter(m => glossyIds.has(m.id)).length;
  const cells = MACHINES_SORTED.map(m => {
    const on = glossyIds.has(m.id);
    return `<div class="glcell${on ? " on" : ""}" data-id="${m.id}">`
      + `<div class="glcard${on ? " glossy" : ""}" style="background-image:url('${m.img}')">${on ? '<div class="foil"></div><div class="foilsheen"></div>' : ""}</div>`
      + (on ? `<b>${m.name}</b>` : `<span class="gllock">🔒 ${glossyUnlockLabel(m.id)}</span>`)
      + `</div>`;
  }).join("");
  showOverlay(`<div class="glscreen"><h2>✨ Glanzkarten <small>${have}/${MACHINES.length}</small></h2>`
    + `<p class="glhint">🎁 Jede 3. Partie schenkt dir eine Glanzkarte. Tippe eine Karte an!</p>`
    + `<div class="glgrid">${cells}</div><button class="big" id="glClose">Zurück</button></div>`);
  $$("#overlay .glcell").forEach(el => el.addEventListener("click", () => { Snd.click(); showCardZoom(el.dataset.id); }));
  const c = $("#glClose"); if (c) c.onclick = () => { Snd.click(); hideOverlay(); };
}

function applyProgression() {
  const seg = document.querySelector('[data-opt="modules"]');
  if (!seg || !seg.querySelectorAll) return;
  let top = 1;
  seg.querySelectorAll("button").forEach(b => {
    const m = +b.dataset.val, ok = Prog.unlocked(m);
    if (b.classList) b.classList.toggle("locked", !ok);
    b.innerHTML = ok ? MOD_LABEL[m] : `🔒 ${MOD_LABEL[m]} <small>${Prog.have(m)}/${Prog.need(m)} Siege</small>`;
    if (ok) top = Math.max(top, m);
  });
  const cur = seg.querySelector("button.on");
  const keep = cur && cur.classList && !cur.classList.contains("locked") ? +cur.dataset.val : top;
  seg.querySelectorAll("button").forEach(x => x.classList && x.classList.toggle("on", +x.dataset.val === keep));
  cfg.modules = keep;   // Auswahl und cfg immer synchron halten
}

// ---------- Menue ----------
$$("#menu .seg").forEach(seg => {
  seg.addEventListener("click", e => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.classList.contains("locked")) {   // gesperrtes Modul: nicht waehlbar, kurz wackeln
      Snd.click(); b.classList.remove("lockshake"); void b.offsetWidth; b.classList.add("lockshake"); return;
    }
    seg.querySelectorAll("button").forEach(x => x.classList.remove("on"));
    b.classList.add("on");
    const opt = seg.dataset.opt, val = b.dataset.val;
    cfg[opt] = (opt === "target" || opt === "modules") ? +val : (opt === "ai" ? (val === "auto" ? val : +val) : val);
    saveCfg();
    Snd.click();
  });
});
// Gespeicherte Auswahl in den Knoepfen anzeigen
for (const opt of ["mode", "target", "ai"])
  $$(`#menu .seg[data-opt="${opt}"] button`).forEach(b => b.classList.toggle("on", b.dataset.val === String(cfg[opt])));
applyProgression();   // beim Start: Schloesser + Fortschritt anzeigen, Auswahl auf hoechstes freies Modul
$("#startBtn").addEventListener("click", () => { Snd.resume(); Snd.click(); keepStorage(); startGame(); });
// Browser bitten, den Spielstand dauerhaft zu behalten (Zusage je nach Browser).
function keepStorage() { try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {}); } catch (e) {} }
$("#setBtn").addEventListener("click", () => { Snd.resume(); Snd.click(); $("#settings").classList.remove("hidden"); });
$("#setClose").addEventListener("click", () => { Snd.click(); $("#settings").classList.add("hidden"); });

// Stummschalter (dynamisch, unten rechts)
const muteBtn = document.createElement("button");
muteBtn.id = "muteBtn"; muteBtn.title = "Ton an/aus"; muteBtn.setAttribute("aria-label", "Ton an/aus");
muteBtn.innerHTML = `<img class="chromeicon" src="assets/icons/sound.png" alt="">`;
muteBtn.classList.toggle("muted", Snd.muted);
muteBtn.addEventListener("click", () => { Snd.resume(); const m = Snd.toggle(); muteBtn.classList.toggle("muted", m); if (m) Voice.stop(); });
$("#app").appendChild(muteBtn);
FX.start();   // Sternenfeld auch hinter dem Menue

// Menue-Logo (Emblem aus den App-Icons)
(() => {
  const box = document.querySelector(".menu-box"), h1 = box && box.querySelector("h1");
  if (box && h1 && !$("#menuLogo")) { const im = document.createElement("img"); im.id = "menuLogo"; im.src = "icons/icon-192.png"; im.alt = ""; h1.parentNode.insertBefore(im, h1); }
})();

// Optionale custom Grafiken: erscheinen automatisch, sobald die Dateien im assets/ liegen.
function tryImg(url, apply) {
  if (typeof Image === "undefined") return;
  const im = new Image(); im.onload = () => apply(url); im.onerror = () => {}; im.src = url;
}
// Spielbrett-Buehne: neuer malerischer Arena-Hintergrund im Kartenstil (dunkle ruhige Mitte).
tryImg("assets/board.webp", u => {
  let a = $("#arena"); if (!a) { a = document.createElement("div"); a.id = "arena"; document.body.insertBefore(a, $("#app")); }
  a.style.backgroundImage = `url('${u}')`;
});
tryImg("assets/hero.webp", u => {
  const box = document.querySelector(".menu-box");
  if (box && !$("#menuHero")) { const hero = document.createElement("div"); hero.id = "menuHero"; hero.style.backgroundImage = `url('${u}')`; box.insertBefore(hero, box.firstChild); }
});
// Menue-Hintergrund: Intro-Video (stumm, Endlosschleife). Fehlt assets/intro.mp4,
// bleibt einfach das Standbild arena.png stehen.
let introVid = null;
(() => {
  try {
    if (typeof document === "undefined" || typeof document.createElement !== "function") return;
    const wrap = document.createElement("div"); wrap.id = "introwrap";
    const v = document.createElement("video");
    v.muted = true; v.loop = true; v.autoplay = true; v.playsInline = true; v.preload = "auto";
    if (v.setAttribute) { v.setAttribute("playsinline", ""); v.setAttribute("muted", ""); }
    if (v.addEventListener) {
      v.addEventListener("error", () => { if (wrap.remove) wrap.remove(); });
      // Autoplay ist nicht garantiert: bei canplay erneut versuchen, notfalls beim ersten Tap.
      v.addEventListener("canplay", () => playIntro());
      v.addEventListener("loadeddata", () => playIntro());
    }
    if (document.addEventListener) document.addEventListener("pointerdown", () => playIntro(), { once: true });
    v.src = "assets/intro.mp4";
    wrap.appendChild(v);
    const app = $("#app");
    if (app && app.parentNode && app.parentNode.insertBefore) app.parentNode.insertBefore(wrap, app);
    else document.body.appendChild(wrap);
    introVid = v;   // Loop wird erst NACH dem Intro-Splash gestartet (sonst kaempfen 2 Videos)
  } catch (e) { /* headless o.ae.: egal */ }
})();

// Erster Start pro Sitzung: Intro EINMAL als Vollbild-Splash zeigen (Menue erst danach,
// nichts liegt darueber). Danach uebernimmt der Menue-Hintergrund-Loop.
(() => {
  try {
    if (typeof requestAnimationFrame !== "function") return;                 // headless: kein Splash
    if (typeof sessionStorage !== "undefined" && sessionStorage.getItem("kosmoIntroSeen")) { playIntro(); return; }
    const sp = document.createElement("div"); sp.id = "introsplash";
    const v = document.createElement("video");
    v.src = "assets/intro.mp4"; v.autoplay = true; v.muted = Snd.muted; v.playsInline = true; v.preload = "auto";
    if (v.setAttribute) v.setAttribute("playsinline", "");
    const skip = document.createElement("button"); skip.id = "introskip"; skip.textContent = "Überspringen ▸";
    const snd = document.createElement("div"); snd.id = "introsound"; snd.textContent = "🔊 Antippen für Ton"; if (Snd.muted) snd.classList.add("gone");
    sp.appendChild(v); sp.appendChild(skip); sp.appendChild(snd);
    (document.body || document.documentElement).appendChild(sp);
    let done = false;
    const end = (grund) => {
      window.__splashLog = (window.__splashLog || []).concat(grund || "?");
      if (done) return; done = true;
      try { sessionStorage.setItem("kosmoIntroSeen", "1"); } catch (e) {}
      sp.classList.add("gone"); setTimeout(() => sp.remove && sp.remove(), 520);
      playIntro();                                                           // Menue-Loop sicher starten
    };
    v.addEventListener("ended", () => end("ended"));
    v.addEventListener("error", () => end("error:" + (v.error && v.error.code)));
    v.addEventListener("loadedmetadata", () => {                             // praezise am Videoende beenden
      if (v.duration && isFinite(v.duration)) setTimeout(() => end("dur"), v.duration * 1000 + 250);
    });
    skip.addEventListener("click", e => { e.stopPropagation(); end("skip"); });
    // Tippen aufs Video: Ton dazuschalten (Browser erlaubt das nur per Geste). Nicht abbrechen.
    sp.addEventListener("click", () => {
      if (v.muted && !Snd.muted) { v.muted = false; const q = v.play && v.play(); if (q && q.catch) q.catch(() => {}); snd.classList.add("gone"); }
    });
    // Erst MIT Ton versuchen; blockt der Browser (kein Nutzer-Gest beim ersten Start), stumm + Pille.
    const p = v.play();
    if (p && p.then) p.then(() => { snd.classList.add("gone"); })
      .catch(() => { v.muted = true; const q = v.play && v.play(); if (q && q.catch) q.catch(() => {}); });
    setTimeout(() => end("timeout"), 15000);                                 // ultimatives Sicherheitsnetz
  } catch (e) {}
})();

function playIntro() { if (!introVid || !introVid.play) return; const p = introVid.play(); if (p && p.catch) p.catch(() => {}); }
function backToMenu() {
  game = null; acting = false; handHidden = false; TUT.active = false;   // laufende Ablaeufe enden beim naechsten wait()
  Voice.stop(); clearActions();
  $("#table").classList.add("hidden"); $("#menu").classList.remove("hidden");
  if (document.body && document.body.classList) document.body.classList.remove("playing");
  // Defensive Aufraeumung: keine FX-/Coach-Reste ueber dem Menue stehen lassen.
  document.querySelectorAll(".confetti,.coach,.coachring,.coachhand").forEach(n => n.remove());
  Coach.clear();
  applyProgression();   // Freischaltungen im Menue aktualisieren
  if (typeof window !== "undefined" && window.kbUpdateWaiting) { location.reload(); return; }   // neue Version erst jetzt laden
  playIntro();
}
// Mitten im Spiel nicht versehentlich alles verlieren -> kurze Rueckfrage.
// Eigenes Element statt #overlay: Was darunter offen ist (Einkommen, Weitergabe), bleibt erhalten.
$("#menuBtn").addEventListener("click", () => {
  const inGame = game && game.phase !== "gameover" && document.body.classList.contains("playing");
  if (leaveGate || (game && game.phase === "gameover" && !resultShown)) return;   // Ergebnis kommt gleich -> Sieg nicht verschlucken
  if (!inGame) { backToMenu(); hideOverlay(); return; }
  Snd.click();
  let open; leaveGate = new Promise(r => { open = r; });
  const d = document.createElement("div"); d.id = "leaveDlg"; d.className = "modal";
  d.innerHTML = `<div class="modal-box"><h2>Spiel verlassen?</h2><p>Die laufende Partie geht verloren.</p>${sayBtn("Spiel verlassen? Dann ist die Partie weg. Grün heisst weiterspielen.")}
    <div class="incpick">
      <button class="pbtn pagain pbig-btn" id="mbStay" aria-label="Weiterspielen"><span class="picon"><svg viewBox="0 0 24 24" class="psvg" aria-hidden="true"><path d="M7 4l13 8-13 8z" fill="#fff"/></svg></span></button>
      <button class="pbtn phome pbig-btn" id="mbLeave" aria-label="Zum Menü"><span class="picon">${ICON.home}</span></button>
    </div></div>`;
  document.body.appendChild(d);
  const close = () => { Snd.click(); d.remove(); leaveGate = null; open(); };
  $("#mbStay").onclick = close;
  $("#mbLeave").onclick = () => { backToMenu(); hideOverlay(); close(); };
});

// Repraesentative Maschine + Anzeigename je Welt (fuer die Welten-Wahl).
const WORLD_META = {
  KOSMOS:  { name: "Kosmos",  img: "cards/KOS-6_Galaxie-Riese.webp" },
  BAU:     { name: "Bau",     img: "cards/BAU-6_Riesen-Kran.webp" },
  TECHNIK: { name: "Technik", img: "cards/TEC-6_Boss-Roboter.webp" },
  TRUCKS:  { name: "Trucks",  img: "cards/TRK-5_Monster-Truck.webp" },
};
const WORLD_ORDER = ["BAU", "KOSMOS", "TECHNIK", "TRUCKS"];

function startGame() {
  const hot = cfg.mode === "hot";
  if (cfg.modules === 3) {                              // Modul 3: erst 2 Welten waehlen
    if (Store.get("kb_world_seen")) { pickWorlds(hot); return; }
    showPanels(WORLD_PANELS, () => { Store.set("kb_world_seen", "1"); pickWorlds(hot); });   // einmal erklaeren, wenn es neu ist
    return;
  }
  launchGame(hot, cfg.modules, false, null);
}

function launchGame(hot, modules, worldPowers, worlds) {
  game = new Game({
    modules, target: cfg.target,
    deckDoubled: true, boosters: modules >= 2 ? 4 : 2, tows: 2,
    worldPowers, worlds,
    names: hot ? ["Spieler 1", "Spieler 2"] : ["Du", "Computer"],
    ai: hot ? [false, false] : [false, true],
    aiLevel: aiLevelNow(),
  });
  $("#menu").classList.add("hidden"); hideOverlay();
  $("#table").classList.remove("hidden");
  if (document.body && document.body.classList) document.body.classList.add("playing");
  if (introVid && introVid.pause) introVid.pause();     // im Spiel kein bewegter Hintergrund
  FX.start();
  ["oppDeck", "meDeck"].forEach(id => { if (!$("#" + id)) { const d = document.createElement("div"); d.id = id; d.className = "deckpile"; $("#battle").appendChild(d); } });
  persp = 0; holder = -1; lastResult = ""; resultShown = false;
  refreshGlossy();   // freigeschaltete Glanzkarten sollen im Spiel schimmern
  advance();
}

const isHot = () => !!game && game.players.every(p => !p.isAI);   // zwei Menschen an einem Geraet
let resultShown = false;  // Ergebnis-Bildschirm dieser Partie schon verbucht?
let holder = -1;          // wer das Geraet gerade in der Hand hat (-1: beide schauen zu)
let handHidden = false;   // beim Aufdecken schauen beide zu -> Handkarten verdeckt zeigen

const randomTwoWorlds = () => { const a = WORLD_ORDER.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a.slice(0, 2); };

// Modul 3: Welten-Wahl (2 von 4) als grosser Bild-Screen. Hotseat: beide waehlen; gegen Computer waehlt dieser zufaellig.
function pickWorlds(hot) {
  const pickFor = (who, cb) => {
    const chosen = []; let spoken = false;
    const render = () => {
      const cards = WORLD_ORDER.map(w => {
        const m = WORLD_META[w], on = chosen.includes(w), pw = WORLD_POWERS[w];
        return `<button class="worldpick${on ? " on" : ""}" data-w="${w}" style="--wc:${WORLD_COLORS[w]}">
          <span class="wimg" style="background-image:url('${m.img}')"></span>
          <b class="wname">${m.name}</b>
          <span class="wpow"><i>${pw.label}</i>${pw.text}</span>
        </button>`;
      }).join("");
      showOverlay(`<div class="worldpicker">
        <h2>${who}: Wähle 2 Welten</h2>
        <div class="worldgrid">${cards}</div>
        <button id="wpGo" class="big"${chosen.length === 2 ? "" : " disabled"}>Weiter</button>
        <p class="hint">Jede Welt hat ihre eigene Spezialkraft. Such dir deine zwei Lieblingswelten aus.</p>
      </div>`);
      if (!spoken) { spoken = true; Voice.say(`${who === "Du" ? "" : who + ". "}Wähle zwei Welten.`); }
      ovi.querySelectorAll(".worldpick").forEach(b => b.addEventListener("click", () => {
        const w = b.dataset.w, i = chosen.indexOf(w);
        if (i >= 0) chosen.splice(i, 1); else if (chosen.length < 2) chosen.push(w);
        Snd.click(); render();
      }));
      const go = $("#wpGo"); if (go && !go.disabled) go.addEventListener("click", () => { Snd.click(); cb(chosen.slice()); });
    };
    render();
  };
  pickFor(hot ? "Spieler 1" : "Du", w0 => {
    if (hot) pickFor("Spieler 2", w1 => launchGame(hot, 2, true, [w0, w1]));
    else launchGame(hot, 2, true, [w0, randomTwoWorlds()]);
  });
}

function deckStack(n) {
  return `<div class="dcard" style="background-image:url('${CARD_BACK}')"></div><b>${n}</b>`;
}

// ---------- Overlay-Helfer ----------
const ov = $("#overlay"), ovi = $("#overlay-inner");
function showOverlay(html) { ovi.innerHTML = html; ov.classList.remove("hidden"); }
function hideOverlay() { ov.classList.add("hidden"); }

// ---------- Rendering ----------
function cardEl(card, { back = false, small = false } = {}) {
  const d = document.createElement("div");
  d.className = "card" + (back ? " back" : "");
  d.style.backgroundImage = `url("${back ? CARD_BACK : card.img}")`;
  // Freigeschaltete Glanzkarte -> Holo-Foil-Schicht drüberlegen (auch im Spiel).
  if (!back && card && card.id && glossyIds.has(card.id)) {
    d.classList.add("glossy");
    // Nur der Regenbogen-Holo, KEIN weisser Sheen-Streifen auf der Spielfläche (stört).
    const f = document.createElement("div"); f.className = "foil";
    d.appendChild(f);
  }
  // Kosten-Quadrate entfernt: das Karten-Artwork zeigt die Kanister-Kosten bereits.
  return d;
}

// Anzeige beruecksichtigt die bereits getroffene (aber erst beim Aufdecken verrechnete) Wahl:
// bezahlter Treibstoff/Batterie verschwindet sofort aus dem Zaehler, die gespielte Karte
// verlaesst die Hand. Nur fuer die eigene Seite — beim Gegner wuerde das die Wahl verraten.
function pendPlayUid(p) { const t = p.pending && p.pending.type; return (t === "build" || t === "booster" || t === "tow") ? p.pending.uid : null; }
// Kleine Welt-Punkte neben dem Namen (nur Modul 3): zeigt, welche 2 Weltkraefte dieser Spieler hat.
function worldBadges(p) {
  if (!game.opts.worldPowers) return "";
  const ws = (game.opts.worlds || [])[p.idx] || [];
  return ' ' + ws.map(w => `<i class="wdot" title="${(WORLD_POWERS[w] || {}).label || w}" style="background:${WORLD_COLORS[w] || "#888"}"></i>`).join("");
}
function dispFuel(p) { if (p.pending && p.pending.type === "build") { const c = game.handCard(p, p.pending.uid); if (c) return Math.max(0, p.fuel - c.cost); } return p.fuel; }
function dispBat(p) { return (p.pending && p.pending.type === "build" && p.pending.turbo && p.bat > 0) ? Math.max(0, p.bat - 1) : p.bat; }

// Modul 3: "power"-Events -> Gegner-Zaehler rot aufblitzen + Minus-Zahl schweben lassen.
function drainFx(ev) {
  if (!game || !game.opts.worldPowers) return;
  const powers = (ev || []).filter(e => e.t === "power");
  if (!powers.length) return;
  const sum = {};   // Opfer-Index -> {fuel, bat}
  for (const e of powers) {
    const pw = WORLD_POWERS[e.world] || {}, v = 1 - e.i;
    const s = sum[v] || (sum[v] = { fuel: 0, bat: 0 });
    s.fuel += pw.foeFuel || 0; s.bat += pw.foeBat || 0;
  }
  let any = false;
  for (const v in sum) {
    const s = sum[v], side = (+v === persp) ? "#meArea" : "#oppArea";
    const hit = (selc, amt) => {
      const el = $(side + " " + selc); if (!el || !amt) return;
      el.classList.add("drainhit"); setTimeout(() => { if (el.classList) el.classList.remove("drainhit"); }, 720);
      const r = el.getBoundingClientRect && el.getBoundingClientRect();
      if (r && typeof floatText === "function") floatText(r.left + r.width / 2, r.top + 4, "−" + amt, "#ff7a7a", true);
      any = true;
    };
    hit(".tank", s.fuel); hit(".batt", s.bat);
  }
  if (any && Snd.tick) Snd.tick();
}

function renderBoard() {
  const me = game.players[persp], op = game.players[1 - persp];
  // Info
  const meA = $("#meArea"), opA = $("#oppArea");
  meA.querySelector(".pname").innerHTML = me.name + worldBadges(me);
  // Die Welten des Gegners bleiben GEHEIM — sonst weiss man seine Kräfte im Voraus.
  opA.querySelector(".pname").innerHTML = op.name;
  for (const [area, p, isMe] of [[meA, me, true], [opA, op, false]]) {
    const f = isMe ? dispFuel(p) : p.fuel, b = isMe ? dispBat(p) : p.bat;
    area.querySelector(".tank").innerHTML = gauge("assets/kanister.png", f, TANK_MAX);
    area.querySelector(".batt").innerHTML = gauge("assets/batterie.png", b, BAT_MAX);
    area.querySelector(".crystals").innerHTML = gauge("assets/kristall.png", p.crystals, game.opts.target, true) + `<b>${p.crystals}/${game.opts.target}</b>`;
    area.querySelector(".batt").style.display = game.opts.modules >= 2 ? "" : "none";
  }

  const two = isHot();
  $(".opp-slot .slotlabel").textContent = two ? op.name : "Gegner";
  $(".me-slot .slotlabel").textContent = two ? me.name : "Du";

  // Gegnerhand (Rueckseiten)
  const oh = opA.querySelector(".opphand"); oh.innerHTML = "";
  for (let i = 0; i < op.hand.length; i++) oh.appendChild(cardEl(null, { back: true }));

  // Slots (stehende Maschinen)
  slotRenderPre($("#oppSlot"), op, true);   // Gegnerwahl verdeckt halten (kein Leak vor dem Aufdecken)
  slotRenderPre($("#meSlot"), me, false);
  if ($("#meDeck")) $("#meDeck").innerHTML = deckStack(me.deck.length);
  if ($("#oppDeck")) $("#oppDeck").innerHTML = deckStack(op.deck.length);

  // Meine Hand
  renderHand();
}

function gauge(icon, filled, total, gem) {
  let s = "";
  for (let i = 0; i < total; i++) s += `<i class="cell${i < filled ? " on" : ""}${gem ? " gem" : ""}"><img src="${icon}" alt=""></i>`;
  return s;
}

function pips(box, val, max, cls) {
  box.innerHTML = "";
  for (let i = 0; i < max; i++) {
    const s = document.createElement("span");
    if (i < val) s.className = cls;
    box.appendChild(s);
  }
}

// Vor dem Aufdecken: stehende Maschine offen, neu gespielte Karte verdeckt (Rueckseite).
// hideChoice=true (Gegnerseite): JEDE getroffene Wahl sieht gleich aus (verdeckte Karte) — auch "sparen".
// Sonst wuerde man vor dem eigenen Zug sehen, ob der Gegner baut oder spart (Info-Leak).
function slotRenderPre(el, p, hideChoice) {
  // Stehende Maschine, die weiterkaempft: immer offen sichtbar (oeffentlicher Spielstand).
  if (p.slot && (!p.pending || p.pending.type === "none")) { slotShow(el, p.slot, p.slotTurbo); return; }
  const t = p.pending && p.pending.type;
  if (hideChoice) {
    // Gegner hat (verdeckt) gewaehlt: bauen ODER sparen -> identische Rueckseite, kein Leak.
    if (p.pending) { el.innerHTML = ""; el.classList.remove("empty"); const c = cardEl(null, { back: true }); c.classList.add("pending"); el.appendChild(c); return; }
    slotShow(el, p.slot, p.slotTurbo); return;   // noch nicht gewaehlt (z. B. Hotseat)
  }
  if (t === "build" || t === "booster" || t === "tow") {
    el.innerHTML = ""; el.classList.remove("empty");
    const c = cardEl(null, { back: true }); c.classList.add("pending");
    el.appendChild(c); return;
  }
  slotShow(el, p.slot, p.slotTurbo);
}

// Kampf-Badges, beide OBEN LINKS neben der Kraftzahl: rotes Vollgas-+1 (Truck, ab Runde 1)
// und gruener Batterie-+2. Auf JEDER gezeigten Kampfkarte gebraucht: Aufdecken, Kampf, stehend.
function battleBadges(c, card, turbo) {
  if (!card || !card.kraft) return;
  const pw = game && game.opts.worldPowers ? WORLD_POWERS[card.world] : null, buff = (pw && pw.selfKraft) || 0;
  const plus = buff + (turbo ? 2 : 0);
  if (!plus) return;
  const add = (cls, txt, title) => { const d = document.createElement("div"); d.className = cls; d.textContent = txt; d.title = title; c.appendChild(d); };
  add("kraftnow", card.kraft + plus, `Kraft jetzt: ${card.kraft + plus}`);   // liegt genau auf der gedruckten Kraftzahl
  if (buff) add("buffbadge", "+" + buff, pw.label);
  if (turbo) add("turbobadge" + (buff ? " stacked" : ""), "+2", "Batterie: +2 in diesem Kampf");
}

function slotShow(el, card, turbo) {
  el.innerHTML = ""; el.classList.toggle("empty", !card);
  if (card) {
    const c = cardEl(card); c.classList.add("idle");
    battleBadges(c, card, turbo);
    el.appendChild(c);
  }
}

let selUid = null;
let lastHandSet = new Set();
let lastHandOwner = -1;
// Ergebnis der zuletzt aufgelösten Runde -> wird oben im nächsten Einkommens-Overlay
// nochmal gezeigt, damit es nie sofort vom Modal überdeckt wird.
let lastResult = "";
function summarizeResult(ev) {
  const score = ev.find(e => e.t === "score");
  const clash = ev.find(e => e.t === "clash");
  const towed = ev.find(e => e.t === "towed");
  if (score) { const nm = game.players[score.i].name; return `${nm} ${nm === "Du" ? "kommst" : "kommt"} durch — +1 ⬦`; }
  if (clash) {
    if (clash.winner === -1) return `Gleichstand ${clash.ea} : ${clash.eb} — beide in die Garage`;
    const nm = game.players[clash.winner].name;
    return `${nm} ${nm === "Du" ? "gewinnst" : "gewinnt"} den Kampf ${clash.ea} : ${clash.eb}`;
  }
  if (towed) return "🚛 Maschine abgeschleppt";
  return "";
}

// Tippen -> Aktionsmenue; Ziehen auf den eigenen Bauplatz -> direkt bauen/ausspielen.
function attachPlay(el, card) {
  let sx = 0, sy = 0, moved = false, dragging = false, ghost = null;
  const slot = () => $("#meSlot");
  const overSlot = ev => { const r = slot().getBoundingClientRect(); return ev.clientX > r.left && ev.clientX < r.right && ev.clientY > r.top && ev.clientY < r.bottom; };
  const onMove = ev => {
    if (!dragging && Math.hypot(ev.clientX - sx, ev.clientY - sy) > 8) {
      dragging = true; moved = true;
      ghost = el.cloneNode(true); ghost.classList.add("dragghost"); ghost.classList.remove("sel");
      document.body.appendChild(ghost); el.style.opacity = ".25";
    }
    if (dragging) { ghost.style.left = ev.clientX + "px"; ghost.style.top = ev.clientY + "px"; slot().classList.toggle("drop", overSlot(ev)); }
  };
  const off = () => { document.removeEventListener("pointermove", onMove); document.removeEventListener("pointerup", onUp); document.removeEventListener("pointercancel", onUp); };
  const onUp = ev => {
    off();
    if (ghost) ghost.remove(); el.style.opacity = ""; slot().classList.remove("drop");
    if (ev.type === "pointercancel" || !game || leaveGate) return;   // System hat die Geste abgebrochen: Karte bleibt auf der Hand
    if (dragging && overSlot(ev)) {
      if (card.kraft) doCommit({ type: "build", uid: card.uid, turbo: false });
      else if (card.kind === "booster") doCommit({ type: "booster", uid: card.uid });
      else { selUid = card.uid; renderHand(); showActions(card); }     // Abschlepper: Menue (modal)
    } else if (!moved) { Snd.click(); selUid = card.uid; renderHand(); showActions(card); }
  };
  el.addEventListener("pointerdown", ev => {
    ev.preventDefault(); sx = ev.clientX; sy = ev.clientY; moved = false; dragging = false;
    document.addEventListener("pointermove", onMove); document.addEventListener("pointerup", onUp); document.addEventListener("pointercancel", onUp);
  });
}

function renderHand() {
  const me = game.players[persp];
  const row = $("#meArea .mehand"); row.innerHTML = ""; row.classList.add("hand");
  if (handHidden) { for (let i = 0; i < me.hand.length; i++) row.appendChild(cardEl(null, { back: true })); lastHandOwner = -1; return; }
  const canAct = acting && game.needsCommit(persp) && !game.needsIncome(persp);
  const affordableBuild = canAct && !me.slot;
  const hideUid = pendPlayUid(me);                 // schon gespielte Karte nicht mehr in der Hand zeigen
  const cards = me.hand.filter(c => c.uid !== hideUid);
  const n = cards.length, mid = (n - 1) / 2;
  const curSet = new Set(cards.map(c => c.uid));   // Deal-Animation nur fuer wirklich neue Karten (nicht beim Ablegen)
  const sameOwner = lastHandOwner === persp;
  cards.forEach((card, idx) => {
    const wrap = document.createElement("div"); wrap.className = "handcard";
    const rot = (idx - mid) * 3.4, lift = Math.abs(idx - mid) * 7;
    wrap.style.setProperty("--rot", rot + "deg");
    wrap.style.transform = `rotate(${rot}deg) translateY(${lift}px)`;
    if (selUid === card.uid) wrap.style.zIndex = "12";
    const el = cardEl(card);
    el.dataset.uid = card.uid;                 // damit die Karte beim Legen wiedergefunden wird
    if (!sameOwner || !lastHandSet.has(card.uid)) { el.classList.add("deal"); el.style.setProperty("--i", idx); }
    const playableMachine = card.kraft && card.cost <= me.fuel && affordableBuild;
    const playableSpecial = (card.kind === "booster" || card.kind === "tow") && affordableBuild;
    if (canAct && (playableMachine || playableSpecial)) {
      el.classList.toggle("sel", selUid === card.uid);
      wrap.classList.add("play");
      attachPlay(el, card);
    } else if (canAct) {
      el.classList.add("dis");
      // Nicht spielbar? Beim Tippen den Grund zeigen, statt tot zu wirken (vergebend + lehrt die Ökonomie).
      el.addEventListener("click", () => {
        Snd.click();
        let why;
        if (me.slot) why = "Dein Bauplatz ist besetzt — die Maschine kämpft weiter.";
        else if (card.kraft && card.cost > me.fuel) why = `Noch ${card.cost - me.fuel} ⛽ sammeln — dann kannst du sie bauen.`;
        else why = "Diese Karte geht gerade nicht.";
        flash(why); Voice.say(why.replace("⛽", "Kanister"));
      });
    }
    wrap.appendChild(el); row.appendChild(wrap);
  });
  // Damit die Hand (auch mit 4 Karten) immer passt: bei Bedarf ueberlappen (gemessen, nicht geschaetzt).
  const cw = n > 1 && row.children[0] ? row.children[0].offsetWidth : 0, avail = (row.clientWidth || 0) - 20;
  const over = cw && avail > 0 ? Math.ceil((n * cw + (n - 1) * 8 - avail) / (n - 1)) : 0;
  if (over > 0) [...row.children].forEach((w, i) => { if (i) w.style.marginLeft = -over + "px"; });
  // Leerer Bauplatz markieren, solange der Spieler bauen darf.
  const ms = $("#meSlot"); if (ms) ms.classList.toggle("buildable", affordableBuild);
  lastHandSet = curSet; lastHandOwner = persp;
}

// ---------- Aktionsleiste ----------
function clearActions() { $("#actionbar").innerHTML = ""; }
function addBtn(label, fn, ghost) {
  const b = document.createElement("button"); b.textContent = label; if (ghost) b.className = "ghost";
  b.addEventListener("click", fn); $("#actionbar").appendChild(b); return b;
}

// Piktogramme im Artwork-Stil (kraeftig, dicke runde Formen) — die Zielgruppe kann noch nicht lesen.
// LLM-generierte Artwork-Icons (flach, dicke Konturen, wie die Karten) — freigestellt.
const ICON = {
  build:  `<img class="psvg" src="assets/icons/build.png" alt="">`,
  turbo:  `<img class="psvg" src="assets/icons/turbo.png" alt="">`,
  // Sparschwein mit Kanister: unterscheidet "Sparen" klar von "Kanister nehmen"
  save:   `<svg class="psvg" viewBox="0 0 64 64" aria-hidden="true"><g stroke="#20160a" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round"><path d="M9 33c-4 0-5-4-3-6" fill="none"/><path d="M18 46v9h8v-6h13v6h8V45z" fill="#e97f9d"/><ellipse cx="31" cy="36" rx="22" ry="16" fill="#ff9db8"/><path d="M39 23l9-7 1 12z" fill="#e97f9d"/><rect x="48" y="31" width="10" height="11" rx="5" fill="#ffc2d2"/><path d="M52 35v3M55 35v3" fill="none"/><path d="M23 22h14" stroke-width="4"/></g><circle cx="43" cy="31" r="2.4" fill="#20160a"/><g stroke="#20160a" stroke-width="2"><rect x="24" y="5" width="12" height="14" rx="2.5" fill="#ffc21f"/><path d="M27 9l6 6M33 9l-6 6" stroke="#b9761a"/></g></svg>`,
  repair: `<img class="psvg" src="assets/icons/repair.png" alt="">`,
  tow:    `<img class="psvg" src="assets/icons/tow.png" alt="">`,
  back:   `<img class="psvg" src="assets/icons/back.png" alt="">`,
  again:  `<img class="psvg" src="assets/icons/replay.png" alt="">`,
  home:   `<img class="psvg" src="assets/icons/home.png" alt="">`,
  sound:  `<img class="psvg" src="assets/icons/sound.png" alt="">`,
  // kleines "+"-Abzeichen fuer Booster/Nachschub (bleibt Vektor)
  plus: `<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="12" r="11" fill="#39c26a" stroke="#0f2e1c" stroke-width="1.6"/><path d="M12 6v12M6 12h12" stroke="#fff" stroke-width="3.2" stroke-linecap="round"/></svg>`
};
function costPips(icon, n) { let s = ""; for (let i = 0; i < Math.min(n, 6); i++) s += `<img class="cpip" src="${icon}" alt="">`; return s; }
function resImg(icon) { return `<img class="pbig" src="${icon}" alt="">`; }
// Grosser, selbsterklaerender Piktogramm-Button (kein sichtbarer Text; Titel/aria fuer Vorleser & Screenreader).
function iconBtn(opts) {
  const b = document.createElement("button");
  b.className = "pbtn" + (opts.cls ? " " + opts.cls : "") + (opts.ghost ? " pghost" : "") + (opts.disabled ? " pdisabled" : "");
  b.title = opts.title; b.setAttribute("aria-label", opts.title);
  b.innerHTML = `<span class="picon">${opts.icon}${opts.badge ? `<span class="pbadge">${opts.badge}</span>` : ""}</span>`
    + (opts.cost ? `<span class="pcost">${opts.cost}</span>` : "");
  if (opts.disabled) { b.disabled = true; }
  else b.addEventListener("click", opts.fn);
  $("#actionbar").appendChild(b); return b;
}

function showActions(card) {
  const me = game.players[persp];
  clearActions();
  if (card.kraft) {
    // Kosten stehen bereits auf der Karte (Kanister-Pips) -> Button zeigt nur die Maschine.
    iconBtn({ cls: "pbuild", title: `Bauen (kostet ${card.cost} Kanister)`, icon: ICON.build,
      fn: () => doCommit({ type: "build", uid: card.uid, turbo: false }) });
    if (game.opts.modules >= 2 && me.bat > 0) {
      const tb = iconBtn({ cls: "pturbo", title: `Bauen mit Turbo — Batterie einsetzen, Kraft ${card.kraft} → ${card.kraft + 2}`, icon: ICON.turbo,
        cost: costPips("assets/batterie.png", 1),
        fn: () => doCommit({ type: "build", uid: card.uid, turbo: true }) });
      // Resultwert sichtbar: eine Zahl sagt dem Kind sofort, was Turbo bringt.
      const chip = document.createElement("span"); chip.className = "presult";
      chip.innerHTML = `${card.kraft}<span class="arr">→</span>${card.kraft + 2}`;
      tb.appendChild(chip);
    }
  } else if (card.kind === "booster") {
    const img = card.gives === "bat" ? "assets/batterie.png" : "assets/kanister.png";
    iconBtn({ cls: card.gives === "bat" ? "pgainb" : "pgain", title: `Ausspielen: +1 ${card.gives === "bat" ? "Batterie" : "Kanister"}`,
      icon: resImg(img), badge: ICON.plus, fn: () => doCommit({ type: "booster", uid: card.uid }) });
  } else if (card.kind === "tow") {
    // Abschleppen ist die Hauptfunktion -> immer zeigen; ohne Gegner-Maschine ausgegraut.
    const hasTarget = !!game.players[1 - persp].slot;
    iconBtn({ cls: "ptow", disabled: !hasTarget, icon: ICON.tow,
      title: hasTarget ? "Gegner-Maschine abschleppen" : "Abschleppen — gerade keine Gegner-Maschine da",
      fn: () => doCommit({ type: "tow", uid: card.uid, mode: "tow" }) });
    iconBtn({ cls: "pgain", title: "Nachschub: +1 Kanister", icon: resImg("assets/kanister.png"), badge: ICON.plus,
      fn: () => doCommit({ type: "tow", uid: card.uid, mode: "plus", plusType: "fuel" }) });
    if (game.opts.modules >= 2)
      iconBtn({ cls: "pgainb", title: "Nachschub: +1 Batterie", icon: resImg("assets/batterie.png"), badge: ICON.plus,
        fn: () => doCommit({ type: "tow", uid: card.uid, mode: "plus", plusType: "bat" }) });
  }
  iconBtn({ cls: "pback", ghost: true, title: "Zurück", icon: ICON.back,
    fn: () => { selUid = null; renderHand(); baseActions(); } });
  if (TUT.active) TUT.onActions();
}

function baseActions() {
  const me = game.players[persp];
  clearActions();
  if (TUT.active) { TUT.hintCard(); return; }   // Uebungsrunde: nur die eine Karte, kein Sparen
  if (game.opts.modules >= 2 && me.bat >= 2 && me.garage.some(c => c.kraft))
    iconBtn({ cls: "prepair", title: "Reparieren — Maschine zurückholen (kostet 2 Batterien)", icon: ICON.repair,
      cost: costPips("assets/batterie.png", 2), fn: () => { Snd.click(); showRepairPick(); } });
  iconBtn({ cls: "psave", ghost: true, title: "Sparen — nichts bauen, Treibstoff behalten und weiter sammeln",
    icon: ICON.save, fn: () => doCommit({ type: "pass" }) });
}

// Reparieren: Regel sagt "eine beliebige Maschine aus der Garage" -> Spieler waehlt.
function showRepairPick() {
  const me = game.players[persp];
  const machines = me.garage.filter(c => c.kraft);
  if (!machines.length) return;
  const cards = machines
    .map(c => `<div class="repcard" data-uid="${c.uid}" title="${c.name}" style="background-image:url('${c.img}')"></div>`)
    .join("");
  showOverlay(`<h2>Reparieren</h2><p>Welche Maschine holst du zurück?</p>
    <div class="repgrid">${cards}</div>
    <div class="incpick" style="margin-top:14px"><button class="pbtn pback pghost pbig-btn" id="repCancel" title="Zurück" aria-label="Zurück"><span class="picon">${ICON.back}</span></button></div>`);
  $$("#overlay .repcard").forEach(el => el.addEventListener("click", () => {
    hideOverlay(); doCommit({ type: "repair", uid: +el.dataset.uid });
  }));
  $("#repCancel").onclick = () => { Snd.click(); hideOverlay(); baseActions(); };
}

// ---------- Ablauf ----------
let acting = false;

async function advance() {
  if (!game) return;
  hideOverlay(); clearActions(); selUid = null;
  if (game.phase === "gameover") return winScreen();

  // Naechster Mensch, der noch handeln muss?
  const human = game.players.find(p => !p.isAI && (game.needsIncome(p.idx) || game.needsCommit(p.idx)));
  if (!human) return revealAndResolve();       // alle bereit (KI hat schon committed)

  persp = human.idx;
  if (isHot()) {
    // Maschine kaempft weiter und nichts zu waehlen -> kein unnoetiges Weitergeben
    if (!game.needsIncome(human.idx)) {
      const acts = game.legalActions(human.idx);
      if (acts.length === 1 && acts[0].type === "none") { game.commit(human.idx, acts[0]); return advance(); }
    }
    if (holder !== human.idx) {
      // Geraet weitergeben, bevor Handkarten sichtbar werden -- auch zu Beginn jeder Runde
      acting = false; renderBoardHidden();
      const res = lastResult ? `<div class="incresult">${lastResult}</div>` : "";
      showOverlay(`${res}<div class="pass-emoji">🔄</div><h2>${human.name} ist dran</h2>
        <p>Gib das Gerät an ${human.name}. Dann tippen.</p>${sayBtn(`${human.name} ist dran. Gib das Gerät weiter.`)}
        <button class="big" id="goBtn">Bereit</button>`);
      Voice.say(`${human.name} ist dran. Gib das Gerät weiter.`);
      $("#goBtn").onclick = () => { Snd.click(); holder = human.idx; startHumanTurn(human); };
      return;
    }
  }
  startHumanTurn(human);
}

function renderBoardHidden() {
  // Tisch neutral (fuer Weitergabe): nichts Verraeterisches
  $("#meArea .mehand").innerHTML = "";
  $("#oppArea .opphand").innerHTML = "";
}

function startHumanTurn(human) {
  hideOverlay(); acting = true; handHidden = false; persp = human.idx;
  renderBoard();
  if (game.needsIncome(human.idx)) return promptIncome(human);
  promptCommit(human);
}

function promptIncome(human) {
  const g = game;
  clearActions();
  const m2 = game.opts.modules >= 2;
  // Symbole zum Abzaehlen statt Zahlen (Zielgruppe kann noch nicht lesen)
  const stat = `<div class="incstat">
      <span title="Treibstoff">${gauge("assets/kanister.png", human.fuel, TANK_MAX)}</span>
      ${m2 ? `<span title="Batterie">${gauge("assets/batterie.png", human.bat, BAT_MAX)}</span>` : ""}
      <span title="Kristalle">${gauge("assets/kristall.png", human.crystals, game.opts.target, true)}</span>
    </div>`;
  const resBanner = (lastResult && game.round > 1) ? `<div class="incresult">${lastResult}</div>` : "";
  lastResult = "";
  showOverlay(`${resBanner}<h2>Nimm eins!</h2><p>Das hast du schon:</p>${stat}
    <div class="incpick incpick-lbl">
      <div class="incopt"><button class="pbtn pincome pfuel" id="inFuel" title="Treibstoff nehmen" aria-label="Treibstoff nehmen"><img class="pbig xl" src="assets/kanister.png" alt=""></button><div class="pcap"><b>Treibstoff</b><span>Maschinen bauen</span></div></div>
      ${m2 ? `<div class="incopt"><button class="pbtn pincome pbat" id="inBat" title="Batterie nehmen" aria-label="Batterie nehmen"><img class="pbig xl" src="assets/batterie.png" alt=""></button><div class="pcap"><b>Batterie</b><span>+2 Kraft beim Bauen</span></div></div>` : ""}
    </div>`);
  if (game.round <= 2) Voice.say(m2 ? "Nimm eins: Treibstoff zum Bauen, oder eine Batterie für mehr Kraft." : "Nimm Treibstoff zum Bauen.");
  const pick = async k => {
    Voice.stop();
    game.setIncome(human.idx, k); hideOverlay();
    renderBoard();            // die Ressource ist schon da -> Anzeige zeigt sie
    const sel = k === "bat" ? "#meArea .batt" : "#meArea .tank";
    // das ankommende Symbol laesst die neu gefuellte Zelle deutlich aufpoppen
    flyToken(k === "bat" ? "assets/batterie.png" : "assets/kanister.png", sel, centerOf("#centerMsg"));
    if (!await wait(760, g)) return;
    promptCommit(human);
  };
  $("#inFuel").onclick = () => pick("fuel");
  if ($("#inBat")) $("#inBat").onclick = () => pick("bat");
}

function promptCommit(human) {
  renderBoard();
  const acts = game.legalActions(human.idx);
  if (acts.length === 1 && acts[0].type === "none") {   // Maschine kaempft weiter -> keine Wahl
    flash(`${human.name}: deine Maschine kämpft weiter`);
    const g = game; game.commit(human.idx, acts[0]); wait(1300, g).then(ok => { if (ok) advance(); }); return;
  }
  baseActions();
  const kannBauen = acts.some(a => ["build", "booster", "tow", "repair"].includes(a.type));
  const hint = document.createElement("div"); hint.className = "acthint";
  hint.textContent = kannBauen
    ? "Tippe eine helle Karte an. Oder spare mit dem Schwein."
    : "Noch zu wenig Treibstoff. Tippe auf das Sparschwein.";
  if (game.round <= 2) Voice.say(hint.textContent);
  $("#actionbar").appendChild(hint);
  // Strategie-Nudge in den ersten Runden (Playtester wünschte sich Beispiele/Strategien)
  if (game.round <= 2) {
    const tip = document.createElement("div"); tip.className = "acthint acttip";
    tip.textContent = "💡 Grössere Zahl gewinnt den Kampf. Spare Treibstoff für starke Maschinen (5–6); eine Batterie gibt +2, wenn du mit Turbo baust.";
    $("#actionbar").appendChild(tip);
  }
  sideInfo(`Runde ${game.round}\n${human.name}${human.name === "Du" ? " bist" : " ist"} dran`);
}

async function doCommit(action) {
  if (!acting || !game || leaveGate) return;
  const g = game;
  acting = false; Voice.stop();
  if (TUT.active) Coach.clear();
  clearActions(); selUid = null;
  const card = action.uid != null ? game.handCard(game.players[persp], action.uid) : null;
  if (card) {
    await flyCardToSlot(card);          // ~1 s: Karte schwebt auf den Bauplatz
    if (game !== g) return;
    Snd.place();                        // Ton beim Aufsetzen, nicht beim Klick
  } else if (action.type === "repair") Snd.place();
  else Snd.click();
  if (!await wait(0, g)) return;
  game.commit(persp, action);
  renderBoard();                        // Bezahlung sofort sichtbar: Kanister/Batterie runter, Karte aus der Hand
  advance();
}

function flash(msg) { const el = $("#centerMsg"); if (!el) return; el.textContent = msg; el.classList.remove("pop"); void el.offsetWidth; el.classList.add("pop"); }
// Ruhige Info (Runde/Zug) in die freie Fläche links — nicht mittig zwischen den Karten.
function sideInfo(msg) { const el = $("#sideInfo"); if (el) el.textContent = msg || ""; }

function pulseCrystals(i) {
  const area = (i === persp) ? $("#meArea") : $("#oppArea");
  const c = area && area.querySelector(".crystals"); if (!c) return;
  c.classList.remove("pulse"); void c.offsetWidth; c.classList.add("pulse");
}
// Kristall-Zaehler SOFORT auf den neuen Stand bringen (Symbol auffuellen, nicht nur animieren) — Playtester-Wunsch
function fillCrystalNow(i) {
  const area = (i === persp) ? $("#meArea") : $("#oppArea");
  const c = area && area.querySelector(".crystals"); if (!c) return;
  const p = game.players[i];
  c.innerHTML = gauge("assets/kristall.png", p.crystals, game.opts.target, true) + `<b>${p.crystals}/${game.opts.target}</b>`;
}

// ---------- Aufdecken & Kampf ----------
async function revealAndResolve() {
  const g = game;
  acting = false; persp = 0; holder = -1; handHidden = isHot();   // ab jetzt schauen beide zu
  sideInfo("");   // Runden-Info ausblenden, jetzt übernimmt die zentrale Aufdeck-/Kampf-Meldung
  const _ms = $("#meSlot"); if (_ms) _ms.classList.remove("buildable");
  renderBoard();
  if (!await wait(500, g)) return;   // kurzer Atemzug, bevor der Countdown startet (Zielgruppe: langsamer)
  const A = game.players[0], B = game.players[1];
  const pre = [A.slot, B.slot];
  const disp = i => {
    const p = game.players[i], a = p.pending || { type: "pass" };
    if (a.type === "build") return { card: game.handCard(p, a.uid), turbo: a.turbo && p.bat > 0 };
    if (p.slot) return { card: p.slot, turbo: p.slotTurbo };
    if (a.type === "tow") {
      // +1-Modus: das GEWÄHLTE Item (Kanister/Batterie) leuchtend zeigen — kein Emoji. Abschlepp-Modus: kein Badge (Effekt ist animiert).
      if (a.mode === "plus") return { card: game.handCard(p, a.uid), itemImg: a.plusType === "bat" ? "assets/batterie.png" : "assets/kanister.png", label: "Nachschub" };
      return { card: game.handCard(p, a.uid), label: "Abschlepper" };
    }
    if (a.type === "booster") return { card: game.handCard(p, a.uid), label: "Booster" };   // kein Emoji nötig
    if (a.type === "repair") return { label: "🔧", word: "Reparieren" };
    return { label: ICON.save, word: "Sparen" };
  };
  // 3 – 2 – 1 – Aufdecken (Gefuehl von "gleichzeitig")
  for (const n of ["3", "2", "1"]) { flash(n); Snd.tick(); if (!await wait(680, g)) return; }
  Snd.reveal();
  showSlotReveal($("#meSlot"), disp(0));
  showSlotReveal($("#oppSlot"), disp(1));
  flash("Aufdecken!");
  if (!await wait(1100, g)) return;

  // --- Kampfsequenz (~2 s): nur wenn wirklich zwei Maschinen aufeinandertreffen ---
  const d0 = disp(0), d1 = disp(1);
  const fight = !!(d0.card && d0.card.kraft && d1.card && d1.card.kraft);
  if (fight) {
    flash("Kampf!");
    const meP = centerOf("#meSlot"), opP = centerOf("#oppSlot");
    const mc = $("#meSlot .card"), oc = $("#oppSlot .card");
    if (mc) mc.classList.add("fight");
    if (oc) oc.classList.add("fight");
    worldFx(d0.card, meP); worldFx(d1.card, opP);
    shake(0.45);
    if (!await wait(700, g)) return;
    worldFx(d0.card, meP, true); worldFx(d1.card, opP, true);   // zweite, staerkere Welle
    shake(0.7);
    if (!await wait(700, g)) return;
    if (mc) mc.classList.remove("fight");     // vor win/lose entfernen, sonst ueberschreibt es die Animation
    if (oc) oc.classList.remove("fight");
  }

  const ev = game.resolve();     // mutiert Zustand; danach lesen wir die Events
  // Kampf-Animation
  const clash = ev.find(e => e.t === "clash");
  const score = ev.find(e => e.t === "score");
  const towed = ev.find(e => e.t === "towed");
  const mid = centerOf("#centerMsg");
  if (towed) { flash("🚛 abgeschleppt!"); Snd.place(); FX.burst(centerOf("#oppSlot").x, centerOf("#oppSlot").y, "176,182,190", 20); }
  if (clash) {
    Snd.clash(); shake(clash.winner === -1 ? 1.3 : 1); flashScreen();
    FX.ring(mid.x, mid.y, "255,207,63");   // kurzer Aufprall-Blitz (Ring), KEIN Gold-Konfetti mehr
    if (fight) {
      // Beide Welten prallen zusammen — jede mit IHREM eigenen Effekt (Schutt/Sterne/Qualm/Blitze),
      // damit man die Welten sieht statt generischer Funken.
      worldFx(d0.card, mid, true); worldFx(d1.card, mid, true);
    } else {
      FX.burst(mid.x, mid.y, "255,180,60", 20, { spread: 11 });   // Fallback ohne Weltkampf
    }
    const meP = centerOf("#meSlot"), opP = centerOf("#oppSlot");
    if (Math.abs(meP.y - opP.y) < 40) { meP.x -= 88; opP.x -= 88; meP.y += 30; opP.y += 30; }   // Karten nebeneinander: Zahl auf die eigene Karte
    if (clash.winner === -1) {
      markSlot("#meSlot", "lose"); markSlot("#oppSlot", "lose"); FX.burst(mid.x, mid.y, "255,90,90", 30);
      floatText(meP.x + 88, meP.y, clash.ea, "#ffd479", true); floatText(opP.x + 88, opP.y, clash.eb, "#ffd479", true);
      flash(`Gleichstand ${clash.ea} : ${clash.eb} — beide in die Garage`);
    }
    else {
      const meWon = clash.winner === 0;
      markSlot(meWon ? "#meSlot" : "#oppSlot", "win");
      markSlot(meWon ? "#oppSlot" : "#meSlot", "lose");
      const lc = centerOf(meWon ? "#oppSlot" : "#meSlot"); FX.burst(lc.x, lc.y, "160,170,190", 30, { spread: 7 });
      floatText(meP.x + 88, meP.y, clash.ea, meWon ? "#7cfc9a" : "#ff8a8a", true);
      floatText(opP.x + 88, opP.y, clash.eb, meWon ? "#ff8a8a" : "#7cfc9a", true);
      const wn = meWon ? game.players[0].name : game.players[1].name;
      flash(`${clash.ea} : ${clash.eb} — ${wn} ${wn === "Du" ? "gewinnst" : "gewinnt"}`);
    }
  } else if (score) {
    // --- Durchkommen: die Maschine bricht durch die Luecke und holt den Kristall ---
    const meScored = score.i === 0;
    const sel = meScored ? "#meSlot" : "#oppSlot";
    const sc = centerOf(sel);
    const thruCard = meScored ? d0.card : d1.card;
    const el = $(sel + " .card");
    const scName = game.players[score.i].name, scKommt = scName === "Du" ? "kommst" : "kommt";
    flash(`${scName} ${scKommt} durch!`);
    if (el) el.classList.add("through");
    Snd.place();
    worldFx(thruCard, sc);                                  // Anfahren
    shake(0.5);
    if (!await wait(430, g)) return;
    const other = centerOf(meScored ? "#oppSlot" : "#meSlot");
    const gap = Math.abs(other.y - sc.y) < 40 ? other : { x: sc.x, y: sc.y + (meScored ? -175 : 175) };   // dort, wo der Gegner fehlt
    worldFx(thruCard, gap, true);                           // Durchbruch
    FX.ring(gap.x, gap.y, "87,208,232", 10);
    if (!await wait(380, g)) return;
    Snd.score();
    // Grosser Kristall poppt an der Luecke auf und wandert dann in den Zaehler
    bigCrystalPop(gap.x, gap.y, meScored ? "#meArea .crystals" : "#oppArea .crystals");
    floatText(sc.x + 96, sc.y, "+1", "#8cebff", true);
    flash(`${scName} ${scKommt} durch — ein Kristall!`);
    fillCrystalNow(score.i);   // Zaehler SOFORT auffuellen (nicht nur animieren) — Playtester-Wunsch
    pulseCrystals(score.i);
    if (!await wait(760, g)) return;
    if (el) el.classList.remove("through");
  } else if (!towed) {
    flash("Nichts passiert");
  }
  drainFx(ev);   // Modul 3: Brems-Effekte sichtbar machen (Gegner verliert Kanister/Batterie)
  lastResult = summarizeResult(ev);   // fürs nächste Einkommens-Overlay merken
  const win = ev.find(e => e.t === "win");
  if (!await wait(win ? 1900 : 2600, g)) return;   // Zahlen/Kristall stehen ~2,2 s -> Ergebnis nicht vorher wegnehmen
  if (TUT.active) { TUT.afterResolve(ev); return; }   // Tutorial fuehrt selbst weiter
  advance();
}

function showSlotReveal(el, d) {
  const back = el.querySelector(".card.back");   // liegt eine verdeckte Karte hier?
  const build = flip => {
    el.innerHTML = ""; el.classList.remove("empty");
    if (d.card) {
      const c = cardEl(d.card); c.classList.add("reveal"); if (flip) c.classList.add("flipin");
      battleBadges(c, d.card, d.turbo);   // rotes +1 (ab Runde 1) + Batterie-+2 auch beim Aufdecken/Kampf
      if (d.itemImg) { const s = document.createElement("div"); s.className = "itembadge"; s.style.backgroundImage = `url("${d.itemImg}")`; c.appendChild(s); }
      el.appendChild(c);
      const r = el.getBoundingClientRect(); FX.ring(r.left + r.width / 2, r.top + r.height / 2, "150,190,255", 16);
    } else {
      el.classList.add("empty");
      const s = document.createElement("div"); s.className = "slotnote";
      s.innerHTML = `${d.label || ""}<span>${d.word || ""}</span>`; el.appendChild(s);   // nur eigene feste Texte
    }
  };
  if (back && fxOn()) { back.classList.add("flipout"); setTimeout(() => build(true), 190); }
  else { build(!!back); }
}
function markSlot(sel, cls) { const c = $(sel).querySelector(".card"); if (c) c.classList.add(cls); }

// Vollbild-Videosequenz (Intro/Sieg/Niederlage). Stumm-Autoplay + Tippen fuer Ton + Weiter.
// Fehlt die Datei, geht es sofort weiter (onDone) -> App laeuft auch ohne Videos.
function playFullscreenVideo(src, onDone, poster) {
  let called = false; const go = () => { if (called) return; called = true; try { onDone(); } catch (e) {} };
  if (!fxOn()) return go();
  const sp = document.createElement("div"); sp.className = "fsvideo";
  const v = document.createElement("video");
  // Sieg/Niederlage laufen NACH Nutzer-Interaktion -> Ton-Autoplay ist erlaubt. Erst MIT Ton
  // versuchen; falls der Browser blockt, stumm weiterlaufen und "Antippen fuer Ton" zeigen.
  v.src = src; v.autoplay = true; v.muted = Snd.muted; v.playsInline = true; v.preload = "auto";
  if (poster) v.poster = poster;                 // Startbild statt Schwarzbild vor dem Abspielen
  if (v.setAttribute) { v.setAttribute("playsinline", ""); v.setAttribute("webkit-playsinline", ""); }
  const skip = document.createElement("button"); skip.className = "fsskip"; skip.textContent = "Überspringen ▸";
  const snd = document.createElement("div"); snd.className = "fssound" + (Snd.muted ? " gone" : ""); snd.textContent = "🔊 Antippen für Ton";
  sp.appendChild(v); sp.appendChild(skip); sp.appendChild(snd);
  document.body.appendChild(sp);
  let done = false, watchdog = 0, startGuard = 0, lastProgress = Date.now();
  const cleanup = () => { if (watchdog) { clearInterval(watchdog); watchdog = 0; } if (startGuard) { clearTimeout(startGuard); startGuard = 0; } };
  const end = () => { if (done) return; done = true; cleanup(); sp.classList.add("gone"); setTimeout(() => sp.remove && sp.remove(), 450); go(); };
  v.addEventListener("ended", end);
  v.addEventListener("error", end);
  // WICHTIG: KEINE feste Wanduhr-Abschaltung. Frueher beendete ein Timer auf Videolaenge (bzw. 15s)
  // das Video hart -> auf Mobile schnitt jedes Puffern den Film mittendrin ab. Jetzt endet er nur
  // bei "ended"/"error", plus zwei robuste Waechter:
  //  - startGuard: laedt in 20s KEINE Metadaten (Datei fehlt/kaputt) -> weiter.
  //  - Stall-Waechter: nur beenden, wenn die Wiedergabe wirklich haengt (kein Fortschritt >25s).
  //    Normales Puffern verschiebt lastProgress und unterbricht daher NICHT.
  startGuard = setTimeout(() => { if (v.readyState < 1) end(); }, 20000);
  const bump = () => { lastProgress = Date.now(); };
  v.addEventListener("timeupdate", bump);
  v.addEventListener("playing", () => { bump(); if (startGuard) { clearTimeout(startGuard); startGuard = 0; } });
  watchdog = setInterval(() => { if (v.ended) return end(); if (Date.now() - lastProgress > 25000) end(); }, 3000);
  skip.addEventListener("click", e => { e.stopPropagation(); end(); });
  sp.addEventListener("click", () => { if (v.muted && !Snd.muted) { v.muted = false; const q = v.play && v.play(); if (q && q.catch) q.catch(() => {}); snd.classList.add("gone"); } });
  const p = v.play();
  if (p && p.then) p.then(() => { snd.classList.add("gone"); })   // Ton laeuft -> Pille weg
    .catch(() => { v.muted = true; const q = v.play && v.play(); if (q && q.catch) q.catch(() => {}); }); // blockiert -> stumm, Pille bleibt
}

function winScreen() {
  // Aufraeumen: keine haengengebliebenen Karten/Effekte aus der letzten Runde (Playtester-Bug: Karte blieb haengen)
  ["#meSlot", "#oppSlot"].forEach(s => { const el = $(s); if (el) { el.innerHTML = ""; el.classList.add("empty"); } });
  ["#meArea .handrow", "#oppArea .handrow", ".opphand"].forEach(s => { const el = document.querySelector(s); if (el) el.innerHTML = ""; });
  document.querySelectorAll(".bigcrystal, .floattext, .worldfx").forEach(e => e.remove());
  resultShown = true;
  const w = game.players[game.winner], rounds = game.round;
  const humanWon = !w.isAI, vsAI = game.players.some(p => p.isAI) && cfg.mode === "ai";
  // Nur Siege gegen den Computer zaehlen fuer die Freischaltung.
  const unlocked = (humanWon && vsAI) ? Prog.addWin(cfg.modules) : 0;
  if (humanWon && vsAI) applyProgression();
  // Erfolge verbuchen (nur gegen den Computer; Sieg UND Niederlage, damit die Serie stimmt).
  let freshAch = [], gift = null;
  const foe = game.players.find(p => p.isAI) || game.players[1 - game.winner];
  const me = game.players.find(p => !p.isAI) || w;
  if (vsAI) {
    freshAch = Ach.record({ won: humanWon, round: rounds, target: game.opts.target,
      oppC: foe ? foe.crystals : 0, level: game.opts.aiLevel, modules: cfg.modules });
    gift = Ach.gift();                       // jede Partie zaehlt, auch eine verlorene
    if (cfg.ai === "auto") Auto.record(humanWon);
    refreshGlossy();   // neue Erfolge -> evtl. neue Glanzkarte freigeschaltet
  }
  const stones = n => n === 1 ? "1 Kristall" : `${n} Kristalle`;
  const show = () => {
    const unlockMsg = unlocked ? `<div class="unlockbanner">🎉 Neu: ${MOD_LABEL[unlocked]}!</div>` : "";
    const achMsg = freshAch.length ? `<div class="achunlocks"><div class="achunlead">Neuer Erfolg!</div>`
      + freshAch.map(a => `<div class="achpop"><span class="achpe">${achSVG(a.id, true)}</span><span class="acht"><b>${a.name}</b>${a.desc}</span></div>`).join("")
      + `</div>` : "";
    let giftMsg = "";
    if (gift && !gift.done) {
      const dots = Array.from({ length: GIFT_EVERY }, (_, i) => `<i class="${i < gift.prog ? "on" : ""}"></i>`).join("");
      giftMsg = gift.card
        ? `<div class="giftbox open"><div class="glcard glossy" style="background-image:url('${gift.card.img}')"><div class="foil"></div></div><b>🎁 Neue Glanzkarte:<br>${gift.card.name}</b></div>`
        : `<div class="giftbox" role="img" aria-label="${gift.prog} von ${GIFT_EVERY} bis zum Geschenk"><span class="giftdots">${dots}</span><span class="gifticon">🎁</span></div>`;
    }
    let title, line;
    if (humanWon) {
      FX.rain(); FX.burst(innerWidth / 2, innerHeight / 2, "255,207,63", 60, { spread: 14, g: 0.12 }); shake(1.4); Snd.win();
      title = `🏆 ${w.name} ${w.name === "Du" ? "gewinnst" : "gewinnt"}!`;
      line = `${stones(w.crystals)} in ${rounds} Runden.`;
    } else {                                 // Niederlage: ruhig und freundlich, ohne Pokal und Glitzer fuer den Gegner
      title = "👍 Gut gespielt!";
      line = me.crystals ? `Du hast ${stones(me.crystals)} geholt. Nochmal?` : "Diesmal war der Computer schneller. Nochmal?";
    }
    const talk = [humanWon ? `${w.name} ${w.name === "Du" ? "gewinnst" : "gewinnt"}!` : `Gut gespielt! ${line}`,
      unlocked ? "Neu freigeschaltet: Weltkräfte!" : "", gift && gift.card ? "Geschenk! Du bekommst eine Glanzkarte!" : ""].filter(Boolean).join("|");
    const own = humanWon ? w.crystals : me.crystals;
    showOverlay(`<div class="winbanner">${title}</div>
      ${own ? `<div class="wingems" aria-hidden="true">${"◆".repeat(own)}</div>` : ""}
      <p>${line}</p>${sayBtn(talk)}
      ${giftMsg}
      ${unlockMsg}
      ${achMsg}
      <div class="incpick" style="margin-top:16px">
        <button class="pbtn pagain pbig-btn" id="againBtn" title="Nochmal spielen" aria-label="Nochmal spielen"><span class="picon">${ICON.again}</span></button>
        <button class="pbtn phome pghost pbig-btn" id="menu2" title="Zurück zum Menü" aria-label="Zurück zum Menü"><span class="picon">${ICON.home}</span></button>
      </div>`);
    setTimeout(() => { if (!ov.classList.contains("hidden")) Voice.say(talk); }, humanWon ? 1600 : 300);
    $("#againBtn").onclick = () => { Voice.stop(); Snd.click(); startGame(); };
    $("#menu2").onclick = () => { Snd.click(); hideOverlay(); backToMenu(); };
  };
  // Sieg- bzw. Niederlage-Sequenz als Vollbild, danach der Ergebnis-Bildschirm.
  playFullscreenVideo(humanWon ? "assets/win.mp4" : "assets/lose.mp4", show);
}

// ================= TUTORIAL (gefuehrt, garantierter Sieg) =================
const Coach = {
  el: null,
  clear() { if (this.el && this.el.remove) this.el.remove(); this.el = null; },
  // guide=true: nichts abdecken, das Kind tippt SELBST auf das markierte Ding. Sonst: Tipp irgendwohin = weiter.
  point(sel, text, onTap, guide = false) {
    this.clear();
    if (typeof document === "undefined" || !document.createElement) { onTap && onTap(); return; }
    const c = document.createElement("div"); c.className = "coach" + (guide ? " guide" : "");
    let ring = "", pos = "";
    const t = sel && document.querySelector(sel);
    if (t && t.getBoundingClientRect) {
      const r = t.getBoundingClientRect(), H = innerHeight;
      if (r.width) {
        ring = `<div class="coachring" style="left:${r.left - 10}px;top:${r.top - 10}px;width:${r.width + 20}px;height:${r.height + 20}px"></div>`
          + `<div class="coachhand" style="left:${r.left + r.width / 2 - 20}px;top:${Math.min(H - 56, r.top + r.height - 18)}px">👆</div>`;
        // Sprechblase neben das Ziel, nie darauf
        pos = r.top + r.height / 2 > H * 0.45 ? `bottom:${Math.min(H - 150, H - r.top + 22)}px` : `bottom:auto;top:${Math.min(H - 170, r.bottom + 46)}px`;
      }
    }
    c.innerHTML = ring + `<div class="coachbubble" style="${pos}"><div class="coachtext">${text}</div>${sayBtn(text)}${guide ? "" : '<div class="coachtap">👆 Weiter</div>'}</div>`;
    if (document.body) document.body.appendChild(c);
    if (!guide) c.addEventListener("click", () => { if (this.el !== c) return; if (Snd.click) Snd.click(); Voice.stop(); this.clear(); onTap && onTap(); });
    this.el = c;
    Voice.say(text);
  },
  say(text, onTap) { this.point(null, text, onTap); },
};

// Einmalige Erklaerung, wenn die Weltkraefte zum ersten Mal gewaehlt werden
const WORLD_PANELS = [
  { img: "cards/TRK-5_Monster-Truck.webp", t: "Neu: <b>Weltkräfte</b>! Wähle 2 von 4 Welten. Jede hat eine eigene Kraft." },
  { img: "cards/BAU-5_Turbo-Bagger.webp", t: "<b>Bau</b> und <b>Kosmos</b> nehmen dem Gegner einen Kanister weg." },
  { img: "cards/TEC-6_Boss-Roboter.webp", t: "Die <b>Trucks</b> sind um 1 stärker. Die <b>Technik</b> nimmt dem Gegner nach einem Sieg Kanister und Batterie weg." },
];
function showPanels(P, onDone) {
  let i = 0;
  const render = () => {
    const p = P[i], last = i === P.length - 1;
    showOverlay(`<div class="tutpanel">
      <div class="tutimg" style="background-image:url('${p.img}')"></div>
      <div class="tuttext">${p.t}</div>${sayBtn(p.t)}
      <div class="tutnav">
        ${i > 0 ? `<button class="tutround" id="tp" aria-label="Zurück">‹</button>` : `<span class="tutround ghost"></span>`}
        <div class="tutdots">${P.map((_, k) => `<i class="${k === i ? "on" : ""}"></i>`).join("")}</div>
        <button class="big tutnext" id="tn">${last ? "Los! ▶" : "Weiter ›"}</button>
      </div></div>`);
    Voice.say(p.t);
    $("#tn").onclick = () => { Snd.click(); Voice.stop(); if (last) { hideOverlay(); onDone(); } else { i++; render(); } };
    if ($("#tp")) $("#tp").onclick = () => { Snd.click(); i--; render(); };
  };
  render();
}

const TUT = {
  active: false,
  seen() { try { return !!localStorage.getItem("kb_tut_seen"); } catch (e) { return false; } },
  done() { try { localStorage.setItem("kb_tut_seen", "1"); } catch (e) {} },
  start() { this.play(); },   // keine Textseiten: gleich spielen, eine Regel pro Runde
  offer() {
    showOverlay(`<div class="tutoffer"><h2>🎓 Neu hier?</h2><p>Sollen wir zusammen üben?</p>${sayBtn("Neu hier? Sollen wir zusammen üben?")}
      <div class="tutofferbtns">
        <button class="big" id="tofferYes">Ja, zeig mir! ▶</button>
        <button class="big ghostbtn" id="tofferNo">Später</button>
      </div></div>`);
    $("#tofferYes").onclick = () => { Snd.resume(); Snd.click(); hideOverlay(); TUT.start(); };
    $("#tofferNo").onclick = () => { Snd.click(); hideOverlay(); TUT.done(); };
  },
  showPoster() {
    const o = document.createElement("div"); o.className = "posterview";
    o.innerHTML = `<img src="assets/kurzregeln.webp" alt="Regeln"><button class="posterclose" aria-label="Schliessen">✕</button>`;
    o.addEventListener("click", () => o.remove());
    document.body.appendChild(o);
  },
  // ---- gefuehrtes Spiel (Ziel 2, sicherer Sieg) ----
  play() {
    $("#menu").classList.add("hidden"); hideOverlay();
    $("#table").classList.remove("hidden");
    if (document.body && document.body.classList) document.body.classList.add("playing");
    if (introVid && introVid.pause) introVid.pause();
    FX.start();
    ["oppDeck", "meDeck"].forEach(id => { if (!$("#" + id)) { const d = document.createElement("div"); d.id = id; d.className = "deckpile"; $("#battle").appendChild(d); } });
    // Modul 2, damit die Batterie im Tutorial wirklich existiert (geführte Einkommens-Wahl).
    resultShown = false; holder = -1; handHidden = false; lastResult = "";
    game = new Game({ modules: 2, target: 2, deckDoubled: true, boosters: 0, tows: 0, names: ["Du", "Computer"], ai: [false, true], aiLevel: 0 });
    const me = game.players[0], op = game.players[1];
    const pull = (p, k) => { const idx = p.deck.findIndex(c => c.kraft === k); return idx >= 0 ? p.deck.splice(idx, 1)[0] : p.deck.pop(); };
    const strong = pull(me, 3), weak = pull(op, 1);   // Spieler stark (Kraft 3), Gegner schwach (Kraft 1)
    game.round = 1; game.phase = "act";
    // 2 Kanister reichen für die Maschine (Kraft 3 kostet 2) in BEIDEN Zweigen — auch wenn das Kind die Batterie nimmt.
    Object.assign(me, { income: "fuel", fuel: 2, bat: 0, crystals: 0, slot: null, slotTurbo: false, pending: null, hand: [strong], deck: [], garage: [] });
    Object.assign(op, { income: "fuel", fuel: 1, bat: 0, crystals: 0, slot: null, slotTurbo: false, hand: [weak], deck: [], garage: [] });
    op.pending = { type: "build", uid: weak.uid, turbo: false };   // Gegner baut Runde 1 eine kleine Maschine
    game.aiChoose = (p) => { const c = p.hand.find(x => x.kraft && x.cost <= p.fuel); return (game.round <= 1 && c) ? { type: "build", uid: c.uid, turbo: false } : { type: "pass" }; };
    this.active = true; persp = 0; renderBoard();
    Coach.say("Hallo! 👋 Wir üben zusammen.", () => this.income());
  },
  // Geführte Einkommens-Wahl: das Kind wählt Treibstoff ODER Batterie; beide Zweige führen zum Sieg.
  income() {
    persp = 0; renderBoard();
    const me = game.players[0];
    showOverlay(`<div class="tutincome"><h2>Nimm eins!</h2>${sayBtn("Nimm eins: Treibstoff zum Bauen, oder eine Batterie für mehr Kraft.")}
      <div class="incpick incpick-lbl">
        <div class="incopt"><button class="pbtn pincome pfuel" id="tinFuel" title="Treibstoff nehmen" aria-label="Treibstoff nehmen"><img class="pbig xl" src="assets/kanister.png" alt=""></button><div class="pcap"><b>Treibstoff</b><span>Maschinen bauen</span></div></div>
        <div class="incopt"><button class="pbtn pincome pbat" id="tinBat" title="Batterie nehmen" aria-label="Batterie nehmen"><img class="pbig xl" src="assets/batterie.png" alt=""></button><div class="pcap"><b>Batterie</b><span>+2 Kraft beim Bauen</span></div></div>
      </div></div>`);
    Voice.say("Nimm eins: Treibstoff zum Bauen, oder eine Batterie für mehr Kraft.");
    const pick = (k) => {
      Snd.click(); hideOverlay();
      if (k === "bat") { me.income = "bat"; me.bat = 1; }
      else { me.income = "fuel"; me.fuel += 1; }
      renderBoard();
      this.round();
    };
    $("#tinFuel").onclick = () => pick("fuel");
    $("#tinBat").onclick = () => pick("bat");
  },
  round() {
    if (!this.active || !game) return;
    persp = 0;
    const me = game.players[0];
    if (me.slot) {
      renderBoard();
      Coach.point("#meSlot", "Deine Maschine bleibt stehen. Ist sie allein, holt sie einen Kristall!", () => { if (!game) return; me.pending = { type: "none" }; TUT.go(); });
    } else { acting = true; renderBoard(); this.hintCard(); }   // das Kind spielt den Zug wirklich selbst
  },
  hintCard() { Coach.point("#meArea .mehand .card", "Tippe deine Maschine an!", null, true); },
  onActions() {
    const turbo = !!$("#actionbar .pturbo");
    Coach.point(turbo ? "#actionbar .pturbo" : "#actionbar .pbuild", turbo ? "Mit der Batterie wird sie stärker: aus 3 wird 5!" : "Jetzt bauen!", null, true);
  },
  go() { Coach.clear(); revealAndResolve(); },   // Ende wird in revealAndResolve via afterResolve abgefangen
  afterResolve(ev) {
    if (ev.find(e => e.t === "win")) return this.finish();
    const score = ev.find(e => e.t === "score" && e.i === 0);
    const clash = ev.find(e => e.t === "clash" && e.winner === 0);
    let msg = "Weiter geht's!";
    if (score) { const left = game.opts.target - game.players[0].crystals; msg = left > 0 ? `Ein Kristall! Noch ${left} bis zum Sieg.` : "Ein Kristall!"; }
    else if (clash) msg = "Die grössere Zahl gewinnt! 💪";
    const g = game; wait(250, g).then(ok => { if (ok) Coach.say(msg, () => this.round()); });
  },
  finish() {
    this.active = false; Coach.clear(); this.done(); resultShown = true;
    Voice.say("Geschafft! Jetzt kannst du spielen.");
    FX.rain(); if (Snd.win) Snd.win(); shake(1.2);
    showOverlay(`<div class="winbanner">🏆 Geschafft — du hast gewonnen!</div>
      <p>Jetzt kennst du das Spiel. Viel Spass! 🚀</p>
      <div class="incpick" style="margin-top:16px">
        <button class="pbtn pagain pbig-btn" id="tagain" title="Nochmal lernen" aria-label="Nochmal lernen"><span class="picon">${ICON.again}</span></button>
        <button class="pbtn phome pghost pbig-btn" id="tmenu" title="Zum Menü" aria-label="Zum Menü"><span class="picon">${ICON.home}</span></button>
      </div>`);
    $("#tagain").onclick = () => { Snd.click(); TUT.play(); };
    $("#tmenu").onclick = () => { Snd.click(); hideOverlay(); backToMenu(); };
  },
};
// ================= ELTERNBEREICH =================
// Nur fuer Erwachsene: Datenschutz, Spielstand sichern, Vorlesen, Regeln. Keine Links nach aussen.
const APP_VERSION = "78";
const Backup = {
  KEYS: ["kb_ach", "kb_wins_m1", "kb_wins_m2", "kb_auto", "kb_tut_seen", "kb_world_seen"],
  make() {
    const o = {}; for (const k of this.KEYS) { const v = Store.get(k); if (v !== null) o[k] = v; }
    o.kb_ach = JSON.stringify(Ach.state());        // nur gepruefte Felder
    return "KB1." + btoa(JSON.stringify(o));
  },
  // Prueft streng und uebernimmt nur bekannte Felder. true = geklappt.
  restore(code) {
    try {
      const t = String(code).replace(/\s+/g, ""); if (!t.startsWith("KB1.") || t.length > 20000) return false;
      const o = JSON.parse(atob(t.slice(4))); if (!o || typeof o !== "object" || typeof o.kb_ach !== "string") return false;
      const ach = JSON.parse(o.kb_ach); if (!ach || typeof ach !== "object") return false;
      const int = v => String(Math.min(99999, Math.max(0, Math.floor(+v) || 0)));
      Store.set("kb_ach", JSON.stringify(ach)); Store.set("kb_ach", JSON.stringify(Ach.state()));
      for (const k of ["kb_wins_m1", "kb_wins_m2"]) Store.set(k, int(o[k]));
      let a = {}; try { a = JSON.parse(o.kb_auto || "{}") || {}; } catch (e) {}
      Store.set("kb_auto", JSON.stringify({ l: Math.min(2, Math.max(0, a.l | 0)), s: Math.min(2, Math.max(-2, a.s | 0)) }));
      for (const k of ["kb_tut_seen", "kb_world_seen"]) if (o[k] === "1") Store.set(k, "1");
      return true;
    } catch (e) { return false; }
  },
  reset() { for (const k of this.KEYS) try { localStorage.removeItem(k); } catch (e) {} },
};
function parentGate() {
  const a = 12 + Math.floor(Math.random() * 8), b = 6 + Math.floor(Math.random() * 4);
  showOverlay(`<div class="parents"><h2>Für Erwachsene</h2><p>Wie viel ist ${a} × ${b}?</p>
    <input id="pgIn" inputmode="numeric" autocomplete="off" maxlength="4" aria-label="Ergebnis"><p id="pgMsg" class="pmsg" aria-live="polite"></p>
    <button class="big" id="pgOk">Weiter</button><button class="big ghostbtn" id="pgNo">Zurück</button></div>`);
  const check = () => { if (+$("#pgIn").value === a * b) { Snd.click(); showParents(); } else { $("#pgIn").value = ""; $("#pgMsg").textContent = "Das stimmt nicht."; } };
  $("#pgOk").onclick = check;
  $("#pgIn").addEventListener("keydown", e => { if (e.key === "Enter") check(); });
  $("#pgNo").onclick = () => { Snd.click(); hideOverlay(); };
}
function showParents() {
  showOverlay(`<div class="parents"><h2>Elternbereich</h2>
    <h3>Datenschutz</h3>
    <p>Die App hat keine Konten, keine Werbung, keine Käufe und kein Tracking. Spielstand und Einstellungen bleiben auf diesem Gerät. Die App schickt sie an niemanden.</p>
    <p>Die Vorlesestimme ist künstlich erzeugt und liegt als Tonaufnahme in der App. Beim Laden der App sieht der Webhoster (zurzeit GitHub) technisch bedingt die IP-Adresse, wie bei jeder Webseite. Danach läuft das Spiel auch ohne Internet.</p>
    <p>Löschen: unten «Alles zurücksetzen» oder die Websitedaten im Browser entfernen.</p>
    <h3>Vorlesen</h3>
    <button class="big ghostbtn" id="paVoice"></button>
    <h3>Spielstand sichern</h3>
    <p>Browser können Spielstände löschen, wenn die App lange nicht benutzt wird. Mit diesem Code stellst du ihn wieder her.</p>
    <textarea id="paCode" rows="3" spellcheck="false" autocomplete="off" aria-label="Sicherungscode"></textarea>
    <p id="paMsg" class="pmsg" aria-live="polite"></p>
    <button class="big ghostbtn" id="paShow">Code anzeigen</button>
    <button class="big ghostbtn" id="paLoad">Code einlösen</button>
    <h3>Mehr</h3>
    <button class="big ghostbtn" id="paRules">📖 Alle Regeln</button>
    <button class="big ghostbtn" id="paReset">Alles zurücksetzen</button>
    <p class="pver">Version ${APP_VERSION}</p>
    <button class="big" id="paClose">Fertig</button></div>`);
  const msg = t => { $("#paMsg").textContent = t; };
  const after = () => { refreshGlossy(); applyProgression(); };
  const vl = () => { $("#paVoice").textContent = Voice.on ? "Automatisch vorlesen: an" : "Automatisch vorlesen: aus"; };
  vl();
  $("#paVoice").onclick = () => { Voice.on = !Voice.on; vl(); };
  $("#paShow").onclick = () => { const c = $("#paCode"); c.value = Backup.make(); c.focus(); c.select(); msg("Code kopieren und sicher aufbewahren."); };
  $("#paLoad").onclick = () => { const ok = Backup.restore($("#paCode").value); msg(ok ? "Spielstand ist wieder da." : "Dieser Code ist ungültig. Es wurde nichts geändert."); if (ok) after(); };
  $("#paRules").onclick = () => TUT.showPoster();
  let sure = false;
  $("#paReset").onclick = () => {
    if (!sure) { sure = true; $("#paReset").textContent = "Wirklich alles löschen? Nochmal tippen"; return; }
    Backup.reset(); after(); sure = false; $("#paReset").textContent = "Alles zurücksetzen"; msg("Der Spielstand ist gelöscht.");
  };
  $("#paClose").onclick = () => { Snd.click(); hideOverlay(); };
}
$("#parentBtn").addEventListener("click", () => { Snd.resume(); Snd.click(); parentGate(); });
if ($("#learnBtn")) $("#learnBtn").addEventListener("click", () => { Snd.resume(); Snd.click(); TUT.start(); });
// Erklaervideo als Vollbild abspielen (danach zurueck ins Menue).
if ($("#videoBtn")) $("#videoBtn").addEventListener("click", () => { Snd.resume(); Snd.click(); playFullscreenVideo("assets/erklaervideo.mp4", () => {}, "assets/erklaervideo_poster.jpg"); });
// Erfolge-Sammlung anzeigen.
if ($("#achBtn")) $("#achBtn").addEventListener("click", () => { Snd.resume(); Snd.click(); showAchievements(); });
if ($("#glossyBtn")) $("#glossyBtn").addEventListener("click", () => { Snd.resume(); Snd.click(); showGlossy(); });
refreshGlossy();   // beim Start einmal aus den gespeicherten Erfolgen berechnen
// Beim allerersten Start das Tutorial anbieten (sobald das Menue sichtbar ist).
if (!TUT.seen()) setTimeout(() => { if ($("#menu") && !$("#menu").classList.contains("hidden") && (!ov || ov.classList.contains("hidden"))) TUT.offer(); }, 2200);
