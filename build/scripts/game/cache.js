// ТАЙНИК ДРЕВНИХ — окно жертвы карт и выпадения артефакта (W264, юзер)
// → globalThis.GAME_CACHE.
// Тайник стоит в каждой зоне стихии (worldGen.js 8h2, map.caches). Подход
// героя (world.js cacheTick) открывает окно: печать тайника снимает жертва
// трёх ЛЮБЫХ карт коллекции — свободных копий, не вложенных в колоду (как
// сдача коллекционеру W86 и продажа в магазине): клик по карте сетки кладёт
// копию в ячейку жертвы, клик по ячейке возвращает её. «Открыть тайник» —
// карты уходят из коллекции навсегда, выпадает случайный артефакт из
// ОСТАТКА списка GAME_EQUIP.CACHE_LOOT (найденное вычеркнуто — факт
// G.world.caches["gx:gy"] = id, сейв worldCaches); артефакт — в свою
// пустую ячейку куклы (надет сразу), занята — в сумку (GAME_EQUIP.place).
// Окно показывает находку, «Забрать» закрывает. «Уйти»/✕/Escape — без
// жертвы (вернуться можно). Модально поверх мира (ctx.questModal).
// Арт — Flow (for_work/cache): images/ui/cache/{window,slot,seal}.png,
// иконки артефактов — images/items/art_*.png.
(function () {
    const NEED = 3; // карт в жертву (спека юзера)
    // ── Геометрия (дизайн 1920×1080). Арт окна — 2K-вырезка Flow CAW1
    // (2596×1372 → 1700×898, build.py), показ 1:1; точки — px окна. Замер
    // арта: плашка заголовка x 712..988, y 5..82; доска y 42..892; ниша —
    // каменная арка, внутри x 150..515, круг рун на стене — центр (325, 440),
    // r ≈ 150; верх алтаря y ≈ 700; правая панель x 645..1642, y 106..833 ──
    const WIN = { w: 1700 }; // высота и позиция — по пропорции арта
    // ниша: печать (потом — находка) в круге рун над алтарём
    const NICHE = { x: 328, sealY: 440, sealS: 240 };
    const PANEL = { x0: 645, x1: 1642, y0: 106, y1: 833 }; // правая панель
    const TITLE = { x: 850, y: 43, w: 230 }; // плашка заголовка
    const CLOSE = { x: 1652, y: 80 }; // ✕ — на правом верхнем углу доски
    // ячейки жертвы — арт slot.png (264×347, проём x 42..224, y 46..302):
    // показ шириной SLOT.w; карта cardFace в проёме — масштаб CARD_IN
    const SLOT = { y: 264, w: 150, step: 172, x0: 752 };
    const CARD_IN = 0.295;
    // кнопки «Открыть тайник» / «Уйти» — правее ячеек, подсказка — под ними
    const BTN = { x: 1400, y1: 222, y2: 300, hintY: 342 };
    // строка над сеткой: «Карты коллекции…» слева, «Может выпасть» и
    // иконки остатка списка справа; сетка свободных карт (скролл-панель)
    const ROW = { y: 420, lootS: 44, lootStep: 50 };
    const GRID = { y: 448, s: 0.3, stepX: 128, stepY: 190, top: 76 };
    // цвет ореола печати/находки — по стихии тайника
    const GLOW = {
        strength: 0xff5a4a, growth: 0xa6ff3a, wisdom: 0x7fd8ff,
        decay: 0x7dff6a, honor: 0xffd23a, time: 0xc070ff,
    };
    const ELEM_ORDER = ["strength", "growth", "wisdom", "decay", "honor", "time"];

    const key = (h) => h.gx + ":" + h.gy;
    const opened = (G, h) => !!(G.world && G.world.caches && G.world.caches[key(h)]);
    // остаток списка выпадения: найденное в любом тайнике вычеркнуто
    function remaining(G) {
        const got = new Set(Object.values((G.world && G.world.caches) || {}));
        return globalThis.GAME_EQUIP.CACHE_LOOT.filter((id) => !got.has(id));
    }
    const inDeck = (G, id) => G.deck.reduce((n, c) => n + (c === id ? 1 : 0), 0);
    // свободные копии карты: коллекция минус колода (W86)
    const freeOf = (G, id) => Math.max(0, (G.collection[id] || 0) - inDeck(G, id));
    function freeTotal(G) {
        const { CARDS } = globalThis.GAME_DATA;
        let n = 0;
        for (const id in G.collection) if (CARDS[id]) n += freeOf(G, id);
        return n;
    }
    // находку есть куда положить: свободна ячейка сумки или пусты ячейки
    // куклы всех оставшихся артефактов
    function placeable(G) {
        const eq = G.equip, EQ = globalThis.GAME_EQUIP;
        if (!eq) return false;
        if (eq.bag.indexOf(null) >= 0) return true;
        return remaining(G).every((id) => !eq.slots[EQ.ITEMS[id].slot]);
    }
    // почему открыть нельзя: ключ loc (+ vars) или null
    function why(G, chosenN) {
        if (!remaining(G).length) return { k: "cache.noLoot" };
        if (freeTotal(G) + chosenN < NEED) return { k: "cache.noCards", v: { n: NEED } };
        if (!placeable(G)) return { k: "cache.bagFull" };
        if (chosenN < NEED) return { k: "cache.pickMore", v: { n: NEED - chosenN } };
        return null;
    }
    // открыть: жертва карт и выпадение. true → { id, where } или ключ отказа
    function open(ctx, h, chosen) {
        const G = ctx.G, EQ = globalThis.GAME_EQUIP;
        if (opened(G, h)) return "world.cache.used";
        const w = why(G, chosen.length);
        if (w) return w.k;
        // каждая карта жертвы — свободная копия (повторы — по числу копий)
        const need = {};
        for (const id of chosen) need[id] = (need[id] || 0) + 1;
        for (const id in need) if (freeOf(G, id) < need[id]) return "cache.noCards";
        const rem = remaining(G);
        const id = rem[(Math.random() * rem.length) | 0];
        const where = EQ.place(G.equip, id);
        if (!where) return "cache.bagFull";
        for (const c of chosen) G.collection[c] = Math.max(0, (G.collection[c] || 0) - 1);
        if (!G.world.caches) G.world.caches = {};
        G.world.caches[key(h)] = id;
        if (G.persistMeta) G.persistMeta(); // коллекция — модульное хранилище
        if (G.saveRun) G.saveRun(); // находка и снаряжение — сразу на диск
        return { id, where };
    }

    // мягкий круглый ореол (белый, тонируется) — один холст на игру
    let glowTex = null;
    function haloTex() {
        if (glowTex) return glowTex;
        const cv = document.createElement("canvas");
        cv.width = cv.height = 128;
        const g = cv.getContext("2d");
        const gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
        gr.addColorStop(0, "rgba(255,255,255,0.85)");
        gr.addColorStop(0.4, "rgba(255,255,255,0.32)");
        gr.addColorStop(1, "rgba(255,255,255,0)");
        g.fillStyle = gr;
        g.fillRect(0, 0, 128, 128);
        glowTex = PIXI.Texture.from(cv);
        return glowTex;
    }

    // ── Окно. opts: onOpen(h, res) — тайник вскрыт (окно ещё открыто,
    // показывает находку), onClose(h, res|null) — окно закрыто ─────────
    function build(ctx, h, opts = {}) {
        const { T, fit, button, cardFace, scrollPane, cardZoomer } = globalThis.GAME_UI;
        const t = (k, v) => globalThis.GAME_LOC.t(k, v);
        const G = ctx.G, EQ = globalThis.GAME_EQUIP;
        const { CARDS } = globalThis.GAME_DATA;
        const chosen = []; // id карт в ячейках жертвы (по порядку ячеек)
        let dead = false, hint = "", found = null, anim = null;

        const node = new PIXI.Container();
        node.eventMode = "static"; // глотает клики — мир под окном молчит
        const dim = new PIXI.Graphics();
        dim.rect(-3000, -2000, 7920, 5080);
        dim.fill({ color: 0x000000, alpha: 0.62 });
        dim.eventMode = "static";
        node.addChild(dim);
        const artTex = ctx.uiTex("cache/window.png");
        const WH = Math.round(WIN.w * artTex.height / artTex.width);
        const win = new PIXI.Container();
        win.position.set((1920 - WIN.w) / 2, Math.round((1080 - WH) / 2));
        node.addChild(win);
        const art = new PIXI.Sprite(artTex);
        art.width = WIN.w;
        art.height = WH;
        art.eventMode = "static";
        win.addChild(art);
        const txt = (s, size, fill, extra) => {
            const o = T(s, size, fill, { stroke: { color: 0x1c1207, width: Math.max(3, size / 6) }, ...extra });
            o.eventMode = "none";
            return o;
        };
        const title = txt(t("cache.title"), 40, 0xf0c96a, { stroke: { color: 0x241505, width: 7 } });
        title.anchor.set(0.5);
        title.position.set(TITLE.x, TITLE.y);
        fit(title, TITLE.w, 20);
        win.addChild(title);
        // ✕ — с жёлтым свечением при наведении (правило UI W22)
        const closeBtn = new PIXI.Container();
        closeBtn.position.set(CLOSE.x, CLOSE.y);
        closeBtn.eventMode = "static";
        const closeSp = new PIXI.Sprite(ctx.uiTex("btn_close.png"));
        closeSp.anchor.set(0.5);
        closeBtn.addChild(closeSp);
        globalThis.GAME_UI.addGlow(ctx, closeBtn, closeSp);
        closeBtn.on("pointertap", () => leave());
        win.addChild(closeBtn);
        // ховер-зум карт (правило UI): копия в слое окна, координаты экрана
        const zoomer = cardZoomer(ctx, { host: node, yMin: 300, yMax: 780 });
        const toScreen = (x, y) => ({ x: win.x + x, y: win.y + y });

        // ── ниша: печать в круге рун над алтарём (потом — находка) ──
        const glowC = GLOW[h.elem] || 0xffe2a0;
        const halo = new PIXI.Sprite(haloTex());
        halo.anchor.set(0.5);
        halo.tint = glowC;
        halo.blendMode = "add";
        halo.position.set(NICHE.x, NICHE.sealY);
        halo.width = halo.height = NICHE.sealS * 1.8;
        halo.eventMode = "none";
        win.addChild(halo);
        const seal = new PIXI.Sprite(ctx.uiTex("cache/seal.png"));
        seal.anchor.set(0.5);
        const sealK = NICHE.sealS / Math.max(seal.texture.width, seal.texture.height);
        seal.scale.set(sealK);
        seal.position.set(NICHE.x, NICHE.sealY);
        seal.eventMode = "none";
        win.addChild(seal);
        const prize = new PIXI.Sprite(PIXI.Texture.EMPTY);
        prize.anchor.set(0.5);
        prize.position.set(NICHE.x, NICHE.sealY);
        prize.visible = false;
        prize.eventMode = "none";
        win.addChild(prize);

        // ── правая панель: жертва (ячейки, кнопки, сетка коллекции) ──
        const pcx = (PANEL.x0 + PANEL.x1) / 2, pw = PANEL.x1 - PANEL.x0;
        const pick = new PIXI.Container();
        pick.eventMode = "passive";
        win.addChild(pick);
        const intro = txt(t("cache.intro", { n: NEED }), 24, 0xf3e6c2,
            { wordWrap: true, wordWrapWidth: pw - 70, breakWords: true, lineHeight: 31, align: "center" });
        intro.anchor.set(0.5, 0);
        intro.position.set(pcx, PANEL.y0 + 22);
        pick.addChild(intro);
        const slots = [];
        for (let i = 0; i < NEED; i++) {
            const c = new PIXI.Container();
            c.position.set(SLOT.x0 + i * SLOT.step, SLOT.y);
            c.eventMode = "static";
            const fr = new PIXI.Sprite(ctx.uiTex("cache/slot.png"));
            fr.anchor.set(0.5);
            fr.scale.set(SLOT.w / fr.texture.width);
            c.addChild(fr);
            c.hitArea = new PIXI.Rectangle(-SLOT.w / 2, -fr.height / 2, SLOT.w, fr.height);
            c.on("pointertap", () => unchoose(i));
            c.on("pointerover", () => {
                if (chosen[i] && c.card) {
                    const p = toScreen(c.x, c.y);
                    zoomer.show(chosen[i], p.x, p.y, c.card, CARD_IN);
                }
            });
            c.on("pointerout", () => zoomer.hide(false));
            pick.addChild(c);
            slots.push(c);
        }
        const openBtn = button(ctx, { tex: "button_menu.png", label: t("cache.open"),
            x: BTN.x, y: BTN.y1, scale: 0.85, fontSize: 38, onTap: () => doOpen() });
        const leaveBtn = button(ctx, { tex: "button_menu.png", label: t("cache.leave"),
            x: BTN.x, y: BTN.y2, scale: 0.85, fontSize: 38, onTap: () => leave() });
        pick.addChild(openBtn, leaveBtn);
        const hintT = txt("", 21, 0xef9f8c, { wordWrap: true, wordWrapWidth: 330,
            breakWords: true, lineHeight: 26, align: "center" });
        hintT.anchor.set(0.5, 0);
        hintT.position.set(BTN.x, BTN.hintY);
        pick.addChild(hintT);
        const gridT = txt(t("cache.grid"), 22, 0xd8c79d);
        gridT.anchor.set(0, 0.5);
        gridT.position.set(PANEL.x0 + 36, ROW.y);
        pick.addChild(gridT);
        // «Может выпасть»: иконки остатка списка в ячейках сумки (справа)
        const lootT = txt(t("cache.loot"), 22, 0xd8c79d);
        lootT.anchor.set(1, 0.5);
        pick.addChild(lootT);
        const lootBox = new PIXI.Container();
        lootBox.eventMode = "none";
        pick.addChild(lootBox);
        function renderLoot() {
            lootBox.removeChildren().forEach((c) => c.destroy({ children: true }));
            const rem = remaining(G);
            const s = ROW.lootS, x1 = PANEL.x1 - 40 - s / 2;
            rem.forEach((id, i) => {
                const cx = x1 - (rem.length - 1 - i) * ROW.lootStep;
                const cell = new PIXI.Sprite(ctx.uiTex("equip/cell.png"));
                cell.anchor.set(0.5);
                cell.width = cell.height = s;
                cell.position.set(cx, ROW.y);
                const ic = new PIXI.Sprite(ctx.uiTex(`items/${EQ.ITEMS[id].icon}.png`));
                ic.anchor.set(0.5);
                ic.scale.set((s * 0.8) / Math.max(ic.texture.width, ic.texture.height));
                ic.position.set(cx, ROW.y);
                lootBox.addChild(cell, ic);
            });
            lootT.position.set(x1 - (rem.length - 1) * ROW.lootStep - s / 2 - 12, ROW.y);
            lootT.visible = rem.length > 0;
        }
        // справа от сетки — полоса прокрутки (scrollPane: x + w + 5..19)
        const paneW = pw - 70, paneH = PANEL.y1 - GRID.y - 10;
        const cols = Math.max(1, Math.floor(paneW / GRID.stepX));
        const gridX0 = PANEL.x0 + 25 + (paneW - cols * GRID.stepX) / 2;
        const pane = scrollPane(ctx, { x: gridX0, y: GRID.y, w: cols * GRID.stepX, h: paneH,
            onScroll: () => zoomer.hide(false) });
        pick.addChild(pane.node);
        // пул сетки — карты со свободными копиями НА МОМЕНТ ОТКРЫТИЯ окна
        // (выбранная до нуля карта остаётся в сетке тусклой, сетка не прыгает)
        const pool = Object.keys(G.collection)
            .filter((id) => CARDS[id] && freeOf(G, id) > 0)
            .sort((a, b) => (ELEM_ORDER.indexOf(CARDS[a].elem) - ELEM_ORDER.indexOf(CARDS[b].elem))
                || ((CARDS[a].cost || 0) - (CARDS[b].cost || 0)) || a.localeCompare(b));
        const left = (id) => freeOf(G, id) - chosen.filter((c) => c === id).length;
        let gridCards = [];
        function renderGrid() {
            const box = new PIXI.Container();
            gridCards = [];
            pool.forEach((id, i) => {
                const cx = GRID.stepX / 2 + (i % cols) * GRID.stepX;
                const cy = GRID.top + Math.floor(i / cols) * GRID.stepY;
                const n = left(id);
                const card = cardFace(ctx, id, { scale: GRID.s, dim: n <= 0 });
                card.position.set(cx, cy);
                card.eventMode = "static";
                card.on("pointertap", () => choose(id));
                card.on("pointerover", () => {
                    const st = pane.state;
                    const iy = -st.t * Math.max(0, st.contentH - st.viewH);
                    const p = toScreen(gridX0 + cx, GRID.y + cy + iy);
                    zoomer.show(id, p.x, p.y, card, GRID.s);
                });
                card.on("pointerout", () => zoomer.hide(false));
                box.addChild(card);
                const lbl = txt("×" + n, 20, n > 0 ? 0xd8c79d : 0x8a7c5e);
                lbl.anchor.set(0.5, 0);
                lbl.position.set(cx, cy + 78);
                box.addChild(lbl);
                gridCards.push({ id, card, n });
            });
            if (!pool.length) {
                const e = txt(t("cache.gridEmpty"), 22, 0x8a7c5e,
                    { wordWrap: true, wordWrapWidth: cols * GRID.stepX - 40, align: "center" });
                e.anchor.set(0.5, 0);
                e.position.set(cols * GRID.stepX / 2, 30);
                box.addChild(e);
            }
            const rows = Math.ceil(pool.length / cols);
            pane.setContent(box, pool.length ? GRID.top + (rows - 1) * GRID.stepY + 110 : 80);
        }
        function renderSlots() {
            slots.forEach((c, i) => {
                if (c.card) { c.card.destroy({ children: true }); c.card = null; }
                const id = chosen[i];
                if (!id) return;
                const card = cardFace(ctx, id, { scale: CARD_IN });
                card.eventMode = "none";
                c.addChild(card);
                c.card = card;
            });
        }
        function render() {
            if (dead || found) return;
            const w = why(G, chosen.length);
            openBtn.alpha = w ? 0.55 : 1;
            hintT.text = hint || (w && w.k !== "cache.pickMore" ? t(w.k, w.v) : "");
            hintT.style.fill = hint ? 0xef9f8c : w && w.k !== "cache.pickMore" ? 0xef9f8c : 0xbfae87;
        }
        function choose(id) {
            if (dead || found || anim) return;
            zoomer.hide(true);
            if (chosen.length >= NEED) { hint = t("cache.full", { n: NEED }); render(); return; }
            if (left(id) <= 0) return;
            chosen.push(id);
            hint = "";
            if (ctx.sfx) ctx.sfx("chpoc");
            renderSlots();
            renderGrid();
            render();
        }
        function unchoose(i) {
            if (dead || found || anim || !chosen[i]) return;
            zoomer.hide(true);
            chosen.splice(i, 1);
            hint = "";
            if (ctx.sfx) ctx.sfx();
            renderSlots();
            renderGrid();
            render();
        }

        // ── находка: правая панель после вскрытия ──
        const reveal = new PIXI.Container();
        reveal.eventMode = "passive";
        reveal.visible = false;
        win.addChild(reveal);
        let takeBtn = null;
        function showFound(res) {
            const it = EQ.ITEMS[res.id];
            pick.visible = false;
            reveal.visible = true;
            let y = PANEL.y0 + 70;
            const head = txt(t("cache.found"), 28, 0xbfae87);
            head.anchor.set(0.5, 0);
            head.position.set(pcx, y);
            reveal.addChild(head);
            y += 56;
            const name = txt(t(`item.${res.id}.name`), 52, 0xf0c96a, { stroke: { color: 0x241505, width: 8 } });
            name.anchor.set(0.5, 0);
            name.position.set(pcx, y);
            fit(name, pw - 80, 26);
            reveal.addChild(name);
            y += 78;
            const kind = txt(t("equip.slot." + it.slot), 26, 0xbfae87);
            kind.anchor.set(0.5, 0);
            kind.position.set(pcx, y);
            reveal.addChild(kind);
            y += 62;
            const desc = txt(t(`item.${res.id}.desc`, EQ.vars(res.id)), 27, 0xf3e6c2,
                { wordWrap: true, wordWrapWidth: pw - 140, breakWords: true, lineHeight: 36, align: "center" });
            desc.anchor.set(0.5, 0);
            desc.position.set(pcx, y);
            reveal.addChild(desc);
            y += desc.height + 40;
            const where = txt(t(res.where.slot ? "cache.worn" : "cache.inBag",
                { slot: t("equip.slot." + it.slot) }), 26, 0xb9f0a0);
            where.anchor.set(0.5, 0);
            where.position.set(pcx, y);
            reveal.addChild(where);
            takeBtn = button(ctx, { tex: "button_menu.png", label: t("cache.take"),
                x: pcx, y: PANEL.y1 - 90, scale: 0.9, fontSize: 40, onTap: () => leave() });
            reveal.addChild(takeBtn);
            // находка в нише: иконка с ореолом
            prize.texture = ctx.uiTex(`items/${it.icon}.png`);
            prize.scale.set(NICHE.sealS / Math.max(prize.texture.width, prize.texture.height));
            title.text = t("cache.titleOpen");
            fit(title, TITLE.w, 20);
        }
        function doOpen() {
            if (dead || found || anim) return false;
            const r = open(ctx, h, chosen.slice());
            if (typeof r === "string") {
                hint = r === "cache.pickMore" ? t(r, { n: NEED - chosen.length })
                    : r === "cache.noCards" ? t(r, { n: NEED }) : t(r);
                if (ctx.sfx) ctx.sfx();
                render();
                return r;
            }
            found = r;
            zoomer.hide(true);
            if (ctx.sfx) ctx.sfx("lvlUp");
            // карты жертвы летят из ячеек в печать и тают; печать вспыхивает
            // и рассыпается; на её месте — находка
            anim = { t0: performance.now(), cards: slots.map((c) => c.card).filter(Boolean)
                .map((cd) => {
                    const p = cd.toGlobal(new PIXI.Point(0, 0)), q = win.toLocal(p);
                    cd.parent.removeChild(cd);
                    cd.position.set(q.x, q.y);
                    win.addChild(cd);
                    return { cd, x0: q.x, y0: q.y, s0: cd.scale.x };
                }) };
            renderLoot();
            showFound(r);
            if (opts.onOpen) opts.onOpen(h, r);
            return true;
        }
        function leave() {
            if (dead) return;
            if (ctx.sfx) ctx.sfx();
            if (opts.onClose) opts.onClose(h, found); // модальный show → close()
        }

        // печать дышит, ореол пульсирует; вскрытие — полёт карт и вспышка;
        // находка покачивается (тикер — пока окно живо)
        const t0 = performance.now();
        const tick = () => {
            if (dead || seal.destroyed) return;
            const s = (performance.now() - t0) / 1000;
            if (!found) {
                halo.alpha = 0.5 + 0.25 * Math.sin(s * 2.2);
                seal.scale.set(sealK * (1 + 0.015 * Math.sin(s * 1.7)));
                seal.rotation = Math.sin(s * 0.5) * 0.03;
                return;
            }
            const a = anim ? (performance.now() - anim.t0) / 1000 : 9;
            if (anim) {
                // 0..0.55 с — карты летят в печать и сжимаются
                const k = Math.min(1, a / 0.55), e = k * k * (3 - 2 * k);
                for (const c of anim.cards) {
                    if (c.cd.destroyed) continue;
                    c.cd.position.set(c.x0 + (NICHE.x - c.x0) * e, c.y0 + (NICHE.sealY - c.y0) * e - Math.sin(Math.PI * k) * 90);
                    c.cd.scale.set(c.s0 * (1 - 0.8 * e));
                    c.cd.alpha = 1 - e * e;
                }
                // 0.45..0.9 с — печать вспыхивает и рассыпается
                const b = Math.max(0, Math.min(1, (a - 0.45) / 0.45));
                seal.scale.set(sealK * (1 + 0.5 * b));
                seal.alpha = 1 - b;
                halo.alpha = 0.75 + 0.9 * Math.sin(Math.PI * Math.min(1, b * 1.2));
                halo.width = halo.height = NICHE.sealS * (1.8 + 0.8 * b);
                // 0.75 с — находка проявляется
                const c2 = Math.max(0, Math.min(1, (a - 0.75) / 0.4));
                prize.visible = c2 > 0;
                prize.alpha = c2;
                const pk = NICHE.sealS / Math.max(prize.texture.width, prize.texture.height);
                prize.scale.set(pk * (0.6 + 0.4 * c2));
                if (a >= 1.2) {
                    for (const c of anim.cards) if (!c.cd.destroyed) c.cd.destroy({ children: true });
                    anim = null;
                    seal.visible = false;
                    halo.width = halo.height = NICHE.sealS * 1.7;
                }
                return;
            }
            halo.alpha = 0.55 + 0.25 * Math.sin(s * 2.2);
            prize.y = NICHE.sealY + Math.sin(s * 1.6) * 6;
        };
        PIXI.Ticker.shared.add(tick);
        node.once("destroyed", () => { dead = true; PIXI.Ticker.shared.remove(tick); });

        renderLoot();
        renderSlots();
        renderGrid();
        render();
        return {
            node,
            destroy() {
                if (dead) return;
                dead = true;
                PIXI.Ticker.shared.remove(tick);
                zoomer.hide(true);
                if (node.parent) node.parent.removeChild(node);
                node.destroy({ children: true });
            },
            // тест-хуки (пробы): выбор карт, кнопки и состояние окна
            api: {
                choose: (id) => choose(id),
                unchoose: (i) => unchoose(i),
                open: () => doOpen(),
                leave: () => leave(),
                pool: () => pool.map((id) => ({ id, left: left(id) })),
                state: () => ({ gx: h.gx, gy: h.gy, elem: h.elem, chosen: chosen.slice(),
                    hint: hintT.text, why: (why(G, chosen.length) || {}).k || null,
                    openAlpha: openBtn.alpha, found, anim: !!anim, title: title.text,
                    loot: remaining(G), grid: gridCards.length, cols,
                    win: { x: win.x, y: win.y, w: WIN.w, h: WH } }),
                buttons: () => ({ open: openBtn.getBounds(), leave: leaveBtn.getBounds(),
                    close: closeBtn.getBounds(), take: takeBtn ? takeBtn.getBounds() : null,
                    slots: slots.map((c) => c.getBounds()),
                    cards: gridCards.map((g) => g.card.getBounds()) }),
            },
        };
    }

    // ── Модально поверх мира ───────────────────────────────────────────
    let cur = null;
    // opts: onOpen(h, res) — вскрыт (окно ещё показывает находку),
    // onClose(h, res|null) — окно закрыто (res — находка, если была)
    function show(ctx, h, opts = {}) {
        if (cur || !h || opened(ctx.G, h)) return false;
        const win = build(ctx, h, {
            onOpen: (hh, res) => { if (cur) cur.res = res; if (opts.onOpen) opts.onOpen(hh, res); },
            onClose: () => close(),
        });
        ctx.ui.addChild(win.node);
        ctx.questModal = (ctx.questModal || 0) + 1;
        cur = { ctx, win, h, opts, res: null };
        return true;
    }
    // закрыть: «Уйти»/«Забрать»/✕/Escape — onClose(h, находка|null);
    // silent — уход сцены (мир уже разбирается, надписи не нужны)
    function close(silent) {
        if (!cur) return false;
        const d = cur;
        cur = null;
        d.ctx.questModal = Math.max(0, (d.ctx.questModal || 1) - 1);
        d.win.destroy();
        if (!silent && d.opts.onClose) d.opts.onClose(d.h, d.res);
        return true;
    }

    globalThis.GAME_CACHE = {
        NEED, GLOW, key, opened, remaining, freeOf, freeTotal, why, open, build,
        show, close,
        isOpen: () => !!cur,
        current: () => (cur ? cur.win : null),
        cache: () => (cur ? cur.h : null),
    };
})();
