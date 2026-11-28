// These are JavaScript texts, not code that runs here. Their backquotes and ${ are escaped.

const VALUES = `  // Contents live under a symbol, so that no method name can collide with them.
  const items = Symbol("items");

  function show(value) {
    if (typeof value !== "object") return String(value);
    return value[items].length === 0 ? "STACK()" : \`STACK(\${show(value[items][0])})\`;
  }`;

const MEMBERS = `    stack(...initial) {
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
    },`;

// Only for the playground (DESIGN.md section 12.2). Records go to __trace, which compile.ts passes in.
const TRACE = `
  const calls = [{ name: "프로그램" }];
  const ids = new WeakMap();
  let lastId = 0;

  // Like show, but with strings quoted, so that "4" and 4 look different.
  function describe(value) {
    if (typeof value === "string") return JSON.stringify(value);
    if (typeof value !== "object") return String(value);
    return value[items].length === 0 ? "STACK()" : \`STACK(\${describe(value[items][0])})\`;
  }

  /** Records what every call holds just before the statement on this line. */
  function step(line, scope) {
    const call = calls[calls.length - 1];
    // A name that has not been assigned yet is left out.
    call.entries = Object.entries(scope).filter(([, value]) => value !== undefined);
    const variables = call.entries.map(([name, value]) => ({ name, value: describe(value) }));
    // A caller's variables cannot change while it waits, so its frame is reused.
    call.frame = { name: call.name, variables };

    const cards = new Map();
    function visit(value, name) {
      if (typeof value !== "object") return;
      let card = cards.get(value);
      if (!card) {
        if (!ids.has(value)) ids.set(value, ++lastId);
        card = { id: ids.get(value), names: [], contents: value[items].map(describe), methods: Object.keys(value) };
        cards.set(value, card);
        value[items].forEach((inner) => visit(inner));
      }
      if (name && !card.names.includes(name)) card.names.push(name);
    }
    for (const each of calls) for (const [name, value] of each.entries) visit(value, name);

    __trace.record({ line, frames: calls.map((each) => each.frame), objects: [...cards.values()] });
  }

  function enter(name) {
    __trace.enter(calls.length);
    calls.push({ name, entries: [] });
  }

  function leave() {
    calls.pop();
  }`;

/**
 * Source of the __elos runtime placed at the top of generated JS: stack, top and print,
 * and with trace also step, enter and leave.
 */
export function runtimeSource(trace = false): string {
  return [
    "const __elos = (() => {",
    VALUES,
    ...(trace ? [TRACE] : []),
    "",
    "  return {",
    ...(trace ? ["    step,", "    enter,", "    leave,"] : []),
    MEMBERS,
    "  };",
    "})();",
  ].join("\n");
}
