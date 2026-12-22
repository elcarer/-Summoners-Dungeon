// ШЕСТИГЛАВЫЙ — ФИНАЛЬНЫЙ БОСС ОТКРЫТОГО МИРА (W396, юзер) → globalThis.GAME_SIX.
// Правда Таннара выслушана (quests.js) — открывается квест q10 «Победа над
// Шестиглавым», и начинаются налёты: каждые 10 дней мира (в дни драконов,
// bossDayIs в world.js) он прилетает из-за случайной точки КРАЯ КАРТЫ (за
// 5 с по экрану проносится его тень), летит к случайному целому
// городу и сжигает его. Сожжённый город остаётся пепелищем: войти в него
// нельзя. Потом босс REST дней сидит у пепелища — там его и ловят — и
// улетает за край до следующего налёта. Сгорели все города — игрок
// проиграл; побеждён — концовка игры (пока заглушка, showEnding), после
// неё можно играть дальше.
//
// Здесь: правила и состояние (G.world.six, в сейве — worldSix), горящий
// город (burnFx), пламя шести глав (breathFx), весть и окна поражения и
// концовки. Полёт, тень, бой и узлы городов — world.js; квест, стрелка и
// разговор перед боем — quests.js; итог боя — arenaFlow.js; дым и угли
// пепелищ — таблица RUIN ниже (движок живых городов GAME_CITYFX).
(function () {
    "use strict";
    const ENC = "sixHead";       // энкаунтер и герой
    const KEY = "boss:" + ENC;   // ключ отряда в G.world.wander
    const PER_RAID = 1;          // городов за один налёт
    const REST = 5;              // дней у пепелища (как дракон на точке)
    const STAY_MAX = 8;          // …но не позже 8-го дня от вылета: к новому
                                 // налёту он должен успеть скрыться
    const BURN_SEC = 8;          // сколько горит город
    const BREATH_SEC = 3.6;      // из них он поливает город пламенем
    const SCALE = 0.8;           // спрайт на карте (кадр 256 → 205 px)
    const OMEN_K = 1.35;         // его тень крупнее драконьей во столько раз

    const T = (text, size, fill, opts = {}) => new PIXI.Text({
        text, style: { fontFamily: "Kereru", fontSize: size, fill, ...opts },
    });

    // ── СОСТОЯНИЕ И ПРАВИЛА ─────────────────────────────────────────────
    // burned — «gx:gy» → день пожара; fire — город горит прямо сейчас
    // ({ key, t } — секунды пожара); total — городов на карте (для счёта в
    // окне задания, когда карта мира ещё не собрана); talked — первый
    // разговор с головами уже был; done — побеждён; ending — концовку ещё
    // не показали; lost — сгорели все города
    function fresh() {
        return { burned: {}, fire: null, total: 0, talked: false,
            done: false, ending: false, lost: false };
    }
    const stateOf = (G) => (G && G.world && G.world.six) || null;
    // налёты начались (правда Таннара выслушана); повторный вызов — мимо
    function start(G) {
        if (!G || !G.world) return false;
        if (!G.world.six) G.world.six = fresh();
        return true;
    }
    const active = (G) => {
        const s = stateOf(G);
        return !!s && !s.done && !s.lost;
    };
    const keyOf = (p) => p.gx + ":" + p.gy;
    const isCity = (p) => p.kind === "town" || p.kind === "capital";
    const citiesOf = (G) => {
        const m = G && G.world && G.world.map;
        return m && m.pois ? m.pois.filter(isCity) : [];
    };
    const cityOf = (G, key) => citiesOf(G).find((p) => keyOf(p) === key) || null;
    function burned(G, poi) {
        const s = stateOf(G);
        return !!(s && poi && s.burned[keyOf(poi)] !== undefined);
    }
    // пепелище: город сожжён и уже догорел (пока горит — ещё его спрайт)
    const ashes = (G, poi) => burned(G, poi)
        && !(stateOf(G).fire && stateOf(G).fire.key === keyOf(poi));
    const intact = (G) => citiesOf(G).filter((p) => !burned(G, p));
    function pickCity(G) {
        const all = intact(G);
        return all.length ? all[(Math.random() * all.length) | 0] : null;
    }
    // счёт для окон: карта мира собрана — по ней, иначе — последний известный
    function counts(G) {
        const s = stateOf(G) || fresh();
        const all = citiesOf(G).length;
        if (all && s.total !== all) s.total = all;
        const n = Object.keys(s.burned).length;
        return { n, total: s.total, left: Math.max(0, s.total - n) };
    }
    // город загорелся: спасти его уже нельзя. Поручения ратуш, завязанные на
    // него, чинит GAME_SIDEQ (письмо — другому адресату, поиск — долой)
    function burn(G, poi) {
        const s = stateOf(G);
        if (!s || !poi) return false;
        s.burned[keyOf(poi)] = G.days || 0;
        s.fire = { key: keyOf(poi), t: 0 };
        counts(G);
        if (globalThis.GAME_SIDEQ) globalThis.GAME_SIDEQ.repairQuests(G);
        return true;
    }
    // живой босс на карте (состояние отряда) или null
    function onMap(G) {
        const st = G && G.world && G.world.wander && G.world.wander[KEY];
        return st && st.alive ? st : null;
    }
    // побеждён: с карты уходит навсегда, квест закрыт, мир ждёт концовку
    // (её откроет вход в мир после трофея)
    function win(G) {
        const s = stateOf(G);
        if (!s) return false;
        s.done = true;
        s.ending = true;
        const st = G.world.wander && G.world.wander[KEY];
        if (st) st.alive = false;
        if (globalThis.GAME_QUESTS) globalThis.GAME_QUESTS.finishSix(G);
        return true;
    }

    // ── ОБЩИЕ ТЕКСТУРЫ (холсты, живут весь сеанс) ───────────────────────
    let TX = null;
    function textures() {
        if (TX) return TX;
        const canvas = (w, h, draw) => {
            const c = document.createElement("canvas");
            c.width = w; c.height = h;
            draw(c.getContext("2d"));
            const t = PIXI.Texture.from(c);
            t.source.scaleMode = "linear";
            return t;
        };
        const radial = (r, stops) => canvas(r * 2, r * 2, (x) => {
            const g = x.createRadialGradient(r, r, 0, r, r, r);
            for (const [at, a] of stops) g.addColorStop(at, `rgba(255,255,255,${a})`);
            x.fillStyle = g;
            x.fillRect(0, 0, r * 2, r * 2);
        });
        TX = {
            glow: radial(64, [[0, 1], [0.25, 0.55], [0.6, 0.16], [1, 0]]),
            puff: radial(32, [[0, 0.9], [0.45, 0.62], [0.8, 0.18], [1, 0]]),
            // лента вести: тёмная, к краям тает; кромки — тлеющие нити
            band: canvas(1024, 96, (x) => {
                const lin = (rgb, a) => {
                    const g = x.createLinearGradient(0, 0, 1024, 0);
                    g.addColorStop(0, `rgba(${rgb},0)`);
                    g.addColorStop(0.24, `rgba(${rgb},${a})`);
                    g.addColorStop(0.76, `rgba(${rgb},${a})`);
                    g.addColorStop(1, `rgba(${rgb},0)`);
                    return g;
                };
                x.fillStyle = lin("20,8,5", 0.86);
                x.fillRect(0, 0, 1024, 96);
                x.fillStyle = lin("255,122,42", 0.9);
                x.fillRect(0, 0, 1024, 2);
                x.fillRect(0, 94, 1024, 2);
            }),
            // затемнение низа картины поражения — под подписи
            shade: canvas(8, 256, (x) => {
                const g = x.createLinearGradient(0, 0, 0, 256);
                g.addColorStop(0, "rgba(10,4,3,0)");
                g.addColorStop(0.45, "rgba(10,4,3,0.72)");
                g.addColorStop(1, "rgba(10,4,3,0.96)");
                x.fillStyle = g;
                x.fillRect(0, 0, 8, 256);
            }),
        };
        return TX;
    }

    const clamp01 = (u) => Math.max(0, Math.min(1, u));
    const smooth = (a, b, t) => {
        const u = clamp01((t - a) / (b - a));
        return u * u * (3 - 2 * u);
    };
    // псевдослучайное 0…1 от двух чисел: эффект — функция времени, без Math.random
    const rnd = (a, b) => {
        const s = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453;
        return s - Math.floor(s);
    };
    function lerpRGB(a, b, u) {
        const ch = (sh) => ((a >> sh) & 255) + (((b >> sh) & 255) - ((a >> sh) & 255)) * u;
        return (Math.round(ch(16)) << 16) | (Math.round(ch(8)) << 8) | Math.round(ch(0));
    }

    // ── ГОРЯЩИЙ ГОРОД ───────────────────────────────────────────────────
    // верхняя кромка силуэта по столбцам арта (px текстуры) — где крыши:
    // пламя встаёт на них, а не висит в воздухе
    function skyline(tex, cols) {
        const w = Math.round(tex.width), h = Math.round(tex.height), out = [];
        try {
            const cv = document.createElement("canvas");
            cv.width = w; cv.height = h;
            const x = cv.getContext("2d", { willReadFrequently: true });
            const f = tex.frame;
            x.drawImage(tex.source.resource, f.x, f.y, f.width, f.height, 0, 0, w, h);
            const px = x.getImageData(0, 0, w, h).data;
            for (let c = 0; c < cols; c++) {
                const cx = Math.min(w - 1, Math.round((c + 0.5) * w / cols));
                let top = -1;
                for (let y = 0; y < h && top < 0; y++)
                    if (px[(y * w + cx) * 4 + 3] > 160) top = y;
                out.push(top < 0 ? null : top);
            }
        } catch (e) { // пиксели не прочитать — огонь по верхней трети
            for (let c = 0; c < cols; c++) out.push(h * 0.3);
        }
        return out;
    }

    // node — узел города мира; sp — его спрайт, ruin — текстура пепелища,
    // label — подпись (огонь — под ней). Всё — функция времени t
    // (0…BURN_SEC): герой мог вернуться в мир, когда город уже горит.
    // Город занимается с крыш, темнеет, под стеной огня проступает
    // пепелище, огонь спадает — и мир ставит узел пепелища
    const COLS = 16, SMOKE_N = 26, SPARK_N = 40;
    function burnFx(node, { sp, ruin, label, seed = 1 }) {
        const X = textures(), FX = globalThis.GAME_FX;
        const k = sp.scale.x, W = sp.texture.width * k, H = sp.texture.height * k;
        const sky = skyline(sp.texture, COLS);
        // живые детали города (огни, флаги, дым, частицы) гаснут в пожаре
        const living = node.children.filter((q) => /^city(Fx-|Flag)/.test(String(q.label || "")));
        const rs = new PIXI.Sprite(ruin);
        rs.anchor.set(0.5, 1);
        rs.scale.set(288 / ruin.width);
        rs.alpha = 0;
        rs.eventMode = "none";
        node.addChildAt(rs, node.getChildIndex(sp) + 1);
        const layer = (name) => {
            const l = new PIXI.Container();
            l.eventMode = "none";
            l.label = "burn-" + name;
            node.addChildAt(l, label && label.parent === node
                ? node.getChildIndex(label) : node.children.length);
            return l;
        };
        const Lglow = layer("glow"), Lback = layer("back"), Lsmoke = layer("smoke"),
            Lfront = layer("front"), Lsparks = layer("sparks");
        const add = (l, tex, tint, blend) => {
            const s = new PIXI.Sprite(tex);
            s.anchor.set(0.5);
            s.tint = tint;
            if (blend) s.blendMode = blend;
            l.addChild(s);
            return s;
        };
        // зарево: широкое над городом и плотное у земли
        const halo = add(Lglow, X.glow, 0xff6a1e, "add");
        halo.position.set(0, -H * 0.46);
        halo.scale.set(W * 1.7 / 128, H * 1.75 / 128);
        const heat = add(Lglow, X.glow, 0xffa040, "add");
        heat.position.set(0, -H * 0.2);
        heat.scale.set(W * 1.15 / 128, H * 0.8 / 128);
        // языки пламени: задний ряд — по крышам, передний — по стенам и у
        // земли. Каждый — в своём держателе: растёт и опадает от основания
        const flames = [];
        const flame = (l, x, y, size, i) => {
            const c = new PIXI.Container();
            c.position.set(x, y);
            c.scale.set(0);
            l.addChild(c);
            const hnd = FX && FX.available ? FX.spawn(c, "fire/beacon", {
                x: 0, y: 0, seed: seed + i * 13, size: 76 * size,
                opts: { height: 38 + 8 * rnd(i, 3), width: 2.8 + 0.9 * rnd(i, 4),
                    glowR: 26, glow: 0.45, wind: 9 },
                pauseNode: node, // вне экрана пламя стоит
            }) : null;
            if (hnd) hnd.sprite.label = "burnFire";
            flames.push({ c, on: 0.25 + 2.3 * rnd(i, 1), off: BURN_SEC - 2.4 + 1.1 * rnd(i, 2) });
        };
        for (let c = 0; c < COLS; c++) {
            if (sky[c] === null) continue;
            const x = -W / 2 + (c + 0.5) * W / COLS, top = -H + sky[c] * k;
            flame(Lback, x + (rnd(c, 7) - 0.5) * 8, Math.min(-14, top + 16 + 10 * rnd(c, 8)),
                1.15 + 0.6 * rnd(c, 9), c);
        }
        for (let i = 0; i < 11; i++) {
            const u = (i + 0.5) / 11;
            const col = Math.min(COLS - 1, Math.floor(u * COLS));
            if (sky[col] === null) continue;
            const deep = -H + sky[col] * k; // выше крыши передний огонь не встаёт
            flame(Lfront, -W / 2 + u * W + (rnd(i, 5) - 0.5) * 14,
                Math.max(deep + 30, -10 - H * 0.42 * rnd(i, 6)), 1.35 + 0.75 * rnd(i, 10), 40 + i);
        }
        const smoke = [], sparks = [];
        for (let i = 0; i < SMOKE_N; i++) smoke.push(add(Lsmoke, X.puff, 0x2a211d));
        for (let i = 0; i < SPARK_N; i++) sparks.push(add(Lsparks, X.puff, 0xffb347, "add"));
        const roofAt = (u) => {
            const s = sky[Math.min(COLS - 1, Math.floor(u * COLS))];
            return s === null ? -H * 0.5 : -H + s * k;
        };
        function step(t) {
            if (node.destroyed || !node.visible) return;
            // сила пожара: разгорается за две секунды, спадает к концу
            const fire = smooth(0.2, 2.4, t) * (1 - smooth(BURN_SEC - 2.4, BURN_SEC - 0.3, t));
            const flick = 0.86 + 0.09 * Math.sin(t * 17) + 0.05 * Math.sin(t * 29.3);
            sp.tint = lerpRGB(0xffffff, 0x4a3029, smooth(0.5, 3.2, t));
            for (const q of living) q.alpha = 1 - smooth(0.5, 2, t);
            rs.alpha = smooth(3.4, 4.7, t);
            sp.alpha = 1 - smooth(4.3, 5.6, t);
            // свежее пепелище ещё раскалено — остывает к концу
            rs.tint = lerpRGB(0xd98a5c, 0xffffff, smooth(4.6, BURN_SEC, t));
            halo.alpha = 0.6 * fire * flick;
            heat.alpha = 0.75 * fire * (1.7 - flick);
            for (const f of flames)
                f.c.scale.set(smooth(f.on, f.on + 0.8, t) * (1 - smooth(f.off, f.off + 1.1, t)));
            for (let i = 0; i < smoke.length; i++) {
                const s = smoke[i], life = 2.4 + 1.1 * rnd(i, 21);
                const v = t / life + rnd(i, 22), u = v - Math.floor(v);
                const n = Math.floor(v), born = t - u * life; // свой клуб в каждом цикле
                s.visible = born > 0.7;
                if (!s.visible) continue;
                const ux = rnd(i, 23 + n), r = 15 + 34 * u;
                s.position.set(-W / 2 + W * (0.08 + 0.84 * ux) + 26 * u + 7 * Math.sin(t * 1.4 + i),
                    roofAt(ux) + 18 - 96 * u);
                s.scale.set(r * 2 / 64);
                s.tint = lerpRGB(0x1d1613, 0x6a5f58, u);
                s.alpha = 0.62 * Math.sin(Math.PI * Math.min(1, u * 1.12 + 0.06))
                    * (0.35 + 0.65 * Math.max(fire, 1 - smooth(BURN_SEC - 1, BURN_SEC, t)));
            }
            for (let i = 0; i < sparks.length; i++) {
                const s = sparks[i], life = 1 + 0.9 * rnd(i, 31);
                const v = t / life + rnd(i, 32), u = v - Math.floor(v), n = Math.floor(v);
                s.visible = t - u * life > 0.4;
                if (!s.visible) continue;
                s.position.set(-W / 2 + W * rnd(i, 33 + n) + 16 * u * (1 + rnd(i, 34)) + 6 * Math.sin(t * 5 + i),
                    -H * 0.7 * rnd(i, 35 + n) - 120 * u);
                s.scale.set((3.4 - 1.8 * u) / 64 * 2);
                s.tint = lerpRGB(0xffe08a, 0xff4a1a, u);
                s.alpha = (1 - u) * fire;
            }
        }
        return { step, node, flames: flames.length };
    }

    // ── ПЕПЕЛИЩА ────────────────────────────────────────────────────────
    // Сожжённый город живёт тем же движком, что целые (GAME_CITYFX, виды и
    // поля — шапка worldCityFx.js): дымят прогоревшие крыши, тлеют угли,
    // кое-где ещё горит, над руинами кружит вороньё. Точки — пиксели
    // спрайта images/sities/<стихия>/{0,1}_burnt.png
    // серый, а не чёрный: виден и на снегу Времени, и на тёмной земле Тлена
    const sm = (x, y, k = 1) => ({ fx: "smoke", x, y, n: 9, c: 0x8a8078, a: 0.62,
        r0: 4 * k, r1: 15 * k, life: 5.8, rise: 13, wind: 7 });
    const coal = (x, y, r = 11) => ({ fx: "glow", x, y, r, c: 0xff6426, mode: "fire", a: 0.5 });
    const lick = (x, y, h = 8, w = 1.2) => ({ fx: "fire", x, y, h, w, lr: 17, la: 0.4, emb: 3 });
    const crows = (x, y, rx, n = 3) => ({ fx: "birds", x, y, rx, ry: 14, n, c: 0x121214, per: 13 });
    const RUIN = {
        strength: {
            cap: [sm(148, 122), sm(60, 100), sm(240, 92), lick(215, 76, 9), coal(148, 128, 14),
                coal(121, 107, 8), coal(191, 108, 8), crows(150, 40, 90)],
            town: [sm(72, 38), sm(232, 48), sm(112, 116), lick(178, 70), coal(149, 108, 13),
                coal(79, 98, 9), crows(150, 34, 80, 2)],
        },
        growth: {
            cap: [sm(85, 62, 1.15), sm(152, 56, 1.15), sm(226, 68), lick(83, 88, 10), lick(226, 88, 9),
                coal(115, 105, 13), coal(62, 166, 13), coal(110, 192, 12), coal(196, 108, 11)],
            town: [sm(76, 42), sm(172, 50), sm(212, 62), lick(118, 36), coal(89, 116, 11),
                coal(146, 126, 13), crows(146, 22, 84, 2)],
        },
        wisdom: {
            cap: [sm(143, 36, 1.15), sm(95, 104), sm(226, 74), lick(178, 88), coal(144, 124, 15),
                coal(240, 98, 8), crows(144, 30, 96)],
            town: [sm(75, 42), sm(225, 44), sm(183, 66), lick(58, 76, 7), coal(147, 108, 12),
                coal(80, 98, 9), crows(146, 30, 82, 2)],
        },
        time: {
            cap: [sm(150, 66, 1.15), sm(55, 90), sm(232, 86), sm(202, 54, 0.8), lick(236, 132),
                coal(145, 122, 13), crows(150, 34, 92)],
            town: [sm(85, 52), sm(180, 44), sm(236, 86), lick(112, 128), coal(147, 118, 12),
                coal(143, 68, 9), crows(146, 26, 80, 2)],
        },
        honor: {
            cap: [sm(140, 32, 1.2), sm(60, 96), sm(222, 96), lick(98, 124), coal(150, 56, 10),
                crows(142, 28, 88)],
            town: [sm(114, 60), sm(172, 56), sm(146, 92), lick(172, 66), coal(114, 70, 11),
                crows(146, 26, 76, 2)],
        },
        decay: {
            cap: [sm(100, 40), sm(157, 76, 1.15), sm(222, 54), lick(52, 78, 7), coal(157, 82, 13),
                crows(150, 34, 96)],
            town: [sm(65, 34), sm(225, 46), sm(180, 74), lick(105, 120, 7), coal(145, 58, 12),
                coal(147, 110, 9), crows(146, 28, 80, 2)],
        },
    };
    for (const e of Object.keys(RUIN)) {
        const art = globalThis.GAME_CITYFX.ART[e];
        art.capBurnt = RUIN[e].cap;
        art.townBurnt = RUIN[e].town;
    }

    // ── ПЛАМЯ ШЕСТИ ГОЛОВ ───────────────────────────────────────────────
    // Из каждой пасти бьёт струя цвета своей стихии — веером, каждая в свою
    // полосу города (сверху вниз, порядок MOUTHS); у цели струя рыжеет.
    // mouths — точки пастей в координатах parent, aim — центр и полуразмеры
    // цели { x, y, rx, ry }
    // Головы арта: рыжая — Сила, рогатая зелёная — Рост, ледяная — Мудрость,
    // фиолетовая — Тлен, серебряная — Честь, звёздная — Время
    const HEAD_COL = { strength: 0xff5a24, growth: 0x8fe04a, wisdom: 0x6fd4ff,
        decay: 0xb56bff, honor: 0xfff3d0, time: 0x7a6bff };
    // кадр с раскрытыми пастями (рядов «вправо»/«влево») и сами пасти в
    // пикселях кадра 256; ряд «влево» нарисован зеркально
    const BREATH_FRAME = 3;
    // bow — выгиб струи задних голов: обходит головы, что перед ними
    const MOUTHS = { right: [
        { elem: "honor", x: 174, y: 103, bow: -24 }, { elem: "growth", x: 215, y: 105, bow: 0 },
        { elem: "decay", x: 198, y: 138, bow: -15 }, { elem: "wisdom", x: 245, y: 139, bow: 0 },
        { elem: "strength", x: 206, y: 175, bow: 18 }, { elem: "time", x: 242, y: 176, bow: 0 }] };
    MOUTHS.left = MOUTHS.right.map((m) => ({ ...m, x: 256 - m.x }));
    const PER_HEAD = 24;
    function breathFx(parent, { mouths, aim }) {
        const X = textures(), c = new PIXI.Container();
        c.eventMode = "none";
        c.label = "sixBreath";
        c.zIndex = 1e6; // над ним самим: узлы слоя сортируются по его y
        parent.addChild(c);
        // тело струи — обычным наложением (add шести цветов сливался в белый
        // ком), светится только тонкая сердцевина
        const dots = [];
        for (const core of [false, true]) {
            mouths.forEach((m, h) => {
                for (let i = 0; i < PER_HEAD; i++) {
                    const s = new PIXI.Sprite(X.puff);
                    s.anchor.set(0.5);
                    if (core) s.blendMode = "add";
                    c.addChild(s);
                    dots.push({ s, m, i, h, core, lane: h / (mouths.length - 1) * 2 - 1 });
                }
            });
        }
        function step(t) {
            if (c.destroyed) return;
            const on = smooth(0.1, 0.5, t) * (1 - smooth(BREATH_SEC - 0.5, BREATH_SEC, t));
            c.visible = on > 0.01;
            if (!c.visible) return;
            for (const d of dots) {
                const id = d.h * 40 + d.i;
                const v = t * 1.7 + d.i / PER_HEAD + d.h * 0.13, u = v - Math.floor(v);
                const n = Math.floor(v) % 97;
                const ex = aim.x + (rnd(id, n) - 0.5) * aim.rx;
                const ey = aim.y + (d.lane + (rnd(id, n + 50) - 0.5) * 0.4) * aim.ry;
                const w = d.m.bow * Math.sin(Math.PI * u)
                    + 4 * Math.sin(u * 7 - t * 9 + d.h) * u; // струя вьётся
                d.s.position.set(d.m.x + (ex - d.m.x) * u, d.m.y + (ey - d.m.y) * u + w);
                // частица вытянута вдоль струи: иначе струя — цепочка бусин
                d.s.rotation = Math.atan2(ey - d.m.y
                    + d.m.bow * Math.PI * Math.cos(Math.PI * u), ex - d.m.x);
                const col = HEAD_COL[d.m.elem], end = 1 - smooth(0.7, 1, u);
                if (d.core) {
                    d.s.scale.set((10 + 16 * u) * 2 / 64, (2.2 + 4 * u) * 2 / 64);
                    d.s.tint = lerpRGB(col, 0xffffff, 0.25);
                    d.s.alpha = on * 0.34 * end;
                } else {
                    d.s.scale.set((12 + 20 * u) * 2 / 64, (4.5 + 11 * u) * 2 / 64);
                    d.s.tint = lerpRGB(col, 0xff7a24, 0.55 * smooth(0.6, 1, u));
                    d.s.alpha = on * 0.62 * Math.min(1, u / 0.06) * end;
                }
            }
        }
        return { step, destroy() { if (!c.destroyed) c.destroy({ children: true }); } };
    }

    // ── ВЕСТЬ О ПОЖАРЕ (W396, юзер: «уведомляет всплывающая надпись») ───
    // Лента поверх HUD мира: появляется, держится 5 с и гаснет. host —
    // узел HUD: уходит вместе со сценой; low — внизу экрана, а не вверху
    const BAN_SEC = 5.4;
    let ban = null;
    function banner(ctx, host, title, sub, low) {
        if (ban && !ban.c.destroyed) ban.c.destroy({ children: true });
        const c = new PIXI.Container();
        c.eventMode = "none";
        c.label = "sixBanner";
        const band = new PIXI.Sprite(textures().band);
        band.anchor.set(0.5);
        band.width = 1280;
        band.height = 132;
        const head = T(title, 44, 0xffb45e, { stroke: { color: 0x2a0d05, width: 8 } });
        head.anchor.set(0.5);
        head.position.set(0, -20);
        globalThis.GAME_UI.fit(head, 1000, 24);
        const small = T(sub, 26, 0xf3e6c2, { stroke: { color: 0x2a0d05, width: 6 } });
        small.anchor.set(0.5);
        small.position.set(0, 32);
        c.addChild(band, head, small);
        c.position.set(960, low ? 880 : 264);
        c.alpha = 0;
        host.addChild(c);
        const me = ban = { c, title, sub, low: !!low, t: 0 };
        const tick = () => {
            if (c.destroyed) {
                ctx.app.ticker.remove(tick);
                if (ban === me) ban = null;
                return;
            }
            me.t += Math.min(ctx.app.ticker.deltaMS, 100) / 1000;
            if (me.t >= BAN_SEC) { c.destroy({ children: true }); return; }
            c.alpha = Math.min(1, me.t / 0.3, (BAN_SEC - me.t) / 0.7);
            c.scale.set(1 + 0.06 * (1 - smooth(0, 0.35, me.t)));
        };
        ctx.app.ticker.add(tick);
        return c;
    }
    // low — город горит на глазах у игрока в верхней половине экрана: лента
    // вверху закрыла бы пожар
    function tellBurn(ctx, host, poi, low) {
        const n = counts(ctx.G);
        banner(ctx, host,
            GAME_LOC.t(poi.kind === "capital" ? "six.burnCap" : "six.burnTown", { name: poi.name }),
            GAME_LOC.t("six.left", { left: n.left, total: n.total }), low);
    }

    // ── ОКНА: ПОРАЖЕНИЕ И КОНЦОВКА ──────────────────────────────────────
    // Модальные (ctx.questModal — герой и мир стоят), одна кнопка; Escape
    // нажимает её же (close). art — картина во весь экран
    let win_ = null;
    function openWin(ctx, { kind, art, title, text, note, btn, onClose }) {
        if (win_) return false;
        const node = new PIXI.Container();
        node.eventMode = "static";
        const dim = new PIXI.Graphics();
        dim.rect(-3000, -2000, 7920, 5080); // с запасом за 1920×1080
        dim.fill({ color: 0x000000, alpha: art ? 1 : 0.72 });
        node.addChild(dim);
        let y = 400;
        if (art) {
            const pic = new PIXI.Sprite(ctx.uiTex(art));
            pic.anchor.set(0.5);
            pic.scale.set(1920 / pic.texture.width);
            pic.position.set(960, 540);
            node.addChild(pic);
            const sh = new PIXI.Sprite(textures().shade);
            sh.position.set(0, 560);
            sh.width = 1920;
            sh.height = 520;
            node.addChild(sh);
            y = 744;
        } else {
            const g = new PIXI.Graphics();
            g.roundRect(960 - 450, 330, 900, 420, 18);
            g.fill({ color: 0x171310, alpha: 0.96 });
            g.stroke({ width: 4, color: 0x6b5c40 });
            node.addChild(g);
        }
        const line = (s, size, fill, stroke) => {
            const t = T(s, size, fill, { align: "center", wordWrap: true,
                wordWrapWidth: art ? 1200 : 780,
                ...(stroke ? { stroke: { color: 0x241005, width: stroke } } : {}) });
            t.anchor.set(0.5, 0);
            t.position.set(960, y);
            t.eventMode = "none";
            node.addChild(t);
            y += t.height + 18;
            return t;
        };
        line(title, art ? 68 : 48, art ? 0xffa05a : 0xf0c96a, 10);
        line(text, 28, 0xf3e6c2, art ? 6 : 0);
        if (note) line(note, 20, 0x8c7f60);
        const b = globalThis.GAME_UI.button(ctx, { tex: "button_menu.png", label: btn,
            x: 960, y: art ? 990 : 690, scale: 1, onTap: () => close() });
        node.addChild(b);
        ctx.ui.addChild(node);
        ctx.questModal = (ctx.questModal || 0) + 1;
        win_ = { kind, ctx, node, title, text, note: note || null, btn, onClose };
        return true;
    }
    // кнопка окна (она же — Escape); quiet — сцена уходит, действия не надо
    function close(quiet) {
        if (!win_) return false;
        const w = win_;
        win_ = null;
        w.ctx.questModal = Math.max(0, (w.ctx.questModal || 1) - 1);
        if (!w.node.destroyed) w.node.destroy({ children: true });
        if (!quiet && w.onClose) w.onClose();
        return true;
    }
    // все города сожжены — игрок проиграл
    function showLoss(ctx, onClose) {
        return openWin(ctx, { kind: "loss", art: "six_lose.jpg",
            title: GAME_LOC.t("six.loss.title"), text: GAME_LOC.t("six.loss.text"),
            btn: GAME_LOC.t("arena.toMenu"), onClose });
    }
    // КОНЦОВКА ИГРЫ — ЗАГЛУШКА: настоящую юзер сделает отдельной волной.
    // Договор простой: показать финал и позвать onDone — дальше свободная
    // игра (мир снимет флаг six.ending)
    function showEnding(ctx, onDone) {
        const n = counts(ctx.G);
        return openWin(ctx, { kind: "ending",
            title: GAME_LOC.t("six.win.title"),
            text: GAME_LOC.t("six.win.text", { left: n.left, total: n.total }),
            note: GAME_LOC.t("six.win.stub"),
            btn: GAME_LOC.t("six.win.go"), onClose: onDone });
    }

    globalThis.GAME_SIX = {
        ENC, KEY, PER_RAID, REST, STAY_MAX, BURN_SEC, BREATH_SEC, SCALE, OMEN_K,
        BREATH_FRAME, MOUTHS,
        start, stateOf, active, keyOf, citiesOf, cityOf, burned, ashes, intact, pickCity,
        counts, burn, onMap, win,
        burnFx, breathFx, tellBurn, showLoss, showEnding, close,
        // пробы: что сейчас на экране
        bannerInfo: () => (ban && !ban.c.destroyed ? { title: ban.title, sub: ban.sub, low: ban.low } : null),
        winInfo: () => (win_ ? { kind: win_.kind, title: win_.title, text: win_.text,
            note: win_.note, btn: win_.btn } : null),
    };
})();
