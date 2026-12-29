// Gruppi e allenamenti.
// L'elenco completo sta in meta/coach (lo legge solo l'allenatrice). Ogni alunno riceve nel proprio
// documento una copia dei soli allenamenti futuri che lo riguardano (campo `sched`): così l'alunno
// non ha bisogno di nuovi permessi di lettura.

// data locale YYYY-MM-DD (toISOString è in UTC: in Italia dopo mezzanotte darebbe il giorno prima)
export function localDate(d = new Date()) {
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}
export const addDays = (n, d = new Date()) => localDate(new Date(d.getFullYear(), d.getMonth(), d.getDate() + n));
// "YYYY-MM-DD" → Date locale (mai new Date("YYYY-MM-DD"), che è UTC)
export function parseDate(s) {
  const [y, m, d] = String(s || "").split("-").map(Number);
  return y && m && d ? new Date(y, m - 1, d) : null;
}

export const emptyMeta = () => ({ groups: [], trainings: [], slots: [] });
export function normMeta(m) {
  return {
    groups: Array.isArray(m && m.groups) ? m.groups.filter((g) => g && g.id && g.name) : [],
    trainings: Array.isArray(m && m.trainings) ? m.trainings.filter((t) => t && t.id && t.date) : [],
    slots: Array.isArray(m && m.slots) ? m.slots.filter((t) => t && t.id && t.date) : [],
    // elementi del pattinaggio cambiati dall'allenatrice (se mancano vale il catalogo di catalog.js)
    ...(Array.isArray(m && m.elements) ? { elements: m.elements.filter((e) => e && e.id && e.name && e.level && e.cat) } : {}),
    // nome dell'allenatrice e storico di allenamenti e lezioni passati (per le statistiche)
    ...(m && typeof m.coach === "string" ? { coach: m.coach } : {}),
    ...(Array.isArray(m && m.hist) ? { hist: m.hist.filter((h) => h && h.id && h.d && (h.k === "t" || h.k === "l")) } : {}),
  };
}
// riassunto degli appuntamenti già passati, prima che vengano cancellati: data, tipo, minuti
// (e gruppo per gli allenamenti). Le lezioni contano solo se prenotate.
// full (per ora solo in modalità sviluppo, pagina Storico): anche ora (t), luogo (p), avviso agli alunni (x), nome del gruppo (gn),
// alunno della lezione (who) e nota dell'allenatrice (n). Sta tutto in meta/coach, che gli alunni non possono leggere.
export function pastLog(meta, before = localDate(), full = false) {
  const more = (t, o) => (full ? Object.fromEntries(Object.entries({ t: t.time, p: t.place, x: t.note, n: t.n, ...o }).filter(([, v]) => v)) : {});
  return [
    ...meta.trainings.filter((t) => t.date < before).map((t) => ({ id: t.id, d: t.date, k: "t", m: t.dur || 60, g: t.group || "", ...more(t, { gn: groupName(meta, t.group) }) })),
    ...meta.slots.filter((t) => t.date < before && t.who).map((t) => ({ id: t.id, d: t.date, k: "l", m: t.dur || 60, ...more(t, { who: t.who }) })),
  ];
}

const byWhen = (a, b) => (a.date + (a.time || "")).localeCompare(b.date + (b.time || ""));
export const sortTrainings = (list) => [...list].sort(byWhen);
export const groupName = (meta, id) => (id ? (meta.groups.find((g) => g.id === id) || {}).name || "" : "");

// allenamenti futuri (da oggi) di un alunno: quelli per tutti + quelli del suo gruppo
export function schedFor(meta, s, from = localDate()) {
  return sortTrainings(meta.trainings.filter((t) => t.date >= from && (!t.group || t.group === (s.group || ""))))
    .slice(0, 30)
    .map((t) => ({ id: t.id, date: t.date, time: t.time || "", place: t.place || "", note: t.note || "",
      gname: t.group ? groupName(meta, t.group) : "" }));
}
const key = (list) => JSON.stringify((list || []).map((t) => [t.id, t.date, t.time || "", t.place || "", t.note || "", t.gname || ""]));
export const sameSched = (a, b) => key(a) === key(b);

