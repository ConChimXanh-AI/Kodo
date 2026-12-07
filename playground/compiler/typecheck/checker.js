import { createDiagnostic, } from "../diagnostics/diagnostic.js";
import { parse } from "../parser/parser.js";
import { checkCallWithCallee } from "./call_checker.js";
import { checkMatchExhaustive } from "./exhaustiveness.js";
import { Scope } from "./scope.js";
import { STDLIB_NAMESPACES } from "./stdlib_types.js";
import { findClosestName, isConcrete, isMapKeyType, T_BOOL, T_FLOAT, T_INT, T_JSON, T_NEVER, T_RANGE, T_STR, T_UNIT, T_UNKNOWN, tEntry, tEnum, tFn, tList, tMap, tOption, tResult, tStruct, typesEqual, typeToString, unifyTypes, } from "./types.js";
class Checker {
    diagnostics;
    exprTypes = new Map();
    structs = new Map();
    enums = new Map();
    declaredStructs = new Set();
    declaredEnums = new Set();
    variantToEnum = new Map();
    functions = new Map();
    ioFunctions = new Set();
    typeAliases = new Map();
    resolvedAliases = new Map();
    topLets = new Map();
    fnStack = [];
    loopDepth = 0;
    constructor(initialDiagnostics) {
        this.diagnostics = [...initialDiagnostics];
    }
    addError(code, span, message, hint, expected = null, found = null) {
        this.diagnostics.push(createDiagnostic({ code, severity: "error", span, message, hint, expected, found }));
    }
    currentFn() {
        return this.fnStack[this.fnStack.length - 1] ?? null;
    }
    currentFnDepth() {
        return this.currentFn()?.fnDepth ?? 0;
    }
    setType(expr, t) {
        this.exprTypes.set(expr, t);
        return t;
    }
    allTopLevelCandidates() {
        return [
            ...this.functions.keys(),
            ...this.structs.keys(),
            ...this.enums.keys(),
            ...this.variantToEnum.keys(),
            ...this.topLets.keys(),
            ...STDLIB_NAMESPACES,
            "Some",
            "None",
            "Ok",
            "Err",
        ];
    }
    checkProgram(program) {
        this.collectDeclarations(program);
        this.checkBodies(program);
        return {
            program,
            diagnostics: this.diagnostics,
            info: {
                exprTypes: this.exprTypes,
                structs: this.structs,
                enums: this.enums,
                variantToEnum: this.variantToEnum,
                functions: this.functions,
                ioFunctions: this.ioFunctions,
            },
        };
    }
    collectDeclarations(program) {
        for (const decl of program.decls) {
            if (decl.kind === "TypeAliasDecl") {
                if (this.typeAliases.has(decl.name)) {
                    this.addError("E3010", decl.span, `Duplicate type alias '${decl.name}'`, "Rename one of the type aliases.");
                }
                else {
                    this.typeAliases.set(decl.name, decl.target);
                }
            }
        }
        for (const decl of program.decls) {
            if (decl.kind === "StructDecl") {
                if (!this.declaredStructs.has(decl.name) && !this.declaredEnums.has(decl.name)) {
                    this.declaredStructs.add(decl.name);
                }
            }
            else if (decl.kind === "EnumDecl") {
                if (!this.declaredStructs.has(decl.name) && !this.declaredEnums.has(decl.name)) {
                    this.declaredEnums.add(decl.name);
                }
            }
        }
        for (const decl of program.decls) {
            if (decl.kind === "StructDecl") {
                this.registerStruct(decl);
            }
            else if (decl.kind === "EnumDecl") {
                this.registerEnum(decl);
            }
        }
        for (const decl of program.decls) {
            if (decl.kind === "FnDecl") {
                this.registerFn(decl);
            }
        }
    }
    registerStruct(decl) {
        if (this.structs.has(decl.name) || this.enums.has(decl.name)) {
            this.addError("E3010", decl.span, `Duplicate type '${decl.name}'`, "Choose a unique type name.");
            return;
        }
        const fields = [];
        const fieldMap = new Map();
        for (const f of decl.fields) {
            if (fieldMap.has(f.name)) {
                this.addError("E3010", f.span, `Duplicate field '${f.name}' in struct ${decl.name}`, "Remove or rename the duplicate field.");
                continue;
            }
            const ft = this.resolveTypeExpr(f.typeAnn);
            fields.push({ name: f.name, type: ft });
            fieldMap.set(f.name, ft);
        }
        this.structs.set(decl.name, { name: decl.name, fields, fieldMap });
    }
    registerEnum(decl) {
        if (this.structs.has(decl.name) || this.enums.has(decl.name)) {
            this.addError("E3010", decl.span, `Duplicate type '${decl.name}'`, "Choose a unique type name.");
            return;
        }
        const variants = [];
        const variantMap = new Map();
        for (const v of decl.variants) {
            if (variantMap.has(v.name)) {
                this.addError("E3010", v.span, `Duplicate variant '${v.name}' in enum ${decl.name}`, "Rename one of the variants.");
                continue;
            }
            const fields = [];
            const fieldMap = new Map();
            for (const f of v.fields) {
                const ft = this.resolveTypeExpr(f.typeAnn);
                fields.push({ name: f.name, type: ft });
                fieldMap.set(f.name, ft);
            }
            const vInfo = { name: v.name, fields, fieldMap };
            variants.push(vInfo);
            variantMap.set(v.name, vInfo);
            this.variantToEnum.set(v.name, decl.name);
        }
        this.enums.set(decl.name, { name: decl.name, variants, variantMap });
    }
    registerFn(decl) {
        if (this.functions.has(decl.name)) {
            this.addError("E3010", decl.span, `Duplicate function '${decl.name}'`, "Use unique function names.");
            return;
        }
        const params = decl.params.map((p) => ({
            name: p.name,
            type: this.resolveTypeExpr(p.typeAnn),
        }));
        const returnType = decl.returnType !== null ? this.resolveTypeExpr(decl.returnType) : T_UNIT;
        this.functions.set(decl.name, {
            name: decl.name,
            params,
            returnType,
            isIo: decl.isIo,
        });
        if (decl.isIo) {
            this.ioFunctions.add(decl.name);
        }
    }
    resolveTypeExpr(te, visiting = new Set()) {
        if (te.kind === "UnitType")
            return T_UNIT;
        if (te.kind === "FnType") {
            return tFn(te.params.map((p) => this.resolveTypeExpr(p, visiting)), this.resolveTypeExpr(te.returnType, visiting), te.isIo);
        }
        const name = te.name;
        if (name === "<error>")
            return T_UNKNOWN;
        const aliasExpr = this.typeAliases.get(name);
        if (aliasExpr !== undefined) {
            const cached = this.resolvedAliases.get(name);
            if (cached !== undefined)
                return cached;
            if (visiting.has(name)) {
                this.addError("E3010", te.span, `Circular type alias '${name}'`, "Break the cycle in `type` alias definitions.");
                return T_UNKNOWN;
            }
            visiting.add(name);
            const target = this.resolveTypeExpr(aliasExpr, visiting);
            visiting.delete(name);
            this.resolvedAliases.set(name, target);
            return target;
        }
        switch (name) {
            case "Int":
                return this.checkArity(te, 0) ? T_INT : T_INT;
            case "Float":
                return this.checkArity(te, 0) ? T_FLOAT : T_FLOAT;
            case "Str":
                return this.checkArity(te, 0) ? T_STR : T_STR;
            case "Bool":
                return this.checkArity(te, 0) ? T_BOOL : T_BOOL;
            case "Unit":
                return this.checkArity(te, 0) ? T_UNIT : T_UNIT;
            case "JsonVal":
                return this.checkArity(te, 0) ? T_JSON : T_JSON;
            case "List": {
                this.checkArity(te, 1);
                const a0 = te.typeArgs[0];
                return tList(a0 !== undefined ? this.resolveTypeExpr(a0, visiting) : T_UNKNOWN);
            }
            case "Map": {
                this.checkArity(te, 2);
                const k = te.typeArgs[0] !== undefined ? this.resolveTypeExpr(te.typeArgs[0], visiting) : T_UNKNOWN;
                const v = te.typeArgs[1] !== undefined ? this.resolveTypeExpr(te.typeArgs[1], visiting) : T_UNKNOWN;
                if (!isMapKeyType(k)) {
                    this.addError("E3010", te.span, `Invalid Map key type '${typeToString(k)}'`, "Map keys in Kodo v0.1 must be `Str`, `Int`, or `Bool`.");
                }
                return tMap(k, v);
            }
            case "Option": {
                this.checkArity(te, 1);
                const a0 = te.typeArgs[0];
                return tOption(a0 !== undefined ? this.resolveTypeExpr(a0, visiting) : T_UNKNOWN);
            }
            case "Result": {
                this.checkArity(te, 2);
                const ok = te.typeArgs[0] !== undefined ? this.resolveTypeExpr(te.typeArgs[0], visiting) : T_UNKNOWN;
                const err = te.typeArgs[1] !== undefined ? this.resolveTypeExpr(te.typeArgs[1], visiting) : T_UNKNOWN;
                return tResult(ok, err);
            }
            case "Entry": {
                this.checkArity(te, 2);
                const k = te.typeArgs[0] !== undefined ? this.resolveTypeExpr(te.typeArgs[0], visiting) : T_UNKNOWN;
                const v = te.typeArgs[1] !== undefined ? this.resolveTypeExpr(te.typeArgs[1], visiting) : T_UNKNOWN;
                return tEntry(k, v);
            }
            default: {
                if (this.structs.has(name) || this.declaredStructs.has(name)) {
                    this.checkArity(te, 0);
                    return tStruct(name);
                }
                if (this.enums.has(name) || this.declaredEnums.has(name)) {
                    this.checkArity(te, 0);
                    return tEnum(name);
                }
                const closest = findClosestName(name, [
                    "Int",
                    "Float",
                    "Str",
                    "Bool",
                    "Unit",
                    "List",
                    "Map",
                    "Option",
                    "Result",
                    ...this.structs.keys(),
                    ...this.enums.keys(),
                    ...this.typeAliases.keys(),
                ]);
                const hint = closest !== null ? `Did you mean \`${closest}\`?` : "Declare this struct, enum, or type alias before using it.";
                this.addError("E3001", te.span, `Unknown type '${name}'`, hint, "defined type", name);
                return T_UNKNOWN;
            }
        }
    }
    checkArity(te, expectedCount) {
        if (te.typeArgs.length !== expectedCount) {
            this.addError("E3010", te.span, `Type '${te.name}' expects ${expectedCount} type argument(s), got ${te.typeArgs.length}`, `Pass ${expectedCount} type argument(s) to \`${te.name}\`.`, `${expectedCount} type arg(s)`, `${te.typeArgs.length}`);
            return false;
        }
        return true;
    }
    checkBodies(program) {
        const globalScope = new Scope();
        for (const [name, sig] of this.functions) {
            globalScope.define({
                name,
                type: tFn(sig.params.map((p) => p.type), sig.returnType, sig.isIo),
                mutable: false,
                fnDepth: 0,
            });
        }
        for (const decl of program.decls) {
            if (decl.kind === "TopLetDecl") {
                const annType = decl.typeAnn !== null ? this.resolveTypeExpr(decl.typeAnn) : null;
                const valType = this.checkExpr(decl.value, globalScope, annType);
                const finalType = annType ?? valType;
                if (annType !== null && !typesEqual(annType, valType)) {
                    this.addError("E3010", decl.value.span, `Type mismatch in top-level \`let ${decl.name}\``, `Expected ${typeToString(annType)}, got ${typeToString(valType)}.`, typeToString(annType), typeToString(valType));
                }
                if (!isConcrete(finalType)) {
                    this.addError("E3010", decl.span, `Cannot infer concrete type for \`let ${decl.name}\``, "Add an explicit type annotation, e.g. `let xs: List[Int] = []`.");
                }
                this.topLets.set(decl.name, finalType);
                globalScope.define({ name: decl.name, type: finalType, mutable: false, fnDepth: 0 });
            }
        }
        for (const decl of program.decls) {
            if (decl.kind === "FnDecl") {
                this.checkFnDecl(decl, globalScope);
            }
        }
    }
    checkFnDecl(decl, globalScope) {
        const sig = this.functions.get(decl.name);
        if (sig === undefined)
            return;
        const fnScope = new Scope(globalScope);
        const fnDepth = 1;
        for (const p of sig.params) {
            fnScope.define({ name: p.name, type: p.type, mutable: false, fnDepth });
        }
        this.fnStack.push({ returnType: sig.returnType, isIo: sig.isIo, fnDepth });
        try {
            const bodyType = decl.body.kind === "BlockExpr"
                ? this.checkBlock(decl.body, fnScope, sig.returnType)
                : this.checkExpr(decl.body, fnScope, sig.returnType);
            if (sig.returnType.kind !== "Unit" && !typesEqual(sig.returnType, bodyType)) {
                this.addError("E3010", decl.body.span, `Return type mismatch in function '${decl.name}'`, `Expected ${typeToString(sig.returnType)}, found ${typeToString(bodyType)}.`, typeToString(sig.returnType), typeToString(bodyType));
            }
            if (sig.returnType.kind === "Unit" && bodyType.kind === "Result") {
                this.addError("E3035", decl.body.span, `Unhandled Result value of type ${typeToString(bodyType)}`, "Handle the Result with `match`, bind it with `let`, or return `Result` from this function.", "Unit", typeToString(bodyType));
            }
        }
        finally {
            this.fnStack.pop();
        }
    }
    checkBlock(block, parentScope, expected) {
        const scope = new Scope(parentScope);
        const len = block.stmts.length;
        if (len === 0) {
            return this.setType(block, T_UNIT);
        }
        let resultType = T_UNIT;
        for (let i = 0; i < len; i += 1) {
            const stmt = block.stmts[i];
            if (stmt === undefined)
                continue;
            const isLast = i === len - 1;
            if (isLast && stmt.kind === "ExprStmt") {
                const expForLast = expected !== null && expected.kind !== "Unit" ? expected : null;
                resultType = this.checkExpr(stmt.expr, scope, expForLast);
                if (expected !== null && expected.kind === "Unit" && resultType.kind === "Result") {
                    this.addError("E3035", stmt.span, `Unhandled Result value of type ${typeToString(resultType)}`, "Use `match`, bind with `let res = ...`, or propagate with `?`.", "Unit", typeToString(resultType));
                }
                if (expected === null && resultType.kind === "Result") {
                    // Only warn/error when block is discarded; handled by caller if discarded
                }
            }
            else {
                const stmtOutcome = this.checkStmt(stmt, scope);
                if (isLast && stmtOutcome.kind === "Never") {
                    resultType = T_NEVER;
                }
            }
        }
        return this.setType(block, resultType);
    }
    checkStmt(stmt, scope) {
        const fnDepth = this.currentFnDepth();
        switch (stmt.kind) {
            case "LetStmt":
            case "MutStmt": {
                const mutable = stmt.kind === "MutStmt";
                const annType = stmt.typeAnn !== null ? this.resolveTypeExpr(stmt.typeAnn) : null;
                const valType = this.checkExpr(stmt.value, scope, annType);
                const finalType = annType !== null ? annType : valType;
                if (annType !== null && !typesEqual(annType, valType)) {
                    this.addError("E3010", stmt.value.span, `Type mismatch in \`${mutable ? "mut" : "let"} ${stmt.name}\``, `Expected ${typeToString(annType)}, got ${typeToString(valType)}.`, typeToString(annType), typeToString(valType));
                }
                if (!isConcrete(finalType)) {
                    this.addError("E3010", stmt.span, `Cannot infer concrete type for \`${stmt.name}\``, "Add an explicit type annotation, e.g. `let xs: List[Int] = []`.");
                }
                scope.define({ name: stmt.name, type: finalType, mutable, fnDepth });
                return T_UNIT;
            }
            case "AssignStmt": {
                const binding = scope.lookup(stmt.target);
                if (binding === null) {
                    const closest = findClosestName(stmt.target, scope.allNames());
                    this.addError("E3001", stmt.span, `Undefined variable '${stmt.target}'`, closest !== null ? `Did you mean \`${closest}\`?` : "Declare this variable with `mut` before assigning.", "declared mutable variable", stmt.target);
                    this.checkExpr(stmt.value, scope, null);
                    return T_UNIT;
                }
                if (!binding.mutable) {
                    this.addError("E3021", stmt.span, `Cannot reassign immutable binding '${stmt.target}'`, `Change \`let ${stmt.target}\` to \`mut ${stmt.target}\` if mutation is intended.`, "mutable binding", `immutable '${stmt.target}'`);
                }
                if (binding.fnDepth < fnDepth) {
                    this.addError("E3025", stmt.span, `Cannot mutate outer \`mut\` variable '${stmt.target}' inside closure`, "Kodo v0.1 forbids capturing `mut` variables in lambdas for JS/Python parity.");
                }
                const valType = this.checkExpr(stmt.value, scope, binding.type);
                if (stmt.op === "/=" && binding.type.kind === "Int") {
                    this.addError("E3012", stmt.span, "`/=` is only supported on `Float`, not `Int`", `Use \`${stmt.target} = ${stmt.target} div ...\` for integer floor division.`, "Float", "Int");
                }
                else if (!typesEqual(binding.type, valType)) {
                    this.addError("E3010", stmt.value.span, `Type mismatch assigning to '${stmt.target}'`, `Expected ${typeToString(binding.type)}, found ${typeToString(valType)}.`, typeToString(binding.type), typeToString(valType));
                }
                return T_UNIT;
            }
            case "ForStmt": {
                const iterType = this.checkExpr(stmt.iterable, scope, null);
                let elemType = T_UNKNOWN;
                if (iterType.kind === "Range") {
                    elemType = T_INT;
                }
                else if (iterType.kind === "List") {
                    elemType = iterType.elem;
                }
                else if (iterType.kind !== "Unknown") {
                    this.addError("E3010", stmt.iterable.span, `Cannot iterate over type ${typeToString(iterType)}`, "`for` loops iterate over `List[T]` or an integer range `a..b` / `a..=b`.", "List[T] or Range", typeToString(iterType));
                }
                const loopScope = new Scope(scope);
                loopScope.define({ name: stmt.binding, type: elemType, mutable: false, fnDepth });
                this.loopDepth += 1;
                try {
                    const bt = this.checkBlock(stmt.body, loopScope, T_UNIT);
                    if (bt.kind === "Result") {
                        this.addError("E3035", stmt.body.span, `Unhandled Result value inside loop body`, "Handle or propagate the Result with `?` or `match`.");
                    }
                }
                finally {
                    this.loopDepth -= 1;
                }
                return T_UNIT;
            }
            case "WhileStmt": {
                const condType = this.checkExpr(stmt.condition, scope, T_BOOL);
                if (!typesEqual(condType, T_BOOL)) {
                    this.addError("E3010", stmt.condition.span, "`while` condition must be Bool", `Expected Bool, got ${typeToString(condType)}.`, "Bool", typeToString(condType));
                }
                this.loopDepth += 1;
                try {
                    const bt = this.checkBlock(stmt.body, scope, T_UNIT);
                    if (bt.kind === "Result") {
                        this.addError("E3035", stmt.body.span, `Unhandled Result value inside loop body`, "Handle or propagate the Result with `?` or `match`.");
                    }
                }
                finally {
                    this.loopDepth -= 1;
                }
                return T_UNIT;
            }
            case "RetStmt": {
                const fn = this.currentFn();
                if (fn === null) {
                    this.addError("E3010", stmt.span, "`ret` cannot be used outside a function", "Move `ret` inside a function body.");
                    return T_NEVER;
                }
                if (stmt.value === null) {
                    if (fn.returnType.kind !== "Unit" && fn.returnType.kind !== "Unknown") {
                        this.addError("E3010", stmt.span, `Missing return value of type ${typeToString(fn.returnType)}`, "Return a value matching the function's return type.", typeToString(fn.returnType), "Unit");
                    }
                    return T_NEVER;
                }
                const valType = this.checkExpr(stmt.value, scope, fn.returnType);
                if (!typesEqual(fn.returnType, valType)) {
                    this.addError("E3010", stmt.value.span, "Return value type mismatch", `Expected ${typeToString(fn.returnType)}, got ${typeToString(valType)}.`, typeToString(fn.returnType), typeToString(valType));
                }
                return T_NEVER;
            }
            case "BreakStmt":
            case "ContinueStmt":
                if (this.loopDepth === 0) {
                    this.addError("E3010", stmt.span, `\`${stmt.kind === "BreakStmt" ? "break" : "continue"}\` used outside a loop`, "Place `break` and `continue` inside a `for` or `while` loop.");
                }
                return T_NEVER;
            case "ExprStmt": {
                const t = this.checkExpr(stmt.expr, scope, null);
                if (t.kind === "Result") {
                    this.addError("E3035", stmt.span, `Unhandled Result value of type ${typeToString(t)}`, "Use `match`, bind with `let res = ...`, or propagate with `?`.", "Unit (or handled Result)", typeToString(t));
                }
                return t.kind === "Never" ? T_NEVER : T_UNIT;
            }
        }
    }
    checkExpr(expr, scope, expected) {
        switch (expr.kind) {
            case "IntLit":
                return this.setType(expr, T_INT);
            case "FloatLit":
                return this.setType(expr, T_FLOAT);
            case "StrLit":
                return this.setType(expr, T_STR);
            case "BoolLit":
                return this.setType(expr, T_BOOL);
            case "UnitLit":
                return this.setType(expr, T_UNIT);
            case "ErrorExpr":
                return this.setType(expr, T_UNKNOWN);
            case "InterpStrExpr": {
                for (const sub of expr.exprs) {
                    const t = this.checkExpr(sub, scope, null);
                    if (t.kind === "Result" || t.kind === "Option" || t.kind === "Unit") {
                        this.addError("E3010", sub.span, `Cannot interpolate value of type ${typeToString(t)} directly in string`, "Convert or unwrap values (`match` / `?`) before string interpolation.", "Int | Float | Str | Bool", typeToString(t));
                    }
                }
                return this.setType(expr, T_STR);
            }
            case "IdentExpr":
                return this.setType(expr, this.checkIdent(expr.name, expr.span, scope, expected));
            case "ListLit": {
                const expElem = expected?.kind === "List" ? expected.elem : null;
                if (expr.elements.length === 0) {
                    return this.setType(expr, tList(expElem ?? T_UNKNOWN));
                }
                let elemType = expElem ?? T_UNKNOWN;
                for (const el of expr.elements) {
                    const t = this.checkExpr(el, scope, elemType.kind === "Unknown" ? null : elemType);
                    const unified = unifyTypes(elemType, t);
                    if (unified === null) {
                        this.addError("E3010", el.span, `List element type mismatch: expected ${typeToString(elemType)}, found ${typeToString(t)}`, "All elements in a `List[T]` must share the same type.", typeToString(elemType), typeToString(t));
                    }
                    else {
                        elemType = unified;
                    }
                }
                return this.setType(expr, tList(elemType));
            }
            case "MapLit": {
                const expKey = expected?.kind === "Map" ? expected.key : null;
                const expVal = expected?.kind === "Map" ? expected.val : null;
                if (expr.entries.length === 0) {
                    return this.setType(expr, tMap(expKey ?? T_UNKNOWN, expVal ?? T_UNKNOWN));
                }
                let keyType = expKey ?? T_UNKNOWN;
                let valType = expVal ?? T_UNKNOWN;
                for (const entry of expr.entries) {
                    const kt = this.checkExpr(entry.key, scope, keyType.kind === "Unknown" ? null : keyType);
                    if (!isMapKeyType(kt)) {
                        this.addError("E3010", entry.key.span, `Invalid Map key type '${typeToString(kt)}'`, "Map keys must be `Str`, `Int`, or `Bool`.");
                    }
                    const uk = unifyTypes(keyType, kt);
                    if (uk === null) {
                        this.addError("E3010", entry.key.span, `Map key type mismatch`, `Expected ${typeToString(keyType)}, got ${typeToString(kt)}.`, typeToString(keyType), typeToString(kt));
                    }
                    else {
                        keyType = uk;
                    }
                    const vt = this.checkExpr(entry.value, scope, valType.kind === "Unknown" ? null : valType);
                    const uv = unifyTypes(valType, vt);
                    if (uv === null) {
                        this.addError("E3010", entry.value.span, `Map value type mismatch`, `Expected ${typeToString(valType)}, got ${typeToString(vt)}.`, typeToString(valType), typeToString(vt));
                    }
                    else {
                        valType = uv;
                    }
                }
                return this.setType(expr, tMap(keyType, valType));
            }
            case "LambdaExpr":
                return this.setType(expr, this.checkLambda(expr, scope, expected));
            case "BlockExpr":
                return this.setType(expr, this.checkBlock(expr, scope, expected));
            case "IfExpr": {
                const condType = this.checkExpr(expr.condition, scope, T_BOOL);
                if (!typesEqual(condType, T_BOOL)) {
                    this.addError("E3010", expr.condition.span, "`if` condition must be Bool", `Expected Bool, got ${typeToString(condType)}.`, "Bool", typeToString(condType));
                }
                if (expr.elseBranch === null) {
                    const tt = this.checkBlock(expr.thenBranch, scope, T_UNIT);
                    if (tt.kind === "Result") {
                        this.addError("E3035", expr.thenBranch.span, `Unhandled Result inside \`if\` without \`else\``, "Handle or propagate the Result.");
                    }
                    return this.setType(expr, T_UNIT);
                }
                const thenType = this.checkBlock(expr.thenBranch, scope, expected);
                const elseType = expr.elseBranch.kind === "BlockExpr"
                    ? this.checkBlock(expr.elseBranch, scope, expected ?? (thenType.kind !== "Never" ? thenType : null))
                    : this.checkExpr(expr.elseBranch, scope, expected ?? (thenType.kind !== "Never" ? thenType : null));
                if (expected !== null && expected.kind === "Unit") {
                    return this.setType(expr, T_UNIT);
                }
                const unified = unifyTypes(thenType, elseType);
                if (unified === null) {
                    this.addError("E3010", expr.span, `\`if\` and \`else\` branches have incompatible types`, `Then branch is ${typeToString(thenType)}, else branch is ${typeToString(elseType)}.`, typeToString(thenType), typeToString(elseType));
                    return this.setType(expr, T_UNKNOWN);
                }
                return this.setType(expr, unified);
            }
            case "MatchExpr":
                return this.setType(expr, this.checkMatch(expr, scope, expected));
            case "UnaryExpr": {
                if (expr.op === "not") {
                    const ot = this.checkExpr(expr.operand, scope, T_BOOL);
                    if (!typesEqual(ot, T_BOOL)) {
                        this.addError("E3010", expr.operand.span, "`not` requires a Bool operand", `Got ${typeToString(ot)}.`, "Bool", typeToString(ot));
                    }
                    return this.setType(expr, T_BOOL);
                }
                const ot = this.checkExpr(expr.operand, scope, expected);
                if (ot.kind !== "Int" && ot.kind !== "Float" && ot.kind !== "Unknown") {
                    this.addError("E3010", expr.operand.span, `Unary '-' requires Int or Float`, `Got ${typeToString(ot)}.`, "Int | Float", typeToString(ot));
                    return this.setType(expr, T_UNKNOWN);
                }
                return this.setType(expr, ot);
            }
            case "BinaryExpr":
                return this.setType(expr, this.checkBinary(expr, scope));
            case "RangeExpr": {
                const st = this.checkExpr(expr.start, scope, T_INT);
                const en = this.checkExpr(expr.end, scope, T_INT);
                if (!typesEqual(st, T_INT) || !typesEqual(en, T_INT)) {
                    this.addError("E3010", expr.span, "Range bounds must be Int", `Found ${typeToString(st)}..${typeToString(en)}.`, "Int", `${typeToString(st)}..${typeToString(en)}`);
                }
                return this.setType(expr, T_RANGE);
            }
            case "PipeExpr":
                return this.setType(expr, this.checkPipe(expr, scope, expected));
            case "CallExpr":
                return this.setType(expr, this.checkCall(expr, scope, expected));
            case "MemberExpr":
                return this.setType(expr, this.checkMember(expr.object, expr.member, expr.span, scope));
            case "TryExpr":
                return this.setType(expr, this.checkTry(expr.expr, expr.span, scope));
            case "WithExpr": {
                const targetType = this.checkExpr(expr.target, scope, expected);
                if (targetType.kind !== "Struct") {
                    if (targetType.kind !== "Unknown") {
                        this.addError("E3010", expr.target.span, `\`with (...)\` requires a struct value`, `Found ${typeToString(targetType)}.`, "struct", typeToString(targetType));
                    }
                    for (const u of expr.updates)
                        this.checkExpr(u.value, scope, null);
                    return this.setType(expr, T_UNKNOWN);
                }
                const sDef = this.structs.get(targetType.name);
                if (sDef === undefined)
                    return this.setType(expr, T_UNKNOWN);
                for (const upd of expr.updates) {
                    const ft = sDef.fieldMap.get(upd.name);
                    if (ft === undefined) {
                        const closest = findClosestName(upd.name, sDef.fieldMap.keys());
                        this.addError("E3001", upd.span, `Struct ${sDef.name} has no field '${upd.name}'`, closest !== null ? `Did you mean \`${closest}\`?` : `Available fields: ${sDef.fields.map((f) => f.name).join(", ")}.`);
                        this.checkExpr(upd.value, scope, null);
                        continue;
                    }
                    const vt = this.checkExpr(upd.value, scope, ft);
                    if (!typesEqual(ft, vt)) {
                        this.addError("E3010", upd.value.span, `Field '${upd.name}' type mismatch in \`with\``, `Expected ${typeToString(ft)}, got ${typeToString(vt)}.`, typeToString(ft), typeToString(vt));
                    }
                }
                return this.setType(expr, targetType);
            }
        }
    }
    checkIdent(name, span, scope, expected) {
        if (name === "None") {
            return expected?.kind === "Option" ? expected : tOption(T_UNKNOWN);
        }
        const binding = scope.lookup(name);
        if (binding !== null) {
            if (binding.mutable && binding.fnDepth < this.currentFnDepth()) {
                this.addError("E3025", span, `Cannot capture \`mut\` variable '${name}' inside a closure`, "Copy the value into a `let` binding before passing it into a lambda.");
            }
            return binding.type;
        }
        const enumName = this.variantToEnum.get(name);
        if (enumName !== undefined) {
            const eDef = this.enums.get(enumName);
            const vDef = eDef?.variantMap.get(name);
            if (vDef !== undefined && vDef.fields.length > 0) {
                this.addError("E3010", span, `Enum variant '${name}' requires ${vDef.fields.length} argument(s)`, `Call \`${name}(${vDef.fields.map((f) => `${f.name}: ...`).join(", ")})\`.`);
            }
            return tEnum(enumName);
        }
        const closest = findClosestName(name, [...scope.allNames(), ...this.allTopLevelCandidates()]);
        this.addError("E3001", span, `Undefined identifier '${name}'`, closest !== null ? `Did you mean \`${closest}\`?` : "Check spelling or declare this symbol before use.", "defined identifier", name);
        return T_UNKNOWN;
    }
    checkLambda(expr, scope, expected) {
        const expFn = expected?.kind === "Fn" ? expected : null;
        if (expFn !== null && expFn.params.length !== expr.params.length) {
            this.addError("E3010", expr.span, `Lambda expects ${expFn.params.length} parameter(s), got ${expr.params.length}`, "Match the expected callback parameter count.");
        }
        const innerScope = new Scope(scope);
        const fnDepth = this.currentFnDepth() + 1;
        const paramTypes = [];
        for (let i = 0; i < expr.params.length; i += 1) {
            const p = expr.params[i];
            if (p === undefined)
                continue;
            const ann = p.typeAnn !== null ? this.resolveTypeExpr(p.typeAnn) : null;
            const expP = expFn?.params[i] ?? null;
            const pType = ann ?? expP ?? T_UNKNOWN;
            if (ann !== null && expP !== null && !typesEqual(ann, expP)) {
                this.addError("E3010", p.span, `Lambda parameter '${p.name}' type mismatch`, `Expected ${typeToString(expP)}, found ${typeToString(ann)}.`, typeToString(expP), typeToString(ann));
            }
            paramTypes.push(pType);
            innerScope.define({ name: p.name, type: pType, mutable: false, fnDepth });
        }
        const annRet = expr.returnType !== null ? this.resolveTypeExpr(expr.returnType) : null;
        const expRet = annRet ?? expFn?.returnType ?? T_UNKNOWN;
        const isIo = expr.isIo || (expFn?.isIo ?? false);
        this.fnStack.push({ returnType: expRet, isIo, fnDepth });
        let actualRet;
        try {
            actualRet = this.checkExpr(expr.body, innerScope, expRet.kind !== "Unknown" ? expRet : null);
        }
        finally {
            this.fnStack.pop();
        }
        if (annRet !== null && annRet.kind !== "Unit" && !typesEqual(annRet, actualRet)) {
            this.addError("E3010", expr.body.span, "Lambda return type mismatch", `Expected ${typeToString(annRet)}, got ${typeToString(actualRet)}.`, typeToString(annRet), typeToString(actualRet));
        }
        const finalRet = annRet ?? (actualRet.kind !== "Unknown" ? actualRet : expRet);
        return tFn(paramTypes, finalRet, expr.isIo);
    }
    checkMatch(expr, scope, expected) {
        const scrType = this.checkExpr(expr.scrutinee, scope, null);
        let armUnified = null;
        for (const arm of expr.arms) {
            const armScope = new Scope(scope);
            this.bindPattern(arm.pattern, scrType, armScope);
            if (arm.guard !== null) {
                const gt = this.checkExpr(arm.guard, armScope, T_BOOL);
                if (!typesEqual(gt, T_BOOL)) {
                    this.addError("E3010", arm.guard.span, "Match guard must be Bool", `Found ${typeToString(gt)}.`, "Bool", typeToString(gt));
                }
            }
            const bodyExp = expected ?? (armUnified !== null && armUnified.kind !== "Never" ? armUnified : null);
            const bt = this.checkExpr(arm.body, armScope, bodyExp);
            if (expected !== null && expected.kind === "Unit") {
                if (bt.kind === "Result") {
                    this.addError("E3035", arm.body.span, `Unhandled Result in match arm`, "Handle or propagate the Result.");
                }
                continue;
            }
            if (armUnified === null) {
                armUnified = bt;
            }
            else {
                const next = unifyTypes(armUnified, bt);
                if (next === null) {
                    this.addError("E3010", arm.body.span, `Match arm type mismatch: expected ${typeToString(armUnified)}, found ${typeToString(bt)}`, "All match arms must evaluate to the same type.", typeToString(armUnified), typeToString(bt));
                }
                else {
                    armUnified = next;
                }
            }
        }
        const exhaustDiag = checkMatchExhaustive(scrType, expr.arms, expr.span, this.enums);
        if (exhaustDiag !== null) {
            this.diagnostics.push(exhaustDiag);
        }
        if (expected !== null && expected.kind === "Unit") {
            return T_UNIT;
        }
        return armUnified ?? T_UNKNOWN;
    }
    bindPattern(pat, expectedType, scope) {
        const fnDepth = this.currentFnDepth();
        switch (pat.kind) {
            case "WildcardPattern":
                return;
            case "IdentPattern": {
                if (this.variantToEnum.has(pat.name)) {
                    this.addError("E3010", pat.span, `Variant '${pat.name}' must be capitalized`, `Use UpperCamelCase constructor pattern.`);
                }
                scope.define({ name: pat.name, type: expectedType, mutable: false, fnDepth });
                return;
            }
            case "LiteralPattern": {
                const litType = pat.litKind === "Int"
                    ? T_INT
                    : pat.litKind === "Float"
                        ? T_FLOAT
                        : pat.litKind === "Str"
                            ? T_STR
                            : T_BOOL;
                if (!typesEqual(expectedType, litType)) {
                    this.addError("E3010", pat.span, `Pattern literal type mismatch`, `Scrutinee has type ${typeToString(expectedType)}, pattern is ${typeToString(litType)}.`, typeToString(expectedType), typeToString(litType));
                }
                return;
            }
            case "ConstructorPattern": {
                if (pat.name === "Some" || pat.name === "None") {
                    if (expectedType.kind !== "Option" && expectedType.kind !== "Unknown") {
                        this.addError("E3010", pat.span, `Pattern '${pat.name}' cannot match type ${typeToString(expectedType)}`, "Use `Some(v)`/`None` only on `Option[T]`.");
                        return;
                    }
                    const inner = expectedType.kind === "Option" ? expectedType.inner : T_UNKNOWN;
                    if (pat.name === "None" && pat.args.length > 0) {
                        this.addError("E3010", pat.span, "`None` takes 0 arguments", "Write `None`.");
                    }
                    else if (pat.name === "Some") {
                        if (pat.args.length !== 1) {
                            this.addError("E3010", pat.span, "`Some` pattern expects 1 argument", "Write `Some(val)`.");
                        }
                        else if (pat.args[0] !== undefined) {
                            this.bindPattern(pat.args[0].pattern, inner, scope);
                        }
                    }
                    return;
                }
                if (pat.name === "Ok" || pat.name === "Err") {
                    if (expectedType.kind !== "Result" && expectedType.kind !== "Unknown") {
                        this.addError("E3010", pat.span, `Pattern '${pat.name}' cannot match type ${typeToString(expectedType)}`, "Use `Ok(v)`/`Err(e)` only on `Result[T, E]`.");
                        return;
                    }
                    const payload = expectedType.kind === "Result"
                        ? pat.name === "Ok"
                            ? expectedType.ok
                            : expectedType.err
                        : T_UNKNOWN;
                    if (pat.args.length !== 1) {
                        this.addError("E3010", pat.span, `\`${pat.name}\` pattern expects 1 argument`, `Write \`${pat.name}(v)\`.`);
                    }
                    else if (pat.args[0] !== undefined) {
                        this.bindPattern(pat.args[0].pattern, payload, scope);
                    }
                    return;
                }
                const enumName = this.variantToEnum.get(pat.name);
                if (enumName !== undefined) {
                    if (expectedType.kind !== "Unknown" && (expectedType.kind !== "Enum" || expectedType.name !== enumName)) {
                        this.addError("E3010", pat.span, `Variant '${pat.name}' belongs to ${enumName}, not ${typeToString(expectedType)}`, `Match against a value of type ${enumName}.`);
                        return;
                    }
                    const vDef = this.enums.get(enumName)?.variantMap.get(pat.name);
                    if (vDef === undefined)
                        return;
                    this.bindStructOrVariantArgs(pat.name, vDef.fields, vDef.fieldMap, pat.args, pat.span, scope);
                    return;
                }
                const sDef = this.structs.get(pat.name);
                if (sDef !== undefined) {
                    if (expectedType.kind !== "Unknown" && (expectedType.kind !== "Struct" || expectedType.name !== sDef.name)) {
                        this.addError("E3010", pat.span, `Struct pattern '${pat.name}' cannot match ${typeToString(expectedType)}`, `Expected ${typeToString(expectedType)}.`);
                        return;
                    }
                    this.bindStructOrVariantArgs(pat.name, sDef.fields, sDef.fieldMap, pat.args, pat.span, scope);
                    return;
                }
                this.addError("E3001", pat.span, `Unknown pattern constructor '${pat.name}'`, "Check enum variant or struct name.");
            }
        }
    }
    bindStructOrVariantArgs(ctorName, fields, fieldMap, args, span, scope) {
        const hasNamed = args.some((a) => a.name !== null);
        if (!hasNamed && args.length !== fields.length) {
            this.addError("E3010", span, `Pattern '${ctorName}' expects ${fields.length} field(s), got ${args.length}`, `Provide ${fields.length} pattern field(s) or use named fields.`);
            return;
        }
        for (let i = 0; i < args.length; i += 1) {
            const arg = args[i];
            if (arg === undefined)
                continue;
            if (arg.name !== null) {
                const ft = fieldMap.get(arg.name);
                if (ft === undefined) {
                    this.addError("E3001", arg.span, `'${ctorName}' has no field '${arg.name}'`, "Check field name in pattern.");
                }
                else {
                    this.bindPattern(arg.pattern, ft, scope);
                }
            }
            else {
                const f = fields[i];
                if (f !== undefined) {
                    this.bindPattern(arg.pattern, f.type, scope);
                }
            }
        }
    }
    checkBinary(expr, scope) {
        const lt = this.checkExpr(expr.left, scope, null);
        const rt = this.checkExpr(expr.right, scope, lt.kind !== "Unknown" ? lt : null);
        switch (expr.op) {
            case "and":
            case "or":
                if (!typesEqual(lt, T_BOOL) || !typesEqual(rt, T_BOOL)) {
                    this.addError("E3010", expr.span, `Operator '${expr.op}' requires Bool operands`, `Found ${typeToString(lt)} ${expr.op} ${typeToString(rt)}.`, "Bool", `${typeToString(lt)}, ${typeToString(rt)}`);
                }
                return T_BOOL;
            case "==":
            case "!=":
                if (!typesEqual(lt, rt)) {
                    this.addError("E3010", expr.span, `Cannot compare ${typeToString(lt)} with ${typeToString(rt)}`, "Both sides of `==` / `!=` must have the same type.", typeToString(lt), typeToString(rt));
                }
                return T_BOOL;
            case "<":
            case "<=":
            case ">":
            case ">=":
                if (!typesEqual(lt, rt) || (lt.kind !== "Int" && lt.kind !== "Float" && lt.kind !== "Str" && lt.kind !== "Unknown")) {
                    this.addError("E3010", expr.span, `Operator '${expr.op}' requires matching Int, Float, or Str operands`, `Found ${typeToString(lt)} and ${typeToString(rt)}.`);
                }
                return T_BOOL;
            case "+":
            case "-":
            case "*":
                if (!typesEqual(lt, rt) || (lt.kind !== "Int" && lt.kind !== "Float" && lt.kind !== "Unknown")) {
                    this.addError("E3010", expr.span, `Arithmetic '${expr.op}' requires matching Int or Float operands (no implicit coercion)`, `Convert explicitly using \`Float(...)\` or \`Int(...)\`. Found ${typeToString(lt)} and ${typeToString(rt)}.`, "matching Int or Float", `${typeToString(lt)}, ${typeToString(rt)}`);
                    return T_UNKNOWN;
                }
                return lt.kind === "Unknown" ? rt : lt;
            case "/":
                if (lt.kind === "Int" && rt.kind === "Int") {
                    this.addError("E3012", expr.span, "Integer division with `/` is forbidden to prevent JS/Python float ambiguity", "Use `a div b` for integer floor division or `Float(a) / Float(b)` for floating-point division.", "Float / Float", "Int / Int");
                    return T_FLOAT;
                }
                if (!typesEqual(lt, T_FLOAT) || !typesEqual(rt, T_FLOAT)) {
                    this.addError("E3010", expr.span, "`/` requires Float operands", `Found ${typeToString(lt)} / ${typeToString(rt)}.`, "Float", `${typeToString(lt)}, ${typeToString(rt)}`);
                }
                return T_FLOAT;
            case "div":
            case "%":
                if (!typesEqual(lt, T_INT) || !typesEqual(rt, T_INT)) {
                    this.addError("E3010", expr.span, `Operator '${expr.op}' requires Int operands`, `Found ${typeToString(lt)} and ${typeToString(rt)}.`, "Int", `${typeToString(lt)}, ${typeToString(rt)}`);
                }
                return T_INT;
        }
    }
    callEnv() {
        return {
            structs: this.structs,
            enums: this.enums,
            variantToEnum: this.variantToEnum,
            currentFnIsIo: () => this.currentFn()?.isIo ?? null,
            allTopLevelCandidates: () => this.allTopLevelCandidates(),
            setType: (e, t) => this.setType(e, t),
            checkExpr: (e, sc, exp) => this.checkExpr(e, sc, exp),
            addError: (c, sp, m, h, exp, fnd) => this.addError(c, sp, m, h, exp ?? null, fnd ?? null),
        };
    }
    checkPipe(expr, scope, expected) {
        const leftType = this.checkExpr(expr.left, scope, null);
        const right = expr.right;
        if (right.kind === "CallExpr") {
            const injected = { name: null, value: expr.left, span: expr.left.span };
            return checkCallWithCallee(this.callEnv(), right.callee, [injected, ...right.args], right.span, scope, expected, true, leftType);
        }
        if (right.kind === "IdentExpr" || right.kind === "MemberExpr") {
            const injected = { name: null, value: expr.left, span: expr.left.span };
            return checkCallWithCallee(this.callEnv(), right, [injected], right.span, scope, expected, true, leftType);
        }
        this.addError("E3010", right.span, "Right-hand side of `|>` must be a function or call", "Write `x |> f` or `x |> f(arg)`.");
        this.checkExpr(right, scope, null);
        return T_UNKNOWN;
    }
    checkCall(expr, scope, expected) {
        return checkCallWithCallee(this.callEnv(), expr.callee, expr.args, expr.span, scope, expected, false, null);
    }
    checkMember(obj, member, span, scope) {
        const objType = this.checkExpr(obj, scope, null);
        if (objType.kind === "Unknown")
            return T_UNKNOWN;
        if (objType.kind === "Struct") {
            const sDef = this.structs.get(objType.name);
            if (sDef === undefined)
                return T_UNKNOWN;
            const ft = sDef.fieldMap.get(member);
            if (ft !== undefined)
                return ft;
            const closest = findClosestName(member, sDef.fieldMap.keys());
            this.addError("E3001", span, `Struct ${sDef.name} has no field '${member}'`, closest !== null ? `Did you mean \`${closest}\`?` : `Fields: ${sDef.fields.map((f) => f.name).join(", ")}.`);
            return T_UNKNOWN;
        }
        if (objType.kind === "Entry") {
            if (member === "key")
                return objType.key;
            if (member === "val")
                return objType.val;
            this.addError("E3001", span, `Entry has only '.key' and '.val', not '.${member}'`, "Use `.key` or `.val`.");
            return T_UNKNOWN;
        }
        this.addError("E3001", span, `Type ${typeToString(objType)} has no field '${member}'`, "Check member name or use a stdlib function.");
        return T_UNKNOWN;
    }
    checkTry(inner, span, scope) {
        const fn = this.currentFn();
        const innerType = this.checkExpr(inner, scope, null);
        if (innerType.kind === "Unknown")
            return T_UNKNOWN;
        if (innerType.kind === "Result") {
            if (fn === null || (fn.returnType.kind !== "Result" && fn.returnType.kind !== "Unknown")) {
                this.addError("E3036", span, "`?` on Result requires the enclosing function to return `Result[_, E]`", fn !== null ? `Enclosing function returns ${typeToString(fn.returnType)}.` : "Use `?` only inside a function returning Result.", "Result[_, E]", fn !== null ? typeToString(fn.returnType) : "top-level");
            }
            else if (fn.returnType.kind === "Result" && !typesEqual(innerType.err, fn.returnType.err)) {
                this.addError("E3036", span, `Error type mismatch for \`?\`: inner error is ${typeToString(innerType.err)}, function returns ${typeToString(fn.returnType.err)}`, "Match error types or map the error before `?`.", typeToString(fn.returnType.err), typeToString(innerType.err));
            }
            return innerType.ok;
        }
        if (innerType.kind === "Option") {
            if (fn === null || (fn.returnType.kind !== "Option" && fn.returnType.kind !== "Unknown")) {
                this.addError("E3036", span, "`?` on Option requires the enclosing function to return `Option[_]`", fn !== null ? `Enclosing function returns ${typeToString(fn.returnType)}.` : "Use `?` only inside a function returning Option.", "Option[_]", fn !== null ? typeToString(fn.returnType) : "top-level");
            }
            return innerType.inner;
        }
        this.addError("E3036", span, `\`?\` requires Result or Option, got ${typeToString(innerType)}`, "Remove `?` or return a Result/Option.", "Result or Option", typeToString(innerType));
        return T_UNKNOWN;
    }
}
export function check(program, parseDiagnostics = []) {
    return new Checker(parseDiagnostics).checkProgram(program);
}
export function checkSource(source, file = "<input>") {
    const { program, diagnostics } = parse(source, file);
    return check(program, diagnostics);
}
//# sourceMappingURL=checker.js.map