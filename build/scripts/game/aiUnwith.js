// ИИ: УСКОРИТЕЛЬ ПРОСЧЁТА (W349). Модули боя написаны внутри with (A): каждое
// имя внутри ищется во время выполнения. Глазами это незаметно, а «мозг»
// (aiBrain.js) за ход проигрывает тысячи вариантов — с with он вдвое медленнее.
// Здесь исходник разбирает парсер (dll/acorn.js): свободные имена, которые
// живут на A, получают явное «A.имя», сам with снимается. Смысл кода прежний,
// файлы игры НЕ меняются — переписанное живёт только в памяти потока мозга
// (aiWorker.js) и в кэше симулятора (for_work/unwith.cjs).
// Не разобрал (незнакомая конструкция) — бросает ошибку, и поток берёт
// исходники как есть: медленнее, но верно. В index.html не подключается.
(function (root) {
    const isA = (n) => !!n && n.type === "Identifier" && n.name === "A";

    // имена, которые модули вешают на A: A.x = …, литерал const A = { … },
    // Object.assign(A, { … }) и Object.defineProperty(A, "x", …)
    function propsOf(asts) {
        const P = new Set();
        const keys = (o) => {
            for (const p of o.properties)
                if (p.key && !p.computed) P.add(p.key.name || String(p.key.value));
        };
        const target = (n) => {
            if (!n) return;
            if (n.type === "MemberExpression") {
                if (isA(n.object) && !n.computed) P.add(n.property.name);
            } else if (n.type === "ArrayPattern") n.elements.forEach(target);
            else if (n.type === "ObjectPattern")
                n.properties.forEach((p) => target(p.value || p.argument));
            else if (n.type === "AssignmentPattern") target(n.left);
        };
        const go = (n) => {
            if (!n || typeof n.type !== "string") return;
            if (n.type === "AssignmentExpression") target(n.left);
            else if (n.type === "UpdateExpression") target(n.argument);
            else if (n.type === "VariableDeclarator") {
                if (isA(n.id) && n.init && n.init.type === "ObjectExpression") keys(n.init);
            } else if (n.type === "CallExpression" && n.callee.type === "MemberExpression"
                && n.callee.object.name === "Object" && isA(n.arguments[0])) {
                const fn = n.callee.property.name;
                if (fn === "assign") n.arguments.slice(1).forEach((o) => {
                    if (o.type === "ObjectExpression") keys(o);
                });
                if (fn === "defineProperty" && n.arguments[1].type === "Literal")
                    P.add(String(n.arguments[1].value));
            }
            for (const k in n) {
                const v = n[k];
                if (Array.isArray(v)) v.forEach(go);
                else if (v && typeof v === "object" && v.type) go(v);
            }
        };
        asts.forEach(go);
        return P;
    }

    // один исходник без with: обход дерева с областями видимости
    function rewrite(src, ast, names) {
        const edits = [];  // [с, по, чем заменить]
        const scopes = []; // множества имён; "with" — граница with (A)
        const bind = (p, S) => { // имена шаблона-объявления
            if (!p) return;
            if (p.type === "Identifier") S.add(p.name);
            else if (p.type === "ArrayPattern") p.elements.forEach((e) => bind(e, S));
            else if (p.type === "ObjectPattern") p.properties.forEach((e) =>
                bind(e.type === "RestElement" ? e.argument : e.value, S));
            else if (p.type === "AssignmentPattern") bind(p.left, S);
            else if (p.type === "RestElement") bind(p.argument, S);
        };
        const each = (n, f) => { // прямые потомки узла
            for (const k in n) {
                const v = n[k];
                if (Array.isArray(v)) { for (const x of v) if (x && x.type) f(x); }
                else if (v && typeof v.type === "string") f(v);
            }
        };
        const varsOf = (n, S) => { // var — до границы функции
            if (/^(Arrow)?Function/.test(n.type)) return;
            if (n.type === "VariableDeclaration" && n.kind === "var")
                n.declarations.forEach((d) => bind(d.id, S));
            each(n, (x) => varsOf(x, S));
        };
        const lexOf = (list, S) => { // let, const, функции и классы блока
            for (const s of list) {
                if (s.type === "VariableDeclaration") {
                    if (s.kind !== "var") s.declarations.forEach((d) => bind(d.id, S));
                } else if (s.type === "FunctionDeclaration" || s.type === "ClassDeclaration")
                    S.add(s.id.name);
            }
        };
        const ref = (n, short) => {
            const nm = n.name;
            for (let i = scopes.length - 1; i >= 0; i--) {
                if (scopes[i] === "with") {
                    if (nm !== "A" && nm !== "arguments" && names.has(nm))
                        edits.push([n.start, n.end, (short ? nm + ": A." : "A.") + nm]);
                    return;
                }
                if (scopes[i].has(nm)) {
                    if (nm === "A" && scopes.includes("with"))
                        throw new Error("имя A перекрыто внутри with: " + n.start);
                    return;
                }
            }
        };
        // внутри шаблона-объявления — выражения: умолчания, вычисляемые ключи
        const inPat = (p) => {
            if (!p) return;
            if (p.type === "ArrayPattern") p.elements.forEach(inPat);
            else if (p.type === "ObjectPattern") p.properties.forEach((e) => {
                if (e.type === "RestElement") { inPat(e.argument); return; }
                if (e.computed) go(e.key);
                inPat(e.value);
            });
            else if (p.type === "AssignmentPattern") { inPat(p.left); go(p.right); }
            else if (p.type === "RestElement") inPat(p.argument);
        };
        const within = (S, f) => { scopes.push(S); f(); scopes.pop(); };
        const fn = (n) => {
            const S = new Set(), body = n.body;
            if (n.type === "FunctionExpression" && n.id) S.add(n.id.name);
            n.params.forEach((p) => bind(p, S));
            if (body.type === "BlockStatement") { varsOf(body, S); lexOf(body.body, S); }
            within(S, () => {
                n.params.forEach(inPat);
                if (body.type === "BlockStatement") body.body.forEach(go);
                else go(body);
            });
        };
        const VISIT = {
            Identifier: (n) => ref(n),
            MemberExpression(n) { go(n.object); if (n.computed) go(n.property); },
            Property(n) {
                if (n.computed) go(n.key);
                if (!n.shorthand) go(n.value);
                else if (n.value.type === "Identifier") ref(n.value, true);
                else throw new Error("сокращение с умолчанием в присваивании: " + n.start);
            },
            MethodDefinition(n) { if (n.computed) go(n.key); go(n.value); },
            PropertyDefinition(n) { if (n.computed) go(n.key); go(n.value); },
            LabeledStatement: (n) => go(n.body),
            BreakStatement() {},
            ContinueStatement() {},
            VariableDeclarator(n) { inPat(n.id); go(n.init); },
            FunctionDeclaration: fn,
            FunctionExpression: fn,
            ArrowFunctionExpression: fn,
            ClassDeclaration(n) {
                go(n.superClass);
                within(new Set(n.id ? [n.id.name] : []), () => n.body.body.forEach(go));
            },
            BlockStatement(n) {
                const S = new Set();
                lexOf(n.body, S);
                if (n.type === "Program") varsOf(n, S);
                within(S, () => n.body.forEach(go));
            },
            SwitchStatement(n) {
                const S = new Set();
                n.cases.forEach((c) => lexOf(c.consequent, S));
                go(n.discriminant);
                within(S, () => n.cases.forEach((c) => { go(c.test); c.consequent.forEach(go); }));
            },
            ForStatement(n) {
                const S = new Set();
                lexOf([n.init || n.left].filter(Boolean), S);
                within(S, () => each(n, go));
            },
            CatchClause(n) {
                const S = new Set();
                bind(n.param, S);
                within(S, () => { inPat(n.param); go(n.body); });
            },
            WithStatement(n) {
                if (!isA(n.object)) throw new Error("with не по A: " + n.start);
                edits.push([n.start, n.body.start, ""]);
                within("with", () => go(n.body));
            },
        };
        VISIT.ClassExpression = VISIT.ClassDeclaration;
        VISIT.Program = VISIT.BlockStatement;
        VISIT.ForInStatement = VISIT.ForOfStatement = VISIT.ForStatement;
        const go = (n) => {
            if (!n) return;
            const f = VISIT[n.type];
            if (f) f(n); else each(n, go);
        };
        go(ast);
        edits.sort((a, b) => a[0] - b[0]);
        let out = "", at = 0;
        for (const [s, e, t] of edits) { out += src.slice(at, s) + t; at = e; }
        return out + src.slice(at);
    }

    // исходники модулей боя (все вместе: имена A собираются по всем сразу) —
    // те же модули без with
    root.GAME_UNWITH = function unwith(parse, texts) {
        const opt = { ecmaVersion: "latest", sourceType: "script" };
        const asts = texts.map((t) => parse(t, opt)), names = propsOf(asts);
        return texts.map((t, i) => rewrite(t, asts[i], names));
    };
})(typeof self === "undefined" ? globalThis : self);
