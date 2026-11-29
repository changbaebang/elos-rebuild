import { lex, type Token } from "./lexer.ts";
import { parse } from "./parser.ts";
import type { Program } from "./ast.ts";
import { lower } from "./lower.ts";
import type { IrProgram } from "./ir.ts";
import { generate } from "./codegen.ts";
import { ElosError } from "./errors.ts";

// web/ imports only this file, so what it needs to name is passed on from here.
export type { Token, TokenKind } from "./lexer.ts";
export type { Span } from "./span.ts";
export type { ElosError, Stage } from "./errors.ts";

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
  const result: CompileResult = { tokens: null, ast: null, ir: null, js: null, lineMap: [], error: null };
  try {
    result.tokens = lex(source);
    result.ast = parse(result.tokens);
    result.ir = lower(result.ast);
    const output = generate(result.ir, options.trace);
    result.js = output.js;
    result.lineMap = output.lineMap;
  } catch (error) {
    // Anything else is a bug in the compiler and should surface as one.
    if (!(error instanceof ElosError)) throw error;
    result.error = error;
  }
  return result;
}

/** One call and the variables it holds, with values written out as text. */
export type Frame = {
  name: string;
  variables: { name: string; value: string }[];
  /** In a method, the id of the stack it was called on. */
  self?: number;
};

/** One stack: what it was made from, the names that lead to it and what it holds. */
export type ObjectCard = {
  id: number;
  /** "STACK", or the name of its template. */
  type: string;
  names: string[];
  /** Bottom first. */
  contents: string[];
  fields: { name: string; value: string }[];
  methods: string[];
};

export type Step = {
  /** The ELOS line about to run, or null once the program has finished. */
  line: number | null;
  /** The program first, the innermost call last. */
  frames: Frame[];
  objects: ObjectCard[];
  /** How many lines had been printed. */
  printed: number;
};

export type RunResult = { steps: Step[]; output: string[]; error: string | null };

/** Limits that keep an endless loop or recursion from freezing the page (D-40). */
export const STEP_LIMIT = 10_000;
export const DEPTH_LIMIT = 100;

/** Runs JavaScript compiled with trace on, to the end, and returns every step it recorded. */
export function run(js: string): RunResult {
  const steps: Step[] = [];
  const output: string[] = [];
  const trace = {
    record(step: Omit<Step, "printed">) {
      if (steps.length >= STEP_LIMIT) throw new Error(`run: stopped after ${STEP_LIMIT} steps`);
      steps.push({ ...step, printed: output.length });
    },
    enter(depth: number) {
      if (depth > DEPTH_LIMIT) throw new Error(`run: stopped after ${DEPTH_LIMIT} nested calls`);
    },
  };

  try {
    // Standing in for console collects what PRINT writes.
    new Function("console", "__trace", js)({ log: (line: string) => output.push(line) }, trace);
  } catch (error) {
    return { steps, output, error: error instanceof Error ? error.message : String(error) };
  }
  return { steps, output, error: null };
}
