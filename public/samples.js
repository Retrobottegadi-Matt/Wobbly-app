// Alunni di esempio per la modalità sviluppo (?dev). Dati inventati.
import { lookup } from "./catalog.js";
import { addDays, localDate, parseDate } from "./sched.js";

const NAMES = ["Giulia B.", "Marco", "Sofi", "Luca R.", "Emma", "Tommy", "Alice", "Nico", "Bea", "Leo"];
const NOTES = ["", "", "Tenere la spalla ferma", "Più spinta in uscita", "Guardare avanti, non il ghiaccio",
  "Braccia più aperte", "Ottima postura", "Ginocchio più piegato", "Atterraggio pulito, continuare così"];
const PLAN = [
  ["Incrociati avanti in cerchio", "5 giri per lato"],
  ["Incrociati indietro in cerchio", "3 giri per lato"],
  ["Tre alternati lungo il lato lungo", "3 vasche"],
  ["Spirale tenuta 5 secondi", "4 volte per gamba"],
  ["Limoni avanti e indietro", "2 vasche"],
  ["Salti preparatori sul posto", "10 ripetizioni"],
  ["Entrata in trottola", "6 tentativi"],
  ["Filo esterno avanti su un piede", "Tutto il lato corto"],
];
// percorso tipico: ogni alunno ha affrontato i primi N elementi
const ORDER = [
  "Pattinaggio avanti", "Pattinaggio indietro", "Frenata a spazzaneve", "Limoni avanti", "Spirale",
  "Incrociati avanti", "Incrociati indietro", "Tre avanti esterno", "Salto del valzer", "Trottola verticale",
  "Mohawk", "Toe loop", "Salchow", "Trottola bassa", "Rittberger", "Trottola ad angelo",
  "Bracket", "Flip",
];

// generatore pseudo-casuale con seme fisso: gli esempi sono sempre gli stessi
function rng(seed) {
  let s = seed;
  return () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
}

export function sampleStudents(makeCode, makeId) {
  const r = rng(42);
  const pick = (a) => a[Math.floor(r() * a.length)];
  const out = {};
  const now = Date.now();
  NAMES.forEach((name, i) => {
    const level = 3 + Math.floor((i / NAMES.length) * (ORDER.length - 3)) + Math.floor(r() * 3);
    const items = ORDER.slice(0, Math.min(level, ORDER.length));
    const progress = items.map((name, k) => {
      const { cat, level: lv } = lookup(name);
      const left = items.length - k;
      const status = left > 3 ? "done" : left > 1 ? (r() < 0.6 ? "doing" : "done") : (r() < 0.5 ? "todo" : "doing");
      const d = addDays(-(left * 9 + Math.floor(r() * 6))); // data locale, mai toISOString (UTC)
      return { id: makeId(), level: lv, cat, name, status, date: status === "done" ? d : "", note: status === "todo" ? "" : pick(NOTES) };
    });
    const start = Math.floor(r() * 4);
    const plan = PLAN.slice(start, start + 3 + Math.floor(r() * 3)).map(([title, detail]) => ({ id: makeId(), title, detail }));
    const checks = {};
    let checksAt;
    if (r() < 0.7) {
      const t = now - Math.floor(r() * 3) * 86400000 - Math.floor(r() * 5) * 3600000;
      plan.forEach((p, k) => { if (r() < 0.55) checks[p.id] = t + k * 300000; });
      if (Object.keys(checks).length) checksAt = Math.max(...Object.values(checks));
    }
    const code = i === 0 ? "DEMOALUNNO23" : makeCode();
    const stuLevel = items.length < 9 ? "base" : items.length < 15 ? "intermedio" : "avanzato";
    out[code] = { name, level: stuLevel, createdAt: now - (60 - i) * 86400000, progress, plan, checks, ...(checksAt ? { checksAt } : {}) };
  });
  return out;
}

// gruppi e allenamenti di esempio, con date relative a oggi (sempre "prossimi")
export function sampleMeta(makeId) {
  const groups = [["Agonisti"], ["Sabato mattina"], ["Principianti"]].map(([name]) => ({ id: makeId(), name }));
  const [ag, sab, pr] = groups.map((g) => g.id);
  const T = (d, time, group, place = "", note = "") => ({ id: makeId(), date: addDays(d), time, group, place, note });
  const L = (d, time) => ({ id: makeId(), date: addDays(d), time, dur: 30, place: "Palaghiaccio", note: "", who: "" });
  // già fatti, per la pagina Storico (di chi sono le lezioni lo decide seedMeta in backend.js)
  const H = (d, t, k, m, o = {}) => ({ id: makeId(), d: addDays(-d), k, m, t, p: "Palaghiaccio", ...o });
  const G = (d, t, g, gn, n) => H(d, t, "t", 60, { g, ...(gn ? { gn } : {}), ...(n ? { n } : {}) });
  const hist = [
    H(2, "16:30", "l", 30, { n: "Trottola in piedi: spalle ferme prima di chiudere. La prossima volta riprendiamo l'uscita." }),
    G(4, "09:00", sab, "Sabato mattina", "Incrociati in entrambi i sensi, poi gioco a coppie."),
    H(9, "16:30", "l", 30, { n: "Salchow: lavorare sull'entrata." }), G(10, "18:00", ag, "Agonisti"), G(11, "09:00", sab, "Sabato mattina"),
    H(16, "16:00", "l", 45), G(20, "17:30", pr, "Principianti", "Prime cadute controllate e pattinaggio avanti."),
    H(24, "16:30", "l", 30, { n: "Prima lezione: valutazione del livello." }), G(33, "17:00", "", "", "Prova del saggio con tutti."), H(75, "16:00", "l", 30, { p: "Pista piccola", n: "Tre avanti esterno: buono a destra." }), H(400, "10:00", "l", 60), G(38, "18:00", ag, "Agonisti"),
  ];
  // aggiunte a mano: solo il mese, solo il nome
  const d2 = parseDate(addDays(-62)), m2 = localDate(new Date(d2.getFullYear(), d2.getMonth(), 1));
  hist.push({ id: makeId(), d: m2, k: "l", m: 30, u: "m", o: 1 }, { id: makeId(), d: "1900-01-01", k: "l", m: 30, u: "x", o: 1, nm: "Sofia" });
  return {
    coach: "Martina", hist,
    groups,
    trainings: [
      T(-3, "18:00", ag, "Palaghiaccio"),
      T(1, "18:00", ag, "Palaghiaccio", "Portare i pattini da salto"),
      T(2, "09:00", sab, "Palaghiaccio"),
      T(4, "17:00", "", "Palaghiaccio", "Prova dei costumi per il saggio"),
      T(5, "17:30", pr, "Pista piccola"),
      T(9, "09:00", sab, "Palaghiaccio"),
    ],
    // orari per le lezioni private (who = codice dell'alunno, "" = libero)
    slots: [
      L(1, "16:00"), L(3, "16:30"), L(3, "17:00"), L(6, "15:30"), L(8, "16:00"),
    ],
  };
}
