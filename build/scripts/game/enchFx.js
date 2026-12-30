// ЖИВЫЕ МАСТЕРСКИЕ ЗАЧАРОВАТЕЛЯ ОТКРЫТОГО МИРА (W436, юзер: «анимировать
// их в игре как и другие интерактивные объекты») — данные для движка
// worldCityFx.js: GAME_CITYFX.ENCH[стихия] = [эффекты]. Грузится после
// cacheFx.js, до world.js (makeEnch → decorate(c, sp, h, "ench")).
// Анимирована только мастерская, которая ещё не улучшила вещь: отработавшая
// — тот же спрайт без вещи над алтарём и без света.
// Спрайт — images/objects/enchanter/<стихия>.png (Flow, for_work/ench:
// ширина 164, у Роста и Тлена 128, масштаб 1, анкер низ-центр), вещь —
// <стихия>_item.png того же холста (парит, makeEnch); точки — пиксели
// спрайта (0,0 — левый верх), сняты с for_work/ench/tmp/zoom_<стихия>.png,
// предикаты проверены подсветкой совпавших пикселей (tmp/predviz.png).
// У каждой: кристалл на крыше дышит светом, по рунам алтаря бежит волна,
// вещь — в ореоле, к ней всплывают искорки, в мастерской дрожит свет горна;
// по зоне — искры горна (Сила), звёзды крыши и блики льда (Мудрость),
// блики золота (Честь), снег, пар и ход часов (Время), светлячки и
// листопад (Рост), души (Тлен).
(function () {
    const crystal = (x, y, c, pred, area, per) => [
        { fx: "light", mode: "pulse", pred, area, per, a: 0.7, base: 0.15 },
        { fx: "glow", x, y, r: 18, c, mode: "pulse", a: 0.45, per },
    ];
    // x, y — середина плиты; area — пояс рун на её ободе
    const altar = (x, y, c, pred, area) => [
        { fx: "light", mode: "wave", pred, area, c: [x, y], ry: 3, n: 12, per: 3.4, a: 1, base: 0.25 },
        { fx: "glow", x, y: y - 20, r: 20, c, mode: "pulse", a: 0.4, per: 3.4 },
        { fx: "motes", x, y: y - 3, n: 4, c, spread: 9, v: [6, 11] },
    ];
    const forge = (x, y) => ({ fx: "glow", x, y, r: 11, c: 0xff9a3a, mode: "fire", a: 0.5 });
    const lamp = (x, y, r) => ({ fx: "glow", x, y, r, c: 0xffc46a, mode: "lamp", a: 0.45 });
    Object.assign(globalThis.GAME_CITYFX.ENCH, {
        // кузня вождя: алый кристалл в когтях, искры с горна
        strength: [
            forge(82, 64),
            { fx: "sparks", x: 82, y: 62, n: 3, spread: 5, v: [8, 15], life: [0.6, 1.1] },
            ...crystal(62, 13, 0xff4a3a, "red", [52, 0, 72, 26], 2.6),
            ...altar(131, 70, 0xff5a4a, "red", [116, 74, 147, 81]),
        ],
        // ротонда мага: голубой кристалл, звёзды на куполе, блики льда
        wisdom: [
            forge(78, 67),
            { fx: "glow", x: 66, y: 62, r: 6, c: 0xd08aff, mode: "twinkle", a: 0.5 },
            { fx: "sparkle", area: [22, 28, 102, 52], pred: "star", n: 3, c: 0xffffff },
            { fx: "sparkle", area: [8, 58, 30, 90], pred: "cyan", n: 2, c: 0xffffff },
            { fx: "sparkle", area: [94, 56, 112, 80], pred: "cyan", n: 2, c: 0xffffff },
            ...crystal(61, 14, 0x7fd8ff, "cyan", [50, 0, 72, 26], 3.0),
            ...altar(131, 70, 0x7fd8ff, "cyan", [113, 73, 148, 82]),
        ],
        // дом оружейника: золотой кристалл, свет в окне, блики на гербе
        honor: [
            forge(82, 64),
            lamp(34, 66, 9),
            { fx: "sparkle", area: [70, 36, 86, 58], pred: "gold", n: 1, c: 0xfff2b0 },
            ...crystal(62, 14, 0xffd23a, "gold", [51, 0, 74, 32], 2.8),
            ...altar(131, 70, 0xffd23a, "brass", [114, 73, 148, 82]),
        ],
        // медная мастерская: пурпурный кристалл, часы идут, пар из трубы
        time: [
            forge(80, 64),
            { fx: "hand", c: [78, 44], len: 4, col: 0x3a1010 },
            { fx: "steam", x: 106, y: 55, n: 3, burst: 5, c: 0xf2f2f2, a: 0.4, life: 1.4, rise: 12, r0: 1, r1: 3 },
            ...crystal(62, 13, 0xc070ff, "purple", [52, 0, 72, 27], 3.4),
            ...altar(131, 70, 0xc070ff, "purple", [113, 63, 148, 82]),
            { fx: "snow", area: [0, 0, 164, 95], n: 9, c: 0xffffff },
        ],
        // дом в корнях: лаймовый кристалл, светлячки, листопад
        growth: [
            forge(64, 74),
            lamp(30, 78, 8),
            { fx: "leaves", area: [18, 26, 92, 60], n: 2, cs: [0x5e9e2e, 0x8cc63f, 0xc3d65a] },
            ...crystal(52, 14, 0xa6ff3a, "toxic", [43, 0, 61, 30], 3.2),
            ...altar(102, 88, 0xa6ff3a, "lime", [88, 82, 118, 99]),
            { fx: "fireflies", area: [6, 20, 122, 108], n: 6, c: 0xd8ff6a },
        ],
        // развалины с горном: зелёный кристалл в костяной руке, души
        decay: [
            forge(54, 69),
            ...crystal(52, 14, 0x7dff6a, "toxic", [43, 0, 61, 30], 3.6),
            ...altar(100, 87, 0x7dff6a, "toxic", [87, 88, 116, 99]),
            { fx: "wisps", area: [2, 16, 126, 112], n: 3, c: 0x9dffd0 },
        ],
    });
})();
