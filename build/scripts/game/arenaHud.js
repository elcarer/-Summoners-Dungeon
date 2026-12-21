// СЦЕНА «АРЕНА»: HUD, оверлеи, баннер.
// Модуль только вешает функции/состояние на общий контекст A (см. arenaCore.js);
// внутри установщика — with (A), поэтому тела видят общие имена как раньше.
(function () {
    globalThis.GAME_ARENA.installHud = function installHud(A) {
        with (A) {
            // ── W285 (юзер): HUD шести счётчиков стихий (Таннар) ──────────────
            // Ряд логотипов стихий у карты героя: пустая ячейка тусклая,
            // наполненная — яркая с ободом цвета стихии; над рядом
            // «Счётчики стихий N/6». Только герою со способностью
            // elemCounters (arenaCards). Порядок — как в спеке юзера W284.
            const EH_ELEMS = ["strength", "growth", "wisdom", "time", "honor", "decay"];
            const EH_COL = { strength: 0xff7a4e, growth: 0x8fe06a, wisdom: 0x5cc8ff,
                time: 0xc98bff, honor: 0xffd06a, decay: 0x9dff7a };
            const EH_CELL = 46, EH_GAP = 6;
            const EH_W = EH_ELEMS.length * EH_CELL + (EH_ELEMS.length - 1) * EH_GAP;
            // ── HUD боя ────────────────────────────────────────────────────────
            A.buildHud = function buildHud() {
                const c = new PIXI.Container();
                // W353: элементы СВОЕЙ части HUD — в ход врага гаснут (turnDimTick)
                const pNodes = [];
                // декор HUD — «хром»: клики сквозь него. Раскладка — по референсу
                // юзера (for_work/референсы/new_UI_battle.png): колоды в углах,
                // панели параметров у своих колод, сброс и «Конец хода» справа
                // внизу, полоса базы врага — сверху по центру.

                // полоса жизней базы врага, число — в центре полосы; по краям —
                // его энергия и карты (иконки юзера, раскладка по референсу
                // for_work/референсы/new_UI_battle.png)
                const eBar = new PIXI.Graphics();
                eBar.eventMode = "none";
                c.addChild(eBar);
                const eBaseT = T("", 22, 0xffff99, { stroke: { color: 0x2a1c10, width: 5 } });
                eBaseT.anchor.set(0.5, 0.5);
                eBaseT.position.set(962, 47);
                eBaseT.eventMode = "none";
                c.addChild(eBaseT);
                const digitStyle = { stroke: { color: 0x16283a, width: 6 } };
                const eEnergyIcon = new PIXI.Sprite(uiTex("UI_energy.png"));
                eEnergyIcon.position.set(682, 10); // +3px вправо (просил юзер)
                eEnergyIcon.eventMode = "none";
                c.addChild(eEnergyIcon);
                const eEnergyT = T("", 42, 0x9fd8e4, digitStyle);
                eEnergyT.anchor.set(0.5);
                eEnergyT.position.set(718, 46);
                eEnergyT.eventMode = "none";
                c.addChild(eEnergyT);
                const eCardsIcon = new PIXI.Sprite(uiTex("UI_cards_hand.png"));
                eCardsIcon.position.set(1164, 8);
                eCardsIcon.eventMode = "none";
                c.addChild(eCardsIcon);
                // жёлтым — как число карт игрока (просил юзер; было голубым)
                const eCardsT = T("", 40, 0xffcc66, { stroke: { color: 0x3a2408, width: 6 } });
                eCardsT.anchor.set(0.5);
                eCardsT.position.set(1200, 44);
                eCardsT.eventMode = "none";
                c.addChild(eCardsT);

                // колода врага — рубашка по стихии боя (гоблины/природа); клик
                // показывает, какие карты у него остались. Сдвинута влево
                // (просил юзер): плашку с именем убрали, на старом месте колоды
                // теперь его сброс
                const eDeckPile = new PIXI.Sprite(uiTex(enemyBackTex()));
                eDeckPile.position.set(1545, 24);
                eDeckPile.scale.set(0.74); // 230×338 → 170×250
                eDeckPile.eventMode = "static";
                eDeckPile.on("pointertap", () => { if (ctx.sfx) ctx.sfx(); openOverlay("edeck"); });
                c.addChild(eDeckPile);
                // счётчики стопок колоды/сброса — «голые» числа у низа карты,
                // без подложки (W252, юзер: так смотрится лучше; круглые
                // бейджи W249 убраны)
                const eDeckCnt = T("", 44, 0xf3e6c2, { stroke: { color: 0x1c1207, width: 9 } });
                eDeckCnt.anchor.set(0.5, 1);
                eDeckCnt.position.set(1630, 274);
                eDeckCnt.eventMode = "none";
                c.addChild(eDeckCnt);

                // сброс врага — на прежнем месте его колоды: пусто — тусклая
                // полупрозрачная рубашка стихии боя, в бою — последняя ушедшая
                // карта приглушённым лицом; клик — просмотр сброса (механика
                // сброса игрока, просил юзер)
                const eDiscardFace = new PIXI.Sprite(uiTex(enemyBackTex()));
                eDiscardFace.position.set(1725, 24);
                eDiscardFace.scale.set(0.74); // рубашка 230×338 → слот 170×250
                eDiscardFace.tint = 0x5a5a5a;
                eDiscardFace.alpha = 0.6;
                eDiscardFace.eventMode = "static";
                eDiscardFace.on("pointertap", () => { if (ctx.sfx) ctx.sfx(); openOverlay("ediscard"); });
                c.addChild(eDiscardFace);
                const eDiscardCnt = T("", 44, 0xf3e6c2, { stroke: { color: 0x1c1207, width: 9 } });
                eDiscardCnt.anchor.set(0.5, 1);
                eDiscardCnt.position.set(1810, 274);
                eDiscardCnt.eventMode = "none";
                c.addChild(eDiscardCnt);

                // карта персонажа врага (просил юзер): под его колодой, её
                // baseHp — жизни базы врага. Наведение — рост до натурального
                // размера (как у карточки героя игрока). У драфта/Рощи карты
                // пока нет — держатель не строится
                // W256: бой Арены — верхний герой экрана (кресла меняются)
                const eHeroDef = B.watch ? HEROES[B.watch.top] || null
                    : ENCOUNTERS[B.encId] && ENCOUNTERS[B.encId].hero
                    && HEROES[ENCOUNTERS[B.encId].hero]
                    ? HEROES[ENCOUNTERS[B.encId].hero] : null;
                if (eHeroDef) {
                    const eHeroHolder = new PIXI.Container();
                    eHeroHolder.position.set(1740, 286);
                    eHeroHolder.hitArea = new PIXI.Rectangle(0, 0, 143, 210);
                    const eHeroCard = new PIXI.Sprite(uiTex(`heroes/${eHeroDef.img}.png`));
                    eHeroCard.scale.set(0.62); // 230×338 → ~143×210
                    eHeroCard.eventMode = "none";
                    eHeroHolder.addChild(eHeroCard);
                    ctx.heroHover(eHeroHolder, eHeroCard, -50, 0); // большой вид: край 1920
                    c.addChild(eHeroHolder);
                }

                // база игрока — зелёная полоса в левой колонке, между картой
                // героя и его колодой, число — в её центре (просил юзер); по
                // краям трека справа внизу — энергия и карты игрока (иконки
                // юзера): текущее число у энергии сопровождает «+добавка» по
                // положению шкалы, у карт — «рука+добавка» (референс юзера)
                const pBar = new PIXI.Graphics();
                pBar.eventMode = "none";
                c.addChild(pBar);
                pNodes.push(pBar);
                const pBaseT = T("", 22, 0xffff99, { stroke: { color: 0x2a1c10, width: 5 } });
                pBaseT.anchor.set(0.5, 0.5);
                pBaseT.position.set(239, 778);
                pBaseT.eventMode = "none";
                c.addChild(pBaseT);
                pNodes.push(pBaseT);
                const pEnergyIcon = new PIXI.Sprite(uiTex("UI_energy.png"));
                pEnergyIcon.position.set(1425, 588); // +3px вправо (просил юзер)
                pEnergyIcon.eventMode = "none";
                c.addChild(pEnergyIcon);
                const pEnergyT = T("", 42, 0x9fd8e4, digitStyle);
                pEnergyT.anchor.set(0.5);
                pEnergyT.position.set(1461, 624);
                pEnergyT.eventMode = "none";
                c.addChild(pEnergyT);
                // «−X» при наведении на карту руки (просил юзер): сколько
                // энергии уйдёт на розыгрыш; краснеет, если энергии не хватает
                const pEnergyCostT = T("", 30, 0xffd98c, { stroke: { color: 0x0e1826, width: 6 } });
                pEnergyCostT.anchor.set(1, 0.5);
                pEnergyCostT.position.set(1417, 624);
                pEnergyCostT.eventMode = "none";
                c.addChild(pEnergyCostT);
                const pEnergyGainT = T("", 30, 0x9fd3d3, { stroke: { color: 0x0e1826, width: 6 } });
                pEnergyGainT.anchor.set(0, 0.5);
                pEnergyGainT.position.set(1488, 624);
                pEnergyGainT.eventMode = "none";
                c.addChild(pEnergyGainT);
                pNodes.push(pEnergyIcon, pEnergyT, pEnergyCostT, pEnergyGainT);
                const pCardsIcon = new PIXI.Sprite(uiTex("UI_cards_hand.png"));
                pCardsIcon.position.set(1822, 586);
                pCardsIcon.eventMode = "none";
                c.addChild(pCardsIcon);
                const pCardsT = T("", 36, 0xffcc66, { stroke: { color: 0x3a2408, width: 6 } });
                pCardsT.anchor.set(0.5);
                pCardsT.position.set(1858, 622);
                pCardsT.eventMode = "none";
                c.addChild(pCardsT);
                pNodes.push(pCardsIcon, pCardsT);

                // колода игрока — рубашка его стихии (просил юзер: вместо общей
                // card_back_min) в левом нижнем углу; клик — просмотр
                const pDeckPile = new PIXI.Sprite(uiTex(playerBackTex()));
                pDeckPile.position.set(25, 806);
                pDeckPile.scale.set(0.775, (0.775 * 330) / 338); // 230×338 → 178×256
                pDeckPile.eventMode = "static";
                pDeckPile.on("pointertap", () => { if (ctx.sfx) ctx.sfx(); openOverlay("deck"); });
                c.addChild(pDeckPile);
                const pDeckCnt = T("", 44, 0xf3e6c2, { stroke: { color: 0x1c1207, width: 9 } });
                pDeckCnt.anchor.set(0.5, 1);
                pDeckCnt.position.set(114, 1062);
                pDeckCnt.eventMode = "none";
                c.addChild(pDeckCnt);
                pNodes.push(pDeckPile, pDeckCnt);

                // сброс игрока — СПРАВА от его колоды (просил юзер): как пара
                // «колода-сброс» врага, тот же размер слота, что и колода.
                // Пусто — тусклая полупрозрачная рубашка стихии, в бою —
                // последняя ушедшая карта приглушённым лицом; клик — просмотр
                const discardFace = new PIXI.Sprite(uiTex(playerBackTex()));
                discardFace.position.set(213, 806);
                discardFace.scale.set(0.775, (0.775 * 330) / 338); // как колода: 230×338 → 178×250
                discardFace.tint = 0x5a5a5a;
                discardFace.alpha = 0.6;
                discardFace.eventMode = "static";
                discardFace.on("pointertap", () => { if (ctx.sfx) ctx.sfx(); openOverlay("discard"); });
                c.addChild(discardFace);
                const discardCnt = T("", 44, 0xf3e6c2, { stroke: { color: 0x1c1207, width: 9 } });
                discardCnt.anchor.set(0.5, 1);
                discardCnt.position.set(302, 1062);
                discardCnt.eventMode = "none";
                c.addChild(discardCnt);
                pNodes.push(discardFace, discardCnt);

                // «Конец хода» — слева от сброса (кнопка-сфера без надписи)
                const endBtn = new PIXI.Sprite(uiTex("button_end.png"));
                endBtn.position.set(1477, 836); // 151×174 в натуральном масштабе
                endBtn.eventMode = "static";
                endBtn.on("pointertap", () => { if (ctx.sfx) ctx.sfx(); api.endTurn(); });
                c.addChild(endBtn);
                const endLabel = T(t("arena.endTurn"), 28, 0xffe9b0,
                    { stroke: { color: 0x1c1207, width: 5 }, wordWrap: true, wordWrapWidth: 120,
                      breakWords: true, align: "center", lineHeight: 22 });
                endLabel.anchor.set(0.5);
                endLabel.position.set(1552, 919);
                endLabel.eventMode = "none";
                c.addChild(endLabel);

                // шкала конца хода «+карты ↔ +энергия» (применится по «Конец»),
                // над сбросом; бегунок — синяя сфера button_1. Меток у трека нет:
                // добавки теперь видны на иконках энергии и карт по краям
                const slWrap = new PIXI.Container();
                slWrap.position.set(1663, 626);
                // W248: трек — спрайты: канавка в бронзе + синяя «мана»-доля
                // (9-slice по длине), засечки — Graphics; долю и засечки
                // выставляет refreshSlider
                const slTrack = new PIXI.Container();
                const slBg = globalThis.GAME_UI.slice9(ctx, "slider_track.png", SLIDER_W, 24, 26, 0);
                slBg.position.set(-SLIDER_W / 2, -12);
                const slFill = globalThis.GAME_UI.slice9(ctx, "slider_fill.png", 40, 13, 12, 0);
                const slTicks = new PIXI.Graphics();
                slTrack.addChild(slBg, slFill, slTicks);
                slTrack.userData = { fill: slFill, ticks: slTicks };
                slTrack.hitArea = new PIXI.Rectangle(-SLIDER_W / 2, -18, SLIDER_W, 36);
                slWrap.addChild(slTrack);
                const slThumb = new PIXI.Sprite(uiTex("button_1.png"));
                slThumb.anchor.set(0.5);
                slThumb.scale.set(0.81); // 99×128 → ~80×104
                slWrap.addChild(slThumb);
                slTrack.on("pointerdown", sliderGrab);
                slThumb.on("pointerdown", sliderGrab);
                c.addChild(slWrap);
                // иконки и числа — ПОВЕРХ трека и бегунка (просил юзер): полоска
                // заходит под края иконок, ползунок у краёв — под числа; клики
                // не теряются: у иконок и чисел eventMode "none"
                c.addChild(pEnergyIcon);
                c.addChild(pEnergyT);
                c.addChild(pCardsIcon);
                c.addChild(pCardsT);
                c.addChild(pEnergyGainT);

                // W353 (юзер): подсказка над ползунком шкалы — висит в первом
                // бою после «Новой игры», пока игрок не изменит значение
                // ползунка (после — больше не появляется; G.sliderHintDone)
                const sliderHint = T(t("arena.sliderHint"), 22, 0xffe9b0, {
                    stroke: { color: 0x1c1207, width: 5 },
                    wordWrap: true, wordWrapWidth: 430,
                    align: "center", lineHeight: 26,
                });
                sliderHint.anchor.set(0.5, 1);
                sliderHint.position.set(SLIDER_X, 566);
                sliderHint.eventMode = "none";
                sliderHint.visible = !!(B && !B.watch && G && !G.sliderHintDone);
                c.addChild(sliderHint);

                // настройки — левый верхний угол
                const gear = new PIXI.Sprite(uiTex("icon_setting.png"));
                gear.anchor.set(0.5);
                gear.scale.set(0.92);
                gear.position.set(57, 57);
                gear.eventMode = "static";
                gear.on("pointertap", () => { if (ctx.sfx) ctx.sfx(); openOverlay("settings"); });
                c.addChild(gear);

                // журнал боя (W194 — юзер): кнопка рядом с шестерёнкой —
                // открывает скролльный список розыгрышей/атак/ловушек;
                // W195: текстура button_attack (просил юзер)
                const logBtn = new PIXI.Sprite(uiTex("button_attack.png"));
                logBtn.anchor.set(0.5);
                logBtn.scale.set(0.3); // 113×210 → ~34×63
                logBtn.position.set(124, 55);
                logBtn.eventMode = "static";
                logBtn.on("pointertap", () => { if (ctx.sfx) ctx.sfx(); openOverlay("log"); });
                c.addChild(logBtn);
                const logLabel = T(t("arena.logBtn"), 20, 0xf3e6c2,
                    { stroke: { color: 0x1c1207, width: 5 } });
                logLabel.anchor.set(0.5);
                logLabel.position.set(124, 97);
                logLabel.eventMode = "none";
                c.addChild(logLabel);

                // W253 (юзер): снаряжение — медальон правее «Журнала» с
                // подписью; в бою окно только для просмотра (+ «Выпить»)
                const equipBtn = globalThis.GAME_EQUIP.hudButton(ctx, {
                    x: 232, y: 56, size: 62, label: true,
                    onTap: () => openOverlay("equip"),
                });
                equipBtn.userData.label.position.set(0, 29);
                c.addChild(equipBtn);

                // карточка героя (просил юзер): НАД колодой игрока, та же
                // координата x. Его baseHp — жизни базы игрока. Наведение — рост
                // до натурального размера (ctx.heroHover); большой вид смещается
                // вверх, чтобы не накрывать полосу базы и колоду
                // W256: бой Арены — нижний герой экрана (кресла меняются)
                const aHeroDef = (B.watch ? HEROES[B.watch.low] : heroDefOf("p"))
                    || globalThis.GAME_DATA.HEROES.gorbag;
                const heroHolder = new PIXI.Container();
                heroHolder.position.set(25, 544);
                heroHolder.hitArea = new PIXI.Rectangle(0, 0, 143, 210); // исходное место
                const heroCard = new PIXI.Sprite(uiTex(`heroes/${aHeroDef.img}.png`));
                heroCard.scale.set(0.62); // 230×338 → ~143×210
                heroCard.eventMode = "none";
                heroHolder.addChild(heroCard);
                ctx.heroHover(heroHolder, heroCard, 0, -128);
                c.addChild(heroHolder);
                pNodes.push(heroHolder);

                // W253 (юзер): пояс героя — ячейка с зельем правее его карты
                // (низ вровень с картой): клик — выпить (бесплатно, в свой
                // ход, +жизни базе не выше максимума); наведение — подсказка
                // над ячейкой. Пустой пояс — ячейки нет (refreshBelt)
                const belt = new PIXI.Container();
                belt.position.set(214, 712);
                belt.eventMode = "static";
                belt.hitArea = new PIXI.Rectangle(-40, -40, 80, 80);
                const beltFrame = new PIXI.Sprite(uiTex("equip/slot.png"));
                beltFrame.anchor.set(0.5);
                beltFrame.width = beltFrame.height = 80;
                beltFrame.eventMode = "none";
                const beltIcon = new PIXI.Sprite(PIXI.Texture.EMPTY);
                beltIcon.anchor.set(0.5);
                beltIcon.eventMode = "none";
                // W254: счётчик ходов выпитой регенерации (пояс пуст — в
                // ячейке бледная иконка зелья и «×N»)
                const beltCnt = T("", 24, 0xb9f0a0, { stroke: { color: 0x1c1207, width: 5 } });
                beltCnt.anchor.set(1, 1);
                beltCnt.position.set(36, 38);
                beltCnt.eventMode = "none";
                beltCnt.visible = false;
                belt.addChild(beltFrame, beltIcon, beltCnt);
                globalThis.GAME_UI.addGlow(ctx, belt, beltFrame);
                const beltTip = new PIXI.Container();
                beltTip.eventMode = "none";
                beltTip.visible = false;
                const beltTipBg = new PIXI.Graphics();
                const beltTipT = T("", 20, 0xf3e6c2, { wordWrap: true, wordWrapWidth: 300,
                    breakWords: true, lineHeight: 25 });
                beltTipT.position.set(14, 11);
                beltTip.addChild(beltTipBg, beltTipT);
                // подсказка над ячейкой: описание; отказ глотка (полные
                // жизни, чужой ход) — тем же окошком, оранжевым
                const showBeltTip = (text, fill) => {
                    beltTipT.text = text;
                    beltTipT.style.fill = fill;
                    const w = beltTipT.width + 28, h = beltTipT.height + 22;
                    beltTipBg.clear();
                    beltTipBg.roundRect(0, 0, w, h, 10);
                    beltTipBg.fill({ color: 0x171310, alpha: 0.94 });
                    beltTipBg.stroke({ width: 3, color: 0x6b5c40 });
                    beltTip.position.set(174, 666 - h);
                    beltTip.visible = true;
                };
                belt.on("pointerover", () => {
                    const EQ = globalThis.GAME_EQUIP;
                    const id = G.equip.slots.belt;
                    if (!EQ.drinkable(id)) { // пусто — идёт ли регенерация
                        const r = B && B.regen && B.regen.p;
                        if (r && r.left > 0)
                            showBeltTip(t("equip.regenTip", { n: r.left }), 0xb9f0a0);
                        return;
                    }
                    const it = EQ.ITEMS[id];
                    showBeltTip(it.heal
                        ? t("equip.beltTip", { name: t(`item.${id}.name`), n: it.heal })
                        : t("equip.beltTipFx", { name: t(`item.${id}.name`),
                            tip: t(`item.${id}.tip`, EQ.vars(id)) }), 0xf3e6c2);
                });
                belt.on("pointerout", () => { beltTip.visible = false; });
                belt.on("pointertap", () => {
                    const r = drinkBelt();
                    if (r === true) beltTip.visible = false;
                    else if (r) showBeltTip(t(r), 0xef9f8c);
                });
                c.addChild(belt);
                pNodes.push(belt);

                // W285: ряд счётчиков стихий — у карты героя своего места на
                // экране (верх — враг/верхний герой Арены, низ — игрок).
                // В бою Арены кресла меняются, поэтому row помнит МЕСТО
                // («top»/«low»), а сторону элемент-счётчиков находит
                // refreshElemHud по креслам.
                const elemHuds = [];
                const mkElemHud = (half) => {
                    if (elemHuds.some((w) => w.half === half)) return;
                    const side = B.watch
                        ? (B.watch.seats.p === (half === "top"
                            ? B.watch.top : B.watch.low) ? "p" : "e")
                        : (half === "top" ? "e" : "p");
                    if (!heroAbilityDef(side, "elemCounters")) return;
                    const top = half === "top";
                    const wrap = new PIXI.Container();
                    wrap.position.set(top ? 1884 - EH_W : 25, top ? 536 : 486);
                    const cells = EH_ELEMS.map((e, i) => {
                        const cell = new PIXI.Container();
                        cell.position.set(i * (EH_CELL + EH_GAP), 0);
                        const ring = new PIXI.Graphics();
                        const frame = new PIXI.Sprite(uiTex("equip/slot.png"));
                        frame.width = frame.height = EH_CELL;
                        frame.eventMode = "none";
                        const logo = new PIXI.Sprite(uiTex(globalThis.GAME_DATA.ELEM_LOGO[e]));
                        logo.anchor.set(0.5);
                        logo.width = logo.height = EH_CELL - 12;
                        logo.position.set(EH_CELL / 2, EH_CELL / 2);
                        logo.eventMode = "none";
                        cell.addChild(ring, frame, logo);
                        wrap.addChild(cell);
                        return { e, ring, frame, logo, on: null };
                    });
                    const title = T("", 20, 0xffe2a8,
                        { stroke: { color: 0x1c1207, width: 5 } });
                    title.anchor.set(top ? 1 : 0, 1);
                    title.position.set(top ? EH_W : 0, -5);
                    title.eventMode = "none";
                    wrap.addChild(title);
                    wrap.eventMode = "none";
                    c.addChild(wrap);
                    if (!top) pNodes.push(wrap); // W353: счётчики игрока — со своим HUD
                    elemHuds.push({ half, cells, title });
                };
                mkElemHud("top");
                mkElemHud("low");

                const targetHint = T("", 24, 0xef9f8c, { stroke: { color: 0x1c1207, width: 6 } });
                targetHint.anchor.set(0.5);
                targetHint.position.set(960, 849);
                targetHint.eventMode = "none";
                c.addChild(targetHint);

                // W347: строка активного запрета стоимости («Счетовод»,
                // costBan) — какие числа 0..9 сейчас запрещены (обе стороны)
                const banT = T("", 24, 0x8cd0ef, { stroke: { color: 0x1c1207, width: 6 } });
                banT.anchor.set(0.5);
                banT.position.set(960, 94);
                banT.eventMode = "none";
                banT.visible = false;
                c.addChild(banT);

                const banner = T("", 81, 0xffe2a8, { stroke: { color: 0x1c1207, width: 12 } });
                banner.anchor.set(0.5);
                banner.position.set(960, 450);
                banner.alpha = 0;
                banner.eventMode = "none"; // баннер не ест клики поля под ним
                c.addChild(banner);

                c.addChild(beltTip); // подсказка пояса — поверх HUD
                c.userData = { eBar, eBaseT, eEnergyT, eCardsT, pBar, pBaseT, pEnergyT,
                    pEnergyGainT, pEnergyCostT, pCardsT, eDeckCnt, eDiscardCnt, pDeckCnt, discardCnt,
                    eEnergyIcon, pEnergyIcon, pDeckPile, eDeckPile,
                    discardFace, lastDiscard: undefined,
                    eDiscardFace, eLastDiscard: undefined,
                    endBtn, endLabel, banner, targetHint, banT, equipBtn,
                    belt, beltIcon, beltCnt, beltTip, beltId: undefined,
                    elemHuds, mkElemHud, playerHud: pNodes, sliderHint,
                    slider: { wrap: slWrap, track: slTrack, thumb: slThumb },
                    gear, logBtn, logLabel };
                // W256: бой Арены (зритель) — без управления игрока; имена
                // героев, этап турнира, кнопка «Промотать» (arenaWatch.js)
                if (B.watch) watchHud(c);
                return c;
            };

            // ── Оверлеи поверх боя: настройки / колода (просмотр) ────────────────
            A.overlay = null; // { name, node, grid, pane }
            A.ovZoom = null; // ховер-зум карты {id, node, cur, tgt}
            A.ovCards = []; // узлы карточек сетки (тесты: pointerover/out)
            // окно просмотра; W249: высота до рамки (низ 938 при низе рамки
            // 966) — раньше 660 оставляли под картами пустые 108 px
            A.OV_PANE = { x: 315, y: 198, w: 1290, h: 740 };
            A.closeOverlay = function closeOverlay() {
                if (!overlay) return;
                hideOvZoom(true); // зум-копия — ребёнок overlay.node, гасим первой
                overlay.node.destroy({ children: true });
                overlay = null;
                ovCards = [];
                if (drag) endCardDrag(); // защита от пересечения состояний
            };
            // Ховер-зум карт оверлея (просил юзер — как в меню «Колоды»): копия
            // поверх панели растёт 0.75 → 1 (оригинальный размер спрайта),
            // уведение — уменьшается обратно и удаляется. Копия добавляется в
            // node оверлея — маска скролла её не обрезает.
            A.showOvZoom = function showOvZoom(id, cx, cy, base) {
                hideOvZoom(true);
                if (!overlay || !overlay.pane) return;
                // базовую карту прячем на время показа копии (просил юзер —
                // иначе видны обе). Через alpha, не visible: невидимая карта
                // остаётся кликабельной, а dim-карты вернут свою прозрачность
                let baseAlpha = 1;
                if (base && !base.destroyed) { baseAlpha = base.alpha; base.alpha = 0; }
                const zNode = globalThis.GAME_UI.cardFace(ctx, id, { scale: 0.75 });
                zNode.eventMode = "none"; // уведение проходит к карте под копией
                const st = overlay.pane.state;
                const iy = -st.t * Math.max(0, st.contentH - st.viewH);
                // полная карта 337×495: не даём вылезти за окно панели
                const hw = 172, hh = 250;
                zNode.position.set(
                    Math.max(OV_PANE.x + hw, Math.min(OV_PANE.x + OV_PANE.w - hw, OV_PANE.x + cx)),
                    Math.max(OV_PANE.y + hh, Math.min(OV_PANE.y + OV_PANE.h - hh, OV_PANE.y + cy + iy)),
                );
                overlay.node.addChild(zNode);
                ovZoom = { id, node: zNode, cur: 0.75, tgt: 1, base, baseAlpha };
                // W150 (юзер): рядом с увеличенной картой — окошко описаний
                // стандартных способностей (справа, не влезает — слева)
                const box = globalThis.GAME_UI.abilTipOf(id);
                if (box) {
                    const hw = 168 + 22; // полкарты на полном масштабе + отступ
                    let bx = zNode.x + hw;
                    if (bx + box.w > 1904) bx = zNode.x - hw - box.w;
                    bx = Math.max(16, bx);
                    box.node.position.set(bx,
                        Math.max(16, Math.min(zNode.y - box.h / 2, 1064 - box.h)));
                    overlay.node.addChild(box.node);
                    ovZoom.box = box.node;
                }
            };
            A.hideOvZoom = function hideOvZoom(immediate) {
                if (!ovZoom) return;
                if (immediate) {
                    if (ovZoom.base && !ovZoom.base.destroyed) ovZoom.base.alpha = ovZoom.baseAlpha;
                    if (ovZoom.box && !ovZoom.box.destroyed)
                        ovZoom.box.destroy({ children: true }); // окошко способностей
                    ovZoom.node.destroy({ children: true });
                    ovZoom = null;
                } else ovZoom.tgt = 0.75; // плавно уменьшится в update, затем удалится
            };
            A.openOverlay = function openOverlay(name) {
                if (overlay || (B && B.discarding)) return; // поверх сброса — ничего
                if (overlay) closeOverlay();
                const node = new PIXI.Container();
                let grid = null; // сетка карт (deck/edeck/discard) — для тестов
                let pane = null; // скролл-панель просмотра (ховер-зум берёт сдвиг скролла)
                let panel = null; // панель настроек (Escape шагает по её экранам)
                node.eventMode = "static"; // глотает клики — поле под ним молчит
                const dim = new PIXI.Graphics();
                // W249: на весь экран, как у прочих окон боя (было 1280×720 —
                // старый размер дизайна: справа и снизу сцена не гасла)
                dim.rect(-3000, -2000, 7920, 5080);
                dim.fill({ color: 0x000000, alpha: 0.72 });
                dim.eventMode = "static";
                node.addChild(dim);
                if (name === "settings") {
                    // из боя в настройках есть «В главное меню» (просил юзер):
                    // забег сохранён подземельем при уходе в бой — «Продолжить»
                    // в меню вернёт к тому же врагу, бой начнётся заново.
                    // «Убежать» (просил юзер): эффект как у проигрыша этого
                    // боя (finish(false) — потеря карты, реванш с отступлением).
                    // Слоты сохранений (W228): в бою — только загрузка
                    panel = globalThis.GAME_SETTINGS_SCENE.buildPanel(ctx, {
                        onBack: closeOverlay,
                        onQuit: () => { closeOverlay(); scenes.go("menu"); },
                        onFlee: () => {
                            closeOverlay();
                            if (B && B.phase !== "over") finish(false);
                        },
                        saveWhy: "settings.saveBattle",
                    });
                    panel.applySound();
                    node.addChild(panel.node);
                } else if (name === "equip") {
                    // W253: окно снаряжения (equip.js) — в бою только
                    // просмотр; «Выпить» пьёт зелье пояса и закрывает окно,
                    // чтобы было видно лечение базы
                    const win = globalThis.GAME_EQUIP.build(ctx, {
                        battle: true,
                        onClose: closeOverlay,
                        canDrink: () => beltWhy(),
                        drink: () => {
                            const r = drinkBelt();
                            if (r === true) closeOverlay();
                            return r;
                        },
                    });
                    dim.visible = false; // своё затемнение у окна
                    node.addChild(win.node);
                    node.userData = { equip: win };
                } else if (name === "log") { // журнал разыгранных карт (W194 — юзер):
                    // кто разыграл и в какую цель (если была); новые сверху
                    const { T, button, scrollPane } = globalThis.GAME_UI;
                    const frame = new PIXI.Graphics();
                    frame.roundRect(285, 81, 1350, 885, 18);
                    frame.fill({ color: 0x171310, alpha: 0.95 });
                    frame.stroke({ width: 3, color: 0x6b5c40 });
                    node.addChild(frame);
                    const title = T(t("arena.logTitle"), 45, 0xf0c96a,
                        { stroke: { color: 0x241505, width: 7.5 } });
                    title.anchor.set(0.5, 0);
                    title.position.set(960, 105);
                    title.eventMode = "none";
                    node.addChild(title);
                    const hint = T(t("arena.logHint"), 21, 0x8a7c5e);
                    hint.anchor.set(0.5, 0);
                    hint.position.set(960, 162);
                    hint.eventMode = "none";
                    node.addChild(hint);
                    pane = scrollPane(ctx, {
                        x: OV_PANE.x, y: OV_PANE.y, w: OV_PANE.w, h: OV_PANE.h,
                        onScroll: () => hideOvZoom(false), // прокрутка — старый зум мимо
                    });
                    grid = new PIXI.Container();
                    const entries = (B.playLog || []).slice().reverse();
                    const ROW_H = 54;
                    // W256: бой Арены — стороны журнала = места на экране
                    // (logPlay пишет их так), подписи — имена героев
                    const wn = (s) => watchName(s === "p" ? B.watch.low : B.watch.top);
                    const mark = (s) => (B.watch ? wn(s) : s === "p"
                        ? t("arena.logOwn") : t("arena.logEnemy"));
                    entries.forEach((e, i) => {
                        const y = i * ROW_H + 14;
                        const turnT = T(`${t("arena.logTurn")} ${e.turn}`, 25, 0x8a7c5e);
                        turnT.position.set(16, y);
                        turnT.eventMode = "none";
                        grid.addChild(turnT);
                        const who = B.watch ? wn(e.side)
                            : e.side === "p" ? t("arena.logYou") : t("arena.logFoe");
                        const nm = GAME_LOC.t(`card.${e.cardId}.name`);
                        // W195 (юзер): в журнале ещё и атаки существ,
                        // и сработавшие ловушки — своим словом в строке
                        const mainTxt = e.kind === "attack"
                            ? `${who}: ${nm} — ${t("arena.logAtk")}`
                            : e.kind === "trap"
                                ? `${who}: ${t("arena.logTrap")} «${nm}»`
                                : `${who}: ${nm}`;
                        const mainT = T(mainTxt, 27,
                            e.side === "p" ? 0xf3e6c2 : 0xef9f8c);
                        mainT.position.set(190, y);
                        mainT.eventMode = "static"; // ховер — лицо карты (W195)
                        mainT.on("pointerover", () => showOvZoom(e.cardId, 190, y, null));
                        mainT.on("pointerout", () => hideOvZoom(false));
                        grid.addChild(mainT);
                        let tgt = "";
                        let tcol = 0x8a7c5e;
                        if (e.aim && e.aim.cardId) {
                            tgt = `→ ${GAME_LOC.t(`card.${e.aim.cardId}.name`)} (${mark(e.aim.side)})`;
                            tcol = e.aim.side === "p" ? 0x9fd489 : 0xef9f8c;
                        } else if (e.aim && e.aim.base) { // W195: удар по базе
                            tgt = `→ ${t("arena.logBase")} (${mark(e.aim.side)})`;
                            tcol = e.aim.side === "p" ? 0x9fd489 : 0xef9f8c;
                        } else if (e.aim && e.aim.cell) {
                            tgt = `→ ${t("arena.logCell")}`;
                        }
                        if (tgt) {
                            const tgtT = T(tgt, 27, tcol);
                            tgtT.position.set(640, y);
                            if (e.aim && e.aim.cardId) {
                                // W196 (юзер): ховер на название цели — лицо
                                // карты цели (у базы/клетки карты нет)
                                tgtT.eventMode = "static";
                                tgtT.on("pointerover",
                                    () => showOvZoom(e.aim.cardId, 640, y, null));
                                tgtT.on("pointerout", () => hideOvZoom(false));
                            } else tgtT.eventMode = "none";
                            grid.addChild(tgtT);
                            if (e.aim && e.aim.cardId2) {
                                // «Перемена мест»: вторая цель — отдельным
                                // текстом, чтобы у каждой цели был свой ховер
                                const x2 = 640 + tgtT.width + 8;
                                const tgt2T = T(` ↔ ${GAME_LOC.t(`card.${e.aim.cardId2}.name`)} (${mark(e.aim.side2)})`,
                                    27, tcol);
                                tgt2T.position.set(x2, y);
                                tgt2T.eventMode = "static";
                                tgt2T.on("pointerover",
                                    () => showOvZoom(e.aim.cardId2, x2, y, null));
                                tgt2T.on("pointerout", () => hideOvZoom(false));
                                grid.addChild(tgt2T);
                            }
                        }
                    });
                    if (!entries.length) {
                        const empty = T(t("arena.logEmpty"), 30, 0x8a7c5e);
                        empty.position.set(66, 30);
                        empty.eventMode = "none";
                        grid.addChild(empty);
                    }
                    pane.setContent(grid, entries.length ? entries.length * ROW_H + 20 : 60);
                    node.addChild(pane.node);
                    node.addChild(button(ctx, {
                        tex: "button_menu.png", label: t("settings.back"), x: 960, y: 1017, scale: 1,
                        onTap: closeOverlay,
                    }));
                } else { // deck / edeck / discard — только просмотр, без редактирования:
                    // колода — ОСТАТОК (B.deck), колода врага — его остаток (B.eDeck),
                    // сброс — лежащие карты (свой B.discard / вражеский B.eDiscard)
                    const { T, button, cardFace, scrollPane } = globalThis.GAME_UI;
                    const { CARDS } = globalThis.GAME_DATA;
                    const pile = name === "discard" ? B.discard
                        : name === "ediscard" ? B.eDiscard
                        : name === "edeck" ? B.eDeck : B.deck;
                    const frame = new PIXI.Graphics();
                    frame.roundRect(285, 81, 1350, 885, 18);
                    frame.fill({ color: 0x171310, alpha: 0.95 });
                    frame.stroke({ width: 3, color: 0x6b5c40 });
                    node.addChild(frame);
                    const title = T(t(name === "discard" ? "deck.discardTitle"
                        : name === "ediscard" ? "deck.enemyDiscardTitle"
                        : name === "edeck" ? "deck.enemyTitle" : "deck.viewTitle"),
                        45, 0xf0c96a, { stroke: { color: 0x241505, width: 7.5 } });
                    title.anchor.set(0.5, 0);
                    title.position.set(960, 105);
                    title.eventMode = "none";
                    node.addChild(title);
                    const hint = T(t("deck.viewHint"), 21, 0x8a7c5e);
                    hint.anchor.set(0.5, 0);
                    hint.position.set(960, 162);
                    hint.eventMode = "none";
                    node.addChild(hint);
                    pane = scrollPane(ctx, {
                        x: OV_PANE.x, y: OV_PANE.y, w: OV_PANE.w, h: OV_PANE.h,
                        onScroll: () => hideOvZoom(false), // прокрутка — старый зум мимо
                    });
                    grid = new PIXI.Container();
                    ovCards = [];
                    // cardFace 0.75 = карта ~253×371 (центр в position): ряды
                    // дальше высоты карты (415), первый ряд целиком в панели
                    // (просил юзер: карты обрезались сверху и налагались)
                    const CARD_H = 371, ROW_STEP = 415, TOP = 200;
                    const ids = [...new Set(pile)].sort((a, b) =>
                        (CARDS[a].cost - CARDS[b].cost) || a.localeCompare(b));
                    ids.forEach((id, i) => {
                        const col = i % 4, rowI = (i / 4) | 0;
                        const cx = 172.5 + col * 322.5, cy = TOP + rowI * ROW_STEP;
                        const card = cardFace(ctx, id, { scale: 0.75 });
                        card.position.set(cx, cy);
                        card.eventMode = "static"; // ховер-зум — на любой карте
                        card.on("pointerover", () => showOvZoom(id, cx, cy, card));
                        card.on("pointerout", () => hideOvZoom(false));
                        grid.addChild(card);
                        ovCards.push(card);
                        const n = pile.reduce((s, c) => s + (c === id ? 1 : 0), 0);
                        const cnt = T(`×${n}`, 27, 0xf3e6c2, { stroke: { color: 0x1c1207, width: 6 } });
                        cnt.anchor.set(0.5);
                        cnt.position.set(cx + 72, cy - 96);
                        cnt.eventMode = "none";
                        grid.addChild(cnt);
                    });
                    if (!ids.length) {
                        const empty = T(t("deck.viewEmpty"), 30, 0x8a7c5e);
                        empty.position.set(66, 30);
                        empty.eventMode = "none";
                        grid.addChild(empty);
                    }
                    const rowsN = Math.ceil(ids.length / 4);
                    pane.setContent(grid,
                        ids.length ? TOP + CARD_H / 2 + (rowsN - 1) * ROW_STEP : 60);
                    node.addChild(pane.node);
                    node.addChild(button(ctx, {
                        tex: "button_menu.png", label: t("settings.back"), x: 960, y: 1017, scale: 1,
                        onTap: closeOverlay,
                    }));
                }
                root.addChild(node);
                overlay = { name, node, grid, pane, panel };
            };

            A.drawBar = function drawBar(g, x, y, w, h, ratio, color) {
                g.clear();
                g.roundRect(x, y, w, h, 6);
                g.fill(0x1c1712);
                g.roundRect(x + 2, y + 2, (w - 4) * Math.max(0, Math.min(1, ratio)), h - 4, 4);
                g.fill(color);
                g.roundRect(x, y, w, h, 6);
                g.stroke({ width: 2, color: 0x6b5c40 });
            };

            // W285: состояние ряда счётчиков. Сторона — по МЕСТУ героя:
            // обычный бой — верх «e», низ «p»; бой Арены — место ищется в
            // креслах (карты мест «top»/«low» не меняются)
            A.refreshElemHud = function refreshElemHud(list) {
                if (!B || !list) return;
                // W391: скопированная «Обращением потока» способность
                // «Таннара» (elemCounters) — ряд счётчиков появляется на своём
                // месте, когда способность получена (или после снапшота)
                if (root && root.hud && root.hud.userData.mkElemHud) {
                    for (const side of ["p", "e"])
                        if (heroAbilityDef(side, "elemCounters"))
                            root.hud.userData.mkElemHud(
                                lowSide(side) ? "low" : "top");
                }
                if (!list.length) return;
                for (const w of list) {
                    const id = B.watch
                        ? (w.half === "top" ? B.watch.top : B.watch.low)
                        : (w.half === "top"
                            ? (ENCOUNTERS[B.encId] && ENCOUNTERS[B.encId].hero)
                            : G.heroId);
                    const side = B.watch
                        ? (B.watch.seats.p === id ? "p" : "e")
                        : (w.half === "top" ? "e" : "p");
                    const c = (B.elemCounters && B.elemCounters[side]) || null;
                    let n = 0;
                    for (const cell of w.cells) {
                        const on = !!(c && c[cell.e]);
                        if (on) n++;
                        if (cell.on === on) continue;
                        cell.on = on;
                        cell.frame.alpha = on ? 1 : 0.78;
                        cell.frame.tint = on ? 0xffffff : 0xa8a8a8;
                        cell.logo.alpha = on ? 1 : 0.45;
                        cell.logo.tint = on ? 0xffffff : 0x9a9a9a;
                        cell.ring.clear();
                        if (on) {
                            const col = EH_COL[cell.e] || 0xffe2a8;
                            // ореол-обод ВОКРУГ ячейки: круг шире рамки на 2 px
                            // (углы рамки прозрачные — цвет виден и там)
                            cell.ring.circle(EH_CELL / 2, EH_CELL / 2, EH_CELL / 2 + 2)
                                .fill({ color: col, alpha: 0.16 });
                            cell.ring.circle(EH_CELL / 2, EH_CELL / 2, EH_CELL / 2 + 2)
                                .stroke({ width: 2, color: col, alpha: 0.95 });
                        }
                    }
                    const txt = t("arena.elemCounters") + " " + n + "/6";
                    if (w.title.text !== txt) w.title.text = txt;
                }
            };

            // W285: тест-хук — что видит игрок в рядах счётчиков
            A.elemHudInfo = function elemHudInfo() {
                if (!root || !root.hud || !root.hud.userData.elemHuds) return null;
                return root.hud.userData.elemHuds.map((w) => ({
                    half: w.half, title: w.title.text,
                    filled: w.cells.filter((c) => c.on).map((c) => c.e),
                }));
            };

            A.refreshHud = function refreshHud() {
                if (!root || !B) return;
                const ud = root.hud.userData;
                // W256: бой Арены — после зеркала рассадки поля сторон в B
                // поменяны местами: HUD показывает героев по местам на экране
                const F = viewFlip;
                const eBase = F ? B.playerBase : B.enemyBase, eMax = F ? B.playerBaseMax : B.enemyBaseMax;
                const pBase = F ? B.enemyBase : B.playerBase, pMax = F ? B.enemyBaseMax : B.playerBaseMax;
                const eDiscard = F ? B.discard : B.eDiscard, pDiscard = F ? B.eDiscard : B.discard;
                // полоса базы врага — верх экрана по центру (742..1182)
                drawBar(ud.eBar, 742, 31, 440, 33, eBase / eMax, 0xc0503c);
                ud.eBaseT.text = `${Math.max(0, eBase)}/${eMax}`;
                // энергия и карты врага — числа на иконках по краям его полосы
                ud.eEnergyT.text = String(F ? B.energy : B.eEnergy);
                ud.eCardsT.text = String((F ? B.hand : B.eHand).length);
                // база игрока — зелёная полоса слева, между картой героя и его
                // колодой (просил юзер); энергия и карты — на иконках справа
                // внизу, добавку шкалы дорисует refreshSlider
                drawBar(ud.pBar, 25, 762, 428, 31, pBase / pMax, 0x579e52);
                ud.pBaseT.text = `${Math.max(0, pBase)}/${pMax}`;
                ud.pEnergyT.text = String(F ? B.eEnergy : B.energy);
                updateEnergyHint(); // «−X» у энергии — стоимость карты под курсором
                ud.pDeckCnt.text = String((F ? B.eDeck : B.deck).length);
                ud.eDeckCnt.text = String((F ? B.deck : B.eDeck).length);
                ud.discardCnt.text = String(pDiscard.length);
                ud.eDiscardCnt.text = String(eDiscard.length);
                // сброс: последняя ушедшая карта приглушённым лицом
                const last = pDiscard[pDiscard.length - 1] || null;
                if (ud.lastDiscard !== last) {
                    ud.lastDiscard = last;
                    if (last && CARDS[last] && CARDS[last].img) {
                        ud.discardFace.texture = uiTex(`cards/${CARDS[last].img}.png`);
                        ud.discardFace.scale.set(0.775, (0.775 * 330) / 338); // слот как у колоды
                        ud.discardFace.tint = 0x8a8a8a;
                        ud.discardFace.alpha = 1;
                    } else {
                        ud.discardFace.texture = uiTex(playerBackTex());
                        ud.discardFace.scale.set(0.775, (0.775 * 330) / 338); // слот как у колоды
                        ud.discardFace.tint = 0x5a5a5a;
                        ud.discardFace.alpha = 0.6;
                    }
                }
                // сброс врага — та же механика (просил юзер), приглушённей:
                // кучка полупрозрачная и в лицо последней карты
                const eLast = eDiscard[eDiscard.length - 1] || null;
                if (ud.eLastDiscard !== eLast) {
                    ud.eLastDiscard = eLast;
                    if (eLast && CARDS[eLast] && CARDS[eLast].img) {
                        ud.eDiscardFace.texture = uiTex(`cards/${CARDS[eLast].img}.png`);
                        ud.eDiscardFace.scale.set(0.74); // лицо 230×338 → слот 170×250
                        ud.eDiscardFace.tint = 0x9a9a9a;
                        ud.eDiscardFace.alpha = 0.8;
                    } else {
                        ud.eDiscardFace.texture = uiTex(enemyBackTex());
                        ud.eDiscardFace.scale.set(0.74); // рубашка 230×338 → слот 170×250
                        ud.eDiscardFace.tint = 0x5a5a5a;
                        ud.eDiscardFace.alpha = 0.6;
                    }
                }
                const on = B.phase === "player";
                ud.endBtn.alpha = on ? 1 : 0.45;
                ud.endBtn.eventMode = on ? "static" : "none";
                ud.endLabel.alpha = on ? 1 : 0.45;
                ud.targetHint.text = B.spellTarget ? t("arena.pickTarget") : "";
                refreshBelt();
                refreshElemHud(ud.elemHuds);
                refreshSlider();
            };

            // W347 «Счетовод» (costBan): строка активных запретов стоимости
            // в HUD. Отдельная функция (refreshHud не меняем — отпечатки
            // UI-заглушек сима целы); зовут upkeep/heroCostBan/pickCostBan
            // и восстановление боя.
            A.refreshCostBanHud = function refreshCostBanHud() {
                if (!root || !root.hud || !B) return;
                const bt = root.hud.userData.banT;
                if (!bt || bt.destroyed) return;
                const nums = costBanNumbers();
                bt.text = nums.length
                    ? t("arena.costBanHud", { n: nums.join(", ") }) : "";
                bt.visible = nums.length > 0;
            };

            // ── W253 (юзер): зелье с пояса ─────────────────────────────────
            // Почему сейчас нельзя выпить (ключ loc) или null: только в свой
            // ход без открытых выборов; база с полными жизнями — не тратим.
            // W254: зелья алхимика — свои причины (нечего добрать/превратить,
            // противник ещё не играл карт)
            A.beltWhy = function beltWhy() {
                if (!B || B.phase !== "player" || B.discarding || B.picking
                    || B.journeySummon || B.resurrectSummon) return "equip.hint.turn";
                const EQ = globalThis.GAME_EQUIP;
                const id = G.equip.slots.belt, it = id && EQ.ITEMS[id];
                if (!it) return null;
                if (it.heal && B.playerBase >= B.playerBaseMax) return "equip.hint.hpFull";
                if (it.fx === "draw" && !B.deck.length && !B.discard.length) return "equip.hint.noDeck";
                if (it.fx === "transmute") {
                    if (!B.hand.length) return "equip.hint.noHand";
                    if (!transmutePlan()) return "equip.hint.noTransmute";
                }
                if (it.fx === "copy" && !lastFoeCard()) return "equip.hint.noCopy";
                return null;
            };
            // Выпить: +heal жизней базе (не выше максимума — cap healBase)
            // или эффект глотка (W254, potionFx); одноразовое пропадает с
            // пояса. Бесплатно, ход не кончается. true — выпито, иначе ключ
            // причины отказа (или null — пусто)
            A.drinkBelt = function drinkBelt() {
                const EQ = globalThis.GAME_EQUIP;
                const id = G.equip.slots.belt, it = id && EQ.ITEMS[id];
                if (!EQ.drinkable(id)) return null;
                const why = beltWhy();
                if (why) return why;
                if (it.once) EQ.consume(G.equip, { slot: "belt" });
                if (it.heal) healBase("p", it.heal, B.playerBaseMax);
                else potionFx(it);
                if (ctx.sfx) ctx.sfx("chpoc");
                refreshHud();
                return true;
            };
            // ячейка пояса в HUD: иконка вещи, тусклая — когда выпить нельзя;
            // W254: пояс пуст, а регенерация идёт — бледная иконка её зелья
            // и «×N» оставшихся ходов
            A.refreshBelt = function refreshBelt() {
                const ud = root && root.hud && root.hud.userData;
                if (!ud || !ud.belt) return;
                if (B && B.watch) { ud.belt.visible = false; return; } // W256: бой Арены — пояса нет
                const EQ = globalThis.GAME_EQUIP;
                const id = G.equip.slots.belt;
                const r = B && B.regen && B.regen.p;
                const regen = r && r.left > 0 ? r.left : 0;
                const drink = EQ.drinkable(id);
                const show = drink || regen > 0;
                ud.belt.visible = show;
                if (!show) { ud.beltTip.visible = false; ud.beltId = null; return; }
                const iconId = drink ? id : "potion_regen";
                if (ud.beltId !== iconId) {
                    ud.beltId = iconId;
                    ud.beltIcon.texture = uiTex(`items/${EQ.ITEMS[iconId].icon}.png`);
                    ud.beltIcon.scale.set(58 / Math.max(ud.beltIcon.texture.width,
                        ud.beltIcon.texture.height));
                }
                ud.beltIcon.alpha = drink ? (beltWhy() ? 0.5 : 1) : 0.45;
                ud.beltCnt.visible = !drink;
                ud.beltCnt.text = regen > 0 ? "×" + regen : "";
            };

            // ── W254 (юзер): эффекты зелий Дома алхимика ───────────────────
            // Глоток с пояса (зелье уже снято с пояса): регенерация, выстрел
            // по вражеской базе, добор, энергия, трансмутация, копирование
            A.BELT_XY = { x: 214, y: 712 }; // ячейка пояса в HUD
            A.potionFx = function potionFx(it) {
                const t = (k, v) => GAME_LOC.t(k, v);
                const bx = BELT_XY.x, by = BELT_XY.y;
                if (it.fx === "regen") {
                    // в начале n следующих СВОИХ ходов (regenTick из
                    // playerTurnStart) база +n жизни, не выше максимума
                    if (!B.regen) B.regen = {};
                    B.regen.p = { left: it.turns || 2, n: it.n || 1 };
                    floatText(bx + 60, by - 70, t("arena.potion.regen"), 0x9fd489);
                    fxEvent("heal", { x: bx, y: by - 6, scale: 0.75 });
                } else if (it.fx === "shot") {
                    potionShot(it.n || 1);
                } else if (it.fx === "draw") {
                    drawCards(it.n || 1);
                } else if (it.fx === "energy") {
                    B.energy += it.n || 1;
                    floatText(1461, 556, t("arena.potion.energy", { n: it.n || 1 }), 0x8fd3ff);
                    fxEvent("seal", { x: 1461, y: 624, scale: 0.8 });
                } else if (it.fx === "transmute") {
                    transmuteHand();
                } else if (it.fx === "copy") {
                    copyFoeCard();
                }
            };
            // регенерация в начале хода стороны (зелье W254): +n жизни базе
            // (не выше максимума), ходов действия — left
            A.regenTick = function regenTick(side) {
                const r = B && B.regen && B.regen[side];
                if (!r || !(r.left > 0)) return;
                r.left -= 1;
                const cur = side === "p" ? B.playerBase : B.enemyBase;
                const max = side === "p" ? B.playerBaseMax : B.enemyBaseMax;
                if (cur < max) {
                    // подпись — у ячейки пояса (как при глотке), «+N» — у базы
                    if (side === "p") floatText(BELT_XY.x + 60, BELT_XY.y - 70,
                        GAME_LOC.t("arena.potion.regen"), 0x9fd489);
                    healBase(side, r.n || 1, max);
                }
                if (r.left <= 0) B.regen[side] = null;
                refreshHud();
            };
            // «Магический выстрел»: бутылёк летит от пояса к вражеской базе
            // (на время полёта — фаза anim: кнопки молчат), удар — damageBase
            A.potionShot = async function potionShot(n) {
                const top = cellXY(2, 0);
                const from = { x: BELT_XY.x, y: BELT_XY.y - 8 };
                const to = { x: top.x, y: top.y - 15 };
                const dur = 0.5 / animK();
                let sp = null;
                if (root && root.fx) {
                    sp = new PIXI.Sprite(uiTex("items/potion_shot.png"));
                    sp.anchor.set(0.5);
                    sp.scale.set(60 / Math.max(sp.texture.width, sp.texture.height));
                    sp.eventMode = "none";
                    sp.position.set(from.x, from.y);
                    root.fx.addChild(sp);
                    A.shots.push({ sprite: sp, handle: null, fx: from.x, fy: from.y,
                        tx: to.x, ty: to.y, life: dur, total: dur });
                }
                B.phase = "anim";
                refreshHud();
                await delay(dur);
                if (sp && !sp.destroyed) sp.destroy();
                if (!B || B.stopped) return;
                if (B.phase === "anim") B.phase = "player";
                sfx("crash");
                damageBase("e", n, { x: to.x, y: to.y, fill: 0xffb26e });
                refreshHud();
            };
            // колода, которую меняют «навсегда» зелья: в драфт-бою —
            // отобранные карты «Карты сокровищ», иначе колода героя
            A.potionDeckList = function potionDeckList() {
                return G.draftBattle && G.draft ? G.draft.picks : G.deck;
            };
            // Трансмутация (ответ юзера): карта руки, что есть в колоде,
            // превращается в ДРУГУЮ карту колоды, которой там меньше трёх
            // (DECK_COPIES). Варианты: [{ i — индекс в руке, id, opts —
            // во что можно }] или null (зелье не пьётся). Карты «Склепа»,
            // бесплатного розыгрыша и «Сожжения» не трогаем
            A.transmutePlan = function transmutePlan() {
                const list = potionDeckList();
                if (!B || !list || !B.hand.length) return null;
                const cap = globalThis.GAME_DATA.DECK_COPIES || 3;
                const capOf = globalThis.GAME_CARD_DATA.deckCopiesCap
                    || (() => cap);
                const cnt = {};
                for (const id of list) cnt[id] = (cnt[id] || 0) + 1;
                const ys = Object.keys(cnt).filter((id) => CARDS[id] && cnt[id] < capOf(id));
                const out = [];
                B.hand.forEach((id, i) => {
                    if (!cnt[id] || id === B.cryptTaken || id === B.freePlayP
                        || (B.scorch && B.scorch.p && B.scorch.p.has(id))) return;
                    const opts = ys.filter((y) => y !== id);
                    if (opts.length) out.push({ i, id, opts });
                });
                return out.length ? out : null;
            };
            A.transmuteHand = function transmuteHand() {
                const plan = transmutePlan();
                if (!plan) return false;
                const x = plan[(Math.random() * plan.length) | 0];
                const y = x.opts[(Math.random() * x.opts.length) | 0];
                const at = handCardCenter(x.i);
                B.hand[x.i] = y;
                // навсегда: в колоде место карты занимает новая; колода
                // героя — и коллекция (−исходная, +новая)
                const list = potionDeckList();
                const k = list.indexOf(x.id);
                if (k >= 0) list[k] = y;
                if (list === G.deck) {
                    G.collection[x.id] = Math.max(0, (G.collection[x.id] || 0) - 1);
                    G.collection[y] = (G.collection[y] || 0) + 1;
                    if (G.persistMeta) G.persistMeta();
                }
                floatText(960, 610, GAME_LOC.t("arena.potion.transmute", {
                    a: GAME_LOC.t(`card.${x.id}.name`), b: GAME_LOC.t(`card.${y}.name`) }), 0xb7d0ef);
                fxEvent("seal", { x: at.x, y: at.y - 120, scale: 1 });
                layoutHand();
                A.recalcAuras(); // рука изменилась («Голодный цербер»)
                return true;
            };
            // последняя карта, разыгранная противником в этом бою (журнал
            // W194: только розыгрыши, не атаки и не сработавшие ловушки)
            A.lastFoeCard = function lastFoeCard() {
                const log = (B && B.playLog) || [];
                for (let i = log.length - 1; i >= 0; i--) {
                    const e = log[i];
                    if (e.side !== "e" || (e.kind && e.kind !== "play")) continue;
                    if (CARDS[e.cardId] && CARDS[e.cardId].img) return e.cardId;
                }
                return null;
            };
            // Копирование (ответ юзера): копия — в колоду боя (в случайное
            // место) и навсегда в коллекцию; в колоду героя — только карта
            // его стихий и в пределах лимитов колоды (как в редакторе
            // колоды), иначе лишь в коллекцию. Драфт-бой — в отобранные
            A.copyFoeCard = function copyFoeCard() {
                const id = lastFoeCard();
                if (!id) return false;
                B.deck.splice((Math.random() * (B.deck.length + 1)) | 0, 0, id);
                let toDeck = true;
                if (G.draftBattle && G.draft) G.draft.picks.push(id);
                else {
                    const D = globalThis.GAME_DATA, c = CARDS[id];
                    const he = (D.HEROES[G.heroId] || D.HEROES.gorbag).elems || [];
                    const elemOk = c.multi ? c.multi.some((e) => he.includes(e))
                        : he.includes(c.elem);
                    const n = G.deck.filter((x) => x === id).length;
                    const capId = globalThis.GAME_CARD_DATA.deckCopiesCap
                        ? globalThis.GAME_CARD_DATA.deckCopiesCap(id)
                        : D.DECK_COPIES;
                    toDeck = elemOk && n < capId && G.deck.length < D.DECK_MAX;
                    G.collection[id] = (G.collection[id] || 0) + 1;
                    if (toDeck) G.deck.push(id);
                    if (G.persistMeta) G.persistMeta();
                }
                floatText(960, 610, GAME_LOC.t(toDeck ? "arena.potion.copy" : "arena.potion.copyCol",
                    { name: GAME_LOC.t(`card.${id}.name`) }), 0xb7d0ef);
                const a = handAnchor("p", "deck");
                fxEvent("seal", { x: a.x, y: a.y, scale: 0.9 });
                return true;
            };

            // ── W353 (юзер): лучше показать ход врага/свой ход ──────────────
            // В ход врага (и на анимациях марша — пока игрок не может играть)
            // своя часть HUD и рука плавно гаснут до половины прозрачности,
            // в свой ход — снова яркие. База альфы узлов запоминается: у
            // discardFace и др. своя альфа, refreshHud её меняет.
            A.turnDim = 0;
            A.turnDimTick = function turnDimTick(dt) {
                if (A.__turnDimReal === undefined) {
                    A.__turnDimReal = !!(ctx.app && ctx.app.screen
                        && typeof ctx.app.screen.width === "number"
                        && ctx.app.screen.width > 0);
                }
                if (!A.__turnDimReal) return; // сим: узлы-заглушки
                if (!root || !B || !root.hud) return;
                if (!root.cardsLayer || !Array.isArray(root.cardsLayer.children)) return;
                // ход врага (turnSide ставит enemyTurn/playerTurnStart; phase
                // в анимациях свою сторону не называет)
                const target = (!B.watch && B.phase !== "over"
                    && B.turnSide === "e") ? 1 : 0;
                A.turnDim += (target - A.turnDim) * Math.min(1, dt * 10);
                if (Math.abs(target - A.turnDim) < 0.003) A.turnDim = target;
                const k = 1 - 0.5 * A.turnDim;
                const apply = (n) => {
                    if (!n || n.destroyed) return;
                    if (n.__dimBase === undefined) n.__dimBase = n.alpha;
                    else if (n.__dimApplied !== undefined && n.alpha !== n.__dimApplied)
                        n.__dimBase = n.alpha;
                    const a = n.__dimBase * k;
                    if (n.alpha !== a) n.alpha = a;
                    n.__dimApplied = a;
                };
                // W358 (юзер): рука в ход врага не становится прозрачной —
                // карты остаются яркими, вокруг них лёгкое тёмное свечение
                if (Array.isArray(root.cardsLayer.children)) {
                    if (root.cardsLayer.alpha !== 1) root.cardsLayer.alpha = 1;
                    for (const cn of root.cardsLayer.children) {
                        if (!cn || cn.destroyed) continue;
                        const g = cn.getChildByName && cn.getChildByName("dimglow");
                        if (!g || g.destroyed) continue;
                        const vis = A.turnDim > 0.01;
                        if (g.visible !== vis) g.visible = vis;
                        if (vis) g.alpha = 0.95 * A.turnDim;
                    }
                }
                const list = root.hud.userData.playerHud;
                if (Array.isArray(list)) for (const n of list) apply(n);
            };
            // W353: подсказка над шкалой исчезает насовсем после изменения
            // её значения (флаг забега G.sliderHintDone; новая игра — заново)
            A.dismissSliderHint = function dismissSliderHint() {
                if (G) G.sliderHintDone = true;
                const h = root && root.hud && root.hud.userData.sliderHint;
                if (h && !h.destroyed) h.visible = false;
            };
            A.sliderHintState = function sliderHintState() {
                const h = root && root.hud && root.hud.userData.sliderHint;
                return h && !h.destroyed
                    ? { visible: !!h.visible, text: h.text, done: !!(G && G.sliderHintDone) }
                    : null;
            };

            A.bannerT = 0;
            A.bannerFade = 0.35;
            A.banner = function banner(text) {
                const b = root.hud.userData.banner;
                b.text = text;
                b.scale.set(1.25);
                b.alpha = 1;
                bannerT = 1.1 / animK();
                bannerFade = 0.35 / animK();
            };
        }
    };
})();
