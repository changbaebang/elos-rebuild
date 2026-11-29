import { expect, test } from "bun:test";
import { ElosError } from "../src/errors.ts";
import { lex } from "../src/lexer.ts";
import { parse } from "../src/parser.ts";
import { lower } from "../src/lower.ts";
import { generate } from "../src/codegen.ts";

const method = (param: string, body: string) =>
  `A : FUNC_DEF\n   NAME : F\n   PARAMETER : NUMBER : ${param}\n   RETURN : NUMBER\n${body}END\n`;

const lowerErrors = [
  ["SELF outside a method", "X := SELF -> F(X)\n", '1:6 lower: expected a method around it, found "SELF"'],
  ["a SELF call statement outside a method", "SELF -> F(X)\n", '1:1 lower: expected a method around it, found "SELF"'],
  ["TOP outside a method", "X := TOP\n", '1:6 lower: expected a method around it, found "TOP"'],
  ["RETURN outside a method", "RETURN X\n", '1:1 lower: expected a method around it, found "RETURN"'],
  ["BREAK outside a loop", "BREAK\n", '1:1 lower: expected a loop around it, found "BREAK"'],
  ["CONTINUE in an IF outside a loop", "IF : 1 = 1\n   CONTINUE\nEND\n", '2:4 lower: expected a loop around it, found "CONTINUE"'],
  [
    "BREAK in a method that is inside a loop",
    `A := STACK()\nWHILE : 1 = 1\n${method("N", "   BREAK\n")}END\n`,
    '7:4 lower: expected a loop around it, found "BREAK"',
  ],
  ["a reserved variable name", "let := 1\n", '1:1 lower: expected a name JavaScript allows, found "let"'],
  ["a reserved name that is only read", "PRINT this\n", '1:7 lower: expected a name JavaScript allows, found "this"'],
  [
    "the runtime's name as a parameter",
    `A := STACK()\n${method("__elos", "   PRINT __elos\n")}`,
    '4:25 lower: expected a name JavaScript allows, found "__elos"',
  ],
  ["__proto__ as a method name", "A := STACK()\nA -> __proto__(A)\n", '2:1 lower: expected a name JavaScript allows, found "__proto__"'],
  [
    "a parameter name used twice",
    `A := STACK()\n${method("N , NUMBER : N", "   RETURN N\n")}`,
    '4:38 lower: expected a new parameter name, found "N"',
  ],
  ["a template used as a stack", "S : TEMPLATE : STACK\nS -> PUSH(1)\n", '2:1 lower: expected an instance, found "S"'],
  ["an instance made from a plain stack", "A := STACK()\nB := A()\n", '2:6 lower: expected a template, found "A"'],
  ["a first value on a plain stack", "A := STACK()\nA.TOTAL := 0\n", '2:1 lower: expected a template, found "A"'],
  [
    "a field the template does not have",
    "S : TEMPLATE : STACK\nS.TOTAL := 0\nS : FUNC_DEF\n NAME : F\n RETURN : NUMBER\n X := SELF.TOTL\nEND\n",
    '6:7 lower: expected a field of the template, found "TOTL"',
  ],
  ["a field outside a method", "X := SELF.TOTAL\n", '1:6 lower: expected a method around it, found "SELF"'],
  ["a template declared twice", "S : TEMPLATE : STACK\nS : TEMPLATE : STACK\n", '2:1 lower: expected a new template name, found "S"'],
  ["a template named like a variable", "S := 1\nS : TEMPLATE : STACK\n", '2:1 lower: expected a new template name, found "S"'],
  [
    "a template inside a block",
    "WHILE : 1 = 1\n S : TEMPLATE : STACK\nEND\n",
    '2:2 lower: expected it outside any block, found "TEMPLATE"',
  ],
  [
    "a template method after the first instance",
    "S : TEMPLATE : STACK\nA := S()\nS : FUNC_DEF\n NAME : F\n RETURN : NUMBER\n PRINT A\nEND\n",
    '3:1 lower: expected it before the first S(), found "FUNC_DEF"',
  ],
  ["a first value after the first instance", "S : TEMPLATE : STACK\nA := S()\nS.N := 0\n", '3:1 lower: expected it before the first S(), found "S.N"'],
  [
    "BASE with another method",
    "A := STACK()\nA : FUNC_DEF\n NAME : F\n RETURN : NUMBER\n BASE -> GET()\nEND\n",
    '5:2 lower: expected PUSH or POP, found "GET"',
  ],
  ["BASE outside a method", "BASE -> POP()\n", '1:1 lower: expected a method around it, found "BASE"'],
  ["reading a name that is never assigned", "PRINT Z\n", '1:7 lower: expected an assigned name, found "Z"'],
  [
    "a method on a name that is never assigned",
    "Q : FUNC_DEF\n NAME : F\n RETURN : NUMBER\n PRINT Q\nEND\n",
    '1:1 lower: expected an assigned name, found "Q"',
  ],
  [
    "reading a method's own variable outside it",
    `A := STACK()\n${method("N", "   Y := N\n")}PRINT Y\n`,
    '8:7 lower: expected an assigned name, found "Y"',
  ],
] as const;

