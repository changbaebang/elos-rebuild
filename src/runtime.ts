// This is JavaScript text, not code that runs here. Its backquotes and ${ are escaped.
const SOURCE = `const __elos = (() => {
  // Contents live under a symbol, so that no method name can collide with them.
  const items = Symbol("items");

  function show(value) {
    if (typeof value !== "object") return String(value);
    return value[items].length === 0 ? "STACK()" : \`STACK(\${show(value[items][0])})\`;
  }

  return {
    stack(...initial) {
      return { __proto__: null, [items]: initial };
    },
    top(self, line, column) {
      if (self[items].length === 0) {
        throw new Error(\`\${line}:\${column} run: expected a value on the stack, found an empty stack\`);
      }
      return self[items][0];
    },
    print(value) {
      console.log(show(value));
    },
  };
})();`;

/** Source of the __elos runtime (stack, top, print) placed at the top of generated JS. */
export function runtimeSource(): string {
  return SOURCE;
}
