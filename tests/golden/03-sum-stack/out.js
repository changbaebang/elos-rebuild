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
  var SUM_STACK = __elos.template("SUM_STACK");
  SUM_STACK.$TOTAL = 0;
  SUM_STACK.PUSH = function (X) {
    __elos.push(this, X, 8, 4);
    this.$TOTAL = this.$TOTAL + X;
  };
  SUM_STACK.POP = function () {
    var X = __elos.pop(this, 15, 9);
    this.$TOTAL = this.$TOTAL - X;
    return X;
  };
  SUM_STACK.GET_SUM = function () {
    var T = this.$TOTAL;
    return T;
  };
  var A = __elos.create(SUM_STACK);
  var B = __elos.create(SUM_STACK);
  __elos.at(30, 1, A, "PUSH").PUSH(1);
  __elos.at(31, 1, A, "PUSH").PUSH(2);
  __elos.at(32, 1, A, "PUSH").PUSH(3);
  __elos.at(33, 1, B, "PUSH").PUSH(10);
  var R = __elos.at(35, 6, A, "GET_SUM").GET_SUM();
  __elos.print(R);
  R = __elos.at(37, 6, B, "GET_SUM").GET_SUM();
  __elos.print(R);
  var X = __elos.at(40, 6, A, "POP").POP();
  __elos.print(X);
  R = __elos.at(42, 6, A, "GET_SUM").GET_SUM();
  __elos.print(R);
})();
