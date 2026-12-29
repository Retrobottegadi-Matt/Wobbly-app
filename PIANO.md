# Piano di lavoro – note di dicembre 2026

Origine: note di Matt del 10/12/2026. Ogni fase segue la regola di sempre: **prima solo in modalità sviluppo (`?dev`)**, Matt prova e conferma, poi passa a tutti.

## Le note, raggruppate

| # | Nota | Dove finisce |
|---|---|---|
| 1 | iPhone SE 2: icone non centrate, spazi | Fase 0 (subito) e Fase 1 |
| 2 | Animazioni più morbide | Fase 1 |
| 3 | Design system rifatto sui principi Apple (HIG), grafica più professionale | Fase 1 |
| 4 | File base per icone e disegni (Affinity, Procreate, Adobe) | Fase 2 |
| 5 | Calendario gestito meglio, soprattutto quello dell'alunno | Fase 3 |
| 6 | Prenotazioni più intuitive | Fase 3 |
| 7 | Pagina Alunni più semplice, sticker e note più facili da mandare | Fase 4 |
| 8 | Statistiche: tempo di allenamento e lezioni private (ore e quante), per settimana, mese, stagione, periodo a scelta | Fase 0 (registrazione) + Fase 5 (pagina) |
| 9 | Pagina Impara | In pausa: resta solo in `?dev`, non si tocca |

## Perché quest'ordine

- **Lo storico va acceso subito.** Oggi l'app cancella da sola allenamenti e lezioni dei giorni passati (`pruneOld`, `cleanPast`). Le statistiche sul tempo non possono contare ciò che è già stato cancellato: partiranno dal giorno in cui iniziamo a registrare. Prima lo accendiamo, più dati ci saranno quando arriva la pagina.
- **Il design viene prima delle pagine.** Calendario, prenotazioni e pagina Alunni andranno ridisegnati: farlo prima del nuovo stile vorrebbe dire rifarli due volte.
- **Il kit grafico dopo il design system.** I file per Affinity/Procreate/Adobe devono contenere i colori e la griglia definitivi.

## Timeline

| Fase | Contenuto | Misura | Indicativo |
|---|---|---|---|
| 0 | Correzioni SE 2 + storico | piccola | settimana del 14/12 |
| 1 | Nuovo design system | grande | 2–3 settimane (anche durante le feste) |
| 2 | Kit grafico | piccola | subito dopo la fase 1 |
| 3 | Calendario e prenotazioni | grande | gennaio |
| 4 | Pagina Alunni, sticker e note | media | fine gennaio |
| 5 | Statistiche nuove | media | febbraio (con circa 2 mesi di storico) |

Le date sono una stima: contano l'ordine e le conferme di Matt, non i giorni.

### Fase 0 – Subito
- **SE 2 (375×667):** Matt manda le foto delle icone fuori centro. Correzione e controllo automatico nei test: ogni icona centrata nel suo contenitore (scarto massimo 1 px), a 375×667 con testo normale e grande.
- **Storico:** prima di cancellare un allenamento o una lezione passata, se ne salva il riassunto (data, durata, tipo, gruppo o alunno; niente nomi) in un documento solo dell'allenatrice. Invisibile nell'app fino alla fase 5. Nessuna regola nuova se resta dentro `meta/`.

### Fase 1 – Nuovo design system
- Base: principi delle Human Interface Guidelines (gerarchia, armonia, coerenza), adattati a una web app.
- Cosa si ridefinisce:
  - colori;
  - caratteri e scala dei testi;
  - griglia degli spazi (multipli di 4/8 px);
  - icone su una griglia fissa;
  - carte, pulsanti, righe, pannelli;
  - curve e durate delle animazioni, più morbide.
