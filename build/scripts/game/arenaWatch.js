// СЦЕНА «АРЕНА»: БОЙ АРЕНЫ — ЗРИТЕЛЬ (W256, юзер: «Бои» Арены столиц).
// Турнир восьми лиговых героев (arenaCup.js): игрок ставит на фаворита
// и смотрит его бой в реальном времени, не влияя на него; «Промотать» —
// бой досчитывается быстро. Прочие бои этапа идут скрыто под шторкой
// (промотка сразу), потом — бой фаворита, итог, возврат в окно «Бои».
//
// Оба героя — ИИ. Ходящий всегда сидит в кресле «e» (зеркало рассадки —
// порт swap() лигового сима for_work/sim_fast.mjs): перед полуходом стороны
// меняются местами (поля B, ряды существ, ловушки, костры, «Сдвиги»,
// флаги героев), и полуход играет штатный enemyTurn (aiPlay.js) — тот же
// ИИ, что в бою с игроком. Экран при этом не переворачивается: A.viewFlip
// (arenaCore.js) переводит ряды клеток, места сторон и Y надписей.
// Правила боя — как в лиге: жизни баз HP (20) у обоих, ядро колоды
// героя, кап 60 полных ходов (дальше — у кого больше жизней, поровну —
// жребий). Итог боя не трогает забег (без трофеев/квестов/потерь).
// W266 (юзер): бой пишется в сейв каждый полуход (snapshotWatch,
// arenaSave.js), очередь этапа G.watch — в сейве забега: перезапуск игры
// продолжает тот же бой с начала прерванного полухода, ставку этапа не
// переставить (watchResume — продолжение без заставки).
//
// Модуль вешает на A: watchState/watchEnter/watchTick/watchFinish/
// watchBanner/watchName/watchHud и, W276, aiSeatSwap/pIsAI/aiForP (бой ИИ
// против ИИ: зеркало рассадки лигового сима, ветка ИИ за кресло «p»);
// playerTurnStart в бою Арены — пустой
// (поединок ведёт watchLoop). Установщик — ПОСЛЕ installActions.
(function () {
    globalThis.GAME_ARENA.installWatch = function installWatch(A) {
        with (A) {
            const MAX_HALF = 120; // кап: 60 полных ходов, как в лиге (W293)
            const TURBO_DT = 100; // мс виртуального кадра промотки
            const TURBO_TICK = { deltaMS: TURBO_DT, deltaTime: TURBO_DT * 0.06,
                elapsedMS: TURBO_DT };
            const BUDGET_MS = 12; // реального времени промотки за кадр
            // шторка скрытых боёв и промотки — в ui-слое ВНЕ root: живёт
            // между боями этапа (exit/enter арены пересобирают root)
            let curtain = null, pumping = false;

            A.watchName = (h) => globalThis.GAME_UI.heroTitle(h);
            // состояние боя Арены: кресла (кто сейчас «p»/«e»), нижний и
            // верхний герой экрана, счётчик полуходов, промотка; колода
            // нижнего — эталон для зеркала. Флаг первого призыва героя
            // в «e» — в самом бою (B.eFirstSummon, W276: общий с лиговым
            // симом)
            A.watchState = function watchState(W, pDeck) {
                return { a: W.a, b: W.b, seats: { p: W.p, e: W.e },
                    low: W.a, top: W.b,
                    half: 0, show: !!W.show, turbo: !W.show, running: false,
                    pDeckBase: pDeck.slice(), holdOther: null, why: null };
            };
            // баннер полухода: имя ходящего (он всегда в «e»)
            A.watchBanner = () => t("cup.turn", { name: watchName(B.watch.seats.e) });

            // ── шторка ──────────────────────────────────────────────────
            function curtainShow(text) {
                if (!curtain || curtain.destroyed) {
                    curtain = new PIXI.Container();
                    curtain.eventMode = "static"; // клики под шторку не идут
                    const dim = new PIXI.Graphics();
                    dim.rect(-3000, -2000, 7920, 5080);
                    dim.fill({ color: 0x0b0a10, alpha: 0.94 });
                    curtain.addChild(dim);
                    const tx = T("", 54, 0xffe2a8, { stroke: { color: 0x1c1207, width: 9 } });
                    tx.anchor.set(0.5);
                    tx.position.set(960, 500);
                    curtain.addChild(tx);
                    const sub = T("", 30, 0xbfae87, { stroke: { color: 0x1c1207, width: 6 } });
                    sub.anchor.set(0.5);
                    sub.position.set(960, 580);
                    curtain.addChild(sub);
                    curtain.userData = { tx, sub };
                    ctx.ui.addChild(curtain);
                }
                ctx.ui.addChild(curtain); // поверх свежего root
                curtain.userData.tx.text = text;
                curtain.userData.sub.text = "";
                return curtain;
            }
            A.watchCurtainOff = function watchCurtainOff() {
                if (curtain && !curtain.destroyed) curtain.destroy({ children: true });
                curtain = null;
            };

            // ── вход в бой (конец enter): видимый — заставка VS, потом
            // поединок; скрытый — сразу, промоткой, под шторкой ─────────
            A.watchEnter = function watchEnter(heroDef, eHeroDef, eBase) {
                const w = B.watch;
                // W266: бой в сейв с самого начала (колоды уже перемешаны) —
                // F5 на заставке не перетасует его заново
                A.snapshotWatch();
                if (w.show) {
                    watchCurtainOff();
                    // заставка: слева — нижний герой (фаворит), справа — верхний
                    startVsIntro(HEROES[w.low], HEROES[w.top], eBase, () => watchStart());
                    return;
                }
                hiddenCurtain();
                watchStart();
            };
            // скрытый бой этапа не рисуется: шторка «Прочие бои этапа» с
            // номером боя
            function hiddenCurtain() {
                root.visible = false;
                const q = G.watch;
                const hidden = q.queue.filter((x) => !x.show).length;
                const c = curtainShow(t("cup.others"));
                c.userData.sub.text = t("cup.othersN",
                    { n: Math.min(q.i + 1, hidden), of: hidden });
            }
            // W266: бой продолжается из снимка полухода (arenaSave —
            // applyBattleSnapshot): шторка скрытого боя или промотки — как
            // была, бой фаворита вживую — сразу, без заставки VS
            A.watchResume = function watchResume() {
                const w = B.watch;
                w.running = false; // снимок снят на ходу поединка
                if (!w.show) hiddenCurtain();
                else if (w.turbo) {
                    root.visible = false;
                    curtainShow(t("cup.skipping"));
                } else watchCurtainOff();
                watchStart();
            };
            function watchStart() {
                if (!B || !B.watch || B.watch.running) return;
                B.watch.running = true;
                watchLoop(B);
            }

            // ── поединок: полуход за полуходом, ходящий — в «e» ─────────
            async function watchLoop(b) {
                const w = b.watch;
                try {
                    while (B === b && !b.stopped && b.phase !== "over") {
                        if (w.half >= MAX_HALF) { watchDecide("cap"); return; }
                        // W266 (юзер): бой — в сейв КАЖДЫЙ полуход (между
                        // полуходами; F5 вернёт начало этого полухода)
                        A.snapshotWatch();
                        watchSwap();
                        // сброс «раз за ход» стороны (playerTurnStart в бою
                        // Арены пустой): «Предвратие» снова может добрать
                        b.heroFlags.lastCard = { p: false, e: false };
                        await enemyTurn();
                        if (B !== b || b.stopped) return;
                        w.half += 1;
                        if (w.half % 2 === 0) b.turnNo += 1; // полный ход — шкала +1
                    }
                } catch (e) {
                    console.error("Бой Арены:", e);
                    if (B === b && b.phase !== "over") watchDecide("error");
                }
            }
            // playerTurnStart в бою Арены не нужен: следующий полуход
            // начинает watchLoop (хвост enemyTurn зовёт его по имени)
            const basePTS = A.playerTurnStart;
            A.playerTurnStart = async function playerTurnStart() {
                if (B && B.watch) return;
                return basePTS.apply(this, arguments);
            };

            // Зеркало рассадки (порт swap() for_work/sim_fast.mjs + кэши
            // ИИ полухода): ходящий садится в «e», экран — через viewFlip
            A.watchSwap = function watchSwap() {
                const b = B, w = b.watch;
                let x;
                const pe = (o) => { const y = o.p; o.p = o.e; o.e = y; };
                const turn = (o) => {
                    o.side = o.side === "p" ? "e" : "p";
                    o.row = GRID - 1 - o.row;
                };
                for (const u of b.units) turn(u);
                x = b.hand; b.hand = b.eHand; b.eHand = x;
                x = b.deck; b.deck = b.eDeck; b.eDeck = x;
                x = b.discard; b.discard = b.eDiscard; b.eDiscard = x;
                x = b.energy; b.energy = b.eEnergy; b.eEnergy = x;
                x = b.playerBase; b.playerBase = b.enemyBase; b.enemyBase = x;
                x = b.playerBaseMax; b.playerBaseMax = b.enemyBaseMax; b.enemyBaseMax = x;
                x = b.pPortalFree; b.pPortalFree = b.ePortalFree; b.ePortalFree = x;
                x = b.cryptTaken; b.cryptTaken = b.eCryptTaken; b.eCryptTaken = x;
                x = b.heroFirstSummon; b.heroFirstSummon = b.eFirstSummon; b.eFirstSummon = x;
                x = w.pDeckBase; w.pDeckBase = b.eDeckBase; b.eDeckBase = x;
                // B.elemDisc («Акралон») не меняем: метку ставит upkeep
                // ходящего (всегда «e»), effCost сверяет turnNo и способность
                // героя стороны; при обмене метка с общим turnNo раунда дала
                // бы скидку Акралона и в полуходе соперника
                if (b.heroAbil) pe(b.heroAbil);
                if (b.elemCounters) pe(b.elemCounters); // W284: счётчики стихий Таннара
                if (b.scorch) pe(b.scorch);
                if (b.burnedCards) pe(b.burnedCards);
                if (b.heroCopy) pe(b.heroCopy); // W391: копия способности
                if (b.lastSpell) pe(b.lastSpell);
                if (b.forge) pe(b.forge);
                if (b.convey) pe(b.convey);
                if (b.nextTurnEnergy) pe(b.nextTurnEnergy);
                if (b.portalSeen) pe(b.portalSeen);
                if (b.extraTurn) pe(b.extraTurn);
                if (b.costBans) pe(b.costBans);
                const hf = b.heroFlags;
                for (const k in hf) pe(hf[k]);
                pe(b.traps);
                for (const tr of b.traps.p) if (!tr.unit) tr.row = GRID - 1 - tr.row;
                for (const tr of b.traps.e) if (!tr.unit) tr.row = GRID - 1 - tr.row;
                for (const f of b.firewalls) turn(f);
                pe(b.delayed);
                for (const d of b.delayed.p) turn(d);
                for (const d of b.delayed.e) turn(d);
                // кэши ИИ полухода (ключ turnNo:turnSide у ходящего всегда
                // «e») — иначе второй герой читал бы расчёты первого;
                // счётчик удержаний комбо — у каждого героя свой
                if (A.paceReset) A.paceReset(); // W381: очередь тиков — с полухода
                b.__pool = null; b.__pass = null; b.__combos = null;
                b.__styleCtx = null; b.__stylePick = null; b.__dcCtx = null;
                x = b.__comboHoldAge; b.__comboHoldAge = w.holdOther; w.holdOther = x;
                pe(w.seats);
                A.viewFlip = !A.viewFlip;
                // W408: zIndex — по видимому ряду (vRow); после зеркала
                // рассадки экранные места жетонов не меняются — пересчёт
                // держит порядок согласованным с viewFlip
                for (const u of b.units)
                    if (u.node && !u.node.destroyed) u.node.zIndex = vRow(u.row);
                recalcAuras();
                redrawTraps();
                refreshHud();
            };

            // ── W275 (баг юзера): ответные касты кресла «p» — решает ИИ ────
            // Ходящий всегда в «e», поэтому у «p» в бою Арены бывают только
            // ОТВЕТНЫЕ бесплатные касты: руна/«Роща лоз» (castRandomSpell) и
            // «Послушник»/«Техноруны» (acolyteCast). Их ветка «p» — игроцкая
            // (applySpellP): «Проекция прошлого», «Поиск рун», «Кровавая
            // луна», «Обряд перемен» и т. п. открывали панели выбора, и
            // зритель мог нажать кнопку за ИИ (а несобранная панель ждала
            // клика). Здесь такой каст идёт ЗЕРКАЛОМ: стороны на миг
            // меняются местами (реагирующий герой — в «e»), каст исполняет
            // ветка ИИ — его выбор целей и панелей, его веса героя
            // (heroDefOf("e") читает кресла). Эффекты синхронны — зеркало
            // атомарно; вложенный ответ (уже в зеркале) зеркалится обратно.
            // W276 (юзер: «в лиговом симе все механики — как в игре»): то же
            // в любом бою ИИ против ИИ без B.watch — лиговый сим
            // (for_work/sim_fast.mjs) ставит A.aiSeatSwap — своё зеркало
            // рассадки (watchSwap — его порт). В игре вне боя Арены поле
            // пустое: в бою с игроком кресло «p» — живой игрок с панелями
            A.aiSeatSwap = null;
            function seatMirror(swap, fn) {
                const b = B;
                const sw = (o) => { const x = o.p; o.p = o.e; o.e = x; };
                // кэши ИИ ходящего — мимо зеркала (зеркало рассадки их гасит)
                const keep = { pool: B.__pool, pass: B.__pass, combos: B.__combos,
                    styleCtx: B.__styleCtx, stylePick: B.__stylePick, dcCtx: B.__dcCtx };
                const ts = B.turnSide, ph = B.phase;
                const flip = () => {
                    swap();
                    // счётчики ТЕКУЩЕГО хода: зеркало рассадки их не трогает
                    // (между полуходами они сбрасываются), посреди хода — меняем
                    for (const k of ["dmgHalt", "turnSummons", "lifeLost"])
                        if (B[k]) sw(B[k]);
                };
                flip();
                // ход теперь у героя в «p», фаза — нейтральная «anim» (как у
                // ответов ИИ в марше игрока; «player» открыла бы панели «p»)
                B.turnSide = ts === "e" ? "p" : "e";
                if (B.phase !== "over") B.phase = "anim";
                try {
                    return fn();
                } finally {
                    // бой закончился внутри каста — кресла всё равно назад:
                    // итог уже снят по креслам зеркала (watchFinish/сим)
                    if (B === b) {
                        flip();
                        B.turnSide = ts;
                        if (B.phase !== "over") B.phase = ph;
                        B.__pool = keep.pool; B.__pass = keep.pass;
                        B.__combos = keep.combos; B.__styleCtx = keep.styleCtx;
                        B.__stylePick = keep.stylePick; B.__dcCtx = keep.dcCtx;
                    }
                }
            }
            // кресло «p» — ИИ: бой ИИ против ИИ (бой Арены или лиговый сим)
            A.pIsAI = () => !!(B && (B.watch || A.aiSeatSwap));
            // ветка ИИ (кресло «e») за героя в «p» — зеркалом; только при
            // pIsAI(). Для выборов «p» вне его хода, которые в бою с игроком
            // открывают панель (руна, «Послушник», «Три монолита»)
            A.aiForP = (fn) => seatMirror(B.watch ? watchSwap : A.aiSeatSwap, fn);
            // и в законченном бою (W276): эффект, доигрывающий после финиша,
            // открыл бы игроцкую панель поверх окна итога
            for (const name of ["castRandomSpell", "acolyteCast"]) {
                const base = A[name];
                A[name] = function (side, ...rest) {
                    if (side !== "p" || !pIsAI()) return base.apply(this, arguments);
                    return aiForP(() => base.call(this, "e", ...rest));
                };
            }

            // ── промотка: виртуальные кадры по TURBO_DT, пока не выйдет
            // бюджет реального кадра; между шагами — микрозадачи (продолжения
            // async-хода после delay) ───────────────────────────────────
            async function pump(b) {
                pumping = true;
                const brain = globalThis.GAME_ARENA.brainLink;
                let t0 = performance.now();
                try {
                    while (B === b && b.watch.turbo && b.phase !== "over"
                        && !b.stopped && performance.now() - t0 < BUDGET_MS) {
                        // W349: ИИ думает в своём потоке — кадры вхолостую
                        // не крутить, продолжить сразу по ответу
                        if (brain.busy) {
                            await brain.free();
                            t0 = performance.now();
                            for (let k = 0; k < 4; k++) await null;
                            continue;
                        }
                        scheduler.update(TURBO_DT);
                        if (B !== b || !root) break;
                        frameStep(TURBO_TICK);
                        for (let k = 0; k < 4; k++) await null;
                    }
                } finally { pumping = false; }
            }
            A.watchTick = function watchTick() {
                const w = B.watch;
                if (w.turbo && w.running && !pumping && B.phase !== "over") pump(B);
            };
            // «Промотать» (видимый бой): заставка — прочь, шторка, бой
            // досчитывается промоткой; итог покажет поле как есть
            A.watchSkip = function watchSkip() {
                const w = B && B.watch;
                if (!w || w.turbo || B.phase === "over") return;
                if (vsState()) vsSkip(); // заставка VS ещё идёт — поединок сразу
                w.turbo = true;
                hideEnemyCard();
                root.visible = false;
                curtainShow(t("cup.skipping"));
            };

            // ── итог ────────────────────────────────────────────────────
            // кап ходов или сбой — по жизням баз, поровну — жребий
            function watchDecide(why) {
                const w = B.watch;
                w.why = why;
                const p = B.playerBase, e = B.enemyBase;
                const pWin = p === e ? Math.random() < 0.5 : p > e;
                watchFinish(pWin);
            }
            A.watchFinish = function watchFinish(victory) {
                if (B.phase === "over") return;
                B.phase = "over";
                B.spellTarget = false;
                G.battleSave = null;
                const w = B.watch;
                const winner = victory ? w.seats.p : w.seats.e;
                const hpOf = (h) => Math.max(0, w.seats.p === h ? B.playerBase : B.enemyBase);
                const res = { a: w.a, b: w.b, w: winner, hpA: hpOf(w.a), hpB: hpOf(w.b),
                    turns: Math.ceil(w.half / 2), why: w.why || "ko" };
                globalThis.GAME_CUP.battleDone(G, res);
                // W266: итог — сразу в сейв (снимок полухода снят выше):
                // закрыл игру на окне итога — «Продолжить» не переиграет
                // последний полуход, этап подведётся при подъёме забега
                if (G.saveRun && G.live) G.saveRun();
                if (!w.show) { // скрытый бой — сразу следующий
                    scheduler.after(0.01, () => watchNext());
                    return;
                }
                w.turbo = false;
                root.visible = true;
                watchCurtainOff();
                hideEnemyCard();
                const sk = root.hud && root.hud.userData.watchSkip;
                if (sk) sk.visible = false; // бой кончен — мотать нечего
                const fav = G.watch.fav;
                const favWon = winner === fav;
                sfx(favWon ? "lvlUp" : "die");
                if (favWon) fxEvent("victory", { x: 960, y: 430 });
                refreshHud();
                const ov = new PIXI.Container();
                ov.eventMode = "static";
                const dim = new PIXI.Graphics();
                dim.rect(-3000, -2000, 7920, 5080);
                dim.fill({ color: 0x000000, alpha: 0.6 });
                ov.addChild(dim);
                const panel = new PIXI.Sprite(uiTex("panel_allert.png"));
                panel.anchor.set(0.5);
                panel.scale.set(2.025);
                panel.position.set(960, 450);
                ov.addChild(panel);
                // доска панели — y≈320…580, x≈740…1180: заголовок «Победа:» /
                // имя (2 строки) и подпись (до 2 строк)
                const head = T(t("cup.winner", { name: watchName(winner) }), 46, 0xffe9b0,
                    { stroke: { color: 0x1c1207, width: 9 }, align: "center", lineHeight: 50 });
                head.anchor.set(0.5);
                globalThis.GAME_UI.fit(head, 420, 26);
                ov.addChild(head);
                // подпись — переносом в 2 строки по ширине доски панели
                const sub = T(t(favWon ? "cup.favWon" : "cup.favLost"), 30,
                    favWon ? 0xb9f0a0 : 0xff8f6e, { stroke: { color: 0x1c1207, width: 7 },
                        wordWrap: true, wordWrapWidth: 420, align: "center", lineHeight: 36 });
                sub.anchor.set(0.5);
                globalThis.GAME_UI.fit(sub, 430, 18);
                // блок «заголовок + зазор 16 + подпись» — по центру доски (y 450)
                const top = 450 - (head.height + 16 + sub.height) / 2;
                head.position.set(960, top + head.height / 2);
                sub.position.set(960, top + head.height + 16 + sub.height / 2);
                ov.addChild(sub);
                // кнопка — под панелью (низ панели y≈614), не на ней
                const btn = globalThis.GAME_UI.button(ctx, {
                    tex: "button_menu.png", label: t("cup.next"),
                    x: 960, y: 662, scale: 1,
                    onTap: () => watchNext(),
                });
                ov.addChild(btn);
                B.resultBtn = btn;
                root.addChild(ov);
            };
            // следующий бой очереди этапа — заново по enter; очередь
            // кончилась — этап подведён, назад в город (окно «Бои»)
            A.watchNext = function watchNext() {
                const q = G.watch;
                if (!q || q.leaving) return;
                q.i += 1;
                if (q.i < q.queue.length) {
                    A.exit();
                    A.enter();
                    return;
                }
                q.leaving = true;
                globalThis.GAME_CUP.stageDone(G);
                watchCurtainOff();
                scenes.go("dungeon");
            };

            // ── HUD зрителя: без управления игрока; имена героев, этап,
            // «Промотать» на месте «Конца хода» ──────────────────────────
            A.watchHud = function watchHud(c) {
                const ud = c.userData;
                for (const k of ["endBtn", "endLabel", "belt", "beltTip", "equipBtn",
                    "gear", "pEnergyCostT", "pEnergyGainT", "targetHint"])
                    if (ud[k]) ud[k].visible = false;
                ud.slider.wrap.visible = false;
                for (const k of ["pDeckPile", "eDeckPile", "discardFace", "eDiscardFace"])
                    if (ud[k]) ud[k].eventMode = "none"; // колоды кресел меняются
                // журнал — на место шестерёнки
                ud.logBtn.position.x -= 67;
                ud.logLabel.position.x -= 67;
                const q = G.watch;
                const nameStyle = { stroke: { color: 0x1c1207, width: 7 } };
                const lowT = T(watchName(B.watch.low), 30, 0xb9d8ff, nameStyle);
                lowT.anchor.set(0, 1);
                lowT.position.set(25, 538);
                globalThis.GAME_UI.fit(lowT, 430, 16);
                lowT.eventMode = "none";
                c.addChild(lowT);
                const topT = T(watchName(B.watch.top), 30, 0xffb0a0, nameStyle);
                topT.anchor.set(0.5, 0);
                topT.position.set(962, 72);
                globalThis.GAME_UI.fit(topT, 440, 16);
                topT.eventMode = "none";
                c.addChild(topT);
                const stageT = T(t("cup.stageTitle", { stage: t("cup.stage" + q.stage),
                    elem: t("elem." + q.elem) }), 26, 0xf0c96a, nameStyle);
                stageT.anchor.set(0, 0.5);
                stageT.position.set(150, 57);
                stageT.eventMode = "none";
                c.addChild(stageT);
                const skip = globalThis.GAME_UI.button(ctx, {
                    tex: "button_menu.png", label: t("cup.skip"),
                    x: 1585, y: 930, scale: 0.9,
                    onTap: () => watchSkip(),
                });
                c.addChild(skip);
                ud.watchSkip = skip;
            };
        }
    };
})();
