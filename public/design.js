// Pagina di riferimento del design system (stile v11) — raggiungibile solo in modalità sviluppo: ?dev → #/design
// Ogni elemento riporta il nome reale del token o della classe, così si può chiedere "cambia --pink" o ".btn.ghost".
// Il markup degli esempi è quello scritto in app.js (feature, tabbar, weekStrip, empty…), reso statico.

import { icon, ICON_NAMES } from "./icons.js";
import { loadA11y, saveA11y, A11Y_OPTIONS, THEMES } from "./a11y.js";
import { STICKERS, sticker } from "./stickers.js";

const LS_PREFS = "pg_ds_prefs"; // solo override di colori e raggi (modalità dev)
const COLORS = ["--bg", "--surface", "--surface-2", "--ink", "--ink-on", "--muted", "--line", "--line-strong",
  "--lilac", "--yellow", "--pink", "--sage", "--sky", "--orange", "--on-pastel", "--on-pastel-inv", "--blue", "--blue-2", "--on-blue",
  "--nav-bg", "--nav-ink", "--nav-on", "--nav-on-ink", "--nav-line", "--danger-bg", "--danger-ink", "--ok-ink", "--focus"];

// Kiss & Cry (solo modalità sviluppo, classe .kc): codice colori "un colore, un significato"
const kcOn = () => document.documentElement.classList.contains("kc");
const KC_COLORS = ["--act", "--act-on", "--act-soft", "--act-ink", "--link", "--t-bg", "--t-ink", "--t-mk", "--l-bg", "--l-ink", "--l-mk",
  "--f-bg", "--f-ink", "--f-mk", "--g-bg", "--g-ink", "--gold", "--track", "--fill"];
const KC_PAIRS = [
  ["--act-on", "--act", 4.5, "Azione: numero delle richieste, spunta fatta"], ["--act-ink", "--act-soft", 4.5, "Elemento in corso"],
  ["--link", "--surface", 4.5, "Link su carta"], ["--link", "--bg", 4.5, "Link su sfondo"],
  ["--t-ink", "--t-bg", 4.5, "Allenamento (etichetta)"], ["--l-ink", "--l-bg", 4.5, "Lezione privata (etichetta)"],
  ["--f-ink", "--surface", 4.5, "Orario libero (etichetta tratteggiata)"], ["--g-ink", "--g-bg", 4.5, "Festa (traguardi)"],
  ["--t-mk", "--surface", 3, "Blocco allenamento nel calendario"], ["--l-mk", "--surface", 3, "Blocco lezione nel calendario"],
  ["--f-mk", "--surface", 3, "Bordo dell'orario libero"], ["--fill", "--track", 3, "Barra di avanzamento"],
];
const colors = () => (kcOn() ? [...COLORS, ...KC_COLORS] : COLORS);
const pairs = () => (kcOn() ? [...PAIRS.filter(([fg, bg]) => !["--blue", "--on-blue"].includes(fg) && bg !== "--blue"), ...KC_PAIRS] : PAIRS);

