import { createDiagnostic, makeSpan, mergeSpan, } from "../diagnostics/diagnostic.js";
import { lex } from "../lexer/lexer.js";
import { tokenKindLabel, } from "../lexer/tokens.js";
const MAX_DEPTH = 256;
const ASSIGN_OPS = new Map([
    ["EQ", "="],
    ["PLUS_EQ", "+="],
    ["MINUS_EQ", "-="],
    ["STAR_EQ", "*="],
    ["SLASH_EQ", "/="],
]);
const TOP_DECL_STARTS = new Set([
    "KW_PUB",
    "KW_FN",
    "KW_STRUCT",
    "KW_ENUM",
    "KW_TYPE",
    "KW_LET",
    "KW_IMPORT",
]);
const STMT_STARTS = new Set([
    "KW_LET",
    "KW_MUT",
    "KW_FOR",
    "KW_WHILE",
    "KW_RET",
    "KW_BREAK",
    "KW_CONTINUE",
]);
class Parser {
    tokens;
    file;
    diagnostics;
    pos = 0;
    depth = 0;
    constructor(tokens, file, initialDiagnostics) {
        this.tokens = tokens;
        this.file = file;
        this.diagnostics = [...initialDiagnostics];
    }
    peek(offset = 0) {
        const idx = Math.min(this.pos + offset, this.tokens.length - 1);
        return (this.tokens[idx] ?? {
            kind: "EOF",
            lexeme: "",
            span: makeSpan(this.file, 1, 1, 1, 1),
            hadNewlineBefore: false,
        });
    }
    previous() {
        const idx = Math.max(0, this.pos - 1);
        return this.peek(idx - this.pos);
    }
    atEnd() {
        return this.peek().kind === "EOF";
    }
    check(kind) {
        return this.peek().kind === kind;
    }
    isSep() {
        const k = this.peek().kind;
        return k === "NEWLINE" || k === "SEMI";
    }
    skipSeps() {
        while (this.isSep()) {
            this.advance();
        }
    }
    advance() {
        const tok = this.peek();
        if (tok.kind !== "EOF") {
            this.pos += 1;
        }
        return tok;
    }
    addError(code, span, message, hint, expected = null, found = null) {
        this.diagnostics.push(createDiagnostic({
            code,
            severity: "error",
            span,
            message,
            hint,
            expected,
            found,
        }));
    }
    expect(kind, code, message, hint) {
        if (this.check(kind)) {
            return this.advance();
        }
        const found = this.peek();
        this.addError(code, found.span, message, hint, tokenKindLabel(kind), found.lexeme.length > 0 ? `'${found.lexeme}'` : tokenKindLabel(found.kind));
        return null;
    }
    enterDepth(span) {
        if (this.depth >= MAX_DEPTH) {
            this.addError("E2001", span, `Maximum nesting depth (${MAX_DEPTH}) exceeded`, "Simplify deeply nested expressions, blocks, or types.", "shallower nesting", "excessive nesting");
            return false;
        }
        this.depth += 1;
        return true;
    }
    leaveDepth() {
        if (this.depth > 0) {
            this.depth -= 1;
        }
    }
    syncToTopDecl() {
        while (!this.atEnd()) {
            if (this.isSep()) {
                this.skipSeps();
                if (TOP_DECL_STARTS.has(this.peek().kind) || this.atEnd()) {
                    return;
                }
                continue;
            }
            if (TOP_DECL_STARTS.has(this.peek().kind)) {
                return;
            }
            this.advance();
        }
    }
    syncToStmt() {
        while (!this.atEnd()) {
            if (this.isSep()) {
                this.skipSeps();
                return;
            }
            if (this.check("RBRACE") || STMT_STARTS.has(this.peek().kind)) {
                return;
            }
            this.advance();
        }
    }
    syncToMatchArm() {
        while (!this.atEnd()) {
            if (this.check("COMMA")) {
                this.advance();
                this.skipSeps();
                return;
            }
            if (this.isSep()) {
                this.skipSeps();
                return;
            }
            if (this.check("RBRACE")) {
                return;
            }
            this.advance();
        }
    }
    getDiagnostics() {
        return this.diagnostics;
    }
    parseProgram() {
        const startSpan = this.peek().span;
        const imports = [];
        const decls = [];
        this.skipSeps();
        while (this.check("KW_IMPORT")) {
            const before = this.pos;
            imports.push(this.parseImportDecl());
            if (this.check("RBRACE") || (!this.isSep() && !this.atEnd())) {
                this.addError("E2004", this.peek().span, "Expected newline or ';' after import declaration", "Place each `import` on its own line.", "newline or ';'", tokenKindLabel(this.peek().kind));
                this.syncToTopDecl();
            }
            else {
                this.skipSeps();
            }
            if (this.pos === before && !this.atEnd()) {
                this.advance();
            }
        }
        while (!this.atEnd()) {
            const before = this.pos;
            if (this.check("KW_IMPORT")) {
                this.addError("E2004", this.peek().span, "`import` declarations must appear at the top of the file", "Move this `import` above all functions, structs, enums, and `let` declarations.", "top-level declaration", "'import'");
                imports.push(this.parseImportDecl());
            }
            else {
                const decl = this.parseTopDecl();
                if (decl !== null) {
                    decls.push(decl);
                }
            }
            if (!this.atEnd() && !this.isSep()) {
                this.addError("E2001", this.peek().span, "Expected newline or ';' after top-level declaration", "Separate top-level declarations with a newline.", "newline or ';'", tokenKindLabel(this.peek().kind));
                this.syncToTopDecl();
            }
            else {
                this.skipSeps();
            }
            if (this.pos === before && !this.atEnd()) {
                this.advance();
            }
        }
        const endSpan = this.previous().span;
        return {
            kind: "Program",
            imports,
            decls,
            span: mergeSpan(startSpan, endSpan),
        };
    }
    parseImportDecl() {
        const startTok = this.advance(); // KW_IMPORT
        const pathTok = this.expect("STR_LIT", "E2004", "Expected string literal path after `import`", 'Write `import "./module" { Symbol }` or `import "./module" as alias`.');
        const modPath = typeof pathTok?.value === "string" ? pathTok.value : "";
        if (this.check("LBRACE")) {
            this.advance();
            this.skipSeps();
            const names = [];
            while (!this.atEnd() && !this.check("RBRACE")) {
                const before = this.pos;
                if (this.check("IDENT") || this.check("UPPER_IDENT")) {
                    names.push(this.advance().lexeme);
                }
                else {
                    this.addError("E2004", this.peek().span, "Expected imported symbol name inside `{ ... }`", "List comma-separated symbol names, e.g. `{ Order, OrderState }`.", "identifier", tokenKindLabel(this.peek().kind));
                    this.advance();
                }
                this.skipSeps();
                if (this.check("COMMA")) {
                    this.advance();
                    this.skipSeps();
                }
                else if (!this.check("RBRACE")) {
                    this.addError("E2004", this.peek().span, "Expected ',' or '}' in import list", "Separate imported symbols with commas.", "',' or '}'", tokenKindLabel(this.peek().kind));
                    break;
                }
                if (this.pos === before && !this.atEnd()) {
                    this.advance();
                }
            }
            const closeTok = this.expect("RBRACE", "E2002", "Unclosed import list `{ ... }`", "Add closing `}` after imported symbol names.");
            return {
                kind: "ImportDecl",
                path: modPath,
                spec: { kind: "Named", names },
                span: mergeSpan(startTok.span, closeTok?.span ?? this.previous().span),
            };
        }
        if (this.check("KW_AS")) {
            this.advance();
            const aliasTok = this.expect("IDENT", "E2004", "Expected lowercase module alias after `as`", 'Use a lowercase identifier, e.g. `import "./utils" as utils`.');
            return {
                kind: "ImportDecl",
                path: modPath,
                spec: { kind: "Alias", alias: aliasTok?.lexeme ?? "<error>" },
                span: mergeSpan(startTok.span, aliasTok?.span ?? this.previous().span),
            };
        }
        const bad = this.peek();
        this.addError("E2004", bad.span, "Malformed `import` declaration", 'Specify `{ Name1, Name2 }` or `as alias` after the module path.', "'{' or 'as'", tokenKindLabel(bad.kind));
        return {
            kind: "ImportDecl",
            path: modPath,
            spec: { kind: "Named", names: [] },
            span: mergeSpan(startTok.span, this.previous().span),
        };
    }
    parseTopDecl() {
        let isPub = false;
        const startSpan = this.peek().span;
        if (this.check("KW_PUB")) {
            isPub = true;
            this.advance();
        }
        switch (this.peek().kind) {
            case "KW_FN":
                return this.parseFnDecl(isPub, startSpan);
            case "KW_STRUCT":
                return this.parseStructDecl(isPub, startSpan);
            case "KW_ENUM":
                return this.parseEnumDecl(isPub, startSpan);
            case "KW_TYPE":
                return this.parseTypeAlias(isPub, startSpan);
            case "KW_LET": {
                const stmt = this.parseLetStmt();
                return {
                    kind: "TopLetDecl",
                    isPub,
                    name: stmt.name,
                    typeAnn: stmt.typeAnn,
                    value: stmt.value,
                    span: mergeSpan(startSpan, stmt.span),
                };
            }
            default: {
                const bad = this.peek();
                this.addError("E2001", bad.span, `Unexpected ${tokenKindLabel(bad.kind)} at top level`, "Top-level items must start with `fn`, `struct`, `enum`, `type`, `let`, or `pub`.", "top-level declaration", bad.lexeme.length > 0 ? `'${bad.lexeme}'` : tokenKindLabel(bad.kind));
                this.syncToTopDecl();
                return null;
            }
        }
    }
    parseIoEffect() {
        if (!this.check("BANG")) {
            return false;
        }
        this.advance();
        const tag = this.peek();
        if (tag.kind === "IDENT" && tag.lexeme === "io") {
            this.advance();
            return true;
        }
        this.addError("E2001", tag.span, "Expected `io` after `!` effect marker", "Only `!io` is a valid effect annotation in Kodo v0.1; use `not` for boolean negation.", "'io'", tag.lexeme.length > 0 ? `'${tag.lexeme}'` : tokenKindLabel(tag.kind));
        return false;
    }
    parseFnDecl(isPub, startSpan) {
        this.advance(); // KW_FN
        const nameTok = this.expect("IDENT", "E2001", "Expected lowercase function name after `fn`", "Function names must start with `[a-z_]`.");
        this.expect("LPAREN", "E2001", "Expected '(' after function name", "Provide a parameter list like `fn name(a: Int) -> Int`.");
        const params = [];
        while (!this.atEnd() && !this.check("RPAREN")) {
            const before = this.pos;
            const pName = this.expect("IDENT", "E2001", "Expected parameter name", "Parameters use `name: Type` syntax.");
            this.expect("COLON", "E2001", "Expected ':' after parameter name", "Every function parameter requires an explicit type annotation.");
            const pType = this.parseTypeExpr();
            const pSpan = mergeSpan(pName?.span ?? pType.span, pType.span);
            params.push({ name: pName?.lexeme ?? "<error>", typeAnn: pType, span: pSpan });
            if (this.check("COMMA")) {
                this.advance();
            }
            else if (!this.check("RPAREN")) {
                this.addError("E2001", this.peek().span, "Expected ',' or ')' in parameter list", "Separate parameters with commas.", "',' or ')'", tokenKindLabel(this.peek().kind));
                break;
            }
            if (this.pos === before && !this.atEnd()) {
                this.advance();
            }
        }
        this.expect("RPAREN", "E2002", "Unclosed parameter list '('", "Add closing `)` after function parameters.");
        let returnType = null;
        if (this.check("ARROW")) {
            this.advance();
            returnType = this.parseTypeExpr();
        }
        const isIo = this.parseIoEffect();
        let body;
        if (this.check("LBRACE")) {
            body = this.parseBlock();
        }
        else if (this.check("EQ")) {
            this.advance();
            body = this.parseExpr(true);
        }
        else {
            const bad = this.peek();
            this.addError("E2001", bad.span, "Expected `{ ... }` body or `= expr` after function signature", "Write either `fn f(...) -> T { ... }` or `fn f(...) -> T = expr`.", "'{' or '='", tokenKindLabel(bad.kind));
            body = { kind: "ErrorExpr", span: bad.span };
        }
        return {
            kind: "FnDecl",
            isPub,
            name: nameTok?.lexeme ?? "<error>",
            params,
            returnType,
            isIo,
            body,
            span: mergeSpan(startSpan, body.span),
        };
    }
    parseFieldList() {
        const fields = [];
        this.skipSeps();
        while (!this.atEnd() && !this.check("RBRACE") && !this.check("RPAREN")) {
            const before = this.pos;
            const fName = this.expect("IDENT", "E2004", "Expected field name", "Fields must use lowercase `name: Type` syntax.");
            this.expect("COLON", "E2004", "Expected ':' after field name", "Provide a field type, e.g. `id: Int`.");
            const fType = this.parseTypeExpr();
            fields.push({
                name: fName?.lexeme ?? "<error>",
                typeAnn: fType,
                span: mergeSpan(fName?.span ?? fType.span, fType.span),
            });
            if (this.check("COMMA")) {
                this.advance();
                this.skipSeps();
            }
            else if (this.isSep()) {
                this.skipSeps();
            }
            else if (!this.check("RBRACE") && !this.check("RPAREN")) {
                this.addError("E2004", this.peek().span, "Expected ',', newline, or closing delimiter after field", "Separate fields with a newline or comma.", "',' or newline", tokenKindLabel(this.peek().kind));
                break;
            }
            if (this.pos === before && !this.atEnd()) {
                this.advance();
            }
        }
        return fields;
    }
    parseStructDecl(isPub, startSpan) {
        this.advance(); // KW_STRUCT
        const nameTok = this.expect("UPPER_IDENT", "E2004", "Expected UpperCamelCase struct name", "Struct names must start with an uppercase letter, e.g. `struct User { ... }`.");
        this.expect("LBRACE", "E2004", "Expected '{' to start struct body", "Write `struct Name { field: Type }`.");
        const fields = this.parseFieldList();
        const closeTok = this.expect("RBRACE", "E2002", "Unclosed struct body `{ ... }`", "Add closing `}` after struct fields.");
        return {
            kind: "StructDecl",
            isPub,
            name: nameTok?.lexeme ?? "<error>",
            fields,
            span: mergeSpan(startSpan, closeTok?.span ?? this.previous().span),
        };
    }
    parseEnumDecl(isPub, startSpan) {
        this.advance(); // KW_ENUM
        const nameTok = this.expect("UPPER_IDENT", "E2004", "Expected UpperCamelCase enum name", "Enum names must start with an uppercase letter, e.g. `enum State { Draft }`.");
        this.expect("LBRACE", "E2004", "Expected '{' to start enum body", "Write `enum Name { Variant1, Variant2(x: Int) }`.");
        const variants = [];
        this.skipSeps();
        while (!this.atEnd() && !this.check("RBRACE")) {
            const before = this.pos;
            const vName = this.expect("UPPER_IDENT", "E2004", "Expected UpperCamelCase enum variant name", "Enum variants must start with an uppercase letter.");
            let fields = [];
            let endSpan = vName?.span ?? this.peek().span;
            if (this.check("LPAREN")) {
                this.advance();
                fields = this.parseFieldList();
                const closeParen = this.expect("RPAREN", "E2002", "Unclosed variant payload '('", "Add closing `)` after variant fields.");
                endSpan = closeParen?.span ?? this.previous().span;
            }
            variants.push({
                name: vName?.lexeme ?? "<error>",
                fields,
                span: mergeSpan(vName?.span ?? endSpan, endSpan),
            });
            if (this.check("COMMA")) {
                this.advance();
                this.skipSeps();
            }
            else if (this.isSep()) {
                this.skipSeps();
            }
            else if (!this.check("RBRACE")) {
                this.addError("E2004", this.peek().span, "Expected ',', newline, or '}' after enum variant", "Separate enum variants with a newline or comma.", "',' or newline", tokenKindLabel(this.peek().kind));
                break;
            }
            if (this.pos === before && !this.atEnd()) {
                this.advance();
            }
        }
        const closeTok = this.expect("RBRACE", "E2002", "Unclosed enum body `{ ... }`", "Add closing `}` after enum variants.");
        return {
            kind: "EnumDecl",
            isPub,
            name: nameTok?.lexeme ?? "<error>",
            variants,
            span: mergeSpan(startSpan, closeTok?.span ?? this.previous().span),
        };
    }
    parseTypeAlias(isPub, startSpan) {
        this.advance(); // KW_TYPE
        const nameTok = this.expect("UPPER_IDENT", "E2004", "Expected UpperCamelCase type alias name", "Type aliases must start with an uppercase letter, e.g. `type UserId = Int`.");
        this.expect("EQ", "E2004", "Expected '=' in type alias", "Write `type Alias = TargetType`.");
        const target = this.parseTypeExpr();
        return {
            kind: "TypeAliasDecl",
            isPub,
            name: nameTok?.lexeme ?? "<error>",
            target,
            span: mergeSpan(startSpan, target.span),
        };
    }
    parseTypeExpr() {
        const startSpan = this.peek().span;
        if (!this.enterDepth(startSpan)) {
            return { kind: "NamedType", name: "<error>", typeArgs: [], span: startSpan };
        }
        try {
            if (this.check("KW_FN")) {
                this.advance();
                this.expect("LPAREN", "E2001", "Expected '(' in function type", "Function types use `fn(Arg1, Arg2) -> ReturnType`.");
                const params = [];
                while (!this.atEnd() && !this.check("RPAREN")) {
                    const before = this.pos;
                    params.push(this.parseTypeExpr());
                    if (this.check("COMMA")) {
                        this.advance();
                    }
                    else if (!this.check("RPAREN")) {
                        this.addError("E2001", this.peek().span, "Expected ',' or ')' in function type parameter list", "Separate parameter types with commas.", "',' or ')'", tokenKindLabel(this.peek().kind));
                        break;
                    }
                    if (this.pos === before && !this.atEnd()) {
                        this.advance();
                    }
                }
                this.expect("RPAREN", "E2002", "Unclosed '(' in function type", "Add `)`.");
                this.expect("ARROW", "E2001", "Expected '->' before return type in function type", "Specify return type after `->`, e.g. `fn(Int) -> Int`.");
                const returnType = this.parseTypeExpr();
                const isIo = this.parseIoEffect();
                return {
                    kind: "FnType",
                    params,
                    returnType,
                    isIo,
                    span: mergeSpan(startSpan, this.previous().span),
                };
            }
            if (this.check("LPAREN")) {
                this.advance();
                const closeTok = this.expect("RPAREN", "E2002", "Expected ')' for Unit type `()`", "Write `()` or `Unit` for the unit type.");
                return {
                    kind: "UnitType",
                    span: mergeSpan(startSpan, closeTok?.span ?? startSpan),
                };
            }
            if (this.check("UPPER_IDENT")) {
                const identTok = this.advance();
                const typeArgs = [];
                let endSpan = identTok.span;
                if (this.check("LBRACKET")) {
                    this.advance();
                    while (!this.atEnd() && !this.check("RBRACKET")) {
                        const before = this.pos;
                        typeArgs.push(this.parseTypeExpr());
                        if (this.check("COMMA")) {
                            this.advance();
                        }
                        else if (!this.check("RBRACKET")) {
                            this.addError("E2001", this.peek().span, "Expected ',' or ']' in generic type arguments", "Separate generic type arguments with commas, e.g. `Result[Int, Str]`.", "',' or ']'", tokenKindLabel(this.peek().kind));
                            break;
                        }
                        if (this.pos === before && !this.atEnd()) {
                            this.advance();
                        }
                    }
                    const closeBr = this.expect("RBRACKET", "E2002", "Unclosed generic type argument list '['", "Add closing `]`.");
                    endSpan = closeBr?.span ?? this.previous().span;
                }
                return {
                    kind: "NamedType",
                    name: identTok.lexeme,
                    typeArgs,
                    span: mergeSpan(identTok.span, endSpan),
                };
            }
            const bad = this.peek();
            this.addError("E2001", bad.span, `Expected type expression, found ${tokenKindLabel(bad.kind)}`, "Use a type name like `Int`, `Str`, `Result[T, E]`, `()`, or `fn(...) -> R`.", "type expression", bad.lexeme.length > 0 ? `'${bad.lexeme}'` : tokenKindLabel(bad.kind));
            if (!this.atEnd() && !this.check("RBRACE") && !this.check("RPAREN") && !this.check("EQ")) {
                this.advance();
            }
            return { kind: "NamedType", name: "<error>", typeArgs: [], span: bad.span };
        }
        finally {
            this.leaveDepth();
        }
    }
    parseBlock() {
        const openTok = this.expect("LBRACE", "E2001", "Expected '{' to open block", "Wrap statements inside `{ ... }`.");
        const startSpan = openTok?.span ?? this.peek().span;
        if (!this.enterDepth(startSpan)) {
            return { kind: "BlockExpr", stmts: [], span: startSpan };
        }
        try {
            const stmts = [];
            this.skipSeps();
            while (!this.atEnd() && !this.check("RBRACE")) {
                const before = this.pos;
                stmts.push(this.parseStmt());
                if (this.check("RBRACE")) {
                    break;
                }
                if (this.isSep()) {
                    this.skipSeps();
                }
                else if (!this.atEnd()) {
                    this.addError("E2001", this.peek().span, "Expected newline, ';', or '}' after statement", "Put each statement on its own line or separate with `;`.", "newline, ';', or '}'", tokenKindLabel(this.peek().kind));
                    this.syncToStmt();
                }
                if (this.pos === before && !this.atEnd()) {
                    this.advance();
                }
            }
            const closeTok = this.expect("RBRACE", "E2002", "Unclosed block `{ ... }`", "Add closing `}` to terminate this block.");
            return {
                kind: "BlockExpr",
                stmts,
                span: mergeSpan(startSpan, closeTok?.span ?? this.previous().span),
            };
        }
        finally {
            this.leaveDepth();
        }
    }
    parseStmt() {
        switch (this.peek().kind) {
            case "KW_LET":
                return this.parseLetStmt();
            case "KW_MUT":
                return this.parseMutStmt();
            case "KW_FOR":
                return this.parseForStmt();
            case "KW_WHILE":
                return this.parseWhileStmt();
            case "KW_RET":
                return this.parseRetStmt();
            case "KW_BREAK": {
                const tok = this.advance();
                return { kind: "BreakStmt", span: tok.span };
            }
            case "KW_CONTINUE": {
                const tok = this.advance();
                return { kind: "ContinueStmt", span: tok.span };
            }
            default:
                return this.parseAssignOrExprStmt();
        }
    }
    parseLetStmt() {
        const startTok = this.advance(); // KW_LET
        const nameTok = this.expect("IDENT", "E2001", "Expected variable name after `let`", "Variable names start with `[a-z_]`.");
        let typeAnn = null;
        if (this.check("COLON")) {
            this.advance();
            typeAnn = this.parseTypeExpr();
        }
        this.expect("EQ", "E2001", "Expected '=' in `let` binding", "Initialize every variable at declaration, e.g. `let x = 1`.");
        const value = this.parseExpr(true);
        return {
            kind: "LetStmt",
            name: nameTok?.lexeme ?? "<error>",
            typeAnn,
            value,
            span: mergeSpan(startTok.span, value.span),
        };
    }
    parseMutStmt() {
        const startTok = this.advance(); // KW_MUT
        const nameTok = this.expect("IDENT", "E2001", "Expected variable name after `mut`", "Mutable bindings use `mut name = value`.");
        let typeAnn = null;
        if (this.check("COLON")) {
            this.advance();
            typeAnn = this.parseTypeExpr();
        }
        this.expect("EQ", "E2001", "Expected '=' in `mut` binding", "Initialize mutable bindings, e.g. `mut count = 0`.");
        const value = this.parseExpr(true);
        return {
            kind: "MutStmt",
            name: nameTok?.lexeme ?? "<error>",
            typeAnn,
            value,
            span: mergeSpan(startTok.span, value.span),
        };
    }
    parseForStmt() {
        const startTok = this.advance(); // KW_FOR
        const bindTok = this.expect("IDENT", "E2001", "Expected loop variable name after `for`", "Write `for item in items { ... }`.");
        this.expect("KW_IN", "E2001", "Expected `in` after `for` loop variable", "Write `for item in collection { ... }`.");
        const iterable = this.parseExpr(false);
        const body = this.parseBlock();
        return {
            kind: "ForStmt",
            binding: bindTok?.lexeme ?? "<error>",
            iterable,
            body,
            span: mergeSpan(startTok.span, body.span),
        };
    }
    parseWhileStmt() {
        const startTok = this.advance(); // KW_WHILE
        const condition = this.parseExpr(false);
        const body = this.parseBlock();
        return {
            kind: "WhileStmt",
            condition,
            body,
            span: mergeSpan(startTok.span, body.span),
        };
    }
    parseRetStmt() {
        const startTok = this.advance(); // KW_RET
        const next = this.peek();
        if (this.atEnd() ||
            this.isSep() ||
            this.check("RBRACE") ||
            next.hadNewlineBefore) {
            return { kind: "RetStmt", value: null, span: startTok.span };
        }
        const value = this.parseExpr(true);
        return {
            kind: "RetStmt",
            value,
            span: mergeSpan(startTok.span, value.span),
        };
    }
    parseAssignOrExprStmt() {
        // LL(2): IDENT followed by an assignment operator
        if (this.check("IDENT")) {
            const assignOp = ASSIGN_OPS.get(this.peek(1).kind);
            if (assignOp !== undefined) {
                const targetTok = this.advance();
                this.advance();
                const value = this.parseExpr(true);
                return {
                    kind: "AssignStmt",
                    target: targetTok.lexeme,
                    op: assignOp,
                    value,
                    span: mergeSpan(targetTok.span, value.span),
                };
            }
        }
        const expr = this.parseExpr(true);
        return {
            kind: "ExprStmt",
            expr,
            span: expr.span,
        };
    }
    parseExpr(allowBrace) {
        const span = this.peek().span;
        if (!this.enterDepth(span)) {
            return { kind: "ErrorExpr", span };
        }
        try {
            return this.parsePipe(allowBrace);
        }
        finally {
            this.leaveDepth();
        }
    }
    parsePipe(allowBrace) {
        let left = this.parseOr(allowBrace);
        while (this.check("PIPE")) {
            this.advance();
            const right = this.parseOr(allowBrace);
            left = {
                kind: "PipeExpr",
                left,
                right,
                span: mergeSpan(left.span, right.span),
            };
        }
        return left;
    }
    parseOr(allowBrace) {
        let left = this.parseAnd(allowBrace);
        while (this.check("KW_OR")) {
            this.advance();
            const right = this.parseAnd(allowBrace);
            left = {
                kind: "BinaryExpr",
                op: "or",
                left,
                right,
                span: mergeSpan(left.span, right.span),
            };
        }
        return left;
    }
    parseAnd(allowBrace) {
        let left = this.parseEq(allowBrace);
        while (this.check("KW_AND")) {
            this.advance();
            const right = this.parseEq(allowBrace);
            left = {
                kind: "BinaryExpr",
                op: "and",
                left,
                right,
                span: mergeSpan(left.span, right.span),
            };
        }
        return left;
    }
    parseEq(allowBrace) {
        let left = this.parseCmp(allowBrace);
        while (this.check("EQ_EQ") || this.check("BANG_EQ")) {
            const op = this.advance().kind === "EQ_EQ" ? "==" : "!=";
            const right = this.parseCmp(allowBrace);
            left = {
                kind: "BinaryExpr",
                op,
                left,
                right,
                span: mergeSpan(left.span, right.span),
            };
        }
        return left;
    }
    parseCmp(allowBrace) {
        let left = this.parseRange(allowBrace);
        while (this.check("LT") ||
            this.check("LT_EQ") ||
            this.check("GT") ||
            this.check("GT_EQ")) {
            const tok = this.advance();
            const op = tok.kind === "LT"
                ? "<"
                : tok.kind === "LT_EQ"
                    ? "<="
                    : tok.kind === "GT"
                        ? ">"
                        : ">=";
            const right = this.parseRange(allowBrace);
            left = {
                kind: "BinaryExpr",
                op,
                left,
                right,
                span: mergeSpan(left.span, right.span),
            };
        }
        return left;
    }
    parseRange(allowBrace) {
        const start = this.parseAdd(allowBrace);
        if (this.check("DOT_DOT") || this.check("DOT_DOT_EQ")) {
            const inclusive = this.advance().kind === "DOT_DOT_EQ";
            const end = this.parseAdd(allowBrace);
            return {
                kind: "RangeExpr",
                inclusive,
                start,
                end,
                span: mergeSpan(start.span, end.span),
            };
        }
        return start;
    }
    parseAdd(allowBrace) {
        let left = this.parseMul(allowBrace);
        while (this.check("PLUS") || this.check("MINUS")) {
            const op = this.advance().kind === "PLUS" ? "+" : "-";
            const right = this.parseMul(allowBrace);
            left = {
                kind: "BinaryExpr",
                op,
                left,
                right,
                span: mergeSpan(left.span, right.span),
            };
        }
        return left;
    }
    parseMul(allowBrace) {
        let left = this.parseUnary(allowBrace);
        while (this.check("STAR") ||
            this.check("SLASH") ||
            this.check("KW_DIV") ||
            this.check("PERCENT")) {
            const tok = this.advance();
            const op = tok.kind === "STAR"
                ? "*"
                : tok.kind === "SLASH"
                    ? "/"
                    : tok.kind === "KW_DIV"
                        ? "div"
                        : "%";
            const right = this.parseUnary(allowBrace);
            left = {
                kind: "BinaryExpr",
                op,
                left,
                right,
                span: mergeSpan(left.span, right.span),
            };
        }
        return left;
    }
    parseUnary(allowBrace) {
        if (this.check("MINUS") || this.check("KW_NOT")) {
            const opTok = this.advance();
            const operand = this.parseUnary(allowBrace);
            return {
                kind: "UnaryExpr",
                op: opTok.kind === "MINUS" ? "-" : "not",
                operand,
                span: mergeSpan(opTok.span, operand.span),
            };
        }
        return this.parsePostfix(allowBrace);
    }
    parsePostfix(allowBrace) {
        let expr = this.parsePrimary(allowBrace);
        while (!this.atEnd()) {
            if (this.check("LPAREN") && !this.peek().hadNewlineBefore) {
                this.advance();
                const args = this.parseArgList();
                const closeParen = this.expect("RPAREN", "E2002", "Unclosed '(' in call expression", "Add closing `)` after call arguments.");
                expr = {
                    kind: "CallExpr",
                    callee: expr,
                    args,
                    span: mergeSpan(expr.span, closeParen?.span ?? this.previous().span),
                };
                continue;
            }
            if (this.check("DOT")) {
                this.advance();
                const memberTok = this.expect("IDENT", "E2001", "Expected field or method name after '.'", "Use `.field` or `.method(...)`.");
                expr = {
                    kind: "MemberExpr",
                    object: expr,
                    member: memberTok?.lexeme ?? "<error>",
                    span: mergeSpan(expr.span, memberTok?.span ?? this.previous().span),
                };
                continue;
            }
            if (this.check("QUESTION")) {
                const qTok = this.advance();
                expr = {
                    kind: "TryExpr",
                    expr,
                    span: mergeSpan(expr.span, qTok.span),
                };
                continue;
            }
            if (this.check("KW_WITH")) {
                this.advance();
                this.expect("LPAREN", "E2001", "Expected '(' after `with`", "Immutable struct updates use `item with (field: new_value)`.");
                const updates = this.parseNamedArgList();
                const closeParen = this.expect("RPAREN", "E2002", "Unclosed '(' in `with (...)` update", "Add closing `)` after updated fields.");
                expr = {
                    kind: "WithExpr",
                    target: expr,
                    updates,
                    span: mergeSpan(expr.span, closeParen?.span ?? this.previous().span),
                };
                continue;
            }
            break;
        }
        return expr;
    }
    parseArgList() {
        const args = [];
        while (!this.atEnd() && !this.check("RPAREN")) {
            const before = this.pos;
            // LL(2): IDENT ':' Expr -> Named argument
            if (this.check("IDENT") && this.peek(1).kind === "COLON") {
                const nameTok = this.advance();
                this.advance(); // ':'
                const value = this.parseExpr(true);
                args.push({
                    name: nameTok.lexeme,
                    value,
                    span: mergeSpan(nameTok.span, value.span),
                });
            }
            else {
                const value = this.parseExpr(true);
                args.push({ name: null, value, span: value.span });
            }
            if (this.check("COMMA")) {
                this.advance();
            }
            else if (!this.check("RPAREN")) {
                this.addError("E2001", this.peek().span, "Expected ',' or ')' in argument list", "Separate call arguments with commas.", "',' or ')'", tokenKindLabel(this.peek().kind));
                break;
            }
            if (this.pos === before && !this.atEnd()) {
                this.advance();
            }
        }
        return args;
    }
    parseNamedArgList() {
        const args = [];
        while (!this.atEnd() && !this.check("RPAREN")) {
            const before = this.pos;
            const nameTok = this.expect("IDENT", "E2001", "Expected field name in `with (...)` update", "Use `field: value` inside `with (...)`.");
            this.expect("COLON", "E2001", "Expected ':' after field name in `with (...)`", "Write `field: value`.");
            const value = this.parseExpr(true);
            args.push({
                name: nameTok?.lexeme ?? "<error>",
                value,
                span: mergeSpan(nameTok?.span ?? value.span, value.span),
            });
            if (this.check("COMMA")) {
                this.advance();
            }
            else if (!this.check("RPAREN")) {
                this.addError("E2001", this.peek().span, "Expected ',' or ')' in `with (...)` update", "Separate field updates with commas.", "',' or ')'", tokenKindLabel(this.peek().kind));
                break;
            }
            if (this.pos === before && !this.atEnd()) {
                this.advance();
            }
        }
        return args;
    }
    parsePrimary(allowBrace) {
        const tok = this.peek();
        switch (tok.kind) {
            case "INT_LIT":
                this.advance();
                return {
                    kind: "IntLit",
                    value: typeof tok.value === "number" ? tok.value : 0,
                    span: tok.span,
                };
            case "FLOAT_LIT":
                this.advance();
                return {
                    kind: "FloatLit",
                    value: typeof tok.value === "number" ? tok.value : 0,
                    span: tok.span,
                };
            case "STR_LIT":
                this.advance();
                return {
                    kind: "StrLit",
                    value: typeof tok.value === "string" ? tok.value : "",
                    span: tok.span,
                };
            case "STR_START":
                return this.parseInterpStr();
            case "KW_TRUE":
            case "KW_FALSE":
                this.advance();
                return {
                    kind: "BoolLit",
                    value: tok.kind === "KW_TRUE",
                    span: tok.span,
                };
            case "LPAREN": {
                const openTok = this.advance();
                if (this.check("RPAREN")) {
                    const closeTok = this.advance();
                    return { kind: "UnitLit", span: mergeSpan(openTok.span, closeTok.span) };
                }
                const inner = this.parseExpr(true);
                this.expect("RPAREN", "E2002", "Unclosed grouping '('", "Add matching `)` around expression.");
                return inner;
            }
            case "LBRACKET":
                return this.parseListLit();
            case "HASH_LBRACE":
                return this.parseMapLit();
            case "KW_FN":
                return this.parseLambdaExpr();
            case "KW_IF":
                return this.parseIfExpr();
            case "KW_MATCH":
                return this.parseMatchExpr();
            case "LBRACE": {
                if (!allowBrace) {
                    this.addError("E2001", tok.span, "Unexpected '{' in header expression", "Wrap block expressions in `(...)` if used inside `if`/`while`/`for`/`match` headers.", "expression", "'{'");
                    return { kind: "ErrorExpr", span: tok.span };
                }
                return this.parseBlock();
            }
            case "IDENT":
            case "UPPER_IDENT":
                this.advance();
                return { kind: "IdentExpr", name: tok.lexeme, span: tok.span };
            default: {
                this.addError("E2001", tok.span, `Unexpected ${tokenKindLabel(tok.kind)} in expression`, "Expected a literal, identifier, call, `if`, `match`, list, or map.", "expression", tok.lexeme.length > 0 ? `'${tok.lexeme}'` : tokenKindLabel(tok.kind));
                if (!this.atEnd() && !this.isSep() && !this.check("RBRACE") && !this.check("RPAREN")) {
                    this.advance();
                }
                return { kind: "ErrorExpr", span: tok.span };
            }
        }
    }
    parseInterpStr() {
        const startTok = this.advance(); // STR_START
        const parts = [typeof startTok.value === "string" ? startTok.value : ""];
        const exprs = [];
        let endSpan = startTok.span;
        while (!this.atEnd()) {
            const before = this.pos;
            exprs.push(this.parseExpr(true));
            if (this.check("STR_MID")) {
                const mid = this.advance();
                parts.push(typeof mid.value === "string" ? mid.value : "");
                endSpan = mid.span;
                continue;
            }
            if (this.check("STR_END")) {
                const endTok = this.advance();
                parts.push(typeof endTok.value === "string" ? endTok.value : "");
                endSpan = endTok.span;
                break;
            }
            this.addError("E1002", this.peek().span, "Malformed interpolated string expression", "Ensure each `{expr}` inside a string closes cleanly with `}`.", "'}' inside string", tokenKindLabel(this.peek().kind));
            break;
            if (this.pos === before && !this.atEnd()) {
                this.advance();
            }
        }
        return {
            kind: "InterpStrExpr",
            parts,
            exprs,
            span: mergeSpan(startTok.span, endSpan),
        };
    }
    parseListLit() {
        const openTok = this.advance(); // '['
        const elements = [];
        while (!this.atEnd() && !this.check("RBRACKET")) {
            const before = this.pos;
            elements.push(this.parseExpr(true));
            if (this.check("COMMA")) {
                this.advance();
            }
            else if (!this.check("RBRACKET")) {
                this.addError("E2001", this.peek().span, "Expected ',' or ']' in list literal", "Separate list items with commas.", "',' or ']'", tokenKindLabel(this.peek().kind));
                break;
            }
            if (this.pos === before && !this.atEnd()) {
                this.advance();
            }
        }
        const closeTok = this.expect("RBRACKET", "E2002", "Unclosed list literal '['", "Add closing `]` after list elements.");
        return {
            kind: "ListLit",
            elements,
            span: mergeSpan(openTok.span, closeTok?.span ?? this.previous().span),
        };
    }
    parseMapLit() {
        const openTok = this.advance(); // '#{'
        const entries = [];
        this.skipSeps();
        while (!this.atEnd() && !this.check("RBRACE")) {
            const before = this.pos;
            const key = this.parseExpr(true);
            this.expect("COLON", "E2001", "Expected ':' between map key and value", 'Map entries use `#{"key": value}` syntax.');
            const value = this.parseExpr(true);
            entries.push({ key, value, span: mergeSpan(key.span, value.span) });
            this.skipSeps();
            if (this.check("COMMA")) {
                this.advance();
                this.skipSeps();
            }
            else if (!this.check("RBRACE")) {
                this.addError("E2001", this.peek().span, "Expected ',' or '}' in map literal", "Separate map entries with commas.", "',' or '}'", tokenKindLabel(this.peek().kind));
                break;
            }
            if (this.pos === before && !this.atEnd()) {
                this.advance();
            }
        }
        const closeTok = this.expect("RBRACE", "E2002", "Unclosed map literal `#{`", "Add closing `}` to terminate map literal.");
        return {
            kind: "MapLit",
            entries,
            span: mergeSpan(openTok.span, closeTok?.span ?? this.previous().span),
        };
    }
    parseLambdaExpr() {
        const startTok = this.advance(); // KW_FN
        this.expect("LPAREN", "E2001", "Expected '(' in lambda expression", "Lambdas use `fn(x) => x * 2` syntax.");
        const params = [];
        while (!this.atEnd() && !this.check("RPAREN")) {
            const before = this.pos;
            const pName = this.expect("IDENT", "E2001", "Expected lambda parameter name", "Lambda parameters start with `[a-z_]`.");
            let typeAnn = null;
            if (this.check("COLON")) {
                this.advance();
                typeAnn = this.parseTypeExpr();
            }
            const endSpan = typeAnn?.span ?? pName?.span ?? this.previous().span;
            params.push({
                name: pName?.lexeme ?? "<error>",
                typeAnn,
                span: mergeSpan(pName?.span ?? endSpan, endSpan),
            });
            if (this.check("COMMA")) {
                this.advance();
            }
            else if (!this.check("RPAREN")) {
                this.addError("E2001", this.peek().span, "Expected ',' or ')' in lambda parameter list", "Separate lambda parameters with commas.", "',' or ')'", tokenKindLabel(this.peek().kind));
                break;
            }
            if (this.pos === before && !this.atEnd()) {
                this.advance();
            }
        }
        this.expect("RPAREN", "E2002", "Unclosed '(' in lambda", "Add `)`.");
        let returnType = null;
        if (this.check("ARROW")) {
            this.advance();
            returnType = this.parseTypeExpr();
        }
        const isIo = this.parseIoEffect();
        this.expect("FAT_ARROW", "E2001", "Expected '=>' before lambda body", "Use `fn(x) => expr` or `fn(x) => { ... }`.");
        const body = this.check("LBRACE") ? this.parseBlock() : this.parseExpr(true);
        return {
            kind: "LambdaExpr",
            params,
            returnType,
            isIo,
            body,
            span: mergeSpan(startTok.span, body.span),
        };
    }
    parseIfExpr() {
        const startTok = this.advance(); // KW_IF
        const condition = this.parseExpr(false);
        const thenBranch = this.parseBlock();
        let elseBranch = null;
        let endSpan = thenBranch.span;
        if (this.check("KW_ELSE")) {
            this.advance();
            if (this.check("KW_IF")) {
                const elifExpr = this.parseIfExpr();
                elseBranch = elifExpr;
                endSpan = elifExpr.span;
            }
            else {
                const block = this.parseBlock();
                elseBranch = block;
                endSpan = block.span;
            }
        }
        return {
            kind: "IfExpr",
            condition,
            thenBranch,
            elseBranch: elseBranch,
            span: mergeSpan(startTok.span, endSpan),
        };
    }
    parseMatchExpr() {
        const startTok = this.advance(); // KW_MATCH
        const scrutinee = this.parseExpr(false);
        this.expect("LBRACE", "E2001", "Expected '{' to start match arms", "Write `match value { Pattern => expr }`.");
        const arms = [];
        this.skipSeps();
        while (!this.atEnd() && !this.check("RBRACE")) {
            const before = this.pos;
            arms.push(this.parseMatchArm());
            if (this.check("COMMA")) {
                this.advance();
                this.skipSeps();
            }
            else if (this.isSep()) {
                this.skipSeps();
            }
            else if (this.check("RBRACE")) {
                break;
            }
            else {
                this.addError("E2001", this.peek().span, "Expected ',', newline, or '}' after match arm", "Separate match arms with commas or newlines.", "',' or newline", tokenKindLabel(this.peek().kind));
                this.syncToMatchArm();
            }
            if (this.pos === before && !this.atEnd()) {
                this.advance();
            }
        }
        const closeTok = this.expect("RBRACE", "E2002", "Unclosed `match` block `{ ... }`", "Add closing `}` after match arms.");
        return {
            kind: "MatchExpr",
            scrutinee,
            arms,
            span: mergeSpan(startTok.span, closeTok?.span ?? this.previous().span),
        };
    }
    parseMatchArm() {
        const pattern = this.parsePattern();
        let guard = null;
        if (this.check("KW_IF")) {
            this.advance();
            guard = this.parseExpr(true);
        }
        this.expect("FAT_ARROW", "E2001", "Expected '=>' after match pattern", "Match arms use `Pattern => expr` or `Pattern if cond => expr`.");
        const body = this.parseExpr(true);
        return {
            pattern,
            guard,
            body,
            span: mergeSpan(pattern.span, body.span),
        };
    }
    parsePattern() {
        const tok = this.peek();
        if (!this.enterDepth(tok.span)) {
            return { kind: "WildcardPattern", span: tok.span };
        }
        try {
            if (tok.kind === "IDENT" && tok.lexeme === "_") {
                this.advance();
                return { kind: "WildcardPattern", span: tok.span };
            }
            if (tok.kind === "INT_LIT") {
                this.advance();
                return {
                    kind: "LiteralPattern",
                    litKind: "Int",
                    value: typeof tok.value === "number" ? tok.value : 0,
                    span: tok.span,
                };
            }
            if (tok.kind === "FLOAT_LIT") {
                this.advance();
                return {
                    kind: "LiteralPattern",
                    litKind: "Float",
                    value: typeof tok.value === "number" ? tok.value : 0,
                    span: tok.span,
                };
            }
            if (tok.kind === "MINUS") {
                const minusTok = this.advance();
                const numTok = this.peek();
                if (numTok.kind === "INT_LIT" || numTok.kind === "FLOAT_LIT") {
                    this.advance();
                    const numVal = typeof numTok.value === "number" ? -numTok.value : 0;
                    return {
                        kind: "LiteralPattern",
                        litKind: numTok.kind === "INT_LIT" ? "Int" : "Float",
                        value: numVal,
                        span: mergeSpan(minusTok.span, numTok.span),
                    };
                }
                this.addError("E2003", numTok.span, "Expected numeric literal after '-' in pattern", "Negative patterns only support integer or float literals.", "number literal", tokenKindLabel(numTok.kind));
                return { kind: "WildcardPattern", span: minusTok.span };
            }
            if (tok.kind === "STR_LIT") {
                this.advance();
                return {
                    kind: "LiteralPattern",
                    litKind: "Str",
                    value: typeof tok.value === "string" ? tok.value : "",
                    span: tok.span,
                };
            }
            if (tok.kind === "KW_TRUE" || tok.kind === "KW_FALSE") {
                this.advance();
                return {
                    kind: "LiteralPattern",
                    litKind: "Bool",
                    value: tok.kind === "KW_TRUE",
                    span: tok.span,
                };
            }
            if (tok.kind === "UPPER_IDENT") {
                this.advance();
                const args = [];
                let endSpan = tok.span;
                if (this.check("LPAREN")) {
                    this.advance();
                    while (!this.atEnd() && !this.check("RPAREN")) {
                        const before = this.pos;
                        // LL(2): IDENT ':' Pattern -> named field pattern
                        if (this.check("IDENT") && this.peek(1).kind === "COLON") {
                            const fieldTok = this.advance();
                            this.advance();
                            const pat = this.parsePattern();
                            args.push({
                                name: fieldTok.lexeme,
                                pattern: pat,
                                span: mergeSpan(fieldTok.span, pat.span),
                            });
                        }
                        else {
                            const pat = this.parsePattern();
                            args.push({ name: null, pattern: pat, span: pat.span });
                        }
                        if (this.check("COMMA")) {
                            this.advance();
                        }
                        else if (!this.check("RPAREN")) {
                            this.addError("E2003", this.peek().span, "Expected ',' or ')' in constructor pattern", "Separate pattern fields with commas.", "',' or ')'", tokenKindLabel(this.peek().kind));
                            break;
                        }
                        if (this.pos === before && !this.atEnd()) {
                            this.advance();
                        }
                    }
                    const closeParen = this.expect("RPAREN", "E2002", "Unclosed '(' in constructor pattern", "Add closing `)` after pattern fields.");
                    endSpan = closeParen?.span ?? this.previous().span;
                }
                return {
                    kind: "ConstructorPattern",
                    name: tok.lexeme,
                    args,
                    span: mergeSpan(tok.span, endSpan),
                };
            }
            if (tok.kind === "IDENT") {
                this.advance();
                return { kind: "IdentPattern", name: tok.lexeme, span: tok.span };
            }
            this.addError("E2003", tok.span, `Invalid match pattern starting with ${tokenKindLabel(tok.kind)}`, "Patterns can be `_`, literals, variable names, or constructors like `Ok(v)` / `User(id: i)`.", "pattern", tok.lexeme.length > 0 ? `'${tok.lexeme}'` : tokenKindLabel(tok.kind));
            if (!this.atEnd() && !this.check("FAT_ARROW") && !this.check("RBRACE")) {
                this.advance();
            }
            return { kind: "WildcardPattern", span: tok.span };
        }
        finally {
            this.leaveDepth();
        }
    }
}
export function parseTokens(tokens, file = "<input>", lexDiagnostics = []) {
    const parser = new Parser(tokens, file, lexDiagnostics);
    const program = parser.parseProgram();
    return { program, diagnostics: parser.getDiagnostics() };
}
export function parse(source, file = "<input>") {
    const { tokens, diagnostics } = lex(source, file);
    return parseTokens(tokens, file, diagnostics);
}
//# sourceMappingURL=parser.js.map