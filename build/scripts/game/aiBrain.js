// ИИ: «МОЗГ» (W349, юзер: «AI должен быть настолько сильным, насколько это
// возможно») — розыгрыши выбираются по ПОСЛЕДСТВИЯМ, а не по правилам.
// На каждое решение ИИ снимает копию боя и пробует варианты НАСТОЯЩИМ
// движком: сыграл карту (карта × клетка/цель) → закончил ход → соперник
// начал свой (тики, марш) → ещё 3 раунда без новых карт (judge) → оценка
// позиции сетью (aiBrainEval.js). Лучший вариант играется вживую, и всё
// считается заново от нового положения; ни один не лучше «ничего не играть» —
// розыгрыши закончены.
// Скрытое от ИИ в просчёте скрыто: чужие ловушки, чужая рука (замешана
// в колоду), порядок колод.
//
// Три части:
//   createBrain()   — «мозг»: ТЕНЕВАЯ арена (второй контекст A на тех же
//                     модулях боя, без показа и таймеров) и поиск хода;
//   brainLink       — связь: в браузере мозг живёт в отдельных потоках
//                     (aiWorker.js) и картинку не тормозит; симулятор
//                     (for_work/sim_fast.mjs) держит его в своём процессе;
//   installAiBrain  — розыгрыш полухода по ответам мозга (brainTurn из
//                     aiPlay). Нет ответа (поток не поднялся, сбой,
//                     таймаут) — остаток хода играет прежний ИИ (aiPlay.js).
// Описание, обучение модели и грабли — docs/ai_brain.md.
(function () {
    const NS = globalThis.GAME_ARENA = globalThis.GAME_ARENA || {};

    // «Дыра» — заглушка любых объектов показа (PIXI, узлы, document): любое
    // свойство и вызов дают её же, записи пропадают
    NS.makeHole = function makeHole() {
        const nothing = function* () {};
        const H = new Proxy(function () {}, {
            get(t, k) {
                if (k === "destroyed") return false;
                if (k === "then") return undefined; // await дыры не виснет
                if (k === "toJSON") return () => undefined;
                if (k === Symbol.toPrimitive) return (h) => (h === "string" ? "" : 0);
                if (k === Symbol.iterator) return nothing;
                if (k === "length" || k === "width" || k === "height"
                    || k === "x" || k === "y") return 0;
                return H;
            },
            set: () => true,
            apply: () => H,
            construct: () => H,
            has: () => true,
            deleteProperty: () => true,
        });
        return H;
    };

    // настройки поиска (симулятор подменяет их для сравнений)
    NS.BRAIN_OPT = {
        k: 1,        // проб на вариант (скрытое и случайное — заново в каждой)
        // насколько вариант должен быть лучше «ничего не играть» — в равной
        // игре; у краёв (шанс 1 % или 99 %) порог во столько же раз мельче
        // самих разниц: иначе ИИ в трудном положении сдаётся и стоит
        eps: 0.002,
        pairs: 5,    // пары: столько лучших первых карт…
        per: 2,      // …и столько вариантов каждой второй карты
        draw: 1,     // добор конца хода — по оценке (0 — по правилам)
        kd: 3,       // раскладов колоды на каждый вариант добора
        // карта сверх предела руки должна окупать себя с запасом (в равной
        // игре): из взятых мозг оставляет лучшие по СВОЕЙ же цене, и большой
        // добор кажется ему выгоднее, чем есть. Энергии в запасе хотя бы
        // столько, сколько во втором числе, — девать её некуда, порога нет
        over: [0.008, 12],
        // вглубь: ход доигран, соперник ответил своим лучшим ходом
        top: 0,      // столько разных первых карт сравнить (0 — не смотреть)
        n: 6,        // …на стольких раскладах скрытого
        ms: 0,       // …пока не вышло время решения, мс (0 — без часов)
        nd: 0,       // добор — тоже вглубь, на стольких раскладах (0 — мелко)
        msd: 0,      // …и на это отдельное время, мс
        drawPrior: 6, // …вес мелкой оценки добора — в «пробах»
        ext: 2,      // линию перед этим доиграть: ещё до стольких карт
        prior: 1,    // вес первой (мелкой) оценки — в «пробах»
        next: 0,     // после ответа — ещё столько полуходов: 1 — свой
                     // следующий ход (цена его лучшей линии), 2 — он сыгран и
                     // снова ответ соперника…
        reply: { pairs: 3, per: 1, draw: 0, top: 0 }, // как думает соперник
        // поправка за оплошность в просчёте вперёд: за жизнь своих, снятую
        // своим же «Выстрелом», и за ход, что свой «Сдвиг» ждёт клетку,
        // занятую своим. Разница мест мельче — поправка решает, где стоять,
        // но нужному ходу не помеха
        slip: [0.015, 0.02],
    };
    // бой на глазах игрока: думать вглубь до ms на решение — столько же
    // длится показ одной карты врага. Промотка Арены — без глубины
    NS.BRAIN_LIVE = { top: 8, n: 16, ms: 800, next: 3, nd: 12, msd: 400 };
    // …и впрок: пока держится карта на экране или идёт марш
    NS.BRAIN_AHEAD = { ...NS.BRAIN_LIVE, top: 10, n: 64, nd: 32 };

    // сколько верхних карт своей колоды открывает заклинание («Плен» — всю
    // руку соперника): выбирать из них — мозгу (peek)
    const peekOf = (s) => (s.captivate ? Infinity
        : s.search || s.searchUnit || s.seek || s.timeSearch || s.terrainScout || s.journey || 0);

    const better = (v, than, eps) => v > than + eps * 4 * than * (1 - than) + 1e-7;
    // Проиграть позже — лучше, выиграть раньше — лучше: столько стоит
    // полуход. Иначе в безнадёжном положении все ходы равны, и ИИ стоит
    const LATE = 0.002;
    // Выбор из линий просчёта вглубь { c, v — мелкая оценка, s — сумма
    // глубоких, n — сколько их }; c: null — «ничего не играть», у остальных
    // v и s — ВЫИГРЫШ ПРОТИВ НЕГО на тех же раскладах. m — средняя цена,
    // мелкая оценка — с весом prior «проб». Линии, отсеянные на полпути, не
    // в счёт
    function pick(all, o) {
        const pass = all.find((l) => !l.c), mean = (l) => (l.s + l.v * o.prior) / (l.n + o.prior);
        let most = 0, top = null;
        pass.m = mean(pass);
        for (const l of all) if (l.c) {
            l.m = pass.m + mean(l);
            most = Math.max(most, l.n);
        }
        for (const l of all)
            if (l.c && l.n >= most * 0.6 && (!top || l.m > top.m)) top = l;
        return top && better(top.m, pass.m, o.eps) ? top : pass;
    }
    // сколько карт взять: c — число, v и s — выигрыш против добора по правилам
    function pickDraw(all, o) {
        let most = 0, top = { c: null, m: 0 };
        for (const l of all) {
            l.m = (l.s + l.v * o.drawPrior) / (l.n + o.drawPrior);
            most = Math.max(most, l.n);
        }
        for (const l of all) if (l.n >= most * 0.6 && l.m > top.m) top = l;
        return top.c;
    }
    // Надежды нет ни в одной линии: против лучших ответов все ходы равны. Но
    // живой соперник ошибается — решает мелкая оценка (в ней он карт не играет):
    // её лучшая карта, а нет такой — стоп. Если и ей видно одно поражение, ход
    // доигрывает прежний ИИ: по правилам, но не опуская рук
    function lost(all, pass, o) {
        if (!pass.n || pass.m >= LATE * 6) return null;
        let top = null;
        for (const l of all) if (l.c && (!top || l.v > top.v)) top = l;
        return top && better(pass.v + top.v, pass.v, o.eps) ? { ...top.c }
            : pass.v < LATE ? { rules: true } : null;
    }
    // Ответы нескольких потоков на один вопрос — в один: каждый считал на
    // своих раскладах скрытого, суммы складываются
    function sum(lists) {
        const by = new Map();
        for (const list of lists) for (const l of list) {
            const k = JSON.stringify(l.c);
            let x = by.get(k);
            if (!x) by.set(k, x = { c: l.c, v: 0, s: 0, n: 0, w: 0 });
            x.v += l.v;
            x.s += l.s;
            x.n += l.n;
            x.w++;
        }
        const all = [...by.values()];
        for (const x of all) x.v /= x.w;
        return all;
    }
    NS.brainMerge = function brainMerge(rs) {
        const deep = rs.filter((r) => r.root);
        const draw = (list) => {
            const ds = list.filter((r) => r.stop && r.draws);
            return ds.length ? pickDraw(sum(ds.map((r) => r.draws)), NS.BRAIN_OPT)
                : (list.find((r) => r.stop && r.draw !== null) || { draw: null }).draw;
        };
        // играть нечего — весь вопрос в том, сколько карт взять
        if (!rs[0].root) return rs[0].stop ? { ...rs[0], draw: draw(rs) } : rs[0];
        if (deep.length < 2) return rs[0];
        const all = sum(deep.map((r) => r.root)), best = pick(all, NS.BRAIN_OPT);
        const c = best.c || lost(all, best, NS.BRAIN_OPT);
        if (c) return { ...c, v: best.m, n: best.n };
        return { stop: true, v: best.m, n: best.n, draw: draw(deep) };
    };

    // ══ МОЗГ ═══════════════════════════════════════════════════════════════
    NS.createBrain = function createBrain(cfg = {}) {
        const { CARDS, HEROES } = globalThis.GAME_DATA;
        const H = NS.makeHole(), DONE = Promise.resolve();
        const OPT = Object.assign({}, NS.BRAIN_OPT, cfg.opt || {});
        // ── теневая арена: модули боя на заглушках показа ──────────────────
        const G = { settings: {}, heroId: null, deck: [], dungeon: null, equip: H };
        const A = NS.createArenaScene({
            G, ui: H, world: H, app: H, camera: H, audio: H, assets: H,
            uiTex: () => H, creatureSheets: null,
            scenes: { go() {}, add() {}, current: "arena" },
            scheduler: { after() {}, every() {} },
            input: { wasPressed: () => false, isDown: () => false, isPressed: () => false },
            sfx() {}, music() {}, footstep() {}, heroHover() {},
        }).api.__A();
        // W381: просчёт мозга — без пауз 0.2с между тиками массового урона
        // (все удары синхронно, как раньше; пауза — только показ в игре)
        A.paceOff = true;
        const NOHERO = { id: null, ability: null, elems: [], baseHp: 20 };
        // бой теневой арены — «бой Арены» в промотке (B.watch, arenaWatch.js):
        // ходящий всегда в «e», зеркало рассадки — штатный watchSwap,
        // ответные касты кресла «p» решает ИИ, звуков и частиц нет
        let seatP = NOHERO, seatE = NOHERO; // герои кресел — готовыми
        const seat = () => {
            const s = A.B.watch.seats;
            seatP = HEROES[s.p] || NOHERO;
            seatE = HEROES[s.e] || NOHERO;
        };
        A.heroDefOf = (side) => (side === "e" ? seatE : seatP);
        A.root = H;
        for (const k of ["refreshHud", "refreshSlider", "refreshProtectMark",
            "redrawTraps", "layoutHand", "banner", "redrawHighlight",
            "syncFxMarks", "floatText", "fxEvent", "fxSpellCast",
            "showEnemyCard", "showEnemyBack", "hideEnemyCard", "flyEnemyDiscard",
            "tokenPanelClose", "tagPanelClose", "projPanelClose", "tomePanelClose",
            "punch", "fadeOut", "hpShow", "glide", "setWalk", "sfx",
            "watchBanner"]) A[k] = () => {};
        A.enemyFlyCard = () => DONE;
        A.enemyPlayDelay = () => 0;
        A.makeUnitNode = A.markNode = () => H;
        // «после явления» (рывок, удар призыва) в игре ждёт портал — здесь
        // исполняется на первой же паузе
        const flush = () => {
            let guard = 0;
            while (A.arrivals.length && guard++ < 200) {
                const a = A.arrivals.pop();
                if (!A.B.units.includes(a.u) || !a.after) continue;
                const fns = a.after;
                a.after = null;
                for (const fn of fns) fn();
            }
        };
        A.delay = () => { flush(); return DONE; };
        // чья победа: flip — кресла поменяны относительно начала просчёта
        let flip = false, won = null;
        const swap0 = A.watchSwap;
        A.watchSwap = () => {
            flip = !flip;
            [seatP, seatE] = [seatE, seatP];
            EV.swap();
            swap0();
            // снаряжение пересаживается вместе с игроком: жезл и сапоги
            // (gearSide, arenaBoard.js) и выпитое зелье регенерации
            const { watch, regen } = A.B;
            watch.gear = watch.gear === "p" ? "e" : "p";
            if (regen) [regen.p, regen.e] = [regen.e, regen.p];
        };
        A.finish = (victory) => {
            if (A.B.phase === "over") return;
            A.B.phase = "over";
            won = (victory ? "p" : "e") === (flip ? "p" : "e");
        };
        // добор конца хода: задан просчётом или по правилам (enemyDrawPlan).
        // Можно и сверх предела руки — лишнее уйдёт в сброс (aiTrimHand)
        let drawPick = null;
        const drawRule = A.enemyDrawPlan;
        const drawMax = () => Math.min(A.spheresTotal(),
            A.B.eDeck.length + A.B.eDiscard.length);
        A.enemyDrawPlan = () => (EV.more() ? 0 : drawPick === null ? drawRule()
            : Math.min(drawPick, drawMax()));
        // в просчёте открытые карты берут по правилам, лишнее сбрасывают по
        // цене карт, какую видит сеть (price — своя у каждого решения)
        let price = null, mine = false, cuts = 0;
        A.brainPeek = () => null;
        A.brainTrim = () => {
            if (EV.more()) return null;
            cuts++;
            if (!price) return null;
            const B = A.B, p = (id) => EV.priceOf(price, id, B.eEnergy);
            return B.eHand.slice().sort((a, b) => p(a) - p(b))
                .slice(0, B.eHand.length - A.handMax("e"));
        };
        const EV = NS.createEval(A);
        const model = cfg.model === undefined ? globalThis.GAME_BRAIN_MODEL : cfg.model;
        if (model) { // W388: модель, разошедшаяся со списками cards/heroes, не грузится
            const bad = NS.brainModelProblem(model);
            if (bad) throw new Error("модель мозга не согласована: " + bad);
            EV.load(model); // null — только признаки (запись для обучения)
        }
        // Вместо розыгрышей соперника — остановка: положение достигнуто
        // (там), его оценит judge. handOver — оценки не надо: положение (held)
        // заберёт просчёт вглубь
        let there = false, handOver = false, held = null;
        let fault = 0; // поправка за оплошности (slip) в последней линии
        A.aiPlay = async () => {
            if (EV.more()) { // просчёт вперёд: карт никто не играет
                EV.step(A.B);
                A.B.stopped = !EV.more();
                return;
            }
            there = true;
            if (handOver) {
                A.aiTurnStart(); // дальше этот ход разыгрывает поиск
                held = { b: A.B, second: flip ? !SECOND : SECOND, mine: !flip };
            }
            A.B.stopped = true;
        };
        // полуход соперника ходящего: смена кресел, тики, марш, розыгрыши
        async function nextHalf(second) {
            const B = A.B;
            if (second) B.turnNo += 1; // полный ход — шкала +1
            A.watchSwap();
            B.heroFlags.lastCard = { p: false, e: false };
            await A.enemyTurn();
        }
        // бой из положения остановки без новых карт, пока просчёту есть что
        // считать
        async function ahead(second) {
            const B = A.B, f0 = flip;
            EV.look(B, second);
            B.stopped = false;
            await A.enemyTurnTail();
            while (EV.more() && B.phase !== "over") {
                await nextHalf(second);
                second = !second;
            }
            EV.end(B, f0 ? won : !won);
        }
        // Оценка положения остановки — шанс того, чей ход просчитан. Сеть
        // смотрит глазами кресла «p»; «Временная петля» — снова свой ход («e»)
        async function judge() {
            const st = A.B.watch.seats, f0 = flip;
            EV.heroes(st.p, st.e);
            await ahead(f0 ? !SECOND : SECOND);
            const v = EV.value(f0);
            mine = f0;
            if (!f0) return 1 - v;
            const k = EV.slips(...OPT.slip) * 4 * v * (1 - v);
            fault += k;
            return v - k;
        }

        // ── копия боя ──────────────────────────────────────────────────────
        // Положение разбирается ОДИН раз (planOf): список его объектов и
        // ссылок между ними. Копия на пробу (clone) — поверхностные клоны по
        // списку и расстановка ссылок: общие объекты (ловушка на существе)
        // остаются общими. Деф карты и узел — ссылкой на исходные
        let objs = [], kinds = [], refO = [], refK = [], refT = [];
        function planOf(root) {
            const ids = new Map();
            objs = []; kinds = []; refO = []; refK = []; refT = [];
            const visit = (v) => {
                const known = ids.get(v);
                if (known !== undefined) return known;
                const n = objs.length;
                ids.set(v, n);
                objs.push(v);
                kinds.push(Array.isArray(v) ? 1 : v instanceof Set ? 2 : v instanceof Map ? 3 : 0);
                if (kinds[n] < 2) for (const k in v) {
                    if (k === "def" || k === "node") continue;
                    const x = v[k];
                    if (x === null || typeof x !== "object") continue;
                    const t = visit(x);
                    refO.push(n); refK.push(kinds[n] ? +k : k); refT.push(t);
                }
                return n;
            };
            visit(root);
        }
        const made = [];
        function clone() {
            for (let i = 0; i < objs.length; i++) {
                const v = objs[i], k = kinds[i];
                made[i] = k === 0 ? { ...v } : k === 1 ? v.slice()
                    : k === 2 ? new Set(v) : new Map(v); // в множествах боя — только id
            }
            for (let i = 0; i < refO.length; i++) made[refO[i]][refK[i]] = made[refT[i]];
            return made[0];
        }

        // ── ГПСЧ просчёта: на время решения подменяет Math.random ──────────
        let rs = 0;
        const lcg = (x) => () => (x = (Math.imul(x, 1103515245) + 12345) & 0x7fffffff);
        const rnd = () => { // mulberry32
            rs = (rs + 0x6D2B79F5) | 0;
            let t = Math.imul(rs ^ (rs >>> 15), 1 | rs);
            t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
        const shuffle = (a) => {
            for (let i = a.length - 1; i > 0; i--) {
                const j = (rnd() * (i + 1)) | 0, t = a[i];
                a[i] = a[j];
                a[j] = t;
            }
            return a;
        };
        const hashOf = (s) => { // FNV-1a: одно положение — одно решение
            let h = 0x811c9dc5;
            for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
            return h >>> 0;
        };

        // ── положение из снимка живого боя (brainRequest ниже) ─────────────
        let ROOT = null, SECOND = true;
        const STRUCT = { units: 1, traps: 1, delayed: 1, firewalls: 1 };
        function setRoot(req) {
            const S = JSON.parse(req.b), b = {}, rev = A.__snapRevive;
            const defOf = (d) => (typeof d === "string" ? CARDS[d] : rev(d));
            G.dungeon = req.cave || null;
            G.heroId = req.seats.p;
            SECOND = !!req.second;
            for (const k in S) if (!STRUCT[k]) b[k] = rev(S[k]);
            b.units = S.units.map((ru) => {
                const u = {};
                for (const k in ru) u[k] = k === "def" ? defOf(ru.def) : rev(ru[k]);
                u.node = H;
                return u;
            });
            A.B = b;
            b.traps = {};
            b.delayed = {};
            for (const s of ["p", "e"]) {
                b.traps[s] = S.traps[s].map((t) => ({ ...t, def: defOf(t.def),
                    unit: t.unit && t.unit.__uref ? A.unitAt(t.unit.__uref[0], t.unit.__uref[1]) : null }));
                b.delayed[s] = S.delayed[s].map((e) => ({ ...e, node: null }));
            }
            b.firewalls = S.firewalls.map((f) => ({ ...f }));
            b.playLog = [];
            b.stopped = false;
            b.phase = "enemy";
            b.turnSide = "e";
            // gear — кресло игрока: вопрос всегда задаёт враг, игрок — в «p»
            b.watch = { seats: { p: req.seats.p, e: req.seats.e }, half: 0, gear: "p",
                turbo: true, show: false, running: true, pDeckBase: [], holdOther: null };
            ROOT = b;
            seat();
            A.aiWSync();
            planOf(b);
            if (model) EV.decks(b);
        }
        function fresh(b) {
            A.B = b;
            seat();
            A.arrivals.length = A.moves.length = A.floats.length = A.punches.length = A.shots.length = 0;
            A.__castChain = [];
            A.dmgSrcStack = [];
            EV.halt();
            flip = there = false;
            won = null;
            return b;
        }
        // начало пробы: свежая копия, свой поток случайностей, скрытое — скрыто.
        // open — сколько верхних карт своей колоды уже открыто (Infinity —
        // открыта рука соперника)
        let open = 0;
        function begin(seed) {
            rs = seed | 0;
            const b = fresh(clone());
            // чужие ловушки: места видны («?» на поле), карты — нет: на
            // каждом — случайная ловушка того же рода из колоды соперника
            if (b.traps.p.length) {
                const own = b.traps.p.map((t) => A.cardIdOf(t.def));
                const kin = [[], []];
                for (const id of own.concat(b.hand, b.deck, b.discard)) {
                    const d = CARDS[id];
                    if (d && d.type === "trap") kin[A.aiTrapOnUnit(d) ? 1 : 0].push(d);
                }
                for (const t of b.traps.p) {
                    const k = kin[A.aiTrapOnUnit(t.def) ? 1 : 0];
                    if (k.length) t.def = k[(rnd() * k.length) | 0];
                }
            }
            const known = open < Infinity && open ? b.eDeck.splice(-open) : [];
            shuffle(b.eDeck).push(...known);
            if (open === Infinity) { shuffle(b.deck); return; }
            const n = b.hand.length, pool = shuffle(b.hand.concat(b.deck));
            b.hand = pool.slice(0, n);
            b.deck = pool.slice(n);
        }
        const over = () => (A.B.phase === "over" ? (won ? 1 : 0) : null);
        // есть чем заплатить: энергия — или, у «Возжённого нетопыря», сброс
        // карт ровно на его цену (платит сам aiPlayCard)
        const canPay = (id, d) => A.effCost(id, "e") <= A.B.eEnergy
            || !!(d.flyAltCost && A.altCostSubset(A.B.eHand, id, d.cost || 0));

        // ── розыгрыш карты в просчёте — тем же кодом, что вживую ───────────
        // c: { id, sp: клетка, tg: цель заклинания (aiAim в aiPlay.js), u: цель —
        // существо или постройка, chaos: жертва мага }; действие постройки или
        // «Фолианта» — { act, at, … } (aiAct)
        let aim = null, aimId = null; // фактическая цель заклинания (из журнала)
        // «Опутывание корней»: ловушка и под стоящее существо
        const anyCell = (d) => d.type === "trap" && d.trap.effect === "entangle";
        A.logPlay = (side, id, a) => { if (side === "e" && id === aimId) aim = a && a.u; };
        async function play(c) {
            const B = A.B, id = c.id, def = CARDS[id];
            if (c.act) {
                const r = await A.aiAct(c);
                flush();
                if (!A.checkEnd()) A.aiCryptTake();
                return r === "played" || r === "over";
            }
            if (!def || B.eHand.indexOf(id) < 0 || A.costBanned(id)
                || !canPay(id, def)) return false;
            let why;
            if (c.chaos) why = await A.aiChaosCard(id);
            else {
                let spot = c.sp, tu = null;
                const sp = def.type === "spell";
                if (sp) {
                    if (!A.aiSpellPlayable(def, false, true)) return false;
                    // карты ПРИЗЫВА (W411): клетка — только свободная в
                    // СВОЕЙ зоне призыва (варианты spellOptions)
                    if (def.spell.target === "summonCell") {
                        const c0 = c.tg && c.tg[0], r0 = c.tg && c.tg[1];
                        if (!Array.isArray(c.tg) || !A.deployRows("e").includes(r0)
                            || A.unitAt(c0, r0)) return false;
                    }
                    if (c.u) tu = A.unitAt(c.tg[0], c.tg[1]);
                } else if (def.type === "trap" && A.aiTrapOnUnit(def)) {
                    spot = A.aiTrapUnit(def, c.tg);
                    if (!spot) return false;
                } else if (!spot || (A.unitAt(spot[0], spot[1]) && !anyCell(def))
                    || (def.type === "unit" && A.bubbleBlocked("e", id))) return false;
                aim = null;
                aimId = id;
                // tg нужен и не-заклинаниям: у карт-призывов с жетоном
                // (sg249/sg250) в нём клетка + распределение очков
                why = await A.aiPlayCard(id, spot, c.tg || null);
                aimId = null;
                // названная цель карте не подходит — такого розыгрыша нет
                if (sp && c.u && aim !== tu) return false;
            }
            flush();
            if (!A.checkEnd()) A.aiCryptTake(); // «Склеп»: следующая карта сброса
            return why === "played" || why === "over";
        }
        // ── конец хода и начало хода соперника до его розыгрышей ───────────
        // drop — карты уже взяты, осталось сбросить лишнее (trim ниже)
        async function endTurn(drop) {
            let w = over();
            if (w !== null) return w;
            if (drop) await A.enemyTurnEnd(drop);
            else await A.enemyTurnTail();
            drawPick = null; // дальше (ход «Временной петли») — по правилам
            flush();
            w = over();
            if (w !== null) return w;
            if (!there) { // нет — «Временная петля»: ещё один свой ход
                await nextHalf(SECOND);
                w = over();
                if (w !== null) return w;
            }
            return handOver ? 0 : there ? judge() : 0.5;
        }

        // ── поиск ──────────────────────────────────────────────────────────
        const ST = { decisions: 0, evals: 0, errs: 0, err: null };
        const fail = (e) => {
            ST.errs++;
            ST.err = String((e && e.stack) || e).slice(0, 600);
        };
        // средняя оценка линии розыгрышей; −1 — линия не играется.
        // draw — сколько карт взять в конце хода (null — по правилам)
        async function evalLine(line, seeds, draw = null) {
            let s = 0;
            fault = 0;
            for (const seed of seeds) {
                let v = -1;
                ST.evals++;
                try {
                    begin(seed);
                    let ok = true;
                    for (const c of line) {
                        if (!(await play(c))) { ok = false; break; }
                        if (A.B.phase === "over") break;
                    }
                    drawPick = draw;
                    if (ok) v = await endTurn();
                } catch (e) { fail(e); }
                drawPick = null;
                if (v < 0) return -1;
                s += v;
            }
            fault /= seeds.length;
            // одинаковые места дают одну цену с точностью до хвоста дроби —
            // срезать его: порядок равных тогда у всех потоков один
            return Math.round(s / seeds.length * 1e6) / 1e6;
        }
        // та же карта с той же ценой — то же самое место: на пустом поле все
        // пять колонок одинаковы, считать их по отдельности незачем
        const twin = (list, x) => list.some((y) => y.c.id === x.c.id && y.v === x.v);
        // добор: цена каждого числа карт, какое даёт шкала, против добора по
        // правилам. Сверх предела руки — всё реже: +1, +2, +3, +5, +8…, и
        // каждая лишняя карта обязана окупить себя с запасом (over), если
        // энергии не в избытке
        async function draws(seeds) {
            let max = 0, free = 0;
            try {
                begin(seeds[0]);
                max = drawMax();
                free = A.handMax("e") - A.B.eHand.length;
            } catch (e) { return []; }
            const all = [], rule = await evalLine([], seeds);
            if (rule < 0) return all;
            free = Math.max(0, free);
            const fee = ROOT.eEnergy < OPT.over[1] ? OPT.over[0] * 4 * rule * (1 - rule) : 0;
            for (let d = 0, step = 1; d <= max; d += step) {
                const v = await evalLine([], seeds, d);
                if (v >= 0) all.push({ c: d, v: v - rule - fee * Math.max(0, d - free),
                    line: [], draw: d, s: 0, n: 0 });
                if (d >= free + 3) step++;
            }
            return all.sort((a, b) => b.v - a.v);
        }
        // Карты взяты, рука больше предела: что сбросить. Лишнего много —
        // сперва по цене карт, последние три — по одной: ту, без которой
        // положение лучше всего
        async function trim(rand) {
            const rest = ROOT.eHand.slice(), drop = [], seeds = [rand(), rand(), rand()];
            let extra = rest.length - A.handMax("e");
            if (extra > 3) {
                mine = false;
                begin(seeds[0]);
                await endTurn(drop);
                if (mine) {
                    const to = EV.worth(), p = (id) => EV.priceOf(to, id, ROOT.eEnergy);
                    rest.sort((a, b) => p(a) - p(b));
                    drop.push(...rest.splice(0, extra - 3));
                    extra = 3;
                }
            }
            for (let i = extra; i > 0; i--) {
                let best = null;
                for (const id of new Set(rest)) {
                    let s = 0;
                    for (const seed of seeds) {
                        begin(seed);
                        s += await endTurn([...drop, id]);
                    }
                    if (!best || s > best.s) best = { id, s };
                }
                drop.push(best.id);
                rest.splice(rest.indexOf(best.id), 1);
            }
            return { drop };
        }
        // Заклинание id открыло карты: верх своей колоды или руку соперника.
        // Какую из них взять — { tg } для aiAim; подходит ли, проверит эффект
        async function peek(id, rand) {
            const s = CARDS[id].spell, n = peekOf(s), ids = s.captivate ? ROOT.hand
                : ROOT.eDeck.slice(-n), seeds = [rand(), rand(), rand()];
            const kinds = [...new Set(ids)], all = kinds.map((x) => [x]);
            if (s.seekPicks > 1) { // две карты: пара
                all.length = 0;
                ids.forEach((x, i) => ids.slice(i + 1).forEach((y) => {
                    if (!all.some(([a, b]) => (a === x && b === y) || (a === y && b === x)))
                        all.push([x, y]);
                }));
            }
            open = n;
            try {
                let best = null;
                for (const tg of all) {
                    const v = await evalLine([{ id, tg }], seeds);
                    if (v >= 0 && (!best || v > best.v)) best = { tg, v };
                }
                return best;
            } finally { open = 0; }
        }
        // все варианты хода из положения: карта × клетка/цель и действия
        // построек. Выгоду не угадываем — её считает evalLine
        // типы целей «существо/постройка»: [чья сторона, только существа].
        // Подходит ли цель самой карте, решает её эффект — неподходящие
        // варианты отсеет play()
        const ON_UNIT = { anyUnit: ["", 1], anyUnitDmg: ["", 0], ownUnit: ["e", 1],
            enemyUnit: ["p", 1], ownBuilding: ["e", 0], anyObj: ["", 0], anyUnitOrFoe: ["p", 1] };
        function options() {
            const B = A.B = ROOT, out = [], seen = new Set();
            // «Искусственный маг»: первая карта хода — жертва без эффекта
            const chaos = A.heroHasAbility("e", "chaosPlay") && !B.chaosUsed;
            // клетку под своей меткой «Сдвига» не занимаем, пока есть другие.
            // Существу — можно, если до прихода ещё ход: оно успеет уйти
            const spread = (all) => [1, 0].map((walks) => {
                const ok = all.filter((c) => !B.delayed.e.some((d) => d.col === c[0]
                    && d.row === c[1] && !(walks && d.left > 1)));
                return ok.length ? ok : all;
            });
            const cells = spread(A.freeCells(A.deployRows("e")));
            // «Мира» (firstSummonAnyCell — своя или взятая «Обращением
            // потока»): первое существо боя встаёт в любую свободную клетку.
            // До W392 мозг искал места только в своих рядах — способность
            // пропадала даром
            const anyCells = A.summonAnyCellReady("e")
                ? spread(A.freeCells(A.summonRows("e", { type: "unit" }))) : null;
            for (const id of B.eHand) {
                if (seen.has(id)) continue;
                seen.add(id);
                const d = CARDS[id];
                if (!d || A.costBanned(id) || !canPay(id, d)) continue;
                if (chaos) { out.push({ id, chaos: true }); continue; }
                if (d.type === "unit" || d.type === "building") {
                    // призыв с жетоном (sg249/sg250): клетка + сколько очков в урон
                    const md = d.summonToken && CARDS[d.summonToken] ? CARDS[d.summonToken] : d;
                    const walks = d.type === "unit" && md.speed > 0 && !md.delay;
                    const at = d.type === "unit" && anyCells ? anyCells : cells;
                    const pool = at[walks ? 0 : 1];
                    if (d.type === "unit" && d.summonPoints) {
                        for (const c of pool)
                            for (let i = 0; i < d.summonPoints; i++)
                                out.push({ id, sp: c, tg: [c[0], c[1], i] });
                    } else for (const c of pool) out.push({ id, sp: c });
                } else if (d.type === "trap") {
                    if (A.aiTrapOnUnit(d)) {
                        for (const u of B.units) {
                            const tg = [u.col, u.row];
                            if (A.aiTrapUnit(d, tg)) out.push({ id, tg });
                        }
                        continue;
                    }
                    // ловушки — по выбору правил и перед каждым чужим существом
                    const got = new Set(), put = (c, r) => {
                        if (r < 0 || r >= A.GRID || A.unitAt(c, r) || got.has(c + "," + r)) return;
                        got.add(c + "," + r);
                        out.push({ id, sp: [c, r] });
                    };
                    const t = A.aiTrapSpot(d);
                    if (t) put(t[0], t[1]);
                    for (const u of B.units) if (u.side === "p" && u.def.type === "unit") {
                        put(u.col, u.row - 1);
                        if (anyCell(d)) out.push({ id, sp: [u.col, u.row] });
                    }
                } else if (d.type === "spell" && A.aiSpellPlayable(d, false, true))
                    spellOptions(B, id, d.spell, out);
            }
            // «Летучий остров» и «Живой фолиант» — действия на поле
            for (const u of B.units) {
                if (u.side !== "e") continue;
                const at = [u.col, u.row];
                if (u.def.islandAct && !u.islandUsed) for (const t of B.units)
                    if (t.side === "e" && A.effCreature(t))
                        out.push({ act: "isle", id: "isle", at, tg: [t.col, t.row] });
                if (u.def.tome) for (const mode of ["attack", "move"])
                    if (mode === "attack" ? A.tomeAttackOk(u) : A.tomeMoveOk(u))
                        for (const id of new Set(B.eHand)) out.push({ act: "tome", id, at, mode });
            }
            return out;
        }
        function spellOptions(B, id, s, out) {
            const T = s.target, us = B.units, N = A.GRID;
            if (T === "summonCell") { // карты ПРИЗЫВА (W411): свободная клетка своей зоны
                const cells = spread(A.freeCells(A.deployRows("e")))[0];
                const picks = s.summonPoints
                    ? Array.from({ length: s.summonPoints }, (_, i) => i) : [null];
                for (const c of cells) for (const i of picks)
                    out.push({ id, tg: i === null ? [c[0], c[1]] : [c[0], c[1], i] });
                return;
            }
            if (T === "anyCell") { // ряд «Стены костров», колонка «Луча»
                for (let i = 0; i < N; i++) {
                    if (s.firewall) out.push({ id, tg: [0, i] });
                    else if (us.some((u) => u.col === i && u.def.type === "unit"))
                        out.push({ id, tg: [i, 0] });
                }
            } else if (T === "emptyCell") { // ряд «Культа», клетка «Толпы»
                for (const r of A.nearBaseRows("e")) for (let c = 0; c < N; c++) {
                    if (A.unitAt(c, r)) continue;
                    out.push({ id, tg: [c, r] });
                    if (s.cultRow) break;
                }
            } else if (T === "token") { // жетон «Сдвига»/«Возврата» ±2
                for (const d of B.delayed.e.concat(B.delayed.p,
                    us.filter((u) => u.def.type === "unit" && u.ret > 0)))
                    for (const dir of [-1, 1]) out.push({ id, tg: [d.col, d.row, dir] });
            } else if (s.swap) { // любая пара
                const ok = us.filter(A.spellAimable);
                ok.forEach((a, i) => { for (const b of ok.slice(i + 1))
                    out.push({ id, tg: [a.col, a.row, b.col, b.row] }); });
            } else if (T === "tagPick") { // метка и её предел («Эксперименты»)
                for (const tg of A.aiTagPicks()) out.push({ id, tg });
            } else if (s.projection) { // каждому жетону +1 или −1
                for (const dir of [1, -1]) out.push({ id, tg: [dir] });
            } else if (ON_UNIT[T]) {
                const [side, alive] = ON_UNIT[T];
                for (const u of us) {
                    if (!A.spellAimable(u) || (side && u.side !== side)
                        || (alive && !A.effCreature(u))) continue;
                    const tg = [u.col, u.row], hand = B.eHand.length - 1;
                    // «Огненный бич»: и сколько карт скинуть — добить или не тратить
                    if (s.dropHand) for (const n of new Set([0, 1, Math.min(u.hp, hand)]))
                        { if (n <= hand) out.push({ id, tg: [...tg, n], u: true }); }
                    else out.push({ id, tg, u: true });
                }
                if (T === "anyUnitOrFoe") out.push({ id, tg: [-1, -1] }); // база
            } else {
                const of = choices(B, id, s);
                for (const tg of of || []) out.push({ id, tg });
                if (!of || !of.length) out.push({ id });
            }
        }
        // выбор внутри заклинания без цели: кто, какая карта, сколько
        function choices(B, id, s) {
            const kinds = (ids, type) => [...new Set(ids)].filter((x) => CARDS[x]
                && CARDS[x].type === type && x !== id);
            const top = (ids, n) => ids.sort((a, b) =>
                A.aiCardPower(CARDS[b]) - A.aiCardPower(CARDS[a])).slice(0, n);
            if (s.forbidden || s.mindTorture || s.shroudBreak) return [["p"], ["e"]]
                .filter(([x]) => s.forbidden || (x === "p" ? B.hand.length : B.eHand.length > 1));
            if (s.raiseDead) return top(kinds(B.eDiscard, "unit"), 8).map((x) => [x]);
            if (s.discardPick)
                return top(kinds(B.eDiscard.concat(B.discard), "spell"), 8).map((x) => [x]);
            if (s.resurrect) return top(kinds(B.eDiscard, "unit")
                .filter((x) => !A.bubbleBlocked("e", x)), 4)
                .flatMap((x) => A.freeCells(A.summonRows("e", CARDS[x])).map((c) => [x, ...c]));
            if (s.grim) return [...new Set(B.eDeck.map((x) => CARDS[x].type))].map((t) => [t]);
            if (s.summonPoints)
                return Array.from({ length: s.summonPoints }, (_, i) => [i]);
            if (s.dicePlay) return Array.from({ length: Math.min(A.unitsInDiscard("e").length,
                B.eHand.filter((x) => x !== id).length) }, (_, i) => [i + 1]);
            return null;
        }
        const sameCell = (a, b) => !!a && !!b && a[0] === b[0] && a[1] === b[1];
        // можно ли добавить вариант c к линии: карт хватает, клетка не занята
        function fits(line, c) {
            let used = 0;
            for (const x of line) {
                if (sameCell(x.sp, c.sp)) return false;
                if (x.act && c.act) { if (x.act === c.act && sameCell(x.at, c.at)) return false; }
                else if (!x.act && !c.act && x.id === c.id) used++;
            }
            return !used || ROOT.eHand.filter((x) => x === c.id).length > used;
        }
        // поиск хода из положения ROOT. o — настройки, rand — ряд случайных
        // чисел решения, t0 — начало отсчёта времени (o.ms)
        async function search(o, rand, t0) {
            const seeds = [];
            for (let i = 0; i < o.k; i++) seeds.push(rand());
            const cs = options();
            if (!cs.length && !o.draw && !o.value) return { stop: true };
            price = null;
            mine = false;
            cuts = 0;
            const pass = { c: null, v: await evalLine([], seeds), line: [] };
            if (pass.v < 0) return null; // сам просчёт сломан — пусть ходит прежний ИИ
            if (model && mine) {
                price = EV.worth();
                if (cuts) pass.v = await evalLine([], seeds);
            }
            pass.k = fault;
            const v0 = pass.v;
            const ev = [];
            for (const c of cs) {
                const v = await evalLine([c], seeds);
                if (v >= 0) ev.push({ c, v, k: fault, line: [c] });
            }
            ev.sort((a, b) => b.v - a.v);
            // линии: «ничего не играть», по одной карте, пары (слабая
            // в одиночку карта может быть хороша перед второй)
            const win = ev.length && ev[0].v >= 0.9999;
            let lines = ev.slice();
            if (o.pairs && !win) {
                const first = [], cnt = {};
                for (const e of ev) {
                    if (twin(first, e)) continue;
                    cnt[e.c.id] = (cnt[e.c.id] || 0) + 1;
                    if (cnt[e.c.id] <= 2) first.push(e);
                    if (first.length >= o.pairs) break;
                }
                for (const e of first) {
                    const used = {};
                    for (const e2 of ev) {
                        if (!fits(e.line, e2.c)) continue;
                        used[e2.c.id] = (used[e2.c.id] || 0) + 1;
                        if (used[e2.c.id] > o.per) continue;
                        const line = [e.c, e2.c], v = await evalLine(line, seeds);
                        if (v >= 0) lines.push({ c: e.c, v, k: fault, line });
                    }
                }
                lines.sort((a, b) => b.v - a.v);
            }
            let best = lines.length && better(lines[0].v, pass.v, o.eps) ? lines[0] : pass;
            let root = null, hope = null;
            if (o.top && lines.length && !win) {
                root = await deeper(lines, pass, ev, o, seeds, rand, t0);
                best = pick(root, o);
                hope = best.c ? null : lost(root, best, o);
            }
            // добор: решается на остановке — последним действием хода
            let draw = null, ds = null;
            if (o.draw && !best.c && !hope) {
                const sd = [];
                for (let i = 0; i < o.kd; i++) sd.push(rand());
                ds = await draws(sd);
                if (o.top && o.nd && ds.length > 1) {
                    const t1 = performance.now(), late = () => (o.quit && o.quit())
                        || (o.msd > 0 && performance.now() - t1 > o.msd && !(o.idle && o.idle()));
                    await rounds(ds, null, rand, { ...o, n: o.nd, prior: o.drawPrior, late });
                }
                draw = pickDraw(ds, o);
            }
            const v = root ? best.m : best.v;
            const res = { ...(best.c || hope || { stop: true, draw }), v, v0 };
            if (o.line) res.line = best.line;
            if (root) res.n = best.n; // раскладов вглубь у выбранного
            // цены линий — чтобы сложить ответы потоков (brainMerge)
            if (o.ms) {
                const brief = (l) => ({ c: l.c, v: l.v, s: l.s, n: l.n });
                if (root) res.root = root.map(brief);
                if (ds) res.draws = ds.map(brief);
            }
            // все оценённые варианты — для разбора ходов (for_work/ai_smart)
            if (o.list) {
                res.list = ev.map((e) => ({ ...e.c, v: e.v }));
                res.deep = root;
            }
            return res;
        }

        // ── вглубь: доигранный ход → лучший ответ соперника → оценка ───────
        // Сравниваются лучшие линии с РАЗНОЙ первой картой, все — с «ничего
        // не играть» и на одних и тех же раскладах скрытого; после каждого
        // расклада слабые отсеиваются («ничего не играть» — никогда: с ним
        // сравнивают). Выбирает из них pick
        async function deeper(lines, pass, ev, o, seeds, rand, t0) {
            const seen = new Set(), all = [];
            for (const l of lines) {
                if (seen.has(l.c)) continue;
                seen.add(l.c);
                if (twin(all, l)) continue;
                all.push({ c: l.c, v: l.v, k: l.k, line: l.line });
                if (all.length >= o.top) break;
            }
            // доиграть ход: добавлять по лучшей карте, пока оценка растёт
            for (const l of all) for (let i = 0; i < o.ext && l.line.length > 1; i++) {
                const got = {};
                let add = null;
                for (const e of ev) {
                    if (!fits(l.line, e.c) || (got[e.c.id] = (got[e.c.id] || 0) + 1) > 1) continue;
                    const v = await evalLine(l.line.concat(e.c), seeds);
                    if (better(v, l.v, o.eps)) { l.v = v; l.k = fault; add = e.c; }
                }
                if (!add) break;
                l.line = l.line.concat(add);
            }
            // дальше цена линии — выигрыш против «ничего не играть»
            const none = { c: null, v: pass.v, line: [], s: 0, n: 0 };
            for (const l of all) { l.v -= pass.v; l.k -= pass.k; l.s = l.n = 0; l.m = l.v; }
            // размышление впрок (aiWorker.js) само решает, когда хватит
            o.late = o.late || (() => o.ms > 0 && performance.now() - t0 > o.ms);
            await rounds(all, none, rand, o);
            return [none, ...all];
        }
        // расклад за раскладом: каждая линия против «ничего не играть» (none)
        // на одном и том же; слабые отсеиваются
        async function rounds(all, none, rand, o) {
            let live = all.slice();
            for (let i = 0; i < o.n && !o.late(); i++) {
                const seed = rand(), sub = rand();
                const base = await deepLine([], seed, lcg(sub), o);
                if (base === null) break;
                if (none) { none.s += base; none.n++; }
                for (const l of live) {
                    if (o.breathe) await o.breathe();
                    if (o.late()) break;
                    const v = await deepLine(l.line, seed, lcg(sub), o, l.draw);
                    if (v === null) continue;
                    l.s += v - base - (l.k || 0); // k — оплошности этой линии
                    l.n++;
                    l.m = (l.s + l.v * o.prior) / (l.n + o.prior);
                }
                if (o.breathe) await o.breathe();
                live.sort((a, b) => b.m - a.m);
                if (o.full) continue; // эталон для замеров: без отсева
                // явный лидер после двух раскладов — дальше не считать
                if (i > 0 && live[0].m - Math.max(0, live[1] ? live[1].m : 0) > 0.2) break;
                live = live.slice(0, Math.max(2, Math.floor(live.length * 0.75)));
            }
        }
        // одна линия на одном раскладе: шанс ходящего после ответа соперника;
        // draw — сколько карт взять в конце этого хода (нет — по правилам)
        async function deepLine(line, seed, rand, o, draw = null) {
            let h = null, v = null;
            ST.evals++;
            try {
                begin(seed);
                for (let i = 0; i < line.length; i++)
                    if (!(await play(line[i]))) { if (!i) return null; break; }
                    else if (A.B.phase === "over") break;
                handOver = true;
                drawPick = draw;
                v = await endTurn();
                h = held;
            } catch (e) { fail(e); return null; } finally { handOver = false; held = drawPick = null; }
            if (!h) return v; // бой кончился раньше
            const w = await turnOf(h, o, rand, 1);
            return w === null ? null : h.mine ? w : 1 - w;
        }
        // ход ходящего положения h — его собственным поиском (одна глубина),
        // затем оценка; ответ — шанс этого ходящего, null — сбой или время.
        // at — который это полуход просчёта: конец боя тем дороже победителю,
        // чем раньше (LATE)
        async function turnOf(h, o, rand, at) {
            const end = (w) => (w === 1 ? 1 - LATE * at : w === 0 ? LATE * at : w);
            const keep = [ROOT, SECOND, objs, kinds, refO, refK, refT, price];
            const enter = (x) => {
                x.b.stopped = false;
                ROOT = x.b;
                SECOND = x.second;
                planOf(ROOT);
                EV.decks(ROOT);
            };
            const p = REPLY(o);
            try {
                enter(h);
                let r = null;
                for (let i = 0; i < 12; i++) {
                    if (o.late()) return null; // время вышло
                    r = await search(p, rand);
                    if (!r) return null;
                    // сыграть по-настоящему: расклад этой пробы уже задан.
                    // Линия — целиком (быстрее, чем искать после каждой
                    // карты), пока рука меняется как ожидалось
                    fresh(ROOT);
                    rs = rand();
                    let ok = false;
                    for (const c of r.line || []) {
                        const left = ROOT.eHand.length - 1;
                        if (!(await play(c))) break;
                        if (ROOT.phase === "over") return end(won ? 1 : 0);
                        ok = true;
                        if (ROOT.eHand.length !== left) break;
                    }
                    if (!ok) break;
                    planOf(ROOT);
                }
                fresh(ROOT);
                rs = rand();
                drawPick = r.stop && r.draw !== undefined ? r.draw : null;
                handOver = !!o.next;
                const v = await endTurn(), g = held;
                handOver = false;
                held = null;
                if (!g) return end(v);
                let w;
                if (o.next > 1) w = await turnOf(g, { ...o, next: o.next - 1 }, rand, at + 1);
                else {
                    enter(g); // следующий ход: оценка его лучшей линии
                    const q = await search({ ...p, value: true }, rand), far = LATE * (at + 1);
                    w = q && far + q.v * (1 - 2 * far); // конец боя весомее любой оценки
                }
                return w === null ? null : g.mine ? w : 1 - w;
            } catch (e) { fail(e); return null; } finally {
                handOver = false;
                held = null;
                drawPick = null;
                [ROOT, SECOND, objs, kinds, refO, refK, refT, price] = keep;
                EV.decks(ROOT);
            }
        }
        const REPLY = (o) => ({ ...OPT, list: 0, ...o.reply, top: 0, line: 1 });

        // решение по снимку: вариант из options() — что сделать сейчас,
        // { stop, draw } — закончить розыгрыши (и сколько карт взять),
        // null — просчёт не удался
        async function decide(req, ctl) {
            const rnd0 = Math.random, o = { ...OPT, ...req.opt, ...ctl };
            const t0 = o.ms ? performance.now() : 0;
            ST.decisions++;
            Math.random = rnd;
            try {
                setRoot(req);
                price = null;
                const rand = lcg((hashOf(req.b) ^ (req.salt | 0)) & 0x7fffffff);
                return await (req.trim ? trim(rand)
                    : req.peek ? peek(req.peek, rand) : search(o, rand, t0));
            } catch (e) { fail(e); return null; } finally {
                Math.random = rnd0;
                A.B = ROOT = null;
            }
        }
        // Следующий вопрос наперёд: каким бой станет после розыгрыша c, а без
        // c — после тиков и марша начала хода. Считает тот же код, что и на
        // экране, из того же снимка; разойтись может только случайный исход.
        // null — следующего вопроса не будет
        async function foresee(req, c) {
            const rnd0 = Math.random;
            Math.random = rnd;
            try {
                setRoot(req);
                rs = hashOf(req.b) ^ (req.salt | 0);
                fresh(ROOT);
                if (c) { if (!(await play(c))) return null; }
                else {
                    handOver = true; // дойти до розыгрышей и остановиться
                    await A.enemyTurn();
                    if (!held) return null;
                    A.B = held.b;
                    A.B.stopped = false;
                }
                return A.B.phase === "over" ? null : { ...req, b: A.brainRequest(null).b };
            } catch (e) { fail(e); return null; } finally {
                handOver = false;
                held = null;
                Math.random = rnd0;
                A.B = ROOT = null;
            }
        }
        return { A, EV, OPT, ST, decide, foresee,
            // положение из снимка — для обучения (for_work/ai_smart)
            load: (req) => { setRoot(req); A.B = ROOT; return ROOT; },
            // …его признаки (ходящий «e» вот-вот начнёт играть карты) или,
            // с rate, — шанс наблюдателя «p»
            async row(req, rate = false) {
                const rnd0 = Math.random;
                Math.random = rnd;
                try {
                    setRoot(req);
                    rs = hashOf(req.b);
                    fresh(ROOT);
                    if (rate) return 1 - await judge();
                    await ahead(SECOND);
                    return EV.row();
                } finally { Math.random = rnd0; }
            },
            lab: { begin, play, endTurn, options, rnd, ahead } }; // для проб
    };

    // ══ СВЯЗЬ ══════════════════════════════════════════════════════════════
    // Браузер: мозг — в отдельных потоках. Список их скриптов берётся из
    // index.html (модули карт, боя и ИИ) — новый модуль боя попадает в поток
    // сам. Первый поток поднимается при входе в бой, потом — помощники (по
    // числу ядер): в бою на глазах игрока все думают над одним вопросом,
    // каждый на своих раскладах скрытого; промотку считает один.
    // Не открылся обычный поток (особый протокол сборки) — второй заход: те же
    // исходники через Blob. Не вышло и так — мозг «мёртв», ходит прежний ИИ.
    const SRC = typeof document !== "undefined" && document.currentScript
        ? document.currentScript.src : "";
    const NEED = /\/(cards\w*|heroesData|data(Encounters|Cards)|arena\w*|ai[A-Z]\w*)\.js(\?.*)?$/;
    const SKIP = /\/arena(Cup|Net|Bot)\.js/;
    const BOOT_MS = 15000;  // столько ждём подъёма первого потока
    const WAIT_MS = 6000;   // …и ответа на одно решение
    const THREADS = 4;      // потоков самое большее; два ядра — самой игре
    const link = NS.brainLink = {
        state: "off", // off → boot → on | dead
        why: null,    // почему мёртв (диагностика)
        mode: null,   // "worker" | "blob"
        threads: 0,   // потоков в работе
        asks: 0, hits: 0, fails: 0, redo: 0, ms: 0, maxMs: 0,
        deep: 0,      // сыграно раскладов вглубь за выбранный ход (сумма)
        enabled: true, // выключатель для проверок (false — ходит прежний ИИ)
        busy: 0,       // вопросов без ответа (промотка ждёт их, arenaWatch)
    };
    const opened = new Set(); // все потоки, и ещё не поднявшиеся
    let team = [], waiters = [], idle = [], seq = 0, hot = null;
    // обещание «мозг ответил» — для промотки: кадры вхолостую не крутить
    link.free = () => (link.busy ? new Promise((res) => idle.push(res)) : Promise.resolve());
    const settle = (ok) => { const q = waiters; waiters = []; for (const f of q) f(ok); };
    const url = (f) => new URL(f, SRC).href;
    const sources = () => [...document.scripts].map((s) => s.src)
        .filter((u) => NEED.test(u) && !SKIP.test(u));
    // поток: make — как открыть, boot — что загрузить; onDead — один раз
    function open(make, boot, onReady, onDead) {
        const t = { w: make(), pending: new Map() };
        const dead = (why) => { if (opened.has(t)) { drop(t); onDead(why); } };
        opened.add(t);
        t.w.onmessage = (ev) => {
            const m = ev.data;
            if (m.ready) { team.push(t); link.threads = team.length; onReady(m); return; }
            if (m.dead) { dead(m.dead); return; }
            const f = t.pending.get(m.n);
            t.pending.delete(m.n);
            if (f) f(m.r);
        };
        t.w.onerror = (e) => dead("worker: " + (e.message || "не загрузился"));
        t.w.postMessage(boot);
        return t;
    }
    function drop(t) {
        opened.delete(t);
        t.w.terminate();
        team = team.filter((x) => x !== t);
        link.threads = team.length;
        for (const f of t.pending.values()) f(null);
        t.pending.clear();
    }
    function kill(why) {
        link.state = "dead";
        link.why = why;
        for (const t of [...opened]) drop(t);
        settle(false);
        console.warn("Мозг ИИ не работает (" + why + ") — ходит прежний ИИ");
    }
    function start(mode, make, boot, onFail) {
        link.mode = mode;
        try {
            open(make, boot, (m) => {
                if (link.state !== "boot") return;
                link.state = "on";
                settle(true);
                helpers(make, m.src);
            }, (why) => (link.state === "boot" ? onFail(why) : team.length ? 0 : kill(why)));
        } catch (e) { onFail((e && e.message) || String(e)); }
    }
    // помощники: код модулей уже готов — его прислал первый поток
    function helpers(make, src) {
        const n = Math.min(THREADS, (navigator.hardwareConcurrency || 4) - 2);
        for (let i = 1; i < n; i++) {
            try {
                const t = open(make, { boot: 1, src, done: 1 },
                    () => { if (hot) send(t, hot); }, () => {});
            } catch (e) { return; } // обойдёмся без них
        }
    }
    async function bootBlob(why) {
        try {
            const read = (u) => fetch(u).then((r) => {
                if (!r.ok) throw new Error(u + " " + r.status);
                return r.text();
            });
            const own = await Promise.all([SRC, url("aiUnwith.js"),
                url("../../dll/acorn.js"), url("aiWorker.js")].map(read));
            const src = await Promise.all(sources().map(async (u) => [u, await read(u)]));
            const blob = URL.createObjectURL(new Blob(own.map((t) => t + "\n;\n"),
                { type: "text/javascript" }));
            start("blob", () => new Worker(blob), { boot: 1, src }, (w2) => kill(why + " | " + w2));
        } catch (e) { kill(why + " | " + ((e && e.message) || e)); }
    }
    // поднять поток заранее (вход в бой): к первому ходу врага он готов
    link.warm = function warm() {
        if (link.state !== "off") return;
        if (typeof Worker === "undefined" || !SRC) { kill("нет Worker"); return; }
        link.state = "boot";
        start("worker", () => new Worker(url("aiWorker.js")), { boot: 1, urls: sources() }, bootBlob);
        setTimeout(() => { if (link.state === "boot") kill("не поднялся за " + BOOT_MS + " мс"); }, BOOT_MS);
    };
    // вопрос одному потоку: ответ, null — сбой, "late" — молчит
    function send(t, req) {
        const n = ++seq;
        return new Promise((res) => {
            t.pending.set(n, res);
            t.w.postMessage({ n, req });
            setTimeout(() => { if (t.pending.delete(n)) res("late"); }, WAIT_MS);
        });
    }
    // задать следующий вопрос заранее: пусть думают, пока карта c летит на
    // поле (нет c — пока идёт марш). Вопрос потом придёт обычным порядком:
    // угадано положение — ответ готов, нет — поток думает заново
    link.ahead = function ahead(req, c) {
        if (link.state === "on") team.forEach((t, i) =>
            t.w.postMessage({ ahead: 1, req: { ...req, salt: i }, c }));
    };
    // решение мозга по снимку боя; null — ответа нет
    link.ask = async function ask(req) {
        link.busy++;
        try { return await answer(req); } finally {
            if (!--link.busy) { const q = idle; idle = []; for (const f of q) f(); }
        }
    };
    async function answer(req) {
        link.warm();
        if (!hot) hot = req; // на нём разогреются помощники
        if (link.state === "boot") await new Promise((res) => waiters.push(res));
        if (link.state !== "on") return null;
        const t0 = performance.now();
        link.asks++;
        const who = req.opt && req.opt.ms ? team.slice() : team.slice(0, 1);
        const got = await Promise.all(who.map((t, i) => send(t, i ? { ...req, salt: i } : req)));
        // один из потоков замолчал — дальше без него
        got.forEach((r, i) => { if (r === "late" && team.length > 1) drop(who[i]); });
        const rs = got.filter((r) => r && r !== "late");
        const ms = performance.now() - t0;
        link.ms += ms;
        link.maxMs = Math.max(link.maxMs, ms);
        if (rs.length) {
            link.fails = 0;
            const r = NS.brainMerge(rs);
            link.deep += r.n || 0;
            if (rs.some((x) => x.ahead)) link.hits++;
            return r;
        }
        // сбой или таймаут: этот ход доиграет прежний ИИ; три подряд — мозг
        // выключается до перезапуска игры
        link.fails++;
        if (link.fails >= 3) kill("нет ответа три раза подряд");
        return null;
    }

    // ══ РОЗЫГРЫШ ПОЛУХОДА ПО ОТВЕТАМ МОЗГА ═════════════════════════════════
    NS.installAiBrain = function installAiBrain(A) {
        with (A) {
            // ходящий («e») ходит вторым в раунде: после его хода шкала +1.
            // В бою с игроком враг — всегда второй; бой Арены — по счёту
            // полуходов; симулятор ставит своё
            A.brainSecond = () => (B.watch ? B.watch.half % 2 === 1 : true);
            // подземелье боя — для его особенностей (multiFury и соседи)
            A.brainCave = () => (G.dungeon
                ? { cave: G.dungeon.cave, floor: G.dungeon.floor } : null);
            // W365 (юзер): бой открытого мира (дикие, отряды у входов, охрана
            // мостов и Тлена, драконы — world.js ставит G.worldFrom, F5 его
            // переносит) ведёт прежний ИИ — без просчёта и сети: игроки
            // жаловались, что и в мире бои стали тяжёлыми. Мозг — в
            // подземельях и на Арене столиц (игрок там не сражается); лига,
            // симулятор и проверки worldFrom не ставят — у них мозг, как был.
            // W401 (юзер): финальный босс — «Шестиглавый» (sixHead.js) — тоже
            // мозг, хотя бой с ним идёт в мире; activeEnemy, как и worldFrom,
            // лежит в снимке боя — после F5 играет он же
            const finalBoss = () => !!G.activeEnemy
                && G.activeEnemy.enc === globalThis.GAME_SIX.ENC;
            A.brainOn = function brainOn() {
                const link = NS.brainLink;
                return !!link && !!link.enabled && (!G.worldFrom || finalBoss());
            };
            // журнал, кэши ИИ полухода и показ — в снимок для мозга не идут
            const DROP = new Set(["playLog", "watch", "eDeckBase", "aiPlan",
                "resultBtn", "hiddenDraw", "flyFrom", "brainDraw", "__pool", "__pass", "__combos", "__styleCtx",
                "__stylePick", "__dcCtx"]);
            const replacer = (k, v) => (DROP.has(k) ? undefined : A.__snapReplacer(k, v));
            // живой бой (мозг в потоке, без промотки) — есть время подумать
            const live = () => !!NS.brainLink.mode && !turbo();
            A.brainRequest = function brainRequest(opt = live() ? NS.BRAIN_LIVE : null) {
                const id = (s) => { const h = heroDefOf(s); return (h && h.id) || null; };
                return { b: JSON.stringify(B, replacer), seats: { p: id("p"), e: id("e") },
                    second: brainSecond(), cave: brainCave(), opt };
            };
            // вход в бой: поднять поток и дать ему одну позицию на разогрев —
            // первый просчёт «холодного» кода втрое медленнее
            A.brainWarm = function brainWarm() {
                // бой без мозга — потоки не поднимать: процессор свободен
                if (!brainOn() || NS.brainLink.state !== "off") return;
                NS.brainLink.ask(brainRequest({ top: 4, n: 2 }));
            };
            // начало хода врага: пока идут тики и марш, мозг уже думает
            A.brainAhead = function brainAhead(c = null, req = null) {
                if (live() && brainOn()) NS.brainLink.ahead(
                    { ...(req || brainRequest()), opt: NS.BRAIN_AHEAD }, c);
            };
            // рука в конце хода больше предела — что сбросить (aiTrimHand);
            // null — по правилам
            A.brainTrim = async function brainTrim() {
                if (!brainOn()) return null;
                const r = await NS.brainLink.ask({ ...brainRequest(null), trim: 1 });
                return (r && r.drop) || null;
            };
            // заклинание id открывает карты — какую взять (aiAim); null — по
            // правилам. Вызов — когда карта уже разыграна
            A.brainPeek = async function brainPeek(id) {
                const link = NS.brainLink, n = peekOf(CARDS[id].spell);
                if (!n || !brainOn()
                    || Math.min(n, (n === Infinity ? B.hand : B.eDeck).length) < 2) return null;
                const r = await link.ask({ ...brainRequest(null), peek: id });
                return (r && r.tg) || null;
            };
            // розыгрыши полухода: true — полуход сыгран, false — мозг не
            // ответил, доигрывает прежний ИИ
            A.brainTurn = async function brainTurn() {
                const link = NS.brainLink, b = B;
                b.brainDraw = null;
                if (!brainOn()) return false;
                const dead = () => B !== b || b.stopped || b.phase === "over";
                let redo = 0;
                for (let n = 0; n < 60; n++) {
                    // рывки и удары призванных ждут портала — считать после них
                    while (!dead() && arrivals.some((a) => a.after && a.after.length))
                        await delay(0.05);
                    if (dead()) return true;
                    // вживую думает, пока держится пауза после прошлой карты
                    const pause = () => (n && !redo ? delay(0.4 / animK()) : null);
                    const L = live();
                    if (!L) await pause();
                    if (dead()) return true;
                    const req = brainRequest();
                    const [r] = await Promise.all([link.ask(req), L ? pause() : null]);
                    if (dead()) return true;
                    if (!r) return false;
                    // положение за это время сменилось (доиграл отложенный
                    // эффект) — ответ устарел, спросить заново
                    if (L && redo < 3 && brainRequest().b !== req.b) {
                        redo++;
                        link.redo++;
                        continue;
                    }
                    redo = 0;
                    if (r.rules) return false; // надежды нет — доиграют правила
                    if (r.stop) {
                        b.__pass = { reason: "brain", aff: 0, raw: 0, skips: [] };
                        b.brainDraw = r.draw; // добор конца хода (enemyDrawPlan)
                        return true;
                    }
                    brainAhead(r, req); // карта ещё летит — следующий ход впрок
                    const def = CARDS[r.id], trap = !r.act && def.type === "trap";
                    const spot = trap && aiTrapOnUnit(def) ? aiTrapUnit(def, r.tg) : r.sp;
                    const why = r.act ? await aiAct(r)
                        : r.chaos ? await aiChaosCard(r.id)
                        : trap && !spot ? "gone"
                        : await aiPlayCard(r.id, spot, trap ? null : r.tg || null);
                    if (why === "over" || dead()) return true;
                    if (why !== "played") return false; // бой ушёл от снимка
                    aiCryptTake(); // «Склеп»: следующая карта сброса
                    refreshHud();
                }
                return true;
            };
        }
    };
})();
