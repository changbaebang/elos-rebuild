import { compile } from "./compile.ts";
import { formatTokens } from "./lexer.ts";
import { formatAst } from "./parser.ts";
import { formatIr } from "./lower.ts";

const [command, file] = process.argv.slice(2);
if (!command || !file || !["compile", "run", "dump"].includes(command)) {
  console.error("usage: bun run elos <compile|run|dump> <file.elos>");
  process.exit(2);
}

function fail(message: string): void {
  console.error(message);
  // Setting the code instead of exiting lets piped output finish.
  process.exitCode = 1;
}

async function main(command: string, file: string): Promise<void> {
  if (!(await Bun.file(file).exists())) return fail(`no such file: ${file}`);
  const { tokens, ast, ir, js, error } = compile(await Bun.file(file).text());

  if (command === "dump") {
    // Whatever compiled is worth seeing, even when a later stage failed.
    if (tokens) process.stdout.write(`== tokens\n${formatTokens(tokens)}`);
    if (ast) process.stdout.write(`== ast\n${formatAst(ast)}`);
    if (ir) process.stdout.write(`== ir\n${formatIr(ir)}`);
  }
  if (error) return fail(error.message);
  if (command === "compile") process.stdout.write(js!);
  if (command === "run") {
    try {
      new Function(js!)();
    } catch (thrown) {
      fail(thrown instanceof Error ? thrown.message : String(thrown));
    }
  }
}

await main(command, file);
