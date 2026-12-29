import { CONFIG } from "./config.js";
import { createBackend, normCode, fmtCode, newId, CODE_LEN } from "./backend.js";
import { CATALOG, CATEGORIES, EXERCISE_IDEAS, LEVELS, LEVEL_LABEL, normItem, normLevel, itemKey, nameKey, defaultElements, catalogFrom } from "./catalog.js";
import { icon } from "./icons.js";
import { initDrag, isDragging } from "./drag.js";
import { loadA11y, saveA11y, applyA11y, A11Y_OPTIONS, THEMES } from "./a11y.js";
import { localDate, addDays, parseDate, emptyMeta, normMeta, pastLog, sortTrainings, groupName, schedFor, sameSched,
  openFor, lessonsFor, sameSlots, canCancel, CANCEL_HOURS, startOf, MAX_SLOTS, parseWhen, plain } from "./sched.js";
import { HELP, INTRO, startTour, endTour, tourOn, tourPlace, tourStep } from "./help.js";
import { STICKERS, STICKER_LABEL, STICKER_MSG, sticker, isSticker, seenStickers, markSeen } from "./stickers.js";
import { move, bounce, ghost, still } from "./anim.js";
// design.js e learn.js servono solo in modalità sviluppo: si caricano in main(), così gli altri telefoni non li scaricano
let renderDesign, applyDevVars, LESSONS = [], LEARN_GROUPS = [], lessonById, lessonFor;

applyA11y(); // prima di tutto, così la prima schermata ha già testo e contrasto giusti

const $root = document.getElementById("app");
const $sheet = document.getElementById("sheet");
const LS_CODE = "pg_my_code";
const LS_ROLE = "pg_role"; // "coach" su un telefono abilitato: l'app si apre direttamente nell'area allenatrice
const STATUS = { todo: "Da iniziare", doing: "In corso", done: "Completato" };
const NEXT = { todo: "doing", doing: "done", done: "todo" };
const AV = ["--yellow", "--pink", "--lilac", "--sage", "--sky"];

let be;
let unsub = [];
const S = { coach: null, students: [], student: null, reorder: false, q: "", gf: "", meta: emptyMeta(), metaErr: false,
  page: "", hf: {}, hq: "", hBack: "", hMax: 40, hv: "mese", hp: "", hd: "", hSlide: 0, calM: "", calD: "", calView: "mese", cleaned: false };

// ---------------------------------------------------------- utilità
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const today = () => localDate();
// ordine per data e ora di elementi { t: appuntamento }
const byWhen = (a, b) => (a.t.date + (a.t.time || "")).localeCompare(b.t.date + (b.t.time || ""));
const fmtLong = (d) => (d ? new Date(`${d}T12:00`).toLocaleDateString("it-IT", { day: "numeric", month: "short", year: "numeric" }) : "");
function fmtWhen(ts) {
  if (!ts) return "";
  const d = new Date(ts), n = new Date();
  const hm = d.toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" });
  if (d.toDateString() === n.toDateString()) return `oggi ${hm}`;
  const y = new Date(n); y.setDate(n.getDate() - 1);
  if (d.toDateString() === y.toDateString()) return `ieri ${hm}`;
  return d.toLocaleDateString("it-IT", { day: "2-digit", month: "2-digit" });
}
// "sab 23 nov" (con "Oggi"/"Domani" quando serve)
function fmtDay(d, long = false) {
  const dt = parseDate(d);
  if (!dt) return "";
  const rel = d === today() ? "Oggi" : d === addDays(1) ? "Domani" : "";
  const txt = dt.toLocaleDateString("it-IT", long ? { weekday: "long", day: "numeric", month: "long" } : { weekday: "short", day: "numeric", month: "short" });
  return rel ? `${rel} · ${txt}` : txt;
}
const dayNum = (d) => (parseDate(d) || new Date()).getDate();
const monShort = (d) => (parseDate(d) || new Date()).toLocaleDateString("it-IT", { month: "short" }).replace(".", "");
// Avviso: un'unica regione "status" sempre presente (VoiceOver annuncia in modo affidabile solo le
// regioni che esistono già). Ogni nuovo avviso sostituisce il precedente, niente avvisi sovrapposti.
let $toast = null, toastTimer = 0, toastSet = 0;
function ensureToast() {
  if ($toast) return $toast;
  $toast = document.createElement("div");
  $toast.className = "toast idle";
  $toast.setAttribute("role", "status");
  $toast.setAttribute("aria-live", "polite");
  document.body.appendChild($toast);
  return $toast;
}
// kind (nuova versione): "ok" = salvato/aggiunto, "del" = eliminato/tolto, "err" = errore o dato da correggere
function toast(msg, kind = "") {
  const t = ensureToast();
  clearTimeout(toastTimer); clearTimeout(toastSet);
  t.textContent = ""; // svuota prima: così anche un messaggio uguale al precedente viene riletto
  toastSet = setTimeout(() => { t.textContent = msg; t.dataset.kind = kind; t.classList.remove("idle"); }, 50);
  toastTimer = setTimeout(() => { t.classList.add("idle"); t.textContent = ""; }, kind === "err" ? 5500 : 3500);
}
const ok = (msg) => toast(msg, "ok");
const gone = (msg) => toast(msg, "del");
const oops = (msg) => toast(msg, "err");

// Conferma prima di un'azione importante. Nuova versione: finestra dell'app (pulsanti chiari, "Indietro" sempre
// a sinistra, rosso per eliminare); versione attuale: confirm() del browser.
const ASK_VERB = [[/^(vuoi )?togliere/i, "Togli"], [/^eliminare/i, "Elimina"], [/^disdire/i, "Disdici"], [/^scollegare/i, "Scollega"],
  [/^disabilitare/i, "Disabilita"], [/^generare/i, "Genera"], [/^sostituire/i, "Sostituisci"], [/^annullare/i, "Sì, annulla"], [/^uscire/i, "Esci senza salvare"]];
function ask(text, { yes, danger } = {}) {
  const v = ASK_VERB.find(([re]) => re.test(text));
  yes = yes || (v ? v[1] : /ripristinarli/i.test(text) ? "Ripristina" : /aggiungere lo stesso/i.test(text) ? "Aggiungi lo stesso" : "Conferma");
  if (danger === undefined) danger = /^(Elimina|Togli|Disdici|Scollega|Disabilita|Sostituisci|Esci)/.test(yes);
  return new Promise((res) => {
    const opener = document.activeElement, box = document.createElement("div");
    const was = [$root.inert, $sheet.inert];
    box.id = "ask"; box.setAttribute("role", "alertdialog"); box.setAttribute("aria-modal", "true");
    box.setAttribute("aria-labelledby", "askT");
    box.innerHTML = `<div class="ask-bg" data-ask="no"></div><div class="ask-card${danger ? " danger" : ""}">
      <span class="ask-ic" aria-hidden="true">${icon(danger ? "alert" : "help")}</span>
      <h2 id="askT" tabindex="-1">${esc(text)}</h2>
      <div class="sheet-btns"><button type="button" class="btn ghost" data-ask="no">Indietro</button>
        <button type="button" class="btn${danger ? " danger-solid" : ""}" data-ask="yes">${esc(yes)}</button></div></div>`;
    document.body.appendChild(box); $root.inert = true; $sheet.inert = true;
    move(box.querySelector(".ask-bg"), { opacity: [0, 1] }, { duration: 0.2, ease: "easeOut" });
    move(box.querySelector(".ask-card"), { opacity: [0, 1], transform: ["scale(.96)", "none"] }, { duration: 0.3 });
    const done = (v) => { document.removeEventListener("keydown", key, true);
      ghost(box, (g) => Promise.all([move(g.querySelector(".ask-bg"), { opacity: [1, 0] }, { duration: 0.18, ease: "easeOut" }),
        move(g.querySelector(".ask-card"), { opacity: [1, 0], transform: ["none", "scale(.98)"] }, { duration: 0.18 })]), "ask-ghost");
      box.remove(); $root.inert = was[0]; $sheet.inert = was[1];
      if (opener && document.contains(opener)) opener.focus({ preventScroll: true }); res(v); };
    const key = (e) => { if (e.key === "Escape") { e.stopPropagation(); e.preventDefault(); done(false); } };
    document.addEventListener("keydown", key, true);
    box.addEventListener("click", (e) => { const b = e.target.closest("[data-ask]"); if (b) done(b.dataset.ask === "yes"); });
    // per un'azione pericolosa il primo pulsante è "Indietro": un tocco distratto non cancella nulla
    setTimeout(() => box.querySelector(danger ? "[data-ask=no].btn" : "[data-ask=yes]").focus(), 30);
  });
}
const askOpen = () => !!document.getElementById("ask");

// Errori nei moduli (nuova versione): il messaggio compare sotto il campo, il campo diventa rosso e riceve il focus.
const ERR_MISSING = { name: "Scrivi un nome.", title: "Scrivi il nome dell'esercizio.", date: "Scegli la data.", time: "Scegli l'ora." };
function fieldErr(el, msg) {
  if (!el) { oops(msg); return false; }
  clearErr(el);
  const id = `err-${el.name || "f"}`;
  el.setAttribute("aria-invalid", "true");
  el.setAttribute("aria-describedby", `${id} ${el.getAttribute("aria-describedby") || ""}`.trim());
  el.insertAdjacentHTML("afterend", `<small class="f-err" id="${id}">${icon("alert")}<span>${esc(msg)}</span></small>`);
  const clear = () => { clearErr(el); el.removeEventListener("input", clear); el.removeEventListener("change", clear); };
  el.addEventListener("input", clear); el.addEventListener("change", clear);
  return false;
}
function clearErr(el) {
  const e = el.parentElement && el.parentElement.querySelector(`:scope > .f-err`);
  if (e) { el.setAttribute("aria-describedby", (el.getAttribute("aria-describedby") || "").replace(e.id, "").trim()); e.remove(); }
  el.removeAttribute("aria-invalid");
}
// segna l'errore su un campo del pannello aperto, lo annuncia e porta lì il focus; restituisce false (il pannello resta aperto)
function bad(name, msg) {
  const el = $sheet.querySelector(`[name="${name}"]:not(:disabled)`);
  fieldErr(el, msg); oops(msg);
  if (el) { el.closest("details")?.setAttribute("open", ""); el.focus(); }
  return false;
}
function checkForm(f) {
  let first = null;
  f.querySelectorAll("input, select, textarea").forEach((el) => {
    if (el.disabled || el.closest("[hidden]") || el.validity.valid) return clearErr(el);
    const v = el.validity, label = (el.closest("label")?.firstChild?.textContent || "").trim().toLowerCase();
    const msg = v.valueMissing ? (ERR_MISSING[el.name] || `Compila il campo ${label}.`)
      : v.rangeUnderflow ? (el.type === "date" ? "Scegli un giorno da oggi in poi." : "Valore troppo basso.")
      : v.tooLong ? "Testo troppo lungo." : v.badInput ? "Valore non valido." : "Controlla questo campo.";
    fieldErr(el, msg);
    first = first || el;
  });
  if (first) { first.closest("details")?.setAttribute("open", ""); first.focus(); oops(f.querySelectorAll(".f-err").length > 1 ? "Controlla i campi in rosso" : first.parentElement.querySelector(".f-err").textContent); }
  return !first;
}

// Dopo un tocco il focus torna sull'elemento giusto (serve a VoiceOver), ma senza l'anello viola
// che Safari mostrerebbe: l'anello resta solo per chi usa la tastiera.
let lastPointer = false;
document.addEventListener("pointerdown", () => { lastPointer = true; }, true);
document.addEventListener("keydown", () => {
  lastPointer = false;
  document.querySelectorAll("[data-quiet]").forEach((el) => el.removeAttribute("data-quiet"));
}, true);
function restoreFocus(el) {
  if (lastPointer) {
    el.setAttribute("data-quiet", "");
    el.addEventListener("blur", () => el.removeAttribute("data-quiet"), { once: true });
  }
  el.focus({ preventScroll: true });
}
function fail(e) {
  console.error(e);
  const m = e && e.code === "permission-denied" ? "Permesso negato." : "Non salvato: controlla la connessione e riprova.";
  toast(m, "err");
}
const clearSubs = () => { unsub.forEach((f) => f && f()); unsub = []; };
const go = (h) => { location.hash = h; };
const pct = (s) => {
  const p = s.progress || [];
  return p.length ? Math.round((p.filter((x) => x.status === "done").length / p.length) * 100) : 0;
};
const checksDone = (s) => (s.plan || []).filter((x) => s.checks && s.checks[x.id]).length;
// soprannome vuoto o già usato da un altro alunno (nuova versione: due "Giulia" uguali confondono)
const nameErr = (v, self = "") => (!(v || "").trim() ? "Scrivi un nome."
  : S.students.some((x) => x.code !== self && norm(x.name) === norm(v)) ? "C'è già un alunno con questo soprannome: aggiungi un'iniziale." : "");
const findStudent = (code) => S.students.find((s) => s.code === code);
const inviteLink = (code) => `${location.origin}${location.pathname}?c=${code}`;
const avatarColor = (name) => AV[[...name].reduce((a, c) => a + c.charCodeAt(0), 0) % AV.length];
const avatar = (s, cls = "") => `<span class="av${cls}" style="background:var(${avatarColor(s.name)})" aria-hidden="true">${esc([...s.name][0] || "?").toUpperCase()}</span>`;
const LS_DEV = "pg_dev";
const demoBanner = () => {
  if (!be || !be.demo) return "";
  if (be.dev) return `<div class="demo dev"><b>Modalità sviluppo</b>: dati di esempio, solo in questo browser.
    <span class="dev-as" role="group" aria-label="Entra come">Entra come:
      <a href="#/coach" data-act="dev-coach"${location.hash.startsWith("#/coach") ? ' aria-current="page"' : ""}>Allenatrice</a> ·
      <a href="#" data-act="dev-student"${location.hash.startsWith("#/coach") ? "" : ' aria-current="page"'}>Alunno</a></span>
    <a href="#/design">Design system</a> · <a href="#" data-act="dev-exit">Esci</a></div>`;
  return `<div class="demo">Modalità demo: i dati restano solo su questo dispositivo.</div>`;
};
const logo = (sm) => `<div class="logo${sm ? " sm" : ""}" aria-hidden="true">${icon("skate")}</div>`;

// Ridisegna la schermata. Se il pulsante appena toccato è stato ricreato, gli ridà il focus
// (altrimenti VoiceOver e la tastiera ripartirebbero dall'inizio della pagina).
// Entrata animata solo quando si cambia schermata (route), non a ogni aggiornamento dei dati;
// il riscontro animato (.just) va solo sull'elemento appena toccato.
let pendingFocus = null, flashSel = null, animateNext = false;
function paint(html) {
  // se arriva un secondo ridisegno di fila (es. alunni e allenamenti aggiornati insieme) il focus resta dov'era
  const prev = !pendingFocus && $root.contains(document.activeElement) ? selOf(document.activeElement) : null;
  if (prev) pendingFocus = prev;
  $root.innerHTML = html;
  if (tourOn()) requestAnimationFrame(tourPlace); // la guida resta sull'elemento anche dopo un ridisegno
  delete $root.dataset.view;
  $root.classList.remove("enter");
  if (animateNext) { animateNext = false; $root.dataset.dir = S.dir || ""; void $root.offsetWidth; $root.classList.add("enter"); countUp(); }
  navGlide();
  if (flashSel) {
    const el = $root.querySelector(flashSel); flashSel = null;
    if (el) (el.dataset.act === "c-move" ? el.closest("li") : el).classList.add("just");
  }
  if (!pendingFocus) return;
  const sel = pendingFocus; pendingFocus = null;
  if (document.activeElement && document.activeElement !== document.body) return;
  let el = $root.querySelector(sel);
  if (el && el.disabled) el = $root.querySelector(`${sel.replace(/\[data-d="-?\d+"\]/, "")}:not([disabled])`);
  if (el) restoreFocus(el);
}

// barra in basso (nuova versione): la pillola nera scorre morbida dalla voce di prima a quella nuova
let lastPill = null;
function navGlide() {
  const nav = $root.querySelector(".bnav.ico"), on = nav && nav.querySelector("a.on");
  if (!on) { lastPill = null; return; }
  const pill = document.createElement("span");
  pill.className = "bnav-pill"; pill.setAttribute("aria-hidden", "true");
  // dentro la voce attiva: segue da sola testo più grande, rotazione e cambi di larghezza
  const r = { x: on.offsetLeft, nav: nav.dataset.who };
  on.prepend(pill);
  if (lastPill && lastPill.nav === r.nav && lastPill.x !== r.x) move(pill, { transform: [`translateX(${lastPill.x - r.x}px)`, "none"] }, { duration: 0.34 });
  lastPill = r;
}
// senza connessione (nuova versione): una striscia lo dice finché non torna
function netBanner() {
  let b = document.getElementById("offline");
  if (navigator.onLine !== false) { if (b) b.remove(); return !!b; }
  if (!b) {
    b = document.createElement("p"); b.id = "offline"; b.setAttribute("role", "status");
    b.innerHTML = `${icon("alert")}<span>Sei offline: le modifiche partono appena torna la connessione.</span>`;
    document.body.appendChild(b);
  }
  return false;
}
window.addEventListener("offline", netBanner);
window.addEventListener("online", () => { if (netBanner()) ok("Di nuovo online"); });

// numeri che salgono all'entrata nella pagina (nuova versione); niente con "Riduci animazioni"
function countUp() {
  if (still()) return;
  $root.querySelectorAll("[data-count]").forEach((el) => {
    const to = Number(el.dataset.count), t0 = performance.now(), D = 550;
    if (!(to > 0)) return;
    const step = (t) => {
      const k = Math.min(1, (t - t0) / D), e = 1 - Math.pow(1 - k, 3);
      el.textContent = Math.round(to * e);
      if (k < 1 && document.contains(el)) requestAnimationFrame(step);
    };
    el.textContent = "0"; requestAnimationFrame(step);
  });
}

// ---------------------------------------------------------- avvio
async function main() {
  window.__appStarted = true;
  ensureToast();
  loading(); step("collegamento al database");
  try {
    const q = new URLSearchParams(location.search);
    if (q.has("dev")) localStorage.setItem(LS_DEV, "1");
    be = await createBackend(CONFIG, { dev: localStorage.getItem(LS_DEV) === "1" });
    if (be.dev) {
      const [d, l] = await Promise.all([import("./design.js"), import("./learn.js")]);
      ({ renderDesign, applyDevVars } = d); ({ LESSONS, LEARN_GROUPS, lessonById, lessonFor } = l);
    }
  } catch (e) {
    console.error(e);
    $root.innerHTML = `<div class="center"><p>Impossibile avviare l'app. Controlla la connessione e riprova.</p>
      <button class="btn" onclick="location.reload()">Riprova</button></div>`;
    return;
  }
  const c = normCode(new URLSearchParams(location.search).get("c"));
  if (c) localStorage.setItem(LS_CODE, c);
  if (c || new URLSearchParams(location.search).has("dev")) {
    history.replaceState(null, "", location.pathname + location.hash);
  }
  if (be.dev) applyDevVars();
  window.addEventListener("ds-toast", (e) => toast(e.detail));
  window.addEventListener("ds-sheet", () => openSheet({ title: "Esempio di pannello", focus: "input",
    body: `<label>Campo di testo<input name="x" placeholder="Scrivi qui"></label>
    <div class="sheet-btns"><button type="button" class="btn ghost" data-act="close">Annulla</button>
    <button class="btn" type="submit">Salva</button></div>`, onSubmit: () => {} }));
  window.addEventListener("hashchange", route);
  document.addEventListener("click", onClick);
  document.addEventListener("touchstart", () => {}, { passive: true }); // attiva :active su iPhone
  initDrag($root, {
    onDrop: (kind, group, ids, id, to) => applyOrder(kind, group, ids, id, to).catch(fail),
    onEnd: () => { const f = S.pendingRender; S.pendingRender = null; if (f) f(); },
  });
  route();
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("sw.js").catch(() => {});
}

