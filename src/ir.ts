import type { Span } from "./span.ts";

/** IR shapes from DESIGN.md section 6. Every node keeps the span of the ELOS code it came from. */
export type IrProgram = { body: IrStmt[]; span: Span };

export type IrParam = { name: string; type: string; span: Span };

export type IrBranch = { cond: IrExpr; body: IrStmt[]; span: Span };

export type IrStmt =
  | { kind: "Declare"; name: string; value: IrExpr; span: Span }
  | { kind: "Assign"; name: string; value: IrExpr; span: Span }
  | {
      kind: "DefineMethod";
      target: string;
      name: string;
      params: IrParam[];
      returnType: string;
      body: IrStmt[];
      span: Span;
    }
  | { kind: "Expr"; value: IrExpr; span: Span }
  | { kind: "Print"; value: IrExpr; span: Span }
  | { kind: "Return"; value: IrExpr; span: Span }
  | { kind: "If"; branches: IrBranch[]; otherwise: IrStmt[] | null; span: Span }
  | { kind: "Loop"; cond: IrExpr; body: IrStmt[]; span: Span }
  | { kind: "Jump"; to: "break" | "continue"; span: Span }
  | { kind: "DefineTemplate"; name: string; span: Span }
  | { kind: "InitField"; template: string; field: string; value: IrExpr; span: Span }
  | { kind: "SetField"; name: string; value: IrExpr; span: Span };

export type IrTarget =
  | { kind: "Var"; name: string; span: Span }
  | { kind: "Self"; span: Span }
  | { kind: "Base"; span: Span };

export type IrExpr =
  | { kind: "Num"; value: number; span: Span }
  | { kind: "Str"; value: string; span: Span }
  | { kind: "Var"; name: string; span: Span }
  | { kind: "Binary"; op: string; left: IrExpr; right: IrExpr; span: Span }
  | { kind: "NewStack"; init: IrExpr | null; span: Span }
  | { kind: "Top"; span: Span }
  | { kind: "Field"; name: string; span: Span }
  | { kind: "NewInstance"; template: string; span: Span }
  | { kind: "CallMethod"; target: IrTarget; name: string; args: IrExpr[]; span: Span };
