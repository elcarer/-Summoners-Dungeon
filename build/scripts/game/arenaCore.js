// СЦЕНА «АРЕНА»: ядро — константы, геометрия поля, общий контекст A и мелкие
// помощники. Модули арены (arenaCards/Board/Combat/...) вешают свои функции и
// состояние на A; их установщики работают в with (A), поэтому тела функций
// видят общие имена (B, root, T, …) так же, как раньше в одном замыкании.
(function () {
    const NS = globalThis.GAME_ARENA = globalThis.GAME_ARENA || {};

    const GRID = 5;          // 5×5
    // Геометрия поля — поверх НАРИСОВАННОЙ сетки бэкграунда арены
    // (images/scenes/N.png), базовое разрешение 1920×1080. Арты нарисованы
    // в перспективе: поле книзу шире, ВЕРТИКАЛЬНЫЕ швы наклонены (сходятся
    // кверху), горизонтальные — горизонтальны. Поэтому вертикаль i (0..5)
    // задана двумя точками — x на верхней кромке поля (top[i], y = rows[0])
    // и на нижней (bot[i], y = rows[5]), между ними прямая (gridX); клетка —
    // трапеция cellQuad, подсветка рисуется ею (W222, юзер: «квадраты
    // подсветки с прямыми линиями, а сетка с наклонными — надо, чтобы
    // совпадали»). Замер W222 по артам: внутренние швы — тёмные «долины»
    // профилей яркости (у неоновой сетки «Магодрома» — яркие гребни) в 45
    // полосах по высоте поля, робастная прямая, остаток ≤ 3px; внешние
    // линии — край крайних плиток (шов плитка/кладка). Основы артов общие:
    // 1/3/5 (левый край 1 и 3 — по сцене 5) и 2/4/7/8 (края 2 и 4 — по
    // сцене 7). rows — горизонтальные швы; внешние rows[0]/rows[5] — метки
    // юзера W91 (сцены 1/11: поле y 173..777), у 9 и 10 перемерены в W222
    // (сидели на 3–5px мимо швов). Подсветка — вставка 3px от линий.
    const SCENE_GRID = {
        // 1 — Сила («Гоблинские пещеры»)
        1: { top: [659.5, 779, 899, 1017, 1138, 1260],
            bot: [626.5, 758.5, 889.5, 1026.5, 1160.5, 1291.5],
            rows: [176, 297, 414, 529.5, 649.5, 780] },
        // 2 — Роща Роста
        2: { top: [652, 772, 891.5, 1010, 1131.5, 1252.5],
            bot: [620.5, 751, 883, 1019.5, 1152.5, 1284.5],
            rows: [178.5, 297, 414, 529.5, 649.5, 775.5] },
        // 3 — подводная пещера «Подземных ключей» (Мудрость)
        3: { top: [659.5, 780, 898.5, 1017, 1138, 1259.5],
            bot: [626.5, 758, 889.5, 1026.5, 1160.5, 1291.5],
            rows: [178, 299, 413.5, 529.5, 650, 780] },
        // 4 — «Земли мёртвых» (Тлен)
        4: { top: [652, 772, 891, 1010.5, 1131, 1252.5],
            bot: [620, 751, 883.5, 1018.5, 1154, 1285],
            rows: [176, 297, 414, 529.5, 649.5, 780] },
        // 5 — «Залы Чести» (Честь)
        5: { top: [659.5, 779.5, 898.5, 1017, 1137.5, 1259],
            bot: [626.5, 758, 889.5, 1026.5, 1160.5, 1292],
            rows: [178, 299, 413.5, 529.5, 650, 780] },
        // 6 — арена Времени (часовой циферблат)
        6: { top: [649, 769.5, 888, 1008.5, 1124, 1244],
            bot: [625.5, 759.5, 888.5, 1020, 1150, 1282.5],
            rows: [193, 302, 407, 519, 631, 758] },
        // 7 — «Горящий лес» («Рыжий лес», Сила+Рост; W75)
        7: { top: [652, 772.5, 891.5, 1010, 1131, 1252.5],
            bot: [620, 751, 882.5, 1019.5, 1153.5, 1285],
            rows: [178, 299, 413.5, 529.5, 650, 780] },
        // 8 — «Небесный дворец» (Честь+Мудрость; W75)
        8: { top: [653.5, 773, 892, 1010.5, 1131.5, 1252.5],
            bot: [620.5, 751.5, 883, 1019.5, 1153, 1283.5],
            rows: [181, 298, 414, 530, 650, 770] },
        // 9 — «Белая пуща» (Рост+Честь; W75)
        9: { top: [639.5, 766.5, 889, 1012.5, 1136.5, 1267],
            bot: [610, 746.5, 883, 1020, 1157.5, 1297],
            rows: [183, 287, 398, 515, 633, 753] },
        // 10 — «Магодром» (Мудрость+Время; W79): неоновая сетка, самый
        // сильный наклон краёв (652→615 и 1253→1292)
        10: { top: [652.5, 775, 894.5, 1013, 1132, 1253.5],
            bot: [615, 752.5, 886, 1021.5, 1156, 1292.5],
            rows: [184, 297, 411, 528, 648, 774] },
        // 11 — «Некро-раскопки» (Время+Тлен; W82)
        11: { top: [658.5, 777.5, 897, 1016, 1138, 1260],
            bot: [623, 756.5, 889.5, 1027, 1161.5, 1293.5],
            rows: [174, 297, 411, 528, 648, 780] },
        // 12 — «Портал в бездну» (Тлен+Сила; W95): тёмная полоса 141..153
        // над полем — кант рамки, не шов
        12: { top: [647.5, 770, 889, 1010, 1132.5, 1255.5],
            bot: [614.5, 748.5, 883, 1019, 1155, 1288],
            rows: [184, 296, 411, 528, 647, 773] },
    };
    // Лимит руки — 7 карт, проверяется ТОЛЬКО в конце хода (после добора со
    // шкалы): лишнее игрок сбрасывает по своему выбору (панель сброса).
    const HAND_MAX = 7;
    // «Извлечение духа» (grw17) и «Массовый психоз» (wis342): снимаемые
    // свойства КАРТЫ (способности, ауры, особости построек); активные
    // состояния считаются отдельно (см. countProps/purgeUnit). W346 —
    // список расширен на ВСЕ способности карт (раньше новые карты
    // теряли способности не все); параметры ability (abilityVal/shotDmg/
    // dashN) и delay — не отдельные способности, их снимает purgeUnit.
    const PURGE_DEF_KEYS = ["ability", "animalCost", "aura", "altarSword",
        "campAura", "campfire", "cloudSpire", "crush", "energyToStats",
        "frostAttack", "frostNeighbors", "groveAura", "illusion", "keeperScale",
        "lakeMaid", "leaderAura", "lichRaise", "monolith", "mycelium", "plantEcho",
        "riteStump", "sandDecay", "spellBuffAura", "sprout", "sisterDraw",
        "starTower", "stormer", "berserkSummon", "portalLeap", "protect",
        "targetDiscount", "thicket", "trapGrow", "trapOnMove", "undying",
        "vampHeal", "waterMage", "wolfSummon", "medicHeal", "pillarEnergy",
        "deckLookGrow", "elemProtect", "siegeDouble",
        // W346: полный перечень способностей карт (состав из cards*.js)
        "acolyteCast", "anthar", "axeArrive", "banner", "barkBeetle",
        "battleEnt", "birthSwamp", "boneField", "bonePile", "boomRet",
        "bounceGain", "buffEcho", "burnZap", "castZap", "cerbHand", "clockwork",
        "conveyor", "copyNeighbor", "counterSpike", "crane", "cryptPlay",
        "curseObelisk", "darkAltar", "deathKnight", "defect", "discardAtk",
        "dyingDiscard", "edgeStone", "elemArrive", "elemAura", "elemSplash",
        "elementalCircle", "epochAura", "evilBrew", "exhuming", "exoArmor",
        "fatBelly", "fireSnipe", "fireSplash", "flyAltCost", "fortress",
        "gargoyle", "ghostPortal", "graveGhost", "growOnAttack", "healArrive",
        "hird", "hungryCerb", "hungryGhost", "islandAct", "kingGhost", "lab",
        "labyrinth", "mechArrive", "miniPortal", "moat", "nearSpeed",
        "ogreChoice", "painGrow", "portalBounce", "portalFeed", "portalMaster",
        "relicVault", "relicsBuff", "retLock", "retShield", "returnN",
        "roadPush", "rootGrab", "runeBurn", "runeMonolith", "runeReshuffle",
        "ruinedBarrow", // W381: «Разрушенный курган» (dec347)
        "hobDeath", // W384: «Хобгоблин» (str348)
        "trapStrike", // W425: «Оживший ствол» (grw351)
        "baseHurtGrow", "discardGrow", // W428: «Машина судного дня» (tim353)
        "arriveShareAtk", // W430: «Неверная сборка» (dec355)
        "firstDiscardEnergy", // W431: «Вороватый дух» (wis356)
        "runeSlash", // W387: «Рунный рез» (wis349)
        "seekGoblin", "selfSummonMark", "shotRetreat", "siegeFollow",
        "siegeShot", "skelKing", "slimeGain", "spellAura", "spellGrow",
        "sponge", "steamShot", "sulfurBurst", "summonDiscard", "sunsetMill",
        "techRunes", "timeCave", "timeMachine", "tome", "tradeDraw",
        "trapCancel", "trebuchet", "treeHomes", "village", "visualizer",
        "wolfPack"];
    // правила, лежащие вне функций: версия онлайна (GAME_NET.version) — хеш
    // исходников функций, без этого списка правка числа её бы не сменила
    NS.RULES = { GRID, HAND_MAX, PURGE_DEF_KEYS };

    NS.createContext = function createContext(ctx) {
        const { scenes, G, uiTex, scheduler } = ctx;
        const { CARDS, ENCOUNTERS, TRAP_SLOTS, enemyDeck, HEROES } = globalThis.GAME_DATA;
        const A = {
            ctx, scenes, G, uiTex, scheduler,
            GRID, HAND_MAX, SCENE_GRID,
            // стартовая сцена поля: 1 — гоблинские пещеры, 2 — Роща Роста,
            // 3 — Подземные ключи (enter() выставляет по стихии подземелья)
            curScene: 1,
            SPRITE_SCALE: 0.525, // кадр 256 → ~134px, фигура ~102px в клетке
            root: null,
            B: null,
            floats: [], punches: [], // всплывающий текст и тряска жетонов
            moves: [], // плавные переходы существ между клетками
            arrivals: [], // появления за порталом: {u, node, life} (W59)
            shots: [], // летящие стрелы «Выстрела» (W59)
            PURGE_DEF_KEYS,
            CARDS, ENCOUNTERS, TRAP_SLOTS, enemyDeck, HEROES,
        };

        A.t = (k, v) => GAME_LOC.t(k, v);
        // W256: промотка боя Арены (turbo) — без звуков
        A.turbo = () => !!(A.B && A.B.watch && A.B.watch.turbo);
        A.sfx = (name) => { if (ctx.sfx && !A.turbo()) ctx.sfx(name); };
        A.delay = (s) => new Promise((r) => scheduler.after(s, r));
        // Скорость анимаций и передвижений (ползунок «Анимации» в Настройках,
        // settings.animSpeed 0..12). 6 = дефолт — в 1.5 раза медленнее
        // исходной; все длительности (глиссады, паузы, всплывающий текст)
        // делятся на этот коэффициент, скорость походки — умножается.
        // W256: промотка боя Арены — ×50, как в лиговом симе
        A.animK = () => (A.turbo() ? 50
            : Math.max(0.25, (((G.settings && G.settings.animSpeed) ?? 6) * 2) / 18));
        // W256 (юзер, «Бои» Арены): бой двух ИИ-героев на глазах игрока.
        // Ходящий всегда сидит в кресле «e» (зеркало рассадки, как в
        // лиговом симе — arenaWatch.js); viewFlip — данные сейчас
        // перевёрнуты относительно экрана: ряд r рисуется рядом GRID−1−r,
        // сторона — противоположной. Клетки (cellQuad/cellRect/cellXY)
        // переводят ряд сами; lowSide(side) — сторона внизу экрана (вид
        // жетонов, свечение, края поля); flipY — экранная Y надписей и
        // эффектов по центру (x = 960: базы, руки, энергия) — floatText и
        // fxEvent зовут её сами. Вне Арены viewFlip = false — всё как было
        A.viewFlip = false;
        A.vRow = (row) => (A.viewFlip ? GRID - 1 - row : row);
        A.lowSide = (side) => (side === "p") !== A.viewFlip;
        const FLIP_Y = { 60: 840, 70: 830, 240: 840, 250: 830, 280: 800,
            300: 640, 318: 758, 340: 660, 380: 700, 520: 560,
            840: 240, 830: 250, 800: 280, 640: 300, 758: 318, 660: 340,
            700: 380, 560: 520, 790: 290 };
        A.flipY = (y) => (A.viewFlip ? (FLIP_Y[y] ?? 950 - y) : y);
        // всего сфер на шкале конца хода: 3 на первом ходу, каждый ход +1
        A.spheresTotal = () => A.B.turnNo + 2;

        A.sceneGrid = () => SCENE_GRID[A.curScene] || SCENE_GRID[1];
        // x вертикали i сетки (0..GRID) на высоте y: вертикали наклонены
        A.gridX = (i, y) => {
            const g = A.sceneGrid();
            return g.top[i] + (g.bot[i] - g.top[i]) * (y - g.rows[0]) / (g.rows[GRID] - g.rows[0]);
        };
        // Клетка — трапеция по линиям сетки со вставкой pad px внутрь:
        // плоский [x,y]×4 по часовой от левого верхнего (для Graphics.poly)
        A.cellQuad = (col, row, pad = 3) => {
            const g = A.sceneGrid();
            row = A.vRow(row); // W256: зеркальный вид боя Арены
            const y0 = g.rows[row] + pad, y1 = g.rows[row + 1] - pad;
            return [A.gridX(col, y0) + pad, y0, A.gridX(col + 1, y0) - pad, y0,
                A.gridX(col + 1, y1) - pad, y1, A.gridX(col, y1) + pad, y1];
        };
        // Прямоугольник клетки по её средней высоте (вставка 3px): центр —
        // центр трапеции; по нему стоят жетоны, костры, эффекты
        A.cellRect = (col, row) => {
            const g = A.sceneGrid();
            row = A.vRow(row); // W256: зеркальный вид боя Арены
            const ym = (g.rows[row] + g.rows[row + 1]) / 2;
            const x0 = A.gridX(col, ym), x1 = A.gridX(col + 1, ym);
            return {
                x: x0 + 3, y: g.rows[row] + 3,
                w: x1 - x0 - 6, h: g.rows[row + 1] - g.rows[row] - 6,
            };
        };
        A.cellXY = (col, row) => {
            const rc = A.cellRect(col, row);
            return { x: rc.x + rc.w / 2, y: rc.y + rc.h / 2 };
        };
        // Листы существ поля боя — по стихии карты: Рост — эльф, Мудрость —
        // сорка (плейсхолдер до арта элементалей), Тлен — некр (один лист на
        // всех существ стихии, просил юзер), Честь — рыцарь (один лист на
        // всех существ стихии, просил юзер), Время — гном gnome_256 (просил
        // юзер), Сила (и прочие) — гоблин.
        // Отдельный лист — полем def.sheet у карты.
        A.sheetOf = (u) => ctx.creatureSheets
            && (ctx.creatureSheets[u.def.sheet]
                || ctx.creatureSheets[u.def.elem === "growth" ? "elf"
                    : u.def.elem === "wisdom" ? "wisdom"
                    : u.def.elem === "decay" ? "necr"
                    : u.def.elem === "honor" ? "knight"
                    : u.def.elem === "time" ? "gnome" : "goblin"]);
        A.T = (text, size, fill, opts = {}) => new PIXI.Text({
            text, style: { fontFamily: "Kereru", fontSize: size, fill, ...opts },
        });
        A.isGoblin = (def) => !!def && (def.creature === "goblin" || def.race === "goblin");
        // Карта призыва: тип «как на лице» (faceType, если задан, иначе type).
        // W415: sg247/sg249/sg250/gh252 переведены на type: "unit" (Призыв) —
        // faceType больше не нужен, помощник остаётся единой точкой для правил
        // «карта призыва» (Плен, панель captivate и зеркала ИИ).
        A.cardIsSummon = function cardIsSummon(id) {
            const d = CARDS[id];
            return !!d && (d.faceType || d.type) === "unit";
        };
        // W271: кэш def → id. Перебор каталога на каждый вызов съедал в симе
        // 11% времени боя (ИИ зовёт cardIdOf в горячем цикле). Ответ прежний
        // — ПЕРВЫЙ ключ каталога; запись кэша перепроверяется (CARDS[id] —
        // всё ещё этот def или его __base), промахи (жетоны вне каталога) не
        // кэшируются — для них перебор, как раньше
        const __cidOf = new WeakMap();
        A.cardIdOf = function cardIdOf(def) {
            const obj = !!def && typeof def === "object";
            if (obj) {
                const c = __cidOf.get(def);
                if (c !== undefined && (CARDS[c] === def
                    || (def.__base && CARDS[c] === def.__base))) return c;
            }
            // «Извлечение духа» подменяет def существа «очищенной» копией —
            // в копии остаётся ссылка __base на исходную карту каталога
            const id = Object.keys(CARDS).find((k) => CARDS[k] === def
                || (def && def.__base && CARDS[k] === def.__base));
            if (obj && id !== undefined) __cidOf.set(def, id);
            return id;
        };
        // Значение ЧИСЛОВОЙ метки эффекта существа («Выстрел N» — shotDmg,
        // «Защита N» — protect, «Ответ N» — counterSpike): персональная
        // подмена «Экспериментов» (wt271, u.tagOver) поверх печатной.
        // Все ЧТЕНИЯ таких меток в бою идут через tagVal — подмена видна
        // и урону, и бейджам. Живой счётчик «Сдвига» живёт не в дефе
        // (значок-маркер B.delayed), «Возврат» — снапшот u.ret при
        // появлении: эти две метки через tagVal не идут
        A.tagVal = function tagVal(u, key) {
            if (u && u.tagOver && u.tagOver[key] != null)
                return u.tagOver[key];
            return u && u.def ? (u.def[key] || 0) : 0;
        };
        // «Защита от заклинаний» (u.spellWard, способность героя Миры):
        // существо нельзя выбрать целью заклинаний. Проверка ОДНА на весь бой
        // — здесь. Все списки целей (игрок: onCellTap/applySpellPInner/
        // autoTargetFor/runeTargetP; ИИ: aiDmgTargets/aiBuffPick/…; руны)
        // фильтруются через spellTargets, поэтому отдельные карты свою
        // проверку не дублируют.
        A.spellAimable = (u) => !!u && !u.spellWard;
        A.spellTargets = (list) => list.filter((u) => A.spellAimable(u));
        return A;
    };
})();
