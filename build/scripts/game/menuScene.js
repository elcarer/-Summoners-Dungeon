// СЦЕНЫ «МЕНЮ» и «ВЫБОР ГЕРОЯ» — часть main.js (W64), по образцу
// deckScene/rewardScene: установщик получает общий контекст ctx
// (музыка/текстуры/ui/сцены/G). Подъём забега «Продолжить» —
// ctx.applySavedRun (живёт в main.js рядом с остальной сохранностью).
(function () {
    function createMenuScene(ctx) {
        const { scenes, G, ui, uiTex } = ctx;
        const gameMusic = ctx.music; // музыка сцены: "menu"
        const t = (k, v) => GAME_LOC.t(k, v); // строки — как в main.js
        // ── Сцена «Меню» ───────────────────────────────────────────────────
        let menuRoot = null;
        let menuIntro = null; // тикер появления стартового экрана (W21)
        let menuSeenOnce = false; // W123: интро играет только при первом
            // входе в меню после загрузки страницы (выход из игры — мгновенно)
        const T = (text, size, fill, opts = {}) => new PIXI.Text({
            text, style: { fontFamily: "Kereru", fontSize: size, fill, ...opts },
        });
        const fit = globalThis.GAME_UI.fit;
        function menuButton(texName, label, x, y, scale, onTap, fontSize = 45) {
            return globalThis.GAME_UI.button(ctx, { tex: texName, label, x, y, scale, onTap, fontSize });
        }
        // W370: запуск «Новой игры» с выбранной стартовой колодой героя:
        // свежий забег (сейв с нуля), тёмный экран генерации мира и
        // «огненное кольцо» поверх готового мира (W122/W94/W60 — вынесено
        // из выбора героя, когда появился выбор колоды)
        let startingNewGame = false;
        async function startNewGame(heroId, deckKey) {
            if (startingNewGame) return;
            startingNewGame = true;
            GAME_META.clearRun();
            G.resetRun(heroId, deckKey);
            G.saveRun(); // свежий забег сразу сохранён
            const gen = new PIXI.Container();
            const dark = new PIXI.Graphics()
                .rect(-3000, -2000, 8000, 6000).fill(0x000000);
            dark.eventMode = "static";
            dark.hitArea = new PIXI.Rectangle(-3000, -2000, 8000, 6000);
            gen.addChild(dark);
            const genT = new PIXI.Text({
                text: t("menu.genWorld"),
                style: { fontFamily: "monospace", fontSize: 18,
                    fill: 0xcfc4a6 },
            });
            genT.anchor.set(0.5);
            genT.position.set(960, 540);
            gen.addChild(genT);
            ctx.ui.addChild(gen);
            const frame = () =>
                new Promise((r) => requestAnimationFrame(r));
            await frame(); await frame(); // экран отрисован
            scenes.go("world"); // генерация идёт за тёмным экраном
            await frame();
            // корень сцены мира добавился на ui ПОЗЖЕ экрана —
            // HUD был бы поверх тёмного; поднимаем экран НАД HUD:
            // чистый тёмный экран, как при загрузке ресурсов
            // (просил юзер W122; тот же приём, что ringUp, W60)
            ctx.ui.addChild(gen);
            // «огненное кольцо» — двухфазный «прожиг» (W94/W60):
            // первая половина сжигает экран генерации, вторая
            // открывает мир. Бандл не загрузился — экран просто
            // убирается
            const FX = globalThis.GAME_FX;
            const fx = FX && FX.available
                ? FX.spawn(ctx.ui, "transitions/burn-away",
                    { x: 0, y: 0, size: 1080 })
                : null;
            if (fx) {
                G.world.ringUp = true; // вход мира поднимет
                    // кольцо над своим HUD (как descentFx, W60)
                setTimeout(() => gen.destroy({ children: true }),
                    1250); // кольцо сузилось (CLOSE ≈ 1.2с эффекта)
            } else {
                gen.destroy({ children: true });
            }
        }
        scenes.add("menu", {
            enter() {
                gameMusic("menu");
                menuRoot = new PIXI.Container();
                menuRoot.eventMode = "static";
                const bg = new PIXI.Sprite(uiTex("bg_corridor_1.png"));
                const s = Math.max(1920 / bg.texture.width, 1080 / bg.texture.height);
                bg.scale.set(s);
                bg.position.set((1920 - bg.texture.width * s) / 2, (1080 - bg.texture.height * s) / 2);
                menuRoot.addChild(bg);

                // Поверх коридора проявляется фон с картами (арт юзера
                // images/ui/start_cards.png): медленное появление с мягким
                // наездом камеры — см. интро-анимацию ниже (W21)
                const cardsBg = new PIXI.Sprite(uiTex("start_cards.png"));
                const cs = Math.max(1920 / cardsBg.texture.width, 1080 / cardsBg.texture.height);
                cardsBg.anchor.set(0.5);
                cardsBg.position.set(960, 540);
                cardsBg.scale.set(cs * 1.06);
                cardsBg.alpha = 0;
                cardsBg.eventMode = "none";
                menuRoot.addChild(cardsBg);

                // Заголовка кодом больше нет — название вшито в новый титульный
                // арт bg_corridor_1 (просил юзер W116). Кнопки 274×77 — В ОДНУ
                // СТРОКУ ВНИЗУ ЭКРАНА (просил юзер W120 по скрину: две колонки
                // выглядели несимметрично): ряд симметричен относительно 960,
                // y=1000 (нижний край 1038, до строки «до встречи» на 1059 не
                // доходит). W228: шестая кнопка «Загрузить» (слоты сохранений)
                // — шаг 300, центры 210/510/810/1110/1410/1710.
                // «Войти» заменён парой «Продолжить»/«Новая игра» (просил юзер):
                // продолжить можно сохранённый забег (sd_run, пишет G.saveRun),
                // новая игра снимает сейв и начинает с 1-го этажа. Кнопки — в
                // натуральном размере спрайта 274×77 (просил юзер).
                const BX = (k) => 960 + (k - 2.5) * 300;
                const menuInfo = [];
                const addMenuBtn = (label, x, y, onTap) => {
                    const b = menuButton("button_menu.png", label, x, y, 1, onTap, 45);
                    const txt = b.children.find((n) => n.style);
                    const sp = b.userData.sprite;
                    menuInfo.push({
                        label, x, y, scale: sp.scale.x,
                        fontSize: txt ? txt.style.fontSize : null,
                        // ширина спрайта в экранных пикселях (тест базы 1920×1080)
                        physW: Math.round(sp.texture.width * sp.scale.x * ui.scale.x),
                    });
                    menuRoot.addChild(b);
                    return b;
                };
                const contEnabled = !!GAME_META.loadRun();
                const bCont = addMenuBtn(t("menu.continue"), BX(0), 1000, () => {
                    const r = GAME_META.loadRun();
                    if (!contEnabled || !r) return;
                    ctx.applySavedRun(r); // поднятие забега — см. applySavedRun
                });
                const bNew = addMenuBtn(t("menu.newGame"), BX(1), 1000, () => {
                    // герой задаёт стихию/стартовую колоду/жизни базы —
                    // сначала выбор героя (юзер)
                    scenes.go("heroPick");
                });
                // «Загрузить» (W228): экран 10 слотов сохранений в окне
                // настроек; пустые слоты — кнопка приглушена и молчит
                const loadEnabled = GAME_META.hasSlots();
                const bLoad = addMenuBtn(t("menu.load"), BX(2), 1000, (e) => {
                    // Shift+«Загрузить» — сразу из файла save.json в корне игры
                    if (globalThis.GAME_UI.isShift(e)) {
                        G.loadFile().then((ok) => {
                            if (!ok) console.warn("Файл сохранения не загружен");
                        });
                        return;
                    }
                    if (!loadEnabled) return;
                    G.uiReturn = null;
                    G.uiSlots = "load";
                    globalThis.GAME_SETTINGS_SCENE.captureSettingsBg(ctx);
                    scenes.go("settings");
                });
                const bDeck = addMenuBtn(t("menu.deck"), BX(3), 1000, () => scenes.go("deck"));
                const bSet = addMenuBtn(t("menu.settings"), BX(4), 1000, () => {
                    // сзади настроек — затенённое меню (снимок живой сцены, юзер)
                    globalThis.GAME_SETTINGS_SCENE.captureSettingsBg(ctx);
                    scenes.go("settings");
                });
                const bExit = addMenuBtn(t("menu.exit"), BX(5), 1000, () => {
                    // выйти по-настоящему: в Electron window.close() закрывает
                    // окно (и приложение), браузер обычно запрещает закрытие
                    // вкладки, открытой не скриптом — тогда остаётся «До встречи»
                    try { window.close(); } catch (e) { /* блокировка браузера */ }
                    setTimeout(() => {
                        if (menuRoot && !window.closed)
                            menuRoot.userData.bye.visible = true;
                    }, 250);
                });
                // «Онлайн-игра» (W446) — над рядом, по центру, под названием
                const bNet = addMenuBtn(t("menu.online"), 960, 905, () => scenes.go("online"));
                // хендл для смоука: подписи/размеры кнопок, заголовок, нажатие
                window.__GAME.menu = {
                    buttons: () => menuInfo.map((b) => ({ ...b })),
                    titles: () => [], // заголовка кодом нет — вшит в арт (W116)
                    texts: () => menuRoot.children.filter((n) => n.text).map((n) => n.text),
                    continueEnabled: () => contEnabled,
                    loadEnabled: () => loadEnabled,
                    press(name, ev) {
                        const b = name === "continue" ? bCont : name === "newGame" ? bNew
                            : name === "load" ? bLoad : null;
                        if (b) b.emit("pointertap", ev || {});
                    },
                    // тест-хук W22: узел кнопки меню (свечение addGlow)
                    btn(name) {
                        return name === "continue" ? bCont
                            : name === "newGame" ? bNew
                            : name === "load" ? bLoad
                            : name === "deck" ? bDeck
                            : name === "settings" ? bSet
                            : name === "exit" ? bExit
                            : name === "online" ? bNet : null;
                    },
                    intro: () => ({
                        t: Math.round(introT * 100) / 100, done: !!introDone,
                        cards: {
                            alpha: Math.round(cardsBg.alpha * 100) / 100,
                            scale: Math.round(cardsBg.scale.x * 1000) / 1000,
                        },
                        items: reveals.map((r) => Math.round(r.node.alpha * 100) / 100),
                    }),
                };

                const bye = T(t("menu.bye"), 33, 0xffe2a8, { stroke: { color: 0x1c1207, width: 8 } });
                bye.anchor.set(0.5);
                bye.position.set(960, 1059);
                bye.visible = false;
                bye.eventMode = "none";
                menuRoot.addChild(bye);
                menuRoot.userData = { bye };
                const ver = T("openbeta 0.4.0", 21, 0x8a7c5e);
                ver.position.set(18, 1050);
                ver.eventMode = "none";
                menuRoot.addChild(ver);
                ui.addChild(menuRoot);
                ctx.worldContainer.visible = false;

                // ── Появление стартового экрана (W21, просил юзер) ─────────
                // Сначала виден только коридор; поверх плавно проявляется
                // фон с картами (fade + мягкий наезд камеры 1.06 → 1);
                // затем по очереди проявляются кнопки и версия
                // (fade + лёгкий подъём). Кликабельны с первого кадра.
                // W123 (юзер): интро — ТОЛЬКО при загрузке/включении игры
                // (первый вход в меню за жизнь страницы); выход в меню
                // из игры строит всё мгновенно, без задержек.
                const playIntro = !menuSeenOnce;
                menuSeenOnce = true;
                const reveals = []; // { node, by, delay, dur, dy, a1 }
                const reveal = (node, delay, dur, dy = 0, a1 = 1) => {
                    node.alpha = 0;
                    node.y += dy;
                    reveals.push({ node, by: node.y - dy, delay, dur, dy, a1 });
                };
                let introT = 0, introDone = false;
                if (playIntro) {
                    reveal(bNet, 1.6, 0.5, 18);
                    reveal(bCont, 1.75, 0.5, 18, contEnabled ? 1 : 0.45);
                    reveal(bNew, 1.87, 0.5, 18);
                    reveal(bLoad, 1.99, 0.5, 18, loadEnabled ? 1 : 0.45);
                    reveal(bDeck, 2.11, 0.5, 18);
                    reveal(bSet, 2.23, 0.5, 18);
                    reveal(bExit, 2.35, 0.5, 18);
                    reveal(ver, 2.5, 0.4);
                    const CARD_DELAY = 0.15, CARD_DUR = 1.35;
                    const smooth = (k) => k * k * (3 - 2 * k); // мягкий ease
                    menuIntro = () => {
                        // закончилось в прошлый кадр — снимаем отдельным вызовом
                        // (удаление из тикера прямо во время его же вызова
                        // зависит от внутренностей Ticker, не рискуем)
                        if (introDone) {
                            ctx.app.ticker.remove(menuIntro);
                            menuIntro = null;
                            return;
                        }
                        introT += Math.min(ctx.app.ticker.deltaMS, 100) / 1000;
                        const kc = Math.min(1, Math.max(0, (introT - CARD_DELAY) / CARD_DUR));
                        const ec = smooth(kc);
                        cardsBg.alpha = ec;
                        cardsBg.scale.set(cs * (1.06 - 0.06 * ec));
                        for (const r of reveals) {
                            const k = Math.min(1, Math.max(0, (introT - r.delay) / r.dur));
                            const e = smooth(k);
                            r.node.alpha = r.a1 * e;
                            r.node.y = r.by + r.dy * (1 - e);
                        }
                        introDone = kc >= 1
                            && reveals.every((r) => introT >= r.delay + r.dur);
                    };
                    ctx.app.ticker.add(menuIntro);
                } else {
                    cardsBg.alpha = 1;
                    cardsBg.scale.set(cs); // финальный масштаб, без наезда 1.06
                    bCont.alpha = contEnabled ? 1 : 0.45; // приглушение недоступного «Продолжить»
                    bLoad.alpha = loadEnabled ? 1 : 0.45; // и «Загрузить» без слотов
                    introDone = true; // хук intro() честно рапортует done
                }
            },
            exit() {
                window.__GAME.menu = null; // кнопки умерли вместе с root
                if (menuIntro) { ctx.app.ticker.remove(menuIntro); menuIntro = null; }
                if (menuRoot) { menuRoot.destroy({ children: true }); menuRoot = null; }
            },
        });

        // ── Сцена «Выбор героя» (новая игра) ──────────────────────────────
        // Герой задаёт жизни базы в бою, стихии колоды (и стартовую
        // колоду) и особую способность (просил юзер). Карточки — полные
        // лица юзера images/heroes/<img>.png 230×338; подписи под ними.
        // «Назад» здесь и в выборе колоды — внизу по центру, как в остальных
        // меню (W398, юзер): место кнопки одно, панели кончаются над ней
        const PICK_BACK = { x: 960, y: 1017 };
        let epRoot = null;
        scenes.add("heroPick", {
            enter() {
                gameMusic("menu");
                startingNewGame = false; // «Назад» из выбора колоды — снова можно
                epRoot = new PIXI.Container();
                epRoot.eventMode = "static";
                // фон выбора героя — картинка юзера images/ui/start_back.png
                // (1920×1080, карта мира); лёгкое затемнение — только чтобы
                // карточки героев и заголовок читались
                const bg = new PIXI.Sprite(uiTex("start_back.png"));
                const s = Math.max(1920 / bg.texture.width, 1080 / bg.texture.height);
                bg.scale.set(s);
                bg.position.set((1920 - bg.texture.width * s) / 2, (1080 - bg.texture.height * s) / 2);
                epRoot.addChild(bg);
                const dim = new PIXI.Graphics();
                dim.rect(-3000, -2000, 7920, 5080);
                dim.fill({ color: 0x000000, alpha: 0.22 });
                epRoot.addChild(dim);

                const title = T(t("menu.pickHero"), 96, 0xf0c96a,
                    { stroke: { color: 0x241505, width: 9 } });
                title.anchor.set(0.5, 0);
                title.position.set(960, 8);
                title.eventMode = "none";
                epRoot.addChild(title);
                const sub = T(t("menu.pickHeroSub"), 30, 0xd8c79d,
                    { stroke: { color: 0x1c1207, width: 7 } }); // обводка — читается на пёстрой карте
                sub.anchor.set(0.5, 0);
                sub.position.set(960, 112);
                sub.eventMode = "none";
                epRoot.addChild(sub);

                const cards = [];
                // Сетка 3×2 (просил юзер): 5 стартовых героев + пустой слот
                // под будущего героя следующей стихии. Панель 410×392,
                // ряды y=356/770, колонны x=480/960/1440; низ — 966, ниже «Назад»
                const PW = 410, PH = 392, GAPX = 70;
                const colX = (k) => 960 + (k % 3 - 1) * (PW + GAPX);
                const rowY = (k) => k < 3 ? 356 : 770;
                GAME_DATA.HERO_ORDER.forEach((id, k) => {
                    const h = GAME_DATA.HEROES[id];
                    const cx = colX(k);
                    const cy = rowY(k);
                    const c = new PIXI.Container();
                    c.position.set(cx, cy);
                    const panel = new PIXI.Graphics();
                    panel.roundRect(-PW / 2, -PH / 2, PW, PH, 22);
                    panel.fill({ color: 0x171310, alpha: 0.94 });
                    panel.stroke({ width: 4, color: 0x6b5c40 });
                    c.addChild(panel);
                    const face = new PIXI.Sprite(uiTex(`heroes/${h.img}.png`));
                    face.anchor.set(0.5, 0);
                    face.scale.set(0.65); // 230×338 → ~150×220
                    face.position.set(0, -183);
                    c.addChild(face);
                    const name = T(t(`hero.${id}.name`), 36, 0xf0c96a,
                        { stroke: { color: 0x241505, width: 6 } });
                    name.anchor.set(0.5, 0);
                    name.position.set(0, 44);
                    name.eventMode = "none";
                    c.addChild(name);
                    const statLine = T(
                        `${t("hero.baseLine", { n: h.baseHp })}   ·   ${
                            t("hero.elemLine", { elems: h.elems.map((e) => t("elem." + e)).join(", ") })
                        }`,
                        20, 0xd8c79d);
                    statLine.anchor.set(0.5, 0);
                    statLine.position.set(0, 90);
                    statLine.eventMode = "none";
                    c.addChild(statLine);
                    const abil = T(t("hero.abilityLabel", { text: t(`hero.${id}.ability`) }),
                        19, 0xbfd489, { wordWrap: true, wordWrapWidth: 372, align: "center" });
                    abil.anchor.set(0.5, 0);
                    abil.position.set(0, 122);
                    abil.eventMode = "none";
                    c.addChild(abil);
                    c.eventMode = "static";
                    // подсветка наведения — отдельная рамка с альфой (повторный
                    // Graphics.stroke дописывает команду, а не заменяет её)
                    const glow = new PIXI.Graphics();
                    glow.roundRect(-PW / 2, -PH / 2, PW, PH, 22);
                    glow.stroke({ width: 5, color: 0xf0c96a });
                    glow.alpha = 0;
                    c.addChild(glow);
                    c.on("pointerover", () => { glow.alpha = 1; });
                    c.on("pointerout", () => { glow.alpha = 0; });
                    // W370: после выбора героя — выбор стартовой колоды
                    // (одна из трёх у героя); запуск игры — оттуда
                    c.on("pointertap", () => {
                        if (ctx.sfx) ctx.sfx();
                        scenes.go("deckPick", id);
                    });
                    epRoot.addChild(c);
                    cards.push({ id, node: c, x: cx, y: cy });
                });
                // Пустой слот под героя следующей стихии (просил юзер):
                // приглушённая рамка с «?», без кликов — только пока героев
                // меньше шести (сетка 3×2); Тордин занял свой слот
                if (GAME_DATA.HERO_ORDER.length < 6) {
                    const c = new PIXI.Container();
                    c.position.set(colX(5), rowY(5));
                    const panel = new PIXI.Graphics();
                    panel.roundRect(-PW / 2, -PH / 2, PW, PH, 22);
                    panel.fill({ color: 0x171310, alpha: 0.72 });
                    panel.stroke({ width: 4, color: 0x6b5c40, alpha: 0.6 });
                    c.addChild(panel);
                    const q = T("?", 150, 0x6b5c40);
                    q.anchor.set(0.5);
                    q.position.set(0, -40);
                    q.eventMode = "none";
                    c.addChild(q);
                    const soon = T(t("menu.pickHeroSoon"), 22, 0x8c7f60);
                    soon.anchor.set(0.5, 0);
                    soon.position.set(0, 96);
                    soon.eventMode = "none";
                    c.addChild(soon);
                    c.eventMode = "none";
                    epRoot.addChild(c);
                }
                epRoot.addChild(menuButton("button_menu.png", t("settings.back"),
                    PICK_BACK.x, PICK_BACK.y, 1, () => scenes.go("menu")));
                window.__GAME.heroPick = {
                    options: () => cards.map((c) => ({ id: c.id, x: c.x, y: c.y })),
                    pick(heroId) {
                        const c = cards.find((x) => x.id === heroId);
                        if (c) c.node.emit("pointertap");
                    },
                };
                ui.addChild(epRoot);
                ctx.worldContainer.visible = false;
            },
            // Эскейп = «Назад», как в колоде и настройках (W398, юзер)
            update() { if (ctx.input.wasPressed("Escape")) scenes.go("menu"); },
            exit() {
                window.__GAME.heroPick = null;
                if (epRoot) { epRoot.destroy({ children: true }); epRoot = null; }
            },
        });

        // ── Сцена «Выбор стартовой колоды» (W370) ─────────────────────────
        // После выбора героя при «Новой игре»: три стартовые колоды героя.
        // В панели колоды — название, описание и состав списком («2×» +
        // имя карты). Наведение на название карты показывает её спрайт в
        // полном размере (230×338, натуральный размер текстуры) в правой
        // колонке; без наведения там лицо героя. Клик по колоде/кнопке —
        // старт новой игры именно с её картами.
        let dpRoot = null;
        scenes.add("deckPick", {
            enter(heroArg) {
                gameMusic("menu");
                startingNewGame = false;
                const HEROES = GAME_DATA.HEROES;
                const hero = HEROES[heroArg] || HEROES[GAME_DATA.HERO_ORDER[0]];
                const deckKeys = (GAME_DATA.HERO_STARTER_DECKS || {})[hero.id] || [];
                dpRoot = new PIXI.Container();
                dpRoot.eventMode = "static";
                const bg = new PIXI.Sprite(uiTex("start_back.png"));
                const s = Math.max(1920 / bg.texture.width, 1080 / bg.texture.height);
                bg.scale.set(s);
                bg.position.set((1920 - bg.texture.width * s) / 2, (1080 - bg.texture.height * s) / 2);
                dpRoot.addChild(bg);
                const dim = new PIXI.Graphics();
                dim.rect(-3000, -2000, 7920, 5080);
                dim.fill({ color: 0x000000, alpha: 0.34 });
                dpRoot.addChild(dim);

                const title = T(t("menu.pickDeck"), 84, 0xf0c96a,
                    { stroke: { color: 0x241505, width: 9 } });
                title.anchor.set(0.5, 0);
                title.position.set(960, 16);
                title.eventMode = "none";
                fit(title, 1450, 46);
                dpRoot.addChild(title);
                const sub = T(t("menu.pickDeckSub", { hero: t(`hero.${hero.id}.name`) }),
                    30, 0xd8c79d, { stroke: { color: 0x1c1207, width: 7 } });
                sub.anchor.set(0.5, 0);
                sub.position.set(960, 112);
                sub.eventMode = "none";
                dpRoot.addChild(sub);

                // правая колонка — витрина: лицо героя, при наведении на
                // карту — её спрайт в полном размере (230×338, scale 1)
                const PV_X = 1776, PV_Y = 492;
                const pvPlate = new PIXI.Graphics();
                pvPlate.roundRect(PV_X - 130, PV_Y - 192, 260, 384, 20);
                pvPlate.fill({ color: 0x171310, alpha: 0.86 });
                pvPlate.stroke({ width: 4, color: 0x6b5c40 });
                pvPlate.eventMode = "none";
                dpRoot.addChild(pvPlate);
                const heroFace = new PIXI.Sprite(uiTex(`heroes/${hero.img}.png`));
                heroFace.anchor.set(0.5);
                heroFace.position.set(PV_X, PV_Y);
                heroFace.eventMode = "none";
                dpRoot.addChild(heroFace);
                const preview = new PIXI.Sprite();
                preview.anchor.set(0.5);
                preview.position.set(PV_X, PV_Y);
                preview.visible = false;
                preview.eventMode = "none";
                dpRoot.addChild(preview);
                let previewId = null;
                const showPreview = (id) => {
                    const def = GAME_DATA.CARDS[id];
                    if (!def || !def.img) return;
                    preview.texture = uiTex(`cards/${def.img}.png`);
                    preview.scale.set(1); // натуральный размер спрайта 230×338
                    preview.visible = true;
                    heroFace.visible = false;
                    previewId = id;
                };
                const hidePreview = () => {
                    preview.visible = false;
                    heroFace.visible = true;
                    previewId = null;
                };
                const hoverHint = T(t("menu.pickDeckHover"), 20, 0xd8c79d,
                    { wordWrap: true, wordWrapWidth: 236, align: "center",
                        stroke: { color: 0x1c1207, width: 5 } }); // обводка — читается на облаках
                hoverHint.anchor.set(0.5, 0);
                hoverHint.position.set(PV_X, PV_Y + 206);
                hoverHint.eventMode = "none";
                dpRoot.addChild(hoverHint);

                const PW = 520, PH = 742, PANEL_Y = 554; // низ — 925, ниже подсказка и «Назад»
                const COL_X = [284, 828, 1372];
                const decks = [];
                deckKeys.slice(0, 3).forEach((key, k) => {
                    const deck = GAME_DATA.STARTER_DECKS[key] || [];
                    const cx = COL_X[k];
                    const c = new PIXI.Container();
                    c.position.set(cx, PANEL_Y);
                    const panel = new PIXI.Graphics();
                    panel.roundRect(-PW / 2, -PH / 2, PW, PH, 22);
                    panel.fill({ color: 0x171310, alpha: 0.94 });
                    panel.stroke({ width: 4, color: 0x6b5c40 });
                    c.addChild(panel);
                    const nameT = T(t(`starter.${key}.name`), 38, 0xf0c96a,
                        { stroke: { color: 0x241505, width: 6 } });
                    nameT.anchor.set(0.5, 0);
                    nameT.position.set(0, -PH / 2 + 22);
                    nameT.eventMode = "none";
                    fit(nameT, PW - 44, 22);
                    c.addChild(nameT);
                    const descT = T(t(`starter.${key}.desc`), 23, 0xd8c79d,
                        { wordWrap: true, wordWrapWidth: PW - 56, align: "center" });
                    descT.anchor.set(0.5, 0);
                    descT.position.set(0, nameT.y + nameT.height + 6);
                    descT.eventMode = "none";
                    c.addChild(descT);
                    const sepY = descT.y + descT.height + 12;
                    const sep = new PIXI.Graphics();
                    sep.moveTo(-PW / 2 + 26, sepY).lineTo(PW / 2 - 26, sepY);
                    sep.stroke({ width: 2, color: 0x6b5c40 });
                    sep.eventMode = "none";
                    c.addChild(sep);
                    // состав колоды: уникальные карты в порядке колоды, «2×» + имя
                    const counts = new Map();
                    for (const id of deck) counts.set(id, (counts.get(id) || 0) + 1);
                    const rows = [];
                    let ry = sepY + 16;
                    for (const [id, n] of counts) {
                        const row = new PIXI.Container();
                        row.position.set(0, ry + 17);
                        const bgRow = new PIXI.Graphics();
                        bgRow.roundRect(-PW / 2 + 16, -17, PW - 32, 34, 8);
                        bgRow.fill({ color: 0xffffff, alpha: 0.04 });
                        bgRow.eventMode = "none";
                        row.addChild(bgRow);
                        const hlRow = new PIXI.Graphics();
                        hlRow.roundRect(-PW / 2 + 16, -17, PW - 32, 34, 8);
                        hlRow.fill({ color: 0xf0c96a, alpha: 0.16 });
                        hlRow.visible = false;
                        hlRow.eventMode = "none";
                        row.addChild(hlRow);
                        const cnt = T(n + "×", 23, 0xf0c96a);
                        cnt.anchor.set(0, 0.5);
                        cnt.position.set(-PW / 2 + 30, 0);
                        cnt.eventMode = "none";
                        row.addChild(cnt);
                        const nm = T(t(`card.${id}.name`), 23, 0xf3e6c2);
                        nm.anchor.set(0, 0.5);
                        nm.position.set(-PW / 2 + 78, 0);
                        nm.eventMode = "none";
                        fit(nm, PW - 78 - 34, 15);
                        row.addChild(nm);
                        row.eventMode = "static";
                        row.cursor = "pointer";
                        row.hitArea = new PIXI.Rectangle(-PW / 2 + 16, -17, PW - 32, 34);
                        row.on("pointerover", () => {
                            hlRow.visible = true;
                            showPreview(id);
                        });
                        row.on("pointerout", () => {
                            hlRow.visible = false;
                            if (previewId === id) hidePreview();
                        });
                        // клик по строке — только превью, игру не запускает
                        row.on("pointertap", (e) => {
                            if (e && e.stopPropagation) e.stopPropagation();
                            showPreview(id);
                        });
                        c.addChild(row);
                        rows.push({
                            id, count: n, name: t(`card.${id}.name`),
                            node: row, x: cx, y: PANEL_Y + row.position.y,
                        });
                        ry += 37;
                    }
                    const startBtn = globalThis.GAME_UI.button(ctx, {
                        tex: "button_menu.png", label: t("menu.pickDeckStart"),
                        x: 0, y: PH / 2 - 58, scale: 1,
                        onTap: (e) => {
                            if (e && e.stopPropagation) e.stopPropagation();
                            startNewGame(hero.id, key);
                        },
                    });
                    c.addChild(startBtn);
                    // подсветка наведения — отдельная рамка с альфой
                    const glow = new PIXI.Graphics();
                    glow.roundRect(-PW / 2, -PH / 2, PW, PH, 22);
                    glow.stroke({ width: 5, color: 0xf0c96a });
                    glow.alpha = 0;
                    glow.eventMode = "none";
                    c.addChild(glow);
                    c.eventMode = "static";
                    c.on("pointerover", () => { glow.alpha = 1; });
                    c.on("pointerout", () => { glow.alpha = 0; });
                    c.on("pointertap", () => {
                        if (ctx.sfx) ctx.sfx();
                        startNewGame(hero.id, key);
                    });
                    dpRoot.addChild(c);
                    decks.push({
                        key, x: cx, y: PANEL_Y, node: c, rows, startBtn,
                        name: t(`starter.${key}.name`),
                        desc: t(`starter.${key}.desc`),
                    });
                });

                const hint = T(t("menu.pickDeckHint"), 26, 0xd8c79d,
                    { stroke: { color: 0x1c1207, width: 6 } });
                hint.anchor.set(0.5);
                hint.position.set(960, 951);
                hint.eventMode = "none";
                dpRoot.addChild(hint);

                const backBtn = menuButton("button_menu.png", t("settings.back"),
                    PICK_BACK.x, PICK_BACK.y, 1, () => scenes.go("heroPick"));
                dpRoot.addChild(backBtn);

                window.__GAME.deckPick = {
                    hero: () => hero.id,
                    options: () => decks.map((d) => ({
                        key: d.key, name: d.name, desc: d.desc,
                        x: d.x, y: d.y,
                        button: { x: d.x, y: d.y + PH / 2 - 58 },
                        total: d.rows.reduce((n, r) => n + r.count, 0),
                        cards: d.rows.map((r) => ({
                            id: r.id, count: r.count, name: r.name, x: r.x, y: r.y,
                        })),
                    })),
                    pick(key) {
                        const d = decks.find((x) => x.key === key);
                        if (d) d.node.emit("pointertap");
                    },
                    button(key) {
                        const d = decks.find((x) => x.key === key);
                        if (d) d.startBtn.emit("pointertap");
                    },
                    hover(key, cardId) {
                        const d = decks.find((x) => x.key === key);
                        const r = d && d.rows.find((x) => x.id === cardId);
                        if (r) r.node.emit("pointerover");
                        return !!r;
                    },
                    unhover(key, cardId) {
                        const d = decks.find((x) => x.key === key);
                        const r = d && d.rows.find((x) => x.id === cardId);
                        if (r) r.node.emit("pointerout");
                        return !!r;
                    },
                    preview: () => ({
                        id: previewId,
                        visible: preview.visible,
                        w: preview.texture ? preview.texture.width : 0,
                        h: preview.texture ? preview.texture.height : 0,
                        scale: preview.scale.x,
                        x: preview.x, y: preview.y,
                        heroFace: heroFace.visible,
                    }),
                    back() { backBtn.emit("pointertap"); },
                };
                ui.addChild(dpRoot);
                ctx.worldContainer.visible = false;
            },
            // Эскейп = «Назад» (W398, юзер); новая игра уже запускается — молчит
            update() {
                if (ctx.input.wasPressed("Escape") && !startingNewGame) scenes.go("heroPick");
            },
            exit() {
                window.__GAME.deckPick = null;
                if (dpRoot) { dpRoot.destroy({ children: true }); dpRoot = null; }
            },
        });
        }

    globalThis.GAME_MENU_SCENE = { createMenuScene };
})();
