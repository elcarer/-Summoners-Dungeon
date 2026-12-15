// ИИ: «МОЗГ» В ОТДЕЛЬНОМ ПОТОКЕ (W349, см. aiBrain.js). Скрипт Web Worker'а:
// ставит заглушки браузерных объектов, загружает модули карт, боя и ИИ
// (список присылает страница — из index.html), поднимает теневую арену и
// отвечает на вопросы «что сыграть». В index.html не подключается.
// Модули боя переписываются без with (aiUnwith.js) — просчёт вдвое быстрее.
// Делает это первый поток и отдаёт готовые тексты странице: помощники
// получают их в сообщении boot.
// Второй способ загрузки — Blob: этот файл и всё нужное ему одним куском,
// тексты модулей присылает страница.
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
    const BATTLE = /\/(arena|ai[A-Z])\w*\.js/, MODEL = /\/aiBrainModel\.js/;
    // m.urls — адреса модулей (тексты берём сами) или m.src — готовые
    // [[адрес, текст], …]; m.done — они уже без with
    async function load(m) {
        const src = m.src || await Promise.all(m.urls.map(async (u) => {
            const r = await fetch(u);
            if (!r.ok) throw new Error(u + " " + r.status);
            return [u, await r.text()];
        }));
        if (!m.done) try {
            if (!g.GAME_UNWITH) importScripts("aiUnwith.js", "../../dll/acorn.js");
            const own = src.filter(([u]) => BATTLE.test(u) && !MODEL.test(u));
            const out = g.GAME_UNWITH(g.acorn.parse, own.map((x) => x[1]));
            own.forEach((x, i) => { x[1] = out[i]; });
        } catch (e) { // исходники как есть: медленнее, но верно
            warn("Мозг ИИ: ускоритель не разобрал модули —", (e && e.message) || e);
        }
        for (const [u, t] of src) (0, eval)(t + "\n//# sourceURL=" + u);
        return src;
    }
    let brain = null;
    g.onmessage = async (ev) => {
        const m = ev.data;
        if (m.boot) {
            try {
                const src = await load(m);
                brain = g.GAME_ARENA.createBrain();
                g.postMessage({ ready: 1, src: m.done ? null : src });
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
