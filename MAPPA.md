# Mappa dell'app Pattinaggio

Come funziona l'app e come lavorano insieme i file. Serve a Matt per orientarsi e a Claude per sapere dove mettere le mani.
Le regole e la storia delle decisioni sono in `CLAUDE.md`; la guida per chi usa l'app è `GUIDA.md`.

> I nomi delle funzioni si trovano con una ricerca nel file (es. `grep -n "function renderStudent" public/app.js`).
> Qui non ci sono numeri di riga: cambiano a ogni modifica.

---

## 1. In breve

- È una **pagina web** che si installa sul telefono ("Aggiungi a schermata Home"). Niente store, niente server nostro.
- I file stanno in `public/` e sono pubblicati con **GitHub Pages**.
- I dati stanno in **Firebase Firestore** (gratuito). In modalità demo e sviluppo stanno invece nella memoria del browser.
- Due tipi di persona:
  - **alunno**: entra con un codice di 12 caratteri, vede solo la sua scheda;
  - **allenatrice**: il suo telefono è "abilitato", vede tutti.
- Niente build: il browser legge direttamente i file `.js` (moduli ES).

```mermaid
flowchart LR
  T[Telefono] -->|apre| GH[GitHub Pages<br>public/]
  GH --> SW[sw.js<br>copia offline]
  T -->|legge e scrive dati| FB[(Firebase<br>Firestore)]
  T -.->|modalità ?dev o demo| LS[(memoria del browser<br>localStorage)]
```

---

## 2. I file e chi usa chi

```mermaid
flowchart TD
  index[index.html] --> app[app.js<br>il cervello: pagine e azioni]
  index --> css[style.css<br>aspetto]
  index -.registra.-> sw[sw.js]

  app --> config[config.js]
  app --> backend[backend.js<br>dati]
  app --> catalog[catalog.js<br>elementi]
  app --> sched[sched.js<br>date e calendario]
  app --> help[help.js<br>aiuto e presentazione]
  app --> stickers[stickers.js]
  app -.-> learn[learn.js<br>pagina Impara, solo ?dev]
  app --> anim[anim.js<br>animazioni]
  app --> drag[drag.js<br>trascina]
  app --> a11y[a11y.js<br>accessibilità]
  app --> icons[icons.js]
  app -.-> design[design.js<br>solo ?dev]

  backend -.-> samples[samples.js<br>alunni finti, solo ?dev o demo]
  backend --> sched
  samples --> catalog
  samples --> sched
  learn --> catalog
  help --> icons
  design --> icons
  design --> a11y
  design --> stickers
  anim -.carica se c'è.-> motion[vendor/motion.js]
  backend -.scarica da gstatic.-> sdk[SDK Firebase 10.12.2]
```

**Regola d'oro:** solo `app.js` disegna le pagine e reagisce ai tocchi. Gli altri file sono "attrezzi" che `app.js` usa.
Unica eccezione: `design.js` disegna da solo la pagina `#/design`.

### Scheda di ogni file

