import { describe, expect, test } from "bun:test";
import { readdirSync, existsSync, readFileSync, writeFileSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { compile, run as runTraced } from "../src/compile.ts";
import { build, examples } from "../scripts/build.ts";
import { formatTokens, lex } from "../src/lexer.ts";
import { formatAst, parse } from "../src/parser.ts";
import { formatIr, lower } from "../src/lower.ts";
import { generate } from "../src/codegen.ts";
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

    test(`${name}: out.js`, () => {
      expectGolden(join(goldenRoot, name, "out.js"), compileJs(readInput()).js);
    });

    test(`${name}: stdout`, () => {
      expectGolden(join(goldenRoot, name, "stdout.txt"), run(readInput()).map((line) => `${line}\n`).join(""));
    });

    test(`${name}: the line map points from generated lines to source lines`, () => {
      const source = readInput();
      const { js, lineMap } = compileJs(source);
      expect(lineMap.length).toBeGreaterThan(0);
      for (const { jsLine, elosLine } of lineMap) {
        expect(js.split("\n")[jsLine - 1]?.trim()).toBeTruthy();
        expect(source.split("\n")[elosLine - 1]?.trim()).toBeTruthy();
      }
    });
  }
});

const compileJs = (source: string) => generate(lower(parse(lex(source))), false);

/** Runs a program and returns the lines it printed, by standing in for `console`. */
function run(source: string): string[] {
  const printed: string[] = [];
  new Function("console", compileJs(source).js)({ log: (line: string) => printed.push(line) });
  return printed;
}

describe("generated code", () => {
  test("each mapped line holds the translation of its source line", () => {
    const source = "X := 1\nIF : X = 1\n   PRINT X\nELSEIF : X = 2\n   BREAK_ME := 2\nEND\n";
    const { js, lineMap } = compileJs(source);
    const lines = js.split("\n");
    expect(lineMap.map(({ jsLine, elosLine }) => `${elosLine}: ${lines[jsLine - 1]!.trim()}`)).toEqual([
      "1: var X = 1;",
      "2: if (X === 1) {",
      "3: __elos.print(X);",
      "4: } else if (X === 2) {",
      "5: var BREAK_ME = 2;",
    ]);
  });

  test("parentheses are kept only where the order of calculation needs them", () => {
    const source =
      "A := 1\nX := (A + 2) * 3 - (4 - 5) + (6 * 7)\n" +
      "IF : ((A = 1) AND (A <> 2)) OR (A > 0)\n   PRINT X\nEND\n";
    const { js } = compileJs(source);
    expect(js).toContain("var X = (A + 2) * 3 - (4 - 5) + 6 * 7;");
    expect(js).toContain("if (((A === 1) && (A !== 2)) || (A > 0)) {");
  });

  test("a stack prints the way it was built", () => {
    expect(run("A := STACK()\nB := STACK(A)\nN := 4\nC := STACK(N)\nPRINT A\nPRINT B\nPRINT C\n")).toEqual([
      "STACK()",
      "STACK(STACK())",
      "STACK(4)",
    ]);
  });

  test("names the runtime uses are free for variables and methods", () => {
    const source =
      "console := 1\nString := 2\nA := STACK(console)\n" +
      "A : FUNC_DEF\n NAME : items\n PARAMETER : NUMBER : N\n RETURN : NUMBER\n X := TOP\n RETURN X\nEND\n" +
      "R := A -> items(String)\nPRINT R\n";
    expect(run(source)).toEqual(["1"]);
  });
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
    `A := STACK()\nA : FUNC_DEF\n NAME : F\n PARAMETER : NUMBER : P\n RETURN : NUMBER\n${body}END\n`;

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
      "Declare A",
      "[Declare X, Assign P, Assign X]",
      "Assign X",
    ]);
  });
});

