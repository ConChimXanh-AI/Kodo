import type { Span } from "../diagnostics/diagnostic.js";
import type { Expr } from "../parser/ast.js";
import type { EnumDefInfo, StructDefInfo, Type } from "./types.js";

export interface Binding {
  readonly name: string;
  readonly type: Type;
  readonly mutable: boolean;
  readonly fnDepth: number;
}

export class Scope {
  private readonly vars = new Map<string, Binding>();
  constructor(private readonly parent: Scope | null = null) {}

  public define(b: Binding): void {
    this.vars.set(b.name, b);
  }

  public lookup(name: string): Binding | null {
    const local = this.vars.get(name);
    if (local !== undefined) return local;
    return this.parent !== null ? this.parent.lookup(name) : null;
  }

  public allNames(): string[] {
    const out = new Set<string>(this.vars.keys());
    let cur = this.parent;
    while (cur !== null) {
      for (const k of cur.vars.keys()) out.add(k);
      cur = cur.parent;
    }
    return [...out];
  }
}

export interface CallCheckerEnv {
  readonly structs: ReadonlyMap<string, StructDefInfo>;
  readonly enums: ReadonlyMap<string, EnumDefInfo>;
  readonly variantToEnum: ReadonlyMap<string, string>;
  readonly currentFnIsIo: () => boolean | null;
  readonly allTopLevelCandidates: () => string[];
  readonly setType: (expr: Expr, t: Type) => Type;
  readonly checkExpr: (expr: Expr, scope: Scope, expected: Type | null) => Type;
  readonly addError: (
    code: string,
    span: Span,
    message: string,
    hint: string,
    expected?: string | null,
    found?: string | null,
  ) => void;
}
