// These are JavaScript texts, not code that runs here. Their backquotes and ${ are escaped.

const VALUES = `  // Contents and template names live under symbols, so that no method name can collide with them.
  const items = Symbol("items");
  const title = Symbol("title");

  function show(value, format = String, seen = []) {
    if (typeof value !== "object") return format(value);
    // A stack can be pushed onto itself.
    if (seen.includes(value)) return "...";
    const inside = value[items].map((each) => show(each, format, [...seen, value]));
    return \`\${value[title] ?? "STACK"}(\${inside.join(", ")})\`;
  }

  // Where the latest PUSH or POP call stands, for the errors of the built-in methods.
  let position = [];

  function push(self, value, line, column) {
    if (value === undefined) {
      throw new Error(\`\${line}:\${column} run: expected a value to push, found nothing\`);
    }
    self[items].push(value);
  }

  function filled(self, line, column) {
    if (self[items].length === 0) {
      throw new Error(\`\${line}:\${column} run: expected a value on the stack, found an empty stack\`);
    }
    return self[items];
  }

  // What a stack does until a method of the same name replaces it.
  const base = {
    __proto__: null,
    PUSH(value) {
      push(this, value, ...position);
    },
    POP() {
      return filled(this, ...position).pop();
    },
  };

  function stack(...initial) {
    return { __proto__: base, [items]: initial };
  }`;

const MEMBERS = `    stack,
    push,
    template(name) {
      return { __proto__: base, [title]: name };
    },
    create(template) {
      const made = { __proto__: template, [items]: [] };
      // Fields start with $. A first stack is a new one for every instance.
      for (const key of Object.keys(template)) {
        if (key[0] === "$") made[key] = typeof template[key] === "object" ? stack() : template[key];
      }
      return made;
    },
    at(line, column, target, name) {
      if (typeof target !== "object") {
        const found = target === undefined ? "nothing" : typeof target === "string" ? JSON.stringify(target) : target;
        throw new Error(\`\${line}:\${column} run: expected a stack, found \${found}\`);
      }
      if (typeof target[name] !== "function") {
        throw new Error(\`\${line}:\${column} run: expected a method named \${name}, found none\`);
      }
      position = [line, column];
      return target;
    },
    pop(self, line, column) {
      return filled(self, line, column).pop();
    },
    top(self, line, column) {
      const values = filled(self, line, column);
      return values[values.length - 1];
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
  const describe = (value) => show(value, (each) => (typeof each === "string" ? JSON.stringify(each) : String(each)));

  // A stack's own methods and those of its template, not the built-in ones.
  function methodsOf(value) {
    const names = [];
    for (let each = value; each !== base; each = Object.getPrototypeOf(each)) {
      names.push(...Object.keys(each).filter((key) => key[0] !== "$"));
    }
    return [...new Set(names)];
  }

  /** Records what every call holds just before the statement on this line. */
  function step(line, scope, self) {
    const call = calls[calls.length - 1];
    // A name that has not been assigned yet is left out.
    call.entries = Object.entries(scope).filter(([, value]) => value !== undefined);
    call.self = self;

    const cards = new Map();
    function card(value) {
      if (typeof value !== "object") return null;
      if (!cards.has(value)) {
        if (!ids.has(value)) ids.set(value, ++lastId);
        const type = value[title] ?? "STACK";
        cards.set(value, { id: ids.get(value), type, names: [], contents: [], fields: [], methods: methodsOf(value) });
      }
      return cards.get(value);
    }
    function name(value, label) {
      const found = card(value);
      if (found && !found.names.includes(label)) found.names.push(label);
    }

    for (const each of calls) {
      for (const [label, value] of each.entries) name(value, label);
      if (each.self) card(each.self);
    }
    // The map grows while it is walked, so stacks held by stacks get cards too.
    for (const [value, found] of cards) {
      found.contents = value[items].map(describe);
      value[items].forEach(card);
      for (const key of Object.keys(value).filter((each) => each[0] === "$")) {
        found.fields.push({ name: key.slice(1), value: describe(value[key]) });
        name(value[key], \`\${found.names[0] ?? \`#\${found.id}\`}.\${key.slice(1)}\`);
      }
    }

    // A caller's variables cannot change while it waits, so its frame is reused.
    const variables = call.entries.map(([label, value]) => ({ name: label, value: describe(value) }));
    call.frame = { name: call.name, variables, self: self ? card(self).id : undefined };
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
 * Source of the __elos runtime placed at the top of generated JS: stacks, templates and
 * print, and with trace also step, enter and leave.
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
