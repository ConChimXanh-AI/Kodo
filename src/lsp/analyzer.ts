import { formatSource } from "../cli/fmt.js";
import type { Diagnostic, Span } from "../diagnostics/diagnostic.js";
import { lex } from "../lexer/lexer.js";
import { KEYWORDS, type Token } from "../lexer/tokens.js";
import type {
  BlockExpr,
  CallArg,
  EnumDecl,
  Expr,
  FnDecl,
  LambdaExpr,
  MatchArm,
  Pattern,
  Program,
  Stmt,
  StructDecl,
  TypeAliasDecl,
  TypeExpr,
} from "../parser/ast.js";
import {
  FIXED_STDLIB_METHODS,
  getNamespaceMethodNames,
  STDLIB_NAMESPACES,
} from "../stdlib/catalog.js";
import { checkSource } from "../typecheck/checker.js";
import {
  T_BOOL,
  T_FLOAT,
  T_INT,
  T_JSON,
  T_STR,
  T_UNIT,
  T_UNKNOWN,
  type CheckedInfo,
  type Type,
  typeToString,
} from "../typecheck/types.js";
import {
  CompletionItemKind,
  type CompletionKindValue,
  type LspCompletionItem,
  type LspDiagnostic,
  type LspHover,
  type LspLocation,
  type LspPosition,
  type LspRange,
  type LspTextEdit,
  type LspWorkspaceEdit,
  rangeContainsPosition,
  spanToLspRange,
} from "./protocol.js";

export type SymbolCategory =
  | "function"
  | "struct"
  | "field"
  | "enum"
  | "variant"
  | "typeAlias"
  | "topLet"
  | "param"
  | "let"
  | "mut"
  | "forBinding"
  | "patternBinding";

export interface SymbolRecord {
  readonly id: string;
  readonly name: string;
  readonly category: SymbolCategory;
  readonly isUpper: boolean;
  readonly signature: string;
  readonly type: Type;
  readonly defRange: LspRange;
  readonly scopeRange: LspRange;
  readonly refs: LspRange[];
}

export interface RefHit {
  readonly range: LspRange;
  readonly symbol: SymbolRecord;
}

export interface ExprHoverEntry {
  readonly range: LspRange;
  readonly markdown: string;
  readonly sizeScore: number;
}

export interface AnalyzedDocument {
  readonly uri: string;
  readonly fileLabel: string;
  readonly text: string;
  readonly version: number;
  readonly tokens: readonly Token[];
  readonly program: Program;
  readonly info: CheckedInfo;
  readonly rawDiagnostics: readonly Diagnostic[];
  readonly lspDiagnostics: readonly LspDiagnostic[];
  readonly symbols: readonly SymbolRecord[];
  readonly symMap: ReadonlyMap<string, SymbolRecord>;
  readonly refHits: readonly RefHit[];
  readonly exprHovers: readonly ExprHoverEntry[];
}

const BUILTIN_TYPES = new Set<string>([
  "Int",
  "Float",
  "Str",
  "Bool",
  "Unit",
  "JsonVal",
  "List",
  "Map",
  "Option",
  "Result",
  "Entry",
]);

const BUILTIN_CTORS = new Set<string>(["Some", "None", "Ok", "Err"]);

const POLYMORPHIC_SIGNATURES: Readonly<Record<string, Readonly<Record<string, string>>>> = {
  List: {
    len: "fn List.len(xs: List[T]) -> Int",
    is_empty: "fn List.is_empty(xs: List[T]) -> Bool",
    get: "fn List.get(xs: List[T], index: Int) -> Option[T]",
    first: "fn List.first(xs: List[T]) -> Option[T]",
    last: "fn List.last(xs: List[T]) -> Option[T]",
    push: "fn List.push(xs: List[T], item: T) -> List[T]",
    concat: "fn List.concat(xs: List[T], ys: List[T]) -> List[T]",
    reverse: "fn List.reverse(xs: List[T]) -> List[T]",
    take: "fn List.take(xs: List[T], n: Int) -> List[T]",
    drop: "fn List.drop(xs: List[T], n: Int) -> List[T]",
    contains: "fn List.contains(xs: List[T], item: T) -> Bool",
    unique: "fn List.unique(xs: List[T]) -> List[T]",
    filter: "fn List.filter(xs: List[T], pred: fn(T) -> Bool) -> List[T]",
    map: "fn List.map(xs: List[T], f: fn(T) -> U) -> List[U]",
    flat_map: "fn List.flat_map(xs: List[T], f: fn(T) -> List[U]) -> List[U]",
    fold: "fn List.fold(xs: List[T], init: U, f: fn(U, T) -> U) -> U",
    find: "fn List.find(xs: List[T], pred: fn(T) -> Bool) -> Option[T]",
    any: "fn List.any(xs: List[T], pred: fn(T) -> Bool) -> Bool",
    all: "fn List.all(xs: List[T], pred: fn(T) -> Bool) -> Bool",
    sort_by: "fn List.sort_by(xs: List[T], key: fn(T) -> K) -> List[T]",
    sum: "fn List.sum(xs: List[Int]) -> Int",
    sum_float: "fn List.sum_float(xs: List[Float]) -> Float",
  },
  Map: {
    len: "fn Map.len(m: Map[K, V]) -> Int",
    is_empty: "fn Map.is_empty(m: Map[K, V]) -> Bool",
    get: "fn Map.get(m: Map[K, V], key: K) -> Option[V]",
    set: "fn Map.set(m: Map[K, V], key: K, val: V) -> Map[K, V]",
    remove: "fn Map.remove(m: Map[K, V], key: K) -> Map[K, V]",
    has: "fn Map.has(m: Map[K, V], key: K) -> Bool",
    keys: "fn Map.keys(m: Map[K, V]) -> List[K]",
    values: "fn Map.values(m: Map[K, V]) -> List[V]",
    entries: "fn Map.entries(m: Map[K, V]) -> List[Entry[K, V]]",
    merge: "fn Map.merge(a: Map[K, V], b: Map[K, V]) -> Map[K, V]",
  },
  Result: {
    is_ok: "fn Result.is_ok(r: Result[T, E]) -> Bool",
    is_err: "fn Result.is_err(r: Result[T, E]) -> Bool",
    unwrap_or: "fn Result.unwrap_or(r: Result[T, E], fallback: T) -> T",
    unwrap_or_else: "fn Result.unwrap_or_else(r: Result[T, E], f: fn(E) -> T) -> T",
    map: "fn Result.map(r: Result[T, E], f: fn(T) -> U) -> Result[U, E]",
    map_err: "fn Result.map_err(r: Result[T, E], f: fn(E) -> F) -> Result[T, F]",
    and_then: "fn Result.and_then(r: Result[T, E], f: fn(T) -> Result[U, E]) -> Result[U, E]",
    to_option: "fn Result.to_option(r: Result[T, E]) -> Option[T]",
  },
  Option: {
    is_some: "fn Option.is_some(o: Option[T]) -> Bool",
    is_none: "fn Option.is_none(o: Option[T]) -> Bool",
    unwrap_or: "fn Option.unwrap_or(o: Option[T], fallback: T) -> T",
    map: "fn Option.map(o: Option[T], f: fn(T) -> U) -> Option[U]",
    and_then: "fn Option.and_then(o: Option[T], f: fn(T) -> Option[U]) -> Option[U]",
    ok_or: "fn Option.ok_or(o: Option[T], err: E) -> Result[T, E]",
  },
};

