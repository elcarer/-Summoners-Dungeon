// СЦЕНА «АРЕНА»: ЛОВУШКИ — установка (armTrap), срабатывание по клетке/
// атаке/гибели (triggerCellTraps, triggerAttackTraps, triggerTraps),
// эффекты (applyCellTrap + снежок/толчок/всплеск) и значки «?».
// Модуль только вешает функции/состояние на общий контекст A (см. arenaCore.js);
// внутри установщика — with (A), поэтому тела видят общие имена как раньше.
(function () {
    globalThis.GAME_ARENA.installTraps = function installTraps(A) {
        with (A) {

            // «Выросшие духи» (wis96): после перемещения разыгрывает ловушку
            // из руки владельца на пустую соседнюю (верт/гориз) клетку БЕЗ
            // траты энергии. Берётся первая подходящая ловушка руки: руна
            // вешается на существо — ей нужна не пустая клетка, поэтому
            // она пропускается (W60: «Призрачные споры» — клеточная,
            // разыгрывается как все). Клетка — без существа и без
            // своей ловушки (веер «?» не плодим); приоритет — клетка впереди
            // по маршу, затем бока, затем тыл.
            A.trapOnMoveAct = function trapOnMoveAct(u) {
                if (!u || !B.units.includes(u) || !u.def.trapOnMove) return;
                const hand = u.side === "p" ? B.hand : B.eHand;
                const discard = u.side === "p" ? B.discard : B.eDiscard;
                const traps = u.side === "p" ? B.traps.p : B.traps.e;
                const fwd = u.side === "p" ? -1 : 1;
                const cells = [[0, fwd], [-1, 0], [1, 0], [0, -fwd]]
                    .map(([dc, dr]) => [u.col + dc, u.row + dr])
                    .filter(([c2, r2]) => c2 >= 0 && c2 < GRID && r2 >= 0 && r2 < GRID
                        && !unitAt(c2, r2)
                        && !traps.some((tr) => !tr.unit && tr.col === c2 && tr.row === r2));
                if (!cells.length) return;
                const i = hand.findIndex((id) => CARDS[id] && CARDS[id].type === "trap"
                    && CARDS[id].trap.effect !== "castRandom"
                    && !costBanned(id)); // W347: запрещённую стоимость не играем
                if (i < 0) return;
                const cardId = hand.splice(i, 1)[0];
                const [col, row] = cells[0];
                discard.push(cardId);
                noteDiscard(1, u.side, [cardId]);
                multiFury(cardId, u.side); // «Ярость природы» (Рыжий лес, W60)
                armTrap(u.side, cardId, col, row);
                const p = cellXY(col, row);
                floatText(p.x, p.y - 60, GAME_LOC.t(`card.${cardId}.name`), 0xb7d0ef);
                heroElementalDraw(u); // «Сонм духов»: способность элементаля
            };

            // «Заморожен N» (wis91/wis92): существо пропускает перемещение
            // И атаку в свой следующий ход, затем счётчик тает на 1; на нуле
            // эффект снимается. Счётчик складывается, метка — над головой.
            // side — сторона, НАКЛАДЫВАЮЩАЯ эффект (нужна способности героя
            // «Ледяная суета», frozenHurt — W386): существо получает 2 урона.
            // Без side (тест-хуки, старые вызовы) способность не срабатывает.

            // «Зимние духи» (wis89): когда срабатывает ЛЮБАЯ ловушка (клеточная,
            // отмена, руна, приманка, ряд), каждое живое существо с меткой
            // trapGrow получает +1 к урону навсегда. side — ХОЗЯИН ловушки:
            // по нему же «Путь воды» (firstTrapEnergy) даёт +1⚡ за первое
            // за ход срабатывание. Зовётся в точках, где ловушка
            // снимается/тратится, — один раз на срабатывание, без повторов
            // «Рощи лоз».
            A.trapTriggered = function trapTriggered(side) {
                if (!B || !B.units) return;
                if (side) A.heroFirstTrapEnergy(side);
                for (const u of B.units.slice()) {
                    if (!u.def || !u.def.trapGrow || !B.units.includes(u)) continue;
                    staffRelicAct(u, () => {
                        u.bonusAtk = (u.bonusAtk || 0) + 1;
                        recalcAuras();
                        const p = cellXY(u.col, u.row);
                        floatText(p.x, p.y - 39, "+1⚔", 0x9fd489);
                        punch(u.node);
                        sfx("chpoc");
                        onBuff(u, 1, 0); // «Белая пуща» (W61)
                        heroElementalDraw(u); // «Сонм духов»: способность элементаля
                        return true;
                    });
                }
                // «Оживший ствол» (grw351, W425 — спека юзера): когда
                // срабатывает ловушка ЕГО стороны (side — хозяин ловушки),
                // существо проводит атаку по случайному соседнему
                // (верт/гориз) врагу — существу или постройке; врагов рядом
                // нет — не бьёт. Растение: «Пастух росянок» — лишний раз;
                // «Посох-реликвия» повторяет саму атаку (staffAttackEcho
                // внутри adjacentStrike) — обёртка staffRelicAct здесь дала
                // бы четыре удара вместо двух.
                if (side) for (const u of B.units.slice()) {
                    if (!u.def || !u.def.trapStrike || u.side !== side
                        || !B.units.includes(u)) continue;
                    const times = 1 + (u.def.plant ? plantEcho(side) : 0);
                    for (let k = 0; k < times; k++) {
                        if (!B.units.includes(u) || B.phase === "over"
                            || B.stopped) break;
                        const foes = B.units.filter((v) => v.side !== u.side
                            && B.units.includes(v)
                            && Math.abs(v.col - u.col)
                                + Math.abs(v.row - u.row) === 1);
                        if (!foes.length) break;
                        const t = foes[(Math.random() * foes.length) | 0];
                        adjacentStrike(u, t);
                    }
                }
            };

            // «Проросший кабан» (grw13): после атаки по существу отталкивает
            // его на клетку дальше от себя, если та свободна (постройки не
            // оттолкнуть, умирающая цель не толкается). Втолкнули на чужую
            // ловушку — она срабатывает, как от шага.
            // Ловушки на клетке: «Гоблинская мина» (взрыв 3+2 по соседним врагам),
            // «Гоблинская засада» (выход гоблинов стороны-хозяйки), «Дух
            // предка» (явление Медведя перед ловушкой). Срабатывают, когда
            // вражеское существо призвано или переместилось на её клетку.
            // «Роща лоз» (trapEcho, просил юзер): первая сработавшая в бою
            // ловушка стороны применяет свой эффект дополнительный раз.
            // Возвращает true один раз за бой; флаг тратится на первом
            // срабатывании, даже если повторять эффект не по кому.
            A.trapEchoOnce = function trapEchoOnce(side) {
                if (!heroAbilityDef(side, "trapEcho")
                    || B.heroFlags.trapEcho[side]) return false;
                B.heroFlags.trapEcho[side] = true;
                return true;
            };

            // «Неусыпный гарнизон» (hon194, просил юзер): как только база
            // ВЛАДЕЛЬЦА получает урон (редирект «Домам на деревьях» базу не
            // касается — не считается), ловушка снимается и на каждую пустую
            // клетку в двух рядах, ближайших к базе, является Прихожанин 2/2
            // (жетон parishioner — служебная карта «Молебна»). «Роща лоз»
            // применяет заселение дополнительный раз — пустые клетки уже
            // заняты, повтор безвреден. Вызывается из damageBase
            A.garrisonRise = function garrisonRise(side) {
                if (!B || !B.traps) return;
                const i = B.traps[side].findIndex((t) =>
                    t.def.trap && t.def.trap.effect === "garrisonRise");
                if (i < 0) return;
                const trap = B.traps[side].splice(i, 1)[0];
                redrawTraps();
                trapTriggered(side); // «Зимние духи»/«Путь воды»: сработала ловушка
                const p = cellXY(trap.col, trap.row);
                floatText(p.x, p.y - 60, "?!", 0xe08cd0);
                fxEvent("trap", { x: p.x, y: p.y - 8, scale: 0.9 });
                sfx("mine");
                const echo = trapEchoOnce(side); // «Роща лоз»: флаг первого срабатывания
                const rows = side === "p" ? [GRID - 1, GRID - 2] : [0, 1];
                const rise = () => {
                    for (const r of rows)
                        for (let c = 0; c < GRID; c++) {
                            if (unitAt(c, r)) continue;
                            addUnit(side, "parishioner", c, r, { token: true });
                        }
                };
                rise();
                if (echo) rise();
                refreshHud();
                checkEnd();
            };

            // «Засадный отряд» (hon196, просил юзер): ловушка висит на СВОЕЙ
            // постройке (unit-привязка armTrap, как руна). Когда постройка
            // умирает (killUnit), в её клетку является Прихожанин 2/2 (жетон
            // parishioner, как у «Молебна»), а сама карта возвращается в
            // руку владельца — из сброса, иначе из колоды (returnCardToHand,
            // как у «Смыва»; карты нигде нет — вернётся копией, как там).
            // «Роща лоз» тратит флаг первого срабатывания, но повтор не
            // клонирует возврат карты — засада, в отличие от клеточных,
            // частично «одноразовая» (второй Прихожанин некуда ставить).
            // Зовётся из killUnit ПОСЛЕ гибели постройки — ловушка к этому
            // моменту уже снята (removeUnit чистит unit-привязки)
            A.ambushRiseAct = function ambushRiseAct(side, trap, col, row) {
                if (!B || !B.traps) return;
                trapTriggered(side); // «Зимние духи»/«Путь воды»: сработала ловушка
                trapEchoOnce(side); // «Роща лоз»: флаг тратится, повтор не клонирует карту
                const p = cellXY(col, row);
                floatText(p.x, p.y - 60, "?!", 0xe08cd0);
                fxEvent("trap", { x: p.x, y: p.y - 8, scale: 0.9 });
                sfx("mine");
                if (!unitAt(col, row)) {
                    addUnit(side, trap.def.trap.spawn || "parishioner", col, row,
                        { token: true });
                    floatText(p.x, p.y - 108,
                        GAME_LOC.t("card.parishioner.name"), 0xb7d0ef);
                    sfx("chpoc");
                }
                const id = cardIdOf(trap.def);
                if (returnCardToHand(side, id)) {
                    floatText(960, side === "p" ? 640 : 300,
                        "↩ " + GAME_LOC.t(`card.${id}.name`), 0x9fd489);
                    sfx("chpoc");
                }
                refreshHud();
                checkEnd();
            };

            // «Переговоры» (hon192, просил юзер): в начале хода ВЛАДЕЛЬЦА
            // (тик — в начале upkeep, до эффектов построек) ловушка
            // снимается: ОБА игрока сбрасывают ВСЕ карты с руки (карты под
            // «Сожжением» сгорают, как при любом сбросе) и теряют ВСЮ
            // энергию. «Роща лоз» применяет размен дополнительный раз —
            // руки уже пусты, повтор безвреден
            A.parleyTick = function parleyTick(side) {
                if (!B || !B.traps) return;
                const i = B.traps[side].findIndex((t) =>
                    t.def.trap && t.def.trap.effect === "grandParley");
                if (i < 0) return;
                const trap = B.traps[side].splice(i, 1)[0];
                redrawTraps();
                trapTriggered(side); // «Зимние духи»/«Путь воды»: сработала ловушка
                const p = cellXY(trap.col, trap.row);
                floatText(p.x, p.y - 60, "?!", 0xe08cd0);
                fxEvent("trap", { x: p.x, y: p.y - 8, scale: 0.9 });
                sfx("mine");
                const echo = trapEchoOnce(side); // «Роща лоз»: флаг первого срабатывания
                const parley = () => {
                    for (const s of ["p", "e"]) {
                        const hand = s === "p" ? B.hand : B.eHand;
                        const discard = s === "p" ? B.discard : B.eDiscard;
                        const scorch = B.scorch[s];
                        const dropped = [];
                        let burned = 0;
                        const burnedIds = [];
                        for (const id of hand.splice(0)) {
                            if (scorch && scorch.has(id)) {
                                scorch.delete(id); burned++; burnedIds.push(id);
                            }
                            else { discard.push(id); dropped.push(id); }
                        }
                        if (burnedIds.length) noteBurned(s, burnedIds); // W327
                        if (dropped.length) noteDiscard(dropped.length, s, dropped);
                        if (burned) burnNotify(s, burned); // «Пиромант» (str338)
                        if (s === "p") B.energy = 0; else B.eEnergy = 0;
                    }
                    floatText(960, 520,
                        GAME_LOC.t(`card.hon192.name`), 0xd0b0ef);
                    layoutHand();
                };
                parley();
                if (echo) parley();
                refreshHud();
                checkEnd();
            };

            // «Отмена заклинания» (wis83) / «Отмена призыва» (wis84): ловушки
            // без клетки — срабатывают, когда ПРОТИВНИК разыгрывает заклинание
            // или карту призыва, и отменяют это: эффект не происходит, существо
            // не появляется, но карта и энергия противника потрачены (спека
            // юзера). Ловушка одноразовая. Возвращает сработавшую ловушку или
            // null. Вызывается в точках розыгрыша ДО эффекта (castSpell,
            // aiPlay, castRandomSpell, постановка существ).

            // «Отмена заклинания» (wis83) / «Отмена призыва» (wis84): ловушки
            // без клетки — срабатывают, когда ПРОТИВНИК разыгрывает заклинание
            // или карту призыва, и отменяют это: эффект не происходит, существо
            // не появляется, но карта и энергия противника потрачены (спека
            // юзера). Ловушка одноразовая. Возвращает сработавшую ловушку или
            // null. Вызывается в точках розыгрыша ДО эффекта (castSpell,
            // aiPlay, castRandomSpell, постановка существ).
            A.counterTrapConsume = function counterTrapConsume(side, effect) {
                const i = B.traps[side].findIndex((t) =>
                    t.def.trap && t.def.trap.effect === effect);
                if (i < 0) return null;
                const trap = B.traps[side].splice(i, 1)[0];
                redrawTraps();
                trapTriggered(side); // «Зимние духи»/«Путь воды»: сработала отмена
                const p = cellXY(trap.col, trap.row);
                floatText(p.x, p.y - 60, "?!", 0xe08cd0);
                fxEvent("trap", { x: p.x, y: p.y - 8 });
                sfx("mine");
                trapEchoOnce(side); // «Роща лоз»: флаг первого срабатывания
                // тратится — повторять отмену нечего (зеркально клеточным)
                logPlay(side, cardIdOf(trap.def), null, "trap"); // W195: журнал
                return trap;
            };

            // «Абсолютная защита» (hw267, W78 — спека юзера): когда в ход
            // ПРОТИВНИКА наносится урон, клеточная ловушка изымается и
            // дальнейшие уроны ЭТОГО хода не наносятся (урон-активатор
            // проходит — он и есть условие). Владелец ловушки — сторона,
            // противоположная текущему ходу. Гейт B.dmgHalt[B.turnSide]
            // стоит ПЕРВЫМ в damageUnit/damageBase (перекрывает щиты,
            // броню и услуги — урон вообще не наносится); флаг сбрасывается
            // в начале каждого хода. Ловушек несколько — вторая ждёт
            // следующего хода противника (после первой ход уже глухой)
            A.absGuardCheck = function absGuardCheck() {
                if (!B || !B.traps || !B.turnSide) return false;
                const tSide = B.turnSide === "p" ? "e" : "p";
                const i = B.traps[tSide].findIndex((t) =>
                    t.def.trap && t.def.trap.effect === "absGuard");
                if (i < 0) return false;
                const trap = B.traps[tSide].splice(i, 1)[0];
                redrawTraps();
                logPlay(tSide, cardIdOf(trap.def), null, "trap"); // W195: журнал
                trapTriggered(tSide); // «Зимние духи»/«Путь воды»: сработала защита
                const p = cellXY(trap.col, trap.row);
                floatText(p.x, p.y - 60, "?!", 0xe08cd0);
                fxEvent("trap", { x: p.x, y: p.y - 8, scale: 0.9 });
                sfx("mine");
                trapEchoOnce(tSide); // «Роща лоз»: флаг первого срабатывания
                B.dmgHalt[B.turnSide] = true; // ход противника теперь глухой
                floatText(960, B.turnSide === "p" ? 560 : 520,
                    GAME_LOC.t("card.hw267.name"), 0x9ecbe8);
                return true;
            };


            A.triggerCellTraps = function triggerCellTraps(u) {
                if (!B.units.includes(u)) return; // умер раньше (рывок+мина на шаге)
                // «Водный элементаль» (wis82): не активирует ловушки — ни
                // призываясь на клетку, ни шагая на неё
                if (u.def.ability === "noTraps") return;
                const foe = u.side === "p" ? "e" : "p";
                let side = foe;
                // клеточные ловушки-существа (freezeSplash/rowShift/tarKettles)
                // срабатывают только на СУЩЕСТВ, как и написано в спеке;
                // мины/засады и нейтральные ловушки по-прежнему ловят и
                // строения. freezeSplash (W422) — только на существ ПРОТИВНИКА
                // хозяина ловушки: сюда попадает лишь ветка B.traps[foe],
                // в нейтральный список ниже он не входит
                    const cellEffect = (t) => {
                        const e = t.def.trap.effect;
                        if (e === "freezeSplash" || e === "rowShift"
                            || e === "bubble" || e === "alliesStrike"
                            || e === "ghostGrave" || e === "darkOffering"
                            || e === "tarStatue" || e === "tarKettles"
                            || e === "timeTrap" // «Ловушка времени» — только существа
                            || e === "selfDmg" // «Удар двойника»: существо бьёт себя
                            || e === "massRet" // «В гуще боя»: существам «Возврат 1»
                            || e === "magmaPool" // «Лужи магмы» — только существа
                            || e === "dandelionPath" // «Путь одуванчиков» — только существа (W65)
                            || e === "sporeCurse" // «Призрачные споры» — только существа (W60)
                            || e === "bldVolley" // «Засека» — только существа (W73)
                            || e === "realityRift" // «Пролом реальности» — только существа (W81)
                            || e === "necroArmor" // «Доспех царства» — только существа (W82)
                            // «Решётка с шипами»/«В котёл!» (W100) — нейтральные
                            // уронные, ТОЛЬКО существа: чужие — фаза 1, хозяин —
                            // фаза 2 (спека «любое существо»; до W100 «Решётка»
                            // на чужих не срабатывала вовсе — ИИ ставил её на
                            // пути врага впустую)
                            || e === "cellDmgAll" || e === "cellDmgSides"
                            || e === "baseSelfDmg" // «Возврат опасности» — только существа
                            || e === "fateThorns" // «Гадание на колючках» — только существа (W235)
                            || e === "natureSecrets" // «Тайны природы» — только существа (W235)
                            || e === "elemWrath" // «Ловушка стихий» — только существа (W283)
                            )
                            return u.def.type === "unit";
                        return e === "cellDmg" || e === "cellDmgMin"
                            || e === "ambush" || e === "honorAmbush"
                            || e === "confuse" || e === "cellDebuff"
                            || e === "ancestor" || e === "entangle";
                    };
                    let i = B.traps[side].findIndex((t) => t.col === u.col && t.row === u.row
                        && cellEffect(t));
                if (i < 0) {
                    // «Решётка с шипами», «Шипастые лозы», «Опутывание корней»
                    // и «Ловушка времени» нейтральны: срабатывают на ЛЮБОЕ
                    // существо, оказавшееся на клетке, — включая хозяина
                    // ловушки («Котлы со смолой» — на любое СУЩЕСТВО:
                    // перемещение/призыв, спека hon191). «Путь одуванчиков»
                    // (gh253, W65) — тоже нейтральная: «перемещение ЛЮБОГО
                    // существа» (своё — продолжит движение, чужое — развернётся).
                    // «Засека» (gh260, W73) — нейтральная: «перемещение/призыв
                    // ЛЮБОГО существа» на клетку — залп построек владельца.
                    // «Пролом реальности» (wt276, W81) — нейтральная: на
                    // ЛЮБОГО вошедшего СУЩЕСТВО (постройки — не существа).
                    // «В котёл!» (dstr298, W100) — нейтральная: на ЛЮБОГО
                    // вошедшего СУЩЕСТВО (перемещение/призыв)
                    side = u.side;
                    i = B.traps[side].findIndex((t) => t.col === u.col && t.row === u.row
                        && (t.def.trap.effect === "cellDmgAll" || t.def.trap.effect === "cellDebuff"
                            || t.def.trap.effect === "entangle"
                            || t.def.trap.effect === "timeTrap"
                            || t.def.trap.effect === "dandelionPath"
                            || (t.def.trap.effect === "bldVolley"
                                && u.def.type === "unit")
                            || (t.def.trap.effect === "tarKettles"
                                && u.def.type === "unit")
                            || (t.def.trap.effect === "realityRift"
                                && u.def.type === "unit")
                            || (t.def.trap.effect === "necroArmor"
                                && u.def.type === "unit")
                            || (t.def.trap.effect === "cellDmgSides"
                                && u.def.type === "unit")
                            || (t.def.trap.effect === "baseSelfDmg"
                                && u.def.type === "unit")
                            || (t.def.trap.effect === "fateThorns"
                                && u.def.type === "unit") // W235: нейтральная
                            || (t.def.trap.effect === "natureSecrets"
                                && u.def.type === "unit") // W235: нейтральная
                            || (t.def.trap.effect === "elemWrath"
                                && u.def.type === "unit"))); // W283: нейтральная
                }
                if (i < 0) return;
                const trap = B.traps[side].splice(i, 1)[0];
                redrawTraps();
                logPlay(side, cardIdOf(trap.def), // W195: журнал — сработала ловушка
                    { u }, "trap");
                trapTriggered(side); // «Зимние духи»/«Путь воды»: сработала клеточная ловушка
                const p = cellXY(u.col, u.row);
                floatText(p.x, p.y - 60, "?!", 0xe08cd0);
                fxEvent("trap", { x: p.x, y: p.y - 8, scale: 0.9 });
                const echo = trapEchoOnce(side); // первая ловушка боя — флаг потрачен
                // «Дух реки» (wis112): активированная им ловушка снимается,
                // но её эффект отменяется (спека юзера). Считается сработавшей
                // («Зимние духи», «Путь воды»); «Роща лоз» тратит флаг на
                // первом срабатывании, повторять нечего — как у отмен.
                if (u.def.trapCancel) {
                    floatText(p.x, p.y - 96,
                        "✕ " + GAME_LOC.t(`card.${cardIdOf(trap.def)}.name`), 0x8cd0ef);
                    heroElementalDraw(u); // способность элементаля
                    return;
                }
                applyCellTrap(trap, side, u);
                // W235: «Гадание на колючках»/«Тайны природы» открывают
                // панель выбора; повтор «Рощи лоз» сразу же увидел бы
                // B.picking и авто-выбрал за игрока — для этих двух ловушек
                // повтор не применяем (флаг «Рощи» всё равно тратится).
                if (echo && B.units.includes(u)
                    && trap.def.trap.effect !== "fateThorns"
                    && trap.def.trap.effect !== "natureSecrets")
                    applyCellTrap(trap, side, u);
            };

            // «Ледяные кандалы» (wis97): активируются ТОЛЬКО существами
            // ПРОТИВНИКА владельца ловушки (своё существо её не будит и
            // не морозится — поправка юзера W422). Активировавшее существо
            // и все вражеские хозяину существа по соседству (верт/гориз)
            // получают «Заморожен 2»; постройки addFrozen пропускает сам.
            // side — хозяин ловушки: его способность героя «Ледяная суета»
            // (frozenHurt) наносит каждому замороженному существу урон.
            A.freezeSplash = function freezeSplash(u, side = null, n = 2) {
                if (!u || !B.units.includes(u)) return;
                if (side && u.side === side) return; // свои не активируют
                const owner = side || (u.side === "p" ? "e" : "p");
                const victims = [u, ...B.units.filter((v) => v !== u
                    && v.def.type === "unit"
                    && v.side !== owner
                    && Math.abs(v.col - u.col) + Math.abs(v.row - u.row) === 1)];
                for (const v of victims) if (B.units.includes(v)) addFrozen(v, n, side);
            };

            // «Снежный ком» (wis98): каждое существо в ВЕРТИКАЛЬНОМ ряду
            // (одинаковый col) сдвигается на случайную соседнюю (верт/гориз)
            // пустую клетку и получает 2 урона. Порядок хода случайный,
            // клетки заняты «по факту» — двое в одну клетку не встанут.
            // Постройки не существа: не двигаются и урона не получают.

            // «Снежный ком» (wis98): каждое существо в ВЕРТИКАЛЬНОМ ряду
            // (одинаковый col) сдвигается на случайную соседнюю (верт/гориз)
            // пустую клетку и получает 2 урона. Порядок хода случайный,
            // клетки заняты «по факту» — двое в одну клетку не встанут.
            // Постройки не существа: не двигаются и урона не получают.
            A.snowballShift = function snowballShift(trap, side) {
                const col = trap.col;
                const list = B.units.filter((v) => v.col === col && v.def.type === "unit");
                const order = shuffle(list.slice());
                const moved = [];
                for (const v of order) {
                    if (!B.units.includes(v)) continue;
                    const dirs = shuffle([[-1, 0], [1, 0], [0, -1], [0, 1]]);
                    let dest = null;
                    for (const [dc, dr] of dirs) {
                        const c2 = v.col + dc, r2 = v.row + dr;
                        if (c2 < 0 || c2 >= GRID || r2 < 0 || r2 >= GRID) continue;
                        if (unitAt(c2, r2)) continue;
                        dest = [c2, r2];
                        break;
                    }
                    if (!dest) continue; // кругом занято — с места не сдвинуть
                    v.lastMoveDir = [dest[0] - v.col, dest[1] - v.row]; // W65: вход
                    v.col = dest[0];
                    v.row = dest[1];
                    const p = cellXY(v.col, v.row);
                    glide(v, p.x, p.y);
                    moved.push(v);
                }
                // сдвиг — перемещение: чужие ловушки на новых клетках срабатывают
                for (const v of moved) if (B.units.includes(v)) triggerCellTraps(v);
                // W381: урон ряду — по 0.2с между разными целями (по
                // сдвинувшимся существам исходного столбца, как раньше)
                const list2 = list.slice();
                let si = 0;
                A.paceSeries(() => {
                    for (;;) {
                        if (si >= list2.length) return null;
                        const v = list2[si++];
                        if (!B.units.includes(v)) continue;
                        return { key: v, run: () => {
                            if (!B.units.includes(v)) return;
                            const p = cellXY(v.col, v.row);
                            fxEvent("ice", { x: p.x, y: p.y - 8, scale: 0.72 });
                            damageUnit(v,
                                (trap.def.trap.amount || 2) + altarBonus(side),
                                null, "acid");
                        } };
                    }
                }, { ctx: { hint: A.fxHint, spell: A.spellCasting,
                    castSide: A.castSide }, finish: () => {
                    refreshHud();
                    checkEnd();
                } });
            };

            // «Гидроудар» (wis99): сдвиг на 1 клетку БЛИЖЕ К СВОЕЙ базе
            // (игрок — row+1, враг — row−1), только если там пусто.

            // «Гидроудар» (wis99): сдвиг на 1 клетку БЛИЖЕ К СВОЕЙ базе
            // (игрок — row+1, враг — row−1), только если там пусто.
            A.pushTowardBase = function pushTowardBase(u) {
                if (!u || !B.units.includes(u) || u.def.type !== "unit") return false;
                const dr = u.side === "p" ? 1 : -1;
                const r2 = u.row + dr;
                if (r2 < 0 || r2 >= GRID || unitAt(u.col, r2)) return false;
                u.lastMoveDir = [0, dr]; // W65: направление входа
                u.row = r2;
                const p = cellXY(u.col, u.row);
                glide(u, p.x, p.y);
                fxEvent("ice", { x: p.x, y: p.y - 10, scale: 0.7 });
                sfx("step");
                triggerCellTraps(u); // втолкнули на ловушку — она срабатывает
                return true;
            };

            // «Путь одуванчиков» (gh253, W65, спека юзера): ловушка на
            // пустую клетку — вошедшее на неё ЛЮБОЕ существо делает
            // последовательные перемещения, пока не окажется перед
            // препятствием: существо ВЛАДЕЛЬЦА ловушки — в том же
            // направлении, в котором вошло, существо ПРОТИВНИКА — в
            // противоположном. Направление входа — u.lastMoveDir, его
            // ставят все точки перемещений (W65): марш, Скорость, прыжок
            // портала, толчок Тракта, переносы, сдвиги ловушками. Серия —
            // одно перемещение-событие: в конце afterMoved (ловушки новой
            // клетки — возможна цепочка одуванчиков, «Тракт», лабиринт,
            // лечение героя «Долгая прогулка» — один раз за серию)
            A.dandelionPathAct = function dandelionPathAct(trap, side, u) {
                if (!B.units.includes(u) || u.def.type !== "unit") return;
                const dir = u.lastMoveDir && (u.lastMoveDir[0] || u.lastMoveDir[1])
                    ? u.lastMoveDir : [0, u.side === "p" ? -1 : 1];
                let [dc, dr] = dir;
                if (u.side !== side) { dc = -dc; dr = -dr; } // чужое — разворот
                let steps = 0;
                for (;;) {
                    const nc = u.col + dc, nr = u.row + dr;
                    if (nc < 0 || nc >= GRID || nr < 0 || nr >= GRID) break; // край
                    if (unitAt(nc, nr)) break; // препятствие — стоим перед ним
                    u.col = nc;
                    u.row = nr;
                    steps++;
                }
                if (!steps) return; // впереди сразу препятствие — остаётся
                const p = cellXY(u.col, u.row);
                glide(u, p.x, p.y);
                setWalk(u, true,
                    dc < 0 ? "walk_left" : dc > 0 ? "walk_right" : undefined);
                sfx("step");
                u.lastMoveDir = [dc, dr];
                afterMoved(u); // доехал: ловушки новой клетки и хуки перемещения
            };

            // «Засека» (gh260, W73, спека юзера): залп ПОСТРОЕК владельца
            // ловушки — все его постройки применяют свой «Выстрел», как
            // будто они переместились; у постройки без выстрела —
            // виртуальный «Выстрел 1». Зеркало «Неба в стрелах» (gh258)
            // для построек: «Осадная башня» стреляет своим siegeShot
            // (уничтожение вражеской постройки в колонке), остальным
            // archerShot с forced=1 (колчанная — своим усиленным выстрелом).
            // Порядок залпа — от передних рядов к задним (снапшот поля):
            // передняя башня убивает блокирующего, стрела задней летит
            // дальше; гибель постройки от контр-эффектов не снимает залп
            // с остальных
            A.bldVolleyAct = function bldVolleyAct(side) {
                const own = B.units.filter((u) => u.side === side
                    && u.def.type === "building");
                own.sort((a, b) => side === "p" ? a.row - b.row : b.row - a.row);
                for (const b of own) {
                    if (!B.units.includes(b)) continue;
                    if (b.def.siegeShot) { siegeShot(b); continue; } // «Осадная башня»: свой выстрел
                    archerShot(b, (b.quiverBonus || 0) > 0 ? undefined : 1);
                }
                refreshHud();
                checkEnd();
            };

            // Эффект сработавшей ловушки на клетке (отделён от поиска ловушки —
            // «Роща лоз» применяет его дважды); u — существо, наступившее на неё.
            // W59 (юзер): срабатывание ловушки на существе — Blunt hit.
            // Обёртка ставит подсказку источника урона на весь эффект;
            // «Тёмные цепи» снимают её перед атаками своих существ (это
            // атаки существ, не урон ловушки)
            A.applyCellTrap = function applyCellTrap(trap, side, u) {
                A.fxHint = "trap";
                // W284: урон сработавшей ловушки — урон её КАРТЫ (Таннар
                // усиливает его счётчиками стихий ловушки)
                A.dmgSrcStack.push({ side, def: trap.def });
                try {
                    applyCellTrapRaw(trap, side, u);
                } finally {
                    A.dmgSrcStack.pop();
                    A.fxHint = null;
                }
            };
            A.applyCellTrapRaw = function applyCellTrapRaw(trap, side, u) {
                if (trap.def.trap.effect === "fateThorns") {
                    // «Гадание на колючках» (grw313, W235 — спека юзера):
                    // владелец смотрит верхние 6 карт своей колоды и выбирает
                    // 1 карту Ловушки; её эффект применяется к вошедшему
                    // существу (или на поле, если ловушка не про существо)
                    fateThornsAct(trap, side, u);
                    return;
                }
                if (trap.def.trap.effect === "natureSecrets") {
                    // «Тайны природы» (grw314, W235 — спека юзера):
                    // владелец смотрит верхние 6 карт своей колоды и выбирает
                    // 1 карту Призыва; она бесплатно появляется в пустой
                    // клетке перед вошедшим существом — ближе к базе
                    // владельца ловушки
                    natureSecretsAct(trap, side, u);
                    return;
                }
                if (trap.def.trap.effect === "bldVolley") {
                    // «Засека» (gh260, W73, спека юзера): все ПОСТРОЙКИ
                    // владельца применяют свой «Выстрел», как будто они
                    // переместились; у постройки без выстрела — виртуальный
                    // «Выстрел 1» (bldVolleyAct — зеркало «Неба в стрелах»
                    // для построек)
                    bldVolleyAct(side);
                    return;
                }
                if (trap.def.trap.effect === "dandelionPath") {
                    // «Путь одуванчиков» (gh253, W65, спека юзера): вошедшее
                    // существо едет последовательными шагами до препятствия —
                    // своё владельцу ловушки в том же направлении, в котором
                    // вошло, чужое — в противоположном (dandelionPathAct)
                    dandelionPathAct(trap, side, u);
                    return;
                }
                if (trap.def.trap.effect === "sporeCurse") {
                    // «Призрачные споры» (grw15, W60 юзер): ловушка на
                    // пустой клетке — вошедшее на неё существо врага
                    // получает проклятие: его урон бьёт и СВОЮ базу
                    // (procSpores). Само по себе урона не наносит
                    addSpores(u);
                    refreshHud();
                    checkEnd();
                    return;
                }
                if (trap.def.trap.effect === "elemWrath") {
                    // «Ловушка стихий» (all325, W283 — спека юзера):
                    // вошедшее существо получает «Гнев стихий». Метка несёт
                    // СТОРОНУ владельца ловушки: пока существо на поле боя,
                    // заклинания этой стороны со стихиями, совпадающими со
                    // стихиями существа, стоят на 1⚡ дешевле (effCost —
                    // arenaCards). Повтор на том же существе ничего не
                    // меняет — скидка одна
                    u.elemWrath = side;
                    if (!u.node.getChildByName("elemWrathMark"))
                        u.node.addChild(markNode("elemWrathMark", "wrath", 36, -54));
                    const p2 = cellXY(u.col, u.row);
                    floatText(p2.x, p2.y - 66,
                        "✵ " + GAME_LOC.t("status.elemWrath.name"), 0xdca8f0);
                    fxEvent("buff", { x: p2.x, y: p2.y - 12, scale: 0.8 });
                    punch(u.node);
                    sfx("chpoc");
                    onEffectGain(u); // «Изменённый» (W84): полученный эффект
                    return;
                }
                if (trap.def.trap.effect === "selfDmg") {
                    // «Удар двойника» (tim221, просил юзер): существо
                    // наносит САМО СЕБЕ урон, равный своему параметру
                    // урона. Это не «атака» — хуки атаки (лёд/яд/
                    // сокрушение/руна) не срабатывают; урон идёт через
                    // damageUnit — «Защита 1» и кокон режут как обычно.
                    // После урона ловушка ВОЗВРАЩАЕТСЯ в руку владельца
                    // (юзер) — как и по «Возврату N» трап-тиком
                    const p2 = cellXY(u.col, u.row);
                    floatText(p2.x, p2.y - 84, "⚔↺", 0xe08cd0);
                    punch(u.node);
                    sfx("crash");
                    damageUnit(u, u.curAtk, null, "sword");
                    if (!trap.retReturned) { // «Роща лоз»: повтор не копирует
                        trap.retReturned = true;
                        const tid = cardIdOf(trap.def);
                        if (side === "p") { B.hand.push(tid); layoutHand(); }
                        else B.eHand.push(tid);
                        floatText(p2.x, p2.y - 112,
                            "↩ " + GAME_LOC.t("status.return.name"), 0xc9a0ef);
                        sfx("chpoc");
                    }
                    refreshHud();
                    checkEnd();
                    return;
                }
                if (trap.def.trap.effect === "baseSelfDmg") {
                    // «Возврат опасности» (tim308, спека юзера): НЕЙТРАЛЬНАЯ
                    // ловушка — переместившееся/призванное на клетку ЛЮБОЕ
                    // существо наносит урон СВОЕЙ базе, равный своему
                    // текущему урону. Это не «атака»: хуки ударов (лёд/яд/
                    // сокрушение/руна) не срабатывают; урон идёт штатным
                    // damageBase — «Дома на деревьях» и прочие правила
                    // урона базе работают как всегда
                    const dmg = Math.max(0, u.curAtk || 0);
                    const p2 = cellXY(u.col, u.row);
                    floatText(p2.x, p2.y - 84, "⚔⌂", 0xff9f6e);
                    punch(u.node);
                    sfx("crash");
                    if (dmg > 0) {
                        damageBase(u.side, dmg,
                            u.side === "p"
                                ? { x: 960, y: 840, fill: 0xff5f4e }
                                : { x: 960, y: 60, fill: 0xff8f6e });
                    }
                    refreshHud();
                    checkEnd();
                    return;
                }
                if (trap.def.trap.effect === "massRet") {
                    // «В гуще боя» (tim227, просил юзер): вошедшее существо
                    // и все соседние с ним (верт/гориз) СУЩЕСТВА получают
                    // «Возврат 1». Это НЕ атака и не «Возврат»-заклинание:
                    // уже стоящий счётчик только усиливаем (max) — ловушка
                    // не может отложить чужой «Возврат». Токены (юниты-не-
                    // карты) в руку не возвращаются — их пропускаем
                    const victims = [u, ...B.units.filter((v) => v !== u
                        && !v.token && v.def.type === "unit"
                        && Math.abs(v.col - u.col)
                            + Math.abs(v.row - u.row) === 1)];
                    for (const v of victims) {
                        if (!B.units.includes(v)) continue;
                        v.ret = Math.max(v.ret || 0, 1);
                        returnMarkDraw(v);
                        punch(v.node);
                    }
                    const pr = cellXY(u.col, u.row);
                    floatText(pr.x, pr.y - 96,
                        "↩ " + GAME_LOC.t("status.return.name"), 0xc9a0ef);
                    sfx("chpoc");
                    return;
                }
                if (trap.def.trap.effect === "alliesStrike") {
                    // «Тёмные цепи» (dec127): вошедшее на клетку существо
                    // атакуют ВСЕ соседние СВОИ (хозяйки ловушки) существа —
                    // полной атакой (урон с бонусами + «Сокрушение»/
                    // «Ядовитость»/лёд/толчок, как у доп. атак «Берсерка»).
                    // Соседи бьют в случайном порядке; цель могла умереть
                    // от предыдущего — её не трогают.
                    const allies = shuffle(B.units.filter((v) => v.side === side
                        && v !== u && v.def.type === "unit"
                        && Math.abs(v.col - u.col) + Math.abs(v.row - u.row) === 1));
                    A.fxHint = null; // дальше атаки СУЩЕСТВ — Claw swipe, не урон ловушки
                    // W381: удары нескольких союзников по одной цели — тики
                    // ловушки: пауза 0.2с (ключ — цель u, одна цель у серии)
                    let ai = 0;
                    A.paceSeries(() => {
                        for (;;) {
                            if (ai >= allies.length || !B.units.includes(u))
                                return null;
                            const a = allies[ai++];
                            if (!B.units.includes(a)) continue;
                            return { key: u, run: () => {
                                if (!B.units.includes(u)
                                    || !B.units.includes(a)) return;
                                const ap = cellXY(a.col, a.row);
                                floatText(ap.x, ap.y - 60, "⚔", 0xffb26e);
                                punch(a.node);
                                sfx("crash");
                                const hpBefore = u.hp;
                                damageUnit(u, a.curAtk, a, "sword");
                                crushHit(a, a.curAtk, hpBefore); // «Сокрушение»
                                venomApply(a, u); // «Ядовитость»
                                frostAttack(a, u); // «Снежный элементаль»: −1⚔ цели
                                frostNeighbors(a); // «Старший ледовик»: лёд соседям
                                afterAttackPush(a, u); // «Проросший кабан»
                                vampireHeal(a); // «Вампир»: после атаки
                                triggerAttackTraps(a); // руна: существо атаковало
                                axeStrike(a); // «Лабрис основателя» (wt279, W81)
                            } };
                        }
                    }, { ctx: { hint: null }, finish: () => {
                        refreshHud();
                        checkEnd();
                    } });
                    return;
                }
                if (trap.def.trap.effect === "bubble") {
                    // «Ловушка-пузырь» (wis119): урон существа становится 0
                    // (atkZero — кламп в recalcAuras; «Извлечение духа» снимает)
                    // и противник не может играть карту призыва этого существа,
                    // пока оно на поле боя (спека юзера)
                    u.atkZero = true;
                    u.bubbleBlock = true;
                    recalcAuras();
                    const p2 = cellXY(u.col, u.row);
                    floatText(p2.x, p2.y - 39, "⚔=0", 0x8cd0ef);
                    fxEvent("ice", { x: p2.x, y: p2.y - 8, scale: 0.72 });
                    sfx("chpoc");
                    refreshHud();
                    checkEnd();
                    return;
                }
                if (trap.def.trap.effect === "freezeSplash") {
                    // «Ледяные кандалы»: только враги хозяина ловушки —
                    // существо-активатор и его вражеские соседи (верт/гориз)
                    freezeSplash(u, side, trap.def.trap.freeze || 2);
                    refreshHud();
                    checkEnd();
                    return;
                }
                if (trap.def.trap.effect === "rowShift") {
                    // «Снежный ком»: весь вертикальный ряд сдвигается и получает 2
                    snowballShift(trap, side);
                    return;
                }
                if (trap.def.trap.effect === "cellDebuff") {
                    // «Шипастые лозы» (grw4): существо на клетке теряет 1 урона
                    // и 1 жизни; не пережило шипы — гибнет (не «урон», но смерть)
                    u.bonusAtk = (u.bonusAtk || 0) - (trap.def.trap.atk || 1);
                    recalcAuras();
                    u.hp -= (trap.def.trap.hp || 1);
                    const hn = u.node.getChildByName("hp");
                    if (hn) hn.text = String(Math.max(0, u.hp));
                    sfx("mine");
                    if (u.hp <= 0) killUnit(u, null);
                    refreshHud();
                    checkEnd();
                    return;
                }
                if (trap.def.trap.effect === "timeTrap") {
                    // «Ловушка времени» (tim207, просил юзер): существо
                    // убирается с поля БЕЗ каскадов смерти (это не гибель)
                    // и получает «Сдвиг 4» (W355; было 2) — вернётся на эту
                    // клетку в начале
                    // хода своего владельца, когда счётчик истечёт (клетка
                    // занята — значок ждёт с нулём). «Машина времени» НЕ
                    // снижает этот «Сдвиг»: от ловушки он идёт на существо
                    // ПРОТИВНИКА ловушки — не «карта вашей стороны» (поправка
                    // юзера). Эффекты и параметры сбрасываются: оно заново
                    // призывается из своей карты (свежий addUnit)
                    const id = cardIdOf(u.def);
                    const wasToken = !!u.token;
                    const us = u.side;
                    const cell = { col: u.col, row: u.row };
                    const left = trap.def.trap.delay || 2;
                    removeUnit(u);
                    soulRiverLeave(u); // «Река душ» (W82): ушёл в «Сдвиг» — покинул поле
                    const p2 = cellXY(cell.col, cell.row);
                    floatText(p2.x, p2.y - 66,
                        "⏳ " + GAME_LOC.t("status.delay.name"), 0xc9a0ef);
                    sfx("mine");
                    if (left > 0) {
                        delayPlace(us, id, cell.col, cell.row,
                            { token: wasToken, left });
                    }
                    refreshHud();
                    checkEnd();
                    return;
                }
                if (trap.def.trap.effect === "ghostGrave") {
                    // «Гримуар духов» (dec152): вошедшее существо противника
                    // уничтожается, на его клетке является Призрак 2/1
                    // (жетон ghost) стороны-хозяйки ловушки
                    const p2 = cellXY(u.col, u.row);
                    killUnit(u, null);
                    floatText(p2.x, p2.y - 45, "☠", 0xef9f8c);
                    if (!unitAt(u.col, u.row))
                        addUnit(side, "ghost", u.col, u.row, { token: true });
                    floatText(p2.x, p2.y - 108,
                        GAME_LOC.t("card.ghost.name"), 0xb7d0ef);
                    sfx("chpoc");
                    refreshHud();
                    checkEnd();
                    return;
                }
                if (trap.def.trap.effect === "necroArmor") {
                    // «Доспех царства» (nec283, W82 — спека юзера): вошедшее
                    // ЛЮБОЕ существо (нейтральная ловушка) получает +3 урона
                    // и −2 жизни (+3/−2); не пережило доспех — гибнет.
                    // Стат-мод, не «урон»: Щиты/Ответ и пр. не ловят
                    u.bonusAtk = (u.bonusAtk || 0) + 3;
                    recalcAuras();
                    const an = u.node.getChildByName("atk");
                    if (an) an.text = String(u.curAtk);
                    u.hp -= 2;
                    const hn = u.node.getChildByName("hp");
                    if (hn) hn.text = String(Math.max(0, u.hp));
                    const p2 = cellXY(u.col, u.row);
                    floatText(p2.x, p2.y - 60, "+3⚔ −2♥", 0xc79af0);
                    punch(u.node);
                    fxEvent("buff", { x: p2.x, y: p2.y - 12, scale: 0.7 });
                    onBuff(u, 3, -2); // «Белая пуща» (W61): единый хук усиления
                    sfx("chpoc");
                    if (u.hp <= 0) killUnit(u, null);
                    refreshHud();
                    checkEnd();
                    return;
                }
                if (trap.def.trap.effect === "realityRift") {
                    // «Пролом реальности» (wt276, W81 — спека юзера):
                    // вошедшее ЛЮБОЕ существо умирает, а его карта призыва
                    // ИЗЫМАЕТСЯ из игры до конца боя — из сброса владельца
                    // (штатное место карты после розыгрыша), не хватило —
                    // из колоды; в руку владельца не лезем (там могут быть
                    // другие копии). «Ремонт» перехватил смерть — существо
                    // вернулось живым, карту не изымаем. Жетоны (Сервитор
                    // и пр.) карт призыва не имеют — изымать нечего
                    const p2 = cellXY(u.col, u.row);
                    const died = killUnit(u, null);
                    floatText(p2.x, p2.y - 45, "☠", 0xef9f8c);
                    if (died) {
                        const id = cardIdOf(u.def);
                        const sideU = u.side;
                        const discard = sideU === "p" ? B.discard : B.eDiscard;
                        const deck = sideU === "p" ? B.deck : B.eDeck;
                        const di = discard.indexOf(id);
                        if (di >= 0) discard.splice(di, 1);
                        else {
                            const ki = deck.indexOf(id);
                            if (ki >= 0) deck.splice(ki, 1);
                        }
                        floatText(p2.x, p2.y - 108,
                            "✂ " + GAME_LOC.t(`card.${id}.name`), 0x9a8ce8);
                        refreshHud();
                    }
                    sfx("crash");
                    refreshHud();
                    checkEnd();
                    return;
                }
                if (trap.def.trap.effect === "darkOffering") {
                    // «Посвящение тьме» (dec154): вошедшее существо
                    // противника уничтожается, затем ХОЗЯЙКА ловушки
                    // разыгрывает существо с руки в эту клетку БЕЗ траты
                    // энергии (первая юнит-карта руки — как у «Выросших
                    // духов»; запрет «Ловушки-пузыря» уважаем). Клетку
                    // успели занять (возврат героя) — разыграть некуда
                    const p2 = cellXY(u.col, u.row);
                    killUnit(u, null);
                    floatText(p2.x, p2.y - 45, "☠", 0xef9f8c);
                    const hand = side === "p" ? B.hand : B.eHand;
                    const discard = side === "p" ? B.discard : B.eDiscard;
                    const i = hand.findIndex((id) =>
                        CARDS[id] && CARDS[id].type === "unit"
                        && !costBanned(id)); // W347: запрещённую стоимость не играем
                    if (i >= 0 && !unitAt(u.col, u.row)
                        && !bubbleBlocked(side, hand[i])) {
                        const cardId = hand.splice(i, 1)[0];
                        discard.push(cardId);
                        noteDiscard(1, side, [cardId]);
                        addUnit(side, cardId, u.col, u.row);
                        floatText(p2.x, p2.y - 108,
                            GAME_LOC.t(`card.${cardId}.name`), 0xb7d0ef);
                    }
                    sfx("chpoc");
                    refreshHud();
                    checkEnd();
                    return;
                }
                if (trap.def.trap.effect === "tarStatue") {
                    // «Смоляная статуя» (dec155): вошедшее существо −4⚔
                    // навсегда (урон не ниже нуля — кламп recalcAuras) и
                    // метка tarMark: пока оно живо, соседние (верт/гориз)
                    // СУЩЕСТВА ЕГО ЖЕ стороны («существа противника» со
                    // стороны владельца карты) всегда имеют −2⚔ (аура
                    // tarMark в recalcAuras)
                    u.bonusAtk = (u.bonusAtk || 0) - 4;
                    u.tarMark = true;
                    recalcAuras();
                    const p2 = cellXY(u.col, u.row);
                    floatText(p2.x, p2.y - 39, "−4⚔", 0xef9f8c);
                    fxEvent("debuff", { x: p2.x, y: p2.y - 12, scale: 0.72 });
                    punch(u.node);
                    sfx("mine");
                    refreshHud();
                    checkEnd();
                    return;
                }
                if (trap.def.trap.effect === "ambush") {
                    // «Гоблинская засада»: в каждой пустой соседней (верт/гориз)
                    // клетке появляется Гоблин 2/2 стороны-хозяйки ловушки
                    for (const [dc, dr] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
                        const c2 = trap.col + dc, r2 = trap.row + dr;
                        if (c2 < 0 || c2 >= GRID || r2 < 0 || r2 >= GRID) continue;
                        if (unitAt(c2, r2)) continue;
                        addUnit(side, trap.def.trap.spawn, c2, r2, { token: true });
                    }
                    refreshHud();
                    checkEnd();
                    return;
                }
                if (trap.def.trap.effect === "confuse") {
                    // «Путь грибов»: существо получает «Запутанность 2» — два
                    // своих хода вместо марша пятится к своей базе (просил юзер)
                    addConfusion(u, trap.def.trap.turns || 2);
                    refreshHud();
                    checkEnd();
                    return;
                }
                if (trap.def.trap.effect === "entangle") {
                    // «Опутывание корнями» (grw35): существо получает «Опутывание
                    // 3» — три своих хода пропускает перемещение (атака по
                    // стоящему впереди врагу остаётся)
                    addEntangle(u, trap.def.trap.entangle || 3);
                    refreshHud();
                    checkEnd();
                    return;
                }
                if (trap.def.trap.effect === "ancestor") {
                    // «Дух предка» (grw12): в пустой клетке перед ловушкой
                    // (ближе к базе хозяина) является Медведь 3/5. Сначала
                    // колонка ловушки, не хватило — соседние; всё занято —
                    // предок не явился
                    const dr = side === "p" ? 1 : -1;
                    let spot = null;
                    for (const c2 of [trap.col, trap.col - 1, trap.col + 1]) {
                        if (c2 < 0 || c2 >= GRID) continue;
                        for (let r2 = trap.row + dr; r2 >= 0 && r2 < GRID; r2 += dr) {
                            if (!unitAt(c2, r2)) { spot = [c2, r2]; break; }
                        }
                        if (spot) break;
                    }
                    if (spot) addUnit(side, trap.def.trap.spawn, spot[0], spot[1], { token: true });
                    refreshHud();
                    checkEnd();
                    return;
                }
                if (trap.def.trap.effect === "honorAmbush") {
                    // «Засадный отряд» (hon346, спека юзера): в пустую клетку
                    // перед ловушкой (ближе к базе хозяина — как «Дух предка»)
                    // призывается СЛУЧАЙНОЕ существо стоимостью ≤ 3 из КОЛОДЫ
                    // хозяина (карта из колоды в сброс, призыв штатный addUnit)
                    const dr = side === "p" ? 1 : -1;
                    let spot = null;
                    for (const c2 of [trap.col, trap.col - 1, trap.col + 1]) {
                        if (c2 < 0 || c2 >= GRID) continue;
                        for (let r2 = trap.row + dr; r2 >= 0 && r2 < GRID; r2 += dr) {
                            if (!unitAt(c2, r2)) { spot = [c2, r2]; break; }
                        }
                        if (spot) break;
                    }
                    const deck = side === "p" ? B.deck : B.eDeck;
                    const discard = side === "p" ? B.discard : B.eDiscard;
                    const pool = deck.map((id) => ({ id, def: CARDS[id] }))
                        .filter((x) => x.def && x.def.type === "unit"
                            && (x.def.cost || 0) <= 3);
                    if (spot && pool.length) {
                        const pick = pool[(Math.random() * pool.length) | 0];
                        deck.splice(deck.indexOf(pick.id), 1);
                        discard.push(pick.id);
                        noteDiscard(1, side, [pick.id]);
                        addUnit(side, pick.id, spot[0], spot[1]);
                        const p2 = cellXY(spot[0], spot[1]);
                        floatText(p2.x, p2.y - 108,
                            GAME_LOC.t(`card.${pick.id}.name`), 0xb7d0ef);
                        sfx("chpoc");
                    }
                    refreshHud();
                    checkEnd();
                    return;
                }
                if (trap.def.trap.effect === "tarKettles") {
                    // «Котлы со смолой» (hon191): все ВРАГИ (W375: чужие
                    // существа, свои не страдают) впритык перед базой
                    // ВЛАДЕЛЬЦА ловушки (ряд у базы: игрок — последний
                    // ряд, противник — первый) получают 4 урона
                    // (+ аура алтаря, как у клеточных уронных ловушек);
                    // постройки — не существа (W73: под «Лесным оплотом»
                    // считаются — effCreature)
                    const baseRow = side === "p" ? GRID - 1 : 0;
                    // W381: тики по разным врагам ряда — с паузой 0.2с
                    const list = B.units.slice().filter((v) => v.row === baseRow
                        && v.side !== side && effCreature(v));
                    let idx = 0;
                    A.paceSeries(() => {
                        for (;;) {
                            if (idx >= list.length) return null;
                            const v = list[idx++];
                            if (!B.units.includes(v)) continue;
                            return { key: v, run: () => {
                                if (!B.units.includes(v)) return;
                                damageUnit(v,
                                    (trap.def.trap.amount || 4) + altarBonus(side),
                                    null, "acid");
                            } };
                        }
                    }, { ctx: { hint: A.fxHint, spell: A.spellCasting,
                        castSide: A.castSide }, finish: () => {
                        refreshHud();
                        checkEnd();
                    } });
                    return;
                }
                if (trap.def.trap.effect === "magmaPool") {
                    // «Лужи магмы» (sg248, W57): вошедшее существо получает
                    // 1 урон (+ аура алтаря, как у клеточных уронных ловушек);
                    // ВЫЖИЛО — ловушка не исчезает, а переезжает в случайную
                    // пустую клетку поля боя (спека юзера); погибло — исчезает
                    // (уже снята из B.traps в triggerCellTraps)
                    damageUnit(u, (trap.def.trap.amount || 1) + altarBonus(side),
                        null, "acid");
                    // из «Гадания на колючках» (W235) карта НЕ ставится на
                    // поле — переезд не нужен, только эффект урона
                    if (!trap.__fromDeck && B.units.includes(u))
                        relocateMagma(trap, side);
                    refreshHud();
                    checkEnd();
                    return;
                }
                if (trap.def.trap.effect === "cellDmgSides") {
                    // «В котёл!» (dstr298, W100 — спека юзера): вошедшее
                    // существо и существа СЛЕВА И СПРАВА от него получают
                    // 1 урон (+ аура алтаря, как у клеточных уронных
                    // ловушек). Соседи — только по горизонтали той же
                    // строки (col±1), обе стороны — в спеке «существа»
                    // без уточнения чьих
                    // W381: вошедшее существо, затем соседи — по 0.2с между
                    // разными целями
                    const dmg0 = (trap.def.trap.amount || 1);
                    let first = true, list = null, idx = 0;
                    A.paceSeries(() => {
                        if (first) {
                            first = false;
                            list = B.units.slice().filter((v) => v !== u
                                && v.row === u.row
                                && Math.abs(v.col - u.col) === 1);
                            return { key: u, run: () => {
                                if (!B.units.includes(u)) return;
                                damageUnit(u, dmg0 + altarBonus(side), null, "acid");
                            } };
                        }
                        for (;;) {
                            if (idx >= list.length) return null;
                            const v = list[idx++];
                            if (!B.units.includes(v)) continue;
                            return { key: v, run: () => {
                                if (!B.units.includes(v)) return;
                                damageUnit(v, dmg0 + altarBonus(side), null, "acid");
                            } };
                        }
                    }, { ctx: { hint: A.fxHint, spell: A.spellCasting,
                        castSide: A.castSide }, finish: () => {
                        refreshHud();
                        checkEnd();
                    } });
                    return;
                }
                // «Яма-ловушка» (hon167): урон = МЕНЬШЕМУ из урона и жизней
                // вошедшего существа (спека юзера) — сумму задаёт само
                // существо, аура алтаря не добавляется
                const dmg0 = trap.def.trap.effect === "cellDmgMin"
                    ? Math.min(u.curAtk, u.hp)
                    : trap.def.trap.amount + altarBonus(side);
                // W381: урон вошедшему, затем сплэш соседям — с паузой 0.2с
                // между разными целями (у ловушек без splash соседей не
                // задевает; W375: сплэш только по врагам)
                let first = true, list = null, idx = 0;
                A.paceSeries(() => {
                    if (first) {
                        first = false;
                        list = trap.def.trap.splash
                            ? B.units.slice().filter((v) => v !== u
                                && v.side !== side
                                && Math.abs(v.col - u.col)
                                    + Math.abs(v.row - u.row) === 1)
                            : [];
                        return { key: u, run: () => {
                            if (!B.units.includes(u)) return;
                            damageUnit(u, dmg0, null, "acid");
                        } };
                    }
                    for (;;) {
                        if (idx >= list.length) return null;
                        const v = list[idx++];
                        if (!B.units.includes(v)) continue;
                        return { key: v, run: () => {
                            if (!B.units.includes(v)) return;
                            damageUnit(v, trap.def.trap.splash + altarBonus(side),
                                null, "acid");
                        } };
                    }
                }, { ctx: { hint: A.fxHint, spell: A.spellCasting,
                    castSide: A.castSide }, finish: () => {
                    refreshHud();
                    checkEnd();
                } });
            };

            // ── W235: «Гадание на колючках» (grw313) и «Тайны природы»
            // (grw314) — НЕЙТРАЛЬНЫЕ клеточные ловушки. Верхние N карт
            // колоды ВЛАДЕЛЬЦА снимаются для просмотра; выбранная карта
            // уходит в сброс (313) или сразу играется (314), остаток
            // возвращается наверх колоды в прежнем порядке. «Ученик эльфов»
            // (grw312) срабатывает на сам факт просмотра — deckLooked.
            A.fateThornsAct = function fateThornsAct(trap, side, u) {
                if (!B || !u || !B.units.includes(u)) return false;
                const deck = side === "p" ? B.deck : B.eDeck;
                if (!deck.length) return false;
                const n = Math.min(trap.def.trap.seek || 6, deck.length);
                const top = deck.splice(deck.length - n, n); // верх — конец массива
                deckLooked(side);
                const isTrap = (id) => !!CARDS[id] && CARDS[id].type === "trap";
                if (!top.some(isTrap)) {
                    deck.push(...top);
                    return false; // ловушек в верхних картах нет — эффект пуст
                }
                if (side === "p" && B.phase === "player"
                    && !B.picking && !B.stopped) {
                    const ok = openDeckPickPanel({
                        side, top, filter: isTrap,
                        titleKey: "fate.title", hintKey: "fate.hint",
                        onPick: (id) => fateThornsApply(side, id, u),
                    });
                    if (!ok) deck.push(...top);
                    return ok;
                }
                // ИИ или не свой ход — лучшая ловушка по силе/добиванию
                let best = null, bestScore = -Infinity;
                for (const id of top) {
                    if (!isTrap(id)) continue;
                    const sc = trapCardScore(CARDS[id], u, side);
                    if (sc > bestScore) { bestScore = sc; best = id; }
                }
                if (best && !(u.side === side && bestScore < 0)) {
                    const bi = top.lastIndexOf(best);
                    if (bi >= 0) top.splice(bi, 1);
                    if (top.length) deck.push(...top);
                    fateThornsApply(side, best, u);
                    return true;
                }
                deck.push(...top);
                return false; // своему существу — только полезную, иначе пропуск
            };
            // Оценка карты-ловушки для «Гадания»: сила карты + добивание
            // вошедшего существа (ИИ выбирает лучшую из верхних 6).
            A.trapCardScore = function trapCardScore(def, u, side) {
                let sc = A.aiCardPower ? A.aiCardPower(def, side) : 1 + (def.cost || 0);
                const tr = def.trap || {};
                const dmg = tr.amount || 0;
                // своё существо на своей ловушке: вредные и бесполезные ему
                // эффекты не выбираем (ИИ пропустит эффект, как игрок кнопкой
                // «Пропустить»). freezeSplash (W422) — только по существам
                // противника: своё существо ловушку не активирует, эффекта 0
                const hurts = ["cellDmg", "cellDmgAll", "cellDmgMin",
                    "cellDmgSides", "selfDmg", "baseSelfDmg", "cellDebuff",
                    "entangle", "confuse", "freezeSplash", "rowShift",
                    "alliesStrike", "realityRift", "ghostGrave",
                    "timeTrap", "magmaPool", "bldVolley", "sporeCurse"];
                if (u && u.side === side && hurts.includes(tr.effect)) sc -= 6;
                if (u && u.def && u.def.type === "unit") {
                    if (tr.effect === "cellDmg" || tr.effect === "cellDmgAll"
                        || tr.effect === "cellDmgSides") {
                        sc += dmg * 0.35;
                        if (u.hp <= dmg + altarBonus(side)) sc += 4;
                    } else if (tr.effect === "cellDmgMin") {
                        const d = Math.min(u.curAtk, u.hp);
                        sc += d * 0.35;
                        if (u.hp <= d) sc += 4;
                    } else if (tr.effect === "selfDmg") {
                        sc += u.curAtk * 0.25;
                        if (u.hp <= u.curAtk) sc += 4;
                    } else if (tr.effect === "baseSelfDmg") {
                        sc += u.curAtk * 0.2;
                    } else if (tr.effect === "ghostGrave"
                        || tr.effect === "realityRift") {
                        sc += 3;
                    } else if (tr.effect === "timeTrap") {
                        sc += 2;
                    } else if (tr.effect === "confuse" || tr.effect === "entangle"
                        || tr.effect === "bubble" || tr.effect === "cellDebuff") {
                        sc += 1;
                    } else if (tr.effect === "freezeSplash"
                        || tr.effect === "rowShift" || tr.effect === "tarKettles"
                        || tr.effect === "alliesStrike") {
                        sc += 1.2;
                    } else if (tr.effect === "ambush"
                        || tr.effect === "ancestor"
                        || tr.effect === "honorAmbush") {
                        sc += 1.0;
                    } else if (tr.effect === "castRandom") {
                        sc += 0.5;
                    }
                }
                return sc;
            };
            // Выбранная карта-ловушка — в сброс владельца, её эффект
            // применяется к вошедшему существу (или на поле, если эффект
            // не про существо — см. applyTrapCardOnUnit).
            A.fateThornsApply = function fateThornsApply(side, cardId, u) {
                const def = CARDS[cardId];
                if (!B || !def || def.type !== "trap") return false;
                const disc = side === "p" ? B.discard : B.eDiscard;
                disc.push(cardId);
                noteDiscard(1, side, [cardId]);
                logPlay(side, cardId, u && B.units.includes(u)
                    ? { u } : { cell: true }, "trap");
                const p = u && B.units.includes(u)
                    ? cellXY(u.col, u.row) : { x: 960, y: 520 };
                floatText(p.x, p.y - 96,
                    "? " + GAME_LOC.t(`card.${cardId}.name`), 0xe08cd0);
                sfx("mine");
                if (u && B.units.includes(u)) applyTrapCardOnUnit(side, def, u);
                refreshHud();
                checkEnd();
                return true;
            };
            // Применение эффекта ЛЮБОЙ карты-ловушки к существу. Клеточные
            // эффекты идут общим applyCellTrapRaw (у него уже есть ветки
            // урона/статусов/смерти/призывов); руна кастует заклинание;
            // ловушки-события без текущего триггера (отмены, приманка,
            // переговоры, засада на постройке, гарнизон, абсолютная защита)
            // молчат — в спеке эффект применяется, только если ему есть к
            // чему примениться.
            A.applyTrapCardOnUnit = function applyTrapCardOnUnit(side, def, u) {
                if (!B || !def || !u || !B.units.includes(u)) return false;
                const tr = def.trap || {};
                const synth = { def, col: u.col, row: u.row, unit: null,
                    ret: 0, __fromDeck: true };
                if (tr.effect === "fateThorns")
                    return fateThornsAct(synth, side, u);
                if (tr.effect === "natureSecrets")
                    return natureSecretsAct(synth, side, u);
                if (tr.effect === "castRandom") {
                    castRandomSpell(side, u);
                    return true;
                }
                const eventOnly = ["lure", "counterSpell", "counterSummon",
                    "counterBuilding", "counterTrap", "reflectSpell",
                    "ambushRise", "grandParley", "garrisonRise", "absGuard",
                    "rowDmg", "honorAmbush"];
                if (eventOnly.includes(tr.effect)) return false;
                applyCellTrap(synth, side, u);
                return true;
            };
            // «Тайны природы» (grw314): верхние 6 карт колоды владельца —
            // выбрать 1 Призыв и разыграть его в пустую клетку ПЕРЕД
            // вошедшим существом, ближе к базе владельца ловушки
            // (игрок — row+1, враг — row−1; как «Дух предка»).
            A.natureSecretsAct = function natureSecretsAct(trap, side, u) {
                if (!B || !u || !B.units.includes(u)) return false;
                const deck = side === "p" ? B.deck : B.eDeck;
                if (!deck.length) return false;
                const n = Math.min(trap.def.trap.seek || 6, deck.length);
                const top = deck.splice(deck.length - n, n); // верх — конец массива
                deckLooked(side);
                const isUnit = (id) => !!CARDS[id] && CARDS[id].type === "unit";
                const canPlace = (id) => isUnit(id) && !bubbleBlocked(side, id);
                const dr = side === "p" ? 1 : -1;
                const cell = { col: u.col, row: u.row + dr };
                const cellOk = cell.row >= 0 && cell.row < GRID
                    && !unitAt(cell.col, cell.row);
                if (!cellOk || !top.some(canPlace)) {
                    deck.push(...top);
                    return false; // некуда ставить / нет призыва — эффект пуст
                }
                if (side === "p" && B.phase === "player"
                    && !B.picking && !B.stopped) {
                    const ok = openDeckPickPanel({
                        side, top, filter: canPlace,
                        titleKey: "secrets.title", hintKey: "secrets.hint",
                        onPick: (id) => natureSecretsApply(side, id, u, cell),
                    });
                    if (!ok) deck.push(...top);
                    return ok;
                }
                // ИИ или не свой ход — лучший призыв из верхних 6
                let best = null, bestScore = -Infinity;
                for (const id of top) {
                    if (!canPlace(id)) continue;
                    const sc = A.aiCardPower
                        ? A.aiCardPower(CARDS[id], side) : (CARDS[id].cost || 0);
                    if (sc > bestScore) { bestScore = sc; best = id; }
                }
                if (best) {
                    const bi = top.lastIndexOf(best);
                    if (bi >= 0) top.splice(bi, 1);
                    if (top.length) deck.push(...top);
                    natureSecretsApply(side, best, u, cell);
                    return true;
                }
                deck.push(...top);
                return false;
            };
            A.natureSecretsApply = function natureSecretsApply(side, cardId, u, cell) {
                const def = CARDS[cardId];
                if (!B || !def || def.type !== "unit") return false;
                const deck = side === "p" ? B.deck : B.eDeck;
                if (!cell || cell.row < 0 || cell.row >= GRID
                    || unitAt(cell.col, cell.row) || bubbleBlocked(side, cardId)) {
                    deck.push(cardId); // ставить некуда — карта обратно наверх
                    return false;
                }
                addUnit(side, cardId, cell.col, cell.row);
                const p = cellXY(cell.col, cell.row);
                floatText(p.x, p.y - 96,
                    GAME_LOC.t(`card.${cardId}.name`), 0xb7d0ef);
                sfx("chpoc");
                refreshHud();
                checkEnd();
                return true;
            };

            // «Лужи магмы» (sg248): переезд СРАБОТАВШЕЙ ловушки в случайную
            // пустую клетку поля боя (жертва выжила — спека юзера). Пустая =
            // нет существ и ни чьих ловушек; свободных клеток нет — ловушка
            // исчезает (не возвращается в B.traps)
            A.relocateMagma = function relocateMagma(trap, side) {
                const free = [];
                for (let r = 0; r < GRID; r++)
                    for (let c = 0; c < GRID; c++)
                        if (!unitAt(c, r)
                            && !B.traps.p.some((t) => t.col === c && t.row === r)
                            && !B.traps.e.some((t) => t.col === c && t.row === r))
                            free.push([c, r]);
                if (!free.length) return;
                const [c2, r2] = free[(Math.random() * free.length) | 0];
                B.traps[side].push({ def: trap.def, col: c2, row: r2,
                    unit: null, ret: trap.ret || 0 });
                redrawTraps();
                const p = cellXY(c2, r2);
                floatText(p.x, p.y - 66, "?!", 0xe08cd0);
                fxEvent("seal", { x: p.x, y: p.y + 8,
                    color: 0xe08cd0, scale: 0.85 });
                sfx("mine");
            };

            // «Выстрел 1» (Гоблинский лучник): после перемещения — 1 урон
            // ближайшему существу или строению впереди по вертикали (любой
            // стороны); если вертикаль перед ним пуста — 1 урон базе противника.

            // ── Ловушки ─────────────────────────────────────────────────────────
            // Мины хранят клетку (col/row); руна («Наскальная рунопись») —
            // само существо (unit) и ездит с ним. Лимита ловушек нет (просил юзер).
            // «Битва умов» (wis114) противника: разыгранная ловушка отменяется
            // (зеркало counterSpell/counterSummon). Гейт на ВСЕ пути постановки
            // ловушек картой — рука, колода (руна/водный маг/штормовик),
            // повтор: armTrap зовёт его первым делом.
            A.trapPlayCountered = function trapPlayCountered(side) {
                return !!counterTrapConsume(side === "p" ? "e" : "p", "counterTrap");
            };


            A.armTrap = function armTrap(side, cardId, col, row, unit = null) {
                if (CARDS[cardId] && CARDS[cardId].type === "trap"
                    && trapPlayCountered(side)) return false;
                // «Удар двойника» (tim221): «Возврат 3» — спустя 3 хода
                // после установки ловушка вернётся в руку (trapReturnTick)
                const ret = CARDS[cardId] && CARDS[cardId].returnN || 0;
                B.traps[side].push({ def: CARDS[cardId], col, row, unit, ret });
                redrawTraps();
                const p = unit ? cellXY(unit.col, unit.row) : cellXY(col, row);
                fxEvent("seal", { x: p.x, y: p.y + 8, color: 0xb07ad5, scale: 0.85 });
                sfx("mine");
                // «Опасности парадоксов» (paradox, противник 5-го этажа данжа
                // Времени, просил юзер): ПЕРВАЯ за бой ловушка стороны,
                // разыгранная КАРТОЙ, повторяется в случайную клетку поля боя
                // без траты энергии. Только клеточные (руна вешается на
                // существо — «в случайную клетку» ей нечего ставить; флаг не
                // тратится и дождётся первой клеточной; W60: споры —
                // клеточные, участвуют). Повтор — тот же
                // armTrap: «Битва умов» противника может съесть и повтор,
                // а trapReplay-флаг уже потрачен — рекурсии нет.
                if (!unit) {
                    if (heroAbilityDef(side, "trapReplay")
                        && !B.heroFlags.trapReplay[side]) {
                        B.heroFlags.trapReplay[side] = true;
                        heroAbilUse(side, "trapReplay"); // W124
                        const free = [];
                        for (let r = 0; r < GRID; r++)
                            for (let c = 0; c < GRID; c++)
                                if (!unitAt(c, r) && !B.traps[side].some((t) =>
                                    !t.unit && t.col === c && t.row === r))
                                    free.push([c, r]);
                        if (free.length) {
                            const [c2, r2] = free[(Math.random() * free.length) | 0];
                            armTrap(side, cardId, c2, r2);
                            const p2 = cellXY(c2, r2);
                            floatText(p2.x, p2.y - 66, "?!", 0xe08cd0);
                            fxEvent("seal", { x: p2.x, y: p2.y + 8,
                                color: 0xb07ad5, scale: 0.85 });
                            sfx("mine");
                        }
                    }
                }
                return true;
            };
            // «Устранение аварии» (tim340, W340 — спека юзера): ловушка на
            // пустую клетку — когда умирает СВОЁ существо, в колоде владельца
            // ищутся до 2 карт существ с ТЕМ ЖЕ НАЗВАНИЕМ (id карты, а при
            // разных id с одним именем — по локализованному названию) и
            // разыгрываются БЕЗ траты энергии в пустые случайные клетки
            // ОКОЛО ЕГО БАЗЫ (два ряда, ближайших к базе — nearBaseRows,
            // общее правило W107). Карта уходит из колоды прямо на поле (как
            // «Шаман гоблинов»). «Роща лоз» повторяет эффект — ещё до 2 карт.
            // Колода кончилась/копий нет — эффект пуст, ловушка всё равно
            // снимается (условие срабатывания — гибель, а не поиск)
            A.accidentFixAct = function accidentFixAct(side, trap, dead) {
                if (!B || !B.traps) return;
                trapTriggered(side); // «Зимние духи»/«Путь воды»: сработала ловушка
                const p = cellXY(trap.col, trap.row);
                floatText(p.x, p.y - 60, "?!", 0xe08cd0);
                fxEvent("trap", { x: p.x, y: p.y - 8, scale: 0.9 });
                sfx("mine");
                logPlay(side, cardIdOf(trap.def), null, "trap"); // W195: журнал
                const echo = trapEchoOnce(side); // «Роща лоз»: флаг первого срабатывания
                const deadId = dead && dead.def ? cardIdOf(dead.def) : null;
                const deadName = deadId ? GAME_LOC.t(`card.${deadId}.name`) : null;
                const sameCard = (id) => {
                    const d = CARDS[id];
                    if (!d || d.type !== "unit") return false;
                    if (deadId && id === deadId) return true;
                    return !!deadName
                        && GAME_LOC.t(`card.${id}.name`) === deadName;
                };
                const revive = () => {
                    const deck = side === "p" ? B.deck : B.eDeck;
                    // пустые клетки в двух рядах, БЛИЖАЙШИХ к базе
                    // (nearBaseRows — общее правило «около базы», W107)
                    const free = [];
                    for (const r of nearBaseRows(side)) {
                        for (let c = 0; c < GRID; c++) {
                            if (!unitAt(c, r)) free.push({ c, r });
                        }
                    }
                    if (!free.length) return;
                    for (let n = 0; n < 2; n++) {
                        // карта ищется по имени КАЖДЫЙ раз: призыв мог
                        // перемешать колоду («Шаман»/добор)
                        const i = deck.findIndex((id) => sameCard(id));
                        if (i < 0) break;
                        const id = deck[i];
                        deck.splice(i, 1);
                        const pick = free[(Math.random() * free.length) | 0];
                        free.splice(free.indexOf(pick), 1);
                        addUnit(side, id, pick.c, pick.r);
                        const up = cellXY(pick.c, pick.r);
                        floatText(up.x, up.y - 108,
                            GAME_LOC.t(`card.${id}.name`), 0x9fd489);
                        sfx("chpoc");
                        if (!free.length) break;
                    }
                    refreshHud();
                    checkEnd();
                };
                revive();
                if (echo) revive(); // «Роща лоз»
            };
            A.triggerTraps = function triggerTraps(side, killer, dead) {
                // «Устранение аварии» (tim340, W340): ЛЮБАЯ гибель своего
                // существа (killer — атакующий, может быть null: заклинание,
                // ловушка, своя же карта)
                if (B && B.traps && dead && dead.def
                    && dead.def.type === "unit") {
                    const ai = B.traps[side].findIndex((t) => t.def.trap
                        && t.def.trap.effect === "accidentFix");
                    if (ai >= 0) {
                        const trap = B.traps[side].splice(ai, 1)[0];
                        redrawTraps();
                        accidentFixAct(side, trap, dead);
                    }
                }
                // «при гибели своего существа» — это ловушка-«ряд» (rowDmg);
                // в каталоге её пока нет (задел на будущее). Раньше здесь
                // безусловно снималась ПЕРВАЯ ловушка списка — гибель своего
                // существа молча съедала мину/отмену/руну и давала «Зимним
                // духам» фантомное +1 (баг юзера). Расходуем только rowDmg;
                // ей нужен ряд УБИЙЦЫ — без существа-убийцы ждём
                if (!killer || !killer.def || killer.def.type !== "unit") return;
                const ti = B.traps[side].findIndex((t) => t.def.trap
                    && t.def.trap.effect === "rowDmg");
                if (ti < 0) return;
                const trap = B.traps[side].splice(ti, 1)[0];
                redrawTraps();
                trapTriggered(side); // «Зимние духи»/«Путь воды»: сработала ловушка «при гибели»
                const k = cellXY(killer.col, killer.row);
                floatText(k.x, k.y - 60, "?!", 0xe08cd0);
                fxEvent("trap", { x: k.x, y: k.y - 8, scale: 0.9 });
                if (trap.def.trap.effect === "rowDmg") {
                    const echo = trapEchoOnce(side);
                    const passes = echo ? 2 : 1;
                    let pass = 0, list = [], idx = 0;
                    A.paceSeries(() => {
                        for (;;) {
                            if (idx >= list.length) {
                                if (pass >= passes) return null;
                                pass += 1;
                                list = B.units.filter((v) => v.side !== side
                                    && v.row === killer.row);
                                idx = 0;
                                continue;
                            }
                            const v = list[idx++];
                            if (!B.units.includes(v)) continue;
                            return { key: v, run: () => {
                                if (!B.units.includes(v)) return;
                                damageUnit(v,
                                    trap.def.trap.amount + altarBonus(side),
                                    null, "acid");
                            } };
                        }
                    }, { ctx: { hint: A.fxHint, spell: A.spellCasting,
                        castSide: A.castSide }, finish: () => {
                        refreshHud();
                        checkEnd();
                    } });
                }
            };

            // «Наскальная рунопись»: руна висит на существе — когда ОНО атакует
            // (удар в марш или по базе), владелец руны разыгрывает случайное
            // заклинание из своей колоды без траты энергии (просил юзер). Если
            // заклинание может быть нацелено на атакующего — целит именно в него.

            // «Наскальная рунопись»: руна висит на существе — когда ОНО атакует
            // (удар в марш или по базе), владелец руны разыгрывает случайное
            // заклинание из своей колоды без траты энергии (просил юзер). Если
            // заклинание может быть нацелено на атакующего — целит именно в него.
            A.triggerAttackTraps = function triggerAttackTraps(attacker) {
                if (!attacker || !B.units.includes(attacker)) return;
                for (const side of ["p", "e"]) {
                    const i = B.traps[side].findIndex((tr) =>
                        tr.unit === attacker && tr.def.trap.effect === "castRandom");
                    if (i < 0) continue;
                    B.traps[side].splice(i, 1);
                    redrawTraps();
                    trapTriggered(side); // «Зимние духи»/«Путь воды»: сработала руна
                    const p = cellXY(attacker.col, attacker.row);
                    floatText(p.x, p.y - 60, "?!", 0xe08cd0);
                    fxEvent("trap", { x: p.x, y: p.y - 8, scale: 0.9 });
                    sfx("mine");
                    const echo = trapEchoOnce(side);
                    castRandomSpell(side, attacker);
                    if (echo) castRandomSpell(side, attacker); // «Роща лоз»
                    refreshHud();
                    checkEnd();
                }
            };

            // Свободный каст случайного заклинания владельца side; focus —
            // атакующее существо (приоритетная цель, если заклинание умеет в него).

            A.redrawTraps = function redrawTraps() {
                const layer = root.trapLayer;
                layer.removeChildren().forEach((n) => n.destroy({ children: true }));
                    for (const side of ["p", "e"]) {
                        // Несколько ловушек в одной точке (одна клетка/существо)
                        // рисуем веером, иначе «?» полностью перекрывают друг
                        // друга и не видно, сколько их. Точки запоминаем в
                        // tr.__mx/__my — по ним работает наведение (подсказка
                        // «какая карта поставила ловушку», просил юзер).
                        const groups = new Map();
                        for (const tr of B.traps[side]) {
                            let p = null;
                            if (tr.unit) {
                                if (!B.units.includes(tr.unit)) continue; // снимут в removeUnit
                                p = cellXY(tr.unit.col, tr.unit.row);
                                p.y -= 44;
                            } else p = cellXY(tr.col, tr.row);
                            const key = `${Math.round(p.x)}:${Math.round(p.y)}`;
                            if (!groups.has(key)) groups.set(key, []);
                            groups.get(key).push({ tr, p });
                        }
                        for (const list of groups.values()) {
                            const n = list.length;
                            list.forEach(({ tr, p }, i) => {
                                const dx = (i - (n - 1) / 2) * 40; // веер влево/вправо
                                // W248: значок «?» — спрайт (синий свой, красный
                                // чужой); маркер не ест клики клетки
                                const c = markNode("trapMark",
                                    lowSide(side) ? "trap_p" : "trap_e", p.x + dx, p.y, "", 40); // W256
                                c.alpha = 0.92;
                                tr.__mx = p.x + dx; // для наведения на значок
                                tr.__my = p.y;
                                layer.addChild(c);
                            });
                        }
                    }
            };

            // ── «Стена костров» (str21) ────────────────────────────────────────
            // Ряд клетки горит effects/fire.png; в конце каждого хода ВЛАДЕЛЬЦА
            // (включая ход каста) все существа и строения ряда получают 2 урона
            // (+ аура алтаря). У каждого каста свой счётчик ходов (left).
        }
    };
})();
