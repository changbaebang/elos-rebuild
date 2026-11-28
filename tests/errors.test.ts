import { expect, test } from "bun:test";
import { ElosError } from "../src/errors.ts";
import { lex } from "../src/lexer.ts";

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
