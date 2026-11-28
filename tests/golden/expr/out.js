"use strict";
const __elos = (() => {
  // Contents live under a symbol, so that no method name can collide with them.
  const items = Symbol("items");

  function show(value) {
    if (typeof value !== "object") return String(value);
    return value[items].length === 0 ? "STACK()" : `STACK(${show(value[items][0])})`;
  }

  return {
    stack(...initial) {
      return { __proto__: null, [items]: initial };
    },
    top(self, line, column) {
      if (self[items].length === 0) {
        throw new Error(`${line}:${column} run: expected a value on the stack, found an empty stack`);
      }
      return self[items][0];
    },
    print(value) {
      console.log(show(value));
    },
  };
})();

(function () {
  var A = __elos.stack();
  A.WRAP = function (N) {
    var S = __elos.stack(N);
    return S;
  };
  var X = 1 + 2 * 3 - 4;
  var Y = (X + 2) * 3;
  __elos.print(Y);
})();
