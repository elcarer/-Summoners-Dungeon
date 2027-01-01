// СЦЕНА «АРЕНА»: рука: карты, перетаскивание, шкала, сброс.
// Модуль только вешает функции/состояние на общий контекст A (см. arenaCore.js);
// внутри установщика — with (A), поэтому тела видят общие имена как раньше.
(function () {
    globalThis.GAME_ARENA.installHand = function installHand(A) {
        with (A) {
            // ── Карта-подсказка на существо/строение (наведение на поле) ───────
            // Просили юзер: наведение на жетон (свой или врага) показывает ЕГО
            // КАРТУ — вся информация о существе на лицевой стороне. Жетоны не
            // ловят клики, поэтому курсор отслеживает зона поля (pointermove);
            // карта показывается на свободном месте слева от поля.
            A.unitCard = null; // { unit, node }
            A.unitCardHide = function unitCardHide() {
                if (!unitCard) return;
                unitCard.node.destroy({ children: true });
                unitCard = null;
            };
            // Подсказка СВОЕЙ ловушки (просил юзер): наведение на «?» показывает
            // карту, которая её поставила, — игрок видит, где какая ловушка.
            // Вражеские ловушки не раскрываем (они и задуманы загадкой).
            A.trapCard = null; // { trap, id, node }
            A.trapCardHide = function trapCardHide() {
                if (!trapCard) return;
                trapCard.node.destroy({ children: true });
                trapCard = null;
            };
            // ── Подсказка «что за эффект» при наведении на значок ──────────
            // (просил юзер): у существ на поле есть метки статусов (яд, лёд,
            // берсерк, …) — наведение курсора на метку показывает её название
            // и описание. Позиции меток — локальные координаты узла существа
            // (узел стоит в cellXY клетки), берём ближайшую в радиусе 17px.
            //
            // Это и КАТАЛОГ всех эффектов поля: on(u) — висит ли эффект на
            // существе/постройке — есть у КАЖДОЙ записи. По нему считает
            // разные эффекты «Мицелий» (heroEffectHarvest, arenaUpkeep;
            // W351, юзер: учитывать все): заведён новый эффект — нужна только
            // запись здесь. Эффект — то, что НАЛОЖЕНО на жетон: врождённые
            // способности карты и прибавки к статам сюда не входят
            A.EFFECT_MARKS = {
                frozenMark: { on: (u) => u.frozen > 0,
                    name: "status.frozen.name", desc: "status.frozen.desc", val: (u) => u.frozen },
                wardMark: { on: (u) => !!u.spellWard,
                    name: "spell.ward.name", desc: "spell.ward.desc", val: () => 0 },
                sporeMark: { on: (u) => !!u.spores,
                    name: "status.spores.name", desc: "status.spores.desc", val: () => 0 },
                enchMark: { on: (u) => !!u.enchantFire,
                    name: "status.enchantFire.name", desc: "status.enchantFire.desc", val: () => 0 },
                // «Защита»: эффект — только ВЫДАННАЯ (u.protect); число на
                // значке — вместе с врождённой и защитой от соседей
                protectMark: { on: (u) => u.protect > 0,
                    name: "status.protect.name", desc: "status.protect.desc", val: (u) => A.unitProtectTotal(u) },
                berserkMark: { on: (u) => u.berserk > 0,
                    name: "status.berserk.name", desc: "status.berserk.desc", val: (u) => u.berserk },
                confuseMark: { on: (u) => u.confused > 0,
                    name: "status.confuse.name", desc: "status.confuse.desc", val: (u) => u.confused },
                venomMark: { on: (u) => u.venom > 0,
                    name: "status.venom.name", desc: "status.venom.desc", val: (u) => u.venom },
                poisonMark: { on: (u) => u.poison > 0,
                    name: "status.poison.name", desc: "status.poison.desc", val: (u) => u.poison },
                entangleMark: { on: (u) => u.entangle > 0,
                    name: "status.entangle.name", desc: "status.entangle.desc", val: (u) => u.entangle },
                // «Возврат N» (Время, W17): счётчик u.ret тикает в начале
                // хода владельца; на нуле существо возвращается в руку
                returnMark: { on: (u) => u.ret > 0,
                    name: "status.return.name", desc: "status.return.desc", val: (u) => u.ret },
                // (W46, юзер) дотушёваны метки без подсказок: «Выкапливание»
                // (Метка некроманта/Мортис/Костная куча), «Силовой купол» и
                // «Ремонт» — у всех persistent-меток поля есть тултип
                exhumingMark: { on: (u) => u.exhuming > 0,
                    name: "spell.exhuming.name", desc: "spell.exhuming.desc", val: (u) => u.exhuming },
                domeMark: { on: (u) => !!u.dome,
                    name: "spell.dome.name", desc: "spell.dome.desc", val: () => 0 },
                repairMark: { on: (u) => !!u.repair,
                    name: "spell.repair.name", desc: "spell.repair.desc", val: () => 0 },
                // «Некроз» (nec286, W83): метка уязвимости — ×2 урона
                rotMark: { on: (u) => !!u.rot,
                    name: "spell.rot.name", desc: "spell.rot.desc", val: () => 0 },
                // «Некро-наросты» (nec288, W84): метка нароста — бьёт соседа в начале хода противника
                necroGrowMark: { on: (u) => u.necroGrow > 0,
                    name: "spell.necroGrow.name", desc: "spell.necroGrow.desc", val: (u) => u.necroGrow },
                // «Призыв N» (W95): счётчик тает в начале хода владельца;
                // на нуле — призыв случайного существа из колоды на
                // соседнюю клетку носителя
                summonMark: { on: (u) => u.summonN != null,
                    name: "spell.summonMark.name", desc: "spell.summonMark.desc", val: (u) => u.summonN || 0 },
                // «Посох-реликвия» (wis304): повтор действий существа
                staffMark: { on: (u) => !!u.staffRelic,
                    name: "status.staffRelic.name", desc: "status.staffRelic.desc", val: () => 0 },
                // «Контрудар» (hon335): атакующий получает свою атаку + защиту
                counterMark: { on: (u) => !!u.counterStrike,
                    name: "status.counter.name", desc: "status.counter.desc", val: () => 0 },
                // «Прозрение» (wis344, W346): урон по носителю — +1⚡ и карта
                insightMark: { on: (u) => !!u.insight,
                    name: "status.insight.name", desc: "status.insight.desc", val: () => 0 },
                // «Гнев стихий» (all325) и «Аура света» (hon199)
                elemWrathMark: { on: (u) => !!u.elemWrath,
                    name: "status.elemWrath.name", desc: "status.elemWrath.desc", val: () => 0 },
                auraMark: { on: (u) => !!u.lightAura,
                    name: "card.hon199.name", desc: "status.lightAura.desc", val: () => 0 },
                // ── W348: эффекты со значком ПО ПОЛЮ юнита — рисует и
                // снимает syncFxMarks (arenaStatus), ставить метку руками не
                // нужно: key — спрайт ui/status/<key>.png (список загрузки —
                // main.js), on — висит ли эффект, x — место (−36 слева,
                // 36 справа от головы), val — число в углу (0 — без числа)
                airShieldMark: { key: "airshield", x: 36, on: (u) => !!u.airShield,
                    name: "spell.airShield.name", desc: "spell.airShield.desc", val: () => 0 },
                axeMark: { key: "labrys", x: -36, on: (u) => !!u.axeGrant,
                    name: "card.wt279.name", desc: "status.axe.desc", val: () => 0 },
                tarStatueMark: { key: "tar", x: -36, on: (u) => !!u.tarMark,
                    name: "card.dec155.name", desc: "status.tar.desc", val: () => 0 },
                bubbleMark: { key: "bubble", x: -36, on: (u) => !!u.atkZero,
                    name: "card.wis119.name", desc: "status.bubble.desc", val: () => 0 },
                // «Выстрел»/«Ответ» — только выданные или изменённые
                // («Колчаны», «Трансформа», «Эксперименты», «Проекция»):
                // врождённые написаны на карте. Число — как в archerShot
                shotMark: { key: "shot", x: 36, on: (u) => u.quiverBonus > 0
                        || !!(u.tagOver && u.tagOver.shotDmg != null),
                    name: "tag.shotDmg", desc: "status.shot.desc",
                    val: (u) => (A.tagVal(u, "shotDmg") || (u.def.ability === "archer" ? 1 : 0))
                        + (u.quiverBonus || 0) },
                spikeMark: { key: "spikes", x: 36,
                    on: (u) => !!(u.tagOver && u.tagOver.counterSpike > 0),
                    name: "tag.counterSpike", desc: "status.spike.desc",
                    val: (u) => A.tagVal(u, "counterSpike") },
                crushMark: { key: "crush", x: -36, on: (u) => !!u.crushGrant,
                    name: "status.crush.name", desc: "status.crush.desc", val: () => 0 },
                // «Дары Акралона» (gwd301) и «Дары Матузорга» (sth302)
                growMark: { key: "grow", x: -36, on: (u) => u.growOnHitG > 0,
                    name: "status.grow.name", desc: "status.grow.desc", val: (u) => u.growOnHitG },
                genMark: { key: "gen", x: 36, on: (u) => u.genMoveG > 0,
                    name: "status.gen.name", desc: "status.gen.desc", val: (u) => u.genMoveG },
                vampMark: { key: "vamp", x: -36, on: (u) => u.vampHpG > 0,
                    name: "status.vamp.name", desc: "status.vamp.desc", val: (u) => u.vampHpG },
                flameMark: { key: "flame", x: -36, on: (u) => u.flameG > 0,
                    name: "status.flame.name", desc: "status.flame.desc", val: (u) => u.flameG },
                recoilMark: { key: "recoil", x: 36, on: (u) => u.recoilG > 0,
                    name: "status.recoil.name", desc: "status.recoil.desc", val: (u) => u.recoilG },
                guardMark: { key: "guard", x: 36, on: (u) => u.guardG > 0,
                    name: "status.guard.name", desc: "status.guard.desc", val: (u) => u.guardG },
                // тип «Механизм» от «Экзоброни» (tim341); своему Механизму
                // он ничего не добавляет — значка нет
                mechMark: { key: "mech", x: 36, on: (u) => u.extraSub === "mech"
                        && u.def.subtype !== "mech",
                    name: "sub.mech", desc: "status.mech.desc", val: () => 0 },
            };
            A.effectTip = null; // { key, node }
            A.effectTipHide = function effectTipHide() {
                if (!effectTip) return;
                effectTip.node.destroy({ children: true });
                effectTip = null;
            };
            // Панель подсказки: тёмная плашка, название + описание; рисуется
            // у метки (над существом), не вылезая за края экрана
            A.showEffectTip = function showEffectTip(u, markName, mx, my) {
                const mk = EFFECT_MARKS[markName];
                const val = mk.val(u) || 0;
                const key = `${markName}:${val}`;
                if (effectTip && effectTip.key === key) return;
                effectTipHide();
                const name = GAME_LOC.t(mk.name) + (val > 1 ? ` ${val}` : "");
                const desc = GAME_LOC.t(mk.desc);
                const nt = T(name, 24, 0xf0c96a, { stroke: { color: 0x1c1207, width: 4 } });
                const dt = T(desc, 19, 0xf3e6c2,
                    { wordWrap: true, wordWrapWidth: 372, breakWords: true, lineHeight: 24 });
                // W249 (юзер: заголовок прилипал к верхней кромке — был y 0,
                // снизу 22 px): поля сверху и снизу равные
                nt.y = 14;
                dt.y = 50;
                const w = Math.max(nt.width, Math.min(382, dt.width)) + 30;
                const h = dt.y + dt.height + 12;
                const node = new PIXI.Container();
                const bg = new PIXI.Graphics();
                bg.roundRect(0, 0, w, h, 12);
                bg.fill({ color: 0x171310, alpha: 0.94 });
                bg.stroke({ width: 3, color: 0x6b5c40 });
                node.addChild(bg, nt, dt);
                nt.x = dt.x = 15;
                node.x = Math.max(240, Math.min(1680 - w, mx - w / 2));
                node.y = Math.max(88, my - h - 46); // на 20px выше (поправка юзера)
                node.eventMode = "none";
                root.addChild(node);
                effectTip = { key, node };
            };
            // Курсор над меткой эффекта существа u? Показывает подсказку и
            // возвращает true (карта существа при этом не дублируется)
            A.markTipAt = function markTipAt(u, x, y) {
                if (!u || !u.node) return false;
                let best = null, bestD = 17 * 17;
                for (const markName of Object.keys(EFFECT_MARKS)) {
                    const node = u.node.getChildByName(markName);
                    if (!node) continue;
                    const dx = x - (u.node.x + node.x), dy = y - (u.node.y + node.y);
                    const d = dx * dx + dy * dy;
                    if (d <= bestD) { bestD = d; best = markName; }
                }
                if (!best) return false;
                showEffectTip(u, best, x, y);
                return true;
            };
            A.hoverHideAll = function hoverHideAll() {
                unitCardHide();
                trapCardHide();
                effectTipHide();
            };
            // Позиция «?» записана redrawTraps (__mx/__my); радиус чуть больше
            // самого значка — попасть курсором легко.
            A.playerTrapAtPoint = function playerTrapAtPoint(x, y) {
                if (!B || !B.traps) return null;
                let best = null, bestD = 29 * 29;
                for (const tr of B.traps.p) {
                    if (!tr.def || !tr.def.trap) continue;
                    let px = tr.__mx, py = tr.__my;
                    if (px === undefined || py === undefined) { // страховка до отрисовки
                        if (tr.unit) {
                            if (!B.units.includes(tr.unit)) continue;
                            const p = cellXY(tr.unit.col, tr.unit.row);
                            px = p.x; py = p.y - 44;
                        } else {
                            const p = cellXY(tr.col, tr.row);
                            px = p.x; py = p.y;
                        }
                    }
                    const d = (x - px) * (x - px) + (y - py) * (y - py);
                    if (d <= bestD) { bestD = d; best = tr; }
                }
                return best;
            };
            A.showTrapCard = function showTrapCard(tr) {
                if (trapCard && trapCard.trap === tr) return;
                unitCardHide();
                trapCardHide();
                const id = cardIdOf(tr.def);
                if (!id) return;
                const node = globalThis.GAME_UI.cardFace(ctx, id, { scale: 0.75 });
                node.eventMode = "none";
                node.position.set(430, 420);
                root.addChild(node);
                trapCard = { trap: tr, id, node };
            };
            A.unitHoverAt = function unitHoverAt(x, y) {
                if (!root || !B) return;
                const tr = playerTrapAtPoint(x, y);
                if (tr) { showTrapCard(tr); effectTipHide(); return; }
                trapCardHide();
                // курсор на значке эффекта — подсказка вместо карты существа.
                // Метки висят над головой существа и часто НАД соседней
                // клеткой, поэтому ищем по всем существам, а не по клетке
                for (const u of B.units) if (markTipAt(u, x, y)) { unitCardHide(); return; }
                effectTipHide();
                const hit = cellAt(x, y);
                // значок «Сдвига» (Время): при наведении — карта призыва,
                // которая создаст существо (спека юзера)
                const dm = hit ? delayAt(hit[0], hit[1]) : null;
                if (dm) {
                    if (unitCard && unitCard.dm === dm) return;
                    unitCardHide();
                    const node = globalThis.GAME_UI.cardFace(ctx, dm.cardId, { scale: 0.75 });
                    node.eventMode = "none";
                    node.position.set(430, 420);
                    root.addChild(node);
                    unitCard = { unit: null, dm, node };
                    return;
                }
                const u = hit ? unitAt(hit[0], hit[1]) : null;
                if (!u) { unitCardHide(); return; }
                if (unitCard && unitCard.unit === u) return;
                unitCardHide();
                // W411: существо-жетон, призванное картой ПРИЗЫВА (Белый
                // волк, эльф корней, огнелис/огнемедведь), при наведении
                // показывает СВОЮ КАРТУ-источник (с лицом и описанием), а не
                // служебную карточку токена без лица
                const hoverId = u.fromCard && CARDS[u.fromCard]
                    ? u.fromCard : cardIdOf(u.def);
                const node = globalThis.GAME_UI.cardFace(ctx, hoverId, { scale: 0.75 });
                node.eventMode = "none";
                node.position.set(430, 420); // свободная полоса между героем и полем
                root.addChild(node);
                unitCard = { unit: u, cardId: hoverId, node };
            };

            // ── Карты в руке ────────────────────────────────────────────────────
            // Лицо — картинка карты 230×338 в масштабе 1, нижний
            // край уходит за экран: верх карты ниже поля (поле кончается на y=775) —
            // клетки боя не закрываются. Выбор/наведение — лёгкое увеличение и
            // золотая рамка, БЕЗ подъёма вверх. Неразыгрываемая (не хватает энергии)
            // карта — затемнённая тинтом. Пока выбрана карта — все карты руки
            // неинтерактивны: клики уходят в поле; снять выбор — Esc, клик по фону
            // или мимо подсвеченных клеток.
            A.HAND_Y = 1131;
            A.HAND_SCALE = 1; // картинка 230×338 в масштабе 1
            A.cardBottom = function cardBottom(def) { // подпись нижней плашки (фолбэк без картинки)
                // «Каток» (tim236): урон динамический (сброс) — на карте «*»
                if (def.type === "unit") return { text: `${def.discardAtk ? "*" : def.atk}⚔ ${def.hp}♥ ${def.speed}→`, small: false };
                const key = `card.${Object.keys(CARDS).find((k) => CARDS[k] === def)}.desc`;
                return { text: GAME_LOC.t(key), small: true };
            };
            // Золотой ореол выбора/наведения карты руки: мягкое свечение по
            // контуру карты 230×338, ПОД её спрайтом (виден только вокруг
            // краёв). W404: раньше это был Graphics с BlurFilter, который
            // включался ровно на наведении, — фильтры в WebGPU дают артефакты
            // рендера (см. W353/W358, с жетонов их уже убрали). Теперь ореол
            // рисуется один раз на канвасе (blur там же) и переиспользуется
            // спрайтом: фильтров у карт руки нет вообще.
            const SELF_W = 230, SELF_H = 338, SELF_PAD = 20, SELF_R = 16;
            let selframeTex = null;
            function selframeTexture() {
                if (selframeTex && !selframeTex.destroyed) return selframeTex;
                const cv = document.createElement("canvas");
                cv.width = SELF_W + SELF_PAD * 2;
                cv.height = SELF_H + SELF_PAD * 2;
                const g = cv.getContext("2d");
                const draw = () => {
                    g.beginPath();
                    g.roundRect(SELF_PAD, SELF_PAD, SELF_W, SELF_H, SELF_R);
                    g.fill();
                };
                if (typeof g.filter === "string") {
                    g.filter = "blur(9px)"; // как прежний BlurFilter strength 9
                    g.fillStyle = "rgba(240, 201, 106, 0.85)"; // 0xf0c96a, alpha 0.85
                    draw();
                    g.filter = "none";
                } else {
                    // канвас без filter (старые браузеры) — слоями: расширяющиеся
                    // рамки с малой альфой дают тот же мягкий ореол
                    g.fillStyle = "#f0c96a";
                    g.globalAlpha = 0.085;
                    for (let k = 9; k >= 0; k--) {
                        const d = k * 2;
                        g.beginPath();
                        g.roundRect(SELF_PAD - d, SELF_PAD - d,
                            SELF_W + d * 2, SELF_H + d * 2, SELF_R + d);
                        g.fill();
                    }
                    g.globalAlpha = 1;
                }
                selframeTex = PIXI.Texture.from(cv);
                selframeTex.source.scaleMode = "linear";
                return selframeTex;
            }
            // W358/W360 (юзер): в ход противника карты не гаснут — вокруг
            // каждой тёмное размытое свечение (шире карты на ~35–45px).
            // W404: тоже спрайт-ореол с канваса (blur 24 там же), без
            // BlurFilter: фильтров у карт руки не осталось совсем.
            const DIM_W = 300, DIM_H = 426, DIM_PAD = 70, DIM_R = 28;
            let dimglowTex = null;
            function dimglowTexture() {
                if (dimglowTex && !dimglowTex.destroyed) return dimglowTex;
                const cv = document.createElement("canvas");
                cv.width = DIM_W + DIM_PAD * 2;
                cv.height = DIM_H + DIM_PAD * 2;
                const g = cv.getContext("2d");
                const draw = () => {
                    g.beginPath();
                    g.roundRect(DIM_PAD, DIM_PAD, DIM_W, DIM_H, DIM_R);
                    g.fill();
                };
                if (typeof g.filter === "string") {
                    g.filter = "blur(24px)"; // как прежний BlurFilter strength 24
                    g.fillStyle = "rgba(3, 2, 8, 0.9)"; // 0x030208, alpha 0.9
                    draw();
                    g.filter = "none";
                } else {
                    g.fillStyle = "#030208";
                    g.globalAlpha = 0.07;
                    for (let k = 24; k >= 0; k -= 2) {
                        const d = k * 2;
                        g.beginPath();
                        g.roundRect(DIM_PAD - d, DIM_PAD - d,
                            DIM_W + d * 2, DIM_H + d * 2, DIM_R + d);
                        g.fill();
                    }
                    g.globalAlpha = 1;
                }
                dimglowTex = PIXI.Texture.from(cv);
                dimglowTex.source.scaleMode = "linear";
                return dimglowTex;
            }
            A.makeCardNode = function makeCardNode(card, idx) {
                const def = CARDS[card];
                const c = new PIXI.Container();
                c.__handIdx = idx; // индекс в руке: слой может переставляться ховером
                if (def.img) {
                    const face = new PIXI.Sprite(uiTex(`cards/${def.img}.png`));
                    face.anchor.set(0.5, 1); // оригинальный размер спрайта
                    face.name = "face";
                    face.tint = effCost(card) > B.energy ? 0x9f9f9f : 0xffffff;
                    c.addChild(face);
                    // мягкое свечение выбора/наведения (просил юзер: жёсткая
                    // обводка висела слишком далеко от края спрайта) — готовый
                    // спрайт-ореол по границе карты, БЕЗ фильтра (W404)
                    const frame = new PIXI.Sprite(selframeTexture());
                    frame.anchor.set(0.5);
                    frame.position.set(0, -SELF_H / 2);
                    frame.visible = false;
                    frame.name = "selframe";
                    frame.eventMode = "none";
                    c.addChildAt(frame, 0);
                } else { // фолбэк без картинки: рубашка + подписи
                    const face = new PIXI.Sprite(uiTex("card_back_small.png"));
                    face.anchor.set(0.5, 1);
                    face.name = "face";
                    face.tint = def.type === "unit" ? 0xffffff : (def.color || 0xffffff);
                    if (effCost(card) > B.energy) face.tint = (face.tint & 0x9f9f9f) >>> 0;
                    c.addChild(face);
                    const plate = new PIXI.Graphics();
                    plate.roundRect(-66, def.type === "unit" ? -198 : -225, 132, def.type === "unit" ? 66 : 93, 9);
                    plate.fill({ color: 0x120d09, alpha: 0.66 });
                    c.addChild(plate);
                    const name = T(GAME_LOC.t(`card.${card}.name`), 19, 0xf3e6c2);
                    name.anchor.set(0.5, 0);
                    name.position.set(0, -192);
                    globalThis.GAME_UI.fit(name, 126, 15);
                    c.addChild(name);
                    const bottom = cardBottom(def);
                    const stats = T(bottom.text, bottom.small ? 16 : 21, 0xd8c79d,
                        bottom.small ? { wordWrap: true, wordWrapWidth: 126, breakWords: true, align: "center" } : {});
                    stats.anchor.set(0.5, 1);
                    stats.position.set(0, -138);
                    if (!bottom.small) globalThis.GAME_UI.fit(stats, 126, 15);
                    c.addChild(stats);
                    const tag = T(GAME_LOC.t(`type.${def.type}.short`), 15, 0xcfc4a6);
                    tag.anchor.set(0, 1);
                    tag.position.set(-60, -51);
                    c.addChild(tag);
                    const cost = new PIXI.Graphics();
                    cost.circle(51, -204, 19.5);
                    cost.fill(0x2f6fb0);
                    cost.stroke({ width: 3, color: 0xbfe0ff });
                    c.addChild(cost);
                    const costT = T(String(def.cost), 22, 0xffffff);
                    costT.anchor.set(0.5);
                    costT.position.set(51, -204);
                    c.addChild(costT);
                }
                // «Колдовское варево»: бейдж с числом уже разыгранных в бою
                // копий — урон карты растёт с каждым кастом (просил юзер)
                if (def.spell && def.spell.brew) {
                    const badge = new PIXI.Container();
                    const disc = new PIXI.Sprite(uiTex("badge_count.png")); // W248
                    disc.anchor.set(0.5);
                    disc.scale.set(36 / disc.texture.width);
                    badge.addChild(disc);
                    const bt = T(`×${B.brewCasts || 0}`, 19, 0xffe9b0, { stroke: { color: 0x1c1207, width: 3 } });
                    bt.anchor.set(0.5);
                    bt.name = "bt";
                    badge.addChild(bt);
                    badge.position.set(84, -316);
                    badge.visible = (B.brewCasts || 0) > 0;
                    badge.eventMode = "none";
                    badge.name = "brewBadge";
                    c.addChild(badge);
                }
                // «Сожжение» (Варка зелий): карта после розыгрыша удалится из
                // боя — пламя-метка в левом верхнем углу лица
                if (B.scorch.p.has(card)) {
                    // W248: спрайт пламени вместо эмодзи 🔥 (у систем разный)
                    const fl = new PIXI.Sprite(uiTex("status/scorch.png"));
                    fl.anchor.set(0.5);
                    fl.scale.set(32 / fl.texture.height);
                    fl.position.set(-84, -316);
                    fl.eventMode = "none";
                    fl.name = "scorchMark";
                    c.addChild(fl);
                }
                // W358/W360 (юзер): в ход противника карты не гаснут — вокруг
                // каждой тёмное размытое свечение; сделано шире и заметнее,
                // чем в W358 (рамка выходит за карту на ~35–45px, блюр 24).
                // W404: спрайт-ореол с канваса вместо Graphics+BlurFilter
                {
                    const glow = new PIXI.Sprite(dimglowTexture());
                    glow.anchor.set(0.5);
                    glow.position.set(0, (-384 + 42) / 2); // центр рамки (-150..150, -384..42)
                    glow.visible = false;
                    glow.name = "dimglow";
                    glow.eventMode = "none";
                    c.addChildAt(glow, 0);
                }
                c.eventMode = B.selected === null ? "static" : "none";
                c.on("pointertap", () => onCardTap(idx));
                // альтернативный режим призыва (Настройки): наведение увеличивает
                // карту, перетаскивание на клетку поля — призыв
                c.on("pointerover", () => { hoverIdx = idx; updateEnergyHint(); hoverCard(idx, true); });
                c.on("pointerout", () => {
                    if (hoverIdx === idx) { hoverIdx = null; updateEnergyHint(); }
                    hoverCard(idx, false);
                });
                c.on("pointerdown", (e) => startCardDrag(idx, e));
                c.on("globalpointermove", (e) => moveCardDrag(e));
                return c;
            };

            // Узел карты по индексу В РУКЕ. hoverCard поднимает наведённую карту
            // наверх слоя, поэтому порядок cardsLayer.children перестаёт
            // совпадать с порядком руки: брать детей «по индексу» нельзя —
            // иначе перетаскивается соседняя карта (баг юзера). Метку __handIdx
            // ставит makeCardNode, порядок детей для неё не важен.
            A.handNode = function handNode(idx) {
                if (!root) return null;
                return root.cardsLayer.children.find((n) => n.__handIdx === idx)
                    || root.cardsLayer.children[idx] || null;
            };

            // ── Анимации руки (просил юзер, по мотивам Balatro) ────────────────
            // Карты не появляются и не исчезают мгновенно: добор прилетает
            // ИЗ КОЛОДЫ в свой слот веера (рубашкой, по дуге с доворотом),
            // разыгранная улетает В СБРОС, перестроение руки доигрывается
            // плавно. Узлы полётов живут в root.cardFxLayer — пересборка
            // cardsLayer их не трогает. Тик — handFxTick из update сцены.
            A.handTweens = []; // доигрывание позиций узлов руки
            A.handFlights = []; // полёты карт (добор/сброс)
            // якорные точки колод и сбросов — центры слотов из buildHud
            // чья рука показана внизу экрана: всегда игрок; в бою по сети
            // (arenaNet.js) — та сторона, за которой сидит он сам
            A.handSide = () => "p";
            A.handAnchor = function handAnchor(side, what) {
                return side === "p"
                    ? (what === "deck" ? { x: 114, y: 934 } : { x: 302, y: 931 })
                    : (what === "deck" ? { x: 1630, y: 149 } : { x: 1810, y: 149 });
            };
            A.makeFlightFace = function makeFlightFace(cardId) {
                const def = CARDS[cardId];
                const c = new PIXI.Container();
                const spr = new PIXI.Sprite(uiTex(def && def.img
                    ? `cards/${def.img}.png` : "card_back_small.png"));
                spr.anchor.set(0.5);
                if (!def || !def.img) spr.tint = (def && def.color) || 0xffffff;
                c.addChild(spr);
                return c;
            };
            A.handTween = function handTween(node, tx, ty, tr, ts, dur) {
                const i = handTweens.findIndex((t) => t.node === node);
                if (i >= 0) handTweens.splice(i, 1); // новый твин — старый снят
                handTweens.push({ node, fx: node.x, fy: node.y, fr: node.rotation,
                    fs: node.scale.x, tx, ty, tr, ts, life: dur, total: dur });
            };
            // Полёт карты: дуга с подъёмом, доворот, масштаб; target() зовётся
            // каждый кадр — слот руки мог переехать (рука перестроилась)
            A.handFlight = function handFlight(node, o) {
                node.eventMode = "none";
                root.cardFxLayer.addChild(node);
                handFlights.push({
                    node, fx: node.x, fy: node.y, fr: node.rotation, fs: node.scale.x,
                    target: o.target, tr: o.r ?? 0, ts: o.s ?? 1,
                    arc: o.arc ?? 0, life: o.life, total: o.life,
                    delay: o.delay || 0, a1: o.a1 ?? 1,
                    done: o.done || null,
                });
            };
            A.handFxTick = function handFxTick(dt) {
                for (let i = handTweens.length - 1; i >= 0; i--) {
                    const t = handTweens[i];
                    if (!t.node || t.node.destroyed) { handTweens.splice(i, 1); continue; }
                    if (B && B.stopped) t.life = 0; // бой кончился — доиграть мгновенно
                    t.life -= dt;
                    const k = 1 - Math.max(0, t.life / t.total);
                    const e = 1 - Math.pow(1 - k, 3); // easeOutCubic
                    t.node.x = t.fx + (t.tx - t.fx) * e;
                    t.node.y = t.fy + (t.ty - t.fy) * e;
                    t.node.rotation = t.fr + (t.tr - t.fr) * e;
                    t.node.scale.set(t.fs + (t.ts - t.fs) * e);
                    if (t.life <= 0) handTweens.splice(i, 1);
                }
                for (let i = handFlights.length - 1; i >= 0; i--) {
                    const f = handFlights[i];
                    if (!f.node || f.node.destroyed) {
                        handFlights.splice(i, 1);
                        // узел полёта снесён вне анимации (промотка боя Арены:
                        // hideEnemyCard гасит летящую карту врага) — полёт
                        // считается завершённым, иначе его промис (enemyFlyCard
                        // в aiPlayCard) ждёт вечно и ход врага стоит
                        if (f.done) f.done();
                        continue;
                    }
                    if (f.delay > 0 && !(B && B.stopped)) { f.delay -= dt; continue; }
                    if (B && B.stopped) f.life = 0;
                    f.life -= dt;
                    const k = 1 - Math.max(0, f.life / f.total);
                    const e = 1 - Math.pow(1 - k, 3);
                    const tg = f.target();
                    const tgr = tg.r === undefined ? f.tr : tg.r;
                    const lift = Math.sin(Math.PI * Math.min(1, k)) * f.arc;
                    f.node.x = f.fx + (tg.x - f.fx) * e;
                    f.node.y = f.fy + (tg.y - f.fy) * e - lift;
                    f.node.rotation = f.fr + (tgr - f.fr) * e;
                    f.node.scale.set(f.fs + (f.ts - f.fs) * e);
                    f.node.alpha = 1 + (f.a1 - 1) * e;
                    if (f.life <= 0) {
                        handFlights.splice(i, 1);
                        f.node.destroy({ children: true });
                        if (f.done) f.done();
                    }
                }
            };
            // Показанная часть руки — B.hand без летящих доборов (hiddenDraw):
            // карта появляется в руке только когда долетела из колоды
            A.shownHandCount = function shownHandCount() {
                return B.hand.length - (B.hiddenDraw || 0);
            };
            // Слот карты руки по индексу (формулы — как в layoutHand)
            A.handSlotOf = function handSlotOf(idx, shown) {
                const n = shown;
                const spread = Math.min(225, n > 1 ? 790 / (n - 1) : 225);
                return { x: 960 + (idx - (n - 1) / 2) * spread, y: HAND_Y,
                    r: (idx - (n - 1) / 2) * 0.035 };
            };
            // Добор: рубашки летят из колоды в слоты руки (просил юзер).
            // Игроку карты на время полёта скрыты из руки — появляются по
            // одной по мере прилёта. Врагу — короткий жест к его «руке»
            // (у врага рука не видна, карта растворяется у верхнего края)
            A.animateDraw = function animateDraw(side, drawn, baseIdx) {
                if (!root || !root.cardFxLayer || !drawn.length || B.watch) return; // W256: руки Арены скрыты
                const a = handAnchor(side, "deck");
                const backTex = side === "p" ? playerBackTex() : enemyBackTex();
                const k = animK();
                drawn.forEach((cardId, j) => {
                    const node = new PIXI.Container();
                    const spr = new PIXI.Sprite(uiTex(backTex));
                    spr.anchor.set(0.5);
                    spr.scale.set(0.74); // рубашка 230×338 — как слоты колод
                    node.addChild(spr);
                    node.position.set(a.x, a.y);
                    node.rotation = side === "p" ? -0.55 : 0.55;
                    if (side === "p") {
                        const idx = baseIdx + j;
                        handFlight(node, {
                            target: () => {
                                const slot = handSlotOf(idx, shownHandCount());
                                return { x: slot.x, y: slot.y - 169, r: slot.r };
                            },
                            s: 1, arc: 120, life: 0.32 / k, delay: j * 0.07 / k,
                            done: () => {
                                if (!B || !root || !root.cardsLayer) return;
                                B.hiddenDraw = Math.max(0, (B.hiddenDraw || 0) - 1);
                                B.noFlyIn = true;
                                layoutHand(); // карта встала в свой слот
                                B.noFlyIn = false;
                            },
                        });
                    } else {
                        handFlight(node, {
                            target: () => ({ x: 1330, y: 92, r: 0.25 }),
                            s: 0.5, arc: 40, life: 0.34 / k, delay: j * 0.07 / k,
                            a1: 0,
                        });
                    }
                });
            };
            // Полёт карты руки в сброс (центр слота сброса). burn=true
            // («Сожжение») — карта сгорает: летит к центру поля, растворяясь
            A.flyToDiscard = function flyToDiscard(cardId, from, burn = false, side = "p") {
                if (!root || !root.cardFxLayer || !B || B.stopped || B.watch) return;
                const a = burn ? { x: 960, y: 560 } : handAnchor(side, "discard");
                const node = makeFlightFace(cardId);
                node.position.set(from.x, from.y);
                node.rotation = from.r || 0;
                node.scale.set(from.s || 1);
                handFlight(node, {
                    target: () => ({ x: a.x, y: a.y, r: 0.42 }),
                    s: 0.72, arc: 70, life: 0.42 / animK(), a1: burn ? 0 : 1,
                });
            };
            // W264: полёт карты руки обратно в колоду (Медальон древних) —
            // к слоту колоды, растворяясь у неё
            A.flyToDeck = function flyToDeck(cardId, from) {
                if (!root || !root.cardFxLayer || !B || B.stopped || B.watch) return;
                const a = handAnchor("p", "deck");
                const node = makeFlightFace(cardId);
                node.position.set(from.x, from.y);
                node.rotation = from.r || 0;
                node.scale.set(from.s || 1);
                handFlight(node, {
                    target: () => ({ x: a.x, y: a.y, r: -0.55 }),
                    s: 0.6, arc: 70, life: 0.42 / animK(), a1: 0,
                });
            };
            // W264: панель Медальона древних — замешать карту руки в колоду
            // (обязательно; после заставки боя и при восстановлении боя)
            A.medalOpen = function medalOpen() {
                if (!B || B.stopped || B.phase === "over" || B.watch) return false;
                if (!(B.medalPick > 0)) return false;
                if (!B.hand.length) { B.medalPick = 0; return false; }
                if (B.discarding) return false; // уже открыта другая панель
                buildDiscardPanel("medal");
                return true;
            };
            // Полёт сбрасываемой карты руки ВРАГА в его сброс (W32, просил
            // юзер: сброс с руки — с анимацией у обеих сторон, у игрока так
            // с W18). Рубашка летит из зоны руки врага к слоту его сброса,
            // зеркально улетанию карт игрока. delay — stagger при выметании
            A.flyEnemyDiscard = function flyEnemyDiscard(from, delay = 0) {
                if (!root || !root.cardFxLayer || !B || B.stopped || B.watch) return;
                // разброс полёта — мимо боевой случайности (в бою по сети она
                // общая с соперником, а показ у каждого свой)
                const rnd = globalThis.Math.random;
                const f = from || {
                    x: 1520 + (rnd() - 0.5) * 70,
                    y: 185 + (rnd() - 0.5) * 24,
                };
                const node = new PIXI.Sprite(uiTex(enemyBackTex()));
                node.anchor.set(0.5);
                node.position.set(f.x, f.y);
                node.rotation = 0.3;
                node.scale.set(0.74);
                node.eventMode = "none";
                handFlight(node, {
                    target: () => handAnchor("e", "discard"),
                    r: 0.42, s: 0.72, arc: 70,
                    life: 0.42 / animK(), delay: delay / animK(), a1: 1,
                });
            };
            // Пересмешивание сброса в колоду (просил юзер W28): рубашки
            // летят дугой из слота сброса в слот колоды — зеркально добору,
            // у обеих сторон. Крупный сброс показываем горсткой рубашек
            // (6 достаточно, чтобы прочитать жест), растворяются у колоды
            A.flyReshuffle = function flyReshuffle(side, n) {
                if (!root || !root.cardFxLayer || !B || B.stopped || !(n > 0) || B.watch) return;
                const from = handAnchor(side, "discard");
                const deckR = side === "p" ? -0.55 : 0.55;
                const backTex = side === "p" ? playerBackTex() : enemyBackTex();
                const cap = Math.min(n, 6);
                const rnd = globalThis.Math.random; // показ — мимо боевой случайности
                for (let j = 0; j < cap; j++) {
                    const node = new PIXI.Container();
                    const spr = new PIXI.Sprite(uiTex(backTex));
                    spr.anchor.set(0.5);
                    spr.scale.set(0.74); // рубашка 230×338 — как слоты колод
                    node.addChild(spr);
                    node.position.set(from.x + (rnd() - 0.5) * 16,
                        from.y + (rnd() - 0.5) * 10);
                    node.rotation = 0.42;
                    handFlight(node, {
                        target: () => handAnchor(side, "deck"),
                        r: deckR, s: 0.74, arc: 90,
                        life: 0.4 / animK(), delay: j * 0.06 / animK(), a1: 0,
                    });
                }
            };
            // Откуда прилетит карта, вернувшаяся в руку извне добора
            // («Мастера огня», «Трусливый гоблин») — из сброса стороны
            A.markFlyFrom = function markFlyFrom(cardId, side, what = "discard") {
                if (!B) return;
                B.flyFrom = B.flyFrom || new Map();
                B.flyFrom.set(cardId, handAnchor(side, what));
            };

            A.layoutHand = function layoutHand() {
                // W256: бой Арены (зритель) — рук на экране нет
                if (B && B.watch) { root.cardsLayer.removeChildren().forEach((n) => n.destroy({ children: true })); return; }
                // слепок прежних узлов — карты доигрывают перестроение руки
                // плавно (в духе Balatro, просил юзер), а не прыгают
                const snap = [];
                for (const n of root.cardsLayer.children)
                    if (n.__handIdx !== undefined)
                        snap[n.__handIdx] = { x: n.x, y: n.y, r: n.rotation,
                            s: n.scale.x, card: B.hand[n.__handIdx], used: false };
                for (const n of root.cardsLayer.children) n.destroy({ children: true });
                root.cardsLayer.removeChildren();
                hoverIdx = null; // карта под курсором уничтожена — подсказку погасить
                raisedCard = null; // узлы руки пересобраны — выдвинутой карты нет
                updateEnergyHint();
                const shown = shownHandCount();
                const deckA = handAnchor("p", "deck");
                B.hand.slice(0, shown).forEach((card, idx) => {
                    const node = makeCardNode(card, idx);
                    // у малых рук разлёт как был (225); у больших — веер с
                    // нахлёстом: крайние карты не залезают под «Конец хода»
                    // и угловые колоды (просил юзер)
                    const slot = handSlotOf(idx, shown);
                    const sel = B.selected === idx;
                    const ts = (sel ? 1.12 : 1) * HAND_SCALE;
                    const f = node.getChildByName("selframe");
                    if (f) f.visible = sel;
                    root.cardsLayer.addChild(node);
                    // откуда доигрывать: тот же индекс — та же карта; иначе та
                    // же карта на соседнем месте (рука сдвинулась); нет вовсе —
                    // новая карта прилетает из колоды (или из пометки flyFrom)
                    let from = null;
                    const same = snap[idx];
                    if (same && same.card === card && !same.used) {
                        from = same;
                        same.used = true;
                    } else {
                        let bd = 1e9, bs = null;
                        for (let k = 0; k < snap.length; k++) {
                            const v = snap[k];
                            if (!v || v.used || v.card !== card) continue;
                            const d = Math.abs(k - idx);
                            if (d < bd) { bd = d; bs = v; }
                        }
                        if (bs) { from = bs; bs.used = true; }
                    }
                    if (!from && !B.noFlyIn) {
                        const fo = B.flyFrom && B.flyFrom.get(card);
                        from = fo ? { x: fo.x, y: fo.y, r: 0, s: 0.74 }
                            : { x: deckA.x, y: deckA.y, r: -0.5, s: 0.74 };
                        if (fo) B.flyFrom.delete(card);
                    }
                    if (from && (Math.abs(from.x - slot.x) > 2
                            || Math.abs(from.y - slot.y) > 2
                            || Math.abs((from.r || 0) - slot.r) > 0.005
                            || Math.abs((from.s || 1) - ts) > 0.01)) {
                        node.x = from.x; node.y = from.y;
                        node.rotation = from.r || 0;
                        node.scale.set(from.s || 1);
                        handTween(node, slot.x, slot.y, slot.r, ts, 0.16 / animK());
                    } else {
                        node.x = slot.x; node.y = slot.y;
                        node.rotation = slot.r;
                        node.scale.set(ts);
                    }
                });
            };
            // Центр карты руки по индексу (просил юзер): здесь рождается
            // эффект заклинания без позиции цели. Узел карты якорен НИЗОМ
            // (anchor 0.5,1, высота 338) — центр выше HAND_Y на полкарты;
            // выбранная карта чуть крупнее (×1.12)
            A.handCardCenter = function handCardCenter(idx) {
                const n = shownHandCount();
                const spread = Math.min(225, n > 1 ? 790 / (n - 1) : 225);
                const s = (B.selected === idx ? 1.12 : 1) * HAND_SCALE;
                return { x: 960 + (idx - (n - 1) / 2) * spread, y: HAND_Y - 169 * s };
            };
            // бейджи «×N» на картах варева в руке: N = разыгранные в этом бою
            // (растёт и от кастов врага). Рука не пересобирается посреди хода —
            // обновляем тексты точечно
            A.refreshBrewBadges = function refreshBrewBadges() {
                if (!root || !B) return;
                for (const node of root.cardsLayer.children) {
                    const b = node.getChildByName("brewBadge");
                    if (!b) continue;
                    b.visible = (B.brewCasts || 0) > 0;
                    const bt = b.getChildByName("bt");
                    if (bt) bt.text = `×${B.brewCasts || 0}`;
                }
            };

            // ── Перетаскивание карт (режим «Перетаскивание» в Настройках) ────────
            // Наведение увеличивает карту; перетаскивание рисует кривую от её
            // слота в руке до центра клетки, отпускание — розыгрыш.
            // W82 (поправка юзера): режим ПОЛНОЦЕННЫЙ и включён по умолчанию
            // (meta.js) — тащатся не только существа/постройки, но и ловушки
            // (клетка/руна/засада — те же правила, что у клика) и заклинания
            // (с целью — отпускание на допустимой клетке-цели; без цели — на
            // ЛЮБОЙ клетке поля). Проверки розыгрыша остаются в onCellTap —
            // canDropAt лишь зеркалит их для зелёной дуги
            A.drag = null;
            A.dragFx = null; // drag: {idx,card,node,homeX,homeY,sx,sy,moved,over}
            A.dragFxGlowNode = null; // тестам: слой свечения дуги (W66)
            let dragFxGlow = null; // слой свечения дуги под dragFx (W66)
            // Зона клика по базе врага (геометрия baseZone в arenaBoard) — в неё
            // можно СБРОСИТЬ прицельное заклинание (например «Негативный поток»)
            // так же, как кликом (баг юзера: перетаскивание базу не брало)
            const DROP_BASE = { x: 705, y: 42, w: 510, h: 54 };
            const DROP_BASE_CENTER = { x: DROP_BASE.x + DROP_BASE.w / 2,
                y: DROP_BASE.y + DROP_BASE.h / 2 };
            // База сейчас прицеливаемая? Mirrors baseZone.eventMode="static"
            // из redrawHighlight (столько целевых типов заклинаний открывают
            // прицел на базу; ловушки/призывы для базы не активны)
            A.baseTargetNow = function baseTargetNow() {
                const bz = root && root.board && root.board.userData.baseZone;
                return !!(B && B.spellTarget && bz && bz.eventMode === "static");
            };
            // Глобальные экранные → координаты 1920×1080: мировая трансформация
            // ui-корня (letterbox) — полная цепочка от экрана.
            A.toDesign = (g) => {
                const wt = ctx.ui.worldTransform;
                return { x: (g.x - wt.tx) / wt.a, y: (g.y - wt.ty) / wt.d };
            };

            // клетка под точкой — по тем же наклонным линиям, что подсветка
            A.cellAt = function cellAt(x, y) {
                const g = sceneGrid();
                for (let r = 0; r < GRID; r++) if (y >= g.rows[r] && y < g.rows[r + 1])
                    for (let c2 = 0; c2 < GRID; c2++)
                        if (x >= gridX(c2, y) && x < gridX(c2 + 1, y)) return [c2, r];
                return null;
            };
            A.canDropAt = function canDropAt(handIdx, col, row) {
                const def = CARDS[B.hand[handIdx]];
                if (!def || costBanned(B.hand[handIdx])
                    || effCost(B.hand[handIdx]) > B.energy) return false;
                if (def.type === "unit" || def.type === "building")
                    return summonRows("p", def).includes(row) && !unitAt(col, row);
                if (def.type === "trap") {
                    // те же правила, что у клика (onCellTap): руна — на
                    // существо, засада — на свою постройку, «Опутывание
                    // корней» — на любую клетку, прочие — пустая клетка
                    const u = unitAt(col, row);
                    if (def.trap.effect === "castRandom")
                        return !!u && u.def.type === "unit";
                    if (def.trap.effect === "ambushRise")
                        return !!u && u.side === "p" && u.def.type === "building";
                    return def.trap.effect === "entangle" || !u;
                }
                if (def.type !== "spell") return false;
                // заклинания: без цели — любая клетка поля; с целью —
                // зеркало проверок прицела onCellTap (зелёная дуга)
                const sdef = def;
                if (sdef.spell.target === "none") return true;
                // карты ПРИЗЫВА (W411): только пустая клетка своей зоны призыва
                if (sdef.spell.target === "summonCell") {
                    return summonRows("p", sdef).includes(row) && !unitAt(col, row);
                }
                const u = unitAt(col, row);
                if (sdef.spell.swap) return !!u && spellAimable(u);
                if (sdef.spell.target === "anyCell") return true;
                if (sdef.spell.target === "emptyCell") {
                    // W107: nearRows — пустая клетка в ближних к базе рядах
                    return !u && (!sdef.spell.nearRows
                        || nearBaseRows("p").includes(row));
                }
                if (sdef.spell.target === "token") return !!tokenAt(col, row);
                if (sdef.spell.target === "tagPick") {
                    const pk = tagPickAt(col, row);
                    return !!pk && (!pk.u || spellAimable(pk.u));
                }
                const tg = sdef.spell.target;
                const typeOk = spellAimable(u)
                    && (tg === "anyUnitDmg"
                        ? (u.def.type === "unit"
                            || (u.def.type === "building" && !sdef.spell.noBuildings))
                        : tg === "anyUnitOrFoe" ? effCreature(u)
                        : tg === "enemyUnit" ? effCreature(u)
                        : tg === "ownBuilding" ? u.def.type === "building"
                        : tg === "anyObj" ? true
                        : effCreature(u));
                const sideOk = !u
                    || ((tg === "ownUnit" || tg === "ownBuilding") ? u.side === "p"
                    : tg === "enemyUnit" ? u.side !== "p" : true);
                const known = tg === "anyUnit" || tg === "anyUnitDmg"
                    || tg === "anyUnitOrFoe" || tg === "enemyUnit"
                    || tg === "ownUnit" || tg === "ownBuilding"
                    || tg === "anyObj";
                const effectOk = (!sdef.spell.iceStrike || !!iceStrikeVictim(u))
                    && (!sdef.spell.ritualTrade || (!!u && u.def.type === "unit"))
                    // «Крах великана» (dec327): только существо с уроном 4+
                    && (!sdef.spell.crushGiant
                        || (!!u && u.def.type === "unit" && u.curAtk > 3))
                    // «Вандализм» (str352, W425): своё существо и вражеская постройка
                    && (!sdef.spell.buildingStrike
                        || (!!u && u.def.type === "unit"
                            && B.units.some((v) => v.side !== "p"
                                && v.def.type === "building")));
                return !!u && typeOk && sideOk && known && effectOk;
            };
            // Подсказка «−X» у шкалы энергии (просил юзер): курсор на карте
            // руки — рядом с текущей энергией видно, сколько уйдёт на розыгрыш.
            // Живёт на hud, поэтому переживает пересборку руки; краснеет,
            // когда энергии не хватает.
            A.hoverIdx = null;
            A.updateEnergyHint = function updateEnergyHint() {
                if (!root || !root.hud) return;
                const ht = root.hud.userData.pEnergyCostT;
                const id = hoverIdx !== null && B && B.phase === "player" && !overlay
                    ? B.hand[hoverIdx] : null;
                if (hoverIdx !== null && !handNode(hoverIdx)) hoverIdx = null;
                if (!id || !CARDS[id]) { ht.visible = false; return; }
                const c = effCost(id);
                ht.text = "-" + c;
                ht.style.fill = c > B.energy ? 0xff7c6a : 0xffd98c;
                ht.visible = true;
            };

            // увеличенная наведением карта руки выдвигается поверх соседних
            // (просил юзер), с уходом курсора возвращается в свой слот —
            // порядок детей cardsLayer всегда совпадает с порядком руки
            A.raisedCard = null;
            A.lowerRaisedCard = function lowerRaisedCard() {
                if (!raisedCard) return;
                const n = raisedCard;
                raisedCard = null;
                if (root && !n.destroyed && n.__homeIdx !== undefined
                    && n.parent === root.cardsLayer) {
                    root.cardsLayer.addChildAt(n,
                        Math.min(n.__homeIdx, root.cardsLayer.children.length - 1));
                    n.scale.set(n.__homeScale);
                    n.y = HAND_Y;
                }
            };
            A.hoverCard = function hoverCard(idx, on) {
                if (!G.settings.dragSummon || drag || B.phase !== "player" || overlay || B.discarding || B.picking) {
                    lowerRaisedCard(); // фаза/режим сменились — слот вернуть сразу
                    return;
                }
                if (!on) lowerRaisedCard();
                const node = handNode(idx);
                if (!node) return;
                const raised = on || B.selected === idx;
                if (on && !raisedCard) {
                    raisedCard = node;
                    node.__homeIdx = root.cardsLayer.getChildIndex(node);
                    node.__homeScale = node.scale.x;
                    root.cardsLayer.addChild(node); // поверх соседних карт веера
                }
                node.scale.set((raised ? 1.12 : 1) * HAND_SCALE);
                // приподнять карту ещё на 40px — текст на ней виден целиком
                // (просил юзер); выбранная карта держится приподнятой тоже
                node.y = HAND_Y - (raised ? 40 : 0);
                const f = node.getChildByName("selframe");
                if (f) f.visible = raised;
            };
            A.startCardDrag = function startCardDrag(idx, e) {
                if (!G.settings.dragSummon || B.phase !== "player" || overlay
                    || B.discarding || B.picking
                    || B.journeySummon || B.resurrectSummon) return;
                // W82 (поправка юзера): тащатся ВСЕ карты — существа,
                // постройки, ловушки и заклинания (полноценный режим)
                const def = CARDS[B.hand[idx]];
                if (!def) return;
                const node = handNode(idx);
                if (!node) return;
                const p = toDesign(e.global);
                // card — id тащимой карты: бросок сверяет, что на индексе
                // всё ещё она (рука могла смениться за время перетаскивания)
                drag = { idx, card: B.hand[idx], node, homeX: node.x, homeY: node.y,
                    sx: p.x, sy: p.y, moved: false, over: null };
                window.addEventListener("pointerup", endCardDrag);
            };
            A.moveCardDrag = function moveCardDrag(e) {
                if (!drag || !B || B.phase !== "player" || B.stopped || overlay || B.picking) return;
                const p = toDesign(e.global);
                if (!drag.moved) {
                    if (Math.hypot(p.x - drag.sx, p.y - drag.sy) < 12) return; // это клик
                    drag.moved = true;
                    root.cardsLayer.addChild(drag.node); // карта поверх остальных
                    B.selected = drag.idx; // подсветить зону призыва
                    // W360: заклинание с целью — как при выборе кликом: подсветка
                    // допустимых клеток (nearRows у «Культа кочерыжки»/«Толпы
                    // скелетов» — только два ряда у базы, а не зона призыва)
                    const dragDef = CARDS[drag.card];
                    B.spellTarget = !!dragDef && dragDef.type === "spell";
                    B.islandPick = false; // прицел «Летучего острова» снят (W78)
                    redrawHighlight();
                }
                drag.node.x = p.x;
                drag.node.y = Math.min(p.y, 1035);
                drag.node.scale.set(1.12); // перетаскиваемая карта — полноразмерная
                drag.over = cellAt(p.x, p.y);
                // баг юзера: «Негативный поток» и другие прицельные на базу
                // заклинания не перетаскивались в зону жизней базы врага —
                // cellAt там пуст, запоминаем зону базы отдельным флагом
                drag.overBase = p.x >= DROP_BASE.x && p.x <= DROP_BASE.x + DROP_BASE.w
                    && p.y >= DROP_BASE.y && p.y <= DROP_BASE.y + DROP_BASE.h
                    && A.baseTargetNow();
                drawDragFx();
            };
            A.drawDragFx = function drawDragFx() {
                // после exit() сцены dragFx мог остаться ссылкой на уничтоженный
                // Graphics (в Pixi v8 у него внутрь null) — проверяем живость
                if (!dragFx || dragFx.destroyed) {
                    // свечение дуги (W66, юзер: «не с четкими краями, а
                    // полуразмытую, как бы со свечением») — отдельный слой
                    // ПОД чёткой дугой: та же кривая широкими полосами через
                    // BlurFilter; рамка клетки и точка старта остаются чёткими
                    if (dragFxGlow && !dragFxGlow.destroyed)
                        dragFxGlow.destroy({ children: true });
                    dragFxGlow = new PIXI.Graphics();
                    A.dragFxGlowNode = dragFxGlow; // тестам: слой свечения
                    dragFxGlow.eventMode = "none";
                    dragFxGlow.filters = [new PIXI.BlurFilter({
                        strength: 10, quality: 3,
                    })];
                    if (root) root.addChild(dragFxGlow);
                    dragFx = new PIXI.Graphics();
                    dragFx.eventMode = "none";
                    if (root) root.addChild(dragFx); // поверх HUD (добавляется последним)
                }
                dragFx.clear();
                if (dragFxGlow && !dragFxGlow.destroyed) dragFxGlow.clear();
                if (!drag || !drag.moved || (!drag.over && !drag.overBase)) return;
                const [c2, r2] = drag.overBase ? [null, null] : drag.over;
                const target = drag.overBase ? DROP_BASE_CENTER : cellXY(c2, r2);
                const ok = drag.overBase ? true : canDropAt(drag.idx, c2, r2);
                // кривая от домашнего слота карты к центру клетки (дуга набок)
                const dx = target.x - drag.homeX, dy = target.y - drag.homeY;
                const len = Math.hypot(dx, dy) || 1;
                const bow = Math.min(210, len * 0.3);
                const mx = drag.homeX + dx / 2 - dy / len * bow;
                const my = drag.homeY + dy / 2 + dx / len * bow;
                const col = ok ? 0xa8e890 : 0xef9f8c;
                // стрелка на конце дуги (W90, юзер: обрубок → стрелка):
                // направление — касательная кривой в конце (target −
                // контрольная точка), кончик в центре клетки; заливка
                // сплошная, как у стартовой точки, — полностью накрывает
                // обрубок штриха под собой
                const ang = Math.atan2(target.y - my, target.x - mx);
                const AR = 30, AHW = 0.48; // длина и полуугол стрелки
                const aLx = target.x - Math.cos(ang - AHW) * AR,
                    aLy = target.y - Math.sin(ang - AHW) * AR;
                const aRx = target.x - Math.cos(ang + AHW) * AR,
                    aRy = target.y - Math.sin(ang + AHW) * AR;
                // полупрозрачное широкое свечение (размывается фильтром):
                // три слоя — широкий ореол, средний, яркая середина
                if (dragFxGlow && !dragFxGlow.destroyed) {
                    dragFxGlow.moveTo(drag.homeX, drag.homeY - 75);
                    dragFxGlow.quadraticCurveTo(mx, my, target.x, target.y);
                    dragFxGlow.stroke({ width: 22, color: col, alpha: 0.34 });
                    dragFxGlow.moveTo(drag.homeX, drag.homeY - 75);
                    dragFxGlow.quadraticCurveTo(mx, my, target.x, target.y);
                    dragFxGlow.stroke({ width: 13, color: col, alpha: 0.5 });
                    dragFxGlow.moveTo(drag.homeX, drag.homeY - 75);
                    dragFxGlow.quadraticCurveTo(mx, my, target.x, target.y);
                    dragFxGlow.stroke({ width: 7, color: col, alpha: 0.65 });
                    dragFxGlow.circle(drag.homeX, drag.homeY - 75, 10);
                    dragFxGlow.fill({ color: col, alpha: 0.5 });
                    dragFxGlow.moveTo(target.x, target.y);
                    dragFxGlow.lineTo(aLx, aLy);
                    dragFxGlow.lineTo(aRx, aRy);
                    dragFxGlow.closePath();
                    dragFxGlow.fill({ color: col, alpha: 0.5 });
                }
                dragFx.moveTo(drag.homeX, drag.homeY - 75);
                dragFx.quadraticCurveTo(mx, my, target.x, target.y);
                dragFx.stroke({ width: 4.5, color: col, alpha: 0.72 });
                dragFx.circle(drag.homeX, drag.homeY - 75, 7.5);
                dragFx.fill({ color: col });
                dragFx.moveTo(target.x, target.y);
                dragFx.lineTo(aLx, aLy);
                dragFx.lineTo(aRx, aRy);
                dragFx.closePath();
                dragFx.fill({ color: col }); // сплошная стрелка (W90)
                if (drag.over) { // при цели-базе клетки нет — только стрелка
                    dragFx.poly(cellQuad(c2, r2, 6)); // трапеция клетки (W222)
                    dragFx.fill({ color: ok ? 0x7dc95e : 0xd05a3c, alpha: 0.4 });
                }
            };
            A.endCardDrag = function endCardDrag(ev) {
                window.removeEventListener("pointerup", endCardDrag);
                if (!drag) return;
                const d = drag;
                drag = null;
                if (dragFx && !dragFx.destroyed) dragFx.clear();
                if (dragFxGlow && !dragFxGlow.destroyed) dragFxGlow.clear();
                if (!d.moved) { layoutHand(); return; } // короткий клик — выбор уже сыграл pointertap
                let over = d.over;
                let overBase = d.overBase;
                if (ev && ev.clientX !== undefined) { // отпустили за пределами канваса — отмена
                    const r = ctx.app.canvas.getBoundingClientRect();
                    if (ev.clientX < r.left || ev.clientX > r.right || ev.clientY < r.top || ev.clientY > r.bottom) {
                        over = null;
                        overBase = false;
                    }
                }
                // W215 (баг юзера): на индексе уже другая карта — бросок
                // отменяется, иначе сыгралась бы соседняя карта руки
                const sameCard = B.hand[d.idx] === d.card;
                const baseOk = overBase && sameCard && A.baseTargetNow();
                if (sameCard && ((over && canDropAt(d.idx, over[0], over[1])) || baseOk)) {
                    const def = CARDS[B.hand[d.idx]];
                    // заклинания без цели (W82) играются сразу — как клик по
                    // карте (onCardTap); остальные — розыгрыш через ту же
                    // точку onCellTap, что и клик (все проверки на месте)
                    if (def && def.type === "spell"
                        && def.spell.target === "none") {
                        castSpell(d.idx);
                    } else if (baseOk) {
                        // сброс на зону базы врага — как клик по baseZone
                        castSpell(d.idx, { base: true });
                    } else {
                        B.selected = d.idx;
                        B.spellTarget = !!def && def.type === "spell";
                        onCellTap(over[0], over[1]);
                    }
                    if (ctx.sfx) ctx.sfx();
                } else {
                    B.selected = null;
                    B.spellTarget = false;
                    layoutHand();
                    redrawHighlight();
                    refreshHud();
                }
            };

            // ── Шкала конца хода: «+карты ↔ +энергия» ──────────────────────────
            // Постоянный ползунок в HUD (под кнопкой «Конец»). Положение можно
            // менять в любой момент хода (тап/перетаскивание по треку); выбранное
            // сохраняется между ходами. По кнопке «Конец» шкала применяется
            // автоматически: слева — добор карт, справа — энергия на след. ход.
            // Бегунок следует за курсором плавно (без рывков по засечкам), а
            // после отпускания сам доскакивает к ближайшей засечке (просил юзер).
            A.SLIDER_W = 360;
            A.SLIDER_X = 1663;
            A.SLIDER_Y = 626;
            A.SLIDER_GLIDE_MS = 150; // доскок к засечке после отпускания
            A.sliderHeld = false;
            A.sliderVis = null; // плавная доля бегунка 0..1 при перетаскивании
            A.sliderGlide = null; // доскок { from, to, t0 }
            // W358 (баг «после Огра-людоеда не двигается бегунок»): доступность
            // шкалы зависит от B.picking/discarding/phase, а панели выбора
            // закрываются без refreshHud — синхронизируем каждый кадр.
            A.refreshSliderMode = function refreshSliderMode() {
                if (!root || !B || B.watch) return;
                const ud = root.hud && root.hud.userData;
                const sl = ud && ud.slider;
                if (!sl || !sl.track || !sl.thumb || !sl.wrap) return;
                const on = B.phase === "player" && !B.discarding && !B.picking;
                const mode = on ? "static" : "none";
                if (sl.track.eventMode !== mode) sl.track.eventMode = mode;
                if (sl.thumb.eventMode !== mode) sl.thumb.eventMode = mode;
                const a = on ? 1 : 0.45;
                if (sl.wrap.alpha !== a) sl.wrap.alpha = a;
            };
            A.refreshSlider = function refreshSlider() {
                if (!root || !B) return;
                // W256: бой Арены — шкалы нет; у карт — рука нижнего героя
                if (B.watch) {
                    root.hud.userData.pCardsT.text = String((viewFlip ? B.eHand : B.hand).length);
                    return;
                }
                const sl = root.hud.userData.slider;
                const total = spheresTotal();
                B.split = Math.max(0, Math.min(total, B.split));
                // добавки шкалы — на иконках энергии и карт игрока
                root.hud.userData.pEnergyGainT.text = `+${total - B.split}`;
                root.hud.userData.pCardsT.text = `${B.hand.length}+${B.split}`;
                refreshSliderMode();
                const on = B.phase === "player" && !B.discarding && !B.picking;
                sl.track.eventMode = on ? "static" : "none";
                sl.thumb.eventMode = on ? "static" : "none";
                sl.wrap.alpha = on ? 1 : 0.45;
                // drag — за курсором, отпускание — плавный доскок к засечке
                let frac;
                if (sliderVis !== null) frac = sliderVis;
                else if (sliderGlide) {
                    const k = Math.min(1, (performance.now() - sliderGlide.t0) / SLIDER_GLIDE_MS);
                    frac = sliderGlide.from + (sliderGlide.to - sliderGlide.from) * (1 - Math.pow(1 - k, 3));
                } else frac = B.split / total;
                // W248: канавка — спрайт (создан в buildHud), доля «в карты» —
                // синяя мана-заливка 9-slice нужной длины
                const { fill, ticks } = sl.track.userData;
                const w = SLIDER_W, h = 24, x0 = -w / 2;
                const fw = frac * (w - 12);
                fill.visible = fw >= 2;
                globalThis.GAME_UI.size9(fill, Math.max(2, fw), 13);
                fill.position.set(x0 + 6, -6.5);
                // засечки — шаги шкалы: каждая меняет делёж «энергия ↔ карты»
                // (просил юзер); поверх заливки, внутри канавки
                ticks.clear();
                for (let k = 1; k < total; k++) {
                    ticks.rect(x0 + (k / total) * w - 1.5, -h / 2 + 7, 3, h - 14);
                }
                ticks.fill({ color: 0xd9b45c, alpha: 0.8 });
                sl.thumb.position.set(x0 + frac * w, 0); // сфера button_1
            };
            A.sliderApply = function sliderApply(e) {
                // Pixi-событие несёт .global; DOM-событие window (pointermove
                // при перетаскивании) — только clientX/clientY
                const p = toDesign(e.global ? e.global : { x: e.clientX, y: e.clientY });
                const total = spheresTotal();
                let fv = (p.x - SLIDER_X + SLIDER_W / 2) / SLIDER_W;
                fv = Math.max(0, Math.min(1, fv));
                sliderGlide = null; // новый жест отменяет доскок
                sliderVis = fv; // бегунок — на плавной доле, без рывков
                const v = Math.round(fv * total); // засечка — ближайшая
                if (v !== B.split) {
                    B.split = v;
                    dismissSliderHint(); // W353: подсказка шкалы — больше не показывать
                    if (ctx.sfx) ctx.sfx();
                }
                refreshSlider();
            };
            A.sliderGrab = function sliderGrab(e) {
                if (!B || B.phase !== "player" || B.discarding || B.picking) return;
                sliderHeld = true;
                sliderApply(e);
                window.addEventListener("pointermove", sliderMove);
                window.addEventListener("pointerup", sliderUp);
            };
            A.sliderMove = function sliderMove(e) { if (sliderHeld && B && !B.stopped) sliderApply(e); };
            A.sliderUp = function sliderUp() {
                sliderHeld = false;
                window.removeEventListener("pointermove", sliderMove);
                window.removeEventListener("pointerup", sliderUp);
                const total = spheresTotal();
                if (sliderVis !== null && Math.abs(sliderVis - B.split / total) > 0.001) {
                    sliderGlide = { from: sliderVis, to: B.split / total, t0: performance.now() };
                }
                sliderVis = null;
                refreshSlider();
            };

            // ── Панель сброса карт ────────────────────────────────────────────
            // Режим "overflow" (по умолчанию): лимит руки проверяется только
            // здесь — игрок кликами сбрасывает карты по своему выбору, пока
            // в руке не останется 7, тогда ход переходит врагу.
            // Режим "trade": «Торговец» (hon183) — сброс ОДНОЙ карты по
            // выбору после его добора (несколько Торговцев — несколько
            // очередей B.pendingDiscard); ход не передаётся.
            A.discardPanel = null;
            A.closeDiscardPanel = function closeDiscardPanel() {
                if (!discardPanel) return;
                discardPanel.destroy({ children: true });
                discardPanel = null;
                if (B) B.discarding = false;
            };
            A.buildDiscardPanel = function buildDiscardPanel(mode = "overflow") {
                closeDiscardPanel();
                B.discarding = true;
                B.discardMode = mode;
                const node = new PIXI.Container();
                node.eventMode = "static";
                const dim = new PIXI.Graphics();
                dim.rect(-3000, -2000, 7920, 5080);
                dim.fill({ color: 0x000000, alpha: 0.6 });
                dim.eventMode = "static";
                node.addChild(dim);
                const frame = new PIXI.Graphics();
                frame.roundRect(225, 240, 1470, 525, 18);
                frame.fill({ color: 0x171310, alpha: 0.96 });
                frame.stroke({ width: 3, color: 0x6b5c40 });
                node.addChild(frame);
                const titleKey = mode === "trade" ? "trade.discard.title"
                    : mode === "tome" ? "tome.discard.title"
                    : mode === "medal" ? `item.${G.equip.slots.jewel}.name` // W264: надетый медальон
                    : mode === "ritual" ? "ritual.discard.title" : "discard.title";
                const title = T(t(titleKey).toUpperCase(),
                    39, 0xf0c96a, { stroke: { color: 0x241505, width: 7.5 } });
                title.anchor.set(0.5, 0);
                title.position.set(960, 273);
                title.eventMode = "none";
                node.addChild(title);
                const hint = T(mode === "trade" ? t("trade.discard.hint")
                    : mode === "tome" ? t("tome.discard.hint")
                    : mode === "medal" ? t("medal.discard.hint")
                    : mode === "ritual" ? t("ritual.discard.hint")
                    : t("discard.hint", { n: B.hand.length - handMax("p"), max: handMax("p") }), 25, 0xd8c79d);
                hint.anchor.set(0.5, 0);
                hint.position.set(960, 339);
                hint.eventMode = "none";
                node.addChild(hint);
                const n = B.hand.length;
                const spread = Math.min(150, 1350 / Math.max(1, n));
                B.hand.forEach((card, idx) => {
                    const def = CARDS[card];
                    const c = new PIXI.Container();
                    if (def.img) {
                        const face = new PIXI.Sprite(uiTex(`cards/${def.img}.png`));
                        face.anchor.set(0.5, 0.5);
                        face.scale.set(0.825);
                        c.addChild(face);
                    } else { // фолбэк без картинки: рубашка + имя
                        const face = new PIXI.Sprite(uiTex("card_back_small.png"));
                        face.anchor.set(0.5, 0.5);
                        c.addChild(face);
                        const nm = T(GAME_LOC.t(`card.${card}.name`), 18, 0xf3e6c2);
                        nm.anchor.set(0.5);
                        nm.position.set(0, 69);
                        nm.eventMode = "none";
                        c.addChild(nm);
                    }
                    c.position.set(960 + (idx - (n - 1) / 2) * spread, 600);
                    c.__pickIdx = idx; // полёт в сброс после клика (анимации руки)
                    c.eventMode = "static";
                    c.on("pointertap", () => pickDiscard(idx));
                    node.addChild(c);
                });
                root.addChild(node);
                discardPanel = node;
            };
            A.pickDiscard = function pickDiscard(idx) {
                if (!B || !B.discarding || !discardPanel) return;
                // W264 (юзер): Медальон древних — выбранная карта руки не в
                // сброс, а замешивается обратно в колоду (случайное место);
                // это не сброс — способности «при сбросе» молчат
                if (B.discardMode === "medal") {
                    const cid = B.hand.splice(idx, 1)[0];
                    if (cid) {
                        B.deck.splice((Math.random() * (B.deck.length + 1)) | 0, 0, cid);
                        B.scorch.p.delete(cid);
                        const pn = discardPanel.children.find((n2) =>
                            n2.__pickIdx === idx && !n2.destroyed);
                        if (pn) flyToDeck(cid, { x: pn.x, y: pn.y, r: 0, s: 0.825 });
                    }
                    sfx("chpoc");
                    B.medalPick = Math.max(0, (B.medalPick || 0) - 1);
                    if (B.medalPick > 0 && B.hand.length) {
                        layoutHand();
                        buildDiscardPanel("medal");
                    } else {
                        B.medalPick = 0;
                        closeDiscardPanel();
                        layoutHand();
                        refreshHud();
                    }
                    return;
                }
                const cardId = B.hand.splice(idx, 1)[0];
                if (cardId) {
                    B.discard.push(cardId);
                    noteDiscard(1, "p", [cardId], "discard");
                    B.scorch.p.delete(cardId); // метка ушла вместе с этой картой
                    // карта из панели летит в сброс (анимации руки, просил юзер)
                    const pn = discardPanel.children.find((n2) =>
                        n2.__pickIdx === idx && !n2.destroyed);
                    if (pn) flyToDiscard(cardId, { x: pn.x, y: pn.y, r: 0, s: 0.825 });
                }
                sfx("chpoc");
                // «Обряд перемен» (tim307): карта сброшена — теперь выбор
                // существа из сброса для призыва в освободившуюся клетку
                if (B.discardMode === "ritual") {
                    const r = B.ritual;
                    B.ritual = null;
                    closeDiscardPanel();
                    layoutHand();
                    refreshHud();
                    if (r) openRitualSummonPanel({ col: r.col, row: r.row });
                    return;
                }
                // «Живой фолиант» (wis305): карта сброшена (noteDiscard выше
                // уже отработал — «Заряд энергии» wis303 сыграется), теперь
                // выбор действия существа
                if (B.discardMode === "tome") {
                    const tu = B.tomePick;
                    B.tomePick = null;
                    closeDiscardPanel();
                    layoutHand();
                    refreshHud();
                    // цена уплачена сбросом; панель выбора действия (смена
                    // хода/снапшот закроют её, как и прочие панели)
                    if (tu && B.units.includes(tu)) tomePanelOpen(tu);
                    return;
                }
                if (B.discardMode === "trade") {
                    // «Торговец»: ровно один сброс за очередь; остались ещё
                    // Торговцы в этом начале хода — следующая очередь
                    B.pendingDiscard = Math.max(0, (B.pendingDiscard || 0) - 1);
                    if (B.pendingDiscard > 0) {
                        layoutHand();
                        buildDiscardPanel("trade");
                    } else {
                        closeDiscardPanel();
                        layoutHand();
                        refreshHud();
                    }
                    return;
                }
                if (B.hand.length <= handMax("p")) {
                    closeDiscardPanel();
                    layoutHand();
                    refreshHud();
                    if (B.extraTurn && B.extraTurn.p) {
                        // «Временная петля» (tim229): вместо хода врага — ещё
                        // один ход игрока (как в endTurn)
                        B.extraTurn.p = false;
                        playerTurnStart();
                    } else enemyTurnAfterPause(); // сброс завершён — пауза 0.5с (W366) и ход врагу
                } else {
                    layoutHand();
                    buildDiscardPanel(); // пересборка: новый состав руки и счётчик
                }
            };

            // ── Панель СКИДЫВАНИЯ ЛЮБОГО КОЛИЧЕСТВА карт (W95) ──────────────
            // «Огненный бич» (dstr291) и «Игра в кости» (dstr292): игрок
            // кликами помечает любое число карт руки (повторный клик —
            // снимает пометку) и подтверждает кнопкой «Готово» (0 карт —
            // тоже можно: «любое количество»). Открывается ПОСЛЕ розыгрыша
            // карты (castSpell строит её по B.dropPending — карта к тому
            // моменту уже в сбросе, рука пересобрана). По подтверждении
            // карты уходят в сброс и срабатывает эффект заклинания
            // (dropHandAct/dicePlayAct — arenaSpells)
            A.dropPanel = null;
            A.dropCtx = null; // открытая панель: { pending, opts, dice }
            A.closeDropPanel = function closeDropPanel() {
                if (!dropPanel) return;
                dropPanel.destroy({ children: true });
                dropPanel = null;
                dropCtx = null;
                if (B) B.discarding = false;
            };
            // Точный поднабор руки на сумму цен (W100): для альтернативной
            // стоимости «Возжённого нетопыря» (dstr299) — карты общей ценой
            // РОВНО need (спека). Обе стороны: игрок (панель сброса) и ИИ
            // (aiPlay). selfId исключается; из равных по размеру — первый
            // найденный (порядок руки), из разных — самый короткий
            A.altCostSubset = function altCostSubset(hand, selfId, need) {
                const items = [];
                hand.forEach((id) => {
                    if (id === selfId) return;
                    const c = CARDS[id] ? (CARDS[id].cost || 0) : 0;
                    if (c > 0) items.push({ id, c });
                });
                const n = items.length;
                let best = null;
                for (let m = 1; m < (1 << n); m++) {
                    let sum = 0, cnt = 0;
                    for (let k = 0; k < n && sum <= need; k++)
                        if (m & (1 << k)) { sum += items[k].c; cnt++; }
                    if (sum !== need) continue;
                    const sub = items.filter((_, k) => m & (1 << k))
                        .map((x) => x.id);
                    if (!best || sub.length < best.length) best = sub;
                    if (best.length === 1) break;
                }
                return best;
            };
            // opts (W100, «Возжённый нетопырь»): { exactSum, excludeIdx,
            // onDone, titleKey, hintKey } — режим альтернативной стоимости:
            // собрать карты РОВНО на exactSum (кнопка подтверждения молчит
            // до точной суммы), исключённая карта не выбирается, по
            // подтверждению вызывается onDone(сброшенные) вместо
            // dropHandAct
            A.buildDropPanel = function buildDropPanel(pending, opts = null) {
                closeDropPanel();
                B.discarding = true;
                const chosen = new Set();
                // «Игра в кости» (dstr292, W260): скинуть можно не больше,
                // чем карт призыва в своём сбросе (каждой скинутой — пара
                // из удалённых); счёт ДО скидывания — сама кость
                // (заклинание) уже в сбросе и в счёт не идёт
                const dice = !!(pending && pending.dice);
                dropCtx = { pending, opts, dice };
                const cap = dice ? unitsInDiscard("p").length : Infinity;
                const node = new PIXI.Container();
                node.eventMode = "static";
                const dim = new PIXI.Graphics();
                dim.rect(-3000, -2000, 7920, 5080);
                dim.fill({ color: 0x000000, alpha: 0.6 });
                dim.eventMode = "static";
                node.addChild(dim);
                const frame = new PIXI.Graphics();
                frame.roundRect(225, 240, 1470, 525, 18);
                frame.fill({ color: 0x171310, alpha: 0.96 });
                frame.stroke({ width: 3, color: 0x6b5c40 });
                node.addChild(frame);
                const title = T(t(opts && opts.titleKey
                    || (dice ? "drop.diceTitle" : "drop.title"), { n: cap }),
                    39, 0xf0c96a,
                    { stroke: { color: 0x241505, width: 7.5 } });
                title.anchor.set(0.5, 0);
                title.position.set(960, 273);
                title.eventMode = "none";
                node.addChild(title);
                const hint = T(t(opts && opts.hintKey
                    || (dice ? "drop.diceHint" : "drop.hint"), { n: cap }),
                    25, 0xd8c79d, { wordWrap: true, wordWrapWidth: 1380,
                        align: "center" });
                hint.anchor.set(0.5, 0);
                hint.position.set(960, 339);
                hint.eventMode = "none";
                node.addChild(hint);
                const n = B.hand.length;
                const spread = Math.min(150, 1350 / Math.max(1, n));
                const rims = new Map(); // idx → рамка пометки
                B.hand.forEach((card, idx) => {
                    const def = CARDS[card];
                    const c = new PIXI.Container();
                    if (def.img) {
                        const face = new PIXI.Sprite(uiTex(`cards/${def.img}.png`));
                        face.anchor.set(0.5, 0.5);
                        face.scale.set(0.825);
                        c.addChild(face);
                    } else { // фолбэк без картинки: рубашка + имя
                        const face = new PIXI.Sprite(uiTex("card_back_small.png"));
                        face.anchor.set(0.5, 0.5);
                        c.addChild(face);
                        const nm = T(GAME_LOC.t(`card.${card}.name`), 18, 0xf3e6c2);
                        nm.anchor.set(0.5);
                        nm.position.set(0, 69);
                        nm.eventMode = "none";
                        c.addChild(nm);
                    }
                    // исключённая карта (сам «Возжённый нетопырь») — затемнена
                    // и не выбирается
                    if (opts && opts.excludeIdx === idx) {
                        c.alpha = 0.42;
                        c.eventMode = "none";
                        c.position.set(960 + (idx - (n - 1) / 2) * spread, 560);
                        node.addChild(c);
                        return;
                    }
                    c.position.set(960 + (idx - (n - 1) / 2) * spread, 560);
                    c.eventMode = "static";
                    c.on("pointertap", () => {
                        if (chosen.has(idx)) {
                            chosen.delete(idx);
                            const r = rims.get(idx);
                            if (r) { r.destroy(); rims.delete(idx); }
                            c.y = 560;
                        } else {
                            if (chosen.size >= cap) { // предел «Игры в кости»
                                punch(hint);
                                return;
                            }
                            chosen.add(idx);
                            const r = new PIXI.Graphics();
                            r.roundRect(-100, -148, 200, 296, 12);
                            r.stroke({ width: 5, color: 0xf0c96a });
                            r.eventMode = "none";
                            c.addChildAt(r, 0); // рамка под лицом карты
                            rims.set(idx, r);
                            c.y = 532; // помеченные карты приподнимаются
                        }
                        if (ctx.sfx) ctx.sfx();
                    });
                    node.addChild(c);
                });
                node.addChild(globalThis.GAME_UI.button(ctx, {
                    tex: "button_menu.png", label: t("drop.done"),
                    x: 960, y: 722, scale: 0.9, fontSize: 38,
                    onTap: () => confirmDrop([...chosen]),
                }));
                root.addChild(node);
                dropPanel = node;
            };
            // «Готово»: chosen — места помеченных карт в руке
            A.confirmDrop = function confirmDrop(chosen) {
                if (!B || !B.discarding || !dropPanel || !dropCtx) return;
                const { pending, opts, dice } = dropCtx;
                // вынуть помеченные из руки (с конца — индексы не едут) и
                // скинуть в сброс владельца
                const idxs = [...chosen].sort((a, b) => b - a);
                // альтернативная стоимость: подтверждение только на РОВНОЙ
                // сумме цен (иначе кнопка молчит, карты остаются выбранными)
                if (opts && opts.exactSum) {
                    const sum = idxs.reduce((a, i) => a
                        + (CARDS[B.hand[i]] ? (CARDS[B.hand[i]].cost || 0) : 0), 0);
                    if (sum !== opts.exactSum) return;
                }
                const dropped = idxs.map((i) => B.hand.splice(i, 1)[0])
                    .filter(Boolean);
                // «Игра в кости»: изъятие карт призыва — ДО того, как
                // скинутые лягут в сброс (пара = скинутая + удалённая,
                // разные карты — W260)
                const pairs = dice ? diceExile("p", dropped.length) : 0;
                // W440: подтверждение панели — один эффект сброса
                const growEff = {};
                dropped.forEach((id) => {
                    B.discard.push(id);
                    noteDiscard(1, "p", [id], "discard", growEff);
                    B.scorch.p.delete(id); // метка ушла с картой
                });
                closeDropPanel();
                layoutHand();
                refreshHud();
                if (opts && opts.onDone) {
                    opts.onDone(dropped);
                    return;
                }
                if (dice) dicePlayAct("p", pairs);
                else dropHandAct({ col: pending.col, row: pending.row },
                    dropped.length);
            };
        }
    };
})();
