// СЦЕНА «АРЕНА»: хуки атак и разовые эффекты — что происходит ПОСЛЕ удара
// (сокрушение, всплески, наложение яда/льда), спецудары (лучники, волки,
// гроза), отражение/пузырь, сбросы и руны.
// Модуль только вешает функции/состояние на общий контекст A (см. arenaCore.js);
// внутри установщика — with (A), поэтому тела видят общие имена как раньше.
(function () {
    globalThis.GAME_ARENA.installCombat = function installCombat(A) {
        with (A) {
            // ── Хуки атаки (марш, берсерк, «Скорость 1») ──────────────────────
            // «Старейший древоброд» (grw28), «Сокрушение»: после удара лишний
            // урон — разница между уроном атаки и жизнями цели ДО удара —
            // переходит в базу противника
            A.crushHit = function crushHit(attacker, dmg, hpBefore) {
                if (!attacker || !attacker.def
                    || (!attacker.def.crush && !attacker.crushGrant // sg243 «Древомощь»
                        && !epochCrush(attacker))
                    || !B.units.includes(attacker) || dmg <= 0) return;
                // «Армия тьмы» (decArmy, W363): существо с уроном 1 уже
                // ударило по цели на 1 сильнее (damageUnit) — перелив
                // «Сокрушения» считается от усиленного урона
                // W380: тот же порядок, что в damageUnit — 1⚔ до ауры Короля
                let hit = dmg;
                if (A.armyOneAtk(attacker)) {
                    const hdA = heroAbilityDef(attacker.side, "armyDmg");
                    if (hdA) hit += hdA.abilityVal || 1;
                }
                const raw = hit - hpBefore;
                if (raw <= 0) return;
                // «Пастух росянок»: Сокрушение — способность Растения, лишний
                // урон списывается в базу дважды; «Отряд стрелков» (W72):
                // урон способности существа — на 1 больше
                const excess = raw * (1 + (attacker.def.plant ? plantEcho(attacker.side) : 0));
                damageBase(attacker.side === "p" ? "e" : "p",
                    abilDmgBump(attacker, excess),
                    attacker.side === "p"
                        ? { x: 960, y: 60, fill: 0xff8f6e }
                        : { x: 960, y: 840, fill: 0xff5f4e });
                sfx("crash");
                heroElementalDraw(attacker); // «Сонм духов»: способность элементаля
            };
            // «Древоброд глухой чащи» (grw31): при атаке урон атаки получают
            // ВСЕ существа и постройки по соседству (верт/гориз) с САМИМ
            // древобродом. Атакованная цель исключена — ей уже достался удар;
            // сам древоброд от собственного всплеска не страдает.
            // «Древоброд глухой чащи» (grw31): при атаке урон атаки получают
            // ВСЕ существа и постройки по соседству (верт/гориз) с САМИМ
            // древобродом. Атакованная цель исключена — ей уже достался удар;
            // сам древоброд от собственного всплеска не страдает.
            A.thicketSplash = function thicketSplash(attacker, target) {
                if (!attacker || !attacker.def || !attacker.def.thicket
                    || !B.units.includes(attacker)) return;
                // «Пастух росянок»: всплеск — способность Растения, бьёт дважды
                const times = 1 + (attacker.def.plant ? plantEcho(attacker.side) : 0);
                const ctx = { hint: "mass" };
                let round = 0, list = [], idx = 0;
                A.paceSeries(() => {
                    for (;;) {
                        if (round >= times) return null;
                        if (idx >= list.length) {
                            round++;
                            if (round > times) return null;
                            list = B.units.slice();
                            idx = 0;
                        }
                        const v = list[idx++];
                        if (v === attacker || v === target
                            || !B.units.includes(v)) continue;
                        if (Math.abs(v.col - attacker.col)
                            + Math.abs(v.row - attacker.row) !== 1) continue;
                        // «Отряд стрелков» (W72): всплеск — способность
                        return { key: v, run: () => {
                            if (!B.units.includes(v)) return;
                            damageUnit(v, abilDmgBump(attacker, attacker.curAtk),
                                attacker, "sword");
                        } };
                    }
                }, { ctx });
            };
            // «Поджигатель» (tim238, просил юзер): при атаке существа или
            // постройки его урон получают ВСЕ существа и постройки по
            // соседству (верт/гориз) с АТАКОВАННЫМ — обеих сторон (в спеке
            // «всем»), атакующий и атакованный исключены. Бьёт только при
            // атаке СУЩЕСТВОМ/ПОСТРОЙКОЙ — удар по базе без всплеска
            A.fireSplash = function fireSplash(attacker, target) {
                if (!attacker || !attacker.def || !attacker.def.fireSplash
                    || !B.units.includes(attacker) || !target) return;
                const list = B.units.slice();
                let idx = 0;
                A.paceSeries(() => {
                    for (;;) {
                        const v = list[idx++];
                        if (!v) return null;
                        if (v === attacker || v === target
                            || !B.units.includes(v)) continue;
                        if (Math.abs(v.col - target.col)
                            + Math.abs(v.row - target.row) !== 1) continue;
                        // «Отряд стрелков» (W72): всплеск — способность
                        return { key: v, run: () => {
                            if (!B.units.includes(v)) return;
                            damageUnit(v, abilDmgBump(attacker, attacker.curAtk),
                                attacker, "sword");
                        } };
                    }
                }, { ctx: { hint: "mass" } });
            };
            // «Пламень N» (sth302 «Дары Матузорга», W137 — спека юзера):
            // атакуя существо или постройку, носитель наносит N урона ВСЕМ
            // существам и постройкам в ГОРИЗОНТАЛЬНОМ РЯДУ атакуемого —
            // обеих сторон (в спеке «всем»); атакующий и атакованный
            // исключены (прецедент «Поджигателя»). Урон фиксированный
            // (метки u.flameG, складываются; def.flameOnHit — для будущих
            // карт), не по curAtk. Удар по базе — без пламени (нет ряда
            // атакуемого). Стихийный всплеск по ряду — как fireSplash,
            // способность (abilDmgBump)
            A.flameSplash = function flameSplash(attacker, target) {
                if (!attacker || !B.units.includes(attacker) || !target) return;
                const n = ((attacker.def && attacker.def.flameOnHit) || 0)
                    + (attacker.flameG || 0);
                if (!n) return;
                const list = B.units.slice();
                let idx = 0;
                A.paceSeries(() => {
                    for (;;) {
                        const v = list[idx++];
                        if (!v) return null;
                        if (v === attacker || v === target
                            || !B.units.includes(v)) continue;
                        if (v.row !== target.row) continue;
                        return { key: v, run: () => {
                            if (!B.units.includes(v)) return;
                            damageUnit(v, abilDmgBump(attacker, n), attacker, "sword");
                        } };
                    }
                }, { ctx: { hint: "mass" } });
            };
            // «Круговая атака» (grw34): цель наносит 1 урон каждому соседу
            // (верт/гориз) — существам и постройкам обеих сторон (фикс 1,
            // аура алтаря не добавляется)
            A.novaSplash = function novaSplash(u) {
                if (!u || !B.units.includes(u)) return;
                const ctx = { hint: "mass", spell: A.spellCasting,
                    castSide: A.castSide };
                const list = B.units.slice();
                let idx = 0;
                A.paceSeries(() => {
                    for (;;) {
                        const v = list[idx++];
                        if (!v) return null;
                        if (v === u || !B.units.includes(v)) continue;
                        if (Math.abs(v.col - u.col) + Math.abs(v.row - u.row) !== 1) continue;
                        return { key: v, run: () => {
                            if (!B.units.includes(v)) return;
                            damageUnit(v, 1, u, "dam");
                        } };
                    }
                }, { ctx, finish: () => { refreshHud(); checkEnd(); } });
            };
            // «Ядовитость N» («Отравленные лезвия» grw29): атака по существу
            // противника вешает на него «Яд» N (свой яд не расплёскивается,
            // постройки не травятся)
            // «Ядовитость N» («Отравленные лезвия» grw29): атака по существу
            // противника вешает на него «Яд» N (свой яд не расплёскивается,
            // постройки не травятся)
            A.venomApply = function venomApply(attacker, target) {
                if (!attacker || !(attacker.venom > 0) || !B.units.includes(attacker)) return;
                if (!target || target.def.type !== "unit" || target.side === attacker.side
                    || !B.units.includes(target)) return;
                addPoison(target, attacker.venom);
            };

            // «Снежный элементаль» (wis90): после его атаки по существу
            // противника цель получает −1 к урону навсегда (bonusAtk, как
            // «Слабость»; recalcAuras клампит урон в 0). Постройки не
            // трогаем — у них нет урона, а «существо противника» в тексте.

            // «Снежный элементаль» (wis90): после его атаки по существу
            // противника цель получает −1 к урону навсегда (bonusAtk, как
            // «Слабость»; recalcAuras клампит урон в 0). Постройки не
            // трогаем — у них нет урона, а «существо противника» в тексте.
            A.frostAttack = function frostAttack(attacker, target) {
                if (!attacker || !attacker.def || !attacker.def.frostAttack
                    || !B.units.includes(attacker)) return;
                if (!target || target.def.type !== "unit" || target.side === attacker.side
                    || !B.units.includes(target)) return;
                target.bonusAtk = (target.bonusAtk || 0) - 1;
                recalcAuras();
                const p = cellXY(target.col, target.row);
                floatText(p.x, p.y - 39, "−1⚔", 0x8cd0ef);
                fxEvent("ice", { x: p.x, y: p.y - 12, scale: 0.72 });
                punch(target.node);
                sfx("chpoc");
                heroElementalDraw(attacker); // «Сонм духов»: способность элементаля
            };

            // «Кружащая стая» (hwSwarm, W75 — спека юзера): когда существо
            // владельца с «Полётом» перелетает через существо противника,
            // существо противника получает −1/−1. Вызов — в точке перелёта
            // (марш, arenaFlow: прыжок unitHasFly за блокера). Ноль жизней
            // убивает — killUnit, как обычная гибель (checkEnd зовёт марш)
            A.flyCurse = function flyCurse(flyer, victim) {
                if (!flyer || !B.units.includes(flyer)) return;
                if (!heroAbilityDef(flyer.side, "flyCurse")) return;
                if (!victim || victim.def.type !== "unit"
                    || !B.units.includes(victim)) return;
                victim.bonusAtk = (victim.bonusAtk || 0) - 1;
                victim.hp -= 1;
                recalcAuras(); // подпись урона обновляет сама
                const vp = cellXY(victim.col, victim.row);
                const hn = victim.node.getChildByName("hp");
                if (hn) hn.text = String(Math.max(0, victim.hp));
                floatText(vp.x, vp.y - 39, "−1⚔ −1♥", 0x8cd0ef);
                fxEvent("ice", { x: vp.x, y: vp.y - 12, scale: 0.72 });
                punch(victim.node);
                sfx("chpoc");
                if (victim.hp <= 0) killUnit(victim, flyer);
            };

            // «Старший ледовик» (wis95): после атаки — «Заморожен 1»
            // ВРАЖЕСКИМ существам СЛЕВА И СПРАВА от САМОГО ЛЕДОВИКА
            // (только клетки его ряда; поправка юзера W422 — свои не
            // задеваются). Позиция цели роли не играет. Постройки не
            // морозятся (addFrozen их пропускает). Сторона атакующего —
            // владелец эффекта для способности героя «Ледяная суета».
            A.frostNeighbors = function frostNeighbors(attacker) {
                if (!attacker || !attacker.def || !attacker.def.frostNeighbors
                    || !B.units.includes(attacker)) return;
                for (const dc of [-1, 1]) {
                    const v = unitAt(attacker.col + dc, attacker.row);
                    if (v && v !== attacker && v.side !== attacker.side)
                        addFrozen(v, 1, attacker.side);
                }
                heroElementalDraw(attacker); // «Сонм духов»: способность элементаля
            };

            // «Вампир» (dec132, просил юзер): после атаки (существом или по
            // базе) получает 1 жизнь; вызывается из всех точек атаки рядом
            // с остальными хуками (сокрушение/чаща/яд/руна)
            A.vampireHeal = function vampireHeal(u) {
                // «Вампиризм N» (gwd301 «Дары Акралона», W136 — спека юзера):
                // метка на единице поля (u.vampHpG) работает как def.vampHeal
                // («Вампир» dec132) — лечение после нанесения урона
                if (!u || u.def.type !== "unit" || !B.units.includes(u)) return;
                const n = (u.def && u.def.vampHeal) || u.vampHpG || 0;
                if (!n) return;
                healUnit(u, n);
            };

            // «Проросший огр» (sg242, W54 спека юзера): после своей атаки
            // (по существу или по базе) получает +2 к урону и +2 к жизням
            // (growOnAttack). Жизни здесь — текущий пул (как у «Дара леса»)
            A.ogrGrow = function ogrGrow(u) {
                if (!u || !u.def || !u.def.growOnAttack
                    || !B.units.includes(u)) return;
                const n = u.def.growOnAttack;
                u.bonusAtk = (u.bonusAtk || 0) + n;
                recalcAuras();
                u.hp += n;
                const an = u.node.getChildByName("atk");
                if (an) an.text = String(u.curAtk);
                const hn = u.node.getChildByName("hp");
                if (hn) hn.text = String(u.hp);
                const p = cellXY(u.col, u.row);
                floatText(p.x, p.y - 39, `+${n}⚔ +${n}♥`, 0x9fd489);
                fxEvent("buff", { x: p.x, y: p.y - 12, scale: 0.8 });
                sfx("chpoc");
                packFrenzy(u); // «Безумие стаи»: способность огра сработала
                onBuff(u, n, n); // «Белая пуща» (W61)
            };

            // «Большой размер» (sgrBig — герой «Рыжего леса», W54 спека
            // юзера): когда СУЩЕСТВО героя с уроном 6+ атакует (существо
            // или базу), оно наносит 1 урон базе противника (bigStomp)
            A.bigStomp = function bigStomp(u) {
                if (!u || !B.units.includes(u)) return;
                if ((u.curAtk || 0) < 6) return;
                const hd = heroAbilityDef(u.side, "bigStomp");
                if (!hd) return;
                heroAbilUse(u.side, "bigStomp"); // W124
                const op = u.side === "p" ? "e" : "p";
                damageBase(op, hd.abilityVal || 1,
                    op === "p"
                        ? { x: cellXY(u.col, GRID - 1).x,
                            y: cellXY(u.col, GRID - 1).y + 15, fill: 0xff8f6e }
                        : { x: cellXY(u.col, 0).x,
                            y: cellXY(u.col, 0).y - 15, fill: 0xffb26e });
                sfx("chpoc");
            };

            // «Безумие стаи» (sgrPack — враг 3-го этажа «Рыжего леса», W56
            // спека юзера): когда срабатывает способность СУЩЕСТВА
            // владельца — 1 урон базе противника. Работает у обеих сторон;
            // точки вызова packFrenzy — места фактического срабатывания
            // способностей существ: призывные хуки addUnit, ogrGrow/
            // afterAttackPush (после атаки), predator (смерть другого
            // существа), summonDruidWolf (выживание после урона),
            // fleeCoward (сбегание в начале хода), druidEnergy (энергия
            // за чужой призыв)
            A.packFrenzy = function packFrenzy(u) {
                if (!u || u.def.type !== "unit" || !B.units.includes(u)) return;
                const hd = heroAbilityDef(u.side, "packFrenzy");
                if (!hd) return;
                heroAbilUse(u.side, "packFrenzy"); // W124
                const op = u.side === "p" ? "e" : "p";
                damageBase(op, hd.abilityVal || 1,
                    op === "p"
                        ? { x: cellXY(u.col, GRID - 1).x,
                            y: cellXY(u.col, GRID - 1).y + 15, fill: 0x9fb06e }
                        : { x: cellXY(u.col, 0).x,
                            y: cellXY(u.col, 0).y - 15, fill: 0x9fb06e });
                sfx("chpoc");
            };

            // «Ответный разряд» (hwDischarge — враг 2-го этажа «Небесного
            // дворца», W76 спека юзера): когда способность СУЩЕСТВА или
            // ПОСТРОЙКИ владельца срабатывает ВО ВРЕМЯ ХОДА ПРОТИВНИКА —
            // 1 урон случайному врагу: существо, постройка или база
            // противника (все наравне, цель честно случайная). Работает
            // у обеих сторон. Вызовы — в точках фактического срабатывания
            // способностей, возможных на чужом ходу: «Ответ» (damageUnit —
            // атака всегда на ходу атакующего), «Крепостной ров»/
            // «Краевой камень» (afterMoved существа противника), «Нищий»
            // (способность на смерть). Ход читает B.turnSide — его ставят
            // playerTurnStart/enemyTurn (phase в окнах «anim» сторону не
            // называет). Способности «своего» хода (Торговец, Полевой
            // медик, Деревня, тик «Ауры света») условие не проходят.
            // opts.dead — носитель уже удалён с поля («Нищий»); урон
            // пинга — не обычная атака (snd "dam", killer нет): «Защиту»
            // режет, «Воздушный щит» гасит
            A.reactShotPing = function reactShotPing(u, opts = {}) {
                if (!u || !u.def) return;
                if (!opts.dead && !B.units.includes(u)) return;
                const hd = heroAbilityDef(u.side, "reactShot");
                if (!hd) return;
                if (B.turnSide === u.side) return; // сработало на своём ходу
                heroAbilUse(u.side, "reactShot"); // W124
                const op = u.side === "p" ? "e" : "p";
                const foes = B.units.filter((v) => v.side === op);
                const k = (Math.random() * (foes.length + 1)) | 0; // + база
                if (k < foes.length) {
                    const v = foes[k];
                    const p = cellXY(v.col, v.row);
                    floatText(p.x, p.y - 66, String(hd.abilityVal || 1), 0xff8f6e);
                    damageUnit(v, hd.abilityVal || 1, null, "dam");
                } else {
                    damageBase(op, hd.abilityVal || 1,
                        op === "p"
                            ? { x: cellXY(u.col, GRID - 1).x,
                                y: cellXY(u.col, GRID - 1).y + 15, fill: 0xff8f6e }
                            : { x: cellXY(u.col, 0).x,
                                y: cellXY(u.col, 0).y - 15, fill: 0xff8f6e });
                }
                sfx("chpoc");
            };

            // «Элементаль молнии» (hw266, W77 спека юзера): бьёт dmg урона
            // (по спеке 1) СЛУЧАЙНОМУ врагу — существа и постройки плюс база
            // наравне (тот же пул, что у «Ответного разряда»). Зовётся из
            // afterSpellPlayed/afterTrapPlaced (arenaCards) — места розыгрыша
            // заклинаний/ловушек владельцем. Урон — НЕ обычная атака (killer
            // нет, snd "dam"): «Защита» режет, «Воздушный щит» гасит
            A.zapRandomFoe = function zapRandomFoe(u, dmg = 1) {
                if (!u || !u.def || !B.units.includes(u)) return;
                // W284: разряд — урон источника-существа (Таннар усиливает
                // его счётчиками стихий «Элементаля молнии»)
                A.withDmgSrc({ side: u.side, def: u.def }, () => {
                const op = u.side === "p" ? "e" : "p";
                const foes = B.units.filter((v) => v.side === op);
                const k = (Math.random() * (foes.length + 1)) | 0; // + база
                const p0 = cellXY(u.col, u.row);
                floatText(p0.x, p0.y - 96, "⚡", 0xffe08c);
                if (k < foes.length) {
                    const v = foes[k];
                    const p = cellXY(v.col, v.row);
                    floatText(p.x, p.y - 66, String(dmg), 0xffe08c);
                    damageUnit(v, dmg, null, "dam");
                } else {
                    damageBase(op, dmg,
                        op === "p"
                            ? { x: cellXY(u.col, GRID - 1).x,
                                y: cellXY(u.col, GRID - 1).y + 15, fill: 0xffe08c }
                            : { x: cellXY(u.col, 0).x,
                                y: cellXY(u.col, 0).y - 15, fill: 0xffe08c });
                }
                sfx("chpoc");
                });
            };

            // ── «Белая пуща» (W61, спека юзера): единый хук УСИЛЕНИЯ ────────
            // Вызывается ПОСЛЕ фактического применения баффа существу из
            // всех точек усиления: заклинания игрока (applySpellPInner) и
            // ИИ (enemyCastSpellEffectInner), способности существ (ogrGrow,
            // slimeGain, predator, fatBelly, spellGrow, spellBuffAura,
            // trapGrow), прыжок через портал. opts.fromTrigger помечает
            // применения, порождённые самим хуком (эхо Короны, соседи
            // волка): они НЕ триггерят хуки снова — иначе две Короны или
            // два волка рядом зацикливаются. Призывные подстройки статов
            // (keeperScale, energyToStats, forge при призыве и т.п.) — НЕ
            // усиления, onBuff из addUnit не зовётся.
            A.onBuff = function onBuff(u, atk, hp, opts = {}) {
                // W73 («Лесной оплот»): усиление ПОСТРОЙКИ под боссом —
                // тоже усиление существа (эхо Короны, волк лечат/усиливают
                // её как существо); без героя 73 — только существа
                if (!u || !effCreature(u) || !B.units.includes(u)) return;
                if (opts.fromTrigger || (!atk && !hp)) return;
                const side = u.side;
                // «Корона леса» (gh251): когда СВОЁ существо получает
                // усиление, оно получает это усиление ещё 1 раз. Каждая
                // Корона на поле владельца — по одному повтору дельты.
                // W73: усиленной может быть и ПОСТРОЙКА (босс) —Корона
                // повторяет и ей
                const crowns = B.units.filter((b) => b !== u && b.side === side
                    && b.def.type === "building" && b.def.buffEcho
                    && B.units.includes(b));
                for (let i = 0; i < crowns.length; i++) {
                    if (atk) u.bonusAtk = (u.bonusAtk || 0) + atk;
                    if (hp) u.hp += hp;
                    recalcAuras();
                    const an = u.node.getChildByName("atk");
                    if (an) an.text = String(u.curAtk);
                    const hn = u.node.getChildByName("hp");
                    if (hn) hn.text = String(u.hp);
                    const p = cellXY(u.col, u.row);
                    floatText(p.x, p.y - 39,
                        `+${atk || 0}⚔${hp ? ` +${hp}♥` : ""}`, 0x9fd489);
                    fxEvent("buff", { x: p.x, y: p.y - 12, scale: 0.7 });
                    sfx("chpoc");
                }
                // «Белый волк» (жетон gh252): когда волк получает усиление,
                // все соседние (верт/гориз) СВОИ существа получают
                // +1 к урону и +1 к жизням (W73: и постройки босса —
                // «существами для эффектов»)
                if (u.def.wolfPack) {
                    for (const v of B.units.slice()) {
                        if (v === u || v.side !== side
                            || !effCreature(v) || !B.units.includes(v))
                            continue;
                        if (Math.abs(v.col - u.col) + Math.abs(v.row - u.row) !== 1)
                            continue;
                        v.bonusAtk = (v.bonusAtk || 0) + 1;
                        v.hp += 1;
                        recalcAuras();
                        const an2 = v.node.getChildByName("atk");
                        if (an2) an2.text = String(v.curAtk);
                        const hn2 = v.node.getChildByName("hp");
                        if (hn2) hn2.text = String(v.hp);
                        const p2 = cellXY(v.col, v.row);
                        floatText(p2.x, p2.y - 39, "+1⚔ +1♥", 0x9fd489);
                        fxEvent("buff", { x: p2.x, y: p2.y - 12, scale: 0.7 });
                        sfx("chpoc");
                    }
                }
                // «Зелёные рыцари» (ghKnight — враг 1-го этажа «Белой пущи»):
                // когда существо владельца получает усиление, его база
                // лечится на 1 жизнь (healBase — единая точка лечения базы)
                const hd = heroAbilityDef(side, "buffHeal");
                if (hd) {
                    heroAbilUse(side, "buffHeal"); // W124
                    healBase(side, hd.abilityVal || 1);
                    sfx("chpoc");
                }
            };

            // «Выросшие духи» (wis96): после перемещения разыгрывает ловушку
            // из руки владельца на пустую соседнюю (верт/гориз) клетку БЕЗ
            // траты энергии. Берётся первая подходящая ловушка руки: руна и
            // «Призрачные споры» вешаются на существо — им нужна не пустая
            // клетка, поэтому они пропускаются. Клетка — без существа и без
            // своей ловушки (веер «?» не плодим); приоритет — клетка впереди
            // по маршу, затем бока, затем тыл.

            // «Проросший кабан» (grw13): после атаки по существу отталкивает
            // его на клетку дальше от себя, если та свободна (постройки не
            // оттолкнуть, умирающая цель не толкается). Втолкнули на чужую
            // ловушку — она срабатывает, как от шага.
            A.afterAttackPush = function afterAttackPush(u, occ) {
                if (!u || !u.def || u.def.ability !== "pushBack") return;
                if (!B.units.includes(u) || !B.units.includes(occ)) return;
                if (occ.def.type !== "unit") return;
                const dir = u.side === "p" ? -1 : 1;
                const r2 = u.row + 2 * dir; // клетка за целью — дальше от кабана
                if (r2 < 0 || r2 >= GRID || unitAt(occ.col, r2)) return;
                occ.row = r2;
                const p = cellXY(occ.col, occ.row);
                glide(occ, p.x, p.y);
                sfx("step");
                triggerCellTraps(occ);
                packFrenzy(u); // «Безумие стаи»: способность кабана сработала
            };

            // «Откат N» (sth302 «Дары Матузорга», W137 — спека юзера):
            // после того как существо атакует, оно возвращается на N
            // клеток назад (ближе к своей базе), ЕСЛИ ТА КЛЕТКА ПУСТА
            // (метки u.recoilG, складываются; def.recoilOnHit — для
            // будущих карт; спека N=1). Своих/чужих не расталкивает —
            // упёрлись, откат остановился. Шаг назад — это перемещение:
            // ловушки клетки срабатывают (как при толчке кабана). Удар по
            // базе — не откатывает: существо сразу уходит с поля
            A.recoilAfterAttack = function recoilAfterAttack(u) {
                if (!u || !u.def || u.def.type !== "unit"
                    || !B.units.includes(u)) return;
                const n = (u.def.recoilOnHit || 0) + (u.recoilG || 0);
                if (!n) return;
                const dir = u.side === "p" ? 1 : -1; // к своей базе
                for (let k = 0; k < n; k++) {
                    if (!B.units.includes(u)) break; // погиб (ловушка/Ответ)
                    const r2 = u.row + dir;
                    if (r2 < 0 || r2 >= GRID || unitAt(u.col, r2)) break;
                    u.row = r2;
                    const p = cellXY(u.col, u.row);
                    glide(u, p.x, p.y);
                    sfx("step");
                    triggerCellTraps(u);
                }
            };

            // Принудительная атака существа по соседнему врагу (верт/гориз):
            // урон атакующего и хуки атаки («Сокрушение», «Древоброд глухой
            // чащи», «Ядовитость», «Снежный элементаль», вампиризм, «Лабрис
            // основателя», «Посох-реликвия»), без шага-отката и толчка.
            // Зовут «Боевой древоброд» (grw331) и «Хобгоблин» (str348, W385)
            A.adjacentStrike = function adjacentStrike(u, victim) {
                if (!u || !u.def || !victim || !B.units.includes(u)
                    || !B.units.includes(victim) || victim.side === u.side) return;
                const hpBefore = victim.hp;
                logPlay(u.side, cardIdOf(u.def), // W195: журнал — атака
                    { u: victim }, "attack");
                damageUnit(victim, u.curAtk, u, "sword");
                crushHit(u, u.curAtk, hpBefore); // «Сокрушение»
                thicketSplash(u, victim); // «Древоброд глухой чащи»: всплеск
                venomApply(u, victim); // «Ядовитость»
                frostAttack(u, victim); // «Снежный элементаль»
                vampireHeal(u); // «Вампир»
                axeStrike(u); // «Лабрис основателя» (wt279, W81)
                staffAttackEcho(u, victim); // «Посох-реликвия»
                refreshHud();
                checkEnd();
            };
            // «Вандализм» (str352, W425 — спека юзера): существо проводит
            // атаку по СЛУЧАЙНОЙ вражеской постройке — полным набором
            // хуков атаки (attackMarchTarget: сокрушение, чаща, яд, лёд,
            // руна, посох…). Это урон АТАКИ, не заклинания: на время удара
            // spellCasting снят («Защита от заклинаний» не гасит — как у
            // «Ледяного удара»). Вражеских построек нет — false (эффект
            // не разрешился, карта/энергия целы). Зовут ветка игрока
            // (applySpellPInner) и ИИ (enemyCastSpellEffectInner).
            A.buildingStrike = function buildingStrike(u) {
                if (!u || !u.def || !B.units.includes(u)
                    || u.def.type !== "unit") return false;
                const blds = B.units.filter((v) => v.side !== u.side
                    && v.def.type === "building" && B.units.includes(v));
                if (!blds.length) return false;
                const t = blds[(Math.random() * blds.length) | 0];
                const p = cellXY(t.col, t.row);
                floatText(p.x, p.y - 60, "⚔", 0xffd98c);
                const wasCasting = A.spellCasting;
                A.spellCasting = false;
                try {
                    attackMarchTarget(u, t);
                } finally {
                    A.spellCasting = wasCasting;
                }
                refreshHud();
                checkEnd();
                return true;
            };
            // «Боевой древоброд» (grw331, спека юзера): получив урон, существо
            // проводит атаку по случайному соседнему (верт/гориз) врагу —
            // существу или постройке. Набор хуков — как у принудительной
            // атаки (adjacentStrike). Вложенные контратаки не размножаются
            // (battleEntDeep): два древоброда рядом иначе бьют друг друга
            // бесконечно
            A.battleEntStrike = function battleEntStrike(u) {
                if (!u || !u.def || !B.units.includes(u) || A.battleEntDeep > 0) return;
                const foes = B.units.filter((v) => v.side !== u.side
                    && B.units.includes(v)
                    && Math.abs(v.col - u.col) + Math.abs(v.row - u.row) === 1);
                if (!foes.length) return;
                const victim = foes[(Math.random() * foes.length) | 0];
                A.battleEntDeep = 1;
                try {
                    A.adjacentStrike(u, victim);
                } finally {
                    A.battleEntDeep = 0;
                }
            };

            // «Шаман гоблинов»: после призыва бесплатно разыгрывает случайного
            // Гоблина (цена ≤ 2) из колоды своей стороны на пустую соседнюю
            // (верт/гориз) клетку — карта уходит из колоды прямо на поле.
            // Гоблин-ловушка (приманка) ставится как ловушка: клетка без
            // своей ловушки (лимита ловушек нет).

            // «Гоблинская приманка»: существо врага, шагающее С КЛЕТКИ, соседней
            // с ловушкой, сходит на клетку приманки вместо намеченной — получает
            // «Опутывание 1» и 1 урона. Приманка одноразовая; занятая клетка приманки не манит.
            A.lureRedirect = function lureRedirect(u, fromCol, fromRow, toCol, toRow) {
                // «Водный элементаль» (wis82) на приманку не ведётся;
                // «Дух реки» (wis112) тоже: перенаправление и урон — эффект
                // приманки, а он отменяет эффекты активируемых им ловушек
                if (u.def.ability === "noTraps" || u.def.trapCancel) return [toCol, toRow];
                const foe = u.side === "p" ? "e" : "p";
                // t.def.trap — не у всех ловушек: «засада» (юнит-карта героя
                // «Засада гоблинов») лежит в B.traps без .trap (W125: крашилась
                // проверка lure при марше мимо засады)
                const i = B.traps[foe].findIndex((tr) => tr.def.trap
                    && tr.def.trap.effect === "lure"
                    && Math.abs(tr.col - fromCol) + Math.abs(tr.row - fromRow) === 1
                    && !unitAt(tr.col, tr.row));
                if (i < 0) return [toCol, toRow];
                const trap = B.traps[foe].splice(i, 1)[0];
                redrawTraps();
                trapTriggered(foe); // «Зимние духи»/«Путь воды»: сработала приманка
                const p = cellXY(trap.col, trap.row);
                floatText(p.x, p.y - 60, "?!", 0xe08cd0);
                if (trap.def.trap.entangle) addEntangle(u, trap.def.trap.entangle); // «Опутывание 1»
                damageUnit(u, trap.def.trap.dmg + altarBonus(foe), null, "acid");
                return [trap.col, trap.row];
            };

            // Перемещение завершилось: ловушка врага на этой клетке срабатывает,
            // затем «Выстрел 1» лучника (перемещение состоялось)
            // regular — обычный марш-шаг в начале хода (marchSide): для
            // героя «Долгая прогулка» это НЕ перемещение-событие (спека
            // W65). Все прочие вызовы (прыжок портала, сбитое с толку,
            // обмен, Циклон, толчок Тракта и т.д.) — обычные
            // перемещения-события. noWalkHeal — шаг многоходового
            // перемещения (рывок Скорости): герой лечит 1♥ за СРАБАТЫВАНИЕ
            // способности, а не за клетку (поправка юзера) — итоговый тик
            // walkHealTick зовёт сам summonDashN после рывка
            A.afterMoved = function afterMoved(u, regular, noWalkHeal) {
                if (!B.units.includes(u) || u.def.type !== "unit") return;
                showOnLanding(u, () => { // W417: жетон в пути — показ по прилёту
                    if (!regular && !noWalkHeal) walkHealTick(u); // «Долгая прогулка» (ghWalk, W65)
                    arriveAct(u); // ловушка клетки и «Крепостной ров» (Честь)
                    roadPushAct(u); // «Тракт» (Честь): соседняя постройка гонит вперёд
                    edgeStoneAct(u); // «Краевой камень» (Честь): ряд камня — вынос вперёд
                    // «Выстрел N» — способность существа: герой-релей
                    // («Отряд соседа») может разрешить её дважды. Стреляют
                    // и не-стрелки с «Выстрелом» от «Полных колчанов»
                    // (quiverBonus, W72) — performShot сам разбирает, чей путь
                    if (u.def.ability === "archer" || (u.quiverBonus || 0) > 0)
                        performShot(u);
                    trapOnMoveAct(u); // «Выросшие духи»: ловушка из руки на соседнюю клетку
                    labyrinthAct(u); // «Мистический лабиринт»: дошёл до базы — перенос к постройке
                    honorRelayAct(u, () => chaplainHeal(u)); // «Капеллан» (Честь): после перемещения лечит соседа
                });
                // руна/споры на существе ездят вместе с ним: маркер «?» и его
                // точка наведения (tr.__mx/__my) должны переехать на новую клетку
                if (B.traps.p.some((tr) => tr.unit === u)
                    || B.traps.e.some((tr) => tr.unit === u)) redrawTraps();
            };

            // «Долгая прогулка» (ghWalk, heroes/71, W65, спека юзера):
            // когда ЛЮБОЕ существо перемещается — помимо своего обычного
            // перемещения в начале хода (марш зовёт afterMoved с
            // regular=true) — герой лечит 1 жизнь СВОЕЙ базе. Одно
            // перемещение = одно СРАБАТЫВАНИЕ, клетки не важны (поправка
            // юзера): весь рывок «Скорости» и вся поездка «Пути
            // одуванчиков» — по 1♥. Сторона не важна: перемещение
            // существа ЛЮБОЙ стороны (и своё, и чужое). Способность
            // симметрична — сработает и у героя-игрока, если такая карта
            // у него (HEROES общий каталог)
            A.walkHealTick = function walkHealTick(u) {
                if (!B || !u || !u.def || u.def.type !== "unit") return;
                for (const side of ["p", "e"]) {
                    const hd = heroAbilityDef(side, "walkHeal");
                    if (hd) {
                        heroAbilUse(side, "walkHeal"); // W124
                        healBase(side, hd.abilityVal || 1);
                    }
                }
            };

            // «Крепостной ров» (hon175, просил юзер): существо противника,
            // вставшее ПОСЛЕ ПЕРЕМЕЩЕНИЯ на клетку по соседству (верт/гориз)
            // с ЛЮБОЙ постройкой владельца (ров сам — тоже постройка),
            // теряет 1 жизнь. Один раз за перемещение, даже если соседних
            // построек несколько (текст карты — «теряет 1 жизнь»). Урон —
            // штатный damageUnit: «Защита» существа его режет.
            // W417 (юзер): считается любая постройка владельца — раньше
            // проверялся сам ров, и рядом с прочими он молчал.
            // moatNear — ров, который бьёт существо на его клетке, или null
            A.moatNear = function moatNear(u) {
                if (!B.units.includes(u) || u.def.type !== "unit") return null;
                const src = B.units.find((b) => b.side !== u.side && b.def.moat);
                return src && B.units.some((b) => b.side !== u.side
                    && b.def.type === "building"
                    && Math.abs(b.col - u.col) + Math.abs(b.row - u.row) === 1) ? src : null;
            };
            // Существо встало на клетку: её ловушка, потом ров. Ров судит по
            // этой клетке, даже если ловушка унесла дальше («Путь
            // одуванчиков»): на новой клетке существо встанет заново
            A.arriveAct = function arriveAct(u) {
                const src = moatNear(u);
                triggerCellTraps(u);
                if (src) moatAct(u, src);
            };
            A.moatAct = function moatAct(u, src) {
                if (!B.units.includes(u) || !B.units.includes(src)) return; // не пережили ловушку
                const p = cellXY(u.col, u.row);
                floatText(p.x, p.y - 66, "−1♥", 0xef9f8c);
                damageUnit(u, 1, null, "dam");
                // способность постройки сработала на ходу её противника —
                // «Ответный разряд» (W76) пингует (ход проверит сам)
                reactShotPing(src);
            };

            // «Краевой камень» (hon174, просил юзер): существо противника,
            // переместившееся на клетку в одном ГОРИЗОНТАЛЬНОМ ряду с камнем,
            // переносится на пустую клетку ПЕРЕД камнем (сторона противника
            // владельца). Своих камень не трогает; клетка занята или за краем
            // — эффекта нет. Перенос — перемещение: ловушки новой клетки и
            // «Крепостной ров» срабатывают (как у «Лабиринта»); призыв не
            // триггерит — edgeStoneAct зовётся только из afterMoved.
            // W417 (юзер): срабатывание видно — существо долетает до своей
            // клетки, над камнем подпись, и только потом он тянет к себе.
            A.edgeStoneAct = function edgeStoneAct(u) {
                if (!B.units.includes(u) || u.def.type !== "unit") return;
                for (const b of B.units) {
                    if (!b.def.edgeStone || b.side === u.side
                        || !B.units.includes(b)) continue;
                    if (b.row !== u.row) continue;
                    const nr = b.row + (b.side === "p" ? -1 : 1); // перед камнем
                    if (nr < 0 || nr >= GRID || unitAt(b.col, nr)) continue;
                    u.lastMoveDir = [0, nr - u.row]; // W65: направление входа
                    u.col = b.col;
                    u.row = nr;
                    const s = cellXY(b.col, b.row), p = cellXY(u.col, u.row);
                    // подпись — на камне: выше она закроет цифры приехавшего
                    floatText(s.x, s.y + 8, GAME_LOC.t("card.hon174.name"), 0xffd98c);
                    fxEvent("cast", { x: s.x, y: s.y - 24, color: 0xcfc7b0 });
                    punch(b.node);
                    sfx("chpoc");
                    glide(u, p.x, p.y, 0.18 / animK());
                    // способность камня сработала на ходу его противника —
                    // «Ответный разряд» (W76) пингует (ход проверит сам)
                    reactShotPing(b);
                    arriveAct(u); // перенесли на ловушку — она срабатывает
                    return; // один камень за перемещение
                }
            };

            // «Лечение N» (hon163 Капеллан, просил юзер): после перемещения
            // этого существа одно СЛУЧАЙНОЕ соседнее (верт/гориз) существо
            // его стороны получает +N жизни (само себя не лечит; соседей
            // нет или капеллан погиб по пути — эффекта нет). Постройки
            // соседями не считаются («существо»). Работает у обеих сторон.
            // Возвращает true, если полечил (герой-релей: «дважды» —
            // флаг не тратится на несработавшее лечение).
            A.chaplainHeal = function chaplainHeal(u) {
                if (!u || u.def.ability !== "healMove"
                    || !B.units.includes(u) || u.def.type !== "unit") return false;
                const n = u.def.abilityVal || 1;
                const allies = [];
                for (const v of B.units) {
                    if (v === u || v.side !== u.side || v.def.type !== "unit") continue;
                    if (Math.abs(v.col - u.col) + Math.abs(v.row - u.row) === 1)
                        allies.push(v);
                }
                if (!allies.length) return false;
                const target = allies[(Math.random() * allies.length) | 0];
                healUnit(target, n);
                const p = cellXY(u.col, u.row);
                floatText(p.x, p.y - 88, "♥", 0x9fd489);
                return true;
            };

            // «Тракт» (hon171, просил юзер): когда существо владельца после
            // перемещения оказывается по соседству (верт/гориз) с этой
            // постройкой, оно едет вперёд, пока перед ним остаётся свободная
            // клетка (занятая/край поля — стоп). Чужих постройка не гонит;
            // призыв (не перемещение) не триггерит — roadPushAct зовётся
            // только из afterMoved. Доехав, существо наступает на ловушку
            // конечной клетки (это тоже перемещение, как у «Лабиринта»).
            A.roadPushAct = function roadPushAct(u) {
                if (!B.units.includes(u) || u.def.type !== "unit") return;
                const near = B.units.some((b) => b.def.roadPush && b.side === u.side
                    && Math.abs(b.col - u.col) + Math.abs(b.row - u.row) === 1);
                if (!near) return;
                const dir = u.side === "p" ? -1 : 1;
                let moved = false;
                for (;;) {
                    const nr = u.row + dir;
                    if (nr < 0 || nr >= GRID || unitAt(u.col, nr)) break;
                    u.row = nr;
                    moved = true;
                }
                if (!moved) return;
                u.lastMoveDir = [0, dir]; // W65: направление входа (вперёд)
                const p = cellXY(u.col, u.row);
                glide(u, p.x, p.y);
                setWalk(u, true);
                sfx("step");
                arriveAct(u); // доехал до ловушки — она срабатывает
            };

            // «Мистический лабиринт» (wis117): ВРАЖЕСКОЕ существо ПОДОШЛО
            // (маршем/шагом) на клетку рядом с базой владельца постройки —
            // переносится на случайную пустую клетку по соседству (верт/гориз)
            // с постройкой и получает 3 урона (W444, спека юзера; было —
            // «когда существо подходит…», без урона). Своих постройка не
            // трогает. Призыв на клетку у базы перенос не триггерит:
            // afterMoved зовётся только на перемещения. Пустых соседей нет —
            // перенести некуда, существо остаётся (и урона нет). После
            // переноса ловушки новой клетки срабатывают (это тоже
            // перемещение), затем урон.
            A.labyrinthAct = function labyrinthAct(u) {
                if (!B.units.includes(u) || u.def.type !== "unit") return;
                for (const b of B.units) {
                    if (!b.def.labyrinth || b.side === u.side) continue;
                    // база игрока — за нижним рядом (GRID-1), врага — за верхним (0)
                    if (u.row !== (b.side === "p" ? GRID - 1 : 0)) continue;
                    const spots = [];
                    for (const [dc, dr] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
                        const c2 = b.col + dc, r2 = b.row + dr;
                        if (c2 < 0 || c2 >= GRID || r2 < 0 || r2 >= GRID) continue;
                        if (unitAt(c2, r2)) continue;
                        spots.push([c2, r2]);
                    }
                    if (!spots.length) continue; // кругом занято — не переносим
                    const [nc, nr] = spots[(Math.random() * spots.length) | 0];
                    u.lastMoveDir = [nc - u.col, nr - u.row]; // W65: вход
                    u.col = nc;
                    u.row = nr;
                    const p = cellXY(nc, nr);
                    fxEvent("cast", { x: p.x, y: p.y - 24, color: 0x8c9ef0 });
                    sfx("chpoc");
                    floatText(p.x, p.y - 72,
                        GAME_LOC.t("wisdom.labyrinthMove"), 0x8cd0ef);
                    glide(u, p.x, p.y);
                    refreshHud();
                    arriveAct(u); // перенесли на ловушку — она срабатывает
                    // W444: существо получает 3 урона (штатный damageUnit —
                    // «Защита» режет, щиты гасят; ловушка новой клетки могла
                    // убить раньше — тогда урон уже некому наносить)
                    if (B.units.includes(u)) damageUnit(u, 3, null, "dam");
                    reactShotPing(b); // способность постройки на чужом ходу
                    return; // одна постройка за перемещение
                }
            };

            // «Болотная слизь» (wis116): когда ЛЮБАЯ карта уходит в сброс
            // (рука/колода/потраченное заклинание/излишек руки) — каждая
            // слизь на поле получает +1 к урону (спека юзера). Зовётся из
            // ВСЕХ точек сброса (B.discard/B.eDiscard.push); смерть существ
            // сбросом не считается (removeUnit карту не отдаёт). n — сколько
            // карт ушло разом (гримуар/путешествие сбрасывают пачками);
            // side/ids — чьи и какие карты ушли в сброс: их запоминают
            // «Проклятые артефакты» (dec138) и за них бьёт «Дурное варево»
            // (dec139). Сгоревшие «Сожжением» карты в ids не попадают.
            // «Болотная слизь» (wis116): когда ЛЮБАЯ карта уходит в сброс
            // (рука/колода/потраченное заклинание/излишек руки) — каждая
            // слизь на поле получает +1 к урону (спека юзера). Зовётся из
            // ВСЕХ точек сброса (B.discard/B.eDiscard.push); смерть существ
            // сбросом не считается (removeUnit карту не отдаёт). n — сколько
            // карт ушло разом (гримуар/путешествие сбрасывают пачками).
            // Сброс «карты с руки» эффектом карты (dec145 «Разложение»):
            // авто, наименее ценная по aiCardPower — как upkeep-сброс
            // «Дурного варева» (панель выбора заморозила бы анимации боя).
            // exceptId — карта в
            // процессе розыгрыша (себя не сбрасываем); пустая рука —
            // эффекта нет; сгоревшая «Сожжением» сбросом не считается
            A.discardWeakest = function discardWeakest(side, exceptId) {
                if (!B) return;
                const hand = side === "p" ? B.hand : B.eHand;
                const discard = side === "p" ? B.discard : B.eDiscard;
                const scorch = B.scorch[side];
                let wi = -1, ws = Infinity;
                for (let i = 0; i < hand.length; i++) {
                    if (hand[i] === exceptId) continue;
                    const pv = aiCardPower(CARDS[hand[i]], side);
                    if (pv < ws) { ws = pv; wi = i; }
                }
                if (wi < 0) return;
                // позиция узла руки ДО splice (анимации руки, просил юзер)
                const nd = side === "p" ? handNode(wi) : null;
                const from = nd && !nd.destroyed && nd.__handIdx === wi
                    ? { x: nd.x, y: nd.y - 169 * nd.scale.y,
                        r: nd.rotation, s: nd.scale.x }
                    : null;
                const id = hand.splice(wi, 1)[0];
                if (scorch && scorch.has(id)) {
                    scorch.delete(id);
                    noteBurned(side, id); // W327 «Поджигатель»: журнал сожжённых
                    floatText(960, side === "p" ? 840 : 240,
                        `🔥 ${GAME_LOC.t("burn.gone")}`, 0xff8f6e);
                    burnNotify(side, 1); // «Пиромант» (str338): карта сожжена
                } else {
                    discard.push(id);
                    noteDiscard(1, side, [id]);
                    if (side === "p") { // улетание в сброс (анимации руки)
                        flyToDiscard(id,
                            from || { x: handCardCenter(wi).x,
                                y: handCardCenter(wi).y, r: 0, s: 1 });
                    } else flyEnemyDiscard(); // рубашка — к сбросу врага (W32)
                    const p = side === "p" ? { x: 960, y: 840 } : { x: 960, y: 240 };
                    floatText(p.x, p.y, "⤓ " + GAME_LOC.t(`card.${id}.name`), 0xc9b98c);
                }
                if (side === "p") layoutHand();
                refreshHud();
            };
            // Возврат карты по способности «Сброс разума» (decMind): карта,
            // помеченная B.discardReplay {side, id}, вынимается из сброса
            // СВОЕЙ стороны в руку (одна и та же карта может лежать в сбросах
            // обеих сторон — сторону знает метка, а не поиск по сбросам).
            // Зовётся из noteDiscard (заклинания: карта выходит в сброс
            // ПОСЛЕ своего эффекта) и из точки постановки юнита игроком
            // (карта выходит в сброс ДО эффекта dec146 — см. onCellTap)
            A.discardReplayReturn = function discardReplayReturn(side, cardId) {
                if (!B || !B.discardReplay || B.discardReplay.id !== cardId) return;
                B.discardReplay = null;
                const disc = side === "p" ? B.discard : B.eDiscard;
                const i = disc.indexOf(cardId);
                if (i < 0) return;
                disc.splice(i, 1);
                if (side === "p") {
                    markFlyFrom(cardId, side); // прилетит из сброса (анимации руки)
                    B.hand.push(cardId);
                    layoutHand();
                } else B.eHand.push(cardId);
                const p = side === "p" ? { x: 960, y: 840 } : { x: 960, y: 240 };
                floatText(p.x, p.y, "↩ " + GAME_LOC.t(`card.${cardId}.name`), 0xb7d0ef);
                sfx("chpoc");
                refreshHud();
            };
            // «Скелет послушника» (dec148): после появления разыгрывает
            // СЛУЧАЙНУЮ карту заклинания стоимостью ≤maxCost из СВОЕГО
            // сброса — бесплатно (энергия не тратится, карта остаётся
            // в сбросе). Панельные заклинания и сжигатели энергии (Огнешар/
            // Гроза) — ТОЖЕ (просил юзер): у врага их исполняет его движок
            // (enemyCastSpellEffect), у игрока открывается штатная панель
            // выбора; сжигатели жгут энергию и в бесплатном касте — как
            // в повторе «Горящих рун». Не берём только «Горящие руны»:
            // ветки повтора в движках прямого каста нет. Цель — авто:
            // врагу хватает его движка, игроку — applySpellP с
            // acolyteTargetFor (вредоносные — в лучшего чужого, остальное —
            // автоцель повтора «Горящих рун»)
            A.acolyteTargetFor = function acolyteTargetFor(cardId) {
                const d = CARDS[cardId];
                const s = d.spell;
                // вредоносные anyUnit-заклинания autoTargetFor наведёт на
                // СВОЕГО лучшего — послушник должен бить чужого
                if (s.target === "anyUnit" && (s.poison || s.destroy || s.debuffAtk
                    || s.bounce || s.hydroPunch || s.iceStrike)) {
                    if (s.iceStrike) {
                        const pick = iceStrikePick("p");
                        return pick ? { col: pick.unit.col, row: pick.unit.row } : null;
                    }
                    const foes = spellTargets(B.units
                        .filter((v) => v.side !== "p" && v.def.type === "unit"));
                    if (!foes.length) return null;
                    const best = s.poison
                        ? foes.slice().sort((a, b) => (b.hp - a.hp) || (b.curAtk - a.curAtk))[0]
                        : foes.slice().sort((a, b) => (b.curAtk - a.curAtk) || (b.hp - a.hp))[0];
                    return { col: best.col, row: best.row };
                }
                return autoTargetFor(cardId);
            };
            A.acolyteCast = function acolyteCast(side, maxCost) {
                if (!B) return false;
                const pile = side === "p" ? B.discard : B.eDiscard;
                const cands = [];
                const seen = {};
                for (const id of pile) {
                    if (seen[id]) continue;
                    seen[id] = 1;
                    const d = CARDS[id];
                    if (!d || d.type !== "spell" || (d.cost || 0) > maxCost) continue;
                    if (d.spell.copyLast) continue; // повтора в движках каста нет
                    cands.push(id);
                }
                if (!cands.length) return false;
                for (let i = cands.length - 1; i > 0; i--) { // случайный порядок
                    const j = (Math.random() * (i + 1)) | 0;
                    [cands[i], cands[j]] = [cands[j], cands[i]];
                }
                for (const id of cands) {
                    if (side === "e") {
                        if (!aiSpellPlayable(CARDS[id])) continue;
                        enemyCastSpellEffect(CARDS[id], true); // авто-цели ИИ
                        // Огнешар/Гроза сжигают энергию и бесплатным кастом
                        if (CARDS[id].spell.drainAll || CARDS[id].spell.stormAll)
                            B.eEnergy = 0;
                        refreshHud();
                        return true;
                    }
                    const t = acolyteTargetFor(id);
                    if (t === null && CARDS[id].spell.target !== "none") continue;
                    if (applySpellP(id, t, true)) {
                        fxSpellCast(id, t, "p");
                        if (CARDS[id].spell.drainAll || CARDS[id].spell.stormAll)
                            B.energy = 0;
                        refreshHud();
                        if (B.ritual) ritualAfterCast(); // «Обряд перемен»
                        return true;
                    }
                }
                return false;
            };
            // «Общие загадки» (wt273, W80 спека юзера): применяет эффект
            // другого СЛУЧАЙНОГО заклинания из руки владельца — бесплатно,
            // карта-эффект ОСТАЁТСЯ в руке («примените эффект», не
            // «разыграйте» — в отличие от «Двойной магии»). Кандидаты —
            // все заклинания руки, кроме самих «Загадок» (по id: и вторая
            // копия тоже — иначе цепочка копий). Порядок случайный, берём
            // первое применимое (автоцели, как у «Послушника»); нечего
            // применить — false (карта и энергия целы). Огнешар/Гроза,
            // применённые эффектом, жгут энергию, как настоящий розыгрыш
            A.riddlesAct = function riddlesAct(side, selfId) {
                const hand = side === "p" ? B.hand : B.eHand;
                const cands = hand.filter((id) => id !== selfId
                    && CARDS[id] && CARDS[id].type === "spell"
                    && !costBanned(id));
                if (!cands.length) return false;
                for (let i = cands.length - 1; i > 0; i--) { // случайный порядок
                    const j = (Math.random() * (i + 1)) | 0;
                    [cands[i], cands[j]] = [cands[j], cands[i]];
                }
                for (const id of cands) {
                    if (side === "e") {
                        if (!aiSpellPlayable(CARDS[id])) continue;
                        enemyCastSpellEffect(CARDS[id], true); // авто-цели ИИ
                        if (CARDS[id].spell.drainAll || CARDS[id].spell.stormAll)
                            B.eEnergy = 0;
                        refreshHud();
                        return true;
                    }
                    const t = acolyteTargetFor(id);
                    if (t === null && CARDS[id].spell.target !== "none") continue;
                    if (!applySpellP(id, t, true)) continue;
                    fxSpellCast(id, t, "p");
                    if (CARDS[id].spell.drainAll || CARDS[id].spell.stormAll)
                        B.energy = 0;
                    refreshHud();
                    if (B.ritual) ritualAfterCast(); // «Обряд перемен»
                    return true;
                }
                return false;
            };
            // «Высокая мощность» (wt274, W80 спека юзера): тратит ВСЮ
            // оставшуюся энергию владельца и разыгрывает случайное
            // заклинание из его КОЛОДЫ, цена которого равна потраченной.
            // Своя цена (1⚡) ещё НЕ вычтена — эффект идёт ДО списания в
            // castSpell/aiPlay, поэтому «потраченная» = остаток минус цена
            // карты (списание до нуля берут на себя флаги highPower в
            // castSpell/aiPlay/replaySpell/doubleCastAct). Разыгранная
            // карта уходит из колоды в сброс, как любой розыгрыш;
            // подходящего заклинания нет — false (карта и энергия целы).
            // Энергия гасится ПОСЛЕ каста: «Огнешар»/«Гроза» внутри
            // считают урон по текущему остатку
            A.powerAct = function powerAct(side, selfId) {
                const deck = side === "p" ? B.deck : B.eDeck;
                const spent = (side === "p" ? B.energy : B.eEnergy)
                    - Math.max(0, effCost(selfId, side));
                // саму «Высокую мощность» из кандидатов исключаем (по id —
                // и вторую копию тоже): она ещё в колоде, и без этого
                // скользила бы рекурсия мощность → мощность → …
                // Кандидаты — только ЗАКЛИНАНИЯ (спека W80; W98: юниты
                // подходящей цены проскакивали в кандидаты, и ИИ падал
                // в aiSpellPlayable на def без .spell)
                const cands = spent >= 0
                    ? deck.filter((id) => id !== selfId
                        && CARDS[id].type === "spell"
                        && (CARDS[id].cost || 0) === spent) : [];
                if (!cands.length) return false;
                for (let i = cands.length - 1; i > 0; i--) { // случайный порядок
                    const j = (Math.random() * (i + 1)) | 0;
                    [cands[i], cands[j]] = [cands[j], cands[i]];
                }
                for (const id of cands) {
                    if (side === "e") {
                        if (!aiSpellPlayable(CARDS[id])) continue;
                        enemyCastSpellEffect(CARDS[id], true); // авто-цели ИИ
                        logPlay("e", id, A.__aiAim ? { u: A.__aiAim } : null); // W194: журнал
                        deck.splice(deck.indexOf(id), 1);
                        B.eDiscard.push(id);
                        B.eEnergy = 0;
                        recalcAuras(); // «Каток» (tim236): сброс стал длиннее
                        afterSpellPlayed(side); // разыграйте — Сервитор будится
                        refreshHud();
                        floatText(960, 300, `✦ ${GAME_LOC.t(`card.${id}.name`)}`,
                            0x9ecbe8);
                        sfx("chpoc");
                        return true;
                    }
                    const t = acolyteTargetFor(id);
                    if (t === null && CARDS[id].spell.target !== "none") continue;
                    // W194: журнал — цель до эффекта (может умереть от него)
                    const tu = t && t.col !== undefined ? unitAt(t.col, t.row) : null;
                    if (!applySpellP(id, t, true)) continue;
                    fxSpellCast(id, t, "p");
                    logPlay("p", id,
                        tu ? { u: tu } : t && t.col !== undefined ? { cell: true } : null);
                    deck.splice(deck.indexOf(id), 1);
                    B.discard.push(id);
                    B.energy = 0;
                    recalcAuras(); // «Каток» (tim236): сброс стал длиннее
                    afterSpellPlayed(side); // разыграйте — Сервитор будится
                    refreshHud();
                    floatText(960, 640, `✦ ${GAME_LOC.t(`card.${id}.name`)}`,
                        0x9ecbe8);
                    sfx("chpoc");
                    if (B.ritual) ritualAfterCast(); // «Обряд перемен»
                    return true;
                }
                return false;
            };
            // «Проекция прошлого» (wt277, W81): ИИ выбирает направление ±1
            // по суммарной пользе для владельцев жетонов: +1 усиливает
            // «хорошие» метки владельца (Защита/Берсерк/Выстрел) и «плохие»
            // у противника (Заморожен/Яд/Опутывание/Запутанность), тормозит
            // его «Сдвиги»; «Возврат» +1 продлевает откладку (хуже владельцу).
            // Ничья — +1 (проекция прошлого чаще накапливает)
            A.projectionDir = function projectionDir(side) {
                let score = 0;
                const own = (u) => u.side === side;
                for (const u of B.units) {
                    if (!B.units.includes(u)) continue;
                    const w = (v) => (own(u) ? v : -v); // польза +1 для владельца
                    if (u.protect > 0) score += w(2);
                    if (u.berserk > 0) score += w(2);
                    if (tagVal(u, "shotDmg") > 0) score += w(2);
                    if (u.venom > 0) score += w(1.5);
                    if (u.frozen > 0) score += w(-2);
                    if (u.poison > 0) score += w(-2);
                    if (u.entangle > 0) score += w(-2);
                    if (u.confused > 0) score += w(-2);
                    // «Возврат»: и свой (мешает возврату карты в руку —
                    // см. aiTokenPick), и чужой (существо дольше висит на
                    // поле) выгоднее ТАЯТЬ — направление −1
                    if (u.ret > 0) score -= 1;
                }
                for (const s of ["p", "e"]) {
                    for (const e of (B.delayed[s] || [])) {
                        if (!(e.left > 0)) continue; // нулевой значок не тикает
                        score += s === side ? -1 : 1; // затянуть чужой сдвиг
                    }
                }
                return score >= 0 ? 1 : -1;
            };
            // «Лабрис основателя» (wt279, W81 — спека юзера): существо с
            // меткой u.axeGrant при КАЖДОЙ атаке наносит 3 урона случайному
            // врагу (существу/постройке/базе противника; база — последний
            // билет, как у «Полевого медика»). Зовётся во всех точках атаки
            // (марш/опутанная ветка/база/берсерк/«Скорость»/«Ледяной удар»/
            // «Тёмные цепи») — сразу после штатных хуков атаки
            A.axeStrike = function axeStrike(u) {
                if (!u || !u.axeGrant || !B.units.includes(u)) return;
                const foes = B.units.filter((v) => v.side !== u.side
                    && B.units.includes(v));
                const ap = cellXY(u.col, u.row);
                floatText(ap.x, ap.y - 84, "🪓", 0xc9a0ef);
                punch(u.node);
                sfx("crash");
                // база — последний билет (спека: «существу/постройке/базе»)
                const pick = (Math.random() * (foes.length + 1)) | 0;
                if (pick >= foes.length) {
                    damageBase(u.side === "p" ? "e" : "p", 3,
                        u.side === "p" ? { x: 960, y: 60, fill: 0xff8f6e }
                            : { x: 960, y: 840, fill: 0xff5f4e });
                } else {
                    damageUnit(foes[pick], 3, u, "sword");
                }
            };
            // «Двойная магия» (hw265, W77 спека юзера): разыгрывает до 2
            // случайных заклинаний/ловушек ИЗ РУКИ владельца БЕСПЛАТНО
            // (без траты энергии). Кандидаты — все заклинания и ловушки
            // руки, кроме самой «Двойной магии» (иначе она разыгрывала бы
            // саму себя — бесконечная цепочка). Разыгранная карта уходит в
            // сброс (с «Сожжением» — сгорает, W352), как любой розыгрыш;
            // Паладин света/Заклинатель клинков
            // и «Элементаль молнии» реагируют (afterSpellPlayed). Заклинание
            // с недостижимой целью пропускается (как у «Послушника»),
            // непоставившаяся ловушка («Битва умов» врага) — тоже. Возвращает
            // число фактически разыгранных (0 — розыгрыш не состоялся)
            A.doubleCastAct = function doubleCastAct(side) {
                const hand = side === "p" ? B.hand : B.eHand;
                const cands = hand.filter((id) => {
                    if (id === "hw265") return false;
                    const d = CARDS[id];
                    return d && (d.type === "spell" || d.type === "trap")
                        && !costBanned(id); // W347: запрещённую стоимость не играем
                });
                if (!cands.length) return 0;
                for (let i = cands.length - 1; i > 0; i--) { // случайный порядок
                    const j = (Math.random() * (i + 1)) | 0;
                    [cands[i], cands[j]] = [cands[j], cands[i]];
                }
                let played = 0;
                for (const id of cands) {
                    if (played >= 2) break;
                    const hi = hand.indexOf(id);
                    if (hi < 0) continue; // ушла из руки эффектом соседа-каста
                    let aim = null; // W194: журнал — цель разыгранной карты
                    if (CARDS[id].type === "spell") {
                        if (side === "p") {
                            const t = acolyteTargetFor(id);
                            if (t === null && CARDS[id].spell.target !== "none")
                                continue;
                            const tu = t && t.col !== undefined
                                ? unitAt(t.col, t.row) : null; // W194: до эффекта
                            if (!applySpellP(id, t, true)) continue;
                            fxSpellCast(id, t, "p");
                            aim = tu ? { u: tu }
                                : t && t.col !== undefined ? { cell: true } : null;
                        } else {
                            if (!aiSpellPlayable(CARDS[id])) continue;
                            enemyCastSpellEffect(CARDS[id], true); // авто-цели ИИ
                            aim = A.__aiAim ? { u: A.__aiAim } : null; // W194
                        }
                        // «Высокая мощность» (wt274, W80), сыгранная двойным
                        // кастом: тоже гасит энергию (в powerAct своя часть)
                        if (CARDS[id].spell.highPower) {
                            if (side === "p") B.energy = 0;
                            else B.eEnergy = 0;
                        }
                    } else { // ловушка — авто-постановка (клетку выбирает код)
                        const spot = doubleCastTrapSpot(side, id);
                        if (!spot) continue;
                        if (!armTrap(side, id, spot.col, spot.row, spot.unit || null))
                            continue; // «Битва умов» врага
                        afterTrapPlaced(side);
                        aim = spot.unit ? { u: spot.unit } : { cell: true }; // W194
                    }
                    hand.splice(hand.indexOf(id), 1);
                    if (CARDS[id].burn) { // «Сожжение» (W352): из боя, не в сброс
                        noteBurned(side, id);
                        burnNotify(side, 1);
                    } else {
                        if (side === "p") B.discard.push(id);
                        else B.eDiscard.push(id);
                        noteDiscard(1, side, [id]);
                    }
                    logPlay(side, id, aim); // W194: журнал разыгранных карт
                    if (CARDS[id].type === "spell") afterSpellPlayed(side);
                    played++;
                    floatText(960, side === "p" ? 640 : 300,
                        `✦ ${GAME_LOC.t(`card.${id}.name`)}`, 0x9ecbe8);
                    sfx("chpoc");
                }
                layoutHand();
                if (B.ritual) ritualAfterCast(); // «Обряд перемен» из двойного каста
                return played;
            };
            // Клетка для авто-постановки ловушки «Двойной магией»: руна —
            // на своё сильнейшее существо, засада — на свою переднюю
            // постройку, клеточные — свой передний ряд (враг ступнёт раньше;
            // нет пустых — ряды глубже), как выбирает игрок кликом
            A.doubleCastTrapSpot = function doubleCastTrapSpot(side, cardId) {
                const e = CARDS[cardId].trap.effect;
                if (e === "castRandom") {
                    const own = B.units.filter((v) => v.side === side
                        && v.def.type === "unit")
                        .sort((a, b) => (b.curAtk - a.curAtk) || (a.row - b.row));
                    return own[0]
                        ? { col: own[0].col, row: own[0].row, unit: own[0] } : null;
                }
                if (e === "ambushRise") {
                    const own = B.units.filter((v) => v.side === side
                        && v.def.type === "building")
                        .sort((a, b) => side === "p" ? a.row - b.row : b.row - a.row);
                    return own[0]
                        ? { col: own[0].col, row: own[0].row, unit: own[0] } : null;
                }
                for (const row of deployRows(side)) {
                    const free = [];
                    for (let c = 0; c < GRID; c++) if (!unitAt(c, row)) free.push(c);
                    if (free.length)
                        return { col: free[(Math.random() * free.length) | 0], row };
                }
                return null;
            };
            // «Горящая рукопись» (str337, W326 — спека юзера): случайное
            // заклинание ИЗ РУКИ владельца ЦЕНОЙ 4 ИЛИ МЕНЬШЕ (W334) получает
            // «Сожжение» и сразу разыгрывается без траты энергии; после
            // розыгрыша карта сгорает — из боя удаляется (в сброс не
            // попадает). Кандидаты — заклинания руки, кроме самой «рукописи»
            // (по id — и вторая копия тоже: иначе бесконечная цепочка
            // рукописей) и «Горящих рун» (в движке бесплатного каста ветки
            // повтора нет). Порядок случайный, берём первое применимое
            // (автоцели, как у «Послушника»); нечего разыграть — false
            // (карта и энергия целы).
            A.burnScriptCands = function burnScriptCands(side, selfId) {
                const hand = side === "p" ? B.hand : B.eHand;
                return hand.filter((id) => id !== selfId && CARDS[id]
                    && CARDS[id].type === "spell"
                    && (CARDS[id].cost || 0) <= 4
                    && !CARDS[id].spell.copyLast
                    && !CARDS[id].spell.burnScript
                    && !costBanned(id)); // W347: запрещённую стоимость не играем
            };
            A.burnScriptAct = function burnScriptAct(side, selfId) {
                if (!B || B.stopped || B.phase === "over") return false;
                const hand = side === "p" ? B.hand : B.eHand;
                const scorch = B.scorch[side];
                const cands = burnScriptCands(side, selfId);
                if (!cands.length) return false;
                for (let i = cands.length - 1; i > 0; i--) { // случайный порядок
                    const j = (Math.random() * (i + 1)) | 0;
                    [cands[i], cands[j]] = [cands[j], cands[i]];
                }
                for (const id of cands) {
                    if (!hand.includes(id)) continue; // эффект соседа унёс её
                    scorch.add(id); // «Сожжение»: после розыгрыша — из боя
                    let aim = null; // W194: журнал — цель разыгранной карты
                    if (side === "p") {
                        const t = acolyteTargetFor(id);
                        if (t === null && CARDS[id].spell.target !== "none") {
                            scorch.delete(id); // цели нет — карта не тронута
                            continue;
                        }
                        const tu = t && t.col !== undefined
                            ? unitAt(t.col, t.row) : null; // до эффекта
                        if (!applySpellP(id, t, true)) {
                            scorch.delete(id);
                            continue;
                        }
                        fxSpellCast(id, t, "p");
                        aim = tu ? { u: tu }
                            : t && t.col !== undefined ? { cell: true } : null;
                    } else {
                        if (!aiSpellPlayable(CARDS[id])) {
                            scorch.delete(id);
                            continue;
                        }
                        enemyCastSpellEffect(CARDS[id], true); // авто-цели ИИ
                        if (A.__aiAim) aim = { u: A.__aiAim }; // W194
                    }
                    // сжигатели энергии гасят её и в бесплатном касте
                    if (CARDS[id].spell.drainAll || CARDS[id].spell.stormAll
                        || CARDS[id].spell.crushEnergy
                        || CARDS[id].spell.highPower) {
                        if (side === "p") B.energy = 0; else B.eEnergy = 0;
                    }
                    if (side === "p") B.lastSpell.p = id; else B.lastSpell.e = id;
                    // карта сгорает: из боя удалена (эффект мог снять её сам)
                    scorch.delete(id);
                    const hi = hand.indexOf(id);
                    if (hi >= 0) hand.splice(hi, 1);
                    logPlay(side, id, aim); // W194: журнал разыгранных карт
                    recalcAuras(); // «Каток» (tim236): рука стала короче
                    afterSpellPlayed(side); // «Заклинатель клинков», Сервитор
                    floatText(960, side === "p" ? 640 : 300,
                        `🔥 ${GAME_LOC.t("burn.gone")}: `
                            + GAME_LOC.t(`card.${id}.name`), 0xff8f6e);
                    sfx("chpoc");
                    noteBurned(side, id); // W327 «Поджигатель»: журнал сожжённых
                    burnNotify(side, 1); // «Пиромант» (str338): карта сожжена
                    if (side === "p") layoutHand();
                    refreshHud();
                    return true;
                }
                return false;
            };
            // «Взрыв твари» (dec150): своё существо погибает, затем 1 урона
            // столько раз, какова была сумма его ⚔+♥; каждый удар — случайному
            // существу/постройке противника ИЛИ его базе (база в общем пуле)
            // Один случайный удар серии (новая цель на каждый удар): существо
            // или постройка стороны foe (равноправно с базой). Возвращает шаг
            // { key, run } для paceSeries (W381). База — ключ "base:foe".
            A.paceRandomFoeStep = function paceRandomFoeStep(foe, onUnit, onBase) {
                const pool = B.units.filter((v) => v.side === foe
                    && B.units.includes(v));
                if (!pool.length
                    || Math.random() * (pool.length + 1) >= pool.length) {
                    const key = "base:" + foe;
                    return { key, run: () => {
                        if (!B || B.stopped || B.phase === "over") return;
                        onBase();
                    } };
                }
                const t = pool[(Math.random() * pool.length) | 0];
                return { key: t, run: () => {
                    if (!B || B.stopped || B.phase === "over") return;
                    if (!B.units.includes(t)) return;
                    onUnit(t);
                } };
            };
            A.beastBlastCast = function beastBlastCast(side, u) {
                if (!B || !u || !B.units.includes(u)) return 0;
                const n = (u.curAtk || 0) + (u.hp || 0);
                const p = cellXY(u.col, u.row);
                killUnit(u, null);
                floatText(p.x, p.y - 45, "☠", 0xef9f8c);
                floatText(p.x, p.y - 78, "💥" + (n > 1 ? `×${n}` : ""), 0xffb26e);
                const foe = side === "p" ? "e" : "p";
                const where = side === "p"
                    ? { x: 960, y: 60, fill: 0xff8f6e }
                    : { x: 960, y: 840, fill: 0xff5f4e };
                const ctx = { src: A.curDmgSrc(), spell: A.spellCasting,
                    castSide: A.castSide };
                let left = n;
                A.paceSeries(() => {
                    if (left <= 0) return null;
                    left -= 1;
                    return paceRandomFoeStep(foe,
                        (t) => damageUnit(t, 1, null, "rocket"),
                        () => damageBase(foe, 1, where));
                }, {
                    ctx,
                    finishSync: () => sfx("chpoc"),
                    finish: () => { sfx("chpoc"); refreshHud(); checkEnd(); },
                });
                return n;
            };
            // «Залпы со стен» (hon315, спека юзера): выбранная СВОЯ
            // постройка бьёт 1 уроном столько раз, сколько у неё жизней;
            // каждый залп — случайному врагу, база в общем пуле с
            // существами/постройками (как «Взрыв твари»/«Элементаль
            // молнии»). Постройка не гибнет и не «атакует» — урон идёт
            // через damageUnit, без хуков атаки; 1 урон точный, без
            // бонусов алтаря/героя (счётный эффект, как у beastBlast)
            A.wallVolleyCast = function wallVolleyCast(side, b) {
                if (!b || !b.def || !B.units.includes(b)) return 0;
                const n = Math.max(0, b.hp | 0);
                if (!n) return 0;
                const p0 = cellXY(b.col, b.row);
                floatText(p0.x, p0.y - 84, `🏹 ×${n}`, 0xffe08c);
                const foe = side === "p" ? "e" : "p";
                const where = side === "p"
                    ? { x: 960, y: 60, fill: 0xff8f6e }
                    : { x: 960, y: 840, fill: 0xff5f4e };
                const ctx = { src: A.curDmgSrc(), spell: A.spellCasting,
                    castSide: A.castSide };
                let left = n, hits = 0;
                A.paceSeries(() => {
                    if (left <= 0) return null;
                    left -= 1;
                    hits += 1;
                    return paceRandomFoeStep(foe,
                        (t) => damageUnit(t, 1, null, "rocket"),
                        () => damageBase(foe, 1, where));
                }, { ctx, finish: () => {
                    if (hits) sfx("chpoc");
                    refreshHud();
                    checkEnd();
                } });
                return hits;
            };
            // «Прорыв аномалий» (tim345, W378 — спека юзера): 1 урон
            // случайному врагу за каждую единицу своих «Сдвига» и «Возврата»
            // (anomalyValue — arenaCards). Враг — существо/постройка
            // противника или его база (база в общем пуле, новая цель на
            // каждый удар, как у «Залпов со стен»/«Взрыва твари»). 1 урон
            // точный, без бонусов алтаря/героя (счётный эффект).
            A.anomalyBreakCast = function anomalyBreakCast(side) {
                const n = anomalyValue(side);
                if (!n) return 0;
                floatText(960, side === "p" ? 640 : 300, `✹ ×${n}`, 0xc9a0ef);
                const foe = side === "p" ? "e" : "p";
                const where = side === "p"
                    ? { x: 960, y: 60, fill: 0xff8f6e }
                    : { x: 960, y: 840, fill: 0xff5f4e };
                const ctx = { src: A.curDmgSrc(), spell: A.spellCasting,
                    castSide: A.castSide };
                let left = n, hits = 0;
                A.paceSeries(() => {
                    if (left <= 0) return null;
                    left -= 1;
                    hits += 1;
                    return paceRandomFoeStep(foe,
                        (t) => damageUnit(t, 1, null, "rocket"),
                        () => damageBase(foe, 1, where));
                }, { ctx, finish: () => {
                    if (hits) sfx("chpoc");
                    refreshHud();
                    checkEnd();
                } });
                return hits;
            };
            // «Посох-реликвия» (wis304): существо с меткой staffRelic
            // повторяет СРАБОТАВШУЮ способность ещё 1 раз. Обёртка по образцу
            // heroMageDouble: fn возвращает false, если эффект не разрешился
            // (нет цели/клетки/карт) — тогда повтора нет. Флаг __staffBusy
            // защищает от вложенного повтора (способность сама зовёт staffRelicAct).
            A.staffRelicAct = function staffRelicAct(u, fn) {
                if (!B || !u || !u.staffRelic || u.__staffBusy) return fn();
                if (!B.units.includes(u)) return fn();
                u.__staffBusy = true;
                try {
                    const first = fn();
                    if (first === false) return false;
                    if (!B.units.includes(u)) return first;
                    const p = cellXY(u.col, u.row);
                    floatText(p.x, p.y - 96, "×2", 0xffd98c);
                    sfx("chpoc");
                    fn();
                    return first;
                } finally {
                    u.__staffBusy = false;
                }
            };
            // «Посох-реликвия»: повтор АТАКИ по выжившей соседней цели —
            // полный набор хуков удара (attackMarchTarget). Цель погибла/
            // отошла/атакующий исчез — повтор не разрешается.
            A.staffAttackEcho = function staffAttackEcho(u, occ) {
                if (!B || !u || !u.staffRelic || u.__staffAtkBusy) return;
                if (!B.units.includes(u) || !occ || !B.units.includes(occ)
                    || occ.side === u.side) return;
                if (Math.abs(u.col - occ.col) + Math.abs(u.row - occ.row) !== 1) return;
                u.__staffAtkBusy = true;
                try {
                    const p = cellXY(u.col, u.row);
                    floatText(p.x, p.y - 96, "×2", 0xffd98c);
                    sfx("chpoc");
                    attackMarchTarget(u, occ);
                } finally {
                    u.__staffAtkBusy = false;
                }
            };
            // «Когда вы скидываете эту карту, сыграйте её» (wis303): карта
            // уже лежит в сбросе, поэтому остаётся там; эффект исполняется
            // (энергия) и зовётся общий хук «заклинание разыграно».
            A.discardPlayCard = function discardPlayCard(side, id) {
                const def = CARDS[id];
                if (!def || !def.spell || !def.spell.discardPlay) return false;
                const got = def.spell.gainEnergy || 0;
                if (got) {
                    if (side === "p") B.energy += got; else B.eEnergy += got;
                    floatText(960, side === "p" ? 840 : 240, `+${got}⚡`, 0xffd98c);
                    punch(root.hud);
                    sfx("chpoc");
                }
                afterSpellPlayed(side);
                return true;
            };
            // kind — вид выхода карты в сброс (W97, терминология юзера):
            // "discard" — СБРОС карты (скинутая эффектом или переполнением
            // руки >7 в конце хода); null — остальное (розыгранная карта,
            // обмен построек и пр.). РАЗЫГРАННАЯ карта сбросом НЕ считается
            // (спека юзера W97: «"разыгранная" карта не считается
            // "сброшенной"») — на чистый сброс смотрят все приёмники:
            // dec138/dec139/nec284/wis116 и карты W97 (dstr293–295,
            // «Коробка игрушек»)
            A.noteDiscard = function noteDiscard(n = 1, side = null, ids = null, kind = null, eff = null) {
                if (!B) return;
                // «Сброс разума» (decMind): первая за бой карта стороны, чьим
                // ЭФФЕКТОМ сброшены карты (B.playCtx ставят точки розыгрыша
                // вокруг исполнения эффектов), помечается — и после СВОЕГО
                // выхода в сброс вернётся в руку. Выход самой разыгранной
                // карты (ids из одной неё) эффектом не считается — это как
                // раз момент возврата
                if (B.playCtx && ids && ids.length) {
                    const pc = B.playCtx;
                    const selfOut = ids.length === 1 && ids[0] === pc.cardId;
                    if (!selfOut && !B.heroFlags.discardReplay[pc.side]) {
                        if (heroAbilityDef(pc.side, "firstDiscardReplay")) {
                            B.heroFlags.discardReplay[pc.side] = true;
                            heroAbilUse(pc.side, "firstDiscardReplay"); // W124
                            B.discardReplay = { side: pc.side, id: pc.cardId };
                            const bp = pc.side === "p"
                                ? { x: 960, y: 840 } : { x: 960, y: 240 };
                            floatText(bp.x, bp.y,
                                "↩ " + GAME_LOC.t(`card.${pc.cardId}.name`), 0xb7d0ef);
                        }
                    }
                }
                if (ids && ids.length === 1 && B.discardReplay
                    && B.discardReplay.id === ids[0]) {
                    discardReplayReturn(B.discardReplay.side, ids[0]);
                }
                // «Болотная слизь» (wis116): +1⚔ за каждую СБРОШЕННУЮ карту
                // (у любой стороны) — терминология W97: только сброс
                // (эффектом/переполнением), разыгранные не считаются
                if (kind === "discard") for (const v of B.units.slice()) {
                    if (!v.def.slimeGain || !B.units.includes(v)) continue;
                    staffRelicAct(v, () => {
                        v.bonusAtk = (v.bonusAtk || 0) + n;
                        recalcAuras(); // обновит и бейдж урона
                        const p = cellXY(v.col, v.row);
                        floatText(p.x, p.y - 39, `+${n}⚔`, 0x9fd489);
                        punch(v.node);
                        onBuff(v, n, 0); // «Белая пуща» (W61)
                        return true;
                    });
                }
                // «Машина судного дня» (tim353, W428 — спека юзера; W440 —
                // правка спеки): когда сбрасываются карты (любой стороны;
                // терминология W97: только сброс, разыгранные карты не
                // считаются), существо получает +1/+1 за КАЖДЫЙ ЭФФЕКТ
                // СБРОСА, а не за каждую сброшенную карту. eff — метка
                // пачки (общий объект на вызовы одного эффекта): повторные
                // вызовы с той же меткой рост не дают; без метки каждый
                // вызов — отдельный эффект сброса
                if (kind === "discard") {
                    const k = ids && ids.length ? ids.length : n;
                    if (k > 0 && !(eff && eff.grow)) {
                        if (eff) eff.grow = true;
                        for (const v of B.units.slice()) {
                            if (v.def.type !== "unit" || !v.def.discardGrow
                                || !B.units.includes(v)) continue;
                            v.bonusAtk = (v.bonusAtk || 0) + 1;
                            v.hp += 1;
                            const hn = v.node.getChildByName("hp");
                            if (hn) hn.text = String(v.hp);
                            const cp = cellXY(v.col, v.row);
                            floatText(cp.x, cp.y - 39,
                                "+1/+1", 0x9fd489);
                            onBuff(v, 1, 1); // «Корона леса» повторяет и это усиление
                            punch(v.node);
                        }
                    }
                }
                // «Вороватый дух» (wis356, W431 — спека юзера): когда
                // сбрасывается ПЕРВАЯ карта за этот ход (любой стороны;
                // терминология W97 — только сброс, kind === "discard"),
                // каждый «Вороватый дух» на поле боя даёт владельцу +1⚡.
                // «За этот ход» — флаг B.heroFlags.firstDiscard по стороне
                // хода (B.turnSide): сброс в heroSpellTurnReset (каждый
                // полуход), переживает снапшот боя и зеркало рассадки
                // (heroFlags зеркалит watchSwap/swap вместе с turnSide)
                if (kind === "discard") {
                    const fdK = ids && ids.length ? ids.length : n;
                    if (fdK > 0) {
                        const ts = B.turnSide === "p" ? "p" : "e";
                        const fd = B.heroFlags.firstDiscard
                            || (B.heroFlags.firstDiscard = { p: false, e: false });
                        if (!fd[ts]) {
                            fd[ts] = true;
                            for (const v of B.units.slice()) {
                                if (!v.def.firstDiscardEnergy
                                    || !B.units.includes(v)) continue;
                                if (v.side === "p") B.energy += 1;
                                else B.eEnergy += 1;
                                const fp = cellXY(v.col, v.row);
                                floatText(fp.x, fp.y - 60, "+1⚡", 0x8cd0ef);
                                punch(v.node);
                                sfx("chpoc");
                            }
                        }
                    }
                }
                // «Проклятые артефакты» (dec138): СВОЯ сброшенная карта
                // запоминается постройкой (ids — карты, реально ушедшие
                // в сброс; сгоревшие «Сожжением» не считаются). W97:
                // разыгранные карты сбросом не считаются — только сброс
                // (терминология юзера)
                if (side && ids && ids.length && kind === "discard") for (const v of B.units.slice()) {
                    if (!v.def.relicVault || v.side !== side
                        || !B.units.includes(v)) continue;
                    v.relics = v.relics || [];
                    v.relics.push(...ids);
                    const p = cellXY(v.col, v.row);
                    floatText(p.x, p.y - 60, `⤓ +${ids.length}`, 0xc9b98c);
                }
                // «Дурное варево» (dec139): ЛЮБАЯ сброшенная карта (обе
                // стороны) — база противника владельца варева теряет 1
                // жизнь за каждую карту. W97 (спека юзера): только сброс —
                // разыгранные (в т.ч. потраченные заклинания) не считаются
                if (kind === "discard") for (const v of B.units.slice()) {
                    if (!v.def.evilBrew || !B.units.includes(v)) continue;
                    const k = ids ? ids.length : n;
                    if (!(k > 0)) continue;
                    damageBase(v.side === "p" ? "e" : "p", k,
                        { x: 960, y: v.side === "p" ? 240 : 840, fill: 0xb07ad5 });
                }
                // «Обитаемый могильник» (nec284, W82 — спека юзера): когда
                // карта ВЛАДЕЛЬЦА сбрасывается, постройка призывает
                // Призрака 2/1 (жетон ghost) в случайную пустую клетку поля
                // боя. Терминология W97 (поправка юзера): сброс карты =
                // скинутая эффектом или переполнением руки — разыгранные
                // карты больше не считаются. Несколько могильников — каждый
                // зовёт своего Призрака. Случайная клетка оказалась с
                // ловушкой — Призрак встречает её как обычный призыв
                // (штатный triggerCellTraps в addUnit)
                if (side && ids && ids.length && kind === "discard") for (const v of B.units.slice()) {
                    if (!v.def.graveGhost || v.side !== side
                        || !B.units.includes(v)) continue;
                    const cells = [];
                    for (let c2 = 0; c2 < GRID; c2++)
                        for (let r2 = 0; r2 < GRID; r2++)
                            if (!unitAt(c2, r2)) cells.push([c2, r2]);
                    if (!cells.length) continue;
                    const [gc, gr] = cells[(Math.random() * cells.length) | 0];
                    addUnit(side, "ghost", gc, gr, { token: true });
                    const gp = cellXY(gc, gr);
                    floatText(gp.x, gp.y - 60,
                        GAME_LOC.t("card.ghost.name"), 0xb7d0ef);
                    sfx("chpoc");
                }
                // ── W97 (спека юзера): карты «Тлен + Сила» 293–295 и
                // способность героя «Коробка игрушек» — все живут только на
                // СБРОСАХ (kind === "discard"; разыгранные карты сбросом
                // не считаются — терминология юзера W97) ────────────────
                if (side && ids && ids.length && kind === "discard") {
                    // «Заряд энергии» (wis303): скинутая карта играется из
                    // сброса — +1⚡ и общий хук «заклинание разыграно»
                    for (const id of ids) discardPlayCard(side, id);
                    // «Гаргул» (dstr295): скинутый с руки гаргул РАЗЫГРЫВАЕТСЯ
                    // — удаляется из сброса и призывается в свободную клетку
                    // своих рядов (нет клетки — остаётся в сбросе). Розыгрыш
                    // здесь карту в сброс НЕ возвращает (она уже там) —
                    // повторных нотификаций и зацикливания нет. ПЕРВЫМ —
                    // разыгранный гаргул законный адресат эффектов ниже
                    if (ids.includes("dstr295"))
                        for (let k = 0; k < ids.filter((x) => x === "dstr295").length; k++)
                            gargoyleSelfPlay(side);
                    // «Корм для портала» (dstr293, W337 — новая спека
                    // юзера): за каждую сброшенную карту владельца САМА
                    // постройка получает 0/+1. Пассив «−2 вместо −1 к
                    // счётчику Призыва» живёт в summonDec (arenaSpells)
                    for (const v of B.units.slice()) {
                        if (!v.def.portalFeed || v.side !== side
                            || !B.units.includes(v)) continue;
                        v.hp += ids.length;
                        const hn = v.node.getChildByName("hp");
                        if (hn) hn.text = String(v.hp);
                        const cp = cellXY(v.col, v.row);
                        floatText(cp.x, cp.y - 39,
                            `+0/+${ids.length}`, 0x9fd489);
                        onBuff(v, 0, ids.length); // «Белая пуща» (W61)
                        punch(v.node);
                    }
                    // «Голодный цербер» (dstr294):
                    // карту владельца цербер получает +1/+1 (постоянно);
                    // динамический штраф «−1/−1 за карту в руке» пересчитает
                    // recalcAuras в конце noteDiscard (рука уже уменьшилась)
                    for (const v of B.units.slice()) {
                        if (!v.def.hungryCerb || v.side !== side
                            || !B.units.includes(v)) continue;
                        v.bonusAtk = (v.bonusAtk || 0) + ids.length;
                        v.hp += ids.length;
                        const hn = v.node.getChildByName("hp");
                        if (hn) hn.text = String(v.hp);
                        const cp = cellXY(v.col, v.row);
                        floatText(cp.x, cp.y - 39,
                            `+${ids.length}/+${ids.length}`, 0x9fd489);
                        onBuff(v, ids.length, ids.length); // «Белая пуща» (W61)
                        punch(v.node);
                    }
                    // «Гаргул» (dstr295): за каждое СБРОШЕННОЕ заклинание
                    // владельца гаргул получает +1/+1 (скинутый сам гаргул —
                    // не заклинание; разыгранный выше гаргул уже на поле и
                    // тоже получает своё)
                    const spellsDropped = ids.filter((id) =>
                        CARDS[id] && CARDS[id].type === "spell").length;
                    if (spellsDropped) for (const v of B.units.slice()) {
                        if (!v.def.gargoyle || v.side !== side
                            || !B.units.includes(v)) continue;
                        v.bonusAtk = (v.bonusAtk || 0) + spellsDropped;
                        v.hp += spellsDropped;
                        const hn = v.node.getChildByName("hp");
                        if (hn) hn.text = String(v.hp);
                        const gp2 = cellXY(v.col, v.row);
                        floatText(gp2.x, gp2.y - 39,
                            `+${spellsDropped}/+${spellsDropped}`, 0xb7a0ef);
                        onBuff(v, spellsDropped, spellsDropped);
                        punch(v.node);
                    }
                    // «Коробка игрушек» (dstrToyBox, W97; W363): ТРЕТЬЯ
                    // СБРОШЕННАЯ карта владельца за ход даёт добор (триггер
                    // один — на пересечении счётчиком тройки; потраченные
                    // карты сбросом не считаются)
                    if (heroAbilityDef(side, "thirdDiscardDraw")) {
                        const was = B.heroFlags.toyDiscards[side] || 0;
                        B.heroFlags.toyDiscards[side] = was + ids.length;
                        if (was < 3 && B.heroFlags.toyDiscards[side] >= 3) {
                            heroAbilUse(side, "thirdDiscardDraw"); // W124
                            if (side === "p") {
                                drawCards(1);
                                floatText(960, 640, "✧ +1", 0x9ecbe8);
                            } else {
                                drawEnemy(1);
                                floatText(960, 300, "✧ +1", 0x9ecbe8);
                            }
                            sfx("chpoc");
                        }
                    }
                    // «Хозяин той стороны» (dstrMaster, W100 — спека юзера):
                    // когда владелец скидывает карту, у него уменьшается на 1
                    // случайный счётчик эффекта «Призыв» (summonN, W337: при
                    // «Корме для портала» — на 2, summonDec) — обнуленный
                    // призовёт в начале его хода штатным summonTick. За каждую
                    // сброшенную карту — свой тик
                    if (heroAbilityDef(side, "discardSummonMinus")) {
                        heroAbilUse(side, "discardSummonMinus"); // W124
                        for (let k = 0; k < ids.length; k++) {
                            const own = B.units.filter((u) => u.side === side
                                && u.def.type === "unit" && u.summonN > 0
                                && B.units.includes(u));
                            if (!own.length) break; // счётчиков нет — нечего тикать
                            const t = own[(Math.random() * own.length) | 0];
                            t.summonN = Math.max(0, t.summonN - summonDec(side));
                            summonMarkDraw(t);
                            const tp = cellXY(t.col, t.row);
                            floatText(tp.x, tp.y - 96,
                                "⇑ " + GAME_LOC.t("spell.summonMark.name")
                                    + " " + Math.max(0, t.summonN), 0xef9f8c);
                            punch(t.node);
                            sfx("chpoc");
                        }
                    }
                    // «Мини-портал» (dstr300, W100 — спека юзера): когда
                    // владелец скидывает карту ПРИЗЫВА (существо), первая его
                    // «Мини-портал» с пустой соседней клеткой разыгрывает
                    // этот призыв БЕЗ траты энергии рядом с собой; постройка
                    // теряет 1 жизнь (стат-потеря, не «урон» — купол/броня
                    // не режут; погибла — жизнь отнята впустую). Карта
                    // изымается из сброса (она туда уже легла); клетки
                    // свободной нет — призыв остаётся в сбросе. Саморозыгрыш
                    // гаргула выше уже изъял свой dstr295 — дубля нет
                    for (const id of ids) {
                        const cd = CARDS[id];
                        if (!cd || cd.type !== "unit") continue;
                        const portal = B.units.find((v) => v.side === side
                            && v.def.miniPortal && B.units.includes(v));
                        if (!portal) break; // порталов нет — дальше не ищем
                        const near = [];
                        for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
                            const c = portal.col + dc, r = portal.row + dr;
                            if (c < 0 || c >= GRID || r < 0 || r >= GRID) continue;
                            if (!unitAt(c, r)) near.push([c, r]);
                        }
                        if (!near.length) continue; // кругом занято — ждёт в сбросе
                        const discard = side === "p" ? B.discard : B.eDiscard;
                        const di = discard.indexOf(id);
                        if (di < 0) continue; // карту уже изъяли/сыграли
                        discard.splice(di, 1);
                        const [c, r] = near[(Math.random() * near.length) | 0];
                        addUnit(side, id, c, r);
                        portal.hp -= 1;
                        const hn = portal.node.getChildByName("hp");
                        if (hn) hn.text = String(Math.max(0, portal.hp));
                        const pp = cellXY(portal.col, portal.row);
                        floatText(pp.x, pp.y - 60, "−1♥", 0xef9f8c);
                        punch(portal.node);
                        if (portal.hp <= 0) killUnit(portal, null);
                    }
                }
                // «Каток» (tim236): урон равен длине сброса владельца —
                // любой выход карты в сброс меняет его (дёшево: пересчёт
                // только обновляет бейдж, если число изменилось)
                A.recalcAuras();
                refreshHud();
            };
            // «Гаргул» (dstr295, W97): саморозыгрыш скинутого гаргула —
            // карта удаляется из сброса владельца и призывается в свободную
            // клетку своих рядов (deployRows — как авто-клетка «Двойной
            // магией»/подбора ИИ). Нет свободной клетки — карта остаётся
            // в сбросе (сыграется при следующем сбросе). Вызывается ИЗ
            // noteDiscard, когда сброшенные ids содержат dstr295
            A.gargoyleSelfPlay = function gargoyleSelfPlay(side) {
                const discard = side === "p" ? B.discard : B.eDiscard;
                const di = discard.lastIndexOf("dstr295");
                if (di < 0) return; // карты в сбросе нет (не должно случиться)
                const free = [];
                for (const row of deployRows(side))
                    for (let c = 0; c < GRID; c++)
                        if (!unitAt(c, row)) free.push([c, row]);
                if (!free.length) return; // поле полно — гаргул ждёт в сбросе
                discard.splice(di, 1); // из сброса — на поле
                const [col, row] = free[(Math.random() * free.length) | 0];
                addUnit(side, "dstr295", col, row);
                const p = cellXY(col, row);
                floatText(p.x, p.y - 60, "⇑ " + GAME_LOC.t("card.dstr295.name"),
                    0xc9b98c);
                sfx("chpoc");
            };

            // «Гроза» (wis118): вся оставшаяся энергия (сверх цены, при
            // свободном касте — вся) сгорает; за каждую единицу — 2 урона
            // случайному существу ИЛИ постройке противника, НОВАЯ случайная
            // цель на каждый удар (спека юзера). Бонусы алтаря/героя не
            // добавляются — спека говорит ровно «2 урона за каждую 1».
            // Энергию обнуляет вызывающий путь (как у drainAll: castSpell,
            // aiPlay, руна, повторы — все гасят по флагу stormAll).

            // «Гроза» (wis118): вся оставшаяся энергия (сверх цены, при
            // свободном касте — вся) сгорает; за каждую единицу — 2 урона
            // случайному существу ИЛИ постройке противника, НОВАЯ случайная
            // цель на каждый удар (спека юзера). Бонусы алтаря/героя не
            // добавляются — спека говорит ровно «2 урона за каждую 1».
            // Энергию обнуляет вызывающий путь (как у drainAll: castSpell,
            // aiPlay, руна, повторы — все гасят по флагу stormAll).
            A.stormStrike = function stormStrike(side, cardId, free = false) {
                const cost = free ? 0 : effCost(cardId, side);
                const strikes = Math.max(0, (side === "p" ? B.energy : B.eEnergy) - cost);
                const ctx = { hint: "mass", spell: A.spellCasting,
                    castSide: A.castSide, src: A.curDmgSrc() };
                let left = strikes;
                A.paceSeries(() => {
                    if (left <= 0) return null;
                    // цель — на каждый удар заново (умершие/защита от
                    // заклинаний отсеиваются spellTargets под ctx удара)
                    let step = null;
                    A.paceHit(ctx, () => {
                        const targets = spellTargets(B.units.filter((v) => v.side !== side));
                        if (!targets.length) return;
                        const t = targets[(Math.random() * targets.length) | 0];
                        step = { key: t, run: () => {
                            if (!B || B.stopped || B.phase === "over") return;
                            if (!B.units.includes(t)) return;
                            const p = cellXY(t.col, t.row);
                            punch(t.node);
                            damageUnit(t, 2, null, "dam");
                        } };
                    });
                    if (!step) { left = 0; return null; }
                    left -= 1;
                    return step;
                }, { ctx, finish: () => {
                    if (strikes > 0) sfx("chpoc");
                    refreshHud();
                    checkEnd();
                } });
                return strikes;
            };

            // «Отражение» (wis120): заклинание противника, выбранное целью
            // в СУЩЕСТВО владельца ловушки, летит в случайное существо
            // противника (спека юзера). Постройки не ловятся («вашего
            // существа»); у противника нет существ — ловушка не тратится,
            // заклинание идёт по исходной цели. Возвращает новую цель
            // (или исходный u). Зовётся ДО применения эффекта: у игрока —
            // на входе applySpellPInner, у ИИ — в ветках
            // enemyCastSpellEffectInner после выбора best-цели.

            // «Отражение» (wis120): заклинание противника, выбранное целью
            // в СУЩЕСТВО владельца ловушки, летит в случайное существо
            // противника (спека юзера). Постройки не ловятся («вашего
            // существа»; W73: под «Лесным оплотом» считаются — effCreature);
            // у противника нет существ — ловушка не тратится,
            // заклинание идёт по исходной цели. Возвращает новую цель
            // (или исходный u). Зовётся ДО применения эффекта: у игрока —
            // на входе applySpellPInner, у ИИ — в ветках
            // enemyCastSpellEffectInner после выбора best-цели.
            A.reflectAim = function reflectAim(defenderSide, u) {
                if (!u || !B.units.includes(u) || u.side !== defenderSide
                    || !effCreature(u)) return u;
                const i = B.traps[defenderSide].findIndex((t) =>
                    t.def.trap && t.def.trap.effect === "reflectSpell");
                if (i < 0) return u;
                const caster = defenderSide === "p" ? "e" : "p";
                const pool = B.units.filter((v) => v.side === caster
                    && effCreature(v) && spellAimable(v));
                if (!pool.length) return u;
                B.traps[defenderSide].splice(i, 1);
                redrawTraps();
                trapTriggered(defenderSide); // «Зимние духи»/«Путь воды»
                const p = cellXY(u.col, u.row);
                floatText(p.x, p.y - 60, "?!", 0xe08cd0);
                fxEvent("trap", { x: p.x, y: p.y - 8, scale: 0.9 });
                sfx("mine");
                trapEchoOnce(defenderSide); // «Роща лоз»: флаг тратится —
                // повторять перенаправление нечего (одна цель на заклинание)
                return pool[(Math.random() * pool.length) | 0];
            };

            // «Ловушка-пузырь» (wis119): существо под пузырём запрещает
            // СВОЕЙ стороне играть карту призыва того же существа, пока оно
            // на поле (спека юзера). Юнит удалён (смерть/Смыв/база) — запрет
            // снят: флаг живёт на юните.

            // «Ловушка-пузырь» (wis119): существо под пузырём запрещает
            // СВОЕЙ стороне играть карту призыва того же существа, пока оно
            // на поле (спека юзера). Юнит удалён (смерть/Смыв/база) — запрет
            // снят: флаг живёт на юните.
            A.bubbleBlocked = function bubbleBlocked(side, cardId) {
                return B.units.some((v) => v.side === side && v.bubbleBlock
                    && (cardIdOf(v.def) === cardId || v.fromCard === cardId));
            };
            // Ловушки на клетке: «Гоблинская мина» (взрыв 3+2 по соседним врагам),
            // «Гоблинская засада» (выход гоблинов стороны-хозяйки), «Дух
            // предка» (явление Медведя перед ловушкой). Срабатывают, когда
            // вражеское существо призвано или переместилось на её клетку.
            // «Роща лоз» (trapEcho, просил юзер): первая сработавшая в бою
            // ловушка стороны применяет свой эффект дополнительный раз.
            // Возвращает true один раз за бой; флаг тратится на первом
            // срабатывании, даже если повторять эффект не по кому.

            // «Выстрел N» (Гоблинский лучник — 1, Скелет-лучник dec135 — 2):
            // после перемещения — N урона ближайшему существу или строению
            // впереди по вертикали (любой стороны); если вертикаль перед ним
            // пуста — N урона базе противника. «Паровой стрелятель» (tim214)
            // стреляет тем же выстрелом при прибытии из «Сдвига» (def.steamShot).
            // W72 (спека юзера): урон выстрела растёт от «Полных колчанов»
            // (u.quiverBonus — Выстрел N становится N+1, не-стрелку даёт
            // «Выстрел 1»), а «Небо в стрелах» (gh258) зовёт выстрел ПРИНУДИ-
            // ТЕЛЬНО (forced — виртуальный «Выстрел 1» не-стрелков). Урон
            // способности существа бустит герой «Отряд стрелков» (ghShoot,
            // abilDmgBump) — одна точка на обе ветки (существо и база)
            A.archerShot = function archerShot(u, forced) {
                if (!B.units.includes(u)) return;
                const hasShot = u.def.ability === "archer" || u.def.steamShot
                    || (u.quiverBonus || 0) > 0;
                if (!hasShot && forced == null) return;
                const dmg = forced != null ? forced
                    : (tagVal(u, "shotDmg")
                        || (u.def.ability === "archer" ? 1 : 0)) // лучник без поля — «Выстрел 1» (регресс W72, пойман смоуком)
                        + (u.quiverBonus || 0); // tagVal — подмена «Экспериментов» (wt271, W79)
                const dir = u.side === "p" ? -1 : 1;
                for (let r = u.row + dir; r >= 0 && r < GRID; r += dir) {
                    const o = unitAt(u.col, r);
                    if (o) {
                        // W59 (юзер): стрела летит по клеткам до цели
                        flyArrow(cellXY(u.col, u.row), cellXY(o.col, o.row));
                        damageUnit(o, abilDmgBump(u, dmg), u, "dam");
                        refreshHud();
                        checkEnd();
                        return;
                    }
                }
                sfx("crash");
                // пустая вертикаль — стрела к базе противника
                flyArrow(cellXY(u.col, u.row), { x: cellXY(u.col, 0).x,
                    y: cellXY(u.col, u.side === "p" ? 0 : GRID - 1).y
                        + (lowSide(u.side) ? -15 : 15) }); // W256: по экрану
                damageBase(u.side === "p" ? "e" : "p", abilDmgBump(u, dmg),
                    u.side === "p"
                        ? { x: cellXY(u.col, 0).x, y: cellXY(u.col, 0).y - 15, fill: 0xff8f6e }
                        : { x: cellXY(u.col, GRID - 1).x, y: cellXY(u.col, GRID - 1).y + 15, fill: 0xff5f4e },
                    u);
                refreshHud();
                checkEnd();
            };

            // Полный путь выстрела (W72, вынесен из afterMoved): «Выстрел N» —
            // способность существа, герой-релей («Отряд соседа») может
            // разрешить её дважды, после выстрела Баллиста откатывается
            // (shotRetreat — часть «Выстрела», откат после него один).
            // afterMoved зовёт БЕЗ forced — стреляют археры и не-стрелки
            // с «Выстрелом» от «Полных колчанов»; «Небо в стрелах» зовёт
            // с forced=1 для не-стрелков (виртуальный «Выстрел 1») — им ни
            // релей, ни откат не нужны: это не их способность. «Паровой
            // стрелятель» (steamShot) стреляет выстрелом только при прибытии
            // из «Сдвига» (arenaBoard) — здесь его не дублируем
            A.performShot = function performShot(u, forced) {
                if (!B.units.includes(u) || u.def.type !== "unit") return;
                if (u.def.ability === "archer") {
                    honorRelayAct(u, () => { archerShot(u, forced); return true; });
                    if (u.def.shotRetreat) shotRetreatAct(u); // Баллиста: откат после выстрела(-ов)
                } else {
                    archerShot(u, forced); // колчанный стрелок / виртуальный выстрел
                }
            };

            // «Осадная башня» (hon188): «Выстрел 1» после перемещения
            // (следования за своим существом). Выстрел в ПОСТРОЙКУ ПРОТИВНИКА
            // уничтожает её сразу (спека юзера); иная цель (существо, своя
            // постройка) — обычный урон; пустая вертикаль — 1 базе противника
            // (как у лучника).
            A.siegeShot = function siegeShot(u) {
                if (!B.units.includes(u) || !u.def.siegeShot) return;
                const dmg = tagVal(u, "shotDmg") || 1; // tagVal — подмена «Экспериментов» (wt271, W79)
                const dir = u.side === "p" ? -1 : 1;
                for (let r = u.row + dir; r >= 0 && r < GRID; r += dir) {
                    const o = unitAt(u.col, r);
                    if (!o) continue;
                    // W59 (юзер): стрела летит по клеткам до цели
                    flyArrow(cellXY(u.col, u.row), cellXY(o.col, o.row));
                    if (o.side !== u.side && o.def.type === "building") {
                        const sp = cellXY(o.col, o.row);
                        floatText(sp.x, sp.y - 66, "✖", 0xffb26e);
                        killUnit(o, u);
                    } else damageUnit(o, dmg, u, "dam");
                    refreshHud();
                    checkEnd();
                    return;
                }
                sfx("crash");
                flyArrow(cellXY(u.col, u.row), { x: cellXY(u.col, 0).x,
                    y: cellXY(u.col, u.side === "p" ? 0 : GRID - 1).y
                        + (lowSide(u.side) ? -15 : 15) }); // W256: по экрану
                damageBase(u.side === "p" ? "e" : "p", dmg,
                    u.side === "p"
                        ? { x: cellXY(u.col, 0).x, y: cellXY(u.col, 0).y - 15, fill: 0xff8f6e }
                        : { x: cellXY(u.col, GRID - 1).x, y: cellXY(u.col, GRID - 1).y + 15, fill: 0xff5f4e },
                    u);
                refreshHud();
                checkEnd();
            };

            // «Баллиста» (hon184): после выстрела откатывается на клетку назад
            // (к своей базе), если та в поле и свободна; наступила на чужую
            // ловушку — она срабатывает (это тоже перемещение). Откат — часть
            // «Выстрела», не отдельная способность: герой-релей дублирует
            // выстрел, откат после него один.
            A.shotRetreatAct = function shotRetreatAct(u) {
                if (!B.units.includes(u) || u.def.type !== "unit") return;
                const back = u.row + (u.side === "p" ? 1 : -1);
                if (back < 0 || back >= GRID || unitAt(u.col, back)) return;
                u.row = back;
                u.node.zIndex = vRow(u.row);
                const p = cellXY(u.col, u.row);
                glide(u, p.x, p.y);
                setWalk(u, true);
                sfx("step");
                triggerCellTraps(u);
            };

            // «Атака духами волков» (grw33): выбранное существо делает Выстрел —
            // урон атаки вперёд по вертикали ближайшему существу или строению
            // (любой стороны, как у лучника), а если вертикаль пуста — базе
            // противника. На всех пустых клетках пути являются Волки 2/4
            // стороны кастовавшего (штатный addUnit: ауры/монолит/сестра работают)

            // «Атака духами волков» (grw33): выбранное существо делает Выстрел —
            // урон атаки вперёд по вертикали ближайшему существу или строению
            // (любой стороны, как у лучника), а если вертикаль пуста — базе
            // противника. На всех пустых клетках пути являются Волки 2/4
            // стороны кастовавшего (штатный addUnit: ауры/монолит/сестра работают)
            A.wolfVolley = function wolfVolley(u) {
                if (!B.units.includes(u) || u.def.type !== "unit") return;
                const dir = u.side === "p" ? -1 : 1;
                let hit = null;
                const path = [];
                for (let r = u.row + dir; r >= 0 && r < GRID; r += dir) {
                    const o = unitAt(u.col, r);
                    if (o) { hit = o; break; }
                    path.push(r);
                }
                const p = cellXY(u.col, u.row);
                floatText(p.x, p.y - 60, "➤", 0xcfe8b0);
                if (hit) {
                    // W59 (юзер): стрела летит по клеткам до цели
                    flyArrow(p, cellXY(hit.col, hit.row));
                    damageUnit(hit, u.curAtk, u, "dam");
                } else {
                    flyArrow(p, { x: cellXY(u.col, 0).x,
                        y: cellXY(u.col, u.side === "p" ? 0 : GRID - 1).y
                            + (lowSide(u.side) ? -15 : 15) }); // W256: по экрану
                    baseHit(u.side, u); // вертикаль пуста — выстрел в базу
                }
                for (const r of path) addUnit(u.side, "grw2", u.col, r, { token: true });
                refreshHud();
                checkEnd();
            };


            // Случайный сброс N карт с руки стороны (Пытка разума, dec125):
            // карты под «Сожжением» сгорают (как при сбросе панели переполнения),
            // сброс кормит «Болотную слизь» (noteDiscard). Возвращает число карт.
            A.randomDiscard = function randomDiscard(side, n) {
                const hand = side === "p" ? B.hand : B.eHand;
                const discard = side === "p" ? B.discard : B.eDiscard;
                const scorch = B.scorch[side];
                let dropped = 0, burned = 0;
                const droppedIds = [];
                const burnedIds = [];
                const takenIds = []; // все снятые с руки (и сгоревшие) — для «Пробоя савана»
                A.lastRandomDiscard = takenIds;
                for (let k = 0; k < n && hand.length; k++) {
                    const id = hand.splice((Math.random() * hand.length) | 0, 1)[0];
                    takenIds.push(id);
                    if (scorch && scorch.has(id)) {
                        scorch.delete(id); burned++; burnedIds.push(id);
                    }
                    else { discard.push(id); dropped++; droppedIds.push(id); }
                }
                if (burnedIds.length) noteBurned(side, burnedIds); // W327
                if (dropped) noteDiscard(dropped, side, droppedIds);
                if (burned) burnNotify(side, burned); // «Пиромант» (str338)
                floatText(960, side === "p" ? 640 : 300,
                    `✧ −${dropped + burned}`, 0x8cd0ef);
                sfx("chpoc");
                if (side === "p") layoutHand();
                refreshHud();
                return dropped + burned;
            };
            // «Пробой савана» (dec319): игрок whom сбрасывает случайную карту
            // с руки; была карта существа — сторона caster призывает Призрака
            // 2/1 (жетон ghost) в случайную пустую клетку (клетка с ловушкой —
            // штатный triggerCellTraps в addUnit). Сгоревшая под «Сожжением»
            // карта существа тоже считается сброшенной. Возвращает true, если
            // Призрак призван
            A.shroudBreakCast = function shroudBreakCast(caster, whom) {
                if (!B || B.stopped || B.phase === "over") return false;
                randomDiscard(whom, 1);
                const id = A.lastRandomDiscard && A.lastRandomDiscard[0];
                if (!id || !CARDS[id] || CARDS[id].type !== "unit") return false;
                const cells = [];
                for (let c = 0; c < GRID; c++)
                    for (let r = 0; r < GRID; r++)
                        if (!unitAt(c, r)) cells.push([c, r]);
                if (!cells.length) return false;
                const [gc, gr] = cells[(Math.random() * cells.length) | 0];
                addUnit(caster, "ghost", gc, gr, { token: true });
                const gp = cellXY(gc, gr);
                floatText(gp.x, gp.y - 60, GAME_LOC.t("card.ghost.name"), 0xb7d0ef);
                sfx("chpoc");
                return true;
            };
            // Существа в сбросе стороны (панель «Поднятие мёртвых» + гейт ИИ)
            A.unitsInDiscard = function unitsInDiscard(side) {
                const disc = side === "p" ? B.discard : B.eDiscard;
                return disc.filter((id) => CARDS[id] && CARDS[id].type === "unit");
            };

            // Способность «Хранителя рощи» (buildingDeathReplay, просил юзер):
            // ПЕРВАЯ за бой погибшая постройка стороны-владелицы возвращается —
            // её карта уходит в руку, и она сразу разыгрывается в ту же клетку
            // без траты энергии (штатный addUnit: ауры, ловушки клетки)

            // ── «Сборы в поход» (hon354, W429 — спека юзера): случайный
            // призыв из своей колоды в случайную пустую клетку поля боя
            // (карта из колоды в сброс, призыв штатный addUnit), затем
            // случайное заклинание из своей колоды, которое выбирает существ,
            // — оно разыгрывается бесплатно и выбирает ЭТО существо (карта из
            // колоды в сброс; со «Сожжением» — сгорает). Возвращает false,
            // если призыва в колоде нет или пустых клеток нет (карта и
            // энергия целы — гейт applySpellPInner / aiSpellPlayable).
            A.honorMusterPlayable = function honorMusterPlayable(side) {
                if (!B) return false;
                const deck = side === "p" ? B.deck : B.eDeck;
                if (!deck.some((id) => CARDS[id] && CARDS[id].type === "unit"))
                    return false;
                for (let r = 0; r < GRID; r++)
                    for (let c = 0; c < GRID; c++)
                        if (!unitAt(c, r)) return true;
                return false;
            };
            // Кандидаты второй части: заклинания колоды, которые выбирают
            // существ («любое существо», «своё существо», «существо или
            // постройка», «существо или противник», «любое существо или
            // постройка») и могут выбрать это существо (те же условия, что
            // у прицела руки/руны: сторона, тип, особые случаи эффектов).
            A.honorMusterCands = function honorMusterCands(side, u) {
                if (!u || !B.units.includes(u) || !spellAimable(u)) return [];
                const deck = side === "p" ? B.deck : B.eDeck;
                const foe = side === "p" ? "e" : "p";
                const out = [];
                for (let i = 0; i < deck.length; i++) {
                    const id = deck[i];
                    const d = CARDS[id];
                    if (!d || d.type !== "spell" || !d.spell) continue;
                    const s = d.spell;
                    const tg = s.target;
                    if (tg !== "anyUnit" && tg !== "ownUnit" && tg !== "anyUnitDmg"
                        && tg !== "anyUnitOrFoe" && tg !== "anyObj"
                        && tg !== "enemyUnit") continue;
                    if (s.swap) continue; // «Перемена мест» — две цели, одной не выбрать
                    if (tg === "ownUnit"
                        && (u.side !== side || u.def.type !== "unit")) continue;
                    if (tg === "enemyUnit" && u.side === side) continue;
                    if ((tg === "anyUnit" || tg === "anyUnitOrFoe")
                        && !effCreature(u)) continue;
                    if (tg === "anyUnitDmg" && u.def.type !== "unit"
                        && (u.def.type !== "building" || s.noBuildings)) continue;
                    if (tg === "anyObj" && u.def.type !== "unit"
                        && u.def.type !== "building") continue;
                    if (s.iceStrike && !iceStrikeVictim(u)) continue;
                    if (s.ritualTrade && (!unitsInDiscard(side).length
                        || u.side !== side || u.def.type !== "unit")) continue;
                    if (s.crushGiant
                        && (u.def.type !== "unit" || u.curAtk <= 3)) continue;
                    if (s.buildingStrike && (u.side !== side
                        || u.def.type !== "unit"
                        || !B.units.some((v) => v.side === foe
                            && v.def.type === "building"))) continue;
                    if (s.stealEffect && (!pickStealEffect(u)
                        || !B.units.some((v) => v !== u && v.side === u.side
                            && effCreature(v)
                            && Math.abs(v.col - u.col)
                                + Math.abs(v.row - u.row) === 1))) continue;
                    out.push(id);
                }
                return out;
            };
            A.honorMusterAct = function honorMusterAct(side) {
                if (!B || B.stopped || B.phase === "over") return false;
                const deck = side === "p" ? B.deck : B.eDeck;
                const discard = side === "p" ? B.discard : B.eDiscard;
                const units = deck.map((id, i) => ({ id, i }))
                    .filter((x) => CARDS[x.id] && CARDS[x.id].type === "unit");
                const free = [];
                for (let r = 0; r < GRID; r++)
                    for (let c = 0; c < GRID; c++)
                        if (!unitAt(c, r)) free.push([c, r]);
                if (!units.length || !free.length) return false;
                // 1. случайный призыв из своей колоды — в случайную пустую клетку
                const pick = units[(Math.random() * units.length) | 0];
                const [col, row] = free[(Math.random() * free.length) | 0];
                deck.splice(pick.i, 1);
                discard.push(pick.id);
                noteDiscard(1, side, [pick.id]);
                const du = CARDS[pick.id];
                let u = null;
                if (du.summonToken) { // карты-призывы с жетоном (sg247/249/250, gh252)
                    if (du.summonPoints) {
                        const aN = Math.ceil(du.summonPoints * 0.5);
                        splitSpawn(side, du.summonToken, aN,
                            du.summonPoints - aN, col, row, pick.id);
                    } else if (du.summonToken === "sgrRootElf")
                        rootElfSpawn(side, col, row, pick.id);
                    else if (du.summonToken === "ghWolf")
                        wolfSpawn(side, col, row, pick.id);
                    const tu = unitAt(col, row);
                    if (tu && tu.side === side) u = tu;
                } else {
                    u = addUnit(side, pick.id, col, row);
                }
                const up = cellXY(col, row);
                floatText(up.x, up.y - 108,
                    GAME_LOC.t(`card.${pick.id}.name`), 0xffd98c);
                sfx("chpoc");
                // 2. затем случайное заклинание из колоды, выбирающее существ,
                //    — выбирает это существо (со «Сдвигом»/погибло — не выбрать)
                if (!u || !B.units.includes(u)) return true;
                const cands = honorMusterCands(side, u);
                if (!cands.length) return true;
                for (let i = cands.length - 1; i > 0; i--) {
                    const j = (Math.random() * (i + 1)) | 0;
                    [cands[i], cands[j]] = [cands[j], cands[i]];
                }
                for (const id of cands) {
                    if (!B.units.includes(u) || !spellAimable(u)) break;
                    const dc = CARDS[id];
                    if (!dc || costBanned(id)) continue;
                    const di = deck.indexOf(id);
                    if (di < 0) continue;
                    const fp = cellXY(u.col, u.row);
                    if (side === "p") {
                        const rt = { col: u.col, row: u.row };
                        deck.splice(di, 1);
                        const le = logPlay("p", id, { u }); // W194: журнал (цель — это существо)
                        if (!applySpellP(id, rt, true)) {
                            deck.splice(di, 0, id); // не разрешилось — карта в колоде
                            const at = B.playLog ? B.playLog.indexOf(le) : -1;
                            if (at >= 0) B.playLog.splice(at, 1);
                            continue;
                        }
                        floatText(fp.x, fp.y - 84,
                            GAME_LOC.t(`card.${id}.name`), 0xffd98c);
                        fxSpellCast(id, rt, "p");
                        if (dc.spell.drainAll || dc.spell.stormAll
                            || dc.spell.crushEnergy) B.energy = 0;
                        B.lastSpell.p = id;
                        afterSpellPlayed("p");
                        if (dc.burn) {
                            floatText(fp.x, fp.y + 60,
                                `🔥 ${GAME_LOC.t("burn.gone")}`, 0xff8f6e);
                            noteBurned("p", id);
                            burnNotify("p", 1);
                        } else {
                            B.discard.push(id);
                            noteDiscard(1, "p", [id]);
                        }
                        recalcAuras();
                        sfx("chpoc");
                        return true;
                    }
                    deck.splice(di, 1);
                    floatText(fp.x, fp.y - 84,
                        GAME_LOC.t(`card.${id}.name`), 0xffd98c);
                    enemyCastSpellEffect(dc, true, u);
                    logPlay("e", id, A.__aiAim ? { u: A.__aiAim } : null);
                    if (dc.spell.drainAll || dc.spell.stormAll
                        || dc.spell.crushEnergy) B.eEnergy = 0;
                    B.lastSpell.e = id;
                    afterSpellPlayed("e");
                    if (dc.burn) {
                        floatText(fp.x, fp.y + 60,
                            `🔥 ${GAME_LOC.t("burn.gone")}`, 0xff8f6e);
                        noteBurned("e", id);
                        burnNotify("e", 1);
                    } else {
                        B.eDiscard.push(id);
                        noteDiscard(1, "e", [id]);
                    }
                    recalcAuras();
                    sfx("chpoc");
                    return true;
                }
                return true;
            };
            // Свободный каст случайного заклинания владельца side; focus —
            // атакующее существо (приоритетная цель, если заклинание умеет в него).
            A.castRandomSpell = function castRandomSpell(side, focus) {
                const deck = side === "p" ? B.deck : B.eDeck;
                const spells = deck.map((id, i) => ({ id, i }))
                    .filter((x) => CARDS[x.id] && CARDS[x.id].type === "spell");
                if (!spells.length) return; // заклинаний в колоде нет — руна впустую
                const pick = spells[(Math.random() * spells.length) | 0];
                deck.splice(pick.i, 1);
                const def = CARDS[pick.id];
                const hand = side === "p" ? B.hand : B.eHand;
                const discard = side === "p" ? B.discard : B.eDiscard;
                const fp = focus ? cellXY(focus.col, focus.row) : { x: 960, y: 540 };
                floatText(fp.x, fp.y - 90, GAME_LOC.t(`card.${pick.id}.name`), 0xffd98c);
                // «Сожжение» (W352): разыгранная карта с burn сгорает — в сброс
                // не попадает (как у рук и «Двойной магии»)
                const settle = () => {
                    if (def.burn) {
                        floatText(fp.x, fp.y + 60, `🔥 ${GAME_LOC.t("burn.gone")}`, 0xff8f6e);
                        sfx("chpoc");
                        noteBurned(side, pick.id); // W327 «Поджигатель»: журнал сожжённых
                        burnNotify(side, 1); // «Пиромант» (str338): карта сожжена
                    } else {
                        noteDiscard(1, side, [pick.id]);
                        discard.push(pick.id);
                    }
                };
                // панельные заклинания (выбор из карт / призыв) авто-розыгрыша
                // не имеют — уходят в руку владельца, разыграет сам за энергию
                if (def.spell.search || def.spell.journey || def.spell.searchUnit
                    || def.spell.seek || def.spell.grim) {
                    hand.push(pick.id);
                    return;
                }
                // «Отмена заклинания» противника: свободный каст руны — тоже
                // розыгрыш заклинания, отменяется (карта руны уходит в сброс)
                if (counterTrapConsume(side === "p" ? "e" : "p", "counterSpell")) {
                    floatText(fp.x, fp.y - 60,
                        "✕ " + GAME_LOC.t(`card.${pick.id}.name`), 0x8cd0ef);
                    logPlay(side, pick.id, null); // W194: журнал (каст отменён)
                    settle();
                    return;
                }
                if (def.spell.copyLast) { // «Горящие руны»: повтор последнего
                    const last = side === "p" ? B.lastSpell.p : B.lastSpell.e;
                    const ok = last && last !== "str25" && CARDS[last]
                        && CARDS[last].type === "spell";
                    if (!ok) { // повтора нет — впустую
                        logPlay(side, pick.id, null); // W194: журнал
                        settle();
                        return;
                    }
                    if (side === "p") { B.lastSpell.p = "str25"; replaySpell(last); }
                    else { B.lastSpell.e = "str25"; enemyReplayLast(); }
                    afterSpellPlayed();
                    logPlay(side, pick.id, null); // W194: журнал (повтор «Горящими рунами»)
                    settle();
                    return;
                }
                if (side === "p") {
                    const rt = runeTargetP(pick.id, focus);
                    // W194: журнал — цель свободного каста руны (до эффекта)
                    const ru = rt && rt.col !== undefined
                        ? unitAt(rt.col, rt.row) : null;
                    logPlay("p", pick.id,
                        ru ? { u: ru }
                            : rt && rt.col !== undefined ? { cell: true } : null);
                    applySpellP(pick.id, rt, true);
                    fxSpellCast(pick.id, rt, "p");
                    if (def.spell.drainAll || def.spell.stormAll) B.energy = 0; // огнешар/гроза и бесплатно сжигают энергию
                    B.lastSpell.p = pick.id;
                    if (B.ritual) ritualAfterCast(); // «Обряд перемен» из руны
                } else {
                    // W288: карты-«касты другой карты» (высокая мощность/
                    // двойная магия) пишутся в журнал ДО эффекта — иначе
                    // вложенный каст ложился раньше самой карты
                    const selfFirst = !!(def.spell.highPower || def.spell.hwSpellPlay
                        || def.spell.burnScript); // W326: «Горящая рукопись»
                    if (selfFirst) logPlay("e", pick.id, null);
                    enemyCastSpellEffect(def, true, focus);
                    // W194: журнал — цель собрал aimOff (см. aiSpells)
                    if (!selfFirst)
                        logPlay("e", pick.id, A.__aiAim ? { u: A.__aiAim } : null);
                    if (def.spell.drainAll || def.spell.stormAll) B.eEnergy = 0;
                    B.lastSpell.e = pick.id;
                }
                afterSpellPlayed(); // «Заклинатель клинков» реагирует и на это
                settle(); // «Сожжение» (tim229, str25): свободный каст тоже сжигает
            };

            // Цель свободного каста у игрока: атакующий (focus), если заклинание
            // может на него целиться, иначе автоцель как у «Горящих рун».
            // «Защита от заклинаний» — общая проверка цели (spellAimable).

            // Цель свободного каста у игрока: атакующий (focus), если заклинание
            // может на него целиться, иначе автоцель как у «Горящих рун».
            // «Защита от заклинаний» — общая проверка цели (spellAimable).
            A.runeTargetP = function runeTargetP(cardId, focus) {
                const s = CARDS[cardId].spell;
                if (s.target === "anyCell" || s.target === "none")
                    return autoTargetFor(cardId);
                if (!focus || !B.units.includes(focus) || !spellAimable(focus))
                    return autoTargetFor(cardId);
                // «Гидроудар» целится и в существ ВРАГА — руна может навести его
                // на атакующего юнита (обычное anyUnit — только на своих);
                // «Крах великана» (dec327) — любое существо с уроном 4+
                const anyUnitOk = (s.hydroPunch || s.crushGiant)
                    ? focus.def.type === "unit"
                        && (!s.crushGiant || focus.curAtk > 3)
                    : focus.side === "p" && focus.def.type === "unit";
                const ok = s.target === "anyUnit" ? anyUnitOk
                    : s.target === "ownUnit" ? focus.side === "p"
                        && focus.def.type === "unit"
                    : s.target === "anyUnitDmg" ? (focus.def.type === "unit"
                        || (focus.def.type === "building" && !s.noBuildings))
                    : s.target === "enemyAny" ? focus.side !== "p"
                    : false;
                return ok ? { col: focus.col, row: focus.row } : autoTargetFor(cardId);
            };

            // Повтор последнего заклинания врага (общий код для «Горящих рун»
            // в aiPlay и руны-ловушки): эффект бесплатно, затем сжигание.

            // Повтор последнего заклинания врага (общий код для «Горящих рун»
            // в aiPlay и руны-ловушки): эффект бесплатно, затем сжигание.
            A.enemyReplayLast = function enemyReplayLast() {
                const last = B.lastSpell.e;
                if (!last || last === "str25" || !CARDS[last]
                    || CARDS[last].type !== "spell") return false;
                enemyCastSpellEffect(CARDS[last], true);
                if (CARDS[last].spell.drainAll || CARDS[last].spell.stormAll) B.eEnergy = 0;
                for (const zone of [B.eHand, B.eDeck, B.eDiscard]) {
                    const i = zone.indexOf(last);
                    if (i >= 0) { zone.splice(i, 1); break; }
                }
                floatText(960, 500, `🔥 ${GAME_LOC.t(`card.${last}.name`)}`, 0xffb26e);
                return true;
            };
            // «Берсерк N» («Двойная атака»): бейдж «×(N+1)» на жетоне зеркально
            // метке «Огненного дыхания»; в марш своего хода существо атакует
            // N дополнительных раз и платит за каждую 1 жизнью (см. marchSide)
        }
    };
})();
