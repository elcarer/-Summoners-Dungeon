// СЦЕНА «АРЕНА»: добор, замешательство, марш и итог боя.
// Модуль только вешает функции/состояние на общий контекст A (см. arenaCore.js);
// внутри установщика — with (A), поэтому тела видят общие имена как раньше.
(function () {
    globalThis.GAME_ARENA.installFlow = function installFlow(A) {
        with (A) {
            // ── Колода/рука ─────────────────────────────────────────────────────
            A.shuffle = function shuffle(arr) {
                for (let i = arr.length - 1; i > 0; i--) {
                    const j = (Math.random() * (i + 1)) | 0;
                    [arr[i], arr[j]] = [arr[j], arr[i]];
                }
                return arr;
            };
            A.drawCards = function drawCards(count) {
                // в процессе хода рука ничем не ограничена — лимит 7 проверяется
                // только в конце хода (панель сброса)
                const drawn = [];
                for (let k = 0; k < count; k++) {
                    if (!B.deck.length) {
                        // пересмешивание сброса игрока: рубашки летят из
                        // сброса в колоду (просил юзер W28), бьют «Руномаги
                        // царства» (tim233), у «Катка» (tim236) тает базовый урон
                        const n = B.discard.length;
                        B.deck = shuffle(B.discard); B.discard = [];
                        A.flyReshuffle("p", n);
                        A.runeReshuffleTick("p");
                        A.recalcAuras();
                    }
                    if (!B.deck.length) break;
                    const id = B.deck.pop();
                    B.hand.push(id);
                    drawn.push(id);
                }
                if (drawn.length) sfx("acid"); // взятие карты (W34, юзер)
                // прилёт карт из колоды в слоты руки (просил юзер) — если
                // есть что показывать: в начале боя root ещё не собран, добор
                // мгновенный, как раньше
                if (drawn.length && root && root.cardFxLayer && !B.stopped && !B.watch) {
                    B.hiddenDraw = (B.hiddenDraw || 0) + drawn.length;
                    animateDraw("p", drawn, B.hand.length - drawn.length);
                }
                // рука игрока изменилась — аура «Голодного цербера»
                // (−1/−1 за карту в руке) пересчитывается (W97)
                if (drawn.length) A.recalcAuras();
            };
            A.drawEnemy = function drawEnemy(count) {
                const drawn = [];
                for (let k = 0; k < count; k++) {
                    if (!B.eDeck.length) {
                        // пересмешивание сброса врага: рубашки летят из
                        // сброса в колоду (просил юзер W28), бьют «Руномаги
                        // царства» (tim233), у «Катка» (tim236) тает базовый урон
                        const n = B.eDiscard.length;
                        B.eDeck = shuffle(B.eDiscard); B.eDiscard = [];
                        A.flyReshuffle("e", n);
                        A.runeReshuffleTick("e");
                        A.recalcAuras();
                    }
                    // W245 (юзер): «Подкрепление» (свежая тасовка базовой
                    // колоды при пустых колоде И сбросе) СНЯТО — у игрока его
                    // нет; колода ИИ живёт по тем же правилам: пусто — добора нет
                    if (!B.eDeck.length) break;
                    const id = B.eDeck.pop();
                    B.eHand.push(id);
                    drawn.push(id);
                }
                if (drawn.length) sfx("acid"); // взятие карты (W34, юзер)
                // рука врага изменилась — аура «Голодного цербера»
                // (−1/−1 за карту в руке) пересчитывается (W97)
                if (drawn.length) A.recalcAuras();
                // жест добора врага (просил юзер): рубашка летит от его колоды
                // к верхнему краю и растворяется — рука врага не видна
                if (drawn.length && root && root.cardFxLayer && !B.stopped && !B.watch) {
                    const a = handAnchor("e", "deck");
                    const k = animK();
                    drawn.forEach((id, j) => {
                        const node = new PIXI.Container();
                        const spr = new PIXI.Sprite(uiTex(enemyBackTex()));
                        spr.anchor.set(0.5);
                        spr.scale.set(0.74);
                        node.addChild(spr);
                        node.position.set(a.x, a.y);
                        node.rotation = 0.55;
                        handFlight(node, {
                            target: () => ({ x: 1330, y: 92, r: 0.25 }),
                            s: 0.5, arc: 40, life: 0.34 / k, delay: j * 0.07 / k,
                            a1: 0,
                        });
                    });
                }
            };

            // «Гном-разбойник» (timRaider, W40): ПЕРВЫЙ раз за бой, оставшись
            // без карт в руке, берёт 2 карты. Добор в свой ход ничем не
            // ограничен (лимит 7 — только в конце хода). Зовётся после розыгрыша
            // карты игроком (spendCard) и после розыгрышей ИИ (enemyTurn).
            // Сбросы панелями переполнения/очереди руку в ноль не приводят —
            // не считаются («остался без карт, ИГРАЯ»)
            A.heroEmptyHandDraw = function heroEmptyHandDraw(side) {
                if (!B || B.heroFlags.emptyHand[side]) return;
                const hand = side === "p" ? B.hand : B.eHand;
                if (hand.length) return;
                const hd = heroAbilityDef(side, "emptyHandDraw");
                if (!hd) return;
                B.heroFlags.emptyHand[side] = true;
                heroAbilUse(side, "emptyHandDraw"); // W124: лог способностей
                const n = hd.abilityVal || 2;
                if (side === "p") drawCards(n); else drawEnemy(n);
                floatText(960, side === "p" ? 640 : 300, `+${n} ⤴`, 0xc9a0ef);
                sfx("chpoc");
                refreshHud();
            };

            // «Предвратие» (dstrGate, W95 — спека юзера): ОДИН раз в ход,
            // когда владелец разыгрывает последнюю карту с руки, он берёт
            // карту. Зовётся после розыгрышей карт: spendCard игрока и
            // розыгрыши ИИ в aiPlay. Панельные сбросы/скидывания руку
            // в ноль не приводят розыгрышем — не считаются (как выше)
            A.heroLastCardDraw = function heroLastCardDraw(side) {
                if (!B || B.heroFlags.lastCard[side]) return;
                const hand = side === "p" ? B.hand : B.eHand;
                if (hand.length) return;
                if (!heroAbilityDef(side, "lastCardDraw")) return;
                B.heroFlags.lastCard[side] = true;
                heroAbilUse(side, "lastCardDraw"); // W124: лог способностей
                if (side === "p") drawCards(1); else drawEnemy(1);
                floatText(960, side === "p" ? 640 : 300, "+1 ⤴", 0xef9f8c);
                sfx("chpoc");
                refreshHud();
            };

            // «Запутать руны» (wis101): сторона сбрасывает ВСЮ руку и берёт N
            // карт. keepId — карта, которая прямо сейчас разыгрывается из руки
            // и уйдёт в сброс отдельно (само заклинание себя не сбрасывает).
            // «Сожжение» (B.scorch) работает и здесь: меченые карты сгорают,
            // а не попадают в сброс.
            A.discardHandDraw = function discardHandDraw(side, count, keepId = null, eff = null) {
                const hand = side === "p" ? B.hand : B.eHand;
                const discard = side === "p" ? B.discard : B.eDiscard;
                const scorch = B.scorch[side];
                // старая рука улетает в сброс (анимации руки, просил юзер):
                // позиции узлов снимаются ДО splice — узлы ещё на местах
                const sweep = [];
                if (side === "p" && root && root.cardFxLayer && !B.stopped) {
                    let keepSeen = false;
                    hand.forEach((id, i2) => {
                        if (keepId && id === keepId && !keepSeen) { keepSeen = true; return; }
                        const nd = handNode(i2);
                        if (nd && !nd.destroyed && nd.__handIdx === i2)
                            sweep.push({ id, x: nd.x, y: nd.y - 169 * nd.scale.y,
                                r: nd.rotation, s: nd.scale.x });
                    });
                }
                // у врага рубашки сбрасываемой руки летят в его сброс
                // (W32, просил юзер: анимации сброса у обеих сторон)
                if (side === "e" && root && root.cardFxLayer && !B.stopped) {
                    let keepSeen2 = false;
                    hand.forEach((id, i2) => {
                        if (keepId && id === keepId && !keepSeen2) { keepSeen2 = true; return; }
                        flyEnemyDiscard(null, i2 * 0.05);
                    });
                }
                const old = hand.splice(0, hand.length);
                let kept = false, burned = 0, dropped = 0;
                const droppedIds = [];
                const burnedIds = [];
                for (const id of old) {
                    if (!kept && keepId && id === keepId) { kept = true; hand.push(id); continue; }
                    if (scorch && scorch.has(id)) { scorch.delete(id); burned++; burnedIds.push(id); }
                    else { discard.push(id); dropped++; droppedIds.push(id); }
                }
                noteDiscard(dropped, side, droppedIds, "discard", eff); // «Болотная слизь»: вся рука в сброс
                const n = count | 0;
                const k2 = animK();
                sweep.forEach((sv, j2) => {
                    const fl = makeFlightFace(sv.id);
                    fl.position.set(sv.x, sv.y);
                    fl.rotation = sv.r;
                    fl.scale.set(sv.s);
                    const burn2 = burnedIds.includes(sv.id);
                    handFlight(fl, {
                        target: () => (burn2 ? { x: 960, y: 560, r: 0.42 }
                            : { x: 302, y: 931, r: 0.42 }),
                        s: 0.72, arc: 70, life: 0.42 / k2, delay: j2 * 0.05 / k2,
                        a1: burn2 ? 0 : 1,
                    });
                });
                if (side === "p") drawCards(n); else drawEnemy(n);
                if (burned) {
                    floatText(960, side === "p" ? 640 : 300,
                        `🔥 ${GAME_LOC.t("burn.gone")} ×${burned}`, 0xff8f6e);
                    sfx("chpoc");
                    noteBurned(side, burnedIds); // W327 «Поджигатель»: журнал сожжённых
                    burnNotify(side, burned); // «Пиромант» (str338): карты сожжены
                }
                floatText(960, side === "p" ? 640 : 300, `✧ ${n}`, 0x8cd0ef);
                sfx("chpoc");
                if (side === "p") layoutHand();
                refreshHud(); // счётчик карт врага тоже меняется
            };
            // «Запутать руны»: «ВЫ И ПРОТИВНИК сбрасываете все карты с руки
            // и берёте по N» (спека юзера) — эффект обеих сторон, а не только
            // кастующего. keepId — разыгрываемая карта кастующего (её сбросит
            // вызывающий: castSpell через spendCard, ИИ — сам aiPlay).
            A.confuseRunes = function confuseRunes(caster, count, keepId = null) {
                // W440: одна карта/эффект сбрасывает обе руки — один эффект
                // сброса для «Машины судного дня»
                const growEff = {};
                discardHandDraw(caster, count, keepId, growEff);
                discardHandDraw(caster === "p" ? "e" : "p", count, null, growEff);
            };

            // ── Способность героя «начиная бой берёт дополнительную случайную
            // карту … из колоды» (просил юзер): «Укрепления» — карту
            // постройки. (W381: «Буйная растительность» теперь startPlayPlant,
            // «Чёрная магия» — darkMagicDrain, см. ниже и arenaUpkeep.)
            // Вызывается в enter() ПОСЛЕ сборки root (всплывающий текст
            // рисуется в root.fx).
            A.heroStartDraw = function heroStartDraw(side) {
                const hd = heroAbilityDef(side, "startDrawBuilding");
                if (!hd) return;
                heroAbilUse(side, hd.ability); // W124: лог способностей
                const deck = side === "p" ? B.deck : B.eDeck;
                const hand = side === "p" ? B.hand : B.eHand;
                const pool = deck.map((id, i) => ({ id, i, def: CARDS[id] }))
                    .filter((x) => x.def.type === "building");
                if (!pool.length) return;
                const pick = pool[(Math.random() * pool.length) | 0];
                deck.splice(deck.indexOf(pick.id), 1);
                hand.push(pick.id);
                sfx("chpoc");
                floatText(960, side === "p" ? 840 : 240,
                    `+ ${GAME_LOC.t(`card.${pick.id}.name`)}`, 0xffd98c);
            };

            // ── «Великая битва» (honGreatBattle, просил юзер): в начале боя
            // ОБА игрока призывают случайное существо из своей колоды — в
            // ряд, ближайший к своей базе, в случайную пустую клетку, без
            // траты энергии (карта уходит в сброс). Способность героя
            // срабатывает, если она есть хотя бы у ОДНОЙ стороны. Вызывается
            // в enter() рядом с добором героя — после сборки root
            // (всплывающие тексты рисуются в root.fx)
            A.greatBattleSummon = function greatBattleSummon(side) {
                const deck = side === "p" ? B.deck : B.eDeck;
                const discard = side === "p" ? B.discard : B.eDiscard;
                const pool = deck.map((id, i) => ({ id, i }))
                    .filter((x) => CARDS[x.id] && CARDS[x.id].type === "unit");
                const row = side === "p" ? GRID - 1 : 0;
                const cols = [];
                for (let c = 0; c < GRID; c++) if (!unitAt(c, row)) cols.push(c);
                if (!pool.length || !cols.length) return;
                const pick = pool[(Math.random() * pool.length) | 0];
                const col = cols[(Math.random() * cols.length) | 0];
                deck.splice(pick.i, 1);
                discard.push(pick.id);
                noteDiscard(1, side, [pick.id]);
                addUnit(side, pick.id, col, row);
                const p = cellXY(col, row);
                floatText(p.x, p.y - 108,
                    GAME_LOC.t(`card.${pick.id}.name`), 0xffd98c);
                sfx("chpoc");
            };

            // ── «Стройка» (timBuild, противник 4-го этажа данжа Времени,
            // просил юзер): в начале боя сторона разыгрывает случайную
            // ПОСТРОЙКУ с руки БЕЗ траты энергии — в случайную свободную
            // клетку зоны призыва, карта уходит в сброс. Зовётся из enter()
            // рядом с «Великой битвой» (постройки стреляют только после
            // прибытия «Сдвига»/тиков — здесь просто ставятся на поле)
            A.startBuildingPlay = function startBuildingPlay(side) {
                const hand = side === "p" ? B.hand : B.eHand;
                const discard = side === "p" ? B.discard : B.eDiscard;
                const pool = hand.map((id, i) => ({ id, i }))
                    .filter((x) => CARDS[x.id] && CARDS[x.id].type === "building");
                const rows = deployRows(side);
                const cols = [];
                for (let c = 0; c < GRID; c++) for (const r of rows)
                    if (!unitAt(c, r) && !cols.some((p) => p[0] === c && p[1] === r))
                        cols.push([c, r]);
                if (!pool.length || !cols.length) return;
                const pick = pool[(Math.random() * pool.length) | 0];
                const spot = cols[(Math.random() * cols.length) | 0];
                hand.splice(pick.i, 1);
                discard.push(pick.id);
                noteDiscard(1, side, [pick.id]);
                addUnit(side, pick.id, spot[0], spot[1]);
                const p = cellXY(spot[0], spot[1]);
                floatText(p.x, p.y - 108,
                    GAME_LOC.t(`card.${pick.id}.name`), 0xffd98c);
                sfx("chpoc");
            };

            // ── «Живые кости» (decBones, правка юзера W3xx): в начале боя
            // сторона РАЗЫГРЫВАЕТ случайного Скелета (существо с подтипом
            // skeleton) из колоды на случайную свободную клетку поля боя —
            // без траты энергии. Розыгрыш полноценный: addUnit (призывные
            // эффекты, «Выкапливание», аура «Короля скелетов»), карта уходит
            // из колоды в сброс. Зовётся из enter() перед «Засадой гоблинов»
            // (ловушки потом обходят занятые клетки).
            A.startPlaySkeleton = function startPlaySkeleton(side) {
                if (!heroAbilityDef(side, "startPlaySkeleton")) return;
                const deck = side === "p" ? B.deck : B.eDeck;
                const discard = side === "p" ? B.discard : B.eDiscard;
                heroAbilUse(side, "startPlaySkeleton"); // W124: лог способностей
                const pool = deck.map((id) => ({ id, def: CARDS[id] }))
                    .filter((x) => x.def && x.def.type === "unit"
                        && x.def.subtype === "skeleton");
                const free = [];
                for (let r = 0; r < GRID; r++)
                    for (let c = 0; c < GRID; c++)
                        if (!unitAt(c, r)) free.push([c, r]);
                if (!pool.length || !free.length) return;
                const pick = pool[(Math.random() * pool.length) | 0];
                const [col, row] = free[(Math.random() * free.length) | 0];
                deck.splice(deck.indexOf(pick.id), 1);
                discard.push(pick.id);
                noteDiscard(1, side, [pick.id]);
                addUnit(side, pick.id, col, row);
                const p = cellXY(col, row);
                floatText(p.x, p.y - 108,
                    GAME_LOC.t(`card.${pick.id}.name`), 0xffd98c);
                sfx("chpoc");
            };

            // ── «Банда гоблинов» (startPlayGoblin, W369 — правка юзера):
            // в начале боя сторона РАЗЫГРЫВАЕТ случайную карту Гоблина
            // (существо с isGoblin) из колоды на случайную свободную клетку
            // поля боя — без траты энергии. Розыгрыш полноценный: addUnit,
            // карта уходит из колоды в сброс. Зовётся из enter() рядом с
            // «Живыми костями» и «Лесными зверями».
            A.startPlayGoblin = function startPlayGoblin(side) {
                if (!heroAbilityDef(side, "startPlayGoblin")) return;
                const deck = side === "p" ? B.deck : B.eDeck;
                const discard = side === "p" ? B.discard : B.eDiscard;
                const pool = deck.map((id) => ({ id, def: CARDS[id] }))
                    .filter((x) => x.def && x.def.type === "unit"
                        && isGoblin(x.def));
                const free = [];
                for (let r = 0; r < GRID; r++)
                    for (let c = 0; c < GRID; c++)
                        if (!unitAt(c, r)) free.push([c, r]);
                if (!pool.length || !free.length) return;
                heroAbilUse(side, "startPlayGoblin"); // W124: лог способностей
                const pick = pool[(Math.random() * pool.length) | 0];
                const [col, row] = free[(Math.random() * free.length) | 0];
                deck.splice(deck.indexOf(pick.id), 1);
                discard.push(pick.id);
                noteDiscard(1, side, [pick.id]);
                addUnit(side, pick.id, col, row);
                const p = cellXY(col, row);
                floatText(p.x, p.y - 108,
                    GAME_LOC.t(`card.${pick.id}.name`), 0xffd98c);
                sfx("chpoc");
            };

            // ── «Лесные звери» (startPlayAnimal, правка юзера): в начале боя
            // сторона РАЗЫГРЫВАЕТ случайную карту Животного (существо с
            // creature: "animal") из колоды на случайную свободную клетку
            // поля боя — без траты энергии. Розыгрыш полноценный: addUnit
            // (призывные эффекты, ауры), карта уходит из колоды в сброс.
            // Зовётся из enter() рядом с «Живыми костями».
            A.startPlayAnimal = function startPlayAnimal(side) {
                if (!heroAbilityDef(side, "startPlayAnimal")) return;
                const deck = side === "p" ? B.deck : B.eDeck;
                const discard = side === "p" ? B.discard : B.eDiscard;
                heroAbilUse(side, "startPlayAnimal"); // W124: лог способностей
                const pool = deck.map((id) => ({ id, def: CARDS[id] }))
                    .filter((x) => x.def && x.def.type === "unit"
                        && x.def.creature === "animal");
                const free = [];
                for (let r = 0; r < GRID; r++)
                    for (let c = 0; c < GRID; c++)
                        if (!unitAt(c, r)) free.push([c, r]);
                if (!pool.length || !free.length) return;
                const pick = pool[(Math.random() * pool.length) | 0];
                const [col, row] = free[(Math.random() * free.length) | 0];
                deck.splice(deck.indexOf(pick.id), 1);
                discard.push(pick.id);
                noteDiscard(1, side, [pick.id]);
                addUnit(side, pick.id, col, row);
                const p = cellXY(col, row);
                floatText(p.x, p.y - 108,
                    GAME_LOC.t(`card.${pick.id}.name`), 0xffd98c);
                sfx("chpoc");
            };

            // ── «Буйная растительность» (startPlayPlant, W381 — правка юзера):
            // в начале боя сторона РАЗЫГРЫВАЕТ случайную карту Растения
            // (флаг def.plant — существо или постройка) из колоды на случайную
            // свободную клетку поля боя без траты энергии. Розыгрыш полный:
            // addUnit (портал явления, призывные эффекты), карта из колоды в
            // сброс. Зовётся из enter() рядом с «Лесными зверями».
            A.startPlayPlant = function startPlayPlant(side) {
                if (!heroAbilityDef(side, "startPlayPlant")) return;
                const deck = side === "p" ? B.deck : B.eDeck;
                const discard = side === "p" ? B.discard : B.eDiscard;
                heroAbilUse(side, "startPlayPlant"); // W124: лог способностей
                const pool = deck.map((id) => ({ id, def: CARDS[id] }))
                    .filter((x) => x.def && x.def.plant);
                const free = [];
                for (let r = 0; r < GRID; r++)
                    for (let c = 0; c < GRID; c++)
                        if (!unitAt(c, r)) free.push([c, r]);
                if (!pool.length || !free.length) return;
                const pick = pool[(Math.random() * pool.length) | 0];
                const [col, row] = free[(Math.random() * free.length) | 0];
                deck.splice(deck.indexOf(pick.id), 1);
                discard.push(pick.id);
                noteDiscard(1, side, [pick.id]);
                addUnit(side, pick.id, col, row);
                const p = cellXY(col, row);
                floatText(p.x, p.y - 108,
                    GAME_LOC.t(`card.${pick.id}.name`), 0xffd98c);
                sfx("chpoc");
            };

            // ── «Бой во времени» (startPlayDelayed, W352 — правка юзера):
            // в начале боя сторона РАЗЫГРЫВАЕТ случайный призыв со «Сдвигом»
            // (существо с delay) из колоды на случайную свободную клетку
            // поля боя — без траты энергии. Розыгрыш полноценный: addUnit
            // поставит значок «Сдвига» (delayPlace), карта уйдёт из колоды
            // в сброс. Зовётся из enter() рядом с «Живыми костями».
            A.startPlayDelayed = function startPlayDelayed(side) {
                if (!heroAbilityDef(side, "startPlayDelayed")) return;
                const deck = side === "p" ? B.deck : B.eDeck;
                const discard = side === "p" ? B.discard : B.eDiscard;
                heroAbilUse(side, "startPlayDelayed"); // W124: лог способностей
                const pool = deck.map((id) => ({ id, def: CARDS[id] }))
                    .filter((x) => x.def && x.def.type === "unit" && x.def.delay);
                const free = [];
                for (let r = 0; r < GRID; r++)
                    for (let c = 0; c < GRID; c++)
                        if (!unitAt(c, r)) free.push([c, r]);
                if (!pool.length || !free.length) return;
                const pick = pool[(Math.random() * pool.length) | 0];
                const [col, row] = free[(Math.random() * free.length) | 0];
                deck.splice(deck.indexOf(pick.id), 1);
                discard.push(pick.id);
                noteDiscard(1, side, [pick.id]);
                addUnit(side, pick.id, col, row);
                const p = cellXY(col, row);
                floatText(p.x, p.y - 108,
                    "⏳ " + GAME_LOC.t(`card.${pick.id}.name`), 0xc9a0ef);
                sfx("chpoc");
            };

            // ── «Засада гоблинов» (startPlayTraps, W307 — правка юзера):
            // в начале боя сторона разыгрывает abilityVal (3) случайные
            // КЛЕТОЧНЫЕ карты ловушек из КОЛОДЫ на случайные свободные клетки
            // поля боя, без траты энергии. Руны и засады «на объект»
            // (castRandom/ambushRise) не годятся: им нужна цель-существо/
            // постройка, а не клетка — в пул не берутся. Карта уходит из
            // колоды на поле (как сыгранная ловушка), в сброс не кладётся.
            // Зовётся из enter() после сборки root (всплывающий текст).
            A.startPlayTraps = function startPlayTraps(side) {
                const hd = heroAbilityDef(side, "startPlayTraps");
                if (!hd) return;
                const deck = side === "p" ? B.deck : B.eDeck;
                heroAbilUse(side, "startPlayTraps"); // W124: лог способностей
                const n = hd.abilityVal || 3;
                for (let k = 0; k < n; k++) {
                    const pool = deck.map((id) => ({ id, def: CARDS[id] }))
                        .filter((x) => x.def && x.def.type === "trap"
                            && x.def.trap
                            && x.def.trap.effect !== "castRandom"
                            && x.def.trap.effect !== "ambushRise");
                    const free = [];
                    for (let r = 0; r < GRID; r++)
                        for (let c = 0; c < GRID; c++)
                            if (!unitAt(c, r) && !B.traps[side].some((t) =>
                                !t.unit && t.col === c && t.row === r))
                                free.push([c, r]);
                    if (!pool.length || !free.length) break;
                    const pick = pool[(Math.random() * pool.length) | 0];
                    const [col, row] = free[(Math.random() * free.length) | 0];
                    deck.splice(deck.indexOf(pick.id), 1);
                    armTrap(side, pick.id, col, row);
                    const p = cellXY(col, row);
                    floatText(p.x, p.y - 108,
                        GAME_LOC.t(`card.${pick.id}.name`), 0xffd98c);
                    sfx("chpoc");
                }
            };

            // ── «Запутанность N» (ловушка «Путь грибов», просил юзер) ─────────
            // Запутанное существо вместо своего перемещения/атаки (всего марша,
            // включая доб. атаки берсерка) идёт на клетку НАЗАД — к своей базе —
            // а всех, кто преграждает путь (свои, чужие, постройки, своя база),
            // атакует, как будто они вражеские. Счётчик — оставшиеся СВОИ ходы:
            // сработал в марш/призыв → в начале следующих двух ходов владельца
            // пятится, затем эффект снимается.
            A.addConfusion = function addConfusion(u, turns) {
                u.confused = turns;
                let mark = u.node.getChildByName("confuseMark");
                if (!mark) {
                    mark = markNode("confuseMark", "confuse", 0, -66); // берсерк/очарование — по краям головы
                    u.node.addChild(mark);
                }
                mark.getChildAt(1).text = String(u.confused);
                const p = cellXY(u.col, u.row);
                floatText(p.x, p.y - 66, "✧", 0xb07ad5);
                fxEvent("debuff", { x: p.x, y: p.y - 12, scale: 0.78 });
                sfx("chpoc");
            };
            A.removeConfuseMark = function removeConfuseMark(u) {
                const mark = u.node && u.node.getChildByName("confuseMark");
                if (mark) mark.destroy({ children: true });
            };
            // Запутанное бьёт СВОЮ базу (зеркало baseHit: та же геометрия/цвета,
            // но минус стороне владельца) — база «мешает пройти»
            A.ownBaseHit = function ownBaseHit(u) {
                logPlay(u.side, cardIdOf(u.def), // W195: журнал — удар по своей базе
                    { base: true, side: u.side }, "attack");
                sfx("crash");
                procEnchantFire(u);
                procSpores(u, u.curAtk); // споры: удар по базе — тоже нанесение урона
                damageBase(u.side, u.curAtk,
                    u.side === "p"
                        ? { x: cellXY(u.col, GRID - 1).x, y: cellXY(u.col, GRID - 1).y + 15, fill: 0xff5f4e }
                        : { x: cellXY(u.col, 0).x, y: cellXY(u.col, 0).y - 15, fill: 0xff8f6e },
                    u);
            };
            // Ход запутанного существа (вместо марша): шаг назад или удар
            // встанавшего на пути; у задней кромки позади своя база — бьёт её
            // и уходит с поля. Асинхронно из-за паузы глиссады, как марш.
            A.confusedAct = async function confusedAct(u) {
                if (!B.units.includes(u)) return;
                const back = u.row + (u.side === "p" ? 1 : -1);
                if (back < 0 || back >= GRID) {
                    // выпад в СВОЮ базу на полклетки + пауза — как обычная
                    // атака базы, на 0.5с дольше (просил юзер)
                    const g = sceneGrid();
                    const cp = cellXY(u.col, u.row);
                    const edgeY = lowSide(u.side) ? g.rows[GRID] : g.rows[0]; // W256: край — по экрану
                    glide(u, cp.x, cp.y + (edgeY - cp.y) * 0.55);
                    setWalk(u, true, lowSide(u.side) ? "walk_front" : "walk_back");
                    await delay(0.5 / animK());
                    if (B.stopped || !B.units.includes(u)) return;
                    ownBaseHit(u);
                    triggerAttackTraps(u); // удар по базе — тоже атака (руна)
                    removeUnit(u);
                    soulRiverLeave(u); // «Река душ» (W82): существо покинуло поле
                    refreshHud();
                    checkEnd();
                    return;
                }
                const occ = unitAt(u.col, back);
                if (occ) { // любой на пути — «как будто вражеский»
                    const p = cellXY(u.col, u.row);
                    floatText(p.x, p.y - 60, "⚔", 0xb07ad5);
                    logPlay(u.side, cardIdOf(u.def), // W195: журнал — удар запутанного
                        { u: occ }, "attack");
                    damageUnit(occ, u.curAtk, u, "sword");
                    frostAttack(u, occ); // «Снежный элементаль»: −1⚔ цели
                    frostNeighbors(u); // «Старший ледовик»: лёд соседям-существам
                    triggerAttackTraps(u);
                    staffAttackEcho(u, occ); // «Посох-реликвия»: удар ещё раз
                    refreshHud();
                    checkEnd();
                    return;
                }
                u.lastMoveDir = [0, back - u.row]; // W65: направление входа
                u.row = back;
                const p = cellXY(u.col, u.row);
                glide(u, p.x, p.y);
                setWalk(u, true, lowSide(u.side) ? "walk_front" : "walk_back");
                sfx("step");
                await delay(0.52 / animK()); // глиссада + пауза: полный шаг походки
                if (B.stopped) return;
                afterMoved(u); // перемещение — вражеские ловушки могут сработать
                checkEnd();
            };

            // ── Марш: юниты стороны идут вперёд (строения стоят) ────────────────
            // Прыжок через «Зелёный портал» (grw21): существо, которое должно
            // пройти на клетку портала или атаковать его, перепрыгивает на
            // свободную клетку с противоположной стороны (как существа с
            // полётом) и получает +1 к урону и +1 к жизням — любой стороны
            // (просил юзер). Возвращает true, если перепрыгнул.
            A.portalLeapAct = async function portalLeapAct(u, occ, dir) {
                const over = occ.row + dir;
                if (over < 0 || over >= GRID || unitAt(occ.col, over)) return false;
                u.lastMoveDir = [0, over - u.row]; // W65: направление входа
                u.col = occ.col;
                u.row = over;
                u.bonusAtk += 1; // перманентный бонус — снимается «Извлечением духа»
                u.hp += 1;
                recalcAuras();
                const an = u.node.getChildByName("atk");
                if (an) an.text = String(u.curAtk);
                const hn = u.node.getChildByName("hp");
                if (hn) hn.text = String(u.hp);
                const p = cellXY(u.col, u.row);
                glide(u, p.x, p.y);
                setWalk(u, true);
                floatText(p.x, p.y - 72, "+1⚔ +1♥", 0x9fd489);
                punch(u.node);
                sfx("chpoc");
                onBuff(u, 1, 1); // «Белая пуща» (W61)
                await delay(0.52 / animK()); // глиссада: полный шаг
                if (B.stopped) return true;
                afterMoved(u); // перемещение — ловушки врага
                return true;
            };
            // «Крепость» (hon176, просил юзер): живая крепость ПРОТИВНИКА
            // по соседству (верт/гориз) с существом или null — марш существа
            // стоит, атака идёт только в крепость (fortressPin вызывают
            // marchSide-ветки шагов и берсерка). Несколько крепостей —
            // первая по списку поля.
            A.fortressPin = function fortressPin(u) {
                if (!u || u.def.type !== "unit" || !B.units.includes(u)) return null;
                for (const b of B.units) {
                    if (b.side === u.side || !b.def.fortress
                        || !B.units.includes(b)) continue;
                    if (Math.abs(b.col - u.col) + Math.abs(b.row - u.row) === 1) return b;
                }
                return null;
            };
            // Атака существа по цели с полным набором хуков атаки (марш и
            // берсерк дублируют этот список) — вынесено для «Крепости»,
            // чья жертва может стоять сбоку, а не прямо на пути
            A.attackMarchTarget = function attackMarchTarget(u, occ) {
                logPlay(u.side, cardIdOf(u.def), // W195: журнал — атака
                    { u: occ }, "attack");
                const hpBefore = occ.hp;
                damageUnit(occ, u.curAtk, u, "sword");
                crushHit(u, u.curAtk, hpBefore); // «Сокрушение»
                thicketSplash(u, occ); // «Древоброд глухой чащи»: всплеск
                fireSplash(u, occ); // «Поджигатель»: урон соседям атакованного
                flameSplash(u, occ); // «Пламень»: 1 урон всем в ряду атакованного
                venomApply(u, occ); // «Ядовитость»
                frostAttack(u, occ); // «Снежный элементаль»: −1⚔ цели
                frostNeighbors(u); // «Старший ледовик»: лёд соседям-существам
                afterAttackPush(u, occ); // «Проросший кабан»
                recoilAfterAttack(u); // «Откат»: шаг назад после атаки
                triggerAttackTraps(u); // руна: существо атаковало
                vampireHeal(u); // «Вампир»: после атаки
                ogrGrow(u); // «Проросший огр»: +2⚔/+2♥ после атаки
                bigStomp(u); // «Большой размер»: 6+⚔ атакует — 1 урон базе
                        axeStrike(u); // «Лабрис основателя» (wt279, W81)
                staffAttackEcho(u, occ); // «Посох-реликвия»: удар ещё раз
            };

            // W417: камень, «Тракт» или лабиринт повели существо дальше —
            // следующее действие ждёт, пока оно доедет
            A.landing = async function landing(u) {
                while (!B.stopped && flying(u)) await delay(0.05 / animK());
            };

            A.marchSide = async function marchSide(side) {
                const dir = side === "p" ? -1 : 1;
                // W366 (юзер): дополнительная пауза 0.3с между действиями существ
                const actPause = async () => {
                    // W381: тики урона по разным целям (всплески/ловушки/
                    // выстрелы) доигрывают до следующего действия
                    if (A.paceSync()) await waitPace();
                    if (!B.stopped && B.phase !== "over") await delay(0.3 / animK());
                    if (A.paceSync()) await waitPace();
                };
                const order = B.units.filter((u) => u.side === side && u.def.type === "unit")
                    .sort((a, b) => (side === "p" ? a.row - b.row : b.row - a.row));
                for (const u of order) {
                    if (B.stopped || !B.units.includes(u)) continue;
                    if (u.frozen > 0) { // «Заморожен N»: пропускает весь марш и атаку
                        u.frozen -= 1;
                        const p = cellXY(u.col, u.row);
                        floatText(p.x, p.y - 88, "❄", 0x8cd0ef);
                        fxEvent("ice", { x: p.x, y: p.y - 10, scale: 0.55 });
                        if (u.frozen <= 0) { u.frozen = 0; removeFrozenMark(u); }
                        else updateFrozenMark(u);
                        refreshHud();
                        await actPause();
                        continue; // берсерк/запутанность/опутывание тоже пропущены
                    }
                    if (u.confused > 0) { // «Запутанность»: марш заменён пятанием назад
                        await confusedAct(u);
                        if (B.stopped || B.phase === "over") return;
                        u.confused -= 1;
                        if (u.confused <= 0) { u.confused = 0; removeConfuseMark(u); refreshHud(); }
                        await actPause();
                        continue; // доб. атаки берсерка пропускает — не марширует
                    }
                    if (u.def.ability === "coward") { // «Трусливый гоблин»
                        fleeCoward(u, side);
                        await actPause();
                        continue;
                    }
                    if (u.entangle > 0) {
                        // «Опутывание корней» (grw35): перемещение пропущено,
                        // счётчик тает на 1; атака по стоящему впереди врагу
                        // остаётся (до базы опутанный не достаёт), берсерк не страдает
                        u.entangle -= 1;
                        const ep = cellXY(u.col, u.row);
                        fxEvent("seal", { x: ep.x, y: ep.y + 8, color: 0xc9a06a,
                            scale: 0.55 });
                        if (u.entangle <= 0) { u.entangle = 0; removeEntangleMark(u); refreshHud(); }
                        const ahead = u.row + dir;
                        const occ = ahead >= 0 && ahead < GRID ? unitAt(u.col, ahead) : null;
                        if (occ && occ.side !== u.side) {
                            logPlay(u.side, cardIdOf(u.def), // W195: журнал — атака опутанного
                                { u: occ }, "attack");
                            const hpBefore = occ.hp;
                            damageUnit(occ, u.curAtk, u, "sword");
                            crushHit(u, u.curAtk, hpBefore); // «Сокрушение»
                            thicketSplash(u, occ); // «Древоброд глухой чащи»: всплеск вокруг себя
                            fireSplash(u, occ); // «Поджигатель»: урон соседям атакованного
                            flameSplash(u, occ); // «Пламень»: 1 урон всем в ряду атакованного
                            venomApply(u, occ); // «Ядовитость»
                            frostAttack(u, occ); // «Снежный элементаль»: −1⚔ цели
                            frostNeighbors(u); // «Старший ледовик»: лёд соседям-существам
                            afterAttackPush(u, occ); // «Проросший кабан»
                            recoilAfterAttack(u); // «Откат»: шаг назад после атаки
                            triggerAttackTraps(u); // руна: существо атаковало
                            vampireHeal(u); // «Вампир»: после атаки
                            ogrGrow(u); // «Проросший огр»: +2⚔/+2♥ после атаки
                            bigStomp(u); // «Большой размер»: 6+⚔ атакует — 1 урон базе
                        axeStrike(u); // «Лабрис основателя» (wt279, W81)
                            staffAttackEcho(u, occ); // «Посох-реликвия»: удар ещё раз
                            if (A.paceSync()) await waitPace(); // W381: всплески
                            refreshHud();
                            if (checkEnd()) return;
                        }
                    // «Герой прошлого» (tim232): полученная «Скорость 1»
                    // (spdBonus) складывается с собственной скоростью
                    } else for (let step = 0;
                        step < (u.def.speed || 0) + (u.spdBonus || 0)
                            + (u.staffRelic
                                ? (u.def.speed || 0) + (u.spdBonus || 0) : 0); step++) {
                        if (B.stopped || !B.units.includes(u)) break;
                        // «Крепость» (hon176): существо по соседству с чужой
                        // крепостью не перемещается — весь марш уходит в
                        // атаку крепости (даже стоящей сбоку; выпад в базу
                        // тоже закрыт). Погибла — соседство исчезло, остаток
                        // шагов проходит свободно.
                        const fort = fortressPin(u);
                        if (fort) {
                            const fp = cellXY(u.col, u.row);
                            floatText(fp.x, fp.y - 60, "⚔", 0xffb26e);
                            attackMarchTarget(u, fort);
                            if (A.paceSync()) await waitPace(); // W381
                            refreshHud();
                            if (checkEnd()) return;
                            break;
                        }
                        const ahead = u.row + dir;
                        if (ahead < 0 || ahead >= GRID) {
                            // выпад в базу на полклетки + пауза: атака базы
                            // стала длиннее на 0.5с (просил юзер — существа
                            // слишком быстро били базу и исчезали)
                            const g = sceneGrid();
                            const cp = cellXY(u.col, u.row);
                            const edgeY = lowSide(side) ? g.rows[0] : g.rows[GRID]; // W256: край — по экрану
                            glide(u, cp.x, cp.y + (edgeY - cp.y) * 0.55);
                            setWalk(u, true);
                            await delay(0.5 / animK());
                            if (B.stopped || !B.units.includes(u)) break;
                            logPlay(side, cardIdOf(u.def), // W195: журнал — выпад в базу
                                { base: true, side: side === "p" ? "e" : "p" },
                                "attack");
                            baseHit(side, u);
                            triggerAttackTraps(u); // удар по базе — тоже атака (руна)
                            if (A.paceSync()) await waitPace(); // W381: руна
                            axeStrike(u); // «Лабрис основателя» (wt279, W81)
                            removeUnit(u);
                            soulRiverLeave(u); // «Река душ» (W82): существо покинуло поле
                            refreshHud();
                            if (checkEnd()) return;
                            break;
                        }
                        const occ = unitAt(u.col, ahead);
                        if (occ) {
                            // «Зелёный портал»: прыжок вместо прохода/атаки
                            // (до проверки стороны — перепрыгивают свои и чужие)
                            if (occ.def.portalLeap && await portalLeapAct(u, occ, dir)) {
                                if (B.stopped) return;
                                if (checkEnd()) return;
                                break;
                            }
                            if (occ.side !== u.side) {
                                // «Мини-фея» (grw14): полёт — за атакуемым
                                // существом есть пустая клетка, перелетает на
                                // неё вместо атаки (постройки не облетает)
                                const over = ahead + dir;
                                if (unitHasFly(u) && occ.def.type === "unit"
                                    && over >= 0 && over < GRID && !unitAt(u.col, over)) {
                                const flyFromCol = u.col, flyFromRow = u.row;
                                u.lastMoveDir = [0, over - flyFromRow]; // W65: вход
                                u.row = over;
                                flyCurse(u, occ); // «Кружащая стая» (hwSwarm, W75): перелёт — −1/−1
                                heroElementalDraw(u); // «Сонм духов»: способность элементаля (Полёт)
                                packFrenzy(u); // «Безумие стаи»: способность «Полёт» сработала
                                const p = cellXY(u.col, u.row);
                                // W59 (юзер): полёт существа — Leaf storm
                                fxEvent("fly", { x: p.x, y: p.y - 14,
                                    color: 0x9fd489 });
                                glide(u, p.x, p.y);
                                    setWalk(u, true);
                                    sfx("step");
                                    await delay(0.52 / animK()); // глиссада: полный шаг
                                    if (B.stopped) return;
                                    afterMoved(u, true); // марш-шаг (W65: не событие)
                                    if (A.paceSync()) await waitPace(); // W381: ловушки шага
                                    if (flying(u)) await landing(u);
                                    if (B.stopped) return;
                                    siegeFollowAct(u, flyFromCol, flyFromRow);
                                    genMoveGain(u); // «Генерация» (W136): перелёт — перемещение
                                    if (checkEnd()) return;
                                    break;
                                }
                                logPlay(side, cardIdOf(u.def), // W195: журнал — атака марша
                                    { u: occ }, "attack");
                                const hpBefore = occ.hp;
                                damageUnit(occ, u.curAtk, u, "sword");
                                crushHit(u, u.curAtk, hpBefore); // «Сокрушение»
                                thicketSplash(u, occ); // «Древоброд глухой чащи»: всплеск вокруг себя
                                fireSplash(u, occ); // «Поджигатель»: урон соседям атакованного
                                flameSplash(u, occ); // «Пламень»: 1 урон всем в ряду атакованного
                                venomApply(u, occ); // «Ядовитость»
                                frostAttack(u, occ); // «Снежный элементаль»: −1⚔ цели
                                frostNeighbors(u); // «Старший ледовик»: лёд соседям-существам
                                afterAttackPush(u, occ); // «Проросший кабан»
                                recoilAfterAttack(u); // «Откат»: шаг назад после атаки
                                triggerAttackTraps(u); // руна: существо атаковало
                                vampireHeal(u); // «Вампир»: после атаки
                                ogrGrow(u); // «Проросший огр»: +2⚔/+2♥ после атаки
                                bigStomp(u); // «Большой размер»: 6+⚔ атакует — 1 урон базе
                        axeStrike(u); // «Лабрис основателя» (wt279, W81)
                                staffAttackEcho(u, occ); // «Посох-реликвия»: удар ещё раз
                                if (A.paceSync()) await waitPace(); // W381: всплески
                                refreshHud();
                                if (checkEnd()) return;
                            }
                            break; // занято — стоим (своим не даём пройти, своих не бьём)
                        }
                        const dest = lureRedirect(u, u.col, u.row, u.col, ahead);
                        if (!B.units.includes(u)) break; // приманка убила шагнувшего
                        const ddx = dest[0] - u.col; // боковой шаг (приманка) — боковая походка
                        const fromCol = u.col, fromRow = u.row; // куда встаёт «Осадная башня»
                        u.lastMoveDir = [ddx, dest[1] - fromRow]; // W65: вход
                        u.col = dest[0];
                        u.row = dest[1];
                        const p = cellXY(u.col, u.row);
                        glide(u, p.x, p.y);
                        setWalk(u, true, ddx < 0 ? "walk_left" : ddx > 0 ? "walk_right" : undefined);
                        sfx("step");
                        await delay(0.52 / animK()); // глиссада + пауза: полный шаг походки
                        if (B.stopped) return;
                        afterMoved(u, true); // марш-шаг: обычное перемещение начала хода (W65)
                        if (A.paceSync()) await waitPace(); // W381: ловушки шага
                        if (flying(u)) await landing(u);
                        if (B.stopped) return;
                        siegeFollowAct(u, fromCol, fromRow); // башня едет следом и стреляет
                        genMoveGain(u); // «Генерация» (gwd301, W136): шаг марша
                        if (checkEnd()) return;
                    }
                    // «Берсерк» («Двойная атака»): в начале хода владельца —
                    // дополнительные атаки, каждая ценой 1 жизни (просил юзер).
                    // Атаки нет (впереди пусто или своё) — жизни не теряет.
                    // Паузы разведены нарочно: сначала видно, как доб. атака
                    // ПРОШЛА, и только потом существо платит жизнью.
                    for (let k = 0; k < (u.berserk || 0); k++) {
                        if (B.stopped || !B.units.includes(u)) break;
                        if (A.paceSync()) await waitPace(); // W381
                        await delay(0.3 / animK()); // отделяем доб. атаку от маршевой
                        if (B.stopped || !B.units.includes(u)) break;
                        // «Крепость» (hon176): доб. атаки берсерка — тоже
                        // только в крепость («атакуют только крепость»)
                        const fortK = fortressPin(u);
                        if (fortK) {
                            const kp = cellXY(u.col, u.row);
                            floatText(kp.x, kp.y - 60, "⚔", 0xffb26e);
                            attackMarchTarget(u, fortK);
                        } else {
                        const ahead = u.row + dir;
                        if (ahead < 0 || ahead >= GRID) {
                            await delay(0.5 / animK()); // атака базы дольше (просил юзер)
                            if (B.stopped || !B.units.includes(u)) break;
                            logPlay(side, cardIdOf(u.def), // W195: журнал — атака базы берсерком
                                { base: true, side: side === "p" ? "e" : "p" },
                                "attack");
                            baseHit(side, u);
                            triggerAttackTraps(u);
                        axeStrike(u); // «Лабрис основателя» (wt279, W81)
                        } else {
                            const occ = unitAt(u.col, ahead);
                            if (!occ || occ.side === u.side) break;
                            const p = cellXY(u.col, u.row);
                            floatText(p.x, p.y - 60, "⚔", 0xffb26e);
                            attackMarchTarget(u, occ);
                        }
                        }
                        if (A.paceSync()) await waitPace(); // W381: всплески
                        refreshHud();
                        if (checkEnd()) return;
                        if (!B.units.includes(u)) break;
                        await delay(0.35 / animK()); // цена — после видимой атаки
                        if (B.stopped || !B.units.includes(u)) break;
                        damageUnit(u, 1, null, "dam"); // цена берсерка
                        refreshHud();
                        if (checkEnd()) return;
                    }
                    await actPause(); // W366: пауза 0.3с перед следующим действием
                }
            };

            A.checkEnd = function checkEnd() {
                if (B.phase === "over") return true;
                if (B.enemyBase <= 0) { finish(true); return true; }
                if (B.playerBase <= 0) { finish(false); return true; }
                return false;
            };

            // «Трусливый гоблин» (str29): в начале хода владельца вместо марша
            // сбегает с поля, а карта его призыва возвращается из сброса или
            // колоды в руку (если она там есть) — бесплатную стену можно ставить
            // снова. removeUnit, не killUnit: побег — не смерть, ловушки молчат.
            A.fleeCoward = function fleeCoward(u, side) {
                const id = cardIdOf(u.def);
                const hand = side === "p" ? B.hand : B.eHand;
                const discard = side === "p" ? B.discard : B.eDiscard;
                const deck = side === "p" ? B.deck : B.eDeck;
                const p = cellXY(u.col, u.row);
                packFrenzy(u); // «Безумие стаи»: способность труса сработала
                removeUnit(u);
                soulRiverLeave(u); // «Река душ» (W82): существо покинуло поле (побег)
                floatText(p.x, p.y - 60, GAME_LOC.t(`card.${id}.name`), 0xd8c79d);
                let i = discard.indexOf(id);
                let src = "discard";
                if (i >= 0) { discard.splice(i, 1); hand.push(id); }
                else {
                    src = "deck";
                    i = deck.indexOf(id);
                    if (i >= 0) { deck.splice(i, 1); hand.push(id); }
                }
                markFlyFrom(id, side, src); // прилетит из сброса/колоды (анимации)
                sfx("chpoc");
                // W238 «Учитель времени»: побег в руку — возврат с поля
                if (i >= 0) heroReturnEnergy(side);
            };

            // ── Итог боя → награда (победа) / меню (поражение) ─────────────────
            // Драфт («Карта сокровищ») живёт по своим правилам: победа — выбор
            // ОДНОЙ карты из драфт-колоды в меню трофея, поражение — ничего;
            // оба исхода ведут назад в подземелье, карта сокровищ расходуется.
            A.finish = function finish(victory) {
                // W256: бой Арены (зритель) — свой итог (arenaWatch.js):
                // без трофеев, квестов и потери карты
                if (B.watch) { watchFinish(victory); return; }
                B.phase = "over";
                B.spellTarget = false;
                // бой завершён — снапшот продолжения не нужен (W140):
                // итог пишется в забег штатно (сейв ниже по коду)
                G.battleSave = null;
                // побег («Убежать») или поражение в бою из открытого мира:
                // 3с отряды мира не начинают с героем бой (просил юзер
                // волна 15 — чтобы успеть убежать без моментального
                // второго боя); в подземелье работает реванш как прежде.
                // (W46, юзер) флаг afterDefeat: мир при входе заякорит
                // 2с ненападения ЗАНОВО — путь через редактор колоды
                // (потеря карты + добор из коллекции) съедает эти 3с
                if (!victory && G.worldFrom) {
                    G.world.battleCool = performance.now() + 3000;
                    G.world.afterDefeat = true;
                }
                const draft = !!(G.draftBattle && G.draft);
                sfx(victory ? "lvlUp" : "die");
                fxEvent(victory ? "victory" : "defeat", { x: 960, y: 430 });
                refreshHud();
                const ov = new PIXI.Container();
                const dim = new PIXI.Graphics();
                dim.rect(-3000, -2000, 7920, 5080);
                dim.fill({ color: 0x000000, alpha: 0.6 });
                ov.addChild(dim);
                const panel = new PIXI.Sprite(uiTex("panel_allert.png"));
                panel.anchor.set(0.5);
                panel.scale.set(2.025);
                panel.position.set(960, 450);
                ov.addChild(panel);
                const txt = T(victory ? t("arena.victory") : t("arena.defeat"), 66,
                    victory ? 0xffe9b0 : 0xff8f6e, { stroke: { color: 0x1c1207, width: 10.5 } });
                txt.anchor.set(0.5);
                txt.position.set(960, 402);
                txt.eventMode = "none";
                ov.addChild(txt);
                if (draft && victory) {
                    const sub = T(t("draft.victorySub"), 30, 0xffe2a8,
                        { stroke: { color: 0x1c1207, width: 7 } });
                    sub.anchor.set(0.5, 0);
                    sub.position.set(960, 462);
                    sub.eventMode = "none";
                    ov.addChild(sub);
                }
                B.result = victory ? "win" : "lose";
                if (victory && !draft) {
                    // трофеи «1 из 3» берутся из колоды побеждённого (просил юзер)
                    G.rewardDeck = [...new Set(B.eDeckBase || [])].filter((id) => CARDS[id]);
                    // МИРОВОЙ босс (W136): награда НЕ «1 из 3», а фиксированная
                    // карта энкаунтера (rewardScene читает G.rewardFixed)
                    G.rewardFixed = (ENCOUNTERS[B.encId]
                        && ENCOUNTERS[B.encId].reward) || null;
                    // W284 (спека юзера): Таннар отдаёт СРАЗУ все шесть
                    // наградных карт (rewardAll — rewardScene кладёт их в
                    // коллекцию и показывает одним экраном)
                    G.rewardAll = !!(ENCOUNTERS[B.encId]
                        && ENCOUNTERS[B.encId].rewardAll);
                    // W287 (спека юзера): победа над Таннаром — после
                    // наградного экрана он рассказывает правду о близнецах
                    // (окно откроет GAME_QUESTS.onSceneEnter в Зале звезды;
                    // флаг переживает перезапуск на экране трофея)
                    if (B.encId === "tannar" && !G.tannarTruthDone)
                        G.tannarTruth = true;
                    // карта персонажа побеждённого — игроку (просил юзер):
                    // показывается в меню трофея рядом с картами
                    const enc2 = ENCOUNTERS[B.encId] || ENCOUNTERS.gob;
                    if (enc2.hero && G.captureHero && G.captureHero(enc2.hero))
                        G.wonHero = enc2.hero;
                    // сюжетная линия (просил юзер): победа в подземелье СВОЕЙ
                    // стихии выполняет активный квест — окно награды откроется
                    // после экрана выбора карты (на входе в подземелье).
                    // Победа над бродячим отрядом мира квестов не касается
                    if (globalThis.GAME_QUESTS)
                        globalThis.GAME_QUESTS.onBattleWin(G, {
                            boss: !!(G.activeEnemy && G.activeEnemy.boss),
                            wander: !!(G.activeEnemy && G.activeEnemy.wander),
                        });
                }
                if (draft && victory) {
                    // награда драфта — одна ЛЮБАЯ карта драфт-колоды на выбор
                    // (просил юзер): меню трофея покажет весь её состав
                    G.rewardDeck = [...new Set(G.draft.picks)].filter((id) => CARDS[id]);
                    G.rewardDraft = true;
                }
                if (!victory && !draft) {
                    // поражение — забег продолжается (просил юзер): случайная
                    // карта колоды теряется НАВСЕГДА (списывается и из
                    // коллекции — иначе редактор колоды вернул бы её даром).
                    // Списываем сразу: оверлей показывает потерю ещё до кнопки.
                    // Колода опустела — потеря нечему, забег кончается по-старому.
                    B.lossCard = G.loseCard ? G.loseCard() : null;
                    if (B.lossCard) {
                        const lossLbl = T(t("arena.lossCard"), 22, 0xf3e6c2,
                            { stroke: { color: 0x1c1207, width: 6 } });
                        lossLbl.anchor.set(1, 0.5);
                        lossLbl.position.set(906, 494);
                        lossLbl.eventMode = "none";
                        ov.addChild(lossLbl);
                        const face = new PIXI.Sprite(uiTex(`cards/${CARDS[B.lossCard].img}.png`));
                        face.anchor.set(0.5);
                        face.scale.set(0.3); // 230×338 → 69×101 — пояс панели
                        face.position.set(960, 494);
                        face.eventMode = "none";
                        ov.addChild(face);
                        const lossName = T(t("card." + B.lossCard + ".name"), 24, 0xffe2a8,
                            { stroke: { color: 0x1c1207, width: 6 } });
                        lossName.anchor.set(0, 0.5);
                        globalThis.GAME_UI.fit(lossName, 178, 8); // не наехало на край панели
                        lossName.position.set(1014, 494);
                        lossName.eventMode = "none";
                        ov.addChild(lossName);
                    }
                }
                // Куда ведёт кнопка поражения (просил юзер): колода после
                // потери карты может стать меньше минимума этажа — тогда
                // игрок запирается в редакторе колоды («deck»); если минимум
                // не набрать даже из коллекции — «newGame» (проигрыш)
                const afterLoss = (!victory && !draft && G.lossAftermath)
                    ? G.lossAftermath() : null;
                B.continueAction = () => {
                    if (draft) {
                        // карта сокровищ использована — объект уходит с этажа
                        if (G.dungeon && G.dungeon.objects[G.draft.objIdx])
                            G.dungeon.objects[G.draft.objIdx].taken = true;
                        G.draftBattle = false;
                        G.draft = null;
                        if (G.saveRun) G.saveRun();
                        if (victory) scenes.go("reward"); // выбор одной карты
                        else scenes.go("dungeon");
                        return;
                    }
                    if (victory) {
                        if (G.activeEnemy) {
                            // «Продолжить» со снапшотом боя (W140) входит
                            // напрямую в арену, и activeEnemy — КОПИЯ из сейва,
                            // не живой враг этажа: снятие копии оставляло врага
                            // на карте (баг смоука W185). Переводим стрелку на
                            // живого врага подземелья того же вида на том месте
                            const foe = G.activeEnemy;
                            if (!foe.wander && G.dungeon && Array.isArray(G.dungeon.enemies)) {
                                const live = G.dungeon.enemies.find((e) => e.alive
                                    && e.enc === foe.enc
                                    && Math.abs((e.x || 0) - (foe.x || 0)) < 1
                                    && Math.abs((e.y || 0) - (foe.y || 0)) < 1);
                                if (live) G.activeEnemy = live;
                            }
                            G.activeEnemy.alive = false;
                            // W299: убит последний враг подземелья (все этажи
                            // чисты) — в СЛУЧАЙНОЙ комнате появляется секретный
                            // герой (реестр GAME_DATA.SECRET_HEROES; один раз на
                            // подземелье за забег — отметка в этаже)
                            if (!G.activeEnemy.wander && G.dungeon
                                && Array.isArray(G.dungeon.enemies)
                                && globalThis.GAME_DUNGEON_GEN)
                                globalThis.GAME_DUNGEON_GEN.ensureSecret(G, G.dungeon);
                            // бродячий отряд открытого мира: побеждён —
                            // снят с карты навсегда (состояние — в сейве)
                            if (G.activeEnemy.wander && G.world.wander
                                && !G.activeEnemy.worldBoss)
                                G.world.wander[G.activeEnemy.wander].alive = false;
                            // W396: Шестиглавый — финальный босс: с карты
                            // уходит сразу (без прощания), квест закрыт;
                            // концовку покажет мир после трофея
                            if (G.activeEnemy.worldBoss
                                && G.activeEnemy.enc === globalThis.GAME_SIX.ENC)
                                globalThis.GAME_SIX.win(G);
                            // мировой босс (W136): побеждён — больше
                            // никогда не появляется (реестр в сейве мира)
                            else if (G.activeEnemy.worldBoss && G.world) {
                                G.world.bossKilled = G.world.bossKilled || {};
                                const enc = G.activeEnemy.enc;
                                G.world.bossKilled[enc] = true;
                                // W229 (юзер): дракон не умирает — после
                                // награды он благодарит героя и улетает за
                                // край. Оставляем его живым на карте до
                                // прощания (world.js maybeDragonFarewell),
                                // но без агро/новых боёв.
                                G.world.bossFarewell = enc;
                                const key = G.activeEnemy.wander
                                    || ("boss:" + enc);
                                const st = G.world.wander
                                    && G.world.wander[key];
                                if (st) {
                                    st.alive = true;
                                    st.peaceful = true;
                                    st.aggro = false;
                                    if (st.x === undefined && G.activeEnemy.x !== undefined)
                                        st.x = G.activeEnemy.x;
                                    if (st.y === undefined && G.activeEnemy.y !== undefined)
                                        st.y = G.activeEnemy.y;
                                }
                                // W229: финальная линия «Звезда» — квест
                                // начинает сама победа над драконом
                                if (globalThis.GAME_QUESTS)
                                    globalThis.GAME_QUESTS.startFinalQuest(G);
                            }
                            // дикий враг открытого мира (просил юзер W29):
                            // победа усиливает ВСЕХ одноимённых живых —
                            // +1 макс. жизнь и +1 случайная Редкая карта
                            // в ядро каждому (уровень вида — в сейве)
                            if (G.activeEnemy.wild && G.world.wander
                                && globalThis.GAME_DATA.ENCOUNTERS[G.activeEnemy.enc]) {
                                const kind = G.activeEnemy.enc;
                                const wElem =
                                    globalThis.GAME_DATA.ENCOUNTERS[kind].elem;
                                if (G.world.wildLevel)
                                    G.world.wildLevel[kind] =
                                        (G.world.wildLevel[kind] || 0) + 1;
                                for (const k of Object.keys(G.world.wander)) {
                                    const st = G.world.wander[k];
                                    if (!st.alive || st.enc !== kind) continue;
                                    st.hpBonus = (st.hpBonus || 0) + 1;
                                    if (st.deck) {
                                        const rc = globalThis.GAME_DATA
                                            .wildRareCard(wElem);
                                        if (rc) st.deck.push(rc);
                                    }
                                }
                            }
                            // охотничий монстр ратуши (побочный квест, W40):
                            // победа закрывает квест — +1 ресурс городу
                            if (G.activeEnemy.wander
                                && String(G.activeEnemy.wander).indexOf("wild:q") === 0
                                && globalThis.GAME_SIDEQ) {
                                globalThis.GAME_SIDEQ.onHuntWin(G, G.activeEnemy.wander);
                            }
                            if (G.activeEnemy.boss) {
                                G.dungeon.bossDead = true;
                                // W284: у финального «Пути звезды» награда —
                                // только шесть карт Таннара (rewardAll):
                                // лишних компасов и «Карты сокровищ» нет
                                const cvF = G.dungeon && G.dungeon.cave
                                    ? globalThis.GAME_DATA.CAVES[G.dungeon.cave] : null;
                                const finalCave = !!(cvF && cvF.final);
                                // W233 (юзер): Лучевой компас — только за
                                // победу над боссом на ПОСЛЕДНЕМ этаже
                                // подземелья (на промежуточных этажах не
                                // даётся; копятся с начала игры, трофей
                                // покажет +1)
                                if (!finalCave && cvF
                                    && G.dungeon.floor === cvF.maxFloor) {
                                    G.compass = (G.compass || 0) + 1;
                                    G.compassGain = (G.compassGain || 0) + 1;
                                }
                                // «Карта сокровищ» (просил юзер): только на
                                // последнем этаже данжа с боссом и только
                                // после победы над боссом — объект появляется
                                // на его клетке отдельным кодом (не из пула
                                // генерации этажа); 64 — клетка данжа
                                const cv = cvF;
                                // W402 (юзер): хозяин ДНА одноцветного
                                // подземелья после экрана трофея говорит с
                                // героем (quests.js, bossTalk)
                                if (!finalCave && cv && !cv.elems
                                    && G.dungeon.floor === cv.maxFloor)
                                    G.dungeon.bossTalk = true;
                                if (!finalCave && cv && cv.boss
                                    && G.dungeon.floor === cv.maxFloor
                                    && !G.dungeon.objects.some((o) => o.type === "map")) {
                                    G.dungeon.objects.push({
                                        type: "map",
                                        col: Math.round(G.activeEnemy.x / 64 - 0.5),
                                        row: Math.round(G.activeEnemy.y / 64 - 0.5),
                                        taken: false,
                                    });
                                }
                            }
                        }
                        if (G.saveRun) G.saveRun(); // враг побеждён — забег продолжается
                        scenes.go("reward");
                    } else if (afterLoss === "newGame") {
                        // минимум не набрать даже из коллекции — проигрыш:
                        // сейв снимается; новая игра с тем же стартовым героем
                        if (globalThis.GAME_META.clearRun) globalThis.GAME_META.clearRun();
                        G.resetRun(G.starterId, G.starterDeck);
                        scenes.go("menu");
                    } else {
                        // реванш (просил юзер): враг жив на месте, герой
                        // отступает на соседнюю клетку — бой не перезапускается
                        // сам, но касание врага начинает его заново
                        // 2с ненападения врагов данжа (W89, юзер): отступ
                        // вплотную к врагу (или к соседям в стае) — без
                        // паузы проигравшего тут же затягивало в новый
                        // бой, отойти не успевал. Путь через редактор
                        // колоды (потерянная карта добирается из
                        // коллекции) счётчик не тратит — он тикает
                        // только в сцене подземелья
                        if (G.dungeon) G.dungeon.peaceMs = 2000;
                        if (G.dungeon && G.activeEnemy && globalThis.GAME_DUNGEON.retreatCell)
                            G.dungeon.heroPos = globalThis.GAME_DUNGEON.retreatCell(G.activeEnemy);
                        G.activeEnemy = null;
                        if (G.saveRun) G.saveRun(); // забег жив: этаж и колода (−1 карта)
                        if (afterLoss === "deck") {
                            // колода ниже минимума (просил юзер): запереть
                            // игрока в редакторе колоды до сбора минимума
                            G.uiReturn = G.worldFrom ? "world" : "dungeon";
                            scenes.go("deck");
                        } else {
                            // бой из открытого мира — реванш возвращает в мир
                            // (герой в world.heroPos, живой отряд отодвинет
                            // его при входе в сцену); из данжа — в подземелье
                            scenes.go(G.worldFrom ? "world" : "dungeon");
                        }
                        G.worldFrom = false;
                    }
                };
                if (victory) {
                    // победа сама ведёт в меню трофея (в драфте — за картой
                    // награды); окошко висит на 0.3с меньше (просил юзер)
                    scheduler.after(1.1 / animK(), () => {
                        if (B && !B.stopped && B.phase === "over" && B.result === "win") B.continueAction();
                    });
                } else {
                    const btn = new PIXI.Sprite(uiTex("button_menu.png"));
                    btn.anchor.set(0.5);
                    btn.scale.set(1); // натуральный размер спрайта (просил юзер)
                    btn.position.set(960, 585);
                    btn.eventMode = "static";
                    ov.addChild(btn);
                    // подпись кнопки поражения: обычный реванш — «В подземелье»,
                    // запертый редактор колоды — «В колоду», проигрыш — «В меню»
                    const backKey = draft ? "arena.toDungeon"
                        : afterLoss === "newGame" ? "arena.toMenu"
                        : afterLoss === "deck" ? "arena.toDeck"
                        : (B.lossCard ? (G.worldFrom ? "arena.toWorld"
                            : "arena.toDungeon") : "arena.toMenu");
                    const bt = T(t(backKey), 45, 0xf3e6c2);
                    bt.anchor.set(0.5);
                    globalThis.GAME_UI.fit(bt, btn.texture.width * btn.scale.x * 0.8, 11); // не шире кнопки
                    bt.position.set(960, 585);
                    bt.eventMode = "none";
                    ov.addChild(bt);
                    btn.on("pointertap", () => { B.btnTaps = (B.btnTaps || 0) + 1; if (ctx.sfx) ctx.sfx(); B.continueAction(); });
                    B.resultBtn = btn;
                }
                root.addChild(ov);
            };
        }
    };
})();