// ---- lezioni private
// meta.slots: [{id, date, time, dur (minuti), place, note, who: codice dell'alunno | "" (libero)}]
// I codici degli alunni stanno solo in meta (letto solo dall'allenatrice). Ogni alunno riceve nel suo documento:
//   open    = orari liberi futuri (solo se ha le lezioni private attive, campo priv)
//   lessons = le sue lezioni prenotate future
// e scrive solo reqs.{idOrario} = {at} (richiesta) o {cancel: at} (disdetta); l'allenatrice risponde con st: "ok" | "no".
// al massimo 60 orari futuri copiati nel documento dell'alunno (l'app non ne fa creare di più)
export const MAX_SLOTS = 60;
const slotView = (t) => ({ id: t.id, date: t.date, time: t.time || "", dur: t.dur || 0, place: t.place || "", note: t.note || "" });
export function openFor(meta, s, from = localDate()) {
  if (!s.priv) return [];
  return sortTrainings(meta.slots.filter((t) => !t.who && t.date >= from)).slice(0, MAX_SLOTS).map(slotView);
}
export function lessonsFor(meta, s, from = localDate()) {
  return sortTrainings(meta.slots.filter((t) => t.who && t.who === s.code && t.date >= from)).slice(0, MAX_SLOTS).map(slotView);
}
const skey = (list) => JSON.stringify((list || []).map((t) => [t.id, t.date, t.time || "", t.dur || 0, t.place || "", t.note || ""]));
export const sameSlots = (a, b) => skey(a) === skey(b);
// inizio della lezione in millisecondi, ora locale
export function startOf(t) {
  const d = parseDate(t && t.date);
  if (!d) return 0;
  const [h, m] = String(t.time || "0:0").split(":").map(Number);
  d.setHours(h || 0, m || 0, 0, 0);
  return d.getTime();
}
export const CANCEL_HOURS = 24;
export const canCancel = (t, now = Date.now()) => startOf(t) - now > CANCEL_HOURS * 3600000;

// ricerca nello Storico: trova la data scritta in parole e restituisce il periodo e le parole che restano.
// "settembre 2026", "set 2026", "9/2026", "12 ottobre", "12/10/2026", "2026", "oggi", "ieri", "settimana scorsa", "questo mese"…
// senza anno vale l'ultima volta già passata. → { kind: "day"|"week"|"month"|"year"|"", from, to (escluso), rest }
const MONTHS = ["gennaio", "febbraio", "marzo", "aprile", "maggio", "giugno", "luglio", "agosto", "settembre", "ottobre", "novembre", "dicembre"];
export const plain = (t) => String(t || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[’']/g, " ").replace(/\s+/g, " ").trim();
export function parseWhen(text, now = new Date()) {
  const q = plain(text), t0 = localDate(now), y0 = now.getFullYear(), m0 = now.getMonth(), d0 = now.getDate();
  const out = (kind, a, b, m) => ({ kind, from: localDate(a), to: localDate(b), rest: q.replace(m, " ").replace(/\s+/g, " ").trim() });
  const day = (y, m, d, x) => { const a = new Date(y, m, d); return a.getMonth() === m && a.getDate() === d ? out("day", a, new Date(y, m, d + 1), x) : null; };
  const week = (n, x) => { const mon = d0 - ((now.getDay() + 6) % 7) + 7 * n; return out("week", new Date(y0, m0, mon), new Date(y0, m0, mon + 7), x); };
  const month = (y, m, x) => out("month", new Date(y, m, 1), new Date(y, m + 1, 1), x);
  const year = (y) => (y.length === 2 ? 2000 + Number(y) : Number(y));
  const last = (m, d = 1) => (localDate(new Date(y0, m, d)) > t0 ? y0 - 1 : y0); // anno sottinteso
  let m, r;
  if ((m = q.match(/\b(oggi|ieri)\b/))) return day(y0, m0, d0 - (m[1] === "ieri"), m[0]) || out("day", new Date(y0, m0, d0 - 1), new Date(y0, m0, d0), m[0]);
  if ((m = q.match(/\b(settimana scorsa|scorsa settimana|questa settimana)\b/))) return week(m[1][0] === "q" ? 0 : -1, m[0]);
  if ((m = q.match(/\b(mese scorso|scorso mese|questo mese)\b/))) return month(y0, m0 - (m[1][0] !== "q"), m[0]);
  if ((m = q.match(/\b(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{4}|\d{2}))?(?!\d)/)) && Number(m[2]) >= 1 && Number(m[2]) <= 12) {
    const mm = m[2] - 1, d = Number(m[1]);
    if ((r = day(m[3] ? year(m[3]) : last(mm, d), mm, d, m[0]))) return r;
  }
  if ((m = q.match(/\b(\d{1,2})[/.-](\d{4})\b/)) && Number(m[1]) >= 1 && Number(m[1]) <= 12) return month(Number(m[2]), m[1] - 1, m[0]);
  // nome del mese; abbreviato (set, ott) solo accanto a un numero, così "mar" può essere l'inizio di un nome
  const names = MONTHS.map((x) => `${x}|${x.slice(0, 3)}`).join("|");
  m = q.match(new RegExp(`\\b(?:(\\d{1,2}) )?(${names})\\b(?: (\\d{1,4}))?`));
  if (m && (m[2].length > 3 || m[1] || m[3])) {
    const mm = MONTHS.findIndex((x) => x.startsWith(m[2].slice(0, 3))), y = m[3] && m[3].length === 4 ? Number(m[3]) : 0; // anno ancora a metà: si ignora
    if (m[1] && (r = day(y || last(mm, Number(m[1])), mm, Number(m[1]), m[0]))) return r;
    return month(y || last(mm), mm, m[0]);
  }
  if ((m = q.match(/\b(20\d\d)\b/))) return out("year", new Date(Number(m[1]), 0, 1), new Date(Number(m[1]) + 1, 0, 1), m[0]);
  return { kind: "", from: "", to: "", rest: q };
}