for (const [name, source, message] of lowerErrors) {
  test(`lower rejects ${name}`, () => {
    let caught: unknown;
    try {
      lower(parse(lex(source)));
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(ElosError);
    expect((caught as ElosError).message).toBe(message);
  });
}

test("TOP of an empty stack stops the run and says where", () => {
  const source = `A := STACK()\n${method("N", "   X := TOP\n   RETURN X\n")}B := A -> F(A)\n`;
  const { js } = generate(lower(parse(lex(source))), false);
  expect(() => new Function(js)()).toThrow("6:9 run: expected a value on the stack, found an empty stack");
});

test.each([
  ["POP on an empty stack", "A := STACK()\nX := A -> POP()\n", "2:6 run: expected a value on the stack, found an empty stack"],
  [
    "BASE POP on an empty stack",
    "A := STACK()\nA : FUNC_DEF\n NAME : POP\n RETURN : NUMBER\n X := BASE -> POP()\nEND\nA -> POP()\n",
    "5:7 run: expected a value on the stack, found an empty stack",
  ],
  ["PUSH without a value", "A := STACK()\nA -> PUSH()\n", "2:1 run: expected a value to push, found nothing"],
  ["a method that does not exist", "A := STACK()\nA -> PUSH(1)\nX := A -> PEEK()\n", "3:6 run: expected a method named PEEK, found none"],
  [
    "a misspelled SELF call",
    "A := STACK()\nA : FUNC_DEF\n NAME : F\n RETURN : NUMBER\n SELF -> NOPE()\nEND\nA -> F()\n",
    "5:2 run: expected a method named NOPE, found none",
  ],
  ["a method call on a number", "X := 1\nX -> PUSH(1)\n", "2:1 run: expected a stack, found 1"],
  ["a method call on a string", 'S := "a"\nS -> F()\n', '2:1 run: expected a stack, found "a"'],
  ["a method call before the stack is made", "X -> PUSH(1)\nX := STACK()\n", "1:1 run: expected a stack, found nothing"],
])("%s stops the run and says where", (_, source, message) => {
  const { js } = generate(lower(parse(lex(source))), false);
  expect(() => new Function(js)()).toThrow(message);
});

test("a method name may be a JavaScript reserved word", () => {
  expect(() => lower(parse(lex("A := STACK()\nA -> new(A)\n")))).not.toThrow();
});

test("a method may read an outer name that is assigned further down", () => {
  const source = "A := STACK()\nA : FUNC_DEF\n NAME : F\n RETURN : NUMBER\n X := LATER\n RETURN X\nEND\nLATER := 1\nY := A -> F()\n";
  expect(() => new Function(generate(lower(parse(lex(source))), false).js)()).not.toThrow();
});

const parseErrors = [
  ["a block without END", "WHILE : A < B\n   PRINT A\n", "3:1 parse: expected END, found end of file"],
  ["printing a number", "PRINT 3\n", '1:7 parse: expected a name, found "3"'],
  ["a single condition in parentheses", "IF : (N = 0)\n   PRINT N\nEND\n", "1:13 parse: expected AND or OR, found end of line"],
  ["a method without parameters", "A : FUNC_DEF\n   NAME : F\n   PARAMETER :\n", "3:15 parse: expected a type, found end of line"],
  ["an empty block", "WHILE : A < B\nEND\n", '2:1 parse: expected a statement, found "END"'],
  ["ELSE IF written as two words", "IF : A = B\n   PRINT A\nELSE IF : A = C\n", '3:6 parse: expected end of line, found "IF"'],
  ["a condition without a comparison", "WHILE : A\n", "1:10 parse: expected a comparison, found end of line"],
  ["an expression after TOP", "X := TOP + 1\n", '1:10 parse: expected end of line, found "+"'],
  ["a string as an argument", 'B := A -> F("x")\n', '1:13 parse: expected a name or a number, found "\\"x\\""'],
  ["a field read from outside", "X := A.TOTAL\n", '1:6 parse: expected SELF before ".", found "A"'],
  ["a name as a first value", "S.N := X\n", '1:8 parse: expected a number, a string or STACK(), found "X"'],
  ["a template of something else", "S : TEMPLATE : NUMBER\n", '1:16 parse: expected STACK, found "NUMBER"'],
] as const;

for (const [name, source, message] of parseErrors) {
  test(`parse rejects ${name}`, () => {
    let caught: unknown;
    try {
      parse(lex(source));
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(ElosError);
    expect((caught as ElosError).message).toBe(message);
  });
}

const lexErrors = [
  ["an unknown character", "A := 1 @ 2\n", '1:8 lex: expected a token, found "@"'],
  ["a string that is not closed", 'A := "hi\n', '1:6 lex: expected closing ", found end of line'],
  ["an unknown escape", 'A := "a\\n"\n', '1:8 lex: expected \\" or \\\\, found \\n'],
  ["letters stuck to a number", "A := 12abc\n", '1:8 lex: expected end of number, found "a"'],
] as const;

for (const [name, source, message] of lexErrors) {
  test(`lex rejects ${name}`, () => {
    let caught: unknown;
    try {
      lex(source);
    } catch (error) {
      caught = error;
    }
    expect(caught).toBeInstanceOf(ElosError);
    expect((caught as ElosError).message).toBe(message);
  });
}

test("an ElosError names the line, column, stage, expected and found", () => {
  const error = new ElosError("parse", { line: 3, column: 5, start: 20, end: 21 }, "END", "end of file");
  expect(error.message).toBe("3:5 parse: expected END, found end of file");
});