| File | Cosa fa | Lo tocchi quando… |
|---|---|---|
| `index.html` | Guscio vuoto: `<main id="app">`, `<div id="sheet">` per i pannelli, carica `style.css` e `app.js`. Applica il tema prima del primo disegno (niente lampo bianco). Dopo 20 s senza avvio mostra "L'app non riesce ad aprirsi". | Quasi mai. |
| `app.js` | **Tutto il resto**: avvio, rotte, pagine dell'alunno e dell'allenatrice, pannelli, avvisi, conferme, azioni (`ACTIONS`). Circa 2300 righe. | Cambi una pagina, un pulsante, un pannello, un comportamento. |
| `backend.js` | Livello dati. `createBackend()` restituisce lo **stesso insieme di funzioni** in due versioni: `firebaseBackend` (vero) e `demoBackend` (localStorage). `app.js` non sa quale sta usando. | Cambi come si leggono o salvano i dati. Va cambiato **in entrambe** le versioni. |
| `config.js` | Chiavi del progetto Firebase `wobbly-app-101`. Se `apiKey` inizia con "INSERISCI" → modalità demo. | Mai, salvo cambio progetto. |
| `catalog.js` | Elenco iniziale degli elementi tecnici (livello → categoria → nomi), nomi vecchi → nomi italiani (`RENAMED`, `itName`), `normItem()` per sistemare i dati vecchi, `itemKey()` per confrontare nomi, idee di esercizi. | Cambi l'elenco di base degli elementi. |
| `sched.js` | Date locali (`localDate`, `addDays`, mai `toISOString`), gruppi e allenamenti (`normMeta`, `schedFor`), lezioni private (`openFor`, `lessonsFor`, `canCancel` = regola delle 24 ore, `MAX_SLOTS`). | Cambi regole su date, allenamenti, lezioni. |
| `help.js` | Testi dell'aiuto "?" per ogni pagina (`HELP`), presentazione del primo avvio (`INTRO`), visita guidata (`startTour`, `tourStep`, `endTour`). | Aggiungi o cambi un elemento importante di una pagina (va spiegato qui). |
| `learn.js` | Pagina Impara: lezioni (`LESSONS`) con testi e disegni SVG: pattino, tracce sul ghiaccio animate (`trace`), piedi dall'alto (`feet`), omino di lato (`figure`). `lessonFor(nome)` collega una lezione a un elemento dei Progressi. | Aggiungi o correggi una lezione. |
| `stickers.js` | Disegni degli 8 sticker, nomi, messaggi predefiniti, quali ha già visto l'alunno (`pg_seen_stk`). | Aggiungi o cambi uno sticker. |
| `icons.js` | Tutte le icone SVG: `icon("nome")`. Sempre `aria-hidden`. | Serve un'icona nuova. |
| `anim.js` | Animazioni fatte dal codice (con Motion): `move` (scorrimento calmo), `bounce` (molla, solo sticker), `ghost` (uscita animata di una copia), `still()` = animazioni spente. Se Motion non si carica, l'app funziona lo stesso. | Cambi un'animazione di pannelli, barra o sticker. |
| `vendor/motion.js` | Libreria Motion copiata qui (niente CDN). | Solo per aggiornarla (istruzioni in `CLAUDE.md`). |
| `drag.js` | "Tieni premuto e trascina" per riordinare Scheda e Progressi. Chiama `onDrop` di `app.js`. | Cambi il trascinamento. |
| `a11y.js` | Preferenze di accessibilità (`pg_a11y`): testo più grande, contrasto, animazioni ridotte, tema. Le applica a `<html>`. | Aggiungi un'opzione di accessibilità. |
| `samples.js` | 10 alunni di esempio e un calendario finto, sempre uguali (seme fisso). | Cambi i dati della modalità sviluppo. |
| `design.js` | Pagina `#/design` (solo `?dev`): colori, contrasti calcolati, componenti veri, modifica dei colori dal vivo. | Cambi lo stile e vuoi controllarlo. |
| `style.css` | Tutto l'aspetto. In cima i **token** (colori, misure) per chiaro e scuro; poi i componenti; in fondo animazioni e Impara. | Cambi l'aspetto. I colori solo nei blocchi di token. |
| `sw.js` | Service worker: tiene una copia dei file per aprire l'app senza rete. Prima prova la rete, poi la copia. | **Sempre** quando cambi un file in `public/`: aumenta `pattinaggio-vNN`. Se aggiungi un file, mettilo in `FILES`. |
| `manifest.json`, `icons/` | Nome e icona dell'app installata. | Cambi nome o icona. |

### File fuori da `public/` (non vanno online)