describe("compile", () => {
  test("fills every stage of a correct program", () => {
    const result = compile("X := 1\nPRINT X\n");
    expect(result.error).toBeNull();
    expect([result.tokens, result.ast, result.ir, result.js].every((stage) => stage !== null)).toBe(true);
    expect(result.lineMap.map((entry) => entry.elosLine)).toEqual([1, 2]);
  });

  test.each([
    ["lex", "X := @\n", []],
    ["parse", "PRINT 3\n", ["tokens"]],
    ["lower", "BREAK\n", ["tokens", "ast"]],
  ] as const)("keeps the stages before a %s error", (stage, source, filled) => {
    const result = compile(source);
    expect(result.error?.stage).toBe(stage);
    expect((["tokens", "ast", "ir", "js"] as const).filter((key) => result[key] !== null)).toEqual([...filled]);
  });
});

/** Compiles with tracing on and runs the result, as the playground does. */
const traced = (source: string) => runTraced(compile(source, { trace: true }).js!);

describe("step by step", () => {
  const sum = () => readFileSync(join(goldenRoot, "sum", "input.elos"), "utf8");

  for (const name of cases) {
    test(`${name}: tracing prints the same output and ends after the last statement`, () => {
      const result = traced(readFileSync(join(goldenRoot, name, "input.elos"), "utf8"));
      expect(result.error).toBeNull();
      expect(result.output.map((line) => `${line}\n`).join("")).toBe(
        readFileSync(join(goldenRoot, name, "stdout.txt"), "utf8"),
      );
      expect(result.steps.at(-1)?.line).toBeNull();
      expect(result.steps.at(-1)?.printed).toBe(result.output.length);
    });
  }

  test("records one step before each statement, in the order they run", () => {
    expect(traced(sum()).steps.map((step) => step.line)).toEqual([1, 2, 11, 13, 15, 7, 8, 17, null]);
  });

  test("stacks one frame per call, each with its own variables", () => {
    const inside = traced(sum()).steps.find((step) => step.line === 7)!;
    expect(inside.frames).toEqual([
      {
        name: "프로그램",
        variables: [
          { name: "A", value: "STACK()" },
          { name: "N1", value: "4" },
          { name: "N2", value: "6" },
        ],
      },
      {
        name: "A.SUM",
        self: 1,
        variables: [
          { name: "N1", value: "4" },
          { name: "N2", value: "6" },
        ],
      },
    ]);
  });

  test("shows each object with its names, contents and methods at that moment", () => {
    const { steps } = traced(sum());
    const card = { id: 1, type: "STACK", names: ["A"], contents: [], fields: [] };
    expect(steps[1]!.objects).toEqual([{ ...card, methods: [] }]);
    expect(steps[2]!.objects).toEqual([{ ...card, methods: ["SUM"] }]);
  });

  test("lists an object that only another object holds", () => {
    const { steps } = traced('S := "hi"\nA := STACK(S)\nB := STACK(A)\nA := STACK()\nPRINT B\n');
    expect(steps.at(-1)!.objects.map((card) => [card.names, card.contents])).toEqual([
      [["A"], []],
      [["B"], ['STACK("hi")']],
      [[], ['"hi"']],
    ]);
  });

  test("shows how an instance changes inside its own PUSH", () => {
    const source = readFileSync(join(goldenRoot, "03-sum-stack", "input.elos"), "utf8");
    const states = traced(source).steps.flatMap((step) => {
      const self = step.frames.at(-1)!.self;
      const card = step.objects.find((each) => each.id === self);
      return card && step.line! <= 10 ? [`${step.line}: [${card.contents}] ${card.fields[0]!.value}`] : [];
    });
    // Line 8 pushes and line 9 adds to the total.
    expect(states.slice(0, 4)).toEqual(["8: [] 0", "9: [1] 0", "8: [1] 1", "9: [1,2] 1"]);
  });

  test("lists the stack an instance keeps in a field under both of its names", () => {
    const source = readFileSync(join(goldenRoot, "06-max-stack", "input.elos"), "utf8");
    const cards = traced(source).steps.at(-1)!.objects;
    expect(cards.map(({ type, names, contents }) => ({ type, names, contents }))).toEqual([
      { type: "MAX_STACK", names: ["S"], contents: ["3"] },
      { type: "STACK", names: ["S.OLD_MAXES"], contents: ["0"] },
    ]);
    expect(cards[0]!.fields).toEqual([
      { name: "CURRENT", value: "3" },
      { name: "OLD_MAXES", value: "STACK(0)" },
    ]);
    expect(cards[0]!.methods).toEqual(["PUSH", "POP", "GET_MAX"]);
  });

  test("stops an endless loop", () => {
    const result = traced("X := 1\nWHILE : X = 1\n   X := 1\nEND\n");
    expect(result.error).toBe("run: stopped after 10000 steps");
    expect(result.steps.length).toBe(10_000);
  });

  test("stops endless recursion", () => {
    const result = traced(
      "A := STACK()\nA : FUNC_DEF\n NAME : F\n PARAMETER : NUMBER : N\n RETURN : NUMBER\n" +
        " X := SELF -> F(N)\n RETURN X\nEND\nN := 1\nY := A -> F(N)\n",
    );
    expect(result.error).toBe("run: stopped after 100 nested calls");
    expect(result.steps.at(-1)!.frames.length).toBe(101);
  });

  test("keeps the steps that led to a run time error", () => {
    const result = traced("A := STACK()\nA : FUNC_DEF\n NAME : F\n PARAMETER : NUMBER : N\n RETURN : NUMBER\n X := TOP\nEND\nY := A -> F(A)\n");
    expect(result.error).toBe("6:7 run: expected a value on the stack, found an empty stack");
    expect(result.steps.at(-1)!.line).toBe(6);
  });
});

