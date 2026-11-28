/** A range in the original ELOS source. Lines and columns start at 1; offsets start at 0. */
export type Span = {
  line: number;
  column: number;
  start: number;
  end: number;
};

/** Pretty JSON for the golden trees, with every span on one line as in tokens.txt (D-26). */
export function formatTree(tree: unknown): string {
  const compact = (key: string, value: unknown) => {
    if (key !== "span") return value;
    const { line, column, start, end } = value as Span;
    return `${line}:${column} ${start}-${end}`;
  };
  return `${JSON.stringify(tree, compact, 2)}\n`;
}
