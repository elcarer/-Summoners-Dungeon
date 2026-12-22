// СЛОЙ МЕСТНОСТИ ГЛОБАЛЬНОЙ КАРТЫ (просил юзер, волна тайлов мира).
// Dual-grid тайлы как в project1: конвенция dualgrid.js (TILE_CORNERS) —
// сетка рендера смещена на полклетки, тайл (i,j) стоит в точке (i*TS, j*TS)
// и накрывает углы клеток данных (i-1,j-1)(i,j-1)(i-1,j)(i,j). Листы юзера
// images/tiles/*.png — 4×4 тайла по 32px, каждый описывает ПАРУ местностей:
// grass_dirt (фон трава/фича земля), grass_water (фон трава/фича вода),
// snow_dirt / sand_dirt / waste_dirt / magic_dirt (фон земля, фича —
// снег/песок/тлен/магия), W50 (юзер): dirt_water / snow_water /
// sand_water / magic_water (фон — местность зоны, фича — вода: берега
// рек без травяных колец); wood и swamp — ПРОЗРАЧНЫЕ оверлеи лесных
// массивов и болот поверх местности (фича — чаща/болото, пустые тайлы
// прозрачны целиком); roads — прозрачный тайлсет дорог, 11 видов
// сеткой 4×3 по 32px (повороты и перекрёстки, просил юзер).
//
// ── ТАБЛИЦА СОЧЕТАЕМОСТИ (просил юзер) ──────────────────────────────────
// Напрямую соседствовать могут только пары с готовым переходным листом.
// Несовместимые местности разводятся переходным типом: любые две сухие
// местности — через ЗЕМЛЮ (dirt); с ВОДОЙ сочетаются трава и (W50, юзер)
// земля/снег/песок/магия — листы <местность>_water, берега рек и водоёмов
// без травяных колец, переход сразу от воды к местности зоны; БОЛОТО —
// прозрачный оверлей swamp.png по маске T_SWAMP поверх тлена (просил
// юзер), у Тлена своего водного листа нет — его берега луговые.
//              земля трава  снег  песок  тлен  магия  вода
// земля         —    ЛИСТ   ЛИСТ  ЛИСТ  ЛИСТ  ЛИСТ   ЛИСТ⁴
// трава        ЛИСТ   —     нет²   нет²  нет²  нет²  ЛИСТ
// снег         ЛИСТ  нет²    —     нет²  нет²  нет²  ЛИСТ⁴
// песок        ЛИСТ  нет²   нет²    —    нет²  нет²  ЛИСТ⁴
// тлен         ЛИСТ  нет²   нет²   нет²    —    нет²  нет¹
// магия        ЛИСТ  нет²   нет²   нет²  нет²    —   ЛИСТ⁴
// вода         ЛИСТ⁴ ЛИСТ  ЛИСТ⁴  ЛИСТ⁴ нет¹  ЛИСТ⁴    —
// ¹ берега Тлена — луговая кромка (листа waste_water нет, просил юзер:
//   суша у воды в Тлене остаётся травой, как до W50)
// ² у стыка зон несовместимая сторона уходит в землю (полоса-буфер)
// ⁴ W50 (юзер): листы dirt/snow/sand/magic_water — берег — сама
//   местность зоны, без кольца лишних тайлов вокруг воды
// Итог: в любом блоке рендера 2×2 не больше двух местностей, и каждый
// тайл берётся из ОДНОГО листа — без прямых срезов на чужом фоне.
//
// Местность клетки выводится из данных worldGen (чистая функция — слой
// производный, в сейв не пишется): зоны стихий дают преобладающий тип —
// Сила-земля, Рост-трава, Мудрость-магия, Тлен-тлен, Честь-песок,
// Время-снег; реки и озёра — вода (мосты стоят на воде, доски поверх).
(function () {
    // коды местности тер-слоя (0-5 суша, 6 вода, 7 болото; dirt=0 —
    // буфер суши). Болото — ОВЕРЛЕЙНАЯ местность: в базовые тайлы не
    // попадает (рендер рисует под ним тлен, спрайт кладёт renderSwamp),
    // участвует только в миникарте
    const DIRT = 0, GRASS = 1, SNOW = 2, SAND = 3, WASTE = 4, MAGIC = 5,
        WATER = 6, SWAMP = 7;
    const NAME = ["dirt", "grass", "snow", "sand", "waste", "magic", "water",
        "swamp"];
    // преобладающий тип зоны (Мудрость — магия: лист magic_dirt юзера)
    const ZONE_TERRAIN = {
        strength: DIRT, growth: GRASS, wisdom: MAGIC,
        decay: WASTE, honor: SAND, time: SNOW,
    };
    // СОЧЕТАЕМОСТЬ = пара с готовым листом: ключ a*8+b (a<b — коды
    // местностей), feature — «фича» этого листа. Болота в таблице нет:
    // оно не рисуется тайлами местности — рендер кладёт под него тлен
    const PAIRS = {
        1: { sheet: "grass_dirt", feature: DIRT },   // земля|трава
        2: { sheet: "snow_dirt", feature: SNOW },    // земля|снег
        3: { sheet: "sand_dirt", feature: SAND },    // земля|песок
        4: { sheet: "waste_dirt", feature: WASTE },  // земля|тлен
        5: { sheet: "magic_dirt", feature: MAGIC },  // земля|магия
        14: { sheet: "grass_water", feature: WATER }, // трава|вода (1·8+6)
        // W50 (юзер): берега без травяных колец — листы совмещения
        // местности с водой (ключ x·8+6, фича — вода, как у grass_water)
        6: { sheet: "dirt_water", feature: WATER },   // земля|вода (0·8+6)
        22: { sheet: "snow_water", feature: WATER },  // снег|вода (2·8+6)
        30: { sheet: "sand_water", feature: WATER },  // песок|вода (3·8+6)
        46: { sheet: "magic_water", feature: WATER }, // магия|вода (5·8+6)
    };
    // сплошные тайлы одной местности: лист, где она есть (бит фичи)
    const SOLID = [
        { sheet: "snow_dirt", feature: SNOW },   // земля — фон листа
        { sheet: "grass_dirt", feature: DIRT },  // трава — фон листа
        { sheet: "snow_dirt", feature: SNOW },
        { sheet: "sand_dirt", feature: SAND },
        { sheet: "waste_dirt", feature: WASTE },
        { sheet: "magic_dirt", feature: MAGIC },
        { sheet: "grass_water", feature: WATER },
        { sheet: "waste_dirt", feature: WASTE }, // болото — подложка тлена
    ];
    // листы ВАРИАНТОВ сплошной заливки (просил юзер, волны 13–14): сплошная
    // заливка одной текстурой однообразна — для местности с листом
    // вариантов тайл целиком своей местности (все 4 угла блока — она)
    // рисуется случайным вариантом ОТДЕЛЬНОГО тайлсета 4×4 (16 вариантов
    // по 32px, images/tiles/<имя>.png), детерминированным сидом карты и
    // координатой тайла. Переходные тайлы (границы местностей) не тронуты
    // — у них свои углы. Пустыня sand (w13), с w14 — все остальные:
    // грязь/трава/снег/вода/пустошь(она же подложка болот)/магия
    const VARIANTS = {
        [DIRT]: "dirt", [GRASS]: "grass", [SNOW]: "snow",
        [SAND]: "sand", [WASTE]: "waste", [MAGIC]: "magic",
        [WATER]: "water",
    };
    // цвета мини-карты (в тон тайлам; земля/трава/снег/песок/тлен/магия/
    // вода/болото)
    const MINI = [0x6a4828, 0x467622, 0xe8eef2, 0xe2d58b, 0x1c1a20, 0x9999ff,
        0x2c4a63, 0x3a3140];

    // углы 16 тайлов листа (конвенция dualgrid.js TILE_CORNERS):
    // [TL,TR,BL,BR], 1 — угол фичи; индекс = строка*4+столбец
    const CORNERS = (globalThis.createDualGrid
        ? globalThis.createDualGrid().TILE_CORNERS
        : [[0, 0, 1, 0], [0, 1, 0, 1], [1, 0, 1, 1], [0, 0, 1, 1],
           [1, 0, 0, 1], [0, 1, 1, 1], [1, 1, 1, 1], [1, 1, 1, 0],
           [0, 1, 0, 0], [1, 1, 0, 0], [1, 1, 0, 1], [1, 0, 1, 0],
           [0, 0, 0, 0], [0, 0, 0, 1], [0, 1, 1, 0], [1, 0, 0, 0]]);
    const LOOKUP = new Array(16); // ключ TL*8+TR*4+BL*2+BR → индекс тайла
    CORNERS.forEach(([tl, tr, bl, br], t) => {
        LOOKUP[tl * 8 + tr * 4 + bl * 2 + br] = t;
    });
    const POP = new Array(128); // popcount битовой маски местностей блока
    POP[0] = 0;
    for (let m = 1; m < 128; m++) POP[m] = POP[m >> 1] + (m & 1);
    const LOG2 = { 1: 0, 2: 1, 4: 2, 8: 3, 16: 4, 32: 5, 64: 6 };
    const pairKey = (a, b) => a < b ? a * 8 + b : b * 8 + a;
    // сочетаемы = для пары есть переходный лист (таблица выше)
    const pairOK = (a, b) => a === b || !!PAIRS[pairKey(a, b)];

    // ── местность клетки мира: Uint8Array(w*h) кодов 0..7 ───────────────
    // Правила идут по таблице сочетаемости: берега (у Тлена — трава,
    // у зон с листом <t>_water — сама местность), затем полосы-буферы
    // суши (несовместимая пара → земля на не-травяной стороне). Оба
    // прохода читают снимок предыдущего шага и пишут в t —
    // параллельная семантика, детерминизм по сиду. Болото в правилах не
    // участвует (просил юзер: спрайты болот на прозрачном фоне кладутся
    // ПОВЕРХ чёрного тлена, никаких колец грязи/травы вокруг — генератор
    // сам держит их в глубине Тлена)
    function terrainOf(map) {
        const GEN = globalThis.GAME_WORLDGEN, T = GEN.T;
        const W = map.w, H = map.h, N = W * H;
        const t = new Uint8Array(N);
        for (let i = 0; i < N; i++) {
            const ter = map.ter[i];
            t[i] = (ter === T.WATER || ter === T.BRIDGE) ? WATER
                : ter === T.SWAMP ? SWAMP
                : ZONE_TERRAIN[GEN.ELEMS[map.zone[i]]];
        }
        const cheb = (x, y, pred) => { // есть ли сосед чебышёв-1 с условием
            for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
                if (!dx && !dy) continue;
                const nx = x + dx, ny = y + dy;
                if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
                if (pred(src[ny * W + nx])) return true;
            }
            return false;
        };
        // 1. ЛУГОВЫЕ БЕРЕГА ТОЛЬКО У ТЛЕНА (W50, юзер): у Тлена листа
        // waste_water нет — его суша в чебышёв-1 от воды остаётся
        // травяной кромкой, как раньше. У зон с листом <t>_water (земля/
        // снег/песок/магия) берег — сама местность, кольца травы вокруг
        // рек и водоёмов больше нет; у Роста берег и так трава
        let src = t.slice();
        for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
            const a = src[y * W + x];
            if (a !== WASTE) continue;
            if (cheb(x, y, (b) => b === WATER)) t[y * W + x] = GRASS;
        }
        // 2. ЗЕМЛЯНЫЕ ПОЛОСЫ: несовместимая пара суша-суша в чебышёв-1 →
        // не-травяная сторона уходит в землю (трава — фон базового листа,
        // её не режем; снег|песок обращаются обе стороны — полоса в 2
        // клетки). Болото игнорируется обеими сторонами: под ним всё
        // равно рисуется тлен
        src = t.slice();
        for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
            const a = src[y * W + x];
            if (a === DIRT || a === GRASS || a === WATER || a === SWAMP)
                continue;
            if (cheb(x, y, (b) => b !== WATER && b !== SWAMP && b !== a
                && !pairOK(a, b)))
                t[y * W + x] = DIRT;
        }
        // Стыки зон у воды (совместимая пара X|земля на берегу — у блока
        // 2×2 с водой две суши) правилами НЕ гасятся: конверсия клетки
        // берега каскадом пошла бы по всему берегу (вершина «прошлая
        // клетка+следующая+вода» тянет за собой следующую). Их честно
        // сводит РЕНДЕР (renderChunk): лист земляной, чужой угол рисуется
        // землёй — грязевые пятна у стыков естественны, земля и так
        // буферный материал мира
        return t;
    }

    // ── слой рендера: спрайты dual-grid БЛОКАМИ-ЧАНКАМИ 32×32 клетки
    // (1024px) — сцена мира держит в рендере только видимые чанки плюс
    // запас по краям (просил юзер: не рисовать весь открытый мир сразу).
    // renderChunk/renderForestChunk строят один чанк, render/renderForest
    // (вся карта сразу) оставлены офлайн-пробам и совместимости
    const CHUNK = 32; // клеток в чанке
    function renderChunk(map, terr, sheets, TS, x0, y0, stats, seed) {
        const GEN = globalThis.GAME_WORLDGEN, T = GEN.T;
        const t = terr || terrainOf(map);
        const W = map.w, H = map.h, s32 = sheets.grass_dirt.ts;
        const st = stats || { tiles: 0, fallback: 0, odd: 0, bySheet: {} };
        const c = new PIXI.Container();
        // болото не рисуется тайлами местности: под спрайтом swamp.png
        // (renderSwampChunk) лежит чёрный тлен (просил юзер), поэтому
        // в углах выбора тайла болото считается тленом
        const at = (x, y) => {
            if (x < 0 || y < 0 || x >= W || y >= H) return DIRT;
            const v = t[y * W + x];
            return v === SWAMP ? WASTE : v;
        };
        const xe = Math.min(W, x0 + CHUNK), ye = Math.min(H, y0 + CHUNK);
        for (let j = y0; j < ye; j++) for (let i = x0; i < xe; i++) {
            const tl = at(i - 1, j - 1), tr = at(i, j - 1);
            const bl = at(i - 1, j), br = at(i, j);
            const m = (1 << tl) | (1 << tr) | (1 << bl) | (1 << br);
            let sheet, feature;
            if (m & (1 << WATER) && m !== (1 << WATER)) {
                // W50 (юзер): берега без травяных колец — вода сочетается
                // с травой/землёй/снегом/песком/магией, у каждой свой лист
                // <t>_water (фича — вода). Несовместимые суши у воды
                // исключены правилом 2 (буферы), Тлен — правилом 1 (берег
                // луговый); остаётся стык зон у реки — вода + совместимая
                // пара X|земля: лист земляной, чужой угол рисуется землёй
                // (грязевые пятна у стыков естественны). Прочие углы —
                // баг данных: луговой лист и счётчик
                const land = m & ~(1 << WATER);
                const bad = land & ~((1 << GRASS) | (1 << DIRT)
                    | (1 << SNOW) | (1 << SAND) | (1 << MAGIC));
                const multi = land & (land - 1); // вторая суша — стык зон
                const p = PAIRS[pairKey(WATER, multi ? DIRT : LOG2[land])];
                sheet = p ? p.sheet : "grass_water";
                feature = WATER;
                if (bad || (multi && !(land & (1 << DIRT)))) st.fallback++;
            } else if (POP[m] === 1) {
                // сплошная заливка: у местности с листом вариантов —
                // случайный вариант 4×4 (сид карты + координата тайла,
                // просил юзер волна 13); остальным — клетка листа, где
                // она есть (бит фичи)
                const vn = VARIANTS[tl], vs = vn && sheets[vn];
                if (vs) {
                    const spr = new PIXI.Sprite(vs.textures[
                        (GEN.hash2(i, j, (seed | 0) ^ 0x7a11)
                            * vs.textures.length) | 0]);
                    spr.position.set(i * TS, j * TS);
                    spr.scale.set(TS / vs.ts);
                    c.addChild(spr);
                    st.tiles++;
                    st.bySheet[vn] = (st.bySheet[vn] || 0) + 1;
                    continue;
                }
                const sol = SOLID[tl];
                sheet = sol.sheet; feature = sol.feature;
            } else if (POP[m] === 2) {
                const lo = m & -m, a = LOG2[lo], b = LOG2[m ^ lo];
                const p = PAIRS[pairKey(a, b)];
                if (p) { sheet = p.sheet; feature = p.feature; }
                else { sheet = "snow_dirt"; feature = SNOW; st.odd++; }
            } else { st.odd++; sheet = "snow_dirt"; feature = SNOW; }
            const key = (tl === feature ? 8 : 0) + (tr === feature ? 4 : 0)
                + (bl === feature ? 2 : 0) + (br === feature ? 1 : 0);
            const spr = new PIXI.Sprite(sheets[sheet].textures[LOOKUP[key]]);
            spr.position.set(i * TS, j * TS);
            spr.scale.set(TS / s32);
            c.addChild(spr);
            st.tiles++;
            st.bySheet[sheet] = (st.bySheet[sheet] || 0) + 1;
        }
        return { container: c, stats: st };
    }
    // вся карта — чанки подряд (офлайн-пробы, полный рендер)
    function render(map, terr, sheets, TS, seed) {
        const W = map.w, H = map.h;
        const c = new PIXI.Container();
        const stats = { tiles: 0, fallback: 0, odd: 0, bySheet: {} };
        for (let cy = 0; cy < H; cy += CHUNK)
            for (let cx = 0; cx < W; cx += CHUNK)
                c.addChild(renderChunk(map, terr, sheets, TS,
                    cx, cy, stats, seed).container);
        return { container: c, stats };
    }

    // ── оверлей ЛЕСНЫХ МАССИВОВ (просил юзер): wood.png поверх тайлов ─────
    // местности. Лист — прозрачный dual-grid 4×4 по 32px (фича = чаща:
    // индекс 12 без углов полностью прозрачен, 6 полон — конвенция
    // TILE_CORNERS как у местности). Маска — чащи worldGen (ter===FOREST,
    // чащи непроходимы, дороги их прорезают → под дорогами леса нет);
    // рендер-тайл (i,j) накрывает углы 4 клеток данных, безлесные тайлы
    // (ключ 0) не спрайтятся вовсе — сплошной лес = плотная крона
    function renderForestChunk(map, sheets, TS, x0, y0, stats) {
        const GEN = globalThis.GAME_WORLDGEN, T = GEN.T;
        const W = map.w, H = map.h, s32 = sheets.wood.ts; // тайл листа
        const st = stats || { tiles: 0, skipped: 0, scale: TS / s32 };
        const c = new PIXI.Container();
        const at = (x, y) => (x < 0 || y < 0 || x >= W || y >= H) ? 0
            : (map.ter[y * W + x] === T.FOREST ? 1 : 0);
        const xe = Math.min(W, x0 + CHUNK), ye = Math.min(H, y0 + CHUNK);
        for (let j = y0; j < ye; j++) for (let i = x0; i < xe; i++) {
            const key = at(i - 1, j - 1) * 8 + at(i, j - 1) * 4
                + at(i - 1, j) * 2 + at(i, j);
            if (!key) { st.skipped++; continue; }
            const spr = new PIXI.Sprite(sheets.wood.textures[LOOKUP[key]]);
            spr.position.set(i * TS, j * TS);
            spr.scale.set(TS / s32);
            c.addChild(spr);
            st.tiles++;
        }
        return { container: c, stats: st };
    }
    function renderForest(map, sheets, TS) {
        const W = map.w, H = map.h;
        const c = new PIXI.Container();
        const stats = { tiles: 0, skipped: 0, scale: TS / sheets.wood.ts };
        for (let cy = 0; cy < H; cy += CHUNK)
            for (let cx = 0; cx < W; cx += CHUNK)
                c.addChild(renderForestChunk(map, sheets, TS,
                    cx, cy, stats).container);
        return { container: c, stats };
    }

    // ── деревья лесных массивов (просил юзер: спрайты images/tiles/trees
    // поверх тайлов чащи). Раскладка детерминирована сидом карты (hash2
    // клетки: есть/нет, номер спрайта, флип, сдвиг) — считается при
    // построении чанка, в сейв не пишется. Дерево стоит в центре клетки
    // (анкер в низу — ствол на земле), ~48% клеток чащи заняты (просил
    // юзер: на 20% реже прежних 60%). СПИСОК СПРАЙТОВ, не контейнер:
    // деревья живут в общем y-sort слое объектов сцены вместе с горами,
    // городами, подземельями и героем (просил юзер: z-order по Y)
    function renderTreesChunk(map, treeTex, TS, seed, x0, y0) {
        const GEN = globalThis.GAME_WORLDGEN, T = GEN.T;
        const W = map.w, H = map.h;
        const sprites = [];
        const xe = Math.min(W, x0 + CHUNK), ye = Math.min(H, y0 + CHUNK);
        for (let j = y0; j < ye; j++) for (let i = x0; i < xe; i++) {
            if (map.ter[j * W + i] !== T.FOREST) continue;
            const roll = GEN.hash2(i, j, seed ^ 0x51ab);
            if (roll >= 0.48) continue; // ~48% клеток чащи с деревом
            // вид дерева — по ЗОНЕ СТИХИИ клетки (просил юзер: разные
            // виды деревьев в разных зонах; выбор детерминирован сидом
            // как прежде — номер из набора зоны по hash2 клетки)
            const el = GEN.ELEMS[map.zone[j * W + i]] || "strength";
            const set = GEN.TREE_SETS[el] || [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
            const num = set[(GEN.hash2(i, j, seed ^ 0x77d2) * set.length) | 0];
            const tex = treeTex[num - 1];
            const spr = new PIXI.Sprite(tex);
            spr.anchor.set(0.5, 1);
            spr.scale.x = GEN.hash2(i, j, seed ^ 0x99e1) < 0.5 ? -1 : 1;
            spr.position.set(
                (i + 0.5) * TS + (GEN.hash2(i, j, seed ^ 0xbb3f) - 0.5)
                    * TS * 0.6,
                (j + 1) * TS + 3);
            spr.zIndex = spr.position.y; // y-sort: низ ствола
            spr.__tree = num; spr.__elem = el; // тест-хук treeCensus
            sprites.push(spr);
        }
        return { sprites, trees: sprites.length };
    }

    // ── болота (просил юзер): swamp.png — прозрачный dual-grid оверлей
    // 4×4 по 32px (конвенция TILE_CORNERS, как wood) поверх чёрного
    // тлена (подложку кладёт renderChunk, болото в тайлы не попадает),
    // маска — болота worldGen (ter===SWAMP). Безлесные тайлы (ключ 0)
    // не спрайтятся. Рисуется ДО дорог/мостов (гать поверх болота)
    function renderSwampChunk(map, sheets, TS, x0, y0, stats) {
        const GEN = globalThis.GAME_WORLDGEN, T = GEN.T;
        const W = map.w, H = map.h, s32 = sheets.swamp.ts;
        const st = stats || { tiles: 0, skipped: 0, scale: TS / s32 };
        const c = new PIXI.Container();
        const at = (x, y) => (x < 0 || y < 0 || x >= W || y >= H) ? 0
            : (map.ter[y * W + x] === T.SWAMP ? 1 : 0);
        const xe = Math.min(W, x0 + CHUNK), ye = Math.min(H, y0 + CHUNK);
        for (let j = y0; j < ye; j++) for (let i = x0; i < xe; i++) {
            const key = at(i - 1, j - 1) * 8 + at(i, j - 1) * 4
                + at(i - 1, j) * 2 + at(i, j);
            if (!key) { st.skipped++; continue; }
            const spr = new PIXI.Sprite(sheets.swamp.textures[LOOKUP[key]]);
            spr.position.set(i * TS, j * TS);
            spr.scale.set(TS / s32);
            c.addChild(spr);
            st.tiles++;
        }
        return { container: c, stats: st };
    }
    function renderSwamp(map, sheets, TS) {
        const W = map.w, H = map.h;
        const c = new PIXI.Container();
        const stats = { tiles: 0, skipped: 0, scale: TS / sheets.swamp.ts };
        for (let cy = 0; cy < H; cy += CHUNK)
            for (let cx = 0; cx < W; cx += CHUNK)
                c.addChild(renderSwampChunk(map, sheets, TS,
                    cx, cy, stats).container);
        return { container: c, stats };
    }

    // ── дороги (просил юзер): roads.png — 11 видов сеткой 4×3 по 32px
    // с поворотами и перекрёстками, прозрачный оверлей НА МЕСТНОСТЬ.
    // вид по маске 4-соседей дороги/моста (через мост дорога
    // продолжается): бит 1=N, 2=E, 4=S, 8=W. Таблица свержена ЗАМЕРОМ
    // альфы краёв листа (просвет по краю тайла = нет открытия):
    // 0 крест, 1 N-S, 2 E-W, 3 поворот N+E, 4 N+W, 5 S+W, 6 E+S,
    // 7 T(N,E,S), 8 T(N,S,W), 9 T(E,S,W), 10 T(N,E,W), 11 пусто.
    // Тупики (один сосед) — прямой в сторону соседа, изолированная
    // клетка — вертикаль
    const ROAD_TILE = [1, 1, 2, 3, 1, 1, 6, 7, 2, 4, 2, 10, 5, 8, 9, 0];
    function renderRoadsChunk(map, roadTex, TS, x0, y0, stats) {
        const GEN = globalThis.GAME_WORLDGEN, T = GEN.T;
        const W = map.w, H = map.h;
        const st = stats || { tiles: 0, skipped: 0 };
        const c = new PIXI.Container();
        const cn = (x, y) => {
            if (x < 0 || y < 0 || x >= W || y >= H) return 0;
            const t = map.ter[y * W + x];
            return t === T.ROAD || t === T.BRIDGE ? 1 : 0;
        };
        const s32 = roadTex[0].width;
        const xe = Math.min(W, x0 + CHUNK), ye = Math.min(H, y0 + CHUNK);
        for (let j = y0; j < ye; j++) for (let i = x0; i < xe; i++) {
            if (map.ter[j * W + i] !== T.ROAD) { st.skipped++; continue; }
            const mask = cn(i, j - 1) | cn(i + 1, j) << 1
                | cn(i, j + 1) << 2 | cn(i - 1, j) << 3;
            const spr = new PIXI.Sprite(roadTex[ROAD_TILE[mask]]);
            spr.position.set(i * TS, j * TS);
            spr.scale.set(TS / s32);
            c.addChild(spr);
            st.tiles++;
        }
        return { container: c, stats: st };
    }

    // ── мосты (W51, юзер): moats.png — 11 видов сеткой 4×3 по 32px,
    // раскладка и ориентация КАК У ДОРОГ roads.png (крест, прямые,
    // повороты, T-стыки, 12-й слот пуст — свержено замером альфы и
    // кропом клеток). Замена заглушки-настила (доски Graphics без
    // ориентации). Вид по маске 4-соседей = таблица ROAD_TILE, через
    // мост продолжаются мосты И дороги — уступ моста упирается в
    // дорогу берега и должен показать открытие в её сторону (та же
    // семантика соседей, что у renderRoadsChunk). Изолированная
    // клетка — вертикаль, как у дорог
    function renderMoatsChunk(map, moatTex, TS, x0, y0, stats) {
        const GEN = globalThis.GAME_WORLDGEN, T = GEN.T;
        const W = map.w, H = map.h;
        const st = stats || { tiles: 0, skipped: 0 };
        const c = new PIXI.Container();
        const cn = (x, y) => {
            if (x < 0 || y < 0 || x >= W || y >= H) return 0;
            const t = map.ter[y * W + x];
            return t === T.ROAD || t === T.BRIDGE ? 1 : 0;
        };
        const s32 = moatTex[0].width;
        const xe = Math.min(W, x0 + CHUNK), ye = Math.min(H, y0 + CHUNK);
        for (let j = y0; j < ye; j++) for (let i = x0; i < xe; i++) {
            if (map.ter[j * W + i] !== T.BRIDGE) { st.skipped++; continue; }
            const mask = cn(i, j - 1) | cn(i + 1, j) << 1
                | cn(i, j + 1) << 2 | cn(i - 1, j) << 3;
            const spr = new PIXI.Sprite(moatTex[ROAD_TILE[mask]]);
            spr.position.set(i * TS, j * TS);
            spr.scale.set(TS / s32);
            c.addChild(spr);
            st.tiles++;
        }
        return { container: c, stats: st };
    }

    // ── горы (просил юзер): спрайты вместо заглушки, ТОТ ЖЕ СЛОЙ
    // ОБЪЕКТОВ, что деревья (общий y-sort сцены). ГУСТО (просил юзер:
    // спрайтов больше, близко друг к другу — в хребте без просветов-
    // дырок): ~75% горных клеток со спрайтом, БЕЗ прореживания — горы
    // 70–135px на шаге 32px смыкаются в массив. W393 (юзер): набор — по
    // стихии ЗОНЫ клетки (mtnTex[стихия], montain/<стихия>/1..16.png):
    // хребет на стыке зон — наполовину снежный, наполовину песчаный.
    // Правило чисто хэшевое, чанковые границы не рвут раскладку
    function mountAnchor(map, seed, x, y) {
        const GEN = globalThis.GAME_WORLDGEN, T = GEN.T;
        const W = map.w, H = map.h;
        if (x < 0 || y < 0 || x >= W || y >= H) return false;
        if (map.ter[y * W + x] !== T.MOUNTAIN) return false;
        return GEN.hash2(x, y, seed ^ 0x4d71) < 0.75;
    }
    function renderMountainsChunk(map, mtnTex, TS, seed, x0, y0) {
        const GEN = globalThis.GAME_WORLDGEN;
        const W = map.w, H = map.h;
        const sprites = [];
        const xe = Math.min(W, x0 + CHUNK), ye = Math.min(H, y0 + CHUNK);
        for (let j = y0; j < ye; j++) for (let i = x0; i < xe; i++) {
            if (!mountAnchor(map, seed, i, j)) continue;
            const set = mtnTex[GEN.ELEMS[map.zone[j * W + i]]]
                || mtnTex.strength;
            const tex = set[(GEN.hash2(i, j, seed ^ 0x4d72)
                * set.length) | 0];
            const spr = new PIXI.Sprite(tex);
            spr.anchor.set(0.5, 1);
            spr.scale.x = GEN.hash2(i, j, seed ^ 0x4d73) < 0.5 ? -1 : 1;
            spr.position.set(
                (i + 0.5) * TS + (GEN.hash2(i, j, seed ^ 0x4d74) - 0.5)
                    * TS * 0.5,
                (j + 1) * TS + 2);
            spr.zIndex = spr.position.y;
            sprites.push(spr);
        }
        return { sprites, mountains: sprites.length };
    }

    globalThis.GAME_WORLDTILES = {
        // V11: мосты moats.png (W51, юзер) вместо заглушки-настила —
        // renderMoatsChunk, вид по маске 4-соседей (таблица ROAD_TILE);
        // V10: берега без травяных колец — пары земля/снег/песок/магия с
        // водой (листы <t>_water юзера, W50); стык двух суш у воды рендер
        // сводит земляным листом (чужой угол — землёй);
        // V9: варианты заливки — ВСЕ местности (dirt/grass/snow/sand/
        // waste/magic/water, просил юзер волна 14); V8 — первый лист
        // вариантов (sand.png, пустыня); V7 — болота оверлеем поверх
        // тлена (без кромок terrainOf, подложка waste в renderChunk),
        // пара трава|болото из PAIRS убрана
        V: 11, CHUNK, DIRT, GRASS, SNOW, SAND, WASTE, MAGIC, WATER, SWAMP,
        NAME, ZONE_TERRAIN, PAIRS, SOLID, VARIANTS, MINI, terrainOf,
        LOOKUP, ROAD_TILE,
        render, renderChunk, renderForest, renderForestChunk,
        renderSwamp, renderSwampChunk, renderRoadsChunk, renderMoatsChunk,
        renderTreesChunk, renderMountainsChunk, pairOK,
    };
})();
