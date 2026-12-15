// ИИ: ОЦЕНКА ПОЗИЦИИ для «мозга» (W349) — шанс на победу по состоянию боя.
// Момент оценки один и тот же: ходящий (кресло «e») отмаршировал и вот-вот
// начнёт играть карты; смотрим глазами НАБЛЮДАТЕЛЯ (кресло «p»): свою руку
// он знает, чужую — только числом карт. Ответ value(B, second) — вероятность,
// что победит «p» (second — ходящий ходит вторым в раунде).
// Оценивает небольшая нейросеть, обученная на самоигре (for_work/ai_smart,
// описание — docs/ai_brain.md), веса — aiBrainModel.js. На входе:
//  1) feat  — общие признаки позиции: жизни, энергия, поле по рядам, просчёт
//             марша без новых карт, что из руки выйдет на следующий ход,
//             потраченные способности героев;
//  2) units — КАЖДОЕ существо и постройка: карта, расстояние до чужой базы,
//             колонка, атака, жизни, состояния, кто впереди и чем кончится
//             марш для него самого (TOK);
//  3) outs  — карты вне поля: рука наблюдателя, «Сдвиги» и свои ловушки
//             (со своими клетками);
//  4) герои сторон и состав их колод.
// Карты и герои узнаются по id. Новая карта или герой, которых в обучении не
// было, не ломают оценку: для них есть «неизвестный» вес, а цену карты
// дополняет её описание (cardStat). Состав и порядок признаков — часть
// модели: меняешь feat/TOK/cardStat — переобучай.
(function () {
    // ── ЯДРО СЧЁТА СЕТИ ────────────────────────────────────────────────────
    // acc(n, idx, val, mat, hb, out): out += Σ val[r] · строка mat[idx[r]];
    //   hb — длина строки в байтах (кратна 128), остальное — адреса в памяти;
    // leaky(p, b): p = max(p, 0.1·p) — активация на b байтах.
    // Считает WebAssembly SIMD (по 4 числа за такт); программа собирается
    // здесь же из кодов команд. Нет SIMD в браузере — то же самое на JS.
    function kernel(bytes) {
        const memory = new WebAssembly.Memory({ initial: Math.ceil(bytes / 65536) });
        const f32 = new Float32Array(memory.buffer), i32 = new Int32Array(memory.buffer);
        try {
            const mod = new WebAssembly.Module(simdCode());
            const { acc, leaky } = new WebAssembly.Instance(mod, { m: { m: memory } }).exports;
            return { f32, i32, acc, leaky, simd: true };
        } catch (e) { /* старый браузер */ }
        return { f32, i32, simd: false,
            acc(n, idx, val, mat, hb, out) {
                const h = hb / 4;
                for (let r = 0; r < n; r++) {
                    const x = f32[val / 4 + r], o = mat / 4 + i32[idx / 4 + r] * h, t = out / 4;
                    for (let j = 0; j < h; j++) f32[t + j] += x * f32[o + j];
                }
            },
            leaky(p, b) { for (let i = p / 4; i < (p + b) / 4; i++) if (f32[i] < 0) f32[i] *= 0.1; } };
    }
    function simdCode() {
        const num = (x) => { // LEB128
            const r = [];
            do { r.push((x & 127) | (x > 127 ? 128 : 0)); x >>>= 7; } while (x);
            return r;
        };
        const block = (id, body) => [id, ...num(body.length), ...body];
        const get = (i) => [0x20, i], set = (i) => [0x21, i], cst = (x) => [0x41, ...num(x)];
        const ADD = 0x6a, MUL = 0x6c, LOOP = [0x03, 0x40], END = 0x0b, AGAIN = [0x0d, 0];
        const simd = (op) => [0xfd, ...num(op)], at = (op, off) => [...simd(op), 2, ...num(off)];
        const LOAD = 0, SPLAT = 9, STORE = 11, VADD = 0xe4, VMUL = 0xe6, VMAX = 0xe9;
        const each = (f) => [0, 1, 2, 3, 4, 5, 6, 7].flatMap(f), inc = (i, x) => [...get(i), ...cst(x), ADD, ...set(i)];
        // acc: 0 n, 1 idx, 2 val, 3 mat, 4 hb, 5 out; 6 осталось строк, 7 сдвиг
        // по столбцам, 8 idx, 9 val, 10 строка; 11 — множитель, 12–19 — суммы
        const acc = [2, 5, 0x7f, 9, 0x7b,
            ...LOOP, // столбцы — по 32 числа, суммы держатся в регистрах
            ...each((k) => [...get(5), ...get(7), ADD, ...at(LOAD, k * 16), ...set(12 + k)]),
            ...get(0), ...set(6), ...get(1), ...set(8), ...get(2), ...set(9),
            ...LOOP, // строки
            ...get(9), ...at(SPLAT, 0), ...set(11),
            ...get(3), ...get(7), ADD, ...get(8), 0x28, 2, 0, ...get(4), MUL, ADD, ...set(10),
            ...each((k) => [...get(12 + k), ...get(11), ...get(10), ...at(LOAD, k * 16),
                ...simd(VMUL), ...simd(VADD), ...set(12 + k)]),
            ...inc(8, 4), ...inc(9, 4),
            ...get(6), ...cst(1), 0x6b, 0x22, 6, ...AGAIN, END,
            ...each((k) => [...get(5), ...get(7), ADD, ...get(12 + k), ...at(STORE, k * 16)]),
            ...get(7), ...cst(128), ADD, 0x22, 7, ...get(4), 0x49, ...AGAIN, END, END];
        // leaky: 0 адрес, 1 осталось байт; 2 — число
        const tenth = [...new Uint8Array(new Float32Array([0.1]).buffer)];
        const leaky = [1, 1, 0x7b, ...LOOP,
            ...get(0), ...get(0), ...at(LOAD, 0), 0x22, 2, ...get(2), 0x43, ...tenth, ...simd(0x13),
            ...simd(VMUL), ...simd(VMAX), ...at(STORE, 0), ...inc(0, 16),
            ...get(1), ...cst(16), 0x6b, 0x22, 1, ...AGAIN, END, END];
        const name = (t) => [t.length, ...[...t].map((c) => c.charCodeAt(0))], i32s = (n) => new Array(n).fill(0x7f);
        return new Uint8Array([0, 0x61, 0x73, 0x6d, 1, 0, 0, 0,
            ...block(1, [2, 0x60, 6, ...i32s(6), 0, 0x60, 2, ...i32s(2), 0]),          // виды функций
            ...block(2, [1, ...name("m"), ...name("m"), 2, 0, 1]),                     // память — снаружи
            ...block(3, [2, 0, 1]),
            ...block(7, [2, ...name("acc"), 0, 0, ...name("leaky"), 0, 1]),            // наружу
            ...block(10, [2, ...num(acc.length), ...acc, ...num(leaky.length), ...leaky])]);
    }

    const NS = globalThis.GAME_ARENA = globalThis.GAME_ARENA || {};
    const GRID = 5;
    const ELEMS = ["strength", "growth", "wisdom", "decay", "honor", "time"];
    // чисел на существо (units): атака, жизни, состояния, роль на поле
    const TOK = 27;
    const OUT = 5; // …и на карту вне поля (outs)
    // описание карты числами — чтобы похожие карты и оценивались похоже
    const STATS = 19;
    const DECKK = 4; // вес среднего по колоде (как в обучении)
    // флаги «первый раз за бой» (B.heroFlags): способность уже потрачена.
    // Новый флаг без переобучения сюда не добавлять — сеть его не знает
    const ONCE = ["firstSpell", "delayMinus", "returnPlus", "spellEnergy", "trapEnergy",
        "elementalDraw", "frozenExtra", "mageDouble", "deathReplay", "strReplay",
        "builtGuard", "firstBuilding", "trapEcho", "buildReplay", "skeletonDig",
        "digReward", "discardReplay", "skeletonStrike", "firstDeathHeal", "honorGuard",
        "honorDash", "honorRelay", "firstCard", "speedAtk", "epicDiscount",
        "baseReflect", "trapReplay", "killSnipe", "baseHitBuild", "attackHeal",
        "dmgReturn", "emptyHand"];
    function cardStat(d) {
        const is = (t) => (d.type === t ? 1 : 0), n = (x) => (x === true ? 1 : +x || 0);
        const el = d.elem ? [].concat(d.elem) : [];
        return [(d.cost || 0) / 4, is("unit"), is("building"), is("spell"), is("trap"),
            (d.atk || 0) / 4, (d.hp || 0) / 4, n(d.speed), n(d.delay) / 3, n(d.returnN) / 3,
            d.ability ? 1 : 0, d.multi ? 1 : 0, d.shotDmg ? n(d.shotDmg) / 2 : 0]
            .concat(ELEMS.map((e) => (el.includes(e) ? 1 : 0)));
    }

    // A — контекст арены (arenaCore): живой бой или теневой (aiBrain.js)
    NS.createEval = function createEval(A) {
        const CARDS = A.CARDS;
        const IDS = Object.keys(CARDS), IDX = {};
        IDS.forEach((id, i) => { IDX[id] = i; });
        const { HEROES } = globalThis.GAME_DATA;
        const F = new Float64Array(320), names = [];
        let nf = 0, rec = true; // rec — первый проход: записать имена признаков
        // потолок 120: у разогнанных существ атака и жизни бывают в тысячах
        const P = (name, v) => {
            if (rec) names.push(name);
            F[nf++] = v > 120 ? 120 : v < -120 ? -120 : v;
        };

        // ── быстрый просчёт марша: 3 раунда без новых карт, первым идёт «p»;
        // правила упрощены (урон в лоб, без способностей) ─────────────────
        const cell = new Int16Array(GRID * GRID), RU = [];
        const race = new Float64Array(11);
        function raceSim(B) {
            cell.fill(-1);
            RU.length = 0;
            for (const u of B.units) {
                const d = u.def, isU = d.type === "unit";
                let sp = isU && d.ability !== "coward" ? (d.speed || 0) + (u.spdBonus || 0) : 0;
                if (u.confused > 0 || u.entangle > 0) sp = Math.min(sp, 1);
                RU.push({ s: u.side === "p" ? 0 : 1, r: u.row, c: u.col,
                    a: isU ? u.curAtk || 0 : 0, h: u.hp || 0, sp,
                    fr: u.frozen || 0, en: u.entangle || 0, al: true, done: 0,
                    hit: 0, fd: 0, fk: 0, fx: 0, fb: 0 });
                cell[u.row * GRID + u.col] = RU.length - 1;
            }
            // кто стоит впереди: расстояние до первого врага колонки (fd:
            // рядом — 1, дальше — меньше), убью ли его ударом (fk), убьёт ли
            // он меня (fx), есть ли между нами свой (fb)
            for (const u of RU) {
                const dir = u.s === 0 ? -1 : 1;
                for (let r = u.r + dir, k = 0; r >= 0 && r < GRID; r += dir, k++) {
                    const i = cell[r * GRID + u.c];
                    if (i < 0) continue;
                    const w = RU[i];
                    if (w.s === u.s) { u.fb = 1; continue; }
                    u.fd = 1 - k / 4;
                    u.fk = u.a >= w.h ? 1 : 0;
                    u.fx = w.a >= u.h ? 1 : 0;
                    break;
                }
            }
            let dE = 0, dP = 0, first = 0;
            const bP = B.playerBase, bE = B.enemyBase;
            for (let h = 0; h < 6; h++) {
                const s = h % 2, dir = s === 0 ? -1 : 1;
                for (let k = 0; k < GRID; k++) {
                    const r0 = s === 0 ? k : GRID - 1 - k; // передние — первыми
                    for (let c = 0; c < GRID; c++) {
                        const i = cell[r0 * GRID + c];
                        if (i < 0) continue;
                        const u = RU[i];
                        if (!u.al || u.s !== s || u.done === h + 1 || !u.sp) continue;
                        u.done = h + 1;
                        if (u.fr > 0) { u.fr--; continue; }
                        for (let st = 0; st < u.sp; st++) {
                            const nr = u.r + dir;
                            if (nr < 0 || nr >= GRID) {
                                if (u.en > 0) break;
                                if (s === 0) dE += u.a; else dP += u.a;
                                u.hit = 3 - (h >> 1); // дошёл до базы: 3 — в этом раунде
                                u.al = false; cell[u.r * GRID + u.c] = -1;
                                break;
                            }
                            const j = cell[nr * GRID + c];
                            if (j < 0) {
                                if (u.en > 0) break;
                                cell[u.r * GRID + c] = -1; u.r = nr; cell[nr * GRID + c] = i;
                            } else {
                                const w = RU[j];
                                if (w.s !== s) {
                                    w.h -= u.a;
                                    if (w.h <= 0) { w.al = false; cell[nr * GRID + c] = -1; }
                                }
                                break;
                            }
                        }
                        if (u.en > 0) u.en--;
                    }
                }
                if (!first && s === 0 && dE >= bE) first = h + 1;
                if (!first && s === 1 && dP >= bP) first = h + 1;
                if (s === 1) { race[(h >> 1) * 2] = dE; race[(h >> 1) * 2 + 1] = dP; }
            }
            let ao = 0, ho = 0, aa = 0, ha = 0;
            for (const u of RU) if (u.al) {
                if (u.s === 0) { ao += u.a; ho += u.h; } else { aa += u.a; ha += u.h; }
            }
            race[6] = ao; race[7] = ho; race[8] = aa; race[9] = ha; race[10] = first;
        }

        // ── плотные признаки позиции (o — наблюдатель «p», a — ходящий «e») ──
        const BASE_CAPS = [2, 4, 7, 11, 16, 40];
        const EX = ["cost", "abil", "froz", "pois", "ret", "tok", "abn", "atk4",
            "atk6", "hp6", "bN", "bH", "bC", "bD"];
        const fld = [new Float64Array(15), new Float64Array(15)];
        const ext = [new Float64Array(14), new Float64Array(14)];
        const cols = [new Float64Array(GRID), new Float64Array(GRID)];
        const dl = new Float64Array(9), rt = new Float64Array(6), HC = [];
        function feat(B, second) {
            nf = 0;
            const bo = B.playerBase, ba = B.enemyBase, eo = B.energy, ea = B.eEnergy, T = B.turnNo;
            for (const c of BASE_CAPS) {
                P(rec && "bo" + c, Math.min(bo, c));
                P(rec && "ba" + c, Math.min(ba, c));
            }
            P("T", Math.min(T, 40) / 10); P("T6", Math.min(T, 6));
            P("eo", Math.min(eo, 30)); P("eo4", Math.min(eo, 4)); P("eo9", Math.min(eo, 9));
            P("ea", Math.min(ea, 30)); P("ea4", Math.min(ea, 4)); P("ea9", Math.min(ea, 9));
            const ho = B.hand.length, ha = B.eHand.length;
            P("ho", ho); P("ho2", Math.min(ho, 2)); P("ho4", Math.min(ho, 4));
            P("ha", ha); P("ha2", Math.min(ha, 2)); P("ha4", Math.min(ha, 4));
            P("do", Math.min(B.deck.length, 12)); P("da", Math.min(B.eDeck.length, 12));
            // рука наблюдателя
            let hc = 0, nu = 0, ns = 0, nt = 0, nb = 0, aff = 0, hv = 0;
            for (const id of B.hand) {
                const d = CARDS[id];
                if (!d) continue;
                hc += d.cost || 0;
                if (d.type === "unit") { nu++; hv += (d.atk || 0) + (d.hp || 0); }
                else if (d.type === "spell") ns++;
                else if (d.type === "trap") nt++;
                else nb++;
                if ((d.cost || 0) <= eo + T + 2) aff++;
            }
            P("hcost", hc); P("hu", nu); P("hs", ns); P("ht", nt); P("hb", nb);
            P("haff", aff); P("hstat", hv);
            // поле: существа по расстоянию до чужой базы, постройки, состояния
            for (let s = 0; s < 2; s++) { fld[s].fill(0); ext[s].fill(0); cols[s].fill(0); }
            for (const u of B.units) {
                const s = u.side === "p" ? 0 : 1, d = u.def, x = ext[s], a = fld[s];
                const v = A.aiVal(u), atk = u.curAtk || 0, hp = u.hp || 0;
                if (d.type === "unit") {
                    const ds = s === 0 ? u.row : GRID - 1 - u.row;
                    a[ds] += atk; a[5 + ds] += hp; a[10 + ds] += 1;
                    x[0] += d.cost || 0;
                    x[1] += v - (atk * 1.034 + hp * 0.571); // ценность способностей
                    if (u.frozen > 0 || u.entangle > 0 || u.confused > 0) x[2] += atk + 1;
                    x[3] += u.poison > 0 ? Math.min(hp, u.poison) : 0;
                    if (u.ret > 0) x[4] += 1;
                    if (u.token) x[5] += 1;
                    if (d.ability) x[6] += 1;
                    x[7] += Math.min(atk, 4);
                    x[8] += Math.max(0, atk - 6);
                    x[9] += Math.max(0, hp - 6);
                    cols[s][u.col]++;
                } else {
                    x[10] += 1; x[11] += hp; x[12] += d.cost || 0; x[13] += A.aiDangerBld(d);
                }
            }
            for (let s = 0; s < 2; s++) {
                const t = s ? "a" : "o";
                for (let i = 0; i < GRID; i++) {
                    P(rec && t + "A" + i, fld[s][i]);
                    P(rec && t + "H" + i, fld[s][5 + i]);
                    P(rec && t + "N" + i, fld[s][10 + i]);
                }
                for (let i = 0; i < EX.length; i++) P(rec && t + "_" + EX[i], ext[s][i]);
            }
            let co = 0, ca = 0, free = 0; // колонки: только свои / чужие / пустые
            for (let c = 0; c < GRID; c++) {
                if (cols[0][c] && !cols[1][c]) co++;
                if (cols[1][c] && !cols[0][c]) ca++;
                if (!cols[0][c] && !cols[1][c]) free++;
            }
            P("colO", co); P("colA", ca); P("colF", free);
            P("trO", B.traps.p.length); P("trA", B.traps.e.length);
            let dO = 0, dA = 0, dOc = 0, dAc = 0;
            for (const e of B.delayed.p) { dO++; dOc += (CARDS[e.cardId] || {}).cost || 0; }
            for (const e of B.delayed.e) { dA++; dAc += (CARDS[e.cardId] || {}).cost || 0; }
            P("dlO", dO); P("dlOc", dOc); P("dlA", dA); P("dlAc", dAc);
            // «Сдвиг» по срокам прихода (и запертые: клетку займёт метка
            // раньше или постройка), «Возврат» — по срокам ухода
            for (let s = 0; s < 2; s++) {
                const t = s ? "a" : "o", L = s ? B.delayed.e : B.delayed.p;
                let blk = 0, blc = 0, wt = 0;
                dl.fill(0); rt.fill(0);
                for (let q = 0; q < L.length; q++) {
                    const e = L[q], c = CARDS[e.cardId] || {};
                    const k = e.left <= 1 ? 0 : e.left === 2 ? 3 : 6;
                    let bl = 0;
                    for (let z = 0; z < L.length; z++)
                        if (z !== q && L[z].col === e.col && L[z].row === e.row
                            && (L[z].left < e.left || (L[z].left === e.left && z < q))) bl++;
                    const at = A.unitAt(e.col, e.row);
                    if (at && at.def.type === "building") bl += 2;
                    if (bl) { blk += 1; blc += (c.atk || 0) + (c.hp || 0); continue; }
                    if (at && e.left <= 1) wt += 1;
                    dl[k] += c.atk || 0; dl[k + 1] += c.hp || 0; dl[k + 2] += 1;
                }
                for (const u of B.units) if ((u.side === "p" ? 0 : 1) === s && u.ret > 0) {
                    const k = u.ret <= 1 ? 0 : 3;
                    rt[k] += u.curAtk || 0; rt[k + 1] += u.hp || 0; rt[k + 2] += u.def.cost || 0;
                }
                for (let i = 0; i < 9; i++) P(rec && t + "D" + i, dl[i]);
                for (let i = 0; i < 6; i++) P(rec && t + "R" + i, rt[i]);
                P(rec && t + "Dbl", blk); P(rec && t + "Dbc", blc); P(rec && t + "Dwt", wt);
            }
            // просчёт марша без новых карт: урон базам, остатки, чья победа
            raceSim(B);
            for (let r = 0; r < 3; r++) {
                P(rec && "rE" + r, Math.min(race[r * 2], 25));
                P(rec && "rP" + r, Math.min(race[r * 2 + 1], 25));
                P(rec && "rEk" + r, Math.max(0, ba - race[r * 2]));
                P(rec && "rPk" + r, Math.max(0, bo - race[r * 2 + 1]));
            }
            P("sAo", race[6]); P("sHo", race[7]); P("sAa", race[8]); P("sHa", race[9]);
            for (let i = 1; i <= 6; i++) P(rec && "L" + i, race[10] === i ? 1 : 0);
            // рука на следующий ход: сколько энергии удаётся потратить
            // (hkn — лучшая сумма стоимостей), сколько карт выйдет (hpl),
            // сколько застрянет (hlf), нехватка до ближайшей (hgap), излишек
            const e = Math.min(eo, 30);
            let can = 1, kn = e, left = e, pl = 0, gap = 99;
            HC.length = 0;
            for (const id of B.hand) HC.push(A.effCost(id, "p"));
            HC.sort((x, y) => x - y);
            for (const c of HC) {
                if (c <= e) can |= can << c; else if (c - e < gap) gap = c - e;
                if (c <= left) { left -= c; pl++; } else left = -1;
            }
            while (kn > 0 && !((can >>> kn) & 1)) kn--;
            P("hkn", kn); P("hpl", pl); P("hlf", HC.length - pl);
            P("hgap", gap === 99 ? 0 : Math.min(10, gap)); P("eex", Math.min(15, e - kn));
            const nx = B.nextTurnEnergy, bu = B.scorch && B.scorch.p;
            P("ntO", (nx && nx.p) || 0); P("ntA", (nx && nx.e) || 0);
            let sc = 0;
            if (bu && bu.size) for (const id of B.hand) if (bu.has(id)) sc++;
            P("scO", sc);
            P("dio", Math.min(20, B.discard.length)); P("dia", Math.min(20, B.eDiscard.length));
            // свободные клетки призыва и ближайшее к чужой базе своё существо
            P("zoO", A.freeCells(A.deployRows("p")).length);
            P("zoA", A.freeCells(A.deployRows("e")).length);
            let fo = GRID, fa = GRID;
            for (const u of B.units) if (u.def.type === "unit") {
                if (u.side === "p") fo = Math.min(fo, u.row);
                else fa = Math.min(fa, GRID - 1 - u.row);
            }
            P("fo", fo); P("fa", fa);
            P("sec", second ? 1 : 0); // ходящий — второй в раунде
            // способности героев «первый раз за бой»: что уже потрачено
            const hf = B.heroFlags || {};
            for (const k of ONCE) {
                const v = hf[k];
                P(rec && "o." + k, v ? +v.p : 0); P(rec && "a." + k, v ? +v.e : 0);
            }
            P("o.summon", B.heroFirstSummon === false ? 0 : 1);
            P("a.summon", B.eFirstSummon === false ? 0 : 1);
            for (const [t, side] of [["o", "p"], ["a", "e"]]) {
                const ec = B.elemCounters && B.elemCounters[side]; // «Таннар»
                let full = 0;
                if (ec) for (const k in ec) full += ec[k];
                P(rec && t + ".elem", full);
                const ban = B.costBans && B.costBans[side]; // «Счетовод»
                P(rec && t + ".ban", ban === null || ban === undefined ? 0 : 1);
            }
            rec = false;
            return F;
        }

        // ── существа и карты вне поля ──────────────────────────────────────
        // US: [карта (−1 — неизвестна), сторона 0 наблюдатель/1 ходящий,
        // расстояние до чужой базы, колонка]; UX — TOK чисел на существо
        const NC = IDS.length, MAXU = 40, MAXC = 120;
        const US = new Int32Array(MAXU * 4), UX = new Float32Array(MAXU * TOK);
        const n1 = (x) => (x === true ? 1 : +x || 0);
        const idx = (id) => { const i = IDX[id]; return i === undefined ? -1 : i; };
        let nu = 0, nc = 0;
        function units(B) {
            nu = 0;
            for (const u of B.units) {
                if (nu >= MAXU) break;
                const d = u.def, s = u.side === "p" ? 0 : 1, isU = d.type === "unit";
                let i = nu * 4, k = nu * TOK;
                US[i] = idx(A.cardIdOf(d)); US[i + 1] = s;
                US[i + 2] = s ? GRID - 1 - u.row : u.row; US[i + 3] = u.col;
                UX[k] = Math.min(20, Math.max(0, Math.round(u.curAtk || 0))) / 4;
                UX[k + 1] = Math.min(20, u.hp || 0) / 4;
                UX[k + 2] = n1(u.frozen) + n1(u.entangle) + n1(u.confused); // стоит
                UX[k + 3] = n1(u.ret) / 2;
                UX[k + 4] = Math.min(10, n1(u.poison)) / 3;
                UX[k + 5] = Math.min(8, n1(u.protect)) / 2;
                UX[k + 6] = Math.min(8, n1(u.exhuming)) / 2;
                UX[k + 7] = Math.min(8, n1(u.venom)) / 2;
                UX[k + 8] = Math.min(8, n1(u.berserk)) / 2;
                // щиты; полезные метки; вредные метки
                UX[k + 9] = n1(u.dome) + n1(u.airShield) + n1(u.repair) + n1(u.spellWard);
                UX[k + 10] = n1(u.counterStrike) + n1(u.enchantFire) + n1(u.crushGrant)
                    + n1(u.growOnHitG) + n1(u.genMoveG) + n1(u.vampHpG) + n1(u.flameG)
                    + n1(u.recoilG) + n1(u.guardG) + n1(u.quiverBonus) + n1(u.lightAura)
                    + n1(u.staffRelic) + n1(u.insight);
                UX[k + 11] = n1(u.rot) + n1(u.spores) + n1(u.necroGrow)
                    + n1(u.bubbleBlock) + n1(u.tarMark) + n1(u.atkZero);
                UX[k + 12] = Math.min(8, n1(u.summonN)) / 2;
                UX[k + 13] = u.token ? 1 : 0;
                UX[k + 14] = isU ? 0 : 1;
                UX[k + 15] = isU ? n1(d.speed) + n1(u.spdBonus) : 0;
                UX[k + 16] = (d.cost || 0) / 4;
                UX[k + 17] = u.bornTurn === B.turnNo ? 1 : 0;
                UX[k + 18] = u.relics ? u.relics.length / 4 : 0;
                // судьба в просчёте марша (raceSim, зовётся из feat): жив ли
                // и с чем останется, ударит ли базу и как скоро; кто впереди
                const q = RU[nu];
                UX[k + 19] = q.al ? 1 : 0;
                UX[k + 20] = q.al ? Math.min(20, q.h) / 4 : 0;
                UX[k + 21] = q.hit ? Math.min(20, q.a) / 4 : 0;
                UX[k + 22] = q.hit / 3;
                UX[k + 23] = q.fd;
                UX[k + 24] = q.fk;
                UX[k + 25] = q.fx;
                UX[k + 26] = q.fb;
                nu++;
            }
            return nu;
        }
        // CS: [карта, вид: 0/1 — рука (не по энергии/по энергии), 2 — «Сдвиг»
        // наблюдателя, 3 — «Сдвиг» ходящего, 4 — ловушка наблюдателя,
        // срок «Сдвига» 1..4 (у остальных 0), колонка (−1 — рука), расстояние
        // клетки до чужой базы]
        const CS = new Int32Array(MAXC * OUT);
        const put = (id, kind, left, col, ds) => {
            if (nc >= MAXC) return;
            const i = nc++ * OUT;
            CS[i] = idx(id); CS[i + 1] = kind; CS[i + 2] = left;
            CS[i + 3] = col; CS[i + 4] = Math.max(0, Math.min(GRID - 1, ds));
        };
        function outs(B) {
            nc = 0;
            const e = B.energy;
            for (const id of B.hand) put(id, A.effCost(id, "p") <= e ? 1 : 0, 0, -1, 0);
            for (const d of B.delayed.p) put(d.cardId, 2, Math.max(1, Math.min(4, d.left)), d.col, d.row);
            for (const d of B.delayed.e) put(d.cardId, 3, Math.max(1, Math.min(4, d.left)), d.col, GRID - 1 - d.row);
            for (const t of B.traps.p) { // ловушка на существе — его колонка
                const at = t.unit || t;
                put(A.cardIdOf(t.def), 4, 0, at.col, at.row);
            }
            return nc;
        }

        // Вся колода стороны, где бы её карты ни лежали: её состав — фон
        // оценки. Без него сеть винит карту в слабости колоды: «Сдвиги»
        // бывают у слабых колод — значит, свой «Сдвиг» во вред (W349)
        function deckList(B, side) {
            const p = side === "p", out = [];
            const add = (id) => { const i = IDX[id]; if (i !== undefined) out.push(i); };
            for (const id of p ? B.hand : B.eHand) add(id);
            for (const id of p ? B.deck : B.eDeck) add(id);
            for (const id of p ? B.discard : B.eDiscard) add(id);
            for (const u of B.units) if (u.side === side && !u.token) add(A.cardIdOf(u.def));
            for (const d of B.delayed[side]) if (!d.token) add(d.cardId);
            for (const t of B.traps[side]) add(A.cardIdOf(t.def));
            return out;
        }

        // ── модель ─────────────────────────────────────────────────────────
        // Первый слой — суммы: плотные признаки · D + вклад каждого существа
        // (сначала свой вектор, потом сумма по сторонам и по колонкам) +
        // векторы карт руки, «Сдвигов», ловушек, героев и колод (среднее по
        // картам колоды); затем два слоя.
        // Веса лежат строками base64 (int8/int16 × шаг) — см. unpack.
        // Весь счёт — одно действие kernel.acc: «сумма строк матрицы с
        // весами»; матрицы и рабочие векторы лежат в одной памяти
        let M = null, HO = 0, HA = 0;
        function unpack(p) { // { t: "i8"|"i16", k: шаг, n: [строк, столбцов], d: base64 }
            const s = atob(p.d), raw = new Uint8Array(s.length);
            for (let i = 0; i < s.length; i++) raw[i] = s.charCodeAt(i);
            const a = p.t === "i8" ? new Int8Array(raw.buffer) : new Int16Array(raw.buffer);
            return Float32Array.from(a, (x) => x * p.k);
        }
        function load(model) {
            const W = {};
            for (const k in model.w) W[k] = unpack(model.w[k]);
            const { H1, H2, UD, CD, CH } = model.dims, KIND = 5, n = model.names.length;
            const NM = model.cards.length + 1, NH = model.heroes.length + 1, NR = NC + 1;
            const wide = (x) => Math.ceil(x / 32) * 32; // ядро берёт по 32 числа
            const CW = wide(CH), HW = wide(H2);
            // строки матрицы H (в общий слой) и U (в вектор существа)
            const R = { up: n, c2: n + 2 * UD };
            R.ce = R.c2 + CH;
            R.dl = R.ce + KIND * NR;
            R.oe = R.dl + 8;
            R.ae = R.oe + NH;
            R.b = R.ae + NH;
            R.deck = R.b + 1; // колоды: сторона p, e × наблюдатель, ходящий
            R.de = R.deck + 4; // карта в колоде наблюдателя, ходящего
            R.dr = R.de + 2 * NR; // расстояние клетки «Сдвига» и ловушки
            const Q = { ud: 2 * NR, un: 2 * NR + 2 * GRID };
            // строки матрицы T (в колонку): «Сдвиги» и ловушки — 3 вида × карта,
            // срок, расстояние
            const S = { ct: 0, cl: 3 * NR };
            S.cr = S.cl + 8;
            let size = 0;
            const take = (len) => { const at = size; size += len; return at; };
            const at = { H: take((R.dr + 3 * GRID) * H1), U: take((Q.un + 2 * TOK) * UD),
                T: take((S.cr + 3 * GRID) * CD), C: take((2 * CD + 1) * CW), L: take((H1 + 1) * HW), // c1, l2 и их сдвиги
                h: take(H1), p: take(2 * UD), c: take(GRID * 2 * CD), f: take(wide(UD)),
                t: take(CW), g: take(CW), y: take(HW), idx: take(1024), val: take(1024), one: take(4) };
            const K = kernel(size * 4), f32 = K.f32, i32 = K.i32;
            // векторы карт этого билда: вес по id + вклад описания (cardStat)
            const known = {};
            model.cards.forEach((id, i) => { known[id] = i + 1; }); // 0 — неизвестная
            const cq = new Float32Array(KIND * NR), uq = new Float32Array(2 * NR);
            const rows = (to, row, w, src, src0, cols, count) => {
                for (let r = 0; r < count; r++) f32.set(src.subarray((src0 + r) * cols, (src0 + r + 1) * cols),
                    to + (row + r) * w);
            };
            for (let c = 0; c <= NC; c++) {
                const id = c ? IDS[c - 1] : null, m = (id && known[id]) || 0;
                const st = id ? cardStat(CARDS[id]) : new Array(STATS).fill(0);
                for (let k = 0; k < KIND; k++) {
                    const o = at.H + (R.ce + k * NR + c) * H1;
                    cq[k * NR + c] = W.cq[k * NM + m];
                    for (let j = 0; j < H1; j++) {
                        let x = W.ce[(k * NM + m) * H1 + j];
                        for (let q = 0; q < STATS; q++) if (st[q]) x += st[q] * W.cs[(k * STATS + q) * H1 + j];
                        f32[o + j] = x;
                    }
                }
                for (let k = 0; k < 3; k++) {
                    const o = at.T + (S.ct + k * NR + c) * CD;
                    for (let j = 0; j < CD; j++) {
                        let x = W.ct[(k * NM + m) * CD + j];
                        for (let q = 0; q < STATS; q++) if (st[q]) x += st[q] * W.cu[(k * STATS + q) * CD + j];
                        f32[o + j] = x;
                    }
                }
                for (let s = 0; s < 2; s++) {
                    uq[s * NR + c] = W.uq[s * NM + m];
                    rows(at.U, s * NR + c, UD, W.ue, s * NM + m, UD, 1);
                    const o = at.H + (R.de + s * NR + c) * H1;
                    for (let j = 0; j < H1; j++) {
                        let x = W.de[(s * NM + m) * H1 + j];
                        for (let q = 0; q < STATS; q++) if (st[q]) x += st[q] * W.ds[(s * STATS + q) * H1 + j];
                        f32[o + j] = x;
                    }
                }
            }
            rows(at.H, 0, H1, W.D, 0, H1, n);
            rows(at.H, R.up, H1, W.up, 0, H1, 2 * UD);
            rows(at.H, R.c2, H1, W.c2, 0, H1, CH);
            rows(at.H, R.dl, H1, W.dl, 0, H1, 8);
            rows(at.H, R.oe, H1, W.oe, 0, H1, NH);
            rows(at.H, R.ae, H1, W.ae, 0, H1, NH);
            rows(at.H, R.b, H1, W.Db, 0, H1, 1);
            rows(at.H, R.dr, H1, W.dr, 0, H1, 3 * GRID);
            rows(at.T, S.cl, CD, W.cl, 0, CD, 8);
            rows(at.T, S.cr, CD, W.cr, 0, CD, 3 * GRID);
            rows(at.U, Q.ud, UD, W.ud, 0, UD, 2 * GRID);
            rows(at.U, Q.un, UD, W.un, 0, UD, 2 * TOK);
            // c1 и l2 — транспонированы; последней строкой — сдвиги
            for (let k = 0; k < CH; k++) {
                for (let i = 0; i < 2 * CD; i++) f32[at.C + i * CW + k] = W.c1[k * 2 * CD + i];
                f32[at.C + 2 * CD * CW + k] = W.c1b[k];
            }
            for (let k = 0; k < H2; k++) {
                for (let j = 0; j < H1; j++) f32[at.L + j * HW + k] = W.l2[k * H1 + j];
                f32[at.L + H1 * HW + k] = W.l2b[k];
            }
            f32[at.one] = 1;
            const hero = {};
            model.heroes.forEach((id, i) => { hero[id] = i + 1; });
            if (W.un.length !== 2 * TOK * UD) throw new Error("модель мозга не от этих признаков существ");
            M = { H1, H2, UD, CD, CH, CW, HW, NR, R, Q, S, at, K, f32, i32, n, cq, uq, hero, names: model.names,
                isd: W.isd, v: W.v, b: W.b[0], out: W.out, ok: false };
            heroes(null, null);
        }
        // герои сторон: o — наблюдатель, a — ходящий
        const heroes = (o, a) => { HO = M.hero[o] || 0; HA = M.hero[a] || 0; };
        // колоды сторон — один раз на положение, до просчётов от него
        function decks(B) {
            const { H1, NR, R, at, K, f32, i32 } = M;
            f32.fill(0, at.H + R.deck * H1, at.H + (R.deck + 4) * H1);
            ["p", "e"].forEach((side, i) => {
                const L = deckList(B, side).slice(0, 1000), n = L.length;
                for (let r = 0; r < 2 && n; r++) {
                    for (let k = 0; k < n; k++) {
                        i32[at.idx + k] = R.de + r * NR + L[k] + 1;
                        f32[at.val + k] = DECKK / n;
                    }
                    K.acc(n, at.idx * 4, at.val * 4, at.H * 4, H1 * 4, (at.H + (R.deck + i * 2 + r) * H1) * 4);
                }
            });
        }
        // swapped — наблюдатель сидел в положении decks() на месте «e»
        function value(B, second, swapped = false) {
            feat(B, second);
            if (!M.ok) { // имена известны после первого прохода feat()
                if (names.length !== M.n || names.some((x, i) => x !== M.names[i]))
                    throw new Error("модель мозга не от этих признаков: переобучить (docs/ai_brain.md)");
                M.ok = true;
            }
            const { n, H1, H2, UD, CD, CH, CW, HW, NR, R, Q, S, at, K, f32, i32, cq, uq, isd, v, out } = M;
            const { acc, leaky } = K, I = at.idx, V = at.val;
            let q = M.b, m = 0; // m — сколько строк набрано для ядра
            // существа: свой вектор каждого → суммы по сторонам и колонкам
            units(B);
            f32.fill(0, at.p, at.p + 2 * UD + GRID * 2 * CD); // p и c — подряд
            i32[I] = 0;
            for (let u = 0; u < nu; u++) {
                const s = US[u * 4 + 1], e = s * NR + US[u * 4] + 1, ux = u * TOK, ds = US[u * 4 + 2];
                q += uq[e];
                i32[I] = e;
                f32[V] = 1;
                i32[I + 1] = Q.ud + s * GRID + (ds < 0 ? 0 : ds >= GRID ? GRID - 1 : ds);
                f32[V + 1] = 1;
                m = 2;
                for (let k = 0; k < TOK; k++) {
                    const x = UX[ux + k];
                    if (x === 0) continue;
                    i32[I + m] = Q.un + s * TOK + k;
                    f32[V + m++] = x;
                }
                f32.fill(0, at.f, at.f + UD);
                acc(m, I * 4, V * 4, at.U * 4, UD * 4, at.f * 4);
                leaky(at.f * 4, UD * 4);
                const p = at.p + s * UD, c = at.c + (US[u * 4 + 3] * 2 + s) * CD, f = at.f;
                for (let j = 0; j < UD; j++) f32[p + j] += f32[f + j];
                for (let j = 0; j < CD; j++) f32[c + j] += f32[f + j];
            }
            // «Сдвиги» и свои ловушки — тоже в своих колонках
            outs(B);
            for (let i = 0; i < nc; i++) {
                const o = i * OUT, k = CS[o + 1] - 2;
                if (k < 0) continue;
                i32[I] = S.ct + k * NR + CS[o] + 1;
                i32[I + 1] = S.cr + k * GRID + CS[o + 4];
                f32[V] = f32[V + 1] = 1;
                m = 2;
                if (CS[o + 2]) { i32[I + 2] = S.cl + k * 4 + CS[o + 2] - 1; f32[V + 2] = 1; m = 3; }
                acc(m, I * 4, V * 4, at.T * 4, CD * 4, (at.c + (CS[o + 3] * 2 + (k === 1 ? 1 : 0)) * CD) * 4);
            }
            // колонки: кто против кого стоит (пустая даёт одно и то же)
            f32.fill(0, at.t, at.t + CW);
            for (let g = 0; g < GRID; g++) {
                const c = at.c + g * 2 * CD;
                m = 0;
                for (let i = 0; i < 2 * CD; i++) {
                    const x = f32[c + i];
                    if (x === 0) continue;
                    i32[I + m] = i;
                    f32[V + m++] = x;
                }
                i32[I + m] = 2 * CD;
                f32[V + m++] = 1;
                f32.fill(0, at.g, at.g + CW);
                acc(m, I * 4, V * 4, at.C * 4, CW * 4, at.g * 4);
                leaky(at.g * 4, CW * 4);
                for (let k = 0; k < CH; k++) f32[at.t + k] += f32[at.g + k];
            }
            // общий слой: всё одним сложением строк H
            m = 0;
            const row = (r, x) => { i32[I + m] = r; f32[V + m++] = x; };
            for (let i = 0; i < n; i++) {
                let x = F[i];
                if (x === 0) continue;
                x *= isd[i];
                x = x > 8 ? 8 : x < -8 ? -8 : x;
                q += x * v[i];
                row(i, x);
            }
            for (let i = 0; i < 2 * UD; i++) if (f32[at.p + i] !== 0) row(R.up + i, f32[at.p + i]);
            for (let k = 0; k < CH; k++) row(R.c2 + k, f32[at.t + k]);
            for (let i = 0; i < nc; i++) {
                const o = i * OUT, k = CS[o + 1], e = k * NR + CS[o] + 1, l = CS[o + 2];
                q += cq[e];
                row(R.ce + e, 1);
                if (l) row(R.dl + (k - 2) * 4 + l - 1, 1);
                if (k > 1) row(R.dr + (k - 2) * GRID + CS[o + 4], 1);
            }
            row(R.oe + HO, 1);
            row(R.ae + HA, 1);
            row(R.deck + (swapped ? 2 : 0), 1); // колода наблюдателя…
            row(R.deck + (swapped ? 1 : 3), 1); // …и ходящего
            row(R.b, 1);
            f32.fill(0, at.h, at.h + H1);
            acc(m, I * 4, V * 4, at.H * 4, H1 * 4, at.h * 4);
            leaky(at.h * 4, H1 * 4);
            // второй слой и выход
            m = 0;
            for (let j = 0; j < H1; j++) row(j, f32[at.h + j]);
            row(H1, 1);
            f32.fill(0, at.y, at.y + HW);
            acc(m, I * 4, V * 4, at.L * 4, HW * 4, at.y * 4);
            leaky(at.y * 4, HW * 4);
            for (let k = 0; k < H2; k++) q += f32[at.y + k] * out[k];
            return 1 / (1 + Math.exp(-q));
        }
        return { NC, IDS, TOK, STATS, HEROES: Object.keys(HEROES), names, load, value, heroes, decks, cardStat,
            // для записи обучающих позиций (for_work/ai_smart)
            featRow: (B, second) => Array.from(feat(B, second).subarray(0, nf)),
            unitRows: (B) => { units(B); return { n: nu, s: US.slice(0, nu * 4), x: UX.slice(0, nu * TOK) }; },
            outRows: (B) => { outs(B); return { n: nc, s: CS.slice(0, nc * OUT) }; },
            deckList };
    };
})();
