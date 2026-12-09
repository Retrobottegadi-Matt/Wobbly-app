// Pagina "Impara" (prima solo in modalità sviluppo): come è fatto il pattino e come si fanno gli esercizi.
// Spiegazioni INDICATIVE, da far controllare all'allenatrice: lei ha sempre l'ultima parola.
// Disegni SVG fatti a mano, colori solo dai token CSS (niente esadecimali), sempre role="img" con aria-label;
// ogni disegno ha accanto lo stesso contenuto scritto (il disegno non è mai l'unica spiegazione).
//  - trace(): traccia sul ghiaccio vista dall'alto, si disegna da sola (piede destro = linea continua blu,
//    sinistro = tratteggiata scura, lettere D/S, frecce = direzione). "Rivedi" la ridisegna.
//  - feet(): i piedi visti dall'alto (D/S scritti, piede sollevato = contorno tratteggiato).
//  - figure(): omino visto di lato, pose date da angoli (0 = gamba/braccio verso il basso, positivo = in avanti).
import { itemKey } from "./catalog.js";

const R = Math.PI / 180, f1 = (n) => Math.round(n * 10) / 10;
const at = (p, len, deg) => [p[0] + len * Math.sin(deg * R), p[1] + len * Math.cos(deg * R)];
const svg = (vb, label, inner, cls = "") => `<svg class="lsvg ${cls}" viewBox="${vb}" role="img" aria-label="${label}" focusable="false">${inner}</svg>`;

// ---------------------------------------------------------- omino visto di lato
// pose: { lean, l: [coscia, stinco, piede], r: [...], al: [braccio, avambraccio], ar, flip, on: "l"|"r" (gamba d'appoggio) }
// il piede (lama) di base è orizzontale; il terzo numero lo ruota (90 = punta in su, -90 = punta in giù)
export function figure(p, label) {
  const hip = [60, 60], lean = p.lean || 0;
  const neck = [hip[0] + 31 * Math.sin(lean * R), hip[1] - 31 * Math.cos(lean * R)];
  const head = [neck[0] + 10 * Math.sin(lean * R), neck[1] - 10 * Math.cos(lean * R)];
  const sh = [neck[0] - 3 * Math.sin(lean * R), neck[1] + 3 * Math.cos(lean * R)];
  const leg = (a) => {
    const knee = at(hip, 24, a[0]), ank = at(knee, 24, a[1]), f = (a[2] || 0) * R;
    const u = [Math.cos(f), -Math.sin(f)], n = [Math.sin(f), Math.cos(f)];
    const c = [ank[0] + 7 * n[0] + 3 * u[0], ank[1] + 7 * n[1] + 3 * u[1]];
    const b1 = [c[0] - 12 * u[0], c[1] - 12 * u[1]], b2 = [c[0] + 12 * u[0], c[1] + 12 * u[1]];
    const toe = [b2[0] + 3 * u[0] - 3 * n[0], b2[1] + 3 * u[1] - 3 * n[1]];
    return { knee, ank, b1, b2, toe, boot: [ank[0] + 4 * n[0] + 6 * u[0], ank[1] + 4 * n[1] + 6 * u[1]] };
  };
  const L = leg(p.l || [0, 0]), Rr = leg(p.r || [0, 0]);
  const arm = (a) => { const e = at(sh, 17, a[0]); return [e, at(e, 15, a[1])]; };
  const AL = arm(p.al || [0, 0]), AR = arm(p.ar || [0, 0]);
  // la parte più bassa (lama, ginocchio o anca) appoggia sul ghiaccio
  const low = Math.max(...[L, Rr].flatMap((g) => [g.b1[1], g.b2[1], g.knee[1] + 3]), hip[1] + 3);
  const dy = f1(124 - low);
  const ln = (a, b, cls = "") => `<path class="${cls}" d="M${f1(a[0])} ${f1(a[1])}L${f1(b[0])} ${f1(b[1])}"/>`;
  const legSvg = (g, on) => `<g class="lf-leg${on ? " on" : ""}">${ln(hip, g.knee)}${ln(g.knee, g.ank)}${ln(g.ank, g.boot, "lf-boot")}
    ${ln(g.b1, g.b2, "lf-blade")}${ln(g.b2, g.toe, "lf-blade")}</g>`;
  const back = p.on === "l" ? Rr : L, front = p.on === "l" ? L : Rr;
  const body = `<g transform="translate(0 ${dy})">
    ${legSvg(back, false)}${ln(AR[0], sh)}${ln(AR[0], AR[1])}
    ${ln(hip, sh, "lf-torso")}<circle class="lf-head" cx="${f1(head[0])}" cy="${f1(head[1])}" r="8"/>
    ${legSvg(front, !!p.on)}${ln(sh, AL[0])}${ln(AL[0], AL[1])}</g>`;
  return svg("0 0 120 132", label, `<path class="lf-ice" d="M4 125.5H116"/>
    <g class="lf"${p.flip ? ' transform="translate(120 0) scale(-1 1)"' : ""}>${body}</g>`, "fig");
}