| File | A cosa serve |
|---|---|
| `firestore.rules` | Regole di sicurezza del database. Vanno **incollate a mano** nella console Firebase. |
| `tools/e2e.py` | Test automatici con Playwright, in modalità sviluppo. Devono stampare `OK` prima di ogni commit. |
| `tools/genera-esempi.mjs` | Rigenera `esempio-alunni.json`. |
| `esempio-alunni.json` | 10 alunni finti da caricare nel database vero per provarlo. |
| `CLAUDE.md` | Regole, decisioni, storia, modello dati. Da tenere aggiornato. |
| `GUIDA.md` | Guida per mettere online l'app dal browser. |
| `MAPPA.md` | Questo file. |

---

## 3. Cosa succede all'apertura

```mermaid
sequenceDiagram
  participant H as index.html
  participant A as app.js main()
  participant B as backend.js
  participant R as route()
  H->>H: tema e accessibilità salvati
  H->>A: carica app.js
  A->>B: createBackend(CONFIG, dev?)
  B-->>A: be (Firebase o demo)
  A->>A: ?c=CODICE → salva in pg_my_code
  A->>A: ascolta hashchange, click, trascinamento
  A->>R: route()
  A->>A: registra sw.js
```

1. `main()` segna `window.__appStarted` e mostra il pattino che carica (`loading()`, con controllo dopo 15 s → `stuck()`).
2. Sceglie il backend:
   - `?dev` (o `pg_dev` salvato) → `demoBackend("pg_dev_v1")`, con alunni di esempio;
   - Firebase non configurato → `demoBackend("pg_demo_v1")`;
   - altrimenti → `firebaseBackend`.
3. Se l'indirizzo ha `?c=CODICE`, lo salva e lo toglie dall'indirizzo.
4. `route()` legge l'indirizzo dopo `#` e decide la pagina.

---

## 4. Rotte: indirizzo → funzione

`route()` chiude abbonamenti ai dati, visita guidata e pannelli, poi:

| Indirizzo | Chi | Passa da | Disegna con |
|---|---|---|---|
| `#/` (o vuoto) | alunno | `routeStudent("oggi")` | `renderStudent` → Oggi |
| `#/progressi` | alunno | `routeStudent` | `renderStudent` → Progressi |
| `#/profilo` | alunno | `routeStudent` | `renderStudent` → Profilo |
| `#/impara`, `#/impara/{id}` | alunno, solo `?dev` | `routeStudent` | `renderStudent` → `learnPage` |
| senza codice salvato | — | `routeStudent` | `renderCodeEntry` (o va a `#/coach` se è il telefono dell'allenatrice) |
| `#/coach` | allenatrice | `routeCoach` | `renderCoachHome` |
| `#/coach/alunni` | allenatrice | `routeCoach` | `renderCoachList` |
| `#/coach/calendario` | allenatrice | `routeCoach` | `renderCoachMonth` |
| `#/coach/statistiche` | allenatrice | `routeCoach` | `renderCoachStats` |
| `#/coach/{CODICE}/{profilo\|progressi\|scheda\|invito}` | allenatrice | `routeCoach` | `renderCoachStudent` |
| telefono non abilitato | allenatrice | `routeCoach` | `renderCoachLogin` |
| `#/coach/storico` | allenatrice, solo `?dev` | `routeCoach` | `renderHistory` |
| `#/design` | solo `?dev` | — | `renderDesign` (design.js) |

- **Alunno:** `routeStudent` si abbona a `be.watchStudent(codice)`. A ogni cambio dei dati: `S.student = …` → `renderStudent`.
- **Allenatrice:** `routeCoach` aspetta `be.onCoachAuth` (telefono abilitato?), poi si abbona a `watchStudents` (tutti gli alunni) e `watchMeta` (gruppi, allenamenti, orari). Disegna solo quando ha **entrambi**, poi `cleanPast()` e `maybeIntro("c")`.

---

## 5. Il giro di un tocco

Tutti i pulsanti hanno `data-act="nome-azione"`. Un solo ascoltatore (`onClick`) li gestisce.

```mermaid
flowchart LR
  tap[Tocco su un pulsante<br>data-act=c-cycle] --> oc[onClick]
  oc --> act[ACTIONS c-cycle]
  act --> be[be.updateStudent / saveMeta …]
  be --> db[(Firestore<br>o localStorage)]
  db -->|lo snapshot torna da solo| w[watchStudent / watchStudents]
  w --> r[renderStudent / renderCoach…]
  r --> p[paint html]
  p --> f[focus di nuovo sul pulsante<br>+ evidenza .just]
```

Punti importanti:
- **Le azioni non ridisegnano a mano.** Scrivono i dati; il ridisegno arriva da solo quando il database (o la memoria demo) avvisa del cambio.
- `paint(html)` sostituisce tutto il contenuto di `#app`, poi:
  - rimette il focus sul pulsante toccato (`pendingFocus`, `KEEP_FOCUS`), importante per VoiceOver;
  - anima l'entrata solo se si è cambiata pagina (`animateNext`, classe `.enter`);
  - fa scorrere la pillola della barra (`navGlide`).
- Gli errori delle azioni finiscono in `fail()` → avviso rosso.

### Parti comuni per costruire le pagine (in `app.js`)

| Funzione | Cosa disegna |
|---|---|
| `head(titolo, riga sopra, pulsante)` | Titolo grande in stile iOS. |
| `sect(id, titolo, contenuto)` | Sezione con titolo fuori dalla carta; mette `data-help` per l'aiuto. |
| `tabbar(voci, attiva, azione)` | Barra in basso a capsula (+ pulsante tondo `fab`). |
| `studentTabs()` | Voci della barra dell'alunno (Impara solo in `?dev`). |
| `empty(icona, titolo, testo, pulsante)` | Stato vuoto. |
| `feature(...)` | Carta in evidenza col prossimo appuntamento. |
| `helpBtn()` | Pulsante "?". |
| `openSheet({title, body, onSubmit, focus, live})` | Pannello che sale dal basso (moduli). |
| `ask(testo)` | Finestra di conferma. |
| `toast` / `ok` / `gone` / `oops` | Avvisi in alto (fatto / eliminato / errore). |
| `checkForm`, `bad(campo, msg)` | Errori sotto i campi dei moduli. |
| `esc(testo)` | Protegge il testo scritto dagli utenti prima di metterlo nell'HTML. **Sempre.** |

---

## 6. Dove stanno i dati

### Nel database (Firestore)

```mermaid
flowchart TD
  subgraph Firestore
    st["students/{codice}<br>un documento per alunno"]
    meta["meta/coach<br>gruppi, allenamenti, orari, elenco elementi"]
    co["coaches/{uid}<br>telefoni abilitati"]
    tr["transfers/{codice}<br>codici per abilitare un altro telefono (15 min)"]
  end
  coach[Allenatrice] -->|legge e scrive tutto| st
  coach --> meta
  alunno[Alunno] -->|legge solo il suo| st
  alunno -->|scrive solo checks e reqs| st
```

- `students/{codice}`: nome, livello, gruppo, descrizione, progressi, scheda, spunte, sticker, **copie** di allenamenti e lezioni che lo riguardano (`sched`, `open`, `lessons`), richieste di lezione (`reqs`).
- `meta/coach`: lo legge solo l'allenatrice. Contiene anche i **codici** degli alunni nelle lezioni, per questo gli alunni non lo vedono.
- Solo `?dev` per ora: `meta.coach` (nome dell'allenatrice, copiato in ogni alunno come `coach`) e `meta.hist` (storico degli appuntamenti passati per le statistiche, scritto da `saveMeta` con `pastLog()`).
- Dettagli dei campi: `CLAUDE.md` → "Modello dati".

### Perché le "copie" nel documento dell'alunno

L'alunno non può leggere `meta/coach`. Quindi, quando l'allenatrice cambia il calendario, l'app copia in ogni alunno solo ciò che lo riguarda:

```mermaid
flowchart LR
  az[Azione dell'allenatrice<br>es. nuovo allenamento] --> sm[saveMeta meta]
  sm --> po[pruneOld<br>toglie i giorni passati]
  po --> ss[syncSched]
  ss --> dp[diffPatch per ogni alunno<br>cosa cambia?]
  dp --> um[be.updateMany<br>una sola scrittura per tutto]
```

- `diffPatch` scrive solo dove qualcosa cambia e chiude le richieste superate (orario sparito, preso da un altro, disdetta gestita).
- Si chiama **solo dopo un'azione dell'allenatrice**, mai quando arrivano dati: altrimenti si creerebbe un ciclo.

### Nella memoria del telefono (localStorage)

| Chiave | Cosa contiene | File |
|---|---|---|
| `pg_my_code` | Codice dell'alunno su questo telefono | app.js |
| `pg_role` | `"coach"` sul telefono dell'allenatrice | app.js |
| `pg_dev` | Modalità sviluppo attiva | app.js |
| `pg_dev_v1` / `pg_demo_v1` | Tutti i dati in modalità sviluppo / demo | backend.js |
| `pg_a11y` | Accessibilità e tema | a11y.js (letto anche da index.html) |
| `pg_intro` | Presentazione già vista (alunno / allenatrice) | app.js |
| `pg_seen_stk` | Sticker già visti | stickers.js |
| `pg_ds_prefs` | Colori cambiati nella pagina design (solo dev) | design.js |

---

## 7. Il backend: stesse funzioni, due versioni

`app.js` chiama sempre `be.qualcosa(...)`. Ecco cosa c'è (in `firebaseBackend` e `demoBackend`):

| Gruppo | Funzioni |
|---|---|
| Allenatrice e telefoni | `onCoachAuth`, `isCoachDevice`, `createTransfer`, `redeemTransfer`, `removeDevice` (+ `demoEnable` solo demo) |
| Calendario | `watchMeta`, `saveMeta`, `updateMany(lista, meta)` |
| Alunni (allenatrice) | `watchStudents`, `createStudent`, `updateStudent`, `deleteStudent`, `regenerateCode`, `restoreStudent` |
| Alunno | `watchStudent`, `setCheck`, `resetChecks`, `setReq` |
| Solo sviluppo | `be.dev`, `sampleCodes`, `reseed` |

**Se aggiungi una funzione, aggiungila in tutte e due le versioni**, altrimenti la modalità sviluppo (e i test) si rompono.
Se l'alunno deve poter scrivere un campo nuovo, va cambiato anche `firestore.rules` (e incollato in console).

---

## 8. Mappa di `app.js` per zone

Il file è diviso da commenti `// ----` e `// ====`. In ordine:

1. **Utilità**: `esc`, date (`fmtWhen`, `fmtDay`), avvisi (`toast`), conferme (`ask`), errori dei moduli (`checkForm`, `bad`), focus (`restoreFocus`), `fail`.
2. **Disegno**: `paint`, `navGlide`, `celebrate` (festa a scheda finita), `netBanner` (senza rete), `countUp`.
3. **Avvio e rotte**: `main`, `route`, `loading`/`stuck`, `pageRank` (da che lato entra la pagina).
4. **Alunno**: `routeStudent`, `renderCodeEntry`, `studentAgenda`, `privBox`, `weekStrip`, presentazione (`maybeIntro`, `showIntro`), sticker (`showStickers`, `stickerCheck`), `renderStudent`, `learnPage`.
5. **Righe condivise**: `checkRow` (scheda), `progressList`/`progRow` (progressi, con "Come si fa"), `applyOrder` (riordino).
6. **Allenatrice**: `routeCoach`, `renderCoach`, `cleanPast`, `renderCoachLogin`, `inbox` (da confermare), `feature`, `renderCoachHome`, `renderCoachList` (+ `refreshList`, che aggiorna solo l'elenco senza perdere la ricerca), `renderCoachMonth` (calendario), `renderCoachStats`, `renderCoachStudent` (dettaglio alunno con 4 sezioni).
7. **Pannelli**: `openSheet`, `canLeave`, `closeSheet`, `a11ySheet`.
8. **Azioni**: `onClick` e l'oggetto `ACTIONS`. Prefissi dei nomi:
   - `s-…` = azioni dell'alunno (spunta, richiesta di lezione, sticker);
   - `c-…` = azioni dell'allenatrice;
   - `dev-…` = modalità sviluppo;
   - senza prefisso = comuni (`close`, `help`, `intro`, `a11y`, `learn-replay`, `tour-…`).
9. **Backup**: `importBackup`, `inviteMsg`.
10. **Gruppi e allenamenti**: `diffPatch`, `syncSched`, `saveMeta`, sovrapposizioni (`clashes`, `clashOk`), pannelli `apptSheet`, `trainingSheet`, `slotSheet`, `groupSheet2`, `stickerSheet`, `progPicker` (aggiungi elementi).
11. **Elementi del pattinaggio**: `catSheet`, `elementSheet`, `exerciseSheet`.

---

## 9. Ricette: "voglio fare X, dove metto le mani?"

| Voglio… | Dove |
|---|---|
| Cambiare un testo di una pagina | La funzione `render…` della pagina in `app.js` (cerca il testo). |
| Aggiungere un pulsante con un'azione | Pulsante con `data-act="c-qualcosa"` nel render + voce in `ACTIONS` + spiegazione in `HELP` (help.js) se è importante. |
| Aggiungere un campo a un alunno | Pannello in `app.js` + salvataggio con `be.updateStudent`. Se lo scrive l'alunno: anche `backend.js` e `firestore.rules`. Aggiornare `CLAUDE.md` (Modello dati). |
| Aggiungere una lezione a Impara | Un oggetto in `LESSONS` (learn.js). Se il nome è uguale a un elemento del catalogo, "Come si fa" compare da solo nei Progressi. |
| Cambiare l'elenco iniziale degli elementi | `CATALOG` in catalog.js (l'allenatrice può già cambiarlo dall'app). |
| Cambiare un colore | Token in cima a `style.css` (blocco chiaro + **i due** blocchi scuri, identici). Controllare in `#/design?dev`. |
| Aggiungere un'icona | `P` in icons.js, poi `icon("nome")`. |
| Aggiungere uno sticker | `STICKERS` e `ART` in stickers.js. |
| Cambiare una regola su date o lezioni | sched.js (es. `CANCEL_HOURS`). |
| Aggiungere un file JS nuovo | `import` in app.js + `FILES` in sw.js + `CLAUDE.md` (Struttura) + questa mappa. |
| Provare una novità solo per noi | Condizione `be.dev` (come Impara), poi si apre a tutti quando l'utente conferma. |

**Dopo ogni modifica a `public/`:**
1. aumentare la versione in `sw.js` (e in `CLAUDE.md`);
2. lanciare i test (devono stampare `OK`):
   ```bash
   cd public && python3 -m http.server 8765 &
   ```
   ```bash
   PW_CHROME=/opt/pw-browsers/chromium python3 tools/e2e.py
   ```

---

## 10. Cose facili da rompere

- **Dati vecchi:** passare sempre gli elementi da `normItem()` prima di raggrupparli o confrontarli.
- **Date:** usare `localDate()` di sched.js, mai `toISOString()` (sbaglia giorno di sera).
- **Testo degli utenti:** sempre `esc()` prima di metterlo nell'HTML.
- **Due backend:** ogni funzione nuova va in Firebase e in demo.
- **Cicli di scrittura:** mai scrivere nel database dentro un `watch…` (tranne `cleanPast`, una volta, e solo con dati dal server).
- **Cache dell'app:** senza aumentare la versione in `sw.js` i telefoni possono tenere file vecchi.
- **Accessibilità:** pulsanti solo icona con `aria-label`, mai solo colore, target ≥ 44px. I test lo controllano.
- **Regole del database:** cambiare `firestore.rules` nel repository non basta, vanno incollate nella console Firebase.
