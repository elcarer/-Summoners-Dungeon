// СИСТЕМА КВЕСТОВ И ДИАЛОГОВ — линейка «Путь призывателя» (W30, юзер).
// Цепочка заданий живёт в ЗАБЕГЕ (G.quests, сейв sd_run). Задания
// ВЫДАЁТ NPC «Старина Глом» в городе (talkTo — вызов из объекта npc в
// городе): автозапуск анонса при входе в мир/подземелье убран. Окно
// награды по-прежнему открывается ПОСЛЕ экрана трофея (pending = квест
// выполнен, ждёт получения — переживает даже перезапуск на экране
// трофея). Диалоги модальные: пока открыт, герой стоит (ctx.questModal
// глушит оси и триггеры мира/подземелья).
// W31 (юзер): выдача — как в визуальных новеллах. Реплики печатаются
// ПОБУКВЕННО одна за другой; портрет квестодателя слева, портрет героя
// справа у текстового окна; тап — допечатать/дальше. После реплик —
// панель задания: в шапке НАЗВАНИЕ квеста (не «новое задание»), краткий
// текст, цель, награда и кнопки «Принять»/«Отказаться» (кнопки под
// текстом, в own зоне — правка бага перекрытия). Окно просмотра
// активного задания — та же панель + чекбокс стрелки-указателя цели
// (стрелка рисуется в мире, world.js, настройка G.settings.questArrow).
// Портреты: NPC images/npc/glom.png (арт кладёт юзер; файла нет —
// силуэт, не падает; при добавлении арта включить в предзагрузку
// main.js — там уже guarded-загрузка), герой images/heroes/<img>.png
// (грузится всегда).
// W32 (юзер): награда q1 — 4 ОБЫЧНЫЕ карты стихии героя только в
// КОЛЛЕКЦИЮ (колоду до гейта арки 16 игрок собирает сам в редакторе),
// в окне награды — ряд этих карт с ховер-зумом (cardZoomer, W20).
// W218 (юзер): тексты переписаны под лор (docs/lore.md) — Глом теперь
// сумасшедший старик-исследователь подземелий. В текстах Глома зашиты
// числа механики: арка своего данжа 16 карт и +1 за этаж (6 этажей,
// на дно — 21), двухцветные 24 и +2 (3 этажа, на 3-й — 28) плюс плата
// за открытие при первом входе — по ресурсу каждой из двух стихий
// (W219/W220), Карта сокровищ — на месте хозяина последнего этажа.
// Меняешь caveDeckFor, maxFloor, caveOpen/caveResOk (world.js) или
// спавн карты — правь и quest.* в locRu/locEn.
// W229 (юзер): начало финальной линейки — контакт с мировым драконом
// (Акралон/Матузорг) открывает диалог «В бой!»/«Отказаться»; победа
// начинает квест q7 «Звезда», после экрана трофея дракон прощается и
// улетает за край карты навсегда. Цепочка Глома (q1–q6) не ломается:
// если она ещё не закрыта, q7 ждёт в finalPending и включается после
// награды за q6.
// W233 (юзер): победа над ОБОИМИ драконами (в любом порядке) закрывает q7
// и открывает q8 «Путь звезды» — найти вход в финальное подземелье. Квест
// виден в свитке Глома; после прощания второго дракона один раз всплывает
// окно нового задания (notice). Вход (Лестница звезды) world.js ставит в
// случайную доступную точку мира, на мини-карте его нет — путь к нему
// показывает Лучевой компас (награда за босса на последнем этаже подземелья).
// W396 (юзер): правда Таннара выслушана — открывается q10 «Победа над
// Шестиглавым» (startSix): налёты, города и концовка — sixHead.js и world.js;
// здесь — квест и разговор с головами перед боем (sixTalk).
// W402 (юзер): хозяева шести одноцветных подземелий, побеждённые на дне,
// говорят с героем после экрана трофея (bossTalk) — намёки на правду о
// Таннаре и драконах.
(function () {
    // kind: "wild" — победы над БРОДЯЧИМИ отрядами открытого мира
    // (счётчик kills), "win" — победа над любым врагом подземелья своей
    // фракции, "boss" — над Боссом этажа там же, "final" — чек-лист:
    // дно (последний этаж) + хозяин ямы (босс последнего этажа) +
    // драфт «Карта сокровищ» (markDraft из старта драфта).
    // W92 (юзер): продолжение после «Дна» — двухцветные подземелья:
    // "multiEnter" — вход в ЛЮБОЕ из них (elems у CAVES; onCaveEnter
    // из world.enterCave после гейтов колоды/ресурсов), "multiBoss" —
    // победа над боссом последнего (3-го) этажа любого из них.
    const QUESTS = [
        { id: "q1", kind: "wild", kills: 3, gold: 10, cards: 4 },
        { id: "q2", kind: "win", gold: 15 },
        { id: "q3", kind: "boss", gold: 25 },
        { id: "q4", kind: "final", gold: 50, rare: true, epilog: true },
        { id: "q5", kind: "multiEnter", gold: 20 },
        // W218: последний квест цепочки — с прощальным эпилогом Глома
        { id: "q6", kind: "multiBoss", gold: 50, epilog: true },
        // W229 (юзер): финальная линейка — квест «Звезда» после победы
        // над мировым драконом. Глом его не выдаёт, nextOf(q6) к нему НЕ
        // ведёт: включается только победой (startFinalQuest).
        { id: "q7", kind: "dragonStar", gold: 0 },
        // W233 (юзер): оба дракона побеждены — найти вход «Путь звезды».
        // W238: выполняется входом в подземелье (onCaveEnter "star")
        { id: "q8", kind: "starPath", gold: 0 },
        // W238 (спека юзера): Глом в «предбаннике» «Пути звезды»
        // рассказывает о Таннаре и выдаёт шесть испытаний стихий —
        // победы над Учителями 2-го этажа (бой — только «простым»
        // героем). Выдан — открыт спуск на 2-й этаж; выполнен — открыт
        // спуск к Таннару (3-й этаж — со спекой юзера)
        { id: "q9", kind: "starTrials", gold: 0 },
        // W396 (юзер): финальный босс. Выдаёт правда Таннара (startSix),
        // закрывает победа над Шестиглавым (finishSix)
        { id: "q10", kind: "sixHead", gold: 0 },
    ];
    const FINAL = "q7";
    const STAR = "q8";
    const TRIALS = "q9";
    const SIX = "q10";
    const nextOf = (id) => {
        const i = QUESTS.findIndex((q) => q.id === id);
        if (i < 0 || i + 1 >= QUESTS.length) return null;
        const next = QUESTS[i + 1].id;
        // q7/q8 — не «следующие у Глома», а финальная линия от драконов;
        // q10 — от Таннара (W396)
        return next === FINAL || next === STAR || next === SIX ? null : next;
    };

    // Состояние на новый забег: первый квест активен и ещё не взят —
    // его выдаёт Глом в городе при первом разговоре
    function fresh() {
        return {
            active: QUESTS[0].id, done: {}, announced: false, pending: null,
            progress: {}, finalPending: false, notice: null,
        };
    }
    // Подъём из сейва: null — квесты явно выключены (профиль без квестов).
    // W60 (юзер): цепочка Глома даётся и выполняется СТРОГО последовательно
    // с первого квеста; активным может быть только валидный id или null.
    // Некорректное/отсутствующее состояние — новый забег с первого квеста
    function revive(saved) {
        if (saved === null) return null;
        if (!(saved && typeof saved === "object")
            || !(QUESTS.some((q) => q.id === saved.active) || saved.active === null))
            return fresh();
        return {
            active: saved.active,
            done: saved.done && typeof saved.done === "object" ? { ...saved.done } : {},
            announced: saved.announced === true,
            pending: QUESTS.some((q) => q.id === saved.pending) ? saved.pending : null,
            progress: saved.progress && typeof saved.progress === "object"
                ? { ...saved.progress } : {},
            finalPending: saved.finalPending === true,
            notice: QUESTS.some((q) => q.id === saved.notice) ? saved.notice : null,
        };
    }

    function caveOfElem(elem) {
        const CAVES = globalThis.GAME_DATA.CAVES;
        return Object.keys(CAVES).find((k) => CAVES[k].elem === elem) || "gob";
    }
    // ── Финальная линейка (W229) ────────────────────────────────────────
    // Победа над мировым драконом запускает q7 «Звезда». Квест Глома
    // (q1–q6) не прерывается: если он ещё активен, финальный ждёт в
    // finalPending и включится после награды за q6 (buildFinal). Игрок
    // увидит его в свитке заданий (HUD-руна / разговор с Гломом).
    // W233: побеждены ли ВСЕ мировые драконы (реестр world.bossKilled)
    function dragonsDone(G) {
        const B = globalThis.GAME_DATA.WORLD_BOSSES || [];
        const K = (G.world && G.world.bossKilled) || {};
        return B.length > 0 && B.every((e) => K[e]);
    }
    // какой квест финальной линии сейчас положен: оба дракона — q8, иначе q7
    const finalId = (G) => (dragonsDone(G) ? STAR : FINAL);
    // включить положенный квест финальной линии (место квеста свободно):
    // q8 закрывает q7 и один раз показывает окно нового задания (notice)
    function activateFinal(G) {
        const want = finalId(G);
        if (want === STAR) {
            G.quests.done[FINAL] = true;
            G.quests.notice = STAR;
        }
        G.quests.active = want;
        G.quests.announced = true; // задание даёт дракон, не Глом
        G.quests.finalPending = false;
        return want;
    }
    function startFinalQuest(G) {
        if (!G.quests) return false;
        const Q = G.quests;
        const want = finalId(G);
        if (Q.done[want]) return false;
        if (Q.active === want) {
            Q.announced = true; // уже идёт — просто не «теряем» его
            return true;
        }
        if (!Q.active || Q.active === FINAL) {
            // свободно или идёт «Звезда», а второй дракон только что пал —
            // W233: q7 выполнен, дальше «Путь звезды»
            activateFinal(G);
        } else if (!Q.finalPending) {
            Q.finalPending = true; // ждёт конца цепочки Глома
        }
        if (G.saveRun) G.saveRun();
        return true;
    }
    // ── Шестиглавый (W396) ──────────────────────────────────────────────
    // Правда Таннара выслушана: квест q10 и налёты (GAME_SIX.start). Место
    // свободно всегда — к Таннару ведёт только закрытый q9
    function startSix(G) {
        globalThis.GAME_SIX.start(G);
        const Q = G.quests;
        if (!Q || Q.done[SIX] || Q.active === SIX) return false;
        Q.active = SIX;
        Q.announced = true;
        Q.notice = SIX;
        return true;
    }
    // победа над ним (GAME_SIX.win): квест закрыт без окна награды — её
    // место занимает концовка игры
    function finishSix(G) {
        const Q = G.quests;
        if (!Q) return;
        Q.done[SIX] = true;
        if (Q.active === SIX) Q.active = null;
        if (Q.notice === SIX) Q.notice = null;
    }
    // открыт ли «Путь звезды» (квест идёт или выполнен) — world.js ставит вход
    function starPathOpen(G) {
        return !!(G && G.quests && (G.quests.active === STAR
            || (G.quests.done && G.quests.done[STAR])));
    }
    // W238: Учителя испытаний «Пути звезды» — энкаунтеры 2-го этажа
    // (MOB_TABLES.star: таблица для пула лиги, порядок — колесо стихий)
    function starTeachers() {
        const T = globalThis.GAME_DATA.MOB_TABLES.star;
        return (T && T[1]) || [];
    }
    // W238: выслушан ли Глом «предбанника» — q9 выдан или выполнен:
    // открыт спуск с 1-го этажа «Пути звезды» (dungeon.js)
    function starTrialsOpen(G) {
        const Q = G && G.quests;
        return !!(Q && ((Q.active === TRIALS && Q.announced)
            || (Q.done && Q.done[TRIALS])));
    }
    // имя дракона для окна диалога (enc.akralon.title / enc.matuzorg.title)
    function dragonTitle(enc) {
        const D = globalThis.GAME_DATA;
        const heroId = D.ENCOUNTERS[enc] && D.ENCOUNTERS[enc].hero;
        return heroId ? globalThis.GAME_UI.foeTitle(heroId)
            : GAME_LOC.t("dragon.name");
    }
    // Имя босса подземелья фракции игрока — подстановка в текст квеста.
    // «Самый страшный враг» — босс данжа; у данжа БЕЗ босса — герой
    // верхнего этажа (резерв на будущие данжи; прежде имя подставлялось
    // пустым — «…по имени .», баг юзера)
    function bossName(G) {
        const D = globalThis.GAME_DATA;
        const cave = caveOfElem(G.elem);
        const info = D.CAVES[cave];
        let encId = info && info.boss;
        if (!encId && info) {
            const mobs = (D.MOB_TABLES && D.MOB_TABLES[cave]) || D.FLOOR_MOBS;
            const top = mobs[Math.min(info.maxFloor || 1, mobs.length) - 1];
            encId = top && top[0];
        }
        const hero = encId && D.ENCOUNTERS[encId] ? D.ENCOUNTERS[encId].hero : null;
        return hero ? globalThis.GAME_UI.foeTitle(hero) : "";
    }
    // Название подземелья фракции игрока (W218) — {cave} в текстах Глома:
    // игрок сразу видит, в какую арку идти. Ключи названий — worldGen
    function caveName(G) {
        const info = globalThis.GAME_DATA.CAVES[caveOfElem(G.elem)];
        const WG = globalThis.GAME_WORLDGEN;
        const key = info && WG && WG.ELEM_CAVE_LABEL
            ? WG.ELEM_CAVE_LABEL[info.elem] : null;
        return key ? GAME_LOC.t(key) : "";
    }
    // Подстановки: у всех — {boss} (хозяин данжа своей стихии) и {cave}
    // (его название); q1 — счётчик побед, q4 — чек-лист «дно/хозяин/драфт»
    // (+/−), q5 — текущий размер колоды (W92)
    function questVars(G, q) {
        const P = (G.quests && G.quests.progress) || {};
        const v = { boss: bossName(G), cave: caveName(G) };
        if (q.id === "q1") v.n = Math.min(P.wildKills || 0, q.kills || 3);
        if (q.id === "q5") v.n = Math.min(G.deck ? G.deck.length : 0, 24);
        if (q.id === "q4") {
            v.b1 = P.bottom ? "+" : "-";
            v.b2 = P.finalBoss ? "+" : "-";
            v.b3 = P.draft ? "+" : "-";
        }
        // W238: испытания «Пути звезды» — счёт и чек-лист по стихиям
        // (ключ подстановки — id Учителя: {starStr} … {starDec})
        if (q.id === TRIALS) {
            const won = P.trials || {};
            const all = starTeachers();
            v.n = all.filter((e) => won[e]).length;
            v.total = all.length;
            for (const e of all) v[e] = won[e] ? "+" : "-";
        }
        // W396: счёт сожжённых городов (всего — когда карта уже известна)
        if (q.id === SIX) {
            const n = globalThis.GAME_SIX.counts(G);
            v.burned = GAME_LOC.t(n.total ? "six.count" : "six.countN", n);
        }
        return v;
    }
    function questText(G, q) {
        return GAME_LOC.t(`quest.${q.id}.text`, questVars(G, q));
    }
    function questGoal(G, q) {
        return GAME_LOC.t(`quest.${q.id}.goal`, questVars(G, q));
    }
    // Название задания (шапка диалога вместо «НОВОЕ ЗАДАНИЕ», W31)
    function questName(q) {
        return GAME_LOC.t(`quest.${q.id}.name`);
    }

    const finalDone = (P) => !!(P.finalBoss && P.draft);

    // Реплики квеста: loc-список "кто|текст" (кто = glom|hero). Подстановки
    // questVars ({boss}, {cave}…) — здесь: arr() локализации без
    // интерполяции. Пустой список (будущие квесты без реплик) — одна
    // реплика Глома с текстом
    function questLines(G, q, key) {
        const vars = questVars(G, q);
        const fill = (s) => Object.keys(vars).reduce(
            (acc, k) => acc.split(`{${k}}`).join(String(vars[k])), s);
        const raw = GAME_LOC.arr(`quest.${q.id}.${key || "lines"}`);
        const list = raw.map((s) => {
            const i = s.indexOf("|");
            const who = i > 0 && s.slice(0, i) === "hero" ? "hero" : "glom";
            return { who, text: fill(i >= 0 ? s.slice(i + 1) : s) };
        });
        return list.length ? list : [{ who: "glom", text: questText(G, q) }];
    }
    function speakerName(G, who) {
        // имя героя — через foeTitle (W45, юзер): активным героем может
        // стать ЗАВОЁВАННЫЙ герой-враг («Герои» — captured), у него нет
        // ключа hero.<id>.name — показывался сырой ключ «ссылкой в коде»;
        // foeTitle умеет и тех (enc-заголовок), и стартовых (hero.<id>.name)
        return who === "hero"
            ? globalThis.GAME_UI.foeTitle(G.heroId)
            : GAME_LOC.t("city.npcName");
    }

    // Победа в бою (не драфт). kind "wild" считает БРОДЯЧИЕ победы мира,
    // остальные kinds — только подземелье своей фракции (бродячие бои им
    // безразличны). kind "final" — босс ПОСЛЕДНЕГО этажа своего данжа.
    // Возвращает id выполненного квеста или null.
    function onBattleWin(G, { boss, draft, wander }) {
        if (!G.quests || G.quests.pending || draft) return null;
        const q = QUESTS.find((x) => x.id === G.quests.active);
        if (!q) return null;
        // (W49, юзер) квест, ещё НЕ ВЗЯТЫЙ у Глома (announced=false),
        // не выполняется и прогресс не копит: победы до разговора
        // засчитывать нельзя — окно «задание выполнено» выскочило у
        // юзера без взятого «Карты с улицы»
        if (!G.quests.announced) return null;
        const P = G.quests.progress;
        if (q.kind === "wild") {
            if (!wander) return null;
            P.wildKills = (P.wildKills || 0) + 1;
            if (P.wildKills < (q.kills || 3)) {
                if (G.saveRun) G.saveRun();
                return null;
            }
        } else {
            if (wander) return null;
            const D = globalThis.GAME_DATA;
            const cave = (G.dungeon && G.dungeon.cave) || G.run.cave || "gob";
            const info = D.CAVES[cave];
            const own = !!(info && info.elem === G.elem);
            // в данже без босса (пока «Залы Чести») роль босса квеста
            // играет главный враг верхнего этажа: победа на верхнем этаже
            // СВОЕГО данжа засчитывается — иначе задание «по имени
            // Конница» не выполнить
            const topWin = !!(info && !info.boss && G.dungeon
                && G.dungeon.floor >= info.maxFloor);
            if (q.kind === "win") {
                if (!own) return null;
            } else if (q.kind === "boss") {
                if (!(own && boss) && !(own && topWin)) return null;
            } else if (q.kind === "final") {
                if (!own || !boss) return null;
                // хозяин ямы — босс ПОСЛЕДНЕГО этажа (в данже без босса —
                // победа на верхнем этаже)
                if (!(G.dungeon.floor >= (info.maxFloor || 1))) return null;
                P.bottom = true; P.finalBoss = true;
                if (!finalDone(P)) {
                    if (G.saveRun) G.saveRun();
                    return null;
                }
            } else if (q.kind === "multiBoss") {
                // W92 (юзер): босс ПОСЛЕДНЕГО (3-го) этажа ЛЮБОГО
                // двухцветного подземелья. У всех мультицветных босс
                // стоит ТОЛЬКО в дальней комнате последнего этажа
                // (bossLast), но проверяем и этаж — честнее спеке.
                // G.dungeon живёт весь бой из подземелья и хранит cave/floor
                if (!(info && info.elems && boss)) return null;
                if (!(G.dungeon
                    && G.dungeon.floor >= (info.maxFloor || 3))) return null;
            } else if (q.kind === "starTrials") {
                // W238: победа над Учителем испытания «Пути звезды» —
                // отметка его энкаунтера (жетон arenaFlow гасит ПОСЛЕ
                // этого вызова); все шесть — квест выполнен
                const e = G.activeEnemy;
                if (!(cave === "star" && e && e.trial)) return null;
                P.trials = { ...(P.trials || {}), [e.enc]: true };
                if (!starTeachers().every((id) => P.trials[id])) {
                    if (G.saveRun) G.saveRun();
                    return null;
                }
            } else return null;
        }
        G.quests.pending = q.id;
        if (G.saveRun) G.saveRun();
        return q.id;
    }

    // Вход в подземелье (W92, вызов из world.enterCave ПОСЛЕ всех гейтов
    // колоды/ресурсов — дальше вход уже точно случится): q5 — попадание
    // в ЛЮБОЕ двухцветное подземелье (elems у CAVES: «Рыжий лес», «Белая
    // пуща», «Небесный дворец», «Магодром», «Некро-раскопки»). Гейт арки
    // сам требует на входе 24 карты (caveDeckFor мультицветных), но и
    // тут проверяем явно — квест про колоду. Возвращает id выполненного
    // квеста или null.
    function onCaveEnter(G, caveId) {
        if (!G.quests || G.quests.pending) return null;
        const q = QUESTS.find((x) => x.id === G.quests.active);
        // W238: вход в «Путь звезды» (Лестница звезды) выполняет q8 —
        // окно награды откроется на входе в подземелье (onSceneEnter),
        // следом Глом «предбанника» выдаст испытания (q9)
        if (q && q.kind === "starPath" && G.quests.announced) {
            if (caveId !== "star") return null;
            G.quests.pending = q.id;
            if (G.saveRun) G.saveRun();
            return q.id;
        }
        // (W49, юзер) невзятый квест не выполняется — как у onBattleWin
        if (!q || q.kind !== "multiEnter" || !G.quests.announced) return null;
        const info = globalThis.GAME_DATA.CAVES[caveId];
        if (!(info && info.elems) || G.deck.length < 24) return null;
        G.quests.pending = q.id;
        if (G.saveRun) G.saveRun();
        return q.id;
    }

    // Участие в драфте «Карта сокровищ» (вызов из старта драфта, dungeon.js):
    // для активного «Дно» ставит галочку; обе галочки — квест выполнен
    function markDraft(G) {
        if (!G.quests || G.quests.pending) return;
        const q = QUESTS.find((x) => x.id === G.quests.active);
        // (W49, юзер) тот же гейт, что у onBattleWin: невзятый квест
        // галочки не копит
        if (!q || q.kind !== "final" || !G.quests.announced) return;
        G.quests.progress.draft = true;
        if (finalDone(G.quests.progress)) G.quests.pending = q.id;
        if (G.saveRun) G.saveRun();
    }

    // Спуск на последний этаж своего данжа (вызов из входа в сцену
    // подземелья): галочка «дно» для активного «Дно»
    function noteFloor(G, floor) {
        if (!G.quests || G.quests.pending || !G.dungeon || G.dungeon.city) return;
        const q = QUESTS.find((x) => x.id === G.quests.active);
        // (W49, юзер) тот же гейт, что у onBattleWin: невзятый квест
        // галочки не копит
        if (!q || q.kind !== "final" || !G.quests.announced) return;
        const info = globalThis.GAME_DATA.CAVES[G.dungeon.cave];
        if (info && floor >= (info.maxFloor || 1)) {
            G.quests.progress.bottom = true;
            if (G.saveRun) G.saveRun();
        }
    }

    // Награда картами. q1 (W32, юзер): 4 ОБЫЧНЫЕ карты стихии героя —
    // только в КОЛЛЕКЦИЮ (колоду до гейта арки 16 игрок собирает сам в
    // редакторе); берём РАЗНЫЕ, сперва добавимые в колоду (копий в
    // колоде < DECK_COPIES) — иначе награда рискует стать мёртвым весом.
    // q4 — одна РЕДКАЯ стихии героя: тоже ТОЛЬКО в КОЛЛЕКЦИЮ (W407: было
    // «сразу в колоду» — карта молча ложилась в боевую колоду, игрок видел
    // её уже в руке; теперь её лицо показывается в окне награды, как у q1)
    function rollRareCard(G) {
        const D = globalThis.GAME_DATA;
        const CD = globalThis.GAME_CARD_DATA;
        const pool = Object.keys(CD.CARDS).filter((c) =>
            CD.CARDS[c].elem === G.elem && CD.CARDS[c].rarity === "rare");
        return pool.length
            ? pool[(Math.random() * pool.length) | 0]
            : D.rollLootCard(G.elem);
    }
    function rollCommonCards(G, n) {
        const CD = globalThis.GAME_CARD_DATA;
        const D = globalThis.GAME_DATA;
        // (W45, юзер) только карты С ЛИЦОМ: служебные токены без лица
        // (icePixie «Ледо-пикси», gobA, skel…) — не награда; тот же
        // фильтр, что у collectibleOf в dataCards
        const commons = Object.keys(CD.CARDS).filter((c) =>
            CD.CARDS[c].elem === G.elem && CD.CARDS[c].rarity === "common"
            && CD.CARDS[c].img);
        const shuffle = (arr) => {
            for (let i = arr.length - 1; i > 0; i--) {
                const j = (Math.random() * (i + 1)) | 0;
                [arr[i], arr[j]] = [arr[j], arr[i]];
            }
            return arr;
        };
        const inDeck = (id) => G.deck.filter((x) => x === id).length;
        const capOf = CD.deckCopiesCap || (() => D.DECK_COPIES || 3);
        const addable = shuffle(commons.filter((c) =>
            inDeck(c) < capOf(c)));
        const rest = shuffle(commons.filter((c) => addable.indexOf(c) < 0));
        const out = addable.slice(0, n);
        while (out.length < n && rest.length) out.push(rest.shift());
        while (out.length < n && addable.length)
            out.push(addable[(Math.random() * addable.length) | 0]);
        return out;
    }
    function grantToCollection(G, ids) {
        for (const id of ids || [])
            G.collection[id] = (G.collection[id] || 0) + 1;
    }

    // ── Цель активного задания (стрелка-указатель, W31) ─────────────────
    // Мир (world.js) рисует стрелку у героя в сторону этой точки.
    // pending — в город, к Глому (сдать); q1 — ближайший живой дикий
    // отряд; q2/q3/q4 — арка подземелья своей стихии. Иначе null.
    function arrowTarget(G, from) {
        if (!G || !G.quests || !G.world || !G.world.map) return null;
        const map = G.world.map;
        const px = (p) => ({ x: p.gx * 32 + 16, y: p.gy * 32 + 16 });
        if (G.quests.pending) {
            // «свой» стартовый город (ближайший spawnTown к спавну своей
            // стихии — городов-стартов шесть, первый в pois чужой)
            const sp = map.spawn[G.elem] || map.spawn.strength;
            let best = null, bd = Infinity;
            for (const p of map.pois) {
                if (!p.spawnTown) continue;
                const d = Math.hypot(p.gx - sp.gx, p.gy - sp.gy);
                if (d < bd) { bd = d; best = p; }
            }
            return best ? px(best) : null;
        }
        const q = QUESTS.find((x) => x.id === G.quests.active);
        if (!q || !G.quests.announced) return null;
        // W229: у финальной «Звезды» пока нет точки на карте. W233: вход
        // «Путь звезды» стрелка не выдаёт — его показывает Лучевой компас.
        // W238: испытания — внутри «Пути звезды», стрелки в мире нет.
        // W396 (юзер): Шестиглавого игрок ищет сам
        if (q.kind === "dragonStar" || q.kind === "starPath"
            || q.kind === "starTrials" || q.kind === "sixHead") return null;
        if (q.kind === "wild") {
            // (W45, юзер) стрелка — только к КОНКРЕТНОЙ цели квеста, а не
            // «к любому дикому»: q1 не имеет монстра-цели (победи любых 3),
            // и после побочного квеста-охоты стрелка «перецеплялась» на
            // следующего бродягу. q1 — без стрелки; q2–q4 ведут к арке
            return null;
        }
        // W92 (юзер): q5/q6 ведут к БЛИЖАЙШЕМУ двухцветному подземелью —
        // «любая арка на два цвета», какую стихию взять, герой решает сам
        if (q.kind === "multiEnter" || q.kind === "multiBoss") {
            const D = globalThis.GAME_DATA;
            const f = from || { x: 0, y: 0 };
            let best = null, bd = Infinity;
            for (const p of map.pois) {
                if (p.kind !== "dungeon") continue;
                const inf = D.CAVES[p.cave];
                if (!(inf && inf.elems)) continue;
                const d = Math.hypot((p.gx + 0.5) * 32 - f.x,
                    (p.gy + 0.5) * 32 - f.y);
                if (d < bd) { bd = d; best = p; }
            }
            return best ? px(best) : null;
        }
        const cave = caveOfElem(G.elem);
        const poi = map.pois.find((p) => p.kind === "dungeon" && p.cave === cave);
        return poi ? px(poi) : null;
    }

    // ── Диалог (визуальная новелла, W31) ────────────────────────────────
    // Фаза "lines": реплики побуквенно у нижнего края, портреты по бокам
    // (Глом слева, герой справа), тап — допечатать/следующая. Фаза
    // "final": панель задания с названием в шапке и кнопками ПОД текстом.
    let cur = null;

    // W79 (поправка юзера): «ускорение печатания реплик на Пробел (как в
    // визуальных новеллах)» — пока ПРОБЕЛ удерживается, буквы летят в 8
    // раз быстрее (шаг тикера 24мс → 3мс). Слушатели один раз на модуль;
    // preventDefault гасит прокрутку страницы и «клик» по сфокусированной
    // кнопке. Отпустили — обычная скорость; короткий тап даёт рывок
    let spaceHeld = false;
    window.addEventListener("keydown", (e) => {
        if (e.code !== "Space") return;
        spaceHeld = true;
        e.preventDefault();
        // W85 (юзер): нажатый ПРОБЕЛ при показанной «далее» листает
        // реплику, как Эскейп (тот в диалоге зовёт tap() → advance()).
        // Пока строка печатается — просто ускорение (W79); автоповтор
        // удержания не листает — одно нажатие = одна реплика
        if (!e.repeat && cur && cur.phase === "lines" && !cur.typing)
            advance();
    });
    window.addEventListener("keyup", (e) => {
        if (e.code === "Space") spaceHeld = false;
    });
    window.addEventListener("blur", () => { spaceHeld = false; });

    const VN_W = 1240, VN_H = 300, VN_BOTTOM = 56; // окно реплик
    const VN_PAD = 30; // зазор текстовый фрейм ↔ портрет (W33, юзер:
    // арт Глома квадратный — портрет шире прежнего силуэта, фиксированный
    // TXT_X=600 налезал на арт; рамка теперь считается по фактическим
    // спрайтам с РАВНЫМИ зазорами с обеих сторон)
    const VN_EDGE = 24; // поле портрета от края окна — одинаковое слева и справа
    // W360 (юзер, скриншот): портреты стояли криво — узкая карта героя
    // отступала от правого края дальше левого портрета, а по высоте оба
    // были прижаты вниз. Ставим по фактической ширине с равным полем и
    // ровно по центру высоты окна реплик.
    function placeVnSides(npc, hero, bx, by) {
        npc.position.set(bx + VN_EDGE + npc.width / 2,
            by + VN_H / 2 + npc.height / 2);
        hero.position.set(bx + VN_W - VN_EDGE - hero.width / 2,
            by + VN_H / 2 + hero.height / 2);
    }

    function closeDialog() {
        if (!cur) return;
        const d = cur;
        cur = null;
        if (d.typer) PIXI.Ticker.shared.remove(d.typer);
        d.ctx.questModal = Math.max(0, (d.ctx.questModal || 1) - 1);
        if (!d.node.destroyed) d.node.destroy({ children: true });
    }

    const T = (text, size, fill, opts = {}) => new PIXI.Text({
        text, style: { fontFamily: "Kereru", fontSize: size, fill, ...opts },
    });

    // портрет NPC: арт юзера npc/glom.png, без файла — силуэт в капюшоне
    // (как статуя NPC в городе, dungeon.js) — окно не падает
    function npcPortrait(ctx) {
        try {
            const tex = ctx.uiTex("npc/glom.png");
            const sp = new PIXI.Sprite(tex);
            sp.anchor.set(0.5, 1);
            // высота 230, но широкое будущее арт не раздвинет окно (кап 260)
            sp.scale.set(Math.min(230 / Math.max(tex.height, 1),
                260 / Math.max(tex.width, 1)));
            return sp;
        } catch (e) {
            const g = new PIXI.Graphics();
            g.scale.set(1.05);
            g.circle(0, -96, 52); g.fill({ color: 0x5a4632 });
            g.circle(0, -96, 40); g.fill({ color: 0x241a10 });
            g.roundRect(-64, -56, 128, 150, 30); g.fill({ color: 0x5a4632 });
            g.circle(-18, -96, 6); g.fill({ color: 0xf0c96a });
            g.circle(18, -96, 6); g.fill({ color: 0xf0c96a });
            return g;
        }
    }

    // портрет героя — карточный арт images/heroes/<img>.png (грузится всегда)
    function heroPortrait(ctx, G) {
        const HEROES = globalThis.GAME_DATA.HEROES;
        const h = HEROES[G.heroId] || HEROES.gorbag;
        const tex = ctx.uiTex(`heroes/${h.img}.png`);
        const sp = new PIXI.Sprite(tex);
        sp.anchor.set(0.5, 1);
        sp.scale.set(Math.min(230 / Math.max(tex.height, 1),
            260 / Math.max(tex.width, 1)));
        return sp;
    }

    // портрет мирового дракона — его карта героя (heroes/90, heroes/91);
    // файла нет — силуэт Глома, окно не падает
    function dragonPortrait(ctx, enc) {
        try {
            const D = globalThis.GAME_DATA;
            const heroId = D.ENCOUNTERS[enc] && D.ENCOUNTERS[enc].hero;
            const h = D.HEROES[heroId];
            const tex = ctx.uiTex(`heroes/${h.img}.png`);
            const sp = new PIXI.Sprite(tex);
            sp.anchor.set(0.5, 1);
            sp.scale.set(Math.min(230 / Math.max(tex.height, 1),
                260 / Math.max(tex.width, 1)));
            return sp;
        } catch (e) {
            return npcPortrait(ctx);
        }
    }

    // ── Диалог с мировым драконом (W229) ────────────────────────────────
    // Встреча в открытом мире: реплика дракона в новелльном окне, затем
    // две кнопки «В бой!» / «Отказаться». Прощание после победы — та же
    // сцена с одной кнопкой «Закрыть». ctx.questModal глушит мир, как у
    // диалогов Глома. cur — общий: второе окно поверх первого не встаёт.
    function openDragonDialog(ctx, { enc, farewell, lines: script, decline, onFight, onDecline, onDone }) {
        if (!ctx || !ctx.G || cur) return false;
        const G = ctx.G;
        const node = new PIXI.Container();
        node.eventMode = "static";
        const dim = new PIXI.Graphics();
        dim.rect(-3000, -2000, 7920, 5080); // с запасом за 1920×1080
        dim.fill({ color: 0x000000, alpha: 0.6 });
        node.addChild(dim);
        const vn = new PIXI.Container();
        const bx = 960 - VN_W / 2, by = 1080 - VN_BOTTOM - VN_H;
        const panel = new PIXI.Graphics();
        panel.roundRect(bx, by, VN_W, VN_H, 18);
        panel.fill({ color: 0x171310, alpha: 0.96 });
        panel.stroke({ width: 4, color: 0x6b5c40 });
        vn.addChild(panel);
        const npc = dragonPortrait(ctx, enc);
        npc.eventMode = "none";
        vn.addChild(npc);
        const hero = heroPortrait(ctx, G);
        hero.eventMode = "none";
        vn.addChild(hero);
        placeVnSides(npc, hero, bx, by);
        const txX = Math.round(npc.x + npc.width / 2 + VN_PAD);
        const txR = Math.round(hero.x - hero.width / 2 - VN_PAD);
        const txW = Math.max(360, txR - txX);
        const nameL = T("", 26, 0xf0c96a,
            { stroke: { color: 0x241505, width: 6 } });
        nameL.anchor.set(0, 0);
        nameL.position.set(txX, by + 26);
        nameL.eventMode = "none";
        vn.addChild(nameL);
        const body = T("", 26, 0xf3e6c2,
            { wordWrap: true, wordWrapWidth: txW, align: "left" });
        body.anchor.set(0, 0);
        body.position.set(txX, by + 64);
        body.eventMode = "none";
        vn.addChild(body);
        const hint = T(GAME_LOC.t("quest.next"), 20, 0x8c7f60);
        hint.anchor.set(1, 0.5);
        hint.position.set(txR, by + VN_H - 26);
        hint.eventMode = "none";
        vn.addChild(hint);
        node.addChild(vn);
        cur = {
            kind: farewell ? "dragonFarewell" : "dragonAsk",
            dragonEnc: enc, ctx, node, phase: "lines",
            lines: script || [{ who: "dragon",
                text: GAME_LOC.t(farewell ? "dragon.farewell" : "dragon.ask") }],
            li: 0, shown: 0, typing: false, acc: 0,
            primary: null, escapeBtn: null, fightBtn: null,
            vn, npcSp: npc, heroSp: hero, nameL, body, hint, typer: null,
            decline: decline || "dragon.decline", // подпись отказа (W396)
            onFight, onDecline, onDone,
        };
        node.on("pointertap", () => advance());
        // печатание по буквам — как в диалогах Глома (W31): ~42 знака/сек,
        // Пробел ускоряет (W79). Один тикер на открытое окно.
        cur.typer = (tk) => {
            if (!cur || cur.phase !== "lines" || !cur.typing) return;
            cur.acc += tk.deltaMS;
            const full = cur.lines[cur.li].text;
            const step = spaceHeld ? 3 : 24;
            while (cur.typing && cur.acc >= step) {
                cur.acc -= step;
                cur.shown++;
                if (cur.shown >= full.length) cur.typing = false;
            }
            cur.body.text = full.slice(0, cur.shown);
            if (!cur.typing) cur.hint.visible = true;
        };
        PIXI.Ticker.shared.add(cur.typer);
        startLine(0);
        ctx.ui.addChild(node);
        ctx.questModal = (ctx.questModal || 0) + 1;
        return true;
    }

    // кнопки выбора после реплики дракона (в том же окне, под текстом)
    function buildDragonChoices() {
        if (!cur || !cur.dragonEnc) return;
        cur.phase = "choice";
        if (cur.typer) { PIXI.Ticker.shared.remove(cur.typer); cur.typer = null; }
        cur.hint.visible = false;
        const { button } = globalThis.GAME_UI;
        const t = (k) => GAME_LOC.t(k);
        const by = 1080 - VN_BOTTOM - VN_H;
        const cy = by + VN_H - 66;
        const mk = (label, x, onTap) => {
            const b = button(cur.ctx, { tex: "button_menu.png", label, x,
                y: cy, scale: 0.85, onTap });
            cur.node.addChild(b);
            return b;
        };
        const pick = (cb) => {
            const fn = cb;
            closeDialog();
            if (fn) fn();
        };
        if (cur.kind === "dragonAsk") {
            cur.fightBtn = mk(t("dragon.fight"), 960 - 200,
                () => pick(cur.onFight));
            cur.escapeBtn = mk(t(cur.decline), 960 + 200,
                () => pick(cur.onDecline));
        } else {
            cur.escapeBtn = mk(t("quest.close"), 960,
                () => pick(cur.onDone));
        }
    }

    function dragonTalk(ctx, enc, onFight, onDecline) {
        return openDragonDialog(ctx, { enc, onFight, onDecline });
    }
    function dragonFarewell(ctx, enc, onDone) {
        return openDragonDialog(ctx, { enc, farewell: true, onDone });
    }

    // W287 (спека юзера): правда Таннара — новелльное окно ПОСЛЕ награды за
    // победу над ним (шесть карт уже забраны). Тот же движок, что у мировых
    // драконов: слева портрет Таннара (heroes/98.png), справа герой, реплики
    // печатаются по очереди, в конце одна кнопка «Закрыть». Текст —
    // loc-список "tannar.truth" в формате «кто|текст» (кто = tannar|hero):
    // зачем он запер близнецов, чем грозит их слияние в Шестиглавого и что
    // искал преемника. Судьба Эрды дальше — на игроке (финальный босс
    // появится отдельной волной).
    function tannarTruth(ctx, onDone) {
        return speech(ctx, "tannar", "tannar.truth", onDone);
    }
    // W402 (юзер): хозяин одноцветного подземелья, побеждённый на ДНЕ,
    // отдаёт луч и роняет обрывок правды о Таннаре и драконах — после экрана
    // трофея, один раз (флаг bossTalk этажа ставит arenaFlow). На верхних
    // этажах он лишь «уступает» (quest.q4) и молчит. Тексты —
    // "boss.talk.<подземелье>", кто = boss|hero
    function bossTalk(ctx, cave, onDone) {
        return speech(ctx, globalThis.GAME_DATA.CAVES[cave].boss,
            "boss.talk." + cave, onDone);
    }
    // речь побеждённого: loc-список «кто|текст» в новелльном окне с одной
    // кнопкой «Закрыть»; говорят сам он (портрет и имя — энкаунтера) и hero
    function speech(ctx, enc, key, onDone) {
        const lines = GAME_LOC.arr(key).map((s) => ({
            who: s.startsWith("hero|") ? "hero" : enc,
            text: s.slice(s.indexOf("|") + 1),
        }));
        if (!lines.length) return false;
        return openDragonDialog(ctx, { enc, farewell: true, lines, onDone });
    }

    // W396: разговор с Шестиглавым — то же окно. Говорят головы, каждая
    // своей стихии, и два голоса внутри него; строка — «кто|текст», кто —
    // стихия (имя — six.head.<стихия>), akralon/matuzorg или hero. Весь
    // разговор — один раз за забег, дальше — одна реплика случайной головы.
    // Отказ — «Отступить»: он не улетает (world.js, sixTalk)
    function sixTalk(ctx, onFight, onDecline) {
        const S = globalThis.GAME_SIX, st = S.stateOf(ctx.G);
        const raw = GAME_LOC.arr(st && st.talked ? "six.again" : "six.talk");
        const pick = st && st.talked && raw.length
            ? [raw[(Math.random() * raw.length) | 0]] : raw;
        const lines = pick.map((s) => {
            const i = s.indexOf("|"), who = s.slice(0, i);
            return { who, text: s.slice(i + 1),
                name: who === "hero" ? null
                    : who === "akralon" || who === "matuzorg"
                        ? GAME_LOC.t("six.voice." + who) : GAME_LOC.t("six.head." + who) };
        });
        const ok = openDragonDialog(ctx, { enc: S.ENC, decline: "six.retreat",
            lines: lines.length ? lines : undefined, onFight, onDecline });
        if (ok && st) st.talked = true;
        return ok;
    }

    // реплика: имя говорящего, текст, подсветка портрета, подсказка «далее»
    function startLine(i) {
        cur.li = i;
        const L = cur.lines[i];
        const full = L.text;
        cur.shown = 0;
        cur.typing = full.length > 0;
        cur.acc = 0;
        cur.nameL.text = cur.dragonEnc && L.who !== "hero"
            ? L.name || dragonTitle(cur.dragonEnc)
            : speakerName(cur.ctx.G, L.who);
        cur.body.text = "";
        cur.hint.visible = false;
        // говорящий подсвечен, слушающий притушен (новелльный приём). W396:
        // слева — любой, кроме героя: Таннар (who "tannar") и раньше
        // говорил притушенным
        cur.npcSp.alpha = L.who === "hero" ? 0.4 : 1;
        cur.heroSp.alpha = L.who === "hero" ? 1 : 0.4;
    }

    function advance() {
        if (cur.phase !== "lines") return;
        const full = cur.lines[cur.li].text;
        if (cur.typing) { // допечатать строку целиком
            cur.shown = full.length;
            cur.typing = false;
            cur.body.text = full;
            cur.hint.visible = true;
            return;
        }
        if (cur.li + 1 < cur.lines.length) startLine(cur.li + 1);
        else if (cur.dragonEnc) buildDragonChoices();
        else buildFinal();
    }

    // фаза "final": панель задания. Кнопки строго ПОД текстом (баг юзера:
    // «Принять» перекрывал награду): контент зажат выше строки кнопок
    function buildFinal() {
        cur.phase = "final";
        if (cur.typer) { PIXI.Ticker.shared.remove(cur.typer); cur.typer = null; }
        if (cur.vn) { // просмотр/награда открываются сразу финалом — окна реплик нет
            cur.node.removeChild(cur.vn);
            cur.vn.destroy({ children: true });
            cur.vn = null;
        }
        const ctx = cur.ctx, G = ctx.G;
        const q = QUESTS.find((x) => x.id === cur.questId);
        const t = (k, v) => GAME_LOC.t(k, v);
        const { button, cardFace } = globalThis.GAME_UI;
        // W250 (юзер: «карты мелкие и нечитаемые»): наградные карты q1 — в
        // размер коллекции (0.5 эталона cardFace, ≈168×248); окно с рядом
        // карт выше обычного — ряд целиком между строкой награды и кнопкой.
        // W407: у q4 тоже показываем лицо награды — одну редкую карту
        const withCards = cur.kind === "reward" && (!!q.cards || !!q.rare);
        const w = 900, h = withCards ? 664 : 640, top = 540 - h / 2, x0 = 960 - w / 2;
        const panel = new PIXI.Graphics();
        panel.roundRect(x0, top, w, h, 18);
        panel.fill({ color: 0x171310, alpha: 0.96 });
        panel.stroke({ width: 4, color: 0x6b5c40 });
        cur.node.addChild(panel);
        // шапка — НАЗВАНИЕ задания; награда подписывает «выполнено»
        const header = T(questName(q), 46, 0xf0c96a,
            { stroke: { color: 0x241505, width: 8 } });
        header.anchor.set(0.5, 0);
        header.position.set(960, top + 28);
        header.eventMode = "none";
        cur.node.addChild(header);
        // подзаголовок: награда — «выполнено», окно нового задания (W233) —
        // «новое задание»
        if (cur.kind === "reward" || cur.kind === "notice") {
            const done = T(t(cur.kind === "reward" ? "quest.doneHeader"
                : "quest.newHeader"), 20, 0x8c7f60);
            done.anchor.set(0.5, 0);
            done.position.set(960, top + 82);
            done.eventMode = "none";
            cur.node.addChild(done);
        }
        // кнопки: центр строки y = top + h - 78; контент — не ниже top+h-168
        const BTN_Y = top + h - 78, CAP = top + h - 168;
        let y = top + (cur.kind === "reward" ? 120 : 104);
        // краткий текст задания (анонс/просмотр; награда — без него)
        if (cur.kind !== "reward") {
            const body = T(questText(G, q), 26, 0xf3e6c2,
                { wordWrap: true, wordWrapWidth: 780, align: "left" });
            body.anchor.set(0.5, 0);
            body.position.set(960, y);
            body.eventMode = "none";
            cur.node.addChild(body);
            y = Math.min(y + body.height + 24, CAP - 110);
        }
        // цель (у q4 — чек-лист [+]/[-])
        const goal = T(t("quest.goalLabel") + " " + questGoal(G, q), 24, 0xbfd489,
            { wordWrap: true, wordWrapWidth: 780, align: "center" });
        goal.anchor.set(0.5, 0);
        goal.position.set(960, Math.min(y, CAP - 120));
        goal.eventMode = "none";
        cur.node.addChild(goal);
        y = Math.min(y + goal.height + 20, CAP - 90);
        // награда
        const gicon = new PIXI.Sprite(ctx.uiTex("icon_gold.png"));
        gicon.anchor.set(0.5);
        gicon.scale.set(0.62);
        gicon.position.set(960, y + 14);
        gicon.eventMode = "none";
        cur.node.addChild(gicon);
        const reward = T(t(`quest.${q.id}.reward`), 26, 0xffe2a8);
        reward.anchor.set(0.5, 0);
        reward.position.set(960, y + 44);
        reward.eventMode = "none";
        cur.node.addChild(reward);
        y = Math.min(y + 44 + reward.height + 16, CAP - 34);
        // ряд обычных карт награды q1 (W32, юзер): лица с ховер-зумом
        // «как и везде» (cardZoomer, W20); в коллекцию — кнопкой «Забрать»
        if (withCards) {
            cur.rewardCards = q.cards ? rollCommonCards(G, q.cards)
                : [rollRareCard(G)];
            cur.cardUi = [];
            const sc = 0.5, hh = 495 * sc / 2; // полувысота лица cardFace
            const cw = 495 * 230 / 338 * sc; // ширина лица
            const n = cur.rewardCards.length;
            // шаг 200 (зазор ≈32); не влезает в окно с полями 50 — плотнее
            const spread = Math.min(200, (w - 100 - cw) / Math.max(1, n - 1));
            // низ ряда — не ближе 32 px к кнопке (полувысота кнопки 0.95 —
            // 37); CAP рассчитан на текст и для ряда карт слишком строг
            const cy = Math.min(y + hh + 12, BTN_Y - 37 - 32 - hh);
            cur.rewardCards.forEach((id, i) => {
                const card = cardFace(ctx, id, { scale: sc });
                const cx = 960 + (i - (n - 1) / 2) * spread;
                card.position.set(cx, cy);
                card.eventMode = "static";
                card.on("pointerover", () => {
                    if (cur.zoomer) cur.zoomer.show(id, cx, cy, card, sc);
                });
                card.on("pointerout", () => {
                    if (cur.zoomer) cur.zoomer.hide(false);
                });
                cur.node.addChild(card);
                cur.cardUi.push({ id, x: cx, y: cy });
                (cur.cardNodes = cur.cardNodes || []).push(card);
            });
            y = Math.min(cy + hh + 12, CAP);
        }
        // чекбокс стрелки-указателя — в окне ПРОСМОТРА (W31, юзер); у
        // финальной линии стрелки нет (W233) — нет и чекбокса
        if (cur.kind === "review" && q.kind !== "dragonStar" && q.kind !== "starPath"
            && q.kind !== "starTrials") {
            const on = () => !!(G.settings && G.settings.questArrow !== false);
            // W248: рамка и галочка — спрайты (GAME_UI.checkBox)
            const { box, mark, place } = globalThis.GAME_UI.checkBox(ctx);
            const drawBox = () => { mark.visible = on(); };
            drawBox();
            const lab = T(t("quest.arrow"), 22, 0xd8c79d);
            lab.anchor.set(0, 0.5);
            const rowW = 28 + 14 + lab.width;
            const rx = 960 - rowW / 2;
            place(rx, y + 2);
            lab.position.set(rx + 42, y + 16);
            box.eventMode = "static";
            mark.eventMode = "none";
            lab.eventMode = "none";
            box.on("pointertap", () => {
                G.settings = G.settings || {};
                G.settings.questArrow = !on();
                if (globalThis.GAME_META && globalThis.GAME_META.saveSettings)
                    globalThis.GAME_META.saveSettings(G.settings);
                drawBox();
                if (ctx.sfx) ctx.sfx();
            });
            cur.node.addChild(box);
            cur.node.addChild(mark);
            cur.node.addChild(lab);
            cur.checkbox = () => on();
        }
        // кнопки ПОД контентом (панель шире зоны контента — перекрытий нет)
        const mkBtn = (label, x, onTap, scale) => {
            const b = button(ctx, { tex: "button_menu.png", label, x,
                y: BTN_Y, scale, onTap });
            cur.node.addChild(b);
            return b;
        };
        if (cur.kind === "announce") {
            // отказ: квест остаётся невзятым — Глом предложит снова.
            // W150 (юзер): раскладка как во всех остальных меню —
            // «Принять» слева, «Отказаться» справа (было наоборот)
            cur.declineBtn = mkBtn(t("quest.decline"), 960 + 200,
                () => closeDialog(), 0.85);
            cur.primary = mkBtn(t("quest.accept"), 960 - 200, () => {
                G.quests.announced = true;
                if (G.saveRun) G.saveRun();
                closeDialog();
            }, 0.95);
        } else if (cur.kind === "review" || cur.kind === "notice") {
            cur.primary = mkBtn(t("quest.close"), 960, () => closeDialog(), 0.95);
        } else { // reward: золото/карты, следующий квест ждёт Глома
            cur.primary = mkBtn(t("quest.claim"), 960, () => {
                G.gold += q.gold;
                // обычные наградные — В КОЛЛЕКЦИЮ (W32); ряд карт мог не
                // успеть построиться — тогда катаем на месте
                if (q.cards) grantToCollection(G, cur.rewardCards
                    || rollCommonCards(G, q.cards));
                if (q.rare) grantToCollection(G,
                    cur.rewardCards || [rollRareCard(G)]);
                G.quests.done[q.id] = true;
                G.quests.pending = null;
                // W229: если финальная «Звезда» уже открыта драконом, а
                // цепочка Глома только что закончилась — включаем её сразу;
                // иначе обычный следующий квест (у q6 следующего нет).
                // W233: оба дракона уже пали — сразу «Путь звезды» (q7
                // засчитан) и окно нового задания следом за этим
                const next = nextOf(q.id);
                if (!next && G.quests.finalPending) {
                    activateFinal(G);
                } else {
                    G.quests.active = next;
                    G.quests.announced = false; // следующий квест выдаёт Глом
                }
                if (ctx.sfx) ctx.sfx("coins");
                if (G.saveRun) G.saveRun();
                closeDialog();
                if (G.quests.notice) showNotice(ctx);
            }, 0.95);
        }
        // для dialogInfo/проб
        cur.finalText = cur.kind === "reward" ? "" : questText(G, q);
    }

    function openDialog(ctx, { kind, questId }) {
        closeDialog(); // один диалог одновременно
        const G = ctx.G;
        const q = QUESTS.find((x) => x.id === questId);
        if (!q) return;
        const node = new PIXI.Container();
        node.eventMode = "static";
        const dim = new PIXI.Graphics();
        dim.rect(-3000, -2000, 7920, 5080); // с запасом за 1920×1080
        dim.fill({ color: 0x000000, alpha: 0.6 });
        node.addChild(dim);
        // реплики: анонс и эпилог (q4, q6); просмотр/обычная награда — сразу панель
        const lines = kind === "announce" ? questLines(G, q, "lines")
            : kind === "reward" && q.epilog ? questLines(G, q, "epilogLines")
            : null;
        cur = {
            kind, questId, ctx, node,
            phase: lines ? "lines" : "final",
            lines: lines || questLines(G, q, "lines"),
            li: 0, shown: 0, typing: false, acc: 0,
            primary: null, checkbox: null, vn: null, typer: null,
        };
        // ховер-зум наградных карт (W32): host — узел диалога, копия
        // растёт до полного размера, как на экране награды/в магазине
        cur.zoomer = globalThis.GAME_UI.cardZoomer(ctx, { host: () => cur.node });
        if (lines) {
            // ── окно реплик (новелла) ────────────────────────────────────
            const vn = new PIXI.Container();
            const bx = 960 - VN_W / 2, by = 1080 - VN_BOTTOM - VN_H;
            const panel = new PIXI.Graphics();
            panel.roundRect(bx, by, VN_W, VN_H, 18);
            panel.fill({ color: 0x171310, alpha: 0.96 });
            panel.stroke({ width: 4, color: 0x6b5c40 });
            vn.addChild(panel);
            // портреты по сторонам окна: квестодатель слева, герой справа
            // (W360: равное поле от краёв и центр по высоте — placeVnSides)
            const npc = npcPortrait(ctx);
            npc.eventMode = "none";
            vn.addChild(npc);
            const hero = heroPortrait(ctx, G);
            hero.eventMode = "none";
            vn.addChild(hero);
            placeVnSides(npc, hero, bx, by);
            // текстовый фрейм МЕЖДУ портретами: левый/правый край — по
            // фактическим спрайтам с равным зазором VN_PAD (у Арта Глома
            // ширина 230, у карточного арта героя ~156 — константа врала)
            const txX = Math.round(npc.x + npc.width / 2 + VN_PAD);
            const txR = Math.round(hero.x - hero.width / 2 - VN_PAD);
            const txW = Math.max(360, txR - txX);
            const nameL = T("", 26, 0xf0c96a,
                { stroke: { color: 0x241505, width: 6 } });
            nameL.anchor.set(0, 0);
            nameL.position.set(txX, by + 26);
            nameL.eventMode = "none";
            vn.addChild(nameL);
            const body = T("", 26, 0xf3e6c2,
                { wordWrap: true, wordWrapWidth: txW, align: "left" });
            body.anchor.set(0, 0);
            body.position.set(txX, by + 64);
            body.eventMode = "none";
            vn.addChild(body);
            const hint = T(GAME_LOC.t("quest.next"), 20, 0x8c7f60);
            hint.anchor.set(1, 0.5);
            hint.position.set(txR, by + VN_H - 26);
            hint.eventMode = "none";
            vn.addChild(hint);
            node.addChild(vn);
            cur.vn = vn;
            cur.npcSp = npc;
            cur.heroSp = hero;
            cur.nameL = nameL;
            cur.body = body;
            cur.hint = hint;
            // тап по затемнению — допечатать/дальше (кнопки финала отдельно)
            node.on("pointertap", () => advance());
            // печатание по буквам — общий тикер Pixi (~42 знака/сек);
            // с зажатым Пробелом — ~330 знаков/сек (поправка юзера, W79)
            cur.typer = (tk) => {
                if (!cur || cur.phase !== "lines" || !cur.typing) return;
                cur.acc += tk.deltaMS;
                const full = cur.lines[cur.li].text;
                const step = spaceHeld ? 3 : 24;
                while (cur.typing && cur.acc >= step) {
                    cur.acc -= step;
                    cur.shown++;
                    if (cur.shown >= full.length) cur.typing = false;
                }
                cur.body.text = full.slice(0, cur.shown);
                if (!cur.typing) cur.hint.visible = true;
            };
            PIXI.Ticker.shared.add(cur.typer);
            startLine(0);
        } else {
            buildFinal();
        }
        ctx.ui.addChild(node);
        ctx.questModal = (ctx.questModal || 0) + 1;
    }

    // Вход в мир/подземелье: только окно награды за выполненный квест
    // (в т.ч. восстановление после перезапуска на экране трофея). Выдача
    // новых заданий — РАЗГОВОР С ГЛОМОМ в городе (talkTo)
    function onSceneEnter(ctx) {
        const G = ctx.G, st = G.dungeon;
        if (!G.quests || cur) return;
        // W402: побеждённый хозяин дна говорит первым, окно награды за
        // задание (победа могла закрыть q2–q4) — следом. Флаг снимает
        // «Закрыть»: ушёл из игры посреди речи — она начнётся заново
        if (st && st.bossTalk && bossTalk(ctx, st.cave, () => {
            st.bossTalk = false;
            if (G.saveRun) G.saveRun();
            onSceneEnter(ctx);
        })) return;
        if (G.quests.pending) {
            openDialog(ctx, { kind: "reward", questId: G.quests.pending });
        } else if (G.tannarTruth && G.dungeon && G.dungeon.cave === "star") {
            // W287 (спека юзера): награда за Таннара уже получена (экран
            // шести карт позади) — в Зале звезды он открывает правду.
            // Флаг снимается показом, второй раз окно не встанет
            tannarTruth(ctx, () => {
                G.tannarTruth = false;
                G.tannarTruthDone = true;
                // W396 (юзер): следом — задание «Победа над Шестиглавым»
                startSix(G);
                if (G.saveRun) G.saveRun();
                showNotice(ctx);
            });
        }
    }

    // Разговор с NPC: награда важнее выдачи, выдача важнее просмотра.
    // НЕвыданный квест через HUD-иконку не открывается — только у Глома
    function talkTo(ctx) {
        const G = ctx && ctx.G;
        if (!G || !G.quests || cur) return false;
        if (G.quests.pending) {
            openDialog(ctx, { kind: "reward", questId: G.quests.pending });
            return true;
        }
        if (!G.quests.active) return false;
        if (!G.quests.announced) {
            openDialog(ctx, { kind: "announce", questId: G.quests.active });
            return true;
        }
        openDialog(ctx, { kind: "review", questId: G.quests.active });
        return true;
    }

    // Страховка от «осиротевшего» диалога при программном уходе со сцены
    function forcedClose(ctx) {
        if (cur && (!ctx || cur.ctx === ctx)) closeDialog();
    }

    // Просмотр активного задания через HUD-иконку: только УЖЕ выданное
    // (выдача новых — у Глома в городе); окно награды важнее
    function showReview(ctx) {
        const G = ctx && ctx.G;
        if (!G || !G.quests || cur) return false;
        if (G.quests.pending) {
            openDialog(ctx, { kind: "reward", questId: G.quests.pending });
            return true;
        }
        if (!G.quests.active || !G.quests.announced) return false;
        openDialog(ctx, { kind: "review", questId: G.quests.active });
        return true;
    }

    // W233: окно нового задания финальной линии — один раз, когда квест
    // открылся (после прощания второго дракона в мире или сразу за
    // наградой q6). Флаг снимается при показе
    function showNotice(ctx) {
        const G = ctx && ctx.G;
        if (!G || !G.quests || !G.quests.notice || cur) return false;
        const id = G.quests.notice;
        G.quests.notice = null;
        if (G.saveRun) G.saveRun();
        if (G.quests.active !== id) return false; // квест уже сменился
        openDialog(ctx, { kind: "notice", questId: id });
        return true;
    }

    globalThis.GAME_QUESTS = {
        QUESTS, fresh, revive, onBattleWin, onSceneEnter, talkTo,
        showReview, forcedClose, bossName, markDraft, noteFloor, arrowTarget,
        onCaveEnter, // W92: вход в двухцветное подземелье (world.enterCave)
        // W229: диалоги мировых драконов (world.js) и финальная линия
        startFinalQuest, dragonTalk, dragonFarewell,
        // W287: правда Таннара после награды (пробный хук и вызов из сцены)
        tannarTruth,
        // W402: речь хозяина одноцветного подземелья (questApi.bossTalk)
        bossTalk,
        // W396: Шестиглавый — квест q10 и разговор перед боем
        startSix, finishSix, sixTalk,
        // W233: «Путь звезды» — окно нового задания, открыт ли вход
        showNotice, starPathOpen, dragonsDone,
        // W238: испытания «Пути звезды» — спуск с 1-го этажа (q9 выдан)
        starTrialsOpen, starTeachers,
        stateOf: (G) => (G.quests ? {
            active: G.quests.active, done: { ...(G.quests.done || {}) },
            announced: !!G.quests.announced, pending: G.quests.pending || null,
            progress: { ...(G.quests.progress || {}) },
            finalPending: !!G.quests.finalPending,
            notice: G.quests.notice || null,
        } : null),
        dialogInfo: () => {
            if (!cur) return null;
            const L = cur.phase === "lines" ? cur.lines[cur.li] : null;
            // W229: окно дракона — без квеста Глома и панели награды
            if (cur.dragonEnc) {
                return {
                    kind: cur.kind, enc: cur.dragonEnc,
                    phase: cur.phase, line: cur.li + 1, lines: cur.lines.length,
                    typing: cur.phase === "lines" ? cur.typing : false,
                    speaker: L ? L.who : null,
                    name: L && L.who === "hero"
                        ? speakerName(cur.ctx.G, "hero")
                        : (L && L.name) || dragonTitle(cur.dragonEnc),
                    header: null,
                    text: cur.body ? cur.body.text : cur.lines[0].text,
                    buttons: cur.phase === "choice"
                        ? (cur.kind === "dragonAsk"
                            ? [GAME_LOC.t("dragon.fight"),
                                GAME_LOC.t(cur.decline)]
                            : [GAME_LOC.t("quest.close")])
                        : [],
                    modal: (cur.ctx.questModal || 0) > 0,
                };
            }
            const q = QUESTS.find((x) => x.id === cur.questId);
            return {
                kind: cur.kind, questId: cur.questId,
                phase: cur.phase, line: cur.li + 1, lines: cur.lines.length,
                typing: cur.phase === "lines" ? cur.typing : false,
                speaker: L ? L.who : null,
                name: L ? speakerName(cur.ctx.G, L.who) : null,
                header: cur.phase === "final" ? questName(q) : null,
                // в фазе реплик — НАПЕЧАТАННАЯ часть строки (пробы видят
                // побуквенное печатание), в финале — краткий текст задания
                text: cur.phase === "lines" ? cur.body.text : cur.finalText,
                goal: q ? questGoal(cur.ctx.G, q) : "",
                reward: q ? GAME_LOC.t(`quest.${q.id}.reward`) : "",
                gold: q ? q.gold : 0,
                // наградные карты (W32): id ряда и его геометрия (пробы),
                // состояние ховер-зума
                cards: cur.phase === "final" && cur.rewardCards
                    ? [...cur.rewardCards] : null,
                cardUi: cur.phase === "final" && cur.cardUi
                    ? cur.cardUi.map((c) => ({ ...c })) : null,
                zoom: cur.zoomer ? cur.zoomer.state() : null,
                // текстовый фрейм фазы реплик (W33, пробы): левый край,
                // ширина переноса и фактические зазоры до портретов
                txt: cur.vn ? {
                    x: Math.round(cur.nameL.position.x),
                    w: Math.round(cur.body.style.wordWrapWidth),
                    padL: Math.round(cur.nameL.position.x
                        - (cur.npcSp.x + cur.npcSp.width / 2)),
                    padR: Math.round((cur.heroSp.x - cur.heroSp.width / 2)
                        - (cur.nameL.position.x
                            + cur.body.style.wordWrapWidth)),
                } : null,
                arrowOn: cur.checkbox ? !!cur.checkbox() : null,
                // W233: подзаголовок окна («новое задание» / «выполнено»)
                sub: cur.phase === "final" && (cur.kind === "notice" || cur.kind === "reward")
                    ? GAME_LOC.t(cur.kind === "notice" ? "quest.newHeader" : "quest.doneHeader")
                    : null,
                buttons: cur.phase === "final"
                    ? (cur.kind === "announce"
                        ? [GAME_LOC.t("quest.decline"), GAME_LOC.t("quest.accept")]
                        : [GAME_LOC.t(cur.kind === "reward" ? "quest.claim" : "quest.close")])
                    : [],
                modal: (cur.ctx.questModal || 0) > 0,
            };
        },
        tap: () => {
            if (!cur) return false;
            if (cur.phase === "lines") { advance(); return true; }
            if (cur.dragonEnc) {
                // W229: Эскейп в выборе — «Отказаться»/«Закрыть» (без боя)
                if (cur.escapeBtn) cur.escapeBtn.emit("pointertap");
                return true;
            }
            if (cur.primary) cur.primary.emit("pointertap");
            return true;
        },
        // пробы: нажать кнопку диалога дракона (fight|decline|close)
        tapDragon: (which) => {
            if (!cur || !cur.dragonEnc || cur.phase !== "choice") return false;
            const b = which === "fight" ? cur.fightBtn : cur.escapeBtn;
            if (!b) return false;
            b.emit("pointertap");
            return true;
        },
        // пробы: отказ от выдачи (квест остаётся невзятым)
        tapDecline: () => {
            if (!cur || cur.phase !== "final" || !cur.declineBtn) return false;
            cur.declineBtn.emit("pointertap");
            return true;
        },
        // пробы: узлы ряда наградных карт (эмит pointerover/out без мыши)
        rewardCardNodes: () => (cur && cur.cardNodes
            ? cur.cardNodes.filter((n) => !n.destroyed) : []),
    };
})();
