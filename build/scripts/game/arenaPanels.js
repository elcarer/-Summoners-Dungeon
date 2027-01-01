// СЦЕНА «АРЕНА»: панели: руны, монолит, пень, путешествие, варка, раскопки.
// Модуль только вешает функции/состояние на общий контекст A (см. arenaCore.js);
// внутри установщика — with (A), поэтому тела видят общие имена как раньше.
(function () {
    globalThis.GAME_ARENA.installPanels = function installPanels(A) {
        with (A) {
            // ── Панель «Поиск рун» (str23) / «Рунное гадание» (grw16): верхние
            // карты колоды — выбрать заклинание (руны) или карту призыва
            // (гадание). Неподходящие видны, но не кликабельны; «Оставить как
            // было» (или Esc) отменяет — карты остаются в колоде в том же порядке.
            A.runesPanel = null;
            A.runesTop = [];
            A.runesWant = "spell";
            A.closeRunesPanel = function closeRunesPanel() {
                if (!runesPanel) return;
                runesPanel.destroy({ children: true });
                runesPanel = null;
                runesTop = [];
                runesWant = "spell";
                if (B) B.picking = false;
            };
            A.openRunesPanel = function openRunesPanel(n, want = "spell") {
                closeRunesPanel();
                B.picking = true;
                runesWant = want;
                const top = B.deck.slice(-Math.min(n, B.deck.length)); // верх колоды — конец массива
                runesTop = top;
                if (top.length) deckLooked("p"); // «Ученик эльфов»
                const L = want === "unit" ? "gadanie" : "runes";
                const node = new PIXI.Container();
                node.eventMode = "static";
                const dim = new PIXI.Graphics();
                dim.rect(-3000, -2000, 7920, 5080);
                dim.fill({ color: 0x000000, alpha: 0.6 });
                dim.eventMode = "static";
                node.addChild(dim);
                const frame = new PIXI.Graphics();
                frame.roundRect(285, 270, 1350, 540, 18);
                frame.fill({ color: 0x171310, alpha: 0.96 });
                frame.stroke({ width: 3, color: 0x6b5c40 });
                node.addChild(frame);
                const title = T(t(`${L}.title`), 39, 0xf0c96a, { stroke: { color: 0x241505, width: 7.5 } });
                title.anchor.set(0.5, 0);
                title.position.set(960, 297);
                title.eventMode = "none";
                node.addChild(title);
                const hint = T(t(`${L}.hint`, { n: top.length }), 25, 0xd8c79d);
                hint.anchor.set(0.5, 0);
                hint.position.set(960, 354);
                hint.eventMode = "none";
                node.addChild(hint);
                const m = top.length;
                const spread = Math.min(210, 1260 / Math.max(1, m));
                top.forEach((cardId, idx) => {
                    const ok = CARDS[cardId].type === want;
                    const c = globalThis.GAME_UI.cardFace(ctx, cardId, { scale: 0.66 });
                    c.position.set(960 + (idx - (m - 1) / 2) * spread, 545);
                    if (!ok) c.alpha = 0.5; // не то — взять нельзя
                    else { c.eventMode = "static"; c.on("pointertap", () => pickRune(idx, want)); }
                    node.addChild(c);
                });
                if (!top.some((id) => CARDS[id].type === want)) {
                    const empty = T(t(`${L}.empty`), 27, 0x8a7c5e);
                    empty.anchor.set(0.5, 0);
                    empty.position.set(960, 687);
                    empty.eventMode = "none";
                    node.addChild(empty);
                }
                node.addChild(globalThis.GAME_UI.button(ctx, {
                    tex: "button_menu.png", label: t("runes.back"), x: 960, y: 762, scale: 1,
                    onTap: closeRunesPanel,
                }));
                root.addChild(node);
                runesPanel = node;
            };
            A.pickRune = function pickRune(idx, want = runesWant) { // idx — номер карты среди показанных верхних
                if (!B || !B.picking || !runesPanel) return;
                const deckIdx = B.deck.length - runesTop.length + idx;
                const cardId = B.deck[deckIdx];
                if (cardId === undefined || CARDS[cardId].type !== want) return;
                B.deck.splice(deckIdx, 1);
                B.hand.push(cardId);
                sfx("acid");
                closeRunesPanel();
                layoutHand();
                refreshHud();
            };

            // ── Панель «Поиск знаний» (wis94): верхние N карт колоды — взять
            // ЛЮБЫЕ `picks` карт в руку. Выбранные уходят в руку, остальные
            // возвращаются наверх колоды в прежнем порядке (как «Поиск рун»:
            // непросмотренное не пропадает). «Закончить»/Esc — взять меньше.
            // «Поиск во времени» (tim217) зовёт её же с ФИЛЬТРОМ (filter) и
            // своим заголовком: брать можно только карты со «Сдвигом» или
            // «Возвратом» — остальные показаны затемнёнными и не кликаются.
            A.seekPanel = null;
            A.seekTop = [];
            A.seekTaken = [];
            A.seekPicks = 0;
            A.seekFilter = null;
            A.seekTitle = null;
            A.closeSeekPanel = function closeSeekPanel() {
                if (seekPanel) {
                    seekPanel.destroy({ children: true });
                    seekPanel = null;
                }
                seekFilter = null;
                if (B) B.picking = false;
            };
            A.finishSeek = function finishSeek() { // подобранное — в руку, остаток — в колоду
                const taken = seekTaken.slice();
                const rest = seekTop.slice();
                seekTaken = [];
                seekTop = [];
                seekPicks = 0;
                closeSeekPanel();
                if (!B) return;
                for (const id of taken) B.hand.push(id);
                if (rest.length) B.deck.push(...rest);
                sfx("acid");
                layoutHand();
                refreshHud();
            };
            A.openSeekPanel = function openSeekPanel(n, picks, filter, titleKey) {
                closeSeekPanel();
                const k = Math.min(n, B.deck.length);
                seekTop = k ? B.deck.splice(B.deck.length - k, k) : []; // верх колоды — конец массива
                if (seekTop.length) deckLooked("p"); // «Ученик эльфов»
                seekTaken = [];
                seekFilter = filter || null;
                seekTitle = titleKey || "seek.title";
                seekPicks = Math.min(Math.max(1, picks | 0 || 1), seekTop.length);
                if (!seekTop.length) return; // в колоде пусто — смотреть нечего
                B.picking = true;
                drawSeekPanel();
            };
            A.drawSeekPanel = function drawSeekPanel() {
                if (seekPanel) {
                    seekPanel.destroy({ children: true });
                    seekPanel = null;
                }
                const node = new PIXI.Container();
                node.eventMode = "static";
                const dim = new PIXI.Graphics();
                dim.rect(-3000, -2000, 7920, 5080);
                dim.fill({ color: 0x000000, alpha: 0.6 });
                dim.eventMode = "static";
                node.addChild(dim);
                node.addChild(stumpFrame());
                const title = T(t(seekTitle || "seek.title"), 39, 0xf0c96a, { stroke: { color: 0x241505, width: 7.5 } });
                title.anchor.set(0.5, 0);
                title.position.set(960, 297);
                title.eventMode = "none";
                node.addChild(title);
                const hintKey = seekTitle === "seekTime.title" ? "seekTime.hint"
                    : seekTitle === "seekGoblin.title" ? "seekGoblin.hint"
                    : "seek.hint";
                const hint = T(t(hintKey,
                    { n: seekTop.length, left: seekPicks }), 25, 0xd8c79d);
                hint.anchor.set(0.5, 0);
                hint.position.set(960, 354);
                hint.eventMode = "none";
                node.addChild(hint);
                const m = seekTop.length;
                const spread = Math.min(210, 1260 / Math.max(1, m));
                seekTop.forEach((cardId, idx) => {
                    const c = globalThis.GAME_UI.cardFace(ctx, cardId, { scale: 0.66 });
                    c.position.set(960 + (idx - (m - 1) / 2) * spread, 545);
                    if (seekFilter && !seekFilter(cardId)) {
                        // «Поиск во времени»: карта без «Сдвига»/«Возврата» —
                        // затемнена и не кликается (как дорогая карта в руке)
                        c.tint = 0x9f9f9f;
                        c.eventMode = "none";
                    } else {
                        c.eventMode = "static";
                        c.on("pointertap", () => pickSeek(idx));
                    }
                    node.addChild(c);
                });
                node.addChild(globalThis.GAME_UI.button(ctx, {
                    tex: "button_menu.png", label: t("seek.done"), x: 960, y: 762, scale: 1,
                    onTap: () => finishSeek(),
                }));
                root.addChild(node);
                seekPanel = node;
            };
            A.pickSeek = function pickSeek(idx) { // idx — номер карты среди показанных
                if (!B || !B.picking || !seekPanel) return;
                const cardId = seekTop[idx];
                if (!cardId) return;
                if (seekFilter && !seekFilter(cardId)) return; // затемнённая не берётся
                seekTop.splice(idx, 1);
                seekTaken.push(cardId);
                seekPicks -= 1;
                sfx("acid");
                if (seekPicks <= 0 || !seekTop.length) { finishSeek(); return; }
                drawSeekPanel(); // карт осталось меньше — перерисовать
            };

            // ── Универсальная панель «выберите 1 карту из верхних N» ───────
            // W235: «Гадание на колючках» (grw313) и «Тайны природы» (grw314)
            // снимают верхние карты колоды и показывают их; подходящие
            // (фильтр) кликаются, остальные затемнены. «Пропустить»/Esc
            // возвращают остаток наверх колоды в прежнем порядке. Выбранную
            // карту панель отдаёт в onPick (её уже нет в колоде и в остатке);
            // вызывающий сам решает, в сброс её или сразу разыграть.
            A.deckPickPanel = null;
            A.deckPickTop = [];
            A.deckPickSide = "p";
            A.deckPickFilter = null;
            A.deckPickTitle = null;
            A.deckPickHint = null;
            A.deckPickOnPick = null;
            A.deckPickOnSkip = null;
            A.closeDeckPickPanel = function closeDeckPickPanel(skip = true) {
                const top = deckPickTop.slice();
                const side = deckPickSide;
                const onSkip = deckPickOnSkip;
                deckPickTop = [];
                deckPickSide = "p";
                deckPickFilter = null;
                deckPickTitle = null;
                deckPickHint = null;
                deckPickOnPick = null;
                deckPickOnSkip = null;
                if (deckPickPanel) {
                    deckPickPanel.destroy({ children: true });
                    deckPickPanel = null;
                }
                if (B) {
                    B.picking = false;
                    if (top.length) {
                        const deck = side === "p" ? B.deck : B.eDeck;
                        deck.push(...top); // остаток — наверх в прежнем порядке
                    }
                    refreshHud();
                }
                if (skip && onSkip) onSkip();
            };
            A.drawDeckPickPanel = function drawDeckPickPanel() {
                if (deckPickPanel) {
                    deckPickPanel.destroy({ children: true });
                    deckPickPanel = null;
                }
                const node = new PIXI.Container();
                node.eventMode = "static";
                const dim = new PIXI.Graphics();
                dim.rect(-3000, -2000, 7920, 5080);
                dim.fill({ color: 0x000000, alpha: 0.6 });
                dim.eventMode = "static";
                node.addChild(dim);
                node.addChild(stumpFrame());
                const title = T(t(deckPickTitle || "deckPick.title"), 39, 0xf0c96a,
                    { stroke: { color: 0x241505, width: 7.5 } });
                title.anchor.set(0.5, 0);
                title.position.set(960, 297);
                title.eventMode = "none";
                node.addChild(title);
                const hint = T(t(deckPickHint || "deckPick.hint",
                    { n: deckPickTop.length }), 25, 0xd8c79d);
                hint.anchor.set(0.5, 0);
                hint.position.set(960, 354);
                hint.eventMode = "none";
                node.addChild(hint);
                const m = deckPickTop.length;
                const spread = Math.min(210, 1260 / Math.max(1, m));
                let any = false;
                deckPickTop.forEach((cardId, idx) => {
                    const c = globalThis.GAME_UI.cardFace(ctx, cardId, { scale: 0.66 });
                    c.position.set(960 + (idx - (m - 1) / 2) * spread, 545);
                    if (deckPickFilter && !deckPickFilter(cardId)) {
                        c.tint = 0x9f9f9f; // не тот тип — взять нельзя
                        c.eventMode = "none";
                    } else {
                        any = true;
                        c.eventMode = "static";
                        c.on("pointertap", () => pickDeckPick(idx));
                    }
                    node.addChild(c);
                });
                if (!any) {
                    const empty = T(t("deckPick.empty"), 27, 0x8a7c5e);
                    empty.anchor.set(0.5, 0);
                    empty.position.set(960, 687);
                    empty.eventMode = "none";
                    node.addChild(empty);
                }
                node.addChild(globalThis.GAME_UI.button(ctx, {
                    tex: "button_menu.png", label: t("deckPick.skip"),
                    x: 960, y: 762, scale: 1,
                    onTap: () => closeDeckPickPanel(true),
                }));
                root.addChild(node);
                deckPickPanel = node;
            };
            A.openDeckPickPanel = function openDeckPickPanel(cfg) {
                if (!B || !cfg || !cfg.top || !cfg.top.length) return false;
                if (B.picking && !deckPickPanel) return false; // чужая панель
                closeDeckPickPanel(false); // прежняя панель — без побочных эффектов
                deckPickTop = cfg.top.slice();
                deckPickSide = cfg.side || "p";
                deckPickFilter = cfg.filter || null;
                deckPickTitle = cfg.titleKey || null;
                deckPickHint = cfg.hintKey || null;
                deckPickOnPick = cfg.onPick || null;
                deckPickOnSkip = cfg.onSkip || null;
                B.picking = true;
                drawDeckPickPanel();
                return true;
            };
            A.pickDeckPick = function pickDeckPick(idx) {
                if (!B || !B.picking || !deckPickPanel) return false;
                const cardId = deckPickTop[idx];
                if (!cardId) return false;
                if (deckPickFilter && !deckPickFilter(cardId)) return false;
                const rest = deckPickTop.slice();
                rest.splice(idx, 1);
                const side = deckPickSide;
                const onPick = deckPickOnPick;
                deckPickTop = [];
                deckPickSide = "p";
                deckPickFilter = null;
                deckPickTitle = null;
                deckPickHint = null;
                deckPickOnPick = null;
                deckPickOnSkip = null;
                if (deckPickPanel) {
                    deckPickPanel.destroy({ children: true });
                    deckPickPanel = null;
                }
                B.picking = false;
                if (rest.length) {
                    const deck = side === "p" ? B.deck : B.eDeck;
                    deck.push(...rest); // остаток — наверх в прежнем порядке
                }
                sfx("acid");
                layoutHand();
                refreshHud();
                if (onPick) onPick(cardId);
                return true;
            };

            // ── Панель «Гримуара инея» (wis113): два шага, как у «Пня обряда».
            // Шаг 1 — выбрать тип карты («призыв»/«ловушка»/«заклинание»/
            // «постройка»). Шаг 2 — посмотреть верхние 4 карты колоды: все
            // карты выбранного типа уже взяты в руку, остальные сброшены;
            // взятые показаны в полную силу, сброшенные затемнены. «Готово»
            // (или Esc) закрывает. В колоде пусто — эффект вхолостую.
            A.grimPanel = null;
            A.grimStage = null; // "type" | "show"
            A.grimType = null;
            A.grimTop = [];
            A.closeGrimPanel = function closeGrimPanel() {
                if (grimPanel) {
                    grimPanel.destroy({ children: true });
                    grimPanel = null;
                }
                grimStage = null;
                grimType = null;
                grimTop = [];
                if (B) B.picking = false;
            };
            A.openGrimPanel = function openGrimPanel() {
                closeGrimPanel();
                if (!B.deck.length) return; // смотреть нечего — эффект вхолостую
                B.picking = true;
                grimStage = "type";
                drawGrimPanel();
            };
            A.pickGrimType = function pickGrimType(type) { // розыгрыш: забрать/сбросить сразу
                if (!B || !B.picking || grimStage !== "type") return;
                grimType = type;
                const k = Math.min(4, B.deck.length);
                grimTop = k ? B.deck.splice(B.deck.length - k, k) : []; // верх колоды — конец массива
                if (grimTop.length) deckLooked("p"); // «Ученик эльфов»
                const taken = grimTop.filter((id) => CARDS[id].type === type);
                const rest = grimTop.filter((id) => CARDS[id].type !== type);
                if (taken.length) B.hand.push(...taken);
                if (rest.length) B.discard.push(...rest);
                noteDiscard(rest.length, "p", rest, "discard"); // «Болотная слизь»: пачка в сброс
                sfx("acid");
                grimStage = "show";
                layoutHand();
                refreshHud();
                drawGrimPanel();
            };
            A.drawGrimPanel = function drawGrimPanel() {
                if (grimPanel) {
                    grimPanel.destroy({ children: true });
                    grimPanel = null;
                }
                const node = new PIXI.Container();
                node.eventMode = "static";
                const dim = new PIXI.Graphics();
                dim.rect(-3000, -2000, 7920, 5080);
                dim.fill({ color: 0x000000, alpha: 0.6 });
                dim.eventMode = "static";
                node.addChild(dim);
                node.addChild(stumpFrame());
                const title = T(t("grim.title"), 39, 0xf0c96a, { stroke: { color: 0x241505, width: 7.5 } });
                title.anchor.set(0.5, 0);
                title.position.set(960, 297);
                title.eventMode = "none";
                node.addChild(title);
                const hint = T(t(grimStage === "type" ? "grim.hintType" : "grim.hintShow",
                    { type: grimType ? t(`grim.${grimType}`) : "" }), 25, 0xd8c79d);
                hint.anchor.set(0.5, 0);
                hint.position.set(960, 354);
                hint.eventMode = "none";
                node.addChild(hint);
                if (grimStage === "type") {
                    // два ряда по две кнопки (рамка 285..1635, как у прочих панелей)
                    const rows = [["unit", "trap"], ["spell", "building"]];
                    rows.forEach((pair, r) => pair.forEach((type, c) => {
                        node.addChild(globalThis.GAME_UI.button(ctx, {
                            tex: "button_menu.png", label: t(`grim.${type}`),
                            x: c ? 1210 : 710, y: r ? 640 : 480, scale: 1,
                            onTap: () => pickGrimType(type),
                        }));
                    }));
                } else {
                    const m = grimTop.length;
                    const spread = Math.min(210, 1260 / Math.max(1, m));
                    grimTop.forEach((cardId, idx) => {
                        const okType = CARDS[cardId].type === grimType;
                        const c = globalThis.GAME_UI.cardFace(ctx, cardId, { scale: 0.66 });
                        c.position.set(960 + (idx - (m - 1) / 2) * spread, 545);
                        if (!okType) c.alpha = 0.4; // сброшено
                        node.addChild(c);
                    });
                    node.addChild(globalThis.GAME_UI.button(ctx, {
                        tex: "button_menu.png", label: t("grim.ok"), x: 960, y: 762, scale: 1,
                        onTap: closeGrimPanel,
                    }));
                }
                root.addChild(node);
                grimPanel = node;
            };

            // ── Панель «Трёх монолитов» (grw26): поиск по ВСЕЙ колоде существа
            // заданной цены — одно в руку. Триггер — призыв своего существа по
            // соседству с монолитом (см. summonUnit); если монолитов несколько,
            // панели выстраиваются в очередь и открываются по очереди.
            A.monolithPanel = null;
            A.monolithQueue = [];
            A.monolithCost = null; // цена поиска открытой панели (уже снята с очереди)
            A.monolithMatches = function monolithMatches(cost) {
                return B.deck.map((id, idx) => ({ id, idx }))
                    .filter((m) => CARDS[m.id].type === "unit" && CARDS[m.id].cost === cost);
            };
            A.monolithTake = function monolithTake(m) { // из колоды — в руку
                B.deck.splice(m.idx, 1);
                B.hand.push(m.id);
                sfx("acid");
                layoutHand();
                refreshHud();
                floatText(960, 840, "+1 " + GAME_LOC.t("card.grw20.draw"), 0x9fd489);
            };
            A.pickMonolith = function pickMonolith(idx) { // клик по карте панели
                const mt = monolithPanel && monolithMatches(monolithCost ?? -1)[idx];
                if (!mt) return false;
                monolithTake(mt);
                closeMonolithPanel();
                return true;
            };
            A.closeMonolithPanel = function closeMonolithPanel() {
                if (monolithPanel) {
                    monolithPanel.destroy({ children: true });
                    monolithPanel = null;
                }
                pumpMonolithQueue();
            };
            A.pumpMonolithQueue = function pumpMonolithQueue() {
                if (!B || !root) return;
                const cost = monolithQueue.shift();
                monolithCost = cost ?? null;
                if (cost === undefined) { B.picking = false; return; }
                const matches = monolithMatches(cost);
                if (!matches.length) { pumpMonolithQueue(); return; } // нет существа — пропускаем
                if (matches.length === 1) { monolithTake(matches[0]); pumpMonolithQueue(); return; }
                deckLooked("p"); // «Ученик эльфов»: игрок смотрит карты колоды
                B.picking = true;
                const node = new PIXI.Container();
                node.eventMode = "static";
                const dim = new PIXI.Graphics();
                dim.rect(-3000, -2000, 7920, 5080);
                dim.fill({ color: 0x000000, alpha: 0.6 });
                dim.eventMode = "static";
                node.addChild(dim);
                const frame = new PIXI.Graphics();
                frame.roundRect(285, 270, 1350, 540, 18);
                frame.fill({ color: 0x171310, alpha: 0.96 });
                frame.stroke({ width: 3, color: 0x6b5c40 });
                node.addChild(frame);
                const title = T(t("monolith.title"), 39, 0xf0c96a, { stroke: { color: 0x241505, width: 7.5 } });
                title.anchor.set(0.5, 0);
                title.position.set(960, 297);
                title.eventMode = "none";
                node.addChild(title);
                const hint = T(t("monolith.hint", { cost }), 25, 0xd8c79d);
                hint.anchor.set(0.5, 0);
                hint.position.set(960, 354);
                hint.eventMode = "none";
                node.addChild(hint);
                const m = matches.length;
                const spread = Math.min(210, 1260 / m);
                matches.forEach((mt, idx) => {
                    const c = globalThis.GAME_UI.cardFace(ctx, mt.id, { scale: 0.66 });
                    c.position.set(960 + (idx - (m - 1) / 2) * spread, 545);
                    c.eventMode = "static";
                    c.on("pointertap", () => pickMonolith(idx));
                    node.addChild(c);
                });
                node.addChild(globalThis.GAME_UI.button(ctx, {
                    tex: "button_menu.png", label: t("monolith.back"), x: 960, y: 762, scale: 1,
                    onTap: closeMonolithPanel,
                }));
                root.addChild(node);
                monolithPanel = node;
            };
            A.queueMonolithSearch = function queueMonolithSearch(cost) { monolithQueue.push(cost); pumpMonolithQueue(); };
            // монолит врага: ИИ не выбирает — берёт первое попавшееся.
            // W144 (panelMonolithOn): выбор лучшего по aiCardPower среди
            // подходящих по цене (0 = прежнее «первое попавшееся»)
            A.monolithEnemyTake = function monolithEnemyTake(cost) {
                deckLooked("e"); // «Ученик эльфов»: ИИ смотрит карты колоды
                const matches = [];
                B.eDeck.forEach((id, i) => {
                    if (CARDS[id].type === "unit" && CARDS[id].cost === cost)
                        matches.push({ id, i });
                });
                if (!matches.length) return;
                let pick = matches[0];
                if (AI_W.panelMonolithOn && A.aiCardPower) {
                    for (const m of matches)
                        if (aiCardPower(CARDS[m.id]) > aiCardPower(CARDS[pick.id]))
                            pick = m;
                }
                B.eHand.push(B.eDeck.splice(pick.i, 1)[0]);
            };

            // ── Панель «Пень обряда» (grw11): в начале хода владельца — взгляд
            // на верхнюю карту своей или вражеской колоды; «Оставить наверху»
            // закрывает, «Сбросить» отправляет карту в сброс. Esc = оставить.
            A.stumpPanel = null;
            A.stumpSide = null;
            A.stumpTop = null;
            A.closeStumpPanel = function closeStumpPanel() {
                if (!stumpPanel) return;
                stumpPanel.destroy({ children: true });
                stumpPanel = null;
                stumpSide = null;
                stumpTop = null;
                if (B) B.picking = false;
            };
            A.stumpShow = function stumpShow(side) { // выбор колоды → верхняя карта и решения
                if (!stumpPanel) return;
                const deck = side === "p" ? B.deck : B.eDeck;
                if (!deck.length) return; // колода пуста — смотреть нечего
                stumpSide = side;
                stumpTop = deck[deck.length - 1];
                deckLooked("p"); // «Ученик эльфов»: игрок смотрит карты колоды
                const body = stumpPanel.getChildByName("body");
                body.destroy({ children: true });
                const fresh = new PIXI.Container();
                fresh.name = "body";
                const face = globalThis.GAME_UI.cardFace(ctx, stumpTop, { scale: 0.72 });
                face.position.set(960, 545);
                fresh.addChild(face);
                fresh.addChild(globalThis.GAME_UI.button(ctx, {
                    tex: "button_menu.png", label: t("stump.keep"), x: 710, y: 762, scale: 1,
                    onTap: closeStumpPanel, // оставить наверху — панели конец
                }));
                fresh.addChild(globalThis.GAME_UI.button(ctx, {
                    tex: "button_menu.png", label: t("stump.burn"), x: 1210, y: 762, scale: 1,
                    onTap: () => stumpBurn(),
                }));
                stumpPanel.addChild(fresh);
            };
            A.stumpBurn = function stumpBurn() { // «Сбросить»: верхняя карта показанной колоды — в сброс
                if (!stumpPanel || !stumpSide) return;
                const deck = stumpSide === "p" ? B.deck : B.eDeck;
                const disc = stumpSide === "p" ? B.discard : B.eDiscard;
                if (!deck.length) return;
                const id = deck.pop();
                disc.push(id);
                sfx("chpoc");
                closeStumpPanel();
                refreshHud();
            };
            A.openStumpPanel = function openStumpPanel() {
                closeStumpPanel();
                if (!B.deck.length && !B.eDeck.length) return; // смотреть нечего
                B.picking = true;
                const node = new PIXI.Container();
                node.eventMode = "static";
                const dim = new PIXI.Graphics();
                dim.rect(-3000, -2000, 7920, 5080);
                dim.fill({ color: 0x000000, alpha: 0.6 });
                dim.eventMode = "static";
                node.addChild(dim);
                node.addChild(stumpFrame());
                const title = T(t("stump.title"), 39, 0xf0c96a, { stroke: { color: 0x241505, width: 7.5 } });
                title.anchor.set(0.5, 0);
                title.position.set(960, 297);
                title.eventMode = "none";
                node.addChild(title);
                const hint = T(t("stump.hint"), 25, 0xd8c79d);
                hint.anchor.set(0.5, 0);
                hint.position.set(960, 354);
                hint.eventMode = "none";
                node.addChild(hint);
                const body = new PIXI.Container(); // перезаполняется выбором колоды
                body.name = "body";
                node.addChild(body);
                const deckBtn = (key, side, x) => {
                    const deck = side === "p" ? B.deck : B.eDeck;
                    const btn = globalThis.GAME_UI.button(ctx, {
                        tex: "button_menu.png", label: t(key), x, y: 560, scale: 1,
                        onTap: () => stumpShow(side),
                    });
                    btn.alpha = deck.length ? 1 : 0.45; // пустая колода — не смотреть
                    return btn;
                };
                body.addChild(deckBtn("stump.own", "p", 660));
                body.addChild(deckBtn("stump.foe", "e", 1260));
                root.addChild(node);
                stumpPanel = node;
            };
            A.stumpFrame = function stumpFrame() { // рамка панели — как у «Поиска рун»
                const frame = new PIXI.Graphics();
                frame.roundRect(285, 270, 1350, 540, 18);
                frame.fill({ color: 0x171310, alpha: 0.96 });
                frame.stroke({ width: 3, color: 0x6b5c40 });
                return frame;
            };

            // ── «Мастер порталов» (tim231, просил юзер): раз за ход (turnNo)
            // в начале хода владельца смотрит верхнюю карту его колоды; если
            // это ловушка — можно разыграть её без траты энергии. Карта
            // берётся в руку (метка pPortalFree/ePortalFree делает её
            // бесплатной в effCost, пока она в руке); не разыгранная —
            // возвращается на верх колоды в начале хода противника
            // (portalRefund). Игрок решает в панели, ИИ берёт сразу и
            // разыграет в aiPlay. Розыгрыш невозможен — карта остаётся наверху.
            A.trapPlayableNow = function trapPlayableNow(side, def) {
                const foe = side === "p" ? "e" : "p";
                const e2 = def.trap.effect;
                if (e2 === "castRandom") // руна — на существо (W60: споры клеточные)
                    return B.units.some((v) => v.side === foe && v.def.type === "unit");
                if (e2 === "ambushRise")
                    return B.units.some((v) => v.side === side
                        && v.def.type === "building");
                if (e2 === "entangle") return true; // «Опутывание» — на любую клетку
                for (let r = 0; r < GRID; r++)
                    for (let c = 0; c < GRID; c++)
                        if (!unitAt(c, r)) return true;
                return false;
            };
            A.portalMasterTick = function portalMasterTick(side) {
                if (!B || B.phase === "over" || B.stopped) return false;
                if (B.portalSeen[side] === B.turnNo) return false;
                const master = B.units.some((v) => v.side === side
                    && v.def.portalMaster && B.units.includes(v));
                if (!master) return false;
                const deck = side === "p" ? B.deck : B.eDeck;
                if (!deck.length) return false;
                const id = deck[deck.length - 1];
                const def = CARDS[id];
                deckLooked(side); // «Ученик эльфов»: владелец смотрит верхнюю карту
                if (!def || def.type !== "trap") return false; // не ловушка — молча смотрим
                B.portalSeen[side] = B.turnNo;
                if (!trapPlayableNow(side, def)) return false; // разыграть не выйдет
                if (costBanned(id)) return false; // W347: стоимость запрещена
                if (side === "p") {
                    openPortalPanel(id);
                    return true;
                }
                // ИИ: карта в руку — бесплатная (effCost по метке), aiPlay
                // сыграет её на общих основаниях; не выйдет — вернётся на
                // верх колоды portalRefund-ом в конце хода
                deck.pop();
                B.eHand.push(id);
                B.ePortalFree = id;
                const p = cellXY(2, 0);
                floatText(p.x, p.y - 120,
                    "⤒ " + GAME_LOC.t(`card.${id}.name`), 0xc9a0ef);
                sfx("acid");
                return true;
            };
            // Не разыгранная карта Мастера порталов — на верх колоды владельца
            // (метка снимается). Зовётся в начале хода ПРОТИВНОЙ стороны
            // рядом с cryptRefund и в конце хода владельца (ИИ)
            A.portalRefund = function portalRefund(side) {
                if (!B) return;
                const key = side === "p" ? "pPortalFree" : "ePortalFree";
                const id = B[key];
                if (!id) return;
                B[key] = null;
                const hand = side === "p" ? B.hand : B.eHand;
                const deck = side === "p" ? B.deck : B.eDeck;
                const hi = hand.indexOf(id);
                if (hi < 0) return; // сыграна — метка просто снята
                hand.splice(hi, 1);
                deck.push(id); // вершина колоды — конец массива (drawCards.pop)
                if (side === "p") layoutHand();
            };
            A.portalPanel = null;
            A.closePortalPanel = function closePortalPanel() {
                if (!portalPanel) return;
                portalPanel.destroy({ children: true });
                portalPanel = null;
                if (B) B.picking = false;
            };
            A.openPortalPanel = function openPortalPanel(cardId) {
                closePortalPanel();
                B.picking = true;
                const node = new PIXI.Container();
                node.eventMode = "static";
                const dim = new PIXI.Graphics();
                dim.rect(-3000, -2000, 7920, 5080);
                dim.fill({ color: 0x000000, alpha: 0.6 });
                dim.eventMode = "static";
                node.addChild(dim);
                node.addChild(stumpFrame());
                const title = T(t("portal.title"), 39, 0xf0c96a,
                    { stroke: { color: 0x241505, width: 7.5 } });
                title.anchor.set(0.5, 0);
                title.position.set(960, 297);
                title.eventMode = "none";
                node.addChild(title);
                const hint = T(t("portal.hint"), 25, 0xd8c79d);
                hint.anchor.set(0.5, 0);
                hint.position.set(960, 354);
                hint.eventMode = "none";
                node.addChild(hint);
                const face = globalThis.GAME_UI.cardFace(ctx, cardId, { scale: 0.72 });
                face.position.set(960, 545);
                node.addChild(face);
                node.addChild(globalThis.GAME_UI.button(ctx, {
                    tex: "button_menu.png", label: t("portal.keep"), x: 710, y: 762, scale: 1,
                    onTap: closePortalPanel, // «Оставить» — карта остаётся наверху
                }));
                node.addChild(globalThis.GAME_UI.button(ctx, {
                    tex: "button_menu.png", label: t("portal.play"), x: 1210, y: 762, scale: 1,
                    onTap: () => portalTake(cardId),
                }));
                root.addChild(node);
                portalPanel = node;
            };
            // «Разыграть»: карта с верха колоды — в руку владельца с меткой
            // бесплатного розыгрыша, карта сразу выбрана (игрок кликает
            // клетку/существо — обычная ветка ловушек onCellTap)
            A.portalTake = function portalTake(cardId) {
                const di = B.deck.lastIndexOf(cardId);
                closePortalPanel();
                if (di < 0) return;
                B.deck.splice(di, 1);
                B.hand.push(cardId);
                B.pPortalFree = cardId;
                B.selected = B.hand.length - 1;
                B.spellTarget = false;
                sfx("chpoc");
                floatText(960, 640, "⤒ " + GAME_LOC.t(`card.${cardId}.name`), 0xc9a0ef);
                layoutHand();
                redrawHighlight();
                refreshHud();
            };

            // ── Панель «Глубокое путешествие» (str26): верхние карты колоды ────
            // (снимаются с колоды сразу при касте) — выбрать карту ПРИЗЫВА и
            // сыграть её бесплатно. Из остальных: 1 случайная — в руку, прочие —
            // в сброс (это происходит и без выбора, «Без призыва»/Esc). Если
            // призыва среди верхних нет — панель не открывается вовсе.
            // Выбранная карта ставится в режим journeySummon: игрок кликает
            // клетку зоны призыва — существо выходит БЕЗ траты энергии (Esc или
            // клик мимо — карта просто возвращается в руку).
            A.journeyPanel = null;
            A.journeyTop = [];
            A.closeJourneyPanel = function closeJourneyPanel() {
                if (!journeyPanel) return;
                journeyPanel.destroy({ children: true });
                journeyPanel = null;
                journeyTop = [];
                if (B) B.picking = false;
            };
            A.openJourneyPanel = function openJourneyPanel(n) {
                closeJourneyPanel();
                const k = Math.min(n, B.deck.length);
                journeyTop = k ? B.deck.splice(B.deck.length - k, k) : []; // верх колоды — конец массива
                if (journeyTop.length) deckLooked("p"); // «Ученик эльфов»
                if (!journeyTop.some((id) => CARDS[id].type === "unit")) {
                    finishJourney(null); // призыва нет: случайная — в руку, прочие в сброс
                    return;
                }
                B.picking = true;
                const node = new PIXI.Container();
                node.eventMode = "static";
                const dim = new PIXI.Graphics();
                dim.rect(-3000, -2000, 7920, 5080);
                dim.fill({ color: 0x000000, alpha: 0.6 });
                dim.eventMode = "static";
                node.addChild(dim);
                const frame = new PIXI.Graphics();
                frame.roundRect(285, 270, 1350, 540, 18);
                frame.fill({ color: 0x171310, alpha: 0.96 });
                frame.stroke({ width: 3, color: 0x6b5c40 });
                node.addChild(frame);
                const title = T(t("journey.title"), 39, 0xf0c96a, { stroke: { color: 0x241505, width: 7.5 } });
                title.anchor.set(0.5, 0);
                title.position.set(960, 297);
                title.eventMode = "none";
                node.addChild(title);
                const hint = T(t("journey.hint", { n: journeyTop.length }), 25, 0xd8c79d);
                hint.anchor.set(0.5, 0);
                hint.position.set(960, 354);
                hint.eventMode = "none";
                node.addChild(hint);
                const m = journeyTop.length;
                const spread = Math.min(210, 1260 / Math.max(1, m));
                journeyTop.forEach((cardId, idx) => {
                    const isUnit = CARDS[cardId].type === "unit";
                    const c = globalThis.GAME_UI.cardFace(ctx, cardId, { scale: 0.66 });
                    c.position.set(960 + (idx - (m - 1) / 2) * spread, 545);
                    if (!isUnit) c.alpha = 0.5; // не призыв — сыграть нельзя
                    else { c.eventMode = "static"; c.on("pointertap", () => pickJourney(idx)); }
                    node.addChild(c);
                });
                node.addChild(globalThis.GAME_UI.button(ctx, {
                    tex: "button_menu.png", label: t("journey.back"), x: 960, y: 762, scale: 1,
                    onTap: () => finishJourney(null),
                }));
                root.addChild(node);
                journeyPanel = node;
            };
            A.pickJourney = function pickJourney(idx) { // idx — номер карты среди показанных верхних
                if (!B || !B.picking || !journeyPanel) return;
                const cardId = journeyTop[idx];
                if (!cardId || CARDS[cardId].type !== "unit") return;
                finishJourney(cardId);
            };
            // раздача остатков и запуск бесплатного призыва (chosen может быть
            // null — игрок отказался от призыва)
            A.finishJourney = function finishJourney(chosen) {
                const rest = journeyTop.filter((id) => id !== chosen);
                if (rest.length) {
                    const k = (Math.random() * rest.length) | 0;
                    B.hand.push(rest[k]); // одна случайная — в руку
                    for (let i = 0; i < rest.length; i++) if (i !== k) B.discard.push(rest[i]);
                    noteDiscard(rest.length - 1, "p",
                        rest.filter((_, i) => i !== k)); // «Болотная слизь»
                }
                sfx("chpoc");
                closeJourneyPanel();
                if (chosen) {
                    if (freeCells(summonRows("p", CARDS[chosen])).length) { // есть куда поставить
                        B.journeySummon = chosen;
                        layoutHand();
                        redrawHighlight();
                        refreshHud();
                        return;
                    }
                    B.hand.push(chosen); // поле забито — карта хотя бы в руку
                }
                layoutHand();
                refreshHud();
            };
            // отказ от бесплатного призыва — карта возвращается в руку
            A.cancelJourneySummon = function cancelJourneySummon() {
                if (!B.journeySummon) return;
                B.hand.push(B.journeySummon);
                B.journeySummon = null;
                layoutHand();
                redrawHighlight();
                refreshHud();
            };

            // ── Панель «Варки зелий» (grw23): заклинание из СВОЕГО сброса или
            // сброса противника — себе в руку, карта получает «Сожжение»
            // (после розыгрыша удаляется из боя, в сброс не попадает).
            // Два шага, как у «Пня обряда»: выбор сброса → выбор заклинания;
            // «Назад»/Esc закрывает (само заклинание уже потрачено — как у
            // «Поиска рун»). Заклинаний ни в одном сбросе — панель не открывается.
            A.brewPanel = null;
            A.brewPile = null;
            A.closeBrewPanel = function closeBrewPanel() {
                if (!brewPanel) return;
                brewPanel.destroy({ children: true });
                brewPanel = null;
                brewPile = null;
                if (B) B.picking = false;
            };
            A.spellsInDiscard = function spellsInDiscard(side) {
                const disc = side === "p" ? B.discard : B.eDiscard;
                return disc.filter((id) => CARDS[id] && CARDS[id].type === "spell");
            };
            A.openBrewPanel = function openBrewPanel() {
                closeBrewPanel();
                B.picking = true;
                const node = new PIXI.Container();
                node.eventMode = "static";
                const dim = new PIXI.Graphics();
                dim.rect(-3000, -2000, 7920, 5080);
                dim.fill({ color: 0x000000, alpha: 0.6 });
                dim.eventMode = "static";
                node.addChild(dim);
                node.addChild(stumpFrame());
                const title = T(t("brew.title"), 39, 0xf0c96a, { stroke: { color: 0x241505, width: 7.5 } });
                title.anchor.set(0.5, 0);
                title.position.set(960, 297);
                title.eventMode = "none";
                node.addChild(title);
                const hint = T(t("brew.hint"), 25, 0xd8c79d);
                hint.anchor.set(0.5, 0);
                hint.position.set(960, 354);
                hint.eventMode = "none";
                node.addChild(hint);
                const body = new PIXI.Container(); // перезаполняется выбором сброса
                body.name = "body";
                node.addChild(body);
                const pileBtn = (key, side, x) => {
                    const n = spellsInDiscard(side).length;
                    const btn = globalThis.GAME_UI.button(ctx, {
                        tex: "button_menu.png", label: t(key), x, y: 560, scale: 1,
                        onTap: () => brewShow(side),
                    });
                    btn.alpha = n ? 1 : 0.45; // пустой сброс — не смотреть
                    return btn;
                };
                body.addChild(pileBtn("brew.own", "p", 660));
                body.addChild(pileBtn("brew.foe", "e", 1260));
                root.addChild(node);
                brewPanel = node;
            };
            A.brewShow = function brewShow(side) { // заклинания выбранного сброса
                if (!brewPanel) return;
                const spells = spellsInDiscard(side);
                if (!spells.length) return;
                brewPile = side;
                const body = brewPanel.getChildByName("body");
                body.destroy({ children: true });
                const fresh = new PIXI.Container();
                fresh.name = "body";
                const m = spells.length;
                const spread = Math.min(210, 1260 / Math.max(1, m));
                spells.forEach((cardId, idx) => {
                    const c = globalThis.GAME_UI.cardFace(ctx, cardId, { scale: 0.66 });
                    c.position.set(960 + (idx - (m - 1) / 2) * spread, 545);
                    c.eventMode = "static";
                    c.on("pointertap", () => pickBrew(idx));
                    fresh.addChild(c);
                });
                fresh.addChild(globalThis.GAME_UI.button(ctx, {
                    tex: "button_menu.png", label: t("brew.back"), x: 960, y: 762, scale: 1,
                    onTap: closeBrewPanel,
                }));
                brewPanel.addChild(fresh);
            };
            A.pickBrew = function pickBrew(idx) { // idx — номер карты среди заклинаний сброса
                if (!B || !B.picking || !brewPanel || !brewPile) return;
                const disc = brewPile === "p" ? B.discard : B.eDiscard;
                const spells = disc.filter((id) => CARDS[id] && CARDS[id].type === "spell");
                const cardId = spells[idx];
                if (!cardId) return;
                disc.splice(disc.indexOf(cardId), 1);
                B.hand.push(cardId);
                B.scorch.p.add(cardId); // «Сожжение»: после розыгрыша — из боя
                sfx("acid");
                closeBrewPanel();
                layoutHand();
                refreshHud();
            };

            // ── Панель распределения очков (sg249 «Огнелис» / sg250
            // «Огнемедведь», W57): после розыгрыша карты призыва очки
            // характеристик делятся между уроном и жизнями призванного
            // Животного. Модель зеркальная: урон + жизни = очки ВСЕГДА;
            // кнопки «−»/«+» у каждой характеристики перекладывают очко в
            // соседнюю. «Готово» — призыв (splitSpawn). Закрыть без выбора
            // нельзя: карта уже потрачена (Esc-цепочка arenaScene панель
            // не перечисляет, guard'ы остальных панелей молчат)
            A.splitPanel = null;
            A.splitToken = null;
            A.splitPoints = 0;
            A.splitAtk = 0;
            A.splitCell = null; // W411: выбранная клетка призыва (target summonCell)
            A.splitCard = null; // W411: карта-источник (ховер-подсказка токена)
            A.closeSplitPanel = function closeSplitPanel() {
                if (!splitPanel) return;
                splitPanel.destroy({ children: true });
                splitPanel = null;
                if (B) B.picking = false;
            };
            A.openSplitPanel = function openSplitPanel(tokenId, points, cell = null, fromCard = null) {
                closeSplitPanel();
                B.picking = true;
                splitToken = tokenId;
                splitPoints = points;
                splitAtk = Math.ceil(points / 2); // старт — поровну
                splitCell = cell ? { col: cell.col, row: cell.row } : null;
                splitCard = fromCard || null;
                const node = new PIXI.Container();
                node.eventMode = "static";
                const dim = new PIXI.Graphics();
                dim.rect(-3000, -2000, 7920, 5080);
                dim.fill({ color: 0x000000, alpha: 0.6 });
                dim.eventMode = "static";
                node.addChild(dim);
                node.addChild(stumpFrame());
                const title = T(t("split.title"), 39, 0xf0c96a,
                    { stroke: { color: 0x241505, width: 7.5 } });
                title.anchor.set(0.5, 0);
                title.position.set(960, 292);
                title.eventMode = "none";
                node.addChild(title);
                const hint = T(t("split.hint"), 25, 0xd8c79d);
                hint.anchor.set(0.5, 0);
                hint.position.set(960, 352);
                hint.eventMode = "none";
                node.addChild(hint);
                const face = globalThis.GAME_UI.cardFace(ctx, tokenId, { scale: 0.7 });
                face.position.set(960, 556);
                face.eventMode = "none";
                node.addChild(face);
                // числа характеристик по бокам портрета; ссылки на кнопки —
                // для затемнения недоступных (0 и очков исчерпаны)
                const atkText = T("", 52, 0xffb26e,
                    { stroke: { color: 0x241505, width: 6 } });
                const hpText = T("", 52, 0x9fe08c,
                    { stroke: { color: 0x241505, width: 6 } });
                for (const [txt, x] of [[atkText, 540], [hpText, 1380]]) {
                    txt.anchor.set(0.5, 0.5);
                    txt.position.set(x, 556);
                    txt.eventMode = "none";
                    node.addChild(txt);
                }
                let atkMinus, atkPlus, hpMinus, hpPlus;
                const redraw = () => {
                    atkText.text = `${splitAtk}⚔`;
                    hpText.text = `${splitPoints - splitAtk}♥`;
                    atkMinus.alpha = splitAtk > 0 ? 1 : 0.4;
                    atkPlus.alpha = splitPoints - splitAtk > 0 ? 1 : 0.4;
                    hpMinus.alpha = splitPoints - splitAtk > 0 ? 1 : 0.4;
                    hpPlus.alpha = splitAtk > 0 ? 1 : 0.4;
                };
                const btn = (label, x, y, onTap) => globalThis.GAME_UI.button(ctx, {
                    tex: "button_menu.png", label, x, y, scale: 0.78, fontSize: 42,
                    onTap,
                });
                atkMinus = btn("−", 470, 462, () =>
                    { if (splitAtk > 0) { splitAtk--; sfx("chpoc"); redraw(); } });
                atkPlus = btn("+", 470, 650, () =>
                    { if (splitPoints - splitAtk > 0) { splitAtk++; sfx("chpoc"); redraw(); } });
                hpMinus = btn("−", 1450, 462, () =>
                    { if (splitPoints - splitAtk > 0) { splitAtk++; sfx("chpoc"); redraw(); } });
                hpPlus = btn("+", 1450, 650, () =>
                    { if (splitAtk > 0) { splitAtk--; sfx("chpoc"); redraw(); } });
                node.addChild(atkMinus);
                node.addChild(atkPlus);
                node.addChild(hpMinus);
                node.addChild(hpPlus);
                node.addChild(globalThis.GAME_UI.button(ctx, {
                    tex: "button_menu.png", label: t("split.done"),
                    x: 960, y: 836, scale: 1,
                    onTap: confirmSplit,
                }));
                root.addChild(node);
                splitPanel = node;
                redraw();
            };
            A.confirmSplit = function confirmSplit() {
                if (!splitPanel || !splitToken) return;
                const tokenId = splitToken;
                const atk = splitAtk, hp = splitPoints - splitAtk;
                const cell = splitCell, fromCard = splitCard;
                splitToken = null;
                splitCell = null;
                splitCard = null;
                closeSplitPanel();
                if (splitSpawn("p", tokenId, atk, hp,
                    cell ? cell.col : undefined, cell ? cell.row : undefined, fromCard)) sfx("aqua");
                else floatText(960, 540, t("split.full"), 0xef9f8c);
                refreshHud();
            };

            // ── Панель «Раскопок» (grw39): выбранная своя постройка убрана в
            // сброс — теперь постройка ИЗ СВОЕГО сброса встаёт в её клетку.
            // «Оставить»/Esc — обмен не завершён: клетка пустует, постройки
            // остаются в сбросе. Построек в сбросе нет — панель не открывается.
            A.excavatePanel = null;
            A.excavateCell = null;
            A.closeExcavatePanel = function closeExcavatePanel() {
                if (!excavatePanel) return;
                excavatePanel.destroy({ children: true });
                excavatePanel = null;
                excavateCell = null;
                if (B) B.picking = false;
                refreshHud();
            };
            A.buildingsInDiscard = function buildingsInDiscard() {
                return B.discard.filter((id) => CARDS[id] && CARDS[id].type === "building");
            };
            A.openExcavatePanel = function openExcavatePanel(cell) {
                closeExcavatePanel();
                const blds = buildingsInDiscard();
                if (!blds.length) { // в сбросе построек нет — поменять не на что
                    floatText(cellXY(cell.col, cell.row).x,
                        cellXY(cell.col, cell.row).y - 60, t("excavate.empty"), 0x8a7c5e);
                    return;
                }
                B.picking = true;
                excavateCell = cell;
                const node = new PIXI.Container();
                node.eventMode = "static";
                const dim = new PIXI.Graphics();
                dim.rect(-3000, -2000, 7920, 5080);
                dim.fill({ color: 0x000000, alpha: 0.6 });
                dim.eventMode = "static";
                node.addChild(dim);
                node.addChild(stumpFrame());
                const title = T(t("excavate.title"), 39, 0xf0c96a, { stroke: { color: 0x241505, width: 7.5 } });
                title.anchor.set(0.5, 0);
                title.position.set(960, 297);
                title.eventMode = "none";
                node.addChild(title);
                const hint = T(t("excavate.hint"), 25, 0xd8c79d);
                hint.anchor.set(0.5, 0);
                hint.position.set(960, 354);
                hint.eventMode = "none";
                node.addChild(hint);
                const m = blds.length;
                const spread = Math.min(210, 1260 / m);
                blds.forEach((cardId, idx) => {
                    const c = globalThis.GAME_UI.cardFace(ctx, cardId, { scale: 0.66 });
                    c.position.set(960 + (idx - (m - 1) / 2) * spread, 545);
                    c.eventMode = "static";
                    c.on("pointertap", () => pickExcavate(idx));
                    node.addChild(c);
                });
                node.addChild(globalThis.GAME_UI.button(ctx, {
                    tex: "button_menu.png", label: t("excavate.back"), x: 960, y: 762, scale: 1,
                    onTap: closeExcavatePanel,
                }));
                root.addChild(node);
                excavatePanel = node;
            };
            A.pickExcavate = function pickExcavate(idx) { // idx — номер карты среди построек сброса
                if (!B || !B.picking || !excavatePanel || !excavateCell) return;
                const blds = buildingsInDiscard();
                const cardId = blds[idx];
                if (!cardId) return;
                const cell = excavateCell;
                B.discard.splice(B.discard.indexOf(cardId), 1);
                closeExcavatePanel();
                addUnit("p", cardId, cell.col, cell.row); // ловушка на клетке сработает, как при призыве
                layoutHand();
                redrawHighlight();
                refreshHud();
                checkEnd();
            };

            // ── Панель «Поднятие мёртвых» (dec124): карты СУЩЕСТВ из СВОЕГО
            // сброса — выбрать одну, она уходит в руку (без «Сожжения»).
            // Существ в сбросе нет — заклинание не разыгрывается вовсе
            // (гейт в applySpellPInner, карта и энергия целы).
            A.raisePanel = null;
            A.closeRaisePanel = function closeRaisePanel() {
                if (!raisePanel) return;
                raisePanel.destroy({ children: true });
                raisePanel = null;
                if (B) B.picking = false;
            };
            A.openRaisePanel = function openRaisePanel() {
                closeRaisePanel();
                const units = unitsInDiscard("p");
                if (!units.length) return; // страховка гейта applySpellPInner
                B.picking = true;
                const node = new PIXI.Container();
                node.eventMode = "static";
                const dim = new PIXI.Graphics();
                dim.rect(-3000, -2000, 7920, 5080);
                dim.fill({ color: 0x000000, alpha: 0.6 });
                dim.eventMode = "static";
                node.addChild(dim);
                node.addChild(stumpFrame());
                const title = T(t("raise.title"), 39, 0xf0c96a, { stroke: { color: 0x241505, width: 7.5 } });
                title.anchor.set(0.5, 0);
                title.position.set(960, 297);
                title.eventMode = "none";
                node.addChild(title);
                const hint = T(t("raise.hint"), 25, 0xd8c79d);
                hint.anchor.set(0.5, 0);
                hint.position.set(960, 354);
                hint.eventMode = "none";
                node.addChild(hint);
                const m = units.length;
                const spread = Math.min(210, 1260 / m);
                units.forEach((cardId, idx) => {
                    const c = globalThis.GAME_UI.cardFace(ctx, cardId, { scale: 0.66 });
                    c.position.set(960 + (idx - (m - 1) / 2) * spread, 545);
                    c.eventMode = "static";
                    c.on("pointertap", () => pickRaise(idx));
                    node.addChild(c);
                });
                node.addChild(globalThis.GAME_UI.button(ctx, {
                    tex: "button_menu.png", label: t("raise.back"), x: 960, y: 762, scale: 1,
                    onTap: closeRaisePanel, // карта уже потрачена — эффект вхолостую
                }));
                root.addChild(node);
                raisePanel = node;
            };
            A.pickRaise = function pickRaise(idx) { // idx — среди существ сброса
                if (!B || !B.picking || !raisePanel) return;
                const units = unitsInDiscard("p");
                const cardId = units[idx];
                if (!cardId) return;
                B.discard.splice(B.discard.indexOf(cardId), 1);
                B.hand.push(cardId);
                sfx("acid");
                const p = cellXY(2, 4);
                floatText(p.x, p.y + 84, "↩ " + GAME_LOC.t(`card.${cardId}.name`), 0x9fd489);
                closeRaisePanel();
                layoutHand();
                refreshHud();
            };

            // ── Панель «Плена» (hon197): рука ПРОТИВНИКА целиком — выбрать
            // карту призыва и удалить её ДО КОНЦА БОЯ (не в сброс). Непригодные
            // карты видны, но не кликабельны (как в «Поиске рун»). Карт призыва
            // в руке врага нет — панель не открывается вовсе (гейт в
            // applySpellPInner: карта и энергия целы)
            A.captivatePanel = null;
            A.closeCaptivatePanel = function closeCaptivatePanel() {
                if (!captivatePanel) return;
                captivatePanel.destroy({ children: true });
                captivatePanel = null;
                if (B) B.picking = false;
            };
            A.openCaptivatePanel = function openCaptivatePanel() {
                closeCaptivatePanel();
                if (!B.eHand.some((id) => cardIsSummon(id))) {
                    return; // страховка гейта applySpellPInner
                }
                B.picking = true;
                const node = new PIXI.Container();
                node.eventMode = "static";
                const dim = new PIXI.Graphics();
                dim.rect(-3000, -2000, 7920, 5080);
                dim.fill({ color: 0x000000, alpha: 0.6 });
                dim.eventMode = "static";
                node.addChild(dim);
                node.addChild(stumpFrame());
                const title = T(t("captivate.title"), 39, 0xf0c96a,
                    { stroke: { color: 0x241505, width: 7.5 } });
                title.anchor.set(0.5, 0);
                title.position.set(960, 297);
                title.eventMode = "none";
                node.addChild(title);
                const hint = T(t("captivate.hint"), 25, 0xd8c79d);
                hint.anchor.set(0.5, 0);
                hint.position.set(960, 354);
                hint.eventMode = "none";
                node.addChild(hint);
                const hand = [...B.eHand];
                const m = hand.length;
                const spread = Math.min(210, 1260 / Math.max(1, m));
                hand.forEach((cardId, idx) => {
                    const ok = cardIsSummon(cardId);
                    const c = globalThis.GAME_UI.cardFace(ctx, cardId, { scale: 0.66 });
                    c.position.set(960 + (idx - (m - 1) / 2) * spread, 545);
                    if (!ok) { c.alpha = 0.5; c.eventMode = "none"; } // не призвание — взять нельзя
                    else { c.eventMode = "static"; c.on("pointertap", () => pickCaptivate(idx)); }
                    node.addChild(c);
                });
                node.addChild(globalThis.GAME_UI.button(ctx, {
                    tex: "button_menu.png", label: t("captivate.back"), x: 960, y: 762,
                    scale: 1,
                    onTap: () => closeCaptivatePanel(), // отказ: карта ушла в сброс, эффект вхолостую
                }));
                root.addChild(node);
                captivatePanel = node;
            };
            A.pickCaptivate = function pickCaptivate(idx) { // idx — среди руки врага
                if (!B || !B.picking || !captivatePanel) return;
                const cardId = B.eHand[idx];
                if (!cardId || !cardIsSummon(cardId)) return;
                B.eHand.splice(idx, 1); // удаление до конца боя: не в сброс, не в колоду
                sfx("chpoc");
                const p = cellXY(2, 0);
                floatText(p.x, p.y - 60, "✕ " + GAME_LOC.t(`card.${cardId}.name`), 0x8cd0ef);
                closeCaptivatePanel();
                layoutHand();
                refreshHud();
                checkEnd();
            };

            // ── Панель «Воскрешения» (hon200): карты СУЩЕСТВ из СВОЕГО сброса
            // — выбрать одну и РАЗЫГРАТЬ её без траты энергии (механизм
            // journeySummon: resurrectSummon ждёт клика по клетке зоны
            // призыва; отказ/клик мимо поля — карта возвращается в сброс).
            // Существ в сбросе нет — панель не открывается (гейт в
            // applySpellPInner: карта и энергия целы)
            A.resurrectPanel = null;
            A.closeResurrectPanel = function closeResurrectPanel() {
                if (!resurrectPanel) return;
                resurrectPanel.destroy({ children: true });
                resurrectPanel = null;
                if (B) B.picking = false;
            };
            A.openResurrectPanel = function openResurrectPanel() {
                closeResurrectPanel();
                if (!unitsInDiscard("p").length) return; // страховка гейта
                B.picking = true;
                const node = new PIXI.Container();
                node.eventMode = "static";
                const dim = new PIXI.Graphics();
                dim.rect(-3000, -2000, 7920, 5080);
                dim.fill({ color: 0x000000, alpha: 0.6 });
                dim.eventMode = "static";
                node.addChild(dim);
                node.addChild(stumpFrame());
                const title = T(t("resurrect.title"), 39, 0xf0c96a,
                    { stroke: { color: 0x241505, width: 7.5 } });
                title.anchor.set(0.5, 0);
                title.position.set(960, 297);
                title.eventMode = "none";
                node.addChild(title);
                const hint = T(t("resurrect.hint"), 25, 0xd8c79d);
                hint.anchor.set(0.5, 0);
                hint.position.set(960, 354);
                hint.eventMode = "none";
                node.addChild(hint);
                const units = unitsInDiscard("p");
                const m = units.length;
                const spread = Math.min(210, 1260 / m);
                units.forEach((cardId, idx) => {
                    const c = globalThis.GAME_UI.cardFace(ctx, cardId, { scale: 0.66 });
                    c.position.set(960 + (idx - (m - 1) / 2) * spread, 545);
                    c.eventMode = "static";
                    c.on("pointertap", () => pickResurrect(idx));
                    node.addChild(c);
                });
                node.addChild(globalThis.GAME_UI.button(ctx, {
                    tex: "button_menu.png", label: t("resurrect.back"), x: 960, y: 762,
                    scale: 1,
                    onTap: () => closeResurrectPanel(), // отказ: карта остаётся в сбросе
                }));
                root.addChild(node);
                resurrectPanel = node;
            };
            A.pickResurrect = function pickResurrect(idx) { // idx — среди существ сброса
                if (!B || !B.picking || !resurrectPanel) return;
                const units = unitsInDiscard("p");
                const cardId = units[idx];
                if (!cardId) return;
                // изъятие из сброса на время постановки: разыгранная карта
                // вернётся в сброс сама (путь journeySummon в onCellTap);
                // постановить некуда — карта хотя бы вернётся в сброс
                B.discard.splice(B.discard.indexOf(cardId), 1);
                closeResurrectPanel();
                if (freeCells(summonRows("p", CARDS[cardId])).length && !bubbleBlocked("p", cardId)) {
                    B.resurrectSummon = cardId;
                    redrawHighlight();
                    refreshHud();
                    return;
                }
                B.discard.push(cardId); // поле забито / «Ловушка-пузырь» — в сброс
                layoutHand();
                refreshHud();
            };

            // ── «Обряд перемен» (tim307, просил юзер): после возврата
            // существа в руку игрок сбрасывает карту (панель сброса режима
            // "ritual" — arenaHand) и призывает существо из СВОЕГО сброса
            // в освободившуюся клетку (эта панель). Панель сброса строится
            // ПОСЛЕ ухода самой карты заклинания в сброс (ritualAfterCast
            // из castSpell/update) — иначе в руке была бы лишняя карта и
            // индексы бы «съехали». Клетку запоминает B.ritual.
            A.ritualPanel = null;
            A.ritualCell = null;
            A.ritualChoices = [];
            A.closeRitualPanel = function closeRitualPanel() {
                ritualChoices = [];
                ritualCell = null;
                if (B) { B.ritual = null; B.picking = false; }
                if (!ritualPanel) return;
                ritualPanel.destroy({ children: true });
                ritualPanel = null;
            };
            A.ritualAfterCast = function ritualAfterCast() {
                if (!B || !B.ritual || B.ritual.opened) return false;
                if (B.discarding || B.picking || B.stopped
                    || B.phase !== "player") return false;
                const r = B.ritual;
                r.opened = true;
                // каскады возврата («Река душ») успели занять клетку —
                // призывать некуда, эффект завершён
                if (unitAt(r.col, r.row)) {
                    B.ritual = null;
                    layoutHand();
                    refreshHud();
                    return true;
                }
                if (B.hand.length) { // сперва сброс карты с руки
                    buildDiscardPanel("ritual");
                    return true;
                }
                const cell = { col: r.col, row: r.row };
                B.ritual = null;
                openRitualSummonPanel(cell);
                return true;
            };
            A.openRitualSummonPanel = function openRitualSummonPanel(cell) {
                closeRitualPanel();
                if (!B || !cell || unitAt(cell.col, cell.row)) return false;
                const units = unitsInDiscard("p")
                    .filter((id) => !bubbleBlocked("p", id));
                if (!units.length) { // призывать некого — эффект завершён
                    layoutHand();
                    refreshHud();
                    return false;
                }
                B.picking = true;
                ritualCell = { col: cell.col, row: cell.row };
                ritualChoices = units.slice();
                const node = new PIXI.Container();
                node.eventMode = "static";
                const dim = new PIXI.Graphics();
                dim.rect(-3000, -2000, 7920, 5080);
                dim.fill({ color: 0x000000, alpha: 0.6 });
                dim.eventMode = "static";
                node.addChild(dim);
                node.addChild(stumpFrame());
                const title = T(t("ritual.title"), 39, 0xf0c96a,
                    { stroke: { color: 0x241505, width: 7.5 } });
                title.anchor.set(0.5, 0);
                title.position.set(960, 297);
                title.eventMode = "none";
                node.addChild(title);
                const hint = T(t("ritual.hint"), 25, 0xd8c79d);
                hint.anchor.set(0.5, 0);
                hint.position.set(960, 354);
                hint.eventMode = "none";
                node.addChild(hint);
                const m = units.length;
                const spread = Math.min(210, 1260 / m);
                units.forEach((cardId, idx) => {
                    const c = globalThis.GAME_UI.cardFace(ctx, cardId, { scale: 0.66 });
                    c.position.set(960 + (idx - (m - 1) / 2) * spread, 545);
                    c.eventMode = "static";
                    c.on("pointertap", () => pickRitualSummon(idx));
                    node.addChild(c);
                });
                node.addChild(globalThis.GAME_UI.button(ctx, {
                    tex: "button_menu.png", label: t("ritual.back"), x: 960, y: 762,
                    scale: 1,
                    onTap: closeRitualPanel, // без выбора — призыва нет
                }));
                root.addChild(node);
                ritualPanel = node;
                return true;
            };
            A.pickRitualSummon = function pickRitualSummon(idx) {
                if (!B || !B.picking || !ritualPanel) return false;
                const cardId = ritualChoices[idx];
                const cell = ritualCell;
                if (!cardId || !cell) return false;
                closeRitualPanel();
                const di = B.discard.indexOf(cardId);
                if (di < 0 || unitAt(cell.col, cell.row)) {
                    layoutHand();
                    refreshHud();
                    return true;
                }
                B.discard.splice(di, 1);
                addUnit("p", cardId, cell.col, cell.row);
                B.discard.push(cardId); // разыгранная карта — обратно в сброс
                const p = cellXY(cell.col, cell.row);
                floatText(p.x, p.y - 96,
                    GAME_LOC.t(`card.${cardId}.name`), 0xb7d0ef);
                sfx("chpoc");
                layoutHand();
                refreshHud();
                checkEnd();
                return true;
            };

            // ── «Огр-людоед» (str310, W234 — спека юзера): при приходе на
            // поле боя владелец выбирает, кого убить, — ЛЮБОЕ своё существо
            // или самого Огра. Панель показывает карты всех своих существ
            // поля (текущие ⚔/♥ — подписью под картой); клик — гибель
            // выбранного. Escape — выбор по умолчанию: гибнет сам Огр
            // (эффект обязателен, «без выбора» оставить нельзя).
            A.ogrePanel = null;
            A.ogreChoices = [];
            A.ogreSource = null;
            A.closeOgrePanel = function closeOgrePanel() {
                ogreChoices = [];
                ogreSource = null;
                if (B) B.picking = false;
                if (!ogrePanel) return;
                ogrePanel.destroy({ children: true });
                ogrePanel = null;
            };
            A.openOgrePanel = function openOgrePanel(src) {
                closeOgrePanel();
                if (!B || !B.units.includes(src)) return false;
                const choices = B.units.filter((v) => v.side === src.side
                    && v.def.type === "unit" && B.units.includes(v));
                if (!choices.length) return false;
                B.picking = true;
                ogreChoices = choices.slice();
                ogreSource = src;
                const node = new PIXI.Container();
                node.eventMode = "static";
                const dim = new PIXI.Graphics();
                dim.rect(-3000, -2000, 7920, 5080);
                dim.fill({ color: 0x000000, alpha: 0.6 });
                dim.eventMode = "static";
                node.addChild(dim);
                node.addChild(stumpFrame());
                const title = T(t("ogre.title"), 39, 0xf0c96a,
                    { stroke: { color: 0x241505, width: 7.5 } });
                title.anchor.set(0.5, 0);
                title.position.set(960, 262);
                title.eventMode = "none";
                node.addChild(title);
                const hint = T(t("ogre.hint"), 25, 0xd8c79d);
                hint.anchor.set(0.5, 0);
                hint.position.set(960, 320);
                hint.eventMode = "none";
                node.addChild(hint);
                const m = choices.length;
                const cols = Math.min(7, m);
                const rows = Math.ceil(m / cols);
                const scale = Math.min(0.55, 580 / (rows * 495));
                const cw = 337 * scale, ch = 495 * scale;
                const gapX = 12, gapY = 26;
                const totalW = cols * cw + (cols - 1) * gapX;
                const x0 = 960 - totalW / 2 + cw / 2;
                const y0 = 390 + ch / 2;
                choices.forEach((v, idx) => {
                    const c = new PIXI.Container();
                    const id = cardIdOf(v.def);
                    const face = id ? globalThis.GAME_UI.cardFace(ctx, id, { scale })
                        : (() => { // служебный жетон без карты каталога
                            const fb = new PIXI.Container();
                            const g = new PIXI.Graphics();
                            g.roundRect(-168, -247, 336, 494, 18);
                            g.fill({ color: 0x2a2018 });
                            g.stroke({ width: 4, color: 0x8a6a3a });
                            fb.addChild(g);
                            const nm = T(id ? GAME_LOC.t(`card.${id}.name`) : "…",
                                30, 0xf3e6c2, { align: "center", wordWrap: true,
                                    wordWrapWidth: 300 });
                            nm.anchor.set(0.5);
                            fb.addChild(nm);
                            fb.scale.set(scale);
                            return fb;
                        })();
                    c.addChild(face);
                    const stat = T(`${v.curAtk}⚔ ${Math.max(0, v.hp)}♥`, 22,
                        0xf3e6c2, { stroke: { color: 0x1c1207, width: 4 } });
                    stat.anchor.set(0.5, 0);
                    stat.position.set(0, ch / 2 + 2);
                    stat.eventMode = "none";
                    c.addChild(stat);
                    c.position.set(x0 + (idx % cols) * (cw + gapX),
                        y0 + Math.floor(idx / cols) * (ch + gapY));
                    c.eventMode = "static";
                    c.cursor = "pointer";
                    c.hitArea = new PIXI.Rectangle(-cw / 2, -ch / 2,
                        cw, ch + 30);
                    c.on("pointertap", () => pickOgre(idx));
                    node.addChild(c);
                });
                root.addChild(node);
                ogrePanel = node;
                return true;
            };
            A.pickOgre = function pickOgre(idx) {
                if (!B || !B.picking || !ogrePanel) return false;
                const u = ogreChoices[idx];
                if (!u) return false;
                closeOgrePanel();
                if (!B.units.includes(u)) return true;
                const p = cellXY(u.col, u.row);
                const id = cardIdOf(u.def);
                killUnit(u, null);
                floatText(p.x, p.y - 66,
                    id ? GAME_LOC.t(`card.${id}.name`) : "☠", 0xef9f8c);
                sfx("chpoc");
                checkEnd();
                return true;
            };
            A.ogreEscape = function ogreEscape() {
                const src = ogreSource;
                closeOgrePanel();
                if (!B || !src || !B.units.includes(src)) return false;
                const p = cellXY(src.col, src.row);
                const id = cardIdOf(src.def);
                killUnit(src, null);
                floatText(p.x, p.y - 66,
                    id ? GAME_LOC.t(`card.${id}.name`) : "☠", 0xef9f8c);
                sfx("chpoc");
                checkEnd();
                return true;
            };

            // ── Панель «Пытки разума» (dec125): выбрать, КТО сбрасывает
            // 2 случайные карты с руки — вы или противник. Сторона с пустой
            // рукой не выбирается (эффект по ней пуст); у обеих пусто —
            // заклинание не разыгрывается (гейт в applySpellPInner).
            A.torturePanel = null;
            A.tortureCount = 2;
            A.tortureShroud = false; // «Пробой савана» (dec319): та же панель, другие тексты и эффект
            A.closeTorturePanel = function closeTorturePanel() {
                if (!torturePanel) return;
                torturePanel.destroy({ children: true });
                torturePanel = null;
                if (B) B.picking = false;
            };
            A.openTorturePanel = function openTorturePanel(n, shroud) {
                closeTorturePanel();
                tortureCount = n;
                tortureShroud = !!shroud;
                B.picking = true;
                const node = new PIXI.Container();
                node.eventMode = "static";
                const dim = new PIXI.Graphics();
                dim.rect(-3000, -2000, 7920, 5080);
                dim.fill({ color: 0x000000, alpha: 0.6 });
                dim.eventMode = "static";
                node.addChild(dim);
                node.addChild(stumpFrame());
                const title = T(t(tortureShroud ? "shroud.title" : "torture.title"), 39, 0xf0c96a, { stroke: { color: 0x241505, width: 7.5 } });
                title.anchor.set(0.5, 0);
                title.position.set(960, 297);
                title.eventMode = "none";
                node.addChild(title);
                const hint = T(tortureShroud ? t("shroud.hint")
                    : t("torture.hint", { n: tortureCount }), 25, 0xd8c79d);
                hint.anchor.set(0.5, 0);
                hint.position.set(960, 354);
                hint.eventMode = "none";
                node.addChild(hint);
                const whoBtn = (key, side, x) => {
                    const btn = globalThis.GAME_UI.button(ctx, {
                        tex: "button_menu.png", label: t(key), x, y: 560, scale: 1,
                        onTap: () => pickTorture(side),
                    });
                    if (!(side === "p" ? B.hand : B.eHand).length) btn.alpha = 0.45;
                    return btn;
                };
                node.addChild(whoBtn("torture.you", "p", 660));
                node.addChild(whoBtn("torture.foe", "e", 1260));
                root.addChild(node);
                torturePanel = node;
            };
            A.pickTorture = function pickTorture(side) {
                if (!B || !B.picking || !torturePanel) return;
                closeTorturePanel();
                if (tortureShroud) shroudBreakCast("p", side);
                else randomDiscard(side, tortureCount);
            };

            // ── «Счетовод» (W347, спека юзера; СЕКРЕТНЫЙ герой подземелья
            // Мудрости): панель выбора числа 0..9 в начале хода игрока.
            // Карты этой стоимости нельзя разыгрывать до начала его
            // следующего хода (обе стороны, включая ход противника).
            // Открывается после марша (playerTurnStart → openTurnStartPanels);
            // выбор обязателен — Escape панель не закрывает. ИИ выбирает сам
            // (aiPickCostBan).
            A.costBanPanel = null;
            A.closeCostBanPanel = function closeCostBanPanel() {
                if (!costBanPanel) return;
                costBanPanel.destroy({ children: true });
                costBanPanel = null;
                if (B) B.picking = false;
            };
            A.openCostBanPanel = function openCostBanPanel() {
                if (!B || !root || B.phase === "over" || B.stopped) return false;
                if (!B.costBanPick) return false;
                closeCostBanPanel();
                B.picking = true;
                const node = new PIXI.Container();
                node.eventMode = "static";
                const dim = new PIXI.Graphics();
                dim.rect(-3000, -2000, 7920, 5080);
                dim.fill({ color: 0x000000, alpha: 0.6 });
                dim.eventMode = "static";
                node.addChild(dim);
                node.addChild(stumpFrame());
                const title = T(t("costban.title"), 39, 0xf0c96a,
                    { stroke: { color: 0x241505, width: 7.5 } });
                title.anchor.set(0.5, 0);
                title.position.set(960, 297);
                title.eventMode = "none";
                node.addChild(title);
                const hint = T(t("costban.hint"), 24, 0xd8c79d,
                    { wordWrap: true, wordWrapWidth: 1260, align: "center",
                      lineHeight: 30 });
                hint.anchor.set(0.5, 0);
                hint.position.set(960, 354);
                hint.eventMode = "none";
                node.addChild(hint);
                for (let n = 0; n <= 9; n++) {
                    const col = n % 5, row = (n / 5) | 0;
                    node.addChild(globalThis.GAME_UI.button(ctx, {
                        tex: "button_menu.png", label: String(n),
                        x: 480 + col * 240, y: 515 + row * 120,
                        scale: 0.78, fontSize: 40,
                        onTap: () => pickCostBan(n),
                    }));
                }
                root.addChild(node);
                costBanPanel = node;
                return true;
            };
            A.pickCostBan = function pickCostBan(n) {
                if (!B || !costBanPanel) return false;
                const num = n | 0;
                if (num < 0 || num > 9) return false;
                B.costBanPick = false;
                closeCostBanPanel();
                B.costBans = B.costBans || { p: null, e: null };
                B.costBans.p = num;
                heroAbilUse("p", "costBan");
                floatText(960, 840,
                    GAME_LOC.t("arena.costBanFloat", { n: num }), 0x8cd0ef);
                sfx("chpoc");
                layoutHand();
                redrawHighlight();
                refreshHud();
                if (A.refreshCostBanHud) refreshCostBanHud();
                openTurnStartPanels(); // остальные панели начала хода
                return true;
            };

            // «Запретные знания» (dec130, просил юзер): панель «кто берёт
            // 3 карты и теряет 2 жизни» — зеркало «Пытки разума»
            A.forbiddenPanel = null;
            A.forbiddenCfg = null;
            A.closeForbiddenPanel = function closeForbiddenPanel() {
                if (!forbiddenPanel) return;
                forbiddenPanel.destroy({ children: true });
                forbiddenPanel = null;
                if (B) B.picking = false;
            };
            A.openForbiddenPanel = function openForbiddenPanel(cfg) {
                closeForbiddenPanel();
                forbiddenCfg = cfg;
                B.picking = true;
                const node = new PIXI.Container();
                node.eventMode = "static";
                const dim = new PIXI.Graphics();
                dim.rect(-3000, -2000, 7920, 5080);
                dim.fill({ color: 0x000000, alpha: 0.6 });
                dim.eventMode = "static";
                node.addChild(dim);
                node.addChild(stumpFrame());
                const title = T(t("forbidden.title"), 39, 0xf0c96a,
                    { stroke: { color: 0x241505, width: 7.5 } });
                title.anchor.set(0.5, 0);
                title.position.set(960, 297);
                title.eventMode = "none";
                node.addChild(title);
                const hint = T(t("forbidden.hint",
                    { n: forbiddenCfg.draw, hp: forbiddenCfg.dmg }), 25, 0xd8c79d);
                hint.anchor.set(0.5, 0);
                hint.position.set(960, 354);
                hint.eventMode = "none";
                node.addChild(hint);
                const whoBtn = (key, side, x) => globalThis.GAME_UI.button(ctx, {
                    tex: "button_menu.png", label: t(key), x, y: 560, scale: 1,
                    onTap: () => pickForbidden(side),
                });
                node.addChild(whoBtn("torture.you", "p", 660));
                node.addChild(whoBtn("torture.foe", "e", 1260));
                root.addChild(node);
                forbiddenPanel = node;
            };
            A.pickForbidden = function pickForbidden(side) {
                if (!B || !B.picking || !forbiddenPanel) return;
                closeForbiddenPanel();
                if (side === "p") drawCards(forbiddenCfg.draw);
                else drawEnemy(forbiddenCfg.draw);
                damageBase(side, forbiddenCfg.dmg,
                    { x: 960, y: side === "p" ? 840 : 240, fill: 0xff8f6e });
                refreshHud();
                checkEnd();
            };

            // «Кровавая луна» (dec160, просил юзер): потратьте от 1 до N жизней
            // своей базы (на ваш выбор — кнопка на каждую трату) — получите
            // столько же энергии. Кнопки дороже текущей базы потушены; тратить
            // ВСЁ (0♥) можно — проигрыш свой выбор. ИИ панели не открывает —
            // его ветка в enemyCastSpellEffect
            A.moonPanel = null;
            A.moonMax = 3;
            A.closeMoonPanel = function closeMoonPanel() {
                if (!moonPanel) return;
                moonPanel.destroy({ children: true });
                moonPanel = null;
                if (B) B.picking = false;
            };
            A.openMoonPanel = function openMoonPanel(maxN) {
                closeMoonPanel();
                const cap = Math.min(maxN, B.playerBase | 0);
                if (cap < 1) return; // тратить нечего — эффект вхолостую
                moonMax = cap;
                B.picking = true;
                const node = new PIXI.Container();
                node.eventMode = "static";
                const dim = new PIXI.Graphics();
                dim.rect(-3000, -2000, 7920, 5080);
                dim.fill({ color: 0x000000, alpha: 0.6 });
                dim.eventMode = "static";
                node.addChild(dim);
                node.addChild(stumpFrame());
                const title = T(t("moon.title"), 39, 0xf0c96a, { stroke: { color: 0x241505, width: 7.5 } });
                title.anchor.set(0.5, 0);
                title.position.set(960, 297);
                title.eventMode = "none";
                node.addChild(title);
                const hint = T(t("moon.hint"), 25, 0xd8c79d);
                hint.anchor.set(0.5, 0);
                hint.position.set(960, 354);
                hint.eventMode = "none";
                node.addChild(hint);
                for (let k = 1; k <= cap; k++) {
                    const x = cap === 1 ? 960 : 710 + (k - 1) * (500 / Math.max(1, cap - 1));
                    node.addChild(globalThis.GAME_UI.button(ctx, {
                        tex: "button_menu.png",
                        label: t("moon.pay", { n: k }),
                        x, y: 560, scale: 1,
                        onTap: () => pickMoon(k),
                    }));
                }
                root.addChild(node);
                moonPanel = node;
            };
            A.pickMoon = function pickMoon(n) {
                if (!B || !B.picking || !moonPanel) return;
                closeMoonPanel();
                const k = Math.min(n, moonMax, B.playerBase);
                if (k < 1) return;
                loseLife("p", k); // «потратьте» — потеря жизней, не урон (dec160);
                // заодно флаг dec329 и +1/+1 «Голодным духам» (dec328)
                B.energy += k;
                floatText(960, 840, `−${k}♥ +${k}⚡`, 0xef9f8c);
                punch(root.hud);
                refreshHud();
                checkEnd();
            };

            // «Сделка с бездной» (dec329, W297 — спека юзера): возьмите от 1
            // до 3 карт и потеряйте столько же жизней; если в этот ход жизни
            // уже терялись (B.lifeLost.p) — на 1 меньше. Кнопка на каждое
            // количество; цена подписана с учётом скидки. База не ниже нуля:
            // кнопок больше, чем жизней, не бывает (как у «Кровавой луны»)
            A.dealPanel = null;
            A.dealMax = 3;
            A.closeDealPanel = function closeDealPanel() {
                if (!dealPanel) return;
                dealPanel.destroy({ children: true });
                dealPanel = null;
                if (B) B.picking = false;
            };
            A.openDealPanel = function openDealPanel(maxN) {
                closeDealPanel();
                const cap = Math.min(maxN, B.playerBase | 0);
                if (cap < 1) return; // брать нечего — эффект вхолостую
                dealMax = cap;
                B.picking = true;
                const node = new PIXI.Container();
                node.eventMode = "static";
                const dim = new PIXI.Graphics();
                dim.rect(-3000, -2000, 7920, 5080);
                dim.fill({ color: 0x000000, alpha: 0.6 });
                dim.eventMode = "static";
                node.addChild(dim);
                node.addChild(stumpFrame());
                const title = T(t("deal.title"), 39, 0xf0c96a, { stroke: { color: 0x241505, width: 7.5 } });
                title.anchor.set(0.5, 0);
                title.position.set(960, 297);
                title.eventMode = "none";
                node.addChild(title);
                const hint = T(t("deal.hint"), 25, 0xd8c79d);
                hint.anchor.set(0.5, 0);
                hint.position.set(960, 354);
                hint.eventMode = "none";
                node.addChild(hint);
                const disc = B.lifeLost && B.lifeLost.p ? 1 : 0;
                for (let k = 1; k <= cap; k++) {
                    const x = cap === 1 ? 960 : 710 + (k - 1) * (500 / Math.max(1, cap - 1));
                    node.addChild(globalThis.GAME_UI.button(ctx, {
                        tex: "button_menu.png",
                        label: t("deal.pay", { n: k, hp: Math.max(0, k - disc) }),
                        x, y: 560, scale: 1,
                        onTap: () => pickDeal(k),
                    }));
                }
                root.addChild(node);
                dealPanel = node;
            };
            A.pickDeal = function pickDeal(n) {
                if (!B || !B.picking || !dealPanel) return;
                closeDealPanel();
                const k = Math.min(n, dealMax);
                if (k < 1) return;
                const disc = B.lifeLost && B.lifeLost.p ? 1 : 0;
                drawCards(k); // сначала карты (спека: «возьмите … и потеряйте»)
                const cost = Math.max(0, k - disc);
                if (cost > 0) loseLife("p", cost); // «потеряйте столько же жизней»
                floatText(960, 840,
                    `+${k} ⤴${cost > 0 ? ` −${cost}♥` : ""}`, cost > 0 ? 0xef9f8c : 0xc9a0ef);
                layoutHand();
                refreshHud();
                checkEnd();
            };
        }
    };
})();
