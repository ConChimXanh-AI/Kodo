import { isStdlibIoCall, STDLIB_NAMESPACES } from "../typecheck/stdlib_types.js";
import { JS_RUNTIME_PRELUDE, TS_RUNTIME_PRELUDE } from "./runtime.js";
const JS_RESERVED = new Set([
    "await", "break", "case", "catch", "class", "const", "continue", "debugger",
    "default", "delete", "do", "else", "enum", "export", "extends", "false",
    "finally", "for", "function", "if", "import", "in", "instanceof", "let",
    "new", "null", "return", "super", "switch", "this", "throw", "true", "try",
    "typeof", "var", "void", "while", "with", "yield", "implements", "interface",
    "package", "private", "protected", "public", "static", "async",
    "eval", "arguments", "undefined", "NaN", "Infinity", "Ok", "Err", "Some", "None",
]);
function safeId(name) {
    if (name === "_")
        return "_";
    return JS_RESERVED.has(name) ? `_kd_${name}` : name;
}
function escapeJsStr(s) {
    return JSON.stringify(s);
}
function isPrimitiveEq(t) {
    return (t !== undefined &&
        (t.kind === "Int" ||
            t.kind === "Float" ||
            t.kind === "Str" ||
            t.kind === "Bool" ||
            t.kind === "Unit"));
}
function hasControlFlow(expr) {
    switch (expr.kind) {
        case "BlockExpr":
        case "IfExpr":
        case "MatchExpr":
        case "TryExpr":
            return true;
        case "IntLit":
        case "FloatLit":
        case "StrLit":
        case "BoolLit":
        case "UnitLit":
        case "IdentExpr":
        case "ErrorExpr":
            return false;
        case "InterpStrExpr":
            return expr.exprs.some(hasControlFlow);
        case "ListLit":
            return expr.elements.some(hasControlFlow);
        case "MapLit":
            return expr.entries.some((e) => hasControlFlow(e.key) || hasControlFlow(e.value));
        case "LambdaExpr":
            return false; // Lambda isolates its own body control flow
        case "UnaryExpr":
            return hasControlFlow(expr.operand);
        case "BinaryExpr":
            return hasControlFlow(expr.left) || hasControlFlow(expr.right);
        case "RangeExpr":
            return hasControlFlow(expr.start) || hasControlFlow(expr.end);
        case "PipeExpr":
            return hasControlFlow(expr.left) || hasControlFlow(expr.right);
        case "CallExpr":
            return hasControlFlow(expr.callee) || expr.args.some((a) => hasControlFlow(a.value));
        case "MemberExpr":
            return hasControlFlow(expr.object);
        case "WithExpr":
            return hasControlFlow(expr.target) || expr.updates.some((u) => hasControlFlow(u.value));
    }
}
class TsEmitter {
    info;
    typed;
    tempCounter = 0;
    fnReturnTypes = [];
    constructor(info, typed = true) {
        this.info = info;
        this.typed = typed;
    }
    freshTemp(prefix = "__t") {
        this.tempCounter += 1;
        return `${prefix}${this.tempCounter}`;
    }
    indent(level) {
        return "  ".repeat(level);
    }
    emitProgram(program) {
        const prelude = this.typed ? TS_RUNTIME_PRELUDE : JS_RUNTIME_PRELUDE;
        const out = [prelude.trimEnd(), ""];
        if (this.typed) {
            for (const decl of program.decls) {
                if (decl.kind === "TypeAliasDecl") {
                    out.push(this.emitTypeAlias(decl));
                }
                else if (decl.kind === "StructDecl") {
                    out.push(this.emitStruct(decl));
                }
                else if (decl.kind === "EnumDecl") {
                    out.push(this.emitEnum(decl));
                }
            }
        }
        for (const decl of program.decls) {
            if (decl.kind === "TopLetDecl") {
                const lines = [];
                const val = this.lowerExpr(decl.value, lines, 0);
                for (const l of lines)
                    out.push(l);
                const typeStr = this.typed && decl.typeAnn !== null ? `: ${this.emitType(decl.typeAnn)}` : "";
                out.push(`const ${safeId(decl.name)}${typeStr} = ${val};`);
            }
        }
        for (const decl of program.decls) {
            if (decl.kind === "FnDecl") {
                out.push("");
                out.push(this.emitFn(decl));
            }
        }
        const mainSig = this.info.functions.get("main");
        if (mainSig !== undefined) {
            out.push("");
            out.push(mainSig.isIo ? "await main();" : "main();");
        }
        return `${out.join("\n").trimEnd()}\n`;
    }
    emitType(te) {
        if (te.kind === "UnitType")
            return "void";
        if (te.kind === "FnType") {
            const ps = te.params.map((p, i) => `p${i}: ${this.emitType(p)}`).join(", ");
            const ret = this.emitType(te.returnType);
            return `(${ps}) => ${te.isIo ? `Promise<${ret}>` : ret}`;
        }
        switch (te.name) {
            case "Int":
            case "Float":
                return "number";
            case "Str":
                return "string";
            case "Bool":
                return "boolean";
            case "Unit":
                return "void";
            case "JsonVal":
                return "Record<string, unknown>";
            case "List":
                return `readonly ${this.emitType(te.typeArgs[0] ?? te)}[]`;
            case "Map":
                return `ReadonlyMap<${this.emitType(te.typeArgs[0] ?? te)}, ${this.emitType(te.typeArgs[1] ?? te)}>`;
            case "Option":
                return `__KdOption<${this.emitType(te.typeArgs[0] ?? te)}>`;
            case "Result":
                return `__KdResult<${this.emitType(te.typeArgs[0] ?? te)}, ${this.emitType(te.typeArgs[1] ?? te)}>`;
            case "Entry":
                return `__KdEntry<${this.emitType(te.typeArgs[0] ?? te)}, ${this.emitType(te.typeArgs[1] ?? te)}>`;
            default:
                return safeId(te.name);
        }
    }
    emitTypeAlias(decl) {
        return `type ${safeId(decl.name)} = ${this.emitType(decl.target)};`;
    }
    emitStruct(decl) {
        const fields = decl.fields
            .map((f) => `  readonly ${safeId(f.name)}: ${this.emitType(f.typeAnn)};`)
            .join("\n");
        return `interface ${safeId(decl.name)} {\n${fields}\n}`;
    }
    emitEnum(decl) {
        const variants = decl.variants.map((v) => {
            const fStr = v.fields
                .map((f) => `; readonly ${safeId(f.name)}: ${this.emitType(f.typeAnn)}`)
                .join("");
            return `  | { readonly __tag: ${escapeJsStr(v.name)}${fStr} }`;
        });
        return `type ${safeId(decl.name)} =\n${variants.join("\n")};`;
    }
    emitFn(decl) {
        const sig = this.info.functions.get(decl.name);
        const isIo = decl.isIo;
        const params = decl.params
            .map((p) => (this.typed ? `${safeId(p.name)}: ${this.emitType(p.typeAnn)}` : safeId(p.name)))
            .join(", ");
        const baseRet = decl.returnType !== null ? this.emitType(decl.returnType) : "void";
        const retType = isIo ? `Promise<${baseRet}>` : baseRet;
        const prefix = isIo ? "async function" : "function";
        const retAnn = this.typed ? `: ${retType}` : "";
        const lines = [`${prefix} ${safeId(decl.name)}(${params})${retAnn} {`];
        this.fnReturnTypes.push(sig?.returnType ?? null);
        try {
            const wantReturn = sig === undefined || sig.returnType.kind !== "Unit";
            if (decl.body.kind === "BlockExpr") {
                this.emitBlockBody(decl.body, lines, 1, wantReturn ? "__return" : null);
            }
            else {
                const res = this.lowerExpr(decl.body, lines, 1);
                if (wantReturn) {
                    lines.push(`${this.indent(1)}return ${res};`);
                }
                else {
                    lines.push(`${this.indent(1)}${res};`);
                }
            }
        }
        finally {
            this.fnReturnTypes.pop();
        }
        lines.push("}");
        return lines.join("\n");
    }
    emitBlockBody(block, lines, lvl, assignTarget) {
        const n = block.stmts.length;
        for (let i = 0; i < n; i += 1) {
            const stmt = block.stmts[i];
            if (stmt === undefined)
                continue;
            const isLast = i === n - 1;
            if (isLast && stmt.kind === "ExprStmt" && assignTarget !== null) {
                const et = this.info.exprTypes.get(stmt.expr);
                if (et?.kind === "Never") {
                    this.emitStmt(stmt, lines, lvl);
                }
                else {
                    const val = this.lowerExpr(stmt.expr, lines, lvl);
                    if (assignTarget === "__return") {
                        lines.push(`${this.indent(lvl)}return ${val};`);
                    }
                    else {
                        lines.push(`${this.indent(lvl)}${assignTarget} = ${val};`);
                    }
                }
            }
            else {
                this.emitStmt(stmt, lines, lvl);
            }
        }
    }
    emitStmt(stmt, lines, lvl) {
        const pad = this.indent(lvl);
        switch (stmt.kind) {
            case "LetStmt":
            case "MutStmt": {
                const kw = stmt.kind === "LetStmt" ? "const" : "let";
                const val = this.lowerExpr(stmt.value, lines, lvl);
                const typeStr = this.typed && stmt.typeAnn !== null ? `: ${this.emitType(stmt.typeAnn)}` : "";
                lines.push(`${pad}${kw} ${safeId(stmt.name)}${typeStr} = ${val};`);
                return;
            }
            case "AssignStmt": {
                const val = this.lowerExpr(stmt.value, lines, lvl);
                lines.push(`${pad}${safeId(stmt.target)} ${stmt.op} ${val};`);
                return;
            }
            case "ForStmt": {
                const bind = safeId(stmt.binding);
                if (stmt.iterable.kind === "RangeExpr") {
                    const st = this.lowerExpr(stmt.iterable.start, lines, lvl);
                    const en = this.lowerExpr(stmt.iterable.end, lines, lvl);
                    const cmp = stmt.iterable.inclusive ? "<=" : "<";
                    const loopVar = bind === "_" ? this.freshTemp("__i") : bind;
                    lines.push(`${pad}for (let ${loopVar} = ${st}; ${loopVar} ${cmp} ${en}; ${loopVar}++) {`);
                    this.emitBlockBody(stmt.body, lines, lvl + 1, null);
                    lines.push(`${pad}}`);
                    return;
                }
                const iter = this.lowerExpr(stmt.iterable, lines, lvl);
                const loopVar = bind === "_" ? this.freshTemp("__item") : bind;
                lines.push(`${pad}for (const ${loopVar} of ${iter}) {`);
                this.emitBlockBody(stmt.body, lines, lvl + 1, null);
                lines.push(`${pad}}`);
                return;
            }
            case "WhileStmt": {
                if (!hasControlFlow(stmt.condition)) {
                    const cond = this.lowerExpr(stmt.condition, lines, lvl);
                    lines.push(`${pad}while (${cond}) {`);
                    this.emitBlockBody(stmt.body, lines, lvl + 1, null);
                    lines.push(`${pad}}`);
                }
                else {
                    lines.push(`${pad}while (true) {`);
                    const cond = this.lowerExpr(stmt.condition, lines, lvl + 1);
                    lines.push(`${this.indent(lvl + 1)}if (!(${cond})) break;`);
                    this.emitBlockBody(stmt.body, lines, lvl + 1, null);
                    lines.push(`${pad}}`);
                }
                return;
            }
            case "RetStmt": {
                if (stmt.value === null) {
                    lines.push(`${pad}return;`);
                }
                else {
                    const val = this.lowerExpr(stmt.value, lines, lvl);
                    lines.push(`${pad}return ${val};`);
                }
                return;
            }
            case "BreakStmt":
                lines.push(`${pad}break;`);
                return;
            case "ContinueStmt":
                lines.push(`${pad}continue;`);
                return;
            case "ExprStmt": {
                const res = this.lowerExpr(stmt.expr, lines, lvl);
                if (!/^__t\d+$/.test(res) && res !== "undefined") {
                    lines.push(`${pad}${res};`);
                }
                return;
            }
        }
    }
    lowerExpr(expr, lines, lvl) {
        const pad = this.indent(lvl);
        switch (expr.kind) {
            case "IntLit":
                return String(expr.value);
            case "FloatLit":
                return Number.isInteger(expr.value) ? expr.value.toFixed(1) : String(expr.value);
            case "StrLit":
                return escapeJsStr(expr.value);
            case "BoolLit":
                return expr.value ? "true" : "false";
            case "UnitLit":
                return "undefined";
            case "ErrorExpr":
                return "undefined";
            case "InterpStrExpr": {
                const chunks = [];
                for (let i = 0; i < expr.parts.length; i += 1) {
                    const p = expr.parts[i] ?? "";
                    if (p.length > 0)
                        chunks.push(escapeJsStr(p));
                    const sub = expr.exprs[i];
                    if (sub !== undefined) {
                        const subVal = this.lowerExpr(sub, lines, lvl);
                        const subT = this.info.exprTypes.get(sub);
                        chunks.push(`__kd_fmt(${subVal}, ${subT?.kind === "Float" ? "true" : "false"})`);
                    }
                }
                return chunks.length > 0 ? chunks.join(" + ") : '""';
            }
            case "IdentExpr": {
                if (expr.name === "None")
                    return "None";
                if (this.info.variantToEnum.has(expr.name)) {
                    return `{ __tag: ${escapeJsStr(expr.name)} }`;
                }
                return safeId(expr.name);
            }
            case "ListLit": {
                const items = expr.elements.map((e) => this.lowerExpr(e, lines, lvl));
                return `[${items.join(", ")}]`;
            }
            case "MapLit": {
                const entries = expr.entries.map((e) => `[${this.lowerExpr(e.key, lines, lvl)}, ${this.lowerExpr(e.value, lines, lvl)}]`);
                return `new Map([${entries.join(", ")}])`;
            }
            case "LambdaExpr": {
                const params = expr.params
                    .map((p) => this.typed && p.typeAnn !== null ? `${safeId(p.name)}: ${this.emitType(p.typeAnn)}` : safeId(p.name))
                    .join(", ");
                const prefix = expr.isIo ? "async " : "";
                const fnT = this.info.exprTypes.get(expr);
                const wantRet = fnT?.kind === "Fn" ? fnT.returnType.kind !== "Unit" : true;
                if (expr.body.kind === "BlockExpr") {
                    const bodyLines = [];
                    this.emitBlockBody(expr.body, bodyLines, lvl + 1, wantRet ? "__return" : null);
                    return `${prefix}(${params}) => {\n${bodyLines.join("\n")}\n${pad}}`;
                }
                if (!hasControlFlow(expr.body)) {
                    const dummy = [];
                    const bodyExpr = this.lowerExpr(expr.body, dummy, lvl + 1);
                    if (dummy.length === 0) {
                        return `${prefix}(${params}) => (${bodyExpr})`;
                    }
                }
                const bodyLines = [];
                const res = this.lowerExpr(expr.body, bodyLines, lvl + 1);
                if (wantRet)
                    bodyLines.push(`${this.indent(lvl + 1)}return ${res};`);
                return `${prefix}(${params}) => {\n${bodyLines.join("\n")}\n${pad}}`;
            }
            case "BlockExpr": {
                const bt = this.info.exprTypes.get(expr);
                if (bt?.kind === "Unit" || bt?.kind === "Never") {
                    this.emitBlockBody(expr, lines, lvl, null);
                    return "undefined";
                }
                const tmp = this.freshTemp();
                lines.push(this.typed ? `${pad}let ${tmp}!: any;` : `${pad}let ${tmp};`);
                this.emitBlockBody(expr, lines, lvl, tmp);
                return tmp;
            }
            case "IfExpr": {
                const it = this.info.exprTypes.get(expr);
                const isVoid = it?.kind === "Unit" || it?.kind === "Never";
                const tmp = isVoid ? null : this.freshTemp();
                if (tmp !== null)
                    lines.push(this.typed ? `${pad}let ${tmp}!: any;` : `${pad}let ${tmp};`);
                this.emitIfStmt(expr, lines, lvl, tmp);
                return tmp ?? "undefined";
            }
            case "MatchExpr": {
                const mt = this.info.exprTypes.get(expr);
                const isVoid = mt?.kind === "Unit" || mt?.kind === "Never";
                const tmp = isVoid ? null : this.freshTemp();
                if (tmp !== null)
                    lines.push(this.typed ? `${pad}let ${tmp}!: any;` : `${pad}let ${tmp};`);
                this.emitMatchStmt(expr, lines, lvl, tmp);
                return tmp ?? "undefined";
            }
            case "TryExpr": {
                const innerVal = this.lowerExpr(expr.expr, lines, lvl);
                const innerT = this.info.exprTypes.get(expr.expr);
                const resVar = this.freshTemp("__try");
                lines.push(`${pad}const ${resVar} = ${innerVal};`);
                if (innerT?.kind === "Option") {
                    lines.push(`${pad}if (${resVar}.__tag === "None") return None;`);
                }
                else {
                    lines.push(`${pad}if (${resVar}.__tag === "Err") return ${resVar};`);
                }
                return `${resVar}.value`;
            }
            case "UnaryExpr": {
                const operand = this.lowerExpr(expr.operand, lines, lvl);
                return expr.op === "not" ? `!(${operand})` : `-(${operand})`;
            }
            case "BinaryExpr": {
                const left = this.lowerExpr(expr.left, lines, lvl);
                const right = this.lowerExpr(expr.right, lines, lvl);
                switch (expr.op) {
                    case "and":
                        return `(${left} && ${right})`;
                    case "or":
                        return `(${left} || ${right})`;
                    case "div":
                        return `__kd_idiv(${left}, ${right})`;
                    case "%":
                        return `__kd_imod(${left}, ${right})`;
                    case "/":
                        return `__kd_fdiv(${left}, ${right})`;
                    case "==": {
                        const lt = this.info.exprTypes.get(expr.left);
                        return isPrimitiveEq(lt) ? `(${left} === ${right})` : `__kd_eq(${left}, ${right})`;
                    }
                    case "!=": {
                        const lt = this.info.exprTypes.get(expr.left);
                        return isPrimitiveEq(lt) ? `(${left} !== ${right})` : `!__kd_eq(${left}, ${right})`;
                    }
                    default:
                        return `(${left} ${expr.op} ${right})`;
                }
            }
            case "RangeExpr":
                return "undefined";
            case "PipeExpr": {
                const leftArg = { name: null, value: expr.left, span: expr.left.span };
                if (expr.right.kind === "CallExpr") {
                    return this.emitCall(expr.right.callee, [leftArg, ...expr.right.args], lines, lvl);
                }
                return this.emitCall(expr.right, [leftArg], lines, lvl);
            }
            case "CallExpr":
                return this.emitCall(expr.callee, expr.args, lines, lvl);
            case "MemberExpr": {
                const obj = this.lowerExpr(expr.object, lines, lvl);
                return `${obj}.${safeId(expr.member)}`;
            }
            case "WithExpr": {
                const target = this.lowerExpr(expr.target, lines, lvl);
                const updates = expr.updates
                    .map((u) => `${safeId(u.name)}: ${this.lowerExpr(u.value, lines, lvl)}`)
                    .join(", ");
                return `{ ...${target}, ${updates} }`;
            }
        }
    }
    emitIfStmt(expr, lines, lvl, targetVar) {
        const pad = this.indent(lvl);
        const cond = this.lowerExpr(expr.condition, lines, lvl);
        lines.push(`${pad}if (${cond}) {`);
        this.emitBlockBody(expr.thenBranch, lines, lvl + 1, targetVar);
        if (expr.elseBranch === null) {
            lines.push(`${pad}}`);
            return;
        }
        if (expr.elseBranch.kind === "BlockExpr") {
            lines.push(`${pad}} else {`);
            this.emitBlockBody(expr.elseBranch, lines, lvl + 1, targetVar);
            lines.push(`${pad}}`);
            return;
        }
        // else if
        if (!hasControlFlow(expr.elseBranch.condition)) {
            const elseCond = this.lowerExpr(expr.elseBranch.condition, [], lvl);
            lines.push(`${pad}} else if (${elseCond}) {`);
            this.emitBlockBody(expr.elseBranch.thenBranch, lines, lvl + 1, targetVar);
            if (expr.elseBranch.elseBranch !== null) {
                this.emitElseChain(expr.elseBranch.elseBranch, lines, lvl, targetVar);
            }
            else {
                lines.push(`${pad}}`);
            }
        }
        else {
            lines.push(`${pad}} else {`);
            this.emitIfStmt(expr.elseBranch, lines, lvl + 1, targetVar);
            lines.push(`${pad}}`);
        }
    }
    emitElseChain(branch, lines, lvl, targetVar) {
        const pad = this.indent(lvl);
        if (branch.kind === "BlockExpr") {
            lines.push(`${pad}} else {`);
            this.emitBlockBody(branch, lines, lvl + 1, targetVar);
            lines.push(`${pad}}`);
        }
        else {
            lines.push(`${pad}} else {`);
            this.emitIfStmt(branch, lines, lvl + 1, targetVar);
            lines.push(`${pad}}`);
        }
    }
    emitMatchStmt(expr, lines, lvl, targetVar) {
        const pad = this.indent(lvl);
        const scr = this.lowerExpr(expr.scrutinee, lines, lvl);
        const scrVar = this.freshTemp("__m");
        lines.push(`${pad}const ${scrVar} = ${scr};`);
        const scrType = this.info.exprTypes.get(expr.scrutinee);
        for (let i = 0; i < expr.arms.length; i += 1) {
            const arm = expr.arms[i];
            if (arm === undefined)
                continue;
            const conds = [];
            const binds = [];
            this.emitPatternCheck(scrVar, scrType, arm.pattern, conds, binds);
            const condStr = conds.length > 0 ? conds.join(" && ") : "true";
            if (arm.guard === null) {
                const kw = i === 0 ? "if" : "else if";
                lines.push(`${pad}${kw} (${condStr}) {`);
                for (const b of binds)
                    lines.push(`${this.indent(lvl + 1)}${b}`);
                this.emitArmBody(arm.body, lines, lvl + 1, targetVar);
                lines.push(`${pad}}`);
            }
            else {
                const kw = i === 0 ? "if" : "else if";
                if (binds.length === 0 && !hasControlFlow(arm.guard)) {
                    const gExpr = this.lowerExpr(arm.guard, [], lvl + 1);
                    lines.push(`${pad}${kw} (${condStr} && (${gExpr})) {`);
                    this.emitArmBody(arm.body, lines, lvl + 1, targetVar);
                    lines.push(`${pad}}`);
                }
                else {
                    // Use a matched flag when guard needs bound variables
                    const okFlag = this.freshTemp("__g");
                    lines.push(`${pad}${kw} (${condStr}) {`);
                    for (const b of binds)
                        lines.push(`${this.indent(lvl + 1)}${b}`);
                    const gExpr = this.lowerExpr(arm.guard, lines, lvl + 1);
                    lines.push(`${this.indent(lvl + 1)}var ${okFlag} = Boolean(${gExpr});`);
                    lines.push(`${this.indent(lvl + 1)}if (${okFlag}) {`);
                    this.emitArmBody(arm.body, lines, lvl + 2, targetVar);
                    lines.push(`${this.indent(lvl + 1)}}`);
                    lines.push(`${pad}}`);
                    // Remaining arms stay inside `if (!__g)` so fallthrough works on guard failure
                    if (i + 1 < expr.arms.length) {
                        lines.push(`${pad}if (!(${condStr}) || !${okFlag}) {`);
                        const rest = { ...expr, arms: expr.arms.slice(i + 1) };
                        this.emitMatchRest(scrVar, scrType, rest, lines, lvl + 1, targetVar);
                        lines.push(`${pad}}`);
                        return;
                    }
                }
            }
        }
    }
    emitMatchRest(scrVar, scrType, expr, lines, lvl, targetVar) {
        const fake = {
            ...expr,
            scrutinee: { kind: "IdentExpr", name: scrVar, span: expr.scrutinee.span },
        };
        if (scrType !== undefined)
            this.info.exprTypes.set(fake.scrutinee, scrType);
        this.emitMatchStmt(fake, lines, lvl, targetVar);
    }
    emitArmBody(body, lines, lvl, targetVar) {
        if (body.kind === "BlockExpr") {
            this.emitBlockBody(body, lines, lvl, targetVar);
            return;
        }
        const val = this.lowerExpr(body, lines, lvl);
        const bt = this.info.exprTypes.get(body);
        if (targetVar !== null && bt?.kind !== "Never") {
            lines.push(`${this.indent(lvl)}${targetVar} = ${val};`);
        }
    }
    emitPatternCheck(target, targetType, pat, conds, binds) {
        switch (pat.kind) {
            case "WildcardPattern":
                return;
            case "IdentPattern":
                binds.push(`const ${safeId(pat.name)} = ${target};`);
                return;
            case "LiteralPattern": {
                const lit = pat.litKind === "Str"
                    ? escapeJsStr(String(pat.value))
                    : pat.litKind === "Bool"
                        ? pat.value
                            ? "true"
                            : "false"
                        : String(pat.value);
                conds.push(`${target} === ${lit}`);
                return;
            }
            case "ConstructorPattern": {
                if (pat.name === "Some" || pat.name === "None") {
                    conds.push(`${target}.__tag === ${escapeJsStr(pat.name)}`);
                    if (pat.name === "Some" && pat.args[0] !== undefined) {
                        this.emitPatternCheck(`${target}.value`, undefined, pat.args[0].pattern, conds, binds);
                    }
                    return;
                }
                if (pat.name === "Ok" || pat.name === "Err") {
                    conds.push(`${target}.__tag === ${escapeJsStr(pat.name)}`);
                    const field = pat.name === "Ok" ? "value" : "error";
                    if (pat.args[0] !== undefined) {
                        this.emitPatternCheck(`${target}.${field}`, undefined, pat.args[0].pattern, conds, binds);
                    }
                    return;
                }
                const enumName = this.info.variantToEnum.get(pat.name);
                if (enumName !== undefined) {
                    conds.push(`${target}.__tag === ${escapeJsStr(pat.name)}`);
                    const vDef = this.info.enums.get(enumName)?.variantMap.get(pat.name);
                    if (vDef !== undefined) {
                        for (let i = 0; i < pat.args.length; i += 1) {
                            const arg = pat.args[i];
                            if (arg === undefined)
                                continue;
                            const fname = arg.name ?? vDef.fields[i]?.name;
                            if (fname !== undefined) {
                                this.emitPatternCheck(`${target}.${safeId(fname)}`, undefined, arg.pattern, conds, binds);
                            }
                        }
                    }
                    return;
                }
                const sDef = this.info.structs.get(pat.name);
                if (sDef !== undefined) {
                    for (let i = 0; i < pat.args.length; i += 1) {
                        const arg = pat.args[i];
                        if (arg === undefined)
                            continue;
                        const fname = arg.name ?? sDef.fields[i]?.name;
                        if (fname !== undefined) {
                            this.emitPatternCheck(`${target}.${safeId(fname)}`, undefined, arg.pattern, conds, binds);
                        }
                    }
                }
            }
        }
    }
    emitCall(callee, args, lines, lvl) {
        if (callee.kind === "MemberExpr") {
            const obj = callee.object;
            const m = callee.member;
            if (obj.kind === "IdentExpr" && STDLIB_NAMESPACES.has(obj.name)) {
                const argExprs = args.map((a) => this.lowerExpr(a.value, lines, lvl));
                const ns = obj.name.toLowerCase();
                const isIo = isStdlibIoCall(obj.name, m);
                const callStr = `__kd_${ns}_${m}(${argExprs.join(", ")})`;
                return isIo ? `(await ${callStr})` : callStr;
            }
            const recvType = this.info.exprTypes.get(obj);
            const recvStr = this.lowerExpr(obj, lines, lvl);
            const argExprs = args.map((a) => this.lowerExpr(a.value, lines, lvl));
            if (recvType?.kind === "List") {
                return `__kd_list_${m}(${[recvStr, ...argExprs].join(", ")})`;
            }
            if (recvType?.kind === "Map") {
                return `__kd_map_${m}(${[recvStr, ...argExprs].join(", ")})`;
            }
            if (recvType?.kind === "Str") {
                return `__kd_str_${m}(${[recvStr, ...argExprs].join(", ")})`;
            }
            if (recvType?.kind === "Result") {
                return `__kd_result_${m}(${[recvStr, ...argExprs].join(", ")})`;
            }
            if (recvType?.kind === "Option") {
                return `__kd_option_${m}(${[recvStr, ...argExprs].join(", ")})`;
            }
            return `${recvStr}.${safeId(m)}(${argExprs.join(", ")})`;
        }
        const argExprs = args.map((a) => this.lowerExpr(a.value, lines, lvl));
        if (callee.kind === "IdentExpr") {
            const name = callee.name;
            if (name === "Some" || name === "Ok" || name === "Err") {
                return `${name}(${argExprs.join(", ")})`;
            }
            if (name === "Int") {
                return `Math.trunc(${argExprs[0] ?? "0"})`;
            }
            if (name === "Float") {
                return `(${argExprs[0] ?? "0"})`;
            }
            if (name === "Str") {
                const a0 = args[0]?.value;
                const t0 = a0 !== undefined ? this.info.exprTypes.get(a0) : undefined;
                return `__kd_fmt(${argExprs[0] ?? '""'}, ${t0?.kind === "Float" ? "true" : "false"})`;
            }
            const sDef = this.info.structs.get(name);
            if (sDef !== undefined) {
                const pairs = args.map((a, idx) => {
                    const fname = a.name ?? sDef.fields[idx]?.name ?? `f${idx}`;
                    return `${safeId(fname)}: ${argExprs[idx] ?? "undefined"}`;
                });
                return `({ ${pairs.join(", ")} })`;
            }
            const enumName = this.info.variantToEnum.get(name);
            if (enumName !== undefined) {
                const vDef = this.info.enums.get(enumName)?.variantMap.get(name);
                const pairs = args.map((a, idx) => {
                    const fname = a.name ?? vDef?.fields[idx]?.name ?? `f${idx}`;
                    return `${safeId(fname)}: ${argExprs[idx] ?? "undefined"}`;
                });
                const extra = pairs.length > 0 ? `, ${pairs.join(", ")}` : "";
                return `({ __tag: ${escapeJsStr(name)}${extra} })`;
            }
            const calleeT = this.info.exprTypes.get(callee);
            const isIo = this.info.ioFunctions.has(name) || (calleeT?.kind === "Fn" && calleeT.isIo);
            const callStr = `${safeId(name)}(${argExprs.join(", ")})`;
            return isIo ? `(await ${callStr})` : callStr;
        }
        const calleeStr = this.lowerExpr(callee, lines, lvl);
        const calleeT = this.info.exprTypes.get(callee);
        const callStr = `(${calleeStr})(${argExprs.join(", ")})`;
        return calleeT?.kind === "Fn" && calleeT.isIo ? `(await ${callStr})` : callStr;
    }
}
export function emitTs(program, info) {
    return new TsEmitter(info, true).emitProgram(program);
}
export function emitJs(program, info) {
    return new TsEmitter(info, false).emitProgram(program);
}
//# sourceMappingURL=emitter.js.map