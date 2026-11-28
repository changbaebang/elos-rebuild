import { describe, expect, test } from "bun:test";
import { readdirSync, existsSync } from "node:fs";
import { join } from "node:path";

const goldenRoot = join(import.meta.dir, "golden");
const cases = readdirSync(goldenRoot, { withFileTypes: true })
  .filter((entry) => entry.isDirectory())
  .map((entry) => entry.name);

describe("golden examples", () => {
  test("there is at least one example", () => {
    expect(cases.length).toBeGreaterThan(0);
  });

  for (const name of cases) {
    test(`${name} has an input and an expected stdout`, () => {
      expect(existsSync(join(goldenRoot, name, "input.elos"))).toBe(true);
      expect(existsSync(join(goldenRoot, name, "stdout.txt"))).toBe(true);
    });

    // Turn each todo into a real comparison as the stage lands (DESIGN.md section 8).
    test.todo(`${name}: tokens.txt`);
    test.todo(`${name}: ast.json`);
    test.todo(`${name}: ir.json`);
    test.todo(`${name}: out.js`);
    test.todo(`${name}: stdout`);
  }
});
