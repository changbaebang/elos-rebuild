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

/** The built-in methods that BASE reaches (D-43). */
const BUILT_IN: ReadonlySet<string> = new Set(["PUSH", "POP"]);

/** A template as far as the source has been read: its fields, and whether an instance was made. */
type Template = { fields: ReadonlySet<string>; instantiated: boolean };

/**
 * Where a statement stands. IF and WHILE blocks share their surroundings' names;
 * only a method starts a new set. Templates are known to the whole program.
 */
type Scope = {
  declared: Set<string>;
  /** The names that may be read here: assigned somewhere in this scope or one around it (D-55). */
  readable: ReadonlySet<string>;
  inMethod: boolean;
  inLoop: boolean;
  /** Outside every block and method. */
  topLevel: boolean;
  /** The template whose method this is. */
  template: Template | null;
  templates: Map<string, Template>;
  /** The first values written for each template name, wherever they stand at the top level. */
  fields: ReadonlyMap<string, ReadonlySet<string>>;
};

function fail(span: Span, expected: string, found: string): never {
  throw new ElosError("lower", span, expected, JSON.stringify(found));
}

function checkName(name: string, span: Span, reserved = RESERVED_VARIABLES): string {
  if (reserved.has(name)) fail(span, "a name JavaScript allows", name);
  return name;
}

/** The names a block assigns in its own scope: IF and WHILE share it, a method does not. */
function assignedNames(body: Statement[]): string[] {
  return body.flatMap((statement) => {
    switch (statement.kind) {
      case "Assign":
        return [statement.target.name];
      case "If":
        return [
          ...statement.branches.flatMap((branch) => assignedNames(branch.body)),
          ...assignedNames(statement.otherwise ?? []),
        ];
      case "While":
        return assignedNames(statement.body);
      default:
        return [];
    }
  });
}

function requireMethod(scope: Scope, span: Span, keyword: string): void {
  if (!scope.inMethod) fail(span, "a method around it", keyword);
}

/** Scope resolution, placement checks and call normalization (DESIGN.md sections 5 and 6). */
export function lower(program: Program): IrProgram {
  const fields = new Map<string, Set<string>>();
  for (const statement of program.body) {
    if (statement.kind !== "FieldInit") continue;
    const { name } = statement.template;
    fields.set(name, (fields.get(name) ?? new Set()).add(statement.field));
  }
  const top: Scope = {
    declared: new Set(),
    readable: new Set(assignedNames(program.body)),
    inMethod: false,
    inLoop: false,
    topLevel: true,
    template: null,
    templates: new Map(),
    fields,
  };
  return { body: lowerBlock(program.body, top), span: program.span };
}

function lowerBlock(body: Statement[], scope: Scope): IrStmt[] {
  return body.map((statement) => lowerStatement(statement, scope));
}

function lowerStatement(statement: Statement, scope: Scope): IrStmt {
  const { span } = statement;
  switch (statement.kind) {
    case "Assign": {
      const { name } = variable(statement.target, scope);
      const value = lowerValue(statement.value, scope);
      // The first assignment in source order declares the name for the whole scope.
      const kind = scope.declared.has(name) ? "Assign" : "Declare";
      scope.declared.add(name);
      return { kind, name, value, span };
    }
    case "CallStmt":
      return { kind: "Expr", value: lowerCall(statement.call, scope), span };
    case "Print":
      return { kind: "Print", value: variable(statement.value, scope), span };
    case "Return":
      requireMethod(scope, span, "RETURN");
      return { kind: "Return", value: variable(statement.value, scope), span };
    case "Jump":
      if (!scope.inLoop) fail(span, "a loop around it", statement.to.toUpperCase());
      return { kind: "Jump", to: statement.to, span };
    case "If": {
      const inside = { ...scope, topLevel: false };
      return {
        kind: "If",
        branches: statement.branches.map((branch) => ({
          cond: lowerValue(branch.cond, scope),
          body: lowerBlock(branch.body, inside),
          span: branch.span,
        })),
        otherwise: statement.otherwise && lowerBlock(statement.otherwise, inside),
        span,
      };
    }
    case "While":
      return {
        kind: "Loop",
        cond: lowerValue(statement.cond, scope),
        body: lowerBlock(statement.body, { ...scope, inLoop: true, topLevel: false }),
        span,
      };
    case "Template": {
      if (!scope.topLevel) fail(span, "it outside any block", "TEMPLATE");
      const name = checkName(statement.name.name, statement.name.span);
      if (scope.templates.has(name) || scope.declared.has(name)) fail(span, "a new template name", name);
      scope.templates.set(name, { fields: scope.fields.get(name) ?? new Set(), instantiated: false });
      return { kind: "DefineTemplate", name, span };
    }
    case "FieldInit": {
      const { name } = statement.template;
      const { field } = statement;
      if (!scope.topLevel) fail(span, "it outside any block", `${name}.${field}`);
      const template = templateNamed(statement.template, scope);
      if (template.instantiated) fail(span, `it before the first ${name}()`, `${name}.${field}`);
      return { kind: "InitField", template: name, field, value: lowerValue(statement.value, scope), span };
    }
    case "FieldAssign":
      checkField(statement.field, span, scope);
      return { kind: "SetField", name: statement.field, value: lowerValue(statement.value, scope), span };
    case "FuncDef": {
      const template = scope.templates.get(statement.target.name) ?? null;
      if (template) {
        if (!scope.topLevel) fail(span, "it outside any block", "FUNC_DEF");
        if (template.instantiated) fail(span, `it before the first ${statement.target.name}()`, "FUNC_DEF");
      }
      const target = template ? statement.target.name : variable(statement.target, scope).name;
      const name = checkName(statement.method, span, RESERVED_METHODS);
      const declared = new Set<string>();
      const params = statement.params.map((param) => {
        // The parameter's span ends with its name.
        const start = param.span.end - param.name.length;
        const column = param.span.column + (start - param.span.start);
        const nameSpan = { ...param.span, column, start };
        checkName(param.name, nameSpan);
        if (scope.templates.has(param.name)) fail(nameSpan, "an instance", param.name);
        // Strict mode rejects a repeated parameter, without saying where it was (D-34).
        if (declared.has(param.name)) fail(nameSpan, "a new parameter name", param.name);
        declared.add(param.name);
        return { name: param.name, type: param.type, span: param.span };
      });
      // A loop around the definition does not reach into the method.
      const readable = new Set([...scope.readable, ...declared, ...assignedNames(statement.body)]);
      const inner: Scope = { ...scope, declared, readable, inMethod: true, inLoop: false, topLevel: false, template };
      const body = lowerBlock(statement.body, inner);
      return { kind: "DefineMethod", target, name, params, returnType: statement.returnType, body, span };
    }
  }
}

