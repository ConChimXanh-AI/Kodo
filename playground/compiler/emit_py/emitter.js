import { STDLIB_NAMESPACES } from "../typecheck/stdlib_types.js";
import { PY_RUNTIME_PRELUDE } from "./runtime.js";
const PY_RESERVED = new Set([
    "False", "None", "True", "and", "as", "assert", "async", "await", "break",
    "class", "continue", "def", "del", "elif", "else", "except", "finally",
    "for", "from", "global", "if", "import", "in", "is", "lambda", "nonlocal",
    "not", "or", "pass", "raise", "return", "try", "while", "with", "yield",
    "Ok", "Err", "Some", "NoneVal", "int", "float", "str", "bool", "list",
    "dict", "type", "id", "len", "sum", "map", "filter",
]);
function safePyId(name) {
    if (name === "_")
        return "_";
    return PY_RESERVED.has(name) ? `_kd_${name}` : name;
}
function escapePyStr(s) {
    return JSON.stringify(s);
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
            // Block/complex lambdas need a local `def` statement
            return expr.body.kind === "BlockExpr" || hasControlFlow(expr.body);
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
class PyEmitter {
    info;
    tempCounter = 0;
    constructor(info) {
        this.info = info;
    }
    freshTemp(prefix = "__t") {
        this.tempCounter += 1;
        return `${prefix}${this.tempCounter}`;
    }
    indent(level) {
        return "    ".repeat(level);
    }
    emitProgram(program) {
        const out = [PY_RUNTIME_PRELUDE.trimEnd(), ""];
        for (const decl of program.decls) {
            if (decl.kind === "TypeAliasDecl") {
                out.push("");
                out.push(this.emitTypeAlias(decl));
            }
            else if (decl.kind === "StructDecl") {
                out.push("");
                out.push(this.emitStruct(decl));
            }
            else if (decl.kind === "EnumDecl") {
                out.push("");
                out.push(this.emitEnum(decl));
            }
        }
        for (const decl of program.decls) {
            if (decl.kind === "TopLetDecl") {
                out.push("");
                const lines = [];
                const val = this.lowerExpr(decl.value, lines, 0);
                for (const l of lines)
                    out.push(l);
                const typeStr = decl.typeAnn !== null ? `: ${this.emitType(decl.typeAnn)}` : "";
                out.push(`${safePyId(decl.name)}${typeStr} = ${val}`);
            }
        }
        for (const decl of program.decls) {
            if (decl.kind === "FnDecl") {
                out.push("");
                out.push("");
                out.push(this.emitFn(decl));
            }
        }
        if (this.info.functions.has("main")) {
            out.push("");
            out.push("");
            out.push('if __name__ == "__main__":');
            out.push(`    ${safePyId("main")}()`);
        }
        return `${out.join("\n").trimEnd()}\n`;
    }
    emitType(te) {
        if (te.kind === "UnitType")
            return "None";
        if (te.kind === "FnType") {
            const ps = te.params.map((p) => this.emitType(p)).join(", ");
            const ret = this.emitType(te.returnType);
            return `Callable[[${ps}], ${ret}]`;
        }
        switch (te.name) {
            case "Int":
                return "int";
            case "Float":
                return "float";
            case "Str":
                return "str";
            case "Bool":
                return "bool";
            case "Unit":
                return "None";
            case "JsonVal":
                return "dict[str, Any]";
            case "List":
                return `list[${this.emitType(te.typeArgs[0] ?? te)}]`;
            case "Map":
                return `dict[${this.emitType(te.typeArgs[0] ?? te)}, ${this.emitType(te.typeArgs[1] ?? te)}]`;
            case "Option":
                return "__KdSome | __KdNone";
            case "Result":
                return "__KdOk | __KdErr";
            case "Entry":
                return "__KdEntry";
            default:
                return safePyId(te.name);
        }
    }
    emitTypeAlias(decl) {
        return `${safePyId(decl.name)} = ${this.emitType(decl.target)}`;
    }
    emitStruct(decl) {
        const lines = [`@dataclass(frozen=True)`, `class ${safePyId(decl.name)}:`];
        if (decl.fields.length === 0) {
            lines.push("    pass");
        }
        else {
            for (const f of decl.fields) {
                lines.push(`    ${safePyId(f.name)}: ${this.emitType(f.typeAnn)}`);
            }
        }
        return lines.join("\n");
    }
    emitEnum(decl) {
        const blocks = [];
        const variantNames = [];
        for (const v of decl.variants) {
            const cname = safePyId(v.name);
            variantNames.push(cname);
            const lines = [`@dataclass(frozen=True)`, `class ${cname}:`];
            for (const f of v.fields) {
                lines.push(`    ${safePyId(f.name)}: ${this.emitType(f.typeAnn)}`);
            }
            lines.push(`    _kd_tag: str = ${escapePyStr(v.name)}`);
            blocks.push(lines.join("\n"));
        }
        blocks.push(`${safePyId(decl.name)} = ${variantNames.join(" | ")}`);
        return blocks.join("\n\n");
    }
    emitFn(decl) {
        const sig = this.info.functions.get(decl.name);
        const params = decl.params
            .map((p) => `${safePyId(p.name)}: ${this.emitType(p.typeAnn)}`)
            .join(", ");
        const retType = decl.returnType !== null ? this.emitType(decl.returnType) : "None";
        const lines = [`def ${safePyId(decl.name)}(${params}) -> ${retType}:`];
        const wantReturn = sig === undefined || sig.returnType.kind !== "Unit";
        const bodyStartCount = lines.length;
        if (decl.body.kind === "BlockExpr") {
            this.emitBlockBody(decl.body, lines, 1, wantReturn ? "__return" : null);
        }
        else {
            const res = this.lowerExpr(decl.body, lines, 1);
            if (wantReturn) {
                lines.push(`${this.indent(1)}return ${res}`);
            }
            else if (res !== "None") {
                lines.push(`${this.indent(1)}${res}`);
            }
        }
        if (lines.length === bodyStartCount) {
            lines.push(`${this.indent(1)}pass`);
        }
        return lines.join("\n");
    }
    emitBlockBody(block, lines, lvl, assignTarget) {
        const startCount = lines.length;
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
                        lines.push(`${this.indent(lvl)}return ${val}`);
                    }
                    else {
                        lines.push(`${this.indent(lvl)}${assignTarget} = ${val}`);
                    }
                }
            }
            else {
                this.emitStmt(stmt, lines, lvl);
            }
        }
        if (lines.length === startCount) {
            lines.push(`${this.indent(lvl)}pass`);
        }
    }
    emitStmt(stmt, lines, lvl) {
        const pad = this.indent(lvl);
        switch (stmt.kind) {
            case "LetStmt":
            case "MutStmt": {
                const val = this.lowerExpr(stmt.value, lines, lvl);
                const typeStr = stmt.typeAnn !== null ? `: ${this.emitType(stmt.typeAnn)}` : "";
                lines.push(`${pad}${safePyId(stmt.name)}${typeStr} = ${val}`);
                return;
            }
            case "AssignStmt": {
                const val = this.lowerExpr(stmt.value, lines, lvl);
                const target = safePyId(stmt.target);
                if (stmt.op === "/=") {
                    lines.push(`${pad}${target} = __kd_fdiv(${target}, ${val})`);
                }
                else {
                    lines.push(`${pad}${target} ${stmt.op} ${val}`);
                }
                return;
            }
            case "ForStmt": {
                const bind = safePyId(stmt.binding);
                if (stmt.iterable.kind === "RangeExpr") {
                    const st = this.lowerExpr(stmt.iterable.start, lines, lvl);
                    const en = this.lowerExpr(stmt.iterable.end, lines, lvl);
                    const endExpr = stmt.iterable.inclusive ? `(${en}) + 1` : en;
                    lines.push(`${pad}for ${bind} in range(${st}, ${endExpr}):`);
                    this.emitBlockBody(stmt.body, lines, lvl + 1, null);
                    return;
                }
                const iter = this.lowerExpr(stmt.iterable, lines, lvl);
                lines.push(`${pad}for ${bind} in ${iter}:`);
                this.emitBlockBody(stmt.body, lines, lvl + 1, null);
                return;
            }
            case "WhileStmt": {
                if (!hasControlFlow(stmt.condition)) {
                    const cond = this.lowerExpr(stmt.condition, lines, lvl);
                    lines.push(`${pad}while ${cond}:`);
                    this.emitBlockBody(stmt.body, lines, lvl + 1, null);
                }
                else {
                    lines.push(`${pad}while True:`);
                    const cond = this.lowerExpr(stmt.condition, lines, lvl + 1);
                    lines.push(`${this.indent(lvl + 1)}if not (${cond}):`);
                    lines.push(`${this.indent(lvl + 2)}break`);
                    this.emitBlockBody(stmt.body, lines, lvl + 1, null);
                }
                return;
            }
            case "RetStmt": {
                if (stmt.value === null) {
                    lines.push(`${pad}return`);
                }
                else {
                    const val = this.lowerExpr(stmt.value, lines, lvl);
                    lines.push(`${pad}return ${val}`);
                }
                return;
            }
            case "BreakStmt":
                lines.push(`${pad}break`);
                return;
            case "ContinueStmt":
                lines.push(`${pad}continue`);
                return;
            case "ExprStmt": {
                const res = this.lowerExpr(stmt.expr, lines, lvl);
                if (!/^__t\d+$/.test(res) && res !== "None") {
                    lines.push(`${pad}${res}`);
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
                return escapePyStr(expr.value);
            case "BoolLit":
                return expr.value ? "True" : "False";
            case "UnitLit":
                return "None";
            case "ErrorExpr":
                return "None";
            case "InterpStrExpr": {
                const chunks = [];
                for (let i = 0; i < expr.parts.length; i += 1) {
                    const p = expr.parts[i] ?? "";
                    if (p.length > 0)
                        chunks.push(escapePyStr(p));
                    const sub = expr.exprs[i];
                    if (sub !== undefined) {
                        const subVal = this.lowerExpr(sub, lines, lvl);
                        const subT = this.info.exprTypes.get(sub);
                        chunks.push(`__kd_fmt(${subVal}, ${subT?.kind === "Float" ? "True" : "False"})`);
                    }
                }
                return chunks.length > 0 ? chunks.join(" + ") : '""';
            }
            case "IdentExpr": {
                if (expr.name === "None")
                    return "NoneVal";
                if (this.info.variantToEnum.has(expr.name)) {
                    return `${safePyId(expr.name)}()`;
                }
                return safePyId(expr.name);
            }
            case "ListLit": {
                const items = expr.elements.map((e) => this.lowerExpr(e, lines, lvl));
                return `[${items.join(", ")}]`;
            }
            case "MapLit": {
                const entries = expr.entries.map((e) => `${this.lowerExpr(e.key, lines, lvl)}: ${this.lowerExpr(e.value, lines, lvl)}`);
                return `{${entries.join(", ")}}`;
            }
            case "LambdaExpr": {
                const params = expr.params.map((p) => safePyId(p.name)).join(", ");
                const fnT = this.info.exprTypes.get(expr);
                const wantRet = fnT?.kind === "Fn" ? fnT.returnType.kind !== "Unit" : true;
                if (expr.body.kind !== "BlockExpr" && !hasControlFlow(expr.body)) {
                    const dummy = [];
                    const bodyExpr = this.lowerExpr(expr.body, dummy, lvl);
                    if (dummy.length === 0) {
                        return `(lambda ${params}: ${bodyExpr})`;
                    }
                }
                const lamName = this.freshTemp("__lam_");
                const typedParams = expr.params
                    .map((p) => p.typeAnn !== null ? `${safePyId(p.name)}: ${this.emitType(p.typeAnn)}` : safePyId(p.name))
                    .join(", ");
                lines.push(`${pad}def ${lamName}(${typedParams}):`);
                const before = lines.length;
                if (expr.body.kind === "BlockExpr") {
                    this.emitBlockBody(expr.body, lines, lvl + 1, wantRet ? "__return" : null);
                }
                else {
                    const res = this.lowerExpr(expr.body, lines, lvl + 1);
                    if (wantRet) {
                        lines.push(`${this.indent(lvl + 1)}return ${res}`);
                    }
                    else if (res !== "None") {
                        lines.push(`${this.indent(lvl + 1)}${res}`);
                    }
                }
                if (lines.length === before) {
                    lines.push(`${this.indent(lvl + 1)}pass`);
                }
                return lamName;
            }
            case "BlockExpr": {
                const bt = this.info.exprTypes.get(expr);
                if (bt?.kind === "Unit" || bt?.kind === "Never") {
                    this.emitBlockBody(expr, lines, lvl, null);
                    return "None";
                }
                const tmp = this.freshTemp();
                lines.push(`${pad}${tmp} = None`);
                this.emitBlockBody(expr, lines, lvl, tmp);
                return tmp;
            }
            case "IfExpr": {
                const it = this.info.exprTypes.get(expr);
                const isVoid = it?.kind === "Unit" || it?.kind === "Never";
                const tmp = isVoid ? null : this.freshTemp();
                if (tmp !== null)
                    lines.push(`${pad}${tmp} = None`);
                this.emitIfStmt(expr, lines, lvl, tmp);
                return tmp ?? "None";
            }
            case "MatchExpr": {
                const mt = this.info.exprTypes.get(expr);
                const isVoid = mt?.kind === "Unit" || mt?.kind === "Never";
                const tmp = isVoid ? null : this.freshTemp();
                if (tmp !== null)
                    lines.push(`${pad}${tmp} = None`);
                this.emitMatchStmt(expr, lines, lvl, tmp);
                return tmp ?? "None";
            }
            case "TryExpr": {
                const innerVal = this.lowerExpr(expr.expr, lines, lvl);
                const innerT = this.info.exprTypes.get(expr.expr);
                const resVar = this.freshTemp("__try");
                lines.push(`${pad}${resVar} = ${innerVal}`);
                if (innerT?.kind === "Option") {
                    lines.push(`${pad}if ${resVar}._kd_tag == "None":`);
                    lines.push(`${this.indent(lvl + 1)}return NoneVal`);
                }
                else {
                    lines.push(`${pad}if ${resVar}._kd_tag == "Err":`);
                    lines.push(`${this.indent(lvl + 1)}return ${resVar}`);
                }
                return `${resVar}.value`;
            }
            case "UnaryExpr": {
                const operand = this.lowerExpr(expr.operand, lines, lvl);
                return expr.op === "not" ? `(not (${operand}))` : `(-(${operand}))`;
            }
            case "BinaryExpr": {
                const left = this.lowerExpr(expr.left, lines, lvl);
                const right = this.lowerExpr(expr.right, lines, lvl);
                switch (expr.op) {
                    case "and":
                        return `(${left} and ${right})`;
                    case "or":
                        return `(${left} or ${right})`;
                    case "div":
                        return `__kd_idiv(${left}, ${right})`;
                    case "%":
                        return `__kd_imod(${left}, ${right})`;
                    case "/":
                        return `__kd_fdiv(${left}, ${right})`;
                    default:
                        return `(${left} ${expr.op} ${right})`;
                }
            }
            case "RangeExpr":
                return "None";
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
                return `${obj}.${safePyId(expr.member)}`;
            }
            case "WithExpr": {
                const target = this.lowerExpr(expr.target, lines, lvl);
                const updates = expr.updates
                    .map((u) => `${safePyId(u.name)}=${this.lowerExpr(u.value, lines, lvl)}`)
                    .join(", ");
                return `__kd_dc_replace(${target}, ${updates})`;
            }
        }
    }
    emitIfStmt(expr, lines, lvl, targetVar) {
        const pad = this.indent(lvl);
        const cond = this.lowerExpr(expr.condition, lines, lvl);
        lines.push(`${pad}if ${cond}:`);
        this.emitBlockBody(expr.thenBranch, lines, lvl + 1, targetVar);
        if (expr.elseBranch === null)
            return;
        if (expr.elseBranch.kind === "BlockExpr") {
            lines.push(`${pad}else:`);
            this.emitBlockBody(expr.elseBranch, lines, lvl + 1, targetVar);
            return;
        }
        if (!hasControlFlow(expr.elseBranch.condition)) {
            const elseCond = this.lowerExpr(expr.elseBranch.condition, [], lvl);
            lines.push(`${pad}elif ${elseCond}:`);
            this.emitBlockBody(expr.elseBranch.thenBranch, lines, lvl + 1, targetVar);
            if (expr.elseBranch.elseBranch !== null) {
                this.emitElseChain(expr.elseBranch.elseBranch, lines, lvl, targetVar);
            }
        }
        else {
            lines.push(`${pad}else:`);
            this.emitIfStmt(expr.elseBranch, lines, lvl + 1, targetVar);
        }
    }
    emitElseChain(branch, lines, lvl, targetVar) {
        const pad = this.indent(lvl);
        if (branch.kind === "BlockExpr") {
            lines.push(`${pad}else:`);
            this.emitBlockBody(branch, lines, lvl + 1, targetVar);
        }
        else {
            lines.push(`${pad}else:`);
            this.emitIfStmt(branch, lines, lvl + 1, targetVar);
        }
    }
    emitMatchStmt(expr, lines, lvl, targetVar) {
        const pad = this.indent(lvl);
        const scr = this.lowerExpr(expr.scrutinee, lines, lvl);
        const scrVar = this.freshTemp("__m");
        lines.push(`${pad}${scrVar} = ${scr}`);
        const scrType = this.info.exprTypes.get(expr.scrutinee);
        for (let i = 0; i < expr.arms.length; i += 1) {
            const arm = expr.arms[i];
            if (arm === undefined)
                continue;
            const conds = [];
            const binds = [];
            this.emitPatternCheck(scrVar, scrType, arm.pattern, conds, binds);
            const condStr = conds.length > 0 ? conds.join(" and ") : "True";
            const kw = i === 0 ? "if" : "elif";
            if (arm.guard === null) {
                lines.push(`${pad}${kw} ${condStr}:`);
                for (const b of binds)
                    lines.push(`${this.indent(lvl + 1)}${b}`);
                this.emitArmBody(arm.body, lines, lvl + 1, targetVar);
            }
            else if (binds.length === 0 && !hasControlFlow(arm.guard)) {
                const gExpr = this.lowerExpr(arm.guard, [], lvl + 1);
                lines.push(`${pad}${kw} (${condStr}) and (${gExpr}):`);
                this.emitArmBody(arm.body, lines, lvl + 1, targetVar);
            }
            else {
                const okFlag = this.freshTemp("__g");
                lines.push(`${pad}${kw} ${condStr}:`);
                for (const b of binds)
                    lines.push(`${this.indent(lvl + 1)}${b}`);
                const gExpr = this.lowerExpr(arm.guard, lines, lvl + 1);
                lines.push(`${this.indent(lvl + 1)}${okFlag} = bool(${gExpr})`);
                lines.push(`${this.indent(lvl + 1)}if ${okFlag}:`);
                this.emitArmBody(arm.body, lines, lvl + 2, targetVar);
                if (i + 1 < expr.arms.length) {
                    lines.push(`${pad}if not (${condStr}) or not ${okFlag}:`);
                    const rest = { ...expr, arms: expr.arms.slice(i + 1) };
                    this.emitMatchRest(scrVar, scrType, rest, lines, lvl + 1, targetVar);
                    return;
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
            lines.push(`${this.indent(lvl)}${targetVar} = ${val}`);
        }
        else if (bt?.kind === "Never") {
            // RetStmt or Break/Continue was already emitted
            if (!/^__t\d+$/.test(val) && val !== "None") {
                lines.push(`${this.indent(lvl)}${val}`);
            }
        }
        else {
            lines.push(`${this.indent(lvl)}pass`);
        }
    }
    emitPatternCheck(target, _targetType, pat, conds, binds) {
        switch (pat.kind) {
            case "WildcardPattern":
                return;
            case "IdentPattern":
                binds.push(`${safePyId(pat.name)} = ${target}`);
                return;
            case "LiteralPattern": {
                const lit = pat.litKind === "Str"
                    ? escapePyStr(String(pat.value))
                    : pat.litKind === "Bool"
                        ? pat.value
                            ? "True"
                            : "False"
                        : String(pat.value);
                conds.push(`${target} == ${lit}`);
                return;
            }
            case "ConstructorPattern": {
                if (pat.name === "Some" || pat.name === "None") {
                    conds.push(`${target}._kd_tag == ${escapePyStr(pat.name)}`);
                    if (pat.name === "Some" && pat.args[0] !== undefined) {
                        this.emitPatternCheck(`${target}.value`, undefined, pat.args[0].pattern, conds, binds);
                    }
                    return;
                }
                if (pat.name === "Ok" || pat.name === "Err") {
                    conds.push(`${target}._kd_tag == ${escapePyStr(pat.name)}`);
                    const field = pat.name === "Ok" ? "value" : "error";
                    if (pat.args[0] !== undefined) {
                        this.emitPatternCheck(`${target}.${field}`, undefined, pat.args[0].pattern, conds, binds);
                    }
                    return;
                }
                const enumName = this.info.variantToEnum.get(pat.name);
                if (enumName !== undefined) {
                    conds.push(`${target}._kd_tag == ${escapePyStr(pat.name)}`);
                    const vDef = this.info.enums.get(enumName)?.variantMap.get(pat.name);
                    if (vDef !== undefined) {
                        for (let i = 0; i < pat.args.length; i += 1) {
                            const arg = pat.args[i];
                            if (arg === undefined)
                                continue;
                            const fname = arg.name ?? vDef.fields[i]?.name;
                            if (fname !== undefined) {
                                this.emitPatternCheck(`${target}.${safePyId(fname)}`, undefined, arg.pattern, conds, binds);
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
                            this.emitPatternCheck(`${target}.${safePyId(fname)}`, undefined, arg.pattern, conds, binds);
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
                return `__kd_${ns}_${m}(${argExprs.join(", ")})`;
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
            return `${recvStr}.${safePyId(m)}(${argExprs.join(", ")})`;
        }
        const argExprs = args.map((a) => this.lowerExpr(a.value, lines, lvl));
        if (callee.kind === "IdentExpr") {
            const name = callee.name;
            if (name === "Some" || name === "Ok" || name === "Err") {
                return `${name}(${argExprs.join(", ")})`;
            }
            if (name === "Int") {
                return `int(${argExprs[0] ?? "0"})`;
            }
            if (name === "Float") {
                return `float(${argExprs[0] ?? "0"})`;
            }
            if (name === "Str") {
                const a0 = args[0]?.value;
                const t0 = a0 !== undefined ? this.info.exprTypes.get(a0) : undefined;
                return `__kd_fmt(${argExprs[0] ?? '""'}, ${t0?.kind === "Float" ? "True" : "False"})`;
            }
            const sDef = this.info.structs.get(name);
            if (sDef !== undefined) {
                const pairs = args.map((a, idx) => {
                    const fname = a.name ?? sDef.fields[idx]?.name ?? `f${idx}`;
                    return `${safePyId(fname)}=${argExprs[idx] ?? "None"}`;
                });
                return `${safePyId(name)}(${pairs.join(", ")})`;
            }
            const enumName = this.info.variantToEnum.get(name);
            if (enumName !== undefined) {
                const vDef = this.info.enums.get(enumName)?.variantMap.get(name);
                const pairs = args.map((a, idx) => {
                    const fname = a.name ?? vDef?.fields[idx]?.name ?? `f${idx}`;
                    return `${safePyId(fname)}=${argExprs[idx] ?? "None"}`;
                });
                return `${safePyId(name)}(${pairs.join(", ")})`;
            }
            return `${safePyId(name)}(${argExprs.join(", ")})`;
        }
        const calleeStr = this.lowerExpr(callee, lines, lvl);
        return `(${calleeStr})(${argExprs.join(", ")})`;
    }
}
export function emitPy(program, info) {
    return new PyEmitter(info).emitProgram(program);
}
//# sourceMappingURL=emitter.js.map