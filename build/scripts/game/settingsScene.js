// СЦЕНА «НАСТРОЙКИ» — звук, музыка, анимации (ползунки-ячейки), язык
// (RU/EN), способ призыва (клик / перетаскивание), прогресс (сохранить /
// загрузить). Панель — спрайты юзера (images/ui/settings/: окно panel1,
// титул panel2, «назад» panel3, бирки panel4, трек panel5, ячейка point,
// кнопки abutton — активная / obutton — пассивная), координаты макета
// for_work/arts/example.png (дизайн 1920×1080, всё 1:1). Панель —
// переиспользуемый компонент buildPanel: её встраивает и сцена из меню,
// и оверлей прямо в бою (arenaHud.js).
// Ползунки: значение 0..12 = номер последней золотой ячейки (12 ячеек
// трека, биекция без округлений); звук применяется к мастеру движкового
// аудио.
// Экран слотов (W228, юзер): «Сохранить»/«Загрузить» открывают 10 слотов
// (сетка 2×5 в окне panel1: лицо героя, имя, место, день/золото/колода,
// дата); занятый слот при сохранении — перезапись с подтверждением,
// загрузка при текущей игре — подтверждение, ✕ — удаление слота.
(function () {
    // Координаты макета (центры, якорь 0.5)
    const TITLE_POS = { x: 960, y: 170 }; // panel2 557×73
    const WIN_POS = { x: 960, y: 598 };   // panel1 1014×639
    const LAB_X = 645;                    // panel4 135×49 — бирки слайдеров
    const TRACK_CX = 1040;                // panel5 552×46 — центр трека
    const TRACK_TY = [370, 435, 500];     // верх треков (шаг 65)
    const CELL_LEFTS = [7, 52, 97, 142, 187, 233, 281, 326, 371, 416, 462, 507];
    const PAIR_ROWS = [627, 705, 785];    // центры рядов пар
    const PAIR_L = 795, PAIR_R = 1126;    // центры кнопок пары
    const BACK_Y = 974;                   // panel3 224×60
    const GOLD = 0xf0c96a, PARCH = 0xf3e6c2, PARCH_DIM = 0xd8c79d, MUTED = 0x8a7c5e;
    const WARN = 0xef9f8c;                // отказ/ошибка в строке статуса
    // Сетка слотов в окне panel1 (1014×639 вокруг WIN_POS): 2 колонки ×
    // 5 рядов, слоты 1–5 слева сверху вниз, 6–10 справа
    const CARD_W = 458, CARD_H = 100, CARD_GX = 14, CARD_GY = 10;
    const GRID_X = WIN_POS.x - CARD_W - CARD_GX / 2;            // 495
    const GRID_Y = WIN_POS.y - (5 * CARD_H + 4 * CARD_GY) / 2;  // 328
    const NOTE_Y = 243;                   // строка подсказки/статуса над окном

    // onBack — «Назад»; onQuit — «В главное меню»; onFlee — «Убежать»
    // (бой); onConcede — «Сдаться» (бой по сети: строки сохранений скрыты);
    // saveWhy — ключ причины, почему сохраняться нельзя (бой/меню),
    // null — можно; startMode — сразу экран слотов ("load" из главного
    // меню): «Назад» с него ведёт к хозяину панели, а не к настройкам
    function buildPanel(ctx, { onBack, onQuit, onFlee, onConcede = null, saveWhy = null, startMode = null }) {
        const { G } = ctx;
        const { T, button, fit } = globalThis.GAME_UI;
        const t = (k, v) => GAME_LOC.t(k, v);
        const outer = new PIXI.Container();
        outer.eventMode = "static";

        function applySound() {
            if (ctx.audio && ctx.audio.setVolume) ctx.audio.setVolume(G.settings.sound / 12);
        }
        function applyMusic() {
            if (ctx.audio && ctx.audio.setMusicVolume) ctx.audio.setMusicVolume(G.settings.music / 12);
        }
        function save() { globalThis.GAME_META.saveSettings(G.settings); }

        // Спрайт по центру (anchor 0.5); interactive — ловит клики
        function spr(tex, x, y, interactive = false) {
            const s = new PIXI.Sprite(ctx.uiTex(tex));
            s.anchor.set(0.5);
            s.position.set(x, y);
            s.eventMode = interactive ? "static" : "none";
            return s;
        }

        // Подпись с обводкой по центру; maxW — ужать по ширине
        function label(s, x, y, size, color, maxW, strokeW = 4) {
            const el = T(s, size, color, { stroke: { color: 0x1c1207, width: strokeW } });
            el.anchor.set(0.5);
            el.position.set(x, y);
            el.eventMode = "none";
            if (maxW) fit(el, maxW);
            return el;
        }

        // Режимы панели: main — сами настройки; save/load — экран слотов
        // сохранений (W228)
        let panelMode = startMode || "main";
        let note = null;  // строка статуса { text, color } до следующей перестройки
        let fresh = 0;    // слот, только что записанный (золотая рамка)
        let modal = null; // окно подтверждения { node, kind, n, yes }
        let cards = [];   // карточки слотов (тесты): { n, empty, node, del }
        let saveBtn = null, loadBtn = null; // кнопки прогресса главного экрана (тесты)

        // Титул + окно (окно глотает клики мимо рядов)
        function frame(titleKey) {
            outer.addChildAt(spr("settings/panel1.png", WIN_POS.x, WIN_POS.y, true), 0);
            outer.addChild(spr("settings/panel2.png", TITLE_POS.x, TITLE_POS.y));
            outer.addChild(label(t(titleKey), TITLE_POS.x, TITLE_POS.y, 44, GOLD, 500, 6));
        }

        // Ползунок: бирка + трек с 12 ячейками; клик по треку ставит
        // значение = номер кликнутой ячейки (0..12, клик левее первой — 0);
        // клик по бирке с надписью сбрасывает ползунок в ноль (юзер)
        function slider(labelKey, key, row) {
            const ty = TRACK_TY[row], cy = ty + 23;
            const plate = spr("settings/panel4.png", LAB_X, cy, true);
            plate.cursor = "pointer";
            plate.on("pointertap", () => {
                if (ctx.sfx) ctx.sfx();
                G.settings[key] = 0;
                if (key === "sound") applySound();
                else if (key === "music") applyMusic();
                save();
                rebuild();
            });
            outer.addChild(plate);
            outer.addChild(label(t(labelKey).toUpperCase(), LAB_X, cy, 24, PARCH, 122));
            const track = spr("settings/panel5.png", TRACK_CX, cy, true);
            track.cursor = "pointer";
            track.on("pointertap", (e) => {
                if (ctx.sfx) ctx.sfx();
                // toLocal у спрайта с якорем 0.5 даёт координату от ЦЕНТРА
                // (−276…+276), ячейки же меряны в текстурных (0…552) —
                // сдвигаем на полширины текстуры
                const lx = track.toLocal(e.global).x + track.texture.width / 2;
                let k = 0, best = 1e9;
                for (let i = 0; i < CELL_LEFTS.length; i++) {
                    const d = Math.abs(lx - (CELL_LEFTS[i] + 19));
                    if (d < best) { best = d; k = i; }
                }
                G.settings[key] = (best > 19 && lx < CELL_LEFTS[0]) ? 0 : k + 1;
                if (key === "sound") applySound();
                else if (key === "music") applyMusic();
                save();
                rebuild();
            });
            outer.addChild(track);
            // заполненные (золотые) ячейки поверх тёмных ячеек трека:
            // значение = число золотых ячеек, без округлений
            const fill = Math.max(0, Math.min(12, G.settings[key]));
            for (let i = 0; i < fill; i++) {
                outer.addChild(spr("settings/point.png",
                    TRACK_CX - 276 + CELL_LEFTS[i] + 19, ty + 23.5));
            }
        }

        // Пара кнопок: активная — abutton (золотая кромка), пассивная —
        // obutton; options: [lab, active, x, onTap]
        function pair(y, options) {
            for (const [lab, active, x, onTap] of options) {
                outer.addChild(button(ctx, {
                    tex: active ? "settings/abutton.png" : "settings/obutton.png",
                    label: lab, x, y, fontSize: 22,
                    labelColor: active ? GOLD : PARCH_DIM,
                    onTap,
                }));
            }
        }

        // Нижние кнопки panel3: одна — «Назад» (макет); с миром/подземельем
        // добавляется «В главное меню»; в бою ещё и «Убежать». Экран слотов
        // — только «Назад»
        function bottomButtons() {
            const mk = (x, lab, onTap) => outer.addChild(button(ctx, {
                tex: "settings/panel3.png", label: lab, x, y: BACK_Y, fontSize: 24, onTap,
            }));
            const backTap = () => (panelMode === "main" ? onBack() : slotsBack());
            if (panelMode !== "main") {
                mk(960, t("settings.back"), backTap);
            } else if (onQuit && onFlee) { // бой: «Назад» + «Убежать» + «В главное меню»
                mk(700, t("settings.back"), backTap);
                mk(960, t("settings.flee").toUpperCase(), onFlee);
                mk(1220, t("settings.quit").toUpperCase(), onQuit);
            } else if (onConcede) { // бой по сети: «Назад» + «Сдаться»
                mk(830, t("settings.back"), backTap);
                mk(1090, t("online.concede").toUpperCase(), onConcede);
            } else if (onQuit) { // выход в главное меню рядом с «Назад» (просил юзер)
                mk(830, t("settings.back"), backTap);
                mk(1090, t("settings.quit").toUpperCase(), onQuit);
            } else {
                mk(960, t("settings.back"), backTap);
            }
        }

        // ── Экран слотов (W228) ─────────────────────────────────────────
        const META = () => globalThis.GAME_META;
        const p2 = (v) => String(v).padStart(2, "0");
        function fmtTs(ts) {
            const d = new Date(ts);
            return `${p2(d.getDate())}.${p2(d.getMonth() + 1)}.${d.getFullYear()} `
                + `${p2(d.getHours())}:${p2(d.getMinutes())}`;
        }
        // где герой: подземелье и этаж / город с карты / зона мира
        function placeText(info) {
            if (info.place === "dungeon") {
                const cd = globalThis.GAME_DATA.CAVES[info.cave];
                const key = cd && globalThis.GAME_WORLDGEN.ELEM_CAVE_LABEL[cd.elem];
                return t("settings.placeCave", { cave: key ? t(key) : String(info.cave), n: info.floor || 1 });
            }
            if (info.place === "city") {
                if (info.cap) return t("settings.placeCapital", { name: t(`world.capital.${info.elem}`) });
                return info.name ? t("settings.placeCity", { name: info.name }) : t("city.name");
            }
            return info.elem ? t("settings.placeWorld", { zone: t(`elem.${info.elem}`) })
                : t("world.title");
        }
        const heroName = (info) => globalThis.GAME_UI.heroTitle(info.hero || "gorbag");
        // текущая игра есть (в G или автосейвом) — загрузка её заменит
        const gameAtStake = () => !!G.live || !!META().loadRun();

        // строка подсказки/статуса над окном слотов и под парами настроек
        function noteLine(y, fallback, fallbackColor) {
            const txt = note ? note.text : fallback;
            if (!txt) return;
            // W249: обводка толще — строка над окном лежит на арте меню
            const el = T(txt, note ? 22 : 19, note ? note.color : fallbackColor,
                { stroke: { color: 0x1c1207, width: 6 } });
            el.anchor.set(0.5, 0.5);
            el.position.set(960, y);
            el.eventMode = "none";
            fit(el, 980);
            outer.addChild(el);
        }

        // Окно подтверждения поверх панели: «ДА» — действие, «НЕТ»/Escape —
        // отмена. Затемнение под окном глотает клики по слотам
        function ask(kind, n, title, sub, yes) {
            closeModal();
            const node = new PIXI.Container();
            node.eventMode = "static";
            const dim = new PIXI.Graphics().rect(-3000, -2000, 8000, 6000)
                .fill({ color: 0x000000, alpha: 0.55 });
            dim.eventMode = "static";
            node.addChild(dim);
            const BX = 960, BY = WIN_POS.y, BW = 700, BH = 250;
            const box = new PIXI.Graphics();
            box.roundRect(BX - BW / 2, BY - BH / 2, BW, BH, 16)
                .fill({ color: 0x171310, alpha: 0.97 })
                .stroke({ width: 4, color: 0x8a7346 });
            box.eventMode = "static";
            node.addChild(box);
            const tt = T(title, 32, GOLD, { stroke: { color: 0x1c1207, width: 5 },
                wordWrap: true, wordWrapWidth: BW - 60, align: "center" });
            tt.anchor.set(0.5, 0);
            tt.position.set(BX, BY - BH / 2 + 26);
            tt.eventMode = "none";
            node.addChild(tt);
            if (sub) {
                const st = T(sub, 21, PARCH_DIM, { wordWrap: true, wordWrapWidth: BW - 60, align: "center" });
                st.anchor.set(0.5, 0);
                st.position.set(BX, BY - BH / 2 + 80);
                st.eventMode = "none";
                node.addChild(st);
            }
            node.addChild(button(ctx, { tex: "settings/abutton.png", label: t("settings.yes"),
                x: BX - 150, y: BY + BH / 2 - 52, fontSize: 24, labelColor: GOLD,
                onTap: () => answer(true) }));
            node.addChild(button(ctx, { tex: "settings/obutton.png", label: t("settings.no"),
                x: BX + 150, y: BY + BH / 2 - 52, fontSize: 24, labelColor: PARCH,
                onTap: () => answer(false) }));
            outer.addChild(node);
            modal = { node, kind, n, yes, title, sub };
        }
        function closeModal() {
            if (!modal) return;
            if (!modal.node.destroyed) modal.node.destroy({ children: true });
            modal = null;
        }
        function answer(ok) {
            if (!modal) return;
            const yes = modal.yes;
            closeModal();
            if (ok) yes();
        }

        // Действия слотов. Сохранение: пустой — сразу, занятый — с
        // подтверждением перезаписи; загрузка при текущей игре — с
        // подтверждением (несохранённое пропадёт). Загрузка уводит в игру —
        // панель умирает со сменой сцены (в бою — вместе с ареной)
        function doSave(n) {
            const ok = G.saveSlot(n);
            fresh = ok ? n : 0;
            note = ok ? { text: t("settings.savedSlot", { n }), color: GOLD }
                : { text: t("settings.saveFail"), color: WARN };
            rebuild();
        }
        function doLoad(n) {
            const ok = G.loadSlot(n);
            if (!ok && !outer.destroyed) {
                note = { text: t("settings.loadFail"), color: WARN };
                rebuild();
            }
        }
        // Файловый сейв (Shift+«Сохранить»/«Загрузить»): save.json в корне
        // игры, без экрана слотов и подтверждений
        const saveFileName = () => (globalThis.GAME_SAVE_FILE
            && globalThis.GAME_SAVE_FILE.name) || "save.json";
        function doSaveFile() {
            Promise.resolve(G.saveFile()).then((ok) => {
                if (outer.destroyed) return;
                note = ok
                    ? { text: t("settings.savedFile", { file: saveFileName() }), color: GOLD }
                    : { text: t("settings.saveFileFail", { file: saveFileName() }), color: WARN };
                rebuild();
            }, () => {});
        }
        function doLoadFile() {
            Promise.resolve(G.loadFile()).then((ok) => {
                if (ok || outer.destroyed) return;
                note = { text: t("settings.loadFileFail", { file: saveFileName() }), color: WARN };
                rebuild();
            }, () => {});
        }
        function tapSlot(n) {
            if (modal || panelMode === "main") return;
            const s = META().listSlots()[n - 1];
            if (!s) return;
            if (panelMode === "save") {
                if (s.empty) doSave(n);
                else ask("overwrite", n, t("settings.confirmOverwrite", { n }),
                    t("settings.confirmOverwriteSub", {
                        what: `${heroName(s.info)} — ${placeText(s.info)} (${fmtTs(s.ts)})`,
                    }), () => doSave(n));
            } else if (!s.empty) {
                if (gameAtStake()) ask("load", n, t("settings.confirmLoad", { n }),
                    t("settings.confirmLoadSub"), () => doLoad(n));
                else doLoad(n);
            }
        }
        function tapDelete(n) {
            if (modal || panelMode === "main") return;
            const s = META().listSlots()[n - 1];
            if (!s || s.empty) return;
            ask("delete", n, t("settings.confirmDelete", { n }), t("settings.confirmDeleteSub"), () => {
                META().deleteSlot(n);
                if (fresh === n) fresh = 0;
                note = { text: t("settings.deletedSlot", { n }), color: PARCH_DIM };
                rebuild();
            });
        }
        // «Назад» со слотов: к настройкам, а открытым сразу на слотах
        // (главное меню → «Загрузить») — к хозяину панели
        function slotsBack() {
            closeModal();
            note = null;
            fresh = 0;
            if (startMode) onBack();
            else rebuild("main");
        }
        // Escape: окно подтверждения → экран слотов → (false) хозяин сам
        function back() {
            if (modal) { closeModal(); return true; }
            if (panelMode !== "main") { if (ctx.sfx) ctx.sfx(); slotsBack(); return true; }
            return false;
        }

        // карточка слота: рамка-плашка, лицо героя, 4 строки, ✕ удаления
        function slotCard(s, x, y) {
            const c = new PIXI.Container();
            c.position.set(x, y);
            const bg = new PIXI.Graphics();
            bg.roundRect(0, 0, CARD_W, CARD_H, 12)
                .fill({ color: 0x221c17, alpha: 0.92 })
                .stroke({ width: 3, color: 0x6b5c40 });
            c.addChild(bg);
            const glow = new PIXI.Graphics();
            glow.roundRect(0, 0, CARD_W, CARD_H, 12).stroke({ width: 4, color: GOLD });
            glow.alpha = fresh === s.n ? 1 : 0;
            glow.eventMode = "none";
            const txt = (str, size, color, px, py, ax = 0, maxW = 0) => {
                const el = T(str, size, color);
                el.anchor.set(ax, 0);
                el.position.set(px, py);
                el.eventMode = "none";
                if (maxW) fit(el, maxW);
                c.addChild(el);
                return el;
            };
            let del = null;
            if (s.empty) {
                txt(t("settings.slot", { n: s.n }), 18, GOLD, 16, 8);
                txt(t("settings.slotEmpty"), 24, MUTED, CARD_W / 2, 40, 0.5);
            } else {
                const info = s.info || {};
                const h = globalThis.GAME_DATA.HEROES[info.hero];
                if (h && h.img) {
                    const face = new PIXI.Sprite(ctx.uiTex(`heroes/${h.img}.png`));
                    face.scale.set(0.255); // 230×338 → 59×86
                    face.position.set(10, 7);
                    face.eventMode = "none";
                    c.addChild(face);
                }
                const TX = 82, TW = CARD_W - TX - 14;
                txt(t("settings.slot", { n: s.n }), 18, GOLD, TX, 6);
                txt(fmtTs(s.ts), 17, MUTED, CARD_W - 42, 8, 1);
                txt(heroName(info), 24, PARCH, TX, 27, 0, TW);
                txt(placeText(info), 18, PARCH_DIM, TX, 55, 0, TW);
                txt(t("settings.slotStats", { day: info.day || 0, gold: info.gold || 0,
                    deck: info.deck || 0 }), 16, MUTED, TX, 78, 0, TW);
                // ✕ — удалить слот (с подтверждением)
                del = new PIXI.Container();
                del.position.set(CARD_W - 20, 19);
                // W248: круглая кнопка с крестом — спрайт вместо круга и «✕»
                const dg = new PIXI.Sprite(ctx.uiTex("btn_close.png"));
                dg.anchor.set(0.5);
                dg.width = dg.height = 28;
                del.addChild(dg);
                del.eventMode = "static";
                del.cursor = "pointer";
                del.on("pointerover", () => { dg.tint = 0xffe2a8; });
                del.on("pointerout", () => { dg.tint = 0xffffff; });
                del.on("pointertap", (e) => {
                    e.stopPropagation();
                    if (ctx.sfx) ctx.sfx();
                    tapDelete(s.n);
                });
                c.addChild(del);
            }
            c.addChild(glow);
            // пустой слот загрузить нечего — приглушён и глух к кликам
            const live = !(s.empty && panelMode === "load");
            if (live) {
                c.eventMode = "static";
                c.cursor = "pointer";
                c.on("pointerover", () => { glow.alpha = 1; });
                c.on("pointerout", () => { glow.alpha = fresh === s.n ? 1 : 0; });
                c.on("pointertap", () => {
                    if (ctx.sfx) ctx.sfx();
                    tapSlot(s.n);
                });
            } else {
                c.eventMode = "none";
                c.alpha = 0.55;
            }
            outer.addChild(c);
            cards.push({ n: s.n, empty: !!s.empty, node: c, del });
        }

        function rebuildSlots() {
            frame(panelMode === "save" ? "settings.saveTitle" : "settings.loadTitle");
            noteLine(NOTE_Y, t(panelMode === "save" ? "settings.saveHint" : "settings.loadHint"), PARCH_DIM);
            META().listSlots().forEach((s, i) => {
                const col = i < 5 ? 0 : 1, row = i % 5;
                slotCard(s, GRID_X + col * (CARD_W + CARD_GX), GRID_Y + row * (CARD_H + CARD_GY));
            });
            bottomButtons();
        }

        function pickLang(code) {
            if (ctx.sfx) ctx.sfx();
            G.settings.lang = code;
            GAME_LOC.setLang(code);
            save();
            rebuild();
        }

        function pickSummon(v) {
            if (ctx.sfx) ctx.sfx();
            G.settings.dragSummon = !!v;
            save();
            rebuild();
        }

        function rebuild(nextMode) {
            if (outer.destroyed) return;
            if (nextMode && nextMode !== panelMode) { panelMode = nextMode; note = null; fresh = 0; }
            modal = null; // узел окна умрёт вместе с детьми панели
            cards = [];
            saveBtn = loadBtn = null;
            for (const ch of outer.removeChildren()) ch.destroy({ children: true });
            if (panelMode !== "main") { rebuildSlots(); return; }

            frame("settings.title");
            slider("settings.sound", "sound", 0);
            slider("settings.music", "music", 1);
            // скорость анимаций/передвижений боя: 0..10, живое значение —
            // арена читает его каждый кадр (arena.js animK)
            slider("settings.anim", "animSpeed", 2);

            pair(PAIR_ROWS[0], [
                ["РУССКИЙ", GAME_LOC.lang === "ru", PAIR_L, () => pickLang("ru")],
                ["ENGLISH", GAME_LOC.lang === "en", PAIR_R, () => pickLang("en")],
            ]);

            // способ призыва: клик по карте → клетка, или перетаскивание
            pair(PAIR_ROWS[1], [
                [t("settings.summonClick").toUpperCase(), !G.settings.dragSummon, PAIR_L, () => pickSummon(false)],
                [t("settings.summonDrag").toUpperCase(), !!G.settings.dragSummon, PAIR_R, () => pickSummon(true)],
            ]);

            if (onConcede) { bottomButtons(); return; }
            // прогресс игры (W228): «Сохранить»/«Загрузить» открывают экран
            // 10 слотов. В бою и из главного меню сохраняться нельзя —
            // кнопка приглушена и по клику объясняет почему (saveWhy)
            saveBtn = outer.addChild(button(ctx, {
                tex: saveWhy ? "settings/obutton.png" : "settings/abutton.png",
                label: t("settings.save"), x: PAIR_L, y: PAIR_ROWS[2], fontSize: 22,
                labelColor: saveWhy ? MUTED : GOLD,
                onTap: (e) => {
                    if (globalThis.GAME_UI.isShift(e)) {
                        if (!saveWhy) { doSaveFile(); return; }
                        note = { text: t(saveWhy), color: WARN };
                        rebuild();
                        return;
                    }
                    if (!saveWhy) { rebuild("save"); return; }
                    note = { text: t(saveWhy), color: WARN };
                    rebuild();
                },
            }));
            loadBtn = outer.addChild(button(ctx, {
                tex: "settings/obutton.png", label: t("settings.load"),
                x: PAIR_R, y: PAIR_ROWS[2], fontSize: 22, labelColor: PARCH,
                onTap: (e) => {
                    if (globalThis.GAME_UI.isShift(e)) { doLoadFile(); return; }
                    rebuild("load");
                },
            }));

            // подпись о музыке; после отказа «Сохранить» — его причина
            noteLine(850, t("settings.musicNote"), MUTED);
            note = null; // причина живёт до следующей перестройки

            bottomButtons();
        }
        rebuild();
        return {
            node: outer, rebuild, applySound, applyMusic, back,
            get mode() { return panelMode; },
            // тест-хуки экрана слотов (W228)
            test: {
                cards: () => cards.map((c) => ({ n: c.n, empty: c.empty,
                    x: c.node.x, y: c.node.y, alpha: c.node.alpha,
                    texts: c.node.children.filter((n) => n.text !== undefined).map((n) => n.text),
                    canDelete: !!c.del })),
                tapSlot: (n) => {
                    const c = cards.find((x) => x.n === n);
                    if (c && c.node.eventMode === "static") c.node.emit("pointertap", {});
                },
                tapDelete: (n) => {
                    const c = cards.find((x) => x.n === n);
                    if (c && c.del) c.del.emit("pointertap", { stopPropagation() {} });
                },
                tapSave: (ev) => { if (saveBtn && !saveBtn.destroyed) saveBtn.emit("pointertap", ev || {}); },
                tapLoad: (ev) => { if (loadBtn && !loadBtn.destroyed) loadBtn.emit("pointertap", ev || {}); },
                modal: () => (modal ? { kind: modal.kind, n: modal.n,
                    title: modal.title, sub: modal.sub } : null),
                answer: (ok) => answer(!!ok),
                texts: () => {
                    const out = [];
                    (function walk(n) { if (n.text) out.push(n.text); n.children.forEach(walk); })(outer);
                    return out;
                },
            },
        };
    }

    // Снимок текущей сцены в дизайн-разрешении 1920×1080 — подложка
    // настроек: сзади видна ЗАТЕНЁННАЯ СЦЕНА, откуда открыли (юзер), а не
    // подложка-коридор. Сцена-хозяин выз captureSettingsBg ПЕРЕД
    // go("settings") (сцена при переключении умирает — остаётся снимок).
    // Рисуем контейнер сцен ui с ОТКЛЮЧЁННЫМ летербокс-трансформом.
    function captureSettingsBg(ctx) {
        const G = ctx.G;
        if (G.__settingsShot) { G.__settingsShot.destroy(true); G.__settingsShot = null; }
        try { // W150: рендер снимка вынесен в общий хелпер GAME_UI.sceneShot
            G.__settingsShot = globalThis.GAME_UI.sceneShot(ctx);
        } catch (e) { /* снимок не вышел — сцена возьмёт штатную подложку */ }
    }

    function createSettingsScene(ctx) {
        const { scenes, G, ui } = ctx;
        const { dimBg } = globalThis.GAME_UI;
        let root = null, panel = null;

        // «Назад» возвращает туда, откуда открыли (меню/мир/подземелье)
        function goBack() {
            const to = G.uiReturn || "menu";
            G.uiReturn = null;
            scenes.go(to);
        }

        return {
            // Эскейп = «Назад» (просил юзер: кнопки «выход» меню — на клавише);
            // на экране слотов — шаг назад (окно подтверждения → слоты →
            // настройки)
            update() {
                if (!ctx.input.wasPressed("Escape")) return;
                if (!(panel && panel.back())) goBack();
            },
            enter() {
                // «В главное меню» — только когда настройки открыты из
                // мира или подземелья (из меню строка выхода уже есть)
                const inGame = G.uiReturn === "dungeon" || G.uiReturn === "world";
                const quit = inGame
                    ? () => { G.uiReturn = null; scenes.go("menu"); }
                    : undefined;
                // сохраняться — только из игры (мир/город/подземелье);
                // главное меню → «Загрузить» открывает сразу слоты (G.uiSlots)
                const startMode = G.uiSlots || null;
                G.uiSlots = null;
                panel = buildPanel(ctx, { onBack: goBack, onQuit: quit, startMode,
                    saveWhy: inGame && G.live ? null : "settings.saveMenu" });
                panel.applySound();
                root = new PIXI.Container();
                root.eventMode = "static";
                // сзади — затенённый снимок сцены, откуда открыли (юзер);
                // без снимка (прямые go("settings") из проб) — штатный коридор
                if (G.__settingsShot) {
                    root.addChild(new PIXI.Sprite(G.__settingsShot));
                    root.addChild(new PIXI.Graphics()
                        .rect(0, 0, 1920, 1080)
                        .fill({ color: 0x000000, alpha: 0.85 }));
                } else {
                    root.addChild(dimBg(ctx, 0.85));
                }
                root.addChild(panel.node);
                ui.addChild(root);
            },
            exit() {
                if (root) { root.destroy({ children: true }); root = null; }
                panel = null;
                if (G.__settingsShot) { G.__settingsShot.destroy(true); G.__settingsShot = null; }
            },
            api: {
                setStep(key, v) {
                    G.settings[key] = Math.max(0, Math.min(12, v));
                    if (key === "sound") panel && panel.applySound();
                    else if (key === "music") panel && panel.applyMusic();
                    globalThis.GAME_META.saveSettings(G.settings);
                    panel && panel.rebuild();
                },
                setLang(code) {
                    G.settings.lang = code;
                    GAME_LOC.setLang(code);
                    globalThis.GAME_META.saveSettings(G.settings);
                    panel && panel.rebuild();
                },
                setDragSummon(v) {
                    G.settings.dragSummon = !!v;
                    globalThis.GAME_META.saveSettings(G.settings);
                    panel && panel.rebuild();
                },
                state() { return { ...G.settings, lang: GAME_LOC.lang }; },
                // слоты сохранений (W228): данные, прямые действия и экран
                slots: () => globalThis.GAME_META.listSlots(),
                saveSlot: (n) => G.saveSlot(n),
                loadSlot: (n) => G.loadSlot(n),
                saveFile: () => G.saveFile(),
                loadFile: () => G.loadFile(),
                deleteSlot: (n) => globalThis.GAME_META.deleteSlot(n),
                openSlots: (mode) => panel && panel.rebuild(mode), // "save" | "load" | "main"
                panelMode: () => (panel ? panel.mode : null),
                panel: () => (panel ? panel.test : null),
            },
        };
    }

    globalThis.GAME_SETTINGS_SCENE = { createSettingsScene, buildPanel, captureSettingsBg };
})();
