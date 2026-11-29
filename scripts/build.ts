// Builds the playground into web/dist. scripts/dev.ts serves the same pieces. No dependencies.
import { mkdirSync, readdirSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dir, "..");
const golden = join(root, "tests", "golden");
export const web = join(root, "web");

export type Example = { name: string; title: string; group: string; source: string };

/** Folders that start with a number are the lessons; the others exercise the compiler (D-52). */
const isLesson = (name: string) => /^\d/.test(name);

/**
 * The golden examples are the playground's examples (DESIGN.md section 12.3):
 * the lessons in order, then the compiler examples with the original first.
 */
export async function examples(): Promise<Example[]> {
  const rank = (name: string) => (isLesson(name) ? 0 : name === "sum" ? 1 : 2);
  const names = readdirSync(golden, { withFileTypes: true })
    .filter((entry) => entry.isDirectory())
    .map((entry) => entry.name)
    .sort((a, b) => rank(a) - rank(b) || a.localeCompare(b));
  return Promise.all(
    names.map(async (name) => ({
      name,
      title: (await Bun.file(join(golden, name, "title.txt")).text()).trim(),
      group: isLesson(name) ? "스택 배우기" : "컴파일러 예제",
      source: await Bun.file(join(golden, name, "input.elos")).text(),
    })),
  );
}

/** web/main.ts and what it imports, as one browser script. */
export async function bundle(): Promise<string> {
  const result = await Bun.build({ entrypoints: [join(web, "main.ts")], target: "browser" });
  if (!result.success) throw new Error(result.logs.map(String).join("\n"));
  return result.outputs[0]!.text();
}

export async function build(outdir: string): Promise<void> {
  mkdirSync(outdir, { recursive: true });
  await Bun.write(join(outdir, "index.html"), Bun.file(join(web, "index.html")));
  await Bun.write(join(outdir, "main.js"), await bundle());
  await Bun.write(join(outdir, "examples.json"), JSON.stringify(await examples()));
}

if (import.meta.main) {
  const outdir = join(web, "dist");
  await build(outdir);
  console.log(`built ${outdir}`);
}
