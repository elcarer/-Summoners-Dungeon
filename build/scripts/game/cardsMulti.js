// МУЛЬТИЦВЕТНЫЕ карты (Сила+Рост «Рыжий лес», Рост+Честь «Белая пуща») —
// данные. Часть cardsData.js (см. cardsStrength.js).
(function () {
    globalThis.GAME_CARDS_MULTI = {
        // ── МУЛЬТИЦВЕТ «Сила + Рост» (W54, спека юзера): карты 241–242,
        // встречаются только в мультицветном подземелье «Рыжий лес»
        // (cave "sgr"). elem "strGro" — собственная мульти-стихия (рубашка
        // card_multi_back.png, цвет «рыжего леса»); multi — обе родные
        // стихии (правило колод и «Ярость природы» читают его)
        // «Эльф огня» (sg241): Эльф 2/1 — после призыва наносит 2 раза
        // по 1 урону случайным соседним (верт/гориз) существам противника
        sg241: { type: "unit", cost: 3, atk: 2, hp: 1, speed: 1,
                 creature: "elf",
                 sheet: "elf", // W60 (юзер): был лист гоблина — лист стихии по умолчанию
                 subtype: "elf", // подтип — по спеке юзера (существо Эльфа)
                 fireSnipe: 2,
                 rarity: "common", elem: "strGro",
                 multi: ["strength", "growth"],
                 color: 0xc86a3e, img: "strength_growth/241" },
        // «Проросший огр» (sg242): Гоблин 3/3 — после своей атаки получает
        // +2 к урону и +2 к жизням (growOnAttack)
        sg242: { type: "unit", cost: 5, atk: 3, hp: 3, speed: 1,
                 creature: "goblin",
                 subtype: "goblin", // подтип — по спеке юзера (существо Гоблина)
                 growOnAttack: 2,
                 rarity: "common", elem: "strGro",
                 multi: ["strength", "growth"],
                 color: 0x8a6a3e, img: "strength_growth/242" },
        // ── W55 (спека юзера): карты 243–246, тоже только «Рыжий лес» ─────
        // «Древомощь» (sg243): заклинание — потратить ВСЮ оставшуюся
        // энергию, цель получает «Сокрушение» и +к урону/жизням по числу
        // потраченной энергии (crushEnergy — обработка в arenaActions/
        // aiSpells; флаг u.crushGrant читает crushHit в arenaCombat)
        sg243: { type: "spell", cost: 1,
                 spell: { target: "anyUnit", crushEnergy: true },
                 kind: "buff", // тип эффекта — по спеке юзера
                 rarity: "common", elem: "strGro",
                 multi: ["strength", "growth"],
                 color: 0xc8873e, img: "strength_growth/243" },
        // «Рождение феникса» (sg244): уничтожить ВСЕ постройки, в
        // случайной пустой клетке появляется Элементаль с «Полётом» и
        // ⚔/♥ = числу уничтоженных построек (phoenix — phoenixRise в
        // arenaActions, жетон sgrElem)
        sg244: { type: "spell", cost: 5,
                 spell: { target: "none", phoenix: true },
                 kind: "summon", // тип эффекта — по спеке юзера
                 rarity: "rare", elem: "strGro",
                 multi: ["strength", "growth"],
                 color: 0xd8824e, img: "strength_growth/244" },
        // «Горящие рунокамни» (sg245): постройка 0/5 — умирая, наносит
        // всем СУЩЕСТВАМ противника и его базе урон = числу заклинаний
        // в сбросе владельца (runeBurn — killUnit в arenaDamage)
        sg245: { type: "building", cost: 3, atk: 0, hp: 5, runeBurn: true,
                 rarity: "epic", elem: "strGro",
                 multi: ["strength", "growth"],
                 color: 0xb8652e, img: "strength_growth/245" },
        // «Закат перворожденных» (sg246): постройка 0/2 — после розыгрыша
        // 6 верхних карт своей колоды в сброс; за каждое сброшенное
        // заклинание соседние (верт/гориз) существа получают −1 к урону
        // (sunsetMill — addUnit в arenaBoard); W357 (юзер): 1⚡ → 2⚡
        sg246: { type: "building", cost: 2, atk: 0, hp: 2, sunsetMill: 6,
                 rarity: "rare", elem: "strGro",
                 multi: ["strength", "growth"],
                 color: 0x8f7a52, img: "strength_growth/246" },
        // Элементаль из «Рождения феникса» (sg244) — служебная карта без
        // лица, как icePixie/skel: спавнится только заклинанием. Статы
        // (= числу уничтоженных построек) ставит phoenixRise поверх базы
        // 1/1. ЖЕТОН БЕЗ multi: «Ярость природы» бьёт при РОЗЫГРЫШЕ карт,
        // а не при призыве жетона — multiFury читает def.multi
        sgrElem: { type: "unit", cost: 1, atk: 1, hp: 1, speed: 1,
                   creature: "goblin", sheet: "air_el", ability: "flyOver",
                   subtype: "elemental", // подтип — по спеке юзера (Элементаль)
                   rarity: "common", elem: "strGro",
                   color: 0xd8824e },
        // ── W56 (спека юзера): карта 247, тоже только «Рыжий лес» ──────────
        // «Эльф корней» (sg247): карта ПРИЗЫВА — Эльф 1/1 (жетон sgrRootElf)
        // в выбранную пустую клетку своей зоны призыва (target summonCell —
        // как обычный призыв; W411). Способность жетона rootGrab: после
        // приезда случайное вражеское существо получает «Опутывание 1»
        // (summonRootElf — arenaSummons)
        sg247: { type: "spell", cost: 1,
                 spell: { target: "summonCell", summonToken: "sgrRootElf",
                          rootSummon: true },
                 kind: "summon", // тип эффекта — по спеке юзера
                 // на лице карты и в спеке юзера тип «Призыв» (ID 247),
                 // а не «Заклинание»: фильтр типа коллекции читает faceType
                 faceType: "unit",
                 subtype: "elf", // подтип призываемого — по спеке юзера (Эльф)
                 rarity: "common", elem: "strGro",
                 multi: ["strength", "growth"],
                 color: 0x6f8a4e, img: "strength_growth/247" },
        // Эльф корней из «Эльфа корней» (sg247) — служебная карта без
        // лица, как icePixie/skel: спавнится только заклинанием. rootGrab —
        // «Опутывание N» случайному вражескому существу после приезда.
        // ЖЕТОН БЕЗ multi: «Ярость природы» бьёт при РОЗЫГРЫШЕ карт,
        // а не при призыве жетона — multiFury читает def.multi
        sgrRootElf: { type: "unit", cost: 1, atk: 1, hp: 1, speed: 1,
                      creature: "elf", sheet: "elf", // W60: лист эльфа, не гоблина
                      rootGrab: 1,
                      subtype: "elf", // подтип — по спеке юзера (Эльф)
                      rarity: "common", elem: "strGro",
                      color: 0x6f8a4e },
        // ── W57 (спека юзера): карты 248–250, тоже только «Рыжий лес» ──────
        // «Лужи магмы» (sg248): ловушка на пустую клетку — существо,
        // оказавшееся на ней перемещением/призывом, получает 1 урон;
        // выжило — ловушка НЕ исчезает, а переезжает в случайную пустую
        // клетку поля (magmaPool/relocateMagma — arenaTraps)
        sg248: { type: "trap", cost: 2,
                 trap: { event: "onCell", effect: "magmaPool", amount: 1 },
                 kind: "damage", // тип эффекта — по спеке юзера (Нанесение урона)
                 rarity: "rare", elem: "strGro",
                 multi: ["strength", "growth"],
                 color: 0xb06a3e, img: "strength_growth/248" },
        // «Огнелис» (sg249): карта ПРИЗЫВА — Животное (жетон sgrFox) в
        // выбранную пустую клетку своей зоны призыва (target summonCell —
        // как обычный призыв; W411); после призыва игрок распределяет
        // 7 очков характеристик между уроном и жизнями (панель
        // openSplitPanel — arenaPanels; ИИ — авто поровну)
        sg249: { type: "spell", cost: 3,
                 spell: { target: "summonCell", summonPoints: 7, summonToken: "sgrFox" },
                 kind: "summon", // тип эффекта — по спеке юзера
                 faceType: "unit", // на лице карты «Призыв» (ID 249)
                 subtype: "animal", // подтип призываемого — по спеке юзера (Животное)
                 rarity: "epic", elem: "strGro",
                 multi: ["strength", "growth"],
                 color: 0xd8824e, img: "strength_growth/249" },
        // «Огнемедведь» (sg250): то же, что «Огнелис», но 9 очков и жетон
        // sgrBear (лист медведя)
        sg250: { type: "spell", cost: 4,
                 spell: { target: "summonCell", summonPoints: 9, summonToken: "sgrBear" },
                 kind: "summon", // тип эффекта — по спеке юзера
                 faceType: "unit", // на лице карты «Призыв» (ID 250)
                 subtype: "animal", // подтип призываемого — по спеке юзера (Животное)
                 rarity: "epic", elem: "strGro",
                 multi: ["strength", "growth"],
                 color: 0xc4763e, img: "strength_growth/250" },
        // Огнелис из «Огнелиса» (sg249) — служебная карта без лица, как
        // icePixie/skel: спавнится только заклинанием. statPoints — очки
        // характеристик: распределение происходит при РОЗЫГРЫШЕ карты
        // (панель/ИИ-авто), базовые статы = авто-распределению ceil/floor
        // (у sgrFox 4/3 из 7 очков, у sgrBear 5/4 из 9).
        // ЖЕТОН БЕЗ multi: «Ярость природы» бьёт при РОЗЫГРЫШЕ карт, а не
        // при призыве жетона — multiFury читает def.multi
        sgrFox: { type: "unit", cost: 3, atk: 4, hp: 3, speed: 1,
                  creature: "animal", sheet: "wolf", statPoints: 7,
                  subtype: "animal", // подтип — по спеке юзера (Животное)
                  rarity: "epic", elem: "strGro",
                  color: 0xd8824e },
        // Огнемедведь из «Огнемедведя» (sg250) — как sgrFox, 9 очков
        sgrBear: { type: "unit", cost: 4, atk: 5, hp: 4, speed: 1,
                   creature: "animal", sheet: "bear", statPoints: 9,
                   subtype: "animal", // подтип — по спеке юзера (Животное)
                   rarity: "epic", elem: "strGro",
                   color: 0xc4763e },
        // ── W61 (спека юзера): карты 251–252 — МУЛЬТИЦВЕТ «Рост + Честь»,
        // встречаются только в мультицветном подземелье «Белая пуща»
        // (cave "gh"). elem "groHon" — собственная мульти-стихия (рубашка
        // card_multi_back.png); multi — обе родные стихии
        // «Корона леса» (gh251): постройка 0/8 — когда СВОЁ существо
        // получает усиление, оно получает это усиление ещё 1 раз
        // (buffEcho — единый хук onBuff в arenaCombat; каждая Корона на
        // поле даёт по одному повтору)
        gh251: { type: "building", cost: 5, atk: 0, hp: 8, buffEcho: true,
                 rarity: "rare", elem: "groHon",
                 multi: ["growth", "honor"],
                 color: 0x4e7a52, img: "growth_honor/251" },
        // «Белый волк» (gh252): карта ПРИЗЫВА — Животное (жетон ghWolf) 2/3
        // в выбранную пустую клетку своей зоны призыва (target summonCell —
        // как обычный призыв; W411: раньше призывал в случайную клетку всего
        // поля, из-за чего волк появлялся у чужой базы)
        gh252: { type: "spell", cost: 3,
                 spell: { target: "summonCell", summonToken: "ghWolf",
                          wolfSummon: true },
                 kind: "summon", // тип эффекта — по спеке юзера
                 faceType: "unit", // на лице карты «Призыв» (ID 252)
                 subtype: "animal", // подтип призываемого — по спеке юзера (Животное)
                 rarity: "common", elem: "groHon",
                 multi: ["growth", "honor"],
                 color: 0x8a9a7e, img: "growth_honor/252" },
        // Белый волк из «Белого волка» (gh252) — служебная карта без лица,
        // спавнится только заклинанием. Способность wolfPack: когда волк
        // получает усиление, соседние (верт/гориз) СВОИ существа получают
        // +1 к урону и +1 к жизням (onBuff в arenaCombat).
        // ЖЕТОН БЕЗ multi — как sgrRootElf/sgrFox
        ghWolf: { type: "unit", cost: 1, atk: 2, hp: 3, speed: 1,
                  creature: "animal", sheet: "wolf", wolfPack: true,
                  subtype: "animal", // подтип — по спеке юзера (Животное)
                  rarity: "common", elem: "groHon",
                  color: 0x8a9a7e },
        // ── W65 (спека юзера): карты 253–256 — мультицвет «Рост + Честь»,
        // встречаются только в «Белой пуще». Ключ — «перемещение»:
        // ловушка-гонка, обмен местами, эльф со Скоростью и Циклон
        // «Путь одуванчиков» (gh253): ловушка на пустую клетку — вошедшее
        // на неё ЛЮБОЕ существо едет последовательными шагами до
        // препятствия: своё владельцу — в том же направлении, в котором
        // вошло, чужое — в противоположном (dandelionPath —
        // dandelionPathAct в arenaTraps). Направление входа —
        // u.lastMoveDir, его ставят все точки перемещений (W65)
        gh253: { type: "trap", cost: 1,
                 trap: { event: "onAnyCell", effect: "dandelionPath" },
                 kind: "move", // тип эффекта — по спеке юзера (Перемещение)
                 rarity: "common", elem: "groHon",
                 multi: ["growth", "honor"],
                 color: 0x7fa06e, img: "growth_honor/253" },
        // «Перемена мест» (gh254): поменять местами два объекта
        // (существо/постройку) — считается перемещением: оба триггерят
        // ловушки новых клеток (swap — swapObjectsAct в arenaSpells;
        // выбор поочерёдный — B.swapPick в arenaActions)
        gh254: { type: "spell", cost: 1,
                 spell: { target: "anyObj", swap: true },
                 kind: "move", // тип эффекта — по спеке юзера (Перемещение)
                 rarity: "common", elem: "groHon",
                 multi: ["growth", "honor"],
                 color: 0x8fae7d, img: "growth_honor/254" },
        // «Новобранец» (gh255): Эльф 0/1 за 0⚡ — «Скорость 2»
        // (dashN/abilityVal — как у Колесницы hon187)
        gh255: { type: "unit", cost: 0, atk: 0, hp: 1, speed: 2,
                 creature: "elf", sheet: "elf", ability: "dashN",
                 abilityVal: 2,
                 subtype: "elf", // подтип — по спеке юзера (Эльф)
                 rarity: "common", elem: "groHon",
                 multi: ["growth", "honor"],
                 color: 0x9fbe8c, img: "growth_honor/255" },
        // «Циклон» (gh256): каждое существо поля сдвигается в случайную
        // пустую соседнюю клетку; некуда — возвращается в руку владельца
        // (cyclone — cycloneAct в arenaSpells, по образцу rowShift)
        gh256: { type: "spell", cost: 5,
                 spell: { target: "none", cyclone: true },
                 kind: ["move", "control"], // типы эффекта — по спеке юзера
                 rarity: "epic", elem: "groHon",
                 multi: ["growth", "honor"],
                 color: 0x6ea08e, img: "growth_honor/256" },
        // ── W72 (спека юзера): карты 257–259, тоже только «Белая пуща» ────
        // «Элитный лучник» (gh257): Человек 5/5 с «Выстрелом 3» —
        // archer/shotDmg, как у Арбалетчика hon172; стреляет после
        // перемещения (afterMoved → performShot)
        gh257: { type: "unit", cost: 6, atk: 5, hp: 5, speed: 1,
                 creature: "human", sheet: "knight", ability: "archer",
                 shotDmg: 3,
                 subtype: "human", // подтип — по спеке юзера (Человек)
                 rarity: "rare", elem: "groHon",
                 multi: ["growth", "honor"],
                 color: 0x7fa576, img: "growth_honor/257" },
        // «Небо в стрелах» (gh258): все СВОИ существа применяют свой
        // «Выстрел», как будто они переместились; у не-стрелков —
        // виртуальный «Выстрел 1» (volley — volleyAct в arenaSpells;
        // полный путь выстрела: релей героя-Чести и откат Баллисты)
        gh258: { type: "spell", cost: 5,
                 spell: { target: "none", volley: true },
                 kind: "damage", // тип эффекта — по спеке юзера
                 rarity: "epic", elem: "groHon",
                 multi: ["growth", "honor"],
                 color: 0x6e8e9e, img: "growth_honor/258" },
        // «Полные колчаны» (gh259): выбранное существо получает
        // «Выстрел 1», а у стрелка выстрел растёт на 1 (quiver —
        // u.quiverBonus читают performShot/archerShot в arenaCombat)
        gh259: { type: "spell", cost: 1,
                 spell: { target: "anyUnit", quiver: true },
                 kind: "buff", // тип эффекта — по спеке юзера
                 rarity: "rare", elem: "groHon",
                 multi: ["growth", "honor"],
                 color: 0x9eae6e, img: "growth_honor/259" },
        // ── W73 (спека юзера): карта 260 — тоже только «Белая пуща» ──────
        // «Засека» (gh260): ловушка на пустую клетку — при перемещении/
        // призыве ЛЮБОГО существа на неё (включая хозяина — нейтральная,
        // как «Путь одуванчиков») все ПОСТРОЙКИ владельца применяют свой
        // «Выстрел», как будто они переместились; у постройки без
        // выстрела — виртуальный «Выстрел 1» (bldVolley — bldVolleyAct
        // в arenaTraps; зеркало «Неба в стрелах» gh258 для построек:
        // «Осадная башня» стреляет своим siegeShot, остальным archerShot
        // с forced=1). Ловушка расходуется
        gh260: { type: "trap", cost: 1,
                 trap: { event: "onAnyCell", effect: "bldVolley" },
                 kind: "move", // тип эффекта — по спеке юзера (Перемещение)
                 rarity: "epic", elem: "groHon",
                 multi: ["growth", "honor"],
                 color: 0x7e9e6e, img: "growth_honor/260" },
        // ── W75 (спека юзера): карты 261–263 — МУЛЬТИЦВЕТ «Честь +
        // Мудрость», встречаются только в «Небесном дворце» (cave "hw").
        // elem "honWis" — собственная мульти-стихия (рубашка
        // card_multi_back.png); multi — обе родные стихии
        // «Вихри магии» (hw261): заклинание — цель получает +1/+1 за
        // каждый СВОЙ эффект (способности/особости карты; список —
        // HW_EFFECT_KEYS в arenaSpells; vortexBuff — arenaSpells/aiSpells)
        hw261: { type: "spell", cost: 1,
                 spell: { target: "anyUnit", vortexBuff: true },
                 kind: "buff", // тип эффекта — по спеке юзера
                 rarity: "common", elem: "honWis",
                 multi: ["honor", "wisdom"],
                 color: 0x6e9ec4, img: "honor_wisdom/261" },
        // «Наездник грифона» (hw262): Человек 2/3 с ДВУМЯ равноправными
        // способностями — «Полёт» (flyOver, как у мини-феи) и «Скорость 1»
        // (рывок после призыва). Способности существа равнозначны (просил
        // юзер): слот def.ability — технический (диспетчер способностей
        // призыва), поэтому «Скорость» живёт собственным флагом dashN (= N)
        // — как «Возрождение» (undying) у «Снижошедшего». Все проверки
        // «Скорости» идут через unitDash (arenaCards)
        hw262: { type: "unit", cost: 3, atk: 2, hp: 3, speed: 1,
                 creature: "human", sheet: "knight", ability: "flyOver",
                 dashN: 1,
                 subtype: "human", // подтип — по спеке юзера (Человек)
                 rarity: "common", elem: "honWis",
                 multi: ["honor", "wisdom"],
                 color: 0x8ab4d8, img: "honor_wisdom/262" },
        // «Воздушный щит» (hw263): заклинание — цель не получает урона,
        // кроме ОБЫЧНЫХ атак (удар существом врукопашную: марш, рывок,
        // выпад). Всё прочее (заклинания, ловушки, выстрелы, Ответ, яд,
        // всплески способностей) гасится целиком (u.airShield читает
        // damageUnit в arenaDamage; airShieldAct — arenaSpells/aiSpells)
        hw263: { type: "spell", cost: 1,
                 spell: { target: "anyUnit", airShield: true },
                 kind: "buff", // тип эффекта — по спеке юзера
                 rarity: "common", elem: "honWis",
                 multi: ["honor", "wisdom"],
                 color: 0x9ecbe8, img: "honor_wisdom/263" },
        // ── W76 (спека юзера): карта 264 — тоже только «Небесный дворец» ──
        // «Страж крепости» (hw264): Человек 1/3 с ДВУМЯ равноправными
        // способностями — «Ответ 1» (counterSpike, как у «Алебардщика»)
        // и «Защита 1» (def.protect, врождённая, как у «Защитника»).
        // Обе — именные флаги на равных (просил юзер W75.1): слот
        // def.ability пуст — диспетчеру способностей призыва здесь
        // запускать нечего
        hw264: { type: "unit", cost: 2, atk: 1, hp: 3, speed: 1,
                 creature: "human", sheet: "knight", counterSpike: 1,
                 protect: 1, // «Защита 1» — врождённая (def.protect)
                 subtype: "human", // подтип — по спеке юзера (Человек)
                 rarity: "rare", elem: "honWis",
                 multi: ["honor", "wisdom"],
                 color: 0x7fa8c8, img: "honor_wisdom/264" },
        // ── W77 (спека юзера): карты 265–266 — тоже только «Небесный дворец» ──
        // «Двойная магия» (hw265): заклинание «Розыгрыш заклинаний» —
        // разыгрывает 2 случайных заклинания/ловушки ИЗ РУКИ владельца
        // бесплатно (hwSpellPlay → doubleCastAct в arenaCombat; ветки
        // розыгрыша — applySpellPInner/aiSpells)
        hw265: { type: "spell", cost: 4,
                 spell: { target: "none", hwSpellPlay: true },
                 kind: "castSpell", // тип эффекта — по спеке юзера («Розыгрыш заклинаний»)
                 rarity: "epic", elem: "honWis",
                 multi: ["honor", "wisdom"],
                 color: 0x9ecbe8, img: "honor_wisdom/265" },
        // «Элементаль молнии» (hw266): Элементаль 2/2 — когда ВЛАДЕЛЕЦ
        // разыгрывает заклинание или ловушку, бьёт 1 урон случайного врага
        // (существа/постройки/базы наравне; castZap — хуки afterSpellPlayed/
        // afterTrapPlaced в arenaCards, пинг zapRandomFoe в arenaCombat;
        // ключ в HW_EFFECT_KEYS — «Вихри магии» считают его эффектом)
        hw266: { type: "unit", cost: 5, atk: 2, hp: 2, speed: 1,
                 creature: "goblin", sheet: "air_el", castZap: 1,
                 subtype: "elemental", // подтип — по спеке юзера (Элементаль)
                 rarity: "epic", elem: "honWis",
                 multi: ["honor", "wisdom"],
                 color: 0x7fa8c8, img: "honor_wisdom/266" },
        // ── W78 (спека юзера): карты 267–270 — тоже только «Небесный дворец» ──
        // «Абсолютная защита» (hw267): клеточная ловушка — когда в ход
        // ПРОТИВНИКА наносится урон (урон-активатор проходит), дальнейшие
        // уроны ЭТОГО хода не наносятся (dmgHalt-гейт в damageUnit/
        // damageBase, активация — absGuardCheck в arenaTraps; сброс
        // флага — в начале каждого хода)
        hw267: { type: "trap", cost: 3,
                 trap: { event: "onEnemyTurnDamage", effect: "absGuard" },
                 kind: "protect", // тип эффекта — по спеке юзера (Защита)
                 rarity: "epic", elem: "honWis",
                 multi: ["honor", "wisdom"],
                 color: 0x9ecbe8, img: "honor_wisdom/267" },
        // «Медитация» (hw268): заклинание «Получение ресурсов» — в начале
        // СЛЕДУЮЩЕГО хода владельца тот получает 3 энергии (nextEnergy →
        // B.nextTurnEnergy[side], начисление — в начале upkeep, как у
        // «Грибницы»; ветки розыгрыша — applySpellPInner/aiSpells)
        hw268: { type: "spell", cost: 1,
                 spell: { target: "none", nextEnergy: 3 },
                 kind: "resource", // тип эффекта — по спеке юзера (cards.txt)
                 rarity: "common", elem: "honWis",
                 multi: ["honor", "wisdom"],
                 color: 0x9ecbe8, img: "honor_wisdom/268" },
        // «Небесный портал» (hw269): постройка — когда СУЩЕСТВО наносит
        // ей урон (атака/выстрел/спецудар — killer-существа), то
        // существо возвращается в руку СВОЕГО владельца (portalBounce —
        // bounceUnit в damageUnit; заклинания/ловушки бьют без killer —
        // не «существо», не триггерят)
        hw269: { type: "building", cost: 2, atk: 0, hp: 3,
                 portalBounce: true,
                 rarity: "rare", elem: "honWis",
                 multi: ["honor", "wisdom"],
                 color: 0x9ecbe8, img: "honor_wisdom/269" },
        // «Летучий остров» (hw270): постройка с активной способностью —
        // 1 раз в ход возвращает СВОЁ существо с поля боя в руку и даёт
        // 2 энергии (islandAct → islandActivate в arenaUpkeep; игрок —
        // клик по острову, потом по существу — прицел islandPick;
        // сброс islandUsed — в начале upkeep, как у «Лаборатории»)
        hw270: { type: "building", cost: 6, atk: 0, hp: 6,
                 islandAct: true,
                 rarity: "rare", elem: "honWis",
                 multi: ["honor", "wisdom"],
                 color: 0x9ecbe8, img: "honor_wisdom/270" },

        // ── W79 (спека юзера): карты 271–272 — Мудрость+Время, только
        // «Магодром» (данж wt, elem wisTim) ─────────────────────────────
        // «Эксперименты» (wt271): заклинание 0⚡ — цель ЛЮБАЯ метка
        // эффекта: значок «Сдвига» на клетке или существо с числовой
        // меткой («Выстрел»/«Защита»/«Ответ») или с живым значком
        // «Возврата» (u.ret — поправка юзера W79.1: «это же тоже эффект
        // и значок»; Возврат 0 — существо уйдёт в руку в следующий тик
        // владельца). Её значение становится минимальным или
        // максимальным (выбор в панельке) среди ВСЕХ меток ЭТОГО ТИПА
        // ИГРАЮЩЕГО (tagPick: tagPickAt/tagPanelOpen/applyTagPick в
        // arenaActions; ИИ — aiSpells)
        wt271: { type: "spell", cost: 0,
                 spell: { target: "tagPick" },
                 kind: "summon", // тип эффекта — по спеке юзера («Появление существ»)
                 rarity: "common", elem: "wisTim",
                 multi: ["wisdom", "time"],
                 color: 0x9a8ce8, img: "wisdom_time/271" },
        // «Мехо-иллюзия» (wt272): Элементаль ?/? — приходит через
        // «Сдвиг 1», а когда ЯВЛЯЕТСЯ на поле боя — становится КОПИЕЙ
        // случайного соседнего существа (деф, статы и облик целиком;
        // summonCopyNeighbor в arenaSummons, ветка в afterArrive —
        // после явления из портала). Соседей нет — является с 0♥ и
        // гибнет сразу после призыва (общее правило 0♥-явлений — как у
        // «Иллюзии» wis108 без соседей, просил юзер)
        // W357 (юзер): 3⚡ → 2⚡
        wt272: { type: "unit", cost: 2, atk: 0, hp: 0, speed: 1,
                 creature: "gnome", sheet: "gnome", // мех — лист gnome_256 (как «Базовый мех»; sheetOf не знает elem wisTim)
                 delay: 1, copyNeighbor: true,
                 subtype: "elemental", // подтип — по спеке юзера
                 rarity: "rare", elem: "wisTim",
                 multi: ["wisdom", "time"],
                 color: 0x9a8ce8, img: "wisdom_time/272" },

        // ── W80 (спека юзера): карты 273–275 — Мудрость+Время, только
        // «Магодром» (2-й этаж — враг «Техномагия») ────────────────────
        // «Общие загадки» (wt273): заклинание 2⚡ — применяет эффект
        // другого СЛУЧАЙНОГО заклинания из руки (riddlesAct в
        // arenaCombat, по образцу «Двойной магии»: игрок — автоцели
        // acolyteTargetFor/applySpellP, враг — его движок). Карта-эффект
        // ОСТАЁТСЯ в руке («примените эффект», не «разыграйте»);
        // применять нечего — карта и энергия целы (как у «Двойной магии»)
        wt273: { type: "spell", cost: 2,
                 spell: { target: "none", riddles: true },
                 kind: "castSpell", // тип эффекта — по спеке юзера
                 rarity: "rare", elem: "wisTim",
                 multi: ["wisdom", "time"],
                 color: 0x9a8ce8, img: "wisdom_time/273" },
        // «Высокая мощность» (wt274): заклинание 1⚡ — тратит ВСЮ
        // оставшуюся энергию (своя цена гасится флагом highPower в
        // castSpell/aiPlay/replaySpell/двойном касте) и разыгрывает
        // случайное заклинание из КОЛОДЫ, цена которого равна
        // потраченной (powerAct в arenaCombat); подходящего нет —
        // карта и энергия целы
        wt274: { type: "spell", cost: 1,
                 spell: { target: "none", highPower: true },
                 kind: "castSpell", // тип эффекта — по спеке юзера
                 rarity: "epic", elem: "wisTim",
                 multi: ["wisdom", "time"],
                 color: 0x9a8ce8, img: "wisdom_time/274" },
        // «Техноруны» (wt275): постройка 3♥ — когда СУЩЕСТВО наносит ей
        // урон (атака/спецудар — у заклинаний и ловушек killer-существа
        // нет, как у «Проклятого обелиска»), разыгрывает случайное
        // заклинание из сброса ВЛАДЕЛЬЦА (acolyteCast — движок
        // «Послушника»: игрок — автоцели, враг — свой; карта из сброса
        // не уходит). Хук в damageUnit (arenaDamage)
        wt275: { type: "building", cost: 3, atk: 0, hp: 3,
                 techRunes: true,
                 rarity: "epic", elem: "wisTim",
                 multi: ["wisdom", "time"],
                 color: 0x9a8ce8, img: "wisdom_time/275" },
        // «Сервитор» — служебный жетон «Техномагии» (wtMagic), Механизм
        // 1/1 (сине-фиолетовый — по спеке юзера): призывается её
        // способностью при розыгрыше ПЕРВОГО заклинания в ход (W303;
        // servitorSummon в arenaCards); в пулах/энкаунтерах его нет,
        // как skel/ghost.
        // token: true — особенность «Глубокое изучение» жетон не считает
        // розыгрышем двухцветной карты (гейт в multiStudy)
        servitor: { type: "unit", cost: 1, atk: 1, hp: 1, speed: 1,
                    token: true,
                    creature: "gnome", sheet: "gnome", // лист gnome_256 (как у мехов; sheetOf не знает elem wisTim)
                    subtype: "mech", // подтип — по спеке юзера
                    rarity: "common", elem: "wisTim",
                    multi: ["wisdom", "time"],
                    color: 0x9a8ce8 },

        // ── W81 (спека юзера): карты 276–280 — Мудрость+Время, только
        // «Магодром» (3-й этаж — «Тёмный царь», босс — «Искусственный маг») ─
        // «Пролом реальности» (wt276): ловушка на пустую клетку — вошедшее
        // на неё ЛЮБОЕ существо (нейтральная, как «Засека») умирает, а его
        // карта призыва изымается из сброса/колоды владельца до конца боя
        // (realityRift — triggerCellTraps/applyCellTrapRaw в arenaTraps)
        wt276: { type: "trap", cost: 5,
                 trap: { event: "onCell", effect: "realityRift" },
                 kind: "control", // тип эффекта — по спеке юзера (Контроль)
                 rarity: "rare", elem: "wisTim",
                 multi: ["wisdom", "time"],
                 color: 0x9a8ce8, img: "wisdom_time/276" },
        // «Проекция прошлого» (wt277): заклинание 4⚡ — выбор (панелька):
        // +1 или −1 к значению КАЖДОГО жетона эффекта на поле боя
        // (Заморожен/Защита/Яд/Ядовитость/Опутывание/Берсерк/Запутанность/
        // Возврат/Выстрел/Ответ у существ и построек, значки «Сдвига»;
        // projectionAct в arenaCombat, панель по образцу «Управления
        // временем»; жетонов нет — применяется вхолостую)
        wt277: { type: "spell", cost: 4,
                 spell: { target: "none", projection: true },
                 kind: "control", // тип эффекта — по спеке юзера (Контроль)
                 rarity: "common", elem: "wisTim",
                 multi: ["wisdom", "time"],
                 color: 0x9a8ce8, img: "wisdom_time/277" },
        // «Визуализатор» (wt278): постройка 8⚡/3♥ — карты владельца
        // играются БЕЗ траты энергии (гейт в effCost, arenaCards), но за
        // каждый розыгрыш постройка теряет 1 жизнь (тик в notePlay —
        // единая точка розыгрышей обеих сторон)
        wt278: { type: "building", cost: 8, atk: 0, hp: 3,
                 visualizer: true,
                 rarity: "epic", elem: "wisTim",
                 multi: ["wisdom", "time"],
                 color: 0x9a8ce8, img: "wisdom_time/278" },
        // «Лабрис основателя» (wt279): заклинание 3⚡ на ЛЮБОЕ существо —
        // когда оно атакует, наносит 3 урона случайному врагу (существу/
        // постройке/базе противника; метка u.axeGrant, снимается смертью
        // вместе с существом; axeStrike зовётся во всех точках атаки)
        wt279: { type: "spell", cost: 3,
                 spell: { target: "anyUnit", axeAmp: true },
                 kind: "buff", // тип эффекта — по спеке юзера (Усиление)
                 rarity: "common", elem: "wisTim",
                 multi: ["wisdom", "time"],
                 color: 0x9a8ce8, img: "wisdom_time/279" },
        // «Маг времени» (wt280): «Возврат 2» — пока он на поле боя,
        // счётчики «Возврата» существ владельца НЕ уменьшаются, КРОМЕ
        // СВОЕГО счётчика Мага (поправка W82; гейт retLock в returnTick,
        // arenaUpkeep — его тик проходит честно)
        wt280: { type: "unit", cost: 3, atk: 1, hp: 2, speed: 1,
                 creature: "gnome", // плейсхолдер спрайт-листа (маг)
                 subtype: "mage", // подтип — по спеке юзера (Маг)
                 returnN: 2, retLock: true,
                 rarity: "common", elem: "wisTim",
                 multi: ["wisdom", "time"],
                 color: 0x9a8ce8, img: "wisdom_time/280" },

        // ── W82 (спека юзера): карты 281–285 — Время+Тлен, только
        // «Некро-раскопки» (2 этажа: «Некро-стражи», «Река душ») ──────
        // «Некро-гном» (nec281): Гном 3/1 — «Сдвиг 1» (delay: появится
        // на клетке в начале следующего хода) + «Выкапывание 2» (exhuming:
        // после смерти дважды возвращается на ту же клетку)
        nec281: { type: "unit", cost: 3, atk: 3, hp: 1, speed: 1,
                  creature: "gnome", sheet: "gnome", // Гном — лист гномов (как у мехов)
                  delay: 1, // «Сдвиг 1» — маркер-счётчик на клетке
                  exhuming: 2, // «Выкапывание 2»
                  subtype: "gnome", // подтип — по спеке юзера (Гном)
                  rarity: "common", elem: "timDec",
                  multi: ["time", "decay"],
                  color: 0x8a5fc0, img: "time_decay/281" },
        // «Кибер-зомби» (nec282): Зомби 1/1 — «Сдвиг 2» + «Выкапывание 3»
        nec282: { type: "unit", cost: 1, atk: 1, hp: 1, speed: 1,
                  creature: "zombie", sheet: "zomb", // Зомби, лист зомби юзера
                  delay: 2, // «Сдвиг 2»
                  exhuming: 3, // «Выкапывание 3»
                  subtype: "zombie", // подтип — по спеке юзера (Зомби)
                  rarity: "common", elem: "timDec",
                  multi: ["time", "decay"],
                  color: 0x8a5fc0, img: "time_decay/282" },
        // «Доспех царства» (nec283): ловушка-усиление на пустую клетку —
        // вошедшее ЛЮБОЕ существо (нейтральная, как «Пролом реальности»)
        // получает +3 урона и −2 жизни (necroArmor — triggerCellTraps,
        // arenaTraps). В спеке врага №1 названа «Древний доспех» (юзер:
        // «не успел поправить везде» — это та же карта)
        nec283: { type: "trap", cost: 1,
                  trap: { event: "onCell", effect: "necroArmor" },
                  kind: "buff", // тип эффекта — по спеке юзера (Усиление)
                  rarity: "common", elem: "timDec",
                  multi: ["time", "decay"],
                  color: 0x8a5fc0, img: "time_decay/283" },
        // «Обитаемый могильник» (nec284): постройка — когда карта
        // владельца уходит в сброс (любыми путями, как у «Проклятых
        // артефактов»/«Дурного варева»: включая потраченные; graveGhost —
        // хук в noteDiscard, arenaCombat), призывает Призрака 2/1 (жетон
        // ghost) в случайную пустую клетку поля боя
        nec284: { type: "building", cost: 4, atk: 0, hp: 6,
                  graveGhost: true,
                  rarity: "epic", elem: "timDec",
                  multi: ["time", "decay"],
                  color: 0x8a5fc0, img: "time_decay/284" },
        // «Модифицированные реликвии» (nec285): постройка — существо
        // владельца, пришедшее на поле боя по соседству, получает +1 к
        // своему минимальному параметру (урон или жизни; равенство —
        // урон; relicsBuff — хук в addUnit рядом с «Мечом в алтаре»)
        nec285: { type: "building", cost: 3, atk: 0, hp: 4,
                  relicsBuff: true,
                  rarity: "rare", elem: "timDec",
                  multi: ["time", "decay"],
                  color: 0x8a5fc0, img: "time_decay/285" },

        // ── W83 (спека юзера): карты 286–287 — Время+Тлен, только
        // «Некро-раскопки» ────────────────────────────────────────────
        // «Некроз» (nec286): заклинание — любое существо получает В 2
        // РАЗА больше урона от любых источников (метка rot, гейт в
        // damageUnit — arenaDamage; держится до гибели цели)
        nec286: { type: "spell", cost: 0,
                  spell: { target: "anyUnit", rot: true },
                  kind: "damage", // тип эффекта — по спеке юзера (Нанесение урона)
                  rarity: "common", elem: "timDec",
                  multi: ["time", "decay"],
                  color: 0x8a5fc0, img: "time_decay/286" },
        // «Нулевой образец» (nec287): Зомби 0/4 — когда СУЩЕСТВО
        // противника теряет жизни (любой источник), это существо
        // случайно получает +1 к урону или +1 к жизни (painGrow — хук в
        // damageUnit, arenaDamage; «случайно +1/0 или 0/+1» спеки)
        nec287: { type: "unit", cost: 5, atk: 0, hp: 4, speed: 1,
                  creature: "zombie", sheet: "zomb", // Зомби, лист зомби юзера
                  painGrow: true,
                  subtype: "zombie", // подтип — по спеке юзера (Зомби)
                  rarity: "rare", elem: "timDec",
                  multi: ["time", "decay"],
                  color: 0x8a5fc0, img: "time_decay/287" },

        // ── W84 (спека юзера): карты 288–290 — Время+Тлен, только
        // «Некро-раскопки» ────────────────────────────────────────────
        // «Некро-наросты» (nec288): заклинание — существо/постройка с
        // меткой нароста в начале хода ПРОТИВНИКА носителя наносит 1
        // урон случайному существу/постройке противника по соседству
        // (тик в upkeep — arenaUpkeep; складывается, бейдж с числом)
        nec288: { type: "spell", cost: 1,
                  spell: { target: "anyObj", necroGrow: true },
                  kind: "damage", // тип эффекта — по спеке юзера (Нанесение урона)
                  rarity: "rare", elem: "timDec",
                  multi: ["time", "decay"],
                  color: 0x8a5fc0, img: "time_decay/288" },
        // «Трансформа» (nec289): заклинание — существо получает сразу
        // «Выкапывание 1», «Ответ 1», «Защита 1», «Сокрушение»,
        // «Берсерк 1» и «Выстрел 1» (каждая — штатный механизм выдачи:
        // addExhuming/tagOver counterSpike/addProtect/crushGrant/
        // addBerserk/quiverBonus — ветка в arenaSpells)
        nec289: { type: "spell", cost: 6,
                  spell: { target: "anyUnit", transformPack: true },
                  kind: "buff", // тип эффекта — по спеке юзера (Усиление)
                  rarity: "epic", elem: "timDec",
                  multi: ["time", "decay"],
                  color: 0x8a5fc0, img: "time_decay/289" },
        // «Извлечение функции» (nec290): заклинание — существо теряет
        // СЛУЧАЙНО ОДИН из своих эффектов (положительные: def-способности
        // «Извлечения духа» + Защита/Берсерк/Выкапывание/Выстрел/бонусы
        // урона), соседнее существо ТОЙ ЖЕ стороны получает его
        // (stealEffect — ветка в arenaSpells; соседей нет — эффект
        // пропадает, каст отменяется)
        nec290: { type: "spell", cost: 2,
                  spell: { target: "anyUnit", stealEffect: true },
                  kind: "buff", // тип эффекта — по спеке юзера (Усиление)
                  rarity: "epic", elem: "timDec",
                  multi: ["time", "decay"],
                  color: 0x8a5fc0, img: "time_decay/290" },

        // ── W95 (спека юзера): карты 291–292 — МУЛЬТИЦВЕТ «Тлен + Сила»,
        // встречаются только в мультицветном подземелье «Портал в бездну»
        // (cave "dstr"). elem "decStr" — собственная мульти-стихия
        // (рубашка card_multi_back.png); multi — обе родные стихии
        // «Огненный бич» (dstr291): заклинание 0⚡ на ЛЮБОЕ существо —
        // игрок скидает ЛЮБОЕ количество карт с руки (панель
        // мультивыбора buildDropPanel — arenaHand; ИИ скидывает сам),
        // выбранное существо получает +2 к урону (+2/0 — синтаксис
        // статов «урон/жизни», жизни 0) и 1 урон ЗА КАЖДУЮ скинутую
        // карту (dropHandAct — arenaSpells)
        dstr291: { type: "spell", cost: 0,
                   spell: { target: "anyUnit", dropHand: true },
                   kind: ["buff", "damage"], // типы эффекта — по спеке юзера
                   rarity: "common", elem: "decStr",
                   multi: ["decay", "strength"],
                   color: 0xc05a3e, img: "decay_strength/291" },
        // «Игра в кости» (dstr292): заклинание 1⚡ БЕЗ цели (W260, поправка
        // юзера: «Цель заклинания: нету») — игрок скидает ЛЮБОЕ
        // количество карт с руки и удаляет СТОЛЬКО ЖЕ карт призыва
        // (карт существ) из СВОЕГО сброса до конца боя (изъятие как у
        // «Пролома реальности» — просто splice: при замешивании сброса
        // изъятые не возвращаются), за каждую пару (скинутая + удалённая)
        // призывается Гоблин 2/2 (жетон gobToken) в случайную пустую
        // клетку поля боя. Условие розыгрыша (W260): в своём сбросе есть
        // карта призыва (как у «Поднятия мёртвых»), скинуть можно не
        // больше, чем их там; изымаются карты, лежавшие в сбросе ДО
        // скидывания (diceExile/dicePlayAct — arenaSpells)
        dstr292: { type: "spell", cost: 1,
                   spell: { target: "none", dicePlay: true },
                   kind: "summon", // тип эффекта — по спеке юзера
                   rarity: "rare", elem: "decStr",
                   multi: ["decay", "strength"],
                   color: 0xc05a3e, img: "decay_strength/292" },
        // Гоблин из «Игры в кости» (dstr292) — служебный жетон без лица,
        // как skel/ghost: спавнится только заклинанием. ЖЕТОН БЕЗ multi
        // (как sgrRootElf/ghWolf): «Из портала» срабатывает при РОЗЫГРЫШЕ
        // двухцветных карт, а не при призыве жетона — multiPortal читает
        // def.elem и гейтится по token: true (как у «Сервитора» в study)
        gobToken: { type: "unit", cost: 1, atk: 2, hp: 2, speed: 1,
                    token: true,
                    creature: "goblin", // лист гоблина (стихия Силы)
                    subtype: "goblin", // подтип — по спеке юзера (Гоблин)
                    rarity: "common", elem: "decStr",
                    color: 0xc05a3e },

        // ── W97 (спека юзера): карты 293–295 «Тлен + Сила» — тоже только
        // в «Портале в бездну». Все три живут на СБРОСАХ (терминология
        // юзера W97: сброс карты = скинутая эффектом или переполнением
        // руки >7 в конце хода; РАЗЫГРАННАЯ карта сбросом НЕ считается —
        // единый гейт kind === "discard" в noteDiscard — arenaCombat)
        // «Корм для портала» (dstr293, W337 — новая спека юзера): постройка
        // 2♥ — когда владелец сбрасывает карту, САМА постройка получает
        // 0/+1 (portalFeed — noteDiscard, arenaCombat); пока она на поле,
        // ЛЮБОЕ уменьшение счётчика «Призыва» владельца идёт на 2 вместо 1
        // (замена, не стак — summonDec, arenaSpells), счётчик не уходит
        // ниже 0
        dstr293: { type: "building", cost: 3, hp: 2,
                   portalFeed: true,
                   rarity: "epic", elem: "decStr",
                   multi: ["decay", "strength"],
                   color: 0xc05a3e, img: "decay_strength/293" },
        // «Голодный цербер» (dstr294): 5/5 — когда владелец сбрасывает
        // карту, цербер получает +1/+1 (за каждую сброшенную); и ВСЕГДА
        // −1/−1 за каждую карту в руке владельца (динамическая аура —
        // recalcAuras, arenaBoard: пересчёт при любом изменении руки)
        dstr294: { type: "unit", cost: 3, atk: 5, hp: 5, speed: 1,
                   creature: "animal", sheet: "wolf", // Животное, лист волка
                   subtype: "animal", // подтип — по спеке юзера (Животное)
                   hungryCerb: true, cerbHand: true,
                   rarity: "common", elem: "decStr",
                   multi: ["decay", "strength"],
                   color: 0xc05a3e, img: "decay_strength/294" },
        // «Гаргул» (dstr295): 2/2 с «Полётом» (flyOver, как «Нетопырь»;
        // W367: 3/3 → 2/2);
        // когда владелец СБРАСЫВАЕТ этого гаргула (не разыгрывает!), карта
        // удаляется из сброса и РАЗЫГРЫВАЕТСЯ — призыв в свободную клетку
        // своих рядов (gargoyleSelfPlay — arenaCombat; нет клетки —
        // остаётся в сбросе); когда владелец сбрасывает заклинание,
        // гаргул получает +1/+1 (за каждое сброшенное заклинание)
        dstr295: { type: "unit", cost: 5, atk: 2, hp: 2, speed: 1,
                   creature: "animal", sheet: "bat", // Животное, лист нетопыря (летает)
                   subtype: "animal", // подтип — по спеке юзера (Животное)
                   ability: "flyOver",
                   gargoyle: true,
                   rarity: "rare", elem: "decStr",
                   multi: ["decay", "strength"],
                   color: 0xc05a3e, img: "decay_strength/295" },
        // ── W100 (спека юзера): пятикарточное пополнение «Портала в
        // бездну» — встречаются только в мультицветных подземельях
        // Тлен+Сила. «Гоблинская тату» (dstr296): заклинание 1⚡ на своё
        // существо — оно получает «Призыв 2» (W337: было 3; summonMark —
        // механика W95: счётчик тает в начале хода владельца, на нуле из
        // его колоды призывается случайное существо рядом с носителем)
        dstr296: { type: "spell", cost: 1,
                   spell: { target: "ownUnit", summonMark: 2 },
                   kind: "summon", // тип эффекта — по спеке юзера (Появление существ)
                   rarity: "common", elem: "decStr",
                   multi: ["decay", "strength"],
                   color: 0xc05a3e, img: "decay_strength/296" },
        // «Носитель пламени» (dstr297, W337: «Призыв 4» → 3): Скелет 0/3
        // за 1⚡, приходит СРАЗУ (это не «Сдвиг»!) с собственным счётчиком
        // «Призыв 3» — каждые 3 тика призывает существо из колоды владельца
        // (selfSummonMark — addUnit, arenaBoard)
        dstr297: { type: "unit", cost: 1, atk: 0, hp: 3, speed: 1,
                   creature: "goblin", // плейсхолдер листа (некр по стихии, как dec121)
                   subtype: "skeleton", // подтип — по спеке юзера (Скелет)
                   selfSummonMark: 3,
                   rarity: "common", elem: "decStr",
                   multi: ["decay", "strength"],
                   color: 0xc05a3e, img: "decay_strength/297" },
        // «В котёл!» (dstr298): клеточная ловушка 1⚡ — перемещение/призыв
        // ЛЮБОГО существа на клетку: оно и соседи СЛЕВА И СПРАВА получают
        // 1 урон (cellDmgSides — arenaTraps; нейтральная, как «Решётка
        // с шипами»)
        dstr298: { type: "trap", cost: 1,
                   trap: { event: "onEnemyCell", effect: "cellDmgSides",
                           amount: 1 },
                   kind: "damage", // тип эффекта — по спеке юзера (Нанесение урона)
                   rarity: "rare", elem: "decStr",
                   multi: ["decay", "strength"],
                   color: 0xc05a3e, img: "decay_strength/298" },
        // «Возжённый нетопырь» (dstr299): Животное 6/6 с «Полётом» за 8⚡
        // (W367: 7/7 → 6/6);
        // альтернативная стоимость — вместо уплаты цены владелец может
        // СКИНУТЬ с руки карты общей ценой ровно 8 (flyAltCost — выбор
        // панелью сброса у игрока, точный поднабор у ИИ; бесплатный
        // розыгрыш — через journeySummon, как «Глубокое путешествие»)
        dstr299: { type: "unit", cost: 8, atk: 6, hp: 6, speed: 1,
                   creature: "animal", sheet: "bat", // Животное, лист нетопыря
                   subtype: "animal", // подтип — по спеке юзера (Животное)
                   ability: "flyOver",
                   flyAltCost: true,
                   rarity: "epic", elem: "decStr",
                   multi: ["decay", "strength"],
                   color: 0xc05a3e, img: "decay_strength/299" },
        // «Мини-портал» (dstr300): постройка 2⚡ 0/2 (W367: 3♥ → 2♥) —
        // когда владелец
        // СБРАСЫВАЕТ карту призыва (существо), первая его «Мини-портал»
        // разыгрывает этот призыв в пустую клетку по соседству с собой
        // БЕЗ траты энергии и теряет 1 жизнь (miniPortal — noteDiscard,
        // arenaCombat; нет клетки/портала — призыв остаётся в сбросе)
        dstr300: { type: "building", cost: 2, atk: 0, hp: 2,
                   miniPortal: true,
                   rarity: "epic", elem: "decStr",
                   multi: ["decay", "strength"],
                   color: 0xc05a3e, img: "decay_strength/300" },
        // ── ТРЁХЦВЕТ «Рост + Мудрость + Тлен» (W136, спека юзера) ────────
        // карты 301+ встречаются ТОЛЬКО в специальных местах (пока —
        // только в колодах трёхцветных существ: мировой босс «Акралон»);
        // в пулы наград/добора НЕ входят. elem "groWisDec" — собственная
        // трёхцветная стихия (рубашка card_multi_back.png), multi — все
        // три родные стихии (правило колод героев читает его)
        // «Дары Акралона» (gwd301): заклинание-усиление — цель получает
        // «Вырастание 1» (+1 к урону за каждый полученный урон:
        // growOnHit — damageUnit), «Генерация 1» (+1 энергии владельца
        // за каждый шаг марша/перелёт: genOnMove — arenaFlow) и
        // «Вампиризм 1» (+1 к жизням после нанесения урона: vampHpG —
        // зеркало «Вампира» dec132, arenaCombat.vampireHeal). Метки —
        // НА ЕДИНИЦЕ поля (u.*G), как crushGrant/axeGrant
        gwd301: { type: "spell", cost: 3,
                  spell: { target: "anyUnit", gifts: true,
                           grants: { growOnHit: 1, genOnMove: 1, vampHp: 1 } },
                  kind: "buff", // тип эффекта — по спеке юзера (Усиление)
                  rarity: "legendary", elem: "groWisDec",
                  multi: ["growth", "wisdom", "decay"],
                  color: 0x8a76b8, img: "growth_wisdom_decay/301" },
        // ── ТРЁХЦВЕТ «Сила + Время + Честь» (W137, спека юзера) ──────────
        // «Дары Матузорга» (sth302): заклинание-усиление — цель получает
        // «Пламень 1» (атакуя, наносит 1 урон всем существам и постройкам
        // в горизонтальном ряду атакуемого: flameOnHit —
        // arenaCombat.flameSplash, зовётся во всех точках атаки рядом с
        // fireSplash), «Откат 1» (после атаки возвращается на 1 клетку
        // назад, к своей базе, если та клетка пуста: recoilOnHit —
        // arenaCombat.recoilAfterAttack) и «Страж 1» (если твоё существо
        // в соседней клетке получает урон — перенаправляет 1 из этого
        // урона в себя: guardN — гейт в damageUnit, arenaDamage). Метки
        // НА ЕДИНИЦЕ поля (u.flameG/recoilG/guardG), набор задаёт
        // spell.grants (как у gwd301)
        sth302: { type: "spell", cost: 3,
                  spell: { target: "anyUnit", gifts: true,
                           grants: { flameOnHit: 1, recoilOnHit: 1, guardN: 1 } },
                  kind: "buff",
                  rarity: "legendary", elem: "strTimHon",
                  multi: ["strength", "time", "honor"],
                  color: 0xb08a55, img: "strength_time_honor/302" },

        // ── W279 (спека юзера): ШЕСТИЦВЕТНЫЕ карты 321–322 — все шесть
        // стихий (Сила+Рост+Мудрость+Время+Честь+Тлен). Встречаются только
        // в специальных местах — пока только в колоде героя Таннара (его
        // введём позже); в пулы наград/добора/магазина НЕ входят.
        // elem "multi6" — собственная шестицветная стихия (рубашка
        // card_multi_back.png), multi — все шесть родных стихий.
        // «Всецветный дух» (all321): обычное существо-призыв (НЕ
        // заклинание) — Элементаль 1/1, игрок ставит его на ВЫБРАННУЮ
        // доступную клетку, как все карты призыва. Когда существо приходит
        // на поле боя, оно получает +1/+1 за каждую РАЗНУЮ стихию других
        // существ и построек на поле боя (обе стороны; максимум шесть).
        // Подсчёт — fieldElemCount (arenaCards), начисление —
        // def.elemArrive в addUnit (arenaBoard)
        all321: { type: "unit", cost: 3, atk: 1, hp: 1, speed: 1,
                  creature: "goblin", sheet: "air_el", // лист элементаля
                  elemArrive: true,
                  subtype: "elemental", // подтип — по спеке юзера (Элементаль)
                  rarity: "legendary", elem: "multi6",
                  multi: ["strength", "growth", "wisdom", "time", "honor", "decay"],
                  color: 0xb98ee8, img: "multi/321" },
        // «Всецветный монумент» (all322): постройка 0/4 — все СВОИ существа
        // имеют +1/+1 за каждую ИХ стихию (одноцветное +1/+1, двухцветное
        // +2/+2, шестицветное +6/+6). Аура живёт, пока монумент на поле;
        // считается в recalcAuras (arenaBoard) по def.elemAura, несколько
        // монументов складываются
        all322: { type: "building", cost: 4, atk: 0, hp: 4,
                  elemAura: true,
                  rarity: "legendary", elem: "multi6",
                  multi: ["strength", "growth", "wisdom", "time", "honor", "decay"],
                  color: 0xc9a25e, img: "multi/322" },

        // ── W280 (спека юзера): шестицветные заклинания 323–324 — все шесть
        // стихий. Встречаются только в специальных местах — пока только в
        // колоде героя Таннара (его введём позже); в пулы наград/добора/
        // магазина НЕ входят. elem "multi6" — шестицветная стихия (рубашка
        // card_multi_back.png), multi — все шесть родных стихий.
        // «Круговорот энергии» (all323): заклинание 1⚡ «Получение
        // ресурсов» — +1⚡ за каждую РАЗНУЮ стихию других карт в руке.
        // Сама карта не считается; мульти-карта даёт все свои стихии
        // (подсчёт — cardsElemCount, arenaCards; начисление —
        // energyPerElemHand в applySpellPInner/aiSpells)
        all323: { type: "spell", cost: 1,
                  spell: { target: "none", energyPerElemHand: true },
                  kind: "resource", // тип эффекта — по спеке юзера (cards.txt)
                  rarity: "legendary", elem: "multi6",
                  multi: ["strength", "growth", "wisdom", "time", "honor", "decay"],
                  color: 0xc9a25e, img: "multi/323" },
        // «Все знания» (all324): заклинание 2⚡ «Добор карт» — взять 1
        // карту за каждую РАЗНУЮ стихию других карт в СВОЁМ сбросе.
        // Сама карта не считается (лежит в руке; у переигранной копии —
        // одна копия пропускается), мульти-карта даёт все свои стихии
        // (drawPerElemDiscard в applySpellPInner/aiSpells)
        all324: { type: "spell", cost: 2,
                  spell: { target: "none", drawPerElemDiscard: true },
                  kind: "draw", // тип эффекта — по спеке юзера (cards.txt)
                  rarity: "legendary", elem: "multi6",
                  multi: ["strength", "growth", "wisdom", "time", "honor", "decay"],
                  color: 0x9d86d8, img: "multi/324" },

        // ── W283 (спека юзера): шестицветные карты 325–326 — все шесть
        // стихий. Встречаются только в специальных местах — пока только в
        // колоде героя Таннара (его введём позже); в пулы наград/добора/
        // магазина НЕ входят. elem "multi6" — шестицветная стихия (рубашка
        // card_multi_back.png), multi — все шесть родных стихий.
        // «Ловушка стихий» (all325): НЕЙТРАЛЬНАЯ ловушка 0⚡ на ПУСТУЮ
        // клетку — перемещение/призыв ЛЮБОГО существа на эту клетку даёт
        // ему «Гнев стихий» (метка u.elemWrath хранит сторону ВЛАДЕЛЬЦА
        // ловушки): пока существо на поле боя, заклинания этой стороны со
        // стихиями, совпадающими со стихиями существа, стоят на 1⚡ дешевле
        // (effCost — arenaCards). Несколько меток не складываются
        all325: { type: "trap", cost: 0,
                  trap: { event: "onAnyCell", effect: "elemWrath" },
                  kind: "damage", // тип эффекта — по спеке юзера (cards.txt)
                  rarity: "legendary", elem: "multi6",
                  multi: ["strength", "growth", "wisdom", "time", "honor", "decay"],
                  color: 0x8f7ac9, img: "multi/325" },
        // «Монстр стихий» (all326): обычное существо-призыв (НЕ
        // заклинание) — Элементаль 4/4 за 5⚡. Когда приходит на поле боя,
        // наносит 1 урон КАЖДОМУ вражескому существу (def.elemSplash —
        // addUnit в arenaBoard, после явления из портала)
        all326: { type: "unit", cost: 5, atk: 4, hp: 4, speed: 1,
                  creature: "goblin", sheet: "air_el", // лист элементаля
                  elemSplash: 1,
                  subtype: "elemental", // подтип — по спеке юзера (Элементаль)
                  rarity: "legendary", elem: "multi6",
                  multi: ["strength", "growth", "wisdom", "time", "honor", "decay"],
                  color: 0xb98ee8, img: "multi/326" },
    };
})();
