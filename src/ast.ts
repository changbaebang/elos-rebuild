import type { Span } from "./span.ts";

/**
 * AST shapes follow the EBNF in DESIGN.md section 4.
 * Fill these in during the parser step; every node keeps its span.
 */
export type Program = { kind: "Program"; body: Statement[]; span: Span };

export type Statement = { kind: string; span: Span };

export type Expression = { kind: string; span: Span };
