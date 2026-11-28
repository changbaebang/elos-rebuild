import type { Span } from "./span.ts";

export type Stage = "lex" | "parse" | "lower" | "codegen" | "run";

/** Every compile error carries where it happened, what was expected and what was found. */
export class ElosError extends Error {
  constructor(
    readonly stage: Stage,
    readonly span: Span,
    readonly expected: string,
    readonly found: string,
  ) {
    super(`${span.line}:${span.column} ${stage}: expected ${expected}, found ${found}`);
    this.name = "ElosError";
  }
}

export class NotImplementedError extends Error {
  constructor(what: string) {
    super(`not implemented yet: ${what}`);
    this.name = "NotImplementedError";
  }
}
