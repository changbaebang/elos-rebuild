import { describe, expect, test } from "bun:test";
import { readdirSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { formatTokens, lex } from "../src/lexer.ts";
import { formatAst, parse } from "../src/parser.ts";
import { formatIr, lower } from "../src/lower.ts";
import type { IrStmt } from "../src/ir.ts";

const goldenRoot = join(import.meta.dir, "golden");
const cases = readdirSync(goldenRoot, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name);

function expectGolden(path: string, actual: string): void {
  if (process.env.UPDATE_GOLDEN === "1") writeFileSync(path, actual);
  expect(actual).toBe(readFileSync(path, "utf8"));
}

/** Walks any tree; a node is an object with a span. */
function expectNested(value: unknown, parent?: { start: number; end: number }): void {
  if (typeof value !== "object" || value === null) return;
  const span = (value as { span?: { start: number; end: number } }).span;
  if (span && parent) {
    expect(span.start).toBeGreaterThanOrEqual(parent.start);
    expect(span.end).toBeLessThanOrEqual(parent.end);
  }
  for (const [key, child] of Object.entries(value)) {
    if (key !== "span") expectNested(child, span ?? parent);
  }
}

describe("golden examples", () => {
  test("there is at least one example", () => {
    expect(cases.length).toBeGreaterThan(0);
  });

  for (const name of cases) {
    test(`${name} has an input and an expected stdout`, () => {
      expect(existsSync(join(goldenRoot, name, "input.elos"))).toBe(true);
      expect(existsSync(join(goldenRoot, name, "stdout.txt"))).toBe(true);
    });

    const readInput = () => readFileSync(join(goldenRoot, name, "input.elos"), "utf8");
    const position = ({ kind, span }: ReturnType<typeof lex>[number]) => [kind, span.line, span.column];

    test(`${name}: tokens.txt`, () => {
      expectGolden(join(goldenRoot, name, "tokens.txt"), formatTokens(lex(readInput())));
    });

    test(`${name}: every token text is the source at its span`, () => {
      const source = readInput();
      for (const token of lex(source)) {
        expect(token.text).toBe(source.slice(token.span.start, token.span.end));
      }
    });

    test(`${name}: CRLF gives the same kinds, lines and columns`, () => {
      const source = readInput();
      expect(lex(source.replaceAll("\n", "\r\n")).map(position)).toEqual(lex(source).map(position));
    });

    test(`${name}: a missing final newline gives the same kinds`, () => {
      const source = readInput();
      expect(lex(source.trimEnd()).map((t) => t.kind)).toEqual(lex(source).map((t) => t.kind));
    });

    test(`${name}: ast.json`, () => {
      expectGolden(join(goldenRoot, name, "ast.json"), formatAst(parse(lex(readInput()))));
    });

    test(`${name}: every AST span lies inside its parent's span`, () => {
      expectNested(parse(lex(readInput())));
    });

    test(`${name}: ir.json`, () => {
      expectGolden(join(goldenRoot, name, "ir.json"), formatIr(lower(parse(lex(readInput())))));
    });

    test(`${name}: every IR span lies inside its parent's span`, () => {
      expectNested(lower(parse(lex(readInput()))));
    });

    // Turn each todo into a real comparison as the stage lands (DESIGN.md section 8).
    test.todo(`${name}: out.js`);
    test.todo(`${name}: stdout`);
  }
});

/** Lists `Declare x` and `Assign x` in source order, with method bodies in brackets. */
function bindings(body: IrStmt[]): string[] {
  return body.flatMap((stmt) => {
    switch (stmt.kind) {
      case "Declare":
      case "Assign":
        return [`${stmt.kind} ${stmt.name}`];
      case "If":
        return [...stmt.branches.flatMap((branch) => bindings(branch.body)), ...bindings(stmt.otherwise ?? [])];
      case "Loop":
        return bindings(stmt.body);
      case "DefineMethod":
        return [`[${bindings(stmt.body).join(", ")}]`];
      default:
        return [];
    }
  });
}

describe("lowering scopes", () => {
  const lowered = (source: string) => bindings(lower(parse(lex(source))).body);
  const method = (body: string) =>
    `A : FUNC_DEF\n NAME : F\n PARAMETER : NUMBER : P\n RETURN : NUMBER\n${body}END\n`;

  test("the first assignment declares and later ones assign", () => {
    expect(lowered("X := 1\nX := 2\n")).toEqual(["Declare X", "Assign X"]);
  });

  test("a block does not open a scope", () => {
    expect(lowered("WHILE : 1 = 1\n X := 1\nEND\nIF : X = 1\n X := 2\nELSE\n Y := 3\nEND\nY := 4\n")).toEqual([
      "Declare X",
      "Assign X",
      "Declare Y",
      "Assign Y",
    ]);
  });

  test("a method has its own scope in which parameters are already declared", () => {
    expect(lowered(`X := 1\n${method(" X := 2\n P := 3\n X := 4\n")}X := 5\n`)).toEqual([
      "Declare X",
      "[Declare X, Assign P, Assign X]",
      "Assign X",
    ]);
  });
});
