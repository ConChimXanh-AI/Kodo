import type { Span } from "../diagnostics/diagnostic.js";

export type TokenKind =
  | "IDENT"
  | "UPPER_IDENT"
  | "INT_LIT"
  | "FLOAT_LIT"
  | "STR_LIT"
  | "STR_START"
  | "STR_MID"
  | "STR_END"
  | "KW_LET"
  | "KW_MUT"
  | "KW_FN"
  | "KW_STRUCT"
  | "KW_ENUM"
  | "KW_TYPE"
  | "KW_PUB"
  | "KW_IMPORT"
  | "KW_AS"
  | "KW_IF"
  | "KW_ELSE"
  | "KW_MATCH"
  | "KW_FOR"
  | "KW_IN"
  | "KW_WHILE"
  | "KW_BREAK"
  | "KW_CONTINUE"
  | "KW_RET"
  | "KW_WITH"
  | "KW_AND"
  | "KW_OR"
  | "KW_NOT"
  | "KW_DIV"
  | "KW_TRUE"
  | "KW_FALSE"
  | "LPAREN"
  | "RPAREN"
  | "LBRACKET"
  | "RBRACKET"
  | "LBRACE"
  | "RBRACE"
  | "HASH_LBRACE"
  | "COMMA"
  | "COLON"
  | "SEMI"
  | "NEWLINE"
  | "EOF"
  | "DOT"
  | "DOT_DOT"
  | "DOT_DOT_EQ"
  | "PIPE"
  | "ARROW"
  | "FAT_ARROW"
  | "BANG"
  | "QUESTION"
  | "EQ"
  | "EQ_EQ"
  | "BANG_EQ"
  | "LT"
  | "LT_EQ"
  | "GT"
  | "GT_EQ"
  | "PLUS"
  | "MINUS"
  | "STAR"
  | "SLASH"
  | "PERCENT"
  | "PLUS_EQ"
  | "MINUS_EQ"
  | "STAR_EQ"
  | "SLASH_EQ";

export interface Token {
  readonly kind: TokenKind;
  readonly lexeme: string;
  readonly value?: string | number | boolean;
  readonly span: Span;
  readonly hadNewlineBefore: boolean;
}

export const KEYWORDS: Readonly<Record<string, TokenKind>> = {
  let: "KW_LET",
  mut: "KW_MUT",
  fn: "KW_FN",
  struct: "KW_STRUCT",
  enum: "KW_ENUM",
  type: "KW_TYPE",
  pub: "KW_PUB",
  import: "KW_IMPORT",
  as: "KW_AS",
  if: "KW_IF",
  else: "KW_ELSE",
  match: "KW_MATCH",
  for: "KW_FOR",
  in: "KW_IN",
  while: "KW_WHILE",
  break: "KW_BREAK",
  continue: "KW_CONTINUE",
  ret: "KW_RET",
  with: "KW_WITH",
  and: "KW_AND",
  or: "KW_OR",
  not: "KW_NOT",
  div: "KW_DIV",
  true: "KW_TRUE",
  false: "KW_FALSE",
};

const LABELS: Readonly<Record<TokenKind, string>> = {
  IDENT: "identifier",
  UPPER_IDENT: "type/constructor identifier",
  INT_LIT: "integer literal",
  FLOAT_LIT: "float literal",
  STR_LIT: "string literal",
  STR_START: "interpolated string start",
  STR_MID: "interpolated string segment",
  STR_END: "interpolated string end",
  KW_LET: "'let'",
  KW_MUT: "'mut'",
  KW_FN: "'fn'",
  KW_STRUCT: "'struct'",
  KW_ENUM: "'enum'",
  KW_TYPE: "'type'",
  KW_PUB: "'pub'",
  KW_IMPORT: "'import'",
  KW_AS: "'as'",
  KW_IF: "'if'",
  KW_ELSE: "'else'",
  KW_MATCH: "'match'",
  KW_FOR: "'for'",
  KW_IN: "'in'",
  KW_WHILE: "'while'",
  KW_BREAK: "'break'",
  KW_CONTINUE: "'continue'",
  KW_RET: "'ret'",
  KW_WITH: "'with'",
  KW_AND: "'and'",
  KW_OR: "'or'",
  KW_NOT: "'not'",
  KW_DIV: "'div'",
  KW_TRUE: "'true'",
  KW_FALSE: "'false'",
  LPAREN: "'('",
  RPAREN: "')'",
  LBRACKET: "'['",
  RBRACKET: "']'",
  LBRACE: "'{'",
  RBRACE: "'}'",
  HASH_LBRACE: "'#{'",
  COMMA: "','",
  COLON: "':'",
  SEMI: "';'",
  NEWLINE: "newline",
  EOF: "end of file",
  DOT: "'.'",
  DOT_DOT: "'..'",
  DOT_DOT_EQ: "'..='",
  PIPE: "'|>'",
  ARROW: "'->'",
  FAT_ARROW: "'=>'",
  BANG: "'!'",
  QUESTION: "'?'",
  EQ: "'='",
  EQ_EQ: "'=='",
  BANG_EQ: "'!='",
  LT: "'<'",
  LT_EQ: "'<='",
  GT: "'>'",
  GT_EQ: "'>='",
  PLUS: "'+'",
  MINUS: "'-'",
  STAR: "'*'",
  SLASH: "'/'",
  PERCENT: "'%'",
  PLUS_EQ: "'+='",
  MINUS_EQ: "'-='",
  STAR_EQ: "'*='",
  SLASH_EQ: "'/='",
};

export function tokenKindLabel(kind: TokenKind): string {
  return LABELS[kind];
}

export function makeToken(
  kind: TokenKind,
  lexeme: string,
  span: Span,
  hadNewlineBefore: boolean,
  value?: string | number | boolean,
): Token {
  if (value !== undefined) {
    return { kind, lexeme, value, span, hadNewlineBefore };
  }
  return { kind, lexeme, span, hadNewlineBefore };
}