let lastCode = null;
const isCode = (x) => /^[A-Z0-9]{12}$/.test(x || "");
function route() {
  S.homeEdit = ""; // cambiando pagina si esce da "Modifica la Home" (le scelte sono già salvate)
  clearSubs();
  endTour(false);
  closeSheet();
  netBanner();
  const r = pageRank();
  S.dir = lastRank === null || Math.floor(r / 10) !== Math.floor(lastRank / 10) ? "" : r > lastRank ? "r" : r < lastRank ? "l" : "";
  lastRank = r;
  const parts = location.hash.replace(/^#\/?/, "").split("/").filter(Boolean);
  if (parts[1] !== "storico") { S.hf = {}; S.hq = ""; S.hBack = ""; S.hv = "mese"; S.hp = ""; S.hd = ""; }
  S.hMax = HIST_STEP;
  const code = parts[0] === "coach" && isCode(parts[1]) ? parts[1] : null;
  if (code !== lastCode) { S.reorder = false; lastCode = code; }
  if (parts[0] !== "coach") { S.q = ""; S.gf = ""; }
  animateNext = true;
  if (parts[0] === "design" && be.dev) return renderDesign($root);
  if (parts[0] === "coach") routeCoach(parts[1] || "home", parts[2] || "progressi");
  else {
    // pagina Impara: per ora solo in modalità sviluppo
    S.learn = parts[0] === "impara" && be.dev ? parts[1] || "" : "";
    routeStudent(["progressi", "profilo"].includes(parts[0]) || (parts[0] === "impara" && be.dev) ? parts[0] : "oggi");
  }
}
// caricamento con controllo: se dopo 15 secondi è ancora qui (o c'è un errore), la schermata dice dove si è fermata
let bootStep = "avvio", bootErr = "", bootTimer = 0;
const step = (s) => { bootStep = s; };
const isLoading = () => !!$root.querySelector('[aria-label="Caricamento"]');
function stuck() {
  if (!isLoading()) return;
  clearTimeout(bootTimer);
  $root.innerHTML = `<div class="center stuck" role="alert"><p><b>L'app non riesce a caricarsi.</b></p>
    <p class="muted small">Controlla la connessione, poi tocca Riprova. Se succede ancora, manda a chi gestisce l'app una foto di questa schermata.</p>
    <p class="muted small">Fermo su: ${esc(bootStep)}${bootErr ? `<br>Errore: ${esc(bootErr)}` : ""}<br>${esc(osVer())}</p>
    <button class="btn" onclick="location.reload()">Riprova</button></div>`;
}
const osVer = () => { const m = navigator.userAgent.match(/OS (\d+)_(\d+)/); return m ? `iOS ${m[1]}.${m[2]}` : navigator.userAgent.slice(0, 120); };
const onBootErr = (e) => {
  const x = e && (e.reason || e.error || e), m = x && (x.message || x.code || String(x));
  if (!m || /ResizeObserver/.test(m)) return;
  bootErr = String(m).slice(0, 200);
  if (isLoading()) stuck();
};
window.addEventListener("error", onBootErr);
window.addEventListener("unhandledrejection", onBootErr);
const loading = () => {
  $root.innerHTML = `<div class="center" role="status" aria-label="Caricamento"><div class="skater" aria-hidden="true"><span class="sk-trail"></span><span class="sk-boot">${icon("skate")}</span><span class="sk-ice"></span></div></div>`;
  clearTimeout(bootTimer); bootTimer = setTimeout(stuck, 15000);
};
// ordine delle pagine: andando "avanti" la pagina entra scivolando da destra, tornando indietro da sinistra
const RANK = { "": 0, statistiche: .5, alunni: 1, calendario: 2, storico: 2.1, progressi: 1, impara: 1.5, profilo: 2 }, TABR = { profilo: 0, progressi: .01, scheda: .02, invito: .03 };
function pageRank() {
  const p = location.hash.replace(/^#\/?/, "").split("/").filter(Boolean);
  if (p[0] === "coach") return isCode(p[1]) ? 1.5 + (TABR[p[2] || "progressi"] || 0) : RANK[p[1] || ""] ?? 0;
  return (RANK[p[0] || ""] ?? 0) + (p[0] === "impara" && p[1] ? .1 : 0) - 10;
}
let lastRank = null;

// ======================================================== ALUNNO
function routeStudent(view) {
  const code = localStorage.getItem(LS_CODE);
  if (!code) {
    // telefono dell'allenatrice: dall'icona sulla Home si apre l'app senza passare dalla schermata del codice
    if (localStorage.getItem(LS_ROLE) === "coach" && !be.dev) { location.replace("#/coach"); return; }
    renderCodeEntry();
    // telefono dell'allenatrice abilitato prima che l'app se lo ricordasse: lo riconosce e va all'area allenatrice
    be.isCoachDevice().then((yes) => {
      if (!yes || location.hash.replace(/^#\/?/, "") || localStorage.getItem(LS_CODE)) return;
      localStorage.setItem(LS_ROLE, "coach"); location.replace("#/coach");
    }).catch(() => {});
    return;
  }
  loading(); step("lettura della scheda");
  unsub.push(be.watchStudent(code, (s, meta) => {
    if (!s) {
      if (meta && meta.fromCache) return; // offline: aspetta il server
      localStorage.removeItem(LS_CODE);
      return renderCodeEntry("Codice non valido o non più attivo. Chiedi un nuovo invito alla tua allenatrice.");
    }
    S.student = s;
    renderStudent(view);
  }, (e) => {
    if (e && e.code === "permission-denied") localStorage.removeItem(LS_CODE);
    renderCodeEntry("Codice non valido. Controllalo e riprova.");
  }));
}

// codice da quello che si scrive o si incolla: anche il link dell'invito o il messaggio intero di WhatsApp
function codeFrom(t) {
  t = String(t || "");
  const m = t.match(/[?&]c=([A-Za-z0-9-]{12,16})/) || t.match(/\b([A-Za-z0-9]{4}-[A-Za-z0-9]{4}-[A-Za-z0-9]{4})\b/);
  return normCode(m ? m[1] : t);
}

function renderCodeEntry(msg = "") {
  paint(`${demoBanner()}
  <div class="hero">
    ${logo()}
    <h1>${esc(CONFIG.appName)}</h1>
    <p>Inserisci il codice che ti ha mandato la tua allenatrice.</p>
  </div>
  <form class="card" id="codeForm">
    <label for="codeIn" class="sr">Codice invito</label>
    <input id="codeIn" class="code-in" autocomplete="off" autocapitalize="characters" spellcheck="false"
      placeholder="XXXX-XXXX-XXXX" maxlength="600" inputmode="text" ${msg ? 'aria-invalid="true" aria-describedby="codeErr"' : ""}>
    ${msg ? `<p class="err" id="codeErr" role="alert">${esc(msg)}</p>` : ""}
    ${navigator.clipboard && navigator.clipboard.readText ? `<button type="button" class="btn ghost wide" data-act="code-paste">${icon("copy")} Incolla il codice</button>` : ""}
    <button class="btn wide" type="submit">Apri la mia scheda</button>
    <p class="muted small">Puoi incollare anche tutto il messaggio dell'invito: il codice lo trovo io.</p>
  </form>
  ${be.dev ? `<div class="card"><h2 class="h3">Entra come allenatrice</h2>
      <p class="muted small">Con gli alunni di esempio: puoi provare tutto senza toccare i dati veri.</p>
      <a class="btn wide" href="#/coach">Area allenatrice</a></div>
    <div class="card"><h2 class="h3">Entra come alunno di esempio</h2><div class="chips">
      ${be.sampleCodes().map((x) => `<button class="chip" data-act="dev-as" data-code="${x.code}">${esc(x.name)}</button>`).join("")}
    </div></div>`
    : be.demo ? `<p class="hint">Demo: prova il codice <b>DEMO-ALUN-NO23</b></p>` : ""}
  <p class="foot"><a href="#/coach">Sei l'allenatrice?</a></p>
  <p class="foot"><button class="linkbtn" data-act="a11y">${icon("a11y")} Accessibilità</button></p>`);
  document.getElementById("codeForm").onsubmit = (e) => {
    e.preventDefault();
    const c = codeFrom(document.getElementById("codeIn").value);
    if (c.length !== CODE_LEN) return renderCodeEntry("Il codice ha 12 caratteri, come XXXX-XXXX-XXXX.");
    localStorage.setItem(LS_CODE, c);
    route();
  };
}

// ---------------------------------------------------------- parti comuni (stile iOS: titolo grande, sezioni, barra flottante)
const cap = (t) => t.charAt(0).toUpperCase() + t.slice(1);
const longToday = () => cap(new Date().toLocaleDateString("it-IT", { weekday: "long", day: "numeric", month: "long" }));
// titolo grande con riga sopra (data o contesto) e un pulsante a destra
// la riga sopra c'è sempre (anche vuota), così il titolo sta alla stessa altezza in tutte le pagine
const head = (title, eyebrow = "", right = "", left = "") => `<header class="top${left ? " back" : ""}">${left}<div class="grow"><p class="eyebrow">${eyebrow}</p><h1>${title}</h1></div>${right}</header>`;
// stato vuoto: un solo modello per tutte le pagine
const empty = (ic, title, text, btn = "") => `<div class="empty">${icon(ic)}<b>${title}</b>${text ? `<p>${text}</p>` : ""}${btn}</div>`;
const NO_GROUPS = "Dividi gli alunni in gruppi per trovarli prima e programmare allenamenti solo per loro.";
// sezione con titolo fuori dalla carta (come le liste raggruppate di iOS)
const sect = (id, title, body, right = "", cls = "card") => `<section class="sect" aria-labelledby="${id}" data-help="${id.replace(/^h/, "").toLowerCase()}">
  <div class="sec-h out"><h2 id="${id}">${title}</h2>${right}</div><div class="${cls}">${body}</div></section>`;
// barra flottante in basso; action = pulsante tondo accanto (azione principale della schermata)
// badges: { chiave: numero } → pallino con il numero sull'icona (es. richieste da confermare)
// nuova versione: solo icone (il nome resta per VoiceOver)
const tabbar = (items, on, action = "", badges = {}) => `<div class="dock"><nav class="bnav ico" aria-label="Sezioni" data-help="nav" data-who="${items[0][0]}">${items
  .map(([href, ic, l, k]) => { const b = badges[k] || 0; return `<a href="${href}" class="${k === on ? "on" : ""}"${k === on ? ' aria-current="page"' : ""}>${icon(ic)}${b ? `<b class="badge" aria-hidden="true">${b}</b>` : ""}<span class="sr">${l}${b ? `<i class="sr">, ${b} da confermare</i>` : ""}</span></a>`; }).join("")}</nav>${action}</div>`;
// pulsante "?" (nuova versione): spiega la pagina
const helpBtn = () => `<button class="icon" data-act="help" data-help="help" aria-label="Aiuto: come funziona questa pagina">${icon("help")}</button>`;
const STUDENT_TABS = [["#/", "home", "Oggi", "oggi"], ["#/progressi", "chart", "Progressi", "progressi"], ["#/profilo", "user", "Profilo", "profilo"]];
// nome dell'allenatrice nei testi dell'alunno (copiato da meta nel documento dell'alunno);
// senza nome restano le frasi di sempre. html = false per gli avvisi (che usano textContent)
const CREF = { la: "la tua allenatrice", La: "La tua allenatrice", da: "Dalla tua allenatrice", a: "alla tua allenatrice" };
function cref(form, html = true) {
  const n = (S.student && S.student.coach) || "";
  if (!n) return CREF[form];
  const x = html ? esc(n) : n;
  return form === "da" ? `Da ${x}` : form === "a" ? `a ${x}` : x;
}
// in modalità sviluppo c'è anche Impara (tra Progressi e Profilo)
const studentTabs = () => (be.dev ? [...STUDENT_TABS.slice(0, 2), ["#/impara", "book", "Impara", "impara"], STUDENT_TABS[2]] : STUDENT_TABS);

// nomi corti (richiesta di Matt)
const LP = "Privata", OL = "Libero";
const lessonWho = (s, t) => (s.reqs && s.reqs[t.id] && s.reqs[t.id].cancel ? `${LP} · disdetta inviata` : LP);
// richieste dell'alunno ancora da mostrare: in attesa o non confermate (con i dati dell'orario, presi da open o da quanto salvato)
function myReqs(s) {
  return Object.entries(s.reqs || {}).filter(([, r]) => r && !r.cancel && r.st !== "ok")
    .map(([id, r]) => ({ id, r, t: (s.open || []).find((o) => o.id === id) || r.slot || null }))
    .filter((x) => x.t && x.t.date >= today())
    .sort(byWhen);
}
function privBox(s) {
  const reqs = myReqs(s), free = (s.open || []).filter((o) => !(s.reqs || {})[o.id]);
  const rows = reqs.map(({ id, r, t }) => `<li><div class="tr"><span class="date" aria-hidden="true"><b>${dayNum(t.date)}</b><small>${monShort(t.date)}</small></span>
    <span class="txt"><b>${fmtDay(t.date)}${t.time ? ` · ${esc(t.time)}` : ""}</b><small>${r.st === "no" ? "Non confermata: l'orario non è più disponibile" : "In attesa di conferma"}</small></span></div>
    <button class="btn sm ghost" data-act="s-req-del" data-id="${id}">${r.st === "no" ? "Ok" : "Annulla"}<span class="sr"> la richiesta del ${fmtDay(t.date)}</span></button></li>`).join("");
  const booked = (s.lessons || []).filter((t) => t.date >= today());
  return `${booked.length ? `<ul class="trs">${booked.map((t) => trRow(t, lessonWho(s, t), "s-lesson")).join("")}</ul>` : ""}
    ${rows ? `<ul class="trs reqs">${rows}</ul>` : ""}
    ${free.length ? `<button class="btn ghost wide" data-act="s-ask">${icon("calendar")} Chiedi una lezione</button>`
      : rows || booked.length ? "" : empty("calendar", "Nessun orario libero", `Quando ${cref("la")} pubblica degli orari, li trovi qui.`)}`;
}

const myStickers = (s) => (s.stickers || []).filter((x) => x && isSticker(x.k)).sort((a, b) => b.at - a.at);
const stickerWall = (list, act) => `<ul class="stk-wall">${list.map((x, i) => `<li style="--i:${i}"><button class="stk-b" data-act="${act}" data-id="${x.id}"
  aria-label="${esc(STICKER_LABEL[x.k])}: ${esc(x.msg || "")}, ${fmtWhen(x.at)}">${sticker(x.k)}</button></li>`).join("")}</ul>`;
// sticker nuovi: arrivano uno alla volta a tutto schermo, poi restano nella raccolta (Progressi)
let stkOpen = false;
function showStickers(list, mark = true) {
  if (!list.length || stkOpen || introOn || !$sheet.hidden) return;
  stkOpen = true;
  const opener = document.activeElement;
  const box = document.createElement("div");
  box.className = "stk-show";
  box.setAttribute("role", "dialog"); box.setAttribute("aria-modal", "true"); box.setAttribute("aria-labelledby", "stkT");
  document.body.appendChild(box); $root.inert = true;
  let i = 0;
  const draw = () => {
    const x = list[i], last = i === list.length - 1;
    box.innerHTML = `<div class="stk-card">
      <div class="confetti" aria-hidden="true">${Array.from({ length: 16 }, (_, k) => `<i style="--k:${k}"></i>`).join("")}</div>
      <div class="stk-big">${sticker(x.k)}</div>
      <p class="stk-from">${list.length > 1 ? `${i + 1} di ${list.length} · ` : ""}${cref("da")} · ${fmtWhen(x.at)}</p>
      <h2 id="stkT" tabindex="-1">${esc(x.msg || STICKER_MSG[x.k])}</h2>
      <button type="button" class="btn wide" data-stk="next">${last ? "Grazie!" : "Avanti"}</button></div>`;
    box.querySelector("#stkT").focus({ preventScroll: true });
    bounce(box.querySelector(".stk-big"), { opacity: [0, 1], transform: ["scale(.2) rotate(-35deg)", "scale(1) rotate(-4deg)"] });
    if (mark) markSeen([x.id]);
  };
  const close = () => { ghost(box, (g) => move(g, { opacity: [1, 0] }, { duration: 0.2, ease: "easeOut" })); box.remove(); $root.inert = false; stkOpen = false; document.removeEventListener("keydown", esc_); if (opener && document.contains(opener)) opener.focus({ preventScroll: true }); };
  const esc_ = (e) => { if (e.key === "Escape") close(); };
  box.addEventListener("click", (e) => { if (e.target.closest("[data-stk=next]")) { if (i < list.length - 1) { i++; draw(); } else close(); } });
  document.addEventListener("keydown", esc_);
  draw();
}

// ---------------------------------------------------------- presentazione al primo avvio (nuova versione)
// Una volta per ruolo su questo telefono (pg_intro = {s, c}); si rivede da Profilo / Impostazioni.
const LS_INTRO = "pg_intro";
let introOn = false;
const introSeen = (r) => { try { return !!(JSON.parse(localStorage.getItem(LS_INTRO)) || {})[r]; } catch { return true; } };
function markIntro(r) { try { const o = JSON.parse(localStorage.getItem(LS_INTRO) || "{}") || {}; o[r] = 1; localStorage.setItem(LS_INTRO, JSON.stringify(o)); } catch {} }
const standalone = () => navigator.standalone === true || matchMedia("(display-mode: standalone)").matches;
// vero se la presentazione sta per aprirsi: chi chiama (sticker) aspetta che si chiuda
function maybeIntro(r) {
  if (introOn || introSeen(r)) return introOn;
  introOn = true;
  setTimeout(() => {
    if (!$sheet.hidden || askOpen() || tourOn() || stkOpen || !document.contains($root.querySelector(".dock"))) { introOn = false; return; }
    showIntro(r);
  }, 450);
  return true;
}
function showIntro(r, opener = null) {
  introOn = true;
  const slides = INTRO[r].filter((x) => !(x[4] === "home" && standalone()));
  const box = document.createElement("div");
  box.id = "intro"; box.className = "intro";
  box.setAttribute("role", "dialog"); box.setAttribute("aria-modal", "true"); box.setAttribute("aria-labelledby", "introT");
  document.body.appendChild(box); $root.inert = true;
  let i = 0, dir = "";
  const draw = () => {
    const [ic, c, t, txt] = slides[i], n = slides.length, last = i === n - 1;
    box.innerHTML = `<div class="intro-card" data-dir="${dir}">
      <div class="intro-top"><p class="intro-n">${i + 1} di ${n}</p>${last ? "" : `<button type="button" class="btn ghost sm" data-in="skip">Salta</button>`}</div>
      <div class="intro-art" style="--c:var(${c})" aria-hidden="true"><span class="intro-ic">${icon(ic)}</span><i></i><i></i><i></i></div>
      <h2 id="introT" tabindex="-1">${t}</h2><p class="intro-p">${txt}</p>
      <div class="intro-dots" aria-hidden="true">${slides.map((_, k) => `<i class="${k === i ? "on" : ""}"></i>`).join("")}</div>
      <div class="sheet-btns">${i ? `<button type="button" class="btn ghost" data-in="prev">Indietro</button>` : `<span></span>`}
        <button type="button" class="btn" data-in="next">${last ? "Inizia" : "Avanti"}</button></div>
      ${last && helpFor().some(([k]) => $root.querySelector(`[data-help="${k}"]`)) ? `<button type="button" class="btn ghost wide" data-in="show">${icon("help")} Mostrami sulla pagina</button>` : ""}
    </div>`;
    box.querySelector("#introT").focus({ preventScroll: true });
  };
  const go_ = (d) => { const j = i + d; if (j < 0) return; if (j >= slides.length) return close(); dir = d > 0 ? "r" : "l"; i = j; draw(); };
  const close = (then) => {
    box.remove(); $root.inert = false; introOn = false; markIntro(r);
    document.removeEventListener("keydown", key, true);
    if (then === "show") return ACTIONS["help-tour"]();
    const el = opener && document.contains(opener) ? opener : $root.querySelector('[data-act="help"]');
    if (el) restoreFocus(el);
    if (r === "s") stickerCheck();
  };
  const key = (e) => {
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); }
    else if (e.key === "ArrowRight" && !e.target.closest("input")) go_(1);
    else if (e.key === "ArrowLeft" && !e.target.closest("input")) go_(-1);
  };
  box.addEventListener("click", (e) => {
    const b = e.target.closest("[data-in]"); if (!b) return;
    const a = b.dataset.in;
    if (a === "next") go_(1); else if (a === "prev") go_(-1); else if (a === "skip") close(); else if (a === "show") close("show");
  });
  // scorrere col dito: solo un aiuto in più, i pulsanti restano
  let x0 = null;
  box.addEventListener("pointerdown", (e) => { x0 = e.clientX; });
  box.addEventListener("pointerup", (e) => { if (x0 === null) return; const dx = e.clientX - x0; x0 = null; if (Math.abs(dx) > 60 && !e.target.closest("button")) go_(dx < 0 ? 1 : -1); });
  document.addEventListener("keydown", key, true);
  draw();
}
// sticker nuovi dell'alunno: a tutto schermo uno alla volta (dopo la presentazione, se è aperta)
function stickerCheck() {
  const s = S.student;
  if (!s || !S.page.startsWith("s-")) return;
  const seen = seenStickers(), fresh = myStickers(s).filter((x) => !seen.has(x.id)).reverse();
  if (fresh.length) setTimeout(() => showStickers(fresh), 350);
}

function renderStudent(view = "oggi") {
  if (isDragging()) { S.pendingRender = () => renderStudent(view); return; }
  const s = S.student;
  const page = view === "impara" && S.learn ? "s-lezione" : `s-${view}`;
  // Impara non dipende dai dati dell'alunno: un aggiornamento (sticker, scheda) non ridisegna la pagina né le tracce animate
  if (view === "impara" && !animateNext && S.page === page && $root.querySelector("[data-learn]")) { stickerCheck(); return; }
  S.page = page;
  let body = "";
  if (view === "impara") body = learnPage(s);
  else if (view === "progressi") {
    const items = (s.progress || []).length, dn = (s.progress || []).filter((x) => x.status === "done").length;
    const stk = myStickers(s);
    body = `${head("Progressi", `Livello ${LEVEL_LABEL[lvlOf(s) || "base"].toLowerCase()}`, helpBtn())}
    ${stk.length ? sect("hStickers", "I tuoi sticker", `${stickerWall(stk, "s-stk")}<p class="muted small">Tocca uno sticker per rivederlo.</p>`) : ""}
    ${!items ? `<div class="card">${empty("chart", "Ancora nessun elemento", "Qui vedrai gli elementi tecnici e a che punto sei.")}</div>` : `<div class="card sum-card" data-help="sum"><div class="big-pct"><b>${pct(s)}%</b><span>${items ? `${dn} di ${items} elementi completati` : "Ancora nessun elemento"}</span></div>${progressBar(s)}</div>
    <div class="card" aria-label="Elementi" data-help="list">${progressList(s.progress, "student")}</div>`}`;
  } else if (view === "profilo") {
    body = `${head("Profilo", "Dati e impostazioni", helpBtn())}
    <div class="card profile" data-help="profile"><div class="prof-h">${avatar(s, " lg")}
      <div class="grow"><h2>${esc(s.name)}</h2><small>Livello ${LEVEL_LABEL[lvlOf(s) || "base"].toLowerCase()}${s.coach ? ` · Allenatrice: ${esc(s.coach)}` : ""}</small></div></div>
      ${s.bio ? `<p class="bio">${esc(s.bio)}</p>` : ""}</div>
    ${sect("hSet", "Impostazioni", `<ul class="menu">
      <li><button type="button" class="mi" data-act="a11y">${icon("a11y")}<span>Accessibilità</span>${icon("chevron", "chev")}</button></li>
      <li><button type="button" class="mi" data-act="intro" data-help="intro">${icon("help")}<span>Rivedi la presentazione</span>${icon("chevron", "chev")}</button></li>
      <li><button type="button" class="mi danger-row" data-act="s-logout" aria-describedby="logoutHelp">${icon("logout")}<span>Scollega questo telefono</span></button>
        <small class="mi-help" id="logoutHelp">Per rientrare ti servirà di nuovo il codice dell'invito.</small></li></ul>`, "", "plain")}`;
  } else body = studentToday(s);
  paint(`${demoBanner()}${body}${tabbar(studentTabs(), view)}`);
  if (!maybeIntro("s")) stickerCheck();
}

// ---------------------------------------------------------- Impara (solo modalità sviluppo per ora)
const LEARN_NOTE = `<p class="learn-note">${icon("alert")}<span>Spiegazioni indicative: segui sempre le indicazioni della tua allenatrice.</span></p>`;
function learnPage(s) {
  const mine = new Map((s.progress || []).map(normItem).map((i) => [itemKey(i), i.status]));
  const l = lessonById(S.learn);
  if (!l) {
    const row = (x) => { const st = mine.get(itemKey({ name: x.name }));
      return `<li><a class="srow" href="#/impara/${x.id}"><span class="help-ic" aria-hidden="true">${icon(x.id === "pattino" ? "skate" : x.id === "cadere" ? "help" : "book")}</span>
        <span class="txt"><b>${esc(x.name)}</b><small>${esc(x.sum)}</small>${st ? `<small class="lstat">${icon(st)} Nel tuo programma: ${STATUS[st].toLowerCase()}</small>` : ""}</span>${icon("chevron", "chev")}</a></li>`; };
    return `<div data-learn="list">${head("Impara", "Tecnica ed esercizi", helpBtn())}
      ${LEARN_NOTE}
      ${LEARN_GROUPS.map(([g, t], k) => sect(`hL${g}`, t, `<ul class="rows">${LESSONS.filter((x) => x.group === g).map(row).join("")}</ul>`, "", "card plainlist")).join("")}</div>`;
  }
  const i = LESSONS.indexOf(l), prev = LESSONS[i - 1], next = LESSONS[i + 1], st = mine.get(itemKey({ name: l.name }));
  const grp = LEARN_GROUPS.find(([g]) => g === l.group)?.[1] || "";
  return `<div data-learn="${l.id}">${head(esc(l.name), grp, helpBtn(), `<a href="#/impara" class="icon" data-help="back" aria-label="Torna a Impara">${icon("back")}</a>`)}
    <div class="card" data-help="intro"><p class="learn-intro">${l.intro}</p>${st ? `<p class="lstat">${icon(st)} Nel tuo programma: ${STATUS[st].toLowerCase()}</p>` : ""}</div>
    ${l.visual ? sect("hLvis", l.parts ? "Com'è fatto" : "Sul ghiaccio, visto dall'alto", `${l.visual}
      ${l.parts ? `<ol class="parts">${l.parts.map(([t, d]) => `<li><b>${t}</b> ${d}</li>`).join("")}</ol>` : ""}`) : ""}
    ${l.visual2 ? sect("hLfili", "I due fili", `${l.visual2}<p class="learn-intro">${l.intro2}</p>`) : ""}
    ${l.steps ? sect("hLsteps", "Passo per passo", `<ol class="lsteps">${l.steps.map(([t, art], k) => `<li><span class="lstep-art">${art}</span>
      <p><b class="lstep-n">${k + 1}</b>${t}</p></li>`).join("")}</ol>`) : ""}
    ${sect("hLerr", "Errori da evitare", `<ul class="lerr">${l.errors.map((e) => `<li>${icon("alert")}<span>${e}</span></li>`).join("")}</ul>`)}
    ${sect("hLtip", "Consiglio", `<p class="learn-intro">${l.tip}</p>`, "", "card ltip")}
    ${LEARN_NOTE}
    <nav class="lnav" aria-label="Altre lezioni" data-help="lnav">${prev ? `<a class="btn ghost" href="#/impara/${prev.id}">${icon("back")} ${esc(prev.name)}</a>` : "<span></span>"}
      ${next ? `<a class="btn ghost" href="#/impara/${next.id}">${esc(next.name)} ${icon("arrow")}</a>` : ""}</nav></div>`;
}

// mode: "student" (spunta), "coach" (apre la modifica), "reorder" (solo lettura + frecce)
function checkRow(x, val, mode) {
  const on = !!val;
  const inner = `<span class="box" aria-hidden="true">${on ? icon("check") : ""}</span>
    <span class="txt"><b>${esc(x.title)}</b>${x.detail ? `<small>${esc(x.detail)}</small>` : ""}
    ${on && typeof val === "number" ? `<small class="when">Fatto ${fmtWhen(val)}</small>` : ""}</span>`;
  if (mode === "student") {
    return `<li><button class="check ${on ? "on" : ""}" data-act="s-check" data-id="${x.id}" aria-pressed="${on}">${inner}</button></li>`;
  }
  if (mode === "coach") {
    return `<li data-id="${x.id}"><button class="check coach ${on ? "on" : ""}" data-act="c-edit-ex" data-id="${x.id}">${inner}
      <span class="sr">${on ? "Spuntato dall'alunno." : "Non ancora spuntato."} Tocca per modificare.</span>${icon("chevron", "chev")}</button></li>`;
  }
  return `<div class="check ro ${on ? "on" : ""}">${inner}<span class="sr">${on ? "Spuntato." : ""}</span></div>`;
}

function progressBar(s) {
  return `<div class="bar" aria-hidden="true"><span style="width:${pct(s)}%"></span></div>`;
}

const stPill = (st) => `${icon(st)}<span>${STATUS[st]}</span>`;

const groupKey = (i) => `${i.level}|${i.cat}`;
// livelli → categorie → elementi (gli elementi arrivano già normalizzati: nessuno resta fuori)
function groups(items) {
  return LEVELS.map(([lv, label]) => {
    const inLv = items.filter((i) => i.level === lv);
    return { lv, label, cats: CATEGORIES.filter((c) => inLv.some((i) => i.cat === c)).map((c) => ({ cat: c, items: inLv.filter((i) => i.cat === c) })) };
  }).filter((g) => g.cats.length);
}
const legend = () => `<p class="legend" aria-hidden="true">${Object.keys(STATUS).map((k) =>
  `<span class="lg"><span class="st-ic xs ${k}">${icon(k)}</span>${STATUS[k]}</span>`).join("")}</p>`;
const arrows = (kind, id, title, i, n) =>
  `<button class="icon sm" data-act="c-move" data-kind="${kind}" data-id="${id}" data-d="-1" aria-label="Sposta su: ${esc(title)}" ${i ? "" : "disabled"}>${icon("up")}</button>
   <button class="icon sm" data-act="c-move" data-kind="${kind}" data-id="${id}" data-d="1" aria-label="Sposta giù: ${esc(title)}" ${i < n - 1 ? "" : "disabled"}>${icon("down")}</button>`;

// mode: "student" (sola lettura), "coach" (stato a destra + modifica), "reorder" (frecce)
function progressList(raw, mode) {
  const items = (raw || []).map(normItem);
  if (!items.length) return `<p class="muted">${mode === "student" ? "Ancora nessun elemento." : "Nessun elemento. Aggiungine uno."}</p>`;
  return `${mode === "reorder" ? "" : legend()}${groups(items).map((g) => `
    <h3 class="lvl">${g.label}</h3>
    ${g.cats.map((c) => `<h4 class="cat">${esc(c.cat)}</h4>
    <ul class="prog" ${mode === "student" ? "" : `data-drag="prog" data-group="${g.lv}|${esc(c.cat)}"`}>${c.items.map((i, k) => progRow(i, mode, k, c.items.length)).join("")}</ul>`).join("")}`).join("")}`;
}
function progRow(i, mode, k, n) {
  const meta = `${i.status === "done" && i.date ? `<small>Completato il ${fmtLong(i.date)}</small>` : ""}
    ${i.note ? `<small class="note">${esc(i.note)}</small>` : ""}`;
  const how = mode === "student" && be.dev && lessonFor(i.name);
  const txt = `<span class="txt"><b>${esc(i.name)}</b>${meta}${how ? `<a class="more how" href="#/impara/${how.id}">${icon("book")} Come si fa</a>` : ""}</span>`;
  if (mode === "coach") return `<li data-id="${i.id}">
      <button class="rowbtn" data-act="c-edit-prog" data-id="${i.id}">${txt}<span class="sr">Modifica livello, stato, data e note</span></button>
      <button class="st-ic ${i.status}" data-nodrag data-act="c-cycle" data-id="${i.id}"
        aria-label="${esc(i.name)}: ${STATUS[i.status]}. Tocca per passare a ${STATUS[NEXT[i.status]]}">${icon(i.status)}</button></li>`;
  if (mode === "reorder") return `<li data-id="${i.id}"><div class="rowbtn ro">${txt}</div><div class="ops" data-nodrag>${arrows("prog", i.id, i.name, k, n)}</div></li>`;
  return `<li>${txt}<span class="st-ic ${i.status}">${icon(i.status)}<span class="sr">${STATUS[i.status]}</span></span></li>`;
}
// nuovo ordine dopo un trascinamento: la scheda intera, oppure le sole posizioni di un gruppo dei progressi
async function applyOrder(kind, group, ids, id, to) {
  if (kind === "home") return homeMove(ids, id, to);
  const s = cur();
  if (!s) return;
  if (kind === "plan") {
    const by = Object.fromEntries((s.plan || []).map((x) => [x.id, x]));
    const plan = ids.map((k) => by[k]).filter(Boolean);
    if (plan.length !== (s.plan || []).length) return;
    pendingFocus = `[data-act="c-edit-ex"][data-id="${id}"]`; flashSel = `li[data-id="${id}"]`;
    await be.updateStudent(s.code, { plan });
    return toast(`${by[id].title}: posizione ${to + 1} di ${plan.length}`);
  }
  const arr = (s.progress || []).map(normItem);
  const slots = arr.map((x, k) => (groupKey(x) === group ? k : -1)).filter((k) => k >= 0);
  const by = Object.fromEntries(arr.map((x) => [x.id, x]));
  if (slots.length !== ids.length || ids.some((k) => !by[k] || groupKey(by[k]) !== group)) return;
  slots.forEach((k, j) => { arr[k] = by[ids[j]]; });
  pendingFocus = `[data-act="c-edit-prog"][data-id="${id}"]`; flashSel = `li[data-id="${id}"]`;
  await be.updateStudent(s.code, { progress: arr });
  toast(`${by[id].name}: posizione ${to + 1} di ${slots.length}`);
}
const reorderBtn = (tab, on) => `<button class="btn ghost sm" data-act="c-reorder" data-tab="${tab}" aria-pressed="${on}">${icon(on ? "check" : "reorder")} ${on ? "Fine" : "Riordina"}</button>`;
const lvlOf = (s) => normLevel(s.level);

// ======================================================== ALLENATRICE
function routeCoach(view, tab) {
  let stu = null, met = null;
  loading(); step("verifica del telefono");
  unsub.push(() => { stu && stu(); met && met(); });
  unsub.push(be.onCoachAuth((u) => {
    S.coach = u;
    if (u && u.error) bootErr = String(u.error.code || u.error.message || u.error).slice(0, 200);
    if (stu) { stu(); stu = null; }
    if (met) { met(); met = null; }
    if (!u || !u.isCoach) { if (u && !u.error && !be.dev) localStorage.removeItem(LS_ROLE); return renderCoachLogin(u); }
    if (!be.dev) localStorage.setItem(LS_ROLE, "coach");
    loading(); step("lettura degli alunni e del calendario");
    let gotS = false, gotM = false;
    const draw = () => {
      if (!gotS || !gotM) return step(gotS ? "lettura del calendario" : "lettura degli alunni");
      try { step("disegno della pagina"); renderCoach(view, tab); }
      catch (e) { console.error(e); onBootErr(e); if (isLoading()) stuck(); return; }
      cleanPast(); maybeIntro("c");
    };
    stu = be.watchStudents((list) => {
      S.students = list.sort((a, b) => a.name.localeCompare(b.name, "it"));
      gotS = true; draw();
    }, (e) => {
      console.error(e);
      $root.innerHTML = `<div class="center"><p>Accesso negato o errore di rete.</p>
        <button class="btn" onclick="location.reload()">Riprova</button></div>`;
    });
    // gruppi e allenamenti: se la regola del database non è ancora aggiornata, il resto funziona lo stesso
    met = be.watchMeta((m, info) => { S.meta = normMeta(m); S.metaErr = false; S.metaCache = !!(info && info.fromCache); gotM = true; draw(); },
      (e) => { console.warn(e); S.meta = emptyMeta(); S.metaErr = true; gotM = true; draw(); });
  }));
}
function renderCoach(view, tab) {
  if (isCode(view)) return renderCoachStudent(view, tab);
  if (view === "alunni") return renderCoachList();
  if (view === "calendario") return renderCoachMonth();
  if (view === "statistiche") return renderCoachStats();
  if (view === "storico") return renderHistory();
  return renderCoachHome();
}
// nuova versione: allenamenti e lezioni dei giorni passati si cancellano da soli, una volta per sessione,
// solo con i dati arrivati dal server (una copia vecchia dalla cache potrebbe cancellare modifiche fatte da un altro telefono)
function cleanPast() {
  if (S.cleaned || S.metaErr || S.metaCache) return;
  S.cleaned = true;
  const t0 = today();
  if (S.meta.trainings.some((t) => t.date < t0) || S.meta.slots.some((t) => t.date < t0)) saveMeta(S.meta).catch((e) => console.warn(e));
}

function renderCoachLogin(u) {
  const uid = u && u.uid;
  paint(`${demoBanner()}
  <div class="hero">${logo()}<h1>Area allenatrice</h1>
    <p>Questo telefono non è ancora abilitato. Non servono email né password.</p></div>
  ${be.demo ? `<div class="card"><button class="btn wide" data-act="c-demo">Entra (demo)</button></div>` : `
  <form class="card" id="trForm">
    <h2 class="h3">Hai già l'app su un altro telefono?</h2>
    <p class="muted small" id="trHelp">Sul vecchio telefono apri Impostazioni → “Aggiungi un dispositivo” e scrivi qui il codice (vale 15 minuti).</p>
    <label for="trIn" class="sr">Codice di trasferimento</label>
    <input id="trIn" class="code-in" autocomplete="off" autocapitalize="characters" spellcheck="false" placeholder="XXXX-XXXX-XXXX" maxlength="20" aria-describedby="trHelp">
    <button class="btn wide" type="submit">Abilita questo telefono</button>
  </form>
  ${uid ? `<details class="card setup">
    <summary class="h3">Primo telefono (solo la prima volta)</summary>
    <p class="muted small">Chi ha creato il progetto Firebase aggiunge questo ID nella raccolta <b>coaches</b> (vedi guida). Dopo non serve più.</p>
    <div class="bigcode small-code">${esc(uid)}</div>
    <button class="btn ghost wide" data-act="c-copy-id" data-id="${esc(uid)}">${icon("link")} Copia ID</button>
  </details>` : `<p class="err">${u && u.error ? "Connessione non riuscita. Riprova." : ""}</p>`}`}
  <p class="foot"><a href="#">${icon("back")} Torna alla schermata alunno</a></p>
  <p class="foot"><button class="linkbtn" data-act="a11y">${icon("a11y")} Accessibilità</button></p>`);
  const trForm = document.getElementById("trForm");
  if (trForm) trForm.onsubmit = async (e) => {
    e.preventDefault();
    const t = normCode(document.getElementById("trIn").value);
    if (t.length !== CODE_LEN) return oops("Il codice ha 12 caratteri");
    try { await be.redeemTransfer(t); route(); }
    catch (err) { console.error(err); oops("Codice non valido o scaduto"); }
  };
}

// ---------------------------------------------------------- parti comuni dell'area allenatrice
const coachTop = (title, eyebrow) => head(title, eyebrow, `<div class="top-acts">${helpBtn()}<button class="icon" data-act="c-settings" data-help="settings" aria-label="Impostazioni">${icon("settings")}</button></div>`);
// barra flottante: Oggi / Alunni / Calendario (+ azione principale della schermata)
const COACH_TABS = [["#/coach", "home", "Oggi", ""], ["#/coach/alunni", "users", "Alunni", "alunni"], ["#/coach/calendario", "calendar", "Calendario", "calendario"]];
const bnav = (on, action = "") => tabbar(COACH_TABS, on, action, S.metaErr ? {} : { "": inbox().length });
const fab = (act, label, ic = "plus") => `<button class="fab" data-act="${act}" data-help="fab" aria-label="${label}">${icon(ic)}</button>`;
const metaWarn = () => S.metaErr ? `<div class="card warn" role="note"><b>Gruppi e allenamenti non disponibili.</b>
  <p class="small">Va aggiornata la regola di sicurezza del database (Firestore → Regole): vedi la guida.</p></div>` : "";
const upcoming = () => sortTrainings(S.meta.trainings.filter((t) => t.date >= today()));
const nameOf = (code) => (S.students.find((x) => x.code === code) || {}).name || "Alunno eliminato";
const upSlots = () => sortTrainings(S.meta.slots.filter((t) => t.date >= today()));
// richieste e disdette degli alunni, da confermare con un tocco
function inbox() {
  const out = [];
  for (const s of S.students) for (const [id, r] of Object.entries(s.reqs || {})) {
    const t = S.meta.slots.find((x) => x.id === id);
    if (!r || !t || t.date < today()) continue;
    if (r.cancel && t.who === s.code) out.push({ kind: "cancel", s, t, at: r.cancel });
    else if (!r.cancel && !r.st && !t.who) out.push({ kind: "req", s, t, at: r.at || 0 });
  }
  return out.sort((a, b) => byWhen(a, b) || a.at - b.at);
}
const whoOf = (t) => (t.group ? groupName(S.meta, t.group) || "Gruppo eliminato" : "Tutti");
const inGroup = (id) => S.students.filter((s) => (s.group || "") === id).length;
const nAlunni = (n) => plural(n, "alunno", "alunni");

// riga di un allenamento; con act diventa un pulsante che apre la modifica
function trRow(t, who, act) {
  if (t.dur) who = `${who} · ${t.dur} min`; // lezioni private: durata nella seconda riga
  const inner = `<span class="date" aria-hidden="true"><b>${dayNum(t.date)}</b><small>${monShort(t.date)}</small></span>
    <span class="txt"><b>${fmtDay(t.date)}${t.time ? ` · ${esc(t.time)}` : ""}</b>
      <small>${esc(who)}${t.place ? ` · ${esc(t.place)}` : ""}</small>${t.note ? `<small class="note">${esc(t.note)}</small>` : ""}</span>`;
  return act ? `<li><button class="tr" data-act="${act}" data-id="${t.id}">${inner}<span class="sr">Tocca per modificare</span>${icon("chevron", "chev")}</button></li>`
    : `<li><div class="tr">${inner}</div></li>`;
}

// riga di diagnosi (solo iPhone dalla Home): dice se la correzione dell'altezza è attiva
function screenInfo() {
  const p = document.createElement("div");
  p.style.cssText = "position:fixed;visibility:hidden;padding-top:env(safe-area-inset-top)";
  document.body.appendChild(p);
  const top = parseFloat(getComputedStyle(p).paddingTop) || 0; p.remove();
  const sa = matchMedia("(display-mode: standalone)").matches ? "sì" : "no";
  return `${screen.width}×${screen.height} · pagina ${innerHeight} · alto ${top} · documento ${document.documentElement.scrollHeight} · min ${getComputedStyle(document.documentElement).minHeight} · Home ${sa}`;
}

function inboxRow({ kind, s, t }) {
  const when = `${fmtDay(t.date)}${t.time ? ` · ${esc(t.time)}` : ""}`;
  return `<li><div class="tr"><span class="date" aria-hidden="true"><b>${dayNum(t.date)}</b><small>${monShort(t.date)}</small></span>
    <span class="txt"><b>${esc(s.name)}</b><small>${kind === "cancel" ? "Ha disdetto la lezione del" : "Chiede una lezione"} ${when}</small></span></div>
    <span class="row-btns">${kind === "cancel"
      ? `<button class="btn sm" data-act="c-lr-free" data-code="${s.code}" data-id="${t.id}">Libera l'orario<span class="sr"> del ${when}</span></button>`
      : `<button class="btn sm" data-act="c-lr-ok" data-code="${s.code}" data-id="${t.id}">Conferma<span class="sr"> la lezione di ${esc(s.name)}</span></button>
         <button class="btn sm ghost" data-act="c-lr-no" data-code="${s.code}" data-id="${t.id}">Rifiuta<span class="sr"> la lezione di ${esc(s.name)}</span></button>`}</span></li>`;
}

// ---------------------------------------------------------- Home (dashboard)
// numeri riassuntivi (Home e Statistiche): alunni, media dei progressi, attivi con la scheda negli ultimi 7 giorni
function numbers() {
  const list = S.students, n = list.length, since = Date.now() - 7 * 864e5;
  return { n, avg: n ? Math.round(list.reduce((a, s) => a + pct(s), 0) / n) : 0,
    active: list.filter((s) => (s.checksAt || 0) >= since && checksDone(s) > 0).length };
}

// ---------------------------------------------------------- Kiss & Cry (Fase 1 di PIANO.md, per tutti dal 22/12)
// Stile dell'app (classe .kc su <html>, in index.html): Bricolage Grotesque + Inter, codice colori "un colore, un significato"
// (azzurro allenamento, verde acqua lezione privata, tratteggio orario libero, viola azione, oro festa, rosso errori).
// Home allenatrice: da confermare → calendario della settimana a colonne orarie → pass + giorni → numeri.
// Oggi dell'alunno: per te → calendario → pass → scheda. Il "pass di gara" è sempre il prossimo appuntamento.
const helpFor = () => HELP[S.page] || [];
// [nome intero (letto da VoiceOver), icona, nome corto della pillola]
const KIND = { t: ["Allenamento", "users", "Allenamento"], l: ["Lezione privata", "user", "Privata"], f: ["Orario libero", "free", "Libero"] };
const kpill = (k) => `<span class="kpill k-${k}">${icon(KIND[k][1])}<span aria-hidden="true">${KIND[k][2]}</span><span class="sr">${KIND[k][0]}</span></span>`;
const minsOf = (hm) => { const [h, m] = String(hm || "0:0").split(":").map(Number); return (h || 0) * 60 + (m || 0); };
const durOf = (t) => t.dur || 60; // allenamenti: 60 minuti finché non hanno una durata
// "Oggi", "Domani" o il giorno della settimana
const dayWord = (d) => (d === today() ? "Oggi" : d === addDays(1) ? "Domani" : cap(parseDate(d).toLocaleDateString("it-IT", { weekday: "long" })));
const dayRest = (d) => (d === today() || d === addDays(1) ? parseDate(d).toLocaleDateString("it-IT", { weekday: "long", day: "numeric" })
  : parseDate(d).toLocaleDateString("it-IT", { day: "numeric", month: "long" }));
const reqN = (t) => S.students.filter((s) => s.reqs && s.reqs[t.id] && !s.reqs[t.id].st && !s.reqs[t.id].cancel).length;
function coachItems() {
  const off = !!S.metaErr;
  return [...upcoming().map((t) => ({ t, k: "t", name: whoOf(t), act: off ? "" : "c-edit-tr",
      det: [nAlunni(t.group ? inGroup(t.group) : S.students.length), t.place].filter(Boolean).join(" · ") })),
    ...upSlots().map((t) => { const n = reqN(t);
      // orario libero: la pillola dice già «Libero», il titolo dice se qualcuno l'ha chiesto
      return { t, k: t.who ? "l" : "f", name: t.who ? nameOf(t.who) : n ? plural(n, "richiesta", "richieste") : "Nessuno l'ha ancora chiesto",
        act: off ? "" : "c-edit-slot", det: t.place || "" }; })].sort(byWhen);
}
function studentItems(s) {
  const t0 = today(), coachN = (s.coach || "").trim();
  return [...(s.sched || []).map((t) => ({ t, k: "t", name: t.gname || "Tutti", act: "", det: t.place || "" })),
    ...(s.lessons || []).map((t) => { const off = s.reqs && s.reqs[t.id] && s.reqs[t.id].cancel;
      return { t, k: "l", name: coachN ? `Con ${coachN}` : "Lezione privata", act: "s-lesson", det: [off ? "Disdetta inviata" : "", t.place].filter(Boolean).join(" · ") }; })]
    .filter((x) => x.t.date >= t0).sort(byWhen);
}
// riga di un appuntamento: ora grande, durata, tipo scritto, con chi, dettagli
function kapRow(x) {
  const inner = `<span class="kap-t"><b>${esc(x.t.time || "–")}</b><small>${x.k === "t" && !x.t.dur ? "" : fmtMins(durOf(x.t))}</small></span>
    <span class="kap-x">${kpill(x.k)}<b>${esc(x.name)}</b>${x.det ? `<small>${esc(x.det)}</small>` : ""}${x.t.note ? `<small class="note">${esc(x.t.note)}</small>` : ""}${x.hint ? `<small class="kap-hint">${icon("edit")} ${x.hint}</small>` : ""}</span>`;
  return x.act ? `<li><button class="kap" data-act="${x.act}" data-id="${x.t.id}">${inner}<span class="sr">, ${x.when || fmtDay(x.t.date, true)}. Tocca per aprire</span>${icon("chevron", "chev")}</button></li>`
    : `<li><div class="kap">${inner}<span class="sr">, ${fmtDay(x.t.date, true)}</span></div></li>`;
}
// giorni dopo il pass: una carta per giorno con le sue righe
function dayCards(list) {
  const days = [...new Set(list.map((x) => x.t.date))];
  return days.map((d) => `<div class="card kday"><p class="kday-h"><b>${dayWord(d)}</b> ${dayRest(d)}</p>
    <ul class="kaps">${list.filter((x) => x.t.date === d).map(kapRow).join("")}</ul></div>`).join("");
}
// pass di gara: il prossimo appuntamento, con la matrice (con chi, dove) separata da una linea tratteggiata
function passCard(x, coach) {
  const t = x.t, end = t.time && t.dur ? addMin(t.time, t.dur) : "";
  const who = x.k === "t" ? `<span class="pass-av" aria-hidden="true">${icon("users")}</span><span class="pass-l">Gruppo<b>${esc(x.name)}</b></span>`
    : x.k === "f" ? `<span class="pass-av free" aria-hidden="true">${icon("free")}</span><span class="pass-l">Richieste<b>${reqN(t) || "nessuna"}</b></span>`
    : coach ? `<span class="pass-av" aria-hidden="true">${esc([...x.name][0] || "?").toUpperCase()}</span><span class="pass-l">con<b>${esc(x.name)}</b></span>`
    : S.student && S.student.coach ? `<span class="pass-av" aria-hidden="true">${esc([...S.student.coach][0]).toUpperCase()}</span><span class="pass-l">con<b>${esc(S.student.coach)}</b></span>`
    : `<span class="pass-av" aria-hidden="true">${icon("user")}</span><span class="pass-l">Lezione<b>privata</b></span>`;
  const inner = `<span class="pass-m"><span class="pass-k">Prossimo appuntamento</span>
      <b class="pass-tm">${esc(t.time || dayNum(t.date))}</b>
      <span class="pass-s">${dayWord(t.date)}${t.date !== today() && t.date !== addDays(1) ? ` ${dayNum(t.date)}` : ""}${end ? ` · fino alle ${end}` : ""}${t.dur ? ` · ${fmtMins(t.dur)}` : ""}</span>
      ${kpill(x.k)}${t.note ? `<span class="pass-s note">${esc(t.note)}</span>` : ""}</span>
    <span class="pass-st">${who}${t.place ? `<span class="pass-l">Dove<b>${esc(t.place)}</b></span>` : ""}</span>`;
  return x.act ? `<button class="pass" data-act="${x.act}" data-id="${t.id}" data-help="feat">${inner}<span class="sr">Tocca per aprire</span></button>`
    : `<div class="pass" role="group" aria-label="Prossimo appuntamento" data-help="feat">${inner}</div>`;
}
// calendario della settimana: 7 colonne (da oggi), ogni appuntamento è un blocco alla sua ora.
// Tocco sulla colonna (i blocchi sono troppo piccoli per un dito): 1 appuntamento = si apre;
// più di uno = la colonna resta scelta e sotto compaiono le sue righe; giorno vuoto = nuovo appuntamento (solo allenatrice).
const WK_MAX = 26; // settimane avanti
function weekCal(items, coach) {
  const off = Math.min(Math.max(S.wk || 0, 0), WK_MAX), days = Array.from({ length: 7 }, (_, k) => addDays(off * 7 + k));
  const inWk = items.filter((x) => x.t.date >= days[0] && x.t.date <= days[6]);
  S.wkItems = inWk;
  if (S.wkSel && !days.includes(S.wkSel)) S.wkSel = "";
  let h0 = 9, h1 = 21;
  for (const x of inWk) if (x.t.time) { const s = minsOf(x.t.time) / 60; h0 = Math.min(h0, Math.floor(s / 3) * 3); h1 = Math.max(h1, Math.ceil((s + durOf(x.t) / 60) / 3) * 3); }
  h1 = Math.min(h1, 24);
  const span = h1 - h0, ticks = [];
  for (let h = h0; h <= h1; h += 3) ticks.push(h);
  const pos = (h) => `${Math.round(((h - h0) / span) * 1000) / 10}%`;
  const what = (x) => `${KIND[x.k][0].toLowerCase()}${x.t.time ? ` alle ${x.t.time}` : ""}${x.k === "l" && coach ? ` con ${x.name}` : ""}`;
  const cols = days.map((d, k) => {
    const list = inWk.filter((x) => x.t.date === d), dt = parseDate(d), tday = d === today();
    // blocchi vicini (anche solo a vista: il più corto è alto mezzo rem) stanno affiancati, mai uno sopra l'altro
    const minH = (0.5 / 7) * span * 60, timed = list.filter((x) => x.t.time).map((x) => ({ x, a: minsOf(x.t.time) })).sort((p, q) => p.a - q.a);
    for (const b of timed) b.z = b.a + Math.max(durOf(b.x.t), minH);
    let grp = [], end = -1;
    const lanes = (g) => { const ends = []; for (const b of g) { let i = ends.findIndex((e) => e <= b.a); if (i < 0) i = ends.length; ends[i] = b.z; b.lane = i; } for (const b of g) b.n = ends.length; };
    for (const b of timed) { if (b.a >= end && grp.length) { lanes(grp); grp = []; } grp.push(b); end = Math.max(end, b.z); }
    if (grp.length) lanes(grp);
    const blocks = timed.map((b) => { const w = 76 / b.n, l = 12 + b.lane * w;
      return `<i class="bk b-${b.x.k}" style="top:${pos(b.a / 60)};height:max(.5rem,${Math.round((durOf(b.x.t) / 60 / span) * 1000) / 10}%);left:${l + (b.n > 1 ? 1 : 0)}%;right:${100 - l - w + (b.n > 1 ? 1 : 0)}%"></i>`; }).join("");
    const lab = `${fmtDay(d, true)}: ${list.length ? list.map(what).join(", ") : "niente in programma"}`;
    const dead = !list.length && !coach;
    return `<button type="button" class="wk-c${tday ? " today" : ""}${list.length ? "" : " empty"}${S.wkSel === d ? " sel" : ""}" data-act="wk-day" data-d="${d}"
      aria-label="${esc(lab)}"${list.length > 1 ? ` aria-expanded="${S.wkSel === d}"` : ""}${dead ? ' aria-disabled="true"' : ""}>
      <span class="wk-h" aria-hidden="true"><small>${dt.toLocaleDateString("it-IT", { weekday: "short" }).replace(".", "")}</small><b>${dt.getDate()}</b></span>
      <span class="wk-tr" aria-hidden="true">${blocks}</span></button>`; }).join("");
  const gut = `<div class="wk-c wk-gut" aria-hidden="true"><span class="wk-h"><small>&nbsp;</small><b>&nbsp;</b></span>
    <span class="wk-tr">${ticks.map((h) => `<em style="top:${pos(h)}">${h}</em>`).join("")}</span></div>`;
  const n = (k) => inWk.filter((x) => x.k === k).length, nT = n("t"), nL = n("l"), nF = n("f");
  const mins = inWk.filter((x) => x.k !== "f").reduce((a, x) => a + durOf(x.t), 0);
  const parts = [nL && plural(nL, coach ? "lezione" : "lezione privata", coach ? "lezioni" : "lezioni private"), nT && plural(nT, "allenamento", "allenamenti"), nF && plural(nF, "orario libero", "orari liberi")].filter(Boolean);
  const sum = inWk.length ? `<b>${plural(inWk.length, "appuntamento", "appuntamenti")}</b> · ${parts.join(", ")}${mins ? ` · <b>${fmtMins(mins)}</b> in pista` : ""}`
    : off ? "Niente in programma in questa settimana." : "Niente in programma nei prossimi 7 giorni.";
  const d0 = parseDate(days[0]), d6 = parseDate(days[6]);
  const range = d0.getMonth() === d6.getMonth() ? `${d0.getDate()} – ${d6.getDate()} ${d6.toLocaleDateString("it-IT", { month: "long" })}`
    : `${d0.toLocaleDateString("it-IT", { day: "numeric", month: "short" }).replace(".", "")} – ${d6.toLocaleDateString("it-IT", { day: "numeric", month: "short" }).replace(".", "")}`;
  const selList = S.wkSel ? inWk.filter((x) => x.t.date === S.wkSel) : [];
  return `<div class="card wk" style="--n:${span / 3}">
    <div class="wk-top"><p class="wk-r">${range}</p><div class="wk-nav">
      <button type="button" class="icon" data-act="wk-move" data-d="-1" aria-label="Settimana prima"${off ? "" : " disabled"}>${icon("back")}</button>
      <button type="button" class="icon" data-act="wk-move" data-d="1" aria-label="Settimana dopo"${off >= WK_MAX ? " disabled" : ""}>${icon("arrow")}</button></div></div>
    <p class="wk-sum">${sum}</p>
    <div class="wk-g">${gut}${cols}</div>
    ${selList.length ? `<div class="wk-day"><p class="kday-h"><b>${dayWord(S.wkSel)}</b> ${dayRest(S.wkSel)}</p><ul class="kaps">${selList.map(kapRow).join("")}</ul></div>` : ""}
    <p class="wk-lg" aria-hidden="true"><span><i class="b-t"></i>Allenamento</span><span><i class="b-l"></i>Privata</span>${coach ? `<span><i class="b-f"></i>Libero</span>` : ""}</p></div>`;
}
const wkRedraw = () => (S.page === "c-home" ? renderCoachHome() : S.student ? renderStudent("oggi") : null);
// Home su misura: ognuno sceglie l'ordine delle sezioni e quali vedere (salvato solo su questo telefono, pg_home).
// "Modifica la Home": tieni premuto e trascina (drag.js) oppure frecce Su/Giù; spunta = mostrata.
// Da confermare e La tua scheda non si possono nascondere.
const LS_HOME = "pg_home";
const HOME_BLOCKS = {
  // [id, icona, nome, descrizione, fissa, nascosta all'inizio]
  c: [["inbox", "bell", "Da confermare", "Richieste e disdette delle lezioni private. Compare solo quando ce ne sono.", true],
    ["next", "clock", "Prossimi appuntamenti", "Il pass del prossimo e i giorni dopo."],
    ["month", "calendar", "Calendario del mese", "Il mese con i giorni delle private in evidenza."],
    ["cal", "calendar", "Settimana", "La settimana a colonne orarie.", false, true],
    ["stats", "chart", "I numeri", "Media dei progressi, alunni attivi, statistiche."]],
  s: [["perte", "gift", "Per te", "L'ultimo sticker ricevuto. Compare solo per due settimane."],
    ["cal", "calendar", "Calendario", "La tua settimana a colonne orarie."],
    ["next", "clock", "In arrivo", "Il pass del tuo prossimo appuntamento."],
    ["priv", "user", "Lezioni private", "Lezioni prenotate e richieste. Compare solo se fai lezioni private."],
    ["plan", "check", "La tua scheda", "Gli esercizi da spuntare.", true]],
};
function homePrefs(r) {
  let o = {};
  try { o = (JSON.parse(localStorage.getItem(LS_HOME)) || {})[r] || {}; } catch { o = {}; }
  const ids = HOME_BLOCKS[r].map((x) => x[0]), order = (o.order || []).filter((k) => ids.includes(k));
  // sezioni nuove: al loro posto dell'ordine iniziale; quelle "nascoste all'inizio" restano nascoste finché non si salva una scelta nuova (v2)
  ids.forEach((k, i) => { if (!order.includes(k)) { const prev = ids.slice(0, i).reverse().find((x) => order.includes(x)); order.splice(prev ? order.indexOf(prev) + 1 : 0, 0, k); } });
  const hide = o.v === 2 ? o.hide || [] : [...(o.hide || []), ...HOME_BLOCKS[r].filter((x) => x[5]).map((x) => x[0])];
  return { order, hide: [...new Set(hide)].filter((k) => ids.includes(k) && !HOME_BLOCKS[r].find((x) => x[0] === k)[4]) };
}
function saveHome(r, p) {
  try { const all = JSON.parse(localStorage.getItem(LS_HOME) || "{}") || {}; all[r] = { ...p, v: 2 }; localStorage.setItem(LS_HOME, JSON.stringify(all)); } catch { /* vale finché l'app è aperta */ }
  S.homeMem = { ...(S.homeMem || {}), [r]: p };
}
const homeOf = (r) => (S.homeMem && S.homeMem[r]) || homePrefs(r);
const homeRole = () => (S.page === "c-home" ? "c" : "s");
// le sezioni nell'ordine scelto (blocks: { id: html }, html vuoto = in questo momento non c'è)
const homeBody = (r, blocks) => { const p = homeOf(r); return p.order.filter((k) => !p.hide.includes(k)).map((k) => blocks[k] || "").join(""); };
const homeEditBtn = () => `<button type="button" class="btn ghost wide hm-open" data-act="hm-edit" data-help="hmedit">${icon("edit")} Modifica la Home</button>`;
function homeEditor(r) {
  const p = homeOf(r), n = p.order.length, by = Object.fromEntries(HOME_BLOCKS[r].map((x) => [x[0], x]));
  return `<section class="sect hm-ed" aria-labelledby="hHm"><div class="sec-h out"><h2 id="hHm">Modifica la Home</h2></div>
    <p class="hm-tip">Tieni premuto e trascina una sezione per cambiare l'ordine, oppure usa le frecce. Togli la spunta per nasconderla.</p>
    <ul class="hm-list" data-drag="home">${p.order.map((k, i) => { const [, ic, t, d, fixed] = by[k], off = p.hide.includes(k);
      return `<li data-id="${k}" class="card hm-it${off ? " off" : ""}"><span class="hm-grip" aria-hidden="true">${icon("reorder")}</span>
        <span class="hm-ic" aria-hidden="true">${icon(ic)}</span><span class="txt"><b>${t}</b><small>${off ? "Nascosta · " : ""}${d}</small></span>
        <span class="hm-btns" data-nodrag>
          <button type="button" class="icon" data-act="hm-move" data-id="${k}" data-d="-1" aria-label="Sposta su: ${t}"${i ? "" : " disabled"}>${icon("up")}</button>
          <button type="button" class="icon" data-act="hm-move" data-id="${k}" data-d="1" aria-label="Sposta giù: ${t}"${i < n - 1 ? "" : " disabled"}>${icon("down")}</button>
          ${fixed ? "" : `<button type="button" class="icon hm-vis" data-act="hm-vis" data-id="${k}" aria-pressed="${!off}" aria-label="Mostra nella Home: ${t}">${off ? "" : icon("check")}</button>`}</span></li>`; }).join("")}</ul>
    <div class="hm-foot"><button type="button" class="btn ghost" data-act="hm-reset">${icon("refresh")} Ordine iniziale</button>
      <button type="button" class="btn" data-act="hm-done">${icon("check")} Fine</button></div></section>`;
}
function renderCoachHome() {
  if (isDragging()) { S.pendingRender = () => renderCoachHome(); return; }
  const { n, avg, active } = numbers();
  const items = coachItems(), first = items[0], next = items.slice(1, 4), box = S.metaErr ? [] : inbox();
  S.page = "c-home";
  calInit();
  const blocks = {
    month: `${monthGrid()}${freeDays()}${kcDay(true)}`,
    inbox: box.length ? `<section class="sect" aria-labelledby="hInbox" data-help="inbox"><div class="sec-h out"><h2 id="hInbox">${icon("bell")}Da confermare<span class="kbadge" aria-label="${box.length} da confermare">${box.length}</span></h2></div>
      <ul class="kreqs">${box.map(kreqRow).join("")}</ul></section>` : "",
    cal: sect("hCal", "Calendario", weekCal(items, true), `<a class="more" href="#/coach/calendario">Mese${icon("chevron")}</a>`, "plain kcal"),
    next: sect("hNext", "Prossimi appuntamenti", first ? `${passCard(first, true)}${dayCards(next)}`
        : `<div class="card">${empty("calendar", "Nessun appuntamento in programma", "Tocca + per aggiungerne uno.")}</div>`,
      items.length > 4 ? `<a class="more" href="#/coach/calendario">Tutti${icon("chevron")}</a>` : "", "plain"),
    stats: `<section class="sect" aria-labelledby="hNum" data-help="stats"><div class="sec-h out"><h2 id="hNum">I numeri</h2></div>
      <div class="card knum"><p class="knum-k">Media progressi degli alunni</p>
        <p class="knum-big">${n ? `<span data-count="${avg}">${avg}</span><small>%</small>` : "–"}</p>
        <div class="track" aria-hidden="true"><i style="width:${avg}%"></i></div>
        <ul class="duo"><li class="stat"><b><span data-count="${n}">${n}</span></b><span>${n === 1 ? "alunno" : "alunni"}</span></li>
          <li class="stat"><b><span data-count="${active}">${active}</span> su ${n}</b><span>attivi negli ultimi 7 giorni</span></li></ul>
        <a class="krow" href="#/coach/statistiche">Tutte le statistiche${icon("chevron", "chev")}</a></div></section>`,
  };
  paint(`${demoBanner()}
  ${coachTop(S.meta.coach ? `Ciao, ${esc(S.meta.coach)}` : "Oggi", longToday())}
  ${metaWarn()}
  ${S.homeEdit === "c" ? homeEditor("c") : `${homeBody("c", blocks)}${homeEditBtn()}`}
  ${bnav("", S.metaErr || S.homeEdit === "c" ? "" : fab("c-new-appt", "Nuovo appuntamento"))}`);
}
function homeMove(ids, id, to) {
  const r = homeRole(), p = homeOf(r);
  saveHome(r, { ...p, order: ids });
  pendingFocus = `[data-act="hm-move"][data-id="${id}"][data-d="-1"]`; flashSel = `li[data-id="${id}"]`;
  wkRedraw();
  toast(`${HOME_BLOCKS[r].find((x) => x[0] === id)[2]}: posizione ${to + 1} di ${ids.length}`);
}
// richiesta o disdetta: chi, quando, e i pulsanti grandi sotto
function kreqRow({ kind, s, t }) {
  const when = `${fmtDay(t.date)}${t.time ? ` · ${esc(t.time)}` : ""}${t.dur ? ` · ${t.dur} min` : ""}`;
  return `<li class="card kreq"><span class="kreq-dot" aria-hidden="true"></span><div class="kreq-x"><b>${esc(s.name)} ${kind === "cancel" ? "ha disdetto la lezione" : "chiede una lezione privata"}</b><small>${when}</small></div>
    <div class="kreq-b">${kind === "cancel"
      ? `<button class="btn" data-act="c-lr-free" data-code="${s.code}" data-id="${t.id}">Libera l'orario<span class="sr"> del ${when}</span></button>`
      : `<button class="btn ghost" data-act="c-lr-no" data-code="${s.code}" data-id="${t.id}">Rifiuta<span class="sr"> la lezione di ${esc(s.name)}</span></button>
         <button class="btn" data-act="c-lr-ok" data-code="${s.code}" data-id="${t.id}">Conferma<span class="sr"> la lezione di ${esc(s.name)}</span></button>`}</div></li>`;
}
function studentToday(s) {
  const plan = s.plan || [], done = checksDone(s), items = studentItems(s), first = items[0];
  const stk = myStickers(s)[0], fresh = stk && Date.now() - stk.at < 14 * 86400000;
  const p = plan.length ? Math.round((done / plan.length) * 100) : 0;
  const top = head(`Ciao, ${esc(s.name)}`, longToday(), helpBtn());
  if (S.homeEdit === "s") return `${top}${homeEditor("s")}`;
  const blocks = {
    perte: fresh ? `<section class="sect" aria-labelledby="hPerte" data-help="perte"><div class="sec-h out"><h2 id="hPerte">${icon("bell")}Per te</h2></div>
      <button class="card kstk" data-act="s-stk" data-id="${stk.id}"><span class="kstk-i" aria-hidden="true">${sticker(stk.k)}</span>
        <span class="kstk-x"><b>${cref("La")} ti ha mandato uno sticker</b><small>“${esc(stk.msg || STICKER_MSG[stk.k])}” · ${fmtWhen(stk.at)}</small></span>${icon("chevron", "chev")}</button></section>` : "",
    cal: sect("hCal", "Calendario", weekCal(items, false), "", "plain kcal"),
    next: first ? sect("hNext", "In arrivo", passCard(first, false), "", "plain") : "",
    priv: s.priv ? sect("hPriv", "Lezioni private", privBox(s)) : "",
    plan: sect("hScheda", "La tua scheda", plan.length
      ? `<div class="kprog"><p><b>${done} su ${plan.length}</b> esercizi fatti</p><div class="track" aria-hidden="true"><i style="width:${p}%"></i></div></div>
        <ul class="checks">${plan.map((x) => checkRow(x, s.checks && s.checks[x.id], "student")).join("")}</ul>
        ${done ? `<button class="btn ghost wide" data-act="s-reset">${icon("refresh")} Ricomincia la scheda</button>` : ""}`
      : empty("skate", "Scheda in arrivo", `${cref("La")} non l'ha ancora preparata.`)),
  };
  return `${top}${homeBody("s", blocks)}${homeEditBtn()}`;
}
// scheda completata: festa a tutto schermo (riflettore, medaglia, scintille), Continua o Esc per chiudere
function party() {
  if (document.querySelector(".party")) return;
  const s = S.student, n = (s.plan || []).length, opener = document.activeElement;
  const box = document.createElement("div");
  box.className = "party"; box.setAttribute("role", "dialog"); box.setAttribute("aria-modal", "true"); box.setAttribute("aria-labelledby", "partyT"); box.setAttribute("aria-describedby", "partyM");
  const sp = [[12, 14, 1.9], [78, 11, 1.4], [18, 39, 1.1], [82, 36, 2.1], [64, 8, .9], [31, 25, .9]];
  box.innerHTML = `<div class="party-in"><span class="party-beam" aria-hidden="true"></span><span class="party-floor" aria-hidden="true"></span>
    ${sp.map(([x, y, z], k) => `<i class="party-sp" style="left:${x}%;top:${y}%;--z:${z};--k:${k}" aria-hidden="true">${icon("spark")}</i>`).join("")}
    <span class="party-medal" aria-hidden="true">${icon("medal")}</span>
    <p class="party-k">La tua scheda</p><p class="party-n" aria-hidden="true">${n}<small>/${n}</small></p>
    <h2 id="partyT" tabindex="-1">Scheda completata!</h2>
    <p class="party-msg" id="partyM">Hai fatto tutti gli esercizi. ${cref("La")} lo vedrà nella sua app.</p>
    <button type="button" class="btn wide party-go" data-party="go">Continua</button></div>`;
  document.body.appendChild(box); $root.inert = true;
  box.querySelector("#partyT").focus({ preventScroll: true });
  const close = () => { ghost(box, (g) => move(g, { opacity: [1, 0] }, { duration: 0.22, ease: "easeOut" })); box.remove(); $root.inert = false;
    document.removeEventListener("keydown", esc_); if (opener && document.contains(opener)) opener.focus({ preventScroll: true }); };
  const esc_ = (e) => { if (e.key === "Escape") close(); };
  box.addEventListener("click", (e) => { if (e.target.closest("[data-party=go]")) close(); });
  document.addEventListener("keydown", esc_);
}

