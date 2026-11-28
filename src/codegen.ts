import type { IrProgram } from "./ir.ts";
import type { LineMapEntry } from "./compile.ts";
import { NotImplementedError } from "./errors.ts";

export type CodegenOutput = { js: string; lineMap: LineMapEntry[] };

/** Prints IR as JavaScript. With trace on, emits __elos.step(...) before each statement. */
export function generate(ir: IrProgram, trace: boolean): CodegenOutput {
  void ir;
  void trace;
  throw new NotImplementedError("generate");
}
