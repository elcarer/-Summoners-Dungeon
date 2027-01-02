// СЦЕНА «АРЕНА»: бой двух игроков по сети (W446). Оба клиента считают один и
// тот же бой: действия ходящего уходят в журнал матча (netClient.js) и
// исполняются у обоих в одном порядке — в «тишине», когда ничто не едет и не
// ждёт. На время боя на A ставятся подмены (снимает netClose), база о сети не
// знает:
//  • ходящий всегда в кресле «p» (код игрока), соперник — в «e» (ответные
//    выборы решают ветки ИИ); между ходами кресла меняет watchSwap. Экран у
//    каждого свой: viewFlip — ход соперника, моя сторона тогда «e»;
//  • случайность (Math в модулях арены) — от зерна матча и номера действия;
//  • время боя — такты 1/60 с (scheduler, delay, порталы, перелёты), показ —
//    сам по себе;
//  • касания не исполняются сразу, а встают в очередь N.mine.
// Расхождение ловит слепок состояния h в каждой записи: sync → снимок соперника.
// Подробно — docs/online.md.
(function () {
    const NS = globalThis.GAME_ARENA, RM = globalThis.Math;
    const HP = 20;                // жизни базы у обоих, каков бы ни был герой, — как в лиге (юзер, W447)
    const HZ = 60, DT = 1 / HZ;   // такт часов боя
    const BUDGET = 12;            // мс на кадр при быстром доигрывании журнала
    const TURN_S = 75, TURN_MAX = 270, ACT_S = 10, WARN_S = 20, LATE_MAX = 3;
    const AUTO_MAX = 40;          // действий автомата за ход, дальше — сдача
    const EMOTES = 6;
    const DOM = /^(pointer|mouse|touch|key|click)/;
    // выборы в панелях: имя → [панель, вид аргументов]; i целое, I список целых,
    // s сторона, v строка, b да/нет, n null; лишнее (кнопки передают событие) — мимо
    const PICKS = {
        pickDiscard: ["discardPanel", "i"], confirmDrop: ["dropPanel", "I"],
        pickRune: ["runesPanel", "iv"], closeRunesPanel: ["runesPanel", ""],
        pickSeek: ["seekPanel", "i"], finishSeek: ["seekPanel", ""],
        pickDeckPick: ["deckPickPanel", "i"], closeDeckPickPanel: ["deckPickPanel", "b"],
        pickGrimType: ["grimPanel", "v"], closeGrimPanel: ["grimPanel", ""],
        pickMonolith: ["monolithPanel", "i"], closeMonolithPanel: ["monolithPanel", ""],
        stumpShow: ["stumpPanel", "s"], stumpBurn: ["stumpPanel", ""], closeStumpPanel: ["stumpPanel", ""],
        portalTake: ["portalPanel", "v"], closePortalPanel: ["portalPanel", ""],
        pickJourney: ["journeyPanel", "i"], finishJourney: ["journeyPanel", "n"],
        brewShow: ["brewPanel", "s"], pickBrew: ["brewPanel", "i"], closeBrewPanel: ["brewPanel", ""],
        pickExcavate: ["excavatePanel", "i"], closeExcavatePanel: ["excavatePanel", ""],
        pickRaise: ["raisePanel", "i"], closeRaisePanel: ["raisePanel", ""],
        pickCaptivate: ["captivatePanel", "i"], closeCaptivatePanel: ["captivatePanel", ""],
        pickResurrect: ["resurrectPanel", "i"], closeResurrectPanel: ["resurrectPanel", ""],
        pickRitualSummon: ["ritualPanel", "i"], closeRitualPanel: ["ritualPanel", ""],
        pickOgre: ["ogrePanel", "i"], ogreEscape: ["ogrePanel", ""],
        pickTorture: ["torturePanel", "s"], closeTorturePanel: ["torturePanel", ""],
        pickCostBan: ["costBanPanel", "i"], pickForbidden: ["forbiddenPanel", "s"],
        pickMoon: ["moonPanel", "i"], pickDeal: ["dealPanel", "i"], confirmSplit: ["splitPanel", "i"],
        projPanelCast: ["projPanel", "i"], tomeChoose: ["tomePanel", "v"],
        cancelJourneySummon: ["", ""], cancelResurrectSummon: ["", ""],
    };
    const PANELS = [...new Set(Object.values(PICKS).map((p) => p[0]).filter(Boolean))];
    const CACHES = ["__pool", "__pass", "__combos", "__styleCtx", "__stylePick", "__dcCtx", "__comboHoldAge"];
    // местное у каждого клиента — в слепок не идёт (и всё на «__»)
    const SKIP = new Set(["split", "selected", "spellTarget", "swapPick", "tokenPick", "tagPick", "islandPick",
        "hiddenDraw", "flyFrom", "noFlyIn", "taps", "btnTaps", "playLog", "result", "resultBtn", "lossCard",
        "continueAction", "watch", "stopped"]);
    Object.assign(NS.RULES, { HP, HZ, TURN_S, TURN_MAX, ACT_S, LATE_MAX, PICKS });
    const PAIRS = { "growth+strength": "strGro", "honor+wisdom": "honWis", "growth+honor": "groHon",
        "time+wisdom": "wisTim", "decay+time": "timDec", "decay+strength": "decStr" };

    NS.installNet = function installNet(A) {
        with (A) {
            const NET = () => globalThis.GAME_NET, UI = () => globalThis.GAME_UI;
            const base = {}; // прежние функции A
            let N = null;    // всё местное этого боя
            let saved = null, apiEnd = null, ch = null, rs = 0;
            function put(k, v) {
                if (!saved.has(k)) { saved.set(k, Object.getOwnPropertyDescriptor(A, k) || null); base[k] = A[k]; }
                A[k] = v;
            }
            function unput() {
                for (const [k, d] of saved) if (d) Object.defineProperty(A, k, d); else delete A[k];
                saved = null;
                for (const k in base) delete base[k];
            }
            const foeSide = () => (A.viewFlip ? "p" : "e");
            const shown = (k) => (k === "projPanel" || k === "tomePanel" ? root && root[k] : A[k]);
            const panelOpen = () => B.picking || B.discarding || PANELS.some((k) => shown(k));

            // ── случайность: mulberry32 от зерна матча и номера действия ──
            const random = () => {
                rs = (rs + 0x6d2b79f5) | 0;
                let x = RM.imul(rs ^ (rs >>> 15), 1 | rs);
                x = (x + RM.imul(x ^ (x >>> 7), 61 | x)) ^ x;
                return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
            };
            const reseed = (k) => {
                let h = (N.seed + RM.imul(k + 1, 0x9e3779b1)) | 0;
                for (let i = 0; i < 2; i++) h = RM.imul(h ^ (h >>> 16), 0x45d9f3b);
                rs = h ^ (h >>> 16);
            };

            // ── часы боя ──
            const after = (s, cb) => {
                const x = { at: N.now + RM.max(1, RM.ceil(s * HZ - 1e-6)), id: ++N.tid, cb };
                N.timers.push(x);
                return () => { const i = N ? N.timers.indexOf(x) : -1; if (i >= 0) N.timers.splice(i, 1); };
            };
            function tick() { // true — что-то сработало: дать продолжениям async отработать
                N.now += 1;
                let hit = arrivals.some((x) => x.life <= DT) || moves.some((m) => !(m.wait > 0) && m.life <= DT);
                const due = N.timers.filter((x) => x.at <= N.now).sort((x, y) => x.at - y.at || x.id - y.id);
                if (due.length) {
                    hit = true;
                    N.timers = N.timers.filter((x) => x.at > N.now);
                    for (const x of due) x.cb();
                }
                base.arrivalsTick(DT);
                base.movesTick(DT);
                return hit;
            }
            const settle = () => new Promise((r) => { ch.port1.onmessage = () => r(); ch.port2.postMessage(0); });
            const idle = () => B.phase === "player" && !N.intro && !N.gate && !N.timers.length
                && !arrivals.length && !moves.length && !A.paceActive && !A.paceBusy && !A.pacePending;
            async function pump() {
                const n = N, b = B;
                if (!n || n.pumping) return;
                n.pumping = true;
                const t0 = performance.now(), limit = document.hidden ? 200 : BUDGET;
                const spare = () => performance.now() - t0 < limit;
                try {
                    while (N === n && B === b && !b.stopped) {
                        if (n.snap) { adopt(); await settle(); continue; }
                        if (b.phase === "over" && n.quiet) loud();
                        if (idle()) {
                            if (step()) { await settle(); continue; }
                            n.acc = 0;
                            break;
                        }
                        let hit = false;
                        if (n.quiet) { while (!hit && spare()) for (let k = 0; k < 50 && !hit; k++) hit = tick(); }
                        else while (n.acc >= DT && !hit) { n.acc -= DT; hit = tick(); }
                        if (!hit) break;
                        await settle();
                        if (n.quiet && !spare()) break;
                    }
                } catch (e) { console.error("Бой по сети:", e); }
                finally { n.pumping = false; if (N === n) sweep(); }
            }

            // ── слепок состояния ──
            const defId = new Map();
            function pack() {
                if (!defId.size) for (const id of Object.keys(CARDS)) defId.set(CARDS[id], id);
                const units = new Map(B.units.map((u, i) => [u, i]));
                const obj = (v, drop) => {
                    const o = {};
                    for (const k of Object.keys(v).sort()) {
                        if (k === "node" || k.startsWith("__") || (drop && drop.has(k))) continue;
                        const x = enc(v[k]);
                        if (x !== undefined) o[k] = x;
                    }
                    return o;
                };
                const enc = (v) => {
                    if (typeof v === "function") return undefined;
                    if (v === null || typeof v !== "object") return v;
                    if (units.has(v)) return { $u: units.get(v) };
                    if (defId.has(v)) return { $c: defId.get(v) };
                    if (v.__base) return { $d: obj(v), b: defId.get(v.__base) };
                    if (Array.isArray(v)) return v.map((x) => { const y = enc(x); return y === undefined ? null : y; });
                    if (v instanceof Set) return { $s: [...v].map(enc) };
                    if (v instanceof Map) return { $m: [...v].map(([k, x]) => [enc(k), enc(x)]) };
                    if (v.def && v.col !== undefined && v.hp !== undefined) return null; // ушло с поля
                    return obj(v);
                };
                const o = obj(B, SKIP);
                o.units = B.units.map((u) => obj(u));
                return JSON.stringify(o);
            }
            function hash(s) {
                let a = 0x811c9dc5, b = 0x9dc5;
                for (let i = 0; i < s.length; i++) {
                    const c = s.charCodeAt(i);
                    a = RM.imul(a ^ c, 0x01000193);
                    b = RM.imul(b + c, 0x5bd1e995) ^ (b >>> 13);
                }
                return (a >>> 0).toString(16).padStart(8, "0") + (b >>> 0).toString(16).padStart(8, "0");
            }
            function bury() {
                for (const [node, kill] of N.grave.splice(0)) if (!node.destroyed) kill.call(node, { children: true });
            }
            function closePanels() {
                for (const k of PANELS) {
                    const p = shown(k);
                    if (p && !p.destroyed) p.destroy({ children: true });
                    if (k === "projPanel" || k === "tomePanel") { if (root) root[k] = null; } else A[k] = null;
                }
                tokenPanelClose(); tagPanelClose();
                A.dropCtx = null; A.grimStage = null; monolithQueue.length = 0;
                B.picking = B.discarding = false;
            }
            function apply(json) { // чужой снимок — на месте, без перезахода в сцену
                const S = JSON.parse(json), b = B;
                A.paceReset();
                N.timers.length = 0; N.gate = null; N.acc = 0;
                hideEnemyCard(); hoverHideAll();
                if (A.hlClear) A.hlClear();
                for (const f of handFlights) if (f.node && !f.node.destroyed) f.node.destroy({ children: true });
                for (const f of floats) if (!f.node.destroyed) f.node.destroy();
                for (const s of shots) if (s.handle) try { s.handle.stop(); } catch (e) { /* уже погас */ }
                for (const l of [handFlights, handTweens, floats, punches, moves, arrivals, shots]) l.length = 0;
                closePanels();
                N.closing = true; // жетоны сносим по-настоящему
                for (const n of root.unitsLayer.removeChildren()) n.destroy({ children: true });
                bury();
                for (const s of ["p", "e"]) for (const e of b.delayed[s])
                    if (e.node && !e.node.destroyed) e.node.destroy({ children: true });
                N.closing = false;
                const units = S.units.map(() => ({}));
                const obj = (v, o = {}) => { for (const k in v) o[k] = rev(v[k]); return o; };
                const rev = (v) => {
                    if (v === null || typeof v !== "object") return v;
                    if (Array.isArray(v)) return v.map(rev);
                    if ("$u" in v) return units[v.$u] || null;
                    if ("$c" in v) return CARDS[v.$c];
                    if ("$d" in v) return Object.assign(obj(v.$d), { __base: CARDS[v.b] });
                    if ("$s" in v) return new Set(v.$s.map(rev));
                    if ("$m" in v) return new Map(v.$m.map(([k, x]) => [rev(k), rev(x)]));
                    return obj(v);
                };
                for (const k of Object.keys(b)) if (!SKIP.has(k) && !k.startsWith("__") && !(k in S)) delete b[k];
                for (const k in S) if (k !== "units") b[k] = rev(S[k]);
                b.units = S.units.map((s, i) => obj(s, units[i]));
                b.hiddenDraw = 0; b.selected = null; b.spellTarget = false; b.islandPick = false; b.swapPick = null;
                A.viewFlip = b.net.who.p !== N.seat;
                for (const u of b.units) {
                    u.node = makeUnitNode(u);
                    root.unitsLayer.addChild(u.node);
                    A.__drawUnitMarks(u);
                }
                for (const s of ["p", "e"]) for (const e of b.delayed[s]) { e.node = null; delayDrawNode(e); }
                redrawTraps(); redrawFirewalls(); recalcAuras();
                N.handKey = "";
                layoutHand(); redrawHighlight(); refreshHud(); refreshCostBanHud();
                if (hash(pack()) !== hash(json)) console.warn("Бой по сети: снимок лёг неточно");
            }

            // ── журнал: сверка, снимок, очередь ──
            const cut = (d) => ({ f: d.f, a: d.a, ...(d.c ? { c: d.c } : {}) });
            const keep = (s) => { if (!panelOpen()) { N.mark = { act: B.net.act, s }; N.since = []; } };
            function ask() {
                N.frozen = N.asked = true;
                N.asks += 1;
                N.link.push("sync", { act: B.net.act });
                console.warn("Бой по сети: слепки разошлись, действие " + B.net.act);
            }
            function give() { // последняя точка без открытых выборов и всё, что было после неё
                const pend = N.rows.filter((r) => r.k === "act");
                for (const r of N.rows) r.ok = true;
                N.link.push("snap", { act: N.mark.act, s: N.mark.s, since: [...N.since, ...pend.map((r) => cut(r.d))] });
            }
            function adopt() {
                const d = N.snap;
                N.snap = null;
                N.asked = N.frozen = false;
                apply(d.s);
                N.mark = { act: d.act, s: d.s };
                N.since = [];
                N.rows.unshift(...(d.since || []).map((x) => ({ k: "act", ok: true, s: 0, d: x })));
                if (N.rows.length) N.quiet = true;
            }
            const H = {
                row(r) {
                    if (!N || r.q <= N.skip) return;
                    const own = r.s === N.seat;
                    if (r.k === "sync") {
                        if (!N.link) { if (own) N.asked = true; else N.owe = true; return; } // прошлое матча
                        if (own || (N.asked && N.seat !== 1)) return; // просят оба — снимок даёт первый
                        N.asked = N.frozen = false;
                        if (N.mark) give(); else N.owe = true;
                    } else if (r.k === "snap") {
                        if (own || !N.asked) return;
                        N.rows.length = 0; // всё до снимка — уже в нём
                        N.snap = r.d;
                    } else N.rows.push(r);
                },
                over(o) { if (N && !N.over) { N.over = o; N.overAt = performance.now(); } },
                emote(e) { if (N && !N.mute && e >= 0 && e < EMOTES) bubble(false, e); },
                rematch(r) {
                    if (!N) return;
                    if (r.next) { scenes.go("online", { match: r.next }); return; }
                    if (r.ask && !N.foeAsks) { N.foeAsks = true; if (N.panel) result(); }
                },
                state() {},
                fail(code) { if (N && !N.fail) { N.fail = code; N.failAt = performance.now() + 1200; N.frozen = true; } },
            };
            function step() { // в тишине: одно следующее дело; true — было что делать
                const L = N.link && N.link.L, net = B.net;
                if (!L) return false;
                if (!B.picking && !B.discarding) { // ждавшие панели — как в update() базы
                    if (B.ritual && !B.ritual.opened && ritualAfterCast()) return true;
                    if (B.dropPending) { const p = B.dropPending; B.dropPending = null; buildDropPanel(p); return true; }
                }
                if (!N.mark && !panelOpen()) N.mark = { act: net.act, s: pack() };
                if (N.owe && N.mark && L.live) {
                    N.owe = false;
                    if (!N.asked || N.seat === 1) { N.asked = N.frozen = false; give(); }
                }
                if (N.frozen) return false;
                const T0 = net.turns[1] + net.turns[2], check = N.asks <= 6;
                while (N.rows.length) {
                    const r = N.rows[0], d = r.d || {};
                    if (r.k === "act" && ACTS[d.f]) {
                        if (!r.pre) {
                            r.pre = pack();
                            if (!r.ok && check && (r.s !== net.who.p || d.h !== hash(r.pre))) { r.pre = null; ask(); return false; }
                        }
                        if (present(r)) return true; // карта соперника: сперва показать
                        N.rows.shift();
                        keep(r.pre);
                        exec(d, r.s === N.seat || !!r.ok);
                        return true;
                    }
                    if (r.k === "turn") {
                        if (r.s === N.seat) N.turnT = d.t; else N.needPass = false;
                        if (!r.ok && check && d.t === T0 && r.s === net.who.p && d.h !== hash(pack())) { r.ok = true; ask(); return false; }
                    } else if (r.k === "pass" && r.s === N.seat) N.needPass = false;
                    N.rows.shift();
                }
                if (!L.live) return false;
                if (N.quiet) { loud(); return true; }
                if (L.over || N.over || N.done) return false;
                if (N.needPass) { N.needPass = false; N.link.push("pass", { t: T0 }); }
                if (A.viewFlip) return false;
                if (N.turnT !== T0) {
                    N.turnT = T0; N.left = TURN_S; N.spent = 0;
                    N.link.push("turn", { t: T0, h: hash(pack()) });
                }
                if (N.auto && !N.mine.length) {
                    if (++N.autos > AUTO_MAX) { N.auto = false; concede(); return false; }
                    const [f, a] = autoPick();
                    N.mine.push({ f, a });
                }
                for (let d; (d = N.mine.shift());) {
                    if (d.i !== undefined && at(d.c, d.i) < 0) continue; // карты в руке уже нет
                    const s = pack();
                    N.link.push("act", { ...cut(d), h: hash(s) });
                    keep(s);
                    exec(d, true);
                    return true;
                }
                return false;
            }

            // ── исполнение ──
            const at = (c, i) => (B.hand[i] === c ? i : B.hand.indexOf(c));
            const cell = (v) => !!v && Number.isInteger(v.col) && Number.isInteger(v.row)
                && v.col >= 0 && v.col < GRID && v.row >= 0 && v.row < GRID;
            function aim(v) {
                if (!v || typeof v !== "object") return undefined;
                if (v.base) return { base: true };
                if (!cell(v)) return undefined;
                const o = { col: v.col, row: v.row };
                if (v.dir) o.dir = v.dir > 0 ? 1 : -1;
                if (v.tagKey) { o.tagKey = String(v.tagKey); o.mm = v.mm === "min" ? "min" : "max"; }
                if (cell(v.first)) o.first = { col: v.first.col, row: v.first.row };
                return o;
            }
            const clean = (sig, a) => [...sig].map((s, k) => (s === "i" ? a[k] | 0
                : s === "I" ? [...(a[k] || [])].map((x) => x | 0)
                : s === "b" ? !!a[k] : s === "n" ? null
                : s === "s" ? (a[k] === "e" ? "e" : "p")
                : typeof a[k] === "string" ? a[k] : null));
            const ACTS = {
                end(a) {
                    if (B.resurrectSummon) cancelResurrectSummon();
                    const own = B.split;
                    B.split = a[0] | 0;
                    try { apiEnd.call(api); } finally { B.split = own; }
                },
                tap(a, c) {
                    const free = B.journeySummon || B.resurrectSummon;
                    if (a.length < 3) { if (free) base.onCellTap(a[0] | 0, a[1] | 0); return; }
                    const i = at(c, a[2] | 0);
                    if (i < 0 || free) return;
                    B.selected = i;
                    base.onCellTap(a[0] | 0, a[1] | 0);
                    B.selected = null; B.spellTarget = false;
                },
                cast(a, c) { const i = at(c, a[0] | 0); if (i >= 0) base.castSpell(i, aim(a[1])); },
                alt(a, c) { const i = at(c, a[0] | 0); if (i >= 0) base.onCardTap(i); },
                isle(a) {
                    const b = unitAt(a[0], a[1]), u = unitAt(a[2], a[3]);
                    if (b && b.side === "p" && b.def.islandAct && !b.islandUsed
                        && u && u.side === "p" && effCreature(u)) base.islandActivate("p", b, u);
                },
                lab(a) { const b = unitAt(a[0], a[1]); if (b && b.side === "p" && b.def.lab) base.labActivate("p", b); },
                tome(a) { const u = unitAt(a[0], a[1]); if (u) base.tomeStart(u); },
                crypt(a) {
                    const b = unitAt(a[0], a[1]);
                    if (b && b.side === "p" && b.def.cryptPlay && B.discard.length && !B.cryptTaken)
                        base.cryptAutoPlay(B.discard[B.discard.length - 1], a[0], a[1]);
                },
                confirmSplit(a) { A.splitAtk = a[0] | 0; return base.confirmSplit(); },
            };
            for (const [f, [, sig]] of Object.entries(PICKS))
                if (!ACTS[f]) ACTS[f] = (a) => base[f](...clean(sig, a));
            function exec(d, own) {
                const sel = own && B.selected !== null ? B.hand[B.selected] : null;
                bury();
                B.net.act += 1;
                reseed(B.net.act);
                for (const k of CACHES) B[k] = null; // расчёты ИИ — у каждого клиента свои
                N.since.push(cut(d));
                B.selected = null; B.spellTarget = false;
                N.run = true; N.playing = !own;
                try {
                    const r = ACTS[d.f](Array.isArray(d.a) ? d.a : [], d.c);
                    if (r && r.catch) r.catch((e) => console.error("Бой по сети:", JSON.stringify(cut(d)), e));
                } catch (e) { console.error("Бой по сети:", JSON.stringify(cut(d)), e); }
                finally { N.run = N.playing = false; }
                N.left = RM.min(TURN_S, N.left + ACT_S);
                const i = sel && !A.viewFlip && B.phase !== "over" && !panelOpen() ? B.hand.indexOf(sel) : -1;
                if (i >= 0) { // выбранная, пока доигрывалась прошлая, карта остаётся выбранной
                    B.selected = i; B.spellTarget = CARDS[sel].type === "spell";
                    layoutHand(); redrawHighlight(); refreshHud();
                }
                sweep();
            }
            // время вышло: закрыть открытый выбор самым безобидным образом
            function autoPick() {
                const o = A.dropCtx && A.dropCtx.opts;
                if (A.discardPanel) return ["pickDiscard", [B.hand.length - 1]];
                if (A.dropPanel) return ["confirmDrop", [o && o.exactSum ? exact(o) : []]];
                if (A.costBanPanel) return ["pickCostBan", [9]];
                if (A.forbiddenPanel) return ["pickForbidden", [B.playerBase > 3 ? "p" : "e"]];
                if (A.moonPanel) return ["pickMoon", [1]];
                if (A.dealPanel) return ["pickDeal", [1]];
                if (A.splitPanel) return ["confirmSplit", [A.splitAtk]];
                if (A.grimPanel && A.grimStage === "type") return ["pickGrimType", ["unit"]];
                for (const [f, [k, sig]] of Object.entries(PICKS))
                    if (k && shown(k) && /^(close|finish)|Escape$/.test(f)) return [f, clean(sig, [true])];
                return ["end", [B.split]]; // «Проекцию» и «Фолиант» закроет смена хода
            }
            function exact(o) {
                const ids = altCostSubset(B.hand.filter((_, i) => i !== o.excludeIdx), "", o.exactSum) || [], out = [];
                for (const id of ids) out.push(B.hand.findIndex((x, k) => x === id && k !== o.excludeIdx && !out.includes(k)));
                return out;
            }
            function swapSeats() {
                const b = B, net = b.net, own = !A.viewFlip;
                b.watch = net;
                try { watchSwap(); } finally { b.watch = null; }
                [net.who.p, net.who.e] = [net.who.e, net.who.p];
                [b.pendingDiscard, net.pendOther] = [net.pendOther, b.pendingDiscard];
                b.elemDisc = null;
                N.mine.length = 0; N.auto = false; N.autos = 0; N.needPass = own; N.left = TURN_S; N.spent = 0; N.handKey = "";
                if (drag) { window.removeEventListener("pointerup", endCardDrag); drag = null; }
                layoutHand(); refreshHud(); redrawHighlight();
            }

            // ── показ карты соперника: лицом слева, полёт к цели, потом розыгрыш ──
            function present(r) {
                const d = r.d, def = CARDS[d.c], a = d.a || [];
                if (r.shown || N.quiet || r.ok || r.s === N.seat || !def || !["tap", "cast", "crypt"].includes(d.f)) return false;
                r.shown = true;
                if (def.type === "trap") showEnemyBack(); else showEnemyCard(d.c);
                const g = d.f === "cast" ? aim(a[1]) : d.f === "tap" ? aim({ col: a[0], row: a[1] }) : null;
                N.gate = { t: N.rows.length > 2 ? 0.3 : 0.95, max: 4,
                    to: !g ? null : g.base ? (A.viewFlip ? { x: 239, y: 778 } : { x: 962, y: 47 }) : cellXY(g.col, g.row) };
                return true;
            }
            function gateTick(dt) {
                const g = N.gate;
                if (!g) return;
                g.max -= dt;
                if (!g.fly && (g.t -= dt) <= 0) {
                    g.fly = true;
                    enemyFlyCard(g.to || { x: 960, y: 430 }, g.to ? {} : { s: 0.42, a1: 0 }).then(() => { g.done = true; });
                }
                if (g.done || g.max <= 0) { hideEnemyCard(); N.gate = null; }
            }

            // ── вид: свой низ экрана при любом ходящем ──
            const seen = (fn) => { const v = N.view; N.view = true; try { return fn(); } finally { if (N) N.view = v; } };
            function asMe(fn, more) { // в ход соперника показать мою руку кодом игрока
                if (!A.viewFlip || N.view) return fn();
                const b = B, old = {}, set = { phase: b.phase === "player" ? "enemy" : b.phase, hand: b.eHand, energy: b.eEnergy,
                    scorch: { p: b.scorch.e, e: b.scorch.p }, traps: { p: b.traps.e, e: b.traps.p },
                    selected: null, spellTarget: false, journeySummon: null, resurrectSummon: null, swapPick: null,
                    tokenPick: null, tagPick: null, islandPick: false, ...more };
                for (const k in set) { old[k] = b[k]; b[k] = set[k]; }
                try { return seen(fn); } finally { for (const k in old) b[k] = old[k]; }
            }
            function calm(fn) { // «player» соперника для моего HUD — чужой ход
                if (!A.viewFlip || B.phase !== "player") return fn();
                const b = B, s = b.selected, p = b.spellTarget;
                b.phase = "enemy"; b.selected = null; b.spellTarget = false;
                try { return fn(); } finally { b.phase = "player"; b.selected = s; b.spellTarget = p; }
            }
            function veil(list, traps) { // сброс соперника: взведённые ловушки не выдаём
                if (!traps.length) return list;
                const out = [...list];
                for (const tr of traps) { const i = out.lastIndexOf(cardIdOf(tr.def)); if (i >= 0) out.splice(i, 1); }
                return out;
            }
            const withWatch = (w, fn) => { const b = B; b.watch = w; try { return fn(); } finally { b.watch = null; } };
            function sweep() { // панели соперника построены, но не видны
                if (!root || !B || !A.viewFlip) return;
                for (const k of PANELS) { const p = shown(k); if (p && !p.destroyed && p.visible) { p.visible = false; p.eventMode = "none"; } }
            }
            function loud() { // журнал догнали — снова показываем
                N.quiet = false;
                if (N.curtain) { N.curtain.destroy({ children: true }); N.curtain = null; }
                N.handKey = "";
                B.noFlyIn = true;
                layoutHand(); redrawHighlight(); refreshHud();
                B.noFlyIn = false;
                if (B.phase !== "over") banner(t("arena.yourTurn"));
            }

            // ── касания ──
            // логика боя идёт только внутри pump — остальное принёс игрок
            const byHand = () => !N.run && !N.closing && (N.user || !N.pumping || DOM.test((globalThis.event || {}).type || ""));
            const ours = () => !A.viewFlip && !!N.link && N.link.L.live && !N.quiet && !N.frozen && !N.intro
                && !N.auto && !N.done && !N.over && B.phase !== "over";
            const free = () => ours() && B.phase === "player" && !B.discarding && !B.picking;
            function queue(d) {
                if (d.i !== undefined && N.mine.some((m) => m.i === d.i)) return; // эта карта уже в очереди
                N.late = 0;
                N.mine.push(d);
            }

            function install() {
                const M = N.M, mine = N.seat === 1 ? M.i1 : M.i2, foe = N.seat === 1 ? M.i2 : M.i1;
                const math = Object.create(RM);
                math.random = random;
                put("G", duelG({ heroId: mine.h }));
                put("Math", math);
                put("scheduler", { after, update() {} });
                put("delay", (s) => new Promise((r) => after(s, r)));
                put("animK", () => 2 / 3);
                put("turbo", () => N.quiet);
                put("flying", (u) => moves.find((m) => m.u === u));
                put("arrivalsTick", () => {});
                put("movesTick", () => { for (const m of moves) if (!(m.wait > 0) && !m.node.destroyed) base.moveDraw(m, N.acc); });
                put("moveDraw", A.moveDraw); // только чтобы base.moveDraw был
                for (const k of ["brainWarm", "brainAhead", "snapshotWatch"]) put(k, () => {});
                put("medalOpen", () => false);
                // exit() зовёт снимок первым делом (B.stopped уже стоит), beforeunload — при живом бое
                put("snapshotBattle", () => { if (B && B.stopped) N.closing = true; });
                put("makeUnitNode", (u) => { // узел живёт до следующего действия: его судьба не зависит от показа
                    const node = base.makeUnitNode(u), kill = node.destroy;
                    node.destroy = function (...a) {
                        if (!N || N.closing) { kill.apply(this, a); return; }
                        if (this.parent) this.parent.removeChild(this);
                        this.visible = false;
                        N.grave.push([this, kill]);
                    };
                    return node;
                });
                // ход
                put("playerTurnStart", () => {
                    const net = B.net;
                    B.turnNo = net.turns[net.who.p]; // номер СВОЕГО хода: база прибавит единицу
                    net.turns[net.who.p] += 1;
                    return base.playerTurnStart();
                });
                put("enemyTurnAfterPause", async () => {
                    const b = B;
                    if (!b || b.stopped || b.phase === "over") return;
                    b.phase = "anim";
                    refreshHud();
                    await delay(0.5 / animK());
                    if (B !== b || b.stopped || b.phase === "over") return;
                    cryptRefund("p"); portalRefund("p");
                    b.selected = null; b.spellTarget = false; b.islandPick = false;
                    tokenPanelClose(); tagPanelClose(); projPanelClose(); tomePanelClose();
                    swapSeats();
                    await playerTurnStart();
                });
                put("spheresTotal", () => (N.view ? B.net.turns[N.seat] + 3 : base.spheresTotal()));
                put("finish", (victory) => {
                    if (B.phase === "over") return;
                    B.phase = "over"; B.spellTarget = false; B.selected = null;
                    N.done = victory ? B.net.who.p : B.net.who.e;
                    N.mine.length = 0;
                    refreshHud();
                });
                // герои и рубашки
                put("heroDefOf", (side) => (B && B.net ? HEROES[B.net.seats[side === "e" ? "e" : "p"]] || null : null));
                put("playerBackTex", () => UI().backTexOf(HEROES[mine.h].elems));
                put("enemyBackTex", () => UI().backTexOf(HEROES[foe.h].elems));
                // рука и полёты карт
                put("effCost", (id, side = "p", target) => base.effCost(id, N.view && side === "p" ? "e" : side, target));
                put("handSide", () => (A.viewFlip ? "e" : "p"));
                put("handAnchor", (s, w) => base.handAnchor(N.view ? s : lowSide(s) ? "p" : "e", w));
                put("markFlyFrom", (id, s, w) => { if (lowSide(s)) base.markFlyFrom(id, s, w); });
                put("shownHandCount", () => (A.viewFlip ? B.eHand : B.hand).length - (B.hiddenDraw || 0));
                put("handNode", (i) => (A.viewFlip && !N.view && !N.sweep ? null : base.handNode(i)));
                put("handCardCenter", (i) => (A.viewFlip && !N.view ? { x: 430, y: 420 } : base.handCardCenter(i)));
                put("discardHandDraw", (side, ...a) => {
                    const d = N.disc, s = N.sweep;
                    N.disc = side; N.sweep = side === A.handSide();
                    try { return base.discardHandDraw(side, ...a); } finally { N.disc = d; N.sweep = s; }
                });
                put("flyToDiscard", (id, from, burn = false, side = "p") => {
                    if (N.quiet) return;
                    if (lowSide(side)) seen(() => base.flyToDiscard(id, from, burn, "p"));
                    else if (!N.playing) A.flyEnemyDiscard(null, 0, side);
                });
                const DISC = { low: { x: 302, y: 931 }, top: { x: 1810, y: 149 } }, DECK = { low: { x: 114, y: 934 }, top: { x: 1630, y: 149 } };
                put("flyEnemyDiscard", (from, delay = 0, side) => {
                    if (N.quiet || !root || !root.cardFxLayer || B.stopped) return;
                    const low = lowSide(side || N.disc || "e"), to = low ? DISC.low : DISC.top;
                    const f = from || (low ? { x: 960 + (RM.random() - 0.5) * 300, y: 960 }
                        : { x: 1520 + (RM.random() - 0.5) * 70, y: 185 + (RM.random() - 0.5) * 24 });
                    const node = new PIXI.Sprite(uiTex(low ? playerBackTex() : enemyBackTex()));
                    node.anchor.set(0.5); node.position.set(f.x, f.y); node.rotation = 0.3; node.scale.set(0.74); node.eventMode = "none";
                    handFlight(node, { target: () => to, r: 0.42, s: 0.72, arc: 70, life: 0.42 / animK(), delay: delay / animK(), a1: 1 });
                });
                put("flyReshuffle", (side, n) => {
                    if (N.quiet || !root || !root.cardFxLayer || B.stopped || !(n > 0)) return;
                    const k = lowSide(side) ? "low" : "top", from = DISC[k], to = DECK[k];
                    for (let j = 0; j < RM.min(n, 6); j++) {
                        const node = new PIXI.Container(), spr = new PIXI.Sprite(uiTex(k === "low" ? playerBackTex() : enemyBackTex()));
                        spr.anchor.set(0.5); spr.scale.set(0.74); node.addChild(spr);
                        node.position.set(from.x + (RM.random() - 0.5) * 16, from.y + (RM.random() - 0.5) * 10);
                        node.rotation = 0.42;
                        handFlight(node, { target: () => to, r: k === "low" ? -0.55 : 0.55, s: 0.74, arc: 90,
                            life: 0.4 / animK(), delay: j * 0.06 / animK(), a1: 0 });
                    }
                });
                put("animateDraw", (side, drawn, from) => {
                    const n = drawn.length;
                    if (N.quiet || !lowSide(side)) { // рубашка к руке соперника; drawCards прятал их как мои
                        if (side === "p") B.hiddenDraw = RM.max(0, (B.hiddenDraw || 0) - n);
                        if (!N.quiet) seen(() => base.animateDraw("e", drawn, from));
                    } else if (side === "p") base.animateDraw("p", drawn, from);
                    else { B.hiddenDraw = (B.hiddenDraw || 0) + n; asMe(() => base.animateDraw("p", drawn, from)); }
                });
                put("layoutHand", () => {
                    if (N.quiet || !root || !root.cardsLayer) return;
                    if (!A.viewFlip || N.view) { N.handKey = ""; base.layoutHand(); return; }
                    const k = JSON.stringify([B.eHand, [...B.scorch.e], B.hiddenDraw || 0, B.brewCasts, B.eEnergy, B.costBans]);
                    if (k === N.handKey) return; // чужие действия мою руку не дёргают
                    asMe(() => base.layoutHand());
                    N.handKey = k;
                });
                put("hoverCard", (i, on) => asMe(() => base.hoverCard(i, on),
                    { phase: B.phase === "over" ? "over" : "player", discarding: false, picking: false }));
                for (const k of ["refreshSlider", "updateEnergyHint", "playerTrapAtPoint"]) put(k, (...a) => asMe(() => base[k](...a)));
                // HUD
                put("refreshHud", () => {
                    if (N.quiet || !root || !root.hud) return;
                    const b = B, k = A.viewFlip ? "discard" : "eDiscard", real = b[k];
                    b[k] = veil(real, b.traps[foeSide()]);
                    try { calm(() => base.refreshHud()); } finally { b[k] = real; }
                    root.hud.userData.eDiscardCnt.text = String(real.length);
                });
                put("redrawHighlight", () => { if (!N.quiet) calm(() => base.redrawHighlight()); });
                put("refreshSliderMode", () => calm(() => base.refreshSliderMode()));
                put("refreshBelt", () => { const u = root && root.hud && root.hud.userData; if (u && u.belt) u.belt.visible = false; });
                put("refreshElemHud", (list) => withWatch({ seats: { p: "P" }, top: A.viewFlip ? "P" : "E", low: A.viewFlip ? "E" : "P" },
                    () => base.refreshElemHud(list)));
                put("logPlay", (...a) => withWatch(B.net, () => base.logPlay(...a))); // стороны журнала — места на экране
                put("turnDimTick", (dt) => {
                    const b = B, s = b.turnSide;
                    b.turnSide = A.viewFlip ? "e" : "p";
                    try { base.turnDimTick(dt); } finally { b.turnSide = s; }
                });
                put("banner", (text) => {
                    if (!N.quiet) base.banner(A.viewFlip && text === t("arena.yourTurn") ? t("arena.enemyTurn") : text);
                });
                put("buildHud", () => {
                    const s = B.net.seats;
                    return withWatch({ seats: s, top: A.viewFlip ? s.p : s.e, low: A.viewFlip ? s.e : s.p }, () => base.buildHud());
                });
                put("watchHud", (c) => netHud(c, mine, foe));
                put("openOverlay", (name) => {
                    if (overlay || name === "equip" || name === "edeck" || N.done || N.over) return;
                    if (name === "settings") { duelSettings(concede); return; }
                    const b = B, old = { discarding: b.discarding, deck: b.deck, eDeck: b.eDeck, discard: b.discard, eDiscard: b.eDiscard, playLog: b.playLog };
                    const foeDisc = veil(A.viewFlip ? b.discard : b.eDiscard, b.traps[foeSide()]);
                    if (A.viewFlip) Object.assign(b, { discarding: false, deck: old.eDeck, eDeck: old.deck, discard: old.eDiscard });
                    b.eDiscard = foeDisc;
                    b.playLog = old.playLog.filter((e) => e.side !== "e" || e.kind !== "play" || (CARDS[e.cardId] || {}).type !== "trap");
                    try { base.openOverlay(name); } finally { Object.assign(b, old); }
                });
                // касания
                put("startCardDrag", (i, e) => { if (ours()) base.startCardDrag(i, e); });
                put("sliderGrab", (e) => { if (!A.viewFlip) base.sliderGrab(e); });
                put("onCardTap", (i) => {
                    if (!byHand()) return base.onCardTap(i);
                    if (!free()) return;
                    const id = B.hand[i], def = CARDS[id];
                    if (def && def.flyAltCost && !(drag && drag.moved) && !B.journeySummon && !costBanned(id) && B.energy < effCost(id)) {
                        if (altCostSubset(B.hand, id, def.cost || 0)) queue({ f: "alt", a: [i], c: id, i });
                        return;
                    }
                    return base.onCardTap(i); // выбор местный; заклинание без цели перехватит castSpell
                });
                put("onCellTap", (c, r) => {
                    if (!byHand()) return base.onCellTap(c, r);
                    if (!free()) return;
                    const pend = B.journeySummon || B.resurrectSummon;
                    if (pend) {
                        if (summonRows("p", CARDS[pend]).includes(r) && !unitAt(c, r) && !bubbleBlocked("p", pend)
                            && !N.mine.length) queue({ f: "tap", a: [c, r], c: pend });
                        return;
                    }
                    const i = B.selected, id = i === null ? null : B.hand[i];
                    if (i === null || B.spellTarget || costBanned(id)) return base.onCellTap(c, r); // вложенное перехватится
                    if (CARDS[id].type === "unit" && bubbleBlocked("p", id)) { const p = cellXY(c, r); floatText(p.x, p.y - 60, "✕", 0x8cd0ef); }
                    else if (canDropAt(i, c, r)) queue({ f: "tap", a: [c, r, i], c: id, i });
                    deselect();
                });
                put("castSpell", (i, target) => {
                    if (!byHand()) return base.castSpell(i, target);
                    const id = B.hand[i], def = CARDS[id];
                    if (!free() || !def || def.type !== "spell" || costBanned(id) || effCost(id, "p", target) > B.energy) return false;
                    queue({ f: "cast", a: [i, aim(target) || null], c: id, i });
                    deselect(); layoutHand();
                    return true;
                });
                put("islandActivate", (side, b, u) => {
                    if (!byHand()) return base.islandActivate(side, b, u);
                    B.islandPick = false; redrawHighlight();
                    if (free() && b && u) queue({ f: "isle", a: [b.col, b.row, u.col, u.row] });
                });
                put("labActivate", (side, b) => { if (!byHand()) return base.labActivate(side, b); if (free() && !N.mine.length) queue({ f: "lab", a: [b.col, b.row] }); });
                put("tomeStart", (u) => { if (!byHand()) return base.tomeStart(u); if (free() && !N.mine.length) queue({ f: "tome", a: [u.col, u.row] }); });
                put("cryptAutoPlay", (id, c, r) => { if (!byHand()) return base.cryptAutoPlay(id, c, r); if (free() && !N.mine.length) queue({ f: "crypt", a: [c, r], c: id }); });
                for (const [f, [k, sig]] of Object.entries(PICKS)) put(f, (...a) => {
                    if (!byHand()) return base[f](...a);
                    const on = k ? shown(k) : f === "cancelJourneySummon" ? B.journeySummon : B.resurrectSummon;
                    if (ours() && on && !N.mine.length) queue({ f, a: f === "confirmSplit" ? [A.splitAtk] : clean(sig, a) });
                });
                apiEnd = api.endTurn;
                api.endTurn = () => {
                    if (!byHand()) return apiEnd.call(api);
                    if (!free() || N.mine.some((m) => m.f === "end")) return;
                    queue({ f: "end", a: [B.split] });
                    deselect();
                };
                api.net = { // пробы
                    info: () => N && { seat: N.seat, act: B.net.act, turns: { ...B.net.turns }, who: { ...B.net.who }, flip: A.viewFlip,
                        phase: B.phase, idle: idle(), quiet: N.quiet, live: !!(N.link && N.link.L.live), frozen: N.frozen, asks: N.asks,
                        rows: N.rows.length, mine: N.mine.length, left: N.left, late: N.late, done: N.done, over: N.over, panel: panelOpen() },
                    speed: 1, state: () => pack(), hash: () => hash(pack()),
                    clock(s) { N.left = s; }, // сколько секунд осталось на ход
                    auto() { const [f, a] = autoPick(); queue({ f, a }); },
                    picks: () => Object.entries(PICKS).filter(([, p]) => p[0] && shown(p[0])).map(([f, p]) => [f, p[1]]),
                    do(f, a = []) { N.user = true; try { return f === "endTurn" ? api.endTurn() : A[f](...a); } finally { if (N) N.user = false; } },
                };
            }

            // ── общее с боем против бота (arenaBot.js) ──
            // G на время боя: забег, добыча, снаряжение и сохранения не участвуют
            A.duelG = (own) => Object.create(G, Object.getOwnPropertyDescriptors({
                equip: globalThis.GAME_EQUIP.fresh(), dungeon: null, world: {}, run: null,
                activeEnemy: null, draftBattle: false, draft: null, worldFrom: false, watch: null,
                battle: null, battleSave: null, sliderHintDone: true, live: false,
                saveRun() {}, persistMeta() {}, loseCard: () => null, captureHero: () => false, gainCard() {}, ...own,
            }));
            A.duelElem = (id) => { // поле боя — по стихиям героя
                const e = (HEROES[id] && HEROES[id].elems) || ["strength"];
                return e.length === 1 ? e[0] : e.length > 2 ? "multi6" : PAIRS[[...e].sort().join("+")] || e[0];
            };
            A.duelHud = (c) => { // снаряжения и подсказок забега здесь нет
                const u = c.userData;
                for (const x of [u.equipBtn, u.belt, u.sliderHint]) if (x) { x.visible = false; x.eventMode = "none"; }
                return c;
            };
            // настройки посреди боя: «Назад» и «Сдаться»
            A.duelSettings = (concede) => {
                const node = new PIXI.Container();
                node.eventMode = "static";
                const dim = new PIXI.Graphics().rect(-3000, -2000, 7920, 5080).fill({ color: 0x000000, alpha: 0.72 });
                dim.eventMode = "static";
                node.addChild(dim);
                const panel = globalThis.GAME_SETTINGS_SCENE.buildPanel(ctx, { onBack: closeOverlay,
                    onConcede: () => { closeOverlay(); concede(); } });
                panel.applySound();
                node.addChild(panel.node);
                root.addChild(node);
                overlay = { name: "settings", node, grid: null, pane: null, panel };
            };
            // окно итога. win: true | false | null (без итога), why — чем кончился
            // бой, more — строка ниже, btns — [надпись, действие] слева направо
            A.duelResult = ({ win, why, more, btns, sound }) => {
                if (overlay) closeOverlay();
                if (sound) { sfx(win ? "lvlUp" : "die"); fxEvent(win ? "victory" : "defeat", { x: 960, y: A.viewFlip ? 520 : 430 }); }
                const node = new PIXI.Container();
                node.eventMode = "static";
                node.addChild(new PIXI.Graphics().rect(-3000, -2000, 7920, 5080).fill({ color: 0x000000, alpha: 0.6 }));
                const board = new PIXI.Sprite(uiTex("panel_allert.png"));
                board.anchor.set(0.5); board.scale.set(2.025); board.position.set(960, 450);
                node.addChild(board);
                const line = (s, y, size, fill) => {
                    const x = T(s, size, fill, { stroke: { color: 0x1c1207, width: 6 }, align: "center", wordWrap: true, wordWrapWidth: 410 });
                    x.anchor.set(0.5); x.position.set(960, y); x.eventMode = "none";
                    node.addChild(x);
                };
                line(win === null ? t("online.noResult") : t(win ? "arena.victory" : "arena.defeat"), 388, 58, win ? 0xffe9b0 : 0xff8f6e);
                line(why, 456, 24, 0xf3e6c2);
                if (more) line(more, 510, 30, 0xffe2a8);
                const nodes = btns.map(([label, onTap], i) => node.addChild(UI().button(ctx, { tex: "button_menu.png",
                    label: label.toUpperCase(), x: btns.length > 1 ? 810 + i * 300 : 960, y: 662, scale: 1, fontSize: 36, onTap })));
                root.addChild(node);
                return { node, btns: nodes };
            };

            // ── вход и выход ──
            A.netOpen = function netOpen(payload) {
                if (N) A.netClose();
                const M = payload.net, log = M.log || [], p = M.i1, e = M.i2;
                let k = log.length - 1;
                while (k >= 0 && log[k].k !== "snap") k--; // последний снимок — начало отсчёта
                ch = ch || new MessageChannel();
                saved = new Map();
                N = {
                    M, seat: M.seat, seed: Number(M.seed) | 0, link: null, off: null,
                    now: 0, tid: 0, timers: [], acc: 0, pumping: false,
                    run: true, // стартовые эффекты боя (enter) — не касания; снимет netStart
                    user: false, closing: false, view: false, playing: false, disc: null, sweep: false,
                    rows: [], mine: [], since: [], mark: null, grave: [],
                    start: k >= 0 ? log[k].d : null, skip: k >= 0 ? log[k].q : 0, snap: null,
                    asked: false, owe: false, frozen: false, asks: 0,
                    quiet: k >= 0 || log.filter((r) => r.k === "act").length > 3, handKey: "", curtain: null,
                    intro: false, gate: null, needPass: false, turnT: 0,
                    left: TURN_S, spent: 0, late: 0, auto: false, autos: 0, claimAt: 0, reportAt: 0,
                    done: 0, over: null, overAt: 0, panel: null, panelOf: "", re: "", foeAsks: false,
                    hud: null, menu: null, bub: [null, null], mute: false, sayAt: 0,
                    fail: "", failAt: 0, title: document.title,
                };
                install();
                if (A.aiWSync) A.aiWSync(true);
                reseed(0);
                return { flip: N.seat !== 1, hp: HP,
                    enc: { elem: duelElem(N.seed & 1 ? p.h : e.h), hero: e.h, baseHp: HP },
                    p: { hero: p.h, cards: p.c }, e: { hero: e.h, cards: e.c },
                    state: (deck) => ({ seats: { p: p.h, e: e.h }, who: { p: 1, e: 2 }, turns: { 1: 1, 2: 0 },
                        pDeckBase: deck, holdOther: null, pendOther: 0, act: 0 }) };
            };
            A.netStart = function netStart() {
                const n = N, M = n.M;
                n.run = false;
                n.off = NET().every(beat);
                n.link = NET().openMatch(M, H);
                if (n.start) n.snap = n.start;
                if (n.quiet) {
                    const c = n.curtain = new PIXI.Container();
                    c.eventMode = "static";
                    c.addChild(new PIXI.Graphics().rect(-3000, -2000, 7920, 5080).fill({ color: 0x0b0a10 }));
                    const s = T(t("online.back"), 44, 0xffe2a8);
                    s.anchor.set(0.5); s.position.set(960, 520);
                    c.addChild(s);
                    ctx.ui.addChild(c);
                    return;
                }
                const mine = n.seat === 1 ? M.i1 : M.i2, foe = n.seat === 1 ? M.i2 : M.i1;
                n.intro = true;
                startVsIntro(HEROES[mine.h], HEROES[foe.h], null, () => {
                    if (N !== n) return;
                    n.intro = false;
                    banner(t("arena.yourTurn"));
                });
                const L = vsState() && vsState().layer;
                if (L) for (const [card, who] of [[L.heroCard, mine], [L.enemyCard, foe]]) { // имена под картами
                    const s = T(who.n, 24, 0xffe2a8, { stroke: { color: 0x1c1207, width: 5 } });
                    s.anchor.set(0.5, 0); s.position.set(0, 176);
                    card.addChild(s);
                }
            };
            A.netClose = function netClose() {
                const n = N;
                if (!n) return;
                n.closing = true;
                if (n.off) n.off();
                if (n.link) n.link.close();
                if (n.curtain && !n.curtain.destroyed) n.curtain.destroy({ children: true });
                bury();
                document.title = n.title;
                api.endTurn = apiEnd;
                delete api.net;
                unput();
                N = null;
            };

            // ── кадр ──
            const rate = () => (N.intro ? 1 : RM.min(2, RM.max(1, ((G.settings && G.settings.animSpeed) ?? 6) / 6))
                * (document.hidden || N.rows.length > 1 ? 4 : N.mine.length ? 2 : 1) * api.net.speed);
            function frame(raw) {
                const n = N, dt = RM.min(0.25, raw) * rate();
                sweep();
                n.acc = RM.min(1, n.acc + dt);
                if (!n.quiet) frameStep({ deltaMS: dt * 1000, deltaTime: dt * 60, elapsedMS: dt * 1000 });
                if (N !== n) return;
                gateTick(dt);
                clock(raw);
                hudTick(raw);
                if (N === n) pump();
            }
            A.netUpdate = function netUpdate(ticker) {
                const n = N;
                if (!n) return;
                frame(ticker.deltaMS / 1000);
                if (N !== n || !root || n.quiet) return;
                const b = B, old = [b.phase, b.picking, b.discarding];
                if (A.viewFlip) { if (b.phase !== "over") b.phase = "enemy"; b.picking = b.discarding = false; } // Escape — моим окнам
                n.user = true;
                try { updateInput(); }
                finally { n.user = false; if (A.viewFlip && B === b) [b.phase, b.picking, b.discarding] = old; }
            };
            function clock(raw) {
                if (N.quiet || N.intro || N.done || N.over || N.frozen) return;
                if (!A.viewFlip) N.spent += raw;
                if (!idle() || N.mine.length || N.rows.length) return;
                N.left -= raw;
                if (A.viewFlip || N.auto || (N.left > 0 && N.spent < TURN_MAX)) return;
                N.late += 1;
                if (N.late >= LATE_MAX) concede(); else N.auto = true;
            }
            const concede = () => { N.link.ask("sd_concede").catch(() => {}); };
            function beat() { // 4 раза в секунду, в скрытой вкладке тоже
                const n = N, now = performance.now();
                if (!n || !B || !root) return;
                if (document.hidden) frame(0.25);
                if (N !== n) return;
                document.title = document.hidden && !A.viewFlip && !n.done && !n.over ? "● " + t("arena.yourTurn") : n.title;
                if (n.fail && now > n.failAt) { scenes.go("online", n.fail === "twin" ? { note: "twin" } : { match: n.M.id, fail: n.fail }); return; }
                const L = n.link && n.link.L;
                if (!L || L.over) return;
                if (n.done) {
                    if (now > n.reportAt) { n.reportAt = now + 5000; n.link.ask("sd_finish", { p_winner: n.done }).catch(() => {}); }
                } else if (L.live && now > n.claimAt && (L.away > 62 || (L.actor !== n.seat && L.idle > 155))) {
                    n.claimAt = now + 6000;
                    n.link.ask("sd_claim").catch(() => {});
                }
            }

            // ── имена, часы, связь, фразы, итог ──
            function netHud(c, mine, foe) {
                const u = duelHud(c).userData;
                if (u.banT) u.banT.y = 150;
                const lab = (s, x, y, size, fill, ax, ay) => {
                    const o = T(s, size, fill, { stroke: { color: 0x1c1207, width: 6 } });
                    o.anchor.set(ax, ay); o.position.set(x, y); o.eventMode = "none";
                    c.addChild(o);
                    return o;
                };
                const low = (u.elemHuds || []).some((w) => w.half === "low"); // ряд счётчиков Таннара — над картой героя
                const h = N.hud = { me: lab(mine.n, 25, low ? 452 : 538, 28, 0xb9d8ff, 0, 1), foe: lab(foe.n, 962, 70, 28, 0xffb0a0, 0.5, 0),
                    state: lab("", 960, 122, 24, 0xffe2a8, 0.5, 0.5), clock: lab("", 1552, 1032, 30, 0xffe2a8, 0.5, 0.5) };
                UI().fit(h.foe, 400, 14); UI().fit(h.me, 420, 14);
                c.addChild(UI().chip(ctx, { label: t("online.phrases"), x: 172, y: 34, w: 132, h: 44, onTap: phrases }));
            }
            function hudTick(raw) {
                const h = N.hud, L = N.link && N.link.L;
                if (!h || !L || !root) return;
                const set = (o, s) => { if (o.text !== s) o.text = s; };
                const foeTurn = A.viewFlip, left = RM.max(0, RM.ceil(N.left));
                set(h.state, N.fail ? t("online.fail") : N.frozen ? t("online.syncing") : L.lost ? t("online.lost")
                    : N.done || N.over ? "" : L.away > 15 ? t("online.away", { n: RM.max(0, 60 - RM.round(L.away)) })
                    : foeTurn && idle() && panelOpen() ? t("online.picks") : foeTurn && left <= WARN_S ? "⏳ " + left : "");
                set(h.clock, !foeTurn && !N.done && !N.over && !N.intro && left <= 30 ? String(left) : "");
                h.clock.style.fill = left <= WARN_S ? 0xff7c6a : 0xffe2a8;
                N.bub.forEach((b, i) => {
                    if (!b) return;
                    b.t -= raw;
                    b.node.alpha = RM.max(0, RM.min(1, b.t / 0.4));
                    if (b.t <= 0) { b.node.destroy({ children: true }); N.bub[i] = null; }
                });
                // итог: досчитали сами или матч закрыл сервер (сдача, уход, время)
                const o = N.over, ready = o && (o.reason !== "base" || B.phase === "over" || performance.now() - N.overAt > 15000);
                if (ready && B.phase !== "over") { B.phase = "over"; closePanels(); refreshHud(); }
                const key = ready ? "over" : N.done ? "done" : "";
                if (key && N.panelOf !== key) { N.panelOf = key; result(); }
            }
            function bubble(low, e) {
                if (!root || !root.hud) return;
                const i = low ? 0 : 1, s = T(t("online.emote." + e), 28, 0x2a1c10), c = new PIXI.Container();
                if (N.bub[i]) N.bub[i].node.destroy({ children: true });
                const w = s.width + 44;
                c.addChild(new PIXI.Graphics().roundRect(0, 0, w, 54, 16).fill({ color: 0xf3e6c2 }).stroke({ width: 3, color: 0x6b5c40 }), s);
                s.position.set(22, 10);
                c.position.set(low ? 190 : 1720 - w, low ? 590 : 330);
                c.eventMode = "none";
                root.hud.addChild(c);
                N.bub[i] = { node: c, t: 3.5 };
            }
            function phrases() {
                if (N.menu) { N.menu.destroy({ children: true }); N.menu = null; return; }
                const c = N.menu = new PIXI.Container();
                const add = (label, i, onTap, active) => c.addChild(UI().chip(ctx, { label, x: 172, y: 90 + i * 52, w: 260, h: 46, active, onTap }));
                for (let i = 0; i < EMOTES; i++) add(t("online.emote." + i), i, () => { phrases(); say(i); });
                add(t("online.mute"), EMOTES, () => { N.mute = !N.mute; phrases(); }, N.mute);
                root.addChild(c);
            }
            function say(i) {
                const now = performance.now();
                if (now < N.sayAt || N.done || N.over) return;
                N.sayAt = now + 2000;
                bubble(true, i);
                N.link.ask("sd_emote", { p_e: i }).catch(() => {});
            }
            function result() {
                const o = N.over, M = N.M, who = o ? o.winner : N.done, win = who ? who === N.seat : null, rank = M.mode === "ranked";
                if (N.menu) phrases();
                const sound = !N.panel;
                if (N.panel && !N.panel.destroyed) N.panel.destroy({ children: true });
                const again = [t(N.re === "wait" ? "online.rematchWait" : N.foeAsks ? "online.rematchYes" : "online.rematch"), () => {
                    if (N.re) return;
                    const n = N;
                    n.re = "wait"; result();
                    n.link.ask("sd_rematch").then((r) => {
                        if (N !== n) return;
                        if (r.match) scenes.go("online", { match: r.match });
                        else if (r.err) { n.re = ""; result(); }
                    }, () => { if (N === n) { n.re = ""; result(); } });
                }];
                const p = duelResult({ win, sound,
                    why: o ? t("online.reason." + o.reason + (who ? win ? ".win" : ".lose" : "")) : t("online.confirming"),
                    more: o && rank ? t("online.ratingNow", { r: o.rating, d: (o.delta >= 0 ? "+" : "−") + RM.abs(o.delta || 0) }) : "",
                    btns: [...(rank ? [] : [again]), [t("online.toLobby"), () => scenes.go("online")]] });
                N.panel = p.node;
                B.resultBtn = p.btns[p.btns.length - 1];
            }
        }
    };
})();
