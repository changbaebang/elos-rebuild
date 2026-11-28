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
  var I = 0;
  var TOTAL = 0.5;
  var constructor = 10;
  var MSG = "say \"hi\" \\ bye";
  while (I < constructor) {
    I = I + 1;
    if (I === 2) {
      continue;
    } else if ((I > 4) && (I >= 5)) {
      break;
    } else {
      TOTAL = TOTAL + I * 2 / 2 - 0;
    }
  }
  if ((I !== 5) || (TOTAL <= 8.5)) {
    __elos.print(MSG);
  }
  __elos.print(TOTAL);
})();
