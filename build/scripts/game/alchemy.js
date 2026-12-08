// ДОМ АЛХИМИКА — окно «Алхимия» (W254, юзер) → globalThis.GAME_ALCHEMY.
// Дом алхимика стоит в каждой зоне стихии (worldGen.js, секция 8h); какое
// зелье он варит — кинуто при генерации мира (поле potion дома). Подход
// героя к дому (world.js, alchTick) открывает окно: зелье, его описание,
// цена PRICE золота. «Сварить» — золото списывается, зелье ложится в
// первую свободную ячейку сумки (GAME_EQUIP.give), дом отмечается в
// G.world.alch["gx:gy"] (один крафт на дом, сейв worldAlch), окно
// закрывается. «Уйти»/✕/Escape — без покупки: можно вернуться и сварить
// позже. Модально поверх мира (ctx.questModal, как окно снаряжения).
// Арт окна — Flow (for_work/alch): images/ui/alchemy/window.png.
(function () {
    const PRICE = 50;
    // ── Геометрия (дизайн 1920×1080). Арт окна — вырезка Flow ALCW,
    // показ 1:1; замер арта (px окна) — в комментариях у констант ──────
    // Арт ALCW1 (2K-вырезка 2530×1336 → 1400×739): плашка заголовка
    // x 585..815, y 5..68; ниша x 45..490, y 85..690 (круг на бархате —
    // центр 265,360; верх пьедестала — 266,585); правая панель x 530..1355,
    // y 88..688
    const WIN = { x: 260, y: 170, w: 1400, h: 739 };
    // ниша слева: зелье над пьедесталом (центр, сторона иконки 256 px)
    const ICON = { x: 266, y: 452, s: 250 };
    // колонка текста в правой панели (левый край, верх, ширина)
    const COL = { x: 560, y: 116, w: 770 };
    const TITLE = { x: 700, y: 37, w: 200 }; // плашка заголовка
    const CLOSE = { x: 1336, y: 70 }; // ✕ — правый верхний угол доски
    const BTN_Y = 606; // ряд кнопок «Сварить» / «Уйти»
    // свечение за зельем — цвет по зелью
    const GLOW = {
        potion_regen: 0x6dff8a, potion_shot: 0xff8a3a, potion_draw: 0xffd76a,
        potion_energy: 0x7ad0ff, potion_transmute: 0x3fd7c8, potion_copy: 0xdfe8f0,
    };

    const key = (h) => h.gx + ":" + h.gy;
    const crafted = (G, h) => !!(G.world && G.world.alch && G.world.alch[key(h)]);
    // почему сварить нельзя сейчас: ключ loc или null
    function why(G) {
        if ((G.gold || 0) < PRICE) return "alch.noGold";
        if (!G.equip || G.equip.bag.indexOf(null) < 0) return "alch.bagFull";
        return null;
    }
    // крафт: true или ключ причины отказа
    function craft(ctx, h) {
        const G = ctx.G, EQ = globalThis.GAME_EQUIP;
        if (crafted(G, h)) return "world.alch.used";
        const w = why(G);
        if (w) return w;
        if (EQ.give(G.equip, h.potion) < 0) return "alch.bagFull";
        G.gold -= PRICE;
        if (!G.world.alch) G.world.alch = {};
        G.world.alch[key(h)] = 1;
        if (ctx.sfx) ctx.sfx("coins");
        if (G.saveRun) G.saveRun(); // зелье и золото — сразу на диск
        return true;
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

    // ── Окно. opts: onCraft(h), onClose(h) ─────────────────────────────
    function build(ctx, h, opts = {}) {
        const { T, fit, button } = globalThis.GAME_UI;
        const t = (k, v) => globalThis.GAME_LOC.t(k, v);
        const G = ctx.G, EQ = globalThis.GAME_EQUIP;
        const it = EQ.ITEMS[h.potion];
        let dead = false, hint = "";

        const node = new PIXI.Container();
        node.eventMode = "static"; // глотает клики — мир под окном молчит
        const dim = new PIXI.Graphics();
        dim.rect(-3000, -2000, 7920, 5080);
        dim.fill({ color: 0x000000, alpha: 0.62 });
        dim.eventMode = "static";
        node.addChild(dim);
        const win = new PIXI.Container();
        win.position.set(WIN.x, WIN.y);
        node.addChild(win);
        const art = new PIXI.Sprite(ctx.uiTex("alchemy/window.png"));
        art.width = WIN.w;
        art.height = WIN.h;
        art.eventMode = "static";
        win.addChild(art);
        const txt = (s, size, fill, extra) => {
            const o = T(s, size, fill, { stroke: { color: 0x1c1207, width: Math.max(3, size / 6) }, ...extra });
            o.eventMode = "none";
            return o;
        };
        const title = txt(t("alch.title"), 40, 0xf0c96a, { stroke: { color: 0x241505, width: 7 } });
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

        // зелье в нише: дышащий ореол его цвета и лёгкое покачивание
        const halo = new PIXI.Sprite(haloTex());
        halo.anchor.set(0.5);
        halo.tint = GLOW[h.potion] || 0xffe2a0;
        halo.blendMode = "add";
        halo.position.set(ICON.x, ICON.y);
        halo.width = halo.height = ICON.s * 1.7;
        halo.eventMode = "none";
        win.addChild(halo);
        const icon = new PIXI.Sprite(ctx.uiTex(`items/${it.icon}.png`));
        icon.anchor.set(0.5);
        icon.scale.set(ICON.s / Math.max(icon.texture.width, icon.texture.height));
        icon.position.set(ICON.x, ICON.y);
        icon.eventMode = "none";
        win.addChild(icon);

        // колонка справа: «Алхимик может сварить…», имя, вид, описание,
        // цена и золото героя, памятка
        const cx = COL.x + COL.w / 2;
        let y = COL.y;
        const offer = txt(t("alch.offer"), 24, 0xbfae87);
        offer.anchor.set(0.5, 0);
        offer.position.set(cx, y);
        fit(offer, COL.w, 16);
        win.addChild(offer);
        y += 40;
        const name = txt(t(`item.${h.potion}.name`), 40, 0xf0c96a, { stroke: { color: 0x241505, width: 7 } });
        name.anchor.set(0.5, 0);
        name.position.set(cx, y);
        fit(name, COL.w, 22);
        win.addChild(name);
        y += 56;
        const kind = txt(t("equip.slot." + it.slot) + (it.once ? " · " + t("equip.once") : ""), 22, 0xbfae87);
        kind.anchor.set(0.5, 0);
        kind.position.set(cx, y);
        win.addChild(kind);
        y += 42;
        const desc = txt(t(`item.${h.potion}.desc`, EQ.vars(h.potion)), 23, 0xf3e6c2,
            { wordWrap: true, wordWrapWidth: COL.w - 10, breakWords: true, lineHeight: 30, align: "center" });
        desc.anchor.set(0.5, 0);
        desc.position.set(cx, y);
        win.addChild(desc);
        y += desc.height + 26;
        // цена: монета + «Цена: 50»; рядом — золото героя
        const priceRow = new PIXI.Container();
        priceRow.eventMode = "none";
        const coin = new PIXI.Sprite(ctx.uiTex("icon_gold.png"));
        coin.anchor.set(0, 0.5);
        coin.scale.set(44 / coin.texture.height);
        const priceT = txt(t("alch.price", { n: PRICE }), 30, 0xf0c96a);
        priceT.anchor.set(0, 0.5);
        priceT.x = coin.width + 10;
        const haveT = txt("", 24, 0xd8c79d);
        haveT.anchor.set(0, 0.5);
        haveT.x = priceT.x + priceT.width + 34;
        priceRow.addChild(coin, priceT, haveT);
        win.addChild(priceRow);
        const priceY = y + 20; // центр строки цены — под описанием
        const note = txt(t("alch.note"), 19, 0xbfae87,
            { wordWrap: true, wordWrapWidth: COL.w - 60, breakWords: true, lineHeight: 25, align: "center" });
        note.anchor.set(0.5, 0);
        note.position.set(cx, Math.min(priceY + 44, BTN_Y - 56 - note.height));
        win.addChild(note);
        const hintT = txt("", 23, 0xef9f8c);
        hintT.anchor.set(0.5);
        hintT.position.set(cx, BTN_Y + 58);
        win.addChild(hintT);

        // кнопки: «Сварить» (тусклая, когда нельзя — клик объясняет) и «Уйти»
        const craftBtn = button(ctx, { tex: "button_menu.png", label: t("alch.craft"),
            x: cx - 150, y: BTN_Y, scale: 0.85, fontSize: 40, onTap: () => doCraft() });
        const leaveBtn = button(ctx, { tex: "button_menu.png", label: t("alch.leave"),
            x: cx + 150, y: BTN_Y, scale: 0.85, fontSize: 40, onTap: () => leave() });
        win.addChild(craftBtn, leaveBtn);

        function render() {
            if (dead) return;
            haveT.text = t("alch.have", { n: G.gold || 0 });
            priceRow.position.set(cx - (priceT.x + priceT.width + 34 + haveT.width) / 2, priceY);
            craftBtn.alpha = why(G) ? 0.55 : 1;
            hintT.text = hint;
            fit(hintT, COL.w + 40, 16);
        }
        function doCraft() {
            if (dead) return false;
            const r = craft(ctx, h);
            if (r !== true) {
                hint = t(r);
                if (ctx.sfx) ctx.sfx();
                render();
                return r;
            }
            if (opts.onCraft) opts.onCraft(h);
            return true;
        }
        function leave() {
            if (dead) return;
            if (ctx.sfx) ctx.sfx();
            if (opts.onClose) opts.onClose(h);
        }

        // ореол дышит, зелье покачивается (тикер — пока окно живо)
        const t0 = performance.now();
        const tick = () => {
            if (dead || icon.destroyed) return;
            const s = (performance.now() - t0) / 1000;
            halo.alpha = 0.55 + 0.25 * Math.sin(s * 2.2);
            icon.y = ICON.y + Math.sin(s * 1.6) * 5;
        };
        PIXI.Ticker.shared.add(tick);
        node.once("destroyed", () => { dead = true; PIXI.Ticker.shared.remove(tick); });

        render();
        return {
            node,
            destroy() {
                if (dead) return;
                dead = true;
                PIXI.Ticker.shared.remove(tick);
                if (node.parent) node.parent.removeChild(node);
                node.destroy({ children: true });
            },
            // тест-хуки (пробы): кнопки и состояние окна
            api: {
                craft: () => doCraft(),
                leave: () => leave(),
                state: () => ({ potion: h.potion, gx: h.gx, gy: h.gy, why: why(G),
                    hint, gold: G.gold, title: title.text, name: name.text,
                    craftAlpha: craftBtn.alpha }),
                buttons: () => ({ craft: craftBtn.getBounds(), leave: leaveBtn.getBounds(),
                    close: closeBtn.getBounds() }),
            },
        };
    }

    // ── Модально поверх мира ───────────────────────────────────────────
    let cur = null;
    // opts: onCraft(h) — сварено (окно уже закрыто), onClose(h) — ушли
    function open(ctx, h, opts = {}) {
        if (cur || !h || crafted(ctx.G, h)) return false;
        const win = build(ctx, h, {
            onCraft: () => { close(); if (opts.onCraft) opts.onCraft(h); },
            onClose: () => { close(); if (opts.onClose) opts.onClose(h); },
        });
        ctx.ui.addChild(win.node);
        ctx.questModal = (ctx.questModal || 0) + 1;
        cur = { ctx, win, h };
        return true;
    }
    function close() {
        if (!cur) return false;
        const d = cur;
        cur = null;
        d.ctx.questModal = Math.max(0, (d.ctx.questModal || 1) - 1);
        d.win.destroy();
        return true;
    }

    globalThis.GAME_ALCHEMY = {
        PRICE, GLOW, key, crafted, why, craft, build, open, close,
        isOpen: () => !!cur,
        current: () => (cur ? cur.win : null),
        house: () => (cur ? cur.h : null),
    };
})();
