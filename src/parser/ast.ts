import type { Span } from "../diagnostics/diagnostic.js";

export interface Program {
  readonly kind: "Program";
  readonly imports: readonly ImportDecl[];
  readonly decls: readonly TopDecl[];
  readonly span: Span;
}

export interface ImportDecl {
  readonly kind: "ImportDecl";
  readonly path: string;
  readonly spec:
    | { readonly kind: "Named"; readonly names: readonly string[] }
    | { readonly kind: "Alias"; readonly alias: string };
  readonly span: Span;
}

export type TopDecl = FnDecl | StructDecl | EnumDecl | TypeAliasDecl | TopLetDecl;

export interface TopLetDecl {
  readonly kind: "TopLetDecl";
  readonly isPub: boolean;
  readonly name: string;
  readonly typeAnn: TypeExpr | null;
  readonly value: Expr;
  readonly span: Span;
}

export interface Param {
  readonly name: string;
  readonly typeAnn: TypeExpr;
  readonly span: Span;
}

export interface FnDecl {
  readonly kind: "FnDecl";
  readonly isPub: boolean;
  readonly name: string;
  readonly params: readonly Param[];
  readonly returnType: TypeExpr | null;
  readonly isIo: boolean;
  readonly body: BlockExpr | Expr;
  readonly span: Span;
}

export interface FieldDef {
  readonly name: string;
  readonly typeAnn: TypeExpr;
  readonly span: Span;
}

export interface StructDecl {
  readonly kind: "StructDecl";
  readonly isPub: boolean;
  readonly name: string;
  readonly fields: readonly FieldDef[];
  readonly span: Span;
}

export interface VariantDef {
  readonly name: string;
  readonly fields: readonly FieldDef[];
  readonly span: Span;
}

export interface EnumDecl {
  readonly kind: "EnumDecl";
  readonly isPub: boolean;
  readonly name: string;
  readonly variants: readonly VariantDef[];
  readonly span: Span;
}

export interface TypeAliasDecl {
  readonly kind: "TypeAliasDecl";
  readonly isPub: boolean;
  readonly name: string;
  readonly target: TypeExpr;
  readonly span: Span;
}

export type TypeExpr = NamedType | FnType | UnitType;

export interface NamedType {
  readonly kind: "NamedType";
  readonly name: string;
  readonly typeArgs: readonly TypeExpr[];
  readonly span: Span;
}

export interface FnType {
  readonly kind: "FnType";
  readonly params: readonly TypeExpr[];
  readonly returnType: TypeExpr;
  readonly isIo: boolean;
  readonly span: Span;
}

export interface UnitType {
  readonly kind: "UnitType";
  readonly span: Span;
}

export type Stmt =
  | LetStmt
  | MutStmt
  | AssignStmt
  | ForStmt
  | WhileStmt
  | RetStmt
  | BreakStmt
  | ContinueStmt
  | ExprStmt;

export interface LetStmt {
  readonly kind: "LetStmt";
  readonly name: string;
  readonly typeAnn: TypeExpr | null;
  readonly value: Expr;
  readonly span: Span;
}

export interface MutStmt {
  readonly kind: "MutStmt";
  readonly name: string;
  readonly typeAnn: TypeExpr | null;
  readonly value: Expr;
  readonly span: Span;
}

export type AssignOp = "=" | "+=" | "-=" | "*=" | "/=";

export interface AssignStmt {
  readonly kind: "AssignStmt";
  readonly target: string;
  readonly op: AssignOp;
  readonly value: Expr;
  readonly span: Span;
}

export interface ForStmt {
  readonly kind: "ForStmt";
  readonly binding: string;
  readonly iterable: Expr;
  readonly body: BlockExpr;
  readonly span: Span;
}

export interface WhileStmt {
  readonly kind: "WhileStmt";
  readonly condition: Expr;
  readonly body: BlockExpr;
  readonly span: Span;
}

export interface RetStmt {
  readonly kind: "RetStmt";
  readonly value: Expr | null;
  readonly span: Span;
}

export interface BreakStmt {
  readonly kind: "BreakStmt";
  readonly span: Span;
}

export interface ContinueStmt {
  readonly kind: "ContinueStmt";
  readonly span: Span;
}

export interface ExprStmt {
  readonly kind: "ExprStmt";
  readonly expr: Expr;
  readonly span: Span;
}

export type Expr =
  | IntLit
  | FloatLit
  | StrLit
  | InterpStrExpr
  | BoolLit
  | UnitLit
  | IdentExpr
  | ListLit
  | MapLit
  | LambdaExpr
  | IfExpr
  | MatchExpr
  | BlockExpr
  | UnaryExpr
  | BinaryExpr
  | RangeExpr
  | PipeExpr
  | CallExpr
  | MemberExpr
  | TryExpr
  | WithExpr
  | ErrorExpr;

export interface IntLit {
  readonly kind: "IntLit";
  readonly value: number;
  readonly span: Span;
}