/** A name used as a value. A template is not one: it only makes instances. */
function variable(ident: Ident, scope: Scope): Extract<IrExpr, { kind: "Var" }> {
  const name = checkName(ident.name, ident.span);
  if (scope.templates.has(name)) fail(ident.span, "an instance", name);
  // The target of an assignment is always among the readable names, so this only stops reads.
  if (!scope.readable.has(name)) fail(ident.span, "an assigned name", name);
  return { kind: "Var", name, span: ident.span };
}

function templateNamed(ident: Ident, scope: Scope): Template {
  return scope.templates.get(ident.name) ?? fail(ident.span, "a template", ident.name);
}

/** SELF.name works in a method of a template that has a first value for the name (D-50). */
function checkField(name: string, span: Span, scope: Scope): void {
  requireMethod(scope, span, "SELF");
  if (!scope.template?.fields.has(name)) fail(span, "a field of the template", name);
}

function lowerValue(value: Value, scope: Scope): IrExpr {
  switch (value.kind) {
    case "Num":
      return { kind: "Num", value: value.value, span: value.span };
    case "Str":
      return { kind: "Str", value: value.value, span: value.span };
    case "Ident":
      return variable(value, scope);
    case "Binary": {
      const left = lowerValue(value.left, scope);
      const right = lowerValue(value.right, scope);
      return { kind: "Binary", op: value.op, left, right, span: value.span };
    }
    case "StackNew":
      return { kind: "NewStack", init: value.arg && variable(value.arg, scope), span: value.span };
    case "Field":
      checkField(value.name, value.span, scope);
      return { kind: "Field", name: value.name, span: value.span };
    case "NewInstance": {
      templateNamed(value.template, scope).instantiated = true;
      return { kind: "NewInstance", template: value.template.name, span: value.span };
    }
    case "Top":
      requireMethod(scope, value.span, "TOP");
      return { kind: "Top", span: value.span };
    case "MethodCall":
    case "SelfCall":
    case "BaseCall":
      return lowerCall(value, scope);
  }
}

/** `A -> F(x)`, `SELF -> F(x)` and `BASE -> F(x)` become one node that differs only in its target. */
function lowerCall(call: Call, scope: Scope): IrExpr {
  let target: IrTarget;
  if (call.kind === "MethodCall") {
    target = variable(call.target, scope);
  } else {
    const keyword = call.kind === "SelfCall" ? "SELF" : "BASE";
    requireMethod(scope, call.span, keyword);
    if (keyword === "BASE" && !BUILT_IN.has(call.method)) fail(call.span, "PUSH or POP", call.method);
    // The call starts with the keyword, so the target's span begins where the call does.
    target = { kind: keyword === "SELF" ? "Self" : "Base", span: { ...call.span, end: call.span.start + keyword.length } };
  }
  const name = checkName(call.method, call.span, RESERVED_METHODS);
  const args = call.args.map((arg) => lowerValue(arg, scope));
  return { kind: "CallMethod", target, name, args, span: call.span };
}

/** `ir.json`, written like `ast.json` (D-30). */
export function formatIr(ir: IrProgram): string {
  return formatTree(ir);
}
