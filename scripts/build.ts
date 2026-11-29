// Builds the playground into web/dist. scripts/dev.ts serves the same pieces. No dependencies.
import { existsSync, mkdirSync, readdirSync } from "node:fs";
import { join } from "node:path";

const root = join(import.meta.dir, "..");
const golden = join(root, "tests", "golden");
export const web = join(root, "web");

export type Example = { name: string; title: string; group: string; source: string };

/** Folders that start with a number are the stack lessons; the other listed ones show the basics (D-52). */
const isLesson = (name: string) => /^\d/.test(name);

/**
 * The golden examples with a title.txt are the playground's examples (DESIGN.md section 12.3):
 * the basics first, then the stack lessons, each in the order of their folder names.
 */
export async function examples(): Promise<Example[]> {
  const names = readdirSync(golden, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && existsSync(join(golden, entry.name, "title.txt")))
    .map((entry) => entry.name)
    .sort((a, b) => Number(isLesson(a)) - Number(isLesson(b)) || a.localeCompare(b));
  return Promise.all(
    names.map(async (name) => ({
      name,
      title: (await Bun.file(join(golden, name, "title.txt")).text()).trim(),
      group: isLesson(name) ? "스택 배우기" : "기본 문법",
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
