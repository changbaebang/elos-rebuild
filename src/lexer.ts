import type { Span } from "./span.ts";
import { NotImplementedError } from "./errors.ts";

/** Token kinds follow DESIGN.md section 3. Spellings marked "결정 필요" wait for DECISIONS.md. */
export type TokenKind =
  | "ASSIGN" // :=
  | "COLON" // :
  | "NEWLINE"
  | "IDENT"
  | "STRING"
  | "NUMBER_LIT"
  | "TYPE"
  | "ADD_OP" // + -
  | "MUL_OP" // * /
  | "COMPARE"
  | "LOGIC"
  | "JUMP" // break, continue
  | "IF"
  | "ELSE_IF"
  | "ELSE"
  | "END"
  | "KEYWORD" // PRINT RETURN STACK TOP SELF FUNC_DEF NAME PARAMETER WHILE
  | "LPAREN"
  | "RPAREN"
  | "COMMA"
  | "ARROW" // ->
  | "EOF";

export type Token = {
  kind: TokenKind;
  text: string;
  span: Span;
};

export function lex(source: string): Token[] {
  void source;
  throw new NotImplementedError("lex");
}
