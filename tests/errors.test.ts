import { expect, test } from "bun:test";
import { ElosError } from "../src/errors.ts";
import { lex } from "../src/lexer.ts";
import { parse } from "../src/parser.ts";

const parseErrors = [
  ["a block without END", "WHILE : A < B\n   PRINT A\n", "3:1 parse: expected END, found end of file"],
  ["printing a number", "PRINT 3\n", '1:7 parse: expected a name, found "3"'],
  ["a single condition in parentheses", "IF : (N = 0)\n   PRINT N\nEND\n", "1:13 parse: expected AND or OR, found end of line"],
  ["a method without parameters", "A : FUNC_DEF\n   NAME : F\n   PARAMETER :\n", "3:15 parse: expected a type, found end of line"],
  ["an empty block", "WHILE : A < B\nEND\n", '2:1 parse: expected a statement, found "END"'],
  ["ELSE IF written as two words", "IF : A = B\n   PRINT A\nELSE IF : A = C\n", '3:6 parse: expected end of line, found "IF"'],
  ["a condition without a comparison", "WHILE : A\n", "1:10 parse: expected a comparison, found end of line"],
  ["an expression after TOP", "X := TOP + 1\n", '1:10 parse: expected end of line, found "+"'],
  ["a number as an argument", "B := A -> F(1)\n", '1:13 parse: expected a name, found "1"'],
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
