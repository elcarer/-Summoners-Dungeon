// СЦЕНА «ПОДЗЕМЕЛЬЕ» (и ГОРОД в её режиме st.city) — top-down перемещение
// героя, энкаунтеры-враги, выход. Построение города — планировка кварталов,
// декор, оверлеи фич, окна кузницы/ратуши — живёт в city.js (W47, юзер).
// Карта-ASCII 30×17 собирается из тайлов юзера (images/dungeon_tiles/<данж>,
// клетка 64px): пол — плиты с вариациями, стены — спрайты по маске соседей
// (низ 64×64 — лицо с коллизией, верх 64×128-спрайтов нависает на клетку
// выше и на движение не влияет). Набор тайлов — свой у каждого данжа:
// goblins_lair (Сила), growth_lair (Рост), water_lair (Мудрость),
// necro_lair (Тлен), honor_lair (Честь).
// Состояние живёт в G.dungeon (переживает уход в арену и обратно);
// состояния пройденных этажей — в G.dungeonStates: по лестнице у старта
// герой поднимается на этаж выше (на 1-м — выходит в открытый мир),
// а повторный спуск попадает на этаж в том виде, в каком его оставили.
// Подземелье ограничено глубиной: MAX_FLOOR этажей, дальше спуска нет.
// В центрах комнат (кроме боссовой) — интерактивные объекты: куча золота,
// сундук с картой и магазин (только со 2-го этажа, не больше 1 на этаж).
(function () {
    // Генератор/состояние этажей — dungeonGen.js (грузится ДО этого
    // файла): раскладка genMap, объекты, stateFor/newDungeonState.
    // Активная карта (W/H/MAPROWS ниже) живёт ЗДЕСЬ — её ставит enter()
    // по st.rows; retreatCell/wallInterior/wallDrawn читают её же.
    const { TS, ROWS, DW, DH, caveOf, tileSetOf, stKey, stateFor,
            genObjects, deckNeed, newDungeonState } =
        globalThis.GAME_DUNGEON_GEN;
    // ГОРОД — построение города (планировка/декор/оверлеи фич, окна
    // кузницы и ратуши) вынесено в city.js (W47, юзер): логика города
    // живёт в своём файле и не мешает логике подземелья. Здесь город
    // только рендерится и живёт — общим движком сцены ниже
    const CITY = globalThis.GAME_CITY;
    const MAX_FLOOR = 6;

    let W = DW, H = DH;
    // АКТИВНАЯ раскладка: строки сгенерированного этажа (st.rows).
    // До первого входа — старая фиксированная карта (заглушка для
    // collide в main.js; мир при входе ставит свои строки)
    let MAPROWS = ROWS;
    // ТОЛЩА — стена, у которой все четыре соседа тоже стены (за краем
    // карты соседа нет): внутрь недоступных игроку массивов тайлы не
    // рисуем ВООБЩЕ — ни стены, ни пол, только тёмная подложка (просил
    // юзер: «пусть будет только граница»)
    function wallInterior(x, y) {
        // Толща — клетка, окружённая стенами по ВСЕМУ периметру 3×3: ни
        // одной видимой грани, не рисуем вовсе (просил юзер). Клетка с
        // диагональным полом — уже НЕ толща: это видимый угол комнаты
        // (раньше он не рисовался — в углах комнат были разрывы).
        const w = (a, b) => a >= 0 && b >= 0 && a < W && b < H && MAPROWS[b][a] === "#";
        if (!(w(x - 1, y) && w(x + 1, y) && w(x, y - 1) && w(x, y + 1))) return false;
        return w(x - 1, y - 1) && w(x + 1, y - 1) && w(x - 1, y + 1) && w(x + 1, y + 1);
    }
    // РИСОВАННАЯ стена: не толща и среди 8 соседей есть пол. Внешний
    // периметр карты — стены без пола рядом — больше не рисуется: выходит
    // рамка-«коробка» вокруг всего уровня (просил юзер убрать). Коллизию
    // держит blocked(), а не спрайты.
    function wallDrawn(x, y) {
        if (MAPROWS[y][x] !== "#" || wallInterior(x, y)) return false;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
            if (!dx && !dy) continue;
            const a = x + dx, b = y + dy;
            if (a >= 0 && b >= 0 && a < W && b < H && MAPROWS[b][a] !== "#") return true;
        }
        return false;
    }

    // Поражение в бою (просил юзер): герой отступает на свободную
    // соседнюю клетку врага — враг остаётся на месте, реванш по касанию.
    // Клетка врага всегда проходима, соседи по карте; если кругом стены —
    // возвращаем на место (бой перезапустится касанием, не падаем).
    function retreatCell(enemy) {
        const cx = Math.round(enemy.x / TS - 0.5), cy = Math.round(enemy.y / TS - 0.5);
        const open = (gx, gy) => gx >= 0 && gy >= 0 && gx < DW && gy < DH
            && !"#%~FM".includes(MAPROWS[gy][gx]);
        const dirs = [[0, -1], [0, 1], [-1, 0], [1, 0]];
        for (let i = dirs.length - 1; i > 0; i--) {
            const j = (Math.random() * (i + 1)) | 0;
            [dirs[i], dirs[j]] = [dirs[j], dirs[i]];
        }
        for (const [dx, dy] of dirs)
            if (open(cx + dx, cy + dy))
                return { x: (cx + dx) * TS + TS / 2, y: (cy + dy) * TS + TS / 2 };
        return { x: enemy.x, y: enemy.y };
    }

    function createDungeonScene(ctx) {
        const { COMPONENTS, camera, characters, charInput, ECS, world, scenes, G, worldContainer, uiTex, creatureSheets } = ctx;
        let layer = null, heroId = null, heroSprite = null, heroShadow = null,
            tokens = [], uiHud = null;
        let myState = null; // состояние, которым живёт этот инстанс сцены:
        // подъём/спуск меняет G.dungeon ДО переключения сцены — тогда
        // heroPos в exit() пишет уже не этому состоянию
        let objNodes = []; // спрайты объектов комнат (куча/сундук/магазин)
        let bldFx = []; // живые здания города (W231): записи GAME_CITYFX.decorate
        // Глом в городе (W34): живой агент у своего дома в столице.
        // Скрыт, пока герой не подойдёт к дому; выходит, идёт к герою,
        // начинает разговор. Сущность characters — как у отрядов мира
        let glomId = null, glomNode = null, glomShadow = null,
            glomPath = null, glomPathT = 0;
        // W238 «Путь звезды»: Глом «предбанника» стоит на виду и сам идёт
        // к герою ОДИН раз за вход в сцену, когда ему есть что сказать
        // (glomCalled); жетоны Учителей, отказавших герою-«не простому»,
        // молчат до отхода (trialDeny — не в сейве); узел спуска — для
        // печати (полупрозрачный, пока спуск закрыт)
        let glomCalled = false, exitNode = null;
        const trialDeny = new Set();
        let winNode = null, winRefs = null, winObj = null; // открытое окно объекта
        let sellRows = []; // строки продажи магазина (для тестов)
        let refreshShop = null; // живое обновление окна магазина (пишет buildShopWin)
        let shopZoomHook = null; // ховер-зум карт магазина (пишет buildShopWin)
        let path = null; // клик-перемещение: очередь центров клеток (мировые px)
        // W60: первая половина «прожига» перехода между этажами — герой
        // стоит и триггеры лестниц/спусков молчат до смены сцены
        let floorLock = false;
        // W216 (юзер): «вошёл в данж, постоял — выкинуло в мир». Спавн —
        // ровно в TS от лестницы, внутри порога выхода TS×1.02 (W22), и по
        // концу остывания стоящий герой выходил сам. Прибыл в пороге —
        // выход «на предохранителе»: ladderHold = расстояние прибытия.
        // Снимают его шаг К лестнице (ближе на TS/4) или уход из порога
        // (дальше TS×1.25); стоять у лестницы можно сколько угодно
        let ladderHold = null;
        let zoneRef = null; // клик-зона местности (тесты: clickAt)
        let pathLayer = null; // fx-слой следа клика (кольцо + точки маршрута)

        function blocked(px, py) {
            const gx = Math.floor(px / TS), gy = Math.floor(py / TS);
            if (gx < 0 || gy < 0 || gx >= W || gy >= H) return true;
            const ch = MAPROWS[gy][gx];
            // стены, пятна застройки (W34), вода рек и чащи/горы стихийных
            // фич (W38); мосты «=» — проходимы
            return ch === "#" || ch === "%" || ch === "~" || ch === "F" || ch === "M";
        }

        // ── Клик-перемещение: BFS по клеткам + ведение героя по пути ────────
        // Путь — очередь центров соседних клеток; герой движется виртуальными
        // осями (ctrlVI/ctrlVJ — механизм ИИ): работают коллизии-скольжение и
        // походка из character-системы. Клавиши движения путь отменяют.
        function walkable(gx, gy) {
            if (gx < 0 || gy < 0 || gx >= W || gy >= H) return false;
            const ch = MAPROWS[gy][gx];
            // улицы/площадь/земля/мосты/болота — ходибельно; стены, пятна
            // застройки, вода, чащи и горы (W38) — нет
            return ch !== "#" && ch !== "%" && ch !== "~" && ch !== "F" && ch !== "M";
        }
        function bfsPath(sx, sy, tx, ty) {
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
            if (!prev.has(key(tx, ty))) return null; // стена/недостижимо
            const cells = [];
            for (let c = [tx, ty]; c; c = prev.get(key(c[0], c[1]))) cells.push(c);
            cells.reverse();
            return cells.slice(1).map(([cx, cy]) => ({ x: cx * TS + TS / 2, y: cy * TS + TS / 2 }));
        }
        // Путь с доводкой: клик в стену/иконку у стены (например, по
        // подписи «Выход» над лестницей) ведёт героя к ближайшей
        // проходимой клетке в радиусе 2 от цели (просил юзер W22)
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
        // W60 (юзер): переход между этажами — двухфазный «прожиг»:
        // первая половина эффекта (сужающееся кольцо) играет над СТАРЫМ
        // этажом, к её концу сцена перезаходит (floorSwap), вторая половина
        // (расширяющееся кольцо) открывает новый этаж. Эффект живёт на
        // ctx.ui и переживает перезаход; в новом состоянии ставится
        // descentFx — вход сцены поднимет эффект над своим HUD.
        // Бандл не загрузился — обычный мгновенный переход
        function descentGo() {
            const FX = globalThis.GAME_FX;
            const fx = FX && FX.available
                ? FX.spawn(ctx.ui, "transitions/burn-away",
                    { x: 0, y: 0, size: 1080 })
                : null;
            if (!fx) { scenes.go("floorSwap"); return; }
            floorLock = true;
            setTimeout(() => {
                floorLock = false;
                scenes.go("floorSwap");
            }, 1250); // кольцо сузилось (CLOSE ≈ 1.2с эффекта)
        }

        function setHeroAxes(ix, iy) {
            COMPONENTS.ctrlVI[heroId] = ix;
            COMPONENTS.ctrlVJ[heroId] = iy;
        }

        // ── Карта из тайлов юзера (набор по данжу, клетка 64) ─────────────
        // Пол — 10 плит (детерминированный хэш клетки, чтобы сейв/перезаход
        // показывали тот же пол). Стены — спрайт по маске соседей: Т-стыки
        // гладкие (wall_h1/wall_v1), углы — wall_cor1-4 (в т.ч. диагональные
        // углы комнат, где все 4 соседа — стены). Маски краёв карты читают
        // соседа ЗА краем как пол — у стен, доросших до края карты, конечные/
        // угловые спрайты. Толща (периметр 3×3 из стен) и рамка по периметру
        // карты не рисуются вовсе (просил юзер: уровень парит в чёрном).
        // Каждая стена получает zIndex по нижней кромке:
        // герой и объекты (y-sort сцены) честно заходят ЗА стены с севера
        // и выходят ВПЕРЕД с юга.
        const FLOORS = 10;
        function hsh(i, j, k) { return ((i * 73856093 ^ j * 19349663 ^ (k || 0) * 83492791) >>> 0) % 1000; }
        function wallTexName(L, R, U, D, dSE, dSW, dNW, dNE) {
            // d* — пол в диагонали. Угол комнаты: все четыре соседа — стены,
            // но пол подходит диагонально; стык угла «смотрит» в его сторону
            // (SE → стыки внизу и справа, и т.д.) — раньше клетка считалась
            // толщей и не рисовалась, в углу был разрыв (просил юзер).
            if (L && R && U && D) {
                if (dSE) return "wall_cor1";
                if (dSW) return "wall_cor2";
                if (dNW) return "wall_cor3";
                if (dNE) return "wall_cor4";
                return "wall_h1"; // недостижимо: толщу отсеивает wallInterior
            }
            // Т-стыки и крест — ГЛАДКИЕ тайлы (просил юзер): колонны-«зубы»
            // h1_tu/h1_td/v1_tl/v1_tr торчали в не рисуемую толщу-пустоту.
            if (L && R) return "wall_h1";
            if (U && D) return "wall_v1";
            if (D && R) return "wall_cor1"; // угол «Г»: стыки внизу и справа
            if (D && L) return "wall_cor2"; // угол «Г»: стыки внизу и слева
            if (U && L) return "wall_cor3"; // угол «Г»: стыки сверху и слева
            if (U && R) return "wall_cor4"; // угол «Г»: стыки сверху и справа
            if (L) return "wall_end1";      // торец: конец справа, стык слева
            if (R) return "wall_end2";      // торец: конец слева, стык справа
            if (U) return "wall_end3";      // торец: тупик снизу, стык сверху
            if (D) return "wall_end4";      // торец: тупик сверху, стык снизу
            return "wall_v1";               // одинокий столб
        }
        function buildMapGfx() {
            const c = new PIXI.Container(); // подложка + пол; стены поверх, с y-sort
            const lair = tileSetOf(myState && myState.cave); // набор тайлов данжа
            const base = new PIXI.Graphics(); // чёрный фон всей карты (просил юзер)
            base.rect(0, 0, W * TS, H * TS);
            base.fill(0x000000);
            c.addChild(base);
            // пол КЛАДЁМ И ПОД СТЕНЫ: у боковых спрайтов (v1/tl/tr) сторона к
            // полу прозрачна нарочно — сквозь неё должен просвечивать пол,
            // а не чёрный фон. В толще и на нерисованых стенах-рамке пола
            // нет — там вообще без тайлов
            // город (W30): пол — варианты поверхности зоны, 2×2 квадрата
            // 32px на клетку 64px, детерминированно по координате
            const city = myState && myState.city;
            const vsheet = city
                ? ctx.worldSheets[CITY.CITY_VARIANTS[caveOf(myState.cave).elem] || "dirt"]
                : null;
            // W38: вода реки Мудрости — те же квадраты, но листом воды;
            // под мостами «=» тоже вода, доски моста рисуются поверх
            const wsheet = city ? (ctx.worldSheets.water || null) : null;
            for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
                const ch = MAPROWS[j][i];
                if (ch === "#" && !wallDrawn(i, j)) continue;
                // ручная плитка пола из дизайна города (W69, редактор):
                // плита данжа 0..9 на всю клетку вместо квадрантов листа
                const fo = city && myState.floors
                    ? myState.floors[i + "," + j] : undefined;
                if (Number.isInteger(fo) && fo >= 0 && fo <= 9) {
                    const sp = new PIXI.Sprite(
                        uiTex(`dungeon_tiles/${lair}/floor/${fo}.png`));
                    sp.label = "floor:" + fo; // имя — для проб/тестов
                    sp.position.set(i * TS, j * TS);
                    c.addChild(sp);
                    continue;
                }
                const sheet = (ch === "~" || ch === "=") ? wsheet : vsheet;
                if (sheet && sheet.textures.length) {
                    const texs = sheet.textures;
                    for (let sy = 0; sy < 2; sy++) for (let sx = 0; sx < 2; sx++) {
                        const sp = new PIXI.Sprite(
                            texs[hsh(i * 2 + sx, j * 2 + sy) % texs.length]);
                        sp.position.set(i * TS + sx * 32, j * TS + sy * 32);
                        c.addChild(sp);
                    }
                    continue;
                }
                const sp = new PIXI.Sprite(uiTex(`dungeon_tiles/${lair}/floor/${hsh(i, j) % FLOORS}.png`));
                sp.position.set(i * TS, j * TS);
                c.addChild(sp);
            }
            // W38: оверлеи фич города (болота/чаща/мосты) — city.js (W47)
            if (city && myState.feat) {
                // W50 (юзер): берега реки Мудрости — переходы magic_water
                // (смешанные квадранты поверх базовой заливки), city.js
                CITY.addCityWaterBanks({ ctx, st: myState, MAPROWS, W, H }, c);
                CITY.addCityGroundOverlays(
                    { ctx, st: myState, MAPROWS, W, H }, c);
                // W53: живые огни pixelfx — горн кузницы, факелы ратуши
                CITY.addCityFires({ st: myState }, c);
            }
            return c;
        }
        function addWalls(layer) {
            const lair = tileSetOf(myState && myState.cave); // набор тайлов данжа
            // ручные варианты стен из дизайна города (W69, редактор):
            // "x,y" → имя тайла — рисуем именно им вместо авто-подбора
            const wallOv = myState && myState.walls;
            // для ВЫБОРА ТАЙЛА сосед за краем карты — не стена: крайние
            // клетки получают конечные/угловые спрайты и карта «цельная»
            // (просил юзер); коллизию это не трогает — blocked() выше.
            // Толщу (wallInterior) и рамку по периметру карты (wallDrawn)
            // не рисуем вовсе — только стены у пола,
            // никакой заливки-кропов (просил юзер)
            for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
                if (!wallDrawn(i, j)) continue;
                const isW = (x, y) => x >= 0 && y >= 0 && x < W && y < H && MAPROWS[y][x] === "#";
                const isF = (x, y) => !isW(x, y); // «за краем карты» — как пол
                const nm = (wallOv && typeof wallOv[i + "," + j] === "string"
                    && wallOv[i + "," + j]) || wallTexName(
                    isW(i - 1, j), isW(i + 1, j), isW(i, j - 1), isW(i, j + 1),
                    isF(i + 1, j + 1), isF(i - 1, j + 1), isF(i - 1, j - 1), isF(i + 1, j - 1));
                const sp = new PIXI.Sprite(uiTex(`dungeon_tiles/${lair}/walls/${nm}.png`));
                sp.label = "wall:" + nm; // имя тайла — для проб/тестов
                sp.anchor.set(0, 1); // левый-низ: низ спрайта — низ своей клетки
                sp.position.set(i * TS, (j + 1) * TS);
                sp.zIndex = (j + 1) * TS - 1;
                layer.addChild(sp);
            }
        }

        // W238: Учитель испытания «Пути звезды» — логотип стихии зала в
        // золотом кольце и имя над ним (вместо иконки обычного врага)
        // W249: окно «Поручение выполнено» в ГОРОДЕ — когда нет других
        // модальных окон (диалог Глома, награда задания, окно здания):
        // иначе заметка ждёт в G.world.sideNote и откроется кадром позже
        // их закрытия (update), а не поверх. Не открылось — ждёт дальше
        function trySideNote() {
            const st = G.dungeon;
            if (!st || !st.city || !G.world || !G.world.sideNote
                || !globalThis.GAME_SIDEQ || (ctx.questModal || 0) > 0 || st.win) return;
            const n = G.world.sideNote;
            G.world.sideNote = null;
            if (!globalThis.GAME_SIDEQ.showComplete(ctx, n)) G.world.sideNote = n;
        }

        // W248: золотое кольцо-медальон жетона (испытание, босс, магазин,
        // NPC) — спрайт вместо окружности Graphics; r — радиус прежнего кольца
        function tokenRing(r) {
            const ring = new PIXI.Sprite(uiTex("token_ring.png"));
            ring.anchor.set(0.5);
            ring.width = ring.height = r * 2 + 8;
            return ring;
        }

        function makeTrialToken(enemy) {
            const c = new PIXI.Container();
            const shadow = new PIXI.Graphics();
            shadow.circle(0, 0, 24);
            shadow.fill({ color: 0x120d09, alpha: 0.6 });
            c.addChild(shadow);
            c.addChild(tokenRing(26));
            const logo = globalThis.GAME_DATA.ELEM_LOGO[enemy.elem];
            if (logo) {
                const sp = new PIXI.Sprite(uiTex(logo));
                sp.anchor.set(0.5);
                sp.scale.set(44 / Math.max(1, sp.texture.width));
                c.addChild(sp);
            }
            const t = new PIXI.Text({ text: GAME_LOC.t("enc." + enemy.enc + ".title"),
                style: { fontFamily: "Kereru", fontSize: 13, fill: 0xffe9b0,
                    stroke: { color: 0x1c1207, width: 3 } } });
            t.anchor.set(0.5, 1);
            t.position.set(0, -30);
            t.eventMode = "none";
            c.addChild(t);
            c.enemyLabel = t; // тест-хук: подпись жетона
            c.pivot.set(0, 12);
            c.position.set(enemy.x, enemy.y + 6);
            c.zIndex = enemy.y + 1;
            return c;
        }

        // W299/W310: СЕКРЕТНЫЙ герой этажа (Спектр в «Землях мёртвых»,
        // Мицелий в «Роще Роста») — не обычный жетон-иконка: на золотом
        // кольце стоит его КАРТА героя (heroes/<img>.png), без подписи —
        // имя игрок узнает в бою/на подсказке наведения. Появляется из
        // dungeonGen.ensureSecret.
        function makeSecretToken(enemy) {
            const D = globalThis.GAME_DATA;
            const enc = D.ENCOUNTERS[enemy.enc] || {};
            const hd = enc.hero && D.HEROES[enc.hero];
            const c = new PIXI.Container();
            const shadow = new PIXI.Graphics();
            shadow.circle(0, 0, 24);
            shadow.fill({ color: 0x120d09, alpha: 0.6 });
            c.addChild(shadow);
            c.addChild(tokenRing(26));
            if (hd && hd.img) {
                const sp = new PIXI.Sprite(uiTex(`heroes/${hd.img}.png`));
                sp.anchor.set(0.5);
                sp.scale.set(0.19); // 230×338 → ~44×64
                sp.position.set(0, -12);
                c.addChild(sp);
            }
            c.pivot.set(0, 12);
            c.position.set(enemy.x, enemy.y + 6);
            c.zIndex = enemy.y + 1;
            return c;
        }

        // W371-аналог: название врага над жетоном — как над отрядами в
        // открытом мире: текст из локали по энкаунтеру, обычные — 14 px
        // кремовым, боссы — 18 px золотом; подпись живёт в самом жетоне
        // (общий y-sort слоя, качается и уходит вместе с ним)
        function addEnemyLabel(c, enemy, y) {
            const text = GAME_LOC.t("enc." + enemy.enc + ".title");
            if (!text) return null;
            const boss = !!enemy.boss;
            const t = new PIXI.Text({
                text,
                style: { fontFamily: "Kereru", fontSize: boss ? 18 : 14,
                    fill: boss ? 0xf0c96a : 0xffe9b0,
                    stroke: { color: 0x1c1207, width: 3 } },
            });
            t.anchor.set(0.5, 1);
            t.position.set(0, y);
            t.eventMode = "none";
            c.addChild(t);
            return t;
        }

        function makeToken(enemy) {
            if (enemy.trial) return makeTrialToken(enemy); // W238
            if (enemy.secret) return makeSecretToken(enemy); // W299
            // иконки юзера (просил юзер): обычные — глаза с кинжалами,
            // босс — огненный череп с золотым ободком (как «здание» магазина)
            const c = new PIXI.Container();
            const boss = !!enemy.boss;
            const shadow = new PIXI.Graphics();
            shadow.circle(0, 0, boss ? 21 : 17);
            shadow.fill({ color: 0x120d09, alpha: 0.55 });
            c.addChild(shadow);
            if (boss) c.addChild(tokenRing(25));
            const sp = new PIXI.Sprite(uiTex(boss ? "icon_boss.png" : "icon_enemy.png"));
            sp.anchor.set(0.5);
            sp.scale.set(boss ? 0.62 : 0.5);
            c.addChild(sp);
            // имя — на 4 px выше иконки (у босса — выше золотого кольца)
            const lb = addEnemyLabel(c, enemy,
                boss ? -33 : -(sp.height / 2) - 4);
            if (lb) c.enemyLabel = lb; // тест-хук
            c.pivot.set(0, 12); // якорь чуть ниже центра — иконка «стоит» на клетке
            c.position.set(enemy.x, enemy.y + 6);
            c.zIndex = enemy.y + 1;
            return c;
        }

        function makeExit() {
            // спуск — иконка-арка юзера (просил юзер) + прежняя подпись сверху
            const c = new PIXI.Container();
            const shadow = new PIXI.Graphics();
            shadow.circle(0, 0, 21);
            shadow.fill({ color: 0x120d09, alpha: 0.55 });
            c.addChild(shadow);
            const sp = new PIXI.Sprite(uiTex("icon_down.png"));
            sp.anchor.set(0.5);
            sp.scale.set(0.6);
            c.addChild(sp);
            const t = new PIXI.Text({ text: GAME_LOC.t("dungeon.exitLabel"), style: { fontFamily: "Kereru", fontSize: 12, fill: 0xffe9b0 } });
            t.anchor.set(0.5, 1);
            t.position.set(0, -24);
            c.addChild(t);
            c.position.set(G.dungeon.exit.x, G.dungeon.exit.y);
            c.zIndex = G.dungeon.exit.y + 1;
            return c;
        }

        // Лестница наверх у старта этажа: на 1-м этаже это выход из
        // подземелья в открытый мир, глубже — подъём на предыдущий этаж.
        // Триггер — касание героем (как у спуска).
        function makeLadder(st) {
            const c = new PIXI.Container();
            // W248: значок — спрайт (лестница из каменного люка) вместо
            // плашки и перекладин Graphics
            const sp = new PIXI.Sprite(uiTex("ladder.png"));
            sp.anchor.set(0.5);
            sp.scale.set(40 / Math.max(sp.texture.width, sp.texture.height));
            c.addChild(sp);
            const t = new PIXI.Text({
                text: GAME_LOC.t(st.floor <= 1 ? "dungeon.ladderExit" : "dungeon.ladder"),
                style: { fontFamily: "Kereru", fontSize: 12, fill: 0xffe9b0 },
            });
            t.anchor.set(0.5, 1);
            t.position.set(0, -22);
            c.addChild(t);
            c.position.set(st.ladder.x, st.ladder.y);
            c.zIndex = st.ladder.y + 1;
            return c;
        }

        // Объект комнаты на карте: иконка юзера (куча/сундук/магазин) на
        // тёмной подложке-тени; у магазина — золотой ободок «здание».
        // Здание города (W34) — спрайт на пятне застройки; W36:
        // рисуется в ПОЛРАЗМЕРА — юзер уменьшил здания и кварталы вдвое.
        // W211: obj.build — «<стихия>/<файл>», у каждой стихии свой набор
        // зданий (city.js); арт 384×320 → пятно 3×2, ратуша 384×448 → 3×3,
        // верх арта нависает над рядом выше на полклетки (y-sort — по низу).
        function makeObjectNode(obj) {
            const c = new PIXI.Container();
            if (obj.build) {
                const sp = new PIXI.Sprite(uiTex(`buildings/${obj.build}`));
                sp.label = "bld:" + obj.build; // текстуру может подменить decorate (вырезы)
                sp.anchor.set(0.5, 1); // низ-центр: стоит на кромке пятна
                sp.scale.set(0.5); // W36: здание вдвое меньше (пятно 3×2 / 3×3)
                sp.position.set((obj.gx + obj.w / 2) * TS, (obj.gy + obj.h) * TS);
                c.addChild(sp);
                c.zIndex = (obj.gy + obj.h) * TS - 0.5; // y-sort: герой за/перед
                // W231 (юзер): живые здания — огонь, свет окон, флаги и
                // знамёна, дым труб, шестерни и частицы поверх спрайта
                // (worldCityFx.js, таблица BLD[стихия][тип] — cityBldFx.js);
                // спрайт остаётся children[0]
                const CFX = globalThis.GAME_CITYFX;
                const r = CFX && CFX.decorate(c, sp, { elem: obj.build.split("/")[0],
                    type: obj.type, gx: obj.gx, gy: obj.gy }, "bld");
                if (r) bldFx.push(r);
                return c;
            }
            const shadow = new PIXI.Graphics();
            c.addChild(shadow);
            if (obj.type === "shop") c.addChild(tokenRing(24));
            if (obj.type === "npc") {
                // Старина Глом (W30): Graphics-силуэт (портрет юзера —
                // в окне диалога) на тёмной подложке, золотое кольцо как у
                // магазина
                shadow.circle(0, 0, 19);
                shadow.fill({ color: 0x120d09, alpha: 0.55 });
                c.addChild(tokenRing(24));
                const hood = new PIXI.Graphics();
                hood.circle(0, -8, 10); // капюшон
                hood.fill(0x5a4632);
                hood.roundRect(-9, -2, 18, 16, 6); // плечи-плащ
                hood.fill(0x5a4632);
                hood.circle(0, -7, 5.5); // лицо-тень
                hood.fill(0x241a10);
                c.addChild(hood);
                c.position.set(obj.col * TS + TS / 2, obj.row * TS + TS / 2);
                c.zIndex = (obj.row + 1) * TS;
                return c;
            }
            const tex = obj.type === "gold" ? "icon_gold.png"
                : obj.type === "chest" ? "icon_bag.png"
                : obj.type === "map" ? "icon_map.png" : "icon_shop.png";
            const sp = new PIXI.Sprite(uiTex(tex));
            sp.anchor.set(0.5);
            sp.scale.set(obj.type === "shop" ? 0.62 : 0.5);
            c.addChild(sp);
            // W223 (юзер: тени — по тем, кто их отбрасывает): тень предмета
            // — на полу под иконкой, по её силуэту (была тёмным кружком ЗА
            // центром иконки — ореол, а не тень). Иконка качается, тень
            // стоит на полу: покачивание objNodes в update её компенсирует
            globalThis.GAME_SHADOWS.place(shadow, sp, 0, 0,
                { color: 0x120d09, alpha: 0.5, kind: "bld" });
            c.__shadow = shadow;
            c.position.set(obj.col * TS + TS / 2, obj.row * TS + TS / 2);
            c.zIndex = (obj.row + 1) * TS; // y-sort в пикселях, как у стен/героя
            return c;
        }

        function removeObjectNode(obj) {
            const i = objNodes.findIndex((n) => n.obj === obj);
            if (i >= 0) {
                objNodes[i].node.destroy({ children: true });
                objNodes.splice(i, 1);
            }
        }

        // W223 (юзер): тень героя и Глома — по пикселям их кадра
        // (GAME_SHADOWS, shadows.js): ширина фигуры и линия ног своего
        // листа, разворот — свой ряд. x, y — точка ног (позиция сущности)
        const SHADOW_STYLE = { color: 0x120d09, alpha: 0.45 };
        function placeShadow(g, sprite, x, y) {
            globalThis.GAME_SHADOWS.place(g, sprite, x, y, SHADOW_STYLE);
            g.zIndex = y - 0.5;
        }

        // Глом выходит из-за дома (W34): AnimatedSprite листа glom_256
        // (арт юзера, 4 ряда × 6 кадров), тот же контроллер персонажа,
        // что у героя и отрядов мира — ходьба и развороты сами
        function spawnGlom(gl) {
            const sheet = (creatureSheets && creatureSheets.glom)
                || ctx.heroSheets.strength;
            glomNode = new PIXI.AnimatedSprite(sheet.animations.walk_front, false);
            glomNode.anchor.set(0.5, 1);
            glomNode.scale.set(0.375); // как герой — ~96px
            glomShadow = new PIXI.Graphics(); // эллипс ставит placeShadow (W223)
            layer.addChild(glomShadow);
            layer.addChild(glomNode);
            glomId = characters.spawn({
                x: gl.x, y: gl.y, sprite: glomNode, anims: sheet.animations,
                speed: 200, fps: sheet.fps, halfW: 8, halfH: 6,
            });
            ECS.addComponent(world, glomId, "ctrlVI", 0);
            ECS.addComponent(world, glomId, "ctrlVJ", 0);
            glomNode.zIndex = gl.y;
            placeShadow(glomShadow, glomNode, gl.x, gl.y);
        }

        // Клетка выхода Глома (баг юзера W85): дверь дома вычисляется как
        // клетка ПОД домом, и в дизайнах юзера (Тлен/Время) дом прижат к
        // стене — дверь попадает ВНУТРЬ стены. Глом спавнился в стене,
        // bfsPath из непроходимой клетки давал null, и он навсегда застывал
        // «между стеной и домом». Дом не должен блокировать его перемещение:
        // ищем ближайшую ходибельную клетку (дверь, затем низ/бока, затем
        // радиус 2) и берём первую, ОТ КОТОРОЙ ЕСТЬ ПУТЬ к герою (клетка
        // героя — тоже успех: разговор начнётся сам); совсем без пути —
        // первая ходибельная (Глом хотя бы на полу, не в стене).
        function glomSpawnCell(anch, hx, hy) {
            const hgx = Math.floor(hx / TS), hgy = Math.floor(hy / TS);
            const ring = [[0, 0], [0, 1], [-1, 0], [1, 0], [0, -1],
                [-1, 1], [1, 1], [-1, -1], [1, -1],
                [-2, 0], [2, 0], [0, 2], [0, -2], [-2, 1], [2, 1],
                [-1, 2], [1, 2], [-2, -1], [2, -1], [-1, -2], [1, -2]];
            let any = null;
            for (const [dx, dy] of ring) {
                const x = anch.col + dx, y = anch.row + dy;
                if (!walkable(x, y)) continue;
                if (!any) any = [x, y];
                if ((x === hgx && y === hgy) || bfsPath(x, y, hgx, hgy))
                    return [x, y];
            }
            return any || [anch.col, anch.row];
        }

        // Иконка-кнопка HUD (настройки/колода): спрайт-иконка без подписи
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
            return c;
        }

        function buildHud() {
            const c = new PIXI.Container();
            // Панель героя и ресурсов panel9.png (арт юзера, W120) — та же,
            // что в открытом мире: кольцо героя, 7 слотов (золото + 6
            // ресурсов стихий), дощечка на подвесах с иконками квестов.
            // Вся панель — одна клик-зона (герой не идёт под панель).
            // Замер арта: кольцо — центр (119,119), дырка r≈92; слоты —
            // овалы ~41×78, центры по x 296..616 (шаг ~53), y≈62;
            // дощечка ~320..590×100..186.
            const panel = new PIXI.Container();
            const panelSpr = new PIXI.Sprite(uiTex("settings/panel9.png")); // 704×240
            // клик-зона — по альфа-маске арта: в прозрачных вырезах панели
            // (видна местность) клики проходят к карте (баг W358)
            panelSpr.eventMode = "static";
            panelSpr.hitArea = globalThis.GAME_UI.alphaHitArea(
                panelSpr.texture, 704, 240);
            panel.addChild(panelSpr);
            c.addChild(panel);
            const hudStyle = { fontFamily: "Kereru", fontSize: 27, fill: 0xf3e6c2,
                stroke: { color: 0x1c1207, width: 4 } };
            const floorT = new PIXI.Text({ text: "", style: hudStyle });
            floorT.anchor.set(0.5, 0);
            floorT.position.set(960, 12); // по середине экрана (просил юзер)
            c.addChild(floorT);
            // особенность подземелья (W54, юзер): текст «Ярости природы»
            // виден, пока герой внутри «Рыжего леса» (обновление ниже)
            // W249: ширина строки 520 (было 860) — длинное правило
            // («Растущая доблесть…») заезжало на 7-й слот ресурсов панели
            // героя (до x≈700); теперь переносится в 2 строки по центру
            const featT = new PIXI.Text({ text: "",
                style: { fontFamily: "Kereru", fontSize: 17,
                    fill: 0xd8a468, stroke: { color: 0x1c1207, width: 3 },
                    wordWrap: true, wordWrapWidth: 520, align: "center" } });
            featT.anchor.set(0.5, 0);
            featT.position.set(960, 44);
            featT.eventMode = "none";
            c.addChild(featT);
            // ── 7 слотов: золото + ресурсы стихий (просил юзер W120) ──────
            // иконки чуть меньше слота и с мягким свечением, числа — под
            // иконками, в нижней части слота; кузница города тратит ресурсы
            // (3 → бустер). Порядок прежнего ряда HUD: золото, RES_ELEMS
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
            // квестом (announced), поручения — при активных заданиях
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
            // W233: Лучевой компас — как в мире (иконка с числом левее руны);
            // луч горит только в открытом мире, здесь клик — подсказка
            const qComp = hudIcon("icon_compass.png", 372, 141, () => {
                if (!G.dungeon) return;
                G.dungeon.toast = GAME_LOC.t("dungeon.compassWorld");
                G.dungeon.toastT = 2.2;
            }, 0.62);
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
            // настройки доступны и из подземелья; «Назад» вернёт сюда.
            // Колода — по кружку героя (как по прежней карте, просил юзер)
            c.addChild(hudIcon("icon_setting.png", 1839, 66, () => {
                G.uiReturn = "dungeon";
                globalThis.GAME_SETTINGS_SCENE.captureSettingsBg(ctx); // сзади — данж (юзер)
                scenes.go("settings");
            }));
            // W253 (юзер): снаряжение — медальон левее шестерёнки, как в мире;
            // окно модальное (герой стоит), в городе и подземелье одинаково
            c.addChild(globalThis.GAME_EQUIP.hudButton(ctx, {
                x: 1839 - globalThis.GAME_EQUIP.HUD_DX, y: 66, size: 64,
                onTap: () => {
                    if (!(ctx.questModal > 0) && !winObj && !floorLock)
                        globalThis.GAME_EQUIP.open(ctx);
                },
            }));
            // ── герой: круг-вырез из арта (просил юзер W120) — как в мире ─
            // клик — в колоду, наведение — полная карта натурального
            // размера 230×338 (ведёт update: плавный рост scale 0.45 → 1)
            const dHero = globalThis.GAME_DATA.HEROES[G.heroId]
                || globalThis.GAME_DATA.HEROES.gorbag;
            const heroHolder = new PIXI.Container();
            heroHolder.position.set(119, 119); // центр кольца (замер арта)
            heroHolder.hitArea = new PIXI.Circle(0, 0, 92); // дырка кольца
            heroHolder.eventMode = "static";
            panel.addChild(heroHolder);
            const art = new PIXI.Sprite(uiTex(`heroes/${dHero.img}.png`));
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
            const heroFull = new PIXI.Sprite(uiTex(`heroes/${dHero.img}.png`));
            heroFull.anchor.set(0.5, 0);
            // W249 (юзер: аккуратно): поля 12 px от верха и левого края
            // экрана (было вплотную: 0 и 4 px)
            heroFull.position.set(8, -107);
            heroFull.scale.set(0.45);
            heroFull.alpha = 0;
            heroFull.eventMode = "none";
            heroHolder.addChild(heroFull);
            const hint = new PIXI.Text({
                text: GAME_LOC.t("dungeon.hint"),
                style: { fontFamily: "Kereru", fontSize: 22, fill: 0xbfae87 },
            });
            hint.anchor.set(0.5, 0);
            hint.position.set(960, 1050);
            c.addChild(hint);
            const toast = new PIXI.Text({
                text: "", style: { fontFamily: "Kereru", fontSize: 39, fill: 0xffe2a8,
                stroke: { color: 0x1c1207, width: 7.5 } },
            });
            // W238: длинные отказы «Пути звезды» — переносом, не за экран
            toast.style.wordWrap = true;
            toast.style.wordWrapWidth = 1500;
            toast.style.align = "center";
            toast.anchor.set(0.5, 0.5);
            toast.position.set(960, 495);
            toast.alpha = 0;
            c.addChild(toast);
            c.userData = { floorT, featT, goldT, resT, toast, qRune, qSide,
                qComp, compN, panel, heroFull, heroName, heroT: 0, heroA: 0 };
            heroHolder.on("pointerover", () => { c.userData.heroT = 1; });
            heroHolder.on("pointerout", () => { c.userData.heroT = 0; });
            heroHolder.on("pointertap", () => {
                if (ctx.sfx) ctx.sfx();
                G.uiReturn = "dungeon";
                scenes.go("deck");
            });
            panel.addChild(slotTip.node); // поверх всего (кольцо героя под ней)
            return c;
        }

        function showToast(text) {
            G.dungeon.toast = text;
            G.dungeon.toastT = 2.2;
        }

        // ── «Путь звезды» (W238, спека юзера): испытания и печати спусков.
        // Пройдено испытание — Учитель побеждён (жетон мёртв). Спуск 1-го
        // этажа открывает квест Глома (q9 выдан), спуск 2-го — победы над
        // всеми Учителями; 3-й этаж (Зал звезды с Таннаром, W284) открыт
        // после шести испытаний, спуска ниже него нет
        function starTrialsWon(st) {
            return st.enemies.filter((e) => e.trial && !e.alive).length;
        }
        function starTrialsTotal(st) {
            return st.enemies.filter((e) => e.trial).length;
        }
        function starExitSealed(st) {
            if (st.floor <= 1) {
                const Q = globalThis.GAME_QUESTS;
                return !(Q && Q.starTrialsOpen(G));
            }
            return starTrialsWon(st) < starTrialsTotal(st);
        }
        // текст отказа спуска или null (спуск пускает дальше)
        function starExitDeny(st) {
            if (st.floor <= 1)
                return starExitSealed(st) ? GAME_LOC.t("dungeon.starListen") : null;
            if (starExitSealed(st))
                return GAME_LOC.t("dungeon.starSealed",
                    { n: starTrialsWon(st), total: starTrialsTotal(st) });
            return null; // W284: 3-й этаж открыт — спуск к Таннару
        }

        // ── Подсказка на врага (наведение курсором): W141 (юзер) — окно с
        // картой героя противника и табличкой его колоды («N× имя», зум
        // полной карты по наведению на строку) вместо однострочной сводки.
        // Панель живёт в ui-слое (дизайн-координаты) и каждый кадр следует
        // за жетоном — камера может двигаться. Показывает pointermove по
        // клик-зоне карты: жетоны врагов НЕ интерактивны, чтобы не съедать
        // клики движения.
        let tip = null; // { enemy, win }
        function showTip(enemy) {
            if (tip && tip.enemy === enemy) return;
            hideTip();
            const D = globalThis.GAME_DATA;
            const enc = D.ENCOUNTERS[enemy.enc] || D.ENCOUNTERS.gob;
            const hd = D.HEROES[enc.hero] || D.HEROES.gob;
            const win = globalThis.GAME_UI.deckTip(ctx, {
                title: GAME_LOC.t("enc." + enemy.enc + ".title"),
                base: GAME_LOC.t("dungeon.tipBase", { n: enc.baseHp }),
                deck: enemy.deck,
                heroImg: hd && hd.img ? hd.img : null,
            });
            ctx.ui.addChild(win.node);
            tip = { enemy, win };
        }
        function hideTip() {
            if (!tip) return;
            tip.win.destroy();
            tip = null;
        }
        function hoverCheck(p) {
            if (!G.dungeon) { hideTip(); return; }
            let best = null, bd = 1e9;
            for (const e of G.dungeon.enemies) {
                if (!e.alive) continue;
                const d = Math.hypot(e.x - p.x, e.y - p.y);
                if (d < (e.boss || e.trial || e.secret ? 34 : 26) && d < bd) { best = e; bd = d; }
            }
            if (best) showTip(best); else hideTip();
        }

        // ── Окна интерактивных объектов: куча золота, сундук, магазин ──────
        // Модалка в ui-слое; пока окно открыто, герой стоит (update глушит
        // оси и триггеры). Забор золота/карты и покупки сохраняются сразу.
        function countInDeck(id) {
            return G.deck.reduce((n, c) => n + (c === id ? 1 : 0), 0);
        }

        function closeModal() {
            if (winNode) { winNode.destroy({ children: true }); winNode = null; }
            winRefs = null;
            winObj = null;
            sellRows = [];
            refreshShop = null;
            shopZoomHook = null;
            if (G.dungeon) G.dungeon.win = null;
        }

        // Связи для городских окон city.js (W47): окна живут в ui-слое
        // этой сцены, закрывает их closeModal; кузница в живом порядке
        // заменяет окно (вскрытие → анимация → добыча) — replaceWin
        function cityEnv() {
            return {
                ctx,
                closeModal, showToast,
                setRefs: (r) => { winRefs = r; },
                replaceWin: (node, refs) => {
                    if (winNode) winNode.destroy({ children: true });
                    winNode = node;
                    ctx.ui.addChild(winNode);
                    winRefs = refs;
                },
            };
        }

        function openObject(o) {
            path = null;
            winObj = o;
            if (o.type === "npc") {
                // Старина Глом (W30): окно квеста; объект не «тратится»,
                // повторный разговор после отхода — снова у Глома
                o.cool = true;
                globalThis.GAME_QUESTS.talkTo(ctx);
                return;
            }
            if (o.type === "glomHouse") {
                // дом Глома (W34): декорация — Глом сам подходит к герою
                // (квестовая сценка)
                o.cool = true;
                showToast(GAME_LOC.t("world.soon"));
                winObj = null;
                return;
            }
            if (o.type === "arena") {
                // W256 (юзер): Арена столицы — окно «Бои» (турнир восьми
                // лиговых героев на ставках, arenaCup.js); бой фаворита —
                // сцена «Арена» в режиме зрителя
                o.cool = true;
                G.dungeon.win = { idx: G.dungeon.objects.indexOf(o) };
                const w = globalThis.GAME_CUP.build(cityEnv(), o);
                winNode = w.node;
                winRefs = w.refs;
                ctx.ui.addChild(winNode);
                return;
            }
            if (o.type === "armory" || o.type === "townHall"
                || o.type === "collect") {
                // кузница и ратуша (W40, просил юзер): крафт бустеров из
                // ресурсов стихии города; побочные квесты города.
                // W66 (юзер): коллекционер — ТЕМ ЖЕ окном квестов, но
                // со своим заданием «Поиск редкостей» (rare-режим).
                // Окна города строит city.js (W47) — сцена даёт ему связи
                // (закрытие/тост/замена окна) и ставит их результат себе
                o.cool = true;
                G.dungeon.win = { idx: G.dungeon.objects.indexOf(o) };
                const w = (o.type === "armory"
                    ? CITY.buildForgeWin
                    : CITY.buildQuestWin)(cityEnv(), o, o.type === "collect");
                winNode = w.node;
                winRefs = w.refs;
                ctx.ui.addChild(winNode);
                return;
            }
            G.dungeon.win = { idx: G.dungeon.objects.indexOf(o) };
            winNode = o.type === "shop" ? buildShopWin(o)
                : o.type === "map" ? buildMapWin(o) : buildLootWin(o);
            ctx.ui.addChild(winNode);
        }

        // Карта сокровищ: окно-приглашение на драфт. «Начать драфт» уводит
        // в мини-игру (G.draft хранит номер объекта — после боя он уйдёт);
        // «Уйти» — объект остаётся, можно передумать (cool до отхода).
        function buildMapWin(o) {
            const t = GAME_LOC.t;
            const { T, button } = globalThis.GAME_UI;
            const c = new PIXI.Container();
            c.eventMode = "static";
            const dim = new PIXI.Graphics();
            // дим с запасом за 1920×1080: накрыть поля letterbox — мир
            // рисуется на весь канвас, и без этого справа остаётся светлая
            // незатенённая полоса (просил юзер)
            dim.rect(-3000, -2000, 7920, 5080);
            dim.fill({ color: 0x000000, alpha: 0.55 });
            c.addChild(dim);
            const w = 760, h = 560, top = 540 - h / 2;
            const panel = new PIXI.Graphics();
            panel.roundRect(960 - w / 2, top, w, h, 18);
            panel.fill({ color: 0x171310, alpha: 0.96 });
            panel.stroke({ width: 4, color: 0x6b5c40 });
            c.addChild(panel);
            const title = T(t("obj.map"), 44, 0xf0c96a,
                { stroke: { color: 0x241505, width: 8 } });
            title.anchor.set(0.5, 0);
            title.position.set(960, top + 26);
            title.eventMode = "none";
            c.addChild(title);
            const icon = new PIXI.Sprite(uiTex("icon_map.png"));
            icon.anchor.set(0.5);
            icon.scale.set(1.0);
            icon.position.set(960, top + 160);
            c.addChild(icon);
            const sub = T(t("obj.mapDesc"), 26, 0xd8c79d,
                { wordWrap: true, wordWrapWidth: w - 110, align: "center" });
            sub.anchor.set(0.5, 0);
            sub.position.set(960, top + 250);
            sub.eventMode = "none";
            c.addChild(sub);
            const startBtn = button(ctx, {
                // W140 (юзер): у карты с недоигранным драфтом кнопка —
                // «Продолжить драфт» (продолжение с сохранённого раунда)
                tex: "button_menu.png",
                label: t(G.draft && G.draft.objIdx === G.dungeon.objects.indexOf(o)
                    && G.draft.picks.length > 0
                    ? "obj.contDraft" : "obj.startDraft"),
                x: 960, y: top + h - 70, scale: 1,
                onTap: () => startDraft(o),
            });
            c.addChild(startBtn);
            const leaveBtn = button(ctx, {
                tex: "button_menu.png", label: t("shop.leave"),
                // W150 (юзер): «Уйти» — вниз по центру, ниже панели окна
                // с отступом (как у магазина/драфта с W115)
                x: 960, y: top + h + 56, scale: 1,
                onTap: () => { o.cool = true; closeModal(); },
            });
            c.addChild(leaveBtn);
            winRefs = { takeBtn: null, startBtn, leaveBtn };
            return c;
        }

        function startDraft(o) {
            closeModal();
            const idx = G.dungeon.objects.indexOf(o);
            // W140 (юзер): выход из драфта не сбрасывает его — заход в ТА ЖЕ
            // карту сокровищ продолжит недоигранный драфт (состояние в
            // G.draft и сейве); чужой/новый объект — свежий драфт
            if (!G.draft || G.draft.objIdx !== idx || !G.draft.picks.length) {
                G.draft = { picks: [], ePicks: [], objIdx: idx };
            }
            // квест «Дно» (W30): участие в драфте — галочка чек-листа
            if (globalThis.GAME_QUESTS) globalThis.GAME_QUESTS.markDraft(G);
            if (ctx.sfx) ctx.sfx();
            scenes.go("draft");
        }

        // Куча золота и сундук: сумма и карта кинуты при генерации этажа —
        // окно показывает заготовленное (переживает сейв/загрузку).
        function buildLootWin(o) {
            const t = GAME_LOC.t;
            const { T, button, cardFace } = globalThis.GAME_UI;
            const chest = o.type === "chest";
            const c = new PIXI.Container();
            c.eventMode = "static";
            const dim = new PIXI.Graphics();
            dim.rect(-3000, -2000, 7920, 5080);
            dim.fill({ color: 0x000000, alpha: 0.55 });
            c.addChild(dim);
            // W249: окно золота выше (400 → 440) — строка «+N золота!» почти
            // касалась кнопки «Забрать» (зазор 8 px при просторных краях)
            const w = 640, h = chest ? 720 : 440, top = 540 - h / 2;
            const panel = new PIXI.Graphics();
            panel.roundRect(960 - w / 2, top, w, h, 18);
            panel.fill({ color: 0x171310, alpha: 0.96 });
            panel.stroke({ width: 4, color: 0x6b5c40 });
            c.addChild(panel);
            const title = T(t(chest ? "obj.chest" : "obj.gold"), 44, 0xf0c96a,
                { stroke: { color: 0x241505, width: 8 } });
            title.anchor.set(0.5, 0);
            title.position.set(960, top + 26);
            title.eventMode = "none";
            c.addChild(title);
            if (chest) {
                const sub = T(t("obj.chestFound"), 27, 0xd8c79d);
                sub.anchor.set(0.5, 0);
                sub.position.set(960, top + 102);
                sub.eventMode = "none";
                c.addChild(sub);
                const card = cardFace(ctx, o.card, { scale: 0.62 });
                card.position.set(960, top + 350);
                c.addChild(card);
            } else {
                const icon = new PIXI.Sprite(uiTex("icon_gold.png"));
                icon.anchor.set(0.5);
                icon.scale.set(1.1);
                icon.position.set(960, top + 162);
                c.addChild(icon);
                const sub = T(t("obj.goldFound", { n: o.amount }), 40, 0xffe2a8,
                    { stroke: { color: 0x1c1207, width: 7 } });
                sub.anchor.set(0.5, 0);
                sub.position.set(960, top + 236);
                sub.eventMode = "none";
                c.addChild(sub);
            }
            const takeBtn = button(ctx, {
                tex: "button_menu.png", label: t(chest ? "obj.takeCard" : "obj.take"),
                x: 960, y: top + h - 70, scale: 1,
                onTap: () => {
                    if (chest) {
                        G.collection[o.card] = (G.collection[o.card] || 0) + 1;
                        G.persistMeta(); // коллекция + колоды героев/захваты (модульное хранилище)
                    } else {
                        G.gold += o.amount;
                    }
                    o.taken = true;
                    removeObjectNode(o);
                    if (ctx.sfx) ctx.sfx("coins");
                    if (G.saveRun) G.saveRun();
                    closeModal();
                },
            });
            c.addChild(takeBtn);
            winRefs = { takeBtn };
            return c;
        }

        function shopBuy(i) {
            const { CARDS, SHOP_BUY } = globalThis.GAME_DATA;
            const o = winObj;
            if (!o || o.type !== "shop" || !o.stock[i] || (o.sold && o.sold[i])) return false;
            const price = SHOP_BUY[CARDS[o.stock[i]].rarity];
            if (G.gold < price) return false; // не хватает золота — товар не продаётся
            G.gold -= price;
            G.collection[o.stock[i]] = (G.collection[o.stock[i]] || 0) + 1;
            o.sold[i] = true;
            G.persistMeta(); // коллекция + колоды героев/захваты (модульное хранилище)
            if (G.saveRun) G.saveRun();
            if (ctx.sfx) ctx.sfx("coins");
            if (refreshShop) refreshShop();
            return true;
        }

        // весь запас карт игрока: коллекция — полный реестр копий, колода
        // вложена в него. Продажа не должна уронить запас ниже нормы
        // спуска с текущего этажа (просил юзер)
        function ownedTotal() {
            let n = 0;
            for (const k in G.collection) n += G.collection[k] || 0;
            return n;
        }
        function sellLocked() {
            return ownedTotal() - 1 < deckNeed(G.dungeon ? G.dungeon.cave : "gob", G.dungeon ? G.dungeon.floor : 1);
        }

        function shopSell(id) {
            const { CARDS, SHOP_SELL } = globalThis.GAME_DATA;
            if (!winObj || winObj.type !== "shop") return false;
            // продаются только свободные копии: вложенные в колоду не трогаем
            if ((G.collection[id] || 0) - countInDeck(id) <= 0) return false;
            if (sellLocked()) return false;
            G.collection[id] -= 1;
            G.gold += SHOP_SELL[CARDS[id].rarity];
            G.persistMeta(); // коллекция + колоды героев/захваты (модульное хранилище)
            if (G.saveRun) G.saveRun();
            if (ctx.sfx) ctx.sfx("coins");
            if (refreshShop) refreshShop();
            return true;
        }

        function buildShopWin(o) {
            const t = GAME_LOC.t;
            const { CARDS, SHOP_BUY, SHOP_SELL } = globalThis.GAME_DATA;
            const { T, fit, button, cardFace, scrollPane, cardZoomer } = globalThis.GAME_UI;
            const c = new PIXI.Container();
            // правило UI: наведение на карту — копия растёт до полного
            // размера спрайта (host — окно магазина, не скролл-панель);
            // кламп по окнам panel6/panel7 — не накрывать выход внизу
            const zoomer = cardZoomer(ctx, { host: c, yMin: 300, yMax: 740 });
            c.eventMode = "static";
            const dim = new PIXI.Graphics();
            dim.rect(-3000, -2000, 7920, 5080);
            dim.fill({ color: 0x000000, alpha: 0.65 });
            c.addChild(dim);
            // W115 (юзер): chrome как у колоды/коллекции — panel6 (слева,
            // вшитая плашка с надписью «Магазин») + panel7 (справа), выход
            // panel3 внизу по центру. Спрайты 1:1 из макета dec_ref.png
            const win6 = new PIXI.Sprite(uiTex("settings/panel6.png"));
            win6.anchor.set(0.5);
            win6.position.set(15 + 320, 9 + 498.5); // 640×997
            win6.eventMode = "none";
            c.addChild(win6);
            const pl = T(t("shop.plaque"), 36, 0xf0c96a,
                { stroke: { color: 0x241505, width: 6 } });
            pl.anchor.set(0.5);
            pl.position.set(335, 56);
            pl.eventMode = "none";
            fit(pl, 290);
            c.addChild(pl);
            const win7 = new PIXI.Sprite(uiTex("settings/panel7.png"));
            win7.anchor.set(0.5);
            win7.position.set(665 + 620, 48 + 478); // 1240×956
            win7.eventMode = "none";
            c.addChild(win7);
            // золото — живой счётчик справа сверху (обновляется при покупках)
            const goldIcon = new PIXI.Sprite(uiTex("icon_gold.png"));
            goldIcon.anchor.set(0.5);
            goldIcon.scale.set(0.62);
            goldIcon.position.set(1826, 26);
            goldIcon.eventMode = "none";
            c.addChild(goldIcon);
            const goldT = T(String(G.gold), 34, 0xffe2a8, { stroke: { color: 0x1c1207, width: 6 } });
            goldT.anchor.set(1, 0.5);
            goldT.position.set(1798, 26);
            goldT.eventMode = "none";
            c.addChild(goldT);
            // W111 (юзер): эффект «Coin collect» на карте при продаже и
            // ЗЕРКАЛЬНО при покупке. Origin — центр карты (карта-контейнер
            // держит лицо по центру), пластина-счётчик эффекта тикает до
            // ЦЕНЫ карты: монет = min(10, цена), from = цена − монет
            // (для 2/6/10 — ноль; для 20/30/100 — десятки). Эффект живёт в
            // окне c и переживает refreshShop (пересобираются только панели)
            function shopCoins(x, y, price, mirror) {
                const FX = globalThis.GAME_FX;
                if (!FX || !FX.available) return;
                const p = Math.max(1, price | 0);
                const n = Math.min(10, p);
                // W420 (баг юзера): покупка — собственное зеркало эффекта
                // (mirror: пластина-счётчик слева, «xN» читаема), а не
                // движковый flip: у coin-collect origin 60 не в центре кадра,
                // flip зеркалил вокруг него и резал пластину/счётчик краем
                FX.spawn(c, "ui/coin-collect", {
                    x, y, size: 240, mirror: !!mirror,
                    opts: { count: n, from: p - n },
                });
            }

            // левое окно (panel6): ПРОДАЖА карт из коллекции (клик по карте)
            // — юзер W115: «карты колоды в магазине меняются на продаваемые»
            // W249: заголовки окон — правее металлических уголков рамок
            // (уголок panel6 — до x≈135, panel7 — до x≈785; раньше текст
            // лежал прямо на них)
            const sellH = T(t("shop.sellTitle"), 26, 0xf3e6c2);
            sellH.position.set(150, 112);
            sellH.eventMode = "none";
            c.addChild(sellH);
            const sellPane = scrollPane(ctx, { x: 35, y: 150, w: 575, h: 700, onScroll: () => zoomer.hide(false) });
            c.addChild(sellPane.node);
            // подсказка — по центру окна между нижними уголками (раньше —
            // на левом нижнем уголке, в 5 px от кромки); список продажи
            // ради неё на 40 px ниже не тянется (740 → 700)
            const sellHint = T(t("shop.sellHint"), 19, 0x8a7c5e,
                { wordWrap: true, wordWrapWidth: 390, align: "center" });
            sellHint.anchor.set(0.5, 0);
            sellHint.position.set(335, 862);
            sellHint.eventMode = "none";
            c.addChild(sellHint);

            // правое окно (panel7): товары (6 карт 3×2), клик — купить
            const goodsH = T(t("shop.goods"), 26, 0xf3e6c2);
            goodsH.position.set(800, 112);
            goodsH.eventMode = "none";
            c.addChild(goodsH);
            const goodsBox = new PIXI.Container();
            goodsBox.position.set(665, 238);
            c.addChild(goodsBox);
            const buyHint = T(t("shop.buyHint"), 19, 0x8a7c5e, { wordWrap: true, wordWrapWidth: 1040 });
            buyHint.position.set(765, 855);
            buyHint.eventMode = "none";
            c.addChild(buyHint);
            const noGoldRef = { node: null };

            function buildGoods() {
                goodsBox.removeChildren().forEach((ch) => ch.destroy({ children: true }));
                const nodes = [];
                o.stock.forEach((id, i) => {
                    const col = i % 3, rowI = (i / 3) | 0;
                    // блок 3×2 отцентрован в panel7 (внутр. 1190px):
                    // левый край 286 → центр первой карты 286+69 = 355
                    const cx = 355 + col * 240, cy = 100 + rowI * 310;
                    const sold = !!(o.sold && o.sold[i]);
                    const price = SHOP_BUY[CARDS[id].rarity];
                    const card = cardFace(ctx, id, { scale: 0.5, dim: sold });
                    card.position.set(cx, cy);
                    card.eventMode = "static";
                    // W111 (юзер): купленная карта — тот же эффект монет,
                    // ЗЕРКАЛЬНО (пластина-счётчик слева); цена — SHOP_BUY.
                    // Звон монет играет shopBuy (sfx "coins")
                    card.on("pointertap", () => {
                        if (shopBuy(i)) shopCoins(665 + cx, 238 + cy, price, true);
                        else flashNoGold();
                    });
                    // правило UI: копия растёт до полного размера (позиция
                    // в окне — goodsBox смещён на 665,238)
                    card.on("pointerover", () => zoomer.show(id, 665 + cx, 238 + cy, card));
                    card.on("pointerout", () => zoomer.hide(false));
                    goodsBox.addChild(card);
                    const lbl = T(sold ? t("shop.soldOut") : t("shop.price", { n: price }),
                        21, sold ? 0x8a7c5e : 0xffe2a8);
                    lbl.anchor.set(0.5, 0);
                    lbl.position.set(cx, cy + 138);
                    lbl.eventMode = "none";
                    goodsBox.addChild(lbl);
                    nodes[i] = card;
                });
                return nodes;
            }
            function buildSellList() {
                const c2 = new PIXI.Container();
                const rows = [];
                // показываем только ПРОДАВАЕМОЕ: копии сверх вложенных в
                // колоду (просил юзер) — карты, целиком лежащие в колоде,
                // в списке нет, счётчик ×N — без колодных копий
                const ids = Object.keys(CARDS)
                    .filter((id) => (G.collection[id] || 0) - countInDeck(id) > 0)
                    .sort((a, b) => (CARDS[a].cost - CARDS[b].cost) || a.localeCompare(b));
                ids.forEach((id, i) => {
                    const col = i % 3, rowI = (i / 3) | 0;
                    const free = (G.collection[id] || 0) - countInDeck(id);
                    const canSell = !sellLocked();
                    // центр средней карты на центре panel6 (335), как в
                    // колоде deckScene (W116): 35 + 102 + 198 = 335
                    // W249: шаг 190 (было 198) — третья колонка уходила на
                    // 7 px под маску панели; центр средней — прежний (335)
                    const cx = 110 + col * 190, cy = 138 + rowI * 307.5;
                    const card = cardFace(ctx, id, { scale: 0.5, dim: !canSell });
                    card.position.set(cx, cy);
                    card.eventMode = "static";
                    // W111 (юзер): проданная карта — «Coin collect» (монеты
                    // улетают в пластину-счётчик справа); цена — SHOP_SELL
                    if (canSell) card.on("pointertap", () => {
                        const st = sellPane.state;
                        const iy = -st.t * Math.max(0, st.contentH - st.viewH);
                        if (shopSell(id))
                            shopCoins(35 + cx, 150 + cy + iy,
                                SHOP_SELL[CARDS[id].rarity], false);
                    });
                    // правило UI: копия растёт до полного размера; позиция
                    // в окне — контент панели (35,150) с поправкой на скролл
                    card.on("pointerover", () => {
                        const st = sellPane.state;
                        const iy = -st.t * Math.max(0, st.contentH - st.viewH);
                        zoomer.show(id, 35 + cx, 150 + cy + iy, card);
                    });
                    card.on("pointerout", () => zoomer.hide(false));
                    c2.addChild(card);
                    const lbl = T(`×${free} · ${t("shop.price", { n: SHOP_SELL[CARDS[id].rarity] })}`,
                        19, canSell ? 0xd8c79d : 0x8a7c5e);
                    lbl.anchor.set(0.5, 0);
                    lbl.position.set(cx, cy + 138);
                    lbl.eventMode = "none";
                    c2.addChild(lbl);
                    rows.push({ id, node: card, canSell });
                });
                if (!ids.length) {
                    const empty = T(t("shop.sellEmpty"), 22, 0x8a7c5e);
                    empty.position.set(75, 36);
                    empty.eventMode = "none";
                    c2.addChild(empty);
                }
                const rowsN = Math.ceil(ids.length / 3);
                c2.userData = { contentH: ids.length ? (138 + (rowsN - 1) * 307.5 + 232.5) : 60, rows };
                return c2;
            }
            function flashNoGold() {
                if (noGoldRef.node) return;
                const n = T(t("shop.noGold"), 30, 0xff8f6e, { stroke: { color: 0x1c1207, width: 6 } });
                n.anchor.set(0.5);
                n.position.set(335, 875); // над подсказкой левого окна
                n.eventMode = "none";
                c.addChild(n);
                noGoldRef.node = n;
                ctx.scheduler.after(1.2, () => {
                    if (noGoldRef.node) { noGoldRef.node.destroy(); noGoldRef.node = null; }
                });
            }
            // живое обновление окна при покупке/продаже (зовут shopBuy/shopSell
            // со уровня сцены — пишем в внешнюю переменную, не локальную).
            // goodsNodes перечитываем: карточки пересобраны, старые узлы мертвы
            shopZoomHook = () => zoomer.state(); // тесты: ховер-зум карт
            refreshShop = function () {
                zoomer.hide(true); // карточки пересобраны — старый зум мимо
                goldT.text = String(G.gold);
                // нижняя подсказка правой панели объясняет блокировку продажи
                const locked = sellLocked();
                sellHint.text = locked
                    ? t("shop.sellNeed", { n: deckNeed(G.dungeon ? G.dungeon.cave : "gob", G.dungeon ? G.dungeon.floor : 1) })
                    : t("shop.sellHint");
                sellHint.style.fill = locked ? 0xff8f6e : 0x8a7c5e;
                winRefs.goodsNodes = buildGoods();
                const list = buildSellList();
                sellPane.setContent(list, list.userData.contentH);
                sellRows = list.userData.rows;
            };

            const goodsNodes = buildGoods();
            const firstList = buildSellList();
            sellPane.setContent(firstList, firstList.userData.contentH);
            sellRows = firstList.userData.rows;

            const leaveBtn = button(ctx, {
                tex: "settings/panel3.png", label: t("shop.leave"),
                x: 960, y: 1040, fontSize: 24, // выход внизу по центру (W115)
                onTap: () => {
                    o.cool = true; // повторное открытие — только после отхода
                    closeModal();
                },
            });
            c.addChild(leaveBtn);
            winRefs = { takeBtn: null, leaveBtn, goodsNodes };
            return c;
        }

            return {
                enter() {
                if (ctx.music) ctx.music("dungeon");
                if (!G.dungeon)
                    G.dungeon = newDungeonState(G.run.cave, G.run.floor);
                const st = G.dungeon;
                myState = st;
                // W410 (баг юзера): «Продолжить» в городе поднимает город
                // без сцены мира — карты мира ещё нет; окнам города
                // (ратуша/коллекционер) и поручениям нужны её POI
                if (st.city && globalThis.GAME_WORLD
                    && globalThis.GAME_WORLD.ensureMap)
                    globalThis.GAME_WORLD.ensureMap(G);
                MAPROWS = st.rows || ROWS; // активная раскладка этажа
                W = MAPROWS[0].length; H = MAPROWS.length; // город шире/выше данжа
                ctx.collide.rows = MAPROWS; // коллизии героя — по карте этажа
                ctx.collide.ts = TS; // клетка этажа — 64px (тайлы данжа)
                ctx.collide.extra = null; // блок тел городов мира (W42) — только в мире
                // Вход из UI (колода/настройки/бой/драфт): ни один штатный
                // путь остывание не ставил, а позиция героя легитимна —
                // он пришёл на неё пешком. Гейты-телепорты ниже (сейв у
                // лестницы / в проходе города) для этого входа не нужны,
                // зато выходу нужно 2с «остывание» (W22): стоящий у
                // лестницы герой при возврате из колоды получал ДВА
                // телепорта — гейт вёл его к спавну, а спавн стоит в
                // пороге выхода (ровно TS от лестницы < TS*1.02) — первый
                // кадр update() выкидывал на этаж выше (баг юзера: сменил
                // героя в колоде, стоя у лестницы). Штатные входы (мир —
                // world.js, спуск — ниже, «Продолжить» — main.js) ставят
                // ladderCoolMs ДО сцен — их ветка не трогает
                if (!(st.ladderCoolMs > 0)) {
                    st.ladderCoolMs = 2000;
                } else {
                    // сейв стоя на лестнице не должен мгновенно поднимать героя
                    if (st.ladder && st.heroPos
                        && Math.hypot(st.ladder.x - st.heroPos.x, st.ladder.y - st.heroPos.y) < TS * 0.9) {
                        st.heroPos = { ...st.spawn };
                    }
                    // сейв в клетках прохода города (W52): груз не должен
                    // сразу выкидывать в мир — герой возвращается к спавну
                    if (st.city && st.exitPassage && st.heroPos) {
                        const pg = st.exitPassage;
                        const pcx = Math.floor(st.heroPos.x / TS),
                              pcy = Math.floor(st.heroPos.y / TS);
                        if (pcy === pg.y && pcx >= pg.x0 && pcx <= pg.x1)
                            st.heroPos = { ...st.spawn };
                    }
                }
                // старт без «лестницы наверх» (ленивая инициализация):
                // восстанавливается из карты этажа
                if (!st.spawn) {
                    for (let j = 0; j < H; j++) {
                        const i = MAPROWS[j].indexOf("H");
                        if (i >= 0) st.spawn = { x: i * TS + TS / 2, y: j * TS + TS / 2 };
                    }
                }
                // лестница — только у этажей данжа: у города выход —
                // проход в стене (W52), st.ladder у города нет
                if (!st.ladder && !st.city && st.spawn)
                    st.ladder = { x: st.spawn.x, y: st.spawn.y - TS };
                // W216: прибыл в пороге лестницы (спавн, «Продолжить»,
                // возврат из боя/колоды) — выход на предохранителе
                ladderHold = null;
                if (!st.city && st.ladder && st.heroPos) {
                    const d0 = Math.hypot(st.ladder.x - st.heroPos.x,
                        st.ladder.y - st.heroPos.y);
                    if (d0 < TS * 1.02) ladderHold = d0;
                }
                if (!st.city && globalThis.GAME_QUESTS) {
                    globalThis.GAME_QUESTS.noteFloor(G, st.floor); // «Дно»: галочка дна
                }
                closeModal(); // окно объекта не переживает уход из сцены
                // Глом (W34): сцена переехала — он снова за домом.
                // W238: Глом «Пути звезды» — снова на своём месте у спуска,
                // на виду (спавн ниже, когда слой готов)
                if (st.glom && st.glomHome) {
                    st.glom.state = st.city ? "hidden" : "idle";
                    st.glom.cool = false;
                    st.glom.x = st.glomHome.x;
                    st.glom.y = st.glomHome.y;
                    glomId = null; glomNode = null; glomShadow = null;
                    glomPath = null;
                }
                glomCalled = false;
                trialDeny.clear();
                layer = new PIXI.Container();
                layer.sortableChildren = true;
                // клик-зона на всю карту (ниже всех — рисуется прозрачной):
                // клик по полу = построить путь и идти
                const zone = new PIXI.Graphics();
                zone.rect(0, 0, W * TS, H * TS);
                zone.fill({ color: 0xffffff, alpha: 0.001 });
                zone.eventMode = "static";
                zone.on("pointertap", (e) => {
                    if (heroId === null) return;
                    const p = zone.toLocal(e.global); // мировые координаты (камера учтена)
                    const hx = COMPONENTS.positionX[heroId], hy = COMPONENTS.positionY[heroId];
                    const next = pathTo(Math.floor(hx / TS), Math.floor(hy / TS),
                        Math.floor(p.x / TS), Math.floor(p.y / TS));
                    if (next) { // в стену/сам в себя — не идём
                        path = next;
                        // след клика: кольцо в КОНЦЕ пути (просил юзер W22)
                        // + точки маршрута волной к нему
                        const last = next[next.length - 1];
                        globalThis.GAME_UI.pathFx(ctx, {
                            layer: pathLayer, x: last.x, y: last.y,
                            points: next.slice(0, -1),
                        });
                    }
                });
                zoneRef = zone; // тест-хук clickAt
                // наведение на врага — подсказка (имя + колода); ушли — скрыть
                zone.on("pointermove", (e) => hoverCheck(zone.toLocal(e.global)));
                zone.on("pointerout", () => hideTip());
                layer.addChild(zone);
                layer.addChild(buildMapGfx()); // подложка + пол (zIndex 0)
                addWalls(layer); // стены поверх пола, zIndex по нижней кромке
                CITY.addCityDeco({ ctx, st, MAPROWS, W, H, hsh }, layer); // деревья/горы фич города (W38)
                exitNode = st.exit ? makeExit() : null; // на дне данжа спуска нет
                if (exitNode) layer.addChild(exitNode);
                if (st.ladder && !st.city) layer.addChild(makeLadder(st));
                // W238: Глом «предбанника» «Пути звезды» стоит на виду
                if (!st.city && st.glom) spawnGlom(st.glom);
                // W299: СЕКРЕТНЫЙ герой (если весь данж уже зачищен —
                // например, вернулись с экрана награды или поднялись с
                // нижнего этажа)
                if (!st.city && globalThis.GAME_DUNGEON_GEN)
                    globalThis.GAME_DUNGEON_GEN.ensureSecret(G, st);
                tokens = [];
                for (const e of st.enemies) if (e.alive) {
                    const tok = makeToken(e);
                    layer.addChild(tok);
                    tokens.push({ enemy: e, node: tok, base: tok.y, phase: Math.random() * 6.28 });
                }
                objNodes = [];
                bldFx = []; // makeObjectNode наполнит (W231)
                for (const o of st.objects) if (!o.taken) {
                    const node = makeObjectNode(o);
                    layer.addChild(node);
                    // здания города (W34) стоят НА ЗЕМЛЕ — не качаются
                    // (юзер: «дома должны просто стоять»); качаются только
                    // иконки-объекты данжа (куча/сундук/магазин-иконка)
                    if (o.build) continue;
                    objNodes.push({ obj: o, node, base: node.y, phase: Math.random() * 6.28,
                        shadow: node.__shadow || null, sy: node.__shadow ? node.__shadow.y : 0 });
                }
                worldContainer.addChild(layer);
                // fx-слой следа клика — ПОВЕРХ всего этажа (включая стены):
                // точки маршрута должны быть видны и между стен
                pathLayer = new PIXI.Container();
                pathLayer.zIndex = 999999;
                layer.addChild(pathLayer);

                // герой — лист по стихии забега (Рост — эльф, Сила — гоблин).
                // Спрайт 96×96 (0.375 листа 256 — просил юзер), якорь (0.5,1)
                // держит НИЖНЮЮ границу спрайта на точке ног, коллизия прежняя
                // (halfW/halfH — поклеточные проходы не сужаются)
                ctx.heroSheet = ctx.heroSheets[G.elem] || ctx.heroSheets.strength;
                const sprite = new PIXI.AnimatedSprite(ctx.heroSheet.animations.walk_front, false);
                sprite.anchor.set(0.5, 1);
                sprite.scale.set(0.375);
                heroId = characters.spawn({
                    // 272 px/с — тот же темп 4.25 кл/с, что был на клетке 56
                    x: st.heroPos.x, y: st.heroPos.y, sprite, anims: ctx.heroSheet.animations,
                    speed: 272, fps: ctx.heroSheet.fps, halfW: 10, halfH: 7,
                });
                // виртуальные оси: их пишет и путь (клик-перемещение), и
                // зеркало клавиш/джойстика в update — герой всегда на них
                ECS.addComponent(world, heroId, "ctrlVI", 0);
                ECS.addComponent(world, heroId, "ctrlVJ", 0);
                heroSprite = sprite;
                // тень под героем (просил юзер): эллипс у линии ног,
                // в y-sort сразу под спрайтом; W223 — размер и место по
                // кадру листа героя (placeShadow)
                heroShadow = new PIXI.Graphics();
                placeShadow(heroShadow, sprite, st.heroPos.x, st.heroPos.y);
                layer.addChild(heroShadow);
                sprite.zIndex = st.heroPos.y; // y-sort со стенами (см. update)
                layer.addChild(sprite);
                worldContainer.visible = true;
                camera.follow({
                    get x() { return heroId !== null ? COMPONENTS.positionX[heroId] : st.heroPos.x; },
                    get y() { return heroId !== null ? COMPONENTS.positionY[heroId] : st.heroPos.y; },
                }, 8);
                camera.setBounds({ x: 0, y: 0, width: W * TS, height: H * TS });
                camera.setZoom(1.3125); // клетка на экране ~84px — как было при 56×1.5
                camera.centerOn(st.heroPos.x, st.heroPos.y);
                uiHud = buildHud();
                ctx.ui.addChild(uiHud);
                // W60 (юзер): «прожиг» экрана (transitions/burn-away)
                // запускает сам ПЕРЕХОД — спуск из открытого мира
                // (world.enterCave) и переходы между этажами по лестнице
                // (descentGo): эффект живёт на общей подложке ctx.ui и
                // переживает смену сцены. Вход сцены только ПОДНИМАЕТ его
                // над своим HUD (сцена сменилась под играющим кольцом) и
                // снимает флаг. После боя/выхода из колоды эффекта НЕТ.
                // Город входит без прожига
                {
                    const FX = globalThis.GAME_FX;
                    if (FX && FX.available && !st.city && st.descentFx) {
                        st.descentFx = false;
                        for (const h of FX.live)
                            if (h.sprite && !h.sprite.destroyed
                                && h.sprite.parent === ctx.ui
                                && h.inst.meta && h.inst.meta.name === "Burn away")
                                ctx.ui.addChild(h.sprite); // наверх, над HUD
                    }
                }
                // квест-диалоги: окно награды за выполненный квест открывается
                // именно здесь — после экрана выбора наградной карты (просил
                // юзер); также анонс нового задания поверх подземелья
                globalThis.GAME_QUESTS.onSceneEnter(ctx);
                // W60 (юзер): окно «поручение выполнено» и награда письма —
                // СРАЗУ при входе в город-адресат, а не при выходе из него
                // (прежде окно ждало возврата в открытый мир)
                trySideNote();
                // W256: этап турнира Арены сыгран — окно «Бои» с итогом
                // открывается само по возвращении в столицу
                const cupObj = globalThis.GAME_CUP.takePending();
                if (cupObj !== null && st.city && st.objects[cupObj]
                    && st.objects[cupObj].type === "arena" && !ctx.questModal)
                    openObject(st.objects[cupObj]);
            },
            exit() {
                const st = myState;
                floorLock = false;
                globalThis.GAME_QUESTS.forcedClose(ctx); // диалог не сиротеет
                globalThis.GAME_EQUIP.close(); // окно снаряжения (W253) — тоже
                // heroPos пишем только пока G.dungeon — всё ещё состояние
                // этой сцены: подъём/спуск свапнули его до переключения
                if (st && heroId !== null && G.dungeon === st) {
                    st.heroPos = { x: COMPONENTS.positionX[heroId], y: COMPONENTS.positionY[heroId] };
                }
                // забег сохраняется при каждом уходе из подземелья (бой,
                // настройки, колода, «этаж пройден») — «Продолжить» в меню
                if (st && G.saveRun) G.saveRun();
                if (heroId !== null) { characters.remove(heroId); heroId = null; }
                if (glomId !== null) { characters.remove(glomId); glomId = null; } // Глом (W34)
                glomNode = null;
                glomShadow = null;
                exitNode = null; // W238: узел уходит со слоем сцены
                heroSprite = null;
                heroShadow = null;
                path = null;
                hideTip();
                closeModal();
                if (layer) { layer.destroy({ children: true }); layer = null; }
                tokens = [];
                objNodes = [];
                bldFx = []; // W231: украшения зданий ушли со слоем сцены
                if (uiHud) { uiHud.destroy({ children: true }); uiHud = null; }
                worldContainer.visible = false;
            },
            update(ticker) {
                const st = G.dungeon;
                if (!st || heroId === null || !uiHud) return;
                const hx = COMPONENTS.positionX[heroId], hy = COMPONENTS.positionY[heroId];
                if (ctx.footstep) ctx.footstep(hx, hy); // шаги героя (W34)
                const dt = ticker.deltaMS / 1000;

                // Эскейп — дублирует кнопку «выход» открытого меню (просил
                // юзер): квест-диалог закрывается своей кнопкой, окно объекта
                // — «Уйти» (магазин/карта сокровищ) или «Взять» (сундук/
                // золото — оно там единственное)
                if (ctx.input.wasPressed("Escape")) {
                    if ((ctx.questModal || 0) > 0) {
                        // окно «поручение выполнено» (W54) — своей кнопкой
                        // (W249: в городе Escape его не закрывал, в мире —
                        // да); квест-диалог — своей; окно поручения (W45) —
                        // тоже своей («Уйти»); окно снаряжения (W253) — «Назад»
                        if (globalThis.GAME_EQUIP.close()) {
                            // закрыто — остальное не трогаем
                        } else if (globalThis.GAME_SIDEQ
                            && globalThis.GAME_SIDEQ.closeComplete()) {
                            // окно завершения закрыто — остальное не трогаем
                        } else if (!globalThis.GAME_QUESTS.tap()
                            && globalThis.GAME_SIDEQ)
                            globalThis.GAME_SIDEQ.closeReview();
                    }
                    else if (winObj) {
                        if (winRefs && winRefs.leaveBtn) winRefs.leaveBtn.emit("pointertap");
                        else if (winRefs && winRefs.takeBtn) winRefs.takeBtn.emit("pointertap");
                    }
                }

                // C — колода/коллекция (W60, юзер): как клик по карте героя
                if (ctx.input.wasPressed("KeyC") && !(ctx.questModal > 0)
                    && !floorLock) {
                    if (ctx.sfx) ctx.sfx();
                    G.uiReturn = "dungeon";
                    scenes.go("deck");
                }
                // I — снаряжение (W253): открыть/закрыть, как медальон HUD
                if (ctx.input.wasPressed("KeyI"))
                    globalThis.GAME_EQUIP.toggleKey(ctx,
                        !(ctx.questModal > 0) && !winObj && !floorLock);

                // скорость анимаций из настроек (0..10; 5 = скорость листа,
                // ниже 2 — ползунок в минимум) — живая, как в бою (просил юзер)
                COMPONENTS.animationSpeed[heroId] = (ctx.heroSheet.animationSpeed || 0.2)
                    * Math.max(0.25, ((G.settings && G.settings.animSpeed) ?? 6) / 6);
                // y-sort со стенами: низ героя (ноги) против нижней кромки
                // клеток стен — с юга герой впереди, с севера уходит за стену
                heroSprite.zIndex = hy;
                placeShadow(heroShadow, heroSprite, hx, hy); // разворот — свой ряд листа

                // ── ведение по пути (клик-перемещение) ─────────────────────
                // W60: во время «прожига» герой стоит (кольцо жнёт старый этаж)
                if (floorLock) {
                    path = null;
                    setHeroAxes(0, 0);
                } else if (path && (charInput.ix || charInput.iy)) path = null; // клавиши главнее
                if (path && !path.length) path = null;
                if (path) {
                    const dx = path[0].x - hx, dy = path[0].y - hy;
                    if (Math.hypot(dx, dy) < 5) {
                        const last = path.length === 1 ? path[0] : null;
                        path.shift();
                        if (!path.length) { // финальная клетка — встать ровно в центр
                            if (last) {
                                COMPONENTS.positionX[heroId] = last.x;
                                COMPONENTS.positionY[heroId] = last.y;
                            }
                            path = null;
                        }
                    }
                }
                if (floorLock) { // «прожиг» перехода — герой стоит
                    setHeroAxes(0, 0);
                } else if (path) {
                    const dx = path[0].x - hx, dy = path[0].y - hy;
                    const d = Math.hypot(dx, dy) || 1;
                    setHeroAxes(dx / d, dy / d);
                } else {
                    setHeroAxes(charInput.ix, charInput.iy); // зеркало обычного ввода
                }

                for (const t of tokens) {
                    t.phase += dt * 3;
                    t.node.y = t.base + Math.sin(t.phase) * 3;
                }
                // W231: живые здания города (огонь, свет, флаги, частицы)
                if (bldFx.length) globalThis.GAME_CITYFX.tick(bldFx);
                for (const t of objNodes) {
                    t.phase += dt * 3;
                    const bob = Math.sin(t.phase) * 2.5;
                    t.node.y = t.base + bob;
                    // W223: тень стоит на полу (иконка выше — тень чуть меньше)
                    if (t.shadow) {
                        t.shadow.y = t.sy - bob;
                        t.shadow.scale.set(1 + bob * 0.02);
                    }
                }
                // тултип следует за жетоном врага (камера/покачивание живые):
                // мировые → экранные → дизайн-координаты ui-слоя
                if (tip && layer) {
                    const sp = layer.toGlobal({ x: tip.enemy.x, y: tip.enemy.y });
                    const p = ctx.ui.toLocal(sp);
                    tip.win.place(p.x, p.y);
                }
                if (st.toastT > 0) {
                    st.toastT -= dt;
                    uiHud.userData.toast.text = st.toast;
                    uiHud.userData.toast.alpha = Math.min(1, st.toastT);
                } else uiHud.userData.toast.alpha = 0;
                uiHud.userData.floorT.text = st.city
                    ? GAME_LOC.t("city.name")
                    : GAME_LOC.t("dungeon.floor", { n: st.floor });
                // особенность подземелья в инфоокне сверху (W54, юзер):
                // «Ярость природы» — «Рыжий лес»; «Растущая доблесть» —
                // «Белая пуща» (W62, юзер); «Переплетение сил» — «Небесный
                // дворец» (W75, юзер); «Глубокое изучение» — «Магодром»
                // (W79, юзер); «Зараза из глубин» — «Некро-раскопки»
                // (W82, юзер); «Из портала» — «Портал в бездну» (W95, юзер)
                {
                    const cd = globalThis.GAME_DATA.CAVES[st.cave];
                    uiHud.userData.featT.text = !st.city && cd
                        ? (cd.fury ? GAME_LOC.t("dungeon.fury")
                            : cd.valor ? GAME_LOC.t("dungeon.valor")
                            : cd.weave ? GAME_LOC.t("dungeon.weave")
                            : cd.study ? GAME_LOC.t("dungeon.study")
                            : cd.plague ? GAME_LOC.t("dungeon.plague")
                            : cd.portal ? GAME_LOC.t("dungeon.portal")
                            // W238: «Путь звезды», 2-й этаж — счёт испытаний;
                            // W284: на 3-м — Зал звезды с Таннаром
                            : cd.final && st.floor === 2 ? GAME_LOC.t("dungeon.starTrials",
                                { n: starTrialsWon(st), total: starTrialsTotal(st) })
                            : cd.final && st.floor >= 3 ? GAME_LOC.t("dungeon.starBoss")
                            : "")
                        : "";
                }
                // W238: спуск «Пути звезды» запечатан — полупрозрачный
                if (exitNode && st.cave === "star")
                    exitNode.alpha = starExitSealed(st) ? 0.45 : 1;
                uiHud.userData.goldT.text = String(G.gold);
                // ресурсы стихий в HUD (W40) — числа каждый кадр
                for (const e of globalThis.GAME_SIDEQ.RES_ELEMS)
                    uiHud.userData.resT[e].text = String(G.resources[e] || 0);

                // плавное увеличение карты героя при наведении на кружок
                // в кольце панели (W120): лерп alpha/масштаба к цели
                {
                    const hud = uiHud.userData;
                    hud.heroA += (hud.heroT - hud.heroA) * 0.22;
                    if (hud.heroA < 0.004) hud.heroA = 0;
                    const he = hud.heroA * hud.heroA * (3 - 2 * hud.heroA);
                    hud.heroFull.alpha = he;
                    hud.heroFull.scale.set(0.45 + 0.55 * he);
                    hud.heroName.alpha = 1 - he; // подпись не ложится на карту
                }

                // (W46, юзер) иконки квестов в HUD — синхронизация по кадрам:
                // руна видна только с ВЗЯТЫМ квестом, кнопка поручения — в
                // своём постоянном слоте правее (как в мире)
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

                // ── триггеры: окно объекта, враги, выход ───────────────────
                if (st.win || ctx.questModal) { // квест-диалог — как окно объекта
                    // окно открыто: герой стоит на месте, боя/выхода нет
                    setHeroAxes(0, 0);
                    path = null;
                } else {
                    // окно объекта открываем только когда герой СТОИТ рядом:
                    // проход по пути через центр комнаты не должен прерываться
                    const idle = !path && !charInput.ix && !charInput.iy;
                    if (idle) for (const o of st.objects) {
                        if (o.taken) continue;
                        // W43 (юзер): у зданий с меню (ратуша/кузница/магазин)
                        // окно открывается у ЛЮБОЙ стены — дистанция до пятна
                        // здания, а не только до клетки-двери (у двери герой
                        // стоял, меню не было). Дом Глома — мимо (своя сценка),
                        // одиночные объекты (сундуки и пр.) — как раньше
                        let d;
                        const isBld = o.build && o.type !== "glomHouse";
                        if (isBld) {
                            const dx = Math.max(o.gx * TS - hx, 0,
                                hx - (o.gx + o.w) * TS);
                            const dy = Math.max(o.gy * TS - hy, 0,
                                hy - (o.gy + o.h) * TS);
                            d = Math.hypot(dx, dy);
                        } else {
                            d = Math.hypot(o.col * TS + TS / 2 - hx,
                                o.row * TS + TS / 2 - hy);
                        }
                        // W358 (юзер): задержка/дистанция до повторного входа в
                        // здание города урезана вдвое (было 1.25 клетки от
                        // края). Порог самого входа у здания чуть ниже порога
                        // снятия «остывания», чтобы окно не открывалось само
                        // при шаге вбок; у остальных объектов — как раньше.
                        const coolD = isBld ? TS * 0.625 : TS * 1.25;
                        const openD = isBld ? TS * 0.6 : TS * 0.85;
                        if (o.cool) { if (d > coolD) o.cool = false; continue; }
                        if (d < openD) { openObject(o); break; }
                    }
                }
                // W299: весть о секретном герое — один раз, когда игрок
                // возвращается на этаж, где тот появился (после зачистки).
                // W402: ждёт, пока на экране нет окон, — последним врагом
                // бывает хозяин дна, и за трофеем идут его речь, награда за
                // задание и Карта сокровищ: под ними надпись гасла
                if (st.secretNew && st.secretSpawned && !st.win
                    && !(ctx.questModal > 0)) {
                    st.secretNew = false;
                    showToast(GAME_LOC.t("dungeon.secretAppeared", {
                        name: GAME_LOC.t("enc." + st.secretSpawned + ".title"),
                    }));
                    st.toastT = 4.5; // длинный текст — дольше
                }
                // ── Глом у своего места (W34, юзер; W70 — только в
                // стартовом городе героя): квестовая сценка ──────────────
                // Герой входит в город — Глома нет, стоит дом (или ратуша,
                // если дома в плане нет). Подошёл — Глом выходит, идёт к
                // герою, начинается квестовый диалог. Разошлись —
                // «остывает» и ждёт (повторный разговор — подойти снова)
                // W150 (юзер): при открытом окне объекта города (магазин/
                // кузница/ратуша — st.win) Глом должен стоять. Раньше весь
                // блок Глома выпадал по гейту !st.win и он продолжал идти
                // с осями прошлого кадра — окно модально, а спрайт ходит
                // W238: тот же движок — у Глома «предбанника» «Пути звезды»
                // (st.glom без st.city): он не прячется за домом, а стоит
                // у спуска (state "idle" с входа) и сам идёт к герою
                if (st.glom && glomId !== null && st.win) {
                    COMPONENTS.ctrlVI[glomId] = 0;
                    COMPONENTS.ctrlVJ[glomId] = 0;
                }
                if (st.glom && !st.win
                    && globalThis.GAME_QUESTS) {
                    const gl = st.glom;
                    if (gl.state === "hidden") {
                        // якорь Глома: дом из плана, без него — ратуша
                        const anch = st.objects.find(
                                (o) => o.type === "glomHouse")
                            || st.objects.find((o) => o.type === "townHall");
                        const q = G.quests;
                        const busy = anch && q && (q.pending || q.active);
                        const hcx = (anch.gx + anch.w / 2) * TS,
                            hcy = (anch.gy + anch.h / 2) * TS;
                        if (busy && !ctx.questModal
                            && Math.hypot(hx - hcx, hy - hcy) < TS * 4) {
                            // (W85) выходит на пол: дверь дома может быть
                            // стеной — см. glomSpawnCell
                            const sc = glomSpawnCell(anch, hx, hy);
                            gl.x = sc[0] * TS + TS / 2;
                            gl.y = sc[1] * TS + TS / 2;
                            spawnGlom(gl); // вышел из-за дома
                            gl.state = "walking";
                        }
                    } else if (glomId !== null) {
                        const gx2 = COMPONENTS.positionX[glomId],
                            gy2 = COMPONENTS.positionY[glomId];
                        gl.x = gx2; gl.y = gy2;
                        glomNode.zIndex = gy2;
                        placeShadow(glomShadow, glomNode, gx2, gy2);
                        // W238: Глом «Пути звезды» сам идёт к герою ОДИН раз
                        // за вход, когда есть что сказать (награда или
                        // невыданное задание); иначе — разговор касанием
                        if (!st.city && gl.state === "idle" && !glomCalled
                            && !ctx.questModal) {
                            const q = G.quests;
                            const busy = !!(q && (q.pending
                                || (q.active && !q.announced)));
                            if (busy && Math.hypot(hx - gx2, hy - gy2) < TS * 8) {
                                glomCalled = true;
                                gl.cool = false;
                                gl.state = "walking";
                            }
                        }
                        if (gl.state === "walking") {
                            if (ctx.questModal) { // окно открыто — стоит
                                COMPONENTS.ctrlVI[glomId] = 0;
                                COMPONENTS.ctrlVJ[glomId] = 0;
                            } else {
                                const dHero = Math.hypot(hx - gx2, hy - gy2);
                                if (dHero < TS * 0.95) {
                                    // дошёл — начинает разговор
                                    gl.state = "talking";
                                    COMPONENTS.ctrlVI[glomId] = 0;
                                    COMPONENTS.ctrlVJ[glomId] = 0;
                                    globalThis.GAME_QUESTS.talkTo(ctx);
                                } else if (dHero > TS * 10) {
                                    // герой убежал — поводок; гасим оси:
                                    // раньше они оставались прежними и Глом
                                    // уходил дальше «своим ходом»
                                    COMPONENTS.ctrlVI[glomId] = 0;
                                    COMPONENTS.ctrlVJ[glomId] = 0;
                                    gl.state = "idle";
                                } else {
                                    // путь к герою по клеткам (пересчёт
                                    // 0.4с), ось на очередную клетку —
                                    // как у отрядов мира
                                    glomPathT -= dt * 1000;
                                    if (!glomPath || !glomPath.length
                                        || glomPathT <= 0) {
                                        glomPathT = 400;
                                        glomPath = bfsPath(
                                            Math.floor(gx2 / TS), Math.floor(gy2 / TS),
                                            Math.floor(hx / TS), Math.floor(hy / TS));
                                    }
                                    let vx = 0, vy = 0;
                                    if (glomPath && glomPath.length) {
                                        const t0 = glomPath[0];
                                        if (Math.hypot(t0.x - gx2, t0.y - gy2) < 5)
                                            glomPath.shift();
                                        const t1 = glomPath[0];
                                        if (t1) {
                                            const dx = t1.x - gx2, dy = t1.y - gy2;
                                            const dd = Math.hypot(dx, dy) || 1;
                                            vx = dx / dd; vy = dy / dd;
                                        }
                                    }
                                    COMPONENTS.ctrlVI[glomId] = vx;
                                    COMPONENTS.ctrlVJ[glomId] = vy;
                                }
                            }
                        }
                        if (gl.state !== "walking") {
                            // диалог закрыт — Глом «остывает», как объекты
                            if (!ctx.questModal && gl.state === "talking") {
                                gl.state = "idle";
                                gl.cool = true;
                            }
                            const d = Math.hypot(hx - gl.x, hy - gl.y);
                            const idleG = !path && !charInput.ix && !charInput.iy;
                            if (gl.cool) {
                                if (d > TS * 1.25) gl.cool = false;
                            } else if (idleG && d < TS * 0.85) {
                                gl.cool = true;
                                globalThis.GAME_QUESTS.talkTo(ctx);
                            }
                        }
                    }
                }
                // ненападение (peaceMs, W89) гасит ТОЛЬКО начало боя по
                // касанию: герой может ходить и отойти от врага
                if (!st.win && !ctx.questModal && !st.city
                    && !(st.peaceMs > 0)) for (const t of tokens) {
                    if (!t.enemy.alive) continue;
                    const dEn = Math.hypot(t.enemy.x - hx, t.enemy.y - hy);
                    // W238: Учитель уже отказал «не простому» герою — молчит,
                    // пока герой не отойдёт (как остывание объектов)
                    if (trialDeny.has(t.enemy)) {
                        if (dEn > TS * 1.25) trialDeny.delete(t.enemy);
                        continue;
                    }
                    if (dEn < TS * 0.85) {
                        // мгновенный стоп у энкаунтера (просил юзер): гасим
                        // оси и путь, точка касания — позиция возврата из боя
                        setHeroAxes(0, 0);
                        path = null;
                        st.heroPos = { x: hx, y: hy };
                        // W238 (спека юзера): испытание «Пути звезды»
                        // начинается ТОЛЬКО с «простым» героем без
                        // способностей (heroesData simple: Простые гоблин,
                        // эльф, маг, скелет, рыцарь, гном) — иначе отказ
                        if (t.enemy.trial) {
                            const hd = globalThis.GAME_DATA.HEROES[G.heroId];
                            if (!(hd && hd.simple)) {
                                trialDeny.add(t.enemy);
                                showToast(GAME_LOC.t("dungeon.trialSimple"));
                                st.toastT = 3.5; // длинный текст — дольше
                                if (ctx.sfx) ctx.sfx();
                                continue;
                            }
                        }
                        // бой с колодой меньше минимума ДАНЖА запрещён
                        // (просил юзер; W86: с cave — у мультицветных
                        // своя лестница 24/+2): запираем в редакторе
                        // колоды — замок не выпустит, пока минимум не
                        // собран. Раньше cave терялся — внутри
                        // мультицветных данжей минимум был как у обычных
                        const need = globalThis.GAME_DATA.caveDeckFor(
                            G.run && G.run.cave,
                            G.run && G.run.floor ? G.run.floor : 1);
                        if (G.deck.length < need) {
                            showToast(GAME_LOC.t("dungeon.deckLow", { min: need }));
                            G.uiReturn = "dungeon";
                            scenes.go("deck");
                            return;
                        }
                        G.worldFrom = false; // бой из подземелья — трофей вернёт сюда
                        G.activeEnemy = t.enemy;
                        if (ctx.sfx) ctx.sfx("rocket"); // начало боя (W34)
                        // W150 (юзер): фон экрана награды — затенённый кадр
                        // игры на момент старта боя, а не спрайт из меню
                        if (G.__rewardShot) G.__rewardShot.destroy(true);
                        G.__rewardShot = globalThis.GAME_UI.sceneShot(ctx);
                        scenes.go("arena");
                        return;
                    }
                }
                // ── выход: город — проход в стене; данж — лестница у старта ──
                // Город (W52, юзер): выход из города — ЗАХОД в клетки
                // прохода в нижней стене; радиуса нет — сквозные маршруты
                // мимо прохода город не покидают. Данж: лестница наверх
                // (на 1-м этаже — в открытый мир), порог шире полклетки
                // (просил юзер W22): герой, вставший кликом в СОСЕДНЮЮ с
                // иконкой клетку, тоже выходит. Первые 2с после входа
                // выход «остывает» — герой прибывает к нему вплотную, без
                // паузы выход срабатывал от первого же клика (просил юзер).
                // Остывание — убывающий счётчик МС (тик ниже), а НЕ
                // performance.now(): метка, сохранённая в сейв, после
                // «Продолжить» в новой сессии блокировала выход до конца
                // сессии (баг W22)
                if (st.ladderCoolMs > 0) st.ladderCoolMs -= dt * 1000;
                // ненападение врагов после поражения (W89, юзер): 2с после
                // возврата из боя (прямой реванш или добор потерянной карты
                // из коллекции) — герой успевает отойти от отступа и от
                // соседей врага. Счётчик тикает только в этой сцене —
                // в редакторе колоды он заморожен, 2с начинаются при
                // возврате в подземелье
                if (st.peaceMs > 0) st.peaceMs -= dt * 1000;
                trySideNote(); // W249: отложенное окно поручения (город)
                const psg = st.city ? st.exitPassage : null;
                const ladD = !psg && st.ladder
                    ? Math.hypot(st.ladder.x - hx, st.ladder.y - hy) : Infinity;
                // W216: предохранитель снимается шагом к лестнице или
                // уходом из порога (см. ladderHold)
                if (ladderHold !== null
                    && (ladD > TS * 1.25 || ladD < ladderHold - TS * 0.25))
                    ladderHold = null;
                const hitExit = psg
                    ? Math.floor(hy / TS) === psg.y
                        && Math.floor(hx / TS) >= psg.x0
                        && Math.floor(hx / TS) <= psg.x1
                    : ladderHold === null && ladD < TS * 1.02;
                if (!st.win && !ctx.questModal && !floorLock && hitExit
                    && !(st.ladderCoolMs > 0)) {
                    const from = st.floor;
                    st.heroPos = { x: hx, y: hy };
                    if (st.city) {
                        // выход из города (W30): состояние — в G.cityStates
                        // (НЕ в архив «данж:этаж»), герой — к дверям ТОГО
                        // города, в который вошли (W31: объект с
                        // координатами). Ключ «стихия|роль:gx:gy» (W70/W424)
                        G.cityStates[globalThis.GAME_CITY.cityKey(st.elem,
                            st.isCapital, st.homeCity,
                            st.exitTown.gx, st.exitTown.gy)] = st;
                        G.dungeon = null;
                        // cityOut ставится при входе в город (world.js);
                        // нет его — выход к дверям города, в котором герой
                        if (!G.cityOut)
                            G.cityOut = { elem: st.elem,
                                gx: st.exitTown.gx, gy: st.exitTown.gy };
                        if (G.saveRun) G.saveRun();
                        scenes.go("world");
                        return;
                    }
                    G.dungeonStates[stKey(st.cave, from)] = st; // этаж — в архив как оставили
                    if (from <= 1) {
                        G.dungeon = null;
                        G.world.heroPos = null;
                        G.world.out = true; // из пещеры — к самому входу
                        G.world.outCave = st.cave || "gob"; // к входу ЭТОГО данжа
                        // W60 (юзер): выход из ПОДЗЕМЛЬЯ — герой встаёт у
                        // входа этого данжа; stale-выход из города его не
                        // перебивает (баг «вышел из „Рыжего леса“ — попал
                        // в другой части мира у города»)
                        G.cityOut = null;
                        scenes.go("world");
                    } else {
                        G.run.floor = from - 1;
                        (G.run.floors || (G.run.floors = {}))[st.cave] = from - 1;
                        const prev = stateFor(G.dungeonStates, st.cave, from - 1);
                        prev.heroPos = { x: prev.exit.x, y: prev.exit.y }; // у спуска
                        prev.exitCool = true; // не провалиться сразу обратно
                        prev.descentFx = true; // вход нового этажа поднимет эффект
                        G.dungeon = prev;
                        descentGo(); // W60: 2-фазный «прожиг» подъёма
                    }
                    return;
                }
                // «остывание» спуска после подъёма: считаем ДО проверки
                // близости — герой уже ушёл, ветка касания не выполняется
                if (!floorLock && st.exit && st.exitCool
                    && Math.hypot(st.exit.x - hx, st.exit.y - hy) > TS * 1.25) {
                    st.exitCool = false;
                }
                if (!st.win && !ctx.questModal && !floorLock && st.exit
                    && Math.hypot(st.exit.x - hx, st.exit.y - hy) < TS * 0.85) {
                    if (st.exitCool) {
                        // поднялись и стоим на спуске: уйдём на клетку-другую —
                        // выход «остынет» и снова заработает
                    }
                    // W238: «Путь звезды» — спуск 1-го открывает квест Глома,
                    // 2-го — шесть побед в испытаниях (W284: дальше 3-й этаж,
                    // Зал звезды с Таннаром)
                    else if (st.cave === "star" && starExitDeny(st)) {
                        showToast(starExitDeny(st));
                    }
                    else if (!st.bossDead && caveOf(st.cave).boss) showToast(GAME_LOC.t("dungeon.exitSealed"));
                    // дно подземелья: глубже его капа спуска нет (просил юзер)
                    else if (st.floor >= caveOf(st.cave).maxFloor) {
                        showToast(GAME_LOC.t("dungeon.exitBottom"));
                    }
                    // спуск требует растущую колоду: с этажа N — 16+N карт
                    // (спуск на 2-й — 17, …) до капа 60 (просил юзер)
                    else if (G.deck.length < deckNeed(st.cave, st.floor)) {
                        showToast(GAME_LOC.t("dungeon.exitDeck", { n: deckNeed(st.cave, st.floor) }));
                    } else {
                        st.heroPos = { x: hx, y: hy };
                        G.dungeonStates[stKey(st.cave, st.floor)] = st;
                        G.run.floor = st.floor + 1;
                        (G.run.floors || (G.run.floors = {}))[st.cave] = st.floor + 1;
                        // посещённый этаж восстанавливается из архива, новый
                        // генерируется; герой прибывает к старту (у лестницы)
                        const next = stateFor(G.dungeonStates, st.cave, G.run.floor);
                        next.heroPos = { ...next.spawn };
                        next.exitCool = false;
                        // лестница прибывшего этажа 2с «остывает»: герой
                        // стоит от неё в СОСЕДНЕЙ клетке, а порог выхода
                        // теперь шире клетки (W22) — без остывания его
                        // мгновенно выкидывало на предыдущий этаж
                        // W60: 4с = 2с остывания + «прожиг» перехода (~1.3с),
                        // чтобы лестница не сработала сразу после кольца
                        next.ladderCoolMs = 4000;
                        G.dungeon = next;
                        next.descentFx = true; // вход нового этажа поднимет эффект
                        // сразу на следующий этаж, без меню «этаж пройден»
                        // (просил юзер); W60: 2-фазный «прожиг» спуска —
                        // floorSwap по таймеру, после сужения кольца
                        descentGo();
                        return;
                    }
                }
            },
            blocked,
            heroId: () => heroId,
            // клик-перемещение: состояние пути и перевод мировых координат
            // в экранные (тесты кликают по полу через реальные события мыши);
            // layer стоит в (0,0) мира — его трансформ и есть мировая матрица
            path: () => path,
            // «прожиг» перехода этажа (descentGo) — тест-хук диагностики
            floorLock: () => floorLock,
            // тест-хук: эмуляция клика по местности (обработчик зоны)
            clickAt: (x, y) => zoneRef && zoneRef.emit("pointertap",
                { global: layer ? layer.toGlobal({ x, y }) : { x, y } }),
            worldToScreen: (x, y) => (layer ? layer.toGlobal({ x, y }) : null),
            // W233 (тесты): иконка Лучевого компаса в HUD подземелья
            compassIcon: () => (uiHud && uiHud.userData.qComp
                ? { node: uiHud.userData.qComp, visible: uiHud.userData.qComp.visible,
                    n: uiHud.userData.compN.text } : null),
            // тултип врага: тест-хук «наведение в мировых координатах» + состояние
            hoverAt(x, y) {
                hoverCheck({ x, y });
                return tip ? { enc: tip.enemy.enc, boss: !!tip.enemy.boss } : null;
            },
            tipState: () => (tip ? {
                enc: tip.enemy.enc, boss: !!tip.enemy.boss,
                title: GAME_LOC.t("enc." + tip.enemy.enc + ".title"),
                rows: tip.win.rows.length, // строк таблички колоды (W141)
                w: tip.win.w, h: tip.win.h,
                hero: tip.win.hero,       // карта героя в окне
                rowIds: tip.win.rows.map((r) => r.id),
            } : null),
            tipZoomShow: (i) => {
                if (tip && tip.win.rows[i]) tip.win.rows[i].node.emit("pointerover");
                return !!(tip && tip.win.rows[i]);
            },
            tipZoomHide: () => { if (tip) tip.win.zoomer.hide(); return true; },
            tipZoomState: () => (tip ? tip.win.zoomer.state() : null),
            tipHide: () => hideTip(),
            // подписи над жетонами врагов (как squadsList мира): текст,
            // позиция в жетоне, размер/цвет, принадлежность y-sort слою
            enemyLabels: () => tokens.map((t) => {
                const lb = t.node.enemyLabel || null;
                return {
                    enc: t.enemy.enc, boss: !!t.enemy.boss,
                    trial: !!t.enemy.trial, secret: !!t.enemy.secret,
                    text: lb ? lb.text : null,
                    x: lb ? lb.x : null, y: lb ? lb.y : null,
                    zIndex: t.node.zIndex,
                    fontSize: lb ? lb.style.fontSize : null,
                    fill: lb ? lb.style.fill : null,
                    onLayer: !!lb && lb.parent === t.node
                        && t.node.parent === layer,
                };
            }),
            // ── объекты комнат (тесты): состояние, активное окно, действия ─
            objects: () => (G.dungeon && G.dungeon.objects
                ? G.dungeon.objects.map((o) => ({
                    type: o.type, col: o.col, row: o.row, taken: !!o.taken,
                    amount: o.amount || null, card: o.card || null,
                    stock: o.stock ? [...o.stock] : null,
                    sold: o.sold ? [...o.sold] : null,
                })) : []),
            objWin: () => {
                if (!winObj || !G.dungeon || !G.dungeon.win) return null;
                const { CARDS, SHOP_BUY, SHOP_SELL } = globalThis.GAME_DATA;
                if (winObj.type === "shop") return {
                    kind: "shop", gold: G.gold,
                    items: winObj.stock.map((id, i) => ({
                        id, price: SHOP_BUY[CARDS[id].rarity],
                        sold: !!(winObj.sold && winObj.sold[i]),
                    })),
                    sell: (sellRows || []).map((r) => ({
                        id: r.id, price: SHOP_SELL[CARDS[r.id].rarity], canSell: r.canSell,
                        free: (G.collection[r.id] || 0) - countInDeck(r.id),
                    })),
                };
                if (winObj.type === "map") return { kind: "map" };
                return winObj.type === "gold"
                    ? { kind: "gold", amount: winObj.amount }
                    : { kind: "chest", card: winObj.card };
            },
            objTake: () => { if (winRefs && winRefs.takeBtn) winRefs.takeBtn.emit("pointertap"); },
            // карта сокровищ: кнопка «Начать драфт» (тесты полного потока)
            objStart: () => { if (winRefs && winRefs.startBtn) winRefs.startBtn.emit("pointertap"); },
            objClose: () => { if (winRefs && winRefs.leaveBtn) winRefs.leaveBtn.emit("pointertap"); },
            shopBuy: (i) => shopBuy(i),
            shopSell: (id) => shopSell(id),
            shopCardNode: (i) => (winRefs && winRefs.goodsNodes ? winRefs.goodsNodes[i] || null : null),
            shopZoomState: () => (shopZoomHook ? shopZoomHook() : null),
            shopSellNode: (id) => {
                const r = (sellRows || []).find((x) => x.id === id);
                return r ? r.node : null;
            },
            hudGold: () => (uiHud && uiHud.userData.goldT ? uiHud.userData.goldT.text : null),
            // формула минимума колоды для спуска (тесты + единый источник)
            deckNeed: (c, f) => deckNeed(c, f),
            // лестница наверх у старта этажа и предел глубины данжа (тесты)
            ladderAt: () => (G.dungeon && G.dungeon.ladder ? { ...G.dungeon.ladder } : null),
            // W216 (пробы): предохранитель лестницы — расстояние прибытия
            // в пороге выхода или null (выход взведён)
            ladderHold: () => ladderHold,
            maxFloor: (cave) => caveOf(cave || (G.dungeon && G.dungeon.cave) || "gob").maxFloor,
            // город (тесты W34): районы, здания (пятна и двери), Глом
            cityInfo: () => {
                const st = G.dungeon;
                if (!st || !st.city) return null;
                return {
                    isCapital: !!st.isCapital, homeCity: !!st.homeCity,
                    districts: st.districts,
                    w: st.rows[0].length, h: st.rows.length,
                    buildings: st.objects.filter((o) => o.build).map((o) => ({
                        type: o.type, gx: o.gx, gy: o.gy, w: o.w, h: o.h,
                        door: [o.col, o.row], build: o.build,
                    })),
                    glom: st.glom ? { ...st.glom } : null,
                };
            },
            // W231 (пробы): записи живых зданий города (GAME_CITYFX.decorate)
            bldFx: () => bldFx,
            // W238 (пробы): «Путь звезды» — этаж, испытания, печать спуска,
            // Глом «предбанника» и узлы (жетоны/спуск) на сцене
            starInfo: () => {
                const st = G.dungeon;
                if (!st || st.cave !== "star") return null;
                return {
                    floor: st.floor,
                    trials: st.enemies.filter((e) => e.trial).map((e) => ({
                        enc: e.enc, elem: e.elem, alive: !!e.alive,
                        col: Math.floor(e.x / TS), row: Math.floor(e.y / TS),
                        deck: e.deck.length, deny: trialDeny.has(e) })),
                    won: starTrialsWon(st), total: starTrialsTotal(st),
                    sealed: starExitSealed(st), deny: starExitDeny(st),
                    exit: st.exit ? { ...st.exit } : null,
                    spawn: st.spawn ? { ...st.spawn } : null,
                    exitAlpha: exitNode ? exitNode.alpha : null,
                    glom: st.glom ? { x: st.glom.x, y: st.glom.y,
                        state: st.glom.state, spawned: glomId !== null } : null,
                    glomCalled,
                    tokens: tokens.length, objects: st.objects.length,
                    feat: uiHud ? uiHud.userData.featT.text : null,
                    toast: st.toastT > 0 ? st.toast : null,
                };
            },
            // кузница/ратуша (тесты W40): окно открыто?, тапы кнопок
            cityObjWin: () => ({ open: !!winNode, type: winObj && winObj.type }),
            forgeTap: (w) => { if (winRefs && winRefs.forge) winRefs.forge.tap(w); },
            forgeState: () => (winRefs && winRefs.forge
                ? winRefs.forge.state() : null),
            // W250: окно добычи бустера — узлы панели/шапки/карт и зум (пробы)
            forgeLoot: () => (winRefs && winRefs.loot) || null,
            questWinState: () => (winRefs && winRefs.quest
                ? winRefs.quest.state() : null),
            questAccept: () => { if (winRefs && winRefs.quest) winRefs.quest.accept(); },
            // W66: отдать карту коллекционеру (кнопка окна)
            questGive: () => {
                if (winRefs && winRefs.quest && winRefs.quest.give)
                    winRefs.quest.give();
            },
            // W66: карта-заказ коллекционера — показана? состояние зума
            questCardState: () => (winRefs && winRefs.quest
                ? { card: !!winRefs.quest.state().card,
                    zoom: winRefs.quest.zoom ? winRefs.quest.zoom() : null }
                : null),
            questCardHover: (on) => {
                if (winRefs && winRefs.quest && winRefs.quest.cardHover)
                    winRefs.quest.cardHover(on);
            },
            winDismiss: () => { if (winObj) { winObj.cool = true; closeModal(); } },
        };
    }

    globalThis.GAME_DUNGEON = {
        createDungeonScene, newDungeonState, stateFor, deckNeed,
        retreatCell, genObjects, MAX_FLOOR,
        get ROWS() { return MAPROWS; }, // активная раскладка этажа
    };
})();