export function describeStdlibMethod(ns: string, method: string): string | null {
  const fixedList = FIXED_STDLIB_METHODS[ns];
  const fixed = fixedList?.find((m) => m.name === method);
  if (fixed !== undefined) {
    const ps = fixed.params.map(typeToString).join(", ");
    const io = fixed.isIo ? " !io" : "";
    return `fn ${ns}.${method}(${ps}) -> ${typeToString(fixed.returnType)}${io}`;
  }
  return POLYMORPHIC_SIGNATURES[ns]?.[method] ?? null;
}

class LexicalScope {
  private readonly bindings = new Map<string, SymbolRecord>();
  public readonly parent: LexicalScope | null;

  constructor(parent: LexicalScope | null) {
    this.parent = parent;
  }

  public define(name: string, sym: SymbolRecord): void {
    this.bindings.set(name, sym);
  }

  public lookup(name: string): SymbolRecord | null {
    const local = this.bindings.get(name);
    if (local !== undefined) return local;
    return this.parent !== null ? this.parent.lookup(name) : null;
  }
}

function rangeKey(r: LspRange): string {
  return `${r.start.line}:${r.start.character}-${r.end.line}:${r.end.character}`;
}

function spanContainsToken(outer: Span, tokSpan: Span): boolean {
  if (tokSpan.line < outer.line || tokSpan.endLine > outer.endLine) return false;
  if (tokSpan.line === outer.line && tokSpan.col < outer.col) return false;
  if (tokSpan.endLine === outer.endLine && tokSpan.endCol > outer.endCol) return false;
  return true;
}

function findNameRangeInSpan(
  tokens: readonly Token[],
  name: string,
  outer: Span,
  preferLast = false,
): LspRange {
  const matches: Token[] = [];
  for (const tok of tokens) {
    if ((tok.kind === "IDENT" || tok.kind === "UPPER_IDENT") && tok.lexeme === name) {
      if (spanContainsToken(outer, tok.span)) {
        matches.push(tok);
        if (!preferLast) break;
      }
    }
  }
  const picked = preferLast ? matches[matches.length - 1] : matches[0];
  if (picked !== undefined) {
    return spanToLspRange(picked.span);
  }
  return spanToLspRange(outer);
}

function formatDiagnosticForLsp(d: Diagnostic): LspDiagnostic {
  const parts = [d.message];
  if (d.hint.trim().length > 0) {
    parts.push(`Hint: ${d.hint.trim()}`);
  }
  if (d.expected !== null && d.found !== null) {
    parts.push(`Expected: ${d.expected}, found: ${d.found}`);
  }
  return {
    range: spanToLspRange(d.span),
    severity: d.severity === "warning" ? 2 : 1,
    code: d.code,
    source: "kodo",
    message: parts.join("\n"),
  };
}

function resolveSimpleTypeExpr(te: TypeExpr, info: CheckedInfo): Type {
  if (te.kind === "UnitType") return T_UNIT;
  if (te.kind === "FnType") {
    return {
      kind: "Fn",
      params: te.params.map((p) => resolveSimpleTypeExpr(p, info)),
      returnType: resolveSimpleTypeExpr(te.returnType, info),
      isIo: te.isIo,
    };
  }
  switch (te.name) {
    case "Int":
      return T_INT;
    case "Float":
      return T_FLOAT;
    case "Str":
      return T_STR;
    case "Bool":
      return T_BOOL;
    case "Unit":
      return T_UNIT;
    case "JsonVal":
      return T_JSON;
    case "List":
      return {
        kind: "List",
        elem: te.typeArgs[0] !== undefined ? resolveSimpleTypeExpr(te.typeArgs[0], info) : T_UNKNOWN,
      };
    case "Map":
      return {
        kind: "Map",
        key: te.typeArgs[0] !== undefined ? resolveSimpleTypeExpr(te.typeArgs[0], info) : T_UNKNOWN,
        val: te.typeArgs[1] !== undefined ? resolveSimpleTypeExpr(te.typeArgs[1], info) : T_UNKNOWN,
      };
    case "Option":
      return {
        kind: "Option",
        inner: te.typeArgs[0] !== undefined ? resolveSimpleTypeExpr(te.typeArgs[0], info) : T_UNKNOWN,
      };
    case "Result":
      return {
        kind: "Result",
        ok: te.typeArgs[0] !== undefined ? resolveSimpleTypeExpr(te.typeArgs[0], info) : T_UNKNOWN,
        err: te.typeArgs[1] !== undefined ? resolveSimpleTypeExpr(te.typeArgs[1], info) : T_UNKNOWN,
      };
    default:
      if (info.structs.has(te.name)) return { kind: "Struct", name: te.name };
      if (info.enums.has(te.name)) return { kind: "Enum", name: te.name };
      return T_UNKNOWN;
  }
}

