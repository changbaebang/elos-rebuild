import type { IrExpr, IrProgram, IrStmt } from "./ir.ts";
import type { LineMapEntry } from "./compile.ts";
import type { Span } from "./span.ts";
import { runtimeSource } from "./runtime.ts";
import { NotImplementedError } from "./errors.ts";

export type CodegenOutput = { js: string; lineMap: LineMapEntry[] };

/** ELOS operators, their JavaScript spelling and how tightly JavaScript binds them. */
const OPERATORS: Record<string, { js: string; precedence: number }> = {
  OR: { js: "||", precedence: 1 },
  AND: { js: "&&", precedence: 2 },
  "=": { js: "===", precedence: 3 },
  "<>": { js: "!==", precedence: 3 },
  "<": { js: "<", precedence: 4 },
  "<=": { js: "<=", precedence: 4 },
  ">": { js: ">", precedence: 4 },
  ">=": { js: ">=", precedence: 4 },
  "+": { js: "+", precedence: 5 },
  "-": { js: "-", precedence: 5 },
  "*": { js: "*", precedence: 6 },
  "/": { js: "/", precedence: 6 },
};

/**
 * Prints IR as JavaScript: the runtime, then the program inside a function so that
 * its variables cannot shadow what the runtime uses (D-31).
 */
export function generate(ir: IrProgram, trace: boolean): CodegenOutput {
  if (trace) throw new NotImplementedError("generate with trace");

  const lines = ['"use strict";', ...runtimeSource().split("\n"), "", "(function () {"];
  const lineMap: LineMapEntry[] = [];

  /** Adds one output line. With a span, records which ELOS line it translates. */
  function write(depth: number, text: string, span?: Span): void {
    lines.push("  ".repeat(depth) + text);
    if (span) lineMap.push({ jsLine: lines.length, elosLine: span.line });
  }

  function block(body: IrStmt[], depth: number): void {
    for (const stmt of body) statement(stmt, depth);
  }

  function statement(stmt: IrStmt, depth: number): void {
    const { span } = stmt;
    switch (stmt.kind) {
      case "Declare":
        return write(depth, `var ${stmt.name} = ${expression(stmt.value)};`, span);
      case "Assign":
        return write(depth, `${stmt.name} = ${expression(stmt.value)};`, span);
      case "Expr":
        return write(depth, `${expression(stmt.value)};`, span);
      case "Print":
        return write(depth, `__elos.print(${expression(stmt.value)});`, span);
      case "Return":
        return write(depth, `return ${expression(stmt.value)};`, span);
      case "Jump":
        return write(depth, `${stmt.to};`, span);
      case "Loop":
        write(depth, `while (${expression(stmt.cond)}) {`, span);
        block(stmt.body, depth + 1);
        return write(depth, "}");
      case "If":
        stmt.branches.forEach((branch, index) => {
          const opening = index === 0 ? "if" : "} else if";
          write(depth, `${opening} (${expression(branch.cond)}) {`, branch.span);
          block(branch.body, depth + 1);
        });
        if (stmt.otherwise) {
          write(depth, "} else {");
          block(stmt.otherwise, depth + 1);
        }
        return write(depth, "}");
      case "DefineMethod": {
        const params = stmt.params.map((param) => param.name).join(", ");
        write(depth, `${stmt.target}.${stmt.name} = function (${params}) {`, span);
        block(stmt.body, depth + 1);
        return write(depth, "};");
      }
    }
  }

  block(ir.body, 1);
  lines.push("})();");
  return { js: `${lines.join("\n")}\n`, lineMap };
}

function expression(expr: IrExpr): string {
  switch (expr.kind) {
    case "Num":
      return String(expr.value);
    case "Str":
      return JSON.stringify(expr.value);
    case "Var":
      return expr.name;
    case "NewStack":
      return `__elos.stack(${expr.init ? expression(expr.init) : ""})`;
    case "Top":
      // The position travels with the call, so an empty stack can say where it was read (D-33).
      return `__elos.top(this, ${expr.span.line}, ${expr.span.column})`;
    case "CallMethod": {
      const target = expr.target.kind === "Self" ? "this" : expr.target.name;
      return `${target}.${expr.name}(${expr.args.map(expression).join(", ")})`;
    }
    case "Binary": {
      const { js, precedence } = OPERATORS[expr.op]!;
      const logic = expr.op === "AND" || expr.op === "OR";
      const operand = (child: IrExpr, isRight: boolean) => {
        const text = expression(child);
        if (child.kind !== "Binary") return text;
        const inner = OPERATORS[child.op]!.precedence;
        // On the right, an equally tight operator still needs them: a - (b - c).
        const needed = logic || inner < precedence || (isRight && inner === precedence);
        return needed ? `(${text})` : text;
      };
      return `${operand(expr.left, false)} ${js} ${operand(expr.right, true)}`;
    }
  }
}
