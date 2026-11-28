import type { Program } from "./ast.ts";
import type { IrProgram } from "./ir.ts";
import { NotImplementedError } from "./errors.ts";

/** Scope resolution, placement checks and call normalization (DESIGN.md section 6). */
export function lower(program: Program): IrProgram {
  void program;
  throw new NotImplementedError("lower");
}
