// БУТ «Развернутый Мир»: настройки → заставка (W202: ролик играет поверх
// бута) → движок → шрифт → ассеты → мета → сцены → меню (после заставки).
// Базовое разрешение UI — 1920×1080, все координаты
// интерфейса заданы прямо в нём; вписывается в окно (letterbox).
// Коллекция/колода/настройки живут в localStorage (meta.js) и переживают
// забеги; язык применяется через loc.js при старте и смене в настройках.
(async function () {
    const boot = document.getElementById("boot");
    const say = (m) => { boot.textContent = m; };
    const frame = () => new Promise((r) => requestAnimationFrame(r));

    if (location.protocol === "file:") {
        say("Игра грузит ассеты fetch-ем — по file:// не работает.\n" +
            "Запустите:  python dev_server.py 8147\n" +
            "и откройте  http://127.0.0.1:8147/index.html");
        return;
    }
    window.addEventListener("error", (e) => { window.__gameError = String(e.message); });
    window.addEventListener("unhandledrejection", (e) => { window.__gameError = String(e.reason); });

    let intro = null;
    try {
        // ── Настройки — до всего: язык и громкость нужны заставке ─────────
        const settings = GAME_META.loadSettings();
        GAME_LOC.setLang(settings.lang);
        // ── Заставка (W202, юзер): ролик качается и играет поверх бута,
        // ассеты грузятся под ним; меню — когда ролик доиграл или пропущен
        // (конец бута). Устройство и грабли — introVideo.js
        intro = globalThis.GAME_INTRO_VIDEO.start({
            volume: Math.max(settings.sound, settings.music) / 12,
        });

        say("ядро движка…");
        await frame();
        const engine = await init();
        const { app, world, ECS, COMPONENTS, DATA, worldContainer, addSystem } = engine;

        // ── Игровой шрифт ──────────────────────────────────────────────────
        say("шрифт…");
        const font = new FontFace("Kereru", "url(./font/Kereru.otf)");
        await font.load();
        document.fonts.add(font);

        // ── Ассеты: UI-кит + рыцарь-заглушка ───────────────────────────────
        const assets = createAssets();
        const UI_FILES = [
            "arc_rune", "bg_corridor_1", "bg_corridor_2", "board", "button_1", "button_attack",
            "button_end", "button_menu", "card_back_min", "card_back_screen",
            "card_back_small", "icon_bag", "icon_boss", "icon_down", "icon_enemy",
            "icon_day", "icon_gold", "icon_map", "icon_rune", "icon_setting",
            "icon_shop",
            "panel_1", "panel_2", "panel_allert", "panel_buff", "panel_buff_circle",
            "panel_down", "panel_label", "panel_minimap", "panel_skill", "panel_top",
            "portrate_hero", "sign_mana", "sign_shield", "start_back",
            "start_cards",
            "UI_cards_hand", "UI_energy",
            // подложки чисел на жетонах поля боя (просил юзер)
            "attack", "heals",
            // панель настроек — спрайты юзера (макет for_work/arts/example.png)
            "settings/panel1", "settings/panel2", "settings/panel3", "settings/panel4",
            "settings/panel5", "settings/point", "settings/abutton", "settings/obutton",
            "settings/panel6", "settings/panel7", "settings/panel8",
            "settings/abutton2", "settings/obutton2",
            // панель героя/ресурсов мира и подземелий (арт юзера, W120)
            "settings/panel9",
            // W233: Лучевой компас — иконка HUD (72) и крупная для трофея
            "icon_compass", "compass_big",
        ];
        say("арт интерфейса…");
        await frame();
        const uiTextures = {};
        for (const name of UI_FILES) {
            uiTextures[`${name}.png`] = await assets.loadTexture(`./images/ui/${name}.png`);
        }
        // W248: UI-спрайты вместо программной графики (Flow, for_work/uisp):
        // стрелки заданий и луча компаса, кольцо клика, лестница и кольцо-
        // медальон жетонов подземелья, пипс скорости, чекбокс, ✕ удаления слота,
        // бейдж числа, чипы фильтров, полоса прокрутки, шкала хода (9-slice
        // в ×2); значки статусов поля боя — ui/status/<ключ>
        const UI_W248 = ["arrow_quest", "arrow_hunt", "arrow_letter", "arrow_star",
            "move_ring", "ladder", "token_ring", "pip_speed", "check_box", "check_mark",
            "btn_close", "badge_count", "chip", "chip_on", "scroll_track", "scroll_thumb",
            "slider_track", "slider_fill",
            ...["frozen", "spores", "protect", "venom", "poison", "entangle", "ward",
                "staff", "berserk", "confuse", "summon", "necro", "exhume", "return",
                "delay", "dome", "repair", "swap", "ench", "rot", "aura", "trap_p",
                "trap_e", "scorch",
                // W348 (for_work/w348): эффекты, жившие на чужом значке или без него
                "counter", "insight", "wrath", "airshield", "labrys", "tar", "bubble",
                "shot", "spikes", "crush", "grow", "gen", "vamp", "flame", "recoil",
                "guard", "mech"].map((k) => `status/${k}`)];
        await Promise.all(UI_W248.map(async (name) => {
            uiTextures[`${name}.png`] = await assets.loadTexture(`./images/ui/${name}.png`);
        }));
        // W253: снаряжение и кукла героя (Flow, for_work/eqp): фон окна,
        // рамки ячеек куклы и сумки, медальон кнопки HUD, силуэты пустых
        // ячеек; иконки вещей — images/items/<icon>.png (ключ items/<icon>.png)
        const EQ = globalThis.GAME_EQUIP;
        await Promise.all([
            ...["window", "slot", "cell", "btn", ...EQ.SLOTS.map((k) => "g_" + k)]
                .map(async (n) => {
                    uiTextures[`equip/${n}.png`] = await assets.loadTexture(`./images/ui/equip/${n}.png`);
                }),
            ...Object.values(EQ.ITEMS).map(async (it) => {
                uiTextures[`items/${it.icon}.png`] = await assets.loadTexture(`./images/items/${it.icon}.png`);
            }),
            // W254: фон окна «Алхимия» (Дом алхимика, alchemy.js; Flow — for_work/alch)
            (async () => {
                uiTextures["alchemy/window.png"] = await assets.loadTexture("./images/ui/alchemy/window.png");
            })(),
            // W264: окно «Тайник древних» — фон, ячейка-рамка под карту,
            // печать (cache.js; Flow — for_work/cache)
            ...["window", "slot", "seal"].map(async (n) => {
                uiTextures[`cache/${n}.png`] = await assets.loadTexture(`./images/ui/cache/${n}.png`);
            }),
            // W436: Мастерская зачарователя (enchant.js) — фон, магический
            // круг, стрелка; портал путешественника (portal.js) — фон,
            // воронка, кольцо столицы (Flow — for_work/ench)
            ...["window", "circle", "arrow", "portal", "vortex", "ring"].map(async (n) => {
                uiTextures[`enchant/${n}.png`] = await assets.loadTexture(`./images/ui/enchant/${n}.png`);
            }),
        ]);
        // W396: картина поражения — Шестиглавый сжёг все города (sixHead.js)
        uiTextures["six_lose.jpg"] = await assets.loadTexture("./images/ui/six_lose.jpg");
        // фоны арен с нарисованной сеткой поля
        uiTextures["scenes/1.png"] = await assets.loadTexture("./images/scenes/1.png");
        uiTextures["scenes/2.png"] = await assets.loadTexture("./images/scenes/2.png");
        // подводная арена «Подземных ключей» (стихия Мудрость)
        uiTextures["scenes/3.png"] = await assets.loadTexture("./images/scenes/3.png");
        // арена «Земель мёртвых» (стихия Тлен)
        uiTextures["scenes/4.png"] = await assets.loadTexture("./images/scenes/4.png");
        // арена «Залов Чести» (стихия Честь, просил юзер)
        uiTextures["scenes/5.png"] = await assets.loadTexture("./images/scenes/5.png");
        // арена «Логова Времени» (стихия Время, просил юзер)
        uiTextures["scenes/6.png"] = await assets.loadTexture("./images/scenes/6.png");
        // задники ДВУХЦВЕТНЫХ подземелий (арт юзера, W75): «Рыжий лес»
        // (Сила+Рост) — 7, «Небесный дворец» (Честь+Мудрость) — 8,
        // «Белая пуща» (Рост+Честь) — 9, W79 (юзер): «Магодром»
        // (Мудрость+Время) — 10, W82 (юзер): «Некро-раскопки»
        // (Время+Тлен) — 11
        uiTextures["scenes/7.png"] = await assets.loadTexture("./images/scenes/7.png");
        uiTextures["scenes/8.png"] = await assets.loadTexture("./images/scenes/8.png");
        uiTextures["scenes/9.png"] = await assets.loadTexture("./images/scenes/9.png");
        uiTextures["scenes/10.png"] = await assets.loadTexture("./images/scenes/10.png");
        uiTextures["scenes/11.png"] = await assets.loadTexture("./images/scenes/11.png");
        // W95 (юзер): «Портал в бездну» (Тлен+Сила) — 12
        uiTextures["scenes/12.png"] = await assets.loadTexture("./images/scenes/12.png");
        // эффект поля «Стена костров» и рубашки колод по стихиям
        // (гоблины/природа/мудрость/тлен/честь)
        uiTextures["effects/fire.png"] = await assets.loadTexture("./images/effects/fire.png");
        uiTextures["card_goblin_back.png"] = await assets.loadTexture("./images/ui/card_goblin_back.png");
        uiTextures["card_nature_back.png"] = await assets.loadTexture("./images/ui/card_nature_back.png");
        uiTextures["card_wisdom_back.png"] = await assets.loadTexture("./images/ui/card_wisdom_back.png");
        uiTextures["card_decay_back.png"] = await assets.loadTexture("./images/ui/card_decay_back.png");
        uiTextures["card_honor_back.png"] = await assets.loadTexture("./images/ui/card_honor_back.png");
        // рубашка стихии Время (Тордин, просил юзер)
        uiTextures["card_time_back.png"] = await assets.loadTexture("./images/ui/card_time_back.png");
        // рубашка мультицветных колод и карт «Рыжего леса» (W54, юзер)
        uiTextures["card_multi_back.png"] = await assets.loadTexture("./images/ui/card_multi_back.png");
        // тайлы подземелий юзера: images/dungeon_tiles/<данж>/<…>.png —
        // полы 64×64 (floor/0-9) и стены walls/* по маске соседей.
        // Свой набор на каждый данж: goblins_lair (Сила), growth_lair (Рост),
        // water_lair (Мудрость), necro_lair (Тлен), honor_lair (Честь),
        // time_lair (Время)
        say("тайлы подземелья…");
        await frame();
        const TILE_FILES = ["floor/0", "floor/1", "floor/2", "floor/3",
            "floor/4", "floor/5", "floor/6", "floor/7", "floor/8",
            "floor/9", "walls/wall_h1", "walls/wall_h1_td",
            "walls/wall_h1_tu", "walls/wall_v1", "walls/wall_v1_tl",
            "walls/wall_v1_tr", "walls/wall_cross", "walls/wall_cor1",
            "walls/wall_cor2", "walls/wall_cor3", "walls/wall_cor4",
            "walls/wall_end1", "walls/wall_end2", "walls/wall_end3",
            "walls/wall_end4"];
        for (const lair of ["goblins_lair", "growth_lair", "water_lair",
                            "necro_lair", "honor_lair", "time_lair",
                            "str_gro", "gro_hon",
                            "hon_wis", "wis_tim",
                            "tim_nec", "nec_str",
                            "final_lair"]) { // W54/W61/W75/W79/W82/W95/W238: тайлы юзера
            for (const f of TILE_FILES) {
                uiTextures[`dungeon_tiles/${lair}/${f}.png`] =
                    await assets.loadTexture(`./images/dungeon_tiles/${lair}/${f}.png`);
            }
        }
        // Листы местности глобальной карты (просил юзер, волна тайлов
        // мира): images/tiles/*.png — dual-grid 4×4 по 32px, нарезка и
        // конвенция углов — из движкового dualgrid.js (TILE_CORNERS).
        // Пары: grass_dirt, grass_water, снег/песок/тлен/магия поверх
        // земли и (W50, юзер) совмещения местности с водой — берега рек
        // без травяных колец; wood — прозрачный оверлей лесных массивов
        // (renderForest); dirt/grass/snow/sand/waste/magic/water — НЕ
        // dual-grid: тайлсеты ВАРИАНТОВ сплошной заливки 4×4 (16
        // вариантов по 32px, просил юзер волны 13–14) — нарезка та же
        say("тайлы мира…");
        await frame();
        const dual = globalThis.createDualGrid();
        const worldSheets = {};
        for (const name of ["grass_dirt", "grass_water", "sand_dirt",
                            "snow_dirt", "waste_dirt", "magic_dirt", "wood",
                            "swamp", "dirt", "grass", "snow", "sand",
                            "waste", "magic", "water", "dirt_water",
                            "snow_water", "sand_water", "magic_water"]) {
            worldSheets[name] = dual.sliceTileset(
                await assets.loadTexture(`./images/tiles/${name}.png`));
        }
        // дороги: roads.png юзера — 11 видов сеткой 4×3 по 32px (12-й
        // слот пуст), прозрачные тайлы с поворотами и перекрёстками
        const roadsSrc = await assets.loadTexture("./images/tiles/roads.png");
        const roadsTex = [];
        for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++)
            roadsTex.push(new PIXI.Texture({
                source: roadsSrc.source,
                frame: new PIXI.Rectangle(c * 32, r * 32, 32, 32),
            }));
        // мосты: moats.png юзера (W51) — 11 видов сеткой 4×3 по 32px
        // (12-й слот пуст), раскладка и ориентация как у дорог roads.png
        const moatsSrc = await assets.loadTexture("./images/tiles/moats.png");
        const moatsTex = [];
        for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++)
            moatsTex.push(new PIXI.Texture({
                source: moatsSrc.source,
                frame: new PIXI.Rectangle(c * 32, r * 32, 32, 32),
            }));
        // мосты городов: moats_64.png юзера — те же 11 видов, но по 64px
        // (клетка города 64px → рисование 1:1; 32px лист в городе
        // растягивался вдвое и мылился)
        const moatsCitySrc = await assets.loadTexture(
            "./images/tiles/moats_64.png");
        const moatsCityTex = [];
        for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++)
            moatsCityTex.push(new PIXI.Texture({
                source: moatsCitySrc.source,
                frame: new PIXI.Rectangle(c * 64, r * 64, 64, 64),
            }));
        // W257 (юзер: болота в городах Тлена мылились и рябили): лист
        // болот городов swamp_64.png — тот же дуал-грид 4×4, что swamp.png
        // мира, но по 64 px (клетка города — 1:1; 32 px лист растягивался
        // вдвое ближайшим соседом). Каждый тайл — на своей канве: линейная
        // фильтрация на кромке тайла не подмешивает соседа по атласу
        // (кромки соседних тайлов листа стыкуются не все). Нет файла —
        // город рисует болото прежним листом мира
        let swampCitySheet = null;
        try {
            const src = (await assets.loadTexture("./images/tiles/swamp_64.png"))
                .source.resource;
            const textures = [];
            for (let r = 0; r < 4; r++) for (let c = 0; c < 4; c++) {
                const cv = document.createElement("canvas");
                cv.width = cv.height = 64;
                cv.getContext("2d").drawImage(src, c * 64, r * 64, 64, 64, 0, 0, 64, 64);
                textures.push(PIXI.Texture.from(cv));
            }
            swampCitySheet = { textures, ts: 64 };
        } catch (e) { console.warn("swamp_64.png:", e && e.message); }
        // горы: слой объектов (общий y-sort с деревьями, просил юзер).
        // W393 (юзер): свой набор у каждой стихии — снежные у Времени,
        // песчаник у Чести… images/tiles/montain/<стихия>/1..16.png (Flow,
        // два листа: 1–4 и 9–12 большие, 5–8 и 13–16 малые);
        // mountainTex[стихия] = [16 текстур]
        const mountainTex = {};
        const mountainNs = Array.from({ length: 16 }, (_, k) => k + 1);
        await Promise.all(Object.keys(GAME_DATA.ELEM_LOGO).map(async (e) => {
            mountainTex[e] = await Promise.all(mountainNs.map(
                (n) => assets.loadTexture(`./images/tiles/montain/${e}/${n}.png`)));
        }));
        // входы подземелий (W210, юзер: у каждого данжа свой вход по
        // лору): images/objects/dungeons/<id данжа>.png — ширина ≤192
        // (6 клеток футпринта), проём внизу по центру; ключи — CAVES
        const caveTex = {};
        // W238: финальный «Путь звезды» (final) — вход не POI карты, а
        // Лестница звезды (star_gate.png ниже): своего спрайта входа нет
        await Promise.all(Object.keys(GAME_DATA.CAVES)
            .filter((id) => !GAME_DATA.CAVES[id].final).map(async (id) => {
            caveTex[id] = await assets.loadTexture(
                `./images/objects/dungeons/${id}.png`);
        }));
        // наблюдательные башни мира (W225, юзер: своя у каждой стихии зоны,
        // анимированная): images/objects/towers/<стихия>.png — корпус
        // шириной 80–90 (футпринт 3×3) без полотнища флага и пламени,
        // <стихия>_flag.png — полотнище (машет меш в world.js, makeTower)
        const towerTex = {};
        await Promise.all(Object.keys(GAME_DATA.ELEM_LOGO).map(async (e) => {
            const [body, flag] = await Promise.all([
                assets.loadTexture(`./images/objects/towers/${e}.png`),
                assets.loadTexture(`./images/objects/towers/${e}_flag.png`)]);
            towerTex[e] = { body, flag };
        }));
        // дома алхимика мира (W254, юзер: свой у каждой стихии зоны,
        // живые — alchFx.js): images/objects/alchemy/<стихия>.png
        const alchTex = {};
        await Promise.all(Object.keys(GAME_DATA.ELEM_LOGO).map(async (e) => {
            alchTex[e] = await assets.loadTexture(`./images/objects/alchemy/${e}.png`);
        }));
        // Тайники древних мира (W264, юзер: свой у каждой стихии зоны,
        // живые — cacheFx.js): закрытый <стихия>.png и вскрытый
        // <стихия>_open.png (ключи cacheTex[e] и cacheTex[e + "_open"])
        const cacheTex = {};
        await Promise.all(Object.keys(GAME_DATA.ELEM_LOGO).flatMap((e) => [e, e + "_open"])
            .map(async (k) => {
                cacheTex[k] = await assets.loadTexture(`./images/objects/cache/${k}.png`);
            }));
        // Мастерские зачарователя мира (W436, юзер: своя у каждой стихии
        // зоны, живые — enchFx.js): images/objects/enchanter/<стихия>.png и
        // <стихия>_item.png — вещь, парящая над алтарём
        const enchTex = {};
        await Promise.all(Object.keys(GAME_DATA.ELEM_LOGO)
            .flatMap((e) => [e, e + "_item"]).map(async (k) => {
                enchTex[k] = await assets.loadTexture(`./images/objects/enchanter/${k}.png`);
            }));
        // кучки золота открытого мира (W199; арт W255 — Flow, кучка монет
        // с тенью по силуэту): 64×39, ширина = 2 клетки
        const goldPileTex = await assets.loadTexture(
            "./images/resources/gold_pile.png");
        // вход в финальное подземелье «Путь звезды» (W233): Лестница звезды
        // 168×289, анкер — низ по центру; ставит world.js (квест q8)
        const starGateTex = await assets.loadTexture(
            "./images/objects/star_gate.png");
        // города мира: images/sities/<стихия>/{0,1}.png — спрайты юзера
        // (0.png — столица 192×160, 1.png — обычный город 192×128);
        // стихии — ключи ELEM_LOGO (тот же канонический список).
        // W396: {0,1}_burnt.png — их пепелища (Flow, for_work/w396; размер
        // и место на холсте — как у целого города)
        const cityTex = {};
        await Promise.all(Object.keys(GAME_DATA.ELEM_LOGO).map(async (e) => {
            const [cap, town, capBurnt, townBurnt] = await Promise.all(
                ["0", "1", "0_burnt", "1_burnt"].map((n) =>
                    assets.loadTexture(`./images/sities/${e}/${n}.png`)));
            cityTex[e] = { cap, town, capBurnt, townBurnt };
        }));
        // деревья лесных массивов: images/tiles/trees/<n>.png — спрайты
        // юзера 96px (слой объектов над тайлами чащи, просил юзер)
        const treeTex = [];
        for (let n = 1; n <= 10; n++)
            treeTex.push(await assets.loadTexture(`./images/tiles/trees/${n}.png`));
        // декор местности мира (W204, юзер): images/deco/<стихия>/<n>.png —
        // по 12 предметов на зону (у Времени 24), W205 — болота
        // (deco/swamp, 12) и вода (deco/water, 24); W206 — всё втрое (по 36
        // на зону, у Времени и воды 72, болота 36); порядок =
        // GAME_WORLDDECO.ITEMS (worldDeco.js); 360 мелких файлов —
        // параллельно
        const decoTex = {};
        await Promise.all(Object.entries(GAME_WORLDDECO.files()).map(
            async ([el, urls]) => {
                decoTex[el] = await Promise.all(
                    urls.map((u) => assets.loadTexture(u)));
            }));
        // лица карт стихий: images/cards/<elem>/<№>.png (def.img в dataCards)
        say("карты…");
        await frame();
        // W432: значки подтипов существ (Flow, for_work/w432). Новый подтип в
        // каталоге — сразу и его файл images/ui/sub/<subtype>.png
        await Promise.all([...new Set(Object.values(GAME_DATA.CARDS)
            .map((d) => d.subtype).filter(Boolean))].map(async (s) => {
            uiTextures[`sub/${s}.png`] = await PIXI.Assets.load({
                src: `./images/ui/sub/${s}.png`,
                data: { autoGenerateMipmaps: true, scaleMode: "linear" } });
        }));
        // значок впечатывается в текстуру лица один раз — и виден везде, где
        // карту рисуют: рука, сброс, полёт, показ, награды, колода.
        // willReadFrequently — холст в памяти, а не на видеокарте: Pixi ещё
        // не раз перечитает лицо (сборка мусора, сброс драйвера)
        const faceCv = new OffscreenCanvas(230, 338)
            .getContext("2d", { willReadFrequently: true });
        faceCv.imageSmoothingQuality = "high";
        for (const def of Object.values(GAME_DATA.CARDS)) {
            if (!def.img) continue;
            const src = (uiTextures[`cards/${def.img}.png`] =
                await assets.loadTexture(`./images/cards/${def.img}.png`)).source;
            const m = GAME_CARD_DATA.subMark(def);
            if (!m) continue;
            faceCv.drawImage(src.resource, 0, 0);
            faceCv.drawImage(uiTextures[`sub/${def.subtype}.png`].source.resource,
                m.x - m.w / 2, m.y - m.h / 2, m.w, m.h);
            src.resource.close();
            src.resource = faceCv.canvas.transferToImageBitmap();
        }
        // W442 (юзер): токены без своей карты — их показывает наведение на поле
        // боя (Flow, for_work/tokens). Новый токен — сразу и его файл
        // images/tokens/<id>.png: без него игра не загрузится
        await Promise.all(Object.keys(GAME_DATA.CARDS)
            .filter((id) => !GAME_CARD_DATA.faceCard(id)).map(async (id) => {
                uiTextures[`tokens/${id}.png`] = await PIXI.Assets.load({
                    src: `./images/tokens/${id}.png`,
                    data: { autoGenerateMipmaps: true, scaleMode: "linear" } });
            }));
        // постройки поля боя (W212): images/structures/<img карты>.png —
        // свой спрайт у каждой карты-постройки (рамка 224×240 = арт ×2, в
        // бою 0.5, анкер низ-центр); параллельно. Нет файла (новая карта
        // без арта) — в бою жетон-домик (arenaBoard makeUnitNode)
        await Promise.all(Object.values(GAME_DATA.CARDS)
            .filter((d) => d.type === "building" && d.img)
            .map(async (d) => {
                try {
                    uiTextures[`structures/${d.img}.png`] =
                        await assets.loadTexture(`./images/structures/${d.img}.png`);
                } catch (e) { console.warn("нет спрайта постройки", d.img); }
            }));
        // логотипы стихий (кнопки фильтров): images/ui/logo/<…>.png
        say("стихии…");
        await frame();
        for (const file of Object.values(GAME_DATA.ELEM_LOGO)) {
            if (!uiTextures[file]) uiTextures[file] = await assets.loadTexture(`./images/ui/${file}`);
        }
        // логотипы ДВУХЦВЕТНЫХ стихий (арт юзера W74): тот же путь
        // images/ui/logo/, отдельный словарь — под ELEM_LOGO завязаны
        // города/ресурсы, которых для мульти-стихий нет
        for (const file of Object.values(GAME_DATA.MULTI_LOGO)) {
            if (!uiTextures[file]) uiTextures[file] = await assets.loadTexture(`./images/ui/${file}`);
        }
        // карточки героев (выбор при «Новой игре» + HUD): images/heroes/<…>.png
        say("герои…");
        await frame();
        for (const h of Object.values(GAME_DATA.HEROES)) {
            uiTextures[`heroes/${h.img}.png`] =
                await assets.loadTexture(`./images/heroes/${h.img}.png`);
        }
        // портрет Глома (арт юзера, W31): файла может ещё не быть —
        // диалоги квестов работают без портрета (силуэт); как только арт
        // появится в images/npc/, подхватится здесь без правок кода
        try {
            uiTextures["npc/glom.png"] =
                await assets.loadTexture("./images/npc/glom.png");
        } catch (e) { /* арта ещё нет — окно с силуэтом */ }
        // здания городов: магазин/кузница/дом Глома и коллекционер (W66)
        // 384×320, ратуша 384×448; W36 — рисуются в полразмера (пятно
        // 3×2 / 3×3, крыша нависает на полклетки выше). W211: у каждой
        // стихии свой набор в её архитектуре — images/buildings/<стихия>/
        // <file> (файлы — CITY_BLD_CATALOG), 30 текстур параллельно
        await Promise.all(Object.keys(GAME_DATA.ELEM_LOGO).flatMap((e) =>
            Object.values(GAME_CITY.CITY_BLD_CATALOG).map(async ({ file }) => {
                uiTextures[`buildings/${e}/${file}`] =
                    await assets.loadTexture(`./images/buildings/${e}/${file}`);
            })));
        // ресурсы и бустеры стихий (арт юзера, W40): иконки в HUD сверху
        // (72×72) и бустер в окне кузницы (500×300)
        for (const e of Object.keys(GAME_DATA.ELEM_LOGO)) {
            uiTextures[`resources/res_${e}.png`] =
                await assets.loadTexture(`./images/resources/res_${e}.png`);
            uiTextures[`resources/buster_${e}.png`] =
                await assets.loadTexture(`./images/resources/buster_${e}.png`);
        }
        // W256: двухцветные бустеры (награда финала Арены; Flow — for_work/arn)
        await Promise.all(Object.keys(GAME_DATA.MULTI_LOGO).map(async (c) => {
            uiTextures[`resources/buster_${c}.png`] =
                await assets.loadTexture(`./images/resources/buster_${c}.png`);
        }));
        const uiTex = (name) => {
            const t = uiTextures[name];
            if (!t) throw new Error(`нет текстуры ui/${name}`);
            return t;
        };
        say("спрайты…");
        await frame();
        // Герой — лист по стихии забега (выбор при «Новой игре»): Рост —
        // эльф, Сила — гоблин-паучий наездник (арт юзера W182: игрок
        // стихии Сила ходит goblin_spider, обычный goblin остался
        // существам поля боя). Сетка у всех 256×256, 4 строки ходьбы по
        // 6 кадров. wait/attack в листах нет — контроллер персонажа в покое
        // замирает в стоп-кадре ходьбы (штатный сценарий play() без строки).
        // Спрайт рисуется в 0.25: фигура ~195px в кадре — те же ~49px роста,
        // что было у рыцаря, и честный пиксельный даунскейл 4→1.
        // W198 (арт юзера): герой Чести Леон — конный рыцарь kni_hor_256,
        // герой Тлена Мортис — некромант nec_hor_256. Листы существ этих
        // стихий остаются прежними (knight/necr) — развязаны ниже.
        const heroSheets = {
            strength: await assets.loadCharacter("./images/sprites/goblin_spider_256"),
            growth: await assets.loadCharacter("./images/sprites/elf_elc_256"),
            wisdom: await assets.loadCharacter("./images/sprites/mage_o_256"), // Мира
            decay: await assets.loadCharacter("./images/sprites/nec_hor_256"), // Мортис
            honor: await assets.loadCharacter("./images/sprites/kni_hor_256"), // Леон
            time: await assets.loadCharacter("./images/sprites/gnome_ex_256"), // Тордин
        };
        // Листы существ поля боя. Стандарт: <имя>_256.png — сетка 256×256,
        // 4 ряда анимаций (спереди/сзади/справа/слева) по 6 кадров + json-манифест.
        // По умолчанию лист — по стихии (Рост — эльф, остальное — гоблин);
        // конкретное существо указывает свой лист полем def.sheet, новые
        // добавлять сюда записью. scale — множитель к боевому скейлу
        // (SPRITE_SCALE арены): медведь ×1.1, древоброд ×1.3, росянка ×0.8
        // (просил юзер).
        const creatureSheets = {
            // обычные гоблины — СВОЙ лист (W182): heroSheets.strength теперь
            // паучий наездник и существам стихии не подходит
            goblin: await assets.loadCharacter("./images/sprites/goblin_256"),
            // «Паучий наездник» (str16) — паучий гоблин юзера (W182),
            // карта указывает лист полем sheet
            goblin_spider: heroSheets.strength,
            // дефолтные эльфы Роста — старый лист elf_256 (новый elf_elc —
            // у героя Роста и «Хранителя леса», просил юзер)
            elf: await assets.loadCharacter("./images/sprites/elf_256"),
            // elf_elc — лист героя Роста (арт юзера): «Хранитель леса»
            // (grw22) указывает его полем sheet
            elf_elc: heroSheets.growth,
            // существа Мудрости — сорка (плейсхолдер; новый mage_o —
            // только лист героини)
            wisdom: await assets.loadCharacter("./images/sprites/sorca_256"),
            // существа Тлена — старый некр necr_256 (W198: nec_hor — лист
            // героя Мортиса, существа стихии не переезжают)
            necr: await assets.loadCharacter("./images/sprites/necr_256"),
            // nec_hor — лист героя Тлена (W198, арт юзера); карт с этим
            // листом нет, запись нужна тест-хуку heroSheetIs
            nec_hor: heroSheets.decay,
            wolf: await assets.loadCharacter("./images/sprites/wolf_256"),
            bear: { ...(await assets.loadCharacter("./images/sprites/bear_256")), scale: 1.1 },
            ent: { ...(await assets.loadCharacter("./images/sprites/ent_256")), scale: 1.3 },
            plant: { ...(await assets.loadCharacter("./images/sprites/plant_256")), scale: 0.8 },
            // листы элементалей Мудрости (просил юзер): вода/лёд — water_el,
            // воздух/песок — air_el, зимние/выросшие духи и ледо-пикси — spirit
            water_el: await assets.loadCharacter("./images/sprites/water_el_256"),
            air_el: await assets.loadCharacter("./images/sprites/air_el_256"),
            spirit: await assets.loadCharacter("./images/sprites/spirit_256"),
            // листы Тлена юзера (просил юзер): зомби — zomb (dec122/142/149),
            // нетопыри — bat (dec123/132/146: Нетопырь, Вампир, Восставший нетопырь)
            zomb: await assets.loadCharacter("./images/sprites/zomb_256"),
            // fly — летун (W223): тень на земле ниже фигуры, меньше и бледнее
            bat: { ...(await assets.loadCharacter("./images/sprites/bat_256")), fly: true },
            // лист Чести юзера (просил юзер): существа стихии (Человек)
            // ходят рыцарем knight_256; «Конный рыцарь» (hon169) — новый
            // лист kni_hor_256 (W198, арт юзера)
            knight: await assets.loadCharacter("./images/sprites/knight_256"),
            // kni_hor — лист героя Чести Леона (W198) и «Конного рыцаря»
            // (hon169 указывает его полем sheet)
            kni_hor: heroSheets.honor,
            // лист Времени юзера: существа стихии — старый гном gnome_256
            // (tim201–203/209); новый gnome_ex — лист героя (Тордин в мире)
            // и «Базового меха» (tim202, просил юзер)
            gnome: await assets.loadCharacter("./images/sprites/gnome_256"),
            gnome_ex: heroSheets.time,
            // фигурка Глома в городе (арт юзера, W34): спрайтшит 4×6 кадров
            glom: await assets.loadCharacter("./images/sprites/glom_256"),
            // листы МИРОВЫХ боссов открытого мира (арт юзера, W145):
            // Акралон — dragonA, Матузорг — dragonM (мир/world.js,
            // spawnBossSquad выбирает по энкаунтеру)
            dragonA: await assets.loadCharacter("./images/sprites/dragonA_256"),
            dragonM: await assets.loadCharacter("./images/sprites/dragonM_256"),
            // W396: Шестиглавый (ряды 1–2 — арт юзера, 3–4 — Flow; сборка —
            // for_work/w396/build_six.py)
            sixHead: await assets.loadCharacter("./images/sprites/sixHead_256"),
        };

        // ── UI-корень: базовое разрешение 1920×1080, вписывается в окно ────
        // (просил юзер). Все сцены и спрайты рассчитаны на эти координаты
        // напрямую: button_menu.png — натуральные 274×77, карты руки —
        // картинка 230×338 в масштабе 1 и т.д.
        const ui = new PIXI.Container();
        app.stage.addChild(ui);
        function fitUi() {
            const s = Math.min(app.screen.width / 1920, app.screen.height / 1080);
            ui.scale.set(s);
            ui.x = (app.screen.width - 1920 * s) / 2;
            ui.y = (app.screen.height - 1080 * s) / 2;
        }
        fitUi();
        app.renderer.on("resize", fitUi);

        // ── Мета (localStorage); настройки подняты в начале бута ───────────
        const savedMeta = GAME_META.loadMeta();
        const { DEFAULT_DECK, DEFAULT_COLLECTION, HERO_ORDER } = GAME_DATA;

        // Нормализация меты (sd_meta или слота сохранения). Одно место
        // для бута и загрузки слота — состояние применяется одинаково.
        // Пустая колода — НОРМА для завоёванного героя (начинает без карт,
        // просил юзер). Стартовый герой «Новой игры» — ОТДЕЛЬНО от
        // активного: активного можно сменить во вкладке «Герои» на
        // завоёванного, и тогда старый фильтр «id === G.heroId» терял
        // стартера из коллекции (баг).
        function buildMetaState(m) {
            return {
                deck: m && Array.isArray(m.deck) ? m.deck : [...DEFAULT_DECK],
                collection: m && m.collection ? m.collection : { ...DEFAULT_COLLECTION },
                heroDecks: m && m.heroDecks ? m.heroDecks : null,
                captured: m && Array.isArray(m.captured) ? m.captured : [],
                // активный герой тоже переживает перезапуск (его меняют в «Героях»)
                heroId: m && GAME_DATA.HEROES[m.activeHeroId] ? m.activeHeroId : "gorbag",
                starterId: m && HERO_ORDER.includes(m.starterId) ? m.starterId : HERO_ORDER[0],
                // W370: выбранная при «Новой игре» стартовая колода героя
                starterDeck: m && typeof m.starterDeck === "string" ? m.starterDeck : null,
            };
        }
        const metaState = buildMetaState(savedMeta);

        // ── Звук: два канала движка — эффекты («звук») и музыка («музыка») ──
        const audio = createAudio();
        audio.setVolume(settings.sound / 12);
        audio.setMusicVolume(settings.music / 12);

        // Файлы из build/sound: sfx-эффекты боя/UI + музыка сцен.
        // Музыка грузится лениво при первом вызове music() (треки тяжёлые);
        // короткие sfx предзагружаются сразу, фоном.
        // Привязка звуков к событиям (W34, юзер перезаписал файлы и задал
        // список «событие → файл»); старые menu/use/dam/up/openRoom вышли
        // из оборота, файлы остаются в build/sound
        const SFX_FILES = {
            step: "step.mp3",      // нажатие кнопки интерфейса
            acid: "acid.mp3",      // взятие карты (добор, панели, драфт)
            aqua: "aqua.mp3",      // призыв существа
            chpoc: "chpoc.mp3",    // каст заклинания (срабатывания карт)
            mine: "mine.mp3",      // розыгрыш/срабатывание ловушки
            crash: "crash.mp3",    // атака существом и удар по базе
            die: "die.mp3",        // смерть существа
            sword: "sword.mp3",    // возведение постройки (механика впереди)
            coins: "coins.mp3",    // вход в подземелье (и золото/награды)
            rocket: "rocket.mp3",  // начало боя
            enter: "enter.mp3",    // вход в город
            footstep: "footstep.mp3", // шаги героя (петля)
            alert: "alert.mp3",    // бродячий монстр заметил героя
            fight: "fight.mp3",    // файтинговая заставка «VS» — удар карт (W93)
            lvlUp: "lvlUp.mp3",    // победа (драфт)
        };
        // Тихие/частые звуки — множитель поверх ползунка «звук»
        const SFX_VOL = {
            step: 0.45, chpoc: 0.9, sword: 0.9,
            die: 0.9, crash: 1.0, mine: 0.9, acid: 0.9, rocket: 0.85,
            aqua: 0.8, coins: 0.9, lvlUp: 1.0, enter: 0.9, alert: 0.9,
        };
        // Музыка сцен (W182, юзер): своя тема у меню, боя, подземелья и
        // открытого мира (раньше мир делил трек с меню)
        const MUSIC_FILES = {
            menu: "The Quest for the Golden Horn.mp3",
            dungeon: "The Shadow's Gambit.mp3",
            battle: "The Charge of the Vanguard.mp3",
            world: "Whispers of the Enchanted Wood.mp3",
        };
        for (const [name, file] of Object.entries(SFX_FILES)) {
            audio.registerFile(name, "./sound/" + encodeURI(file));
        }
        for (const [name, file] of Object.entries(MUSIC_FILES)) {
            audio.registerFile("music:" + name, "./sound/" + encodeURI(file));
        }
        audio.preload(Object.keys(SFX_FILES));
        // Аудио разрешён только после жеста юзера — ловим любой
        const unlockAudio = () => { try { audio.unlock(); } catch (e) { /* нет WebAudio */ } };
        window.addEventListener("pointerdown", unlockAudio);
        window.addEventListener("keydown", unlockAudio);
        // заставка глотает клавиши и клики (до игры не доходят) — жест она
        // отдаёт сюда, иначе музыка меню молчала бы до следующего клика
        intro.onGesture(unlockAudio);

        // Курсор прячется при игре с клавиатуры и возвращается при движении
        // мыши (W54, юзер): жмёшь клавишу — стрелка исчезает, шевельнул
        // мышь — появилась. Движение = реальный mousemove, поэтому курсор
        // не мигает у стоящей мыши. У игры курсор-картинка стоит в CSS с
        // !important (index.html) — inline без important её не перебьет.
        // W58 (юзер): правило стоит на body И canvas — прятать надо на
        // обоих, иначе над холстом (вся игра) стрелка остаётся видимой
        let cursorHidden = false;
        const cursorEls = () => [document.body, document.querySelector("canvas")]
            .filter((el) => el);
        window.addEventListener("keydown", () => {
            if (!cursorHidden) {
                cursorHidden = true;
                for (const el of cursorEls())
                    el.style.setProperty("cursor", "none", "important");
            }
        });
        window.addEventListener("mousemove", () => {
            if (cursorHidden) {
                cursorHidden = false;
                for (const el of cursorEls())
                    el.style.removeProperty("cursor");
            }
        });
        const sfxCounts = {};
        const gameSfx = (name) => {
            const key = name || "step"; // клик UI — step.mp3 (W34, юзер)
            sfxCounts[key] = (sfxCounts[key] || 0) + 1;
            globalThis.__SFX_LOG = sfxCounts; // пробы: что и сколько звучало
            audio.playFile(key, SFX_VOL[key] !== undefined ? SFX_VOL[key] : 1);
        };
        const gameMusic = (name) => { audio.music(name); };

        // ── Шаги героя (W34, юзер): footstep.mp3 петлёй, ПОКА герой идёт ──
        // У разовых sfx движка петли нет — HTMLAudio с loop. Сцены тикают
        // ctx.footstep(x, y) каждый кадр: дельта позиции решает «идёт/стоит»;
        // смена сцены тики прекращает — страховочный интервал глушит звук.
        const stepAudio = new Audio("./sound/footstep.mp3");
        stepAudio.loop = true;
        let stepLast = null, stepT = 0, stepWanted = false;
        const footstepTick = (x, y) => {
            stepT = performance.now();
            const moving = !!stepLast
                && Math.abs(x - stepLast.x) + Math.abs(y - stepLast.y) > 0.3;
            stepLast = { x, y };
            stepWanted = moving;
            const vol = Math.max(0, Math.min(1, settings.sound / 12)) * 0.5;
            if (moving) {
                stepAudio.volume = vol;
                if (stepAudio.paused) stepAudio.play().catch(() => { /* нет жеста */ });
            } else if (!stepAudio.paused) stepAudio.pause();
        };
        setInterval(() => {
            if (!stepAudio.paused && performance.now() - stepT > 350)
                stepAudio.pause();
        }, 250);
        // пробы: headless-хром блокирует ЛЮБОЕ аудио (autoplay-политика) —
        // проверяем решение «идёт/стоит», реальный звук — в живом браузере
        globalThis.__STEP_INFO = () => ({ wanted: stepWanted,
            playing: !stepAudio.paused });

        // ── Общий контекст для сцен ────────────────────────────────────────
        const scheduler = createScheduler();
        const input = createInput();
        const camera = createCamera({ app, container: worldContainer, addSystem });

        // Коллизии героя (character-система) — по карте АКТИВНОЙ сцены:
        // подземелье и открытый мир подменяют collide.rows при входе,
        // а также шаг клетки (мир — 40px, подземелье — 56px тайлы).
        // extra — дополнительный предикат сцены (мир ставит блок тел
        // городов W42, данж сбрасывает)
        const collide = { rows: GAME_DUNGEON.ROWS, ts: 40, extra: null };
        function blocked(px, py) {
            const gx = Math.floor(px / collide.ts), gy = Math.floor(py / collide.ts);
            const rows = collide.rows;
            if (gy < 0 || gy >= rows.length || gx < 0 || gx >= rows[0].length) return true;
            const ch = rows[gy][gx];
            if (ch === "#" || ch === "~" || ch === "%") return true; // стены, вода и пятна застройки (W34)
            return !!(collide.extra && collide.extra(gx, gy));
        }
        // Инстанс ввода героя наружу: подземелье читает оси (клик-перемещение
        // отдаёт герою виртуальные оси, а без пути просто повторяет эти)
        const charInput = createCharacterInput();
        const characters = createCharacterSystem({
            world, ECS, COMPONENTS, DATA, blocked, input: charInput, addSystem,
        });

        // Нормализация меты — buildMetaState выше (общая со слотами сохранений)

        const G = {
            hero: { hp: 10, maxHp: 10 }, gold: 0,
            days: 0, // счётчик дней в открытом мире (W60, юзер)
            // W233: Лучевые компасы (одноразовые, за боссов подземелий)
            compass: 0,
            // W253: снаряжение — кукла (6 ячеек) и сумка (GAME_EQUIP.fresh)
            equip: null,
            // ресурсы стихий и бустеры кузницы (W40, просил юзер): на начало
            // игры нули; ресурсы дают побочные квесты ратуши, тратятся в
            // кузнице города (3 → бустер стихии города)
            resources: { strength: 0, growth: 0, wisdom: 0,
                decay: 0, honor: 0, time: 0 },
            boosters: { strength: 0, growth: 0, wisdom: 0,
                decay: 0, honor: 0, time: 0 },
            run: { floor: 1, cave: "gob", floors: { gob: 1, grw: 1, wis: 1 } },
            heroId: metaState.heroId, // активный герой забега (можно сменить в «Героях»)
            starterId: metaState.starterId, // выбранный при «Новой игре» — не меняется
            starterDeck: metaState.starterDeck, // W370: выбранная стартовая колода
            elem: "strength", // стихия забега — из героя, задаёт стартовую колоду
            settings,
            deck: metaState.deck,
            collection: metaState.collection,
            // колода каждого героя своя (переключение во вкладке «Герои»);
            // heroDecks[heroId] всегда указывает на АКТИВНУЮ G.deck
            heroDecks: metaState.heroDecks,
            // завоёванные карты персонажей противников (просил юзер)
            captured: metaState.captured,
            // забег поднят в G (бут — false; «Продолжить»/новая игра/
            // загрузка слота — true)
            live: false,
            dungeon: null, activeEnemy: null, battle: null,
            world: { heroPos: null, out: false, wander: null, wildLevel: {} }, // открытый мир: где герой + бродячие отряды
            worldFrom: false, // последний бой начался в открытом мире (трофей/реванш ведут в мир)
            dungeonStates: {}, // этажи подземелий, ключ «данж:этаж» (gob:1, grw:2…)
            cityStates: {}, // города (W30; W424): ключ «стихия|роль:gx:gy» — у каждого города свой магазин
            cityOut: null, // стихия города, из которого вышли (выход к его дверям)
            // (враги/объекты этажа остаются как их оставили),
            rewardDeck: null, // колода побеждённого — пул трофея «1 из 3»
            wonHero: null, // карта персонажа, завоёванная в последнем бою
            rewardDraft: false, // трофей — выбор из всей драфт-колоды (драфт)
            rewardAll: false, // W284: Таннар — все шесть наградных карт сразу
            // W287: правда Таннара ждёт показа после наградного экрана
            // (окно — в Зале звезды, при входе в сцену подземелья)
            tannarTruth: false,
            tannarTruthDone: false, // окно правды уже показано (раз за забег)
            draft: null, // мини-игра «Карта сокровищ»: picks/ePicks/objIdx
            draftBattle: false, // текущий бой — драфт-бой (итог ведёт в подземелье)
            uiReturn: null, // откуда открыты настройки/колода (кнопка «Назад»)
            uiSlots: null, // "load": настройки открываются сразу на слотах (меню → «Загрузить», W228)
            quests: null, // сюжетная линия забега (GAME_QUESTS): active/done/announced/pending
            // W353: подсказка над шкалой «карты ↔ энергия» уже погашена
            // (игрок изменил ползунок); «Новая игра» сбрасывает флаг
            sliderHintDone: false,
            // миграция старых сейвов: колода без «колод по героям» —
            // становится колодой активного героя
            heroDecksOf() {
                if (!this.heroDecks) this.heroDecks = { [this.heroId]: this.deck };
                // активная колода и запись её героя — ВСЕГДА один массив
                // (W407): после загрузки меты JSON.parse отдаёт deck и
                // heroDecks[heroId] разными массивами с одинаковым
                // содержимым — правки колоды шли в G.deck, а heroDecks
                // героя оставался старым снимком (вкладка «Герои» показывала
                // старый размер, смена героя туда-обратно теряла правки)
                if (this.heroDecks[this.heroId] !== this.deck)
                    this.heroDecks[this.heroId] = this.deck;
                return this.heroDecks;
            },
            // мета (коллекция/колоды/герои) — единая точка записи
            persistMeta() {
                globalThis.GAME_META.saveMeta(this.collection, this.deck, this.metaExtra());
            },
            // карта добыта — единая точка (W448, юзер): в коллекцию забега и
            // на аккаунт «Онлайн-игры» (netClient.js). Мету пишет вызвавший
            gainCard(id) {
                this.collection[id] = (this.collection[id] || 0) + 1;
                globalThis.GAME_NET.gain(id);
            },
            metaExtra() {
                return {
                    heroDecks: this.heroDecksOf(),
                    captured: this.captured,
                    activeHeroId: this.heroId,
                    starterId: this.starterId,
                    starterDeck: this.starterDeck,
                };
            },
            // смена активного героя (вкладка «Герои», просил юзер): колода
            // переключается на его собственную; у завоёванных героев она
            // изначально пуста — игрок собирает её из общей коллекции
            setHero(id) {
                const HEROES = globalThis.GAME_DATA.HEROES;
                if (!HEROES[id]) return false;
                const owned = HERO_ORDER.includes(id) || this.captured.includes(id);
                if (!owned) return false;
                this.heroDecksOf(); // колоду текущего активного — в его запись (W407)
                // у стартового героя без своей колоды (Мира добавлена позже —
                // старые сейвы её не знают) колода = стартовая колода ЕГО
                // стихии, а не колода прошлого активного героя (миграция
                // heroDecksOf отдала бы её при смене — просил юзер)
                if (HERO_ORDER.includes(id) && !this.heroDecks[id]) {
                    // W370: у стартового героя без своей колоды — выбранная
                    // при «Новой игре» колода (иначе — прежний starter)
                    const key = id === this.starterId && this.starterDeck
                        && globalThis.GAME_DATA.STARTER_DECKS[this.starterDeck]
                        ? this.starterDeck : HEROES[id].starter;
                    this.heroDecks[id] = [...globalThis.GAME_DATA.STARTER_DECKS[key]];
                }
                // записи нет (старая мета) — пустая колода завоёванному герою,
                // а не колода предыдущего героя (W407)
                if (!this.heroDecks[id]) this.heroDecks[id] = [];
                this.heroId = id;
                this.elem = HEROES[id].elems[0];
                this.deck = this.heroDecks[id];
                this.persistMeta();
                return true;
            },
            // победа над противником: его карта персонажа — игроку
            // (просил юзер). Возвращает true, если карта завоёвана сейчас
            captureHero(id) {
                const HEROES = globalThis.GAME_DATA.HEROES;
                if (!HEROES[id] || HERO_ORDER.includes(id) || this.captured.includes(id)) return false;
                this.captured.push(id);
                globalThis.GAME_NET.gain(null, id); // и на аккаунт онлайна (W448)
                this.heroDecksOf();
                // захваченный герой начинает БЕЗ карт в колоде (просил юзер)
                this.heroDecks[id] = [];
                this.persistMeta();
                return true;
            },
            resetRun(heroId, deckKey) {
                // новая игра — забег И коллекция/колода с нуля (просил юзер:
                // после кнопки оставалась прокачанная коллекция). Герой
                // задаёт стихию и стартовую колоду (выбор в «Новая игра»)
                const HEROES = globalThis.GAME_DATA.HEROES;
                const h = HEROES[heroId] || HEROES.gorbag;
                this.heroId = h.id;
                this.starterId = h.id; // он же остаётся в «Героях» навсегда
                // W370: стартовая колода из трёх у героя (выбор после
                // выбора героя); без допустимого ключа — прежний starter
                const keys = (globalThis.GAME_CARD_DATA.HERO_STARTER_DECKS || {})[h.id] || [];
                this.starterDeck = deckKey && keys.includes(deckKey) ? deckKey : h.starter;
                this.elem = h.elems[0];
                this.live = true; // забег поднят в G — «Сохранить» берёт его
                this.hero.hp = this.hero.maxHp;
                this.gold = 0;
                this.days = 0; // дни открытого мира — с нуля (W60)
                this.compass = 0; // Лучевые компасы — с нуля (W233)
                // снаряжение — с нуля: зелье лечения на поясе (W253, юзер)
                this.equip = globalThis.GAME_EQUIP.fresh();
                // ресурсы стихий и бустеры — с нуля (W40)
                for (const e of Object.keys(this.resources)) this.resources[e] = 0;
                for (const e of Object.keys(this.boosters)) this.boosters[e] = 0;
                this.run = { floor: 1, cave: "gob", floors: { gob: 1, grw: 1, wis: 1 } };
                this.dungeon = null;
                // глобальная карта — каждый забег своя: сид крутится здесь,
                // генерация детерминирована им (worldGen.js)
                this.world = {
                    seed: (Math.random() * 0x7fffffff) | 0,
                    fog: null, // W176: туман войны — новый забег с чистого листа
                    heroPos: null, out: false, wander: null, wildLevel: {},
                    // W182: уже обнаруженные наблюдательные башни (звук и
                    // открытие обзора — один раз на башню)
                    towers: {},
                    // W199: подобранные кучки золота (ключ «gx:gy») —
                    // раскладка кучек сидозависима, подбор переживает сейв
                    goldTaken: {},
                    // W200: собранные ресурсы стихий (ключ «gx:gy») —
                    // раскладка сидозависима, подбор переживает сейв
                    resTaken: {},
                    // W254: дома алхимика, где зелье уже сварено (ключ
                    // «gx:gy») — один крафт на дом за забег
                    alch: {},
                    // W264: вскрытые Тайники древних (ключ «gx:gy» → id
                    // найденного артефакта; найденное вычеркнуто из выпадения)
                    caches: {},
                    // W436: Мастерские зачарователя, что уже улучшили вещь
                    // (ключ «gx:gy» → id новой вещи) — одна вещь на мастерскую
                    ench: {},
                    // W220: открытые двухцветные подземелья (ключ — id
                    // данжа): первый вход забирает ресурсы, дальше — нет
                    cavesOpen: {},
                };
                this.worldFrom = false;
                this.dungeonStates = {};
                this.cityStates = {};
                this.cityOut = null;
                this.activeEnemy = null;
                this.battle = null;
                this.battleSave = null; // снапшот продолжения боя (W140)
                this.watch = null; // W266: этап «Боёв» Арены (arenaCup.js)
                this.rewardDeck = null;
                this.rewardDraft = false;
                this.rewardAll = false; // W284: награда «все шесть» — только на экране боя
                this.tannarTruth = false; // W287: правда Таннара — заново
                this.tannarTruthDone = false;
                this.sliderHintDone = false; // W353: подсказка шкалы — в первом бою снова
                this.draft = null;
                this.draftBattle = false;
                // сюжетная линия — с первого квеста (анонс при входе в мир)
                this.quests = globalThis.GAME_QUESTS.fresh();
                this.deck = [...globalThis.GAME_DATA.STARTER_DECKS[this.starterDeck]];
                this.collection = { ...globalThis.GAME_DATA.STARTER_COLLECTIONS[this.starterDeck] };
                this.heroDecks = { [this.heroId]: this.deck }; // новая игра — колоды заново
                this.captured = []; // завоёванные карты тоже с нуля
                this.persistMeta();
            },
            // сейв забега (sd_run): этаж, герой, золото, подземелье целиком —
            // «Продолжить» в меню поднимает его (dungeon — простые данные,
            // переживают JSON); тот же снимок кладётся в слот сохранения
            saveRun() {
                globalThis.GAME_META.saveRun(this.runSnapshot());
            },
            runSnapshot() {
                return {
                    floor: this.run.floor,
                    cave: this.run.cave,
                    floors: { ...this.run.floors },
                    heroId: this.heroId,
                    starterId: this.starterId, // стартовый герой не теряется
                    starterDeck: this.starterDeck || null, // W370: выбранная колода
                    elem: this.elem,
                    hero: { hp: this.hero.hp, maxHp: this.hero.maxHp },
                    gold: this.gold,
                    days: this.days || 0, // дни открытого мира (W60)
                    compass: this.compass || 0, // Лучевые компасы (W233)
                    equip: JSON.parse(JSON.stringify(this.equip)), // снаряжение (W253)
                    // ресурсы стихий/бустеры (W40) и побочные квесты ратуши
                    resources: { ...this.resources },
                    boosters: { ...this.boosters },
                    worldSideQ: this.world.sideQuests
                        ? JSON.parse(JSON.stringify(this.world.sideQuests)) : null,
                    dungeon: this.dungeon ? JSON.parse(JSON.stringify(this.dungeon)) : null,
                    dungeonStates: JSON.parse(JSON.stringify(this.dungeonStates || {})),
                    cityStates: JSON.parse(JSON.stringify(this.cityStates || {})),
                    cityOut: this.cityOut || null,
                    // незавершённый бой и недоигранный драфт продолжаются
                    // при возврате в игру (W140, просил юзер)
                    battleSave: this.battleSave || null,
                    // W266 (юзер): этап «Боёв» Арены — очередь боёв, ставка
                    // и итоги сыгранных; бой очереди — в battleSave каждый
                    // полуход (arenaWatch): перезапуск не переставит фаворита
                    watch: this.watch ? JSON.parse(JSON.stringify(this.watch)) : null,
                    draft: this.draft ? JSON.parse(JSON.stringify(this.draft)) : null,
                    worldPos: this.world.heroPos,
                    worldOut: this.world.out,
                    worldOutCave: this.world.outCave || null,
                    // бродячие отряды: жив/мёртв и позиции (геометрия — из сида)
                    worldWander: this.world.wander
                        ? JSON.parse(JSON.stringify(this.world.wander)) : null,
                    // W229: убитые мировые драконы и отложенное прощание
                    // (дракон остаётся на карте после боя до диалога)
                    worldBossKilled: this.world.bossKilled
                        ? { ...this.world.bossKilled } : null,
                    worldBossFarewell: this.world.bossFarewell || null,
                    // W396: налёты Шестиглавого — сожжённые города, пожар,
                    // победа/поражение (sixHead.js); сам он — в worldWander
                    worldSix: this.world.six
                        ? JSON.parse(JSON.stringify(this.world.six)) : null,
                    // W287: непоказанная правда Таннара переживает перезапуск
                    // (игрок мог выйти прямо на экране награды)
                    tannarTruth: !!this.tannarTruth,
                    tannarTruthDone: !!this.tannarTruthDone,
                    sliderHintDone: this.sliderHintDone === true, // W353
                    // W233: вход «Путь звезды» (клетка-якорь, ставится раз
                    // за забег при открытии квеста q8)
                    worldStarGate: this.world.starGate
                        ? { ...this.world.starGate } : null,
                    // дикие враги: уровень видов (победы над одноимёнными
                    // усиливают всех — W29); составы колод — в worldWander
                    worldWild: this.world.wildLevel
                        ? JSON.parse(JSON.stringify(this.world.wildLevel)) : null,
                    // стартовый город новой игры и вход в него (W67, юзер):
                    // жёлтое свечение — пока герой не зайдёт в него
                    worldStartCity: this.world.startCity || null,
                    worldStartCitySeen: !!this.world.startCitySeen,
                    // глобальная карта: сейв хранит только сид — карта
                    // регенерируется детерминированно (worldGen.js)
                    worldSeed: this.world.seed,
                    // W176 (юзер): туман войны — открытые клетки мира
                    // (компактная строка рядов), переживает перезапуск
                    worldFog: typeof this.world.fog === "string"
                        ? this.world.fog : null,
                    // W182: обнаруженные наблюдательные башни (ключ «gx:gy»)
                    worldTowers: this.world.towers
                        ? JSON.parse(JSON.stringify(this.world.towers)) : null,
                    // W199: подобранные кучки золота (ключ «gx:gy»)
                    worldGoldTaken: this.world.goldTaken
                        ? { ...this.world.goldTaken } : null,
                    // W200: собранные ресурсы стихий (ключ «gx:gy»)
                    worldResTaken: this.world.resTaken
                        ? { ...this.world.resTaken } : null,
                    // W254: дома алхимика со сваренным зельем (ключ «gx:gy»)
                    worldAlch: this.world.alch ? { ...this.world.alch } : null,
                    // W264: вскрытые Тайники древних (ключ «gx:gy» → артефакт)
                    worldCaches: this.world.caches ? { ...this.world.caches } : null,
                    // W436: отработавшие мастерские (ключ «gx:gy» → новая вещь)
                    worldEnch: this.world.ench ? { ...this.world.ench } : null,
                    // W220: открытые двухцветные подземелья
                    worldCavesOpen: this.world.cavesOpen
                        ? { ...this.world.cavesOpen } : null,
                    quests: this.quests ? {
                        active: this.quests.active,
                        done: { ...(this.quests.done || {}) },
                        announced: !!this.quests.announced,
                        pending: this.quests.pending || null,
                        // прогресс (счётчик диких побед, чек-лист «Дно») —
                        // W31: прежде не писался и терялся при перезапуске
                        progress: { ...(this.quests.progress || {}) },
                        // W229: финальная «Звезда» ждёт конца цепочки Глома
                        finalPending: !!this.quests.finalPending,
                        // W233: окно нового задания ещё не показано
                        notice: this.quests.notice || null,
                    } : null,
                };
            },
            // ── Слоты сохранений (W228, юзер): сохранить/перезаписать один
            // из 10 слотов и загрузить его. Сохраняться можно в мире, городе
            // и подземелье (экран слотов из их настроек); в бою и из главного
            // меню — нельзя (кнопка объясняет почему, settingsScene)
            // Сохранить текущую игру в слот n (занятый — перезапись; спрос
            // подтверждения — на экране слотов). Сначала штатный автосейв —
            // «Продолжить» и слот совпадают. true — записано
            saveSlot(n) {
                if (!this.live) return false;
                this.saveRun();
                this.persistMeta();
                return globalThis.GAME_META.writeSlot(n, {
                    info: this.slotInfo(),
                    run: this.runSnapshot(),
                    meta: globalThis.GAME_META.metaRecord(this.collection, this.deck, this.metaExtra()),
                });
            },
            // Подпись слота для экрана сохранений: герой, где он (мир — зона
            // стихии под ногами; город — имя с карты; подземелье — данж и
            // этаж), день, золото, жизни, размер колоды. Тексты собираются
            // при показе (язык мог смениться), имя города — как на карте
            slotInfo() {
                const info = { hero: this.heroId, day: this.days || 0, gold: this.gold || 0,
                    hp: this.hero.hp, maxHp: this.hero.maxHp, deck: this.deck.length };
                const d = this.dungeon, m = this.world && this.world.map;
                if (d && d.city) {
                    info.place = "city";
                    info.elem = d.elem;
                    info.cap = !!d.isCapital;
                    if (d.exitTown && d.exitTown.name) info.name = d.exitTown.name; // world.js enterCity
                } else if (d) {
                    info.place = "dungeon";
                    info.cave = d.cave;
                    info.floor = d.floor;
                } else {
                    info.place = "world";
                    const hp = this.world && this.world.heroPos;
                    if (m && m.zone && hp) { // клетка мира — 32 px (world.js TS)
                        const z = m.zone[Math.floor(hp.y / 32) * m.w + Math.floor(hp.x / 32)];
                        if (z !== undefined) info.elem = globalThis.GAME_WORLDGEN.ELEMS[z];
                    }
                }
                return info;
            },
            // Снимок в файл save.json в корне игры (Shift+«Сохранить»):
            // тот же формат, что у слота, но вместо localStorage — файл.
            // Сначала штатный автосейв, как у saveSlot. true — записано
            saveFile() {
                const SF = globalThis.GAME_SAVE_FILE;
                if (!this.live || !SF) return Promise.resolve(false);
                this.saveRun();
                this.persistMeta();
                const text = globalThis.GAME_META.encodeSave({
                    info: this.slotInfo(),
                    run: this.runSnapshot(),
                    meta: globalThis.GAME_META.metaRecord(this.collection, this.deck, this.metaExtra()),
                });
                if (!text) return Promise.resolve(false);
                return Promise.resolve(SF.write(text))
                    .then((r) => !!(r && r.ok), () => false);
            },
            // Загрузка слота n: забег и мета сначала ложатся на диск автосейвом
            // (F5/«Продолжить» поднимут загруженную игру), затем применяются к
            // G — как при «Продолжить». Из боя бой бросается БЕЗ снапшота:
            // иначе выход арены записал бы старый бой поверх загруженного
            // забега. Возвращает false, если слот пуст или повреждён
            loadSlot(n) {
                const s = globalThis.GAME_META.readSlot(n);
                return s ? this.applySave(s) : false;
            },
            // Загрузка из файла save.json (Shift+«Загрузить») — сразу, без
            // экрана слотов; возвращает Promise<boolean>
            loadFile() {
                const SF = globalThis.GAME_SAVE_FILE;
                if (!SF) return Promise.resolve(false);
                return Promise.resolve(SF.read())
                    .then((r) => {
                        if (!r || !r.ok || typeof r.data !== "string") return false;
                        const s = globalThis.GAME_META.decodeSave(r.data);
                        return s ? this.applySave(s) : false;
                    }, () => false);
            },
            // применить снимок из слота/файла к G (общий путь загрузки)
            applySave(s) {
                if (!s || !s.run) return false;
                if (scenes.current === "arena") arenaScene.api.dropBattle();
                globalThis.GAME_META.restoreRun(s.run, s.meta);
                const ms = buildMetaState(s.meta);
                this.deck = ms.deck;
                this.collection = ms.collection;
                this.heroDecks = ms.heroDecks;
                this.captured = ms.captured;
                this.heroId = ms.heroId;
                this.starterId = ms.starterId;
                this.starterDeck = ms.starterDeck;
                applySavedRun(s.run);
                this.heroDecksOf(); // W407: G.deck и heroDecks[heroId] — один массив
                return true;
            },
            // поражение в бою: случайная карта колоды теряется НАВСЕГДА
            // (просил юзер — вместо сброса забега). Списывается и из
            // коллекции, иначе редактор колоды вернул бы её бесплатно.
            // Возвращает id потерянной карты или null, если колода пуста.
            loseCard() {
                if (!this.deck.length) return null;
                const id = this.deck.splice((Math.random() * this.deck.length) | 0, 1)[0];
                if (this.collection[id]) this.collection[id] = Math.max(0, this.collection[id] - 1);
                this.persistMeta(); // колода активного героя — она же G.deck
                return id;
            },
            // минимум колоды там, где игрок сейчас (редактор колоды; W436 —
            // и окно снаряжения): открытый мир и ГОРОД живут по DECK_MIN = 12
            // (стартовые колоды; город — мирная сцена мира, а не данж — W32
            // юзер: «16 карт+ — правило для подземелья»), подземелья требуют
            // свои 16+ этаж (dataCards.caveDeckFor). W136: минимум колоды
            // ГЕРОЯ (heroesData.deckMin — у «Акралона» 42) перекрывает, если больше
            deckMinNow() {
                const D = globalThis.GAME_DATA;
                const heroMin = (D.HEROES[this.heroId] || D.HEROES.gorbag).deckMin || 0;
                return Math.max(heroMin, this.dungeon && !this.dungeon.city
                    ? D.caveDeckFor(this.run && this.run.cave, this.run && this.run.floor ? this.run.floor : 1)
                    : D.DECK_MIN);
            },
            // Итог поражения после потери карты (просил юзер): колода меньше
            // минимума этажа — «deck» (запереть игрока в редакторе колоды
            // до сбора минимума); набрать минимум нельзя даже из коллекции
            // (сумма карт доступных стихий всех героев игрока — коллекция
            // общая и уже включает копии в колодах) — «newGame», проигрыш;
            // иначе «dungeon» — обычный реванш.
            lossAftermath() {
                const D = globalThis.GAME_DATA;
                // минимум контекста боя (просил юзер): открытый мир — 12
                // (стартовые колоды), подземелье — 15+этаж (вход 16)
                const min = this.worldFrom ? D.deckMinFor(1)
                    : D.caveDeckFor(this.run && this.run.cave, this.run && this.run.floor ? this.run.floor : 1);
                if (this.deck.length >= min) return "dungeon";
                const heroes = [this.starterId, ...(this.captured || [])];
                const reach = heroes.some((h) => {
                    const elems = (D.HEROES[h] || D.HEROES.gorbag).elems;
                    let n = 0;
                    for (const id in this.collection)
                        if (this.collection[id] > 0 && D.CARDS[id]
                            && elems.includes(D.CARDS[id].elem)) n += this.collection[id];
                    return n >= min;
                });
                return reach ? "deck" : "newGame";
            },
        };
        G.heroDecksOf(); // W407: после меты из JSON — deck и heroDecks[heroId] один массив
        // ── Ховер-увеличение карточки героя в HUD (просил юзер) ────────────
        // Зона наведения — исходное место карточки (hitArea держателя не
        // едет, нет дребезга на границе), сам спрайт плавно растёт до
        // натурального размера текстуры (scale 1, 230×338) и уменьшается
        // обратно. bigX/bigY — позиция увеличенного спрайта относительно
        // держателя (подгон, чтобы карточка не вылезала за экран).
        const hoverAnims = [];
        app.ticker.add(() => {
            for (let i = hoverAnims.length - 1; i >= 0; i--) {
                const a = hoverAnims[i];
                if (a.sp.destroyed) { hoverAnims.splice(i, 1); continue; }
                const tgt = a.on ? a.big : a.base;
                if (a.sp.x === tgt.x && a.sp.y === tgt.y && a.sp.scale.x === tgt.s) continue;
                a.sp.position.set(a.sp.x + (tgt.x - a.sp.x) * 0.22,
                    a.sp.y + (tgt.y - a.sp.y) * 0.22);
                a.sp.scale.set(a.sp.scale.x + (tgt.s - a.sp.scale.x) * 0.22);
                if (Math.abs(tgt.x - a.sp.x) < 0.5 && Math.abs(tgt.y - a.sp.y) < 0.5
                    && Math.abs(tgt.s - a.sp.scale.x) < 0.004) {
                    a.sp.position.set(tgt.x, tgt.y);
                    a.sp.scale.set(tgt.s);
                    if (!a.on) a.back(); // сжатие досчиталось — слой вернуть
                }
            }
        });
        const heroHover = (holder, sp, bigX, bigY) => {
            const a = {
                sp,
                holder,
                base: { x: sp.x, y: sp.y, s: sp.scale.x },
                big: { x: bigX, y: bigY, s: 1 },
                on: false,
                z: -1, // слой держателя до увеличения
                back() { // держатель обратно в свой слой
                    if (a.z >= 0 && !holder.destroyed && holder.parent) {
                        holder.parent.addChildAt(holder,
                            Math.min(a.z, holder.parent.children.length - 1));
                        a.z = -1;
                    }
                },
            };
            holder.eventMode = "static";
            holder.on("pointerover", () => {
                a.on = true;
                // увеличенная карточка — поверх всего своего слоя (просил
                // юзер: карта врага наезжала на полоску хп базы и пряталась
                // под ней)
                if (a.z < 0 && holder.parent) {
                    a.z = holder.parent.getChildIndex(holder);
                    holder.parent.addChild(holder);
                }
            });
            holder.on("pointerout", () => {
                a.on = false;
                // курсор ушёл до начала роста (карточка в базовом размере,
                // тикеру нечего досчитывать) — слой вернуть сразу
                if (sp.x === a.base.x && sp.y === a.base.y && sp.scale.x === a.base.s) a.back();
            });
            hoverAnims.push(a);
        };

        const ctx = {
            app, world, ECS, COMPONENTS, DATA, worldContainer, addSystem,
            assets, uiTex, scheduler, input, camera, characters, charInput,
            heroSheet: heroSheets.strength, heroSheets, creatureSheets, G, ui, audio, collide,
            worldSheets, // нарезки листов местности images/tiles (карта мира)
            treeTex,     // спрайты деревьев images/tiles/trees (лесные массивы)
            decoTex,     // декор местности images/deco/<стихия> (W204)
            roadsTex,    // тайлы дорог images/tiles/roads.png (11 видов)
            moatsTex,    // тайлы мостов images/tiles/moats.png (11 видов)
            moatsCityTex, // мосты городов moats_64.png (64px, 1:1)
            swampCitySheet, // болота городов Тлена swamp_64.png (64px, 1:1; W257)
            mountainTex, // горы images/tiles/montain/<стихия> (слой объектов, W393)
            caveTex,     // входы подземелий images/objects/dungeons/<id> (W210)
            towerTex,    // башни мира images/objects/towers/<стихия>{,_flag} (W225)
            alchTex,     // дома алхимика мира images/objects/alchemy/<стихия> (W254)
            cacheTex,    // Тайники древних images/objects/cache/<стихия>[_open] (W264)
            enchTex,     // Мастерские зачарователя images/objects/enchanter/<стихия>[_item] (W436)
            goldPileTex, // кучки золота мира images/resources/gold_pile.png
            starGateTex, // вход «Путь звезды» images/objects/star_gate.png (W233)
            cityTex,     // спрайты городов мира images/sities/<стихия>/{0,1}
            sfx: gameSfx,   // ctx.sfx() — клик UI (step); ctx.sfx("chpoc") — событие
            music: gameMusic, // музыка сцены: "menu" | "world" | "dungeon" | "battle"
            footstep: footstepTick, // шаги героя: сцены тикают позицией героя
            heroHover,        // ctx.heroHover(держатель, спрайт, bigX, bigY)
            applySavedRun,    // подъём забега из сейва — меню «Продолжить» (W64)
            questModal: 0,    // открыт модальный квест-диалог (мир/подземелье стоят)
        };

        const scenes = createScenes({ addSystem });
        ctx.scenes = scenes;
        const t = (k, v) => GAME_LOC.t(k, v);

        // Поднять забег из сейва (sd_run или слота сохранения) в G и
        // продолжить игру: герой внутри пещер — в подземелье, иначе — в
        // открытый мир. Одно место для «Продолжить» в меню и загрузки
        // слота (G.loadSlot).
        function applySavedRun(r) {
            // бой продолжается с места выхода (W140, юзер): снапшот несёт
            // и контекст врага/драфта — арена поднимет бой прямо из него;
            // снапшота нет — гасим ссылки на врага и накопленные награды
            // W266 (юзер): этап «Боёв» Арены продолжается — очередь со
            // ставкой из сейва; номер боя — по числу записанных итогов (бой,
            // итог которого записан, не переигрывается). Снимок полухода
            // годится только своему бою очереди
            G.watch = r.watch || null;
            if (G.watch) {
                G.watch.i = G.watch.results.length;
                G.watch.leaving = false;
            }
            const bsW = r.battleSave && r.battleSave.B && r.battleSave.mid === "watch"
                && G.watch && r.battleSave.watch === G.watch.i ? r.battleSave : null;
            if (bsW) {
                G.battleSave = bsW;
                G.activeEnemy = null;
                G.draft = r.draft || null;
                G.draftBattle = false;
                G.worldFrom = false;
            } else if (r.battleSave && r.battleSave.B && r.battleSave.activeEnemy) {
                G.battleSave = r.battleSave;
                G.activeEnemy = r.battleSave.activeEnemy;
                G.draft = r.battleSave.draft || null;
                G.draftBattle = !!r.battleSave.draftBattle;
                G.worldFrom = !!r.battleSave.worldFrom;
            } else {
                G.battleSave = null;
                G.activeEnemy = null;
                G.draft = r.draft || null; // недоигранный драфт — из сейва (W140)
                G.draftBattle = false;
                G.worldFrom = false;
            }
            G.battle = null;
            G.rewardDeck = null;
            G.rewardDraft = false;
            G.rewardAll = false;
            // W287: правда Таннара — награда могла быть уже забрана
            G.tannarTruth = r.tannarTruth === true;
            G.tannarTruthDone = r.tannarTruthDone === true;
            G.sliderHintDone = r.sliderHintDone === true; // W353
            G.live = true;
            G.hero = { hp: r.hero.hp, maxHp: r.hero.maxHp };
            G.gold = r.gold || 0;
            G.days = r.days || 0;
            G.compass = r.compass || 0; // Лучевые компасы (W233)
            G.equip = r.equip; // снаряжение (W253)
            // ресурсы стихий/бустеры (W40)
            G.resources = r.resources;
            G.boosters = r.boosters;
            G.elem = r.elem;
            G.heroId = r.heroId;
            G.starterId = r.starterId;
            G.starterDeck = r.starterDeck || G.starterDeck || null;
            // этажи поднимаются как есть; архив адресуется «данж:этаж»
            G.dungeon = r.dungeon || null;
            G.dungeonStates = {};
            for (const k in (r.dungeonStates || {})) {
                const st = r.dungeonStates[k];
                if (!st) continue;
                G.dungeonStates[st.cave + ":" + st.floor] = st;
            }
            // dungeon: null — герой в открытом мире. Архивный этаж
            // «run.cave:run.floor» вместо него НЕ подставлять (баг W216:
            // после выхода из данжа этот этаж лежит в архиве, и сейв из
            // мира поднимался в подземелье)
            if (G.dungeon && !G.dungeon.city)
                G.dungeonStates[G.dungeon.cave + ":" + G.dungeon.floor] = G.dungeon;
            if (G.dungeon)
                // «Продолжить» ставит героя к прибытию у лестницы: без
                // остывание — мгновенный подъём на этаж выше (остальные
                // пути входа ставят его же: world.js, спуск dungeon.js)
                G.dungeon.ladderCoolMs = 2000;
            // недоигранный драфт (W140) продолжается у СВОЕЙ карты сокровищ:
            // объект расходован/этаж сменился — драфт гасим (objIdx −1 —
            // прямой заход без объекта из тестов, его не трогаем)
            if (G.draft && G.draft.objIdx >= 0 && (!G.dungeon || !G.dungeon.objects
                || !G.dungeon.objects[G.draft.objIdx]
                || G.dungeon.objects[G.draft.objIdx].type !== "map")) G.draft = null;
            // города (W30; W424 — ключ «стихия|роль:gx:gy» по флагам
            // состояния и якорю города exitTown: у каждого города свой магазин)
            G.cityStates = {};
            for (const k in (r.cityStates || {})) {
                const st = r.cityStates[k];
                if (!st) continue;
                const et = st.exitTown || { gx: 0, gy: 0 };
                G.cityStates[globalThis.GAME_CITY.cityKey(st.elem,
                    st.isCapital, st.homeCity, et.gx, et.gy)] = st;
            }
            G.cityOut = r.cityOut || null;
            // глубина у каждого подземелья своя; активное — где герой
            G.run.floor = r.floor;
            G.run.cave = G.dungeon ? G.dungeon.cave : r.cave;
            // глубины всех данжей каталога: новые подземелья не должны
            // терять прогресс при «Продолжить»
            const caveIds = Object.keys(globalThis.GAME_DATA.CAVES);
            G.run.floors = Object.fromEntries(
                caveIds.map((c) => [c, r.floors[c] || 1]));
            // глобальная карта: сид из сейва восстанавливает ту же карту
            // (детерминированная генерация — worldGen.js)
            G.world = {
                seed: r.worldSeed,
                // W176: открытые клетки тумана войны (нет в старом сейве —
                // мир откроется заново вокруг героя)
                fog: typeof r.worldFog === "string" ? r.worldFog : null,
                // W182: обнаруженные башни (нет в старом сейве — башни
                // сработают заново при подходе)
                towers: r.worldTowers || null,
                // W199: подобранные кучки золота (нет в старом сейве —
                // подобранное появится заново, совместимость не ведётся)
                goldTaken: r.worldGoldTaken || null,
                // W200: собранные ресурсы стихий (нет в старом сейве —
                // собранное появится заново, совместимость не ведётся)
                resTaken: r.worldResTaken || null,
                // W254: дома алхимика со сваренным зельем
                alch: r.worldAlch || {},
                // W264: вскрытые Тайники древних
                caches: r.worldCaches || {},
                // W436: отработавшие Мастерские зачарователя
                ench: r.worldEnch || {},
                // W220: открытые двухцветные подземелья (плата уже внесена)
                cavesOpen: r.worldCavesOpen || null,
                heroPos: r.worldPos || null,
                out: !!r.worldOut,
                // W60: вход КАКОГО данжа ждать при out (сейв хранит)
                outCave: r.worldOutCave || null,
                // отряды: жив/мёртв и позиции
                wander: r.worldWander || null,
                // W229: убитые драконы и отложенное прощание (дракон жив
                // на карте до диалога после награды)
                bossKilled: r.worldBossKilled || null,
                bossFarewell: r.worldBossFarewell || null,
                // W396: налёты Шестиглавого
                six: r.worldSix || null,
                // W233: вход «Путь звезды»
                starGate: r.worldStarGate || null,
                // стартовый город новой игры и вход в него (W67, юзер):
                // старые сейвы поля не имеют (null) — свечение им не показывается
                startCity: r.worldStartCity || null,
                startCitySeen: !!r.worldStartCitySeen,
                // дикие враги: уровень видов (победы над одноимёнными
                // усиливают всех — W29)
                wildLevel: r.worldWild || null,
                // побочные квесты ратуши (W40)
                sideQuests: r.worldSideQ || null,
                map: null,
            };
            // сюжетная линия забега
            G.quests = globalThis.GAME_QUESTS.revive(r.quests);
            // снапшот боя (W140) — сразу в арену: бой продолжается с того
            // же места; иначе — с середины этажа в подземелье, из пещер —
            // в открытый мир (решает ОТФИЛЬТРОВАННОЕ состояние, не сейв).
            // Переход в текущую сцену — транзитом floorSwap (сцены не
            // умеют перезаходить в себя)
            // W266: все бои этапа Арены сыграны до выхода (закрыл на окне
            // итога) — этап подводится здесь: итоги в сетку, награда по
            // ставке; окно «Бои» откроется при входе в город (takePending)
            if (G.watch && G.watch.i >= G.watch.queue.length)
                globalThis.GAME_CUP.stageDone(G);
            const target = G.battleSave || G.watch ? "arena"
                : (G.dungeon ? "dungeon" : "world");
            if (scenes.current === target) {
                floorSwap.next = target;
                scenes.go("floorSwap");
            } else scenes.go(target);
        }
        // ── Сцены «Меню» и «Выбор героя» — menuScene.js (W64) ─────────────
        globalThis.GAME_MENU_SCENE.createMenuScene(ctx);

        // ── Открытый мир, подземелье, арена, колода, награда, настройки ──
        const worldScene = GAME_WORLD.createWorldScene(ctx);
        scenes.add("world", worldScene);
        // транзит между этажами: сцены не умеют перезаходить в себя
        // (createScenes игнорирует go() в текущую), лестница наверх ходит
        // этажами через этот ретранслятор. next — целевая сцена транзита
        // (по умолчанию подземелье; загрузка слота из настроек подставляет
        // и мир), после прогона сбрасывается обратно
        const floorSwap = {
            next: "dungeon",
            enter() { const to = this.next; this.next = "dungeon"; scenes.go(to); },
        };
        scenes.add("floorSwap", floorSwap);
        const dungeonScene = GAME_DUNGEON.createDungeonScene(ctx);
        scenes.add("dungeon", dungeonScene);
        const arenaScene = GAME_ARENA.createArenaScene(ctx);
        scenes.add("arena", arenaScene);
        const deckScene = GAME_DECK.createDeckScene(ctx);
        scenes.add("deck", deckScene);
        const rewardScene = GAME_REWARD.createRewardScene(ctx);
        scenes.add("reward", rewardScene);
        const draftScene = GAME_DRAFT.createDraftScene(ctx);
        scenes.add("draft", draftScene);
        const settingsScene = GAME_SETTINGS_SCENE.createSettingsScene(ctx);
        scenes.add("settings", settingsScene);
        const onlineScene = GAME_ONLINE.createOnlineScene(ctx); // W446
        scenes.add("online", onlineScene);

        // ── Конец кадра: планировщик после сцен, ввод в самом конце ────────
        addSystem((ticker) => {
            scheduler.update(ticker.deltaMS);
            input.endFrame();
        });

        // ── Хендл для консоли и автотестов ─────────────────────────────────
        window.__GAME = {
            scenes, G, ui, app, loc: GAME_LOC,
            dungeon: dungeonScene, arena: arenaScene, world: worldScene,
            arenaApi: arenaScene.api, deckApi: deckScene.api,
            rewardApi: rewardScene.api, settingsApi: settingsScene.api,
            draftApi: draftScene.api, worldApi: worldScene.api,
            onlineApi: onlineScene.api,
            // тест-хук W22: активные следы кликов (кольцо + точки пути)
            clickFxs: () => (ctx.__clickFxs
                ? [...ctx.__clickFxs].map((f) => ({ ...f })) : []),
            questApi: {
                state: () => globalThis.GAME_QUESTS.stateOf(G),
                dialog: () => globalThis.GAME_QUESTS.dialogInfo(),
                tap: () => globalThis.GAME_QUESTS.tap(),
                tapDecline: () => globalThis.GAME_QUESTS.tapDecline(),
                tapDragon: (which) => globalThis.GAME_QUESTS.tapDragon(which),
                modal: () => (ctx.questModal || 0) > 0,
                close: () => globalThis.GAME_QUESTS.forcedClose(ctx),
                review: () => globalThis.GAME_QUESTS.showReview(ctx),
                // W402: посмотреть речь хозяина подземелья без прохождения
                // (gob|grw|wis|dec|hon|tim), из мира или подземелья
                bossTalk: (cave) => globalThis.GAME_QUESTS.bossTalk(ctx, cave),
            },
            audio: {
                track: () => audio.status().track,
                status: () => audio.status(),
                sfxCounts: () => ({ ...sfxCounts }),
            },
            toScreen: (x, y) => ({ x: ui.x + x * ui.scale.x, y: ui.y + y * ui.scale.y }),
            // W257 (пробы): лист болот городов Тлена swamp_64.png
            swampSheet: (raw) => (raw ? swampCitySheet : swampCitySheet ? { n: swampCitySheet.textures.length,
                w: swampCitySheet.textures[0].width, h: swampCitySheet.textures[0].height,
                ts: swampCitySheet.ts } : null),
            // W253: снаряжение — окно мира/подземелья, модальность, текстуры
            // медальона/шестерёнки (поиск кнопок HUD) и подъём забега из снимка
            equipApi: {
                modal: () => ctx.questModal || 0,
                win: () => globalThis.GAME_EQUIP.current(),
                tex: (name) => uiTex(name),
                restore: (r) => applySavedRun(r),
            },
            test: {
                COMPONENTS,
                setHeroPos(x, y) {
                    const id = dungeonScene.heroId();
                    if (id === null) return false;
                    COMPONENTS.positionX[id] = x;
                    COMPONENTS.positionY[id] = y;
                    return true;
                },
            },
            stats: () => ({
                scene: scenes.current,
                hero: { ...G.hero }, floor: G.run.floor, gold: G.gold,
                heroId: G.heroId, elem: G.elem, cave: G.run.cave,
                starterId: G.starterId, starterDeck: G.starterDeck || null,
                resources: { ...G.resources },
                boosters: { ...G.boosters },
                sideQuests: globalThis.GAME_SIDEQ
                    ? globalThis.GAME_SIDEQ.stateOf(G) : null,
                quests: globalThis.GAME_QUESTS.stateOf(G),
                // герои: активный, завоёванные карты, колоды по героям
                heroes: {
                    captured: [...G.captured],
                    decks: Object.fromEntries(
                        Object.entries(G.heroDecksOf()).map(([k, v]) => [k, v.length])),
                },
                floors: { ...(G.run.floors || {}) },
                heroPos: (() => {
                    // герой живёт в подземелье или открытом мире (сцена)
                    const ids = [dungeonScene.heroId(), worldScene.heroId()];
                    const id = ids.find((v) => v !== null && v !== undefined);
                    return id !== undefined && id !== null
                        ? { x: COMPONENTS.positionX[id], y: COMPONENTS.positionY[id] } : null;
                })(),
                lang: GAME_LOC.lang,
                deck: { size: G.deck.length, cards: [...G.deck] },
                collection: { ...G.collection },
                settings: { ...G.settings },
                dungeon: G.dungeon ? {
                    cave: G.dungeon.cave || "gob",
                    enemies: G.dungeon.enemies.filter((e) => e.alive).length,
                    bossDead: G.dungeon.bossDead,
                    floors: Object.keys(G.dungeonStates || {}).map(Number), // посещённые этажи
                    // объекты комнат: тип/собрано + открытое окно
                    objects: (G.dungeon.objects || []).map((o) => ({
                        type: o.type, taken: !!o.taken,
                    })),
                    win: G.dungeon.win && G.dungeon.objects && G.dungeon.objects[G.dungeon.win.idx]
                        ? G.dungeon.objects[G.dungeon.win.idx].type : null,
                } : null,
                world: {
                    heroPos: G.world.heroPos ? { ...G.world.heroPos } : null,
                    out: !!G.world.out,
                    seed: G.world.seed ?? null,
                    pois: G.world.map ? G.world.map.pois.length : 0,
                },
                battle: G.battle ? arenaScene.api.state() : null,
                error: window.__gameError || null,
            }),
            ready: true,
        };
        // W223: тени считаются по пикселям листа (shadows.js) — замер
        // ~10 мс на лист при первом показе. Заранее, по листу в простое:
        // первый вход в мир и первый призыв существа без рывка
        {
            const warm = [...new Set([...Object.values(heroSheets),
                ...Object.values(creatureSheets)])]
                .map((sh) => sh.animations && sh.animations.walk_front
                    && sh.animations.walk_front[0])
                .filter(Boolean);
            const idle = window.requestIdleCallback || ((f) => setTimeout(f, 50));
            const step = () => {
                const t = warm.shift();
                if (!t) return;
                globalThis.GAME_SHADOWS.fit(t, "");
                idle(step);
            };
            idle(step);
        }
        // Меню — когда заставка доиграла или пропущена: экран в этот миг
        // чёрный, затем оверлей растворяется поверх меню. Сцену могли уже
        // выбрать (консоль, скрипт после __GAME.ready) — меню не навязываем
        globalThis.GAME_NET.flush(); // добытое без связи — на аккаунт онлайна (W448)
        await intro.done;
        if (!scenes.current) scenes.go("menu");
        intro.reveal();
        say("");
        boot.remove();
        console.log("[game] готово:", window.__GAME.stats());
    } catch (err) {
        if (intro) intro.abort(); // ошибка бута должна быть видна, не под роликом
        say("Ошибка загрузки: " + (err && err.message));
        window.__gameError = String((err && err.stack) || err);
        console.error(err);
    }
})();