function formatTypeExprText(te: TypeExpr): string {
  if (te.kind === "UnitType") return "Unit";
  if (te.kind === "FnType") {
    const ps = te.params.map(formatTypeExprText).join(", ");
    const io = te.isIo ? " !io" : "";
    return `fn(${ps}) -> ${formatTypeExprText(te.returnType)}${io}`;
  }
  if (te.typeArgs.length === 0) return te.name;
  return `${te.name}[${te.typeArgs.map(formatTypeExprText).join(", ")}]`;
}

export function analyzeDocument(
  uri: string,
  fileLabel: string,
  text: string,
  version: number,
): AnalyzedDocument {
  const lexed = lex(text, fileLabel);
  const checked = checkSource(text, fileLabel);
  const { program, info, diagnostics } = checked;

  const symbols: SymbolRecord[] = [];
  const symMap = new Map<string, SymbolRecord>();
  const refHits: RefHit[] = [];
  const exprHovers: ExprHoverEntry[] = [];
  const fileRange = spanToLspRange(program.span);
  const rootScope = new LexicalScope(null);
  const typeSymbols = new Map<string, SymbolRecord>();
  const variantSymbols = new Map<string, SymbolRecord>();
  const fieldSymbols = new Map<string, SymbolRecord>();

  function addSymbol(sym: SymbolRecord): SymbolRecord {
    symbols.push(sym);
    symMap.set(sym.id, sym);
    recordRef(sym, sym.defRange);
    return sym;
  }

  function recordRef(sym: SymbolRecord, range: LspRange): void {
    const key = rangeKey(range);
    if (!sym.refs.some((r) => rangeKey(r) === key)) {
      sym.refs.push(range);
    }
    refHits.push({ range, symbol: sym });
  }

  function visitTypeExpr(te: TypeExpr | null): void {
    if (te === null || te.kind === "UnitType") return;
    if (te.kind === "FnType") {
      for (const p of te.params) visitTypeExpr(p);
      visitTypeExpr(te.returnType);
      return;
    }
    const target = typeSymbols.get(te.name);
    if (target !== undefined) {
      const r = findNameRangeInSpan(lexed.tokens, te.name, te.span, false);
      recordRef(target, r);
    }
    for (const arg of te.typeArgs) visitTypeExpr(arg);
  }

  // Pass 1: Register top-level declarations
  for (const decl of program.decls) {
    if (decl.kind === "StructDecl") {
      const sInfo = info.structs.get(decl.name);
      const fieldText = decl.fields
        .map((f) => `${f.name}: ${formatTypeExprText(f.typeAnn)}`)
        .join(", ");
      const sType: Type = { kind: "Struct", name: decl.name };
      const sym = addSymbol({
        id: `struct:${decl.name}`,
        name: decl.name,
        category: "struct",
        isUpper: true,
        signature: `struct ${decl.name} { ${fieldText} }`,
        type: sType,
        defRange: findNameRangeInSpan(lexed.tokens, decl.name, decl.span),
        scopeRange: fileRange,
        refs: [],
      });
      typeSymbols.set(decl.name, sym);

      for (const f of decl.fields) {
        const ft = sInfo?.fieldMap.get(f.name) ?? resolveSimpleTypeExpr(f.typeAnn, info);
        const fSym = addSymbol({
          id: `field:${decl.name}.${f.name}`,
          name: f.name,
          category: "field",
          isUpper: false,
          signature: `(field) ${decl.name}.${f.name}: ${typeToString(ft)}`,
          type: ft,
          defRange: findNameRangeInSpan(lexed.tokens, f.name, f.span),
          scopeRange: fileRange,
          refs: [],
        });
        fieldSymbols.set(`${decl.name}.${f.name}`, fSym);
      }
    } else if (decl.kind === "EnumDecl") {
      const eInfo = info.enums.get(decl.name);
      const varNames = decl.variants.map((v) => v.name).join(" | ");
      const eType: Type = { kind: "Enum", name: decl.name };
      const sym = addSymbol({
        id: `enum:${decl.name}`,
        name: decl.name,
        category: "enum",
        isUpper: true,
        signature: `enum ${decl.name} { ${varNames} }`,
        type: eType,
        defRange: findNameRangeInSpan(lexed.tokens, decl.name, decl.span),
        scopeRange: fileRange,
        refs: [],
      });
      typeSymbols.set(decl.name, sym);

      for (const v of decl.variants) {
        const vInfo = eInfo?.variantMap.get(v.name);
        const vFields = v.fields
          .map((f) => `${f.name}: ${formatTypeExprText(f.typeAnn)}`)
          .join(", ");
        const sig =
          v.fields.length > 0
            ? `(variant) ${decl.name}.${v.name}(${vFields}) -> ${decl.name}`
            : `(variant) ${decl.name}.${v.name}: ${decl.name}`;
        const vSym = addSymbol({
          id: `variant:${decl.name}.${v.name}`,
          name: v.name,
          category: "variant",
          isUpper: true,
          signature: sig,
          type: eType,
          defRange: findNameRangeInSpan(lexed.tokens, v.name, v.span),
          scopeRange: fileRange,
          refs: [],
        });
        variantSymbols.set(v.name, vSym);

        for (const f of v.fields) {
          const ft = vInfo?.fieldMap.get(f.name) ?? resolveSimpleTypeExpr(f.typeAnn, info);
          const fSym = addSymbol({
            id: `field:${v.name}.${f.name}`,
            name: f.name,
            category: "field",
            isUpper: false,
            signature: `(variant field) ${v.name}.${f.name}: ${typeToString(ft)}`,
            type: ft,
            defRange: findNameRangeInSpan(lexed.tokens, f.name, f.span),
            scopeRange: fileRange,
            refs: [],
          });
          fieldSymbols.set(`${v.name}.${f.name}`, fSym);
        }
      }
    } else if (decl.kind === "TypeAliasDecl") {
      const targetT = resolveSimpleTypeExpr(decl.target, info);
      const sym = addSymbol({
        id: `type:${decl.name}`,
        name: decl.name,
        category: "typeAlias",
        isUpper: true,
        signature: `type ${decl.name} = ${formatTypeExprText(decl.target)}`,
        type: targetT,
        defRange: findNameRangeInSpan(lexed.tokens, decl.name, decl.span),
        scopeRange: fileRange,
        refs: [],
      });
      typeSymbols.set(decl.name, sym);
    }
  }

  for (const decl of program.decls) {
    if (decl.kind === "FnDecl") {
      const fnInfo = info.functions.get(decl.name);
      const paramList = decl.params
        .map((p, idx) => {
          const pt = fnInfo?.params[idx]?.type ?? resolveSimpleTypeExpr(p.typeAnn, info);
          return `${p.name}: ${typeToString(pt)}`;
        })
        .join(", ");
      const retT =
        fnInfo?.returnType ??
        (decl.returnType !== null ? resolveSimpleTypeExpr(decl.returnType, info) : T_UNIT);
      const ioSuffix = decl.isIo ? " !io" : "";
      const fnType: Type = {
        kind: "Fn",
        params: fnInfo ? fnInfo.params.map((p) => p.type) : decl.params.map((p) => resolveSimpleTypeExpr(p.typeAnn, info)),
        returnType: retT,
        isIo: decl.isIo,
      };
      const sym = addSymbol({
        id: `fn:${decl.name}`,
        name: decl.name,
        category: "function",
        isUpper: false,
        signature: `fn ${decl.name}(${paramList}) -> ${typeToString(retT)}${ioSuffix}`,
        type: fnType,
        defRange: findNameRangeInSpan(lexed.tokens, decl.name, decl.span),
        scopeRange: fileRange,
        refs: [],
      });
      rootScope.define(decl.name, sym);
    } else if (decl.kind === "TopLetDecl") {
      const valT =
        info.exprTypes.get(decl.value) ??
        (decl.typeAnn !== null ? resolveSimpleTypeExpr(decl.typeAnn, info) : T_UNKNOWN);
      const sym = addSymbol({
        id: `toplet:${decl.name}`,
        name: decl.name,
        category: "topLet",
        isUpper: false,
        signature: `let ${decl.name}: ${typeToString(valT)}`,
        type: valT,
        defRange: findNameRangeInSpan(lexed.tokens, decl.name, decl.span),
        scopeRange: fileRange,
        refs: [],
      });
      rootScope.define(decl.name, sym);
    }
  }

  // Pass 2: Walk type annotations and function/declaration bodies
  function recordExprHover(span: Span, md: string): void {
    const range = spanToLspRange(span);
    const lines = Math.max(0, range.end.line - range.start.line);
    const chars = Math.max(1, range.end.character - range.start.character);
    exprHovers.push({
      range,
      markdown: md,
      sizeScore: lines * 10000 + chars,
    });
  }

  function bindPattern(pat: Pattern, expectedType: Type, scope: LexicalScope, armRange: LspRange): void {
    switch (pat.kind) {
      case "WildcardPattern":
      case "LiteralPattern":
        return;
      case "IdentPattern": {
        const vSym = variantSymbols.get(pat.name);
        if (vSym !== undefined) {
          recordRef(vSym, findNameRangeInSpan(lexed.tokens, pat.name, pat.span));
          return;
        }
        const defRange = findNameRangeInSpan(lexed.tokens, pat.name, pat.span);
        const sym = addSymbol({
          id: `pat:${pat.name}:${pat.span.line}:${pat.span.col}`,
          name: pat.name,
          category: "patternBinding",
          isUpper: false,
          signature: `(pattern) ${pat.name}: ${typeToString(expectedType)}`,
          type: expectedType,
          defRange,
          scopeRange: armRange,
          refs: [],
        });
        scope.define(pat.name, sym);
        return;
      }
      case "ConstructorPattern": {
        const ctorRange = findNameRangeInSpan(lexed.tokens, pat.name, pat.span);
        const vSym = variantSymbols.get(pat.name);
        const sSym = typeSymbols.get(pat.name);
        if (vSym !== undefined) recordRef(vSym, ctorRange);
        else if (sSym !== undefined) recordRef(sSym, ctorRange);

        if (pat.name === "Some" && pat.args[0] !== undefined) {
          const inner = expectedType.kind === "Option" ? expectedType.inner : T_UNKNOWN;
          bindPattern(pat.args[0].pattern, inner, scope, armRange);
          return;
        }
        if ((pat.name === "Ok" || pat.name === "Err") && pat.args[0] !== undefined) {
          const inner =
            expectedType.kind === "Result"
              ? pat.name === "Ok"
                ? expectedType.ok
                : expectedType.err
              : T_UNKNOWN;
          bindPattern(pat.args[0].pattern, inner, scope, armRange);
          return;
        }

        const enumName = info.variantToEnum.get(pat.name);
        if (enumName !== undefined) {
          const vInfo = info.enums.get(enumName)?.variantMap.get(pat.name);
          for (let i = 0; i < pat.args.length; i += 1) {
            const arg = pat.args[i];
            if (arg === undefined) continue;
            const fieldName = arg.name ?? vInfo?.fields[i]?.name;
            if (arg.name !== null) {
              const fSym = fieldSymbols.get(`${pat.name}.${arg.name}`);
              if (fSym !== undefined) {
                recordRef(fSym, findNameRangeInSpan(lexed.tokens, arg.name, arg.span));
              }
            }
            const ft = (fieldName !== undefined ? vInfo?.fieldMap.get(fieldName) : undefined) ?? T_UNKNOWN;
            bindPattern(arg.pattern, ft, scope, armRange);
          }
          return;
        }

        const sInfo = info.structs.get(pat.name);
        if (sInfo !== undefined) {
          for (let i = 0; i < pat.args.length; i += 1) {
            const arg = pat.args[i];
            if (arg === undefined) continue;
            const fieldName = arg.name ?? sInfo.fields[i]?.name;
            if (arg.name !== null) {
              const fSym = fieldSymbols.get(`${pat.name}.${arg.name}`);
              if (fSym !== undefined) {
                recordRef(fSym, findNameRangeInSpan(lexed.tokens, arg.name, arg.span));
              }
            }
            const ft = (fieldName !== undefined ? sInfo.fieldMap.get(fieldName) : undefined) ?? T_UNKNOWN;
            bindPattern(arg.pattern, ft, scope, armRange);
          }
        }
      }
    }
  }

  function visitConstructCallArgs(ownerName: string, args: readonly CallArg[], scope: LexicalScope): void {
    for (const arg of args) {
      if (arg.name !== null) {
        const fSym = fieldSymbols.get(`${ownerName}.${arg.name}`);
        if (fSym !== undefined) {
          recordRef(fSym, findNameRangeInSpan(lexed.tokens, arg.name, arg.span, false));
        }
      }
      visitExpr(arg.value, scope);
    }
  }

  function visitExpr(expr: Expr, scope: LexicalScope): void {
    const inferred = info.exprTypes.get(expr);
    if (inferred !== undefined && inferred.kind !== "Unknown") {
      recordExprHover(expr.span, `\`\`\`kodo\n${typeToString(inferred)}\n\`\`\``);
    }

    switch (expr.kind) {
      case "IntLit":
      case "FloatLit":
      case "StrLit":
      case "BoolLit":
      case "UnitLit":
      case "ErrorExpr":
        return;

      case "InterpStrExpr":
        for (const sub of expr.exprs) visitExpr(sub, scope);
        return;

      case "IdentExpr": {
        const found = scope.lookup(expr.name) ?? variantSymbols.get(expr.name) ?? null;
        if (found !== null) {
          recordRef(found, findNameRangeInSpan(lexed.tokens, expr.name, expr.span));
        }
        return;
      }

      case "ListLit":
        for (const el of expr.elements) visitExpr(el, scope);
        return;

      case "MapLit":
        for (const entry of expr.entries) {
          visitExpr(entry.key, scope);
          visitExpr(entry.value, scope);
        }
        return;

      case "LambdaExpr":
        visitLambda(expr, scope);
        return;

      case "IfExpr":
        visitExpr(expr.condition, scope);
        visitBlock(expr.thenBranch, scope);
        if (expr.elseBranch !== null) {
          if (expr.elseBranch.kind === "BlockExpr") visitBlock(expr.elseBranch, scope);
          else visitExpr(expr.elseBranch, scope);
        }
        return;

      case "MatchExpr": {
        visitExpr(expr.scrutinee, scope);
        const scrType = info.exprTypes.get(expr.scrutinee) ?? T_UNKNOWN;
        for (const arm of expr.arms) {
          visitMatchArm(arm, scrType, scope);
        }
        return;
      }

      case "BlockExpr":
        visitBlock(expr, scope);
        return;

      case "UnaryExpr":
        visitExpr(expr.operand, scope);
        return;

      case "BinaryExpr":
        visitExpr(expr.left, scope);
        visitExpr(expr.right, scope);
        return;

      case "RangeExpr":
        visitExpr(expr.start, scope);
        visitExpr(expr.end, scope);
        return;

      case "PipeExpr":
        visitExpr(expr.left, scope);
        visitExpr(expr.right, scope);
        return;

      case "TryExpr":
        visitExpr(expr.expr, scope);
        return;

      case "MemberExpr": {
        if (
          expr.object.kind === "IdentExpr" &&
          STDLIB_NAMESPACES.has(expr.object.name) &&
          scope.lookup(expr.object.name) === null
        ) {
          const sig = describeStdlibMethod(expr.object.name, expr.member);
          if (sig !== null) {
            recordExprHover(expr.span, `\`\`\`kodo\n${sig}\n\`\`\``);
          }
          return;
        }

        visitExpr(expr.object, scope);
        const objType = info.exprTypes.get(expr.object);
        if (objType?.kind === "Struct") {
          const fSym = fieldSymbols.get(`${objType.name}.${expr.member}`);
          if (fSym !== undefined) {
            recordRef(fSym, findNameRangeInSpan(lexed.tokens, expr.member, expr.span, true));
          }
        } else if (
          objType !== undefined &&
          (objType.kind === "List" ||
            objType.kind === "Map" ||
            objType.kind === "Str" ||
            objType.kind === "Result" ||
            objType.kind === "Option")
        ) {
          const sig = describeStdlibMethod(objType.kind, expr.member);
          if (sig !== null) {
            recordExprHover(expr.span, `\`\`\`kodo\n${sig}\n\`\`\``);
          }
        }
        return;
      }

      case "CallExpr": {
        if (expr.callee.kind === "IdentExpr") {
          const cname = expr.callee.name;
          const sSym = typeSymbols.get(cname);
          const vSym = variantSymbols.get(cname);
          if (sSym !== undefined && sSym.category === "struct") {
            recordRef(sSym, findNameRangeInSpan(lexed.tokens, cname, expr.callee.span));
            visitConstructCallArgs(cname, expr.args, scope);
            return;
          }
          if (vSym !== undefined) {
            recordRef(vSym, findNameRangeInSpan(lexed.tokens, cname, expr.callee.span));
            visitConstructCallArgs(cname, expr.args, scope);
            return;
          }
        }
        visitExpr(expr.callee, scope);
        for (const arg of expr.args) visitExpr(arg.value, scope);
        return;
      }

      case "WithExpr": {
        visitExpr(expr.target, scope);
        const targetType = info.exprTypes.get(expr.target);
        for (const upd of expr.updates) {
          if (targetType?.kind === "Struct") {
            const fSym = fieldSymbols.get(`${targetType.name}.${upd.name}`);
            if (fSym !== undefined) {
              recordRef(fSym, findNameRangeInSpan(lexed.tokens, upd.name, upd.span, false));
            }
          }
          visitExpr(upd.value, scope);
        }
        return;
      }
    }
  }

  function visitLambda(expr: LambdaExpr, parentScope: LexicalScope): void {
    const lamScope = new LexicalScope(parentScope);
    const lamRange = spanToLspRange(expr.span);
    const lamType = info.exprTypes.get(expr);
    for (let i = 0; i < expr.params.length; i += 1) {
      const p = expr.params[i];
      if (p === undefined) continue;
      visitTypeExpr(p.typeAnn);
      const pt =
        (lamType?.kind === "Fn" ? lamType.params[i] : undefined) ??
        (p.typeAnn !== null ? resolveSimpleTypeExpr(p.typeAnn, info) : T_UNKNOWN);
      const pSym = addSymbol({
        id: `lamparam:${p.name}:${p.span.line}:${p.span.col}`,
        name: p.name,
        category: "param",
        isUpper: false,
        signature: `(param) ${p.name}: ${typeToString(pt)}`,
        type: pt,
        defRange: findNameRangeInSpan(lexed.tokens, p.name, p.span),
        scopeRange: lamRange,
        refs: [],
      });
      lamScope.define(p.name, pSym);
    }
    visitTypeExpr(expr.returnType);
    visitExpr(expr.body, lamScope);
  }

  function visitMatchArm(arm: MatchArm, scrType: Type, parentScope: LexicalScope): void {
    const armScope = new LexicalScope(parentScope);
    const armRange = spanToLspRange(arm.span);
    bindPattern(arm.pattern, scrType, armScope, armRange);
    if (arm.guard !== null) visitExpr(arm.guard, armScope);
    visitExpr(arm.body, armScope);
  }

  function visitBlock(block: BlockExpr, parentScope: LexicalScope): void {
    const blockScope = new LexicalScope(parentScope);
    const blockRange = spanToLspRange(block.span);

    for (const stmt of block.stmts) {
      visitStmt(stmt, blockScope, blockRange);
    }
  }

  function visitStmt(stmt: Stmt, scope: LexicalScope, enclosingRange: LspRange): void {
    switch (stmt.kind) {
      case "LetStmt":
      case "MutStmt": {
        visitTypeExpr(stmt.typeAnn);
        visitExpr(stmt.value, scope);
        const valT =
          info.exprTypes.get(stmt.value) ??
          (stmt.typeAnn !== null ? resolveSimpleTypeExpr(stmt.typeAnn, info) : T_UNKNOWN);
        const kw = stmt.kind === "LetStmt" ? "let" : "mut";
        const sym = addSymbol({
          id: `${kw}:${stmt.name}:${stmt.span.line}:${stmt.span.col}`,
          name: stmt.name,
          category: kw,
          isUpper: false,
          signature: `${kw} ${stmt.name}: ${typeToString(valT)}`,
          type: valT,
          defRange: findNameRangeInSpan(lexed.tokens, stmt.name, stmt.span, false),
          scopeRange: enclosingRange,
          refs: [],
        });
        scope.define(stmt.name, sym);
        return;
      }

      case "AssignStmt": {
        const targetSym = scope.lookup(stmt.target);
        if (targetSym !== null) {
          recordRef(targetSym, findNameRangeInSpan(lexed.tokens, stmt.target, stmt.span, false));
        }
        visitExpr(stmt.value, scope);
        return;
      }

      case "ForStmt": {
        visitExpr(stmt.iterable, scope);
        const iterT = info.exprTypes.get(stmt.iterable);
        const bindT =
          iterT?.kind === "List" ? iterT.elem : iterT?.kind === "Range" ? T_INT : T_UNKNOWN;
        const loopScope = new LexicalScope(scope);
        const loopRange = spanToLspRange(stmt.span);
        const bSym = addSymbol({
          id: `for:${stmt.binding}:${stmt.span.line}:${stmt.span.col}`,
          name: stmt.binding,
          category: "forBinding",
          isUpper: false,
          signature: `let ${stmt.binding}: ${typeToString(bindT)}`,
          type: bindT,
          defRange: findNameRangeInSpan(lexed.tokens, stmt.binding, stmt.span, false),
          scopeRange: loopRange,
          refs: [],
        });
        loopScope.define(stmt.binding, bSym);
        visitBlock(stmt.body, loopScope);
        return;
      }

      case "WhileStmt":
        visitExpr(stmt.condition, scope);
        visitBlock(stmt.body, scope);
        return;

      case "RetStmt":
        if (stmt.value !== null) visitExpr(stmt.value, scope);
        return;

      case "BreakStmt":
      case "ContinueStmt":
        return;

      case "ExprStmt":
        visitExpr(stmt.expr, scope);
        return;
    }
  }

  for (const decl of program.decls) {
    if (decl.kind === "StructDecl") {
      visitStructDecl(decl);
    } else if (decl.kind === "EnumDecl") {
      visitEnumDecl(decl);
    } else if (decl.kind === "TypeAliasDecl") {
      visitTypeAliasDecl(decl);
    } else if (decl.kind === "FnDecl") {
      visitFnDecl(decl);
    } else if (decl.kind === "TopLetDecl") {
      visitTypeExpr(decl.typeAnn);
      visitExpr(decl.value, rootScope);
    }
  }

  function visitStructDecl(decl: StructDecl): void {
    for (const f of decl.fields) visitTypeExpr(f.typeAnn);
  }

  function visitEnumDecl(decl: EnumDecl): void {
    for (const v of decl.variants) {
      for (const f of v.fields) visitTypeExpr(f.typeAnn);
    }
  }

  function visitTypeAliasDecl(decl: TypeAliasDecl): void {
    visitTypeExpr(decl.target);
  }

  function visitFnDecl(decl: FnDecl): void {
    const fnScope = new LexicalScope(rootScope);
    const fnRange = spanToLspRange(decl.span);
    const fnInfo = info.functions.get(decl.name);

    for (let i = 0; i < decl.params.length; i += 1) {
      const p = decl.params[i];
      if (p === undefined) continue;
      visitTypeExpr(p.typeAnn);
      const pt = fnInfo?.params[i]?.type ?? resolveSimpleTypeExpr(p.typeAnn, info);
      const pSym = addSymbol({
        id: `param:${decl.name}:${p.name}:${p.span.line}:${p.span.col}`,
        name: p.name,
        category: "param",
        isUpper: false,
        signature: `(param) ${p.name}: ${typeToString(pt)}`,
        type: pt,
        defRange: findNameRangeInSpan(lexed.tokens, p.name, p.span),
        scopeRange: fnRange,
        refs: [],
      });
      fnScope.define(p.name, pSym);
    }
    visitTypeExpr(decl.returnType);
    if (decl.body.kind === "BlockExpr") {
      visitBlock(decl.body, fnScope);
    } else {
      visitExpr(decl.body, fnScope);
    }
  }

  return {
    uri,
    fileLabel,
    text,
    version,
    tokens: lexed.tokens,
    program,
    info,
    rawDiagnostics: diagnostics,
    lspDiagnostics: diagnostics.map(formatDiagnosticForLsp),
    symbols,
    symMap,
    refHits,
    exprHovers,
  };
}

