"""Test end-to-end in modalità demo/dev (nessun Firebase necessario).
Uso:  cd public && python3 -m http.server 8765   (in un altro terminale)
      python3 tools/e2e.py
Richiede: pip install playwright && playwright install chromium
"""
import asyncio, os, sys
from playwright.async_api import async_playwright

B = sys.argv[1] if len(sys.argv) > 1 else "http://localhost:8765/"
# le conferme sono una finestra dell'app (#ask): nei test si accetta da sola, salvo dove
# window.__autoAsk = false (test della finestra stessa). I testi finiscono in window.__asks.
ASK = """
  window.__asks = []; window.__autoAsk = true;
  new MutationObserver(() => { const a = document.getElementById('ask');
    if (a && !a.dataset.seen) { a.dataset.seen = 1; window.__asks.push(a.querySelector('h2').textContent);
      if (window.__autoAsk) setTimeout(() => a.querySelector('[data-ask=yes]').click(), 20); } })
    .observe(document, { childList: true, subtree: true });"""
# presentazione del primo avvio già vista (si prova a parte, in un contesto pulito)
INTRO0 = """try { if (localStorage.getItem('pg_intro') === null) localStorage.setItem('pg_intro', '{"s":1,"c":1}'); } catch (e) {}"""
# appunti finti: copiare e incollare senza permessi del browser
CLIP = "Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: (t) => { window.__clip = t; return Promise.resolve(); }, readText: () => Promise.resolve(window.__clip || '') } });"

