import type { Token, TokenKind } from "./lexer.ts";
import type {
  Argument, Binary, Call, Expression, FirstValue, Ident, IfBranch, Num, Param, Program, StackNew, Statement, Str, Value,
} from "./ast.ts";
import { formatTree, type Span } from "./span.ts";
import { ElosError } from "./errors.ts";

/** Tokens that close a block. */
const BLOCK_END: ReadonlySet<TokenKind> = new Set(["END", "ELSE_IF", "ELSE", "EOF"]);

/** How an error names the token it found. */
function describe(token: Token): string {
  if (token.kind === "NEWLINE") return "end of line";
  if (token.kind === "EOF") return "end of file";
  return JSON.stringify(token.text);
}

/** From the start of one node or token to the end of another. */
function join(first: { span: Span }, last: { span: Span }): Span {
  return { ...first.span, end: last.span.end };
}

/** Recursive descent over the EBNF in DESIGN.md sections 4 and 13. Expects the tokens of `lex`, ending in EOF. */
export function parse(tokens: Token[]): Program {
  let pos = 0;

  function peek(offset = 0): Token {
    // Looking past the end keeps returning EOF.
    return tokens[Math.min(pos + offset, tokens.length - 1)]!;
  }

  function next(): Token {
    const token = peek();
    pos += 1;
    return token;
  }

  function fail(expected: string): never {
    throw new ElosError("parse", peek().span, expected, describe(peek()));
  }

  function expect(kind: TokenKind, expected: string): Token {
    if (peek().kind !== kind) fail(expected);
    return next();
  }

  function endOfLine(): void {
    expect("NEWLINE", "end of line");
  }

  /** The span from a token or node up to the last token consumed. */
  function since(first: { span: Span }): Span {
    return join(first, tokens[pos - 1]!);
  }

  // program = { NEWLINE } , { statement }
  function program(): Program {
    const first = peek();
    while (peek().kind === "NEWLINE") next();
    const body: Statement[] = [];
    while (peek().kind !== "EOF") body.push(statement());
    return { kind: "Program", body, span: join(first, peek()) };
  }

  /** Parses one statement together with the newline that ends it. */
  function statement(): Statement {
    switch (peek().kind) {
      case "IF":
        return ifStatement();
      case "WHILE":
        return whileStatement();
      case "IDENT":
        if (peek(1).kind === "DOT") return line(fieldInit());
        if (peek(1).kind !== "COLON") return line(identStatement());
        return peek(2).kind === "TEMPLATE" ? line(templateDef()) : funcDef();
      case "SELF":
        return line(peek(1).kind === "DOT" ? fieldAssign() : callStatement(selfCall()));
      case "BASE":
        return line(callStatement(baseCall()));
      case "PRINT":
      case "RETURN": {
        const keyword = next();
        const value = ident();
        return line({ kind: keyword.kind === "PRINT" ? "Print" : "Return", value, span: since(keyword) });
      }
      case "JUMP": {
        const keyword = next();
        return line({ kind: "Jump", to: keyword.text === "BREAK" ? "break" : "continue", span: keyword.span });
      }
      default:
        return fail("a statement");
    }
  }

  function line(node: Statement): Statement {
    endOfLine();
    return node;
  }

  function callStatement(call: Call): Statement {
    return { kind: "CallStmt", call, span: call.span };
  }

  // template_def = IDENT ":" "TEMPLATE" ":" "STACK"
  function templateDef(): Statement {
    const name = ident();
    expect("COLON", ":");
    expect("TEMPLATE", "TEMPLATE");
    expect("COLON", ":");
    const base = expect("STACK", "STACK").text;
    return { kind: "Template", name, base, span: since(name) };
  }

  // field_init = IDENT "." IDENT ":=" ( NUMBER_LIT | STRING | "STACK" "(" ")" )
  function fieldInit(): Statement {
    const template = ident();
    expect("DOT", ".");
    const field = ident().name;
    expect("ASSIGN", ":=");
    const value = firstValue();
    return { kind: "FieldInit", template, field, value, span: since(template) };
  }

  function firstValue(): FirstValue {
    const first = peek();
    if (first.kind === "STRING") return string();
    if (first.kind === "NUMBER_LIT") return number();
    if (first.kind !== "STACK") fail("a number, a string or STACK()");
    return stackNew(false);
  }

  // field_assign = "SELF" "." IDENT ":=" expr
  function fieldAssign(): Statement {
    const keyword = expect("SELF", "SELF");
    expect("DOT", ".");
    const field = ident().name;
    expect("ASSIGN", ":=");
    const value = expression();
    return { kind: "FieldAssign", field, value, span: since(keyword) };
  }

  /** assign_stmt or method_call: both start with an identifier. */
  function identStatement(): Statement {
    const after = peek(1).kind;
    if (after === "ARROW") return callStatement(methodCall());
    const target = ident();
    if (after !== "ASSIGN") fail(":=, -> or :");
    next();
    const value = assignedValue();
    return { kind: "Assign", target, value, span: since(target) };
  }

  function assignedValue(): Value {
    const first = peek();
    switch (first.kind) {
      case "STRING":
        return string();
      case "TOP":
        next();
        return { kind: "Top", span: first.span };
      case "STACK":
        return stackNew(true);
      case "SELF":
        return peek(1).kind === "DOT" ? expression() : selfCall();
      case "BASE":
        return baseCall();
      case "IDENT":
        if (peek(1).kind === "ARROW") return methodCall();
        return peek(1).kind === "LPAREN" ? newInstance() : expression();
      case "NUMBER_LIT":
      case "LPAREN":
        return expression();
      default:
        return fail("a value");
    }
  }

  function string(): Str {
    const token = expect("STRING", "a string");
    // The lexer has already rejected every escape other than \" and \\.
    return { kind: "Str", value: token.text.slice(1, -1).replace(/\\(["\\])/g, "$1"), span: token.span };
  }

  function number(): Num {
    const token = expect("NUMBER_LIT", "a number");
    return { kind: "Num", value: Number(token.text), span: token.span };
  }

  /** `STACK()`, and `STACK(X)` where a starting value is allowed. */
  function stackNew(takesValue: boolean): StackNew {
    const keyword = expect("STACK", "STACK");
    expect("LPAREN", "(");
    const arg = takesValue && peek().kind !== "RPAREN" ? ident() : null;
    expect("RPAREN", ")");
    return { kind: "StackNew", arg, span: since(keyword) };
  }

  // new_instance = IDENT "(" ")"
  function newInstance(): Value {
    const template = ident();
    expect("LPAREN", "(");
    expect("RPAREN", ")");
    return { kind: "NewInstance", template, span: since(template) };
  }

  function baseCall(): Call {
    const keyword = expect("BASE", "BASE");
    expect("ARROW", "->");
    const { method, args } = call();
    return { kind: "BaseCall", method, args, span: since(keyword) };
  }

  function methodCall(): Call {
    const target = ident();
    expect("ARROW", "->");
    const { method, args } = call();
    return { kind: "MethodCall", target, method, args, span: since(target) };
  }

  function selfCall(): Call {
    const keyword = expect("SELF", "SELF");
    expect("ARROW", "->");
    const { method, args } = call();
    return { kind: "SelfCall", method, args, span: since(keyword) };
  }

  // call = IDENT "(" [ arg { "," arg } ] ")"
  function call(): { method: string; args: Argument[] } {
    const method = ident().name;
    expect("LPAREN", "(");
    const args: Argument[] = [];
    if (peek().kind !== "RPAREN") {
      args.push(argument());
      while (peek().kind === "COMMA") {
        next();
        args.push(argument());
      }
    }
    expect("RPAREN", ")");
    return { method, args };
  }

  // arg = IDENT | NUMBER_LIT
  function argument(): Argument {
    if (peek().kind === "NUMBER_LIT") return number();
    if (peek().kind !== "IDENT") fail("a name or a number");
    return ident();
  }

  function ident(): Ident {
    const token = expect("IDENT", "a name");
    return { kind: "Ident", name: token.text, span: token.span };
  }

  // if_stmt = IF ":" cond NEWLINE block { ELSE_IF ":" cond NEWLINE block } [ ELSE NEWLINE block ] "END" NEWLINE
  function ifStatement(): Statement {
    const first = peek();
    const branches = [branch()];
    while (peek().kind === "ELSE_IF") branches.push(branch());
    let otherwise: Statement[] | null = null;
    if (peek().kind === "ELSE") {
      next();
      endOfLine();
      otherwise = block();
    }
    expect("END", "END");
    return line({ kind: "If", branches, otherwise, span: since(first) });
  }

  /** The IF or ELSEIF keyword, its condition and its block. */
  function branch(): IfBranch {
    const keyword = next();
    const { cond, body } = guarded();
    return { cond, body, span: join(keyword, body.at(-1)!) };
  }

  function whileStatement(): Statement {
    const keyword = next();
    const { cond, body } = guarded();
    expect("END", "END");
    return line({ kind: "While", cond, body, span: since(keyword) });
  }

  /** ":" cond NEWLINE block, shared by IF, ELSEIF and WHILE. */
  function guarded(): { cond: Binary; body: Statement[] } {
    expect("COLON", ":");
    const cond = condition();
    endOfLine();
    return { cond, body: block() };
  }

  // block = statement , { statement }
  function block(): Statement[] {
    const body = [statement()];
    while (!BLOCK_END.has(peek().kind)) body.push(statement());
    return body;
  }

  function funcDef(): Statement {
    const target = ident();
    expect("COLON", ":");
    expect("FUNC_DEF", "FUNC_DEF");
    endOfLine();

    header("NAME");
    const method = ident().name;
    endOfLine();

    // A method without parameters leaves the line out (D-6).
    const params: Param[] = [];
    if (peek().kind === "PARAMETER") {
      header("PARAMETER");
      params.push(param());
      while (peek().kind === "COMMA") {
        next();
        params.push(param());
      }
      endOfLine();
    }

    header("RETURN");
    const returnType = typeName();
    endOfLine();

    const body = block();
    expect("END", "END");
    return line({ kind: "FuncDef", target, method, params, returnType, body, span: since(target) });
  }

  function header(keyword: "NAME" | "PARAMETER" | "RETURN"): void {
    expect(keyword, keyword);
    expect("COLON", ":");
  }

  function param(): Param {
    const first = peek();
    const type = typeName();
    expect("COLON", ":");
    const name = ident().name;
    return { type, name, span: since(first) };
  }

  /** STACK is a reserved word that also names a type (D-5). */
  function typeName(): string {
    if (peek().kind !== "TYPE" && peek().kind !== "STACK") fail("a type");
    return next().text;
  }

  // cond = expr COMPARE expr | "(" cond ")" LOGIC "(" cond ")"
  function condition(): Binary {
    const first = peek();
    const compound = first.kind === "LPAREN" && parenHoldsCondition();
    const left = compound ? parenthesized() : expression();
    const op = compound ? expect("LOGIC", "AND or OR") : expect("COMPARE", "a comparison");
    const right = compound ? parenthesized() : expression();
    return { kind: "Binary", op: op.text, left, right, span: since(first) };
  }

  function parenthesized(): Binary {
    expect("LPAREN", "(");
    const inner = condition();
    expect("RPAREN", ")");
    return inner;
  }

  /**
   * A "(" can open either an expression or a condition. Only a condition contains
   * a comparison, so look for one before the matching ")".
   */
  function parenHoldsCondition(): boolean {
    let depth = 0;
    for (let offset = 0; ; offset += 1) {
      const { kind } = peek(offset);
      if (kind === "COMPARE") return true;
      if (kind === "NEWLINE" || kind === "EOF") return false;
      if (kind === "LPAREN") depth += 1;
      if (kind === "RPAREN" && --depth === 0) return false;
    }
  }

  // expr = term { ADD_OP term }
  function expression(): Expression {
    return leftAssociative("ADD_OP", term);
  }

  // term = factor { MUL_OP factor }
  function term(): Expression {
    return leftAssociative("MUL_OP", factor);
  }

  function leftAssociative(operator: TokenKind, operand: () => Expression): Expression {
    // Taken before the operand, so that an opening parenthesis belongs to this node.
    const first = peek();
    let left = operand();
    while (peek().kind === operator) {
      const op = next().text;
      const right = operand();
      left = { kind: "Binary", op, left, right, span: since(first) };
    }
    return left;
  }

  // factor = IDENT | NUMBER_LIT | "SELF" "." IDENT | "(" expr ")"
  function factor(): Expression {
    const first = peek();
    if (first.kind === "IDENT") {
      // Values kept in an object are reached only from its own methods (D-49).
      if (peek(1).kind === "DOT") fail('SELF before "."');
      return ident();
    }
    if (first.kind === "NUMBER_LIT") return number();
    if (first.kind === "SELF" && peek(1).kind === "DOT") {
      next();
      next();
      const name = ident().name;
      return { kind: "Field", name, span: since(first) };
    }
    expect("LPAREN", "an expression");
    const inner = expression();
    expect("RPAREN", ")");
    return inner;
  }

  return program();
}

/** `ast.json` (D-26). */
export function formatAst(ast: Program): string {
  return formatTree(ast);
}
