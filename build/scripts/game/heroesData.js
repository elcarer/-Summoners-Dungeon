// ГЕРОИ — данные карт персонажей (игрок и враги). Часть cardsData.js:
// сборка каталога и правила колод — там, героев читает GAME_CARD_DATA.
(function () {
    // определяет: жизни базы в бою (baseHp), стихии, которые можно класть
    // в колоду (elems), стартовую колоду (starter — ключ STARTER_DECKS,
    // у каждого героя своя стихия) и особую способность (ability +
    // abilityVal: firstSummonStats — бонус первому призванному существу
    // «+N/+N»). Изображение — полная карточка
    // 230×338 юзера: images/heroes/<img>.png. Список будет расширяться.
    //
    // Карты персонажей противников (просил юзер, волна «Герои-враги»):
    // ключ = id энкаунтера (ENCOUNTERS.<id>.hero ссылается сюда), defeat
    // добавляет карту в коллекцию героев (G.captured). Способности работают
    // у ОБЕИХ сторон: ИИ играет своим персонажем, игрок — захваченной
    // картой. ability: startPlayGoblin — разыгрывает случайную карту
    // Гоблина из колоды на случайную клетку поля боя в начале боя;
    // startPlayTraps — разыгрывает карты ловушек из колоды в начале боя;
    // spellNearGoblin — заклинание/ловушка против существа или постройки,
    // соседних с вашим Гоблином, наносит на 1 урон больше (damageUnit);
    // strengthSpellDmg — заклинания Силы наносят на 1 урон больше (любой
    // цели, W333); nonPlaySummonAtk —
    // существо пришло в игру не прямым розыгрышем своей карты призыва →
    // +1⚔ ему; goblinDeathReplay
    // — первый погибший гоблин (не токен) возвращается картой в руку и
    // сразу разыгрывается на место; firstSpellEnergy — первое заклинание
    // боя (в тексте — «в игре») даёт владельцу +abilityVal⚡;
    // firstBuildingDiscount — первая постройка за ход
    // стоит на abilityVal дешевле (герой «Подземных ключей»; W428 — за ход
    // и 1⚡, флаг сбрасывается в heroSpellTurnReset).
    const HEROES = {
        // Горбаг (просил юзер): первый в бою урон по базе противника
        // увеличен на 3 (firstBaseDmg — хук в damageBase)
        gorbag: {
            id: "gorbag", rarity: "common",
            baseHp: 15, elems: ["strength"], starter: "strength",
            img: "0", ability: "firstBaseDmg", abilityVal: 3,
        },
        // Эльмир (просил юзер): первое призванное в бою существо
        // получает +3/+3 (firstSummonStats — хук в addUnit)
        elmir: {
            id: "elmir", rarity: "common",
            baseHp: 15, elems: ["growth"], starter: "growth",
            img: "1", ability: "firstSummonStats", abilityVal: 3,
        },
        // Мира (просил юзер): первое в бою ваше существо можно призвать
        // в любую клетку поля боя (firstSummonAnyCell — summonRows)
        mira: {
            id: "mira", rarity: "common",
            baseHp: 15, elems: ["wisdom"], starter: "wisdom",
            img: "16", ability: "firstSummonAnyCell",
        },
        // Мортис (просил юзер): первое призванное в бою существо
        // противника сразу умирает (firstSummonSlay — хук в addUnit).
        // Спрайт героя — некромант nec_hor_256 (W198, арт юзера);
        // существа Тлена остаются на necr_256
        mortis: {
            id: "mortis", rarity: "common",
            baseHp: 15, elems: ["decay"], starter: "decay",
            img: "24", ability: "firstSummonSlay",
        },
        // «Банда гоблинов» (W369, юзер): в начале боя разыгрывает случайную
        // карту Гоблина из колоды на случайную клетку поля боя
        // (startPlayGoblin — arenaFlow, вызов из enter)
        gob: { id: "gob", rarity: "common", baseHp: 10,
               elems: ["strength"], starter: "strength",
               img: "2", ability: "startPlayGoblin" },
        // «Гоблины-мародёры» (спека юзера): если ваше ЗАКЛИНАНИЕ или ЛОВУШКА
        // наносит урон существу или постройке, СОСЕДНЕЙ с вашим Гоблином
        // (isGoblin, верт/гориз), этот урон на 1 больше (spellNearGoblin —
        // damageUnit по верху стека A.dmgSrcStack)
        gobBig: { id: "gobBig", rarity: "common", baseHp: 11,
                  elems: ["strength"], starter: "strength",
                  img: "3", ability: "spellNearGoblin", abilityVal: 1 },
        // «Засада гоблинов» (W307, правка юзера): в начале боя разыгрывает
        // 3 случайные карты ловушек из колоды на случайные клетки поля боя
        // (без траты энергии) — startPlayTraps, см. arenaFlow.
        gobTrap: { id: "gobTrap", rarity: "common", baseHp: 12,
                   elems: ["strength"], starter: "strength",
                   img: "4", ability: "startPlayTraps", abilityVal: 3 },
        gobFire: { id: "gobFire", rarity: "rare", baseHp: 13,
                   elems: ["strength"], starter: "strength",
                   img: "5", ability: "strengthSpellDmg", abilityVal: 1 },
        gobElite: { id: "gobElite", rarity: "rare", baseHp: 14,
                    elems: ["strength"], starter: "strength",
                    img: "6", ability: "nonPlaySummonAtk", abilityVal: 1 },
        // «Мастера огня» (W385; W386 — порог 10): когда сторона наносит
        // ЗАКЛИНАНИЯМИ 10+ урона в одном ходу (abilityNeed), база противника
        // получает 2 урона (abilityVal) — spellSixBase, см. heroSpellSix
        // (arenaCards) и вызовы из damageUnit/damageBase (arenaDamage)
        gobMaster: { id: "gobMaster", rarity: "rare", baseHp: 15,
                     elems: ["strength"], starter: "strength",
                     img: "8", ability: "spellSixBase", abilityVal: 2,
                     abilityNeed: 10 },
        boss: { id: "boss", rarity: "epic", baseHp: 18,
                elems: ["strength"], starter: "strength",
                img: "7", ability: "goblinDeathReplay" },
        // ── «Роща Роста»: карты персонажей её врагов (просил юзер) ────────
        grwBeasts: { id: "grwBeasts", rarity: "common", baseHp: 10,
                     elems: ["growth"], starter: "growth",
                     img: "9", ability: "startPlayAnimal" },
        grwGrove: { id: "grwGrove", rarity: "common", baseHp: 11,
                    elems: ["growth"], starter: "growth",
                    img: "10", ability: "trapEcho" },
        // W381 (юзер): способность «Буйная растительность» — начиная бой
        // разыгрывает случайную карту Растения из колоды на случайную
        // клетку поля боя (startPlayPlant, arenaFlow.startPlayPlant)
        grwWild: { id: "grwWild", rarity: "common", baseHp: 12,
                   elems: ["growth"], starter: "growth",
                   img: "11", ability: "startPlayPlant" },
        grwMagic: { id: "grwMagic", rarity: "common", baseHp: 13,
                    elems: ["growth"], starter: "growth",
                    img: "12", ability: "growthSpellDmg", abilityVal: 1 },
        grwCity: { id: "grwCity", rarity: "rare", baseHp: 14,
                   elems: ["growth"], starter: "growth",
                   img: "13", ability: "firstBuildingGuard" },
        grwControl: { id: "grwControl", rarity: "rare", baseHp: 15,
                      elems: ["growth"], starter: "growth",
                      img: "14", ability: "firstTurnEnergyDown" },
        grwBoss: { id: "grwBoss", rarity: "epic", baseHp: 18,
                   elems: ["growth"], starter: "growth",
                   img: "15", ability: "buildingDeathReplay" },
        // ── «Рыжий лес» (мультицвет Сила+Рост, W54, спека юзера) ─────────
        // «Большой размер» (арт heroes/66.png): ДВУХЦВЕТНЫЙ герой — elems
        // из двух стихий (правило колод: карты обеих стихий + мультицветные
        // с хотя бы одной из них). 16♥, редкая; способность bigStomp:
        // когда ваше существо с уроном 6+ атакует, оно наносит 1 урон
        // базе противника
        sgrBig: { id: "sgrBig", rarity: "rare", baseHp: 16,
                  elems: ["strength", "growth"], starter: "strGro",
                  img: "66", ability: "bigStomp", abilityVal: 1 },
        // «Горящая местность» (W55, спека юзера, арт heroes/67.png): враг
        // 2-го этажа «Рыжего леса». 18♥, редкая; способность burnDeath:
        // когда ВАША постройка умирает, нанесите 1 урон базе противника
        sgrBurn: { id: "sgrBurn", rarity: "rare", baseHp: 18,
                   elems: ["strength", "growth"], starter: "strBurn",
                   img: "67", ability: "burnDeath", abilityVal: 1 },
        // «Безумие стаи» (W56, спека юзера, арт heroes/68.png): враг
        // 3-го этажа «Рыжего леса». 20♥, редкая; способность packFrenzy:
        // когда срабатывает способность СУЩЕСТВА владельца — 1 урон базе
        // противника (точки вызова packFrenzy: призывные хуки addUnit,
        // ogrGrow/afterAttackPush, predator, summonDruidWolf, fleeCoward,
        // druidEnergy)
        sgrPack: { id: "sgrPack", rarity: "rare", baseHp: 20,
                   elems: ["strength", "growth"], starter: "strPack",
                   img: "68", ability: "packFrenzy", abilityVal: 1 },
        // «Эльф-отступник» (W57, спека юзера, арт heroes/69.png): БОСС
        // «Рыжего леса» — последняя комната 3-го этажа (CAVES.sgr.boss →
        // ENCOUNTERS.sgrBoss). 22♥, эпическая; способность baseRage: когда
        // наносится урон базе противника, наносится на 1 урон больше
        // (damageBase — единая точка урона базе)
        sgrApostate: { id: "sgrApostate", rarity: "epic", baseHp: 22,
                       elems: ["strength", "growth"], starter: "strBoss",
                       img: "69", ability: "baseRage", abilityVal: 1 },
        // ── «Белая пуща» (мультицвет Рост+Честь, W61, спека юзера) ─────────
        // «Зелёные рыцари» (арт heroes/70.png): враг 1-го этажа. ДВУХЦВЕТНЫЙ
        // герой — elems из двух стихий. 16♥, редкая; способность buffHeal:
        // когда существо владельца получает усиление, его база лечится на
        // 1 жизнь (onBuff — единый хук усиления в arenaCombat)
        ghKnight: { id: "ghKnight", rarity: "rare", baseHp: 16,
                    elems: ["growth", "honor"], starter: "groHon",
                    img: "70", ability: "buffHeal", abilityVal: 1 },
        // «Долгая прогулка» (арт heroes/71.png): враг 2-го этажа (W65,
        // спека юзера). ДВУХЦВЕТНЫЙ герой Рост+Честь. 18♥, редкая;
        // способность walkHeal: когда ЛЮБОЕ существо перемещается — кроме
        // своего обычного перемещения в начале хода (марша) — его база
        // лечится на 1 жизнь (walkHealTick в arenaCombat; марш зовёт
        // afterMoved с regular=true — лечение не триггерит)
        ghWalk: { id: "ghWalk", rarity: "rare", baseHp: 18,
                  elems: ["growth", "honor"], starter: "groHon",
                  img: "71", ability: "walkHeal", abilityVal: 1 },
        // «Отряд стрелков» (арт heroes/72.png): враг 3-го этажа (W72,
        // спека юзера). ДВУХЦВЕТНЫЙ герой Рост+Честь. 20♥, редкая;
        // способность abilDmg: когда СПОСОБНОСТЬ существа стороны наносит
        // урон — на 1 больше (abilDmgBump в arenaCards; применяет «Выстрел»
        // существ — archerShot: марш, паровой выстрел, залп «Неба в
        // стрелах». Урон заклинаний и выстрелы построек не бустит)
        ghShoot: { id: "ghShoot", rarity: "rare", baseHp: 20,
                   elems: ["growth", "honor"], starter: "groHon",
                   img: "72", ability: "abilDmg", abilityVal: 1 },
        // «Лесной оплот» (арт heroes/73.png): БОСС «Белой пущи» — последняя
        // комната 3-го (последнего) этажа (CAVES.gh.boss →
        // ENCOUNTERS.ghBastion; W73, спека юзера, по аналогии с боссом
        // «Рыжего леса»). ДВУХЦВЕТНЫЙ герой Рост+Честь. 22♥, эпическая;
        // способность bldUnits: все постройки стороны считаются
        // ДОПОЛНИТЕЛЬНО существами для эффектов (effCreature в arenaCards;
        // примеры юзера: «Эльфийский друид» — призыв постройки даёт +1⚡,
        // «Корона леса» — повторяет усиление постройки)
        ghBastion: { id: "ghBastion", rarity: "epic", baseHp: 22,
                     elems: ["growth", "honor"], starter: "groHon",
                     img: "73", ability: "bldUnits", abilityVal: 1 },
        // ── «Небесный дворец» (мультицвет Честь+Мудрость, W75, спека
        // юзера) ─────────────────────────────────────────────────────────────
        // «Кружащая стая» (арт heroes/74.png): враг 1-го этажа. ДВУХЦВЕТНЫЙ
        // герой — elems из двух стихий. 16♥, редкая; способность flyCurse:
        // когда существо владельца с «Полётом» перелетает через существо
        // противника, существо противника получает −1/−1 (перелёт —
        // unitHasFly в arenaFlow). В спеке поле «Стихия: Рост, Честь» —
        // опечатка (противник «для 1 этажа подземелья "Небесный дворец":
        // Честь - Мудрость (двухцветный)», ядро колоды целиком
        // Честь+Мудрость) — элемент honWis
        hwSwarm: { id: "hwSwarm", rarity: "rare", baseHp: 16,
                   elems: ["honor", "wisdom"], starter: "honWis",
                   img: "74", ability: "flyCurse", abilityVal: 1 },
        // «Ответный разряд» (арт heroes/75.png): враг 2-го этажа (W76
        // спека юзера). 18♥, редкая; способность reactShot: когда
        // способность СУЩЕСТВА или ПОСТРОЙКИ владельца срабатывает
        // ВО ВРЕМЯ ХОДА ПРОТИВНИКА — 1 урон случайному врагу (существо/
        // постройка/база противника). Точки вызова reactShotPing
        // (arenaCombat) — места фактического срабатывания способностей,
        // возможных на чужом ходу: «Ответ» (damageUnit), «Крепостной
        // ров»/«Краевой камень» (afterMoved существа противника),
        // «Нищий» (способность на смерть)
        hwDischarge: { id: "hwDischarge", rarity: "rare", baseHp: 18,
                       elems: ["honor", "wisdom"], starter: "honWis",
                       img: "75", ability: "reactShot", abilityVal: 1 },
        // «Магопуты» (арт heroes/76.png): враг 3-го этажа (W77 спека
        // юзера). 20♥, редкая; способность firstCardVoid: ПЕРВАЯ за бой
        // карта, которую противник РАЗЫГРЫВАЕТ (юнит/постройка, заклинание,
        // ловушка — из руки), отменяется: карта и энергия потрачены, эффекта
        // нет (семантика — как у ловушек «Отмена призыва»/«Отмена
        // заклинания»). Перехват heroVoidFirstCancel (arenaCards) в точках
        // розыгрыша карт: arenaActions/aiPlay (юнит, 3 ловушки) и
        // arenaSpells.castSpell/aiPlay (заклинание)
        hwMagebonds: { id: "hwMagebonds", rarity: "rare", baseHp: 20,
                       elems: ["honor", "wisdom"], starter: "honWis",
                       img: "76", ability: "firstCardVoid" },
        // «Сгусток магии» (арт heroes/77.png): БОСС «Небесного дворца» —
        // дальней комната 3-го (последнего) этажа (CAVES.hw.boss →
        // ENCOUNTERS.hwMagicBlob; W78, спека юзера, по аналогии с боссом
        // «Рыжего леса»/«Белой пущи»). ДВУХЦВЕТНЫЙ герой Честь+Мудрость.
        // 22♥, эпическая; способность tutorPick (arenaScene): в начале
        // боя НАХОДИТ в колоде 2 ЛЮБЫЕ карты (выбор владельца — для ИИ
        // самые ценные) и берёт их в руку, после этого сбрасывает 2
        // худшие карты с руки (поправка юзера W78: не случайный добор
        // openTutor, а осознанный поиск по всей колоде)
        hwMagicBlob: { id: "hwMagicBlob", rarity: "epic", baseHp: 22,
                       elems: ["honor", "wisdom"], starter: "honWis",
                       img: "77", ability: "tutorPick", abilityVal: 2 },
        // W79 (спека юзера): «Бешеные шестерни» — враг 1-го этажа
        // «Магодрома» (данж Мудрость+Время). Герой 78 (16♥, редкая,
        // способность secondSummonGain — хук в addUnit (arenaBoard):
        // когда на поле боя приходит ВТОРОЕ существо владельца на этом
        // ходу (приход через «Сдвиг» считается тоже), +1 энергия и
        // +1 карта; до W351 — третье существо и только энергия)
        wtGears: { id: "wtGears", rarity: "rare", baseHp: 16,
                   elems: ["wisdom", "time"], starter: "wisTim",
                   img: "78", ability: "secondSummonGain" },
        // W80 (спека юзера): «Техномагия» — враг 2-го этажа «Магодрома».
        // Герой 79 (18♥, редкая, способность servitorOnSpell — хук в
        // afterSpellPlayed (arenaCards): когда владелец разыгрывает ПЕРВОЕ
        // в этот ход заклинание (W303), призывается жетон «Сервитор» 1/1
        // (Механизм) на случайную из ближайших к базе владельца пустых клеток)
        wtMagic: { id: "wtMagic", rarity: "rare", baseHp: 18,
                   elems: ["wisdom", "time"], starter: "wisTim",
                   img: "79", ability: "servitorOnSpell" },
        // W81 (спека юзера): «Тёмный царь» — враг 3-го этажа «Магодрома».
        // Герой 80 (20♥, редкая, способность summonPain — хук в addUnit
        // (arenaBoard): когда существо владельца приходит в игру, оно
        // наносит 1 урон себе и 1 урон случайному врагу (существу/
        // постройке/базе противника))
        wtDarkKing: { id: "wtDarkKing", rarity: "rare", baseHp: 20,
                      elems: ["wisdom", "time"], starter: "wisTim",
                      img: "80", ability: "summonPain" },
        // W81 (спека юзера): «Искусственный маг» — БОСС последней комнаты
        // 3-го этажа «Магодрома». Герой 81 (22♥, эпическая, способность
        // chaosPlay — ветки в aiPlay: карта с руки разыгрывается с
        // ОТМЕНЁННЫМ эффектом (энергия тратится), взамен бесплатно
        // разыгрывается другая случайная карта руки — chaosFreePlay.
        // W176 (юзер): только ПЕРВАЯ карта за ход, остальные — полноценно)
        wtArtMage: { id: "wtArtMage", rarity: "epic", baseHp: 22,
                     elems: ["wisdom", "time"], starter: "wisTim",
                     img: "81", ability: "chaosPlay" },
        // W82 (спека юзера): «Некро-стражи» — враг 1-го этажа
        // «Некро-раскопок» (данж Время+Тлен). Герой 82 (16♥, редкая,
        // способность secondSummonDig — хук в addUnit (arenaBoard): когда
        // владелец разыгрывает ВТОРОЙ призыв за ход, это второе призванное
        // существо получает «Выкапывание 1»)
        necGuards: { id: "necGuards", rarity: "rare", baseHp: 16,
                     elems: ["time", "decay"], starter: "timDec",
                     img: "82", ability: "secondSummonDig" },
        // W82 (спека юзера): «Река душ» — враг 2-го этажа «Некро-раскопок».
        // Герой 83 (18♥, редкая, способность soulRiver — хуки в killUnit/
        // bounceUnit (arenaDamage): когда существо владельца ПЕРВЫЙ РАЗ
        // ЗА ХОД покидает поле боя, случайная карта с руки сбрасывается,
        // и в освободившуюся клетку призывается Призрак 2/1)
        necSoulRiver: { id: "necSoulRiver", rarity: "rare", baseHp: 18,
                        elems: ["time", "decay"], starter: "necSoulRiver",
                        img: "83", ability: "soulRiver" },
        // W83 (спека юзера): «Биоугроза» — враг 3-го этажа «Некро-раскопок».
        // Герой 84 (20♥, редкая, способность bioReflect — хук в damageUnit
        // (arenaDamage): 1 раз в ход, когда у существа противника
        // уменьшаются жизни на число, база противника получает столько же
        // урона (не больше 2); флаг heroFlags.bioHit сбрасывается
        // в начале каждого хода)
        necBiothreat: { id: "necBiothreat", rarity: "rare", baseHp: 20,
                        elems: ["time", "decay"], starter: "timDec",
                        img: "84", ability: "bioReflect" },
        // W84 (спека юзера): «Изменённый» — БОСС последней комнаты 3-го
        // этажа «Некро-раскопок» (bossLast — dataCards). Герой 85 (22♥,
        // эпическая, способность effectGrow — хук onEffectGain (arenaStatus):
        // когда существо владельца получает эффект (способность/метку),
        // оно получает ещё +1/+1)
        necMutant: { id: "necMutant", rarity: "epic", baseHp: 22,
                     elems: ["time", "decay"], starter: "timDec",
                     img: "85", ability: "effectGrow" },
        // W95 (спека юзера): «Предвратие» — враг 1-го этажа «Портала в
        // бездну» (данж Тлен+Сила). Герой 86 (16♥, редкая, способность
        // lastCardDraw — один раз в ход, когда владелец разыгрывает
        // последнюю карту с руки, он берёт карту; heroLastCardDraw —
        // arenaFlow, хуки после розыгрышей карт)
        dstrGate: { id: "dstrGate", rarity: "rare", baseHp: 16,
                    elems: ["decay", "strength"], starter: "decStr",
                    img: "86", ability: "lastCardDraw" },
        // W97 (спека юзера): «Коробка игрушек» — враг 2-го этажа «Портала
        // в бездну». Герой 87 (18♥, редкая, способность thirdDiscardDraw —
        // W363: когда владелец сбрасывает ТРЕТЬЮ карту за ход, он берёт
        // карту; хук в noteDiscard — arenaCombat, счётчик toyDiscards)
        dstrToyBox: { id: "dstrToyBox", rarity: "rare", baseHp: 18,
                      elems: ["decay", "strength"], starter: "decStr",
                      img: "87", ability: "thirdDiscardDraw" },
        // W100 (спека юзера): «Узилище» — враг 3-го этажа «Портала в
        // бездну». Герой 88 (20♥, редкая, способность hurtSummonMinus —
        // когда существо владельца получает урон, его счётчик «Призыва»
        // тает на 1; хук в damageUnit — arenaDamage)
        dstrPit: { id: "dstrPit", rarity: "rare", baseHp: 20,
                   elems: ["decay", "strength"], starter: "decStr",
                   img: "88", ability: "hurtSummonMinus" },
        // W100 (спека юзера): «Хозяин той стороны» — БОСС «Портала в
        // бездну», последняя комната 3-го этажа. Герой 89 (22♥, эпическая,
        // способность discardSummonMinus — когда владелец скидывает карту,
        // случайный счётчик «Призыва» его существ тает на 1; хук в
        // noteDiscard — arenaCombat)
        dstrMaster: { id: "dstrMaster", rarity: "epic", baseHp: 22,
                      elems: ["decay", "strength"], starter: "decStr",
                      img: "89", ability: "discardSummonMinus" },
        // ── «Подземные ключи»: карты персонажей врагов (просил юзер).
        // 1-й этаж (арт heroes/17.png): Мудрость, 10♥, первое заклинание
        // боя даёт владельцу 2 энергии (firstSpellEnergy);
        // 2-й этаж (арт heroes/18.png): Мудрость, 11♥, первое за ход
        // срабатывание своей ловушки даёт владельцу 1 энергию
        // (firstTrapEnergy; W386 — правка юзера);
        // 3-й этаж (арт heroes/19.png): Мудрость, 12♥, первое за ход
        // срабатывание способности своего элементаля даёт владельцу
        // 1 энергию (elementalEnergy; W386 — правка юзера).
        // 4-й этаж (арт heroes/20.png): Мудрость, 13♥, при накладывании
        // «Заморожен» на существо оно получает 2 урона (frozenHurt; W386).
        // 5-й этаж (арт heroes/21.png): Мудрость, 14♥, ваши заклинания
        // Мудрости ценой 4 стоят на 1 энергию меньше (wis4SpellDiscount).
        // 6-й этаж (арт heroes/22.png): Мудрость, 15♥, первая ваша
        // сыгранная за ход постройка стоит на 1 энергию дешевле
        // (firstBuildingDiscount; W428 — за ход и 1⚡).
        // Способности работают у обеих сторон.
        wisBreeze: { id: "wisBreeze", rarity: "common", baseHp: 10,
                     elems: ["wisdom"], starter: "wisdom",
                     img: "17", ability: "firstSpellEnergy", abilityVal: 2 },
        wisWater: { id: "wisWater", rarity: "common", baseHp: 11,
                    elems: ["wisdom"], starter: "wisdom",
                    img: "18", ability: "firstTrapEnergy", abilityVal: 1 },
        wisSpirits: { id: "wisSpirits", rarity: "common", baseHp: 12,
                      elems: ["wisdom"], starter: "wisdom",
                      img: "19", ability: "elementalEnergy", abilityVal: 1 },
        wisFlurry: { id: "wisFlurry", rarity: "common", baseHp: 13,
                     elems: ["wisdom"], starter: "wisdom",
                     img: "20", ability: "frozenHurt", abilityVal: 2 },
        wisMaster: { id: "wisMaster", rarity: "rare", baseHp: 14,
                     elems: ["wisdom"], starter: "wisdom",
                     img: "21", ability: "wis4SpellDiscount", abilityVal: 1 },
        wisCity: { id: "wisCity", rarity: "rare", baseHp: 15,
                   elems: ["wisdom"], starter: "wisdom",
                   img: "22", ability: "firstBuildingDiscount", abilityVal: 1 },
        // Главарь «Подземных ключей» (арт heroes/23.png): Эпическая,
        // Мудрость, 18♥, первая сработавшая за бой способность вашего Мага
        // срабатывает дважды (firstMageDouble). В бою босс получает ещё
        // +2♥ за этаж — как главари других подземелий.
        wisMad: { id: "wisMad", rarity: "epic", baseHp: 18,
                  elems: ["wisdom"], starter: "wisdom",
                  img: "23", ability: "firstMageDouble", abilityVal: 1 },
        // ── «Земли мёртвых»: карта персонажа врага (просил юзер).
        // 1-й этаж (арт heroes/25.png): Тлен, 10♥, начиная бой разыгрывает
        // случайного Скелета из колоды на случайную клетку поля боя
        // (без траты энергии) — startPlaySkeleton, см. arenaFlow.
        decBones: { id: "decBones", rarity: "common", baseHp: 10,
                    elems: ["decay"], starter: "decay",
                    img: "25", ability: "startPlaySkeleton" },
        // 2-й этаж (арт heroes/26.png): Тлен, 11♥, начиная бой берёт
        // дополнительное случайное заклинание стихии Тлен из колоды
        // W381 (юзер): способность «Чёрная магия» — в начале своего хода
        // противник теряет 1 жизнь (darkMagicDrain в upkeep,
        // arenaUpkeep.heroDarkMagicDrain)
        decBlack: { id: "decBlack", rarity: "common", baseHp: 11,
                    elems: ["decay"], starter: "decay",
                    img: "26", ability: "darkMagicDrain" },
        // 3-й этаж (арт heroes/27.png): Тлен, 12♥, при первом за бой
        // срабатывании своей способности «Выкапливание» берёт 1 карту
        // и получает 1 энергию
        decUnder: { id: "decUnder", rarity: "common", baseHp: 12,
                    elems: ["decay"], starter: "decay",
                    img: "27", ability: "firstDigReward" },
        // 4-й этаж (арт heroes/28.png): Тлен, 13♥, первая за бой карта,
        // чей эффект сбросил карты, после своего розыгрыша возвращается
        // в руку (playCtx/noteDiscard — см. arenaCombat)
        decMind: { id: "decMind", rarity: "common", baseHp: 13,
                   elems: ["decay"], starter: "decay",
                   img: "28", ability: "firstDiscardReplay" },
        // 5-й этаж (арт heroes/29.png): Тлен, 14♥, W363: ваши существа
        // с уроном 1 наносят существам и постройкам противника на 1 урон
        // больше (armyDmg — damageUnit/crushHit)
        decArmy: { id: "decArmy", rarity: "rare", baseHp: 14,
                   elems: ["decay"], starter: "decay",
                   img: "29", ability: "armyDmg" },
        // 6-й этаж (арт heroes/30.png): Тлен, 15♥, первая за бой гибель
        // СВОЕГО существа лечит базу владельца на 3 (firstDeathHeal —
        // хук в killUnit)
        decThirst: { id: "decThirst", rarity: "rare", baseHp: 15,
                     elems: ["decay"], starter: "decay",
                     img: "30", ability: "firstDeathHeal" },
        // «Архилич» (босс «Земель мёртвых», просил юзер): W430 — ВСЕ
        // Эпические карты владельца стоят на 1 энергию дешевле (epicDiscount
        // в effCost, arenaCards); было — первая за бой на 2 энергии дешевле
        decLich: { id: "decLich", rarity: "epic", baseHp: 18,
                   elems: ["decay"], starter: "decay",
                   img: "31", ability: "epicDiscount", abilityVal: 1 },
        // Леон фон Орэ (просил юзер): Честь (белая), 15♥, первый за бой
        // урон по существу владельца — столько же урона базе противника
        // (firstHurtReflect — хук в damageUnit). Спрайт героя —
        // конный рыцарь kni_hor_256 (W198, арт юзера); существа Чести —
        // лист рыцаря knight_256
        leon: {
            id: "leon", rarity: "common",
            baseHp: 15, elems: ["honor"], starter: "honor",
            img: "32", ability: "firstHurtReflect",
        },
        // «Мятежники» (1-й этаж «Залов Чести», просил юзер): Честь (белая),
        // 10♥, ПЕРВЫЕ ТРИ призванных в бою существа (любой стихии) получают
        // «Скорость 1» (firstHonorDash — W367; summonDash сразу после призыва;
        // если у существа своя «Скорость 1», геройский рывок даётся ПОВЕРХ
        // — «Скорость» складывается, просил юзер). Спрайт — heroes/33.png
        honRebels: { id: "honRebels", rarity: "common", baseHp: 10,
                     elems: ["honor"], starter: "honor",
                     img: "33", ability: "firstHonorDash", abilityVal: 1 },
        // «Конница» (2-й этаж «Залов Чести», просил юзер): КАЖДОЕ ваше
        // существо СО СВОЕЙ «Скоростью» (dash1/dashN) получает при призыве
        // +1 к урону (speedSummonAtk — до рывка, удар рывком уже усиленный).
        // Спрайт — heroes/34.png
        honCavalry: { id: "honCavalry", rarity: "common", baseHp: 11,
                      elems: ["honor"], starter: "honor",
                      img: "34", ability: "speedSummonAtk", abilityVal: 1 },
        // «Укрепления» (3-й этаж «Залов Чести», просил юзер): Честь
        // (белая), 12♥, начиная бой берёт дополнительную случайную карту
        // ПОСТРОЙКИ из колоды (startDrawBuilding — heroStartDraw в
        // arenaFlow). Спрайт — heroes/35.png
        honRampart: { id: "honRampart", rarity: "common", baseHp: 12,
                      elems: ["honor"], starter: "honor",
                      img: "35", ability: "startDrawBuilding" },
        // «Святость» (4-й этаж «Залов Чести», просил юзер): W369 — когда
        // вы разыгрываете заклинание стихии Честь, случайный союзник
        // (ваше существо, постройка или база) получает 1 жизнь
        // (honorSpellAllyHeal — castSpell/aiPlayCard)
        honZealot: { id: "honZealot", rarity: "common", baseHp: 13,
                     elems: ["honor"], starter: "honor",
                     img: "36", ability: "honorSpellAllyHeal" },
        // «Отряд соседа» (5-й этаж «Залов Чести», просил юзер): способности
        // СУЩЕСТВ ЧЕСТИ стороны активируются дополнительный раз, при этом эти
        // существа получают 1 урон (W378, юзер; было: первая за бой — дважды).
        // honorRelay — honorRelayAct в arenaCards, образец «Безумный маг».
        // Спрайт — heroes/37.png
        honNeighbor: { id: "honNeighbor", rarity: "rare", baseHp: 14,
                       elems: ["honor"], starter: "honor",
                       img: "37", ability: "honorRelay" },
        // «Великая битва» (6-й этаж «Залов Чести», просил юзер): Честь
        // (белая), 15♥, в начале боя ОБА игрока призывают случайное
        // существо из своей колоды — в ряд, ближайший к своей базе, в
        // случайную пустую клетку, без траты энергии (greatBattle —
        // greatBattleSummon в arenaCards, вызов из enter арены).
        // Спрайт — heroes/38.png
        honGreatBattle: { id: "honGreatBattle", rarity: "rare", baseHp: 15,
                          elems: ["honor"], starter: "honor",
                          img: "38", ability: "greatBattle" },
        // «Претендент на трон» (босс «Залов Чести», на каждом из 6 этажей,
        // просил юзер): Честь (белая), 18♥, Эпическая. Способность
        // throneGuard: когда у базы ВЛАДЕЛЬЦА меньше 10 жизней и она
        // получает жизни, она получает на 1 жизнь больше (healBase).
        // Спрайт — heroes/39.png
        honThrone: { id: "honThrone", rarity: "epic", baseHp: 18,
                     elems: ["honor"], starter: "honor",
                     img: "39", ability: "throneGuard" },
        // Тордин Изобретатель (просил юзер): Время (фиолетовая), 15♥,
        // первые два призванных в бою существа противника убираются
        // с поля боя и получают «Сдвиг 3» (firstEnemyDelay — хук в addUnit,
        // счётчик в heroFlags.enemySummonDelay). Спрайт — heroes/40.png
        tordin: {
            id: "tordin", rarity: "common",
            baseHp: 15, elems: ["time"], starter: "time",
            img: "40", ability: "firstEnemyDelay", abilityVal: 3,
        },
        // «Бой во времени» (противник 1-го этажа данжа Времени, просил
        // юзер): Время (фиолетовая), 10♥, обычная. Способность
        // startPlayDelayed — в начале боя разыгрывает случайный призыв со
        // «Сдвигом» из колоды в случайную клетку поля боя (W352, юзер;
        // было: берёт два случайных призыва в руку, W99; startPlayDelayed
        // в arenaFlow). Спрайт — heroes/41.png
        timBattle: {
            id: "timBattle", rarity: "common",
            baseHp: 10, elems: ["time"], starter: "time",
            img: "41", ability: "startPlayDelayed",
        },
        // «Долгий сдвиг» (противник 2-го этажа данжа Времени, просил
        // юзер): Время (фиолетовая), 11♥, обычная. Способность
        // firstDelayMinus — ПЕРВЫЕ ТРИ за бой призыва стороны со
        // «Сдвигом» (из своей карты) приходят на 1 ход раньше
        // (W99 — спека юзера; было первый; addUnit).
        // Спрайт — heroes/47.png
        longShift: {
            id: "longShift", rarity: "common",
            baseHp: 11, elems: ["time"], starter: "time",
            img: "47", ability: "firstDelayMinus", abilityVal: 1,
        },
        // «В прошлое» (противник 3-го этажа данжа Времени, просил юзер):
        // Время (фиолетовая), 12♥, обычная. Способность firstReturnPlus —
        // первые ДВА за бой призыва стороны со «Возвратом» приходят с
        // счётчиком на 2 больше (W99 — спека юзера; было первый; addUnit).
        // Спрайт — heroes/48.png
        intoTime: {
            id: "intoTime", rarity: "common",
            baseHp: 12, elems: ["time"], starter: "time",
            img: "48", ability: "firstReturnPlus", abilityVal: 2,
        },
        // «Стройка» (противник 4-го этажа данжа Времени, просил юзер):
        // Время (фиолетовая), 13♥, обычная. Способность startBuildingPlay —
        // в начале боя разыгрывает случайную постройку с руки БЕСПЛАТНО
        // (startBuildingPlay в arenaFlow, зовётся из enter рядом с
        // «Великой битвой»). Спрайт — heroes/49.png
        timBuild: {
            id: "timBuild", rarity: "common",
            baseHp: 13, elems: ["time"], starter: "time",
            img: "49", ability: "startBuildingPlay",
        },
        // «Опасности парадоксов» (противник 5-го этажа данжа Времени,
        // просил юзер): Время (фиолетовая), 14♥, редкая. Способность
        // trapReplay — первая за бой ловушка СТОРОНЫ, разыгранная картой,
        // повторяется в случайную клетку поля боя без траты энергии
        // (armTrap в arenaTraps). Спрайт — heroes/50.png
        paradox: {
            id: "paradox", rarity: "rare",
            baseHp: 14, elems: ["time"], starter: "time",
            img: "50", ability: "trapReplay", abilityVal: 1,
        },
        // «Поиск ответов» (6-й этаж данжа Времени, просил юзер): Время,
        // 15♥, редкая. Способность openTutor — в начале игры добрать 3
        // карты и после этого сбросить 3 карты с руки (arenaScene,
        // сразу после стартовой раздачи). Спрайт — heroes/51.png
        answers: {
            id: "answers", rarity: "rare",
            baseHp: 15, elems: ["time"], starter: "time",
            img: "51", ability: "openTutor", abilityVal: 3,
        },
        // Босс «Логова Времени» (просил юзер): «Тёмный владыка» —
        // Эпическая, Время, 18♥. Способность baseReflect: первый за бой
        // урон БАЗЕ владельца отражается — базе противника наносится
        // столько же (damageBase; босс стоит на каждом этаже данжа,
        // как главари других подземелий). Спрайт — heroes/52.png
        darklord: {
            id: "darklord", rarity: "epic",
            baseHp: 18, elems: ["time"], starter: "time",
            img: "52", ability: "baseReflect",
        },
        // ── «Охранники мостов» (просил юзер): бродячие враги открытого
        // мира, патрулируют мосты через реки в зонах своих стихий.
        // Общий принцип: 16♥, обычная; при гибели СВОЕГО существа СВОЕЙ
        // стихии срабатывает способность (каждый раз, не «первый за бой»).
        // Спрайты в мире — спрайтшиты существ стихии (как у охраны данжей).
        // Способности работают у обеих сторон (хуки в killUnit,
        // arenaDamage.js).
        // «Охранник Силы» (heroes/42.png): при гибели своего существа
        // Силы наносит 1 урон случайному существу или постройке противника
        // (elemDeathSnipe).
        strGuard: {
            id: "strGuard", rarity: "common",
            baseHp: 16, elems: ["strength"], starter: "strength",
            img: "42", ability: "elemDeathSnipe", abilityVal: 1,
        },
        // «Охранник Роста» (heroes/43.png): при гибели своего существа
        // Роста случайное ваше существо получает +1 к жизням (elemDeathHp)
        grwGuard: {
            id: "grwGuard", rarity: "common",
            baseHp: 16, elems: ["growth"], starter: "growth",
            img: "43", ability: "elemDeathHp", abilityVal: 1,
        },
        // «Охранник Мудрости» (heroes/44.png): при гибели своего существа
        // Мудрости возьмите карту, затем скиньте карту с руки на выбор
        // (elemDeathLoot; выбор игрока — панель сброса в начале его хода,
        // как у «Торговца»; ИИ сбрасывает сам)
        wisGuard: {
            id: "wisGuard", rarity: "common",
            baseHp: 16, elems: ["wisdom"], starter: "wisdom",
            img: "44", ability: "elemDeathLoot", abilityVal: 1,
        },
        // «Охранник Тлена» (heroes/45.png): при гибели своего существа
        // Тлена верните карту призыва из сброса в руку, затем скиньте
        // карту с руки на выбор (elemDeathReturn)
        decGuard: {
            id: "decGuard", rarity: "common",
            baseHp: 16, elems: ["decay"], starter: "decay",
            img: "45", ability: "elemDeathReturn", abilityVal: 1,
        },
        // «Охранник Чести» (heroes/46.png): при гибели своего существа
        // Чести, если у вашей базы 3 жизни и меньше, вылечите ей 1 жизнь
        // (elemDeathMend)
        honGuard: {
            id: "honGuard", rarity: "common",
            baseHp: 16, elems: ["honor"], starter: "honor",
            img: "46", ability: "elemDeathMend", abilityVal: 1,
        },
        // «Охранник Времени» (heroes/53.png, просил юзер): при гибели
        // своего существа Времени у одного случайного вашего существа
        // в «Сдвиге» (значок-счётчик ещё тает) «Сдвиг» уменьшается на 1
        // (elemDeathDelay — guardDeathAct)
        timGuard: {
            id: "timGuard", rarity: "common",
            baseHp: 16, elems: ["time"], starter: "time",
            img: "53", ability: "elemDeathDelay", abilityVal: 1,
        },
        // ── «Простые» враги открытого мира (просил юзер W29): случайные
        // враги точек спавна зон, способности нет. Ядро колоды НЕ
        // фиксировано — 17 случайных Обычных карт стихии при спавне
        // (dataCards.wildDeck); победа над одним усиливает всех
        // одноимённых: +1 макс. жизнь и +1 Редкая карта в ядро.
        // W238 (спека юзера): simple — «простой герой без способностей»:
        // только с ним начинаются испытания 2-го этажа «Пути звезды»
        strSimple: { id: "strSimple", rarity: "common", baseHp: 8, simple: true,
                     elems: ["strength"], starter: "strength", img: "54" },
        grwSimple: { id: "grwSimple", rarity: "common", baseHp: 8, simple: true,
                     elems: ["growth"], starter: "growth", img: "55" },
        wisSimple: { id: "wisSimple", rarity: "common", baseHp: 8, simple: true,
                     elems: ["wisdom"], starter: "wisdom", img: "56" },
        honSimple: { id: "honSimple", rarity: "common", baseHp: 8, simple: true,
                     elems: ["honor"], starter: "honor", img: "57" },
        decSimple: { id: "decSimple", rarity: "common", baseHp: 8, simple: true,
                     elems: ["decay"], starter: "decay", img: "58" },
        timSimple: { id: "timSimple", rarity: "common", baseHp: 8, simple: true,
                     elems: ["time"], starter: "time", img: "59" },
        // ── «Разбойники» — РЕДКИЕ бродячие враги открытого мира (просил
        // юзер W40, арты heroes/60–65.png): база 12♥, ядро колоды НЕ
        // фиксировано — 8 Обычных + 3 Редких + 1 Эпическая карта стихии
        // при спавне (dataCards.raiderDeck). Способности — «первый раз
        // за бой»: Сила — убив существо, бьёт 2 по случайному существу
        // (firstKillSnipe); Рост — ударив базу, бьёт 4 по случайной
        // постройке (firstBaseHitBuild); Мудрость — сыграв заклинание,
        // получает 2⚡ (firstSpellEnergy); Честь — атаковав существо,
        // лечит базе 2♥ (firstAttackHeal); Тлен — нанеся урон существу,
        // даёт «Возврат 1» случайному своему (firstDmgReturn); Время —
        // оставшись без карт в руке, берёт 2 (emptyHandDraw).
        // Способности работают у обеих сторон
        strRaider: { id: "strRaider", rarity: "rare", baseHp: 12,
                     elems: ["strength"], starter: "strength",
                     img: "60", ability: "firstKillSnipe", abilityVal: 2 },
        grwRaider: { id: "grwRaider", rarity: "rare", baseHp: 12,
                     elems: ["growth"], starter: "growth",
                     img: "61", ability: "firstBaseHitBuild", abilityVal: 4 },
        wisRaider: { id: "wisRaider", rarity: "rare", baseHp: 12,
                     elems: ["wisdom"], starter: "wisdom",
                     img: "62", ability: "firstSpellEnergy", abilityVal: 2 },
        decRaider: { id: "decRaider", rarity: "rare", baseHp: 12,
                     elems: ["decay"], starter: "decay",
                     img: "64", ability: "firstDmgReturn", abilityVal: 1 },
        honRaider: { id: "honRaider", rarity: "rare", baseHp: 12,
                     elems: ["honor"], starter: "honor",
                     img: "63", ability: "firstAttackHeal", abilityVal: 2 },
        timRaider: { id: "timRaider", rarity: "rare", baseHp: 12,
                     elems: ["time"], starter: "time",
                     img: "65", ability: "emptyHandDraw", abilityVal: 2 },
        // ── МИРОВОЙ БОСС «Акралон» (W136, спека юзера) ────────────────────
        // ТРЁХЦВЕТНЫЙ герой Рост+Мудрость+Тлен (арт heroes/90.png), 30♥,
        // легендарная. Появляется в открытом мире раз в 20 игровых дней,
        // по очереди с Матузоргом (W209; world.js, boss-логика); награда —
        // фиксированная карта «Дары Акралона» (ENCOUNTERS.akralon.reward),
        // не «1 из 3». Способность
        // turnElemDiscount: в начале КАЖДОГО своего хода случайно
        // выбирается одна из его стихий — карты этой стихии (включая
        // мультицветные с ней) стоят на 1 энергию дешевле до конца хода
        // (roll в upkeep, скидка в effCost). deckMin 42 — минимум его
        // колоды (редактор колоды не даст собрать меньше, когда карта
        // героя захвачена). Способность работает у обеих сторон, как у
        // всех персонажей
        akralon: { id: "akralon", rarity: "legendary", baseHp: 30,
                   elems: ["growth", "wisdom", "decay"], starter: "akralon",
                   img: "90", ability: "turnElemDiscount", abilityVal: 1,
                   deckMin: 42 },
        // ── МИРОВОЙ БОСС «Матузорг» (W137, спека юзера) ───────────────────
        // Второй трёхцветный мировой босс: Сила+Время+Честь (арт
        // heroes/91.png), 30♥, легендарная. Ведёт себя как «Акралон»
        // (world.js), вылетает по очереди с ним (W209: 20-й, 40-й… день).
        // Награда — его
        // уникальная карта «Дары Матузорга» (ENCOUNTERS.matuzorg.reward).
        // Способность та же turnElemDiscount — roll по ЕГО стихиям;
        // deckMin 42, ядро = РОВНО 42 карты
        matuzorg: { id: "matuzorg", rarity: "legendary", baseHp: 30,
                    elems: ["strength", "time", "honor"], starter: "matuzorg",
                    img: "91", ability: "turnElemDiscount", abilityVal: 1,
                    deckMin: 42 },
        // ── УЧИТЕЛЯ «Пути звезды» (W238, спека юзера): враги испытаний
        // 2-го этажа финального подземелья, по одному на стихию (арт
        // heroes/92–97), 18♥, эпические. Способности работают у обеих
        // сторон (захваченная карта — у игрока):
        //   emptyFieldSummon     Сила: в начале своего хода нет своих
        //                        существ на поле — случайное существо из
        //                        колоды в случайную пустую клетку около
        //                        своей базы (W355; было — любая клетка)
        //   energyOnlyBonus      Рост: в конце хода энергии не было и шкала
        //                        дала только энергию, без добора карт, —
        //                        +1⚡ сверху
        //   handMaxPlus          Мудрость: лимит руки в конце хода +2 (7 → 9)
        //   returnEnergy         Время: КАЖДОЕ своё существо вернулось
        //                        с поля в руку — +1⚡ (без «первого за ход»)
        //   buildingDeathFortify Честь: своя постройка умерла — случайная
        //                        своя постройка 0/+1
        //   deathPing            Тлен: своё существо умерло — 1 урон
        //                        случайному врагу (существо/постройка/база)
        starStr: { id: "starStr", rarity: "epic", baseHp: 18,
                   elems: ["strength"], starter: "strength",
                   img: "92", ability: "emptyFieldSummon" },
        starGrw: { id: "starGrw", rarity: "epic", baseHp: 18,
                   elems: ["growth"], starter: "growth",
                   img: "93", ability: "energyOnlyBonus", abilityVal: 1 },
        starWis: { id: "starWis", rarity: "epic", baseHp: 18,
                   elems: ["wisdom"], starter: "wisdom",
                   img: "94", ability: "handMaxPlus", abilityVal: 2 },
        starTim: { id: "starTim", rarity: "epic", baseHp: 18,
                   elems: ["time"], starter: "time",
                   img: "95", ability: "returnEnergy", abilityVal: 1 },
        starHon: { id: "starHon", rarity: "epic", baseHp: 18,
                   elems: ["honor"], starter: "honor",
                   img: "96", ability: "buildingDeathFortify", abilityVal: 1 },
        starDec: { id: "starDec", rarity: "epic", baseHp: 18,
                   elems: ["decay"], starter: "decay",
                   img: "97", ability: "deathPing", abilityVal: 1 },
        // ── ТАННАР (W284, спека юзера): ПОСЛЕДНИЙ босс «Пути звезды»,
        // 3-й этаж (Зал звезды). Шестицветный герой (арт heroes/98.png),
        // 40♥, легендарный; минимальная колода — 60 карт. Способность
        // elemCounters: 6 счётчиков стихий; карта с ещё не «наполненной»
        // стихией отменяется и ставит её счётчик в 1 (W351: у многоцветной
        // — только ОДИН случайный из пустых); весь урон его карт/существ/
        // источников растёт на сумму счётчиков стихий источника
        // (arenaCards/arenaDamage).
        tannar: { id: "tannar", rarity: "legendary", baseHp: 40,
                  elems: ["strength", "growth", "wisdom", "time",
                          "honor", "decay"],
                  starter: "tannar", img: "98", ability: "elemCounters",
                  deckMin: 60 },
        // ── СПЕКТР (W299, спека юзера): СЕКРЕТНЫЙ герой подземелья Тлена
        // («Земли мёртвых»). Карта heroes/99.png, 20♥, редкая, стихия Тлен.
        // Способность crowdDrain: в начале своего хода, если у противника
        // суммарно больше 3 существ и построек, противник теряет 1 жизнь,
        // а владелец получает 1 жизнь за каждое превышение (upkeep —
        // arenaUpkeep.js; порог 3 — правка юзера W307, было 4). В обычные
        // таблицы врагов (MOB_TABLES/CAVES) НЕ входит: спавнится только
        // секретным событием (dungeonGen.ensureSecret, реестр
        // GAME_DATA.SECRET_HEROES) после зачистки всех этажей подземелья,
        // в лигу/турниры попадает отдельным списком (arenaCup.pool /
        // sim_fast). Ядро колоды — 18 карт спеки
        // (ENCOUNTERS.spectre.core и STARTER_DECKS.spectre). Вкладка
        // «Герои» и картотека — HERO_FOE_ORDER. deckMin нет: 18 карт — не
        // минимум, а ядро противника.
        spectre: { id: "spectre", rarity: "rare", baseHp: 20,
                   elems: ["decay"], starter: "spectre",
                   img: "99", ability: "crowdDrain", abilityVal: 1 },
        // ── МИЦЕЛИЙ (W310, спека юзера): СЕКРЕТНЫЙ герой «Рощи Роста»
        // (growth). Карта heroes/100.png, 20♥, редкая, стихия Рост.
        // Способность effectHarvest: в начале своего хода за каждый РАЗНЫЙ
        // эффект (метку-состояние) на существах и постройках противника
        // случайное СВОЁ существо получает случайно либо +1 к урону, либо
        // +1 к жизням (W319: было +1/+1 сразу); выбор случайного
        // существа — заново для каждого эффекта (heroEffectHarvest —
        // arenaUpkeep). В обычные
        // таблицы врагов (MOB_TABLES/CAVES) НЕ входит: спавнится только
        // секретным событием (dungeonGen.ensureSecret, реестр
        // GAME_DATA.SECRET_HEROES) после зачистки всех этажей «Рощи Роста»,
        // в лигу/турниры попадает тем же реестром (arenaCup.pool /
        // sim_fast). Ядро колоды — 18 карт спеки
        // (ENCOUNTERS.mycGrowth.core и STARTER_DECKS.mycGrowth).
        mycGrowth: { id: "mycGrowth", rarity: "rare", baseHp: 20,
                     elems: ["growth"], starter: "growth",
                     img: "100", ability: "effectHarvest" },
        // ── НЕПОБЕЖДЁННЫЙ (W323, спека юзера): СЕКРЕТНЫЙ герой «Залов
        // Чести» (honor). Карта heroes/101.png, 20♥, редкая, стихия Честь.
        // Способность startTurnProtect: в начале своего хода случайное СВОЁ
        // существо получает «Защиту 1»; если «Защита» у него уже есть —
        // она увеличивается на 1 (складывается, бейдж показывает сумму;
        // heroStartTurnProtect — arenaUpkeep). В обычные таблицы врагов
        // (MOB_TABLES/CAVES) НЕ входит: спавнится только секретным
        // событием (dungeonGen.ensureSecret, реестр
        // GAME_DATA.SECRET_HEROES) после зачистки всех 6 этажей «Залов
        // Чести», в лигу/турниры попадает тем же реестром (arenaCup.pool /
        // sim_fast). Ядро колоды — 18 карт спеки
        // (ENCOUNTERS.honPure.core и STARTER_DECKS.honPure).
        honPure: { id: "honPure", rarity: "rare", baseHp: 20,
                   elems: ["honor"], starter: "honor",
                   img: "101", ability: "startTurnProtect", abilityVal: 1 },
        // ── ПОДЖИГАТЕЛЬ (W327, спека юзера): СЕКРЕТНЫЙ герой подземелья
        // Силы («Гоблинские пещеры», cave gob). Карта heroes/102.png, 20♥,
        // редкая, стихия Сила. Способность burnReturn: в начале своего
        // хода ОДНА случайная карта, сожжённая в этом бою, возвращается
        // в колоду (на случайное место; журнал сожжённых —
        // B.burnedCards, пишет noteBurned из всех точек «Сожжения»;
        // heroBurnReturn — arenaUpkeep). В обычные таблицы врагов
        // (MOB_TABLES/CAVES) НЕ входит: спавнится только секретным
        // событием (dungeonGen.ensureSecret, реестр
        // GAME_DATA.SECRET_HEROES) после зачистки всех 6 этажей
        // «Гоблинских пещер», в лигу/турниры попадает тем же реестром
        // (arenaCup.pool / sim_fast). Ядро колоды — 18 карт спеки
        // (ENCOUNTERS.strFire.core и STARTER_DECKS.strFire).
        strFire: { id: "strFire", rarity: "rare", baseHp: 20,
                   elems: ["strength"], starter: "strFire",
                   img: "102", ability: "burnReturn" },
        // ── КЛЕЙТРОНИК (W343, спека юзера; W342 — СЕКРЕТНЫЙ герой
        // подземелья Времени «Логово Времени», cave tim). Карта
        // heroes/103.png, 20♥, редкая, стихия Время. Способность
        // summonTypeBlast (W345 — поправка юзера: только ПЕРВОЕ за ход
        // существо): когда ваше первое за ход существо приходит на поле боя,
        // оно наносит 1 урон случайному врагу за каждое ДРУГОЕ существо и
        // постройку на поле боя (обе стороны; само пришедшее существо не
        // считается), совпадающих по типу с пришедшим существом; новая
        // случайная цель выбирается на каждый удар (A.heroSummonTypeBlast в
        // arenaBoard, счёт типов — A.fieldTypeMatchCount в arenaCards, флаг
        // «первое за ход» — heroFlags.summonBlastTurn).
        // Работает у обеих сторон.
        // В обычные таблицы врагов (MOB_TABLES/CAVES) НЕ входит: спавнится
        // только секретным событием (dungeonGen.ensureSecret, реестр
        // GAME_DATA.SECRET_HEROES) после зачистки всех 6 этажей «Логова
        // Времени», в лигу/турниры попадает тем же реестром
        // (arenaCup.pool / sim_fast). Ядро колоды — 18 карт спеки
        // (ENCOUNTERS.claytronic.core и STARTER_DECKS.claytronic).
        claytronic: { id: "claytronic", rarity: "rare", baseHp: 20,
                      elems: ["time"], starter: "claytronic",
                      img: "103", ability: "summonTypeBlast" },
        // ── СЧЕТОВОД (W347, спека юзера): СЕКРЕТНЫЙ герой подземелья
        // Мудрости («Подземные ключи», cave wis). Карта heroes/104.png,
        // 20♥, редкая, стихия Мудрость. Способность costBan: в начале
        // своего хода владелец выбирает число 0..9 (игрок — панелью,
        // ИИ — эвристикой aiPickCostBan); карты с этой стоимостью
        // нельзя разыгрывать НИ ОДНОЙ стороне до начала следующего
        // хода владельца — то есть весь его полуход И полуход противника.
        // Работает у обеих сторон. В обычные таблицы врагов
        // (MOB_TABLES/CAVES) НЕ входит: спавнится только секретным
        // событием (dungeonGen.ensureSecret, реестр
        // GAME_DATA.SECRET_HEROES) после зачистки всех 6 этажей
        // «Подземных ключей», в лигу/турниры попадает тем же реестром
        // (arenaCup.pool / sim_fast). Ядро колоды — 18 карт спеки
        // (ENCOUNTERS.accountant.core и STARTER_DECKS.accountant).
        accountant: { id: "accountant", rarity: "rare", baseHp: 20,
                      elems: ["wisdom"], starter: "accountant",
                      img: "104", ability: "costBan" },
        // ── ШЕСТИГЛАВЫЙ (W374, спека юзера; W376 — правка способности):
        // финальный босс мира (см. docs/lore.md). Шестицветный герой (карта
        // heroes/105.png), 50♥, легендарный; минимальная колода — 60 карт.
        // Способность baseSwapLow (W376): ОДИН раз за игру, в начале своего
        // хода, если у его базы 15 жизней или меньше (и она жива) и на поле
        // боя есть его существо — случайное своё существо гибнет, затем
        // текущие жизни баз меняются местами с противником — максимум
        // жизней не меняется (arenaUpkeep.heroSwapBaseLives). Работает у
        // ОБЕИХ сторон. Квест и налёты в открытом мире — sixHead.js (W396);
        // участвует в лиге/турнирах реестром GAME_DATA.LEAGUE_HEROES
        // (arenaCup.pool, sim_fast) и во вкладке «Герои» (HERO_FOE_ORDER).
        // Ядро — ровно 60 карт спеки (ENCOUNTERS.sixHead.core и
        // STARTER_DECKS.sixHead).
        sixHead: { id: "sixHead", rarity: "legendary", baseHp: 50,
                   elems: ["strength", "growth", "wisdom", "time",
                           "honor", "decay"],
                   starter: "sixHead", img: "105", ability: "baseSwapLow",
                   deckMin: 60 },
    };
    const HERO_ORDER = ["gorbag", "elmir", "mira", "mortis", "leon", "tordin"];
    // Порядок карт персонажей противников во вкладке «Герои»: гоблинские
    // пещеры, затем Роща Роста, затем «Подземные ключи» (просил юзер)
    const HERO_FOE_ORDER = ["gob", "gobBig", "gobTrap", "gobFire", "gobElite",
        "gobMaster", "boss",
        "grwBeasts", "grwGrove", "grwWild", "grwMagic", "grwCity",
        "grwControl", "grwBoss",
        "sgrBig", // «Рыжий лес»: двухцветный враг 1-го этажа (W54)
        "sgrBurn", // «Горящая местность»: враг 2-го этажа (W55)
        "sgrPack", // «Безумие стаи»: враг 3-го этажа (W56)
        "sgrApostate", // «Эльф-отступник»: босс «Рыжего леса» (W57)
        "ghKnight", // «Зелёные рыцари»: враг 1-го этажа «Белой пущи» (W61)
        "ghWalk", // «Долгая прогулка»: враг 2-го этажа «Белой пущи» (W65)
        "ghShoot", // «Отряд стрелков»: враг 3-го этажа «Белой пущи» (W72)
        "ghBastion", // «Лесной оплот»: босс «Белой пущи», 3-й (последний) этаж (W73)
        "hwSwarm", // «Кружащая стая»: враг 1-го этажа «Небесного дворца» (W75)
        "hwDischarge", // «Ответный разряд»: враг 2-го этажа «Небесного дворца» (W76)
        "hwMagebonds", // «Магопуты»: враг 3-го этажа «Небесного дворца» (W77)
        "hwMagicBlob", // «Сгусток магии»: БОСС «Небесного дворца», 3-й этаж (W78)
        "wtGears", // «Бешеные шестерни»: враг 1-го этажа «Магодрома» (W79)
        "wtMagic", // «Техномагия»: враг 2-го этажа «Магодрома» (W80)
        "wtDarkKing", // «Тёмный царь»: враг 3-го этажа «Магодрома» (W81)
        "wtArtMage", // «Искусственный маг»: БОСС «Магодрома» (W81)
        "necGuards", // «Некро-стражи»: враг 1-го этажа «Некро-раскопок» (W82)
        "necSoulRiver", // «Река душ»: враг 2-го этажа «Некро-раскопок» (W82)
        "necBiothreat", // «Биоугроза»: враг 3-го этажа «Некро-раскопок» (W83)
        "necMutant", // «Изменённый»: БОСС «Некро-раскопок», последняя комната 3-го этажа (W84)
        "dstrGate", // «Предвратие»: враг 1-го этажа «Портала в бездну» (W95)
        "dstrToyBox", // «Коробка игрушек»: враг 2-го этажа «Портала в бездну» (W97)
        "dstrPit", // «Узилище»: враг 3-го этажа «Портала в бездну» (W100)
        "dstrMaster", // «Хозяин той стороны»: БОСС «Портала в бездну», последняя комната 3-го этажа (W100)
        "wisBreeze", "wisWater", "wisSpirits", "wisFlurry", "wisMaster",
        "wisCity", "wisMad",
        "decBones", "decBlack", "decUnder", "decMind", "decArmy",
        "decThirst", "decLich", // «Архилич» — ключ HEROES (enc.hero), не id энкаунтера
        "honRebels", "honCavalry", "honRampart", "honZealot",
        "honNeighbor", "honGreatBattle", "honThrone", // «Залы Чести» (этажи 1–6)
        "timBattle", // данж Времени, 1-й этаж (просил юзер)
        "longShift", // данж Времени, 2-й этаж (просил юзер)
        "intoTime", // данж Времени, 3-й этаж (просил юзер)
        "timBuild", // данж Времени, 4-й этаж (просил юзер)
        "paradox", // данж Времени, 5-й этаж «Опасности парадоксов» (просил юзер)
        "answers", // данж Времени, 6-й этаж «Поиск ответов» (просил юзер)
        "darklord", // босс Логова Времени «Тёмный владыка» (просил юзер)
        // «Охранники мостов» открытого мира (просил юзер)
        "strGuard", "grwGuard", "wisGuard", "decGuard", "honGuard",
        "timGuard", // «Охранник Времени» — зона Времени (просил юзер)
        // «Простые» враги открытого мира (просил юзер W29)
        "strSimple", "grwSimple", "wisSimple", "honSimple",
        "decSimple", "timSimple",
        // «Разбойники» — редкие бродячие враги открытого мира (просил юзер W40)
        "strRaider", "grwRaider", "wisRaider", "honRaider",
        "decRaider", "timRaider",
        // «Акралон» — МИРОВОЙ босс открытого мира, трёхцветный
        // Рост+Мудрость+Тлен (W136, спека юзера); «Матузорг» — второй
        // мировой босс, трёхцветный Сила+Время+Честь (W137, спека юзера)
        "akralon", "matuzorg",
        // Учителя испытаний «Пути звезды», 2-й этаж (W238, спека юзера)
        "starStr", "starGrw", "starWis", "starTim", "starHon", "starDec",
        // Таннар — последний босс «Пути звезды», 3-й этаж (W284)
        "tannar",
        // Спектр — СЕКРЕТНЫЙ герой «Земель мёртвых» (W299, спека юзера):
        // появляется после зачистки этажа, во вкладке «Герои» — после
        // победы над ним (captured)
        "spectre",
        // Мицелий — СЕКРЕТНЫЙ герой «Рощи Роста» (W310, спека юзера):
        // тот же порядок появления и захвата
        "mycGrowth",
        // Непобеждённый — СЕКРЕТНЫЙ герой «Залов Чести» (W323, спека
        // юзера): тот же порядок появления и захвата
        "honPure",
        // Поджигатель — СЕКРЕТНЫЙ герой подземелья Силы (W327, спека
        // юзера): тот же порядок появления и захвата
        "strFire",
        // Клейтроник — СЕКРЕТНЫЙ герой подземелья Времени (W342, спека
        // юзера): тот же порядок появления и захвата
        "claytronic",
        // Счетовод — СЕКРЕТНЫЙ герой подземелья Мудрости (W347, спека
        // юзера): тот же порядок появления и захвата
        "accountant",
        // Шестиглавый — легендарный шестицветный герой (W374, спека
        // юзера), финальный босс открытого мира (W396, sixHead.js)
        "sixHead"];

    // Логотипы стихий (images/ui/logo/, 128×128): кнопки фильтров и пр.
    // Имена файлов у стихий неоднородны (growth без «_logo») — маппинг явный.
    const ELEM_LOGO = {
        strength: "logo/strength_logo.png",
        growth: "logo/growth.png",
        decay: "logo/decay_logo.png",
        honor: "logo/honor_logo.png",
        time: "logo/time_logo.png",
        wisdom: "logo/wisdom_logo.png",
    };
    // Логотипы ДВУХЦВЕТНЫХ стихий (images/ui/logo/, арт юзера W74): кнопки
    // фильтров и пр. Отдельно от ELEM_LOGO: под его ключи завязаны города
    // (images/sities/<e>/) и ресурсы (res_<e>.png) — для мульти-стихий
    // таких файлов нет.
    const MULTI_LOGO = {
        strGro: "logo/strength_growth_logo.png", // Сила + Рост («Рыжий лес»)
        groHon: "logo/growth_honor_logo.png", // Рост + Честь («Белая пуща»)
        honWis: "logo/honor_wisdom_logo.png", // Честь + Мудрость («Небесный дворец», W75)
        wisTim: "logo/wisdom_time_logo.png", // Мудрость + Время («Магодром», W79)
        timDec: "logo/time_decay_logo.png", // Время + Тлен («Некро-раскопки», W82)
        decStr: "logo/strength_decay_logo.png", // Тлен + Сила («Портал в бездну», W95)
    };
    // Часть каталога для cardsData.js (его читают игра и tools/cards.html).
    globalThis.GAME_HEROES_DATA = { HEROES, HERO_ORDER, HERO_FOE_ORDER,
        ELEM_LOGO, MULTI_LOGO };
})();