// ---------------------------------------------------------- Alunni (elenco con gruppi e ricerca)
const norm = (t) => String(t).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();
const SEARCH_MIN = 6; // la ricerca compare da 6 alunni in su
const byGroup = (s) => !S.gf || !!s.priv; // unico filtro: "Lezioni private"
const shownStudents = () => { const q = norm(S.q); return S.students.filter((s) => byGroup(s) && (!q || norm(s.name).includes(q))); };

function gfChips() {
  return S.students.some((s) => s.priv) ? [["", "Tutti"], ["priv", "Lezioni private"]].map(([k, l]) =>
    `<button class="chip f" data-act="c-gf" data-id="${k || "all"}" aria-pressed="${S.gf === k}">${l}</button>`).join("") : "";
}

// nuova versione: righe semplici (nome, livello, %), divise per gruppo; i gruppi si gestiscono qui
const sub = (s) => [LEVEL_LABEL[lvlOf(s) || "base"], s.priv ? "Lezioni private" : ""].filter(Boolean).join(" · ");
const srow = (s) => `<li><a href="#/coach/${s.code}" class="srow">
  ${avatar(s)}
  <span class="txt"><b>${esc(s.name)}</b><small>${sub(s)}</small></span>
  <span class="pill" aria-label="progressi ${pct(s)}%">${pct(s)}%</span>${icon("chevron", "chev")}</a></li>`;
