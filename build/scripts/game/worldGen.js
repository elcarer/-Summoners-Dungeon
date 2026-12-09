// ГЕНЕРАТОР ГЛОБАЛЬНОЙ КАРТЫ ОТКРЫТОГО МИРА (просил юзер). Референсы:
// Shandalar — континент из цветных регионов со столицами-замками,
// бродячими врагами и подземельями; forge-adventure — карта-сетка с
// объектами (enemy/shop/inn/entry). У нас карта 384×256 клетки (клетка
// мира 32px → 12288×8192; вдвое больше — города редкие, якоря ≥30
// клеток, просил юзер), 6 зон по стихиям: опорные центры стоят по
// секторам 3×2 (верхний ряд Сила/Рост/Мудрость, нижний Тлен/Честь/Время),
// но с БОЛЬШИМ дрожанием, а границы — вороной с двухоктавным шумом
// (просил юзер: расположение чуть хаотичнее, границы неровные —
// естественная картография); осколки зон, отколотые шумом,
// перекрашиваются в соседнюю зону — каждая зона связна. В каждой зоне:
// столица 5×4 клетки, 9–11 городов 5×3 клетки и подземелье стихии —
// под спрайт пещеры 6×4 клетки (просил юзер). Города стоят редко —
// минимум ~9 клеток между якорями (просил юзер ×2 к прежнему). Путь
// преграждают горные хребты по границам зон, чащи, БОЛОТА Тлена
// (ровные округлые кляксы, просил юзер), реки и озёра; населённые
// пункты связывают дороги
// (A* сквозь препятствия = перевал, через воду = мост), поэтому весь
// мир гарантированно проходим от любого города к любому.
// Город = якорь-площадь (проходимая клетка, к ней приходит дорога) +
// стены-клетки здания (непроходимы). Генерация ДЕТЕРМИНИРОВАНА сидом:
// один сид — одна карта. «Новая игра» крутит сид, сейв хранит его.
// Совместимость со старыми сейвами не ведётся (правило юзера W63).
// Точки спавна диких врагов зон (8e, ~12 на зону, просил юзер W29) —
// добавленные данные: рельеф не меняют. Модуль чистый: PIXI не касается.
(function () {
    // V9: воды в зоне Тлена нет вовсе (русла обрываются у его границ),
    // болота отступают на клетку от границ зоны — без стыков с чужими
    // биомами
    // v16 — враги открытого мира не спавнятся у старта героя (W44, юзер):
    // стражи данжей/мостов/Тлена у стартовых точек удаляются, дикие —
    // не ближе 16 клеток
    // v17 — дороги в обход городов (W45, юзер): A* не режет спрайт города
    // (footprint 9×6/9×7.5 клеток — с W42 тело непроходимо, дорога к
    // «воротам» подходила сквозь него)
    const W = 384, H = 256;
    const ELEMS = ["strength", "growth", "wisdom", "decay", "honor", "time"];
    // деревья лесных массивов по зонам стихий (просил юзер): вместо
    // одинаковых деревьев везде — свой набор спрайтов images/tiles/trees/
    // <n>.png в каждой зоне (число — номер файла; добор — из остальных)
    const TREE_SETS = {
        strength: [6, 10],
        // 8 убран из леса Роста (лишний там, просил юзер)
        growth: [1, 2, 3, 5, 7, 9, 10],
        wisdom: [4, 5, 8],
        decay: [1, 8, 10],
        honor: [6, 9, 10],
        time: [1, 10],
    };
    // сетка зон 3×2: индекс k — колонка k%3, ряд (k/3|0), сектор 128×128
    const ZONE_ADJ = [[0, 1], [1, 2], [3, 4], [4, 5], [0, 3], [1, 4], [2, 5]];
    // вход в подземелье стихии (id данжа из CAVES; hon — «Скоро…»)
    const ELEM_CAVE = {
        strength: "gob", growth: "grw", wisdom: "wis",
        decay: "dec", honor: "hon", time: "tim",
    };
    const ELEM_CAVE_LABEL = {
        strength: "world.cave", growth: "world.caveGrowth",
        wisdom: "world.caveWisdom", decay: "world.caveDecay",
        honor: "world.caveHonor", time: "world.caveTime",
        strGro: "world.caveStrGro", // W54: «Рыжий лес»
        groHon: "world.caveGh", // W61: «Белая пуща»
        honWis: "world.caveHw", // W75: «Небесный дворец»
        wisTim: "world.caveWt", // W79: «Магодром»
        timDec: "world.caveNec", // W82: «Некро-раскопки»
        decStr: "world.caveDstr", // W95: «Портал в бездну»
    };
    // габариты зданий в клетках (просил юзер): город 5×3, столица 5×4;
    // (gx,gy) POI — якорь-площадь: у города нижняя средняя клетка,
    // у столицы — центральная. Данж — 6×4 под спрайт пещеры (просил юзер);
    // наблюдательная башня (W182, юзер) — 3×3 под спрайт 96×103
    const KIND_SIZE = { town: { w: 5, h: 3 }, capital: { w: 5, h: 4 },
        dungeon: { w: 6, h: 4 }, tower: { w: 3, h: 3 },
        alch: { w: 3, h: 2 }, // W254: дом алхимика (не POI — map.alchemy)
        cache: { w: 3, h: 2 } }; // W264: Тайник древних (не POI — map.caches)
    // минимальная дистанция между якорями POI зоны (просил юзер ×2 к
    // редкости на карте вдвое больше: было 15 на карте 192×128)
    const MIN_POI_DIST = 30;
    // кучек золота на зону стихии (секция 8f); W255 юзер: вдвое больше — 7 → 14
    const GOLD_PER_ZONE = 14;

    // террен-коды клетки: земля/гора/лес/вода/дорога/мост/болото
    const T_GROUND = 0, T_MOUNTAIN = 1, T_FOREST = 2, T_WATER = 3,
        T_ROAD = 4, T_BRIDGE = 5, T_SWAMP = 6;

    // ── детерминированный ГПСЧ (mulberry32) и целочисленный хэш ─────────
    function mulberry32(a) {
        return function () {
            a |= 0; a = (a + 0x6D2B79F5) | 0;
            let t = Math.imul(a ^ (a >>> 15), 1 | a);
            t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }
    function hash2(x, y, k) {
        let h = (x * 374761393 + y * 668265263 + k * 2246822519) | 0;
        h = Math.imul(h ^ (h >>> 13), 1274126177);
        return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
    }
    const smooth = (t) => t * t * (3 - 2 * t);
    // value-noise по блокам 8×8 (билинейно, со сглаживанием) — орга-
    // нические границы зон и неровности хребтов
    function vnoise(x, y, k) {
        const bx = x / 8, by = y / 8;
        const x0 = Math.floor(bx), y0 = Math.floor(by);
        const fx = smooth(bx - x0), fy = smooth(by - y0);
        const c00 = hash2(x0, y0, k), c10 = hash2(x0 + 1, y0, k);
        const c01 = hash2(x0, y0 + 1, k), c11 = hash2(x0 + 1, y0 + 1, k);
        return (c00 * (1 - fx) + c10 * fx) * (1 - fy)
            + (c01 * (1 - fx) + c11 * fx) * fy;
    }

    // ── бинарная куча для A* ─────────────────────────────────────────────
    function hPush(h, item, f) {
        h.push({ item, f });
        let i = h.length - 1;
        while (i > 0) {
            const p = (i - 1) >> 1;
            if (h[p].f <= h[i].f) break;
            const t = h[p]; h[p] = h[i]; h[i] = t;
            i = p;
        }
    }
    function hPop(h) {
        const top = h[0], last = h.pop();
        if (h.length) {
            h[0] = last;
            let i = 0;
            for (;;) {
                const l = 2 * i + 1, r = l + 1;
                let m = i;
                if (l < h.length && h[l].f < h[m].f) m = l;
                if (r < h.length && h[r].f < h[m].f) m = r;
                if (m === i) break;
                const t = h[m]; h[m] = h[i]; h[i] = t;
                i = m;
            }
        }
        return top;
    }

    // спираль от клетки: первый элемент, удовлетв. предикату
    function spiral(cx, cy, pred, maxR) {
        if (pred(cx, cy)) return { x: cx, y: cy };
        for (let r = 1; r <= maxR; r++) {
            for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
                if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
                if (pred(cx + dx, cy + dy)) return { x: cx + dx, y: cy + dy };
            }
        }
        return null;
    }

    // клетки здания вокруг якоря-площади: [x, y, isAnchor]
    function footCells(kind, gx, gy) {
        const s = KIND_SIZE[kind];
        const x0 = gx - ((s.w - 1) >> 1), y0 = gy - (s.h - 1); // низ по якорю
        const cells = [];
        for (let y = y0; y < y0 + s.h; y++)
            for (let x = x0; x < x0 + s.w; x++) cells.push([x, y, x === gx && y === gy]);
        return cells;
    }

    function generate(seed) {
        seed = seed | 0;
        const rng = mulberry32(seed);
        const N = W * H;
        const ter = new Array(N).fill(T_GROUND);
        const zone = new Array(N).fill(0);
        const blocked = new Array(N).fill(0); // стены зданий (для коллизий)

        // ── 1. центры зон: опорная сетка 3×2 с большим ДРОЖАНИЕМ
        // (просил юзер: расположение зон чуть хаотичнее) ────────────────────
        const centers = ELEMS.map((elem, k) => ({
            elem,
            x: 64.5 + (k % 3) * 128 + (rng() - 0.5) * 60,
            y: 64.5 + ((k / 3) | 0) * 128 + (rng() - 0.5) * 60,
        }));
        // «расстояние» до зоны с ДВУХОКТАВНЫМ шумом — границы зон неровные,
        // волнистые (просил юзер: естественная картография, а не сетка)
        const zoneDist = (x, y, k) =>
            Math.hypot(x - centers[k].x, y - centers[k].y)
            + (vnoise(x, y, 91 + k) - 0.5) * 26
            + (vnoise(x, y, 151 + k) - 0.5) * 12;
        for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
            let best = 0, bd = Infinity;
            for (let k = 0; k < 6; k++) {
                const d = zoneDist(x, y, k);
                if (d < bd) { bd = d; best = k; }
            }
            zone[y * W + x] = best;
        }
        // связность зон: шум рвёт вороную на осколки — у каждой зоны
        // оставляем крупнейшую компоненту (4-соседство), осколки
        // перекрашиваются в соседнюю зону (мажоритарно по 4-границе),
        // до стабилизации; зона без «дыр» из чужих кусков
        for (let pass = 0; pass < 6; pass++) {
            const comp = new Int32Array(N).fill(-1);
            const cZone = [], cSize = [], cCells = [];
            for (let i0 = 0; i0 < N; i0++) {
                if (comp[i0] >= 0) continue;
                const id = cZone.length, z = zone[i0];
                const cells = [i0];
                comp[i0] = id;
                for (let qi = 0; qi < cells.length; qi++) {
                    const c = cells[qi], cx = c % W, cy = (c / W) | 0;
                    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
                        const nx = cx + dx, ny = cy + dy;
                        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
                        const ni = ny * W + nx;
                        if (comp[ni] < 0 && zone[ni] === z) {
                            comp[ni] = id; cells.push(ni);
                        }
                    }
                }
                cZone.push(z); cSize.push(cells.length); cCells.push(cells);
            }
            const big = new Array(6).fill(-1);
            for (let c = 0; c < cZone.length; c++)
                if (big[cZone[c]] < 0 || cSize[c] > cSize[big[cZone[c]]])
                    big[cZone[c]] = c;
            let moved = 0;
            for (let c = 0; c < cZone.length; c++) {
                const z = cZone[c];
                if (big[z] === c) continue;
                const cnt = new Array(6).fill(0);
                for (const cell of cCells[c]) {
                    const cx = cell % W, cy = (cell / W) | 0;
                    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
                        const nx = cx + dx, ny = cy + dy;
                        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
                        const nz = zone[ny * W + nx];
                        if (nz !== z) cnt[nz]++;
                    }
                }
                let to = -1, best = 0;
                for (let z2 = 0; z2 < 6; z2++)
                    if (cnt[z2] > best) { best = cnt[z2]; to = z2; }
                if (to < 0) to = (z + 1) % 6; // осколок без чужой границы
                for (const cell of cCells[c]) zone[cell] = to;
                moved++;
            }
            if (!moved) break;
        }

        // ── 2. горные хребты по границам зон (проходы остаются: гора
        // ставится с вероятностью, дороги дорежут перевалы) + короткие
        // хребты внутри зон. Толщина ОТ 2 КЛЕТОК (просил юзер — на виде
        // без зума одинарные слишком тонкие): основная маска расширяется
        // на соседа с вероятностью, проходы не зарастают целиком ──────
        const ridge = new Uint8Array(N);
        for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
            let d1 = Infinity, d2 = Infinity;
            for (let k = 0; k < 6; k++) {
                const d = zoneDist(x, y, k);
                if (d < d1) { d2 = d1; d1 = d; } else if (d < d2) d2 = d;
            }
            if (d2 - d1 < 3.5 && hash2(x, y, 777) < 0.74) ridge[y * W + x] = 1;
        }
        for (let k = 0; k < 6; k++) {
            const ridges = 1 + (rng() < 0.6 ? 1 : 0);
            for (let r = 0; r < ridges; r++) {
                let x = 6 + (rng() * (W - 12)) | 0, y = 6 + (rng() * (H - 12)) | 0;
                const len = 12 + (rng() * 12) | 0;
                for (let s = 0; s < len; s++) {
                    const i = y * W + x;
                    if (zone[i] === k) ridge[i] = 1;
                    if (rng() < 0.5) x += rng() < 0.5 ? -1 : 1;
                    else y += rng() < 0.5 ? -1 : 1;
                    x = Math.max(3, Math.min(W - 4, x));
                    y = Math.max(3, Math.min(H - 4, y));
                }
            }
        }
        // расширение на 1 соседа — хребты становятся в 2-3 клетки
        const ridge2 = ridge.slice();
        for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
            const i = y * W + x;
            if (ridge2[i]) continue;
            let near = false;
            for (let dy = -1; dy <= 1 && !near; dy++)
                for (let dx = -1; dx <= 1; dx++) {
                    if (!dx && !dy) continue;
                    if (ridge[(y + dy) * W + x + dx]) { near = true; break; }
                }
            if (near && hash2(x, y, 778) < 0.8) ridge2[i] = 1;
        }
        for (let i = 0; i < N; i++) if (ridge2[i]) ter[i] = T_MOUNTAIN;

        // ── 3. чащи: «острова»-пятна с РВАНЫМИ КРАЯМИ (просил юзер: прежние
        // блуждания с дрейфом давали ленты и кольца с дырами — не похоже на
        // лес). Ядро растёт КОМПАКТНО — новая клетка только по соседству с
        // уже покрашенной (клякса без дыр и без лент), отростки-языки
        // выступают НАРУЖУ короткими кончиками. Полости, окружённые чащей,
        // заливаются лесом — дырок внутри массивов нет. В зоне Роста блобов
        // больше (количество сбалансировано, чтобы зона не заросла целиком)
        for (let k = 0; k < 6; k++) {
            const grove = ELEMS[k] === "growth";
            const blobs = (grove ? 20 : 12) + (rng() * (grove ? 9 : 6)) | 0;
            for (let b = 0; b < blobs; b++) {
                let x = Math.max(4, Math.min(W - 5,
                    (centers[k].x + (rng() - 0.5) * 116) | 0));
                let y = Math.max(4, Math.min(H - 5,
                    (centers[k].y + (rng() - 0.5) * 116) | 0));
                const paint = (px, py) => {
                    const i = py * W + px;
                    if (zone[i] === k && ter[i] === T_GROUND) ter[i] = T_FOREST;
                };
                // ядро-клякса: рост по краю (edge-набор соседей покрашенного)
                // — остров растёт «пятном», ленты исключены по построению.
                // В зоне Роста массивы ВДВОЕ БОЛЬШЕ (просил юзер)
                const size = grove ? 110 + (rng() * 70) | 0 // 110..179
                    : 55 + (rng() * 35) | 0; // 55..89
                const edge = [];
                const addEdge = (px, py) => {
                    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
                        const nx = px + dx, ny = py + dy;
                        if (nx < 3 || ny < 3 || nx >= W - 3 || ny >= H - 3) continue;
                        const ni = ny * W + nx;
                        if (ter[ni] !== T_FOREST) edge.push([nx, ny]);
                    }
                };
                paint(x, y);
                addEdge(x, y);
                for (let s = 0; s < size && edge.length; s++) {
                    const e = (rng() * edge.length) | 0;
                    const [ex, ey] = edge[e];
                    edge.splice(e, 1);
                    const ei = ey * W + ex;
                    if (ter[ei] === T_FOREST) continue; // обросла из другого края
                    paint(ex, ey);
                    addEdge(ex, ey);
                }
                // отростки-кончики из периметра ядра — рваные края
                // (просил юзер: «выступающие наружу кончики пятен леса»)
                const twigs = 2 + (rng() * 3) | 0; // 2..4
                for (let tw = 0; tw < twigs; tw++) {
                    // старт — покрашенная клетка с не-лесным соседом
                    let sx = -1, sy = -1;
                    for (let tries = 0; tries < 40; tries++) {
                        const tx = 3 + (rng() * (W - 6)) | 0;
                        const ty = 3 + (rng() * (H - 6)) | 0;
                        if (zone[ty * W + tx] !== k || ter[ty * W + tx] !== T_FOREST)
                            continue;
                        const near = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(
                            ([dx, dy]) => {
                                const ni = (ty + dy) * W + tx + dx;
                                return zone[ni] === k && ter[ni] === T_GROUND;
                            });
                        if (near) { sx = tx; sy = ty; break; }
                    }
                    if (sx < 0) continue;
                    let ang = Math.atan2(sy - centers[k].y, sx - centers[k].x);
                    const len = 5 + (rng() * 7) | 0; // 5..11 — короткий язык
                    let cx2 = sx, cy2 = sy;
                    for (let s = 0; s < len; s++) {
                        if (rng() < 0.5) ang += (rng() - 0.5) * 1.0; // виляет
                        cx2 += Math.abs(Math.cos(ang)) > 0.4
                            ? Math.sign(Math.cos(ang)) : 0;
                        cy2 += Math.abs(Math.sin(ang)) > 0.4
                            ? Math.sign(Math.sin(ang)) : 0;
                        cx2 = Math.max(3, Math.min(W - 4, cx2));
                        cy2 = Math.max(3, Math.min(H - 4, cy2));
                        paint(cx2, cy2);
                        if (rng() < 0.45) // язык в 2 клетки толщиной
                            paint(cx2 + (rng() < 0.5 ? 1 : -1), cy2);
                    }
                }
            }
        }
        // заливка дыр (просил юзер: дырок внутри лесных массивов быть не
        // должно): всё не-лес, НЕдостижимое от рамки карты по не-лесу, —
        // полость внутри чащи, красится лесом (горы полостей не трогаем)
        {
            const out = new Uint8Array(N);
            const q = [];
            const push = (i) => {
                if (!out[i] && ter[i] !== T_FOREST) { out[i] = 1; q.push(i); }
            };
            for (let x = 0; x < W; x++) { push(x); push((H - 1) * W + x); }
            for (let y = 0; y < H; y++) { push(y * W); push(y * W + W - 1); }
            for (let qi = 0; qi < q.length; qi++) {
                const c = q[qi], cx = c % W, cy = (c / W) | 0;
                if (cx > 0) push(c - 1);
                if (cx < W - 1) push(c + 1);
                if (cy > 0) push(c - W);
                if (cy < H - 1) push(c + W);
            }
            for (let i = 0; i < N; i++)
                if (!out[i] && ter[i] === T_GROUND) ter[i] = T_FOREST;
        }

        // ── 3b. болота зоны Тлена (просил юзер): по образцу лесов —
        // компактные кляксы edge-ростом, но БЕЗ языков и с ОКРУГЛЕНИЕМ:
        // два прохода сглаживания (вмятины зарастают при ≥5 болотных
        // соседях из 8, одинокие ушки срезаются при ≤2) дают ровные
        // округлые края. Полости, окружённые болотом, заливаются —
        // дырок внутри массивов нет
        {
            const k = 3; // ELEMS[3] === "decay"
            const blobs = 10 + (rng() * 5) | 0; // 10..14 клякс
            const paintS = (px, py) => {
                const i = py * W + px;
                if (zone[i] === k && ter[i] === T_GROUND) ter[i] = T_SWAMP;
            };
            for (let b = 0; b < blobs; b++) {
                let x = Math.max(4, Math.min(W - 5,
                    (centers[k].x + (rng() - 0.5) * 100) | 0));
                let y = Math.max(4, Math.min(H - 5,
                    (centers[k].y + (rng() - 0.5) * 100) | 0));
                const size = 55 + (rng() * 35) | 0; // 55..89, как у лесов
                const edge = [];
                const addEdge = (px, py) => {
                    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
                        const nx = px + dx, ny = py + dy;
                        if (nx < 3 || ny < 3 || nx >= W - 3 || ny >= H - 3) continue;
                        const ni = ny * W + nx;
                        if (ter[ni] !== T_SWAMP) edge.push([nx, ny]);
                    }
                };
                paintS(x, y);
                addEdge(x, y);
                for (let s = 0; s < size && edge.length; s++) {
                    const e = (rng() * edge.length) | 0;
                    const [ex, ey] = edge[e];
                    edge.splice(e, 1);
                    if (ter[ey * W + ex] === T_SWAMP) continue;
                    paintS(ex, ey);
                    addEdge(ex, ey);
                }
            }
            // округление краёв: 2 прохода по 8-соседям
            for (let it = 0; it < 2; it++) {
                const src = ter.slice();
                for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
                    const i = y * W + x;
                    let n8 = 0;
                    for (let dy = -1; dy <= 1; dy++)
                        for (let dx = -1; dx <= 1; dx++) {
                            if (!dx && !dy) continue;
                            if (src[(y + dy) * W + x + dx] === T_SWAMP) n8++;
                        }
                    if (ter[i] === T_GROUND && zone[i] === k && n8 >= 5)
                        ter[i] = T_SWAMP; // вмятина заросла
                    else if (ter[i] === T_SWAMP && n8 <= 2)
                        ter[i] = T_GROUND; // ушко срезано
                }
            }
            // заливка дыр болот (зеркало лесной): не-болото, НЕдостижимое
            // от рамки по не-болоту, — полость внутри кляксы, красится
            {
                const out = new Uint8Array(N);
                const q = [];
                const push = (i) => {
                    if (!out[i] && ter[i] !== T_SWAMP) { out[i] = 1; q.push(i); }
                };
                for (let x = 0; x < W; x++) { push(x); push((H - 1) * W + x); }
                for (let y = 0; y < H; y++) { push(y * W); push(y * W + W - 1); }
                for (let qi = 0; qi < q.length; qi++) {
                    const c = q[qi], cx = c % W, cy = (c / W) | 0;
                    if (cx > 0) push(c - 1);
                    if (cx < W - 1) push(c + 1);
                    if (cy > 0) push(c - W);
                    if (cy < H - 1) push(c + W);
                }
                for (let i = 0; i < N; i++)
                    if (!out[i] && ter[i] === T_GROUND) ter[i] = T_SWAMP;
            }
            // болота — строго в глубине Тлена (просил юзер: болото —
            // спрайт на прозрачном фоне ПОВЕРХ чёрного тлена, никаких
            // переходных колец): клетка с чужой зоной в чебышёв-1
            // срезается, чтобы болото не стыковалось с другим биомом
            for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
                const i = y * W + x;
                if (ter[i] !== T_SWAMP) continue;
                let inner = true;
                for (let dy = -1; dy <= 1 && inner; dy++)
                    for (let dx = -1; dx <= 1; dx++)
                        if (zone[(y + dy) * W + x + dx] !== k) {
                            inner = false;
                            break;
                        }
                if (!inner) ter[i] = T_GROUND;
            }
        }

        // ── 4. реки (извилистые, сверху вниз / слева направо) и озёра ─────
        // русло ОТ 3 КЛЕТКИ (просил юзер: ещё на 1 толще прежних двух) —
        // вторая и третья параллельные протоки всегда;
        // река прорезает горы и чащи (каньон), но не рамку карты.
        // ВОДЫ В ТЛЕНЕ НЕТ (просил юзер): putW не красит зону Тлена —
        // русла и озёра обрываются у его границ
        const putW = (i) => { if (zone[i] !== 3) ter[i] = T_WATER; };
        const rivers = 6 + (rng() < 0.5 ? 1 : 0);
        for (let r = 0; r < rivers; r++) {
            const vertical = rng() < 0.55;
            if (vertical) {
                let x = 8 + (rng() * (W - 16)) | 0;
                for (let y = 2; y < H - 2; y++) {
                    putW(y * W + x);
                    if (x + 1 < W - 2) putW(y * W + x + 1);
                    if (x + 2 < W - 2) putW(y * W + x + 2);
                    x += (rng() < 0.55 ? 0 : rng() < 0.5 ? -1 : 1);
                    x = Math.max(4, Math.min(W - 5, x));
                }
            } else {
                let y = 8 + (rng() * (H - 16)) | 0;
                for (let x = 2; x < W - 2; x++) {
                    putW(x + y * W);
                    if (y + 1 < H - 2) putW(x + (y + 1) * W);
                    if (y + 2 < H - 2) putW(x + (y + 2) * W);
                    y += (rng() < 0.55 ? 0 : rng() < 0.5 ? -1 : 1);
                    y = Math.max(4, Math.min(H - 5, y));
                }
            }
        }
        const lakes = 4 + (rng() * 3) | 0;
        for (let l = 0; l < lakes; l++) {
            let x = 6 + (rng() * (W - 12)) | 0, y = 6 + (rng() * (H - 12)) | 0;
            const size = 8 + (rng() * 10) | 0;
            for (let s = 0; s < size; s++) {
                putW(y * W + x);
                const dir = rng();
                if (dir < 0.25) x--; else if (dir < 0.5) x++;
                else if (dir < 0.75) y--; else y++;
                x = Math.max(3, Math.min(W - 4, x));
                y = Math.max(3, Math.min(H - 4, y));
            }
        }
        // ── 4b. речная сеть зоны Мудрости (просил юзер: рек, притоков и
        // устьев больше, чем в других областях): магистраль через зону +
        // 5–7 притоков с устьями-расширениями + малые протоки + пруды;
        // русла по 3 клетки, как у больших рек (просил юзер). Вся сеть держится ВНУТРИ
        // сектора зоны (±58 от центра) — иначе блуждания уводили воду в
        // чужие зоны и Мудрость не была самой речной. Реки кладутся ДО
        // выбора POI — города/данж встанут на сухую землю, дороги
        // прорежут мосты
        let wisdomPond = null; // финальный добор — ПОСЛЕ дорог (шаг 6b)
        const poiMask = new Uint8Array(N); // клетки POI — прудам нельзя
        {
            const k = 2; // ELEMS[2] === "wisdom"
            const cx = centers[k].x | 0, cy = centers[k].y | 0;
            const R = 58; // полукабарит сектора зоны Мудрости
            const clampX = (x) => Math.max(Math.max(3, cx - R),
                Math.min(Math.min(W - 4, cx + R), x));
            const clampY = (y) => Math.max(Math.max(3, cy - R),
                Math.min(Math.min(H - 4, cy + R), y));
            // извилистое русло от точки; возвращает пройденные клетки
            const carve = (x0, y0, len, dir0, wide, cells) => {
                let x = x0, y = y0, ang = dir0;
                for (let s = 0; s < len; s++) {
                    if (rng() < 0.4) ang += (rng() - 0.5) * 1.1; // извилина
                    x = clampX(x + (Math.abs(Math.cos(ang)) > 0.4
                        ? Math.sign(Math.cos(ang)) : 0));
                    y = clampY(y + (Math.abs(Math.sin(ang)) > 0.4
                        ? Math.sign(Math.sin(ang)) : 0));
                    putW(y * W + x);
                    if (wide) { // русло от 3 клеток (просил юзер: толще)
                        if (Math.abs(Math.cos(ang)) > Math.abs(Math.sin(ang))) {
                            putW(y * W + clampX(x + 1));
                            putW(y * W + clampX(x + 2));
                        } else {
                            putW(clampY(y + 1) * W + x);
                            putW(clampY(y + 2) * W + x);
                        }
                    }
                    if (cells) cells.push({ x, y });
                }
                return cells;
            };
            // магистрали: вертикальная И горизонтальная через сектор —
            // пересекаются, много устьев для притоков
            const mainV = [], mainH = [];
            carve(clampX(cx + ((rng() - 0.5) * 20 | 0)), clampY(cy - R),
                2 * R - 8, Math.PI / 2, true, mainV);
            carve(clampX(cx - R), clampY(cy + ((rng() - 0.5) * 20 | 0)),
                2 * R - 8, 0, true, mainH);
            // притоки: перпендикулярно своей магистрали; устье в месте
            // впадения расширяется (дельта)
            const tribCells = [];
            const trib = 6 + (rng() * 3) | 0; // 6..8 притоков
            for (let t = 0; t < trib; t++) {
                const fromV = rng() < mainV.length / (mainV.length + mainH.length);
                const main = fromV ? mainV : mainH;
                if (!main.length) { t--; continue; }
                const m = main[(rng() * main.length) | 0];
                putW(m.y * W + clampX(m.x + 1)); // устье-расширение
                putW(clampY(m.y - 1) * W + m.x);
                const cells = [];
                carve(m.x, m.y, 20 + (rng() * 24) | 0,
                    fromV ? (rng() < 0.5 ? 0 : Math.PI)
                        : (rng() < 0.5 ? Math.PI / 2 : -Math.PI / 2),
                    true, cells);
                tribCells.push(...cells);
            }
            // малые протоки второго порядка — из середины притоков
            const brooks = 2 + (rng() * 2) | 0;
            for (let t = 0; t < brooks && tribCells.length; t++) {
                const c = tribCells[(tribCells.length / 2
                    + (rng() - 0.5) * tribCells.length / 2) | 0];
                carve(c.x, c.y, 10 + (rng() * 8) | 0, rng() * Math.PI * 2, false, null);
            }
            // пруды Мудрости — короткие широкие заводи; красят ТОЛЬКО
            // землю СВОЕЙ зоны (границы зон теперь неровные — окно
            // сектора налезает на соседей, а «речность» меряется по
            // клеткам зоны) и не накрывают дорогу/мост/площадь
            const pond = () => {
                let x = clampX(cx + ((rng() - 0.5) * 112) | 0);
                let y = clampY(cy + ((rng() - 0.5) * 112) | 0);
                const size = 10 + (rng() * 8) | 0;
                for (let s = 0; s < size; s++) {
                    const i0 = y * W + x, i1 = y * W + clampX(x + 1);
                    if (zone[i0] === k && ter[i0] === T_GROUND && !poiMask[i0])
                        ter[i0] = T_WATER;
                    if (zone[i1] === k && ter[i1] === T_GROUND && !poiMask[i1])
                        ter[i1] = T_WATER;
                    const dir = rng();
                    if (dir < 0.25) x--; else if (dir < 0.5) x++;
                    else if (dir < 0.75) y--; else y++;
                    x = clampX(x);
                    y = clampY(y);
                }
            };
            const ponds = 3 + (rng() * 2) | 0;
            for (let l = 0; l < ponds; l++) pond();
            wisdomPond = pond;
        }
        // рамка мира — скалы по периметру (2 клетки)
        for (let y = 0; y < H; y++) for (let x = 0; x < W; x++)
            if (x < 2 || y < 2 || x >= W - 2 || y >= H - 2)
                ter[y * W + x] = T_MOUNTAIN;

        // ── 5. точки интереса зоны: столица 5×4, данж 6×4, 9–11 городов
        // 5×3. Якорь POI — его площадь: здание становится вокруг якоря,
        // все клетки footprint обязаны лежать на земле своей зоны ────────────
        // W58 (юзер): между POI (город и прочие) и водой — минимум 1
        // свободная клетка: город, прижатый к реке, оставлял вход
        // недостижимым. Проверяем кольцо вокруг футпринта (по ватерлинии
        // POI ставится ДО дорог — мосты рекой уже не считаются)
        const pois = [];
        // прудам Мудрости нельзя ни в футпринт, ни в кольцо вокруг него
        // (иначе поздний добор воды нарушит гарантию «1 клетка до воды»)
        const markPoiMask = (kind, gx, gy) => {
            let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1;
            for (const [fx, fy] of footCells(kind, gx, gy)) {
                poiMask[fy * W + fx] = 1;
                if (fx < x0) x0 = fx;
                if (fx > x1) x1 = fx;
                if (fy < y0) y0 = fy;
                if (fy > y1) y1 = fy;
            }
            for (let fy = y0 - 1; fy <= y1 + 1; fy++)
                for (let fx = x0 - 1; fx <= x1 + 1; fx++) {
                    if (fy < 0 || fx < 0 || fy >= H || fx >= W) continue;
                    poiMask[fy * W + fx] = 1;
                }
        };
        const placePred = (kind, k) => (x, y) => {
            if (x < 3 || y < 2 || x >= W - 3 || y >= H - 3) return false;
            let x0 = 1e9, y0 = 1e9, x1 = -1, y1 = -1;
            for (const [fx, fy] of footCells(kind, x, y)) {
                const i = fy * W + fx;
                if (zone[i] !== k || ter[i] !== T_GROUND) return false;
                if (fx < x0) x0 = fx;
                if (fx > x1) x1 = fx;
                if (fy < y0) y0 = fy;
                if (fy > y1) y1 = fy;
            }
            for (let fy = y0 - 1; fy <= y1 + 1; fy++)
                for (let fx = x0 - 1; fx <= x1 + 1; fx++) {
                    if (fx >= x0 && fx <= x1 && fy >= y0 && fy <= y1) continue;
                    if (fy < 0 || fx < 0 || fy >= H || fx >= W) continue;
                    if (ter[fy * W + fx] === T_WATER) return false;
                }
            return true;
        };
        for (let k = 0; k < 6; k++) {
            const c = centers[k];
            const zonePois = [];
            const cap = spiral(c.x | 0, c.y | 0, placePred("capital", k), 16)
                || spiral(c.x | 0, c.y | 0, (x, y) =>
                    x >= 3 && y >= 2 && x < W - 3 && y < H - 3
                    && ter[y * W + x] === T_GROUND, 16);
            zonePois.push({ kind: "capital", elem: c.elem,
                gx: cap ? cap.x : (c.x | 0), gy: cap ? cap.y : (c.y | 0) });
            // подземелье — в 26–41 клетках от столицы (масштаб карты
            // ×2: было 18–26), направление от сида. Футпринт 6×4 (под
            // спрайт пещеры, просил юзер) ставить труднее: три круга
            // поиска, последний ВЫРУБАЕТ площадку в чаще/болоте
            // (только не вода/гора/дорога)
            const ang = rng() * Math.PI * 2, dist = 26 + rng() * 16;
            const tx = Math.round(zonePois[0].gx + Math.cos(ang) * dist);
            const ty = Math.round(zonePois[0].gy + Math.sin(ang) * dist);
            const cp = zonePois[0]; // столица — уже в списке
            // редкость (просил юзер ×2): якоря зон ≥22 клеток — в том
            // числе данж от столицы, на ВСЕХ кругах поиска
            const farFromPois = (x, y) =>
                !zonePois.some((p) => Math.hypot(p.gx - x, p.gy - y) < 22);
            const dPred = (x, y) =>
                placePred("dungeon", k)(x, y) && farFromPois(x, y);
            const carveSite = (x, y) => {
                if (x < 3 || y < 2 || x >= W - 3 || y >= H - 3) return false;
                for (const [fx, fy] of footCells("dungeon", x, y)) {
                    const i = fy * W + fx, t = ter[i];
                    if (zone[i] !== k) return false;
                    if (t !== T_GROUND && t !== T_FOREST && t !== T_SWAMP)
                        return false;
                }
                return true;
            };
            const dg = spiral(tx, ty, dPred, 20)
                || spiral(cp.gx, cp.gy, dPred, 20)
                || spiral(tx, ty, dPred, 30)
                || spiral(cp.gx, cp.gy, dPred, 30)
                || spiral(tx, ty, (x, y) => carveSite(x, y) && farFromPois(x, y), 24)
                || spiral(cp.gx, cp.gy, (x, y) => carveSite(x, y) && farFromPois(x, y), 24)
                || spiral(cp.gx, cp.gy, (x, y) => // крайний: суша в любой зоне
                    x >= 3 && y >= 2 && x < W - 3 && y < H - 3
                    && footCells("dungeon", x, y).every(([fx, fy]) => {
                        const t = ter[fy * W + fx];
                        return t === T_GROUND || t === T_FOREST
                            || t === T_SWAMP;
                    }), 40);
            zonePois.push({ kind: "dungeon", elem: c.elem,
                gx: dg.x, gy: dg.y, cave: ELEM_CAVE[c.elem] });
            for (const [fx, fy] of footCells("dungeon", dg.x, dg.y))
                ter[fy * W + fx] = T_GROUND; // площадка расчищена
            // города: сэмплинг с минимальной дистанцией между якорями
            // (редкие неудачи упаковки ослабляют её до 22, теснее — стоп)
            const want = 9 + (rng() * 3) | 0;
            let minD = MIN_POI_DIST, tries = 0;
            while (zonePois.length < 2 + want && minD >= 22) {
                const x = 4 + (rng() * (W - 8)) | 0, y = 3 + (rng() * (H - 6)) | 0;
                if (placePred("town", k)(x, y)
                    && !zonePois.some((p) => Math.hypot(p.gx - x, p.gy - y) < minD)) {
                    zonePois.push({ kind: "town", elem: c.elem, gx: x, gy: y });
                } else if (++tries > 2200) { minD -= 0.5; tries = 0; }
            }
            // наблюдательная башня (W182, юзер): ОДНА на зону стихии,
            // 3×3, примерно в центре области — у столицы, но не в её
            // футпринте (отступ от якорей POI 9 клеток, затем 6/4).
            // Подход к башне открывает карту радиусом ~28 клеток (W185)
            // (world.js), дорог к ней не ведём — сеть только для
            // городов/данжей. Ставится ПОСЛЕ городов, чтобы счётчик
            // `2 + want` не сбился (2 = столица + данж)
            {
                const towerPred = (dmin) => (x, y) =>
                    placePred("tower", k)(x, y)
                    && zonePois.every((p) =>
                        Math.hypot(p.gx - x, p.gy - y) >= dmin);
                const twr = spiral(zonePois[0].gx, zonePois[0].gy, towerPred(9), 26)
                    || spiral(zonePois[0].gx, zonePois[0].gy, towerPred(6), 30)
                    || spiral(zonePois[0].gx, zonePois[0].gy, towerPred(4), 36);
                if (twr)
                    zonePois.push({ kind: "tower", elem: c.elem,
                        gx: twr.x, gy: twr.y });
            }
            // стены зданий вокруг площадей (сами площади свободны);
            // башня непроходима ЦЕЛИКОМ, включая якорь (входов нет)
            for (const p of zonePois) {
                for (const [fx, fy, isAnchor] of footCells(p.kind, p.gx, p.gy)) {
                    if (!isAnchor || p.kind === "tower") blocked[fy * W + fx] = 1;
                }
                markPoiMask(p.kind, p.gx, p.gy); // прудам нельзя (и кольцо)
                pois.push(p);
            }
        }

        // ── 5b. «Рыжий лес» (W54, спека юзера): МУЛЬТИЦВЕТНЫЙ данж
        // Сила+Рост (cave "sgr", elem "strGro") — генерится у ГРАНИЦЫ
        // зон Силы и Роста. Кандидаты — клетки, где футпринт 6×4 лежит
        // на суше этих ДВУХ зон (переходить чужие нельзя); якоря других
        // POI держим на дистанции (ослабляем при тесной стране, как у
        // городов). Дальше данж едет по общим конвейерам: дорога (в
        // остов Силы), охрана у арки, имя (world.caveStrGro)
        {
            const ks = ELEMS.indexOf("strength"), kg = ELEMS.indexOf("growth");
            const footOk = (x, y) => {
                if (x < 3 || y < 2 || x >= W - 3 || y >= H - 3) return false;
                for (const [fx, fy] of footCells("dungeon", x, y)) {
                    const i = fy * W + fx, z = zone[i];
                    if (z !== ks && z !== kg) return false;
                    const t = ter[i];
                    if (t !== T_GROUND && t !== T_FOREST && t !== T_SWAMP)
                        return false;
                }
                return true;
            };
            const cands = [];
            for (let y = 3; y < H - 3; y++)
                for (let x = 3; x < W - 3; x++) {
                    if (!footOk(x, y)) continue;
                    let border = false;
                    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
                        const z = zone[(y + dy) * W + x + dx];
                        if (z === ks || z === kg) border = true;
                    }
                    if (border) cands.push([x, y]);
                }
            // перемешать по сиду, взять первую клетку, удалённую от всех
            // POI; ослабление дистанции — как у городов (22 → 12)
            for (let i = cands.length - 1; i > 0; i--) {
                const j = (rng() * (i + 1)) | 0;
                const t = cands[i]; cands[i] = cands[j]; cands[j] = t;
            }
            let site = null;
            for (const minD of [22, 16, 12]) {
                site = cands.find(([x, y]) => !pois.some((p) =>
                    Math.hypot(p.gx - x, p.gy - y) < minD)) || null;
                if (site) break;
            }
            if (site) {
                const [x, y] = site;
                for (const [fx, fy] of footCells("dungeon", x, y)) {
                    ter[fy * W + fx] = T_GROUND; // площадка расчищена
                    blocked[fy * W + fx] = 1; // стены спрайта данжа (юг — арка)
                }
                markPoiMask("dungeon", x, y);
                // якорь-площадь свободен (у данжа якорь — низ футпринта)
                blocked[y * W + x] = 0;
                pois.push({ kind: "dungeon", elem: "strGro",
                    gx: x, gy: y, cave: "sgr" });
            }
        }

        // ── 5c. «Белая пуща» (W61, спека юзера): МУЛЬТИЦВЕТНЫЙ данж
        // Рост+Честь (cave "gh", elem "groHon") — по образцу «Рыжего
        // леса»: у ГРАНИЦЫ зон Роста и Чести, дистанции от POI — как у
        // городов (ослабление 22 → 12). Дорога — от остова РОСТА
        {
            const kg = ELEMS.indexOf("growth"), kh = ELEMS.indexOf("honor");
            const footOk = (x, y) => {
                if (x < 3 || y < 2 || x >= W - 3 || y >= H - 3) return false;
                for (const [fx, fy] of footCells("dungeon", x, y)) {
                    const i = fy * W + fx, z = zone[i];
                    if (z !== kg && z !== kh) return false;
                    const t = ter[i];
                    if (t !== T_GROUND && t !== T_FOREST && t !== T_SWAMP)
                        return false;
                }
                return true;
            };
            const cands = [];
            for (let y = 3; y < H - 3; y++)
                for (let x = 3; x < W - 3; x++) {
                    if (!footOk(x, y)) continue;
                    let border = false;
                    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
                        const z = zone[(y + dy) * W + x + dx];
                        if (z === kg || z === kh) border = true;
                    }
                    if (border) cands.push([x, y]);
                }
            for (let i = cands.length - 1; i > 0; i--) {
                const j = (rng() * (i + 1)) | 0;
                const t = cands[i]; cands[i] = cands[j]; cands[j] = t;
            }
            let site = null;
            for (const minD of [22, 16, 12]) {
                site = cands.find(([x, y]) => !pois.some((p) =>
                    Math.hypot(p.gx - x, p.gy - y) < minD)) || null;
                if (site) break;
            }
            if (site) {
                const [x, y] = site;
                for (const [fx, fy] of footCells("dungeon", x, y)) {
                    ter[fy * W + fx] = T_GROUND;
                    blocked[fy * W + fx] = 1;
                }
                markPoiMask("dungeon", x, y);
                blocked[y * W + x] = 0;
                pois.push({ kind: "dungeon", elem: "groHon",
                    gx: x, gy: y, cave: "gh" });
            }
        }

        // ── 5d. «Небесный дворец» (W75, спека юзера): МУЛЬТИЦВЕТНЫЙ данж
        // Честь+Мудрость (cave "hw", elem "honWis") — по образцу «Белой
        // пущи»: у ГРАНИЦЫ зон Чести и Мудрости, дистанции от POI — как у
        // городов (ослабление 22 → 12). Дорога — от остова ЧЕСТИ (первая
        // стихия сочетания)
        {
            const kh = ELEMS.indexOf("honor"), kw = ELEMS.indexOf("wisdom");
            const footOk = (x, y) => {
                if (x < 3 || y < 2 || x >= W - 3 || y >= H - 3) return false;
                for (const [fx, fy] of footCells("dungeon", x, y)) {
                    const i = fy * W + fx, z = zone[i];
                    if (z !== kh && z !== kw) return false;
                    const t = ter[i];
                    if (t !== T_GROUND && t !== T_FOREST && t !== T_SWAMP)
                        return false;
                }
                return true;
            };
            const cands = [];
            for (let y = 3; y < H - 3; y++)
                for (let x = 3; x < W - 3; x++) {
                    if (!footOk(x, y)) continue;
                    let border = false;
                    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
                        const z = zone[(y + dy) * W + x + dx];
                        if (z === kh || z === kw) border = true;
                    }
                    if (border) cands.push([x, y]);
                }
            for (let i = cands.length - 1; i > 0; i--) {
                const j = (rng() * (i + 1)) | 0;
                const t = cands[i]; cands[i] = cands[j]; cands[j] = t;
            }
            let site = null;
            for (const minD of [22, 16, 12]) {
                site = cands.find(([x, y]) => !pois.some((p) =>
                    Math.hypot(p.gx - x, p.gy - y) < minD)) || null;
                if (site) break;
            }
            if (site) {
                const [x, y] = site;
                for (const [fx, fy] of footCells("dungeon", x, y)) {
                    ter[fy * W + fx] = T_GROUND;
                    blocked[fy * W + fx] = 1;
                }
                markPoiMask("dungeon", x, y);
                blocked[y * W + x] = 0;
                pois.push({ kind: "dungeon", elem: "honWis",
                    gx: x, gy: y, cave: "hw" });
            }
        }

        // ── 5e. «Магодром» (W79, спека юзера): МУЛЬТИЦВЕТНЫЙ данж
        // Мудрость+Время (cave "wt", elem "wisTim") — по образцу «Небесного
        // дворца»: у ГРАНИЦЫ зон Мудрости и Времени, дистанции от POI —
        // как у городов (ослабление 22 → 12). Дорога — от остова МУДРОСТИ
        // (первая стихия сочетания)
        {
            const kw = ELEMS.indexOf("wisdom"), kt = ELEMS.indexOf("time");
            const footOk = (x, y) => {
                if (x < 3 || y < 2 || x >= W - 3 || y >= H - 3) return false;
                for (const [fx, fy] of footCells("dungeon", x, y)) {
                    const i = fy * W + fx, z = zone[i];
                    if (z !== kw && z !== kt) return false;
                    const t = ter[i];
                    if (t !== T_GROUND && t !== T_FOREST && t !== T_SWAMP)
                        return false;
                }
                return true;
            };
            const cands = [];
            for (let y = 3; y < H - 3; y++)
                for (let x = 3; x < W - 3; x++) {
                    if (!footOk(x, y)) continue;
                    let border = false;
                    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
                        const z = zone[(y + dy) * W + x + dx];
                        if (z === kw || z === kt) border = true;
                    }
                    if (border) cands.push([x, y]);
                }
            for (let i = cands.length - 1; i > 0; i--) {
                const j = (rng() * (i + 1)) | 0;
                const t = cands[i]; cands[i] = cands[j]; cands[j] = t;
            }
            let site = null;
            for (const minD of [22, 16, 12]) {
                site = cands.find(([x, y]) => !pois.some((p) =>
                    Math.hypot(p.gx - x, p.gy - y) < minD)) || null;
                if (site) break;
            }
            if (site) {
                const [x, y] = site;
                for (const [fx, fy] of footCells("dungeon", x, y)) {
                    ter[fy * W + fx] = T_GROUND;
                    blocked[fy * W + fx] = 1;
                }
                markPoiMask("dungeon", x, y);
                blocked[y * W + x] = 0;
                pois.push({ kind: "dungeon", elem: "wisTim",
                    gx: x, gy: y, cave: "wt" });
            }
        }

        // Время+Тлен (cave "nec", elem "timDec") — по образцу «Магодрома»
        // (W82, спека юзера): у ГРАНИЦЫ зон Времени и Тлена, дистанции от
        // POI — как у городов (ослабление 22 → 12). Дорога — от остова
        // ВРЕМЕНИ (первая стихия сочетания)
        {
            const kt = ELEMS.indexOf("time"), kd = ELEMS.indexOf("decay");
            const footOk = (x, y) => {
                if (x < 3 || y < 2 || x >= W - 3 || y >= H - 3) return false;
                for (const [fx, fy] of footCells("dungeon", x, y)) {
                    const i = fy * W + fx, z = zone[i];
                    if (z !== kt && z !== kd) return false;
                    const t = ter[i];
                    if (t !== T_GROUND && t !== T_FOREST && t !== T_SWAMP)
                        return false;
                }
                return true;
            };
            const cands = [];
            for (let y = 3; y < H - 3; y++)
                for (let x = 3; x < W - 3; x++) {
                    if (!footOk(x, y)) continue;
                    let border = false;
                    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
                        const z = zone[(y + dy) * W + x + dx];
                        if (z === kt || z === kd) border = true;
                    }
                    if (border) cands.push([x, y]);
                }
            for (let i = cands.length - 1; i > 0; i--) {
                const j = (rng() * (i + 1)) | 0;
                const t = cands[i]; cands[i] = cands[j]; cands[j] = t;
            }
            let site = null;
            for (const minD of [22, 16, 12]) {
                site = cands.find(([x, y]) => !pois.some((p) =>
                    Math.hypot(p.gx - x, p.gy - y) < minD)) || null;
                if (site) break;
            }
            if (site) {
                const [x, y] = site;
                for (const [fx, fy] of footCells("dungeon", x, y)) {
                    ter[fy * W + fx] = T_GROUND;
                    blocked[fy * W + fx] = 1;
                }
                markPoiMask("dungeon", x, y);
                blocked[y * W + x] = 0;
                pois.push({ kind: "dungeon", elem: "timDec",
                    gx: x, gy: y, cave: "nec" });
            }
        }

        // Тлен+Сила (cave "dstr", elem "decStr") — по образцу «Некро-
        // раскопок» (W95, спека юзера): у ГРАНИЦЫ зон Тлена и Силы,
        // дистанции от POI — как у городов (ослабление 22 → 12). Дорога —
        // от остова ТЛЕНА (первая стихия сочетания)
        {
            const kt = ELEMS.indexOf("decay"), kd = ELEMS.indexOf("strength");
            const footOk = (x, y) => {
                if (x < 3 || y < 2 || x >= W - 3 || y >= H - 3) return false;
                for (const [fx, fy] of footCells("dungeon", x, y)) {
                    const i = fy * W + fx, z = zone[i];
                    if (z !== kt && z !== kd) return false;
                    const t = ter[i];
                    if (t !== T_GROUND && t !== T_FOREST && t !== T_SWAMP)
                        return false;
                }
                return true;
            };
            const cands = [];
            for (let y = 3; y < H - 3; y++)
                for (let x = 3; x < W - 3; x++) {
                    if (!footOk(x, y)) continue;
                    let border = false;
                    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
                        const z = zone[(y + dy) * W + x + dx];
                        if (z === kt || z === kd) border = true;
                    }
                    if (border) cands.push([x, y]);
                }
            for (let i = cands.length - 1; i > 0; i--) {
                const j = (rng() * (i + 1)) | 0;
                const t = cands[i]; cands[i] = cands[j]; cands[j] = t;
            }
            let site = null;
            for (const minD of [22, 16, 12]) {
                site = cands.find(([x, y]) => !pois.some((p) =>
                    Math.hypot(p.gx - x, p.gy - y) < minD)) || null;
                if (site) break;
            }
            if (site) {
                const [x, y] = site;
                for (const [fx, fy] of footCells("dungeon", x, y)) {
                    ter[fy * W + fx] = T_GROUND;
                    blocked[fy * W + fx] = 1;
                }
                markPoiMask("dungeon", x, y);
                blocked[y * W + x] = 0;
                pois.push({ kind: "dungeon", elem: "decStr",
                    gx: x, gy: y, cave: "dstr" });
            }
        }

        // ── 6. дороги: A* между площадями/арками. Внутри зоны — остов
        // (Прим) + одно «кольцевое» ребро; между смежными зонами —
        // ближайшая пара. Дорога прокладывается и сквозь горы/чащи
        // (перевал), и через воду (мост); стены городов и СПРАЙТЫ ГОРОДОВ
        // для дорог непроходимы (W45, юзер: дорога вела сквозь непроходимое
        // тело города — теперь в обход, к «воротам» с юга) — путь приходит
        // к площади снаружи, и связность всего мира гарантирована ──────────
        // Маска спрайтов городов: footprint 9×6 (город) / 9×7.5 (столица)
        // клеток якоря, КРОМЕ самой площади — к ней дорога приходит с юга
        // (клетка под якорем вне тела). Обход дорог через тело — на generation;
        // клин между городами (путь не нашёлся) — фолбэк по-старому, сквозь
        // (связность дороже косметики; рисуется под спрайтом)
        const cityBody = new Uint8Array(W * H);
        for (const p of pois) {
            if (p.kind !== "town" && p.kind !== "capital") continue;
            const top = p.kind === "capital" ? p.gy - 7 : p.gy - 5;
            for (let y = Math.max(0, top); y <= Math.min(H - 1, p.gy); y++)
                for (let x = Math.max(0, p.gx - 4)
                    ; x <= Math.min(W - 1, p.gx + 4); x++) {
                    if (x === p.gx && y === p.gy) continue; // площадь — цель пути
                    cityBody[y * W + x] = 1;
                }
        }
        const costOf = (x, y, strict) => {
            const i = y * W + x;
            if (blocked[i]) return Infinity; // стены зданий не пересекаем
            if (strict && cityBody[i]) return Infinity; // спрайт города — в обход
            const t = ter[i];
            if (t === T_ROAD) return 0.75; // дороги охотно сливаются
            if (t === T_BRIDGE) return 0.9;
            if (t === T_GROUND) return 1;
            if (t === T_FOREST) return 7;
            if (t === T_SWAMP) return 8; // гать через болото
            if (t === T_MOUNTAIN) return 9;
            return 13; // вода — мост
        };
        function astar(sx, sy, tx, ty, strict) {
            const start = sy * W + sx, target = ty * W + tx;
            if (!isFinite(costOf(sx, sy, strict))
                || !isFinite(costOf(tx, ty, strict)))
                return null;
            const g = new Map([[start, 0]]);
            const prev = new Map([[start, null]]);
            const open = [];
            hPush(open, start, Math.abs(tx - sx) + Math.abs(ty - sy));
            const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
            while (open.length) {
                const cur = hPop(open).item;
                if (cur === target) break;
                const cx = cur % W, cy = (cur / W) | 0;
                const gc = g.get(cur);
                for (const [dx, dy] of DIRS) {
                    const nx = cx + dx, ny = cy + dy;
                    if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
                    const step = costOf(nx, ny, strict);
                    if (!isFinite(step)) continue;
                    const ni = ny * W + nx;
                    const ng = gc + step;
                    if (ng < (g.get(ni) ?? Infinity)) {
                        g.set(ni, ng);
                        prev.set(ni, cur);
                        hPush(open, ni, ng + Math.abs(tx - nx) + Math.abs(ty - ny));
                    }
                }
            }
            if (!prev.has(target)) return null;
            const path = [];
            for (let c = target; c !== null; c = prev.get(c)) path.push(c);
            return path.reverse();
        }
        const edges = [];
        for (let k = 0; k < 6; k++) {
            // W54: «Рыжий лес» (elem "strGro") едет дорогой остова СИЛЫ —
            // юзер: «чтобы к нему вела дорога». W61: «Белая пуща» (groHon)
            // — дорогой остова РОСТА (первая стихия сочетания). W75:
            // «Небесный дворец» (honWis) — дорогой остова ЧЕСТИ. W79:
            // «Магодром» (wisTim) — дорогой остова МУДРОСТИ (первая
            // стихия сочетания). W82: «Некро-раскопки» (timDec) — остова
            // ВРЕМЕНИ
            const nodes = pois.filter((p) => p.kind !== "tower"
                && (p.elem === ELEMS[k]
                || (p.cave === "sgr" && ELEMS[k] === "strength")
                || (p.cave === "gh" && ELEMS[k] === "growth")
                || (p.cave === "hw" && ELEMS[k] === "honor")
                || (p.cave === "wt" && ELEMS[k] === "wisdom")
                || (p.cave === "nec" && ELEMS[k] === "time")));
            const inTree = [0];
            const rest = nodes.map((_, i) => i).slice(1);
            while (rest.length) { // остов Прима по евклиду
                let bi = 0, bd = Infinity, ba = 0;
                for (let a = 0; a < inTree.length; a++)
                    for (let b = 0; b < rest.length; b++) {
                        const d = Math.hypot(
                            nodes[inTree[a]].gx - nodes[rest[b]].gx,
                            nodes[inTree[a]].gy - nodes[rest[b]].gy);
                        if (d < bd) { bd = d; bi = b; ba = inTree[a]; }
                    }
                edges.push([nodes[ba], nodes[rest[bi]]]);
                inTree.push(rest[bi]);
                rest.splice(bi, 1);
            }
            if (nodes.length >= 4) { // одно дополнительное ребро — кольца
                let bi = null, bd = Infinity;
                for (let a = 0; a < nodes.length; a++)
                    for (let b = a + 1; b < nodes.length; b++) {
                        const d = Math.hypot(nodes[a].gx - nodes[b].gx,
                            nodes[a].gy - nodes[b].gy);
                        if (d < bd && d > 5 && !edges.some(([p, q]) =>
                            (p === nodes[a] && q === nodes[b])
                            || (p === nodes[b] && q === nodes[a]))) {
                            bd = d; bi = [a, b];
                        }
                    }
                if (bi) edges.push([nodes[bi[0]], nodes[bi[1]]]);
            }
        }
        for (const [z1, z2] of ZONE_ADJ) { // межзонные тракты
            let bp = null, bd = Infinity;
            for (const p of pois) if (p.kind !== "tower" && p.elem === ELEMS[z1])
                for (const q of pois) if (q.kind !== "tower" && q.elem === ELEMS[z2]) {
                    const d = Math.hypot(p.gx - q.gx, p.gy - q.gy);
                    if (d < bd) { bd = d; bp = [p, q]; }
                }
            if (bp) edges.push(bp);
        }
        for (const [p, q] of edges) {
            // сперва в ОБХОД спрайтов городов; пути нет (город зажат) —
            // по-старому, сквозь (дорога рисуется под спрайтом, связность
            // важнее косметики)
            const path = astar(p.gx, p.gy, q.gx, q.gy, true)
                || astar(p.gx, p.gy, q.gx, q.gy, false);
            if (!path) continue;
            for (const i of path) {
                if (blocked[i]) continue; // стены не красятся, площадь — да
                ter[i] = ter[i] === T_WATER ? T_BRIDGE : T_ROAD;
            }
        }

        // ── 6b. финальный добор воды Мудрости — ПОСЛЕ дорог: мосты
        // превращали часть рек в T_BRIDGE, и «речность» зоны меряется
        // честно (вода+мост). Глобальные реки иногда дают чужой зоне
        // больше воды, чем сеть Мудрости — добираем прудами (только по
        // земле, POI/дороги/мосты не трогаем) до гарантированного
        // превосходства (просил юзер: Мудрость — самая речная)
        if (wisdomPond) {
            const riverOf = (i) => ter[i] === T_WATER || ter[i] === T_BRIDGE;
            for (let guard = 0; guard < 150; guard++) {
                const wz = new Array(6).fill(0);
                for (let i = 0; i < N; i++) if (riverOf(i)) wz[zone[i]]++;
                const other = Math.max(...wz.filter((_, z) => z !== 2));
                if (wz[2] >= other * 1.15 + 30) break;
                wisdomPond();
            }
        }

        // ── 7. точка появления героя каждой стихии: случайный ГОРОД (не
        // столица) В ЗОНЕ СВОЕЙ СТИХИИ (поправка юзера) — свободная клетка
        // в 1.9–4.5 клетках от него, из компоненты связности города
        // (река/хребет у города не отрежут героя от мира; стены городов
        // непроходимы) ─────────────────────────────────────────────────────
        const spawn = {};
        {
            const nearTown = (tw) => {
                // Суша ВНЕ тела города (W42: в мире город — препятствие,
                // cityBlockAt в sidequests.js): флуд от «ворот» — свободных
                // клеток вокруг города. Флуд ОТ ЦЕНТРА проходил сквозь тело
                // (площади — не стены) и отмечал клетки-карманы между лесом
                // и городом, где герой застревал намертво (баг юзера W62),
                // а кандидаты 1.9–4.5 клетки включали САМО тело города
                const top = tw.kind === "capital" ? tw.gy - 7 : tw.gy - 5;
                const passable = (x, y) => {
                    if (x < 2 || y < 2 || x >= W - 2 || y >= H - 2) return false;
                    if (x >= tw.gx - 4 && x <= tw.gx + 4
                        && y > top && y <= tw.gy) return false; // тело города
                    const i = y * W + x;
                    return !blocked[i] && ter[i] !== T_MOUNTAIN
                        && ter[i] !== T_FOREST && ter[i] !== T_WATER
                        && ter[i] !== T_SWAMP;
                };
                // регион за воротами: флуд от каждой свободной клетки в
                // радиусе 5 (подходов у города несколько); берём САМЫЙ
                // большой — малый регион значит карман, из него герою
                // хода нет
                let best = null;
                for (let dy = -5; dy <= 5; dy++)
                    for (let dx = -5; dx <= 5; dx++) {
                        const gx0 = tw.gx + dx, gy0 = tw.gy + dy;
                        if (!passable(gx0, gy0)) continue;
                        const comp = new Uint8Array(N);
                        const q = [gy0 * W + gx0];
                        comp[q[0]] = 1;
                        for (let qi = 0; qi < q.length; qi++) {
                            const c = q[qi], cx = c % W, cy = (c / W) | 0;
                            for (const [ex, ey] of
                                [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
                                const nx = cx + ex, ny = cy + ey;
                                if (!passable(nx, ny)) continue;
                                const ni = ny * W + nx;
                                if (!comp[ni]) { comp[ni] = 1; q.push(ni); }
                            }
                        }
                        if (!best || q.length > best.size)
                            best = { comp, size: q.length };
                    }
                const cand = [];
                if (best) {
                    for (let y = 2; y < H - 2; y++)
                        for (let x = 2; x < W - 2; x++) {
                            const i = y * W + x;
                            const dist = Math.hypot(x - tw.gx, y - tw.gy);
                            if (dist >= 1.9 && dist <= 4.5 && best.comp[i])
                                cand.push({ gx: x, gy: y });
                        }
                }
                if (!cand.length) { // страховка: любая суша рядом с городом
                    const c = spiral(tw.gx, tw.gy,
                        (x, y) => x >= 2 && y >= 2 && x < W - 2 && y < H - 2
                            && passable(x, y), 8);
                    cand.push(c ? { gx: c.x, gy: c.y }
                        : { gx: tw.gx, gy: Math.min(H - 3, tw.gy + 2) });
                }
                return cand[(rng() * cand.length) | 0];
            };
            const anyTown = pois.filter((p) => p.kind === "town");
            for (let k = 0; k < 6; k++) {
                // города ЗОНЫ (у POI есть elem; страховка — любой город)
                const own = anyTown.filter((p) => p.elem === ELEMS[k]);
                const towns = own.length ? own : anyTown;
                const tw = towns.length
                    ? towns[(rng() * towns.length) | 0]
                    : pois.find((p) => p.kind === "capital");
                if (tw) tw.spawnTown = true; // стартовый город стихии (W30): вход внутрь как в данж
                spawn[ELEMS[k]] = nearTown(tw);
            }
        }

        // ── 8. строки коллизий (стены '#', вода '~', проход '.'): мост,
        // дорога и ПЛОЩАДИ городов проходимы; стены зданий — преграда;
        // арка данжа проходима (триггер по касанию) ──────────────────────
        const rows = [];
        for (let y = 0; y < H; y++) {
            let s = "";
            for (let x = 0; x < W; x++) {
                const i = y * W + x;
                if (ter[i] === T_WATER) s += "~";
                else if (ter[i] === T_MOUNTAIN || ter[i] === T_FOREST
                    || ter[i] === T_SWAMP || blocked[i]) s += "#";
                else s += ".";
            }
            rows.push(s);
        }

        // ── 8b–8e. охрана и дикие точки — worldGenGuards.js (W64):
        // бродячие отряды у данжей, стражи мостов, стражи Тлена, фильтр
        // «не у старта героя», дикие точки. Тела без изменений, rng
        // общий — раскладка по сиду та же, что до выноса
        const { wanderers, bridgeGuards, decayGuards, wildSpawns, bossStops } =
            globalThis.GAME_WORLDGEN_GUARDS.placeGuards({ rows, pois, W, H, N,
                rng, ter, zone, ELEMS, T_BRIDGE, T_ROAD, T_MOUNTAIN,
                T_SWAMP, spawn, poiMask });

        // ── 8f. кучки золота открытого мира (W199, юзер): по GOLD_PER_ZONE
        // (14; W255 юзер: вдвое больше прежних 7) штук в
        // случайных пустых доступных клетках зоны КАЖДОЙ стихии; размер
        // 2×1 клетки, спрайт images/resources/gold_pile.png; подход героя
        // собирает 1–3 золота (сумма кинута здесь — переживает сейв).
        // Ставятся ПОСЛЕ дорог и охраны: rng расходуется в конце, поэтому
        // раскладка отрядов/POI по сиду не меняется. «Доступная» клетка —
        // '.' в rows (не вода/гора/лес/болото/стены), обе клетки 2×1 в
        // одной зоне, вне маски POI (footprint + кольцо), не в клетке
        // отряда/дикой точки/остановки босса и не ближе 3 клеток к точке
        // появления героя (иначе кучка подбирается сама при старте);
        // между кучками зазор в клетку — «раскидать», не сложить в кучу
        const goldPiles = [];
        {
            const occ = new Set();
            for (const s of [...wanderers, ...bridgeGuards, ...decayGuards,
                ...wildSpawns, ...bossStops]) occ.add(s.gy * W + s.gx);
            const nearSpawn = (x, y) => Object.values(spawn)
                .some((s) => Math.hypot(x - s.gx, y - s.gy) < 3);
            const free = (x, y) => {
                if (x < 2 || y < 2 || x + 1 > W - 3 || y > H - 3) return false;
                const i = y * W + x;
                if (rows[y][x] !== "." || rows[y][x + 1] !== ".") return false;
                if (zone[i] !== zone[i + 1] || poiMask[i] || poiMask[i + 1])
                    return false;
                if (occ.has(i) || occ.has(i + 1) || nearSpawn(x, y))
                    return false;
                return true;
            };
            const cands = ELEMS.map(() => []);
            for (let y = 2; y < H - 2; y++)
                for (let x = 2; x < W - 3; x++) {
                    const i = y * W + x;
                    if (free(x, y)) cands[zone[i]].push({ x, y });
                }
            for (let k = 0; k < ELEMS.length; k++) {
                const list = cands[k];
                for (let n = 0; n < GOLD_PER_ZONE && list.length;) {
                    const idx = (rng() * list.length) | 0;
                    const { x, y } = list[idx];
                    list.splice(idx, 1);
                    // W255: кандидаты собраны ДО раскладки — клетку, которую
                    // уже заняла соседняя кучка с зазором, пропустить (иначе
                    // кучки слипались и даже перекрывались)
                    if (occ.has(y * W + x) || occ.has(y * W + x + 1)) continue;
                    n++;
                    // зазор вокруг footprint 2×1 (с учётом второй клетки)
                    for (let fy = y - 1; fy <= y + 1; fy++)
                        for (let fx = x - 1; fx <= x + 2; fx++)
                            occ.add(fy * W + fx);
                    goldPiles.push({ gx: x, gy: y, elem: ELEMS[k],
                        amount: 1 + (rng() * 3 | 0) });
                }
            }
        }

        // ── 8g. ресурсы стихий открытого мира (W200, юзер): по 3 штуки в
        // случайных пустых доступных клетках зоны КАЖДОЙ стихии; размер
        // 1×1 клетка, спрайт images/resources/res_<стихия>.png (тот же
        // арт, что иконка в HUD); подход героя собирает 1 ресурс стихии.
        // Ставятся ПОСЛЕ кучек золота 8f: rng расходуется в конце, поэтому
        // раскладка отрядов/POI/кучек по сиду не меняется. «Доступная»
        // клетка — '.' в rows, вне маски POI, не в клетке отряда/дикой
        // точки/остановки босса/кучки золота (с их клеткой зазора) и не
        // ближе 3 клеток к точке появления героя (иначе ресурс собирается
        // сам при старте); между ресурсами зазор в клетку — «раскидать»
        const resNodes = [];
        {
            const occ = new Set();
            for (const s of [...wanderers, ...bridgeGuards, ...decayGuards,
                ...wildSpawns, ...bossStops]) occ.add(s.gy * W + s.gx);
            // клетки кучек золота с их зазором вокруг 2×1 footprint
            for (const p of goldPiles)
                for (let fy = p.gy - 1; fy <= p.gy + 1; fy++)
                    for (let fx = p.gx - 1; fx <= p.gx + 2; fx++)
                        occ.add(fy * W + fx);
            const nearSpawn = (x, y) => Object.values(spawn)
                .some((s) => Math.hypot(x - s.gx, y - s.gy) < 3);
            const free = (x, y) => {
                if (x < 2 || y < 2 || x > W - 3 || y > H - 3) return false;
                const i = y * W + x;
                if (rows[y][x] !== "." || poiMask[i] || occ.has(i)
                    || nearSpawn(x, y)) return false;
                return true;
            };
            const cands = ELEMS.map(() => []);
            for (let y = 2; y < H - 2; y++)
                for (let x = 2; x < W - 2; x++) {
                    const i = y * W + x;
                    if (free(x, y)) cands[zone[i]].push({ x, y });
                }
            for (let k = 0; k < ELEMS.length; k++) {
                const list = cands[k];
                for (let n = 0; n < 3 && list.length; n++) {
                    const idx = (rng() * list.length) | 0;
                    const { x, y } = list[idx];
                    list.splice(idx, 1);
                    // зазор вокруг клетки ресурса (соседям не стоять вплотную)
                    for (let fy = y - 1; fy <= y + 1; fy++)
                        for (let fx = x - 1; fx <= x + 1; fx++)
                            occ.add(fy * W + fx);
                    resNodes.push({ gx: x, gy: y, elem: ELEMS[k] });
                }
            }
        }

        // ── 8h. Дома алхимика (W254, юзер): по ОДНОМУ в зоне каждой
        // стихии, футпринт KIND_SIZE.alch (якорь — нижняя средняя клетка),
        // непроходим целиком ('#' в rows), вокруг — кольцо свободной суши:
        // дом не перекрывает проход, подойти можно с любой стороны.
        // Зелье дома (подход героя открывает окно «Алхимия», alchemy.js) —
        // случайная перестановка шести зелий алхимика: в мире каждое по
        // разу. Ставятся ПОСЛЕ ресурсов 8g: rng расходуется в конце, поэтому
        // раскладка отрядов/POI/кучек/ресурсов по сиду не меняется.
        // Кандидат: футпринт с кольцом — «.» в rows той же зоны, достижимы
        // от точек появления героя (карманов нет), вне маски POI; от
        // маршрутов отрядов/диких/остановок боссов ≥ 3 клеток, не на
        // кучках золота и ресурсах (с их зазором), от якорей POI ≥ 10,
        // от точек появления ≥ 8 клеток
        const alchemy = [];
        const caches = []; // W264: Тайники древних — 8h2 в том же блоке
        {
            const AS = KIND_SIZE.alch;
            const hw = (AS.w - 1) >> 1; // клеток от якоря до края по x
            const POTS = ["potion_regen", "potion_shot", "potion_draw",
                "potion_energy", "potion_transmute", "potion_copy"];
            // достижимая суша — BFS по «.» от точек появления героя
            const reach = new Uint8Array(N);
            const q = [];
            for (const s of Object.values(spawn)) {
                if (!s || !rows[s.gy] || rows[s.gy][s.gx] !== ".") continue;
                const i0 = s.gy * W + s.gx;
                if (!reach[i0]) { reach[i0] = 1; q.push(i0); }
            }
            for (let qi = 0; qi < q.length; qi++) {
                const c = q[qi], cx = c % W, cy = (c / W) | 0;
                for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
                    const nx = cx + dx, ny = cy + dy;
                    if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
                    const ni = ny * W + nx;
                    if (reach[ni] || rows[ny][nx] !== ".") continue;
                    reach[ni] = 1;
                    q.push(ni);
                }
            }
            // запреты: окрестность маршрутов (радиус 3), кучки и ресурсы
            const ban = new Uint8Array(N);
            const banR = (x, y, r) => {
                for (let yy = y - r; yy <= y + r; yy++)
                    for (let xx = x - r; xx <= x + r; xx++)
                        if (xx >= 0 && yy >= 0 && xx < W && yy < H) ban[yy * W + xx] = 1;
            };
            for (const s of [...wanderers, ...bridgeGuards, ...decayGuards,
                ...wildSpawns, ...bossStops]) {
                banR(s.gx, s.gy, 3);
                for (const [rx, ry] of s.route || []) banR(rx, ry, 3);
            }
            for (const p of goldPiles) { banR(p.gx, p.gy, 1); banR(p.gx + 1, p.gy, 1); }
            for (const p of resNodes) banR(p.gx, p.gy, 1);
            const okAt = (x, y, k) => {
                const x0 = x - hw - 1, x1 = x - hw + AS.w, y0 = y - AS.h, y1 = y + 1;
                if (x0 < 3 || y0 < 2 || x1 > W - 4 || y1 > H - 5) return false;
                for (let yy = y0; yy <= y1; yy++)
                    for (let xx = x0; xx <= x1; xx++) {
                        const i = yy * W + xx;
                        if (rows[yy][xx] !== "." || !reach[i] || poiMask[i]
                            || ban[i] || zone[i] !== k) return false;
                    }
                // кроны леса и горы не заслоняют дом: по 2 клетки с боков
                // и 3 ряда перед ним (спрайт шире футпринта, деревья ниже
                // по y-sort рисуются поверх)
                for (let yy = y - AS.h + 1; yy <= y + 3; yy++)
                    for (let xx = x0 - 1; xx <= x1 + 1; xx++) {
                        const t = ter[yy * W + xx];
                        if (t === T_FOREST || t === T_MOUNTAIN) return false;
                    }
                if (pois.some((p) => Math.hypot(p.gx - x, p.gy - y) < 10)) return false;
                return !Object.values(spawn).some((s) => s
                    && Math.hypot(s.gx - x, s.gy - y) < 8);
            };
            // зелья — перестановка (Фишер — Йейтс на общем rng)
            const perm = POTS.slice();
            for (let i = perm.length - 1; i > 0; i--) {
                const j = (rng() * (i + 1)) | 0;
                [perm[i], perm[j]] = [perm[j], perm[i]];
            }
            for (let k = 0; k < ELEMS.length; k++) {
                const cand = [];
                for (let y = 4; y < H - 4; y++)
                    for (let x = 4; x < W - 4; x++)
                        if (zone[y * W + x] === k && okAt(x, y, k)) cand.push({ x, y });
                if (!cand.length) continue; // тесная зона — дома нет
                const { x, y } = cand[(rng() * cand.length) | 0];
                alchemy.push({ gx: x, gy: y, elem: ELEMS[k], potion: perm[k % perm.length] });
                // футпринт — стена в строках коллизий
                for (let yy = y - AS.h + 1; yy <= y; yy++)
                    rows[yy] = rows[yy].slice(0, x - hw) + "#".repeat(AS.w)
                        + rows[yy].slice(x - hw + AS.w);
            }

            // ── 8h2. Тайники древних (W264, юзер): по ОДНОМУ в зоне каждой
            // стихии, футпринт KIND_SIZE.cache (якорь — нижняя средняя
            // клетка), непроходим ('#' в rows), кольцо свободной суши вокруг.
            // Правила места — как у домов 8h (достижимость, маршруты, кучки и
            // ресурсы, POI ≥ 10, точки появления ≥ 8, без леса и гор по бокам
            // и перед ним; дома 8h уже '#' в rows — на них не встанет) + от
            // домов алхимика ≥ 12 клеток. Что выпадет — решает открытие
            // (cache.js), не генерация. После домов: rng расходуется в конце —
            // прежняя раскладка по сиду не меняется
            const CS = KIND_SIZE.cache;
            const chw = (CS.w - 1) >> 1;
            const okCache = (x, y, k) => {
                const x0 = x - chw - 1, x1 = x - chw + CS.w, y0 = y - CS.h, y1 = y + 1;
                if (x0 < 3 || y0 < 2 || x1 > W - 4 || y1 > H - 5) return false;
                for (let yy = y0; yy <= y1; yy++)
                    for (let xx = x0; xx <= x1; xx++) {
                        const i = yy * W + xx;
                        if (rows[yy][xx] !== "." || !reach[i] || poiMask[i]
                            || ban[i] || zone[i] !== k) return false;
                    }
                for (let yy = y - CS.h + 1; yy <= y + 3; yy++)
                    for (let xx = x0 - 1; xx <= x1 + 1; xx++) {
                        const t = ter[yy * W + xx];
                        if (t === T_FOREST || t === T_MOUNTAIN) return false;
                    }
                if (pois.some((p) => Math.hypot(p.gx - x, p.gy - y) < 10)) return false;
                if (alchemy.some((h) => Math.hypot(h.gx - x, h.gy - y) < 12)) return false;
                return !Object.values(spawn).some((s) => s
                    && Math.hypot(s.gx - x, s.gy - y) < 8);
            };
            for (let k = 0; k < ELEMS.length; k++) {
                const cand = [];
                for (let y = 4; y < H - 4; y++)
                    for (let x = 4; x < W - 4; x++)
                        if (zone[y * W + x] === k && okCache(x, y, k)) cand.push({ x, y });
                if (!cand.length) continue; // тесная зона — тайника нет
                const { x, y } = cand[(rng() * cand.length) | 0];
                caches.push({ gx: x, gy: y, elem: ELEMS[k] });
                for (let yy = y - CS.h + 1; yy <= y; yy++)
                    rows[yy] = rows[yy].slice(0, x - chw) + "#".repeat(CS.w)
                        + rows[yy].slice(x - chw + CS.w);
            }
        }

        // ── 8i. W257 (юзер: дракон сел в спрайт города — к нему не подойти,
        // и он не гонится: путь из непроходимой клетки не строится) — точки
        // остановки мировых боссов (8f в worldGenGuards: проверяли только
        // «.» в rows, а тело города в rows — «.») доводятся ПОСЛЕ всей
        // раскладки, без rng: раскладка мира по сиду прежняя. Точка годна,
        // когда под крупным спрайтом дракона (128 px: ±2 клетки по x, 4
        // вверх от ног) — открытая доступная земля: прямоугольник
        // [x−2..x+2]×[y−3..y+1] — «.» в rows, вне тел городов, достижим от
        // точек появления героя; лес и горы не ближе двух рядов снизу (кроны
        // ниже по y-sort легли бы поверх дракона); до спрайтов городов,
        // подземелий, башен и домов алхимика — зазор ≥ клетки; кучки золота
        // и ресурсы не под ним; от точек появления героя ≥ 8 клеток.
        // Негодная — на ближайшую годную в радиусе 24 клеток, нет — выбывает
        {
            const reachB = new Uint8Array(N);
            const qB = [];
            for (const s of Object.values(spawn)) {
                if (!s || !rows[s.gy] || rows[s.gy][s.gx] !== ".") continue;
                const i0 = s.gy * W + s.gx;
                if (!reachB[i0]) { reachB[i0] = 1; qB.push(i0); }
            }
            for (let qi = 0; qi < qB.length; qi++) {
                const c = qB[qi], cx = c % W, cy = (c / W) | 0;
                for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
                    const nx = cx + dx, ny = cy + dy;
                    if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
                    const ni = ny * W + nx;
                    if (reachB[ni] || rows[ny][nx] !== "." || cityBody[ni]) continue;
                    reachB[ni] = 1;
                    qB.push(ni);
                }
            }
            // запреты точки ног дракона — маской (проверка кандидата без
            // перебора объектов): спрайты объектов мира [x0..x1]×[y0..y1]
            // (клетки, низ — ряд якоря; город 288×192, столица 288×240,
            // вход подземелья ≤206×249, башня ≤90×178, дом алхимика
            // 120×138) против спрайта дракона [x−2..x+2]×[y−4..y] с
            // зазором в клетку; кучки золота и ресурсы — не под драконом;
            // точки появления героя — дальше 8 клеток
            const banB = new Uint8Array(N);
            const banRect = (x0, y0, x1, y1) => {
                for (let y = Math.max(0, y0); y <= Math.min(H - 1, y1); y++)
                    for (let x = Math.max(0, x0); x <= Math.min(W - 1, x1); x++)
                        banB[y * W + x] = 1;
            };
            const banSprite = (x0, y0, x1, y1) => banRect(x0 - 3, y0 - 1, x1 + 3, y1 + 5);
            for (const p of pois) {
                if (p.kind === "town") banSprite(p.gx - 4, p.gy - 6, p.gx + 4, p.gy);
                else if (p.kind === "capital") banSprite(p.gx - 4, p.gy - 8, p.gx + 4, p.gy);
                else if (p.kind === "dungeon") banSprite(p.gx - 3, p.gy - 8, p.gx + 4, p.gy);
                else if (p.kind === "tower") banSprite(p.gx - 2, p.gy - 6, p.gx + 2, p.gy);
            }
            for (const h of alchemy) banSprite(h.gx - 2, h.gy - 5, h.gx + 2, h.gy);
            for (const c of caches) banSprite(c.gx - 2, c.gy - 4, c.gx + 2, c.gy); // W264: тайники
            const banSmall = (sx, sy) => banRect(sx - 2, sy - 1, sx + 2, sy + 3);
            for (const p of goldPiles) { banSmall(p.gx, p.gy); banSmall(p.gx + 1, p.gy); }
            for (const p of resNodes) banSmall(p.gx, p.gy);
            for (const s of Object.values(spawn)) {
                if (!s) continue;
                for (let y = s.gy - 7; y <= s.gy + 7; y++)
                    for (let x = s.gx - 7; x <= s.gx + 7; x++)
                        if (x >= 0 && y >= 0 && x < W && y < H
                            && Math.hypot(s.gx - x, s.gy - y) < 8) banB[y * W + x] = 1;
            }
            const okBoss = (x, y) => {
                if (x < 4 || y < 6 || x >= W - 4 || y >= H - 5 || banB[y * W + x]) return false;
                for (let yy = y - 3; yy <= y + 1; yy++)
                    for (let xx = x - 2; xx <= x + 2; xx++) {
                        const i = yy * W + xx;
                        if (rows[yy][xx] !== "." || cityBody[i] || !reachB[i]) return false;
                    }
                // лес и горы снизу — их кроны легли бы поверх дракона
                for (let yy = y + 2; yy <= y + 3; yy++)
                    for (let xx = x - 2; xx <= x + 2; xx++) {
                        const t = ter[yy * W + xx];
                        if (t === T_FOREST || t === T_MOUNTAIN) return false;
                    }
                return true;
            };
            const fixed = [];
            const near = (x, y) => fixed.some((q) => Math.hypot(q.gx - x, q.gy - y) < 6);
            for (const p of bossStops) {
                let best = okBoss(p.gx, p.gy) && !near(p.gx, p.gy) ? [p.gx, p.gy] : null;
                for (let r = 1; r <= 24 && !best; r++) {
                    let bd = Infinity;
                    for (let dy = -r; dy <= r; dy++)
                        for (let dx = -r; dx <= r; dx++) {
                            if (Math.max(Math.abs(dx), Math.abs(dy)) !== r) continue;
                            const d = dx * dx + dy * dy;
                            const x = p.gx + dx, y = p.gy + dy;
                            if (d >= bd || !okBoss(x, y) || near(x, y)) continue;
                            bd = d;
                            best = [x, y];
                        }
                }
                if (best) fixed.push({ gx: best[0], gy: best[1] });
            }
            bossStops.length = 0;
            bossStops.push(...fixed);
        }

        return {
            w: W, h: H, seed,
            ter, zone, rows, pois, spawn, wanderers, bridgeGuards, decayGuards,
            wildSpawns, bossStops, // W136: 12 точек остановки мировых боссов
            goldPiles, // W199: кучки золота — по GOLD_PER_ZONE на зону стихии
            resNodes, // W200: ресурсы стихий — по 3 на зону (1×1, res_*.png)
            alchemy, // W254: дома алхимика — по одному на зону ({gx, gy, elem, potion})
            caches, // W264: Тайники древних — по одному на зону ({gx, gy, elem})
            centers: centers.map((c) => ({ x: Math.round(c.x), y: Math.round(c.y) })),
        };
    }

    // ── имена точек интереса: столицы/данжи — из локализации, города —
    // слоги стихии (детерминировано сидом и языком, при смене языка мир
    // переименовывает города) ─────────────────────────────────────────────
    function namePois(map, lang) {
        const rngN = mulberry32((map.seed ^ 0x9E3779B9) + (lang === "en" ? 1013 : 77));
        const used = new Set();
        for (const p of map.pois) {
            if (p.kind === "capital") p.name = GAME_LOC.t(`world.capital.${p.elem}`);
            else if (p.kind === "dungeon")
                p.name = GAME_LOC.t(ELEM_CAVE_LABEL[p.elem]);
            else if (p.kind === "tower") continue; // башне имя не нужно
            else {
                const pre = GAME_LOC.arr(`world.townPre.${p.elem}`);
                const suf = GAME_LOC.arr(`world.townSuf.${p.elem}`);
                p.name = "";
                for (let t = 0; t < 14 && !p.name; t++) {
                    const n = pre[(rngN() * pre.length) | 0]
                        + suf[(rngN() * suf.length) | 0];
                    if (!used.has(n)) { used.add(n); p.name = n; }
                }
                if (!p.name) p.name = GAME_LOC.t(`elem.${p.elem}`) + " "
                    + (used.size + 1); // все слоги повторились — номер
            }
        }
        map.lang = lang;
    }

    globalThis.GAME_WORLDGEN = {
        W, H, ELEMS, ELEM_CAVE, KIND_SIZE, namePois, generate, hash2,
        TREE_SETS, GOLD_PER_ZONE,
        ELEM_CAVE_LABEL, // ключи названий данжей — подстановка {cave} в квестах Глома
        T: { GROUND: T_GROUND, MOUNTAIN: T_MOUNTAIN, FOREST: T_FOREST,
            WATER: T_WATER, ROAD: T_ROAD, BRIDGE: T_BRIDGE, SWAMP: T_SWAMP },
    };
})();