// ---------------------------------------------------------- piedi visti dall'alto
// [x, y, rotazione in gradi (0 = punta in su), "S"|"D", sollevato?]; frecce: [x1, y1, x2, y2]
const FOOT = "M-8 16Q-10-6-6-15Q0-23 6-15Q10-6 8 16Q0 22-8 16Z";
const arrowHead = (x, y, deg) => `<path class="lt-ah" d="M-6-5L0 0L-6 5" transform="translate(${f1(x)} ${f1(y)}) rotate(${f1(deg)})"/>`;
const arrow = ([x1, y1, x2, y2]) => `<path class="lt-arr" d="M${x1} ${y1}L${x2} ${y2}"/>${arrowHead(x2, y2, Math.atan2(y2 - y1, x2 - x1) / R)}`;
export function feet(list, arrows, label, extra = "") {
  return svg("0 0 120 100", label, `<rect class="lt-rink" x="1" y="1" width="118" height="98" rx="14"/>${extra}
    ${list.map(([x, y, rot, s, up]) => `<g transform="translate(${x} ${y}) rotate(${rot})" class="lfoot ${s === "D" ? "d" : "s"}${up ? " up" : ""}">
      <path d="${FOOT}"/><path class="lfoot-b" d="M0-19V19"/></g><text class="lf-l" x="${x}" y="${y + 4}">${s}</text>`).join("")}
    ${arrows.map(arrow).join("")}`, "feet");
}

// ---------------------------------------------------------- traccia sul ghiaccio
// paths: [d, "S"|"D", [freccia x, y, gradi], [lettera x, y], durata s]; notes: [[x, y, testo]]
function trace(paths, label, notes = [], extra = "") {
  let t = 0;
  const ps = paths.map(([d, foot, ar, lb, dur = 0.9]) => {
    const st = `--d:${f1(t)}s;--t:${dur}s`; t += dur * 0.85;
    return `<g style="${st}"><path class="lt-p ${foot === "D" ? "d" : "s"}" d="${d}" pathLength="1"/>${foot === "S" ? `<path class="lt-gap" d="${d}"/>` : ""}
      ${ar ? `<g class="lt-a">${arrowHead(...ar)}</g>` : ""}${lb ? `<text class="lt-l lt-a" x="${lb[0]}" y="${lb[1]}">${foot}</text>` : ""}</g>`;
  }).join("");
  return `<figure class="lt play">${svg("0 0 300 160", label, `<rect class="lt-rink" x="1" y="1" width="298" height="158" rx="18"/>${extra}${ps}
    ${notes.map(([x, y, s]) => `<text class="lt-n" x="${x}" y="${y}">${s}</text>`).join("")}`, "trace")}
    <figcaption class="lt-key"><span><i class="k d" aria-hidden="true"></i>Destro (D): linea continua</span><span><i class="k s" aria-hidden="true"></i>Sinistro (S): tratteggiata</span><span>Le frecce indicano dove vai</span></figcaption>
    <button type="button" class="btn ghost sm" data-act="learn-replay">Rivedi la traccia</button></figure>`;
}
// arco di cerchio come linea spezzata (centro, raggio da r1 a r2, angoli in gradi da a1 ad a2)
function arc(cx, cy, r1, r2, a1, a2, n = 24) {
  const pts = [];
  for (let i = 0; i <= n; i++) { const k = i / n, a = (a1 + (a2 - a1) * k) * R, r = r1 + (r2 - r1) * k; pts.push(`${f1(cx + r * Math.cos(a))} ${f1(cy + r * Math.sin(a))}`); }
  return `M${pts.join("L")}`;
}
const onArc = (cx, cy, r, a) => [f1(cx + r * Math.cos(a * R)), f1(cy + r * Math.sin(a * R) + 4)];
const arcEnd = (cx, cy, r, a, dir) => [cx + r * Math.cos(a * R), cy + r * Math.sin(a * R), a + 90 * dir];

