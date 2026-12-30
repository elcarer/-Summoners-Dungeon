// СЦЕНА «АРЕНА»: стоимость карт и способности героев.
// Модуль только вешает функции/состояние на общий контекст A (см. arenaCore.js);
// внутри установщика — with (A), поэтому тела видят общие имена как раньше.
(function () {
    globalThis.GAME_ARENA.installCards = function installCards(A) {
        with (A) {
            A.goblinDiscount = function goblinDiscount(side) {
                return B.units.some((u) => u.side === side && u.def.leaderAura) ? 1 : 0;
            };
            // ── Стихии карты (W279) — для шестицветных карт и их подсчётов.
            // Используются ТОЛЬКО базовые шесть стихий; мульти-карты дают
            // все свои стихии (двухцвет/трёхцвет/шестицвет), жетоны с
            // составным elem (strGro и т.п.) — стихии по elem.
            const BASE_ELEMS = ["strength", "growth", "wisdom", "time", "honor", "decay"];
            const ELEM_PARTS = {
                strGro: ["strength", "growth"],
                groHon: ["growth", "honor"],
                honWis: ["honor", "wisdom"],
                wisTim: ["wisdom", "time"],
                timDec: ["time", "decay"],
                decStr: ["decay", "strength"],
                groWisDec: ["growth", "wisdom", "decay"],
                strTimHon: ["strength", "time", "honor"],
                multi6: BASE_ELEMS,
            };
            A.defElems = function defElems(def) {
                if (!def) return [];
                if (def.multi && def.multi.length) return def.multi;
                if (BASE_ELEMS.includes(def.elem)) return [def.elem];
                return ELEM_PARTS[def.elem] || [];
            };
            A.elemCountOf = function elemCountOf(def) {
                return A.defElems(def).length;
            };
            // Разные стихии ДРУГИХ существ и построек на поле боя (обе
            // стороны; для «Всецветного духа» all321). Сам «кроме» исключён;
            // максимум шесть — по числу стихий в игре
            A.fieldElemCount = function fieldElemCount(except) {
                const seen = {};
                let n = 0;
                for (const u of B.units) {
                    if (u === except) continue;
                    if (u.def.type !== "unit" && u.def.type !== "building") continue;
                    for (const e of A.defElems(u.def)) {
                        if (seen[e]) continue;
                        seen[e] = 1;
                        if (++n >= BASE_ELEMS.length) return BASE_ELEMS.length;
                    }
                }
                return n;
            };
            // Разные стихии ДРУГИХ карт в списке (ids): «Круговорот энергии»
            // all323 (рука) и «Все знания» all324 (сброс). Мульти-карты дают
            // все свои стихии (defElems). skipId — сама разрешаемая карта:
            // пропускается ОДНА её копия (в руке она ещё лежит, при повторе
            // может лежать и в сбросе). Максимум шесть — по числу стихий.
            A.cardsElemCount = function cardsElemCount(ids, skipId) {
                const seen = {};
                let n = 0, skipped = false;
                for (const id of ids) {
                    if (!skipped && id === skipId) { skipped = true; continue; }
                    const def = CARDS[id];
                    if (!def) continue;
                    for (const e of A.defElems(def)) {
                        if (seen[e]) continue;
                        seen[e] = 1;
                        if (++n >= BASE_ELEMS.length) return BASE_ELEMS.length;
                    }
                }
                return n;
            };
            A.effCost = function effCost(cardId, side = "p", target = null) {
                const def = CARDS[cardId];
                if (!def) return 0;
                // «Визуализатор» (wt278, W81): пока его постройка жива на
                // стороне, карты владельца играются БЕЗ траты энергии —
                // постройка платит за каждый розыгрыш 1 жизнью (тик в
                // notePlay — общая точка розыгрышей обеих сторон). Гейт
                // здесь покрывает и цену в руке, и расчёты ИИ, и «пул»
                // заклинаний «Древомощи»/«Высокой мощности»
                if (B && B.units.some((u) => u.side === side
                    && u.def.type === "building" && u.def.visualizer
                    && B.units.includes(u))) return 0;
                // «Мастер порталов» (tim231): карта, взятая с верха колоды
                // его способностью, разыгрывается без траты энергии, пока
                // лежит в руке владельца (не разыгранная — вернётся на
                // верх колоды portalRefund-ом в начале хода противника)
                if (B) {
                    const free = side === "p" ? B.pPortalFree : B.ePortalFree;
                    if (free === cardId
                        && (side === "p" ? B.hand : B.eHand).includes(cardId)) return 0;
                }
                let d = isGoblin(def) && B ? goblinDiscount(side) : 0;
                // «Мастер холода» (wisMaster): заклинания стихии «Мудрость»
                // ценой 4 стоят на 1 энергию меньше (способность обеих сторон)
                if (def.type === "spell" && def.elem === "wisdom" && def.cost === 4) {
                    const hd = heroAbilityDef(side, "wis4SpellDiscount");
                    if (hd) d += hd.abilityVal || 1;
                }
                // «Акралон» (мировой босс, W136): в начале хода владельца
                // случайно выбранная стихия (roll в upkeep, метка
                // B.elemDisc[side] {turn, elem}) — карты ЭТОЙ стихии,
                // включая мультицветные с ней, дешевле на abilityVal.
                // Метка сравнивается с текущим turnNo: чужой/прошлый ход
                // скидки не даёт
                if (B) {
                    const ed = B.elemDisc && B.elemDisc[side];
                    if (ed && ed.turn === B.turnNo) {
                        const hit = def.elem === ed.elem
                            || (def.multi && def.multi.includes(ed.elem));
                        if (hit) {
                            const hd = heroAbilityDef(side, "turnElemDiscount");
                            if (hd) d += hd.abilityVal || 1;
                        }
                    }
                }
                // «Город мудрости» (wisCity): ПЕРВАЯ за ход постройка
                // стороны стоит на 1 энергию дешевле (W428: было — первая за
                // бой на 2). Флаг сбрасывается в heroSpellTurnReset (каждый
                // ход), тратится в addUnit (после реальной постановки),
                // поэтому скидка видна и в тинте руки, и в расчётах ИИ.
                if (def.type === "building" && B) {
                    const hd = heroAbilityDef(side, "firstBuildingDiscount");
                    if (hd && !B.heroFlags.firstBuilding[side])
                        d += hd.abilityVal || 1;
                }
                // «Деревня» (hon173): все ПОСТРОЙКИ стороны на 1 энергию
                // дешевле, пока их Деревня на поле (считаем по живым
                // постройкам — гибель снимает скидку, как аура)
                if (def.type === "building" && B
                    && B.units.some((u) => u.side === side && u.def.village)) d += 1;
                // «Строительный кран» (tim226): все ПОСТРОЙКИ стороны на
                // 1 энергию дешевле ЗА КАЖДЫЙ кран на поле (складывается
                // с «Деревней» и с другими кранами)
                if (def.type === "building" && B)
                    d += B.units.filter((u) => u.side === side
                        && u.def.type === "building" && u.def.crane).length;
                // «Конвейер» (tim225): карты «Конвейер» в этот ход на 1
                // энергию дешевле за КАЖДУЮ карту, разыгранную стороной с
                // руки (счётчик B.convey[side] {turn, n} — notePlay в
                // spendCard/aiPlay; скидка живёт, пока есть живой Конвейер)
                if (def.conveyor && B && B.units.some((u) => u.side === side
                    && u.def.type === "building" && u.def.conveyor)) {
                    const cp = B.convey && B.convey[side];
                    if (cp && cp.turn === B.turnNo) d += cp.n;
                }
                // «Архилич» (decLich): ПЕРВАЯ сыгранная Эпическая карта
                // стороны стоит на 2 энергии дешевле. Флаг тратится в момент
                // реальной оплаты (consumeEpicDiscount), поэтому скидка видна
                // и в тинте руки, и в расчётах ИИ (зеркало «Города мудрости»)
                if (def.rarity === "epic" && B) {
                    const hd = heroAbilityDef(side, "epicDiscount");
                    if (hd && !B.heroFlags.epicDiscount[side])
                        d += hd.abilityVal || 2;
                }
                // «Озверевший шатун» (grw36): −1 за каждое СВОЁ Животное на поле
                if (def.animalCost && B)
                    d += B.units.filter((v) => v.side === side
                        && v.def.type === "unit" && v.def.creature === "animal").length;
                // «Заклятый древоброд» (grw37): заклинание с прицелом на него
                // стоит на 1 энергию меньше — любому кастующему
                if (def.type === "spell" && target && target.col !== undefined && B) {
                    const aim = unitAt(target.col, target.row);
                    if (aim && aim.def.targetDiscount) d += 1;
                }
                // «Гнев стихий» (all325, W283 — спека юзера): пока на поле
                // боя есть существо с меткой, заклинания стороны со
                // стихиями, совпадающими со стихиями этого существа, стоят
                // на 1 энергию дешевле. Метка u.elemWrath хранит сторону
                // ВЛАДЕЛЬЦА ловушки, поэтому скидка достаётся ему, кто бы
                // ни вошёл на клетку. Несколько меток не складываются
                if (def.type === "spell" && B) {
                    const se = A.defElems(def);
                    if (B.units.some((v) => v.elemWrath === side
                        && B.units.includes(v)
                        && A.defElems(v.def).some((e) => se.includes(e))))
                        d += 1;
                }
                return Math.max(0, def.cost - d);
            };
            // ── W347 «Счетовод» (costBan, спека юзера; СЕКРЕТНЫЙ герой
            // подземелья Мудрости): в начале своего хода владелец выбирает
            // число 0..9; карты с этой стоимостью (def.cost) нельзя
            // разыгрывать НИ ОДНОЙ стороне до начала следующего хода
            // владельца — то есть весь его полуход И полуход противника.
            // B.costBans[side] — номер, выбранный стороной-владельцем (null —
            // запрета нет); старый запрет сбрасывается в upkeep этой
            // стороны перед новым выбором. Работает у обеих сторон; зеркало
            // рассадки меняет costBans вместе с креслами.
            A.costBanned = function costBanned(cardId) {
                if (!B || !B.costBans) return false;
                const def = CARDS[cardId];
                if (!def) return false;
                const c = def.cost || 0;
                const bans = B.costBans;
                return (bans.p !== null && bans.p !== undefined && bans.p === c)
                    || (bans.e !== null && bans.e !== undefined && bans.e === c);
            };
            A.costBanNumbers = function costBanNumbers() {
                const out = [];
                if (!B || !B.costBans) return out;
                for (const s of ["p", "e"]) {
                    const v = B.costBans[s];
                    if (v !== null && v !== undefined && !out.includes(v))
                        out.push(v);
                }
                return out;
            };
            // Выбор ИИ (W347): число, которое сильнее бьёт по руке противника
            // и слабее — по своей. Свои карты в руке, которые прямо сейчас по
            // карману, — большой минус (нельзя разыграть в этот ход);
            // недоступные по энергии — маленький; карты противника в руке —
            // плюс за каждую. При равенстве берётся меньший номер.
            A.aiPickCostBan = function aiPickCostBan(side) {
                const ownHand = side === "p" ? B.hand : B.eHand;
                const foeHand = side === "p" ? B.eHand : B.hand;
                const ownEnergy = side === "p" ? B.energy : B.eEnergy;
                const own = {}, foe = {};
                for (const id of ownHand) {
                    const d = CARDS[id];
                    if (!d) continue;
                    const c = d.cost || 0;
                    if (c < 0 || c > 9) continue;
                    own[c] = (own[c] || 0)
                        + (effCost(id, side) <= ownEnergy ? 1 : 0.35);
                }
                for (const id of foeHand) {
                    const d = CARDS[id];
                    if (!d) continue;
                    const c = d.cost || 0;
                    if (c < 0 || c > 9) continue;
                    foe[c] = (foe[c] || 0) + 1;
                }
                let best = 0, bestScore = -Infinity;
                for (let c = 0; c <= 9; c++) {
                    const score = (foe[c] || 0) - (own[c] || 0) * 1.6;
                    if (score > bestScore) { bestScore = score; best = c; }
                }
                return best;
            };
            // «Архилич» (decLich): трата флага первой Эпической карты —
            // зовётся из точек РЕАЛЬНОЙ оплаты карты (игрок: castSpell/
            // playCardAt; ИИ: aiPlay). Бесплатные касты (руна, повторы
            // «Горящих рун», послушник) флаг не тратят — карта не «стоит».
            A.consumeEpicDiscount = function consumeEpicDiscount(cardId, side) {
                const def = CARDS[cardId];
                if (!B || !def || def.rarity !== "epic") return;
                const hd = heroAbilityDef(side, "epicDiscount");
                if (!hd || B.heroFlags.epicDiscount[side]) return;
                B.heroFlags.epicDiscount[side] = true;
                const n = hd.abilityVal || 2;
                floatText(960, side === "p" ? 640 : 300, `−${n}⚡`, 0xc9a0ef);
                sfx("chpoc");
            };
            // «Пастух росянок» (grw40): пока он на поле стороны, способности
            // Растений (метка plant) этой стороны срабатывают на 1 раз больше
            // (несколько Пастухов складываются)
            A.plantEcho = function plantEcho(side) {
                if (!B) return 0;
                return B.units.filter((u) => u.side === side && u.def.plantEcho).length;
            };
            // Урон заклинания с ростом: «Колдовское варево» — +1 за каждое
            // разыгранное ранее в этом бою (счёт общий на обе стороны).
            // «Алтарь огня» (spellAura): +N ко ВСЕМУ урону от заклинаний и
            // ловушек стороны (сумма по строениям на поле).
            A.altarBonus = function altarBonus(side) {
                return B.units.reduce((s, u) => s
                    + (u.side === side && u.def.type === "building" && u.def.spellAura
                        ? u.def.spellAura : 0), 0);
            };

            // ── Герой стороны (карты персонажей, просил юзер): у игрока —
            // G.heroId, у врага — hero энкаунтера (HEROES[enc.hero]). У драфта
            // и Рощи Роста карты пока нет — null.
            A.heroDefOf = function heroDefOf(side) {
                if (!B) return null;
                // W256: бой Арены — герои кресел (зеркало рассадки меняет их)
                if (B.watch) return HEROES[B.watch.seats[side === "e" ? "e" : "p"]] || null;
                if (side !== "e") return HEROES[G.heroId] || HEROES.gorbag;
                const enc = ENCOUNTERS[B.encId] || ENCOUNTERS.gob;
                return enc.hero && HEROES[enc.hero] ? HEROES[enc.hero] : null;
            };
            // ── W391 «Обращение потока» (grw350, спека юзера): ваш герой
            // получает на этот бой способность героя противника В ДОПОЛНЕНИЕ
            // к своей. B.heroCopy = { p: null, e: null } — id героя-донора
            // стороны (null — копии нет; зеркалится рассадкой и переживает
            // снапшот боя). heroDefOf остаётся «своим» героем (лицо, id, UI),
            // а ВСЕ проверки способностей героев идут через heroAbilityDef /
            // heroAbilityDefIn / heroHasAbility: своя способность первой,
            // затем скопированная (каждая со своими abilityVal/abilityNeed/elems).
            A.heroCopyDef = function heroCopyDef(side) {
                if (!B || !B.heroCopy) return null;
                const id = B.heroCopy[side];
                return id && HEROES[id] ? HEROES[id] : null;
            };
            A.heroAbilityDef = function heroAbilityDef(side, key) {
                const hd = A.heroDefOf(side);
                if (hd && hd.ability === key) return hd;
                const cp = A.heroCopyDef(side);
                return cp && cp.ability === key ? cp : null;
            };
            A.heroAbilityDefIn = function heroAbilityDefIn(side, keys) {
                const hd = A.heroDefOf(side);
                if (hd && keys.includes(hd.ability)) return hd;
                const cp = A.heroCopyDef(side);
                return cp && keys.includes(cp.ability) ? cp : null;
            };
            A.heroHasAbility = function heroHasAbility(side, key) {
                return !!A.heroAbilityDef(side, key);
            };
            // Есть ли что копировать: герой противника со способностью, которой
            // у стороны ещё нет (ни своей, ни уже скопированной).
            A.heroCopySourceOf = function heroCopySourceOf(side) {
                const foe = side === "p" ? "e" : "p";
                const src = A.heroDefOf(foe);
                if (!src || !src.ability) return null;
                if (A.heroHasAbility(side, src.ability)) return null;
                return src;
            };
            // Эффект «Обращения потока»: копирует способность героя
            // противника на этот бой. false — копировать нечего (карта и
            // энергия целы; у ИИ тот же гейт в aiSpellPlayable).
            A.heroCopyAbilityAct = function heroCopyAbilityAct(side) {
                if (!B || B.stopped || B.phase === "over") return false;
                const src = A.heroCopySourceOf(side);
                if (!src) return false;
                if (!B.heroCopy) B.heroCopy = { p: null, e: null };
                B.heroCopy[side] = src.id;
                floatText(960, side === "p" ? 760 : 300,
                    "✦ " + GAME_LOC.t("arena.copyAbility", {
                        hero: GAME_LOC.t(`hero.${src.id}.name`) }),
                    0xffd98c);
                sfx("chpoc");
                if (root && root.hud && A.punch) punch(root.hud);
                if (A.refreshHud) A.refreshHud();
                return true;
            };
            // W343 «Клейтроник» (спека юзера; поправка: само существо не
            // сравнивается с собой): число ДРУГИХ существ и построек на
            // поле боя (обе стороны, кроме самого u), совпадающих по типу
            // с u. Тип — подтип карты (def.subtype) и выданный эффектом
            // extraSub («Экзоброня» tim341): совпадение хотя бы по одному
            // типу, каждая карта считается один раз. Зовётся из
            // A.heroSummonTypeBlast (arenaBoard) на приходе существа
            A.fieldTypeMatchCount = function fieldTypeMatchCount(u) {
                if (!B || !u || !u.def) return 0;
                const subs = [];
                if (u.def.subtype) subs.push(u.def.subtype);
                if (u.extraSub && !subs.includes(u.extraSub))
                    subs.push(u.extraSub);
                if (!subs.length) return 0;
                let n = 0;
                for (const v of B.units) {
                    if (!v || !v.def || v === u) continue;
                    if (v.def.type !== "unit" && v.def.type !== "building")
                        continue;
                    if (subs.some((s) => A.hasSub(v, s))) n++;
                }
                return n;
            };
            // ── W124 (юзер): счётчик СРАБОТАВШИХ способностей героев ────────
            // «пусть лига пишет в лог и использование способностей героев».
            // B.heroAbil = { p: {способность: N}, e: {...} } — зеркалится
            // swap()'ом сима вместе с креслами, в snap() уходит в запись боя
            // под ключом героя. Логирует ТОЛЬКО фактические срабатывания
            // эффекта (не проверки гейтов)
            A.heroAbilUse = function heroAbilUse(side, key) {
                if (!B) return;
                const ha = B.heroAbil || (B.heroAbil = { p: {}, e: {} });
                const rec = ha[side] || (ha[side] = {});
                // W391: ключ сработавшей способности (у скопированной — свой,
                // а не способность своего героя)
                const ab = key || ((A.heroDefOf(side) || {}).ability);
                if (!ab) return;
                rec[ab] = (rec[ab] || 0) + 1;
            };
            // ── Учителя «Пути звезды» (W238, спека юзера) ─────────────────
            // «Учитель мудрости» (handMaxPlus): лимит руки стороны в конце
            // хода +abilityVal (7 → 9). ВСЕ проверки лимита руки (панель
            // сброса игрока, рука ИИ, план добора) идут через этот хелпер
            A.handMax = function handMax(side) {
                const hd = B ? heroAbilityDef(side, "handMaxPlus") : null;
                return HAND_MAX + (hd ? (hd.abilityVal || 2) : 0);
            };
            // «Учитель роста» (energyOnlyBonus, поправка W243): в конце хода
            // у стороны НЕ БЫЛО энергии (balance до прихода шкалы — 0) и
            // шкала дала ТОЛЬКО энергию (0 карт) — сверху ещё +abilityVal⚡.
            // Зовут точки применения шкалы: endTurn игрока и хвост хода ИИ
            // (enemyTurnTail; копия хода в симе лиги). before — энергия ДО
            // прихода шкалы; без него вычисляется обратным вычетом (старые
            // вызовы сима). Возвращает бонус
            A.heroEnergyOnly = function heroEnergyOnly(side, cards, energy, before) {
                if (!B || cards > 0 || !(energy > 0)) return 0;
                const hd = heroAbilityDef(side, "energyOnlyBonus");
                if (!hd) return 0;
                if (before === undefined)
                    before = (side === "p" ? B.energy : B.eEnergy) - energy;
                if (before !== 0) return 0;
                const n = hd.abilityVal || 1;
                if (side === "p") B.energy += n; else B.eEnergy += n;
                heroAbilUse(side, "energyOnlyBonus");
                floatText(960, side === "p" ? 700 : 380, `+${n}⚡`, 0x9fd489);
                return n;
            };
            // «Учитель времени» (returnEnergy, поправка W329): КАЖДОЕ СВОЁ
            // существо, вернувшееся с поля боя в руку (bounceUnit — карта
            // реально в руке; побег «Трусливого гоблина»), даёт +abilityVal⚡
            // владельцу — без ограничения «первое за ход»
            A.heroReturnEnergy = function heroReturnEnergy(side) {
                if (!B) return 0;
                const hd = heroAbilityDef(side, "returnEnergy");
                if (!hd) return 0;
                const n = hd.abilityVal || 1;
                if (side === "p") B.energy += n; else B.eEnergy += n;
                heroAbilUse(side, "returnEnergy");
                floatText(960, side === "p" ? 640 : 300, `+${n}⚡`, 0xc9a0ef);
                if (root && root.hud) punch(root.hud);
                return n;
            };
            // «Скорость N» существа — РАВНОПРАВНАЯ способность (просил юзер:
            // у существ нет «ключевых» способностей, все одинаковы). У
            // большинства карт это ключевое слово ability — "dash1"
            // («Скорость 1»), "dashN" («Скорость N», abilityVal). У существ,
            // у которых слот ability уже занят другой способностью
            // («Наездник грифона» hw262 — «Полёт»), «Скорость» живёт
            // собственным флагом dashN (= N) — наравне с «Возрождением»
            // (undying) и прочими именными способностями. ВСЕ проверки
            // «Скорости» (рывок после призыва, бонус героя «Конницы»,
            // оценки ИИ) идут через этот хелпер — второй сорт исключён.
            // Возвращает N (1 для «Скорости 1»), 0 — способности нет
            A.unitDash = function unitDash(def) {
                if (!def) return 0;
                if (def.ability === "dash1") return 1;
                if (def.ability === "dashN") return def.abilityVal || 2;
                return def.dashN || 0;
            };
            // «Ближние к базе стороны два ряда» (W107, спека юзера): у
            // игрока — GRID-2 и GRID-1, у врага — 0 и 1. Цель заклинаний
            // с nearRows («Культ кочерыжки», «Толпа скелетов»)
            A.nearBaseRows = function nearBaseRows(side) {
                return side === "p" ? [GRID - 2, GRID - 1] : [0, 1];
            };
            // W340: подтипы существа на поле боя. def.subtype — врождённый,
            // u.extraSub — ДОБАВЛЕННЫЙ эффектом («Экзоброня» tim341 даёт
            // «Механизм» любому пришедшему рядом существу). Читать подтип
            // юнита — только через hasSub (одна точка на будущее)
            A.hasSub = function hasSub(u, sub) {
                if (!u || !u.def || !sub) return false;
                return u.def.subtype === sub || u.extraSub === sub;
            };
            A.isMech = function isMech(u) {
                return A.hasSub(u, "mech");
            };
            // Другие Механизмы на поле боя (обе стороны; постройки не
            // существа) — способность «Игрушки» (tim339) при приходе
            A.fieldMechCount = function fieldMechCount(except) {
                let n = 0;
                for (const u of B.units) {
                    if (u === except || u.def.type !== "unit") continue;
                    if (A.isMech(u)) n++;
                }
                return n;
            };
            // Бонус урона заклинаний от способности героя стороны:
            // «Гоблины-поджигатели» (strengthSpellDmg) — заклинания стихии
            // «Сила» наносят на 1 урон больше (W333: ЛЮБОЙ цели — существа,
            // постройки, база; W335: и своей базе — саморозыгрыш
            // «Землетрясения» получает тот же бонус, исключений в тексте
            // способностей нет).
            // «Гоблины-мародёры» (spellNearGoblin) — бонус по ЦЕЛИ (соседство
            // с Гоблином) считает damageUnit по верху стека A.dmgSrcStack.
            // consume — оставлен для совместимости вызовов (флагов «за бой» нет).
            A.spellDealsDmg = function spellDealsDmg(def) {
                return !!(def && def.spell && (def.spell.dmg || def.spell.baseDmg
                    || def.spell.aoeDmg || def.spell.drainAll
                    || def.spell.fireflies || def.spell.growthHand));
            };
            A.heroSpellBonus = function heroSpellBonus(def, side, toUnit, consume = false) {
                let b = 0;
                const sd = heroAbilityDef(side, "strengthSpellDmg");
                if (sd && def && def.elem === "strength")
                    b += sd.abilityVal || 1;
                // «Лесная магия» (growthSpellDmg): заклинания стихии «Рост»
                // бьют существ на 1 сильнее (постройки и базу — нет)
                const gd = heroAbilityDef(side, "growthSpellDmg");
                if (gd && def && def.elem === "growth" && toUnit)
                    b += gd.abilityVal || 1;
                return b;
            };
            // «Отряд стрелков» (ghShoot, heroes/72, W72, спека юзера;
            // W72-дополнение по просьбе юзера — ЛЮБАЯ способность существа):
            // когда способность СУЩЕСТВА стороны наносит урон — на 1 больше.
            // Точки применения: «Выстрел» (archerShot в arenaCombat: марш,
            // паровой выстрел, залп «Неба в стрелах»), «Сокрушение»
            // (лишний урон в базу), всплеск «Древоброда глухой чащи»,
            // всплеск «Поджигателя», «Эльф огня», «Секироносец». Урон
            // ЗАКЛИНАНИЙ (в т.ч. «Атака духов волков» и сплэш «Круговой
            // атаки» — эффекты заклинаний) и уронные способности
            // ПОСТРОЕК («Осадная башня», ров) способность не бустит.
            // killer — наноситель
            A.abilDmgBump = function abilDmgBump(killer, amt) {
                if (amt > 0 && killer && killer.def
                    && killer.def.type === "unit") {
                    const hd = heroAbilityDef(killer.side, "abilDmg");
                    if (hd) return amt + (hd.abilityVal || 1);
                }
                return amt;
            };
            // «Лесной оплот» (ghBastion, heroes/73, W73, спека юзера):
            // все ПОСТРОЙКИ стороны считаются ДОПОЛНИТЕЛЬНО существами
            // для ЭФФЕКТОВ — баффы/ауры/лечение/уронные эффекты, счётчики
            // существ и цели заклинаний видят их наравне с существами
            // (примеры юзера: «Эльфийский друид» — призыв постройки даёт
            // +1⚡, «Корона леса» — повторяет усиление постройки). Боевые
            // правила не меняются: постройка не марширует и не атакует,
            // не двигается эффектами перемещения (Циклон, «Снежный ком»,
            // толчки), остаётся целью уничтожающего «Выстрела» «Осадной
            // башни»; статусы (яд/заморозка/запутанность/опутывание/
            // возврат) на постройки по-прежнему не вешаются. Уронные
            // дебаффы атаки (−N⚔) на постройку не начисляются — у неё
            // нет урона
            A.effCreature = function effCreature(u) {
                if (!u || !u.def) return false;
                if (u.def.type === "unit") return true;
                if (u.def.type !== "building") return false;
                return heroHasAbility(u.side, "bldUnits");
            };
            A.spellDmg = function spellDmg(def, side = "p", toUnit = true, consume = false) {
                return (def.spell.dmg || 0) + (def.spell.brew ? (B.brewCasts || 0) : 0)
                    + altarBonus(side) + heroSpellBonus(def, side, toUnit, consume);
            };
            // «Мастера огня» (W384): новый ход — счётчик урона заклинаний и
            // флаг «порог уже сработало» с нуля для обеих сторон (как bioHit),
            // а также флаги «первого за ход» ловушки («Путь воды»),
            // элементаля («Сонм духов») и постройки («Город мудрости»,
            // W428). Зовётся из playerTurnStart (arenaActions) и enemyTurn
            // (aiPlay).
            A.heroSpellTurnReset = function heroSpellTurnReset() {
                if (!B || !B.heroFlags) return;
                B.heroFlags.spellSix = { p: false, e: false };
                B.heroFlags.spellDmgTurn = { p: 0, e: 0 };
                B.heroFlags.trapEnergy = { p: false, e: false };
                B.heroFlags.elementalDraw = { p: false, e: false };
                B.heroFlags.firstBuilding = { p: false, e: false };
            };
            // «Мастера огня» (spellSixBase, W384; порог 10 — W386): когда сторона
            // наносит ЗАКЛИНАНИЯМИ 10+ урона в одном ходу (сумма ФАКТИЧЕСКОГО
            // урона заклинаний за ход — B.heroFlags.spellDmgTurn; сброс в
            // playerTurnStart/enemyTurn, как bioHit), база противника получает
            // 2 урона (abilityVal; порог — abilityNeed = 10). Раз за ход
            // (флаг spellSix). Зовётся из damageUnit/damageBase ПОСЛЕ
            // фактического урона: src — запись источника { side, def } из
            // стека A.dmgSrcStack, считаются только def.type === "spell"
            // (ловушки, существа, постройки — нет; тики «Стены костров» —
            // да, их деф — карта-заклинание). Урон самой способности идёт
            // мимо счётчика: флаг ставится ДО damageBase, вызов под null-источником.
            A.heroSpellSix = function heroSpellSix(dmg, src) {
                if (!B || B.stopped || B.phase === "over"
                    || !(dmg > 0) || !src || !src.def
                    || src.def.type !== "spell") return;
                const side = src.side;
                if (side !== "p" && side !== "e") return;
                const hd = heroAbilityDef(side, "spellSixBase");
                if (!hd) return;
                const hf = B.heroFlags;
                const six = hf.spellSix || (hf.spellSix = { p: false, e: false });
                if (six[side]) return;
                const acc = hf.spellDmgTurn
                    || (hf.spellDmgTurn = { p: 0, e: 0 });
                acc[side] += dmg;
                if (acc[side] < (hd.abilityNeed || 10)) return;
                six[side] = true;
                heroAbilUse(side, "spellSixBase"); // W124: лог способностей
                const foe = side === "p" ? "e" : "p";
                const n = hd.abilityVal || 2;
                sfx("chpoc");
                A.withDmgSrc(null, () => damageBase(foe, n,
                    { x: 960, y: foe === "p" ? 840 : 240, fill: 0xff8f6e }));
            };
            // «Святость» (honZealot, W369 — правка юзера): когда сторона
            // разыгрывает заклинание стихии Честь, случайный союзник — своё
            // существо, постройка или база — получает 1 жизнь. Зовётся из
            // castSpell/aiPlayCard после розыгрыша (как «Мастера огня»;
            // касты рун и повторы карт не считаются). База — последний
            // «билет» пула, как у «Полевого медика».
            A.honorSpellAllyHeal = function honorSpellAllyHeal(side, def) {
                if (!B || !def || def.type !== "spell" || def.elem !== "honor")
                    return false;
                if (!heroAbilityDef(side, "honorSpellAllyHeal")) return false;
                const pool = B.units.filter((v) => v.side === side
                    && B.units.includes(v));
                const pick = (Math.random() * (pool.length + 1)) | 0;
                heroAbilUse(side, "honorSpellAllyHeal"); // W124: лог способностей
                if (pick >= pool.length) healBase(side, 1);
                else healUnit(pool[pick], 1);
                return true;
            };
            // «Дуновение опасности» (firstSpellEnergy): первое заклинание
            // стороны в бою даёт её владельцу +1⚡. Зовётся после оплаты
            // карты из руки (касты рун и повторы бесплатные — не в счёт).
            A.heroFirstSpellEnergy = function heroFirstSpellEnergy(side) {
                if (!B || B.heroFlags.spellEnergy[side]) return;
                const hd = heroAbilityDef(side, "firstSpellEnergy");
                if (!hd) return;
                B.heroFlags.spellEnergy[side] = true;
                heroAbilUse(side, "firstSpellEnergy"); // W124: лог способностей
                const n = hd.abilityVal || 1;
                if (side === "p") B.energy += n; else B.eEnergy += n;
                floatText(960, side === "p" ? 640 : 300, `+${n}⚡`, 0x8cd0ef);
                sfx("chpoc");
            };
            // «Путь воды» (firstTrapEnergy, W386 — правка юзера): первое ЗА ХОД
            // срабатывание ЛЮБОЙ своей ловушки (клеточная, отмена, приманка,
            // руна, «при гибели») даёт владельцу +abilityVal⚡ (1). Зовётся из
            // trapTriggered вместе с «Зимними духами» — один раз за ход,
            // флаг сбрасывается в heroSpellTurnReset.
            A.heroFirstTrapEnergy = function heroFirstTrapEnergy(side) {
                if (!B || B.heroFlags.trapEnergy[side]) return;
                const hd = heroAbilityDef(side, "firstTrapEnergy");
                if (!hd) return;
                B.heroFlags.trapEnergy[side] = true;
                heroAbilUse(side, "firstTrapEnergy"); // W124: лог способностей
                const n = hd.abilityVal || 1;
                if (side === "p") B.energy += n; else B.eEnergy += n;
                floatText(960, side === "p" ? 640 : 300, `+${n}⚡`, 0x8cd0ef);
                sfx("chpoc");
                refreshHud();
            };
            // «Сонм духов» (elementalEnergy, W386 — правка юзера): ПЕРВОЕ ЗА ХОД
            // срабатывание способности СВОЕГО элементаля даёт владельцу
            // +abilityVal⚡ (1). Зовётся из точек, где реально срабатывает
            // способность: «Зимние духи» (trapGrow), «Снежный элементаль»
            // (frostAttack), «Ледяной элементаль» (crush), «Старший ледовик»
            // (frostNeighbors), «Выросшие духи» (trapOnMove), «Воздушный
            // элементаль» (flyOver). Флаг сбрасывается в heroSpellTurnReset.
            A.heroElementalDraw = function heroElementalDraw(u) {
                if (!B || !u || !u.def || u.def.subtype !== "elemental") return;
                const side = u.side;
                if (B.heroFlags.elementalDraw[side]) return;
                const hd = heroAbilityDef(side, "elementalEnergy");
                if (!hd) return;
                B.heroFlags.elementalDraw[side] = true;
                heroAbilUse(side, "elementalEnergy"); // W124: лог способностей
                const n = hd.abilityVal || 1;
                if (side === "p") B.energy += n; else B.eEnergy += n;
                floatText(960, side === "p" ? 640 : 300, `+${n}⚡`, 0x8cd0ef);
                sfx("chpoc");
                refreshHud();
            };
            // «Безумный маг» (wisMad, firstMageDouble): ПЕРВАЯ за бой
            // реально сработавшая способность Мага стороны разрешается
            // дважды. fn возвращает false, если эффект не разрешился
            // (нет цели/ловушки/клетки) — тогда флаг не тратится.
            A.heroMageDouble = function heroMageDouble(u, fn) {
                if (!B || !u || !B.units.includes(u)) return false;
                const first = fn();
                if (first === false) return false;
                const hd = heroAbilityDef(u.side, "firstMageDouble");
                if (!hd || B.heroFlags.mageDouble[u.side]) return true;
                B.heroFlags.mageDouble[u.side] = true;
                heroAbilUse(u.side, "firstMageDouble"); // W124: лог способностей
                const p = cellXY(u.col, u.row);
                floatText(p.x, p.y - 96, "×2", 0xffd98c);
                sfx("chpoc");
                fn();
                return true;
            };
            // «Отряд соседа» (honNeighbor, heroes/37, просил юзер; W378 —
            // новая редакция): способности СУЩЕСТВ СТИХИИ Честь стороны
            // активируются дополнительный раз (мультицветные — тоже: стихии
            // по defElems), при этом эти существа получают 1 урон. Образец —
            // «Безумный маг» выше: fn возвращает false, если эффект не
            // разрешился (нет цели/соседей/карт) — тогда способность не
            // активировалась: ни повтора, ни урона. opts.dead — носитель уже
            // удалён с поля («Нищий»: способность на смерть), позиция для
            // надписи — у базы его стороны; урона мёртвому нет. Урон — после
            // дополнительной активации (как цена «Берсерка»: сначала виден
            // эффект, потом расплата), штатный damageUnit без killer-источника.
            A.honorRelayAct = function honorRelayAct(u, fn, opts = {}) {
                if (!B || !u || !u.def) return fn();
                if (u.def.type !== "unit" || !A.defElems(u.def).includes("honor"))
                    return fn();
                if (!opts.dead && !B.units.includes(u)) return fn();
                const first = fn();
                if (first === false) return false;
                if (!heroAbilityDef(u.side, "honorRelay")) return first;
                heroAbilUse(u.side, "honorRelay"); // W124: лог способностей
                // признак мозга (aiBrainEval ONCE): способность уже срабатывала
                if (B.heroFlags.honorRelay) B.heroFlags.honorRelay[u.side] = true;
                const p = opts.dead ? { x: 960, y: 0 } : cellXY(u.col, u.row);
                floatText(p.x, (opts.dead ? (u.side === "p" ? 640 : 300)
                    : p.y - 96), "×2", 0xffd98c);
                sfx("chpoc");
                if (B.stopped || B.phase === "over") return first;
                // дополнительная активация — если носитель ещё на поле
                if (opts.dead || B.units.includes(u)) fn();
                if (B.stopped || B.phase === "over") return first;
                // «При этом эти существа получают 1 урон» (уже добитому этим
                // же ударом существу второй раз не наносим — смерть обработает
                // внешний damageUnit)
                if (!opts.dead && B.units.includes(u) && u.hp > 0)
                    damageUnit(u, 1, null, "dam");
                return first;
            };
            // «Прорыв аномалий» (tim345, W378 — спека юзера): сумма ВСЕХ
            // своих значений эффектов «Сдвиг» и «Возврат» — ждущие в «Сдвиге»
            // карты стороны (значки-счётчики B.delayed), «Возврат» своих
            // существ/построек (u.ret) и своих ловушек (trap.ret). Чужая
            // сторона не считается; нулевые метки вклада не дают.
            A.anomalyValue = function anomalyValue(side) {
                if (!B) return 0;
                let n = 0;
                for (const e of (B.delayed ? B.delayed[side] : []))
                    n += Math.max(0, e.left | 0);
                for (const u of B.units)
                    if (u.side === side && u.ret > 0) n += u.ret;
                for (const t of (B.traps ? B.traps[side] : []))
                    if (t.ret > 0) n += t.ret;
                return n;
            };
            // Итоговый урон заклинания по цели: у «Роя светлячков» (grw30) он
            // равен числу СВОИХ существ на поле (+ аура алтаря), у «Выстрела
            // стихией» (grw32) — числу карт Роста в руке, у прочих — spellDmg
            A.spellHitDmg = function spellHitDmg(def, side = "p", toUnit = true, consume = false) {
                if (def.spell.fireflies)
                    // «Рой светлячков» (grw30): урон = числу СВОИХ существ
                    // (W73: под «Лесным оплотом» постройки тоже считаются)
                    return B.units.filter((v) => v.side === side && effCreature(v)).length
                        + altarBonus(side) + heroSpellBonus(def, side, toUnit, consume);
                if (def.spell.growthHand) {
                    const hand = side === "p" ? B.hand : B.eHand;
                    let n = hand.filter((id) => CARDS[id] && CARDS[id].elem === "growth").length;
                    // эффект срабатывает до списания карты — сама она ещё в руке
                    if (hand.includes(cardIdOf(def))) n -= 1;
                    return n + heroSpellBonus(def, side, toUnit, consume);
                }
                return spellDmg(def, side, toUnit, consume);
            };

            // «Заклинатель клинков» (spellBuffAura): после КАЖДОГО розыгрыша
            // заклинания — любой стороной, включая повторы «Горящих рун» — он и
            // все соседние СУЩЕСТВА (строения не считаются) получают +1 к урону
            // навсегда (bonusAtk).
            // «Портал духов» (dec158, просил юзер): розыгрыш заклинания
            // ВЛАДЕЛЬЦЕМ портала (side — кастовавшая сторона; касты врага
            // портал не будят) призывает Призрака 2/1 (жетон ghost) на
            // первую пустую соседнюю (верт/гориз) клетку; все соседние
            // заняты — призыва нет. Способности существ (руна, послушник)
            // розыгрышем карты не считаются — их зовут БЕЗ стороны
            A.afterSpellPlayed = function afterSpellPlayed(side) {
                for (const b of B.units.slice()) {
                    if (!b.def.ghostPortal || !B.units.includes(b)) continue;
                    if (b.side !== side) continue; // только свои касты (dec158)
                    for (const [dc, dr] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
                        const c2 = b.col + dc, r2 = b.row + dr;
                        if (c2 < 0 || c2 >= GRID || r2 < 0 || r2 >= GRID
                            || unitAt(c2, r2)) continue;
                        addUnit(b.side, "ghost", c2, r2, { token: true });
                        const gp = cellXY(c2, r2);
                        floatText(gp.x, gp.y - 108,
                            GAME_LOC.t("card.ghost.name"), 0xb7d0ef);
                        sfx("chpoc");
                        break;
                    }
                }
                for (const u of B.units.slice()) {
                    if (!u.def.spellBuffAura || !B.units.includes(u)) continue;
                    // «Заклинатель клинков»: +1⚔ себе и соседним СУЩЕСТВАМ
                    // (строения не считаются; W73: под «Лесным оплотом»
                    // постройка — тоже существо)
                    const near = B.units.filter((v) => v !== u && effCreature(v)
                        && Math.abs(v.col - u.col) + Math.abs(v.row - u.row) === 1);
                    for (const v of [u, ...near]) {
                        v.bonusAtk = (v.bonusAtk || 0) + 1;
                        onBuff(v, 1, 0); // «Белая пуща» (W61)
                    }
                    recalcAuras();
                    const p = cellXY(u.col, u.row);
                    floatText(p.x, p.y - 66, "+1⚔", 0x9fd489);
                    punch(u.node);
                    sfx("chpoc");
                }
                // «Паладин света» (hon182, просил юзер): когда ВЛАДЕЛЕЦ
                // разыгрывает заклинание, существо получает +N к урону и +N к
                // жизням. Повторы «Горящих рун» тоже зовут хук со стороной —
                // растут вместе с повтором; касты противника не считают.
                // Рост — способность существа Чести: герой-релей («Отряд
                // соседа») может разрешить её дважды.
                for (const u of B.units.slice()) {
                    if (!u.def.spellGrow || u.side !== side
                        || !B.units.includes(u)) continue;
                    staffRelicAct(u, () => honorRelayAct(u, () => {
                        u.bonusAtk = (u.bonusAtk || 0) + u.def.spellGrow;
                        u.hp += u.def.spellGrow;
                        recalcAuras();
                        const an = u.node.getChildByName("atk");
                        if (an) an.text = String(u.curAtk);
                        const hn = u.node.getChildByName("hp");
                        if (hn) hn.text = String(u.hp);
                        const p = cellXY(u.col, u.row);
                        floatText(p.x, p.y - 75,
                            `+${u.def.spellGrow}⚔ +${u.def.spellGrow}♥`, 0x9fd489);
                        punch(u.node);
                        sfx("chpoc");
                        onBuff(u, u.def.spellGrow, u.def.spellGrow); // «Белая пуща» (W61)
                        return true;
                    }));
                }
                // «Элементаль молнии» (hw266, W77 спека юзера): когда ВЛАДЕЛЕЦ
                // разыгрывает ЗАКЛИНАНИЕ, бьёт 1 урон случайному врагу
                // (существо/постройка/база наравне; zapRandomFoe — arenaCombat).
                // side не задан у кастов РУН (руна кастует сама, не владелец)
                // — те молчат. Релей героя-Чести может разрешить дважды.
                for (const u of B.units.slice()) {
                    if (!u.def.castZap || u.side !== side
                        || !B.units.includes(u)) continue;
                    staffRelicAct(u, () => honorRelayAct(u, () => { zapRandomFoe(u); return true; }));
                }
                // «Техномагия» (wtMagic, W80 спека юзера; W303 — только
                // ПЕРВОЕ заклинание в ход): когда ВЛАДЕЛЕЦ разыгрывает
                // первое в этот ход заклинание, призовите токен «Сервитор»
                // 1/1 (Механизм, сине-фиолетовый) в случайную клетку
                // игрового поля, из клеток ближайших к его базе
                // (servitorSummon ниже); до конца хода способность молчит.
                // Флаг B.heroFlags.spellTurn сбрасывается в upkeep(side) —
                // начале хода стороны. Касты рун/«Послушника» (без стороны)
                // не будят; хук зовут места розыгрыша заклинаний: castSpell
                // (игрок), aiPlay (ИИ), doubleCastAct (обе стороны). «Общие
                // загадки» применяют эффект БЕЗ розыгрыша — Сервитора не
                // зовут; «Высокая мощность» разыгрывает — зовут её место
                if (side) {
                    const st = B.heroFlags.spellTurn
                        || (B.heroFlags.spellTurn = { p: false, e: false });
                    if (heroAbilityDef(side, "servitorOnSpell") && !st[side]) {
                        st[side] = true;
                        servitorSummon(side);
                    }
                }
            };
            // «Пиромант» (str338, W326 — спека юзера): когда ВЛАДЕЛЕЦ
            // сжигает карту («Сожжение»), существо наносит 1 урон случайному
            // врагу — существу, постройке или базе противника (zapRandomFoe,
            // как «Элементаль молнии»). count — сколько карт сгорело разом
            // (сброс всей руки, «Пытка разума»): по удару за каждую.
            // Зовётся из ВСЕХ точек реального сожжения: розыгрыш меченой
            // карты (spendCard/aiPlay), сброс руки/случайный сброс,
            // «Переговоры», досрочный сброс слабейшей, свободный каст
            // «Временной петли», повтор «Горящих рун» и «Горящая рукопись».
            // Способность Мага: «Безумный маг» может разрешить её дважды,
            // «Посох-реликвия» — повторить.
            A.burnNotify = function burnNotify(side, count = 1) {
                if (!B || !B.units || B.stopped || B.phase === "over") return;
                const n = Math.max(0, count | 0);
                for (let k = 0; k < n; k++) {
                    for (const u of B.units.slice()) {
                        if (!u.def || !u.def.burnZap || u.side !== side
                            || !B.units.includes(u)) continue;
                        staffRelicAct(u, () => heroMageDouble(u, () => {
                            if (!B.units.includes(u)) return false;
                            zapRandomFoe(u, u.def.burnZap);
                            return true;
                        }));
                    }
                }
            };
            // W327 «Поджигатель» (СЕКРЕТНЫЙ герой Силы): журнал карт,
            // сожжённых в ЭТОМ бою (B.burnedCards[сторона] — id в порядке
            // сожжения). Единственный след сгоревшей карты: из боя она
            // удалена, а «Сожжение»-метка снимается. Читает способность
            // burnReturn — в начале хода одна случайная запись возвращается
            // в колоду (arenaUpkeep.heroBurnReturn).
            // Зовётся из ВСЕХ точек РЕАЛЬНОГО сожжения, рядом с burnNotify:
            // розыгрыш меченой карты (spendCard/aiPlay), карта с `burn`,
            // сброс руки/случайный сброс, «Переговоры», досрочный сброс
            // слабейшей, свободный каст руны, повтор «Горящих рун»,
            // «Горящая рукопись». Сброс панелью/эффектом (метка просто
            // снимается, карта уходит в сброс) сожжением НЕ считается.
            // ids — id или массив (пачка сгоревших разом)
            A.noteBurned = function noteBurned(side, ids) {
                if (!B || !B.burnedCards || !ids) return;
                const log = B.burnedCards[side];
                if (!log) return;
                for (const id of [].concat(ids))
                    if (id && CARDS[id]) log.push(id);
            };
            // Жетон «Сервитор» (жетон «Техномагии», W80): случайная пустая
            // клетка из БЛИЖАЙШИХ к базе стороны — манхэттен до якоря базы
            // (центр своей крайней строки: у игрока ряд 4, у врага ряд 0).
            // Все 25 клеток заняты — призыва нет
            A.servitorSummon = function servitorSummon(side) {
                const baseRow = side === "p" ? GRID - 1 : 0;
                const best = [];
                let bd = 99;
                for (let r = 0; r < GRID; r++) {
                    for (let c = 0; c < GRID; c++) {
                        if (unitAt(c, r)) continue;
                        const d = Math.abs(c - 2) + Math.abs(r - baseRow);
                        if (d < bd) { bd = d; best.length = 0; best.push({ c, r }); }
                        else if (d === bd) best.push({ c, r });
                    }
                }
                if (!best.length) return;
                const pick = best[(Math.random() * best.length) | 0];
                addUnit(side, "servitor", pick.c, pick.r, { token: true });
                const p = cellXY(pick.c, pick.r);
                floatText(p.x, p.y - 108,
                    GAME_LOC.t("card.servitor.name"), 0x9a8ce8);
                sfx("chpoc");
            };
            // Тот же триггер «Элементаля молнии» для ЛОВУШЕК: послеTrapPlaced
            // зовут места фактической постановки ловушки владельцем из руки
            // (arenaActions — 3 ветки игрока; aiPlay — 3 пути ИИ). Отменённая
            // «Битвой умов» ловушка не ставится — её место вызова не зовёт.
            A.afterTrapPlaced = function afterTrapPlaced(side) {
                for (const u of B.units.slice()) {
                    if (!u.def.castZap || u.side !== side
                        || !B.units.includes(u)) continue;
                    staffRelicAct(u, () => honorRelayAct(u, () => { zapRandomFoe(u); return true; }));
                }
            };
            // ── W284 (спека юзера): ТАННАР — шесть счётчиков стихий ───────
            // Счётчик стороны = 1, если первая за бой карта этой стихии была
            // отменена его способностью. Урон источников Таннара растёт на
            // сумму счётчиков СТИХИЙ ИСТОЧНИКА (карта/существо/постройка):
            // двухцветная карта получает сумму двух счётчиков, шестицветная
            // — всех шести. Счётчики чужих героев не читаются.
            A.elemCounterBonus = function elemCounterBonus(side, def) {
                if (!B || !B.elemCounters || !def) return 0;
                if (!heroAbilityDef(side, "elemCounters")) return 0;
                const c = B.elemCounters[side];
                if (!c) return 0;
                let n = 0;
                for (const e of A.defElems(def)) n += c[e] || 0;
                return n;
            };
            // Усиление готового урона источником: unit ({side, def}) или
            // запись {side, def}. Нет источника/стихий — без изменений.
            A.srcAmp = function srcAmp(amount, src) {
                if (!(amount > 0) || !src) return amount;
                if (src.def) return amount + A.elemCounterBonus(src.side, src.def);
                if (src.elem || src.multi)
                    return amount + A.elemCounterBonus(src.side, src);
                return amount;
            };
            // Стек источника урона: заклинания/ловушки/тики построек кладут
            // сюда свою карту, damageUnit/damageBase читают верх стека, если
            // у удара нет killer-существа. Вложенные касты — тоже стек.
            A.dmgSrcStack = A.dmgSrcStack || [];
            A.withDmgSrc = function withDmgSrc(src, fn) {
                A.dmgSrcStack.push(src);
                try { return fn(); } finally { A.dmgSrcStack.pop(); }
            };
            A.curDmgSrc = function curDmgSrc() {
                return A.dmgSrcStack[A.dmgSrcStack.length - 1] || null;
            };
            // Карта, у которой есть хотя бы одна ещё не наполненная стихия,
            // отменяется, и счётчик стихии становится 1. W351 (поправка
            // юзера): за одну отмену растёт РОВНО ОДИН счётчик — у
            // многоцветной карты случайный из её пустых (раньше — все сразу).
            // Все счётчики стихий карты полны — карта играется.
            A.elemVoidCheck = function elemVoidCheck(side, cardId) {
                if (!B || B.phase === "over" || !cardId) return false;
                if (!heroAbilityDef(side, "elemCounters")) return false;
                const def = CARDS[cardId];
                if (!def || !B.elemCounters) return false;
                const c = B.elemCounters[side];
                const open = A.defElems(def).filter((e) => !c[e]);
                if (!open.length) return false; // все стихии уже наполнены
                const e = open[(Math.random() * open.length) | 0];
                c[e] = 1;
                heroAbilUse(side, "elemCounters");
                if (A.refreshHud) A.refreshHud(); // W285: ряд счётчиков в HUD
                floatText(960, side === "p" ? 660 : 380,
                    `✦ ${GAME_LOC.t("elem." + e)} → 1`, 0xd8b0ff);
                sfx("chpoc");
                return true;
            };
            // «Магопуты» (hwMagebonds, firstCardVoid, W77 спека юзера):
            // ПЕРВАЯ за бой карта, которую противник РАЗЫГРЫВАЕТ (юнит/
            // постройка, заклинание, ловушка — все розыгрыши ИЗ РУКИ),
            // отменяется: карта и энергия потрачены, эффекта нет (семантика —
            // как у ловушек «Отмена призыва»/«Отмена заклинания»). Зовут места
            // розыгрыша карт: arenaActions/aiPlay (юнит и 3 ветки ловушек),
            // arenaSpells.castSpell и aiPlay (заклинание). Флаг firstCard
            // ставится при КАЖДОМ розыгрыше стороны — способность срабатывает
            // ровно один раз, на первой карте, независимо от героя.
            // W284: та же точка — счётчики стихий Таннара (elemVoidCheck):
            // его собственная первая карта каждой стихии отменяется.
            A.heroVoidFirstCancel = function heroVoidFirstCancel(side, cardId) {
                if (!B) return false;
                const wasFirst = !B.heroFlags.firstCard[side];
                B.heroFlags.firstCard[side] = true;
                let cancel = false;
                const oppSide = side === "p" ? "e" : "p";
                if (wasFirst && heroAbilityDef(oppSide, "firstCardVoid")) {
                    heroAbilUse(oppSide, "firstCardVoid"); // W124
                    cancel = true;
                }
                if (A.elemVoidCheck(side, cardId)) cancel = true;
                return cancel;
            };
        }
    };
})();
