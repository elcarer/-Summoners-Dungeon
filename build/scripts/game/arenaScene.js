// СЦЕНА «АРЕНА»: жизненный цикл сцены: enter/exit/update.
// Модуль только вешает функции/состояние на общий контекст A (см. arenaCore.js);
// внутри установщика — with (A), поэтому тела видят общие имена как раньше.
(function () {
    globalThis.GAME_ARENA.installScene = function installScene(A) {
        with (A) {
            // ── Сцена ───────────────────────────────────────────────────────────
            // Каркас поля (фон, слои, HUD): общий для нового боя и
            // восстановления из снапшота (W140)
            A.buildArenaRoot = function buildArenaRoot() {
                root = new PIXI.Container();
                root.eventMode = "static";
                // фон арены — нарисованная сцена с сеткой поля (см. curScene)
                const bg = new PIXI.Sprite(uiTex(`scenes/${curScene}.png`));
                const s = Math.max(1920 / bg.texture.width, 1080 / bg.texture.height);
                bg.scale.set(s);
                bg.position.set((1920 - bg.texture.width * s) / 2, (1080 - bg.texture.height * s) / 2);
                root.addChild(bg);
                root.board = buildBoard();
                root.addChild(root.board);
                root.fireLayer = new PIXI.Container(); // «Стена костров» — огонь под жетонами
                root.addChild(root.fireLayer);
                // значки «Сдвига» (tim202/203/207) — ПОД жетонами: существо,
                // дождавшееся появления, рисуется поверх значка
                root.delayLayer = new PIXI.Container();
                root.addChild(root.delayLayer);
                root.unitsLayer = new PIXI.Container();
                // общий z-order существ и строений: кто ниже по полю (больше row),
                // тот ближе к зрителю — рисуется поверх (просил юзер: строения
                // висели поверх существ выше их)
                root.unitsLayer.sortableChildren = true;
                root.addChild(root.unitsLayer);
                root.trapLayer = new PIXI.Container();
                root.addChild(root.trapLayer);
                root.cardsLayer = new PIXI.Container();
                root.addChild(root.cardsLayer);
                // полёты карт (добор/сброс — анимации руки, просил юзер):
                // живут ВНЕ cardsLayer, чтобы пересборка руки их не убивала
                root.cardFxLayer = new PIXI.Container();
                root.cardFxLayer.eventMode = "none";
                root.addChild(root.cardFxLayer);
                root.fx = new PIXI.Container();
                root.addChild(root.fx);
                root.hud = buildHud();
                root.addChild(root.hud);
                root.on("pointertap", (e) => {
                    B.taps = (B.taps || 0) + 1;
                    if (e.target === root && B.phase === "player" && B.selected !== null) {
                        B.selected = null;
                        B.spellTarget = false;
                        layoutHand();
                        redrawHighlight();
                        refreshHud();
                    }
                    if (e.target === root && B.phase === "player" && B.journeySummon) {
                        cancelJourneySummon(); // клик мимо поля — призыв в руку
                    }
                    if (e.target === root && B.phase === "player" && B.resurrectSummon) {
                        cancelResurrectSummon();
                    }
                });
                ctx.ui.addChild(root);
            };
            // клик мимо поля — карта «Воскрешения» возвращается в сброс (она
            // из него и была выбрана)
            A.cancelResurrectSummon = function cancelResurrectSummon() {
                if (!B || !B.resurrectSummon) return;
                B.discard.push(B.resurrectSummon);
                B.resurrectSummon = null;
                layoutHand();
                redrawHighlight();
                refreshHud();
            };
            A.enter = function enter(payload) {
                if (A.paceReset) A.paceReset(); // W381: очередь тиков прошлого боя
                // W446: бой с живым соперником по сети (arenaNet.js) — на
                // время боя подменяет G, часы, случайность и ввод; даёт
                // героев, колоды и рассадку
                const M = payload && payload.net ? A.netOpen(payload) : null;
                // W448: бой с ботом (arenaBot.js) — обычный, но G на его время
                // своя: герой, колоды, противник — из «Онлайн-игры»
                const bot = payload && payload.bot ? A.botOpen(payload.bot) : null;
                // W256 (юзер, «Бои» Арены): бой двух героев турнира на глазах
                // игрока — пара из очереди этапа G.watch (arenaCup.js);
                // энкаунтер «cup» — верхний герой с ядром своей колоды
                // кресла: W.p ходит первым, W.e — вторым (жребий этапа);
                // на экране W.a (фаворит) — снизу: ходит вторым — вид
                // с самого начала зеркальный
                const W = G.watch ? G.watch.queue[G.watch.i] : null;
                A.viewFlip = M ? M.flip : !!(W && W.p !== W.a);
                if (W) globalThis.GAME_CUP.prepEncounter(G.watch, W);
                const encId = M ? "net" : W ? "cup" : G.activeEnemy ? G.activeEnemy.enc : "gob";
                const enc = M ? M.enc : ENCOUNTERS[encId] || ENCOUNTERS.gob;
                // герой забега: его baseHp — жизни базы игрока в бою (просил юзер)
                const heroDef = M || W ? HEROES[M ? M.p.hero : W.p] : globalThis.GAME_DATA.HEROES[G.heroId]
                    || globalThis.GAME_DATA.HEROES.gorbag;
                // фон и сетка поля — по подземелью: гоблинские пещеры —
                // scenes/1.png, Роща Роста — scenes/2.png (просил юзер),
                // Мудрость/«Подземные ключи» — scenes/3.png (подводная пещера),
                // Тлен/«Земли мёртвых» — scenes/4.png,
                // Честь/«Залы Чести» — scenes/5.png (просил юзер),
                // Время/«Логово Времени» — scenes/6.png (просил юзер),
                // W75 (юзер): задники ДВУХЦВЕТНЫХ данжей — «Рыжий лес»
                // (Сила+Рост) — 7, «Небесный дворец» (Честь+Мудрость) — 8,
                // «Белая пуща» (Рост+Честь) — 9, W79 (юзер): «Магодром»
                // (Мудрость+Время) — 10, W82 (юзер): «Некро-раскопки»
                // (Время+Тлен) — 11, W95 (юзер): «Портал в бездну»
                // (Тлен+Сила) — 12
                curScene = enc.elem === "growth" ? 2 : enc.elem === "wisdom" ? 3
                    : enc.elem === "decay" ? 4 : enc.elem === "honor" ? 5
                    : enc.elem === "time" ? 6 : enc.elem === "strGro" ? 7
                    : enc.elem === "honWis" ? 8 : enc.elem === "groHon" ? 9
                    : enc.elem === "wisTim" ? 10 : enc.elem === "timDec" ? 11
                    : enc.elem === "decStr" ? 12
                    // W284: Таннар — шестицветный финал «Пути звезды»:
                    // своей сцены нет, берём звёздный фон Времени (6)
                    : enc.elem === "multi6" ? 6 : 1;
                if (ctx.music) ctx.music("battle");
                // колода врага хранится в враге (кидается при генерации
                // этажа по глубине, у диких — при спавне отряда); фолбэк —
                // для прямого захода в бой из тестов. eDeckBase — эталон
                // колоды врага для наград (rewardDeck); «подкрепления» из
                // него сняты в W245 (у игрока их нет)
                const eBase = M ? [...M.e.cards] : W ? globalThis.GAME_CUP.deckOf(W.e)
                    : G.activeEnemy && G.activeEnemy.deck
                    ? [...G.activeEnemy.deck]
                    : enemyDeck(encId, G.run ? G.run.floor : 1);
                // карта персонажа противника: её baseHp — жизни базы врага
                // (10/11/12/13/14/18 по картам юзера); нет карты — как раньше.
                // Босс этажа крепчает с глубиной (просил юзер): +2 макс. жизни
                // за номер этажа (2-й этаж — +4)
                const eHeroDef = enc.hero && HEROES[enc.hero] ? HEROES[enc.hero] : null;
                // W284: flatHp — жизни босса ровно по карте (Таннар, 40♥),
                // без прибавки «+2 за этаж» (у финала этаж 3 дал бы 46)
                const bossHp = !W && G.activeEnemy && G.activeEnemy.boss
                    && !enc.flatHp ? 2 * (G.run ? G.run.floor : 1) : 0;
                // дикий враг открытого мира: усиление вида за победы над
                // одноимёнными — +1 макс. жизни за каждую (просил юзер W29)
                const wildHp = !W && G.activeEnemy && G.activeEnemy.hpBonus
                    ? G.activeEnemy.hpBonus : 0;
                // драфт («Карта сокровищ»): колода игрока — 12 отобранных карт,
                // НЕ G.deck (настоящая колода в мини-игре не участвует)
                const pDeck = M ? M.p.cards : W ? globalThis.GAME_CUP.deckOf(W.p)
                    : G.draftBattle && G.draft ? G.draft.picks : G.deck;
                // W140 (юзер): незавершённый бой продолжается с места выхода.
                // Снапшот пишут exit()/beforeunload (arenaSave.snapshotBattle),
                // здесь он съедается — иначе восстановленный бой заснапшотится
                // при следующем выходе дважды
                // W266: бой Арены — снимок полухода СВОЕГО боя очереди этапа
                // (watch — номер боя), чужой снимок не годится ни тем, ни этим
                const bs = G.battleSave || null;
                const save = !bs ? null
                    : W ? (bs.mid === "watch" && bs.watch === G.watch.i ? bs : null)
                    : (bs.mid !== "watch" ? bs : null);
                G.battleSave = null;
                // F5/закрытие страницы (W140): снапшот в сейв — бой
                // переживёт перезапуск (снимается в exit())
                if (!W) window.addEventListener("beforeunload", A.__snapOnUnload);
                // W264 (юзер): артефакты Тайника древних — бонусы НАДЕТЫХ
                // вещей героя (GAME_EQUIP.bonus); в бою Арены (зритель) нет
                const eqB = (k) => (W || !G.equip ? 0 : globalThis.GAME_EQUIP.bonus(G.equip, k));
                const armorHp = eqB("baseHp"); // Броня: к жизням базы и максимуму
                // W256/W447 (юзер): бой Арены и онлайн — у обоих жизни лиги
                const evenHp = M || bot ? (M || bot).hp : W ? globalThis.GAME_CUP.HP : 0;
                // способность героя «первое призванное существо…» (Эльмир,
                // Мира)
                const fsAbility = (h) => !!h && (h.ability === "firstSummonStats"
                    || h.ability === "firstSummonAnyCell");
                B = {
                    encId, phase: W ? "anim" : "player", stopped: false, turnNo: 1,
                    // чей ход (p/e): ставят playerTurnStart/enemyTurn.
                    // Отдельное поле, потому что phase в окнах анимаций
                    // («anim») свою сторону не называет — а способности
                    // «во время хода противника» (reactShotPing, W76)
                    // должны знать ход честно
                    turnSide: "p",
                    energy: 1, eEnergy: 1,
                    split: 1, // положение ползунка «карты↔энергия» (1 карта / 2 энергии)
                    playerBase: evenHp || heroDef.baseHp + armorHp,
                    playerBaseMax: evenHp || heroDef.baseHp + armorHp,
                    // W264: Жезл древних (W436: и «древних богов») — скольких
                    // существ противника он ещё ударит за бой (arenaBoard addUnit)
                    wandLeft: eqB("wandN"),
                    // W264: Медальон — сколько карт ещё замешать с руки в
                    // колоду (панель сброса «medal» после заставки)
                    medalPick: 0,
                    // W436: Сапоги древних богов — «Скорость 1» первому за бой
                    // существу игрока ещё не выдана (arenaBoard addUnit)
                    bootsDash: eqB("firstDash") > 0,
                    // W347 «Счетовод» (costBan): активные запреты стоимости —
                    // номер 0..9 по стороне-владельцу способности (null — нет);
                    // costBanPick — игроку нужно выбрать число в начале хода
                    // (панель откроется после марша в playerTurnStart)
                    costBans: { p: null, e: null },
                    costBanPick: false,
                    // способность героя «первое призванное существо…» — ещё
                    // не сработала в этом бою
                    heroFirstSummon: !fsAbility(heroDef),
                    // то же у ИИ в кресле «e» боя ИИ против ИИ (W276: бой
                    // Арены и лиговый сим — он ставит A.aiSeatSwap; до
                    // стартовых призывов «Великой битвы»): зеркало рассадки
                    // меняет его с heroFirstSummon. В бою с игроком поля нет —
                    // у врага способности первого призыва нет (W446, W448: в
                    // онлайне против игрока бывает и такой герой, поле нужно)
                    eFirstSummon: M || W || bot || A.aiSeatSwap ? !fsAbility(eHeroDef) : undefined,
                    // флаги способностей карт персонажей: первое уронное
                    // заклинание боя; возврат первого погибшего гоблина;
                    // «Защита 1» первому строению («Лесной город»); повторный
                    // эффект первой сработавшей ловушки («Роща лоз»); возврат
                    // первой погибшей постройки («Хранитель рощи»); +1⚡ за
                    // первое за ход срабатывание своей ловушки («Путь воды»);
                    // +1⚡ за первую за ход способность элементаля («Сонм
                    // духов»); 1 урон существу при накладывании «Заморожен»
                    // («Ледяная суета»);
                    // скидка первой постройке за ход («Город мудрости», W428);
                    // первая способность Мага дважды («Безумный маг»)
                    // W284: счётчики стихий Таннара (0 — не наполнен, 1 —
                    // наполнен отменённой картой); свой объект у каждой
                    // стороны — зеркало рассадки меняет их вместе с креслами
                    elemCounters: {
                        p: { strength: 0, growth: 0, wisdom: 0,
                             time: 0, honor: 0, decay: 0 },
                        e: { strength: 0, growth: 0, wisdom: 0,
                             time: 0, honor: 0, decay: 0 },
                    },
                    heroFlags: { firstSpell: { p: false, e: false },
                        // W303: «Техномагия» — разыграно ли первое заклинание
                        // в текущий ход стороны (сброс — upkeep стороны)
                        spellTurn: { p: false, e: false },
                        // W345: «Клейтроник» — было ли первое за ход существо
                        // стороны (сброс — upkeep стороны)
                        summonBlastTurn: { p: false, e: false },
                        // W99 (спеки юзера): «Долгий сдвиг» — первые ТРИ
                        // «Сдвига» на 1 ход раньше; «В прошлое» — первые
                        // ДВА «Возврата» с счётчиком на 2 больше (было по
                        // одному — счётчик вместо boolean)
                        delayMinus: { p: 0, e: 0 },
                        returnPlus: { p: 0, e: 0 },
                        spellEnergy: { p: false, e: false },
                        trapEnergy: { p: false, e: false },
                        elementalDraw: { p: false, e: false },
                        mageDouble: { p: false, e: false },
                        deathReplay: { p: false, e: false },
                        // W384: «Мастера огня» — суммарный урон заклинаний за
                        // ход (сброс — новый ход, как bioHit) и флаг «6+ уже
                        // сработало в этом ходу»
                        spellDmgTurn: { p: 0, e: 0 },
                        spellSix: { p: false, e: false },
                        // W391: сторона уже призывала существо в этом бою
                        // (для скопированной способности «первое существо»)
                        summonedAny: { p: false, e: false },
                        builtGuard: { p: false, e: false },
                        firstBuilding: { p: false, e: false },
                        trapEcho: { p: false, e: false },
                        buildReplay: { p: false, e: false },
                        baseDmg: { p: false, e: false }, // «Горбаг»: первый урон базе противника увеличен
                        firstSummonSlay: { p: false, e: false }, // «Мортис»: первое существо противника умерло
                        hurtReflect: { p: false, e: false }, // «Леон фон Орэ»: первый урон по своему существу отражён в базу
                        enemySummonDelay: { p: 0, e: 0 }, // «Тордин»: первые два существа противника ушли в «Сдвиг 3»
                        digReward: { p: false, e: false },
                        discardReplay: { p: false, e: false },
                        skeletonStrike: { p: false, e: false }, // W363: старая «Армия тьмы», оставлен для признаков мозга
                        firstDeathHeal: { p: false, e: false },
                        // W367: счётчик срабатываний «Мятежников» (0..3 — первые три существа)
                        honorDash: { p: 0, e: 0 },
                        honorRelay: { p: false, e: false },
                        firstCard: { p: false, e: false }, // чья сторона уже разыгрывала карту («Магопуты», W77)
                        speedAtk: { p: false, e: false },
                        baseReflect: { p: false, e: false }, // «Тёмный владыка»: первый урон базе отражён
                        bioHit: { p: false, e: false }, // «Биоугроза» (W83): раз в ход отражает урон по своим существам в базу противника
                        soulRiver: { p: false, e: false }, // «Река душ»: первый раз за ход существо покинуло поле
                        lastCard: { p: false, e: false }, // «Предвратие» (W95): раз в ход добирает, разыграв последнюю карту
                        toyDiscards: { p: 0, e: 0 }, // «Коробка игрушек» (W97; W363): сброшено карт за ход (на 3-й — добор)
                        // W431: «Вороватый дух» (wis356) — первая сброшенная
                        // карта за ход уже была (ключ — сторона хода)
                        firstDiscard: { p: false, e: false },
                        // «Опасности парадоксов» (paradox, противник 5-го
                        // этажа данжа Времени): первая за бой ловушка
                        // стороны, разыгранная картой, повторяется
                        // в случайную клетку (armTrap)
                        trapReplay: { p: false, e: false },
                        // «Разбойники» — редкие дикие враги (W40, просил
                        // юзер): способности «первый раз за бой»
                        killSnipe: { p: false, e: false }, // Сила: убил существо — 2 по случайному
                        baseHitBuild: { p: false, e: false }, // Рост: ударил базу — 4 по постройке
                        attackHeal: { p: false, e: false }, // Честь: атаковал существо — +2♥ базе
                        dmgReturn: { p: false, e: false }, // Тлен: урон существу — «Возврат 1» своему
                        emptyHand: { p: false, e: false } }, // Время: рука пуста — добор 2
                    // «Временная петля» (tim229): сторона получает
                    // дополнительный ход — флаг тратится в момент
                    // смены хода (endTurn/панель сброса/enemyTurn)
                    extraTurn: { p: false, e: false },
                    // «Мастер порталов» (tim231): раз за ход (turnNo)
                    // сторона смотрит верхнюю карту колоды
                    portalSeen: { p: 0, e: 0 },
                    // карта, взятая с верха колоды Мастером порталов:
                    // бесплатна, пока в руке; не разыгранная — на верх
                    // колоды в начале хода противника (portalRefund)
                    pPortalFree: null, ePortalFree: null,
                    enemyBase: evenHp
                        || (eHeroDef ? eHeroDef.baseHp : enc.baseHp) + bossHp + wildHp,
                    enemyBaseMax: evenHp
                        || (eHeroDef ? eHeroDef.baseHp : enc.baseHp) + bossHp + wildHp,
                    deck: shuffle([...pDeck]), discard: [], hand: [],
                    eDeck: shuffle([...eBase]),
                    eDeckBase: eBase,
                    eDiscard: [], eHand: [],
                    // Журнал разыгранных карт (W194 — юзер): пишет logPlay
                    // в точках розыгрышей обеих сторон; смотрит кнопка
                    // «Журнал» в HUD боя (оверлей со скролл-списком)
                    playLog: [],
                    units: [], traps: { p: [], e: [] }, firewalls: [],
                    // «Сдвиг» (стихия Время): отложенные призывы стороны —
                    // { side, cardId, col, row, left, token, node }
                    delayed: { p: [], e: [] },
                    selected: null, spellTarget: false, result: null,
                    discarding: false, picking: false, brewCasts: 0,
                    // «Торговец» (hon183): очередь панелей сброса после его
                    // добора в начале хода игрока (несколько Торговцев —
                    // несколько сбросов подряд)
                    pendingDiscard: 0, discardMode: "overflow",
                    // последнее разыгранное заклинание каждой стороны («Горящие
                    // руны»); journeySummon — карта призыва из «Глубокого
                    // путешествия», resurrectSummon — карта призыва, выбранная
                    // в панели «Воскрешения» из своего сброса: обе ждут
                    // бесплатной постановки на клетку; scorch — «Сожжение»
                    // (Варка зелий): id карт в руке стороны, которые после
                    // розыгрыша удаляются из боя, а не в сброс
                    lastSpell: { p: null, e: null }, journeySummon: null,
                    resurrectSummon: null,
                    // «Обряд перемен» (tim307): клетка возвращённого существа
                    // и стадия эффекта { col, row, opened } — панели сброса/
                    // призыва откроются после ухода карты заклинания
                    ritual: null,
                    scorch: { p: new Set(), e: new Set() },
                    // W327 «Поджигатель» (секретный герой Силы): журнал карт,
                    // СОЖЖЁННЫХ за этот бой (id в порядке сожжения; сброс
                    // панелью/эффектом сюда не пишется). Читает способность
                    // burnReturn — в начале хода одна случайная запись
                    // возвращается в колоду (arenaUpkeep.heroBurnReturn),
                    // пишет noteBurned из всех точек «Сожжения» (arenaCards).
                    // Обычный массив: снапшот боя (arenaSave) и зеркало
                    // Арены (arenaWatch.swap) его переживают
                    burnedCards: { p: [], e: [] },
                    // «Ковка оружия» (tim208): активна до конца текущего хода
                    // стороны — существа, появившиеся ПОСЛЕ розыгрыша, тоже
                    // получают +3 к урону ({ turn, amt }; см. addUnit)
                    forge: { p: null, e: null },
                    // «Конвейер» (tim225): сколько карт с руки разыграла
                    // сторона в этот ход (effCost даёт скидку Конвейерам)
                    convey: { p: { turn: 0, n: 0 }, e: { turn: 0, n: 0 } },
                    // «Искусственный маг» (chaosPlay, W221 — баг юзера):
                    // первая карта ИГРОКА за ход отменяется (энергия
                    // тратится), взамен бесплатно играется другая случайная
                    // карта руки; freePlayP — id карты, которая играется
                    // БЕСПЛАТНО (оплата в onCellTap/castSpell пропускается)
                    chaosUsedP: false, freePlayP: null,
                    // W391 «Обращение потока» (grw350): скопированная на бой
                    // способность героя противника — id героя-донора по
                    // стороне (null — нет; переживает снапшот и зеркало)
                    heroCopy: { p: null, e: null },
                    // «Абсолютная защита» (hw267, W78): флаг «урон в ЭТОТ
                    // ход больше не наносится» — ловушка изымается при
                    // первом уроне в ход противника, дальше ход глухой
                    // (сброс — в начале каждого хода)
                    dmgHalt: { p: false, e: false },
                    // «Медитация» (hw268, W78): отложенная энергия —
                    // «в начале следующего хода получите 3⚡» (начисление
                    // в начале upkeep, как у «Грибницы»)
                    nextTurnEnergy: { p: 0, e: 0 },
                    // «Бешеные шестерни» (wtGears, W79) и «Некро-стражи»
                    // (necGuards, W82): существа, пришедшие на поле боя
                    // СТОРОНЫ за текущий ход (обоим важно ВТОРОЕ; сброс — в
                    // начале каждого хода)
                    turnSummons: { p: 0, e: 0 },
                    // «Сделка с бездной» (dec329, W297): теряла ли сторона
                    // жизни в ЭТОТ ход — от этого скидка на плату (сброс —
                    // в начале каждого хода, ставят damageBase/loseLife)
                    lifeLost: { p: false, e: false },
                };
                // W256: состояние боя Арены (кресла, промотка — arenaWatch.js)
                B.watch = W ? watchState(W, pDeck) : null;
                if (M) B.net = M.state(pDeck); // W446: бой по сети. В прочих боях поля
                    // нет вовсе: из состояния боя «мозг» ИИ выводит свои расклады
                G.battle = B;
                if (!save) {
                    // ── стартовые эффекты боя (W140): при восстановлении из
                    // снапшота НЕ повторяются — энергия/руки/флаги боя
                    // приходят из снапшота ──
                    // «Карта сокровищ»: соперник по драфту начинает бой с 3
                    // энергии вместо стандартной 1 (просил юзер)
                    if (encId === "draft") B.eEnergy = 3;
                    // Стандартный старт обеих сторон (просил юзер): 1 энергия
                    // (выше) и 4 карты в руке; геройские доборы (startDraw*,
                    // heroStartDraw ниже) всегда ЛЯГУТ СВЕРХУ этих четырёх
                    drawCards(4);
                    drawEnemy(4); // у врага раньше было 0 карт — добор только на его ходу
                    // Общее правило юзера: ходящий вторым получает +2 карты и
                    // +1⚡ на первом ходу — компенсация первого хода соперника
                    // (энергия — с W167). Пока в игре второй ходит всегда враг —
                    // правило усиливает компьютерных игроков. В драфте у врага
                    // уже 3⚡ — энергию там не добавляем (W167). W436: Шлем
                    // древних богов — у противника на карту меньше
                    drawEnemy(2 - eqB("foeHand"));
                    if (encId !== "draft") B.eEnergy += 1;
                    // «Контроль природы» (firstTurnEnergyDown, просил юзер): на
                    // первый ход в бою противник героя получает на 1 энергию
                    // МЕНЬШЕ — минус 1 от его итоговой стартовой энергии (W214,
                    // юзер: «уменьшает, а не обнуляет»: враг 2 → 1, игрок
                    // 1 → 0, драфт 3 → 2). Лог W124 — герою-владельцу
                    if (eHeroDef && eHeroDef.ability === "firstTurnEnergyDown") {
                        B.energy = Math.max(0, B.energy - 1);
                        heroAbilUse("e", "firstTurnEnergyDown");
                    }
                    if (heroDef.ability === "firstTurnEnergyDown") {
                        B.eEnergy = Math.max(0, B.eEnergy - 1);
                        heroAbilUse("p", "firstTurnEnergyDown");
                    }
                }
                moves.length = 0; floats.length = 0; punches.length = 0; // хвосты прошлого боя
                arrivals.length = 0; shots.length = 0; // порталы появления и стрелы (W59)
                fxClear(); // эффекты прошлого боя жили в уничтоженном root
                A.turnDim = 0; // W353: своя часть HUD снова яркая
                A.shakeT = 0; A.shakeDur = 0.28; A.shakeAmp = 0;
                if (A.hlClear) A.hlClear(); // W353: снять подсветку прошлого боя
                overlay = null;
                drag = null;
                dragFx = null; // прошлого боя Graphics уничтожен вместе с root
                discardPanel = null;
                runesPanel = null; runesTop = [];
                deckPickPanel = null; deckPickTop = [];
                deckPickSide = "p"; deckPickFilter = null;
                deckPickTitle = null; deckPickHint = null;
                deckPickOnPick = null; deckPickOnSkip = null;
                journeyPanel = null; journeyTop = [];
                brewPanel = null; brewPile = null;
                raisePanel = null;
                torturePanel = null;
                captivatePanel = null;
                resurrectPanel = null;
                ritualPanel = null;
                ritualCell = null;
                ritualChoices = [];
                unitCard = null;
                sfx("rocket"); // начало боя

                buildArenaRoot();
                if (save) {
                    // ── W140: восстановление незавершённого боя ──
                    // тихая сборка жетонов/ловушек/значков по снапшоту и
                    // доигрывание полухода (стартовые эффекты ниже пропущены)
                    A.applyBattleSnapshot(save);
                    A.brainWarm();
                    return;
                }
                heroStartDraw("p"); // способность героя: добор в начале боя
                heroStartDraw("e");
                // «Поиск ответов» (answers, 6-й этаж данжа Времени, просил
                // юзер): в начале игры добрать 3 карты и после этого
                // сбросить 3 карты с руки (авто — случайные)
                for (const sd of ["p", "e"]) {
                    const hd = sd === "p" ? heroDef : eHeroDef;
                    if (hd && hd.ability === "openTutor" && hd.abilityVal) {
                        heroAbilUse(sd, "openTutor"); // W124
                        const n = hd.abilityVal;
                        if (sd === "p") drawCards(n); else drawEnemy(n);
                        const hand = sd === "p" ? B.hand : B.eHand;
                        for (let k = 0; k < n && hand.length; k++) {
                            const i = (Math.random() * hand.length) | 0;
                            const id = hand.splice(i, 1)[0];
                            (sd === "p" ? B.discard : B.eDiscard).push(id);
                            noteDiscard(1, sd, [id]);
                        }
                        A.recalcAuras(); // «Каток»: сброс уже влияет на урон
                    }
                    // «Сгусток магии» (tutorPick, W78 — спека юзера, поправка:
                    // НЕ случайный добор openTutor): в начале боя сторона
                    // НАХОДИТ в колоде n ЛЮБЫХ карт (выбор владельца — для ИИ
                    // самые ценные: стоимость + редкость) и берёт их в руку,
                    // после этого сбрасывает n ХУДШИХ карт с руки — «найдите
                    // ценные, избавьтесь от мусора», а не «добор и лотерея»
                    if (hd && hd.ability === "tutorPick" && hd.abilityVal) {
                        heroAbilUse(sd, "tutorPick"); // W124
                        const n = hd.abilityVal;
                        const deck = sd === "p" ? B.deck : B.eDeck;
                        const hand = sd === "p" ? B.hand : B.eHand;
                        const score = (id) => {
                            const d = CARDS[id];
                            // W144: вес эпика при поиске — ключ panelTutorEpicK
                            // (был литерал 3; редкость rare осталась +1)
                            return (d.cost || 0)
                                + (d.rarity === "epic" ? AI_W.panelTutorEpicK
                                    : d.rarity === "rare" ? 1 : 0);
                        };
                        // «найти» — n лучших из ВСЕЙ колоды, карты РАЗНЫЕ
                        // (комплект сильнейших, а не 2 копии одной; индексы
                        // изымаем с конца, чтобы не плыли)
                        const uniq = [], seenIds = new Set();
                        deck.forEach((id, i) => {
                            if (!seenIds.has(id)) {
                                seenIds.add(id);
                                uniq.push({ id, i, s: score(id) });
                            }
                        });
                        const picks = uniq.sort((a, b) => b.s - a.s).slice(0, n);
                        picks.sort((a, b) => b.i - a.i)
                            .forEach((p) => deck.splice(p.i, 1));
                        for (const p of picks) hand.push(p.id);
                        if (picks.length) {
                            sfx("chpoc");
                            floatText(960, sd === "p" ? 840 : 240,
                                "⧉ " + picks.map((p) =>
                                    GAME_LOC.t(`card.${p.id}.name`)).join(", "),
                                0xffd98c);
                        }
                        // «сбросьте n карт с руки» — худшие (при равенстве
                        // случайно); найденные (дорогие) не потеряются
                        const worst = hand.map((id, i) => ({ id, i, s: score(id) }))
                            .sort((a, b) => a.s - b.s || Math.random() - 0.5)
                            .slice(0, Math.min(n, hand.length));
                        worst.sort((a, b) => b.i - a.i)
                            .forEach((w) => hand.splice(w.i, 1));
                        if (worst.length) {
                            for (const w of worst)
                                (sd === "p" ? B.discard : B.eDiscard).push(w.id);
                            noteDiscard(worst.length, sd, worst.map((w) => w.id));
                        }
                    }
                }
                // «Великая битва» (honGreatBattle): способность героя хотя бы
                // у одной из сторон — в начале боя призываются ОБА
                // (случайное существо из колоды, без энергии)
                if (heroDef.ability === "greatBattle"
                    || (eHeroDef && eHeroDef.ability === "greatBattle")) {
                    heroAbilUse("p", "greatBattle"); // W124
                    heroAbilUse("e", "greatBattle"); // W124
                    greatBattleSummon("p");
                    greatBattleSummon("e");
                }
                // «Стройка» (timBuild): в начале боя сторона разыгрывает
                // случайную постройку С РУКИ бесплатно (просил юзер)
                if (eHeroDef && eHeroDef.ability === "startBuildingPlay") { heroAbilUse("e", "startBuildingPlay"); startBuildingPlay("e"); } // W124
                if (heroDef && heroDef.ability === "startBuildingPlay") { heroAbilUse("p", "startBuildingPlay"); startBuildingPlay("p"); } // W124
                // «Живые кости» (startPlaySkeleton, правка юзера): в начале боя
                // разыгрывает случайного Скелета из колоды на случайную клетку
                // поля боя без траты энергии
                if (eHeroDef && eHeroDef.ability === "startPlaySkeleton") startPlaySkeleton("e");
                if (heroDef && heroDef.ability === "startPlaySkeleton") startPlaySkeleton("p");
                // «Лесные звери» (startPlayAnimal, правка юзера): в начале боя
                // разыгрывает случайную карту Животного из колоды на случайную
                // клетку поля боя без траты энергии
                if (eHeroDef && eHeroDef.ability === "startPlayAnimal") startPlayAnimal("e");
                if (heroDef && heroDef.ability === "startPlayAnimal") startPlayAnimal("p");
                // «Буйная растительность» (startPlayPlant, W381 — правка юзера):
                // в начале боя разыгрывает случайную карту Растения из колоды
                // на случайную клетку поля боя без траты энергии
                if (eHeroDef && eHeroDef.ability === "startPlayPlant") startPlayPlant("e");
                if (heroDef && heroDef.ability === "startPlayPlant") startPlayPlant("p");
                // «Банда гоблинов» (startPlayGoblin, W369 — правка юзера):
                // в начале боя разыгрывает случайную карту Гоблина из колоды
                // на случайную клетку поля боя без траты энергии
                if (eHeroDef && eHeroDef.ability === "startPlayGoblin") startPlayGoblin("e");
                if (heroDef && heroDef.ability === "startPlayGoblin") startPlayGoblin("p");
                // «Бой во времени» (startPlayDelayed, W352 — правка юзера):
                // в начале боя разыгрывает случайный призыв со «Сдвигом» из
                // колоды в случайную клетку поля боя без траты энергии
                if (eHeroDef && eHeroDef.ability === "startPlayDelayed") startPlayDelayed("e");
                if (heroDef && heroDef.ability === "startPlayDelayed") startPlayDelayed("p");
                // «Засада гоблинов» (startPlayTraps, W307 — правка юзера):
                // в начале боя разыгрывает 3 случайные ловушки из колоды на
                // случайные клетки поля боя без траты энергии
                if (eHeroDef && eHeroDef.ability === "startPlayTraps") startPlayTraps("e");
                if (heroDef && heroDef.ability === "startPlayTraps") startPlayTraps("p");
                // W264 (юзер): Медальон — в начале боя добор карт из колоды
                // (древних — 1, древних богов — 2), затем ОБЯЗАТЕЛЬНО замешать
                // любую карту с руки обратно в колоду (панель «medal»
                // открывается после заставки)
                const medal = eqB("medal");
                if (medal > 0) {
                    drawCards(medal);
                    B.medalPick = eqB("medalBack");
                }
                layoutHand();
                refreshHud();
                A.brainWarm(); // W349: поток «мозга» ИИ готов к первому ходу врага
                // W93 (юзер): файтинговая заставка «VS» перед боем — баннер
                // «ваш ход» стартует, когда звезда-диафрагма откроет поле.
                // W256: бой Арены — после заставки поединок ведут оба ИИ;
                // скрытые бои этапа (не фаворита) — сразу, под шторкой
                if (W) watchEnter(heroDef, eHeroDef, eBase);
                else if (M) A.netStart(); // W446
                else startVsIntro(heroDef, eHeroDef, eBase, () => {
                    banner(t("arena.yourTurn"));
                    if (B.costBanPick) openCostBanPanel();
                    else A.medalOpen(); // W264: выбор карты Медальона — после заставки
                });
            };

            // F5/закрытие страницы (W140): снапшот в сейв — бой переживёт
            // перезапуск (snapshotBattle сам пишет забег через G.saveRun)
            A.__snapOnUnload = function () { A.snapshotBattle(); };

            A.exit = function exit() {
                if (A.paceReset) A.paceReset(); // W381: тики брошенного боя
                if (B) B.stopped = true;
                // снапшот ДО teardown (W140): незавершённый бой пишется в
                // сейв; завершённый — snapshotBattle гасит хвост, чтобы
                // «Продолжить» не возвращало в оконченный бой. Загрузка
                // слота из боя (W228) бой бросает: снапшот старого боя лёг
                // бы поверх загруженного забега (api.dropBattle)
                if (A.__dropSnap) A.__dropSnap = false;
                else A.snapshotBattle();
                window.removeEventListener("beforeunload", A.__snapOnUnload);
                window.removeEventListener("pointerup", endCardDrag); // хвост незавершённого drag
                window.removeEventListener("pointermove", sliderMove); // хвост шкалы
                window.removeEventListener("pointerup", sliderUp);
                sliderHeld = false;
                sliderVis = null;
                sliderGlide = null;
                drag = null;
                closeDiscardPanel();
                closeRunesPanel();
                // W235: панель «верхние N» — узел умрёт с root, карты уже
                // возвращены снапшотом/Escape; ссылки просто снимаем
                deckPickPanel = null; deckPickTop = [];
                deckPickSide = "p"; deckPickFilter = null;
                deckPickTitle = null; deckPickHint = null;
                deckPickOnPick = null; deckPickOnSkip = null;
                closeStumpPanel();
                closeCostBanPanel(); // W347: узел умрёт с root, флаг выбора цел
                closeJourneyPanel(); // узел умрёт вместе с root — снимаем ссылки
                ogrePanel = null; // «Огр-людоед»: узел умер вместе с root
                ogreChoices.length = 0;
                ogreSource = null;
                monolithPanel = null; // панель монолита умерла с root; очередь неактуальна
                monolithQueue.length = 0;
                monolithCost = null;
                hideEnemyCard(); // узел умер бы вместе с root — снимаем ссылку
                unitCard = null; // узел подсказки умер вместе с root
                trapCard = null; // подсказка ловушки тоже
                handTweens.length = 0; // узлы руки умерли с root
                handFlights.length = 0; // полёты карт тоже
                fxClear(); // снять ссылки на Graphics до уничтожения root
                if (A.hlClear) A.hlClear(); // W353: подсветка существ
                A.turnDim = 0;
                A.shakeT = 0; A.shakeAmp = 0;
                if (root) { root.destroy({ children: true }); root = null; }
                overlay = null;
                ovZoom = null; // узел умер вместе с root — снимаем ссылку
                ovCards = [];
                dragFx = null; // Graphics умер вместе с root — не держим мёртвую ссылку
                G.battle = null;
                if (B && B.net) A.netClose(); // W446: снять подмены боя по сети
                if (A.botClose) A.botClose(); // W448: и боя с ботом
                A.viewFlip = false; // W256: зеркальный вид — только в бою Арены
            };

            A.update = function update(ticker) {
                if (!root || !B) return;
                if (B.net) { A.netUpdate(ticker); return; } // W446: свои часы и ввод
                // W256: бой Арены — промотка (несколько виртуальных кадров
                // за кадр, сама зовёт frameStep) и кнопки зрителя
                if (B.watch) watchTick(ticker);
                if (!root || !B) return; // промотка могла закончить бой
                frameStep(ticker);
                // «Обряд перемен» (tim307): панели открываются ПОСЛЕ ухода
                // карты заклинания в сброс — страховка для бесплатных кастов
                // (руны/послушник/двойная магия), где castSpell не зовётся
                if (B.phase === "player" && B.ritual && !B.ritual.opened
                    && !B.discarding && !B.picking && !overlay && !B.stopped)
                    ritualAfterCast();
                // «Огненный бич»/«Игра в кости» (dstr291/292, W262): панель
                // скидывания и при розыгрыше эффектом (руна случайного
                // заклинания, «Скелет послушника», повтор «Горящих рун») —
                // castSpell там не зовётся, B.dropPending ждёт здесь
                if (B.phase === "player" && B.dropPending && !B.discarding
                    && !B.picking && !overlay && !B.stopped && !B.watch) {
                    const pending = B.dropPending;
                    B.dropPending = null;
                    buildDropPanel(pending);
                }
                updateInput();
            };
            // W358: лёгкая тряска экрана (урон по базе игрока)
            A.shakeT = 0; A.shakeDur = 0.28; A.shakeAmp = 0;
            // side — чья база ударена: трясётся экран её владельца (в бою по
            // сети своя база бывает и у стороны «e»)
            A.screenShake = function screenShake(amp = 6, dur = 0.28, side = "p") {
                if (!root || !root.position || !B || B.watch || !lowSide(side)) return;
                if (!ctx.app || !ctx.app.screen
                    || !(ctx.app.screen.width > 0)) return;
                const cur = A.shakeT > 0 ? A.shakeAmp * (A.shakeT / A.shakeDur) : 0;
                A.shakeDur = dur;
                A.shakeAmp = Math.max(cur, amp);
                A.shakeT = dur;
            };
            // ── W417 (юзер): показ — по прилёту ─────────────────────────────
            // Последствия перемещения считаются сразу (afterMoved), а жетон
            // ещё в пути. Поэтому их показ — подписи, цифры, эффекты, звуки,
            // гибель и следующий перелёт («Краевой камень», «Тракт»…) — ждёт
            // в m.then перелёта существа и играет, когда оно долетело.
            // Правил это не касается: ни порядка, ни случайностей.
            A.movingUnit = null; // чьё перемещение сейчас разбирается
            // перелёт существа; просчёт, тест-хуки и промотка не ждут
            A.flying = (u) => (A.paceOff || turbo() ? undefined
                : moves.find((m) => m.u === u));
            // fn — последствия перемещения u; вложенное ждёт вместе с внешним
            A.showOnLanding = function showOnLanding(u, fn) {
                const prev = A.movingUnit;
                if (!prev || !flying(prev)) A.movingUnit = u;
                try { return fn(); } finally { A.movingUnit = prev; }
            };
            // часть самого перелёта, а не его итог
            const along = (k, a) => k === "glide" || k === "setWalk"
                || (k === "sfx" && a[0] === "step");
            for (const k of ["floatText", "fxEvent", "sfx", "punch", "fadeOut",
                "hpShow", "glide", "setWalk", "flyArrow", "screenShake"]) {
                const show = A[k];
                A[k] = function (...a) {
                    // портал не ждёт: по нему идёт отсчёт явления (addUnit)
                    const m = A.movingUnit && a[0] !== "portal" && flying(A.movingUnit);
                    if (!m || (!m.then && along(k, a)
                        && !(k === "glide" && a[0] === m.u))) return show(...a);
                    (m.then = m.then || []).push([k, show, a]);
                };
            }
            // долетел: сыграть ждавшее — до следующего перелёта существа, а
            // остаток отдать ему. Узла может уже не быть (бой снёс жетон)
            A.playLanding = function playLanding(m) {
                const q = m.then || [];
                let next = null;
                while (q.length) {
                    const [k, show, a] = q[0];
                    if (next && !along(k, a)) { next.then = q; return; }
                    q.shift();
                    if (a[0] && a[0].node && a[0].node.destroyed) continue;
                    // последняя цифра — живая: пока летел, могли полечить
                    if (k === "hpShow" && !q.some((e) => e[0] === k && e[2][0] === a[0]))
                        a[1] = Math.max(0, a[0].hp);
                    show(...a);
                    if (k === "glide" && a[0] === m.u) next = moves.find((v) => v.u === m.u);
                }
            };
            // Появления за порталом (W59, юзер): юнит скрыт, пока на клетке
            // играет портал; на нуле — показать и вырастить (прежний punch
            // призыва). Юнит мог погибнуть, не явившись — тогда просто пропуск.
            // Отсчёт — часть хода боя (ждут a.after), поэтому отдельно от
            // кадра: в бою по сети его ведут часы матча (arenaNet.js)
            A.arrivalsTick = function arrivalsTick(dt) {
                for (let i = arrivals.length - 1; i >= 0; i--) {
                    const a = arrivals[i];
                    if (a.node.destroyed) { arrivals.splice(i, 1); continue; }
                    a.life -= dt;
                    if (a.life > 0) continue;
                    arrivals.splice(i, 1);
                    if (a.fx && a.fx.stop) { // портал гасится появлением
                        try { a.fx.stop(); } catch (e) {}
                    }
                    if (!B.units.includes(a.u)) continue;
                    a.node.visible = true;
                    punches.push({ node: a.node,
                        life: 0.3 / animK(), total: 0.3 / animK() });
                    // «после призыва» (W66, юзер): рывок «Скорости» и его
                    // удар разрешаются, когда существо ЯВИЛОСЬ из портала —
                    // иначе удар и цифра урона выскакивали раньше существа
                    if (a.after && a.after.length) {
                        const fns = a.after;
                        a.after = null;
                        for (const fn of fns) fn();
                    }
                }
            };
            // W444: движок округляет края каждого спрайта до точек экрана сам
            // по себе — кадр дробного размера (134,4) на ходу прыгал 134↔135,
            // рисунок «кипел», а цифры дрожали относительно тела. Поэтому идущий
            // узел и размер тела держим в целых точках; pxGrid — точек экрана в
            // единице сцены
            A.pxGrid = () => ctx.ui.scale.x * ctx.app.renderer.resolution;
            // место идущего узла; ahead — секунд сверх отсчёта (бой по сети:
            // остаток кадра между тактами часов)
            A.moveDraw = function moveDraw(m, ahead = 0) {
                const K = A.pxGrid();
                const k = 1 - Math.max(0, (m.life - ahead) / m.total);
                m.node.x = Math.round((m.fx + (m.tx - m.fx) * k) * K) / K;
                m.node.y = Math.round((m.fy + (m.ty - m.fy) * k) * K) / K;
            };
            // Перелёты жетонов: прилёта ждёт марш (flying) и показ (m.then)
            A.movesTick = function movesTick(dt) {
                for (let i = moves.length - 1; i >= 0; i--) {
                    const m = moves[i];
                    if (m.node.destroyed) { moves.splice(i, 1); playLanding(m); continue; }
                    if (m.wait > 0) { m.wait -= dt; continue; } // ещё стоит (glide)
                    m.life -= dt;
                    moveDraw(m);
                    if (m.life <= 0) {
                        m.node.position.set(m.tx, m.ty);
                        moves.splice(i, 1);
                        if (!moves.some((mm) => mm.u === m.u)) setWalk(m.u, false);
                        playLanding(m); // W417: показ, ждавший прилёта
                    }
                }
            };
            // Кадр анимаций боя: эффекты, заставка, надписи, тряска, порталы,
            // стрелы, глиссады, полёты карт, кадры спрайтов, баннер. W256:
            // отдельно от ввода — промотка боя Арены зовёт её сама
            A.frameStep = function frameStep(ticker) {
                const dt = ticker.deltaMS / 1000;
                fxTick(dt); // процедурные эффекты боя (искры, кольца, дым)
                vsTick(dt); // заставка «VS» (W93): слайд карт, удар, star-iris
                turnDimTick(dt); // W353: затемнение своей части UI в ход врага
                refreshSliderMode(); // W358: шкала снова активна после любой панели
                hlTick(dt); // W353: подсветка атакующего/идущего существа
                // W358: лёгкая тряска экрана при уроне по базе игрока
                if (A.shakeT > 0) {
                    A.shakeT = Math.max(0, A.shakeT - dt);
                    const q = A.shakeDur > 0 ? A.shakeT / A.shakeDur : 0;
                    if (q > 0 && root && root.position) {
                        const tt = A.shakeDur - A.shakeT;
                        root.position.set(
                            Math.sin(tt * 92) * A.shakeAmp * q,
                            Math.cos(tt * 71) * A.shakeAmp * 0.55 * q);
                    } else if (root && root.position) {
                        root.position.set(0, 0);
                        A.shakeAmp = 0;
                    }
                }
                // доскок бегунка шкалы к засечке (после отпускания мыши)
                if (sliderGlide) {
                    if (performance.now() - sliderGlide.t0 >= SLIDER_GLIDE_MS) sliderGlide = null;
                    refreshSlider();
                }
                // ховер-зум карты оверлея: 0.75 ↔ 1 (плавно, как в «Колоде»)
                if (ovZoom) {
                    const z = ovZoom;
                    z.cur += (z.tgt - z.cur) * Math.min(1, dt * 14);
                    if (Math.abs(z.tgt - z.cur) < 0.01) {
                        z.cur = z.tgt;
                        if (z.tgt === 0.75) {
                            if (z.base && !z.base.destroyed) z.base.alpha = z.baseAlpha;
                            if (z.box && !z.box.destroyed)
                                z.box.destroy({ children: true }); // окошко способностей
                            z.node.destroy({ children: true });
                            ovZoom = null;
                        }
                    }
                    if (ovZoom) z.node.scale.set(z.cur);
                }
                for (let i = floats.length - 1; i >= 0; i--) {
                    const f = floats[i];
                    if (f.node.destroyed) { floats.splice(i, 1); continue; } // узел снесён вне анимации
                    f.life -= dt;
                    f.node.y -= 36 * f.k * dt; // путь тот же — дольше и медленнее
                    // полностью видна, затухает только в последние 0.5с
                    // (поправка юзера; life в тех же единицах, что dt)
                    f.node.alpha = Math.max(0, Math.min(1, f.life / 0.5));
                    if (f.life <= 0) { f.node.destroy(); floats.splice(i, 1); }
                }
                for (let i = punches.length - 1; i >= 0; i--) {
                    const p = punches[i];
                    if (p.node.destroyed) { punches.splice(i, 1); continue; } // узел снесён вне анимации (wipe в тестах)
                    p.life -= dt;
                    const k = Math.max(0, p.life / p.total);
                    if (p.dying) {
                        p.node.scale.set(k * 1.1);
                        p.node.alpha = k;
                        p.node.rotation = (1 - k) * 0.6;
                    } else {
                        p.node.scale.set(1 + Math.sin(k * Math.PI) * 0.22);
                    }
                    if (p.life <= 0) {
                        // destroy в этой сборке Pixi не отцепляет узел от родителя —
                        // трупы оставались в unitsLayer и копились за бой
                        if (p.dying) {
                            if (p.node.parent) p.node.parent.removeChild(p.node);
                            p.node.destroy({ children: true });
                        } else p.node.scale.set(1);
                        punches.splice(i, 1);
                    }
                }
                arrivalsTick(dt); // появления за порталом
                // Полёт стрел «Выстрела» (W59, юзер): спрайт тащится от
                // стрелка к цели; на прибытии loop-анимация гасится
                // handle.stop() — спрайт доигрывает затухание и умирает сам
                for (let i = shots.length - 1; i >= 0; i--) {
                    const s = shots[i];
                    if (!s.sprite || s.sprite.destroyed) { shots.splice(i, 1); continue; }
                    s.life -= dt;
                    const k = Math.max(0, Math.min(1, 1 - s.life / s.total));
                    s.sprite.x = s.fx + (s.tx - s.fx) * k;
                    s.sprite.y = s.fy + (s.ty - s.fy) * k;
                    if (s.life <= 0) {
                        shots.splice(i, 1);
                        if (s.handle) { try { s.handle.stop(); } catch (e) {} }
                    }
                }
                movesTick(dt); // перелёты жетонов
                const K = pxGrid(); // W444: размер тела — в целых точках экрана
                handFxTick(dt); // анимации руки: добор из колоды, уход в сброс
                syncFxMarks(); // W348: значки эффектов по полям юнитов, раскладка меток
                // кадры спрайтов тикаем сами (autoUpdate=false; update ждёт ТИКЕР,
                // не число — иначе кадр NaN и спрайт замирает). Скорость походки
                // каждый кадр — ползунок «Анимации» действует и на живые юниты.
                for (const u of B.units) {
                    const body = u.node.getChildByName("body");
                    if (!body) continue;
                    const sheet = sheetOf(u);
                    body.animationSpeed = ((sheet && sheet.animationSpeed) || 0.2) * animK();
                    if (body.userData_K !== K) { // новое существо или другое окно
                        body.userData_K = K;
                        const w = body.texture.width;
                        body.scale.set(Math.round(w * SPRITE_SCALE * ((sheet && sheet.scale) || 1) * K) / (w * K));
                    }
                    if (body.playing) body.update(ticker);
                }
                if (bannerT > 0) {
                    bannerT -= dt;
                    const b = root.hud.userData.banner;
                    b.alpha = Math.min(1, bannerT / bannerFade);
                    b.scale.set(b.scale.x + (1.0 - b.scale.x) * 0.12);
                } else root.hud.userData.banner.alpha = 0;
            };
            // ввод сцены: клавиши хода, выборов и оверлеев
            A.updateInput = function updateInput() {
                // «Конец хода» с клавиши: Пробел (только в свой ход, без панелей)
                if (B.phase === "player" && !B.discarding && !overlay
                    && ctx.input.wasPressed("Space")) api.endTurn();
                if (B.picking && ctx.input.wasPressed("Escape")) {
                    if (costBanPanel) return; // W347: выбор числа обязателен
                    if (deckPickPanel) closeDeckPickPanel(true); // W235: остаток — в колоду
                    else if (journeyPanel) finishJourney(null); // «Глубокое путешествие» — без призыва
                    else if (stumpPanel) closeStumpPanel(); // «Пень обряда» — оставить как было
                    else if (brewPanel) closeBrewPanel(); // «Варка зелий» — без выбора
                    else if (raisePanel) closeRaisePanel(); // «Поднятие мёртвых» — без выбора
                    else if (torturePanel) closeTorturePanel(); // «Пытка разума» — без выбора
                    else if (captivatePanel) closeCaptivatePanel(); // «Плен» — без удаления
                    else if (resurrectPanel) closeResurrectPanel(); // «Воскрешение» — без выбора
                    else if (ritualPanel) closeRitualPanel(); // «Обряд перемен» — без выбора
                    else if (ogrePanel) ogreEscape(); // «Огр-людоед» — гибнет сам Огр
                    else if (seekPanel) finishSeek(); // «Поиск знаний» — взять, что выбрано
                    else if (grimPanel) closeGrimPanel(); // «Гримуар инея» — выбор сделан, просто закрыть
                    else closeRunesPanel(); // «Поиск рун» — отмена выбора
                    return;
                }
                // W253: I — снаряжение (как медальон у «Журнала»), повторно —
                // закрыть; поверх других окон и выборов не открывается
                if (B.phase !== "over" && !B.watch && ctx.input.wasPressed("KeyI")) {
                    if (overlay && overlay.name === "equip") { closeOverlay(); return; }
                    if (!overlay && !B.discarding) { if (ctx.sfx) ctx.sfx(); openOverlay("equip"); return; }
                }
                if (overlay && B.phase !== "over" && ctx.input.wasPressed("Escape")) {
                    // настройки: сначала шаг назад по их экранам (окно
                    // подтверждения → слоты → настройки), потом закрытие
                    if (!(overlay.panel && overlay.panel.back())) closeOverlay();
                    return;
                }
                if (B.phase === "player" && B.selected !== null && ctx.input.wasPressed("Escape")) {
                    deselect();
                }
            };
        }
    };
})();
