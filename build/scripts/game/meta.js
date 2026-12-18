// МЕТА-МОДУЛЬ: настройки и прогресс игрока (коллекция карт, колода) —
// переживают перезапуск (localStorage); на базовые сбрасываются кнопкой
// «Новая игра» (resetRun в main.js пишет сюда базовые значения).
// Сохранения (W228): автосейв забега sd_run («Продолжить») + 10 слотов
// sd_save_1..10 — ручные сохранения игрока (снимок забега и меты).
(function () {
    const LS_SETTINGS = "sd_settings";
    const LS_META = "sd_meta";
    const LS_RUN = "sd_run";
    const SLOT_COUNT = 10;
    const slotKey = (n) => "sd_save_" + n;

    // Запись в localStorage без падения игры: квота сайта ~5.2 млн
    // символов — переполнение не должно рвать бой или переход сцены
    // посреди кадра. Возвращает true, если записалось
    function put(key, value) {
        try { localStorage.setItem(key, value); return true; }
        catch (e) { console.warn("localStorage: не записан " + key, e); return false; }
    }

    // dragSummon — способ розыгрыша карт: false — клик по карте + клик по
    // клетке; true — перетаскивание карты на клетку (drag&drop; W82 —
    // полноценный режим: существа, постройки, ловушки и заклинания с
    // целью; заклинания без цели играются перетаскиванием на любую клетку).
    // Дефолт ВКЛ (поправка юзера W82) — при первом запуске игры.
    // animSpeed — скорость анимаций/передвижений боя, 0..12 (12 шагов
    // ползунка настроек); 6 = дефолт (в 1.5 раза медленнее исходной),
    // см. arena.js animK()
    const DEFAULT_SETTINGS = { sound: 6, music: 6, lang: "ru", dragSummon: true, animSpeed: 6 };

    function loadSettings() {
        try {
            const raw = JSON.parse(localStorage.getItem(LS_SETTINGS));
            if (raw && typeof raw === "object") return { ...DEFAULT_SETTINGS, ...raw };
        } catch (e) { /* повреждённые — дефолт */ }
        return { ...DEFAULT_SETTINGS };
    }
    function saveSettings(s) { put(LS_SETTINGS, JSON.stringify(s)); }

    function loadMeta() {
        try {
            const raw = JSON.parse(localStorage.getItem(LS_META));
            if (raw && typeof raw === "object" && Array.isArray(raw.deck)) {
                return {
                    collection: raw.collection || {},
                    deck: raw.deck,
                    // колоды по героям и завоёванные карты персонажей
                    // (просил юзер): у старых сейвов их нет — миграция в main.js
                    heroDecks: raw.heroDecks || null,
                    captured: Array.isArray(raw.captured) ? raw.captured : null,
                    activeHeroId: raw.activeHeroId || null,
                    // стартовый герой «Новой игры» — НЕ то же, что активный:
                    // активного можно менять во вкладке «Герои», а стартовый
                    // должен оставаться в коллекции (баг: исчезал после
                    // переключения на завоёванного); у старых сейвов поля нет
                    starterId: raw.starterId || null,
                    // W370: выбранная стартовая колода (ключ STARTER_DECKS)
                    starterDeck: raw.starterDeck || null,
                };
            }
        } catch (e) { /* дефолт ниже */ }
        return null;
    }
    // extra — { heroDecks, captured, activeHeroId, starterId }: колода
    // каждого героя своя (переключение героя в коллекции), захваченные
    // карты персонажей, активный и стартовый (выбранный при «Новой игре»)
    // герои. metaRecord — тот же объект для слота сохранения
    function metaRecord(collection, deck, extra) {
        return {
            collection,
            deck,
            heroDecks: (extra && extra.heroDecks) || undefined,
            captured: (extra && extra.captured) || undefined,
            activeHeroId: (extra && extra.activeHeroId) || undefined,
            starterId: (extra && extra.starterId) || undefined,
            starterDeck: (extra && extra.starterDeck) || undefined,
        };
    }
    function saveMeta(collection, deck, extra) {
        put(LS_META, JSON.stringify(metaRecord(collection, deck, extra)));
    }

    // Количество копий карты в колоде
    function countIn(deck, id) {
        return deck.reduce((n, c) => n + (c === id ? 1 : 0), 0);
    }

    // Сейв забега (sd_run): этаж, герой, золото, подземелье (враги/выход).
    // «Продолжить» в меню загружает, «Новая игра» снимает. Колода/коллекция
    // живут отдельно (sd_meta) и забегом не считаются.
    function loadRun() {
        try {
            const raw = JSON.parse(localStorage.getItem(LS_RUN));
            if (raw && typeof raw === "object" && Number.isInteger(raw.floor) && raw.floor >= 1
                && raw.hero && raw.hero.hp > 0) return raw;
        } catch (e) { /* повреждённые — считаем, что сейва нет */ }
        return null;
    }
    function saveRun(run) { put(LS_RUN, JSON.stringify(run)); }
    function clearRun() { localStorage.removeItem(LS_RUN); }

    // ── Сжатие слотов: LZW по байтам UTF-8, коды растущей ширины (до 18
    // бит, словарь замораживается полным), упаковка по 15 бит в символ
    // со сдвигом +32 — без управляющих символов и суррогатов. Забег —
    // однотипный JSON (id карт, ряды клеток): ужимается в разы, и десять
    // полных копий не упираются в квоту сайта. Заголовок — 4 символа:
    // число кодов и длина в байтах (по 30 бит) ─────────────────────────
    const LZ_MAX = 1 << 18;
    const lzWidth = (k) => { // ширина k-го кода: вмещает 255 + k
        const v = Math.min(255 + k, LZ_MAX - 1);
        let w = 8;
        while ((1 << w) <= v) w++;
        return w;
    };
    function lzPack(str) {
        const bytes = new TextEncoder().encode(str);
        const out = [];
        let acc = 0, accBits = 0, count = 0;
        const emit = (code) => {
            acc += code * 2 ** accBits;
            accBits += lzWidth(count++);
            while (accBits >= 15) {
                const u = acc % 32768;
                out.push(u + 32);
                acc = (acc - u) / 32768;
                accBits -= 15;
            }
        };
        if (bytes.length) {
            const dict = new Map();
            let next = 256, w = bytes[0];
            for (let i = 1; i < bytes.length; i++) {
                const key = w * 256 + bytes[i];
                const c = dict.get(key);
                if (c !== undefined) { w = c; continue; }
                emit(w);
                if (next < LZ_MAX) dict.set(key, next++);
                w = bytes[i];
            }
            emit(w);
        }
        if (accBits > 0) out.push(acc + 32);
        const head = [count % 32768, Math.floor(count / 32768),
            bytes.length % 32768, Math.floor(bytes.length / 32768)];
        let s = String.fromCharCode(...head.map((u) => u + 32));
        for (let i = 0; i < out.length; i += 8192)
            s += String.fromCharCode.apply(null, out.slice(i, i + 8192));
        return s;
    }
    function lzUnpack(s) {
        const u = (i) => s.charCodeAt(i) - 32;
        const count = u(0) + u(1) * 32768, n = u(2) + u(3) * 32768;
        const out = new Uint8Array(n);
        let pos = 4, acc = 0, accBits = 0, read = 0, o = 0;
        const get = () => {
            const w = lzWidth(read++);
            while (accBits < w) { acc += u(pos++) * 2 ** accBits; accBits += 15; }
            const p = 2 ** w, code = acc % p;
            acc = (acc - code) / p;
            accBits -= w;
            return code;
        };
        // словарь — цепочки «префикс + байт»: запись строки идёт с хвоста
        const prefix = new Int32Array(LZ_MAX), suffix = new Uint8Array(LZ_MAX),
            first = new Uint8Array(LZ_MAX), len = new Int32Array(LZ_MAX);
        for (let c = 0; c < 256; c++) { prefix[c] = -1; suffix[c] = c; first[c] = c; len[c] = 1; }
        const write = (c) => {
            for (let i = o + len[c] - 1, x = c; i >= o; i--, x = prefix[x]) out[i] = suffix[x];
            o += len[c];
        };
        let next = 256;
        if (count > 0) {
            let prev = get();
            write(prev);
            for (let k = 1; k < count; k++) {
                const c = get();
                let fb;
                if (c < next) { fb = first[c]; write(c); }
                else { fb = first[prev]; write(prev); out[o++] = fb; } // код «из будущего»
                if (next < LZ_MAX) {
                    prefix[next] = prev; suffix[next] = fb;
                    first[next] = first[prev]; len[next] = len[prev] + 1;
                    next++;
                }
                prev = c;
            }
        }
        if (o !== n) throw new Error("lzUnpack: длина не сошлась");
        return new TextDecoder().decode(out);
    }

    // ── Слоты сохранений (W228, юзер: «нормальная система сохранений с 10
    // слотами… как обычно устроено в других играх»). Слот — снимок ВСЕГО
    // прогресса: забег (как sd_run) + мета (как sd_meta). Запись
    // sd_save_<n>: { v, ts, info, data } — info (герой, место, день,
    // золото…) лежит открыто для списка слотов, data — сжатый JSON
    // { run, meta }. Сохранение в занятый слот перезаписывает его ─────
    function readRec(n) {
        try {
            const raw = JSON.parse(localStorage.getItem(slotKey(n)));
            if (raw && typeof raw === "object" && typeof raw.data === "string") return raw;
        } catch (e) { /* битая запись — слот считается пустым */ }
        return null;
    }
    // список для экрана слотов: [{ n, empty } | { n, ts, info }] × 10
    function listSlots() {
        const out = [];
        for (let n = 1; n <= SLOT_COUNT; n++) {
            const r = readRec(n);
            out.push(r ? { n, ts: r.ts || 0, info: r.info || {} } : { n, empty: true });
        }
        return out;
    }
    function hasSlots() {
        for (let n = 1; n <= SLOT_COUNT; n++) if (readRec(n)) return true;
        return false;
    }
    // запись слота в строку — общий формат для localStorage и файла save.json:
    // { v, ts, info, data } + LZW data. null — нечего сохранять
    function encodeSave({ info, run, meta }) {
        if (!run) return null;
        const data = lzPack(JSON.stringify({ run, meta: meta || null }));
        return JSON.stringify({ v: 1, ts: Date.now(), info: info || {}, data });
    }
    // обратный разбор строки слота/файла; null — повреждено/пусто
    function decodeSave(text) {
        try {
            const r = typeof text === "string" ? JSON.parse(text) : text;
            if (!r || typeof r !== "object" || typeof r.data !== "string") return null;
            const d = JSON.parse(lzUnpack(r.data));
            if (d && d.run) return { ts: r.ts || 0, info: r.info || {}, run: d.run, meta: d.meta || null };
        } catch (e) { console.warn("сейв повреждён", e); }
        return null;
    }
    // запись слота; false — не влезло в хранилище (прежний слот цел)
    function writeSlot(n, data) {
        if (!(n >= 1 && n <= SLOT_COUNT)) return false;
        const text = encodeSave(data);
        return text ? put(slotKey(n), text) : false;
    }
    // полный слот { n, ts, info, run, meta } или null (пусто/повреждён)
    function readSlot(n) {
        const r = readRec(n);
        if (!r) return null;
        const s = decodeSave(r);
        return s ? { n, ts: s.ts, info: s.info, run: s.run, meta: s.meta } : null;
    }
    function deleteSlot(n) { localStorage.removeItem(slotKey(n)); }
    // загрузка слота: забег и мета ложатся на диск автосейвом — F5 и
    // «Продолжить» поднимут именно загруженную игру
    function restoreRun(run, meta) {
        put(LS_META, JSON.stringify(meta || null));
        put(LS_RUN, JSON.stringify(run));
    }

    globalThis.GAME_META = {
        loadSettings, saveSettings, loadMeta, saveMeta, metaRecord, countIn,
        loadRun, saveRun, clearRun, restoreRun,
        SLOT_COUNT, listSlots, hasSlots, writeSlot, readSlot, deleteSlot,
        encodeSave, decodeSave, // формат сейва (слоты и файл save.json)
        lzPack, lzUnpack, // тест-хуки кодека слотов
    };
})();
