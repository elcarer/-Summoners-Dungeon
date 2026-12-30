// СЦЕНА «ОТКРЫТЫЙ МИР» — глобальная карта континента (генератор —
// worldGen.js, референсы: Shandalar, forge-adventure): 6 зон по стихиям
// (верх — Сила/Рост/Мудрость, низ — Тлен/Честь/Время), в каждой —
// столица 5×4 клетки, ~десяток городов 5×3 и вход в подземелье стихии
// (города стоят редко — ~9+ клеток между якорями). Путь преграждают
// горы, чащи и реки (мосты — только на дорогах), города связывают
// дороги; здания непроходимы, кроме якоря-площади. Карта
// детерминирована сидом забега (G.world.seed): «новая игра» каждый раз
// генерирует новую, «Продолжить» поднимает ту же.
// РЕНДЕР ЧАНКАМИ (просил юзер: движок не должен рисовать весь открытый
// мир): карта порезана на блоки 32×32 клетки — в сцене живут только
// чанки видимого экрана плюс запас по краям, остальные достраиваются,
// когда камера до них доезжает (кэш LRU переживает развороты камеры).
// Чанк = тайлы местности + болота (swamp.png) + лес-оверлей + дороги
// (roads.png, 11 видов) + мосты; ДЕРЕВЬЯ и ГОРЫ (спрайты юзера) живут
// в ОБЩЕМ слое объектов с городами, подземельями и героем с сортиров-
// кой по Y (просил юзер: кроны поверх дорог/мостов, z-order по
// координате Y) — чанки отдают их списком, слой включается/выключается
// вместе с чанком. POI и герой не чанкируются (их мало), но вне экрана
// отключаются.
// Передвижение — как в подземелье: WASD/стрелки и клик по земле (BFS-
// путь с ведением героя виртуальными осями). Вход в пещеру — триггер по
// касанию: продолжает текущий этаж забега (G.dungeonStates) или начинает
// первый. Города пока без функционала (просил юзер — потом добавим).
// БРОДЯЧИЕ ОТРЯДЫ (просил юзер): «охрана» подземелий — по 3 отряда у
// каждой арки патрулируют окрестности; ОХРАННИКИ МОСТОВ — по стражу у
// каждого моста через реку в зоне своей стихии (все 6 стихий); ДИКИЕ
// ВРАГИ ТОЧЕК СПАВНА (просил юзер W29) — ~12 на зону в проходимых
// местах вне маршрутов стражей: стоят на месте (после погони
// возвращаются), но заметят героя ВДВОЕ дальше (агро ×2); вид — из
// спавн-пула стихии по редкостным весам, ядро колоды — 17 случайных
// Обычных карт стихии при спавне (W151), победа над одним усиливает всех
// одноимённых (+1 макс. жизнь и +1 Редкая карта в ядро). Все
// отряды — полноценные персонажи мира: спрайтшиты существ своей стихии,
// ходят по сетке 4 направлениями (BFS) и разворачиваются как герой
// (контроллер characters, виртуальный ввод). Маршруты генерит worldGen
// по сиду. Заметив героя (4.5 клетки, путь есть) — преследуют, но
// недалеко от маршрута (поводок 9 клеток от его центра); скорость —
// 0.9 от героевой; касание отряда — бой, как в подземелье. Наведение
// курсора — карта персонажа героя отряда + состав его колоды (просил
// юзер). Побеждённый отряд уходит с карты навсегда (жив/мёртв и позиция
// — в сейве забега). Вход в подземелье требует растущую колоду: 16 карт
// на 1-й этаж, +1 за следующий (просил юзер); открытый мир живёт по
// минимуму 12 — отряды фармят недостающие карты.
// В правом нижнем углу — мини-карта всего мира (просил юзер) с живым
// маркером героя.
(function () {
    // клетка мира 32px (просил юзер: общий стандарт + нативный размер
    // тайлсета images/tiles — листы 4×4 по 32px идут в масштабе 1:1).
    // Вид — БЕЗ зума (просил юзер): спрайты тайлов в натуральную
    // величину, зум портил и пикселизировал графику; камера ×1
    const TS = 32;
    // W176 (юзер): «Туман войны» — старт с малым кусочком видимости
    // вокруг героя, карта открывается по мере исследования (как в HoMM).
    // Радиус обзора в клетках; открытые клетки запоминаются в забеге.
    const FOG_R = 6;
    // W182 (юзер): наблюдательная башня — подход ближе 3 клеток к центру
    // 3×3 открывает вокруг неё карту радиусом ~28 клеток (навсегда;
    // W185 (юзер): было 20, увеличено на 8)
    const TOWER_TRIGGER = 3.2; // радиус подхода, клетки
    const TOWER_REVEAL_R = 28; // радиус открытия обзора, клетки
    // W225 (юзер): башня своя у каждой стихии зоны и живая — горит факел,
    // вьётся флаг. Точки — от анкера спрайта (низ-центр футпринта 3×3),
    // px мира: flag — верхний левый угол полотнища (кромка у древка),
    // fires — огни [x, y основания пламени, h — высота языков, w — их
    // ширина-множитель] (у Времени второй — газовый рожок на трубе).
    // Пламя — pixelfx fire/beacon 1:1, pal — палитра тёмное→светлое
    // (null — штатный оранжевый огонь; палитры — общие с городами,
    // GAME_CITYFX.PAL, W226). Числа — из нарезки арта
    // (for_work/twr/build.py печатает их таблицей)
    const CFX = globalThis.GAME_CITYFX; // живые города (worldCityFx.js, W226)
    const SIX = globalThis.GAME_SIX; // Шестиглавый: налёты и пепелища (sixHead.js, W396)
    const ENDING = globalThis.GAME_ENDING; // концовка игры (ending.js, W397)
    // места с окном (юзер): Дом алхимика (W254), Тайник древних (W264),
    // Мастерская зачарователя (W436) — подход ближе SITE_NEAR клеток к
    // футпринту открывает окно; снова — только после отхода дальше SITE_FAR
    const SITE_NEAR = 1.2, SITE_FAR = 2.2;
    const TOWER_ART = {
        strength: { flag: [3, -165], fires: [[-30, -47, 9, 1]], pal: null }, // факел на столбе
        growth: { flag: [3, -133], fires: [[-24, -102, 8.5, 1]], pal: null }, // факел в лозе
        wisdom: { flag: [4, -171], fires: [[-27, -47, 9, 1.2]], // чаша на рунном столбе
            pal: CFX.PAL.blue }, // синий магический
        decay: { flag: [-2, -133], fires: [[-29, -100, 9, 1.2]], // железная клетка
            pal: CFX.PAL.green }, // зелёный призрачный
        honor: { flag: [4, -165], fires: [[-28, -48, 9, 1.25]], pal: null }, // корзина на столбе
        time: { flag: [3, -164], fires: [[-28, -50, 8.5, 1.15], [-26, -96, 4, 0.8]], pal: null },
    };
    // W177 (юзер): «мягкий» туман — скруглённые контуры и размытый край
    // (образец — скрин из HoMM). Силуэт неоткрытых клеток рисуется в
    // canvas в половинном масштабе со скруглениями, край размывается
    // один раз на перерисовку (не каждый кадр), текстура — на спрайте.
    const FOG_S = 0.5; // масштаб рабочего холста (мир × 0.5)
    const FOG_ROUND = 11; // радиус скругления полос-клеток, мир px
    const FOG_BLUR = 3.5; // размытие края на холсте (= 7 мир px)
    const FOG_INK = "#05070b"; // цвет заливки тумана
    const HERO_SPEED = 136; // 4.25 кл/с — прежний темп в клетках
    const ROAD_SPEED = HERO_SPEED * 1.2; // по дорогам/мостам ×1.2 (просил юзер)
    // бродячие отряды (просил юзер): скорость 0.9 от героевой; агро —
    // 4.5 клетки, поводок погони — 9 клеток от центра своего маршрута
    const WAND_SPEED = HERO_SPEED * 0.9;
    const BOSS_SPEED = HERO_SPEED * 1.35; // полёт мирового босса (W136)
    const DAY_SEC = 20; // 20 с реального времени = 1 день мира (W60)
    // W208 (юзер): за OMEN_SEC до появления мирового босса из-за края карты
    // через экран по земле проносится его тень — к точке появления
    const OMEN_SEC = 5;
    const OMEN_FLY = 3; // пролёт тени через экран, с
    const BOSS_SCALE = 0.5; // спрайт мирового босса на карте (кадр 256 → 128)
    // W224 (юзер: «мелкая тень пролёта дракона смотрится некрасиво»):
    // знамение снова крупное — масштаб 1.5 (втрое крупнее дракона на карте,
    // как в W208); W223 ужимал его до размера дракона — откат. Размытие —
    // прежнее 2.5 (под крупный силуэт)
    const OMEN_SCALE = 1.5;
    const OMEN_ALPHA = 0.5;
    const OMEN_BLUR = 2.5; // мягкий край, но силуэт (крылья, хвост) читается
    const OMEN_FPS = 8; // взмахи крыльев тени (лист — 12 к/с)
    // W396: Шестиглавый — от середины города до точки, где он висит и жжёт
    // (сбоку от спрайта 288 px); касание шире драконьего — по его росту
    const SIX_SIDE = 214;
    const SIX_REACH = TS * 0.85 * SIX.SCALE / BOSS_SCALE;
    const WAND_AGGRO = TS * 4.5;
    const WAND_LEASH = TS * 9;
    // W233 (юзер): вход в финальное подземелье «Путь звезды» — Лестница
    // звезды (images/objects/star_gate.png, 168×289, анкер — низ по центру).
    // Ставится ОДИН раз за забег, когда открывается квест q8, в случайную
    // доступную точку суши; на мини-карте его нет. Помост — 5×3 клетки
    // (непроходим, как здание), якорь g = { gx, gy } — нижний ряд помоста
    // по центру; касание помоста — заглушка «пока закрыт» (подземелье
    // сделаем потом)
    const GATE_HALF = 2; // клеток от центра помоста до края по x
    const GATE_ROWS = 3; // рядов помоста (нижний — gy)
    const GATE_MIN_HERO = [40, 20, 0]; // от героя, клеток (по ступеням ослабления)
    // Лучевой компас (W233): клик по иконке в мире — луч к входу горит
    // 5 с, затем компас тратится
    const COMPASS_SEC = 5;

    // палитры зон: крыши городов и цвет чащ на мини-карте — у каждой
    // стихии свой характер (земля зон и ЛЕСНЫЕ МАССИВЫ — тайлы
    // worldTiles.js: местность + прозрачный оверлей wood.png поверх,
    // цвета мини-карты — в GAME_WORLDTILES.MINI)
    const ROOF = {
        strength: 0x8a3f2e, growth: 0x4f7a3a, wisdom: 0x3f6d8a,
        decay: 0x5f4a6e, honor: 0xd8d2c0, time: 0xb08a3f,
    };
    const FOREST = {
        strength: 0x3d3d26, growth: 0x2c3f22, wisdom: 0x2a3630,
        decay: 0x2e2833, honor: 0x555440, time: 0x4a3f22,
    };

    // Карта мира по сиду забега — общая для сцены мира и города (W410,
    // баг юзера): «Продолжить» внутри города поднимает город сценой данжа
    // БЕЗ мира (G.world.map ещё нет), а окнам города (ратуша/коллекционер)
    // и поручениям нужны POI карты — без неё окно писало «Все поручения
    // этого города выполнены.»
    function ensureMapOf(G) {
        const GEN = globalThis.GAME_WORLDGEN;
        if (!G || !G.world) return null;
        if (G.world.seed === undefined || G.world.seed === null)
            G.world.seed = (Math.random() * 0x7fffffff) | 0;
        if (!G.world.map || G.world.map.seed !== G.world.seed)
            G.world.map = GEN.generate(G.world.seed);
        if (G.world.map.lang !== GAME_LOC.lang)
            GEN.namePois(G.world.map, GAME_LOC.lang);
        return G.world.map;
    }

    function createWorldScene(ctx) {
        const { COMPONENTS, camera, characters, charInput, ECS, world, scenes,
            G, worldContainer, uiTex } = ctx;
        const GEN = globalThis.GAME_WORLDGEN;
        const T = GEN.T;
        let layer = null, heroId = null, heroShadow = null, heroSprite = null;
        let questArrow = null; // стрелка к цели задания (W31)
        let worldTerr = null; // коды местности клетки (слой worldTiles)
        let terrStats = null; // статистика слоя (тесты: fallback/odd)
        let woodStats = null; // статистика лесного оверлея wood.png (тесты)
        let swampStats = null; // статистика болот swamp.png (тесты)
        let roadStats = null; // статистика дорог roads.png (тесты)
        let moatStats = null; // статистика мостов moats.png (тесты)
        let objLayer = null; // общий y-sort слой: деревья/горы/POI/герой
        let fxLayer = null; // всплывающие надписи — ВСЕГДА на переднем плане
        let skyLayer = null; // тени пролетающих драконов (W208), Шестиглавый в воздухе (W396): над объектами
        let bossShadows = []; // живые тени: { enc, spr, frames, t, ax..by, tx/ty }
        let omenBlur = null; // общий BlurFilter теней (один на вход в мир)
        let chunkHolder = null; // контейнер активных чанков рендера
        let chunkCache = null; // Map: ключ чанка → {node, objs, active, used}
        let chunkRect = ""; // набор активных чанков — «cx0,cy0,cx1,cy1»
        let chunkClock = 0; // часы LRU (свежесть использования чанка)
        let mapFrame = null; // рамка карты (не чанкируется)
        let poiNodes = null; // [{node,x,y}] — видимость POI вне экрана
        let towerFlags = []; // флаги башен (W225): { node, buf, base, w, vx, ph }
        let cityFx = []; // живые города (W226): записи GAME_CITYFX.decorate
        let caveFx = []; // живые входы подземелий (W227): записи того же decorate
        // места с окном по подходу героя: дома алхимика (W254), Тайники
        // древних (W264), Мастерские зачарователя (W436). list — поле карты,
        // make/open — узел и окно места; nodes — [{node, h}], fx — живые
        // эффекты (записи decorate), near — ключ места, у которого герой
        // стоит (окно уже было)
        const site = (list, make, open) => ({ list, make, open, nodes: null, fx: [], near: null });
        const sites = {
            alch: site("alchemy", makeAlch, openAlch),
            cache: site("caches", makeCache, openCache),
            ench: site("enchanters", makeEnch, openEnch),
        };
        let pileNodes = null; // [{node,p}] — не подобранные кучки золота (W199)
        let resNodes = null; // [{node,p}] — не собранные ресурсы стихий (W200)
        let treeCount = 0; // деревьев построено (тесты)
        let mtnCount = 0; // спрайтов гор построено (тесты)
        let decoCount = 0; // предметов декора местности построено (W204, тесты)
        let uiHud = null;
        let path = null; // клик-перемещение: очередь центров клеток (мировые px)
        // W176: туман войны — Uint8Array открытых клеток (1 = открыта),
        // чёрное покрытие над миром, холст тумана на мини-карте и
        // последняя клетка героя, на которой раскрывали обзор
        let fogSeen = null;
        let fogG = null; // спрайт мягкого покрытия (W177)
        let fogSoft = null; // { acv, actx, bcv, bctx, cw, ch, tex } — холсты
        let fogCell = "";
        let fogMini = null; // { ctx, tex, MS, dirty } — холст мини-карты
        let fogStats = null; // последний drawFog (тесты: полосы/окно)
        let fogWin = null; // прямоугольник последнего покрытия (клетки)
        // W60: во время первой половины «прожига» (кольцо сжимается над
        // миром до смены сцены) герой стоит и триггеры городов/пещер молчат
        let worldLock = false;
        // счётчик дней открытого мира: 20 секунд реального времени = 1 день
        let daysAcc = 0;
        let zoneRef = null; // клик-зона местности (тесты: clickAt)
        const hudBtns = []; // иконки-кнопки HUD (тесты: hudNodes)
        let floaties = []; // всплывающие подписи («Скоро…» у арки)
        let soonCount = 0; // сколько раз арка сказала «Скоро…» (тесты)
        // бродячие отряды (просил юзер): охрана данжей + охранники мостов.
        // Ходят как герой — сущности characters с виртуальным вводом:
        // спрайтшит существ своей стихии, анимации walk_* и разворот
        // делает контроллер, маршрут — BFS по 4 направлениям
        // s = { kind: "cave"|"bridge"|"decay"|"wild", key, d, st, enc,
        //       id, sprite, shadow, wp, path, aggro, repath }
        let squads = [];
        let tip = null; // { squad, node, hero } — подсказка на отряде (курсор)
        let poiGlows = []; // жёлтые свечения городов-адресатов писем (W40)
        let startGlow = null; // свечение стартового города новой игры (W67)
        let sideArrows = null; // стрелки побочных квестов: red/yellow (W40)
        let starGate = null; // узел входа «Путь звезды»: { node, poi, fx } (W233)
        let gateDenyAt = 0; // последняя надпись «пока закрыт» (кулдаун 2.5 с)
        let gateDenyCount = 0; // сколько раз вход сказал «пока закрыт» (тесты)
        let compassFx = null; // луч Лучевого компаса: { t, node } (W233)
        // W396: горящий город сцены { poi, fx } (сам пожар — six.fire в
        // забеге), пламя голов босса и последний отказ у пепелища
        let burning = null, sixBreath = null, ruinDenyAt = 0, ruinDenyCount = 0;
        let runLost = false; // все города сожжены: выход из мира снимает забег

        // карта мира живёт в забеге: генерится по сиду один раз и
        // переживает переходы сцены (сейв хранит только сид)
        function ensureMap() { return ensureMapOf(G); }

        // динамическое состояние отрядов (жив/мёртв, где стоит) живёт в
        // забеге — сейв хранит его рядом с сидом карты; геометрия и
        // маршруты детерминированы сидом (worldGen, map.wanderers +
        // map.bridgeGuards + map.decayGuards). Ключи "cave:i",
        // "bridge:j" и "decay:j" в одном словаре — победа над отрядом
        // (arenaFlow) снимает его по G.activeEnemy.wander
        function ensureWander() {
            const map = G.world.map;
            const D = globalThis.GAME_DATA;
            if (!G.world.wander) G.world.wander = {};
            if (map.wanderers) for (let i = 0; i < map.wanderers.length; i++) {
                const d = map.wanderers[i];
                if (!globalThis.GAME_DATA.CAVES[d.cave]) continue; // hon — данжа ещё нет
                const k = "cave:" + d.cave + ":" + i;
                if (!G.world.wander[k]) G.world.wander[k] = {
                    alive: true, x: (d.gx + 0.5) * TS, y: (d.gy + 0.5) * TS };
            }
            for (const [list, kind] of [["bridgeGuards", "bridge"],
                                        ["decayGuards", "decay"]]) {
                if (!map[list]) continue;
                for (let j = 0; j < map[list].length; j++) {
                    const d = map[list][j];
                    const encId = guardEncOf(d.elem);
                    if (!encId) continue; // стихии без стражей нет
                    const k = kind + ":" + j;
                    if (!G.world.wander[k]) G.world.wander[k] = {
                        alive: true, x: (d.gx + 0.5) * TS, y: (d.gy + 0.5) * TS,
                        // W151 (юзер): колода охранника — фиксированное ядро
                        // спека + 6 случайных Обычных стихии, детерминировано
                        // сидом мира и номером точки; состав живёт в сейве
                        // отряда (тутип и бой показывают одно)
                        deck: D.guardDeck(d.elem,
                            D.ENCOUNTERS[encId].core,
                            (G.world.seed ^ ((j + 1) * 2654435761)) | 0),
                    };
                }
            }
            // дикие враги точек спавна (просил юзер W29): вид — из пула
            // стихии по редкостным весам (детерминировано сидом мира и
            // номером точки), колода — 17 случайных Обычных карт стихии
            // плюс усиление за победы над одноимёнными (уровень вида —
            // в wildLevel). Состав колоды живёт в сейве отряда
            if (!G.world.wildLevel) G.world.wildLevel = {};
            // мировые боссы (W136): реестр убитых НАВСЕГДА; сам отряд
            // (G.world.wander["boss:<enc>"]) спавнит bossDayTick
            if (!G.world.bossKilled) G.world.bossKilled = {};
            {
                if (map.wildSpawns) {
                    for (let i = 0; i < map.wildSpawns.length; i++) {
                        const d = map.wildSpawns[i];
                        const k = "wild:" + d.elem + ":" + i;
                        if (G.world.wander[k]) continue;
                        const enc = D.wildPick(d.elem, G.world.seed, i);
                        if (!enc) continue;
                        const lvl = G.world.wildLevel[enc] || 0;
                        // «разбойники» (редкие дикие, W40): ядро 8 Обычных +
                        // 3 Редких + 1 Эпическая (raiderDeck); «Простые» —
                        // 17 Обычных + Редкие за уровень (wildDeck, W151)
                        const rd = D.ENCOUNTERS[enc]
                            && D.ENCOUNTERS[enc].genDeck === "raider";
                        G.world.wander[k] = {
                            alive: true,
                            x: (d.gx + 0.5) * TS, y: (d.gy + 0.5) * TS,
                            enc, hpBonus: lvl,
                            deck: rd
                                ? D.raiderDeck(d.elem, lvl,
                                    (G.world.seed ^ ((i + 1) * 2654435761)) | 0)
                                : D.wildDeck(d.elem, lvl,
                                    (G.world.seed ^ ((i + 1) * 2654435761)) | 0),
                        };
                    }
                }
            }
        }
        // архетип отряда-охраны данжа: 1-й этаж охраняемого подземелья;
        // при двух архетипах этажа выбор детерминирован сидом (тутип мира
        // и бой показывают один и тот же состав колоды всегда)
        function wanderEnc(d, i) {
            const D = globalThis.GAME_DATA;
            const rows = D.MOB_TABLES[d.cave] || D.MOB_TABLES.gob;
            const tab = rows[0];
            if (tab.length === 1) return tab[0];
            return tab[(GEN.hash2(G.world.seed, i * 131 + d.cave.length * 17, 7)
                * tab.length) | 0];
        }
        // энкаунтер охранника моста по стихии (Время — «Охранник Времени»,
        // просил юзер W28)
        function guardEncOf(elem) {
            return { strength: "strGuard", growth: "grwGuard",
                wisdom: "wisGuard", decay: "decGuard", honor: "honGuard",
                time: "timGuard" }[elem] || null;
        }

        // тело городов мира — препятствие (W42, юзер): правило в
        // GAME_SIDEQ.cityBlockAt (единственная точка), здесь мемо-кэш
        // по клеткам — walkable зовётся BFS-ами десятки тысяч раз
        let blkCache = { map: null, m: new Map() };
        function cellBlocked(map, gx, gy) {
            const sq = globalThis.GAME_SIDEQ;
            if (!sq || !sq.cityBlockAt) return false;
            if (blkCache.map !== map) blkCache = { map, m: new Map() };
            const k = gy * map.w + gx;
            let v = blkCache.m.get(k);
            if (v === undefined) {
                v = sq.cityBlockAt(map, gx, gy);
                blkCache.m.set(k, v);
            }
            return v;
        }
        function walkable(gx, gy) {
            const map = G.world.map;
            if (!map || gx < 0 || gy < 0 || gx >= map.w || gy >= map.h) return false;
            const ch = map.rows[gy][gx];
            if (ch === "#" || ch === "~") return false;
            if (gateBlocks(gx, gy)) return false; // помост «Пути звезды» (W233)
            return !cellBlocked(map, gx, gy);
        }
        // W233: клетка под помостом Лестницы звезды (5×3, непроходим)
        function gateBlocks(gx, gy) {
            const g = G.world.starGate;
            return !!g && gy <= g.gy && gy > g.gy - GATE_ROWS
                && Math.abs(gx - g.gx) <= GATE_HALF;
        }
        function bfsPath(sx, sy, tx, ty) {
            const map = G.world.map, W = map.w, H = map.h;
            if (sx === tx && sy === ty) return null;
            if (!walkable(sx, sy) || !walkable(tx, ty)) return null;
            const key = (x, y) => y * W + x;
            const prev = new Map([[key(sx, sy), null]]);
            const q = [[sx, sy]];
            for (let qi = 0; qi < q.length; qi++) {
                const [cx, cy] = q[qi];
                if (cx === tx && cy === ty) break;
                for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
                    const nx = cx + dx, ny = cy + dy, k = key(nx, ny);
                    if (walkable(nx, ny) && !prev.has(k)) {
                        prev.set(k, [cx, cy]);
                        q.push([nx, ny]);
                    }
                }
            }
            if (!prev.has(key(tx, ty))) return null;
            const cells = [];
            for (let c = [tx, ty]; c; c = prev.get(key(c[0], c[1]))) cells.push(c);
            cells.reverse();
            return cells.slice(1).map(([cx, cy]) =>
                ({ x: cx * TS + TS / 2, y: cy * TS + TS / 2 }));
        }
        // Путь с доводкой: клик в непроходимую клетку (гора, вода, стена,
        // иконка у стены) ведёт героя к ближайшей проходимой клетке в
        // радиусе 2 от цели (просил юзер W22)
        function pathTo(sx, sy, tx, ty) {
            if (walkable(tx, ty)) return bfsPath(sx, sy, tx, ty);
            for (let r = 1; r <= 2; r++) {
                const cand = [];
                for (let dy = -r; dy <= r; dy++)
                    for (let dx = -r; dx <= r; dx++)
                        if (Math.max(Math.abs(dx), Math.abs(dy)) === r)
                            cand.push([tx + dx, ty + dy]);
                cand.sort((a, b) =>
                    Math.hypot(a[0] - tx, a[1] - ty) - Math.hypot(b[0] - tx, b[1] - ty));
                for (const [x, y] of cand) {
                    if (!walkable(x, y)) continue;
                    const p = bfsPath(sx, sy, x, y);
                    if (p) return p;
                }
            }
            return null;
        }
        function setHeroAxes(ix, iy) {
            COMPONENTS.ctrlVI[heroId] = ix;
            COMPONENTS.ctrlVJ[heroId] = iy;
        }
        const px = (p) => ({ x: p.gx * TS + TS / 2, y: p.gy * TS + TS / 2 });
        // большой ли регион у клетки (кап 120 клеток): карманы (лес + тело
        // города, баг юзера W62) малы — герой в них застревает; достигнутый
        // кап означает выход в открытый мир
        function bigRegion(gx, gy) {
            if (!walkable(gx, gy)) return false;
            const W = G.world.map.w;
            const seen = new Set([gy * W + gx]);
            const q = [[gx, gy]];
            for (let qi = 0; qi < q.length; qi++) {
                if (q.length >= 120) return true;
                const [cx, cy] = q[qi];
                for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
                    const nx = cx + dx, ny = cy + dy, k = ny * W + nx;
                    if (seen.has(k) || !walkable(nx, ny)) continue;
                    seen.add(k);
                    q.push([nx, ny]);
                }
            }
            return false;
        }
        // ближайшая свободная клетка не ближе 1.4 клетки от точки (герой
        // выходит из пещеры рядом с аркой, но не на самом триггере).
        // W62 (юзер): первый проход берёт только клетки БОЛЬШОГО региона —
        // свободная клетка внутри закрытого кармана героя запирает; если
        // таких рядом нет — прежнее поведение (как получится)
        function freeCellNear(x, y) {
            const gx = Math.floor(x / TS), gy = Math.floor(y / TS);
            for (let pass = 0; pass < 2; pass++)
                for (let r = 2; r <= 5; r++)
                    for (let dy = -r; dy <= r; dy++)
                        for (let dx = -r; dx <= r; dx++) {
                            if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
                            if (Math.hypot(dx, dy) < 1.4) continue;
                            const nx = gx + dx, ny = gy + dy;
                            if (!walkable(nx, ny)) continue;
                            if (pass === 0 && !bigRegion(nx, ny)) continue;
                            return { x: nx * TS + TS / 2, y: ny * TS + TS / 2 };
                        }
            return { x, y };
        }
        const cavePoi = (caveId) =>
            G.world.map.pois.find((p) => p.kind === "dungeon" && p.cave === caveId);
        // W238: выход из «Пути звезды» — к Лестнице звезды: ближайшая к
        // середине помоста ходибельная клетка ПЕРЕД ним (ниже), не ближе
        // 1.4 клетки к прямоугольнику помоста — радиус касания входа 0.7,
        // иначе герой сразу вошёл бы обратно. null — входа нет
        function starGateOut() {
            const sg = G.world.starGate;
            if (!sg) return null;
            let best = null, bs = Infinity;
            for (let dy = 0; dy <= 6; dy++) for (let dx = -5; dx <= 5; dx++) {
                const cx = sg.gx + dx, cy = sg.gy + 1 + dy;
                if (!walkable(cx, cy)) continue;
                const x = cx * TS + TS / 2, y = cy * TS + TS / 2;
                const ex = Math.max((sg.gx - GATE_HALF) * TS - x, 0,
                    x - (sg.gx + GATE_HALF + 1) * TS);
                const ey = Math.max((sg.gy - GATE_ROWS + 1) * TS - y, 0,
                    y - (sg.gy + 1) * TS);
                if (Math.hypot(ex, ey) < TS * 1.4) continue;
                const s = Math.abs(dx) * 1.5 + dy;
                if (s < bs) { bs = s; best = { x, y }; }
            }
            return best;
        }

        // ── ЧАНКОВЫЙ CULLING (просил юзер: рендерится только видимый экран
        // плюс запас по краям, остальное достраивается, когда камера до
        // него доезжает). Чанк = местность + болота + лес-оверлей + дороги
        // + мосты одного блока 32×32 клетки (1024px); ДЕРЕВЬЯ и ГОРЫ
        // чанка живут в общем y-sort слое (objLayer) вместе с POI и
        // героем (просил юзер: z-order по Y, кроны поверх дорог) — при
        // выключении чанка его спрайты уходят из слоя. Активный набор —
        // прямоугольник экрана + полчанка запаса; кэш LRU переживает
        // развороты камеры (18 чанков). POI и герой не чанкируются
        // (их десятки), но вне экрана с запасом отключаются
        const CHUNK_CELLS = globalThis.GAME_WORLDTILES.CHUNK;
        const CHUNK_PX = CHUNK_CELLS * TS; // 1024px
        const CHUNK_LRU = 18;

        function buildChunk(cx, cy) {
            const c = new PIXI.Container();
            const x0 = cx * CHUNK_CELLS, y0 = cy * CHUNK_CELLS;
            const map = G.world.map;
            c.addChild(globalThis.GAME_WORLDTILES.renderChunk(
                map, worldTerr, ctx.worldSheets, TS, x0, y0, terrStats,
                G.world.seed).container);
            if (ctx.worldSheets.swamp)
                c.addChild(globalThis.GAME_WORLDTILES.renderSwampChunk(
                    map, ctx.worldSheets, TS, x0, y0, swampStats).container);
            // декор местности (W204, юзер): плоские «наклейки» — на землю
            // под лесной оверлей и дороги, объекты — в общий y-sort слой
            const deco = ctx.decoTex && globalThis.GAME_WORLDDECO
                ? globalThis.GAME_WORLDDECO.renderDecoChunk(map, worldTerr,
                    ctx.decoTex, TS, G.world.seed, x0, y0)
                : null;
            if (deco) {
                c.addChild(deco.flat);
                decoCount += deco.count;
            }
            c.addChild(globalThis.GAME_WORLDTILES.renderForestChunk(
                map, ctx.worldSheets, TS, x0, y0, woodStats).container);
            if (ctx.roadsTex && ctx.roadsTex.length)
                c.addChild(globalThis.GAME_WORLDTILES.renderRoadsChunk(
                    map, ctx.roadsTex, TS, x0, y0, roadStats).container);
            if (ctx.moatsTex && ctx.moatsTex.length)
                c.addChild(globalThis.GAME_WORLDTILES.renderMoatsChunk(
                    map, ctx.moatsTex, TS, x0, y0, moatStats).container);
            const objs = deco ? [...deco.sprites] : [];
            if (ctx.treeTex && ctx.treeTex.length) {
                const tr = globalThis.GAME_WORLDTILES.renderTreesChunk(
                    map, ctx.treeTex, TS, G.world.seed, x0, y0);
                objs.push(...tr.sprites);
                treeCount += tr.trees;
            }
            if (ctx.mountainTex) {
                const mt = globalThis.GAME_WORLDTILES.renderMountainsChunk(
                    map, ctx.mountainTex, TS, G.world.seed, x0, y0);
                objs.push(...mt.sprites);
                mtnCount += mt.mountains;
            }
            return { node: c, objs };
        }
        // честный видимый прямоугольник мира — из обратного трансформа
        // контейнера камеры (не зависим от внутренностей camera)
        function visibleRect() {
            const tl = worldContainer.toLocal({ x: 0, y: 0 });
            const br = worldContainer.toLocal({
                x: ctx.app.screen.width, y: ctx.app.screen.height });
            const x0 = Math.min(tl.x, br.x), y0 = Math.min(tl.y, br.y);
            const x1 = Math.max(tl.x, br.x), y1 = Math.max(tl.y, br.y);
            return [x0, y0, x1, y1];
        }
        function updateChunks() {
            if (!chunkHolder || !G.world.map) return;
            const [rx0, ry0, rx1, ry1] = visibleRect();
            const pad = CHUNK_PX / 2; // запас полчанка по каждому краю
            const map = G.world.map;
            const mx = Math.ceil(map.w / CHUNK_CELLS) - 1;
            const my = Math.ceil(map.h / CHUNK_CELLS) - 1;
            const cx0 = Math.max(0, Math.floor((rx0 - pad) / CHUNK_PX));
            const cy0 = Math.max(0, Math.floor((ry0 - pad) / CHUNK_PX));
            const cx1 = Math.min(mx, Math.floor((rx1 + pad) / CHUNK_PX));
            const cy1 = Math.min(my, Math.floor((ry1 + pad) / CHUNK_PX));
            const key = cx0 + "," + cy0 + "," + cx1 + "," + cy1;
            chunkClock++;
            if (key === chunkRect) {
                for (const [, ch] of chunkCache)
                    if (ch.active) ch.used = chunkClock;
                return;
            }
            chunkRect = key;
            const want = new Set();
            for (let cy = cy0; cy <= cy1; cy++)
                for (let cx = cx0; cx <= cx1; cx++) want.add(cy * 64 + cx);
            for (const [k, ch] of chunkCache)
                if (ch.active && !want.has(k)) {
                    chunkHolder.removeChild(ch.node);
                    for (const o of ch.objs) objLayer.removeChild(o);
                    ch.active = false;
                }
            for (const k of want) {
                if (!chunkCache.has(k)) {
                    const built = buildChunk(k % 64, (k / 64) | 0);
                    chunkCache.set(k, {
                        node: built.node, objs: built.objs,
                        active: false, used: chunkClock });
                }
                const ch = chunkCache.get(k);
                if (!ch.active) {
                    chunkHolder.addChild(ch.node);
                    for (const o of ch.objs) objLayer.addChild(o);
                    ch.active = true;
                }
                ch.used = chunkClock;
            }
            if (chunkCache.size > CHUNK_LRU) {
                const dead = [...chunkCache.entries()]
                    .filter(([, ch]) => !ch.active)
                    .sort((a, b) => a[1].used - b[1].used)
                    .slice(0, chunkCache.size - CHUNK_LRU);
                for (const [k, ch] of dead) {
                    ch.node.destroy({ children: true });
                    for (const o of ch.objs) o.destroy();
                    chunkCache.delete(k);
                }
            }
        }
        // POI: вне экрана с запасом (чтобы не мигали при скролле) — invisible
        function updatePoiVisibility() {
            if (!poiNodes) return;
            const [rx0, ry0, rx1, ry1] = visibleRect();
            for (const pn of poiNodes)
                pn.node.visible = pn.x > rx0 - 320 && pn.x < rx1 + 320
                    && pn.y > ry0 - 256 && pn.y < ry1 + 320;
        }

        // ── ТУМАН ВОЙНЫ (W176, юзер; образец — HoMM) ────────────────────
        // G.world.fog — компактная строка развёрнутых рядов «row,x0,x1;…»
        // (забег переживает перезапуск); в памяти — bitmap карты.
        // Открытые клетки запоминаются навсегда: исследованное не темнеет.
        function fogDecode(map) {
            const arr = new Uint8Array(map.w * map.h);
            const s = G.world.fog;
            if (typeof s === "string" && s) {
                for (const seg of s.split(";")) {
                    const p = seg.split(",");
                    const r = +p[0], a = +p[1], b = +p[2];
                    if (!Number.isFinite(r) || !Number.isFinite(a)
                        || !Number.isFinite(b)) continue;
                    if (r < 0 || r >= map.h) continue;
                    const x0 = Math.max(0, Math.min(a, b));
                    const x1 = Math.min(map.w - 1, Math.max(a, b));
                    for (let x = x0; x <= x1; x++) arr[r * map.w + x] = 1;
                }
            }
            return arr;
        }
        function fogEncode() {
            const map = G.world.map;
            const w = map.w, h = map.h;
            const parts = [];
            for (let y = 0; y < h; y++) {
                let x = 0;
                while (x < w) {
                    if (!fogSeen[y * w + x]) { x++; continue; }
                    let x1 = x;
                    while (x1 + 1 < w && fogSeen[y * w + x1 + 1]) x1++;
                    parts.push(y + "," + x + "," + x1);
                    x = x1 + 1;
                }
            }
            return parts.join(";");
        }
        // открытие клетки: bitmap + дырка в чёрном холсте мини-карты
        function setFogCell(x, y) {
            const map = G.world.map;
            if (!fogSeen || x < 0 || y < 0 || x >= map.w || y >= map.h) return false;
            const i = y * map.w + x;
            if (fogSeen[i]) return false;
            fogSeen[i] = 1;
            if (fogMini) {
                fogMini.ctx.clearRect(x * fogMini.MS, y * fogMini.MS,
                    fogMini.MS, fogMini.MS);
                fogMini.dirty = true;
            }
            return true;
        }
        // площадка POI (город/столица/арка) — 5×3/5×4/6×4 клетки: как только
        // открыта ЛЮБАЯ её клетка, показываем весь объект целиком (иначе
        // чёрный туман резал бы спрайт города по краю обзора)
        function revealPoiFootprints() {
            const map = G.world.map;
            let any = false;
            // W233: Лестница звезды — вся её рамка (помост + столб лестницы
            // до звезды), чтобы туман не резал высокий спрайт
            const sg = G.world.starGate;
            const gatePoi = sg ? { gate: true, gx: sg.gx, gy: sg.gy } : null;
            for (const poi of gatePoi ? [...map.pois, gatePoi] : map.pois) {
                const f = GEN.KIND_SIZE[poi.kind] || { w: 1, h: 1 };
                let fx0 = poi.gx - 1, fy0 = poi.gy - 1;
                let fx1 = poi.gx + f.w, fy1 = poi.gy + f.h;
                if (poi.gate) {
                    fx0 = poi.gx - GATE_HALF - 1; fx1 = poi.gx + GATE_HALF + 1;
                    fy0 = poi.gy - 9; fy1 = poi.gy + 1;
                }
                let hit = false;
                for (let y = Math.max(0, fy0); y <= Math.min(map.h - 1, fy1) && !hit; y++)
                    for (let x = Math.max(0, fx0); x <= Math.min(map.w - 1, fx1); x++)
                        if (fogSeen[y * map.w + x]) { hit = true; break; }
                if (!hit) continue;
                for (let y = Math.max(0, fy0); y <= Math.min(map.h - 1, fy1); y++)
                    for (let x = Math.max(0, fx0); x <= Math.min(map.w - 1, fx1); x++)
                        if (setFogCell(x, y)) any = true;
            }
            return any;
        }
        // круг обзора вокруг героя + площадки обнаруженных POI; сейв-строка
        // и перерисовка мини-карты — один раз на пачку открытий.
        // radius — свой радиус (наблюдательная башня открывает ~28 клеток,
        // W182); по умолчанию — штатный обзор героя FOG_R
        function revealFog(gx, gy, radius) {
            const map = G.world.map;
            if (!fogSeen || gx < 0 || gy < 0 || gx >= map.w || gy >= map.h)
                return false;
            let changed = false;
            const r = radius > 0 ? radius : viewR(), r2 = r * r; // W264: шлем +2, W436: +3
            for (let y = Math.max(0, gy - r); y <= Math.min(map.h - 1, gy + r); y++) {
                const dy = y - gy;
                for (let x = Math.max(0, gx - r); x <= Math.min(map.w - 1, gx + r); x++) {
                    const dx = x - gx;
                    if (dx * dx + dy * dy > r2) continue;
                    if (setFogCell(x, y)) changed = true;
                }
            }
            if (revealPoiFootprints()) changed = true;
            if (changed) G.world.fog = fogEncode();
            if (fogMini && fogMini.dirty) {
                fogMini.tex.source.update();
                fogMini.dirty = false;
            }
            // подписи крупной мини-карты: POI, открывшиеся в этой пачке
            if (fogMini && fogMini.names) addMiniNames(fogMini.names);
            return changed;
        }
        // W183: догоняет слой подписей крупной мини-карты — POI без имени
        // в слое, чья клетка уже открыта, получает текст рядом с точкой
        // (справа, у правого края — слева). Вызывается из buildMinimap
        // (вся карта сразу) и из revealFog (новые открытия).
        function addMiniNames(names) {
            const map = G.world.map, MS = fogMini.MS;
            for (const poi of map.pois) {
                if (poi.kind === "tower" || !poi.name) continue;
                if (names.shown.has(poi)) continue;
                if (!fogSeen[poi.gy * map.w + poi.gx]) continue;
                names.shown.add(poi);
                const t = new PIXI.Text({ text: poi.name, style: {
                    fontFamily: "Kereru", fontSize: 13,
                    fill: SIX.burned(G, poi) ? 0x9c8577 // W396: сожжён
                        : poi.kind === "capital" ? 0xffd76a : 0xf0e6c8,
                    stroke: { color: 0x1c1207, width: 3 } } });
                t.eventMode = "none";
                const px = poi.gx * MS + MS / 2,
                    py = poi.gy * MS + MS / 2,
                    s = (poi.kind === "capital" ? 6 : 4) * MS / 2;
                if (px > map.w * MS - 78) { // у правого края — влево от точки
                    t.anchor.set(1, 0.5);
                    t.position.set(px - s - 2, py);
                } else t.position.set(px + s + 2, py);
                names.cont.addChild(t);
            }
        }
        // «Мягкое» покрытие мира (W177): силуэт неоткрытых клеток окна
        // (запас 8 клеток) рисуется полосами со скруглениями в canvas
        // половинного масштаба, край один раз размывается вторым холстом
        // и показывается спрайтом. Перерисовка — только при смене клетки
        // героя/уезде камеры, на кадре фильтров нет.
        function fogSoftCanvas(cw, ch) {
            if (fogSoft && fogSoft.cw === cw && fogSoft.ch === ch) return fogSoft;
            const mk = () => {
                const cv = document.createElement("canvas");
                cv.width = cw;
                cv.height = ch;
                return { cv, ctx: cv.getContext("2d") };
            };
            const a = mk(), b = mk();
            const tex = PIXI.Texture.from(b.cv);
            tex.source.scaleMode = "linear"; // мягкий край без «лесенки»
            const old = fogSoft ? fogSoft.tex : null;
            fogSoft = { acv: a.cv, actx: a.ctx, bcv: b.cv, bctx: b.ctx,
                cw, ch, tex };
            if (fogG) {
                fogG.texture = tex;
                if (old) old.destroy(true); // прежняя текстура (ресайз/зум)
            }
            return fogSoft;
        }
        // покрытие мира: прямоугольники только по НЕоткрытым клеткам
        // окна экрана (запас 8 клеток), ряды сливаются в полосы. Слой —
        // выше всех объектов мира (деревья/города/отряды/герой), ниже
        // всплывающих надписей и HUD
        function drawFog() {
            if (!fogG || !fogSeen || !G.world.map) return;
            const map = G.world.map;
            const [rx0, ry0, rx1, ry1] = visibleRect();
            const pad = TS * 8;
            const x0 = Math.max(0, Math.floor((rx0 - pad) / TS));
            const y0 = Math.max(0, Math.floor((ry0 - pad) / TS));
            const x1 = Math.min(map.w - 1, Math.ceil((rx1 + pad) / TS));
            const y1 = Math.min(map.h - 1, Math.ceil((ry1 + pad) / TS));
            const cw = Math.max(1, Math.ceil((x1 - x0 + 1) * TS * FOG_S));
            const ch = Math.max(1, Math.ceil((y1 - y0 + 1) * TS * FOG_S));
            const soft = fogSoftCanvas(cw, ch);
            // 1) силуэт: полосы неоткрытых клеток со скруглёнными углами;
            //    соседние полосы — один путь, внутренних стыков не видно
            const actx = soft.actx;
            actx.setTransform(1, 0, 0, 1, 0, 0);
            actx.clearRect(0, 0, cw, ch);
            actx.setTransform(FOG_S, 0, 0, FOG_S,
                -x0 * TS * FOG_S, -y0 * TS * FOG_S);
            actx.fillStyle = FOG_INK;
            actx.beginPath();
            let runs = 0;
            for (let y = y0; y <= y1; y++) {
                const base = y * map.w;
                let run = -1;
                for (let x = x0; x <= x1; x++) {
                    const dark = !fogSeen[base + x];
                    if (dark && run < 0) run = x;
                    if ((!dark || x === x1) && run >= 0) {
                        const end = dark ? x : x - 1;
                        actx.roundRect(run * TS, y * TS,
                            (end - run + 1) * TS, TS, FOG_ROUND);
                        runs++;
                        run = -1;
                    }
                }
            }
            if (runs) actx.fill();
            // 2) край: один гауссов фильтр по всему холсту — чёрное ядро
            //    уходит в прозрачность полосой ~14 мир px (как в HoMM);
            //    запас 8 клеток по краям прячет срез размытия за экраном
            const bctx = soft.bctx;
            bctx.setTransform(1, 0, 0, 1, 0, 0);
            bctx.clearRect(0, 0, cw, ch);
            bctx.filter = "blur(" + FOG_BLUR + "px)";
            bctx.drawImage(soft.acv, 0, 0);
            bctx.filter = "none";
            soft.tex.source.update();
            fogG.position.set(x0 * TS, y0 * TS);
            fogG.scale.set(1 / FOG_S);
            fogWin = { x0, y0, x1, y1 };
            fogStats = { runs, x0, y0, x1, y1, soft: 1 };
        }
        // камера уехала за пределы прошлого покрытия? (телепорт/долгий
        // глид камеры: клетка героя не меняется, а экран уезжает)
        function fogViewStale() {
            if (!fogWin) return true;
            const [rx0, ry0, rx1, ry1] = visibleRect();
            return Math.floor(rx0 / TS) < fogWin.x0 + 1
                || Math.floor(ry0 / TS) < fogWin.y0 + 1
                || Math.ceil(rx1 / TS) > fogWin.x1 - 1
                || Math.ceil(ry1 / TS) > fogWin.y1 - 1;
        }
        // инициализация на входе в мир: bitmap из сейва + обзор вокруг героя
        function fogInit(map, hp) {
            fogSeen = fogDecode(map);
            fogCell = "";
            fogMini = null;
            const gx = Math.floor(hp.x / TS), gy = Math.floor(hp.y / TS);
            revealFog(gx, gy); // внутри пишет G.world.fog при открытиях
            fogCell = gx + ":" + gy;
        }

        // рамка всей карты — один Graphics на всё (не чанкируется)
        function buildMapFrame(map) {
            const g = new PIXI.Graphics();
            g.rect(0, 0, map.w * TS, map.h * TS);
            g.stroke({ width: 4, color: 0x141b0f, alignment: 0.5 });
            return g;
        }

        // ── точки интереса: города/столицы/арки данжей ────────────────────
        function label(text, size, fill, yOff) {
            const t = new PIXI.Text({
                text, style: { fontFamily: "Kereru", fontSize: size, fill,
                    stroke: { color: 0x1c1207, width: 3 } },
            });
            t.anchor.set(0.5, 1);
            t.position.set(0, yOff);
            t.eventMode = "none";
            return t;
        }
        // имя над городом; у пепелища — с пометкой, пепельным (W396)
        function cityLabel(c, sp, poi, size, fill, yOff) {
            const dead = SIX.ashes(G, poi);
            const lb = label(dead ? GAME_LOC.t("six.ruin", { name: poi.name }) : poi.name,
                size, dead ? 0xb8a294 : fill, yOff);
            c.addChild(lb);
            c.userData = { sp, label: lb };
        }
        function makeTown(poi) {
            const c = new PIXI.Container();
            // спрайт юзера images/sities/<стихия>/1.png: 288×192 = 9×6
            // клетки (W41, юзер: города крупнее); арты в двух разрешениях
            // (288px у decay/honor/time/wisdom, 192px у strength/growth) —
            // масштаб нормируется по ширине, итог 9×6 у всех (W42);
            // анкер — низ footprint (якорь-клетка нижняя средняя, перед
            // входом), как у пещеры данжа (W39, юзер)
            const kind = SIX.ashes(G, poi) ? "townBurnt" : "town"; // W396
            const sp = new PIXI.Sprite(ctx.cityTex[poi.elem][kind]);
            sp.anchor.set(0.5, 1);
            sp.scale.set(288 / sp.texture.width);
            c.addChild(sp);
            liven(c, sp, poi, kind);
            cityLabel(c, sp, poi, 16, 0xf3e6c2, -195);
            c.position.set((poi.gx + 0.5) * TS, (poi.gy + 1) * TS);
            c.zIndex = (poi.gy + 1) * TS; // низ footprint — y-sort общий
            return c;
        }
        function makeCapital(poi) {
            const c = new PIXI.Container();
            // спрайт юзера images/sities/<стихия>/0.png: 288×240 = 9×7.5
            // клетки (W41, юзер: города крупнее); нормировка по ширине —
            // 288px арты scale 1, старые 192px — 1.5 (W42); анкер — низ
            // footprint, как у пещеры данжа (W39)
            const kind = SIX.ashes(G, poi) ? "capBurnt" : "cap"; // W396
            const sp = new PIXI.Sprite(ctx.cityTex[poi.elem][kind]);
            sp.anchor.set(0.5, 1);
            sp.scale.set(288 / sp.texture.width);
            c.addChild(sp);
            liven(c, sp, poi, kind);
            cityLabel(c, sp, poi, 20, 0xf0c96a, -243);
            c.position.set((poi.gx + 0.5) * TS, (poi.gy + 1) * TS);
            c.zIndex = (poi.gy + 1) * TS; // низ footprint — y-sort общий
            return c;
        }
        // живой город (W226, юзер: «города и столицы … анимированными»):
        // поверх спрайта — пламя, свет, флаги, руны, дым и частицы по
        // таблице GAME_CITYFX.ART; спрайт остаётся children[0] (его
        // текстуру берёт свечение стартового города). Анимирует
        // CFX.tick в update — только видимые города. W227: kind "cave" —
        // вход в подземелье (таблица GAME_CITYFX.CAVE), своя очередь caveFx
        function liven(c, sp, poi, kind) {
            const r = CFX.decorate(c, sp, poi, kind);
            if (r) (kind === "cave" ? caveFx : cityFx).push(r);
        }
        // вход в подземелье: свой спрайт у каждого данжа (W210, юзер) —
        // images/objects/dungeons/<poi.cave>.png, ширина ≤192 (футпринт
        // 6×4 клетки), анкер в низ footprint, имя данжа над верхом спрайта.
        // Триггер входа — якорь-клетка (нижняя средняя, перед входом).
        // W227 (юзер): вход живой — огни, вихри, молнии, знамёна, туман,
        // частицы по таблице GAME_CITYFX.CAVE (liven, до подписи)
        function makeCave(poi) {
            const c = new PIXI.Container();
            const s = GEN.KIND_SIZE.dungeon;
            const x0 = poi.gx - ((s.w - 1) >> 1), y0 = poi.gy - (s.h - 1);
            const sp = new PIXI.Sprite(ctx.caveTex[poi.cave] || ctx.caveTex.gob);
            sp.anchor.set(0.5, 1);
            c.addChild(sp);
            liven(c, sp, poi, "cave");
            c.addChild(label(poi.name, 16, 0xffe9b0, -sp.height - 4));
            c.position.set((x0 + s.w / 2) * TS, (y0 + s.h) * TS);
            c.zIndex = (y0 + s.h) * TS; // низ footprint — y-sort общий
            return c;
        }
        // наблюдательная башня (W182, юзер; W225 — своя у каждой стихии
        // зоны): корпус шириной 80–90 на футпринте 3×3, анкер в низ
        // footprint; поверх — полотнище флага (MeshPlane: волна от древка
        // к краю, tickTowerFlags) и живое пламя факела (pixelfx
        // fire/beacon, палитра стихии). Подписи нет, вход не нужен —
        // подход к башне открывает обзор (update -> fogTowerTick)
        function makeTower(poi) {
            const c = new PIXI.Container();
            const s = GEN.KIND_SIZE.tower;
            const x0 = poi.gx - ((s.w - 1) >> 1), y0 = poi.gy - (s.h - 1);
            const art = TOWER_ART[poi.elem], tex = ctx.towerTex[poi.elem];
            const sp = new PIXI.Sprite(tex.body);
            sp.anchor.set(0.5, 1);
            c.addChild(sp);
            const VX = 10; // вершин по длине полотнища (по высоте — 3)
            const flag = new PIXI.MeshPlane({ texture: tex.flag, verticesX: VX, verticesY: 3 });
            flag.position.set(art.flag[0], art.flag[1]);
            flag.eventMode = "none";
            c.addChild(flag);
            const buf = flag.geometry.getAttribute("aPosition").buffer;
            towerFlags.push({ node: c, buf, base: Float32Array.from(buf.data),
                w: tex.flag.width, vx: VX, ph: (poi.gx * 1.7 + poi.gy * 2.3) % 6.283 });
            const FX = globalThis.GAME_FX;
            if (FX && FX.available) {
                art.fires.forEach(([fx, fy, fh, fw], i) => {
                    const h = FX.spawn(c, "fire/beacon", {
                        x: fx, y: fy, seed: poi.gx + poi.gy * 3 + i * 17,
                        palette: art.pal || undefined, opts: { height: fh, width: fw },
                        pauseNode: c, // W226: вне экрана пламя стоит
                    });
                    if (h) h.sprite.label = "towerFire";
                });
            }
            c.position.set((x0 + s.w / 2) * TS, (y0 + s.h) * TS);
            c.zIndex = (y0 + s.h) * TS; // низ footprint — y-sort общий
            return c;
        }
        // узел места kind (sites): спрайт низом на футпринте KIND_SIZE[kind];
        // fxKind — таблица живых эффектов worldCityFx.js (null — статичный).
        // Подписи нет
        function makeSite(kind, h, tex, fxKind) {
            const c = new PIXI.Container();
            const s = GEN.KIND_SIZE[kind];
            const x0 = h.gx - ((s.w - 1) >> 1), y0 = h.gy - (s.h - 1);
            const sp = new PIXI.Sprite(tex);
            sp.anchor.set(0.5, 1);
            c.addChild(sp);
            const r = fxKind && CFX.decorate(c, sp, h, fxKind);
            if (r) sites[kind].fx.push(r);
            c.label = kind + ":" + h.elem;
            c.position.set((x0 + s.w / 2) * TS, (y0 + s.h) * TS);
            c.zIndex = (y0 + s.h) * TS; // низ footprint — y-sort общий
            return c;
        }
        // расстояние героя (px мира) до футпринта места, в клетках
        function siteDist(kind, h, hx, hy) {
            const s = GEN.KIND_SIZE[kind];
            const x0 = (h.gx - ((s.w - 1) >> 1)) * TS, y0 = (h.gy - s.h + 1) * TS;
            const dx = Math.max(x0 - hx, 0, hx - (x0 + s.w * TS));
            const dy = Math.max(y0 - hy, 0, hy - (y0 + s.h * TS));
            return Math.hypot(dx, dy) / TS;
        }
        // точка надписи над местом (px мира)
        const siteTop = (kind, h) => ({
            x: (h.gx + 0.5) * TS, y: (h.gy - GEN.KIND_SIZE[kind].h - 1.5) * TS });
        // подход героя к месту открывает его окно — один раз на подход:
        // «Уйти» — окно снова откроется, когда герой отойдёт (дальше
        // SITE_FAR) и вернётся. Окна модальные — герой стоит (questModal)
        function siteTick(kind, hx, hy) {
            const S = sites[kind];
            if (!S.nodes || !S.nodes.length) return;
            const keyOf = (h) => h.gx + ":" + h.gy;
            if (S.near) {
                const n = S.nodes.find((a) => keyOf(a.h) === S.near);
                if (!n || siteDist(kind, n.h, hx, hy) > SITE_FAR) S.near = null;
                return;
            }
            if (ctx.questModal || worldLock) return;
            const n = S.nodes.find((a) => siteDist(kind, a.h, hx, hy) <= SITE_NEAR);
            if (!n) return;
            S.near = keyOf(n.h);
            path = null;
            setHeroAxes(0, 0);
            S.open(n.h);
        }
        // тесты: окно i-го места напрямую (как подход), расстояние до него
        const siteAt = (kind, i) => ((sites[kind].nodes || [])[i] || {}).h;
        const siteOpen = (kind, i) => (siteAt(kind, i) ? sites[kind].open(siteAt(kind, i)) : false);
        const siteDistAt = (kind, i, x, y) => (siteAt(kind, i) ? siteDist(kind, siteAt(kind, i), x, y) : null);
        // место изменилось (тайник вскрыт, мастерская отработала): узел
        // пересобирается, точка мини-карты тускнеет
        function reviveSite(kind, h) {
            const S = sites[kind];
            const i = S.nodes ? S.nodes.findIndex((a) => a.h === h) : -1;
            if (i < 0) return;
            const old = S.nodes[i].node;
            S.fx = S.fx.filter((r) => r.node !== old);
            const node = S.make(h);
            node.visible = old.visible;
            const pi = poiNodes ? poiNodes.findIndex((q) => q.node === old) : -1;
            if (pi >= 0) poiNodes[pi] = { node, poi: h, x: node.x, y: node.y };
            if (old.parent) old.parent.addChild(node);
            old.destroy({ children: true });
            S.nodes[i] = { node, h };
            if (uiHud && uiHud.userData.mini) setMiniMode(miniMode);
        }
        // Дом алхимика (W254, юзер): свой спрайт у каждой стихии зоны
        // (images/objects/alchemy/<стихия>.png, Flow); живой — пламя под
        // котлом, пар, дым из трубы, свет окон, магическая пыль (таблица
        // GAME_CITYFX.ALCH, alchFx.js)
        function makeAlch(h) {
            return makeSite("alch", h, ctx.alchTex[h.elem], "alch");
        }
        // окно «Алхимия» с зельем этого дома; сварено — дом только
        // напоминает, что зелье уже сварено
        function openAlch(h) {
            const AL = globalThis.GAME_ALCHEMY, at = siteTop("alch", h);
            if (AL.crafted(G, h)) {
                floatText(GAME_LOC.t("world.alch.used"), at.x, at.y, 0xd8c79d);
                return false;
            }
            if (ctx.sfx) ctx.sfx("aqua");
            return AL.open(ctx, h, {
                onCraft: () => floatText(GAME_LOC.t("world.alch.crafted",
                    { name: GAME_LOC.t(`item.${h.potion}.name`) }), at.x, at.y, 0xb9f0a0),
            });
        }
        // Тайник древних (W264, юзер): свой спрайт у каждой стихии зоны
        // (images/objects/cache/<стихия>.png, Flow); закрытый — живой
        // (свечение печати, частицы зоны: таблица GAME_CITYFX.CACHE,
        // cacheFx.js), вскрытый — спрайт <стихия>_open без эффектов
        function makeCache(h) {
            const open = globalThis.GAME_CACHE.opened(G, h);
            return makeSite("cache", h, ctx.cacheTex[open ? h.elem + "_open" : h.elem],
                open ? null : "cache");
        }
        // окно тайника; вскрытый только напоминает, что он пуст
        function openCache(h) {
            const CA = globalThis.GAME_CACHE, at = siteTop("cache", h);
            if (CA.opened(G, h)) {
                floatText(GAME_LOC.t("world.cache.used"), at.x, at.y, 0xd8c79d);
                return false;
            }
            if (ctx.sfx) ctx.sfx("aqua");
            return CA.show(ctx, h, {
                onOpen: () => reviveSite("cache", h), // вскрыт — открытый спрайт без эффектов
                onClose: (hh, res) => {
                    if (res) floatText(GAME_LOC.t("world.cache.found",
                        { name: GAME_LOC.t(`item.${res.id}.name`) }), at.x, at.y, 0xb9f0a0);
                },
            });
        }
        // Мастерская зачарователя (W436, юзер): свой спрайт у каждой стихии
        // зоны (images/objects/enchanter/<стихия>.png, Flow); живая — вещь
        // (<стихия>_item.png, слой того же холста) парит над рунным алтарём,
        // светятся кристалл и горн (таблица GAME_CITYFX.ENCH, enchFx.js);
        // отработавшая — без вещи и света
        function makeEnch(h) {
            const used = globalThis.GAME_ENCHANT.used(G, h);
            const c = makeSite("ench", h, ctx.enchTex[h.elem], used ? null : "ench");
            const r = !used && sites.ench.fx.find((q) => q.node === c);
            if (!r) return c;
            const it = new PIXI.Sprite(ctx.enchTex[h.elem + "_item"]);
            it.anchor.set(0.5, 1);
            c.addChildAt(it, 1); // над мастерской, под слоями света
            r.geo.push({ mode: "bob", sp: it, x: 0, y: 0, amp: 2, per: 3.4, p: 0 });
            return c;
        }
        // окно зачарования; каждая мастерская улучшает одну вещь (юзер) —
        // дальше только напоминает об этом
        function openEnch(h) {
            const EN = globalThis.GAME_ENCHANT, at = siteTop("ench", h);
            if (EN.used(G, h)) {
                floatText(GAME_LOC.t("world.ench.used"), at.x, at.y, 0xd8c79d);
                return false;
            }
            if (ctx.sfx) ctx.sfx("aqua");
            return EN.show(ctx, h, {
                onDone: () => reviveSite("ench", h), // отработала — гаснет
                onClose: (hh, id) => {
                    if (id) floatText(GAME_LOC.t("world.ench.done",
                        { name: GAME_LOC.t(`item.${id}.name`) }), at.x, at.y, 0xb9f0a0);
                },
            });
        }
        // W264 (юзер): обзор героя — штатный FOG_R + бонус надетых вещей
        // (Шлем древних +2, древних богов +3)
        const viewR = () => FOG_R + globalThis.GAME_EQUIP.bonus(G.equip, "vision");
        // W264 (юзер): Карманный портал — из ячейки пояса переносит героя ко
        // входу в столицу его стихии (как выход из города — свободная клетка
        // у ворот), перезарядка ITEMS[id].cd дней мира (G.equip.ready). W436
        // (юзер): портал путешественника (portal: "any") — столицу выбирает
        // игрок (окно GAME_PORTAL, portal.js), перезарядка — с переноса
        const capitalOf = (elem) => G.world.map && G.world.map.pois.find((q) =>
            q.kind === "capital" && q.elem === elem);
        function portalWhy(id) {
            const EQ = globalThis.GAME_EQUIP, it = EQ.ITEMS[id];
            if (!it || !it.portal) return "equip.hint.notHere";
            if (G.equip.slots.belt !== id) return "equip.hint.beltOnly";
            if (EQ.cdLeft(G.equip, id, G.days) > 0) return "equip.hint.cd";
            if (worldLock || portalBusy) return "equip.hint.busy";
            if (it.portal === "own" && !capitalOf(G.elem)) return "equip.hint.noCapital";
            return null;
        }
        let portalBusy = false; // перенос идёт (эффект ухода/прибытия)
        function usePortal(id, elem) {
            const why = portalWhy(id);
            if (why) return why;
            const EQ = globalThis.GAME_EQUIP;
            if (EQ.ITEMS[id].portal === "any" && !elem) {
                EQ.close(); // вместо снаряжения — выбор столицы
                return globalThis.GAME_PORTAL.show(ctx, { id, capitalOf,
                    go: (e) => usePortal(id, e) });
            }
            const cap = capitalOf(elem || G.elem);
            const to = freeCellNear(px(cap).x, px(cap).y);
            G.equip.ready = G.equip.ready || {};
            G.equip.ready[id] = (G.days || 0) + (EQ.ITEMS[id].cd || 0);
            EQ.close(); // окно снаряжения — перенос виден в мире
            path = null;
            setHeroAxes(0, 0);
            portalBusy = true;
            worldLock = true; // герой стоит, пока портал уносит его
            const FX = globalThis.GAME_FX;
            const burst = (x, y) => {
                if (!FX || !FX.available || !fxLayer || fxLayer.destroyed) return;
                const hh = FX.spawn(fxLayer, "arcane/portal", { x, y: y - 10, size: 120,
                    palette: FX.ramp ? FX.ramp(0x3fb8ff) : undefined });
                if (hh) setTimeout(() => { try { hh.stop(); } catch (e) { /* снят */ } }, 900);
            };
            const hx = COMPONENTS.positionX[heroId], hy = COMPONENTS.positionY[heroId];
            burst(hx, hy);
            if (ctx.sfx) ctx.sfx("aqua");
            setTimeout(() => {
                portalBusy = false;
                worldLock = false;
                if (heroId === null || !G.world.map) return; // сцена ушла
                COMPONENTS.positionX[heroId] = to.x;
                COMPONENTS.positionY[heroId] = to.y;
                G.world.heroPos = { x: to.x, y: to.y };
                // у ворот столицы — 3 с не входить в неё (как выход из города)
                G.world.cityCoolMs = 3000;
                G.world.cityCoolTw = cap.gx + ":" + cap.gy;
                camera.centerOn(to.x, to.y);
                camera.update({ deltaMS: 16.7 });
                updateChunks();
                updatePoiVisibility();
                burst(to.x, to.y);
                floatText(GAME_LOC.t("world.portal.arrive"), to.x, to.y - TS * 2.5, 0x9fd8ff);
                if (ctx.sfx) ctx.sfx("lvlUp");
                if (G.saveRun) G.saveRun();
            }, 650);
            return true;
        }
        // применение вещей пояса из окна снаряжения (только этот мир)
        const equipUse = { why: (id) => portalWhy(id), run: (id) => usePortal(id) };

        // волна флагов башен (W225): бегущая от древка к краю волна —
        // общая с флагами городов (GAME_CITYFX.waveFlag, W226). Только
        // видимые (POI вне экрана скрывает updatePoiVisibility)
        function tickTowerFlags() {
            const t = performance.now() / 1000;
            for (const f of towerFlags)
                if (f.node.visible && !f.node.destroyed) CFX.waveFlag(f, t);
        }

        // кучка золота открытого мира (W199, юзер): спрайт 64×39 (W255,
        // Flow) — ширина 2 клетки footprint 2×1, верх чуть выше клетки; анкер —
        // низ footprint; проходимость клеток не блокирует
        // (плоская добыча), подписи/входа нет — подход героя собирает
        // 1–3 золота (update -> подбор кучек)
        function makeGoldPile(p) {
            const c = new PIXI.Container();
            const sp = new PIXI.Sprite(ctx.goldPileTex);
            sp.anchor.set(0.5, 1);
            c.addChild(sp);
            c.position.set((p.gx + 1) * TS, (p.gy + 1) * TS);
            c.zIndex = (p.gy + 1) * TS; // низ footprint — y-sort общий
            return c;
        }

        // ресурс стихии открытого мира (W200, юзер): спрайт 72×72 — тот же
        // арт res_<стихия>.png, что иконка в HUD, рисуется в ширину клетки
        // 1×1 (масштаб TS/72), анкер — низ клетки; клетку не блокирует
        // (плоская добыча), подписи/входа нет — подход героя собирает
        // 1 ресурс стихии (update -> подбор ресурсов)
        function makeResNode(p) {
            const c = new PIXI.Container();
            const tex = uiTex(`resources/res_${p.elem}.png`);
            const sp = new PIXI.Sprite(tex);
            sp.anchor.set(0.5, 1);
            sp.scale.set(TS / tex.width); // 72px → ширина клетки 32
            c.addChild(sp);
            c.position.set((p.gx + 0.5) * TS, (p.gy + 1) * TS);
            c.zIndex = (p.gy + 1) * TS; // низ клетки — y-sort общий
            return c;
        }

        // ── ВХОД «ПУТЬ ЗВЕЗДЫ» (W233, юзер) ─────────────────────────────
        // Случайная доступная точка суши: помост 5×3 и кольцо вокруг —
        // ровная земля (не дорога/лес/горы/болото/вода, не тело города),
        // над помостом — без леса и гор (лестница уходит в небо), спрайт —
        // не на дороге и не рядом с объектами мира (W265: правило
        // генератора GEN.objFits — до городов, данжей, башен, домов,
        // тайников, кучек и ресурсов ≥ OBJ_GAP свободных клеток),
        // клетка перед помостом достижима от героя. Предпочтение — ещё
        // не открытые туманом места и подальше от героя (ступени
        // GATE_MIN_HERO: 40 → 20 → 0 клеток); выбор — Math.random, точка
        // запоминается в забеге (G.world.starGate)
        function pickStarGate(hx, hy) {
            const map = G.world.map, W = map.w, H = map.h;
            let sx = Math.floor(hx / TS), sy = Math.floor(hy / TS);
            if (!walkable(sx, sy)) {
                const f = freeCellNear(hx, hy);
                sx = Math.floor(f.x / TS); sy = Math.floor(f.y / TS);
            }
            // достижимые клетки от героя
            const reach = new Uint8Array(W * H);
            if (walkable(sx, sy)) {
                const q = [sy * W + sx];
                reach[q[0]] = 1;
                for (let qi = 0; qi < q.length; qi++) {
                    const i = q[qi], x = i % W, y = (i / W) | 0;
                    if (x > 0 && !reach[i - 1] && walkable(x - 1, y)) { reach[i - 1] = 1; q.push(i - 1); }
                    if (x < W - 1 && !reach[i + 1] && walkable(x + 1, y)) { reach[i + 1] = 1; q.push(i + 1); }
                    if (y > 0 && !reach[i - W] && walkable(x, y - 1)) { reach[i - W] = 1; q.push(i - W); }
                    if (y < H - 1 && !reach[i + W] && walkable(x, y + 1)) { reach[i + W] = 1; q.push(i + W); }
                }
            }
            const terAt = (x, y) => map.ter[y * W + x];
            const flat = (x, y) => terAt(x, y) === T.GROUND && walkable(x, y);
            const noTall = (x, y) => terAt(x, y) !== T.FOREST && terAt(x, y) !== T.MOUNTAIN;
            // W257: точки остановки драконов — их крупный спрайт не должен
            // садиться на лестницу (зеркало bossStopOk)
            const stops = (map.bossStops || []).map((p) => [p.gx, p.gy]);
            const cand = [];
            for (let ay = 12; ay < H - 4; ay++) {
                for (let ax = 8; ax < W - 8; ax++) {
                    if (!reach[(ay + 1) * W + ax]) continue; // подход спереди
                    let ok = true;
                    // помост и кольцо вокруг — ровная свободная земля
                    for (let y = ay - GATE_ROWS; y <= ay + 1 && ok; y++)
                        for (let x = ax - GATE_HALF - 1; x <= ax + GATE_HALF + 1; x++)
                            if (!flat(x, y)) { ok = false; break; }
                    // столб лестницы над помостом — без деревьев и гор
                    for (let y = ay - 9; y < ay - GATE_ROWS && ok; y++)
                        for (let x = ax - 2; x <= ax + 2; x++)
                            if (!noTall(x, y)) { ok = false; break; }
                    if (!ok) continue;
                    if (!GEN.objFits(map, "starGate", ax, ay)) continue;
                    if (stops.some(([px, py]) => Math.abs(px - ax) <= GATE_HALF + 4
                        && py >= ay - 11 && py <= ay + 5)) continue;
                    cand.push([ax, ay]);
                }
            }
            if (!cand.length) return null;
            const fogged = (c) => !fogSeen || !fogSeen[c[1] * W + c[0]];
            for (const min of GATE_MIN_HERO) {
                for (const wantFog of [true, false]) {
                    const pool = cand.filter((c) =>
                        Math.hypot(c[0] - sx, c[1] - sy) >= min
                        && (!wantFog || fogged(c)));
                    if (pool.length) {
                        const [gx, gy] = pool[(Math.random() * pool.length) | 0];
                        return { gx, gy };
                    }
                }
            }
            return null;
        }
        // узел входа: спрайт Лестницы звезды, живой свет (GAME_CITYFX.CAVE
        // .star — liven, W227), подпись над звездой; низ спрайта — низ
        // помоста (нижняя кромка ряда gy), y-sort общий с городами
        function makeStarGate(g) {
            const c = new PIXI.Container();
            const sp = new PIXI.Sprite(ctx.starGateTex);
            sp.anchor.set(0.5, 1);
            c.addChild(sp);
            const poi = { kind: "starGate", cave: "star", gx: g.gx, gy: g.gy };
            const before = caveFx.length;
            liven(c, sp, poi, "cave");
            c.addChild(label(GAME_LOC.t("world.starGate.name"), 16, 0xfff1c0,
                -sp.height - 4));
            c.position.set((g.gx + 0.5) * TS, (g.gy + 1) * TS);
            c.zIndex = (g.gy + 1) * TS;
            return { node: c, poi, fx: caveFx.length > before ? caveFx[caveFx.length - 1] : null };
        }
        // квест q8 открыт — поставить вход (раз за забег) и показать его
        function ensureStarGate(hx, hy) {
            const Q = globalThis.GAME_QUESTS;
            if (!objLayer || starGate || !Q || !Q.starPathOpen(G)) return false;
            if (!G.world.starGate) {
                const g = pickStarGate(hx, hy);
                if (!g) return false;
                G.world.starGate = g;
                // вход в уже открытом месте — показать его целиком (туман)
                if (fogSeen && revealPoiFootprints()) {
                    G.world.fog = fogEncode();
                    if (fogMini && fogMini.dirty) {
                        fogMini.tex.source.update();
                        fogMini.dirty = false;
                    }
                    if (uiHud) drawFog(); // вход открылся посреди сцены
                }
                if (G.saveRun) G.saveRun();
            }
            starGate = makeStarGate(G.world.starGate);
            objLayer.addChild(starGate.node);
            if (poiNodes) poiNodes.push({ node: starGate.node, poi: starGate.poi,
                x: starGate.node.x, y: starGate.node.y });
            return true;
        }

        // отряд-страж (просил юзер): полноценный персонаж мира —
        // спрайтшит существ СВОЕЙ стихии, те же анимации ходьбы и
        // развороты, что у героя (контроллер characters). Спрайт в
        // общий y-sort слой (zIndex по позиции ставит контроллер),
        // под ним — тень, как у героя
        // W193: отряды и охранники ходят ЛИСТАМИ СУЩЕСТВ своей стихии
        // (creatureSheets), не листом героя: с W191 листы героев юзера
        // разъехались с листами существ (elf_elc/mage_o/gnome_ex) — и дикие
        // монстры стали листами игрока (баг юзера). Мультицветы: «Белая
        // пуща» (groHon) ходит рыцарем — «они же рыцари даже по названию»
        // (просил юзер), «Некро-раскопки» (timDec) — некромантом necr_256
        // (просил юзер W86), «Рыжий лес» (strGro) — гоблином-разбойником;
        // прочее — гоблин, как прежде
        const SQUAD_SHEET = { strength: "goblin", growth: "elf",
            wisdom: "wisdom", decay: "necr", honor: "knight", time: "gnome",
            groHon: "knight", timDec: "necr" };
        function makeSquadNode(s) {
            const sheet = ctx.creatureSheets[SQUAD_SHEET[s.elem]]
                || ctx.creatureSheets.goblin;
            const sprite = new PIXI.AnimatedSprite(sheet.animations.walk_front, false);
            sprite.anchor.set(0.5, 1);
            sprite.scale.set(0.375); // как герой (96×96)
            const shadow = new PIXI.Graphics(); // эллипс ставит placeShadow
            return { sprite, shadow, sheet };
        }
        // W371 (юзер): название врага над спрайтом (как имена городов и
        // арок) — текст из локали по энкаунтеру. Живёт в общем y-sort
        // слое под туманом войны (zIndex чуть выше спрайта), позицию
        // ведёт update (у боссов в полёте она пишется мимо контроллера);
        // мировые боссы — крупнее и золотом
        function addSquadLabel(s) {
            const t = GAME_LOC.t("enc." + s.enc + ".title");
            if (!t) return;
            const boss = s.kind === "boss";
            const l = label(t, boss ? 18 : 14, boss ? 0xf0c96a : 0xffe9b0, 0);
            s.label = l;
            if (objLayer) objLayer.addChild(l);
            syncSquadLabel(s);
        }
        function syncSquadLabel(s) {
            if (!s.label || !s.sprite) return;
            const x = s.id !== null ? COMPONENTS.positionX[s.id] : s.st.x;
            const y = s.id !== null ? COMPONENTS.positionY[s.id] : s.st.y;
            s.label.position.set(x, y - s.sprite.height - 4);
            s.label.zIndex = y + 0.5;
        }
        // W223 (юзер): тень персонажа мира — по пикселям его кадра
        // (GAME_SHADOWS, shadows.js): ширина фигуры и линия ног своего
        // листа, разворот — свой ряд (конь вбок — длинная тень). x, y —
        // точка ног (позиция сущности), y-sort — сразу под спрайтом
        const SHADOW_STYLE = { color: 0x0e140c, alpha: 0.45 };
        function placeShadow(g, sprite, x, y) {
            globalThis.GAME_SHADOWS.place(g, sprite, x, y, SHADOW_STYLE);
            g.zIndex = y - 0.5;
        }

        // W86 (тесты): каким листом реально рисуется отряд
        // («Некро-раскопки» — necr, «Белая пуща» — knight; W193: дикие —
        // ключи creatureSheets: growth→elf, time→gnome, …);
        // сравнение первой текстуры walk-анимации — имена листов не нужны.
        // W145: мировые боссы ходят СВОИМИ листами из creatureSheets
        // (dragonA/dragonM) — сканируем heroSheets (некр/паучий наездник —
        // алиасы героя) и creatureSheets
        const sheetNameOf = (ref) => {
            if (!ref || !ref.animations || !ref.animations.walk_front) return null;
            for (const [k, sh] of Object.entries(ctx.heroSheets)) {
                if (!sh.animations || !sh.animations.walk_front) continue;
                if (sh.animations.walk_front[0] === ref.animations.walk_front[0])
                    return k;
            }
            for (const [k, sh] of Object.entries(ctx.creatureSheets || {})) {
                if (!sh.animations || !sh.animations.walk_front) continue;
                if (sh.animations.walk_front[0] === ref.animations.walk_front[0])
                    return k;
            }
            return null;
        };

        // бой с отрядом: как касание врага в подземелье (arenaScene читает
        // G.activeEnemy), только флаг wander — трофей и реванш вернут в мир,
        // а победа снимет отряд с карты (ключ s.key). Тип врага — энкаунтер
        // отряда: архетип 1-го этажа данжа у охраны, охранник моста у мостов
        function fightSquad(s) {
            const D = globalThis.GAME_DATA;
            // бой с колодой меньше минимума открытого мира (12) запрещён:
            // запираем в редакторе колоды (данжи требуют свои 16+, просил
            // юзер — мир фармится отрядами со стартовыми 12)
            const need = D.deckMinFor(1);
            if (G.deck.length < need) {
                floatText(GAME_LOC.t("dungeon.deckLow", { min: need }),
                    COMPONENTS.positionX[heroId], COMPONENTS.positionY[heroId],
                    0xff9a6e);
                G.uiReturn = "world";
                scenes.go("deck");
                return;
            }
            G.world.heroPos = {
                x: COMPONENTS.positionX[heroId],
                y: COMPONENTS.positionY[heroId],
            };
            G.worldFrom = true; // трофей/поражение ведут в открытый мир
            // дикий враг играет СВОЕЙ колодой — сгенерённой при спавне
            // (17 Обычных стихии + Редкие за победы над одноимёнными);
            // охранники мостов — ядро спека + 6 Обычных (тоже из спавна);
            // усиление вида — hpBonus к базе (просил юзер W29/W151)
            const deck = s.st.deck
                ? [...s.st.deck] : D.enemyDeck(s.enc, 1);
            G.activeEnemy = { x: s.st.x, y: s.st.y, enc: s.enc,
                deck, alive: true, boss: false,
                wander: s.key, wild: s.kind === "wild",
                worldBoss: s.kind === "boss", // W136: мировой босс
                hpBonus: s.kind === "wild" ? (s.st.hpBonus || 0) : 0 };
            if (ctx.sfx) ctx.sfx("rocket"); // начало боя (W34, юзер)
            // W150 (юзер): фон экрана награды — затенённый кадр игры
            // (открытого мира) на момент старта боя, а не спрайт из меню
            if (G.__rewardShot) G.__rewardShot.destroy(true);
            G.__rewardShot = globalThis.GAME_UI.sceneShot(ctx);
            scenes.go("arena");
        }

        // ── Диалог с мировым драконом (W229, юзер) ───────────────────────
        // Касание Акралона/Матузорга больше не начинает бой само: сначала
        // реплика «Путник! Готов ли ты…» и кнопки «В бой!» / «Отказаться».
        // Отказ — дракон улетает за ближайший край карты; прилетит в свой
        // следующий цикл (bossKilled не ставится). «В бой!» — обычный бой
        // мирового босса через fightSquad.
        function dragonTalk(s) {
            const Q = globalThis.GAME_QUESTS;
            if (!Q || !Q.dragonTalk) { fightSquad(s); return; }
            // W396: Шестиглавый говорит шестью головами; «Отступить» — он
            // остаётся, но не гонится, пока герой не отойдёт далеко (calm),
            // а новый разговор — когда герой отступит и вернётся (touch)
            if (s.enc === SIX.ENC) {
                Q.sixTalk(ctx, () => { fightSquad(s); }, () => {
                    s.touch = true;
                    s.st.calm = true;
                    s.aggro = false;
                    G.world.battleCool = performance.now() + 1500;
                    if (G.saveRun) G.saveRun();
                });
                return;
            }
            Q.dragonTalk(ctx, s.enc,
                () => { fightSquad(s); },
                () => { dragonRefuse(s); });
        }
        function dragonLeave(s) {
            if (!s || !s.st) return;
            const x = s.id !== null ? COMPONENTS.positionX[s.id] : s.st.x;
            const y = s.id !== null ? COMPONENTS.positionY[s.id] : s.st.y;
            const e = bossExitPoint(x, y);
            s.aggro = false;
            s.st.peaceful = true;
            s.st.phase = "leave";
            s.st.tx = e.x;
            s.st.ty = e.y;
            G.world.battleCool = performance.now() + 1500;
        }
        function dragonRefuse(s) {
            dragonLeave(s);
            if (G.saveRun) G.saveRun();
        }
        // Прощание после победы: после экрана трофея дракон благодарит,
        // затем улетает за край и больше не появляется (bossKilled).
        // Ждёт, пока закроются другие модальные окна (награда Глома).
        function maybeDragonFarewell() {
            const enc = G.world.bossFarewell;
            if (!enc || ctx.questModal || worldLock) return;
            const Q = globalThis.GAME_QUESTS;
            if (!Q || !Q.dragonFarewell) return;
            // именно живой st этого босса (в мире бывает только один на enc;
            // сравнение по ссылке защищает от старого отряда-хвоста)
            const st = G.world.wander && G.world.wander["boss:" + enc];
            const s = squads.find((q) => q.kind === "boss" && q.enc === enc
                && (!st || q.st === st));
            Q.dragonFarewell(ctx, enc, () => {
                G.world.bossFarewell = null;
                if (s) dragonLeave(s);
                else if (st) st.alive = false;
                if (G.saveRun) G.saveRun();
            });
        }

        // ── МИРОВЫЕ БОССЫ (W136, спека юзера) ─────────────────────────────
        // Появляются каждые 10 игровых дней (начиная с 10-го) ПО ОЧЕРЕДИ
        // (W209, юзер): 10-й — Акралон, 20-й — Матузорг, 30-й — снова
        // Акралон… (bossOfDay); черёд убитого — день без босса. Вылетают
        // из случайной точки края карты, летят к ближайшей свободной из 12
        // точек (map.bossStops), сидят 5 дней, улетают за ближайший край.
        // Реагируют на игрока и преследуют, как бродячие монстры (сидя на
        // точке — тот же поводок/погоня, что у отрядов). Побеждённый —
        // больше не появляется (world.bossKilled); награда — фиксированная
        // карта ENCOUNTERS.<enc>.reward (G.rewardFixed). Полёт — прямой
        // записью позиции мимо коллизий контроллера (летит над водой/горами)
        function bossPickStop(gx, gy) {
            let best = null, bd = Infinity;
            for (const p of G.world.map.bossStops || []) {
                if (!bossStopOk(p)) continue; // W257
                let busy = false;
                for (const k of Object.keys(G.world.wander)) {
                    if (String(k).indexOf("boss:") !== 0) continue;
                    const o = G.world.wander[k];
                    if (!o || !o.alive || !o.stop) continue;
                    if (o.stop.gx === p.gx && o.stop.gy === p.gy) { busy = true; break; }
                }
                if (busy) continue;
                const dd = Math.hypot(p.gx - gx, p.gy - gy);
                if (dd < bd) { bd = dd; best = p; }
            }
            return best;
        }
        function bossExitPoint(x, y) {
            const W = G.world.map.w * TS, H = G.world.map.h * TS;
            const dl = x, dr = W - x, dt = y, db = H - y;
            const m = Math.min(dl, dr, dt, db);
            if (m === dt) return { x, y: -TS * 2 };
            if (m === db) return { x, y: H + TS * 2 };
            if (m === dl) return { x: -TS * 2, y };
            return { x: W + TS * 2, y };
        }
        // лист — СВОЙ у мировых боссов (арт юзера, W145: Акралон —
        // dragonA, Матузорг — dragonM); боссу без своего листа — по
        // ПЕРВОЙ стихии героя (Акралон — эльф/Рост, Матузорг — гоблин/Сила)
        const BOSS_SHEETS = { akralon: "dragonA", matuzorg: "dragonM",
            sixHead: "sixHead" };
        const bossScale = (enc) => (enc === SIX.ENC ? SIX.SCALE : BOSS_SCALE);
        function bossSheet(enc) {
            const hd = globalThis.GAME_DATA.HEROES[
                globalThis.GAME_DATA.ENCOUNTERS[enc].hero];
            return (BOSS_SHEETS[enc] && ctx.creatureSheets[BOSS_SHEETS[enc]])
                || ctx.creatureSheets[SQUAD_SHEET[hd && hd.elems[0]]]
                || ctx.creatureSheets.elf;
        }
        // случайная клетка края карты — откуда босс вылетит из-за края
        function bossEdgeCell() {
            const W = G.world.map.w, H = G.world.map.h;
            const side = (Math.random() * 4) | 0;
            if (side === 0) return { gx: (Math.random() * W) | 0, gy: 0 };
            if (side === 1) return { gx: W - 1, gy: (Math.random() * H) | 0 };
            if (side === 2) return { gx: (Math.random() * W) | 0, gy: H - 1 };
            return { gx: 0, gy: (Math.random() * H) | 0 };
        }
        function spawnBossSquad(st, key) {
            // лист босса (bossSheet), КРУПНЕЕ обычных отрядов и с багровым
            // свечением охотника
            const sheet = bossSheet(st.enc);
            const sprite = new PIXI.AnimatedSprite(sheet.animations.walk_front, false);
            const k = bossScale(st.enc);
            sprite.anchor.set(0.5, 1);
            sprite.scale.set(k);
            const shadow = new PIXI.Graphics(); // эллипс ставит placeShadow
            const glow = new PIXI.Sprite(sprite.texture);
            glow.anchor.set(0.5, 1);
            glow.scale.set(k * (st.enc === SIX.ENC ? 1.14 : 1.24));
            glow.tint = 0xff4a30;
            glow.blendMode = "add";
            glow.alpha = 0.45;
            glow.eventMode = "none";
            const s = { kind: "boss", key, enc: st.enc, st,
                d: { route: [[st.stop.gx, st.stop.gy]] },
                wp: 0, path: null, aggro: false, repath: 0, id: null,
                elem: globalThis.GAME_DATA.ENCOUNTERS[st.enc].elem, glow };
            s.sprite = sprite;
            s.shadow = shadow;
            s.sheetRef = sheet; // W86: ключ листа для тестов
            sprite.position.set(st.x, st.y);
            sprite.zIndex = st.y;
            placeShadow(shadow, sprite, st.x, st.y);
            glow.position.set(st.x, st.y);
            glow.zIndex = st.y - 0.4;
            objLayer.addChild(glow);
            objLayer.addChild(shadow);
            objLayer.addChild(sprite);
            s.id = characters.spawn({
                x: st.x, y: st.y, sprite,
                anims: sheet.animations,
                speed: BOSS_SPEED, fps: sheet.fps,
                halfW: 9, halfH: 7,
            });
            ECS.addComponent(world, s.id, "ctrlVI", 0);
            ECS.addComponent(world, s.id, "ctrlVJ", 0);
            addSquadLabel(s);
            squads.push(s);
        }
        // W257 (юзер: дракон летал всегда «анфас»): в полёте позиция
        // пишется напрямую, оси контроллера нулевые — контроллер считал
        // дракона стоящим и морозил стоп-кадр строки взгляда. Строку листа
        // и кадры дракона ведёт мир: ctrlLock снимает с него выбор строки
        // (движение по осям на земле остаётся), взгляд — доминирующая ось
        // направления с гистерезисом (по диагонали ряд не дёргается); лист
        // летуна — машет крыльями и в покое (стоп-кадра нет)
        const BOSS_ROW = { up: "walk_back", down: "walk_front",
            left: "walk_left", right: "walk_right" };
        function bossFace(s, dx, dy) {
            const ax = Math.abs(dx), ay = Math.abs(dy);
            if (ax + ay < 1e-6) return s.face || "down";
            let horiz = ax >= ay;
            if (s.face) {
                const was = s.face === "left" || s.face === "right";
                if (was !== horiz && (horiz ? ax < ay * 1.3 : ay < ax * 1.3))
                    horiz = was;
            }
            return horiz ? (dx > 0 ? "right" : "left") : (dy > 0 ? "down" : "up");
        }
        function bossAnim(s, face) {
            if (s.id === null) return;
            COMPONENTS.ctrlLock[s.id] = 1;
            const fr = s.sheetRef.animations[BOSS_ROW[face]];
            if (!fr) return;
            const sp = s.sprite;
            if (s.face === face && sp.textures === fr && sp.playing) return;
            const k = sp.currentFrame || 0; // фаза взмаха — через поворот
            s.face = face;
            sp.textures = fr;
            sp.loop = true;
            sp.gotoAndPlay(k % fr.length);
        }
        // W257 (юзер: дракон сел в спрайт города — к нему не подойти и он
        // не гонится): точки остановки доводит генератор (worldGen 8i); здесь
        // — страховка от того, что встало позже: клетка проходима и не под
        // Лестницей звезды (спрайт 5×9 клеток над помостом)
        function bossStopOk(p) {
            if (!walkable(p.gx, p.gy)) return false;
            const g = G.world.starGate;
            return !g || Math.abs(p.gx - g.gx) > GATE_HALF + 4
                || p.gy < g.gy - 11 || p.gy > g.gy + 5;
        }
        // точка края (прилетает из-за края карты) — та, к которой за
        // OMEN_SEC до спавна пролетела его тень (W208); тени не было —
        // новая случайная
        function bossEdge(enc) {
            const om = G.world.bossOmen;
            const pre = om && om.day === (G.days || 0) ? om.at[enc] : null;
            if (pre) delete om.at[enc];
            return pre || bossEdgeCell();
        }
        function spawnBoss(enc) {
            if (enc === SIX.ENC) { spawnSix(); return; }
            const D = globalThis.GAME_DATA;
            const { gx, gy } = bossEdge(enc);
            const stop = bossPickStop(gx, gy);
            if (!stop) return; // все 12 точек заняты (пока босс один — не бывает)
            const st = {
                alive: true,
                x: (gx + 0.5) * TS, y: (gy + 0.5) * TS,
                enc, deck: [...(D.ENCOUNTERS[enc].core)],
                phase: "fly",
                stop: { gx: stop.gx, gy: stop.gy },
                tx: (stop.gx + 0.5) * TS, ty: (stop.gy + 0.5) * TS,
                leaveDay: null,
            };
            G.world.wander["boss:" + enc] = st;
            spawnBossSquad(st, "boss:" + enc);
            // W201 (юзер): всплывающих объявлений о боссах больше нет —
            // игрок не должен знать об их поведении (было: bossSpawn + alert)
        }
        function bossDayTick() {
            const D = globalThis.GAME_DATA;
            if (!D.WORLD_BOSSES || !G.world.map.bossStops) return;
            // просидевший 5 дней — улетает за ближайший край
            for (const s of squads) {
                if (s.kind !== "boss" || s.gone) continue;
                if (s.st.phase === "sit" && (G.days || 0) >= s.st.leaveDay) {
                    s.st.phase = "leave";
                    s.aggro = false;
                    const e = bossExitPoint(s.st.x, s.st.y);
                    s.st.tx = e.x; s.st.ty = e.y;
                }
            }
            // новый цикл: каждые 10 игровых дней, начиная с 10-го, —
            // один дракон, по очереди (W209)
            const day = G.days || 0;
            if (!bossDayIs(day)) return;
            const enc = bossOfDay(day);
            if (bossDue(enc)) spawnBoss(enc);
        }
        function bossDayIs(day) { return day >= 10 && day % 10 === 0; }
        // чей черёд в день цикла (W209): по кругу WORLD_BOSSES. W396: идёт
        // квест на Шестиглавого — каждый цикл его (драконов в мире уже нет)
        function bossOfDay(day) {
            if (SIX.active(G)) return SIX.ENC;
            const B = globalThis.GAME_DATA.WORLD_BOSSES;
            return B[(day / 10 - 1) % B.length];
        }
        // босс выйдет в этом цикле: не убит навсегда и сейчас не в мире
        function bossDue(enc) {
            if (G.world.bossKilled && G.world.bossKilled[enc]) return false;
            const cur = G.world.wander["boss:" + enc];
            return !(cur && cur.alive);
        }

        // ── НАЛЁТ ШЕСТИГЛАВОГО (W396, юзер; правила — sixHead.js) ─────────
        // fly → (над городом) burn → fly (к месту отдыха у ворот) → sit →
        // leave. Полёт, погоня за героем и уход за край — общие с драконами
        function spawnSix() {
            const { gx, gy } = bossEdge(SIX.ENC), poi = SIX.pickCity(G);
            if (!poi) return; // целых городов нет
            const st = {
                alive: true, x: (gx + 0.5) * TS, y: (gy + 0.5) * TS,
                enc: SIX.ENC, deck: [...globalThis.GAME_DATA.ENCOUNTERS[SIX.ENC].core],
                phase: "fly", leaveDay: null,
                born: G.days || 0,      // день вылета (срок ухода — STAY_MAX)
                raid: SIX.PER_RAID,     // сколько городов ещё сжечь за налёт
            };
            sixAim(st, poi);
            G.world.wander[SIX.KEY] = st;
            spawnBossSquad(st, SIX.KEY);
        }
        // цель налёта: город, сторона (откуда подлетел; у края карты —
        // другая), точка над его боком и клетка отдыха у ворот
        function sixAim(st, poi) {
            const cx = (poi.gx + 0.5) * TS, W = G.world.map.w * TS;
            let side = st.x < cx ? -1 : 1;
            if (cx + side * SIX_SIDE < TS * 3 || cx + side * SIX_SIDE > W - TS * 3)
                side = -side;
            st.city = SIX.keyOf(poi);
            st.side = side;
            st.stop = sixRest(poi, side);
            st.tx = cx + side * SIX_SIDE;
            st.ty = poi.gy * TS; // на клетку выше низа города — он в воздухе
        }
        // где он сядет: клетка сбоку от ворот, до которой от них можно дойти
        // (заливка в окне ±9 клеток) — к нему должно быть откуда подойти
        function sixRest(poi, side) {
            const c = px(poi), from = freeCellNear(c.x, c.y), R = 9;
            const sx = Math.floor(from.x / TS), sy = Math.floor(from.y / TS);
            const seen = new Set([sx + ":" + sy]), q = [[sx, sy]];
            let best = q[0], bs = Infinity;
            for (let i = 0; i < q.length; i++) {
                const [x, y] = q[i];
                const d = Math.hypot(x - poi.gx - side * 4, (y - poi.gy - 3) * 1.4);
                if (d < bs) { bs = d; best = q[i]; }
                for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
                    const nx = x + dx, ny = y + dy, k = nx + ":" + ny;
                    if (Math.abs(nx - sx) > R || Math.abs(ny - sy) > R
                        || seen.has(k) || !walkable(nx, ny)) continue;
                    seen.add(k);
                    q.push([nx, ny]);
                }
            }
            return { gx: best[0], gy: best[1] };
        }
        // в полёте и над горящим городом он выше гор и крон (skyLayer, под
        // туманом войны), на отдыхе — в общем y-sort с миром
        function sixLift(s) {
            const to = s.st.phase === "sit" ? objLayer : skyLayer;
            if (s.sprite.parent !== to)
                to.addChild(s.shadow, s.glow, s.sprite, s.label);
        }
        // долетел до города: с этого мига город потерян — пожар, весть игроку
        function sixArrive(s) {
            const poi = SIX.cityOf(G, s.st.city);
            if (!poi || !SIX.burn(G, poi)) { sixNext(s); return; }
            s.st.phase = "burn";
            lightCity(poi);
            // камера стоит на герое: город выше него и на экране — лента внизу
            const dx = (poi.gx + 0.5) * TS - COMPONENTS.positionX[heroId];
            const dy = (poi.gy - 2) * TS - COMPONENTS.positionY[heroId];
            SIX.tellBurn(ctx, uiHud, poi, Math.abs(dx) < 1000 && dy < 60 && dy > -640);
            if (ctx.sfx) ctx.sfx("alert");
            if (uiHud.userData.mini) setMiniMode(miniMode); // точка города гаснет
            if (G.saveRun) G.saveRun();
        }
        // отплевался: к следующему городу налёта (PER_RAID) или на отдых
        function sixNext(s) {
            const st = s.st;
            st.raid = Math.max(0, (st.raid || 1) - 1);
            st.phase = "fly";
            const poi = st.raid > 0 ? SIX.pickCity(G) : null;
            if (poi) sixAim(st, poi);
            else {
                st.city = null;
                st.tx = (st.stop.gx + 0.5) * TS;
                st.ty = (st.stop.gy + 0.5) * TS;
            }
            s.d.route = [[st.stop.gx, st.stop.gy]]; // поводок погони — от стоянки
        }
        // висит сбоку от города, мордами к нему: пасти раскрыты, пока льётся
        // пламя (кадр BREATH_FRAME его ряда), чуть покачивается
        function sixBurnTick(s) {
            const st = s.st, f = SIX.stateOf(G).fire;
            s.aggro = s.hunt = false;
            if (!f || f.key !== st.city || f.t > SIX.BREATH_SEC + 0.5) {
                if (sixBreath) { sixBreath.destroy(); sixBreath = null; }
                sixNext(s);
                return;
            }
            const row = st.side < 0 ? "right" : "left";
            const y = st.ty + 3 * Math.sin(f.t * 5);
            bossAnim(s, row);
            if (f.t < SIX.BREATH_SEC) {
                s.sprite.gotoAndStop(SIX.BREATH_FRAME);
                if (!sixBreath && skyLayer) {
                    const poi = SIX.cityOf(G, f.key), k = SIX.SCALE;
                    const half = poi.kind === "capital" ? 88 : 70; // полвысоты города
                    sixBreath = SIX.breathFx(skyLayer, {
                        mouths: SIX.MOUTHS[row].map((m) => ({ ...m,
                            x: st.tx + (m.x - 128) * k, y: st.ty + (m.y - 256) * k })),
                        aim: { x: (poi.gx + 0.5) * TS + st.side * 34,
                            y: (poi.gy + 1) * TS - half - 10, rx: 92, ry: half * 0.8 },
                    });
                }
                if (sixBreath) sixBreath.step(f.t);
            }
            COMPONENTS.positionX[s.id] = st.tx;
            COMPONENTS.positionY[s.id] = y;
            COMPONENTS.ctrlVI[s.id] = COMPONENTS.ctrlVJ[s.id] = 0;
        }
        // город загорелся (или герой вернулся в мир, когда он уже горит)
        function lightCity(poi) {
            const pn = poiNodes && poiNodes.find((q) => q.poi === poi);
            if (!pn) return;
            const u = pn.node.userData;
            burning = { poi, fx: SIX.burnFx(pn.node, { sp: u.sp, label: u.label,
                ruin: ctx.cityTex[poi.elem][poi.kind === "capital" ? "capBurnt" : "townBurnt"],
                seed: poi.gx * 31 + poi.gy }) };
        }
        // кадр пожара; догорел — на месте города пепелище. Последний город
        // мира — игрок проиграл
        function tickFire(dt) {
            const six = SIX.stateOf(G), f = six && six.fire;
            if (!f) return;
            const poi = SIX.cityOf(G, f.key);
            if (poi && (!burning || burning.poi !== poi)) lightCity(poi);
            f.t += dt;
            if (poi && f.t < SIX.BURN_SEC) {
                burning.fx.step(f.t);
                return;
            }
            six.fire = null;
            burning = null;
            if (poi) ruinCity(poi);
            if (SIX.active(G) && !SIX.intact(G).length) six.lost = true;
            if (G.saveRun) G.saveRun();
        }
        // узел города пересобирается: спрайт пепелища, дым, подпись
        function ruinCity(poi) {
            const pn = poiNodes && poiNodes.find((q) => q.poi === poi);
            if (!pn) return;
            const old = pn.node;
            cityFx = cityFx.filter((r) => r.node !== old);
            pn.node = poi.kind === "capital" ? makeCapital(poi) : makeTown(poi);
            pn.node.visible = old.visible;
            objLayer.addChild(pn.node);
            old.destroy({ children: true });
        }
        // концовка после победы (трофей уже взят) и поражение, когда сгорел
        // последний город: забег снимается, игрок — в меню (как проигрыш в
        // бою без карт, arenaFlow). Сбрасывает забег exit() — после своего
        // сохранения
        function maybeSixWindow() {
            const six = SIX.stateOf(G);
            if (!six || ctx.questModal || worldLock) return;
            if (six.ending) ENDING.start(ctx, () => { // W397: «Шесть драконят»
                six.ending = false;
                if (G.saveRun) G.saveRun();
            });
            else if (six.lost) SIX.showLoss(ctx, () => {
                runLost = true;
                scenes.go("menu");
            });
        }

        // ── ТЕНЬ ДРАКОНА (W208, юзер) ───────────────────────────────────
        // За OMEN_SEC до появления мирового босса из-за края карты через
        // экран игрока по земле проносится его тень — в сторону точки
        // появления. Точка края разыгрывается заранее и ждёт спавна в
        // G.world.bossOmen ({ day, at: { enc: {gx, gy} } }). Тень — кадры
        // листа босса «спиной» (крылья раскрыты — силуэт сверху): чёрные,
        // размытые, полупрозрачные; слой skyLayer — над объектами мира
        // (тень ложится и на деревья, и на героя), под туманом войны
        function bossOmenTick() {
            const D = globalThis.GAME_DATA;
            if (!D.WORLD_BOSSES || !G.world.map.bossStops) return;
            const day = (G.days || 0) + 1; // наступит через OMEN_SEC
            if (!bossDayIs(day)) return;
            const enc = bossOfDay(day), at = {};
            if (bossDue(enc)) {
                at[enc] = bossEdgeCell();
                launchBossShadow(enc, at[enc]);
            }
            G.world.bossOmen = { day, at };
        }
        function launchBossShadow(enc, cell) {
            if (!skyLayer) return;
            if (!omenBlur) omenBlur = new PIXI.BlurFilter({ strength: OMEN_BLUR, quality: 2 });
            const frames = bossSheet(enc).animations.walk_back;
            const spr = new PIXI.Sprite(frames[0]);
            spr.anchor.set(0.5);
            spr.tint = 0x000000;
            spr.alpha = 0;
            spr.eventMode = "none";
            spr.filters = [omenBlur];
            skyLayer.addChild(spr);
            // путь — прямая через центр экрана (со случайным боковым
            // сдвигом — не всегда точно над героем), направленная ровно на
            // точку появления; концы — за краями экрана
            const [x0, y0, x1, y1] = visibleRect();
            const tx = (cell.gx + 0.5) * TS, ty = (cell.gy + 0.5) * TS;
            let cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
            let ux = tx - cx, uy = ty - cy;
            const ul = Math.hypot(ux, uy) || 1;
            const off = (Math.random() * 2 - 1) * Math.min(x1 - x0, y1 - y0) * 0.18;
            cx -= uy / ul * off;
            cy += ux / ul * off;
            ux = tx - cx; uy = ty - cy;
            const vl = Math.hypot(ux, uy) || 1;
            ux /= vl; uy /= vl;
            // W396: тень Шестиглавого крупнее драконьей
            const scale = OMEN_SCALE * (enc === SIX.ENC ? SIX.OMEN_K : 1);
            const reach = Math.hypot(x1 - x0, y1 - y0) / 2 + 128 * scale;
            spr.rotation = Math.atan2(ux, -uy); // голова кадра «спиной» — вверх
            spr.scale.set(scale);
            spr.position.set(cx - ux * reach, cy - uy * reach);
            bossShadows.push({ enc, spr, frames, t: 0, scale,
                ax: cx - ux * reach, ay: cy - uy * reach,
                bx: cx + ux * reach, by: cy + uy * reach, tx, ty });
        }
        function updateBossShadows(dt) {
            for (let i = bossShadows.length - 1; i >= 0; i--) {
                const b = bossShadows[i];
                b.t += dt;
                const k = b.t / OMEN_FLY;
                if (k >= 1) {
                    b.spr.removeFromParent();
                    b.spr.destroy();
                    bossShadows.splice(i, 1);
                    continue;
                }
                const s = b.spr;
                s.position.set(b.ax + (b.bx - b.ax) * k, b.ay + (b.by - b.ay) * k);
                s.texture = b.frames[Math.floor(b.t * OMEN_FPS) % b.frames.length];
                // взмахи: размах крыльев «дышит» поперёк полёта
                const flap = 0.5 + 0.5 * Math.sin(b.t * Math.PI * 2 * 1.3);
                s.scale.set(b.scale * (1 - 0.1 * flap), b.scale);
                // концы пути за краем экрана; растворение — на всякий случай
                s.alpha = OMEN_ALPHA * Math.min(1, k / 0.12, (1 - k) / 0.12);
            }
        }
        function floatText(text, x, y, fill) {
            const t = new PIXI.Text({
                text, style: { fontFamily: "Kereru", fontSize: 22, fill,
                    stroke: { color: 0x1c1207, width: 5 } },
            });
            t.anchor.set(0.5);
            t.position.set(x, y - 40);
            fxLayer.addChild(t); // передний план (просил юзер волна 15)
            floaties.push({ node: t, t: 0 });
        }

        // ── ЛУЧЕВОЙ КОМПАС (W233, юзер) ─────────────────────────────────
        // Клик по иконке в мире: COMPASS_SEC секунд у героя горит луч к
        // входу «Путь звезды» (поверх тумана — указывает и в неоткрытое),
        // потом компас тратится. W423 (поправка юзера): пока боссы-драконы не
        // побеждены и находятся в открытом мире, луч указывает на текущего
        // дракона на карте. Пока ни дракона, ни входа нет — компас молчит и
        // не тратится; повторный клик во время луча — тоже нет
        function liveBoss() { // боссы-драконы в открытом мире — цель луча компаса
            const out = [];
            for (const s of squads) {
                if (s.kind === "boss" && s.enc !== SIX.ENC && !s.gone
                    && s.st && s.st.alive) out.push(s);
            }
            return out;
        }
        function compassTarget() { // { x, y } — куда светит луч
            const list = liveBoss();
            if (list.length) {
                const hx = COMPONENTS.positionX[heroId], hy = COMPONENTS.positionY[heroId];
                let best = null, bd = Infinity;
                for (const b of list) {
                    const bx = b.id !== null ? COMPONENTS.positionX[b.id] : b.st.x;
                    const by = b.id !== null ? COMPONENTS.positionY[b.id] : b.st.y;
                    const d = Math.hypot(bx - hx, by - hy);
                    if (d < bd) { bd = d; best = { x: bx, y: by }; }
                }
                return best;
            }
            const g = G.world.starGate;
            return g ? { x: (g.gx + 0.5) * TS, y: (g.gy - 0.5) * TS } : null;
        }
        function useCompass() {
            if (heroId === null || !(G.compass > 0) || worldLock) return false;
            const hx = COMPONENTS.positionX[heroId], hy = COMPONENTS.positionY[heroId];
            if (compassFx) {
                floatText(GAME_LOC.t("world.compass.busy"), hx, hy, 0xcfe0ea);
                return false;
            }
            if (!compassTarget()) {
                floatText(GAME_LOC.t("world.compass.idle"), hx, hy, 0xcfe0ea);
                return false;
            }
            compassFx = { t: 0, node: makeCompassRay() };
            fxLayer.addChild(compassFx.node);
            tickCompass(0); // первый кадр — уже в нужную сторону
            if (ctx.sfx) ctx.sfx("chpoc");
            return true;
        }
        // W248: стрелка-указатель — спрайт ui/<tex> (остриё вправо), длина
        // len мировых px (прежний треугольник 32×26 в масштабе 1.3 ≈ 42);
        // точка поворота — чуть позади середины, как у треугольника
        function makeArrow(tex, len = 42) {
            const a = new PIXI.Sprite(uiTex(tex));
            a.anchor.set(0.42, 0.5);
            a.scale.set(len / a.texture.width);
            return a;
        }
        // луч: мягкий широкий шлейф + яркая сердцевина (add), искры бегут
        // по лучу от героя, золотой наконечник — в стиле стрелок заданий
        function makeCompassRay() {
            const c = new PIXI.Container();
            c.eventMode = "none";
            c.label = "compassRay";
            const beam = new PIXI.Graphics();
            beam.poly([22, -11, 250, -3, 250, 3, 22, 11]);
            beam.fill({ color: 0xffd76a, alpha: 0.2 });
            beam.poly([22, -4, 250, -1, 250, 1, 22, 4]);
            beam.fill({ color: 0xfff6d6, alpha: 0.65 });
            beam.blendMode = "add";
            c.addChild(beam);
            const sparks = [];
            for (let i = 0; i < 5; i++) {
                const s = new PIXI.Graphics();
                s.circle(0, 0, 2.4);
                s.fill({ color: 0xffffff });
                s.blendMode = "add";
                c.addChild(s);
                sparks.push(s);
            }
            const head = makeArrow("arrow_star.png", 32); // W248: спрайт
            head.userData = { k: head.scale.x }; // база: пульс — множитель
            head.position.set(84, 0);
            c.addChild(head);
            c.userData = { beam, sparks, head };
            return c;
        }
        // кадр луча: у героя, к цели (дракон или помост входа); появление
        // 0.3 с, угасание в последние 0.5 с; по истечении — компас потрачен
        function tickCompass(dt) {
            if (!compassFx) return;
            compassFx.t += dt;
            const tg = compassTarget();
            if (compassFx.t >= COMPASS_SEC || !tg || heroId === null) {
                if (!compassFx.node.destroyed) compassFx.node.destroy({ children: true });
                compassFx = null;
                G.compass = Math.max(0, (G.compass || 0) - 1);
                if (G.saveRun) G.saveRun();
                return;
            }
            const hx = COMPONENTS.positionX[heroId], hy = COMPONENTS.positionY[heroId];
            const tx = tg.x, ty = tg.y;
            const n = compassFx.node, u = n.userData, t = compassFx.t;
            n.position.set(hx, hy - 30);
            n.rotation = Math.atan2(ty - (hy - 30), tx - hx);
            n.alpha = Math.max(0, Math.min(1, t / 0.3, (COMPASS_SEC - t) / 0.5));
            u.beam.alpha = 0.78 + 0.22 * Math.sin(t * 6.5);
            u.head.scale.set(u.head.userData.k * (1.45 + 0.12 * Math.sin(t * 9)));
            u.sparks.forEach((s, i) => {
                const k = ((t * 0.9 + i / u.sparks.length) % 1);
                s.position.set(30 + k * 215, 0);
                s.alpha = Math.sin(k * Math.PI);
            });
        }

        // ── Подсказка на бродячем отряде (просил юзер): W141 — общее окно
        // противника (GAME_UI.deckTip, как в подземелье): карта героя + имя,
        // база, размер колоды + табличка колоды с зумом полной карты по
        // наведению на строку. Панель живёт в ui-слое и каждый кадр следует
        // за отрядом; показывается pointermove по клик-зоне карты, отряды
        // НЕ интерактивны (не съедают клики движения)
        function hideSquadTip() {
            if (!tip) return;
            tip.win.destroy();
            tip = null;
        }
        function showSquadTip(s) {
            if (tip && tip.squad === s) return;
            hideSquadTip();
            const D = globalThis.GAME_DATA;
            const enc = D.ENCOUNTERS[s.enc] || D.ENCOUNTERS.gob;
            const hd = D.HEROES[enc.hero] || D.HEROES.gob;
            // Дикие враги: база с усилением вида (W29); колода — своя
            // из спавна у диких и охранников (W151), ядро — у прочих
            const hpN = enc.baseHp
                + (s.kind === "wild" ? (s.st.hpBonus || 0) : 0);
            const win = globalThis.GAME_UI.deckTip(ctx, {
                title: GAME_LOC.t("enc." + s.enc + ".title"),
                base: GAME_LOC.t("dungeon.tipBase", { n: hpN }),
                deck: s.st.deck || enc.core,
                heroImg: hd && hd.img ? hd.img : null,
            });
            ctx.ui.addChild(win.node);
            tip = { squad: s, win };
        }
        // панель следует за отрядом (камера едет) — экранные координаты
        // через мировую матрицу layer + фит ui-канваса
        function placeSquadTip() {
            if (!tip || !layer) return;
            const s = tip.squad;
            const g = layer.toGlobal({ x: s.st.x, y: s.st.y });
            const p = ctx.ui.toLocal(g);
            tip.win.place(p.x, p.y - 30);
        }
        function hoverSquads(p) {
            // W150 (юзер): зона подсказки — ВЕСЬ спрайт отряда (anchor
            // 0.5,1, 96×96), а не круг 30px вокруг якоря-ног: раньше окно
            // ловилось только на нижней части спрайта
            let best = null, bd = 1e9;
            for (const s of squads) {
                // W176: отряд в неоткрытой клетке тумана не подсказывается
                // (иначе курсор выдавал бы врага сквозь чёрное покрытие)
                if (fogSeen) {
                    const map = G.world.map;
                    const sgx = Math.floor(s.st.x / TS), sgy = Math.floor(s.st.y / TS);
                    if (!map || sgx < 0 || sgy < 0 || sgx >= map.w || sgy >= map.h
                        || !fogSeen[sgy * map.w + sgx]) continue;
                }
                const hw = Math.max(30, s.sprite.width / 2);
                if (Math.abs(p.x - s.st.x) > hw) continue;
                const top = s.st.y - s.sprite.height - 8;
                if (p.y < top || p.y > s.st.y + 12) continue;
                const d = Math.hypot(s.st.x - p.x, s.st.y - p.y);
                if (d < bd) { best = s; bd = d; }
            }
            if (best) showSquadTip(best); else hideSquadTip();
        }

        // W253: медальон снаряжения — на столько левее шестерёнки настроек
        const EQUIP_DX = globalThis.GAME_EQUIP.HUD_DX;
        // Иконка-кнопка HUD (настройки/колода) — как в подземелье
        function hudIcon(texName, x, y, onTap, scale = 0.9) {
            const sp = new PIXI.Sprite(uiTex(texName));
            sp.anchor.set(0.5);
            sp.scale.set(scale);
            sp.eventMode = "static";
            sp.on("pointertap", () => { if (ctx.sfx) ctx.sfx(); onTap(); });
            const c = new PIXI.Container();
            c.position.set(x, y);
            c.addChild(sp);
            // W150 (юзер): с апгрейда на Pixi 8 контейнер с дефолтным
            // eventMode "passive" НЕ получает событий от детей — свечение
            // addGlow при наведении не срабатывало НИ на одной иконке
            // HUD. «static» возвращает контейнеру события (правило UI
            // W22: жёлтое свечение при наведении) — как в button()
            c.eventMode = "static";
            globalThis.GAME_UI.addGlow(ctx, c, sp);
            hudBtns.push(c);
            return c;
        }

        function buildHud() {
            const c = new PIXI.Container();
            // Панель героя и ресурсов panel9.png (арт юзера, W120): слева
            // кольцо героя, правее доска с 7 слотами (золото + 6 ресурсов
            // стихий), ниже — дощечка на подвесах с иконками квестов.
            // Вся панель — одна клик-зона (герой не идёт под панель),
            // прижата к левому верхнему углу ОКНА (clamp в update, как у
            // прежних краевых элементов). Замер арта: кольцо — центр
            // (119,119), дырка r≈92; слоты — овалы ~41×78, центры по x
            // 296..616 (шаг ~53), центр по y≈62; дощечка ~320..590×100..186.
            const panel = new PIXI.Container();
            const panelSpr = new PIXI.Sprite(uiTex("settings/panel9.png")); // 704×240
            // клик-зона — по альфа-маске арта: в прозрачных вырезах панели
            // клики проходят к карте (баг W358)
            panelSpr.eventMode = "static";
            panelSpr.hitArea = globalThis.GAME_UI.alphaHitArea(
                panelSpr.texture, 704, 240);
            panel.addChild(panelSpr);
            c.addChild(panel);
            const hudStyle = { fontFamily: "Kereru", fontSize: 27, fill: 0xf3e6c2,
                stroke: { color: 0x1c1207, width: 4 } };
            const titleT = new PIXI.Text({ text: GAME_LOC.t("world.title"), style: hudStyle });
            titleT.anchor.set(0.5, 0);
            titleT.position.set(960, 12); // по середине экрана (просил юзер)
            c.addChild(titleT);
            // ── 7 слотов: золото + ресурсы стихий (просил юзер W120) ──────
            // иконки чуть меньше слота и с мягким свечением, числа — под
            // иконками, в нижней части слота. Порядок прежнего ряда HUD:
            // золото, затем RES_ELEMS (Сила, Рост, Мудрость, Тлен, Честь,
            // Время); на начало игры нули, обновляются в update
            const resStyle = { fontFamily: "Kereru", fontSize: 21,
                fill: 0xf3e6c2, stroke: { color: 0x1c1207, width: 4 } };
            const SLOTS_X = [296.5, 350.5, 402, 455, 508.5, 562, 616];
            const ICON_Y = 55, NUM_Y = 86; // центр иконки (W123: −5px вверх
                // после W122; овалы слотов имеют центр y≈62) / центр числа
            // Свечение иконок — ТОТ ЖЕ шейдер, что у кнопок
            // (GAME_UI.constGlow, просил юзер W121: не полупрозрачные круги).
            // Один фильтр на контейнер ряда иконок — ореол по силуэту каждой
            // иконки; числа в ряд не входят, чтобы ореол не шёл вокруг цифр.
            const iconRow = new PIXI.Container();
            panel.addChild(iconRow);
            // W150 (юзер): плашка-подсказка «что это и зачем» на иконках
            // золота/ресурсов — одна на панель, показывается под слотом
            // (узел кладётся в панель В КОНЦЕ buildHud — поверх кольца героя)
            const slotTip = globalThis.GAME_UI.hudTipPlate();
            panel.addChild(slotTip.node);
            const goldT = new PIXI.Text({ text: "0", style: resStyle });
            {
                const gicon = new PIXI.Sprite(uiTex("icon_gold.png"));
                gicon.anchor.set(0.5);
                gicon.scale.set(0.5); // 72 → 36px
                gicon.position.set(SLOTS_X[0], ICON_Y);
                gicon.eventMode = "static"; // наведение — подсказка (W150)
                gicon.hitArea = new PIXI.Circle(0, 0, 22);
                gicon.on("pointerover", () =>
                    slotTip.show(GAME_LOC.t("hud.goldTip"), SLOTS_X[0]));
                gicon.on("pointerout", () => slotTip.hide());
                iconRow.addChild(gicon);
                goldT.anchor.set(0.5);
                goldT.position.set(SLOTS_X[0], NUM_Y);
                goldT.eventMode = "none";
                panel.addChild(goldT);
            }
            const resT = {};
            globalThis.GAME_SIDEQ.RES_ELEMS.forEach((e, i) => {
                const x = SLOTS_X[i + 1];
                const icon = new PIXI.Sprite(uiTex(`resources/res_${e}.png`));
                icon.anchor.set(0.5);
                icon.scale.set(0.5);
                icon.position.set(x, ICON_Y);
                icon.eventMode = "static"; // наведение — подсказка (W150)
                icon.hitArea = new PIXI.Circle(0, 0, 22);
                icon.on("pointerover", () => slotTip.show(GAME_LOC.t("hud.resTip",
                    { name: GAME_LOC.t("res." + e) }), x));
                icon.on("pointerout", () => slotTip.hide());
                iconRow.addChild(icon);
                const num = new PIXI.Text({ text: "0", style: resStyle });
                num.anchor.set(0.5);
                num.position.set(x, NUM_Y);
                num.eventMode = "none";
                panel.addChild(num);
                resT[e] = num;
            });
            globalThis.GAME_UI.constGlow(iconRow, 0.8);
            // ── квесты: 2 иконки на дощечке (просил юзер W120) ────────────
            // сюжетная руна + поручения; иконки строятся всегда, видимость
            // СИНХРОНИЗИРУЕТСЯ ПО КАДРАМ (update): руна — только с ВЗЯТЫМ
            // квестом (announced: «Принять» у Глома), поручения — при
            // активных заданиях (как в W46)
            const qRune = hudIcon("icon_rune.png", 425, 141, () => {
                globalThis.GAME_QUESTS.showReview(ctx);
            }, 0.62);
            const qSide = hudIcon("icon_map.png", 492, 141,
                () => { globalThis.GAME_SIDEQ.showReview(ctx); }, 0.62);
            qRune.visible = qSide.visible = false; // до первой синхронизации
            panel.addChild(qRune, qSide);
            // W150 (юзер): иконки квестов явнее сигнализируют «кнопка» —
            // при наведении слегка растут (жёлтое свечение уже в hudIcon)
            for (const q of [qRune, qSide]) {
                q.on("pointerover", () => { if (!q.destroyed) q.scale.set(1.15); });
                q.on("pointerout", () => { if (!q.destroyed) q.scale.set(1); });
            }
            // W233 (юзер): Лучевой компас — иконка с числом на дощечке левее
            // руны; видна, пока компасы есть. Клик — луч к входу «Путь
            // звезды» на 5 с, затем компас тратится; наведение — подсказка
            // под дощечкой
            const qComp = hudIcon("icon_compass.png", 372, 141, () => useCompass(), 0.62);
            const compN = new PIXI.Text({ text: "0", style: { fontFamily: "Kereru",
                fontSize: 20, fill: 0xffe2a8, stroke: { color: 0x1c1207, width: 5 } } });
            compN.anchor.set(0.5);
            compN.position.set(17, 15); // нижний правый угол иконки
            compN.eventMode = "none";
            qComp.addChild(compN);
            qComp.visible = false; // до первой синхронизации (update)
            qComp.on("pointerover", () => {
                if (qComp.destroyed) return;
                qComp.scale.set(1.15);
                slotTip.show(GAME_LOC.t("hud.compassTip", { n: G.compass || 0 }), 372, 190);
            });
            qComp.on("pointerout", () => {
                if (!qComp.destroyed) qComp.scale.set(1);
                slotTip.hide();
            });
            panel.addChild(qComp);
            // настройки доступны и из мира; «Назад» вернёт сюда. Колода —
            // по кружку героя (как по прежней карте, просил юзер)
            const settingsBtn = hudIcon("icon_setting.png", 1839, 66, () => {
                G.uiReturn = "world";
                globalThis.GAME_SETTINGS_SCENE.captureSettingsBg(ctx); // сзади — мир (юзер)
                scenes.go("settings");
            });
            c.addChild(settingsBtn);
            // W253 (юзер): снаряжение — медальон левее шестерёнки (подпись
            // при наведении); окно модальное — герой стоит, пока оно открыто
            const equipBtn = globalThis.GAME_EQUIP.hudButton(ctx, {
                x: 1839 - EQUIP_DX, y: 66, size: 64,
                onTap: () => {
                    if (!(ctx.questModal > 0) && !worldLock)
                        globalThis.GAME_EQUIP.open(ctx, { use: equipUse }); // W264: портал из пояса
                },
            });
            c.addChild(equipBtn);
            // счётчик дней открытого мира (W60, юзер; W122 — слева ПОД
            // панелью: иконка icon_day.png + число под кольцом героя, чуть
            // ниже рамки; живёт ребёнком панели — едет вместе с ней при
            // letterbox-прижатии, отдельный ежекадровый кламп не нужен)
            const dayPlate = new PIXI.Container();
            const dayIcon = new PIXI.Sprite(uiTex("icon_day.png"));
            dayIcon.anchor.set(0.5);
            dayIcon.scale.set(0.44);
            dayIcon.position.set(14, 66);
            dayIcon.eventMode = "none";
            dayPlate.addChild(dayIcon);
            const dayT = new PIXI.Text({ text: String(G.days || 0), style: resStyle });
            dayT.position.set(30, 54);
            dayT.eventMode = "none";
            dayPlate.addChild(dayT);
            // W370 (юзер): подсказка «Прошло дней.» при наведении на счётчик
            // дней (иконка + число). Клик-зона — прямоугольник вокруг иконки
            // под кольцом героя
            dayPlate.eventMode = "static";
            dayPlate.name = "dayPlate"; // тест-хук (проба находит счётчик дней)
            dayPlate.hitArea = new PIXI.Rectangle(-14, 44, 76, 50);
            dayPlate.on("pointerover", () => {
                if (dayPlate.destroyed) return;
                slotTip.show(GAME_LOC.t("hud.daysTip"), 112, 286, 0);
            });
            dayPlate.on("pointerout", () => slotTip.hide());
            dayPlate.position.set(98, 196); // центр иконки (112, 262) — под кольцом
            panel.addChild(dayPlate);
            // ── герой: круг-вырез из арта (просил юзер W120) ─────────────
            // в кольце панели — не карта, а вырезанный из её арта кружок;
            // клик — в колоду, наведение — полная карта натурального
            // размера 230×338 (верх у верхней кромки экрана); появление
            // ведёт update (плавный рост scale 0.45 → 1)
            const wHero = globalThis.GAME_DATA.HEROES[G.heroId]
                || globalThis.GAME_DATA.HEROES.gorbag;
            const heroHolder = new PIXI.Container();
            heroHolder.position.set(119, 119); // центр кольца (замер арта)
            heroHolder.hitArea = new PIXI.Circle(0, 0, 92); // дырка кольца
            heroHolder.eventMode = "static";
            panel.addChild(heroHolder);
            const art = new PIXI.Sprite(uiTex(`heroes/${wHero.img}.png`));
            art.anchor.set(0.5, 0.42); // персонаж — чуть выше середины арта
            // W249: кружок чуть крупнее (×1.2) — напечатанное название карты
            // уходит за кромку кольца и не дублирует подпись на ободе
            art.scale.set(184 / 230 * 1.2);
            heroHolder.addChild(art);
            const artMask = new PIXI.Graphics();
            artMask.circle(0, 0, 92).fill(0xffffff);
            heroHolder.addChild(artMask);
            art.mask = artMask;
            const heroName = new PIXI.Text({
                text: globalThis.GAME_UI.heroTitle(G.heroId || "gorbag"),
                style: { fontFamily: "Kereru", fontSize: 26, fill: 0xffe2a8,
                    stroke: { color: 0x241505, width: 6 } },
            });
            heroName.anchor.set(0.5);
            heroName.position.set(119, 22); // на деревянном ободе кольца
            heroName.eventMode = "none";
            panel.addChild(heroName);
            const heroFull = new PIXI.Sprite(uiTex(`heroes/${wHero.img}.png`));
            heroFull.anchor.set(0.5, 0);
            // W249 (юзер: аккуратно): поля 12 px от верха и левого края
            // экрана (было вплотную: 0 и 4 px)
            heroFull.position.set(8, -107);
            heroFull.scale.set(0.45);
            heroFull.alpha = 0;
            heroFull.eventMode = "none";
            heroHolder.addChild(heroFull);
            const hint = new PIXI.Text({
                text: GAME_LOC.t("world.hint"),
                style: { fontFamily: "Kereru", fontSize: 22, fill: 0xbfae87 },
            });
            hint.anchor.set(0.5, 0);
            hint.position.set(960, 1050);
            c.addChild(hint);
            // W353: три режима (M): обычная → крупная → без мини-карты
            const mini = miniMode === 3 ? null : buildMinimap(miniMode);
            if (mini) c.addChild(mini.box);
            // краевые элементы HUD — ссылки для ежекадрового прижатия
            // к краям ОКНА по горизонтали (просил юзер: при переходе
            // из полноэкранного в оконный letterbox-полосы канваса
            // отодвигали панель и настройки от краёв)
            c.userData = { goldT, resT, mini, panel, settingsBtn, equipBtn, qRune, qSide,
                qComp, compN, dayT, heroFull, heroName, heroT: 0, heroA: 0, hint };
            heroHolder.on("pointerover", () => { c.userData.heroT = 1; });
            heroHolder.on("pointerout", () => { c.userData.heroT = 0; });
            heroHolder.on("pointertap", () => {
                if (ctx.sfx) ctx.sfx();
                G.uiReturn = "world";
                scenes.go("deck");
            });
            panel.addChild(slotTip.node); // поверх всего (кольцо героя под ней)
            return c;
        }

        // ── мини-карта всего мира (просил юзер): правый нижний угол, ──────
        // 1px на клетку (384×256 — вдвое меньше прежней, просил юзер).
        // Статична: рельеф/дороги/POI рисуются один раз при входе; поверх —
        // живой пульсирующий маркер героя (update). Клики по ней
        // поглощаются — герой не бегает в угол.
        // ТРИ РЕЖИМА (просил юзер W353): обычный (1px на клетку), крупный
        // вдвое (2px) и выключенный (3 — мини-карты нет) — переключение
        // клавишей M по кругу.
        // Угол привязан к КРАЮ ОКНА, а не UI-канваса 1920×1080: при окне
        // шире 16:9 letterbox-полосы справа сдвигали угол UI к центру
        // (баг, просил юзер пофиксить) — позиция пересчитывается каждый
        // кадр (fit) от реального размера экрана
        function buildMinimap(scale = 1) {
            const map = G.world.map;
            const MS = scale, MW = map.w * MS, MH = map.h * MS;
            const box = new PIXI.Container();
            const fit = () => {
                const c = ctx.ui.toLocal({
                    x: ctx.app.screen.width, y: ctx.app.screen.height });
                box.position.set(c.x - 12 - MW, c.y - 12 - MH);
            };
            fit();
            box.eventMode = "static"; // ловит клики — не пускает их в мир
            box.hitArea = new PIXI.Rectangle(0, 0, MW, MH);
            const bg = new PIXI.Graphics();
            bg.rect(-4, -4, MW + 8, MH + 8);
            bg.fill({ color: 0x0d0f0a, alpha: 0.78 });
            bg.stroke({ width: 3, color: 0x6b5c40 });
            box.addChild(bg);
            const g = new PIXI.Graphics();
            for (let y = 0; y < map.h; y++) for (let x = 0; x < map.w; x++) {
                const i = y * map.w + x, t = map.ter[i];
                let col;
                if (t === T.ROAD) col = 0x94805c;
                else if (t === T.BRIDGE) col = 0x7c5c36;
                else if (t === T.WATER) col = 0x2c4a63;
                else if (t === T.MOUNTAIN) col = 0x3b3831;
                else if (t === T.FOREST) col = FOREST[GEN.ELEMS[map.zone[i]]];
                else col = globalThis.GAME_WORLDTILES.MINI[worldTerr[i]];
                g.rect(x * MS, y * MS, MS, MS);
                g.fill(col);
            }
            box.addChild(g);
            // точки интереса: столицы/города — цвет крыши стихии, арки — светлые,
            // наблюдательная башня (W182) — каменный серо-голубой
            const p = new PIXI.Graphics();
            for (const poi of map.pois) {
                const s = (poi.kind === "capital" ? 6
                    : poi.kind === "tower" ? 5 : 4) * MS;
                p.rect(poi.gx * MS - s / 2 + MS / 2, poi.gy * MS - s / 2 + MS / 2, s, s);
                if (SIX.burned(G, poi)) { // W396: пепелище — чёрное с углями
                    p.fill(0x1d1310);
                    p.rect(poi.gx * MS, poi.gy * MS, MS, MS);
                    p.fill(0xff6a2a);
                    continue;
                }
                p.fill(poi.kind === "dungeon" ? 0xffe9b0
                    : poi.kind === "capital" ? 0xffd76a
                    : poi.kind === "tower" ? 0xa8c4d8 : ROOF[poi.elem]);
            }
            // дома алхимика (W254) — фиолетовые точки
            for (const h of map.alchemy || []) {
                const s = 4 * MS;
                p.rect(h.gx * MS - s / 2 + MS / 2, (h.gy - 0.5) * MS - s / 2 + MS / 2, s, s);
                p.fill(0xb98cff);
            }
            // Тайники древних (W264) — бирюзовые точки, вскрытые — серые
            for (const h of map.caches || []) {
                const s = 4 * MS;
                p.rect(h.gx * MS - s / 2 + MS / 2, (h.gy - 0.5) * MS - s / 2 + MS / 2, s, s);
                p.fill(globalThis.GAME_CACHE.opened(G, h) ? 0x7a7468 : 0x4fe0d0);
            }
            // Мастерские зачарователя (W436) — розовые, отработавшие — серые
            for (const h of map.enchanters || []) {
                const s = 4 * MS;
                p.rect(h.gx * MS - s / 2 + MS / 2, (h.gy - 0.5) * MS - s / 2 + MS / 2, s, s);
                p.fill(globalThis.GAME_ENCHANT.used(G, h) ? 0x7a7468 : 0xff8ad8);
            }
            box.addChild(p);
            // W176: туман войны на мини-карте — чёрный холст поверх
            // рельефа/POI, открытые клетки прозрачны (чистятся по мере
            // исследования; обновление текстуры — в revealFog). Маркер
            // героя — выше тумана.
            const fcv = document.createElement("canvas");
            fcv.width = MW; fcv.height = MH;
            const fctx = fcv.getContext("2d");
            fctx.fillStyle = "#05070b";
            fctx.fillRect(0, 0, MW, MH);
            if (fogSeen) {
                for (let y = 0; y < map.h; y++)
                    for (let x = 0; x < map.w; x++)
                        if (fogSeen[y * map.w + x])
                            fctx.clearRect(x * MS, y * MS, MS, MS);
            }
            const ftex = PIXI.Texture.from(fcv);
            const fspr = new PIXI.Sprite(ftex);
            fspr.eventMode = "none";
            box.addChild(fspr);
            fogMini = { ctx: fctx, tex: ftex, MS, dirty: false };
            // W183: в крупном режиме у точек — подписи названий уже
            // открытых (без тумана) подземелий, городов и столиц; новые
            // открытия дополняют слой в revealFog. Башне имя не нужно
            // (worldGen), в обычном режиме подписей нет — точки мельче.
            if (scale === 2 && fogSeen) {
                const names = { cont: new PIXI.Container(), shown: new Set() };
                box.addChild(names.cont);
                fogMini.names = names;
                addMiniNames(names);
            }
            // маркер героя — белый пульсирующий кружок
            const dot = new PIXI.Graphics();
            dot.circle(0, 0, 3.5 * MS);
            dot.fill({ color: 0xffffff });
            dot.stroke({ width: 1.5, color: 0x1c1207 });
            box.addChild(dot);
            return { box, dot, MW, MH, fit };
        }

        // переключение режима мини-карты клавишей M (просил юзер волна 15;
        // W353 — три режима по кругу): пересобрать Graphics в новом масштабе
        // или убрать мини-карту совсем; прежний узел сгорает
        let miniMode = 1; // 1 — обычная (1px), 2 — крупная (2px), 3 — нет
        function setMiniMode(m) {
            if (!uiHud) return;
            if (m !== 1 && m !== 2 && m !== 3) m = 1;
            miniMode = m;
            const old = uiHud.userData.mini;
            const oldFogTex = fogMini ? fogMini.tex : null;
            fogMini = null;
            if (old && old.box && !old.box.destroyed) {
                if (old.box.parent) old.box.parent.removeChild(old.box);
                old.box.destroy({ children: true });
            }
            if (oldFogTex) oldFogTex.destroy(true);
            uiHud.userData.mini = null;
            const hint = uiHud.userData.hint;
            if (m === 3) {
                if (hint) hint.x = 960; // подсказка управления — снова по центру
                return;
            }
            const mini = buildMinimap(m);
            uiHud.addChild(mini.box); // поверх прочего HUD, как при входе
            uiHud.userData.mini = mini;
        }

        // Вход в подземелье: продолжить текущий этаж ЭТОГО данжа (состояния
        // этажей хранит G.dungeonStates) или начать его первый. Подземелья
        // требуют растущую колоду (просил юзер): вход — 16 карт, каждый
        // следующий этаж +1 (dataCards.caveDeckFor); «Рыжий лес» (W54) —
        // 24 и +2 за этаж. С меньшей колодой вход закрыт — всплывает
        // предупреждение. Открытый мир живёт по минимуму 12 (стартовые
        // колоды) — добор фармят отрядами. Двухцветное подземелье при
        // ПЕРВОМ входе «открывается» (W220, юзер): арка забирает по 1
        // ресурсу каждой из двух его стихий (W54 — гейт «Рыжего леса»,
        // W219 — у всех двухцветных, прежде висел на флаге fury);
        // открытое (G.world.cavesOpen, сейв) пускает по одной колоде.
        // Одноцветные ресурсов не просят
        function caveOpen(caveId) {
            const c = globalThis.GAME_DATA.CAVES[caveId];
            return !(c && c.elems)
                || !!(G.world.cavesOpen && G.world.cavesOpen[caveId]);
        }
        // ресурсов на вход хватает: открыто — да, иначе ≥1 каждой стихии
        function caveResOk(caveId) {
            const c = globalThis.GAME_DATA.CAVES[caveId];
            return caveOpen(caveId) || c.elems.every((e) =>
                (G.resources && (G.resources[e] || 0)) >= 1);
        }
        function enterCave(cave) {
            const D = globalThis.GAME_DATA;
            const caveId = D.CAVES[cave] ? cave : "gob";
            if (!D.CAVES[caveId]) return false; // на всякий
            const floor = G.run.cave === caveId
                ? (G.run.floors || (G.run.floors = {}))[caveId] || 1 : 1;
            const need = D.caveDeckFor(caveId, floor);
            if (G.deck.length < need) return false; // мало карт — вход закрыт
            if (!caveResOk(caveId)) return false; // нечем заплатить за открытие
            // W92 (юзер): сюжетный квест «чужие арки» — попадание в
            // двухцветное подземелье. Вызов ПОСЛЕ гейтов колоды/ресурсов:
            // дальше вход уже точно случится (сцена данжа)
            if (globalThis.GAME_QUESTS)
                globalThis.GAME_QUESTS.onCaveEnter(G, caveId);
            // открытие двухцветного (W220): плата — по ресурсу каждой из
            // двух стихий, один раз за забег; тост — уже в подземелье
            let openedNote = null;
            if (!caveOpen(caveId)) {
                const els = D.CAVES[caveId].elems;
                for (const e of els) G.resources[e] -= 1;
                (G.world.cavesOpen || (G.world.cavesOpen = {}))[caveId] = true;
                openedNote = GAME_LOC.t("world.caveOpened", {
                    a: GAME_LOC.t("res." + els[0]),
                    b: GAME_LOC.t("res." + els[1]) });
            }
            if (heroId !== null) {
                G.world.heroPos = { x: COMPONENTS.positionX[heroId], y: COMPONENTS.positionY[heroId] };
            }
            // уходим в ДРУГОЙ данж — текущий этаж архивируется, чтобы
            // прогресс (враги/объекты/позиция) не потерялся. W60 (юзер):
            // city-состояние (G.dungeon в городе) архивом этажа НЕ
            // становится — оно живёт в G.cityStates
            if (G.dungeon && !G.dungeon.city && G.dungeon.cave !== caveId) {
                G.dungeonStates[(G.dungeon.cave || "gob") + ":" + G.dungeon.floor] = G.dungeon;
            }
            if (G.run.cave !== caveId) {
                G.run.cave = caveId;
                G.run.floor = (G.run.floors || (G.run.floors = {}))[caveId] || 1;
            }
            // stateFor: этаж из архива или свежий
            const st = globalThis.GAME_DUNGEON.stateFor(G.dungeonStates, caveId, G.run.floor);
            st.cave = caveId;
            if (st.spawn) st.heroPos = { ...st.spawn }; // прибытие к лестнице
            st.exitCool = false;
            // лестница наверх (выход) 2с не работает после входа: герой
            // прибывает к ней вплотную, и первый же клик выкидывал в мир
            // (просил юзер). Остаток МС, тикает в update данжа, — НЕ
            // performance.now(): метка, уехавшая в сейв, после «Продолжить»
            // блокировала выход до конца сессии (баг W22)
            // W60: 4с — 2с «остывания» ПЛЮС время «прожига» входа (~3с):
            // герой прибывает на лестнице и стоит весь переход — без
            // поправки первый кадр после кольца выбрасывал его в мир
            st.ladderCoolMs = 4000;
            G.dungeon = st;
            // тост открытия: 5 с — с запасом на «прожиг» входа (~3 с);
            // иначе гасим недоигранный тост прошлого визита — этаж из
            // архива хранит его, и «Подземелье открыто!» всплывало снова
            if (openedNote) { st.toast = openedNote; st.toastT = 5; }
            else st.toastT = 0;
            G.cityOut = null; // stale-выход из города пещеру не перебивает (W60)
            if (ctx.sfx) ctx.sfx("coins"); // вход в подземелье (W34, юзер)
            // W60 (юзер): вход в подземелье — ДВУХФАЗНЫЙ «прожиг»: первая
            // половина эффекта (сужающееся кольцо) играет поверх ОТКРЫТОГО
            // МИРА, к её концу сцена мира сменяется подземельем, и доигрывает
            // вторая половина (расширяющееся кольцо), открывая его экран.
            // Эффект живёт на ctx.ui — общей подложке сцен — поэтому
            // переживает смену; свой эффект данж не запускает (st.descentFx)
            const FX = globalThis.GAME_FX;
            const fx = FX && FX.available
                ? FX.spawn(ctx.ui, "transitions/burn-away",
                    { x: 0, y: 0, size: 1080 })
                : null;
            if (fx) {
                st.descentFx = true;
                worldLock = true; // кольцо жнёт мир — герой стоит
                setTimeout(() => {
                    worldLock = false;
                    scenes.go("dungeon");
                }, 1250); // кольцо сузилось (CLOSE ≈ 1.2с эффекта)
            } else {
                scenes.go("dungeon");
            }
            return true;
        }

        // ── ГОРОД (W30, юзер): вход в СТАРТОВЫЙ город зоны — как в данж.
        // Состояние живёт в G.cityStates (отдельно от этажей подземелий,
        // чтобы не путать архив «данж:этаж»), сцена — dungeon в режиме
        // города (st.city): стены — набор тайлов данжа стихии, пол —
        // поверхность зоны; внутри торговец картами, врагов нет.
        // (W70, юзер) роль города — по типу POI на карте, НЕ по стихии
        // героя: столица зоны (большой город, одна на стихию) — слот
        // «столица», все обычные города (вкл. стартовый) — слот «город».
        // Глом живёт только в стартовом городе героя (home). Ключ кэша —
        // стихия|роль:gx:gy (GAME_CITY.cityKey, W424): состояние — у КАЖДОГО
        // города на карте своё, иначе все города стихии делили один магазин
        // (одинаковый ассортимент в разных городах)
        function cityStateFor(elem, capital, home, gx, gy) {
            const key = globalThis.GAME_CITY.cityKey(
                elem, capital, home, gx, gy);
            const saved = G.cityStates && G.cityStates[key];
            if (saved) return saved;
            const st = globalThis.GAME_CITY.newCityState(
                elem, capital, home);
            if (G.cityStates) G.cityStates[key] = st;
            return st;
        }
        // «свой» стартовый город стихии: городов-стартов шесть (по одному
        // на стихию, spawnTown ставит worldGen) — ищем ближайший к спавну
        // СВОЕЙ стихии. find() по флагу всегда отдавал первый в pois —
        // город Силы (баг юзера W31: Тлен заходил в Силовой город)
        function ownStartTown(map) {
            const sp = map.spawn[G.elem] || map.spawn.strength;
            let best = null, bd = Infinity;
            for (const p of map.pois) {
                if (!p.spawnTown) continue;
                const d = Math.hypot(p.gx - sp.gx, p.gy - sp.gy);
                if (d < bd) { bd = d; best = p; }
            }
            return best;
        }
        // W249: окно «Поручение выполнено» — когда нет других модальных
        // окон (награда сюжетного задания, диалог Глома/дракона, просмотр
        // поручения): иначе заметка ждёт в G.world.sideNote и откроется
        // кадром позже их закрытия (update), а не поверх них
        function trySideNote() {
            if (!G.world || !G.world.sideNote || (ctx.questModal || 0) > 0) return;
            const n = G.world.sideNote;
            G.world.sideNote = null;
            if (!globalThis.GAME_SIDEQ.showComplete(ctx, n) && heroId !== null) {
                // окно не открылось (нет ctx и т.п.) — прежний тост
                floatText(GAME_LOC.t(n.key,
                    { res: GAME_LOC.t("res." + n.elem) }),
                    COMPONENTS.positionX[heroId],
                    COMPONENTS.positionY[heroId], 0xf3d34a);
            }
        }

        function enterCity(tw) {
            const m = G.world.map;
            if (!m || !m.pois) return false;
            // какой город: тот, что тронули (касание арки); без аргумента
            // (тесты/программный вход) — «свой» стартовый
            if (!tw) tw = ownStartTown(m);
            if (!tw) return false;
            // (W67, юзер) вошли в подсвеченный стартовый город — его
            // свечение больше не показывается (запомнить в забеге)
            if (G.world.startCity && tw.gx === G.world.startCity.gx
                && tw.gy === G.world.startCity.gy)
                G.world.startCitySeen = true;
            if (heroId !== null)
                G.world.heroPos = { x: COMPONENTS.positionX[heroId], y: COMPONENTS.positionY[heroId] };
            // выход — к дверям ЭТОГО города (не первого spawnTown в pois!)
            G.cityOut = { elem: tw.elem || G.elem, gx: tw.gx, gy: tw.gy };
            // роль и Глом (W70): столица — POI «capital»; стартовый город
            // СВОЕЙ стихии (spawnTown) — обычный город, где живёт Глом
            const el = tw.elem || G.elem;
            const st = cityStateFor(el, tw.kind === "capital",
                !!tw.spawnTown && el === G.elem, tw.gx, tw.gy);
            // имя — для подписи слота сохранения (W228): после «Продолжить»
            // прямо в город карты мира ещё нет
            st.exitTown = { gx: tw.gx, gy: tw.gy, name: tw.name || null };
            // прибытие у прохода-выхода (W52); 2с «остывание» выхода —
            // герой встаёт рядом с ним, и первый же кадр не выкидывает
            // в мир (тот же приём, что у входа в данж)
            if (st.spawn) st.heroPos = { ...st.spawn };
            st.ladderCoolMs = 2000;
            // письмо доставлено? (побочный квест ратуши, W40): вход в
            // город-адресат закрывает квест — +1 ресурс городу, выдавшему
            if (globalThis.GAME_SIDEQ) globalThis.GAME_SIDEQ.onEnterCity(G, tw);
            G.dungeon = st;
            if (ctx.sfx) ctx.sfx("enter"); // вход в город (W34, юзер)
            scenes.go("dungeon");
            return true;
        }

        return {
            enter() {
                if (ctx.music) ctx.music("world"); // своя тема открытого мира (W182)
                const map = ensureMap();
                // W182: уже обнаруженные наблюдательные башни (звук и
                // открытие обзора — один раз на башню за забег)
                if (!G.world.towers) G.world.towers = {};
                // W199: подобранные кучки золота (ключ «gx:gy»)
                if (!G.world.goldTaken) G.world.goldTaken = {};
                // W200: собранные ресурсы стихий (ключ «gx:gy»)
                if (!G.world.resTaken) G.world.resTaken = {};
                ensureWander(); // жив/мёртв и позиции отрядов (создать/дописать)
                // самолечение поручений ратуши (W62, юзер): охота без живого
                // монстра получает нового (состояние вычищено багом шаблона
                // W60 или пересборкой мира), письмо с пропавшим адресатом —
                // новый город. До спавна отрядов — починенный монстр сразу
                // выйдет на поле
                if (globalThis.GAME_SIDEQ
                    && globalThis.GAME_SIDEQ.repairQuests)
                    globalThis.GAME_SIDEQ.repairQuests(G);
                ctx.collide.rows = map.rows; // коллизии героя — по карте мира
                ctx.collide.ts = TS; // после подземелья (клетка 64) — шаг мира
                // ходьба (в т.ч. клавиатурой) тоже respectит тело городов
                // (W42) — данж при входе сбрасывает extra
                ctx.collide.extra = (gx, gy) => cellBlocked(map, gx, gy)
                    || gateBlocks(gx, gy); // помост «Пути звезды» (W233)
                // точка появления: вышедший из подземелья герой стоит
                // у входа ТОГО данжа; новая игра — клетка у случайного
                // ГОРОДА (не столицы, просил юзер), общая для всех стихий.
                // W42: спавн-точка могла попасть в тело города (теперь
                // непроходимо) — сдвиг к ближайшей свободной клетке
                const spawnOk = (q) => {
                    // W62 (юзер): спавн только в БОЛЬШОМ регионе — точка в
                    // закрытом кармане (лес + тело города) сдвигается к
                    // ближайшей открытой клетке
                    const gx = Math.floor(q.x / TS), gy = Math.floor(q.y / TS);
                    return walkable(gx, gy) && bigRegion(gx, gy)
                        ? q : freeCellNear(q.x, q.y);
                };
                const spawnPx = px(map.spawn[G.elem] || map.spawn.strength);
                let hp = G.world.heroPos ? { ...G.world.heroPos } : null;
                if (G.cityOut) { // вышли из города — к дверям ЭТОГО города (W31)
                    // W40: города-столицы тоже входят — выход к их дверям
                    const co = G.cityOut;
                    G.cityOut = null;
                    // (W49, юзер) 3с нельзя зайти в ЭТОТ же город обратно:
                    // герой выходит у ворот (свободная клетка в 1.4 клетки
                    // от якоря, триггер входа — 1.3), и без кулдауна первый
                    // же шаг к воротам возвращал его в город — пройти мимо
                    // входа было невозможно
                    G.world.cityCoolMs = 3000;
                    G.world.cityCoolTw = co ? co.gx + ":" + co.gy : null;
                    const tw = co && map.pois.find((p) =>
                        (p.kind === "town" || p.kind === "capital")
                        && p.gx === co.gx && p.gy === co.gy);
                    hp = tw ? freeCellNear(px(tw).x, px(tw).y) : spawnOk(spawnPx);
                } else if (G.world.out) {
                    // W238: «Путь звезды» — не POI карты, выход к помосту
                    // Лестницы звезды (вне радиуса касания — starGateOut)
                    const so = G.world.outCave === "star" ? starGateOut() : null;
                    const at = cavePoi(G.world.outCave) || cavePoi("gob");
                    hp = so || freeCellNear(px(at).x, px(at).y);
                    G.world.out = false;
                } else if (!hp) hp = spawnOk(spawnPx);
                else {
                    // сохранённая позиция у самой арки не должна мгновенно
                    // сработать триггер — отодвигаем на свободную клетку
                    const near = map.pois.some((p) => p.kind === "dungeon") &&
                        map.pois.filter((p) => p.kind === "dungeon").some((p) => {
                            const c = px(p);
                            return Math.hypot(hp.x - c.x, hp.y - c.y) < TS * 1.2;
                        });
                    if (near) hp = freeCellNear(hp.x, hp.y);
                }
                // W413 (баг юзера): смена героя в «Героях» НЕ телепортирует —
                // герой остаётся там, где стоял (раньше якорь startElem
                // отправлял его к спавну новой стихии при каждом переключении,
                // в т.ч. обратно в зону базовой стихии)
                // реванш: живой отряд у точки появления отодвигает героя —
                // касание с первого кадра не перезапускает только что
                // проигранный бой (как retreatCell в подземелье)
                if (G.world.wander && map.wanderers) {
                    for (let i = 0; i < map.wanderers.length; i++) {
                        const w = G.world.wander
                            ["cave:" + map.wanderers[i].cave + ":" + i];
                        if (!w || !w.alive) continue;
                        if (Math.hypot(w.x - hp.x, w.y - hp.y) < TS * 1.3) {
                            const away = freeCellNear(w.x, w.y);
                            hp = { x: away.x, y: away.y };
                        }
                    }
                }
                G.world.heroPos = { ...hp };
                // W176 (юзер): туман войны — поднять открытые клетки забега,
                // раскрыть окрестности героя (до сборки слоёв/мини-карты)
                fogInit(map, hp);

                // (W46, юзер) поражение/побег в открытом мире: 2с ненападения
                // С МОМЕНТА ВОЗВРАТА в мир. finish() (arenaFlow) ставит 3с,
                // но путь через редактор колоды (потеря карты, добор из
                // коллекции) съедает их — герой возвращался прямо под бой
                // с тем же отрядом
                if (G.world.afterDefeat) {
                    G.world.afterDefeat = false;
                    G.world.battleCool = Math.max(G.world.battleCool || 0,
                        performance.now() + 2000);
                }

                layer = new PIXI.Container();
                layer.sortableChildren = true;
                const zone = new PIXI.Graphics();
                zone.rect(0, 0, map.w * TS, map.h * TS);
                zone.fill({ color: 0xffffff, alpha: 0.001 });
                zone.eventMode = "static";
                zone.on("pointertap", (e) => {
                    if (heroId === null) return;
                    const p = zone.toLocal(e.global);
                    const hx = COMPONENTS.positionX[heroId], hy = COMPONENTS.positionY[heroId];
                    const next = pathTo(Math.floor(hx / TS), Math.floor(hy / TS),
                        Math.floor(p.x / TS), Math.floor(p.y / TS));
                    if (next) {
                        path = next;
                        // след клика: кольцо в КОНЦЕ пути (просил юзер W22)
                        // + точки маршрута волной к нему
                        const last = next[next.length - 1];
                        globalThis.GAME_UI.pathFx(ctx, {
                            layer: fxLayer, x: last.x, y: last.y,
                            points: next.slice(0, -1),
                        });
                    }
                });
                zoneRef = zone; // тест-хук clickAt
                // наведение на бродячий отряд — карточка героя + состав
                // колоды (просил юзер); квест-диалог открыт — тутипа нет
                zone.on("pointermove", (e) => {
                    if (!squads.length || ctx.questModal) return;
                    hoverSquads(zone.toLocal(e.global));
                });
                layer.addChild(zone);
                // слой МЕСТНОСТИ — dual-grid тайлы юзера (images/tiles),
                // самый низ картинки (просил юзер): преобладающий тип зоны
                // стихии (Сила-земля, Рост-трава, Мудрость-магия, Тлен-
                // тлен, Честь-песок, Время-снег) + вода рек/озёр;
                // несовместимые стыки расходятся земляной полосой
                // (см. worldTiles.js). Поверх — прозрачные оверлеи:
                // болота swamp.png (Тлен), лесные массивы wood.png,
                // дороги roads.png (11 видов) и мосты; ДЕРЕВЬЯ и ГОРЫ —
                // спрайты в общем y-sort слое объектов (objLayer выше).
                // Всё живёт ЧАНКАМИ (culling — см. выше): в сцене
                // только чанки экрана + запас (просил юзер)
                worldTerr = globalThis.GAME_WORLDTILES.terrainOf(map);
                terrStats = { tiles: 0, fallback: 0, odd: 0, bySheet: {} };
                woodStats = { tiles: 0, skipped: 0,
                    scale: TS / ctx.worldSheets.wood.ts };
                swampStats = { tiles: 0, skipped: 0,
                    scale: TS / (ctx.worldSheets.swamp || ctx.worldSheets.wood).ts };
                roadStats = { tiles: 0, skipped: 0 };
                moatStats = { tiles: 0, skipped: 0 };
                treeCount = 0;
                mtnCount = 0;
                decoCount = 0;
                chunkCache = new Map();
                chunkRect = "";
                chunkHolder = new PIXI.Container();
                chunkHolder.zIndex = -99;
                // W422 (тормоза в мире): свой RenderGroup у чанков — добавление/
                // снятие чанка не пересобирает инструкции всего stage
                chunkHolder.isRenderGroup = true;
                zone.zIndex = -100;
                layer.addChild(chunkHolder);
                mapFrame = buildMapFrame(map);
                mapFrame.zIndex = -97;
                layer.addChild(mapFrame);
                // общий y-sort слой объектов (просил юзер): деревья/горы
                // чанков + города/подземелья + герой сортируются по низу
                objLayer = new PIXI.Container();
                objLayer.sortableChildren = true;
                objLayer.zIndex = -96; // над чанками и рамкой
                // W422 (тормоза в мире): свой RenderGroup. Отряды/метки/тени
                // двигаются — zIndex каждого меняется каждый кадр →
                // depthOfChildModified взводит structureDidChange группы.
                // Без своего RenderGroup Pixi пересобирал инструкции ВСЕГО
                // stage каждый кадр (collectRenderablesSimple 224→23 мс / 1.5 с,
                // break 125→58, packQuadAttributes 62→14, addRenderable 57→~2)
                objLayer.isRenderGroup = true;
                layer.addChild(objLayer);
                // W208: тени пролетающих драконов — над объектами мира
                // (тень ложится и на деревья/героя), под туманом войны
                skyLayer = new PIXI.Container();
                skyLayer.zIndex = -94;
                skyLayer.eventMode = "none";
                layer.addChild(skyLayer);
                // надписи поверх всего мира (просил юзер волна 15: раньше
                // жили в y-sort objLayer и прятались за спрайтом входа
                // в подземелье и прочими высокими объектами)
                fxLayer = new PIXI.Container();
                fxLayer.zIndex = -90;
                layer.addChild(fxLayer);
                // W176: покрытие неоткрытых клеток — над ВСЕМИ объектами
                // мира (деревья/города/отряды/герой), под всплывающими
                // надписями (fxLayer) и HUD. W177: спрайт «мягкого»
                // тумана (скругления + размытый край), текстуру ставит
                // drawFog; клики не перехватывает
                fogG = new PIXI.Sprite();
                fogG.zIndex = -92;
                fogG.eventMode = "none";
                layer.addChild(fogG);
                poiNodes = [];
                towerFlags = []; // makeTower наполнит (W225)
                cityFx = []; // makeTown/makeCapital наполнят (W226)
                caveFx = []; // makeCave наполнит (W227)
                for (const poi of map.pois) {
                    const node = poi.kind === "capital" ? makeCapital(poi)
                        : poi.kind === "town" ? makeTown(poi)
                        : poi.kind === "tower" ? makeTower(poi) : makeCave(poi);
                    poiNodes.push({ node, poi, x: node.x, y: node.y });
                    objLayer.addChild(node);
                }
                // места с окном (sites: дома алхимика, тайники, мастерские) —
                // в общем y-sort слое, видимость вне экрана — как у POI
                // (updatePoiVisibility)
                for (const [kind, S] of Object.entries(sites)) {
                    S.fx = [];
                    S.nodes = [];
                    for (const h of map[S.list] || []) {
                        const node = S.make(h);
                        S.nodes.push({ node, h });
                        poiNodes.push({ node, poi: h, x: node.x, y: node.y });
                        objLayer.addChild(node);
                    }
                    // герой появился у места (вернулся из боя, загрузка) —
                    // окно не выскакивает само: сперва отойти и подойти снова
                    const n = S.nodes.find((a) => siteDist(kind, a.h, hp.x, hp.y) <= SITE_FAR);
                    S.near = n ? n.h.gx + ":" + n.h.gy : null;
                }
                // W233: вход «Путь звезды» — при открытом квесте q8 (место
                // выбирается один раз за забег и живёт в сейве)
                starGate = null;
                ensureStarGate(hp.x, hp.y);
                // кучки золота (W199): узлы в общем y-sort слое; подобранные
                // (G.world.goldTaken) при входе не рисуются
                pileNodes = [];
                for (const p of map.goldPiles || []) {
                    if (G.world.goldTaken[p.gx + ":" + p.gy]) continue;
                    const node = makeGoldPile(p);
                    pileNodes.push({ node, p });
                    objLayer.addChild(node);
                }
                // ресурсы стихий (W200): узлы в общем y-sort слое;
                // собранные (G.world.resTaken) при входе не рисуются
                resNodes = [];
                for (const p of map.resNodes || []) {
                    if (G.world.resTaken[p.gx + ":" + p.gy]) continue;
                    const node = makeResNode(p);
                    resNodes.push({ node, p });
                    objLayer.addChild(node);
                }
                // (W67, юзер) город рядом с точкой появления в НОВОЙ игре:
                // жёлтое свечение вокруг его спрайта — куда идти в начале.
                // Город запоминается в забеге (startCity), флаг startCitySeen
                // ставит enterCity — после входа свечение не показывается
                if (G.world.startCity === undefined) {
                    let best = null, bd = Infinity;
                    for (const p of map.pois) {
                        if (p.kind !== "town" && p.kind !== "capital") continue;
                        const d = Math.hypot((p.gx + 0.5) * TS - hp.x,
                            (p.gy + 1) * TS - hp.y);
                        if (d < bd) { bd = d; best = p; }
                    }
                    G.world.startCity = best
                        ? { gx: best.gx, gy: best.gy } : null;
                }
                startGlow = null;
                if (G.world.startCity && !G.world.startCitySeen) {
                    const tw = map.pois.find((p) =>
                        (p.kind === "town" || p.kind === "capital")
                        && p.gx === G.world.startCity.gx
                        && p.gy === G.world.startCity.gy);
                    const pn = tw && !SIX.burned(G, tw) // W396: сгорел — некуда звать
                        && poiNodes.find((n) => n.poi === tw);
                    const sp = pn && pn.node.children[0];
                    // свечение ВОКРУГ спрайта (стиль W58): копия спрайта
                    // чуть больше ПОД спрайтом — светится только кромка
                    // силуэта, прозрачные поля текстуры не светятся
                    if (sp) {
                        const glow = new PIXI.Sprite(sp.texture);
                        glow.anchor.set(0.5, 1);
                        glow.scale.set(sp.scale.x * 1.14, sp.scale.y * 1.14);
                        glow.tint = 0xffd75e;
                        glow.blendMode = "add";
                        glow.alpha = 0.5;
                        glow.eventMode = "none";
                        pn.node.addChildAt(glow, 0);
                        startGlow = glow;
                    }
                }
                // бродячие отряды (просил юзер): охрана данжей + охранники
                // мостов — персонажи мира на спрайтшитах своих стихий;
                // позиция берётся из состояния забега (переживает выход
                // в данж и перезаход), маршруты — из карты
                squads = [];
                const spawnSquads = (defs, kind) => {
                    for (let i = 0; i < defs.length; i++) {
                        const d = defs[i];
                        const key = kind === "cave"
                            ? "cave:" + d.cave + ":" + i
                            : kind === "wild"
                                ? "wild:" + d.elem + ":" + i
                                : kind + ":" + i;
                        const st = G.world.wander[key];
                        if (!st || !st.alive) continue;
                        const s = {
                            kind, key, d, st, wp: 0, path: null, aggro: false,
                            repath: 0, id: null,
                            enc: kind === "cave" ? wanderEnc(d, i)
                                : kind === "wild" ? st.enc
                                : guardEncOf(d.elem),
                        };
                        if (!s.enc) continue; // данж/стихия ещё без отрядов
                        s.elem = globalThis.GAME_DATA.ENCOUNTERS[s.enc].elem;
                        const made = makeSquadNode(s);
                        s.sprite = made.sprite;
                        s.shadow = made.shadow;
                        s.sheetRef = made.sheet; // W86: ключ листа для тестов
                        s.sprite.position.set(st.x, st.y);
                        s.sprite.zIndex = st.y;
                        placeShadow(s.shadow, s.sprite, st.x, st.y);
                        objLayer.addChild(s.shadow);
                        objLayer.addChild(s.sprite);
                        s.id = characters.spawn({
                            x: st.x, y: st.y, sprite: s.sprite,
                            anims: made.sheet.animations,
                            speed: WAND_SPEED, fps: made.sheet.fps,
                            halfW: 7, halfH: 5,
                        });
                        ECS.addComponent(world, s.id, "ctrlVI", 0);
                        ECS.addComponent(world, s.id, "ctrlVJ", 0);
                        addSquadLabel(s);
                        squads.push(s);
                    }
                };
                if (map.wanderers) spawnSquads(map.wanderers, "cave");
                if (map.bridgeGuards) spawnSquads(map.bridgeGuards, "bridge");
                if (map.decayGuards) spawnSquads(map.decayGuards, "decay");
                if (map.wildSpawns) spawnSquads(map.wildSpawns, "wild");
                // охотничьи монстры ратуши (побочные квесты, W40): живут
                // в G.world.wander с ключами "wild:q<город>", маршрут
                // вокруг города — в состоянии (st.route). Спрайт с красным
                // свечением (пульс)
                for (const a of ((globalThis.GAME_SIDEQ
                    && globalThis.GAME_SIDEQ.stateOf(G).active) || [])) {
                    if (a.type !== "hunt" || !a.mobKey) continue;
                    const key = a.mobKey;
                    const st = G.world.wander[key];
                    if (!st || !st.alive) continue;
                    const s = { kind: "wild", key,
                        d: { route: st.route || [] }, st,
                        wp: 0, path: null, aggro: false, repath: 0, id: null,
                        enc: st.enc };
                    s.elem = globalThis.GAME_DATA.ENCOUNTERS[s.enc].elem;
                    const made = makeSquadNode(s);
                    s.sprite = made.sprite;
                    s.shadow = made.shadow;
                    s.sheetRef = made.sheet; // W86: ключ листа для тестов
                    s.sprite.position.set(st.x, st.y);
                    s.sprite.zIndex = st.y;
                    placeShadow(s.shadow, s.sprite, st.x, st.y);
                    // красное свечение ВОКРУГ спрайта (W67, юзер): копия
                    // спрайта чуть больше ПОД спрайтом — светится кромка
                    // силуэта, а не тень-эллипс под ногами; кадр анимации
                    // и позицию копирует тик update
                    s.glow = new PIXI.Sprite(made.sprite.texture);
                    s.glow.anchor.set(0.5, 1);
                    s.glow.scale.set(0.375 * 1.24);
                    s.glow.tint = 0xff4a30;
                    s.glow.blendMode = "add";
                    s.glow.alpha = 0.5;
                    s.glow.eventMode = "none";
                    s.glow.position.set(st.x, st.y);
                    s.glow.zIndex = st.y - 0.4;
                    objLayer.addChild(s.glow);
                    objLayer.addChild(s.shadow);
                    objLayer.addChild(s.sprite);
                    s.id = characters.spawn({
                        x: st.x, y: st.y, sprite: s.sprite,
                        anims: made.sheet.animations,
                        speed: WAND_SPEED, fps: made.sheet.fps,
                        halfW: 7, halfH: 5,
                    });
                    ECS.addComponent(world, s.id, "ctrlVI", 0);
                    ECS.addComponent(world, s.id, "ctrlVJ", 0);
                    addSquadLabel(s);
                    squads.push(s);
                }
                // мировые боссы (W136): восстановление на карте из сейва
                // (сидят на точке или летят; убитые — alive:false, не встают)
                if (G.world.wander) {
                    for (const k of Object.keys(G.world.wander)) {
                        if (String(k).indexOf("boss:") !== 0) continue;
                        const st = G.world.wander[k];
                        if (!st || !st.alive) continue;
                        spawnBossSquad(st, k);
                    }
                }
                // жёлтые свечения городов-адресатов писем (пул по городам,
                // видимость/пульс — в update по GAME_SIDEQ.glowCities)
                poiGlows = map.pois
                    .filter((p) => p.kind === "town" || p.kind === "capital")
                    .map((p) => {
                        const g = new PIXI.Graphics();
                        // под размер города (W41: спрайты ×1.5, было 96×26)
                        g.ellipse(0, 0, 144, 39);
                        g.fill({ color: 0xd8b62a, alpha: 0.3 });
                        g.visible = false;
                        g.zIndex = (p.gy + 1) * TS - 1; // под узлом города
                        objLayer.addChild(g);
                        return { key: p.gx + ":" + p.gy, x: (p.gx + 0.5) * TS,
                            y: (p.gy + 1) * TS - 6, node: g };
                    });
                worldContainer.addChild(layer);

                // герой — лист по стихии забега (Рост — эльф, Сила — гоблин)
                ctx.heroSheet = ctx.heroSheets[G.elem] || ctx.heroSheets.strength;
                const sprite = new PIXI.AnimatedSprite(ctx.heroSheet.animations.walk_front, false);
                sprite.anchor.set(0.5, 1);
                sprite.scale.set(0.375); // 96×96 — крупнее (просил юзер)
                sprite.zIndex = hp.y; // y-sort: герой между зданиями/арками
                heroSprite = sprite;
                heroId = characters.spawn({
                    x: hp.x, y: hp.y, sprite, anims: ctx.heroSheet.animations,
                    speed: HERO_SPEED, fps: ctx.heroSheet.fps,
                    // (W49, юзер) коллайдер «ног» УЖЕ (8×6px, было 14×10):
                    // щели между валунами скал визуально есть, а широкий
                    // короб цеплял углы клеток и не пускал героя в
                    // 1-клеточные проходы (у отрядов мира свой короб —
                    // они ходят по BFS-клеткам и не застревают)
                    halfW: 4, halfH: 3,
                });
                ECS.addComponent(world, heroId, "ctrlVI", 0);
                ECS.addComponent(world, heroId, "ctrlVJ", 0);
                // тень под героем (просил юзер): эллипс на точке ног
                // W223: размер и место — по кадру листа героя (placeShadow)
                heroShadow = new PIXI.Graphics();
                placeShadow(heroShadow, sprite, hp.x, hp.y);
                objLayer.addChild(heroShadow);
                objLayer.addChild(sprite);
                // стрелка к цели активного задания (W31): позицию/направление
                // обновляет update(); включение — чекбокс в окне задания
                // (G.settings.questArrow, по умолчанию включена).
                // (W45, юзер) зелёная — раньше была жёлтой и сливалась со
                // стрелкой письма побочного квеста
                // W248: стрелки — спрайты (эмаль в золотой/железной оправе,
                // Flow) вместо треугольников Graphics; нарисованы остриём
                // вправо, поворот — rotation, как раньше
                questArrow = makeArrow("arrow_quest.png");
                questArrow.visible = false;
                questArrow.zIndex = hp.y - 0.25; // W249: за героем (над его тенью)
                objLayer.addChild(questArrow);
                // стрелки побочных квестов ратуши (W40): красная — к
                // охотничьему монстру, жёлтая — к городу-адресату письма.
                // Позиции/направления — в update (по GAME_SIDEQ.arrowTargets)
                sideArrows = {};
                for (const [name, tex] of [
                    ["red", "arrow_hunt.png"], ["yellow", "arrow_letter.png"]]) {
                    const a = makeArrow(tex);
                    a.visible = false;
                    a.zIndex = hp.y - 0.25;
                    objLayer.addChild(a);
                    sideArrows[name] = a;
                }
                worldContainer.visible = true;
                camera.follow({
                    get x() { return heroId !== null ? COMPONENTS.positionX[heroId] : hp.x; },
                    get y() { return heroId !== null ? COMPONENTS.positionY[heroId] : hp.y; },
                }, 8);
                camera.setBounds({ x: 0, y: 0, width: map.w * TS, height: map.h * TS });
                // БЕЗ зума (просил юзер): тайлы 32px в натуральную величину;
                // камера общая со сценами данжа (там 1.3125) — сбрасываем
                camera.setZoom(1);
                camera.centerOn(hp.x, hp.y);
                // применить трансформ камеры до первого тика и собрать
                // чанки экрана (первый кадр сцены — уже с миром)
                camera.update({ deltaMS: 16.7 });
                updateChunks();
                updatePoiVisibility();
                drawFog(); // W176: покрыть неоткрытые клетки экрана
                uiHud = buildHud();
                ctx.ui.addChild(uiHud);
                // W94 (юзер): новая игра входит под играющим «прожигом» —
                // тот же переход, что и спуск в подземелье (W60), запускает
                // выбор героя. Эффект живёт на общей подложке ctx.ui и
                // переживает смену сцены; вход мира только ПОДНИМАЕТ его
                // над своим HUD (сцена сменилась под играющим кольцом) и
                // снимает флаг. В остальных входах в мир эффекта нет
                {
                    const FX = globalThis.GAME_FX;
                    if (FX && FX.available && G.world.ringUp) {
                        G.world.ringUp = false;
                        for (const h of FX.live)
                            if (h.sprite && !h.sprite.destroyed
                                && h.sprite.parent === ctx.ui
                                && h.inst.meta && h.inst.meta.name === "Burn away")
                                ctx.ui.addChild(h.sprite); // наверх, над HUD
                    }
                }
                // квест-диалоги: анонс нового задания / окно незабранной
                // награды (открываются поверх мира, герой стоит)
                globalThis.GAME_QUESTS.onSceneEnter(ctx);
                // награда побочного квеста ратуши (W40 → W54, юзер):
                // инфоокно «поручение выполнено» — что сделал герой
                // (победил разбойника / доставил письмо) + строка награды
                trySideNote();
            },
            exit() {
                worldLock = false;
                // W233: луч компаса не догорел — компас всё равно потрачен
                if (compassFx) {
                    compassFx = null; // узел уходит вместе со слоем сцены
                    G.compass = Math.max(0, (G.compass || 0) - 1);
                }
                starGate = null; // узел входа уходит вместе со слоем сцены
                if (heroId !== null) {
                    G.world.heroPos = { x: COMPONENTS.positionX[heroId], y: COMPONENTS.positionY[heroId] };
                }
                globalThis.GAME_QUESTS.forcedClose(ctx); // диалог не сиротеет
                globalThis.GAME_EQUIP.close(); // окно снаряжения (W253) — тоже
                SIX.close(true); // W396: поражение и концовку (W397) покажет
                ENDING.stop();   // следующий вход в мир
                burning = null; // узлы пожара и пламени уходят со слоем сцены
                sixBreath = null;
                // забег сохраняется и из мира (вход в пещеру/меню/настройки)
                if (G.saveRun) G.saveRun();
                // неактивные чанки (лежат в кэше, но не в layer) — вручную,
                // вместе с их спрайтами в y-sort слое; активные разрушит
                // layer.destroy вместе со сценой
                if (chunkCache) {
                    for (const [, ch] of chunkCache)
                        if (!ch.active) {
                            ch.node.destroy({ children: true });
                            for (const o of ch.objs) o.destroy();
                        }
                    chunkCache = null;
                }
                chunkHolder = null;
                chunkRect = "";
                mapFrame = null;
                objLayer = null;
                fxLayer = null;
                skyLayer = null; // W208: тени уходят со слоем сцены
                bossShadows = [];
                omenBlur = null; // фильтр — новый на следующий вход
                poiNodes = null;
                towerFlags = []; // W225: меши флагов ушли со слоем сцены
                cityFx = []; // W226: украшения городов ушли со слоем сцены
                caveFx = []; // W227: украшения входов ушли со слоем сцены
                for (const S of Object.values(sites)) { // места с окном — туда же
                    S.fx = [];
                    S.nodes = null;
                    S.near = null;
                }
                portalBusy = false;
                globalThis.GAME_ALCHEMY.close(); // окна мест не переживают выход
                globalThis.GAME_CACHE.close(true);
                globalThis.GAME_ENCHANT.close(true);
                globalThis.GAME_PORTAL.close(); // выбор столицы (W436) — тоже
                pileNodes = null; // W199: узлы кучек ушли со слоем сцены
                resNodes = null; // W200: узлы ресурсов ушли со слоем сцены
                if (heroId !== null) { characters.remove(heroId); heroId = null; }
                heroShadow = null;
                heroSprite = null;
                questArrow = null; // уходит вместе со слоем сцены
                worldTerr = null;
                terrStats = null;
                woodStats = null;
                swampStats = null;
                roadStats = null;
                path = null;
                // отряды — полноценные сущности characters: снять с ECS и
                // вернуть позиции в сейв-состояние (узлы уйдут со слоем)
                for (const s of squads) {
                    if (s.id !== null) {
                        s.st.x = COMPONENTS.positionX[s.id];
                        s.st.y = COMPONENTS.positionY[s.id];
                        characters.remove(s.id);
                    }
                }
                squads = [];
                hideSquadTip();
                floaties = [];
                if (layer) { layer.destroy({ children: true }); layer = null; }
                if (uiHud) { uiHud.destroy({ children: true }); uiHud = null; }
                // W396: все города сожжены — забег снят, как после проигрыша
                if (runLost) {
                    runLost = false;
                    globalThis.GAME_META.clearRun();
                    G.resetRun(G.starterId, G.starterDeck);
                }
                // W176/W177: ссылки тумана сгоревшего слоя не держим;
                // текстуры (мягкое покрытие и холст мини-карты) — в утиль,
                // destroy слоя их не трогает
                if (fogSoft && fogSoft.tex) fogSoft.tex.destroy(true);
                if (fogMini && fogMini.tex) fogMini.tex.destroy(true);
                fogSeen = null; fogG = null; fogSoft = null; fogMini = null;
                fogStats = null; fogCell = ""; fogWin = null;
                worldContainer.visible = false;
            },
            update(ticker) {
                if (heroId === null || !uiHud) return;
                const hx = COMPONENTS.positionX[heroId], hy = COMPONENTS.positionY[heroId];
                // W176: туман войны — новая клетка героя открывает круг
                // обзора и перерисовывает покрытие (покрытие зависит от
                // камеры — обновляем и при возврате по старым клеткам)
                {
                    const gx = Math.floor(hx / TS), gy = Math.floor(hy / TS);
                    const key = gx + ":" + gy;
                    if (key !== fogCell) {
                        fogCell = key;
                        if (fogSeen) {
                            revealFog(gx, gy);
                            drawFog();
                        }
                    } else if (fogSeen && fogViewStale()) drawFog();
                }
                // W182 (юзер): наблюдательная башня — подход ближе ~3 клеток
                // к её центру ОДИН РАЗ открывает карту радиусом ~28 клеток:
                // характерный сигнал + надпись, факт — в G.world.towers
                // (переживает перезапуск, повторно башня молчит)
                if (fogSeen && G.world.towers && G.world.map) {
                    for (const p of G.world.map.pois) {
                        if (p.kind !== "tower") continue;
                        const key = p.gx + ":" + p.gy;
                        if (G.world.towers[key]) continue;
                        // центр футпринта 3×3 (якорь — нижняя средняя клетка)
                        const cx = (p.gx + 0.5) * TS, cy = (p.gy - 0.5) * TS;
                        if (Math.hypot(cx - hx, cy - hy) > TS * TOWER_TRIGGER)
                            continue;
                        G.world.towers[key] = 1;
                        revealFog(p.gx, p.gy - 1, TOWER_REVEAL_R);
                        drawFog();
                        if (ctx.sfx) ctx.sfx("lvlUp"); // сигнал дозорной башни
                        floatText(GAME_LOC.t("world.tower.open"), cx, cy,
                            0xcfe0ea);
                        break;
                    }
                }
                // дом алхимика, тайник, мастерская — подход открывает окно
                for (const kind in sites) siteTick(kind, hx, hy);
                // W199 (юзер): кучки золота — подход ближе клетки собирает
                // заготовленные 1–5 золота (W366: было 1–3; сумма кинута при генерации,
                // переживает сейв): звон монет, всплывающая сумма, факт —
                // в G.world.goldTaken (перезапуск кучку не возвращает).
                // Расстояние — до прямоугольника 2×1 клеток (можно зайти
                // и НА кучку: проход она не блокирует)
                if (pileNodes && pileNodes.length) {
                    for (const pn of pileNodes) {
                        const p = pn.p;
                        const dx = Math.max(p.gx * TS - hx, 0,
                            hx - (p.gx + 2) * TS);
                        const dy = Math.max(p.gy * TS - hy, 0,
                            hy - (p.gy + 1) * TS);
                        if (Math.hypot(dx, dy) > TS) continue;
                        G.world.goldTaken[p.gx + ":" + p.gy] = 1;
                        G.gold += p.amount;
                        objLayer.removeChild(pn.node);
                        pn.node.destroy({ children: true });
                        pileNodes = pileNodes.filter((q) => q !== pn);
                        if (ctx.sfx) ctx.sfx("coins");
                        floatText(GAME_LOC.t("obj.goldFound", { n: p.amount }),
                            (p.gx + 1) * TS, (p.gy + 1) * TS, 0xf0c96a);
                        if (G.saveRun) G.saveRun();
                        break;
                    }
                }
                // W200 (юзер): ресурсы стихий — подход ближе клетки
                // собирает 1 ресурс этой стихии (G.resources, HUD мира
                // обновляется сам): звук добычи, всплывающая строка,
                // факт — в G.world.resTaken (перезапуск не возвращает).
                // Расстояние — до клетки 1×1 (можно зайти и НА ресурс:
                // проход он не блокирует)
                if (resNodes && resNodes.length) {
                    for (const rn of resNodes) {
                        const p = rn.p;
                        const dx = Math.max(p.gx * TS - hx, 0,
                            hx - (p.gx + 1) * TS);
                        const dy = Math.max(p.gy * TS - hy, 0,
                            hy - (p.gy + 1) * TS);
                        if (Math.hypot(dx, dy) > TS) continue;
                        G.world.resTaken[p.gx + ":" + p.gy] = 1;
                        if (!G.resources) G.resources = {};
                        G.resources[p.elem] = (G.resources[p.elem] || 0) + 1;
                        objLayer.removeChild(rn.node);
                        rn.node.destroy({ children: true });
                        resNodes = resNodes.filter((q) => q !== rn);
                        if (ctx.sfx) ctx.sfx("mine"); // добыча ресурса
                        floatText(GAME_LOC.t("obj.resFound",
                            { name: GAME_LOC.t("elem." + p.elem) }),
                            (p.gx + 0.5) * TS, (p.gy + 1) * TS, 0xf3e6c2);
                        if (G.saveRun) G.saveRun();
                        break;
                    }
                }
                if (ctx.footstep) ctx.footstep(hx, hy); // шаги героя (W34)
                // (W49) остывание входа в город после выхода — убывающий
                // счётчик МС (тиком здесь), НЕ метка performance.now():
                // та в сейве после перезапуска блокировала бы до конца
                // сессии (ловушка W22 у ladderCoolMs)
                if (G.world.cityCoolMs > 0)
                    G.world.cityCoolMs -= ticker.deltaMS;
                // чанки экрана + запас (пересобираются только при выходе
                // камеры за набор) и видимость POI (просил юзер: рисуется
                // только экран плюс запас, остальное — когда доедет)
                updateChunks();
                updatePoiVisibility();
                placeShadow(heroShadow, heroSprite, hx, hy); // разворот — свой ряд листа
                if (heroSprite) heroSprite.zIndex = hy;
                trySideNote(); // W249: отложенное окно поручения
                // стрелка задания (W31): у героя, в сторону цели; у самой
                // цели и при открытом диалоге приглушена/скрыта
                if (questArrow) {
                    const qa = (G.settings && G.settings.questArrow !== false)
                        && !(ctx.questModal || 0)
                        ? globalThis.GAME_QUESTS.arrowTarget(G, { x: hx, y: hy })
                        : null;
                    if (qa) {
                        const dx = qa.x - hx, dy = qa.y - hy;
                        const d = Math.hypot(dx, dy) || 1;
                        const r = 48 + 4 * Math.sin(performance.now() / 280);
                        questArrow.visible = true;
                        questArrow.position.set(hx + dx / d * r, hy + dy / d * r - 30);
                        questArrow.rotation = Math.atan2(dy, dx);
                        questArrow.alpha = d > TS * 2.5 ? 0.95 : 0.45;
                        questArrow.zIndex = hy - 0.25; // W249 (юзер): за спрайтом героя
                    } else questArrow.visible = false;
                }
                // W233: луч Лучевого компаса (5 с) и вход «Путь звезды»,
                // если квест открылся прямо в мире (награда q6 у входа)
                tickCompass(ticker.deltaMS / 1000);
                if (!starGate) ensureStarGate(hx, hy);
                // стрелки побочных квестов ратуши (W40): красная — ближайший
                // живой охотничий монстр, жёлтая — город-адресат письма;
                // скрыты при модальном диалоге; свой чекбокс — в окне
                // поручения (G.settings.sideqArrow, W45: отдельно от
                // сюжетной стрелки)
                if (sideArrows) {
                    const on = (G.settings && G.settings.sideqArrow !== false)
                        && !(ctx.questModal || 0);
                    const tgts = on && globalThis.GAME_SIDEQ
                        ? globalThis.GAME_SIDEQ.arrowTargets(G) : [];
                    for (const name of ["red", "yellow"]) {
                        const a = sideArrows[name];
                        const near = tgts.filter((t) => t.color === name)
                            .sort((p, q) => Math.hypot(p.x - hx, p.y - hy)
                                - Math.hypot(q.x - hx, q.y - hy))[0];
                        if (near) {
                            const dx = near.x - hx, dy = near.y - hy;
                            const d = Math.hypot(dx, dy) || 1;
                            const r = 48 + 4 * Math.sin(performance.now() / 280);
                            a.visible = true;
                            a.position.set(hx + dx / d * r, hy + dy / d * r - 30);
                            a.rotation = Math.atan2(dy, dx);
                            a.alpha = d > TS * 2.5 ? 0.95 : 0.45;
                            a.zIndex = hy - 0.25;
                        } else a.visible = false;
                    }
                }
                // жёлтые свечения городов-адресатов писем (W40): пульс
                if (poiGlows.length) {
                    const lit = globalThis.GAME_SIDEQ
                        ? globalThis.GAME_SIDEQ.glowCities(G) : [];
                    for (const g of poiGlows) {
                        const on = lit.includes(g.key);
                        g.node.visible = on;
                        if (on) g.node.alpha = 0.62 + 0.3
                            * Math.sin(performance.now() / 300);
                    }
                }
                // жёлтое свечение стартового города (W67, юзер): пульс,
                // после входа в него — никогда больше
                if (startGlow) {
                    if (G.world.startCitySeen || startGlow.destroyed)
                        startGlow = null;
                    else startGlow.alpha = 0.5 + 0.2
                        * Math.sin(performance.now() / 300);
                }
                // скорость по дорогам (просил юзер): дорога и мост дают
                // ×1.2 к обычному шагу — переключается клеткой под ногами
                {
                    const t = G.world.map.ter[
                        Math.floor(hy / TS) * G.world.map.w + Math.floor(hx / TS)];
                    // W264: Сапоги древних — +10 % (бонус надетых вещей)
                    COMPONENTS.ctrlSpeed[heroId] =
                        (t === T.ROAD || t === T.BRIDGE ? ROAD_SPEED : HERO_SPEED)
                        * (1 + globalThis.GAME_EQUIP.bonus(G.equip, "speed"));
                }
                // мини-карта: угол прижат к краю окна (letterbox), маркер
                // героя живёт вместе с ним (пульс)
                {
                    const mini = uiHud.userData.mini;
                    const hint = uiHud.userData.hint;
                    if (mini && G.world.map) {
                        mini.fit();
                        // W249: подсказка управления внизу не уходит под
                        // крупную мини-карту (M): центр — левее её края
                        if (hint) hint.x = Math.min(960,
                            mini.box.x - 20 - hint.width / 2);
                        mini.dot.position.set(
                            hx / (G.world.map.w * TS) * mini.MW,
                            hy / (G.world.map.h * TS) * mini.MH);
                        mini.dot.scale.set(1 + 0.25 * Math.sin(performance.now() / 250));
                    } else if (hint) hint.x = 960; // W353: мини-карта выключена
                }

                // краевые элементы HUD прижаты к краям ОКНА по горизонтали
                // (просил юзер): при окне шире/уже 16:9 letterbox-полосы
                // канваса UI отодвигали золото/карточку героя и настройки
                // от краёв к центру — позиции пересчитываются каждый кадр
                // от реального размера экрана (как у мини-карты выше).
                // Вертикаль не трогаем — по горизонтали только (спека)
                {
                    const lt = ctx.ui.toLocal({ x: 0, y: 0 });
                    const rt = ctx.ui.toLocal({
                        x: ctx.app.screen.width, y: 0 });
                    const ud = uiHud.userData;
                    // панель героя/ресурсов — у левого верхнего угла окна
                    // (вся начинка — дети панели, включая счётчик дней
                    // (W122), едет вместе с ней)
                    ud.panel.position.set(lt.x, 0);
                    ud.settingsBtn.position.set(rt.x - 81, 66);
                    ud.equipBtn.position.set(rt.x - 81 - EQUIP_DX, 66);
                    // плавное увеличение карты героя при наведении на
                    // кружок в кольце (W120): лерп alpha/масштаба к цели
                    ud.heroA += (ud.heroT - ud.heroA) * 0.22;
                    if (ud.heroA < 0.004) ud.heroA = 0;
                    const he = ud.heroA * ud.heroA * (3 - 2 * ud.heroA);
                    ud.heroFull.alpha = he;
                    ud.heroFull.scale.set(0.45 + 0.55 * he);
                    ud.heroName.alpha = 1 - he; // подпись не ложится на карту
                }
                // дни открытого мира (W60, юзер): тикают ТОЛЬКО здесь —
                // 20 секунд реального времени = 1 день; бой/город/подземелье/
                // меню счётчик не двигают (update мира не выполняется)
                const dayWas = daysAcc;
                daysAcc += ticker.deltaMS / 1000;
                // W208: за OMEN_SEC до спавна мировых боссов — их тень
                if (dayWas < DAY_SEC - OMEN_SEC && daysAcc >= DAY_SEC - OMEN_SEC)
                    bossOmenTick();
                if (daysAcc >= DAY_SEC) {
                    daysAcc -= DAY_SEC;
                    G.days = (G.days || 0) + 1;
                    uiHud.userData.dayT.text = String(G.days);
                    bossDayTick(); // мировые боссы: спавн раз в 10 дней по очереди, уход (W136/W209)
                }
                updateBossShadows(ticker.deltaMS / 1000);
                tickFire(ticker.deltaMS / 1000); // W396: горящий город
                tickTowerFlags(); // W225: флаги наблюдательных башен вьются
                CFX.tick(cityFx); // W226: живые города (только видимые)
                CFX.tick(caveFx); // W227: живые входы подземелий (только видимые)
                for (const kind in sites) CFX.tick(sites[kind].fx); // места с окном (только видимые)

                // всплывающие подписи («Скоро…») — вверх и растворение
                for (let i = floaties.length - 1; i >= 0; i--) {
                    const f = floaties[i];
                    f.t += ticker.deltaMS / 1000;
                    f.node.y -= ticker.deltaMS * 0.03;
                    f.node.alpha = Math.max(0, 1 - f.t / 1.4);
                    if (f.t > 1.4) { f.node.destroy(); floaties.splice(i, 1); }
                }

                // панель-подсказка на отряде следует за ним (камера едет);
                // отряд скрылся/умер — тутип закрыт
                if (tip) {
                    if (!squads.includes(tip.squad) || !tip.squad.st.alive
                        || ctx.questModal) hideSquadTip();
                    else placeSquadTip();
                }

                // скорость анимаций из настроек (0..10; 5 = скорость листа) —
                // живая, как в бою и подземелье (просил юзер)
                COMPONENTS.animationSpeed[heroId] = (ctx.heroSheet.animationSpeed || 0.2)
                    * Math.max(0.25, ((G.settings && G.settings.animSpeed) ?? 6) / 6);

                // Эскейп закрывает квест-диалог его кнопкой (просил юзер —
                // дублирование кнопок «выход» меню на клавишу); окно
                // «поручение выполнено» (W54) — своей кнопкой, затем окно
                // поручения (W45) — кнопкой «Уйти»
                if (ctx.input.wasPressed("Escape") && (ctx.questModal || 0) > 0) {
                    if (ENDING.esc()) {
                        // W397: концовка — сразу к закрытой книге, затем кнопка
                    } else if (SIX.close()) {
                        // W396: окно поражения — как его кнопка
                        if (heroId === null) return; // ушли в меню
                    } else if (globalThis.GAME_ALCHEMY.close()) {
                        // окно «Алхимия» (W254) закрыто — как «Уйти»
                    } else if (globalThis.GAME_CACHE.close()) {
                        // окно тайника (W264) закрыто — как «Уйти»/«Забрать»
                    } else if (globalThis.GAME_ENCHANT.close()) {
                        // окно мастерской (W436) закрыто — как «Уйти»/«Забрать»
                    } else if (globalThis.GAME_PORTAL.close()) {
                        // выбор столицы (W436) закрыт — портал не потрачен
                    } else if (globalThis.GAME_EQUIP.close()) {
                        // окно снаряжения (W253) закрыто — остальное не трогаем
                    } else if (globalThis.GAME_SIDEQ
                        && globalThis.GAME_SIDEQ.closeComplete()) {
                        // окно завершения закрыто — остальное не трогаем
                    } else if (!globalThis.GAME_QUESTS.tap()
                        && globalThis.GAME_SIDEQ) {
                        globalThis.GAME_SIDEQ.closeReview();
                    }
                }

                // M — режим мини-карты по кругу (W353): обычная → крупная
                // вдвое → без мини-карты (просил юзер волна 15; W353)
                if (ctx.input.wasPressed("KeyM"))
                    setMiniMode(miniMode === 1 ? 2 : miniMode === 2 ? 3 : 1);

                // C — колода/коллекция (W60, юзер): как клик по карте героя
                if (ctx.input.wasPressed("KeyC") && !(ctx.questModal > 0)
                    && !worldLock) {
                    if (ctx.sfx) ctx.sfx();
                    G.uiReturn = "world";
                    scenes.go("deck");
                }
                // I — снаряжение (W253): открыть/закрыть, как медальон HUD
                if (ctx.input.wasPressed("KeyI"))
                    globalThis.GAME_EQUIP.toggleKey(ctx, !(ctx.questModal > 0) && !worldLock,
                        { use: equipUse }); // W264: портал из ячейки пояса

                // квест-диалог открыт (модальный) — герой стоит и не входит
                // в пещеры, пока окно не закрыто
                if (ctx.questModal || worldLock) {
                    setHeroAxes(0, 0);
                    path = null;
                } else {
                    // ведение по пути (как в подземелье: клавиши главнее)
                    if (path && (charInput.ix || charInput.iy)) path = null;
                    if (path && !path.length) path = null;
                    if (path) {
                        const dx = path[0].x - hx, dy = path[0].y - hy;
                        if (Math.hypot(dx, dy) < 5) {
                            const last = path.length === 1 ? path[0] : null;
                            path.shift();
                            if (!path.length) {
                                if (last) {
                                    COMPONENTS.positionX[heroId] = last.x;
                                    COMPONENTS.positionY[heroId] = last.y;
                                }
                                path = null;
                            }
                        }
                    }
                    if (path) {
                        const dx = path[0].x - hx, dy = path[0].y - hy;
                        const d = Math.hypot(dx, dy) || 1;
                        setHeroAxes(dx / d, dy / d);
                    } else {
                        setHeroAxes(charInput.ix, charInput.iy);
                    }
                }

                uiHud.userData.goldT.text = String(G.gold);
                // ресурсы стихий в HUD (W40) — числа каждый кадр
                for (const e of globalThis.GAME_SIDEQ.RES_ELEMS)
                    uiHud.userData.resT[e].text = String(G.resources[e] || 0);

                // (W46, юзер) иконки квестов в HUD — синхронизация по кадрам:
                // руна видна только с ВЗЯТЫМ квестом (announced ставит
                // «Принять» в диалоге Глома), кнопка поручения — в своём
                // постоянном слоте правее (не двигаем: позиция иконок
                // не зависит от состояния квестов)
                {
                    const qud = uiHud.userData;
                    const qOn = !!(G.quests && G.quests.active
                        && G.quests.announced);
                    const sq = globalThis.GAME_SIDEQ
                        && globalThis.GAME_SIDEQ.stateOf(G);
                    qud.qRune.visible = qOn;
                    qud.qSide.visible = !!(sq && sq.active
                        && sq.active.length);
                    // W233: Лучевой компас — пока есть хоть один
                    const nComp = G.compass || 0;
                    qud.qComp.visible = nComp > 0;
                    if (qud.compN.text !== String(nComp))
                        qud.compN.text = String(nComp);
                }

                // W229: прощание дракона после победы — до контактов отрядов,
                // чтобы диалог не перебивался новой встречей с тем же боссом
                maybeDragonFarewell();
                maybeSixWindow(); // W396: концовка или поражение
                // W233: окно нового задания «Путь звезды» — после прощания
                // второго дракона (и прочих окон), один раз
                if (G.quests && G.quests.notice && !G.world.bossFarewell
                    && !ctx.questModal && !worldLock)
                    globalThis.GAME_QUESTS.showNotice(ctx);

                // ── бродячие отряды: патруль, погоня, касание — бой ────────
                // (просил юзер). Ходят по сетке 4 направлениями: BFS-путь
                // ведём виртуальными осями ctrlVI/VJ — контроллер characters
                // сам двигает отряд, играет walk_* и разворачивает его
                // (как героя). Пока открыт квест-диалог или отряды
                // заморожены тестами (wanderFreeze) — стоят
                if (!ctx.questModal && !G.world.wanderFreeze
                    && !window.__wanderFreezeAll && squads.length) {
                    for (const s of squads) {
                        const sx = COMPONENTS.positionX[s.id],
                            sy = COMPONENTS.positionY[s.id];
                        s.st.x = sx; s.st.y = sy; // сейв-состояние живёт с ним
                        placeShadow(s.shadow, s.sprite, sx, sy);
                        if (s.enc === SIX.ENC) sixLift(s); // W396
                        // красное свечение охотничьего монстра (W67, юзер):
                        // копия спрайта ВОКРУГ него — кадр анимации и позиция
                        // следом за спрайтом, альфа пульсирует. W257 (юзер):
                        // у драконов-боссов свечение горит только в погоне
                        // (s.hunt — прошлый кадр), загорается и гаснет плавно
                        if (s.glow) {
                            s.glow.texture =
                                s.sprite.textures[s.sprite.currentFrame];
                            s.glow.position.set(sx, sy);
                            s.glow.zIndex = sy - 0.4;
                            let ga = 0.45 + 0.25
                                * Math.sin(performance.now() / 260);
                            if (s.kind === "boss") {
                                const gk = s.glowK || 0;
                                s.glowK = gk + ((s.hunt ? 1 : 0) - gk)
                                    * Math.min(1, ticker.deltaMS / 180);
                                if (s.glowK < 0.005) s.glowK = 0;
                                ga *= s.glowK;
                            }
                            s.glow.alpha = ga;
                            s.glow.visible = ga > 0.005;
                        }
                        const dHero = Math.hypot(hx - sx, hy - sy);
                        // касание отряда — бой (как соприкосновение
                        // с противником в самом подземелье). После
                        // «Убежать»/поражения 3с бой не начинается
                        // (просил юзер волна 15 — успеть отбежать)
                        // W396: Шестиглавый крупнее — касание шире
                        const six = s.enc === SIX.ENC;
                        const reach = six ? SIX_REACH : TS * 0.85;
                        if (six) {
                            if (s.touch && dHero > reach + TS * 1.5) s.touch = false;
                            if (s.st.calm && dHero > WAND_AGGRO * 2.6) s.st.calm = false;
                        }
                        if (dHero < reach && !s.touch
                            && performance.now() >= (G.world.battleCool || 0)) {
                            // W229: дракон сначала говорит, а не бьёт сразу;
                            // отказавший/прощающийся дракон (peaceful) больше
                            // не вступает в контакт, пока улетает
                            if (s.kind === "boss") {
                                if (!s.st.peaceful) { dragonTalk(s); return; }
                            } else {
                                fightSquad(s); return;
                            }
                        }
                        // ── мировой босс в полёте (W136): прямая линия
                        // к цели, над препятствиями — позиция пишется
                        // напрямую (контроллер с осями 0 позицию не трогает);
                        // долетел — сел на точку (leaveDay = +5 дней) или
                        // улетел за край (alive:false, сцена снимет отряд)
                        // W396: над горящим городом — свой кадр
                        if (six && s.st.phase === "burn") {
                            sixBurnTick(s);
                            continue;
                        }
                        if (s.kind === "boss"
                            && (s.st.phase === "fly" || s.st.phase === "leave")) {
                            s.aggro = false;
                            // РЕАКЦИЯ НА ИГРОКА (спека W136): рядом —
                            // босс летит НА него прямым полётом (касание —
                            // диалог); ушёл — продолжает путь к точке/краю.
                            // W257: отказавший/прощающийся (peaceful) не
                            // гонится, после побега/поражения (battleCool)
                            // — тоже: раньше он догонял героя, «долетал»
                            // до него и садился телепортом на свою точку,
                            // а улетающий исчезал прямо у героя
                            const chase = !s.st.peaceful && !s.st.calm
                                && dHero < WAND_AGGRO * 2
                                && performance.now() >= (G.world.battleCool || 0);
                            s.hunt = chase;
                            const btx = chase ? hx : s.st.tx;
                            const bty = chase ? hy : s.st.ty;
                            const bdx = btx - sx, bdy = bty - sy;
                            const bd = Math.hypot(bdx, bdy);
                            const step = Math.max(BOSS_SPEED
                                * ticker.deltaMS / 1000, 1);
                            if (!chase && bd <= Math.max(step * 1.5, TS / 3)) {
                                if (s.st.phase === "fly") {
                                    s.st.x = s.st.tx; s.st.y = s.st.ty;
                                    if (six && s.st.city) sixArrive(s);
                                    else {
                                        s.st.phase = "sit";
                                        s.st.leaveDay = six
                                            ? Math.min((G.days || 0) + SIX.REST,
                                                s.st.born + SIX.STAY_MAX)
                                            : (G.days || 0) + 5;
                                    }
                                } else {
                                    s.st.alive = false;
                                    s.gone = true;
                                }
                            } else if (bd > 1) {
                                const k = Math.min(step, bd) / bd;
                                s.st.x = sx + bdx * k;
                                s.st.y = sy + bdy * k;
                            }
                            // W257 (юзер): машет крыльями в сторону полёта
                            bossAnim(s, bossFace(s, bdx, bdy));
                            COMPONENTS.positionX[s.id] = s.st.x;
                            COMPONENTS.positionY[s.id] = s.st.y;
                            COMPONENTS.ctrlVI[s.id] = 0;
                            COMPONENTS.ctrlVJ[s.id] = 0;
                            placeShadow(s.shadow, s.sprite, s.st.x, s.st.y);
                            s.sprite.position.set(s.st.x, s.st.y);
                            s.sprite.zIndex = s.st.y;
                            if (s.glow) {
                                s.glow.position.set(s.st.x, s.st.y);
                                s.glow.zIndex = s.st.y - 0.4;
                            }
                            continue;
                        }
                        // дистанция до СВОЕГО маршрута (ближайшая его точка) —
                        // поводок погони: преследуем, но недалеко от маршрута
                        let dRoute = Infinity;
                        for (const [gx, gy] of s.d.route) {
                            const dd = Math.hypot(
                                sx - (gx * TS + TS / 2),
                                sy - (gy * TS + TS / 2));
                            if (dd < dRoute) dRoute = dd;
                        }
                        // агро: герой близко, отряд не за поводком маршрута
                        // и до героя есть путь (через реку не гонимся);
                        // сорвать погоню — герой ушёл или отряд дошёл до края.
                        // Пока действует иммунитет после побега/поражения —
                        // новые погони не срываются (герой отходит в покое).
                        // У диких врагов обнаружение ВДВОЕ больше (просил
                        // юзер W29) — заметят и погонятся раньше стражей
                        const aggroR = (s.kind === "wild" || s.kind === "boss")
                            ? WAND_AGGRO * 2 : WAND_AGGRO;
                        const hgx = Math.floor(hx / TS), hgy = Math.floor(hy / TS);
                        const sgx = Math.floor(sx / TS), sgy = Math.floor(sy / TS);
                        const battleCool = performance.now() < (G.world.battleCool || 0)
                            || !!s.st.calm; // W396: «Отступить» — не гонится
                        const wasAggro = s.aggro;
                        if (!s.aggro && !battleCool && dHero < aggroR
                            && dRoute < WAND_LEASH
                            && bfsPath(sgx, sgy, hgx, hgy)) s.aggro = true;
                        else if (s.aggro && (dHero > aggroR * 1.4
                            || dRoute > WAND_LEASH)) s.aggro = false;
                        // бродячий монстр заметил героя (W34, юзер):
                        // сигнал «обнаружения», не чаще раза в 2.5с
                        if (s.aggro && !wasAggro && ctx.sfx
                            && performance.now() >= (G.world.alertCool || 0)) {
                            G.world.alertCool = performance.now() + 2500;
                            ctx.sfx("alert");
                        }
                        if (s.aggro) {
                            // погоня: путь к герою, пересчёт раз в 0.4с
                            // (герой бежит — маршрут перестраивается)
                            s.repath -= ticker.deltaMS;
                            if (!s.path || !s.path.length || s.repath <= 0) {
                                s.repath = 400;
                                s.path = bfsPath(sgx, sgy, hgx, hgy);
                            }
                        } else {
                            // патруль: к очередной точке маршрута; дойдя —
                            // следующая. Путь строится от клетки отряда
                            const wc = s.d.route[s.wp % s.d.route.length];
                            if (Math.hypot(wc[0] * TS + TS / 2 - sx,
                                wc[1] * TS + TS / 2 - sy) < TS / 3) {
                                s.wp = (s.wp + 1) % s.d.route.length;
                                s.path = null;
                            } else if (!s.path || !s.path.length) {
                                s.path = bfsPath(sgx, sgy, wc[0], wc[1]);
                                if (!s.path) {
                                    // точку отрезало (чужой отряд не бывает —
                                    // компонента общая): пропустить
                                    s.wp = (s.wp + 1) % s.d.route.length;
                                }
                            }
                        }
                        // ведение по пути: ось на очередную клетку пути
                        let vx = 0, vy = 0;
                        if (s.path && s.path.length) {
                            const t = s.path[0];
                            const dx = t.x - sx, dy = t.y - sy;
                            const d = Math.hypot(dx, dy) || 1;
                            if (d < 5) s.path.shift(); // клетка пройдена
                            const t2 = s.path[0];
                            if (t2) {
                                const dx2 = t2.x - sx, dy2 = t2.y - sy;
                                const d2 = Math.hypot(dx2, dy2) || 1;
                                vx = dx2 / d2; vy = dy2 / d2;
                            }
                        }
                        COMPONENTS.ctrlVI[s.id] = vx;
                        COMPONENTS.ctrlVJ[s.id] = vy;
                        // W257: дракон на своей точке — строка листа по ходу
                        // (стоя машет крыльями, не замирает), свечение — в погоне
                        if (s.kind === "boss") {
                            s.hunt = s.aggro;
                            bossAnim(s, bossFace(s, vx, vy));
                        }
                    }
                } else if (squads.length) {
                    for (const s of squads) {
                        COMPONENTS.ctrlVI[s.id] = 0;
                        COMPONENTS.ctrlVJ[s.id] = 0;
                    }
                }
                // W371: названия врагов — всегда над спрайтом (в т.ч. у
                // боссов в полёте и при заморозке отрядов)
                for (const s of squads) syncSquadLabel(s);
                // улетевшие за край мировые боссы — снять с карты (W136);
                // вернутся в следующем 10-дневном цикле, если не убиты
                for (let bi = squads.length - 1; bi >= 0; bi--) {
                    const bs = squads[bi];
                    if (!bs.gone) continue;
                    if (bs.id !== null) characters.remove(bs.id);
                    bs.sprite.destroy();
                    bs.shadow.destroy();
                    if (bs.glow) bs.glow.destroy();
                    if (bs.label) bs.label.destroy();
                    squads.splice(bi, 1);
                    // W201 (юзер): надпись «{name} покидает мир…» убрана —
                    // игрок не должен знать о поведении боссов
                }

                // арки подземелий — касание (диалог открыт — молчат).
                // Вход закрыт малой колодой или данж ещё впереди —
                // всплывает предупреждение (кулдаун 2.5с — без спама)
                if (!ctx.questModal && !worldLock && layer) {
                // W60 (юзер): герой вошёл во вход подземелья «Роща роста»,
                // а попал в столицу «Вечная Роща» — радиусы триггеров
                // перекрывались (город 1.3 клетки, пещера 0.85), и побеждал
                // ПЕРВЫЙ в списке POI. Теперь собираем всех подходящих и
                // входим в БЛИЖАЙШИЙ (ничья — пещера: её радиус жёстче,
                // герой целился именно в неё)
                // W233: помост Лестницы звезды — касание с любой стороны
                // (расстояние до прямоугольника помоста), факт находки — в
                // G.world.starGate.found. W238 (спека юзера): касание —
                // вход в подземелье «Путь звезды» (enterCave("star"),
                // колода от 42 карт — CAVES.star.deck); мала колода —
                // надпись с минимумом (кулдаун 2.5 с)
                const sg = G.world.starGate;
                if (sg && starGate) {
                    const dx = Math.max((sg.gx - GATE_HALF) * TS - hx, 0,
                        hx - (sg.gx + GATE_HALF + 1) * TS);
                    const dy = Math.max((sg.gy - GATE_ROWS + 1) * TS - hy, 0,
                        hy - (sg.gy + 1) * TS);
                    if (Math.hypot(dx, dy) < TS * 0.7) {
                        if (!sg.found) {
                            sg.found = true;
                            if (G.saveRun) G.saveRun();
                        }
                        if (enterCave("star")) return;
                        if (performance.now() - gateDenyAt > 2500) {
                            gateDenyAt = performance.now();
                            gateDenyCount++;
                            if (ctx.sfx) ctx.sfx();
                            floatText(GAME_LOC.t("world.starGate.deckLow", {
                                min: globalThis.GAME_DATA.caveDeckFor("star", 1),
                                n: G.deck.length }),
                                (sg.gx + 0.5) * TS, (sg.gy - 0.5) * TS, 0xfff1c0);
                        }
                    }
                }
                let bestPoi = null, bestKind = null, bestD = Infinity;
                let ruin = null; // W396: у ворот сожжённого города
                for (const p of G.world.map.pois) {
                    const c = px(p);
                    const d = Math.hypot(c.x - hx, c.y - hy);
                    // города (W30/W31): касание СТАРТОВОГО — вход в НЕГО
                    // (раньше всегда открывался первый spawnTown в pois —
                    // город Силы, баг юзера). W40 (юзер): входят ВСЕ города
                    // — письмо ратуши доставляется в любой из них.
                    // W42: нижний ряд спрайта непроходим (тело города —
                    // препятствие), радиус 1.3 клетки — вход с клетки
                    // перед воротами (диагональ 45px ещё молчит)
                    if ((p.kind === "town" || p.kind === "capital")
                        && d < TS * 1.3) {
                        if (SIX.burned(G, p)) { ruin = p; continue; }
                        // (W49, юзер) 3с после выхода вход в ЭТОТ же город
                        // закрыт — ворота можно спокойно пройти мимо; в
                        // другие города и после остывания вход как был
                        if (G.world.cityCoolMs > 0
                            && G.world.cityCoolTw === p.gx + ":" + p.gy) continue;
                        if (d < bestD) { bestD = d; bestPoi = p; bestKind = "city"; }
                    }
                    if (p.kind !== "dungeon") continue;
                    if (d < TS * 0.85
                        && (bestKind !== "city" || d <= bestD)) {
                        bestD = d; bestPoi = p; bestKind = "cave";
                    }
                }
                // W396 (юзер): в сожжённый город не войти — только надпись
                // (кулдаун 2.5 с, как у закрытых арок)
                if (ruin && !bestPoi && performance.now() - ruinDenyAt > 2500) {
                    ruinDenyAt = performance.now();
                    ruinDenyCount++;
                    if (ctx.sfx) ctx.sfx();
                    floatText(GAME_LOC.t(ruin.kind === "capital"
                        ? "six.denyCap" : "six.denyTown"), hx, hy, 0xffa36a);
                }
                if (bestPoi) {
                    const p = bestPoi;
                    const c = px(p);
                    if (bestKind === "city") {
                        enterCity(p);
                        return;
                    }
                    {
                        const deniedAt = p.denyAt || p.soonAt;
                        if (globalThis.GAME_DATA.CAVES[p.cave]
                            ? !enterCave(p.cave)
                            : true) {
                            if (!deniedAt || performance.now() - deniedAt > 2500) {
                                p.denyAt = p.soonAt = performance.now();
                                soonCount++;
                                if (ctx.sfx) ctx.sfx();
                                // отказ двухцветного (W54, W219, W220):
                                // не открыто и нечем заплатить — текст с
                                // ЕГО ресурсами, иначе — про колоду
                                const cd = globalThis.GAME_DATA
                                    .CAVES[p.cave] || null;
                                const noRes = !!cd && !caveResOk(p.cave);
                                const floor = G.run.cave === p.cave
                                    ? (G.run.floors
                                        || (G.run.floors = {}))[p.cave] || 1
                                    : 1;
                                floatText(GAME_LOC.t(
                                    !cd ? "world.soon"
                                        : noRes ? "world.resLow"
                                        : "world.deckLow",
                                    { min: globalThis.GAME_DATA
                                        .caveDeckFor(p.cave, floor),
                                    a: noRes ? GAME_LOC.t("res." + cd.elems[0]) : "",
                                    b: noRes ? GAME_LOC.t("res." + cd.elems[1]) : "" }),
                                    c.x, c.y, 0xd8c79d);
                            }
                        }
                        return;
                    }
                }
                }
            },
            heroId: () => heroId,
            // ── тесты: карта, геометрия, программный вход в пещеру ────────
            api: {
                info: () => {
                    const map = G.world.map;
                    const hero = heroId !== null
                        ? { x: COMPONENTS.positionX[heroId], y: COMPONENTS.positionY[heroId] }
                        : { ...G.world.heroPos };
                    const caveOf = (id) => {
                        const p = cavePoi(id);
                        return p ? px(p) : null;
                    };
                    // ближайшая свободная клетка с ДОСТИЖИМЫМ путём от
                    // героя — цель клика в тестах (клетка за стеной не годится)
                    const gx = Math.floor(hero.x / TS), gy = Math.floor(hero.y / TS);
                    let walkTarget = null;
                    outer: for (let r = 2; r <= 6; r++)
                        for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
                            if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
                            if (walkable(gx + dx, gy + dy)
                                && bfsPath(gx, gy, gx + dx, gy + dy)) {
                                walkTarget = { x: (gx + dx) * TS + TS / 2,
                                    y: (gy + dy) * TS + TS / 2 };
                                break outer;
                            }
                        }
                    return {
                        heroPos: hero,
                        spawn: map ? px(map.spawn[G.elem] || map.spawn.strength) : null,
                        cave: caveOf("gob"), grove: caveOf("grw"),
                        keys: caveOf("wis"), dead: caveOf("dec"),
                        honorCave: caveOf("hon"), timeCave: caveOf("tim"),
                        w: map ? map.w : 0, h: map ? map.h : 0,
                        ts: TS,
                        zoom: camera.cam.zoom,
                        roundPixels: !!ctx.app.renderer.roundPixels, // рябь-фикс
                        heroScale: heroSprite ? heroSprite.scale.x : null,
                        // W182 (тесты): каким листом ходит герой
                        // («strength» = паучий наездник арта юзера)
                        heroSheet: sheetNameOf(ctx.heroSheet),
                        seed: G.world.seed,
                        pois: map ? map.pois.length : 0,
                        speed: heroId !== null ? COMPONENTS.ctrlSpeed[heroId] : null,
                        questArrow: questArrow
                            ? { visible: questArrow.visible, x: questArrow.x,
                                y: questArrow.y, rot: questArrow.rotation }
                            : null,
                        onRoad: !!(map && heroId !== null
                            && [T.ROAD, T.BRIDGE].includes(map.ter[
                                Math.floor(hero.y / TS) * map.w + Math.floor(hero.x / TS)])),
                        walkTarget,
                        // чанковый culling (просил юзер): кэш построенных
                        // чанков, активных на экране, деревьев в построенном
                        chunks: chunkCache
                            ? { cache: chunkCache.size,
                                active: [...chunkCache.values()]
                                    .filter((ch) => ch.active).length,
                                keys: [...chunkCache]
                                    .filter(([, ch]) => ch.active)
                                    .map(([k]) => (k % 64) + ":" + ((k / 64) | 0)) }
                            : null,
                        trees: treeCount,
                        mountains: mtnCount,
                        deco: decoCount, // W204: предметов декора построено
                    };
                },
                // W204 (тесты): декор АКТИВНЫХ чанков — объекты y-sort
                // слоя и плоские наклейки чанков, разбивка по стихиям
                decoCensus: () => {
                    const out = { obj: 0, flat: 0, byElem: {}, byItem: {} };
                    const add = (s, kind) => {
                        out[kind]++;
                        const el = s.__deco.split(":")[0];
                        out.byElem[el] = (out.byElem[el] || 0) + 1;
                        out.byItem[s.__deco] = (out.byItem[s.__deco] || 0) + 1;
                    };
                    if (objLayer)
                        for (const s of objLayer.children) if (s.__deco) add(s, "obj");
                    if (chunkHolder)
                        for (const ch of chunkHolder.children)
                            for (const sub of ch.children)
                                for (const s of sub.children || [])
                                    if (s.__deco) add(s, "flat");
                    return out;
                },
                map: () => {
                    const m = G.world.map;
                    if (!m) return null;
                    return {
                        w: m.w, h: m.h, seed: m.seed, rows: m.rows,
                        ter: m.ter, zone: m.zone, spawn: m.spawn,
                        pois: m.pois.map((p) => ({ ...p })),
                        wildSpawns: (m.wildSpawns || [])
                            .map((d) => ({ ...d, route: d.route.map((r) => [...r]) })),
                        // W199 (тесты): кучки золота карты + что уже подобрано
                        goldPiles: (m.goldPiles || [])
                            .map((p) => ({ ...p,
                                taken: !!(G.world.goldTaken
                                    && G.world.goldTaken[p.gx + ":" + p.gy]) })),
                        // W200 (тесты): ресурсы стихий карты + что уже собрано
                        resNodes: (m.resNodes || [])
                            .map((p) => ({ ...p,
                                taken: !!(G.world.resTaken
                                    && G.world.resTaken[p.gx + ":" + p.gy]) })),
                    };
                },
                // слой местности (тайлы images/tiles): коды клеток 0..7
                // (земля/трава/снег/песок/тлен/вода/болото), статистика
                // рендера, лесной оверлей wood.png, болота swamp.png,
                // дороги roads.png и мосты moats.png (тайлы по маскам)
                terrain: () => ({
                    v: globalThis.GAME_WORLDTILES.V,
                    terr: worldTerr ? Array.from(worldTerr) : null,
                    stats: terrStats,
                    forest: woodStats ? { ...woodStats } : null,
                    swamp: swampStats ? { ...swampStats } : null,
                    roads: roadStats ? { ...roadStats } : null,
                    moats: moatStats ? { ...moatStats } : null,
                }),
                setHeroPos(x, y) {
                    if (heroId === null) return false;
                    COMPONENTS.positionX[heroId] = x;
                    COMPONENTS.positionY[heroId] = y;
                    path = null; // телепорт гасит маршрут клика
                    return true;
                },
                // W182 (тесты): герой рисуется ЭТИМ листом creatureSheets?
                // heroSheetIs("goblin_spider") — паучий наездник у игрока Силы
                heroSheetIs: (key) => !!(ctx.creatureSheets[key] && ctx.heroSheet
                    && ctx.creatureSheets[key] === ctx.heroSheet),
                // W176 (тесты): состояние тумана войны — сколько клеток
                // открыто, строка сейва, покрытие последней отрисовки,
                // радиус обзора и холст мини-карты
                fog: () => {
                    let seen = 0;
                    if (fogSeen) for (let i = 0; i < fogSeen.length; i++) seen += fogSeen[i];
                    return {
                        seen,
                        total: G.world.map ? G.world.map.w * G.world.map.h : 0,
                        radius: viewR(), // W264: со шлемом — FOG_R + 2 (W436: + 3)
                        cell: fogCell,
                        stats: fogStats,
                        mini: !!fogMini,
                        // W183 (тесты): подписи крупной мини-карты —
                        // сколько POI уже показано с именем (null в обычном
                        // режиме и вне мира)
                        miniNames: fogMini && fogMini.names
                            ? fogMini.names.shown.size : null,
                        // W177 (тесты): «мягкое» покрытие — размеры холста,
                        // размытие/скругление и проба альфы в точке мира
                        soft: fogSoft ? { w: fogSoft.cw, h: fogSoft.ch,
                            blur: FOG_BLUR, round: FOG_ROUND, scale: FOG_S } : null,
                        alphaAt: (wx, wy) => {
                            if (!fogSoft || !fogWin) return -1;
                            const px = Math.floor((wx - fogWin.x0 * TS) * FOG_S);
                            const py = Math.floor((wy - fogWin.y0 * TS) * FOG_S);
                            if (px < 0 || py < 0 || px >= fogSoft.cw
                                || py >= fogSoft.ch) return -1;
                            return fogSoft.bctx.getImageData(px, py, 1, 1).data[3];
                        },
                        saved: typeof G.world.fog === "string"
                            ? G.world.fog.length : 0,
                        // W182 (тесты): башни карты и уже сработавшие
                        towers: (G.world.map ? G.world.map.pois : [])
                            .filter((p) => p.kind === "tower")
                            .map((p) => ({ gx: p.gx, gy: p.gy,
                                done: !!(G.world.towers
                                    && G.world.towers[p.gx + ":" + p.gy]) })),
                        towerRadius: TOWER_REVEAL_R,
                        towerTrigger: TOWER_TRIGGER,
                        at: (x, y) => !!(fogSeen && G.world.map && x >= 0 && y >= 0
                            && x < G.world.map.w && y < G.world.map.h
                            && fogSeen[y * G.world.map.w + x]),
                    };
                },
                // W177 (тесты): сколько пикселей холста в полупрозрачной
                // полосе края (0 < a < 250) — доказательство размытия,
                // а не жёсткой кромки
                fogSoftStats: () => {
                    if (!fogSoft) return null;
                    const d = fogSoft.bctx.getImageData(0, 0,
                        fogSoft.cw, fogSoft.ch).data;
                    let mid = 0, solid = 0;
                    for (let i = 3; i < d.length; i += 4) {
                        const a = d[i];
                        if (a > 250) solid++;
                        else if (a > 4) mid++;
                    }
                    return { mid, solid, w: fogSoft.cw, h: fogSoft.ch };
                },
                enterCave: (cave) => enterCave(cave),
                // вход в город: без аргумента — «свой» стартовый (тесты W30),
                // с poi — в указанный (письмо W40 / вход в любой город)
                enterCity: (tw) => enterCity(tw),
                // (W49) остывание повторного входа в город после выхода
                // (пробы): мс до конца кулдауна и ключ города (gx:gy)
                cityCool: () => ({ ms: Math.max(0, G.world.cityCoolMs || 0),
                    tw: G.world.cityCoolTw || null }),
                soonCount: () => soonCount,
                // ── бродячие отряды (тесты): список с живыми позициями и
                // заморозка ИИ — пробы с прогулками по миру не ловят бои.
                // Живая позиция отряда — из сущности characters (сцена),
                // иначе из сейв-состояния
                wander: () => ({
                    freeze: !!G.world.wanderFreeze,
                    list: ((G.world.map && G.world.map.wanderers) || [])
                        .map((d, i) => {
                            const key = "cave:" + d.cave + ":" + i;
                            const st = G.world.wander && G.world.wander[key];
                            if (!st) return null;
                            const s = squads.find((x) => x.key === key);
                            return {
                                cave: d.cave, i, key, alive: st.alive,
                                x: s && s.id !== null ? COMPONENTS.positionX[s.id] : st.x,
                                y: s && s.id !== null ? COMPONENTS.positionY[s.id] : st.y,
                                enc: s ? s.enc : null,
                                // W86: каким листом реально рисуется отряд
                                sheet: s ? sheetNameOf(s.sheetRef) : null,
                                route: d.route,
                                active: !!globalThis.GAME_DATA.CAVES[d.cave],
                                face: s && s.id !== null
                                    ? characters.facingName(s.id) : null,
                                walking: !!(s && s.id !== null
                                    && COMPONENTS.ctrlMove[s.id]),
                            };
                        }).filter(Boolean),
                }),
                // ── охранники мостов и Тлена (тесты): список + живые
                // позиции (единый формат; ключи bridge:j / decay:j) ────
                bridges: () => {
                    const m = G.world.map;
                    const item = (d, key, j) => {
                        const st = G.world.wander && G.world.wander[key];
                        if (!st) return null;
                        const s = squads.find((x) => x.key === key);
                        return {
                            j, key, elem: d.elem, alive: st.alive,
                            enc: guardEncOf(d.elem),
                            x: s && s.id !== null ? COMPONENTS.positionX[s.id] : st.x,
                            y: s && s.id !== null ? COMPONENTS.positionY[s.id] : st.y,
                            // W86: каким листом реально рисуется отряд
                            sheet: s ? sheetNameOf(s.sheetRef) : null,
                            route: d.route,
                            // персонаж мира: взгляд и «идёт» (контроллер)
                            face: s && s.id !== null
                                ? characters.facingName(s.id) : null,
                            walking: !!(s && s.id !== null
                                && COMPONENTS.ctrlMove[s.id]),
                        };
                    };
                    return { list: [
                        ...(((m && m.bridgeGuards) || []).map((d, j) =>
                            item(d, "bridge:" + j, j))),
                        ...(((m && m.decayGuards) || []).map((d, j) =>
                            item(d, "decay:" + j, j))),
                    ].filter(Boolean) };
                },
                // ── дикие враги точек спавна (тесты, W29): список с
                // живыми позициями, колодой и усилением вида ──────────
                wild: () => {
                    const m = G.world.map;
                    const out = [];
                    if (m && m.wildSpawns)
                        for (let i = 0; i < m.wildSpawns.length; i++) {
                            const d = m.wildSpawns[i];
                            const key = "wild:" + d.elem + ":" + i;
                            const st = G.world.wander && G.world.wander[key];
                            if (!st) continue;
                            const s = squads.find((x) => x.key === key);
                            out.push({
                                i, key, elem: d.elem, enc: st.enc,
                                alive: st.alive, hpBonus: st.hpBonus || 0,
                                deck: st.deck || [],
                                gx: d.gx, gy: d.gy,
                                x: s && s.id !== null
                                    ? COMPONENTS.positionX[s.id] : st.x,
                                y: s && s.id !== null
                                    ? COMPONENTS.positionY[s.id] : st.y,
                                aggro: s ? !!s.aggro : false,
                                face: s && s.id !== null
                                    ? characters.facingName(s.id) : null,
                                walking: !!(s && s.id !== null
                                    && COMPONENTS.ctrlMove[s.id]),
                            });
                        }
                    return { list: out, level: G.world.wildLevel || {} };
                },
                // ── побочные квесты ратуши и ресурсы (тесты, W40) ────────
                sideq: () => ({
                    state: globalThis.GAME_SIDEQ
                        ? globalThis.GAME_SIDEQ.stateOf(G) : null,
                    mobs: globalThis.GAME_SIDEQ
                        ? globalThis.GAME_SIDEQ.huntMobs(G).map((m) => {
                            const s = squads.find((x) => x.key === m.key);
                            return { ...m,
                                x: s && s.id !== null
                                    ? COMPONENTS.positionX[s.id] : m.x,
                                y: s && s.id !== null
                                    ? COMPONENTS.positionY[s.id] : m.y,
                                walking: !!(s && s.id !== null
                                    && COMPONENTS.ctrlMove[s.id]),
                                glow: !!(s && s.glow && s.glow.visible) };
                        }) : [],
                    glows: globalThis.GAME_SIDEQ
                        ? globalThis.GAME_SIDEQ.glowCities(G) : [],
                    arrows: sideArrows ? {
                        red: sideArrows.red.visible,
                        yellow: sideArrows.yellow.visible } : null,
                    // (W45) цвета/видимость обеих стрелок + чек-боксы
                    arrowState: () => ({
                        sideqOn: (G.settings && G.settings.sideqArrow) !== false,
                        storyOn: (G.settings && G.settings.questArrow) !== false,
                        red: sideArrows ? sideArrows.red.visible : null,
                        yellow: sideArrows ? sideArrows.yellow.visible : null,
                        story: questArrow ? questArrow.visible : null,
                        storyFill: questArrow ? 0x76c93e : null,
                        review: globalThis.GAME_SIDEQ.reviewOpen(),
                    }),
                    // (W46) иконки квестов в HUD: видимость руны (только
                    // с взятым квестом) и кнопки поручения + её X
                    questIcons: () => {
                        const ud = uiHud && uiHud.userData;
                        return ud && ud.qRune
                            ? { rune: ud.qRune.visible,
                                side: ud.qSide.visible,
                                sideX: Math.round(ud.qSide.position.x),
                                runeX: Math.round(ud.qRune.position.x) }
                            : null;
                    },
                    note: G.world.sideNote || null,
                }),
                res: () => ({ resources: { ...G.resources },
                    boosters: { ...G.boosters } }),
                // подсказка на отряде: состояние панели (как в подземелье)
                hoverAt(x, y) {
                    hoverSquads({ x, y });
                    return tip ? { enc: tip.squad.enc } : null;
                },
                tipState: () => (tip ? {
                    enc: tip.squad.enc,
                    title: GAME_LOC.t("enc." + tip.squad.enc + ".title"),
                    rows: tip.win.rows.length, // строк таблички (W141)
                    w: tip.win.w, h: tip.win.h,
                    hero: tip.win.hero,
                    rowIds: tip.win.rows.map((r) => r.id),
                } : null),
                tipZoomShow: (i) => {
                    if (tip && tip.win.rows[i]) tip.win.rows[i].node.emit("pointerover");
                    return !!(tip && tip.win.rows[i]);
                },
                tipZoomHide: () => { if (tip) tip.win.zoomer.hide(); return true; },
                tipZoomState: () => (tip ? tip.win.zoomer.state() : null),
                tipHide: () => hideSquadTip(),
                // пополнить колоду тестово (гейты данжа: вход 16+): карты
                // стартера героя циклично до нужного размера
                deckAdd: (n) => {
                    const D = globalThis.GAME_DATA;
                    const starter = D.STARTER_DECKS[
                        (D.HEROES[G.heroId] || D.HEROES.gorbag).starter]
                        || D.DEFAULT_DECK;
                    while (G.deck.length < n) G.deck.push(
                        starter[G.deck.length % starter.length]);
                    return G.deck.length;
                },
                wanderFreeze: (v) => { G.world.wanderFreeze = !!v; return true; },
                // W208 (тесты): тень дракона перед спавном мирового босса —
                // разыгранные точки края, живые тени, видимая область
                bossOmen: () => ({
                    omen: G.world.bossOmen
                        ? JSON.parse(JSON.stringify(G.world.bossOmen)) : null,
                    shadows: bossShadows.map((b) => ({
                        enc: b.enc, t: b.t, x: b.spr.x, y: b.spr.y,
                        rot: b.spr.rotation, alpha: b.spr.alpha,
                        scale: b.spr.scale.y, // W224: OMEN_SCALE
                        visible: b.spr.visible,
                        onSky: !!skyLayer && b.spr.parent === skyLayer,
                        tint: b.spr.tint,
                        blur: !!(b.spr.filters && b.spr.filters.length),
                        frame: b.frames.indexOf(b.spr.texture),
                        ax: b.ax, ay: b.ay, bx: b.bx, by: b.by,
                        tx: b.tx, ty: b.ty })),
                    view: layer ? visibleRect() : null,
                    sky: skyLayer ? { z: skyLayer.zIndex,
                        n: skyLayer.children.length } : null,
                }),
                // часы дня (с от начала текущего дня): чтение / подкрутка
                dayClock: (v) => {
                    if (typeof v === "number") daysAcc = v;
                    return daysAcc;
                },
                // все отряды сцены (тесты): вид, живой id, агро и позиция —
                // общий срез по kind (cave/bridge/decay/wild)
                squadsList: () => squads.map((s) => ({
                    kind: s.kind, key: s.key, enc: s.enc,
                    id: s.id, aggro: !!s.aggro,
                    x: s.id !== null ? COMPONENTS.positionX[s.id] : null,
                    y: s.id !== null ? COMPONENTS.positionY[s.id] : null,
                    // W371: название над спрайтом (текст, позиция, слой)
                    label: s.label ? s.label.text : null,
                    labelX: s.label ? Math.round(s.label.x) : null,
                    labelY: s.label ? Math.round(s.label.y) : null,
                    labelZ: s.label ? +s.label.zIndex.toFixed(2) : null,
                    labelFont: s.label ? s.label.style.fontSize : null,
                    labelOnLayer: !!(s.label && s.label.parent === objLayer),
                })),
                // W257 (тесты): драконы-боссы — фаза, взгляд и ряд листа,
                // погоня (hunt) и свечение, цель и точка посадки
                bosses: () => squads.filter((s) => s.kind === "boss").map((s) => {
                    const A = s.sheetRef.animations;
                    return {
                        enc: s.enc, phase: s.st.phase, face: s.face || null,
                        row: Object.keys(A).find((k) => A[k] === s.sprite.textures) || null,
                        playing: !!s.sprite.playing,
                        lock: s.id !== null ? COMPONENTS.ctrlLock[s.id] : null,
                        hunt: !!s.hunt, aggro: !!s.aggro, peaceful: !!s.st.peaceful,
                        glowA: +s.glow.alpha.toFixed(3), glowV: !!s.glow.visible,
                        x: s.id !== null ? COMPONENTS.positionX[s.id] : s.st.x,
                        y: s.id !== null ? COMPONENTS.positionY[s.id] : s.st.y,
                        tx: s.st.tx, ty: s.st.ty,
                        stop: s.st.stop ? { gx: s.st.stop.gx, gy: s.st.stop.gy } : null,
                    };
                }),
                bossSpawn: (enc) => { spawnBoss(enc); return squads.some((s) => s.kind === "boss" && s.enc === enc); },
                // поставить дракона (x, y), сменить цель полёта, фазу, «мирный»
                bossSet: (enc, o) => {
                    const s = squads.find((q) => q.kind === "boss" && q.enc === enc);
                    if (!s || s.id === null) return false;
                    if (o.x !== undefined) {
                        s.st.x = o.x; s.st.y = o.y;
                        COMPONENTS.positionX[s.id] = o.x; COMPONENTS.positionY[s.id] = o.y;
                    }
                    if (o.tx !== undefined) { s.st.tx = o.tx; s.st.ty = o.ty; }
                    if (o.phase) s.st.phase = o.phase;
                    if (o.peaceful !== undefined) s.st.peaceful = o.peaceful;
                    return true;
                },
                // убрать с карты все отряды, кроме драконов (пробы погони)
                bossOnly: () => {
                    let n = 0;
                    for (const s of squads) if (s.kind !== "boss") { s.gone = true; n++; }
                    return n;
                },
                // W396 (тесты): Шестиглавый — забег, пожар, пламя, отказы; узел
                // города key — какой спрайт и подпись. sixRaid(key, at) — налёт
                // на этот город сейчас (at — откуда, мировые px); sixRaid()
                // — на ближайший к герою, квест откроется сам: посмотреть
                // босса без прохождения сюжета
                six: (key) => {
                    const poi = key && SIX.cityOf(G, key);
                    const pn = poi && poiNodes && poiNodes.find((q) => q.poi === poi);
                    return {
                        state: SIX.stateOf(G) ? JSON.parse(JSON.stringify(SIX.stateOf(G))) : null,
                        boss: G.world.wander && G.world.wander[SIX.KEY]
                            ? { ...G.world.wander[SIX.KEY], deck: undefined } : null,
                        counts: SIX.counts(G), left: SIX.intact(G).length,
                        burning: burning ? { key: SIX.keyOf(burning.poi),
                            flames: burning.fx.flames } : null,
                        breath: !!sixBreath, deny: ruinDenyCount,
                        banner: SIX.bannerInfo(), win: SIX.winInfo(),
                        node: pn ? { label: pn.node.userData.label.text,
                            kids: pn.node.children.map((q) => q.label || q.constructor.name),
                            fx: cityFx.some((r) => r.node === pn.node && /Burnt$/.test(r.kind)),
                        } : null,
                    };
                },
                sixRaid: (key, at) => {
                    if (!SIX.stateOf(G)) globalThis.GAME_QUESTS.startSix(G);
                    const far = (p) => Math.hypot(px(p).x - COMPONENTS.positionX[heroId],
                        px(p).y - COMPONENTS.positionY[heroId]);
                    const poi = key ? SIX.cityOf(G, key)
                        : SIX.intact(G).sort((a, b) => far(a) - far(b))[0];
                    if (!poi) return false;
                    if (!key) at = { x: px(poi).x - 900, y: px(poi).y - 300 };
                    if (!G.world.wander[SIX.KEY] || !G.world.wander[SIX.KEY].alive) spawnSix();
                    const s = squads.find((q) => q.enc === SIX.ENC);
                    if (!s) return false;
                    if (at) {
                        COMPONENTS.positionX[s.id] = s.st.x = at.x;
                        COMPONENTS.positionY[s.id] = s.st.y = at.y;
                    }
                    s.st.phase = "fly";
                    s.st.raid = 1;
                    sixAim(s.st, poi);
                    s.d.route = [[s.st.stop.gx, s.st.stop.gy]];
                    return { ...s.st, deck: undefined };
                },
                // W397 (тесты): показать концовку, не побеждая Шестиглавого
                ending: () => {
                    SIX.start(G);
                    G.world.six.done = G.world.six.ending = true;
                },
                // живые города (тесты, W226): записи украшений
                // GAME_CITYFX.decorate (узел, пламя, свет, флаги, частицы)
                cityFx: () => cityFx,
                // живые входы подземелий (тесты, W227): записи того же
                // GAME_CITYFX.decorate (детали, свет, карты, частицы)
                caveFx: () => caveFx,
                // W254 (тесты): дома алхимика — место, зелье, сварено ли,
                // узел (видим/позиция), ключ «герой у дома», записи живых
                // эффектов; open(i) — окно «Алхимия» напрямую (как подход)
                alch: () => ({
                    houses: (sites.alch.nodes || []).map((a) => ({
                        gx: a.h.gx, gy: a.h.gy, elem: a.h.elem, potion: a.h.potion,
                        crafted: globalThis.GAME_ALCHEMY.crafted(G, a.h),
                        visible: !!a.node.visible, x: a.node.x, y: a.node.y,
                        tex: a.node.children[0] && a.node.children[0].texture
                            ? [a.node.children[0].texture.width, a.node.children[0].texture.height] : null,
                    })),
                    near: sites.alch.near, size: GEN.KIND_SIZE.alch,
                    fx: sites.alch.fx.length,
                    fxParts: sites.alch.fx.reduce((n, r) => n + r.parts.length + r.glows.length, 0),
                }),
                alchFx: () => sites.alch.fx,
                alchOpen: (i) => siteOpen("alch", i),
                // W264 (тесты): Тайники древних — место, стихия, вскрыт ли
                // (и что нашёл), узел, текстура, «герой у тайника», живые
                // эффекты; open(i) — окно тайника напрямую (как подход);
                // portal — применение пояса (why/run), speed — шаг героя
                caches: () => ({
                    list: (sites.cache.nodes || []).map((a) => ({
                        gx: a.h.gx, gy: a.h.gy, elem: a.h.elem,
                        found: (G.world.caches || {})[a.h.gx + ":" + a.h.gy] || null,
                        visible: !!a.node.visible, x: a.node.x, y: a.node.y,
                        tex: a.node.children[0] && a.node.children[0].texture
                            ? [a.node.children[0].texture.width, a.node.children[0].texture.height] : null,
                        fx: sites.cache.fx.some((r) => r.node === a.node),
                    })),
                    near: sites.cache.near, size: GEN.KIND_SIZE.cache,
                    fx: sites.cache.fx.length,
                    fxParts: sites.cache.fx.reduce((n, r) => n + r.parts.length + r.glows.length + r.runes.length, 0),
                }),
                cacheFx: () => sites.cache.fx,
                cacheOpen: (i) => siteOpen("cache", i),
                cacheDist: (i, x, y) => siteDistAt("cache", i, x, y),
                // W436 (тесты): Мастерские зачарователя — место, стихия, что
                // улучшено, узел, живые эффекты; open(i) — окно напрямую
                ench: () => ({
                    list: (sites.ench.nodes || []).map((a) => ({
                        gx: a.h.gx, gy: a.h.gy, elem: a.h.elem,
                        used: globalThis.GAME_ENCHANT.used(G, a.h),
                        visible: !!a.node.visible, x: a.node.x, y: a.node.y,
                    })),
                    near: sites.ench.near, size: GEN.KIND_SIZE.ench,
                    fx: sites.ench.fx.map((r) => ({ kind: r.kind, elem: r.poi.elem,
                        geo: r.geo.length, glows: r.glows.length, runes: r.runes.length,
                        parts: r.parts.length })),
                }),
                enchOpen: (i) => siteOpen("ench", i),
                enchDist: (i, x, y) => siteDistAt("ench", i, x, y),
                portal: { why: (id) => portalWhy(id), run: (id, elem) => usePortal(id, elem), busy: () => portalBusy },
                heroSpeed: () => (heroId !== null ? COMPONENTS.ctrlSpeed[heroId] : null),
                heroPos: () => (heroId !== null ? { x: COMPONENTS.positionX[heroId], y: COMPONENTS.positionY[heroId] } : null),
                alchDist: (i, x, y) => siteDistAt("alch", i, x, y),
                // W233 (тесты): вход «Путь звезды» (место, узел, живой свет,
                // непроходимый помост), Лучевые компасы, луч и иконка HUD
                starGate: () => {
                    const ud = uiHud && uiHud.userData;
                    const n = starGate && starGate.node;
                    return {
                        gate: G.world.starGate ? { ...G.world.starGate } : null,
                        node: !!(n && !n.destroyed),
                        inLayer: !!(n && objLayer && n.parent === objLayer),
                        visible: n ? n.visible : null,
                        x: n ? n.x : null, y: n ? n.y : null,
                        w: n ? n.children[0].width : null,
                        h: n ? n.children[0].height : null,
                        fx: !!(starGate && starGate.fx),
                        fxParts: starGate && starGate.fx
                            ? { glows: starGate.fx.glows.length,
                                runes: starGate.fx.runes.length,
                                parts: starGate.fx.parts.length } : null,
                        label: n ? (n.children.find((ch) => ch.text !== undefined
                            && ch.text === GAME_LOC.t("world.starGate.name")) || {}).text || null : null,
                        compass: G.compass || 0,
                        ray: compassFx ? { t: compassFx.t,
                            rot: compassFx.node.rotation, alpha: compassFx.node.alpha,
                            x: compassFx.node.x, y: compassFx.node.y,
                            onFx: compassFx.node.parent === fxLayer,
                            target: compassTarget() } : null,
                        icon: ud && ud.qComp ? { visible: ud.qComp.visible,
                            n: ud.compN.text, x: ud.qComp.x, y: ud.qComp.y } : null,
                        deny: gateDenyCount,
                        blocks: (gx, gy) => gateBlocks(gx, gy),
                    };
                },
                useCompass: () => useCompass(),
                compassIcon: () => (uiHud && uiHud.userData.qComp) || null,
                // подсветки мира (тесты, W67): стартовый город новой игры
                // и кромка охотничьего монстра (копия спрайта, W67)
                glowState: () => ({
                    startCity: G.world.startCity || null,
                    startCitySeen: !!G.world.startCitySeen,
                    startGlow: (startGlow && !startGlow.destroyed
                        && startGlow.visible) ? {
                        alpha: +startGlow.alpha.toFixed(3),
                        rim: +startGlow.scale.x.toFixed(3),
                        tint: startGlow.tint,
                    } : null,
                    huntGlows: squads.filter((s) => s.glow).map((s) => ({
                        key: s.key,
                        alpha: +s.glow.alpha.toFixed(3),
                        rim: +s.glow.scale.x.toFixed(3),
                        tint: s.glow.tint,
                        follows: s.glow.texture
                            === s.sprite.textures[s.sprite.currentFrame],
                    })),
                }),
                // мини-карта (правый нижний угол): бокс и маркер героя
                miniMode: () => miniMode,
                mini: () => {
                    const mini = uiHud && uiHud.userData.mini;
                    if (!mini || !G.world.map || heroId === null) return null;
                    const hx = COMPONENTS.positionX[heroId], hy = COMPONENTS.positionY[heroId];
                    return {
                        x: mini.box.x, y: mini.box.y,
                        w: mini.MW, h: mini.MH,
                        dot: {
                            x: hx / (G.world.map.w * TS),
                            y: hy / (G.world.map.h * TS),
                        },
                    };
                },
                // краевые элементы HUD: позиции в локальных координатах
                // канваса UI и края окна (тест прижатия к краям окна —
                // просил юзер, оконный режим с letterbox-полосами)
                hudEdges: () => {
                    if (!uiHud) return null;
                    const ud = uiHud.userData;
                    const lt = ctx.ui.toLocal({ x: 0, y: 0 });
                    const rt = ctx.ui.toLocal({
                        x: ctx.app.screen.width, y: 0 });
                    return {
                        left: lt.x, right: rt.x,
                        panelX: ud.panel.x,
                        settingsX: ud.settingsBtn.x,
                    };
                },
                path: () => path,
                // тест-хук: эмуляция клика по местности (обработчик зоны)
                clickAt: (x, y) => zoneRef && zoneRef.emit("pointertap",
                    { global: layer ? layer.toGlobal({ x, y }) : { x, y } }),
                hudNodes: () => hudBtns.filter((n) => !n.destroyed),
                worldToScreen: (x, y) => (layer ? layer.toGlobal({ x, y }) : null),
                // тест-хук: перепись деревьев в видимых чанках — {elem: {номер: шт}}
                // (деревья по зонам стихий, просил юзер; __tree/__elem ставит
                // renderTreesChunk)
                treeCensus: () => {
                    const out = {};
                    if (!objLayer) return out;
                    for (const o of objLayer.children) {
                        if (o.destroyed || !o.__tree) continue;
                        const e = o.__elem || "?";
                        (out[e] = out[e] || {})[o.__tree] =
                            (out[e][o.__tree] || 0) + 1;
                    }
                    return out;
                },
                // тест-хук: перепись флипов деревьев в видимых чанках —
                // {flipped, straight} (зеркалирование 50%, просил юзер)
                treeFlipCensus: () => {
                    const out = { flipped: 0, straight: 0 };
                    if (!objLayer) return out;
                    for (const o of objLayer.children) {
                        if (o.destroyed || !o.__tree) continue;
                        if (o.scale.x < 0) out.flipped++;
                        else out.straight++;
                    }
                    return out;
                },
            },
        };
    }

    globalThis.GAME_WORLD = { createWorldScene, ensureMap: ensureMapOf };
})();