export function findSymbolAtPosition(doc: AnalyzedDocument, pos: LspPosition): RefHit | null {
  let best: RefHit | null = null;
  let bestLen = Number.MAX_SAFE_INTEGER;
  for (const hit of doc.refHits) {
    if (rangeContainsPosition(hit.range, pos)) {
      const len = hit.range.end.character - hit.range.start.character;
      if (len <= bestLen) {
        best = hit;
        bestLen = len;
      }
    }
  }
  return best;
}

export function getHoverAtPosition(doc: AnalyzedDocument, pos: LspPosition): LspHover | null {
  const symHit = findSymbolAtPosition(doc, pos);
  if (symHit !== null) {
    return {
      contents: {
        kind: "markdown",
        value: `\`\`\`kodo\n${symHit.symbol.signature}\n\`\`\``,
      },
      range: symHit.range,
    };
  }

  // Check tokens for stdlib namespace or keyword/builtin type under cursor
  for (const tok of doc.tokens) {
    if (tok.kind === "EOF" || tok.kind === "NEWLINE") continue;
    const r = spanToLspRange(tok.span);
    if (rangeContainsPosition(r, pos)) {
      if (tok.kind === "UPPER_IDENT" && STDLIB_NAMESPACES.has(tok.lexeme)) {
        const methods = getNamespaceMethodNames(tok.lexeme).join(", ");
        return {
          contents: {
            kind: "markdown",
            value: `\`\`\`kodo\nnamespace ${tok.lexeme}\n\`\`\`\nMethods: \`${methods}\``,
          },
          range: r,
        };
      }
      if (tok.kind === "UPPER_IDENT" && BUILTIN_TYPES.has(tok.lexeme)) {
        return {
          contents: {
            kind: "markdown",
            value: `\`\`\`kodo\nbuiltin type ${tok.lexeme}\n\`\`\``,
          },
          range: r,
        };
      }
    }
  }

  let bestExpr: ExprHoverEntry | null = null;
  for (const entry of doc.exprHovers) {
    if (rangeContainsPosition(entry.range, pos)) {
      if (bestExpr === null || entry.sizeScore <= bestExpr.sizeScore) {
        bestExpr = entry;
      }
    }
  }
  if (bestExpr !== null) {
    return {
      contents: {
        kind: "markdown",
        value: bestExpr.markdown,
      },
      range: bestExpr.range,
    };
  }

  return null;
}

