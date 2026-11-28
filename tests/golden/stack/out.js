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
  var N = 5;
  var BOX = __elos.stack(N);
  BOX.GET = function (UNUSED) {
    var VALUE = __elos.top(this, 8, 13);
    return VALUE;
  };
  BOX.TIMES = function (K) {
    var VALUE = this.GET();
    var RESULT = VALUE * K;
    return RESULT;
  };
  var TWO = 2;
  var ANSWER = BOX.TIMES(TWO);
  __elos.print(ANSWER);
  var OUTER = __elos.stack(BOX);
  __elos.print(BOX);
  __elos.print(OUTER);
})();