const srows = (list) => `<ul class="rows">${list.map(srow).join("")}</ul>`;
function groupedRows() {
  if (!S.students.length) return `<div class="card">${empty("users", "Ancora nessun alunno", "Tocca + per aggiungerne uno e mandargli l'invito.")}</div>`;
  const newG = S.metaErr ? "" : `<button class="btn ghost wide" data-act="c-new-group" data-help="groups">${icon("plus")} Nuovo gruppo</button>`;
  if (S.q || S.gf) {
    const shown = shownStudents();
    return shown.length ? `<div class="card plainlist">${srows(shown)}</div>`
      : `<div class="card"><p class="muted">${S.q ? `Nessun alunno corrisponde a “${esc(S.q)}”.` : "Nessun alunno."}</p></div>`;
  }
  const g = S.meta.groups;
  if (!g.length) return `<div class="card plainlist">${srows(S.students)}</div>
    <div class="card">${empty("group", "Vuoi dividerli in gruppi?", NO_GROUPS, newG)}</div>`;
  const parts = g.map((x) => { const list = S.students.filter((s) => s.group === x.id);
    return sect(`hG${x.id}`, `${esc(x.name)} <small class="cnt">${list.length}</small>`,
      list.length ? srows(list) : `<p class="muted">Nessun alunno. Tocca Modifica per aggiungerli.</p>`,
      `<span class="g-acts">${list.length ? `<button class="btn sm ghost ic" data-act="c-stk" data-group="${x.id}" data-help="gstk" aria-label="Manda uno sticker al gruppo ${esc(x.name)}">${icon("gift")}</button>` : ""}<button class="btn sm ghost" data-act="c-edit-group" data-id="${x.id}">Modifica<span class="sr"> il gruppo ${esc(x.name)}</span></button></span>`, "card plainlist"); });
  const none = S.students.filter((s) => !validGroup(s.group));
  if (none.length) parts.push(sect("hGnone", `Senza gruppo <small class="cnt">${none.length}</small>`, srows(none), "", "card plainlist"));
  return parts.join("") + newG;
}

let countTimer = null;
function announceCount() {
  clearTimeout(countTimer);
  countTimer = setTimeout(() => {
    const el = document.getElementById("stuCount");
    if (!el) return;
    const n = shownStudents().length;
    el.textContent = !S.q && !S.gf ? "" : n === 0 ? "Nessun alunno trovato" : plural(n, "alunno trovato", "alunni trovati");
  }, 400); // aspetta una pausa nella digitazione, così VoiceOver non legge ogni tasto
}
// aggiorna solo filtri e righe: il campo di ricerca non perde testo e focus
function refreshList() {
  $root.classList.remove("enter"); // le righe filtrate non rifanno l'animazione d'entrata
  const gf = document.getElementById("gfBox");
  if (gf) gf.innerHTML = gfChips();
  document.getElementById("stuList").innerHTML = groupedRows();
  const c = document.getElementById("stuTot");
  if (c) c.textContent = nAlunni(S.students.length);
}

function renderCoachList() {
  S.page = "c-alunni";
  // filtro rimasto senza pulsante (es. tolte le lezioni private all'ultimo alunno che le aveva): si toglie, altrimenti l'elenco resterebbe vuoto
  if (S.gf && !(S.gf === "priv" && S.students.some((s) => s.priv))) S.gf = "";
  if (document.getElementById("stuList") && $root.dataset.view === "list" && !animateNext) return refreshList();
  paint(`${demoBanner()}
  ${coachTop("Alunni", `<span id="stuTot">${nAlunni(S.students.length)}</span>`)}
  ${gfChips() ? `<div class="chips gf" id="gfBox" role="group" aria-label="Filtra gli alunni" data-help="filters">${gfChips()}</div>` : ""}
  ${S.students.length >= SEARCH_MIN ? `<div class="search" role="search" data-help="search">
    <label for="stuSearch" class="sr">Cerca alunno</label>${icon("search")}
    <input id="stuSearch" type="search" placeholder="Cerca alunno" autocomplete="off" autocorrect="off" spellcheck="false"
      enterkeyhint="search" value="${esc(S.q)}" aria-describedby="stuCount"></div>` : ""}
  <p id="stuCount" class="sr" aria-live="polite"></p>
  <div id="stuList" data-help="list">${groupedRows()}</div>
  ${bnav("alunni", fab("c-new", "Nuovo alunno"))}`);
  $root.dataset.view = "list";
  const inp = document.getElementById("stuSearch");
  if (inp) {
    inp.oninput = () => { S.q = inp.value; refreshList(); announceCount(); };
    inp.onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); inp.blur(); } };
  }
}


// ---------------------------------------------------------- Calendario del mese (nuova versione)
const ym = (d) => d.slice(0, 7);
const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
// richieste ancora senza risposta per un orario libero
const reqsFor = (t) => S.students.filter((s) => s.reqs && s.reqs[t.id] && !s.reqs[t.id].st && !s.reqs[t.id].cancel);
const allItems = () => sortTrainings([...S.meta.trainings, ...S.meta.slots].filter((t) => t.date >= today()));
function monthMap(m) {
  const map = {};
  const add = (d, k, n = 1) => { if (!d.startsWith(m)) return; const x = map[d] || (map[d] = { tr: 0, les: 0, free: 0, ask: 0 }); x[k] += n; };
  S.meta.trainings.forEach((t) => add(t.date, "tr"));
  S.meta.slots.forEach((t) => { add(t.date, t.who ? "les" : "free"); if (!t.who) { const n = reqsFor(t).length; if (n) add(t.date, "ask", n); } });
  return map;
}
const daySummary = (x) => !x ? "niente in programma" : [x.tr && plural(x.tr, "allenamento", "allenamenti"),
  x.les && plural(x.les, "lezione prenotata", "lezioni prenotate"), x.free && plural(x.free, "orario libero", "orari liberi"),
  x.ask && plural(x.ask, "richiesta da confermare", "richieste da confermare")].filter(Boolean).join(", ");
// segni sul giorno: forme diverse, mai solo colore (quadrato = allenamento, cerchio pieno = prenotata, cerchio vuoto = libero)
const MK = { tr: "Allenamento", les: LP, free: OL };
const mk = (k) => `<i class="mk k-${k}"></i>`;
function monthGrid() {
  const t0 = today(), m = S.calM, [y, mo] = m.split("-").map(Number);
  const pad = (new Date(y, mo - 1, 1).getDay() + 6) % 7, n = new Date(y, mo, 0).getDate(), map = monthMap(m);
  const prevN = new Date(y, mo - 1, 0).getDate();
  // giorni del mese prima e dopo (solo da vedere, non si toccano): la griglia è sempre a settimane intere
  const cells = Array.from({ length: pad }, (_, i) => `<span class="cal-o" aria-hidden="true">${prevN - pad + 1 + i}</span>`);
  for (let d = 1; d <= n; d++) {
    const ds = `${m}-${String(d).padStart(2, "0")}`, x = map[ds], on = ds === S.calD, wk = (pad + d - 1) % 7 > 4;
    cells.push(`<button type="button" class="cal-d${on ? " on" : ""}${ds === t0 ? " today" : ""}${x && x.ask ? " ask" : ""}${x ? " has" : ""}${x && x.free ? " fr" : ""}${wk ? " wk" : ""}" data-act="c-cal-day" data-id="${ds}"
      aria-pressed="${on}" aria-label="${fmtDay(ds, true)}: ${daySummary(x)}"${ds < t0 ? " disabled" : ""}><b>${d}</b><span class="mks" aria-hidden="true">${x ? Object.keys(MK).filter((k) => x[k]).map(mk).join("") : ""}</span></button>`);
  }
  for (let i = 1; cells.length % 7; i++) cells.push(`<span class="cal-o" aria-hidden="true">${i}</span>`);
  const dt = new Date(y, mo - 1, 1), mon = cap(dt.toLocaleDateString("it-IT", { month: "long" }));
  const away = m !== ym(t0) || S.calD !== t0;
  return `<section class="card cal" aria-labelledby="hMonth" data-help="month">
    <div class="cal-h"><h2 id="hMonth">${mon} <small>${y}</small></h2>
      ${away ? `<button type="button" class="btn sm ghost" data-act="c-cal-today">Oggi</button>` : ""}
      <span class="cal-nav"><button type="button" class="icon" data-act="c-cal-m" data-d="-1" aria-label="Mese precedente"${m <= ym(t0) ? " disabled" : ""}>${icon("back")}</button>
      <button type="button" class="icon" data-act="c-cal-m" data-d="1" aria-label="Mese successivo">${icon("arrow")}</button></span></div>
    <div class="cal-w" aria-hidden="true">${["lun", "mar", "mer", "gio", "ven", "sab", "dom"].map((w, i) => `<span${i > 4 ? ' class="wk"' : ""}>${w}</span>`).join("")}</div>
    <div class="cal-g"${S.calSlide ? ` data-slide="${S.calSlide > 0 ? "r" : "l"}"` : ""}>${cells.join("")}</div>
    <p class="legend cal-lg" data-help="legend" aria-hidden="true">${Object.entries(MK).map(([k, l]) => `<span class="lg">${mk(k)}${l}</span>`).join("")}<span class="lg"><i class="mk k-ask"></i>Richiesta</span></p>
  </section>`;
}
// il calendario del mese sta nel Calendario e (in dev) anche nella Home: si ridisegna la pagina dove si è
const calRedraw = () => (S.page === "c-home" ? renderCoachHome() : renderCoachMonth());
function calInit() {
  const t0 = today();
  if (!S.calD || S.calD < t0) S.calD = t0;
  if (!S.calM || S.calM < ym(t0)) S.calM = ym(S.calD);
}
// giorni in cui l'allenatrice ha messo orari liberi per le private (i prossimi 6), da toccare per vederli nel mese
function freeDays() {
  const t0 = today(), by = {};
  S.meta.slots.filter((t) => !t.who && t.date >= t0).forEach((t) => { by[t.date] = (by[t.date] || 0) + 1; });
  const days = Object.keys(by).sort().slice(0, 6);
  if (!days.length) return "";
  return `<div class="kfree" data-help="freedays"><p class="kfree-h">${icon("free")}Disponibilità per le private</p>
    <ul>${days.map((d) => { const dt = parseDate(d), on = d === S.calD;
      return `<li><button type="button" class="kfree-d${on ? " on" : ""}" data-act="c-free-day" data-id="${d}" aria-pressed="${on}"
        aria-label="${fmtDay(d, true)}: ${plural(by[d], "orario libero", "orari liberi")}"><b>${dt.toLocaleDateString("it-IT", { weekday: "short" }).replace(".", "")} ${dt.getDate()}</b><small>${plural(by[d], "orario", "orari")}</small></button></li>`; }).join("")}</ul></div>`;
}
// il giorno scelto nel mese: righe degli appuntamenti
function kcDay(mini) {
  const list = coachItems().filter((x) => x.t.date === S.calD);
  return sect("hDay", cap(fmtDay(S.calD, true)), list.length ? `<ul class="kaps">${list.map(kapRow).join("")}</ul>`
    : mini ? `<p class="kday-mini">Niente in programma.</p>` // nella Home: una riga, non una carta grande
    : `<div class="kday-empty">${empty("calendar", "Niente in programma", "Tocca + per aggiungere un allenamento o una lezione in questo giorno.")}</div>`, "", "card kdayc");
}
function renderCoachMonth() {
  S.page = "c-cal";
  calInit();
  const all = allItems(), box = S.metaErr ? [] : inbox();
  const view = `<div class="chips seg-tabs" role="group" aria-label="Vista" data-help="view">${[["mese", "Mese"], ["elenco", "Elenco"]].map(([k, l]) =>
    `<button type="button" class="chip f" data-act="c-cal-view" data-id="${k}" aria-pressed="${S.calView === k}">${l}</button>`).join("")}</div>`;
  let body;
  if (S.calView === "elenco") {
    // niente colori per giorno della settimana (il colore dice il tipo): carte bianche con le righe
    const list = coachItems();
    body = list.length ? `<div class="kel">${dayCards(list)}</div>`
      : `<div class="card">${empty("calendar", "Niente in programma", "Tocca + per aggiungere un allenamento o una lezione privata.")}</div>`;
  } else body = `${monthGrid()}${freeDays()}${kcDay()}`;
  paint(`${demoBanner()}
  ${coachTop("Calendario", all.length ? `${all.length} in programma` : "Niente in programma")}
  ${metaWarn()}
  ${box.length ? `<section class="sect" aria-labelledby="hInbox" data-help="inbox"><div class="sec-h out"><h2 id="hInbox">${icon("bell")}Da confermare<span class="kbadge" aria-label="${box.length} da confermare">${box.length}</span></h2></div>
    <ul class="kreqs">${box.map(kreqRow).join("")}</ul></section>` : ""}
  ${view}${body}
  ${!S.metaErr ? `<a class="btn ghost wide hist-go" href="#/coach/storico" data-help="storico">${icon("clock")} Storico di allenamenti e lezioni</a>` : ""}
  ${bnav("calendario", S.metaErr ? "" : fab("c-new-appt", "Nuovo appuntamento"))}`);
}

// ---------------------------------------------------------- Storico (per tutti dal 30/12)
// Allenamenti e lezioni già fatti, con una nota su cosa si è fatto (la vede solo l'allenatrice: sta in meta/coach).
// Quelli di oggi già iniziati sono ancora in trainings/slots: compaiono subito, la nota (n) li segue poi nello storico.
const HIST_STEP = 40;
// ore precise, senza arrotondare: "45 min", "1 ora", "7 h 15 min"
const fmtHM = (m) => (m % 60 ? `${m > 60 ? `${Math.floor(m / 60)}\u00a0h\u00a0` : ""}${m % 60}\u00a0min` : m === 60 ? "1\u00a0ora" : `${m / 60}\u00a0ore`);
function histItems() {
  const now = Date.now(), t0 = today(), done = S.meta.hist || [], have = new Set(done.map((h) => h.id));
  const live = pastLog(S.meta, addDays(1)).filter((h) => !have.has(h.id) && (h.d < t0 || startOf({ date: h.d, time: h.t }) <= now));
  return [...done, ...live].sort((a, b) => (b.d + (b.t || "")).localeCompare(a.d + (a.t || "")));
}
// di un alunno: le sue lezioni private e gli allenamenti del suo gruppo (o per tutti) da quando è nell'app
// voci aggiunte a mano (o: 1), anche con quello che si ricorda: u "m" = solo il mese (d = primo del mese), "x" = senza data (d = NODATE),
// nm = nome di chi non è nell'app. La data c'è sempre: le versioni prima della v72 scartano le voci che non l'hanno
const NODATE = "1900-01-01";
// (un allenamento aggiunto a mano vale anche se è di prima che l'alunno fosse nell'app)
const histIs = (s, h) => (h.k === "l" ? h.who === s.code : (!h.g || h.g === s.group) && !!h.o || (!h.g || h.g === s.group) && h.d >= (s.createdAt ? localDate(new Date(s.createdAt)) : ""));
const histOf = (s, list = histItems()) => list.filter((h) => histIs(s, h));
const histName = (h) => (h.k === "l" ? (h.who ? nameOf(h.who) : h.nm || "Lezione privata") : h.g ? groupName(S.meta, h.g) || h.gn || "Gruppo eliminato" : "Tutti");
const histRow = (h) => ({ k: h.k, name: histName(h), act: "c-hist", det: h.p || "", hint: h.n ? "" : "Aggiungi una nota", when: h.u ? histWhenOf(h) : "",
  t: { id: h.id, date: h.d, time: h.t || "", dur: h.m, note: h.n || "" } });
