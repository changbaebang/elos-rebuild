/** A range in the original ELOS source. Lines and columns start at 1; offsets start at 0. */
export type Span = {
  line: number;
  column: number;
  start: number;
  end: number;
};
