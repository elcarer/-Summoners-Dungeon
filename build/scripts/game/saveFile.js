// ФАЙЛОВОЕ СОХРАНЕНИЕ (Shift+«Сохранить»/«Загрузить»): save.json в корне
// игры. В Electron — через preload-мост window.GAME_FILE (IPC главного
// процесса, пишет рядом с index.html); в браузере на dev-сервере — через
// /__file_save (dev_server.py кладёт файл в build/save.json). Интерфейс
// асинхронный, ошибки не бросаются: { ok, data?, missing?, error? }.
(function () {
    const FILE_NAME = "save.json";
    const ENDPOINT = "./__file_save";

    async function write(text) {
        const bridge = globalThis.GAME_FILE;
        if (bridge && typeof bridge.save === "function") {
            try {
                return await bridge.save(text);
            } catch (e) { return { ok: false, error: String(e) }; }
        }
        try {
            const r = await fetch(ENDPOINT, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ data: text }),
            });
            if (!r.ok) return { ok: false, error: "HTTP " + r.status };
            const j = await r.json().catch(() => null);
            return j && j.ok ? { ok: true } : { ok: false, error: (j && j.error) || "fail" };
        } catch (e) { return { ok: false, error: String(e) }; }
    }

    async function read() {
        const bridge = globalThis.GAME_FILE;
        if (bridge && typeof bridge.load === "function") {
            try {
                return await bridge.load();
            } catch (e) { return { ok: false, error: String(e) }; }
        }
        try {
            const r = await fetch(ENDPOINT, { cache: "no-store" });
            if (r.status === 404) return { ok: false, missing: true };
            if (!r.ok) return { ok: false, error: "HTTP " + r.status };
            const j = await r.json().catch(() => null);
            return j && typeof j.data === "string"
                ? { ok: true, data: j.data } : { ok: false, error: "bad response" };
        } catch (e) { return { ok: false, error: String(e) }; }
    }

    globalThis.GAME_SAVE_FILE = { name: FILE_NAME, write, read };
})();
