// СВЯЗЬ С СЕРВЕРОМ онлайн-режима (W446), глобал GAME_NET. Сервер — Supabase:
// таблицы закрыты, клиент зовёт только функции sd_* (PostgREST), события матча
// приходят по realtime — сырой протокол Phoenix, библиотек нет. Схема базы —
// docs/online_schema.sql, протокол боя — docs/online.md.
// Игрок входит по имени и паролю (W450, юзер) с любых устройств; дальше сервер
// узнаёт устройство по ключу (localStorage sd_online), пароль здесь не хранится.
// Аккаунт — рейтинг, коллекция, колоды — живёт на сервере (W448): здесь его
// вход, отправка добытого в обычной игре и правка колод.
// Здесь же общие часы (в скрытой вкладке rAF стоит — тикает Worker) и журнал
// матча; сам бой — arenaNet.js, экраны — onlineScene.js.
(function () {
    const HOST = "https://typanzwhtlqdzmihzdcj.supabase.co";
    // открытый ключ проекта: лежит в клиенте по замыслу Supabase, прав даёт
    // ровно на функции sd_*
    const PUB = "sb_publishable_Vg8U6HkdZnDqSpgp4gfbVA_l4FV1Jdx";
    const PROTO = 1; // номер протокола боя: сменился формат журнала — поднять
    const LS = "sd_online";
    const now = () => performance.now();

    // ── Хранилище этого компьютера ─────────────────────────────────────────
    // key — ключ устройства (есть — вход выполнен), me и name — чей аккаунт был
    // последним, active — выбранная в нём колода. Ждёт отправки: more — добытое
    // (в тот аккаунт, в который вошли) { c: {карта: копий}, h: [герои],
    // t: {id: [когда, мс]} }, sent — посылка, на которую нет ответа, n — её
    // номер, save — правки колод { id: колода | 0 (удалена) }.
    // Читается каждый раз заново: игра бывает открыта в нескольких вкладках
    function store() {
        try { return JSON.parse(localStorage.getItem(LS)) || {}; } catch (e) { return {}; }
    }
    function edit(fn) {
        const s = store();
        fn(s);
        try { localStorage.setItem(LS, JSON.stringify(s)); }
        catch (e) { console.warn("localStorage: не записан " + LS, e); }
        return s;
    }
    function newKey() {
        const b = crypto.getRandomValues(new Uint8Array(32));
        return [...b].map((x) => x.toString(16).padStart(2, "0")).join("");
    }

    // ── Запросы ────────────────────────────────────────────────────────────
    async function call(fn, body, ms) {
        const ac = new AbortController(), tm = setTimeout(() => ac.abort(), ms);
        try {
            const r = await fetch(HOST + "/rest/v1/rpc/" + fn, {
                method: "POST", cache: "no-store", signal: ac.signal,
                headers: { apikey: PUB, "Content-Type": "application/json" },
                body: JSON.stringify(body),
            });
            if (!r.ok) throw new Error(fn + ": http " + r.status);
            return await r.json();
        } finally { clearTimeout(tm); }
    }
    const pause = (ms) => new Promise((r) => setTimeout(r, ms));
    // tries — сколько раз пробовать при обрыве; ответ сервера { err } —
    // не обрыв, его разбирает вызывающий. "auth" — вход на устройстве завершён
    async function rpc(fn, args = {}, tries = 1) {
        const body = { p_key: store().key, ...args };
        if (!body.p_key) return { err: "auth" };
        for (let i = 1; ; i++) {
            try { return await call(fn, body, 12000); }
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
    function hash(s) {
        let h = 0x811c9dc5, g = 0x1000193;
        for (let i = 0; i < s.length; i++) {
            const c = s.charCodeAt(i);
            if (c === 13) continue;
            h = Math.imul(h ^ c, 0x01000193);
            g = Math.imul(g + c, 0x5bd1e995) ^ (g >>> 13);
        }
        const hex = (x) => (x >>> 0).toString(16).padStart(8, "0");
        return hex(h) + hex(g);
    }
    function version() {
        if (verStr) return verStr;
        const json = (v) => JSON.stringify(v, (k, x) => (typeof x === "function" ? String(x) : x));
        const NS = globalThis.GAME_ARENA, D = globalThis.GAME_DATA;
        return (verStr = PROTO + "-" + hash(Object.keys(NS).sort()
            .filter((k) => typeof NS[k] === "function").map((k) => k + String(NS[k])).join("")
            + json(NS.RULES) + json(D.CARDS) + json(D.HEROES)));
    }

    // ── Аккаунт (W448, юзер) ───────────────────────────────────────────────
    // acc — прочитанное с сервера при входе в лобби: cards { id: копий }, heroes
    // [id], decks [{ id, name, hero, cards }]. Колоды собирают из него, а не из
    // сохранений. Добытое прибавляется, когда сервер его записал
    const COPIES = 3;       // больше копий карты аккаунт не хранит (юзер)
    const RANKED_MIN = 60;  // карт в колоде для рейтинговой игры (юзер)
    const DECKS = 100;      // колод у игрока (предел сервера)
    let acc = null;
    const isCard = (id) => !!globalThis.GAME_DATA.CARDS[id] && /\d$/.test(id); // жетоны — без цифры
    const many = (cards) => Object.entries(cards).flatMap(([id, n]) => Array(n).fill(id));

    // Стартовый набор: все начальные герои, карты всех их колод и по готовой
    // колоде из них на героя. Новому аккаунту сервер выдаёт его сразу; набор в
    // игре сменился (другая метка v) — добавит недостающее
    function starter() {
        const D = globalThis.GAME_DATA, c = {}, d = [];
        for (const h of D.HERO_ORDER) {
            const own = {};
            for (const id of D.HERO_STARTER_DECKS[h].flatMap((k) => D.STARTER_DECKS[k]))
                c[id] = own[id] = Math.min(COPIES, (own[id] || 0) + 1);
            d.push({ h, c: many(own) });
        }
        const s = { h: D.HERO_ORDER, c, d };
        return { v: hash(JSON.stringify(s)), ...s };
    }
    // войти по имени и паролю; fresh — завести новый аккаунт. Ответ сервера,
    // { err } — не впустил. Ключ каждый вход придумывает новый
    async function login(name, pass, fresh) {
        const key = newKey();
        const r = await rpc("sd_login", { p_key: key, p_name: name, p_pass: pass, p_new: fresh }, 3);
        if (!r.err) edit((s) => { s.key = key; });
        return r;
    }
    const out = (key) => edit((s) => { if (s.key === key) delete s.key; }); // вход завершён
    // выйти на этом устройстве. Сначала уходит всё, что ждёт отправки: иначе оно
    // досталось бы следующему, кто здесь войдёт
    async function logout() {
        const sent = await flush(), { key } = store();
        if (!sent && key) throw new Error("не всё отправлено");
        if (key) await rpc("sd_logout", { p_key: key }, 3);
        out(key);
        acc = null;
    }
    // прочитать аккаунт этого устройства. Ответ сервера или { err } — нужен вход
    async function hello() {
        const { key } = store();
        if (!key) return { err: "new" };
        const r = await rpc("sd_hello", { p_key: key, p_start: starter() }, 3);
        if (r.err) { out(key); return r; }
        const { HEROES } = globalThis.GAME_DATA; // удалённое из игры — не показывать
        acc = { cards: Object.fromEntries(Object.entries(r.cards).filter(([id]) => isCard(id))),
            heroes: r.heroes.filter((h) => HEROES[h]),
            decks: r.decks.filter((d) => HEROES[d.h])
                .map((d) => ({ id: d.id, name: d.n, hero: d.h, cards: d.c.filter(isCard) })) };
        const s = edit((x) => {
            if (x.me !== r.topic) { delete x.active; delete x.save; } // остались от другого аккаунта
            Object.assign(x, { me: r.topic, name: r.name, n: Math.max(x.n || 0, r.gains) });
        });
        for (const [id, d] of Object.entries(s.save || {})) setDeck(id, d); // правки, не дошедшие до сервера
        if (!deckGet(s.active) && acc.decks.length) pick(acc.decks[0].id);
        await flush(); // добытое без связи и до входа
        return r;
    }

    // Добыто в обычной игре (main.js: gainCard, captureHero): в очередь и сразу
    // на сервер. Нет связи или входа — дождётся их в localStorage. t — время
    // каждой копии (W449): накопленное без связи приходит на сервер разом, и
    // только по нему видно, что добыто оно не за минуту
    function gain(card, hero) {
        edit((s) => {
            const q = (s.more = s.more || { c: {}, h: [] }), t = (q.t = q.t || {});
            if (card && isCard(card) && !(q.c[card] >= COPIES)) {
                q.c[card] = (q.c[card] || 0) + 1;
                (t[card] = t[card] || []).push(Date.now());
            }
            if (hero && !q.h.includes(hero)) {
                q.h.push(hero);
                t[hero] = [Date.now()];
            }
        });
        soon(800); // бустер — несколько карт подряд, одной посылкой
    }
    // следующее, что ждёт отправки: посылка добытого, затем правки колод
    function nextJob() {
        let s = store();
        if (!s.sent && s.more) s = edit((x) => { x.n = (x.n || 0) + 1; x.sent = { ...x.more, n: x.n }; delete x.more; });
        const b = s.sent;
        if (b) return ["sd_gain", { p_n: b.n, p_cards: b.c, p_heroes: b.h, p_times: b.t, p_clock: Date.now() }, (r) => edit((x) => {
            if (!x.sent || x.sent.n !== b.n) return; // управилась другая вкладка
            if (r.n > b.n) { x.n = x.sent.n = r.n + 1; return; } // номер занят — послать под следующим
            delete x.sent;
            if (!acc) return;
            for (const id in b.c) acc.cards[id] = Math.min(COPIES, (acc.cards[id] || 0) + b.c[id]);
            for (const h of b.h) if (!acc.heroes.includes(h)) acc.heroes.push(h);
        })];
        const [id, d] = Object.entries(s.save || {})[0] || [];
        if (!id) return null;
        return ["sd_deck", { p_id: id, p_deck: d ? { n: d.name, h: d.hero, c: d.cards } : null }, () => edit((x) => {
            // пока шёл запрос, колоду могли поправить ещё раз
            if (x.save && JSON.stringify(x.save[id]) === JSON.stringify(d)) delete x.save[id];
        })];
    }
    let sending = null, timer = 0, fails = 0;
    const soon = (ms) => { clearTimeout(timer); timer = setTimeout(flush, ms); };
    // отправить всё, что ждёт. Связи нет — повтор позже сам. true — ушло всё
    function flush() {
        clearTimeout(timer);
        return (sending = sending || send().finally(() => { sending = null; }));
    }
    async function send() {
        try {
            for (let key, job; (key = store().key) && (job = nextJob());) {
                const r = await rpc(job[0], { p_key: key, ...job[1] });
                if (r.err === "auth") { out(key); return false; } // например, пароль сменили на другом устройстве
                if (r.err) console.warn("Сервер не принял " + job[0] + ": " + r.err);
                job[2](r);
            }
            fails = 0;
            return !!store().key;
        } catch (e) {
            soon(Math.min(300000, 10000 * 2 ** fails++));
            return false;
        }
    }
    addEventListener("online", () => soon(1000));

    // ── Колоды: { id, name, hero, cards: [id…] } ───────────────────────────
    const count = (list, id) => list.reduce((n, c) => n + (c === id ? 1 : 0), 0);
    const owned = (id) => (acc && acc.cards[id]) || 0;
    // стихия карты подходит герою (мультицветной — хватает одной, как в игре)
    const fitsHero = (hero, id) => {
        const D = globalThis.GAME_DATA, h = D.HEROES[hero], c = D.CARDS[id];
        return !!(h && c) && (c.multi ? c.multi.some((e) => h.elems.includes(e)) : h.elems.includes(c.elem));
    };
    // что не так с колодой: null — годится, иначе ключ причины (loc
    // online.why.*). mine — своя: карты и герой должны быть в аккаунте;
    // ranked — для рейтинговой игры. Иных пределов размера нет (юзер)
    function deckWhy(d, { mine = false, ranked = false } = {}) {
        if (!d || !globalThis.GAME_DATA.HEROES[d.hero] || !Array.isArray(d.cards)) return "hero";
        if (mine && !acc.heroes.includes(d.hero)) return "hero";
        if (d.cards.some((id) => !isCard(id))) return "card";
        for (const id of new Set(d.cards)) {
            if (!fitsHero(d.hero, id)) return "elem";
            const n = count(d.cards, id);
            if (n > COPIES) return "copies";
            if (mine && n > owned(id)) return "owned";
        }
        return !d.cards.length ? "empty" : ranked && d.cards.length < RANKED_MIN ? "min" : null;
    }
    const decks = () => (acc ? acc.decks : []);
    const deckGet = (id) => decks().find((d) => d.id === id) || null;
    const pick = (id) => edit((s) => { s.active = id; });
    function setDeck(id, d) { // в списке этого захода; d = 0 — убрать
        const i = acc.decks.findIndex((x) => x.id === id);
        if (i >= 0) acc.decks.splice(i, 1, ...(d ? [d] : []));
        else if (d) acc.decks.push(d);
    }
    function deckSave(id, d) {
        setDeck(id, d);
        edit((s) => {
            (s.save = s.save || {})[id] = d;
            if (!deckGet(s.active)) s.active = acc.decks.length ? acc.decks[0].id : "";
        });
        soon(1500); // правки конструктора — одной записью
    }
    function deckPut(d) {
        const h = d.id ? "" : newKey(); // номер — uuid: randomUUID без https нет
        if (h) d.id = `${h.slice(0, 8)}-${h.slice(8, 12)}-4${h.slice(13, 16)}-a${h.slice(17, 20)}-${h.slice(20, 32)}`;
        deckSave(d.id, d);
        return d;
    }
    const deckDel = (id) => deckSave(id, 0);

    // ── Журнал матча ───────────────────────────────────────────────────────
    // M — ответ sd_match. h: row(r) — запись для боя (чужая, а при входе в
    // начатый матч — все прошлые), over(o) — матч окончен, emote(e),
    // rematch({ ask, next }), state() — изменилось что-то для показа,
    // fail(код) — дальше так нельзя. Свои записи уходят push(kind, data) и
    // повторяются, пока сервер их не подтвердит; строки журнала идут в бой
    // строго по номерам, пропуск добирается запросом. z — метка этого захода:
    // своя запись с чужой меткой — матч открыт ещё в одной вкладке или
    // последняя отправка прошлого захода дошла уже после входа. Открыт на другом
    // устройстве — сервер сам отвечает "twin"
    async function loadMatch(id) { // матч целиком: ответ сервера — до 400 строк журнала
        const M = await rpc("sd_match", { p_match: id, p_ver: version() }, 4);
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
        PROTO, COPIES, RANKED_MIN, DECKS, store, edit, rpc, every, listen, version,
        login, logout, hello, gain, flush, starter, acc: () => acc, isCard, owned,
        decks, deckGet, deckPut, deckDel, pick, deckWhy, fitsHero, count,
        loadMatch, openMatch,
        rt, // состояние канала (пробы)
    };
})();
