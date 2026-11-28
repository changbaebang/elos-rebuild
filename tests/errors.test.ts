import { expect, test } from "bun:test";
import { ElosError } from "../src/errors.ts";

test("an ElosError names the line, column, stage, expected and found", () => {
  const error = new ElosError("parse", { line: 3, column: 5, start: 20, end: 21 }, "END", "end of file");
  expect(error.message).toBe("3:5 parse: expected END, found end of file");
});
