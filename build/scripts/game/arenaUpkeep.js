// СЦЕНА «АРЕНА»: ТИКИ ХОДА — upkeep: эффекты начала хода (постройки,
// алтари, «Тёмный алтарь»), элементальный круг, штормовик, пень обряда,
// росток и «Стена костров».
// Модуль только вешает функции/состояние на общий контекст A (см. arenaCore.js);
// внутри установщика — with (A), поэтому тела видят общие имена как раньше.
(function () {
    globalThis.GAME_ARENA.installUpkeep = function installUpkeep(A) {
        with (A) {

            // «Круг стихий» (wis102): в начале хода владельца разыгрывает
            // случайного Элементаля из руки в случайную пустую соседнюю
            // (верт/гориз) клетку без траты энергии. Карта уходит в сброс,
            // «Отмена призыва» врага ловит этот призыв, как обычный.
            A.elementalCircleTick = function elementalCircleTick(b) {
                if (!B.units.includes(b)) return;
                const side = b.side;
                const hand = side === "p" ? B.hand : B.eHand;
                const discard = side === "p" ? B.discard : B.eDiscard;
                const picks = [];
                for (let i = 0; i < hand.length; i++) {
                    const d = CARDS[hand[i]];
                    if (d && d.type === "unit" && d.subtype === "elemental"
                        && !costBanned(hand[i])) picks.push(i);
                }
                if (!picks.length) return;
                const near = [];
                for (const [dc, dr] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
                    const c = b.col + dc, r = b.row + dr;
                    if (c < 0 || c >= GRID || r < 0 || r >= GRID) continue;
                    if (!unitAt(c, r)) near.push([c, r]);
                }
                if (!near.length) return;
                const cardId = hand.splice(picks[(Math.random() * picks.length) | 0], 1)[0];
                const [col, row] = near[(Math.random() * near.length) | 0];
                const p = cellXY(col, row);
                if (counterTrapConsume(side === "p" ? "e" : "p", "counterSummon")) {
                noteDiscard(1, side, [cardId], "discard");
                    discard.push(cardId);
                    floatText(p.x, p.y - 60,
                        "✕ " + GAME_LOC.t(`card.${cardId}.name`), 0x8cd0ef);
                    return;
                }
                addUnit(side, cardId, col, row);
                noteDiscard(1, side, [cardId]);
                discard.push(cardId);
                floatText(p.x, p.y - 78, GAME_LOC.t(`card.${cardId}.name`), 0x8cd0ef);
                sfx("chpoc");
            };

            // «Рунный рез» (wis349, спека юзера): в начале хода владельца
            // разыгрывает СЛУЧАЙНУЮ Ловушку с его руки в случайную пустую
            // клетку поля боя без траты энергии (образец — «Круг стихий»/
            // «Водный маг»). Берутся только клеточные ловушки: руны (и
            // прочие castRandom/ambushRise) вешаются на существо/постройку —
            // им пустая клетка не подходит. Клетка — без существа/постройки
            // и без СВОЕЙ ловушки (как у авто-постановки waterMage/trapReplay).
            // Карта уходит в сброс, «Битва умов» противника ловит постановку
            // в armTrap, как обычную.
            A.runeSlashTick = function runeSlashTick(b) {
                if (!B.units.includes(b)) return;
                const side = b.side;
                const hand = side === "p" ? B.hand : B.eHand;
                const discard = side === "p" ? B.discard : B.eDiscard;
                const traps = side === "p" ? B.traps.p : B.traps.e;
                const picks = [];
                for (let i = 0; i < hand.length; i++) {
                    const d = CARDS[hand[i]];
                    if (d && d.type === "trap"
                        && d.trap.effect !== "castRandom"
                        && d.trap.effect !== "ambushRise"
                        && !costBanned(hand[i])) picks.push(i);
                }
                const free = [];
                for (let r = 0; r < GRID; r++) for (let c = 0; c < GRID; c++)
                    if (!unitAt(c, r)
                        && !traps.some((tr) => !tr.unit && tr.col === c && tr.row === r))
                        free.push([c, r]);
                if (!picks.length || !free.length) return;
                const cardId = hand.splice(picks[(Math.random() * picks.length) | 0], 1)[0];
                const [col, row] = free[(Math.random() * free.length) | 0];
                const p = cellXY(col, row);
                discard.push(cardId);
                noteDiscard(1, side, [cardId]);
                multiFury(cardId, side); // «Ярость природы» (как у «Выросших духов»)
                armTrap(side, cardId, col, row);
                floatText(p.x, p.y - 60, GAME_LOC.t(`card.${cardId}.name`), 0xb7d0ef);
                sfx("chpoc");
            };

            // «Весёлый штормовик» (wis110): в начале хода владельца играет
            // случайное заклинание из СЛУЧАЙНОЙ колоды (игрока или врага)
            // без траты энергии. Каст идёт от хозяина выбранной колоды —
            // «вражеская» половина эффекта может ударить по самому штормовику.
            // Колода без заклинаний не выбирается (эпик не должен молча
            // простаивать, если заклинания есть хотя бы у одной стороны).

            // «Пещера времени» (tim210, просил юзер): раз разрешённый тик —
            // случайный призыв со «Сдвигом» из руки владельца уходит в
            // случайную свободную клетку поля (гейт «Сдвига» в addUnit
            // поставит значок-счётчик; «Машина времени» владельца может
            // снизить его до 0 — тогда существо выйдет сразу). Руки без
            // призывов со «Сдвигом» или поле без свободных клеток — тик
            // сгорает. «Битва умов» противника ловит этот призыв, как
            // обычный (образец — «Круг стихий»). Тик зовётся ПОСЛЕ марша
            // (timeCavePulse): значок, поставленный в начале хода, не тает
            // от delayArrive этого же хода — «Сдвиг 1» означает «в начале
            // следующего хода», как у призыва рукой
            A.timeCaveTick = function timeCaveTick(b) {
                if (!b || !B.units.includes(b)) return;
                const side = b.side;
                const hand = side === "p" ? B.hand : B.eHand;
                const discard = side === "p" ? B.discard : B.eDiscard;
                const picks = [];
                for (let i = 0; i < hand.length; i++) {
                    const d = CARDS[hand[i]];
                    if (d && d.type === "unit" && d.delay
                        && !costBanned(hand[i])) picks.push(i);
                }
                const free = [];
                for (let r = 0; r < GRID; r++) for (let c = 0; c < GRID; c++)
                    if (!unitAt(c, r)) free.push([c, r]);
                if (!picks.length || !free.length) return;
                const cardId = hand.splice(picks[(Math.random() * picks.length) | 0], 1)[0];
                const [col, row] = free[(Math.random() * free.length) | 0];
                const p = cellXY(col, row);
                if (counterTrapConsume(side === "p" ? "e" : "p", "counterSummon")) {
                    noteDiscard(1, side, [cardId], "discard");
                    discard.push(cardId);
                    floatText(p.x, p.y - 60,
                        "✕ " + GAME_LOC.t(`card.${cardId}.name`), 0x8cd0ef);
                    return;
                }
                addUnit(side, cardId, col, row);
                noteDiscard(1, side, [cardId]);
                discard.push(cardId);
                floatText(p.x, p.y - 78,
                    "⏳ " + GAME_LOC.t(`card.${cardId}.name`), 0xc9a0ef);
                sfx("chpoc");
            };
            // Пульс пещер стороны: после марша (см. комментарий выше).
            // Несколько Пещер — несколько призывов (каждая тикает сама)
            A.timeCavePulse = function timeCavePulse(side) {
                for (const b of B.units.slice()) {
                    if (b.side !== side || !b.def.timeCave
                        || !B.units.includes(b)) continue;
                    timeCaveTick(b);
                }
            };

            // «Лаборатория» (tim224, просил юзер): активация кликом —
            // сторона берёт карту, постройка снимается с поля БЕЗ каскадов
            // смерти (это не гибель) и снова уходит в «Сдвиг 1» на своей
            // клетке (Машина времени может вернуть её ходом раньше).
            // Игрок — клик по постройке (onCellTap), ИИ — раз в свой ход
            A.labActivate = function labActivate(side, b) {
                if (!b || !B.units.includes(b)) return false;
                const col = b.col, row = b.row;
                const cardId = cardIdOf(b.def);
                if (side === "p") drawCards(1); else drawEnemy(1);
                removeUnit(b); // без каскадов — клетка свободна для значка
                A.delayPlace(side, cardId, col, row,
                    { left: A.effDelayVal(1, side) });
                const p = cellXY(col, row);
                floatText(p.x, p.y - 96, "+1 ✧", 0xffd98c);
                sfx("chpoc");
                refreshHud();
                return true;
            };

            // «Летучий остров» (hw270, W78 — спека юзера): активная постройка
            // — 1 раз в ход возвращает СВОЁ существо с поля боя в руку
            // (штатный bounceUnit — карта призыва в руку владельца, без
            // каскадов) и даёт 2 энергии. Игрок — клик по острову открывает
            // прицел islandPick, клик по своему существу активирует; ИИ —
            // раз в свой ход (случайное своё существо). Сброс islandUsed —
            // в начале upkeep
            A.islandActivate = function islandActivate(side, b, t) {
                if (!b || !B.units.includes(b) || b.islandUsed) return false;
                if (!t || !B.units.includes(t) || t.side !== side) return false;
                b.islandUsed = true;
                B.islandPick = false; // прицел игрока закрыт
                redrawHighlight();
                bounceUnit(t);
                if (side === "p") B.energy += 2; else B.eEnergy += 2;
                floatText(960, side === "p" ? 640 : 300, "+2⚡", 0xffd98c);
                sfx("chpoc");
                refreshHud();
                return true;
            };

            A.stormerTick = function stormerTick(u) {
                if (!u || !B.units.includes(u)) return false;
                const decks = ["p", "e"].filter((side) => {
                    const deck = side === "p" ? B.deck : B.eDeck;
                    return deck.some((id) => CARDS[id] && CARDS[id].type === "spell");
                });
                if (!decks.length) return false;
                const side = decks[(Math.random() * decks.length) | 0];
                const p = cellXY(u.col, u.row);
                floatText(p.x, p.y - 84,
                    GAME_LOC.t(`card.${cardIdOf(u.def)}.name`), 0xffd98c);
                // focus — «атакующий» для рунного выбора цели: годится только
                // существо ПРОТИВОПОЛОЖНОЙ кастующему стороны. Свою колоду
                // штормовик играет с автоцелью (иначе ударил бы себя).
                castRandomSpell(side, side !== u.side ? u : null);
                return true;
            };

            // «Грибница»: в начало хода владельца даёт 1 энергию и теряет 1 жизнь
            // (энергия начисляется даже если грибница от этого урона погибает).
            // «Походный костёр»: соседние с ним существа (обе стороны) получают
            // 1 жизнь, а сам костёр теряет 1 — лечит раньше, так что даже
            // погибая от собственного жара, он успевает согреть соседей.

            // «Грибница»: в начало хода владельца даёт 1 энергию и теряет 1 жизнь
            // (энергия начисляется даже если грибница от этого урона погибает).
            // «Походный костёр»: соседние с ним существа (обе стороны) получают
            // 1 жизнь, а сам костёр теряет 1 — лечит раньше, так что даже
            // погибая от собственного жара, он успевает согреть соседей.
            A.upkeep = async function upkeep(side) {
                // W303: «Техномагия» — в новый ход стороны первое заклинание
                // снова «первое» (флаг читает afterSpellPlayed в arenaCards)
                B.heroFlags.spellTurn = B.heroFlags.spellTurn
                    || { p: false, e: false };
                B.heroFlags.spellTurn[side] = false;
                // W345 «Клейтроник»: первое за ход существо снова «первое»
                B.heroFlags.summonBlastTurn = B.heroFlags.summonBlastTurn
                    || { p: false, e: false };
                B.heroFlags.summonBlastTurn[side] = false;
                // W347 «Счетовод» (costBan): запрет стороны истекает в
                // начале её следующего хода — до нового выбора числа
                if (!B.costBans) B.costBans = { p: null, e: null };
                if (B.costBans[side] !== null && B.costBans[side] !== undefined) {
                    B.costBans[side] = null;
                    if (A.refreshCostBanHud) A.refreshCostBanHud();
                }
                B.costBanPick = false;
                // W381 «Чёрная магия» (decBlack): в начале своего хода
                // противник теряет 1 жизнь
                // (раньше — стартовая карта-заклинание Тлена в руку)
                heroDarkMagicDrain(side);
                // «Акралон» (мировой босс, W136 — спека юзера): в начале
                // КАЖДОГО своего хода случайно выбирается одна из стихий
                // его способности — карты этой стихии (включая мультицветные
                // с ней) стоят на 1 энергию дешевле до конца хода. Roll
                // ДО тиков построек (карта стихии может разыграться дешевле
                // в тот же ход); скидку читает effCost по метке {turn, elem} —
                // прошлый ход сам перестаёт действовать, когда turnNo сдвинулся
                const hdA = heroDefOf(side);
                if (hdA && hdA.ability === "turnElemDiscount") {
                    const pick = hdA.elems[(Math.random() * hdA.elems.length) | 0];
                    B.elemDisc = B.elemDisc || {};
                    B.elemDisc[side] = { turn: B.turnNo, elem: pick };
                    heroAbilUse(side, "turnElemDiscount"); // W124: счётчик в лог
                    floatText(960, side === "p" ? 660 : 340,
                        GAME_LOC.t("arena.elemDisc",
                            { elem: GAME_LOC.t("elem." + pick) }), 0x9fd489);
                    sfx("chpoc");
                }
                // W238 «Учитель силы» (emptyFieldSummon): в начале хода
                // нет своих существ на поле — случайное существо из колоды
                // в случайную пустую клетку около своей базы (W355; первым —
                // «начало хода»)
                heroEmptyFieldSummon(side);
                if (A.paceSync()) await waitPace(); // W381: тики-паузы призыва
                // W299 «Спектр» (crowdDrain; порог 3 — правка W307, было 4):
                // у противника на поле больше 3 существ и построек — он теряет
                // 1 жизнь, владелец получает 1 за каждое превышение. Сразу
                // после «начала хода» героя
                heroCrowdDrain(side);
                // W310 «Мицелий» (effectHarvest; СЕКРЕТНЫЙ герой «Рощи
                // Роста»): за каждый РАЗНЫЙ эффект на существах/постройках
                // противника случайное СВОЁ существо получает +1⚔ либо +1♥
                // — сразу после «начала хода» героя
                heroEffectHarvest(side);
                // W323 «Непобеждённый» (startTurnProtect; СЕКРЕТНЫЙ герой
                // «Залов Чести»): случайное СВОЁ существо получает
                // «Защиту 1» (уже имеющаяся «Защита» растёт на 1) — сразу
                // после «начала хода» героя
                heroStartTurnProtect(side);
                // W327 «Поджигатель» (burnReturn; СЕКРЕТНЫЙ герой подземелья
                // Силы): одна случайная сожжённая в этом бою карта
                // возвращается в колоду — сразу после «начала хода» героя
                heroBurnReturn(side);
                // W374 «Шестиглавый» (baseSwapLow; легендарный шестицветный
                // герой; W376 — правка юзера): ОДИН раз за игру, в начале
                // своего хода, если у ЕГО базы 15 жизней или меньше и на
                // поле боя есть его существо — случайное своё существо
                // гибнет, затем базы меняются текущими жизнями с
                // противником (максимум жизней не меняется)
                heroSwapBaseLives(side);
                // W347 «Счетовод» (costBan; СЕКРЕТНЫЙ герой подземелья
                // Мудрости): в начале своего хода выбрать число 0..9 —
                // карты этой стоимости нельзя разыгрывать до начала своего
                // следующего хода (обе стороны, включая полуход противника)
                heroCostBan(side);
                // «Переговоры» (hon192): в начале хода владельца ловушка
                // снимает ВСЕ руки обеих сторон и ВСЮ энергию (до тиков
                // построек — «начало вашего хода», спека юзера)
                parleyTick(side);
                // «Медитация» (hw268, W78): в начале СЛЕДУЮЩЕГО хода владельца
                // тот получает 3⚡ (заклинание положило в nextTurnEnergy) —
                // как у «Грибницы», до тиков построек. Энергия начисляется
                // даже если «Переговоры» уже обнулили её
                const mn = B.nextTurnEnergy ? B.nextTurnEnergy[side] : 0;
                if (mn > 0) {
                    B.nextTurnEnergy[side] = 0;
                    if (side === "p") B.energy += mn; else B.eEnergy += mn;
                    floatText(960, side === "p" ? 700 : 380, `+${mn}⚡`, 0xffd98c);
                    punch(root.hud);
                    sfx("chpoc");
                }
                // «Летучий остров» (hw270, W78): счётчик «1 раз в ход» —
                // в начале хода владельца остров снова может активироваться
                for (const b of B.units) {
                    if (b.side === side && b.def.islandAct) b.islandUsed = false;
                }
                // «Некро-наросты» (nec288, W84 — спека юзера): носители метки
                // тикают в начале хода ПРОТИВНИКА ВЛАДЕЛЬЦА (necroGrowSide —
                // сторона вешавшего; ПОПРАВКА ЮЗЕРА: «противника» — против
                // владельца, НЕ от носителя — у «Призрачных спор» прописано
                // «собственной базе», там другая ситуация): каждый нарост —
                // 1 урон случайному существу/постройке ПРОТИВНИКА ВЛАДЕЛЬЦА
                // по соседству (верт/гориз). Нарост на вражеском объекте —
                // саботаж: оно бьёт СВОИХ соседей. Штатный урон: режется
                // «Защитой»/куполом, задваивается «Некрозом», у смертельной
                // цели — каскады смерти
                // W381: тики наростов по разным целям — с паузой 0.2с (серия
                // встаёт вперёд очереди: upkeep ещё синхронный, ждёт waitPace)
                {
                    const grows = B.units.slice().filter((g) => (g.necroGrow > 0)
                        && (g.necroGrowSide || g.side) !== side);
                    let gi = 0, g = null, left = 0;
                    A.paceSeries(() => {
                        for (;;) {
                            if (left <= 0) {
                                if (gi >= grows.length) return null;
                                g = grows[gi++];
                                if (!B.units.includes(g)) continue;
                                left = g.necroGrow | 0;
                            }
                            const alive = B.units.filter((o) => o.side === side
                                && Math.abs(o.col - g.col)
                                + Math.abs(o.row - g.row) === 1);
                            if (!alive.length) { left = 0; continue; }
                            const o = alive[(Math.random() * alive.length) | 0];
                            left -= 1;
                            return { key: o, run: () => {
                                if (!B.units.includes(o) || !B.units.includes(g))
                                    return;
                                damageUnit(o, 1, g, "dam");
                            } };
                        }
                    });
                }
                refreshHud();
                for (const b of B.units.slice()) {
                    if (b.side !== side || b.def.type !== "building") continue;
                    if (b.def.mycelium) {
                        if (side === "p") B.energy += 1; else B.eEnergy += 1;
                        sfx("chpoc");
                        const p = cellXY(b.col, b.row);
                        floatText(p.x, p.y - 60, "+1⚡", 0xffd98c);
                        damageUnit(b, 1, null, "dam");
                    }
                    if (b.def.campfire) {
                        // «Походный костёр»: лечит соседей-существ (W73: под
                        // «Лесным оплотом» и постройки — effCreature)
                        for (const v of B.units.slice()) {
                            if (!effCreature(v)) continue;
                            if (Math.abs(v.col - b.col) + Math.abs(v.row - b.row) !== 1) continue;
                            healUnit(v, 1);
                        }
                        damageUnit(b, 1, null, "dam");
                    }
                    if (b.def.sprout && b.hp >= 3) {
                        // «Росток» (grw6): в начале хода владельца при 3+ жизнях
                        // возвращается в руку, а соседнее СВОЁ существо получает
                        // +3 жизни (нет своего — лечить некого, возврат всё равно
                        // происходит); «Пастух росянок» — лечение срабатывает
                        // на раз больше (возврат в руку — один)
                        const id = cardIdOf(b.def);
                        if (side === "p") B.hand.push(id); else B.eHand.push(id);
                        const heals = 1 + (b.def.plant ? plantEcho(b.side) : 0);
                        for (let t = 0; t < heals; t++) {
                            // соседнее СВОЁ существо (W73: под «Лесным
                            // оплотом» и постройка — effCreature)
                            const near = B.units.filter((v) => v.side === b.side
                                && effCreature(v)
                                && Math.abs(v.col - b.col) + Math.abs(v.row - b.row) === 1);
                            if (near.length) healUnit(near[(Math.random() * near.length) | 0], 3);
                        }
                        const p = cellXY(b.col, b.row);
                        floatText(p.x, p.y - 72, GAME_LOC.t("card.grw6.name"), 0x9fd489);
                        sfx("chpoc");
                        removeUnit(b); // ушёл в руку — не смерть, каскадов нет
                    }
                    // «Меч в алтаре» (wis104): в начале хода владельца +1♥
                    if (b.def.altarSword) healUnit(b, 1);
                    // «Башня звездочёта» (wis105): сначала добор, затем −1♥
                    // (погибая от износа, башня всё равно даёт карту)
                    if (b.def.starTower) {
                        if (side === "p") drawCards(1); else drawEnemy(1);
                        const p = cellXY(b.col, b.row);
                        floatText(p.x, p.y - 66, `+1 ${GAME_LOC.t("card.wis105.name")}`, 0xffd98c);
                        // (звук взятия карты дал drawCards — W34)
                        damageUnit(b, 1, null, "dam");
                    }
                    if (b.def.elementalCircle) elementalCircleTick(b);
                    if (b.def.runeSlash) runeSlashTick(b); // «Рунный рез» (wis349)
                    // «Тёмный алтарь» (dec128): в начале хода владельца
                    // случайное существо противника теряет 1 жизнь — снятие
                    // жизни напрямую (не входящий урон, как у «Песчаного
                    // духа»); на 0♥ жертва погибает. Алтарь с 2♥ мог погибнуть
                    // от самоповреждения построек выше — тогда не тикает
                    if (b.def.darkAltar && B.units.includes(b)) {
                        // «Тёмный алтарь»: случайное существо противника
                        // (W73: под «Лесным оплотом» и постройка противника
                        // — жертва)
                        const foes = B.units.filter((v) => v.side !== side
                            && effCreature(v));
                        if (foes.length) {
                            const victim = foes[(Math.random() * foes.length) | 0];
                            victim.hp -= 1;
                            recalcAuras();
                            const hn = victim.node.getChildByName("hp");
                            if (hn) hn.text = String(Math.max(0, victim.hp));
                            const vp = cellXY(victim.col, victim.row);
                            floatText(vp.x, vp.y - 60, "−1♥", 0xef9f8c);
                            punch(victim.node);
                            fxEvent("debuff", { x: vp.x, y: vp.y - 10, scale: 0.8 });
                            sfx("chpoc");
                            if (victim.hp <= 0) killUnit(victim, null);
                        }
                    }
                    // «Дурное варево» (dec139): в начале хода владельца
                    // сбрасывает одну карту с руки и получает +1 жизнь.
                    // Сброс — авто, наименее ценная карта (aiCardPower):
                    // панель выбора в начале хода заморозила бы анимации боя.
                    // Пустая рука — эффекта нет (нечем платить). Сброс идёт
                    // через noteDiscard — варево бьёт им же базу врага,
                    // артефакты его запоминают (спека: «любая карта»)
                    if (b.def.evilBrew && B.units.includes(b)) {
                        const hand = side === "p" ? B.hand : B.eHand;
                        const discard = side === "p" ? B.discard : B.eDiscard;
                        const scorch = B.scorch[side];
                        if (hand.length) {
                            let wi = 0, ws = Infinity;
                            for (let i = 0; i < hand.length; i++) {
                                const pv = aiCardPower(CARDS[hand[i]], side);
                                if (pv < ws) { ws = pv; wi = i; }
                            }
                            const id = hand.splice(wi, 1)[0];
                            const bp = cellXY(b.col, b.row);
                            if (scorch && scorch.has(id)) {
                                scorch.delete(id); // сгорела — сбросом не считается
                                noteBurned(side, id); // W327 «Поджигатель»: журнал
                                floatText(bp.x, bp.y - 66,
                                    `🔥 ${GAME_LOC.t("burn.gone")}`, 0xff8f6e);
                            } else {
                                discard.push(id);
                                noteDiscard(1, side, [id], "discard");
                                floatText(bp.x, bp.y - 66,
                                    "⤓ " + GAME_LOC.t(`card.${id}.name`), 0xc9b98c);
                            }
                            if (B.units.includes(b)) healUnit(b, 1);
                            if (side === "p") layoutHand();
                        }
                    }
                    // «Поле костей» (dec141): в начале хода владельца призывает
                    // Скелета 1/2 (служебная карта skel) в пустую клетку перед
                    // постройкой — на 1 клетку ближе к базе противника; клетка
                    // занята или край поля — тик сгорает
                    if (b.def.boneField && B.units.includes(b)) {
                        const r = b.row + (side === "p" ? -1 : 1);
                        if (r >= 0 && r < GRID && !unitAt(b.col, r)) {
                            addUnit(side, "skel", b.col, r, { token: true });
                            const p = cellXY(b.col, r);
                            floatText(p.x, p.y - 60, "+1", 0x9fd489);
                            sfx("aqua");
                        }
                    }
                    // «Требушет империи» (hon178): в начале хода владельца
                    // база противника получает 2 урона (def.trebuchet).
                    // База — вне поля, «Защитой» и прочими реакциями
                    // юнитов не режется.
                    if (b.def.trebuchet && B.units.includes(b)) {
                        damageBase(side === "p" ? "e" : "p", b.def.trebuchet,
                            side === "p"
                                ? { x: 960, y: 60, fill: 0xff8f6e }
                                : { x: 960, y: 840, fill: 0xff5f4e },
                            b);
                        sfx("chpoc");
                    }
                }
                // W381: шаги серий тиков (наросты, разметка построек) доиграли
                if (A.paceSync()) await waitPace();
                // «Весёлый штормовик» (wis110): в начале хода владельца —
                // случайное заклинание из случайной колоды, без энергии.
                for (const u of B.units.slice()) {
                    if (u.side !== side || !u.def.stormer
                        || !B.units.includes(u)) continue;
                    staffRelicAct(u, () => stormerTick(u));
                    if (A.paceSync()) await waitPace();
                }
                // «Торговец» (hon183): добор + сброс по выбору; способность
                // существа Чести — герой-релей может разрешить её дважды
                // (две очереди панели сброса у игрока, два сброса у ИИ)
                for (const u of B.units.slice()) {
                    if (u.side !== side || !u.def.tradeDraw
                        || !B.units.includes(u)) continue;
                    staffRelicAct(u, () => honorRelayAct(u, () => tradeDrawTick(u)));
                }
                // «Песчаный дух» (wis109): в начале хода владельца теряет
                // 1 урон и 1 жизнь. Урон — постоянная убыль (atkPenalty),
                // жизнь снимается напрямую (не «входящий урон»: защита и
                // прочие реакции на удар не срабатывают). На 0♥ погибает.
                for (const u of B.units.slice()) {
                    if (u.side !== side || !u.def.sandDecay || !B.units.includes(u)) continue;
                    staffRelicAct(u, () => {
                        u.atkPenalty = (u.atkPenalty || 0) - 1;
                        u.hp -= 1;
                        recalcAuras();
                        const an = u.node.getChildByName("atk");
                        if (an) an.text = String(u.curAtk);
                        const hn = u.node.getChildByName("hp");
                        if (hn) hn.text = String(Math.max(0, u.hp));
                        const p = cellXY(u.col, u.row);
                        floatText(p.x, p.y - 60, "−1⚔ −1♥", 0xef9f8c);
                        punch(u.node);
                        sfx("chpoc");
                        // убыль — способность Элементаля: «Сонм духов» (wisSpirits)
                        // за первое её срабатывание в бою даёт владельцу карту
                        // (даже если Дух погибает от этой же убыли)
                        heroElementalDraw(u);
                        return true;
                    });
                    if (u.hp <= 0) killUnit(u, null);
                }
                // «Полевой медик» (hon195): в начале хода владельца случайно
                // выбирается ОДИН объект из «все его существа + база» (база
                // наравне с каждым существом, спека юзера) и получает +2
                // жизни (даже сверх максимума). Способность существа Чести —
                // герой-релей («Отряд соседа») может разрешить её дважды
                for (const u of B.units.slice()) {
                    if (u.side !== side || !u.def.medicHeal
                        || !B.units.includes(u)) continue;
                    staffRelicAct(u, () => honorRelayAct(u, () => medicHealTick(u)));
                }
                // «Короеды» (grw330, спека юзера): в начале хода владельца,
                // если у противника есть постройка, случайная постройка
                // противника получает «Яд 1». Яд на постройке тикает в начале
                // хода ЕЁ владельца — до марша, как у существ (poisonTick);
                // при срабатывании мощность растёт на 1 (общее правило «Яда»)
                for (const u of B.units.slice()) {
                    if (u.side !== side || !u.def.barkBeetle
                        || !B.units.includes(u)) continue;
                    const blds = B.units.filter((v) => v.side !== side
                        && v.def.type === "building" && B.units.includes(v));
                    if (!blds.length) continue;
                    addPoison(blds[(Math.random() * blds.length) | 0], 1);
                    sfx("chpoc");
                }
                // W381: шаги серий тиков доиграли
                if (A.paceSync()) await waitPace();
                refreshHud();
            };

            // «Полевой медик» (hon195): раз разрешённого тика. false —
            // разыгрывать нечего (пусто даже с базой — не бывает: база жива,
            // пока бой идёт). Хил юнита — healUnit, базы — healBase
            // (гейт «Претендента на трон» внутри)
            A.medicHealTick = function medicHealTick(u) {
                if (!u || !B.units.includes(u)) return false;
                const side = u.side;
                const heal = u.def.medicHeal || 2;
                // пул «все его существа + база» (W73: под «Лесным оплотом»
                // постройки тоже в пуле)
                const pool = B.units.filter((v) => v.side === side
                    && effCreature(v));
                const pick = (Math.random() * (pool.length + 1)) | 0; // база — последний билет
                if (pick >= pool.length) {
                    healBase(side, heal);
                } else {
                    healUnit(pool[pick], heal);
                }
                return true;
            };

            // «Пень обряда» (grw11), начало хода ИИ: подсматривает верхнюю карту
            // чужой или своей колоды — сильную карту игрока (цена 4+ или
            // эпическая) сбрасывает, свою слабую (цена ≤ 1 и мелкое существо)
            // тоже; иную карту оставляет наверху, как было

            // «Пень обряда» (grw11), начало хода ИИ: подсматривает верхнюю карту
            // чужой или своей колоды — сильную карту игрока (цена 4+ или
            // эпическая) сбрасывает, свою слабую (цена ≤ 1 и мелкое существо)
            // тоже; иную карту оставляет наверху, как было
            // «Торговец» (hon183, просил юзер): в начале хода владельца
            // берёт карту, затем владелец сбрасывает карту с руки по своему
            // выбору. ИГРОК выбирает в панели (откроется после марша —
            // playerTurnStart; панель заморозила бы марш), ИИ сбрасывает
            // наименее ценную (aiCardPower, как «Дурное варево»). Колода и
            // сброс пусты — добора нет, способность не разрешилась.
            A.tradeDrawTick = function tradeDrawTick(u) {
                if (!u || !B.units.includes(u)) return false;
                const side = u.side;
                if (side === "p") {
                    if (!B.deck.length && !B.discard.length) return false;
                    drawCards(1);
                } else {
                    // W245: подкрепления больше нет — как у игрока
                    if (!B.eDeck.length && !B.eDiscard.length) return false;
                    drawEnemy(1);
                }
                const p = cellXY(u.col, u.row);
                floatText(p.x, p.y - 84, "+1", 0x9fd489);
                sfx("chpoc");
                const hand = side === "p" ? B.hand : B.eHand;
                if (hand.length) {
                    if (side === "p") {
                        B.pendingDiscard = (B.pendingDiscard || 0) + 1; // выбор после марша
                    } else {
                        let wi = 0, ws = Infinity;
                        for (let i = 0; i < hand.length; i++) {
                            const pv = aiCardPower(CARDS[hand[i]]);
                            if (pv < ws) { ws = pv; wi = i; }
                        }
                        const id = hand.splice(wi, 1)[0];
                        if (B.scorch.e.has(id)) {
                            B.scorch.e.delete(id);
                            noteBurned("e", id); // W327 «Поджигатель»: журнал
                        }
                        else { B.eDiscard.push(id); noteDiscard(1, "e", [id]); }
                        floatText(960, 300, "⤓ " + GAME_LOC.t(`card.${id}.name`), 0xc9b98c);
                    }
                }
                return true;
            };
            A.riteStumpTick = function riteStumpTick(side) {
                const stump = B.units.find((b) => b.side === side
                    && b.def.type === "building" && b.def.riteStump);
                if (!stump) return;
                const foeDeck = side === "p" ? B.eDeck : B.deck;
                const foeDisc = side === "p" ? B.eDiscard : B.discard;
                const ownDeck = side === "p" ? B.deck : B.eDeck;
                const ownDisc = side === "p" ? B.discard : B.eDiscard;
                if (foeDeck.length || ownDeck.length)
                    deckLooked(side); // «Ученик эльфов»: пень подсмотрел карты
                const fp = cellXY(stump.col, stump.row);
                const fDef = foeDeck.length ? CARDS[foeDeck[foeDeck.length - 1]] : null;
                // W144: пороги стали ключами panelStumpFoeCost/panelStumpOwnCost
                if (fDef && (fDef.cost >= AI_W.panelStumpFoeCost
                    || fDef.rarity === "epic")) {
                    const id = foeDeck.pop();
                    foeDisc.push(id);
                    floatText(fp.x, fp.y - 66, GAME_LOC.t(`card.${id}.name`), 0xffd98c);
                    sfx("chpoc");
                    return;
                }
                const oDef = ownDeck.length ? CARDS[ownDeck[ownDeck.length - 1]] : null;
                if (oDef && oDef.cost <= AI_W.panelStumpOwnCost
                    && (oDef.type !== "unit" || oDef.atk + oDef.hp <= 3)) {
                    const id = ownDeck.pop();
                    ownDisc.push(id);
                    floatText(fp.x, fp.y - 66, GAME_LOC.t(`card.${id}.name`), 0xffd98c);
                    sfx("chpoc");
                }
            };

            // «Росток» (grw6), конец хода владельца: постройка получает +1 жизнь
            // (вызывается там же, где тик «Стены костров» этой стороны)

            // «Росток» (grw6), конец хода владельца: постройка получает +1 жизнь
            // (вызывается там же, где тик «Стены костров» этой стороны)
            A.sproutTick = function sproutTick(side) {
                for (const b of B.units.slice()) {
                    if (b.side !== side || !b.def.sprout || !B.units.includes(b)) continue;
                    const k = 1 + (b.def.plant ? plantEcho(b.side) : 0);
                    b.hp += k;
                    const hn = b.node.getChildByName("hp");
                    if (hn) hn.text = String(b.hp);
                    const p = cellXY(b.col, b.row);
                    floatText(p.x, p.y - 60, `+${k}♥`, 0x9fd489);
                    punch(b.node);
                    sfx("chpoc");
                }
            };

            // «Аура света» (hon199, W369 — правка юзера), конец хода
            // владельца: каждое его существо со световой меткой наносит
            // соседним (верт/гориз) СУЩЕСТВАМ противника 2 урона штатным
            // damageUnit (защита/купол/реакции работают, на 0♥ жертва
            // погибает; убийцы-существа нет — это не атака). Тик зовётся там
            // же, где «Стена костров»/«Росток» конца хода стороны
            A.auraLightTick = function auraLightTick(side) {
                // W381: тики по разным целям — с паузой 0.2с
                const bearers = B.units.slice().filter((u) =>
                    u.side === side && u.lightAura);
                let bi = 0, list = [], idx = 0;
                A.paceSeries(() => {
                    for (;;) {
                        if (idx >= list.length) {
                            if (bi >= bearers.length) return null;
                            const u = bearers[bi++];
                            if (!B.units.includes(u)) continue;
                            // бьёт соседних СУЩЕСТВ противника (W73: под
                            // «Лесным оплотом» и постройки — effCreature)
                            list = B.units.filter((v) => v.side !== side
                                && effCreature(v)
                                && Math.abs(v.col - u.col)
                                    + Math.abs(v.row - u.row) === 1);
                            idx = 0;
                            continue;
                        }
                        const v = list[idx++];
                        if (!B.units.includes(v)) continue;
                        return { key: v, run: () => {
                            if (!B.units.includes(v)) return;
                            damageUnit(v, 2, null, "dam");
                            recalcAuras();
                        } };
                    }
                }, { ctx: { hint: A.fxHint, spell: A.spellCasting,
                    castSide: A.castSide }, finish: () => {
                    refreshHud();
                    checkEnd();
                } });
            };

            // «Возврат N» (tim215/218/219/220, просил юзер): в начале хода
            // владельца счётчики Возврата его существ тают на 1; на нуле
            // существо возвращается в руку (штатный bounceUnit — без каскадов
            // смерти, карта из любой зоны). «Подгорное царство» (tim216):
            // тик Возврата карты владельца вместо этого бьёт постройку на
            // 1 жизнь — счётчик НЕ уменьшается (спека: «когда уменьшается
            // "Возврат" вашей карты, вместо этого эта постройка теряет 1
            // жизнь»); несколько царств — бьёт первое живое (как «Дома на
            // деревьях»). Зовётся из playerTurnStart/aiPlay.enemyTurn ДО
            // delayArrive: освободившаяся клетка может принять значок «Сдвига»
            A.returnTick = function returnTick(side) {
                for (const u of B.units.slice()) {
                    if (u.side !== side || !u.ret || !B.units.includes(u)) continue;
                    // «Маг времени» (wt280, W81 — спека юзера; поправка W82):
                    // пока он на поле боя, счётчики «Возврата» НЕ уменьшаются
                    // у всех существ владельца, КРОМЕ СВОЕГО счётчика Мага —
                    // его тик проходит честно (u.def.retLock — сам Маг).
                    // «Подгорное царство» тоже не бьётся: его удар случается
                    // «когда уменьшается», а у замороженных уменьшения нет
                    if (!u.def.retLock
                        && B.units.some((b) => b.side === side && b.def.retLock
                            && B.units.includes(b))) {
                        const lp = cellXY(u.col, u.row);
                        floatText(lp.x, lp.y - 84,
                            "⏱ " + GAME_LOC.t("status.return.name"), 0xc9a0ef);
                        continue;
                    }
                    const shield = B.units.find((b) => b.side === side
                        && b.def.retShield && B.units.includes(b));
                    if (shield) {
                        const up = cellXY(u.col, u.row);
                        floatText(up.x, up.y - 66,
                            "⏱ " + GAME_LOC.t("status.return.name"), 0xc9a0ef);
                        const bp = cellXY(shield.col, shield.row);
                        floatText(bp.x, bp.y - 60, "−1♥", 0xef9f8c);
                        punch(shield.node);
                        damageUnit(shield, 1, null, "dam");
                        if (B.stopped || B.phase === "over") return;
                        continue;
                    }
                    u.ret -= 1;
                    if (u.ret > 0) {
                        returnMarkDraw(u);
                        continue;
                    }
                    // «Большой бум» (tim235, просил юзер): «Возврат» постройки
                    // срабатывает как взрыв — она умирает и наносит урон,
                    // равный своим ТЕКУЩИМ жизням, всем соседним (верт/гориз)
                    // вражеским существам, вражеским постройкам и базе
                    // противника («Дома на деревьях» перехватывают удар по
                    // базе, как всегда)
                    if (u.def.boomRet) {
                        const pw = Math.max(1, u.hp); // жизни на момент взрыва
                        const bc = u.col, br = u.row;
                        // «Ремонт» (tim239) перехватил смерть — умирания не
                        // было, взрыв не делается (killUnit вернул false)
                        if (!killUnit(u, null)) continue;
                        const bp = cellXY(bc, br);
                        floatText(bp.x, bp.y - 96, "💥", 0xffa45e);
                        const op = side === "p" ? "e" : "p";
                        // соседи и база — серия тиков с паузой 0.2с (W381)
                        const list = B.units.slice().filter((v) =>
                            v.side !== side
                            && Math.abs(v.col - bc) + Math.abs(v.row - br) === 1);
                        let idx = 0, baseDone = false;
                        A.paceSeries(() => {
                            for (;;) {
                                if (idx < list.length) {
                                    const v = list[idx++];
                                    if (!B.units.includes(v)) continue;
                                    return { key: v, run: () => {
                                        if (!B.units.includes(v)) return;
                                        // W284: взрыв — урон источника-
                                        // постройки (Таннар усиливает его
                                        // счётчиком стихии Времени)
                                        A.withDmgSrc({ side, def: u.def }, () =>
                                            damageUnit(v, pw, null, "rocket"));
                                    } };
                                }
                                if (!baseDone) {
                                    baseDone = true;
                                    return { key: "base:" + op, run: () => {
                                        if (!B || B.stopped
                                            || B.phase === "over") return;
                                        damageBase(op, pw,
                                            { x: 960, y: op === "p" ? 840 : 240,
                                                fill: 0xffa45e }, u);
                                    } };
                                }
                                return null;
                            }
                        }, { ctx: { spell: A.spellCasting,
                            castSide: A.castSide }, finish: () => {
                            refreshHud();
                            sfx("chpoc");
                            checkEnd();
                        } });
                        if (B.stopped || B.phase === "over") return;
                        continue;
                    }
                    const p = cellXY(u.col, u.row);
                    if (u.node && !u.node.destroyed) {
                        const mk = u.node.getChildByName("returnMark");
                        if (mk) mk.destroy({ children: true });
                    }
                    bounceUnit(u); // карта — в руку владельца, каскадов нет
                    floatText(p.x, p.y - 96,
                        "↩ " + GAME_LOC.t("status.return.name"), 0xc9a0ef);
                    sfx("chpoc");
                }
            };

            // «Учитель силы» (W238, спека юзера): в начале хода владельца,
            // если у него НЕТ существ на поле (постройки — не существа),
            // из его КОЛОДЫ призывается случайное СУЩЕСТВО в случайную
            // пустую клетку ОКОЛО ЕГО БАЗЫ (W355, юзер: было — любая клетка
            // поля 5×5; стало — ближние к базе два ряда, nearBaseRows,
            // общее правило «около базы» W107, как у «Устранения аварии»).
            // Штатный addUnit: портал явления, ловушки клетки, «Отмена
            // призыва»; карта изымается из колоды (не жетон). Существ в
            // колоде нет или клетки заняты — ничего
            A.heroEmptyFieldSummon = function heroEmptyFieldSummon(side) {
                if (!B || B.stopped || B.phase === "over") return false;
                const hd = heroDefOf(side);
                if (!hd || hd.ability !== "emptyFieldSummon") return false;
                if (B.units.some((u) => u.side === side && u.def.type === "unit"))
                    return false;
                const deck = side === "p" ? B.deck : B.eDeck;
                const units = deck.filter((id) => CARDS[id] && CARDS[id].type === "unit");
                if (!units.length) return false;
                const cells = [];
                for (const r of nearBaseRows(side))
                    for (let c = 0; c < GRID; c++)
                        if (!unitAt(c, r)) cells.push([c, r]);
                if (!cells.length) return false;
                const id = units[(Math.random() * units.length) | 0];
                deck.splice(deck.indexOf(id), 1);
                const [c, r] = cells[(Math.random() * cells.length) | 0];
                heroAbilUse(side, "emptyFieldSummon");
                addUnit(side, id, c, r);
                const p = cellXY(c, r);
                floatText(p.x, p.y - 66, "⇑ " + GAME_LOC.t(`card.${id}.name`), 0xef9f8c);
                sfx("chpoc");
                refreshHud();
                return true;
            };

            // «Спектр» (W299, спека юзера; СЕКРЕТНЫЙ герой «Земель мёртвых»):
            // crowdDrain — в начале хода владельца, если у ПРОТИВНИКА
            // суммарно больше 3 существ и построек (токены и постройки
            // считаются; порог — правка юзера W307, было 4), противник
            // теряет 1 жизнь, а владелец получает 1 жизнь за
            // КАЖДОЕ существо/постройку сверх 3.
            // Потеря жизни — штатный loseLife (не урон: мимо редиректов и
            // брони, событие «Голодного духа»), лечение — healBase (без
            // потолка, как всё лечение базы). checkEnd — база врага могла
            // дойти до нуля. Работает у ОБЕИХ сторон (захваченная карта —
            // у игрока, враг-энкаунтер — у ИИ), как все способности героев
            A.heroCrowdDrain = function heroCrowdDrain(side) {
                if (!B || B.stopped || B.phase === "over") return false;
                const hd = heroDefOf(side);
                if (!hd || hd.ability !== "crowdDrain") return false;
                const foe = side === "p" ? "e" : "p";
                const n = B.units.filter((u) => u.side === foe
                    && (u.def.type === "unit" || u.def.type === "building")).length;
                const LIMIT = 3;
                if (n <= LIMIT) return false;
                const drain = hd.abilityVal || 1;
                const gain = n - LIMIT;
                heroAbilUse(side, "crowdDrain");
                floatText(960, side === "p" ? 300 : 700, `−${drain}♥`, 0xef9f8c);
                loseLife(foe, drain);
                healBase(side, gain);
                sfx("chpoc");
                punch(root.hud);
                checkEnd();
                return true;
            };

            // «Чёрная магия» (decBlack, W381 — правка юзера): в начале хода
            // владельца (upkeep) ПРОТИВНИК теряет 1 жизнь. Потеря — штатный
            // loseLife (не урон: мимо редиректов и брони; событие «Голодного
            // духа»). Работает у ОБЕИХ сторон.
            A.heroDarkMagicDrain = function heroDarkMagicDrain(side) {
                if (!B || B.stopped || B.phase === "over") return false;
                const hd = heroDefOf(side);
                if (!hd || hd.ability !== "darkMagicDrain") return false;
                const foe = side === "p" ? "e" : "p";
                heroAbilUse(side, "darkMagicDrain"); // W124
                floatText(960, side === "p" ? 300 : 700, "−1♥", 0xef9f8c);
                loseLife(foe, 1);
                sfx("chpoc");
                punch(root.hud);
                checkEnd();
                return true;
            };

            // «Мицелий» (W310, спека юзера; СЕКРЕТНЫЙ герой «Рощи Роста»):
            // effectHarvest — в начале хода владельца считается каждый
            // РАЗНЫЙ эффект (метка/состояние) на существах и постройках
            // ПРОТИВНИКА: сколько видов эффектов присутствует, столько
            // прибавок (W313, поправка юзера: раньше считались все
            // носители). За каждый вид случайное СВОЁ существо получает
            // СЛУЧАЙНО либо +1 к урону, либо +1 к жизням (W319, поправка
            // юзера: было +1/+1 сразу, стало одно из двух). Случайное
            // существо выбирается заново для каждого эффекта (один и тот
            // же жетон может получить несколько прибавок). «Эффект» — любая
            // запись каталога EFFECT_MARKS (arenaHand): то, что наложено на
            // жетон и видно на нём значком. W351 (юзер): считаются ВСЕ —
            // раньше здесь был свой список, и в него не попали «Контрудар»,
            // «Некроз», «Ремонт», «Воздушный щит», «Лабрис», «Сокрушение»,
            // «Ответ», эффекты обоих «Даров» и выданный тип «Механизм».
            // Врождённые способности карт и баффы СТАТОВ — не эффекты (то же
            // правило, что у «Изменённого» W84). Работает у ОБЕИХ сторон.
            A.heroEffectHarvest = function heroEffectHarvest(side) {
                if (!B || B.stopped || B.phase === "over") return false;
                const hd = heroDefOf(side);
                if (!hd || hd.ability !== "effectHarvest") return false;
                const foe = side === "p" ? "e" : "p";
                const foeUnits = B.units.filter((u) => u.side === foe
                    && (u.def.type === "unit" || u.def.type === "building"));
                let n = 0;
                // W313 (юзер): «разный эффект» — каждый вид эффекта
                // считается один раз, сколько бы носителей его ни имели
                for (const name in EFFECT_MARKS)
                    if (foeUnits.some(EFFECT_MARKS[name].on)) n++;
                if (!n) return false;
                if (!B.units.some((u) => u.side === side && u.def.type === "unit"))
                    return false; // своих существ нет — усиливать некого
                heroAbilUse(side, "effectHarvest");
                for (let i = 0; i < n; i++) {
                    const own = B.units.filter((u) => u.side === side
                        && u.def.type === "unit" && B.units.includes(u));
                    if (!own.length) break;
                    const u = own[(Math.random() * own.length) | 0];
                    // W319 (юзер): прибавка — ОДНА из двух, случайно:
                    // либо +1 к урону, либо +1 к жизням
                    const atkUp = Math.random() < 0.5;
                    if (atkUp) u.bonusAtk = (u.bonusAtk || 0) + 1;
                    else u.hp += 1;
                    recalcAuras();
                    const an = u.node.getChildByName("atk");
                    if (an) an.text = String(u.curAtk);
                    const hn = u.node.getChildByName("hp");
                    if (hn) hn.text = String(u.hp);
                    const p = cellXY(u.col, u.row);
                    floatText(p.x, p.y - 39, atkUp ? "+1⚔" : "+1♥", 0x9fd489);
                    fxEvent("buff", { x: p.x, y: p.y - 12, scale: 0.7 });
                    punch(u.node);
                    sfx("chpoc");
                    onBuff(u, atkUp ? 1 : 0, atkUp ? 0 : 1); // «Корона леса» и другие хуки усиления
                }
                refreshHud();
                return true;
            };

            // «Непобеждённый» (W323, спека юзера; СЕКРЕТНЫЙ герой «Залов
            // Чести»): startTurnProtect — в начале хода владельца случайное
            // СВОЁ существо получает «Защита 1»; если «Защита» у него уже
            // есть, она увеличивается на 1 (складывается, как у «Защитного
            // кокона»: сумма — unitProtectTotal, бейдж protectMark). Урон
            // режется в damageUnit (любой источник), «Извлечение духа»
            // снимает защиту целиком. Постройки не выбираются («существо» —
            // только unit), токены — тоже существа. Выдача — «эффект» для
            // «Изменённого» (onEffectGain). Работает у ОБЕИХ сторон, как все
            // способности героев
            A.heroStartTurnProtect = function heroStartTurnProtect(side) {
                if (!B || B.stopped || B.phase === "over") return false;
                const hd = heroDefOf(side);
                if (!hd || hd.ability !== "startTurnProtect") return false;
                const own = B.units.filter((u) => u.side === side
                    && u.def.type === "unit");
                if (!own.length) return false; // своих существ нет — некого
                const u = own[(Math.random() * own.length) | 0];
                const add = hd.abilityVal || 1;
                u.protect = (u.protect || 0) + add;
                refreshProtectMark(u);
                heroAbilUse(side, "startTurnProtect");
                const p = cellXY(u.col, u.row);
                floatText(p.x, p.y - 60,
                    GAME_LOC.t("status.protect.name") + " +" + add, 0x8cd0ef);
                fxEvent("ward", { x: p.x, y: p.y - 14, scale: 0.7 });
                punch(u.node);
                sfx("chpoc");
                onEffectGain(u); // «Изменённый» (W84): полученная «Защита»
                refreshHud();
                return true;
            };

            // «Поджигатель» (W327, спека юзера; СЕКРЕТНЫЙ герой подземелья
            // СИЛЫ): burnReturn — в начале хода владельца ОДНА случайная
            // карта из сожжённых за этот бой (журнал B.burnedCards, пишет
            // noteBurned) возвращается в КОЛОДУ на случайное место — как
            // «Медальон древних»: в руку не идёт, сброс не трогается,
            // метка «Сожжения» не восстанавливается (вернулась чистой).
            // Сожжённых нет — способность молчит, журнал не тратится.
            // Порядок жеребьёвки — как во всех способностях «в начале хода»
            // (после «Мицелия» и «Непобеждённого»). Работает у ОБЕИХ
            // сторон, зеркало рассадки сима/Арены (swap) меняет журнал
            // местами вместе с креслами
            A.heroBurnReturn = function heroBurnReturn(side) {
                if (!B || B.stopped || B.phase === "over") return false;
                const hd = heroDefOf(side);
                if (!hd || hd.ability !== "burnReturn") return false;
                const log = B.burnedCards && B.burnedCards[side];
                if (!log || !log.length) return false;
                const id = log.splice((Math.random() * log.length) | 0, 1)[0];
                const deck = side === "p" ? B.deck : B.eDeck;
                deck.splice((Math.random() * (deck.length + 1)) | 0, 0, id);
                heroAbilUse(side, "burnReturn");
                floatText(960, side === "p" ? 840 : 240,
                    "↩ " + GAME_LOC.t(`card.${id}.name`), 0xb7d0ef);
                sfx("chpoc");
                refreshHud();
                return true;
            };

            // «Шестиглавый» (W374, спека юзера; W376 — правка юзера):
            // baseSwapLow — ОДИН раз за игру, в начале хода владельца, если
            // у ЕГО базы 0 < жизней ≤ 15 (она жива), база противника жива
            // (foe > 0) и на поле боя есть его СУЩЕСТВО (unit; токены —
            // тоже существа, постройки нет): случайное своё существо
            // гибнет штатным killUnit (каскады смерти работают), после чего
            // ТЕКУЩИЕ жизни баз (перечитаны ПОСЛЕ смерти — эффекты гибели
            // могли их изменить) меняются местами с противником; максимум
            // жизней не меняется (лечение сверх максимума и так разрешено —
            // см. healBase). Работает у ОБЕИХ сторон, как все способности
            // героев. Флаг «уже использовано за игру» — счётчик
            // B.heroAbil[side].baseSwapLow (зеркалится и живёт в снимке
            // боя, сброса в upkeep нет — в отличие от «раз за ход»).
            // Обмен не урон (редиректы/loseLife не срабатывают) и не
            // обнуляет базы; checkEnd зовём — вдруг гибель существа/база
            // противника уже закончили бой (прямой заход в тестах)
            A.heroSwapBaseLives = function heroSwapBaseLives(side) {
                if (!B || B.stopped || B.phase === "over") return false;
                const hd = heroDefOf(side);
                if (!hd || hd.ability !== "baseSwapLow") return false;
                if (B.heroAbil && B.heroAbil[side]
                    && B.heroAbil[side].baseSwapLow) return false; // раз за игру
                const own = side === "p" ? B.playerBase : B.enemyBase;
                if (!(own > 0 && own <= 15)) return false;
                const foe = side === "p" ? B.enemyBase : B.playerBase;
                if (!(foe > 0)) return false;
                const mine = B.units.filter((u) => u.side === side
                    && u.def.type === "unit");
                if (!mine.length) return false;
                const victim = mine[(Math.random() * mine.length) | 0];
                heroAbilUse(side, "baseSwapLow"); // жертва и обмен — одна способность
                killUnit(victim, null);
                if (!B || B.stopped || B.phase === "over") return true;
                const own2 = side === "p" ? B.playerBase : B.enemyBase;
                const foe2 = side === "p" ? B.enemyBase : B.playerBase;
                if (side === "p") {
                    B.playerBase = foe2; B.enemyBase = own2;
                } else {
                    B.enemyBase = foe2; B.playerBase = own2;
                }
                floatText(960, side === "p" ? 840 : 240,
                    `⇄ ${own2} ↔ ${foe2}`, 0x9fd489);
                sfx("chpoc");
                if (root && root.hud) punch(root.hud);
                refreshHud();
                checkEnd();
                return true;
            };

            // «Счетовод» (W347, спека юзера; СЕКРЕТНЫЙ герой подземелья
            // Мудрости): costBan — в начале хода владельца выбрать число
            // 0..9; карты с этой стоимостью нельзя разыгрывать до начала его
            // следующего хода (обе стороны; включая полуход противника).
            // Старый запрет стороны сброшен выше, в начале upkeep. Игрок
            // выбирает число в панели (openCostBanPanel после марша в
            // playerTurnStart), ИИ — сразу эвристикой aiPickCostBan.
            // Работает у ОБЕИХ сторон.
            A.heroCostBan = function heroCostBan(side) {
                if (!B || B.stopped || B.phase === "over") return false;
                const hd = heroDefOf(side);
                if (!hd || hd.ability !== "costBan") return false;
                // игрок выбирает число в панели после марша (как «Торговец»)
                if (side === "p" && !(A.pIsAI && A.pIsAI())) {
                    B.costBanPick = true;
                    return true;
                }
                const n = A.aiPickCostBan(side);
                if (!B.costBans) B.costBans = { p: null, e: null };
                B.costBans[side] = n;
                heroAbilUse(side, "costBan");
                floatText(960, side === "p" ? 840 : 240,
                    GAME_LOC.t("arena.costBanFloat", { n }), 0x8cd0ef);
                sfx("chpoc");
                if (A.refreshCostBanHud) A.refreshCostBanHud();
                return true;
            };

            // «Призыв N» (W95, спека юзера): в начале хода ВЛАДЕЛЬЦА
            // счётчики «Призыва» его существ тают на 1 (W337: при «Корме
            // для портала» — на 2, summonDec); на нуле из КОЛОДЫ
            // владельца призывается случайное СУЩЕСТВО на соседнюю
            // (верт/гориз) пустую клетку носителя. Клетки свободной нет —
            // значок ждёт с нулём (стандарт «Сдвига»); в колоде существ
            // нет — призывать нечего, метка снимается (эффект исчерпан).
            // Зовётся из playerTurnStart/aiPlay.enemyTurn рядом с
            // returnTick. Призыв — штатный addUnit: портал явления,
            // ловушки клеток и «Отмена призыва» работают как обычно;
            // карта изымается из колоды (не жетон)
            A.summonTick = function summonTick(side) {
                for (const u of B.units.slice()) {
                    if (u.side !== side || u.summonN === undefined
                        || u.summonN === null || !B.units.includes(u)) continue;
                    if (u.summonN > 0) {
                        // «Корм для портала» (W337): −2 вместо −1, не ниже 0
                        u.summonN = Math.max(0, u.summonN - summonDec(side));
                        summonMarkDraw(u);
                    }
                    if (u.summonN > 0) continue;
                    // счётчик исчерпан — призыв случайного существа
                    const near = [];
                    for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
                        const c = u.col + dc, r = u.row + dr;
                        if (c < 0 || c >= GRID || r < 0 || r >= GRID) continue;
                        if (!unitAt(c, r)) near.push([c, r]);
                    }
                    const deck = side === "p" ? B.deck : B.eDeck;
                    const units = deck.filter((id) => CARDS[id]
                        && CARDS[id].type === "unit");
                    if (!units.length) { // существ в колоде нет — метка ушла
                        summonClear(u);
                        continue;
                    }
                    if (!near.length) continue; // кругом занято — ждёт с нулём
                    const id = units[(Math.random() * units.length) | 0];
                    deck.splice(deck.indexOf(id), 1);
                    const [c, r] = near[(Math.random() * near.length) | 0];
                    const up = cellXY(u.col, u.row);
                    summonClear(u);
                    addUnit(side, id, c, r);
                    floatText(up.x, up.y - 66,
                        "⇑ " + GAME_LOC.t(`card.${id}.name`), 0xef9f8c);
                }
            };

            // «Возврат» ЛОВУШКИ («Удар двойника» tim221, просил юзер):
            // спустя N ходов после установки ловушка возвращается в руку
            // владельца (armTrap ставит trap.ret = def.returnN). Тик — в
            // начале хода владельца, рядом с «Возвратом» существ; счётчик
            // на значке «?» не рисуем (у существ метка — на жетоне)
            A.trapReturnTick = function trapReturnTick(side) {
                if (!B.traps || !B.traps[side]) return;
                for (const t of B.traps[side].slice()) {
                    if (!t.ret || t.ret <= 0) continue;
                    t.ret -= 1;
                    if (t.ret > 0) continue;
                    const i = B.traps[side].indexOf(t);
                    if (i < 0) continue; // сработала в этот же ход — уже не в списке
                    B.traps[side].splice(i, 1);
                    redrawTraps();
                    const p = t.unit && B.units.includes(t.unit)
                        ? cellXY(t.unit.col, t.unit.row) : cellXY(t.col, t.row);
                    floatText(p.x, p.y - 60,
                        "↩ " + GAME_LOC.t("status.return.name"), 0xc9a0ef);
                    if (side === "p") {
                        B.hand.push(cardIdOf(t.def));
                        layoutHand();
                    } else B.eHand.push(cardIdOf(t.def));
                    sfx("chpoc");
                }
            };

            // «Руномаг царства» (tim233, просил юзер): при замешивании сброса
            // владельца в колоду наносит 3 урона случайному вражескому
            // СУЩЕСТВУ (постройки — не существа). Несколько Руномагов бьют
            // каждый сам; умерший от отражённого урона Руномаг свой удар
            // отменяет. Зовётся из точек пересмешивания сброса
            // (drawCards/drawEnemy в arenaFlow)
            A.runeReshuffleTick = function runeReshuffleTick(side) {
                if (!B || !B.units) return;
                const runes = B.units.filter((v) => v.side === side
                    && v.def.runeReshuffle && B.units.includes(v));
                // W381: удары руномагов — серия паузы (0.2с между разными
                // целями); приходит из drawCards → сразу после — waitPace
                let ri = 0;
                A.paceSeries(() => {
                    for (;;) {
                        if (ri >= runes.length) return null;
                        const r = runes[ri++];
                        if (!B.units.includes(r)) continue;
                        const foes = B.units.filter((v) => v.side !== side
                            && v.def.type === "unit" && B.units.includes(v));
                        if (!foes.length) continue;
                        const t = foes[(Math.random() * foes.length) | 0];
                        return { key: t, run: () => {
                            if (!B.units.includes(r)) return;
                            const rp = cellXY(r.col, r.row);
                            floatText(rp.x, rp.y - 96, "✦", 0xc9a0ef);
                            if (!B.units.includes(t)) return;
                            damageUnit(t, 3, null, "rocket");
                        } };
                    }
                });
            };

            // ── Ловушки ─────────────────────────────────────────────────────────
            // Мины хранят клетку (col/row); руна («Наскальная рунопись») —
            // само существо (unit) и ездит с ним. Лимита ловушек нет (просил юзер).
            // «Битва умов» (wis114) противника: разыгранная ловушка отменяется
            // (зеркало counterSpell/counterSummon). Гейт на ВСЕ пути постановки
            // ловушек картой — рука, колода (руна/водный маг/штормовик),
            // повтор: armTrap зовёт его первым делом.

            // ── «Стена костров» (str21) ────────────────────────────────────────
            // Ряд клетки горит (W141, юзер: на каждой клетке ряда — живой
            // костёр fire/campfire из pixelfx: языки, искры, угли, дым и
            // тёплый свет; без бандла — прежняя статичная effects/fire.png).
            // В конце каждого хода ВЛАДЕЛЬЦА (включая ход каста) все существа
            // и строения ряда получают 2 урона (+ аура алтаря). У каждого
            // каста свой счётчик ходов (left).
            A.redrawFirewalls = function redrawFirewalls() {
                root.fireLayer.removeChildren().forEach((n) => n.destroy(
                    n.__pixelfx // canvas-текстуру костра освобождаем вместе
                        ? { children: true, texture: true, textureSource: true }
                        : { children: true }));
                for (const f of B.firewalls) {
                    for (let col = 0; col < GRID; col++) {
                        const rc = cellRect(col, f.row);
                        // W258 (юзер): костёр по центру клетки, не у нижней
                        // кромки. Тело костра (поленья + пламя) в кадре 128 px
                        // — на 12 px выше его «земли» (origin): землю ставим
                        // на центр + 12·k — тело в центре клетки, поленья на
                        // линии колец существ (центр + 12, arenaBoard).
                        const size = rc.h + 26;
                        const x = rc.x + rc.w / 2, y = rc.y + rc.h / 2 + size * 12 / 128;
                        // seed/сторона дают клетке свой узнаваемый костёр,
                        // который переживает перерисовки (снапшот W140 и т.п.)
                        if (globalThis.GAME_FX && globalThis.GAME_FX.available
                            && globalThis.GAME_FX.spawn(root.fireLayer, "fire/campfire",
                                { x, y, size,
                                    seed: f.row * 31 + col * 7 + (f.side === "e" ? 11 : 0) })) continue;
                        const sp = new PIXI.Sprite(uiTex("effects/fire.png"));
                        sp.anchor.set(0.5);
                        sp.scale.set(Math.min(rc.w / sp.texture.width, rc.h / sp.texture.height));
                        sp.position.set(x, rc.y + rc.h / 2);
                        sp.eventMode = "none"; // эффект поля не ест клики
                        root.fireLayer.addChild(sp);
                    }
                }
            };
            A.firewallTick = function firewallTick(side) {
                if (!B.firewalls || !B.firewalls.length) return;
                // стена — эффект заклинания: «Защита от заклинаний» бережёт;
                // W381: тики по разным существам ряда идут с паузой 0.2с
                const fires = B.firewalls.filter((f) => f.side === side);
                if (!fires.length) return;
                const ctx = { src: null, spell: true, castSide: side };
                let wi = 0, list = [], idx = 0, started = false;
                A.paceSeries(() => {
                    for (;;) {
                        if (idx >= list.length) {
                            if (started && wi > 0) fires[wi - 1].left -= 1;
                            if (wi >= fires.length) return null;
                            const f = fires[wi++];
                            started = true;
                            // W284: урон стены — урон её карты (Таннар
                            // усиливает счётчиком стихии Силы)
                            ctx.src = { side, def: CARDS[f.cardId] || null };
                            list = B.units.slice().filter((v) => v.row === f.row);
                            idx = 0;
                            continue;
                        }
                        const v = list[idx++];
                        if (!B.units.includes(v)) continue;
                        return { key: v, run: () => {
                            if (!B.units.includes(v)) return;
                            damageUnit(v, fires[wi - 1].dmg + altarBonus(side),
                                null, "rocket");
                        } };
                    }
                }, { ctx, finish: () => {
                    const keep = B.firewalls.filter((f) => f.left > 0);
                    if (keep.length !== B.firewalls.length) {
                        B.firewalls = keep;
                        redrawFirewalls();
                    }
                    refreshHud();
                    checkEnd();
                } });
            };
        }
    };
})();
