// Aiuto "?": per ogni pagina, cosa sono gli elementi, a cosa servono e come si usano.
// Ogni voce è [chiave data-help, icona, titolo, testo]. Il pannello mostra tutte le voci (percorso accessibile principale);
// "Mostrami sulla pagina" fa una visita guidata che evidenzia uno per uno gli elementi presenti.
import { icon } from "./icons.js";

const NAV_C = ["nav", "home", "Barra in basso", "Porta alle tre pagine: la casetta è Oggi, le due persone sono gli Alunni, il foglio con gli anelli è il Calendario. Il numero sopra la casetta dice quante richieste aspettano una tua risposta."];
const HELP_B = ["help", "help", "Pulsante ?", "Apre questa guida. C'è in ogni pagina e spiega quello che vedi."];
const SET_C = ["settings", "settings", "Impostazioni", "Testo più grande e colori, backup dei dati, aggiungere un altro telefono, rivedere la presentazione dell'app."];

export const HELP = {
  "c-home": [
    ["inbox", "user", "Da confermare", "Le richieste di lezione privata e le disdette degli alunni. Tocca Conferma o Rifiuta: l'alunno vede la risposta nella sua app."],
    ["cal", "calendar", "Calendario della settimana", "Ogni colonna è un giorno, a partire da oggi; i numeri a sinistra sono le ore. I blocchi sono gli appuntamenti alla loro ora: azzurro allenamento, verde lezione privata, tratteggiato orario libero. Tocca un giorno: se ha un appuntamento si apre, se ne ha di più li vedi sotto, se è vuoto ne aggiungi uno. Le frecce cambiano settimana, «Mese» apre il calendario. All'inizio è nascosta: si mostra da «Modifica la Home»."],
    ["feat", "calendar", "Prossimo appuntamento", "Il biglietto con il primo appuntamento in programma: ora, con chi e dove. Toccalo per cambiarlo o eliminarlo."],
    ["next", "clock", "Prossimi appuntamenti", "Gli appuntamenti successivi, divisi per giorno. «Tutti» apre il calendario."],
    ["month", "calendar", "Calendario del mese", "Tocca un giorno per vedere sotto cosa c'è. Le frecce cambiano mese. Oggi ha il bordo, il giorno scelto è scuro, i giorni con orari liberi per le private hanno il bordo tratteggiato."],
    ["legend", "todo", "Simboli", "Quadrato: allenamento. Cerchio pieno: lezione privata prenotata. Cerchio tratteggiato: orario libero. Puntino in alto: c'è una richiesta."],
    ["freedays", "free", "Disponibilità per le private", "I prossimi giorni in cui hai messo orari liberi per le lezioni private, con quanti orari. Nel mese sono i giorni con il bordo tratteggiato. Tocca un giorno per vedere i suoi orari."],
    ["day", "clock", "Il giorno scelto", "Gli appuntamenti del giorno toccato nel mese. Toccane uno per cambiarlo."],
    ["stats", "chart", "I numeri", "La media dei progressi degli alunni, quanti sono e quanti hanno usato la scheda negli ultimi 7 giorni. «Tutte le statistiche» apre la pagina con tutti i numeri."],
    ["hmedit", "edit", "Modifica la Home", "Scegli l'ordine delle sezioni e quali vedere: tieni premuto e trascina, oppure usa le frecce. La scelta vale solo su questo telefono."],
    ["fab", "plus", "Pulsante +", "Aggiunge un allenamento di gruppo o una lezione privata."],
    NAV_C, SET_C, HELP_B,
  ],
  "c-stats": [
    ["back", "back", "Freccia indietro", "Torna alla pagina Oggi."],
    ["stats", "chart", "In sintesi", "Alunni, media dei progressi, elementi completati nell'ultimo mese e chi ha usato la scheda in settimana."],
    ["liv", "chart", "Progressi per livello", "La media dei progressi degli alunni di ogni livello."],
    ["top", "done", "Più elementi completati", "Chi è andato più avanti negli ultimi 30 giorni."],
    ["doing", "doing", "Elementi in corso", "Gli elementi che più alunni stanno imparando adesso: utile per preparare gli allenamenti."],
    ["idle", "clock", "Da seguire", "Chi ha una scheda ma non la usa da due settimane. Tocca per aprire il suo profilo."],
    ["privs", "calendar", "Lezioni private", "Quante lezioni sono prenotate, quanti orari sono liberi e le ore di lezione nelle prossime settimane."],
    HELP_B,
  ],
  "c-alunni": [
    ["filters", "user", "Lezioni private", "Mostra solo chi fa lezioni private. «Tutti» li mostra di nuovo tutti."],
    ["search", "search", "Cerca", "Scrivi una parte del nome. Non servono accenti né maiuscole."],
    ["list", "users", "Alunni divisi per gruppo", "Tocca un alunno per vedere profilo, progressi, scheda e invito. Il numero a destra è quanto ha completato. «Modifica» accanto a un gruppo cambia il nome e chi ne fa parte."],
    ["gstk", "gift", "Sticker al gruppo", "Il pacchetto regalo accanto a un gruppo manda lo stesso sticker a tutti i suoi alunni, per esempio dopo un bell'allenamento."],
    ["groups", "group", "Nuovo gruppo", "Scegli il nome e spunta gli alunni che ne fanno parte, tutto nello stesso pannello."],
    ["fab", "plus", "Pulsante +", "Aggiunge un alunno. Subito dopo puoi mandargli l'invito su WhatsApp."],
    NAV_C, SET_C, HELP_B,
  ],
  "c-cal": [
    ["inbox", "user", "Da confermare", "Richieste di lezione e disdette: rispondi con un tocco."],
    ["view", "calendar", "Mese o Elenco", "«Mese» mostra il calendario, «Elenco» tutti gli appuntamenti in fila, giorno per giorno."],
    ["month", "calendar", "Calendario del mese", "Tocca un giorno per vedere cosa c'è. Le frecce cambiano mese. Oggi ha il bordo, il giorno scelto è scuro."],
    ["legend", "todo", "Simboli", "Quadrato: allenamento di gruppo. Cerchio pieno: lezione privata prenotata. Cerchio tratteggiato: orario libero. Puntino in alto: c'è una richiesta."],
    ["freedays", "free", "Disponibilità per le private", "I prossimi giorni in cui hai messo orari liberi per le lezioni private, con quanti orari. Nel mese sono i giorni con il bordo tratteggiato. Tocca un giorno per vedere i suoi orari."],
    ["day", "clock", "Il giorno scelto", "Gli appuntamenti di quel giorno. Toccane uno per cambiarlo; su un orario con richieste puoi confermare chi preferisci."],
    ["storico", "clock", "Storico", "Tutti gli allenamenti e le lezioni già fatti, con le tue note."],
    ["fab", "plus", "Pulsante +", "Aggiunge un appuntamento nel giorno scelto: un allenamento oppure una o più lezioni private, anche ogni settimana."],
    NAV_C, SET_C, HELP_B,
  ],
  "c-storico": [
    ["back", "back", "Freccia indietro", "Torna al calendario, o al profilo dell'alunno se vieni da lì."],
    ["hsearch", "search", "Cerca", "Scrivi un mese («settembre 2026»), un giorno («12 ottobre»), un nome o una parola delle note. Puoi unirli: «Marco settembre»."],
    ["hfilter", "settings", "Filtri", "Tipo, alunno, gruppo, giorno della settimana, date, luogo e note. Puoi usarne più di uno insieme."],
    ["hchips", "close", "Filtri attivi", "Tocca un filtro per toglierlo."],
    ["hview", "calendar", "Settimana, Mese o Elenco", "Settimana e Mese mostrano il calendario e il resoconto. Elenco mette tutto in fila."],
    ["hcal", "calendar", "Calendario dei giorni fatti", "Tocca un giorno per vedere cosa avete fatto e le tue note; toccalo di nuovo per deselezionarlo. Le frecce vanno alla settimana o al mese prima; tocca il titolo per scegliere un altro mese."],
    ["hhday", "clock", "Cosa avete fatto", "Tocca una riga per scrivere una nota, o per toglierla se poi non si è fatta. Le note le vedi solo tu."],
    ["hhrep", "chart", "Resoconto", "Le ore in tutto, quanti allenamenti e quante lezioni private, e il confronto con il periodo prima."],
    ["hhweeks", "chart", "Settimana per settimana", "Le ore di ogni settimana del mese."],
    ["hhwho", "users", "Con chi", "Quante ore con ogni gruppo e con ogni alunno delle lezioni private."],
    ["hlist", "clock", "Allenamenti e lezioni fatti", "Dal più recente, divisi per mese. Ci finiscono da soli. Tocca una riga per scrivere cosa avete fatto, o per toglierla se poi non si è fatta. Le note le vedi solo tu."],
    ["fab", "plus", "Pulsante +", "Aggiunge una lezione o un allenamento già fatto, anche di prima che usassi l'app. Basta il nome."],
    NAV_C, HELP_B,
  ],
  "c-stu-profilo": [
    ["back", "back", "Freccia indietro", "Torna all'elenco degli alunni."],
    ["tabs", "user", "Sezioni dell'alunno", "Profilo, Progressi, Scheda e Invito. Tocca per passare da una all'altra."],
    ["profile", "user", "Profilo", "Nome, livello, gruppo e descrizione. Si cambiano con il pulsante a matita in basso."],
    ["stickers", "gift", "Sticker", "Manda una stellina, un «continua così» o un altro sticker: l'alunno lo vede arrivare animato appena apre l'app. Se è in un gruppo puoi mandarlo anche a tutto il gruppo. Tocca uno sticker già mandato per toglierlo."],
    ["lessons", "calendar", "Lezioni private", "Le sue lezioni prenotate e le richieste. «Prenota una lezione» la fissa subito, senza aspettare una sua richiesta."],
    ["fatte", "clock", "Lezioni fatte", "Le ultime lezioni private e gli ultimi allenamenti del suo gruppo, con le tue note. Toccane una per scriverne una nuova. Le vedi solo tu."],
    ["agenda", "clock", "Prossimi allenamenti", "Gli allenamenti del suo gruppo e quelli per tutti."],
    ["fab", "edit", "Pulsante matita", "Modifica nome, livello, gruppo, lezioni private e descrizione."],
    HELP_B,
  ],
  "c-stu-progressi": [
    ["tabs", "user", "Sezioni dell'alunno", "Profilo, Progressi, Scheda e Invito."],
    ["sum", "chart", "Riepilogo", "Quanti elementi ha completato sul totale."],
    ["list", "doing", "Elementi tecnici", "Tocca il cerchio a destra per cambiare lo stato: da iniziare, in corso, completato. Tocca il nome per note e data. Tieni premuto per spostarlo."],
    ["fab", "plus", "Pulsante +", "Aggiunge elementi dal catalogo del suo livello, o uno scritto da te."],
    HELP_B,
  ],
  "c-stu-scheda": [
    ["tabs", "user", "Sezioni dell'alunno", "Profilo, Progressi, Scheda e Invito."],
    ["list", "check", "Esercizi", "Gli esercizi da fare durante il pattinaggio libero. L'alunno li spunta dal suo telefono e tu vedi quando. Tocca un esercizio per cambiarlo."],
    ["fab", "plus", "Pulsante +", "Aggiunge un esercizio alla scheda."],
    HELP_B,
  ],
  "c-stu-invito": [
    ["tabs", "user", "Sezioni dell'alunno", "Profilo, Progressi, Scheda e Invito."],
    ["invite", "chat", "Invito", "Manda il link su WhatsApp o per email. L'alunno lo apre e vede solo la sua scheda. L'app non salva numeri né indirizzi."],
    ["code", "copy", "Codice", "Il codice dell'alunno. Toccalo per copiarlo e incollarlo dove vuoi."],
    ["what", "chat", "Cosa mandi", "«Solo il codice» manda un messaggio senza link: l'alunno apre l'app e scrive il codice. Utile se il link non si apre o se ha già l'app sulla Home."],
    ["manage", "refresh", "Gestione", "Un nuovo codice blocca quello vecchio. «Elimina alunno» cancella tutti i suoi dati."],
    ["fab", "link", "Pulsante link", "Copia il link dell'invito, da incollare dove vuoi."],
    HELP_B,
  ],
  "s-oggi": [
    ["perte", "gift", "Per te", "L'ultimo sticker che hai ricevuto. Toccalo per rivederlo."],
    ["cal", "calendar", "Calendario della settimana", "Ogni colonna è un giorno, a partire da oggi; i numeri a sinistra sono le ore. I blocchi sono i tuoi appuntamenti alla loro ora: azzurro allenamento, verde lezione privata. Tocca un giorno per vedere cosa c'è. Le frecce cambiano settimana."],
    ["next", "calendar", "In arrivo", "Il biglietto con il tuo prossimo allenamento o lezione privata: ora, con chi e dove. Tocca una lezione per vederla o disdirla."],
    ["hmedit", "edit", "Modifica la Home", "Scegli l'ordine delle sezioni e quali vedere: tieni premuto e trascina, oppure usa le frecce. La scelta vale solo su questo telefono."],
    ["priv", "user", "Lezioni private", "«Chiedi una lezione» mostra gli orari liberi: scegline uno e aspetta la conferma. Puoi disdire fino a 24 ore prima."],
    ["scheda", "check", "La tua scheda", "Gli esercizi da fare durante il pattinaggio libero. Toccane uno per spuntarlo quando l'hai fatto."],
    ["nav", "home", "Barra in basso", "La casetta è Oggi, il grafico sono i Progressi, la persona è il tuo Profilo. Tocca per cambiare pagina."],
    HELP_B,
  ],
  "s-progressi": [
    ["stickers", "gift", "I tuoi sticker", "Gli incoraggiamenti della tua allenatrice. Quando ne arriva uno nuovo lo vedi a tutto schermo; toccane uno per rivederlo."],
    ["sum", "chart", "Riepilogo", "Quanti elementi hai completato sul totale."],
    ["list", "doing", "Elementi tecnici", "Il simbolo a destra dice a che punto sei: cerchio tratteggiato da iniziare, mezzo pieno in corso, con la spunta completato."],
    ["nav", "home", "Barra in basso", "La casetta è Oggi, il grafico sono i Progressi, la persona è il tuo Profilo."],
    HELP_B,
  ],
  "s-impara": [
    ["lstart", "skate", "Per iniziare", "Com'è fatto il pattino, i due fili della lama e come cadere e rialzarsi senza farsi male."],
    ["lbase", "book", "Lezioni", "Tocca un esercizio: trovi la traccia sul ghiaccio, i passi uno per uno e gli errori da evitare. «Nel tuo programma» vuol dire che è nei tuoi Progressi."],
    ["nav", "home", "Barra in basso", "La casetta è Oggi, il grafico sono i Progressi, il libro è Impara, la persona è il tuo Profilo."],
    HELP_B,
  ],
  "s-lezione": [
    ["back", "back", "Freccia indietro", "Torna all'elenco delle lezioni."],
    ["intro", "book", "In breve", "Cos'è l'esercizio e cosa devi fare."],
    ["lvis", "skate", "Disegno", "La traccia che la lama lascia sul ghiaccio, vista dall'alto: linea continua il piede destro, tratteggiata il sinistro. «Rivedi la traccia» la ridisegna."],
    ["lsteps", "check", "Passo per passo", "Ogni passo ha un disegno: l'omino visto di lato o i piedi visti dall'alto (S sinistro, D destro, contorno tratteggiato = piede sollevato)."],
    ["lerr", "alert", "Errori da evitare", "Gli sbagli più comuni, da controllare mentre provi."],
    ["lnav", "arrow", "Altre lezioni", "Vai alla lezione prima o dopo."],
    HELP_B,
  ],
  "s-profilo": [
    ["profile", "user", "I tuoi dati", "Nome e livello li sceglie la tua allenatrice."],
    ["settings", "a11y", "Impostazioni", "Testo più grande, colori e tema. «Scollega» toglie la scheda da questo telefono."],
    ["intro", "help", "Presentazione", "Rivedi in un minuto come funziona l'app."],
    ["nav", "home", "Barra in basso", "La casetta è Oggi, il grafico sono i Progressi, la persona è il tuo Profilo."],
    HELP_B,
  ],
};

