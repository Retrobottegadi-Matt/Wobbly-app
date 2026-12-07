// Animazioni fatte con Motion (https://motion.dev/docs/animate): versione "mini" (Web Animations API, ~6 KB),
// salvata in vendor/motion.js (niente CDN: privacy e funziona offline).
// Regole (vedi "Movimento calmo" in CLAUDE.md): curva unica --ease-ios, niente rimbalzi tranne gli sticker,
// solo transform e opacity (restano sulla GPU), niente con "Riduci animazioni" (telefono o Impostazioni).
// Se il file non si carica, l'app funziona lo stesso: semplicemente senza queste animazioni.
let M = null;
import("./vendor/motion.js").then((m) => { M = m; }).catch(() => {});

export const EASE = [0.32, 0.72, 0, 1]; // = --ease-ios in style.css
export const still = () => matchMedia("(prefers-reduced-motion: reduce)").matches || document.documentElement.dataset.motion === "reduce";
const on = () => !!M && !still();

// animazione calma (tween): durate in secondi, come in Motion
export function move(el, keyframes, opts = {}) {
  if (!el || !on()) return Promise.resolve();
  try { return M.animate(el, keyframes, { duration: 0.26, ease: EASE, ...opts }).finished.catch(() => {}); }
  catch { return Promise.resolve(); }
}

// molla con un po' di rimbalzo: SOLO per gli sticker (decorazione per i ragazzi)
export function bounce(el, keyframes, opts = {}) {
  if (!el || !on()) return Promise.resolve();
  try { return M.animate(el, keyframes, { type: M.spring, duration: 0.7, bounce: 0.45, ...opts }).finished.catch(() => {}); }
  catch { return Promise.resolve(); }
}

// Uscita di qualcosa che il codice ha già tolto (pannello, conferma, sticker): lo stato cambia subito
// (hidden, inert, focus restano sincroni) e sullo schermo resta per un attimo solo una copia da guardare,
// senza id, senza ruoli e non toccabile, che esce e poi sparisce.
// cls = classe che sostituisce l'id nello stile (es. #sheet → .sheet-ghost).
export function ghost(node, run, cls = "") {
  if (!node || !on() || window.__noExit) return;
  const g = node.cloneNode(true);
  g.removeAttribute("id"); g.removeAttribute("role"); g.removeAttribute("aria-modal");
  g.querySelectorAll("[id], [role], [aria-modal]").forEach((e) => { e.removeAttribute("id"); e.removeAttribute("role"); e.removeAttribute("aria-modal"); });
  g.hidden = false; g.inert = true; g.setAttribute("aria-hidden", "true"); g.classList.add("leaving");
  if (cls) g.classList.add(cls);
  // la copia mostra quello che c'era davvero: testo scritto nei campi, scelte e punto di scorrimento
  const src = node.querySelectorAll("input, textarea, select, .sheet-panel"), dst = g.querySelectorAll("input, textarea, select, .sheet-panel");
  document.body.appendChild(g);
  src.forEach((e, i) => { const d = dst[i]; if (!d) return;
    if ("value" in e && e.type !== "file") d.value = e.value;
    if ("checked" in e) d.checked = e.checked;
    d.scrollTop = e.scrollTop; });
  Promise.resolve(run(g)).catch(() => {}).finally(() => g.remove());
}
