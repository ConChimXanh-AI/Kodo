import { parse } from "../parser/parser.js";
function escapeStrContent(raw) {
    let out = "";
    for (const ch of raw) {
        switch (ch) {
            case '"':
                out += '\\"';
                break;
            case "\\":
                out += "\\\\";
                break;
            case "\n":
                out += "\\n";
                break;
            case "\r":
                out += "\\r";
                break;
            case "\t":
                out += "\\t";
                break;
            case "{":
                out += "\\{";
                break;
            case "}":
                out += "\\}";
                break;
            default:
                out += ch;
                break;
        }
    }
    return out;
}
function fmtFloat(v) {
    if (Object.is(v, -0))
        return "0.0";
    return Number.isInteger(v) ? v.toFixed(1) : String(v);
}
function binPrec(op) {
    switch (op) {
        case "or":
            return 2;
        case "and":
            return 3;
        case "==":
        case "!=":
            return 4;
        case "<":
        case "<=":
        case ">":
        case ">=":
            return 5;
        case "+":
        case "-":
            return 7;
        case "*":
        case "/":
        case "div":
        case "%":
            return 8;
        default:
            return 1;
    }
}
function exprPrec(e) {
    switch (e.kind) {
        case "PipeExpr":
            return 1;
        case "BinaryExpr":
            return binPrec(e.op);
        case "RangeExpr":
            return 6;
        case "UnaryExpr":
            return 9;
        case "CallExpr":
        case "MemberExpr":
        case "TryExpr":
        case "WithExpr":
            return 10;
        default:
            return 11;
    }
}
function isSimpleInlineExpr(e) {
    switch (e.kind) {
        case "IntLit":
        case "FloatLit":
        case "StrLit":
        case "BoolLit":
        case "UnitLit":
        case "IdentExpr":
        case "ErrorExpr":
            return true;
        case "InterpStrExpr":
            return e.exprs.every(isSimpleInlineExpr);
        case "UnaryExpr":
            return isSimpleInlineExpr(e.operand);
        case "BinaryExpr":
            return isSimpleInlineExpr(e.left) && isSimpleInlineExpr(e.right);
        case "MemberExpr":
            return isSimpleInlineExpr(e.object);
        case "TryExpr":
            return isSimpleInlineExpr(e.expr);
        case "CallExpr":
            return isSimpleInlineExpr(e.callee) && e.args.every((a) => isSimpleInlineExpr(a.value));
        case "WithExpr":
            return isSimpleInlineExpr(e.target) && e.updates.every((u) => isSimpleInlineExpr(u.value));
        default:
            return false;
    }
}
class Formatter {
    indent(lvl) {
        return "  ".repeat(lvl);
    }
    formatProgram(program) {
        const sections = [];
        if (program.imports.length > 0) {
            sections.push(program.imports.map((imp) => this.fmtImport(imp)).join("\n"));
        }
        for (const decl of program.decls) {
            sections.push(this.fmtTopDecl(decl));
        }
        if (sections.length === 0) {
            return "\n";
        }
        return `${sections.join("\n\n")}\n`;
    }
    fmtImport(imp) {
        const p = `"${escapeStrContent(imp.path)}"`;
        if (imp.spec.kind === "Alias") {
            return `import ${p} as ${imp.spec.alias}`;
        }
        return `import ${p} { ${imp.spec.names.join(", ")} }`;
    }
    fmtTopDecl(decl) {
        const pub = decl.isPub ? "pub " : "";
        switch (decl.kind) {
            case "TypeAliasDecl":
                return `${pub}type ${decl.name} = ${this.fmtType(decl.target)}`;
            case "StructDecl":
                return `${pub}${this.fmtStruct(decl)}`;
            case "EnumDecl":
                return `${pub}${this.fmtEnum(decl)}`;
            case "TopLetDecl": {
                const ann = decl.typeAnn !== null ? `: ${this.fmtType(decl.typeAnn)}` : "";
                return `${pub}let ${decl.name}${ann} = ${this.fmtExpr(decl.value, 0)}`;
            }
            case "FnDecl":
                return `${pub}${this.fmtFn(decl)}`;
        }
    }
    fmtStruct(decl) {
        if (decl.fields.length === 0)
            return `struct ${decl.name} {}`;
        const fields = decl.fields.map((f) => `${this.indent(1)}${this.fmtField(f)}`).join("\n");
        return `struct ${decl.name} {\n${fields}\n}`;
    }
    fmtEnum(decl) {
        if (decl.variants.length === 0)
            return `enum ${decl.name} {}`;
        const variants = decl.variants
            .map((v) => {
            if (v.fields.length === 0)
                return `${this.indent(1)}${v.name}`;
            const fs = v.fields.map((f) => this.fmtField(f)).join(", ");
            return `${this.indent(1)}${v.name}(${fs})`;
        })
            .join("\n");
        return `enum ${decl.name} {\n${variants}\n}`;
    }
    fmtField(f) {
        return `${f.name}: ${this.fmtType(f.typeAnn)}`;
    }
    fmtFn(decl) {
        const params = decl.params.map((p) => `${p.name}: ${this.fmtType(p.typeAnn)}`).join(", ");
        const ret = decl.returnType !== null ? ` -> ${this.fmtType(decl.returnType)}` : "";
        const io = decl.isIo ? " !io" : "";
        if (decl.body.kind === "BlockExpr") {
            return `fn ${decl.name}(${params})${ret}${io} ${this.fmtBlock(decl.body, 0)}`;
        }
        return `fn ${decl.name}(${params})${ret}${io} = ${this.fmtExpr(decl.body, 0)}`;
    }
    fmtType(te) {
        if (te.kind === "UnitType")
            return "()";
        if (te.kind === "FnType") {
            const ps = te.params.map((p) => this.fmtType(p)).join(", ");
            const io = te.isIo ? " !io" : "";
            return `fn(${ps}) -> ${this.fmtType(te.returnType)}${io}`;
        }
        if (te.typeArgs.length === 0)
            return te.name;
        return `${te.name}[${te.typeArgs.map((a) => this.fmtType(a)).join(", ")}]`;
    }
    fmtBlock(block, lvl) {
        if (block.stmts.length === 0)
            return "{}";
        if (block.stmts.length === 1 &&
            block.stmts[0] !== undefined &&
            (block.stmts[0].kind === "BreakStmt" ||
                block.stmts[0].kind === "ContinueStmt" ||
                (block.stmts[0].kind === "RetStmt" && block.stmts[0].value === null))) {
            return `{ ${this.fmtStmt(block.stmts[0], lvl + 1)} }`;
        }
        const body = block.stmts
            .map((s) => `${this.indent(lvl + 1)}${this.fmtStmt(s, lvl + 1)}`)
            .join("\n");
        return `{\n${body}\n${this.indent(lvl)}}`;
    }
    fmtStmt(stmt, lvl) {
        switch (stmt.kind) {
            case "LetStmt": {
                const ann = stmt.typeAnn !== null ? `: ${this.fmtType(stmt.typeAnn)}` : "";
                return `let ${stmt.name}${ann} = ${this.fmtExpr(stmt.value, lvl)}`;
            }
            case "MutStmt": {
                const ann = stmt.typeAnn !== null ? `: ${this.fmtType(stmt.typeAnn)}` : "";
                return `mut ${stmt.name}${ann} = ${this.fmtExpr(stmt.value, lvl)}`;
            }
            case "AssignStmt":
                return `${stmt.target} ${stmt.op} ${this.fmtExpr(stmt.value, lvl)}`;
            case "ForStmt":
                return `for ${stmt.binding} in ${this.fmtExpr(stmt.iterable, lvl)} ${this.fmtBlock(stmt.body, lvl)}`;
            case "WhileStmt":
                return `while ${this.fmtExpr(stmt.condition, lvl)} ${this.fmtBlock(stmt.body, lvl)}`;
            case "RetStmt":
                return stmt.value === null ? "ret" : `ret ${this.fmtExpr(stmt.value, lvl)}`;
            case "BreakStmt":
                return "break";
            case "ContinueStmt":
                return "continue";
            case "ExprStmt":
                return this.fmtExpr(stmt.expr, lvl);
        }
    }
    wrap(child, minPrec, lvl) {
        const s = this.fmtExpr(child, lvl);
        return exprPrec(child) < minPrec ? `(${s})` : s;
    }
    fmtExpr(expr, lvl) {
        switch (expr.kind) {
            case "IntLit":
                return String(expr.value);
            case "FloatLit":
                return fmtFloat(expr.value);
            case "StrLit":
                return `"${escapeStrContent(expr.value)}"`;
            case "InterpStrExpr": {
                let out = '"';
                for (let i = 0; i < expr.parts.length; i += 1) {
                    out += escapeStrContent(expr.parts[i] ?? "");
                    const sub = expr.exprs[i];
                    if (sub !== undefined) {
                        out += `{${this.fmtExpr(sub, lvl)}}`;
                    }
                }
                return `${out}"`;
            }
            case "BoolLit":
                return expr.value ? "true" : "false";
            case "UnitLit":
                return "()";
            case "IdentExpr":
                return expr.name;
            case "ErrorExpr":
                return "()";
            case "ListLit": {
                if (expr.elements.length === 0)
                    return "[]";
                if (expr.elements.every(isSimpleInlineExpr)) {
                    const inline = `[${expr.elements.map((e) => this.fmtExpr(e, lvl)).join(", ")}]`;
                    if (inline.length <= 72)
                        return inline;
                }
                const items = expr.elements
                    .map((e) => `${this.indent(lvl + 1)}${this.fmtExpr(e, lvl + 1)},`)
                    .join("\n");
                return `[\n${items}\n${this.indent(lvl)}]`;
            }
            case "MapLit": {
                if (expr.entries.length === 0)
                    return "#{}";
                const inlineEntries = expr.entries.map((e) => `${this.fmtExpr(e.key, lvl)}: ${this.fmtExpr(e.value, lvl)}`);
                const inline = `#{${inlineEntries.join(", ")}}`;
                if (inline.length <= 64 &&
                    expr.entries.every((e) => isSimpleInlineExpr(e.key) && isSimpleInlineExpr(e.value))) {
                    return inline;
                }
                const lines = expr.entries
                    .map((e) => `${this.indent(lvl + 1)}${this.fmtExpr(e.key, lvl + 1)}: ${this.fmtExpr(e.value, lvl + 1)},`)
                    .join("\n");
                return `#{\n${lines}\n${this.indent(lvl)}}`;
            }
            case "LambdaExpr": {
                const params = expr.params
                    .map((p) => (p.typeAnn !== null ? `${p.name}: ${this.fmtType(p.typeAnn)}` : p.name))
                    .join(", ");
                const ret = expr.returnType !== null ? ` -> ${this.fmtType(expr.returnType)}` : "";
                const io = expr.isIo ? " !io" : "";
                const body = expr.body.kind === "BlockExpr"
                    ? this.fmtBlock(expr.body, lvl)
                    : this.fmtExpr(expr.body, lvl);
                return `fn(${params})${ret}${io} => ${body}`;
            }
            case "BlockExpr":
                return this.fmtBlock(expr, lvl);
            case "IfExpr":
                return this.fmtIf(expr, lvl);
            case "MatchExpr":
                return this.fmtMatch(expr, lvl);
            case "UnaryExpr": {
                const inner = this.wrap(expr.operand, 9, lvl);
                return expr.op === "not" ? `not ${inner}` : `-${inner}`;
            }
            case "BinaryExpr": {
                const p = binPrec(expr.op);
                const left = this.wrap(expr.left, p, lvl);
                const right = this.wrap(expr.right, p + 1, lvl);
                return `${left} ${expr.op} ${right}`;
            }
            case "RangeExpr": {
                const op = expr.inclusive ? "..=" : "..";
                return `${this.wrap(expr.start, 7, lvl)}${op}${this.wrap(expr.end, 7, lvl)}`;
            }
            case "PipeExpr": {
                const stages = [];
                let cur = expr;
                while (cur.kind === "PipeExpr") {
                    stages.unshift(cur.right);
                    cur = cur.left;
                }
                stages.unshift(cur);
                const rendered = stages.map((s) => this.fmtExpr(s, lvl));
                const oneLine = rendered.join(" |> ");
                if (rendered.length <= 2 && oneLine.length <= 72 && !oneLine.includes("\n")) {
                    return oneLine;
                }
                const head = this.fmtExpr(stages[0], lvl);
                const tail = stages
                    .slice(1)
                    .map((s) => `${this.indent(lvl + 1)}|> ${this.fmtExpr(s, lvl + 1)}`)
                    .join("\n");
                return `${head}\n${tail}`;
            }
            case "CallExpr": {
                const callee = this.wrap(expr.callee, 10, lvl);
                const args = expr.args.map((a) => this.fmtArg(a, lvl)).join(", ");
                return `${callee}(${args})`;
            }
            case "MemberExpr":
                return `${this.wrap(expr.object, 10, lvl)}.${expr.member}`;
            case "TryExpr":
                return `${this.wrap(expr.expr, 10, lvl)}?`;
            case "WithExpr": {
                const target = this.wrap(expr.target, 10, lvl);
                const updates = expr.updates
                    .map((u) => `${u.name}: ${this.fmtExpr(u.value, lvl)}`)
                    .join(", ");
                return `${target} with (${updates})`;
            }
        }
    }
    fmtArg(arg, lvl) {
        return arg.name !== null
            ? `${arg.name}: ${this.fmtExpr(arg.value, lvl)}`
            : this.fmtExpr(arg.value, lvl);
    }
    fmtIf(expr, lvl) {
        const cond = this.fmtExpr(expr.condition, lvl);
        const thenStr = this.fmtBlock(expr.thenBranch, lvl);
        if (expr.elseBranch === null) {
            return `if ${cond} ${thenStr}`;
        }
        if (expr.elseBranch.kind === "IfExpr") {
            return `if ${cond} ${thenStr} else ${this.fmtIf(expr.elseBranch, lvl)}`;
        }
        return `if ${cond} ${thenStr} else ${this.fmtBlock(expr.elseBranch, lvl)}`;
    }
    fmtMatch(expr, lvl) {
        const scr = this.fmtExpr(expr.scrutinee, lvl);
        if (expr.arms.length === 0)
            return `match ${scr} {}`;
        const arms = expr.arms
            .map((arm) => {
            const pat = this.fmtPattern(arm.pattern);
            const guard = arm.guard !== null ? ` if ${this.fmtExpr(arm.guard, lvl + 1)}` : "";
            const body = arm.body.kind === "BlockExpr"
                ? this.fmtBlock(arm.body, lvl + 1)
                : this.fmtExpr(arm.body, lvl + 1);
            return `${this.indent(lvl + 1)}${pat}${guard} => ${body},`;
        })
            .join("\n");
        return `match ${scr} {\n${arms}\n${this.indent(lvl)}}`;
    }
    fmtPattern(pat) {
        switch (pat.kind) {
            case "WildcardPattern":
                return "_";
            case "IdentPattern":
                return pat.name;
            case "LiteralPattern":
                if (pat.litKind === "Str")
                    return `"${escapeStrContent(String(pat.value))}"`;
                if (pat.litKind === "Float")
                    return fmtFloat(Number(pat.value));
                return String(pat.value);
            case "ConstructorPattern": {
                if (pat.args.length === 0)
                    return pat.name;
                const args = pat.args
                    .map((a) => a.name !== null ? `${a.name}: ${this.fmtPattern(a.pattern)}` : this.fmtPattern(a.pattern))
                    .join(", ");
                return `${pat.name}(${args})`;
            }
        }
    }
}
export function formatSource(source, file = "<input>") {
    const { program, diagnostics } = parse(source, file);
    if (diagnostics.length > 0) {
        return { formatted: source, diagnostics };
    }
    const formatted = new Formatter().formatProgram(program);
    return { formatted, diagnostics: [] };
}
//# sourceMappingURL=fmt.js.map