// ---------------------------------------------------------- presentazione al primo avvio (nuova versione)
// Poche schermate per ruolo: [icona, colore (token), titolo, testo]. "home" = come mettere l'app sulla schermata Home
// (si salta se l'app è già aperta dall'icona). L'ultima offre "Mostrami sulla pagina" (visita guidata qui sotto).
export const INTRO = {
  s: [
    ["skate", "--lilac", "Ciao! Questa è la tua scheda", "Qui trovi gli esercizi da fare in pista, i tuoi progressi e gli allenamenti. Ti faccio vedere tutto in un minuto."],
    ["home", "--sky", "Oggi", "La casetta in basso. Ci sono i prossimi allenamenti e la tua scheda: tocca un esercizio quando l'hai fatto, la spunta la vede anche la tua allenatrice."],
    ["chart", "--sage", "Progressi", "Il grafico in basso. Gli elementi tecnici e a che punto sei. Qui restano anche gli sticker che ti manda la tua allenatrice."],
    ["user", "--pink", "Profilo", "La persona in basso. I tuoi dati e le impostazioni: testo più grande, colori e tema."],
    ["phone", "--yellow", "Mettila sulla Home", "<b>iPhone</b>: in Safari tocca Condividi, poi «Aggiungi alla schermata Home».<br><b>Android</b>: in Chrome tocca il menu ⋮, poi «Installa app».<br>Se dall'icona ti chiede il codice, scrivilo: è nel messaggio dell'invito.", "home"],
    ["help", "--lilac", "Il pulsante ?", "C'è in ogni pagina, in alto a destra: spiega cosa vedi. Puoi rivedere questa presentazione dal Profilo."],
  ],
  c: [
    ["skate", "--lilac", "Benvenuta!", "Qui segui i tuoi alunni: progressi, schede e allenamenti. Ogni alunno vede solo la propria scheda."],
    ["users", "--sky", "Alunni e invito", "Le due persone in basso. Con + aggiungi un alunno (basta un soprannome), poi gli mandi l'invito da WhatsApp o email: il link, oppure solo il codice."],
    ["chart", "--sage", "Progressi e scheda", "Tocca un alunno: segni a che punto è con gli elementi tecnici e prepari gli esercizi per il pattinaggio libero. Lui li spunta dal suo telefono."],
    ["calendar", "--pink", "Calendario", "Allenamenti di gruppo e lezioni private. Gli alunni li vedono nella loro pagina Oggi e possono chiedere una lezione."],
    ["home", "--yellow", "Oggi", "La casetta: numeri, prossimo allenamento e richieste da confermare. Il numero sull'icona dice quante ne aspettano."],
    ["help", "--lilac", "Il pulsante ?", "C'è in ogni pagina e spiega cosa vedi. Nelle Impostazioni (ingranaggio) trovi il backup e puoi rivedere questa presentazione."],
  ],
};

