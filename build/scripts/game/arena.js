// СЦЕНА «АРЕНА» — карточный бой на поле 5×5.
// Ряд 0 — база врага (верх), ряд 4 — база игрока (низ).
// Типы карт: unit (марширует к базе врага), spell (одноразовый эффект),
// building (стоит в зоне призыва, даёт ауру), trap («?» у поля, триггер).
// Зона призыва (frontline, как в Stormbound): от своей базы до ряда перед
// самым выдвинутым своим существом/строением — призыв и продвижение
// расширяют зону. Пошаговая логика — FSM + объекты поверх Pixi.
//
// Сцена разложена по модулям (все — обычные скрипты на GAME_ARENA):
//   arenaCore.js    — константы, геометрия, общий контекст A, помощники;
//   arenaCards.js   — стоимость карт и способности героев;
//   arenaBoard.js   — поле, жетоны, ауры и анимации существ;
//   arenaDamage.js  — ядро урона: damageUnit/Base, killUnit, purge;
//   arenaStatus.js  — статусы существ (яд, заморозка, споры, …);
//   arenaSummons.js — призывы-сателлиты и «Выкапливание»;
//   arenaCombat.js  — хуки атак и разовые эффекты ударов;
//   arenaTraps.js   — ловушки: установка, срабатывание, эффекты;
//   arenaUpkeep.js  — тики начала хода (постройки, алтари, стена костров);
//   arenaHand.js    — рука, перетаскивание, шкала, сброс;
//   arenaPanels.js  — руны, монолит, пень, путешествие, варка, раскопки;
//   arenaHud.js     — HUD, оверлеи, баннер;
//   arenaFlow.js    — добор, замешательство, марш и итог боя;
//   aiValue.js      — ИИ: оценки (сила карты, угроза, клетки);
//   aiTarget.js     — ИИ: выбор целей, пики, играбельность, поиск;
//   aiSpells.js     — ИИ: исполнение заклинаний;
//   aiPlay.js       — ИИ: ход (показ карты врага, разыгрывание руки);
//   arenaActions.js — действия игрока: выбор, призыв, заклинания;
//   arenaFx.js      — процедурные эффекты боя (частицы на Graphics);
//   arenaVs.js      — файтинговая заставка «VS» перед боем (W93);
//   arenaScene.js   — enter/exit/update;
//   arenaWatch.js   — бой Арены: зритель, ИИ за обе стороны (W256);
//   arenaApi.js     — тестовый API арены;
//   arenaNet.js     — бой двух игроков по сети (W446): ставится последним,
//                     подменяет имена A только на время такого боя.
// arenaAI.js — корневой файл ИИ (заметки о происхождении «умности»), функций
// не несёт. Модули вешают функции и состояние на A; их установщики работают
// внутри with (A), поэтому тела видят общие имена (B, root, T, …) как раньше.
(function () {
    const NS = globalThis.GAME_ARENA = globalThis.GAME_ARENA || {};

    NS.createArenaScene = function createArenaScene(ctx) {
        const A = NS.createContext(ctx);
        NS.installCards(A);
        NS.installBoard(A);
        NS.installDamage(A);
        NS.installStatus(A);
        NS.installSummons(A);
        NS.installCombat(A);
        NS.installTraps(A);
        NS.installUpkeep(A);
        NS.installHand(A);
        NS.installPanels(A);
        NS.installHud(A);
        NS.installFlow(A);
        NS.installAI(A); // внутри — installAiValue/Target/Spells/Play
        NS.installSave(A); // снапшот/восстановление боя (W140)
        NS.installActions(A);
        NS.installSpells(A); // заклинания — вторая половина actions (W64)
        NS.installWatch(A); // W256: бой Арены — зритель (после actions: обёртка playerTurnStart)
        NS.installFx(A);
        NS.installVs(A); // заставка «VS» (W93): startVsIntro/vsTick до сцены
        NS.installScene(A);
        NS.installApi(A);
        if (NS.installNet) NS.installNet(A); // W446; в лиговом симе модулей онлайна нет
        if (NS.installBot) NS.installBot(A); // W448
        return { enter: A.enter, exit: A.exit, update: A.update, api: A.api };
    };
})();
