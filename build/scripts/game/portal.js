// ПОРТАЛ ПУТЕШЕСТВЕННИКА — выбор столицы (W436, юзер)
// → globalThis.GAME_PORTAL.
// Вещь god_portal на поясе, «Применить» в снаряжении (открытый мир):
// world.js usePortal открывает это окно — шесть столиц в воронке портала.
// Выбор и «Перенестись» — окно закрывается, go(стихия) уносит героя ко
// входу и запускает перезарядку. «Назад»/Escape — портал не потрачен.
// Модально поверх мира (ctx.questModal). Арт — Flow (for_work/ench):
// images/ui/enchant/{portal,vortex,ring}.png, столицы — спрайты мира.
(function () {
    // Геометрия: доска — 1700 px по ширине, показ 1:1, точки — px окна.
    // Замер арта: проём x 72..1627, y 124..826; центр воронки (868, 471)
    const WIN = { w: 1700, y: 70 };
    const TITLE = { x: 849, y: 41, w: 390 };
    const EXIT = { x: 850, y: 947 };
    const VORTEX = { x: 868, y: 471, w: 640 };
    const ASK = { y: 158, w: 1300 };
    const CAPS = { x: [369, 849, 1329], y: [300, 566], ring: 216, city: 150, name: 126 };
    const GO = { y: 776 };

    function build(ctx, opts) {
        const { T, fit, button, addGlow } = globalThis.GAME_UI;
        const { GLOW, haloTex } = globalThis.GAME_CACHE;
        const t = (k, v) => globalThis.GAME_LOC.t(k, v);
        const G = ctx.G;
        let sel = null;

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
        const art = new PIXI.Sprite(ctx.uiTex("enchant/portal.png"));
        art.scale.set(WIN.w / art.texture.width);
        art.eventMode = "static";
        win.addChild(art);
        // вращение воронки — копия с мягким краем поверх неподвижного арта
        const vortex = new PIXI.Sprite(ctx.uiTex("enchant/vortex.png"));
        vortex.anchor.set(0.5);
        vortex.scale.set(VORTEX.w / vortex.texture.width);
        vortex.position.set(VORTEX.x, VORTEX.y);
        vortex.eventMode = "none";
        win.addChild(vortex);
        const txt = (parent, x, y, s, size, fill, w) => {
            const o = T(s, size, fill, { stroke: { color: 0x0b1018, width: Math.max(4, size / 5) } });
            o.anchor.set(0.5);
            o.position.set(x, y);
            o.eventMode = "none";
            parent.addChild(o);
            return fit(o, w, 16);
        };
        txt(win, TITLE.x, TITLE.y, t("travel.title"), 38, 0xf0c96a, TITLE.w);
        txt(win, WIN.w / 2, ASK.y, t("travel.ask", globalThis.GAME_EQUIP.vars(opts.id)), 28, 0xf3e6c2, ASK.w);

        const caps = Object.keys(GLOW).map((elem) => ({ elem, poi: opts.capitalOf(elem) }))
            .filter((q) => q.poi).map((q, i) => {
                const c = new PIXI.Container();
                c.position.set(CAPS.x[i % 3], CAPS.y[Math.floor(i / 3)]);
                c.eventMode = "static";
                c.hitArea = new PIXI.Circle(0, 0, CAPS.ring / 2);
                const mid = (tex, w) => {
                    const s = new PIXI.Sprite(tex);
                    s.anchor.set(0.5);
                    s.scale.set(w / s.texture.width);
                    s.eventMode = "none";
                    return s;
                };
                const glow = mid(haloTex(), CAPS.ring * 1.75);
                glow.tint = GLOW[q.elem];
                glow.blendMode = "add";
                const dark = new PIXI.Graphics();
                dark.circle(0, 0, CAPS.ring * 0.4);
                dark.fill({ color: 0x0b1420, alpha: 0.72 });
                const burned = globalThis.GAME_SIX.burned(G, q.poi);
                const ring = mid(ctx.uiTex("enchant/ring.png"), CAPS.ring);
                const city = mid(ctx.cityTex[q.elem][burned ? "capBurnt" : "cap"], CAPS.city);
                c.addChild(glow, dark, ring, city);
                txt(c, 0, CAPS.name, t("world.capital." + q.elem) + (burned ? ` (${t("travel.burned")})` : ""),
                    26, burned ? 0xef9f8c : 0xf3e6c2, 440);
                addGlow(ctx, c, ring); // жёлтое свечение при наведении — как у кнопок
                c.on("pointertap", () => pick(q.elem));
                win.addChild(c);
                return { ...q, c, glow, burned };
            });
        const goBtn = button(ctx, { tex: "button_menu.png", label: t("travel.go"),
            x: WIN.w / 2, y: GO.y, scale: 0.9, fontSize: 40, onTap: () => go() });
        goBtn.alpha = 0.55;
        win.addChild(goBtn, button(ctx, { tex: "button_menu.png", label: t("settings.back"),
            x: EXIT.x, y: EXIT.y, onTap: () => close() }));

        function pick(elem) {
            sel = elem;
            goBtn.alpha = 1;
            if (ctx.sfx) ctx.sfx("chpoc");
        }
        function go() {
            if (!sel) return false;
            const elem = sel;
            close();
            return opts.go(elem);
        }
        const t0 = performance.now();
        const tick = () => {
            const s = (performance.now() - t0) / 1000;
            vortex.rotation = -s * 0.16;
            for (const q of caps) {
                const on = q.elem === sel;
                q.glow.alpha = on ? 0.75 + 0.2 * Math.sin(s * 3) : 0.14;
                q.c.scale.set(on ? 1.06 : 1);
            }
        };
        PIXI.Ticker.shared.add(tick);
        node.once("destroyed", () => PIXI.Ticker.shared.remove(tick));
        tick();
        return {
            node,
            // тест-хуки (пробы): выбор столицы, перенос, состояние
            api: {
                pick: (elem) => pick(elem),
                go: () => go(),
                state: () => ({ sel, goAlpha: goBtn.alpha,
                    caps: caps.map((q) => ({ elem: q.elem, burned: q.burned })) }),
                buttons: () => ({ go: goBtn.getBounds(), caps: caps.map((q) => q.c.getBounds()) }),
            },
        };
    }

    // opts: id — вещь-портал, capitalOf(стихия) → POI столицы, go(стихия) —
    // перенести героя (world.js usePortal)
    let cur = null;
    function show(ctx, opts) {
        if (cur) return false;
        const win = build(ctx, opts);
        ctx.ui.addChild(win.node);
        ctx.questModal = (ctx.questModal || 0) + 1;
        cur = { ctx, win };
        return true;
    }
    function close() {
        if (!cur) return false;
        const d = cur;
        cur = null;
        d.ctx.questModal = Math.max(0, (d.ctx.questModal || 1) - 1);
        d.win.node.destroy({ children: true });
        return true;
    }

    globalThis.GAME_PORTAL = { show, close,
        isOpen: () => !!cur, current: () => (cur ? cur.win : null) };
})();