// ---------------------------------------------------------- visita guidata
// Una sagoma evidenzia l'elemento e un fumetto lo spiega. Gli elementi si cercano di nuovo a ogni passo
// e dopo ogni ridisegno (i dati possono arrivare mentre la guida è aperta).
let T = null;
export const tourOn = () => !!T;

export function startTour(root, steps, opener) {
  endTour(false);
  const box = document.createElement("div");
  box.id = "tour";
  box.setAttribute("role", "dialog");
  box.setAttribute("aria-modal", "true");
  box.setAttribute("aria-labelledby", "tourT");
  box.innerHTML = `<div class="tour-hole" aria-hidden="true"></div><div class="tour-tip"></div>`;
  document.body.appendChild(box);
  root.inert = true;
  T = { root, steps, i: 0, box, opener };
  addEventListener("resize", tourPlace);
  addEventListener("scroll", tourPlace, { passive: true });
  show();
}

function target() {
  return T && T.root.querySelector(`[data-help="${T.steps[T.i][0]}"]`);
}

function show() {
  const [, ic, title, text] = T.steps[T.i], n = T.steps.length, last = T.i === n - 1;
  T.box.querySelector(".tour-tip").innerHTML = `
    <div class="tour-top"><span class="help-ic" aria-hidden="true">${icon(ic)}</span><p class="tour-n">${T.i + 1} di ${n}</p>
      <button type="button" class="icon" data-act="tour-end" aria-label="Chiudi la guida">${icon("close")}</button></div>
    <h2 id="tourT" tabindex="-1">${title}</h2><p>${text}</p>
    <div class="sheet-btns">${T.i ? `<button type="button" class="btn ghost" data-act="tour-prev">Indietro</button>` : `<span></span>`}
      <button type="button" class="btn" data-act="tour-next">${last ? "Fine" : "Avanti"}</button></div>`;
  const el = target();
  if (el && el.closest(".dock") === null) el.scrollIntoView({ block: "center" });
  tourPlace();
  T.box.querySelector("#tourT").focus({ preventScroll: true });
}