const histWhenOf = (h) => (h.u === "x" ? "Senza data" : h.u === "m" ? cap(hName(h.d, { month: "long", year: "numeric" })) : cap(fmtDay(h.d, true)));
// le voci senza giorno stanno insieme, in fondo
function histCards(list) {
  const u = list.filter((h) => h.u);
  return dayCards(list.filter((h) => !h.u).map(histRow)) + (u.length ? `<div class="card kday"><p class="kday-h"><b>Giorno non indicato</b></p>
    <ul class="kaps">${u.map(histRow).map(kapRow).join("")}</ul></div>` : "");
}
// filtri (S.hf, pannello «Filtri»): k tipo, who alunno, g gruppo, wd giorno della settimana (0 = lunedì), from/to date comprese, p luogo, n note ("si"/"no")
const WD = ["Lunedì", "Martedì", "Mercoledì", "Giovedì", "Venerdì", "Sabato", "Domenica"];
const wdOf = (d) => (parseDate(d).getDay() + 6) % 7;
const NOWORD = new Set(["di", "a", "ad", "da", "dal", "al", "con", "del", "della", "nel", "in", "il", "lo", "la", "le", "gli", "i", "e", "l"]);
// parole cercate: nome, gruppo, luogo, note, tipo, giorno della settimana. Il nome di un alunno trova anche gli allenamenti del suo gruppo
function histWords(list, words) {
  if (!words.length) return list;
  const studs = words.map((w) => (w.length > 2 ? S.students.filter((s) => plain(s.name).includes(w)) : []));
  return list.filter((h) => {
    const hay = plain([histName(h), h.p, h.n, h.x, h.u ? "" : WD[wdOf(h.d)], h.k === "l" ? "privata private lezione lezioni" : "allenamento allenamenti gruppo"].join(" "));
    return words.every((w, i) => hay.includes(w) || (h.k === "t" && studs[i].some((s) => histIs(s, h))));
  });
}
const histWhen = () => parseWhen(S.hq);
function histFiltered() {
  const f = S.hf, s = f.who && findStudent(f.who);
  const list = histItems().filter((h) => (!f.k || h.k === f.k) && (!s || histIs(s, h)) && (!f.g || (h.k === "t" && (!h.g || h.g === f.g)))
    && (!f.wd || (!h.u && wdOf(h.d) === Number(f.wd))) && (!f.from || (h.u === "m" ? ym(h.d) >= ym(f.from) : h.d >= f.from)) && (!f.to || (h.u !== "x" && h.d <= f.to)) && (!f.p || h.p === f.p) && (!f.n || (f.n === "si") === !!h.n));
  return histWords(list, histWhen().rest.split(/[^a-z0-9]+/).filter((w) => w && !NOWORD.has(w)));
}
// la ricerca sposta il calendario: un mese apre Mese, un giorno lo seleziona, un anno o solo parole aprono l'Elenco
function histSearch(q) {
  S.hq = q; S.hMax = HIST_STEP; S.hd = "";
  const w = histWhen();
  if (w.kind && w.from <= today()) {
    if (w.kind === "year") S.hv = "elenco";
    else { S.hv = w.kind === "day" ? (S.hv === "settimana" ? S.hv : "mese") : w.kind === "week" ? "settimana" : "mese"; S.hp = w.from; if (w.kind === "day") S.hd = w.from; }
  } else if (w.rest) S.hv = "elenco";
}
// andando altrove con frecce o calendario la data scritta non vale più: restano solo le parole
function histDropDate() {
  const w = histWhen();
  if (!w.kind) return;
  S.hq = w.rest;
  const i = document.getElementById("histQ"); if (i) i.value = S.hq;
}
// filtri attivi, uno per pulsante: toccandolo si toglie
function histChips() {
  const f = S.hf, d = (x) => fmtLong(x), c = [];
  if (f.k) c.push(["k", f.k === "l" ? "Lezioni private" : "Allenamenti"]);
  if (f.who) c.push(["who", nameOf(f.who)]);
  if (f.g) c.push(["g", groupName(S.meta, f.g)]);
  if (f.wd) c.push(["wd", WD[f.wd]]);
  if (f.from || f.to) c.push(["date", f.from && f.to ? (f.from === f.to ? d(f.from) : `${d(f.from)} – ${d(f.to)}`) : f.from ? `Dal ${d(f.from)}` : `Fino al ${d(f.to)}`]);
  if (f.p) c.push(["p", f.p]);
  if (f.n) c.push(["n", f.n === "si" ? "Con una nota" : "Senza nota"]);
  if (c.length > 1) c.push(["all", "Togli tutti"]);
  return c.length ? `<div class="chips hist-ch" role="group" aria-label="Filtri attivi" data-help="hchips">${c.map(([k, l]) =>
    `<button type="button" class="chip f" data-act="c-hist-unf" data-id="${k}"${k === "all" ? "" : ` aria-label="Togli il filtro: ${esc(l)}"`}>${esc(l)}${k === "all" ? "" : icon("close")}</button>`).join("")}</div>` : "";
}
function histFilters() {
  const f = S.hf, o = (v, l, cur) => `<option value="${esc(v)}" ${String(cur || "") === String(v) ? "selected" : ""}>${esc(l)}</option>`;
  const places = [...new Set(histItems().map((h) => h.p).filter(Boolean))].sort((a, b) => a.localeCompare(b, "it"));
  openSheet({ title: "Filtri", body: `<div data-nodirty>
    <fieldset class="seg"><legend>Tipo</legend><div class="seg-opts">${[["", "Tutto"], ["t", "Allenamenti"], ["l", "Private"]].map(([v, l]) =>
      `<label class="seg-opt"><input type="radio" name="k" value="${v}" ${(f.k || "") === v ? "checked" : ""}><span>${l}</span></label>`).join("")}</div></fieldset>
    <label>Alunno<select name="who">${o("", "Tutti", f.who)}${S.students.map((s) => o(s.code, s.name, f.who)).join("")}</select></label>
    ${S.meta.groups.length ? `<label>Gruppo<select name="g">${o("", "Tutti", f.g)}${S.meta.groups.map((g) => o(g.id, g.name, f.g)).join("")}</select></label>` : ""}
    <label>Giorno della settimana<select name="wd">${o("", "Tutti", f.wd)}${WD.map((l, i) => o(i, l, f.wd)).join("")}</select></label>
    <div class="two"><label>Dal giorno<input type="date" name="from" max="${today()}" value="${f.from || ""}"></label>
      <label>Al giorno<input type="date" name="to" max="${today()}" value="${f.to || ""}"></label></div>
    ${places.length > 1 || f.p ? `<label>Luogo<select name="p">${o("", "Tutti", f.p)}${places.map((p) => o(p, p, f.p)).join("")}</select></label>` : ""}
    <label>Note<select name="n">${o("", "Con e senza nota", f.n)}${o("si", "Solo con una nota", f.n)}${o("no", "Solo senza nota", f.n)}</select></label></div>
    ${sheetBtns("Applica")}`,
  onSubmit: (fd) => {
    const n = Object.fromEntries(["k", "who", "g", "wd", "from", "to", "p", "n"].map((k) => [k, fd.get(k) || ""]).filter(([, v]) => v));
    if (n.from && n.to && n.from > n.to) return bad("to", "Scegli un giorno dopo il primo.");
    // un solo giorno o un periodo: si vede meglio in fila
    if ((n.from || n.to) && (n.from !== f.from || n.to !== f.to)) { S.hv = "elenco"; S.hd = ""; histDropDate(); }
    S.hf = n; S.hMax = HIST_STEP; histRedraw();
  } });
}
// toccando il titolo del calendario: tutti i mesi, dal più recente, o un giorno preciso
function histJump() {
  const all = histFiltered(), t0 = today(), y1 = Number(t0.slice(0, 4)), first = histItems().reduce((m, h) => (h.u !== "x" && h.d < m ? h.d : m), t0), y0 = Number(first.slice(0, 4)), sp = histSpan();
  const cur = S.hv === "mese" ? ym(sp.from) : "", byM = {};
  all.forEach((h) => { byM[ym(h.d)] = (byM[ym(h.d)] || 0) + 1; });
  const years = Array.from({ length: Math.min(y1 - y0 + 1, 30) }, (_, k) => y1 - k);
  openSheet({ title: "Vai a", body: `
    <label data-nodirty>${S.hv === "settimana" ? "La settimana di questo giorno" : "Un giorno"}<input type="date" name="d" max="${t0}" value="${S.hd || ""}"></label>
    ${years.map((y) => `<h3 class="cat">${y}</h3><div class="hist-ms">${Array.from({ length: 12 }, (_, i) => { const m = `${y}-${String(i + 1).padStart(2, "0")}`, n = byM[m] || 0, l = hName(`${m}-01`, { month: "long" });
      return `<button type="button" class="chip" data-act="c-hist-month" data-id="${m}" aria-label="${cap(l)} ${y}: ${n ? plural(n, "appuntamento", "appuntamenti") : "niente"}"${m === cur ? ' aria-current="true"' : ""}${m > ym(t0) ? " disabled" : ""}><b>${cap(l.slice(0, 3))}</b><small>${n || "–"}</small></button>`; }).join("")}</div>`).join("")}
    ${sheetBtns("Vai al giorno")}`,
  onSubmit: (fd) => {
    const d = fd.get("d");
    if (!parseDate(d)) return bad("d", "Scegli un giorno, oppure tocca un mese.");
    if (d > t0) return bad("d", "Scegli un giorno già passato.");
    histDropDate(); S.hp = d; S.hd = d; histRedraw();
  } });
}
// periodo mostrato: settimana (da lunedì) o mese che contiene il giorno S.hp; from compreso, to escluso
function histSpan(p = S.hp || today(), v = S.hv) {
  const d = parseDate(p);
  if (v === "mese") return { from: localDate(new Date(d.getFullYear(), d.getMonth(), 1)), to: localDate(new Date(d.getFullYear(), d.getMonth() + 1, 1)) };
  const from = addDays(-((d.getDay() + 6) % 7), d);
  return { from, to: addDays(7, parseDate(from)) };
}
// chi ha solo il mese conta nei mesi (e negli anni) interi, non in un giorno o in una settimana
const inSpan = (list, { from, to }) => { const whole = from.endsWith("-01") && to.endsWith("-01"); return list.filter((h) => h.d >= from && h.d < to && (!h.u || whole)); };
const sumMins = (list) => list.reduce((m, h) => m + (h.m || 0), 0);
const hName = (d, o) => parseDate(d).toLocaleDateString("it-IT", o);
// "21 – 27 dicembre", "28 dicembre – 3 gennaio"
function spanName({ from, to }) {
  const b = addDays(-1, parseDate(to)), long = { day: "numeric", month: "long" };
  return `${hName(from, ym(from) === ym(b) ? { day: "numeric" } : long)} – ${hName(b, long)}`;
}
// calendario dei giorni fatti: come quello degli appuntamenti, ma si toccano i giorni passati
function histCal(list, sp) {
  const t0 = today(), mese = S.hv === "mese", cells = [], a = parseDate(sp.from), pad = mese ? (a.getDay() + 6) % 7 : 0;
  for (let i = pad; i > 0; i--) cells.push(`<span class="cal-o" aria-hidden="true">${parseDate(addDays(-i, a)).getDate()}</span>`);
  for (let ds = sp.from; ds < sp.to; ds = addDays(1, parseDate(ds))) {
    const x = list.filter((h) => h.d === ds && !h.u), nT = x.filter((h) => h.k === "t").length, nL = x.length - nT, on = ds === S.hd;
    const say = [nT && plural(nT, "allenamento", "allenamenti"), nL && plural(nL, "lezione privata", "lezioni private")].filter(Boolean).join(", ") || "niente";
    cells.push(`<button type="button" class="cal-d${on ? " on" : ""}${ds === t0 ? " today" : ""}${x.length ? " has" : ""}${cells.length % 7 > 4 ? " wk" : ""}" data-act="c-hist-day" data-id="${ds}"
      aria-pressed="${on}" aria-label="${fmtDay(ds, true)}: ${say}"${ds > t0 ? " disabled" : ""}><b>${parseDate(ds).getDate()}</b><span class="mks" aria-hidden="true">${nT ? mk("tr") : ""}${nL ? mk("les") : ""}</span></button>`);
  }
  for (let i = 1; cells.length % 7; i++) cells.push(`<span class="cal-o" aria-hidden="true">${i}</span>`);
  const w = mese ? "Mese" : "Settimana", title = mese ? `${cap(hName(sp.from, { month: "long" }))} <small>${sp.from.slice(0, 4)}</small>` : spanName(sp);
  const slide = S.hSlide; S.hSlide = 0;
  return `<section class="card cal" aria-labelledby="hHcal" data-help="hcal">
    <div class="cal-h"><h2 id="hHcal"${mese ? "" : ' class="cal-wk"'}><button type="button" class="cal-t" data-act="c-hist-jump"><span>${title}</span>${icon("chevron")}<span class="sr">Scegli un altro periodo</span></button></h2>
      <span class="cal-nav"><button type="button" class="icon" data-act="c-hist-go" data-id="-1" data-d="-1" aria-label="${w} precedente">${icon("back")}</button>
      <button type="button" class="icon" data-act="c-hist-go" data-id="1" data-d="1" aria-label="${w} successiv${mese ? "o" : "a"}"${sp.to > t0 ? " disabled" : ""}>${icon("arrow")}</button></span></div>
    <div class="cal-w" aria-hidden="true">${["lun", "mar", "mer", "gio", "ven", "sab", "dom"].map((x, i) => `<span${i > 4 ? ' class="wk"' : ""}>${x}</span>`).join("")}</div>
    <div class="cal-g"${slide ? ` data-slide="${slide > 0 ? "r" : "l"}"` : ""}>${cells.join("")}</div>
    <p class="legend cal-lg" aria-hidden="true">${["tr", "les"].map((k) => `<span class="lg">${mk(k)}${MK[k]}</span>`).join("")}</p>
  </section>`;
}
// sotto il calendario: il giorno toccato, o tutta la settimana
function histDay(list) {
  const kaps = (l) => `<ul class="kaps">${l.map(histRow).map(kapRow).join("")}</ul>`;
  if (S.hd) { const l = list.filter((h) => h.d === S.hd && !h.u);
    return sect("hHday", cap(fmtDay(S.hd, true)), l.length ? kaps(l) : `<p class="kday-mini">Niente in questo giorno.</p>`, "", "card kdayc"); }
  if (!list.length) return "";
  return S.hv === "mese" ? `${list.some((h) => !h.u) ? `<p class="hist-tip">Tocca un giorno per vedere cosa avete fatto.</p>` : ""}${list.some((h) => h.u) ? sect("hHmonth", "In questo mese", histCards(list.filter((h) => h.u)), "", "kel") : ""}` : sect("hHday", "Cosa avete fatto", histCards(list), "", "kel");
}
// resoconto del periodo: ore, quanti allenamenti e lezioni, settimane del mese, con chi
function histReport(all, list, sp) {
  const mese = S.hv === "mese", prev = histSpan(addDays(-1, parseDate(sp.from))), before = sumMins(inSpan(all, prev)), tot = sumMins(list);
  const old = `<p class="muted small">${mese ? cap(hName(prev.from, { month: "long" })) : "La settimana prima"}: ${before ? fmtHM(before) : "niente"}.</p>`;
  const title = mese ? `Resoconto di ${hName(sp.from, { month: "long" })}` : "Resoconto della settimana";
  if (!list.length) return sect("hHrep", title, `<p class="muted">Nessun allenamento e nessuna lezione.</p>${old}`);
  const tile = (k, l, one, many) => `<li><b>${l.length}</b><span>${l.length === 1 ? one : many}${l.length ? ` · ${fmtHM(sumMins(l))}` : ""}</span></li>`;
  const by = new Map();
  for (const h of list) { const key = h.k + (h.k === "l" ? h.who || plain(h.nm) : h.g || ""), x = by.get(key) || { h, l: [] }; x.l.push(h); by.set(key, x); }
  const who = [...by.values()].map(({ h, l }) => [esc(h.k === "l" && !h.who && !h.nm ? "Alunno non indicato" : h.k === "t" && !h.g ? "Tutti gli alunni" : histName(h)), sumMins(l),
    h.k === "l" ? plural(l.length, "lezione privata", "lezioni private") : plural(l.length, "allenamento", "allenamenti"), fmtHM(sumMins(l))]).sort((a, b) => b[1] - a[1]);
  const weeks = [];
  if (mese) for (let a = sp.from; a < sp.to && a <= today();) {
    const w = histSpan(a, "settimana"), to = w.to < sp.to ? w.to : sp.to, l = inSpan(list, { from: a, to });
    weeks.push([spanName({ from: a, to }), sumMins(l), "", l.length ? fmtHM(sumMins(l)) : "–"]); a = to;
  }
  const loose = list.filter((h) => h.u); if (weeks.length && loose.length) weeks.push(["Giorno non indicato", sumMins(loose), "", fmtHM(sumMins(loose))]);
  const mx = (x) => Math.max(1, ...x.map((y) => y[1]));
  return `${sect("hHrep", title, `<p class="hist-tot"><b>${fmtHM(tot)}</b> in tutto</p>
      <div class="minis"><ul class="mini two-t">${tile("t", list.filter((h) => h.k === "t"), "allenamento", "allenamenti")}${tile("l", list.filter((h) => h.k === "l"), "lezione privata", "lezioni private")}</ul></div>${old}`)}
    ${weeks.length ? sect("hHweeks", "Settimana per settimana", hbars(weeks, mx(weeks))) : ""}
    ${sect("hHwho", "Con chi", hbars(who, mx(who)))}`;
}
function histBody() {
  const tabs = `<div class="chips seg-tabs" role="group" aria-label="Vista" data-help="hview">${[["settimana", "Settimana"], ["mese", "Mese"], ["elenco", "Elenco"]].map(([k, l]) =>
    `<button type="button" class="chip f" data-act="c-hist-view" data-id="${k}" aria-pressed="${S.hv === k}">${l}</button>`).join("")}</div>`;
  const w = histWhen(), late = w.kind && w.from > today() ? `<p class="hist-tip" role="status">Nello storico ci sono solo i giorni già passati.</p>` : "";
  const top = tabs + histChips() + late;
  if (S.hv === "elenco") return top + histList();
  const all = histFiltered(), sp = histSpan(), list = inSpan(all, sp);
  // niente qui ma qualcosa altrove: un tocco porta lì
  const dated = all.filter((h) => h.u !== "x"), near = !list.length && dated.length ? (dated.find((h) => h.d < sp.from) || dated[dated.length - 1]).d : "";
  const jump = near ? `<button type="button" class="btn ghost wide hist-near" data-act="c-hist-near" data-id="${near}">${icon("clock")} Vai a ${hName(near, { day: "numeric", month: "long", year: "numeric" })}</button>` : "";
  return `${top}${histCal(list, sp)}${jump}${histDay(list)}${histReport(all, list, sp)}`;
}
function histList() {
  const w = histWhen(), found = histFiltered(), list = w.kind && w.from <= today() ? inSpan(found, w) : found, some0 = S.hq || Object.keys(S.hf).length;
  const nT = list.filter((h) => h.k === "t").length, nL = list.length - nT;
  if (!list.length) return `<div class="card">${empty("clock", some0 ? "Non ho trovato niente" : "Lo storico è ancora vuoto",
    some0 ? "Prova a cambiare la ricerca o a togliere un filtro." : "Allenamenti e lezioni private compaiono qui da soli, appena iniziano.")}</div>`;
  const some = list.slice(0, S.hMax), months = [...new Set(some.map((h) => ym(h.d)))], none = ym(NODATE);
  return `<p class="hist-sum" role="status">${[nT && plural(nT, "allenamento", "allenamenti"), nL && plural(nL, "lezione privata", "lezioni private"),
      fmtHM(sumMins(list))].filter(Boolean).join(" · ")}</p>
    <div data-help="hlist">${months.map((m) => sect(`hM${m.replace("-", "")}`, m === none ? "Senza data" : cap(hName(`${m}-01`, { month: "long", year: "numeric" })),
      histCards(some.filter((h) => ym(h.d) === m)), "", "kel")).join("")}</div>
    ${list.length > some.length ? `<button class="btn ghost wide" data-act="c-hist-more">Mostra i precedenti</button>` : ""}`;
}
function renderHistory() {
  S.page = "c-storico";
  // scelta non più valida (alunno o gruppo eliminato): il filtro si toglie
  if (S.hf.who && !findStudent(S.hf.who)) delete S.hf.who;
  if (S.hf.g && !validGroup(S.hf.g)) delete S.hf.g;
  // arrivano dati nuovi: si aggiorna solo il contenuto, così la ricerca non perde testo e focus
  if (!animateNext && document.getElementById("histQ")) return histRedraw();
  const back = S.hBack && findStudent(S.hBack) ? [`#/coach/${S.hBack}/profilo`, "Torna al profilo"] : ["#/coach/calendario", "Torna al calendario"];
  paint(`${demoBanner()}
  ${head("Storico", "Allenamenti e lezioni fatti", `<div class="top-acts">${helpBtn()}</div>`,
    `<a href="${back[0]}" class="icon" data-help="back" aria-label="${back[1]}">${icon("back")}</a>`)}
  ${metaWarn()}
  <div class="hist-q" role="search" data-help="hsearch"><div class="search"><label for="histQ" class="sr">Cerca nello storico: un mese, un giorno, un nome o una parola</label>${icon("search")}
    <input type="search" id="histQ" value="${esc(S.hq)}" placeholder="Es. settembre 2026" autocomplete="off" enterkeyhint="search"></div>
    <button type="button" class="btn ghost" data-act="c-hist-filters" data-help="hfilter">Filtri</button></div>
  <div id="histB">${histBody()}</div>
  ${bnav("calendario", S.metaErr ? "" : be.dev ? fab("c-hist-add", "Aggiungi una lezione già fatta") : fab("c-new-appt", "Nuovo appuntamento"))}`);
  const q = document.getElementById("histQ");
  q.oninput = () => { clearTimeout(histT); histT = setTimeout(() => { histSearch(q.value); histRedraw(); }, 250); };
  q.onkeydown = (e) => { if (e.key === "Enter") { clearTimeout(histT); histSearch(q.value); histRedraw(); q.blur(); } }; // chiude la tastiera
}
let histT = 0;
// ridisegna solo sotto il filtro; el = pulsante toccato, che riprende il focus
function histRedraw(el) {
  const b = document.getElementById("histB");
  if (!b) return;
  if (!el && b.contains(document.activeElement)) el = document.activeElement;
  b.innerHTML = histBody();
  if (tourOn()) requestAnimationFrame(tourPlace);
  const x = el && b.querySelector(selOf(el));
  if (x) restoreFocus(x.disabled ? b.querySelector("[data-act=c-hist-go]") : x);
}
// un appuntamento fatto: la nota, con chi era (se manca) e «Togli» se poi non si è fatto
function histSheet(h) {
  if (!h) return;
  if (h.o) return histForm(h);
  const saved = (S.meta.hist || []).some((x) => x.id === h.id), l = h.k === "l";
  openSheet({ title: l ? "Lezione privata" : "Allenamento", body: `
    <p class="hist-w"><b>${esc(histName(h) === "Lezione privata" ? "Alunno da indicare" : histName(h))}</b><span>${[cap(fmtDay(h.d, true)), h.t, fmtHM(h.m || 60), h.p].filter(Boolean).map(esc).join(" · ")}</span>
      ${h.x ? `<span class="note">${esc(h.x)}</span>` : ""}</p>
    ${l && !h.who ? `<label>Con chi<select name="who"><option value="">Non indicato</option>${S.students.map((s) => `<option value="${s.code}">${esc(s.name)}</option>`).join("")}</select></label>` : ""}
    <label>Cosa avete fatto<textarea name="n" rows="4" maxlength="500" aria-describedby="histHelp" placeholder="Es. Axel: lavorare sull'entrata">${esc(h.n)}</textarea></label>
    <p class="muted small" id="histHelp">La nota la vedi solo tu.</p>
    ${sheetBtns("Salva")}
    ${saved ? delBtn("Togli dallo storico") : ""}`,
  onSubmit: async (fd, sub) => {
    const put = (list, ch) => (list || []).map((x) => (x.id === h.id ? { ...x, ...ch } : x));
    if (sub && sub.name === "del") {
      if (!(await ask(`Togliere ${l ? "questa lezione" : "questo allenamento"} dallo storico? Si perde anche la nota.`))) return false;
      await saveMeta({ ...S.meta, hist: (S.meta.hist || []).filter((x) => x.id !== h.id) });
      return gone("Tolto dallo storico");
    }
    const who = fd.get("who"), ch = { n: fd.get("n").trim(), ...(who && findStudent(who) ? { who } : {}) };
    // di oggi: è ancora tra gli appuntamenti, la nota passa nello storico quando il giorno è finito
    const inHist = (S.meta.hist || []).some((x) => x.id === h.id);
    await saveMeta(inHist ? { ...S.meta, hist: put(S.meta.hist, ch) } : { ...S.meta, trainings: put(S.meta.trainings, { n: ch.n }), slots: put(S.meta.slots, { n: ch.n }) });
    ok(ch.n ? "Nota salvata" : "Salvato");
  } });
}
// una lezione o un allenamento di prima, scritto a mano: basta sapere con chi. h = voce da modificare, pre = scelte già fatte
function histForm(h, pre = {}) {
  const v = h || pre, t0 = today(), when = v.u || "d", l0 = v.k !== "t", month = v.u === "m" ? ym(v.d) : "";
  const opt = (a, b, cur) => `<option value="${esc(a)}" ${String(cur ?? "") === String(a) ? "selected" : ""}>${esc(b)}</option>`;
  const y1 = Number(t0.slice(0, 4)), yCur = month ? Number(month.slice(0, 4)) : Number((v.d && !v.u ? v.d : t0).slice(0, 4));
  const years = Array.from({ length: Math.max(15, y1 - yCur + 1) }, (_, k) => y1 - k), mCur = month ? month.slice(5) : t0.slice(5, 7);
  const durs = [...new Set([30, 45, 60, 90, 120, ...(v.m ? [v.m] : [])])].sort((a, b) => a - b);
  const seg = (name, legend, items, cur) => `<fieldset class="seg"><legend>${legend}</legend><div class="seg-opts">${items.map(([a, b]) =>
    `<label class="seg-opt"><input type="radio" name="${name}" value="${a}" ${cur === a ? "checked" : ""}><span>${b}</span></label>`).join("")}</div></fieldset>`;
  const f = openSheet({ title: h ? (l0 ? "Lezione privata" : "Allenamento") : "Lezione già fatta", body: `
    ${seg("k", "Che cosa", [["l", "Privata"], ["t", "Allenamento"]], l0 ? "l" : "t")}
    <fieldset class="kf" data-if="l"><label>Con chi<select name="who">${opt("", "Scegli l'alunno", v.nm ? "+" : v.who)}${S.students.map((s) => opt(s.code, s.name, v.nm ? "+" : v.who)).join("")}${opt("+", "Un altro nome…", v.nm ? "+" : v.who)}</select></label>
      <fieldset class="kf" data-if="+"><label>Nome<input name="nm" maxlength="40" value="${esc(v.nm)}" placeholder="Soprannome" autocomplete="off"></label></fieldset></fieldset>
    <fieldset class="kf" data-if="t"><label>Per chi<select name="g">${opt("", "Tutti gli alunni", v.g)}${S.meta.groups.map((g) => opt(g.id, g.name, v.g)).join("")}${v.g && !validGroup(v.g) ? opt(v.g, v.gn || "Gruppo eliminato", v.g) : ""}</select></label></fieldset>
    ${seg("u", "Quando", [["d", "Il giorno"], ["m", "Solo il mese"], ["x", "Non ricordo"]], when)}
    <fieldset class="kf" data-if="d"><div class="two"><label>Data<input type="date" name="date" max="${t0}" value="${v.d && !v.u ? v.d : ""}"></label>
      <label>Ora (facoltativa)<input type="time" name="time" value="${esc(v.t)}"></label></div></fieldset>
    <fieldset class="kf" data-if="m"><div class="two"><label>Mese<select name="mo">${Array.from({ length: 12 }, (_, i) => { const m = String(i + 1).padStart(2, "0"); return opt(m, cap(hName(`2026-${m}-01`, { month: "long" })), mCur); }).join("")}</select></label>
      <label>Anno<select name="yr">${years.map((y) => opt(y, y, yCur)).join("")}</select></label></div></fieldset>
    ${h ? "" : `<label>Quante volte<input type="number" name="many" inputmode="numeric" min="1" max="40" value="1" aria-describedby="manyHelp"></label>
      <p class="muted small" id="manyHelp"></p>`}
    <label>Durata<select name="m">${durs.map((m) => opt(m, fmtMins(m), v.m || (l0 ? 30 : 60))).join("")}</select></label>
    <details class="more"${v.n || v.p ? " open" : ""}><summary>Luogo e nota</summary>
      <label>Luogo (facoltativo)<input name="p" maxlength="60" value="${esc(v.p)}" placeholder="Es. Palaghiaccio"></label>
      <label>Cosa avete fatto (facoltativo)<textarea name="n" rows="3" maxlength="500">${esc(h && h.n)}</textarea></label>
      <p class="muted small">La nota la vedi solo tu.</p></details>
    ${sheetBtns("Salva")}
    ${h ? delBtn("Togli dallo storico") : `<button type="submit" name="more" value="1" class="btn ghost wide">${icon("plus")} Salva e aggiungi un'altra</button>`}`,
  onSubmit: async (fd, sub) => {
    if (sub && sub.name === "del") {
      if (!(await ask("Togliere questa voce dallo storico? Si perde anche la nota."))) return false;
      await saveMeta({ ...S.meta, hist: (S.meta.hist || []).filter((x) => x.id !== h.id) });
      return gone("Tolto dallo storico");
    }
    const k = fd.get("k"), u = fd.get("u"), who = fd.get("who") || "", nm = (fd.get("nm") || "").trim().replace(/\s+/g, " "), g = fd.get("g") || "";
    if (k === "l" && !who) return bad("who", "Scegli con chi era la lezione.");
    if (k === "l" && who === "+" && !nm) return bad("nm", "Scrivi il nome.");
    const d = u === "x" ? NODATE : u === "m" ? `${fd.get("yr")}-${fd.get("mo")}-01` : fd.get("date"), field = u === "m" ? "mo" : "date";
    if (!parseDate(d)) return bad("date", "Scegli la data, oppure «Solo il mese» o «Non ricordo».");
    if (d > t0) return bad(field, u === "m" ? "Questo mese deve ancora arrivare." : "Scegli un giorno già passato.");
    const many = h ? 1 : Number(fd.get("many"));
    if (!Number.isInteger(many) || many < 1 || many > 40) return bad("many", "Scrivi un numero da 1 a 40.");
    // solo i campi che servono; il gruppo tiene anche il nome, così resta se poi si elimina
    const base = { k, m: Number(fd.get("m")) || 0, o: 1, ...(k === "t" ? { g } : {}) }, gn = groupName(S.meta, g) || (h && h.g === g ? h.gn : "");
    for (const [a, b] of Object.entries({ u: u === "d" ? "" : u, t: u === "d" ? fd.get("time") : "", p: fd.get("p").trim(), n: fd.get("n").trim(),
      who: k === "l" && who !== "+" ? who : "", nm: k === "l" && who === "+" ? nm : "", gn: k === "t" ? gn : "" })) if (b) base[a] = b;
    const d0 = parseDate(d), days = Array.from({ length: many }, (_, i) => (u === "d" ? addDays(7 * i, d0) : d));
    if (days[many - 1] > t0) return bad("many", `Da quel giorno a oggi ci stanno ${plural(days.filter((x) => x <= t0).length, "volta", "volte")}, una a settimana.`);
    // la stessa persona (o gruppo) nello stesso giorno: forse c'è già
    const same = (x) => x.k === k && (k === "l" ? (x.who || "") === (base.who || "") && plain(x.nm) === plain(base.nm) : (x.g || "") === g);
    const dup = u === "d" && histItems().find((x) => !x.u && (!h || x.id !== h.id) && days.includes(x.d) && same(x) && (!x.t || !base.t || x.t === base.t));
    if (dup && !(await ask(`${histWhenOf(dup)}${dup.t ? ` alle ${dup.t}` : ""} c'è già ${k === "l" ? `una lezione con ${histName(dup)}` : `un allenamento: ${histName(dup)}`}. Aggiungere lo stesso?`))) return false;
    const hist = S.meta.hist || [];
    await saveMeta({ ...S.meta, hist: h ? hist.map((x) => (x.id === h.id ? { id: h.id, d, ...base } : x)) : [...hist, ...days.map((x) => ({ id: newId(), d: x, ...base }))] });
    ok(h ? "Modifiche salvate" : many === 1 ? "Aggiunta allo storico" : `${many} voci aggiunte allo storico`);
    if (sub && sub.name === "more") { histForm(null, { ...base, d, n: "", ...(u === "d" ? { d: "" } : {}) }); return false; } // resta tutto tranne giorno e nota
    // si va a vedere dove è finita
    if (!h && S.page === "c-storico") { histDropDate(); S.hd = ""; if (u === "x") { S.hv = "elenco"; S.hMax = Infinity; } else { S.hp = d; if (S.hv === "settimana" && u === "m") S.hv = "mese"; if (u === "d" && S.hv === "mese") S.hd = d; } histRedraw(); }
  } });
  let durSet = !!v.m;
  const sync = (e) => {
    const x = f.elements, on = new Set([x.k.value, x.u.value, ...(x.k.value === "l" ? [x.who.value] : [])]);
    f.querySelectorAll("[data-if]").forEach((y) => { y.hidden = y.disabled = !on.has(y.dataset.if); });
    if (e && e.target.name === "m") durSet = true;
    if (e && e.target.name === "k" && !durSet) x.m.value = x.k.value === "l" ? "30" : "60";
    if (e && e.target.name === "who" && x.who.value === "+") x.nm.focus();
    const help = f.querySelector("#manyHelp");
    if (help) help.textContent = x.u.value === "d" ? "Più di una: si aggiungono una a settimana, dal giorno scelto in poi." : x.u.value === "m" ? "Quante ne avete fatte in quel mese." : "Quante ne ricordi in tutto.";
  };
  f.addEventListener("change", sync); sync();
}
// nel profilo dell'alunno: le ultime volte, con le note
function histBox(s) {
  if (S.metaErr) return "";
  const list = histOf(s);
  return sect("hFatte", "Lezioni fatte", `${list.length ? `${histCards(list.slice(0, 3))}
    ${list.length > 3 ? `<button class="btn ghost wide hist-go" data-act="c-hist-stu" data-code="${s.code}">${icon("clock")} Vedi tutte (${list.length})</button>` : ""}`
    : `<p class="card muted">Qui troverai le lezioni e gli allenamenti fatti, con le tue note.</p>`}
    ${be.dev ? `<button class="btn ghost wide hist-go" data-act="c-hist-add" data-code="${s.code}">${icon("plus")} Aggiungi una lezione già fatta</button>` : ""}`, "", "kel");
}

// ---------------------------------------------------------- Statistiche (nuova versione)
// barre orizzontali di un solo colore: etichetta e valore scritti, la barra è solo un aiuto visivo
// minuti in parole: "45 min", "1 ora", "1,5 ore"
const fmtMins = (m) => (m < 60 ? `${m} min` : m === 60 ? "1 ora" : `${String(Math.round(m / 6) / 10).replace(".", ",")} ore`);
const hbars = (rows, max, unit = "") => `<ul class="hbars">${rows.map(([label, v, sub, txt]) => `<li>
  <span class="hb-l"><b>${label}</b>${sub ? `<small>${sub}</small>` : ""}</span><span class="hb-v">${txt || `${v}${unit}`}</span>
  <span class="hb-t" aria-hidden="true"><i style="width:${max ? (v ? Math.max(2, Math.round((v / max) * 100)) : 0) : 0}%"></i></span></li>`).join("")}</ul>`;
function renderCoachStats() {
  S.page = "c-stats";
  const st = S.students, n = st.length, d30 = addDays(-30), now = Date.now();
  const items = st.flatMap((s) => (s.progress || []).map(normItem));
  const done30 = items.filter((i) => i.status === "done" && i.date >= d30).length;
  const { avg, active: active7 } = numbers();
  const tile = (ic, label, v, unit = "", sub = "") => `<li class="stat"><span>${icon(ic)}${label}</span><b><span data-count="${v}">${v}</span>${unit}${sub ? `<small> ${sub}</small>` : ""}</b></li>`;
  // per livello: media dei progressi
  const lv = LEVELS.map(([k, l]) => { const g = st.filter((s) => (lvlOf(s) || "base") === k);
    return [l, g.length ? Math.round(g.reduce((a, s) => a + pct(s), 0) / g.length) : 0, nAlunni(g.length)]; }).filter((r) => r[2] !== "0 alunni");
  // chi ha completato più elementi in 30 giorni
  const top = st.map((s) => [esc(s.name), (s.progress || []).filter((i) => i.status === "done" && i.date >= d30).length])
    .filter((r) => r[1] > 0).sort((a, b) => b[1] - a[1]).slice(0, 5);
  // elementi su cui si lavora di più (stato "in corso")
  const cnt = {};
  items.filter((i) => i.status === "doing").forEach((i) => { cnt[i.name] = (cnt[i.name] || 0) + 1; });
  const doing = Object.entries(cnt).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k, v]) => [esc(k), v]);
  // da seguire: hanno una scheda ma non la spuntano da 14 giorni
  const idle = st.filter((s) => (s.plan || []).length && (s.checksAt || 0) < now - 14 * 864e5);
  // lezioni private nelle prossime 4 settimane
  const up = S.meta.slots.filter((t) => t.date >= today());
  const weeks = [0, 1, 2, 3].map((k) => { const a = addDays(7 * k), b = addDays(7 * k + 7), w = up.filter((t) => t.who && t.date >= a && t.date < b);
    return [["Questa settimana", "Prossima settimana", "Tra 2 settimane", "Tra 3 settimane"][k], w.length, fmtMins(w.reduce((m, t) => m + (t.dur || 0), 0))]; });
  const free = up.filter((t) => !t.who).length, asks = S.metaErr ? 0 : inbox().filter((x) => x.kind === "req").length;
  const gr = [...S.meta.groups.map((g) => [esc(g.name), inGroup(g.id)]), ...(st.some((s) => !validGroup(s.group)) ? [["Senza gruppo", st.filter((s) => !validGroup(s.group)).length]] : [])];
  const mx = (r) => Math.max(1, ...r.map((x) => x[1]));
  paint(`${demoBanner()}
  ${head("Statistiche", "Panoramica degli alunni", `<div class="top-acts">${helpBtn()}</div>`,
    `<a href="#/coach" class="icon" data-help="back" aria-label="Torna a Oggi">${icon("back")}</a>`)}
  <section class="statbox" aria-labelledby="hNum" data-help="stats"><h2 class="sr" id="hNum">In sintesi</h2><ul class="stats four">
    ${tile("users", "Alunni", n)}${tile("chart", "Media progressi", avg, "%")}
    ${tile("done", "Completati in 30 giorni", done30)}${tile("clock", "Attivi in 7 giorni", active7, "", `su ${n}`)}</ul></section>
  ${sect("hLiv", "Progressi per livello", lv.length ? hbars(lv, 100, "%") : `<p class="muted">Ancora nessun alunno.</p>`)}
  ${sect("hTop", "Più elementi completati in 30 giorni", top.length ? hbars(top, mx(top)) : empty("chart", "Ancora niente questo mese", "Quando segni un elemento come completato, qui vedi chi è andato più avanti."))}
  ${sect("hDoing", "Elementi su cui stanno lavorando", doing.length ? hbars(doing.map(([k, v]) => [k, v, nAlunni(v)]), mx(doing)) : `<p class="muted">Nessun elemento in corso.</p>`)}
  ${sect("hIdle", "Da seguire", idle.length ? `<p class="muted small">Hanno una scheda ma non spuntano esercizi da più di 14 giorni.</p>${srows(idle)}`
    : `<p class="muted">Tutti hanno usato la scheda nelle ultime due settimane.</p>`, "", "card plainlist")}
  ${sect("hPrivs", "Lezioni private", `<div class="minis"><ul class="mini">
      <li><b data-count="${up.filter((t) => t.who).length}">${up.filter((t) => t.who).length}</b><span>prenotate</span></li>
      <li><b data-count="${free}">${free}</b><span>orari liberi</span></li><li><b data-count="${asks}">${asks}</b><span>da confermare</span></li></ul></div>
    ${hbars(weeks, mx(weeks))}`)}
  ${gr.length ? sect("hGrp", "Alunni per gruppo", hbars(gr, mx(gr))) : ""}
  ${bnav("", S.metaErr ? "" : fab("c-new-appt", "Nuovo appuntamento"))}`);
}

