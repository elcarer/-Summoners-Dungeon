// СЦЕНА «АРЕНА»: ИИ: ВЫБОР ЦЕЛЕЙ — панельные пики (жертва/нова/волк/
// кокон/багрование), цели урона и бафов, клетки ловушек, играбельность
// заклинаний, поиск и повтор карт из сброса.
// Модуль только вешает функции/состояние на общий контекст A (см. arenaCore.js);
// внутри установщика — with (A), поэтому тела видят общие имена как раньше.
(function () {
    globalThis.GAME_ARENA.installAiTarget = function installAiTarget(A) {
        with (A) {

            // ── Панельные карты у ИИ (просил юзер): эффекты, которые у игрока
            // идут через панели выбора, ИИ разыгрывает «в голове» — цель берёт
            // теми же приоритетами, что и обычные карты.
            // Жертва «Жертвоприношения» (str11): своё существо, чей взрыв убивает
            // врагов и окупает потерю — слабое своё против убиваемого, либо
            // 2+ убиваемых разом. Взрыв бьёт и СВОИХ рядом (аккуратно с картами,
            // вредящими своим — просил юзер): своих под удар не подставляем.
            A.aiSacrificePick = function aiSacrificePick() {
                const dmg = CARDS.str11.spell.dmg;
                let best = null, bestScore = 0;
                for (const u of spellTargets(B.units)) {
                    if (u.side !== "e" || u.def.type !== "unit") continue;
                    const victims = B.units.filter((v) => v.side === "p"
                        && Math.abs(v.col - u.col) + Math.abs(v.row - u.row) === 1
                        && v.hp <= dmg);
                    const ownColl = B.units.filter((v) => v.side === "e" && v !== u
                        && Math.abs(v.col - u.col) + Math.abs(v.row - u.row) === 1
                        && v.hp <= dmg);
                    // считаем не число голов, а их опасность; своё — по цене
                    const killScore = victims.reduce((s, v) => s + aiThreat(v), 0);
                    const lossScore = ownColl.reduce((s, v) => s + aiOwnValue(v), 0);
                    const score = victims.length * 1.8 + killScore * 0.8
                        - aiOwnValue(u) * 0.5 - lossScore * 0.8;
                    if (victims.length >= 1 && score > bestScore) { best = u; bestScore = score; }
                }
                return best;
            };
            // «Круговая атака» (grw34) бьёт ВСЕХ соседей цели — и чужих, и
            // своих. Выбираем своё существо, у которого чужих соседей больше
            // и они опаснее; если выгоднее своих — заклинание не играем.
            // «Круговая атака» (grw34) бьёт ВСЕХ соседей цели — и чужих, и
            // своих. Выбираем своё существо, у которого чужих соседей больше
            // и они опаснее; если выгоднее своих — заклинание не играем.
            A.aiNovaPick = function aiNovaPick() {
                const own = spellTargets(B.units.filter((v) => v.side === "e"
                    && v.def.type === "unit"));
                let best = null, bestScore = 0;
                for (const v of own) {
                    let score = 0, foes = 0;
                    for (const o of B.units) {
                        if (o === v) continue;
                        if (Math.abs(o.col - v.col) + Math.abs(o.row - v.row) !== 1) continue;
                        if (o.side === "p") {
                            foes++;
                            score += o.hp <= 1 ? aiThreat(o) + 1 : 0.8;
                        } else {
                            score -= o.hp <= 1 ? aiVal(o) + 1 : 0.8;
                        }
                    }
                    if (foes && score > bestScore) { best = v; bestScore = score; }
                }
                return best;
            };
            // «Атака духами волков» (grw33): выстрел идёт по СВОЕЙ колонке и
            // бьёт ЛЮБОЕ первое существо — в том числе своё. Выбираем стрелка,
            // у которого впереди нет своих: лучше всего — чистая колонка до
            // базы игрока (урон в базу + волки на всём пути) или убийство.
            // «Атака духами волков» (grw33): выстрел идёт по СВОЕЙ колонке и
            // бьёт ЛЮБОЕ первое существо — в том числе своё. Выбираем стрелка,
            // у которого впереди нет своих: лучше всего — чистая колонка до
            // базы игрока (урон в базу + волки на всём пути) или убийство.
            A.aiWolfPick = function aiWolfPick() {
                const own = spellTargets(B.units.filter((v) => v.side === "e"
                    && v.def.type === "unit"));
                let best = null, bestScore = -Infinity;
                for (const u of own) {
                    let hit = null;
                    const path = [];
                    for (let r = u.row + 1; r < GRID; r++) {
                        const o = unitAt(u.col, r);
                        if (o) { hit = o; break; }
                        path.push(r);
                    }
                    let score = 0;
                    if (!hit) {
                        score = u.curAtk * AI_W.wolfCleanAtkK
                            + path.length * AI_W.wolfCleanPathK;
                        if (u.curAtk >= B.playerBase) score += AI_W.wolfLethalBonus; // летал в базу
                    } else if (hit.side === "p") {
                        score = Math.min(u.curAtk, hit.hp) * AI_W.wolfHitK
                            + path.length * 0.6;
                        if (u.curAtk >= hit.hp) score += AI_W.wolfKillBonus + aiThreat(hit) * 0.4;
                        if (hit.def.type === "building") score += 0.8;
                    } else {
                        score = -20; // свой на линии — не стреляем сюда
                    }
                    if (u.curAtk <= 0) score -= 2;
                    if (score > bestScore) { bestScore = score; best = u; }
                }
                return bestScore > 0 ? best : null;
            };
            // Есть ли летал «Атакой духами волков»: чистая колонка до базы,
            // урон стрелка покрывает остаток базы. Нужен, чтобы ИИ не тратил
            // ману на другие карты, когда выстрел уже добивает.
            // Есть ли летал «Атакой духами волков»: чистая колонка до базы,
            // урон стрелка покрывает остаток базы. Нужен, чтобы ИИ не тратил
            // ману на другие карты, когда выстрел уже добивает.
            A.aiWolfLethal = function aiWolfLethal() {
                const u = aiWolfPick();
                if (!u || u.curAtk < B.playerBase) return false;
                for (let r = u.row + 1; r < GRID; r++) if (unitAt(u.col, r)) return false;
                return true;
            };
            // Цель усиления: не «самый сильный», а тот, кто успеет реализовать
            // бафф — ближе к базе игрока, выживет и ударит; для «Природной мощи»
            // — самый живучий, для «Огненного дыхания» — крепкий атакующий.
            // Цель усиления: не «самый сильный», а тот, кто успеет реализовать
            // бафф — ближе к базе игрока, выживет и ударит; для «Природной мощи»
            // — самый живучий, для «Огненного дыхания» — крепкий атакующий.
            A.aiBuffPick = function aiBuffPick(def) {
                const s = def.spell;
                const own = spellTargets(B.units.filter((v) => v.side === "e"
                    && v.def.type === "unit"
                    && (!s.enchantFire || !v.enchantFire)
                    && (!s.counterStrike || !v.counterStrike)));
                if (!own.length) return null;
                let best = null, bestScore = -Infinity;
                for (const v of own) {
                    // W60 (юзер): существо, которое умрёт от атаки и которому
                    // бафф не спасёт жизни, усиливать НЕЛЬЗЯ — карта впустую.
                    // Обречён = прямо впереди стоит существо игрока, чья
                    // атака снимает жизни цели даже С баффом (усиления
                    // жизни дают только buffHp; прочие — нет)
                    const att = unitAt(v.col, v.row + 1);
                    const incoming = att && att.side === "p"
                        && att.def.type === "unit" ? att.curAtk : 0;
                    if (incoming && v.hp <= incoming
                        && !(s.buffHp && v.hp + s.buffHp > incoming)) continue;
                    const rowBonus = v.row * AI_W.buffRowK;
                    let score = 0;
                    if (s.buffAtk) {
                        score = (v.curAtk + s.buffAtk) * AI_W.buffAtkNewK
                            + v.hp * AI_W.buffHpW
                            + (s.buffHp || 0) * AI_W.buffHpAddW + rowBonus;
                        if (v.row >= GRID - 1 && v.curAtk + s.buffAtk >= B.playerBase)
                            score += AI_W.buffLethalBonus;
                    } else if (s.buffAtkByHp) {
                        score = v.hp * AI_W.buffByHpHpK
                            + v.curAtk * AI_W.buffByHpAtkK + rowBonus;
                    } else if (s.berserk) {
                        score = v.curAtk * AI_W.buffBerserkAtkK
                            + v.hp * AI_W.buffBerserkHpK + rowBonus;
                        if (v.curAtk >= AI_W.buffStrongAtk) score += AI_W.buffStrongBonus;
                        if (v.hp >= AI_W.buffStrongHp) score += AI_W.buffStrongBonus;
                    } else if (s.venom) {
                        score = v.curAtk * 0.9 + v.hp * 1.0 + rowBonus;
                        if (v.def.speed > 1) score += 1;
                        if (v.berserk) score += 1;
                        if (v.venom) score += 0.5; // яд складывается
                    } else if (s.counterStrike) { // «Наделение контрударом»
                        // (hon335): метка срабатывает от чужой атаки — ценнее
                        // живучее существо у базы игрока (её будут бить)
                        score = v.hp * 0.9 + v.curAtk * 0.5 + rowBonus;
                    } else if (s.axeAmp) { // «Лабрис основателя» (wt279, W81):
                        // метка атакующему — ценнее сильное и быстрое
                        // (атакует чаще — чаще бьёт случайного врага)
                        score = v.curAtk * 1.2 + v.hp * 0.4
                            + (v.def.speed || 0) * 0.8
                            + (v.berserk || 0) * 1.2 + rowBonus;
                    } else if (s.enchantFire) {
                        score = v.curAtk * 1.1 + v.hp * 0.8 + rowBonus;
                    } else {
                        score = v.curAtk * 1.2 + v.hp * 0.4 + rowBonus;
                    }
                    if (v.def.leaderAura || v.def.plantEcho || v.def.druidEnergy
                        || v.def.sisterDraw) score -= AI_W.buffEnginePen;
                    if (score > bestScore) { bestScore = score; best = v; }
                }
                return best;
            };
            // «Защитный кокон» — на своего под удар игрока (игрок ходит первым):
            // ценнее всего существо, которое вот-вот умрёт/движок.
            // «Защитный кокон» — на своего под удар игрока (игрок ходит первым):
            // ценнее всего существо, которое вот-вот умрёт/движок.
            A.aiCocoonPick = function aiCocoonPick() {
                const own = spellTargets(B.units.filter((v) => v.side === "e"
                    && v.def.type === "unit"));
                let best = null, bestScore = -Infinity;
                for (const v of own) {
                    const att = unitAt(v.col, v.row + 1);
                    const incoming = att && att.side === "p" && att.def.type === "unit"
                        ? att.curAtk : 0;
                    let score = aiOwnValue(v) + incoming * AI_W.cocoonIncomingK;
                    if (incoming) score += AI_W.cocoonHitBonus; // кокон на того, кого реально бьют
                    else score += AI_W.cocoonIdlePen;
                    if (incoming && v.hp <= incoming) score += AI_W.cocoonDyingBonus;
                    if (score > bestScore) { bestScore = score; best = v; }
                }
                return best;
            };
            // Точный урон заклинания по конкретной цели (для выбора цели).
            // consume=false — прикидка: способность «первое уронное» не тратится.
            // Точный урон заклинания по конкретной цели (для выбора цели).
            // consume=false — прикидка: способность «первое уронное» не тратится.
            A.aiDmgFor = function aiDmgFor(def, target, free = false, consume = false) {
                const s = def.spell;
                if (s.drainAll) {
                    const id = cardIdOf(def);
                    const cost = free ? 0 : effCost(id, "e", { col: target.col, row: target.row });
                    return Math.max(0, B.eEnergy - cost) + altarBonus("e")
                        + heroSpellBonus(def, "e", target.def.type === "unit", consume);
                }
                return spellHitDmg(def, "e", target.def.type === "unit", consume);
            };
            A.aiDmgTargets = function aiDmgTargets(def) {
                const s = def.spell;
                // «Защита от заклинаний» — общий фильтр целей (spellTargets)
                return spellTargets(B.units.filter((v) => v.side === "p"
                    && (v.def.type === "unit"
                        || (v.def.type === "building" && !s.noBuildings))));
            };
            // W288 (юзер): урон с КОНТРОЛЕМ/СДВИГОМ (заморозка «Ядра кометы»,
            // «Гидроудар», «Смыв», «Ледяной удар», опутывание/запутанность/
            // возврат) — не «пинг»: выжившая цель всё равно теряет атаку или
            // сдвигается. Такой карте разрешён нелетальный удар (nl в
            // aiDmgTargetPick и гейт aiSpellPlayable); чистый урон по-прежнему
            // бьёт только насмерть, иначе карту держим
            A.aiCtlRider = function aiCtlRider(s) {
                return !!(s && (s.freeze || s.hydroPunch || s.iceStrike
                    || s.bounce || s.entangle || s.confuse || s.ret
                    // W288b: контроль/защита с уроном 0 — «Извлечение духа»
                    // (purge) и «Защитный кокон» (cocoon) тоже не «пинг»
                    || s.purge || s.cocoon));
            };
            // W288b (юзер): «добьёт ли рука» — есть ли в руке ИИ ДРУГОЙ
            // эффект, который после нелетального удара убьёт цель. Своя
            // разыгрываемая карта исключается ОДНОЙ копией (вторая копия —
            // законный добивающий эффект).
            A.aiHandFinisher = function aiHandFinisher(v, left, def) {
                const self = cardIdOf(def);
                let skipped = false;
                for (const id of (B.eHand || [])) {
                    if (id === self && !skipped) { skipped = true; continue; }
                    const d = CARDS[id];
                    if (!d || !d.spell || d.spell.target !== "anyUnitDmg") continue;
                    if (d.spell.purge || d.spell.cocoon || d.spell.riddles) continue;
                    if (aiDmgFor(d, v, false, false) >= left) return true;
                }
                return false;
            };
            // Выбор цели урона. W104 (юзер): приоритеты заклинаний —
            // 1) сразу УБИТЬ опасное существо/постройку противника,
            // 2) ударить базу (null → вызовущий бьёт базу/пропускает каст).
            // Нелетальный «пинг» существа — глупость, отучены. Опасные
            // постройки (aiDangerBld) среди летальных целей ценнее —
            // поломать связку; когда база НЕ вариант (baseOk=false —
            // дротики без базовой цели), разрешён и нелетальный удар по
            // опасной постройке — урон по зданию «прилипает», в отличие
            // от существа.
            // W288 (юзер): nl=true — карте с контролем/сдвигом (aiCtlRider)
            // разрешён и НЕЛЕТАЛЬНЫЙ удар по существу: добивание всё равно
            // приоритетнее (best), а нет добивания — берём самую опасную
            // цель по угрозе/близости. Без nl поведение прежнее: null →
            // вызывающий держит карту (гейт) или бьёт базу
            // W288b (юзер): policy=true — ГИБКОЕ правило вместо строгого
            // «без добивания — держи»: чистый урон бьёт нелетально, если счёт
            // (урон × nlDmgDmgK + угроза × nlDmgThreatK + бонус nlDmgSetupK,
            // когда рука добьёт цель после удара) дотянул до nlDmgHoldK.
            // nlDmgOn=0 — строгое поведение W288 бит-в-бит (политика молчит).
            A.aiDmgTargetPick = function aiDmgTargetPick(def, targets,
                free = false, baseOk = true, nl = false, policy = false) {
                const rider = aiCtlRider(def && def.spell);
                const policyOn = policy && AI_W.nlDmgOn > 0 && !rider;
                let best = null, bestScore = -Infinity;
                let nlBest = null, nlScore = -Infinity;
                for (const v of targets) {
                    const dmg = aiDmgFor(def, v, free, false);
                    if (dmg <= 0) continue;
                    const pos = (GRID - 1 - v.row) * AI_W.tgtPosK; // ближе к нашей базе — опаснее
                    const dg = v.def.type === "building" ? aiDangerBld(v.def) : 0;
                    let score;
                    if (v.hp <= dmg) { // добивание — единственная причина бить существо
                        score = AI_W.tgtKillBase + aiThreat(v) * AI_W.tgtKillThreatK
                            + pos + dg * AI_W.tgtDangerBldK
                            - Math.max(0, dmg - v.hp) * AI_W.tgtOverKillK;
                    } else if ((nl || policyOn) && v.def.type === "unit") {
                        // нелетально: контроль (nl) — как раньше по угрозе;
                        // политика — урон + снятая угроза + подготовка
                        // добивания другим эффектом руки
                        if (nl) {
                            score = aiThreat(v) * AI_W.tgtKillThreatK + pos;
                        } else {
                            score = dmg * AI_W.nlDmgDmgK
                                + aiThreat(v) * AI_W.nlDmgThreatK;
                            if (v.hp - dmg > 0
                                && aiHandFinisher(v, v.hp - dmg, def))
                                score += AI_W.nlDmgSetupK;
                        }
                        // W144 (statOn): купол (tim234) режет любой урон по
                        // цели до 1 — нелетальная заморозка купольной цели
                        // всё ещё полезна, но урон не окупается
                        if (AI_W.statOn && v.dome) score -= AI_W.tDomeK * 5;
                        if (score > nlScore) { nlScore = score; nlBest = v; }
                        continue;
                    } else if (baseOk || !dg) {
                        continue; // нелетально по существу — никогда (без nl)
                    } else { // нелетально по опасной постройке (дротик без базы)
                        score = AI_W.tgtBldNLK * dg + dmg * AI_W.tgtBldDmgK + pos;
                    }
                    // W144 (statOn): купол (tim234) режет любой урон по цели
                    // до 1 — «добивание» купольного на деле N ударов, не трать
                    if (AI_W.statOn && v.dome) score -= AI_W.tDomeK * 5;
                    if (score > bestScore) { bestScore = score; best = v; }
                }
                // политика: нелетальный удар — только если счёт дотянул до
                // порога; иначе карту держим (строгое правило)
                if (nlBest && policyOn && nlScore < AI_W.nlDmgHoldK) nlBest = null;
                return best || nlBest;
            };
            // Оценка клетки ловушки: на пути самого опасного существа игрока;
            // мина любит скопления (сплэш по соседям жертвы), приманка — соседство
            // с сильными, опутывание — сильнейшего.
            // Оценка клетки ловушки: на пути самого опасного существа игрока;
            // мина любит скопления (сплэш по соседям жертвы), приманка — соседство
            // с сильными, опутывание — сильнейшего.
            A.aiTrapScore = function aiTrapScore(def, col, row) {
                const tr = def.trap;
                let score = 0;
                const victim = B.units.find((v) => v.side === "p"
                    && v.col === col && v.row === row + 1);
                if (victim) score += aiThreat(victim) * AI_W.trapVictimK;
                if (tr.effect === "cellDmg" || tr.effect === "cellDmgAll"
                    || tr.effect === "cellDmgMin") {
                    if (victim) {
                        if (victim.def.type === "unit" && tr.effect !== "cellDmgMin") {
                            const crowd = B.units.filter((o) => o.side === "p" && o !== victim
                                && Math.abs(o.col - victim.col) + Math.abs(o.row - victim.row) === 1).length;
                            score += crowd * (tr.splash || 0) * AI_W.trapCrowdK;
                        }
                        // «Яма-ловушка»: урон = меньшему из урона и жизней
                        // жертвы — добивает, только если жизни не больше урона
                        const dmg = tr.effect === "cellDmgMin"
                            ? Math.min(victim.curAtk, victim.hp)
                            : (tr.amount || 0) + altarBonus("e");
                        if (victim.hp <= dmg) score += AI_W.trapKillBonus;
                    }
                } else if (tr.effect === "confuse" || tr.effect === "entangle") {
                    if (victim) score += aiThreat(victim) * 1.0 + victim.curAtk * 0.2;
                } else if (tr.effect === "freezeSplash") {
                    // «Ледяные кандалы» (W422): активируются только существом
                    // ПРОТИВНИКА хозяина ловушки и морозят только вражеских
                    // ему существ — жертва и её соседи-существа ИГРОКА
                    // пропускают марш и атаку; свои соседи не задеваются
                    if (victim) {
                        score += aiThreat(victim) * 1.0;
                        const near = B.units.filter((o) => o !== victim && o.def.type === "unit"
                            && o.side === "p"
                            && Math.abs(o.col - victim.col) + Math.abs(o.row - victim.row) === 1);
                        for (const o of near) score += aiThreat(o) * 0.75;
                    }
                } else if (tr.effect === "rowShift") {
                    // «Снежный ком»: сдвиг и 2 урона ВСЕМУ вертикальному ряду;
                    // своих в ряду — минус (здоровые бьют по нам же)
                    const dmg = (tr.amount || 2) + altarBonus("e");
                    for (const v of B.units) {
                        if (v.col !== col || v.def.type !== "unit") continue;
                        score += v.side === "p" ? aiThreat(v) * AI_W.trapRowShiftFoeK
                            : -(v.hp <= dmg ? 9 : aiThreat(v) * 0.8);
                    }
                } else if (tr.effect === "lure") {
                    for (const v of B.units) if (v.side === "p"
                        && Math.abs(v.col - col) + Math.abs(v.row - row) === 1)
                        score += aiThreat(v) * AI_W.trapLureK;
                } else if (tr.effect === "ambush" || tr.effect === "ancestor") {
                    if (victim) score += aiThreat(victim) * 0.4;
                    // W133 (юзер, из причинного анализа логов): «Гоблинская
                    // засада» — гоблин появится в КАЖДОЙ пустой соседней
                    // клетке, поэтому свободные соседи клетки (кроме клетки
                    // жертвы — она займёт свою) — прямая ценность: число
                    // гоблинов при срабатывании монотонно ведёт к росту
                    // преимущества (медианы −7…+13, z=7.4), связь
                    // «свободные при постановке → при срабатывании» r=0.52.
                    // Край карты штрафуется сам: у него соседей физически
                    // меньше. Ключ 0 = прежнее поведение
                    if (tr.effect === "ambush" && AI_W.placeAmbushFreeK) {
                        let freeN = 0;
                        for (const [dc, dr] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
                            const c2 = col + dc, r2 = row + dr;
                            if (c2 < 0 || c2 >= GRID || r2 < 0 || r2 >= GRID) continue;
                            if (!unitAt(c2, r2)) freeN++;
                        }
                        score += AI_W.placeAmbushFreeK * freeN;
                    }
                } else if (tr.effect === "alliesStrike") {
                    // «Тёмные цепи»: существо на клетке атакуют соседние СВОИ
                    // существа — ценность клетки = суммарная угроза соседей
                    const near = B.units.filter((o) => o.side === "e"
                        && o.def.type === "unit"
                        && Math.abs(o.col - col) + Math.abs(o.row - row) === 1);
                    if (near.length) {
                        for (const o of near) score += aiThreat(o) * AI_W.trapAlliesK;
                        if (victim) score += 0.5;
                    } else score = 0; // без соседей ловушка мертва
                } else if (tr.effect === "fateThorns") {
                    // W235: эффект лучшей ловушки из верхних 6 колоды ИИ
                    if (victim) {
                        const traps = B.eDeck.slice(-6).filter((id) =>
                            CARDS[id] && CARDS[id].type === "trap");
                        if (!traps.length) return 0;
                        let best = 0;
                        for (const id of traps)
                            best = Math.max(best, aiCardPower(CARDS[id], "e"));
                        score += aiThreat(victim) * 0.6 + best * 0.3;
                    }
                } else if (tr.effect === "natureSecrets") {
                    // W235: бесплатный призыв из верхних 6 — ценность
                    // зависит от лучшего существа и от того, что клетка
                    // перед жертвой (ближе к базе ИИ) свободна
                    if (victim) {
                        const units = B.eDeck.slice(-6).filter((id) => {
                            const d = CARDS[id];
                            return d && d.type === "unit" && !bubbleBlocked("e", id);
                        });
                        if (!units.length || row - 1 < 0
                            || unitAt(col, row - 1)) return 0;
                        let best = 0;
                        for (const id of units)
                            best = Math.max(best, aiCardPower(CARDS[id], "e"));
                        score += aiThreat(victim) * 0.3 + best * 0.5;
                    }
                }
                return score;
            };
            // Выбор клетки ловушки (вынесено из aiPlay, чтобы правило было одно
            // и проверялось пробой): путь марша сильнейшего, безопасность мины
            // для своих, приманка — к сильным.
            // Выбор клетки ловушки (вынесено из aiPlay, чтобы правило было одно
            // и проверялось пробой): путь марша сильнейшего, безопасность мины
            // для своих, приманка — к сильным.
            A.aiTrapSpot = function aiTrapSpot(def) {
                const freeAt = (cc, r2) => !unitAt(cc, r2)
                    && !B.traps.e.some((t) => t.col === cc && t.row === r2);
                const front = [], spots = [];
                const seenF = new Set();
                for (const v of B.units) {
                    if (v.side !== "p" || v.row - 1 < 0) continue;
                    const key = `${v.col}:${v.row - 1}`;
                    if (seenF.has(key) || !freeAt(v.col, v.row - 1)) continue;
                    seenF.add(key);
                    front.push([v.col, v.row - 1]);
                }
                for (const r of [4, 3, 2]) for (let cc = 0; cc < GRID; cc++) {
                    if (freeAt(cc, r)) spots.push([cc, r]);
                }
                if (!front.length && !spots.length) return null;
                // W235: «Гадание на колючках» — только на путь игрока и
                // только если в верхних 6 колоды ИИ есть ловушка; иначе
                // карту держим (эффект был бы пустым)
                if (def.trap.effect === "fateThorns") {
                    if (!front.length) return null;
                    if (!B.eDeck.slice(-6).some((id) => CARDS[id]
                        && CARDS[id].type === "trap")) return null;
                }
                // W235: «Тайны природы» — только на путь игрока, в верхних 6
                // нужен призыв, а клетка перед жертвой (row−1, ближе к базе
                // ИИ) должна быть свободна
                if (def.trap.effect === "natureSecrets") {
                    if (!front.length) return null;
                    if (!B.eDeck.slice(-6).some((id) => CARDS[id]
                        && CARDS[id].type === "unit"
                        && !bubbleBlocked("e", id))) return null;
                }
                // W340: «Устранение аварии» (tim340) — эффект ищет в колоде
                // копии умершего существа по названию. Нет в колоде пары
                // «то же имя» (и такого существа нет на поле) — карту держим:
                // срабатывание было бы пустым, клетка роли не играет
                if (def.trap.effect === "accidentFix") {
                    const cnt = {};
                    for (const id of B.eDeck) if (CARDS[id]
                        && CARDS[id].type === "unit")
                        cnt[id] = (cnt[id] || 0) + 1;
                    const okDeck = Object.keys(cnt).some((id) => cnt[id] >= 2
                        || B.units.some((v) => v.side === "e" && v.def === CARDS[id]));
                    if (!okDeck) return null;
                }
                // W133 (юзер, причинный анализ логов): «Гоблинская засада»
                // без жертвы перед клеткой — ловушка в чистом поле:
                // постановки vic=0 дают −2.9 остаточной медианы Δadv
                // против +3.4 у vic=1 (ход-матчинг, z=4.2) — карту держим.
                // Ключ 0 = прежнее поведение (в чистое поле ставим)
                if (def.trap.effect === "ambush" && AI_W.placeAmbushHold
                    && !front.length) return null;
                let pool;
                if (front.length) pool = front;
                else if (def.trap.effect === "lure") {
                    const near = spots.filter(([c2, r2]) => B.units.some((v) =>
                        v.side === "p" && Math.abs(v.col - c2) + Math.abs(v.row - r2) === 1));
                    pool = near.length ? near : spots;
                } else pool = spots;
                // W235: «Тайны природы» — призыв встанет в клетку перед
                // жертвой (row−1 от клетки ловушки); она должна быть пуста
                if (def.trap.effect === "natureSecrets") {
                    pool = pool.filter(([c2, r2]) => r2 - 1 >= 0
                        && !unitAt(c2, r2 - 1));
                    if (!pool.length) return null;
                }
                // W175: «Переговоры» (hon192) — на СВОЁМ upkeep оба теряют
                // ВСЮ руку и энергию. Играем только при явно выгодном
                // размене: у противника больше карт/энергии, чем останется
                // у нас после оплаты (рука и энергия соперника публичны —
                // состав его руки ИИ по-прежнему не видит).
                if (def.trap.effect === "grandParley") {
                    const ownHand = Math.max(0, B.eHand.length - 1);
                    const ownE = Math.max(0, B.eEnergy - effCost(cardIdOf(def), "e"));
                    const ownVal = ownHand * AI_W.parleyHandK
                        + ownE * AI_W.parleyEnergyK;
                    const foeVal = B.hand.length * AI_W.parleyHandK
                        + B.energy * AI_W.parleyEnergyK;
                    if (ownVal > foeVal - AI_W.parleySlack) return null;
                }
                // W375: «Котлы со смолой» (hon191) — 4 урона ВРАГАМ в ряду у
                // НАШЕЙ базы (свои не страдают). Ставим на путь марша игрока.
                if (def.trap.effect === "tarKettles") {
                    if (!front.length) return null;
                    pool = front.slice();
                }
                // «Путь грибов»/«Опутывание корней» — на клетку следующего шага
                // СИЛЬНЕЙШЕГО существа игрока (лучший бегун теряет марш).
                if ((def.trap.effect === "confuse" || def.trap.effect === "entangle")
                    && front.length) {
                    const strong = B.units.filter((v) =>
                        v.side === "p" && v.def.type === "unit")
                        .sort((a, b) => aiVal(b) - aiVal(a))[0];
                    if (strong) {
                        const f2 = front.filter(([c2, r2]) =>
                            c2 === strong.col && r2 === strong.row - 1);
                        if (f2.length) pool = f2;
                    }
                }
                // «Тёмные цепи»: клетка годится, только если рядом (верт/гориз)
                // есть СВОЁ существо — его атака и есть урон ловушки
                if (def.trap.effect === "alliesStrike") {
                    pool = pool.filter(([c2, r2]) => B.units.some((v) =>
                        v.side === "e" && v.def.type === "unit"
                        && Math.abs(v.col - c2) + Math.abs(v.row - r2) === 1));
                    if (!pool.length) return null;
                }
                // «Пролом реальности» (wt276, W81): убивает ЛЮБОГО вошедшего
                // — и своих ИИ тоже. Ставим ТОЛЬКО прямо перед существом
                // игрока (оно само шагнёт или его туда толкнут); иных
                // безопасных мест нет — карту держим
                if (def.trap.effect === "realityRift") {
                    pool = pool.filter(([c2, r2]) => front.some(([fc, fr]) =>
                        fc === c2 && fr === r2));
                    if (!pool.length) return null;
                }
                // W375: «Гоблинская мина» бьёт сплэшем только врагов —
                // своих рядом она не задевает, отдельная проверка не нужна
                // «Снежный ком»: 2 урона всему ряду (колонке клетки) — если в
                // нём есть своё убиваемое существо, ловушку держим.
                if (def.trap.effect === "rowShift") {
                    const dmg = (def.trap.amount || 2) + altarBonus("e");
                    pool = pool.filter(([c2]) => !B.units.some((v) =>
                        v.side === "e" && v.col === c2 && v.def.type === "unit"
                        && v.hp <= dmg));
                    if (!pool.length) return null;
                }
                let best = [], bestScore = -Infinity;
                for (const [c, r] of pool) {
                    const score = aiTrapScore(def, c, r);
                    if (score > bestScore + 1e-9) { bestScore = score; best = [[c, r]]; }
                    else if (Math.abs(score - bestScore) < 1e-9) best.push([c, r]);
                }
                return best[(Math.random() * best.length) | 0];
            };
            // Цель «Ледяного удара» для ИИ: существо (своё или игрока), чей
            // случайный вражеский сосед получит урон/«Заморожен» в нашу
            // пользу. Если все варианты бьют по своим — карту не играем.
            // Цель «Ледяного удара» для ИИ: существо (своё или игрока), чей
            // случайный вражеский сосед получит урон/«Заморожен» в нашу
            // пользу. Если все варианты бьют по своим — карту не играем.
            A.aiIceStrikeTarget = function aiIceStrikeTarget() {
                const pick = iceStrikePick("e");
                return pick && pick.score > 0 ? pick.unit : null;
            };
            // Цель «Гидроудара» (wis99) для ИИ: существо игрока — 1 урон и
            // сдвиг К ЕГО базе (назад по маршу). Ценим добивание, сильных
            // угроз, доступность клетки за спиной (без неё сдвига нет).
            // Цель «Гидроудара» (wis99) для ИИ: существо игрока — 1 урон и
            // сдвиг К ЕГО базе (назад по маршу). Ценим добивание, сильных
            // угроз, доступность клетки за спиной (без неё сдвига нет).
            A.aiHydroPick = function aiHydroPick() {
                let best = null, bestScore = 0;
                const dmg = 1 + altarBonus("e");
                for (const v of spellTargets(B.units)) {
                    if (v.side !== "p" || v.def.type !== "unit") continue;
                    const kill = v.hp <= dmg;
                    let s = kill ? 3.2 + aiThreat(v) * 0.5 : aiThreat(v) * 0.55;
                    const r2 = v.row + 1; // его база — ряд игрока
                    if (r2 < GRID && !unitAt(v.col, r2)) s += 0.9 + aiThreat(v) * 0.3;
                    if (s > bestScore) { bestScore = s; best = v; }
                }
                return best;
            };
            // Играбельность заклинания для ИИ (общие проверки цели/эффекта).
            // forReplay — проверка ПОВТОРА «Горящими рунами»: карта уже не в руке.
            // Играбельность заклинания для ИИ (общие проверки цели/эффекта).
            // forReplay — проверка ПОВТОРА «Горящими рунами»: карта уже не в руке.
            // «Управление временем» (tim223): лучший жетон и направление.
            // W349 (баг: ИИ ускорял прибытие чужих карт): (1) уменьшить СВОЙ
            // «Сдвиг» с наибольшим счётчиком — карта явится раньше, но с
            // «Добычей кристаллов» в руке (+1⚡ за единицу) — увеличить;
            // (2) увеличить ЧУЖОЙ «Сдвиг» — затянуть прибытие врага;
            // (3) чужому существу «Возврат» уменьшить — уйдёт раньше,
            // (4) своему увеличить — останется дольше. Нет жетонов — null.
            // Мозг называет жетон и направление сам (aiAim)
            A.aiTokenPick = function aiTokenPick() {
                if (A.aiAim) return { col: A.aiAim[0], row: A.aiAim[1], dir: A.aiAim[2] };
                let best = null;
                let bs = -1;
                const put = (sc, o, dir) => {
                    if (sc > bs) { bs = sc; best = { col: o.col, row: o.row, dir }; }
                };
                const crystals = B.eHand.some((id) => CARDS[id]
                    && CARDS[id].spell && CARDS[id].spell.crystalHarvest);
                for (const d of B.delayed.e)
                    put((d.left > 1 ? 20 : 2) + Math.min(d.left, 5), d, crystals ? 1 : -1);
                for (const d of B.delayed.p) put(10 + aiCardPower(CARDS[d.cardId], "p"), d, 1);
                for (const u of B.units) if (u.def.type === "unit" && u.ret > 0)
                    put(u.side === "p" ? 8 : 5, u, u.side === "p" ? -1 : 1);
                return best;
            };
            // free (W349) — только «эффект вообще возможен»: без правил
            // «придержать до выгоды» (пороги hold*, «от двух целей» и т.п.) —
            // выгоду считает мозг (aiBrain.js), цель он называет сам
            A.aiSpellPlayable = function aiSpellPlayable(def, forReplay = false, free = false) {
                if (!def || def.type !== "spell" || !def.spell) return false;
                const s = def.spell;
                if (s.copyLast) return aiReplayOk();
                // «Обращение потока» (grw350, W391): копировать нечего —
                // у героя противника нет новой способности для этой стороны
                if (s.copyHeroAbility && !heroCopySourceOf("e")) return false;
                // «Двойная магия» (hw265, W77): в руке нет другого заклинания
                // или ловушки — карту переводить зря (эффекта не будет)
                if (s.hwSpellPlay && !B.eHand.some((id) => {
                    if (id === "hw265") return false;
                    const d = CARDS[id];
                    return d && (d.type === "spell" || d.type === "trap")
                        && !costBanned(id); // W347: запрещённую стоимость не играем
                })) return false;
                // «Общие загадки» (wt273, W80): в руке нет другого
                // заклинания — применить эффект нечего, карту переводить зря
                if (s.riddles && !B.eHand.some((id) => {
                    if (id === cardIdOf(def)) return false;
                    const d = CARDS[id];
                    return d && d.type === "spell";
                })) return false;
                // «Высокая мощность» (wt274, W80): в колоде нет заклинания
                // с ценой, равной остатку энергии минус цена самой карты,
                // — эффекту нечего разыгрывать, карту переводить зря.
                // W288 (баг юзера): гейт обязан смотреть ровно как powerAct —
                // только ЗАКЛИНАНИЯ, без второй копии себя И с проверкой
                // применимости (иначе выбранное заклинание само могло быть
                // неиграбельным — «Ядро кометы» без цели в пустом поле — и
                // карта сжигала всю энергию вхолостую). __hpGate — защита от
                // рекурсии (в колоде «Горящие руны» → повтор → снова гейт)
                if (s.highPower) {
                    const selfId = cardIdOf(def);
                    const spent = B.eEnergy - Math.max(0, effCost(selfId, "e"));
                    const deep = A.__hpGate;
                    A.__hpGate = true;
                    let ok = false;
                    try {
                        ok = B.eDeck.some((id) => id !== selfId && CARDS[id]
                            && CARDS[id].type === "spell"
                            && (CARDS[id].cost || 0) === spent
                            && (deep || aiSpellPlayable(CARDS[id])));
                    } finally { A.__hpGate = deep; }
                    if (!ok) return false;
                }
                // «Проекция прошлого» (wt277, W81): жетонов эффекта на
                // поле боя нет ни у кого — применять нечего (вхолостую),
                // карту переводить зря
                if (s.projection
                    && !B.units.some((u) => u.frozen > 0 || u.protect > 0
                        || u.poison > 0 || u.venom > 0 || u.entangle > 0
                        || u.berserk > 0 || u.confused > 0 || u.ret > 0
                        || tagVal(u, "shotDmg") > 0
                        || tagVal(u, "counterSpike") > 0)
                    && !(B.delayed.p || []).length && !(B.delayed.e || []).length)
                    return false;
                // Карты ПРИЗЫВА (W411): «Эльф корней» (sg247), «Белый волк»
                // (gh252), «Огнелис»/«Огнемедведь» (sg249/250) — существо
                // встаёт в выбранную пустую клетку СВОЕЙ зоны призыва; нет
                // свободной клетки зоны — карту переводить зря (призыв некуда)
                if ((s.rootSummon || s.wolfSummon || s.summonPoints)
                    && !A.freeCells(A.deployRows("e")).length) return false;
                // «Рождение феникса» (sg244, W60 юзер): ИИ играет её ЧАЩЕ —
                // уже от 3 построек на поле (свои + чужие): жертв меньше
                // трёх — карта бесполезна, держим до подходящего поля
                // W144: порог стал ключом holdPhoenixBld (как в aiGroup)
                if (s.phoenix
                    && B.units.filter((v) => v.def.type === "building")
                        .length < (free ? 1 : AI_W.holdPhoenixBld))
                    return false;

                // «Огнедухи» (str336, W326): поле забито — призывать некуда
                if (s.fireSpirits && B.units.length >= 25) return false;
                // «Сборы в поход» (hon354, W429): нужен призыв в колоде и
                // пустая клетка поля боя (иначе первый шаг эффекта не состоится)
                if (s.honorMuster) {
                    if (B.units.length >= GRID * GRID) return false;
                    if (!B.eDeck.some((id) => CARDS[id] && CARDS[id].type === "unit"))
                        return false;
                }
                // «Горящая рукопись» (str337, W326): в руке ИИ нет другого
                // применимого заклинания ценой 4 или меньше — карту
                // переводить зря (кандидаты те же, что у burnScriptAct:
                // без «Горящих рун» и копий самой рукописи)
                if (s.burnScript) {
                    const selfId = cardIdOf(def);
                    if (!burnScriptCands("e", selfId)
                        .some((id) => aiSpellPlayable(CARDS[id]))) return false;
                }
                // «Древомощь» (sg243): есть своё существо и запас ≥2⚡ —
                // иначе карта зря (эффект = потраченная энергия)
                if (s.crushEnergy
                    && !((free || B.eEnergy >= 2)
                        && spellTargets(B.units.filter((v) => v.side === "e"
                            && v.def.type === "unit")).length)) return false;
                // «Царский совет» (tim230): снимать нечего — карту переводить зря
                if (s.trapSweep && !B.traps.p.length) return false;
                // «Силовой купол» (tim234): некому — есть своё существо или
                // постройка ещё БЕЗ купола, иначе карту переводить зря
                if (s.dome && !B.units.some((v) => v.side === "e" && !v.dome
                    && (v.def.type === "unit" || v.def.type === "building")))
                    return false;
                // «Ремонт» (tim239): есть своё существо/постройка ещё
                // БЕЗ метки, иначе карту переводить зря
                if (s.repair && !B.units.some((v) => v.side === "e" && !v.repair
                    && (v.def.type === "unit" || v.def.type === "building")))
                    return false;
                // «Перемена мест» (gh254, W65): нет пары «своё + чужое», где
                // чужое стоит БЛИЖЕ базы ИИ (выгодного обмена нет) — держим
                if (s.swap && (free ? B.units.length < 2
                    : !B.units.some((v) => v.side === "p" && B.units.some((w) =>
                        w.side === "e" && w.row < v.row)))) return false;
                // «Циклон» (gh256, W65): существ на поле нет — карту переводить зря
                if (s.cyclone && !B.units.some((v) => v.def.type === "unit"))
                    return false;
                // «Небо в стрелах» (gh258, W72): своих существ нет —
                // залп не в кого, карту переводить зря
                if (s.volley && !B.units.some((v) => v.side === "e"
                    && v.def.type === "unit")) return false;
                // «Огненный бич» (dstr291, W95): существ на поле нет —
                // цель («любое существо») не выбрать, карту переводить зря
                if (s.dropHand && !B.units.some((v) => v.def.type === "unit"))
                    return false;
                // «Игра в кости» (dstr292, W95; W260 — без цели): карта
                // призыва в сбросе (условие розыгрыша) и ЕЩЁ хотя бы одна
                // карта руки, кроме костей (сама кость скинуться не может)
                // — иначе пар нет, карту переводить зря
                if (s.dicePlay && !(unitsInDiscard("e").length
                    && B.eHand.some((id) => id !== cardIdOf(def))))
                    return false;
                // «Вихри магии» (hw261, W75): своего существа хотя бы с
                // одним своим эффектом нет — карта переводится зря (+0/+0)
                if (s.vortexBuff && !B.units.some((v) => v.side === "e"
                    && effCreature(v) && hwEffectCount(v) > 0)) return false;
                // «Воздушный щит» (hw263, W75): всем своим уже стоит —
                // повторный ничего не меняет
                if (s.airShield && !B.units.some((v) => v.side === "e"
                    && effCreature(v) && !v.airShield)) return false;
                const ownAny = () => spellTargets(B.units.filter((v) =>
                    v.side === "e" && v.def.type === "unit")).length > 0;
                if (s.sacrifice && !(free ? ownAny() : aiSacrificePick())) return false;
                // «Взрыв твари» (dec150) — есть своё существо с суммой ⚔+♥ 3+
                // (иначе карта переводится зря)
                if (s.beastBlast && !B.units.some((v) => v.side === "e"
                    && v.def.type === "unit"
                    && (free || (v.curAtk || 0) + (v.hp || 0) >= 3))) return false;
                // «Извлечение тьмы» (dec153) — жертва с суммой ⚔+♥ 6+ либо
                // жетон 4+ (меньше энергии с тела не берём)
                if (s.darkExtract && !B.units.some((v) => v.side === "e"
                    && v.def.type === "unit"
                    && (free || (v.curAtk || 0) + (v.hp || 0) >= 6
                        || (v.token && (v.curAtk || 0) + (v.hp || 0) >= 4)))) return false;
                // «Крах великана» (dec327) — есть существо игрока с уроном 4+
                // (слабее не цель: карта не разыгрывается) и жизни базы
                // хватает на плату 1♥ (при 1♥ ИИ не самоликвидируется)
                if (s.crushGiant && !(B.enemyBase >= 2
                    && spellTargets(B.units.filter((v) => v.side === "p"
                        && v.def.type === "unit" && v.curAtk > 3)).length))
                    return false;
                // «Землетрясение» (str10, W334/W335): саморозыгрыш по своей
                // базе (1 + бонус героя, W335) — не бьём, если своих жизней
                // ровно на саморозыгрыш или меньше и это НЕ добивание игрока
                // (тогда бой кончается раньше саморозыгрыша, урон по своей
                // базе не идёт)
                if (s.selfBaseDmg) {
                    const selfDmg = s.selfBaseDmg + heroSpellBonus(def, "e", false);
                    if (B.enemyBase <= selfDmg
                        && B.playerBase > s.baseDmg + heroSpellBonus(def, "e", false))
                        return false;
                }
                // «Сделка с бездной» (dec329): добор есть из чего брать, рука
                // не переполнена, базу ниже запаса (holdMoonKeep) не роняем;
                // скидка «жизни в этот ход уже терялись» даёт ещё одну карту
                if (s.abyssDeal) {
                    const disc = B.lifeLost && B.lifeLost.e ? 1 : 0;
                    if ((!free && B.eHand.length >= handMax("e"))
                        || (!B.eDeck.length && !B.eDiscard.length)
                        || B.enemyBase - AI_W.holdMoonKeep + disc < 1)
                        return false;
                }
                // «Тёмный контроль» (dec134) — есть чьё-то опасное существо
                // (угроза 4+): тряпку забирать не окупается даже со скидкой
                // W144: порог стал ключом holdMindThreat
                if (s.mindControl && !spellTargets(B.units.filter((v) =>
                    v.side === "p" && v.def.type === "unit"
                    && (free || aiThreat(v) >= AI_W.holdMindThreat))).length) return false;
                // «Выбор местности» (dec156) — среди верхних 6 колоды должна
                // быть постройка, иначе карте нечего принести
                if (s.terrainScout && !aiTopCards(Math.min(free ? 99 : s.terrainScout || 6,
                    B.eDeck.length)).some((m) =>
                    CARDS[m.id] && CARDS[m.id].type === "building")) return false;
                // «Кровавая луна» (dec160) — только при низкой энергии (1⚡ и
                // меньше) и запасе базы: ИИ оставляет себе минимум 2♥
                // W144: пороги стали ключами holdMoonMinE/holdMoonKeep
                if (s.bloodMoon
                    && !((free || B.eEnergy <= AI_W.holdMoonMinE)
                        && B.enemyBase - AI_W.holdMoonKeep >= 1)) return false;
                // «Стена костров» — ряд должен окупаться (не на своих, просил
                // юзер); всем рядам в убыток — карту держим до подходящего поля
                if (s.firewall && !free && aiFirewallRow() === null) return false;
                // «Испепеляющий луч» (hon180) — колонка должна окупаться,
                // иначе карту держим до подходящего поля
                if (s.columnDmg && !free && aiColumnPick(s.columnDmg) === null) return false;
                // «Луч света» (hon179) — нужно хоть одно своё существо под
                // лечение цели (лечение базы само по себе карту не тянет)
                if (s.healPlayer && !B.units.some((v) =>
                    v.side === "e" && v.def.type === "unit")) return false;
                // «Раскалённые обломки» — 6 энергии: нужны 2+ цели либо снос
                // ценного (убиваемое существо с уроном 3+)
                if (s.aoeDmg) {
                    const hits = B.units.filter((v) => v.side === "p");
                    if (free ? !hits.length : hits.length < 2 && !hits.some((v) =>
                        v.hp <= s.aoeDmg + altarBonus("e") && v.curAtk >= 3)) return false;
                }
                // «Рой светлячков» — 4⚡ за урон числом существ: играем при 2+ урона
                if (s.fireflies && spellHitDmg(def, "e") < (free ? 1 : 2)) return false;
                // «Выстрел стихией Роста» — без карт Роста в руке урона нет
                if (s.growthHand && spellHitDmg(def, "e") < 1) return false;
                // «Цветение кристаллов» — разгон: играется при 4+ картах в руке
                if (s.energyPerHand && B.eHand.length < (free ? 2 : 4)) return false;
                // «Круговорот энергии» (all323, W280): +1⚡ за каждую разную
                // стихию других карт в руке; меньше 2⚡ убыточно — придержим
                if (s.energyPerElemHand) {
                    const id323 = cardIdOf(def);
                    if (cardsElemCount(B.eHand,
                        B.eHand.includes(id323) ? id323 : null) < (free ? 1 : 2)) return false;
                }
                // «Все знания» (all324, W280): добор за стихии сброса —
                // пустой сброс (или без стихий) не окупает 2⚡
                if (s.drawPerElemDiscard) {
                    const id324 = cardIdOf(def);
                    if (cardsElemCount(B.eDiscard,
                        B.eHand.includes(id324) ? null : id324) < 1) return false;
                }
                // «Мозговой штурм» (tim206): полная смена руки +1 карта —
                // окупается от трёх карт в руке (W144: порог holdBrainHand)
                if (s.brainstorm && !free && B.eHand.length < AI_W.holdBrainHand) return false;
                // «Прорыв аномалий» (tim345, W378): без своих «Сдвига»/
                // «Возврата» урона нет — карту впустую не тратим
                if (s.anomalyBreak && anomalyValue("e") < 1) return false;
                // «Добыча кристаллов» (tim211) — W105 (юзер): держим, пока
                // суммарный «Сдвиг» ждущих меньше ТРЁХ — раньше карта не
                // окупается (энергия должна быть «за все сдвиги» сразу)
                if (s.crystalHarvest && !((B.delayed && B.delayed.e.length)
                    && B.delayed.e.reduce((a, e) => a + Math.max(0, e.left), 0)
                        >= (free ? 1 : 3)))
                    return false;
                // «Эксперименты» (wt271) — W105 (юзер): играем для
                // синхронизации «Сдвигов» (большой к меньшему — одновременный
                // приход) и прочих полезных пределов; бесполезный размен
                // метки карта не делает (план пуст — держим)
                if (s.target === "tagPick"
                    && !(free ? aiTagPicks().length : aiTagPickPlan())) return false;
                // «Управление временем» (tim223) — жетонов на поле нет вообще
                if (s.tokenShift && !aiTokenPick()) return false;
                // «Посох-реликвия» (wis304): нужно своё существо без посоха
                if (s.staffRelic && !B.units.some((v) => v.side === "e"
                    && v.def.type === "unit" && !v.staffRelic)) return false;
                // «Заслуженный урок» (wis344, W346): нужно своё существо
                // без «Прозрения», иначе карта уйдёт впустую
                if (s.insight && !spellTargets(B.units.filter((v) => v.side === "e"
                    && v.def.type === "unit" && !v.insight)).length) return false;
                // «Массовый психоз» (wis342, W346): играем, когда у противника
                // есть что снимать (иначе 6⚡ за +0); порог — 3 свойства/эффекта
                if (s.massPurge) {
                    const total = B.units.filter((v) => v.side === "p"
                        && (v.def.type === "unit" || v.def.type === "building"))
                        .reduce((a, v) => a + countProps(v), 0);
                    if (total < (free ? 1 : 3)) return false;
                }
                // «Поток маны» — без своих ловушек энергии не даёт
                if (s.energyPerTrap && !B.traps.e.length) return false;
                // «Нехватка воздуха» — нужен хоть один урон у существ игрока
                if (s.debuffEnemyAtkAll && !B.units.some((v) =>
                    v.side === "p" && v.def.type === "unit" && v.curAtk > 0)) return false;
                // «Атака духами волков» — нужен стрелок, чья линия не бьёт своих
                if (s.wolfVolley && !(free ? ownAny() : aiWolfPick())) return false;
                // «Круговая атака» — своё существо впритык к врагу, и урон по
                // чужим должен окупать урон по своим (просил юзер: аккуратно)
                if (s.nova && !(free ? ownAny() : aiNovaPick())) return false;
                // «Ледяной удар» — нужен вражеский сосед-существо и выгодный размен
                if (s.iceStrike && !free && !aiIceStrikeTarget()) return false;
                // «Культ кочерыжки»/«Толпа скелетов» (W107, юзер): цель —
                // пустая клетка в ближних к базе ИИ двух рядах; нет такой —
                // карта висит в руке (каст в полный ряд сжёг бы 7⚡ впустую)
                if ((s.cultRow || s.skeletonCrowd)
                    && !nearBaseRows("e").some((r) => {
                        for (let c = 0; c < GRID; c++) if (!unitAt(c, r)) return true;
                        return false;
                    })) return false;
                // «Поднять стяги!» — окупается при двух и более своих существах
                if (s.buffAllAtk
                    && B.units.filter((v) => v.side === "e" && v.def.type === "unit").length
                        < (free ? 1 : 2)) return false;
                // «Ковка оружия» (tim208) — W105 (юзер): держим карту, пока
                // в этот ход не пришло хотя бы ДВОЕ своих существ — на
                // одном пришедшем +3⚔ (W363) не окупают карту и ход
                if (s.forge && !free
                    && B.units.filter((v) => v.side === "e"
                        && v.def.type === "unit"
                        && v.bornTurn === B.turnNo).length < 2) return false;
                // «Снабжение» (hon170) — выравнивание статов: играем, если
                // хотя бы одно своё существо выигрывает (⚔ ≠ ♥)
                if (s.rebalance && !B.units.some((v) => v.side === "e"
                    && v.def.type === "unit" && v.curAtk !== v.hp)) return false;
                // «Плен» (hon197) — карта призыва у игрока уже проверена
                // гейтом applySpellPInner-зеркала; ИИ-гейт: не жжём 1⚡ ради
                // жетона/мелочи — удаляемое должно стоить 3+ энергии
                // W144: порог стал ключом holdCaptivateCost
                if (s.captivate) {
                    const units = B.hand.filter((id) => cardIsSummon(id));
                    if (free ? !B.hand.length : !units.some((id) => (CARDS[id].cost || 0)
                            >= AI_W.holdCaptivateCost
                        || CARDS[id].rarity === "epic")) return false;
                }
                // «Воскрешение» (hon200) — в сбросе должна быть карта
                // призыва (не под «Ловушкой-пузырём») и пустая клетка призыва
                if (s.resurrect && !B.eDiscard.some((id) => CARDS[id]
                    && CARDS[id].type === "unit" && !bubbleBlocked("e", id)
                    && aiUnitSpot(CARDS[id]))) return false;
                // «Обряд перемен» (tim307) — нужно своё существо для возврата
                // и карта существа в сбросе для призыва
                if (s.ritualTrade
                    && !spellTargets(B.units.filter((v) => v.side === "e"
                        && v.def.type === "unit")).length) return false;
                if (s.ritualTrade && !B.eDiscard.some((id) => CARDS[id]
                    && CARDS[id].type === "unit" && !bubbleBlocked("e", id)))
                    return false;
                // «Наделение контрударом» (hon335) — нужно своё существо
                // без этой метки, иначе карта уйдёт впустую
                if (s.counterStrike && !spellTargets(B.units.filter((v) =>
                    v.side === "e" && v.def.type === "unit"
                    && !v.counterStrike)).length) return false;
                // «Аура света» (hon199) — своё существо с соседом-врагом,
                // иначе свету некого жечь
                if (s.lightAura && !B.units.some((v) => v.side === "e"
                    && v.def.type === "unit" && (free ? !v.lightAura : B.units.some((w) =>
                        w.side !== "e" && w.def.type === "unit"
                        && Math.abs(w.col - v.col) + Math.abs(w.row - v.row) === 1)))) return false;
                // «Бросок валуна» — метатель с уроном 3+ либо добивание базы;
                // слабым метателем карту не переводим — держим для сильного
                // из колоды (просил юзер: часть комбы в руке ждёт пару)
                if (s.baseHit) {
                    const throwers = spellTargets(B.units.filter((v) => v.side === "e"
                        && v.def.type === "unit"));
                    if (!throwers.some((v) => v.curAtk >= (free ? 1 : 3)
                        || v.curAtk >= B.playerBase)) return false;
                }
                // «Вандализм» (str352, W425): нужно своё существо и вражеская
                // постройка; запасной ИИ не жжёт карту впустую слабым ударом
                if (s.buildingStrike) {
                    const own = spellTargets(B.units.filter((v) => v.side === "e"
                        && v.def.type === "unit"));
                    const blds = B.units.filter((v) => v.side === "p"
                        && v.def.type === "building");
                    if (!own.length || !blds.length) return false;
                    if (!free && !own.some((v) => v.curAtk >= 2
                        || blds.some((b) => b.hp <= v.curAtk))) return false;
                }
                // «Двойная атака» — берсерк платит жизнь за удар: вешаем
                // на сильного (3+ урона) и крепкого (3+ жизней), либо на уже
                // стоящего у базы врага (ряд 3+ — следующий марш в базу)
                // W144: пороги стали ключами holdBerserkAtk/holdBerserkRow
                if (s.berserk && !spellTargets(B.units.filter((v) => v.side === "e"
                    && v.def.type === "unit"
                    && (free || (v.curAtk >= AI_W.holdBerserkAtk && v.hp >= AI_W.holdBerserkAtk)
                        || (v.row >= AI_W.holdBerserkRow && v.curAtk >= 2)))).length) return false;
                // «Запутать руны» — сброс обеих рук: играем, только если у
                // игрока карт больше, чем останется у нас после розыгрыша
                if (s.discardHandDraw && !free
                    && B.hand.length <= B.eHand.length - 1) return false;
                // добор-заклинание — тоже трата энергии; гасим только при полной руке
                // (предел руки — только в конце хода: мозг это считает сам)
                if (s.draw && !free && B.eHand.length >= handMax("e")) return false;
                // огнешар при энергии 1..2 почти пуст (урон 0..1) — копим дальше
                // W144: порог стал ключом holdFireballE
                if (s.drainAll && !free && B.eEnergy < AI_W.holdFireballE) return false;
                // W175 (юзер: «Огнешар тратит всю энергию на одну цель»):
                // слив энергии оправдан только ДОБИВАНИЕМ, чья угроза
                // окупает переплату (overkill × fireballOverK). Без цели
                // карта сжигала бы всю энергию впустую — держим. Купол
                // (dome) режет урон до 1 — такую цель не берём.
                if (s.drainAll && !free) {
                    const targets = aiDmgTargets(def);
                    let worth = false;
                    for (const v of targets) {
                        if (v.dome) continue;
                        const dmg = aiDmgFor(def, v, false, false);
                        if (dmg < v.hp) continue; // не добивает — только сожжёт ⚡
                        const over = dmg - v.hp; // лишний урон = потерянная энергия
                        const val = aiThreat(v) + (v.def.type === "building"
                            ? aiDangerBld(v.def) * AI_W.tDangerBld : 0);
                        if (val >= over * AI_W.fireballOverK) { worth = true; break; }
                    }
                    if (!worth) return false;
                }
                // «Гроза»: после оплаты цены должен остаться хотя бы 1⚡ удара
                // и хоть одна цель у игрока (иначе энергия сгорит впустую)
                if (s.stormAll && (B.eEnergy - effCost(cardIdOf(def), "e") < 1
                    || !aiDmgTargets(def).length)) return false;
                // «Поиск рун»: в верхних картах колоды должно быть заклинание
                if (s.search && !B.eDeck.slice(free ? 0 : -s.search)
                    .some((id) => CARDS[id] && CARDS[id].type === "spell")) return false;
                // «Рунное гадание»: в верхних картах колоды должен быть призыв
                if (s.searchUnit && !B.eDeck.slice(free ? 0 : -s.searchUnit)
                    .some((id) => CARDS[id] && CARDS[id].type === "unit")) return false;
                // «Поиск знаний»: брать нечего, если колода пуста
                if (s.seek && !B.eDeck.length) return false;
                // «Поиск во времени» (tim217): в верхних картах колоды должна
                // быть карта со «Сдвигом» или «Возвратом» — иначе эффект пуст
                if (s.timeSearch && !B.eDeck.slice(free ? 0 : -s.timeSearch)
                    .some((id) => { const d = CARDS[id];
                        return d && (d.delay || d.returnN); })) return false;
                // «Гримуар инея»: смотреть нечего, если колода пуста
                if (s.grim && !B.eDeck.length) return false;
                // «Природная мощь»: есть свой крепыш (3+ жизни) — иначе +1 урона
                // за энергию и карту не окупается
                if (s.buffAtkByHp && !spellTargets(B.units.filter((v) => v.side === "e"
                    && v.def.type === "unit" && (free || v.hp >= 3))).length) return false;
                // «Извлечение духа» — окупается, когда у цели 2+ свойств
                if (s.purge && !spellTargets(B.units.filter((v) => v.side === "p"))
                    .some((v) => countProps(v) >= (free ? 1 : 2))) return false;
                // «Похищение энергии» — крадём 2⚡, окупается при 2+⚡ у игрока
                if (s.stealEnergy && B.energy < (free ? 1 : s.stealEnergy)) return false;
                // «Варка зелий» — в сбросах (своём или чужом) должно быть
                // заклинание, которое стоит тащить (саму Варку ИИ не берёт)
                if (s.discardPick && !spellsInDiscard("e").concat(spellsInDiscard("p"))
                    .some((id) => id !== "grw23")) return false;
                // «Пробой савана» (dec319) — ИИ бьёт по руке ИГРОКА: пуста —
                // карта впустую (свою руку ИИ не режет)
                if (s.shroudBreak && !B.hand.length) return false;
                // «Экипировка духов» (dec320) — нужен хотя бы один Призрак
                // на поле (иначе ±0); своё существо под бафф — общий гейт
                // anyUnit ниже
                if (s.ghostGear && !ghostCount()) return false;
                // «Поднятие мёртвых» — в своём сбросе должно быть существо
                if (s.raiseDead && !unitsInDiscard("e").length) return false;
                // «Пытка разума» — сбрасывать нечего, если рука игрока пуста
                // (свою ИИ не режет); W143: dscSelfOn — в себя и при пустой
                // руке врага, если приёмники делают сброс выгодным
                if (s.mindTorture && !B.hand.length
                    && !(AI_W.dscSelfOn && B.eHand.length
                        && aiDiscardExp("e", s.mindTorture) > 0)) return false;
                // «Запретные знания» (dec130) — ИИ берёт карты СЕБЕ, теряя
                // 2♥ базы: играем только со здоровой базой (5+♥) и не
                // пустой колодой (иначе тратим энергию вхолостую)
                // W144: порог стал ключом holdForbiddenHp
                if (s.forbidden && (B.enemyBase <= (free ? s.forbidden.dmg : AI_W.holdForbiddenHp)
                    || !B.eDeck.length)) return false;
                // «Негативный поток» — нужна цель: существо или добивание базы
                if (s.target === "anyUnitOrFoe"
                    && !spellTargets(B.units.filter((v) => v.def.type === "unit")).length
                    && B.playerBase > s.dmg) return false;
                // «Метка некроманта» (dec137) — вешаем на своё крепкое
                // существо (2+♥): метка на тряпку 0/1 не окупается
                if (s.exhumingMark && !spellTargets(B.units.filter((v) => v.side === "e"
                    && v.def.type === "unit" && (free || v.hp >= 2))).length) return false;
                // «Раскопки» — W105 (юзер): ИИ ПЕРЕЗАГРУЖАЕТ важную раненую
                // постройку (убрал в сброс — поставил заново с полными
                // жизнями): нужна опасная постройка (aiDangerBld > 0),
                // потерявшая 2+♥, и в сбросе ТА ЖЕ или более дорогая
                // постройка. Прежний сценарий остаётся: обмен худшей своей
                // на постройку сброса ДОРОЖЕ (апгрейд)
                if (s.excavate) {
                    const own = B.units.filter((v) => v.side === "e" && v.def.type === "building");
                    const back = B.eDiscard.filter((id) => CARDS[id] && CARDS[id].type === "building");
                    if (!own.length || !back.length) return false;
                    if (free) return true;
                    const fullHp = (v) => (CARDS[cardIdOf(v.def)] || { hp: 0 }).hp;
                    // W144: порог перезагрузки стал ключом holdExcavateHp
                    const reload = own.some((v) =>
                        aiDangerBld(v.def) > 0
                        && fullHp(v) - v.hp >= AI_W.holdExcavateHp
                        && back.some((id) => id === cardIdOf(v.def)
                            || CARDS[id].cost >= v.def.cost));
                    if (reload) return true;
                    const worst = own.slice().sort((a, b) =>
                        (a.def.cost - b.def.cost) || (a.hp - b.hp))[0];
                    if (!back.some((id) => CARDS[id].cost > worst.def.cost)) return false;
                }
                // «Защитный кокон» — есть кому защищать и есть от кого: игрок
                // ходит первым, поэтому кокон на своего под удар реально спасает
                if (s.cocoon) {
                    const own = spellTargets(B.units.filter((v) => v.side === "e"
                        && v.def.type === "unit"));
                    const threat = own.some((v) => {
                        const a = unitAt(v.col, v.row + 1);
                        return a && a.side === "p" && a.def.type === "unit" && a.curAtk >= 2;
                    });
                    if (!own.length || (!threat && !free)) return false;
                }
                // «Глубокое путешествие»: в верхних картах колоды должен быть призыв
                if (s.journey && !B.eDeck.slice(free ? 0 : -Math.min(s.journey, B.eDeck.length))
                    .some((id) => CARDS[id] && CARDS[id].type === "unit")) return false;
                // «Смыв» — есть существо игрока (желательно не токен);
                // «Защита от заклинаний» отсеяна общим фильтром целей
                if (s.bounce && !spellTargets(B.units.filter((v) => v.side === "p"
                    && v.def.type === "unit")).length) return false;
                // «Рой ледо-пикси» — 4⚡ за 5 тел 1/1: держим, пока на поле
                // есть хотя бы 3 свободные клетки (иначе призыв почти пуст)
                if (s.iceSwarm && GRID * GRID - B.units.length < (free ? 1 : 3)) return false;
                // «Молебен» — нечего призывать, если поле забито целиком
                if (s.laySummon && GRID * GRID - B.units.length < 1) return false;
                // «Слабость» — есть чей-то урон, который стоит снять
                if (s.debuffAtk && !spellTargets(B.units.filter((v) => v.side === "p"
                    && v.def.type === "unit" && v.curAtk > 0)).length) return false;
                // «Гидроудар» — есть чьё-то существо: урон 1 и сдвиг к базе
                if (s.hydroPunch && !spellTargets(B.units.filter((v) => v.side === "p"
                    && v.def.type === "unit")).length) return false;
                // усиление/очарование — только если есть своё существо под него
                // (огонь не дублируем; яд складывается — его можно докинуть);
                // «Смыв»/«Слабость»/«Ледяной удар»/«Гидроудар»/«Трупный яд»/
                // «Разложение» целятся в ИГРОКА — этот гейт их не касается
                if (s.target === "anyUnit" && !s.bounce && !s.debuffAtk && !s.iceStrike
                    && !s.hydroPunch && !s.poison && !s.destroy && !s.rot
                    && !s.transformPack && !s.stealEffect && !s.crushGiant
                    && !spellTargets(B.units.filter((v) => v.side === "e"
                        && v.def.type === "unit"
                        && (!s.enchantFire || !v.enchantFire))).length) return false;
                // «Некроз» (nec286, W83) — есть существо игрока без метки
                if (s.rot && !spellTargets(B.units.filter((v) => v.side === "p"
                    && v.def.type === "unit" && !v.rot)).length) return false;
                // «Трансформа» (nec289, W84) — есть своё существо
                if (s.transformPack && !spellTargets(B.units.filter((v) => v.side === "e"
                    && v.def.type === "unit")).length) return false;
                // «Извлечение функции» (nec290, W84) — есть существо игрока
                // с эффектами и БЕЗ своих соседей-существ (изъятие не
                // возвращается врагу же)
                if (s.stealEffect && !B.units.some((v) => v.side === "p"
                    && v.def.type === "unit" && pickStealEffect(v)
                    && (free || !B.units.some((o) => o !== v && o.side === "p"
                        && effCreature(o)
                        && Math.abs(o.col - v.col)
                        + Math.abs(o.row - v.row) === 1)))) return false;
                // «Некро-наросты» (nec288, W84) — есть объект с соседом-игроком
                // (ЛЮБОЙ стороны: нарост на p-объект бьёт его же соседей)
                if (s.necroGrow && !B.units.some((v) => B.units.some((o) =>
                    o.side === "p" && Math.abs(o.col - v.col)
                    + Math.abs(o.row - v.row) === 1))) return false;
                // «Трупный яд» (dec144)/«Разложение» (dec145) — есть существо
                // игрока (сброс «Разложения» при пустой руке просто не
                // срабатывает — уничтожение остаётся)
                if ((s.poison || s.destroy) && !spellTargets(B.units.filter((v) => v.side === "p"
                    && v.def.type === "unit")).length) return false;
                // дротик/варево/огнешар — только если есть цель. W288 (баг
                // юзера): чистому урону нужна ДОБИВАЕМАЯ цель (иначе карта
                // уходила в пустоту: гейт пускал, а aiDmgTargetPick возвращал
                // null и эффект молчал); карте с контролем/сдвигом (заморозка
                // «Ядра кометы») хватает любой цели — нелетальный удар она
                // отыгрывает (nl в aiDmgTargetPick). W288b: «строгое» правило
                // заменено гибкой политикой — нелетальный удар проходит, если
                // его выгода дотянула до nlDmgHoldK (policy=true)
                if (s.target === "anyUnitDmg") {
                    const tg = aiDmgTargets(def);
                    if (!tg.length) return false;
                    if (!free && !aiCtlRider(s)
                        && !aiDmgTargetPick(def, tg, false, false, false, true))
                        return false;
                }
                // «Лавовое цунами» (str311, W234): без своих существ урона
                // нет; если бить некого (нет вражеских объектов и база не
                // добивается) — карту держим
                if (s.lavaTsunami) {
                    const own = B.units.filter((v) => v.side === "e"
                        && v.def.type === "unit" && B.units.includes(v)).length;
                    if (!own) return false;
                    if (!B.units.some((v) => v.side === "p" && B.units.includes(v))
                        && B.playerBase > own) return false;
                }
                // «Гоблинская тату» (dstr296, W100) — своего существа нет:
                // метку «Призыва» вешать не на кого
                if (s.summonMark && !B.units.some((v) => v.side === "e"
                    && v.def.type === "unit" && effCreature(v))) return false;
                // «Залпы со стен» (hon315, W236): залпов не больше цены
                // (1 урон за ⚡) — слабее карты; W247: цена 2⚡ — ждём
                // постройку с 3+♥ (было 2+♥ при 1⚡)
                if (s.wallVolley && !B.units.some((v) => v.side === "e"
                    && v.def.type === "building" && spellAimable(v)
                    && (free || v.hp >= 3))) return false;
                // «Ожившая стена» (hon316, W236): Элементаль 1/1–2/2 за
                // постройку — не окупается; ждём 3+♥ (и цель без вара)
                if (s.livingWall && !B.units.some((v) => v.side === "e"
                    && v.def.type === "building" && spellAimable(v)
                    && (free || v.hp >= 3))) return false;
                // «Гнев предков» (hon317, W236): без своих построек или
                // без врага по соседству (верт/гориз) — только +2♥ за 2⚡,
                // карту держим
                if (s.ancestorWrath) {
                    const own = B.units.filter((v) => v.side === "e"
                        && v.def.type === "building" && B.units.includes(v));
                    if (!own.length) return false;
                    const hit = own.some((b) => B.units.some((v) =>
                        v.side !== "e" && B.units.includes(v)
                        && Math.abs(v.col - b.col)
                        + Math.abs(v.row - b.row) === 1));
                    if (!hit && !free) return false;
                }
                return true;
            };
            // ── Общая «сила карты» для поиска/варки/путешествия ───────────────
            // Раньше ИИ брал САМУЮ ВЕРХНЮЮ карту (или случайную), хотя правила
            // позволяют выбрать из верхних N. Теперь выбираем лучшую по вкладу:
            // статы/ауры у существ, урон/усиление/движки у заклинаний.
            // «Поиск рун»/«Варка зелий»: из доступных заклинаний — лучшее по
            // силе, с бонусом за играбельность прямо сейчас.
            A.aiSearchSpell = function aiSearchSpell(n) {
                if (n > 0 && B.eDeck.length) deckLooked("e"); // «Ученик эльфов»
                let best = null, bestScore = -Infinity;
                for (const x of aiTopCards(n)) {
                    const d = CARDS[x.id];
                    if (!d || d.type !== "spell") continue;
                    let sc = aiCardPower(d);
                    if (aiSpellPlayable(d)) sc += 1.5;
                    if (sc > bestScore) { bestScore = sc; best = x; }
                }
                return best;
            };
            // «Рунное гадание»: из верхних призывов — лучший для текущего поля.
            // «Рунное гадание»: из верхних призывов — лучший для текущего поля.
            A.aiSearchUnit = function aiSearchUnit(n) {
                if (n > 0 && B.eDeck.length) deckLooked("e"); // «Ученик эльфов»
                let best = null, bestScore = -Infinity;
                const animals = B.units.filter((v) => v.side === "e"
                    && v.def.type === "unit" && v.def.creature === "animal").length;
                for (const x of aiTopCards(n)) {
                    const d = CARDS[x.id];
                    if (!d || d.type !== "unit") continue;
                    let sc = aiCardPower(d);
                    if (d.keeperScale) sc += animals * 0.35;
                    if (d.energyToStats) sc += Math.max(0, B.eEnergy - 1) * 0.2;
                    if (d.leaderAura && B.eHand.some((id) => isGoblin(CARDS[id]))) sc += 0.6;
                    if (sc > bestScore) { bestScore = sc; best = x; }
                }
                return best;
            };
            // «Глубокое путешествие»: 1 призыв из верхних N — берём лучший,
            // а не случайный. Если места на поле нет, карта хоть в руку.
            // «Глубокое путешествие»: 1 призыв из верхних N — берём лучший,
            // а не случайный. Если места на поле нет, карта хоть в руку.
            A.aiSummonPick = function aiSummonPick(n, allow = null) {
                if (n > 0 && B.eDeck.length) deckLooked("e"); // «Ученик эльфов»
                let best = null, bestScore = -Infinity;
                const animals = B.units.filter((v) => v.side === "e"
                    && v.def.type === "unit" && v.def.creature === "animal").length;
                for (const x of aiTopCards(n)) {
                    const d = CARDS[x.id];
                    if (!d || d.type !== "unit") continue;
                    if (allow && !allow(x.id)) continue; // «Ловушка-пузырь» (wis119)
                    let sc = aiCardPower(d);
                    if (d.keeperScale) sc += animals * 0.35;
                    if (d.energyToStats) sc += Math.max(0, B.eEnergy - 1) * 0.2;
                    if (!aiUnitSpot(d)) sc -= 30; // поле забито — не выбираем
                    if (sc > bestScore) { bestScore = sc; best = x; }
                }
                return best;
            };
            // Повторять «Горящими рунами» стоит МОЩНОЕ: по базе, по площади,
            // стену костров, жертву, огнешар, волков или урон 2+. Усиление или
            // добор повторять — перевод карты: руны держим, пока не выйдет пара.
            // Повторять «Горящими рунами» стоит МОЩНОЕ: по базе, по площади,
            // стену костров, жертву, огнешар, волков или урон 2+. Усиление или
            // добор повторять — перевод карты: руны держим, пока не выйдет пара.
            A.aiReplayWorth = function aiReplayWorth(id) {
                const d = CARDS[id], s = d && d.spell;
                if (!s) return false;
                return !!(s.aoeDmg || s.baseDmg || s.firewall || s.sacrifice
                    || s.drainAll || s.fireflies || s.growthHand
                    || s.wolfVolley || s.nova || s.baseHit || s.buildingStrike || s.iceStrike
                    || s.iceSwarm || s.wallVolley || s.ancestorWrath
                    || s.massPurge || s.anomalyBreak || s.honorMuster
                    // dec327: повтор осмыслен, только пока на поле есть
                    // существо игрока с уроном 4+ (иначе эффект вхолостую)
                    || (s.crushGiant && B && B.units.some((u) => u.side === "p"
                        && u.def.type === "unit" && u.curAtk > 3))
                    || (s.dmg || 0) + altarBonus("e") >= AI_W.panelReplayMinDmg);
            };
            // Есть ли смысл повторять последнее заклинание («Горящие руны»):
            // оно есть, это не сами руны, оно достойно повтора и применимо
            // Есть ли смысл повторять последнее заклинание («Горящие руны»):
            // оно есть, это не сами руны, оно достойно повтора и применимо
            A.aiReplayOk = function aiReplayOk() {
                const last = B.lastSpell.e;
                if (!last || last === "str25") return false;
                const def = CARDS[last];
                return !!def && def.type === "spell" && aiReplayWorth(last)
                    && aiSpellPlayable(def, true);
            };
            // Эффект заклинания врага — один код для прямого розыгрыша и для
            // повтора «Горящими рунами» (там эффект последнего заклинания,
            // free=true — цена повтора не вычитается из урона). focus —
            // приоритетная цель руны-ловушки: если заклинание умеет целиться
            // в это существо, бьёт именно его (просил юзер).
            // Скидка «Заклятого древоброда» (grw37): если целью вышел он,
            // aiPlay платит на 1 энергию меньше (флаг ставится здесь).
            A.castTargetOff = 0;
            // Флаг spellCasting на всё разрешение заклинания: damageUnit в
            // это время не наносит урон существам с «Защитой от заклинаний»
            // (u.spellWard, просил юзер)
        }
    };
})();
