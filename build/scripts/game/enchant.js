// МАСТЕРСКАЯ ЗАЧАРОВАТЕЛЯ — окно улучшения вещи (W436, юзер)
// → globalThis.GAME_ENCHANT.
// Мастерская стоит в каждой зоне стихии (worldGen.js 8h3, map.enchanters).
// Подход героя (world.js siteTick) открывает окно: слева — вещи игрока,
// которые можно улучшить (надетые и из сумки, GAME_EQUIP.upgradable), в
// нишах — вещь сейчас и она же после улучшения, под нишами — их описания.
// «Улучшить» — PRICE Лучевых компасов: старая вещь исчезает, новая ложится
// на её место (GAME_EQUIP.upgrade). Каждая мастерская улучшает ОДНУ вещь
// (юзер): факт — G.world.ench["gx:gy"] = id новой вещи (сейв worldEnch).
// «Уйти»/Escape — без улучшения, вернуться можно. Модально поверх мира
// (ctx.questModal). Арт — Flow (for_work/ench):
// images/ui/enchant/{window,circle,arrow}.png, вещи — images/items/god_*.png
(function () {
    const PRICE = 1;
    // ── Геометрия (дизайн 1920×1080). Арт окна — 2K-вырезка Flow ENW2
    // (build.py), показ 1:1; точки — px окна. Замер арта: плашка заголовка
    // x 627..1071; левая панель x 62..557, y 112..834; круги рун на стенах
    // ниш — центры (872, 357) и (1384, 357), r ≈ 115; плиты алтарей —
    // y 520..617, ширина 260; звезда между арками — (1128, 206); нижняя
    // панель x 615..1639, y 672..836 ────────────────────────────────────
    const WIN = { w: 1700, y: 70 }; // низ доски — 966
    const TITLE = { x: 849, y: 41, w: 390 };
    const EXIT = { x: 850, y: 947 }; // под доской по центру, как в других меню
    const LIST = { x: 310, w: 456, head: 144, y: 172, step: 78, cell: 66 };
    const PAY = { y: 674, hintY: 699, btnY: 793 }; // цена, подсказка, кнопка
    const NICHE = { from: 872, to: 1384, y: 357, s: 176, ring: 262, name: 568, nameW: 240 };
    const STAR = { x: 1128, y: 206 };
    const ARROW = { x: 1128, y: 372, w: 168 };
    const DESC = { y: 754, w: 476, h: 150 };

    const key = (h) => h.gx + ":" + h.gy;
    // что улучшено в мастерской h: id новой вещи или null
    const used = (G, h) => (G.world && G.world.ench && G.world.ench[key(h)]) || null;
    // почему улучшить вещь места loc нельзя: ключ loc или null
    function why(G, loc) {
        if (!globalThis.GAME_EQUIP.upgradable(G.equip).length) return "ench.none";
        if ((G.compass || 0) < PRICE) return "ench.noCompass";
        return loc ? null : "ench.pick";
    }
    // улучшить вещь места loc: → { id } или ключ отказа
    function improve(G, h, loc) {
        if (used(G, h)) return "world.ench.used";
        const w = why(G, loc);
        if (w) return w;
        const id = globalThis.GAME_EQUIP.upgrade(G.equip, loc);
        if (!id) return "ench.pick";
        G.compass -= PRICE;
        if (!G.world.ench) G.world.ench = {};
        G.world.ench[key(h)] = id;
        if (G.saveRun) G.saveRun(); // вещь и компас — сразу на диск
        return { id };
    }

    const clamp = (v) => Math.max(0, Math.min(1, v));
    const ease = (k) => k * k * (3 - 2 * k);

    // ── Окно. opts: onDone(h, id) — вещь улучшена (окно ещё открыто),
    // onClose() — закрыть ───────────────────────────────────────────────
    function build(ctx, h, opts = {}) {
        const { T, fit, button } = globalThis.GAME_UI;
        const { GLOW, haloTex } = globalThis.GAME_CACHE;
        const t = (k, v) => globalThis.GAME_LOC.t(k, v);
        const G = ctx.G, EQ = globalThis.GAME_EQUIP;
        const glowC = GLOW[h.elem];
        let dead = false, sel = null, done = null, anim = null;

        const node = new PIXI.Container();
        node.eventMode = "static"; // глотает клики — мир под окном молчит
        const dim = new PIXI.Graphics();
        dim.rect(-3000, -2000, 7920, 5080);
        dim.fill({ color: 0x000000, alpha: 0.62 });
        dim.eventMode = "static";
        node.addChild(dim);
        const win = new PIXI.Container();
        win.position.set((1920 - WIN.w) / 2, WIN.y);
        node.addChild(win);
        const art = new PIXI.Sprite(ctx.uiTex("enchant/window.png"));
        art.scale.set(WIN.w / art.texture.width);
        art.eventMode = "static";
        win.addChild(art);
        const txt = (x, y, s, size, fill, extra) => {
            const o = T(s, size, fill, { stroke: { color: 0x1c1207, width: Math.max(3, size / 6) },
                align: "center", ...extra });
            o.anchor.set(0.5);
            o.position.set(x, y);
            o.eventMode = "none";
            win.addChild(o);
            return o;
        };
        const wrap = (w, lineHeight) => ({ wordWrap: true, wordWrapWidth: w, breakWords: true, lineHeight });
        const sprite = (tex, x, y, w, add) => {
            const s = new PIXI.Sprite(tex || PIXI.Texture.EMPTY);
            s.anchor.set(0.5);
            s.position.set(x, y);
            if (tex) s.scale.set(w / s.texture.width);
            if (add) s.blendMode = "add";
            s.eventMode = "none";
            win.addChild(s);
            return s;
        };
        const halo = (x, y, w, c) => {
            const s = sprite(haloTex(), x, y, w, true);
            s.tint = c;
            s.alpha = 0;
            return s;
        };
        const itemTex = (id) => ctx.uiTex(`items/${EQ.ITEMS[id].icon}.png`);
        const nameOf = (id) => t(`item.${id}.name`);
        fit(txt(TITLE.x, TITLE.y, t("ench.title"), 38, 0xf0c96a,
            { stroke: { color: 0x241505, width: 7 } }), TITLE.w, 20);

        // ── ниши: вещь сейчас → вещь после улучшения ──
        const starGlow = halo(STAR.x, STAR.y, 190, 0xfff0b0);
        const oldGlow = halo(NICHE.from, NICHE.y, 300, 0xffe2a0);
        const newGlow = halo(NICHE.to, NICHE.y, 330, glowC);
        const circle = sprite(ctx.uiTex("enchant/circle.png"), NICHE.to, NICHE.y, NICHE.ring, true);
        circle.tint = glowC;
        const arrow = sprite(ctx.uiTex("enchant/arrow.png"), ARROW.x, ARROW.y, ARROW.w);
        const oldIc = sprite(null, NICHE.from, NICHE.y);
        const newIc = sprite(null, NICHE.to, NICHE.y);
        const plate = (x) => txt(x, NICHE.name, "", 23, 0xf0c96a, wrap(NICHE.nameW, 27));
        const oldName = plate(NICHE.from), newName = plate(NICHE.to);
        const descT = (x) => txt(x, DESC.y, "", 20, 0xf3e6c2, wrap(DESC.w, 25));
        const oldDesc = descT(NICHE.from), newDesc = descT(NICHE.to);
        const setDesc = (o, s) => { // длинный текст — мельче, пока не влезет
            o.text = s;
            for (let f = 20; f >= 17; f--) {
                o.style.fontSize = f;
                o.style.lineHeight = f + 5;
                if (o.height <= DESC.h) break;
            }
        };
        const setIcon = (sp, id) => {
            sp.visible = !!id;
            if (!id) return;
            sp.texture = itemTex(id);
            sp.scale.set(NICHE.s / Math.max(sp.texture.width, sp.texture.height));
        };

        // ── левая панель: вещи, цена, кнопка ──
        const head = txt(LIST.x, LIST.head, t("ench.list"), 30, 0xe9d3a0);
        const rows = EQ.upgradable(G.equip).map(({ loc, id }, i) => {
            const c = new PIXI.Container();
            c.position.set(LIST.x, LIST.y + (i + 0.5) * LIST.step);
            c.eventMode = "static";
            const H = LIST.step - 8;
            c.hitArea = new PIXI.Rectangle(-LIST.w / 2, -H / 2, LIST.w, H);
            const bg = new PIXI.Graphics();
            const cell = new PIXI.Sprite(ctx.uiTex("equip/cell.png"));
            cell.anchor.set(0.5);
            cell.width = cell.height = LIST.cell;
            cell.position.set(-LIST.w / 2 + 6 + LIST.cell / 2, 0);
            const ic = new PIXI.Sprite(itemTex(id));
            ic.anchor.set(0.5);
            ic.scale.set((LIST.cell * 0.78) / Math.max(ic.texture.width, ic.texture.height));
            ic.position.copyFrom(cell.position);
            const x0 = cell.x + LIST.cell / 2 + 14;
            const nm = T(nameOf(id), 25, 0xf3e6c2, { stroke: { color: 0x1c1207, width: 4 } });
            nm.anchor.set(0, 0.5);
            nm.position.set(x0, loc.slot ? -11 : 0);
            fit(nm, LIST.w / 2 - 10 - x0, 16);
            c.addChild(bg, cell, ic, nm);
            if (loc.slot) {
                const w = T(t("ench.worn"), 18, 0xb9f0a0, { stroke: { color: 0x1c1207, width: 3 } });
                w.anchor.set(0, 0.5);
                w.position.set(x0, 17);
                c.addChild(w);
            }
            const row = { loc, id, c, bg, hover: false };
            c.on("pointertap", () => pick(row));
            c.on("pointerover", () => { row.hover = true; paintRows(); });
            c.on("pointerout", () => { row.hover = false; paintRows(); });
            win.addChild(c);
            return row;
        });
        function paintRows() {
            if (dead) return;
            for (const r of rows) {
                const on = r === sel;
                r.bg.clear();
                r.bg.roundRect(-LIST.w / 2, -(LIST.step - 8) / 2, LIST.w, LIST.step - 8, 10);
                r.bg.fill({ color: on ? 0x5a3c14 : 0x120a04, alpha: on ? 0.75 : r.hover ? 0.6 : 0.35 });
                r.bg.stroke({ width: on ? 3 : 2, color: on ? 0xf0c96a : 0x7a5c30, alpha: on || r.hover ? 1 : 0.6 });
            }
        }
        const note = txt(LIST.x, 400, "", 25, 0xd8c79d, wrap(LIST.w - 40, 33)); // список пуст / итог
        const priceT = txt(0, PAY.y, t("ench.price"), 26, 0xf3e6c2);
        const coin = sprite(ctx.uiTex("icon_compass.png"), 0, PAY.y, 46);
        const haveT = txt(0, PAY.y, "", 24, 0xd8c79d);
        const hintT = txt(LIST.x, PAY.hintY, "", 19, 0xbfae87, wrap(LIST.w, 23));
        hintT.anchor.set(0.5, 0);
        const btn = button(ctx, { tex: "button_menu.png", label: t("ench.btn"),
            x: LIST.x, y: PAY.btnY, scale: 0.9, fontSize: 40, onTap: () => doImprove() });
        win.addChild(btn);
        let exitBtn = null;
        function renderExit() {
            if (exitBtn) exitBtn.destroy({ children: true });
            exitBtn = button(ctx, { tex: "button_menu.png", label: t(done ? "ench.take" : "ench.leave"),
                x: EXIT.x, y: EXIT.y, onTap: () => { if (!dead && opts.onClose) opts.onClose(); } });
            win.addChild(exitBtn);
        }

        function render() {
            if (dead) return;
            const from = sel && !done ? sel.id : null;
            const to = done || (sel && EQ.ITEMS[sel.id].up);
            for (const r of rows) r.c.visible = !done;
            for (const o of [priceT, coin, haveT, hintT, btn]) o.visible = !done;
            head.text = t(done ? "ench.done" : "ench.list");
            note.text = done ? t("ench.after") : rows.length ? "" : t("ench.none");
            if (!anim) setIcon(oldIc, from);
            setIcon(newIc, to);
            arrow.visible = circle.visible = !!to;
            oldName.text = from ? nameOf(from) : "";
            newName.text = to ? nameOf(to) : "";
            const text = (id) => t(`item.${id}.desc`, EQ.vars(id));
            setDesc(oldDesc, from ? text(from) : done
                ? t(sel.loc.slot ? "ench.wornIn" : "ench.inBag", { slot: t("equip.slot." + EQ.ITEMS[done].slot) }) : "");
            setDesc(newDesc, to ? text(to) : "");
            const w = why(G, sel && sel.loc);
            haveT.text = t("ench.have", { n: G.compass || 0 });
            hintT.text = t(w === "ench.noCompass" ? w : "ench.once");
            hintT.style.fill = w === "ench.noCompass" ? 0xef9f8c : 0xbfae87;
            btn.alpha = w ? 0.55 : 1;
            // «Цена: [компас] у вас: N» — по центру панели
            const gap = 10, W = priceT.width + coin.width + haveT.width + gap * 2;
            let x = LIST.x - W / 2;
            for (const o of [priceT, coin, haveT]) {
                o.x = x + o.width / 2;
                x += o.width + gap;
            }
            paintRows();
        }
        function pick(row) {
            if (dead || done || row === sel) return;
            sel = row;
            if (ctx.sfx) ctx.sfx("chpoc");
            render();
        }
        function doImprove() {
            if (dead || done || !sel) return false;
            const r = improve(G, h, sel.loc);
            if (typeof r === "string") return r;
            done = r.id;
            // компас летит в звезду над арками, старая вещь рассыпается
            // искрами по стрелке, новая вспыхивает в круге
            const fly = sprite(ctx.uiTex("icon_compass.png"), coin.x, coin.y, 46);
            const sparks = Array.from({ length: 22 }, (_, i) => {
                const s = halo(0, 0, 26 + Math.random() * 22, i % 3 ? glowC : 0xffffff);
                return { s, d: 0.75 + i * 0.022, ax: (Math.random() - 0.5) * 130, ay: (Math.random() - 0.5) * 130,
                    bx: (Math.random() - 0.5) * 60, by: (Math.random() - 0.5) * 60, up: 30 + Math.random() * 90 };
            });
            anim = { t0: performance.now(), fly, fk: fly.scale.x, x0: coin.x, y0: coin.y, sparks, rang: false };
            if (ctx.sfx) ctx.sfx("aqua");
            render();
            renderExit();
            if (opts.onDone) opts.onDone(h, done);
            return true;
        }

        // круг вращается, вещи парят, стрелка тянется к новой вещи; anim —
        // сцена зачарования (~2 с)
        const t0 = performance.now();
        const tick = () => {
            if (dead) return;
            const s = (performance.now() - t0) / 1000;
            const breath = 0.5 + 0.5 * Math.sin(s * 2.1);
            const scaleOf = (sp) => NICHE.s / Math.max(sp.texture.width, sp.texture.height);
            circle.rotation = s * 0.22;
            circle.alpha = 0.55 + 0.25 * breath;
            newGlow.alpha = newIc.visible ? 0.3 + 0.2 * breath : 0;
            oldGlow.alpha = oldIc.visible ? 0.16 : 0;
            starGlow.alpha = done ? 0.45 + 0.15 * breath : 0;
            oldIc.y = NICHE.y + Math.sin(s * 1.3) * 3;
            newIc.y = NICHE.y + Math.sin(s * 1.6) * 6;
            newIc.alpha = 1;
            arrow.x = ARROW.x + (done ? 0 : Math.sin(s * 3) * 7);
            arrow.alpha = done ? 0.45 : 1;
            if (!anim) return;
            const a = (performance.now() - anim.t0) / 1000;
            // 0..0.6 с — компас взлетает к звезде, звезда вспыхивает
            const k = clamp(a / 0.6), e = ease(k);
            anim.fly.position.set(anim.x0 + (STAR.x - anim.x0) * e,
                anim.y0 + (STAR.y - anim.y0) * e - Math.sin(Math.PI * k) * 110);
            anim.fly.scale.set(anim.fk * (1 + 0.9 * Math.sin(Math.PI * k)));
            anim.fly.alpha = 1 - clamp((a - 0.52) / 0.12);
            starGlow.alpha = clamp((a - 0.5) / 0.1) * (0.5 + 0.9 * (1 - clamp((a - 0.6) / 0.6)));
            // 0.7..1.2 с — старая вещь тает, искры летят по дуге
            const c = clamp((a - 0.7) / 0.5);
            oldIc.alpha = 1 - c;
            oldIc.scale.set(scaleOf(oldIc) * (1 + 0.2 * c));
            oldGlow.alpha = 0.16 + 0.9 * Math.sin(Math.PI * c);
            for (const q of anim.sparks) {
                const u = clamp((a - q.d) / 0.62), v = ease(u);
                q.s.position.set(NICHE.from + q.ax + (NICHE.to + q.bx - NICHE.from - q.ax) * v,
                    NICHE.y + q.ay + (q.by - q.ay) * v - Math.sin(Math.PI * u) * q.up);
                q.s.alpha = 1.2 * Math.sin(Math.PI * u);
            }
            // 1.4..2.0 с — новая вещь вспыхивает, круг раскручивается
            const z = clamp((a - 1.4) / 0.6), pop = Math.sin(Math.PI * z);
            newIc.alpha = 0.3 + 0.7 * clamp((a - 1.4) / 0.25);
            newIc.scale.set(scaleOf(newIc) * (1 + 0.2 * pop));
            circle.rotation += 5 * ease(clamp((a - 0.7) / 1.3));
            circle.alpha = 0.6 + 0.6 * pop;
            newGlow.alpha = 0.35 + 1.1 * pop;
            if (a >= 1.4 && !anim.rang) {
                anim.rang = true;
                if (ctx.sfx) ctx.sfx("lvlUp");
            }
            if (a < 2) return;
            for (const o of [anim.fly, ...anim.sparks.map((q) => q.s)]) o.destroy();
            anim = null;
            setIcon(oldIc, null);
            setIcon(newIc, done);
        };
        PIXI.Ticker.shared.add(tick);
        node.once("destroyed", () => { dead = true; PIXI.Ticker.shared.remove(tick); });

        sel = rows[0] || null;
        renderExit();
        render();
        return {
            node,
            // тест-хуки (пробы): выбор вещи, кнопки, состояние окна
            api: {
                pick: (i) => pick(rows[i]),
                improve: () => doImprove(),
                leave: () => { if (opts.onClose) opts.onClose(); },
                state: () => ({ gx: h.gx, gy: h.gy, elem: h.elem, done, anim: !!anim,
                    rows: rows.map((r) => ({ id: r.id, loc: r.loc, sel: r === sel })),
                    from: oldName.text, to: newName.text, fromDesc: oldDesc.text, toDesc: newDesc.text,
                    head: head.text, note: note.text, have: haveT.text, hint: hintT.text,
                    btnAlpha: btn.alpha, why: why(G, sel && sel.loc) }),
                buttons: () => ({ improve: btn.getBounds(), exit: exitBtn.getBounds(),
                    rows: rows.map((r) => r.c.getBounds()) }),
            },
        };
    }

    // ── Модально поверх мира ───────────────────────────────────────────
    let cur = null;
    // opts: onDone(h, id) — вещь улучшена (окно ещё открыто), onClose(h,
    // id|null) — окно закрыто (id — новая вещь, если улучшили)
    function show(ctx, h, opts = {}) {
        if (cur || !h || used(ctx.G, h)) return false;
        const win = build(ctx, h, { onDone: opts.onDone, onClose: () => close() });
        ctx.ui.addChild(win.node);
        ctx.questModal = (ctx.questModal || 0) + 1;
        cur = { ctx, win, h, opts };
        return true;
    }
    // закрыть: «Уйти»/«Готово»/Escape; silent — уход сцены (мир уже
    // разбирается, надписи не нужны)
    function close(silent) {
        if (!cur) return false;
        const d = cur;
        cur = null;
        d.ctx.questModal = Math.max(0, (d.ctx.questModal || 1) - 1);
        d.win.node.destroy({ children: true });
        if (!silent && d.opts.onClose) d.opts.onClose(d.h, used(d.ctx.G, d.h));
        return true;
    }

    globalThis.GAME_ENCHANT = { PRICE, used, why, improve, show, close,
        isOpen: () => !!cur, current: () => (cur ? cur.win : null) };
})();
