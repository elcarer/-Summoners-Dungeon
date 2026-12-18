// АРЕНА СТОЛИЦ — ТУРНИР «БОИ» (W256, юзер) → globalThis.GAME_CUP.
// Здание «Арена» стоит только в столицах стихий (CITY_BLD_CATALOG.arena,
// city.js); подход к нему — окно «Бои». Участие в ставках — PRICE золота,
// один турнир на здание за забег. Турнир — упрощённая «лига»: 8 разных
// героев лигового пула (враги подземелий, их хозяева, мировые драконы —
// тот же список, что у лигового сима) со своими колодами (ядро
// энкаунтера), сетка на выбывание: четвертьфинал (4 пары) → полуфинал
// (2) → финал. Перед этапом игрок ставит на фаворита из оставшихся и
// может посмотреть колоду любого участника; бой фаворита он смотрит в
// реальном времени (arenaWatch.js, «Промотать» — досчитать быстро),
// прочие бои этапа идут скрыто. Фаворит победил — награда этапа:
// четвертьфинал — GOLD золота, полуфинал — RES ресурсов стихии столицы,
// финал — двухцветный бустер на выбор из двух сочетаний со стихией
// столицы (вскрывается сразу: 3 обычные + 2 редкие + 1 эпическая
// двухцветная карта — dataCards.boosterCards). Жизни баз в боях — HP, как
// в лиге (юзер). Состояние турнира живёт в объекте здания города (o.cup —
// сохраняется вместе с городом); прерванный этап (F5 посреди боя)
// переигрывается. Тексты — cup.* в locRu/locEn.
(function () {
    const PRICE = 10; // участие в ставках
    const HP = 20; // жизни баз в бою Арены — как в лиге
    const GOLD = 20; // награда четвертьфинала
    const RES = 3; // награда полуфинала — ресурсы стихии столицы
    // окно: panel7 (1240×956) + плашка panel8 — как у драфта
    const TOP = 44;
    // сетка: карта героя 230×338 → 97×142; колонки слева направо —
    // четвертьфинал, полуфинал, финал | финал, полуфинал, четвертьфинал
    const CS = 0.42, CW = 230 * CS, CH = 338 * CS;
    const COL = [455, 625, 795, 1125, 1295, 1465];
    const QY = [235, 389, 589, 743], SY = [312, 666], FY = 489;
    const LINE = 0x7a5c34, LINE_WIN = 0xf0c96a;

    const D = () => globalThis.GAME_DATA;
    const t = (k, v) => GAME_LOC.t(k, v);

    // ── пул и колоды ────────────────────────────────────────────────────
    // пул лиги — тот же код, что у лигового сима (for_work/sim_fast.mjs):
    // герои энкаунтеров MOB_TABLES, хозяева подземелий, мировые драконы
    let poolCache = null;
    function pool() {
        if (poolCache) return poolCache;
        const d = D(), seen = new Set(), out = [];
        const add = (id) => {
            const e = d.ENCOUNTERS[id], h = e && e.hero;
            if (h && d.HEROES[h] && !seen.has(h)) { seen.add(h); out.push(h); }
        };
        for (const cv in d.MOB_TABLES) {
            for (const row of d.MOB_TABLES[cv]) for (const id of row) add(id);
            if (d.CAVES[cv] && d.CAVES[cv].boss) add(d.CAVES[cv].boss);
        }
        for (const id of d.WORLD_BOSSES || []) add(id);
        // W299: СЕКРЕТНЫЕ герои подземелий (GAME_DATA.SECRET_HEROES) —
        // обычные участники лиги и турниров: колода — ядро их энкаунтера
        // (deckOf ниже), способность работает как у всех
        for (const cv in d.SECRET_HEROES || {}) add(d.SECRET_HEROES[cv]);
        // W374: герои, которые уже в лиге/турнирах, но ещё без квеста и
        // появления в мире (реестр GAME_DATA.LEAGUE_HEROES — id энкаунтеров)
        for (const id of d.LEAGUE_HEROES || []) add(id);
        return (poolCache = out);
    }
    // боевая колода героя — ядро его энкаунтера (как в лиге), иначе стартер
    function deckOf(h) {
        const d = D();
        for (const k in d.ENCOUNTERS) {
            const e = d.ENCOUNTERS[k];
            if (k !== "cup" && e && e.hero === h && e.core && e.core.length) return e.core.slice();
        }
        const hd = d.HEROES[h];
        return ((hd && d.STARTER_DECKS[hd.starter]) || []).slice();
    }
    // энкаунтер боя Арены: верхний герой кресла «e» с ядром своей колоды,
    // поле — арена стихии столицы (arenaScene.enter)
    function prepEncounter(watch, W) {
        D().ENCOUNTERS.cup = { scene: 1, baseHp: HP, elem: watch.elem,
            hero: W.e, core: deckOf(W.e) };
    }
    // два двухцветных сочетания со стихией столицы (как у двухцветных
    // подземелий: соседние стихии по кругу) — из CAVES (elem — код
    // сочетания, elems — его стихии)
    function combosOf(elem) {
        const C = D().CAVES, out = [];
        for (const k in C) {
            const c = C[k];
            if (c.elems && c.elems.length === 2 && c.elems.includes(elem)
                && D().MULTI_LOGO[c.elem] && !out.includes(c.elem)) out.push(c.elem);
        }
        return out;
    }

    // ── турнир ──────────────────────────────────────────────────────────
    // жеребьёвка: 8 разных героев пула; пары четвертьфинала — (0,1),(2,3)…
    function fresh() {
        const p = pool().slice();
        for (let i = p.length - 1; i > 0; i--) {
            const j = (Math.random() * (i + 1)) | 0;
            [p[i], p[j]] = [p[j], p[i]];
        }
        return { v: 1, heroes: p.slice(0, 8), rounds: [[], [], []], stage: 0,
            bets: [null, null, null], won: [null, null, null],
            news: null, prize: null };
    }
    // пары этапа: четвертьфинал — по жеребьёвке, дальше — победители
    // прошлого этапа по порядку пар
    function pairsOf(cup, stage) {
        if (stage === 0) {
            const h = cup.heroes;
            return [[h[0], h[1]], [h[2], h[3]], [h[4], h[5]], [h[6], h[7]]];
        }
        const ws = (cup.rounds[stage - 1] || []).map((r) => r.w);
        const out = [];
        for (let i = 0; i + 1 < ws.length; i += 2) out.push([ws[i], ws[i + 1]]);
        return out;
    }
    const inStage = (cup, h) => cup.stage < 3 && pairsOf(cup, cup.stage).some((p) => p.includes(h));
    // проиграл ли герой в уже сыгранном этапе
    const lostIn = (cup, h) => cup.rounds.some((rs) => rs.some((r) => (r.a === h || r.b === h) && r.w !== h));

    // Старт этапа (ставка сделана): очередь боёв — сначала скрытые пары,
    // последним — бой фаворита (фаворит снизу экрана; кто ходит первым —
    // жребий, как кресла в лиге). Сцена «Арена» берёт пару из G.watch
    function startStage(ctx, o, fav) {
        const G = ctx.G, st = G.dungeon, cup = o.cup;
        cup.news = null;
        const queue = [];
        pairsOf(cup, cup.stage).forEach((pr, k) => {
            const show = pr.includes(fav);
            const a = show ? fav : pr[0];
            const b = pr[0] === a ? pr[1] : pr[0];
            const first = Math.random() < 0.5;
            queue.push({ k, a, b, show, p: first ? a : b, e: first ? b : a });
        });
        queue.sort((x, y) => (x.show ? 1 : 0) - (y.show ? 1 : 0));
        G.watch = { elem: st.elem, obj: st.objects.indexOf(o), stage: cup.stage,
            fav, queue, i: 0, results: [] };
        o.cool = true;
        if (G.saveRun) G.saveRun();
        ctx.scenes.go("arena");
    }
    // итог боя очереди (arenaWatch.watchFinish)
    function battleDone(G, res) {
        const w = G.watch;
        if (!w) return;
        w.results.push({ ...res, k: w.queue[w.i].k });
    }
    // этап сыгран: результаты в сетку, ставка рассчитана, награда выдана;
    // окно «Бои» откроется само по возвращении в город
    let pending = null;
    function stageDone(G) {
        const w = G.watch;
        G.watch = null;
        const st = G.dungeon;
        const o = st && st.objects && st.objects[w.obj];
        if (!o || !o.cup) return;
        const cup = o.cup;
        cup.rounds[w.stage] = w.results.slice().sort((x, y) => x.k - y.k)
            .map((r) => ({ a: r.a, b: r.b, w: r.w, hpA: r.hpA, hpB: r.hpB,
                turns: r.turns, why: r.why }));
        const won = cup.rounds[w.stage].some((r) => r.w === w.fav);
        cup.bets[w.stage] = w.fav;
        cup.won[w.stage] = won;
        cup.stage = w.stage + 1;
        cup.news = { stage: w.stage, fav: w.fav, won, reward: null };
        if (won) {
            if (w.stage === 0) {
                G.gold += GOLD;
                cup.news.reward = { gold: GOLD };
            } else if (w.stage === 1) {
                G.resources[st.elem] = (G.resources[st.elem] || 0) + RES;
                cup.news.reward = { res: RES, elem: st.elem };
            } else {
                cup.prize = { options: combosOf(st.elem), picked: null, cards: null };
                cup.news.reward = { booster: true };
            }
        }
        pending = w.obj;
        if (G.saveRun) G.saveRun();
    }
    // город при входе: открыть окно «Бои» после этапа (номер объекта)
    function takePending() { const p = pending; pending = null; return p; }

    // ── окно «Бои» ──────────────────────────────────────────────────────
    let cur = null; // { api } — тест-хуки открытого окна
    function build(env, o) {
        const ctx = env.ctx, G = ctx.G, uiTex = ctx.uiTex;
        const UI = globalThis.GAME_UI;
        const { T, button, fit } = UI;
        const elem = G.dungeon.elem || "strength";
        const root = new PIXI.Container();
        root.eventMode = "static";
        const dim = new PIXI.Graphics();
        dim.rect(-3000, -2000, 7920, 5080);
        dim.fill({ color: 0x000000, alpha: 0.55 });
        root.addChild(dim);
        let body = null; // содержимое панели — пересобирается по состоянию
        let focus = null; // выбранный в сетке герой
        let deckView = null; // открытая колода участника
        const refs = { leaveBtn: null, cup: null };

        const leave = () => { o.cool = true; closeDeck(); env.closeModal(); };
        function addText(c, text, size, color, x, y, ax = 0.5, ay = 0.5, opts = {}) {
            const tx = T(text, size, color, opts);
            tx.anchor.set(ax, ay);
            tx.position.set(x, y);
            tx.eventMode = "none";
            c.addChild(tx);
            return tx;
        }
        function frame(c) {
            const win = new PIXI.Sprite(uiTex("settings/panel7.png"));
            win.anchor.set(0.5);
            win.position.set(960, TOP + 478);
            win.eventMode = "static"; // клик по панели не закрывает окно
            c.addChild(win);
            const plaque = new PIXI.Sprite(uiTex("settings/panel8.png"));
            plaque.anchor.set(0.5);
            plaque.position.set(960, TOP + 6);
            plaque.eventMode = "none";
            c.addChild(plaque);
            const title = addText(c, t("cup.title"), 32, 0xf0c96a, 960, TOP + 6,
                0.5, 0.5, { stroke: { color: 0x241505, width: 5.5 } });
            fit(title, 430);
        }
        const leaveButton = (c) => {
            const lv = button(ctx, { tex: "button_menu.png", label: t("shop.leave"),
                x: 960, y: 1040, scale: 0.8, onTap: leave });
            c.addChild(lv);
            refs.leaveBtn = lv;
            return lv;
        };

        // ── вступление: правила, награды, цена ─────────────────────────
        function buildIntro(c) {
            addText(c, t("cup.arenaOf", { elem: t("elem." + elem) }), 34, 0xffe2a8,
                960, TOP + 110, 0.5, 0.5, { stroke: { color: 0x1c1207, width: 6 } });
            addText(c, t("cup.rules"), 25, 0xd8c79d, 960, TOP + 160, 0.5, 0,
                { wordWrap: true, wordWrapWidth: 1000, align: "center", lineHeight: 34 });
            // награды этапов — иконка и подпись
            const rows = [
                { icon: "icon_gold.png", k: 0.62, text: t("cup.prize0", { n: GOLD }) },
                { icon: `resources/res_${elem}.png`, k: 0.62,
                    text: t("cup.prize1", { n: RES, res: t("res." + elem) }) },
                { icon: `resources/buster_${combosOf(elem)[0]}.png`, k: 0.16,
                    text: t("cup.prize2") },
            ];
            rows.forEach((r, i) => {
                const y = TOP + 400 + i * 92;
                addText(c, t("cup.stage" + i), 26, 0xf0c96a, 640, y, 1, 0.5);
                const ic = new PIXI.Sprite(uiTex(r.icon));
                ic.anchor.set(0.5);
                ic.scale.set(r.k);
                ic.position.set(720, y);
                ic.eventMode = "none";
                c.addChild(ic);
                const tx = addText(c, r.text, 26, 0xf3e6c2, 790, y, 0, 0.5);
                fit(tx, 640);
            });
            const enough = G.gold >= PRICE;
            addText(c, t("cup.price", { n: PRICE, gold: G.gold }), 28,
                enough ? 0xffe2a8 : 0xff8f6e, 960, TOP + 720, 0.5, 0.5,
                { stroke: { color: 0x1c1207, width: 5 } });
            const join = button(ctx, { tex: "button_menu.png", label: t("cup.join"),
                x: 960, y: TOP + 830, scale: 1,
                onTap: () => {
                    if (G.gold < PRICE) { env.showToast(t("cup.noGold")); return; }
                    G.gold -= PRICE;
                    o.cup = fresh();
                    if (G.saveRun) G.saveRun();
                    rebuild();
                } });
            join.alpha = enough ? 1 : 0.5;
            c.addChild(join);
            refs.cup = { join };
            leaveButton(c);
        }

        // ── сетка турнира ──────────────────────────────────────────────
        // слот героя: карта (известен) или пустая ниша «?»; выбывшие —
        // тусклые; участники текущего этапа — кликабельны (выбор фаворита)
        const cardNodes = [];
        let bracketZoom = null; // ховер-зум карт героев сетки (W257)
        function slot(c, h, x, y, opts = {}) {
            const n = new PIXI.Container();
            n.position.set(x, y);
            c.addChild(n);
            if (!h) {
                const g = new PIXI.Graphics();
                g.roundRect(-CW / 2, -CH / 2, CW, CH, 10);
                g.fill({ color: 0x120d09, alpha: 0.55 });
                g.stroke({ width: 2, color: LINE });
                n.addChild(g);
                addText(n, "?", 44, 0x7a5c34, 0, 0);
                return n;
            }
            const sp = new PIXI.Sprite(uiTex(`heroes/${D().HEROES[h].img}.png`));
            sp.anchor.set(0.5);
            sp.scale.set(CS);
            sp.eventMode = "none";
            if (opts.lost) { sp.alpha = 0.42; sp.tint = 0x8a8a8a; }
            n.addChild(sp);
            const ring = new PIXI.Graphics();
            ring.roundRect(-CW / 2 - 5, -CH / 2 - 5, CW + 10, CH + 10, 12);
            ring.stroke({ width: 5, color: opts.champ ? 0xffd75a : 0xf0c96a });
            ring.visible = !!(opts.champ || focus === h);
            n.addChild(ring);
            if (opts.mark) addText(n, opts.mark, 34, opts.markColor || 0xffd75a,
                CW / 2 - 6, -CH / 2 + 6, 0.5, 0.5, { stroke: { color: 0x1c1207, width: 6 } });
            n.eventMode = "static";
            n.cursor = "pointer";
            n.hitArea = new PIXI.Rectangle(-CW / 2, -CH / 2, CW, CH);
            n.on("pointertap", () => {
                if (ctx.sfx) ctx.sfx();
                focus = h;
                rebuild();
            });
            UI.addGlow(ctx, n, sp);
            // W257 (юзер): наведение — копия карты растёт до натурального
            // размера спрайта (230×338) поверх сетки; слот на время прячется
            if (bracketZoom) {
                const img = D().HEROES[h].img;
                n.on("pointerover", () => bracketZoom.show(img, x, y, n, CS));
                n.on("pointerout", () => bracketZoom.hide());
            }
            cardNodes.push({ h, node: n, x, y });
            return n;
        }
        // линии сетки: пара (y1, y2) колонки x → слот следующей колонки (nx, ny)
        function joiner(g, x, y1, y2, nx, ny, dir, win1, win2) {
            const ex = x + dir * CW / 2, mx = ex + dir * 34, tx = nx - dir * CW / 2;
            const seg = (ax, ay, bx, by, on) => {
                g.moveTo(ax, ay); g.lineTo(bx, by);
                g.stroke({ width: on ? 5 : 3, color: on ? LINE_WIN : LINE });
            };
            seg(ex, y1, mx, y1, win1);
            seg(ex, y2, mx, y2, win2);
            seg(mx, y1, mx, ny, win1);
            seg(mx, y2, mx, ny, win2);
            seg(mx, ny, tx, ny, win1 || win2);
        }
        function buildBracket(c) {
            const cup = o.cup;
            cardNodes.length = 0;
            bracketZoom = UI.heroZoomer(ctx, { host: c, from: CS, to: 1 });
            const done = cup.stage >= 3;
            // подзаголовок: этап и подсказка; итог прошлого этапа
            const sub = done ? t("cup.doneSub")
                : t("cup.stageSub", { n: cup.stage + 1, stage: t("cup.stage" + cup.stage) });
            addText(c, sub, 28, 0xd8c79d, 960, TOP + 74, 0.5, 0.5);
            if (cup.news) {
                const nw = cup.news;
                let line = t(nw.won ? "cup.newsWon" : "cup.newsLost",
                    { name: UI.heroTitle(nw.fav), stage: t("cup.stage" + nw.stage) });
                if (nw.reward && nw.reward.gold) line += " " + t("cup.gotGold", { n: nw.reward.gold });
                if (nw.reward && nw.reward.res) line += " " + t("cup.gotRes", { n: nw.reward.res, res: t("res." + nw.reward.elem) });
                const nt = addText(c, line, 25, nw.won ? 0xb9f0a0 : 0xff8f6e, 960, TOP + 110, 0.5, 0.5,
                    { stroke: { color: 0x1c1207, width: 5 } });
                fit(nt, 1150);
            }
            const lines = new PIXI.Graphics();
            lines.eventMode = "none";
            c.addChild(lines);
            const r0 = cup.rounds[0], r1 = cup.rounds[1], r2 = cup.rounds[2];
            const w0 = (k) => r0[k] && r0[k].w, w1 = (k) => r1[k] && r1[k].w;
            const champ = r2[0] && r2[0].w;
            // левая и правая половины сетки: пары четвертьфинала 0–1 | 2–3
            for (const side of [0, 1]) {
                const dir = side ? -1 : 1;
                const qx = COL[side ? 5 : 0], sx = COL[side ? 4 : 1], fx = COL[side ? 3 : 2];
                for (const pi of [0, 1]) {
                    const k = side * 2 + pi;
                    const ya = QY[pi * 2], yb = QY[pi * 2 + 1];
                    const ha = cup.heroes[k * 2], hb = cup.heroes[k * 2 + 1];
                    joiner(lines, qx, ya, yb, sx, SY[pi], dir, w0(k) === ha, w0(k) === hb);
                }
                joiner(lines, sx, SY[0], SY[1], fx, FY, dir,
                    !!w1(side) && w1(side) === w0(side * 2),
                    !!w1(side) && w1(side) === w0(side * 2 + 1));
            }
            // финал: черта между финалистами и кубок-надпись над ней
            lines.moveTo(COL[2] + CW / 2, FY);
            lines.lineTo(COL[3] - CW / 2, FY);
            lines.stroke({ width: champ ? 5 : 3, color: champ ? LINE_WIN : LINE });
            addText(c, t("cup.final"), 30, 0xf0c96a, 960, FY - 34, 0.5, 0.5,
                { stroke: { color: 0x1c1207, width: 6 } });
            // между финалистами ~233 px — перенос строк, а не наезд на карты
            if (champ) addText(c, t("cup.champ", { name: UI.heroTitle(champ) }), 26, 0xffd75a,
                960, FY + 16, 0.5, 0, { stroke: { color: 0x1c1207, width: 5 },
                    wordWrap: true, wordWrapWidth: 210, align: "center", lineHeight: 30 });
            // слоты: метка ставок прошлых этапов — ★ (фаворит выиграл) / ✕
            const betMark = (h, stage) => (cup.bets[stage] === h
                ? { mark: cup.won[stage] ? "★" : "✕",
                    markColor: cup.won[stage] ? 0xffd75a : 0xff6e5e } : {});
            const slotOf = (h, x, y, stage) => slot(c, h, x, y, {
                lost: h && lostIn(cup, h) && !(cup.stage === stage && inStage(cup, h)),
                champ: !!champ && h === champ, ...(h ? betMark(h, stage) : {}) });
            cup.heroes.forEach((h, i) => {
                const k = i >> 1, side = k >> 1, pi = k & 1;
                slotOf(h, COL[side ? 5 : 0], QY[pi * 2 + (i & 1)], 0);
            });
            for (const side of [0, 1]) {
                slotOf(w0(side * 2) || null, COL[side ? 4 : 1], SY[0], 1);
                slotOf(w0(side * 2 + 1) || null, COL[side ? 4 : 1], SY[1], 1);
                slotOf(w1(side) || null, COL[side ? 3 : 2], FY, 2);
            }
            // нижняя строка: выбранный герой, его способность, награда
            // этапа; «Колода», «На бой!»
            if (!focus) {
                addText(c, t(done ? "cup.pickView" : "cup.pickFav"), 26, 0xbfae87,
                    420, TOP + 836, 0, 0.5);
            } else {
                const hd = D().HEROES[focus];
                // W360 (юзер, скриншот): длинная способность вылезала на
                // нижнюю рамку панели (fit сжимает только ширину). Подняли
                // блок и вписываем и по ширине, и по высоте до рамки.
                const nm = addText(c, UI.heroTitle(focus), 30, 0xf0c96a, 420, TOP + 792, 0, 0.5,
                    { stroke: { color: 0x1c1207, width: 5 } });
                fit(nm, 640);
                const AB_X = 420, AB_W = 640, AB_MAX_H = 94;
                const ab = addText(c, t("hero." + focus + ".ability"), 19, 0xd8c79d,
                    AB_X, TOP + 820, 0, 0, { wordWrap: true, wordWrapWidth: AB_W, lineHeight: 23 });
                if (ab.height > AB_MAX_H) {
                    const k = AB_MAX_H / ab.height;
                    ab.style.fontSize = Math.max(13, Math.floor(19 * k));
                    ab.style.lineHeight = Math.max(15, Math.round(23 * k));
                    while (ab.height > AB_MAX_H && ab.style.fontSize > 12) {
                        ab.style.fontSize -= 1;
                        ab.style.lineHeight = Math.max(14, Math.round(ab.style.fontSize * 1.2));
                    }
                }
                fit(ab, AB_W, 12);
                void hd;
            }
            if (!done) {
                const rw = [t("cup.prize0", { n: GOLD }),
                    t("cup.prize1", { n: RES, res: t("res." + elem) }), t("cup.prize2")][cup.stage];
                const rt = addText(c, t("cup.stagePrize", { prize: rw }), 22, 0xb9d8ff,
                    1460, TOP + 790, 1, 0.5);
                fit(rt, 560);
            }
            const deckBtn = button(ctx, { tex: "button_menu.png", label: t("cup.deck"),
                x: 1180, y: TOP + 870, scale: 0.72,
                onTap: () => { if (focus) openDeck(focus); } });
            deckBtn.alpha = focus ? 1 : 0.45;
            c.addChild(deckBtn);
            let fight = null;
            if (!done) {
                const can = !!focus && inStage(cup, focus);
                fight = button(ctx, { tex: "button_menu.png", label: t("cup.fight"),
                    x: 1395, y: TOP + 870, scale: 0.72,
                    onTap: () => {
                        if (!focus || !inStage(cup, focus)) { env.showToast(t("cup.pickFav")); return; }
                        const fav = focus;
                        closeDeck();
                        env.closeModal();
                        startStage(ctx, o, fav);
                    } });
                fight.alpha = can ? 1 : 0.45;
                c.addChild(fight);
            }
            refs.cup = { deckBtn, fight };
            leaveButton(c);
        }

        // ── награда финала: выбор двухцветного бустера ─────────────────
        function buildPrize(c) {
            const cup = o.cup;
            addText(c, t("cup.prizeHead"), 34, 0xffe2a8, 960, TOP + 120, 0.5, 0.5,
                { stroke: { color: 0x1c1207, width: 6 } });
            addText(c, t("cup.prizePick"), 26, 0xd8c79d, 960, TOP + 175, 0.5, 0.5);
            const opts = cup.prize.options;
            const picks = [];
            opts.forEach((code, i) => {
                const x = 960 + (i - (opts.length - 1) / 2) * 470, y = TOP + 470;
                const n = new PIXI.Container();
                n.position.set(x, y);
                n.eventMode = "static";
                n.cursor = "pointer";
                const sp = new PIXI.Sprite(uiTex(`resources/buster_${code}.png`));
                sp.anchor.set(0.5);
                sp.scale.set(0.8); // 500×300 → 400×240
                n.addChild(sp);
                UI.addGlow(ctx, n, sp);
                n.hitArea = new PIXI.Rectangle(-200, -120, 400, 240);
                addText(n, t("cup.combo." + code), 28, 0xf0c96a, 0, 170, 0.5, 0.5,
                    { stroke: { color: 0x1c1207, width: 5 } });
                n.on("pointertap", () => { if (ctx.sfx) ctx.sfx(); openPrize(code); });
                c.addChild(n);
                picks.push({ code, node: n });
            });
            refs.cup = { picks };
        }
        // вскрытие: карты сразу в коллекцию, анимация кузницы (общая —
        // GAME_CITY.boosterOpenAnim), затем окно добычи → назад к сетке
        function openPrize(code) {
            const cup = o.cup;
            if (!cup.prize || cup.prize.picked) return;
            const cards = D().boosterCards(code);
            for (const id of cards) G.collection[id] = (G.collection[id] || 0) + 1;
            cup.prize.picked = code;
            cup.prize.cards = cards.slice();
            G.persistMeta();
            if (G.saveRun) G.saveRun();
            if (ctx.sfx) ctx.sfx("coins");
            const CITY = globalThis.GAME_CITY;
            const top = 210;
            const anim = CITY.boosterOpenAnim(ctx, { tex: `resources/buster_${code}.png`,
                cards, top, head: t("cup.prizeOpened"), onEnd: () => {
                    const fr = CITY.boosterLootWin(ctx, { cards, top, head: t("cup.prizeOpened"),
                        label: t("cup.take"), onLeave: () => {
                            cup.prize = null;
                            if (G.saveRun) G.saveRun();
                            // окно «Бои» заново (прежнее снесла replaceWin)
                            const w = build(env, o);
                            env.replaceWin(w.node, w.refs);
                        } });
                    env.replaceWin(fr.node, { leaveBtn: fr.leaveBtn, loot: fr.loot, cup: { opened: code } });
                } });
            env.replaceWin(anim, { leaveBtn: null, cup: { opening: code } });
        }

        // ── колода участника: панель deckTip по центру, клик — закрыть ──
        function openDeck(h) {
            closeDeck();
            const hd = D().HEROES[h];
            const deck = deckOf(h);
            const ov = new PIXI.Container();
            ov.eventMode = "static";
            const dm = new PIXI.Graphics();
            dm.rect(-3000, -2000, 7920, 5080);
            dm.fill({ color: 0x000000, alpha: 0.5 });
            dm.eventMode = "static";
            dm.on("pointertap", () => closeDeck());
            ov.addChild(dm);
            const tip = UI.deckTip(ctx, { title: UI.heroTitle(h),
                base: t("cup.hp", { n: HP }), deck, heroImg: hd && hd.img });
            ov.addChild(tip.node);
            tip.place(960, 540 + tip.h / 2 + 27);
            const cl = button(ctx, { tex: "button_menu.png", label: t("cup.close"),
                x: 960, y: Math.min(1040, tip.node.y + tip.h + 50), scale: 0.72,
                onTap: () => closeDeck() });
            ov.addChild(cl);
            root.addChild(ov);
            deckView = { h, ov, tip, deck };
        }
        function closeDeck() {
            if (!deckView) return;
            deckView.tip.destroy();
            if (!deckView.ov.destroyed) deckView.ov.destroy({ children: true });
            deckView = null;
        }

        function rebuild() {
            closeDeck();
            if (body) body.destroy({ children: true });
            body = new PIXI.Container();
            body.eventMode = "static";
            root.addChild(body);
            frame(body);
            if (!o.cup) buildIntro(body);
            else if (o.cup.prize && !o.cup.prize.picked) buildPrize(body);
            else buildBracket(body);
            if (env.setRefs) env.setRefs(refs);
        }
        rebuild();
        cur = { o, api: {
            state: () => ({ paid: !!o.cup, stage: o.cup ? o.cup.stage : -1,
                heroes: o.cup ? o.cup.heroes.slice() : [], focus,
                prize: o.cup && o.cup.prize ? { ...o.cup.prize } : null,
                news: o.cup && o.cup.news ? { ...o.cup.news } : null,
                rounds: o.cup ? JSON.parse(JSON.stringify(o.cup.rounds)) : null,
                deck: deckView ? { h: deckView.h, n: deckView.deck.length } : null,
                cards: cardNodes.map((c) => ({ h: c.h, x: c.x, y: c.y })),
                // W257: зумы карт героев — сетки и окна колоды
                zoom: bracketZoom ? bracketZoom.state() : null,
                deckZoom: deckView ? deckView.tip.heroZoom.state() : null }),
            // W257 (пробы): наведение на карту героя сетки / окна колоды
            hoverCard: (i, on = true) => {
                const cn = cardNodes[i];
                if (cn) cn.node.emit(on ? "pointerover" : "pointerout");
                return !!cn;
            },
            hoverDeckHero: (on = true) => {
                const hh = deckView && deckView.tip.heroNode;
                if (hh) hh.emit(on ? "pointerover" : "pointerout");
                return !!hh;
            },
            // центры по высоте числа «N×» и имени карты в строках колоды
            deckRows: () => (deckView ? deckView.tip.rows.slice(0, 8).map((r) => {
                const a = r.node.children[0].getBounds(), b = r.node.children[1].getBounds();
                return { cy: +(a.y + a.height / 2).toFixed(1), ny: +(b.y + b.height / 2).toFixed(1) };
            }) : null),
            focus: (h) => { focus = h; rebuild(); },
            deck: (h) => openDeck(h || focus),
            closeDeck: () => closeDeck(),
            join: () => refs.cup && refs.cup.join && refs.cup.join.emit("pointertap"),
            fight: () => refs.cup && refs.cup.fight && refs.cup.fight.emit("pointertap"),
            pick: (i) => refs.cup && refs.cup.picks && refs.cup.picks[i]
                && refs.cup.picks[i].node.emit("pointertap"),
            leave,
        } };
        return { node: root, refs };
    }

    globalThis.GAME_CUP = {
        PRICE, HP, GOLD, RES,
        pool, deckOf, prepEncounter, combosOf, fresh, pairsOf,
        startStage, battleDone, stageDone, takePending, build,
        current: () => cur,
    };
})();
