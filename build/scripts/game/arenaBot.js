// БОЙ С БОТОМ «Онлайн-игры» (W448, юзер): колода игрока против стартового или
// завоёванного героя. Ходит за него сильный ИИ подземелий («мозг», aiBrain.js):
// он включён в каждом бою, который не помечен миром (G.worldFrom). Бой обычный;
// своё здесь — G на время боя (duelG: ни добычи, ни потерь, ни снаряжения, ни
// сохранений), жизни баз как во всём онлайне и окно итога. Состав сторон даёт
// лобби (onlineScene.js): { p: { hero, cards }, e: { hero, cards } }.
(function () {
    const NS = globalThis.GAME_ARENA;
    NS.installBot = function installBot(A) {
        with (A) {
            let old = null; // подменённое на время боя: [имя, прежнее описание поля]
            const put = (k, v) => { old.push([k, Object.getOwnPropertyDescriptor(A, k)]); A[k] = v; };
            A.botOpen = function botOpen(bot) {
                const { p, e } = bot, base = { buildHud: A.buildHud, openOverlay: A.openOverlay };
                old = [];
                // энкаунтер этого боя — неперечислимый: поиск героев по ENCOUNTERS его не видит
                Object.defineProperty(ENCOUNTERS, "bot", { configurable: true,
                    value: { scene: 1, baseHp: NS.RULES.HP, hero: e.hero, elem: duelElem(e.hero), core: [] } });
                put("G", duelG({ heroId: p.hero, elem: HEROES[p.hero].elems[0], deck: [...p.cards],
                    activeEnemy: { enc: "bot", deck: [...e.cards] } }));
                put("snapshotBattle", () => {});
                put("buildHud", () => duelHud(base.buildHud()));
                put("refreshBelt", () => {});
                put("openOverlay", (name) => {
                    if (overlay || name === "equip" || B.phase === "over") return;
                    if (name === "settings") duelSettings(() => end(false, "concede")); else base.openOverlay(name);
                });
                put("finish", (victory) => end(victory, "base"));
                function end(win, why) {
                    if (B.phase === "over") return;
                    B.phase = "over"; B.spellTarget = false; B.selected = null;
                    B.result = win ? "win" : "lose";
                    refreshHud();
                    [, B.resultBtn] = duelResult({ win, why: t("online.reason." + why + (win ? ".win" : ".lose")), sound: true,
                        btns: [[t("online.again"), () => scenes.go("online", { fight: bot })],
                            [t("online.toLobby"), () => scenes.go("online", { bot: true })]] }).btns;
                }
                return { hp: NS.RULES.HP };
            };
            A.botClose = function botClose() {
                for (const [k, d] of old || []) if (d) Object.defineProperty(A, k, d); else delete A[k];
                old = null;
            };
        }
    };
})();
