// КОНЦОВКА ИГРЫ «ШЕСТЬ ДРАКОНЯТ» (W397, канон юзера) → globalThis.GAME_ENDING.
// Показывается после победы над Шестиглавым (world.js, maybeSixWindow). Тот же
// стол и та же книга, что в заставке: легенду писал Таннар, дописывает герой —
// рука по его стихии (HANDS). Перо зачёркивает слово «исчезли», дальше на
// страницах проступают рисунки и строки, как в заставке; рисунки карандашные,
// цветным становится только последний. Новые строки читает голос (VOICE), под
// ним — перо и тихая музыка. В конце рука закрывает книгу — на обложке
// название, под ней кнопка «Играть дальше».
//
// Устройство. Стол — картинка open.jpg; координаты сцены — «точки стола»
// DW×DH (файл вдвое крупнее, CAM.*.s = 2 — пиксель в пиксель). Страница
// рисуется плоской в свою RenderTexture — в «страничных единицах» заставки
// (рамка 352 в ширину, кегль 30, шаг строк 39) — и ложится на книгу сеткой по
// перспективе (QUAD), умножением: сквозь чернила видна бумага. Поэтому белое на
// странице = чистая бумага: рисунок проступает из-под тающих белых пятен.
// Показ — сопрограммы (function*), шаг получает секунды. Клик или клавиша
// доматывает разворот, Escape — сразу к закрытию книги. Картинки грузятся
// только на время концовки.
(function () {
    "use strict";
    const DIR = "./images/ending/";
    const DW = 1376, DH = 768;

    // ── ГЕОМЕТРИЯ ───────────────────────────────────────────────────────
    // камера: точка стола в центре экрана и масштаб; start — ровно последний
    // кадр заставки
    const CAM = {
        start: { x: 684.9, y: 359.7, s: 1.524 },
        book: { x: 687, y: 458, s: 1.96 },
        end: { x: 876, y: 480, s: 1.92 },
    };
    // углы рамки рисунка 352×242 на странице (ЛВ, ПВ, ПН, ЛН), точки стола —
    // сняты с последнего кадра заставки
    const FW = 352, FH = 242;
    const QUAD = {
        l: [[416.3, 263.9], [658.8, 269.8], [655.4, 401.3], [385.4, 395.1]],
        r: [[712.9, 270.1], [952.5, 267.3], [981, 398.3], [714.9, 402.9]],
    };
    // плоская страница с полями, страничные единицы (0,0 — угол рамки)
    const PX = -46, PY = -46, PW = 452, PH = 604;
    const NEW_H = 270;           // рамка рисунков концовки (в ней 4:3)
    const LAST_H = 410;          // последний рисунок — один на всю страницу
    const TEXT = { size: 30, lh: 39, top: 40 };  // строки заставки
    const NOTE = { size: 23, lh: 27, top: 36 };  // приписка книги под ними
    const DROP = 75;             // отступ двух строк у буквицы
    const OLD_INK = "#2e1a08", NEW_INK = "#1b2036"; // чернила Таннара и героя

    // стоящее перо (quill.png — те же пиксели стола) и чернильница: где кончик
    // пера в горле и насколько круче, чем в руке, оно там стоит
    const QUILL = { x: 1155, y: 56, k: 0.5 };
    const INK = [1179, 331], LEAN = -0.27;
    const FLAME = { x: 255.8, y: 103, box: { x: 234, y: 64, w: 44, h: 54 } };
    // руки героев по стихии, пиксели файла (HAND_K — точек стола на пиксель):
    // a — с пером: его кончик; b — раскрытая: просвет между большим и
    // указательным пальцами, им рука берёт перо и край обложки. GRIP — где
    // пальцы держат перо, от его кончика (перо стоит в чернильнице)
    const HAND_K = 0.5, GRIP = [48, -91];
    const HANDS = {
        strength: { a: [1, 650], b: [75, 117] },
        growth: { a: [1, 650], b: [61, 112] },
        wisdom: { a: [1, 650], b: [62, 112] },
        decay: { a: [1, 651], b: [60, 114] },
        honor: { a: [1, 650], b: [65, 119] },
        time: { a: [1, 651], b: [67, 120] },
    };
    // яйца на последнем рисунке, по колесу стихий: центр и радиус — доли
    // ширины/высоты картинки (r — от ширины)
    const EGGS = [
        { x: 0.499, y: 0.193, r: 0.19, color: 0xff6a2a },
        { x: 0.815, y: 0.316, r: 0.19, color: 0x8fd24a },
        { x: 0.817, y: 0.611, r: 0.19, color: 0xffd76a },
        { x: 0.507, y: 0.780, r: 0.19, color: 0x6fc8ff },
        { x: 0.183, y: 0.611, r: 0.19, color: 0xb48cff },
        { x: 0.185, y: 0.313, r: 0.19, color: 0x7dffa0 },
    ];

    // ── вспомогательное ─────────────────────────────────────────────────
    const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
    const ease = (t) => t * t * (3 - 2 * t);
    const smooth = (a, b, x) => ease(clamp01((x - a) / (b - a)));
    const lerp = (a, b, t) => a + (b - a) * t;
    const mix = (c1, c2, t) => {
        const f = (sh) => Math.round(lerp((c1 >> sh) & 255, (c2 >> sh) & 255, t)) << sh;
        return f(16) | f(8) | f(0);
    };
    // свой ряд случайных чисел: показ одинаков при каждом просмотре
    function series(seed) {
        let s = seed >>> 0;
        return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
    }
    // перспектива: прямоугольник w×h → четырёхугольник q
    function homography(w, h, q) {
        const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = q;
        const ax = x1 - x2, bx = x3 - x2, sx = x0 - x1 + x2 - x3;
        const ay = y1 - y2, by = y3 - y2, sy = y0 - y1 + y2 - y3;
        const den = ax * by - bx * ay;
        const g = (sx * by - bx * sy) / den, k = (ax * sy - sx * ay) / den;
        const a = x1 - x0 + g * x1, b = x3 - x0 + k * x3;
        const d = y1 - y0 + g * y1, e = y3 - y0 + k * y3;
        return (x, y) => {
            const u = x / w, v = y / h, z = g * u + k * v + 1;
            return [(a * u + b * v + x0) / z, (d * u + e * v + y0) / z];
        };
    }

    // ── сопрограммы ─────────────────────────────────────────────────────
    function* wait(sec) { for (let t = 0; t < sec;) t += yield; }
    function* tween(sec, fn, ez = ease) {
        for (let t = 0; t < sec;) { t += yield; fn(ez(clamp01(t / sec))); }
    }
    function* all(...list) {
        let live = list.filter((g) => !g.next().done);
        while (live.length) {
            const dt = yield;
            live = live.filter((g) => !g.next(dt).done);
        }
    }
    function* later(sec, gen) { yield* wait(sec); yield* gen; }
    // пауза на чтение: клик её обрывает, домотка здесь останавливается
    function* hold(sec) {
        S.skip = false;
        S.holding = true;
        for (let t = 0; t < sec && !S.skip;) t += yield;
        S.skip = false;
        S.holding = false;
    }
    const spawn = (gen) => { if (!gen.next().done) S.jobs.push(gen); };

    let S = null; // идущий показ

    // ── КАРТИНКИ ────────────────────────────────────────────────────────
    const DRAW = ["old_l", "old_r", "1_l", "1_r", "2_l", "2_r", "3_l", "3_r", "4_l", "4_r",
        "5_l", "5_r", "6_pencil", "6_color"];
    const filesOf = (elem) => ["open.jpg", "closed.jpg", "quill.png", `hand_${elem}_a.png`, `hand_${elem}_b.png`,
        ...DRAW.map((n) => n + ".jpg")].map((f) => DIR + f);
    async function loadAll(elem) {
        const out = {};
        await Promise.all(filesOf(elem).map(async (src) => {
            const tex = await PIXI.Assets.load({ src,
                data: { autoGenerateMipmaps: true, scaleMode: "linear" } });
            out[src.slice(DIR.length).replace(/\.\w+$/, "")] = tex;
        }));
        return out;
    }

    // холст → текстура (свои холсты уходят вместе с показом)
    function canvasTex(w, h, paint) {
        const cv = document.createElement("canvas");
        cv.width = Math.max(1, Math.ceil(w));
        cv.height = Math.max(1, Math.ceil(h));
        paint(cv.getContext("2d"), cv);
        const tex = new PIXI.Texture({ source: new PIXI.CanvasSource({ resource: cv, scaleMode: "linear" }) });
        S.own.push(tex);
        return tex;
    }
    function radial(size, stops) {
        return canvasTex(size, size, (c) => {
            const g = c.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
            for (const [p, col] of stops) g.addColorStop(p, col);
            c.fillStyle = g;
            c.fillRect(0, 0, size, size);
        });
    }

    // ── СТРАНИЦЫ ────────────────────────────────────────────────────────
    function setVerts(mesh, pts) {
        const buf = mesh.geometry.getAttribute("aPosition").buffer;
        pts.forEach((q, i) => { buf.data[i * 2] = q[0]; buf.data[i * 2 + 1] = q[1]; });
        buf.update();
    }
    function makePage(side) {
        const map = homography(FW, FH, QUAD[side]);
        const rt = PIXI.RenderTexture.create({ width: PW, height: PH, resolution: S.res });
        S.own.push(rt);
        const NX = 10, NY = 14;
        const mesh = new PIXI.Mesh({ texture: rt, geometry: new PIXI.PlaneGeometry({
            width: PW, height: PH, verticesX: NX, verticesY: NY }) });
        mesh.blendMode = "multiply";
        mesh.eventMode = "none";
        const rest = [];
        for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++)
            rest.push(map(PX + PW * i / (NX - 1), PY + PH * j / (NY - 1)));
        setVerts(mesh, rest);
        // плоская страница в дерево сцены не входит: рисуется только в rt.
        // Слои: рисунок → белые пятна → рамка и строки
        const flat = new PIXI.Container(), body = new PIXI.Container();
        body.position.set(-PX, -PY);
        flat.addChild(body);
        const low = new PIXI.Container(), spots = new PIXI.Container(), top = new PIXI.Container();
        body.addChild(low, spots, top);
        return { side, map, rt, flat, mesh, rest, low, spots, top,
            draw: null, frame: null, frameH: 0, blocks: [], dirty: true };
    }
    function redraw(p) {
        p.dirty = false;
        S.ctx.app.renderer.render({ container: p.flat, target: p.rt, clear: true,
            clearColor: [0, 0, 0, 0] });
    }
    // спрайт появляется или уходит за sec (в общем списке, шаг — tick)
    function fade(p, sp, to, sec = 0.2, delay = 0, kill = false) {
        S.fades.push({ p, sp, from: sp.alpha, to, sec, t: -delay, kill });
    }

    // рамка рисунка — перерисована с заставки: двойная линия с выемками на
    // углах, ромбы с завитками, листки по углам
    function frameTex(h) {
        const k = S.res, M = 24, A = Math.PI;
        return canvasTex((FW + M * 2) * k, (h + M * 2) * k, (c) => {
            c.scale(k, k);
            c.translate(M, M);
            c.strokeStyle = c.fillStyle = "#3d2610";
            const mid = FW / 2;
            // d — отступ линии, r — радиус выемки, g — разрыв у ромба
            const line = (d, r, g, lw) => {
                const f = Math.asin(d / r), n = Math.sqrt(r * r - d * d);
                c.lineWidth = lw;
                c.beginPath();
                c.moveTo(mid + g, d);
                c.lineTo(FW - n, d);
                c.arc(FW, 0, r, A - f, A / 2 + f, true);
                c.lineTo(FW - d, h - n);
                c.arc(FW, h, r, -A / 2 - f, -A + f, true);
                c.lineTo(mid + g, h - d);
                c.moveTo(mid - g, h - d);
                c.lineTo(n, h - d);
                c.arc(0, h, r, -f, -A / 2 + f, true);
                c.lineTo(d, n);
                c.arc(0, 0, r, A / 2 - f, f, true);
                c.lineTo(mid - g, d);
                c.stroke();
            };
            line(0, 18, 6.5, 1.7);
            line(6, 24.7, 10, 0.8);
            for (const [y, s] of [[0, 1], [h, -1]]) {
                c.save();
                c.translate(mid, y);
                c.scale(1, s);
                c.lineWidth = 1.1;
                c.beginPath();
                c.moveTo(-6.5, 0); c.lineTo(0, -8); c.lineTo(6.5, 0); c.lineTo(0, 8);
                c.closePath();
                c.stroke();
                c.beginPath(); c.arc(0, 0, 1.5, 0, A * 2); c.fill();
                c.lineWidth = 0.9;
                for (const m of [-1, 1]) {
                    c.beginPath();
                    c.moveTo(m * 8.5, -1);
                    c.bezierCurveTo(m * 8, -10, m * 14, -16.5, m * 20, -16.3);
                    c.bezierCurveTo(m * 26, -16, m * 29.5, -11, m * 28, -6);
                    c.bezierCurveTo(m * 26.5, -1.5, m * 20, -0.5, m * 17, -3);
                    c.bezierCurveTo(m * 14.5, -5.5, m * 16, -9, m * 18.5, -9);
                    c.stroke();
                }
                c.restore();
            }
            for (const [x, y, sx, sy] of [[0, 0, 1, 1], [FW, 0, -1, 1], [FW, h, -1, -1], [0, h, 1, -1]]) {
                c.save();
                c.translate(x, y);
                c.scale(sx, sy);
                c.lineWidth = 0.9;
                c.beginPath(); c.arc(0, 0, 9.5, 0.25, A / 2 - 0.25); c.stroke();
                c.beginPath(); c.arc(0.3, 0.3, 1.8, 0, A * 2); c.fill();
                c.beginPath();
                c.moveTo(-3.6, -3.2);
                c.quadraticCurveTo(-9.6, -2.6, -10.4, -8.8);
                c.quadraticCurveTo(-4.2, -9.2, -3.6, -3.2);
                c.stroke();
                c.restore();
            }
            for (const x of [-5, FW + 5]) { c.beginPath(); c.arc(x, h / 2, 1.5, 0, A * 2); c.fill(); }
        });
    }
    function setFrame(p, h, shown) {
        if (p.frame) fade(p, p.frame, 0, 0.5, 0, true);
        const sp = new PIXI.Sprite(S.frames[h] || (S.frames[h] = frameTex(h)));
        sp.scale.set(1 / S.res);
        sp.position.set(-24, -24);
        sp.alpha = shown ? 1 : 0;
        p.top.addChildAt(sp, 0);
        p.frame = sp;
        p.frameH = h;
        p.dirty = true;
        if (!shown) fade(p, sp, 1, 0.6, 0.15);
    }

    // рисунок в рамке. На странице белое = бумага, поэтому он проступает из-под
    // белых пятен: они тают (show) или набегают, когда рисунок уходит
    function putDrawing(p, name, h, pad) {
        const tex = S.tex[name], sp = new PIXI.Sprite(tex);
        sp.anchor.set(0.5);
        sp.scale.set(Math.min((FW - pad * 2) / tex.width, (h - pad * 2) / tex.height));
        sp.position.set(FW / 2, h / 2);
        p.low.addChild(sp);
        p.dirty = true;
        return sp;
    }
    function* spotsRun(p, sp, sec, show) {
        const STEP = 28, R = 44, w = sp.width, h = sp.height, rnd = series(7 + Math.round(w * h));
        const nx = Math.ceil(w / STEP) + 1, ny = Math.ceil(h / STEP) + 1, list = [];
        for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
            const s = new PIXI.Sprite(S.spot);
            s.anchor.set(0.5);
            s.position.set(sp.x - w / 2 + i * w / (nx - 1) + (rnd() - 0.5) * 8,
                sp.y - h / 2 + j * h / (ny - 1) + (rnd() - 0.5) * 8);
            const k = R * 2 / S.spot.width;
            s.scale.set(k);
            s.alpha = show ? 1 : 0;
            p.spots.addChild(s);
            // очередь пятен — вразброс, но в общем сверху-слева вниз-вправо
            list.push({ s, k, at: 0.72 * (0.55 * rnd() + 0.45 * (0.4 * i / nx + 0.6 * j / ny)) });
        }
        p.dirty = true;
        yield* tween(sec, (q) => {
            for (const it of list) {
                const a = smooth(it.at, it.at + 0.28, q);
                it.s.alpha = show ? 1 - a : a;
                it.s.scale.set(it.k * (show ? 1 - 0.45 * a : 0.55 + 0.45 * a));
            }
            p.dirty = true;
        }, (t) => t);
        for (const it of list) it.s.destroy();
        if (!show) { sp.destroy(); if (p.draw === sp) p.draw = null; }
        p.dirty = true;
    }
    function* drawIn(p, name, h, { pad = 10, sec = 1.1 } = {}) {
        p.draw = putDrawing(p, name, h, pad);
        yield* spotsRun(p, p.draw, sec, true);
    }

    // ── СТРОКИ ──────────────────────────────────────────────────────────
    let pencil = null; // холст-линейка для измерения строк
    function widthOf(size, s) {
        if (!pencil) pencil = document.createElement("canvas").getContext("2d");
        pencil.font = `${size}px Kereru`;
        return pencil.measureText(s).width;
    }
    // перенос по словам; "\n" в тексте — готовый перенос
    function wrap(text, size, roomOf) {
        const rows = [];
        for (const part of text.split("\n")) {
            let cur = "";
            for (const word of part.split(" ")) {
                const next = cur ? cur + " " + word : word;
                if (cur && widthOf(size, next) > roomOf(rows.length)) { rows.push(cur); cur = word; }
                else cur = next;
            }
            rows.push(cur);
        }
        return rows;
    }
    // блок строк: один холст, на каждую букву — свой спрайт-вырезка, чтобы
    // буквы проступали по одной. y — первая базовая линия
    function makeBlock(p, { text, y, style, ink, drop = false, shown = false }) {
        const { size, lh } = style, k = S.res, PAD = 14;
        const cap = drop ? text[0] : "";
        const x0 = p.side === "l" ? 2.4 : 4.5; // поле строк, как в заставке
        const indent = (i) => (drop && i < 2 ? DROP - x0 : 0);
        const rows = wrap(text.slice(cap.length).trimStart(), size, (i) => FW + 6 - indent(i));
        const node = new PIXI.Container();
        node.position.set(x0 - PAD, y - size);
        const tex = canvasTex((FW + PAD * 2 + 10) * k, (rows.length * lh + 16) * k, (c) => {
            c.scale(k, k);
            c.font = `${size}px Kereru`;
            c.fillStyle = ink;
            rows.forEach((s, i) => c.fillText(s, PAD + indent(i), size + lh * i));
        });
        const block = { p, node, text, rows: [], cap: null };
        rows.forEach((s, i) => {
            const left = PAD + indent(i), row = { y: y + lh * i, glyphs: [], words: [] };
            const top = Math.round((size + lh * i - lh + 11) * k), high = Math.round(lh * k);
            const at = [];
            for (let n = 0; n <= s.length; n++) at.push(left + widthOf(size, s.slice(0, n)));
            for (let n = 0; n < s.length; n++) {
                if (n === 0 || s[n - 1] === " ")
                    row.words.push({ x: x0 - PAD + at[n], len: (s.slice(n).match(/^[^ ]+/) || [""])[0].length });
                if (s[n] === " ") continue;
                const a = Math.floor((at[n] - (n === 0 ? 11 : 0)) * k);
                const b = Math.floor((at[n + 1] + (n === s.length - 1 ? 9 : 0)) * k);
                const sp = new PIXI.Sprite(new PIXI.Texture({ source: tex.source,
                    frame: new PIXI.Rectangle(a, Math.max(0, top), b - a, high) }));
                sp.scale.set(1 / k);
                sp.position.set(a / k, Math.max(0, top) / k);
                sp.alpha = shown ? 1 : 0;
                node.addChild(sp);
                row.glyphs.push({ sp, x: x0 - PAD + (at[n] + at[n + 1]) / 2 });
            }
            row.x0 = x0 - PAD + at[0];
            row.x1 = x0 - PAD + at[s.length];
            row.text = s;
            block.rows.push(row);
        });
        p.top.addChild(node);
        if (drop) { // буквица: красная, в двойной рамке, на две строки
            const M = 6, B = 64.5;
            const t = canvasTex((B + M * 2) * k, (B + M * 2) * k, (c) => {
                c.scale(k, k);
                c.translate(M, M);
                c.strokeStyle = c.fillStyle = "#4a3016";
                c.lineWidth = 1.1; c.strokeRect(0, 0, B, B);
                c.lineWidth = 0.7; c.strokeRect(4, 4, B - 8, B - 8);
                for (const [a, b] of [[0, 0], [B, 0], [B, B], [0, B]]) {
                    c.beginPath(); c.arc(a, b, 1.6, 0, Math.PI * 2); c.fill();
                }
                c.fillStyle = "#8c1512";
                c.font = "58px Kereru";
                c.textAlign = "center";
                c.fillText(cap, B / 2, 44);
            });
            const sp = new PIXI.Sprite(t);
            sp.scale.set(1 / k);
            sp.position.set(3 - M, y - TEXT.top + 17 - M);
            sp.alpha = shown ? 1 : 0;
            p.top.addChild(sp);
            block.cap = sp;
        }
        p.blocks.push(block);
        p.dirty = true;
        return block;
    }
    const letterIn = (p, g) => fade(p, g.sp, 1, 0.12);

    // герой пишет: перо идёт по строке, буквы остаются за ним
    const PEN_SPEED = 250;   // страничных единиц в секунду (≈20 букв)
    function* write(block, key) {
        const p = block.p, h = S.hand, speed = pace(block, key, PEN_SPEED, 0.24);
        S.log.push(block.text);
        for (const [n, row] of block.rows.entries()) {
            const to = p.map(row.x0, row.y - 5);
            yield* handTo(to[0], to[1], n ? 0.24 : 0.5, n ? 0.35 : 0.8);
            if (!n) say(key);
            let x = row.x0, i = 0, w = 0;
            while (x < row.x1 || i < row.glyphs.length) {
                x += (yield) * speed;
                while (i < row.glyphs.length && row.glyphs[i].x <= x) letterIn(p, row.glyphs[i++]);
                while (w < row.words.length && row.words[w].x <= x) scratch(row.words[w++].len);
                // росчерк: кончик ходит вверх-вниз, как при письме
                const q = p.map(Math.min(x, row.x1), row.y - 6 + 5 * Math.sin(S.time * 41) + 2 * Math.sin(S.time * 67));
                h.tx = q[0];
                h.ty = q[1];
            }
        }
        S.words = 0;
        yield* said();
    }
    // книга пишет сама, как в заставке: буквы загораются у бегущего огонька
    function* appear(block, key) {
        const p = block.p, g = S.spark, speed = pace(block, key, 235);
        S.log.push(block.text);
        say(key);
        for (const row of block.rows) {
            let x = row.x0, i = 0;
            while (x < row.x1 || i < row.glyphs.length) {
                x += (yield) * speed;
                while (i < row.glyphs.length && row.glyphs[i].x <= x) fade(p, row.glyphs[i++].sp, 1, 0.26);
                const q = p.map(Math.min(x, row.x1), row.y - 7);
                g.position.set(q[0], q[1]);
                g.alpha = 0.62 + 0.14 * Math.sin(S.time * 23);
            }
        }
        yield* tween(0.25, (q) => { g.alpha = 0.6 * (1 - q); });
        yield* said();
    }
    // строки рассыпаются чернильной крошкой, рисунок уходит пятнами
    function* clearPage(p, rnd) {
        for (const b of p.blocks) {
            for (const row of b.rows) for (const g of row.glyphs) {
                const d = rnd() * 0.45;
                fade(p, g.sp, 0, 0.3, d);
                for (let n = 0; n < 2; n++) {
                    const s = new PIXI.Sprite(PIXI.Texture.WHITE);
                    s.tint = b.ink;
                    s.width = 2 + rnd() * 5;
                    s.height = 0.9 + rnd() * 0.9;
                    s.rotation = (rnd() - 0.5) * 0.7;
                    s.alpha = 0;
                    p.top.addChild(s);
                    S.bits.push({ p, s, x: g.x + (rnd() - 0.5) * 12, y: row.y - 4 - rnd() * 12,
                        vx: (rnd() - 0.35) * 16, vy: (rnd() - 0.2) * 12, t: -d - 0.05, sec: 0.45 + rnd() * 0.5 });
                }
            }
            if (b.cap) fade(p, b.cap, 0, 0.5, 0.1);
        }
        const old = p.blocks;
        p.blocks = [];
        yield* all(p.draw ? spotsRun(p, p.draw, 0.75, false) : wait(0), wait(1.05));
        for (const b of old) { b.node.destroy({ children: true }); if (b.cap) b.cap.destroy(); }
        S.fades = S.fades.filter((f) => !f.sp.destroyed);
        p.dirty = true;
    }

    // ── РУКА ГЕРОЯ ──────────────────────────────────────────────────────
    // a — с пером: x,y — кончик пера; b — раскрытая: x,y — просвет между пальцами.
    // lift — высота над столом: выше рука — дальше и бледнее её тень; rot —
    // наклон руки с пером вокруг кончика
    function makeHand() {
        const spec = HANDS[S.elem], node = new PIXI.Container();
        node.eventMode = "none";
        const make = (pose) => {
            const tex = S.tex[`hand_${S.elem}_${pose}`], c = new PIXI.Container();
            const sh = new PIXI.Sprite(shadowTex(tex)), sp = new PIXI.Sprite(tex);
            const k = HAND_K, tip = spec[pose];
            sp.anchor.set(tip[0] / tex.width, tip[1] / tex.height);
            sp.scale.set(k);
            const m = SHADE.pad / SHADE.k; // поле тени в пикселях файла
            sh.anchor.set((tip[0] + m) / (tex.width + m * 2), (tip[1] + m) / (tex.height + m * 2));
            sh.scale.set(k / SHADE.k);
            c.addChild(sh, sp);
            c.alpha = 0;
            node.addChild(c);
            return { c, sh, sp };
        };
        return { node, a: make("a"), b: make("b"), pose: "b", x: 1500, y: 900, tx: 1500, ty: 900,
            lift: 1, follow: false, mirror: false, rot: 0 };
    }
    // тень руки — по её же силуэту: размытая чёрная копия
    const SHADE = { k: 0.25, pad: 24 };
    function shadowTex(tex) {
        const { k, pad } = SHADE, w = tex.width * k + pad * 2, h = tex.height * k + pad * 2;
        return canvasTex(w, h, (c, cv) => {
            c.filter = "blur(5px)";
            c.drawImage(tex.source.resource, pad, pad, tex.width * k, tex.height * k);
            c.filter = "none";
            c.globalCompositeOperation = "source-in";
            c.fillStyle = "#000";
            c.fillRect(0, 0, cv.width, cv.height);
        });
    }
    function placeHand(dt) {
        const h = S.hand;
        if (h.follow) {
            const k = 1 - Math.exp(-dt * 30);
            h.x += (h.tx - h.x) * k;
            h.y += (h.ty - h.y) * k;
            h.lift += (0.05 - h.lift) * k;
        }
        h.node.position.set(h.x, h.y);
        const k = 1 + 0.04 * h.lift;
        h.node.scale.set(h.mirror ? -k : k, k);
        h.a.c.rotation = h.rot;
        for (const q of [h.a, h.b]) {
            // свет — от свечи слева-сверху: тень вправо-вниз
            q.sh.position.set((7 + 20 * h.lift) * (h.mirror ? -1 : 1), 9 + 26 * h.lift);
            q.sh.alpha = 0.5 - 0.2 * h.lift;
        }
    }
    function* handTo(x, y, sec, up = 1, rot = 0) {
        const h = S.hand, x0 = h.x, y0 = h.y, l0 = h.lift, r0 = h.rot;
        h.follow = false;
        yield* tween(sec, (q) => {
            const b = Math.sin(q * Math.PI) * up;
            h.x = lerp(x0, x, q);
            h.y = lerp(y0, y, q) - b * 12;
            h.lift = lerp(l0, 0.05, q) + b * 0.7;
            h.rot = lerp(r0, rot, q);
        });
        h.tx = x;
        h.ty = y;
        h.follow = true;
    }
    function* pose(to, sec = 0.16) {
        const h = S.hand, on = h[to].c, off = h[to === "a" ? "b" : "a"].c;
        h.pose = to;
        yield* tween(sec, (q) => { on.alpha = Math.min(1, q * 1.6); off.alpha = 1 - smooth(0.35, 1, q); });
    }
    const REST = [1046, 700];   // рука ждёт у нижнего правого угла книги
    const rest = () => handTo(REST[0], REST[1], 0.7, 0.5);
    function* dip() {           // обмакнуть перо
        yield* handTo(...INK, 0.6, 0.9, LEAN);
        yield* wait(0.18);
        yield* handTo(REST[0], REST[1], 0.6, 0.7);
    }

    // ── ЗВУК ────────────────────────────────────────────────────────────
    // перо: короткие записи по длине слова (quill_*.mp3); музыка мира играет
    // тише обычного — множитель поверх ползунка, в конце возвращается
    const SOUNDS = { s1: 1, s2: 1, m1: 1, m2: 1, l1: 1, l2: 1, cross: 1 };
    const MUSIC_K = 0.5, UNDER = { music: 0.3, quill: 0.5 }; // UNDER — под голосом
    function scratch(len) {
        if (S.rate > 3) return; // домотка — молча
        S.words = (S.words || 0) + 1;
        play((len <= 3 ? "s" : len <= 7 ? "m" : "l") + (1 + S.words % 2),
            (0.5 + 0.12 * (S.words % 3)) * (S.now ? UNDER.quill : 1));
    }
    function play(name, vol) {
        S.heard[name] = (S.heard[name] || 0) + 1;
        S.ctx.audio.playFile("quill_" + name, vol);
    }
    function musicLevel(k) {
        const st = S.ctx.G.settings;
        S.ctx.audio.setMusicVolume(((st && st.music) || 0) / 12 * k);
    }

    // ГОЛОС: строка → [номер файла sound/ending_N.mp3, секунды записи] — таблицу
    // и файлы делает for_work/w397/mk_voice.py. Перо пишет строку, пока её
    // читают, следующая ждёт конца фразы. Домотка и Escape голос обрывают.
    // Запись русская: в английской игре книга молчит
    const VOICE = { "book.l": [1, 7.05], "book.r": [2, 3.4], "1.l": [3, 7.01], "1.r": [4, 7.26], "2.l": [5, 5.3],
        "2.r": [6, 2.3], "3.l": [7, 2.25], "3.r": [8, 1.8], "4.l": [9, 2.99], "4.r": [10, 3.27],
        "5.l": [11, 2.38], "5.r": [12, 4.19], "6": [13, 10.4] };
    const voiced = () => GAME_LOC.lang === "ru" && Object.keys(VOICE).length > 0;
    function loadVoice(s) {
        for (const [key, [n]] of voiced() ? Object.entries(VOICE) : []) {
            const file = `./sound/ending_${n}.mp3`;
            fetch(file).then((r) => (r.ok ? r.blob() : Promise.reject(new Error("HTTP " + r.status)))).then((b) => {
                if (S !== s) return;
                // тип — явно, как у заставки: сервер сборки может отдать без него
                const url = URL.createObjectURL(new Blob([b], { type: "audio/mpeg" }));
                s.voice[key] = new Audio(url);
            }).catch((e) => console.error("Концовка: голос не загрузился", file, e));
        }
    }
    function say(key) {
        hush();
        const el = S.voice[key];
        if (!el || S.rate > 3) return;
        const now = S.now = { key, el, left: VOICE[key][1] + 1 };
        S.said.push(key);
        el.volume = S.ctx.audio.volume;
        el.playbackRate = S.speed; // пробы смотрят показ ускоренным
        el.play().catch(() => { now.left = 0; });
    }
    // дождаться конца фразы (left — на случай, если запись встала)
    function* said() {
        const v = S.now;
        if (!v) return;
        while (S.now === v && !v.el.ended && v.left > 0) v.left -= yield;
        if (S.now === v) S.now = null;
        yield* wait(0.25);
    }
    // оборвать голос: быстро стихает (fadeVoice)
    function hush() {
        if (S.now) S.fading.push(S.now.el);
        S.now = null;
    }
    function fadeVoice(dt) {
        S.fading = S.fading.filter((el) => {
            el.volume = Math.max(0, el.volume - dt * 7);
            if (el.volume > 0) return true;
            el.pause();
            return false;
        });
    }
    // скорость письма: строка кончается вместе с фразой; move — секунды на
    // переход к следующей строке
    function pace(block, key, speed, move = 0) {
        if (!S.voice[key]) return speed;
        const len = block.rows.reduce((sum, r) => sum + r.x1 - r.x0, 0);
        const sec = VOICE[key][1] - move * (block.rows.length - 1) - 0.2;
        return Math.max(110, Math.min(330, len / Math.max(0.4, sec)));
    }

    // ── КНИГА ЗАКРЫВАЕТСЯ ───────────────────────────────────────────────
    // Объём книги под камерой стола: x — вправо от корешка, y — вниз по
    // странице, z — вверх. t — толщина половины, w — ширина обложки
    // (подгонка по углам книги на open.jpg и closed.jpg)
    const BOOK = { f: 1136, pitch: 0.8755, dist: 1533.1, cx: 686.1, cy: 384,
        top: -218.9, bottom: 403.5, w: 476.5, t: 51.7 };
    const SP = Math.sin(BOOK.pitch), CP = Math.cos(BOOK.pitch);
    function proj(x, y, z) {
        const d = BOOK.dist - y * CP - z * SP;
        return [BOOK.cx + BOOK.f * x / d, BOOK.cy + BOOK.f * (y * SP - z * CP) / d];
    }
    // точка стола → место на плоскости высоты z
    function unproj(u, v, z) {
        const q = (v - BOOK.cy) / BOOK.f;
        const y = (q * (BOOK.dist - z * SP) + z * CP) / (SP + q * CP);
        return [(u - BOOK.cx) / BOOK.f * (BOOK.dist - y * CP - z * SP), y];
    }
    // точка левой половины: r — от корешка, d — от страницы (0) к обложке (1),
    // a — угол: 0 — лежит раскрытой слева, π — закрыла книгу
    function leaf(r, y, d, a) {
        const c = Math.cos(a), s = Math.sin(a), t = BOOK.t;
        return proj(-r * c - s * t * d, y, t + r * s - c * t * d);
    }
    // контуры половин раскрытой книги, точки стола
    const EDGE_L = [[688, 262], [672, 250], [656, 243], [636, 238], [604, 234], [562, 236], [500, 244],
        [440, 249], [391, 248], [385, 267], [363, 267], [346, 322], [330, 382], [314, 446], [297, 512],
        [280, 574], [264, 638], [258, 656], [262, 668], [356, 668], [560, 666], [636, 662], [652, 670], [687, 675]];
    const EDGE_R = [[687, 262], [702, 250], [720, 243], [758, 235], [804, 238], [860, 244], [896, 249],
        [981, 247], [987, 266], [1009, 267], [1024, 322], [1042, 382], [1057, 446], [1073, 512], [1090, 574],
        [1106, 638], [1115, 656], [1110, 668], [1020, 668], [820, 666], [738, 662], [722, 670], [686, 675]];
    // левая половина: верх страницы и обрезы под ней. Обрез — пары точек: край
    // страницы и под ним край обложки; нижний — от корешка к углу, боковой — вверх
    const TOP_L = [[391, 248], [440, 249], [500, 244], [562, 236], [604, 234], [636, 238], [656, 243], [672, 250], [688, 262]];
    const CUT_LOW = [[687, 628, 687, 675], [675, 619, 672, 673], [664, 612, 654, 670], [652, 608, 644, 666],
        [640, 604, 632, 662], [614, 600, 604, 663], [590, 599, 578, 664], [560, 599, 546, 666], [530, 598, 513, 666],
        [510, 602, 491, 666], [495, 605, 475, 667], [470, 606, 447, 667], [440, 608, 414, 668], [400, 609, 368, 668],
        [380, 608, 346, 668], [350, 608, 312, 668], [320, 606, 277, 668], [307, 605, 259, 664]];
    const CUT_SIDE = [[307, 605, 259, 664], [309, 595, 262, 645], [314, 580, 266, 628], [318, 560, 272, 606],
        [322, 535, 280, 575], [327, 518, 285, 556], [334, 504, 289, 540], [337, 488, 294, 522], [343, 466, 301, 496],
        [347, 452, 306, 478], [346, 438, 309, 465], [353, 418, 315, 443], [360, 415, 316, 438], [359, 395, 322, 416],
        [364, 370, 328, 390], [371, 343, 336, 360], [380, 330, 339, 347], [379, 310, 345, 326], [385, 280, 353, 298],
        [388, 267, 358, 282], [391, 248, 363, 267]];

    // вырезка картинки стола по контуру (вдвое крупнее точек стола)
    function cutOut(tex, edge) {
        const xs = edge.map((p) => p[0]), ys = edge.map((p) => p[1]);
        const x = Math.floor(Math.min(...xs)) - 1, y = Math.floor(Math.min(...ys)) - 1;
        const w = Math.ceil(Math.max(...xs)) + 1 - x, h = Math.ceil(Math.max(...ys)) + 1 - y;
        const out = canvasTex(w * 2, h * 2, (c) => {
            c.scale(2, 2);
            c.translate(-x, -y);
            c.beginPath();
            edge.forEach((p, i) => (i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])));
            c.closePath();
            c.clip();
            c.drawImage(tex.source.resource, 0, 0, DW, DH);
        });
        return { tex: out, x, y, w, h };
    }
    // грань откидываемой половины: ряды вершин, у каждой своё место p = [r, y, d],
    // точка картинки uv (доли) и, у обрезов, место to = [r, y], куда листы
    // выравниваются в закрытой книге. Видна, только когда обращена к камере
    function face(tex, rows, restAngle) {
        const n = rows[0].length, list = rows.flat();
        const mesh = new PIXI.Mesh({ texture: tex, geometry: new PIXI.PlaneGeometry({
            width: 10, height: 10, verticesX: n, verticesY: rows.length }) });
        const uv = mesh.geometry.getAttribute("aUV").buffer;
        list.forEach((v, i) => uv.data.set(v.uv, i * 2));
        uv.update();
        const pose = (a) => {
            const k = smooth(1.2, 2.5, a);
            return list.map(({ p, to }) => (to ? leaf(lerp(p[0], to[0], k), lerp(p[1], to[1], k), p[2], a)
                : leaf(p[0], p[1], p[2], a)));
        };
        const turn = (pts) => { // знак площади сетки: лицом или изнанкой
            let sum = 0;
            for (let i = 0; i + n < pts.length; i++) if ((i + 1) % n) {
                const [a, b, c, d] = [pts[i], pts[i + 1], pts[i + n], pts[i + n + 1]];
                sum += (d[0] - a[0]) * (c[1] - b[1]) - (d[1] - a[1]) * (c[0] - b[0]);
            }
            return Math.sign(sum);
        };
        const front = turn(pose(restAngle));
        return { mesh, set(a) {
            const pts = pose(a);
            mesh.visible = turn(pts) === front;
            if (mesh.visible) setVerts(mesh, pts);
        } };
    }
    const grid = (n, m, at) => Array.from({ length: m }, (_, j) => Array.from({ length: n }, (_, i) => {
        const uv = [i / (n - 1), j / (m - 1)];
        return { p: at(...uv), uv };
    }));
    // название на обложке: золото, над звездой. Буквы вытянуты: обложку видно
    // под углом
    function titleTex() {
        const k = 2.2, h = BOOK.bottom - BOOK.top, TALL = 1.3;
        return canvasTex(BOOK.w * k, h * k, (c) => {
            c.scale(k, k * TALL);
            c.textAlign = "center";
            c.lineJoin = "round";
            const word = (s, y, size) => {
                const w = widthOf(size, s), px = Math.min(size, size * BOOK.w * 0.67 / w), v = y * h / TALL;
                c.font = `${px}px Kereru`;
                const g = c.createLinearGradient(0, v - px * 0.62, 0, v);
                g.addColorStop(0, "#f8e3a0");
                g.addColorStop(0.55, "#dcae52");
                g.addColorStop(1, "#a8722a");
                c.lineWidth = 7; c.strokeStyle = "rgba(38,12,4,0.55)"; c.strokeText(s, BOOK.w / 2, v + 1.5);
                c.lineWidth = 3; c.strokeStyle = "#4a210b"; c.strokeText(s, BOOK.w / 2, v);
                c.fillStyle = g; c.fillText(s, BOOK.w / 2, v);
            };
            word(text("title.top"), TITLE[0], 56);
            word(text("title.bottom"), TITLE[1], 74);
        });
    }
    const TITLE = [0.325, 0.462]; // базовые линии слов, доли высоты обложки
    // крышка закрытой книги на closed.jpg, точки стола
    const COVER = [[688, 216], [1031, 215], [1140, 614], [1138, 623], [688, 621]];

    function makeFold() {
        const node = new PIXI.Container(), t = BOOK.t;
        const inCut = cutOut(S.tex.open, EDGE_L), outCut = cutOut(S.tex.closed, COVER);
        // точка рисунка open.jpg → вершина: d = 0 — на странице, 1 — на обложке
        const spot = (u, v, d) => {
            const q = unproj(u, v, d ? 0 : t);
            return { p: [-q[0], q[1], d], uv: [(u - inCut.x) / inCut.w, (v - inCut.y) / inCut.h] };
        };
        const cut = (pairs) => { // обрез: ряд у страницы и ряд у обложки
            const low = pairs.map(([, , u, v]) => spot(u, v, 1));
            return [pairs.map(([u, v], i) => ({ ...spot(u, v, 0), to: low[i].p })), low];
        };
        // страница — кольцами от середины к контуру: край общий с обрезами
        const rim = [...TOP_L, ...CUT_LOW, ...CUT_SIDE.slice(1)], mid = [520, 425], RINGS = 7;
        const page = Array.from({ length: RINGS }, (_, j) => rim.map(([u, v]) =>
            spot(lerp(mid[0], u, j / (RINGS - 1)), lerp(mid[1], v, j / (RINGS - 1)), 0)));
        const faces = {
            inner: face(inCut.tex, page, 0),
            outer: face(outCut.tex, grid(12, 12, (i, j) =>
                [...unproj(outCut.x + outCut.w * i, outCut.y + outCut.h * j, t * 2), 1]), Math.PI),
            title: face(titleTex(), grid(8, 10, (i, j) => [BOOK.w * i, lerp(BOOK.top, BOOK.bottom, j), 1]), Math.PI),
            side: face(inCut.tex, cut(CUT_SIDE), 0),
            low: face(inCut.tex, cut(CUT_LOW), 0),
        };
        for (const f of Object.values(faces)) node.addChild(f.mesh);
        // чернила левой страницы едут вместе с ней
        const ink = S.pages.l.rest.map(([u, v]) => { const q = unproj(u, v, t); return [-q[0], q[1]]; });
        // a — угол; done — книга легла: обрез сменяется обрезом с closed.jpg
        return { node, set(a, done = 0) {
            for (const f of Object.values(faces)) f.set(a);
            const away = Math.sin(a);
            faces.low.mesh.alpha = 1 - done;
            faces.inner.mesh.tint = mix(0xffffff, 0x8a765c, away);
            faces.outer.mesh.tint = mix(0xffffff, 0x6d5a4c, away);
            const l = S.pages.l.mesh;
            l.visible = faces.inner.mesh.visible;
            if (l.visible) setVerts(l, ink.map(([r, y]) => leaf(r, y, 0, a)));
        } };
    }
    // книга закрыта — неподвижный последний кадр
    function shut() {
        const s = S;
        if (!s.fold) { s.fold = makeFold(); s.desk.addChildAt(s.fold.node, s.desk.getChildIndex(s.quill)); }
        s.base.closed.alpha = 1;
        s.fold.set(Math.PI, 1);
        for (const p of Object.values(s.pages)) p.mesh.visible = false;
        if (s.dusk) s.dusk.visible = false;
        s.glows.visible = s.spark.visible = false;
        s.quill.visible = true;
        s.hand.node.visible = s.hand.follow = false;
        Object.assign(s.cam, CAM.end);
    }
    function* closeBook() {
        const h = S.hand, s = S;
        s.phase = "close";
        for (const g of s.eggs) g.off = true;
        yield* putQuill();
        // левая рука берёт книгу за край обложки
        const grip = (a) => leaf(BOOK.w, lerp(BOOK.top, BOOK.bottom, 0.66), 0.6, a);
        h.mirror = true;
        h.x = 60; h.y = 900; h.lift = 0.8;
        yield* handTo(...grip(0), 0.85, 0.6);
        yield* wait(0.12);
        // левая половина поднимается и ложится на правую. Стол под ней — из
        // closed.jpg (patch), сама закрытая книга проступает к концу
        s.fold = makeFold();
        const at = (node) => s.desk.getChildIndex(node);
        const patch = new PIXI.Sprite(leftDesk());
        patch.scale.set(DW / patch.texture.width);
        patch.alpha = 0;
        s.desk.addChildAt(patch, at(s.base.closed));
        s.dusk = new PIXI.Graphics(); // тень обложки на правой половине
        s.dusk.poly(EDGE_R.flat()).fill({ color: 0x140a04 });
        s.dusk.alpha = 0;
        s.desk.addChildAt(s.dusk, at(s.pages.r.mesh) + 1);
        s.desk.addChildAt(s.fold.node, at(s.dusk) + 1);
        s.desk.setChildIndex(s.pages.l.mesh, at(s.fold.node));
        h.follow = false;
        let loose = null;
        const fall = tween(1.7, (q) => {
            const a = Math.PI * q, down = smooth(0.965, 1, q);
            s.fold.set(a);
            patch.alpha = smooth(0, 0.05, q);
            s.dusk.alpha = 0.5 * smooth(0.4, 0.95, q) * (1 - down);
            s.base.closed.alpha = down;
            if (a < 1.3) { [h.x, h.y] = grip(a); h.lift = Math.min(1, a); return; }
            if (!loose) loose = { x: h.x, y: h.y, q };
            const e = ease(clamp01((q - loose.q) / (0.9 - loose.q)));
            h.x = lerp(loose.x, 60, e);
            h.y = lerp(loose.y, 960, e);
        });
        yield* all((function* () {
            yield* fall;
            yield* tween(0.35, (q) => s.fold.set(Math.PI, q));
        })(), later(0.5, camTo(CAM.end, 2)));
        shut();
        patch.destroy();
    }
    // стол под левой половиной книги: левая часть closed.jpg до корешка
    function leftDesk() {
        return canvasTex(DW, DH, (c) => {
            c.drawImage(S.tex.closed.source.resource, 0, 0, DW, DH);
            const g = c.createLinearGradient(660, 0, 690, 0);
            g.addColorStop(0, "rgba(0,0,0,1)");
            g.addColorStop(1, "rgba(0,0,0,0)");
            c.globalCompositeOperation = "destination-in";
            c.fillStyle = g;
            c.fillRect(0, 0, DW, DH);
        });
    }

    // ── ПОКАЗ ───────────────────────────────────────────────────────────
    const text = (key) => GAME_LOC.t("ending." + key);
    function* camTo(to, sec) {
        const c = S.cam, x = c.x, y = c.y, s = c.s;
        yield* tween(sec, (q) => { c.x = lerp(x, to.x, q); c.y = lerp(y, to.y, q); c.s = lerp(s, to.s, q); });
    }
    // рука тянется к перу в чернильнице и берёт его: раскрытая ладонь сменяется
    // рукой с пером на том же месте
    function* takeQuill() {
        const h = S.hand;
        h.x = 1470; h.y = 860; h.lift = 1;
        h.b.c.alpha = 1;
        yield* handTo(INK[0] + GRIP[0], INK[1] + GRIP[1], 1.25, 0.7);
        yield* wait(0.15);
        [h.x, h.y] = [h.tx, h.ty] = INK;
        h.rot = LEAN;
        h.b.c.position.set(...GRIP);
        yield* pose("a");
        S.quill.visible = false;
        h.b.c.position.set(0, 0);
        yield* wait(0.2);
    }
    function* putQuill() {
        const h = S.hand;
        yield* handTo(...INK, 0.8, 0.9, LEAN);
        yield* wait(0.15);
        S.quill.visible = true;
        h.b.c.position.set(...GRIP);
        yield* pose("b");
        h.b.c.position.set(0, 0);
        h.x = h.tx = INK[0] + GRIP[0];
        h.y = h.ty = INK[1] + GRIP[1];
        yield* handTo(1500, 860, 0.7, 0.4);
    }
    // перо зачёркивает слово — одним росчерком
    function* strikeOut(block, word) {
        const p = block.p, size = TEXT.size, k = S.res;
        const row = block.rows.find((r) => r.text.includes(word)) || block.rows[1];
        const n = Math.max(0, row.text.indexOf(word));
        const x0 = row.x0 + widthOf(size, row.text.slice(0, n)) - 5;
        const x1 = x0 + widthOf(size, word) + 11, y0 = row.y - 5.5;
        const yAt = (q) => y0 - 3.4 * q + 1.5 * Math.sin(q * 5.2);
        const H = 26, tex = canvasTex((x1 - x0) * k, H * k, (c) => {
            c.scale(k, k);
            c.fillStyle = NEW_INK;
            c.beginPath();
            const N = 40, half = (q) => 0.7 + 1.05 * Math.sin(Math.PI * Math.min(1, q * 1.25 + 0.12));
            for (let i = 0; i <= N; i++) c.lineTo((x1 - x0) * i / N, yAt(i / N) - half(i / N) - y0 + H / 2);
            for (let i = N; i >= 0; i--) c.lineTo((x1 - x0) * i / N, yAt(i / N) + half(i / N) - y0 + H / 2);
            c.fill();
        });
        // росчерк открывается полосками — чернила идут за кончиком пера
        const N = 30, parts = [];
        for (let i = 0; i < N; i++) {
            const a = Math.floor(tex.width * i / N), b = Math.floor(tex.width * (i + 1) / N);
            const s = new PIXI.Sprite(new PIXI.Texture({ source: tex.source,
                frame: new PIXI.Rectangle(a, 0, b - a, tex.height) }));
            s.scale.set(1 / k);
            s.position.set(x0 + a / k, y0 - H / 2);
            s.alpha = 0;
            p.top.addChild(s);
            parts.push(s);
        }
        block.rows[0].glyphs.push(...parts.map((sp) => ({ sp, x: sp.x }))); // уйдут вместе со строками
        const at = (q) => p.map(lerp(x0, x1, q), yAt(q));
        yield* handTo(...at(0), 1.3, 0.9);
        yield* wait(0.12);
        play("cross", 0.9);
        S.phase = "strike";
        yield* tween(0.55, (q) => {
            [S.hand.tx, S.hand.ty] = at(q);
            parts.forEach((s, i) => { if (i / N < q) s.alpha = 1; });
            p.dirty = true;
        });
        yield* wait(0.25);
    }
    // разворот: рисунки проступают сами, строки пишет герой
    function* spread(n) {
        const { l, r } = S.pages, rnd = series(100 + n);
        S.phase = "spread" + n;
        spawn(dip());
        yield* all(clearPage(l, rnd), clearPage(r, rnd));
        for (const p of [l, r]) if (p.frameH !== NEW_H) setFrame(p, NEW_H);
        const y = NEW_H + TEXT.top;
        const a = makeBlock(l, { text: text(n + ".l"), y, style: TEXT, ink: NEW_INK, drop: true });
        const b = makeBlock(r, { text: text(n + ".r"), y, style: TEXT, ink: NEW_INK });
        fade(l, a.cap, 1, 0.5, 0.5);
        spawn(drawIn(l, n + "_l", NEW_H));
        yield* wait(0.95);
        yield* write(a, n + ".l");
        spawn(drawIn(r, n + "_r", NEW_H));
        yield* wait(0.35);
        yield* write(b, n + ".r");
        spawn(rest());
        yield* hold(voiced() ? 1.4 : 2.3);
    }
    // последний разворот: рамка слева пуста — эта история ещё не написана;
    // справа рисунок во всю страницу, единственный цветной
    function* lastSpread() {
        const { l, r } = S.pages, rnd = series(200);
        S.phase = "last";
        spawn(dip());
        yield* all(clearPage(l, rnd), clearPage(r, rnd));
        setFrame(l, FH);
        setFrame(r, LAST_H);
        const a = makeBlock(l, { text: text("6"), y: FH + TEXT.top, style: TEXT, ink: NEW_INK, drop: true });
        fade(l, a.cap, 1, 0.5, 0.5);
        spawn(drawIn(r, "6_pencil", LAST_H, { sec: 2.4, pad: 9 }));
        yield* wait(0.95);
        yield* write(a, "6");
        spawn(rest());
        yield* wait(0.5);
        S.phase = "colour";
        yield* colour(r);
        yield* hold(4.5);
    }
    // яйца наливаются цветом по одному, по колесу стихий, и тихо светятся
    function* colour(p) {
        const tex = S.tex["6_color"], sp = p.draw, w = tex.width, h = tex.height;
        const put = (t, x, y) => {
            const s = new PIXI.Sprite(t);
            s.scale.set(sp.scale.x);
            s.position.set(sp.x + (x - w / 2) * sp.scale.x, sp.y + (y - h / 2) * sp.scale.y);
            s.alpha = 0;
            p.low.addChild(s);
            return s;
        };
        const full = put(tex, 0, 0);
        const jobs = EGGS.map((e, i) => {
            const R = e.r * w, x = e.x * w - R, y = e.y * h - R;
            const patch = put(canvasTex(R * 2, R * 2, (c) => {
                c.drawImage(tex.source.resource, -x, -y);
                const g = c.createRadialGradient(R, R, R * 0.45, R, R, R);
                g.addColorStop(0, "rgba(0,0,0,1)");
                g.addColorStop(1, "rgba(0,0,0,0)");
                c.globalCompositeOperation = "destination-in";
                c.fillStyle = g;
                c.fillRect(0, 0, R * 2, R * 2);
            }), x, y);
            const at = p.map(sp.x + (e.x - 0.5) * w * sp.scale.x, sp.y + (e.y - 0.5) * h * sp.scale.y);
            const glow = new PIXI.Sprite(S.glow);
            glow.anchor.set(0.5);
            glow.blendMode = "add";
            glow.tint = e.color;
            glow.position.set(at[0], at[1]);
            glow.scale.set(e.r * w * sp.scale.x * 1.5 / S.glow.width);
            glow.alpha = 0;
            S.glows.addChild(glow);
            return later(i * 0.6, (function* () {
                S.eggs.push({ node: glow, t: 0, power: 0, off: false });
                yield* tween(1, (q) => { patch.alpha = q; p.dirty = true; });
            })());
        });
        yield* all(...jobs, later(EGGS.length * 0.6 + 0.2,
            tween(1.6, (q) => { full.alpha = q; p.dirty = true; })));
    }
    function* finale() {
        S.phase = "closed";
        const b = GAME_UI.button(S.ctx, { tex: "button_menu.png", label: GAME_LOC.t("six.win.go"),
            x: 1010, y: 1000, scale: 1, onTap: finish }); // под книгой
        b.alpha = 0;
        S.root.addChild(b);
        S.button = b;
        yield* tween(0.7, (q) => { b.alpha = q; });
    }
    function* show() {
        yield* tween(0.4, (q) => { S.veil.alpha = q; });
        while (!S.tex) yield;
        build();
        const { l, r } = S.pages;
        S.phase = "old";
        for (const p of [l, r]) { setFrame(p, FH, true); p.draw = putDrawing(p, "old_" + p.side, FH, 13.7); }
        const y = FH + TEXT.top;
        const old = makeBlock(l, { text: text("old.l"), y, style: TEXT, ink: OLD_INK, drop: true, shown: true });
        const oldR = makeBlock(r, { text: text("old.r"), y, style: TEXT, ink: OLD_INK, shown: true });
        yield* tween(1.6, (q) => { S.veil.alpha = 1 - q; });
        yield* wait(1.1);
        yield* takeQuill();
        spawn(camTo(CAM.book, 3.2));
        yield* strikeOut(old, text("strike"));
        spawn(rest());
        yield* wait(0.6);
        S.phase = "book";
        const under = (b) => b.rows[b.rows.length - 1].y + NOTE.top;
        yield* appear(makeBlock(l, { text: text("book.l"), y: under(old), style: NOTE, ink: OLD_INK }), "book.l");
        yield* wait(0.5);
        yield* appear(makeBlock(r, { text: text("book.r"), y: under(oldR), style: NOTE, ink: OLD_INK }), "book.r");
        yield* hold(voiced() ? 1.4 : 2.6);
        for (let n = 1; n <= 5; n++) yield* spread(n);
        yield* lastSpread();
        yield* closeBook();
        yield* finale();
    }
    // Escape: сразу к закрытой книге
    function* jump() {
        hush();
        const v0 = S.veil.alpha;
        yield* tween(0.35, (q) => { S.veil.alpha = lerp(v0, 1, q); });
        while (!S.tex) yield;
        if (!S.desk) build();
        S.jobs = [];
        shut();
        yield* tween(0.7, (q) => { S.veil.alpha = 1 - q; });
        yield* finale();
    }
    function* leave() {
        hush();
        S.phase = "leave";
        const m = S.music;
        yield* tween(0.7, (q) => { S.root.alpha = 1 - q; S.music = lerp(m, 1, q); });
        stop(true);
    }

    // ── СЦЕНА И ХОД ─────────────────────────────────────────────────────
    function build() {
        const s = S;
        s.res = Math.max(1.3, Math.min(3, 1.5 * s.ctx.ui.scale.x)); // пикселей на единицу страницы
        const still = (tex, x = 0, y = 0, k = 0.5) => {
            const q = new PIXI.Sprite(tex);
            q.position.set(x, y);
            q.scale.set(k);
            return q;
        };
        s.spot = radial(64, [[0, "rgba(255,255,255,1)"], [0.58, "rgba(255,255,255,1)"], [1, "rgba(255,255,255,0)"]]);
        s.glow = radial(256, [[0, "rgba(255,255,255,1)"], [0.35, "rgba(255,255,255,0.55)"],
            [0.7, "rgba(255,255,255,0.13)"], [1, "rgba(255,255,255,0)"]]);
        s.desk = new PIXI.Container();
        s.desk.eventMode = "none";
        s.base = { closed: still(s.tex.closed, 0, 0, DW / s.tex.closed.width),
            open: still(s.tex.open, 0, 0, DW / s.tex.open.width) };
        s.base.closed.alpha = 0;
        s.quill = still(s.tex.quill, QUILL.x, QUILL.y, QUILL.k);
        s.pages = { l: makePage("l"), r: makePage("r") };
        s.glows = new PIXI.Container();
        // огонёк, за которым проступают буквы книги
        s.spark = new PIXI.Sprite(s.glow);
        s.spark.anchor.set(0.5);
        s.spark.scale.set(34 / 256);
        s.spark.tint = 0xf09a2c;
        s.spark.alpha = 0;
        // свеча: свет дрожит, пламя клонится
        s.light = new PIXI.Sprite(s.glow);
        s.light.anchor.set(0.5);
        s.light.position.set(FLAME.x, FLAME.y);
        s.light.tint = 0xff9a3c;
        s.light.blendMode = "add";
        s.flame = makeFlame();
        s.hand = makeHand();
        s.desk.addChild(s.base.open, s.base.closed, s.flame.mesh, s.light, s.pages.l.mesh, s.pages.r.mesh,
            s.glows, s.spark, s.quill, s.hand.node);
        s.view.addChild(s.desk);
    }
    // пламя — кусок картинки стола на сетке: низ стоит, верх качается
    function makeFlame() {
        const { x, y, w, h } = FLAME.box, k = S.tex.open.width / DW, N = 6;
        const mesh = new PIXI.Mesh({ geometry: new PIXI.PlaneGeometry({ width: w, height: h, verticesX: 5, verticesY: N }),
            texture: new PIXI.Texture({ source: S.tex.open.source,
                frame: new PIXI.Rectangle(x * k, y * k, w * k, h * k) }) });
        return { mesh, set(t) {
            const pts = [];
            for (let j = 0; j < N; j++) for (let i = 0; i < 5; i++) {
                const up = 1 - j / (N - 1), edge = Math.sin(Math.PI * i / 4) * Math.sin(Math.PI * j / (N - 1));
                const sway = (Math.sin(t * 3.1) * 2.2 + Math.sin(t * 7.7 + 1) * 1.2) * up * edge;
                pts.push([x + w * i / 4 + sway, y + h * j / (N - 1) + Math.sin(t * 9.3) * 1.1 * up * edge]);
            }
            setVerts(mesh, pts);
        } };
    }
    function advance(dt) {
        const s = S;
        s.time += dt;
        s.jobs = s.jobs.filter((g) => !g.next(dt).done);
        if (s.main.next(dt).done) s.main = wait(1e9);
        if (S !== s) return;
        if (s.desk) placeHand(dt);
        for (const f of s.fades) {
            f.t += dt;
            if (f.t < 0 || f.sp.destroyed) continue;
            f.sp.alpha = lerp(f.from, f.to, ease(clamp01(f.t / f.sec)));
            f.p.dirty = true;
            if (f.t >= f.sec && f.kill) f.sp.destroy();
        }
        s.fades = s.fades.filter((f) => f.t < f.sec && !f.sp.destroyed);
        for (const b of s.bits) {
            b.t += dt;
            if (b.t < 0) continue;
            const q = b.t / b.sec;
            b.s.position.set(b.x + b.vx * b.t, b.y + b.vy * b.t);
            b.s.alpha = 0.8 * Math.max(0, 1 - q * q);
            b.p.dirty = true;
            if (q >= 1) b.s.destroy();
        }
        s.bits = s.bits.filter((b) => !b.s.destroyed);
        for (const g of s.eggs) { // свет в яйцах — как медленное сердце
            g.t += dt;
            g.power = clamp01(g.power + dt * (g.off ? -3 : 1));
            const beat = Math.pow(Math.max(0, Math.sin(g.t * 2.3)), 6) + 0.6 * Math.pow(Math.max(0, Math.sin(g.t * 2.3 - 0.75)), 6);
            g.node.alpha = g.power * (0.13 + 0.17 * beat);
        }
    }
    function step(dt) {
        const s = S;
        // домотка: шаг дробится, чтобы письмо и рисунки не проскакивали
        for (let left = dt * s.speed * (s.skip && !s.holding ? 9 : 1); left > 0 && S === s;) {
            s.rate = s.speed * (s.skip && !s.holding ? 9 : 1);
            const d = Math.min(left, 0.05);
            left -= d;
            advance(d);
        }
        if (S !== s) return;
        musicLevel(s.music);
        if (s.now && s.rate > 3) hush();
        fadeVoice(dt);
        if (!s.desk) return;
        s.wind += dt;
        const c = s.cam, t = s.wind;
        s.desk.scale.set(c.s);
        s.desk.position.set(960 - c.x * c.s, 540 - c.y * c.s);
        const flick = 0.5 + 0.22 * Math.sin(t * 5.3) + 0.16 * Math.sin(t * 11.9 + 2) + 0.12 * Math.sin(t * 23.7);
        s.light.alpha = 0.1 + 0.07 * flick;
        s.light.scale.set((2.1 + 0.1 * flick));
        s.flame.set(t);
        for (const p of Object.values(s.pages)) if (p.dirty && p.mesh.visible) redraw(p);
    }
    function tick() {
        if (!S) return;
        if (S.root.destroyed) { stop(false); return; }
        try {
            step(Math.min(S.ctx.app.ticker.deltaMS, 100) / 1000);
        } catch (e) {
            console.error("Концовка:", e);
            stop(true); // игрок не должен застрять: дальше — свободная игра
        }
    }
    const onKey = (e) => { if (S && !e.repeat && e.key !== "Escape") S.skip = true; };

    // показать концовку и позвать onDone; мир под ней стоит (ctx.questModal)
    function start(ctx, onDone) {
        if (S) return false;
        const root = new PIXI.Container();
        root.eventMode = "static";
        root.hitArea = new PIXI.Rectangle(-3000, -2000, 7920, 5080);
        const rects = (alpha, ...list) => {
            const g = new PIXI.Graphics();
            for (const q of list) g.rect(...q);
            g.fill({ color: 0x000000, alpha });
            return g;
        };
        const view = new PIXI.Container();
        view.eventMode = "none";
        // поля вокруг кадра 16:9 — чёрные, как у заставки
        const bars = rects(1, [-3000, -2000, 3000, 5080], [1920, -2000, 3000, 5080],
            [0, -2000, 1920, 2000], [0, 1080, 1920, 2000]);
        const veil = rects(1, [-3000, -2000, 7920, 5080]);
        bars.alpha = veil.alpha = 0;
        root.addChild(view, bars, veil);
        root.on("pointertap", () => { if (S) S.skip = true; });
        ctx.ui.addChild(root);
        ctx.questModal = (ctx.questModal || 0) + 1;
        const elem = HANDS[ctx.G.elem] ? ctx.G.elem : "wisdom";
        const s = S = { ctx, onDone, root, view, bars, veil, elem, tex: null, desk: null, button: null,
            own: [], frames: {}, jobs: [], fades: [], bits: [], eggs: [], log: [], heard: {},
            cam: { ...CAM.start }, main: show(), time: 0, wind: 0, speed: 1, rate: 1, music: voiced() ? UNDER.music : MUSIC_K,
            voice: {}, now: null, said: [], fading: [],
            skip: false, holding: false, phase: "load", fold: null, dusk: null };
        s.main.next();
        for (const name of Object.keys(SOUNDS)) ctx.audio.registerFile("quill_" + name, `./sound/quill_${name}.mp3`);
        ctx.audio.preload(Object.keys(SOUNDS).map((n) => "quill_" + n));
        loadVoice(s);
        loadAll(elem).then((tex) => { if (S === s) { s.tex = tex; s.bars.alpha = 1; } else unload(s.elem); },
            (e) => { console.error("Концовка: картинки не загрузились", e); if (S === s) stop(true); });
        window.addEventListener("keydown", onKey);
        ctx.app.ticker.add(tick);
        return true;
    }
    const unload = (elem) => { for (const f of filesOf(elem)) PIXI.Assets.unload(f).catch(() => {}); };
    // кнопка «Играть дальше»
    function finish() {
        if (!S || S.phase === "leave") return;
        S.jobs = [];
        S.main = leave();
        S.main.next();
    }
    // убрать показ: done — досмотрен (или сломался), звать onDone
    function stop(done) {
        const s = S;
        if (!s) return false;
        s.music = 1;
        musicLevel(1);
        S = null;
        s.ctx.app.ticker.remove(tick);
        window.removeEventListener("keydown", onKey);
        s.ctx.questModal = Math.max(0, (s.ctx.questModal || 1) - 1);
        if (!s.root.destroyed) s.root.destroy({ children: true });
        if (s.pages) for (const p of Object.values(s.pages)) p.flat.destroy({ children: true });
        for (const t of s.own) t.destroy(true);
        for (const el of Object.values(s.voice)) { el.pause(); URL.revokeObjectURL(el.src); }
        if (s.tex) unload(s.elem);
        if (done && s.onDone) s.onDone();
        return true;
    }
    // Escape: закрытая книга — как кнопка, иначе — сразу к ней
    function esc() {
        if (!S) return false;
        if (S.button) finish();
        else if (!S.jumped) { S.jumped = true; S.main = jump(); S.main.next(); }
        return true;
    }

    globalThis.GAME_ENDING = {
        start, stop, esc,
        active: () => !!S,
        // пробы: что идёт сейчас, скорость показа
        info: () => (S ? { phase: S.phase, elem: S.elem, holding: S.holding, loaded: !!S.tex,
            log: S.log.slice(), heard: { ...S.heard }, button: !!S.button, music: S.music,
            voice: { files: Object.keys(S.voice), said: S.said.slice(), now: S.now && S.now.key,
                at: S.now ? S.now.el.currentTime : 0,
                sounding: Object.values(S.voice).filter((el) => !el.paused).length },
            cam: { ...S.cam }, hand: S.hand ? { x: S.hand.x, y: S.hand.y, pose: S.hand.pose } : null } : null),
        speed: (k) => { if (S) S.speed = k; },
    };
})();
