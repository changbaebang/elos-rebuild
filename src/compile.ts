import type { Token } from "./lexer.ts";
import type { Program } from "./ast.ts";
import type { IrProgram } from "./ir.ts";
import type { ElosError } from "./errors.ts";
import { NotImplementedError } from "./errors.ts";

/** One JS output line and the ELOS line it came from. The playground uses it to link the two panes. */
export type LineMapEntry = { jsLine: number; elosLine: number };

/**
 * Everything the playground shows. Each stage is filled in as far as compiling got,
 * so a parse error still shows the tokens.
 */
export type CompileResult = {
  tokens: Token[] | null;
  ast: Program | null;
  ir: IrProgram | null;
  js: string | null;
  lineMap: LineMapEntry[];
  error: ElosError | null;
};

export type CompileOptions = {
  /** Emit __elos.step(line, scope) before each statement so a run can be replayed step by step. */
  trace: boolean;
};

export function compile(source: string, options: CompileOptions = { trace: false }): CompileResult {
  void source;
  void options;
  throw new NotImplementedError("compile");
}
