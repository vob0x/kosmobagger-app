// Prueft ohne Browser: Jede Vorlese-Aufnahme ist da, im Zwischenspeicher vorgesehen und passt noch zum Text der App.
import fs from "fs";
import { VOICE_FILES } from "./voice.js";
import { MACHINES } from "./cards.js";

let fails = 0;
const ok = (c, m) => { if (!c) { fails++; console.log("  FAIL " + m); } };
const texte = JSON.parse(fs.readFileSync("assets/voice/texte.json", "utf8")).texte;
const app = fs.readFileSync("app.js", "utf8"), sw = fs.readFileSync("sw.js", "utf8");
const BIO = Object.fromEntries([...app.matchAll(/^ {2}"([A-Z]{3}-\d)": "(.*)",$/gm)].map(m => [m[1], m[2]]));
const ZAHL = { eins: 1, einen: 1, einer: 1, zwei: 2, drei: 3, vier: 4, fünf: 5 };
// gesprochen wird mit ß und Zahlwoertern, angezeigt mit ss und Ziffern
// "Bott" ist reine Aussprachehilfe fuer "Bot"
const norm = t => t.toLowerCase().replace(/ß/g, "ss").replace(/-bott\b/g, "-bot").replace(/[^\p{L}\p{N}]+/gu, " ").trim().split(" ").map(w => ZAHL[w] ?? w).join(" ");

const soll = { ...Object.fromEntries(Object.entries(VOICE_FILES).map(([t, f]) => [f, t])),
  ...Object.fromEntries(MACHINES.map(m => [`bio-${m.id}.mp3`, `${m.name}. ${BIO[m.id]}`])) };
ok(MACHINES.length === 24 && MACHINES.every(m => BIO[m.id]), "24 Kartengeschichten gefunden");
for (const [f, t] of Object.entries(soll)) {
  const p = "assets/voice/" + f;
  ok(fs.existsSync(p) && fs.statSync(p).size > 5000, `${f}: Datei fehlt oder ist leer`);
  ok(texte[f] && norm(texte[f]) === norm(t), `${f}: Text der App geaendert, bitte neu aufnehmen\n       App:      ${t}\n       Aufnahme: ${texte[f]}`);
}
for (const f of fs.readdirSync("assets/voice").filter(f => f.endsWith(".mp3"))) {
  ok(f === "still.mp3" || soll[f], `${f}: wird nirgends gebraucht`);
  ok(sw.includes(`"assets/voice/${f}"`), `${f}: fehlt in sw.js`);
}
console.log(fails ? `\n${fails} FEHLER` : `Vorlesen: ${Object.keys(soll).length} Aufnahmen vollstaendig und aktuell.`);
process.exit(fails ? 1 : 0);