// lezioni private di un alunno, nel suo profilo (nuova versione): prenotate, richieste, prenota subito
function lessonsBox(s) {
  const les = lessonsFor(S.meta, s), box = S.metaErr ? [] : inbox().filter((x) => x.s.code === s.code);
  return sect("hLessons", "Lezioni private", `${les.length ? `<ul class="trs">${les.map((t) => trRow(t, LP, "c-edit-slot")).join("")}</ul>`
      : `<p class="muted">${s.priv ? "Nessuna lezione prenotata." : "Non vede gli orari liberi (si attiva con la matita in basso), ma puoi prenotargli una lezione."}</p>`}
    ${box.length ? `<ul class="trs reqs">${box.map(inboxRow).join("")}</ul>` : ""}
    ${S.metaErr ? "" : `<button class="btn ghost wide" data-act="c-book" data-code="${s.code}">${icon("plus")} Prenota una lezione</button>`}`);
}

function renderCoachStudent(code, tab) {
  // niente ridisegno a metà trascinamento: si fa appena l'elemento viene lasciato
  if (isDragging()) { S.pendingRender = () => renderCoachStudent(code, tab); return; }
  const s = findStudent(code);
  if (!s) { go("#/coach/alunni"); return; }
  const tabs = [["profilo", "Profilo"], ["progressi", "Progressi"], ["scheda", "Scheda"], ["invito", "Invito"]];
  let body = "";
  if (tab === "profilo") {
    const gn = groupName(S.meta, s.group);
    const next = [...schedFor(S.meta, s).map((t) => [t, t.gname || "Tutti"])]
      .sort((a, b) => (a[0].date + a[0].time).localeCompare(b[0].date + b[0].time)).slice(0, 3);
    body = `<section class="card profile" aria-labelledby="hTab" data-help="profile">
      <div class="prof-h">${avatar(s, " lg")}
        <div class="grow"><h2 id="hTab">${esc(s.name)}</h2>
        <small>${LEVEL_LABEL[lvlOf(s) || "base"]} · ${gn ? esc(gn) : "Nessun gruppo"}${s.priv ? " · Lezioni private" : ""}</small></div></div>
      ${s.bio ? `<p class="bio">${esc(s.bio)}</p>` : `<p class="muted">Nessuna descrizione.</p>`}
    </section>
    ${sect("hStickers", "Sticker", `${myStickers(s).length ? `${stickerWall(myStickers(s).slice(0, 8), "c-stk-del")}<p class="muted small">Tocca uno sticker per toglierlo.</p>`
      : `<p class="muted">Un piccolo incoraggiamento: lo vedrà arrivare animato nella sua app.</p>`}
      <button class="btn wide" data-act="c-stk" data-code="${s.code}">${icon("gift")} Manda uno sticker</button>`)}
    ${lessonsBox(s)}
    ${histBox(s)}
    ${sect("hSn", "Prossimi allenamenti", next.length ? `<ul class="trs">${next.map(([t, w]) => trRow(t, w)).join("")}</ul>`
        : `<p class="muted">Nessun allenamento in programma${gn ? " per il suo gruppo" : ""}.</p>`).replace('data-help="sn"', 'data-help="agenda"')}`;
  } else if (tab === "progressi") {
    const n = (s.progress || []).length, ro = S.reorder === "progressi" && n > 1;
    const dn = (s.progress || []).filter((x) => x.status === "done").length;
    body = !n ? `<section class="card" aria-labelledby="hTab"><h2 class="sr" id="hTab">Elementi tecnici</h2>
      ${empty("chart", "Ancora nessun elemento", "Tocca + per aggiungere i primi elementi tecnici.")}</section>`
      : `<div class="card sum-card" data-help="sum"><div class="big-pct"><b>${pct(s)}%</b><span>${dn} di ${n} elementi completati</span></div>${progressBar(s)}</div>
      <section class="card" aria-labelledby="hTab" data-help="list"><h2 class="sr" id="hTab">Elementi tecnici</h2>
      <div class="sec-h"><p class="muted small">${ro ? "Usa le frecce per cambiare l'ordine dentro ogni gruppo."
        : "Tocca il cerchio a destra per cambiare lo stato, l'elemento per modificarlo. Tieni premuto per spostarlo."}</p>
        ${n > 1 ? reorderBtn("progressi", ro) : ""}</div>
      ${progressList(s.progress, ro ? "reorder" : "coach")}
</section>`;
  } else if (tab === "scheda") {
    const plan = s.plan || [];
    const ro = S.reorder === "scheda" && plan.length > 1;
    body = `<section class="card" aria-labelledby="hTab" data-help="list"><h2 class="sr" id="hTab">Esercizi della scheda</h2>
      ${!plan.length ? "" : `<div class="sec-h"><p class="muted small">${ro ? "Usa le frecce per cambiare l'ordine."
        : `Esercizi da fare durante il pattinaggio libero. L'alunno li spunta dal suo telefono.${plan.length > 1 ? " Tieni premuto un esercizio per spostarlo." : ""}`}</p>
        ${plan.length > 1 ? reorderBtn("scheda", ro) : ""}</div>`}
      ${plan.length ? `<ul class="plan ${ro ? "reo" : ""}" data-drag="plan">${plan.map((x, i) => ro ? `<li data-id="${x.id}">
          ${checkRow(x, s.checks && s.checks[x.id], "reorder")}
          <div class="ops" data-nodrag>${arrows("plan", x.id, x.title, i, plan.length)}</div></li>` : checkRow(x, s.checks && s.checks[x.id], "coach")).join("")}</ul>` : empty("skate", "Scheda vuota", "Tocca + per aggiungere gli esercizi da fare durante il pattinaggio libero.")}
      ${ro ? "" : `${checksDone(s) ? `<button class="btn ghost wide" data-act="c-reset" data-code="${s.code}">${icon("refresh")} Togli tutte le spunte</button>` : ""}`}
    </section>`;
  } else {
    body = `<section class="card invite" aria-labelledby="hTab" data-help="invite"><h2 class="sr" id="hTab">Invito</h2>
      <p>Manda questo invito a <b>${esc(s.name)}</b>. Chi ha il link o il codice vede solo questa scheda.</p>
      <button type="button" class="bigcode tap" data-act="c-copy-code" data-help="code" aria-label="Codice: ${[...fmtCode(s.code)].join(" ")}. Tocca per copiarlo">${fmtCode(s.code)}<small>${icon("copy")} Tocca per copiarlo</small></button>
      <fieldset class="seg inv-what" data-help="what"><legend>Cosa mandi</legend><div class="seg-opts">
        ${[["link", "Link e codice"], ["code", "Solo il codice"]].map(([k, l]) => `<label class="seg-opt"><input type="radio" name="invWhat" value="${k}" ${invWhat() === k ? "checked" : ""}><span>${l}</span></label>`).join("")}
      </div></fieldset>
      <p class="muted small" id="invWhy">${INV_WHY[invWhat()]}</p>
      <div class="grid2">
        <button class="btn" data-act="c-wa">${icon("chat")} WhatsApp</button>
        <button class="btn" data-act="c-mail">${icon("mail")} Email</button>
        <button class="btn ghost" data-act="c-copy-code">${icon("copy")} Copia codice</button>
        <button class="btn ghost" data-act="c-copy">${icon("link")} Copia link</button>
        ${navigator.share ? `<button class="btn ghost" data-act="c-share">${icon("share")} Condividi…</button>` : ""}
      </div>
    </section>
    <section class="card" aria-labelledby="hGest" data-help="manage">
      <h2 class="h3" id="hGest">Gestione</h2>
      <ul class="menu">
        <li><button class="mi" data-act="c-regen" aria-describedby="regenHelp">${icon("refresh")}<span>Genera un nuovo codice</span>${icon("chevron", "chev")}</button>
          <small id="regenHelp" class="mi-help">Il vecchio codice smette di funzionare: utile se è finito in mani sbagliate.</small></li>
      </ul>
      <button class="btn danger wide" data-act="c-del">${icon("trash")} Elimina alunno</button>
    </section>`;
  }
  const act = { profilo: ["c-profile", "Modifica profilo", "edit"], progressi: ["c-add-prog", "Aggiungi elementi", "plus"],
    scheda: ["c-add-ex", "Aggiungi esercizio", "plus"], invito: ["c-copy", "Copia link dell'invito", "link"] }[tab];
  S.page = `c-stu-${tab}`;
  paint(`${demoBanner()}
  ${head(esc(s.name), `Alunno${lvlOf(s) ? ` · ${LEVEL_LABEL[lvlOf(s)]}` : ""}`, helpBtn(),
    `<a href="#/coach/alunni" class="icon" data-help="back" aria-label="Torna all'elenco alunni">${icon("back")}</a>`)}
  <nav class="tabs" aria-label="Sezioni alunno" data-help="tabs">${tabs.map(([k, l]) => `<a href="#/coach/${code}/${k}" class="${k === tab ? "on" : ""}"${k === tab ? ' aria-current="page"' : ""}>${l}</a>`).join("")}</nav>
  ${body}
  ${bnav("alunni", act ? fab(...act) : "")}`);
  $root.dataset.code = code;
}

// ---------------------------------------------------------- pannello (modale)
// focus: "title" per pannelli di modifica/informazione (niente tastiera o selettore data che si aprono da soli),
//        "input" per i moduli di creazione, dove si scrive subito.
let sheetOpener = null, sheetOpenerSel = null;
const selOf = (el) => el && el.dataset && el.dataset.act
  ? `[data-act="${el.dataset.act}"]${el.dataset.id ? `[data-id="${el.dataset.id}"]` : ""}` : null;
// live: pannello che applica subito ogni scelta (Accessibilità, Impostazioni, aiuto): niente "Uscire senza salvare?"
// (le scelte sono già valide, chiedere di "non salvare" sarebbe falso)
function openSheet({ title, body, onSubmit = () => {}, focus = "title", live = false }) {
  // se si apre un pannello da un altro pannello, il focus tornerà comunque al pulsante originale
  if (!$sheet.contains(document.activeElement)) {
    sheetOpener = document.activeElement;
    sheetOpenerSel = selOf(sheetOpener);
  }
  const fresh = $sheet.hidden;
  $sheet.innerHTML = `<div class="sheet-bg" data-act="close"></div>
    <form class="sheet-panel" role="dialog" aria-modal="true" aria-labelledby="sheetTitle" novalidate>
      <div class="sheet-h"><h2 id="sheetTitle" tabindex="-1">${title}</h2>
        <button type="button" class="icon" data-act="close" aria-label="Chiudi">${icon("close")}</button></div>
      ${body}
    </form>`;
  $sheet.hidden = false;
  if (fresh) lockPage();
  $root.setAttribute("aria-hidden", "true");
  $root.inert = true;
  const f = $sheet.querySelector("form");
  // aperto da chiuso: sale dal basso; un pannello che ne sostituisce un altro compare in dissolvenza
  if (fresh) { move(f, { transform: ["translateY(100%)", "none"] }, { duration: 0.36 }); move($sheet.querySelector(".sheet-bg"), { opacity: [0, 1] }, { duration: 0.25, ease: "easeOut" }); }
  else move(f, { opacity: [0, 1] }, { duration: 0.2 });
  f.onsubmit = async (e) => {
    e.preventDefault();
    const sub = e.submitter;
    if (!(sub && sub.hasAttribute("formnovalidate")) && !checkForm(f)) return;
    const btns = f.querySelectorAll("[type=submit]");
    btns.forEach((b) => { b.disabled = true; });
    // nuova versione: mentre salva il pulsante lo dice (e non si può premere due volte)
    const label = sub && sub.innerHTML;
    if (sub) { f.setAttribute("aria-busy", "true"); sub.classList.add("busy"); }
    try { if ((await onSubmit(new FormData(f), sub)) !== false) { f.dataset.dirty = ""; closeSheet(); } }
    catch (err) { fail(err); }
    if (sub && document.contains(sub)) { sub.classList.remove("busy"); sub.innerHTML = label; }
    f.removeAttribute("aria-busy");
    btns.forEach((b) => { b.disabled = false; });
  };
  // modifiche non salvate: chiudendo il pannello si chiede conferma (nuova versione)
  if (!live) f.addEventListener("input", (e) => { if (e.isTrusted && !e.target.closest("[data-nodirty]")) f.dataset.dirty = "1"; });
  const target = focus === "input" ? f.querySelector("input:not([type=checkbox]):not([type=radio]):not([type=file]),textarea") : null;
  setTimeout(() => (target ? target.focus() : restoreFocus(f.querySelector("#sheetTitle"))), 50);
  return f;
}
// con un pannello aperto scorre solo il pannello. Su iPhone overflow: hidden non ferma la pagina sotto:
// si fissa il body nel punto in cui era (style.css, html.lock) e alla chiusura si torna lì
let lockY = 0;
function lockPage() {
  lockY = window.scrollY;
  document.body.style.top = `-${lockY}px`;
  document.documentElement.classList.add("lock");
}
function unlockPage() {
  document.documentElement.classList.remove("lock");
  document.body.style.top = "";
  window.scrollTo(0, lockY);
}
async function canLeave() {
  const f = $sheet.querySelector("form");
  if (!f || !f.dataset.dirty) return true;
  return ask("Uscire senza salvare? Le modifiche andranno perse.");
}
function closeSheet() {
  const wasOpen = !$sheet.hidden;
  // il pannello vero si chiude subito (focus, inert e test non aspettano); scende solo la sua copia
  if (wasOpen) ghost($sheet, (g) => Promise.all([move(g.querySelector(".sheet-panel"), { transform: ["none", "translateY(100%)"] }, { duration: 0.28 }),
    move(g.querySelector(".sheet-bg"), { opacity: [1, 0] }, { duration: 0.22, ease: "easeOut" })]), "sheet-ghost");
  $sheet.hidden = true; $sheet.innerHTML = "";
  if (wasOpen) unlockPage();
  $root.removeAttribute("aria-hidden"); $root.inert = false;
  if (wasOpen) {
    // dopo un salvataggio la lista viene ridisegnata e il pulsante originale non esiste più:
    // si cerca quello nuovo equivalente, adesso o al prossimo ridisegno
    const el = sheetOpener && document.contains(sheetOpener) ? sheetOpener : sheetOpenerSel && $root.querySelector(sheetOpenerSel);
    if (el) restoreFocus(el);
    if (sheetOpenerSel) pendingFocus = sheetOpenerSel;
  }
  sheetOpener = null; sheetOpenerSel = null;
}
// scelta "Cosa mandi" nell'Invito: resta finché l'app è aperta; cambia solo la frase sotto, senza ridisegnare
document.addEventListener("change", (e) => {
  if (e.target.name !== "invWhat") return;
  S.invWhat = e.target.value;
  const p = document.getElementById("invWhy");
  if (p) p.textContent = INV_WHY[invWhat()];
});
document.addEventListener("keydown", (e) => {
  if (e.key !== "Escape") return;
  if (askOpen()) return;
  if (tourOn()) endTour(); else if (!$sheet.hidden) canLeave().then((y) => y && closeSheet());
});

const levelSeg = (cur) => `<fieldset class="seg"><legend>Livello</legend><div class="seg-opts">
  ${LEVELS.map(([k, l]) => `<label class="seg-opt lv"><input type="radio" name="level" value="${k}" ${k === cur ? "checked" : ""}><span>${l}</span></label>`).join("")}
  </div></fieldset>`;
const sheetBtns = (ok, cancel = "Annulla") => `<div class="sheet-btns">
  <button type="button" class="btn ghost" data-act="close">${cancel}</button><button class="btn" type="submit">${ok}</button></div>`;
const delBtn = (label) => `<button type="submit" name="del" value="1" class="btn danger wide del" formnovalidate>${icon("trash")} ${label}</button>`;

function a11ySheet() {
  const p = loadA11y();
  const f = openSheet({ title: "Accessibilità", live: true, body: `
    <p class="muted small">Si sommano alle impostazioni del telefono (Impostazioni → Accessibilità) e valgono solo su questo dispositivo.</p>
    <fieldset class="seg"><legend>Tema</legend><div class="seg-opts">
      ${THEMES.map(([k, ic, label]) => `<label class="seg-opt"><input type="radio" name="theme" value="${k}" ${(p.theme || "auto") === k ? "checked" : ""}>${icon(ic)}<span>${label}</span></label>`).join("")}
    </div></fieldset>
    <ul class="menu">${A11Y_OPTIONS.map(([k, ic, label, help]) => `<li>
      <label class="mi sw-row">${icon(ic)}<span class="txt"><b>${label}</b><small>${help}</small></span>
        <input type="checkbox" role="switch" class="switch" data-a11y="${k}" ${p[k] ? "checked" : ""}></label></li>`).join("")}
    </ul>
    <div class="sheet-btns"><button type="button" class="btn" data-act="close">Fatto</button></div>` });
  f.addEventListener("change", (e) => {
    const cur = loadA11y();
    if (e.target.name === "theme") cur.theme = e.target.value;
    else if (e.target.dataset.a11y) cur[e.target.dataset.a11y] = e.target.checked;
    else return;
    saveA11y(cur);
  });
}

// ---------------------------------------------------------- azioni
const curCode = () => location.hash.split("/")[2];
const cur = () => findStudent(curCode());
const metaHas = (code) => [...S.meta.slots, ...(S.meta.hist || [])].some((t) => t.who === code);
const KEEP_FOCUS = new Set(["wk-day", "wk-move", "hm-move", "hm-vis", "s-check", "c-cycle", "c-move", "c-reorder", "c-cal-day", "c-free-day", "c-cal-m", "c-cal-view"]);

async function onClick(e) {
  const el = e.target.closest("[data-act]");
  if (!el) return;
  const act = el.dataset.act;
  if (el.tagName === "A" && act) e.preventDefault();
  if (KEEP_FOCUS.has(act)) {
    const base = `[data-act="${act}"]${el.dataset.id ? `[data-id="${el.dataset.id}"]` : ""}`;
    pendingFocus = `${base}${el.dataset.d ? `[data-d="${el.dataset.d}"]` : ""}`;
    if (act !== "c-reorder") flashSel = base;
  }
  const fn = ACTIONS[act];
  if (fn) { try { await fn(el); } catch (err) { fail(err); } }
}

