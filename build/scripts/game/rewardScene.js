// СЦЕНА «ТРОФЕЙ» — после победы в бою: выбор 1 из 3 карт в коллекцию.
// После победы в драфте («Карта сокровищ») — выбор 1 карты из ВСЕЙ
// драфт-колоды (сеткой). Клик по карте сам ведёт в подземелье
// (кнопки «Продолжить» нет).
(function () {
    function createRewardScene(ctx) {
        const { scenes, G, ui, scheduler } = ctx;
        const { REWARD_POOL, CARDS } = globalThis.GAME_DATA;
        const { T, cardFace, button, cardZoomer } = globalThis.GAME_UI;
        const t = (k, v) => GAME_LOC.t(k, v);
        let root = null, options = [], picked = null, draftMode = false, wonHero = null;
        let allMode = false; // W284: Таннар — сразу все шесть карт
        let compassGain = 0; // W233: Лучевые компасы, полученные в этом бою
        // правило UI: наведение на карту — копия растёт до полного размера
        // (host-функция: root пересоздаётся в rebuild)
        const zoomer = cardZoomer(ctx, { host: () => root });

        function pickThree() {
            // Награда — из колоды ПОБЕЖДЁННОГО противника (просил юзер):
            // 3 разные карты именно его колоды (G.rewardDeck пишет арена при
            // победе). Нет данных (прямой заход из тестов) — общий пул Силы.
            const pool = G.rewardDeck && G.rewardDeck.length
                ? [...G.rewardDeck] : [...REWARD_POOL];
            for (let i = pool.length - 1; i > 0; i--) {
                const j = (Math.random() * (i + 1)) | 0;
                [pool[i], pool[j]] = [pool[j], pool[i]];
            }
            return pool.slice(0, 3);
        }

        function leaveReward() {
            // снимок фона отработал — не держим до следующего боя
            if (G.__rewardShot) {
                G.__rewardShot.destroy(true);
                G.__rewardShot = null;
            }
            scenes.go(G.worldFrom ? "world" : "dungeon");
            G.worldFrom = false;
        }

        function choose(index) {
            if (allMode) { leaveReward(); return; } // W284: уже всё забрано
            if (picked !== null || !options[index]) return;
            picked = index;
            const id = options[index];
            G.collection[id] = (G.collection[id] || 0) + 1;
            G.persistMeta(); // трофей в коллекцию (+ колоды героев/захваты целы)
            if (G.saveRun) G.saveRun(); // трофей получен — забег сохранён
            if (ctx.sfx) ctx.sfx("coins");
            rebuild();
            // подсветка выбора видна ~0.7с, затем карта сама ведёт дальше:
            // бой из открытого мира — в мир, из подземелья — в подземелье
            scheduler.after(0.7, () => {
                if (root && picked !== null) leaveReward();
            });
        }

        function rebuild() {
            if (root) root.destroy({ children: true });
            root = new PIXI.Container();
            root.eventMode = "static";
            // W150 (юзер): фон — затенённый кадр игры (подземелье/открытый
            // мир на момент старта боя), а не спрайт из главного меню.
            // W372 (баг юзера): снимка нет — бой поднят из сейва (RenderTexture
            // не переживает перезапуск), — просто затемнение экрана, НЕ
            // арт главного меню (dimBg показывал bg_corridor_1)
            if (G.__rewardShot) root.addChild(new PIXI.Sprite(G.__rewardShot));
            root.addChild(new PIXI.Graphics()
                .rect(0, 0, 1920, 1080)
                .fill({ color: 0x000000, alpha: 0.85 }));
            // «Колоды» доступна и здесь (просил юзер): перед выбором трофея
            // можно посмотреть колоду и коллекцию. Кнопка запоминает, откуда
            // вышли — тройка карт при возврате НЕ перекидывается заново.
            root.addChild(button(ctx, {
                tex: "button_menu.png", label: t("menu.deck"), x: 165, y: 78, scale: 1,
                onTap: () => {
                    G.rewardKeep = true; // enter() сохранит текущую тройку
                    G.uiReturn = "reward";
                    scenes.go("deck");
                },
            }));
            const title = T(t(allMode ? "reward.titleAll"
                : draftMode ? "reward.titleDraft" : "reward.title"), 60,
                0xf0c96a, { stroke: { color: 0x241505, width: 10.5 } });
            title.anchor.set(0.5, 0);
            title.position.set(960, 66);
            title.eventMode = "none";
            root.addChild(title);
            // W249: обводка — подзаголовок читается и на светлом фоне
            const sub = T(t(allMode ? "reward.pickAll"
                : draftMode ? "reward.pickDraft" : "reward.pick"), 30, 0xd8c79d,
                { stroke: { color: 0x1c1207, width: 6 } });
            sub.anchor.set(0.5, 0);
            sub.position.set(960, 159);
            sub.eventMode = "none";
            root.addChild(sub);

            // карта персонажа побеждённого (просил юзер): слева от трофеев,
            // с подписью — теперь она в коллекции героев. Наведение растит
            // до натурального размера, как у всех карт персонажей
            if (wonHero && globalThis.GAME_DATA.HEROES[wonHero]) {
                const h = globalThis.GAME_DATA.HEROES[wonHero];
                const holder = new PIXI.Container();
                holder.position.set(175, 420);
                holder.hitArea = new PIXI.Rectangle(-98, 0, 196, 287); // исходное место
                const face = new PIXI.Sprite(ctx.uiTex(`heroes/${h.img}.png`));
                face.anchor.set(0.5, 0);
                face.scale.set(0.85); // 230×338 → ~196×287
                face.eventMode = "none";
                holder.addChild(face);
                // большой вид на 42 вверх: не задевает подписи сверху и снизу
                ctx.heroHover(holder, face, 0, -42);
                root.addChild(holder);
                const lbl = T(t("arena.wonHero"), 24, 0xffe2a8,
                    { stroke: { color: 0x1c1207, width: 6 },
                        wordWrap: true, wordWrapWidth: 300, align: "center" });
                lbl.anchor.set(0.5, 0);
                lbl.position.set(175, 340);
                lbl.eventMode = "none";
                root.addChild(lbl);
                const nm = T(globalThis.GAME_UI.foeTitle(wonHero), 24, 0xf0c96a,
                    { stroke: { color: 0x1c1207, width: 5 } });
                nm.anchor.set(0.5, 0);
                nm.position.set(175, 725);
                nm.eventMode = "none";
                root.addChild(nm);
            }

            // W233: Лучевой компас за хозяина подземелья — справа от
            // трофеев (симметрично карте персонажа слева): крупная иконка,
            // имя предмета и «+1 (всего: N)»
            if (compassGain > 0) {
                const name = T(t("reward.compass"), 26, 0xf0c96a,
                    { stroke: { color: 0x1c1207, width: 6 } });
                name.anchor.set(0.5, 0);
                name.position.set(1745, 380);
                name.eventMode = "none";
                root.addChild(name);
                const ic = new PIXI.Sprite(ctx.uiTex("compass_big.png"));
                ic.anchor.set(0.5);
                ic.position.set(1745, 500);
                ic.eventMode = "none";
                root.addChild(ic);
                const got = T(t("reward.compassGot",
                    { n: compassGain, total: G.compass || 0 }), 24, 0xffe2a8,
                { stroke: { color: 0x1c1207, width: 5 } });
                got.anchor.set(0.5, 0);
                got.position.set(1745, 588);
                got.eventMode = "none";
                root.addChild(got);
                root.userData = { compass: { name: name.text, got: got.text } };
            }

            options.forEach((id, i) => {
                const isPicked = picked === i;
                let x, y, sc;
                if (allMode) {
                    // W284: шесть карт Таннара — сетка 3×2, все яркие
                    const cols = 3, rowI = (i / cols) | 0;
                    x = 960 + (i % cols - 1) * 330;
                    y = rowI === 0 ? 405 : 780;
                    sc = 0.62;
                } else if (draftMode) {
                    // сетка до 4 карт в ряд (драфт-колода — до 12 разных);
                    // строки центрируются, верхней хватает места под заголовком
                    const cols = 4, rowI = (i / cols) | 0;
                    const rows = Math.ceil(options.length / cols);
                    const inRow = Math.min(options.length - rowI * cols, cols);
                    x = 960 + (i % cols - (inRow - 1) / 2) * 250;
                    y = (rows >= 3 ? [330, 610, 890] : rows === 2 ? [470, 750] : [540])[rowI];
                    sc = picked === null || isPicked ? 0.5 : 0.42;
                } else {
                    // одна фиксированная карта (мировой босс, W136) — по центру
                    x = options.length === 1 ? 960 : 510 + i * 450;
                    y = 495;
                    sc = picked === null || isPicked ? 0.92 : 0.78;
                }
                const card = cardFace(ctx, id, {
                    scale: sc,
                    dim: picked !== null && !isPicked,
                });
                card.position.set(x, y);
                card.userData = { cardId: id, x, y, sc }; // тесты: узлы карт
                if (isPicked) {
                    const glow = new PIXI.Graphics();
                    glow.roundRect(-168, -243, 336, 486, 15);
                    glow.stroke({ width: 7.5, color: 0xf0c96a });
                    card.addChildAt(glow, 0);
                }
                if (picked === null && !allMode) {
                    card.eventMode = "static";
                    card.on("pointertap", () => choose(i));
                    // правило UI: копия растёт с текущего масштаба карты
                    card.on("pointerover", () => zoomer.show(id, x, y, card, sc));
                    card.on("pointerout", () => zoomer.hide(false));
                } else if (allMode) {
                    // карты — только витрина: всё уже в коллекции, уводит
                    // кнопка «Забрать все» (ховер-зум остаётся)
                    card.on("pointerover", () => zoomer.show(id, x, y, card, sc));
                    card.on("pointerout", () => zoomer.hide(false));
                }
                root.addChild(card);
            });
            // W284: «Забрать все» — экран награды Таннара закрывается
            if (allMode) {
                root.addChild(button(ctx, {
                    tex: "button_menu.png", label: t("reward.takeAll"),
                    x: 960, y: 1010, scale: 1, onTap: leaveReward,
                }));
            }

            ui.addChild(root);
        }

        const api = {
            options: () => [...options],
            picked: () => picked,
            pick: choose,
            // W372 (тесты): фон экрана — снимок боя ("shot") или чистое
            // затемнение ("dim", бой поднят из сейва); спрайт-картинка
            // фона допустима только у снимка (не арт главного меню)
            bgState: () => {
                if (!root) return null;
                const first = root.children[0];
                const spr = !!(first && first instanceof PIXI.Sprite);
                return { mode: G.__rewardShot ? "shot" : "dim", sprite: spr,
                    w: spr ? first.texture.width : null,
                    h: spr ? first.texture.height : null };
            },
            zoomState: () => zoomer.state(), // ховер-зум (тесты)
            // W233 (тесты): строка Лучевого компаса на экране трофея
            compass: () => (root && root.userData && root.userData.compass
                ? { ...root.userData.compass, gain: compassGain } : null),
            cardNodes: () => (root
                ? root.children.filter((n) => n.userData && n.userData.cardId
                    && !n.destroyed)
                : []),
        };

        return {
            enter() {
                if (G.rewardKeep) G.rewardKeep = false; // возврат из колоды
                else {
                    // новая победа: в драфте на выбор ВСЯ драфт-колода
                    // (просил юзер), иначе 3 карты колоды побеждённого
                    draftMode = !!G.rewardDraft;
                    G.rewardDraft = false;
                    // W284: Таннар — сразу все шесть наградных карт
                    allMode = !!G.rewardAll;
                    G.rewardAll = false;
                    // фиксированная награда мирового босса (W136): его
                    // уникальная карта, БЕЗ выбора из трёх (спека юзера)
                    if (G.rewardFixed) {
                        options = [...G.rewardFixed].filter((id) => CARDS[id]);
                        G.rewardFixed = null;
                    } else {
                        options = draftMode
                            ? [...new Set(G.rewardDeck || [])].filter((id) => CARDS[id])
                            : pickThree();
                    }
                    // W284: все шесть кладутся в коллекцию СРАЗУ (один раз —
                    // при входе; возврат из «Колоды» идёт через rewardKeep)
                    if (allMode) {
                        for (const id of options)
                            G.collection[id] = (G.collection[id] || 0) + 1;
                        G.persistMeta();
                        if (G.saveRun) G.saveRun();
                        if (ctx.sfx) ctx.sfx("coins");
                    }
                    picked = null;
                    // карта персонажа, завоёванная в этом бою (арена кладёт
                    // G.wonHero) — показывается один раз
                    wonHero = G.wonHero || null;
                    G.wonHero = null;
                    // Лучевой компас за хозяина подземелья (W233) — тоже
                    // показывается один раз
                    compassGain = G.compassGain || 0;
                    G.compassGain = 0;
                }
                rebuild();
            },
            exit() { if (root) { root.destroy({ children: true }); root = null; } },
            api,
        };
    }

    globalThis.GAME_REWARD = { createRewardScene };
})();
