// СЦЕНА «АРЕНА»: поле, жетоны и анимации существ.
// Модуль только вешает функции/состояние на общий контекст A (см. arenaCore.js);
// внутри установщика — with (A), поэтому тела видят общие имена как раньше.
(function () {
    globalThis.GAME_ARENA.installBoard = function installBoard(A) {
        with (A) {
            // ── Зона призыва: [свой последний ряд .. ряд перед самым выдвинутым
            //    своим существом/строением]. Базы — ЗА пределами сетки (ниже ряда 4
            //    игрока, выше ряда 0 врага), поэтому «ряд перед базой» = крайний
            //    ряд сетки. По умолчанию — ОДИН ряд ([4] у игрока, [0] у врага);
            //    призыв и продвижение расширяют зону к центру. КРАЙНИЙ ряд у
            //    ЧУЖОЙ базы (0 для игрока, 4 для врага) для призыва закрыт
            //    всегда — до него существа только «доходят» маршем. ──────────
            A.deployRows = function deployRows(side) {
                const own = B.units.filter((u) => u.side === side);
                const rows = [];
                if (side === "p") {
                    let front = 4; // ряд у своей базы
                    if (own.length) front = Math.max(1, Math.min(...own.map((u) => u.row)) - 1);
                    for (let r = front; r <= 4; r++) rows.push(r);
                } else {
                    let back = 0; // ряд у базы врага
                    if (own.length) back = Math.min(3, Math.max(...own.map((u) => u.row)) + 1);
                    for (let r = 0; r <= back; r++) rows.push(r);
                }
                return rows;
            };

            // «Мира» (firstSummonAnyCell): пока в бою не призвано ни одного
            // существа стороны, его можно поставить в любую клетку поля
            A.summonAnyCellReady = function summonAnyCellReady(side) {
                if (!B) return false;
                const own = A.heroDefOf(side);
                const ownAny = own && own.ability === "firstSummonAnyCell";
                const cp = A.heroCopyDef(side);
                const cpAny = !ownAny && cp && cp.ability === "firstSummonAnyCell";
                if (!ownAny && !cpAny) return false;
                if (ownAny)
                    return side === "p" ? !B.heroFirstSummon
                        : B.eFirstSummon === false;
                // скопированная способность: первое существо с начала боя
                return !(B.heroFlags.summonedAny
                    && B.heroFlags.summonedAny[side]);
            };
            // Ряды, доступные для призыва карты def стороной side
            A.summonRows = function summonRows(side, def) {
                if (def && def.type === "unit" && A.summonAnyCellReady(side)) {
                    const all = [];
                    for (let r = 0; r < GRID; r++) all.push(r);
                    return all;
                }
                return A.deployRows(side);
            };

            A.unitAt = function unitAt(col, row) {
                return B.units.find((u) => u.col === col && u.row === row) || null;
            };
            A.freeCells = function freeCells(rows) {
                const out = [];
                for (const r of rows) for (let col = 0; col < GRID; col++) {
                    if (!unitAt(col, r)) out.push([col, r]);
                }
                return out;
            };

            // ── «Сдвиг N» (стихия Время, просил юзер) ──────────────────────
            // Существо с def.delay появляется на выбранной клетке не сразу:
            // на клетке ставится значок-счётчик, в начале КАЖДОГО хода
            // владельца счётчик тает на 1, на нуле существо появляется —
            // если клетка осталась свободной (занята — значок ждёт с нулём).
            // «Машина времени» (tim204) снижает «Сдвиг» всех карт стороны
            // на 1 (0 — сдвига нет, приходит сразу); «Часовой механизм»
            // (tim205) даёт пришедшему через «Сдвиг» «Скорость 1»;
            // «Ловушка времени» (tim207) убирает существо с поля и даёт
            // ему «Сдвиг 4» (W355; эффекты/параметры сбросятся — свежий призыв).
            // Итоговый «Сдвиг» с учётом Машины времени (0 = приходит сразу)
            A.effDelayVal = function effDelayVal(n, side) {
                let v = n | 0;
                if (v > 0 && B.units.some((u) => u.side === side
                    && u.def.timeMachine && B.units.includes(u))) v -= 1;
                return Math.max(0, v);
            };
            A.delayAt = function delayAt(col, row) {
                if (!B || !B.delayed) return null;
                return B.delayed.p.concat(B.delayed.e)
                    .find((e) => e.col === col && e.row === row) || null;
            };
            // Значок-счётчик на клетке (создать/обновить цифру). Несколько
            // значков на одной клетке (клетка со значком принимает призыв —
            // просил юзер) расходятся в ряд, чтобы цифры не слипались
            // W248: значки-метки на жетонах и клетках — спрайты
            // ui/status/<key>.png (Flow, в стиле UI игры) вместо кружков
            // Graphics. Узел — Container с именем метки: [0] значок, [1] число
            // в правом нижнем углу (у меток без числа — пустой текст); код
            // меток правит число через getChildAt(1), как раньше
            A.MARK_D = 28;
            A.markNode = function markNode(name, key, x, y, txt = "", d = A.MARK_D) {
                const mark = new PIXI.Container();
                mark.name = name;
                mark.isMark = true; // W348: раскладка значков жетона (syncFxMarks)
                mark.eventMode = "none";
                const sp = new PIXI.Sprite(uiTex(`status/${key}.png`));
                sp.anchor.set(0.5);
                sp.scale.set(d / Math.max(sp.texture.width, sp.texture.height));
                mark.addChild(sp);
                const tx = T(txt, Math.round(d * 0.57), 0xfff4dc,
                    { stroke: { color: 0x1c1207, width: 4 } });
                tx.anchor.set(0.5);
                tx.position.set(d * 0.36, d * 0.3);
                mark.addChild(tx);
                mark.position.set(x, y);
                return mark;
            };
            A.delayDrawNode = function delayDrawNode(e) {
                if (!root || !root.delayLayer) return;
                const p = cellXY(e.col, e.row);
                if (!e.node || e.node.destroyed) {
                    const c = markNode("delayMark", "delay", p.x, p.y, "", 36);
                    root.delayLayer.addChild(c);
                    e.node = c;
                }
                e.node.getChildAt(1).text = String(Math.max(0, e.left));
                const same = B.delayed.p.concat(B.delayed.e)
                    .filter((x) => x.col === e.col && x.row === e.row);
                const idx = same.indexOf(e);
                e.node.position.set(
                    p.x + (idx - (same.length - 1) / 2) * 40, p.y);
            };
            // Постановка значка (вместо немедленного призыва). opts.left —
            // явный счётчик (Ловушка времени даёт «Сдвиг 4» ЛЮБОМУ существу,
    // не только карте со своим «Сдвигом»)
            A.delayPlace = function delayPlace(side, cardId, col, row, opts = {}) {
                const entry = { side, cardId, col, row,
                    left: opts.left !== undefined
                        ? opts.left
                        : A.effDelayVal(CARDS[cardId].delay || 0, side),
                    token: !!opts.token, directPlay: !!opts.directPlay,
                    skipDelayCurse: !!opts.skipDelayCurse,
                    node: null };
                B.delayed[side].push(entry);
                A.delayDrawNode(entry);
                const p = cellXY(col, row);
                floatText(p.x, p.y - 66,
                    "⏳ " + GAME_LOC.t("status.delay.name"), 0xc9a0ef);
                sfx("chpoc");
                return entry;
            };
            // Тик начала хода владельца: счётчики тают, созревшие существа
            // являются. Занятая клетка — значок ждёт с нулём до освобождения.
            // Зовётся из playerTurnStart/aiPlay.enemyTurn ПЕРЕД маршем
            A.delayArrive = async function delayArrive(side) {
                if (!B || B.stopped || !B.delayed) return;
                const list = B.delayed[side];
                for (const e of list.slice()) {
                    if (B.stopped || B.phase === "over") return;
                    // ждущая клетку метка стоит на нуле (W359: уходила в минус,
                    // и «Эксперименты» предлагали «Сдвиг −5»)
                    e.left = Math.max(0, e.left - 1);
                    if (e.left > 0 || unitAt(e.col, e.row)) {
                        A.delayDrawNode(e); // цифра тает / значок ждёт клетку
                        continue;
                    }
                    list.splice(list.indexOf(e), 1);
                    if (e.node && !e.node.destroyed)
                        e.node.destroy({ children: true });
                    e.node = null;
                    const p = cellXY(e.col, e.row);
                    floatText(p.x, p.y - 66,
                        GAME_LOC.t(`card.${e.cardId}.name`), 0xc9a0ef);
                    sfx("chpoc");
                    const u = addUnit(side, e.cardId, e.col, e.row,
                        { noDelay: true, token: e.token,
                          directPlay: e.directPlay,
                          skipDelayCurse: e.skipDelayCurse }); // ловушки клетки сработают
                    if (A.paceSync()) await waitPace(); // W381: тики-паузы призыва
                    // «Часовой механизм» (tim205): пришедшее через «Сдвиг»
                    // СУЩЕСТВО получает «Скорость 1» — рывок после появления
                    // (постройкам «Сдвига» рывок не нужен — tim214)
                    if (u && u.def.type === "unit" && B.units.includes(u)
                        && B.units.some((b) => b.side === side && b.def.clockwork
                            && B.units.includes(b))) {
                        summonDash(u);
                        const sp = cellXY(u.col, u.row);
                        floatText(sp.x, sp.y - 96,
                            "» " + GAME_LOC.t("status.dash.name"), 0xb7d0ef);
                        sfx("step");
                    }
                    // «Паровой стрелятель» (tim214): прибывшая через «Сдвиг»
                    // постройка совершает «Выстрел 4» и снова уходит в
                    // «Сдвиг 1» (просил юзер). Минимум 1: «Машина времени»
                    // не может сделать уход мгновенным — постройка всегда
                    // стоит на клетке хотя бы один ход противника
                    if (u && B.units.includes(u) && u.def.steamShot) {
                        archerShot(u);
                        if (A.paceSync()) await waitPace(); // W381: выстрел
                        if (B.stopped || B.phase === "over") return;
                        const cell2 = { col: e.col, row: e.row };
                        const id2 = cardIdOf(u.def);
                        removeUnit(u);
                        soulRiverLeave(u); // «Река душ» (W82): ушёл в «Сдвиг» — покинул поле
                        A.delayPlace(side, id2, cell2.col, cell2.row,
                            { token: e.token, directPlay: e.directPlay,
                              left: Math.max(1, A.effDelayVal(1, side)) });
                    }
                    await delay(0.3 / animK()); // появления не слипаются
                }
            };

            // ── Поле: нарисованная сетка бэкграунда + полупрозрачная подсветка ─
            // Клик-зона ОДНА на всё поле (не 25 зон-клеток): у зоны-клетки с полем
            // 2px по краям и на линиях сетки были мёртвые полосы, а микросдвиг
            // мыши между press и release через границу ронял pointertap совсем —
            // «клик на некоторые места клетки не призывает» (баг юзера). Теперь
            // клетку считает cellAt по точке отпускания кнопки, границы никогда
            // не мертвы (x ∈ [cols[c], cols[c+1]) — детерминированно в одну из
            // соседних клеток).
            A.buildBoard = function buildBoard() {
                const c = new PIXI.Container();
                const hi = new PIXI.Graphics();
                c.addChild(hi);
                const g = sceneGrid();

                // зона — описанный прямоугольник трапеции поля: точки вне
                // клеток cellAt не находит — как клик мимо
                const zx0 = Math.min(g.top[0], g.bot[0]), zx1 = Math.max(g.top[GRID], g.bot[GRID]);
                const zone = new PIXI.Graphics();
                zone.rect(zx0, g.rows[0], zx1 - zx0, g.rows[GRID] - g.rows[0]);
                zone.fill({ color: 0xffffff, alpha: 0.001 });
                zone.eventMode = "static";
                zone.on("pointertap", (e) => {
                    const p = zone.toLocal(e.global); // локальные = дизайн-координаты
                    const hit = cellAt(p.x, p.y);
                    if (hit) onCellTap(hit[0], hit[1]);
                    else deselect(); // щель в разметке поля — как клик мимо клеток
                });
                // наведение на жетон — карта-подсказка (жетоны сами не ловят
                // курсор). W434 (баг юзера): значок эффекта у существа верхнего
                // ряда висит ВЫШЕ поля (returnMark — на −84 от центра клетки,
                // выше rows[0]): зона поля туда не достаёт, pointermove там
                // приходит на фон сцены (target === root). Поэтому наведение
                // слушаем и на root, а над HUD/рукой/панелями (иные цели) —
                // гасим подсказку, как прежде делал pointerout зоны.
                const boardHover = (e) => {
                    if (!root || !B) return;
                    if (e.target !== root && e.target !== zone) { hoverHideAll(); return; }
                    const p = zone.toLocal(e.global);
                    unitHoverAt(p.x, p.y);
                };
                root.on("pointermove", boardHover);
                root.on("pointerout", () => hoverHideAll());
                c.addChild(zone);

                // зона клика по базе врага (для заклинаний с прицелом)
                const baseZone = new PIXI.Graphics();
                baseZone.rect(705, 42, 510, 54);
                baseZone.fill({ color: 0xffffff, alpha: 0.001 });
                baseZone.eventMode = "none";
                baseZone.on("pointertap", () => {
                    if (B && B.spellTarget && B.selected !== null) castSpell(B.selected, { base: true });
                });
                c.addChild(baseZone);

                c.userData = { hi, baseZone };
                return c;
            };

            A.redrawHighlight = function redrawHighlight() {
                const hi = root.board.userData.hi;
                hi.clear();
                // клетка подсветки — трапеция по наклонным швам арта (W222)
                const cell = (col, row) => hi.poly(cellQuad(col, row));
                // «Летучий остров» (hw270, W78): прицел активной способности
                // без карты — подсветка СВОИХ существ (клик по ним возвращает
                // в руку и даёт 2⚡). B.islandPick хранит сам остров
                if (B.phase === "player" && B.islandPick) {
                    root.board.userData.baseZone.eventMode = "none";
                    for (const u of B.units) {
                        if (u.side !== "p" || !effCreature(u)) continue;
                        cell(u.col, u.row);
                        hi.fill({ color: 0x7dc95e, alpha: 0.4 });
                        hi.stroke({ width: 2, color: 0xa8e890 });
                    }
                    return;
                }
                if (B.phase !== "player" || B.selected === null) {
                    root.board.userData.baseZone.eventMode = "none";
                    if (B.phase !== "player" || !B.journeySummon) return;
                    // бесплатный призыв из «Глубокого путешествия»: свободные
                    // клетки зоны призыва подсвечены, карта не в руке
                    for (const [col, r] of freeCells(summonRows("p",
                        CARDS[B.journeySummon || B.resurrectSummon]))) {
                        cell(col, r);
                        hi.fill({ color: 0x7dc95e, alpha: 0.28 });
                    }
                    return;
                }
                if (B.spellTarget) { // прицел заклинания
                    const def = CARDS[B.hand[B.selected]];
                    const tg = def && def.spell && def.spell.target;
                    if (tg === "none") { // без цели — клетки поля не выбираются
                        root.board.userData.baseZone.eventMode = "none";
                        return;
                    }
                    if (tg === "summonCell") { // карты ПРИЗЫВА (W411): своя зона призыва
                        root.board.userData.baseZone.eventMode = "none";
                        for (const [col, r] of freeCells(summonRows("p", def))) {
                            cell(col, r);
                            hi.fill({ color: 0x7dc95e, alpha: 0.28 });
                        }
                        return;
                    }
                    if (tg === "anyCell") { // стена костров — годится любая клетка
                        root.board.userData.baseZone.eventMode = "none";
                        for (let r = 0; r < GRID; r++) for (let col = 0; col < GRID; col++) {
                            cell(col, r);
                            hi.fill({ color: 0xd0722c, alpha: 0.3 }); // огненная заливка
                        }
                        return;
                    }
                    if (tg === "emptyCell") { // культ кочерыжки — годится пустая клетка
                        root.board.userData.baseZone.eventMode = "none";
                        // W107: nearRows — ближние к базе игрока два ряда
                        const rowsOk = def.spell.nearRows
                            ? nearBaseRows("p") : [...Array(GRID).keys()];
                        for (const r of rowsOk) for (let col = 0; col < GRID; col++) {
                            if (unitAt(col, r)) continue;
                            cell(col, r);
                            hi.fill({ color: 0x7dc95e, alpha: 0.3 });
                        }
                        return;
                    }
                    if (tg === "token") { // «Управление временем» — годится ЖЕТОН:
                        // «Возврат» существа (обе стороны) или значок «Сдвига»
                        root.board.userData.baseZone.eventMode = "none";
                        for (const u of B.units) {
                            if (!(u.ret > 0) || !spellAimable(u)) continue;
                            cell(u.col, u.row);
                            hi.fill({ color: u.side === "p" ? 0x7dc95e : 0xd05a3c, alpha: 0.4 });
                            hi.stroke({ width: 2, color: 0xb07ad5 });
                        }
                        for (const s of ["p", "e"])
                            for (const d of (B.delayed[s] || [])) {
                                cell(d.col, d.row);
                                hi.fill({ color: s === "p" ? 0x7dc95e : 0xd05a3c, alpha: 0.4 });
                                hi.stroke({ width: 2, color: 0xb07ad5 });
                            }
                        return;
                    }
                    if (tg === "anyUnit" || tg === "anyUnitDmg") {
                        // усиление — любые существа (W73: под «Лесным оплотом»
                        // и постройки — effCreature); дротик — существа и
                        // строения (варево строения не берёт — только существа)
                        root.board.userData.baseZone.eventMode = "none";
                        for (const u of B.units) {
                            if (!spellAimable(u)) continue; // ward-цель не подсвечиваем
                            const ok = (effCreature(u)
                                || (tg === "anyUnitDmg" && u.def.type === "building"
                                    && !def.spell.noBuildings))
                                // «Крах великана» (dec327): подсвечиваем только
                                // существ с уроном 4+
                                && (!def.spell.crushGiant
                                    || (u.def.type === "unit" && u.curAtk > 3));
                            if (!ok) continue;
                            cell(u.col, u.row);
                            hi.fill({ color: u.side === "p" ? 0x7dc95e : 0xd05a3c, alpha: 0.4 });
                            hi.stroke({ width: 2, color: u.side === "p" ? 0xa8e890 : 0xef9f8c });
                        }
                        return;
                    }
                    if (tg === "ownUnit") { // жертва — только своё существо
                        root.board.userData.baseZone.eventMode = "none";
                        for (const u of B.units) if (u.side === "p" && effCreature(u)
                            && spellAimable(u)) {
                            cell(u.col, u.row);
                            hi.fill({ color: 0x7dc95e, alpha: 0.4 });
                            hi.stroke({ width: 2, color: 0xa8e890 });
                        }
                        return;
                    }
                    if (tg === "anyUnitOrFoe") { // «Негативный поток»: любое существо + база врага
                        root.board.userData.baseZone.eventMode = "static";
                        for (const u of B.units) {
                            if (!effCreature(u) || !spellAimable(u)) continue;
                            cell(u.col, u.row);
                            hi.fill({ color: u.side === "p" ? 0x7dc95e : 0xd05a3c, alpha: 0.4 });
                            hi.stroke({ width: 2, color: u.side === "p" ? 0xa8e890 : 0xef9f8c });
                        }
                        hi.rect(705, 42, 510, 54);
                        hi.fill({ color: 0xd05a3c, alpha: 0.3 });
                        hi.stroke({ width: 2, color: 0xef9f8c });
                        return;
                    }
                    if (tg === "enemyUnit") { // «Тёмный контроль» — только существа врага
                        root.board.userData.baseZone.eventMode = "none";
                        for (const u of B.units) if (u.side === "e"
                            && effCreature(u) && spellAimable(u)) {
                            cell(u.col, u.row);
                            hi.fill({ color: 0xd05a3c, alpha: 0.4 });
                            hi.stroke({ width: 2, color: 0xef9f8c });
                        }
                        return;
                    }
                    if (tg === "ownBuilding") { // «Залпы со стен», «Ожившая стена», «Раскопки» — свои постройки
                        root.board.userData.baseZone.eventMode = "none";
                        for (const u of B.units) if (u.side === "p"
                            && u.def.type === "building" && spellAimable(u)) {
                            cell(u.col, u.row);
                            hi.fill({ color: 0x7dc95e, alpha: 0.4 });
                            hi.stroke({ width: 2, color: 0xa8e890 });
                        }
                        return;
                    }
                    for (const u of B.units) if (u.side === "e" && spellAimable(u)) {
                        cell(u.col, u.row);
                        hi.fill({ color: 0xd05a3c, alpha: 0.4 });
                        hi.stroke({ width: 2, color: 0xef9f8c });
                    }
                    hi.rect(705, 42, 510, 54);
                    hi.fill({ color: 0xd05a3c, alpha: 0.3 });
                    hi.stroke({ width: 2, color: 0xef9f8c });
                    root.board.userData.baseZone.eventMode = "static";
                    return;
                }
                root.board.userData.baseZone.eventMode = "none";
                const selDef = CARDS[B.hand[B.selected]];
                if (selDef && selDef.type === "spell") return;
                if (selDef && selDef.type === "trap") {
                    if (selDef.trap.effect === "castRandom") { // руна: подсветка существ
                        for (const u of B.units) {
                            if (u.def.type !== "unit") continue;
                            cell(u.col, u.row);
                            hi.fill({ color: 0xb07ad5, alpha: 0.3 });
                        }
                        return;
                    }
                    if (selDef.trap.effect === "ambushRise") { // hon196: свои постройки
                        for (const u of B.units) {
                            if (u.side !== "p" || u.def.type !== "building") continue;
                            cell(u.col, u.row);
                            hi.fill({ color: 0xb07ad5, alpha: 0.3 });
                        }
                        return;
                    }
                    // мина: любая пустая клетка
                    for (let r = 0; r < GRID; r++) for (let col = 0; col < GRID; col++) {
                        if (unitAt(col, r)) continue;
                        cell(col, r);
                        hi.fill({ color: 0xb07ad5, alpha: 0.3 }); // фиолетово, как «эпик»
                    }
                    return;
                }
                for (const [col, r] of freeCells(summonRows("p", selDef))) {
                    cell(col, r);
                    hi.fill({ color: 0x7dc95e, alpha: 0.28 }); // без рамок, полупрозрачно
                }
            };

            // ── Жетоны на поле: существо / строение ────────────────────────────
            // Жетон ПОЛНОСТЬЮ прозрачен для кликов (finishNode ставит
            // eventMode="none" на весь контейнер): клики всегда уходят в зону
            // поля под ним — иначе спрайт/подписи на клетке съедали pointertap
            // и клетка «не выбиралась» (баг юзера).
            // Подложка под числом (heals/attack.png юзера, 32×32): стоит под
            // цифрой по её центру; при каждом обновлении текста (числа растут
            // до двух знаков) центр пересчитывается — текст «text» перехвачен
            // сеттером, позиции считаются от якоря и текущей ширины.
            const numBg = (t, tex, dx = 0) => {
                const s = new PIXI.Sprite(tex);
                s.anchor.set(0.5);
                s.eventMode = "none";
                s.name = t.name + "Bg";
                // dx — сдвиг подложки от центра цифры (поправка юзера: текст
                // числа ЖИЗНЕЙ существа на 2px правее подложки, dx = -2)
                const sync = () => s.position.set(
                    t.x + (t.anchor.x === 1 ? -t.width / 2 : t.width / 2) + dx,
                    t.y + (t.anchor.y === 1 ? -t.height / 2 : t.height / 2));
                // аксессор «text» в Pixi v8 объявлен в AbstractText — ищем
                // дескриптор по цепочке прототипов (на Text.prototype его нет)
                let proto = Object.getPrototypeOf(t), d = null;
                while (proto && proto !== Object.prototype && !(d
                    && d.set)) {
                    const desc = Object.getOwnPropertyDescriptor(proto, "text");
                    if (desc && desc.set) d = desc;
                    proto = Object.getPrototypeOf(proto);
                }
                if (d && d.set) Object.defineProperty(t, "text", {
                    get() { return d.get.call(t); },
                    set(v) { d.set.call(t, v); sync(); },
                });
                sync();
                return s;
            };
            // Командная тень (синяя — игрок, красная — враг). W223 (юзер:
            // «тени не совпадают с размерами тех, кто их отбрасывает»):
            // размер и место — по пикселям кадра (GAME_SHADOWS): у существа
            // — линия ног и ширина фигуры его листа (росянка — маленькая,
            // древоброд — большая, нетопырь — на земле под собой), у
            // постройки — ширина её основания. Ряд кадра сменился (боковой
            // шаг — setWalk, смена стороны — flipVisual) — тень следом: ringSync
            const BLD_FOOT = 40; // низ спрайта постройки от центра клетки
            // запас по краю (px): цвет стороны выглядывает из-под фигуры —
            // у маленьких так же, как у больших; предел — не шире клетки.
            // У построек основание сплошное и широкое — запас больше
            const RING_PAD = [10, 4], RING_MAX = 48;
            const RING_PAD_BLD = [14, 6], RING_MAX_BLD = 58;
            // W224 (юзер: «цвет теней в бою невыразителен — сделай
            // выразительное цветное свечение, чтобы сразу было понятно, какой
            // стороне принадлежит юнит»): тень — светящийся узел
            // GAME_SHADOWS.glowNode: насыщенное «тело» цвета стороны, цветной
            // обод с ореолом (держит цвет на светлом мраморе) и он же
            // сложением (горит на тёмном камне). Размер и место — W223
            const SIDE_GLOW = {
                p: { color: 0x1a5fd0, glow: 0x2f8cff, alpha: 0.65, edgeAlpha: 0.75, glowAlpha: 0.7 },
                e: { color: 0xc0201a, glow: 0xff3b2f, alpha: 0.65, edgeAlpha: 0.75, glowAlpha: 0.7 },
            };
            const ringDraw = (g, u, body) => {
                const b = u.def.type === "building";
                const st = SIDE_GLOW[lowSide(u.side) ? "p" : "e"]; // W256: цвет — по месту на экране
                const sheet = !b && sheetOf(u);
                const SH = globalThis.GAME_SHADOWS;
                if (body && SH.placeGlow(g, body, body.x, body.y, {
                    ...st, kind: b ? "bld" : sheet && sheet.fly ? "fly" : "",
                    pad: b ? RING_PAD_BLD : RING_PAD, maxRx: b ? RING_MAX_BLD : RING_MAX,
                })) return;
                // замера нет — прежний эллипс
                SH.glowAt(g, 0, b ? BLD_FOOT - 10 : 12, b ? 52 : 45, 15, st);
            };
            A.ringSync = function ringSync(u) {
                const n = u && u.node;
                if (!n || n.destroyed) return;
                const ring = n.getChildByName("ring");
                if (!ring) return;
                ringDraw(ring, u, n.getChildByName("body") || n.getChildByName("bld"));
            };
            // Спрайт постройки поля боя (W212): свой у каждой карты —
            // images/structures/<img карты>.png (арт ×2, в бою 0.5).
            // Нет файла (новая карта без арта) — null, жетон-домик
            const bldTex = (def) => {
                try { return uiTex(`structures/${def.img}.png`); } catch (e) { return null; }
            };
            A.makeUnitNode = function makeUnitNode(u) {
                const c = new PIXI.Container();
                const sheet = sheetOf(u);
                const spr = u.def.type !== "building" && sheet; // спрайт-существо
                if (u.def.type === "building") {
                    const tex = bldTex(u.def);
                    if (tex) {
                        const s = new PIXI.Sprite(tex);
                        s.anchor.set(0.5, 1); // низ по центру, у нижнего края клетки
                        s.scale.set(0.5);
                        s.position.set(0, BLD_FOOT);
                        s.eventMode = "none";
                        s.name = "bld";
                        const ring = globalThis.GAME_SHADOWS.glowNode(); // под основанием
                        ringDraw(ring, u, s);
                        ring.eventMode = "none";
                        ring.name = "ring";
                        c.addChild(ring);
                        c.addChild(s);
                    } else {
                        const g = new PIXI.Graphics();
                        g.moveTo(-39, -12); g.lineTo(0, -39); g.lineTo(39, -12); // крыша
                        g.lineTo(39, 36); g.lineTo(-39, 36); g.closePath();
                        g.fill(u.def.color);
                        g.stroke({ width: 3.75, color: 0xffd98c });
                        c.addChild(g);
                    }
                    // у постройки только жизни: подложка heals, урона нет
                    // (поправка юзера); со спрайтом — в углу клетки, как у
                    // существа, у домика — на 5px к центру и на 10px выше
                    const hp = T(String(u.hp), 25, 0xff9c8c, { stroke: { color: 0x1c1207, width: 4.5 } });
                    hp.anchor.set(1, 1);
                    hp.position.set(tex ? 41 : 34, tex ? 44 : 29);
                    hp.name = "hp";
                    c.addChild(numBg(hp, uiTex("heals.png")));
                    c.addChild(hp);
                    return finishNode(c, u);
                }
                if (spr) {
                    const face = lowSide(u.side) ? "walk_back" : "walk_front";
                    const body = new PIXI.AnimatedSprite(sheet.animations[face], false);
                    body.anchor.set(0.5, 0.85); // ноги (y≈0.93 кадра) чуть ниже центра клетки
                    body.scale.set(SPRITE_SCALE * (sheet.scale || 1));
                    body.animationSpeed = sheet.animationSpeed || 0.2;
                    body.gotoAndStop(0); // стоит — статичный кадр, играет только в движении
                    body.eventMode = "none"; // клики уходят в клетки поля под существом
                    body.name = "body";
                    body.userData_face = face;
                    const ring = globalThis.GAME_SHADOWS.glowNode(); // командная тень под ногами
                    ringDraw(ring, u, body);
                    ring.eventMode = "none";
                    ring.name = "ring"; // переворот стороны (defectFlip) перекрашивает
                    c.addChild(ring);
                    c.addChild(body);
                } else {
                    const g = new PIXI.Graphics();
                    g.roundRect(-45, -45, 90, 90, 15);
                    g.fill(u.def.color);
                    g.stroke({ width: 3.75, color: lowSide(u.side) ? 0x9fc4ef : 0xef9f8c });
                    c.addChild(g);
                }
                // числа существа: урон слева, жизни справа, оба — на подложках
                // attack/heals; сдвинуты на 5px к центру и на 10px выше
                // (поправка юзера)
                const atk = T(String(u.curAtk), 25, 0xffe9b0, { stroke: { color: 0x1c1207, width: 4.5 } });
                atk.anchor.set(0, spr ? 1 : 0);
                atk.position.set(spr ? -41 : -34, spr ? 44 : -52);
                atk.name = "atk";
                const hp = T(String(u.hp), 25, 0xff9c8c, { stroke: { color: 0x1c1207, width: 4.5 } });
                hp.anchor.set(1, spr ? 1 : 0);
                hp.position.set(spr ? 41 : 34, spr ? 44 : -52);
                hp.name = "hp";
                // у существа цифра жизней на 2px правее своей подложки
                // (поправка юзера); у постройки — по центру, как было
                c.addChild(numBg(atk, uiTex("attack.png")),
                    numBg(hp, uiTex("heals.png"), spr ? -2 : 0), atk, hp);
                if (u.def.speed > 1) {
                    // пипсы скорости — золотые треугольники (W248: спрайт)
                    for (let k = 0; k < u.def.speed; k++) {
                        const pip = new PIXI.Sprite(uiTex("pip_speed.png"));
                        pip.anchor.set(0.5);
                        pip.scale.set(13 / pip.texture.width);
                        pip.position.set(-6 + k * 13.5, spr ? 45 : 33);
                        pip.eventMode = "none";
                        c.addChild(pip);
                    }
                }
                return finishNode(c, u);
            };
            A.finishNode = function finishNode(c, u) {
                const p = cellXY(u.col, u.row);
                c.position.set(p.x, p.y);
                // W408: z-order — по ВИДИМОМУ ряду (в бою Арены вид зеркальный,
                // vRow); иначе в зеркальном бою верхние жетоны и их тени
                // (обводка/свечение) ложатся поверх нижних существ
                c.zIndex = vRow(u.row); // общий z-order поля (см. unitsLayer)
                c.eventMode = "none"; // клики — всегда в клетки поля под жетоном
                return c;
            };
            // Визуал смены стороны (W89, юзер): командная тень перекрашивается,
            // спрайт разворачивается к НОВОЙ стороне — существо смотрит туда,
            // куда будет маршировать (враг смотрел к базе игрока, а после
            // смены контроля идёт в начале хода уже к другой базе). Безликие
            // жетоны — цвет рамки. Общая для «Взбунтовавшегося меха»
            // (defectFlip) и «Тёмного контроля» (mindControl)
            A.flipVisual = function flipVisual(u) {
                if (u.def.type === "building") { // постройке — только тень
                    ringSync(u);
                    return;
                }
                const body = u.node.getChildByName("body");
                if (body) {
                    const face = lowSide(u.side) ? "walk_back" : "walk_front";
                    const sheet = sheetOf(u);
                    if (sheet && sheet.animations[face]) {
                        body.textures = sheet.animations[face];
                        body.gotoAndStop(0);
                        body.userData_face = face;
                    }
                    ringSync(u); // цвет стороны и ряд нового взгляда
                } else {
                    const g = u.node.children.find((ch) => ch instanceof PIXI.Graphics);
                    if (g) {
                        g.clear();
                        g.roundRect(-45, -45, 90, 90, 15);
                        g.fill(u.def.color);
                        g.stroke({ width: 3.75, color: lowSide(u.side) ? 0x9fc4ef : 0xef9f8c });
                    }
                }
            };
            // «Взбунтовавшийся мех» (tim240, просил юзер): существо
            // переходит на сторону противника. Позиция и статы остаются,
            // сторона (и её визуал) меняется: командная тень, разворот
            // спрайта к новой стороне, цвет рамки у безликих жетонов.
            // Ауры пересчитываются — бонусы сторон разъехались
            A.defectFlip = function defectFlip(u) {
                if (!u || !B.units.includes(u)) return;
                u.side = u.side === "p" ? "e" : "p";
                flipVisual(u);
                const p = cellXY(u.col, u.row);
                floatText(p.x, p.y - 96,
                    "⇄ " + GAME_LOC.t("status.defect.name"), 0xb07ad5);
                fxEvent("debuff", { x: p.x, y: p.y - 12, scale: 0.85 });
                punch(u.node);
                sfx("chpoc");
                recalcAuras();
                refreshHud();
            };

            // ── Ауры строений + перманентные бонусы ──────────────────────────
            // curAtk = база + bonusAtk (кровожадность, лагерь при призыве) + ауры.
            // Ауры строений пересчитываются при каждом addUnit/гибели строения;
            // bonusAtk переживает всё — это «навсегда».
            // «Облачный шпиль» (wis106): глобальная аура своей стороны —
            // «Полёт» (flyOver) и «Защита 1». Считаем по живым постройкам в
            // момент проверки, поэтому аура сама снимается при гибели шпиля.
            A.cloudSpireCount = function cloudSpireCount(side) {
                let n = 0;
                if (!B || !B.units) return 0;
                for (const u of B.units) {
                    if (u.side === side && u.def.type === "building" && u.def.cloudSpire) n++;
                }
                return n;
            };
            A.unitHasFly = function unitHasFly(u) {
                return !!u && !!u.def && u.def.type === "unit"
                    && (u.def.ability === "flyOver" || A.cloudSpireCount(u.side) > 0);
            };
            A.unitProtectTotal = function unitProtectTotal(u) {
                if (!u || !u.def) return 0;
                let n = u.protect || 0;
                // врождённая «Защита N» карты («Защитник» tim201);
                // через tagVal — подмена «Экспериментов» (wt271, W79) видна
                const pv = A.tagVal(u, "protect");
                if (pv) n += pv;
                if (u.def.type === "unit") {
                    n += A.cloudSpireCount(u.side);
                    // «Хирд» (tim222): «Защита 1» существам СЛЕВА И СПРАВА
                    // от постройки (тот же ряд, col±1; считаем по живым
                    // постройкам — гибель снимает сама, бейдж синхронизирует
                    // recalcAuras → refreshProtectMark)
                    for (const b of B.units)
                        if (b.side === u.side && b.def.type === "building"
                            && b.def.hird && b.row === u.row
                            && Math.abs(b.col - u.col) === 1) n += 1;
                }
                return n;
            };
            // «Храмовник баланса» (hon333): «Защита X» от КОНКРЕТНОГО
            // источника урона — X равно числу стихий его карты (1 у
            // одноцветной, 2–3 у двух/трёхцветной, 6 у шестицветной).
            // Постоянного значения у такой защиты нет: считается в момент
            // удара, поэтому бейджа не имеет (сумму показывает damageUnit)
            A.elemProtectOf = function elemProtectOf(u, src) {
                if (!u || !u.def || !u.def.elemProtect || !src) return 0;
                const def = src.def || src;
                return def ? A.elemCountOf(def) : 0;
            };
            A.recalcAuras = function recalcAuras() {
                // «Король скелетов» (dec147): все скелеты на поле боя
                // (ОБЕ стороны — так в спеке юзера) наносят на 1 урона
                // больше за каждого живого Короля; аура живёт, пока он
                // на поле (смерть/Смыв пересчитывают — killUnit/bounce)
                let kings = 0;
                for (const u of B.units)
                    if (u.def.type === "unit" && u.def.skelKing) kings += u.def.skelKing;
                // «Смоляная статуя» (dec155): каждое живое существо с
                // меткой tarMark приглушает на 2⚔ соседние (верт/гориз)
                // СУЩЕСТВА СВОЕЙ стороны («существа противника» со
                // стороны владельца карты) — пока носитель жив
                const tarDebuff = (w) => {
                    let n = 0;
                    for (const m of B.units) {
                        if (m === w || !m.tarMark || m.side !== w.side
                            || !B.units.includes(m)) continue;
                        if (Math.abs(m.col - w.col) + Math.abs(m.row - w.row) === 1) n++;
                    }
                    return n * 2;
                };
                for (const side of ["p", "e"]) {
                    let atk = 0, hp = 0, elemAura = 0;
                    for (const u of B.units) if (u.side === side && u.def.type === "building") {
                        atk += (u.def.aura && u.def.aura.atk) || 0;
                        hp += (u.def.aura && u.def.aura.hp) || 0;
                        // «Всецветный монумент» (all322, W279): +1/+1 за
                        // каждую стихию САМОГО существа — считается на юните
                        // ниже (elemCountOf); несколько монументов
                        // складываются, гибель снимается этим же пересчётом
                        if (u.def.elemAura) elemAura += 1;
                    }
                    for (const u of B.units) if (u.side === side && u.def.type === "unit") {
                        // «Каток» (tim236): базовый урон равен числу карт
                        // в сбросе владельца. Своего def.atk у карты нет:
                        // сняли способность — базовый урон 0 (W350)
                        const baseAtk = u.def.discardAtk
                            ? (side === "p" ? B.discard.length : B.eDiscard.length)
                            : u.def.atk || 0;
                        // «Голодный цербер» (dstr294, W97): ВСЕГДА −1/−1 за
                        // каждую карту в руке владельца — динамическая аура.
                        // Рука выросла — жизни тают (но не ниже 1), рука
                        // уменьшилась — возвращаются; cerbHandMark хранит
                        // последний учтённый размер руки (умирает вместе с
                        // юнитом). recalcAuras зовётся при любом изменении
                        // руки — доборы/траты/скидывания/возвраты
                        let cerbHand = 0;
                        if (u.def.cerbHand) {
                            cerbHand = side === "p" ? B.hand.length : B.eHand.length;
                            if ((u.cerbHandMark || 0) !== cerbHand) {
                                const hd = (u.cerbHandMark || 0) - cerbHand;
                                if (hd) {
                                    u.hp = Math.max(1, u.hp + hd);
                                    const hn = u.node.getChildByName("hp");
                                    if (hn) hn.text = String(u.hp);
                                }
                                u.cerbHandMark = cerbHand;
                            }
                        }
                        // «Всецветный монумент» (all322, W279): свой бонус
                        // считается ПО СТИХИЯМ КАЖДОГО существа — одноцветное
                        // +1/+1, двухцветное +2/+2, шестицветное +6/+6
                        const elemBonus = elemAura * A.elemCountOf(u.def);
                        // «Король скелетов»: вклад его ауры в curAtk храним на
                        // юните — «Армия тьмы» (armyOneAtk, W380) считает свой
                        // 1⚔ ДО этой ауры и прибавляется поверх неё
                        const skelAura = u.def.subtype === "skeleton" ? kings : 0;
                        u.skelAuraAtk = skelAura;
                        // «Шипастые лозы» уводят бонус в минус — урон не ниже нуля;
                        // atkPenalty — постоянная убыль «Песчаного духа» (wis109);
                        // atkZero — «Ловушка-пузырь» (wis119): урон ровно 0
                        const newAtk = u.atkZero ? 0
                            : Math.max(0, baseAtk + (u.bonusAtk || 0)
                                + (u.atkPenalty || 0) + atk + elemBonus
                                - tarDebuff(u)
                                + skelAura
                                - cerbHand);
                        if (u.curAtk !== newAtk) {
                            u.curAtk = newAtk;
                            const n = u.node.getChildByName("atk");
                            if (n) n.text = String(u.curAtk);
                        }
                        const delta = hp + elemBonus - (u.auraHp || 0);
                        if (delta) {
                            u.hp = Math.max(1, u.hp + delta);
                            const n = u.node.getChildByName("hp");
                            if (n) n.text = String(u.hp);
                        }
                        u.auraHp = hp + elemBonus;
                        if (A.refreshProtectMark) A.refreshProtectMark(u);
                    }
                }
            };

            // «Стык эпох» (tim228): аура «Сокрушения» — все СУЩЕСТВА стороны
            // владельца бьют с переливом лишнего урона в базу, пока жива
            // хотя бы одна такая постройка (crushHit проверяет вместе с
            // врождённым def.crush; гибель/Возврат постройки снимают сами)
            A.epochCrush = function epochCrush(u) {
                if (!u || !B || !B.units) return false;
                return B.units.some((b) => b.side === u.side
                    && b.def.type === "building" && b.def.epochAura
                    && B.units.includes(b));
            };

            // Метка «Возврата» на жетоне (кружок с оставшимися ходами).
            // Пересоздаётся после каждого тика — счётчик всегда виден
            A.returnMarkDraw = function returnMarkDraw(u) {
                if (!u.node || u.node.destroyed) return;
                let mark = u.node.getChildByName("returnMark");
                if (!mark) { // справа, выше меток статусов
                    mark = markNode("returnMark", "return", 36, -84);
                    u.node.addChild(mark);
                }
                mark.getChildAt(1).text = String(Math.max(0, u.ret));
            };

            // «Клейтроник» (W343, поправка W345 — спека юзера): ПЕРВОЕ за ход
            // СВОЁ существо, пришедшее на поле боя, наносит 1 урон случайному
            // врагу за каждое ДРУГОЕ существо и постройку на поле боя (обе
            // стороны; само пришедшее существо не считается), совпадающих по
            // типу с ним. На каждый удар выбирается новая случайная цель;
            // «враг» — существо/постройка противника или его база (как у
            // «Учителя тлена» deathPing). Урон точный, источник — существо u
            // (killer); число совпадений считает fieldTypeMatchCount
            // (arenaCards). Зовётся из addUnit после явления из портала
            // (afterArrive): погиб на ловушке призыва до явления —
            // способность молчит. Работает у обеих сторон. «Первое за ход» —
            // флаг heroFlags.summonBlastTurn { p, e }: сбрасывается в
            // upkeep(side) в начале хода стороны, ставится при первом же
            // приходе существа (даже если совпадений по типу нет — удар
            // просто не наносится, а второе существо за ход уже молчит)
            A.heroSummonTypeBlast = function heroSummonTypeBlast(u) {
                if (!B || !u || !u.def || !B.units.includes(u)) return 0;
                if (B.stopped || B.phase === "over") return 0;
                const side = u.side;
                if (!heroHasAbility(side, "summonTypeBlast")) return 0;
                const sbt = B.heroFlags.summonBlastTurn
                    || (B.heroFlags.summonBlastTurn = { p: false, e: false });
                if (sbt[side]) return 0;
                sbt[side] = true;
                const n = A.fieldTypeMatchCount(u);
                if (n <= 0) return 0;
                heroAbilUse(side, "summonTypeBlast");
                const foe = side === "p" ? "e" : "p";
                // W381: удары по разным целям — с паузой 0.2с
                const ctx = { hint: A.fxHint, spell: A.spellCasting,
                    castSide: A.castSide, src: A.curDmgSrc() };
                let left = n;
                A.paceSeries(() => {
                    if (left <= 0) return null;
                    let step = null;
                    A.paceHit(ctx, () => {
                        const pool = B.units.filter((v) => v.side === foe
                            && B.units.includes(v));
                        const pick = (Math.random() * (pool.length + 1)) | 0;
                        if (pick >= pool.length) {
                            step = { key: "base:" + foe, run: () => {
                                if (!B || B.stopped || B.phase === "over")
                                    return;
                                damageBase(foe, abilDmgBump(u, 1), foe === "p"
                                    ? { x: 960, y: 840, fill: 0xb7d0ef }
                                    : { x: 960, y: 240, fill: 0xb7d0ef }, u);
                            } };
                        } else {
                            const t = pool[pick];
                            step = { key: t, run: () => {
                                if (!B.units.includes(t)) return;
                                damageUnit(t, abilDmgBump(u, 1), u, "dam");
                            } };
                        }
                    });
                    left -= 1;
                    return step;
                }, { ctx, finishSync: () => sfx("chpoc"), finish: () => {
                    sfx("chpoc");
                    refreshHud();
                    checkEnd();
                } });
                return n;
            };
            // чья сторона носит снаряжение героя: игрок («p»). В просчёте
            // «мозга» кресла меняются каждый полуход, и сторона переезжает
            // вместе с игроком (B.watch.gear, aiBrain.js); в бою Арены
            // снаряжения нет ни у кого
            A.gearSide = () => (B.watch ? B.watch.gear : "p");
            // W264 (юзер): Жезл древних — удар по первым за бой существам
            // противника (зовёт addUnit после явления из портала)
            A.wandStrike = function wandStrike(u) {
                if (!B || B.stopped || !B.units.includes(u)) return;
                const p = cellXY(u.col, u.row);
                // цифру урона рисует сам damageUnit — здесь только имя жезла
                floatText(p.x, p.y - 96, "✦ " + GAME_LOC.t(`item.${G.equip.slots.hand}.name`), 0x9fd8ff);
                fxEvent("spellHit", { x: p.x, y: p.y - 16, color: 0x7fd8ff, scale: 0.8 });
                punch(u.node);
                sfx("chpoc");
                damageUnit(u, 1, null, "dam");
            };
            A.addUnit = function addUnit(side, cardId, col, row, opts = {}) {
                if (!root) return null; // сцена уже вышла: поле уничтожено, призыву некуда
                const def = CARDS[cardId];
                // «Сдвиг N» (tim202/tim203, просил юзер): существо появляется
                // не сразу — на клетке значок-счётчик (delayPlace). Нулевой
                // итоговый «Сдвиг» (сняла «Машина времени») — призыв сразу.
                // «Паровой стрелятель» (tim214): в «Сдвиге» бывают и
                // постройки. opts.noDelay — само появление значка
                // (delayArrive), opts.testSummon — тест-хук _spawn
                if ((def.type === "unit" || def.type === "building")
                    && def.delay && !opts.noDelay && !opts.testSummon) {
                    // «Долгий сдвиг» (firstDelayMinus; W99 — спека юзера):
                    // ПЕРВЫЕ ТРИ призыва стороны со «Сдвигом» из своей
                    // карты приходят на 1 ход раньше (0 — сразу);
                    // abilityN — сколько призывов ускоряется (3)
                    let dv = A.effDelayVal(def.delay, side);
                    if (dv > 0 && (B.heroFlags.delayMinus[side] || 0) < 3) {
                        const hd = heroAbilityDef(side, "firstDelayMinus");
                        if (hd) {
                            B.heroFlags.delayMinus[side] =
                                (B.heroFlags.delayMinus[side] || 0) + 1;
                            dv -= hd.abilityVal || 1;
                            heroAbilUse(side, "firstDelayMinus"); // W124
                        }
                    }
                    if (dv > 0) {
                        A.delayPlace(side, cardId, col, row, { ...opts, left: dv });
                        return null;
                    }
                }
                // «Тордин Изобретатель» (firstEnemyDelay): первые два
                // призванных в бою существа противника владельца способности
                // убираются с поля боя и получают «Сдвиг 3» (вернутся через
                // 3 хода; skipDelayCurse — чтобы возврат не тратил второй
                // заряд той же карты). Постройки и токены жетоны — «существа»
                // здесь только type === "unit".
                if (def.type === "unit" && !opts.testSummon
                    && !opts.skipDelayCurse) {
                    const foeT = side === "p" ? "e" : "p";
                    const hdT = heroAbilityDef(foeT, "firstEnemyDelay");
                    if (hdT && (B.heroFlags.enemySummonDelay[foeT] || 0) < 2) {
                        B.heroFlags.enemySummonDelay[foeT] =
                            (B.heroFlags.enemySummonDelay[foeT] || 0) + 1;
                        heroAbilUse(foeT, "firstEnemyDelay"); // W124
                        A.delayPlace(side, cardId, col, row,
                            { token: !!opts.token, directPlay: !!opts.directPlay,
                              left: hdT.abilityVal || 3, skipDelayCurse: true });
                        return null;
                    }
                }
                const u = { side, def, col, row, hp: def.hp, curAtk: def.atk || 0, auraHp: 0, bonusAtk: 0,
                    // «Ковка оружия» (tim208): ход появления — «появившиеся
                    // в этот ваш ход» ловятся сравнением с ним
                    bornTurn: B.turnNo,
                    // жетон — существо без карты призыва (засада, культ, дух
                    // предка, волки): «Гоблин-вождь» такие не возвращает
                    token: !!opts.token,
                    // W411: карта-источник (для ховер-подсказки: токен
                    // призыва показывает карту, которая его призвала)
                    fromCard: opts.fromCard || null };
                const node = makeUnitNode(u);
                u.node = node;
                node.scale.set(0.2);
                root.unitsLayer.addChild(node);
                const sp = cellXY(col, row);
                // W59 (юзер): появление существа/постройки — ПОРТАЛ, который
                // играет ЗА 0.5с ДО появления: юнит скрыт (visible=false),
                // портал играет на клетке, на нуле таймера юнит показывается
                // и вырастает (бывший punch приезда — в тике arrivals),
                // портал гасится (stop — затухание 0.3с в ядре pixelfx).
                // Умер, не явившись (ловушка на призыв и т.п.) — портал
                // просто доигрывает, показа нет
                node.visible = false;
                const portalFx = fxEvent("portal", {
                    x: sp.x, y: sp.y + 24, color: fxColorOf(def.elem),
                    scale: opts.token ? 0.72 : 1,
                });
                const arrEntry = { u, node, life: 0.5 / animK(), fx: portalFx,
                    after: null }; // «после явления» — см. afterArrive
                arrivals.push(arrEntry);
                // «После призыва» — только ПОСЛЕ явления существа из портала
                // (просил юзер): портал → существо показалось → рывок/удар.
                // Раньше «Скорость» разрешалась сразу: удар и цифра урона
                // выскакивали раньше существа, а glide доезжал скрытым —
                // телепорт вместо плавной пробежки. Тест-хук _spawn
                // (opts.testSummon) разрешает синхронно, как прежде.
                const afterArrive = (fn) => {
                    if (opts.testSummon) { fn(); return; }
                    (arrEntry.after = arrEntry.after || []).push(fn);
                };
                multiFury(cardId, side); // «Ярость природы» (Рыжий лес, W54)
                multiValor(cardId, side); // «Растущая доблесть» (Белая пуща, W62)
                multiWeave(cardId, side); // «Переплетение сил» (Небесный дворец, W75)
                multiStudy(cardId, side); // «Глубокое изучение» (Магодром, W79)
                multiPlague(cardId, side); // «Зараза из глубин» (Некро-раскопки, W82)
                multiPortal(cardId, side); // «Из портала» (Портал в бездну, W95)
                sfx("aqua"); // призыв (обе стороны)
                B.units.push(u);
                recalcAuras(); // строение могло появиться раньше юнита — аура живёт всегда
                // «Мортис» (firstSummonSlay): первое призванное в бою
                // существо противника владельца способности сразу умирает
                // (штатная смерть killUnit). Хук стоит раньше прочих
                // «после явления» — собственные рывки/выстрелы существа не
                // успевают сработать.
                if (def.type === "unit" && !opts.testSummon
                    && B.units.includes(u)) {
                    const foeM = side === "p" ? "e" : "p";
                    const hdM = heroAbilityDef(foeM, "firstSummonSlay");
                    if (hdM && !B.heroFlags.firstSummonSlay[foeM]) {
                        B.heroFlags.firstSummonSlay[foeM] = true;
                        heroAbilUse(foeM, "firstSummonSlay"); // W124
                        afterArrive(() => {
                            if (!B.units.includes(u)) return;
                            const kp = cellXY(u.col, u.row);
                            floatText(kp.x, kp.y - 66, "☠", 0xef9f8c);
                            killUnit(u, null);
                        });
                    }
                }
                // «Всецветный дух» (all321, W279 — спека юзера): когда
                // существо приходит на поле боя, оно получает +1/+1 за
                // каждую РАЗНУЮ стихию других существ и построек (обе
                // стороны; сам дух не считается). Бонус перманентный —
                // bonusAtk + жизни, как у «Хранителя леса»
                if (def.type === "unit" && def.elemArrive
                    && B.units.includes(u)) {
                    const n = fieldElemCount(u);
                    if (n) {
                        u.bonusAtk += n;
                        u.hp += n;
                        recalcAuras();
                        const an = u.node.getChildByName("atk");
                        if (an) an.text = String(u.curAtk);
                        const hn = u.node.getChildByName("hp");
                        if (hn) hn.text = String(u.hp);
                        const p = cellXY(u.col, u.row);
                        floatText(p.x, p.y - 75, `+${n}⚔ +${n}♥`, 0xdca8f0);
                        sfx("chpoc");
                    }
                }
                // «Неверная сборка» (dec355, спека юзера): когда это
                // существо приходит на поле боя, соседние с ним (верт/гориз)
                // СВОИ существа с уроном ниже, чем у него, получают его
                // значение урона (bonusAtk — перманентно, до его curAtk)
                if (def.type === "unit" && def.arriveShareAtk
                    && B.units.includes(u)) {
                    const ua = u.curAtk || 0;
                    let shared = 0;
                    for (const v of B.units) {
                        if (v === u || v.side !== side || v.def.type !== "unit"
                            || !B.units.includes(v)) continue;
                        if (Math.abs(v.col - col) + Math.abs(v.row - row) !== 1)
                            continue;
                        if ((v.curAtk || 0) >= ua) continue;
                        const add = ua - (v.curAtk || 0);
                        v.bonusAtk += add;
                        shared += 1;
                        recalcAuras();
                        const vn = v.node.getChildByName("atk");
                        if (vn) vn.text = String(v.curAtk);
                        const vp = cellXY(v.col, v.row);
                        floatText(vp.x, vp.y - 60, `+${add}⚔`, 0x9fd489);
                        punch(v.node);
                    }
                    if (shared) sfx("chpoc");
                }
                // «Игрушка» (tim339, W340 — спека юзера): когда приходит в
                // игру, получает +1/+1 за КАЖДЫЙ ДРУГОЙ Механизм на поле боя
                // (обе стороны; постройки и она сама не считаются). Бонус
                // перманентный — bonusAtk + жизни, как у «Всецветного духа»
                if (def.type === "unit" && def.mechArrive
                    && B.units.includes(u)) {
                    const n = fieldMechCount(u);
                    if (n) {
                        u.bonusAtk += n;
                        u.hp += n;
                        recalcAuras();
                        const an = u.node.getChildByName("atk");
                        if (an) an.text = String(u.curAtk);
                        const hn = u.node.getChildByName("hp");
                        if (hn) hn.text = String(u.hp);
                        const p = cellXY(u.col, u.row);
                        floatText(p.x, p.y - 75, `+${n}⚔ +${n}♥`, 0xb7d0ef);
                        sfx("chpoc");
                        onBuff(u, n, n); // «Корона леса»/echo-баффы
                    }
                }
                // «Монстр стихий» (all326, W283 — спека юзера): когда
                // существо приходит на поле боя, оно наносит 1 урон КАЖДОМУ
                // вражескому существу (постройки — не существа; W73: под
                // «Лесным оплотом» и постройки — effCreature, как у прочих
                // способностей призыва). Удар — после явления из портала;
                // сам погиб от ловушки на призыве — способность молчит
                if (def.type === "unit" && def.elemSplash
                    && B.units.includes(u)) {
                    afterArrive(() => {
                        if (!B.units.includes(u)) return;
                        const foes = B.units.filter((v) => v.side !== side
                            && effCreature(v) && B.units.includes(v));
                        if (!foes.length) return;
                        const spN = cellXY(u.col, u.row);
                        floatText(spN.x, spN.y - 96,
                            GAME_LOC.t(`card.${cardId}.name`), 0xdca8f0);
                        for (const v of foes) {
                            if (!B.units.includes(v)) continue;
                            const vp = cellXY(v.col, v.row);
                            fxEvent("buff", { x: vp.x, y: vp.y - 12,
                                scale: 0.8 });
                        }
                        sfx("chpoc");
                        // W381: удары по разным врагам — с паузой 0.2с
                        let fi = 0;
                        A.paceSeries(() => {
                            for (;;) {
                                if (fi >= foes.length) return null;
                                const v = foes[fi++];
                                if (!B.units.includes(v)) continue; // пал от предыдущего
                                return { key: v, run: () => {
                                    if (!B.units.includes(v)) return;
                                    damageUnit(v, abilDmgBump(u, def.elemSplash),
                                        u, "dam");
                                } };
                            }
                        }, { ctx: { hint: A.fxHint, spell: A.spellCasting,
                            castSide: A.castSide, src: A.curDmgSrc() },
                            finish: () => { refreshHud(); } });
                    });
                }
                // Второе существо стороны на этом ходу (B.turnSummons —
                // сброс в начале каждого хода). Считаются СУЩЕСТВА (постройки
                // нет); приход через «Сдвиг» проходит через тот же addUnit —
                // считается тоже. Точка общая для ОБОИХ сторон (heroDefOf
                // смотрит героя своей стороны)
                if (def.type === "unit") {
                    B.turnSummons[side] = (B.turnSummons[side] || 0) + 1;
                    if (B.turnSummons[side] === 2) {
                        // «Бешеные шестерни» (wtGears, W79; W351 — поправка
                        // юзера: было «третье существо, +1 энергии»):
                        // +1 энергия и +1 карта
                        if (heroAbilityDef(side, "secondSummonGain")) {
                            if (side === "p") { B.energy += 1; drawCards(1); }
                            else { B.eEnergy += 1; drawEnemy(1); }
                            heroAbilUse(side, "secondSummonGain"); // W124
                            floatText(960, side === "p" ? 700 : 380,
                                "+1⚡ +1 " + GAME_LOC.t("card.grw20.draw"),
                                0xffd98c);
                            punch(root.hud);
                            sfx("chpoc");
                        }
                        // «Некро-стражи» (necGuards, W82 — спека юзера):
                        // ВТОРОЙ призыв владельца за ход получает
                        // «Выкапывание 1»
                        if (heroAbilityDef(side, "secondSummonDig")
                            && B.units.includes(u)) {
                            addExhuming(u, (u.exhuming || 0) + 1);
                            heroAbilUse(side, "secondSummonDig"); // W124
                            const gp = cellXY(u.col, u.row);
                            floatText(gp.x, gp.y - 84,
                                "⛏ " + GAME_LOC.t("spell.exhuming.name"),
                                0xc9b98c);
                            sfx("chpoc");
                            onEffectGain(u); // «Изменённый» (W84): выданное «Выкапывание»
                        }
                    }
                }
                // «Тёмный царь» (wtDarkKing, W81 — спека юзера): когда его
                // существо приходит в игру (любой призыв — рука, эффекты,
                // «Сдвиг»; постройки не считаются), оно наносит 1 урон СЕБЕ
                // и 2 урона случайному врагу (поправка юзера W98: было
                // 1, увеличен урон по врагу; существу/постройке; врагов на
                // поле нет — удар уходит в базу, «последний билет»)
                if (def.type === "unit") {
                    if (heroAbilityDef(side, "summonPain") && B.units.includes(u)) {
                        heroAbilUse(side, "summonPain"); // W124
                        const pp = cellXY(u.col, u.row);
                        floatText(pp.x, pp.y - 66, "−1♥", 0xef9f8c);
                        punch(u.node);
                        damageUnit(u, 1, null, "dam");
                        const foes = B.units.filter((v) => v.side !== side
                            && B.units.includes(v));
                        const pick = (Math.random() * (foes.length + 1)) | 0;
                        if (pick >= foes.length) {
                            damageBase(side === "p" ? "e" : "p", 2,
                                side === "p" ? { x: 960, y: 60, fill: 0xff8f6e }
                                    : { x: 960, y: 840, fill: 0xff5f4e });
                        } else {
                            const fp = cellXY(foes[pick].col, foes[pick].row);
                            floatText(fp.x, fp.y - 60, "2", 0xff8f6e);
                            damageUnit(foes[pick], 2, u, "dam");
                        }
                    }
                }
                // W264 (юзер): Жезл древних (артефакт героя, надет) — первое
                // за бой существо ПРОТИВНИКА, пришедшее в игру (любой призыв —
                // рука, эффекты, жетоны, «Сдвиг»; постройки не считаются),
                // получает 1 урон — после явления из портала; W436: Жезл
                // древних богов — первые три. Заряды B.wandLeft ставит
                // arenaScene по надетому жезлу (бой Арены и симы — без него)
                if (def.type === "unit" && B.wandLeft > 0
                    && gearSide() === (side === "e" ? "p" : "e")
                    && B.units.includes(u)) {
                    B.wandLeft -= 1;
                    afterArrive(() => wandStrike(u));
                }
                // «Носитель пламени» (dstr297, W100 — спека юзера): приходит
                // с собственным счётчиком «Призыв N» (selfSummonMark). Это
                // НЕ «Сдвиг» — существо стоит на поле сразу; счётчик тикает
                // штатным summonTick (начало хода владельца), на нуле из
                // колоды владельца призывается случайное существо рядом
                // с носителем. После явления из портала — метка должна
                // видеть живой узел
                if (def.type === "unit" && def.selfSummonMark
                    && B.units.includes(u)) {
                    afterArrive(() => {
                        if (B.units.includes(u))
                            summonTarget(u, def.selfSummonMark);
                    });
                }
                // «Возврат N» ПОСТРОЙКИ («Стык эпох» tim228, просил юзер):
                // тот же тик returnTick в upkeep владельца, что у существ —
                // блок «Возврата» ниже живёт только в ветке существ, поэтому
                // постройке счётчик ставится отдельно. «В прошлом»
                // (firstReturnPlus) усиливает и постройку — это «призыв»
                if (def.type === "building" && def.returnN && !u.token) {
                    let rv = def.returnN;
                    // W99 (спека юзера): ПЕРВЫЕ ДВА призыва со «Возвратом»
                    if ((B.heroFlags.returnPlus[side] || 0) < 2) {
                        const hdR = heroAbilityDef(side, "firstReturnPlus");
                        if (hdR) {
                            B.heroFlags.returnPlus[side] =
                                (B.heroFlags.returnPlus[side] || 0) + 1;
                            rv += hdR.abilityVal || 2;
                            heroAbilUse(side, "firstReturnPlus"); // W124
                        }
                    }
                    u.ret = rv;
                    returnMarkDraw(u);
                }
                // «Закат перворожденных» (sg246, W55): после розыгрыша — 6
                // верхних карт колоды владельца в сброс (добор идёт с конца
                // массива — верх колоды это pop()); за каждое сброшенное
                // заклинание соседние (верт/гориз) с постройкой существа
                // ОБЕИХ сторон получают −1 к урону (в спеке «соседние
                // существа» без стороны). Существам позже summoned —
                // дебаффа нет: эффект разовый, при розыгрыше
                if (def.type === "building" && def.sunsetMill) {
                    const deck = side === "p" ? B.deck : B.eDeck;
                    const discard = side === "p" ? B.discard : B.eDiscard;
                    const milled = [];
                    // W440: пачка карт одного эффекта — один триггер
                    // «Машины судного дня» (общая метка на вызовы сброса)
                    const growEff = {};
                    for (let k = 0; k < def.sunsetMill && deck.length; k++) {
                        const id = deck.pop();
                        discard.push(id);
                        milled.push(id);
                        noteDiscard(1, side, [id], "discard", growEff);
                    }
                    const millP = cellXY(col, row);
                    if (milled.length)
                        floatText(millP.x, millP.y - 90, "⤓ " + milled.length,
                            0xc9b98c);
                    const spells = milled.filter((id) => CARDS[id]
                        && CARDS[id].type === "spell").length;
                    if (spells > 0) {
                        for (const v of B.units.slice()) {
                            if (v === u || v.def.type !== "unit"
                                || !B.units.includes(v)) continue;
                            if (Math.abs(v.col - col)
                                + Math.abs(v.row - row) !== 1) continue;
                            v.bonusAtk = (v.bonusAtk || 0) - spells;
                            const p2 = cellXY(v.col, v.row);
                            floatText(p2.x, p2.y - 39, `−${spells}⚔`, 0xef9f8c);
                            punch(v.node);
                        }
                        recalcAuras();
                        sfx("chpoc");
                    }
                }
                // «Ковка оружия» (tim208): розыгрыш в этом же ходу — существо,
                // появившееся ПОСЛЕ заклинания, тоже получает бонус (спека:
                // «все существа, появившиеся на поле боя в этот ваш ход»)
                if (def.type === "unit" && B.forge && B.forge[side]
                    && B.forge[side].turn === B.turnNo) {
                    u.bonusAtk += B.forge[side].amt;
                    recalcAuras();
                    floatText(sp.x, sp.y - 60, `+${B.forge[side].amt}⚔`, 0x9fd489);
                }
                if (def.type === "unit"
                    // W73 («Лесной оплот»): призыв ПОСТРОЙКИ под боссом —
                    // тоже призыв существа для прибытийных эффектов:
                    // «Эльфийский друид» даёт +1⚡, «Три монолита» ищут
                    // карту, аура-баффы (лагерь/монолит/болото) ложатся
                    // на постройку. Внутри всё остальное отсечено
                    // собственными def-гейтами (скорость/скелеты/жетоны)
                    || (def.type === "building"
                        && heroHasAbility(side, "bldUnits"))) {
                    // «Отряд эльфов» (grw27): при призыве потратить ВСЮ
                    // оставшуюся энергию — существо получает столько урона и
                    // жизней. bonusAtk — его снимает «Извлечение духа», как
                    // остальные эффекты карт
                    if (def.energyToStats) {
                        const pool = side === "p" ? B.energy : B.eEnergy;
                        if (pool > 0) {
                            if (side === "p") B.energy = 0; else B.eEnergy = 0;
                            u.bonusAtk += pool;
                            u.hp += pool;
                            recalcAuras();
                            const an = u.node.getChildByName("atk");
                            if (an) an.text = String(u.curAtk);
                            const hn = u.node.getChildByName("hp");
                            if (hn) hn.text = String(u.hp);
                            const p = cellXY(col, row);
                            floatText(p.x, p.y - 75, `+${pool}⚔ +${pool}♥`, 0x9fd489);
                            floatText(960, side === "p" ? 840 : 240, `−${pool}⚡`, 0xffd98c);
                            sfx("chpoc");
                        }
                    }
                    // «Хранитель леса» (grw22): при призыве урон и жизни = числу
                    // СВОИХ Животных на поле (включая его самого — он уже в
                    // B.units). База карты 1/1, масштаб уходит в bonusAtk — его
                    // снимает «Извлечение духа», как остальные эффекты
                    if (def.keeperScale) {
                        let n = 0;
                        for (const o of B.units) if (o.side === side
                            && o.def.type === "unit" && o.def.creature === "animal") n += 1;
                        if (n > (def.atk || 0)) u.bonusAtk += n - (def.atk || 0);
                        if (n !== u.hp) u.hp = n;
                        recalcAuras();
                        const an = u.node.getChildByName("atk");
                        if (an) an.text = String(u.curAtk);
                        const hn = u.node.getChildByName("hp");
                        if (hn) hn.text = String(u.hp);
                        const p = cellXY(col, row);
                        floatText(p.x, p.y - 75, `${n}⚔/${n}♥`, 0x9fd489);
                        sfx("chpoc");
                    }
                    // военный лагерь: существо, призванное рядом (верт/гориз),
                    // получает +1 к урону за каждый лагерь — перманентно
                    let camp = 0;
                    for (const o of B.units) if (o !== u && o.side === side
                        && o.def.type === "building" && o.def.campAura
                        && Math.abs(o.col - col) + Math.abs(o.row - row) === 1) camp += o.def.campAura;
                    if (camp) {
                        u.bonusAtk += camp;
                        recalcAuras();
                        const p = cellXY(col, row);
                        floatText(p.x, p.y - 60, `+${camp}⚔`, 0x9fd489);
                    }
                    // «Лесной монолит»: существо, призванное рядом (верт/гориз)
                    // с этой постройкой, получает +1 к жизням за монолит —
                    // перманентно (зеркало военного лагеря)
                    let grove = 0;
                    for (const o of B.units) if (o !== u && o.side === side
                        && o.def.type === "building" && o.def.groveAura
                        && Math.abs(o.col - col) + Math.abs(o.row - row) === 1) grove += o.def.groveAura;
                    if (grove) {
                        u.hp += grove;
                        recalcAuras();
                        const hn = u.node.getChildByName("hp");
                        if (hn) hn.text = String(u.hp);
                        const p = cellXY(u.col, u.row);
                        floatText(p.x, p.y - 75, `+${grove}♥`, 0x9fd489);
                    }
                    // «Король-призрак» (dec318): Призрак (подтип ghost) приходит
                    // на поле боя — каждый ДРУГОЙ живой Король его стороны
                    // получает +1/0, а сам Призрак приходит с +1/+1 за каждого
                    // такого Короля. Бонусы перманентные; сам Король на свой
                    // приход не реагирует (его способность — про других)
                    if (def.subtype === "ghost") {
                        let kings = 0;
                        for (const o of B.units) {
                            if (o === u || o.side !== side || !o.def.kingGhost
                                || o.def.type !== "unit" || !B.units.includes(o)) continue;
                            kings++;
                            o.bonusAtk += 1;
                            recalcAuras();
                            const kn = o.node.getChildByName("atk");
                            if (kn) kn.text = String(o.curAtk);
                            const kp = cellXY(o.col, o.row);
                            floatText(kp.x, kp.y - 60, "+1⚔", 0xb7d0ef);
                            punch(o.node);
                        }
                        if (kings) {
                            u.bonusAtk += kings;
                            u.hp += kings;
                            recalcAuras();
                            const an = u.node.getChildByName("atk");
                            if (an) an.text = String(u.curAtk);
                            const hn = u.node.getChildByName("hp");
                            if (hn) hn.text = String(u.hp);
                            const gp = cellXY(u.col, u.row);
                            floatText(gp.x, gp.y - 78, `+${kings}⚔ +${kings}♥`, 0xb7d0ef);
                            sfx("chpoc");
                        }
                    }
                    // «Разложенные кости» (dec143): существо, призванное рядом
                    // (верт/гориз) с этой постройкой, получает «Выкапливание 1»
                    // за каждую постройку — счётчик общий с меткой/Мортисом.
                    // ОБЩЕЕ ПРАВИЛО (просил юзер, W138): выданное костями
                    // «Выкапливание» не действует на существ, пришедших
                    // из сброса (opts.rebirth — возврат exhumingReplay),
                    // иначе кости + «Иллюзия» (wis108: пришла 0/0, умерла —
                    // вернулась — кости снова выдали — умерла…) зацикливают
                    // возврат навсегда (петля 20261117 k=4477)
                    let bones = 0;
                    for (const o of B.units) if (o !== u && o.side === side
                        && o.def.type === "building" && o.def.bonePile
                        && Math.abs(o.col - col) + Math.abs(o.row - row) === 1) bones += 1;
                    if (bones && !opts.rebirth) {
                        addExhuming(u, (u.exhuming || 0) + bones);
                        const bp = cellXY(col, row);
                        floatText(bp.x, bp.y - 96,
                            "⛏ " + GAME_LOC.t("spell.exhuming.name"), 0xc9b98c);
                        sfx("chpoc");
                        onEffectGain(u); // «Изменённый» (W84): выданное «Выкапывание»
                    }
                    // Врождённое «Выкапливание N» (dec146 «Восставший
                    // нетопырь»): счётчик общий с меткой/Мортисом/костями.
                    // ОБЩЕЕ ПРАВИЛО (просил юзер): написанное на существе
                    // «Выкапливание» НЕ работает при призыве этого существа
                    // из сброса эффектом «Выкапливания» (opts.rebirth —
                    // возврат exhumingReplay), иначе нетопырь бесконечен
                    if (def.exhuming && !opts.rebirth)
                        addExhuming(u, (u.exhuming || 0) + def.exhuming);
                    // «Восставший нетопырь» (dec146): после появления сбрасывает
                    // summonDiscard случайных карт с руки (пустая рука —
                    // эффекта нет). Срабатывает при ЛЮБОМ появлении —
                    // розыгрыш и возврат выкапыванием
                    if (def.summonDiscard
                        && (side === "p" ? B.hand : B.eHand).length)
                        randomDiscard(side, def.summonDiscard);
                    // «Скелет послушника» (dec148): после появления разыгрывает
                    // случайное заклинание стоимостью ≤N из СВОЕГО сброса —
                    // бесплатно (энергия не тратится); любое появление,
                    // как у dec146
                    if (def.acolyteCast) acolyteCast(side, def.acolyteCast);
                    // «Меч в алтаре» (wis104): существо, призванное рядом с
                    // этой постройкой, получает +1⚔ за каждую ЕЁ жизнь,
                    // после чего меч-постройка погибает (штатный killUnit:
                    // каскады смерти/возврат героем работают).
                    for (const o of B.units.slice()) {
                        if (o === u || o.side !== side || o.def.type !== "building"
                            || !o.def.altarSword || !B.units.includes(o)
                            || Math.abs(o.col - col) + Math.abs(o.row - row) !== 1) continue;
                        const k = Math.max(0, o.hp | 0);
                        if (k > 0) {
                            u.bonusAtk += k;
                            recalcAuras();
                            const an = u.node.getChildByName("atk");
                            if (an) an.text = String(u.curAtk);
                            const p = cellXY(u.col, u.row);
                            floatText(p.x, p.y - 60, `+${k}⚔`, 0x9fd489);
                            sfx("chpoc");
                        }
                        const op = cellXY(o.col, o.row);
                        floatText(op.x, op.y - 90, GAME_LOC.t(`card.${cardIdOf(o.def)}.name`), 0xb7d0ef);
                        killUnit(o, null);
                    }
                    // «Три монолита» (grw26): призыв СВОЕГО существа по соседству
                    // — поиск в колоде существа с ценой на 1 больше призванного
                    // и в руку; монолит при этом теряет 1 жизнь (может и умереть)
                    for (const o of B.units.slice()) {
                        if (o === u || o.side !== side || o.def.type !== "building"
                            || !o.def.monolith || !B.units.includes(o)
                            || Math.abs(o.col - col) + Math.abs(o.row - row) !== 1) continue;
                        // W276: в бою ИИ против ИИ «p» — тоже ИИ: поиск
                        // выбирает он (зеркалом), панели игрока нет
                        if (side !== "p") monolithEnemyTake(def.cost + 1);
                        else if (pIsAI()) aiForP(() => monolithEnemyTake(def.cost + 1));
                        else queueMonolithSearch(def.cost + 1);
                        const mp = cellXY(o.col, o.row);
                        floatText(mp.x, mp.y - 60, "−1♥", 0xef9f8c);
                        punch(o.node);
                        damageUnit(o, 1, null, "monolith");
                    }
                    // «Модифицированные реликвии» (nec285, W82 — спека
                    // юзера): существо владельца, пришедшее на поле боя по
                    // соседству с этой постройкой, получает +1 к своему
                    // МИНИМАЛЬНОМУ параметру (урон или жизни; равенство —
                    // урон). Приход через «Сдвиг» — тоже приход (общий
                    // addUnit); постройка не «существо» — не усиливается
                    if (effCreature(u)) for (const o of B.units.slice()) {
                        if (o === u || o.side !== side || o.def.type !== "building"
                            || !o.def.relicsBuff || !B.units.includes(o)
                            || Math.abs(o.col - col) + Math.abs(o.row - row) !== 1) continue;
                        const p = cellXY(u.col, u.row);
                        if ((u.curAtk || 0) <= (u.hp || 0)) { // минимальный — урон
                            u.bonusAtk = (u.bonusAtk || 0) + 1;
                            recalcAuras();
                            const an = u.node.getChildByName("atk");
                            if (an) an.text = String(u.curAtk);
                            floatText(p.x, p.y - 39, "+1⚔", 0xc79af0);
                            onBuff(u, 1, 0);
                        } else { // минимальный — жизни
                            u.hp += 1;
                            const hn = u.node.getChildByName("hp");
                            if (hn) hn.text = String(u.hp);
                            floatText(p.x, p.y - 39, "+1♥", 0x9fd489);
                            onBuff(u, 0, 1);
                        }
                        fxEvent("buff", { x: p.x, y: p.y - 12, scale: 0.7 });
                        sfx("chpoc");
                    }
                    // «Экзоброня» (tim341, W340 — спека юзера): существо,
                    // пришедшее в соседнюю (верт/гориз) клетку с этой
                    // постройкой, получает +1/+1 и ДОПОЛНИТЕЛЬНЫЙ тип
                    // существа «Механизм» (u.extraSub — isMech/hasSub).
                    // Тип даётся один раз и навсегда; постройка не
                    // «существо» и сама не усиливается
                    if (effCreature(u)) for (const o of B.units.slice()) {
                        if (o === u || o.side !== side || o.def.type !== "building"
                            || !o.def.exoArmor || !B.units.includes(o)
                            || Math.abs(o.col - col) + Math.abs(o.row - row) !== 1) continue;
                        u.bonusAtk = (u.bonusAtk || 0) + 1;
                        u.hp += 1;
                        u.extraSub = "mech";
                        recalcAuras();
                        const an = u.node.getChildByName("atk");
                        if (an) an.text = String(u.curAtk);
                        const hn = u.node.getChildByName("hp");
                        if (hn) hn.text = String(u.hp);
                        const p = cellXY(u.col, u.row);
                        floatText(p.x, p.y - 96,
                            `+1⚔ +1♥ · ${GAME_LOC.t("sub.mech")}`, 0xb7d0ef);
                        fxEvent("buff", { x: p.x, y: p.y - 12, scale: 0.7 });
                        punch(u.node);
                        sfx("chpoc");
                        onBuff(u, 1, 1);
                    }
                    // W343/W345 «Клейтроник» (спека юзера): когда ПЕРВОЕ за
                    // ход СВОЁ существо приходит на поле боя, оно наносит
                    // 1 урон случайному врагу за каждое существо/постройку на
                    // поле боя того же типа (см. heroSummonTypeBlast). Удар —
                    // после явления из портала; тип от соседней «Экзоброни»
                    // (extraSub «mech») уже проставлен блоком выше, поэтому
                    // учитывается.
                    if (def.type === "unit" && B.units.includes(u)) {
                        if (heroHasAbility(side, "summonTypeBlast"))
                            afterArrive(() => heroSummonTypeBlast(u));
                    }
                    // «Болото рождения» (dec151): призванное рядом (верт/гориз)
                    // СВОЁ существо получает +2⚔/+2♥, постройка при этом
                    // теряет 2 жизни (может умереть — штатный damageUnit)
                    for (const o of B.units.slice()) {
                        if (o === u || o.side !== side || o.def.type !== "building"
                            || !o.def.birthSwamp || !B.units.includes(o)
                            || Math.abs(o.col - col) + Math.abs(o.row - row) !== 1) continue;
                        u.bonusAtk += 2;
                        u.hp += 2;
                        recalcAuras();
                        const an = u.node.getChildByName("atk");
                        if (an) an.text = String(u.curAtk);
                        const hn = u.node.getChildByName("hp");
                        if (hn) hn.text = String(u.hp);
                        const up = cellXY(u.col, u.row);
                        floatText(up.x, up.y - 66, "+2⚔ +2♥", 0x9fd489);
                        punch(u.node);
                        sfx("chpoc");
                        const sp = cellXY(o.col, o.row);
                        floatText(sp.x, sp.y - 60, "−2♥", 0xef9f8c);
                        punch(o.node);
                        damageUnit(o, 2, null, "monolith");
                    }
                    // «Эльфийский друид»: каждый призыв СУЩЕСТВА даёт
                    // владельцу каждого друида на поле +1 энергии — будит
                    // и призыв друида («другое существо» — не он сам).
                    // ПРИЗЫВ ПОСТРОЙКИ под «Лесным оплотом» (bldUnits) —
                    // тоже призыв существа: гейт этого блока выше (W73)
                    // впускает постройки, проверено пробой W139
                    // (probe_w139_druid.mjs: ghBastion играет grw10 → +1⚡)
                    for (const o of B.units) {
                        if (o === u || o.side !== side || o.def.ability !== "druidEnergy"
                            || !B.units.includes(o)) continue;
                        if (side === "p") B.energy += 1; else B.eEnergy += 1;
                        const p = cellXY(o.col, o.row);
                        floatText(p.x, p.y - 66, "+1⚡", 0xffd98c);
                        punch(o.node);
                        sfx("chpoc");
                        packFrenzy(o); // «Безумие стаи»: способность друида сработала
                    }
                    // «Конница» (speedSummonAtk, просил юзер): каждое
                    // существо стороны СО СВОЕЙ «Скоростью» (любой — unitDash:
                    // dash1/dashN/dashN-флаг «Наездника грифона») получает
                    // при призыве +N к урону. Ставим ДО собственного рывка —
                    // удар рывком уже с бонусом. Тест-хук _spawn подстройку
                    // героя не триггерит.
                    if (def.type === "unit" && unitDash(def) > 0
                        && !opts.testSummon) {
                        const hdS = heroAbilityDef(side, "speedSummonAtk");
                        if (hdS) {
                            heroAbilUse(side, "speedSummonAtk"); // W124
                            u.bonusAtk = (u.bonusAtk || 0) + (hdS.abilityVal || 1);
                            recalcAuras();
                            const anS = u.node.getChildByName("atk");
                            if (anS) anS.text = String(u.curAtk);
                            const spS = cellXY(col, row);
                            floatText(spS.x, spS.y - 96,
                                `+${hdS.abilityVal || 1}⚔`, 0x9fd489);
                            sfx("chpoc");
                        }
                    }
                    // «Возврат N» (tim215/218/219/220, просил юзер): спустя N
                    // ходов после призыва существо вернётся в руку (тик — в
                    // начале хода владельца, returnTick). «В прошлом»
                    // (firstReturnPlus; W99 — спека юзера): первые ДВА за
                    // бой призыва стороны со «Возвратом» приходят с
                    // счётчиком на 2 больше.
                    // Только СУЩЕСТВА: у построек «Возврат» ставится своим
                    // блоком выше (W73 — постройка-босса сюда не доходит,
                    // счётчик не задвоится)
                    if (def.returnN && !u.token && def.type === "unit") {
                        let rv = def.returnN;
                        if ((B.heroFlags.returnPlus[side] || 0) < 2) {
                            const hdR = heroAbilityDef(side, "firstReturnPlus");
                            if (hdR) {
                                B.heroFlags.returnPlus[side] =
                                    (B.heroFlags.returnPlus[side] || 0) + 1;
                                rv += hdR.abilityVal || 2;
                                heroAbilUse(side, "firstReturnPlus"); // W124
                            }
                        }
                        u.ret = rv;
                        returnMarkDraw(u);
                    }
                    // «Целитель царства» (tim219): при появлении даёт 2 жизни
                    // случайному соседнему (верт/гориз) СВОЕМУ существу
                    if (def.healArrive) {
                        const near = B.units.filter((v) => v !== u && v.side === side
                            && v.def.type === "unit"
                            && Math.abs(v.col - col) + Math.abs(v.row - row) === 1);
                        if (near.length) {
                            healUnit(near[(Math.random() * near.length) | 0], def.healArrive);
                            const hpA = cellXY(col, row);
                            floatText(hpA.x, hpA.y - 75, `+${def.healArrive}♥`, 0x9fd489);
                            sfx("chpoc");
                        }
                    }
                    // «Герой прошлого» (tim232, просил юзер): появляется по
                    // соседству (верт/гориз) с СВОИМ существом — получает
                    // «Скорость 1»: рывок сразу после появления (summonDash,
                    // как у «Скорости 1» / «Часового механизма»). Без соседа
                    // «Скорости» нет — действует в начале хода как обычное
                    // существо (speed 1 в карте, W443)
                    if (def.nearSpeed && B.units.some((v) => v !== u
                        && v.side === side && v.def.type === "unit"
                        && B.units.includes(v)
                        && Math.abs(v.col - col) + Math.abs(v.row - row) === 1)) {
                        afterArrive(() => { // рывок — после явления (просил юзер)
                            summonDash(u);
                            const spN = cellXY(u.col, u.row);
                            floatText(spN.x, spN.y - 96,
                                "» " + GAME_LOC.t("status.speed.name"), 0xb7d0ef);
                            sfx("step");
                        });
                    }
                    // «Секироносец царства» (tim220): при появлении наносит 1
                    // урон случайному соседнему (верт/гориз) существу ВРАГА
                    // (постройки не существа; W73: под «Лесным оплотом»
                    // считаются — effCreature)
                    if (def.axeArrive) {
                        const foes = B.units.filter((v) => v.side !== side
                            && effCreature(v)
                            && Math.abs(v.col - col) + Math.abs(v.row - row) === 1);
                        if (foes.length) {
                            // «Отряд стрелков» (W72): урон способности — на 1 больше
                            damageUnit(foes[(Math.random() * foes.length) | 0],
                                abilDmgBump(u, def.axeArrive), u, "sword");
                            const axA = cellXY(col, row);
                            floatText(axA.x, axA.y - 75, `−${def.axeArrive}♥`, 0xef9f8c);
                        }
                    }
                    // «Скорость» — равноправная способность (unitDash в
                    // arenaCards: dash1/dashN-ключи и dashN-флаг «Наездника
                    // грифона» равнозначны): рывок после явления
                    if (unitDash(def))
                        afterArrive(() =>
                            honorRelayAct(u, () => summonDashN(u, unitDash(def))));
                    else if (def.ability === "shaman") summonShaman(u); // шаман гоблинов
                    else if (def.ability === "spiritSummoner") summonSpiritCaller(u); // призыватель духов
                    else if (def.ability === "bombling") summonBombling(u); // бомблинг
                    else if (def.seekGoblin) summonCaveWarden(u); // «Пещерный дозорный» (W234)
                    else if (def.ogreChoice) summonOgre(u); // «Огр-людоед» (W234)
                    else if (def.waterMage) heroMageDouble(u, () => summonWaterMage(u)); // водный маг
                    else if (def.illusion) heroMageDouble(u, () => summonIllusion(u)); // иллюзия
                    // «Мехо-иллюзия» (wt272, W79): копия соседа — ПОСЛЕ
                    // явления из портала (узел пересобирается по дефу цели)
                    else if (def.copyNeighbor)
                        afterArrive(() => summonCopyNeighbor(u));
                    else if (def.lakeMaid) heroMageDouble(u, () => summonLakeMaid(u)); // озёрная дева
                    else if (def.sulfurBurst) summonSulfur(u); // элементаль серы: −2⚔ −1♥ соседям
                    else if (def.fireSnipe) summonFireElf(u); // «Эльф огня»: 2×1 урон соседям противника
                    else if (def.rootGrab) summonRootElf(u); // «Эльф корней»: опутывание случайного врага
                    // «Безумие стаи» (sgrPack, W56 спека юзера): когда
                    // срабатывает способность СУЩЕСТВА владельца — 1 урон
                    // базе противника. Точка призыва: юнит с любой
                    // способностью «после призыва» из цепочки выше —
                    // срабатывание = факт призыва (условия хуков — соседи
                    // и т.п. — почти всегда выполнены в реальном бою)
                    if (unitDash(def)
                        || def.ability === "shaman" || def.ability === "spiritSummoner"
                        || def.ability === "bombling" || def.waterMage
                        || def.illusion || def.copyNeighbor
                        || def.lakeMaid || def.sulfurBurst
                        || def.fireSnipe || def.rootGrab
                        || def.seekGoblin || def.ogreChoice
                        || def.healArrive || def.nearSpeed || def.axeArrive
                        || def.statPoints) // W57: «Огнелис/Огнемедведь» —
                        // «после призыва даются очки» тоже срабатывание
                        packFrenzy(u);
                    if (def.berserkSummon) addBerserk(u, def.berserkSummon); // «Берсерк» — уже при призыве
                    // Способность героя (просил юзер): ПЕРВОЕ призванное
                    // существом стороны существо получает бонус — Эльмир
                    // +3/+3; Мира тратит флаг (возможность призыва в любую
                    // клетку поля — summonRows). Один раз за бой; после
                    // собственных эффектов карты (Хранитель леса переписывает
                    // жизни — герой поверх них). Тест-хук _spawn
                    // (opts.testSummon) подстройку поля героя НЕ триггерит.
                    // W256/W276: в бою ИИ против ИИ (бой Арены, лиговый сим)
                    // ходящий ИИ сидит в «e» — его флаг B.eFirstSummon (false —
                    // ещё не сработала; в бою с игроком поля нет); зеркало
                    // рассадки меняет флаги
                    if (def.type === "unit" && !opts.testSummon) {
                        const su = B.heroFlags.summonedAny
                            || (B.heroFlags.summonedAny = { p: false, e: false });
                        const firstSummonNow = !su[side];
                        su[side] = true;
                        const fsSide = side === "p" ? !B.heroFirstSummon
                            : B.eFirstSummon === false;
                        const ownHd = A.heroDefOf(side);
                        const ownStats = !!(ownHd
                            && ownHd.ability === "firstSummonStats");
                        // W391: скопированная «первое существо» работает, если
                        // существо ещё не призывалось с начала боя
                        const hd = heroAbilityDef(side, "firstSummonStats");
                        const takeStats = hd && (ownStats ? fsSide : firstSummonNow);
                        if (fsSide) {
                            if (side === "p") B.heroFirstSummon = true;
                            else B.eFirstSummon = true;
                        }
                        if (takeStats) {
                            heroAbilUse(side, "firstSummonStats"); // W124
                            const nS = hd.abilityVal || 3;
                            u.bonusAtk += nS;
                            u.hp += nS;
                            recalcAuras();
                            const an = u.node.getChildByName("atk");
                            if (an) an.text = String(u.curAtk);
                            const hn = u.node.getChildByName("hp");
                            if (hn) hn.text = String(u.hp);
                            const hp2 = cellXY(col, row);
                            floatText(hp2.x, hp2.y - 75,
                                `+${nS}⚔ +${nS}♥`, 0x9fd489);
                            sfx("chpoc");
                        }
                    }
                    // «Мятежники» (firstHonorDash, W367 — правка юзера):
                    // ПЕРВЫЕ ТРИ за бой призванные стороной существа (любой
                    // стихии) получают «Скорость 1» — сразу шаг вперёд или
                    // удар по стоящему впереди противнику (summonDash).
                    // «Скорость» СКЛАДЫВАЕТСЯ (поправка юзера): у существа
                    // своя «Скорость 1» (Разбойники/Конный рыцарь) — рывок
                    // уже был, геройский даётся поверх, итого два. Токен
                    // «Молебна» — тоже существо. Тест-хук _spawn подстройку
                    // героя не триггерит.
                    if (def.type === "unit" && !opts.testSummon
                        && (B.heroFlags.honorDash[side] || 0) < 3) {
                        if (heroAbilityDef(side, "firstHonorDash")) {
                            B.heroFlags.honorDash[side] =
                                (B.heroFlags.honorDash[side] || 0) + 1;
                            heroAbilUse(side, "firstHonorDash"); // W124
                            afterArrive(() => { // рывок — после явления (просил юзер)
                                summonDash(u);
                                const sp2 = cellXY(u.col, u.row);
                                floatText(sp2.x, sp2.y - 96,
                                    "» " + GAME_LOC.t("status.dash.name"), 0xb7d0ef);
                                sfx("step");
                            });
                        }
                    }
                    // W436 (юзер): Сапоги древних богов (надеты) — первое за
                    // бой существо игрока, пришедшее на поле (любой призыв),
                    // получает «Скорость 1» — как у «Мятежников» выше, поверх
                    // своей. B.bootsDash ставит arenaScene
                    if (def.type === "unit" && B.bootsDash
                        && side === gearSide() && !opts.testSummon) {
                        B.bootsDash = false;
                        afterArrive(() => {
                            if (!B.units.includes(u)) return;
                            const bp = cellXY(u.col, u.row);
                            floatText(bp.x, bp.y - 96, "» "
                                + GAME_LOC.t(`item.${G.equip.slots.legs}.name`), 0x9fd8ff);
                            summonDash(u);
                            sfx("step");
                        });
                    }
                    // «Свита вождя» (nonPlaySummonAtk, просил юзер): ваше
                    // существо, пришедшее в игру НЕ в результате прямого
                    // розыгрыша его карты призыва (opts.directPlay ставят
                    // ручной розыгрыш игрока и ИИ, включая «Сдвиг»), —
                    // получает +N/0. Призывы другим существом, заклинанием,
                    // жетоны и прочие способы бонус получают.
                    // Тест-хук _spawn подстройку героя не триггерит.
                    if (def.type === "unit" && !opts.testSummon && !opts.directPlay
                        && B.units.includes(u)) {
                        const hd = heroAbilityDef(side, "nonPlaySummonAtk");
                        if (hd) {
                            heroAbilUse(side, "nonPlaySummonAtk"); // W124
                            u.bonusAtk += hd.abilityVal || 1;
                            recalcAuras();
                            const an = u.node.getChildByName("atk");
                            if (an) an.text = String(u.curAtk);
                            const cp = cellXY(col, row);
                            floatText(cp.x, cp.y - 75,
                                `+${hd.abilityVal || 1}⚔`, 0x9fd489);
                            sfx("chpoc");
                        }
                    }
                }
                // «Сестра леса»: каждый призыв Растения (метка plant — существо
                // или постройка) даёт владельцу каждой Сестры на поле 1 карту
                if (def.plant) {
                    for (const o of B.units) {
                        if (o === u || o.side !== side || !o.def.sisterDraw
                            || !B.units.includes(o)) continue;
                        if (side === "p") drawCards(1); else drawEnemy(1);
                        const p = cellXY(o.col, o.row);
                        floatText(p.x, p.y - 66, "+1 " + GAME_LOC.t("card.grw20.draw"), 0x9fd489);
                        punch(o.node);
                        sfx("chpoc");
                    }
                }
                // «Лесной город» (firstBuildingGuard, просил юзер): первое
                // сыгранное стороной строение боя получает «Защита 1».
                // «Город мудрости» (firstBuildingDiscount): здесь же тратится
                // флаг скидки первой постройки за ход (W428; сбрасывает
                // heroSpellTurnReset) — постройка уже на поле, энергия списана.
                if (def.type === "building" && !u.token) {
                    if (heroAbilityDef(side, "firstBuildingDiscount")) {
                        B.heroFlags.firstBuilding[side] = true;
                        heroAbilUse(side, "firstBuildingDiscount"); // W124
                    }
                    if (heroAbilityDef(side, "firstBuildingGuard")
                        && !B.heroFlags.builtGuard[side]) {
                        B.heroFlags.builtGuard[side] = true;
                        heroAbilUse(side, "firstBuildingGuard"); // W124
                        addProtect(u);
                    }
                }
                // Врождённая «Защита N» (tim201 «Защитник», def.protect):
                // урон режется в damageUnit через unitProtectTotal, бейдж —
                // как у «Кокона»/«Облачного шпиля»
                if (def.protect) refreshProtectMark(u);
                // ловушка врага на клетке призыва (и существа, и строения)
                triggerCellTraps(u);
                // Пришло с 0 жизней («Иллюзия» без соседей — 0/0): сразу
                // после призыва умирает (просил юзер) — штатная смерть со
                // всеми каскадами (рунный монолит, хищник, вождь). Убийцы
                // нет: триггеры «при гибели от существа врага» молчат
                if (B.units.includes(u) && u.hp <= 0) {
                    const p0 = cellXY(u.col, u.row);
                    floatText(p0.x, p0.y - 60, "0♥", 0xef9f8c);
                    killUnit(u, null);
                    checkEnd();
                }
                return u;
            }; // плавные переходы существ между клетками
            A.floatText = function floatText(x, y, text, fill) {
                // эффект запаздывающего урона мог дожить до выхода со сцены
                // (root уничтожен) — показывать уже нечего, молча пропускаем
                if (!root || !root.fx) return;
                // W256: бой Арены — промотка без надписей; надписи по
                // центру (базы, энергия, руки) — по месту стороны на экране
                if (turbo()) return;
                if (x === 960) y = flipY(y);
                const tt = T(text, 36, fill, { stroke: { color: 0x1c1207, width: 7.5 } });
                tt.anchor.set(0.5);
                tt.position.set(x, y);
                tt.eventMode = "none"; // всплывающий текст не ест клики поля
                root.fx.addChild(tt);
                const k = animK();
                // 1.4с (было 0.9с): надпись дольше видна, затухает только в
                // последние 0.5с (поправка юзера — обработка в update сцены)
                floats.push({ node: tt, life: 1.4 / k, total: 1.4 / k, k });
            };
            A.punch = function punch(node) {
                punches.push({ node, life: 0.22 / animK(), total: 0.22 / animK() });
            };
            // жетон покинул поле: сжаться и исчезнуть (узел сносит тик punches)
            A.fadeOut = function fadeOut(node) {
                punches.push({ node, life: 0.25 / animK(), total: 0.25 / animK(), dying: true });
            };
            // цифра жизней на жетоне
            A.hpShow = function hpShow(u, hp) {
                const n = u.node.getChildByName("hp");
                if (n) n.text = String(hp);
            };

            // ── W353 (юзер): подсветка атакующего/перемещающегося существа ──
            // W358: БЕЗ фильтров — фильтр на спрайте в WebGPU давал чёрные
            // вспышки в бою Арены.
            // W360: копия спрайта-ореола «раздваивала» существо в движении
            // (кадры походки расходились) — теперь золотое свечение под ногами
            // (GAME_SHADOWS.glowNode/placeGlow, как командная тень) и тёплый
            // тинт самого спрайта: без второго силуэта и без фильтров.
            // Чисто визуальное, в симе узлы — заглушки и markActiveUnit сразу
            // выходит по проверке массива детей.
            A.hlActive = new Map();
            A.hlFilter = null; // оставлено тест-хукам (фильтры больше не используются)
            A.hlTime = 0;
            A.hlTarget = function hlTarget(u) {
                if (!u || !u.node || u.node.destroyed) return null;
                const b = u.node.getChildByName("body") || u.node.getChildByName("bld");
                return b || u.node;
            };
            A.markActiveUnit = function markActiveUnit(u, dur) {
                if (A.__hlReal === undefined) {
                    A.__hlReal = !!(ctx.app && ctx.app.screen
                        && typeof ctx.app.screen.width === "number"
                        && ctx.app.screen.width > 0);
                }
                if (!A.__hlReal) return; // сим: узлы-заглушки, подсветка не нужна
                if (!B || !u || !u.def || u.def.type !== "unit") return;
                if (!u.node || u.node.destroyed || !B.units.includes(u)) return;
                if (!root || !root.unitsLayer || !Array.isArray(root.unitsLayer.children)) return;
                const d = dur > 0 ? dur : 0.42 / animK();
                const e = A.hlActive.get(u);
                if (e) e.life = Math.max(e.life, d);
                else A.hlActive.set(u, { life: d, target: null, halo: null, tintT: null });
            };
            function hlDropHalo(e) {
                if (e.tintT && !e.tintT.destroyed) e.tintT.tint = 0xffffff;
                e.tintT = null;
                if (e.halo && !e.halo.destroyed) {
                    if (e.halo.parent) e.halo.parent.removeChild(e.halo);
                    e.halo.destroy({ children: true });
                }
                e.halo = null;
            }
            function hlMakeHalo(t) {
                const SH = globalThis.GAME_SHADOWS;
                if (!t || !t.parent || !SH || !SH.glowNode) return null;
                try {
                    const h = SH.glowNode();
                    h.eventMode = "none";
                    h.name = "hlGlow";
                    const idx = t.parent.getChildIndex(t);
                    t.parent.addChildAt(h, Math.max(0, idx));
                    return h;
                } catch (err) { return null; }
            }
            function hlSyncHalo(e, u, pulse) {
                const t = e.target, h = e.halo;
                if (!t || t.destroyed || !h || h.destroyed || !u) return;
                if (t.parent && h.parent !== t.parent) {
                    if (h.parent) h.parent.removeChild(h);
                    const idx = t.parent.getChildIndex(t);
                    t.parent.addChildAt(h, Math.max(0, idx));
                }
                const bld = u.def.type === "building";
                const sheet = !bld && sheetOf(u);
                const style = {
                    color: 0xffa53a, glow: 0xffe7a3,
                    alpha: 0.5 + 0.25 * pulse,
                    edgeAlpha: 0.78 + 0.2 * pulse,
                    glowAlpha: 0.85 + 0.15 * pulse,
                    kind: bld ? "bld" : (sheet && sheet.fly ? "fly" : ""),
                    pad: bld ? [24, 9] : [18, 7],
                    maxRx: bld ? 74 : 64,
                };
                const SH = globalThis.GAME_SHADOWS;
                if (!SH || !SH.placeGlow || !SH.placeGlow(h, t, t.x, t.y, style)) {
                    if (SH && SH.glowAt) SH.glowAt(h, 0, bld ? 30 : 12,
                        bld ? 54 : 48, 17, style);
                }
                const sc = 1 + 0.06 * pulse;
                if (h.scale.x !== sc) h.scale.set(sc, sc);
                if (e.tintT !== t) {
                    if (e.tintT && !e.tintT.destroyed) e.tintT.tint = 0xffffff;
                    e.tintT = t;
                }
                const tint = pulse > 0.5 ? 0xffe9c2 : 0xfff2dc;
                if (t.tint !== tint) t.tint = tint;
            }
            A.hlTick = function hlTick(dt) {
                if (!A.hlActive || !A.hlActive.size) return;
                if (!root || !root.unitsLayer || !Array.isArray(root.unitsLayer.children)) return;
                A.hlTime = (A.hlTime || 0) + dt;
                const pulse = 0.5 + 0.5 * Math.sin(A.hlTime * 14);
                for (const [u, e] of A.hlActive) {
                    const off = () => {
                        hlDropHalo(e);
                        A.hlActive.delete(u);
                    };
                    if (!B || !B.units.includes(u) || !u.node || u.node.destroyed) { off(); continue; }
                    e.life -= dt;
                    if (e.life <= 0) { off(); continue; }
                    const t = A.hlTarget(u);
                    if (!t || t.destroyed) continue;
                    if (e.target !== t) {
                        hlDropHalo(e);
                        e.target = t;
                        e.halo = hlMakeHalo(t);
                    }
                    if (e.halo) hlSyncHalo(e, u, pulse);
                }
            };
            A.hlClear = function hlClear() {
                if (!A.hlActive) return;
                for (const [, e] of A.hlActive) hlDropHalo(e);
                A.hlActive.clear();
            };

            // Плавный переезд в центр клетки (анимация/позиция доигрываются в update).
            // 0.5с на шаг = ровно один полный цикл походки (6 кадров × 12fps):
            // клетка проходится целым шагом, анимация читается целиком.
            // wait — постоять на месте перед перелётом. Новый перелёт
            // заменяет начатый, но если за начатым уже ждёт показ (m.then —
            // showOnLanding в arenaScene) — встаёт за ним (W417)
            A.glide = function glide(u, x, y, wait = 0) {
                const dur = 0.5 / animK();
                A.markActiveUnit(u, wait + dur + 0.08); // W353: подсветка идущего существа
                const i = moves.findIndex((m) => m.u === u);
                if (i >= 0 && moves[i].then) {
                    moves[i].then.push(["glide", glide, [u, x, y, wait]]);
                    return;
                }
                if (i >= 0) moves.splice(i, 1);
                u.node.zIndex = vRow(u.row); // шагнул ниже по экрану — поверх остальных (W408: видимый ряд)
                moves.push({ u, node: u.node, fx: u.node.x, fy: u.node.y, tx: x, ty: y, life: dur, total: dur, wait });
            };
            // Походная анимация: on=true — играть цикл направления face (по умолчанию
            // «к врагу»: игрок видит спину, враг — анфас), on=false — стоп-кадр.
            A.setWalk = function setWalk(u, on, face) {
                const body = u.node && u.node.getChildByName("body");
                const sheet = sheetOf(u);
                if (!body || !body.textures || !sheet) return;
                const name = face || (lowSide(u.side) ? "walk_back" : "walk_front");
                if (!sheet.animations[name]) return;
                if (body.userData_face !== name) {
                    body.textures = sheet.animations[name];
                    body.userData_face = name;
                    ringSync(u); // W223: боковой шаг — тень своего ряда
                }
                if (on) body.gotoAndPlay(0); else body.gotoAndStop(0);
            };

            // «Скорость N»: сразу после призыва — до N действий; каждое —
            // удар по стоящему впереди противнику, а если клетка впереди
            // пуста — шаг на неё (комбинации шаг/удар сами складываются:
            // противник погиб от удара — следующий шаг проходит на его
            // клетку). Своим не пройти, своих не бить — стоим. Возвращает
            // true, если хоть одно действие состоялось (для героя-релея:
            // «первая способность Чести — дважды»).
            // «Скорость 1» (Разбойники/Конный рыцарь) и «Скорость 2»
            // (Колесница hon187) — одна механика.
            A.summonDashN = function summonDashN(u, n) {
                if (!B.units.includes(u)) return false; // мог умереть от мины при призыве
                const dir = u.side === "p" ? -1 : 1;
                let acted = false, moved = false;
                const gen = A.paceGen;
                for (let k = 0; k < n; k++) {
                    // W381: предыдущий шаг (всплески соседям) мог поставить
                    // паузу 0.2с — следующий шаг «Скорости» после неё
                    // (таймер — по микрозадачам; sync вне промиса — как было)
                    if (A.paceSync() && gen !== A.paceGen) break;
                    if (!B.units.includes(u)) break; // погиб от шипов Ответа
                    const ahead = u.row + dir;
                    if (ahead < 0 || ahead >= GRID) break;
                    const occ = unitAt(u.col, ahead);
                    if (occ) {
                        if (occ.side === u.side) break; // своим не пройти
                        // W417: удар виден, когда существо добежало
                        showOnLanding(u, () => {
                            const hpBefore = occ.hp;
                            damageUnit(occ, u.curAtk, u, "sword");
                            crushHit(u, u.curAtk, hpBefore); // «Сокрушение»
                            thicketSplash(u, occ); // «Древоброд глухой чащи»: всплеск
                            fireSplash(u, occ); // «Поджигатель»: урон соседям атакованного —
                                                // удар «Скорости» тоже атака (раньше
                                                // всплеска здесь не было)
                            flameSplash(u, occ); // «Пламень»: 1 урон всем в ряду атакованного
                            venomApply(u, occ); // «Ядовитость»
                            frostAttack(u, occ); // «Снежный элементаль»: −1⚔ цели
                            frostNeighbors(u); // «Старший ледовик»: лёд соседям
                            afterAttackPush(u, occ); // «Проросший кабан»
                            recoilAfterAttack(u); // «Откат»: шаг назад после атаки
                            vampireHeal(u); // «Вампир»: после атаки
                            ogrGrow(u); // «Проросший огр»: +2⚔/+2♥ после атаки
                            bigStomp(u); // «Большой размер»: 6+⚔ атакует — 1 урон базе
                            axeStrike(u); // «Лабрис основателя» (wt279, W81)
                            refreshHud();
                            checkEnd();
                        });
                        acted = true;
                        continue; // цель могла умереть — следующий шаг на её клетку
                    }
                    const dest = lureRedirect(u, u.col, u.row, u.col, ahead);
                    if (!B.units.includes(u)) break; // приманка убила шагнувшего
                    const ddx = dest[0] - u.col; // боковой шаг (приманка)
                    u.lastMoveDir = [ddx, dest[1] - u.row]; // W65: направление входа
                    u.col = dest[0];
                    u.row = dest[1];
                    u.node.zIndex = vRow(u.row);
                    const p = cellXY(u.col, u.row);
                    glide(u, p.x, p.y);
                    setWalk(u, true, ddx < 0 ? "walk_left" : ddx > 0 ? "walk_right" : undefined);
                    sfx("step");
                    afterMoved(u, false, true); // шаг рывка: 1♥ за срабатывание Скорости, не за клетку (поправка юзера)
                    acted = true;
                    moved = true;
                }
                if (moved)
                    walkHealTick(u); // одно срабатывание Скорости = 1♥, независимо от пройденных клеток
                return acted;
            };
            A.summonDash = function summonDash(u) {
                return summonDashN(u, 1);
            };

            // «Осадная башня» (hon188, поправка юзера): когда по соседству
            // (верт/гориз) с башней передвигается СУЩЕСТВО её владельца
            // (соседство — по клетке, с которой существо шагнуло), башня
            // передвигается на 1 клетку вперёд к базе противника; клетка
            // занята или край поля — стоит. После перемещения — «Выстрел 1»
            // (siegeShot). Ловушки на свою постройку не триггерят (ловушки
            // ловят только врага). Зовётся из шага марша и «Полёта» существа.
            // «Генерация N» (gwd301 «Дары Акралона», W136 — спека юзера):
            // существо ПЕРЕМЕЩАЕТСЯ (шаг марша или «Полёт») — владелец
            // получает N энергии. Метка на единице поля (u.genMoveG);
            // def.genOnMove — для будущих карт. Зовётся из тех же точек,
            // что siegeFollowAct (шаг марша и перелёт в arenaFlow)
            A.genMoveGain = function genMoveGain(u) {
                if (!u || u.def.type !== "unit" || !B.units.includes(u)) return;
                const n = (u.def.genOnMove || 0) + (u.genMoveG || 0);
                if (!n) return;
                if (u.side === "p") B.energy += n; else B.eEnergy += n;
                const p = cellXY(u.col, u.row);
                floatText(p.x, p.y - 39, `+${n}⚡`, 0xffd98c);
                sfx("chpoc");
                punch(root.hud);
            };
            A.siegeFollowAct = function siegeFollowAct(u, fromCol, fromRow) {
                if (!B.units.includes(u) || u.def.type !== "unit") return;
                const dir = u.side === "p" ? -1 : 1;
                const b = B.units.find((o) => o.side === u.side
                    && o.def.siegeFollow && o.def.type === "building"
                    && B.units.includes(o)
                    && Math.abs(o.col - fromCol) + Math.abs(o.row - fromRow) === 1);
                if (!b) return;
                const nr = b.row + dir;
                if (nr < 0 || nr >= GRID || unitAt(b.col, nr)) return;
                b.row = nr;
                b.node.zIndex = vRow(b.row);
                const p = cellXY(b.col, b.row);
                glide(b, p.x, p.y);
                sfx("step");
                siegeShot(b); // выстрел после перемещения
            };
        }
    };
})();