// coppie (testo, sfondo, soglia WCAG): 4.5 per testo normale, 3 per elementi UI / testo grande
const PAIRS = [
  ["--ink", "--bg", 4.5, "Testo su sfondo"], ["--ink", "--surface", 4.5, "Testo su carta"], ["--ink", "--surface-2", 4.5, "Testo su riquadro"],
  ["--ink-on", "--ink", 4.5, "Bottone nero, pulsante +, scelta selezionata"],
  ["--muted", "--bg", 4.5, "Testo secondario su sfondo"], ["--muted", "--surface", 4.5, "Testo secondario su carta"],
  ["--muted", "--surface-2", 4.5, "Testo secondario su riquadro"],
  ["--on-pastel", "--lilac", 4.5, "Carta in evidenza, numeri, codice (pervinca)"], ["--on-pastel", "--yellow", 4.5, "In corso, senza rete (giallo)"],
  ["--on-pastel", "--pink", 4.5, "Testo su rosa"], ["--on-pastel", "--sage", 4.5, "Fatto, avviso ok (salvia)"],
  ["--on-pastel", "--sky", 4.5, "Testo su azzurro"], ["--on-pastel", "--orange", 4.5, "Testo su arancio"],
  ["--on-pastel-inv", "--on-pastel", 4.5, "Spunta, freccia della carta in evidenza"],
  ["--on-blue", "--blue", 4.5, "Testo sul blu"],
  ["--nav-ink", "--nav-bg", 4.5, "Barra in basso"], ["--nav-on-ink", "--nav-on", 4.5, "Barra in basso, sezione attiva"],
  ["--danger-ink", "--danger-bg", 4.5, "Errori, bottone Elimina"], ["--surface", "--danger-ink", 4.5, "Pulsante rosso delle conferme"],
  ["--ok-ink", "--surface", 4.5, "Testo positivo"],
  ["--line-strong", "--bg", 3, "Bordo dei campi su sfondo"], ["--line-strong", "--surface", 3, "Bordo dei campi su carta"],
  ["--blue", "--surface-2", 3, "Barra di avanzamento"],
  ["--focus", "--bg", 3, "Anello di focus su sfondo"], ["--focus", "--surface", 3, "Anello di focus su carta"],
];

const rgbOf = (cssVar) => {
  const t = document.createElement("span");
  t.style.color = `var(${cssVar})`;
  document.body.appendChild(t);
  const m = getComputedStyle(t).color.match(/[\d.]+/g).map(Number);
  t.remove();
  return m;
};
const lum = ([r, g, b]) => {
  const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
};
const ratio = (a, b) => {
  const [x, y] = [lum(rgbOf(a)), lum(rgbOf(b))].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};
const toHex = (v) => {
  const [r, g, b] = rgbOf(v);
  return "#" + [r, g, b].map((n) => Math.round(n).toString(16).padStart(2, "0")).join("");
};
const cssVal = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

function loadPrefs() {
  try { return JSON.parse(localStorage.getItem(LS_PREFS) || "{}"); } catch { return {}; }
}
// chiamata da app.js solo in modalità dev: gli override non arrivano mai agli utenti veri
export function applyDevVars() {
  const p = loadPrefs();
  Object.entries(p.vars || {}).forEach(([k, v]) => document.documentElement.style.setProperty(k, v));
  return p;
}
function savePrefs(p) { try { localStorage.setItem(LS_PREFS, JSON.stringify(p)); } catch { /* ignora */ } }