export interface FloatLit {
  readonly kind: "FloatLit";
  readonly value: number;
  readonly span: Span;
}

export interface StrLit {
  readonly kind: "StrLit";
  readonly value: string;
  readonly span: Span;
}

export interface InterpStrExpr {
  readonly kind: "InterpStrExpr";
  readonly parts: readonly string[];
  readonly exprs: readonly Expr[];
  readonly span: Span;
}

export interface BoolLit {
  readonly kind: "BoolLit";
  readonly value: boolean;
  readonly span: Span;
}

export interface UnitLit {
  readonly kind: "UnitLit";
  readonly span: Span;
}

export interface IdentExpr {
  readonly kind: "IdentExpr";
  readonly name: string;
  readonly span: Span;
}

export interface ListLit {
  readonly kind: "ListLit";
  readonly elements: readonly Expr[];
  readonly span: Span;
}

export interface MapEntry {
  readonly key: Expr;
  readonly value: Expr;
  readonly span: Span;
}

export interface MapLit {
  readonly kind: "MapLit";
  readonly entries: readonly MapEntry[];
  readonly span: Span;
}

export interface LambdaParam {
  readonly name: string;
  readonly typeAnn: TypeExpr | null;
  readonly span: Span;
}

export interface LambdaExpr {
  readonly kind: "LambdaExpr";
  readonly params: readonly LambdaParam[];
  readonly returnType: TypeExpr | null;
  readonly isIo: boolean;
  readonly body: Expr;
  readonly span: Span;
}

export interface IfExpr {
  readonly kind: "IfExpr";
  readonly condition: Expr;
  readonly thenBranch: BlockExpr;
  readonly elseBranch: BlockExpr | IfExpr | null;
  readonly span: Span;
}

export interface MatchArm {
  readonly pattern: Pattern;
  readonly guard: Expr | null;
  readonly body: Expr;
  readonly span: Span;
}

export interface MatchExpr {
  readonly kind: "MatchExpr";
  readonly scrutinee: Expr;
  readonly arms: readonly MatchArm[];
  readonly span: Span;
}

export interface BlockExpr {
  readonly kind: "BlockExpr";
  readonly stmts: readonly Stmt[];
  readonly span: Span;
}

export type UnaryOp = "-" | "not";

export interface UnaryExpr {
  readonly kind: "UnaryExpr";
  readonly op: UnaryOp;
  readonly operand: Expr;
  readonly span: Span;
}

export type BinaryOp =
  | "+"
  | "-"
  | "*"
  | "/"
  | "div"
  | "%"
  | "=="
  | "!="
  | "<"
  | "<="
  | ">"
  | ">="
  | "and"
  | "or";

export interface BinaryExpr {
  readonly kind: "BinaryExpr";
  readonly op: BinaryOp;
  readonly left: Expr;
  readonly right: Expr;
  readonly span: Span;
}

export interface RangeExpr {
  readonly kind: "RangeExpr";
  readonly inclusive: boolean;
  readonly start: Expr;
  readonly end: Expr;
  readonly span: Span;
}

export interface PipeExpr {
  readonly kind: "PipeExpr";
  readonly left: Expr;
  readonly right: Expr;
  readonly span: Span;
}

export interface CallArg {
  readonly name: string | null;
  readonly value: Expr;
  readonly span: Span;
}

export interface CallExpr {
  readonly kind: "CallExpr";
  readonly callee: Expr;
  readonly args: readonly CallArg[];
  readonly span: Span;
}

export interface MemberExpr {
  readonly kind: "MemberExpr";
  readonly object: Expr;
  readonly member: string;
  readonly span: Span;
}

export interface TryExpr {
  readonly kind: "TryExpr";
  readonly expr: Expr;
  readonly span: Span;
}

export interface NamedFieldArg {
  readonly name: string;
  readonly value: Expr;
  readonly span: Span;
}

export interface WithExpr {
  readonly kind: "WithExpr";
  readonly target: Expr;
  readonly updates: readonly NamedFieldArg[];
  readonly span: Span;
}

export interface ErrorExpr {
  readonly kind: "ErrorExpr";
  readonly span: Span;
}

export type Pattern =
  | WildcardPattern
  | LiteralPattern
  | IdentPattern
  | ConstructorPattern;

export interface WildcardPattern {
  readonly kind: "WildcardPattern";
  readonly span: Span;
}

export interface LiteralPattern {
  readonly kind: "LiteralPattern";
  readonly litKind: "Int" | "Float" | "Str" | "Bool";
  readonly value: number | string | boolean;
  readonly span: Span;
}

export interface IdentPattern {
  readonly kind: "IdentPattern";
  readonly name: string;
  readonly span: Span;
}

export interface PatternArg {
  readonly name: string | null;
  readonly pattern: Pattern;
  readonly span: Span;
}

export interface ConstructorPattern {
  readonly kind: "ConstructorPattern";
  readonly name: string;
  readonly args: readonly PatternArg[];
  readonly span: Span;
}
