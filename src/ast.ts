import type { Span } from "./span.ts";

/**
 * AST shapes follow the EBNF in DESIGN.md sections 4 and 13 (DECISIONS.md D-25).
 * A node's span runs from its first token to its last, without the closing newline.
 */
export type Program = { kind: "Program"; body: Statement[]; span: Span };

export type Statement =
  | { kind: "Assign"; target: Ident; value: Value; span: Span }
  | { kind: "CallStmt"; call: Call; span: Span }
  | { kind: "Print"; value: Ident; span: Span }
  | { kind: "Return"; value: Ident; span: Span }
  | { kind: "Jump"; to: "break" | "continue"; span: Span }
  | { kind: "If"; branches: IfBranch[]; otherwise: Statement[] | null; span: Span }
  | { kind: "While"; cond: Binary; body: Statement[]; span: Span }
  | {
      kind: "FuncDef";
      target: Ident;
      method: string;
      params: Param[];
      returnType: string;
      body: Statement[];
      span: Span;
    }
  /** `S : TEMPLATE : STACK` */
  | { kind: "Template"; name: Ident; base: string; span: Span }
  /** `S.TOTAL := 0`, a first value written on the template */
  | { kind: "FieldInit"; template: Ident; field: string; value: FirstValue; span: Span }
  /** `SELF.TOTAL := ...` */
  | { kind: "FieldAssign"; field: string; value: Expression; span: Span };

export type IfBranch = { cond: Binary; body: Statement[]; span: Span };

export type Param = { type: string; name: string; span: Span };

export type Ident = { kind: "Ident"; name: string; span: Span };

export type Num = { kind: "Num"; value: number; span: Span };

export type Str = { kind: "Str"; value: string; span: Span };

export type StackNew = { kind: "StackNew"; arg: Ident | null; span: Span };

/** `SELF.TOTAL` read inside an expression. */
export type Field = { kind: "Field"; name: string; span: Span };

/** Arithmetic, comparison and logic. Which operators may nest is fixed by the grammar. */
export type Binary = { kind: "Binary"; op: string; left: Expression; right: Expression; span: Span };

/** What `expr` in the grammar can produce, plus conditions. */
export type Expression = Ident | Num | Field | Binary;

/** What a template may start a field with; its StackNew has no argument. */
export type FirstValue = Num | Str | StackNew;

/** An argument of a call: a name or a number (D-45). */
export type Argument = Ident | Num;

export type Call =
  | { kind: "MethodCall"; target: Ident; method: string; args: Argument[]; span: Span }
  | { kind: "SelfCall"; method: string; args: Argument[]; span: Span }
  /** `BASE -> PUSH(X)`: what the method replaced */
  | { kind: "BaseCall"; method: string; args: Argument[]; span: Span };

/** What may stand on the right of `:=`. */
export type Value =
  | Expression
  | Call
  | Str
  | StackNew
  | { kind: "NewInstance"; template: Ident; span: Span }
  | { kind: "Top"; span: Span };