export function renderDesign($root) {
  const prefs = applyDevVars();
  prefs.vars = prefs.vars || {};
  const a11y = loadA11y();

  const contrastRows = () => pairs().map(([fg, bg, min, label]) => {
    const r = ratio(fg, bg), ok = r >= min;
    return `<tr><td>${esc(label)}<br><code>${fg}</code> su <code>${bg}</code></td>
      <td style="background:var(${bg});color:var(${fg});padding:.4rem .6rem;font-weight:700">Aa</td>
      <td class="${ok ? "ok" : "ko"}">${r.toFixed(2)}:1 ${ok ? icon("check") : icon("close")}<span class="sr">${ok ? "sufficiente" : "insufficiente"}</span> <small>min ${min}</small></td></tr>`;
  }).join("");

  const tokenRows = colors().map((v) => `<div class="tok"><span class="sw" style="background:var(${v})" aria-hidden="true"></span>
    <div class="ed"><div><code>${v}</code><small data-hex="${v}">${toHex(v)}</small></div>
      <input type="color" data-var="${v}" value="${toHex(v)}" aria-label="Modifica ${v}"></div></div>`).join("");

  // un esempio = nome della classe sopra, markup vero dell'app sotto
  const ex = (name, html, note = "") => `<div class="spec"><code>${name}</code>${note ? `<p class="muted small">${note}</p>` : ""}<div class="ex">${html}</div></div>`;
  const sec = (title, body, intro = "") => `<h2>${title}</h2>${intro ? `<p class="muted small">${intro}</p>` : ""}<section class="card">${body}</section>`;
  const nav = (items, on, badge = 0) => `<nav class="bnav ico" aria-label="Esempio di barra in basso">${items.map(([ic, l], i) => `<a href="#/design"${i === on ? ' class="on" aria-current="page"' : ""}>${i === on ? '<span class="bnav-pill" aria-hidden="true"></span>' : ""}${icon(ic)}${i === 0 && badge ? `<b class="badge" aria-hidden="true">${badge}</b>` : ""}<span class="sr">${l}${i === 0 && badge ? `, ${badge} da confermare` : ""}</span></a>`).join("")}</nav>`;
  const week = [["mer", 25, 0], ["gio", 26, 1], ["ven", 27, 0], ["sab", 28, 0], ["dom", 29, 1], ["lun", 30, 0], ["mar", 1, 0]];
  const day = (wd, n, mo, color, items) => `<section class="dayc" style="--dc: var(${color})" aria-label="${wd} ${n} ${mo}">
    <h3 class="dayc-d"><span aria-hidden="true"><small>${wd}</small><b>${n}</b><small>${mo}</small></span><span class="sr">${wd} ${n} ${mo}</span></h3>
    <ul class="dayc-l">${items.map(([h, t, p]) => `<li><button class="dayc-i" type="button"><span><b>${h}</b>${t}<small>${p}</small></span>${icon("chevron", "chev")}</button></li>`).join("")}</ul></section>`;
  const st = { todo: "Da iniziare", doing: "In corso", done: "Completato" };
  const prow = (name, k, sub = "") => `<li><span class="txt"><b>${name}</b>${sub ? `<small${k === "doing" ? ' class="note"' : ""}>${sub}</small>` : ""}</span>
    <button class="st-ic ${k}" type="button" aria-label="${name}: ${st[k]}">${icon(k)}</button></li>`;
  const pick = (n, on) => `<label class="chip pick"><input type="checkbox"${on ? " checked" : ""}>${icon("check")}<span>${n}</span></label>`;

  $root.innerHTML = `<div class="ds">
  <header class="top back"><a href="#/coach" class="icon" aria-label="Esci dalla pagina design">${icon("back")}</a>
    <div class="grow"><p class="eyebrow">Solo modalità sviluppo · ${kcOn() ? "stile Kiss & Cry" : "stile v11"}</p><h1>Design system</h1></div></header>
  <p class="muted">Ogni voce mostra il nome reale del token o della classe. Per una modifica precisa scrivi, ad esempio:
    “<code>--lilac</code> più chiaro” o “<code>.btn.ghost</code> con bordo più sottile”. Gli esempi usano il markup vero dell'app.</p>

  ${sec("Accessibilità (anteprima)", `<p class="muted small">Riferimento: WCAG 2.2 AA e linee guida Apple (testo dinamico, contrasto, riduzione movimento, VoiceOver, target ≥ 44 pt).
    Sono le stesse opzioni che alunni e allenatrice trovano in Impostazioni → Accessibilità (<code>a11y.js</code>, chiave <code>pg_a11y</code>).</p>
    <fieldset class="seg"><legend>Tema (verifica i contrasti anche in scuro)</legend><div class="seg-opts">
      ${THEMES.map(([k, ic, label]) => `<label class="seg-opt"><input type="radio" name="dsTheme" value="${k}" ${(a11y.theme || "auto") === k ? "checked" : ""}>${icon(ic)}<span>${label}</span></label>`).join("")}
    </div></fieldset>
    <div class="toggles">${A11Y_OPTIONS.map(([k, , label]) =>
      `<label><input type="checkbox" role="switch" class="switch" data-pref="${k}" ${a11y[k] ? "checked" : ""}> ${label}</label>`).join("")}
    </div>`)}

  ${sec("Colori (modificabili dal vivo)", `${tokenRows}
    <div class="row"><button class="btn ghost" data-ds="copy" type="button">${icon("copy")} Copia CSS modificato</button>
      <button class="btn ghost" data-ds="reset" type="button">${icon("refresh")} Ripristina</button></div>`,
    "Pagina <code>--bg</code>, carte bianche <code>--surface</code>, azioni nere <code>--ink</code>, pervinca <code>--lilac</code> come colore dell'app. Sui pastelli il testo è sempre <code>--on-pastel</code>. Token in <code>:root.beta</code> e nei due blocchi scuri identici di <code>style.css</code>.")}

  ${sec("Contrasto calcolato", `<table id="dsContrast" style="width:100%;border-collapse:collapse">${contrastRows()}</table>`)}

  ${sec("Tipografia", `
    <div class="spec"><code>.eyebrow</code> (riga sopra il titolo, sempre presente)<p class="eyebrow" style="margin:.2rem 0 0">Mercoledì 25 novembre</p></div>
    <div class="spec"><code>h1</code> (34px, al massimo 8vw)<p class="ds-h1">Calendario</p></div>
    <div class="spec"><code>.sec-h.out h2</code> (titolo di sezione fuori dalla carta, 19px)<p class="ds-h2">Prossimi allenamenti</p></div>
    <div class="spec"><code>.feat-k</code> · <code>.feat-t</code> (carta in evidenza)<p class="ds-kicker">Prossimo allenamento</p><p class="ds-feat">Domani · sab 21 nov</p></div>
    <div class="spec"><code>.stat b</code> (numeri pieni)<p class="ds-stat">72%</p></div>
    <div class="spec"><code>body · --fs-body</code> (17px)<p style="margin:0">Limoni avanti e indietro</p></div>
    <div class="spec"><code>small · --fs-small</code><small>Sabato mattina · Palaghiaccio</small></div>
    <div class="spec"><code>.cat</code><h3 class="cat" style="margin:0">Salti</h3></div>
    <p class="muted small">Carattere di sistema (SF Pro su iPhone), nessun font esterno. Tutto in rem: "Testo più grande" moltiplica ×1.3.</p>`)}

  ${sec("Forme", `
    <div class="ed"><label for="rR">Raggio carte <code>--r</code></label><input id="rR" type="range" min="8" max="40" value="${parseInt(cssVal("--r"))}" data-range="--r"></div>
    <div class="ed"><label for="rL">Raggio pannelli <code>--r-lg</code></label><input id="rL" type="range" min="8" max="48" value="${parseInt(cssVal("--r-lg"))}" data-range="--r-lg"></div>
    <p class="muted small">Campi <code>--r-sm</code> · pill <code>--r-pill</code> · target minimo <code>--target</code> (2.75rem = 44px). Carte senza bordo con <code>--shadow</code> (in scuro un filo <code>--line</code>).</p>`)}

  <h2>Struttura delle pagine</h2>
  <p class="muted small">Ogni pagina: <code>head()</code> con la riga sopra sempre presente e, a destra, il "?" dell'aiuto (allenatrice anche l'ingranaggio);
    sezioni con <code>sect()</code> (titolo fuori dalla carta); stati vuoti con <code>empty()</code>; barra in basso solo icone, allenatrice con il pulsante +.</p>
  <div class="card ds-frame"><header class="top" style="margin:0"><div class="grow"><p class="eyebrow">Mercoledì 25 novembre</p><p class="ds-h1">Oggi</p></div>
    <div class="top-acts"><button class="icon" type="button" aria-label="Aiuto: come funziona questa pagina">${icon("help")}</button><button class="icon" type="button" aria-label="Impostazioni">${icon("settings")}</button></div></header></div>
  ${ex(".feat (allenatrice: pulsante · alunno: sola lettura)", `<button class="feat" type="button"><span class="sun" aria-hidden="true">${icon("skate")}</span>
    <span class="feat-k">Prossimo allenamento</span><b class="feat-t">Domani · gio 26 nov</b>
    <span class="feat-s">18:00 · Allenamento · Agonisti · Palaghiaccio</span><span class="feat-s note">Portare i pattini da salto</span>
    <span class="sr">Tocca per modificare</span><span class="feat-go" aria-hidden="true">${icon("arrow")}</span></button>
    <div class="feat" role="group" aria-label="Esempio: la tua prossima lezione"><span class="sun" aria-hidden="true">${icon("user")}</span>
    <span class="feat-k">La tua prossima lezione</span><b class="feat-t">Sabato 28 nov</b><span class="feat-s">16:00 · 30 min · Palaghiaccio</span></div>`,
    "Pervinca con sfumature arancio e rosa nell'angolo; pattino per gli allenamenti, persona per le lezioni.")}
  ${ex(".week (Oggi dell'alunno)", `<ol class="week" aria-label="Esempio: i prossimi 7 giorni">${week.map(([w, n, h], k) => `<li class="${k === 0 ? "today" : ""}${h ? " has" : ""}" aria-label="${w} ${n}: ${h ? "1 appuntamento" : "niente"}">
      <span aria-hidden="true">${w}</span><b aria-hidden="true">${n}</b><i aria-hidden="true">${h ? icon("skate") : ""}</i></li>`).join("")}</ol>`)}
  ${ex(".stats · .stat", `<ul class="stats">
      <li class="stat"><span>${icon("users")}Alunni</span><b><span>10</span></b></li>
      <li class="stat"><span>${icon("chart")}Media progressi</span><b><span>72</span>%</b></li>
      <li class="stat"><span>${icon("clock")}Attivi in 7 giorni</span><b><span>8</span><small> su 10</small></b></li></ul>`)}
  ${ex(".empty", `<div class="card"><div class="empty">${icon("calendar")}<b>Nessun allenamento in programma</b><p>Tocca + per aggiungerne uno.</p></div></div>
    <div class="card"><div class="empty">${icon("group")}<b>Ancora nessun gruppo</b><p>Dividi gli alunni in gruppi per trovarli prima e programmare allenamenti solo per loro.</p>
    <button class="btn ghost wide" type="button">${icon("plus")} Nuovo gruppo</button></div></div>`)}
  ${ex(".dock · .bnav.ico · .fab", `<div class="dock ds-static">${nav([["home", "Oggi"], ["users", "Alunni"], ["calendar", "Calendario"]], 0, 1)}<button class="fab" type="button" aria-label="Nuovo appuntamento">${icon("plus")}</button></div>
    <div class="dock ds-static">${nav([["home", "Oggi"], ["chart", "Progressi"], ["user", "Profilo"]], 1)}</div>`,
    "Solo icone (il nome resta in <code>.sr</code> per VoiceOver), pillola nera sulla voce attiva, numero = richieste da confermare.")}
  ${ex(".tabs (dettaglio alunno)", `<nav class="tabs" aria-label="Esempio di sezioni"><a href="#/design">Profilo</a><a href="#/design" class="on" aria-current="page">Progressi</a><a href="#/design">Scheda</a><a href="#/design">Invito</a></nav>`)}

  ${sec("Bottoni", `
    ${ex(".btn · .btn.ghost · :disabled", `<div class="row"><button class="btn" type="button">${icon("plus")} Aggiungi elemento</button><button class="btn ghost" type="button">Annulla</button><button class="btn" type="button" disabled>Salva</button></div>`)}
    ${ex(".btn.busy (mentre salva)", `<div class="row"><button class="btn busy" type="button" aria-busy="true">Salva</button></div>`)}
    ${ex(".btn.sm · .linkbtn", `<div class="row"><button class="btn sm ghost" type="button">${icon("reorder")} Riordina</button><button class="linkbtn" type="button">${icon("logout")} Esci</button></div>`)}
    ${ex(".btn.danger-solid (conferme pericolose) · .btn.danger.del (sempre su una riga separata)", `<div class="row"><button class="btn danger-solid" type="button">Elimina</button></div>
      <button class="btn danger wide del" type="button">${icon("trash")} Elimina alunno</button>`)}
    ${ex(".icon · .icon.sm · :disabled", `<div class="row"><button class="icon" type="button" aria-label="Impostazioni">${icon("settings")}</button>
      <button class="icon sm" type="button" aria-label="Sposta giù">${icon("down")}</button><button class="icon sm" type="button" aria-label="Sposta su" disabled>${icon("up")}</button></div>`)}
    ${ex(".menu .mi", `<ul class="menu"><li><button class="mi" type="button">${icon("download")}<span>Esporta backup</span>${icon("chevron", "chev")}</button></li>
      <li><button class="mi" type="button">${icon("upload")}<span>Ripristina da backup</span>${icon("chevron", "chev")}</button></li></ul>`)}
    ${ex(".chip (idee per la Scheda)", `<div class="chips"><button class="chip" type="button">Incrociati avanti</button><button class="chip" type="button">Spirale</button>
      <button class="chip" type="button">Limoni</button><button class="chip" type="button">Entrata in trottola</button></div>`)}`)}

  ${sec("Righe ed elenchi", `
    ${ex(".srow (elenco alunni)", `<div class="plainlist"><ul class="rows">
      <li><a href="#/design" class="srow"><span class="av" style="background:var(--sky)" aria-hidden="true">B</span><span class="txt"><b>Bea</b><small>Avanzato</small></span><span class="pill" aria-label="progressi 82%">82%</span>${icon("chevron", "chev")}</a></li>
      <li><a href="#/design" class="srow"><span class="av" style="background:var(--lilac)" aria-hidden="true">E</span><span class="txt"><b>Emma</b><small>Intermedio · Lezioni private</small></span><span class="pill" aria-label="progressi 80%">80%</span>${icon("chevron", "chev")}</a></li></ul></div>`)}
    ${ex(".check · .check.on (Scheda)", `<ul class="checks">
      <li><div class="check ro"><span class="box"></span><span class="txt"><b>Spirale tenuta 5 secondi</b><small>Da fare</small></span></div></li>
      <li><div class="check on ro"><span class="box" aria-hidden="true">${icon("check")}</span><span class="txt"><b>Incrociati avanti in cerchio</b><small>Fatto oggi alle 17:20</small></span></div></li></ul>`)}
    ${ex(".prog · .st-ic · .legend · .lvl (Progressi)", `<p class="legend">${Object.keys(st).map((k) => `<span class="lg"><span class="st-ic xs ${k}">${icon(k)}</span>${st[k]}</span>`).join("")}</p>
      <span class="lvl">Intermedio</span><h4 class="cat">Salti</h4>
      <ul class="prog">${prow("Toe loop", "done", "Completato il 12 novembre")}${prow("Salchow", "doing", "Attenzione al filo in entrata")}${prow("Rittberger", "todo")}</ul>`,
      "Lo stato non è mai solo colore: forma diversa per icona, legenda sempre visibile, nome letto da VoiceOver.")}
    ${ex(".pill · .bar", `<div class="sum"><span class="pill" aria-label="progressi 60%">60%</span><div class="bar" aria-hidden="true"><span style="width:60%"></span></div></div>`)}
    ${ex(".hbars (Statistiche)", `<ul class="hbars">${[["Base", 4, 55], ["Intermedio", 3, 80], ["Avanzato", 3, 86]].map(([l, n, v]) => `<li>
      <span class="hb-l"><b>${l}</b><small>${n} alunni</small></span><span class="hb-v">${v}%</span><span class="hb-t" aria-hidden="true"><i style="width:${v}%"></i></span></li>`).join("")}</ul>`)}`)}

  <h2>Calendario</h2>
  <p class="muted small">Elenco: un giorno = una carta colorata (<code>.dayc</code>, colore per giorno della settimana) con la data grande. Il mese (<code>.cal</code>) è nella pagina Calendario.</p>
  <div class="ds-days">${day("gio", 26, "nov", "--sage", [["16:00", "Orario libero", "Palaghiaccio"], ["18:00", "Allenamento · Agonisti", "Palaghiaccio"]])}
    ${day("ven", 27, "nov", "--yellow", [["09:00", "Lezione privata · Giulia", "Palaghiaccio"]])}</div>

  ${sec("Moduli", `
    ${ex("fieldset.seg · .seg-opt (scelta singola)", `<fieldset class="seg"><legend>Stato</legend><div class="seg-opts">${Object.keys(st).map((k, i) => `<label class="seg-opt ${k}"><input type="radio" name="dsSt"${i === 1 ? " checked" : ""}>${icon(k)}<span>${st[k]}</span></label>`).join("")}</div></fieldset>
      <fieldset class="seg"><legend>Livello</legend><div class="seg-opts">${["Base", "Intermedio", "Avanzato"].map((l, i) => `<label class="seg-opt"><input type="radio" name="dsLv"${i === 0 ? " checked" : ""}><span>${l}</span></label>`).join("")}</div></fieldset>`,
      "Selezionata: nera; per lo stato il colore del cerchio.")}
    ${ex(".chip.pick (scelte multiple, Aggiungi elementi)", `<div class="sheet-panel ds-static"><div class="chips">${pick("Limoni", 1)}${pick("Rittberger")}${pick("Controvolta", 1)}${pick("Axel")}
      <span class="chip pick dis">${icon("check")}<span>Mohawk</span><span class="sr">, già presente</span></span></div></div>`)}
    ${ex("details.more (Altre opzioni)", `<div class="sheet-panel ds-static"><details class="more"><summary>Altre opzioni</summary><label>Luogo<input value="Palaghiaccio"></label></details></div>`)}
    ${ex(".f-err (errore sotto il campo)", `<div class="sheet-panel ds-static"><label>Soprannome<input value="Giulia" aria-invalid="true" aria-describedby="dsErr"><small class="f-err" id="dsErr">${icon("alert")}<span>C'è già un alunno con questo soprannome</span></small></label></div>`)}
    ${ex(".search", `<div class="search">${icon("search")}<input type="search" placeholder="Cerca un alunno" aria-label="Esempio: cerca un alunno"></div>`)}
    ${ex(".code-in · .bigcode.tap", `<label for="dsIn" class="muted small">Codice invito</label><input id="dsIn" class="code-in" value="ABCD-EFGH-JKMN">
      <button type="button" class="bigcode tap" aria-label="Codice: A B C D - E F G H - J K M N. Tocca per copiarlo">ABCD-EFGH-JKMN<small>${icon("copy")} Tocca per copiarlo</small></button>`)}`)}

  ${sec("Avvisi e conferme", `
    ${ex(".toast[data-kind] (ok · del · err · semplice)", `<div class="ds-toasts">${[["ok", "Elemento aggiunto"], ["del", "Esercizio tolto"], ["err", "Scegli una data da oggi in poi"], ["", "Codice copiato"]].map(([k, t]) => `<div class="toast ds-static" data-kind="${k}">${t}</div>`).join("")}</div>`,
      "Icona + testo, mai solo colore; l'errore resta 5,5 s e scuote di 3px.")}
    ${ex(".ask-card (finestra di conferma)", `<div class="ask-card danger ds-static"><span class="ask-ic" aria-hidden="true">${icon("trash")}</span><p class="ds-ask">Eliminare Giulia? Progressi e scheda andranno persi.</p>
      <div class="sheet-btns"><button type="button" class="btn ghost">Indietro</button><button type="button" class="btn danger-solid">Elimina</button></div></div>`)}
    ${ex(".offline (senza connessione)", `<p class="offline-pv">${icon("alert")}<span>Sei offline: le modifiche partono appena torna la connessione.</span></p>`)}
    ${ex(".stuck (l'app non riesce a caricarsi)", `<div class="center stuck" style="min-height:0"><p><b>L'app non riesce a caricarsi.</b></p>
      <p class="muted small">Controlla la connessione, poi tocca Riprova.</p><p class="muted small">Fermo su: lettura degli alunni</p><button class="btn" type="button">Riprova</button></div>`)}
    <div class="row"><button class="btn" data-ds="sheet" type="button">Apri pannello</button>
      <button class="btn ghost" data-ds="toast" type="button">Mostra avviso</button></div>
    <p class="muted small"><code>.sheet-panel</code> · <code>.sheet-h</code> (titolo + chiudi) · <code>#toast</code></p>`)}

  ${sec("Sticker", `<ul class="stk-wall">${STICKERS.map(([k, l, m], i) => `<li style="--i:${i}"><button class="stk-b" type="button" aria-label="${l}: ${m}">${sticker(k)}</button></li>`).join("")}</ul>
    <p class="muted small">Disegni a colori di <code>stickers.js</code> (non icone): bordo bianco, colori dai token.</p>`)}

  ${sec("Icone", `<p class="muted small">In <code>icons.js</code> (${ICON_NAMES.length} icone), si usano con <code>icon("nome")</code>. Sempre decorative: il nome accessibile sta sul pulsante.</p>
    <ul class="icons">${ICON_NAMES.map((n) => `<li>${icon(n)}<code>${n}</code></li>`).join("")}</ul>`)}

  ${sec("Banner", `<div class="demo"><code>.demo</code> banner demo</div><div class="demo dev"><code>.demo.dev</code> banner sviluppo</div>
    <p class="muted small">Solo in demo e sviluppo. Nel tema scuro l'anello di focus su questi fondi si vede poco (da correggere).</p>`)}
  </div>`;

  const refresh = () => {
    document.getElementById("dsContrast").innerHTML = contrastRows();
    $root.querySelectorAll("[data-hex]").forEach((e) => { e.textContent = toHex(e.dataset.hex); });
    $root.querySelectorAll(".tok .sw").forEach((e, i) => { e.style.background = `var(${colors()[i]})`; });
    $root.querySelectorAll("input[data-var]").forEach((e) => { e.value = toHex(e.dataset.var); });
  };

  $root.onchange = $root.oninput = (e) => {
    const t = e.target;
    if (t.dataset.pref) { const a = loadA11y(); a[t.dataset.pref] = t.checked; saveA11y(a); refresh(); }
    if (t.name === "dsTheme") { const a = loadA11y(); a.theme = t.value; saveA11y(a); refresh(); }
    if (t.dataset.var) { prefs.vars[t.dataset.var] = t.value; document.documentElement.style.setProperty(t.dataset.var, t.value); savePrefs(prefs); refresh(); }
    if (t.dataset.range) { const v = t.value + "px"; prefs.vars[t.dataset.range] = v; document.documentElement.style.setProperty(t.dataset.range, v); savePrefs(prefs); }
  };
  $root.onclick = async (e) => {
    const a = e.target.closest("[data-ds]");
    if (!a) return;
    if (a.dataset.ds === "reset") {
      Object.keys(prefs.vars).forEach((k) => document.documentElement.style.removeProperty(k));
      prefs.vars = {}; savePrefs(prefs); renderDesign($root);
    }
    if (a.dataset.ds === "copy") {
      const css = ":root {\n" + Object.entries(prefs.vars).map(([k, v]) => `  ${k}: ${v};`).join("\n") + "\n}";
      try { await navigator.clipboard.writeText(css); window.dispatchEvent(new CustomEvent("ds-toast", { detail: "CSS copiato" })); }
      catch { window.dispatchEvent(new CustomEvent("ds-toast", { detail: css })); }
    }
    if (a.dataset.ds === "toast") window.dispatchEvent(new CustomEvent("ds-toast", { detail: "Salvato" }));
    if (a.dataset.ds === "sheet") window.dispatchEvent(new CustomEvent("ds-sheet"));
  };
}