// ---------------------------------------------------------- il pattino
const SKATE = svg("0 0 240 140", "Pattino visto di lato con i numeri delle parti: 1 scarpone, 2 lama, 3 punta con i dentini, 4 tallone della lama, 5 lacci", `
  <path class="sk-boot" d="M40 16H82L86 58Q90 70 112 74L160 82Q178 86 178 100V108H40Z"/>
  <path class="sk-lace" d="M84 30H100M86 42H104M88 54H108"/>
  <path class="sk-hold" d="M54 108V118M162 108V118"/>
  <path class="sk-blade" d="M36 124Q34 118 42 118H176Q190 118 192 128Q186 126 182 128H44Q36 128 36 124Z"/>
  <path class="sk-pick" d="M192 128L198 124L196 131L201 128L198 135L186 131Z"/>
  ${[[60, 46, 1, 52, 70], [110, 140, 2, 120, 125], [214, 120, 3, 198, 128], [22, 136, 4, 38, 126], [120, 30, 5, 102, 40]]
    .map(([x, y, n, tx, ty]) => `<path class="sk-lead" d="M${x} ${y}L${tx} ${ty}"/><circle class="sk-n" cx="${x}" cy="${y}" r="9"/><text class="sk-nt" x="${x}" y="${y + 4}">${n}</text>`).join("")}`, "skate");
const EDGES = svg("0 0 240 130", "Le due lame viste da dietro: i fili interni sono quelli rivolti verso l'altro piede, gli esterni quelli verso fuori", `
  <path class="sk-ice" d="M8 112H232"/>
  ${[[70, "S"], [170, "D"]].map(([x, s]) => `<rect class="sk-bootb" x="${x - 26}" y="14" width="52" height="58" rx="14"/><text class="lf-l" x="${x}" y="48">${s}</text>
    <path class="sk-blade" d="M${x - 5} 72H${x + 5}V108L${x + 2} 104H${x - 2}L${x - 5} 108Z"/>`).join("")}
  <path class="sk-lead" d="M76 108L112 92M164 108L128 92M64 108L36 92M176 108L204 92"/>
  <text class="sk-tag" x="120" y="88">interni</text><text class="sk-tag" x="30" y="86">esterno</text><text class="sk-tag" x="210" y="86">esterno</text>`, "edges");

