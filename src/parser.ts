import type { Token } from "./lexer.ts";
import type { Program } from "./ast.ts";
import { NotImplementedError } from "./errors.ts";

/** Recursive descent over the EBNF in DESIGN.md section 4. */
export function parse(tokens: Token[]): Program {
  void tokens;
  throw new NotImplementedError("parse");
}
