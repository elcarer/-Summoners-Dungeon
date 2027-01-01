// СВЯЗЬ С СЕРВЕРОМ онлайн-режима (W446), глобал GAME_NET. Сервер — Supabase:
// таблицы закрыты, клиент зовёт только функции sd_* (PostgREST), события матча
// приходят по realtime — сырой протокол Phoenix, библиотек нет. Схема базы —
// docs/online_schema.sql, протокол боя — docs/online.md.
// Игрок опознаётся ключом устройства (localStorage sd_online): сервер хранит
// только его sha256. Здесь же — альбом добытых карт, онлайн-колоды и их
// проверка, общие часы (в скрытой вкладке rAF стоит — тикает Worker) и журнал
// матча; сам бой — arenaNet.js, экраны — onlineScene.js.
(function () {
    const HOST = "https://typanzwhtlqdzmihzdcj.supabase.co";
    // открытый ключ проекта: лежит в клиенте по замыслу Supabase, прав даёт
    // ровно на функции sd_*
    const PUB = "sb_publishable_Vg8U6HkdZnDqSpgp4gfbVA_l4FV1Jdx";
    const PROTO = 1; // номер протокола боя: сменился формат журнала — поднять
    const LS = "sd_online";
    const now = () => performance.now();

    // ── Хранилище: ключ, имя, колоды, альбом ───────────────────────────────
    let S = null;
    function store() {
        if (S) return S;
        try { S = JSON.parse(localStorage.getItem(LS)); } catch (e) { S = null; }
        if (!S || typeof S !== "object") S = {};
        S.key = /^[0-9a-f]{64}$/.test(S.key) ? S.key : "";
        S.decks = Array.isArray(S.decks) ? S.decks : [];
        S.album = S.album && S.album.cards ? S.album : { cards: {}, heroes: [] };
        return S;
    }
    function save() {
        try { localStorage.setItem(LS, JSON.stringify(store())); return true; }
        catch (e) { console.warn("localStorage: не записан " + LS, e); return false; }
    }
    function newKey() {
        const b = crypto.getRandomValues(new Uint8Array(32));
        return [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
    }

    // ── Запросы ────────────────────────────────────────────────────────────
    async function call(fn, args, ms) {
        const ac = new AbortController(), tm = setTimeout(() => ac.abort(), ms);
        try {
            const r = await fetch(HOST + "/rest/v1/rpc/" + fn, {
                method: "POST", cache: "no-store", signal: ac.signal,
                headers: { apikey: PUB, "Content-Type": "application/json" },
                body: JSON.stringify({ p_key: store().key, ...args }),
            });
            if (!r.ok) throw new Error(fn + ": http " + r.status);
            return await r.json();
        } finally { clearTimeout(tm); }
    }
    const pause = (ms) => new Promise((r) => setTimeout(r, ms));
    // tries — сколько раз пробовать при обрыве; ответ сервера { err } —
    // не обрыв, его разбирает вызывающий
    async function rpc(fn, args = {}, tries = 1) {
        for (let i = 1; ; i++) {
            try { return await call(fn, args, 12000); }
            catch (e) { if (i >= tries) throw e; }
            await pause(500 * 2 ** i);
        }
    }

    // ── Часы: 4 раза в секунду, в скрытой вкладке тоже ─────────────────────
    const clock = { subs: new Set(), worker: null, iv: 0 };
    const clockTick = () => {
        for (const f of [...clock.subs]) try { f(); } catch (e) { console.error(e); }
    };
    function clockStart() {
        const plain = () => { if (!clock.iv) clock.iv = setInterval(clockTick, 250); };
        try {
            const url = URL.createObjectURL(new Blob(["setInterval(()=>postMessage(0),250)"],
                { type: "text/javascript" }));
            clock.worker = new Worker(url);
            clock.worker.onmessage = clockTick;
            clock.worker.onerror = () => { clock.worker = null; plain(); };
        } catch (e) { clock.worker = null; plain(); }
    }
    function every(fn) {
        clock.subs.add(fn);
        if (!clock.worker && !clock.iv) clockStart();
        return () => {
            clock.subs.delete(fn);
            if (clock.subs.size) return;
            if (clock.worker) { clock.worker.terminate(); clock.worker = null; }
            if (clock.iv) { clearInterval(clock.iv); clock.iv = 0; }
        };
    }

    // ── Realtime: один сокет, сколько угодно каналов ───────────────────────
    const rt = { ws: null, tops: new Map(), ref: 0, tries: 0, at: 0, beat: 0, wait: 0, stop: null };
    const WS = HOST.replace("https", "wss") + "/realtime/v1/websocket?vsn=1.0.0&apikey=" + PUB;
    const rtSend = (topic, event, payload, join) => {
        if (!rt.ws || rt.ws.readyState !== 1) return;
        const ref = String(++rt.ref);
        rt.ws.send(JSON.stringify({ topic, event, payload, ref, ...(join ? { join_ref: join } : {}) }));
        return ref;
    };
    function rtJoin(t) {
        t.join = String(rt.ref + 1);
        rtSend(t.name, "phx_join", { config: { broadcast: { ack: false, self: false },
            presence: { key: "", enabled: false }, postgres_changes: [], private: false } }, t.join);
    }
    function rtDown() {
        const ws = rt.ws;
        rt.ws = null;
        for (const t of rt.tops.values()) t.up = false;
        rt.at = now() + Math.min(15000, 1000 * 2 ** rt.tries++); // когда пробовать снова
        if (ws) try { ws.close(); } catch (e) { /* уже закрыт */ }
    }
    function rtOpen() {
        let ws;
        try { ws = new WebSocket(WS); } catch (e) { rtDown(); return; }
        rt.ws = ws;
        rt.beat = now(); rt.wait = 0;
        ws.onopen = () => { if (rt.ws === ws) for (const t of rt.tops.values()) rtJoin(t); };
        ws.onclose = () => { if (rt.ws === ws) rtDown(); };
        ws.onmessage = (m) => {
            if (rt.ws !== ws) return;
            let d;
            try { d = JSON.parse(m.data); } catch (e) { return; }
            if (d.topic === "phoenix") { rt.wait = 0; return; } // ответ на пульс
            const t = rt.tops.get(d.topic);
            if (!t) return;
            if (d.event === "phx_reply" && d.ref === t.join) {
                const ok = d.payload && d.payload.status === "ok";
                t.up = ok;
                if (ok) { rt.tries = 0; if (t.onUp) t.onUp(); } else t.at = now() + 5000;
            } else if (d.event === "phx_error" || d.event === "phx_close") {
                t.up = false; t.at = now() + 2000;
            } else if (d.event === "broadcast" && d.payload) {
                try { t.cb(d.payload.event, d.payload.payload || {}); }
                catch (e) { console.error(e); }
            }
        };
    }
    function rtTick() {
        const at = now();
        if (!rt.ws) { if (at >= rt.at) rtOpen(); return; }
        if (rt.ws.readyState !== 1) { if (at - rt.beat > 12000) rtDown(); return; }
        for (const t of rt.tops.values())
            if (!t.up && t.at && at > t.at) { t.at = 0; rtJoin(t); } // канал отвалился
        if (rt.wait && at - rt.wait > 12000) { rtDown(); return; } // пульс без ответа
        if (at - rt.beat > 25000) {
            rt.beat = at; rt.wait = rt.wait || at;
            rtSend("phoenix", "heartbeat", {});
        }
    }
    // слушать канал topic: cb(событие, данные); onUp — канал (снова) на связи,
    // пропущенное пора добрать запросом. Возвращает отмену
    function listen(topic, cb, onUp) {
        const t = { name: "realtime:" + topic, cb, onUp, up: false, join: "", at: 0 };
        rt.tops.set(t.name, t);
        if (!rt.stop) rt.stop = every(rtTick);
        if (rt.ws && rt.ws.readyState === 1) rtJoin(t); else if (!rt.ws) { rt.at = 0; rtTick(); }
        const off = () => {
            if (rt.tops.get(t.name) !== t) return;
            rt.tops.delete(t.name);
            rtSend(t.name, "phx_leave", {}, t.join);
            if (rt.tops.size) return;
            const ws = rt.ws;
            rt.ws = null; rt.tries = 0;
            if (ws) try { ws.close(); } catch (e) { /* уже закрыт */ }
            if (rt.stop) { rt.stop(); rt.stop = null; }
        };
        off.up = () => t.up;
        return off;
    }

    // ── Версия: одинаковый код боя и каталог карт ──────────────────────────
    // Бой считают оба клиента; разный код — разный бой, поэтому сервер сводит
    // только равные версии. Возврат каретки не считается: сборка юзера и
    // выкладка отличаются концами строк
    let verStr = "";
    function version() {
        if (verStr) return verStr;
        let h = 0x811c9dc5, g = 0x1000193;
        const add = (s) => {
            for (let i = 0; i < s.length; i++) {
                const c = s.charCodeAt(i);
                if (c === 13) continue;
                h = Math.imul(h ^ c, 0x01000193);
                g = Math.imul(g + c, 0x5bd1e995) ^ (g >>> 13);
            }
        };
        const json = (v) => JSON.stringify(v, (k, x) => (typeof x === "function" ? String(x) : x));
        const NS = globalThis.GAME_ARENA, D = globalThis.GAME_DATA;
        for (const k of Object.keys(NS).sort()) if (typeof NS[k] === "function") add(k + String(NS[k]));
        add(json(NS.RULES)); add(json(D.CARDS)); add(json(D.HEROES));
        const hex = (x) => (x >>> 0).toString(16).padStart(8, "0");
        return (verStr = PROTO + "-" + hex(h) + hex(g));
    }

    // ── Альбом: всё добытое в обычной игре. «Новая игра» начинает коллекцию
    // заново, альбом помнит наибольшее число копий каждой карты и всех героев
    const isCard = (id) => !!globalThis.GAME_DATA.CARDS[id] && /\d$/.test(id); // жетоны — без цифры
    function albumAdd(collection, heroes) {
        const { HEROES } = globalThis.GAME_DATA, al = store().album;
        let ch = false;
        for (const [id, n] of Object.entries(collection || {}))
            if (isCard(id) && n > (al.cards[id] || 0)) { al.cards[id] = n; ch = true; }
        for (const h of heroes || [])
            if (HEROES[h] && !al.heroes.includes(h)) { al.heroes.push(h); ch = true; }
        return ch;
    }
    // текущая игра (зовёт persistMeta): только если она уже начата
    function albumGrow(G) {
        if (albumAdd(G.collection, [G.starterId, ...(G.captured || [])])) save();
    }
    // вход в онлайн: текущая игра и все слоты сохранений
    function albumSync() {
        const M = globalThis.GAME_META, st = store();
        const metas = [M.loadMeta()];
        st.slots = st.slots || {}; // слот распаковывается заново, только если переписан
        for (const s of M.listSlots()) {
            if (s.empty || st.slots[s.n] === s.ts) continue;
            const r = M.readSlot(s.n);
            if (r) metas.push(r.meta);
            st.slots[s.n] = s.ts;
        }
        for (const m of metas) if (m) albumAdd(m.collection, [m.starterId, ...(m.captured || [])]);
        // первый вход: готовые колоды героев — сразу в список онлайн-колод
        if (!st.seeded && st.album.heroes.length) {
            st.seeded = true;
            for (const m of metas)
                for (const [hero, list] of Object.entries((m && m.heroDecks) || {})) {
                    if (st.decks.some((d) => d.hero === hero) || !st.album.heroes.includes(hero)) continue;
                    const cards = trim(list);
                    if (!deckWhy({ hero, cards }, true)) deckPut({ hero, cards, name: "" });
                }
        }
        save();
        return st.album;
    }

    // ── Колоды: { id, name, hero, cards: [id…] } ───────────────────────────
    const count = (list, id) => list.reduce((n, c) => n + (c === id ? 1 : 0), 0);
    const owned = (id) => store().album.cards[id] || 0;
    // сколько копий карты можно положить: предел правил и число добытых
    const copies = (id) => Math.min(globalThis.GAME_DATA.deckCopiesCap(id), owned(id));
    const deckMin = (hero) => {
        const D = globalThis.GAME_DATA, h = D.HEROES[hero];
        return Math.max(D.DECK_MIN, (h && h.deckMin) || 0);
    };
    // стихия карты подходит герою (мультицветной — хватает одной, как в игре)
    const fitsHero = (hero, id) => {
        const D = globalThis.GAME_DATA, h = D.HEROES[hero], c = D.CARDS[id];
        return !!(h && c) && (c.multi ? c.multi.some((e) => h.elems.includes(e)) : h.elems.includes(c.elem));
    };
    // лишние против предела копии — вон (портал путешественника даёт четвёртую)
    function trim(list) {
        const n = {};
        return (list || []).filter((id) => isCard(id) && (n[id] = (n[id] || 0) + 1) <= copies(id));
    }
    // что не так с колодой: null — годится, иначе ключ причины (loc
    // online.why.*). mine — своя: ещё и карты с героем должны быть в альбоме
    function deckWhy(d, mine) {
        const D = globalThis.GAME_DATA;
        if (!d || !D.HEROES[d.hero] || !Array.isArray(d.cards)) return "hero";
        if (mine && !store().album.heroes.includes(d.hero)) return "hero";
        if (d.cards.some((id) => !isCard(id))) return "card";
        if (d.cards.length < deckMin(d.hero)) return "min";
        if (d.cards.length > D.DECK_MAX) return "max";
        for (const id of new Set(d.cards)) {
            if (!fitsHero(d.hero, id)) return "elem";
            const n = count(d.cards, id);
            if (n > D.deckCopiesCap(id)) return "copies";
            if (mine && n > owned(id)) return "owned";
        }
        return null;
    }
    const decks = () => store().decks;
    const deckGet = (id) => decks().find((d) => d.id === id) || null;
    function deckPut(d) {
        const st = store();
        if (!d.id) d.id = "d" + Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
        const i = st.decks.findIndex((x) => x.id === d.id);
        if (i >= 0) st.decks[i] = d; else st.decks.push(d);
        if (!deckGet(st.active)) st.active = d.id;
        save();
        return d;
    }
    function deckDel(id) {
        const st = store();
        st.decks = st.decks.filter((d) => d.id !== id);
        if (st.active === id) st.active = st.decks.length ? st.decks[0].id : "";
        save();
    }

    // ── Журнал матча ───────────────────────────────────────────────────────
    // M — ответ sd_match. h: row(r) — запись для боя (чужая, а при входе в
    // начатый матч — все прошлые), over(o) — матч окончен, emote(e),
    // rematch({ ask, next }), state() — изменилось что-то для показа,
    // fail(код) — дальше так нельзя. Свои записи уходят push(kind, data) и
    // повторяются, пока сервер их не подтвердит; строки журнала идут в бой
    // строго по номерам, пропуск добирается запросом. z — метка этого захода:
    // своя запись с чужой меткой — матч открыт ещё в одной вкладке или
    // последняя отправка прошлого захода дошла уже после входа
    async function loadMatch(id) { // матч целиком: ответ сервера — до 400 строк журнала
        const M = await rpc("sd_match", { p_match: id }, 4);
        const last = () => M.log[M.log.length - 1].q;
        while (!M.err && M.log.length && last() < M.seq) {
            const r = await rpc("sd_match", { p_match: id, p_from: last() }, 4);
            if (r.err || !r.log.length) break;
            M.log.push(...r.log);
            for (const k of ["state", "winner", "reason", "delta", "rating", "next", "ask", "seq", "n"]) M[k] = r[k];
        }
        return M;
    }
    function openMatch(M, h) {
        const L = {
            id: M.id, seat: M.seat, top: 0, n: M.n, out: [], live: false, over: null,
            z: Math.random().toString(36).slice(2, 8),
            dead: false, busy: false, fails: 0, at: 0, pullAt: 0, pulling: false,
            away: 0, idle: 0, turn: 0, actor: 1, lost: false,
        };
        const take = (r) => {
            if (r.q <= L.top) return true;
            if (r.q !== L.top + 1) return false;
            if (r.s === L.seat && L.live) { // эхо своей записи
                L.top = r.q;
                if (r.d && r.d.z !== L.z) h.fail("twin");
                return true;
            }
            if (r.d === undefined) return false; // тяжёлая: тело — запросом
            L.top = r.q;
            h.row(r);
            return true;
        };
        const finish = (o) => {
            if (L.over || L.dead || o.state !== "done") return;
            L.over = o;
            L.overAt = now();
            L.out.length = 0;
            h.over(o);
        };
        async function pull() {
            if (L.pulling || L.dead) return;
            L.pulling = true;
            L.pullAt = now() + (off.up() ? 8000 : 2500);
            try {
                const r = await rpc("sd_pull", { p_match: L.id, p_from: L.top });
                if (L.dead) return;
                if (r.err) { h.fail(r.err); return; }
                Object.assign(L, { away: r.away, idle: r.idle, turn: r.turn, actor: r.actor, lost: false });
                for (const x of r.log) take(x);
                if (L.top < r.seq) L.pullAt = 0; // страница не последняя
                finish(r);
                if (r.ask || r.next) h.rematch({ ask: r.ask, next: r.next });
            } catch (e) { L.lost = true; }
            finally { L.pulling = false; h.state(); }
        }
        async function flush() {
            if (L.busy || L.dead || L.over || !L.out.length) return;
            L.busy = true;
            try {
                while (L.out.length && !L.dead && !L.over) {
                    const r = await rpc("sd_push", { p_match: L.id, p_rows: L.out.slice(0, 40) });
                    if (L.dead) return;
                    L.fails = 0; L.lost = false;
                    while (L.out.length && L.out[0].n <= r.n) L.out.shift();
                    if (r.err === "over") { finish(r); return; }
                    if (r.err) { h.fail(r.err); return; }
                }
            } catch (e) {
                L.lost = true;
                L.at = now() + Math.min(8000, 700 * 2 ** L.fails++);
            } finally { L.busy = false; h.state(); }
        }
        const off = listen(M.topic, (ev, d) => {
            if (L.dead) return;
            if (ev === "log") { if (!take(d)) L.pullAt = 0; } // дыра или тяжёлая запись
            else if (ev === "over") pull(); // итог со своим рейтингом — запросом
            else if (ev === "emote") { if (d.s !== L.seat) h.emote(d.e); }
            else if (ev === "rematch") h.rematch({ ask: d.s !== L.seat, next: d.match });
        }, () => { L.pullAt = 0; });
        const stop = every(() => {
            const t = now();
            if (L.dead || (L.over && t - L.overAt > 600000)) return; // реванш — 10 минут
            if (L.out.length && t >= L.at) flush();
            if (t >= L.pullAt) pull();
        });
        // прошлое матча (вход после обрыва): всё, что уже в журнале, — в бой
        for (const r of M.log) take(r);
        const more = async () => {
            while (L.top < M.seq && !L.dead) {
                const r = await rpc("sd_match", { p_match: L.id, p_from: L.top }, 4);
                if (r.err) { h.fail(r.err); return; }
                for (const x of r.log) take(x);
                if (!r.log.length) break;
            }
            L.live = true;
        };
        const ready = more().catch(() => h.fail("net"));
        queueMicrotask(() => finish(M)); // вошли в уже законченный
        return {
            L, ready,
            push(k, d) {
                if (L.over || L.dead) return;
                L.out.push({ n: ++L.n, k, d: { ...d, z: L.z } });
                queueMicrotask(flush);
            },
            ask: (fn, args) => rpc(fn, { p_match: L.id, ...args }, 3).then((r) => {
                if (!L.dead) finish(r);
                return r;
            }),
            poke() { L.pullAt = 0; }, // добрать журнал немедля
            close() { L.dead = true; off(); stop(); },
        };
    }

    globalThis.GAME_NET = {
        PROTO, store, save, newKey, rpc, every, listen, version,
        albumAdd, albumGrow, albumSync, isCard, owned, copies,
        decks, deckGet, deckPut, deckDel, deckWhy, deckMin, fitsHero, trim, count,
        loadMatch, openMatch,
        rt, // состояние канала (пробы)
    };
})();
