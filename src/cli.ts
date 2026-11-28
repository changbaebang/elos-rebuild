import { compile } from "./compile.ts";

const [command, file] = process.argv.slice(2);
if (!command || !file || !["compile", "run", "dump"].includes(command)) {
  console.error("usage: bun run elos <compile|run|dump> <file.elos>");
  process.exit(2);
}

const source = await Bun.file(file).text();
const result = compile(source);
if (result.error) {
  console.error(result.error.message);
  process.exit(1);
}
if (command === "compile") console.log(result.js);
if (command === "dump") console.log(JSON.stringify({ tokens: result.tokens, ast: result.ast, ir: result.ir }, null, 2));
if (command === "run") new Function(result.js ?? "")();
