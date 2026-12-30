// СЦЕНА «АРЕНА»: действия игрока: выбор, призыв, заклинания.
// Модуль только вешает функции/состояние на общий контекст A (см. arenaCore.js);
// внутри установщика — with (A), поэтому тела видят общие имена как раньше.
(function () {
    globalThis.GAME_ARENA.installActions = function installActions(A) {
        with (A) {
            // Розыгрыш карты С РУКИ стороной (счётчик «Конвейера» tim225):
            // после каждого розыгрыша карты «Конвейер» этого хода дешевле
            // на 1 (effCost; turn-сверка сбрасывает счётчик на новом ходу)
            A.notePlay = function notePlay(side) {
                if (!B.convey) return;
                const cp = B.convey[side] || (B.convey[side] = { turn: 0, n: 0 });
                if (cp.turn !== B.turnNo) { cp.turn = B.turnNo; cp.n = 0; }
                cp.n += 1;
                // «Визуализатор» (wt278, W81 — спека юзера): каждая сыгранная
                // карта стоит постройке 1 жизни (карты стороны бесплатны —
                // гейт в effCost). Постройка ещё не на поле в момент
                // собственного розыгрыша — за себя не платит. Урон — штатный
                // damageUnit («Ремонт» перехватывает)
                for (const b of B.units.slice()) {
                    if (b.side !== side || !b.def.visualizer
                        || !B.units.includes(b)) continue;
                    const p = cellXY(b.col, b.row);
                    floatText(p.x, p.y - 60, "−1♥", 0xef9f8c);
                    damageUnit(b, 1, null, "dam");
                }
                // «Предвратие» (dstrGate, W95): разыграна ПОСЛЕДНЯЯ карта
                // руки — раз за ход владелец берёт карту. У ИИ рука уже
                // без карты (notePlay зовётся после изъятия); игроку
                // карту ещё не изъяли (notePlay — в начале spendCard) —
                // у него свой вызов в конце spendCard. Флаг в гейте
                // heroLastCardDraw дубли не пропустит
                heroLastCardDraw(side);
            };

            // Журнал разыгранных карт (W194 — юзер). Пишется в точках
            // розыгрышей обеих сторон: игрок — spendCard (цель передаёт
            // вызывавший), ИИ — aiPlay/chaosFreePlay рядом с notePlay;
            // бесплатные касты (руна, «Высокая мощность», «Двойная
            // магия») — свои точки. Цель (aim): { u } — существо/постройка
            // (id и сторону запоминаем СРАЗУ — цель может умереть до
            // открытия журнала), { u, u2 } — обе цели «Перемены мест»,
            // { base: true, side } — база (атака), { cell: true } —
            // клетка, null — цели не было. kind: «play» (розыгрыш,
            // по умолчанию), «attack» (W195 — атака существа) или
            // «trap» (W195 — сработала ловушка)
            A.logPlay = function logPlay(side, cardId, aim, kind) {
                if (!B.playLog) B.playLog = [];
                // W256: бой Арены — сторона = место на экране (кресла
                // меняются зеркалом рассадки, журнал — нет)
                const vs = (s) => (B.watch && s ? (lowSide(s) ? "p" : "e") : s);
                side = vs(side);
                let a = null;
                if (aim && aim.u && aim.u.def) {
                    a = { cardId: cardIdOf(aim.u.def), side: vs(aim.u.side) };
                    if (aim.u2 && aim.u2.def)
                        a.cardId2 = cardIdOf(aim.u2.def),
                        a.side2 = vs(aim.u2.side);
                } else if (aim && aim.base) a = { base: true, side: vs(aim.side) };
                else if (aim && aim.cell) a = { cell: true };
                const entry = { turn: B.turnNo, side, cardId, aim: a,
                    kind: kind || "play" };
                B.playLog.push(entry);
                // W288: запись возвращается — вызывающий снимет её, если
                // розыгрыш в итоге не состоялся (карту вернул гейт эффекта)
                return entry;
            };

            A.playerTurnStart = async function playerTurnStart() {
                B.turnNo += 1; // шкала подросла: сфер теперь на одну больше
                B.phase = "anim";
                B.turnSide = "p"; // чей ход — честный маркер (reactShotPing)
                B.selected = null;
                B.spellTarget = false;
                B.islandPick = false; // прицел «Летучего острова» не переживает смену хода
                B.dmgHalt = { p: false, e: false }; // новый ход — урон снова наносится (hw267)
                B.turnSummons = { p: 0, e: 0 }; // новый ход — счётчик «шестерён» с нуля (wtGears)
                B.lifeLost = { p: false, e: false }; // новый ход — «в этот ход жизни ещё не теряли» (dec329, W297)
                B.heroFlags.bioHit = { p: false, e: false }; // новый ход — «Биоугроза» (W83) снова может отразить раз
                B.heroFlags.soulRiver = { p: false, e: false }; // «Река душ»: раз за ход снова
                heroSpellTurnReset(); // W384: «Мастера огня» — счётчик урона заклинаний за ход с нуля
                B.heroFlags.lastCard = { p: false, e: false }; // «Предвратие» (W95): раз за ход снова
                B.heroFlags.toyDiscards = { p: 0, e: 0 }; // «Коробка игрушек» (W97; W363: 3-я карта): счётчик сбросов за ход — с нуля
                B.chaosUsedP = false; // W221: способность «Искусственного мага» — снова первая карта
                B.freePlayP = null; // W221: бесплатный розыгрыш не переживает смену хода
                tokenPanelClose(); // панель «Управления временем» не переживает смену хода
                tagPanelClose(); // панель «Экспериментов» не переживает смену хода (W79)
                projPanelClose(); // панель «Проекции прошлого» — туда же (W81)
                tomePanelClose(); // «Живой фолиант»: выбор действия — туда же
                closeDropPanel(); // панель скидывания «бичей» — туда же (W95)
                B.dropPending = null; // отложенная панель тоже не переживает ход
                refreshHud();
                firewallTick("e"); // стена костров врага — конец хода врага
                sproutTick("e");   // ростки врага подросли — конец его хода
                auraLightTick("e"); // «Аура света» врага — конец его хода
                if (A.paceSync()) await waitPace(); // W381: тики по целям доиграли
                if (B.stopped || B.phase === "over") return;
                banner(t("arena.yourTurn"));
                fxEvent("turn", { side: "p", color: 0xffd98c });
                await delay(0.4 / animK());
                if (B.stopped) return;
                regenTick("p"); // W254: зелье регенерации — +1 жизнь в начале хода
                if (A.paceOff) upkeep("p"); else await upkeep("p"); // грибницы игрока
                // W299: «Спектр» может снять последнюю жизнь базе прямо в
                // начале хода — бой окончен, дальше тики/марш не идут
                if (B.stopped || B.phase === "over") return;
                poisonTick("p"); // яд: до марша (просил юзер)
                if (A.paceSync()) await waitPace(); // W381
                trapReturnTick("p"); // «Возврат» ЛОВУШКИ (tim221): созревшая — в руку
                summonTick("p"); // «Призыв» (W95): счётчик истёк — существо из колоды
                if (A.paceSync()) await waitPace(); // W381: ловушки призыва
                await delayArrive("p"); // «Сдвиг» (Время): созревшие являются
                if (A.paceSync()) await waitPace(); // W381: ловушки прибытия
                await marchSide("p");
                timeCavePulse("p"); // «Пещера времени»: призыв после марша — значок не тает в этом же ходу
                if (A.paceSync()) await waitPace(); // W381
                if (B.stopped || B.phase === "over") return;
                // «Возврат» (Время, W103 — юзер): ПОСЛЕ действия существа
                // (движения/атаки), а не до
                returnTick("p");
                if (A.paceSync()) await waitPace(); // W381: «Большой бум»
                if (B.stopped || B.phase === "over") return;
                B.phase = "player";
                layoutHand();
                redrawHighlight();
                refreshHud();
                // W347: панели начала хода игрока (выбор «Счетовода» —
                // первым и обязательным, затем «Торговец», «Пень обряда»,
                // «Мастер порталов»). Открытие ПОСЛЕ марша: панели
                // заморозили бы анимации боя
                openTurnStartPanels();
            };

            // W366 (юзер): дополнительная пауза 0.5с между полуходами сторон —
            // после окончания хода игрока (кнопка «Конец», панель сброса)
            // перед началом полухода врага. Фаза «anim» сразу гасит кнопки и
            // карты, чтобы игрок не мог действовать в паузе.
            A.enemyTurnAfterPause = async function enemyTurnAfterPause() {
                if (!B || B.stopped || B.phase === "over") return;
                B.phase = "anim";
                refreshHud();
                await delay(0.5 / animK());
                if (!B || B.stopped || B.phase === "over") return;
                await enemyTurn();
            };

            // W347: панели начала хода игрока. Если герой — «Счетовод»,
            // сначала обязательный выбор числа (openCostBanPanel; после
            // выбора pickCostBan зовёт эту функцию снова). Затем — очередь
            // «Торговца» (hon183), «Пень обряда» и «Мастер порталов» (tim231).
            A.openTurnStartPanels = function openTurnStartPanels() {
                if (!B || B.stopped || B.phase === "over" || B.watch) return false;
                if (B.costBanPick) return openCostBanPanel();
                if (B.pendingDiscard > 0) {
                    if (B.hand.length) buildDiscardPanel("trade");
                    else B.pendingDiscard = 0; // скидывать нечего — очередь в никуда
                }
                // «Пень обряда»: в начале хода — взгляд на верхнюю карту колоды
                if (B.units.some((b) => b.side === "p" && b.def.type === "building"
                    && b.def.riteStump)) openStumpPanel();
                // «Мастер порталов» (tim231): раз за ход — верхняя карта
                // колоды-ловушка может быть разыграна бесплатно (панель
                // после марша, как у «Пня обряда»)
                portalMasterTick("p");
                return false;
            };

            // ── Действия игрока ────────────────────────────────────────────────
            A.spendCard = function spendCard(handIdx, aim, noLog) { // вынимает карту из руки в сброс
                const cardId = B.hand[handIdx];
                notePlay("p"); // «Конвейер» (tim225): разыграна карта с руки
                // W288: noLog — карта уже записана в журнал ДО эффекта
                // (карты, разыгрывающие другую карту: журнал без инверсии)
                if (!noLog) logPlay("p", cardId, aim); // журнал разыгранных карт (W194)
                // «Ярость природы» (Рыжий лес, W54): заклинания/ловушки —
                // юниты и постройки бьются в addUnit (общая точка сторон)
                if (CARDS[cardId]
                    && (CARDS[cardId].type === "spell"
                        || CARDS[cardId].type === "trap"))
                    multiFury(cardId, "p");
                // «Растущая доблесть» (Белая пуща, W62): ловушки — здесь;
                // заклинания — в castSpell ДО эффекта (spendCard зовётся
                // ПОСЛЕ: пул случайных существ не должен видеть призванных
                // самой картой). «Переплетение сил» (Небесный дворец, W75) —
                // туда же
                if (CARDS[cardId] && CARDS[cardId].type === "trap") {
                    multiValor(cardId, "p");
                    multiWeave(cardId, "p");
                    multiStudy(cardId, "p"); // «Глубокое изучение» (Магодром, W79)
                    multiPlague(cardId, "p"); // «Зараза из глубин» (Некро-раскопки, W82)
                    multiPortal(cardId, "p"); // «Из портала» (Портал в бездну, W95)
                }
                // улетание карты в сброс (анимации руки, просил юзер):
                // позиция снимается ДО splice; узел мог быть пересобран
                // эффектами заклинания — тогда слот по расчёту веера
                const burn = B.scorch.p.has(cardId) || CARDS[cardId].burn;
                const nd = handNode(handIdx);
                flyToDiscard(cardId,
                    nd && !nd.destroyed && nd.__handIdx === handIdx
                        ? { x: nd.x, y: nd.y - 169 * nd.scale.y,
                            r: nd.rotation, s: nd.scale.x }
                        : { x: handCardCenter(handIdx).x,
                            y: handCardCenter(handIdx).y, r: 0, s: 1 },
                    burn);
                if (burn) { // «Сожжение»: карта удаляется из боя
                    B.scorch.p.delete(cardId);
                    floatText(960, 640, `🔥 ${GAME_LOC.t("burn.gone")}`, 0xff8f6e);
                    sfx("chpoc");
                } else {
                    B.discard.push(cardId);
                    noteDiscard(1, "p", [cardId]);
                }
                B.hand.splice(handIdx, 1);
                // «Пиромант» (str338): карта сожжена (ПОСЛЕ снятия с руки —
                // урон может дописать карту эффектами смерти)
                if (burn) {
                    noteBurned("p", cardId); // W327 «Поджигатель»: журнал сожжённых
                    burnNotify("p", 1);
                }
                B.selected = null;
                B.spellTarget = false;
                // рука игрока изменилась (карта разыграна) — аура «Голодного
                // цербера» (−1/−1 за карту в руке) пересчитывается (W97)
                A.recalcAuras();
                cryptSettle("p", cardId); // «Склеп» (dec157): сыгранная из него карта — в колоду
                // «Гном-разбойник» (timRaider, W40): рука опустела — 2 карты
                heroEmptyHandDraw("p");
                // «Предвратие» (dstrGate, W95): рука опустела розыгрышем — 1 карта
                heroLastCardDraw("p");
                return cardId;
            };

            // ── «Искусственный маг» (chaosPlay) за ИГРОКА (W221 — баг
            // юзера): раньше способность была только у ИИ. Первая карта
            // с руки за ход играется с ОТМЕНЁННЫМ эффектом (энергия
            // тратится), взамен бесплатно разыгрывается другая случайная
            // карта руки. Точки вызова — onCellTap (юнит/постройка/
            // ловушки) и castSpell: после оплаты и выхода карты в сброс
            // зовётся chaosPTrigger вместо эффекта. Бесплатная карта
            // играется штатными путями с флагом B.freePlayP (оплата
            // пропускается), авто-цель — autoTargetFor/передний ряд.
            A.chaosPShould = function chaosPShould() {
                if (!B || B.freePlayP) return false;
                return !!(heroAbilityDef("p", "chaosPlay") && !B.chaosUsedP);
            };
            // Клетка для бесплатной карты игрока: существо — передний
            // ряд зоны призыва, постройка — тыл; ловушка — по типу
            // (руна на сильнейшего врага, засада на свою постройку,
            // прочие — на переднюю свободную клетку пути врага)
            A.chaosPSpot = function chaosPSpot(id, def) {
                if (def.type === "unit" || def.type === "building") {
                    if (def.type === "unit" && bubbleBlocked("p", id)) return null;
                    const rows = deployRows("p");
                    const free = freeCells(rows);
                    if (!free.length) return null;
                    const want = def.type === "unit" ? rows[0] : rows[rows.length - 1];
                    let pool = free.filter(([, r]) => r === want);
                    if (!pool.length) pool = free;
                    pool.sort((a, b) => Math.abs(a[0] - 2) - Math.abs(b[0] - 2));
                    return pool[0] || null;
                }
                if (def.type === "trap") {
                    if (def.trap.effect === "castRandom") {
                        const pu = B.units.filter((v) => v.side === "e"
                            && v.def.type === "unit")
                            .sort((a, b) => (b.curAtk - a.curAtk) || (a.row - b.row))[0];
                        return pu ? [pu.col, pu.row] : null;
                    }
                    if (def.trap.effect === "ambushRise") {
                        const bld = B.units.filter((v) => v.side === "p"
                            && v.def.type === "building")
                            .sort((a, b) => a.row - b.row)[0];
                        return bld ? [bld.col, bld.row] : null;
                    }
                    const rows = deployRows("p");
                    const free = freeCells(rows);
                    if (!free.length) return null;
                    // ближний к врагу ряд (враг идёт от 0 к 4)
                    const front = Math.min(...rows);
                    const pool = free.filter(([, r]) => r === front);
                    const use = pool.length ? pool : free;
                    use.sort((a, b) => Math.abs(a[0] - 2) - Math.abs(b[0] - 2));
                    return use[0] || null;
                }
                return null;
            };
            A.chaosPFree = function chaosPFree() {
                const picks = shuffle(B.hand.slice());
                for (const id of picks) {
                    const def = CARDS[id];
                    const idx = B.hand.indexOf(id);
                    if (!def || idx < 0) continue;
                    if (costBanned(id)) continue; // W347: стоимость запрещена
                    if (def.type === "unit" || def.type === "building"
                        || def.type === "trap") {
                        const spot = chaosPSpot(id, def);
                        if (!spot) continue;
                        const p = cellXY(spot[0], spot[1]);
                        floatText(p.x, p.y - 96,
                            GAME_LOC.t(`card.${id}.name`), 0x9a8ce8);
                        B.freePlayP = id;
                        try {
                            B.selected = B.hand.indexOf(id);
                            B.spellTarget = false;
                            onCellTap(spot[0], spot[1]);
                        } finally { B.freePlayP = null; }
                        return true;
                    }
                    if (def.type === "spell") {
                        let target;
                        if (def.spell.target !== "none" && !def.spell.copyLast) {
                            target = autoTargetFor(id);
                            if (!target) continue;
                        }
                        floatText(960, 500,
                            GAME_LOC.t(`card.${id}.name`), 0x9a8ce8);
                        let ok = false;
                        B.freePlayP = id;
                        try {
                            ok = castSpell(B.hand.indexOf(id), target);
                        } finally { B.freePlayP = null; }
                        if (ok) return true;
                    }
                }
                return false;
            };
            // Срабатывание способности: карта уже оплачена и в сбросе;
            // эффект не применяется — вместо него бесплатная карта
            A.chaosPTrigger = function chaosPTrigger(cardId) {
                B.chaosUsedP = true;
                heroAbilUse("p", "chaosPlay");
                floatText(960, 640,
                    "✕ " + GAME_LOC.t(`card.${cardId}.name`), 0x9a8ce8);
                sfx("mine");
                layoutHand();
                redrawHighlight();
                refreshHud();
                if (B.stopped || B.phase === "over") return;
                chaosPFree();
            };

            // «Склеп» (dec157): карта, взятая из сброса постройки, после
            // розыгрыша (выход в сброс) замешивается в колоду. Сожжённая
            // («Сожжение») из боя удалена — не возвращаем; карточки нет в
            // сбросе (вернул в руку «Мастером огня» и пр.) — не трогаем.
            // ИИ симметрично: метка eCryptTaken, те же правила
            A.cryptSettle = function cryptSettle(side, cardId) {
                const mark = side === "p" ? B.cryptTaken : B.eCryptTaken;
                if (!mark || mark !== cardId) return;
                if (side === "p") B.cryptTaken = null; else B.eCryptTaken = null;
                if (B.scorch[side].has(cardId)) return;
                const discard = side === "p" ? B.discard : B.eDiscard;
                const deck = side === "p" ? B.deck : B.eDeck;
                const di = discard.lastIndexOf(cardId);
                if (di < 0) return;
                discard.splice(di, 1);
                deck.push(cardId);
                shuffle(deck);
                floatText(960, side === "p" ? 640 : 300,
                    "⇵ " + GAME_LOC.t(`card.${cardId}.name`), 0xb7d0ef);
                sfx("chpoc");
            };

            // Конец хода стороны: взятая из «Склепа», но не разыгранная
            // карта возвращается в сброс (она формально из сброса и вышла)
            A.cryptRefund = function cryptRefund(side) {
                const mark = side === "p" ? B.cryptTaken : B.eCryptTaken;
                if (!mark) return;
                if (side === "p") B.cryptTaken = null; else B.eCryptTaken = null;
                const hand = side === "p" ? B.hand : B.eHand;
                const discard = side === "p" ? B.discard : B.eDiscard;
                const hi = hand.indexOf(mark);
                if (hi < 0) return;
                if (side === "p") { // улетание в сброс (анимации руки)
                    const nd = handNode(hi);
                    flyToDiscard(mark,
                        nd && !nd.destroyed && nd.__handIdx === hi
                            ? { x: nd.x, y: nd.y - 169 * nd.scale.y,
                                r: nd.rotation, s: nd.scale.x }
                            : { x: handCardCenter(hi).x,
                                y: handCardCenter(hi).y, r: 0, s: 1 });
                } else flyEnemyDiscard(); // у врага рубашка — к его сбросу (W32)
                hand.splice(hi, 1);
                discard.push(mark);
                if (side === "p") { layoutHand(); refreshHud(); }
                const p = cellXY(2, side === "p" ? 4 : 0);
                floatText(p.x, p.y - 60, "⤓ " + GAME_LOC.t(`card.${mark}.name`), 0x8a7c5e);
            };

            // «Склеп» (dec157, просил юзер): клик по постройке разыгрывает
            // ВЕРХНЮЮ карту сброса СРАЗУ — не «в руку и ждём», а автоматом:
            // карта на миг уходит в руку и играется штатными путями
            // (onCellTap/castSpell — оплата, контрловушки, скидка Архилича
            // как при ручном розыгрыше). Заклинание с целью — автоцель
            // (autoTargetFor), существо/мина — передний ряд, постройка —
            // тыл, руна/споры — сильнейший чужой. Не выходит (нет энергии/
            // клетки/цели) — карта остаётся в сбросе. Одна карта за раз
            A.cryptAutoPlay = function cryptAutoPlay(cardId, fromCol, fromRow) {
                const def = CARDS[cardId];
                const p = cellXY(fromCol, fromRow);
                const deny = () => {
                    floatText(p.x, p.y - 96,
                        "✕ " + GAME_LOC.t(`card.${cardId}.name`), 0x8a7c5e);
                    return false;
                };
                if (!def || costBanned(cardId)
                    || effCost(cardId, "p") > B.energy) return deny();
                const rows = deployRows("p");
                const free = freeCells(rows);
                const spotIn = (wantRow) => { // ряд занят целиком — любой свободный
                    let pool = free.filter(([, r]) => r === wantRow);
                    if (!pool.length) pool = free;
                    pool.sort((a, b) => Math.abs(a[0] - 2) - Math.abs(b[0] - 2));
                    return pool[0] || null;
                };
                let tap = null; // { col, row } для onCellTap
                if (def.type === "unit" || def.type === "building") {
                    if (!free.length || (def.type === "unit" && bubbleBlocked("p", cardId)))
                        return deny();
                    tap = spotIn(def.type === "unit" ? rows[0] : rows[rows.length - 1]);
                } else if (def.type === "trap") {
                    if (def.trap.effect === "castRandom") {
                        // руна — сильнейшее существо врага (W60: споры —
                        // клеточные, ставятся как мины)
                        const foes = B.units.filter((v) => v.side === "e"
                            && v.def.type === "unit")
                            .sort((a, b) => (b.curAtk - a.curAtk) || (a.row - b.row));
                        if (!foes.length) return deny();
                        tap = { col: foes[0].col, row: foes[0].row };
                    } else { // мина — передний ряд: враг ступит раньше
                        if (!free.length) return deny();
                        tap = spotIn(rows[0]);
                    }
                }
                const di = B.discard.lastIndexOf(cardId);
                if (di < 0) return deny();
                B.discard.splice(di, 1);
                A.recalcAuras(); // «Каток» (tim236): сброс стал короче
                B.hand.push(cardId);
                B.cryptTaken = cardId;
                floatText(p.x, p.y - 96,
                    "⤒ " + GAME_LOC.t(`card.${cardId}.name`), 0xb7d0ef);
                sfx("chpoc");
                const idx = B.hand.length - 1;
                const back = () => { // не сыгралась — вернуть в сброс, метку снять
                    const hi = B.hand.indexOf(cardId);
                    if (hi >= 0) B.hand.splice(hi, 1);
                    B.discard.push(cardId);
                    B.cryptTaken = null;
                };
                if (def.type === "spell") {
                    if (def.spell.target === "none" || def.spell.copyLast) {
                        if (!castSpell(idx)) back();
                    } else {
                        const t = autoTargetFor(cardId);
                        if (t === null || !castSpell(idx, t)) back();
                    }
                } else {
                    B.selected = idx;
                    onCellTap(tap[0], tap[1]); // tap — пара [col, row]
                }
                B.selected = null;
                B.spellTarget = false;
                layoutHand();
                redrawHighlight();
                refreshHud();
                return true;
            };

            // снять выбор карты: карты руки снова интерактивны
            A.deselect = function deselect() {
                tokenPanelClose(); // панель «Управления временем» закрывается
                tagPanelClose(); // панель «Экспериментов» тоже (W79)
                swapPickClear(); // «Перемена мест»: первая цель и маркер (W65)
                if (B.selected === null && !B.spellTarget) return;
                B.selected = null;
                B.spellTarget = false;
                layoutHand();
                redrawHighlight();
                refreshHud();
            };

            // ── «Управление временем» (tim223, просил юзер) ────────────────────
            // Цель заклинания — ЖЕТОН: значок «Сдвига» на клетке (любая
            // сторона) или существо со «Возвратом» (любая сторона). После
            // выбора цели панелька предлагает −2 или +2; каст идёт с dir.
            A.tokenAt = function tokenAt(col, row) {
                const u = unitAt(col, row);
                if (u && u.ret > 0) return { kind: "ret" };
                for (const side of ["p", "e"])
                    if (B.delayed[side] && B.delayed[side]
                        .some((e) => e.col === col && e.row === row))
                        return { kind: "delay" };
                return null;
            };
            // Применение: dir −1 уменьшает, +1 увеличивает (не ниже 0);
            // жетон «Возврата» с 0 вернётся в следующий тик владельца
            // (returnTick: счётчик тает и на 0 существо уходит в руку)
            A.applyTokenShift = function applyTokenShift(side, target) {
                if (!target || target.col === undefined || !target.dir) return false;
                const u = unitAt(target.col, target.row);
                if (u && u.ret > 0) {
                    u.ret = Math.max(0, u.ret + target.dir * 2);
                    if (u.ret > 0) A.returnMarkDraw(u); // метка с новым числом
                    const p = cellXY(u.col, u.row);
                    floatText(p.x, p.y - 84, `${target.dir < 0 ? "−" : "+"}2 ${GAME_LOC.t("status.return.name")}`,
                        0xc9a0ef);
                    punch(u.node);
                    sfx("chpoc");
                    return true;
                }
                for (const s of ["p", "e"]) {
                    const e = (B.delayed[s] || []).find((d) =>
                        d.col === target.col && d.row === target.row);
                    if (!e) continue;
                    e.left = Math.max(0, e.left + target.dir * 2);
                    A.delayDrawNode(e); // цифра на значке обновится
                    const p = cellXY(e.col, e.row);
                    floatText(p.x, p.y - 84, `${target.dir < 0 ? "−" : "+"}2 ${GAME_LOC.t("status.delay.name")}`,
                        0xc9a0ef);
                    sfx("chpoc");
                    return true;
                }
                return false;
            };
            // Панелька выбора направления (две кнопки над полем)
            A.tokenPanelOpen = function tokenPanelOpen(col, row) {
                tokenPanelClose();
                B.tokenPick = { col, row };
                const panel = new PIXI.Container();
                const bg = new PIXI.Graphics();
                bg.roundRect(960 - 330, 196, 660, 132, 14);
                bg.fill({ color: 0x201a2e, alpha: 0.92 });
                bg.stroke({ width: 3, color: 0xb07ad5 });
                panel.addChild(bg);
                const cap = T(GAME_LOC.t("time.ctl.pick"), 24, 0xf3e6c2,
                    { stroke: { color: 0x1c1207, width: 4 } });
                cap.anchor.set(0.5);
                cap.position.set(960, 226);
                cap.eventMode = "none";
                panel.addChild(cap);
                panel.addChild(globalThis.GAME_UI.button(ctx, {
                    tex: "button_menu.png", label: GAME_LOC.t("time.ctl.down"),
                    x: 960 - 158, y: 288, scale: 0.9, fontSize: 38,
                    onTap: () => tokenPanelCast(-1),
                }));
                panel.addChild(globalThis.GAME_UI.button(ctx, {
                    tex: "button_menu.png", label: GAME_LOC.t("time.ctl.up"),
                    x: 960 + 158, y: 288, scale: 0.9, fontSize: 38,
                    onTap: () => tokenPanelCast(1),
                }));
                root.tokenPanel = panel;
                root.addChild(panel); // поверх поля; умрёт вместе с root (exit боя)
            };
            A.tokenPanelClose = function tokenPanelClose() {
                B.tokenPick = null;
                if (root && root.tokenPanel && !root.tokenPanel.destroyed) {
                    root.tokenPanel.destroy({ children: true });
                }
                if (root) root.tokenPanel = null;
            };
            A.tokenPanelCast = function tokenPanelCast(dir) {
                if (!B.tokenPick) return;
                const target = { col: B.tokenPick.col, row: B.tokenPick.row, dir };
                const sel = B.selected;
                tokenPanelClose();
                if (sel !== null) castSpell(sel, target);
                else deselect();
            };

            // ── «Живой фолиант» (wis305): активация кликом в свой ход —
            // сбросить карту с руки и выбрать одно из двух: существо шагает
            // на 1 клетку вперёд (как шаг марша, с afterMoved: ловушки/
            // «Выстрел») или атакует врага прямо перед собой (полный
            // attackMarchTarget, включая «Посох-реликвию»). Частоту спека
            // не ограничивает — цена каждой активации одна карта руки
            // (как у «Склепа»); «Посох-реликвия» удваивает шаг, а атаку
            // повторяет обычный staffAttackEcho внутри attackMarchTarget.
            A.tomePanelClose = function tomePanelClose() {
                if (root && root.tomePanel && !root.tomePanel.destroyed)
                    root.tomePanel.destroy({ children: true });
                if (root) root.tomePanel = null;
                if (B) B.tomePick = null;
            };
            A.tomeDir = function tomeDir(u) { return u.side === "p" ? -1 : 1; };
            // шаг возможен только на СВОБОДНУЮ клетку поля (в базу — это
            // уже «атака», кнопка «Переместиться» на краю не работает)
            A.tomeMoveOk = function tomeMoveOk(u) {
                if (!u || !B.units.includes(u)) return false;
                const ahead = u.row + tomeDir(u);
                return ahead >= 0 && ahead < GRID && !unitAt(u.col, ahead);
            };
            // атака — враг прямо впереди или база противника за краем поля
            A.tomeAttackOk = function tomeAttackOk(u) {
                if (!u || !B.units.includes(u)) return false;
                const ahead = u.row + tomeDir(u);
                if (ahead < 0 || ahead >= GRID) return true;
                const occ = unitAt(u.col, ahead);
                return !!occ && occ.side !== u.side;
            };
            // Клик по своему фолианту: сначала сброс карты (панель руки),
            // затем панель выбора действия. Нет карт/действий — заклинание
            // не открывается, карта не тратится
            A.tomeStart = function tomeStart(u) {
                if (!B || B.phase !== "player" || B.tomePick || !u
                    || !B.units.includes(u) || u.side !== "p"
                    || !u.def.tome) return false;
                if (!B.hand.length) {
                    const p = cellXY(u.col, u.row);
                    floatText(p.x, p.y - 84, GAME_LOC.t("tome.noCards"), 0x8cd0ef);
                    return false;
                }
                if (!tomeMoveOk(u) && !tomeAttackOk(u)) {
                    const p = cellXY(u.col, u.row);
                    floatText(p.x, p.y - 84, GAME_LOC.t("tome.noAction"), 0x8cd0ef);
                    return false;
                }
                B.tomePick = u;
                buildDiscardPanel("tome");
                return true;
            };
            // Панель выбора после сброса: «Переместиться» / «Атаковать»
            A.tomePanelOpen = function tomePanelOpen(u) {
                if (!B || !u || !B.units.includes(u)) return;
                tomePanelClose();
                B.tomePick = u;
                const panel = new PIXI.Container();
                const bg = new PIXI.Graphics();
                bg.roundRect(960 - 340, 196, 680, 152, 14);
                bg.fill({ color: 0x1a2433, alpha: 0.93 });
                bg.stroke({ width: 3, color: 0x8cd0ef });
                panel.addChild(bg);
                const cap = T(GAME_LOC.t("tome.choice.title"), 24, 0xf3e6c2,
                    { stroke: { color: 0x1c1207, width: 4 } });
                cap.anchor.set(0.5);
                cap.position.set(960, 228);
                cap.eventMode = "none";
                panel.addChild(cap);
                const btn = (label, x, mode) => globalThis.GAME_UI.button(ctx, {
                    tex: "button_menu.png", label, x, y: 296,
                    scale: 0.86, fontSize: 30,
                    onTap: () => tomeChoose(mode),
                });
                panel.addChild(btn(GAME_LOC.t("tome.choice.move"), 960 - 158, "move"));
                panel.addChild(btn(GAME_LOC.t("tome.choice.attack"), 960 + 158, "attack"));
                root.tomePanel = panel;
                root.addChild(panel); // поверх поля; умрёт вместе с root
            };
            // Кнопка панели: невозможное действие — подсказка, панель ждёт
            // другого выбора (сброшенная карта уже в сбросе, как в спеке)
            A.tomeChoose = async function tomeChoose(mode) {
                const u = B && B.tomePick;
                if (!u || !B.units.includes(u)) { tomePanelClose(); return false; }
                // проверяем заново: цель могла исчезнуть от эффекта сброса
                if (!(mode === "move" ? tomeMoveOk(u) : tomeAttackOk(u))) {
                    const p = cellXY(u.col, u.row);
                    floatText(p.x, p.y - 84, GAME_LOC.t("tome.noAction"), 0x8cd0ef);
                    return false;
                }
                tomePanelClose();
                return tomeAct(u, mode);
            };
            // Само действие. false — действие не разрешилось (панель/ИИ уже
            // уплатили цену сбросом; повторной активации в этот ход нет).
            A.tomeAct = async function tomeAct(u, mode) {
                if (!B || !u || !B.units.includes(u) || !u.def.tome) return false;
                const dir = tomeDir(u);
                if (mode === "move") {
                    let moved = false;
                    for (let i = 0; i < (u.staffRelic ? 2 : 1); i++) {
                        if (B.stopped || !B.units.includes(u) || !tomeMoveOk(u)) break;
                        const fromCol = u.col, fromRow = u.row;
                        u.lastMoveDir = [0, dir];
                        u.row += dir;
                        moved = true;
                        const p = cellXY(u.col, u.row);
                        glide(u, p.x, p.y);
                        setWalk(u, true); // «к врагу»: игрок — спина, враг — анфас
                        sfx("step");
                        await delay(0.52 / animK());
                        if (B.stopped || !B.units.includes(u)) break;
                        afterMoved(u); // обычное перемещение-событие
                        siegeFollowAct(u, fromCol, fromRow); // «Осадная башня» едет следом
                        genMoveGain(u); // «Генерация N»: перемещение
                        if (checkEnd()) break;
                    }
                    if (!moved) return false;
                    refreshHud();
                    redrawHighlight();
                    return true;
                }
                if (mode !== "attack" || !tomeAttackOk(u)) return false;
                const ahead = u.row + dir;
                const occ = ahead >= 0 && ahead < GRID ? unitAt(u.col, ahead) : null;
                const p = cellXY(u.col, u.row);
                floatText(p.x, p.y - 84,
                    "✎ " + GAME_LOC.t("tome.choice.attack"), 0xffd98c);
                if (ahead < 0 || ahead >= GRID) {
                    // выпад в базу противника — как марш: полклетки вперёд,
                    // урон базе, существо уходит с поля
                    const g = sceneGrid();
                    const edgeY = lowSide(u.side) ? g.rows[0] : g.rows[GRID]; // W256: край — по экрану
                    glide(u, p.x, p.y + (edgeY - p.y) * 0.55);
                    setWalk(u, true);
                    await delay(0.5 / animK());
                    if (B.stopped || !B.units.includes(u)) return true;
                    logPlay(u.side, cardIdOf(u.def),
                        { base: true, side: u.side === "p" ? "e" : "p" }, "attack");
                    baseHit(u.side, u);
                    triggerAttackTraps(u);
                    axeStrike(u);
                    removeUnit(u);
                    soulRiverLeave(u);
                } else if (occ) {
                    attackMarchTarget(u, occ); // полный набор хуков атаки
                }
                refreshHud();
                redrawHighlight();
                checkEnd();
                return true;
            };

            // ── «Эксперименты» (wt271, W79 — спека юзера) ────────────────
            // Цель — ЛЮБАЯ метка эффекта: значок «Сдвига» на клетке (обе
            // стороны) или существо с числовой меткой («Выстрел» shotDmg /
            // «Защита» protect / «Ответ» counterSpike) или с ЖИВЫМ значком
            // «Возврата» (u.ret > 0 — поправка юзера W79.1: «это же тоже
            // эффект и значок»; у «Возврата» 0 существо уйдёт в руку в
            // следующий тик владельца — как у «Управления временем»).
            // Значение выбранной метки становится минимальным или
            // максимальным (панелька) среди ВСЕХ меток ЭТОГО ТИПА
            // ИГРАЮЩЕГО (tagPool по стороне castSpell)
            A.tagPickAt = function tagPickAt(col, row) {
                const u = unitAt(col, row);
                if (u && (tagVal(u, "shotDmg") || tagVal(u, "protect")
                    || tagVal(u, "counterSpike") || u.ret > 0))
                    return { kind: "unit", u };
                for (const s of ["p", "e"])
                    if (B.delayed[s] && B.delayed[s]
                        .some((e) => e.col === col && e.row === row))
                        return { kind: "delay" };
                return null;
            };
            // пул текущих значений метки типа key у стороны side
            A.tagPool = function tagPool(side, key) {
                if (key === "delay")
                    return (B.delayed[side] || []).map((e) => e.left);
                if (key === "ret") // живые счётчики «Возврата» существ
                    return B.units.filter((v) => v.side === side
                        && B.units.includes(v) && v.ret > 0)
                        .map((v) => v.ret);
                const vals = [];
                for (const v of B.units)
                    if (v.side === side && B.units.includes(v)
                        && tagVal(v, key)) vals.push(tagVal(v, key));
                return vals;
            };
            // применение: value = min/max пула → значок (e.left), живой
            // счётчик «Возврата» (u.ret) или персональная подмена
            // u.tagOver (читается через tagVal)
            A.applyTagPick = function applyTagPick(side, target) {
                if (!target || target.col === undefined
                    || !target.tagKey) return false;
                const vals = tagPool(side, target.tagKey);
                if (!vals.length) return false;
                const val = target.mm === "min"
                    ? Math.min(...vals) : Math.max(...vals);
                for (const s of ["p", "e"]) {
                    const e = (B.delayed[s] || []).find((d) =>
                        d.col === target.col && d.row === target.row);
                    if (e) {
                        if (target.tagKey !== "delay") return false;
                        e.left = val;
                        A.delayDrawNode(e); // цифра на значке обновится
                        const p = cellXY(e.col, e.row);
                        floatText(p.x, p.y - 84,
                            `⏳ ${GAME_LOC.t("status.delay.name")} ${val}`,
                            0x9a8ce8);
                        sfx("chpoc");
                        return true;
                    }
                }
                const u = unitAt(target.col, target.row);
                if (!u) return false;
                if (target.tagKey === "ret") { // живой значок «Возврата»
                    if (!(u.ret > 0)) return false;
                    u.ret = val;
                    if (u.ret > 0) A.returnMarkDraw(u); // метка с числом
                    const p = cellXY(u.col, u.row);
                    floatText(p.x, p.y - 84,
                        `↩ ${GAME_LOC.t("status.return.name")} ${val}`,
                        0xc9a0ef);
                    punch(u.node);
                    sfx("chpoc");
                    return true;
                }
                if (!tagVal(u, target.tagKey)) return false;
                u.tagOver = u.tagOver || {};
                u.tagOver[target.tagKey] = val;
                recalcAuras(); // бейдж «Защиты» синхронизируется
                const p = cellXY(u.col, u.row);
                floatText(p.x, p.y - 84,
                    `${GAME_LOC.t(`tag.${target.tagKey}`)}: ${val}`, 0x9a8ce8);
                fxEvent("buff", { x: p.x, y: p.y - 12, scale: 0.7 });
                sfx("chpoc");
                return true;
            };
            // панелька: строки — метки цели, у играющего есть пул значений
            A.tagPanelOpen = function tagPanelOpen(col, row) {
                tagPanelClose();
                const pick = tagPickAt(col, row);
                if (!pick) return;
                const rows = [];
                if (pick.kind === "delay" && tagPool("p", "delay").length)
                    rows.push({ key: "delay", cur: ((B.delayed.p || [])
                        .find((d) => d.col === col && d.row === row)
                        || {}).left });
                if (pick.kind === "unit") {
                    for (const key of ["shotDmg", "protect", "counterSpike"])
                        if (tagVal(pick.u, key) && tagPool("p", key).length)
                            rows.push({ key, cur: tagVal(pick.u, key) });
                    if (pick.u.ret > 0 && tagPool("p", "ret").length)
                        rows.push({ key: "ret", cur: pick.u.ret });
                }
                if (!rows.length) { // меток с пулом нет — карта не тратится
                    floatText(cellXY(col, row).x, cellXY(col, row).y - 60,
                        GAME_LOC.t("tag.none"), 0x9a8ce8);
                    deselect();
                    return;
                }
                B.tagPick = { col, row };
                const H = 128 + rows.length * 74;
                const panel = new PIXI.Container();
                const bg = new PIXI.Graphics();
                bg.roundRect(960 - 350, 196, 700, H, 14);
                bg.fill({ color: 0x1c1a2e, alpha: 0.93 });
                bg.stroke({ width: 3, color: 0x9a8ce8 });
                panel.addChild(bg);
                const cap = T(GAME_LOC.t("tag.title"), 24, 0xf3e6c2,
                    { stroke: { color: 0x1c1207, width: 4 } });
                cap.anchor.set(0.5);
                cap.position.set(960, 226);
                cap.eventMode = "none";
                panel.addChild(cap);
                const hint = T(GAME_LOC.t("tag.hint"), 19, 0x8c7f9e);
                hint.anchor.set(0.5);
                hint.position.set(960, 258);
                hint.eventMode = "none";
                panel.addChild(hint);
                rows.forEach((rw, i) => {
                    const y = 306 + i * 74;
                    const cur = rw.cur; // текущее значение посчитано в rows
                    const lab = T(`${GAME_LOC.t(`tag.${rw.key}`)}: ${cur}`,
                        26, 0xf3e6c2,
                        { stroke: { color: 0x1c1207, width: 4 } });
                    lab.anchor.set(0, 0.5);
                    lab.position.set(640, y);
                    lab.eventMode = "none";
                    panel.addChild(lab);
                    const pool = tagPool("p", rw.key);
                    for (const [mm, x] of [["min", 1010], ["max", 1230]]) {
                        const val = mm === "min"
                            ? Math.min(...pool) : Math.max(...pool);
                        panel.addChild(globalThis.GAME_UI.button(ctx, {
                            tex: "button_menu.png",
                            label: `${mm === "min" ? "↓" : "↑"} ${val}`,
                            x, y, scale: 0.72, fontSize: 34,
                            onTap: () => tagPanelCast(rw.key, mm),
                        }));
                    }
                });
                root.tagPanel = panel;
                root.addChild(panel); // поверх поля; умрёт вместе с root (exit боя)
            };
            A.tagPanelClose = function tagPanelClose() {
                B.tagPick = null;
                if (root && root.tagPanel && !root.tagPanel.destroyed) {
                    root.tagPanel.destroy({ children: true });
                }
                if (root) root.tagPanel = null;
            };
            A.tagPanelCast = function tagPanelCast(tagKey, mm) {
                if (!B.tagPick) return;
                const target = { col: B.tagPick.col, row: B.tagPick.row,
                    tagKey, mm };
                const sel = B.selected;
                tagPanelClose();
                if (sel !== null) castSpell(sel, target);
                else deselect();
            };

            // ── «Проекция прошлого» (wt277, W81 — спека юзера) ──────────
            // +1 или −1 к значению КАЖДОГО жетона эффекта на поле боя:
            // числовые метки существ и построек (Заморожен/Защита/Яд/
            // Ядовитость/Опутывание/Берсерк/Запутанность/Возврат) — поля
            // юнитов, печатные «Выстрел»/«Ответ» — подменой u.tagOver
            // (как у «Экспериментов»), значки «Сдвига» — e.left.
            // Несуществующие жетоны не создаются; отнятый до нуля —
            // снимается. Игрок выбирает направление панелькой (образец —
            // «Управление временем»), ИИ — эвристикой projectionDir.
            // Жетонов нет — применяется вхолостую (энергия и карта
            // потрачены, как у заклинаний без целей)
            A.applyProjection = function applyProjection(dir) {
                for (const u of B.units.slice()) {
                    if (!B.units.includes(u)) continue;
                    const mkText = (name, txt) => {
                        const mk = u.node.getChildByName(name);
                        if (mk) mk.getChildAt(1).text = txt;
                    };
                    if (u.frozen > 0) {
                        u.frozen = Math.max(0, u.frozen + dir);
                        if (u.frozen === 0) removeFrozenMark(u);
                        else updateFrozenMark(u);
                    }
                    if (u.protect > 0) {
                        u.protect = Math.max(0, u.protect + dir);
                        refreshProtectMark(u);
                    }
                    if (u.poison > 0) {
                        u.poison = Math.max(0, u.poison + dir);
                        if (u.poison === 0) {
                            const mk = u.node.getChildByName("poisonMark");
                            if (mk) mk.destroy({ children: true });
                        } else mkText("poisonMark", String(u.poison));
                    }
                    if (u.venom > 0) {
                        u.venom = Math.max(0, u.venom + dir);
                        if (u.venom === 0) {
                            const mk = u.node.getChildByName("venomMark");
                            if (mk) mk.destroy({ children: true });
                        } else mkText("venomMark", String(u.venom));
                    }
                    if (u.entangle > 0) {
                        u.entangle = Math.max(0, u.entangle + dir);
                        if (u.entangle === 0) removeEntangleMark(u);
                        else mkText("entangleMark", String(u.entangle));
                    }
                    if (u.berserk > 0) {
                        u.berserk = Math.max(0, u.berserk + dir);
                        if (u.berserk === 0) {
                            const mk = u.node.getChildByName("berserkMark");
                            if (mk) mk.destroy({ children: true });
                        } else mkText("berserkMark", String(u.berserk));
                    }
                    if (u.confused > 0) {
                        u.confused = Math.max(0, u.confused + dir);
                        if (u.confused === 0) removeConfuseMark(u);
                        else mkText("confuseMark", String(u.confused));
                    }
                    if (u.ret > 0) {
                        u.ret = Math.max(0, u.ret + dir);
                        if (u.ret > 0) returnMarkDraw(u);
                        else {
                            const mk = u.node.getChildByName("returnMark");
                            if (mk) mk.destroy({ children: true });
                        }
                    }
                    // «Выстрел»/«Ответ» — печатные метки дефа: персональное
                    // изменение только подменой tagOver (как «Эксперименты»)
                    for (const key of ["shotDmg", "counterSpike"]) {
                        const cur = tagVal(u, key);
                        if (cur > 0) {
                            u.tagOver = u.tagOver || {};
                            u.tagOver[key] = Math.max(0, cur + dir);
                        }
                    }
                }
                for (const s of ["p", "e"]) {
                    for (const e of (B.delayed[s] || [])) {
                        e.left = Math.max(0, e.left + dir);
                        A.delayDrawNode(e); // цифра на значке обновится
                    }
                }
                floatText(960, 520,
                    dir > 0 ? GAME_LOC.t("proj.up") : GAME_LOC.t("proj.down"),
                    0x9a8ce8);
                sfx("chpoc");
                refreshHud();
            };
            // Панелька выбора направления (две кнопки над полем)
            A.projPanelOpen = function projPanelOpen() {
                projPanelClose();
                B.projPick = true;
                const panel = new PIXI.Container();
                const bg = new PIXI.Graphics();
                bg.roundRect(960 - 330, 196, 660, 132, 14);
                bg.fill({ color: 0x1a1a2e, alpha: 0.92 });
                bg.stroke({ width: 3, color: 0x9a8ce8 });
                panel.addChild(bg);
                const cap = T(GAME_LOC.t("proj.title"), 24, 0xf3e6c2,
                    { stroke: { color: 0x1c1207, width: 4 } });
                cap.anchor.set(0.5);
                cap.position.set(960, 226);
                cap.eventMode = "none";
                panel.addChild(cap);
                panel.addChild(globalThis.GAME_UI.button(ctx, {
                    tex: "button_menu.png", label: GAME_LOC.t("proj.down"),
                    x: 960 - 158, y: 288, scale: 0.9, fontSize: 38,
                    onTap: () => projPanelCast(-1),
                }));
                panel.addChild(globalThis.GAME_UI.button(ctx, {
                    tex: "button_menu.png", label: GAME_LOC.t("proj.up"),
                    x: 960 + 158, y: 288, scale: 0.9, fontSize: 38,
                    onTap: () => projPanelCast(1),
                }));
                root.projPanel = panel;
                root.addChild(panel); // поверх поля; умрёт вместе с root (exit боя)
            };
            A.projPanelClose = function projPanelClose() {
                B.projPick = null;
                if (root && root.projPanel && !root.projPanel.destroyed) {
                    root.projPanel.destroy({ children: true });
                }
                if (root) root.projPanel = null;
            };
            A.projPanelCast = function projPanelCast(dir) {
                if (!B.projPick) return;
                projPanelClose();
                applyProjection(dir);
            };

            A.onCardTap = function onCardTap(idx) {
                if (B.phase !== "player" || B.discarding || B.picking) return;
                // W215 (баг юзера): отпускание ПЕРЕТАСКИВАНИЯ — не тап. Карта
                // едет под курсором, и Pixi засчитывал отпускание над ней ещё и
                // тапом (его обработчик срабатывает раньше endCardDrag):
                // заклинание без цели («Поток маны») разыгрывалось тапом, рука
                // сдвигалась, и бросок играл карту, вставшую на его индекс
                if (drag && drag.moved) return;
                if (B.journeySummon) return; // сначала поставьте (или отмените) призыв
                swapPickClear(); // «Перемена мест»: сменена карта — цели заново (W65)
                const def = CARDS[B.hand[idx]];
                if (!def) return;
                if (costBanned(B.hand[idx])) { // W347: стоимость запрещена
                    floatText(960, 640,
                        t("arena.costBanDeny", { n: def.cost || 0 }), 0xff8f6e);
                    sfx("mine");
                    return;
                }
                if (ctx.sfx) ctx.sfx();
                // «Возжённый нетопырь» (dstr299, W100 — спека юзера): вместо
                // уплаты цены можно СКИНУТЬ с руки карты общей ценой ровно
                // как цена карты. Энергии не хватает — предлагаем альтернативу
                // (панель точного сброса); хватает — обычный розыгрыш выбором
                // клетки. Хватает карт на точный поднабор — иначе тап ничего
                // не делает (карта неиграбельна)
                if (def.flyAltCost && B.energy < effCost(B.hand[idx])) {
                    const sub = altCostSubset(B.hand, B.hand[idx], def.cost || 0);
                    if (!sub) return;
                    const selfId = B.hand[idx];
                    buildDropPanel(null, {
                        exactSum: def.cost || 0,
                        excludeIdx: idx,
                        titleKey: "drop.altTitle",
                        hintKey: "drop.altHint",
                        onDone: () => {
                            // нетопырь ушёл из руки в бесплатный призыв —
                            // клетку выбирает игрок (как «Глубокое
                            // путешествие»); карта НE в сброс — она станет
                            // существом
                            const bi = B.hand.indexOf(selfId);
                            if (bi >= 0) B.hand.splice(bi, 1);
                            B.scorch.p.delete(selfId);
                            B.journeySummon = selfId;
                            layoutHand();
                            redrawHighlight();
                            refreshHud();
                        },
                    });
                    return;
                }
                if (def.type === "spell" && def.spell.target === "none") {
                    castSpell(idx); // без цели — сразу
                    return;
                }
                if (def.type === "trap") {
                    // руна вешается на существо; W60: «Призрачные споры» —
                    // клеточная, ставится как мины; лимита ловушек нет
                    // (просил юзер) — можно ставить сколько угодно
                    if (effCost(B.hand[idx]) > B.energy) return;
                    // мина ставится на выбранную пустую клетку — выбор как у юнитов
                    B.selected = B.selected === idx ? null : idx;
                    B.spellTarget = false;
                    layoutHand();
                    redrawHighlight();
                    refreshHud();
                    return;
                }
                // unit/building/spell с прицелом — выбор клетки
                B.selected = B.selected === idx ? null : idx;
                B.spellTarget = B.selected !== null && def.type === "spell";
                layoutHand();
                redrawHighlight();
                refreshHud();
            };

            A.onCellTap = function onCellTap(col, row) {
                if (B.phase !== "player" || B.discarding || B.picking) return;
                // W347: выбранная карта с запрещённой стоимостью не играется
                if (B.selected !== null && B.hand[B.selected] !== undefined
                    && costBanned(B.hand[B.selected])) {
                    const bd = CARDS[B.hand[B.selected]];
                    floatText(960, 640,
                        t("arena.costBanDeny", { n: bd ? (bd.cost || 0) : 0 }),
                        0xff8f6e);
                    sfx("mine");
                    deselect();
                    return;
                }
                if (B.journeySummon || B.resurrectSummon) { // бесплатный призыв:
                    // «Глубокое путешествие» (карта из колоды) и «Воскрешение»
                    // hon200 (карта, выбранная в панели из СВОЕГО сброса — она
                    // уже изъята из сброса и вернётся в него как разыгранная)
                    const cardId = B.journeySummon || B.resurrectSummon;
                    if (!summonRows("p", CARDS[cardId]).includes(row)
                        || unitAt(col, row)) return;
                    const wasRes = !B.journeySummon && !!B.resurrectSummon;
                    // «Ловушка-пузырь» (wis119) врага: призыв того же существа
                    // под пузырём не проходит — заклинание не тратится, игрок
                    // выбирает другую карту/клетку
                    if (bubbleBlocked("p", cardId)) {
                        floatText(cellXY(col, row).x, cellXY(col, row).y - 60,
                            "✕", 0x8cd0ef);
                        return;
                    }
                    B.journeySummon = null;
                    B.resurrectSummon = null;
                    // «Отмена призыва» (wis84) врага: бесплатный призыв — тоже
                    // призыв; карта уходит в сброс, существо не появляется
                    // (карта «Воскрешения» из сброса — возвращается туда же,
                    // как разыгранная и отменённая)
                    if (counterTrapConsume("e", "counterSummon")) {
                        B.discard.push(cardId);
                        noteDiscard(1, "p", [cardId]);
                        const jp = cellXY(col, row);
                        floatText(jp.x, jp.y - 60,
                            "✕ " + GAME_LOC.t(`card.${cardId}.name`), 0x8cd0ef);
                    } else {
                        // энергия не тратится; карта-призыв с жетоном
                        // (sg247/sg249/sg250/gh252) разыгрывается жетоном
                        if (CARDS[cardId].summonToken)
                            summonTokenPlay("p", cardId, col, row);
                        else addUnit("p", cardId, col, row);
                        // «Глубокое путешествие»: карта «превращается» в существо
                        // и из зон уходит; «Воскрешение»: разыгранная карта
                        // призыва возвращается в сброс (как любой розыгрыш)
                        if (wasRes) B.discard.push(cardId);
                    }
                    layoutHand();
                    redrawHighlight();
                    refreshHud();
                    return;
                }
                if (B.selected === null) {
                    // «Летучий остров» (hw270, W78): прицел активной
                    // способности — клик по СВОЕМУ существу возвращает его
                    // в руку владельца и даёт 2 энергии (1 раз в ход);
                    // клик мимо — прицел снимается
                    if (B.islandPick) {
                        const t = unitAt(col, row);
                        if (t && t.side === "p" && effCreature(t)) {
                            islandActivate("p", B.islandPick, t);
                        } else {
                            B.islandPick = false;
                            redrawHighlight();
                        }
                        return;
                    }
                    // «Склеп» (dec157): клик по своей постройке СРАЗУ
                    // разыгрывает верхнюю карту сброса (с оплатой) —
                    // просил юзер: не ждать, пока игрок сыграет её сам.
                    // Одна карта за раз (cryptTaken гасит повторный клик)
                    const cb = unitAt(col, row);
                    if (cb && cb.side === "p" && cb.def.type === "building"
                        && cb.def.cryptPlay && B.discard.length && !B.cryptTaken) {
                        cryptAutoPlay(B.discard[B.discard.length - 1], col, row);
                        return;
                    }
                    // «Лаборатория» (tim224): активация кликом по постройке —
                    // взять карту, постройка снова уходит в «Сдвиг 1»
                    if (cb && cb.side === "p" && cb.def.type === "building"
                        && cb.def.lab) {
                        labActivate("p", cb);
                        return;
                    }
                    // «Живой фолиант» (wis305): клик по своему существу —
                    // сброс карты и выбор «переместиться/атаковать»
                    if (cb && cb.side === "p" && cb.def.type === "unit"
                        && cb.def.tome) {
                        tomeStart(cb);
                        return;
                    }
                    // «Летучий остров» (hw270): клик по острову открывает
                    // прицел (подсветка своих существ) — есть своё существо
                    // и ход ещё не активировал остров
                    if (cb && cb.side === "p" && cb.def.type === "building"
                        && cb.def.islandAct && !cb.islandUsed
                        && B.units.some((v) => v.side === "p" && effCreature(v))) {
                        B.islandPick = cb;
                        const ip = cellXY(cb.col, cb.row);
                        floatText(ip.x, ip.y - 96,
                            GAME_LOC.t("card.hw270.name"), 0x9ecbe8);
                        redrawHighlight();
                    }
                    return;
                }
                const def = CARDS[B.hand[B.selected]];
                if (!def) return;
                if (B.spellTarget) { // прицел: по врагу, любому существу или строению
                    const sdef = CARDS[B.hand[B.selected]];
                    const u = unitAt(col, row);
                    const tg = sdef.spell.target;
                    // Карты ПРИЗЫВА (sg247/249/250, gh252, W411): существо
                    // встаёт в ВЫБРАННУЮ пустую клетку своей зоны призыва —
                    // как обычный призыв, а не в случайную клетку поля
                    if (tg === "summonCell") {
                        if (!unitAt(col, row) && summonRows("p", sdef).includes(row))
                            castSpell(B.selected, { col, row });
                        else deselect();
                        return;
                    }
                    if (sdef.spell.swap) { // «Перемена мест» (gh254, W65):
                        // две цели выбираются ПООЧЕРЁДНО — единственное в
                        // игре заклинание со второй целью. Первая ждёт в
                        // B.swapPick (маркер «swapMark», карта ещё не
                        // потрачена), вторая уходит в castSpell как
                        // target.first. Клик мимо цели или по той же клетке —
                        // ждём/снимаем выбор как у остальных прицелов
                        if (!u || !spellAimable(u)) { swapPickClear(); deselect(); return; }
                        if (!B.swapPick) { // первая цель
                            B.swapPick = { col, row };
                            swapMarkDraw(u);
                            const p = cellXY(col, row);
                            floatText(p.x, p.y - 108,
                                GAME_LOC.t("spell.swap.pick2"), 0xb7d0ef);
                            return;
                        }
                        if (B.swapPick.col === col && B.swapPick.row === row)
                            return; // та же клетка — ждём другую
                        const first = B.swapPick;
                        swapPickClear();
                        castSpell(B.selected, { col, row, first });
                        return;
                    }
                    if (tg === "anyCell") { // стена костров — подходит любая клетка
                        castSpell(B.selected, { col, row });
                        return;
                    }
                    if (tg === "emptyCell") { // культ кочерыжки — только пустая клетка
                        // W107: nearRows — ближние к базе игрока два ряда
                        const ok = !unitAt(col, row)
                            && (!sdef.spell.nearRows
                                || nearBaseRows("p").includes(row));
                        if (ok) castSpell(B.selected, { col, row });
                        else deselect();
                        return;
                    }
                    if (tg === "token") { // «Управление временем» — по ЖЕТОНУ:
                        // значок «Сдвига» на клетке или «Возврат» существа;
                        // направление (−2/+2) выбирается в панельке
                        const pick = tokenAt(col, row);
                        if (pick) tokenPanelOpen(col, row);
                        else deselect();
                        return;
                    }
                    if (tg === "tagPick") { // «Эксперименты» (wt271, W79) —
                        // по МЕТКЕ эффекта: значок «Сдвига» или существо
                        // с числовой меткой; мин/макс — в панельке
                        const pk = tagPickAt(col, row);
                        if (pk && (!pk.u || spellAimable(pk.u)))
                            tagPanelOpen(col, row);
                        else deselect();
                        return;
                    }
                    const typeOk = spellAimable(u) // «Защита от заклинаний» — единая проверка цели
                        && (tg === "anyUnitDmg"
                            ? (u.def.type === "unit"
                                || (u.def.type === "building" && !sdef.spell.noBuildings))
                            : tg === "anyUnitOrFoe" ? effCreature(u) // «Негативный поток»: существо или база врага
                            : tg === "enemyUnit" ? effCreature(u) // «Тёмный контроль»: только существо врага
                            : tg === "ownBuilding" ? u.def.type === "building"
                            : tg === "anyObj" ? true // «Силовой купол»: любое существо или постройка
                            // прочие («Укрепление», колчаны…): существо —
                            // W73: под «Лесным оплотом» и постройка
                            : effCreature(u));
                    const sideOk = !u
                        || ((tg === "ownUnit" || tg === "ownBuilding") ? u.side === "p"
                        : tg === "enemyUnit" ? u.side !== "p" : true);
                    const known = tg === "anyUnit" || tg === "anyUnitDmg"
                        || tg === "anyUnitOrFoe" || tg === "enemyUnit"
                        || tg === "ownUnit" || tg === "ownBuilding"
                        || tg === "anyObj";
                    // «Ледяной удар»: у цели должен быть хотя бы один
                    // вражеский сосед-существо, иначе заклинание не разыгрывается
                    const effectOk = (!sdef.spell.iceStrike || !!iceStrikeVictim(u))
                        && (!sdef.spell.ritualTrade || (!!u && u.def.type === "unit"))
                        // «Крах великана» (dec327): только существо с уроном 4+
                        && (!sdef.spell.crushGiant
                            || (!!u && u.def.type === "unit" && u.curAtk > 3))
                        // «Вандализм» (str352, W425): своё существо и вражеская постройка
                        && (!sdef.spell.buildingStrike
                            || (!!u && u.def.type === "unit"
                                && B.units.some((v) => v.side !== "p"
                                    && v.def.type === "building")));
                    if (u && typeOk && sideOk && known && effectOk) castSpell(B.selected, { col, row });
                    else deselect(); // мимо цели — снять выбор
                    return;
                }
                if (def.type === "trap") {
                    // руна («Наскальная рунопись») — на существо
                    // (W60: «Призрачные споры» — клеточные, ставятся как мины)
                    if (def.trap.effect === "castRandom") {
                        const u = unitAt(col, row);
                        // «Крепится к существу» — без ограничения стороны
                        // (регрессия W60: осталось вражеское условие спор —
                        // руну нельзя было повесить на своё существо, смоук)
                        if (!u || u.def.type !== "unit") {
                            deselect();
                            return;
                        }
                        const trapFree = B.freePlayP === B.hand[B.selected];
                        if (!trapFree) B.energy -= effCost(B.hand[B.selected]); // цена ловушки
                        const cardId = spendCard(B.selected, { u }); // W194: цель — объект
                        consumeEpicDiscount(cardId, "p"); // «Архилич»: флаг первой эпик-карты
                        // «Магопуты» (W77): первая карта игрока — отменена
                        if (heroVoidFirstCancel("p", cardId)) {
                            const sp = cellXY(u.col, u.row);
                            floatText(sp.x, sp.y - 60,
                                "✕ " + GAME_LOC.t(`card.${cardId}.name`), 0x8cd0ef);
                            sfx("mine");
                        } else if (chaosPShould()) {
                            // W221: первая карта игрока-мага — эффект отменён
                            chaosPTrigger(cardId);
                        } else if (!armTrap("p", cardId, 0, 0, u)) {
                            const sp = cellXY(u.col, u.row);
                            floatText(sp.x, sp.y - 60,
                                "✕ " + GAME_LOC.t(`card.${cardId}.name`), 0x8cd0ef);
                        } else {
                            afterTrapPlaced("p"); // «Элементаль молнии» (W77)
                        }
                        deselect();
                        layoutHand();
                        redrawHighlight();
                        refreshHud();
                        return;
                    }
                    // «Засадный отряд» (hon196) — на СВОЮ ПОСТРОЙКУ (вторая
                    // ловушка-«на объект» после руны): когда она умирает,
                    // сработает засада (ambushRiseAct из killUnit)
                    if (def.trap.effect === "ambushRise") {
                        const u = unitAt(col, row);
                        if (!u || u.side !== "p" || u.def.type !== "building") {
                            deselect();
                            return;
                        }
                        const trapFree = B.freePlayP === B.hand[B.selected];
                        if (!trapFree) B.energy -= effCost(B.hand[B.selected]); // цена ловушки
                        const cardId = spendCard(B.selected, { u }); // W194: цель — объект
                        consumeEpicDiscount(cardId, "p"); // «Архилич»: флаг первой эпик-карты
                        // «Магопуты» (W77): первая карта игрока — отменена
                        if (heroVoidFirstCancel("p", cardId)) {
                            const sp = cellXY(u.col, u.row);
                            floatText(sp.x, sp.y - 60,
                                "✕ " + GAME_LOC.t(`card.${cardId}.name`), 0x8cd0ef);
                            sfx("mine");
                        } else if (chaosPShould()) {
                            // W221: первая карта игрока-мага — эффект отменён
                            chaosPTrigger(cardId);
                        } else if (!armTrap("p", cardId, 0, 0, u)) {
                            const sp = cellXY(u.col, u.row);
                            floatText(sp.x, sp.y - 60,
                                "✕ " + GAME_LOC.t(`card.${cardId}.name`), 0x8cd0ef);
                        } else {
                            afterTrapPlaced("p"); // «Элементаль молнии» (W77)
                        }
                        deselect();
                        layoutHand();
                        redrawHighlight();
                        refreshHud();
                        return;
                    }
                    // «Опутывание корней» (grw35) — на ЛЮБУЮ клетку поля, даже
                    // под существо: «нахождение» — условие срабатывания, оно
                    // опутывается сразу; прочие ловушки — только пустая клетка
                    const occupant = unitAt(col, row);
                    if (occupant && def.trap.effect !== "entangle") { deselect(); return; }
                    const trapFree = B.freePlayP === B.hand[B.selected];
                    if (!trapFree) B.energy -= effCost(B.hand[B.selected]); // цена ловушки
                    // W194: «Опутывание корней» вешается на клетку С существом —
                    // цель в журнале тогда существо, иначе сама клетка
                    const cardId = spendCard(B.selected,
                        occupant ? { u: occupant } : { cell: true });
                    consumeEpicDiscount(cardId, "p"); // «Архилич»: флаг первой эпик-карты
                    let armed = false;
                    // «Магопуты» (W77): первая карта игрока — отменена
                    if (heroVoidFirstCancel("p", cardId)) {
                        const sp = cellXY(col, row);
                        floatText(sp.x, sp.y - 60,
                            "✕ " + GAME_LOC.t(`card.${cardId}.name`), 0x8cd0ef);
                        sfx("mine");
                    } else if (chaosPShould()) {
                        // W221: первая карта игрока-мага — эффект отменён
                        chaosPTrigger(cardId);
                    } else {
                        armed = armTrap("p", cardId, col, row);
                        if (!armed) { // «Битва умов» (wis114) врага: ловушка не ставится
                            const sp = cellXY(col, row);
                            floatText(sp.x, sp.y - 60,
                                "✕ " + GAME_LOC.t(`card.${cardId}.name`), 0x8cd0ef);
                        } else {
                            afterTrapPlaced("p"); // «Элементаль молнии» (W77)
                        }
                    }
                    if (armed && occupant) triggerCellTraps(occupant); // сработала сразу
                    deselect();
                    layoutHand();
                    redrawHighlight();
                    refreshHud();
                    return;
                }
                // мимо допустимых клеток (не в зоне / занято / не хватает маны) —
                // снять выбор: карты руки снова кликабельны (при выбранной карте
                // они неинтерактивны, чтобы крупные карты не съедали клики полем)
                const freeP = B.freePlayP === B.hand[B.selected];
                if (!summonRows("p", CARDS[B.hand[B.selected]]).includes(row)
                    || unitAt(col, row)
                    || (!freeP && effCost(B.hand[B.selected]) > B.energy)) {
                    deselect();
                    return;
                }
                // «Ловушка-пузырь» (wis119) врага: существо под пузырём
                // запрещает играть карту призыва того же существа, пока оно
                // на поле (спека юзера) — розыгрыш не проходит, карта в руке
                if (CARDS[B.hand[B.selected]].type === "unit"
                    && bubbleBlocked("p", B.hand[B.selected])) {
                    const sp = cellXY(col, row);
                    floatText(sp.x, sp.y - 60, "✕", 0x8cd0ef);
                    sfx("mine");
                    deselect();
                    return;
                }
                if (!freeP) B.energy -= effCost(B.hand[B.selected]);
                const cardId = spendCard(B.selected);
                consumeEpicDiscount(cardId, "p"); // «Архилич»: флаг первой эпик-карты
                // «Отмена призыва» (wis84) врага: существо не появляется,
                // карта и энергия потрачены. «Иссушение почвы» (dec133) —
                // то же для ПОСТРОЕК: срабатывает на розыгрыш строения.
                // «Магопуты» (firstCardVoid, W77): первая карта игрока за
                // бой отменяется героем врага — карта и энергия потрачены
                if ((CARDS[cardId].type === "unit"
                        && (heroVoidFirstCancel("p", cardId)
                            || counterTrapConsume("e", "counterSummon")))
                    || (CARDS[cardId].type === "building"
                        && (heroVoidFirstCancel("p", cardId)
                            || counterTrapConsume("e", "counterBuilding")))) {
                    const sp = cellXY(col, row);
                    floatText(sp.x, sp.y - 60,
                        "✕ " + GAME_LOC.t(`card.${cardId}.name`), 0x8cd0ef);
                } else if (chaosPShould()) {
                    // W221: первая карта игрока-мага — эффект отменён,
                    // вместо него бесплатная случайная карта руки
                    chaosPTrigger(cardId);
                } else {
                    // playCtx для «Сброса разума» (decMind): dec146 при
                    // появлении сбрасывает карту — эффект розыгрыша
                    B.playCtx = { side: "p", cardId };
                    if (CARDS[cardId].summonToken)
                        summonTokenPlay("p", cardId, col, row);
                    else addUnit("p", cardId, col, row, { directPlay: true });
                    // карта игрока выходит в сброс ДО эффекта dec146 —
                    // помеченную возвращаем явно (заклинания — в noteDiscard)
                    discardReplayReturn("p", cardId);
                    B.playCtx = null;
                }
                if (ctx.sfx) ctx.sfx();
                layoutHand();
                redrawHighlight();
                refreshHud();
            };

            // «Культ кочерыжки» (str40): на всех пустых клетках горизонтального
            // ряда (одинаковый row, колонки 0..4) появляются Гоблины 3/4 стороны
            // кастовавшего (служебная карта gobC, на поле — как обычный призыв:
            // ловушки клеток, ауры, бейджи). Возвращает число призванных.
            A.cultRowSpawn = function cultRowSpawn(side, row) {
                let n = 0;
                for (let col = 0; col < GRID; col++) {
                    if (unitAt(col, row)) continue;
                    addUnit(side, "gobC", col, row, { token: true });
                    n++;
                }
                return n;
            };

            // «Толпа скелетов» (dec140): Скелеты 1/2 (служебная карта skel)
            // на выбранной клетке и слева/справа от неё — только на пустые
            // клетки поля (занятый сосед или край поля пропускаются).
            // Возвращает число призванных.
            A.skeletonCrowdSpawn = function skeletonCrowdSpawn(side, col, row) {
                let n = 0;
                for (const c of [col, col - 1, col + 1]) {
                    if (c < 0 || c >= GRID || unitAt(c, row)) continue;
                    addUnit(side, "skel", c, row, { token: true });
                    n++;
                }
                return n;
            };

            // «Рой ледо-пикси» (wis103): на N СЛУЧАЙНЫХ ПУСТЫХ клетках поля
            // (не только своей зоны призыва) появляются Элементали 1/1
            // с «Полётом» (служебная карта icePixie). Клетки выбираются без
            // повторов; если пустых меньше N — призываются сколько влезло.
            // tokenId — жетон (W326: та же раскладка для «Огнедухов» str336,
            // жетон strElem — Элементаль 1/1 без «Полёта»).
            // Возвращает число призванных.
            A.iceSwarmSpawn = function iceSwarmSpawn(side, count, tokenId = "icePixie") {
                const empty = [];
                for (let row = 0; row < GRID; row++)
                    for (let col = 0; col < GRID; col++)
                        if (!unitAt(col, row)) empty.push([col, row]);
                const n = Math.min(Math.max(0, count | 0), empty.length);
                for (let i = 0; i < n; i++) {
                    const [col, row] = empty.splice((Math.random() * empty.length) | 0, 1)[0];
                    addUnit(side, tokenId, col, row, { token: true });
                }
                return n;
            };

            // «Молебен» (hon166, просил юзер): призывает Человека 2/2
            // (служебная карта parishioner — рыцарь knight_256) на СЛУЧАЙНУЮ
            // пустую клетку поля боя (не только своей зоны призыва). Поле
            // забито — существо не призывается. Возвращает true, если призвал.
            A.laySummonSpawn = function laySummonSpawn(side) {
                const empty = [];
                for (let row = 0; row < GRID; row++)
                    for (let col = 0; col < GRID; col++)
                        if (!unitAt(col, row)) empty.push([col, row]);
                if (!empty.length) return false;
                const [col, row] = empty[(Math.random() * empty.length) | 0];
                addUnit(side, "parishioner", col, row, { token: true });
                return true;
            };

            // Свободная клетка зоны призыва стороны — автоцель карт
            // ПРИЗЫВА (W411), когда конкретная клетка не выбрана (ИИ,
            // повторы, провокаторы): передний ряд зоны, ближе к центру.
            A.summonZoneCell = function summonZoneCell(side) {
                const rows = deployRows(side);
                const free = freeCells(rows);
                if (!free.length) return null;
                const front = side === "p" ? Math.min(...rows) : Math.max(...rows);
                const pool = free.filter(([, r]) => r === front);
                const use = pool.length ? pool : free;
                use.sort((a, b) => Math.abs(a[0] - 2) - Math.abs(b[0] - 2));
                return use[0] || null;
            };

            // «Эльф корней» (sg247, W56; W411): призывает Эльфа 1/1 (жетон
            // sgrRootElf) в ВЫБРАННУЮ пустую клетку своей зоны призыва
            // (как обычный призыв). Без клетки — свободная клетка зоны
            // призыва (summonZoneCell). Клетка занята/вне зоны — false,
            // существо не призывается. Способность жетона («Опутывание 1»
            // случайному вражескому существу) срабатывает в addUnit через
            // summonRootElf. fromCard — карта-источник (ховер-подсказка).
            // Возвращает true, если призвал
            A.rootElfSpawn = function rootElfSpawn(side, col, row, fromCard) {
                if (col === undefined || row === undefined) {
                    const cell = A.summonZoneCell(side);
                    if (!cell) return false;
                    [col, row] = cell;
                }
                if (col < 0 || col >= GRID || row < 0 || row >= GRID
                    || unitAt(col, row)) return false;
                addUnit(side, "sgrRootElf", col, row,
                    { token: true, fromCard: fromCard || "sg247" });
                return true;
            };

            // «Белый волк» (gh252, W61; W411): призыв Животного (жетон
            // ghWolf) 2/3 в ВЫБРАННУЮ пустую клетку своей зоны призыва
            // (как обычный призыв; раньше — случайная клетка всего поля,
            // из-за чего волк появлялся у чужой базы). Без клетки — клетка
            // зоны призыва (summonZoneCell). Занято/вне зоны — false.
            // Способность жетона («соседи +1⚔/+1♥ при его усилении»)
            // срабатывает из onBuff (arenaCombat).
            A.wolfSpawn = function wolfSpawn(side, col, row, fromCard) {
                if (col === undefined || row === undefined) {
                    const cell = A.summonZoneCell(side);
                    if (!cell) return false;
                    [col, row] = cell;
                }
                if (col < 0 || col >= GRID || row < 0 || row >= GRID
                    || unitAt(col, row)) return false;
                addUnit(side, "ghWolf", col, row,
                    { token: true, fromCard: fromCard || "gh252" });
                return true;
            };

            // «Огнелис»/«Огнемедведь» (sg249/250, W57; W411): призыв
            // Животного (жетон sgrFox/sgrBear) в ВЫБРАННУЮ пустую клетку
            // своей зоны призыва с распределёнными очками характеристик.
            // База жетона в каталоге = авто-распределению поровну (4/4 и
            // 5/4); выбранные статы накладываются поверх, как в phoenixRise.
            // Без клетки — клетка зоны призыва (summonZoneCell).
            // Возвращает true, если призвал
            A.splitSpawn = function splitSpawn(side, tokenId, atk, hp, col, row, fromCard) {
                if (col === undefined || row === undefined) {
                    const cell = A.summonZoneCell(side);
                    if (!cell) return false;
                    [col, row] = cell;
                }
                if (col < 0 || col >= GRID || row < 0 || row >= GRID
                    || unitAt(col, row)) return false;
                const u = addUnit(side, tokenId, col, row,
                    { token: true, fromCard: fromCard || null });
                if (!u) return false;
                const dAtk = atk - u.curAtk, dHp = hp - u.hp;
                if (dAtk) u.bonusAtk += dAtk;
                if (dHp) u.hp += dHp;
                recalcAuras();
                const an = u.node.getChildByName("atk");
                if (an) an.text = String(u.curAtk);
                const hn = u.node.getChildByName("hp");
                if (hn) hn.text = String(u.hp);
                const p = cellXY(col, row);
                floatText(p.x, p.y - 75, `${u.curAtk}⚔/${u.hp}♥`, 0xffb26e);
                return true;
            };

            // Карты ПРИЗЫВА с жетоном (sg247 «Эльф корней», sg249 «Огнелис»,
            // sg250 «Огнемедведь», gh252 «Белый волк» — type: "unit",
            // summonToken/summonPoints): при розыгрыше карты в выбранную
            // клетку зоны призыва выходит существо-жетон, а сама карта уже
            // ушла в сброс (spendCard у игрока / takeOut+discard у ИИ).
            // Особенности подземелий за двухцветную карту — по id карты (у
            // жетона multi нет). splitAtk — сколько очков в урон: только ИИ
            // (игрок распределяет панелью openSplitPanel). Возвращает true,
            // если призвал.
            A.summonTokenPlay = function summonTokenPlay(side, cardId, col, row, splitAtk) {
                const def = CARDS[cardId];
                if (!def || !def.summonToken) return false;
                multiFury(cardId, side);
                multiValor(cardId, side);
                multiWeave(cardId, side);
                multiStudy(cardId, side);
                multiPlague(cardId, side);
                multiPortal(cardId, side);
                if (def.summonPoints) {
                    if (side === "p") {
                        openSplitPanel(def.summonToken, def.summonPoints,
                            { col, row }, cardId);
                        return true;
                    }
                    const frac = (A.AI_W && A.AI_W.panelSplitAtk) || 0.5;
                    const aN = splitAtk != null ? splitAtk
                        : Math.ceil(def.summonPoints * frac);
                    return splitSpawn(side, def.summonToken, aN,
                        def.summonPoints - aN, col, row, cardId);
                }
                if (def.summonToken === "sgrRootElf")
                    return rootElfSpawn(side, col, row, cardId);
                if (def.summonToken === "ghWolf")
                    return wolfSpawn(side, col, row, cardId);
                return false;
            };

            // Есть ли где призывать splitSpawn (жетон «Огнелиса/Огнемедведя»)
            A.splitSpawnable = function splitSpawnable() {
                for (let row = 0; row < GRID; row++)
                    for (let col = 0; col < GRID; col++)
                        if (!unitAt(col, row)) return true;
                return false;
            };

            // «Ожившая стена» (hon316, спека юзера): выбранная СВОЯ
            // постройка погибает (killUnit — каскады смерти штатные:
            // «Засадный отряд», способности героя и т.п.), в её клетке
            // появляется Элементаль (жетон honElem) с ⚔/♥, равными
            // жизням, которые были у постройки. Клетку заняли каскадом
            // смерти — Элементаль не появляется. «Ремонт» спас постройку
            // (killUnit вернул false) — эффекта нет. Возвращает ⚔/♥
            // появившегося Элементаля (0 — не появился)
            A.livingWallCast = function livingWallCast(side, b) {
                if (!b || !b.def || !B.units.includes(b)) return 0;
                const hp = Math.max(1, b.hp | 0);
                const col = b.col, row = b.row;
                const p = cellXY(col, row);
                if (!killUnit(b, null)) return 0; // «Ремонт» не дал умереть
                floatText(p.x, p.y - 45, "☠", 0xef9f8c);
                if (unitAt(col, row)) return 0; // каскад смерти занял клетку
                const u = addUnit(side, "honElem", col, row, { token: true });
                if (!u) return 0;
                const dAtk = hp - u.curAtk, dHp = hp - u.hp;
                if (dAtk) u.bonusAtk += dAtk;
                if (dHp) u.hp += dHp;
                recalcAuras();
                const an = u.node.getChildByName("atk");
                if (an) an.text = String(u.curAtk);
                const hn = u.node.getChildByName("hp");
                if (hn) hn.text = String(u.hp);
                floatText(p.x, p.y - 78, `${u.curAtk}⚔/${u.hp}♥`, 0xffb26e);
                sfx("chpoc");
                refreshHud();
                return hp;
            };

            // «Гнев предков» (hon317, спека юзера): каждая СВОЯ постройка
            // получает 0/+2 (штатное усиление — hp, метка, onBuff), затем
            // наносит 2 урона случайному врагу в соседней клетке
            // (верт/гориз; существа и постройки, база не в клетке).
            // Урон точный, 2 (счётный эффект, как у «Засеки»)
            A.ancestorWrathCast = function ancestorWrathCast(side) {
                if (!B || B.stopped || B.phase === "over") return 0;
                const own = B.units.filter((v) => v.side === side
                    && v.def.type === "building" && B.units.includes(v));
                if (!own.length) return 0;
                const ctx = { hint: A.fxHint, spell: A.spellCasting,
                    castSide: A.castSide, src: A.curDmgSrc() };
                let bi = 0, hits = 0;
                // W381: удары по разным врагам (по одному на постройку) —
                // с паузой 0.2с между разными целями
                A.paceSeries(() => {
                    for (;;) {
                        if (bi >= own.length) return null;
                        const b = own[bi++];
                        if (!B.units.includes(b)) continue;
                        let step = null;
                        A.paceHit(ctx, () => {
                            b.hp += 2;
                            const hn = b.node.getChildByName("hp");
                            if (hn) hn.text = String(b.hp);
                            const bp = cellXY(b.col, b.row);
                            floatText(bp.x, bp.y - 75, "+2♥", 0x9fd489);
                            fxEvent("buff", { x: bp.x, y: bp.y - 12, scale: 0.7 });
                            punch(b.node);
                            onBuff(b, 0, 2); // «Белая пуща» (W61)
                            const foes = B.units.filter((v) => v.side !== side
                                && B.units.includes(v)
                                && Math.abs(v.col - b.col)
                                    + Math.abs(v.row - b.row) === 1);
                            if (!foes.length) return;
                            const t = foes[(Math.random() * foes.length) | 0];
                            step = { key: t, run: () => {
                                if (!B.units.includes(t)) return;
                                damageUnit(t, 2, null, "dam");
                            } };
                        });
                        if (!step) continue;
                        hits += 1;
                        return step;
                    }
                }, { ctx, finishSync: () => { if (hits || own.length) sfx("chpoc"); },
                    finish: () => {
                        if (hits || own.length) sfx("chpoc");
                        recalcAuras();
                        refreshHud();
                        checkEnd();
                    } });
                recalcAuras(); // буфф построек виден сразу (до тиков урона)
                return own.length;
            };

            // «Лавовое цунами» (str311, W234 — спека юзера): убивает ВСЕХ
            // своих существ (каскады смерти штатные, killUnit; «Ремонт»
            // спасает — не считается), затем каждое вражеское существо,
            // постройка и вражеская база получают урон = числу погибших.
            // Урон точный, без бонусов алтаря/героя (как у «Рождения
            // феникса» и «Горящих рунокамней» — счётные эффекты).
            // Возвращает число погибших своих существ.
            A.lavaTsunamiCast = function lavaTsunamiCast(side) {
                if (!B || B.stopped || B.phase === "over") return 0;
                const foe = side === "p" ? "e" : "p";
                let n = 0;
                for (const v of B.units.slice()) {
                    if (!v || v.side !== side || v.def.type !== "unit"
                        || !B.units.includes(v)) continue;
                    if (killUnit(v, null)) n += 1;
                    if (B.stopped || B.phase === "over") return n;
                }
                if (n <= 0) return 0;
                // W381: враги и база — с паузой 0.2с между разными целями
                const list = B.units.slice().filter((v) => v.side !== side);
                let li = 0, baseDone = false;
                A.paceSeries(() => {
                    for (;;) {
                        if (li < list.length) {
                            const v = list[li++];
                            if (!B.units.includes(v)) continue;
                            return { key: v, run: () => {
                                if (!B.units.includes(v)) return;
                                damageUnit(v, n, null, "rocket");
                            } };
                        }
                        if (!baseDone) {
                            baseDone = true;
                            return { key: "base:" + foe, run: () => {
                                if (!B || B.stopped || B.phase === "over")
                                    return;
                                damageBase(foe, n, foe === "p"
                                    ? { x: 960, y: 840, fill: 0xff5f4e }
                                    : { x: 960, y: 240, fill: 0xffb26e });
                            } };
                        }
                        return null;
                    }
                }, { ctx: { hint: "mass", spell: A.spellCasting,
                    castSide: A.castSide, src: A.curDmgSrc() },
                    finish: () => { sfx("chpoc"); } });
                return n;
            };

            // «Рождение феникса» (sg244, W55): уничтожить ВСЕ постройки на
            // поле (обе стороны — в спеке «все постройки»), посчитать
            // погибших; в случайной пустой клетке поля появляется Элементаль
            // (жетон sgrElem, «Полёт») с ⚔/♥ = числу уничтоженных построек.
            // Построек не было или поле забито — жетона нет. Каскады смерти
            // штатные (killUnit): «Горящие рунокамни» и способность героя
            // срабатывают. Возвращает число уничтоженных построек
            A.phoenixRise = function phoenixRise(side) {
                let n = 0;
                for (const v of B.units.slice()) {
                    if (!v || v.def.type !== "building" || !B.units.includes(v)) continue;
                    if (killUnit(v, null)) n++;
                }
                if (n <= 0) return 0;
                const empty = [];
                for (let row = 0; row < GRID; row++)
                    for (let col = 0; col < GRID; col++)
                        if (!unitAt(col, row)) empty.push([col, row]);
                if (empty.length) {
                    const [col, row] = empty[(Math.random() * empty.length) | 0];
                    const u = addUnit(side, "sgrElem", col, row, { token: true });
                    if (u) { // база 1/1 — масштаб до n поверх (как keeperScale)
                        u.bonusAtk += n - 1;
                        u.hp += n - 1;
                        recalcAuras();
                        const an = u.node.getChildByName("atk");
                        if (an) an.text = String(u.curAtk);
                        const hn = u.node.getChildByName("hp");
                        if (hn) hn.text = String(u.hp);
                        const p = cellXY(col, row);
                        floatText(p.x, p.y - 75, `${n}⚔/${n}♥`, 0xffb26e);
                        sfx("chpoc");
                    }
                }
                return n;
            };
        }
    };
})();
