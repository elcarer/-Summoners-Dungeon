// СЦЕНА «АРЕНА»: СТАТУСЫ — метки-состояния существ (заморозка, яд,
// споры, защита, спутанность, энтангл, варад, берсерк) и «Ледяной удар»:
// наложение, тик и снятие.
// Модуль только вешает функции/состояние на общий контекст A (см. arenaCore.js);
// внутри установщика — with (A), поэтому тела видят общие имена как раньше.
(function () {
    globalThis.GAME_ARENA.installStatus = function installStatus(A) {
        with (A) {

            // «Заморожен N» (wis91/wis92): существо пропускает перемещение
            // И атаку в свой следующий ход, затем счётчик тает на 1; на нуле
            // эффект снимается. Счётчик складывается, метка — над головой.
            // side — сторона, НАКЛАДЫВАЮЩАЯ эффект (нужна способности героя
            // «Ледяная суета», frozenHurt — W386): при накладывании «Заморожен»
            // на существо это существо получает abilityVal (2) урона.
            // Без side (тест-хуки, старые вызовы) способность не срабатывает.
            A.addFrozen = function addFrozen(u, n = 1, side = null) {
                if (!u || !B.units.includes(u) || u.def.type !== "unit") return;
                let stacks = Math.max(1, n | 0);
                if (side) {
                    const hd = heroAbilityDef(side, "frozenHurt");
                    if (hd && B.units.includes(u) && u.hp > 0) {
                        heroAbilUse(side, "frozenHurt"); // W124
                        damageUnit(u, hd.abilityVal || 1, null, "dam");
                        if (!B.units.includes(u)) return;
                    }
                }
                u.frozen = (u.frozen || 0) + stacks;
                let mark = u.node.getChildByName("frozenMark");
                if (!mark) {
                    mark = markNode("frozenMark", "frozen", 0, -88); // над остальными метками
                    u.node.addChild(mark);
                }
                updateFrozenMark(u);
                const p = cellXY(u.col, u.row);
                floatText(p.x, p.y - 88, `❄ ${u.frozen}`, 0x8cd0ef);
                fxEvent("ice", { x: p.x, y: p.y - 10, scale: 1.05 });
                punch(u.node);
                sfx("chpoc");
            };
            A.updateFrozenMark = function updateFrozenMark(u) {
                const mark = u.node && u.node.getChildByName("frozenMark");
                if (!mark) return;
                const tx = mark.getChildAt(1);
                if (tx) tx.text = u.frozen > 1 ? String(u.frozen) : ""; // 1 — сам значок
            };
            A.removeFrozenMark = function removeFrozenMark(u) {
                const mark = u.node && u.node.getChildByName("frozenMark");
                if (mark) mark.destroy({ children: true });
            };

            // «Ледяной удар» (wis92): вражеские (относительно выбранного
            // существа) соседи-существа цели, верт/гориз; постройки не
            // «существа» и в выбор не попадают.

            // «Ледяной удар» (wis92): вражеские (относительно выбранного
            // существа) соседи-существа цели, верт/гориз; постройки не
            // «существа» и в выбор не попадают.
            A.iceStrikeVictims = function iceStrikeVictims(u) {
                if (!u || !B || !B.units.includes(u) || u.def.type !== "unit") return [];
                return B.units.filter((v) => v !== u && v.def.type === "unit"
                    && v.side !== u.side
                    && Math.abs(v.col - u.col) + Math.abs(v.row - u.row) === 1);
            };
            A.iceStrikeVictim = function iceStrikeVictim(u) {
                const near = iceStrikeVictims(u);
                return near.length ? near[(Math.random() * near.length) | 0] : null;
            };
            // Принудительная атака заклинанием: урон атаки и все хуки атаки
            // (сокрушение, чаща, яд, «Снежный элементаль», руна). Урон атаки
            // НЕ считается уроном заклинания — «Защита от заклинаний» его не
            // гасит (в отличие от самого выбора цели заклинанием).
            // Принудительная атака заклинанием: урон атаки и все хуки атаки
            // (сокрушение, чаща, яд, «Снежный элементаль», руна). Урон атаки
            // НЕ считается уроном заклинания — «Защита от заклинаний» его не
            // гасит (в отличие от самого выбора цели заклинанием).
            A.iceStrikeAttack = function iceStrikeAttack(attacker, victim) {
                if (!attacker || !victim || !B.units.includes(attacker)
                    || !B.units.includes(victim)) return;
                const wasCasting = A.spellCasting;
                A.spellCasting = false;
                try {
                    const hpBefore = victim.hp;
                    logPlay(attacker.side, cardIdOf(attacker.def), // W195: журнал — «Ледяной удар»
                        { u: victim }, "attack");
                    damageUnit(victim, attacker.curAtk, attacker, "sword");
                    crushHit(attacker, attacker.curAtk, hpBefore); // «Сокрушение»
                    thicketSplash(attacker, victim); // «Древоброд глухой чащи»: всплеск вокруг себя
                    venomApply(attacker, victim); // «Ядовитость»
                    frostAttack(attacker, victim); // «Снежный элементаль»
                    frostNeighbors(attacker); // «Старший ледовик»
                    // «Проросший кабан» толкает только цель впереди по маршу
                    if (victim.col === attacker.col
                        && victim.row === attacker.row + (attacker.side === "p" ? -1 : 1)) {
                        afterAttackPush(attacker, victim);
                    }
                    triggerAttackTraps(attacker); // руна: существо атаковало
                    vampireHeal(attacker); // «Вампир»: после атаки
                    axeStrike(attacker); // «Лабрис основателя» (wt279, W81)
                    staffAttackEcho(attacker, victim); // «Посох-реликвия»: удар ещё раз
                } finally {
                    A.spellCasting = wasCasting;
                }
            };
            // Оценка цели «Ледяного удара» с точки зрения стороны side:
            // выбираем существо, чей случайный ВРАЖЕСКИЙ сосед вероятнее
            // получит урон и «Заморожен» от нас (чужой сосед — плюс, свой —
            // минус: если цель сама чужая, под удар попадут наши).
            // Оценка цели «Ледяного удара» с точки зрения стороны side:
            // выбираем существо, чей случайный ВРАЖЕСКИЙ сосед вероятнее
            // получит урон и «Заморожен» от нас (чужой сосед — плюс, свой —
            // минус: если цель сама чужая, под удар попадут наши).
            A.iceStrikePick = function iceStrikePick(side) {
                if (!B || !B.units) return null;
                let best = null, bestScore = -Infinity;
                for (const u of spellTargets(B.units)) {
                    if (u.def.type !== "unit") continue;
                    const near = iceStrikeVictims(u);
                    if (!near.length) continue;
                    let score = 0;
                    for (const v of near) {
                        const hit = Math.min(Math.max(0, u.curAtk), Math.max(0, v.hp));
                        const kill = hit >= v.hp;
                        const val = hit * 1.1 + (kill ? 2.5 : 0) + (kill ? 0 : 1.2);
                        score += v.side === side ? -val : val;
                    }
                    score /= near.length; // цель выбирает случайного соседа
                    if (score > bestScore) { bestScore = score; best = u; }
                }
                return best ? { unit: best, score: bestScore } : null;
            };

            // «Зимние духи» (wis89): когда срабатывает ЛЮБАЯ ловушка (клеточная,
            // отмена, руна, приманка, ряд), каждое живое существо с меткой
            // trapGrow получает +1 к урону навсегда. side — ХОЗЯИН ловушки:
            // по нему же «Путь воды» (firstTrapEnergy) даёт +1⚡ за первое
            // за ход срабатывание. Зовётся в точках, где ловушка
            // снимается/тратится, — один раз на срабатывание, без повторов
            // «Рощи лоз».

            // «Призрачные споры» (grw15): проклятие вешается на существо врага —
            // когда оно наносит урон (существу, постройке, базе), СВОЯ база
            // получает столько же. Живёт на самом существе: смерть/побег
            // снимают проклятие вместе с ним (в слоты ловушек не попадает).
            A.addSpores = function addSpores(u) {
                u.spores = true;
                const mark = markNode("sporeMark", "spores", -36, -54); // очарование — справа, споры — слева
                u.node.addChild(mark);
                const p = cellXY(u.col, u.row);
                floatText(p.x, p.y - 60, "☣", 0xb7d178);
                fxEvent("poison", { x: p.x, y: p.y - 10, scale: 0.75 });
                sfx("chpoc");
            };
            // Отклик спор на урон: база стороны проклятого существа получает
            // столько же, сколько оно нанесло (checkEnd зовут вызывающие)
            // Отклик спор на урон: база стороны проклятого существа получает
            // столько же, сколько оно нанесло (checkEnd зовут вызывающие)
            A.procSpores = function procSpores(u, amount) {
                if (!u || !u.spores || !B.units.includes(u) || !(amount > 0)) return;
                damageBase(u.side, amount,
                    u.side === "p"
                        ? { x: 960, y: 840, fill: 0xff5f4e }
                        : { x: 960, y: 60, fill: 0xff8f6e });
                sfx("chpoc");
            };

            // «Защитный кокон» (grw19): цель получает «Защита 1» — любой урон
            // по ней уменьшается на 1 (режется в damageUnit). Коконы складываются,
            // бейдж показывает сумму; «Извлечение духа» снимает защиту целиком.
            // «Облачный шпиль» (wis106) добавляет к сумме ауру «Защита 1» —
            // unitProtectTotal считает её динамически, а этот помощник
            // синхронизирует бейдж (появление/гибель шпиля, очистка).

            // «Защитный кокон» (grw19): цель получает «Защита 1» — любой урон
            // по ней уменьшается на 1 (режется в damageUnit). Коконы складываются,
            // бейдж показывает сумму; «Извлечение духа» снимает защиту целиком.
            // «Облачный шпиль» (wis106) добавляет к сумме ауру «Защита 1» —
            // unitProtectTotal считает её динамически, а этот помощник
            // «Изменённый» (necMutant, W84 — спека юзера): когда СУЩЕСТВО
            // владельца ПОЛУЧАЕТ эффект (способность/метку), оно получает
            // ещё +1/+1. Вызывается во всех точках выдачи эффектов:
            // addProtect/addBerserk/addVenom/addExhuming (выдача с гейтом
            // внутри), ветки заклинаний «Некроз»/«Некро-наросты»/
            // «Трансформа»/колчаны/купол, передача «Извлечения функции»,
            // хук «Некро-стражей». Врождённые способности при призыве —
            // не «получение» (существо приходит с ними). Баффы СТАТОВ
            // (+N⚔/+N♥) — не эффекты (см. спеку «Вихрей магии»)
            A.onEffectGain = function onEffectGain(u) {
                if (!u || !B.units.includes(u) || !u.node) return;
                if (!heroAbilityDef(u.side, "effectGrow")) return;
                u.bonusAtk = (u.bonusAtk || 0) + 1;
                u.hp += 1;
                recalcAuras();
                const an = u.node.getChildByName("atk");
                if (an) an.text = String(u.curAtk);
                const hn = u.node.getChildByName("hp");
                if (hn) hn.text = String(u.hp);
                const p = cellXY(u.col, u.row);
                floatText(p.x, p.y - 39, "+1⚔ +1♥", 0xc79af0);
                fxEvent("buff", { x: p.x, y: p.y - 12, scale: 0.7 });
                punch(u.node);
                sfx("chpoc");
                onBuff(u, 1, 1); // «Корона леса» (W61): штатный хук усиления
            };

            // «Трансформа» (nec289, W84 — спека юзера): выдаёт цели 6
            // свойств — «Выкапывание 1», «Ответ 1», «Защита 1», «Сокрушение»,
            // «Берсерк 1», «Выстрел 1» — каждая штатным механизмом выдачи.
            // Общая для игрока (applySpellPInner) и ИИ
            // (enemyCastSpellEffect). Каждое полученное свойство —
            // отдельный «эффект» для способности «Изменённого»
            // (onEffectGain внутри: боссовское существо получает +6/+6)
            A.transformPackAct = function transformPackAct(u) {
                addExhuming(u, (u.exhuming || 0) + 1); // «Выкапывание 1»
                onEffectGain(u); // (+addExhuming не триггерит: врождённое/rebirth)
                if (!u.tagOver) u.tagOver = {};
                // «Ответ 1»: tagVal поверх печатного стакается
                // (врождённый counterSpike + выданные)
                u.tagOver.counterSpike = tagVal(u, "counterSpike") + 1;
                onEffectGain(u);
                u.protect = (u.protect || 0) + 1; // «Защита 1»
                refreshProtectMark(u);
                onEffectGain(u);
                u.crushGrant = true; // «Сокрушение» (crushHit читает поверх def.crush)
                onEffectGain(u);
                addBerserk(u, 1); // «Берсерк 1» (+хук внутри)
                u.quiverBonus = (u.quiverBonus || 0) + 1; // «Выстрел 1» (как «Полные колчаны»)
                onEffectGain(u);
            };

            // «Извлечение функции» (nec290, W84 — спека юзера): реестр
            // изымаемых эффектов — ПОЛОЖИТЕЛЬНЫЕ свойства существа:
            // def-способности «Извлечения духа» (PURGE_DEF_KEYS) плюс
            // выданные Защита/Берсерк/Выкапывание/Выстрел (колчаны) и
            // перманентный бонус урона. Негативные состояния (яд,
            // заморозка, путы, проклятия) — не «эффекты»: соседу их
            // передавать нельзя. Случайный выбор — «случайно один» спеки
            A.pickStealEffect = function pickStealEffect(u) {
                if (!u || !B.units.includes(u)) return null;
                const pool = [];
                for (const k of PURGE_DEF_KEYS)
                    if (u.def[k] !== undefined)
                        pool.push({ defKey: k, val: u.def[k] });
                if (u.protect) pool.push({ uKey: "protect", val: u.protect });
                if (u.berserk) pool.push({ uKey: "berserk", val: u.berserk });
                if (u.exhuming) pool.push({ uKey: "exhuming", val: u.exhuming });
                if (u.quiverBonus)
                    pool.push({ uKey: "quiverBonus", val: u.quiverBonus });
                if (u.bonusAtk)
                    pool.push({ uKey: "bonusAtk", val: u.bonusAtk });
                if (u.crushGrant) pool.push({ uKey: "crushGrant", val: true });
                if (u.staffRelic) pool.push({ uKey: "staffRelic", val: true });
                if (u.counterStrike) pool.push({ uKey: "counterStrike", val: true });
                if (u.insight) pool.push({ uKey: "insight", val: true }); // wis344
                if (u.tagOver && u.tagOver.counterSpike != null)
                    pool.push({ tagKey: "counterSpike",
                        val: u.tagOver.counterSpike });
                return pool.length ? pool[(Math.random() * pool.length) | 0]
                    : null;
            };
            // Снять изъятый эффект с цели: def-способность — деф подменяется
            // «очищенной» копией (паттерн «Извлечения духа», purgeUnit;
            // cardIdOf узнаёт карту по __base), выданные — обнуляются с
            // синхронизацией бейджа. Тик триггерит: цель ТЕРЯЕТ эффект
            A.stealEffectRemove = function stealEffectRemove(u, st) {
                if (st.defKey !== undefined) {
                    const def = Object.assign({}, u.def);
                    delete def[st.defKey];
                    def.__base = u.def.__base || u.def;
                    u.def = def;
                    recalcAuras(); // снесённая аура больше не действует
                } else {
                    if (st.uKey !== undefined) u[st.uKey] = 0;
                    if (st.uKey === "crushGrant") u.crushGrant = false;
                    if (st.tagKey !== undefined && u.tagOver)
                        delete u.tagOver[st.tagKey];
                    if (st.uKey === "protect") refreshProtectMark(u);
                    if (st.uKey === "berserk") { // бейдж «Берсерка» — снять
                        const mark = u.node.getChildByName("berserkMark");
                        if (mark) mark.destroy({ children: true });
                    }
                    if (st.uKey === "exhuming") updateExhumingMark(u);
                    if (st.uKey === "staffRelic") {
                        u.staffRelic = false;
                        removeStaffMark(u);
                    }
                    if (st.uKey === "counterStrike") {
                        u.counterStrike = false;
                        removeCounterMark(u);
                    }
                    if (st.uKey === "insight") {
                        u.insight = false;
                        removeInsightMark(u);
                    }
                    if (st.uKey === "bonusAtk") {
                        recalcAuras();
                        const an = u.node.getChildByName("atk");
                        if (an) an.text = String(u.curAtk);
                    }
                }
            };
            // Передать изъятый эффект соседу той же стороны; каждая выдача —
            // «получение эффекта» для «Изменённого» (onEffectGain)
            A.stealEffectGrant = function stealEffectGrant(v, st) {
                if (st.defKey !== undefined) {
                    // сосед получает def-способность: его деф клонируется
                    // так же, как при изъятии
                    const def = Object.assign({}, v.def);
                    def[st.defKey] = st.val;
                    def.__base = v.def.__base || v.def;
                    v.def = def;
                    recalcAuras(); // переданная аура начинает действовать
                    onEffectGain(v);
                } else {
                    if (st.uKey === "protect") {
                        v.protect = (v.protect || 0) + st.val;
                        refreshProtectMark(v);
                    }
                    if (st.uKey === "berserk") addBerserk(v, st.val);
                    if (st.uKey === "exhuming")
                        addExhuming(v, (v.exhuming || 0) + st.val);
                    if (st.uKey === "quiverBonus")
                        v.quiverBonus = (v.quiverBonus || 0) + st.val;
                    if (st.uKey === "bonusAtk") {
                        v.bonusAtk = (v.bonusAtk || 0) + st.val;
                        recalcAuras();
                        const an = v.node.getChildByName("atk");
                        if (an) an.text = String(v.curAtk);
                    }
                    if (st.uKey === "crushGrant") v.crushGrant = true;
                    if (st.uKey === "staffRelic") {
                        v.staffRelic = true;
                        addStaffMark(v);
                    }
                    if (st.uKey === "counterStrike") addCounterStrike(v);
                    if (st.uKey === "insight") addInsight(v);
                    if (st.tagKey !== undefined) {
                        if (!v.tagOver) v.tagOver = {};
                        v.tagOver[st.tagKey] = tagVal(v, st.tagKey) + st.val;
                    }
                    // addBerserk/addCounterStrike/addInsight уже триггерят внутри
                    if (st.uKey !== "berserk" && st.uKey !== "counterStrike"
                        && st.uKey !== "insight")
                        onEffectGain(v);
                }
            };

            // синхронизирует бейдж (появление/гибель шпиля, очистка).
            A.refreshProtectMark = function refreshProtectMark(u) {
                if (!u || !u.node) return;
                const total = A.unitProtectTotal(u);
                let mark = u.node.getChildByName("protectMark");
                if (total <= 0) {
                    if (mark) mark.destroy({ children: true });
                    return;
                }
                if (!mark) {
                    mark = markNode("protectMark", "protect", 36, -54); // зеркально меткам берсерка/спор
                    u.node.addChild(mark);
                }
                mark.getChildAt(1).text = String(total);
            };
            A.addProtect = function addProtect(u) {
                u.protect = (u.protect || 0) + 1;
                A.refreshProtectMark(u);
                const p = cellXY(u.col, u.row);
                floatText(p.x, p.y - 60, GAME_LOC.t("card.grw19.name"), 0x8cd0ef);
                fxEvent("ward", { x: p.x, y: p.y - 14, scale: 0.7 });
                punch(u.node);
                sfx("chpoc");
                A.onEffectGain(u); // «Изменённый» (W84): полученная «Защита»
            };

            // «Контрудар» (hon335): метка на существе — атакующий получает
            // урон, равный своей атаке, плюс «Защита» носителя (damageUnit).
            // Место — слева: справа обычно стоит «Защита»; повторное
            // наложение метку не дублирует
            A.addCounterStrike = function addCounterStrike(u) {
                if (!u || !B.units.includes(u)) return false;
                u.counterStrike = true;
                if (!u.node.getChildByName("counterMark")) {
                    u.node.addChild(markNode("counterMark", "counter", -36, -54));
                }
                const p = cellXY(u.col, u.row);
                floatText(p.x, p.y - 60,
                    "⟳ " + GAME_LOC.t("status.counter.name"), 0xffd08c);
                fxEvent("buff", { x: p.x, y: p.y - 12, scale: 0.72 });
                punch(u.node);
                sfx("chpoc");
                A.onEffectGain(u); // «Изменённый» (W84): полученный эффект
                return true;
            };
            A.removeCounterMark = function removeCounterMark(u) {
                const mark = u.node && u.node.getChildByName("counterMark");
                if (mark) mark.destroy({ children: true });
            };

            // «Прозрение» (wis344): метка на существе — когда носитель
            // получает ФАКТИЧЕСКИЙ урон, владелец получает 1⚡ и берёт
            // 1 карту (триггер в damageUnit — arenaDamage). Повторное
            // наложение ничего не добавляет; снимается «Извлечением духа»
            // и «Массовым психозом» (purgeUnit)
            A.addInsight = function addInsight(u) {
                if (!u || !B.units.includes(u) || u.def.type !== "unit") return false;
                if (u.insight) return false;
                u.insight = true;
                if (u.node && !u.node.getChildByName("insightMark"))
                    u.node.addChild(markNode("insightMark", "insight", 36, -54));
                const p = cellXY(u.col, u.row);
                floatText(p.x, p.y - 66,
                    "✦ " + GAME_LOC.t("status.insight.name"), 0x8cd0ef);
                fxEvent("buff", { x: p.x, y: p.y - 12, scale: 0.72 });
                punch(u.node);
                sfx("chpoc");
                A.onEffectGain(u); // «Изменённый» (W84): полученный эффект
                return true;
            };
            A.removeInsightMark = function removeInsightMark(u) {
                const mark = u.node && u.node.getChildByName("insightMark");
                if (mark) mark.destroy({ children: true });
            };

            // «Ядовитость N» (grw29): метка на существе — его атаки вешают на
            // цель «Яд» N. «Яд M» копится на отравленном; в начале хода
            // владельца (до марша) существо теряет M жизней

            // «Ядовитость N» (grw29): метка на существе — его атаки вешают на
            // цель «Яд» N. «Яд M» копится на отравленном; в начале хода
            // владельца (до марша) существо теряет M жизней
            A.addVenom = function addVenom(u, n) {
                u.venom = (u.venom || 0) + n;
                let mark = u.node.getChildByName("venomMark");
                if (!mark) {
                    mark = markNode("venomMark", "venom", 18, -66); // запутанность по центру, яд слева
                    u.node.addChild(mark);
                }
                mark.getChildAt(1).text = String(u.venom);
                const p = cellXY(u.col, u.row);
                floatText(p.x, p.y - 66, `☠ ${u.venom}`, 0x9fd489);
                fxEvent("poison", { x: p.x, y: p.y - 10, scale: 0.64 });
                punch(u.node);
                sfx("chpoc");
                A.onEffectGain(u); // «Изменённый» (W84): полученная «Ядовитость»
            };
            A.addPoison = function addPoison(u, m) {
                if (!B.units.includes(u)) return; // цель умерла от самой атаки
                u.poison = (u.poison || 0) + m;
                let mark = u.node.getChildByName("poisonMark");
                if (!mark) {
                    mark = markNode("poisonMark", "poison", -18, -66);
                    u.node.addChild(mark);
                }
                mark.getChildAt(1).text = String(u.poison);
                const p = cellXY(u.col, u.row);
                floatText(p.x, p.y - 60, "☠", 0xb7d178);
                fxEvent("poison", { x: p.x, y: p.y - 10, scale: 0.72 });
                sfx("chpoc");
            };
            // Начало хода стороны, ДО марша: каждое отравленное её существо
            // (и отравленная постройка — «Яд» от «Короедов» grw330) теряет
            // жизни по мощности яда (штатный урон — яд может убить).
            // Правило «Яда» (спека dec144): при срабатывании мощность яда
            // на выжившем +1 — яд растёт с каждым тиком (действует на весь
            // эффект «Яд», включая «Ядовитость» grw29 и яд на постройках).
            // «Анчар» (grw332): пока постройка на поле, эффект яда в игре
            // срабатывает дважды — тик повторяется (урон и рост мощности)
            A.poisonTick = function poisonTick(side) {
                // W381: тики по разным целям — с паузой 0.2с (повтор по той
                // же цели из-за «Анчара» — без паузы)
                const units = B.units.slice().filter((u) =>
                    u.side === side && u.poison > 0);
                let ui = 0, rep = 0, reps = 1;
                A.paceSeries(() => {
                    for (;;) {
                        if (ui >= units.length) return null;
                        const u = units[ui];
                        if (!B.units.includes(u) || !(u.poison > 0)) {
                            ui++; rep = 0; continue;
                        }
                        if (rep === 0) {
                            reps = B.units.some((b) => b.def && b.def.anthar
                                && B.units.includes(b)) ? 2 : 1;
                        }
                        if (rep >= reps) { ui++; rep = 0; continue; }
                        rep += 1;
                        return { key: u, run: () => {
                            if (!B.units.includes(u) || !(u.poison > 0)) return;
                            const p = cellXY(u.col, u.row);
                            floatText(p.x, p.y - 60, `☠ −${u.poison}`, 0xb7d178);
                            damageUnit(u, u.poison, null, "poison");
                            if (B.units.includes(u)) { // умерло — маркер не трогаем
                                u.poison += 1;
                                const mark = u.node.getChildByName("poisonMark");
                                if (mark) mark.getChildAt(1).text = String(u.poison);
                            }
                        } };
                    }
                }, { finish: () => { refreshHud(); checkEnd(); } });
            };
            // «Опутывание N» (grw35): корни держат существо на месте — оно
            // пропускает перемещение в начале своего хода, счётчик тает на 1;
            // на ноль — эффект снят. Атака по стоящему впереди врагу остаётся
            // «Опутывание N» (grw35): корни держат существо на месте — оно
            // пропускает перемещение в начале своего хода, счётчик тает на 1;
            // на ноль — эффект снят. Атака по стоящему впереди врагу остаётся
            A.addEntangle = function addEntangle(u, n) {
                if (!B.units.includes(u)) return; // цель умерла от той же ловушки
                u.entangle = (u.entangle || 0) + n;
                let mark = u.node.getChildByName("entangleMark");
                if (!mark) {
                    mark = markNode("entangleMark", "entangle", -36, -66); // опутывание — левее яда
                    u.node.addChild(mark);
                }
                mark.getChildAt(1).text = String(u.entangle);
                const p = cellXY(u.col, u.row);
                floatText(p.x, p.y - 60, "≡", 0xc9a06a);
                fxEvent("seal", { x: p.x, y: p.y + 8, color: 0xc9a06a, scale: 0.8 });
                sfx("chpoc");
            };
            A.removeEntangleMark = function removeEntangleMark(u) {
                const mark = u.node && u.node.getChildByName("entangleMark");
                if (mark) mark.destroy({ children: true });
            };
            // «Защита от заклинаний» (способность Миры, u.spellWard): метка
            // синим знаком на жетоне — зеркально меткам очарования/берсерка
            // «Защита от заклинаний» (способность Миры, u.spellWard): метка
            // синим знаком на жетоне — зеркально меткам очарования/берсерка
            A.addWardMark = function addWardMark(u) {
                if (u.node.getChildByName("wardMark")) return;
                const mark = markNode("wardMark", "ward", 36, -54);
                u.node.addChild(mark);
                const p = cellXY(u.col, u.row);
                fxEvent("ward", { x: p.x, y: p.y - 14, scale: 0.72 });
            };
            A.removeWardMark = function removeWardMark(u) {
                const mark = u.node && u.node.getChildByName("wardMark");
                if (mark) mark.destroy({ children: true });
            };
            // «Посох-реликвия» (wis304): метка «↻» — существо повторяет
            // перемещение/атаку/способность (сам эффект — u.staffRelic,
            // см. staffRelicAct/staffAttackEcho в arenaCombat/arenaFlow)
            A.addStaffMark = function addStaffMark(u) {
                if (!u || !u.node || u.node.getChildByName("staffMark")) return;
                const mark = markNode("staffMark", "staff", 0, -54);
                u.node.addChild(mark);
                const p = cellXY(u.col, u.row);
                fxEvent("buff", { x: p.x, y: p.y - 12, color: 0xd9b45c, scale: 0.72 });
            };
            A.removeStaffMark = function removeStaffMark(u) {
                const mark = u.node && u.node.getChildByName("staffMark");
                if (mark) mark.destroy({ children: true });
            };

            // «Берсерк N»: бейдж с числом N на жетоне зеркально метке
            // «Огненного дыхания»; в марш своего хода существо атакует
            // N дополнительных раз и платит за каждую 1 жизнью (см. marchSide).
            // W260 (баг юзера): на бейдже — значение эффекта N, как у прочих
            // меток с числом (было «×(N+1)» — всего атак, наследие «Двойной
            // атаки»: «Берсерк 2» показывал «×3»)
            A.addBerserk = function addBerserk(u, n) {
                u.berserk = (u.berserk || 0) + n;
                let mark = u.node.getChildByName("berserkMark");
                if (!mark) {
                    mark = markNode("berserkMark", "berserk", -36, -54);
                    u.node.addChild(mark);
                }
                mark.getChildAt(1).text = String(u.berserk);
                const p = cellXY(u.col, u.row);
                floatText(p.x, p.y - 66, GAME_LOC.t("status.berserk.name")
                    + ` ${u.berserk}`, 0xffb26e);
                fxEvent("buff", { x: p.x, y: p.y - 12, color: 0xff8a5e, scale: 0.72 });
                A.onEffectGain(u); // «Изменённый» (W84): полученный «Берсерк»
            };

            // ── W348: значки эффектов по полям юнита ────────────────────
            // Часть эффектов живёт на существе только полем (u.airShield,
            // u.guardG, u.crushGrant …): ставят и снимают его десятки мест —
            // заклинания игрока и ИИ, ловушки, дары, «Извлечение функции»,
            // purgeUnit, копия существа, подъём сейва. Значок таких эффектов
            // (записи EFFECT_MARKS с полем key — arenaHand) рисуется здесь,
            // по самому полю: раз в кадр (frameStep) узел сверяется с
            // юнитом. Чистая картинка — логика боя сюда не смотрит (сим
            // функцию глушит).
            // Тут же метки жетона расходятся, чтобы не закрывать друг друга:
            // новая встаёт на своё место, занято — на первое свободное:
            // вниз по своему боку, затем по другому, голова — в последнюю
            // очередь (там лицо, а над ним — статы существа клеткой выше);
            // стоящие метки не двигаются
            const MARK_SIDE = [[36, -54], [44, -26], [46, 2]];
            const MARK_NEAR = 25 * 25; // ближе — значки (28 px) перекрываются
            const placeMarks = (marks) => {
                const free = (m, x, y) => !marks.some((o) => o !== m && o.placed
                    && (o.x - x) ** 2 + (o.y - y) ** 2 < MARK_NEAR);
                for (const m of marks) {
                    if (m.placed) continue;
                    if (!free(m, m.x, m.y)) {
                        const k = m.x < 0 ? -1 : 1;
                        const slot = [...MARK_SIDE.map((s) => [s[0] * k, s[1]]),
                            ...MARK_SIDE.map((s) => [-s[0] * k, s[1]]),
                            [0, -66], [0, -94]].find((s) => free(m, s[0], s[1]));
                        if (slot) m.position.set(slot[0], slot[1]);
                    }
                    m.placed = true;
                }
            };
            A.syncFxMarks = function syncFxMarks() {
                for (const u of B.units) {
                    const n = u.node;
                    if (!n || n.destroyed) continue;
                    for (const name in EFFECT_MARKS) {
                        const mk = EFFECT_MARKS[name];
                        if (!mk.key) continue; // метку ведёт своя функция
                        const on = mk.on(u);
                        let mark = n.getChildByName(name);
                        if (!on) {
                            if (mark) mark.destroy({ children: true });
                            continue;
                        }
                        if (!mark) {
                            mark = markNode(name, mk.key, mk.x, -54);
                            n.addChild(mark);
                        }
                        const v = mk.val(u), tx = mark.getChildAt(1);
                        const txt = v > 0 ? String(v) : "";
                        if (tx.text !== txt) tx.text = txt;
                    }
                    if (n.children.some((c) => c.isMark && !c.placed))
                        placeMarks(n.children.filter((c) => c.isMark));
                }
            };
        }
    };
})();