export function getDefinitionAtPosition(doc: AnalyzedDocument, pos: LspPosition): LspLocation | null {
  const hit = findSymbolAtPosition(doc, pos);
  if (hit === null) return null;
  return {
    uri: doc.uri,
    range: hit.symbol.defRange,
  };
}

export function validateRenameTarget(
  doc: AnalyzedDocument,
  pos: LspPosition,
  newName?: string,
): { readonly hit: RefHit; readonly error: string | null } | null {
  const hit = findSymbolAtPosition(doc, pos);
  if (hit === null) return null;

  if (newName === undefined) {
    return { hit, error: null };
  }

  const trimmed = newName.trim();
  if (hit.symbol.isUpper) {
    if (!/^[A-Z][a-zA-Z0-9_]*$/.test(trimmed)) {
      return {
        hit,
        error: `Type/variant name '${newName}' must start with an uppercase ASCII letter (A-Z).`,
      };
    }
    if (BUILTIN_TYPES.has(trimmed) || BUILTIN_CTORS.has(trimmed) || STDLIB_NAMESPACES.has(trimmed)) {
      return {
        hit,
        error: `'${trimmed}' is a reserved built-in type or stdlib namespace.`,
      };
    }
  } else {
    if (!/^[a-z_][a-zA-Z0-9_]*$/.test(trimmed)) {
      return {
        hit,
        error: `Identifier '${newName}' must match [a-z_][a-zA-Z0-9_]*.`,
      };
    }
    if (Object.hasOwn(KEYWORDS, trimmed) || trimmed === "io") {
      return {
        hit,
        error: `'${trimmed}' is a reserved Kodo keyword.`,
      };
    }
  }

  return { hit, error: null };
}

