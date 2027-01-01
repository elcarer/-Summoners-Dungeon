// СЦЕНА «ОНЛАЙН-ИГРА» (W446): слева игрок и выбранная колода с кнопками боя,
// справа вкладки — колоды, таблица лидеров, история. Колоды собираются из
// альбома (netClient.js): всех героев и карт, добытых в обычной игре.
// Конструктор — та же сцена «Колода» (deckScene.js) со своим ctx: вместо G ей
// дают онлайн-колоду и альбом. Бой — arenaNet.js, сервер и протокол —
// docs/online.md.
// Режимы V.mode: link — вход на сервер, off — нет связи, new — нужно имя,
// idle, search — очередь, room — ждём друга, join — загрузка боя.
(function () {
    const GOLD = 0xf0c96a, PARCH = 0xf3e6c2, DIM = 0xd8c79d, MUTED = 0x8a7c5e;
    const RED = 0xff8f6e, GREEN = 0xbfd489, INK = 0x1c1207;
    const LX = 335;  // центр левого окна (panel6)
    const RX = 1285; // центр правого окна (panel7)
    const TABS = [["decks", 805], ["top", 1057], ["history", 1309]];

    function createOnlineScene(ctx) {
        const { scenes, G, ui, uiTex } = ctx;
        const NET = globalThis.GAME_NET;
        const { T, fit, button, chip, dimBg, scrollPane, heroTitle } = globalThis.GAME_UI;
        const { HEROES, HERO_ORDER, HERO_FOE_ORDER, DECK_MAX } = globalThis.GAME_DATA;
        const t = (k, v) => GAME_LOC.t(k, v);
        const now = () => performance.now();
        const HP = globalThis.GAME_ARENA.RULES.HP; // жизни базы в онлайне (arenaNet.js)
        let root = null;
        let V = null;       // всё текущего захода
        let me = null;      // профиль игрока (ответ сервера)
        const fails = {};   // матч → сколько раз в него возвращались после сбоя

        // ── мелочи показа ───────────────────────────────────────────────
        function text(c, s, x, y, size, color, o = {}) {
            const el = T(s, size, color, { stroke: { color: INK, width: o.stroke ?? 4 },
                ...(o.wrap ? { wordWrap: true, wordWrapWidth: o.wrap, align: "center" } : {}) });
            el.anchor.set(o.ax ?? 0.5, o.ay ?? 0.5);
            el.position.set(x, y);
            el.eventMode = "none";
            if (o.max) fit(el, o.max, 12);
            c.addChild(el);
            return el;
        }
        const face = (c, id, x, y, scale) => {
            const s = new PIXI.Sprite(uiTex(`heroes/${HEROES[id].img}.png`));
            s.anchor.set(0.5);
            s.scale.set(scale);
            s.position.set(x, y);
            s.eventMode = "none";
            c.addChild(s);
            return s;
        };
        async function copy(s) { // буфер обмена; без https его API нет — по-старому
            try { await navigator.clipboard.writeText(s); return true; } catch (e) { /* ниже */ }
            const el = document.createElement("textarea");
            el.value = s;
            document.body.appendChild(el);
            el.select();
            const ok = document.execCommand("copy");
            el.remove();
            return ok;
        }
        const clock = (ms) => `${Math.floor(ms / 60000)}:${String(Math.floor(ms / 1000) % 60).padStart(2, "0")}`;
        const deckName = (d) => d.name || heroTitle(d.hero);
        const deck = () => NET.deckGet(NET.store().active);
        const whyText = (d) => {
            const why = NET.deckWhy(d, true);
            return why && t("online.why." + why, { n: d.cards.length, min: NET.deckMin(d.hero), max: DECK_MAX });
        };
        // герои альбома: стартовые, затем завоёванные — порядок вкладки «Герои»
        const heroes = () => {
            const own = NET.store().album.heroes, all = [...HERO_ORDER, ...HERO_FOE_ORDER];
            return [...all.filter((h) => own.includes(h)), ...own.filter((h) => !all.includes(h))];
        };
        function note(s, color = RED) { if (V) { V.note = s ? { s, color } : null; draw(); } }
        function mode(m) { // счётчики лобби — сразу, дальше по часам
            Object.assign(V, { mode: m, since: now(), pollAt: m === "idle" && !V.cntAt ? 0 : now() + 3000 });
            draw();
        }

        // ── связь ───────────────────────────────────────────────────────
        // ответ сервера или null: сцена сменилась либо связи нет (уже показано)
        async function ask(fn, args, tries = 2) {
            const v = V;
            try {
                const r = await NET.rpc(fn, args, tries);
                if (V !== v) return null;
                if (r && r.err === "auth") { me = null; askName(); return null; }
                return r;
            } catch (e) {
                if (V === v) { if (me) note(t("online.err.net")); else mode("off"); }
                return null;
            }
        }
        async function hello() {
            mode("link");
            if (!NET.store().key) { askName(); return; }
            const r = await ask("sd_hello");
            if (!r) return;
            if (r.err) { askName(); return; }
            enterLobby(r);
        }
        function enterLobby(r) {
            me = r;
            for (const f of V.off.splice(0)) f();
            V.off.push(NET.listen(me.topic, (ev, d) => { if (ev === "match" && d.match) join(d.match); }));
            const id = V.want || r.match;
            V.want = null;
            if (id && !V.stay) { join(id); return; }
            V.back = r.match; // бой есть, но сам не открывается — кнопкой
            mode("idle");
        }
        function askName(err) {
            mode("new");
            askText({
                title: t("online.nameTitle"), hint: t("online.nameHint"), value: me ? me.name : "", max: 16, err,
                close: () => scenes.go("menu"),
                async ok(name) {
                    const st = NET.store();
                    if (!st.key) { st.key = NET.newKey(); NET.save(); }
                    const r = await NET.rpc("sd_hello", { p_name: name }, 2);
                    if (r.err) return t("online.err." + r.err);
                    closeModal();
                    enterLobby(r);
                },
            });
        }
        function tick() { // 4 раза в секунду, в скрытой вкладке тоже
            const v = V, n = now();
            if (!v || !me) return;
            if (v.timer && !v.timer.destroyed)
                v.timer.text = t(v.mode === "room" ? "online.roomWait" : "online.searching", { t: clock(n - v.since) });
            if (v.busy || n < v.pollAt || v.mode === "join") return;
            const wait = v.mode === "search" || v.mode === "room";
            if (!wait && v.mode !== "idle") return;
            v.pollAt = n + (wait ? 3000 : 10000);
            if (!wait) v.cntAt = n;
            v.busy = true;
            NET.rpc(wait ? "sd_wait" : "sd_lobby").then((r) => {
                if (V !== v) return;
                v.busy = false;
                if (r.err) return;
                if (!wait) {
                    Object.assign(me, r);
                    if ((v.back || null) !== (r.match || null)) { v.back = r.match; draw(); } // бой кончился без нас
                    showCounters();
                } else if (r.match) join(r.match);
                else if (r.idle && v.mode === "search") find(); // очередь забыла нас — встать снова
                else if (r.idle && v.mode === "room") mode("idle");
            }, () => { if (V === v) v.busy = false; });
        }
        function showCounters() {
            if (V.cnt && !V.cnt.destroyed && me && me.online !== undefined)
                V.cnt.text = t("online.counters", { n: me.online, s: me.search, f: me.fights });
        }

        // ── бой ─────────────────────────────────────────────────────────
        const mineDeck = () => { const d = deck(); return { h: d.hero, c: d.cards }; };
        async function find() {
            V.note = null;
            mode("search");
            const r = await ask("sd_find", { p_ver: NET.version(), p_deck: mineDeck() });
            if (!r) { if (V && V.mode === "search") mode("idle"); return; }
            if (r.match) join(r.match);
            else if (r.err) { mode("idle"); note(t("online.err." + r.err)); }
        }
        async function room() {
            closeModal();
            V.note = null;
            const r = await ask("sd_room", { p_ver: NET.version(), p_deck: mineDeck() });
            if (!r) return;
            if (r.match) join(r.match);
            else if (r.err) note(t("online.err." + r.err));
            else { V.code = r.code; mode("room"); }
        }
        function joinRoom() {
            askText({
                title: t("online.roomJoin"), hint: t("online.codeHint"), max: 6, upper: true,
                async ok(code) {
                    const r = await NET.rpc("sd_join", { p_ver: NET.version(), p_code: code, p_deck: mineDeck() }, 2);
                    if (r.err) return t("online.err." + r.err);
                    closeModal();
                    join(r.match);
                },
            });
        }
        async function cancel() {
            const r = await ask("sd_leave");
            if (r && r.match) join(r.match); // соперник нашёлся в последний миг
            else if (V) mode("idle");
        }
        async function join(id) {
            if (V.mode === "join") return;
            closeModal();
            if (V.builder) closeDeck();
            V.note = null;
            mode("join");
            const v = V;
            let M = null;
            try { M = await NET.loadMatch(id); } catch (e) { /* ниже */ }
            if (V !== v) return;
            const stop = (key) => { V.stay = true; V.back = M && M.state === "play" ? id : null; mode("idle"); note(t(key)); };
            if (!M) { stop("online.err.net"); return; }
            if (M.err || M.state !== "play") { stop("online.overAlready"); return; }
            if (M.ver !== NET.version()) { stop("online.otherVer"); return; }
            const foe = M.seat === 1 ? M.i2 : M.i1;
            if (NET.deckWhy({ hero: foe.h, cards: foe.c })) { // подделанная колода
                await ask("sd_finish", { p_match: id, p_winner: M.seat });
                if (V === v) { M.state = "done"; stop("online.foeDeck"); }
                return;
            }
            if (document.hidden && ctx.sfx) ctx.sfx("lvlUp");
            v.fight = true; // из очереди сервер нас уже вынул
            scenes.go("arena", { net: M });
        }

        // ── конструктор: сцена «Колода» с онлайн-колодой вместо G ───────
        function openDeck(d, tab) {
            const al = NET.store().album;
            let rest = []; // карты, не подошедшие новому герою: вернутся с прежним
            const E = {
                equip: globalThis.GAME_EQUIP.fresh(), settings: G.settings, uiReturn: null,
                deck: d.cards, collection: al.cards, captured: al.heroes, heroId: d.hero, starterId: d.hero,
                deckMinNow: () => NET.deckMin(E.heroId),
                heroDecksOf: () => ({ [E.heroId]: E.deck }),
                persistMeta() { NET.deckPut(Object.assign(d, { hero: E.heroId, cards: E.deck })); },
                saveRun() {},
                setHero(id) {
                    if (id === E.heroId || !al.heroes.includes(id)) return false;
                    const all = [...E.deck, ...rest];
                    E.heroId = id;
                    E.deck = all.filter((c) => NET.fitsHero(id, c)).slice(0, DECK_MAX);
                    const left = [...E.deck];
                    rest = all.filter((c) => { const i = left.indexOf(c); if (i >= 0) left.splice(i, 1); return i < 0; });
                    E.persistMeta();
                    return true;
                },
            };
            const online = {
                hp: HP, heroes,
                hint(el) { // под каждой правкой: годится ли колода
                    const why = whyText(d);
                    el.text = why || t("online.ready");
                    el.style.fill = why ? RED : GREEN;
                },
                extra(c) {
                    c.addChild(chip(ctx, { label: t("online.nameOf", { name: deckName(d) }), x: 1200, y: 6, onTap: () => renameDeck(d) }));
                },
            };
            V.deck = d;
            V.builder = globalThis.GAME_DECK.createDeckScene(Object.create(ctx, {
                G: { value: E }, scenes: { value: { go: closeDeck } }, deckOnline: { value: online },
            }));
            wipe();
            V.builder.enter();
            if (tab) V.builder.api.setTab(tab);
        }
        function closeDeck() {
            V.builder.exit();
            V.builder = null;
            if (!V.deck.cards.length) NET.deckDel(V.deck.id); // пустую не храним
            draw();
        }
        function newDeck() {
            const d = NET.deckPut({ hero: heroes()[0], cards: [], name: "" });
            pickDeck(d.id);
            openDeck(d, "heroes"); // сначала герой: он задаёт стихии
        }
        function pickDeck(id) { NET.store().active = id; NET.save(); }
        function copyDeck(d) {
            const c = NET.deckPut({ hero: d.hero, cards: [...d.cards], name: (d.name || heroTitle(d.hero)).slice(0, 20) + " 2" });
            pickDeck(c.id);
            draw();
        }
        function renameDeck(d) {
            askText({
                title: t("online.deckName"), hint: t("online.deckNameHint"), value: d.name || "", max: 24, empty: true,
                ok(s) {
                    d.name = s;
                    NET.deckPut(d);
                    closeModal();
                    if (V.builder) V.builder.enter(); else draw(); // пересобрать показ
                },
            });
        }

        // ── окна поверх экрана ──────────────────────────────────────────
        function closeModal() {
            if (!V || !V.modal) return;
            const m = V.modal;
            V.modal = null;
            if (m.el) m.el.remove();
            if (!m.node.destroyed) m.node.destroy({ children: true });
        }
        function openModal(title, hint, h, close) {
            closeModal();
            const node = new PIXI.Container(), W = 760;
            node.eventMode = "static";
            const dim = new PIXI.Graphics().rect(-3000, -2000, 7920, 5080).fill({ color: 0x000000, alpha: 0.7 });
            dim.eventMode = "static";
            dim.on("pointertap", close);
            const box = new PIXI.Graphics().roundRect(960 - W / 2, 520 - h / 2, W, h, 18)
                .fill({ color: 0x171310, alpha: 0.98 }).stroke({ width: 4, color: 0x8a7346 });
            box.eventMode = "static";
            node.addChild(dim, box);
            text(node, title, 960, 520 - h / 2 + 50, 36, GOLD, { max: W - 80 });
            if (hint) text(node, hint, 960, 520 - h / 2 + 88, 20, DIM, { ay: 0, wrap: W - 100 });
            ui.addChild(node);
            return (V.modal = { node, close, top: 520 - h / 2, bottom: 520 + h / 2, el: null });
        }
        const small = (c, label, x, y, onTap, hot, scale = 1) => c.addChild(button(ctx, {
            tex: hot ? "settings/abutton.png" : "settings/obutton.png", label, x, y, scale, fontSize: 24,
            labelColor: hot ? GOLD : PARCH, onTap }));
        // строка ввода: настоящее поле браузера поверх холста
        function askText(o) {
            const shut = () => { closeModal(); if (o.close) o.close(); };
            const m = openModal(o.title, o.hint, 340, shut), y = m.top + 178;
            m.node.addChild(new PIXI.Graphics().roundRect(700, y - 32, 520, 64, 10)
                .fill({ color: 0x0e0b09 }).stroke({ width: 3, color: 0x6b5c40 }));
            const err = text(m.node, o.err || "", 960, y + 52, 20, RED, { max: 680 });
            const el = m.el = document.createElement("input");
            Object.assign(el, { type: "text", value: o.value || "", maxLength: o.max, spellcheck: false, autocomplete: "off" });
            el.style.cssText = "position:fixed;box-sizing:border-box;border:0;outline:0;padding:0;background:transparent;"
                + "color:#f3e6c2;text-align:center;font-family:Kereru,serif;" + (o.upper ? "text-transform:uppercase;" : "");
            let busy = false;
            const go = async () => {
                const s = (o.upper ? el.value.toUpperCase() : el.value).trim();
                if (busy || (!s && !o.empty)) return;
                busy = true;
                let bad = null;
                try { bad = await o.ok(s); } catch (e) { bad = t("online.err.net"); }
                busy = false;
                if (bad && V && V.modal === m) { err.text = bad; fit(err, 680, 12); }
            };
            for (const ev of ["keydown", "keyup", "keypress"]) el.addEventListener(ev, (e) => {
                e.stopPropagation(); // клавиши поля — не игре
                if (ev !== "keydown") return;
                if (e.key === "Enter") go();
                if (e.key === "Escape") shut();
            });
            document.body.appendChild(el);
            m.box = { x: 710, y: y - 30, w: 500, h: 60, size: 30 };
            place();
            el.focus();
            el.select();
            small(m.node, t("online.ok"), 820, m.bottom - 46, go, true);
            small(m.node, t("online.cancel"), 1100, m.bottom - 46, shut);
        }
        function place() { // поле ввода — по месту на холсте при любом размере окна
            const m = V && V.modal;
            if (!m || !m.el) return;
            const r = ctx.app.canvas.getBoundingClientRect(), k = (r.width / ctx.app.screen.width) * ui.scale.x, b = m.box;
            const css = `${r.left + ui.x * (k / ui.scale.x) + b.x * k}|${r.top + ui.y * (k / ui.scale.y) + b.y * k}|${k}`;
            if (m.css === css) return;
            m.css = css;
            const [left, top] = css.split("|");
            Object.assign(m.el.style, { left: left + "px", top: top + "px", width: b.w * k + "px", height: b.h * k + "px", fontSize: b.size * k + "px" });
        }
        function friendModal() {
            const m = openModal(t("online.friend"), t("online.friendHint"), 330, closeModal);
            small(m.node, t("online.roomNew"), 820, m.bottom - 110, room, true);
            small(m.node, t("online.roomJoin"), 1100, m.bottom - 110, joinRoom, true);
            small(m.node, t("online.cancel"), 960, m.bottom - 44, closeModal);
        }
        function deleteModal(d) {
            const m = openModal(t("online.deleteAsk", { name: deckName(d) }), "", 210, closeModal);
            small(m.node, t("online.delete"), 820, m.bottom - 56, () => { closeModal(); NET.deckDel(d.id); draw(); }, true);
            small(m.node, t("online.cancel"), 1100, m.bottom - 56, closeModal);
        }

        // ── экран ───────────────────────────────────────────────────────
        function wipe() {
            if (root) { root.destroy({ children: true }); root = null; }
        }
        function draw() {
            if (!V || V.builder) return;
            wipe();
            V.timer = V.cnt = null;
            root = new PIXI.Container();
            root.eventMode = "static";
            root.addChild(dimBg(ctx, 0.85));
            for (const [tex, x, y] of [["panel6", LX, 507.5], ["panel7", RX, 526]]) {
                const s = new PIXI.Sprite(uiTex(`settings/${tex}.png`));
                s.anchor.set(0.5);
                s.position.set(x, y);
                s.eventMode = "none";
                root.addChild(s);
            }
            text(root, t("online.title"), LX, 56, 36, GOLD, { max: 290, stroke: 6 });
            drawLeft();
            ({ decks: drawDecks, top: drawTop, history: drawHistory })[V.tab]();
            for (const [key, x] of TABS) {
                const on = V.tab === key;
                root.addChild(button(ctx, { tex: on ? "settings/abutton2.png" : "settings/obutton2.png",
                    label: t("online.tab." + key), x, y: 50.5, fontSize: 24, labelColor: on ? GOLD : DIM,
                    onTap: () => { V.tab = key; V[key] = V[key + "At"] = null; draw(); } })); // списки — свежие
            }
            root.addChild(button(ctx, { tex: "settings/panel3.png", label: t("deck.back"), x: 960, y: 1040, fontSize: 24, onTap: back }));
            // окно поверх остаётся поверх
            if (V.modal) ui.addChildAt(root, ui.children.indexOf(V.modal.node)); else ui.addChild(root);
        }
        function drawLeft() {
            if (me) {
                const a = text(root, me.name, 0, 128, 36, GOLD, { ax: 0, max: 400 });
                const b = text(root, "#" + me.tag, 0, 131, 22, MUTED, { ax: 0 });
                a.x = LX - (a.width + 8 + b.width) / 2;
                b.x = a.x + a.width + 8;
                text(root, t("online.rating", { r: me.rating }) + "  ·  " + t("online.record", { w: me.wins, l: me.losses }), LX, 168, 21, DIM, { max: 540 });
                V.cnt = text(root, "", LX, 196, 18, DIM);
                showCounters();
                if (V.mode === "idle") root.addChild(chip(ctx, { label: t("online.rename"), x: LX - 75, y: 214, w: 150, onTap: () => askText({
                    title: t("online.rename"), hint: t("online.nameHint"), value: me.name, max: 16,
                    async ok(s) {
                        const r = await NET.rpc("sd_rename", { p_name: s }, 2);
                        if (r.err) return t("online.err." + r.err);
                        Object.assign(me, r);
                        closeModal();
                        draw();
                    } }) }));
            }
            const d = deck(), why = d && whyText(d);
            if (d) {
                face(root, d.hero, LX, 432, 0.95);
                text(root, deckName(d), LX, 622, 30, GOLD, { max: 520 });
                text(root, why || t("online.cards", { n: d.cards.length }) + "  ·  " + t("online.ready"), LX, 656, 20, why ? RED : GREEN, { max: 540 });
            } else if (me) text(root, t(heroes().length ? "online.noDeck" : "online.empty"), LX, 430, 24, DIM, { wrap: 480 });
            const big = (label, y, onTap, on = true) => {
                const b = button(ctx, { tex: "button_menu.png", label: label.toUpperCase(), x: LX, y, fontSize: 36, onTap: on ? onTap : null });
                b.alpha = on ? 1 : 0.45;
                root.addChild(b);
            };
            if (V.note) text(root, V.note.s, LX, 940, 20, V.note.color, { wrap: 540 });
            if (V.mode === "link" || V.mode === "join") text(root, t(V.mode === "link" ? "online.link" : "online.loading"), LX, 760, 28, PARCH, { max: 540 });
            else if (V.mode === "off") {
                text(root, t("online.err.net"), LX, 720, 26, RED, { max: 540 });
                big(t("online.retry"), 790, hello);
            } else if (V.mode === "search") {
                V.timer = text(root, "", LX, 730, 28, PARCH);
                big(t("online.cancel"), 800, cancel);
                text(root, t("online.searchHint"), LX, 884, 19, DIM, { wrap: 520 });
            } else if (V.mode === "room") {
                text(root, t("online.roomCode"), LX, 700, 20, DIM);
                text(root, V.code, LX, 742, 58, GOLD, { stroke: 7 });
                const copied = V.copied === V.code;
                root.addChild(chip(ctx, { label: t(copied ? "online.copied" : "online.copy"), x: LX - 100, y: 776, w: 200, active: copied,
                    onTap: async () => { if (await copy(V.code) && V && V.mode === "room") { V.copied = V.code; draw(); } } }));
                V.timer = text(root, "", LX, 838, 20, DIM);
                big(t("online.cancel"), 902, cancel);
            } else if (V.mode === "idle") {
                if (V.back) big(t("online.rejoin"), 745, () => { V.stay = false; join(V.back); });
                else {
                    big(t("online.find"), 735, find, !!d && !why);
                    big(t("online.friend"), 822, friendModal, !!d && !why);
                    if (!V.note) text(root, t("online.hpHint", { n: HP }) + "\n" + t("online.rankHint"), LX, 896, 19, DIM, { wrap: 520 });
                }
            }
        }
        function drawDecks() {
            const own = heroes(), sel = deck();
            const at = V.decksAt || 0; // прокрутка переживает перерисовку
            const pane = scrollPane(ctx, { x: 695, y: 110, w: 1160, h: 790,
                onScroll: () => { const s = pane.state; V.decksAt = s.t * (s.contentH - s.viewH); } });
            root.addChild(pane.node);
            const list = new PIXI.Container();
            const free = V.mode === "idle" || V.mode === "off"; // в поиске колоды не меняем
            const tiles = [...(own.length ? [null] : []), ...NET.decks()];
            tiles.forEach((d, i) => {
                const c = new PIXI.Container();
                c.position.set(116 + (i % 5) * 232, 156 + Math.floor(i / 5) * 352);
                if (d && sel && d.id === sel.id) c.addChild(new PIXI.Graphics().roundRect(-101, -146, 202, 292, 10).stroke({ width: 5, color: GOLD }));
                const s = new PIXI.Sprite(uiTex(d ? `heroes/${HEROES[d.hero].img}.png` : "card_multi_back.png"));
                s.anchor.set(0.5);
                s.scale.set(0.82);
                c.addChild(s);
                if (d) {
                    const why = whyText(d);
                    if (why) s.tint = 0x8f8f8f;
                    text(c, deckName(d), 0, 164, 21, sel && d.id === sel.id ? GOLD : DIM, { max: 222 });
                    text(c, why || t("online.cards", { n: d.cards.length }), 0, 189, 18, why ? RED : DIM, { max: 222 });
                } else {
                    s.tint = 0x777777;
                    text(c, "+", 0, -8, 130, GOLD, { stroke: 8 });
                    text(c, t("online.newDeck"), 0, 164, 21, DIM, { max: 222 });
                }
                c.eventMode = free ? "static" : "none";
                c.alpha = free || (d && sel && d.id === sel.id) ? 1 : 0.5;
                c.on("pointerover", () => s.scale.set(0.86));
                c.on("pointerout", () => s.scale.set(0.82));
                c.on("pointertap", () => {
                    if (ctx.sfx) ctx.sfx();
                    if (!d) newDeck();
                    else if (sel && d.id === sel.id) openDeck(d); // второй клик по выбранной — правка
                    else { pickDeck(d.id); draw(); }
                });
                list.addChild(c);
            });
            pane.setContent(list, 20 + Math.ceil(tiles.length / 5) * 352);
            pane.scrollBy(at);
            if (!own.length) text(root, t("online.empty"), RX, 480, 28, DIM, { wrap: 900 });
            if (!sel || !free) return;
            [["edit", () => openDeck(sel)], ["renameDeck", () => renameDeck(sel)], ["copyDeck", () => copyDeck(sel)], ["delete", () => deleteModal(sel)]]
                .forEach(([k, f], i) => small(root, t("online." + k), RX + (i - 1.5) * 265, 944, f, false, 0.95));
        }
        // список строк: load — запрос, row(c, строка, i) — рисует одну
        function drawList(key, fn, step, empty, row, head) {
            const r = V[key];
            if (!r) {
                text(root, t("online.link"), RX, 480, 26, MUTED);
                if (!me || V[key + "At"] > now()) return;
                V[key + "At"] = now() + 4000;
                ask(fn).then((x) => { if (x && !x.err && V) { V[key] = x; if (V.tab === key) draw(); } });
                return;
            }
            const items = r.top || r.list || [];
            if (!items.length) { text(root, t(empty), RX, 480, 26, DIM); return; }
            const y = head ? 150 : 120, pane = scrollPane(ctx, { x: 695, y, w: 1160, h: 950 - y, onScroll: () => {} });
            if (head) head(r);
            root.addChild(pane.node);
            const c = new PIXI.Container();
            items.forEach((x, i) => {
                const line = new PIXI.Container();
                line.position.set(0, i * step);
                line.addChild(new PIXI.Graphics().roundRect(4, 3, 1130, step - 6, 8).fill({ color: x.me ? 0x4a3a18 : 0x221c17, alpha: i % 2 && !x.me ? 0.45 : 0.85 }));
                row(line, x, i);
                c.addChild(line);
            });
            pane.setContent(c, items.length * step);
        }
        function drawTop() {
            drawList("top", "sd_top", 52, "online.topEmpty", (c, x, i) => {
                text(c, String(i + 1), 60, 26, 24, i < 3 ? GOLD : MUTED);
                const n = text(c, x.n, 120, 26, 24, x.me ? GOLD : PARCH, { ax: 0, max: 420 });
                text(c, "#" + x.t, 128 + n.width, 28, 18, MUTED, { ax: 0 });
                text(c, String(x.r), 780, 26, 24, GOLD);
                text(c, t("online.record", { w: x.w, l: x.l }), 980, 26, 19, DIM, { max: 280 });
            }, (r) => { if (r.place) text(root, t("online.place", { n: r.place, total: r.total }), RX, 126, 21, DIM); });
        }
        function drawHistory() {
            const ago = (s) => (s < 60 ? t("online.agoNow") : s < 3600 ? t("online.agoM", { n: Math.floor(s / 60) })
                : s < 86400 ? t("online.agoH", { n: Math.floor(s / 3600) }) : t("online.agoD", { n: Math.floor(s / 86400) }));
            drawList("history", "sd_history", 78, "online.histEmpty", (c, x) => {
                const key = x.win === null ? "draw" : x.win ? "win" : "lose";
                text(c, t("online.res." + key), 110, 39, 24, key === "win" ? GREEN : key === "lose" ? RED : MUTED, { max: 190 });
                if (HEROES[x.hero]) face(c, x.hero, 240, 39, 0.2);
                text(c, "—", 282, 39, 22, MUTED);
                if (HEROES[x.foe.h]) face(c, x.foe.h, 324, 39, 0.2);
                const n = text(c, x.foe.n, 372, 39, 24, PARCH, { ax: 0, max: 300 });
                text(c, "#" + x.foe.t, 380 + n.width, 41, 18, MUTED, { ax: 0 });
                text(c, x.mode === "ranked" ? (x.delta > 0 ? "+" : x.delta < 0 ? "−" : "") + Math.abs(x.delta) : t("online.friendly"), 860, 39, 22,
                    x.delta > 0 ? GREEN : x.delta < 0 ? RED : MUTED, { max: 180 });
                text(c, ago(x.ago), 1110, 39, 18, MUTED, { ax: 1 });
            });
        }
        function back() {
            if (V.mode === "search" || V.mode === "room") { cancel(); return; }
            scenes.go("menu");
        }

        const scene = {
            // p: { match } — открыть бой, { note: "twin" } — бой идёт в другой
            // вкладке, { match, fail } — бой прервался сбоем, вернуться в него
            enter(p) {
                const q = p || {};
                V = { tab: "decks", mode: "link", since: now(), pollAt: 0, off: [], want: q.match || null, stay: false,
                    note: null, modal: null, builder: null, code: "", busy: false, stop: NET.every(tick) };
                if (ctx.music) ctx.music("menu");
                ctx.worldContainer.visible = false;
                NET.albumSync();
                if (q.fail && (fails[q.match] = (fails[q.match] || 0) + 1) > 3) V.stay = true;
                if (q.note === "twin") V.stay = true;
                if (V.stay) V.want = null;
                hello();
                if (q.note === "twin") V.note = { s: t("online.twin"), color: RED };
            },
            exit() {
                const v = V;
                closeModal();
                if (v.builder) { v.builder.exit(); v.builder = null; }
                v.stop();
                for (const f of v.off) f();
                if (!v.fight && (v.mode === "search" || v.mode === "room")) NET.rpc("sd_leave").catch(() => {});
                V = null;
                wipe();
            },
            update(ticker) {
                if (!V) return;
                place();
                if (V.modal) { if (ctx.input.wasPressed("Escape")) V.modal.close(); return; }
                if (V.builder) { V.builder.update(ticker); return; }
                if (ctx.input.wasPressed("Escape")) back();
            },
            api: { state: () => V && { mode: V.mode, tab: V.tab, note: V.note && V.note.s, code: V.code, back: V.back || null,
                modal: !!V.modal, builder: !!V.builder, me: me && { ...me } }, builder: () => V && V.builder && V.builder.api },
        };
        return scene;
    }
    globalThis.GAME_ONLINE = { createOnlineScene };
})();
