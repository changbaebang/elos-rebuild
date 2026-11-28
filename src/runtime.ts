import { NotImplementedError } from "./errors.ts";

/** Source of the __elos runtime (stack, top, print, step) placed at the top of generated JS. */
export function runtimeSource(): string {
  throw new NotImplementedError("runtimeSource");
}
