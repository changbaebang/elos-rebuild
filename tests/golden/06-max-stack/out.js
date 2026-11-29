"use strict";
const __elos = (() => {
  // Contents and template names live under symbols, so that no method name can collide with them.
  const items = Symbol("items");
  const title = Symbol("title");

  function show(value, format = String, seen = []) {
    if (typeof value !== "object") return format(value);
    // A stack can be pushed onto itself.
    if (seen.includes(value)) return "...";
    const inside = value[items].map((each) => show(each, format, [...seen, value]));
    return `${value[title] ?? "STACK"}(${inside.join(", ")})`;
  }

  // Where the latest PUSH or POP call stands, for the errors of the built-in methods.
  let position = [];

  function push(self, value, line, column) {
    if (value === undefined) {
      throw new Error(`${line}:${column} run: expected a value to push, found nothing`);
    }
    self[items].push(value);
  }

  function filled(self, line, column) {
    if (self[items].length === 0) {
      throw new Error(`${line}:${column} run: expected a value on the stack, found an empty stack`);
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
  }

  return {
    stack,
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
        throw new Error(`${line}:${column} run: expected a stack, found ${found}`);
      }
      if (typeof target[name] !== "function") {
        throw new Error(`${line}:${column} run: expected a method named ${name}, found none`);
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
    },
  };
})();

(function () {
  var MAX_STACK = __elos.template("MAX_STACK");
  MAX_STACK.$CURRENT = 0;
  MAX_STACK.$OLD_MAXES = __elos.stack();
  MAX_STACK.PUSH = function (X) {
    var HISTORY = this.$OLD_MAXES;
    var OLD = this.$CURRENT;
    __elos.at(11, 4, HISTORY, "PUSH").PUSH(OLD);
    __elos.push(this, X, 12, 4);
    if (X > this.$CURRENT) {
      this.$CURRENT = X;
    }
  };
  MAX_STACK.POP = function () {
    var X = __elos.pop(this, 21, 9);
    var HISTORY = this.$OLD_MAXES;
    var OLD = __elos.at(23, 11, HISTORY, "POP").POP();
    this.$CURRENT = OLD;
    return X;
  };
  MAX_STACK.GET_MAX = function () {
    var M = this.$CURRENT;
    return M;
  };
  var S = __elos.create(MAX_STACK);
  __elos.at(36, 1, S, "PUSH").PUSH(3);
  __elos.at(37, 1, S, "PUSH").PUSH(9);
  __elos.at(38, 1, S, "PUSH").PUSH(5);
  var M = __elos.at(39, 6, S, "GET_MAX").GET_MAX();
  __elos.print(M);
  __elos.at(42, 1, S, "POP").POP();
  __elos.at(43, 1, S, "POP").POP();
  M = __elos.at(44, 6, S, "GET_MAX").GET_MAX();
  __elos.print(M);
})();
