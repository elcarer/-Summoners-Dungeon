// СЦЕНА «АРЕНА»: ИИ: ЗАКЛИНАНИЯ — исполнение разыгранных карт-заклинаний
// (вход + большой свитч эффектов).
// Модуль только вешает функции/состояние на общий контекст A (см. arenaCore.js);
// внутри установщика — with (A), поэтому тела видят общие имена как раньше.
(function () {
    globalThis.GAME_ARENA.installAiSpells = function installAiSpells(A) {
        with (A) {
            // Флаг spellCasting на всё разрешение заклинания: damageUnit в
            // это время не наносит урон существам с «Защитой от заклинаний»
            // (u.spellWard, просил юзер)
            // W126: ПРЕДОХРАНИТЕЛЬ ПЕТЕЙ ЭФФЕКТОВ (просил юзер). Лига W126
            // вскрыла взаимную бесконечную рекурсию: «Общие загадки» (wt273)
            // применяют эффект другого заклинания руки, НЕ расходуя карту,
            // а «Высокая мощность» (wt274) кастует заклинание из колоды ДО
            // её splice — обе половины пары остаются «в игре», и касты ходят
            // по кругу (загадки → мощность → загадки → …) до RangeError
            // (бои лиги #584/#3487). Общий сторож для ОБОИХ фуннелов каста
            // (ИИ enemyCastSpellEffect и игрока applySpellP): три вхождения
            // одного id в одной цепи легальны быть не могут (в колодах
            // максимум ×2 копий), а бесконечная петля всегда повторяет
            // какой-то id. Третий повтор — каскад разрывается спец-ошибкой
            // {loopFuse}, ВНЕШНИЙ каст её гасит и розыгрыш продолжается
            // (остаточные флаги энергии — stormAll/drainAll/highPower —
            // доначислит aiPlay/руна). Другие петли, если вскроются,
            // ловит тот же сторож. Счётчик B.__fuseCuts — для отчётов.
            A.castFuseCheck = function castFuseCheck(id) {
                const chain = A.__castChain || (A.__castChain = []);
                let n = 0;
                for (let i = 0; i < chain.length; i++)
                    if (chain[i] === id) n += 1;
                if (n >= 2) {
                    chain.length = 0;
                    if (B) B.__fuseCuts = (B.__fuseCuts || 0) + 1;
                    console.warn("W126 предохранитель: петля эффектов разорвана ("
                        + id + ")");
                    throw { loopFuse: true, id };
                }
                chain.push(id);
            };
            A.castFuseExit = function castFuseExit() {
                const chain = A.__castChain;
                if (chain && chain.length) chain.pop();
            };
            A.enemyCastSpellEffect = function enemyCastSpellEffect(def, free = false, focus = null, fromHand = false) {
                castFuseCheck(cardIdOf(def));
                const outer = A.__castChain.length === 1; // внешний каст гасит петлю
                A.spellCasting = true;
                // чей каст (вложенные повторы сохраняют внешний) — «Зомби-
                // разбойник» (decRaider): урон заклинанием вражескому существу
                // считается «нанесённым уроном» (W40)
                const prevCast = A.castSide;
                A.castSide = "e";
                // W284: источник урона заклинания ИИ — сама карта (Таннар
                // усиливает его счётчиками её стихий); вложенные касты —
                // стеком, снимается в finally вместе с castSide.
                A.dmgSrcStack.push({ side: "e", def });
                // заклинание ИЗ РУКИ рождает эффект в центре показанной
                // карты врага (просил юзер), не в центре экрана; руны и
                // повторы без показанной карты — как раньше
                const origin = fromHand && enemyCard && enemyCard.node
                    ? { x: enemyCard.node.x, y: enemyCard.node.y } : null;
                fxSpellCast(def, focus, "e", origin);
                try {
                    if (outer) {
                        try { enemyCastSpellEffectInner(def, free, focus, fromHand); }
                        catch (e) { if (!(e && e.loopFuse)) throw e; }
                    } else {
                        enemyCastSpellEffectInner(def, free, focus, fromHand);
                    }
                } finally {
                    A.castFuseExit();
                    A.spellCasting = false;
                    A.castSide = prevCast;
                    A.dmgSrcStack.pop();
                }
            };
            // Скидывание ИИ «любого количества» («Огненный бич»/
            // «Игра в кости», W95): n самых дешёвых карт руки, ИГРАЕМАЯ
            // КАРТА исключается (иначе дешёвый бич cost 0 скинул бы сам
            // себя — двойной splice в aiPlay унёс бы чужую карту).
            // Меньше n кандидатов — скинет сколько есть
            A.aiDropWorst = function aiDropWorst(side, n, selfId) {
                const hand = side === "p" ? B.hand : B.eHand;
                const discard = side === "p" ? B.discard : B.eDiscard;
                const cheap = (i) => {
                    const d = CARDS[hand[i]];
                    return (d.cost || 0) * 10
                        + (A.aiCardPower ? A.aiCardPower(d, side) : 0);
                };
                // W143: dscPickOn — сбрасываем не самые дешёвые, а самые
                // выгодные к сбросу (приёмники − цена потери; скинутый
                // гаргул / призыв при мини-портале — в плюс)
                const score = (i) => (AI_W.dscPickOn && A.aiDiscardOne)
                    ? -aiDiscardOne(side, hand[i]) : cheap(i);
                let dropped = 0;
                // W440: весь сброс одним эффектом — один триггер «Машины
                // судного дня»
                const growEff = {};
                for (let k = 0; k < n; k++) {
                    let bi = -1;
                    for (let i = 0; i < hand.length; i++) {
                        if (hand[i] === selfId) continue;
                        if (bi < 0 || score(i) < score(bi)) bi = i;
                    }
                    if (bi < 0) break; // скидывать нечего (кроме играемой)
                    const id = hand.splice(bi, 1)[0];
                    discard.push(id);
                    noteDiscard(1, side, [id], "discard", growEff);
                    dropped += 1;
                }
                return dropped; // фактическое число — урон/пары по нему
            };

            A.enemyCastSpellEffectInner = function enemyCastSpellEffectInner(def, free = false, focus = null, fromHand = false) {
                const s = def.spell;
                // W381: тики массового урона (пауза 0.2с) держат заклинание
                // «в работе» до конца своей серии — waitPace в aiPlayCard
                if (!A.paceOff) A.paceBegin();
                try {
                castTargetOff = 0;
                // Журнал боя (W194): сброс цели перед эффектами; саму цель
                // пишет aimOff ниже (единый хук всех веток одиночной цели)
                A.__aiAim = null;
                const aimOff = (u) => {
                    if (u && u.def.targetDiscount) castTargetOff = 1;
                    if (u) A.__aiAim = u; // W194: чистая регистрация, поведение не меняет
                };
                // карта, названная мозгом (aiAim[0]): id из списка id / строка
                // { id, … } из показанных карт — вида type, если он задан (W359)
                const named = (ids) => (A.aiAim && ids.includes(A.aiAim[0]) ? A.aiAim[0] : null);
                const seen = (list, type) => (A.aiAim && list.find((m) => m.id === A.aiAim[0]
                    && (!type || CARDS[m.id].type === type))) || null;
                if (s.stormAll) { // «Гроза»: вся оставшаяся энергия — удары по 2
                    // по случайным существам/постройкам игрока; энергию гасит
                    // aiPlay/руна по флагу stormAll (как у drainAll)
                    stormStrike("e", cardIdOf(def), free);
                    return;
                }
                if (s.nova) { // «Круговая атака»: своё существо, где чужих соседей
                    // больше и они опаснее своих (своих тоже задевает)
                    const own = spellTargets(B.units.filter((v) => v.side === "e"
                        && v.def.type === "unit"));
                    let best = aiNovaPick();
                    if (focus && own.includes(focus)) best = focus; // руна
                    aimOff(best);
                    if (best) { novaSplash(best); punch(best.node); sfx("chpoc"); }
                }
                if (s.wolfVolley) { // «Атака духами волков»: стрелок без своих на линии
                    let best = aiWolfPick();
                    if (focus && focus.side === "e" && focus.def.type === "unit"
                        && spellAimable(focus)) best = focus;
                    aimOff(best);
                    if (best) wolfVolley(best);
                }
                // «Двойная магия» (hw265, W77): ИИ разыгрывает до 2 случайных
                // заклинаний/ловушек своей руки бесплатно (кандидатов нет —
                // вхолостую; от полного слива энергии его бережёт гейт в
                // aiSpellPlayable)
                if (s.hwSpellPlay) {
                    doubleCastAct("e");
                    return;
                }
                // «Общие загадки» (wt273, W80): применяет эффект другого
                // случайного заклинания руки ИИ (карта-эффект остаётся в
                // руке); гейт «нечего применять» — в aiSpellPlayable
                if (s.riddles) {
                    riddlesAct("e", cardIdOf(def));
                    return;
                }
                // «Высокая мощность» (wt274, W80): тратит всю оставшуюся
                // энергию ИИ (своя цена спишется в aiPlay по флагу
                // highPower) и разыгрывает случайное заклинание его колоды
                // с ценой, равной потраченной; гейт «в колоде нет
                // подходящего» — в aiSpellPlayable
                if (s.highPower) {
                    powerAct("e", cardIdOf(def));
                    return;
                }
                // «Проекция прошлого» (wt277, W81): направление выбирает
                // эвристика projectionDir (польза ±1 по владельцам жетонов)
                if (s.projection) {
                    applyProjection(A.aiAim ? A.aiAim[0] : projectionDir("e"));
                    return;
                }
                if (s.dome) { // «Силовой купол» (tim234): своё самое ценное
                    // существо/постройка без купола (сумма ⚔+♥)
                    const own = B.units.filter((v) => v.side === "e" && !v.dome
                        && (v.def.type === "unit" || v.def.type === "building"));
                    const best = own.slice()
                        .sort((a, b) => ((b.curAtk + b.hp) - (a.curAtk + a.hp))
                            || (a.row - b.row))[0];
                    const t = focus && own.includes(focus) ? focus : best;
                    if (t) {
                        aimOff(t);
                        domeTarget(t);
                    }
                    return;
                }
                if (s.repair) { // «Ремонт» (tim239): страховка самому ценному
                    // своему существу/постройке ещё БЕЗ метки (сумма ⚔+♥)
                    const own = B.units.filter((v) => v.side === "e" && !v.repair
                        && (v.def.type === "unit" || v.def.type === "building"));
                    const best = own.slice()
                        .sort((a, b) => ((b.curAtk + b.hp) - (a.curAtk + a.hp))
                            || (a.row - b.row))[0];
                    const t = focus && own.includes(focus) ? focus : best;
                    if (t) {
                        aimOff(t);
                        repairTarget(t);
                    }
                    return;
                }
                if (s.swap) { // «Перемена мест» (gh254, W65): своё заднее ↔
                    // чужое переднее — своё продвигается к базе игрока,
                    // чужое отбрасывается назад; чужое поопаснее — приятнее
                    let best = null, bs = 0;
                    for (const a of B.units) {
                        if (a.side !== "e") continue;
                        for (const b of B.units) {
                            if (b.side !== "p" || b.row <= a.row) continue;
                            const sc = (b.row - a.row) * 2 + aiThreat(b) * 0.5;
                            if (sc > bs) { bs = sc; best = [a, b]; }
                        }
                    }
                    // пару назвал мозг (W349) — по клеткам
                    if (A.aiAim) best = [unitAt(A.aiAim[0], A.aiAim[1]),
                        unitAt(A.aiAim[2], A.aiAim[3])];
                    if (best && best[0] && best[1]) {
                        aimOff(best[0]);
                        swapObjectsAct(best[0], best[1]);
                    }
                    return;
                }
                if (s.cyclone) { // «Циклон» (gh256, W65): без цели
                    cycloneAct();
                    return;
                }
                if (s.volley) { // «Небо в стрелах» (gh258, W72): залп всех
                    // своих существ — выстрелы полного пути (archerShot
                    // сам бустит урон способностью героя «Отряд стрелков»)
                    volleyAct("e");
                    return;
                }
                if (s.rot) { // «Некроз» (nec286, W83 — спека юзера): вражеское
                    // существо без метки с максимальными жизнями — удвоенный
                    // урон от любых источников (руна-фокус приоритетнее)
                    const foes = B.units.filter((v) => v.side !== "e"
                        && v.def.type === "unit" && !v.rot && B.units.includes(v));
                    const best = foes.slice()
                        .sort((a, b) => (b.hp - a.hp) || (a.row - b.row))[0];
                    // «Сборы в поход» (hon354): заклинание выбирает существо
                    // стороны-кастующего — фокус может быть и своим
                    const ownF = focus && focus.side === "e"
                        && B.units.includes(focus) && focus.def.type === "unit"
                        && spellAimable(focus) ? focus : null;
                    const t = focus && (foes.includes(focus) || ownF) ? focus : best;
                    if (t) {
                        aimOff(t);
                        t.rot = true;
                        if (!t.node.getChildByName("rotMark")) {
                            const mark = markNode("rotMark", "rot", -36, -54);
                            t.node.addChild(mark);
                        }
                        floatText(cellXY(t.col, t.row).x,
                            cellXY(t.col, t.row).y - 66,
                            "☣ " + GAME_LOC.t("spell.rot.name"), 0xc79af0);
                        punch(t.node);
                        sfx("chpoc");
                        onEffectGain(t); // «Изменённый» (W84): полученный «Некроз»
                    }
                    return;
                }
                if (s.transformPack) { // «Трансформа» (nec289, W84 — спека
                    // юзера): 6 способностей своему жирному существу
                    // (transformPackAct — arenaStatus; руна-фокус
                    // приоритетнее)
                    const own = spellTargets(B.units.filter((v) => v.side === "e"
                        && v.def.type === "unit" && B.units.includes(v)));
                    const best = own.slice().sort((a, b) =>
                        ((b.curAtk || 0) + (b.hp || 0)) - ((a.curAtk || 0) + (a.hp || 0))
                        || a.row - b.row)[0];
                    const t = focus && own.includes(focus) ? focus : best;
                    if (t) {
                        aimOff(t);
                        transformPackAct(t);
                        floatText(cellXY(t.col, t.row).x,
                            cellXY(t.col, t.row).y - 66,
                            "⨁ " + GAME_LOC.t("card.nec289.name"), 0xc79af0);
                        fxEvent("buff", { x: cellXY(t.col, t.row).x,
                            y: cellXY(t.col, t.row).y - 12, scale: 0.9 });
                        punch(t.node);
                        sfx("chpoc");
                    }
                    return;
                }
                if (s.dropHand) { // «Огненный бич» (dstr291, W95): бьёт
                    // вражеское (игроково) существо с макс. жизнями
                    // (урон за скинутые карты); врагов-существ нет —
                    // баффает своё самое жирное. Скидывает случайное
                    // число (0..2) самых дешёвых карт руки
                    const foes = spellTargets(B.units.filter((v) =>
                        v.side !== "e" && v.def.type === "unit"));
                    const own = B.units.filter((v) => v.side === "e"
                        && v.def.type === "unit" && B.units.includes(v));
                    let t = null;
                    if (foes.length)
                        t = foes.slice().sort((a, b) => (b.hp - a.hp)
                            || (a.row - b.row))[0];
                    else if (own.length)
                        t = own.slice().sort((a, b) =>
                            ((b.curAtk || 0) + (b.hp || 0))
                            - ((a.curAtk || 0) + (a.hp || 0)))[0];
                    if (focus && (foes.includes(focus) || own.includes(focus))) t = focus;
                    if (t) {
                        aimOff(t);
                        let want = (Math.random()
                            * Math.min(3, B.eHand.length + 1)) | 0;
                        // W143: dscDropOn — число сбросов по ценности, а не
                        // случайное: маржинальная карта (приёмники − цена
                        // потери) + ценность её урона цели (своё существо
                        // цель — наоборот, −1♥ за карту)
                        if (AI_W.dscDropOn && A.aiDiscardOne && B.eHand.length > 1) {
                            const vals = B.eHand
                                .filter((x) => x !== cardIdOf(def))
                                .map((x) => aiDiscardOne("e", x))
                                .sort((a, b) => b - a);
                            const dmgV = t.side !== "e"
                                ? AI_W.tHp : -AI_W.vHp;
                            want = 0;
                            for (let i = 0; i < vals.length && i < 2; i++) {
                                if (vals[i] + dmgV > 0) want = i + 1;
                                else break;
                            }
                        }
                        // сколько скинуть — мог назвать мозг (W359)
                        if (A.aiAim && A.aiAim.length > 2) want = A.aiAim[2];
                        // урон — по ФАКТИЧЕСКИ скинутым (рука могла быть
                        // только из играемой карты)
                        const n = aiDropWorst("e", want, cardIdOf(def));
                        dropHandAct({ col: t.col, row: t.row }, n);
                    }
                    return;
                }
                if (s.dicePlay) { // «Игра в кости» (dstr292, W95): скинуть
                    // не больше карт, чем карт призыва в его сбросе
                    // (каждой паре — Гоблин 2/2); W260 — без цели
                    const unitsInDisc = unitsInDiscard("e").length;
                    // играемая карта руки скинуться не может (aiDropWorst
                    // пропускает ВСЕ её копии — считаем по ним же)
                    const n0 = Math.min(unitsInDisc, B.eHand
                        .filter((x) => x !== cardIdOf(def)).length);
                    let n = n0;
                    // W143: dscDropOn — пары, пока маржинальная пара
                    // (Гоблин 2/2 + приёмники − потеря карты) в плюс
                    if (AI_W.dscDropOn && A.aiDiscardOne && n > 0
                        && B.eHand.length > 1) {
                        const vals = B.eHand
                            .filter((x) => x !== cardIdOf(def))
                            .map((x) => aiDiscardOne("e", x))
                            .sort((a, b) => b - a);
                        const pair = (2 * AI_W.vAtk + AI_W.vHp) * 0.9;
                        let nn = 0;
                        for (let i = 0; i < Math.min(n, vals.length); i++) {
                            if (vals[i] + pair > 0) nn = i + 1;
                            else break;
                        }
                        n = nn;
                    }
                    if (A.aiAim) n = Math.min(n0, A.aiAim[0]); // число пар назвал мозг
                    if (n > 0) {
                        // изъятие — ДО скидывания (W260: пара = скинутая
                        // + удалённая, разные карты); n не больше карт
                        // руки без кости — aiDropWorst скинет ровно n
                        const pairs = diceExile("e", n);
                        aiDropWorst("e", pairs, cardIdOf(def));
                        dicePlayAct("e", pairs);
                    }
                    return;
                }
                if (s.necroGrow) { // «Некро-наросты» (nec288, W84 — спека
                    // юзера): объект с наибольшим числом соседей-игрока
                    // (ЛЮБОЙ стороны — нарост на p-объект бьёт его же
                    // соседей: саботаж; владелец эффекта — ИИ, тик в начале
                    // хода противника владельца = хода игрока). Руна-фокус
                    // приоритетнее
                    const own = spellTargets(B.units.filter((v) =>
                        B.units.includes(v)));
                    let best = null, bestN = 0;
                    for (const v of own) {
                        const n = B.units.filter((o) => o.side === "p"
                            && Math.abs(o.col - v.col)
                            + Math.abs(o.row - v.row) === 1).length;
                        if (n > bestN) { bestN = n; best = v; }
                    }
                    const t = focus && own.includes(focus) ? focus
                        : (bestN > 0 ? best : null);
                    if (t) {
                        aimOff(t);
                        necroGrowTarget(t, "e"); // владелец — ИИ
                    }
                    return;
                }
                if (s.stealEffect) { // «Извлечение функции» (nec290, W84 —
                    // спека юзера): вражеское существо с эффектами и БЕЗ
                    // своих соседей-существ — эффект исчезает (передавать
                    // некому); так изъятие не возвращается врагу же
                    const foes = B.units.filter((v) => v.side !== "e"
                        && v.def.type === "unit" && B.units.includes(v)
                        && pickStealEffect(v));
                    const lonely = foes.filter((v) => !B.units.some((o) =>
                        o !== v && o.side === v.side && effCreature(o)
                        && Math.abs(o.col - v.col)
                        + Math.abs(o.row - v.row) === 1));
                    const best = (lonely.length ? lonely : []).slice()
                        .sort((a, b) => (b.hp - a.hp) || (a.row - b.row))[0];
                    const ownF = focus && focus.side === "e"
                        && B.units.includes(focus) && focus.def.type === "unit"
                        && spellAimable(focus) && pickStealEffect(focus)
                        && B.units.some((o) => o !== focus && o.side === focus.side
                            && effCreature(o)
                            && Math.abs(o.col - focus.col)
                                + Math.abs(o.row - focus.row) === 1)
                        ? focus : null;
                    const t = focus && (foes.includes(focus) || ownF) ? focus : best;
                    if (t) {
                        aimOff(t);
                        const st = pickStealEffect(t);
                        if (st) {
                            stealEffectRemove(t, st);
                            const near = B.units.filter((v) => v !== t
                                && v.side === t.side && effCreature(v)
                                && Math.abs(v.col - t.col)
                                + Math.abs(v.row - t.row) === 1);
                            if (near.length) {
                                const heir = near[(Math.random() * near.length) | 0];
                                stealEffectGrant(heir, st);
                                floatText(cellXY(heir.col, heir.row).x,
                                    cellXY(heir.col, heir.row).y - 66,
                                    "↯ " + GAME_LOC.t("card.nec290.name"), 0xc79af0);
                                punch(heir.node);
                            }
                            floatText(cellXY(t.col, t.row).x,
                                cellXY(t.col, t.row).y - 66,
                                "↯ " + GAME_LOC.t("card.nec290.name"), 0xc79af0);
                            punch(t.node);
                            sfx("chpoc");
                        }
                    }
                    return;
                }
                if (s.target === "anyUnit" && !s.nova) { // усиление/очарование — лучшему
                    // «Дары …» (gwd301 W136 / sth302 W137): метки из
                    // spell.grants лучшему своему существу (по угрозе
                    // aiThreat) — набор задаёт карта (Вырастание/
                    // Генерация/Вампиризм или Пламень/Откат/Страж)
                    if (s.gifts) {
                        const own = spellTargets(B.units.filter((v) => v.side === "e"
                            && v.def.type === "unit"));
                        let best = own.slice()
                            .sort((a, b) => aiThreat(b) - aiThreat(a)
                                || a.row - b.row)[0];
                        if (focus && own.includes(focus)) best = focus;
                        if (!best) return;
                        aimOff(best);
                        const GRANT_LBL = {
                            growOnHit: "growOnHitG", genOnMove: "genMoveG",
                            vampHp: "vampHpG", flameOnHit: "flameG",
                            recoilOnHit: "recoilG", guardN: "guardG",
                        };
                        const gr = s.grants || {};
                        for (const k of Object.keys(gr)) {
                            const lbl = GRANT_LBL[k];
                            if (lbl) best[lbl] = (best[lbl] || 0) + gr[k];
                        }
                        const p = cellXY(best.col, best.row);
                        floatText(p.x, p.y - 66,
                            GAME_LOC.t("card." + cardIdOf(def) + ".name"), 0x9fd489);
                        fxEvent("buff", { x: p.x, y: p.y - 12, scale: 0.9 });
                        punch(best.node);
                        sfx("chpoc");
                        return;
                    }
                    // «Полные колчаны» (gh259, W72): лучшему СТРЕЛКУ
                    // (выстрел станет на 1 больше); стрелков нет —
                    // сильнейшему своему (выстрел 1 всё равно полезен)
                    if (s.quiver) {
                        const own = spellTargets(B.units.filter((v) => v.side === "e"
                            && v.def.type === "unit"));
                        const shotScore = (v) => (v.def.ability === "archer"
                            || v.def.steamShot ? 100 + (v.def.shotDmg || 0)
                                : (v.quiverBonus || 0) > 0 ? 100 + (v.quiverBonus || 0)
                                : (v.curAtk || 0) + (v.hp || 0));
                        let best = own.slice()
                            .sort((a, b) => shotScore(b) - shotScore(a)
                                || a.row - b.row)[0];
                        if (focus && own.includes(focus)) best = focus;
                        if (!best) return;
                        aimOff(best);
                        best.quiverBonus = (best.quiverBonus || 0) + 1;
                        const p = cellXY(best.col, best.row);
                        floatText(p.x, p.y - 66, `🏹 ${best.quiverBonus}`, 0xffd98c);
                        fxEvent("buff", { x: p.x, y: p.y - 12, scale: 0.9 });
                        punch(best.node);
                        sfx("chpoc");
                        return;
                    }
                    // «Воздушный щит» (hw263, W75): самому ценному своему
                    // существу без щита (щит повторно ничего не меняет)
                    if (s.airShield) {
                        const own = spellTargets(B.units.filter((v) => v.side === "e"
                            && effCreature(v) && !v.airShield));
                        let best = own.slice()
                            .sort((a, b) => ((b.curAtk || 0) + (b.hp || 0))
                                - ((a.curAtk || 0) + (a.hp || 0))
                                || a.row - b.row)[0];
                        if (focus && own.includes(focus)) best = focus;
                        if (!best) return;
                        aimOff(best);
                        best.airShield = true;
                        const p = cellXY(best.col, best.row);
                        floatText(p.x, p.y - 66,
                            "✦ " + GAME_LOC.t("spell.airShield.name"), 0x9ecbe8);
                        fxEvent("ward", { x: p.x, y: p.y - 14, scale: 0.9 });
                        punch(best.node);
                        sfx("chpoc");
                        return;
                    }
                    // «Экипировка духов» (dec320): +N/+N, N = число Призраков
                    // на поле (обе стороны), — самому сильному своему существу
                    // (aiThreat); гейт «есть Призрак и своё существо» — в
                    // aiSpellPlayable
                    if (s.ghostGear) {
                        const own = spellTargets(B.units.filter((v) => v.side === "e"
                            && effCreature(v)));
                        let best = own.slice()
                            .sort((a, b) => aiThreat(b) - aiThreat(a)
                                || a.row - b.row)[0];
                        if (focus && own.includes(focus)) best = focus;
                        if (!best) return;
                        const n = ghostCount();
                        aimOff(best);
                        const p = cellXY(best.col, best.row);
                        if (n > 0) {
                            best.bonusAtk = (best.bonusAtk || 0) + n;
                            best.hp += n;
                            recalcAuras();
                            const an = best.node.getChildByName("atk");
                            if (an) an.text = String(best.curAtk);
                            const hn = best.node.getChildByName("hp");
                            if (hn) hn.text = String(best.hp);
                            floatText(p.x, p.y - 39, `+${n}⚔ +${n}♥`, 0xb7d0ef);
                            fxEvent("buff", { x: p.x, y: p.y - 12, scale: 0.9 });
                            punch(best.node);
                            onBuff(best, n, n); // «Белая пуща» (W61)
                        } else floatText(p.x, p.y - 66, "±0", 0xc9b98c);
                        sfx("chpoc");
                        return;
                    }
                    // «Вихри магии» (hw261, W75): своему существу с БОЛЬШИМ
                    // числом своих эффектов (+N/+N за каждый)
                    if (s.vortexBuff) {
                        const own = spellTargets(B.units.filter((v) => v.side === "e"
                            && effCreature(v)));
                        let best = own.slice()
                            .sort((a, b) => hwEffectCount(b) - hwEffectCount(a)
                                || ((b.curAtk || 0) + (b.hp || 0))
                                - ((a.curAtk || 0) + (a.hp || 0))
                                || a.row - b.row)[0];
                        if (focus && own.includes(focus)) best = focus;
                        if (!best) return;
                        const n = hwEffectCount(best);
                        aimOff(best);
                        if (n > 0) {
                            best.bonusAtk = (best.bonusAtk || 0) + n;
                            best.hp += n;
                            recalcAuras();
                            const an = best.node.getChildByName("atk");
                            if (an) an.text = String(best.curAtk);
                            const hn = best.node.getChildByName("hp");
                            if (hn) hn.text = String(best.hp);
                            const p = cellXY(best.col, best.row);
                            floatText(p.x, p.y - 39, `+${n}⚔ +${n}♥`, 0x9ecbe8);
                            fxEvent("buff", { x: p.x, y: p.y - 12, scale: 0.9 });
                            punch(best.node);
                            onBuff(best, n, n); // «Белая пуща» (W61)
                        } else {
                            const p = cellXY(best.col, best.row);
                            floatText(p.x, p.y - 66, "±0", 0xc9b98c);
                        }
                        sfx("chpoc");
                        return;
                    }
                    // «Древомощь» (sg243): вся оставшаяся энергия →
                    // «Сокрушение» и +N⚔/+N♥ лучшему своему существу.
                    // Эффект до списания цены — пул = энергия минус цена
                    // (нулит aiPlay, как у stormAll)
                    if (s.crushEnergy) {
                        const own = spellTargets(B.units.filter((v) => v.side === "e"
                            && v.def.type === "unit"));
                        let best = own.slice()
                            .sort((a, b) => aiThreat(b) - aiThreat(a)
                                || a.row - b.row)[0];
                        if (focus && own.includes(focus)) best = focus;
                        if (!best) return;
                        aimOff(best);
                        const pool = Math.max(0,
                            B.eEnergy - effCost(cardIdOf(def), "e"));
                        best.crushGrant = true; // crushHit читает поверх def.crush
                        best.bonusAtk = (best.bonusAtk || 0) + pool;
                        best.hp += pool;
                        recalcAuras();
                        const an = best.node.getChildByName("atk");
                        if (an) an.text = String(best.curAtk);
                        const hn = best.node.getChildByName("hp");
                        if (hn) hn.text = String(best.hp);
                        const p = cellXY(best.col, best.row);
                        floatText(p.x, p.y - 39, `+${pool}⚔ +${pool}♥`, 0x9fd489);
                        floatText(960, 240, `−${pool}⚡`, 0xffd98c);
                        fxEvent("buff", { x: p.x, y: p.y - 12, scale: 0.9 });
                        punch(best.node);
                        sfx("chpoc");
                        onBuff(best, pool, pool); // «Белая пуща» (W61)
                        return;
                    }
                    // «Гидроудар» (wis99): 1 урон + сдвиг К ЕГО базе,
                    // цель — самая опасная (фокус руны, если годится)
                    if (s.hydroPunch) {
                        const foes = spellTargets(B.units.filter((v) => v.side === "p"
                            && v.def.type === "unit"));
                        let best = aiHydroPick();
                        if (focus && (foes.includes(focus)
                            || (focus.side === "e" && B.units.includes(focus)
                                && focus.def.type === "unit" && spellAimable(focus))))
                            best = focus; // «Сборы в поход» (hon354): фокус — своё существо
                        if (!best) return;
                        best = reflectAim("p", best); // «Отражение» (wis120) игрока
                        aimOff(best);
                        damageUnit(best, spellDmg(def, "e", true, true), null, "rocket");
                        if (B.units.includes(best)) pushTowardBase(best);
                        punch(best.node);
                        sfx("chpoc");
                        return;
                    }
                    // «Смыв» (wis85): существо игрока — в его руку; цель —
                    // самая опасная не-токенная единица (токены — крайний случай).
                    // «Защита от заклинаний» отсеяна общим фильтром целей.
                    if (s.bounce) {
                        const foes = spellTargets(B.units.filter((v) => v.side === "p"
                            && v.def.type === "unit"));
                        const real = foes.filter((v) => !v.token);
                        const pool = real.length ? real : foes;
                        let best = pool.slice()
                            .sort((a, b) => aiThreat(b) - aiThreat(a) || b.row - a.row)[0];
                        if (focus && (foes.includes(focus)
                            || (focus.side === "e" && B.units.includes(focus)
                                && focus.def.type === "unit" && spellAimable(focus))))
                            best = focus; // «Сборы в поход» (hon354): фокус — своё существо
                        if (!best) return;
                        best = reflectAim("p", best); // «Отражение» (wis120) игрока
                        aimOff(best);
                        punch(best.node);
                        bounceUnit(best);
                        sfx("chpoc");
                        return;
                    }
                    // «Слабость» (wis86): −2 урона сильнейшему существу игрока
                    if (s.debuffAtk) {
                        let best = spellTargets(B.units
                            .filter((v) => v.side === "p" && v.def.type === "unit"))
                            .sort((a, b) => (b.curAtk - a.curAtk) || (a.row - b.row))[0];
                        if (focus && B.units.includes(focus) && focus.def.type === "unit"
                            && spellAimable(focus)) best = focus;
                        if (!best) return;
                        best = reflectAim("p", best); // «Отражение» (wis120) игрока
                        aimOff(best);
                        best.bonusAtk = (best.bonusAtk || 0) - s.debuffAtk;
                        recalcAuras();
                        const p = cellXY(best.col, best.row);
                        floatText(p.x, p.y - 39, `−${s.debuffAtk}⚔`, 0xef9f8c);
                        fxEvent("debuff", { x: p.x, y: p.y - 12, scale: 0.72 });
                        punch(best.node);
                        sfx("chpoc");
                        return;
                    }
                    // «Трупный яд» (dec144): «Яд N» на существо игрока —
                    // яд тикает и растёт, поэтому цель — самое живучее
                    // (успеет потерять больше); при равенстве — опаснее
                    if (s.poison) {
                        let best = spellTargets(B.units
                            .filter((v) => v.side === "p" && v.def.type === "unit"))
                            .sort((a, b) => (b.hp - a.hp) || (b.curAtk - a.curAtk))[0];
                        if (focus && B.units.includes(focus) && focus.def.type === "unit"
                            && spellAimable(focus)) best = focus;
                        if (!best) return;
                        best = reflectAim("p", best); // «Отражение» (wis120) игрока
                        aimOff(best);
                        addPoison(best, s.poison);
                        punch(best.node);
                        return;
                    }
                    // «Крах великана» (dec327): убить сильнейшее существо
                    // ИГРОКА с силой (уроном) больше 3, заплатив 1♥ базы
                    if (s.crushGiant) {
                        const foes = spellTargets(B.units.filter((v) => v.side === "p"
                            && v.def.type === "unit" && v.curAtk > 3));
                        let best = foes.slice()
                            .sort((a, b) => aiThreat(b) - aiThreat(a)
                                || a.row - b.row)[0];
                        if (focus && (foes.includes(focus)
                            || (focus.side === "e" && B.units.includes(focus)
                                && focus.def.type === "unit" && focus.curAtk > 3
                                && spellAimable(focus))))
                            best = focus; // «Сборы в поход» (hon354): фокус — своё существо
                        if (!best) return;
                        best = reflectAim("p", best); // «Отражение» (wis120) игрока
                        aimOff(best);
                        punch(best.node);
                        killUnit(best, null);
                        floatText(960, 240, "−1♥", 0xef9f8c);
                        loseLife("e", 1); // «вы теряете 1 жизнь» — потеря, не урон
                        sfx("chpoc");
                        checkEnd();
                        return;
                    }
                    // «Разложение» (dec145): уничтожить существо игрока —
                    // крупнейшая угроза; затем ИИ сбрасывает карту с руки
                    // (наименее ценную; сама dec145 ещё в руке — не её)
                    if (s.destroy) {
                        let best = spellTargets(B.units
                            .filter((v) => v.side === "p" && v.def.type === "unit"))
                            .sort((a, b) => aiThreat(b) - aiThreat(a))[0];
                        if (focus && B.units.includes(focus) && focus.def.type === "unit"
                            && spellAimable(focus)) best = focus;
                        if (!best) return;
                        best = reflectAim("p", best); // «Отражение» (wis120) игрока
                        aimOff(best);
                        punch(best.node);
                        killUnit(best, null);
                        discardWeakest("e", cardIdOf(def));
                        refreshHud();
                        return;
                    }
                    // «Ледяной удар» (wis92): цель бьёт случайного вражеского
                    // соседа-существо; урон считает сама цель, поэтому важна
                    // не её сторона, а чей сосед попадёт под удар (iceStrikePick)
                    if (s.iceStrike) {
                        const focusOk = focus && B.units.includes(focus)
                            && focus.def.type === "unit" && spellAimable(focus)
                            && iceStrikeVictims(focus).length > 0;
                        let target = focusOk ? focus : aiIceStrikeTarget();
                        if (!target) return;
                        target = reflectAim("p", target); // «Отражение» (wis120) игрока
                        const victim = iceStrikeVictim(target);
                        if (!victim) return;
                        aimOff(target); // скидка «Заклятого древоброда»
                        iceStrikeAttack(target, victim);
                        if (B.units.includes(victim)) addFrozen(victim, s.freeze || 1, "e");
                        punch(target.node);
                        sfx("chpoc");
                        return;
                    }
                    // «Аура света» (hon199): световая метка на своё существо —
                    // на то, у которого больше соседей-врагов (свету есть кого
                    // жечь в конце хода); при равенстве — опаснейшее
                    if (s.lightAura) {
                        const own = spellTargets(B.units.filter((v) => v.side === "e"
                            && v.def.type === "unit" && !v.lightAura));
                        let best = null, bs = -1;
                        for (const v of own) {
                            const foes = B.units.filter((w) => w.side !== "e"
                                && w.def.type === "unit"
                                && Math.abs(w.col - v.col) + Math.abs(w.row - v.row) === 1);
                            const sc = foes.length * 10 + aiThreat(v);
                            if (sc > bs) { bs = sc; best = v; }
                        }
                        if (focus && own.includes(focus)) best = focus;
                        if (!best) return;
                        aimOff(best);
                        best.lightAura = true;
                        const mark = markNode("auraMark", "aura", -36, -54);
                        best.node.addChild(mark);
                        const ap = cellXY(best.col, best.row);
                        floatText(ap.x, ap.y - 60, "☀", 0xffe9b0);
                        punch(best.node);
                        sfx("chpoc");
                        return;
                    }
                    // «Посох-реликвия» (wis304): лучшему своему существу без
                    // посоха — ценность по угрозе (атакует и срабатывает)
                    if (s.staffRelic) {
                        const own = spellTargets(B.units.filter((v) => v.side === "e"
                            && v.def.type === "unit" && !v.staffRelic));
                        let best = own.slice()
                            .sort((a, b) => aiThreat(b) - aiThreat(a)
                                || (b.def.speed || 0) - (a.def.speed || 0)
                                || a.row - b.row)[0];
                        if (focus && own.includes(focus)) best = focus;
                        if (!best) return;
                        aimOff(best);
                        best.staffRelic = true;
                        addStaffMark(best);
                        const sp = cellXY(best.col, best.row);
                        floatText(sp.x, sp.y - 66,
                            "↻ " + GAME_LOC.t("card.wis304.name"), 0x8cd0ef);
                        punch(best.node);
                        sfx("chpoc");
                        onEffectGain(best); // «Изменённый» (W84): полученный посох
                        return;
                    }
                    const own = spellTargets(B.units.filter((v) => v.side === "e"
                        && v.def.type === "unit"
                        && (!s.enchantFire || !v.enchantFire)
                        && (!s.venom || !v.venom)));
                    // очарование «Огненного дыхания» вешается на крепкого атакующего
                    // (ему жить и бить, чтобы тянуть заклинания), «Природная мощь» —
                    // на самого живучего (+урона = жизням), усиление — на того, кто
                    // успеет ударить; всё это — в aiBuffPick
                    let best = aiBuffPick(def);
                    if (focus && own.includes(focus)) best = focus;
                    if (!best) return;
                    aimOff(best); // скидка «Заклятого древоброда» — оплатит aiPlay
                    if (s.enchantFire) { // «Огненное дыхание»
                        best.enchantFire = true;
                        const mark = markNode("enchMark", "ench", 36, -54);
                        best.node.addChild(mark);
                        floatText(cellXY(best.col, best.row).x, cellXY(best.col, best.row).y - 60, "✦", 0xffb26e);
                    } else {
                        if (s.buffAtk) {
                            best.bonusAtk = (best.bonusAtk || 0) + s.buffAtk;
                            recalcAuras();
                            const p = cellXY(best.col, best.row);
                            floatText(p.x, p.y - 39, `+${s.buffAtk}⚔`, 0x9fd489);
                        }
                        if (s.buffHp) { // «Дар леса»: +N жизни
                            best.hp += s.buffHp;
                            const hn = best.node.getChildByName("hp");
                            if (hn) hn.text = String(best.hp);
                            const p = cellXY(best.col, best.row);
                            floatText(p.x, p.y - 75, `+${s.buffHp}♥`, 0x9fd489);
                        }
                        if (s.healPlayer) { // «Луч света» (hon179): своя база тоже
                            healBase("e", s.healPlayer);
                        }
                        if (s.buffAtkByHp) { // «Природная мощь»: +урона = жизням
                            const bump = best.hp;
                            best.bonusAtk = (best.bonusAtk || 0) + bump;
                            recalcAuras();
                            const p = cellXY(best.col, best.row);
                            floatText(p.x, p.y - 39, `+${bump}⚔`, 0x9fd489);
                            onBuff(best, bump, 0); // «Белая пуща» (W61)
                        }
                        // Обычные усиления — хук после обоих применений
                        if (s.buffAtk || s.buffHp)
                            onBuff(best, s.buffAtk || 0, s.buffHp || 0);
                        if (s.berserk) addBerserk(best, s.berserk);
                        if (s.venom) addVenom(best, s.venom); // «Отравленные лезвия»
                        if (s.axeAmp) { // «Лабрис основателя» (wt279, W81):
                            // при атаках цель бьёт 3 урона случайного врага
                            best.axeGrant = true;
                            const p = cellXY(best.col, best.row);
                            floatText(p.x, p.y - 66, "🪓", 0xc9a0ef);
                        }
                        // «Метка некроманта» (dec137): «Выкапливание» на самое
                        // ценное своё существо (aiBuffPick уже выбрал лучшего;
                        // счётчик стакается с уже висящим)
                        if (s.exhumingMark) {
                            addExhuming(best, (best.exhuming || 0) + s.exhumingMark);
                            const p = cellXY(best.col, best.row);
                            floatText(p.x, p.y - 90,
                                "⛏ +" + s.exhumingMark, 0xc9b98c);
                            onEffectGain(best); // «Изменённый» (W84)
                        }
                    }
                    punch(best.node);
                    if (s.buffAtk || s.buffHp || s.buffAtkByHp || s.enchantFire
                        || s.exhumingMark) {
                        const bp = cellXY(best.col, best.row);
                        fxEvent("buff", { x: bp.x, y: bp.y - 12,
                            color: s.enchantFire ? 0xff8a5e : 0xffd98c, scale: 0.82 });
                    }
                    sfx("chpoc");
                }
                if (s.target === "anyUnitDmg") {
                    const targets = aiDmgTargets(def);
                    if (s.purge) { // «Извлечение духа»: чистим самую «заряженную» цель
                        // (W60 юзер: на существа БЕЗ эффектов и способностей
                        // дух не извлекать — карта и энергия в никуда)
                        let best = null, bestScore = 0;
                        for (const v of targets) {
                            const n = countProps(v);
                            if (!n) continue;
                            const sc = n * 3 + aiThreat(v) * 0.5;
                            if (sc > bestScore) { bestScore = sc; best = v; }
                        }
                        // руна: фокус только «заряженный», иначе лучший по счёту
                        // «Сборы в поход» (hon354): фокус — это существо (даже своё)
                        if (focus && (targets.includes(focus)
                            || (focus.side === "e" && B.units.includes(focus)
                                && focus.def.type === "unit" && spellAimable(focus)))
                            && countProps(focus) > 0) best = focus;
                        if (best) {
                            best = reflectAim("p", best); // «Отражение» (wis120) игрока
                            aimOff(best);
                            const n = purgeUnit(best);
                            healBase("e", n);
                            sfx("chpoc");
                        }
                    } else if (s.cocoon) { // «Защитный кокон» — своему под удар
                        const own = spellTargets(B.units.filter((v) => v.side === "e"));
                        let best = aiCocoonPick();
                        if (focus && own.includes(focus)) best = focus;
                        aimOff(best);
                        if (best) addProtect(best);
                    } else { // дротик/варево/огнешар/светлячки
                        // ИИ добивает (приоритет — убийство), иначе бьёт туда,
                        // где урон окупается: угроза × доля жизней + близость
                        // к нашей базе. Точный урон считается по цели (скидка
                        // древоброда, алтарь, герой), прикидка — без траты
                        // флага «первого уронного» (consume=false).
                        // W288 (юзер): карта с контролем/сдвигом бьёт и
                        // нелетально («Заморозен»/сдвиг окупают урон) —
                        // гейт aiSpellPlayable проверяет то же правило.
                        // W288b: чистому урону нелетальный удар разрешает
                        // гибкая политика (policy=true), если её счёт
                        // дотянул до nlDmgHoldK
                        let best = aiDmgTargetPick(def, targets, free, false,
                            aiCtlRider(s), true);
                        if (focus && targets.includes(focus)) best = focus; // руна
                        // «Сборы в поход» (hon354): заклинание выбирает своё
                        // призванное существо — даже уроном
                        if (focus && focus.side === "e" && B.units.includes(focus)
                            && focus.def.type === "unit" && spellAimable(focus))
                            best = focus;
                        if (!best) return;
                        best = reflectAim("p", best); // «Отражение» (wis120) игрока
                        aimOff(best); // скидка «Заклятого древоброда»
                        const dmg = aiDmgFor(def, best, free, true);
                        damageUnit(best, dmg, null, "rocket");
                        // «Ядро кометы»: выжившее существо — «Заморожен N»
                        if (s.freeze && B.units.includes(best)) addFrozen(best, s.freeze, "e");
                    }
                }
                if (s.target === "anyCell") { // «Испепеляющий луч»: колонка,
                    // где удар по существам окупается; стена костров — ряд,
                    // где огонь окупается
                    if (s.columnDmg) {
                        const col = aiColumnPick(s.columnDmg);
                        if (col === null) return; // невыгодной колонки нет
                        const dmg = s.columnDmg + altarBonus("e");
                        const fs = heroSpellBonus(def, "e", false, true);
                        // W381: удары по разным существам колонки — с паузой
                        const list = B.units.slice().filter((v) =>
                            v.col === col && v.def.type === "unit");
                        let ci = 0;
                        A.paceSeries(() => {
                            for (;;) {
                                if (ci >= list.length) return null;
                                const v = list[ci++];
                                if (!B.units.includes(v)) continue;
                                return { key: v, run: () => {
                                    if (!B.units.includes(v)) return;
                                    damageUnit(v, dmg + fs
                                        + heroSpellBonus(def, "e", true),
                                        null, "rocket");
                                } };
                            }
                        }, { ctx: { hint: "mass", spell: true, castSide: "e",
                            src: A.curDmgSrc() }, finishSync: () => sfx("chpoc"),
                            finish: () => { sfx("chpoc"); refreshHud(); checkEnd(); } });
                        return;
                    }
                    const row = aiFirewallRow();
                    if (row === null) return; // невыгодного ряда нет — гейт держал карту
                    B.firewalls.push({ col: 2, row, side: "e",
                        left: s.turns, dmg: s.firewall, cardId: cardIdOf(def) });
                    redrawFirewalls();
                    sfx("chpoc");
                }
                if (s.target === "emptyCell") {
                    // W107 (юзер): обе карты целятся только в ближние к базе
                    // ИИ ряды (nearBaseRows("e") — ряды 0 и 1)
                    if (s.skeletonCrowd) { // толпа — клетка с пустыми соседями, ближе к базе игрока
                        let bc = -1, br = -1, bs = -1;
                        for (const r of nearBaseRows("e")) for (let c = 0; c < GRID; c++) {
                            if (unitAt(c, r)) continue;
                            let sc = 1;
                            if (c > 0 && !unitAt(c - 1, r)) sc++;
                            if (c < GRID - 1 && !unitAt(c + 1, r)) sc++;
                            sc = sc * 10 + r; // плотнее и впереди — лучше
                            if (sc > bs) { bs = sc; bc = c; br = r; }
                        }
                        if (A.aiAim) { bc = A.aiAim[0]; br = A.aiAim[1]; } // клетку назвал мозг
                        if (bc >= 0 && skeletonCrowdSpawn("e", bc, br)) sfx("aqua");
                    } else { // культ — ряд у базы, где больше пустых (ничья — где больше игроков)
                        const rows = nearBaseRows("e");
                        const empt = {}, pu = {};
                        for (const r of rows) { empt[r] = 0; pu[r] = 0; }
                        for (const r of rows) for (let c = 0; c < GRID; c++)
                            if (!unitAt(c, r)) empt[r]++;
                        for (const v of B.units)
                            if (v.side === "p" && pu[v.row] !== undefined) pu[v.row]++;
                        let row = -1;
                        for (const r of rows)
                            if (row < 0 || empt[r] > empt[row]
                                || (empt[r] === empt[row] && pu[r] > pu[row])) row = r;
                        if (A.aiAim) row = A.aiAim[1]; // ряд назвал мозг (W349)
                        if (row >= 0 && empt[row]) cultRowSpawn("e", row);
                    }
                }
                if (s.target === "enemyAny") {
                    const targets = spellTargets(B.units.filter((u) => u.side === "p"));
                    // W104 (юзер): порядок целей — 1) добить опасное существо/
                    // постройку, 2) удар в базу. Нелетально по существу не
                    // стреляем вовсе; летальная база — раньше всего
                    const baseDmg = s.dmg + heroSpellBonus(def, "e", false, true);
                    const best = focus && targets.includes(focus)
                        ? focus // руна: именно атакующий
                        : aiDmgTargetPick(def, targets);
                    if (B.playerBase <= baseDmg || !best) {
                        damageBase("p", baseDmg,
                            { x: 960, y: 840, fill: 0xff5f4e });
                    } else {
                        damageUnit(best, s.dmg + heroSpellBonus(def, "e",
                            best.def.type === "unit", true), null, "rocket");
                    }
                    sfx("chpoc");
                }
                if (s.phoenix) { // «Рождение феникса» (sg244): все постройки —
                    // в топку, Элементаль = числу жертв
                    phoenixRise("e");
                    return;
                }
                if (s.lavaTsunami) { // «Лавовое цунами» (str311, W234):
                    // своих — в жертву, игроку — урон по числу погибших
                    lavaTsunamiCast("e");
                    return;
                }
                if (s.wallVolley) { // «Залпы со стен» (hon315, W236):
                    // самая крепкая своя постройка — чем больше жизней,
                    // тем больше залпов; руна-фокус приоритетнее
                    const own = B.units.filter((v) => v.side === "e"
                        && v.def.type === "building" && B.units.includes(v));
                    const best = own.slice().sort((a, b) => (b.hp - a.hp)
                        || (a.row - b.row))[0];
                    const t = focus && own.includes(focus) ? focus : best;
                    if (t) {
                        aimOff(t);
                        wallVolleyCast("e", t);
                    }
                    return;
                }
                if (s.livingWall) { // «Ожившая стена» (hon316, W236):
                    // самая крепкая своя постройка — Элементаль по её
                    // жизням; гейт «есть 3+♥» — в aiSpellPlayable
                    const own = B.units.filter((v) => v.side === "e"
                        && v.def.type === "building" && B.units.includes(v));
                    const best = own.slice().sort((a, b) => (b.hp - a.hp)
                        || (a.row - b.row))[0];
                    const t = focus && own.includes(focus) ? focus : best;
                    if (t) {
                        aimOff(t);
                        livingWallCast("e", t);
                    }
                    return;
                }
                if (s.ancestorWrath) { // «Гнев предков» (hon317, W236):
                    // каждая своя постройка 0/+2 и 2 урона соседнему врагу
                    ancestorWrathCast("e");
                    return;
                }
                // Карты ПРИЗЫВА (W411): клетка из aiAim (мозг перебирает
                // свободные клетки своей зоны призыва), без неё — свободная
                // клетка зоны призыва (summonZoneCell)
                const aiSummonCell = () => {
                    const aim = A.aiAim;
                    if (Array.isArray(aim) && aim.length >= 2) {
                        const c = aim[0], r = aim[1];
                        if (Number.isInteger(c) && Number.isInteger(r)
                            && c >= 0 && c < GRID && r >= 0 && r < GRID
                            && !unitAt(c, r) && deployRows("e").includes(r))
                            return [c, r];
                    }
                    return A.summonZoneCell("e");
                };
                if (s.rootSummon) { // «Эльф корней» (sg247): Эльф 1/1 +
                    // опутывание случайного существа игрока (summonRootElf)
                    const cell = aiSummonCell();
                    if (cell) rootElfSpawn("e", cell[0], cell[1], cardIdOf(def));
                    return;
                }
                if (s.wolfSummon) { // «Белый волк» (gh252, W61/W411): Животное 2/3
                    // в выбранную клетку своей зоны призыва (wolfSpawn)
                    const cell = aiSummonCell();
                    if (cell) wolfSpawn("e", cell[0], cell[1], cardIdOf(def));
                    sfx("aqua");
                    return;
                }
                if (s.summonPoints) { // «Огнелис»/«Огнемедведь» (sg249/250):
                    // Животное в выбранную клетку своей зоны призыва; сколько
                    // очков — в урон, решает мозг, без него — поровну
                    const aim = A.aiAim;
                    const aN = Array.isArray(aim) && aim.length >= 3
                        && Number.isInteger(aim[2])
                        ? aim[2] : (A.aiAim ? A.aiAim[0] : Math.ceil(s.summonPoints
                            * (AI_W.panelSplitAtk || 0.5)));
                    const cell = aiSummonCell();
                    if (cell) splitSpawn("e", s.summonToken,
                        aN, s.summonPoints - aN, cell[0], cell[1], cardIdOf(def));
                    sfx("aqua");
                    return;
                }
                if (s.target === "none" && s.baseDmg) { // землетрясение
                    // W335 (юзер): бонус героя усиливает весь урон заклинания,
                    // включая саморозыгрыш по своей базе
                    const fs = heroSpellBonus(def, "e", false, true);
                    damageBase("p", s.baseDmg + fs,
                        { x: 960, y: 840, fill: 0xff5f4e });
                    if (s.selfBaseDmg && B.phase !== "over" && !B.stopped)
                        damageBase("e", s.selfBaseDmg + fs,
                            { x: 960, y: 240, fill: 0xff8f6e });
                    sfx("chpoc");
                }
                if (s.raiseDead) { // «Поднятие мёртвых»: лучшее существо сброса — в руку
                    const units = unitsInDiscard("e");
                    if (units.length) {
                        const best = named(units) || units.slice()
                            .sort((a, b) => aiCardPower(CARDS[b]) - aiCardPower(CARDS[a]))[0];
                        B.eDiscard.splice(B.eDiscard.indexOf(best), 1);
                        B.eHand.push(best);
                        A.recalcAuras(); // «Каток» (tim236): сброс стал короче
                        sfx("chpoc");
                        refreshHud();
                    }
                }
                if (s.captivate) { // «Плен» (hon197): карта призыва игрока
                    // удаляется ДО КОНЦА БОЯ (не в сброс) — самая ценная
                    const units = B.hand.map((id, i) => ({ id, i }))
                        .filter((m) => cardIsSummon(m.id))
                        .sort((a, b) => (aiCardPower(CARDS[b.id], "p") - aiCardPower(CARDS[a.id], "p"))
                            || (b.i - a.i));
                    if (units.length) {
                        const id = named(units.map((m) => m.id));
                        const pick = units.find((m) => m.id === id) || units[0];
                        B.hand.splice(pick.i, 1);
                        floatText(960, 640,
                            "✕ " + GAME_LOC.t(`card.${pick.id}.name`), 0x8cd0ef);
                        sfx("chpoc");
                        refreshHud();
                    }
                }
                if (s.ritualTrade) { // «Обряд перемен» (tim307, просил юзер):
                    // вернуть своё существо в руку, сбросить худшую карту
                    // руки, призвать лучшее существо из сброса в его клетку
                    // (без выбора панели — у ИИ автоцели, как у прочих
                    // «панельных» заклинаний). Цель — самое слабое своё
                    // существо (его карта станет материалом обмена)
                    const own = spellTargets(B.units.filter((v) => v.side === "e"
                        && v.def.type === "unit"));
                    if (!own.length) return;
                    let target = focus && own.includes(focus) ? focus
                        : own.slice().sort((a, b) =>
                            (aiOwnValue(a) - aiOwnValue(b))
                            || (b.row - a.row))[0];
                    if (!target) return;
                    const cell = { col: target.col, row: target.row };
                    aimOff(target);
                    bounceUnit(target);
                    aiDropWorst("e", 1, cardIdOf(def));
                    if (B.stopped || B.phase === "over") return;
                    const units = B.eDiscard.filter((id) => CARDS[id]
                        && CARDS[id].type === "unit" && !bubbleBlocked("e", id));
                    const best = units.length ? units.slice().sort((a, b) =>
                        aiCardPower(CARDS[b]) - aiCardPower(CARDS[a]))[0] : null;
                    const bi = best ? B.eDiscard.indexOf(best) : -1;
                    if (best && bi >= 0 && !unitAt(cell.col, cell.row)) {
                        B.eDiscard.splice(bi, 1);
                        // карта-призыв с жетоном — через ту же точку, что и
                        // обычный розыгрыш (addUnit на неё не годится)
                        if (CARDS[best].summonToken)
                            summonTokenPlay("e", best, cell.col, cell.row);
                        else addUnit("e", best, cell.col, cell.row);
                        B.eDiscard.push(best);
                        const p = cellXY(cell.col, cell.row);
                        floatText(p.x, p.y - 96,
                            GAME_LOC.t(`card.${best}.name`), 0xb7d0ef);
                        sfx("chpoc");
                    }
                    refreshHud();
                    checkEnd();
                    return;
                }
                if (s.resurrect) { // «Воскрешение» (hon200): лучшая карта
                    // призыва сброса разыгрывается БЕСПЛАТНО (правилами
                    // связок призыва); карты «Ловушки-пузыря» не призываются
                    const units = B.eDiscard.filter((id) => CARDS[id]
                        && CARDS[id].type === "unit" && !bubbleBlocked("e", id));
                    const best = named(units) || (units.length ? units.slice()
                        .sort((a, b) => aiCardPower(CARDS[b]) - aiCardPower(CARDS[a]))[0]
                        : null);
                    if (best) {
                        const spot = A.aiAim && !unitAt(A.aiAim[1], A.aiAim[2])
                            ? A.aiAim.slice(1) : aiUnitSpot(CARDS[best]);
                        B.eDiscard.splice(B.eDiscard.indexOf(best), 1);
                        const name = GAME_LOC.t(`card.${best}.name`);
                        const p = spot && cellXY(spot[0], spot[1]);
                        // «Отмена призыва» (wis84) игрока ловит и бесплатный
                        // призыв — как его собственный (onCellTap)
                        const off = spot && counterTrapConsume("p", "counterSummon");
                        if (off) floatText(p.x, p.y - 60, "✕ " + name, 0x8cd0ef);
                        else if (spot) {
                            if (CARDS[best].summonToken)
                                summonTokenPlay("e", best, spot[0], spot[1]);
                            else addUnit("e", best, spot[0], spot[1]);
                            floatText(p.x, p.y - 108, name, 0xb7d0ef);
                            sfx("chpoc");
                        }
                        B.eDiscard.push(best); // разыгранная — обратно в сброс
                        if (off) noteDiscard(1, "e", [best]);
                        refreshHud();
                    }
                }
                // «Пробой савана» (dec319), «Пытка разума», «Запретные знания»:
                // карта — на выбранного игрока; кого — решает мозг (W359)
                if (s.shroudBreak) { // рука пуста — гейт aiSpellPlayable не
                    // пускает. Призрак — стороне ИИ
                    shroudBreakCast("e", A.aiAim ? A.aiAim[0] : "p");
                }
                if (s.mindTorture) { // «Пытка разума»: W143 — сброс В СЕБЯ,
                    // если приёмники (гаргул в руке, мини-портал, цербер…)
                    // перевешивают выгоду снятия карт с руки врага (минус
                    // ЕГО приёмники, которые сброс кормит); dscSelfOn=0 —
                    // прежнее поведение (всегда игрок)
                    let whom = "p";
                    if (AI_W.dscSelfOn && B.eHand.length) {
                        const selfV = aiDiscardExp("e", s.mindTorture);
                        const foeV = AI_W.dscFoeK * s.mindTorture
                            * aiFoeHandAvg()
                            - aiDiscardExp("p", s.mindTorture, true);
                        if (selfV > foeV) whom = "e";
                    }
                    if (A.aiAim) whom = A.aiAim[0];
                    randomDiscard(whom, s.mindTorture);
                }
                if (s.forbidden) { // «Запретные знания» (dec130): карты — себе;
                    // игроку — добить базу
                    const foe = !!A.aiAim && A.aiAim[0] === "p";
                    if (foe) drawCards(s.forbidden.draw); else drawEnemy(s.forbidden.draw);
                    damageBase(foe ? "p" : "e", s.forbidden.dmg,
                        { x: 960, y: foe ? 840 : 240, fill: 0xff8f6e });
                    refreshHud();
                }
                if (s.target === "anyUnitOrFoe") { // «Негативный поток»: существо или база
                    // W104 (юзер): летальное по существу → база. Нелетальный
                    // «пинг» существа — впустую (Чёрная магия так жгла урон)
                    const targets = spellTargets(B.units.filter((u) =>
                        u.side !== "e" && u.def.type === "unit"));
                    const baseDmg = s.dmg + heroSpellBonus(def, "e", false, true);
                    const ownF = focus && focus.side === "e"
                        && B.units.includes(focus) && focus.def.type === "unit"
                        && spellAimable(focus) ? focus : null; // «Сборы в поход» (hon354)
                    const best = focus && (targets.includes(focus) || ownF) ? focus
                        : A.aiAim ? null // база — выбор мозга (W349)
                        : aiDmgTargetPick(def, targets);
                    if (best) {
                        aimOff(best);
                        damageUnit(best, s.dmg + heroSpellBonus(def, "e", true, true),
                            null, "rocket");
                    } else {
                        damageBase("p", baseDmg, { x: 960, y: 840, fill: 0xff5f4e });
                        sfx("chpoc");
                    }
                }
                if (s.stealEnergy) { // «Похищение энергии»: 2⚡ игрока — нам
                    const got = Math.min(s.stealEnergy, B.energy);
                    B.energy -= got;
                    B.eEnergy += got;
                    floatText(960, 840, `−${got}⚡`, 0xff5f4e);
                    floatText(960, 60, `+${got}⚡`, 0xffd98c);
                    punch(root.hud);
                    sfx("chpoc");
                }
                if (s.gainEnergy) { // «Заряд энергии» (wis303): +N⚡
                    const got = s.gainEnergy;
                    B.eEnergy += got;
                    floatText(960, 60, `+${got}⚡`, 0xffd98c);
                    punch(root.hud);
                    sfx("chpoc");
                }
                if (s.energyPerHand) { // «Цветение кристаллов»: +1⚡ за карту руки (сама не считается)
                    const got = Math.max(0, B.eHand.length - 1);
                    B.eEnergy += got;
                    floatText(960, 60, `+${got}⚡`, 0xffd98c);
                    punch(root.hud);
                    sfx("chpoc");
                }
                if (s.energyPerElemHand) { // «Круговорот энергии» (all323, W280): +1⚡ за каждую разную стихию других карт в руке (сама не считается)
                    const id323 = cardIdOf(def);
                    const got = cardsElemCount(B.eHand,
                        B.eHand.includes(id323) ? id323 : null);
                    B.eEnergy += got;
                    floatText(960, 60, `+${got}⚡`, 0xffd98c);
                    if (got) punch(root.hud);
                    sfx("chpoc");
                }
                if (s.energyPerTrap) { // «Поток маны»: +1⚡ за свою ловушку
                    const got = B.traps.e.length;
                    B.eEnergy += got;
                    floatText(960, 60, `+${got}⚡`, 0xffd98c);
                    if (got) punch(root.hud);
                    sfx("chpoc");
                }
                if (s.nextEnergy) { // «Медитация» (hw268, W78): +3⚡ в начале следующего хода (upkeep)
                    B.nextTurnEnergy.e += s.nextEnergy;
                    floatText(960, 60, `⏳ +${s.nextEnergy}⚡`, 0xffd98c);
                    punch(root.hud);
                    sfx("chpoc");
                }
                if (s.target === "tagPick") { // «Эксперименты» (wt271): метка
                    // цели → мин/макс среди меток ИИ. План (в т.ч. для гейта
                    // играбельности) — общий aiTagPickPlan (W105): приоритет
                    // — синхронизация «Сдвигов» к одновременному приходу
                    // Мозг называет метку и предел сам (aiAim, W359)
                    const t = A.aiAim;
                    const pick = t ? { col: t[0], row: t[1], tagKey: t[2], mm: t[3] }
                        : aiTagPickPlan();
                    if (pick) applyTagPick("e", pick);
                }
                if (s.debuffEnemyAtkAll) { // «Нехватка воздуха»: −N урона всем существам игрока
                    const n = s.debuffEnemyAtkAll;
                    for (const v of B.units) if (v.side !== "e" && v.def.type === "unit") {
                        v.bonusAtk = (v.bonusAtk || 0) - n;
                        punch(v.node);
                        const p = cellXY(v.col, v.row);
                        floatText(p.x, p.y - 39, `−${n}⚔`, 0xef9f8c);
                    }
                    recalcAuras();
                    sfx("chpoc");
                }
                if (s.massPurge) { // «Массовый психоз» (wis342, W346): все
                    // существа и постройки игрока теряют все способности и
                    // эффекты; за каждое потерянное — 1⚡ ИИ
                    let got = 0;
                    for (const v of B.units.slice()) {
                        if (v.side !== "p" || !B.units.includes(v)) continue;
                        if (v.def.type !== "unit" && v.def.type !== "building") continue;
                        got += purgeUnit(v, { labelKey: "card.wis342.name",
                            color: 0x8cd0ef, silentEmpty: true });
                    }
                    if (got > 0) {
                        B.eEnergy += got;
                        floatText(960, 60, `+${got}⚡`, 0xffd98c);
                        punch(root.hud);
                    }
                    sfx("chpoc");
                }
                if (s.iceSwarm) { // «Рой ледо-пикси»: Элементали 1/1 на случайные пустые клетки
                    iceSwarmSpawn("e", s.iceSwarm);
                    sfx("aqua");
                }
                if (s.fireSpirits) { // «Огнедухи» (str336, W326): два
                    // Элементаля 1/1 (жетон strElem) на случайные пустые клетки
                    iceSwarmSpawn("e", s.fireSpirits, "strElem");
                    sfx("aqua");
                }
                if (s.burnScript) { // «Горящая рукопись» (str337, W326):
                    // случайное заклинание руки — с «Сожжением» и бесплатно
                    // (гейт «есть другое заклинание» — в aiSpellPlayable)
                    burnScriptAct("e", cardIdOf(def));
                    return;
                }
                if (s.laySummon) { // «Молебен» (hon166): Человек 2/2 на случайную пустую клетку
                    if (laySummonSpawn("e")) sfx("aqua");
                }
                if (s.honorMuster) { // «Сборы в поход» (hon354, W429 — спека юзера):
                    // случайный призыв из колоды в случайную клетку, затем
                    // случайное заклинание из колоды, выбирающее существ, —
                    // выбирает это существо (гейт — aiSpellPlayable)
                    honorMusterAct("e");
                    return;
                }
                if (s.rebalance) { // «Снабжение» (hon170): у всех своих существ
                    // меньшая из характеристик ⚔/♥ становится равной большей
                    for (const v of B.units.slice()) {
                        if (v.side !== "e" || v.def.type !== "unit"
                            || v.curAtk === v.hp) continue;
                        const a = v.curAtk;
                        let dAtk = 0, dHp = 0;
                        if (a < v.hp) {
                            dAtk = v.hp - a;
                            v.bonusAtk = (v.bonusAtk || 0) + dAtk;
                            recalcAuras();
                        } else { dHp = a - v.hp; v.hp = a; }
                        const an = v.node.getChildByName("atk");
                        if (an) an.text = String(v.curAtk);
                        const hn = v.node.getChildByName("hp");
                        if (hn) hn.text = String(v.hp);
                        const vp = cellXY(v.col, v.row);
                        floatText(vp.x, vp.y - 60, "⇔", 0xffd98c);
                        punch(v.node);
                        onBuff(v, dAtk, dHp); // «Белая пуща» (W61)
                    }
                    sfx("chpoc");
                }
                if (s.aoeDmg) { // «Раскалённые обломки»: всем существам и постройкам игрока
                    const dmg = s.aoeDmg + altarBonus("e");
                    const fs = heroSpellBonus(def, "e", false, true); // первое уронное — всем ударам
                    // W381: удары по разным целям — с паузой 0.2с
                    const list = B.units.slice().filter((v) => v.side !== "e");
                    let ai = 0;
                    A.paceSeries(() => {
                        for (;;) {
                            if (ai >= list.length) return null;
                            const v = list[ai++];
                            if (!B.units.includes(v)) continue;
                            return { key: v, run: () => {
                                if (!B.units.includes(v)) return;
                                damageUnit(v, dmg + fs
                                    + (v.def.type === "unit"
                                        ? heroSpellBonus(def, "e", true) : 0),
                                    null, "rocket");
                            } };
                        }
                    }, { ctx: { hint: "mass", spell: true, castSide: "e",
                        src: A.curDmgSrc() }, finishSync: () => sfx("chpoc"),
                        finish: () => { sfx("chpoc"); refreshHud(); checkEnd(); } });
                }
                if (s.buffAllAtk) { // «Поднять стяги!»: +1 урона всем своим существам
                    for (const v of B.units) if (v.side === "e" && v.def.type === "unit") {
                        v.bonusAtk = (v.bonusAtk || 0) + s.buffAllAtk;
                        punch(v.node);
                        const p = cellXY(v.col, v.row);
                        floatText(p.x, p.y - 39, `+${s.buffAllAtk}⚔`, 0x9fd489);
                        onBuff(v, s.buffAllAtk, 0); // «Белая пуща» (W61)
                    }
                    recalcAuras();
                    sfx("chpoc");
                }
                if (s.forge) { // «Ковка оружия» (tim208): появившиеся в этот ход — +3⚔ (W363)
                    B.forge.e = { turn: B.turnNo, amt: s.forge };
                    for (const v of B.units) if (v.side === "e"
                        && v.def.type === "unit" && v.bornTurn === B.turnNo) {
                        v.bonusAtk += s.forge;
                        punch(v.node);
                        const p = cellXY(v.col, v.row);
                        floatText(p.x, p.y - 39, `+${s.forge}⚔`, 0x9fd489);
                        onBuff(v, s.forge, 0); // «Белая пуща» (W61)
                    }
                    recalcAuras();
                    sfx("chpoc");
                }
                if (s.sacrifice) { // «Жертвоприношение»: взрыв по соседям жертвы
                    const u = focus && focus.side === "e" && focus.def.type === "unit"
                        && spellAimable(focus) ? focus : aiSacrificePick();
                    if (u) {
                        aimOff(u);
                        const p = cellXY(u.col, u.row);
                        const uc = u.col, ur = u.row;
                        killUnit(u, null);
                        floatText(p.x, p.y - 45, "☠", 0xef9f8c);
                        // W381: соседи жертвы — по 0.2с между разными целями
                        const list = B.units.slice().filter((v) =>
                            Math.abs(v.col - uc) + Math.abs(v.row - ur) === 1);
                        let si = 0;
                        A.paceSeries(() => {
                            for (;;) {
                                if (si >= list.length) return null;
                                const v = list[si++];
                                if (!B.units.includes(v)) continue;
                                return { key: v, run: () => {
                                    if (!B.units.includes(v)) return;
                                    damageUnit(v, s.dmg, null, "rocket");
                                } };
                            }
                        }, { ctx: { hint: A.fxHint, spell: true,
                            castSide: "e", src: A.curDmgSrc() } });
                    }
                }
                if (s.beastBlast) { // «Взрыв твари» (dec150): жертва — жетон
                    // либо самый дешёвый размен; урон растёт от суммы ⚔+♥
                    let best = null, bs = -1e9;
                    for (const v of B.units) {
                        if (v.side !== "e" || v.def.type !== "unit") continue;
                        const sc = (v.curAtk || 0) + (v.hp || 0)
                            + (v.token ? 10 : 0) - aiThreat(v) * 0.5;
                        if (sc > bs) { bs = sc; best = v; }
                    }
                    if (focus && focus.side === "e" && focus.def.type === "unit") best = focus;
                    aimOff(best);
                    if (best) beastBlastCast("e", best);
                }
                if (s.darkExtract) { // «Извлечение тьмы» (dec153): жертва —
                    // жетон либо своё с максимумом суммы ⚔+♥ (она станет энергией)
                    let best = null, bs = -1e9;
                    for (const v of B.units) {
                        if (v.side !== "e" || v.def.type !== "unit") continue;
                        const sc = (v.curAtk || 0) + (v.hp || 0)
                            + (v.token ? 10 : 0);
                        if (sc > bs) { bs = sc; best = v; }
                    }
                    if (focus && focus.side === "e" && focus.def.type === "unit") best = focus;
                    aimOff(best);
                    if (best) {
                        const n = (best.curAtk || 0) + (best.hp || 0);
                        const p2 = cellXY(best.col, best.row);
                        killUnit(best, null);
                        floatText(p2.x, p2.y - 45, "☠", 0xef9f8c);
                        B.eEnergy += n;
                        floatText(960, 60, `+${n}⚡`, 0xffd98c);
                        punch(root.hud);
                        sfx("chpoc");
                    }
                }
                if (s.summonMark) { // «Гоблинская тату» (dstr296, W100): своё
                    // существо получает «Призыв N» (W337: N=2) — носитель
                    // покрепче (переживёт тик), руна/фокус уважаются
                    const own = spellTargets(B.units.filter((v) => v.side === "e"
                        && v.def.type === "unit"));
                    let best = own.slice().sort((a, b) =>
                        ((b.curAtk || 0) + (b.hp || 0))
                            - ((a.curAtk || 0) + (a.hp || 0))
                        || a.row - b.row)[0];
                    if (focus && own.includes(focus)) best = focus;
                    if (!best) return;
                    aimOff(best);
                    summonTarget(best, s.summonMark);
                }
                if (s.terrainScout) { // «Выбор местности» (dec156): лучшая постройка топ-6 — в руку
                    if (B.eDeck.length) deckLooked("e"); // «Ученик эльфов»
                    const top = aiTopCards(Math.min(s.terrainScout || 6, B.eDeck.length));
                    const fit = top.filter((m) => CARDS[m.id]
                        && CARDS[m.id].type === "building");
                    const best = seen(fit)
                        || fit.sort((a, b) => aiCardPower(CARDS[b.id]) - aiCardPower(CARDS[a.id]))[0];
                    if (best) {
                        B.eDeck.splice(best.j, 1);
                        B.eHand.push(best.id);
                        floatText(960, 60, "⤒ " + GAME_LOC.t(`card.${best.id}.name`), 0xb7d0ef);
                        sfx("chpoc");
                    }
                }
                if (s.bloodMoon) { // «Кровавая луна» (dec160): жизни базы — в энергию, базе оставляем 2♥
                    // W144: запас базы стал ключом holdMoonKeep
                    const n = Math.min(s.bloodMoon || 3, B.enemyBase - AI_W.holdMoonKeep);
                    if (n >= 1) {
                        loseLife("e", n); // «потратьте» — потеря жизней, не урон (dec160);
                        // заодно флаг dec329 и +1/+1 «Голодным духам» (dec328)
                        B.eEnergy += n;
                        floatText(960, 240, `−${n}♥ +${n}⚡`, 0xef9f8c);
                        punch(root.hud);
                        sfx("chpoc");
                    }
                }
                if (s.abyssDeal) { // «Сделка с бездной» (dec329): ИИ берёт
                    // максимум карт, но базу ниже запаса не роняет (как
                    // «Кровавая луна», holdMoonKeep); скидка «жизни в этот
                    // ход уже терялись» уменьшает цену, а не добор
                    const disc = B.lifeLost && B.lifeLost.e ? 1 : 0;
                    const room = B.enemyBase - AI_W.holdMoonKeep + disc;
                    const n = Math.max(0, Math.min(s.abyssDeal || 3, room));
                    if (n >= 1) {
                        drawEnemy(n); // сначала карты
                        const cost = Math.max(0, n - disc);
                        if (cost > 0) {
                            loseLife("e", cost); // «потеряйте столько же жизней»
                            floatText(960, 240, `−${cost}♥`, 0xef9f8c);
                        }
                        floatText(960, 190, `+${n} ⤴`, 0xc9a0ef);
                        sfx("chpoc");
                        refreshHud();
                    }
                }
                if (s.mindControl) { // «Тёмный контроль» (dec134): забираем
                    // самое опасное существо игрока (реальные ценнее жетонов),
                    // платя 2♥ базы
                    let best = spellTargets(B.units.filter((v) => v.side === "p"
                        && v.def.type === "unit"))
                        .sort((a, b) => (aiThreat(b) - aiThreat(a))
                            || ((a.token ? 1 : 0) - (b.token ? 1 : 0)))[0];
                    if (focus && focus.side === "p" && focus.def.type === "unit"
                        && spellAimable(focus)) best = focus;
                    if (!best) return;
                    aimOff(best);
                    damageBase("e", s.mindControl, { x: 960, y: 240, fill: 0xff8f6e });
                    best.side = "e"; // как собственный призыв: марши/атаки по новой стороне
                    flipVisual(best); // разворот спрайта и командная тень (W423, юзер): как у игрока
                    recalcAuras();
                    const p2 = cellXY(best.col, best.row);
                    floatText(p2.x, p2.y - 78, "⇄", 0xc9a0ef);
                    fxEvent("seal", { x: p2.x, y: p2.y - 8, color: 0xc9a0ef, scale: 0.85 });
                    punch(best.node);
                    sfx("chpoc");
                }
                if (s.lightAura) { // «Аура света» (hon199): световая метка на
                    // своё существо — на то, у которого больше соседей-врагов
                    // (свету есть кого жечь в конце хода); при равенстве —
                    // опаснейшее
                    const own = spellTargets(B.units.filter((v) => v.side === "e"
                        && v.def.type === "unit" && !v.lightAura));
                    let best = null, bs = -1;
                    for (const v of own) {
                        const foes = B.units.filter((w) => w.side !== "e"
                            && w.def.type === "unit"
                            && Math.abs(w.col - v.col) + Math.abs(w.row - v.row) === 1);
                        const sc = foes.length * 10 + aiThreat(v);
                        if (sc > bs) { bs = sc; best = v; }
                    }
                    if (focus && own.includes(focus)) best = focus;
                    if (best) {
                        aimOff(best);
                        best.lightAura = true;
                        const mark = markNode("auraMark", "aura", -36, -54);
                        best.node.addChild(mark);
                        const ap = cellXY(best.col, best.row);
                        floatText(ap.x, ap.y - 60, "☀", 0xffe9b0);
                        punch(best.node);
                        sfx("chpoc");
                    }
                }
                if (s.counterStrike) { // «Наделение контрударом» (hon335):
                    // метка своему существу без неё — лучшему по угрозе и
                    // запасу жизней (атакующий получит свою атаку плюс защиту)
                    const own = spellTargets(B.units.filter((v) => v.side === "e"
                        && v.def.type === "unit" && !v.counterStrike));
                    let best = own.slice().sort((a, b) =>
                        ((aiThreat(b) + b.hp * 0.5)
                            - (aiThreat(a) + a.hp * 0.5))
                        || a.row - b.row)[0];
                    if (focus && own.includes(focus)) best = focus;
                    if (best) {
                        aimOff(best);
                        addCounterStrike(best);
                    }
                }
                if (s.insight) { // «Заслуженный урок» (wis344, W346): «Прозрение»
                    // своему существу без метки — тому, кто скорее получит урон
                    // (ближе к базе игрока = больше row, крепче и опаснее)
                    const own = spellTargets(B.units.filter((v) => v.side === "e"
                        && v.def.type === "unit" && !v.insight && B.units.includes(v)));
                    const best = own.slice().sort((a, b) =>
                        ((aiThreat(b) + (b.hp || 0) * 0.4 + (b.row || 0) * 0.2)
                            - (aiThreat(a) + (a.hp || 0) * 0.4 + (a.row || 0) * 0.2))
                        || b.row - a.row)[0];
                    if (focus && own.includes(focus)) {
                        aimOff(focus);
                        addInsight(focus);
                    } else if (best) {
                        aimOff(best);
                        addInsight(best);
                    }
                }
                if (s.baseHit) { // «Бросок валуна»: своё сильнейшее бьёт базу героя — это его атака
                    const own = spellTargets(B.units.filter((v) => v.side === "e"
                        && v.def.type === "unit"))
                        .slice().sort((a, b) => (b.curAtk - a.curAtk) || (b.row - a.row));
                    const u = focus && own.includes(focus) ? focus : own[0];
                    if (u) { aimOff(u); baseHit("e", u); triggerAttackTraps(u); }
                }
                if (s.buildingStrike) { // «Вандализм» (str352, W425): своё существо бьёт случайную вражескую постройку
                    const own = spellTargets(B.units.filter((v) => v.side === "e"
                        && v.def.type === "unit"))
                        .slice().sort((a, b) => (b.curAtk - a.curAtk) || (b.row - a.row));
                    const u = focus && own.includes(focus) ? focus : own[0];
                    if (u) { aimOff(u); buildingStrike(u); }
                }
                // «Обращение потока» (grw350, W391): герой ИИ получает на бой
                // способность героя игрока в дополнение к своей
                if (s.copyHeroAbility) heroCopyAbilityAct("e");
                if (s.draw) drawEnemy(s.draw);
                if (s.drawPerElemDiscard) { // «Все знания» (all324, W280): 1 карта за каждую разную стихию других карт в сбросе ИИ
                    // карта в руке — в сбросе только другие карты (копии
                    // считаются); при повторе из сброса одна копия пропускается
                    const got = cardsElemCount(B.eDiscard,
                        B.eHand.includes(cardIdOf(def)) ? null : cardIdOf(def));
                    if (got) drawEnemy(got);
                    floatText(960, 190, `+${got} ⤴`, 0xc9a0ef);
                    sfx("chpoc");
                }
                // «Прорыв аномалий» (tim345, W378 — спека юзера): 1 урон
                // случайному врагу за каждую единицу своих «Сдвига»/«Возврата»
                if (s.anomalyBreak) anomalyBreakCast("e");
                // «Добыча кристаллов» (tim211): +1⚡ за каждую единицу
                // «Сдвига» своих ждущих карт (значков на клетках)
                if (s.crystalHarvest) {
                    let n = 0;
                    for (const d2 of (B.delayed ? B.delayed.e : []))
                        n += Math.max(0, d2.left);
                    if (n > 0) {
                        B.eEnergy += n;
                        floatText(960, 190, `+${n}⚡`, 0xffd98c);
                        sfx("chpoc");
                    }
                }
                // «Временная петля» (tim229): после этого хода враг играет
                // ещё раз — флаг тратится в конце enemyTurn
                if (s.extraTurn) {
                    B.extraTurn.e = true;
                    floatText(960, 430,
                        "⏳ " + GAME_LOC.t("time.loop.extra"), 0xc9a0ef);
                    fxEvent("seal", { x: 960, y: 430, color: 0xc9a0ef, scale: 1.4 });
                    sfx("chpoc");
                }
                // «Царский совет» (tim230): все жетоны ловушек ИГРОКА
                // снимаются с поля боя (клеточные и руны-жетоны)
                if (s.trapSweep) {
                    const swept = B.traps.p.length;
                    B.traps.p = [];
                    redrawTraps();
                    for (let i = 0; i < Math.min(swept, 3); i++)
                        fxEvent("seal", { x: 960 + (i - 1) * 140, y: 660,
                            color: 0x8a5ab0, scale: 0.9 });
                    floatText(960, 600,
                        "✕ " + GAME_LOC.t("time.sweep.done"), 0xef9f8c);
                    sfx("mine");
                }
                // «Управление временем» (tim223): лучший жетон и направление
                // выбрал aiTokenPick (гейт проверил, что есть что менять)
                if (s.tokenShift) {
                    const pick = aiTokenPick();
                    if (pick) {
                        applyTokenShift("e", pick);
                        const pp = cellXY(pick.col, pick.row);
                        floatText(pp.x, pp.y - 108,
                            GAME_LOC.t(`card.${cardIdOf(def)}.name`), 0xc9a0ef);
                    }
                }
                // «Запутать руны»: ОБЕ руки в сброс, по 3 карты (спека: «вы и
                // противник»; раньше сбрасывалась только своя — баг юзера).
                // При прямом розыгрыше карта ещё в руке — её оставляем, aiPlay
                // уберёт её сам (fromHand); при повторе/руне карты в руке нет.
                if (s.discardHandDraw)
                    confuseRunes("e", s.discardHandDraw,
                        fromHand ? cardIdOf(def) : null);
                // «Мозговой штурм» (tim206): сброс ВСЕЙ руки и добор столько
                // же +1. Карта при прямом розыгрыше ещё в руке (fromHand —
                // aiPlay уберёт её сам, как у «Запутать руны»)
                if (s.brainstorm)
                    discardHandDraw("e", B.eHand.length + (fromHand ? 2 : 1),
                        fromHand ? cardIdOf(def) : null);
                if (s.search) { // «Поиск рун»: из ВЕРХНИХ N заклинаний — лучшее в руку
                    const rule = aiSearchSpell(s.search);
                    const k = seen(aiTopCards(s.search), "spell") || rule;
                    if (k) { B.eDeck.splice(k.j, 1); B.eHand.push(k.id); }
                }
                if (s.searchUnit) { // «Рунное гадание»: из верхних N призывов — лучший
                    const rule = aiSearchUnit(s.searchUnit);
                    const k = seen(aiTopCards(s.searchUnit), "unit") || rule;
                    if (k) { B.eDeck.splice(k.j, 1); B.eHand.push(k.id); }
                }
                if (s.seek) { // «Поиск знаний»: лучшие `seekPicks` из верхних N — в руку
                    const k = Math.min(s.seek, B.eDeck.length);
                    const top = k ? B.eDeck.splice(B.eDeck.length - k, k) : [];
                    if (top.length) deckLooked("e"); // «Ученик эльфов»
                    const want = Math.min(s.seekPicks || 1, top.length);
                    const call = A.aiAim ? A.aiAim.slice() : []; // названные мозгом — первыми
                    const ranked = top.map((id, i) => {
                        const c = call.indexOf(id);
                        if (c >= 0) call.splice(c, 1);
                        return { id, i, sc: aiCardPower(CARDS[id]) + (c >= 0 ? 1e3 : 0) };
                    }).sort((a, b) => (b.sc - a.sc) || (b.i - a.i));
                    const take = new Set();
                    for (const x of ranked.slice(0, want)) { take.add(x.i); B.eHand.push(x.id); }
                    for (let i = 0; i < top.length; i++) if (!take.has(i)) B.eDeck.push(top[i]);
                    if (want) sfx("chpoc");
                }
                if (s.timeSearch) { // «Поиск во времени»: лучшая карта со
                    // «Сдвигом»/«Возвратом» из верхних N — в руку (гейт уже
                    // проверил, что такая там есть)
                    const k = Math.min(s.timeSearch, B.eDeck.length);
                    const top = k ? B.eDeck.splice(B.eDeck.length - k, k) : [];
                    if (top.length) deckLooked("e"); // «Ученик эльфов»
                    const fit = top.map((id, i) => ({ id, i }))
                        .filter((x) => { const d = CARDS[x.id];
                            return d && (d.delay || d.returnN); });
                    if (fit.length) {
                        const k2 = seen(fit) || fit.sort((a, b) =>
                            aiCardPower(CARDS[b.id]) - aiCardPower(CARDS[a.id]) || b.i - a.i)[0];
                        B.eHand.push(k2.id);
                        top.splice(k2.i, 1);
                        sfx("chpoc");
                    }
                    B.eDeck.push(...top); // остаток — наверх колоды в прежнем порядке
                }
                if (s.grim) { // «Гримуар инея»: тип называют, НЕ видя карт (как
                    // игрок, W359): мозг или правило — какого в колоде больше
                    const many = {};
                    for (const id of B.eDeck) many[CARDS[id].type] = (many[CARDS[id].type] || 0) + 1;
                    const want = A.aiAim ? A.aiAim[0]
                        : ["unit", "spell", "trap", "building"].reduce((a, b) =>
                            ((many[b] || 0) > (many[a] || 0) ? b : a));
                    const k = Math.min(s.grim, B.eDeck.length);
                    const top = k ? B.eDeck.splice(B.eDeck.length - k, k) : [];
                    if (top.length) deckLooked("e"); // «Ученик эльфов»
                    const rest = top.filter((id) => CARDS[id].type !== want);
                    B.eHand.push(...top.filter((id) => CARDS[id].type === want));
                    B.eDiscard.push(...rest);
                    noteDiscard(rest.length, "e", rest, "discard"); // «Болотная слизь»
                    sfx("chpoc");
                }
                if (s.discardPick) { // «Варка зелий»: лучшее заклинание сбросов — в руку
                    const pick = (disc) => disc
                        .filter((id) => CARDS[id] && CARDS[id].type === "spell" && id !== "grw23")
                        .map((id) => ({ id, sc: aiCardPower(CARDS[id])
                            + (aiSpellPlayable(CARDS[id]) ? 1 : 0) }))
                        .sort((a, b) => b.sc - a.sc)[0];
                    const own = pick(B.eDiscard), foe = pick(B.discard);
                    // своё ближе; чужое берём, только если заметно сильнее
                    // W144: буфер стал ключом panelBrewOwnK
                    const k = A.aiAim ? { id: A.aiAim[0] }
                        : own && (!foe || own.sc + AI_W.panelBrewOwnK >= foe.sc)
                            ? own : foe;
                    if (k) {
                        const disc = B.eDiscard.includes(k.id) ? B.eDiscard : B.discard;
                        disc.splice(disc.indexOf(k.id), 1);
                        B.eHand.push(k.id);
                        B.scorch.e.add(k.id); // сожжётся после розыгрыша
                        A.recalcAuras(); // «Каток» (tim236): сброс стал короче
                    }
                }
                if (s.excavate) { // «Раскопки»: W105 (юзер) — сперва
                    // ПЕРЕЗАГРУЗКА важной раненой постройки (та же/дороже из
                    // сброса встанет с полными жизнями), иначе прежний
                    // обмен: худшая своя → лучшая постройка сброса
                    const own = B.units.filter((v) => v.side === "e" && v.def.type === "building");
                    const fullHp = (v) => (CARDS[cardIdOf(v.def)] || { hp: 0 }).hp;
                    let out = null, backId = null;
                    if (focus && own.includes(focus)) { // постройку назвал мозг
                        backId = B.eDiscard.filter((x) => CARDS[x]
                            && CARDS[x].type === "building")
                            .sort((a, b) => aiCardPower(CARDS[b]) - aiCardPower(CARDS[a]))[0];
                        if (backId) { out = focus; aimOff(out); }
                    }
                    const hurt = out ? [] : own
                        .filter((v) => aiDangerBld(v.def) > 0 && fullHp(v) - v.hp >= 2)
                        .sort((a, b) => aiDangerBld(b.def) - aiDangerBld(a.def)
                            || (fullHp(b) - b.hp) - (fullHp(a) - a.hp));
                    for (const v of hurt) {
                        const id = cardIdOf(v.def);
                        const cands = B.eDiscard.filter((x) => CARDS[x]
                            && CARDS[x].type === "building"
                            && (x === id || CARDS[x].cost >= v.def.cost));
                        if (!cands.length) continue;
                        // та же карта — точная перезагрузка; иначе самая дорогая
                        backId = cands.includes(id) ? id
                            : cands.sort((a, b) => CARDS[b].cost - CARDS[a].cost)[0];
                        out = v;
                        break;
                    }
                    if (!out) { // апгрейд худшей (прежнее поведение)
                        const sorted = own.slice()
                            .sort((a, b) => aiCardPower(a.def) - aiCardPower(b.def));
                        const cand = sorted[0];
                        const best = B.eDiscard.filter((x) => CARDS[x]
                            && CARDS[x].type === "building")
                            .sort((a, b) => aiCardPower(CARDS[b])
                                - aiCardPower(CARDS[a]))[0];
                        if (cand && best
                            && aiCardPower(CARDS[best]) > aiCardPower(cand.def)) {
                            out = cand;
                            backId = best;
                        }
                    }
                    if (out && backId) {
                        const cell = { col: out.col, row: out.row };
                        removeUnit(out); // в сброс без каскадов смерти
                        recalcAuras();
                        B.eDiscard.push(cardIdOf(out.def));
                        noteDiscard(1, "e", [cardIdOf(out.def)]);
                        B.eDiscard.splice(B.eDiscard.indexOf(backId), 1);
                        addUnit("e", backId, cell.col, cell.row);
                        sfx("chpoc");
                    }
                }
                if (s.journey) { // «Глубокое путешествие»: лучший призыв из верхних N — бесплатно
                    // «Ловушка-пузырь» (wis119) игрока: карту существа под
                    // пузырём не призываем (спека юзера) — она уйдёт в rest
                    const rule = aiSummonPick(s.journey, (id) =>
                        !bubbleBlocked("e", id)); // выбор ДО изъятия карт
                    const chosen = seen(aiTopCards(s.journey).filter((m) =>
                        !bubbleBlocked("e", m.id)), "unit") || rule;
                    const k = Math.min(s.journey, B.eDeck.length);
                    const top = k ? B.eDeck.splice(B.eDeck.length - k, k) : [];
                    const chosenId = chosen ? chosen.id : null;
                    const rest = top.slice(); // вторая такая же карта остаётся
                    if (chosenId) rest.splice(rest.lastIndexOf(chosenId), 1);
                    if (rest.length) {
                        const r = (Math.random() * rest.length) | 0;
                        B.eHand.push(rest[r]); // одна случайная — в руку (по правилу карты)
                        for (let i = 0; i < rest.length; i++) if (i !== r) B.eDiscard.push(rest[i]);
                        noteDiscard(rest.length - 1, "e",
                            rest.filter((_, i) => i !== r), "discard"); // «Болотная слизь»
                    }
                    if (chosenId) {
                        // клетка призыва — теми же правилами связок, что и обычный
                        // призыв ИИ (лагерь/костёр рядом, передний ряд, колонка без своих)
                        const spot = aiUnitSpot(CARDS[chosenId]);
                        if (!spot) B.eHand.push(chosenId); // поле забито — карта хотя бы в руку
                        else if (counterTrapConsume("p", "counterSummon")) {
                            // «Отмена призыва» игрока: карта — в сброс
                            B.eDiscard.push(chosenId);
                            noteDiscard(1, "e", [chosenId]);
                            const p = cellXY(spot[0], spot[1]);
                            floatText(p.x, p.y - 60,
                                "✕ " + GAME_LOC.t(`card.${chosenId}.name`), 0x8cd0ef);
                        } else addUnit("e", chosenId, spot[0], spot[1]);
                    }
                }
                if (s.brew) { B.brewCasts = (B.brewCasts || 0) + 1; refreshBrewBadges(); }
                } finally {
                    if (!A.paceOff) A.paceEnd();
                }
            };
        }
    };
})();
