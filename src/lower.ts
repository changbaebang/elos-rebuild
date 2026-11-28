import type { Call, Ident, Program, Statement, Value } from "./ast.ts";
import type { IrExpr, IrProgram, IrStmt, IrTarget } from "./ir.ts";
import { formatTree, type Span } from "./span.ts";
import { ElosError } from "./errors.ts";

/** Names that would break the generated code if used for a variable or parameter (D-28). */
const RESERVED_VARIABLES: ReadonlySet<string> = new Set(
  (
    "arguments await break case catch class const continue debugger default delete do else enum eval export " +
    "extends false finally for function if implements import in instanceof interface let new null package " +
    "private protected public return static super switch this throw true try typeof var void while with yield " +
    "__elos"
  ).split(" "),
);

/** A method name is a JavaScript property, where reserved words are fine. */
const RESERVED_METHODS: ReadonlySet<string> = new Set(["__proto__"]);

/**
 * Where a statement stands. IF and WHILE blocks share their surroundings' names;
 * only a method starts a new set.
 */
type Scope = { declared: Set<string>; inMethod: boolean; inLoop: boolean };

function fail(span: Span, expected: string, found: string): never {
  throw new ElosError("lower", span, expected, JSON.stringify(found));
}

function checkName(name: string, span: Span, reserved = RESERVED_VARIABLES): string {
  if (reserved.has(name)) fail(span, "a name JavaScript allows", name);
  return name;
}

function requireMethod(scope: Scope, span: Span, keyword: string): void {
  if (!scope.inMethod) fail(span, "a method around it", keyword);
}

/** Scope resolution, placement checks and call normalization (DESIGN.md section 6). */
export function lower(program: Program): IrProgram {
  const top: Scope = { declared: new Set(), inMethod: false, inLoop: false };
  return { body: lowerBlock(program.body, top), span: program.span };
}

function lowerBlock(body: Statement[], scope: Scope): IrStmt[] {
  return body.map((statement) => lowerStatement(statement, scope));
}

function lowerStatement(statement: Statement, scope: Scope): IrStmt {
  const { span } = statement;
  switch (statement.kind) {
    case "Assign": {
      const { name } = variable(statement.target);
      const value = lowerValue(statement.value, scope);
      // The first assignment in source order declares the name for the whole scope.
      const kind = scope.declared.has(name) ? "Assign" : "Declare";
      scope.declared.add(name);
      return { kind, name, value, span };
    }
    case "CallStmt":
      return { kind: "Expr", value: lowerCall(statement.call, scope), span };
    case "Print":
      return { kind: "Print", value: variable(statement.value), span };
    case "Return":
      requireMethod(scope, span, "RETURN");
      return { kind: "Return", value: variable(statement.value), span };
    case "Jump":
      if (!scope.inLoop) fail(span, "a loop around it", statement.to.toUpperCase());
      return { kind: "Jump", to: statement.to, span };
    case "If":
      return {
        kind: "If",
        branches: statement.branches.map((branch) => ({
          cond: lowerValue(branch.cond, scope),
          body: lowerBlock(branch.body, scope),
          span: branch.span,
        })),
        otherwise: statement.otherwise && lowerBlock(statement.otherwise, scope),
        span,
      };
    case "While":
      return {
        kind: "Loop",
        cond: lowerValue(statement.cond, scope),
        body: lowerBlock(statement.body, { ...scope, inLoop: true }),
        span,
      };
    case "FuncDef": {
      const target = variable(statement.target).name;
      const name = checkName(statement.method, span, RESERVED_METHODS);
      const declared = new Set<string>();
      const params = statement.params.map((param) => {
        // The parameter's span ends with its name.
        const start = param.span.end - param.name.length;
        const column = param.span.column + (start - param.span.start);
        const nameSpan = { ...param.span, column, start };
        checkName(param.name, nameSpan);
        // Strict mode rejects a repeated parameter, without saying where it was (D-34).
        if (declared.has(param.name)) fail(nameSpan, "a new parameter name", param.name);
        declared.add(param.name);
        return { name: param.name, type: param.type, span: param.span };
      });
      // A loop around the definition does not reach into the method.
      const inner: Scope = { declared, inMethod: true, inLoop: false };
      const body = lowerBlock(statement.body, inner);
      return { kind: "DefineMethod", target, name, params, returnType: statement.returnType, body, span };
    }
  }
}

function variable(ident: Ident): Extract<IrExpr, { kind: "Var" }> {
  return { kind: "Var", name: checkName(ident.name, ident.span), span: ident.span };
}

function lowerValue(value: Value, scope: Scope): IrExpr {
  switch (value.kind) {
    case "Num":
      return { kind: "Num", value: value.value, span: value.span };
    case "Str":
      return { kind: "Str", value: value.value, span: value.span };
    case "Ident":
      return variable(value);
    case "Binary": {
      const left = lowerValue(value.left, scope);
      const right = lowerValue(value.right, scope);
      return { kind: "Binary", op: value.op, left, right, span: value.span };
    }
    case "StackNew":
      return { kind: "NewStack", init: value.arg && variable(value.arg), span: value.span };
    case "Top":
      requireMethod(scope, value.span, "TOP");
      return { kind: "Top", span: value.span };
    case "MethodCall":
    case "SelfCall":
      return lowerCall(value, scope);
  }
}

/** `A -> F(x)` and `SELF -> F(x)` become one node that differs only in its target. */
function lowerCall(call: Call, scope: Scope): IrExpr {
  let target: IrTarget;
  if (call.kind === "MethodCall") {
    target = variable(call.target);
  } else {
    requireMethod(scope, call.span, "SELF");
    // A self call starts with the keyword, so its span begins where SELF does.
    target = { kind: "Self", span: { ...call.span, end: call.span.start + "SELF".length } };
  }
  const name = checkName(call.method, call.span, RESERVED_METHODS);
  return { kind: "CallMethod", target, name, args: call.args.map(variable), span: call.span };
}

/** `ir.json`, written like `ast.json` (D-30). */
export function formatIr(ir: IrProgram): string {
  return formatTree(ir);
}