export function getRenameEdits(
  doc: AnalyzedDocument,
  pos: LspPosition,
  newName: string,
): { readonly edit: LspWorkspaceEdit | null; readonly error: string | null } {
  const check = validateRenameTarget(doc, pos, newName);
  if (check === null) {
    return { edit: null, error: "No renameable Kodo symbol at cursor position." };
  }
  if (check.error !== null) {
    return { edit: null, error: check.error };
  }

  const edits: LspTextEdit[] = check.hit.symbol.refs.map((range) => ({
    range,
    newText: newName.trim(),
  }));

  return {
    edit: {
      changes: {
        [doc.uri]: edits,
      },
    },
    error: null,
  };
}

function makeNamespaceMethodItems(ns: string): LspCompletionItem[] {
  return getNamespaceMethodNames(ns).map((m, idx) => {
    const sig = describeStdlibMethod(ns, m) ?? `${ns}.${m}`;
    return {
      label: m,
      kind: CompletionItemKind.Method,
      detail: sig,
      sortText: `0_${String(idx).padStart(3, "0")}_${m}`,
    };
  });
}

function inferReceiverTypeForCompletion(
  doc: AnalyzedDocument,
  fallbackDoc: AnalyzedDocument | null,
  receiverName: string,
  pos: LspPosition,
): Type | null {
  for (const candidate of [doc, fallbackDoc]) {
    if (candidate === null) continue;
    let best: SymbolRecord | null = null;
    for (const sym of candidate.symbols) {
      if (
        sym.name === receiverName &&
        !sym.isUpper &&
        sym.category !== "field" &&
        pos.line >= sym.defRange.start.line &&
        pos.line >= sym.scopeRange.start.line &&
        pos.line <= sym.scopeRange.end.line + 2
      ) {
        best = sym;
      }
    }
    if (best !== null && best.type.kind !== "Unknown") {
      return best.type;
    }
  }
  return null;
}

