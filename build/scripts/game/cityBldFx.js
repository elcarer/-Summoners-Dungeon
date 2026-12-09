// ЖИВЫЕ ЗДАНИЯ ГОРОДОВ (W231, юзер: «сделай здания в городах
// анимированными, по принципу как ты проанимировал подземелья и города в
// открытом мире») → GAME_CITYFX.BLD. Грузится ПОСЛЕ worldCityFx.js (движок:
// decorate/tick, вырезы, карты свечения, частицы), до dungeon.js.
//
// Арт зданий юзера images/buildings/<стихия>/<file>.png (384×320, ратуша
// 384×448; W211; арена столицы W256 — 512×448) НЕ правится: анимация
// кладётся поверх спрайта по таблице
// BLD[стихия][тип здания] (типы — каталог city.js CITY_BLD_CATALOG).
// Единицы — как в worldCityFx.js: точки, рамки, радиусы glow, высота
// огня и размахи флагов/знамён — пиксели АРТА (на сцене ×0.5);
// скорости, разлёт, радиусы клубов дыма и облёты птиц — пиксели СЦЕНЫ.
// Поля видов — шапка таблиц ART/CAVE в worldCityFx.js. Новый эффект —
// строка здесь (координаты — с крупного плана арта, 0,0 — левый верх).
// Нарисованный дым над трубами стёрт (erase any — рамка строго НАД трубой)
// и заменён живым; пламя — pixelfx fire/beacon смешиванием add поверх
// нарисованного огня.
(function () {
    const CFX = globalThis.GAME_CITYFX;
    if (!CFX) return;
    // тёплый свет окон и фонарей
    const WARM = 0xffc864, LAMP = 0xffe27a;
    // листва Роста, бабочки
    const GREENS = [0x4f8f2a, 0x7cb83a, 0xb8cf4a];
    const BFLY = [0xffffff, 0xffd84a, 0xffa0c8];
    // дым и пар
    const smoke = (x, y, c, o) => ({ fx: "smoke", x, y, n: 8, c, a: 0.45, r0: 2.5, r1: 8,
        life: 4.5, rise: 9, wind: 4, ...o });
    const lamp = (x, y, r, o) => ({ fx: "glow", x, y, r, c: WARM, mode: "lamp", a: 0.5, ...o });

    Object.assign(CFX.BLD, {
        // ── СИЛА: гоблинский военный лагерь ─────────────────────────────
        strength: {
            // длинный дом вождя: факелы у дверей, алые знамёна на шестах,
            // глазницы бараньего черепа тлеют
            townHall: [
                { fx: "fire", x: 52, y: 351, h: 22, w: 1.3, lr: 26, la: 0.4, emb: 3 },
                { fx: "fire", x: 175, y: 373, h: 22, w: 1.3, lr: 26, la: 0.4, emb: 3 },
                { fx: "banner", rect: [7, 283, 46, 348], pred: "red", gap: 4, pad: 1, amp: 2.5, per: 3.1 },
                { fx: "banner", rect: [224, 311, 257, 378], pred: "red", gap: 4, pad: 1, amp: 2.5, per: 3.4 },
                { fx: "glow", x: 115, y: 250, r: 5, c: 0xff3a1a, mode: "ghost", a: 0.85, per: 5.2, ph: 0 },
                { fx: "glow", x: 133, y: 250, r: 5, c: 0xff3a1a, mode: "ghost", a: 0.85, per: 5.2, ph: 0 },
            ],
            // рынок под шатром: вымпел на шесте, факел у края
            shop: [
                { fx: "flag", rect: [190, 26, 280, 66], amp: 4 },
                { fx: "fire", x: 352, y: 175, h: 22, w: 1.3, lr: 26, la: 0.4, emb: 3 },
            ],
            // кузница: горн пышет, угли дышат, дым из каменной трубы,
            // блик на воде в бочке
            armory: [
                { fx: "fire", x: 220, y: 224, h: 24, w: 2.2, lr: 40, la: 0.45, emb: 5 },
                { fx: "light", mode: "flicker", pred: "forge", area: [190, 180, 245, 270], a: 0.6, base: 0.35 },
                smoke(249, 42, 0x7a746c, { a: 0.5 }),
                { fx: "sparkle", area: [22, 208, 66, 226], pred: "water", n: 1, c: 0xffffff },
            ],
            // хижина трофеев: знамя колышется, у черепа на тотеме тлеют
            // глаза, над рогами кружит вороньё
            collect: [
                { fx: "banner", rect: [14, 172, 52, 242], pred: "red", gap: 4, pad: 1, amp: 2.5, per: 3.3 },
                { fx: "glow", x: 187, y: 213, r: 4, c: 0xff3a1a, mode: "ghost", a: 0.85, per: 4.6, ph: 2 },
                { fx: "glow", x: 197, y: 213, r: 4, c: 0xff3a1a, mode: "ghost", a: 0.85, per: 4.6, ph: 2 },
                { fx: "birds", x: 190, y: 26, rx: 46, ry: 8, n: 2, c: 0x2a2018, per: 9 },
            ],
            // дом Глома: дым трубы живой, под котлом огонь, котёл парит
            // и булькает зеленью
            glomHouse: [
                { fx: "erase", rect: [92, 26, 142, 65], pred: "any" },
                smoke(126, 64, 0x8e8a84, { wind: -3 }),
                { fx: "fire", x: 275, y: 291, h: 12, w: 2, lr: 24, la: 0.4, emb: 2 },
                { fx: "steam", x: 275, y: 250, n: 4, burst: 4.5, c: 0xeef6ea, a: 0.4, life: 1.8, rise: 12, r0: 1.5, r1: 4.5 },
                { fx: "motes", x: 276, y: 254, n: 3, c: 0x9dff6a, spread: 5, v: [3, 6] },
            ],
            // W256 арена (частокол): жаровни и факелы у ворот, алые знамёна
            // на шестах колышутся, вымпел над трибунами вьётся, вороньё
            arena: [
                { fx: "fire", x: 176, y: 393, h: 20, w: 1.6, lr: 32, la: 0.45, emb: 3 },
                { fx: "fire", x: 336, y: 394, h: 20, w: 1.6, lr: 32, la: 0.45, emb: 3 },
                { fx: "fire", x: 196, y: 375, h: 16, w: 1.1, lr: 20, la: 0.4, emb: 2 },
                { fx: "fire", x: 315, y: 375, h: 16, w: 1.1, lr: 20, la: 0.4, emb: 2 },
                { fx: "banner", rect: [144, 268, 172, 313], pred: "crimson", gap: 4, pad: 1, amp: 2.5, per: 3.2 },
                { fx: "banner", rect: [342, 268, 370, 313], pred: "crimson", gap: 4, pad: 1, amp: 2.5, per: 3.5 },
                { fx: "flag", rect: [296, 74, 340, 96], amp: 4 },
                { fx: "birds", x: 256, y: 56, rx: 66, ry: 9, n: 3, c: 0x2a2018, per: 10 },
            ],
        },
        // ── РОСТ: дома в живых деревьях ─────────────────────────────────
        growth: {
            // древо-ратуша: фонари в кроне и окна теплятся, зелёные знамёна
            // колышутся, светлячки, листопад
            townHall: [
                lamp(84, 124, 9), lamp(141, 127, 9), lamp(182, 106, 9), lamp(215, 122, 9),
                lamp(276, 136, 8), lamp(286, 127, 9), lamp(304, 159, 9), lamp(341, 115, 9),
                lamp(74, 160, 9), lamp(55, 190, 13, { mode: "twinkle" }), lamp(298, 202, 13, { mode: "twinkle" }),
                { fx: "glow", x: 175, y: 181, r: 18, c: LAMP, mode: "pulse", a: 0.45, per: 4.2 },
                lamp(145, 177, 8), lamp(260, 176, 9), lamp(89, 210, 9),
                { fx: "banner", rect: [55, 234, 77, 290], pred: "cloth", gap: 6, pad: 1, padY: 2, amp: 2.2, per: 3.2 },
                { fx: "banner", rect: [128, 240, 146, 292], pred: "cloth", gap: 6, pad: 1, padY: 2, amp: 2, per: 3.6 },
                { fx: "banner", rect: [205, 240, 223, 292], pred: "cloth", gap: 6, pad: 1, padY: 2, amp: 2, per: 3.4 },
                { fx: "fireflies", area: [30, 60, 350, 330], n: 9, c: 0xd8ff6a },
                { fx: "leaves", area: [40, 30, 350, 140], n: 6, cs: GREENS },
            ],
            // рынок под аркой лоз: цветы-фонари дышат светом, листопад,
            // светлячки и бабочки над прилавками
            shop: [
                { fx: "glow", x: 90, y: 135, r: 15, c: LAMP, mode: "pulse", a: 0.5, per: 3.6 },
                { fx: "glow", x: 113, y: 113, r: 11, c: LAMP, mode: "pulse", a: 0.5, per: 3.1 },
                { fx: "glow", x: 272, y: 119, r: 11, c: LAMP, mode: "pulse", a: 0.5, per: 3.4 },
                { fx: "glow", x: 295, y: 135, r: 15, c: LAMP, mode: "pulse", a: 0.5, per: 3.9 },
                { fx: "leaves", area: [40, 10, 340, 70], n: 5, cs: GREENS },
                { fx: "fireflies", area: [50, 80, 330, 250], n: 6, c: 0xd8ff6a },
                { fx: "butterflies", area: [110, 150, 290, 220], n: 2, cs: BFLY },
            ],
            // кузница в пне: горн пышет, пол перед ним в отсветах, блики на
            // воде в колоде, светлячки
            armory: [
                { fx: "fire", x: 190, y: 210, h: 20, w: 1.7, lr: 30, la: 0.45, emb: 3 },
                { fx: "glow", x: 190, y: 242, r: 30, c: 0xff8a2a, mode: "fire", a: 0.22 },
                { fx: "sparkle", area: [266, 246, 334, 264], pred: "water", n: 2, c: 0xffffff },
                { fx: "fireflies", area: [60, 150, 330, 280], n: 4, c: 0xd8ff6a },
            ],
            // домик собирателя: окно теплится, банки со светлячками мерцают,
            // янтарные кристаллы дышат, бабочки
            collect: [
                lamp(143, 165, 12),
                { fx: "glow", x: 108, y: 198, r: 10, c: 0xd8ff6a, mode: "twinkle", a: 0.55 },
                { fx: "glow", x: 116, y: 212, r: 8, c: 0xd8ff6a, mode: "twinkle", a: 0.5 },
                { fx: "glow", x: 138, y: 206, r: 10, c: 0xd8ff6a, mode: "twinkle", a: 0.55 },
                { fx: "glow", x: 165, y: 212, r: 10, c: 0xd8ff6a, mode: "twinkle", a: 0.5 },
                { fx: "glow", x: 290, y: 245, r: 22, c: 0xffb840, mode: "pulse", a: 0.4, per: 3.6 },
                { fx: "glow", x: 330, y: 214, r: 18, c: 0xffb840, mode: "pulse", a: 0.4, per: 4.3 },
                { fx: "sparkle", area: [270, 192, 346, 266], pred: "warm", n: 2, c: 0xffffff },
                { fx: "fireflies", area: [40, 150, 350, 290], n: 4, c: 0xd8ff6a },
                { fx: "butterflies", area: [80, 236, 200, 280], n: 2, cs: [0xffa040, 0xffffff] },
            ],
            // нора Глома: дым трубы живой, круглые окна теплятся,
            // светлячки, бабочки над огородом
            glomHouse: [
                { fx: "erase", rect: [66, 10, 122, 47], pred: "any" },
                smoke(106, 48, 0x9a948c, { a: 0.45, wind: -3 }),
                lamp(130, 183, 14), lamp(260, 183, 14), lamp(200, 177, 8), lamp(278, 57, 10),
                { fx: "fireflies", area: [40, 130, 350, 290], n: 5, c: 0xd8ff6a },
                { fx: "butterflies", area: [70, 196, 170, 240], n: 2, cs: BFLY },
            ],
            // W256 арена в кольце древ: окна башенок теплятся, фонари
            // мерцают, золотой лист над воротами сияет, знамёна на стволах
            // колышутся (padY — через золотой знак поперёк полотнища),
            // светлячки, листопад, бабочки над поляной
            arena: [
                { fx: "banner", rect: [26, 222, 48, 262], pred: "cloth", gap: 6, pad: 1, padY: 8, amp: 2, per: 3.4 },
                { fx: "banner", rect: [464, 218, 487, 261], pred: "cloth", gap: 6, pad: 1, padY: 8, amp: 2, per: 3.8 },
                lamp(161, 309, 11), lamp(351, 309, 11),
                lamp(187, 346, 13, { mode: "fire" }), lamp(325, 346, 13, { mode: "fire" }),
                { fx: "glow", x: 256, y: 300, r: 16, c: 0xffd76a, mode: "pulse", a: 0.4, per: 3.6 },
                { fx: "sparkle", area: [244, 288, 270, 312], pred: "gold", n: 2, c: 0xffffff },
                { fx: "fireflies", area: [40, 120, 470, 400], n: 10, c: 0xd8ff6a },
                { fx: "leaves", area: [40, 30, 470, 160], n: 7, cs: GREENS },
                { fx: "butterflies", area: [170, 200, 340, 270], n: 3, cs: BFLY },
            ],
        },
        // ── МУДРОСТЬ: фиолетовый камень, звёздные крыши, руны ───────────
        wisdom: {
            // академия: кристалл-шпиль дышит, окна мерцают, по рунным
            // камням бежит волна света, синие огни, знамёна колышутся
            townHall: [
                { fx: "banner", rect: [16, 214, 52, 292], pred: "navy", gap: 8, pad: 1, amp: 2.4, per: 3.3 },
                { fx: "banner", rect: [334, 229, 370, 302], pred: "navy", gap: 8, pad: 1, amp: 2.4, per: 3.7 },
                { fx: "glow", x: 190, y: 72, r: 50, c: 0x8fc0ff, mode: "pulse", a: 0.45, per: 3.4 },
                { fx: "glow", x: 110, y: 125, r: 18, c: 0x8fc0ff, mode: "pulse", a: 0.45, per: 2.9 },
                { fx: "glow", x: 272, y: 148, r: 18, c: 0x8fc0ff, mode: "pulse", a: 0.45, per: 3.8 },
                { fx: "light", mode: "pulse", pred: "pink", area: [90, 140, 300, 330], per: 4, a: 0.6, base: 0.3 },
                // руны пяти камней вокруг загораются по очереди (волна по кругу)
                { fx: "light", mode: "pulse", pred: "glyph", area: [33, 328, 48, 354], per: 6, ph: 0, a: 0.9, base: 0.2 },
                { fx: "light", mode: "pulse", pred: "glyph", area: [51, 362, 68, 396], per: 6, ph: -1.2, a: 0.9, base: 0.2 },
                { fx: "light", mode: "pulse", pred: "glyph", area: [166, 378, 184, 412], per: 6, ph: -2.4, a: 0.9, base: 0.2 },
                { fx: "light", mode: "pulse", pred: "glyph", area: [274, 372, 294, 400], per: 6, ph: -3.6, a: 0.9, base: 0.2 },
                { fx: "light", mode: "pulse", pred: "glyph", area: [334, 338, 347, 362], per: 6, ph: -4.8, a: 0.9, base: 0.2 },
                { fx: "light", mode: "pulse", pred: "glyph", area: [140, 248, 172, 282], per: 3, a: 0.8, base: 0.3 },
                { fx: "fire", x: 230, y: 383, h: 20, w: 1.6, pal: "blue", lr: 26, la: 0.45, emb: 3, ec: [0xcfe0ff, 0x4a7cf6] },
                { fx: "fire", x: 120, y: 304, h: 9, w: 1, pal: "blue", lr: 12, la: 0.4 },
                { fx: "fire", x: 188, y: 318, h: 9, w: 1, pal: "blue", lr: 12, la: 0.4 },
                { fx: "sparkle", area: [150, 30, 236, 110], pred: "shine", n: 2, c: 0xffffff },
                { fx: "sparkle", area: [70, 180, 330, 290], pred: "star", n: 3, c: 0xffffff },
                { fx: "motes", x: 190, y: 40, n: 4, c: 0xbfe0ff, spread: 8 },
            ],
            // лавка под звёздным пологом: звёзды вспыхивают, падает звезда,
            // фонарь на кронштейне качается, руны колонн дышат
            shop: [
                { fx: "swing", rects: [[17, 114, 47, 174]], pivot: [32, 114], amp: 4, per: 3.2 },
                { fx: "glow", x: 31, y: 156, r: 15, c: 0x6fd8ff, mode: "pulse", a: 0.5, per: 3.2 },
                { fx: "glow", x: 155, y: 70, r: 16, c: 0xfff6c0, mode: "pulse", a: 0.25, per: 5 },
                { fx: "light", mode: "pulse", pred: "cyan", area: [50, 136, 78, 242], per: 3, a: 0.8, base: 0.25 },
                { fx: "light", mode: "pulse", pred: "cyan", area: [218, 176, 246, 282], per: 3.6, a: 0.8, base: 0.25 },
                { fx: "glow", x: 137, y: 157, r: 9, c: 0x6fe8ff, mode: "pulse", a: 0.45, per: 2.7 },
                { fx: "glow", x: 148, y: 165, r: 8, c: 0xb88aff, mode: "pulse", a: 0.45, per: 3.3 },
                { fx: "sparkle", area: [60, 20, 340, 140], pred: "star", n: 4, c: 0xffffff },
                { fx: "sparkle", area: [120, 140, 200, 240], pred: "shine", n: 2, c: 0xffffff },
                { fx: "meteor", area: [90, 36, 300, 80], dir: 160, len: 22, per: 6, n: 6 },
            ],
            // кузница: по спиралям галактики на крыше бежит свет, падает
            // звезда, синее пламя горна, кристаллы дышат, круги в колодце
            armory: [
                { fx: "light", mode: "wave", pred: "nebula", area: [78, 58, 182, 112], c: [128, 85], n: 12, per: 5, a: 0.7, base: 0.25, ry: 2.2 },
                { fx: "sparkle", area: [60, 50, 340, 150], pred: "star", n: 3, c: 0xffffff },
                { fx: "meteor", area: [170, 92, 320, 126], dir: 165, len: 28, per: 7, n: 7 },
                { fx: "fire", x: 219, y: 199, h: 16, w: 1.4, pal: "blue", lr: 26, la: 0.45, emb: 2, ec: [0xcfe0ff, 0x4a7cf6] },
                { fx: "light", mode: "flicker", pred: "pink", area: [194, 180, 238, 212], a: 0.6, base: 0.4 },
                { fx: "glow", x: 40, y: 196, r: 22, c: 0x6fd8ff, mode: "pulse", a: 0.4, per: 3.4 },
                { fx: "glow", x: 338, y: 216, r: 26, c: 0x6fd8ff, mode: "pulse", a: 0.4, per: 4.1 },
                { fx: "sparkle", area: [24, 160, 58, 232], pred: "shine", n: 1, c: 0xffffff },
                { fx: "sparkle", area: [314, 180, 362, 256], pred: "shine", n: 1, c: 0xffffff },
                { fx: "ripples", area: [222, 252, 256, 270], pred: "cyan", n: 1, c: 0xc8fcff, s: 0.5 },
                { fx: "glow", x: 148, y: 232, r: 10, c: 0x6fe8ff, mode: "pulse", a: 0.5, per: 2.6 },
                smoke(232, 38, 0xb7a3ec, { n: 4, a: 0.35, r1: 6 }),
            ],
            // обсерватория: созвездия купола мерцают, падают звёзды, карта
            // неба светится, кристаллы дышат
            collect: [
                { fx: "sparkle", area: [100, 25, 280, 110], pred: "star", n: 4, c: 0xffffff },
                { fx: "sparkle", area: [30, 95, 350, 170], pred: "star", n: 3, c: 0xffffff },
                { fx: "meteor", area: [110, 18, 270, 66], dir: 160, len: 24, per: 6.5, n: 6 },
                { fx: "light", mode: "pulse", pred: "cyan", area: [128, 152, 199, 194], per: 3, a: 0.6, base: 0.3 },
                { fx: "glow", x: 69, y: 202, r: 14, c: 0xd08aff, mode: "pulse", a: 0.45, per: 3.1 },
                { fx: "glow", x: 109, y: 184, r: 12, c: 0x6fe8ff, mode: "pulse", a: 0.45, per: 3.7 },
                { fx: "glow", x: 217, y: 190, r: 10, c: 0x6fe8ff, mode: "pulse", a: 0.45, per: 2.9 },
                { fx: "glow", x: 300, y: 214, r: 14, c: 0xd08aff, mode: "pulse", a: 0.45, per: 3.5 },
                { fx: "glow", x: 346, y: 203, r: 14, c: 0x6fe8ff, mode: "pulse", a: 0.45, per: 4.2 },
                { fx: "glow", x: 70, y: 268, r: 12, c: 0x6fe8ff, mode: "pulse", a: 0.4, per: 3.3 },
            ],
            // дом Глома: лиловый волшебный дым живой, костёр, окна теплятся,
            // луна на крыше дышит
            glomHouse: [
                { fx: "erase", rect: [222, 0, 384, 65], pred: "any" },
                smoke(242, 64, 0x9d80e6, { n: 8, a: 0.85, r0: 3, r1: 10, life: 4.5, rise: 9, wind: 7 }),
                { fx: "fire", x: 279, y: 264, h: 20, w: 1.6, lr: 28, la: 0.45, emb: 3 },
                lamp(232, 135, 8), lamp(230, 200, 14), lamp(190, 205, 9),
                { fx: "glow", x: 172, y: 125, r: 14, c: 0xfff6c0, mode: "pulse", a: 0.25, per: 5 },
                { fx: "sparkle", area: [130, 95, 280, 180], pred: "star", n: 2, c: 0xffffff },
            ],
            // W256 арена: по кольцу рун в небе бежит свет, кристаллы шпилей
            // и колонн дышат, синее пламя чаш у дверей, круг на арене
            // пульсирует, по рунам стен и кристаллам вокруг бежит волна
            // (три рамки — одна волна: общие c/n/per, круг арены — мимо),
            // окна мерцают, лиловые знамёна колышутся, звёздная пыль
            arena: [
                { fx: "banner", rect: [199, 294, 213, 348], pred: "violet", gap: 4, pad: 1, amp: 1.6, per: 3.3 },
                { fx: "banner", rect: [298, 294, 314, 348], pred: "violet", gap: 4, pad: 1, amp: 1.6, per: 3.7 },
                { fx: "light", mode: "wave", pred: "bolt", area: [183, 14, 331, 84], c: [256, 49], n: 16, per: 5, a: 0.9, base: 0.2, ry: 2.4 },
                { fx: "glow", x: 256, y: 49, r: 44, c: 0x8fc0ff, mode: "pulse", a: 0.25, per: 5 },
                { fx: "light", mode: "pulse", pred: "cyan", area: [178, 212, 332, 280], per: 4, a: 0.7, base: 0.3 },
                { fx: "light", mode: "wave", pred: "cyan", area: [0, 160, 178, 448], c: [256, 300], n: 16, per: 6, a: 0.8, base: 0.2, ry: 1.6 },
                { fx: "light", mode: "wave", pred: "cyan", area: [178, 282, 334, 448], c: [256, 300], n: 16, per: 6, a: 0.8, base: 0.2, ry: 1.6 },
                { fx: "light", mode: "wave", pred: "cyan", area: [334, 160, 512, 448], c: [256, 300], n: 16, per: 6, a: 0.8, base: 0.2, ry: 1.6 },
                { fx: "light", mode: "pulse", pred: "pink", area: [0, 80, 512, 340], per: 4.4, a: 0.6, base: 0.3 },
                { fx: "glow", x: 164, y: 15, r: 10, c: 0xc0b0ff, mode: "pulse", a: 0.5, per: 3.1 },
                { fx: "glow", x: 347, y: 15, r: 10, c: 0xc0b0ff, mode: "pulse", a: 0.5, per: 3.6 },
                { fx: "glow", x: 60, y: 84, r: 10, c: 0xc0b0ff, mode: "pulse", a: 0.5, per: 3.9 },
                { fx: "glow", x: 451, y: 84, r: 10, c: 0xc0b0ff, mode: "pulse", a: 0.5, per: 3.3 },
                { fx: "glow", x: 143, y: 192, r: 10, c: 0x8fd8ff, mode: "pulse", a: 0.5, per: 2.9 },
                { fx: "glow", x: 369, y: 192, r: 10, c: 0x8fd8ff, mode: "pulse", a: 0.5, per: 3.4 },
                { fx: "glow", x: 207, y: 279, r: 9, c: 0xc89aff, mode: "pulse", a: 0.5, per: 3.2 },
                { fx: "glow", x: 304, y: 279, r: 9, c: 0xc89aff, mode: "pulse", a: 0.5, per: 3.7 },
                { fx: "fire", x: 203, y: 376, h: 16, w: 1.4, pal: "blue", lr: 26, la: 0.45, emb: 3, ec: [0xcfe0ff, 0x4a7cf6] },
                { fx: "fire", x: 308, y: 376, h: 16, w: 1.4, pal: "blue", lr: 26, la: 0.45, emb: 3, ec: [0xcfe0ff, 0x4a7cf6] },
                { fx: "sparkle", area: [0, 250, 512, 440], pred: "shine", n: 4, c: 0xffffff },
                { fx: "motes", x: 256, y: 250, n: 5, c: 0xbfe0ff, spread: 30 },
            ],
        },
        // ── ТЛЕН: готический некрополь ──────────────────────────────────
        decay: {
            // ратуша-собор: зелёное пламя жаровен, окна мерцают, секундная
            // стрелка, по ступеням стелется туман, души
            townHall: [
                { fx: "fire", x: 117, y: 376, h: 28, w: 2.3, pal: "green", lr: 36, la: 0.45, emb: 3, ec: [0xa6ffb0, 0x1fa35c] },
                { fx: "fire", x: 264, y: 375, h: 28, w: 2.3, pal: "green", lr: 36, la: 0.45, emb: 3, ec: [0xa6ffb0, 0x1fa35c] },
                { fx: "light", mode: "pulse", pred: "toxic", area: [80, 220, 300, 345], per: 3.8, a: 0.6, base: 0.3 },
                { fx: "hand", c: [191, 156], len: 11, hw: 1.5, col: 0x101010 },
                { fx: "smoke", x: 190, y: 396, n: 5, c: 0xb8ffd4, a: 0.2, r0: 3, r1: 10, life: 5, rise: -2.5, wind: 0, spread: 40 },
                { fx: "wisps", area: [40, 200, 340, 400], n: 5, c: 0x9dffd0 },
            ],
            // лавка костей: голубое пламя в черепах-фонарях, души
            shop: [
                { fx: "fire", x: 20, y: 180, h: 22, w: 1.4, pal: "cyan", lr: 22, la: 0.45, emb: 2, ec: [0xa6fff0, 0x1aa7ba] },
                { fx: "fire", x: 363, y: 180, h: 22, w: 1.4, pal: "cyan", lr: 22, la: 0.45, emb: 2, ec: [0xa6fff0, 0x1aa7ba] },
                { fx: "wisps", area: [40, 120, 340, 280], n: 3, c: 0x9dffd0 },
            ],
            // кузница: зелёный горн пышет, во тьме слухового окна —
            // глаза
            armory: [
                { fx: "fire", x: 158, y: 216, h: 32, w: 2.6, pal: "green", lr: 44, la: 0.5, emb: 4, ec: [0xa6ffb0, 0x1fa35c] },
                { fx: "light", mode: "flicker", pred: "toxic", area: [128, 160, 192, 226], a: 0.6, base: 0.4 },
                { fx: "eyes", area: [152, 84, 178, 110], n: 1, c: 0x9dff6a, gap: 3, ew: 3, eh: 2, per: 7 },
            ],
            // склеп: в дверях — зелёный свет и туман, души
            collect: [
                { fx: "glow", x: 113, y: 215, r: 18, c: 0x5fe8a0, mode: "pulse", a: 0.3, per: 4.2 },
                { fx: "smoke", x: 115, y: 250, n: 4, c: 0xb8ffd4, a: 0.2, r0: 3, r1: 9, life: 5, rise: -2, wind: 0, spread: 20 },
                { fx: "wisps", area: [60, 120, 330, 260], n: 4, c: 0x9dffd0 },
            ],
            // дом Глома: дым трубы живой, окна — свеча и зелёный морок,
            // души над могилами
            glomHouse: [
                { fx: "erase", rect: [192, 0, 302, 62], pred: "any" },
                smoke(207, 63, 0x7e7a76, { wind: 5 }),
                { fx: "glow", x: 104, y: 145, r: 12, c: WARM, mode: "fire", a: 0.5 },
                { fx: "glow", x: 184, y: 212, r: 10, c: WARM, mode: "fire", a: 0.4 },
                { fx: "glow", x: 238, y: 218, r: 14, c: 0x5fe8a0, mode: "pulse", a: 0.5, per: 3.6 },
                { fx: "glow", x: 205, y: 148, r: 8, c: 0x5fe8a0, mode: "pulse", a: 0.4, per: 4.4 },
                { fx: "wisps", area: [270, 180, 340, 230], n: 2, c: 0x9dffd0 },
            ],
            // W256 арена-некрополь: зелёное пламя жаровен у ворот, глазницы
            // черепа над воротами тлеют, во тьме за решёткой — глаза, у
            // ворот стелется туман, души, вороньё
            arena: [
                { fx: "fire", x: 186, y: 374, h: 28, w: 2.2, pal: "green", lr: 36, la: 0.45, emb: 3, ec: [0xa6ffb0, 0x1fa35c] },
                { fx: "fire", x: 324, y: 374, h: 28, w: 2.2, pal: "green", lr: 36, la: 0.45, emb: 3, ec: [0xa6ffb0, 0x1fa35c] },
                { fx: "glow", x: 250.5, y: 289, r: 4, c: 0x5fe8a0, mode: "ghost", a: 0.85, per: 5.2, ph: 0 },
                { fx: "glow", x: 260.5, y: 289, r: 4, c: 0x5fe8a0, mode: "ghost", a: 0.85, per: 5.2, ph: 0 },
                { fx: "eyes", area: [236, 330, 276, 372], n: 1, c: 0x9dff6a, gap: 3, ew: 3, eh: 2, per: 7 },
                { fx: "smoke", x: 256, y: 410, n: 5, c: 0xb8ffd4, a: 0.2, r0: 3, r1: 10, life: 5, rise: -2.5, wind: 0, spread: 60 },
                { fx: "wisps", area: [40, 150, 470, 420], n: 6, c: 0x9dffd0 },
                { fx: "birds", x: 256, y: 40, rx: 80, ry: 10, n: 3, c: 0x1c1c20, per: 10 },
            ],
        },
        // ── ЧЕСТЬ: рыцарский камень, красные крыши ──────────────────────
        honor: {
            // крепость: вымпелы на башнях вьются, знамёна с солнцем
            // колышутся на стенах, корона сияет, голуби
            townHall: [
                { fx: "flag", rect: [80, 111, 127, 137], amp: 4 },
                { fx: "flag", rect: [310, 112, 356, 137], amp: 4 },
                { fx: "banner", rect: [63, 249, 93, 336], pred: "red", gap: 16, pad: 1, amp: 2, per: 3.5 },
                { fx: "banner", rect: [121, 251, 142, 322], pred: "red", gap: 4, pad: 1, amp: 1.8, per: 3.2 },
                { fx: "banner", rect: [242, 251, 263, 324], pred: "red", gap: 4, pad: 1, amp: 1.8, per: 3.4 },
                { fx: "banner", rect: [292, 249, 321, 336], pred: "red", gap: 16, pad: 1, amp: 2, per: 3.7 },
                { fx: "glow", x: 192, y: 243, r: 16, c: 0xffd76a, mode: "pulse", a: 0.35, per: 3.2 },
                { fx: "sparkle", area: [172, 228, 212, 256], pred: "gold", n: 2, c: 0xffffff },
                { fx: "birds", x: 192, y: 84, rx: 80, ry: 10, n: 3, c: 0xf4f0e6, per: 11 },
            ],
            // турнирный шатёр: вымпелы вьются, блики на кубках и шлемах
            shop: [
                { fx: "flag", rect: [119, 55, 169, 79], amp: 3.5 },
                { fx: "flag", rect: [267, 55, 316, 79], amp: 3.5 },
                { fx: "sparkle", area: [195, 214, 232, 246], pred: "gold", n: 2, c: 0xffffff },
                { fx: "sparkle", area: [120, 176, 180, 210], pred: "silver", n: 1, c: 0xffffff },
            ],
            // кузница: горн в арке, дым трубы, блики на щитах и латах
            armory: [
                { fx: "fire", x: 193, y: 219, h: 14, w: 1.6, lr: 28, la: 0.45, emb: 3 },
                { fx: "light", mode: "flicker", pred: "forge", area: [172, 196, 216, 226], a: 0.6, base: 0.4 },
                smoke(106, 40, 0x6a6560, { a: 0.45 }),
                { fx: "sparkle", area: [130, 126, 252, 172], pred: "gold", n: 2, c: 0xffffff },
                { fx: "sparkle", area: [96, 196, 132, 262], pred: "silver", n: 1, c: 0xffffff },
            ],
            // зал гербов: знамёна колышутся, блики на гербах, латах и кубке
            collect: [
                { fx: "banner", rect: [52, 157, 66, 203], pred: "red", gap: 3, pad: 1, amp: 1.6, per: 3.1 },
                { fx: "banner", rect: [94, 167, 108, 214], pred: "blue", gap: 6, pad: 1, amp: 1.6, per: 3.5 },
                { fx: "banner", rect: [136, 172, 156, 224], pred: "red", gap: 10, pad: 1, amp: 1.8, per: 3.3 },
                { fx: "glow", x: 313, y: 212, r: 10, c: 0xffd76a, mode: "pulse", a: 0.3, per: 3.4 },
                { fx: "sparkle", area: [300, 200, 330, 232], pred: "gold", n: 1, c: 0xffffff },
                { fx: "sparkle", area: [206, 76, 330, 182], pred: "gold", n: 2, c: 0xffffff },
                { fx: "sparkle", area: [194, 178, 230, 262], pred: "silver", n: 1, c: 0xffffff },
            ],
            // дом Глома: дым трубы живой, бабочки у ящиков с цветами, голуби
            glomHouse: [
                { fx: "erase", rect: [232, 4, 300, 51], pred: "any" },
                smoke(245, 52, 0x8e8a84),
                { fx: "butterflies", area: [110, 186, 270, 214], n: 3, cs: BFLY },
                { fx: "birds", x: 200, y: 50, rx: 50, ry: 8, n: 2, c: 0xf4f0e6, per: 10 },
            ],
            // W256 арена-колизей: вымпелы над трибунами вьются (крайний
            // левый лежит на зубцах — не трогаем), алые знамёна с солнцем
            // колышутся на стене и башнях, корона над воротами сияет, голуби
            arena: [
                { fx: "flag", rect: [97, 121, 121, 137], amp: 3 },
                { fx: "flag", rect: [155, 100, 178, 117], amp: 3 },
                { fx: "flag", rect: [220, 69, 246, 86], amp: 3.5 },
                { fx: "flag", rect: [300, 69, 326, 86], amp: 3.5 },
                { fx: "flag", rect: [362, 99, 386, 117], amp: 3 },
                { fx: "flag", rect: [421, 120, 445, 139], amp: 3 },
                { fx: "flag", rect: [462, 153, 489, 171], amp: 3 },
                { fx: "banner", rect: [90, 307, 106, 352], pred: "red", gap: 4, pad: 1, amp: 1.6, per: 3.3 },
                { fx: "banner", rect: [129, 323, 146, 369], pred: "red", gap: 4, pad: 1, amp: 1.7, per: 3.6 },
                { fx: "banner", rect: [167, 332, 189, 387], pred: "red", gap: 12, pad: 1, amp: 2, per: 3.4 },
                { fx: "banner", rect: [206, 333, 221, 381], pred: "red", gap: 4, pad: 1, amp: 1.7, per: 3.1 },
                { fx: "banner", rect: [292, 333, 309, 380], pred: "red", gap: 4, pad: 1, amp: 1.7, per: 3.5 },
                { fx: "banner", rect: [325, 333, 346, 386], pred: "red", gap: 12, pad: 1, amp: 2, per: 3.2 },
                { fx: "banner", rect: [368, 326, 384, 368], pred: "red", gap: 4, pad: 1, amp: 1.7, per: 3.7 },
                { fx: "banner", rect: [408, 308, 423, 349], pred: "red", gap: 4, pad: 1, amp: 1.6, per: 3.4 },
                { fx: "glow", x: 256, y: 331, r: 14, c: 0xffd76a, mode: "pulse", a: 0.35, per: 3.2 },
                { fx: "sparkle", area: [244, 322, 270, 340], pred: "gold", n: 2, c: 0xffffff },
                { fx: "birds", x: 256, y: 40, rx: 90, ry: 10, n: 3, c: 0xf4f0e6, per: 11 },
            ],
        },
        // ── ВРЕМЯ: заводная латунь, трубы, шестерни, снег ───────────────
        time: {
            // ратуша с часовой башней: шестерни фасада вертятся, секундная
            // стрелка, трубы дымят, окна теплятся, знамёна, снег
            townHall: [
                { fx: "erase", rect: [100, 144, 146, 174], pred: "any" },
                { fx: "erase", rect: [100, 174, 146, 181], pred: "any" },
                { fx: "erase", rect: [100, 181, 134, 193], pred: "any" },
                { fx: "erase", rect: [258, 110, 380, 177], pred: "any" },
                { fx: "erase", rect: [286, 177, 380, 181], pred: "any" },
                smoke(113, 192, 0x6e6a66, { r1: 7, life: 3.8 }),
                smoke(273, 177, 0x6e6a66, { n: 7, r1: 8, rise: 11, wind: 6 }),
                { fx: "spin", c: [176, 272], r: 24, soft: 3, per: 12 },
                { fx: "spin", c: [210, 294], r: 13, soft: 3, per: -6.5 },
                { fx: "hand", c: [191.5, 178], len: 15, hw: 1.5, col: 0x3a1408 },
                lamp(75, 248, 10), lamp(300, 250, 10), lamp(72, 298, 10), lamp(312, 298, 10),
                lamp(75, 350, 10), lamp(310, 350, 10),
                { fx: "banner", rect: [96, 290, 118, 350], pred: "navy", gap: 6, pad: 1, amp: 1.8, per: 3.4 },
                { fx: "banner", rect: [266, 290, 290, 350], pred: "navy", gap: 6, pad: 1, amp: 1.8, per: 3.8 },
                { fx: "snow", area: [0, 80, 384, 440], n: 14, c: 0xffffff },
            ],
            // часовая лавка: секундная стрелка, фонари теплятся (крайние
            // качаются), из трубы — пар порывами, снег
            shop: [
                { fx: "hand", c: [191, 71], len: 14, hw: 1.5, col: 0x3a1408 },
                lamp(24, 188, 15, { c: LAMP }), lamp(88, 180, 14, { c: LAMP }),
                lamp(294, 180, 14, { c: LAMP }), lamp(357, 188, 15, { c: LAMP }),
                { fx: "steam", x: 293, y: 34, n: 4, burst: 5.5, c: 0xf2f2f2, a: 0.45, life: 1.6, rise: 14, r0: 1, r1: 3.5 },
                { fx: "snow", area: [0, 30, 384, 300], n: 10, c: 0xffffff },
            ],
            // паровая кузница: трубы дымят, горн пышет, металл на наковальне
            // искрит, шестерни станка вертятся, снег
            armory: [
                { fx: "erase", rect: [222, 0, 354, 61], pred: "any" },
                { fx: "erase", rect: [224, 61, 262, 75], pred: "any" },
                smoke(238, 74, 0x6e6a66, { r1: 7 }),
                smoke(271, 61, 0x6e6a66, { n: 7, r1: 8, rise: 11, wind: 6 }),
                { fx: "fire", x: 230, y: 247, h: 16, w: 1.6, lr: 30, la: 0.45, emb: 3 },
                { fx: "glow", x: 186, y: 256, r: 12, c: 0xff8a2a, mode: "pulse", a: 0.4, per: 2.2 },
                { fx: "sparks", x: 186, y: 252, n: 4, spread: 5, v: [10, 18], life: [0.5, 0.9] },
                { fx: "snow", area: [0, 60, 384, 300], n: 10, c: 0xffffff },
            ],
            // лавка часовщика: все часы тикают, шестерни вертятся, по кольцам
            // планетария бежит блик, окно теплится, пар из трубки, снег
            collect: [
                { fx: "hand", c: [136, 125], len: 11, hw: 1.5, col: 0x3a1408 },
                { fx: "hand", c: [169.5, 154], len: 7, hw: 1.2, col: 0x3a1408, per: 20 },
                { fx: "hand", c: [122, 178.5], len: 9, hw: 1.2, col: 0x3a1408, per: 40 },
                { fx: "spin", c: [104, 153], r: 14, soft: 3, per: 9 },
                { fx: "spin", c: [166, 182], r: 10, soft: 3, per: -6 },
                { fx: "light", mode: "wave", pred: "brass", area: [200, 4, 306, 104], c: [245, 50], n: 16, per: 4, a: 0.7, base: 0.1, ry: 1 },
                lamp(133, 220, 10),
                { fx: "steam", x: 175, y: 42, n: 3, burst: 6, c: 0xf2f2f2, a: 0.4, life: 1.4, rise: 12, r0: 1, r1: 3 },
                { fx: "snow", area: [0, 0, 384, 300], n: 10, c: 0xffffff },
            ],
            // дом Глома: трубы дымят, стрелка в шестерне, шестерня вокруг
            // циферблата вертится, фонарь качается, окно теплится, снег
            glomHouse: [
                { fx: "erase", rect: [205, 0, 360, 71], pred: "any" },
                { fx: "erase", rect: [234, 71, 262, 81], pred: "any" },
                smoke(224, 71, 0x6e6a66, { r1: 7 }),
                smoke(243, 80, 0x6e6a66, { n: 7, r1: 8, wind: 6 }),
                { fx: "spin", c: [177, 167], r: 21, r0: 14, soft: 3, per: 10 },
                { fx: "hand", c: [177, 167], len: 9, hw: 1.2, col: 0x3a1408 },
                { fx: "swing", rects: [[297, 162, 324, 208]], pred: "opaque", pivot: [310, 160], amp: 3, per: 3.4 },
                { fx: "glow", x: 310, y: 186, r: 18, c: LAMP, mode: "lamp", a: 0.5 },
                lamp(226, 226, 12),
                { fx: "snow", area: [0, 40, 384, 300], n: 10, c: 0xffffff },
            ],
            // W256 арена: трубы дымят (нарисованный дым стёрт — живой),
            // шестерни стен вертятся (пары — навстречу), секундная стрелка
            // часов над воротами, фонари у дверей теплятся, блики на льду
            // арены, снег
            arena: [
                { fx: "erase", rect: [14, 158, 44, 187], pred: "any" },
                { fx: "erase", rect: [441, 64, 468, 89], pred: "any" },
                smoke(34, 188, 0x8e8a84, { r1: 7, wind: -4 }),
                smoke(440, 90, 0x8e8a84, { n: 7, r1: 8, rise: 11, wind: 6 }),
                { fx: "spin", c: [107.5, 301], r: 16, soft: 3, per: 12 },
                { fx: "spin", c: [128.5, 330], r: 11, soft: 3, per: -8.5 },
                { fx: "spin", c: [406.5, 301], r: 16, soft: 3, per: -12 },
                { fx: "spin", c: [383.5, 329.5], r: 11, soft: 3, per: 8.5 },
                { fx: "hand", c: [256, 295.5], len: 12, hw: 1.5, col: 0x3a1408 },
                lamp(213, 351, 12, { c: LAMP }), lamp(298, 350, 12, { c: LAMP }),
                { fx: "sparkle", area: [130, 170, 380, 280], pred: "shine", n: 3, c: 0xffffff },
                { fx: "snow", area: [0, 60, 512, 440], n: 16, c: 0xffffff },
            ],
        },
    });
})();
