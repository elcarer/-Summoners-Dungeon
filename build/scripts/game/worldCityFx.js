// ЖИВЫЕ ГОРОДА ОТКРЫТОГО МИРА (W226, юзер: «сделай города и столицы в
// открытом мире тоже анимированными … мерцание, развевающиеся флаги,
// огонь») → globalThis.GAME_CITYFX. Грузится ДО world.js: тот берёт
// отсюда палитры пламени (PAL) и волну флага (waveFlag) для башен W225.
//
// Город мира — один спрайт юзера images/sities/<стихия>/{0,1}.png
// (288 px, масштаб 1). Анимация кладётся поверх по таблице
// ART[стихия][cap|town]; точки — пиксели спрайта (0,0 — левый верх):
//  · fire   — живое пламя pixelfx fire/beacon 1:1 поверх нарисованного
//             огня, смешивание add (A/B: обычное пачкало мягкий арт
//             тёмными кромками языков), палитра PAL, свет под ним — glow
//             «fire»; спавнится при ПЕРВОМ показе города (городов ~63,
//             огней ~130 — все сразу не держим), вне экрана стоит
//             (pauseNode, pixelfx.js);
//  · glow   — мягкий свет (add): fire дрожит, lamp — ровный фонарь,
//             pulse — магия дышит, ghost — призрак гаснет и разгорается,
//             twinkle — гирлянда;
//  · flag   — полотнище, нарисованное в спрайте на фоне неба: при
//             подготовке вырезается из текстуры (рамка правее древка,
//             светлый камень остаётся в спрайте) и машет мешем, как флаги
//             башен (waveFlag);
//  · erase  — стереть нарисованный дым (его заменяет живой smoke);
//  · runes  — свечение собственных пикселей арта (руны, кристаллы, окна):
//             по кругу стены бежит волна света (секторы вокруг центра);
//  · частицы: smoke/steam (клубы, у пара — порывами), embers (искры
//             костра), motes (магическая пыль), fireflies (светлячки),
//             wisps (души), sparkle (блики на пикселях предиката: вода,
//             кристаллы, звёзды крыш, циферблат), leaves (листопад),
//             vortex (спираль в воронку), birds (птицы/вороньё кружат).
// Частицы детерминированы: состояние i-й — функция времени (свой цикл и
// сид цикла), без аллокаций в тике. Подготовка текстур (вырез флагов,
// стирание дыма, карты свечения рун, точки бликов) — один раз на
// тип города, кэш модуля переживает перевход в мир.
(function () {
    const TAU = Math.PI * 2;

    // палитры пламени fire/beacon (тёмное → светлое, 9 ступеней); null —
    // штатный оранжевый огонь эффекта. blue/green — башни W225
    const PAL = {
        fire: null,
        blue: ["#0b0a2e", "#16166a", "#2027a8", "#2f4ad8", "#4a7cf6",
            "#7aaeff", "#aed2ff", "#dcecff", "#ffffff"], // синий магический
        green: ["#04170f", "#082d1d", "#0d4a2e", "#137044", "#1fa35c",
            "#3fd77c", "#86f5a6", "#cdfbd9", "#ffffff"], // зелёный призрачный
        cyan: ["#03161c", "#062f3a", "#0a4f5e", "#10788a", "#1aa7ba",
            "#43d3e3", "#8fefff", "#d3fbff", "#ffffff"], // голубой призрачный
    };
    // свет под пламенем — по палитре огня
    const LIGHT = { fire: 0xff8a2a, blue: 0x4a7cf6, green: 0x3fd77c, cyan: 0x43d3e3 };

    // волна флага (W225): размах у свободного края (px), частота (рад/с),
    // сколько радиан фазы укладывается по длине полотнища, сдвиг фазы
    // между рядами вершин (полотнище чуть «скручивается»)
    const FLAG = { amp: 2.6, w: 8, k: 7, twist: 0.45 };
    // f: { buf — буфер вершин меша, base — их исходные позиции, w —
    // длина полотнища, vx — вершин по длине, ph — фаза, amp — размах }.
    // Вершина смещается по вертикали синусом, бегущим от древка к краю
    // (у древка — 0), и чуть тянется к древку на гребнях; порыв —
    // медленная модуляция размаха
    function waveFlag(f, t) {
        const d = f.buf.data, b = f.base, A = f.amp || FLAG.amp;
        const gust = 0.72 + 0.28 * Math.sin(t * 0.83 + f.ph);
        for (let i = 0; i < d.length; i += 2) {
            const u = b[i] / f.w; // 0 у древка → 1 у свободного края
            const row = Math.floor(i / 2 / f.vx);
            const a = t * FLAG.w - u * FLAG.k + f.ph + row * FLAG.twist;
            const amp = A * gust * u;
            d[i] = b[i] - amp * 0.35 * (1 - Math.cos(a));
            d[i + 1] = b[i + 1] + amp * Math.sin(a);
        }
        f.buf.update();
    }

    // предикаты пикселей арта (r, g, b, a)
    const span = (r, g, b) => Math.max(r, g, b) - Math.min(r, g, b);
    const PRED = {
        // руны, кристаллы, магические окна Мудрости: яркий сине-фиолетовый
        rune: (r, g, b, a) => a > 200 && b > 175 && b - r > 30 && b - Math.min(r, g) > 55,
        // блик: светлый голубой (грани кристаллов, сердцевины рун)
        shine: (r, g, b, a) => a > 200 && b > 215 && g > 175,
        // звёзды на крышах: почти белые точки
        star: (r, g, b, a) => a > 200 && r > 205 && g > 205 && b > 205,
        // вода: голубая/сизая (ручей Роста бирюзовый, ров Чести — сизый)
        water: (r, g, b, a) => a > 180 && b - r > 25 && b > 90 && b >= g - 25,
        // светлое: кремовые циферблаты часов
        light: (r, g, b, a) => a > 200 && r > 200 && g > 185 && b > 150,
        // дым: серый без цвета
        smoke: (r, g, b) => span(r, g, b) < 40,
        // светлый камень (остаётся в спрайте при вырезе флага)
        stone: (r, g, b) => span(r, g, b) < 30 && Math.max(r, g, b) > 80,
    };

    // ── ТАБЛИЦА ГОРОДОВ ───────────────────────────────────────────────
    // fire: x, y — основание языков; h — их высота, w — ширина-множитель,
    //   pal — палитра, gr/glow — радиус и сила света самого эффекта,
    //   lr/la — радиус и сила glow под огнём (lr: 0 — без), emb — искры
    // glow: x, y, r, c — цвет, mode, a — сила, per — период (pulse/ghost)
    // smoke/steam: x, y, n, c, a, r0→r1 — рост клуба, life, rise, wind,
    //   burst — период порывов пара
    // motes: x, y, n, c, spread; sparkle: area, pred, n, c
    // fireflies/wisps/leaves: area, n, c (cs — набор цветов листьев)
    // vortex: x, y — центр, rx/ry — эллипс; birds: x, y, rx/ry — эллипс
    //   облёта, n, c, per — оборот, с
    // flag: rect — рамка полотнища правее древка; erase: rect, pred
    // runes: c — центр волны, n — секторов, per — оборот волны, ry —
    //   сплющенность кольца, base — свечение вне волны
    const ART = {
        strength: {
            // лагерь гоблинов: большой костёр посреди, дым над ним,
            // факел на столбе у шатров
            cap: [
                { fx: "fire", x: 147, y: 124, h: 15, w: 2.3, gr: 20, lr: 36, la: 0.4, emb: 6 },
                { fx: "fire", x: 140, y: 125, h: 8, w: 1.3, glow: 0.35, lr: 0 },
                { fx: "fire", x: 154, y: 125, h: 9, w: 1.3, glow: 0.35, lr: 0 },
                { fx: "smoke", x: 147, y: 100, n: 6, c: 0x9b9182, a: 0.3, r0: 2, r1: 6, life: 4.2, rise: 8, wind: 4 },
                { fx: "fire", x: 206, y: 24, h: 8, w: 1.2, lr: 16, la: 0.35 },
            ],
            // острог: три костра на площадках, лампа у двери
            town: [
                { fx: "fire", x: 144, y: 58, h: 7, w: 1.1, lr: 20, emb: 3 },
                { fx: "fire", x: 79, y: 94, h: 7, w: 1.1, lr: 20, emb: 3 },
                { fx: "fire", x: 147, y: 106, h: 7, w: 1.1, lr: 20, emb: 3 },
                { fx: "glow", x: 79, y: 60, r: 7, c: 0xffb347, mode: "lamp", a: 0.6 },
            ],
        },
        growth: {
            // город-древо: фонари в кронах, светлячки, листопад, блики ручья
            cap: [
                { fx: "glow", x: 82, y: 114, r: 9, c: 0xffd27a, mode: "lamp", a: 0.55 },
                { fx: "glow", x: 76, y: 91, r: 9, c: 0xffd27a, mode: "lamp", a: 0.55 },
                { fx: "glow", x: 59, y: 102, r: 9, c: 0xffd27a, mode: "lamp", a: 0.55 },
                { fx: "glow", x: 51, y: 142, r: 8, c: 0xffd27a, mode: "lamp", a: 0.5 },
                { fx: "glow", x: 149, y: 190, r: 8, c: 0xffd27a, mode: "lamp", a: 0.5 },
                { fx: "glow", x: 235, y: 72, r: 9, c: 0xffd27a, mode: "lamp", a: 0.55 },
                { fx: "glow", x: 93, y: 179, r: 7, c: 0xffd27a, mode: "lamp", a: 0.5 },
                { fx: "glow", x: 151, y: 62, r: 7, c: 0xffd27a, mode: "lamp", a: 0.5 },
                { fx: "glow", x: 143, y: 179, r: 10, c: 0xb6ff6a, mode: "pulse", a: 0.45, per: 3.6 },
                { fx: "sparkle", area: [185, 198, 240, 232], pred: "water", n: 3, c: 0xffffff },
                { fx: "fireflies", area: [40, 40, 250, 200], n: 12, c: 0xd8ff6a },
                { fx: "leaves", area: [60, 15, 230, 70], n: 4, cs: [0x5e9e2e, 0x8cc63f, 0xc3d65a] },
            ],
            // деревня на деревьях: светящиеся шары, гирлянда, светлячки
            town: [
                { fx: "glow", x: 146, y: 120, r: 18, c: 0x7dff6a, mode: "pulse", a: 0.6, per: 3.2 },
                { fx: "glow", x: 91, y: 112, r: 16, c: 0x7dff6a, mode: "pulse", a: 0.55, per: 3.7 },
                { fx: "glow", x: 144, y: 78, r: 12, c: 0x7dff6a, mode: "pulse", a: 0.5, per: 2.9 },
                { fx: "glow", x: 137, y: 26, r: 6, c: 0x9dffc8, mode: "twinkle", a: 0.5 },
                { fx: "glow", x: 146, y: 31, r: 6, c: 0x9dffc8, mode: "twinkle", a: 0.5 },
                { fx: "glow", x: 160, y: 28, r: 6, c: 0x9dffc8, mode: "twinkle", a: 0.5 },
                { fx: "glow", x: 148, y: 19, r: 5, c: 0x9dffc8, mode: "twinkle", a: 0.45 },
                { fx: "glow", x: 141, y: 23, r: 5, c: 0x9dffc8, mode: "twinkle", a: 0.45 },
                { fx: "glow", x: 150, y: 27, r: 5, c: 0x9dffc8, mode: "twinkle", a: 0.45 },
                { fx: "motes", x: 146, y: 118, n: 4, c: 0xb8ff9a, spread: 4 },
                { fx: "motes", x: 91, y: 110, n: 3, c: 0xb8ff9a, spread: 3 },
                { fx: "fireflies", area: [30, 10, 260, 150], n: 10, c: 0xd8ff6a },
            ],
        },
        wisdom: {
            // рунный град: волна света по кругу рун, кристалл-шпиль дышит,
            // факелы у ворот, синяя чаша, вьются два вымпела
            cap: [
                { fx: "runes", pred: "rune", c: [144, 150], n: 14, per: 5.5, a: 0.6, base: 0.12, ry: 1.8 },
                { fx: "flag", rect: [88, 33, 117, 49] },
                { fx: "flag", rect: [188, 21, 212, 42] },
                { fx: "glow", x: 143, y: 27, r: 30, c: 0x8fc0ff, mode: "pulse", a: 0.45, per: 3.4 },
                { fx: "glow", x: 144, y: 126, r: 18, c: 0x8a7dff, mode: "pulse", a: 0.4, per: 4.1 },
                { fx: "fire", x: 104, y: 168, h: 8, w: 1, lr: 16 },
                { fx: "fire", x: 183, y: 168, h: 8, w: 1, lr: 16 },
                { fx: "fire", x: 212, y: 155, h: 7, w: 1.3, pal: "blue", lr: 18 },
                { fx: "motes", x: 143, y: 22, n: 4, c: 0xbfe0ff, spread: 6 },
                { fx: "sparkle", area: [128, 4, 160, 46], pred: "shine", n: 3, c: 0xffffff },
                { fx: "sparkle", area: [20, 40, 270, 230], pred: "shine", n: 3, c: 0xcfe8ff },
            ],
            // рунное кольцо вокруг домов со звёздными крышами, три огня
            town: [
                { fx: "runes", pred: "rune", c: [144, 100], n: 14, per: 5.5, a: 0.6, base: 0.12, ry: 1.8 },
                { fx: "fire", x: 80, y: 96, h: 7, w: 1.1, lr: 20 },
                { fx: "fire", x: 143, y: 60, h: 7, w: 1.1, pal: "cyan", lr: 20 },
                { fx: "fire", x: 147, y: 107, h: 8, w: 1.2, pal: "green", lr: 20 },
                { fx: "sparkle", area: [40, 10, 250, 140], pred: "star", n: 5, c: 0xffffff },
            ],
        },
        decay: {
            // погост: зелёные и голубые огни на столбах, призраки
            // проступают и тают, души поднимаются над могилами
            cap: [
                { fx: "fire", x: 63, y: 129, h: 8, w: 1.1, pal: "green", lr: 20, la: 0.4 },
                { fx: "fire", x: 154, y: 181, h: 8, w: 1.1, pal: "green", lr: 20, la: 0.4 },
                { fx: "fire", x: 202, y: 155, h: 8, w: 1.1, pal: "cyan", lr: 20, la: 0.4 },
                { fx: "fire", x: 230, y: 140, h: 8, w: 1.1, pal: "cyan", lr: 20, la: 0.4 },
                { fx: "glow", x: 201, y: 113, r: 16, c: 0xa8ffe8, mode: "ghost", a: 0.35, per: 4.6 },
                { fx: "glow", x: 43, y: 105, r: 12, c: 0xa8ffe8, mode: "ghost", a: 0.35, per: 5.3 },
                { fx: "glow", x: 70, y: 30, r: 14, c: 0xa8ffe8, mode: "ghost", a: 0.3, per: 6.1 },
                { fx: "glow", x: 168, y: 28, r: 14, c: 0xa8ffe8, mode: "ghost", a: 0.3, per: 5.7 },
                { fx: "glow", x: 220, y: 30, r: 14, c: 0xa8ffe8, mode: "ghost", a: 0.3, per: 4.9 },
                { fx: "wisps", area: [20, 60, 270, 210], n: 6, c: 0x9dffd0 },
                { fx: "birds", x: 150, y: 44, rx: 92, ry: 16, n: 3, c: 0x121214, per: 14 }, // вороньё
            ],
            // склепы: голубые огни, воронка у ворот закручивает души
            town: [
                { fx: "fire", x: 147, y: 107, h: 8, w: 1.2, pal: "cyan", lr: 22, la: 0.4 },
                { fx: "fire", x: 78, y: 95, h: 8, w: 1.2, pal: "cyan", lr: 22, la: 0.4 },
                { fx: "fire", x: 143, y: 58, h: 8, w: 1.2, pal: "cyan", lr: 22, la: 0.4 },
                { fx: "glow", x: 146, y: 157, r: 24, c: 0x5fe8f0, mode: "pulse", a: 0.35, per: 3 },
                { fx: "glow", x: 10, y: 112, r: 18, c: 0x8ff0f0, mode: "ghost", a: 0.35, per: 4.4 },
                { fx: "glow", x: 272, y: 100, r: 18, c: 0x8ff0f0, mode: "ghost", a: 0.35, per: 5.1 },
                { fx: "glow", x: 262, y: 138, r: 14, c: 0x8ff0f0, mode: "ghost", a: 0.3, per: 3.8 },
                { fx: "glow", x: 16, y: 128, r: 12, c: 0x8ff0f0, mode: "ghost", a: 0.3, per: 4.9 },
                { fx: "vortex", x: 146, y: 157, rx: 22, ry: 9, n: 12, c: 0x9ff8ff },
                { fx: "wisps", area: [30, 30, 260, 140], n: 4, c: 0x9dffd0 },
            ],
        },
        honor: {
            // замок: вьются все вымпелы над башнями, птицы кружат над
            // донжоном, блики на ручье под мостом
            cap: [
                { fx: "flag", rect: [138, 0, 162, 13] },
                { fx: "flag", rect: [114, 13, 134, 26] },
                { fx: "flag", rect: [162, 13, 181, 25] },
                { fx: "flag", rect: [103, 55, 113, 65] },
                { fx: "flag", rect: [60, 74, 81, 88] },
                { fx: "flag", rect: [173, 54, 187, 64] },
                { fx: "flag", rect: [223, 70, 245, 85] },
                { fx: "sparkle", area: [168, 198, 194, 232], pred: "water", n: 3, c: 0xffffff },
                // белые голуби: тёмные терялись на рыжей земле зоны
                { fx: "birds", x: 146, y: 30, rx: 78, ry: 14, n: 3, c: 0xf4f0e6, per: 11 },
            ],
            // крепость: два флага на угловых башнях, пара голубей над двором
            town: [
                { fx: "flag", rect: [65, 0, 90, 16] },
                { fx: "flag", rect: [218, 4, 245, 22] },
                { fx: "birds", x: 150, y: 34, rx: 64, ry: 12, n: 2, c: 0xf4f0e6, per: 9 },
            ],
        },
        time: {
            // заводной град: труба дымит (нарисованный дым стёрт —
            // вместо него живой), пар из труб порывами, фонари у ворот
            cap: [
                { fx: "erase", rect: [195, 20, 236, 46], pred: "smoke" },
                { fx: "smoke", x: 202, y: 45, n: 7, c: 0x55524f, a: 0.55, r0: 1.5, r1: 5.5, life: 3.4, rise: 10, wind: 6 },
                { fx: "glow", x: 103, y: 165, r: 16, c: 0xffc060, mode: "lamp", a: 0.55 },
                { fx: "glow", x: 180, y: 165, r: 16, c: 0xffc060, mode: "lamp", a: 0.55 },
                { fx: "steam", x: 84, y: 47, n: 4, burst: 5, c: 0xf2f2f2, a: 0.45, life: 1.6, rise: 14, r0: 1, r1: 3.5 },
                { fx: "steam", x: 176, y: 41, n: 4, burst: 6.5, c: 0xf2f2f2, a: 0.45, life: 1.6, rise: 14, r0: 1, r1: 3.5 },
                { fx: "sparkle", area: [124, 30, 150, 48], pred: "light", n: 1, c: 0xffffff },
            ],
            // мастерские: огни в жаровнях, газовые фонари, пар из труб
            town: [
                { fx: "fire", x: 148, y: 114, h: 8, w: 1.2, lr: 20, emb: 3 },
                { fx: "fire", x: 84, y: 103, h: 7, w: 1.1, lr: 20, emb: 3 },
                { fx: "fire", x: 144, y: 70, h: 7, w: 1.1, lr: 20, emb: 3 },
                { fx: "glow", x: 50, y: 27, r: 12, c: 0xffd08a, mode: "lamp", a: 0.6 },
                { fx: "glow", x: 239, y: 32, r: 12, c: 0xffd08a, mode: "lamp", a: 0.6 },
                { fx: "glow", x: 85, y: 72, r: 6, c: 0xffd08a, mode: "lamp", a: 0.5 },
                { fx: "steam", x: 143, y: 3, n: 4, burst: 5, c: 0xf2f2f2, a: 0.45, life: 1.6, rise: 14, r0: 1, r1: 3.5 },
                { fx: "steam", x: 198, y: 2, n: 4, burst: 6, c: 0xf2f2f2, a: 0.45, life: 1.6, rise: 14, r0: 1, r1: 3.5 },
            ],
        },
    };

    // ── общие текстуры (холсты; живут весь сеанс) ─────────────────────
    function canvas(w, h) {
        const c = document.createElement("canvas");
        c.width = w; c.height = h;
        return c;
    }
    function texOf(cv, nearest) {
        const t = PIXI.Texture.from(cv);
        t.source.scaleMode = nearest ? "nearest" : "linear";
        return t;
    }
    let TX = null;
    function textures() {
        if (TX) return TX;
        // мягкий свет: радиальный градиент 64×64
        const g = canvas(64, 64), gx = g.getContext("2d");
        const gr = gx.createRadialGradient(32, 32, 0, 32, 32, 32);
        gr.addColorStop(0, "rgba(255,255,255,1)");
        gr.addColorStop(0.25, "rgba(255,255,255,0.55)");
        gr.addColorStop(0.6, "rgba(255,255,255,0.16)");
        gr.addColorStop(1, "rgba(255,255,255,0)");
        gx.fillStyle = gr;
        gx.fillRect(0, 0, 64, 64);
        // клуб дыма: мягкий круг 16×16
        const p = canvas(16, 16), px = p.getContext("2d");
        const pg = px.createRadialGradient(8, 8, 0, 8, 8, 8);
        pg.addColorStop(0, "rgba(255,255,255,0.9)");
        pg.addColorStop(0.55, "rgba(255,255,255,0.6)");
        pg.addColorStop(1, "rgba(255,255,255,0)");
        px.fillStyle = pg;
        px.fillRect(0, 0, 16, 16);
        // пиксель 1×1; блик 5×5 — «+» с ярким сердцем; лист 3×2
        const d = canvas(1, 1), dx = d.getContext("2d");
        dx.fillStyle = "#fff";
        dx.fillRect(0, 0, 1, 1);
        const s = canvas(5, 5), sx = s.getContext("2d");
        sx.fillStyle = "rgba(255,255,255,0.5)";
        sx.fillRect(2, 0, 1, 5);
        sx.fillRect(0, 2, 5, 1);
        sx.fillStyle = "#fff";
        sx.fillRect(2, 1, 1, 3);
        sx.fillRect(1, 2, 3, 1);
        const l = canvas(3, 2), lx = l.getContext("2d");
        lx.fillStyle = "#fff";
        lx.fillRect(0, 0, 2, 1);
        lx.fillRect(1, 1, 2, 1);
        // птица вдали 5×3: крылья вверх «V» и крылья вразлёт «‾v‾»
        const bird = (rows) => {
            const b = canvas(5, 3), bx = b.getContext("2d");
            bx.fillStyle = "#fff";
            rows.forEach((r, y) => [...r].forEach((ch, x) => { if (ch === "X") bx.fillRect(x, y, 1, 1); }));
            return texOf(b, true);
        };
        TX = { glow: texOf(g), puff: texOf(p), dot: texOf(d, true),
            star: texOf(s, true), leaf: texOf(l, true),
            birdUp: bird(["X...X", ".X.X.", "..X.."]),
            birdFlat: bird([".....", "XX.XX", "..X.."]) };
        return TX;
    }

    // ── подготовка текстуры типа города (раз на стихию+вид) ──────────
    const kits = new Map();
    function kit(elem, kind, tex) {
        const key = elem + "|" + kind;
        let K = kits.get(key);
        if (K && K.src === tex) return K;
        const items = (ART[elem] && ART[elem][kind]) || [];
        K = { src: tex, body: tex, per: [] };
        kits.set(key, K);
        const res = tex && tex.source && tex.source.resource;
        const needPx = items.some((it) => it.fx === "flag" || it.fx === "erase"
            || it.fx === "runes" || it.pred);
        if (!needPx || !res) return K;
        const W = tex.source.pixelWidth || tex.source.width;
        const H = tex.source.pixelHeight || tex.source.height;
        const cv = canvas(W, H), cx = cv.getContext("2d", { willReadFrequently: true });
        let im;
        try {
            cx.drawImage(res, 0, 0);
            im = cx.getImageData(0, 0, W, H);
        } catch (e) { return K; }
        const px = im.data, px0 = px.slice(); // px0 — исходник для предикатов
        let cut = false;
        items.forEach((it, idx) => {
            if (it.fx === "flag") { K.per[idx] = cutFlag(it, px, W); cut = true; }
            else if (it.fx === "erase") { erase(it, px, W); cut = true; }
            else if (it.fx === "runes") K.per[idx] = runeSectors(it, px0, W, H);
            else if (it.pred) K.per[idx] = { pts: points(it, px0, W, H) };
        });
        if (cut) {
            cx.putImageData(im, 0, 0);
            K.body = texOf(cv);
        }
        return K;
    }
    // полотнище: всё непрозрачное в рамке, кроме светлого камня, —
    // в свою текстуру; в спрайте на его месте — прозрачно (фон неба)
    function cutFlag(it, px, W) {
        const [x0, y0, x1, y1] = it.rect, fw = x1 - x0, fh = y1 - y0;
        const fc = canvas(fw, fh), fx = fc.getContext("2d");
        const fim = fx.createImageData(fw, fh), fd = fim.data;
        let n = 0;
        for (let y = y0; y < y1; y++)
            for (let x = x0; x < x1; x++) {
                const i = (y * W + x) * 4;
                if (!px[i + 3] || PRED.stone(px[i], px[i + 1], px[i + 2])) continue;
                const j = ((y - y0) * fw + (x - x0)) * 4;
                fd[j] = px[i]; fd[j + 1] = px[i + 1]; fd[j + 2] = px[i + 2]; fd[j + 3] = px[i + 3];
                px[i + 3] = 0;
                n++;
            }
        fx.putImageData(fim, 0, 0);
        return { tex: texOf(fc), x: x0, y: y0, w: fw, h: fh, px: n };
    }
    function erase(it, px, W) {
        const [x0, y0, x1, y1] = it.rect, P = PRED[it.pred || "smoke"];
        for (let y = y0; y < y1; y++)
            for (let x = x0; x < x1; x++) {
                const i = (y * W + x) * 4;
                if (px[i + 3] && P(px[i], px[i + 1], px[i + 2], px[i + 3])) px[i + 3] = 0;
            }
    }
    // точки бликов: пиксели предиката в рамке (прорежены до ~600)
    function points(it, px, W, H) {
        const [x0, y0, x1, y1] = it.area || [0, 0, W, H], P = PRED[it.pred], out = [];
        if (!P) return out;
        for (let y = Math.max(0, y0); y < Math.min(H, y1); y++)
            for (let x = Math.max(0, x0); x < Math.min(W, x1); x++) {
                const i = (y * W + x) * 4;
                if (P(px[i], px[i + 1], px[i + 2], px[i + 3])) out.push(x, y);
            }
        const step = Math.max(1, Math.ceil(out.length / 2 / 600));
        if (step === 1) return out;
        const thin = [];
        for (let i = 0; i < out.length; i += 2 * step) thin.push(out[i], out[i + 1]);
        return thin;
    }
    // карта свечения рун: пиксели предиката, высветленные к белому, с
    // размытым ореолом; разложены по секторам угла вокруг центра волны
    // (кольцо сплющено: y × ry), у каждого сектора — своя текстура по
    // его рамке
    function runeSectors(it, px, W, H) {
        const [cx0, cy0] = it.c, n = it.n || 12, ry = it.ry || 1.8;
        const P = PRED[it.pred || "rune"];
        const L = Array.from({ length: n }, () => []);
        for (let y = 0; y < H; y++)
            for (let x = 0; x < W; x++) {
                const i = (y * W + x) * 4;
                if (!P(px[i], px[i + 1], px[i + 2], px[i + 3])) continue;
                let a = Math.atan2((y - cy0) * ry, x - cx0) / TAU;
                if (a < 0) a += 1;
                L[Math.min(n - 1, Math.floor(a * n))].push(i, x, y);
            }
        const blur = it.blur || 2, pad = Math.ceil(blur * 3) + 1, out = [];
        L.forEach((S, s) => {
            if (!S.length) return;
            let bx0 = 1e9, by0 = 1e9, bx1 = -1, by1 = -1;
            for (let q = 0; q < S.length; q += 3) {
                bx0 = Math.min(bx0, S[q + 1]); bx1 = Math.max(bx1, S[q + 1]);
                by0 = Math.min(by0, S[q + 2]); by1 = Math.max(by1, S[q + 2]);
            }
            const w = bx1 - bx0 + 1 + pad * 2, h = by1 - by0 + 1 + pad * 2;
            const m = canvas(w, h), mx = m.getContext("2d");
            const mim = mx.createImageData(w, h), md = mim.data;
            for (let q = 0; q < S.length; q += 3) {
                const i = S[q], j = ((S[q + 2] - by0 + pad) * w + (S[q + 1] - bx0 + pad)) * 4;
                md[j] = px[i] + (255 - px[i]) * 0.35;
                md[j + 1] = px[i + 1] + (255 - px[i + 1]) * 0.35;
                md[j + 2] = px[i + 2] + (255 - px[i + 2]) * 0.35;
                md[j + 3] = 255;
            }
            mx.putImageData(mim, 0, 0);
            const o = canvas(w, h), ox = o.getContext("2d");
            ox.filter = "blur(" + blur + "px)";
            ox.drawImage(m, 0, 0);
            ox.drawImage(m, 0, 0); // ореол погуще
            ox.filter = "none";
            ox.globalAlpha = 0.8;
            ox.drawImage(m, 0, 0);
            out.push({ tex: texOf(o), x: bx0 - pad, y: by0 - pad, s, px: S.length / 3 });
        });
        return { sectors: out, n };
    }

    // ── украшение города ──────────────────────────────────────────────
    // псевдослучайное 0..1 от трёх чисел (стабильно во времени)
    function rnd(a, b, c) {
        const s = Math.sin(a * 12.9898 + b * 78.233 + c * 37.719) * 43758.5453;
        return s - Math.floor(s);
    }
    function lerpRGB(a, b, u) {
        const r = ((a >> 16) & 255) + (((b >> 16) & 255) - ((a >> 16) & 255)) * u;
        const g = ((a >> 8) & 255) + (((b >> 8) & 255) - ((a >> 8) & 255)) * u;
        const c = (a & 255) + ((b & 255) - (a & 255)) * u;
        return (Math.round(r) << 16) | (Math.round(g) << 8) | Math.round(c);
    }
    // c — контейнер города (анкер — низ-центр спрайта), sp — его спрайт
    // (остаётся children[0]: свечение стартового города берёт его
    // текстуру), kind — "cap" | "town". Слои поверх спрайта: свет → руны
    // → флаги → огонь → дым → частицы (подпись города кладётся после).
    // Возвращает запись для tick или null (нет данных — город статичен)
    function decorate(c, sp, poi, kind) {
        const items = ART[poi.elem] && ART[poi.elem][kind];
        if (!items || !items.length || !sp || !sp.texture || !globalThis.PIXI) return null;
        const T = textures();
        const K = kit(poi.elem, kind, sp.texture);
        sp.texture = K.body;
        const k = sp.scale.x, W = K.body.width, H = K.body.height;
        const X = (x) => (x - W / 2) * k, Y = (y) => (y - H) * k;
        const seed = (poi.gx * 7919 + poi.gy * 104729) % 1009;
        const rec = { node: c, poi, kind, k, X, Y, seed, ph: seed * 0.731,
            glows: [], flags: [], runes: [], parts: [],
            fireItems: [], fireH: [], fireLayer: null, lit: false };
        const layer = (name) => {
            const l = new PIXI.Container();
            l.eventMode = "none";
            l.label = "cityFx-" + name;
            c.addChild(l);
            return l;
        };
        const has = (...f) => items.some((it) => f.includes(it.fx));
        const add = (l, tex, col, blend) => {
            const s = new PIXI.Sprite(tex);
            s.eventMode = "none";
            if (col !== undefined) s.tint = col;
            if (blend) s.blendMode = blend;
            l.addChild(s);
            return s;
        };
        const halo = (l, col, r) => {
            const h = add(l, T.glow, col, "add");
            h.anchor.set(0.5);
            h.scale.set((r * 2 * k) / 64);
            return h;
        };
        // 1) свет: glow таблицы и свет под огнями
        if (has("glow") || items.some((it) => it.fx === "fire" && it.lr !== 0)) {
            const L = layer("light");
            const glow = (x, y, r, col, mode, a, per) => {
                const g = halo(L, col, r);
                g.position.set(X(x), Y(y));
                g.alpha = a;
                rec.glows.push({ sp: g, mode, a, s: g.scale.x, per: per || 3,
                    p: rnd(x, y, seed) * TAU });
            };
            for (const it of items) {
                if (it.fx === "glow") glow(it.x, it.y, it.r, it.c, it.mode || "lamp", it.a ?? 0.5, it.per);
                else if (it.fx === "fire" && it.lr !== 0)
                    glow(it.x, it.y - it.h * 0.45, it.lr || 18, LIGHT[it.pal || "fire"],
                        "fire", it.la ?? 0.35);
            }
        }
        // 2) руны: секторы карты свечения, волна бежит по кругу
        items.forEach((it, idx) => {
            if (it.fx !== "runes" || !K.per[idx]) return;
            const L = layer("runes"), R = K.per[idx];
            for (const q of R.sectors) {
                const s = add(L, q.tex, undefined, "add");
                s.position.set(X(q.x), Y(q.y));
                s.scale.set(k);
                rec.runes.push({ sp: s, s: q.s, n: R.n, per: it.per || 5,
                    a: it.a ?? 0.75, base: it.base ?? 0.12 });
            }
        });
        // 3) флаги: вырезанные полотнища на меше
        items.forEach((it, idx) => {
            if (it.fx !== "flag" || !K.per[idx]) return;
            const f = K.per[idx], VX = 10;
            const m = new PIXI.MeshPlane({ texture: f.tex, verticesX: VX, verticesY: 3 });
            m.eventMode = "none";
            m.label = "cityFlag";
            m.position.set(X(f.x), Y(f.y));
            m.scale.set(k);
            c.addChild(m);
            const buf = m.geometry.getAttribute("aPosition").buffer;
            rec.flags.push({ node: c, mesh: m, buf, base: Float32Array.from(buf.data),
                w: f.w, vx: VX, ph: (seed * 0.37 + idx * 1.9) % TAU,
                amp: it.amp || Math.max(1.2, Math.min(FLAG.amp, f.w * 0.11)) });
        });
        // 4) огонь: слой сейчас (порядок), пламя — при первом показе
        if (has("fire")) {
            rec.fireLayer = layer("fire");
            rec.fireItems = items.filter((it) => it.fx === "fire");
        }
        // 5) дым и пар (обычное смешивание)
        if (has("smoke", "steam")) {
            const L = layer("smoke");
            for (const it of items) {
                if (it.fx !== "smoke" && it.fx !== "steam") continue;
                const sps = [];
                for (let i = 0; i < (it.n || 5); i++) {
                    const s = add(L, T.puff, it.c ?? 0x8a8478);
                    s.anchor.set(0.5);
                    s.visible = false;
                    sps.push(s);
                }
                rec.parts.push({ kind: "smoke", it, sps, x: X(it.x), y: Y(it.y),
                    seed: rnd(it.x, it.y, seed) * 50 });
            }
        }
        // 6) частицы (свечение add)
        const PL = items.some((it) => !["glow", "fire", "runes", "flag", "erase",
            "smoke", "steam"].includes(it.fx) || (it.fx === "fire" && it.emb)) ? layer("parts") : null;
        const box = (a) => [X(a[0]), Y(a[1]), X(a[2]), Y(a[3])];
        items.forEach((it, idx) => {
            const sd = rnd(idx, it.n || 1, seed) * 50;
            if (it.fx === "fire" && it.emb) {
                const sps = [];
                for (let i = 0; i < it.emb; i++) sps.push({ dot: add(PL, T.dot, 0xffd36b, "add") });
                rec.parts.push({ kind: "rise", sps, x: X(it.x), y: Y(it.y - it.h * 0.6), seed: sd,
                    it: { v: [12, 22], life: [0.8, 1.3], c: 0xffd36b, c2: 0xff4a1a,
                        spread: 1.5 * (it.w || 1), wind: 5, fade: "lin" } });
            } else if (it.fx === "motes") {
                const sps = [];
                for (let i = 0; i < (it.n || 4); i++)
                    sps.push({ halo: halo(PL, it.c, 3), dot: add(PL, T.dot, it.c, "add") });
                rec.parts.push({ kind: "rise", sps, x: X(it.x), y: Y(it.y), seed: sd,
                    it: { v: [4, 8], life: [2.2, 3.4], c: it.c, spread: it.spread || 4,
                        wind: 0, sw: 2, swa: 1.5, fade: "sin" } });
            } else if (it.fx === "fireflies" || it.fx === "wisps" || it.fx === "vortex") {
                const sps = [];
                const hr = it.fx === "wisps" ? 4 : it.fx === "vortex" ? 2.5 : 3.5;
                for (let i = 0; i < (it.n || 8); i++)
                    sps.push({ halo: halo(PL, it.c, hr), dot: add(PL, T.dot, it.c, "add") });
                rec.parts.push({ kind: it.fx, it, sps, seed: sd,
                    area: it.area ? box(it.area) : null, x: X(it.x || 0), y: Y(it.y || 0) });
            } else if (it.fx === "sparkle") {
                const sps = [];
                for (let i = 0; i < (it.n || 3); i++) {
                    const s = add(PL, T.dot, it.c ?? 0xffffff, "add");
                    s.visible = false;
                    sps.push(s);
                }
                rec.parts.push({ kind: "sparkle", it, sps, seed: sd, X, Y,
                    pts: (K.per[idx] && K.per[idx].pts) || [] });
            } else if (it.fx === "leaves") {
                const sps = [];
                for (let i = 0; i < (it.n || 3); i++) {
                    const s = add(PL, T.leaf, it.cs[0]);
                    s.anchor.set(0.5, 0);
                    sps.push(s);
                }
                rec.parts.push({ kind: "leaves", it, sps, seed: sd, area: box(it.area) });
            } else if (it.fx === "birds") {
                const sps = [];
                for (let i = 0; i < (it.n || 3); i++) sps.push(add(PL, T.birdFlat, it.c ?? 0x34303a));
                rec.parts.push({ kind: "birds", it, sps, seed: sd, x: X(it.x), y: Y(it.y) });
            }
        });
        return rec;
    }

    // пламя города — при первом показе (pixelfx: свой холст на огонь)
    function light(r) {
        r.lit = true;
        const FX = globalThis.GAME_FX;
        if (!FX || !FX.available || !r.fireLayer || r.fireLayer.destroyed) return;
        const mod = globalThis.PIXELFX && PIXELFX.fx["fire/beacon"];
        r.fireItems.forEach((it, i) => {
            const o = {
                x: r.X(it.x), y: r.Y(it.y), seed: r.seed + i * 17,
                palette: PAL[it.pal || "fire"] || undefined,
                opts: { height: it.h, width: it.w || 1, glowR: it.gr || 13,
                    glow: it.glow ?? 0.85 },
                pauseNode: r.node, // вне экрана пламя стоит (pixelfx.js)
            };
            if (r.k !== 1 && mod) o.size = mod.meta.size[1] * r.k;
            const h = FX.spawn(r.fireLayer, "fire/beacon", o);
            if (!h) return;
            h.sprite.label = "cityFire";
            // поверх НАРИСОВАННОГО огня — светом (add): тёмные кромки
            // языков не пачкают мягкий арт, яркое сердце пляшет (A/B W226)
            h.sprite.blendMode = it.blend || "add";
            r.fireH.push(h);
        });
    }

    // ── шаги анимации ─────────────────────────────────────────────────
    function stepGlow(g, t) {
        const p = g.p;
        let f;
        switch (g.mode) {
            case "fire": // дрожащий свет огня, чуть «дышит» размером
                f = 0.74 + 0.14 * Math.sin(t * 9.3 + p) + 0.08 * Math.sin(t * 15.1 + p * 2.3)
                    + 0.04 * Math.sin(t * 23.7 + p * 1.7);
                g.sp.scale.set(g.s * (0.95 + 0.05 * f));
                break;
            case "lamp": // фонарь: ровно, с лёгкой дрожью
                f = 0.9 + 0.05 * Math.sin(t * 2.1 + p) + 0.05 * Math.sin(t * 6.7 + p * 1.9);
                break;
            case "pulse": // магия дышит
                f = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin((t * TAU) / g.per + p));
                break;
            case "ghost": { // призрак тает почти до нуля и проступает
                const s = 0.5 + 0.5 * Math.sin((t * TAU) / g.per + p);
                f = 0.15 + 0.85 * s * s;
                break;
            }
            case "twinkle": // огоньки гирлянды — каждый в своём ритме
                f = 0.55 + 0.45 * Math.sin(t * (1.6 + (p % 1.3)) + p * 3);
                break;
            default: f = 1;
        }
        g.sp.alpha = g.a * f;
    }
    // волна по рунам: яркая полоса (гаусс по секторам) обходит кольцо
    function stepRune(q, t) {
        const ph = (((t / q.per) % 1) + 1) % 1;
        let d = Math.abs(ph - q.s / q.n);
        if (d > 0.5) d = 1 - d;
        const z = d * q.n, band = Math.exp(-(z * z) / 3.9);
        q.sp.alpha = q.a * (q.base + (1 - q.base) * band);
    }
    const STEP = {
        // клубы дыма/пара: всплывают, растут, сносит ветром вправо;
        // у пара (burst) — порывами: клубы вне «вдоха» невидимы
        smoke(e, t) {
            const it = e.it, n = e.sps.length, L = it.life || 3.6;
            const r0 = it.r0 ?? 1.5, r1 = it.r1 ?? 5;
            for (let i = 0; i < n; i++) {
                const sp = e.sps[i];
                const T = t + (i * L) / n, cyc = Math.floor(T / L), age = T - cyc * L, u = age / L;
                let a = (it.a ?? 0.4) * Math.min(1, u * 5) * (1 - u);
                if (it.burst) a *= Math.max(0, Math.sin((TAU * (cyc * L)) / it.burst + e.seed));
                if (a <= 0.004) { sp.visible = false; continue; }
                sp.visible = true;
                const j = rnd(i, cyc, e.seed) - 0.5;
                sp.position.set(
                    e.x + j * (it.spread ?? 3) + (it.wind ?? 5) * age * u
                        + Math.sin(age * 1.4 + i * 2.1) * 1.2 * u,
                    e.y - (it.rise ?? 9) * age);
                sp.scale.set(((r0 + (r1 - r0) * u) * 2) / 16);
                sp.alpha = a;
            }
        },
        // всплывающие точки: искры костра (быстро, остывают оранжевый →
        // красный) и магическая пыль (медленно, с ореолом)
        rise(e, t) {
            const it = e.it, n = e.sps.length, [L0, L1] = it.life, [v0, v1] = it.v;
            for (let i = 0; i < n; i++) {
                const d = e.sps[i];
                const L = L0 + (L1 - L0) * rnd(i, 7, e.seed);
                const T = t + (i * L) / n + rnd(i, 3, e.seed) * L;
                const cyc = Math.floor(T / L), age = T - cyc * L, u = age / L;
                const vy = v0 + (v1 - v0) * rnd(i, cyc, e.seed + 1);
                const x = e.x + (rnd(i, cyc, e.seed + 2) - 0.5) * 2 * it.spread
                    + Math.sin(age * (it.sw || 5) + i * 1.7) * (it.swa || 1)
                    + it.wind * age * age * 0.5;
                const y = e.y - vy * age * (1 - 0.3 * u);
                const a = it.fade === "sin" ? Math.sin(Math.PI * u) : Math.min(1, u * 10) * (1 - u);
                d.dot.position.set(Math.round(x), Math.round(y));
                d.dot.alpha = a;
                if (it.c2 !== undefined) d.dot.tint = lerpRGB(it.c, it.c2, u);
                if (d.halo) { d.halo.position.set(x + 0.5, y + 0.5); d.halo.alpha = a * 0.5; }
            }
        },
        // светлячки: кружат по фигурам Лиссажу, мигают каждый в своём
        // ритме (гаснут совсем)
        fireflies(e, t) {
            const [x0, y0, x1, y1] = e.area, s = e.seed;
            e.sps.forEach((d, i) => {
                const cx = x0 + rnd(i, 1, s) * (x1 - x0), cy = y0 + rnd(i, 2, s) * (y1 - y0);
                const rx = 4 + 8 * rnd(i, 3, s), ry = 3 + 5 * rnd(i, 4, s), w = 0.22 + 0.3 * rnd(i, 5, s);
                const x = cx + rx * Math.sin(t * w + i * 2.3), y = cy + ry * Math.sin(t * w * 1.37 + i * 1.1);
                const P = 2.4 + 2.2 * rnd(i, 6, s), ph = (((t / P + rnd(i, 8, s)) % 1) + 1) % 1;
                const b = ph < 0.5 ? Math.sin((Math.PI * ph) / 0.5) : 0;
                d.dot.position.set(Math.round(x), Math.round(y));
                d.dot.alpha = b;
                d.halo.position.set(x + 0.5, y + 0.5);
                d.halo.alpha = b * 0.55;
            });
        },
        // души: проступают в случайном месте погоста, всплывают с
        // покачиванием и тают
        wisps(e, t) {
            const it = e.it, [x0, y0, x1, y1] = e.area, n = e.sps.length, L = it.life || 4.5;
            e.sps.forEach((d, i) => {
                const T = t + (i * L) / n, cyc = Math.floor(T / L), age = T - cyc * L, u = age / L;
                const sx = x0 + rnd(i, cyc, e.seed) * (x1 - x0), sy = y0 + rnd(i, cyc, e.seed + 1) * (y1 - y0);
                const x = sx + Math.sin(age * 1.9 + i) * 2.5, y = sy - (it.rise ?? 7) * age;
                const a = (it.a ?? 0.9) * Math.sin(Math.PI * u);
                d.dot.position.set(Math.round(x), Math.round(y));
                d.dot.alpha = a;
                d.halo.position.set(x + 0.5, y + 0.5);
                d.halo.alpha = a * 0.6;
            });
        },
        // воронка: точки по сплющенной спирали затягивает в центр
        vortex(e, t) {
            const it = e.it, n = e.sps.length, L = it.life || 2.6;
            e.sps.forEach((d, i) => {
                const T = t + (i * L) / n, cyc = Math.floor(T / L), age = T - cyc * L, u = age / L;
                const ang = rnd(i, cyc, e.seed) * TAU + u * TAU * (it.turns ?? 1.2), rr = 1 - u * 0.85;
                const x = e.x + Math.cos(ang) * it.rx * rr, y = e.y + Math.sin(ang) * it.ry * rr;
                const a = (it.a ?? 1) * Math.sin(Math.PI * u);
                d.dot.position.set(Math.round(x), Math.round(y));
                d.dot.alpha = a;
                d.halo.position.set(x + 0.5, y + 0.5);
                d.halo.alpha = a * 0.4;
            });
        },
        // блики: короткая вспышка-звёздочка на случайном пикселе
        // предиката (вода, грань кристалла, звезда на крыше)
        sparkle(e, t) {
            const it = e.it, n = e.sps.length, P = e.pts, D = it.dur || 0.5;
            e.sps.forEach((sp, i) => {
                const Li = (it.life || 2.6) * (0.75 + 0.5 * rnd(i, 0, e.seed));
                const T = t + (i * Li) / n + rnd(i, 9, e.seed) * Li;
                const cyc = Math.floor(T / Li), age = T - cyc * Li;
                if (age > D || P.length < 2) { sp.visible = false; return; }
                const q = Math.sin((Math.PI * age) / D);
                const j = Math.floor(rnd(i, cyc, e.seed) * (P.length / 2)) * 2;
                const big = q > 0.55;
                sp.visible = true;
                sp.texture = big ? e.T.star : e.T.dot;
                sp.anchor.set(big ? 0.4 : 0);
                sp.position.set(e.X(P[j]), e.Y(P[j + 1]));
                sp.alpha = (it.a ?? 1) * q;
            });
        },
        // птицы: кружат эллипсом над городом, машут крыльями и
        // временами парят (крылья вразлёт)
        birds(e, t) {
            const it = e.it, n = e.sps.length, P = it.per || 10;
            e.sps.forEach((sp, i) => {
                const a = (t * TAU) / P + (i * TAU) / n + rnd(i, 1, e.seed) * 0.8;
                const x = e.x + Math.cos(a) * it.rx + Math.sin(t * 0.7 + i * 2) * 3;
                const y = e.y + Math.sin(a) * it.ry + Math.sin(t * 2.1 + i) * 1.5;
                const glide = Math.sin(t * 0.9 + i * 2.4) > 0.35;
                sp.texture = !glide && Math.sin(t * 9 + i * 1.3) > 0 ? e.T.birdUp : e.T.birdFlat;
                sp.position.set(Math.round(x) - 2, Math.round(y) - 1);
            });
        },
        // листопад: лист планирует из кроны, кувыркается (ребром — 1 px)
        leaves(e, t) {
            const it = e.it, [x0, y0, x1, y1] = e.area, n = e.sps.length, L = it.life || 5.5;
            e.sps.forEach((sp, i) => {
                const T = t + (i * L) / n, cyc = Math.floor(T / L), age = T - cyc * L, u = age / L;
                const sx = x0 + rnd(i, cyc, e.seed) * (x1 - x0), sy = y0 + rnd(i, cyc, e.seed + 1) * (y1 - y0);
                sp.position.set(Math.round(sx + Math.sin(age * 1.7 + i * 2) * 4 + (it.wind ?? 3) * age),
                    Math.round(sy + (it.fall ?? 8) * age));
                sp.scale.set(Math.abs(Math.cos(age * 3.3 + i)) < 0.35 ? 1 / 3 : 1, 1);
                sp.alpha = Math.min(1, u * 8) * Math.min(1, (1 - u) * 4);
                sp.tint = it.cs[Math.floor(rnd(i, cyc, e.seed + 2) * it.cs.length)];
            });
        },
    };

    // тик всех украшенных городов: только видимые (POI вне экрана
    // прячет updatePoiVisibility мира); первое появление — пламя
    function tick(list) {
        if (!list || !list.length) return;
        const t = performance.now() / 1000;
        for (const r of list) {
            if (r.node.destroyed || !r.node.visible) continue;
            if (!r.lit) light(r);
            const tt = t + r.ph;
            for (const g of r.glows) stepGlow(g, tt);
            for (const f of r.flags) waveFlag(f, t);
            for (const q of r.runes) stepRune(q, tt);
            for (const e of r.parts) {
                if (!e.T) e.T = TX;
                STEP[e.kind](e, tt);
            }
        }
    }

    globalThis.GAME_CITYFX = { ART, PAL, PRED, FLAG, waveFlag, decorate, tick, kit,
        kits: () => kits };
})();
