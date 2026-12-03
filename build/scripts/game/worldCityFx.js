// ЖИВЫЕ ГОРОДА И ВХОДЫ В ПОДЗЕМЕЛЬЯ ОТКРЫТОГО МИРА → globalThis.GAME_CITYFX.
// W226 (юзер: «сделай города и столицы в открытом мире тоже
// анимированными … мерцание, развевающиеся флаги, огонь»); W227 (юзер:
// «сделай входы в подземелья в открытом мире то же анимированными»).
// Грузится ДО world.js: тот берёт отсюда палитры пламени (PAL) и волну
// флага (waveFlag) для башен W225.
//
// Город мира — один спрайт юзера images/sities/<стихия>/{0,1}.png
// (288 px, масштаб 1), вход в подземелье — images/objects/dungeons/<id>.png
// (≤192 px, масштаб 1). Анимация кладётся поверх по таблицам
// ART[стихия][cap|town] и CAVE[id данжа]; точки — пиксели спрайта
// (0,0 — левый верх). Входам (W227) добавлены свои виды — после списка
// W226 ниже. Виды W226:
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
// Виды W227 (входы):
//  · light  — карта свечения своих пикселей арта (обобщение runes):
//             mode wave (волна по кругу), pulse (дышит), flash (вспышки
//             молний), flicker (жар); area — рамка поиска пикселей;
//  · spin   — вращение круга арта: копия с мягким краем поверх
//             неподвижного оригинала (вихри порталов; keep — пиксели,
//             что лежат поверх вращения: струя песка) или вырез (cut —
//             шестерни в воздухе);
//  · swing  — вырезанная деталь на фоне неба качается вокруг точки
//             подвеса (клетка и крюк на цепях); bob — парит вверх-вниз;
//             billow — нарисованный столб дыма над курганом вытягивается
//             и колышется от основания (основание стоит — шва нет);
//  · banner — знамя на стене/стволе: вырез полотнища по рядам, место в
//             спрайте заплатывается соседями, полотнище колышет меш;
//  · erase small — стереть мелкие оторванные детали (нарисованные птицы,
//             искры — их заменяют живые);
//  · частицы: eyes (глаза во тьме загораются и моргают), drips (капель
//             с сосулек), stream (струя песка), snow, bats (летучие мыши),
//             ripples (круги по воде), hand (секундная стрелка часов),
//             clouds (облака плывут), sparks (искры), arcs (разряды
//             молний — Graphics, перерисовка на смене разряда).
// W231 (юзер: «сделай здания в городах анимированными, по принципу как ты
// проанимировал подземелья и города в открытом мире»): тем же движком
// оживают здания сцены города (dungeon.js, makeObjectNode → decorate(…,
// "bld")); таблица BLD[стихия][тип здания] — отдельный файл данных
// cityBldFx.js (грузится следом). Спрайт здания — 384 px арта в масштабе
// 0.5 на кромке пятна: точки таблиц переводятся от позиции и анкера
// спрайта. Новые виды: meteor (падающая звезда), butterflies (бабочки);
// поля: hand — per/sweep/hw, eyes — eh, spin — r0 (крутится только
// кольцо шестерни, циферблат в середине стоит), light — ph (своя фаза).
// Частицы детерминированы: состояние i-й — функция времени (свой цикл и
// сид цикла), без аллокаций в тике. Подготовка текстур (вырезы, стирание,
// карты свечения, точки бликов) — один раз на тип города или вход, кэш
// модуля переживает перевход в мир.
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
    // знамя (W227) висит на перекладине: волна бежит сверху вниз, размах
    // растёт к нижнему краю (выше кромки полотнища top — 0), нижний край
    // чуть подтягивается на взмахе; gust — медленные порывы
    function waveBanner(f, t) {
        const d = f.buf.data, b = f.base, A = f.amp;
        const gust = 0.7 + 0.3 * Math.sin(t * 0.77 + f.ph);
        for (let i = 0; i < d.length; i += 2) {
            const v = Math.max(0, (b[i + 1] - f.top) / (f.h - f.top));
            const a = t * f.w0 - v * 2.6 + f.ph + (b[i] / f.w) * 0.5;
            d[i] = b[i] + A * gust * Math.pow(v, 1.3) * Math.sin(a);
            d[i + 1] = b[i + 1] - A * 0.15 * v * (1 - Math.cos(a));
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
        // W227 (входы):
        // бирюза: руны и родник Подземных ключей, кольцо огней Магодрома
        cyan: (r, g, b, a) => a > 150 && b > 170 && g > 150 && r < 150 && b - r > 50,
        // ткань знамён: синяя (Белая пуща) и алая (Залы Чести)
        blue: (r, g, b, a) => a > 100 && b > 90 && b > r + 40 && b > g + 5,
        red: (r, g, b, a) => a > 100 && r > 110 && r > g + 50 && r > b + 40,
        // золото: корона, купола, сундук
        gold: (r, g, b, a) => a > 200 && r > 200 && g > 150 && b < 110 && r - b > 100,
        // лава: яркий оранжево-красный
        lava: (r, g, b, a) => a > 150 && r > 190 && g < 150 && b < 90 && r - g > 70,
        // нарисованные молнии и разряды: голубое свечение
        bolt: (r, g, b, a) => a > 100 && b > 170 && g > 170 && b - r > 25,
        // струя песка поверх синего вихря, в т.ч. блёклая и смешанная с
        // ним по краям (не синее синего вихря); только в полосе keepRect
        sandy: (r, g, b, a) => a > 100 && ((r > 35 && r - b > -12)
            || (r > 90 && r - b > -45 && g <= r + 10)),
        // ядовитые испарения: яркая зелень
        toxic: (r, g, b, a) => a > 60 && g > 150 && g - r > 40 && g - b > 40,
        // светлый песок (горка на ступенях)
        sandhi: (r, g, b, a) => a > 200 && r > 230 && g > 195 && b < 150,
        // W231 (здания городов):
        // всё в рамке (стереть нарисованный дым целиком, с контуром —
        // рамка строго над трубой)
        any: () => true,
        // светящиеся знаки рун на камнях: светло-голубые до белого (пол
        // Мудрости — голубой, но темнее: b < 235)
        glyph: (r, g, b, a) => a > 200 && b > 238 && g > 200 && r > 150,
        // блики латуни (кольца планетария Времени)
        brass: (r, g, b, a) => a > 200 && r > 180 && g > 150 && b < 150 && r - b > 60,
        // блики серебра: шлемы, латы (серое без цвета, светлое)
        silver: (r, g, b, a) => a > 200 && span(r, g, b) < 30 && Math.max(r, g, b) > 160,
        // тёмно-синяя ткань знамён (Мудрость, Время)
        navy: (r, g, b, a) => a > 100 && b > 70 && b - r > 25 && b - g > 20 && r < 110,
        // зелёная ткань знамён Роста
        cloth: (r, g, b, a) => a > 100 && g > 70 && g - r > 25 && g - b > 15,
        // розово-лиловые окна Мудрости
        pink: (r, g, b, a) => a > 150 && r > 170 && b > 170 && g < 170,
        // непрозрачное тело (фонарь без нарисованного ореола вокруг)
        opaque: (r, g, b, a) => a > 220,
        // спирали галактики и туманности: яркое сине-белое и лавандовое
        nebula: (r, g, b, a) => a > 200 && b > 170 && (r > 120 || g > 150),
        // жар горна: оранжево-жёлтое пламя и угли
        forge: (r, g, b, a) => a > 150 && r > 210 && g > 90 && b < 120 && r - b > 120,
        // тёплый свет окон: жёлто-оранжевый
        warm: (r, g, b, a) => a > 150 && r > 200 && g > 140 && b < 150 && r - b > 80,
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

    // ── ТАБЛИЦА ВХОДОВ В ПОДЗЕМЕЛЬЯ (W227) ────────────────────────────
    // ключ — id данжа (GAME_DATA.CAVES), точки — пиксели спрайта входа
    // images/objects/dungeons/<id>.png (масштаб 1). Поля — как у городов,
    // плюс: light: mode, pred, area, c/n/ry (wave), per, a, base;
    //   spin: c — центр, r — радиус, soft — мягкий край копии, per — с на
    //     оборот (минус — против часовой), keep — предикат неподвижного
    //     поверх (только в рамке keepRect), cut — вырез (деталь на фоне неба);
    //   billow: rect — вырез столба, base — середина основания, amp — рост,
    //     skew — наклон (рад), per;
    //   swing: rects — вырез, pivot — подвес, amp — размах (°), per;
    //   bob: rect, amp (px), per; banner: rect, pred, gap — заливка
    //     просветов ткани, pad/padY — обвод, amp (px), per;
    //   eyes: area (у пар — свои участки по x), n — пар, gap — меж глаз,
    //     ew — ширина глаза, per; drips: pts [x, y, пол];
    //   stream: x, y0→y1, speed; snow/clouds: area; bats: x, y, rx, ry;
    //   ripples: area, pred; hand: c, len, col; sparks: x, y, spread;
    //   arcs: from — точки, dir/spread (°), len, rate — цикл разряда, p —
    //     доля циклов с разрядом
    const CAVE = {
        // Гоблинские пещеры: факелы у проёма, во тьме — глаза гоблинов
        gob: [
            { fx: "fire", x: 52.5, y: 67, h: 9, w: 1, lr: 18, la: 0.4, emb: 3 },
            { fx: "fire", x: 141, y: 67, h: 9, w: 1, lr: 18, la: 0.4, emb: 3 },
            { fx: "smoke", x: 52.5, y: 55, n: 3, c: 0x4a423c, a: 0.25, r0: 1, r1: 3.5, life: 2.6, rise: 8, wind: 3 },
            { fx: "smoke", x: 141, y: 55, n: 3, c: 0x4a423c, a: 0.25, r0: 1, r1: 3.5, life: 2.6, rise: 8, wind: 3 },
            { fx: "eyes", area: [78, 76, 118, 102], n: 3, c: 0xff3a1a, gap: 4, ew: 2, per: 5.5 },
        ],
        // Роща Роста: фонари-цветы дышат, Хранитель открывает глаза,
        // в дупле — зелёный свет, светлячки, листопад
        grw: [
            { fx: "glow", x: 66, y: 75.5, r: 10, c: 0xe2ff7a, mode: "pulse", a: 0.55, per: 3.4 },
            { fx: "glow", x: 120, y: 81, r: 10, c: 0xe2ff7a, mode: "pulse", a: 0.55, per: 3.9 },
            { fx: "glow", x: 149, y: 83, r: 10, c: 0xe2ff7a, mode: "pulse", a: 0.55, per: 3.1 },
            { fx: "glow", x: 130, y: 107, r: 10, c: 0xe2ff7a, mode: "pulse", a: 0.55, per: 3.6 },
            { fx: "glow", x: 53.5, y: 116.5, r: 11, c: 0xe2ff7a, mode: "pulse", a: 0.6, per: 4.2 },
            { fx: "glow", x: 86.5, y: 61, r: 4, c: 0xa6ff5a, mode: "wake", a: 0.9, per: 9, ph: 0 },
            { fx: "glow", x: 102.5, y: 61, r: 4, c: 0xa6ff5a, mode: "wake", a: 0.9, per: 9, ph: 0 },
            { fx: "glow", x: 96, y: 134, r: 16, c: 0x7dff6a, mode: "pulse", a: 0.22, per: 5 },
            { fx: "motes", x: 66, y: 78, n: 2, c: 0xeaffa0, spread: 2 },
            { fx: "motes", x: 130, y: 110, n: 2, c: 0xeaffa0, spread: 2 },
            { fx: "motes", x: 53.5, y: 119, n: 2, c: 0xeaffa0, spread: 2 },
            { fx: "fireflies", area: [12, 60, 182, 150], n: 9, c: 0xd8ff6a },
            { fx: "leaves", area: [20, 4, 172, 44], n: 5, cs: [0x4f8f2a, 0x7cb83a, 0xb8cf4a] },
        ],
        // Подземные ключи: по рунам арки бежит свет, родник дышит
        // бирюзой и идёт кругами, капель с сосулек, холодный пар,
        // огоньки духов парят, блики на кристаллах
        wis: [
            { fx: "light", mode: "wave", pred: "cyan", area: [50, 28, 140, 106], c: [95, 80], n: 16, per: 4.2, a: 0.8, base: 0.15, ry: 1 },
            { fx: "light", mode: "pulse", pred: "cyan", area: [56, 104, 146, 160], per: 3.4, a: 0.5, base: 0.25 },
            { fx: "glow", x: 96, y: 118, r: 26, c: 0x43d3e3, mode: "pulse", a: 0.3, per: 3.4 },
            { fx: "ripples", area: [72, 108, 122, 125], pred: "cyan", n: 2, c: 0xc8fcff },
            { fx: "drips", pts: [[84, 70, 112], [105, 72, 114], [115, 70, 112]], c: 0xd8fbff, per: 3 },
            { fx: "smoke", x: 96, y: 108, n: 5, c: 0xdff6ff, a: 0.18, r0: 3, r1: 9, life: 4.6, rise: -2.5, wind: 0, spread: 24 },
            { fx: "bob", rect: [5, 33, 22, 60], amp: 2, per: 3.2 },
            { fx: "bob", rect: [176, 64, 192, 92], amp: 2, per: 3.8 },
            { fx: "glow", x: 13, y: 50, r: 10, c: 0x6fb8ff, mode: "pulse", a: 0.5, per: 3.2 },
            { fx: "glow", x: 184, y: 83, r: 10, c: 0x6fb8ff, mode: "pulse", a: 0.5, per: 3.8 },
            { fx: "glow", x: 42, y: 96.5, r: 9, c: 0x6fb8ff, mode: "pulse", a: 0.5, per: 2.7 },
            { fx: "glow", x: 146.5, y: 67, r: 9, c: 0x6fb8ff, mode: "pulse", a: 0.5, per: 3 },
            { fx: "motes", x: 42, y: 92, n: 2, c: 0xbfe0ff, spread: 2 },
            { fx: "motes", x: 146.5, y: 62, n: 2, c: 0xbfe0ff, spread: 2 },
            { fx: "sparkle", area: [140, 12, 172, 50], pred: "shine", n: 2, c: 0xffffff },
            { fx: "sparkle", area: [34, 110, 62, 138], pred: "shine", n: 1, c: 0xffffff },
            { fx: "sparkle", area: [138, 108, 166, 138], pred: "shine", n: 1, c: 0xffffff },
        ],
        // Земли мёртвых: зелёное пламя жаровен, глазницы черепов тлеют,
        // из ворот по ступеням стелется туман, души, летучие мыши
        dec: [
            { fx: "fire", x: 46, y: 106, h: 11, w: 1.15, pal: "green", lr: 22, la: 0.45, emb: 3, ec: [0xa6ffb0, 0x1fa35c] },
            { fx: "fire", x: 139.5, y: 106, h: 11, w: 1.15, pal: "green", lr: 22, la: 0.45, emb: 3, ec: [0xa6ffb0, 0x1fa35c] },
            { fx: "glow", x: 62, y: 47.5, r: 2.5, c: 0x8dffb0, mode: "ghost", a: 0.9, per: 4.4, ph: 1 },
            { fx: "glow", x: 64.5, y: 47.5, r: 2.5, c: 0x8dffb0, mode: "ghost", a: 0.9, per: 4.4, ph: 1 },
            { fx: "glow", x: 124, y: 47.5, r: 2.5, c: 0x8dffb0, mode: "ghost", a: 0.9, per: 4.4, ph: 3.2 },
            { fx: "glow", x: 126.5, y: 47.5, r: 2.5, c: 0x8dffb0, mode: "ghost", a: 0.9, per: 4.4, ph: 3.2 },
            { fx: "glow", x: 91, y: 66, r: 18, c: 0x5fe8a0, mode: "pulse", a: 0.28, per: 4.2 },
            { fx: "smoke", x: 91, y: 90, n: 7, c: 0xb8ffd4, a: 0.3, r0: 3, r1: 10, life: 5.5, rise: -3.2, wind: 0, spread: 18 },
            { fx: "wisps", area: [20, 30, 170, 95], n: 4, c: 0x9dffd0 },
            { fx: "bats", x: 100, y: 26, rx: 44, ry: 9, n: 3, c: 0x171220, per: 7 },
        ],
        // Белая пуща: синие знамёна с оленем колышутся на стволах, берёзы
        // роняют листья, светлячки, блики на щитах, птицы над кронами
        gh: [
            { fx: "banner", rect: [25, 59, 40, 99], pred: "blue", gap: 7, pad: 1, amp: 1.5, per: 2.8 },
            { fx: "banner", rect: [148, 57, 164, 98], pred: "blue", gap: 7, pad: 1, amp: 1.5, per: 3.1 },
            { fx: "leaves", area: [4, 6, 48, 44], n: 3, cs: [0x7fbf3f, 0xa8d05a, 0xd8c85a] },
            { fx: "leaves", area: [124, 6, 186, 44], n: 3, cs: [0x7fbf3f, 0xa8d05a, 0xd8c85a] },
            { fx: "fireflies", area: [16, 40, 176, 140], n: 7, c: 0xe8ff9a },
            { fx: "sparkle", area: [46, 86, 64, 110], pred: "star", n: 1, c: 0xffffff },
            { fx: "sparkle", area: [126, 86, 144, 110], pred: "star", n: 1, c: 0xffffff },
            { fx: "birds", x: 96, y: 16, rx: 64, ry: 9, n: 2, c: 0x3a3028, per: 12 },
        ],
        // Некро-раскопки: нарисованные столбы ядовитого дыма клубятся
        // (вырез над курганом, рост и наклон от основания), с вершин
        // срываются клочья, зелень дышит светом, фонари на лесах дрожат,
        // из шахты — свечение и пузыри; мелкие нарисованные клочки стёрты
        nec: [
            { fx: "erase", small: 15 },
            { fx: "billow", rect: [54, 4, 88, 27], base: [70, 27], amp: 0.14, skew: 0.1, per: 3.4 },
            { fx: "billow", rect: [155, 33, 180, 58], base: [166, 58], amp: 0.14, skew: 0.12, per: 3.9 },
            { fx: "billow", rect: [22, 33, 40, 56], base: [31, 56], amp: 0.14, skew: 0.12, per: 3.1 },
            { fx: "light", mode: "pulse", pred: "toxic", area: [0, 27, 192, 110], per: 2.8, a: 0.7, base: 0.15, blur: 3 },
            { fx: "smoke", x: 69, y: 10, n: 5, c: 0xb49ca4, a: 0.5, r0: 2, r1: 6, life: 3, rise: 5, wind: 2 },
            { fx: "smoke", x: 168, y: 40, n: 4, c: 0xb49ca4, a: 0.45, r0: 2, r1: 5.5, life: 3, rise: 5, wind: 2 },
            { fx: "smoke", x: 30, y: 38, n: 4, c: 0xb49ca4, a: 0.45, r0: 2, r1: 5.5, life: 3, rise: 5, wind: -2 },
            { fx: "motes", x: 70, y: 22, n: 3, c: 0x9dff6a, spread: 5 },
            { fx: "motes", x: 150, y: 74, n: 3, c: 0x9dff6a, spread: 8 },
            { fx: "glow", x: 11.5, y: 81.5, r: 9, c: 0x9dff6a, mode: "fire", a: 0.6 },
            { fx: "glow", x: 183, y: 91, r: 9, c: 0x9dff6a, mode: "fire", a: 0.6 },
            { fx: "glow", x: 97, y: 116, r: 16, c: 0x6fe05a, mode: "pulse", a: 0.35, per: 3.6 },
            { fx: "motes", x: 97, y: 120, n: 6, c: 0xb8ff7a, spread: 6 },
        ],
        // Залы Чести: огонь в чашах, алые знамёна с солнцем колышутся на
        // стене, корона сияет, блики на доспехах статуй, голуби
        hon: [
            { fx: "fire", x: 37, y: 127, h: 13, w: 1.4, lr: 22, la: 0.45, emb: 4 },
            { fx: "fire", x: 153.5, y: 128, h: 13, w: 1.4, lr: 22, la: 0.45, emb: 4 },
            { fx: "banner", rect: [36, 29, 57, 77], pred: "red", gap: 3, pad: 1, amp: 1.2, per: 3.3 },
            { fx: "banner", rect: [134, 29, 155, 76], pred: "red", gap: 3, pad: 1, amp: 1.2, per: 3.6 },
            { fx: "glow", x: 95, y: 29, r: 11, c: 0xffd76a, mode: "pulse", a: 0.32, per: 3.2 },
            { fx: "sparkle", area: [84, 20, 106, 36], pred: "gold", n: 2, c: 0xffffff },
            { fx: "sparkle", area: [44, 66, 70, 118], pred: "star", n: 1, c: 0xffffff },
            { fx: "sparkle", area: [122, 66, 148, 118], pred: "star", n: 1, c: 0xffffff },
            { fx: "birds", x: 96, y: 12, rx: 58, ry: 7, n: 2, c: 0xf4f0e6, per: 10 },
        ],
        // Пески Времени: вихрь в портале вращается (струя песка поверх
        // стоит) и втягивает искры, песок сыплется из часов, секундная
        // стрелка, снег
        tim: [
            { fx: "spin", c: [92.5, 104], r: 19, soft: 6, per: -8, keep: "sandy", keepRect: [94, 60, 102, 140] },
            { fx: "glow", x: 92.5, y: 104, r: 24, c: 0x7a6cff, mode: "pulse", a: 0.3, per: 4 },
            { fx: "vortex", x: 92.5, y: 104, rx: 17, ry: 22, n: 8, c: 0xc8c0ff, life: 2.4 },
            { fx: "stream", x: 96.5, y0: 50, y1: 57, n: 3, c: 0xffe08a, c2: 0xfff1c0, speed: 20 },
            { fx: "stream", x: 97.5, y0: 68, y1: 136, n: 14, c: 0xffd870, c2: 0xfff1c0, speed: 46 },
            { fx: "sparkle", area: [84, 132, 114, 172], pred: "sandhi", n: 2, c: 0xffffff },
            { fx: "hand", c: [128, 108.5], len: 5, col: 0x6a1010 },
            { fx: "snow", area: [8, 0, 180, 160], n: 10, c: 0xffffff },
        ],
        // Рыжий лес: древо горит — живое пламя в кроне и у корней, дым,
        // искры вихрем, жар из логова и глаза зверя во тьме
        sgr: [
            { fx: "erase", small: 25 },
            { fx: "fire", x: 136, y: 27, h: 9, w: 1.4, lr: 16, la: 0.35, emb: 2 },
            { fx: "fire", x: 37, y: 25, h: 7, w: 1.1, lr: 14, la: 0.3, emb: 2 },
            { fx: "fire", x: 62, y: 35, h: 7, w: 1.1, lr: 14, la: 0.3 },
            { fx: "fire", x: 24.5, y: 87, h: 9, w: 1, lr: 14, la: 0.3, emb: 2 },
            { fx: "fire", x: 116, y: 66, h: 6, w: 1, lr: 12, la: 0.3 },
            { fx: "fire", x: 156, y: 63, h: 7, w: 1, lr: 12, la: 0.3, emb: 2 },
            { fx: "glow", x: 71.5, y: 58, r: 7, c: 0xff8a2a, mode: "fire", a: 0.45 },
            { fx: "glow", x: 61, y: 70, r: 7, c: 0xff8a2a, mode: "fire", a: 0.45 },
            { fx: "glow", x: 159.5, y: 38, r: 7, c: 0xff8a2a, mode: "fire", a: 0.45 },
            { fx: "fire", x: 46, y: 119, h: 13, w: 2.2, lr: 26, la: 0.45, emb: 5 },
            { fx: "fire", x: 130.5, y: 109, h: 9, w: 1.3, lr: 18, la: 0.4, emb: 3 },
            { fx: "fire", x: 152.5, y: 123, h: 11, w: 1.2, lr: 18, la: 0.4, emb: 3 },
            { fx: "smoke", x: 46, y: 102, n: 5, c: 0x3a322c, a: 0.32, r0: 2, r1: 7, life: 4, rise: 10, wind: 5 },
            { fx: "smoke", x: 142, y: 98, n: 5, c: 0x3a322c, a: 0.3, r0: 2, r1: 7, life: 4, rise: 10, wind: 5 },
            { fx: "sparks", x: 90, y: 40, n: 8, spread: 55, v: [8, 16], life: [1.6, 2.6], wind: 4 },
            { fx: "glow", x: 101, y: 130, r: 18, c: 0xff6a20, mode: "pulse", a: 0.28, per: 3.8 },
            { fx: "eyes", area: [92, 120, 110, 134], n: 1, c: 0xffb020, gap: 5, ew: 2, per: 7 },
        ],
        // Небесный дворец: нарисованные молнии вспыхивают, со шпилей бьют
        // новые разряды, шар дышит, в дверях — свет и золотая пыль, белая
        // стая кружит (нарисованная стёрта), у подножия плывут облака
        hw: [
            { fx: "erase", small: 40 },
            { fx: "light", mode: "flash", pred: "bolt", area: [28, 8, 50, 54], per: 2.6, a: 1, base: 0.2 },
            { fx: "light", mode: "flash", pred: "bolt", area: [52, 2, 72, 36], per: 3.1, a: 1, base: 0.2 },
            { fx: "light", mode: "flash", pred: "bolt", area: [104, 0, 126, 30], per: 2.9, a: 1, base: 0.2 },
            { fx: "light", mode: "flash", pred: "bolt", area: [136, 10, 172, 48], per: 3.4, a: 1, base: 0.2 },
            { fx: "arcs", from: [[45, 50], [62, 31], [112, 25], [141, 43]], dir: -90, spread: 70, len: [10, 22], rate: 1.1, p: 0.6, c: 0x8ff8ff },
            { fx: "glow", x: 92, y: 13.5, r: 15, c: 0x8ff0ff, mode: "pulse", a: 0.55, per: 2.4 },
            { fx: "motes", x: 92, y: 17, n: 3, c: 0xcfffff, spread: 5 },
            { fx: "glow", x: 102, y: 96, r: 16, c: 0xfff0b0, mode: "pulse", a: 0.4, per: 3.8 },
            { fx: "motes", x: 102, y: 112, n: 3, c: 0xffe9a0, spread: 4 },
            { fx: "sparkle", area: [70, 25, 130, 75], pred: "gold", n: 2, c: 0xffffff },
            { fx: "birds", x: 118, y: 28, rx: 46, ry: 11, n: 5, c: 0xf8f8f8, per: 13 },
            { fx: "clouds", area: [8, 116, 184, 150], n: 5, c: 0xf2f6ff, a: 0.55, r: 7 },
        ],
        // Магодром: тесла-катушки — шары дышат, разряды вспыхивают и бьют
        // новые; по кольцу огней двери бежит свет (кольцо будто
        // вращается); шестерни в воздухе вертятся; секундная стрелка;
        // сердце автоматона; пар из труб
        wt: [
            { fx: "glow", x: 30, y: 22, r: 11, c: 0x8fe8ff, mode: "pulse", a: 0.55, per: 1.7 },
            { fx: "glow", x: 159.5, y: 21, r: 11, c: 0x8fe8ff, mode: "pulse", a: 0.55, per: 1.9 },
            { fx: "light", mode: "flash", pred: "bolt", area: [12, 4, 50, 36], per: 1.6, a: 1, base: 0.25 },
            { fx: "light", mode: "flash", pred: "bolt", area: [141, 3, 180, 36], per: 1.8, a: 1, base: 0.25 },
            { fx: "arcs", from: [[30, 22], [159.5, 21]], dir: -90, spread: 220, len: [8, 17], rate: 0.45, p: 0.85, c: 0x9ff4ff },
            { fx: "light", mode: "wave", pred: "cyan", area: [62, 68, 130, 126], c: [96, 101], n: 18, per: 3, a: 0.85, base: 0.2, ry: 1 },
            { fx: "light", mode: "pulse", pred: "cyan", area: [58, 124, 134, 142], per: 3, a: 0.5, base: 0.3 },
            { fx: "spin", c: [135.5, 14.5], r: 9.5, cut: true, per: 9 },
            { fx: "spin", c: [145, 27], r: 4.5, cut: true, per: -4.5 },
            { fx: "spin", c: [7.5, 74], r: 8.5, cut: true, per: -8 },
            { fx: "spin", c: [183.5, 59], r: 6.5, cut: true, per: 7 },
            { fx: "hand", c: [95, 32], len: 11, col: 0x5a1010 },
            { fx: "glow", x: 154.5, y: 95, r: 6, c: 0x7ff0ff, mode: "pulse", a: 0.7, per: 1.8 },
            { fx: "glow", x: 152.5, y: 82, r: 3, c: 0x9ff8ff, mode: "twinkle", a: 0.6 },
            { fx: "steam", x: 54, y: 32, n: 3, burst: 5, c: 0xf2f2f2, a: 0.4, life: 1.4, rise: 12, r0: 1, r1: 3 },
            { fx: "steam", x: 137, y: 34, n: 3, burst: 6.5, c: 0xf2f2f2, a: 0.4, life: 1.4, rise: 12, r0: 1, r1: 3 },
        ],
        // Портал в бездну: воронка вращается и затягивает искры, лава
        // дышит жаром, искры летят из лавы, клетка и крюк на цепях
        // качаются
        dstr: [
            { fx: "spin", c: [95, 74], r: 37, soft: 8, per: -14 },
            { fx: "vortex", x: 95, y: 74, rx: 34, ry: 36, n: 12, c: 0xff8a3a, life: 2.2, turns: 1.4 },
            { fx: "glow", x: 95, y: 74, r: 46, c: 0xff4a1a, mode: "pulse", a: 0.22, per: 3.2 },
            { fx: "light", mode: "pulse", pred: "lava", area: [0, 20, 192, 167], per: 3.2, a: 0.55, base: 0.35 },
            { fx: "sparks", x: 101, y: 146, n: 6, spread: 12 },
            { fx: "sparks", x: 95, y: 114, n: 4, spread: 30 },
            { fx: "swing", rects: [[169, 24, 178, 41], [161, 39, 187, 81]], pivot: [173.5, 20], amp: 2.5, per: 4.4 },
            { fx: "swing", rects: [[15, 22, 27, 69]], pivot: [20.5, 17], amp: 3, per: 3.7 },
        ],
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
        // птица вдали 5×3: крылья вверх «V» и крылья вразлёт «‾v‾»;
        // летучая мышь 7×3 (W227): крылья вверх и вниз
        const bird = (rows) => {
            const b = canvas(rows[0].length, rows.length), bx = b.getContext("2d");
            bx.fillStyle = "#fff";
            rows.forEach((r, y) => [...r].forEach((ch, x) => { if (ch === "X") bx.fillRect(x, y, 1, 1); }));
            return texOf(b, true);
        };
        // круг по воде (W227): эллипс-кольцо 21×9
        const rg = canvas(21, 9), rx = rg.getContext("2d");
        rx.strokeStyle = "#fff";
        rx.lineWidth = 1;
        rx.beginPath();
        rx.ellipse(10.5, 4.5, 9.5, 3.5, 0, 0, TAU);
        rx.stroke();
        TX = { glow: texOf(g), puff: texOf(p), dot: texOf(d, true),
            star: texOf(s, true), leaf: texOf(l, true), ring: texOf(rg),
            birdUp: bird(["X...X", ".X.X.", "..X.."]),
            birdFlat: bird([".....", "XX.XX", "..X.."]),
            batUp: bird(["XX...XX", ".XXXXX.", "...X..."]),
            batDown: bird(["...X...", ".XXXXX.", "XX...XX"]),
            // бабочка 3×2 (W231): крылья раскрыты «V» и сложены (ребро)
            bflyOpen: bird(["X.X", "XXX"]),
            bflyShut: bird([".X.", ".X."]) };
        return TX;
    }

    // ── подготовка текстуры типа (раз на тип: «стихия|вид» города,
    // «cave|id» входа или «bld|стихия|тип» здания города, W231) ─────────
    const kits = new Map();
    // виды, которым нужны пиксели арта (вырез/стирание/карта/копия)
    const PX_FX = new Set(["flag", "erase", "runes", "light", "spin", "swing", "bob", "billow", "banner"]);
    function kit(key, items, tex) {
        let K = kits.get(key);
        if (K && K.src === tex) return K;
        K = { src: tex, body: tex, per: [] };
        kits.set(key, K);
        const res = tex && tex.source && tex.source.resource;
        const needPx = items.some((it) => PX_FX.has(it.fx) || it.pred);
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
        // порядок таблицы важен: вырезы и стирание правят px (тело
        // спрайта), карты свечения, точки и копии вихрей читают исходник px0
        items.forEach((it, idx) => {
            switch (it.fx) {
                case "flag": K.per[idx] = cutFlag(it, px, W); cut = true; break;
                case "erase": if (it.small) eraseSmall(it.small, px, W, H); else erase(it, px, W);
                    cut = true; break;
                case "runes": case "light": K.per[idx] = lightMap(it, px0, W, H); break;
                case "banner": K.per[idx] = cutBanner(it, px, W, H); cut = true; break;
                case "swing": case "bob": case "billow": K.per[idx] = cutPart(it, px, W, H); cut = true; break;
                case "spin":
                    if (it.cut) { K.per[idx] = cutPart(it, px, W, H); cut = true; }
                    else K.per[idx] = spinCopy(it, px0, W, H);
                    break;
                default: if (it.pred) K.per[idx] = { pts: points(it, px0, W, H) };
            }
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
    // карта свечения (руны W226, light W227): пиксели предиката в рамке
    // area, высветленные к белому, с размытым ореолом. Волна (runes,
    // light wave) — разложены по n секторам угла вокруг центра c (кольцо
    // сплющено: y × ry), у каждого сектора — своя текстура по его рамке;
    // прочие режимы light — один сектор на всю карту
    function lightMap(it, px, W, H) {
        const wave = it.fx === "runes" || (it.mode || "wave") === "wave";
        const [cx0, cy0] = it.c || [W / 2, H / 2], n = wave ? (it.n || 12) : 1, ry = it.ry || 1.8;
        const P = PRED[it.pred || "rune"];
        const [ax0, ay0, ax1, ay1] = it.area || [0, 0, W, H];
        const L = Array.from({ length: n }, () => []);
        for (let y = Math.max(0, ay0); y < Math.min(H, ay1); y++)
            for (let x = Math.max(0, ax0); x < Math.min(W, ax1); x++) {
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
            const mim = mx.createImageData(w, h), md = mim.data, lift = it.lift ?? 0.35;
            for (let q = 0; q < S.length; q += 3) {
                const i = S[q], j = ((S[q + 2] - by0 + pad) * w + (S[q + 1] - bx0 + pad)) * 4;
                md[j] = px[i] + (255 - px[i]) * lift;
                md[j + 1] = px[i + 1] + (255 - px[i + 1]) * lift;
                md[j + 2] = px[i + 2] + (255 - px[i + 2]) * lift;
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

    // ── вырезы и копии деталей входов (W227) ───────────────────────────
    function bufCanvas(buf, w, h) {
        const cv = canvas(w, h);
        cv.getContext("2d").putImageData(new ImageData(buf, w, h), 0, 0);
        return cv;
    }
    // заплатка ряда: пиксели [a..b] ряда y — линейно между соседями слева
    // (a−1) и справа (b+1); соседа нет (край, прозрачно) — копия другого
    function fillSpan(px, W, y, a, b) {
        const li = a > 0 ? (y * W + a - 1) * 4 : -1, ri = b < W - 1 ? (y * W + b + 1) * 4 : -1;
        const A0 = li >= 0 && px[li + 3] ? li : -1, B0 = ri >= 0 && px[ri + 3] ? ri : -1;
        const A = A0 >= 0 ? A0 : B0, B = B0 >= 0 ? B0 : A0;
        for (let x = a; x <= b; x++) {
            const i = (y * W + x) * 4;
            if (A < 0) { px[i + 3] = 0; continue; }
            const u = (x - a + 1) / (b - a + 2);
            for (let c = 0; c < 4; c++) px[i + c] = px[A + c] + (px[B + c] - px[A + c]) * u;
        }
    }
    // вырез детали на фоне неба: рамки rect/rects или круг c+r, опц.
    // предикат; пиксели — в свою текстуру (охват формы), в спрайте на их
    // месте прозрачно (цепи, клетка, шестерни и огоньки в воздухе)
    function cutPart(it, px, W, H) {
        const P = it.pred ? PRED[it.pred] : null;
        let rects = it.rects || (it.rect ? [it.rect] : []), inS = null;
        if (it.c) {
            const [cx0, cy0] = it.c, r = it.r, r0 = it.r0 || 0; // r0 — кольцо (W231)
            rects = [[Math.floor(cx0 - r), Math.floor(cy0 - r), Math.ceil(cx0 + r), Math.ceil(cy0 + r)]];
            inS = (x, y) => {
                const d2 = (x + 0.5 - cx0) ** 2 + (y + 0.5 - cy0) ** 2;
                return d2 <= r * r && d2 >= r0 * r0;
            };
        }
        let x0 = W, y0 = H, x1 = 0, y1 = 0;
        for (const q of rects) {
            x0 = Math.min(x0, Math.max(0, q[0])); y0 = Math.min(y0, Math.max(0, q[1]));
            x1 = Math.max(x1, Math.min(W, q[2])); y1 = Math.max(y1, Math.min(H, q[3]));
        }
        const w = Math.max(1, x1 - x0), h = Math.max(1, y1 - y0);
        const buf = new Uint8ClampedArray(w * h * 4);
        let n = 0;
        for (const q of rects)
            for (let y = Math.max(0, q[1]); y < Math.min(H, q[3]); y++)
                for (let x = Math.max(0, q[0]); x < Math.min(W, q[2]); x++) {
                    const i = (y * W + x) * 4;
                    if (!px[i + 3] || (inS && !inS(x, y))
                        || (P && !P(px[i], px[i + 1], px[i + 2], px[i + 3]))) continue;
                    const j = ((y - y0) * w + (x - x0)) * 4;
                    buf[j] = px[i]; buf[j + 1] = px[i + 1]; buf[j + 2] = px[i + 2]; buf[j + 3] = px[i + 3];
                    px[i + 3] = 0;
                    n++;
                }
        return { tex: texOf(bufCanvas(buf, w, h)), x: x0, y: y0, w, h, px: n };
    }
    // копия круга (вихрь портала) с мягким краем: вращается ПОВЕРХ
    // неподвижного оригинала — край смешивается с ним, дыр нет. keep —
    // пиксели предиката (струя песка): в копии заплатаны соседями по ряду
    // и ложатся поверх вращения отдельной неподвижной текстурой. r0 (W231)
    // — кольцо: середина (циферблат в шестерне) не копируется и стоит
    function spinCopy(it, px, W, H) {
        const [cx0, cy0] = it.c, r = it.r, soft = it.soft ?? 5, r0 = it.r0 || 0;
        const x0 = Math.floor(cx0 - r), y0 = Math.floor(cy0 - r);
        const w = Math.ceil(cx0 + r) - x0, h = Math.ceil(cy0 + r) - y0;
        const P = it.keep ? PRED[it.keep] : null, KR = it.keepRect;
        const buf = new Uint8ClampedArray(w * h * 4);
        const keep = P ? new Uint8ClampedArray(w * h * 4) : null;
        let n = 0, kn = 0;
        for (let y = 0; y < h; y++) {
            let run = -1; // начало заплатки (keep-пиксели ряда)
            for (let x = 0; x <= w; x++) {
                const X = x0 + x, Y = y0 + y, j = (y * w + x) * 4;
                let isKeep = false;
                if (x < w && X >= 0 && Y >= 0 && X < W && Y < H) {
                    const dd = Math.hypot(X + 0.5 - cx0, Y + 0.5 - cy0), i = (Y * W + X) * 4;
                    if (dd <= r && dd >= r0 && px[i + 3]) {
                        buf[j] = px[i]; buf[j + 1] = px[i + 1]; buf[j + 2] = px[i + 2];
                        buf[j + 3] = px[i + 3] * Math.min(1, (r - dd) / soft,
                            r0 ? (dd - r0) / Math.max(1, soft * 0.5) : 1);
                        n++;
                        if (P && (!KR || (X >= KR[0] && X < KR[2] && Y >= KR[1] && Y < KR[3]))
                            && P(px[i], px[i + 1], px[i + 2], px[i + 3])) {
                            keep[j] = px[i]; keep[j + 1] = px[i + 1]; keep[j + 2] = px[i + 2];
                            keep[j + 3] = px[i + 3];
                            isKeep = true;
                            kn++;
                        }
                    }
                }
                if (isKeep) { if (run < 0) run = x; continue; }
                if (run >= 0) { // заплатка [run..x−1] цветом соседей по ряду
                    const a = run - 1, b = x, ja = (y * w + a) * 4, jb = (y * w + b) * 4;
                    const A = a >= 0 && buf[ja + 3] ? ja : -1, B = b < w && buf[jb + 3] ? jb : -1;
                    for (let q = run; q < x; q++) {
                        const jq = (y * w + q) * 4, u = (q - run + 1) / (x - run + 1);
                        const S = A >= 0 ? A : B, E = B >= 0 ? B : A;
                        if (S < 0) continue;
                        for (let c = 0; c < 3; c++) buf[jq + c] = buf[S + c] + (buf[E + c] - buf[S + c]) * u;
                    }
                    run = -1;
                }
            }
        }
        return { tex: texOf(bufCanvas(buf, w, h)), keep: kn ? texOf(bufCanvas(keep, w, h)) : null,
            x: x0, y: y0, w, h, px: n, kn };
    }
    // знамя на стене/стволе: по рядам рамки — пролёты ткани (пиксели
    // предиката, просветы ≤ gap залиты — эмблема, обвод; у крайних +pad,
    // и padY рядов ниже последнего — обвод хвоста) уходят в текстуру меша;
    // в спрайте пролёт заплатан соседями слева/справа (камень стены,
    // кора) — на взмахе открывается «стена», а не дыра
    function cutBanner(it, px, W, H) {
        const [x0, y0, x1, y1] = it.rect, P = PRED[it.pred];
        const gap = it.gap ?? 3, pad = it.pad ?? 1, padY = it.padY ?? 1;
        const w = x1 - x0, h = y1 - y0, buf = new Uint8ClampedArray(w * h * 4);
        let last = null, after = 0, n = 0, top = -1;
        for (let y = y0; y < Math.min(H, y1); y++) {
            let segs = [];
            for (let x = x0; x < x1; x++) {
                const i = (y * W + x) * 4;
                if (px[i + 3] < 100 || !P(px[i], px[i + 1], px[i + 2], px[i + 3])) continue;
                const s = segs[segs.length - 1];
                if (s && x - s[1] - 1 <= gap) s[1] = x; else segs.push([x, x]);
            }
            if (segs.length) {
                segs[0][0] = Math.max(x0, segs[0][0] - pad);
                segs[segs.length - 1][1] = Math.min(x1 - 1, segs[segs.length - 1][1] + pad);
                last = segs; after = 0;
            } else if (last && after < padY) { segs = last; after++; } else continue;
            if (top < 0) top = y - y0;
            for (const [a, b] of segs) {
                for (let x = a; x <= b; x++) {
                    const i = (y * W + x) * 4, j = ((y - y0) * w + (x - x0)) * 4;
                    buf[j] = px[i]; buf[j + 1] = px[i + 1]; buf[j + 2] = px[i + 2]; buf[j + 3] = px[i + 3];
                    n++;
                }
                fillSpan(px, W, y, a, b);
            }
        }
        return { tex: texOf(bufCanvas(buf, w, h), true), x: x0, y: y0, w, h, px: n, top: Math.max(0, top) };
    }
    // стереть мелкие оторванные детали (связность по 8 соседям, альфа > 0):
    // нарисованные птицы и искры — их заменяют живые
    function eraseSmall(maxN, px, W, H) {
        const seen = new Uint8Array(W * H), st = [], comp = [];
        for (let s = 0; s < W * H; s++) {
            if (seen[s] || !px[s * 4 + 3]) continue;
            seen[s] = 1; st.push(s); comp.length = 0;
            while (st.length) {
                const q = st.pop(), qx = q % W, qy = (q - qx) / W;
                comp.push(q);
                for (let dy = -1; dy <= 1; dy++)
                    for (let dx = -1; dx <= 1; dx++) {
                        const nx = qx + dx, ny = qy + dy, nq = ny * W + nx;
                        if (nx < 0 || ny < 0 || nx >= W || ny >= H || seen[nq] || !px[nq * 4 + 3]) continue;
                        seen[nq] = 1; st.push(nq);
                    }
            }
            if (comp.length <= maxN) for (const q of comp) px[q * 4 + 3] = 0;
        }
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
    // c — контейнер города или входа (анкер — низ-центр спрайта), sp —
    // его спрайт (остаётся children[0]: свечение стартового города берёт
    // его текстуру), kind — "cap" | "town" (таблица ART[стихия]),
    // "cave" (таблица CAVE[poi.cave], W227) или "bld" — здание сцены
    // города (W231: BLD[poi.elem][poi.type], poi = { elem, type, gx, gy }).
    // Слои поверх спрайта: детали (вращение, качание, знамёна) → свет →
    // карты свечения → флаги → огонь → дым → частицы → разряды (подпись
    // кладётся после).
    // Единицы: точки, рамки, радиусы glow, высота огня и размахи деталей —
    // пиксели АРТА (× масштаб спрайта k); скорости, разлёт, радиусы клубов
    // и облёты частиц — пиксели СЦЕНЫ (у городов мира и входов k = 1 —
    // одно и то же; у зданий города k = 0.5).
    // Возвращает запись для tick или null (нет данных — объект статичен)
    function decorate(c, sp, poi, kind) {
        const cave = kind === "cave", bld = kind === "bld";
        const items = cave ? CAVE[poi.cave]
            : bld ? API.BLD[poi.elem] && API.BLD[poi.elem][poi.type]
            : ART[poi.elem] && ART[poi.elem][kind];
        if (!items || !items.length || !sp || !sp.texture || !globalThis.PIXI) return null;
        const T = textures();
        const K = kit(cave ? "cave|" + poi.cave : bld ? "bld|" + poi.elem + "|" + poi.type
            : poi.elem + "|" + kind, items, sp.texture);
        sp.texture = K.body;
        const k = sp.scale.x, W = K.body.width, H = K.body.height;
        // пиксель арта → координаты контейнера — от позиции и анкера
        // спрайта (город и вход мира: низ-центр в (0, 0); здание города —
        // низ-центр на кромке пятна внутри своего контейнера, W231)
        const ox = sp.x - sp.anchor.x * W * k, oy = sp.y - sp.anchor.y * H * k;
        const X = (x) => ox + x * k, Y = (y) => oy + y * k;
        const seed = (poi.gx * 7919 + poi.gy * 104729) % 1009;
        const rec = { node: c, poi, kind, k, X, Y, seed, ph: seed * 0.731,
            glows: [], geo: [], flags: [], runes: [], parts: [],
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
        // ореол частицы — в пикселях сцены, как сама точка (W231: у
        // зданий k = 0.5, ореол не должен сжиматься вдвое)
        const phalo = (l, col, r) => halo(l, col, r / k);
        // 0) детали (W227) сразу над спрайтом: вращение кругов (копия
        // вихря с мягким краем / вырезанная шестерня), качание и парение
        // вырезанных деталей, знамёна на меше
        if (has("spin", "swing", "bob", "billow", "banner")) {
            const L = layer("geo");
            items.forEach((it, idx) => {
                const q = K.per[idx];
                if (!q) return;
                if (it.fx === "banner") {
                    const m = new PIXI.MeshPlane({ texture: q.tex, verticesX: 3, verticesY: 8 });
                    m.eventMode = "none";
                    m.label = "caveBanner";
                    m.position.set(X(q.x), Y(q.y));
                    m.scale.set(k);
                    L.addChild(m);
                    const buf = m.geometry.getAttribute("aPosition").buffer;
                    rec.geo.push({ mode: "banner", sp: m, buf, base: Float32Array.from(buf.data),
                        w: q.w, h: q.h, top: q.top, amp: it.amp || 1.4,
                        w0: TAU / (it.per || 3), ph: rnd(idx, 5, seed) * TAU });
                    return;
                }
                if (!["spin", "swing", "bob", "billow"].includes(it.fx)) return;
                const s = add(L, q.tex);
                s.scale.set(k);
                if (it.fx === "billow") { // столб дыма клубится от основания
                    const [bx, by] = it.base;
                    s.anchor.set((bx - q.x) / q.w, (by - q.y) / q.h);
                    s.position.set(X(bx), Y(by));
                    rec.geo.push({ mode: "billow", sp: s, k, amp: it.amp ?? 0.12, sk: it.skew ?? 0.1,
                        per: it.per || 3.5, p: rnd(idx, 9, seed) * TAU });
                    return;
                }
                if (it.fx === "bob") {
                    s.position.set(X(q.x), Y(q.y));
                    rec.geo.push({ mode: "bob", sp: s, x: s.x, y: s.y, amp: it.amp || 2,
                        per: it.per || 3, p: rnd(idx, 8, seed) * TAU });
                    return;
                }
                const [ax, ay] = it.fx === "spin" ? it.c : it.pivot;
                s.anchor.set((ax - q.x) / q.w, (ay - q.y) / q.h);
                s.position.set(X(ax), Y(ay));
                if (it.fx === "spin") {
                    rec.geo.push({ mode: "spin", sp: s, per: it.per || 10, p: rnd(idx, 6, seed) * TAU });
                    if (q.keep) { // неподвижное поверх вращения (струя песка)
                        const kk = add(L, q.keep);
                        kk.position.set(X(q.x), Y(q.y));
                        kk.scale.set(k);
                    }
                } else {
                    rec.geo.push({ mode: "swing", sp: s, amp: ((it.amp || 2.5) * Math.PI) / 180,
                        per: it.per || 4, p: rnd(idx, 7, seed) * TAU });
                }
            });
        }
        // 1) свет: glow таблицы и свет под огнями
        if (has("glow") || items.some((it) => it.fx === "fire" && it.lr !== 0)) {
            const L = layer("light");
            const glow = (x, y, r, col, mode, a, per, ph) => {
                const g = halo(L, col, r);
                g.position.set(X(x), Y(y));
                g.alpha = a;
                rec.glows.push({ sp: g, mode, a, s: g.scale.x, per: per || 3,
                    p: ph !== undefined ? ph : rnd(x, y, seed) * TAU });
            };
            for (const it of items) {
                if (it.fx === "glow") glow(it.x, it.y, it.r, it.c, it.mode || "lamp", it.a ?? 0.5, it.per, it.ph);
                else if (it.fx === "fire" && it.lr !== 0)
                    glow(it.x, it.y - it.h * 0.45, it.lr || 18, LIGHT[it.pal || "fire"],
                        "fire", it.la ?? 0.35);
            }
        }
        // 2) карты свечения: руны (волна по кругу секторов) и light W227
        // (волна / дыхание / вспышки молний / жар)
        items.forEach((it, idx) => {
            if ((it.fx !== "runes" && it.fx !== "light") || !K.per[idx]) return;
            const L = layer("runes"), R = K.per[idx];
            const mode = it.fx === "runes" ? "wave" : it.mode || "wave";
            for (const q of R.sectors) {
                const s = add(L, q.tex, undefined, "add");
                s.position.set(X(q.x), Y(q.y));
                s.scale.set(k);
                // ph (W231) — своя фаза: соседние карты загораются по
                // очереди (руны камней вокруг академии)
                rec.runes.push({ sp: s, s: q.s, n: R.n, per: it.per || 5, mode,
                    a: it.a ?? 0.75, base: it.base ?? 0.12, p: it.ph ?? rnd(idx, 4, seed) * 10 });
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
                    // blend add (W227) — светящиеся ядовитые испарения
                    const s = add(L, T.puff, it.c ?? 0x8a8478, it.blend);
                    s.anchor.set(0.5);
                    s.visible = false;
                    sps.push(s);
                }
                rec.parts.push({ kind: "smoke", it, sps, x: X(it.x), y: Y(it.y),
                    seed: rnd(it.x, it.y, seed) * 50 });
            }
        }
        // 6) частицы (свечение add)
        const NOPART = ["glow", "fire", "runes", "light", "flag", "erase", "smoke", "steam",
            "spin", "swing", "bob", "billow", "banner"];
        const PL = items.some((it) => !NOPART.includes(it.fx) || (it.fx === "fire" && it.emb))
            ? layer("parts") : null;
        const box = (a) => [X(a[0]), Y(a[1]), X(a[2]), Y(a[3])];
        items.forEach((it, idx) => {
            const sd = rnd(idx, it.n || 1, seed) * 50;
            if (it.fx === "fire" && it.emb) {
                // искры костра; ec — свои цвета (зелёное пламя склепа, W227)
                const [c1, c2] = it.ec || [0xffd36b, 0xff4a1a];
                const sps = [];
                for (let i = 0; i < it.emb; i++) sps.push({ dot: add(PL, T.dot, c1, "add") });
                rec.parts.push({ kind: "rise", sps, x: X(it.x), y: Y(it.y - it.h * 0.6), seed: sd,
                    it: { v: [12, 22], life: [0.8, 1.3], c: c1, c2,
                        spread: 1.5 * (it.w || 1), wind: 5, fade: "lin" } });
            } else if (it.fx === "sparks") {
                // искры вихрем (W227): лава, горящая крона
                const sps = [];
                for (let i = 0; i < (it.n || 5); i++) sps.push({ dot: add(PL, T.dot, it.c ?? 0xffd36b, "add") });
                rec.parts.push({ kind: "rise", sps, x: X(it.x), y: Y(it.y), seed: sd,
                    it: { v: it.v || [10, 20], life: it.life || [1, 1.8], c: it.c ?? 0xffd36b,
                        c2: it.c2 ?? 0xff4a1a, spread: it.spread || 4, wind: it.wind ?? 4,
                        sw: 3, swa: 2, fade: "lin" } });
            } else if (it.fx === "motes") {
                const sps = [];
                for (let i = 0; i < (it.n || 4); i++)
                    sps.push({ halo: phalo(PL, it.c, 3), dot: add(PL, T.dot, it.c, "add") });
                rec.parts.push({ kind: "rise", sps, x: X(it.x), y: Y(it.y), seed: sd,
                    it: { v: it.v || [4, 8], life: [2.2, 3.4], c: it.c, spread: it.spread || 4,
                        wind: 0, sw: 2, swa: 1.5, fade: "sin" } });
            } else if (it.fx === "fireflies" || it.fx === "wisps" || it.fx === "vortex") {
                const sps = [];
                const hr = it.fx === "wisps" ? 4 : it.fx === "vortex" ? 2.5 : 3.5;
                for (let i = 0; i < (it.n || 8); i++)
                    sps.push({ halo: phalo(PL, it.c, hr), dot: add(PL, T.dot, it.c, "add") });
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
            } else if (it.fx === "birds" || it.fx === "bats") {
                const sps = [];
                const tx = it.fx === "bats" ? T.batUp : T.birdFlat;
                for (let i = 0; i < (it.n || 3); i++) sps.push(add(PL, tx, it.c ?? 0x34303a));
                rec.parts.push({ kind: it.fx, it, sps, seed: sd, x: X(it.x), y: Y(it.y) });
            } else if (it.fx === "eyes") {
                // пара глаз: две точки (ширина ew) и общий ореол
                const sps = [];
                for (let i = 0; i < (it.n || 2); i++) {
                    const d = { h: phalo(PL, it.c, (it.gap || 3) + 3),
                        l: add(PL, T.dot, it.c, "add"), r: add(PL, T.dot, it.c, "add") };
                    // ew/eh — ширина и высота глаза в пикселях арта (eh — W231)
                    d.l.scale.set((it.ew || 1) * k, (it.eh || 1) * k);
                    d.r.scale.set((it.ew || 1) * k, (it.eh || 1) * k);
                    sps.push(d);
                }
                rec.parts.push({ kind: "eyes", it, sps, seed: sd, area: box(it.area) });
            } else if (it.fx === "drips") {
                // капля и два брызга на каждую сосульку
                const sps = it.pts.map(([x, y, fy]) => ({ x: X(x), y: Y(y), fy: Y(fy),
                    dot: add(PL, T.dot, it.c ?? 0xd8fbff), s1: add(PL, T.dot, it.c ?? 0xd8fbff),
                    s2: add(PL, T.dot, it.c ?? 0xd8fbff) }));
                rec.parts.push({ kind: "drips", it, sps, seed: sd });
            } else if (it.fx === "stream" || it.fx === "snow") {
                const sps = [];
                for (let i = 0; i < (it.n || 10); i++)
                    sps.push(add(PL, T.dot, i % 2 && it.c2 !== undefined ? it.c2 : it.c ?? 0xffffff));
                rec.parts.push(it.fx === "stream"
                    ? { kind: "stream", it, sps, seed: sd, x: X(it.x), y0: Y(it.y0), y1: Y(it.y1) }
                    : { kind: "snow", it, sps, seed: sd, area: box(it.area) });
            } else if (it.fx === "ripples") {
                const sps = [];
                for (let i = 0; i < (it.n || 2); i++) {
                    const s = add(PL, T.ring, it.c ?? 0xffffff, "add");
                    s.anchor.set(0.5);
                    s.visible = false;
                    sps.push(s);
                }
                rec.parts.push({ kind: "ripples", it, sps, seed: sd, X, Y,
                    pts: (K.per[idx] && K.per[idx].pts) || [] });
            } else if (it.fx === "hand") {
                // секундная стрелка: столбик hw×len (пиксели арта, hw — W231)
                // от оси часов
                const s = add(PL, T.dot, it.col ?? 0x301010);
                s.anchor.set(0.5, 1);
                s.scale.set((it.hw || 1) * k, it.len * k);
                s.position.set(X(it.c[0]), Y(it.c[1]));
                rec.parts.push({ kind: "hand", it, sps: [s], seed: sd });
            } else if (it.fx === "meteor") {
                // W231: падающая звезда — голова и хвост из точек
                const sps = [];
                for (let i = 0; i < (it.n || 6); i++) {
                    const s = add(PL, T.dot, it.c ?? 0xffffff, "add");
                    s.visible = false;
                    sps.push(s);
                }
                rec.parts.push({ kind: "meteor", it, sps, seed: sd, area: box(it.area) });
            } else if (it.fx === "butterflies") {
                // W231: бабочки порхают у цветов (цвет — из набора cs)
                const sps = [];
                for (let i = 0; i < (it.n || 2); i++) {
                    const cs = it.cs || [0xffffff];
                    sps.push(add(PL, T.bflyOpen, cs[i % cs.length]));
                }
                rec.parts.push({ kind: "butterflies", it, sps, seed: sd, area: box(it.area) });
            } else if (it.fx === "clouds") {
                const sps = [];
                for (let i = 0; i < (it.n || 4); i++) {
                    const s = add(PL, T.puff, it.c ?? 0xffffff);
                    s.anchor.set(0.5);
                    s.scale.set((((it.r || 6) * (0.7 + 0.6 * rnd(i, 4, sd))) * 2 * k) / 16);
                    sps.push(s);
                }
                rec.parts.push({ kind: "clouds", it, sps, seed: sd, area: box(it.area) });
            } else if (it.fx === "arcs") {
                // разряды: один Graphics на набор точек, перерисовка — только
                // на смене разряда (сигнатура активных циклов)
                const g = new PIXI.Graphics();
                g.eventMode = "none";
                g.blendMode = "add";
                g.label = "caveArcs";
                PL.addChild(g);
                rec.parts.push({ kind: "arcs", it, sps: [], g, seed: sd, sig: -1,
                    from: it.from.map(([x, y]) => [X(x), Y(y)]), act: new Array(it.from.length).fill(-1) });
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
            case "wake": { // W227: глаза Хранителя — полцикла темно, потом
                // медленно разгораются и гаснут
                const s = Math.max(0, Math.sin((t * TAU) / g.per + p));
                f = s * s * s;
                break;
            }
            default: f = 1;
        }
        g.sp.alpha = g.a * f;
    }
    // вспышка молнии (0..1): раз в цикл per — удар в случайный момент
    // цикла (часть циклов пустая), два пика и спад за 0,42 с
    function flashAt(t, per, p) {
        const T = t + p, cyc = Math.floor(T / per), d = T - cyc * per - per * (0.05 + 0.55 * rnd(cyc, 3, p));
        if (d < 0 || d > 0.42 || rnd(cyc, 5, p) < 0.25) return 0;
        if (d < 0.04) return d / 0.04;
        if (d < 0.09) return 1 - 0.75 * ((d - 0.04) / 0.05);
        if (d < 0.13) return 0.25 + 0.65 * ((d - 0.09) / 0.04);
        return 0.9 * (1 - (d - 0.13) / 0.29);
    }
    // карты свечения: wave — яркая полоса (гаусс по секторам) обходит
    // кольцо (руны W226); W227: pulse — дышит, flicker — жар дрожит,
    // flash — вспышки молний
    function stepLight(q, t) {
        let f;
        switch (q.mode) {
            case "pulse": f = 0.5 + 0.5 * Math.sin((t * TAU) / q.per + q.p); break;
            case "flicker":
                f = 0.6 + 0.2 * Math.sin(t * 9.3 + q.p) + 0.12 * Math.sin(t * 15.1 + q.p * 2.3)
                    + 0.08 * Math.sin(t * 23.7 + q.p * 1.7);
                break;
            case "flash": f = flashAt(t, q.per, q.p); break;
            default: {
                const ph = (((t / q.per) % 1) + 1) % 1;
                let d = Math.abs(ph - q.s / q.n);
                if (d > 0.5) d = 1 - d;
                const z = d * q.n;
                f = Math.exp(-(z * z) / 3.9);
            }
        }
        q.sp.alpha = q.a * (q.base + (1 - q.base) * f);
    }
    // детали W227: вращение, качание (+вторая гармоника — живее), парение
    // по целым пикселям, знамя
    function stepGeo(q, t) {
        switch (q.mode) {
            case "spin": q.sp.rotation = (t / q.per) * TAU + q.p; break;
            case "swing":
                q.sp.rotation = q.amp * (Math.sin((t * TAU) / q.per + q.p)
                    + 0.22 * Math.sin((t * TAU * 2.3) / q.per + q.p * 1.7));
                break;
            case "bob":
                q.sp.position.set(q.x + Math.round(0.6 * Math.sin((t * TAU) / (q.per * 1.7) + q.p)),
                    q.y + Math.round(q.amp * Math.sin((t * TAU) / q.per + q.p)));
                break;
            case "banner": waveBanner(q, t); break;
            case "billow": { // вытягивается вверх и колышется вбок, основание стоит
                const w = TAU / q.per;
                q.sp.scale.y = q.k * (1 + q.amp * (0.5 + 0.5 * Math.sin(t * w + q.p)));
                q.sp.skew.x = q.sk * Math.sin(t * w * 0.63 + q.p * 1.3);
                break;
            }
        }
    }
    // разряд молнии: ломаная от точки по направлению (dir ± spread/2),
    // ореол + яркая сердцевина, иногда ветка; во второй половине
    // разряда — тусклее (мерцание)
    const BOLT = [];
    function drawBolt(g, e, j, cyc, half) {
        const it = e.it, [ox, oy] = e.from[j], s = e.seed + j * 7.13, col = it.c ?? 0x8ff8ff;
        const ang = (((it.dir ?? -90) + (rnd(j, cyc, s) - 0.5) * (it.spread ?? 80)) * Math.PI) / 180;
        const [l0, l1] = it.len || [10, 20], len = l0 + (l1 - l0) * rnd(j, cyc, s + 1);
        const ex = ox + Math.cos(ang) * len, ey = oy + Math.sin(ang) * len;
        const m = 3 + Math.round(len / 5), nx = -Math.sin(ang), ny = Math.cos(ang), jag = it.jag ?? 2.4;
        BOLT.length = 0;
        for (let q = 0; q <= m; q++) {
            const u = q / m, off = q === 0 || q === m ? 0 : (rnd(q, cyc, s + 2) - 0.5) * 2 * jag;
            BOLT.push(ox + (ex - ox) * u + nx * off, oy + (ey - oy) * u + ny * off);
        }
        const path = () => {
            g.moveTo(BOLT[0], BOLT[1]);
            for (let q = 2; q < BOLT.length; q += 2) g.lineTo(BOLT[q], BOLT[q + 1]);
        };
        path();
        g.stroke({ width: 3, color: col, alpha: half ? 0.14 : 0.3 });
        path();
        g.stroke({ width: 1, color: half ? col : 0xffffff, alpha: half ? 0.55 : 1 });
        if (rnd(j, cyc, s + 9) < 0.5) { // ветка от излома
            const q = 2 * (1 + Math.floor(rnd(j, cyc, s + 10) * (m - 1)));
            const bx = BOLT[q], by = BOLT[q + 1], bl = len * 0.4;
            const ba = ang + (rnd(j, cyc, s + 11) > 0.5 ? 0.75 : -0.75);
            g.moveTo(bx, by);
            g.lineTo(bx + Math.cos(ba) * bl * 0.5 + nx * 1.2, by + Math.sin(ba) * bl * 0.5 + ny * 1.2);
            g.lineTo(bx + Math.cos(ba) * bl, by + Math.sin(ba) * bl);
            g.stroke({ width: 1, color: col, alpha: half ? 0.4 : 0.75 });
        }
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
        // ── W227 (входы) ──
        // летучие мыши: петляют вокруг точки (рваный полёт), часто машут
        bats(e, t) {
            const it = e.it, P = it.per || 6;
            e.sps.forEach((sp, i) => {
                const p = rnd(i, 1, e.seed) * TAU, w = (TAU / P) * (0.8 + 0.4 * rnd(i, 2, e.seed));
                const x = e.x + Math.sin(t * w + p) * it.rx + Math.sin(t * w * 2.9 + p * 1.7) * 3;
                const y = e.y + Math.sin(t * w * 1.6 + p * 0.7) * it.ry + Math.sin(t * 4.3 + i) * 1.5;
                sp.texture = Math.sin(t * 22 + i * 2.1) > 0 ? e.T.batUp : e.T.batDown;
                sp.position.set(Math.round(x) - 3, Math.round(y) - 1);
            });
        },
        // глаза во тьме: пара загорается в случайном месте рамки, моргает,
        // в середине показа косится вбок, гаснет; между показами — темно
        eyes(e, t) {
            const it = e.it, [x0, y0, x1, y1] = e.area, L = it.per || 6, gap = it.gap || 3;
            const n = e.sps.length, ew = it.ew || 1;
            // у каждой пары свой участок рамки по x — пары не слипаются
            const sw = (x1 - x0) / n, slot = sw > gap + ew + 1;
            e.sps.forEach((d, i) => {
                const T = t + rnd(i, 1, e.seed) * L + i * L * 0.37;
                const cyc = Math.floor(T / L), age = T - cyc * L;
                const on0 = L * (0.2 + 0.3 * rnd(i, cyc, e.seed + 5)), on1 = L * 0.94;
                let a = 0;
                if (age > on0 && age < on1) {
                    a = Math.min(1, (age - on0) / 0.35, (on1 - age) / 0.4);
                    const bl = (age - on0 + rnd(i, cyc, e.seed + 3) * 1.7) % 1.7;
                    if (bl < 0.13) a *= 0.04; // моргнул
                }
                const x = Math.round(slot ? x0 + i * sw + rnd(i, cyc, e.seed + 1) * (sw - gap - ew)
                    : x0 + rnd(i, cyc, e.seed + 1) * (x1 - x0 - gap - ew));
                const y = Math.round(y0 + rnd(i, cyc, e.seed + 2) * (y1 - y0));
                const look = age > on0 + (on1 - on0) * 0.55 ? (rnd(i, cyc, e.seed + 4) > 0.5 ? 1 : -1) : 0;
                d.l.position.set(x + look, y);
                d.r.position.set(x + gap + look, y);
                d.l.alpha = d.r.alpha = a;
                d.h.position.set(x + look + (gap + ew) / 2, y + 0.5);
                d.h.alpha = a * 0.7;
            });
        },
        // капель: капля набухает на кончике сосульки, срывается (ускорение),
        // у пола — два брызга; пауза до следующей
        drips(e, t) {
            const it = e.it, L = it.per || 3, g = it.g || 140;
            e.sps.forEach((d, i) => {
                const Li = L * (0.7 + 0.6 * rnd(i, 1, e.seed));
                const T = t + rnd(i, 2, e.seed) * Li, cyc = Math.floor(T / Li), age = T - cyc * Li;
                const grow = 0.5 * Li, fall = Math.sqrt((2 * Math.max(1, d.fy - d.y)) / g);
                d.s1.visible = d.s2.visible = false;
                d.dot.visible = true;
                if (age < grow) {
                    d.dot.position.set(d.x, d.y);
                    d.dot.scale.set(1, 1);
                    d.dot.alpha = (0.9 * age) / grow;
                } else if (age < grow + fall) {
                    const tf = age - grow;
                    d.dot.position.set(d.x, Math.round(d.y + 0.5 * g * tf * tf));
                    d.dot.scale.set(1, tf > 0.06 ? 2 : 1);
                    d.dot.alpha = 0.95;
                } else if (age < grow + fall + 0.22) {
                    const u = (age - grow - fall) / 0.22;
                    d.dot.visible = false;
                    d.s1.visible = d.s2.visible = true;
                    d.s1.position.set(Math.round(d.x - 1 - u * 2), Math.round(d.fy - 2 * Math.sin(Math.PI * u)));
                    d.s2.position.set(Math.round(d.x + 1 + u * 2), Math.round(d.fy - 2 * Math.sin(Math.PI * u)));
                    d.s1.alpha = d.s2.alpha = 0.8 * (1 - u);
                } else d.dot.visible = false;
            });
        },
        // струя песка: песчинки бегут сверху вниз с дрожью по x
        stream(e, t) {
            const it = e.it, n = e.sps.length, len = Math.max(1, e.y1 - e.y0), v = it.speed || 36;
            e.sps.forEach((sp, i) => {
                const U = (t * v) / len + i / n + (rnd(i, 0, e.seed) * 0.6) / n;
                const cyc = Math.floor(U), u = U - cyc;
                sp.position.set(e.x + Math.round((rnd(i, cyc, e.seed) - 0.5) * (it.w || 1.6)),
                    Math.round(e.y0 + u * len));
                sp.alpha = Math.min(1, u * 8, (1 - u) * 8) * (it.a ?? 1);
            });
        },
        // снег: хлопья падают медленно и покачиваются
        snow(e, t) {
            const it = e.it, [x0, y0, x1, y1] = e.area;
            e.sps.forEach((sp, i) => {
                const v = 5 + 5 * rnd(i, 1, e.seed), L = (y1 - y0) / v;
                const T = t + rnd(i, 2, e.seed) * L, cyc = Math.floor(T / L), age = T - cyc * L, u = age / L;
                sp.position.set(Math.round(x0 + rnd(i, cyc, e.seed) * (x1 - x0) + Math.sin(age * 1.3 + i) * 3),
                    Math.round(y0 + age * v));
                sp.alpha = Math.min(1, u * 5, (1 - u) * 5) * (it.a ?? 0.85);
            });
        },
        // круги по воде: кольцо растёт из точки предиката и тает
        ripples(e, t) {
            const it = e.it, P = e.pts, L = it.life || 2;
            e.sps.forEach((sp, i) => {
                const Li = L * (0.8 + 0.4 * rnd(i, 0, e.seed)), T = t + rnd(i, 9, e.seed) * Li;
                const cyc = Math.floor(T / Li), u = (T - cyc * Li) / Li;
                if (P.length < 2) { sp.visible = false; return; }
                const j = Math.floor(rnd(i, cyc, e.seed) * (P.length / 2)) * 2;
                sp.visible = true;
                sp.position.set(e.X(P[j]) + 0.5, e.Y(P[j + 1]) + 0.5);
                sp.scale.set((0.2 + 0.8 * u) * (it.s || 1));
                sp.alpha = (it.a ?? 0.7) * (1 - u) * Math.min(1, u * 8);
            });
        },
        // секундная стрелка: шаг раз в секунду (быстрый доворот); W231:
        // per — секунд на оборот (60), sweep — плавный ход без шагов
        hand(e, t) {
            const P = e.it.per || 60;
            if (e.it.sweep) { e.sps[0].rotation = (t / P) * TAU; return; }
            const s = Math.floor(t);
            e.sps[0].rotation = (s + Math.min(1, (t - s) * 7)) * (TAU / P);
        },
        // W231: падающая звезда — раз в цикл per (часть циклов пустая)
        // голова пролетает len px по направлению dir (°) за dur с, хвост
        // из точек тянется следом и тает
        meteor(e, t) {
            const it = e.it, L = it.per || 5, D = it.dur || 0.55, n = e.sps.length;
            const T = t + rnd(1, 2, e.seed) * L, cyc = Math.floor(T / L);
            const age = T - cyc * L - (L - D) * rnd(cyc, 4, e.seed);
            if (age < 0 || age > D || rnd(cyc, 5, e.seed) < (it.skip ?? 0.25)) {
                for (let i = 0; i < n; i++) e.sps[i].visible = false;
                return;
            }
            const [x0, y0, x1, y1] = e.area, u = age / D;
            const sx = x0 + rnd(cyc, 6, e.seed) * (x1 - x0), sy = y0 + rnd(cyc, 7, e.seed) * (y1 - y0);
            const a = ((it.dir ?? 155) * Math.PI) / 180, len = it.len || 26;
            const ca = Math.cos(a), sa = Math.sin(a), gap = it.gap || 1.5;
            const hx = sx + ca * len * u, hy = sy + sa * len * u, f = Math.sin(Math.PI * u);
            for (let i = 0; i < n; i++) {
                const s = e.sps[i], back = Math.min(i * gap, len * u); // хвост не длиннее пути
                s.visible = true;
                s.position.set(Math.round(hx - ca * back), Math.round(hy - sa * back));
                s.alpha = f * (1 - i / n) * (it.a ?? 1);
            }
        },
        // W231: бабочки — петляют по фигурам Лиссажу с дрожью и часто
        // машут крыльями (раскрыты / ребро)
        butterflies(e, t) {
            const [x0, y0, x1, y1] = e.area, s = e.seed;
            e.sps.forEach((sp, i) => {
                const cx = x0 + rnd(i, 1, s) * (x1 - x0), cy = y0 + rnd(i, 2, s) * (y1 - y0);
                const rx = 6 + 10 * rnd(i, 3, s), ry = 3 + 5 * rnd(i, 4, s), w = 0.35 + 0.35 * rnd(i, 5, s);
                const x = cx + rx * Math.sin(t * w + i * 2.3) + 2 * Math.sin(t * 2.7 + i);
                const y = cy + ry * Math.sin(t * w * 1.53 + i * 1.1) + 1.5 * Math.sin(t * 7.9 + i * 0.7);
                sp.texture = Math.sin(t * (13 + 5 * rnd(i, 6, s)) + i) > -0.2 ? e.T.bflyOpen : e.T.bflyShut;
                sp.position.set(Math.round(x) - 1, Math.round(y) - 1);
            });
        },
        // облака: клочья плывут вдоль полосы и тают у её концов
        clouds(e, t) {
            const it = e.it, [x0, y0, x1, y1] = e.area, span = x1 - x0;
            e.sps.forEach((sp, i) => {
                const v = (it.v || 3) * (0.7 + 0.6 * rnd(i, 1, e.seed));
                const u = ((((t * v) / span + rnd(i, 2, e.seed)) % 1) + 1) % 1;
                sp.position.set(x0 + u * span,
                    y0 + rnd(i, 3, e.seed) * (y1 - y0) + Math.sin(t * 0.6 + i) * 1.5);
                sp.alpha = (it.a ?? 0.5) * Math.sin(Math.PI * u);
            });
        },
        // разряды: у каждой точки свой цикл rate; в цикле — разряд
        // 0,06–0,16 с (доля циклов p); Graphics перерисовывается только
        // при смене набора разрядов
        arcs(e, t) {
            const it = e.it, O = e.from;
            let sig = 0;
            for (let j = 0; j < O.length; j++) {
                const L = (it.rate || 0.6) * (0.7 + 0.6 * rnd(j, 1, e.seed));
                const T = t + rnd(j, 2, e.seed) * L, cyc = Math.floor(T / L), age = T - cyc * L;
                const dur = 0.06 + 0.1 * rnd(j, cyc, e.seed + 5);
                const on = age < dur && rnd(j, cyc, e.seed + 6) < (it.p ?? 0.75);
                e.act[j] = on ? cyc * 2 + (age > dur * 0.5 ? 1 : 0) : -1;
                sig = (sig * 31 + e.act[j] + 1) % 1000000007;
            }
            if (sig === e.sig) return;
            e.sig = sig;
            e.g.clear();
            for (let j = 0; j < O.length; j++)
                if (e.act[j] >= 0) drawBolt(e.g, e, j, Math.floor(e.act[j] / 2), e.act[j] % 2);
        },
    };

    // тик всех украшенных городов и входов: только видимые (POI вне
    // экрана прячет updatePoiVisibility мира); первое появление — пламя
    function tick(list) {
        if (!list || !list.length) return;
        const t = performance.now() / 1000;
        for (const r of list) {
            if (r.node.destroyed || !r.node.visible) continue;
            if (!r.lit) light(r);
            const tt = t + r.ph;
            for (const g of r.glows) stepGlow(g, tt);
            for (const q of r.geo) stepGeo(q, tt);
            for (const f of r.flags) waveFlag(f, t);
            for (const q of r.runes) stepLight(q, tt);
            for (const e of r.parts) {
                if (!e.T) e.T = TX;
                STEP[e.kind](e, tt);
            }
        }
    }

    // BLD (W231) — таблица зданий городов, наполняет cityBldFx.js
    const API = globalThis.GAME_CITYFX = { ART, CAVE, BLD: {}, PAL, PRED, FLAG, waveFlag,
        decorate, tick, kit, kits: () => kits };
})();
