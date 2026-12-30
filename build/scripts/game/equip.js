// СНАРЯЖЕНИЕ И КУКЛА ГЕРОЯ (W253, юзер) → globalThis.GAME_EQUIP.
// По образцу экрана героя «Героев меча и магии»: кукла слева — шесть ячеек
// (голова, корпус, ноги | украшение, рука, пояс), сумка справа — 5×4.
// Вещи — id каталога ITEMS; состояние забега — G.equip = { slots: {head,
// body, legs, jewel, hand, belt: id|null}, bag: [id|null ×20] } (сейв —
// runSnapshot). Первый предмет — зелье лечения на поясе (спека юзера).
// Управление окном: перетаскивание вещи на подходящую ячейку (занятое
// меняется местами), клик — выбор и описание, двойной клик и кнопка —
// надеть/снять. В бою (opts.battle) — только просмотр (ответ юзера): вещи
// не перекладываются, зелье с пояса пьётся кнопкой «Выпить» (и иконкой пояса
// в HUD боя — arenaHud.js). Мир/город/подземелье — open(ctx) (модально:
// ctx.questModal, Escape/I — close), арена — build(ctx, opts) в своём
// оверлее. Арт — Flow (for_work/eqp): images/ui/equip/*, images/items/*.
(function () {
    // порядок — колонки куклы: слева доспех (голова, корпус, ноги), справа
    // снаряжение (украшение, рука, пояс)
    const SLOTS = ["head", "body", "legs", "jewel", "hand", "belt"];
    const BAG_COLS = 5, BAG_ROWS = 4, BAG_N = BAG_COLS * BAG_ROWS;
    // Каталог вещей: slot — ячейка куклы; icon — images/items/<icon>.png;
    // heal — жизни базе в бою (не выше максимума); once — одноразовая
    // (после применения пропадает). Тексты — item.<id>.name/.desc (loc)
    // W254 (юзер): зелья Дома алхимика (alchemy.js, крафт за 50 золота) —
    // тоже пояс и одноразовые; fx — эффект глотка в бою (arenaHud.js
    // drinkBelt), n — его сила, turns — ходов действия; короткая строка
    // подсказки пояса в бою — item.<id>.tip
    const ITEMS = {
        potion_heal: { slot: "belt", icon: "potion_heal", heal: 3, once: true },
        // в начале ваших n следующих ходов база +1 жизнь (не выше максимума)
        potion_regen: { slot: "belt", icon: "potion_regen", fx: "regen", n: 1, turns: 2, once: true },
        potion_shot: { slot: "belt", icon: "potion_shot", fx: "shot", n: 1, once: true }, // урон вражеской базе
        potion_draw: { slot: "belt", icon: "potion_draw", fx: "draw", n: 1, once: true }, // добор карты
        potion_energy: { slot: "belt", icon: "potion_energy", fx: "energy", n: 1, once: true }, // +энергия
        // случайная карта руки навсегда превращается в другую карту колоды
        potion_transmute: { slot: "belt", icon: "potion_transmute", fx: "transmute", once: true },
        // копия последней карты противника — в колоду навсегда
        potion_copy: { slot: "belt", icon: "potion_copy", fx: "copy", once: true },
        // W264 (юзер): артефакты Тайника древних (cache.js) — по одному на
        // ячейку куклы. Бонус действует, пока вещь НАДЕТА (ячейка куклы, не
        // сумка) — bonus(eq, поле): vision — клеток обзора героя в мире
        // (world.js revealFog), speed — доля скорости героя в мире (ctrlSpeed),
        // baseHp — жизни базы игрока в бою и их максимум (arenaScene),
        // medal — в начале боя добор стольких карт, затем medalBack карт с
        // руки замешать в колоду (arenaScene + панель arenaHand «medal»),
        // wand — урон первым wandN существам противника за бой (arenaBoard
        // addUnit), portal — перенос ко входу в столицу из ячейки пояса в
        // открытом мире: "own" — стихии героя, "any" — любой на выбор
        // (world.js usePortal), cd — перезарядка в днях мира (eq.ready).
        // up — во что вещь улучшает Мастерская зачарователя (W436)
        art_helm: { slot: "head", icon: "art_helm", vision: 2, up: "god_helm" },
        art_boots: { slot: "legs", icon: "art_boots", speed: 0.1, up: "god_boots" },
        art_armor: { slot: "body", icon: "art_armor", baseHp: 1, up: "god_armor" },
        art_medal: { slot: "jewel", icon: "art_medal", medal: 1, medalBack: 1, up: "god_medal" },
        art_wand: { slot: "hand", icon: "art_wand", wand: 1, wandN: 1, up: "god_wand" },
        art_portal: { slot: "belt", icon: "art_portal", portal: "own", cd: 50, up: "god_portal" },
        // W436 (юзер): улучшенные вещи «древних богов» — только из мастерской
        // (enchant.js). Новые поля: foeHand — на столько карт меньше стартовая
        // рука противника (arenaScene), firstDash — первое за бой своё
        // существо получает «Скорость 1» (arenaBoard addUnit), copies —
        // предел копий ОДНОЙ карты колоды (copiesCap ниже)
        god_helm: { slot: "head", icon: "god_helm", vision: 3, foeHand: 1 },
        god_boots: { slot: "legs", icon: "god_boots", speed: 0.15, baseHp: 3, firstDash: 1 },
        god_armor: { slot: "body", icon: "god_armor", baseHp: 3 },
        god_medal: { slot: "jewel", icon: "god_medal", medal: 2, medalBack: 1 },
        god_wand: { slot: "hand", icon: "god_wand", wand: 1, wandN: 3 },
        god_portal: { slot: "belt", icon: "god_portal", portal: "any", cd: 50, copies: 4 },
    };
    // зелья, которые варит алхимик (порядок — как в спеке юзера)
    const ALCH_POTIONS = ["potion_regen", "potion_shot", "potion_draw",
        "potion_energy", "potion_transmute", "potion_copy"];
    // W264: список выпадения Тайников древних (порядок — как в спеке юзера);
    // найденное вычёркивается — остаток считает cache.js по G.world.caches
    const CACHE_LOOT = ["art_helm", "art_boots", "art_armor", "art_medal",
        "art_wand", "art_portal"];
    // вещь пьётся в бою с пояса (лечение или эффект глотка)
    const drinkable = (id) => !!(id && ITEMS[id] && (ITEMS[id].heal || ITEMS[id].fx));
    // подстановки текстов вещи: {n} — сила, {t} — ходов; W264: {p} —
    // процент скорости, {d} — дней перезарядки; W436: {k} — скольких
    // существ бьёт жезл, {h} — карт меньше у противника, {c} — копий карты
    const vars = (id) => {
        const it = ITEMS[id] || {};
        return { n: it.heal || it.n || it.vision || it.baseHp || it.medal || it.wand || 0,
            t: it.turns || 0, p: Math.round((it.speed || 0) * 100), d: it.cd || 0,
            k: it.wandN || 0, h: it.foeHand || 0, c: it.copies || 0 };
    };
    // W264: сумма поля key по НАДЕТЫМ вещам (ячейки куклы; сумка не в счёт)
    function bonus(eq, key) {
        if (!eq || !eq.slots) return 0;
        let n = 0;
        for (const k of SLOTS) {
            const it = ITEMS[eq.slots[k]];
            if (it && typeof it[key] === "number") n += it[key];
        }
        return n;
    }
    // надета ли вещь id (в любой ячейке куклы)
    const worn = (eq, id) => !!(eq && eq.slots && SLOTS.some((k) => eq.slots[k] === id));
    // W436 (юзер): сколько копий карты id можно держать в колоде deck. Вещь с
    // copies (портал путешественника на поясе) поднимает предел одной карте
    // колоды: если лишняя копия уже есть у другой карты, здесь — обычный
    // предел. Читают редактор колоды, зелья боя (arenaHud) и награда q1
    const countOf = (deck) => {
        const n = {};
        for (const id of deck) n[id] = (n[id] || 0) + 1;
        return n;
    };
    function copiesCap(eq, deck, id) {
        const capOf = globalThis.GAME_DATA.deckCopiesCap, cap = capOf(id);
        const top = bonus(eq, "copies");
        if (top <= cap) return cap;
        const n = countOf(deck);
        for (const c in n) if (c !== id && n[c] > capOf(c)) return cap;
        return top;
    }
    // копии сверх предела (вещь с copies сняли) уходят из колод всех героев
    // обратно в коллекцию — она считает и вложенные копии. Колода активного
    // героя стала бы меньше минимума (бой с такой запрещён, редактор запер бы
    // игрока) — ничего не трогаем: { short: id }. Иначе { out: [id…] }
    function dropExtra(G) {
        const list = [];
        for (const deck of Object.values(G.heroDecksOf())) {
            const n = countOf(deck);
            for (const id in n) {
                const over = n[id] - copiesCap(G.equip, deck, id);
                if (over <= 0) continue;
                if (deck === G.deck && deck.length - over < G.deckMinNow()) return { short: id };
                for (let i = 0; i < over; i++) list.push([deck, id]);
            }
        }
        for (const [deck, id] of list) deck.splice(deck.lastIndexOf(id), 1);
        if (list.length) G.persistMeta();
        return { out: [...new Set(list.map((x) => x[1]))] };
    }
    // W264: перезарядка вещи — сколько дней мира осталось (0 — готова);
    // eq.ready[id] — день мира, с которого вещь снова применяется
    const cdLeft = (eq, id, days) =>
        Math.max(0, ((eq && eq.ready && eq.ready[id]) || 0) - (days || 0));

    function fresh() {
        const slots = {};
        for (const k of SLOTS) slots[k] = null;
        slots.belt = "potion_heal";
        // ready — дни мира, с которых вещи с перезарядкой снова готовы (W264)
        return { slots, bag: new Array(BAG_N).fill(null), ready: {} };
    }

    // место вещи: { slot: "head" } — ячейка куклы, { bag: i } — сумка
    const at = (eq, loc) => (loc.slot ? eq.slots[loc.slot] : eq.bag[loc.bag]) || null;
    const put = (eq, loc, id) => {
        if (loc.slot) eq.slots[loc.slot] = id; else eq.bag[loc.bag] = id;
    };
    const sameLoc = (a, b) => !!a && !!b && a.slot === b.slot && a.bag === b.bag;
    // вещь id подходит месту loc (сумка — любая; пустота подходит всюду)
    const fits = (id, loc) => !id || !loc.slot || (!!ITEMS[id] && ITEMS[id].slot === loc.slot);
    // переложить from → to; занятое место — обмен, если обе вещи подходят
    // своим новым местам
    function move(eq, from, to) {
        const a = at(eq, from), b = at(eq, to);
        if (!a || sameLoc(from, to) || !fits(a, to) || !fits(b, from)) return false;
        put(eq, to, a);
        put(eq, from, b);
        return true;
    }
    // надеть/снять одним действием: из сумки — в ячейку куклы своей вещи
    // (надетое уходит на её место в сумке), с куклы — в первую свободную
    // ячейку сумки. Возвращает false или причину-ключ отказа
    function quick(eq, loc) {
        const id = at(eq, loc);
        if (!id || !ITEMS[id]) return "none";
        if (loc.slot) {
            const i = eq.bag.indexOf(null);
            if (i < 0) return "equip.hint.full";
            move(eq, loc, { bag: i });
            return false;
        }
        move(eq, loc, { slot: ITEMS[id].slot });
        return false;
    }
    function consume(eq, loc) { put(eq, loc, null); }

    // ── Геометрия окна (дизайн 1920×1080) ──────────────────────────────
    // Арт окна — Flow EQW1 (for_work/eqp), вырезка 1357×712 ×1.25 = 1696×890
    // показ 1:1. Замер арта (px окна): ниша куклы x 70..519, y 102..826
    // (кромка бронзы), силуэт x 172..409, y 234..760; правая доска — ниша
    // x 639..1641, y 102..826; плашка заголовка — центр (848, 43)
    // Низ доски — 966, под ней — «Назад» (EXIT)
    const WIN = { x: 112, y: 78, w: 1696, h: 890 };
    const SLOT_S = 92, CELL_S = 104, CELL_GAP = 12;
    // ячейки куклы — на кромке ниши по бокам силуэта: слева доспех,
    // справа снаряжение; ряды — уровни головы, пояса, голеней
    const SLOT_POS = {
        head: { x: 186, y: 303 }, body: { x: 186, y: 528 }, legs: { x: 186, y: 753 },
        jewel: { x: 613, y: 303 }, hand: { x: 613, y: 528 }, belt: { x: 613, y: 753 },
    };
    const BAG = { x: 789, y: 251 }; // левый верх сетки сумки (5×4)
    const INFO = { x: 1390, y: 251, w: 330 }; // колонка описания правее сумки
    // строки подсказок — под сумкой, по её ширине (W436: колонка описания
    // нужна до низа ниши — тексты улучшенных вещей длиннее)
    const FOOT = { x: 1073, y: 728, w: 568 };
    const bagXY = (i) => ({
        x: BAG.x + (i % BAG_COLS) * (CELL_S + CELL_GAP) + CELL_S / 2,
        y: BAG.y + Math.floor(i / BAG_COLS) * (CELL_S + CELL_GAP) + CELL_S / 2,
    });

    // ── Окно ───────────────────────────────────────────────────────────
    // opts: battle — бой (только просмотр + «Выпить»); onClose — закрыть
    // (кнопка «Назад»); drink() → true/ключ отказа — выпить зелье пояса (арена);
    // canDrink() → null | ключ причины, почему нельзя сейчас.
    // W264: use — применение вещи из ячейки пояса (Карманный портал; только
    // открытый мир): { why(id) → null | ключ причины, run(id) → true | ключ }
    function build(ctx, opts = {}) {
        const { T, fit, button } = globalThis.GAME_UI;
        const t = (k, v) => globalThis.GAME_LOC.t(k, v);
        const tex = (n) => ctx.uiTex(n);
        const G = ctx.G, eq = G.equip;
        const locked = !!opts.battle;
        const use = opts.use || null;
        let sel = null, hover = null, press = null, drag = null, lastTap = null;
        let hint = "", changedAny = false, dead = false;

        const node = new PIXI.Container();
        node.eventMode = "static"; // глотает клики — сцена под окном молчит
        // окно снесли снаружи (оверлей арены destroy) — обработчики молчат,
        // фильтры свечения ячеек освобождаются
        node.once("destroyed", () => {
            dead = true;
            for (const c of cells) if (c.glowF) c.glowF.destroy();
        });
        const dim = new PIXI.Graphics();
        dim.rect(-3000, -2000, 7920, 5080);
        dim.fill({ color: 0x000000, alpha: 0.72 });
        dim.eventMode = "static";
        node.addChild(dim);
        const art = new PIXI.Sprite(tex("equip/window.png"));
        art.position.set(WIN.x, WIN.y);
        art.width = WIN.w;
        art.height = WIN.h;
        art.eventMode = "static";
        node.addChild(art);
        const title = T(t("equip.title"), 40, 0xf0c96a, { stroke: { color: 0x241505, width: 7 } });
        title.anchor.set(0.5);
        title.position.set(TITLE.x, TITLE.y);
        title.eventMode = "none";
        fit(title, TITLE.w, 20);
        node.addChild(title);
        const bagT = T(t("equip.bag"), 30, 0xe9d3a0, { stroke: { color: 0x1c1207, width: 5 } });
        bagT.anchor.set(0.5);
        bagT.position.set(BAG.x + (BAG_COLS * (CELL_S + CELL_GAP) - CELL_GAP) / 2, BAG.y - 34);
        bagT.eventMode = "none";
        node.addChild(bagT);
        node.addChild(button(ctx, { tex: "button_menu.png", label: t("settings.back"),
            x: EXIT.x, y: EXIT.y, onTap: () => { if (opts.onClose) opts.onClose(); } }));

        // ── ячейки куклы и сумки ──
        const cells = [];
        const cellLayer = new PIXI.Container();
        node.addChild(cellLayer);
        function makeCell(loc, x, y, s, frameTex) {
            const c = new PIXI.Container();
            c.position.set(x, y);
            c.eventMode = "static";
            c.hitArea = new PIXI.Rectangle(-s / 2, -s / 2, s, s);
            const frame = new PIXI.Sprite(tex(frameTex));
            frame.anchor.set(0.5);
            frame.width = frame.height = s;
            frame.eventMode = "none";
            // подсветка — тот же арт рамки сложением (выбор, цель переноса)
            const hl = new PIXI.Sprite(tex(frameTex));
            hl.anchor.set(0.5);
            hl.width = hl.height = s;
            hl.blendMode = "add";
            hl.tint = 0xffc451;
            hl.visible = false;
            hl.eventMode = "none";
            const glyph = loc.slot ? new PIXI.Sprite(tex(`equip/g_${loc.slot}.png`)) : null;
            if (glyph) {
                glyph.anchor.set(0.5);
                glyph.width = glyph.height = s * 0.56;
                glyph.alpha = 0.3;
                glyph.eventMode = "none";
            }
            const icon = new PIXI.Sprite(PIXI.Texture.EMPTY);
            icon.anchor.set(0.5);
            icon.eventMode = "none";
            c.addChild(frame);
            if (glyph) c.addChild(glyph);
            c.addChild(icon, hl);
            let label = null;
            if (loc.slot) {
                label = T(t("equip.slot." + loc.slot), 22, 0xd8c79d,
                    { stroke: { color: 0x1c1207, width: 4 } });
                label.anchor.set(0.5, 0);
                label.position.set(0, s / 2 + 6);
                label.eventMode = "none";
                c.addChild(label);
            }
            const cell = { loc, x, y, s, node: c, frame, hl, glyph, icon, glowF: null };
            c.on("pointerover", () => { hover = loc; renderCells(); renderInfo(); });
            c.on("pointerout", () => {
                if (sameLoc(hover, loc)) { hover = null; renderCells(); renderInfo(); }
            });
            c.on("pointerdown", (e) => {
                const p = node.toLocal(e.global);
                press = { loc, x: p.x, y: p.y };
            });
            cellLayer.addChild(c);
            cells.push(cell);
            return cell;
        }
        for (const k of SLOTS) makeCell({ slot: k }, SLOT_POS[k].x, SLOT_POS[k].y, SLOT_S, "equip/slot.png");
        for (let i = 0; i < BAG_N; i++) {
            const p = bagXY(i);
            makeCell({ bag: i }, p.x, p.y, CELL_S, "equip/cell.png");
        }
        const cellAt = (x, y) => cells.find((c) =>
            Math.abs(x - c.x) <= c.s / 2 && Math.abs(y - c.y) <= c.s / 2) || null;

        // ── колонка описания (правее сумки) и строки подсказок под сумкой ──
        const info = new PIXI.Container();
        info.eventMode = "passive";
        node.addChild(info);
        const icx = INFO.x + INFO.w / 2;
        const infoIcon = new PIXI.Sprite(PIXI.Texture.EMPTY);
        infoIcon.anchor.set(0.5);
        infoIcon.position.set(icx, INFO.y + 62);
        infoIcon.eventMode = "none";
        const infoName = T("", 30, 0xf0c96a, { stroke: { color: 0x241505, width: 6 } });
        infoName.anchor.set(0.5, 0);
        infoName.position.set(icx, INFO.y + 128);
        infoName.eventMode = "none";
        const infoKind = T("", 20, 0xbfae87, { stroke: { color: 0x1c1207, width: 3 } });
        infoKind.anchor.set(0.5, 0);
        infoKind.position.set(icx, INFO.y + 168);
        infoKind.eventMode = "none";
        const infoDesc = T("", 21, 0xf3e6c2, { wordWrap: true, wordWrapWidth: INFO.w - 8,
            breakWords: true, lineHeight: 27, align: "center",
            stroke: { color: 0x1c1207, width: 3 } });
        infoDesc.anchor.set(0.5, 0);
        infoDesc.position.set(icx, INFO.y + 204);
        infoDesc.eventMode = "none";
        // W264: строка состояния вещи с перезарядкой (готова / ещё N дней /
        // только в открытом мире) — под описанием
        const infoState = T("", 21, 0xb9f0a0, { wordWrap: true, wordWrapWidth: INFO.w - 8,
            breakWords: true, lineHeight: 26, align: "center",
            stroke: { color: 0x1c1207, width: 3 } });
        infoState.anchor.set(0.5, 0);
        infoState.eventMode = "none";
        const hintT = T("", 22, 0xef9f8c, { stroke: { color: 0x1c1207, width: 4 },
            wordWrap: true, wordWrapWidth: FOOT.w, breakWords: true, align: "center", lineHeight: 27 });
        hintT.anchor.set(0.5, 0);
        hintT.position.set(FOOT.x, FOOT.y);
        hintT.eventMode = "none";
        const helpT = T(t(locked ? "equip.helpBattle" : "equip.help"), 20, 0xbfae87,
            { stroke: { color: 0x1c1207, width: 3 }, wordWrap: true, wordWrapWidth: FOOT.w,
                breakWords: true, align: "center", lineHeight: 26 });
        helpT.anchor.set(0.5, 0);
        helpT.eventMode = "none";
        info.addChild(infoIcon, infoName, infoKind, infoDesc, infoState, hintT, helpT);
        // actBtn2 — вторая кнопка «Снять» под «Применить» (W264, портал)
        let actBtn = null, actBtn2 = null, actKey = null;

        // перетаскиваемая копия иконки — поверх всего, клики сквозь неё
        const ghost = new PIXI.Sprite(PIXI.Texture.EMPTY);
        ghost.anchor.set(0.5);
        ghost.alpha = 0.92;
        ghost.visible = false;
        ghost.eventMode = "none";
        node.addChild(ghost);

        const itemTex = (id) => tex(`items/${ITEMS[id].icon}.png`);
        function setIcon(sp, id, size) {
            if (!id || !ITEMS[id]) { sp.texture = PIXI.Texture.EMPTY; sp.visible = false; return; }
            sp.texture = itemTex(id);
            sp.visible = true;
            const k = size / Math.max(sp.texture.width, sp.texture.height);
            sp.scale.set(k);
        }

        // действие кнопки для выбранного места: "drink" | "put" | "take" |
        // "use" (W264: вещь с применением в ячейке пояса — «Применить» и
        // вторая кнопка «Снять») | null
        function actionOf(loc) {
            const id = loc && at(eq, loc);
            if (!id) return null;
            if (locked) return drinkable(id) && loc.slot === "belt" && opts.drink ? "drink" : null;
            if (use && loc.slot === "belt" && ITEMS[id] && ITEMS[id].portal) return "use";
            return loc.slot ? "take" : "put";
        }
        // W264: строка состояния вещи с перезарядкой
        function stateLine(id) {
            const it = ITEMS[id];
            if (!it || !it.cd) return null;
            const left = cdLeft(eq, id, G.days);
            if (left > 0) return { s: t("equip.cdLeft", { n: left }), c: 0xf0b070 };
            if (!use && !locked) return { s: t("equip.worldOnly"), c: 0xbfae87 };
            return { s: t("equip.cdReady"), c: 0xb9f0a0 };
        }
        function renderInfo() {
            if (dead) return;
            const loc = sel || hover;
            const id = loc && at(eq, loc);
            infoName.style.fontSize = 30;
            infoName.scale.x = 1;
            infoState.text = "";
            if (id && ITEMS[id]) {
                const it = ITEMS[id];
                setIcon(infoIcon, id, 112);
                infoName.text = t(`item.${id}.name`);
                infoKind.text = t("equip.slot." + it.slot)
                    + (it.once ? " · " + t("equip.once") : "");
                infoDesc.text = t(`item.${id}.desc`, vars(id));
                const st = stateLine(id);
                if (st) {
                    infoState.text = st.s;
                    infoState.style.fill = st.c;
                    infoState.position.set(icx, infoDesc.y + infoDesc.height + 10);
                }
            } else if (loc && loc.slot) {
                setIcon(infoIcon, null, 0);
                infoName.text = t("equip.slot." + loc.slot);
                infoKind.text = t("equip.emptySlot");
                infoDesc.text = t("equip.helpSlot");
            } else {
                setIcon(infoIcon, null, 0);
                infoName.text = "";
                infoKind.text = "";
                infoDesc.text = t("equip.pick");
            }
            fit(infoName, INFO.w, 18);
            // кнопка — только для выбранного места (наведение её не меняет)
            const act = actionOf(sel);
            if (act !== actKey) {
                if (actBtn) { actBtn.destroy({ children: true }); actBtn = null; }
                if (actBtn2) { actBtn2.destroy({ children: true }); actBtn2 = null; }
                actKey = act;
                if (act) {
                    // «Применить» + «Снять» (W264) — две кнопки столбиком
                    const two = act === "use";
                    actBtn = button(ctx, { tex: "button_menu.png", label: t("equip.btn." + act),
                        x: ACT.x, y: two ? ACT.y2 : ACT.y, scale: 0.8, fontSize: 40,
                        onTap: () => doAction() });
                    info.addChild(actBtn);
                    if (two) {
                        actBtn2 = button(ctx, { tex: "button_menu.png", label: t("equip.btn.take"),
                            x: ACT.x, y: ACT.y, scale: 0.8, fontSize: 40,
                            onTap: () => doAction("take") });
                        info.addChild(actBtn2);
                    }
                }
            }
            if (actBtn) {
                const why = actKey === "drink" && opts.canDrink ? opts.canDrink()
                    : actKey === "use" ? use.why(at(eq, sel)) : null;
                actBtn.alpha = why ? 0.55 : 1;
            }
            hintT.text = hint;
            helpT.position.set(FOOT.x, FOOT.y + (hint ? hintT.height + 8 : 14));
        }
        // жёлтое свечение рамки (шейдер кнопок — правило UI W22): фильтр
        // создаётся лениво и висит только на подсвеченных ячейках
        function setGlow(c, k) {
            if (!k) { if (c.frame.filters) c.frame.filters = null; return; }
            if (!c.glowF) c.glowF = globalThis.GAME_UI.constGlow(c.frame, k);
            c.glowF.resources.glowU.uniforms.uStrength = k;
            c.frame.filters = [c.glowF];
        }
        function renderCells() {
            if (dead) return;
            for (const c of cells) {
                const id = at(eq, c.loc);
                setIcon(c.icon, id, c.s * (c.loc.slot ? 0.72 : 0.76));
                if (c.glyph) c.glyph.visible = !id;
                c.icon.alpha = drag && sameLoc(drag.from, c.loc) ? 0.3 : 1;
                // выбранная ячейка — ярко; ячейка куклы, куда подходит вещь
                // выбора/переноса, — средне; под курсором — слабо
                const src = drag ? drag.from : sel;
                const sid = src && at(eq, src);
                const isSel = sameLoc(sel, c.loc);
                const target = !locked && !!sid && !!c.loc.slot && !sameLoc(src, c.loc)
                    && fits(sid, c.loc);
                const isHover = sameLoc(hover, c.loc) && (!!id || !!c.loc.slot || !!drag);
                setGlow(c, isSel ? 1 : target ? 0.75 : isHover ? 0.5 : 0);
                c.hl.visible = isSel || target;
                c.hl.alpha = isSel ? 0.45 : 0.22;
            }
        }
        function refresh() {
            if (dead) return;
            renderCells();
            renderInfo();
        }
        function say(key) {
            hint = key ? t(key) : "";
            renderInfo();
        }
        function changed(note) {
            changedAny = true;
            if (ctx.sfx) ctx.sfx();
            hint = note || "";
            refresh();
            if (opts.onChange) opts.onChange();
        }
        // W436: переложить вещи (act → false или причина-ключ отказа). Сняли
        // вещь, державшую четвёртую копию карты, — копия уходит из колоды в
        // коллекцию; колоде нельзя худеть — перемена отменяется
        function commit(act) {
            const slots = { ...eq.slots }, bag = eq.bag.slice();
            const r = act();
            if (r) { say(r); return false; }
            const x = dropExtra(G);
            const name = (id) => t(`card.${id}.name`);
            if (x.short) {
                Object.assign(eq.slots, slots);
                eq.bag.splice(0, eq.bag.length, ...bag);
                hint = t("equip.hint.copyMin", { name: name(x.short), min: G.deckMinNow() });
                refresh();
                return false;
            }
            sel = null;
            changed(x.out.length ? t("equip.hint.copyOut", { name: x.out.map(name).join("», «") }) : "");
            return true;
        }
        function doAction(which) {
            if (!sel) return;
            if (actKey === "drink") {
                const r = opts.drink();
                if (r !== true) say(r || null);
                return;
            }
            // W264: применить вещь пояса (портал); удачно — окно закрывает
            // сам run (перенос виден в мире)
            if (actKey === "use" && which !== "take") {
                const r = use.run(at(eq, sel));
                if (r !== true) say(r || null);
                return;
            }
            const loc = sel;
            commit(() => quick(eq, loc));
        }
        function tap(loc) {
            const now = performance.now();
            const dbl = lastTap && sameLoc(lastTap.loc, loc) && now - lastTap.t < 380;
            lastTap = dbl ? null : { loc, t: now };
            if (dbl && at(eq, loc)) {
                if (locked) { say("equip.hint.battle"); return; }
                commit(() => quick(eq, loc));
                return;
            }
            hint = "";
            sel = at(eq, loc) && !sameLoc(sel, loc) ? loc : null;
            if (ctx.sfx) ctx.sfx();
            refresh();
        }
        function dropOn(from, to) {
            if (!to || sameLoc(from, to)) { refresh(); return; }
            if (!commit(() => (move(eq, from, to) ? false : "equip.hint.notHere"))) renderCells();
        }

        node.on("globalpointermove", (e) => {
            if (!press || dead) return;
            const p = node.toLocal(e.global);
            if (!drag) {
                const id = at(eq, press.loc);
                if (!id || Math.hypot(p.x - press.x, p.y - press.y) < 8) return;
                if (locked) { press = null; say("equip.hint.battle"); return; }
                drag = { from: press.loc };
                setIcon(ghost, id, CELL_S * 0.8);
                sel = null;
                hint = "";
                renderCells();
                renderInfo();
            }
            ghost.position.set(p.x, p.y);
        });
        const onUp = (e) => {
            if (dead) return;
            const pr = press;
            press = null;
            const p = node.toLocal(e.global);
            const c = cellAt(p.x, p.y);
            if (drag) {
                const from = drag.from;
                drag = null;
                ghost.visible = false;
                dropOn(from, c && c.loc);
                return;
            }
            if (pr && c && sameLoc(c.loc, pr.loc)) tap(pr.loc);
        };
        node.on("pointerup", onUp);
        node.on("pointerupoutside", onUp);

        refresh();
        return {
            node,
            refresh,
            changed: () => changedAny,
            destroy() {
                if (dead) return;
                dead = true;
                if (node.parent) node.parent.removeChild(node);
                node.destroy({ children: true });
            },
            // тест-хуки (пробы): места и центры ячеек в координатах окна
            api: {
                cells: () => cells.map((c) => ({ loc: c.loc, x: c.x, y: c.y, s: c.s,
                    id: at(eq, c.loc), hl: c.hl.visible })),
                tap: (loc) => tap(loc),
                drop: (from, to) => dropOn(from, to),
                action: () => doAction(),
                action2: () => doAction("take"), // W264: «Снять» под «Применить»
                state: () => ({ sel, hint, act: actKey, title: title.text,
                    name: infoName.text, desc: infoDesc.text, locked,
                    stateLine: infoState.text, two: !!actBtn2,
                    actAlpha: actBtn ? actBtn.alpha : null }),
            },
        };
    }

    // ── Окно поверх мира/города/подземелья (модально) ──────────────────
    let cur = null;
    // extra (W264): { use } — применение вещей пояса (только открытый мир)
    function open(ctx, extra) {
        if (cur) return false;
        const win = build(ctx, { onClose: () => close(), use: (extra && extra.use) || null });
        ctx.ui.addChild(win.node);
        ctx.questModal = (ctx.questModal || 0) + 1;
        cur = { ctx, win };
        return true;
    }
    function close() {
        if (!cur) return false;
        const d = cur;
        cur = null;
        d.ctx.questModal = Math.max(0, (d.ctx.questModal || 1) - 1);
        // перемены снаряжения — сразу на диск (как покупка в магазине)
        if (d.win.changed() && d.ctx.G.saveRun) d.ctx.G.saveRun();
        d.win.destroy();
        return true;
    }
    // клавиша I в сцене: открыть/закрыть (canOpen — модальных окон нет)
    function toggleKey(ctx, canOpen, extra) {
        if (cur) return close();
        if (!canOpen) return false;
        if (ctx.sfx) ctx.sfx();
        return open(ctx, extra);
    }

    // ── Кнопка снаряжения в HUD (мир, город, подземелье, бой) ──────────
    // Медальон (Flow) с жёлтым свечением при наведении (правило UI W22) и
    // подписью-подсказкой под ним; label: true — подпись видна всегда (бой,
    // рядом с «Журналом»). size — диаметр на экране
    function hudButton(ctx, { x, y, size = 64, label = false, onTap }) {
        const { T, addGlow } = globalThis.GAME_UI;
        const c = new PIXI.Container();
        c.position.set(x, y);
        const sp = new PIXI.Sprite(ctx.uiTex("equip/btn.png"));
        sp.anchor.set(0.5);
        sp.scale.set(size / sp.texture.width);
        sp.eventMode = "static";
        sp.on("pointertap", () => { if (ctx.sfx) ctx.sfx(); onTap(); });
        c.addChild(sp);
        const lab = T(globalThis.GAME_LOC.t(label ? "equip.btnLabel" : "equip.btnTip"), 20, 0xf3e6c2,
            { stroke: { color: 0x1c1207, width: 5 } });
        lab.anchor.set(0.5, 0);
        lab.position.set(0, size / 2 + 4);
        lab.eventMode = "none";
        lab.alpha = label ? 1 : 0;
        c.addChild(lab);
        c.eventMode = "static";
        addGlow(ctx, c, sp);
        if (!label) {
            c.on("pointerover", () => { if (!lab.destroyed) lab.alpha = 1; });
            c.on("pointerout", () => { if (!lab.destroyed) lab.alpha = 0; });
        }
        c.userData = c.userData || {};
        c.userData.sprite = sp;
        c.userData.label = lab;
        return c;
    }

    // заголовок — на плашке арта; «Назад» — под доской по центру (W398, юзер:
    // выход из меню — кнопкой внизу, как у колоды и журнала в бою); кнопка
    // действия — внизу колонки описания
    const TITLE = { x: 960, y: 121, w: 240 };
    const EXIT = { x: 960, y: 1017 };
    // y2 (W264) — «Применить» над «Снять» у вещи с применением
    const ACT = { x: INFO.x + INFO.w / 2, y: 846, y2: 774 };

    globalThis.GAME_EQUIP = {
        SLOTS, ITEMS, BAG_N, BAG_COLS, BAG_ROWS, WIN, ALCH_POTIONS, CACHE_LOOT,
        HUD_DX: 84, // медальон в HUD мира/подземелья — левее шестерёнки на столько
        fresh, at, fits, move, quick, consume, sameLoc, drinkable, vars,
        bonus, worn, cdLeft, // W264: бонусы надетых артефактов, перезарядка
        copiesCap, dropExtra, // W436: четвёртая копия карты в колоде
        // W436: улучшить вещь на её месте loc (ячейка куклы или сумки) — старая
        // исчезает, на её месте новая (перезарядка у новой своя — с нуля)
        upgrade(eq, loc) {
            const it = ITEMS[at(eq, loc)];
            if (!it || !it.up) return null;
            put(eq, loc, it.up);
            return it.up;
        },
        // все вещи игрока, которые можно улучшить: [{ loc, id }] — сперва
        // надетые (порядок куклы), затем сумка
        upgradable(eq) {
            const out = [];
            const add = (loc) => {
                const id = at(eq, loc);
                if (id && ITEMS[id] && ITEMS[id].up) out.push({ loc, id });
            };
            for (const k of SLOTS) add({ slot: k });
            for (let i = 0; i < eq.bag.length; i++) add({ bag: i });
            return out;
        },
        // W254: положить вещь в первую свободную ячейку сумки (крафт
        // алхимика) — индекс ячейки или -1 (сумка полна)
        give(eq, id) {
            const i = eq.bag.indexOf(null);
            if (i >= 0) eq.bag[i] = id;
            return i;
        },
        // W264: артефакт тайника — в свою ПУСТУЮ ячейку куклы (надет сразу,
        // как находка в «Героях»), занята — в первую свободную ячейку сумки.
        // Место { slot } | { bag: i } или null (некуда положить)
        place(eq, id) {
            const s = ITEMS[id] && ITEMS[id].slot;
            if (s && !eq.slots[s]) { eq.slots[s] = id; return { slot: s }; }
            const i = eq.bag.indexOf(null);
            if (i >= 0) { eq.bag[i] = id; return { bag: i }; }
            return null;
        },
        build, open, close, toggleKey, hudButton,
        isOpen: () => !!cur,
        current: () => (cur ? cur.win : null),
    };
})();