- Si lavora nella pagina `#/design` e in una versione `?dev` dell'app, da confrontare con quella attuale.
- Prima di scrivere codice: 2–3 proposte visive tra cui Matt sceglie, come per lo stile v11.
- Accessibilità invariata (contrasto, 44 px, testo grande, tema scuro): i test restano obbligatori.
- **Stato (11/12):** scelta di Matt = **Kiss & Cry** (tavole nell'artefatto "Wobbly – proposte fase 1"). Prima parte nell'app, solo in `?dev` (classe `.kc` su `<html>`):
  - Bricolage Grotesque (titoli e numeri) + Inter (resto), in `public/fonts/` (OFL), scaricati solo da chi usa lo stile nuovo;
  - codice colori: viola azione, azzurro allenamento, verde acqua lezione privata, tratteggio orario libero, oro festa, rosso solo errori, notte testo/pulsante/oggi; sfondo sfumato con grana;
  - Home allenatrice: Da confermare → Calendario della settimana a colonne orarie → Prossimi appuntamenti (pass di gara + giorni) → I numeri;
  - Oggi alunno: Per te (ultimo sticker) → Calendario → In arrivo (pass) → Lezioni private → La tua scheda;
  - tocco su un giorno del calendario: 1 appuntamento = si apre; di più = righe sotto la griglia; vuoto = Nuovo appuntamento (solo allenatrice);
  - scheda completata = festa a tutto schermo; pannelli con titolo e colori nuovi;
  - «Modifica la Home»: ognuno sceglie ordine e sezioni visibili (salvato sul telefono).
  - Tutte le pagine in dev nel nuovo stile (Calendario, Statistiche, Progressi, dettaglio alunno, Invito, pannelli) e pagina `#/design` con il codice colori.
  - ✅ Passato a tutti il 22/12 (v67), insieme a nome dell'allenatrice e storico. Impara resta in sviluppo.

### Fase 2 – Kit grafico
- Tavolozza colori per Adobe e Affinity (`.ase`) e per Procreate (`.swatches`).
- Modello per le icone con la griglia e le aree di sicurezza (SVG e PDF, si aprono in tutti e tre).
- Tutte le icone dell'app in SVG separati.
- Modello per l'icona dell'app (1024×1024) con gli angoli arrotondati di iOS.
- Cartella `grafica/` nel repository, fuori da `public/`.

### Fase 3 – Calendario e prenotazioni
- Alunno: vista del mese come quella dell'allenatrice, con i suoi allenamenti, le sue lezioni e gli orari liberi da chiedere.
- Prenotazione in meno passaggi: tocco su un orario libero → "Chiedi questa lezione" → fatto. Lo stato della richiesta si vede sempre (in attesa / confermata / rifiutata).
- Allenatrice: richieste da confermare più visibili nel calendario, conferma con un tocco dal giorno.

### Fase 4 – Pagina Alunni
- Elenco più pulito: nome e poco altro, il resto nel dettaglio.
- Sticker e note mandati direttamente dall'elenco, senza aprire il profilo, anche a più alunni insieme.

### Fase 5 – Statistiche
- Ore di allenamento di gruppo, ore e numero di lezioni private.
- Periodi: settimana, mese, stagione, periodo a scelta (da… a…).
- Barre semplici con i numeri scritti, come ora.

## Risposte di Matt (10/12)
- Icone fuori centro: "?" e ingranaggio nei cerchi (foto). Causa: margine interno che Safari dà ai pulsanti. ✅ Corretto per tutti (v50), con controllo nei test.
- Note agli alunni: **testi liberi** (Fase 4).
- Stagione: indicativamente **ottobre–aprile**, ma **modificabile** dall'allenatrice (Fase 5).
- Statistiche: sono **dell'allenatrice** (le sue ore), non per alunno.
- Nome dell'allenatrice: **Martina**, mostrato nell'app.
- **Tutte le novità per ora solo in modalità sviluppo.**

## Stato
- ✅ Fase 0 (v51 in sviluppo, per tutti dalla v67):
  - nome dell'allenatrice: Impostazioni → «Il tuo nome»; Home «Ciao, Martina»; l'alunno lo vede nel Profilo e al posto di «la tua allenatrice»;
  - storico: allenamenti e lezioni prenotate passati salvati in `meta.hist` prima della cancellazione.
- Lo storico conta i dati veri da quando la v67 è online.
- Gli allenamenti non hanno ancora una durata: valgono 60 minuti. Nella Fase 5 si aggiunge il campo «Durata» anche agli allenamenti.
- 🔧 Storico (29/12, v70, solo `?dev`): ricerca, filtri, calendario, resoconto di settimana e mese, elenco con allenamenti e lezioni fatti, note dell'allenatrice, sezione nel profilo dell'alunno. Da fare: prova di Matt e dell'allenatrice, poi passaggio a tutti. Presenze: solo se richieste.
