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