async def main():
    async with async_playwright() as p:
        # PW_CHROME: percorso di un Chromium già installato, se la versione di Playwright non ha il suo
        b = await p.chromium.launch(**({"executable_path": os.environ["PW_CHROME"]} if os.environ.get("PW_CHROME") else {}))
        ctx = await b.new_context(viewport={"width": 390, "height": 844}, accept_downloads=True)
        await ctx.add_init_script(ASK); await ctx.add_init_script(INTRO0)
        pg = await ctx.new_page()
        errs = []
        pg.on("pageerror", lambda e: errs.append(str(e)))
        pg.on("console", lambda m: m.type == "error" and errs.append(m.text))
        pg.on("dialog", lambda d: asyncio.ensure_future(d.accept()))

        # campi di testo >= 16px: sotto, iPhone ingrandisce la pagina quando li tocchi
        FONT16 = """() => [...document.querySelectorAll('#sheet input:not([type=checkbox]):not([type=radio]):not([type=file]), #sheet select, #sheet textarea, main input:not([type=checkbox]):not([type=radio])')]
            .filter(e => e.offsetParent !== null && parseFloat(getComputedStyle(e).fontSize) < 16).map(e => (e.name || e.id) + ' ' + getComputedStyle(e).fontSize)"""
        async def font16(label):
            bad = await pg.evaluate(FONT16); assert not bad, (label, bad)

        # dev: 10 alunni di esempio, allenatrice già abilitata
        await pg.goto(B + "?dev#/coach"); await pg.wait_for_timeout(600)
        # il service worker deve prendere il controllo (un errore nel suo fetch romperebbe l'app installata)
        await pg.reload(); await pg.wait_for_timeout(700)
        assert await pg.evaluate("!!navigator.serviceWorker.controller"), "service worker non attivo"
        # Home (dashboard): numeri riassuntivi e prossimi allenamenti
        await pg.goto(B + "#/coach"); await pg.wait_for_timeout(500)
        assert await pg.locator(".stat b >> nth=0").inner_text() == "10", "numero di alunni nella Home"
        # Kiss & Cry: pass di gara = prossimo appuntamento, poi tre righe divise per giorno
        assert await pg.locator("section:has(#hNext) .pass").count() == 1, "pass del prossimo appuntamento"
        assert await pg.locator("section:has(#hNext) .kap").count() == 3, "tre prossimi appuntamenti"
        assert set(await pg.evaluate("[...document.fonts].filter(f => f.status === 'loaded').map(f => f.family)")) >= {"Inter KC", "Bricolage KC"}, "font dell'app (public/fonts)"
        # calendario del mese nella Home (richiesta dell'allenatrice) con i giorni delle private in evidenza
        assert await pg.locator(".card.cal .cal-d").count() >= 28, "mese nella Home"
        assert await pg.locator(".wk-c").count() == 0, "settimana nascosta all'inizio"
        fd = pg.locator(".kfree-d"); assert await fd.count() >= 1, "disponibilità per le private"
        fday = await fd.first.get_attribute("data-id")
        assert "fr" in (await pg.locator(f".cal-d[data-id='{fday}']").get_attribute("class")).split(), "giorno con orari liberi evidenziato"
        await fd.first.click(); await pg.wait_for_timeout(250)
        assert await pg.evaluate("document.activeElement.dataset.act") == "c-free-day", "il focus resta sul giorno"
        assert "Libero" in await pg.locator("section:has(#hDay)").inner_text()
        MIN0 = """() => [...document.querySelectorAll('main button, main .btn')].filter(e => e.offsetParent !== null)
            .map(e => [e, e.getBoundingClientRect()]).filter(([e, r]) => r.width > 0 && (r.height < 43.5 || r.width < 43.5)).map(([e, r]) => e.className + ' ' + Math.round(r.width) + 'x' + Math.round(r.height))"""
        # Home su misura: frecce, nascondi, ordine salvato su questo telefono; Fine torna alla Home
        SECTS = "[...document.querySelectorAll('main > .sect')].map(e => e.dataset.help)"
        await pg.click("[data-act=hm-edit]"); await pg.wait_for_timeout(250)
        assert await pg.locator(".hm-list > li").count() == 5 and await pg.locator(".dock .fab").count() == 0
        small = await pg.evaluate(MIN0); assert not small, ("modifica la Home", small)
        await pg.click("[data-act=hm-move][data-id=stats][data-d='-1']"); await pg.wait_for_timeout(200)
        assert await pg.evaluate("document.activeElement.dataset.id") == "stats", "il focus resta sulla freccia"
        await pg.click("[data-act=hm-vis][data-id=cal]"); await pg.wait_for_timeout(200)
        await pg.click("[data-act=hm-vis][data-id=month]"); await pg.wait_for_timeout(200)
        assert await pg.locator("[data-act=hm-vis][data-id=inbox]").count() == 0, "Da confermare non si nasconde"
        await pg.click("[data-act=hm-done]"); await pg.wait_for_timeout(250)
        assert await pg.evaluate(SECTS) == ["inbox", "next", "stats", "cal"], await pg.evaluate(SECTS)
        assert await pg.locator(".card.cal").count() == 0, "mese nascosto"
        # calendario della settimana: 7 colonne-pulsante con gli appuntamenti nel nome; un tocco apre, più appuntamenti = elenco, vuoto = nuovo
        cols = pg.locator(".wk-c[data-act=wk-day]"); assert await cols.count() == 7
        labs = [await cols.nth(i).get_attribute("aria-label") for i in range(7)]
        assert labs[0].startswith("Oggi") and all(":" in l for l in labs), labs
        multi = await pg.evaluate("[...document.querySelectorAll('.wk-c[data-act]')].findIndex(e => e.hasAttribute('aria-expanded'))")
        if multi >= 0:
            await cols.nth(multi).click(); await pg.wait_for_timeout(250)
            assert await pg.evaluate("document.activeElement.getAttribute('aria-expanded')") == "true", "il focus resta sulla colonna"
            assert await pg.locator(".wk-day .kap").count() >= 2, "righe del giorno sotto la griglia"
            await cols.nth(multi).click(); await pg.wait_for_timeout(250)
            assert await pg.locator(".wk-day").count() == 0
        one = await pg.evaluate("[...document.querySelectorAll('.wk-c[data-act]')].findIndex(e => !e.classList.contains('empty') && !e.hasAttribute('aria-expanded'))")
        await cols.nth(one).click(); await pg.wait_for_timeout(450)
        assert await pg.locator("#sheet [role=dialog]").count() == 1, "un solo appuntamento: si apre subito"
        await pg.keyboard.press("Escape"); await pg.wait_for_timeout(450)
        await pg.click("[data-act=wk-move][data-d='1']"); await pg.wait_for_timeout(200)
        assert await pg.locator(".wk-c.today").count() == 0 and not await pg.locator("[data-act=wk-move][data-d='-1']").is_disabled()
        await pg.click("[data-act=wk-move][data-d='-1']"); await pg.wait_for_timeout(200)
        assert await pg.locator(".wk-c.today").count() == 1 and await pg.locator("[data-act=wk-move][data-d='-1']").is_disabled()
        assert await pg.evaluate("document.activeElement.dataset.d") == "1", "freccia disattivata: il focus passa all'altra"
        await pg.click("[data-act=hm-edit]"); await pg.click("[data-act=hm-reset]"); await pg.click("[data-act=hm-done]"); await pg.wait_for_timeout(250)
        assert await pg.evaluate(SECTS) == ["inbox", "next", "day", "stats"], await pg.evaluate(SECTS)
        assert await pg.locator("nav.bnav a[aria-current=page]").get_attribute("href") == "#/coach"
        # barra in basso attaccata al fondo (in stile iOS: 12-30px sopra il bordo)
        gapb = await pg.evaluate("innerHeight - document.querySelector('.dock').getBoundingClientRect().bottom")
        assert 8 <= gapb <= 30, ("barra in basso staccata dal fondo", gapb)
        await pg.click("nav.bnav a[href='#/coach/alunni']"); await pg.wait_for_timeout(400)
        assert pg.url.endswith("#/coach/alunni")
        await font16("elenco")
        assert await pg.locator("#stuList .srow").count() == 10, "attesi 10 alunni di esempio"
        assert await pg.locator("#app.enter").count() == 1, "entrata animata al cambio di schermata"

        # ricerca: senza accenti né maiuscole, il campo non perde il focus, conteggio annunciato
        await pg.fill("#stuSearch", "ALÌ"); await pg.wait_for_timeout(100)
        assert await pg.locator("#stuList .srow").count() == 1
        assert await pg.evaluate("document.activeElement.id") == "stuSearch"
        assert await pg.evaluate("getComputedStyle(document.querySelector('#stuList .srow')).animationName") == "none", "la ricerca non rifà l'entrata"
        await pg.wait_for_timeout(500)
        assert await pg.locator("#stuCount").inner_text() == "1 alunno trovato"
        await pg.fill("#stuSearch", "zzz"); await pg.wait_for_timeout(100)
        assert "Nessun alunno corrisponde" in await pg.locator("#stuList").inner_text()
        await pg.fill("#stuSearch", ""); await pg.wait_for_timeout(100)
        assert await pg.locator("#stuList .srow").count() == 10

        # gruppi: l'elenco è diviso per gruppo
        dev = lambda: pg.evaluate("JSON.parse(localStorage.getItem('pg_dev_v1'))")
        d = await dev(); gid = {g["name"]: g["id"] for g in d["meta"]["groups"]}
        n_ag = sum(1 for st in d["students"].values() if st.get("group") == gid["Agonisti"])
        assert await pg.locator(f"section:has(#hG{gid['Agonisti']}) .srow").count() == n_ag and n_ag > 0

        # allenamenti: uno per un gruppo, uno per tutti; ogni alunno vede solo i suoi
        await pg.click("nav.bnav a[href='#/coach/calendario']"); await pg.wait_for_timeout(300)
        for note, grp in [("PROVA-PR", "Principianti"), ("PROVA-TUTTI", None)]:
            await pg.click(".fab[data-act=c-new-appt]"); await pg.wait_for_timeout(250); await font16("allenamento")
            await pg.fill("#sheet input[name=time]", "16:15")
            if grp: await pg.select_option("#sheet select[name=group]", label=grp)
            await pg.click("#sheet details.more > summary"); await font16("altre opzioni")
            await pg.fill("#sheet input[name=note]", note); await pg.click("#sheet [type=submit]"); await pg.wait_for_timeout(300)
        d = await dev()
        pr = next(c for c, st in d["students"].items() if st.get("group") == gid["Principianti"])
        ag = next(c for c, st in d["students"].items() if st.get("group") == gid["Agonisti"])
        assert any(t["note"] == "PROVA-PR" for t in d["students"][pr]["sched"])
        assert not any(t["note"] == "PROVA-PR" for t in d["students"][ag]["sched"])
        assert all(any(t["note"] == "PROVA-TUTTI" for t in st["sched"]) for st in d["students"].values()), "allenamento per tutti"
        await pg.click("[data-act=c-cal-view][data-id=elenco]"); await pg.wait_for_timeout(300)
        trpr = next(t["id"] for t in d["meta"]["trainings"] if t["note"] == "PROVA-PR")
        assert await pg.locator(f"main [data-act=c-edit-tr][data-id='{trpr}']").count() == 1, "l'allenamento si vede nel calendario a elenco"
        # profilo: descrizione e gruppo scelti dall'allenatrice
        await pg.goto(B + f"#/coach/{ag}/profilo"); await pg.wait_for_timeout(300)
        await pg.click("[data-act=c-profile]"); await pg.wait_for_timeout(150); await font16("profilo")
        await pg.fill("textarea[name=bio]", "Descrizione di prova")
        await pg.select_option("select[name=group]", label="Principianti"); await pg.click("text=Salva"); await pg.wait_for_timeout(250)
        assert "Principianti" in await pg.locator(".profile").inner_text()
        await pg.evaluate(f"localStorage.setItem('pg_my_code','{ag}')")
        await pg.goto(B); await pg.wait_for_timeout(400)
        # Kiss & Cry: i due allenamenti delle 16:15 si vedono toccando il loro giorno nel calendario della settimana
        await pg.locator(".wk-c[data-act=wk-day][aria-label*='16:15']").first.click(); await pg.wait_for_timeout(250)
        txt = await pg.locator("main").inner_text()
        assert "PROVA-PR" in txt and "PROVA-TUTTI" in txt, "l'alunno vede gli allenamenti del nuovo gruppo"
        await pg.click("nav.bnav a[href='#/profilo']"); await pg.wait_for_timeout(300)
        assert "Descrizione di prova" in await pg.locator("main").inner_text(), "l'alunno vede la descrizione nel Profilo"
        # eliminare un gruppo: gli alunni restano senza gruppo e i suoi allenamenti spariscono anche dalle loro schede
        await pg.goto(B + "#/coach/alunni"); await pg.wait_for_timeout(300)
        await pg.click(f"[data-act=c-edit-group][data-id='{gid['Principianti']}']"); await pg.wait_for_timeout(250)
        await pg.click("#sheet >> text=Elimina gruppo"); await pg.wait_for_timeout(400)
        d = await dev()
        assert not any(st.get("group") == gid["Principianti"] for st in d["students"].values())
        assert not any(t["note"] == "PROVA-PR" for st in d["students"].values() for t in st["sched"])
        await pg.goto(B + "#/coach/calendario"); await pg.wait_for_timeout(300)
        assert await pg.locator(f"main [data-act=c-edit-tr][data-id='{trpr}']").count() == 0, "l'allenamento del gruppo eliminato sparisce dal calendario"
        await pg.click("[data-act=c-cal-view][data-id=mese]"); await pg.wait_for_timeout(200)
        await pg.goto(B + "#/coach/alunni"); await pg.wait_for_timeout(300)

        # lezioni private: l'allenatrice pubblica un orario, due alunni lo chiedono, lei ne conferma uno; disdetta e orario di nuovo libero
        await pg.goto(B + "#/coach/calendario"); await pg.wait_for_timeout(300)
        await pg.click("[data-act=c-new-appt]"); await pg.wait_for_timeout(250)
        await pg.check("#sheet input[name=kind][value=les]"); await font16("orario")
        await pg.click("#sheet details.more > summary")
        await pg.fill("#sheet input[name=date]", (await pg.evaluate("(() => { const d = new Date(); d.setDate(d.getDate() + 3); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); })()")))
        await pg.fill("#sheet input[name=time]", "18:45"); await pg.fill("#sheet input[name=note]", "PROVA-SLOT")
        await pg.select_option("#sheet select[name=rep]", "2"); await pg.click("#sheet [type=submit]"); await pg.wait_for_timeout(400)
        d = await dev()
        mine = [t for t in d["meta"]["slots"] if t["note"] == "PROVA-SLOT"]
        assert len(mine) == 2 and all(not t["who"] for t in mine), "orario ripetuto per 2 settimane"
        sid = sorted(mine, key=lambda t: t["date"])[0]["id"]
        privs = [c for c, st in d["students"].items() if st.get("priv")]
        nopriv = next(c for c, st in d["students"].items() if not st.get("priv"))
        assert len(privs) >= 2 and all(any(o["id"] == sid for o in d["students"][c]["open"]) for c in privs), "gli alunni privati vedono l'orario"
        assert not d["students"][nopriv].get("open"), "chi non fa lezioni private non vede gli orari"
        pa, pb = privs[0], privs[1]
        for c in (pa, pb):
            await pg.evaluate(f"localStorage.setItem('pg_my_code','{c}')"); await pg.goto(B + "#/"); await pg.reload(); await pg.wait_for_timeout(400)
            await pg.click("[data-act=s-ask]"); await pg.wait_for_timeout(150)
            await pg.click(f"[data-act=s-req][data-id='{sid}']"); await pg.wait_for_timeout(250)
            assert "In attesa di conferma" in await pg.locator("#hPriv + *, section:has(#hPriv)").inner_text()
        await pg.evaluate(f"localStorage.setItem('pg_my_code','{nopriv}')"); await pg.goto(B + "#/"); await pg.reload(); await pg.wait_for_timeout(400)
        assert await pg.locator("#hPriv").count() == 0, "niente lezioni private per chi non le ha"
        await pg.goto(B + "#/coach"); await pg.wait_for_timeout(400)
        assert await pg.locator(f"[data-act=c-lr-ok][data-id='{sid}']").count() == 2, "due richieste per lo stesso orario"
        await pg.click(f"[data-act=c-lr-ok][data-id='{sid}'][data-code='{pa}']"); await pg.wait_for_timeout(300)
        d = await dev()
        assert next(t for t in d["meta"]["slots"] if t["id"] == sid)["who"] == pa
        assert any(t["id"] == sid for t in d["students"][pa]["lessons"]) and sid not in d["students"][pa].get("reqs", {})
        assert d["students"][pb]["reqs"][sid]["st"] == "no", "l'altra richiesta diventa non confermata"
        assert not any(o["id"] == sid for o in d["students"][pb]["open"])
        await pg.evaluate(f"localStorage.setItem('pg_my_code','{pb}')"); await pg.goto(B + "#/"); await pg.reload(); await pg.wait_for_timeout(400)
        assert "Non confermata" in await pg.locator("main").inner_text()
        await pg.evaluate(f"localStorage.setItem('pg_my_code','{pa}')"); await pg.goto(B + "#/"); await pg.reload(); await pg.wait_for_timeout(400)
        await pg.click(f"[data-act=s-lesson][data-id='{sid}']"); await pg.wait_for_timeout(200)
        await pg.click("text=Disdici la lezione"); await pg.wait_for_timeout(300)
        d = await dev(); assert d["students"][pa]["reqs"][sid].get("cancel"), "disdetta inviata"
        await pg.goto(B + "#/coach"); await pg.wait_for_timeout(400)
        await pg.click(f"[data-act=c-lr-free][data-id='{sid}']"); await pg.wait_for_timeout(300)
        d = await dev()
        assert not next(t for t in d["meta"]["slots"] if t["id"] == sid)["who"], "orario di nuovo libero"
        assert all(t["id"] != sid for t in d["students"][pa]["lessons"]), "la lezione sparisce dall'app dell'alunno"
        assert sid not in d["students"][pa].get("reqs", {}), "disdetta gestita"
        await pg.evaluate(f"localStorage.setItem('pg_my_code','{ag}')")
        await pg.goto(B + "#/coach/alunni"); await pg.wait_for_timeout(300)

        # crea alunno, aggiungi elementi e esercizi
        await pg.click("[data-act=c-new]"); await pg.wait_for_timeout(100); await font16("nuovo alunno")
        await pg.fill("input[name=name]", "Test"); await pg.click("label.seg-opt.lv:has-text('Intermedio')"); await pg.click("button[type=submit]")
        await pg.wait_for_timeout(300)
        await pg.click("text=Progressi"); await pg.click("[data-act=c-add-prog]"); await pg.wait_for_timeout(150)
        assert await pg.evaluate("document.querySelector('#sheet .sheet-panel').scrollTop") == 0, "il catalogo deve aprirsi dall'inizio"
        await pg.click("#sheet .chip.pick:has-text('Toe loop')")
        assert await pg.locator("#sheet button[type=submit]").inner_text() == "Aggiungi (1)"
        await pg.click("button[type=submit]"); await pg.wait_for_timeout(200)
        assert "Intermedio" in await pg.locator("header .eyebrow").inner_text(), "livello dell'alunno nella testata"
        await pg.click("button.st-ic >> nth=0"); await pg.wait_for_timeout(200)
        st = pg.locator("button.st-ic >> nth=0")
        assert "doing" in await st.get_attribute("class") and "In corso" in await st.get_attribute("aria-label")
        assert await pg.locator(".prog li").count() == 1 and await pg.locator("h3.lvl").inner_text() == "Intermedio", "Toe loop è di livello intermedio"
        assert await pg.evaluate("document.activeElement.dataset.act") == "c-cycle", "il focus resta sullo stato appena cambiato"
        assert await pg.evaluate("getComputedStyle(document.activeElement).outlineStyle") == "none", "niente anello dopo un tocco"
        # due avvisi di fila: uno solo, con il testo più recente
        await pg.click("button.st-ic >> nth=0"); await pg.click("button.st-ic >> nth=0"); await pg.wait_for_timeout(150)
        assert await pg.locator(".toast").count() == 1
        assert (await pg.locator(".toast").inner_text()).endswith("Da iniziare")
        # da tastiera l'anello di focus resta visibile
        await pg.focus("button.st-ic >> nth=0"); await pg.keyboard.press("Enter"); await pg.wait_for_timeout(200)
        assert await pg.evaluate("document.activeElement.dataset.act") == "c-cycle"
        assert await pg.evaluate("getComputedStyle(document.activeElement).outlineStyle") != "none", "anello visibile per la tastiera"
        # la modifica dell'elemento è un vero pulsante (raggiungibile con tastiera e VoiceOver)
        assert await pg.evaluate("document.querySelector('.prog li [data-act=c-edit-prog]').tagName") == "BUTTON"
        await pg.click("[data-act=c-edit-prog] >> nth=0"); await pg.wait_for_timeout(150)
        assert await pg.evaluate("document.activeElement.id") == "sheetTitle", "i pannelli di modifica mettono il focus sul titolo"
        await font16("modifica elemento")
        pid = await pg.evaluate("document.querySelector('[data-act=c-edit-prog]').dataset.id")
        await pg.click("label.seg-opt.done"); await pg.click("text=Salva"); await pg.wait_for_timeout(200)
        st = pg.locator("button.st-ic >> nth=0")
        assert "done" in await st.get_attribute("class") and "Completato" in await st.get_attribute("aria-label")
        assert await pg.evaluate(f"document.activeElement.matches('[data-act=c-edit-prog][data-id=\"{pid}\"]')"), "dopo il salvataggio il focus torna sulla riga modificata"
        await pg.click("text=Scheda")
        for t in ["Spirale", "Incrociati"]:
            await pg.click("[data-act=c-add-ex]"); await pg.wait_for_timeout(100)
            assert await pg.evaluate("document.activeElement.name") == "title", "i moduli di creazione mettono il focus sul campo"
            await font16("esercizio"); await pg.fill("input[name=title]", t); await pg.click("text=Salva"); await pg.wait_for_timeout(200)
        # riordino: modalità dedicata con frecce, il focus segue l'elemento spostato
        await pg.click("[data-act=c-reorder]"); await pg.wait_for_timeout(150)
        await pg.click("[data-act=c-move][data-d='1']"); await pg.wait_for_timeout(200)
        assert (await pg.locator(".plan li b").all_inner_texts()) == ["Incrociati", "Spirale"]
        assert await pg.evaluate("document.activeElement.dataset.act") == "c-move"
        await pg.click("[data-act=c-reorder]"); await pg.wait_for_timeout(150)
        assert await pg.locator(".plan [data-act=c-edit-ex]").count() == 2
        # tieni premuto e trascina (mouse): il primo esercizio va sotto il secondo, senza aprire la modifica
        a = await pg.locator(".plan > li >> nth=0").bounding_box(); c = await pg.locator(".plan > li >> nth=1").bounding_box()
        x, y0, y1 = a["x"] + a["width"] / 2, a["y"] + a["height"] / 2, c["y"] + c["height"] / 2 + 15
        await pg.mouse.move(x, y0); await pg.mouse.down(); await pg.wait_for_timeout(600)
        for k in range(1, 11):
            await pg.mouse.move(x, y0 + (y1 - y0) * k / 10); await pg.wait_for_timeout(16)
        await pg.mouse.up(); await pg.wait_for_timeout(300)
        assert (await pg.locator(".plan li b").all_inner_texts()) == ["Spirale", "Incrociati"], "ordine dopo il trascinamento"
        assert await pg.locator("#sheet").is_hidden(), "il trascinamento non apre la modifica"
        assert await pg.evaluate("getComputedStyle(document.activeElement).outlineStyle") == "none", "niente anello dopo il trascinamento"
        await pg.wait_for_timeout(450)
        await pg.click(".plan [data-act=c-edit-ex] >> nth=0"); await pg.wait_for_timeout(150)
        assert await pg.locator("#sheet").is_visible(), "un tocco normale apre ancora la modifica"
        await pg.keyboard.press("Escape")
        code = pg.url.split("/")[-2]

        # vista alunno: spunta
        await pg.evaluate(f"localStorage.setItem('pg_my_code','{code}')")
        await pg.goto(B); await pg.wait_for_timeout(400)
        await pg.click("[data-act=s-check] >> nth=0"); await pg.wait_for_timeout(200)
        assert await pg.locator(".check.on").count() == 1
        assert await pg.locator(".check.just").count() == 1, "riscontro animato sulla spunta toccata"
        assert await pg.locator("#app.enter").count() == 0, "niente entrata animata a ogni aggiornamento"

        # backup / ripristino
        await pg.goto(B + "#/coach/alunni"); await pg.wait_for_timeout(300)
        await pg.click("[data-act=c-settings]")
        async with pg.expect_download() as dl:
            await pg.click("text=Esporta backup")
        path = "/tmp/pattinaggio-backup-test.json"; await (await dl.value).save_as(path)
        await pg.click(".sheet-h [data-act=close]")
        await pg.click("text=Test"); await pg.click("text=Invito"); await pg.click("text=Elimina alunno"); await pg.wait_for_timeout(300)
        assert await pg.locator("#stuList .srow").count() == 10
        await pg.click("[data-act=c-settings]"); await pg.set_input_files("#impIn", path); await pg.wait_for_timeout(500)
        assert await pg.locator("#stuList .srow").count() == 11

        # backup "vecchio" (categoria Base, nessun livello, categoria sconosciuta): nessun elemento deve sparire
        import json
        legacy = {"app": "pattinaggio", "version": 1, "students": [{"code": "VECCHIOCODE2", "name": "Vecchio", "createdAt": 1,
            "progress": [{"id": "a1", "cat": "Base", "name": "Pattinaggio avanti", "status": "done", "date": "2026-01-02", "note": ""},
                         {"id": "a2", "cat": "Boh", "name": "Elemento strano", "status": "todo", "date": "", "note": ""},
                         {"id": "a3", "cat": "Salti", "name": "Axel", "status": "doing", "date": "", "note": ""}],
            "plan": [], "checks": {}}]}
        lpath = "/tmp/pattinaggio-legacy-test.json"; open(lpath, "w").write(json.dumps(legacy))
        await pg.click("[data-act=c-settings]"); await pg.set_input_files("#impIn", lpath); await pg.wait_for_timeout(500)
        await pg.click("text=Vecchio"); await pg.wait_for_timeout(300)
        assert await pg.locator(".prog li").count() == 3, "tutti gli elementi del backup vecchio sono visibili"
        assert await pg.locator("h3.lvl").all_inner_texts() == ["Base", "Avanzato"]
        await pg.click("[data-act=c-add-prog]"); await pg.wait_for_timeout(150)
        assert await pg.locator("#sheet .chip.pick.dis:has-text('Pattinaggio avanti')").count() == 1, "riconosciuto come già presente"
        await pg.keyboard.press("Escape")

        # accessibilità: target >= 44px sulle schermate principali
        MIN = """() => [...document.querySelectorAll('button, a.icon, .tabs a, .chip, .btn, .foot a, .demo a, .check, label.chk, .mi, .seg-opt, input:not([type=hidden]):not([hidden]), select')]
            .filter(e => e.offsetParent !== null || getComputedStyle(e).position === 'fixed')
            .map(e => { const t = ((e.type === 'checkbox' || e.type === 'radio') && e.closest('label')) || e; return [e, t.getBoundingClientRect()]; })
            .filter(([e, r]) => r.width > 0 && (r.height < 43.5 || r.width < 43.5))
            .map(([e, r]) => e.className + ' ' + (e.textContent || '').trim().slice(0, 20) + ' ' + Math.round(r.width) + 'x' + Math.round(r.height))"""
        # stesso schema in ogni pagina: titolo alla stessa altezza, barra in basso identica e nello stesso punto
        POS = """() => { const n = document.querySelector('nav.bnav').getBoundingClientRect(), h = document.querySelector('main h1').getBoundingClientRect();
            return [Math.round(n.x), Math.round(n.width), Math.round(innerHeight - n.bottom), Math.round(h.top + scrollY), !!document.querySelector('.dock .fab')]; }"""
        poss = {}
        for view in ["", "/calendario", "/alunni"]:
            await pg.goto(B + "#/coach" + view); await pg.wait_for_timeout(400)
            small = await pg.evaluate(MIN); assert not small, (view, small)
            poss[view] = await pg.evaluate(POS)
        await pg.click("#stuList .srow >> nth=0"); await pg.wait_for_timeout(300)
        for tab in ["Profilo", "Progressi", "Scheda", "Invito"]:
            await pg.click(f"nav.tabs >> text={tab}"); await pg.wait_for_timeout(200)
            small = await pg.evaluate(MIN); assert not small, (tab, small)
            poss[tab] = await pg.evaluate(POS)
        assert len({tuple(v) for v in poss.values()}) == 1, ("pagine dell'allenatrice non allineate", poss)
        assert await pg.locator("nav.tabs a[aria-current=page]").count() == 1
        for el in await pg.locator("button.icon, a.icon").all():
            assert await el.get_attribute("aria-label"), "icona senza aria-label"
            assert await el.locator("svg[aria-hidden=true]").count() == 1, "le icone sono SVG decorativi"
        # schermate della v11: statistiche e calendario a elenco
        await pg.goto(B + "#/coach/statistiche"); await pg.wait_for_timeout(400)
        small = await pg.evaluate(MIN); assert not small, ("statistiche", small)
        await pg.goto(B + "#/coach/calendario"); await pg.wait_for_timeout(300)
        await pg.click("[data-act=c-cal-view][data-id=elenco]"); await pg.wait_for_timeout(300)
        small = await pg.evaluate(MIN); assert not small, ("calendario elenco", small)
        await pg.click("[data-act=c-cal-view][data-id=mese]"); await pg.wait_for_timeout(200)
        await pg.goto(B + "#/coach/alunni"); await pg.wait_for_timeout(300)
        await pg.goto(B + "#/coach"); await pg.wait_for_timeout(300)
        await pg.click("[data-act=c-settings]"); await pg.wait_for_timeout(200)
        assert await pg.locator("[role=dialog][aria-modal=true]").count() == 1
        assert await pg.locator(".sheet-h [data-act=close][aria-label=Chiudi]").count() == 1, "ogni pannello ha il pulsante Chiudi"
        small = await pg.evaluate(MIN); assert not small, ("pannello", small)
        await pg.keyboard.press("Escape"); await pg.wait_for_timeout(200)
        assert await pg.locator("[role=dialog]").count() == 0, "Esc deve chiudere il pannello"
        assert await pg.evaluate("document.activeElement && document.activeElement.dataset.act") == "c-settings", "il focus deve tornare al pulsante"
        poss = {}
        for view in ["", "#/progressi", "#/impara", "#/profilo"]:
            await pg.goto(B + view); await pg.wait_for_timeout(300)
            small = await pg.evaluate(MIN); assert not small, ("alunno " + view, small)
            assert await pg.locator("nav.bnav a[aria-current=page]").count() == 1
            poss[view] = await pg.evaluate(POS)
        assert len({tuple(v) for v in poss.values()}) == 1, ("pagine dell'alunno non allineate", poss)
        # Impara (solo modalità sviluppo): elenco → lezione → indietro; disegni con nome per VoiceOver
        await pg.goto(B + "#/impara"); await pg.wait_for_timeout(300)
        assert await pg.locator("nav.bnav a[aria-current=page]").get_attribute("href") == "#/impara"
        assert await pg.locator(".learn-note").count() == 1, "avviso: spiegazioni indicative"
        await pg.click("a.srow[href='#/impara/tre']"); await pg.wait_for_timeout(400)
        assert await pg.locator("main h1").inner_text() == "Tre avanti esterno"
        n = await pg.locator("main svg.lsvg").count(); assert n >= 4, n
        assert await pg.locator("main svg.lsvg[role=img][aria-label]").count() == n, "ogni disegno ha un nome"
        assert await pg.locator(".lsteps li").count() == 3 and await pg.locator(".learn-note").count() == 1
        small = await pg.evaluate(MIN); assert not small, ("lezione", small)
        await pg.click("[data-act=learn-replay]"); await pg.wait_for_timeout(50)
        assert await pg.evaluate("document.querySelector('.lt').getAnimations({subtree: true}).length") > 0, "la traccia si ridisegna"
        await pg.click("[data-help=back]"); await pg.wait_for_timeout(300)
        assert pg.url.endswith("#/impara")
        # alunno di esempio 0 (ha «Pattinaggio avanti»), poi si torna all'alunno di prima
        keep = await pg.evaluate("localStorage.getItem('pg_my_code')")
        await pg.evaluate("localStorage.removeItem('pg_my_code')"); await pg.goto(B + "#/"); await pg.reload(); await pg.wait_for_timeout(400)
        await pg.click("[data-act=dev-as] >> nth=0"); await pg.wait_for_timeout(400)
        await pg.goto(B + "#/progressi"); await pg.wait_for_timeout(300)
        LN = ["Pattinaggio avanti", "Limoni avanti", "Frenata a spazzaneve", "Incrociati avanti", "Tre avanti esterno", "Mohawk"]
        want = sum(1 for t in await pg.locator(".prog li .txt > b").all_inner_texts() if t in LN)
        assert want > 0 and await pg.locator("a.how").count() == want, "«Come si fa» accanto agli elementi che hanno una lezione"
        await pg.click("a.how >> nth=0"); await pg.wait_for_timeout(300)
        assert "#/impara/" in pg.url and await pg.locator("[data-learn]").count() == 1
        await pg.evaluate(f"localStorage.setItem('pg_my_code','{keep}')"); await pg.goto(B + "#/"); await pg.reload(); await pg.wait_for_timeout(400)

        # testo grande (200% e data-text=large): niente scroll orizzontale né testo tagliato
        OVER = """() => { const d = document.documentElement;
            const bad = [...document.querySelectorAll('main *, #sheet *')].filter(e => !(e instanceof SVGElement) && e.offsetParent !== null && e.clientWidth > 0
              && e.scrollWidth > e.clientWidth + 1 && getComputedStyle(e).overflowX === 'visible'
              && !['inline'].includes(getComputedStyle(e).display)).map(e => e.className + ' ' + (e.textContent||'').trim().slice(0,15));
            return { page: d.scrollWidth > innerWidth, bad }; }"""
        A11Y_ON = "localStorage.setItem('pg_a11y', JSON.stringify({text: true})); document.dispatchEvent(new Event('visibilitychange'))"
        A11Y_OFF = "localStorage.removeItem('pg_a11y'); document.dispatchEvent(new Event('visibilitychange'))"
        async def reflow(label):
            for mode in ("200%", "a11y"):
                if mode == "a11y": await pg.evaluate(A11Y_ON)
                else: await pg.evaluate("document.documentElement.style.fontSize='200%'")
                r = await pg.evaluate(OVER); assert not r["page"] and not r["bad"], (label, mode, r)
            await pg.evaluate(A11Y_OFF)
        for view in ["", "/calendario", "/alunni"]:
            await pg.goto(B + "#/coach" + view); await pg.wait_for_timeout(300); await reflow(view or "home")
        await pg.click("#stuList .srow >> nth=0"); await pg.wait_for_timeout(300)
        for tab in ["Profilo", "Progressi", "Scheda", "Invito"]:
            await pg.click(f"nav.tabs >> text={tab}"); await pg.wait_for_timeout(200); await reflow(tab)
        await pg.click("nav.tabs >> text=Progressi"); await pg.click("[data-act=c-add-prog]"); await pg.wait_for_timeout(200); await reflow("pannello elementi")
        await pg.keyboard.press("Escape")
        await pg.click("[data-act=c-edit-prog] >> nth=0"); await pg.wait_for_timeout(200); await reflow("pannello modifica")
        await pg.keyboard.press("Escape")
        for view in ["", "#/progressi", "#/profilo", "#/impara", "#/impara/pattino", "#/impara/incrociati"]:
            await pg.goto(B + view); await pg.wait_for_timeout(300); await reflow("alunno " + view)
        # schermate e pannelli della v11 con testo molto grande
        await pg.goto(B + "#/coach/statistiche"); await pg.wait_for_timeout(400); await reflow("statistiche")
        await pg.goto(B + "#/coach/storico"); await pg.wait_for_timeout(400); await reflow("storico")
        await pg.click("[data-act=c-hist-view][data-id=settimana]"); await pg.wait_for_timeout(200); await reflow("storico settimana")
        await pg.click("[data-act=c-hist-view][data-id=elenco]"); await pg.wait_for_timeout(200); await reflow("storico elenco")
        await pg.goto(B + "#/coach/calendario"); await pg.wait_for_timeout(300)
        await pg.click("[data-act=c-cal-view][data-id=elenco]"); await pg.wait_for_timeout(300); await reflow("calendario elenco")
        await pg.click("[data-act=c-cal-view][data-id=mese]"); await pg.wait_for_timeout(200)
        await pg.click(".fab[data-act=c-new-appt]"); await pg.wait_for_timeout(300)
        await pg.click("#sheet details.more > summary"); await reflow("pannello appuntamento")
        small = await pg.evaluate(MIN); assert not small, ("pannello appuntamento", small)
        await pg.keyboard.press("Escape"); await pg.wait_for_timeout(300)
        await pg.click("[data-act=help]"); await pg.wait_for_timeout(300); await reflow("pannello aiuto")
        await pg.keyboard.press("Escape"); await pg.wait_for_timeout(300)
        await pg.click("[data-act=c-settings]"); await pg.wait_for_timeout(250)
        await pg.click("#sheet [data-act=c-cat]"); await pg.wait_for_timeout(300); await reflow("elementi del pattinaggio")
        small = await pg.evaluate(MIN); assert not small, ("elementi del pattinaggio", small)
        await pg.keyboard.press("Escape"); await pg.wait_for_timeout(300)

        # pagina design system (#/design, solo dev)
        await pg.goto(B + "#/design"); await pg.wait_for_timeout(400)
        assert await pg.locator(".ds header h1").inner_text() == "Design system"
        assert await pg.locator("#dsContrast td.ko").count() == 0, "coppie di colori sotto soglia WCAG"
        await pg.check("[data-pref=text]"); await pg.check("[data-pref=contrast]"); await pg.check("[data-pref=motion]")
        assert await pg.evaluate("parseFloat(document.documentElement.style.fontSize)") >= 20, "testo più grande attivo"
        small = await pg.evaluate(MIN); assert not small, ("design", small)
        await pg.uncheck("[data-pref=text]"); await pg.uncheck("[data-pref=contrast]"); await pg.uncheck("[data-pref=motion]")

        # tema scuro: contrasti WCAG anche in scuro, con e senza contrasto elevato, e in automatico
        await pg.click("label.seg-opt:has([name=dsTheme][value=dark])"); await pg.wait_for_timeout(100)
        assert await pg.evaluate("document.documentElement.dataset.theme") == "dark"
        assert await pg.locator("#dsContrast td.ko").count() == 0, ("scuro", await pg.locator("#dsContrast td.ko").all_inner_texts())
        await pg.check("[data-pref=contrast]")
        assert await pg.locator("#dsContrast td.ko").count() == 0, "scuro + contrasto elevato"
        await pg.uncheck("[data-pref=contrast]")
        await pg.click("label.seg-opt:has([name=dsTheme][value=auto])")
        await pg.emulate_media(color_scheme="dark"); await pg.wait_for_timeout(100)
        assert await pg.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--bg').trim()") == "#1B1433", "automatico segue il telefono "
        await pg.evaluate("document.dispatchEvent(new Event('visibilitychange'))")
        await pg.click("label.seg-opt:has([name=dsTheme][value=auto])")
        assert await pg.locator("#dsContrast td.ko").count() == 0, "automatico in scuro"
        await pg.emulate_media(color_scheme="light")

        # movimento ridotto: durata ~0 e nessun ritardo (gli elementi non restano invisibili)
        await pg.emulate_media(reduced_motion="reduce")
        await pg.goto(B + "#/coach"); await pg.wait_for_timeout(300)
        d = await pg.evaluate("(() => { const c = getComputedStyle(document.querySelector('#app.enter > :nth-child(3)')); return [parseFloat(c.animationDuration), c.animationDelay]; })()")
        assert d[0] < 0.01 and d[1] == "0s", d
        # animazioni Motion (anim.js): con movimento ridotto nessuna, e la copia del pannello che esce non c'è
        await pg.click("[data-act=c-new-appt]"); await pg.wait_for_timeout(60)
        assert await pg.evaluate("document.querySelector('#sheet .sheet-panel').getAnimations().length") == 0, "pannello fermo con movimento ridotto"
        await pg.keyboard.press("Escape"); await pg.wait_for_timeout(60)
        assert await pg.locator(".leaving").count() == 0
        # Impara: con movimento ridotto le tracce sono subito disegnate per intero
        await pg.goto(B + "#/impara/limoni"); await pg.wait_for_timeout(150)
        assert await pg.evaluate("[...document.querySelectorAll('.lt-p')].every(p => parseFloat(getComputedStyle(p).strokeDashoffset) === 0)"), "traccia completa"
        await pg.goto(B + "#/coach"); await pg.wait_for_timeout(300)
        await pg.emulate_media(reduced_motion="no-preference")
        await pg.click("[data-act=c-new-appt]"); await pg.wait_for_timeout(60)
        assert await pg.evaluate("document.querySelector('#sheet .sheet-panel').getAnimations().length") > 0, "il pannello sale (Motion)"
        await pg.wait_for_timeout(450); await pg.keyboard.press("Escape"); await pg.wait_for_timeout(60)
        assert await pg.evaluate("document.getElementById('sheet').hidden"), "il pannello vero si chiude subito"
        assert await pg.locator(".leaving").count() == 1 and await pg.locator("[role=dialog]").count() == 0, "scende solo una copia, senza ruolo"
        await pg.wait_for_timeout(450)
        assert await pg.locator(".leaving").count() == 0, "la copia sparisce a fine animazione"

        # rigenera esempi e uscita dalla modalità dev
        await pg.goto(B + "#/coach/alunni"); await pg.wait_for_timeout(300)
        await pg.click("[data-act=c-settings]"); await pg.click("text=Rigenera alunni di esempio"); await pg.wait_for_timeout(300)
        assert await pg.locator("#stuList .srow").count() == 10
        await pg.click("[data-act=c-settings]"); await pg.click(".mi[data-act=a11y]"); await pg.wait_for_timeout(150)
        assert await pg.locator("#sheetTitle").inner_text() == "Accessibilità"
        await pg.click("label.sw-row:has([data-a11y=text])"); await pg.wait_for_timeout(100)
        base = 16
        assert await pg.evaluate("parseFloat(getComputedStyle(document.documentElement).fontSize)") >= base * 1.3 - .1, "il testo non deve mai rimpicciolire"
        small = await pg.evaluate(MIN); assert not small, ("pannello accessibilità", small)
        await pg.keyboard.press("Escape"); await pg.wait_for_timeout(100)
        assert await pg.evaluate("document.activeElement.dataset.act") == "c-settings", "il focus torna all'ingranaggio anche da pannelli annidati"
        # override colore della pagina design: attivo in dev, mai fuori
        await pg.evaluate("localStorage.setItem('pg_ds_prefs', JSON.stringify({vars: {'--pink': '#ff0000'}}))")
        await pg.reload(); await pg.wait_for_timeout(500)
        assert await pg.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--pink').trim()") == "#ff0000", "override attivo in dev"
        # fuori da dev l'app usa Firebase vero: qui la rete verso gstatic può mancare, quindi lo blocchiamo
        # e ignoriamo solo quegli errori di caricamento (il test riguarda gli stili, non il database)
        n_err = len(errs)
        await pg.route("https://www.gstatic.com/**", lambda r: r.abort())
        await pg.click("[data-act=dev-exit]"); await pg.wait_for_timeout(500)
        assert await pg.evaluate("parseFloat(getComputedStyle(document.documentElement).fontSize)") >= base * 1.3 - .1, "la preferenza resta fuori dalla modalità dev"
        assert await pg.evaluate("getComputedStyle(document.documentElement).getPropertyValue('--pink').trim()") != "#ff0000", "gli override colore dev non arrivano agli utenti"
        assert await pg.evaluate("document.documentElement.classList.contains('kc')"), "stile Kiss & Cry per tutti"

        errs[n_err:] = [e for e in errs[n_err:] if "firebasejs" not in e and "net::ERR_FAILED" not in e]
        await pg.unroute("https://www.gstatic.com/**")

        # trascinamento con il dito (eventi touch reali via CDP): la pagina non deve scorrere
        ctx2 = await b.new_context(viewport={"width": 390, "height": 520}, has_touch=True, is_mobile=True)
        await ctx2.add_init_script(ASK); await ctx2.add_init_script(INTRO0)
        p2 = await ctx2.new_page()
        p2.on("pageerror", lambda e: errs.append(str(e)))
        await p2.goto(B + "?dev#/coach/alunni"); await p2.wait_for_timeout(700)
        await p2.tap("#stuList .srow >> nth=0"); await p2.wait_for_timeout(300)
        await p2.tap("nav.tabs >> text=Scheda"); await p2.wait_for_timeout(500)
        await p2.evaluate("document.querySelector('.plan').scrollIntoView({block: 'center'})"); await p2.wait_for_timeout(200)
        before = await p2.locator(".plan li b").all_inner_texts()
        assert await p2.evaluate("document.documentElement.scrollHeight > innerHeight + 50"), "serve una pagina scorrevole per il test"
        a = await p2.locator(".plan > li >> nth=0").bounding_box(); c = await p2.locator(".plan > li >> nth=1").bounding_box()
        x, y0, y1 = a["x"] + a["width"] / 2, a["y"] + a["height"] / 2, c["y"] + c["height"] / 2 + 15
        sy = await p2.evaluate("scrollY")
        cdp = await ctx2.new_cdp_session(p2)
        await cdp.send("Input.dispatchTouchEvent", {"type": "touchStart", "touchPoints": [{"x": x, "y": y0}]})
        await p2.wait_for_timeout(600)
        for k in range(1, 11):
            await cdp.send("Input.dispatchTouchEvent", {"type": "touchMove", "touchPoints": [{"x": x, "y": y0 + (y1 - y0) * k / 10}]})
            await p2.wait_for_timeout(16)
        assert await p2.evaluate("scrollY") == sy, "la pagina non deve scorrere mentre si trascina"
        await cdp.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []}); await p2.wait_for_timeout(400)
        after = await p2.locator(".plan li b").all_inner_texts()
        assert after == [before[1], before[0]] + before[2:], (before, after)
        assert await p2.locator("#sheet").is_hidden(), "il trascinamento con il dito non apre la modifica"
        # avviso lungo ("…: posizione 2 di 5"): largo quanto serve, al massimo 2 righe, non blocca i tocchi
        await p2.wait_for_timeout(100)
        t = await p2.evaluate("""(() => { const t = document.querySelector('.toast'), r = t.getBoundingClientRect(), c = getComputedStyle(t);
            const lines = (r.height - parseFloat(c.paddingTop) - parseFloat(c.paddingBottom)) / parseFloat(c.lineHeight);
            const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
            return { text: t.textContent, lines, blocks: hit === t || t.contains(hit), right: r.right <= innerWidth, top: r.top }; })()""")
        assert "posizione" in t["text"] and t["lines"] <= 2.2 and not t["blocks"] and t["right"] and t["top"] < 80, t
        # uno scorrimento normale (senza pressione lunga) non sposta nulla
        await cdp.send("Input.dispatchTouchEvent", {"type": "touchStart", "touchPoints": [{"x": x, "y": y0 + 60}]})
        for k in range(1, 8):
            await cdp.send("Input.dispatchTouchEvent", {"type": "touchMove", "touchPoints": [{"x": x, "y": y0 + 60 - 12 * k}]})
            await p2.wait_for_timeout(16)
        await cdp.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []}); await p2.wait_for_timeout(300)
        assert await p2.locator(".plan li b").all_inner_texts() == after, "scorrere non deve riordinare"
        # pressione lunga ferma vicino al bordo basso: niente scorrimento automatico né riordino
        await p2.tap("nav.tabs >> text=Progressi"); await p2.wait_for_timeout(500)
        ul = p2.locator("ul.prog:has(li + li) >> nth=0")
        row = ul.locator("li >> nth=0")
        await row.evaluate("e => { const r = e.getBoundingClientRect(); const d = document.querySelector('.dock'); const edge = d ? d.getBoundingClientRect().top : innerHeight; window.scrollBy(0, r.top + r.height / 2 - (edge - 30)); }")
        await p2.wait_for_timeout(200)
        names, sy = await ul.locator("li b").all_inner_texts(), await p2.evaluate("scrollY")
        r = await row.bounding_box()
        await cdp.send("Input.dispatchTouchEvent", {"type": "touchStart", "touchPoints": [{"x": r["x"] + r["width"] / 3, "y": r["y"] + r["height"] / 2}]})
        await p2.wait_for_timeout(1100)
        assert await p2.evaluate("scrollY") == sy, "tenere premuto fermo non deve far scorrere la pagina"
        await cdp.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []}); await p2.wait_for_timeout(300)
        assert await ul.locator("li b").all_inner_texts() == names, "tenere premuto fermo non deve riordinare"
        assert await p2.locator("#sheet").is_hidden()
        await ctx2.close()

        # schermi diversi: telefono piccolo, Android medio, tablet, orizzontale; niente scorrimento di lato,
        # numeri riassuntivi senza buchi, pannello che scorre fino a Salva anche su uno schermo basso
        for (w, h) in [(320, 568), (360, 740), (768, 1024), (844, 390)]:
            p3 = await b.new_page(viewport={"width": w, "height": h})
            await p3.add_init_script(ASK); await p3.add_init_script(INTRO0)
            await p3.goto(B + "?dev#/coach"); await p3.wait_for_timeout(500)
            for view in ["#/coach", "#/coach/alunni", "#/coach/calendario"]:
                await p3.goto(B + view); await p3.wait_for_timeout(300)
                assert await p3.evaluate("document.documentElement.scrollWidth <= innerWidth"), ("scorrimento di lato", w, view)
            await p3.goto(B + "#/coach"); await p3.wait_for_timeout(300)
            tops = await p3.evaluate("[...document.querySelectorAll('.stat')].map(e => Math.round(e.getBoundingClientRect().top))")
            assert len(set(tops)) in (1, 3), ("numeri riassuntivi: o in fila o uno per riga", w, tops)
            await p3.goto(B + "#/coach/calendario"); await p3.wait_for_timeout(300)
            await p3.click("[data-act=c-new-appt]"); await p3.wait_for_timeout(400)
            await p3.locator(".sheet-btns .btn[type=submit]").scroll_into_view_if_needed()
            bb = await p3.locator(".sheet-btns .btn[type=submit]").bounding_box()
            assert bb and bb["y"] >= 0 and bb["y"] + bb["height"] <= h, ("Salva fuori dallo schermo", w, h, bb)
            await p3.close()

        # icone centrate nei pulsanti anche con il margine interno che Safari (iPhone/iPad) dà ai pulsanti
        p3 = await b.new_page(viewport={"width": 375, "height": 667})
        await p3.add_init_script(ASK); await p3.add_init_script(INTRO0)
        # iPhone SE 2 dell'allenatrice: colonne del calendario della settimana (Kiss & Cry) ancora da 44px
        await p3.goto(B + "?dev#/coach"); await p3.wait_for_timeout(500)
        small = await p3.evaluate(MIN); assert not small, ("Home a 375", small)
        CENTER = """() => [...document.querySelectorAll('button, a')].filter(x => x.offsetParent && x.querySelector(':scope > svg.ic') && !x.textContent.trim())
            .map(x => { const a = x.getBoundingClientRect(), i = x.querySelector(':scope > svg').getBoundingClientRect();
              return [x.dataset.act || x.className, Math.round(Math.abs((i.left + i.width / 2) - (a.left + a.width / 2))), Math.round(Math.abs((i.top + i.height / 2) - (a.top + a.height / 2)))]; })
            .filter(([, dx, dy]) => dx > 1 || dy > 1)"""
        for view in ["?dev#/coach", "#/coach/alunni", "#/coach/calendario", "#/coach/statistiche", "#/coach/storico", "#/coach/" + "{c}"]:
            if "{c}" in view:
                await p3.goto(B + "#/coach/alunni"); await p3.wait_for_timeout(300)
                await p3.click(".srow"); await p3.wait_for_timeout(400)
            else:
                await p3.goto(B + view); await p3.wait_for_timeout(400)
            await p3.add_style_tag(content=":where(button){padding:.2em 1em}")
            bad = await p3.evaluate(CENTER); assert not bad, ("icona fuori centro nel pulsante", view, bad)
        await p3.goto(B + "#/coach"); await p3.wait_for_timeout(400)
        await p3.click("[data-act=c-settings]"); await p3.wait_for_timeout(400)
        await p3.add_style_tag(content=":where(button){padding:.2em 1em}")
        bad = await p3.evaluate(CENTER); assert not bad, ("icona fuori centro nel pannello", bad)
        await p3.close()

        # ===== calendario del mese, pannello unico, aiuto, pulizia
        ctx4 = await b.new_context(viewport={"width": 390, "height": 844})
        await ctx4.add_init_script(ASK)
        await ctx4.add_init_script(INTRO0); await ctx4.add_init_script(CLIP)
        p4 = await ctx4.new_page()
        p4.on("pageerror", lambda e: errs.append(str(e)))
        p4.on("console", lambda m: m.type == "error" and errs.append(m.text))
        msgs = []
        p4.on("dialog", lambda d: (msgs.append(d.message), asyncio.ensure_future(d.accept())))
        dev4 = lambda: p4.evaluate("JSON.parse(localStorage.getItem('pg_dev_v1'))")
        today = await p4.evaluate("(() => { const d = new Date(), p = n => String(n).padStart(2, '0'); return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`; })()")
        await p4.goto(B + "?dev#/coach"); await p4.wait_for_timeout(800)
        d = await dev4()
        assert all(t["date"] >= today for t in d["meta"]["trainings"] + d["meta"]["slots"]), "appuntamenti passati cancellati all'apertura"
        assert await p4.locator("#hGr").count() == 0, "gruppi non più nella Home"
        assert await p4.locator("nav.bnav .badge").inner_text() == "1", "richiesta da confermare sulla barra"
        # calendario del mese: un pulsante per giorno, giorni passati disattivati, 44px
        await p4.goto(B + "#/coach/calendario"); await p4.wait_for_timeout(400)
        n = await p4.evaluate("new Date(new Date().getFullYear(), new Date().getMonth() + 1, 0).getDate()")
        assert await p4.locator(".cal-d").count() == n
        assert await p4.locator(f".cal-d[data-id='{today}']").get_attribute("aria-pressed") == "true"
        assert await p4.locator(".cal-d:disabled").count() == int(today[-2:]) - 1
        small = await p4.evaluate(MIN); assert not small, ("calendario", small)
        assert await p4.locator("#hGroups").count() == 0 and "Passati" not in await p4.locator("main").inner_text()
        # giorno con un orario libero: si sceglie e si vede la riga
        free = sorted([t for t in d["meta"]["slots"] if not t["who"]], key=lambda t: t["date"] + t["time"])
        day = free[-1]["date"]
        if day[:7] != today[:7]:
            await p4.click("[data-act=c-cal-m][data-d='1']"); await p4.wait_for_timeout(200)
        await p4.click(f".cal-d[data-id='{day}']"); await p4.wait_for_timeout(200)
        assert "Orario libero" in await p4.locator("section:has(#hDay)").inner_text()
        assert await p4.evaluate("document.activeElement.dataset.id") == day, "il focus resta sul giorno"
        # pannello unico: 3 lezioni di fila, il giorno scelto è già impostato
        nb = len(d["meta"]["slots"])
        await p4.click("[data-act=c-new-appt]"); await p4.wait_for_timeout(300)
        assert await p4.input_value("#sheet [name=date]") == day
        assert await p4.locator("#sheet [name=group]").is_visible()
        await p4.check("#sheet input[name=kind][value=les]"); await p4.wait_for_timeout(100)
        assert not await p4.locator("#sheet [name=group]").is_visible() and await p4.locator("#sheet [name=group]").is_disabled()
        assert "Un orario libero da 30 minuti" in await p4.locator("#apptSum").inner_text()
        await p4.click("#sheet details.more > summary")
        await p4.fill("#sheet [name=time]", "07:00"); await p4.select_option("#sheet [name=many]", "3")
        assert "3 orari liberi" in await p4.locator("#apptSum").inner_text()
        await p4.click("#sheet [type=submit]"); await p4.wait_for_timeout(400)
        d = await dev4(); new = [t for t in d["meta"]["slots"] if t["date"] == day and t["time"] in ("07:00", "07:30", "08:00")]
        assert len(d["meta"]["slots"]) == nb + 3 and len(new) == 3, "tre orari di fila"
        # sovrapposizione: chiede conferma
        await p4.click("[data-act=c-new-appt]"); await p4.wait_for_timeout(300)
        await p4.check("#sheet input[name=kind][value=les]"); await p4.fill("#sheet [name=time]", "07:15")
        await p4.click("#sheet [type=submit]"); await p4.wait_for_timeout(400)
        asks = await p4.evaluate("window.__asks")
        assert any("c'è già" in m for m in msgs + asks), (msgs, asks)
        # orario con richiesta: chi l'ha chiesto si conferma dal pannello dell'orario
        d = await dev4()
        req = [(c, sid) for c, st in d["students"].items() for sid, r in (st.get("reqs") or {}).items() if r and not r.get("st") and not r.get("cancel")]
        code, sid = req[0]
        await p4.click("[data-act=c-cal-view][data-id=elenco]"); await p4.wait_for_timeout(200)
        await p4.click(f"[data-act=c-edit-slot][data-id='{sid}']"); await p4.wait_for_timeout(300)
        await p4.click(f"#sheet [data-act=c-lr-ok][data-code='{code}']"); await p4.wait_for_timeout(400)
        d = await dev4()
        assert next(t for t in d["meta"]["slots"] if t["id"] == sid)["who"] == code, "confermata dal pannello"
        assert await p4.locator("#sheet").is_hidden()
        assert await p4.locator("nav.bnav .badge").count() == 0
        # prenota una lezione dal profilo dell'alunno (anche senza lezioni private attive), ogni settimana
        nopriv = next(c for c, st in d["students"].items() if not st.get("priv"))
        await p4.goto(B + f"#/coach/{nopriv}/profilo"); await p4.wait_for_timeout(300)
        await p4.click("[data-act=c-book]"); await p4.wait_for_timeout(300)
        assert await p4.input_value("#sheet [name=who]") == nopriv
        await p4.click("#sheet details.more > summary")
        await p4.fill("#sheet [name=time]", "06:00"); await p4.select_option("#sheet [name=rep]", "2")
        await p4.click("#sheet [type=submit]"); await p4.wait_for_timeout(400)
        d = await dev4()
        assert len([t for t in d["meta"]["slots"] if t["who"] == nopriv]) == 2
        assert len(d["students"][nopriv]["lessons"]) == 2, "le lezioni arrivano all'alunno"
        assert await p4.locator("section:has(#hLessons) .trs li").count() == 2
        # elenco alunni diviso per gruppo; un gruppo nuovo si crea scegliendo subito chi ne fa parte
        await p4.goto(B + "#/coach/alunni"); await p4.wait_for_timeout(300)
        assert await p4.locator("#stuList [data-act=c-edit-group]").count() == 3
        assert await p4.locator("#stuList .srow").count() == 10, "ogni alunno una volta sola"
        small = await p4.evaluate(MIN); assert not small, ("alunni", small)
        await p4.click("[data-act=c-gf][data-id=priv]"); await p4.wait_for_timeout(150)
        npriv = len([1 for st in d["students"].values() if st.get("priv")])
        assert await p4.locator("#stuList .srow").count() == npriv, "filtro lezioni private"
        await p4.click("[data-act=c-gf][data-id=all]"); await p4.wait_for_timeout(150)
        await p4.click("[data-act=c-new-group]"); await p4.wait_for_timeout(250)
        await p4.fill("#sheet [name=name]", "Gara di Natale")
        two = list(d["students"].keys())[:2]
        for c in two: await p4.check(f"#sheet [name=m][value='{c}']")
        await p4.click("#sheet [type=submit]"); await p4.wait_for_timeout(400)
        d = await dev4(); gid2 = next(g["id"] for g in d["meta"]["groups"] if g["name"] == "Gara di Natale")
        assert all(d["students"][c]["group"] == gid2 for c in two), "componenti scelti nel pannello del gruppo"
        assert await p4.locator(f"section:has(#hG{gid2}) .srow").count() == 2
        # togliere uno dal gruppo lo lascia senza gruppo
        await p4.click(f"[data-act=c-edit-group][data-id='{gid2}']"); await p4.wait_for_timeout(250)
        await p4.uncheck(f"#sheet [name=m][value='{two[0]}']"); await p4.click("#sheet [type=submit]"); await p4.wait_for_timeout(400)
        d = await dev4(); assert d["students"][two[0]]["group"] == "" and d["students"][two[1]]["group"] == gid2
        # aggiungi elementi: ricerca, scelta con un tocco, elemento nuovo scritto nella ricerca
        await p4.goto(B + f"#/coach/{nopriv}/progressi"); await p4.wait_for_timeout(300)
        n0 = len(d["students"][nopriv]["progress"])
        await p4.click("[data-act=c-add-prog]"); await p4.wait_for_timeout(300)
        small = await p4.evaluate(MIN.replace(".chip,", ".chip, .chip.pick,")); assert not small, ("elementi", small)
        await p4.locator("#sheet .chip.pick:not(.dis):visible >> nth=0").click()
        await p4.fill("#pq", "Salto inventato"); await p4.wait_for_timeout(100)
        assert await p4.locator("#newOpt").is_visible()
        assert await p4.locator("#sheet [type=submit]").inner_text() == "Aggiungi (2)", "contati anche quelli nascosti dal filtro"
        await p4.click("#sheet [type=submit]"); await p4.wait_for_timeout(400)
        d = await dev4(); pr = d["students"][nopriv]["progress"]
        assert len(pr) == n0 + 2 and pr[-1]["name"] == "Salto inventato" and pr[-1]["cat"] == "Altro"
        # modifica elemento: data visibile solo se completato, e non si perde cambiando le note
        done = next((x for x in pr if x["status"] == "done" and x.get("date")), None)
        if done:
            await p4.click(f"[data-act=c-edit-prog][data-id='{done['id']}']"); await p4.wait_for_timeout(250)
            assert await p4.locator("#doneDate").is_visible()
            await p4.check("#sheet input[name=status][value=doing]"); assert not await p4.locator("#doneDate").is_visible()
            await p4.fill("#sheet [name=note]", "ok"); await p4.click("#sheet [type=submit]"); await p4.wait_for_timeout(300)
            d = await dev4(); it = next(x for x in d["students"][nopriv]["progress"] if x["id"] == done["id"])
            assert it["date"] == done["date"] and it["status"] == "doing", it
        # aiuto: pannello con le voci della pagina, poi visita guidata
        for view in ["#/coach", "#/coach/alunni", "#/coach/calendario", f"#/coach/{nopriv}/profilo", f"#/coach/{nopriv}/invito"]:
            await p4.goto(B + view); await p4.wait_for_timeout(300)
            await p4.click("[data-act=help]"); await p4.wait_for_timeout(250)
            assert await p4.locator(".help-l li").count() >= 3, view
            small = await p4.evaluate(MIN); assert not small, ("aiuto", view, small)
            await p4.click("[data-act=help-tour]"); await p4.wait_for_timeout(250)
            steps = int((await p4.locator(".tour-n").inner_text()).split(" di ")[1])
            for k in range(steps):
                hole = await p4.evaluate("(() => { const r = document.querySelector('.tour-hole').getBoundingClientRect(); const t = document.querySelector('.tour-tip').getBoundingClientRect(); return [r.width > 0, t.top >= 0 && t.bottom <= innerHeight]; })()")
                assert hole == [True, True], (view, k, hole)
                assert await p4.evaluate("document.activeElement.id") == "tourT"
                await p4.click("[data-act=tour-next]"); await p4.wait_for_timeout(150)
            assert await p4.locator("#tour").count() == 0
            assert await p4.evaluate("document.activeElement.dataset.act") == "help", "focus torna al ?"
        await p4.click("[data-act=help]"); await p4.click("[data-act=help-tour]"); await p4.wait_for_timeout(200)
        await p4.keyboard.press("Escape"); await p4.wait_for_timeout(150)
        assert await p4.locator("#tour").count() == 0 and not await p4.evaluate("document.getElementById('app').inert")
        # stesso schema: titolo e barra allineati anche nella nuova versione
        poss = {}
        for view in ["#/coach", "#/coach/alunni", "#/coach/calendario", f"#/coach/{nopriv}/profilo"]:
            await p4.goto(B + view); await p4.wait_for_timeout(300); poss[view] = await p4.evaluate(POS)
        assert len({tuple(v) for v in poss.values()}) == 1, poss
        # alunno: pulsante ? e nessun errore
        await p4.evaluate(f"localStorage.setItem('pg_my_code','{nopriv}')"); await p4.goto(B + "#/"); await p4.wait_for_timeout(400)
        await p4.click("[data-act=help]"); await p4.wait_for_timeout(200)
        assert await p4.locator(".help-l li").count() >= 3
        await p4.keyboard.press("Escape")
        # telefono piccolo: il calendario sta nello schermo
        await p4.set_viewport_size({"width": 320, "height": 568})
        await p4.goto(B + "#/coach/calendario"); await p4.wait_for_timeout(300)
        await p4.click("[data-act=c-cal-view][data-id=mese]"); await p4.wait_for_timeout(200)
        assert await p4.evaluate("document.documentElement.scrollWidth <= innerWidth")
        w = await p4.evaluate("document.querySelector('.cal-d').getBoundingClientRect().width")
        assert w >= 42, ("giorni troppo stretti", w)
        # barra in basso solo icone, con il nome per VoiceOver
        await p4.goto(B + "#/coach"); await p4.wait_for_timeout(400)
        assert await p4.locator("nav.bnav.ico a > span.sr").count() == 3
        assert await p4.evaluate("[...document.querySelectorAll('nav.bnav a')].map(a => a.textContent.trim())") == ["Oggi", "Alunni", "Calendario"]
        # statistiche: dalla Home, numeri che corrispondono ai dati
        await p4.click("text=Tutte le statistiche"); await p4.wait_for_timeout(900)
        assert p4.url.endswith("#/coach/statistiche")
        d = await dev4()
        assert await p4.locator(".stat [data-count] >> nth=0").inner_text() == str(len(d["students"])), "conteggio finito"
        for h in ["hLiv", "hTop", "hDoing", "hIdle", "hPrivs"]:
            assert await p4.locator(f"#{h}").count() == 1, h
        booked = len([t for t in d["meta"]["slots"] if t["who"] and t["date"] >= today])
        assert await p4.locator("section:has(#hPrivs) .mini b >> nth=0").inner_text() == str(booked)
        small = await p4.evaluate(MIN); assert not small, ("statistiche", small)
        r = await p4.evaluate(OVER); assert not r["page"] and not r["bad"], ("statistiche", r)
        await p4.click("[data-help=back]"); await p4.wait_for_timeout(200)
        assert await p4.locator("#app").get_attribute("data-dir") == "l", "tornando indietro la pagina entra da sinistra"
        await p4.click("nav.bnav a[href='#/coach/calendario']"); await p4.wait_for_timeout(100)
        assert await p4.locator("#app").get_attribute("data-dir") == "r"
        # sticker: l'allenatrice ne manda due, l'alunno li vede arrivare una volta, poi restano nei Progressi
        d = await dev4(); sc = next(c for c in d["students"] if c != nopriv)
        await p4.goto(B + f"#/coach/{sc}/profilo"); await p4.wait_for_timeout(300)
        await p4.click("[data-act=c-stk]"); await p4.wait_for_timeout(250)
        small = await p4.evaluate(MIN.replace(".chip,", ".chip, .stk-opt,")); assert not small, ("sticker", small)
        await p4.click("#sheet .stk-opt:has(input[value=keep])"); await p4.wait_for_timeout(100)
        assert await p4.input_value("#sheet [name=msg]") == "Continua così!", "il messaggio segue lo sticker"
        await p4.click("#sheet [type=submit]"); await p4.wait_for_timeout(300)
        await p4.click("[data-act=c-stk]"); await p4.wait_for_timeout(200)
        await p4.fill("#sheet [name=msg]", "Bravissima oggi"); await p4.click("#sheet .stk-opt:has(input[value=heart])")
        assert await p4.input_value("#sheet [name=msg]") == "Bravissima oggi", "il messaggio scritto a mano resta"
        await p4.click("#sheet [type=submit]"); await p4.wait_for_timeout(300)
        d = await dev4(); assert [x["k"] for x in d["students"][sc]["stickers"]] == ["keep", "heart"]
        assert await p4.locator("section:has(#hStickers) .stk-b").count() == 2
        await p4.evaluate(f"localStorage.setItem('pg_my_code','{sc}'); localStorage.removeItem('pg_seen_stk')")
        await p4.goto(B + "#/"); await p4.wait_for_timeout(900)
        assert await p4.locator(".wk-c[data-act=wk-day]").count() == 7
        assert await p4.locator(".stk-show[role=dialog]").count() == 1, "sticker nuovi a tutto schermo"
        assert await p4.evaluate("document.activeElement.id") == "stkT"
        assert "1 di 2" in await p4.locator(".stk-from").inner_text()
        await p4.click("[data-stk=next]"); await p4.wait_for_timeout(150)
        assert await p4.locator("#stkT").inner_text() == "Bravissima oggi"
        await p4.click("[data-stk=next]"); await p4.wait_for_timeout(200)
        assert await p4.locator(".stk-show:not(.leaving)").count() == 0 and not await p4.evaluate("document.getElementById('app').inert")
        await p4.reload(); await p4.wait_for_timeout(900)
        assert await p4.locator(".stk-show:not(.leaving)").count() == 0, "una volta visti non tornano"
        await p4.goto(B + "#/progressi"); await p4.wait_for_timeout(400)
        assert await p4.locator(".stk-wall .stk-b").count() == 2
        await p4.click(".stk-wall .stk-b >> nth=0"); await p4.wait_for_timeout(200)
        assert await p4.locator(".stk-show:not(.leaving)").count() == 1, "si possono rivedere"
        await p4.keyboard.press("Escape"); await p4.wait_for_timeout(150)
        assert await p4.locator(".stk-show:not(.leaving)").count() == 0
        # l'allenatrice toglie uno sticker
        await p4.evaluate("localStorage.removeItem('pg_my_code')")
        await p4.goto(B + f"#/coach/{sc}/profilo"); await p4.wait_for_timeout(300)
        await p4.click("section:has(#hStickers) .stk-b >> nth=0"); await p4.wait_for_timeout(300)
        d = await dev4(); assert len(d["students"][sc]["stickers"]) == 1
        # sticker a tutto il gruppo: dall'elenco Alunni (regalo accanto a Modifica) e dal profilo ("Tutto il gruppo")
        await p4.goto(B + "#/coach/alunni"); await p4.wait_for_timeout(400)
        gb = p4.locator("[data-act=c-stk][data-group] >> nth=0"); gid = await gb.get_attribute("data-group")
        d = await dev4(); mem = [c for c, x in d["students"].items() if x.get("group") == gid]
        before = {c: len(d["students"][c].get("stickers", [])) for c in mem}
        await gb.click(); await p4.wait_for_timeout(250)
        assert f"{len(mem)} alunni" in await p4.locator("#sheet").inner_text()
        await p4.click("#sheet .stk-opt:has(input[value=medal])"); await p4.click("#sheet [type=submit]"); await p4.wait_for_timeout(300)
        d = await dev4()
        assert all(len(d["students"][c]["stickers"]) == before[c] + 1 and d["students"][c]["stickers"][-1]["k"] == "medal" for c in mem), "tutto il gruppo"
        assert len({d["students"][c]["stickers"][-1]["id"] for c in mem}) == len(mem), "id diversi per alunno"
        assert all(len(x.get("stickers", [])) == 0 or x["stickers"][-1]["k"] != "medal" for c, x in d["students"].items() if c not in mem)
        await p4.goto(B + f"#/coach/{mem[0]}/profilo"); await p4.wait_for_timeout(300)
        await p4.click("[data-act=c-stk]"); await p4.wait_for_timeout(250)
        await p4.click("#sheet .seg-opt:has(input[value=grp])"); await p4.click("#sheet [type=submit]"); await p4.wait_for_timeout(300)
        d = await dev4(); assert all(len(d["students"][c]["stickers"]) == before[c] + 2 for c in mem)
        # controlli: errore sotto il campo, doppioni, modifiche non salvate, finestra di conferma, avvisi con il tipo, offline
        await p4.set_viewport_size({"width": 390, "height": 844})
        await p4.goto(B + "#/coach/alunni"); await p4.wait_for_timeout(300)
        await p4.click(".fab"); await p4.wait_for_timeout(250)
        await p4.click("#sheet [type=submit]"); await p4.wait_for_timeout(200)
        assert await p4.locator("#sheet .f-err").count() == 1, "errore sotto il campo"
        assert await p4.get_attribute("#sheet [name=name]", "aria-invalid") == "true"
        assert await p4.evaluate("document.activeElement.name") == "name", "il focus va sul campo sbagliato"
        assert "err-name" in await p4.get_attribute("#sheet [name=name]", "aria-describedby")
        await p4.wait_for_timeout(100); assert await p4.get_attribute(".toast", "data-kind") == "err"
        await p4.type("#sheet [name=name]", "Q"); await p4.wait_for_timeout(50)
        assert await p4.locator("#sheet .f-err").count() == 0, "l'errore sparisce scrivendo"
        d = await dev4(); other = next(iter(d["students"].values()))["name"]
        await p4.fill("#sheet [name=name]", other.upper()); await p4.click("#sheet [type=submit]"); await p4.wait_for_timeout(200)
        assert "C'è già" in await p4.locator("#sheet .f-err").inner_text(), "soprannome doppio"
        assert len((await dev4())["students"]) == len(d["students"]), "nessun alunno creato"
        # chiudere con modifiche: chiede, "Indietro" lascia il pannello aperto, Esc chiude solo la domanda
        await p4.evaluate("window.__autoAsk = false")
        await p4.click("#sheet .sheet-h [data-act=close]"); await p4.wait_for_timeout(150)
        assert await p4.locator("#ask[role=alertdialog]").count() == 1 and "senza salvare" in await p4.locator("#askT").inner_text()
        assert await p4.evaluate("document.activeElement.dataset.ask") == "no", "per un'azione pericolosa il focus parte da Indietro"
        small = await p4.evaluate(MIN.replace(".chip,", ".chip, #ask .btn,")); assert not small, ("conferma", small)
        await p4.click("#ask .btn[data-ask=no]"); await p4.wait_for_timeout(100)
        assert await p4.locator("#ask").count() == 0 and await p4.locator("#sheet form").count() == 1, "Indietro: il pannello resta"
        await p4.keyboard.press("Escape"); await p4.wait_for_timeout(100)
        assert await p4.locator("#ask").count() == 1
        await p4.keyboard.press("Escape"); await p4.wait_for_timeout(100)
        assert await p4.locator("#ask").count() == 0 and await p4.locator("#sheet form").count() == 1, "Esc chiude solo la domanda"
        await p4.click("#sheet .sheet-h [data-act=close]"); await p4.wait_for_timeout(100); await p4.click("#ask [data-ask=yes]"); await p4.wait_for_timeout(150)
        assert await p4.locator("#sheet form").count() == 0, "uscita senza salvare"
        await p4.evaluate("window.__autoAsk = true")
        # pannello non toccato: si chiude subito, senza domande
        await p4.click(".fab"); await p4.wait_for_timeout(200); await p4.keyboard.press("Escape"); await p4.wait_for_timeout(150)
        assert await p4.locator("#sheet form").count() == 0 and await p4.locator("#ask").count() == 0
        # creato: avviso verde
        await p4.click(".fab"); await p4.wait_for_timeout(200); await p4.fill("#sheet [name=name]", "Zoe T."); await p4.click("#sheet [type=submit]"); await p4.wait_for_timeout(400)
        assert await p4.get_attribute(".toast", "data-kind") == "ok" and "Zoe T." in await p4.locator(".toast").inner_text()
        # senza connessione: striscia gialla, poi "Di nuovo online"
        await ctx4.set_offline(True); await p4.evaluate("dispatchEvent(new Event('offline'))"); await p4.wait_for_timeout(100)
        assert await p4.locator("#offline[role=status]").is_visible()
        await ctx4.set_offline(False); await p4.evaluate("dispatchEvent(new Event('online'))"); await p4.wait_for_timeout(150)
        assert await p4.locator("#offline").count() == 0 and "online" in await p4.locator(".toast").inner_text()
        # pannelli che applicano subito (Accessibilità): chiudendo non si chiede "Uscire senza salvare?"
        await p4.goto(B + "#/coach"); await p4.wait_for_timeout(300)
        await p4.click("[data-act=c-settings]"); await p4.wait_for_timeout(200); await p4.click("#sheet [data-act=a11y]"); await p4.wait_for_timeout(200)
        n_ask = await p4.evaluate("window.__asks.length")
        await p4.click("#sheet .sw-row >> nth=2"); await p4.wait_for_timeout(100)
        await p4.click("#sheet .sheet-btns [data-act=close]"); await p4.wait_for_timeout(200)
        assert await p4.evaluate("window.__asks.length") == n_ask and await p4.locator("#sheet").is_hidden(), "Accessibilità: niente domanda alla chiusura"
        await p4.evaluate("localStorage.removeItem('pg_a11y'); document.dispatchEvent(new Event('visibilitychange'))")
        # iPhone SE (375×667) con testo grande: nei pannelli le parti non si sovrappongono, anche con "Altre opzioni" aperto
        await p4.set_viewport_size({"width": 375, "height": 667})
        await p4.evaluate("document.documentElement.style.fontSize = '20.8px'")
        OVERLAP = """() => { const out = [];
          // parti del pannello schiacciate: il contenuto esce dal proprio riquadro e finisce sopra la parte successiva
          for (const e of document.querySelectorAll('#sheet .sheet-panel > *')) if (e.offsetParent !== null && e.scrollHeight > e.clientHeight + 2)
            out.push('schiacciata: ' + e.tagName + '.' + e.className);
          // dentro "Altre opzioni" i campi stanno uno sotto l'altro a tutta larghezza
          for (const d of document.querySelectorAll('#sheet details[open]')) { const w = d.getBoundingClientRect().width;
            for (const e of d.querySelectorAll(':scope > label, :scope > fieldset:not([hidden])')) if (e.getBoundingClientRect().width < w * .9)
              out.push('stretta: ' + (e.textContent || '').trim().slice(0, 20)); }
          return out; }"""
        await p4.goto(B + "#/coach/calendario"); await p4.wait_for_timeout(300)
        await p4.click(".fab"); await p4.wait_for_timeout(300); await p4.click("#sheet details.more summary"); await p4.wait_for_timeout(150)
        for kind in ["tr", "les"]:
            await p4.click(f"#sheet .seg-opt:has(input[value={kind}])"); await p4.wait_for_timeout(150)
            bad = await p4.evaluate(OVERLAP); assert not bad, ("parti sovrapposte nel pannello", kind, bad)
        await p4.keyboard.press("Escape"); await p4.wait_for_timeout(200)
        await p4.evaluate("document.documentElement.style.fontSize = ''")
        await p4.set_viewport_size({"width": 390, "height": 844})
        # elementi del pattinaggio: nomi italiani, l'allenatrice li cambia, ne aggiunge e li toglie
        _st = (await dev4())["students"]; _st = [dict(v, code=k) for k, v in _st.items()] if isinstance(_st, dict) else _st
        lim = [x for x in _st if any(p_["name"] == "Limoni avanti" for p_ in x.get("progress", []))]
        assert lim, "esempi con nomi italiani"
        await p4.goto(B + f"#/coach/{lim[0]['code']}/progressi"); await p4.wait_for_timeout(400)
        await p4.click(".fab"); await p4.wait_for_timeout(300)
        allnames = await p4.locator("#sheet .pick").all_inner_texts()
        assert not any(w in " ".join(allnames) for w in ["Swizzle", "upright", "(sit)", "camel", "waltz"]), allnames
        await p4.click("#sheet [data-act=c-cat]"); await p4.wait_for_timeout(250)
        assert await p4.locator("#sheetTitle").inner_text() == "Elementi del pattinaggio"
        await p4.click("#sheet [data-act=c-cat-new]"); await p4.wait_for_timeout(250)
        await p4.fill("#sheet [name=name]", "limoni AVANTI"); await p4.click("#sheet [type=submit]"); await p4.wait_for_timeout(250)
        assert "C'è già" in await p4.locator("#sheet .f-err").inner_text(), "nome doppio"
        await p4.fill("#sheet [name=name]", "Tre indietro esterno")
        await p4.click("#sheet .seg-opt:has-text('Intermedio')"); await p4.select_option("#sheet [name=cat]", "Passi e giri")
        await p4.click("#sheet [type=submit]"); await p4.wait_for_timeout(400)
        assert await p4.locator("#sheetTitle").inner_text() == "Elementi del pattinaggio" and await p4.get_attribute(".toast", "data-kind") == "ok"
        assert await p4.locator("#sheet .cat-lv[data-lv=intermedio]:not([hidden]) .mi:has-text('Tre indietro esterno')").count() == 1
        els = (await dev4())["meta"]["elements"]
        assert any(e["name"] == "Tre indietro esterno" and e["level"] == "intermedio" and e["cat"] == "Passi e giri" for e in els)
        # rinominare cambia anche negli alunni che lo hanno
        await p4.click("#sheet .seg-opt:has-text('Base')"); await p4.wait_for_timeout(100)
        await p4.click("#sheet .mi:has-text('Limoni avanti')"); await p4.wait_for_timeout(250)
        assert "progressi" in await p4.locator("#sheet").inner_text()
        await p4.fill("#sheet [name=name]", "Limoni in avanti"); await p4.click("#sheet [type=submit]"); await p4.wait_for_timeout(400)
        assert "alunn" in await p4.locator(".toast").inner_text()
        d = await dev4(); _s2 = d["students"]; _s2 = list(_s2.values()) if isinstance(_s2, dict) else _s2
        names_all = [p_["name"] for x in _s2 for p_ in x.get("progress", [])]
        assert "Limoni avanti" not in names_all and names_all.count("Limoni in avanti") >= len(lim)
        # togliere: sparisce dall'elenco, non dagli alunni
        await p4.click("#sheet .mi:has-text('Limoni in avanti')"); await p4.wait_for_timeout(250)
        await p4.click("#sheet [name=del]"); await p4.wait_for_timeout(400)
        assert not any(e["name"] == "Limoni in avanti" for e in (await dev4())["meta"]["elements"])
        _s2 = (await dev4())["students"]; _s2 = list(_s2.values()) if isinstance(_s2, dict) else _s2
        assert any(p_["name"] == "Limoni in avanti" for x in _s2 for p_ in x.get("progress", []))
        # l'elenco nuovo vale in "Aggiungi elementi"
        await p4.click("#sheet .sheet-h [data-act=close]"); await p4.wait_for_timeout(200)
        await p4.click(".fab"); await p4.wait_for_timeout(300)
        allnames = " ".join(await p4.locator("#sheet .pick").all_inner_texts())
        assert "Tre indietro esterno" in allnames and "Limoni in avanti" not in allnames
        # ripristino dell'elenco iniziale
        await p4.click("#sheet [data-act=c-cat]"); await p4.wait_for_timeout(250)
        await p4.click("#sheet [data-act=c-cat-reset]"); await p4.wait_for_timeout(400)
        assert "elements" not in (await dev4())["meta"]
        await p4.click("#sheet .sheet-h [data-act=close]"); await p4.wait_for_timeout(200)
        # invito: "Solo il codice" manda un messaggio senza link; toccare il codice lo copia (solo il codice)
        _st = (await dev4())["students"]; _st = [dict(v, code=k) for k, v in _st.items()] if isinstance(_st, dict) else _st
        stu = sorted(_st, key=lambda x: x["name"])[0]
        fc = "-".join(stu["code"][i:i + 4] for i in (0, 4, 8))
        await p4.goto(B + f"#/coach/{stu['code']}/invito"); await p4.wait_for_timeout(400)
        await p4.evaluate("window.open = (u) => { window.__opened = u; }")
        await p4.click("[data-act=c-wa]"); await p4.wait_for_timeout(100)
        txt = await p4.evaluate("decodeURIComponent(window.__opened.split('text=')[1])")
        assert "http" in txt and fc in txt, txt
        await p4.click(".inv-what label:has-text('Solo il codice')"); await p4.wait_for_timeout(100)
        assert "solo il codice" in (await p4.locator("#invWhy").inner_text()).lower()
        await p4.click("[data-act=c-wa]"); await p4.wait_for_timeout(100)
        txt = await p4.evaluate("decodeURIComponent(window.__opened.split('text=')[1])")
        assert "http" not in txt and fc in txt and stu["name"] in txt, txt
        await p4.click(".bigcode[data-act=c-copy-code]"); await p4.wait_for_timeout(150)
        assert await p4.evaluate("window.__clip") == fc and await p4.get_attribute(".toast", "data-kind") == "ok"
        # la scelta resta dopo un ridisegno (altra sezione e ritorno)
        await p4.click(".tabs a:has-text('Scheda')"); await p4.wait_for_timeout(200); await p4.click(".tabs a:has-text('Invito')"); await p4.wait_for_timeout(200)
        assert await p4.locator(".inv-what input[value=code]").is_checked()
        # ingresso: si può incollare tutto il messaggio (o il link) e il codice si trova da solo
        async def entry():
            await p4.evaluate("localStorage.removeItem('pg_my_code')"); await p4.goto(B + "#/coach"); await p4.wait_for_timeout(300)
            await p4.click("[data-act=dev-student]"); await p4.wait_for_timeout(400)
        await entry()
        await p4.fill("#codeIn", txt); await p4.click("#codeForm [type=submit]"); await p4.wait_for_timeout(500)
        assert await p4.evaluate("localStorage.getItem('pg_my_code')") == stu["code"] and await p4.locator("#codeForm").count() == 0
        await entry()
        await p4.fill("#codeIn", f"Apri {B}?c={stu['code']} grazie"); await p4.click("#codeForm [type=submit]"); await p4.wait_for_timeout(500)
        assert await p4.evaluate("localStorage.getItem('pg_my_code')") == stu["code"]
        await entry()
        await p4.evaluate("window.__clip = 'il tuo codice: ' + " + repr(fc))
        await p4.click("[data-act=code-paste]"); await p4.wait_for_timeout(150)
        assert await p4.input_value("#codeIn") == fc
        await p4.click("#codeForm [type=submit]"); await p4.wait_for_timeout(500)
        assert await p4.evaluate("localStorage.getItem('pg_my_code')") == stu["code"]
        await p4.goto(B + "#/coach"); await p4.wait_for_timeout(400)
        # dal banner si passa tra allenatrice e alunno
        await p4.set_viewport_size({"width": 390, "height": 844})
        await p4.click("[data-act=dev-student]"); await p4.wait_for_timeout(400)
        assert await p4.locator("h1").first.inner_text() != "Calendario" and not p4.url.endswith("calendario")
        await p4.click("[data-act=dev-coach]"); await p4.wait_for_timeout(400)
        assert await p4.locator("nav.bnav a[aria-current=page]").inner_text() == "Oggi"
        await p4.evaluate("localStorage.removeItem('pg_my_code')"); await p4.goto(B + "#/"); await p4.wait_for_timeout(400)
        await p4.click("text=Area allenatrice"); await p4.wait_for_timeout(400)
        assert "#/coach" in p4.url and await p4.locator("nav.bnav").count() == 1
        await ctx4.close()

        # ===== presentazione al primo avvio (nuova versione): una volta per ruolo, si rivede, porta alla visita guidata
        ctx5 = await b.new_context(viewport={"width": 390, "height": 844})
        p5 = await ctx5.new_page()
        p5.on("pageerror", lambda e: errs.append(str(e)))
        p5.on("console", lambda m: m.type == "error" and errs.append(m.text))
        await p5.goto(B + "?dev#/coach"); await p5.wait_for_timeout(1000)
        intro = p5.locator("#intro[role=dialog][aria-modal=true]")
        assert await intro.is_visible(), "presentazione dell'allenatrice al primo avvio"
        assert await p5.evaluate("document.activeElement.id") == "introT"
        assert await p5.evaluate("document.getElementById('app').inert")
        n = int((await p5.locator(".intro-n").inner_text()).split(" di ")[1])
        assert n >= 5
        t1 = await p5.locator("#introT").inner_text()
        await p5.click("[data-in=next]"); await p5.wait_for_timeout(100)
        assert await p5.locator(".intro-n").inner_text() == f"2 di {n}" and await p5.locator("#introT").inner_text() != t1
        await p5.click("[data-in=prev]"); await p5.wait_for_timeout(100)
        assert await p5.locator("#introT").inner_text() == t1
        await p5.keyboard.press("ArrowRight"); await p5.wait_for_timeout(100)
        assert await p5.locator(".intro-n").inner_text() == f"2 di {n}"
        for b_ in await p5.locator("#intro button").all():
            bb = await b_.bounding_box(); assert bb["height"] >= 43.5, ("pulsante piccolo nella presentazione", bb)
        await p5.keyboard.press("Escape"); await p5.wait_for_timeout(150)
        assert await intro.count() == 0 and not await p5.evaluate("document.getElementById('app').inert")
        assert await p5.evaluate("document.activeElement.dataset.act") == "help", "il focus torna sul ?"
        await p5.reload(); await p5.wait_for_timeout(1000)
        assert await intro.count() == 0, "la presentazione si vede una volta sola"
        # si rivede dalle Impostazioni; l'ultima schermata porta alla visita guidata della pagina
        await p5.click("[data-act=c-settings]"); await p5.wait_for_timeout(200)
        await p5.click("#sheet [data-act=intro]"); await p5.wait_for_timeout(200)
        assert await intro.is_visible() and await p5.locator("#sheet").is_hidden()
        for _ in range(n - 1): await p5.click("[data-in=next]"); await p5.wait_for_timeout(60)
        assert await p5.locator("[data-in=next]").inner_text() == "Inizia" and await p5.locator("[data-in=skip]").count() == 0
        await p5.click("[data-in=show]"); await p5.wait_for_timeout(250)
        assert await intro.count() == 0 and await p5.locator("#tour").is_visible()
        await p5.keyboard.press("Escape"); await p5.wait_for_timeout(100)
        # alunno: presentazione sua (anche se quella dell'allenatrice è già vista), poi gli sticker nuovi
        await p5.click("[data-act=dev-student]"); await p5.wait_for_timeout(400)
        codes = await p5.evaluate("[...document.querySelectorAll('[data-act=dev-as]')].map(b => b.dataset.code)")
        await p5.evaluate("(c) => { const d = JSON.parse(localStorage.getItem('pg_dev_v1')); const s = Array.isArray(d.students) ? d.students.find(x => x.code === c) : d.students[c]; s.stickers = [{id: 'zz1', k: 'star', msg: 'Brava!', at: Date.now()}]; localStorage.setItem('pg_dev_v1', JSON.stringify(d)); localStorage.removeItem('pg_seen_stk'); localStorage.setItem('pg_my_code', c); }", codes[0])
        await p5.reload(); await p5.wait_for_timeout(1000)
        assert await intro.is_visible() and await p5.locator(".stk-show:not(.leaving)").count() == 0, "prima la presentazione, poi gli sticker"
        assert "scheda" in (await p5.locator("#introT").inner_text()).lower()
        await p5.click("[data-in=skip]"); await p5.wait_for_timeout(600)
        assert await p5.locator(".stk-show:not(.leaving)").is_visible(), "dopo la presentazione arrivano gli sticker"
        await p5.keyboard.press("Escape"); await p5.wait_for_timeout(100)
        await p5.goto(B + "#/profilo"); await p5.wait_for_timeout(400)
        await p5.click("[data-act=intro]"); await p5.wait_for_timeout(150)
        assert await intro.is_visible()
        await p5.keyboard.press("Escape"); await p5.wait_for_timeout(100)
        assert await p5.evaluate("document.activeElement.dataset.act") == "intro"
        await p5.set_viewport_size({"width": 320, "height": 568}); await p5.click("[data-act=intro]"); await p5.wait_for_timeout(150)
        bb = await p5.locator(".intro-card").bounding_box(); assert bb["x"] >= 0 and bb["x"] + bb["width"] <= 320
        await ctx5.close()

        # ===== nome dell'allenatrice e storico per le statistiche (solo modalità sviluppo)
        ctx6 = await b.new_context(viewport={"width": 390, "height": 844})
        await ctx6.add_init_script(ASK); await ctx6.add_init_script(INTRO0)
        p6 = await ctx6.new_page()
        await p6.goto(B + "?dev#/coach"); await p6.wait_for_timeout(600)
        assert (await p6.locator("h1").inner_text()) == "Ciao, Martina", "nome di esempio nella Home"
        await p6.click("[data-act=c-settings]"); await p6.wait_for_timeout(300)
        await p6.click("[data-act=c-name]"); await p6.wait_for_timeout(300)
        await p6.fill("input[name=coach]", "  Marti <b>  "); await p6.click(".sheet-btns .btn[type=submit]"); await p6.wait_for_timeout(500)
        assert (await p6.locator("h1").inner_text()) == "Ciao, Marti <b>", "nome cambiato (e non interpretato come HTML)"
        names = await p6.evaluate("Object.values(JSON.parse(localStorage.pg_dev_v1).students).map(s => s.coach)")
        assert names and all(n == "Marti <b>" for n in names), ("nome copiato negli alunni", names)
        # appuntamenti passati: prima di essere cancellati finiscono nello storico (la lezione libera no)
        await p6.evaluate("""() => { const d = JSON.parse(localStorage.pg_dev_v1), m = d.meta, code = Object.keys(d.students)[0];
            m.trainings.push({ id: "tpast", date: "2026-01-05", time: "18:00", group: "", place: "", note: "" });
            m.slots.push({ id: "lpast", date: "2026-01-06", time: "16:00", dur: 45, place: "", note: "", who: code });
            m.slots.push({ id: "lfree", date: "2026-01-06", time: "17:00", dur: 30, place: "", note: "", who: "" });
            localStorage.pg_dev_v1 = JSON.stringify(d); }""")
        await p6.reload(); await p6.wait_for_timeout(800)
        m = await p6.evaluate("JSON.parse(localStorage.pg_dev_v1).meta")
        h = {x["id"]: x for x in m.get("hist", [])}
        assert h.get("tpast", {}).get("m") == 60 and h["tpast"]["k"] == "t", ("allenamento nello storico", m.get("hist"))
        assert h.get("lpast", {}).get("m") == 45 and h["lpast"]["k"] == "l" and h["lpast"]["who"] and h["lpast"]["t"] == "16:00", ("lezione nello storico", h)
        assert "lfree" not in h, "un orario libero non è una lezione fatta"
        assert not any(t["date"] < "2026-12-01" for t in m["trainings"] + m["slots"]), "giorni passati tolti"
        # l'alunno vede il nome
        code = await p6.evaluate("Object.keys(JSON.parse(localStorage.pg_dev_v1).students)[0]")
        await p6.evaluate(f"localStorage.pg_my_code = '{code}'")
        await p6.goto(B + "#/profilo"); await p6.wait_for_timeout(500)
        assert "Allenatrice: Marti <b>" in await p6.locator(".profile small").inner_text()
        await ctx6.close()

        # pannello aperto: col dito scorre solo il pannello, la pagina sotto resta ferma e poi torna dov'era
        ctx7 = await b.new_context(viewport={"width": 375, "height": 667}, has_touch=True, is_mobile=True, service_workers="block")
        await ctx7.add_init_script(ASK); await ctx7.add_init_script(INTRO0)
        p7 = await ctx7.new_page(); p7.on("pageerror", lambda e: errs.append(str(e)))
        cdp = await ctx7.new_cdp_session(p7)
        async def swipe(y, d):
            await cdp.send("Input.dispatchTouchEvent", {"type": "touchStart", "touchPoints": [{"x": 180, "y": y}]})
            for i in range(1, 11):
                await cdp.send("Input.dispatchTouchEvent", {"type": "touchMove", "touchPoints": [{"x": 180, "y": y + d * i / 10}]}); await p7.wait_for_timeout(12)
            await cdp.send("Input.dispatchTouchEvent", {"type": "touchEnd", "touchPoints": []}); await p7.wait_for_timeout(350)
        top = lambda: p7.evaluate("document.querySelector('#app').getBoundingClientRect().top")
        await p7.goto(B + "?dev#/coach"); await p7.wait_for_timeout(800)
        await swipe(500, -300); y0 = await top()
        for _ in range(20): # fine dell'inerzia: due misure uguali di fila
            await p7.wait_for_timeout(150); y1 = await top()
            if y1 == y0: break
            y0 = y1
        assert y0 < -200, ("a pannello chiuso la pagina scorre", y0)
        await p7.click("[data-act=c-new-appt]"); await p7.wait_for_timeout(500)
        await p7.evaluate("document.querySelectorAll('.sheet-panel details').forEach((d) => { d.open = true; })")
        await swipe(20, 250); await swipe(500, -300); await swipe(500, -300)
        assert await p7.evaluate("document.querySelector('.sheet-panel').scrollTop") > 0, "il pannello scorre"
        await swipe(300, 300); await swipe(300, 300); await swipe(300, 300)
        assert abs(await top() - y0) <= 1, ("la pagina sotto resta ferma", y0, await top())
        await p7.keyboard.press("Escape"); await p7.wait_for_timeout(500)
        assert abs(await top() - y0) <= 1 and await p7.evaluate("scrollY") > 200, "chiuso il pannello la pagina è dov'era"
        await swipe(300, 200); assert await top() > y0 + 50, "chiuso il pannello la pagina scorre di nuovo"
        await ctx7.close()

        # ===== Storico
        ctx9 = await b.new_context(viewport={"width": 375, "height": 667}, service_workers="block")
        await ctx9.add_init_script(ASK); await ctx9.add_init_script(INTRO0)
        p9 = await ctx9.new_page(); p9.on("pageerror", lambda e: errs.append(str(e)))
        D9 = lambda: p9.evaluate("JSON.parse(localStorage.pg_dev_v1)")
        await p9.goto(B + "?dev#/coach/calendario"); await p9.wait_for_timeout(700)
        # oggi: un allenamento già iniziato c'è subito, uno che deve ancora iniziare no
        who = await p9.evaluate("""() => { const d = JSON.parse(localStorage.pg_dev_v1), n = new Date(), p = (x) => String(x).padStart(2, '0');
            const t0 = `${n.getFullYear()}-${p(n.getMonth() + 1)}-${p(n.getDate())}`, who = d.meta.hist.find((h) => h.k === 'l').who;
            d.meta.slots.push({ id: 'ora', date: t0, time: '00:00', dur: 30, place: '', note: '', who }, { id: 'dopo', date: t0, time: '23:59', dur: 30, place: '', note: '', who });
            localStorage.pg_dev_v1 = JSON.stringify(d); return who; }""")
        await p9.reload(); await p9.wait_for_timeout(700)
        await p9.click(".hist-go"); await p9.wait_for_timeout(500)
        assert p9.url.endswith("#/coach/storico") and await p9.locator("h1").inner_text() == "Storico"
        # calendario: mese aperto, il giorno toccato mostra le sue righe, toccato di nuovo si chiude
        small = await p9.evaluate(MIN); assert not small, ("storico mese", small)
        assert await p9.locator("[data-act=c-hist]").count() == 0
        await p9.click(".cal-d.today"); await p9.wait_for_timeout(100)
        assert await p9.locator("[data-act=c-hist][data-id=ora]").count() == 1 and await p9.locator(".cal-d.on").count() == 1
        assert await p9.evaluate("document.activeElement.matches('.cal-d.on')"), "il focus resta sul giorno"
        await p9.click(".cal-d.today"); assert await p9.locator("[data-act=c-hist]").count() == 0
        assert await p9.locator("[data-act=c-hist-go][data-d='1']").is_disabled(), "nessun mese futuro"
        # resoconto: i numeri tornano con i dati, per mese e per settimana
        REP = """(v) => { const d = JSON.parse(localStorage.pg_dev_v1), n = new Date(), p = (x) => String(x).padStart(2, '0'), f = (x) => `${x.getFullYear()}-${p(x.getMonth() + 1)}-${p(x.getDate())}`;
            const a = v === 'mese' ? new Date(n.getFullYear(), n.getMonth(), 1) : new Date(n.getFullYear(), n.getMonth(), n.getDate() - (n.getDay() + 6) % 7);
            const h = [...d.meta.hist, { d: f(n), k: 'l', m: 30 }].filter((x) => x.d >= f(a) && x.d <= f(n));
            return [h.filter((x) => x.k === 't').length, h.filter((x) => x.k === 'l').length].map(String); }"""
        for v in ["mese", "settimana"]:
            await p9.click(f"[data-act=c-hist-view][data-id={v}]"); await p9.wait_for_timeout(100)
            got = await p9.locator("section:has(#hHrep) .mini b").all_inner_texts(); exp = await p9.evaluate(REP, v)
            assert got == exp, (v, got, exp)
        assert await p9.locator(".cal-d").count() == 7, "una settimana"
        assert "," not in await p9.locator(".hist-tot b").inner_text(), "ore precise"
        small = await p9.evaluate(MIN); assert not small, ("storico settimana", small)
        await p9.click("[data-act=c-hist-go][data-d='-1']"); await p9.wait_for_timeout(100)
        assert await p9.locator("[data-act=c-hist-go][data-d='1']").is_enabled() and await p9.locator(".cal-d.today").count() == 0
        await p9.click("[data-act=c-hist-view][data-id=elenco]"); await p9.wait_for_timeout(100)
        assert await p9.locator("[data-act=c-hist][data-id=ora]").count() == 1 and await p9.locator("[data-act=c-hist][data-id=dopo]").count() == 0
        n_all = await p9.locator("[data-act=c-hist]").count(); assert n_all >= 11, n_all
        small = await p9.evaluate(MIN); assert not small, ("storico", small)
        # nota sulla lezione di oggi: resta anche dopo una modifica dell'orario, non arriva all'alunno, poi passa nello storico
        await p9.click("[data-act=c-hist][data-id=ora]"); await p9.wait_for_timeout(450)
        assert await p9.locator("#sheet [name=del]").count() == 0
        await p9.fill("#sheet textarea[name=n]", "Axel <b>bene</b>"); await p9.click(".sheet-btns [type=submit]"); await p9.wait_for_timeout(500)
        assert "Axel <b>bene</b>" in await p9.locator("[data-act=c-hist][data-id=ora]").inner_text()
        d = await D9(); assert "Axel" not in str(d["students"]), "la nota non va nei documenti degli alunni"
        await p9.evaluate("""() => { const d = JSON.parse(localStorage.pg_dev_v1); d.meta.slots.find((t) => t.id === 'ora').date = '2026-12-01'; localStorage.pg_dev_v1 = JSON.stringify(d); }""")
        await p9.reload(); await p9.wait_for_timeout(700)
        d = await D9(); h = next(x for x in d["meta"]["hist"] if x["id"] == "ora")
        assert h["n"] == "Axel <b>bene</b>" and h["who"] == who and not [t for t in d["meta"]["slots"] if t["id"] == "ora"], h
        # filtri
        await p9.click("[data-act=c-hist-view][data-id=elenco]")
        async def flt(**kw):
            await p9.click("[data-act=c-hist-filters]"); await p9.wait_for_timeout(400)
            for k, v in kw.items():
                if k == "k": await p9.click(f"#sheet label:has(input[name=k][value='{v}'])")
                elif k in ("from_", "to"): await p9.fill(f"#sheet [name={k.strip('_')}]", v)
                else: await p9.select_option(f"#sheet [name={k}]", v)
            await p9.click("#sheet [type=submit]"); await p9.wait_for_timeout(400)
        ids = lambda: p9.evaluate("[...document.querySelectorAll('#histB [data-act=c-hist]')].map((e) => e.dataset.id).sort()")
        async def want(js): return await p9.evaluate("(f) => JSON.parse(localStorage.pg_dev_v1).meta.hist.filter(eval(f)).map((h) => h.id).sort()", js)
        await flt(k="l"); assert await p9.locator("#histB .k-t").count() == 0 and await p9.locator("#histB .k-l").count() >= 5
        await flt(k="t"); assert await p9.locator("#histB .k-l").count() == 0 and await p9.locator("#histB .k-t").count() >= 6
        # togliere (con conferma): la riga sparisce e resta il resto
        await p9.click("[data-act=c-hist-unf]"); assert await p9.locator(".hist-ch").count() == 0, "tocco sul filtro = tolto"
        # più filtri insieme: alunno + tipo + giorno della settimana + nota + luogo + date
        await flt(who=who, k="l"); assert await ids() == await want(f"(h) => h.who === '{who}'")
        await flt(n="si"); assert await ids() == await want(f"(h) => h.who === '{who}' && h.n")
        await p9.click("[data-act=c-hist-unf][data-id=all]")
        await flt(wd="5"); assert await ids() == await want("(h) => !h.u && new Date(h.d + 'T12:00').getDay() === 6")
        await p9.click("[data-act=c-hist-unf]"); await flt(p="Pista piccola"); assert await ids() == await want("(h) => h.p === 'Pista piccola'") and len(await ids()) == 1
        await p9.click("[data-act=c-hist-unf]"); await flt(from_="2025-01-01", to="2026-12-01")
        assert await ids() == await want("(h) => h.d >= '2025-01-01' && h.d <= '2026-12-01'")
        await p9.click("[data-act=c-hist-unf]")
        # ricerca: parole (senza accenti), alunno, mese e giorno scritti a parole; il campo non perde testo e focus
        async def cerca(q): await p9.fill("#histQ", q); await p9.wait_for_timeout(400)
        await cerca("salchow"); assert await ids() == await want("(h) => /salchow/i.test(h.n || '')") and len(await ids()) == 1
        assert await p9.evaluate("document.activeElement.id") == "histQ"
        await cerca("zzz"); assert await p9.locator("#histB .empty").count() == 1
        MESI = "gennaio febbraio marzo aprile maggio giugno luglio agosto settembre ottobre novembre dicembre".split()
        old = await p9.evaluate("JSON.parse(localStorage.pg_dev_v1).meta.hist.filter((h) => !h.u).map((h) => h.d).sort()[0]"); y, mm, dd = old.split("-")
        await cerca(f"{MESI[int(mm) - 1]} {y}"); assert (await p9.locator("#hHcal").inner_text()).lower().startswith(f"{MESI[int(mm) - 1]} {y}"), "va al mese scritto"
        assert await p9.locator(".cal-d.has").count() == 1
        await cerca(f"{int(dd)} {MESI[int(mm) - 1]} {y}"); assert await p9.locator(".cal-d.on").get_attribute("data-id") == old and await p9.locator("#histB [data-act=c-hist]").count() == 1
        await p9.click("[data-act=c-hist-go][data-d='1']"); assert await p9.input_value("#histQ") == "", "con le frecce la data scritta si toglie"
        await cerca("gennaio 2090"); assert "già passati" in await p9.locator("#histB").inner_text()
        await cerca("")
        # titolo del calendario: scelta del mese e di un giorno
        await p9.click("[data-act=c-hist-view][data-id=mese]"); await p9.click("[data-act=c-hist-jump]"); await p9.wait_for_timeout(400)
        small = await p9.evaluate(MIN); assert not small, ("vai a", small)
        await p9.click(f"[data-act=c-hist-month][data-id='{y}-{mm}']"); await p9.wait_for_timeout(400)
        assert await p9.evaluate("document.getElementById('sheet').hidden") and await p9.locator(f".cal-d[data-id='{old}'].has").count() == 1
        await p9.click("[data-act=c-hist-jump]"); await p9.wait_for_timeout(300); await p9.fill("#sheet [name=d]", "2026-11-10"); await p9.click("#sheet [type=submit]"); await p9.wait_for_timeout(300)
        assert await p9.locator(".cal-d.on").get_attribute("data-id") == "2026-11-10"
        # dati nuovi mentre si scrive: testo e focus restano
        await p9.click("[data-act=c-hist-view][data-id=elenco]"); await p9.fill("#histQ", "sal")
        await p9.evaluate("window.dispatchEvent(new StorageEvent('storage', { key: 'pg_dev_v1' }))"); await p9.wait_for_timeout(400)
        assert await p9.input_value("#histQ") == "sal" and await p9.evaluate("document.activeElement.id") == "histQ"
        await cerca(""); await p9.click("[data-act=c-hist-view][data-id=elenco]")
        await p9.click("[data-act=c-hist][data-id=ora]"); await p9.wait_for_timeout(450)
        await p9.click("#sheet [name=del]"); await p9.wait_for_timeout(600)
        d = await D9(); assert not [x for x in d["meta"]["hist"] if x["id"] == "ora"] and await p9.locator("[data-act=c-hist][data-id=ora]").count() == 0
        # profilo dell'alunno: solo le sue lezioni; «Vedi tutte» filtra e la freccia torna al profilo
        await p9.goto(B + f"#/coach/{who}/profilo"); await p9.wait_for_timeout(500)
        assert await p9.locator("section:has(#hFatte) [data-act=c-hist]").count() == 3
        await p9.click("[data-act=c-hist-stu]"); await p9.wait_for_timeout(500)
        assert await p9.locator(".hist-ch .chip").count() == 1 and len(await ids()) > 3
        assert await p9.locator("header .icon[data-help=back]").get_attribute("href") == f"#/coach/{who}/profilo"
        # lezioni di prima aggiunte a mano (per tutti): giorno, solo il mese, solo il nome
        async def add(**kw):
            for k, v in kw.items():
                if k in ("k", "u"): await p9.click(f"#sheet label:has(input[name={k}][value='{v}'])")
                elif k in ("who", "g", "mo", "yr", "m"): await p9.select_option(f"#sheet [name={k}]", v)
                else: await p9.fill(f"#sheet [name={k}]", v)
        H9 = lambda: p9.evaluate("JSON.parse(localStorage.pg_dev_v1).meta.hist")
        before = await H9(); n0 = len(before); stu0 = str((await D9())["students"])
        new_ = lambda now: [x for x in now if x["id"] not in {b["id"] for b in before}]
        await p9.goto(B + f"#/coach/{who}/profilo"); await p9.wait_for_timeout(500)
        await p9.click("[data-act=c-hist-add]"); await p9.wait_for_timeout(450)
        assert await p9.input_value("#sheet [name=who]") == who, "dal profilo l'alunno è già scelto"
        small = await p9.evaluate(MIN); assert not small, ("lezione già fatta", small)
        await p9.click("#sheet .sheet-btns [type=submit]"); assert await p9.locator("#sheet .f-err").count() == 1 and len(await H9()) == n0, "senza data avvisa"
        # ogni settimana per 3 volte, poi "aggiungi un'altra" con solo il mese
        await add(date="2026-10-03", time="15:00", many="3"); await p9.click("#sheet [name=more]"); await p9.wait_for_timeout(500)
        a = new_(await H9()); assert sorted(x["d"] for x in a) == ["2026-10-03", "2026-10-10", "2026-10-17"] and all(x["who"] == who and x["t"] == "15:00" and x["o"] == 1 for x in a), a
        assert await p9.input_value("#sheet [name=who]") == who and await p9.input_value("#sheet [name=date]") == "", "resta l'alunno, non il giorno"
        await add(u="m", mo="09", yr="2026", many="2"); await p9.click("#sheet .sheet-btns [type=submit]"); await p9.wait_for_timeout(500)
        a = [x for x in new_(await H9()) if x.get("u") == "m"]; assert len(a) == 2 and all(x["d"] == "2026-09-01" and "t" not in x for x in a), a
        # solo il nome, di chi non è nell'app; il testo non è interpretato come HTML
        await p9.goto(B + "#/coach/storico"); await p9.wait_for_timeout(500); await p9.click(".fab"); await p9.wait_for_timeout(450)
        await add(who="+"); await add(nm="Gaia <b>", u="x"); await p9.click("#sheet .sheet-btns [type=submit]"); await p9.wait_for_timeout(500)
        g = next(x for x in await H9() if x.get("nm") == "Gaia <b>"); assert g["u"] == "x" and g["d"] and "who" not in g
        assert await p9.locator("section:has(h2:text-is('Senza data'))").count() == 1 and "Gaia <b>" in await p9.locator("#histB").inner_text()
        # il mese le conta, il calendario non segna un giorno a caso, la ricerca le trova
        await cerca("settembre 2026"); assert await p9.locator(".cal-d.has").count() == 0 and "Giorno non indicato" in await p9.locator("#histB").inner_text()
        assert await p9.locator("section:has(#hHrep) .mini b").all_inner_texts() == ["0", "2"]
        await cerca("gaia"); assert await ids() == [g["id"]]
        # modifica completa: ora si sa il giorno; già passato, mai futuro; doppione = chiede
        await p9.click(f"[data-act=c-hist][data-id='{g['id']}']"); await p9.wait_for_timeout(450)
        await add(u="d"); await p9.evaluate("document.querySelector('#sheet [name=date]').removeAttribute('max')"); await add(date="2090-01-01"); await p9.click("#sheet .sheet-btns [type=submit]")
        assert await p9.locator("#sheet .f-err").count() == 1
        await add(who=who, date="2026-10-03", time="15:00"); await p9.evaluate("window.__asks.length = 0"); await p9.click("#sheet .sheet-btns [type=submit]"); await p9.wait_for_timeout(700)
        assert any("c'è già una lezione" in x for x in await p9.evaluate("window.__asks")), "avvisa del doppione"
        x = next(x for x in await H9() if x["id"] == g["id"]); assert x["d"] == "2026-10-03" and x["who"] == who and "u" not in x and "nm" not in x, x
        assert str((await D9())["students"]) == stu0, "niente nei documenti degli alunni"
        d = await D9()
        # nuovo codice: lo storico lo segue; alunno eliminato: spariscono le sue lezioni, non quelle degli altri
        mine = len([x for x in d["meta"]["hist"] if x.get("who") == who]); tot = len(d["meta"]["hist"]); assert mine
        await p9.goto(B + f"#/coach/{who}/invito"); await p9.wait_for_timeout(400); await p9.click("[data-act=c-regen]"); await p9.wait_for_timeout(700)
        d = await D9(); new = p9.url.split("/coach/")[1].split("/")[0]
        assert new != who and len([x for x in d["meta"]["hist"] if x.get("who") == new]) == mine and who not in str(d["meta"])
        await p9.click("[data-act=c-del]"); await p9.wait_for_timeout(700)
        d = await D9(); assert len(d["meta"]["hist"]) == tot - mine and new not in str(d["meta"])
        await ctx9.close()

        # app per tutti (fuori da ?dev, in demo): stile nuovo, niente Impara, niente file di sviluppo, nome e storico attivi
        ctx8 = await b.new_context(viewport={"width": 375, "height": 667}, service_workers="block")
        await ctx8.add_init_script(ASK); await ctx8.add_init_script(INTRO0)
        p8 = await ctx8.new_page(); p8.on("pageerror", lambda e: errs.append(str(e)))
        reqs = []; p8.on("request", lambda r: reqs.append(r.url))
        await p8.route("**/config.js", lambda r: r.fulfill(content_type="text/javascript", body='export const CONFIG = { firebase: { apiKey: "INSERISCI" } };'))
        await p8.goto(B + "#/coach"); await p8.wait_for_timeout(700)
        if await p8.locator("[data-act=c-demo]").count(): await p8.click("[data-act=c-demo]"); await p8.wait_for_timeout(500)
        assert await p8.evaluate("document.documentElement.classList.contains('kc')")
        await p8.click("[data-act=c-settings]"); await p8.click("[data-act=c-name]"); await p8.wait_for_timeout(300)
        await p8.fill("input[name=coach]", "Marti"); await p8.click(".sheet-btns .btn[type=submit]"); await p8.wait_for_timeout(500)
        assert await p8.locator("h1").inner_text() == "Ciao, Marti", "nome dell'allenatrice per tutti"
        await p8.evaluate("""() => { const d = JSON.parse(localStorage.pg_demo_v1);
            d.meta.trainings = [...(d.meta.trainings || []), { id: "tp", date: "2026-01-05", time: "18:00", group: "", place: "", note: "" }];
            d.meta.slots = d.meta.slots || []; d.meta.groups = d.meta.groups || []; localStorage.pg_demo_v1 = JSON.stringify(d); }""")
        await p8.reload(); await p8.wait_for_timeout(700)
        if await p8.locator("[data-act=c-demo]").count(): await p8.click("[data-act=c-demo]"); await p8.wait_for_timeout(500)
        assert [h["id"] for h in await p8.evaluate("JSON.parse(localStorage.pg_demo_v1).meta.hist || []")] == ["tp"], "storico per tutti"
        assert await p8.evaluate("JSON.parse(localStorage.pg_demo_v1).meta.hist[0].t") == "18:00", "anche l'ora nello storico"
        await p8.goto(B + "#/coach/calendario"); await p8.wait_for_timeout(300); await p8.click(".hist-go"); await p8.wait_for_timeout(400)
        await p8.click("[data-act=c-hist-add]"); await p8.wait_for_timeout(450)
        await p8.click("#sheet label:has(input[name=k][value='l'])"); await p8.select_option("#sheet [name=who]", label="Un altro nome…"); await p8.fill("#sheet [name=nm]", "Vecchia")
        await p8.click("#sheet label:has(input[name=u][value='x'])"); await p8.click("#sheet .sheet-btns [type=submit]"); await p8.wait_for_timeout(500)
        assert any(h.get("nm") == "Vecchia" and h.get("u") == "x" for h in await p8.evaluate("JSON.parse(localStorage.pg_demo_v1).meta.hist")), "lezioni di prima aggiunte a mano per tutti"
        await p8.fill("#histQ", "gennaio 2026"); await p8.wait_for_timeout(400); await p8.click(".cal-d.has"); await p8.click("[data-act=c-hist][data-id=tp]"); await p8.wait_for_timeout(400)
        await p8.fill("#sheet textarea[name=n]", "Prova"); await p8.click(".sheet-btns [type=submit]"); await p8.wait_for_timeout(500)
        assert await p8.evaluate("JSON.parse(localStorage.pg_demo_v1).meta.hist.find(h => h.id === 'tp').n") == "Prova", "Storico per tutti"
        await p8.goto(B + "#/coach/alunni"); await p8.wait_for_timeout(300)
        await p8.click("[data-act=c-new]"); await p8.fill("input[name=name]", "Prova"); await p8.click(".sheet-btns .btn[type=submit]"); await p8.wait_for_timeout(500)
        code = await p8.evaluate("Object.entries(JSON.parse(localStorage.pg_demo_v1).students).find(([, s]) => s.name === 'Prova')[0]")
        await p8.evaluate(f"localStorage.pg_my_code = '{code}'; localStorage.removeItem('pg_role')")
        await p8.goto(B + "#/impara"); await p8.wait_for_timeout(500)
        assert await p8.locator("nav.bnav a").count() == 3 and await p8.locator("[data-learn]").count() == 0, "Impara resta solo in sviluppo"
        assert not [u for u in reqs if u.endswith(("design.js", "learn.js"))], "file di sviluppo non scaricati"
        await ctx8.close()

        await b.close()
        assert not errs, errs
        print("OK")

asyncio.run(main())
