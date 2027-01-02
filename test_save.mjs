// Spielstand sichern/laden: zufaellige Partien, nach jedem Schritt ueber JSON neu geladen.
import { Game } from "./engine.js";
let fails = 0; const ok = (c, m) => { console.log((c ? "ok   " : "FAIL ") + m); if (!c) fails++; };
const names = ["Du", "Computer"], MODI = [{ modules: 1, boosters: 2 }, { modules: 2 }, { modules: 3, worldPowers: true, worlds: [["BAU", "TRUCKS"], ["KOSMOS", "TECHNIK"]] }];
let same = true, done = 0, sample;
for (let n = 0; n < 150; n++) {
  const hot = n % 2 === 1;
  let g = new Game({ ...MODI[n % 3], target: 5, names, ai: [false, !hot] });
  const re = () => { const t = JSON.stringify(g.save()); g = Game.load(JSON.parse(t), names); if (JSON.stringify(g.save()) !== t) same = false; if (g.round === 3) sample = t; };
  re();
  while (g.phase !== "gameover") {
    for (const p of [0, 1]) {
      if (g.players[p].isAI) continue;
      if (g.needsIncome(p)) { g.setIncome(p, Math.random() < .6 ? "fuel" : "bat"); re(); }
      const a = g.legalActions(p); let pick = a[Math.floor(Math.random() * a.length)];
      if (pick.type === "repair") pick = { type: "repair", uid: g.players[p].garage.find(c => c.kraft).uid };
      g.commit(p, pick); re();
    }
    g.resolve(); re();
  }
  done++;
}
ok(done === 150 && same, "150 Partien: geladener Stand gleicht dem gesicherten, in allen Modulen");
const bad = (m, f) => { const s = JSON.parse(sample); f(s); let t = false; try { Game.load(s, names); } catch (e) { t = true; } ok(t, "verworfen: " + m); };
bad("unbekannte Karte", s => { s.players[0].hand[0][0] = "<img>"; });
bad("doppelte Karte", s => { s.players[0].hand[0] = s.players[0].hand[1]; });
bad("fehlende Karte", s => { s.players[0].deck.length ? s.players[0].deck.pop() : s.players[0].hand.pop(); });
bad("zu viel Treibstoff", s => { s.players[0].fuel = 9; });
bad("fremder Zug", s => { s.players[0].pending = { type: "build", uid: 999999 }; });
if (fails) process.exit(1);