export function getCompletionsAtPosition(
  doc: AnalyzedDocument,
  fallbackDoc: AnalyzedDocument | null,
  pos: LspPosition,
): LspCompletionItem[] {
  const lines = doc.text.split(/\r?\n/);
  const currentLine = lines[pos.line] ?? "";
  const prefixSlice = currentLine.slice(0, Math.max(0, Math.min(currentLine.length, pos.character)));

  // 1. Member / namespace dot completion: `Str.`, `xs.ma`, `user.`
  const dotMatch = /([A-Za-z_][A-Za-z0-9_]*)\.([a-z_][A-Za-z0-9_]*)?$/.exec(prefixSlice);
  if (dotMatch !== null && dotMatch[1] !== undefined) {
    const recv = dotMatch[1];
    const partial = (dotMatch[2] ?? "").toLowerCase();
    let items: LspCompletionItem[] = [];

    if (STDLIB_NAMESPACES.has(recv)) {
      items = makeNamespaceMethodItems(recv);
    } else {
      const recvType = inferReceiverTypeForCompletion(doc, fallbackDoc, recv, pos);
      if (recvType !== null) {
        if (recvType.kind === "Struct") {
          const sInfo = doc.info.structs.get(recvType.name) ?? fallbackDoc?.info.structs.get(recvType.name);
          if (sInfo !== undefined) {
            items = sInfo.fields.map((f, idx) => ({
              label: f.name,
              kind: CompletionItemKind.Field,
              detail: `(field) ${recvType.name}.${f.name}: ${typeToString(f.type)}`,
              sortText: `0_${String(idx).padStart(3, "0")}_${f.name}`,
            }));
          }
        } else if (recvType.kind === "Entry") {
          items = [
            {
              label: "key",
              kind: CompletionItemKind.Field,
              detail: `(field) Entry.key: ${typeToString(recvType.key)}`,
              sortText: "0_000_key",
            },
            {
              label: "val",
              kind: CompletionItemKind.Field,
              detail: `(field) Entry.val: ${typeToString(recvType.val)}`,
              sortText: "0_001_val",
            },
          ];
        } else if (
          recvType.kind === "List" ||
          recvType.kind === "Map" ||
          recvType.kind === "Str" ||
          recvType.kind === "Result" ||
          recvType.kind === "Option"
        ) {
          items = makeNamespaceMethodItems(recvType.kind);
        }
      }
    }

    return partial.length > 0
      ? items.filter((it) => it.label.toLowerCase().startsWith(partial))
      : items;
  }

  // 2. General lexical + top-level + stdlib + keyword completion
  const wordMatch = /([A-Za-z_][A-Za-z0-9_]*)$/.exec(prefixSlice);
  const partial = wordMatch?.[1]?.toLowerCase() ?? "";

  const seen = new Map<string, LspCompletionItem>();
  const addItem = (
    label: string,
    kind: CompletionKindValue,
    detail: string,
    tier: number,
  ): void => {
    if (partial.length > 0 && !label.toLowerCase().startsWith(partial)) return;
    if (!seen.has(label)) {
      seen.set(label, {
        label,
        kind,
        detail,
        sortText: `${tier}_${label}`,
      });
    }
  };

  const activeDocs = fallbackDoc !== null ? [doc, fallbackDoc] : [doc];
  for (const srcDoc of activeDocs) {
    for (const sym of srcDoc.symbols) {
      if (sym.category === "field") continue;
      const inScope =
        sym.category === "function" ||
        sym.category === "struct" ||
        sym.category === "enum" ||
        sym.category === "variant" ||
        sym.category === "typeAlias" ||
        sym.category === "topLet" ||
        (pos.line >= sym.defRange.start.line &&
          pos.line >= sym.scopeRange.start.line &&
          pos.line <= sym.scopeRange.end.line + 2);
      if (!inScope) continue;

      const kind: CompletionKindValue =
        sym.category === "function"
          ? CompletionItemKind.Function
          : sym.category === "struct"
            ? CompletionItemKind.Struct
            : sym.category === "enum"
              ? CompletionItemKind.Enum
              : sym.category === "variant"
                ? CompletionItemKind.EnumMember
                : sym.category === "typeAlias"
                  ? CompletionItemKind.Class
                  : CompletionItemKind.Variable;
      addItem(sym.name, kind, sym.signature, sym.isUpper ? 2 : 1);
    }
  }

  for (const ns of STDLIB_NAMESPACES) {
    addItem(ns, CompletionItemKind.Module, `stdlib namespace ${ns}`, 3);
  }
  for (const bt of BUILTIN_TYPES) {
    addItem(bt, CompletionItemKind.Class, `builtin type ${bt}`, 3);
  }
  for (const ctor of BUILTIN_CTORS) {
    addItem(ctor, CompletionItemKind.Constructor, `builtin constructor ${ctor}`, 3);
  }
  for (const kw of Object.keys(KEYWORDS)) {
    addItem(kw, CompletionItemKind.Keyword, `keyword ${kw}`, 4);
  }

  return [...seen.values()];
}

export function getFormattingEdits(doc: AnalyzedDocument): LspTextEdit[] {
  const res = formatSource(doc.text, doc.fileLabel);
  if (res.diagnostics.length > 0) {
    return [];
  }
  const normalized = doc.text.replace(/\r\n/g, "\n");
  if (normalized === res.formatted && !doc.text.includes("\r\n")) {
    return [];
  }

  const lines = doc.text.split("\n");
  const lastLineIdx = Math.max(0, lines.length - 1);
  const lastLineLen = (lines[lastLineIdx] ?? "").length;

  return [
    {
      range: {
        start: { line: 0, character: 0 },
        end: { line: lastLineIdx, character: lastLineLen },
      },
      newText: res.formatted,
    },
  ];
}
