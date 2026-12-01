// ТЕНИ ПОД СУЩЕСТВАМИ И ПОСТРОЙКАМИ (W223, юзер: «тени не совпадают
// с размерами тех, кто их отбрасывает, и стоят то высоко, то низко»).
// Эллипс тени считается по реальным пикселям кадра, а не константами:
// у новых листов героев (паук, олень, кони, облако Миры, мех) ноги у
// самого края кадра, а фигура вдвое шире старых листов — общие «15×7
// на 9.8 px выше низа» прятали тень под спрайт и были ей малы.
//
// Замер (лениво, кэш на источник текстуры): по каждому ряду листа —
// медиана по кадрам: линия ног (низ фигуры), ширина «следа» у земли
// (нижняя полоса 12% роста, процентили 3–97 — без кончиков оружия),
// робастная ширина всей фигуры (процентили 10–90: корпус, плащ, крылья).
// Ширина тени — больше из «следа» и KW·фигуры; глубина — из соседнего
// ракурса (лист 4×6 «анфас/спина/вправо/влево»): конь анфас — тень
// уходит назад, вбок — длинная. Тень выходит ниже ног ровно на столько,
// сколько одобрил юзер у старых листов (центр — у линии ног).
// Летуны (флаг fly у листа: нетопырь) — тень на земле ниже фигуры,
// меньше и бледнее. Постройки (одиночная картинка) — по ширине нижних
// 40% арта: у изометричных основ нижняя полоса — это только угол.
// Не смогли прочитать пиксели — null, вызывающий рисует запасной эллипс.
(function () {
    "use strict";
    const A_T = 100;  // альфа «непрозрачного» пикселя
    const KW = 0.6;   // доля робастной ширины фигуры в ширине тени
    const KX = 1.2;   // тень чуть шире следа
    const KB = 0.38;  // минимальная высота эллипса — доля полуширины
    const P = 0.42;   // сжатие глубины земли в проекции
    const KC = 0.06;  // выход тени ниже ног — доля роста фигуры
    const FLY_K = 0.8, FLY_A = 0.75; // летун: тень меньше и бледнее
    const cache = new WeakMap(); // TextureSource → замер листа

    // RGBA всего источника (ImageBitmap/Image) через 2D-канвас
    function pixelsOf(src) {
        const res = src.resource;
        const w = src.pixelWidth, h = src.pixelHeight;
        if (!res || !w || !h) return null;
        try {
            const cv = typeof OffscreenCanvas !== "undefined"
                ? new OffscreenCanvas(w, h)
                : Object.assign(document.createElement("canvas"), { width: w, height: h });
            const c2 = cv.getContext("2d", { willReadFrequently: true });
            c2.drawImage(res, 0, 0);
            return c2.getImageData(0, 0, w, h).data;
        } catch (e) {
            return null;
        }
    }

    // процентиль по гистограмме столбцов (x — от левого края кадра)
    function pct(hist, total, p) {
        const goal = total * p;
        let acc = 0;
        for (let x = 0; x < hist.length; x++) {
            acc += hist[x];
            if (acc >= goal) return x + 0.5;
        }
        return hist.length - 0.5;
    }

    // замер одного кадра: px — RGBA источника шириной W; кадр x0,y0,fw,fh
    function frameStats(px, W, x0, y0, fw, fh) {
        const cnt = new Uint16Array(fh);
        for (let y = 0; y < fh; y++) {
            let n = 0, i = ((y0 + y) * W + x0) * 4 + 3;
            for (let x = 0; x < fw; x++, i += 4) if (px[i] > A_T) n++;
            cnt[y] = n;
        }
        let top = -1, bot = -1;
        for (let y = 0; y < fh; y++) {
            if (cnt[y] < 3) continue; // одиночные пиксели (искры, кончики) — мимо
            if (top < 0) top = y;
            bot = y;
        }
        if (bot < 0) return null;
        const h = bot - top + 1;
        const band = Math.max(6, Math.round(h * 0.12)); // «след» у земли
        const low = Math.round(h * 0.4); // основание постройки
        const hb = new Uint32Array(fw), hl = new Uint32Array(fw), ha = new Uint32Array(fw);
        let nb = 0, nl = 0, na = 0;
        for (let y = top; y <= bot; y++) {
            const inB = y > bot - band, inL = y > bot - low;
            let i = ((y0 + y) * W + x0) * 4 + 3;
            for (let x = 0; x < fw; x++, i += 4) {
                if (px[i] <= A_T) continue;
                ha[x]++; na++;
                if (inL) { hl[x]++; nl++; }
                if (inB) { hb[x]++; nb++; }
            }
        }
        return {
            top, bot, h,
            fl: pct(hb, nb, 0.03), fr: pct(hb, nb, 0.97),
            ll: pct(hl, nl, 0.03), lr: pct(hl, nl, 0.97),
            wl: pct(ha, na, 0.1), wr: pct(ha, na, 0.9),
        };
    }

    const median = (a) => {
        const s = a.slice().sort((x, y) => x - y), m = s.length >> 1;
        return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
    };

    // замер источника: ряды кадров fw×fh → медианы по кадрам ряда
    function measure(src, fw, fh) {
        const px = pixelsOf(src);
        if (!px) return null;
        const W = src.pixelWidth, H = src.pixelHeight;
        const r = src.pixelWidth / src.width || 1; // разрешение источника
        const cw = Math.round(fw * r), chh = Math.round(fh * r);
        const cols = Math.max(1, Math.floor(W / cw + 0.01));
        const rows = Math.max(1, Math.floor(H / chh + 0.01));
        const out = [];
        for (let row = 0; row < rows; row++) {
            const fs = [];
            for (let c = 0; c < cols; c++) {
                const s = frameStats(px, W, c * cw, row * chh, cw, chh);
                if (s) fs.push(s);
            }
            if (!fs.length) { out.push(null); continue; }
            const m = (k) => median(fs.map((s) => s[k])) / r; // → точки кадра
            out.push({
                top: m("top"), bot: m("bot"), h: m("h"),
                fw: m("fr") - m("fl"), fc: (m("fr") + m("fl")) / 2,
                lw: m("lr") - m("ll"), lc: (m("lr") + m("ll")) / 2,
                ww: m("wr") - m("wl"),
            });
        }
        return { fw, fh, rows: out };
    }

    // эллипс ряда (координаты кадра, y — от верха): { cx, cy, rx, ry, a }
    function ellipseOf(M, row, kind) {
        const R = M.rows;
        const m = R[row];
        if (!m) return null;
        if (kind === "bld") {
            // постройка: основание — ширина нижних 40% арта
            const w = Math.max(m.fw, m.lw);
            const rx = w / 2, base = rx * KB;
            const ry = Math.min(Math.max(w / 2 * P, base), rx * 1.2);
            const c = Math.min(base, KC * m.h) * 0.8;
            return { cx: m.lc, cy: m.bot + c - ry, rx, ry, a: 1 };
        }
        const fly = kind === "fly";
        // летун: «следа» у него нет — по фигуре (тело с крыльями)
        const wOf = (q) => (q ? (fly ? KW * q.ww : Math.max(q.fw, KW * q.ww)) : 0);
        const w = wOf(m);
        // глубина — ширина в соседнем ракурсе (лист анфас/спина/вправо/влево);
        // нестандартный лист — как квадратный след
        let d = w;
        if (R.length === 4 && R.every(Boolean)) {
            d = row < 2 ? (wOf(R[2]) + wOf(R[3])) / 2 : (wOf(R[0]) + wOf(R[1])) / 2;
        }
        let rx = w / 2 * KX;
        const base = rx * KB;
        let ry = Math.min(Math.max(d / 2 * P * KX, base), rx * 1.2);
        let c = Math.min(base, KC * m.h) * 0.8;
        let foot = m.bot;
        if (fly) { // тень — на земле ниже фигуры (земля старых листов ≈ 0.9 кадра)
            rx *= FLY_K; ry *= FLY_K; c = 0;
            foot = Math.max(m.bot + KC * m.h, M.fh * 0.9);
        }
        return { cx: m.fc, cy: foot + c - ry, rx, ry, a: fly ? FLY_A : 1 };
    }

    // тень кадра текстуры: лист (сетка кадров) — по ряду кадра; одиночная
    // картинка — по ней целиком. opts.kind: "bld" (постройка), "fly" (летун)
    function fit(tex, kind) {
        if (!tex || !tex.source || !tex.frame) return null;
        const src = tex.source, f = tex.frame;
        const fw = Math.round(f.width), fh = Math.round(f.height);
        if (fw < 4 || fh < 4) return null;
        let e = cache.get(src);
        if (!e) {
            e = { M: measure(src, fw, fh), ell: {} };
            cache.set(src, e);
        }
        if (!e.M) return null;
        const row = Math.min(e.M.rows.length - 1, Math.max(0, Math.round(f.y / fh)));
        const key = row + ":" + (kind || "");
        if (!(key in e.ell)) e.ell[key] = ellipseOf(e.M, row, kind);
        return e.ell[key];
    }

    // Поставить тень g (PIXI.Graphics, в том же родителе, что спрайт) под
    // спрайт: x, y — точка якоря спрайта у родителя (у персонажей мира —
    // позиция сущности). style: { color, alpha, kind, pad: [px, py],
    // maxRx } — pad: запас по краю в px экрана (командная тень поля боя
    // выглядывает из-под фигуры, иначе цвет стороны не виден), maxRx —
    // предел полуширины (не шире клетки). Эллипс перерисовывается, только
    // когда сменился ряд кадра (разворот) или цвет. Нет замера — запасной
    // эллипс «человечка» у низа кадра.
    function place(g, sprite, x, y, style) {
        if (!g || g.destroyed || !sprite || sprite.destroyed) return false;
        const tex = sprite.texture;
        const sx = Math.abs(sprite.scale.x), sy = Math.abs(sprite.scale.y);
        const fw = tex ? tex.frame.width : 0, fh = tex ? tex.frame.height : 0;
        const ax = sprite.anchor ? sprite.anchor.x : 0, ay = sprite.anchor ? sprite.anchor.y : 0;
        let e = fit(tex, style.kind);
        const ok = !!e;
        if (!e) e = { cx: fw / 2, cy: fh * 0.9, rx: fw * 0.16, ry: fw * 0.07, a: 1 };
        const dirX = sprite.scale.x < 0 ? -1 : 1;
        const pad = style.pad || null;
        let rx = e.rx * sx + (pad ? pad[0] : 0), ry = e.ry * sy + (pad ? pad[1] : 0);
        if (style.maxRx && rx > style.maxRx) { ry *= style.maxRx / rx; rx = style.maxRx; }
        const alpha = style.alpha * e.a;
        if (g.__shRx !== rx || g.__shRy !== ry || g.__shC !== style.color
            || g.__shA !== alpha) {
            g.clear();
            g.ellipse(0, 0, rx, ry);
            g.fill({ color: style.color, alpha });
            g.__shRx = rx; g.__shRy = ry; g.__shC = style.color; g.__shA = alpha;
        }
        g.position.set(x + dirX * (e.cx - ax * fw) * sx, y + (e.cy - ay * fh) * sy);
        return ok;
    }

    globalThis.GAME_SHADOWS = { fit, place, measure };
})();
