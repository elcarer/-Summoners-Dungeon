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
        cache: { w: 3, h: 2 }, // W264: Тайник древних (не POI — map.caches)
        ench: { w: 4, h: 2 } }; // W436: Мастерская зачарователя (map.enchanters)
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

    // W265 (юзер): интерактивные объекты мира — всё, кроме городов и
    // столиц (данжи, башни, дома алхимика, тайники, кучки золота, ресурсы,
    // вход «Путь звезды») — НЕ на дорогах и НЕ рядом с другими объектами.
    // Меряется по спрайтам: прямоугольник спрайта в клетках [x0, y0, x1, y1]
    // (включительно, низ — ряд якоря; по наибольшему арту вида, с подписью,
    // флагом, дымом). Между спрайтами объекта и любого другого (города и
    // столицы — тоже «другие») — не меньше OBJ_GAP свободных клеток;
    // спрайт с кольцом ROAD_GAP — без дорог и мостов (дорога к арке данжа —
    // его вход: якорь и клетка под ним — исключение)
    const OBJ_GAP = 5, ROAD_GAP = 1;
    function objRect(kind, gx, gy) {
        switch (kind) {
            case "town": return [gx - 4, gy - 6, gx + 4, gy]; // 288×192 + имя
            case "capital": return [gx - 4, gy - 8, gx + 4, gy]; // 288×240 + имя
            case "dungeon": return [gx - 3, gy - 8, gx + 4, gy]; // ≤206×249 + имя
            case "tower": return [gx - 2, gy - 6, gx + 2, gy]; // ≤90×178, флаг, огонь
            case "alch": return [gx - 2, gy - 5, gx + 2, gy]; // 120×≤138, дым
            case "cache": return [gx - 2, gy - 4, gx + 2, gy]; // ≤118×118
            case "ench": return [gx - 2, gy - 4, gx + 3, gy]; // ≤164×127
            case "gold": return [gx, gy - 1, gx + 1, gy]; // 64×39 на 2×1
            case "starGate": return [gx - 3, gy - 9, gx + 3, gy]; // 168×289 + имя
            default: return [gx, gy, gx, gy]; // ресурс 1×1
        }
    }
    // свободных клеток между спрайтами (по Чебышёву; < 0 — перекрытие)
    function objGap(ka, ax, ay, kb, bx, by) {
        const a = objRect(ka, ax, ay), b = objRect(kb, bx, by);
        return Math.max(a[0] - b[2], b[0] - a[2], a[1] - b[3], b[1] - a[3]) - 1;
    }
    const gapOk = (kind, x, y, list, g = OBJ_GAP) =>
        list.every((p) => objGap(kind, x, y, p.kind, p.gx, p.gy) >= g);
    // маска «рядом с объектом»: клетки ближе OBJ_GAP к спрайту объекта
    function markObj(near, kind, gx, gy) {
        const [x0, y0, x1, y1] = objRect(kind, gx, gy);
        for (let y = Math.max(0, y0 - OBJ_GAP); y <= Math.min(H - 1, y1 + OBJ_GAP); y++)
            for (let x = Math.max(0, x0 - OBJ_GAP); x <= Math.min(W - 1, x1 + OBJ_GAP); x++)
                near[y * W + x] = 1;
    }
    // место под объект: спрайт — вне маски near, спрайт с кольцом
    // ROAD_GAP — в пределах карты, без дорог и мостов
    function objFits(near, ter, kind, gx, gy) {
        const [x0, y0, x1, y1] = objRect(kind, gx, gy);
        if (x0 - ROAD_GAP < 0 || y0 - ROAD_GAP < 0
            || x1 + ROAD_GAP >= W || y1 + ROAD_GAP >= H) return false;
        for (let y = y0 - ROAD_GAP; y <= y1 + ROAD_GAP; y++)
            for (let x = x0 - ROAD_GAP; x <= x1 + ROAD_GAP; x++) {
                const i = y * W + x;
                if (ter[i] === T_ROAD || ter[i] === T_BRIDGE) return false;
                if (near[i] && x >= x0 && x <= x1 && y >= y0 && y <= y1) return false;
            }
        return true;
    }
    // итоговая маска карты (все объекты генератора) — для входа «Путь
    // звезды», который ставит мир (world.js): GAME_WORLDGEN.objFits(map, …)
    const OBJ_MASKS = new WeakMap();

    // W395 (юзер): стыки дорог — тройники и перекрёстки, без «колец». A*
    // охотно сливает пути (дорога 0.75), но у стыка трассы часто идут бок о
    // бок клетку-другую (бывает и 8 клеток), а у ворот городов расходятся
    // и тут же сходятся снова. Блок 2×2 клеток дороги рисуется четырьмя
    // поворотами вокруг общей точки — колечко; петля вокруг 1–12 клеток —
    // кольцо побольше. Чистка маски дорог и мостов: (1) дыры — 8-связные
    // области не-дорог, не касающиеся края карты, площадью ≤ HOLE_FILL или
    // шириной в клетку (две трассы через клетку) до HOLE_NARROW клеток —
    // заливаются, если fillOk пускает каждую клетку; (2) из квадратов 2×2
    // по одной снимаются «простые» клетки: дороги-соседи остаются 4-связны
    // через кольцо 3×3 вокруг (сеть не рвётся, петли не появляются и не
    // исчезают), первыми — углы (меньше соседей-дорог) и самые открытые,
    // так от «бублика» остаётся тройник или крест. keep — клетки, которые
    // не снимать (площади городов, арки данжей); снятой клетке — рельеф
    // under(i), залитая и уцелевшая — дорога (над водой — мост)
    const HOLE_FILL = 12, HOLE_NARROW = 60;
    const RING8 = [[0, -1], [1, -1], [1, 0], [1, 1], [0, 1], [-1, 1], [-1, 0], [-1, -1]];
    function untangleRoads(ter, under, keep, fillOk) {
        const N = W * H;
        const R = new Uint8Array(N);
        for (let i = 0; i < N; i++) R[i] = ter[i] === T_ROAD || ter[i] === T_BRIDGE ? 1 : 0;
        const r = (x, y) => x >= 0 && y >= 0 && x < W && y < H && R[y * W + x] === 1;
        if (fillOk) { // (1) мелкие и узкие петли
            const seen = new Uint8Array(N);
            for (let i0 = 0; i0 < N; i0++) {
                if (seen[i0] || R[i0]) continue;
                const q = [i0];
                seen[i0] = 1;
                let edge = false, narrow = true, ok = true;
                for (let qi = 0; qi < q.length; qi++) {
                    const c = q[qi], cx = c % W, cy = (c / W) | 0;
                    if (cx === 0 || cy === 0 || cx === W - 1 || cy === H - 1) edge = true;
                    if (!(r(cx - 1, cy) && r(cx + 1, cy)) && !(r(cx, cy - 1) && r(cx, cy + 1)))
                        narrow = false;
                    if (ok && !fillOk(c)) ok = false;
                    for (const [dx, dy] of RING8) {
                        const nx = cx + dx, ny = cy + dy;
                        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
                        const ni = ny * W + nx;
                        if (!seen[ni] && !R[ni]) { seen[ni] = 1; q.push(ni); }
                    }
                }
                if (!edge && ok && (q.length <= HOLE_FILL || (narrow && q.length <= HOLE_NARROW)))
                    for (const c of q) R[c] = 1;
            }
        }
        // (2) квадраты 2×2: кандидаты — их клетки (снятие новых не создаёт)
        const sq = (x, y) => r(x, y) && r(x + 1, y) && r(x, y + 1) && r(x + 1, y + 1);
        const cand = new Set();
        for (let y = 0; y < H - 1; y++)
            for (let x = 0; x < W - 1; x++)
                if (sq(x, y))
                    for (const i of [y * W + x, y * W + x + 1, (y + 1) * W + x, (y + 1) * W + x + 1])
                        cand.add(i);
        const cs = [...cand].sort((a, b) => a - b); // порядок — детерминизм сида
        const on = new Array(8);
        // клетку (x, y) квадрата можно снять — ключ очереди (меньше — раньше),
        // нельзя — -1
        const removeKey = (x, y) => {
            if (!sq(x - 1, y - 1) && !sq(x, y - 1) && !sq(x - 1, y) && !sq(x, y)) return -1;
            let free = 0, s = -1;
            for (let k = 0; k < 8; k++) {
                on[k] = r(x + RING8[k][0], y + RING8[k][1]);
                if (!on[k]) { free++; s = k; }
            }
            if (!free) return -1; // середина блока 3×3 — снятие дало бы дыру
            // серии подряд идущих дорог по кольцу (от пустой клетки s);
            // серия с соседом по стороне (чётный k) — компонента
            let runs = 0, deg = 0, inRun = false, has4 = false;
            for (let t = 1; t <= 8; t++) {
                const k = (s + t) % 8;
                if (on[k]) {
                    if (!inRun) { inRun = true; has4 = false; }
                    if (!(k & 1)) { has4 = true; deg++; }
                } else if (inRun) { inRun = false; if (has4) runs++; }
            }
            return runs === 1 ? deg * 10 - free : -1; // иначе соседи распались бы
        };
        // «вертушка»: у каждой клетки квадрата свой отвод в свою сторону —
        // ни одну не снять. Отвод e клетки c переносится на соседку d по
        // квадрату через диагональную клетку f (e–f–d вместо e–c–d), c
        // снимается: вместо колечка — два тройника рядом. f — по fillOk, её
        // соседи-дороги ровно e и d (новых петель и квадратов нет)
        const D4 = [[0, -1], [1, 0], [0, 1], [-1, 0]];
        const bypass = () => {
            for (const i of cs) {
                const x = i % W, y = (i / W) | 0;
                if (!sq(x, y)) continue;
                for (const [cx, cy] of [[x, y], [x + 1, y], [x, y + 1], [x + 1, y + 1]]) {
                    const c = cy * W + cx;
                    if (keep[c]) continue;
                    for (const [dx, dy] of D4) {
                        const ex = cx + dx, ey = cy + dy;
                        if (ex >= x && ex <= x + 1 && ey >= y && ey <= y + 1) continue;
                        if (!r(ex, ey)) continue;
                        const px = dx ? 0 : cx === x ? 1 : -1, py = dy ? 0 : cy === y ? 1 : -1;
                        const fx = ex + px, fy = ey + py, f = fy * W + fx;
                        if (fx < 0 || fy < 0 || fx >= W || fy >= H || R[f] || !fillOk(f)) continue;
                        let nb = 0;
                        for (const [ax, ay] of D4) if (r(fx + ax, fy + ay)) nb++;
                        if (nb !== 2) continue; // ровно e и d
                        R[f] = 1;
                        if (removeKey(cx, cy) >= 0) { R[c] = 0; return true; }
                        R[f] = 0;
                    }
                }
            }
            return false;
        };
        for (;;) {
            let best = -1, bk = Infinity;
            for (const i of cs) {
                if (!R[i] || keep[i]) continue;
                const key = removeKey(i % W, (i / W) | 0);
                if (key >= 0 && key < bk) { bk = key; best = i; }
            }
            if (best >= 0) { R[best] = 0; continue; }
            if (!fillOk || !bypass()) break;
        }
        for (let i = 0; i < N; i++) {
            const was = ter[i] === T_ROAD || ter[i] === T_BRIDGE;
            if (R[i] && !was) ter[i] = ter[i] === T_WATER ? T_BRIDGE : T_ROAD;
            else if (!R[i] && was) ter[i] = under(i);
        }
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
        // W265: все проверки «рядом» — по спрайтам, и с объектами ПРЕЖНИХ
        // зон (pois): у границы зон объект соседней не встанет вплотную
        for (let k = 0; k < 6; k++) {
            const c = centers[k];
            const zonePois = [];
            const cap = spiral(c.x | 0, c.y | 0, (x, y) =>
                placePred("capital", k)(x, y) && gapOk("capital", x, y, pois), 16)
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
                !zonePois.some((p) => Math.hypot(p.gx - x, p.gy - y) < 22)
                && gapOk("dungeon", x, y, pois);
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
                    && !zonePois.some((p) => Math.hypot(p.gx - x, p.gy - y) < minD)
                    && gapOk("town", x, y, pois)) {
                    zonePois.push({ kind: "town", elem: c.elem, gx: x, gy: y });
                } else if (++tries > 2200) { minD -= 0.5; tries = 0; }
            }
            // стены зданий вокруг площадей (сами площади свободны)
            for (const p of zonePois) {
                for (const [fx, fy, isAnchor] of footCells(p.kind, p.gx, p.gy)) {
                    if (!isAnchor) blocked[fy * W + fx] = 1;
                }
                markPoiMask(p.kind, p.gx, p.gy); // прудам нельзя (и кольцо)
                pois.push(p);
            }
        }

        // ── 5b. МУЛЬТИЦВЕТНЫЕ данжи (спеки юзера): футпринт 6×4 — на суше
        // ДВУХ зон своего сочетания (в любой из них; чужие зоны переходить
        // нельзя), якоря других POI — не ближе 22 клеток (тесная страна —
        // 16, 12), спрайты — не ближе OBJ_GAP (W265). Дальше данж едет по
        // общим конвейерам: дорога — от остова
        // ПЕРВОЙ стихии сочетания (W54, юзер: «чтобы к нему вела дорога»),
        // охрана у арки, имя (ELEM_CAVE_LABEL). W54 «Рыжий лес» Сила+Рост,
        // W61 «Белая пуща» Рост+Честь, W75 «Небесный дворец» Честь+Мудрость,
        // W79 «Магодром» Мудрость+Время, W82 «Некро-раскопки» Время+Тлен,
        // W95 «Портал в бездну» Тлен+Сила
        for (const [ea, eb, elem, cave] of [
            ["strength", "growth", "strGro", "sgr"],
            ["growth", "honor", "groHon", "gh"],
            ["honor", "wisdom", "honWis", "hw"],
            ["wisdom", "time", "wisTim", "wt"],
            ["time", "decay", "timDec", "nec"],
            ["decay", "strength", "decStr", "dstr"],
        ]) {
            const ka = ELEMS.indexOf(ea), kb = ELEMS.indexOf(eb);
            const cands = [];
            for (let y = 3; y < H - 3; y++)
                for (let x = 3; x < W - 3; x++) {
                    if (footCells("dungeon", x, y).every(([fx, fy]) => {
                        const i = fy * W + fx, z = zone[i], t = ter[i];
                        return (z === ka || z === kb)
                            && (t === T_GROUND || t === T_FOREST || t === T_SWAMP);
                    })) cands.push([x, y]);
                }
            // перемешать по сиду, взять первую клетку, удалённую от всех POI
            for (let i = cands.length - 1; i > 0; i--) {
                const j = (rng() * (i + 1)) | 0;
                const t = cands[i]; cands[i] = cands[j]; cands[j] = t;
            }
            let site = null;
            for (const minD of [22, 16, 12]) {
                site = cands.find(([x, y]) => !pois.some((p) =>
                    Math.hypot(p.gx - x, p.gy - y) < minD)
                    && gapOk("dungeon", x, y, pois)) || null;
                if (site) break;
            }
            if (!site) continue;
            const [x, y] = site;
            for (const [fx, fy] of footCells("dungeon", x, y)) {
                ter[fy * W + fx] = T_GROUND; // площадка расчищена
                blocked[fy * W + fx] = 1; // стены спрайта данжа (юг — арка)
            }
            markPoiMask("dungeon", x, y);
            blocked[y * W + x] = 0; // якорь-площадь свободен (низ футпринта)
            // road — стихия остова, от которого к арке идёт дорога (секция
            // 6): первая стихия сочетания. W266 (юзер): раньше остов брал
            // данжи списком, и «Портал в бездну» в него забыли — дороги к
            // нему не было, лес и болото запирали арку
            pois.push({ kind: "dungeon", elem, gx: x, gy: y, cave, road: ea });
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
        // W265 (юзер: объекты не на дорогах): в обход и спрайтов данжей с
        // кольцом ROAD_GAP; дорога к арке приходит снизу — якорь и клетки
        // под ним свободны (башни ставятся после дорог — 6c)
        const roadBan = cityBody.slice();
        for (const p of pois) {
            if (p.kind !== "dungeon") continue;
            const [x0, y0, x1, y1] = objRect(p.kind, p.gx, p.gy);
            for (let y = Math.max(0, y0 - ROAD_GAP); y <= Math.min(H - 1, y1 + ROAD_GAP); y++)
                for (let x = Math.max(0, x0 - ROAD_GAP); x <= Math.min(W - 1, x1 + ROAD_GAP); x++)
                    roadBan[y * W + x] = 1;
            for (let r = 0; r <= ROAD_GAP && p.gy + r < H; r++) roadBan[(p.gy + r) * W + p.gx] = 0;
        }
        const costOf = (x, y, strict) => {
            const i = y * W + x;
            if (blocked[i]) return Infinity; // стены зданий не пересекаем
            if (strict && roadBan[i]) return Infinity; // спрайты городов, данжей, башен — в обход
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
            // Двухцветные данжи едут дорогой остова ПЕРВОЙ стихии сочетания
            // (поле road, секция 5b; W54 юзер: «чтобы к нему вела дорога»):
            // «Рыжий лес» — Силы, «Белая пуща» — Роста, «Небесный дворец» —
            // Чести, «Магодром» — Мудрости, «Некро-раскопки» — Времени,
            // «Портал в бездну» — Тлена (W266: прежний список его пропускал)
            const nodes = pois.filter((p) => p.elem === ELEMS[k] || p.road === ELEMS[k]);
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
            for (const p of pois) if (p.elem === ELEMS[z1])
                for (const q of pois) if (q.elem === ELEMS[z2]) {
                    const d = Math.hypot(p.gx - q.gx, p.gy - q.gy);
                    if (d < bd) { bd = d; bp = [p, q]; }
                }
            if (bp) edges.push(bp);
        }
        const preRoad = ter.slice(); // рельеф под дорогами (W395: снятым клеткам)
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
        // ── 6a. W395 (юзер): стыки дорог без «колец» (untangleRoads) —
        // площади и арки не снимаются; петли заливаются только по суше вне
        // стен и спрайтов (roadBan); снятой клетке — рельеф до дороги
        const poiKeep = new Uint8Array(N);
        for (const p of pois) poiKeep[p.gy * W + p.gx] = 1;
        untangleRoads(ter, (i) => preRoad[i], poiKeep,
            (i) => !blocked[i] && !roadBan[i] && ter[i] !== T_WATER);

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

        // ── 6c. наблюдательные башни (W182, юзер): ОДНА на зону стихии, 3×3,
        // примерно в центре области — ближайшее к столице место (спираль):
        // футпринт — суша своей зоны, вокруг — кольцо достижимой суши
        // (подход с любой стороны, проход не перекрыт), спрайт не на дороге
        // и не ближе OBJ_GAP к спрайтам POI (тесно — 2). Подход к башне
        // открывает карту радиусом ~28 клеток (W185, world.js); дорог к ней
        // не ведём. W265: ставится ПОСЛЕ дорог и прудов Мудрости — связность
        // уже известна (башня у столицы до дорог могла встать за рекой без
        // моста). Футпринт непроходим целиком, включая якорь (входов нет)
        {
            // достижимая суша: BFS от площадей городов и столиц (их связали
            // дороги) по земле, дорогам и мостам — без стен и тел городов
            const walk = (i) => !blocked[i] && !cityBody[i] && (ter[i] === T_GROUND
                || ter[i] === T_ROAD || ter[i] === T_BRIDGE);
            const reachT = new Uint8Array(N);
            const q = [];
            for (const p of pois) {
                if (p.kind !== "town" && p.kind !== "capital") continue;
                const i0 = p.gy * W + p.gx;
                if (!reachT[i0]) { reachT[i0] = 1; q.push(i0); }
            }
            for (let qi = 0; qi < q.length; qi++) {
                const c = q[qi], cx = c % W, cy = (c / W) | 0;
                for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
                    const nx = cx + dx, ny = cy + dy;
                    if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
                    const ni = ny * W + nx;
                    if (!reachT[ni] && walk(ni)) { reachT[ni] = 1; q.push(ni); }
                }
            }
            const noObj = new Uint8Array(N); // objFits — только дороги и края
            for (let k = 0; k < 6; k++) {
                const cap = pois.find((p) => p.kind === "capital" && p.elem === ELEMS[k]);
                if (!cap) continue;
                const towerPred = (g) => (x, y) => {
                    if (!placePred("tower", k)(x, y) || !gapOk("tower", x, y, pois, g)
                        || !objFits(noObj, ter, "tower", x, y)) return false;
                    for (let yy = y - 3; yy <= y + 1; yy++) // кольцо вокруг 3×3
                        for (let xx = x - 2; xx <= x + 2; xx++)
                            if ((yy === y - 3 || yy === y + 1 || xx === x - 2 || xx === x + 2)
                                && !reachT[yy * W + xx]) return false;
                    return true;
                };
                const twr = spiral(cap.gx, cap.gy, towerPred(OBJ_GAP), 40)
                    || spiral(cap.gx, cap.gy, towerPred(2), 40);
                if (!twr) continue;
                for (const [fx, fy] of footCells("tower", twr.x, twr.y)) blocked[fy * W + fx] = 1;
                markPoiMask("tower", twr.x, twr.y);
                pois.push({ kind: "tower", elem: ELEMS[k], gx: twr.x, gy: twr.y });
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

        // ── 8a. W266 (юзер): ВСЕ интерактивные объекты мира достижимы
        // героем. Проходимость — как в игре (world.walkable): «.» в rows и
        // не тело города (cityBody — W42: в мире тело города непроходимо;
        // BFS по одним rows шёл сквозь него, и объекты падали в карман за
        // городом или в само тело). heroReach — BFS от точек появления
        // героя; по нему дальше ставятся отряды, стражи, дикие, дома,
        // тайники, кучки и ресурсы. Арки данжей и ворота городов держат
        // дороги (секция 6); страховка: арка/ворота вне heroReach (дорога
        // шла фолбэком сквозь тело города) получают свою дорогу — A* до
        // достижимой суши в обход тел городов, спрайтов данжей и башен
        const heroReach = new Uint8Array(N);
        // тело города в игре — и площадь-якорь (cityBlockAt): в cityBody её
        // нет (цель дорог), а страж моста ставил на неё точку маршрута
        const heroBlock = cityBody.slice();
        for (const p of pois)
            if (p.kind === "town" || p.kind === "capital") heroBlock[p.gy * W + p.gx] = 1;
        const heroWalk = (x, y) => x >= 0 && y >= 0 && x < W && y < H
            && rows[y][x] === "." && !heroBlock[y * W + x];
        const growReach = (seeds) => {
            const q = [];
            for (const i0 of seeds)
                if (!heroReach[i0] && heroWalk(i0 % W, (i0 / W) | 0)) {
                    heroReach[i0] = 1; q.push(i0);
                }
            for (let qi = 0; qi < q.length; qi++) {
                const c = q[qi], cx = c % W, cy = (c / W) | 0;
                for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
                    const nx = cx + dx, ny = cy + dy;
                    if (!heroWalk(nx, ny)) continue;
                    const ni = ny * W + nx;
                    if (!heroReach[ni]) { heroReach[ni] = 1; q.push(ni); }
                }
            }
        };
        growReach(Object.values(spawn).filter(Boolean).map((s) => s.gy * W + s.gx));
        let gateFix = 0; // страховочных дорог (проба W266: в норме 0)
        {
            // запрет страховочной дороги: тела городов и спрайты данжей
            // (roadBan, арка — вход), спрайты башен с кольцом, рамка мира
            const ban = roadBan.slice();
            for (const p of pois) {
                if (p.kind !== "tower") continue;
                const [x0, y0, x1, y1] = objRect(p.kind, p.gx, p.gy);
                for (let y = Math.max(0, y0 - ROAD_GAP); y <= Math.min(H - 1, y1 + ROAD_GAP); y++)
                    for (let x = Math.max(0, x0 - ROAD_GAP); x <= Math.min(W - 1, x1 + ROAD_GAP); x++)
                        ban[y * W + x] = 1;
            }
            const stepCost = (i) => {
                const x = i % W, y = (i / W) | 0;
                if (x < 2 || y < 2 || x >= W - 2 || y >= H - 2) return Infinity;
                if (blocked[i] || ban[i]) return Infinity;
                const t = ter[i];
                return t === T_ROAD ? 0.75 : t === T_BRIDGE ? 0.9 : t === T_GROUND ? 1
                    : t === T_FOREST ? 7 : t === T_SWAMP ? 8 : t === T_MOUNTAIN ? 9 : 13;
            };
            for (const p of pois) {
                if (p.kind === "tower") continue;
                // клетка входа: арка данжа — якорь, город — клетка у ворот
                const gx = p.gx, gy = p.kind === "dungeon" ? p.gy : p.gy + 1;
                if (gy >= H || heroReach[gy * W + gx]) continue;
                const start = gy * W + gx;
                const g = new Map([[start, 0]]);
                const prev = new Map([[start, -1]]);
                const open = [];
                hPush(open, start, 0);
                let hit = -1;
                while (open.length) {
                    const { item: cur, f } = hPop(open);
                    if (f > g.get(cur)) continue;
                    if (heroReach[cur]) { hit = cur; break; }
                    const cx = cur % W, cy = (cur / W) | 0;
                    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
                        const nx = cx + dx, ny = cy + dy;
                        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
                        const ni = ny * W + nx;
                        const ng = f + stepCost(ni);
                        if (ng < (g.get(ni) ?? Infinity)) {
                            g.set(ni, ng); prev.set(ni, cur); hPush(open, ni, ng);
                        }
                    }
                }
                if (hit < 0) continue; // некуда (не бывает: мир связан дорогами)
                gateFix++;
                for (let c = hit; c >= 0; c = prev.get(c)) {
                    if (blocked[c]) continue;
                    if (ter[c] !== T_ROAD && ter[c] !== T_BRIDGE)
                        ter[c] = ter[c] === T_WATER ? T_BRIDGE : T_ROAD;
                    const cx = c % W, cy = (c / W) | 0;
                    if (rows[cy][cx] !== ".")
                        rows[cy] = rows[cy].slice(0, cx) + "." + rows[cy].slice(cx + 1);
                }
                growReach([start]);
            }
            // W395: и страховочная дорога — без «колец»; снятая клетка —
            // земля (в rows она уже «.», heroReach не меняется), мосты
            // не снимаются, петли не заливаются
            if (gateFix) {
                const keep2 = poiKeep.slice();
                for (let i = 0; i < N; i++) if (ter[i] === T_BRIDGE) keep2[i] = 1;
                untangleRoads(ter, () => T_GROUND, keep2, null);
            }
        }

        // ── 8b–8e. охрана и дикие точки — worldGenGuards.js (W64):
        // бродячие отряды у данжей, стражи мостов, стражи Тлена, фильтр
        // «не у старта героя», дикие точки. W266: точки — только в
        // heroReach (8a) — враг стоит там, куда герой может дойти
        const { wanderers, bridgeGuards, decayGuards, wildSpawns, bossStops } =
            globalThis.GAME_WORLDGEN_GUARDS.placeGuards({ rows, pois, W, H, N,
                rng, ter, zone, ELEMS, T_BRIDGE, T_ROAD, T_MOUNTAIN,
                T_SWAMP, spawn, poiMask, heroReach });

        // ── 8f–8h2. Объекты мира без имён и дорог: дома алхимика 8h, тайники
        // 8h2, кучки золота 8f, ресурсы 8g. W265 (юзер): не на дорогах и не
        // рядом с другими объектами — маска objNear («ближе OBJ_GAP к
        // спрайту объекта»: города, столицы, данжи и башни — сразу, прочие —
        // по мере раскладки), место — objFits. Порядок — крупные первыми
        // (8h → 8h2 → 8f → 8g): мелочь в тесной зоне место найдёт, а
        // крупному она бы его съела. rng — общий, в конце generate()
        const objNear = new Uint8Array(N);
        for (const p of pois) markObj(objNear, p.kind, p.gx, p.gy);
        // достижимая суша — heroReach (секция 8a: «.» в rows без тел
        // городов, от точек появления героя): ни дом, ни кучка не встанут в
        // «кармане» (W265: раньше кучки и ресурсы падали в отрезанные
        // лесом/водой пятна; W266: и в карман за телом города — BFS по rows
        // проходил сквозь тело, а в игре оно непроходимо). Кольцо «.» вокруг
        // домов и тайников сохраняет связность — BFS один на блок
        const reach = heroReach;

        // ── 8h. Дома алхимика (W254, юзер): по ОДНОМУ в зоне каждой
        // стихии, футпринт KIND_SIZE.alch (якорь — нижняя средняя клетка),
        // непроходим целиком ('#' в rows), вокруг — кольцо свободной суши:
        // дом не перекрывает проход, подойти можно с любой стороны.
        // Зелье дома (подход героя открывает окно «Алхимия», alchemy.js) —
        // случайная перестановка шести зелий алхимика: в мире каждое по
        // разу. Кандидат: футпринт с кольцом — «.» в rows той же зоны,
        // достижимы от точек появления героя (карманов нет); от маршрутов
        // отрядов/диких/остановок боссов ≥ 3 клеток, от точек появления ≥ 8;
        // место — objFits (W265: заменило «от якорей POI ≥ 10»)
        const alchemy = [];
        const caches = []; // W264: Тайники древних — 8h2 в том же блоке
        const enchanters = []; // W436: Мастерские зачарователя — 8h3 там же
        {
            const AS = KIND_SIZE.alch;
            const POTS =["potion_regen", "potion_shot", "potion_draw",
                "potion_energy", "potion_transmute", "potion_copy"];
            // запреты: окрестность маршрутов (радиус 3)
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
            // место дома/тайника kind (футпринт sz) в зоне k
            const okAt = (kind, sz, x, y, k) => {
                const h0 = (sz.w - 1) >> 1;
                const x0 = x - h0 - 1, x1 = x - h0 + sz.w, y0 = y - sz.h, y1 = y + 1;
                if (x0 < 3 || y0 < 2 || x1 > W - 4 || y1 > H - 5) return false;
                for (let yy = y0; yy <= y1; yy++)
                    for (let xx = x0; xx <= x1; xx++) {
                        const i = yy * W + xx;
                        if (rows[yy][xx] !== "." || !reach[i] || ban[i]
                            || zone[i] !== k) return false;
                    }
                // кроны леса и горы не заслоняют дом: по 2 клетки с боков
                // и 3 ряда перед ним (спрайт шире футпринта, деревья ниже
                // по y-sort рисуются поверх)
                for (let yy = y - sz.h + 1; yy <= y + 3; yy++)
                    for (let xx = x0 - 1; xx <= x1 + 1; xx++) {
                        const t = ter[yy * W + xx];
                        if (t === T_FOREST || t === T_MOUNTAIN) return false;
                    }
                if (!objFits(objNear, ter, kind, x, y)) return false;
                return !Object.values(spawn).some((s) => s
                    && Math.hypot(s.gx - x, s.gy - y) < 8);
            };
            // поставить: футпринт — стена в строках коллизий, спрайт — в маску
            const put = (kind, sz, x, y) => {
                const h0 = (sz.w - 1) >> 1;
                for (let yy = y - sz.h + 1; yy <= y; yy++)
                    rows[yy] = rows[yy].slice(0, x - h0) + "#".repeat(sz.w)
                        + rows[yy].slice(x - h0 + sz.w);
                markObj(objNear, kind, x, y);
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
                        if (zone[y * W + x] === k && okAt("alch", AS, x, y, k)) cand.push({ x, y });
                if (!cand.length) continue; // тесная зона — дома нет
                const { x, y } = cand[(rng() * cand.length) | 0];
                alchemy.push({ gx: x, gy: y, elem: ELEMS[k], potion: perm[k % perm.length] });
                put("alch", AS, x, y);
            }

            // ── 8h2. Тайники древних (W264, юзер): по ОДНОМУ в зоне каждой
            // стихии, футпринт KIND_SIZE.cache (якорь — нижняя средняя
            // клетка), непроходим ('#' в rows), кольцо свободной суши вокруг.
            // Правила места — как у домов 8h (дома уже в маске и '#' в rows)
            // + от домов алхимика ≥ 12 клеток. Что выпадет — решает открытие
            // (cache.js), не генерация
            const CS = KIND_SIZE.cache;
            for (let k = 0; k < ELEMS.length; k++) {
                const cand = [];
                for (let y = 4; y < H - 4; y++)
                    for (let x = 4; x < W - 4; x++)
                        if (zone[y * W + x] === k && okAt("cache", CS, x, y, k)
                            && !alchemy.some((h) => Math.hypot(h.gx - x, h.gy - y) < 12))
                            cand.push({ x, y });
                if (!cand.length) continue; // тесная зона — тайника нет
                const { x, y } = cand[(rng() * cand.length) | 0];
                caches.push({ gx: x, gy: y, elem: ELEMS[k] });
                put("cache", CS, x, y);
            }

            // ── 8h3. Мастерские зачарователя (W436, юзер): по ОДНОЙ в зоне
            // каждой стихии, футпринт KIND_SIZE.ench; правила места — как у
            // тайников 8h2, от домов алхимика и тайников ≥ 12 клеток
            const ES = KIND_SIZE.ench;
            for (let k = 0; k < ELEMS.length; k++) {
                const cand = [];
                for (let y = 4; y < H - 4; y++)
                    for (let x = 4; x < W - 4; x++)
                        if (zone[y * W + x] === k && okAt("ench", ES, x, y, k)
                            && ![...alchemy, ...caches].some((h) =>
                                Math.hypot(h.gx - x, h.gy - y) < 12))
                            cand.push({ x, y });
                if (!cand.length) continue; // тесная зона — мастерской нет
                const { x, y } = cand[(rng() * cand.length) | 0];
                enchanters.push({ gx: x, gy: y, elem: ELEMS[k] });
                put("ench", ES, x, y);
            }
        }

        // клетки отрядов, диких точек и остановок боссов — не под мелочью;
        // ближе 3 клеток к точке появления героя мелочь подбиралась бы сама
        const occ = new Set();
        for (const s of [...wanderers, ...bridgeGuards, ...decayGuards,
            ...wildSpawns, ...bossStops]) occ.add(s.gy * W + s.gx);
        const nearSpawn = (x, y) => Object.values(spawn)
            .some((s) => Math.hypot(x - s.gx, y - s.gy) < 3);
        // раскладка мелочи: count штук на зону из кандидатов cands[зона];
        // кандидаты собраны ДО раскладки — место, которое заняла уже
        // поставленная соседка, пропускается (W255: иначе слипались)
        const scatter = (kind, cands, count, make) => {
            for (let k = 0; k < ELEMS.length; k++) {
                const list = cands[k];
                for (let n = 0; n < count && list.length;) {
                    const idx = (rng() * list.length) | 0;
                    const { x, y } = list[idx];
                    list.splice(idx, 1);
                    if (!objFits(objNear, ter, kind, x, y)) continue;
                    n++;
                    markObj(objNear, kind, x, y);
                    make(x, y, ELEMS[k]);
                }
            }
        };

        // ── 8f. кучки золота открытого мира (W199, юзер): по GOLD_PER_ZONE
        // (14; W255 юзер: вдвое больше прежних 7) в случайных пустых
        // клетках зоны КАЖДОЙ стихии; размер 2×1 клетки, спрайт
        // images/resources/gold_pile.png; подход героя собирает 1–5 золота
        // (W366, юзер: было 1–3; сумма кинута здесь — переживает сейв). Клетки — '.' в rows (не
        // вода/гора/лес/болото/стены) одной зоны, достижимы, не в клетке
        // отряда/дикой точки/остановки босса, не у точки появления; место —
        // objFits
        const goldPiles = [];
        {
            const cands = ELEMS.map(() => []);
            for (let y = 2; y < H - 2; y++)
                for (let x = 2; x < W - 3; x++) {
                    const i = y * W + x;
                    if (rows[y][x] !== "." || rows[y][x + 1] !== "." || !reach[i]
                        || zone[i] !== zone[i + 1] || occ.has(i) || occ.has(i + 1)
                        || nearSpawn(x, y) || !objFits(objNear, ter, "gold", x, y)) continue;
                    cands[zone[i]].push({ x, y });
                }
            scatter("gold", cands, GOLD_PER_ZONE, (x, y, elem) => goldPiles.push(
                { gx: x, gy: y, elem, amount: 1 + (rng() * 5 | 0) })); // W366: 1–5
        }

        // ── 8g. ресурсы стихий открытого мира (W200, юзер): по 3 штуки в
        // случайных пустых клетках зоны КАЖДОЙ стихии; размер 1×1 клетка,
        // спрайт images/resources/res_<стихия>.png (тот же арт, что иконка в
        // HUD); подход героя собирает 1 ресурс стихии. Клетка — '.' в rows,
        // достижима, не в клетке отряда/дикой точки/остановки босса, не у
        // точки появления; место — objFits
        const resNodes = [];
        {
            const cands = ELEMS.map(() => []);
            for (let y = 2; y < H - 2; y++)
                for (let x = 2; x < W - 2; x++) {
                    const i = y * W + x;
                    if (rows[y][x] !== "." || !reach[i] || occ.has(i) || nearSpawn(x, y)
                        || !objFits(objNear, ter, "res", x, y)) continue;
                    cands[zone[i]].push({ x, y });
                }
            scatter("res", cands, 3, (x, y, elem) => resNodes.push({ gx: x, gy: y, elem }));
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
            // перебора объектов): спрайт любого объекта мира (objRect: города,
            // данжи, башни, дома, тайники, кучки, ресурсы) против спрайта
            // дракона [x−2..x+2]×[y−4..y] с зазором в клетку; точки появления
            // героя — дальше 8 клеток
            const banB = new Uint8Array(N);
            const banRect = (x0, y0, x1, y1) => {
                for (let y = Math.max(0, y0); y <= Math.min(H - 1, y1); y++)
                    for (let x = Math.max(0, x0); x <= Math.min(W - 1, x1); x++)
                        banB[y * W + x] = 1;
            };
            const banSprite = (kind, gx, gy) => {
                const [x0, y0, x1, y1] = objRect(kind, gx, gy);
                banRect(x0 - 3, y0 - 1, x1 + 3, y1 + 5);
            };
            for (const p of pois) banSprite(p.kind, p.gx, p.gy);
            for (const h of alchemy) banSprite("alch", h.gx, h.gy);
            for (const c of caches) banSprite("cache", c.gx, c.gy);
            for (const e of enchanters) banSprite("ench", e.gx, e.gy);
            for (const p of goldPiles) banSprite("gold", p.gx, p.gy);
            for (const p of resNodes) banSprite("res", p.gx, p.gy);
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

        const map = {
            w: W, h: H, seed,
            ter, zone, rows, pois, spawn, wanderers, bridgeGuards, decayGuards,
            wildSpawns, bossStops, // W136: 12 точек остановки мировых боссов
            goldPiles, // W199: кучки золота — по GOLD_PER_ZONE на зону стихии
            resNodes, // W200: ресурсы стихий — по 3 на зону (1×1, res_*.png)
            alchemy, // W254: дома алхимика — по одному на зону ({gx, gy, elem, potion})
            caches, // W264: Тайники древних — по одному на зону ({gx, gy, elem})
            enchanters, // W436: Мастерские зачарователя — по одной на зону ({gx, gy, elem})
            gateFix, // W266: страховочных дорог к аркам/воротам вне досягаемости
            centers: centers.map((c) => ({ x: Math.round(c.x), y: Math.round(c.y) })),
        };
        OBJ_MASKS.set(map, objNear); // W265: для входа «Путь звезды» (objFits)
        return map;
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
        // W265: правило места объектов мира — прямоугольник спрайта и
        // проверка «не на дороге, не рядом с объектами» по итоговой маске карты
        OBJ_GAP, ROAD_GAP, objRect,
        objFits: (map, kind, gx, gy) => objFits(OBJ_MASKS.get(map), map.ter, kind, gx, gy),
        ELEM_CAVE_LABEL, // ключи названий данжей — подстановка {cave} в квестах Глома
        T: { GROUND: T_GROUND, MOUNTAIN: T_MOUNTAIN, FOREST: T_FOREST,
            WATER: T_WATER, ROAD: T_ROAD, BRIDGE: T_BRIDGE, SWAMP: T_SWAMP },
    };
})();
