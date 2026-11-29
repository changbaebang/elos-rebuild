import type { IrExpr, IrProgram, IrStmt } from "./ir.ts";
import type { LineMapEntry } from "./compile.ts";
import type { Span } from "./span.ts";
import { runtimeSource } from "./runtime.ts";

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

/** The names a block declares in its own scope: IF and WHILE share it, a method does not. */
function declaredNames(body: IrStmt[]): string[] {
  return body.flatMap((stmt) => {
    switch (stmt.kind) {
      case "Declare":
        return [stmt.name];
      case "If":
        return [...stmt.branches.flatMap((branch) => declaredNames(branch.body)), ...declaredNames(stmt.otherwise ?? [])];
      case "Loop":
        return declaredNames(stmt.body);
      default:
        return [];
    }
  });
}

/**
 * Prints IR as JavaScript: the runtime, then the program inside a function so that
 * its variables cannot shadow what the runtime uses (D-31). With trace on, every
 * statement is preceded by __elos.step(line, scope).
 */
export function generate(ir: IrProgram, trace: boolean): CodegenOutput {
  const lines = ['"use strict";', ...runtimeSource(trace).split("\n"), "", "(function () {"];
  const lineMap: LineMapEntry[] = [];

  /** Adds one output line. With a span, records which ELOS line it translates. */
  function write(depth: number, text: string, span?: Span): void {
    lines.push("  ".repeat(depth) + text);
    if (span) lineMap.push({ jsLine: lines.length, elosLine: span.line });
  }

  /** What a step record needs to know about the surrounding scope. */
  type Surroundings = { names: string[]; inMethod: boolean };

  function block(body: IrStmt[], depth: number, scope: Surroundings): void {
    for (const stmt of body) {
      if (trace) step(depth, String(stmt.span.line), scope);
      statement(stmt, depth, scope);
    }
  }

  function step(depth: number, line: string, { names, inMethod }: Surroundings): void {
    const variables = names.length > 0 ? `{ ${names.join(", ")} }` : "{}";
    write(depth, `__elos.step(${line}, ${variables}${inMethod ? ", this" : ""});`);
  }

  function statement(stmt: IrStmt, depth: number, scope: Surroundings): void {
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
        block(stmt.body, depth + 1, scope);
        return write(depth, "}");
      case "If":
        stmt.branches.forEach((branch, index) => {
          const opening = index === 0 ? "if" : "} else if";
          write(depth, `${opening} (${expression(branch.cond)}) {`, branch.span);
          block(branch.body, depth + 1, scope);
        });
        if (stmt.otherwise) {
          write(depth, "} else {");
          block(stmt.otherwise, depth + 1, scope);
        }
        return write(depth, "}");
      case "DefineMethod": {
        const params = stmt.params.map((param) => param.name);
        const inner = { names: [...params, ...declaredNames(stmt.body)], inMethod: true };
        write(depth, `${stmt.target}.${stmt.name} = function (${params.join(", ")}) {`, span);
        if (trace) {
          // finally, so that RETURN and errors also leave the frame.
          write(depth + 1, `__elos.enter(${JSON.stringify(`${stmt.target}.${stmt.name}`)});`);
          write(depth + 1, "try {");
          block(stmt.body, depth + 2, inner);
          write(depth + 1, "} finally {");
          write(depth + 2, "__elos.leave();");
          write(depth + 1, "}");
        } else {
          block(stmt.body, depth + 1, inner);
        }
        return write(depth, "};");
      }
      case "DefineTemplate":
        return write(depth, `var ${stmt.name} = __elos.template(${JSON.stringify(stmt.name)});`, span);
      // A field is a property that starts with $, which no ELOS name can (D-54).
      case "InitField":
        return write(depth, `${stmt.template}.$${stmt.field} = ${expression(stmt.value)};`, span);
      case "SetField":
        return write(depth, `this.$${stmt.name} = ${expression(stmt.value)};`, span);
    }
  }

  const program = { names: declaredNames(ir.body), inMethod: false };
  block(ir.body, 1, program);
  // One more record, so that the effect of the last statement can be seen.
  if (trace) step(1, "null", program);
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
    case "Field":
      return `this.$${expr.name}`;
    case "NewInstance":
      return `__elos.create(${expr.template})`;
    case "CallMethod": {
      const args = expr.args.map(expression);
      const { line, column } = expr.span;
      if (expr.target.kind === "Base") {
        return expr.name === "PUSH"
          ? `__elos.push(this, ${args[0] ?? "undefined"}, ${line}, ${column})`
          : `__elos.pop(this, ${line}, ${column})`;
      }
      const target = expr.target.kind === "Self" ? "this" : expr.target.name;
      // The built-in PUSH and POP report errors, so their calls leave their position behind (D-54).
      const placed = expr.name === "PUSH" || expr.name === "POP" ? `__elos.at(${line}, ${column}, ${target})` : target;
      return `${placed}.${expr.name}(${args.join(", ")})`;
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