export function tourPlace() {
  if (!T) return;
  const el = target(), hole = T.box.querySelector(".tour-hole"), tip = T.box.querySelector(".tour-tip");
  if (!el) { hole.style.cssText = "opacity:0"; tip.style.top = ""; tip.style.bottom = "1rem"; return; }
  const r = el.getBoundingClientRect(), pad = 6;
  hole.style.cssText = `top:${r.top - pad}px;left:${r.left - pad}px;width:${r.width + 2 * pad}px;height:${r.height + 2 * pad}px`;
  const th = tip.offsetHeight, vh = innerHeight, below = r.bottom + pad + 12;
  // sotto l'elemento se c'è posto, altrimenti sopra; sempre dentro lo schermo
  let top = below + th <= vh - 8 ? below : r.top - pad - 12 - th;
  top = Math.max(8, Math.min(top, vh - th - 8));
  tip.style.bottom = ""; tip.style.top = `${top}px`;
}

export function tourStep(d) {
  if (!T) return;
  const i = T.i + d;
  if (i >= T.steps.length) return endTour();
  if (i < 0) return;
  T.i = i; show();
}

export function endTour(focusBack = true) {
  if (!T) return;
  const { box, root, opener } = T;
  T = null;
  box.remove();
  root.inert = false;
  removeEventListener("resize", tourPlace);
  removeEventListener("scroll", tourPlace);
  if (focusBack) {
    const el = opener && document.contains(opener) ? opener : root.querySelector('[data-act="help"]');
    if (el) el.focus({ preventScroll: true });
  }
}
