// СЦЕНА «АРЕНА»: сохранение и восстановление боя (W140, просил юзер).
// Выход из боя («В главное меню»), закрытие страницы и «Сохранить/Загрузить»
// не сбрасывают бой: снапшот логического состояния пишется в сейв забега
// (G.battleSave → sd_run), и при возврате в игру бой продолжается с того же
// места. W266: бой Арены столиц (зритель) пишется в сейв каждый полуход
// (snapshotWatch) и продолжается с начала прерванного полухода.
// Восстановление ТИХОЕ — без прибытийных эффектов addUnit/armTrap:
// юниты собираются как простые объекты (makeUnitNode рисует жетон по hp/atk),
// ловушки/значки «Сдвига»/стена костров — простые записи + штатные redraw.
// Модуль только вешает функции на общий контекст A (см. arenaCore.js);
// внутри установщика — with (A), поэтому тела видят общие имена как раньше.
(function () {
    globalThis.GAME_ARENA.installSave = function installSave(A) {
        with (A) {

            // ── Реплейсер JSON: def → id карты (неизвестный деф жетона —
            // целым клоном), узлы PIXI и функции — вырез, Set → {__set}.
            // Ссылка trap.unit → {__uref:[col,row]} — на восстановлении
            // юнит ищется по клетке ─────────────────────────────────────
            A.__snapReplacer = function (key, val) {
                if (val === undefined || typeof val === "function"
                    || typeof val === "symbol") return undefined;
                if (val instanceof Set) return { __set: [...val] };
                // W277: Map (B.flyFrom — откуда прилетит вернувшаяся в руку
                // карта) JSON пишет как {} — поднятый бой падал на .set()
                if (val instanceof Map) return { __map: [...val] };
                if (val === null || typeof val !== "object") return val;
                if (key === "def") {
                    const id = A.cardIdOf(val);
                    if (id) return id;
                    // жетон с дефом вне каталога (задел): деф — простые данные
                    return { __def: JSON.parse(JSON.stringify(val, A.__snapReplacer)) };
                }
                if (key === "node") return undefined; // жетон юнита/значок сдвига
                if (key === "unit" && val.def) // ловушка на существе
                    return { __uref: [val.col, val.row] };
                if (val.destroyed !== undefined || val.anchor
                    || val.texture || val.animations || val.frame) return undefined;
                return val;
            };
            // Обратная ветка: {__set} → Set, {__map} → Map, {__def} → объект,
            // массивы/объекты
            A.__snapRevive = function (v) {
                if (v === null || typeof v !== "object") return v;
                if (v.__set) return new Set(v.__set);
                if (v.__map) return new Map(v.__map.map((e) => [e[0], A.__snapRevive(e[1])]));
                if (v.__def) return A.__snapRevive(v.__def);
                if (Array.isArray(v)) return v.map(A.__snapRevive);
                const o = {};
                for (const k in v) o[k] = A.__snapRevive(v[k]);
                return o;
            };

            // ── Снапшот боя в G.battleSave (+ сейв забега). Зовётся из
            // exit() арены и из beforeunload. Бой завершён — снапшот не
            // нужен (итог уже в забеге) ─────────────────────────────────
            A.snapshotBattle = function snapshotBattle() {
                if (!B || B.phase === "over") { G.battleSave = null; return; }
                // бой Арены (зритель) снимается сам каждый полуход
                // (snapshotWatch, W266) — на выходе/F5 снимок не трогаем:
                // «Продолжить» вернёт начало прерванного полухода
                if (B.watch) return;
                // открытые панели выбора — по семантике Escape: выбор
                // отменяется, карта/эффект возвращаются (то же, что клик
                // «назад»); снапшот снимается с уже отменённого состояния
                if (A.paceReset) A.paceReset(); // W381: незавершённые тики брошены
                if (deckPickPanel) closeDeckPickPanel(true); // W235: остаток — в колоду
                if (journeyPanel) finishJourney(null);
                if (stumpPanel) closeStumpPanel();
                if (brewPanel) closeBrewPanel();
                if (raisePanel) closeRaisePanel();
                if (torturePanel) closeTorturePanel();
                if (captivatePanel) closeCaptivatePanel();
                if (resurrectPanel) closeResurrectPanel();
                if (ritualPanel) closeRitualPanel();
                if (costBanPanel) closeCostBanPanel(); // W347: выбор числа переживёт снимок (costBanPick)
                B.ritual = null; // «Обряд перемен»: недоделанный выбор отменён
                if (seekPanel) finishSeek();
                if (grimPanel) closeGrimPanel();
                if (runesPanel) closeRunesPanel();
                if (discardPanel) closeDiscardPanel();
                if (monolithPanel) closeMonolithPanel();
                if (excavatePanel) closeExcavatePanel();
                if (moonPanel) closeMoonPanel();
                if (dealPanel) closeDealPanel(); // dec329: сделка не переживает снимок
                if (portalPanel) closePortalPanel();
                if (dropPanel) closeDropPanel();
                tokenPanelClose(); tagPanelClose(); projPanelClose();
                tomePanelClose(); // «Живой фолиант»: выбор действия отменён
                if (overlay) closeOverlay();
                B.selected = null;
                B.spellTarget = false;
                B.islandPick = false;
                // W381: очередь паузы (тики массового урона) в снимок не идёт
                // — снимок снимается в руке/конце паузы, очередь при
                // восстановлении начинается пустой
                if (A.paceReset) A.paceReset();
                drag = null;
                const snap = {
                    v: 1, // версия формата снапшота
                    encId: B.encId,
                    worldFrom: !!G.worldFrom,
                    draftBattle: !!G.draftBattle,
                    draft: G.draftBattle && G.draft
                        ? JSON.parse(JSON.stringify(G.draft)) : null,
                    activeEnemy: G.activeEnemy
                        ? JSON.parse(JSON.stringify(G.activeEnemy)) : null,
                    mid: B.phase === "enemy" ? "enemy"
                        : B.phase === "anim" ? "playerAnim" : "player",
                    B: JSON.parse(JSON.stringify(B, A.__snapReplacer)),
                };
                G.battleSave = snap;
                if (G.saveRun && G.live) G.saveRun(); // диск в sync: «Продолжить» видит бой
            };

            // ── W266 (юзер): бой Арены столиц (зритель, arenaWatch.js) —
            // снимок в сейв КАЖДЫЙ полуход, между полуходами (watchLoop:
            // прошлый полуход доигран целиком, кресла — как после него).
            // Закрыл игру, видя, что фаворит проигрывает, — «Продолжить»
            // вернёт этот же бой с начала этого полухода, а очередь этапа
            // со ставкой (G.watch) — тоже в сейве: фаворита не переставить.
            // На выходе/F5 бой Арены отдельно не снимается — правда только
            // в снимке полухода. Кэши ИИ полухода (их всё равно гасит
            // watchSwap) в сейв не идут. watch — номер боя в очереди этапа
            const WATCH_DROP = new Set(["__pool", "__pass", "__combos",
                "__styleCtx", "__stylePick", "__dcCtx"]);
            const watchReplacer = (k, v) => (WATCH_DROP.has(k) ? undefined
                : A.__snapReplacer(k, v));
            A.snapshotWatch = function snapshotWatch() {
                if (!B || !B.watch || B.phase === "over" || !G.watch) return;
                G.battleSave = { v: 1, mid: "watch", watch: G.watch.i, encId: B.encId,
                    B: JSON.parse(JSON.stringify(B, watchReplacer)) };
                if (G.saveRun && G.live) G.saveRun();
            };

            // ── Восстановление: перезапись логики снапшотом + тихая
            // сборка жетонов/ловушек/значков и возобновление полухода.
            // Зовётся из enter() арены после дефолтного B и buildArenaRoot
            A.applyBattleSnapshot = function applyBattleSnapshot(snap) {
                const S = snap.B;
                // 1) скаляры и коллекции карт: всё, кроме структурных
                for (const k in S) {
                    if (k === "units" || k === "traps" || k === "delayed"
                        || k === "firewalls") continue;
                    B[k] = A.__snapRevive(S[k]);
                }
                // снапшот снимался ПОСЛЕ exit() c B.stopped = true —
                // восстановленный бой жив: все async-потоки (aiPlay,
                // playerTurnStart) глядят на этот флаг
                B.stopped = false;
                // W266: бой Арены — вид по креслам снимка (ходящий прошлого
                // полухода сидел в «e»): жетоны, ловушки и значки ниже
                // рисуются уже в нём (vRow/lowSide читают A.viewFlip)
                const watch = snap.mid === "watch" && !!B.watch;
                if (watch) A.viewFlip = B.watch.seats.p !== B.watch.low;
                // 2) юниты: простые объекты + жетон без портала (виден сразу);
                // hp/curAtk на момент снапшота — makeUnitNode пишет их в цифры
                B.units = (S.units || []).map((ru) => {
                    const def = typeof ru.def === "string" ? CARDS[ru.def]
                        : A.__snapRevive(ru.def);
                    const u = { side: ru.side, def, col: ru.col, row: ru.row };
                    for (const k in ru) {
                        if (k === "side" || k === "def" || k === "col"
                            || k === "row" || k === "node") continue;
                        u[k] = A.__snapRevive(ru[k]);
                    }
                    u.node = makeUnitNode(u);
                    root.unitsLayer.addChild(u.node); // явлен: без портала и punch
                    return u;
                });
                // 3) ловушки: деф по id, «руна на существе» — по клетке;
                // then redrawTraps() перерисует «?» на поле
                for (const side of ["p", "e"]) {
                    B.traps[side] = ((S.traps && S.traps[side]) || []).map((t) => ({
                        def: typeof t.def === "string" ? CARDS[t.def]
                            : A.__snapRevive(t.def),
                        col: t.col, row: t.row,
                        unit: t.unit && t.unit.__uref
                            ? unitAt(t.unit.__uref[0], t.unit.__uref[1]) : null,
                        ret: t.ret || 0,
                    }));
                }
                redrawTraps();
                // 4) значки «Сдвига»: записи с node: null — delayDrawNode рисует
                B.delayed = { p: [], e: [] };
                for (const side of ["p", "e"]) {
                    for (const e of (S.delayed && S.delayed[side]) || []) {
                        const entry = { side: side === "p" ? "p" : "e",
                            cardId: e.cardId, col: e.col, row: e.row,
                            left: e.left, token: !!e.token,
                            directPlay: !!e.directPlay,
                            skipDelayCurse: !!e.skipDelayCurse, node: null };
                        B.delayed[side].push(entry);
                        delayDrawNode(entry);
                    }
                }
                // 5) «Стена костров» — простые записи + перерисовка огня
                B.firewalls = (S.firewalls || []).map((f) => ({ ...f }));
                redrawFirewalls();
                // 6) метки статусов на жетонах (frozenMark и т.д. — бейджи);
                // ауры пересчитывает recalcAuras (hp/curAtk сводятся сами)
                for (const u of B.units) A.__drawUnitMarks(u);
                recalcAuras();
                layoutHand();
                redrawHighlight();
                refreshHud();
                if (A.refreshCostBanHud) refreshCostBanHud(); // W347: строка запрета
                // 7) возобновление полухода: чей был — тот и доигрывается.
                // W266: бой Арены — прерванный полуход заново, с его начала
                // (шторка/промотка — как были, без заставки VS)
                if (watch) {
                    A.watchResume();
                    return;
                }
                if (snap.mid === "enemy") {
                    banner(t("arena.enemyTurn"));
                    A.enemyResume();
                } else if (snap.mid === "playerAnim") {
                    // выход пришёлся на марш игрока: доигрываем марш —
                    // частично ушедшие юниты продолжат с текущих клеток
                    (async () => {
                        await marchSide("p");
                        if (B.stopped || B.phase === "over") return;
                        returnTick("p");
                        B.phase = "player";
                        layoutHand();
                        redrawHighlight();
                        refreshHud();
                        if (A.refreshCostBanHud) refreshCostBanHud();
                        banner(t("arena.yourTurn"));
                        if (B.costBanPick) openCostBanPanel();
                        else A.medalOpen(); // W264: недобранный выбор Медальона
                    })();
                } else {
                    banner(t("arena.yourTurn"));
                    if (B.costBanPick) openCostBanPanel();
                    else A.medalOpen(); // W264: выход пришёлся на выбор Медальона
                }
            };

            // Возобновление хода врага: розыгрыши руки (aiPlay) и хвост хода.
            // aiPlay каждый раз решает заново по текущему столу — сыгранные
            // до выхода карты в руке не лежат, повторов нет
            A.enemyResume = function enemyResume() {
                (async () => {
                    if (B.stopped || B.phase === "over") return;
                    await aiPlay();
                    if (B.stopped || B.phase === "over") return;
                    await enemyTurnTail();
                })();
            };

            // ── Перерисовка меток статусов на восстановленном жетоне:
            // бейджи создаются заново по флагам юнита (значения уже в них),
            // без игровых побочек add*-функций ────────────────────────────
            A.__drawUnitMarks = function __drawUnitMarks(u) {
                if (!u.node) return;
                const badge = (name, key, x, y, txt = "") => {
                    if (u.node.getChildByName(name)) return;
                    const mark = markNode(name, key, x, y, txt); // W248: спрайт
                    u.node.addChild(mark);
                    return mark;
                };
                if (u.spores) badge("sporeMark", "spores", -36, -54);
                if (u.frozen > 0) badge("frozenMark", "frozen", 0, -88,
                    u.frozen > 1 ? String(u.frozen) : "");
                if (u.venom > 0) badge("venomMark", "venom", 18, -66, String(u.venom));
                if (u.poison > 0) badge("poisonMark", "poison", -18, -66, String(u.poison));
                if (u.entangle > 0) badge("entangleMark", "entangle", -36, -66,
                    String(u.entangle));
                // W260: место — как у addBerserk (было 36,−66 — на метке
                // «Выкапывания» справа), число — значение «Берсерка»
                if (u.berserk > 0) badge("berserkMark", "berserk", -36, -54,
                    String(u.berserk));
                if (u.confused > 0) badge("confuseMark", "confuse", -36, -54,
                    String(u.confused));
                if (u.spellWard) badge("wardMark", "ward", 36, -54);
                if (u.staffRelic) badge("staffMark", "staff", 0, -54);
                if (u.enchantFire) badge("enchMark", "ench", 18, -54);
                if (u.insight) badge("insightMark", "insight", 36, -54); // «Прозрение» (wis344)
                if (u.elemWrath) badge("elemWrathMark", "wrath", 36, -54); // «Гнев стихий» (all325)
                if (u.counterStrike) badge("counterMark", "counter", -36, -54); // «Контрудар» (hon335)
                // W348: эти метки после подъёма сейва пропадали (эффект жил,
                // значка не было): аура света, купол, ремонт, некроз, нарост,
                // «Призыв N». Эффекты с key в EFFECT_MARKS рисует syncFxMarks
                if (u.lightAura) badge("auraMark", "aura", -36, -54);
                if (u.dome) badge("domeMark", "dome", -36, -54);
                if (u.repair) badge("repairMark", "repair", -36, -54);
                if (u.rot) badge("rotMark", "rot", -36, -54);
                if (u.necroGrow > 0) badge("necroGrowMark", "necro", -54, -54,
                    String(u.necroGrow));
                if (u.summonN !== undefined && u.summonN !== null) summonMarkDraw(u);
                // значениями из юнита — штатные рисовалки (без побочек)
                refreshProtectMark(u);
                updateExhumingMark(u);
                if (u.ret > 0) returnMarkDraw(u);
            };
        }
    };
})();