const ACTIONS = {
  async close() { if (await canLeave()) closeSheet(); },
  a11y: a11ySheet,

  // alunno
  async "s-check"(el) {
    const s = S.student, id = el.dataset.id, was = !!(s.checks && s.checks[id]);
    const all = !was && (s.plan || []).length && checksDone(s) + 1 === s.plan.length;
    await be.setCheck(s.code, id, was ? null : Date.now());
    if (all) party();
  },
  async "s-reset"() {
    if (await ask("Vuoi togliere tutte le spunte e ricominciare la scheda?")) { await be.resetChecks(S.student.code); gone("Scheda ricominciata"); }
  },
  // lezioni private (alunno)
  "s-ask"() {
    const st = S.student, free = (st.open || []).filter((o) => !(st.reqs || {})[o.id]);
    openSheet({ title: "Chiedi una lezione", body: `
      <p class="muted small">Scegli un orario: ${cref("la")} riceve la richiesta e la conferma. Fino a quel momento l'orario resta libero anche per gli altri.</p>
      ${free.length ? `<ul class="trs">${free.map((t) => trRow(t, LP, "s-req")).join("")}</ul>`
        : `<p class="muted">Al momento non ci sono orari liberi.</p>`}
      <div class="sheet-btns"><button type="button" class="btn ghost" data-act="close">Annulla</button></div>` });
  },
  async "s-req"(el) {
    const st = S.student, t = (st.open || []).find((o) => o.id === el.dataset.id);
    if (!t) return;
    if (Object.keys(st.reqs || {}).length >= 20) return oops("Hai già troppe richieste aperte");
    closeSheet();
    await reqWrite(st.code, t.id, { at: Date.now(), slot: { date: t.date, time: t.time, dur: t.dur, place: t.place } });
    ok(`Richiesta inviata: ${fmtDay(t.date)}${t.time ? ` · ${t.time}` : ""}`);
  },
  async "s-req-del"(el) {
    const st = S.student, r = (st.reqs || {})[el.dataset.id];
    if (r && !r.st && !(await ask("Annullare la richiesta?"))) return;
    await reqWrite(st.code, el.dataset.id, null);
  },
  "s-lesson"(el) {
    const st = S.student, t = (st.lessons || []).find((o) => o.id === el.dataset.id);
    if (!t) return;
    const sent = st.reqs && st.reqs[t.id] && st.reqs[t.id].cancel;
    openSheet({ title: LP, body: `
      <ul class="trs">${trRow(t, LP)}</ul>
      ${t.note ? `<p>${esc(t.note)}</p>` : ""}
      ${sent ? `<p class="muted">Hai disdetto questa lezione: ${cref("la")} la toglierà dal calendario.</p>`
        : canCancel(t) ? `<p class="muted small">Puoi disdirla fino a ${CANCEL_HOURS} ore prima.</p>`
        : `<p class="muted">Mancano meno di ${CANCEL_HOURS} ore: per disdire scrivi ${cref("a")}.</p>`}
      <div class="sheet-btns"><button type="button" class="btn" data-act="close">Chiudi</button></div>
      ${!sent && canCancel(t) ? delBtn("Disdici la lezione") : ""}`,
    onSubmit: async (fd, sub) => {
      if (!(sub && sub.name === "del")) return;
      if (!canCancel(t)) { oops(`Mancano meno di ${CANCEL_HOURS} ore: scrivi ${cref("a", false)}`); return false; }
      if (!(await ask(`Disdire la lezione di ${fmtDay(t.date)}${t.time ? ` alle ${t.time}` : ""}?`))) return false;
      await reqWrite(st.code, t.id, { cancel: Date.now() });
      gone("Lezione disdetta");
    } });
  },
  async "s-logout"() {
    if (!(await ask("Scollegare questo telefono? Ti servirà di nuovo il codice per rientrare."))) return;
    localStorage.removeItem(LS_CODE);
    location.hash = "";
    route();
  },

  // allenatrice
  async "c-demo"() { await be.demoEnable(); },
  async "code-paste"() {
    const inp = document.getElementById("codeIn");
    try {
      const c = codeFrom(await navigator.clipboard.readText());
      if (c.length !== CODE_LEN) return oops("Negli appunti non c'è un codice: copialo dal messaggio e riprova");
      inp.value = fmtCode(c); ok("Codice incollato"); document.querySelector("#codeForm [type=submit]").focus();
    } catch { inp.focus(); oops("Non riesco a leggere gli appunti: tieni premuto nel campo e scegli Incolla"); }
  },
  "dev-as"(el) { localStorage.setItem(LS_CODE, el.dataset.code); route(); },
  async "dev-reseed"() {
    if (!(await ask("Sostituire tutti i dati di sviluppo con gli alunni di esempio?"))) return;
    await be.reseed(); closeSheet(); ok("Alunni di esempio rigenerati");
  },
  "dev-coach"() { go("#/coach"); },
  // Impara: la traccia sul ghiaccio si ridisegna da capo
  "learn-replay"(el) { const f = el.closest(".lt"); if (!f) return; f.classList.remove("play"); void f.offsetWidth; f.classList.add("play"); },
  // alunno: se non ne è ancora scelto uno, la schermata d'ingresso mostra quelli di esempio
  "dev-student"() { const c = localStorage.getItem(LS_CODE); if (c && !be.sampleCodes().some((x) => x.code === c)) localStorage.removeItem(LS_CODE); go("#/"); if (location.hash === "#/" || !location.hash) route(); },
  // aiuto: elenco degli elementi della pagina, poi (se si vuole) la visita guidata
  help() {
    const here = helpFor().filter(([k]) => $root.querySelector(`[data-help="${k}"]`));
    openSheet({ title: "Come funziona questa pagina", live: true, body: `
      <p class="muted small">Ecco cosa trovi qui. Con «Mostrami sulla pagina» te li indico uno per uno.</p>
      <button type="button" class="btn wide" data-act="help-tour">${icon("help")} Mostrami sulla pagina</button>
      <ul class="help-l">${here.map(([, ic, t, d]) => `<li><span class="help-ic" aria-hidden="true">${icon(ic)}</span><span class="txt"><b>${t}</b><small>${d}</small></span></li>`).join("")}</ul>
      <div class="sheet-btns"><button type="button" class="btn ghost wide" data-act="close">Chiudi</button></div>` });
  },
  async "c-cat"() { if (await canLeave()) catSheet(); },
  "c-cat-ed"(el) { elementSheet(elements().find((e) => e.id === el.dataset.id)); },
  "c-cat-new"() { elementSheet(null); },
  async "c-cat-back"() { if (await canLeave()) catSheet(); },
  async "c-cat-reset"() {
    if (!(await ask("Ripristinare l'elenco iniziale degli elementi? Quelli aggiunti o cambiati da te spariscono dall'elenco, non dagli alunni."))) return;
    const { elements: _, ...rest } = S.meta;
    await saveMeta(rest); catSheet(); ok("Elenco iniziale ripristinato");
  },
  intro(el) {
    const coach = S.page.startsWith("c-");
    if (!$sheet.hidden) closeSheet();
    showIntro(coach ? "c" : "s", coach ? $root.querySelector('[data-act="c-settings"]') : el);
  },
  "help-tour"() {
    const steps = helpFor().filter(([k]) => $root.querySelector(`[data-help="${k}"]`));
    closeSheet();
    if (steps.length) startTour($root, steps, $root.querySelector('[data-act="help"]'));
  },
  "tour-next"() { tourStep(1); },
  "tour-prev"() { tourStep(-1); },
  "tour-end"() { endTour(); },
  "dev-exit"() {
    localStorage.removeItem(LS_DEV);
    localStorage.removeItem(LS_CODE);
    location.href = location.pathname;
  },
  async "c-copy-id"(el) {
    try { await navigator.clipboard.writeText(el.dataset.id); ok("ID copiato"); }
    catch { prompt("Copia l'ID:", el.dataset.id); }
  },
  "c-settings"() {
    const mi = (act, ic, label, help) => `<li><button type="button" class="mi" data-act="${act}"${help ? ` aria-describedby="h-${act}"` : ""}>${icon(ic)}<span>${label}</span>${icon("chevron", "chev")}</button>
      ${help ? `<small class="mi-help" id="h-${act}">${help}</small>` : ""}</li>`;
    openSheet({ title: "Impostazioni", live: true, body: `<div class="scroll">
      <h3 class="cat">Generale</h3>
      <ul class="menu">${mi("c-name", "user", S.meta.coach ? `Il tuo nome: ${esc(S.meta.coach)}` : "Il tuo nome", "Lo vedono anche gli alunni.")}
        ${mi("a11y", "a11y", "Accessibilità")}
        ${mi("c-transfer", "phone", "Aggiungi un dispositivo", "Per usare l'app su un altro telefono o dopo averlo cambiato.")}
        ${mi("intro", "help", "Rivedi la presentazione")}</ul>
      <h3 class="cat">Alunni</h3><ul class="menu">${mi("c-cat", "skate", "Elementi del pattinaggio", "I nomi che proponi in «Aggiungi elementi»: puoi cambiarli, aggiungerne e toglierli.")}</ul>
      <h3 class="cat">Backup</h3>
      <ul class="menu">${mi("c-export", "download", "Esporta backup")}
        ${mi("c-import", "upload", "Ripristina da backup", "Il backup è un file sul tuo telefono: tienine una copia ogni tanto.")}</ul>
      <input type="file" accept=".json,application/json" id="impIn" hidden tabindex="-1">
      ${be.dev ? `<h3 class="cat">Sviluppo</h3><ul class="menu">${mi("dev-reseed", "refresh", "Rigenera alunni di esempio")}</ul>` : ""}
      <button type="button" class="btn danger wide del" data-act="c-remove-dev">${icon("logout")} Disabilita questo telefono</button>
      ${navigator.standalone === true ? `<p class="muted small diag">Schermo: ${esc(screenInfo())}</p>` : ""}
      </div>` });
    document.getElementById("impIn").onchange = importBackup;
  },
  "c-import"() { document.getElementById("impIn").click(); },
  // nome dell'allenatrice (modalità sviluppo): salvato in meta e copiato negli alunni con la stessa scrittura
  async "c-name"() {
    if (!(await canLeave())) return;
    openSheet({ title: "Il tuo nome", focus: "input", body: `
      <label>Nome<input name="coach" maxlength="30" value="${esc(S.meta.coach || "")}" placeholder="Es. Martina" autocomplete="off"></label>
      <p class="muted small">Gli alunni lo vedono al posto di «la tua allenatrice». Usa il nome con cui ti chiamano.</p>
      <div class="sheet-btns"><button type="button" class="btn ghost" data-act="close">Annulla</button><button class="btn" type="submit">Salva</button></div>`,
    onSubmit: async (fd) => {
      const name = fd.get("coach").trim().replace(/\s+/g, " ");
      await saveMeta({ ...S.meta, coach: name });
      ok(name ? "Nome salvato" : "Nome tolto");
    } });
  },
  async "c-transfer"() {
    const t = await be.createTransfer();
    openSheet({ title: "Aggiungi un dispositivo", body: `
      <p>Sul nuovo telefono apri <b>${esc(location.origin + location.pathname)}#/coach</b> e inserisci:</p>
      <div class="bigcode">${fmtCode(t)}</div>
      <p class="muted small">Vale 15 minuti e una volta sola. Non mandarlo agli alunni.</p>
      <div class="sheet-btns"><button type="button" class="btn" data-act="close">Fatto</button></div>` });
  },
  "c-export"() {
    const data = { app: "pattinaggio", version: 2, exportedAt: new Date().toISOString(), meta: S.meta,
      students: S.students.map(({ code, ...rest }) => ({ code, ...rest })) };
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 1)], { type: "application/json" }));
    a.download = `pattinaggio-backup-${today()}.json`;
    document.body.appendChild(a); a.click(); a.remove();
    ok("Backup scaricato");
  },
  async "c-remove-dev"() {
    if (!(await ask("Disabilitare questo telefono? Per riabilitarlo servirà un codice da un altro dispositivo abilitato."))) return;
    await be.removeDevice();
    localStorage.removeItem(LS_ROLE);
    route();
  },

  "c-new"() {
    openSheet({ title: "Nuovo alunno", focus: "input", body: `
      <label>Soprannome<input name="name" required maxlength="40" placeholder="Es. Giulia B." aria-describedby="nameHelp"></label>
      ${levelSeg("base")}
      ${groupSelect("")}
      <p class="muted small" id="nameHelp">Usa solo un nome o un soprannome: niente cognome, email o telefono.
      L'invito lo mandi tu da WhatsApp o email, l'app non salva contatti.</p>
      ${sheetBtns("Crea")}`,
    onSubmit: async (fd) => {
      const e = nameErr(fd.get("name"));
      if (e) return bad("name", e);
      const group = validGroup(fd.get("group"));
      const code = await be.createStudent(fd.get("name").trim(), normLevel(fd.get("level")) || "base",
        { group, bio: "", priv: false, sched: schedFor(S.meta, { group }) });
      go(`#/coach/${code}/invito`);
      ok(`${fd.get("name").trim()} aggiunto: ora mandagli l'invito`);
    } });
  },

  async "c-cycle"(el) {
    const s = cur();
    let msg = "";
    const progress = (s.progress || []).map((p) => {
      if (p.id !== el.dataset.id) return p;
      const status = NEXT[p.status];
      msg = `${p.name}: ${STATUS[status]}`;
      return { ...p, status, date: status === "done" ? (p.date || today()) : p.date };
    });
    await be.updateStudent(s.code, { progress });
    if (msg) ok(msg);
  },

  "c-edit-prog"(el) {
    const s = cur(), raw = (s.progress || []).find((x) => x.id === el.dataset.id);
    if (!raw) return;
    const p = normItem(raw);
    openSheet({ title: esc(p.name), body: `
      <fieldset class="seg"><legend>Stato</legend><div class="seg-opts">
        ${Object.keys(STATUS).map((k) => `<label class="seg-opt ${k}"><input type="radio" name="status" value="${k}" ${k === p.status ? "checked" : ""}>${stPill(k)}</label>`).join("")}
      </div></fieldset>
      <label id="doneDate"${p.status !== "done" ? " hidden" : ""}>Completato il<input type="date" name="date" value="${esc(p.date)}"></label>
      <label>Note<textarea name="note" rows="3" maxlength="500" placeholder="Cosa migliorare, consigli…">${esc(p.note)}</textarea></label>
      <details class="more"><summary>Sposta in un altro livello o categoria</summary>${levelSeg(p.level)}
        <label>Categoria<select name="cat">${CATEGORIES.map((c) => `<option ${c === p.cat ? "selected" : ""}>${c}</option>`).join("")}</select></label></details>
      ${sheetBtns("Salva")}
      ${delBtn("Elimina elemento")}`,
    onSubmit: async (fd, sub) => {
      const s2 = cur();
      if (sub && sub.name === "del") {
        if (!(await ask(`Eliminare “${p.name}” dai progressi?`))) return false;
        await be.updateStudent(s2.code, { progress: s2.progress.filter((x) => x.id !== p.id) });
        return gone(`${p.name} eliminato`);
      }
      const status = fd.get("status");
      let date = fd.get("date") || "";
      if (status === "done" && !date) date = today();
      await be.updateStudent(s2.code, {
        progress: s2.progress.map((x) => x.id === p.id ? { ...normItem(x), status, date, note: fd.get("note").trim(),
          level: normLevel(fd.get("level")) || p.level, cat: CATEGORIES.includes(fd.get("cat")) ? fd.get("cat") : p.cat } : x),
      });
      ok(`${p.name}: salvato`);
    } });
    // la data si vede solo quando l'elemento è completato (nascosta resta comunque salvata)
    const fe = $sheet.querySelector("form"), dd = fe.querySelector("#doneDate");
    fe.addEventListener("change", (e) => { if (e.target.name === "status") dd.hidden = e.target.value !== "done"; });
  },

  "c-add-prog"() { progPicker(); },

  "c-add-ex"() { exerciseSheet(null); },
  "c-edit-ex"(el) { exerciseSheet((cur().plan || []).find((x) => x.id === el.dataset.id)); },
  "c-reorder"(el) { const t = el.dataset.tab; S.reorder = S.reorder === t ? false : t; renderCoachStudent(curCode(), t); },

  async "c-move"(el) {
    const s = cur(), d = Number(el.dataset.d), id = el.dataset.id;
    if (el.dataset.kind === "prog") {
      // dentro il gruppo (livello + categoria) dell'elemento
      const arr = (s.progress || []).map(normItem), it = arr.find((x) => x.id === id);
      if (!it) return;
      const slots = arr.map((x, k) => (groupKey(x) === groupKey(it) ? k : -1)).filter((k) => k >= 0);
      const p = slots.indexOf(arr.indexOf(it)), q = p + d;
      if (q < 0 || q >= slots.length) return;
      [arr[slots[p]], arr[slots[q]]] = [arr[slots[q]], arr[slots[p]]];
      await be.updateStudent(s.code, { progress: arr });
      return toast(`${it.name}: posizione ${q + 1} di ${slots.length}`);
    }
    const plan = [...(s.plan || [])];
    const i = plan.findIndex((x) => x.id === id), j = i + d;
    if (i < 0 || j < 0 || j >= plan.length) return;
    [plan[i], plan[j]] = [plan[j], plan[i]];
    await be.updateStudent(s.code, { plan });
    toast(`${plan[j].title}: posizione ${j + 1} di ${plan.length}`);
  },
  async "c-reset"(el) {
    if (await ask("Togliere tutte le spunte dalla scheda?")) { await be.resetChecks(el.dataset.code); gone("Spunte tolte"); }
  },

  "c-wa"() {
    const s = cur();
    window.open(`https://wa.me/?text=${encodeURIComponent(inviteMsg(s))}`, "_blank");
  },
  "c-mail"() {
    const s = cur();
    location.href = `mailto:?subject=${encodeURIComponent(invWhat() === "code" ? "Il tuo codice per la scheda di pattinaggio" : "La tua scheda di pattinaggio")}&body=${encodeURIComponent(inviteMsg(s))}`;
  },
  async "c-copy-code"() {
    const c = fmtCode(cur().code);
    try { await navigator.clipboard.writeText(c); ok("Codice copiato"); }
    catch { prompt("Copia il codice:", c); }
  },
  async "c-copy"() {
    try { await navigator.clipboard.writeText(inviteLink(cur().code)); ok("Link copiato"); }
    catch { prompt("Copia il link:", inviteLink(cur().code)); }
  },
  async "c-share"() {
    const s = cur();
    try { await navigator.share({ title: invWhat() === "code" ? "Codice scheda pattinaggio" : "Scheda pattinaggio", text: inviteMsg(s) }); } catch {}
  },
  // filtro per gruppo nell'elenco: aggiorna solo filtri e righe, il focus resta sul filtro toccato
  "c-gf"(el) {
    const id = el.dataset.id;
    S.gf = id === "all" ? "" : id;
    refreshList(); announceCount();
    const b = $root.querySelector(`[data-act="c-gf"][data-id="${id}"]`);
    if (b) restoreFocus(b);
  },
  "c-new-appt"() { apptSheet({ date: S.page === "c-cal" && S.calView === "mese" ? S.calD : addDays(1) }); },
  // sticker: scegli, (cambia il messaggio), manda
  "c-stk"(el) { stickerSheet(el.dataset.code ? { code: el.dataset.code } : el.dataset.group ? { group: el.dataset.group } : { code: curCode() }); },
  async "c-stk-del"(el) {
    const s = cur(), x = s && (s.stickers || []).find((y) => y.id === el.dataset.id);
    if (!x || !(await ask(`Togliere lo sticker “${STICKER_LABEL[x.k]}”? Sparirà anche dall'app di ${s.name}.`))) return;
    await be.updateStudent(s.code, { stickers: s.stickers.filter((y) => y.id !== x.id) });
    gone("Sticker tolto");
  },
  "s-stk"(el) { const x = myStickers(S.student).find((y) => y.id === el.dataset.id); if (x) showStickers([x], false); },
  "c-book"(el) { apptSheet({ date: addDays(1), kind: "les", who: el.dataset.code }); },
  "c-cal-day"(el) { S.calD = el.dataset.id; calRedraw(); },
  "c-free-day"(el) { S.calD = el.dataset.id; S.calM = ym(S.calD); calRedraw(); },
  "c-cal-today"() { const m0 = S.calM; S.calD = today(); S.calM = ym(S.calD); S.calSlide = m0 > S.calM ? -1 : 0; calRedraw(); S.calSlide = 0;
    const b = $root.querySelector(`.cal-d[data-id="${S.calD}"]`); if (b) restoreFocus(b); },
  "c-cal-m"(el) {
    const [y, m] = S.calM.split("-").map(Number), d = new Date(y, m - 1 + Number(el.dataset.d), 1);
    S.calM = ym(localDate(d));
    S.calD = S.calM === ym(today()) ? today() : `${S.calM}-01`;
    S.calSlide = Number(el.dataset.d);
    calRedraw(); S.calSlide = 0;
    toast(cap(d.toLocaleDateString("it-IT", { month: "long", year: "numeric" })));
  },
  // calendario della settimana (Kiss & Cry, solo modalità sviluppo)
  "wk-move"(el) { S.wk = Math.min(Math.max((S.wk || 0) + Number(el.dataset.d), 0), WK_MAX); S.wkSel = ""; wkRedraw(); },
  // Home su misura (Kiss & Cry, solo modalità sviluppo)
  "hm-edit"() { S.homeEdit = homeRole(); wkRedraw(); requestAnimationFrame(() => { const h = document.getElementById("hHm"); if (h) { h.tabIndex = -1; h.focus({ preventScroll: false }); } }); },
  "hm-done"() { S.homeEdit = ""; wkRedraw(); window.scrollTo(0, 0); ok("Home salvata"); },
  "hm-reset"() { const r = homeRole(); saveHome(r, { order: HOME_BLOCKS[r].map((x) => x[0]), hide: HOME_BLOCKS[r].filter((x) => x[5]).map((x) => x[0]) }); wkRedraw(); ok("Ordine iniziale"); },
  "hm-move"(el) {
    const r = homeRole(), p = homeOf(r), ids = [...p.order], i = ids.indexOf(el.dataset.id), j = i + Number(el.dataset.d);
    if (i < 0 || j < 0 || j >= ids.length) return;
    [ids[i], ids[j]] = [ids[j], ids[i]];
    saveHome(r, { ...p, order: ids }); wkRedraw();
    toast(`${HOME_BLOCKS[r].find((x) => x[0] === el.dataset.id)[2]}: posizione ${j + 1} di ${ids.length}`);
  },
  "hm-vis"(el) {
    const r = homeRole(), p = homeOf(r), k = el.dataset.id, off = p.hide.includes(k);
    saveHome(r, { ...p, hide: off ? p.hide.filter((x) => x !== k) : [...p.hide, k] }); wkRedraw();
    toast(`${HOME_BLOCKS[r].find((x) => x[0] === k)[2]}: ${off ? "mostrata" : "nascosta"}`);
  },
  "wk-day"(el) {
    const d = el.dataset.d, list = (S.wkItems || []).filter((x) => x.t.date === d), coach = S.page === "c-home";
    if (!list.length) { if (coach && !S.metaErr) apptSheet({ date: d }); return; }
    if (list.length === 1 && list[0].act) { S.wkSel = ""; return ACTIONS[list[0].act]({ dataset: { id: list[0].t.id } }); }
    S.wkSel = S.wkSel === d ? "" : d; wkRedraw();
  },
  "c-cal-view"(el) { S.calView = el.dataset.id; renderCoachMonth(); },
  "c-edit-tr"(el) { trainingSheet(S.meta.trainings.find((t) => t.id === el.dataset.id)); },
  "c-new-group"() { groupSheet(null); },
  "c-hist"(el) { histSheet(histItems().find((h) => h.id === el.dataset.id)); },
  "c-hist-view"(el) { S.hv = el.dataset.id; S.hd = ""; histRedraw(el); },
  "c-hist-filters": () => histFilters(),
  "c-hist-jump": () => histJump(),
  "c-hist-month"(el) { histDropDate(); S.hv = "mese"; S.hp = `${el.dataset.id}-01`; S.hd = ""; histRedraw(); closeSheet(); },
  "c-hist-near"(el) { histDropDate(); S.hp = el.dataset.id; S.hd = S.hv === "mese" ? el.dataset.id : ""; histRedraw(); },
  "c-hist-unf"(el) {
    const k = el.dataset.id;
    if (k === "all") S.hf = {}; else if (k === "date") { delete S.hf.from; delete S.hf.to; } else delete S.hf[k];
    histRedraw();
    const n = $root.querySelector("[data-act=c-hist-unf]") || $root.querySelector("[data-act=c-hist-filters]"); if (n) restoreFocus(n);
  },
  "c-hist-day"(el) { S.hd = S.hd === el.dataset.id ? "" : el.dataset.id; histRedraw(el); },
  "c-hist-go"(el) {
    const n = Number(el.dataset.d), sp = histSpan();
    histDropDate();
    S.hp = n < 0 ? addDays(-1, parseDate(sp.from)) : sp.to; S.hd = ""; S.hSlide = n; histRedraw(el);
  },
  "c-hist-add"(el) { histForm(null, el.dataset.code ? { who: el.dataset.code } : { who: S.hf.who || "", k: S.hf.k || (S.hf.g ? "t" : "l"), g: S.hf.g || "", d: S.hd || "" }); },
  "c-hist-more"() { S.hMax += HIST_STEP; histRedraw(); },
  "c-hist-stu"(el) { S.hBack = el.dataset.code; S.hf = { who: el.dataset.code }; S.hq = ""; S.hv = "elenco"; go("#/coach/storico"); },
  "c-edit-slot"(el) { slotSheet(S.meta.slots.find((t) => t.id === el.dataset.id)); },
  // richieste di lezione: conferma (l'orario diventa suo, le altre richieste per lo stesso orario diventano "non confermate")
  async "c-lr-ok"(el) {
    const { code, id } = el.dataset, t = S.meta.slots.find((x) => x.id === id);
    if (!t || t.who) return oops("Orario già prenotato");
    if (!$sheet.hidden) closeSheet();
    await saveMeta({ ...S.meta, slots: S.meta.slots.map((x) => (x.id === id ? { ...x, who: code } : x)) });
    ok(`Lezione confermata a ${nameOf(code)}`);
  },
  async "c-lr-no"(el) {
    const { code, id } = el.dataset, st = S.students.find((x) => x.code === code), r = st && st.reqs && st.reqs[id];
    if (!r) return;
    if (!$sheet.hidden) closeSheet();
    await syncSched(S.meta, { [code]: { [`reqs.${id}`]: { ...r, st: "no" } } });
    gone("Richiesta rifiutata");
  },
  async "c-lr-free"(el) {
    const { id } = el.dataset;
    if (!$sheet.hidden) closeSheet();
    await saveMeta({ ...S.meta, slots: S.meta.slots.map((x) => (x.id === id ? { ...x, who: "", n: "" } : x)) });
    ok("Orario di nuovo libero");
  },
  "c-edit-group"(el) { groupSheet(S.meta.groups.find((g) => g.id === el.dataset.id)); },
  "c-profile"() {
    const s = cur();
    openSheet({ title: "Profilo", body: `
      <label>Soprannome<input name="name" required maxlength="40" value="${esc(s.name)}"></label>
      ${levelSeg(lvlOf(s) || "base")}
      ${groupSelect(s.group || "")}
      <ul class="menu"><li><label class="mi sw-row">${icon("user")}<span class="txt"><b>Lezioni private</b><small>Vede gli orari liberi e può chiederti una lezione.</small></span>
        <input type="checkbox" role="switch" class="switch" name="priv" ${s.priv ? "checked" : ""}></label></li></ul>
      <label>Descrizione (facoltativa)<textarea name="bio" rows="3" maxlength="200" aria-describedby="bioHelp"
        placeholder="Es. Punta al test di livello a primavera">${esc(s.bio)}</textarea></label>
      <p class="muted small" id="bioHelp">La vede anche l'alunno. Niente cognomi, contatti o informazioni sulla salute.</p>
      ${sheetBtns("Salva")}`,
    onSubmit: async (fd) => {
      const s2 = cur(), group = validGroup(fd.get("group"));
      const e = nameErr(fd.get("name"), s.code);
      if (e) return bad("name", e);
      const patch = { name: fd.get("name").trim(), level: normLevel(fd.get("level")) || "base", group, bio: fd.get("bio").trim(), priv: fd.get("priv") === "on" };
      await be.updateStudent(s2.code, diffPatch(S.meta, s2, patch));
      ok("Profilo salvato");
    } });
  },
  async "c-regen"() {
    const s = cur();
    if (!(await ask(`Generare un nuovo codice per ${s.name}? Dovrai mandargli di nuovo l'invito.`))) return;
    const code = await be.regenerateCode(s.code);
    if (metaHas(s.code)) {
      const sw = (t) => (t.who === s.code ? { ...t, who: code } : t);
      await be.saveMeta(S.meta = { ...S.meta, slots: S.meta.slots.map(sw), ...(S.meta.hist ? { hist: S.meta.hist.map(sw) } : {}) });
    }
    go(`#/coach/${code}/invito`);
    ok("Nuovo codice creato");
  },
  async "c-del"() {
    const s = cur();
    if (!(await ask(`Eliminare ${s.name} e tutti i suoi dati? Non si può annullare.`))) return;
    await be.deleteStudent(s.code);
    gone(`${s.name} eliminato`);
    if (metaHas(s.code)) { // le sue lezioni tornano orari liberi; quelle fatte spariscono dallo storico, note comprese
      const meta = { ...S.meta, slots: S.meta.slots.map((t) => (t.who === s.code ? { ...t, who: "", n: "" } : t)),
        ...(S.meta.hist ? { hist: S.meta.hist.filter((h) => h.who !== s.code) } : {}) };
      S.students = S.students.filter((x) => x.code !== s.code);
      await saveMeta(meta);
    }
    go("#/coach/alunni");
  },
};

async function importBackup(e) {
  const f = e.target.files[0];
  e.target.value = ""; // così si può scegliere di nuovo lo stesso file (es. dopo aver risposto "Indietro")
  if (!f) return;
  try {
    const data = JSON.parse(await f.text());
    if (data.app !== "pattinaggio" || !Array.isArray(data.students)) throw new Error("formato");
    const existing = new Set(S.students.map((s) => s.code));
    const toAdd = data.students.filter((s) => s.code && !existing.has(s.code));
    // gruppi e allenamenti (backup dalla versione 2): solo se qui non ce ne sono ancora
    const bm = normMeta(data.meta), useMeta = !S.metaErr && (bm.groups.length || bm.trainings.length || bm.slots.length || (bm.hist || []).length)
      && !S.meta.groups.length && !S.meta.trainings.length && !S.meta.slots.length && !(S.meta.hist || []).length;
    // elenco degli elementi cambiato dall'allenatrice: solo se qui c'è ancora quello iniziale
    const useEl = !S.metaErr && !!bm.elements && !S.meta.elements;
    if (!(await ask(`Nel backup ci sono ${data.students.length} alunni, ${toAdd.length} non presenti ora.${useMeta ? " Ci sono anche gruppi e allenamenti." : ""}${useEl ? " C'è anche il tuo elenco degli elementi." : ""} Ripristinarli?`))) return;
    const meta = { ...(useMeta ? bm : S.meta) }, el = useEl ? bm.elements : S.meta.elements;
    delete meta.elements; if (el) meta.elements = el;
    if (useMeta || useEl) { await be.saveMeta(meta); S.meta = meta; }
    const okGroup = (g) => (meta.groups.some((x) => x.id === g) ? g : "");
    for (const { code, ...rest } of toAdd) {
      const st = { ...rest, group: okGroup(rest.group) };
      await be.restoreStudent(code, { ...st, ...copiesFor(meta, { ...st, code }) });
    }
    if (useMeta) await syncSched(meta); // alunni già presenti che erano nei gruppi del backup
    closeSheet();
    ok(plural(toAdd.length, "alunno ripristinato", "alunni ripristinati"));
  } catch (err) {
    console.error(err);
    oops("File di backup non valido");
  }
}

// cosa si manda dall'Invito (nuova versione): link e codice, oppure solo il codice (niente link: a volte il link
// si apre nel browser di WhatsApp e non nell'app installata, mentre il codice si scrive ovunque)
const INV_WHY = { code: "Arriva solo il codice: l'alunno apre l'app (anche dall'icona sulla Home) e lo scrive nella prima schermata.", link: "Il link apre subito la scheda. Se non si apre, basta scrivere il codice nella prima schermata." };
const invWhat = () => (S.invWhat === "code" ? "code" : "link");
function inviteMsg(s) {
  if (invWhat() === "code") return `Ciao ${s.name}! Questo è il tuo codice per la scheda di pattinaggio:\n\n${fmtCode(s.code)}\n\n` +
    `Apri l'app e scrivilo nella prima schermata.`;
  return `Ciao ${s.name}! ⛸️ Ecco la tua scheda di pattinaggio:\n${inviteLink(s.code)}\n\n` +
    `Se ti chiede un codice: ${fmtCode(s.code)}\n` +
    `Consiglio: aprila e aggiungila alla schermata Home del telefono.`;
}

// ---------------------------------------------------------- gruppi e allenamenti
const validGroup = (g) => (S.meta.groups.some((x) => x.id === g) ? g : "");
const groupSelect = (curG) => S.meta.groups.length ? `<label>Gruppo<select name="group">
  <option value="">Nessun gruppo</option>${S.meta.groups.map((g) => `<option value="${g.id}" ${g.id === curG ? "selected" : ""}>${esc(g.name)}</option>`).join("")}
  </select></label>` : "";

// aggiorna la copia degli allenamenti nel documento di ogni alunno (solo dove cambia, in un'unica scrittura).
// extra: modifiche da applicare insieme, { codice: { group: "" } }.
// Si chiama solo dopo un'azione dell'allenatrice, mai da un aggiornamento dei dati (niente cicli).
// copie nel documento dell'alunno: allenamenti del gruppo, orari liberi (se ha le lezioni private), sue lezioni
// e il nome dell'allenatrice (l'alunno non può leggere meta/coach)
const copiesFor = (meta, s) => ({ sched: schedFor(meta, s), open: openFor(meta, s), lessons: lessonsFor(meta, s), coach: meta.coach || "" });
const SAME = { sched: sameSched, open: sameSlots, lessons: sameSlots, coach: (a, b) => (a || "") === (b || "") };
// modifiche da scrivere per un alunno: extra + copie cambiate + richieste da chiudere
// (orario sparito o passato, già prenotato da lui, preso da un altro → "non confermata", disdetta già gestita)
function diffPatch(meta, s, extra = {}) {
  const patch = { ...extra }, v = { ...s, ...extra }, c = copiesFor(meta, v);
  for (const k in c) if (!SAME[k](c[k], s[k])) patch[k] = c[k];
  for (const [id, r] of Object.entries(s.reqs || {})) {
    const key = `reqs.${id}`;
    if (key in extra || !r) continue;
    const t = meta.slots.find((x) => x.id === id);
    if (!t || t.date < today()) patch[key] = null;
    else if (r.cancel) { if (t.who !== s.code) patch[key] = null; }
    else if (t.who === s.code) patch[key] = null;
    else if (t.who && !r.st) patch[key] = { ...r, st: "no" };
  }
  return patch;
}
// si chiama solo dopo un'azione dell'allenatrice, mai da un aggiornamento dei dati (niente cicli);
// con withMeta gruppi/allenamenti/orari e alunni vanno nella stessa scrittura
async function syncSched(meta, extra = {}, withMeta = false) {
  const list = [];
  for (const s of S.students) {
    const patch = diffPatch(meta, s, extra[s.code] || {});
    if (Object.keys(patch).length) list.push([s.code, patch]);
  }
  if (withMeta || list.length) await be.updateMany(list, withMeta ? meta : undefined);
  return list.length;
}
async function saveMeta(meta, extra) {
  // prima di cancellare i giorni passati se ne tiene il riassunto (storico per le statistiche)
  const have = new Set((meta.hist || []).map((h) => h.id)), add = pastLog(meta, today()).filter((h) => !have.has(h.id));
  if (add.length) meta = { ...meta, hist: [...(meta.hist || []), ...add] };
  meta = { ...meta, slots: pruneOld(meta.slots || []), trainings: pruneOld(meta.trainings || []) };
  S.meta = meta;
  return syncSched(meta, extra, true);
}
// gli appuntamenti dei giorni passati si tolgono, così il documento resta piccolo
const pruneOld = (list) => list.filter((t) => t.date >= today());
// data di un pannello: c'è ed è da oggi in poi (un giorno passato verrebbe tolto subito da pruneOld, sparendo senza avviso)
const dateOk = (d) => (!parseDate(d) ? bad("date", "Scegli la data.") : d < today() ? bad("date", "Scegli un giorno da oggi in poi.") : true);

// sovrapposizioni: un allenamento conta un'ora; senza ora non si controlla
function clashes(list, skip = "") {
  const span = (t) => { const a = startOf(t); return [a, a + (t.dur || 60) * 60000]; };
  const ex = [...S.meta.trainings, ...S.meta.slots].filter((t) => t.id !== skip && t.time && t.date >= today());
  const out = new Set();
  for (const n of list) {
    if (!n.time) continue;
    const [a, b] = span(n);
    for (const e of ex) { if (e.date !== n.date) continue; const [c, d] = span(e); if (a < d && c < b) out.add(e); }
  }
  return [...out];
}
function clashOk(list, skip) {
  const c = clashes(list, skip);
  if (!c.length) return true;
  const e = c[0], what = !e.dur ? "un allenamento" : e.who ? `la lezione di ${nameOf(e.who)}` : "un orario libero";
  return ask(`${fmtDay(e.date)} alle ${e.time} c'è già ${what}${c.length > 1 ? ` (e altri ${c.length - 1})` : ""}. Aggiungere lo stesso?`);
}
const addMin = (hm, min) => { const [h, m] = hm.split(":").map(Number), t = h * 60 + m + min; return `${String(Math.floor(t / 60) % 24).padStart(2, "0")}:${String(t % 60).padStart(2, "0")}`; };
const lastPlace = () => [...S.meta.trainings, ...S.meta.slots].filter((t) => t.place).sort((a, b) => a.date.localeCompare(b.date)).map((t) => t.place).pop() || "";