describe("command line", () => {
  const repo = join(import.meta.dir, "..");
  const elos = (command: string, file: string) => {
    const { exitCode, stdout, stderr } = Bun.spawnSync([process.execPath, "src/cli.ts", command, file], { cwd: repo });
    return { exitCode, stdout: stdout.toString(), stderr: stderr.toString() };
  };
  const input = join(goldenRoot, "sum", "input.elos");
  const withFile = (text: string, use: (file: string) => void) => {
    const folder = mkdtempSync(join(tmpdir(), "elos-"));
    try {
      const file = join(folder, "input.elos");
      writeFileSync(file, text);
      use(file);
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  };

  test("run prints what the program prints", () => {
    expect(elos("run", input)).toEqual({ exitCode: 0, stdout: "10\n", stderr: "" });
  });

  test("compile prints the generated JavaScript", () => {
    expect(elos("compile", input).stdout).toBe(readFileSync(join(goldenRoot, "sum", "out.js"), "utf8"));
  });

  test("dump prints the stages that succeeded, then the error", () => {
    withFile("BREAK\n", (file) => {
      const result = elos("dump", file);
      expect(result.exitCode).toBe(1);
      expect(result.stdout).toStartWith('== tokens\n1:1 0-5 JUMP "BREAK"\n');
      expect(result.stdout).toContain("== ast\n{");
      expect(result.stdout).not.toContain("== ir");
      expect(result.stderr).toBe('1:1 lower: expected a loop around it, found "BREAK"\n');
    });
  });

  test("a run time error ends with its message and no stack trace", () => {
    withFile("A := STACK()\nA -> PEEK()\n", (file) => {
      const stderr = "2:1 run: expected a method named PEEK, found none\n";
      expect(elos("run", file)).toEqual({ exitCode: 1, stdout: "", stderr });
    });
  });

  test("a byte order mark at the start of a file is skipped", () => {
    withFile("﻿X := 1\nPRINT X\n", (file) => {
      expect(elos("run", file).stdout).toBe("1\n");
    });
  });
});

describe("playground build", () => {
  test("lists the basics and then the stack lessons, leaving out the folders without a title", async () => {
    const list = await examples();
    expect(list.map((example) => `${example.group}/${example.name}`)).toEqual([
      ...["basic-1-values", "basic-2-loop", "sum"].map((name) => `기본 문법/${name}`),
      ...["01-lifo", "02-undo", "03-sum-stack", "04-twice-stack", "05-postfix", "06-max-stack", "07-peek"].map(
        (name) => `스택 배우기/${name}`,
      ),
    ]);
    expect(cases.filter((name) => !list.some((example) => example.name === name)).sort()).toEqual([
      "control",
      "expr",
      "self",
    ]);
    expect(list[0]!.title).toBe("기본 1. 값과 계산");
    expect(list[0]!.source).toBe(readFileSync(join(goldenRoot, "basic-1-values", "input.elos"), "utf8"));
  });

  test("writes a page that loads its files by relative path", async () => {
    const folder = mkdtempSync(join(tmpdir(), "elos-dist-"));
    try {
      await build(folder);
      expect(readdirSync(folder).sort()).toEqual(["examples.json", "index.html", "main.js"]);
      expect(readFileSync(join(folder, "index.html"), "utf8")).toContain('src="./main.js"');
      expect(readFileSync(join(folder, "main.js"), "utf8")).toContain("./examples.json");
    } finally {
      rmSync(folder, { recursive: true, force: true });
    }
  });
});

describe("stacks and templates", () => {
  const method = (target: string, name: string, param: string, body: string) =>
    `${target} : FUNC_DEF\n NAME : ${name}\n${param ? ` PARAMETER : NUMBER : ${param}\n` : ""} RETURN : NUMBER\n${body}END\n`;

  test("a template translates to an object that instances are made from", () => {
    const source = [
      "S : TEMPLATE : STACK",
      "S.TOTAL := 0",
      "S.HISTORY := STACK()",
      "",
      "S : FUNC_DEF",
      "   NAME : PUSH",
      "   PARAMETER : NUMBER : X",
      "   RETURN : NUMBER",
      "   BASE -> PUSH(X)",
      "   SELF.TOTAL := SELF.TOTAL + X",
      "END",
      "",
      "S : FUNC_DEF",
      "   NAME : POP",
      "   RETURN : NUMBER",
      "   X := BASE -> POP()",
      "   RETURN X",
      "END",
      "",
      "A := S()",
      "A -> PUSH(1)",
      "Y := A -> POP()",
      "",
    ].join("\n");
    const { js } = compileJs(source);
    expect(js.slice(js.indexOf("(function () {"))).toBe(
      [
        "(function () {",
        '  var S = __elos.template("S");',
        "  S.$TOTAL = 0;",
        "  S.$HISTORY = __elos.stack();",
        "  S.PUSH = function (X) {",
        "    __elos.push(this, X, 9, 4);",
        "    this.$TOTAL = this.$TOTAL + X;",
        "  };",
        "  S.POP = function () {",
        "    var X = __elos.pop(this, 16, 9);",
        "    return X;",
        "  };",
        "  var A = __elos.create(S);",
        '  __elos.at(21, 1, A, "PUSH").PUSH(1);',
        '  var Y = __elos.at(22, 6, A, "POP").POP();',
        "})();",
        "",
      ].join("\n"),
    );
  });

  test("a stack prints bottom to top, under the name of its template", () => {
    const source =
      "S : TEMPLATE : STACK\nA := S()\nA -> PUSH(1)\nA -> PUSH(2)\nPRINT A\n" +
      "B := STACK()\nPRINT B\nB -> PUSH(A)\nPRINT B\nB -> PUSH(B)\nPRINT B\n";
    expect(run(source)).toEqual(["S(1, 2)", "STACK()", "STACK(S(1, 2))", "STACK(S(1, 2), ...)"]);
  });

  test("each instance gets its own values and its own field stack", () => {
    const source =
      "S : TEMPLATE : STACK\nS.N := 0\nS.H := STACK()\n" +
      method("S", "ADD", "V", " H := SELF.H\n H -> PUSH(V)\n SELF.N := SELF.N + V\n") +
      method("S", "SHOW", "", " H := SELF.H\n PRINT H\n N := SELF.N\n PRINT N\n") +
      "A := S()\nB := S()\nA -> ADD(1)\nB -> ADD(2)\nA -> SHOW()\nB -> SHOW()\n";
    expect(run(source)).toEqual(["STACK(1)", "1", "STACK(2)", "2"]);
  });

  test("SELF calls the redefined method and BASE the built-in one, also on a plain instance", () => {
    const source =
      "A := STACK()\n" +
      method("A", "PUSH", "X", " D := X * 10\n BASE -> PUSH(D)\n") +
      method("A", "ADD_ONE", "", " SELF -> PUSH(1)\n V := TOP\n RETURN V\n") +
      "R := A -> ADD_ONE()\nPRINT R\nPRINT A\n";
    expect(run(source)).toEqual(["10", "STACK(10)"]);
  });
});