// ---------------------------------------------------------- lezioni
// Ogni lezione: id, name (uguale al catalogo, così si collega ai Progressi), level, sum (in breve), visual (disegno grande),
// steps: [[testo, disegno]], errors, tip. Per aggiungerne una basta un oggetto nuovo qui sotto.
const BASE = { lean: 12, l: [22, -18], r: [24, -16], al: [55, 70], ar: [70, 85] };
export const LESSONS = [
  {
    id: "pattino", name: "Il pattino", group: "start", sum: "Com'è fatto e perché la lama ha due fili.",
    intro: "Il pattino da figura è uno scarpone rigido con sotto una lama d'acciaio. La lama non è piatta: al centro ha un piccolo incavo, così ai lati restano due spigoli, i <b>fili</b>. Quasi tutto quello che impari sul ghiaccio dipende da quale filo usi.",
    visual: SKATE,
    parts: [["Scarpone", "Rigido per tenere fermi caviglia e piede. Allaccialo stretto sul collo del piede, un po' più morbido in alto."],
      ["Lama", "Leggermente curva da davanti a dietro: si scivola sulla parte centrale, poco dietro la pianta del piede."],
      ["Punta (dentini)", "I denti sul davanti servono per alcuni salti e trottole. Mentre pattini non devono toccare il ghiaccio, se no inciampi."],
      ["Tallone della lama", "La parte dietro. Con il peso troppo indietro si rischia di cadere all'indietro."],
      ["Lacci", "Stretti dove il piede si piega, così il tallone non si alza dentro lo scarpone."]],
    visual2: EDGES,
    intro2: "Ogni lama ha due fili. Il <b>filo interno</b> è dalla parte dell'alluce, verso l'altro piede; il <b>filo esterno</b> è dalla parte del mignolo, verso fuori. Inclinando il piede scivoli su un filo e la lama disegna una curva.",
    errors: ["Camminare fuori dal ghiaccio senza salvalame: la lama si rovina subito.", "Rimettere i pattini nella borsa bagnati: asciuga la lama e usa i copri-lama di stoffa."],
    tip: "Le lame vanno affilate ogni tanto: se scivoli di lato senza volerlo, chiedi alla tua allenatrice se è ora.",
  },
  {
    id: "cadere", name: "Cadere e rialzarsi", group: "start", sum: "Cadere fa parte del pattinaggio: impara a farlo bene.",
    intro: "Tutti cadono, anche i campioni. Cadere bene vuol dire farsi poco male e rialzarsi subito, senza mettere le mani dove passano le lame.",
    steps: [
      ["Se perdi l'equilibrio, piega subito le ginocchia e abbassati: più sei vicino al ghiaccio, meno ti fai male.", figure({ lean: 25, l: [55, -50], r: [58, -48], al: [75, 70], ar: [80, 80], on: "r" }, "Omino accovacciato con le ginocchia molto piegate e le braccia in avanti")],
      ["Cadi di lato o sul sedere, mai all'indietro di colpo. Tieni le mani vicino al corpo e le dita chiuse.", figure({ lean: -15, l: [82, 92, 85], r: [78, 88, 85], al: [20, 50], ar: [30, 60] }, "Omino seduto sul ghiaccio con le gambe in avanti e le mani vicino al corpo")],
      ["Mettiti in ginocchio con le mani sul ghiaccio davanti a te.", figure({ lean: 72, l: [-5, -95, -90], r: [-2, -92, -90], al: [-5, 5], ar: [0, 8] }, "Omino a carponi: ginocchia e mani sul ghiaccio")],
      ["Porta un piede in avanti, tra le mani, con la lama ben piatta.", figure({ lean: 55, l: [-12, -98, -90], r: [86, -5], al: [5, 15], ar: [15, 20], on: "r" }, "Omino con un ginocchio a terra e l'altro piede appoggiato davanti")],
      ["Porta avanti anche l'altro piede, mani sulle ginocchia, e spingi per alzarti piano.", figure({ lean: 45, l: [38, -30], r: [42, -28], al: [30, 20], ar: [35, 25], on: "r" }, "Omino piegato in avanti con le mani sulle ginocchia che si sta alzando")],
    ],
    errors: ["Appoggiare le mani aperte quando qualcuno ti passa vicino: chiudile e alzati in fretta.", "Irrigidirsi e cadere all'indietro: piega le ginocchia appena senti che scivoli."],
    tip: "Prova a cadere apposta qualche volta, piano: così, quando succede, il corpo sa già cosa fare.",
  },
  {
    id: "avanti", name: "Pattinaggio avanti", group: "base", sum: "La spinta: di lato con tutta la lama, mai con la punta.",
    intro: "Per andare avanti si spinge <b>di lato</b> con il filo interno, poi si scivola sull'altro piede. Ginocchia piegate e sguardo avanti, non sui piedi.",
    visual: trace([
      ["M18 92Q50 96 84 112", "D", [84, 112, 30], [40, 112]],
      ["M80 70Q114 64 150 48", "S", [150, 48, -25], [108, 52]],
      ["M146 92Q180 96 214 112", "D", [214, 112, 30], [170, 112]],
      ["M210 70Q244 64 282 48", "S", [282, 48, -25], [240, 52]],
    ], "Traccia vista dall'alto: tratti alternati del piede destro e del sinistro, ognuno leggermente aperto verso fuori, verso destra"),
    steps: [
      ["Posizione base: piedi sotto le spalle, ginocchia piegate, peso al centro della lama, braccia avanti e un po' aperte.", figure({ ...BASE, on: "r" }, "Omino visto di lato con le ginocchia piegate e le braccia in avanti")],
      ["Gira appena in fuori il piede che spinge e spingi di lato con tutta la lama, non con la punta.", feet([[76, 50, 0, "D"], [44, 62, -55, "S"]], [[38, 58, 14, 40]], "Piedi visti dall'alto: il destro dritto, il sinistro girato in fuori che spinge verso sinistra")],
      ["Scivola sul piede d'appoggio con il ginocchio piegato; la gamba che ha spinto resta dietro, distesa e vicino al ghiaccio.", figure({ lean: 18, r: [24, -18], l: [-30, -40], al: [55, 70], ar: [70, 85], on: "r" }, "Omino che scivola su un piede con la gamba libera distesa dietro")],
      ["Riporta il piede accanto all'altro e spingi con l'altro lato. Un tempo per spingere, uno per scivolare.", figure({ lean: 12, r: [20, -14], l: [6, -16, 5], al: [55, 70], ar: [70, 85], on: "r" }, "Omino con i piedi di nuovo vicini, pronto a spingere con l'altro piede")],
    ],
    errors: ["Spingere con la punta: si sentono i dentini graffiare e si perde l'equilibrio in avanti.", "Gambe tese e busto dritto come un palo: piega le ginocchia.", "Guardare i piedi: guarda dove vai."],
    tip: "Ascolta il ghiaccio: una spinta buona fa un fruscio lungo, non un grattato.",
  },
  {
    id: "limoni", name: "Limoni avanti", group: "base", sum: "Piedi che si aprono e si chiudono: sul ghiaccio resta la forma di un limone.",
    intro: "Si va avanti su <b>due piedi</b> senza mai sollevarli: si aprono e si chiudono usando i fili interni. È l'esercizio che insegna a usare le ginocchia.",
    visual: trace([
      ["M22 74C52 28 104 28 132 74C162 28 214 28 244 74", "S", [244, 74, 58], [80, 34], 1.6],
      ["M22 86C52 132 104 132 132 86C162 132 214 132 244 86", "D", [244, 86, -58], [80, 136], 1.6],
    ], "Traccia vista dall'alto: le linee dei due piedi si allontanano e si riavvicinano formando due limoni uno dopo l'altro, verso destra", [[262, 84, "fine"]]),
    steps: [
      ["Talloni vicini e punte aperte, a V. Piega le ginocchia.", feet([[50, 58, -32, "S"], [70, 58, 32, "D"]], [], "Piedi visti dall'alto a forma di V: talloni vicini, punte aperte")],
      ["Spingi con i fili interni: i piedi si allontanano. Non aprirli più delle spalle.", feet([[30, 50, -8, "S"], [90, 50, 8, "D"]], [[44, 40, 20, 40], [76, 40, 100, 40]], "Piedi visti dall'alto lontani tra loro, con le frecce che indicano che si sono aperti verso fuori")],
      ["Gira le punte verso dentro e richiudi i piedi tirandoli insieme; intanto raddrizza le ginocchia.", feet([[48, 50, 26, "S"], [72, 50, -26, "D"]], [[22, 66, 38, 58], [98, 66, 82, 58]], "Piedi visti dall'alto con le punte rivolte verso dentro che si riavvicinano")],
      ["Prima che le punte si tocchino, rimettile a V e ricomincia.", figure({ ...BASE, l: [30, -24], r: [32, -22] }, "Omino di lato con le ginocchia piegate, pronto a ricominciare")],
    ],
    errors: ["Gambe rigide: tutta la forza viene dal piegare e distendere le ginocchia.", "Far toccare le punte: i dentini si incastrano."],
    tip: "Conta ad alta voce: «apri» quando pieghi, «chiudi» quando ti alzi.",
  },
  {
    id: "spazzaneve", name: "Frenata a spazzaneve", group: "base", sum: "La prima frenata: punte dentro, talloni fuori, si raschia il ghiaccio.",
    intro: "Per fermarti scivoli su due piedi e spingi i talloni in fuori: le lame strisciano di lato sul filo interno e alzano un po' di neve.",
    visual: trace([
      ["M18 66H166L214 56", "S", [214, 56, -12], [60, 58]],
      ["M18 94H166L214 104", "D", [214, 104, 12], [60, 110]],
    ], "Traccia vista dall'alto: due linee parallele dei piedi; alla fine le lame girano di lato, si allargano un poco e raschiano il ghiaccio alzando la neve", [[256, 84, "neve"], [100, 84, "su due piedi"]],
      `<path class="lt-snow" d="M176 52L182 42M190 50L196 40M204 46L210 36M176 108L182 118M190 110L196 120M204 114L210 124M226 52L236 48M226 108L236 112"/>`),
    steps: [
      ["Scivola in avanti su due piedi, larghi come i fianchi, con le ginocchia piegate.", feet([[44, 50, 0, "S"], [76, 50, 0, "D"]], [[60, 94, 60, 78]], "Piedi visti dall'alto paralleli, che scivolano in avanti")],
      ["Spingi i talloni verso fuori: le punte si girano un po' verso dentro, come una A.", feet([[42, 50, 22, "S"], [78, 50, -22, "D"]], [[30, 72, 16, 78], [90, 72, 104, 78]], "Piedi visti dall'alto a forma di A: punte verso dentro, talloni spinti fuori")],
      ["Premi sul filo interno e lascia strisciare le lame finché ti fermi. Peso al centro, busto dritto.", figure({ lean: 8, l: [26, -10], r: [28, -8], al: [60, 70], ar: [70, 80] }, "Omino di lato con le ginocchia piegate e il busto dritto mentre frena")],
    ],
    errors: ["Sbilanciarsi in avanti: i dentini toccano e si cade.", "Punte che si toccano: non stringere troppo, basta poco."],
    tip: "Prova prima con un piede solo, mentre l'altro scivola dritto: poi con tutti e due.",
  },
  {
    id: "incrociati", name: "Incrociati avanti", group: "base", sum: "Per girare in curva: il piede esterno passa davanti all'altro.",
    intro: "Si pattina su un cerchio. Qui il giro è in senso antiorario, verso sinistra: il piede <b>sinistro</b> sta dentro e scivola sul filo esterno, il <b>destro</b> passa davanti e appoggia sul filo interno. Poi si prova anche dall'altra parte.",
    visual: trace([
      [arc(150, -150, 238, 238, 128, 112, 12), "S", null, onArc(150, -150, 222, 120)],
      [arc(150, -150, 226, 248, 114, 100, 12), "D", null, onArc(150, -150, 264, 107)],
      [arc(150, -150, 238, 238, 102, 86, 12), "S", null, onArc(150, -150, 222, 94)],
      [arc(150, -150, 226, 248, 88, 74, 12), "D", null, onArc(150, -150, 264, 81)],
      [arc(150, -150, 238, 238, 76, 60, 12), "S", arcEnd(150, -150, 238, 60, -1), onArc(150, -150, 222, 68)],
    ], "Traccia vista dall'alto lungo una curva verso sinistra: tratti lunghi del piede sinistro all'interno e tratti del piede destro che incrociano davanti e si allargano verso fuori", [[150, 22, "centro della curva ↑"]]),
    steps: [
      ["Scivola sul sinistro, sul filo esterno, ginocchio piegato. Spalle rivolte verso il centro del cerchio, braccio destro avanti.", feet([[60, 56, -12, "S"], [84, 64, -8, "D", true]], [], "Piedi visti dall'alto: il sinistro appoggiato, il destro sollevato dietro a destra")],
      ["Porta il destro <b>davanti</b> al sinistro e appoggialo dall'altra parte, sul filo interno.", feet([[64, 58, -12, "S"], [46, 48, -18, "D"]], [[86, 70, 56, 52]], "Piedi visti dall'alto: il destro incrocia davanti al sinistro e si appoggia alla sua sinistra")],
      ["Il sinistro, ora dietro, spinge verso fuori sotto il destro, sul filo esterno.", feet([[46, 48, -18, "D"], [80, 62, -10, "S"]], [[66, 60, 100, 70]], "Piedi visti dall'alto: il sinistro passa dietro e spinge verso destra, fuori dalla curva")],
      ["Riporta il sinistro accanto e appoggialo di nuovo dentro. Ricomincia.", feet([[56, 54, -14, "S"], [80, 62, -8, "D", true]], [], "Piedi visti dall'alto: di nuovo il sinistro appoggiato e il destro pronto a incrociare")],
    ],
    errors: ["Sollevare il piede alto per scavalcare: basta passarlo vicino al ghiaccio.", "Spalle che guardano fuori dal cerchio: tienile girate verso il centro.", "Spingere solo con il piede che incrocia: la spinta più importante è quella da sotto."],
    tip: "Prima cammina gli incrociati da fermo, a bordo pista: destro sopra, sinistro sotto.",
  },
  {
    id: "tre", name: "Tre avanti esterno", group: "inter", sum: "Una svolta su un piede: da avanti a indietro. La traccia sembra un 3.",
    intro: "Qui sul piede <b>destro</b>: entri in avanti sul filo esterno, giri il piede nella direzione della curva ed esci <b>indietro</b> sul filo interno, continuando lo stesso cerchio. La punta del 3 guarda verso il centro del cerchio.",
    visual: trace([
      ["M24 118Q78 54 138 54Q150 55 150 66", "D", null, [64, 76], 1],
      ["M150 66Q150 55 162 54Q222 54 276 118", "D", [276, 118, 50], [236, 76], 1],
    ], "Traccia vista dall'alto di un solo piede a forma di 3 coricato: una curva in avanti sul filo esterno, una punta in mezzo rivolta verso il centro del cerchio, una curva indietro sul filo interno", [[150, 90, "svolta"], [74, 132, "avanti, esterno"], [226, 132, "indietro, interno"], [150, 152, "centro del cerchio ↓"]]),
    steps: [
      ["Entra in avanti sul destro, filo esterno, ginocchio piegato. Spalle e braccia già girate nella direzione della curva.", figure({ lean: 12, r: [22, -16], l: [-18, -30], al: [70, 85], ar: [-35, -25], on: "r" }, "Omino di lato su un piede, ginocchio piegato, un braccio avanti e uno dietro")],
      ["In cima alla curva alzati un poco e gira il piede: la lama ruota sulla parte centrale, i dentini non toccano.", figure({ lean: 4, r: [8, -4], l: [12, -18, 5], al: [20, 40], ar: [10, 30], on: "r" }, "Omino quasi dritto, braccia vicino al corpo, nel momento della svolta")],
      ["Esci indietro sul filo interno, ginocchio di nuovo piegato. Ferma la rotazione con le braccia aperte.", figure({ lean: 10, flip: true, r: [22, -16], l: [-10, -28], al: [60, 80], ar: [55, 75], on: "r" }, "Omino rivolto dall'altra parte, che scivola all'indietro con il ginocchio piegato")],
    ],
    errors: ["Girare solo le spalle e non il piede: la lama scivola di lato.", "Saltare la svolta sui dentini: la rotazione si fa sulla lama.", "Uscire sul filo sbagliato: dopo la svolta la curva continua lo stesso cerchio."],
    tip: "Disegna il 3 sul ghiaccio molto piano, quasi da fermo: la velocità arriva dopo.",
  },
  {
    id: "mohawk", name: "Mohawk", group: "inter", sum: "Da avanti a indietro cambiando piede, sullo stesso tipo di filo.",
    intro: "Il mohawk più comune: avanti sul <b>sinistro</b> filo interno, poi appoggi il <b>destro</b> girato all'indietro, sempre sul filo interno, e continui la stessa curva.",
    visual: trace([
      ["M24 118Q78 56 148 52", "S", null, [70, 72], 1],
      ["M152 52Q222 56 276 118", "D", [276, 118, 50], [230, 72], 1],
    ], "Traccia vista dall'alto: una curva del piede sinistro in avanti sul filo interno e, senza interruzioni, la stessa curva continua con il piede destro all'indietro sul filo interno", [[150, 40, "cambio piede"], [76, 132, "S avanti, interno"], [224, 132, "D indietro, interno"], [150, 152, "centro del cerchio ↓"]]),
    steps: [
      ["Scivola avanti sul sinistro, filo interno, ginocchio piegato. Apri le anche e le spalle nella direzione della curva.", feet([[56, 54, 18, "S"], [80, 74, 150, "D", true]], [], "Piedi visti dall'alto: il sinistro avanti, il destro sollevato già girato verso dietro")],
      ["Avvicina il tallone destro all'arco del piede sinistro, con la punta rivolta indietro.", feet([[56, 50, 18, "S"], [70, 66, 140, "D", true]], [[90, 86, 74, 72]], "Piedi visti dall'alto: il tallone del destro vicino all'arco del sinistro, punte in direzioni opposte")],
      ["Appoggia il destro e alza il sinistro: ora vai indietro sul destro, filo interno.", feet([[70, 56, 160, "D"], [44, 42, 20, "S", true]], [], "Piedi visti dall'alto: il destro appoggiato all'indietro, il sinistro sollevato davanti")],
    ],
    errors: ["Appoggiare il destro lontano dall'altro piede: il passaggio diventa un salto.", "Chiudere le anche: senza aprirle il piede non riesce a girarsi."],
    tip: "Da fermo, a bordo pista, prova la posizione dei piedi: talloni vicini, punte opposte.",
  },
];
export const LEARN_GROUPS = [["start", "Per iniziare"], ["base", "Livello base"], ["inter", "Livello intermedio"]];
export const lessonById = (id) => LESSONS.find((l) => l.id === id) || null;
export const lessonFor = (name) => LESSONS.find((l) => itemKey({ name: l.name }) === itemKey({ name })) || null;
