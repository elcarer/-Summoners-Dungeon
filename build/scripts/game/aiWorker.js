// ИИ: «МОЗГ» В ОТДЕЛЬНОМ ПОТОКЕ (W349, см. aiBrain.js). Скрипт Web Worker'а:
// ставит заглушки браузерных объектов, загружает модули карт, боя и ИИ
// (список присылает страница — из index.html), поднимает теневую арену и
// отвечает на вопросы «что сыграть». В index.html не подключается.
// Второй способ загрузки — Blob: aiBrain.js, этот файл и модули одним куском
// (тогда сообщение boot приходит без urls).
(function () {
    const g = self;
    if (!g.GAME_ARENA) importScripts("aiBrain.js");
    const H = g.GAME_ARENA.makeHole();
    g.window = g;
    for (const k of ["document", "PIXI", "GAME_UI", "GAME_FX", "GAME_SHADOWS",
        "GAME_EQUIP", "GAME_QUESTS", "GAME_SIDEQ", "GAME_META", "GAME_CUP",
        "GAME_DUNGEON", "GAME_DUNGEON_GEN", "GAME_ALCHEMY", "GAME_CACHE"]) g[k] = H;
    // тексты просчёту не нужны
    g.GAME_LOC = { t: () => "", arr: () => [], lang: "ru" };
    g.__GAME = {};
    g.localStorage = { getItem: () => null, setItem() {}, removeItem() {} };
    g.requestAnimationFrame = () => 0;
    // сторожа боя пишут в консоль о каждой разорванной петле эффектов; в
    // просчёте это рядовое дело — консоль игры не засоряем
    const warn = console.warn.bind(console);
    console.warn = () => {};
    let brain = null;
    g.onmessage = async (ev) => {
        const m = ev.data;
        if (m.boot) {
            try {
                if (m.urls) importScripts(...m.urls.filter((u) => !/\/aiBrain\.js/.test(u)));
                brain = g.GAME_ARENA.createBrain();
                g.postMessage({ ready: 1 });
            } catch (e) {
                g.postMessage({ dead: String((e && e.stack) || e).slice(0, 800) });
            }
            return;
        }
        const r = await brain.decide(m.req);
        if (!r && brain.ST.err) warn("Мозг ИИ: сбой просчёта", brain.ST.err);
        g.postMessage({ n: m.n, r });
    };
})();