// nuova versione: un solo pannello per aggiungere allenamenti e lezioni private, già sul giorno scelto
function apptSheet({ date = addDays(1), kind = "tr", who = "" } = {}) {
  if (date < today()) date = today();
  const studs = S.students;
  const f = openSheet({ title: "Nuovo appuntamento", body: `
    <fieldset class="seg"><legend>Che cosa</legend><div class="seg-opts">
      <label class="seg-opt kind"><input type="radio" name="kind" value="tr" ${kind === "tr" ? "checked" : ""}>${icon("group")}<span>Allenamento</span></label>
      <label class="seg-opt kind"><input type="radio" name="kind" value="les" ${kind === "les" ? "checked" : ""}>${icon("user")}<span>Privata</span></label>
    </div></fieldset>
    <div class="two"><label>Data<input type="date" name="date" required min="${today()}" value="${esc(date)}"></label>
      <label>Ora<input type="time" name="time" value="${kind === "les" ? "16:00" : ""}"></label></div>
    <fieldset class="kf" data-k="tr"><legend class="sr">Allenamento di gruppo</legend>
      <label>Per chi<select name="group"><option value="">Tutti gli alunni</option>
        ${S.meta.groups.map((g) => `<option value="${g.id}">${esc(g.name)}</option>`).join("")}</select></label></fieldset>
    <fieldset class="kf" data-k="les"><legend class="sr">Lezione privata</legend>
      <label>Con chi<select name="who"><option value="">Nessuno (orario libero)</option>
        ${studs.map((x) => `<option value="${x.code}" ${x.code === who ? "selected" : ""}>${esc(x.name)}</option>`).join("")}</select></label></fieldset>
    <details class="more"><summary>Altre opzioni</summary>
      <fieldset class="kf" data-k="les"><legend class="sr">Durata e ripetizioni</legend>
        <div class="two"><label>Durata<select name="dur">${[30, 45, 60, 90].map((m) => `<option value="${m}">${m} minuti</option>`).join("")}</select></label>
          <label>Quante di fila<select name="many">${[1, 2, 3, 4, 5, 6].map((n) => `<option value="${n}">${n === 1 ? "Una" : `${n} lezioni`}</option>`).join("")}</select></label></div>
        <label>Ripeti<select name="rep"><option value="1">Solo questa volta</option>${[2, 4, 8].map((n) => `<option value="${n}">Ogni settimana, per ${n} settimane</option>`).join("")}</select></label></fieldset>
      <label>Luogo<input name="place" maxlength="60" value="${esc(lastPlace())}" placeholder="Es. Palaghiaccio"></label>
      <label>Note<input name="note" maxlength="120" placeholder="Es. Portare i pattini da salto"></label>
    </details>
    <p class="appt-sum" id="apptSum"></p>
    ${sheetBtns("Salva")}`,
  onSubmit: async (fd) => {
    const k = fd.get("kind"), date = fd.get("date");
    if (!dateOk(date)) return false;
    const time = fd.get("time") || "", place = fd.get("place").trim(), note = fd.get("note").trim();
    if (k !== "les") {
      if (!(await clashOk([{ date, time }]))) return false;
      await saveMeta({ ...S.meta, trainings: [...S.meta.trainings, { id: newId(), date, time, group: validGroup(fd.get("group")), place, note }] });
      S.calD = date; S.calM = ym(date);
      return ok("Allenamento aggiunto");
    }
    const dur = Number(fd.get("dur")) || 30, many = Math.min(6, Number(fd.get("many")) || 1), rep = Math.min(8, Number(fd.get("rep")) || 1);
    const w = S.students.some((x) => x.code === fd.get("who")) ? fd.get("who") : "", d0 = parseDate(date), add = [];
    for (let r = 0; r < rep; r++) for (let i = 0; i < many; i++) {
      add.push({ id: newId(), date: localDate(new Date(d0.getFullYear(), d0.getMonth(), d0.getDate() + 7 * r)), time: addMin(time, i * dur), dur, place, note, who: w });
    }
    const have = S.meta.slots.filter((t) => t.date >= today()).length;
    if (have + add.length > MAX_SLOTS) return bad("many", `Al massimo ${MAX_SLOTS} orari in programma: ne puoi aggiungere ancora ${Math.max(0, MAX_SLOTS - have)}.`);
    if (!(await clashOk(add))) return false;
    await saveMeta({ ...S.meta, slots: [...S.meta.slots, ...add] });
    S.calD = date; S.calM = ym(date);
    ok(add.length === 1 ? (w ? `Lezione prenotata per ${nameOf(w)}` : "Orario libero aggiunto") : `${add.length} ${w ? `lezioni prenotate per ${nameOf(w)}` : "orari liberi aggiunti"}`);
  } });
  // si vedono (e si inviano) solo i campi del tipo scelto
  const sync = () => {
    const k = f.elements.kind.value;
    f.querySelectorAll(".kf").forEach((x) => { const off = x.dataset.k !== k; x.hidden = off; x.disabled = off; });
    f.elements.time.required = k === "les";
    if (k === "les" && !f.elements.time.value) f.elements.time.value = "16:00";
  };
  // riassunto in una frase di quello che verrà salvato (non annunciato a ogni tasto: niente aria-live)
  const summary = () => {
    const E = f.elements, d = E.date.value, t = E.time.value, when = `${d ? fmtDay(d).replace(/^\p{Lu}/u, (c) => c.toLowerCase()) : "giorno da scegliere"}${t ? ` alle ${t}` : ""}`;
    if (E.kind.value !== "les") {
      const g = groupName(S.meta, E.group.value);
      return `Allenamento per ${g ? `il gruppo ${g}` : "tutti gli alunni"}, ${when}.`;
    }
    const many = Number(E.many.value) || 1, rep = Number(E.rep.value) || 1, n = many * rep, w = E.who.value;
    const what = w ? `${n === 1 ? "Lezione" : `${n} lezioni`} con ${nameOf(w)}` : n === 1 ? "Un orario libero" : `${n} orari liberi`;
    return `${what} da ${E.dur.value} minuti, ${when}${many > 1 ? `, ${many} di fila` : ""}${rep > 1 ? `, ogni settimana per ${rep} settimane` : ""}.`;
  };
  const upd = () => { f.querySelector("#apptSum").textContent = summary(); };
  f.addEventListener("change", (e) => { if (e.target.name === "kind") sync(); upd(); });
  f.addEventListener("input", upd);
  sync(); upd();
}

function trainingSheet(t) {
  if (t === undefined) return;
  openSheet({ title: t ? "Modifica allenamento" : "Nuovo allenamento", body: `
    <div class="two"><label>Data<input type="date" name="date" required value="${esc(t ? t.date : addDays(1))}"></label>
      <label>Ora<input type="time" name="time" value="${esc(t ? t.time : "")}"></label></div>
    <label>Per chi<select name="group"><option value="">Tutti gli alunni</option>
      ${S.meta.groups.map((g) => `<option value="${g.id}" ${t && t.group === g.id ? "selected" : ""}>${esc(g.name)}</option>`).join("")}</select></label>
    <label>Luogo (facoltativo)<input name="place" maxlength="60" value="${esc(t && t.place)}" placeholder="Es. Palaghiaccio"></label>
    <label>Note (facoltative)<input name="note" maxlength="120" value="${esc(t && t.note)}" placeholder="Es. Portare i pattini da salto"></label>
    <p class="muted small">Gli alunni del gruppo vedono data, ora, luogo e note nella loro scheda.</p>
    ${sheetBtns("Salva")}
    ${t ? delBtn("Elimina allenamento") : ""}`,
  onSubmit: async (fd, sub) => {
    const all = S.meta.trainings;
    if (sub && sub.name === "del") {
      if (!(await ask("Eliminare questo allenamento?"))) return false;
      await saveMeta({ ...S.meta, trainings: all.filter((x) => x.id !== t.id) });
      return gone("Allenamento eliminato");
    }
    const date = fd.get("date");
    if (!dateOk(date)) return false;
    const item = { id: t ? t.id : newId(), date, time: fd.get("time") || "", group: validGroup(fd.get("group")),
      place: fd.get("place").trim(), note: fd.get("note").trim(), ...(t && t.n ? { n: t.n } : {}) };
    if (!(await clashOk([item], item.id))) return false;
    await saveMeta({ ...S.meta, trainings: pruneOld(t ? all.map((x) => (x.id === t.id ? item : x)) : [...all, item]) });
    ok(t ? "Allenamento aggiornato" : "Allenamento aggiunto");
  } });
}

// nuova versione: nome e componenti del gruppo nello stesso pannello (prima bisognava aprire il profilo di ogni alunno)

// sticker: a un alunno (con la scelta "tutto il suo gruppo") oppure a un gruppo intero
function stickerSheet({ code, group }) {
  const s = code && findStudent(code);
  const gid = group || (s && validGroup(s.group)), gname = groupName(S.meta, gid);
  const members = () => (gid ? S.students.filter((x) => x.group === gid) : []);
  if (!s && !members().length) return;
  const both = s && members().length > 1;
  const f = openSheet({ title: s ? `Sticker per ${esc(s.name)}` : `Sticker per il gruppo ${esc(gname)}`, body: `
    <fieldset class="stk-pick"><legend class="sr">Scegli lo sticker</legend>
      ${STICKERS.map(([k, l], i) => `<label class="stk-opt"><input type="radio" name="k" value="${k}" ${i === 0 ? "checked" : ""}>${sticker(k)}<span>${l}</span></label>`).join("")}</fieldset>
    <label>Messaggio<input name="msg" maxlength="60" value="${esc(STICKERS[0][2])}"></label>
    ${both ? `<fieldset class="seg"><legend>A chi</legend><div class="seg-opts">
      <label class="seg-opt"><input type="radio" name="to" value="one" checked><span>Solo a ${esc(s.name)}</span></label>
      <label class="seg-opt"><input type="radio" name="to" value="grp"><span>Tutto il gruppo (${members().length})</span></label></div></fieldset>` : ""}
    ${!s ? `<p class="muted small">Lo ricevono tutti i ${members().length} alunni del gruppo ${esc(gname)}.</p>` : ""}
    <p class="muted small">Appena apre l'app lo vede arrivare animato, poi resta nei suoi Progressi.</p>
    ${sheetBtns("Manda")}`,
  onSubmit: async (fd) => {
    const k = fd.get("k");
    if (!isSticker(k)) return false;
    const to = s && fd.get("to") !== "grp" ? [findStudent(s.code)].filter(Boolean) : members();
    if (!to.length) return false;
    const msg = (fd.get("msg") || "").trim() || STICKER_MSG[k], at = Date.now();
    await be.updateMany(to.map((x) => [x.code, { stickers: [...(x.stickers || []), { id: newId(), k, msg, at }].slice(-30) }]));
    ok(to.length === 1 ? `Sticker mandato a ${to[0].name}` : `Sticker mandato a ${to.length} alunni`);
  } });
  // il messaggio segue lo sticker scelto, finché non lo cambi a mano
  let touched = false;
  f.elements.msg.addEventListener("input", () => { touched = true; });
  f.addEventListener("change", (e) => { if (e.target.name === "k" && !touched) f.elements.msg.value = STICKER_MSG[e.target.value]; });
}

function groupSheet2(g) {
  const st = S.students;
  openSheet({ title: g ? "Modifica gruppo" : "Nuovo gruppo", focus: g ? "title" : "input", body: `
    <label>Nome del gruppo<input name="name" required maxlength="30" value="${esc(g && g.name)}" placeholder="Es. Sabato mattina"></label>
    ${st.length ? `<fieldset class="grp members"><legend class="cat">Chi ne fa parte</legend>
      ${st.map((x) => { const other = x.group && validGroup(x.group) && (!g || x.group !== g.id) ? groupName(S.meta, x.group) : "";
        return `<label class="chk"><input type="checkbox" name="m" value="${x.code}" ${g && x.group === g.id ? "checked" : ""}>
          <span class="txt">${esc(x.name)}${other ? `<small>Ora in ${esc(other)}: se lo scegli, cambia gruppo</small>` : ""}</span></label>`; }).join("")}
    </fieldset>` : ""}
    ${sheetBtns("Salva")}
    ${g ? delBtn("Elimina gruppo") : ""}`,
  onSubmit: async (fd, sub) => {
    if (sub && sub.name === "del") {
      if (!(await ask(`Eliminare il gruppo “${g.name}”? Gli alunni restano, senza gruppo. Gli allenamenti solo per questo gruppo vengono eliminati.`))) return false;
      const extra = Object.fromEntries(S.students.filter((x) => x.group === g.id).map((x) => [x.code, { group: "" }]));
      await saveMeta({ ...S.meta, groups: S.meta.groups.filter((x) => x.id !== g.id), trainings: S.meta.trainings.filter((t) => t.group !== g.id) }, extra);
      return gone("Gruppo eliminato");
    }
    const name = fd.get("name").trim();
    if (!name) return bad("name", "Scrivi il nome del gruppo.");
    if (S.meta.groups.some((x) => x.id !== (g && g.id) && norm(x.name) === norm(name))) return bad("name", "Esiste già un gruppo con questo nome.");
    const id = g ? g.id : newId(), picked = new Set(fd.getAll("m"));
    const groups = g ? S.meta.groups.map((x) => (x.id === id ? { ...x, name } : x)) : [...S.meta.groups, { id, name }];
    // chi entra prende questo gruppo, chi esce resta senza gruppo; tutto in un'unica scrittura
    const extra = {};
    for (const x of S.students) {
      if (picked.has(x.code) && x.group !== id) extra[x.code] = { group: id };
      else if (!picked.has(x.code) && x.group === id) extra[x.code] = { group: "" };
    }
    await saveMeta({ ...S.meta, groups }, extra);
    const n = Object.keys(extra).length;
    ok(`${g ? "Gruppo salvato" : "Gruppo creato"}${n ? ` · ${plural(n, "alunno spostato", "alunni spostati")}` : ""}`);
  } });
}

function groupSheet(g) {
  if (g !== undefined) groupSheet2(g);
}

// scrittura dell'alunno sulle lezioni private, con un messaggio chiaro se le regole del database non sono aggiornate
async function reqWrite(code, id, val) {
  try { await be.setReq(code, id, val); }
  catch (e) {
    console.warn(e);
    oops(e && e.code === "permission-denied" ? "Non riesco a inviarla: l'allenatrice deve aggiornare le regole del database" : "Connessione non riuscita. Riprova.");
  }
}

// orari per le lezioni private: uno o ripetuto ogni settimana; si può anche assegnare direttamente a un alunno
function slotSheet(t) {
  if (t === undefined) return;
  const B = t;
  // nuova versione: si può prenotare per qualunque alunno; in cima chi l'ha chiesto, da confermare con un tocco
  const privs = B ? S.students : S.students.filter((x) => x.priv || (t && x.code === t.who));
  const asks = B ? inbox().filter((x) => x.t.id === t.id) : [];
  openSheet({ title: t ? (B && !t.who ? OL : LP) : "Orari liberi", body: `
    ${asks.length ? `<h3 class="cat">${asks[0].kind === "cancel" ? "Disdetta" : asks.length === 1 ? "Chi l'ha chiesto" : `L'hanno chiesto in ${asks.length}`}</h3>
      <ul class="trs reqs">${asks.map(inboxRow).join("")}</ul>` : ""}
    <div class="two"><label>Data<input type="date" name="date" required value="${esc(t ? t.date : addDays(1))}"></label>
      <label>Ora<input type="time" name="time" required value="${esc(t ? t.time : "16:00")}"></label></div>
    <div class="two"><label>Durata<select name="dur">${[30, 45, 60, 90].map((m) => `<option value="${m}" ${(t ? t.dur : 30) === m ? "selected" : ""}>${m} minuti</option>`).join("")}</select></label>
      ${t ? "" : `<label>Ripeti<select name="rep"><option value="1">Solo questa volta</option>${[2, 4, 8].map((n) => `<option value="${n}">Per ${n} settimane</option>`).join("")}</select></label>`}</div>
    <label>Prenotata da<select name="who"><option value="">Nessuno: orario libero</option>
      ${privs.map((x) => `<option value="${x.code}" ${t && t.who === x.code ? "selected" : ""}>${esc(x.name)}</option>`).join("")}</select></label>
    <label>Luogo (facoltativo)<input name="place" maxlength="60" value="${esc(t ? t.place : "Palaghiaccio")}"></label>
    <label>Note (facoltative)<input name="note" maxlength="120" value="${esc(t && t.note)}" placeholder="Es. Portare la musica"></label>
    <p class="muted small">${privs.length ? "Gli orari liberi li vedono solo gli alunni con le lezioni private attive (si attivano nel loro Profilo)."
      : "Nessun alunno ha ancora le lezioni private: attivale nel Profilo di chi le fa."}</p>
    ${sheetBtns("Salva")}
    ${t ? delBtn("Elimina orario") : ""}`,
  onSubmit: async (fd, sub) => {
    const all = S.meta.slots;
    if (sub && sub.name === "del") {
      if (!(await ask(t.who ? `Eliminare la lezione di ${nameOf(t.who)}? Sparirà anche dalla sua app.` : "Eliminare questo orario?"))) return false;
      await saveMeta({ ...S.meta, slots: all.filter((x) => x.id !== t.id) });
      return gone("Orario eliminato");
    }
    const date = fd.get("date"), d0 = parseDate(date);
    if (!dateOk(date)) return false;
    const base = { time: fd.get("time") || "", dur: Number(fd.get("dur")) || 30, place: fd.get("place").trim(), note: fd.get("note").trim(),
      who: S.students.some((x) => x.code === fd.get("who")) ? fd.get("who") : "" };
    if (t) {
      if (B && !(await clashOk([{ ...base, date }], t.id))) return false;
      await saveMeta({ ...S.meta, slots: all.map((x) => (x.id === t.id ? { ...x, ...base, date, ...(base.who !== x.who ? { n: "" } : {}) } : x)) });
      return ok("Orario aggiornato");
    }
    const n = Number(fd.get("rep")) || 1;
    const add = Array.from({ length: n }, (_, k) => ({ id: newId(), date: localDate(new Date(d0.getFullYear(), d0.getMonth(), d0.getDate() + 7 * k)),
      ...base, who: k === 0 ? base.who : "" }));
    await saveMeta({ ...S.meta, slots: [...all, ...add] });
    ok(n === 1 ? "Orario aggiunto" : `${n} orari aggiunti`);
  } });
}

// nuova versione: aggiungi elementi. Una ricerca che serve anche per scriverne uno nuovo, il livello come schede,
// gli elementi come pulsanti da toccare. I filtri nascondono soltanto: quelli già scelti restano scelti.
// (Eccezione voluta a focus "input": la tastiera coprirebbe il catalogo, che è la parte principale.)
function progPicker() {
  const s = cur(), lv = lvlOf(s) || "base", have = new Set((s.progress || []).map(itemKey)), cat = catNow();
  const f = openSheet({ title: "Aggiungi elementi", body: `
    <div class="search" data-nodirty><label for="pq" class="sr">Cerca o scrivi un elemento nuovo</label>${icon("search")}
      <input id="pq" type="search" placeholder="Cerca o scrivi" autocomplete="off" autocorrect="off" spellcheck="false" enterkeyhint="done"></div>
    <fieldset class="seg" id="pLv" data-nodirty><legend>Livello</legend><div class="seg-opts">
      ${LEVELS.map(([k, l]) => `<label class="seg-opt lv"><input type="radio" name="plv" value="${k}" ${k === lv ? "checked" : ""}><span>${l}</span></label>`).join("")}</div></fieldset>
    <label class="chk new" id="newOpt" hidden><input type="checkbox" name="custom" checked>
      <span class="txt"><b>Nuovo: <span id="newName"></span></b><small>Non è nel catalogo: lo aggiungo in “Altro”, nel livello scelto.</small></span></label>
    <p class="muted small pick-hint">Tocca gli elementi da aggiungere. Quelli grigi con la spunta li ha già.</p>
    <div class="picks">${LEVELS.map(([L]) => Object.entries(cat[L]).map(([c, names]) => `<div class="pick-c" data-lv="${L}"><h3 class="cat">${c}</h3><div class="chips">
      ${names.map((n) => have.has(itemKey({ name: n }))
        ? `<span class="chip pick dis" data-n="${esc(norm(n))}">${icon("check")}<span>${esc(n)}</span><span class="sr">, già presente</span></span>`
        : `<label class="chip pick" data-n="${esc(norm(n))}"><input type="checkbox" name="pick" value="${esc(`${L}|${c}|${n}`)}">${icon("check")}<span>${esc(n)}</span></label>`).join("")}
      </div></div>`).join("")).join("")}</div>
    <p class="muted" id="noPick" hidden>Nessun elemento del catalogo con questo nome.</p>
    <button type="button" class="linkbtn cat-edit" data-act="c-cat">${icon("edit")} Cambia l'elenco degli elementi</button>
    ${sheetBtns("Aggiungi")}`,
  onSubmit: async (fd) => {
    const add = fd.getAll("pick").map((k) => { const [level, cat, ...n] = k.split("|"); return { level, cat, name: n.join("|") }; });
    const cn = f.querySelector("#pq").value.trim();
    if (cn && !f.querySelector("#newOpt").hidden && fd.get("custom")) add.push({ level: normLevel(fd.get("plv")) || lv, cat: "Altro", name: cn });
    if (!add.length) { oops("Tocca almeno un elemento, oppure scrivine uno nuovo nella ricerca"); return false; }
    const s2 = cur();
    await be.updateStudent(s2.code, {
      progress: [...(s2.progress || []), ...add.map((a) => ({ id: newId(), ...a, status: "todo", date: "", note: "" }))],
    });
    ok(add.length === 1 ? `${add[0].name} aggiunto` : `${add.length} elementi aggiunti`);
  } });
  const q = f.querySelector("#pq"), btn = f.querySelector("[type=submit]"), all = new Set(Object.values(cat).flatMap((c) => Object.values(c).flat()).map(norm));
  const upd = () => {
    const t = norm(q.value), L = f.elements.plv.value;
    f.querySelector("#pLv").hidden = !!t; // cercando, si cerca in tutti i livelli
    let any = 0;
    f.querySelectorAll(".pick-c").forEach((c) => {
      let vis = 0;
      c.querySelectorAll(".pick").forEach((p) => { const on = t ? p.dataset.n.includes(t) : true; p.hidden = !on; vis += on; });
      c.hidden = !vis || (!t && c.dataset.lv !== L);
      if (!c.hidden) any++;
    });
    const isNew = !!t && !all.has(t) && !have.has(itemKey({ name: q.value.trim() }));
    f.querySelector("#newOpt").hidden = !isNew;
    f.querySelector("#newName").textContent = q.value.trim();
    f.querySelector("#noPick").hidden = !!any || isNew || !t;
    const n = f.querySelectorAll("[name=pick]:checked").length + (isNew && f.elements.custom.checked ? 1 : 0);
    btn.textContent = n ? `Aggiungi (${n})` : "Aggiungi";
  };
  q.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); q.blur(); } });
  f.addEventListener("input", upd); f.addEventListener("change", upd);
  upd();
}

// ---------------------------------------------------------- elementi del pattinaggio (nuova versione)
// L'allenatrice cambia l'elenco proposto in "Aggiungi elementi". Salvato in meta.elements solo dalla prima modifica.
const elements = () => (S.meta.elements || defaultElements());
const catNow = () => (S.meta.elements ? catalogFrom(S.meta.elements) : CATALOG);
const lvSeg = (name, cur, legend = "Livello") => `<fieldset class="seg"><legend>${legend}</legend><div class="seg-opts">
  ${LEVELS.map(([k, l]) => `<label class="seg-opt lv"><input type="radio" name="${name}" value="${k}" ${k === cur ? "checked" : ""}><span>${l}</span></label>`).join("")}</div></fieldset>`;

function catSheet() {
  const L0 = S.catLv || "base", list = elements();
  const f = openSheet({ title: "Elementi del pattinaggio", live: true, body: `
    <p class="muted small">Sono gli elementi che proponi in «Aggiungi elementi». Tocca un elemento per cambiarlo o toglierlo: chi lo ha già nei progressi non perde niente.</p>
    ${lvSeg("clv", L0)}
    ${LEVELS.map(([L]) => `<div class="cat-lv" data-lv="${L}" ${L === L0 ? "" : "hidden"}>${CATEGORIES.map((c) => {
      const xs = list.filter((e) => e.level === L && e.cat === c);
      return xs.length ? `<h3 class="cat">${c}</h3><ul class="menu cat-l">${xs.map((e) => `<li><button type="button" class="mi" data-act="c-cat-ed" data-id="${esc(e.id)}"><span>${esc(e.name)}</span>${icon("chevron", "chev")}</button></li>`).join("")}</ul>` : "";
    }).join("") || `<p class="muted">Nessun elemento in questo livello.</p>`}</div>`).join("")}
    <button type="button" class="btn wide" data-act="c-cat-new">${icon("plus")} Nuovo elemento</button>
    ${S.meta.elements ? `<button type="button" class="linkbtn cat-edit" data-act="c-cat-reset">${icon("refresh")} Ripristina l'elenco iniziale</button>` : ""}
    <div class="sheet-btns"><button type="button" class="btn ghost wide" data-act="close">Fatto</button></div>` });
  f.addEventListener("change", (e) => {
    if (e.target.name !== "clv") return;
    S.catLv = e.target.value; f.dataset.dirty = "";
    f.querySelectorAll(".cat-lv").forEach((d) => { d.hidden = d.dataset.lv !== S.catLv; });
  });
}

function elementSheet(x) {
  const L = x ? x.level : S.catLv || "base";
  const users = (name) => S.students.filter((s) => (s.progress || []).some((p) => itemKey(p) === nameKey(name)));
  openSheet({ title: x ? "Modifica elemento" : "Nuovo elemento", focus: x ? "title" : "input", body: `
    <label>Nome<input name="name" required maxlength="60" value="${esc(x && x.name)}" placeholder="Es. Tre indietro esterno" autocomplete="off"></label>
    ${lvSeg("level", L)}
    <label>Categoria<select name="cat">${CATEGORIES.map((c) => `<option ${c === (x ? x.cat : "Altro") ? "selected" : ""}>${c}</option>`).join("")}</select></label>
    ${x && users(x.name).length ? `<p class="muted small">Ce l'hanno nei progressi ${nAlunni(users(x.name).length)}: se cambi il nome, cambia anche da loro.</p>` : ""}
    <div class="sheet-btns"><button type="button" class="btn ghost" data-act="c-cat-back">Indietro</button><button class="btn" type="submit">${x ? "Salva" : "Aggiungi"}</button></div>
    ${x ? delBtn("Togli dall'elenco") : ""}`,
  onSubmit: async (fd, sub) => {
    const list = elements().map((e) => ({ ...e }));
    if (sub && sub.name === "del") {
      if (!(await ask(`Togliere “${x.name}” dall'elenco? Chi lo ha già nei progressi lo tiene.`))) return false;
      await saveMeta({ ...S.meta, elements: list.filter((e) => e.id !== x.id) });
      gone(`${x.name} tolto dall'elenco`); catSheet(); return false;
    }
    const name = fd.get("name").trim().replace(/\s+/g, " ");
    if (!name) return bad("name", "Scrivi il nome dell'elemento.");
    if (list.some((e) => e.id !== (x && x.id) && nameKey(e.name) === nameKey(name))) return bad("name", "C'è già un elemento con questo nome.");
    const item = { id: x ? x.id : newId(), name, level: normLevel(fd.get("level")) || "base", cat: CATEGORIES.includes(fd.get("cat")) ? fd.get("cat") : "Altro" };
    // nome cambiato: si aggiorna anche negli alunni che hanno già l'elemento (stessa scrittura)
    const extra = {};
    if (x && x.name !== name) {
      for (const s of users(x.name)) extra[s.code] = { progress: s.progress.map((p) => (itemKey(p) === nameKey(x.name) ? { ...p, name } : p)) };
    }
    S.catLv = item.level;
    await saveMeta({ ...S.meta, elements: x ? list.map((e) => (e.id === x.id ? item : e)) : [...list, item] }, extra);
    const n = Object.keys(extra).length;
    ok(x ? (n ? `Elemento salvato, anche in ${nAlunni(n)}` : "Elemento salvato") : `${name} aggiunto all'elenco`);
    catSheet(); return false;
  } });
}

function exerciseSheet(x) {
  openSheet({ title: x ? "Modifica esercizio" : "Nuovo esercizio", focus: x ? "title" : "input", body: `
    <label>Esercizio<input name="title" required maxlength="80" list="ideas" value="${esc(x && x.title)}" placeholder="Es. Incrociati avanti in cerchio"></label>
    <datalist id="ideas">${EXERCISE_IDEAS.map((i) => `<option value="${esc(i)}">`).join("")}</datalist>
    <label>Dettagli<input name="detail" maxlength="120" value="${esc(x && x.detail)}" placeholder="Es. 5 giri per lato"></label>
    ${sheetBtns("Salva")}
    ${x ? delBtn("Elimina esercizio") : ""}`,
  onSubmit: async (fd, sub) => {
    const s = cur(), plan = [...(s.plan || [])];
    if (sub && sub.name === "del") {
      if (!(await ask(`Eliminare “${x.title}” dalla scheda?`))) return false;
      await be.updateStudent(s.code, { plan: plan.filter((p) => p.id !== x.id) });
      return gone("Esercizio eliminato");
    }
    if (!fd.get("title").trim()) return bad("title", "Scrivi il nome dell'esercizio.");
    const item = { id: x ? x.id : newId(), title: fd.get("title").trim(), detail: fd.get("detail").trim() };
    await be.updateStudent(s.code, { plan: x ? plan.map((p) => (p.id === x.id ? item : p)) : [...plan, item] });
    ok(x ? "Esercizio salvato" : `${item.title} aggiunto alla scheda`);
  } });
}

main();
