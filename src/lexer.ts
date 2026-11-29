import type { Span } from "./span.ts";
import { ElosError } from "./errors.ts";

/** Token kinds follow DESIGN.md section 3. Spellings follow DECISIONS.md. */
export type TokenKind =
  | "ASSIGN" // :=
  | "COLON" // :
  | "NEWLINE"
  | "IDENT"
  | "STRING"
  | "NUMBER_LIT"
  | "TYPE" // NUMBER STRING (STACK stays a reserved word, D-5)
  | "ADD_OP" // + -
  | "MUL_OP" // * /
  | "COMPARE" // = <> < <= > >=
  | "LOGIC" // AND OR
  | "JUMP" // BREAK CONTINUE
  | "IF"
  | "ELSE_IF" // spelled ELSEIF
  | "ELSE"
  | "END"
  | "PRINT"
  | "RETURN"
  | "STACK"
  | "TOP"
  | "SELF"
  | "FUNC_DEF"
  | "NAME"
  | "PARAMETER"
  | "WHILE"
  | "TEMPLATE"
  | "BASE"
  | "DOT" // .
  | "LPAREN"
  | "RPAREN"
  | "COMMA"
  | "ARROW" // ->
  | "EOF";

export type Token = {
  kind: TokenKind;
  /** Always the source between span.start and span.end. */
  text: string;
  span: Span;
};

// A Map, so that identifiers such as `constructor` do not match anything.
const RESERVED = new Map<string, TokenKind>([
  ["NUMBER", "TYPE"],
  ["STRING", "TYPE"],
  ["AND", "LOGIC"],
  ["OR", "LOGIC"],
  ["BREAK", "JUMP"],
  ["CONTINUE", "JUMP"],
  ["IF", "IF"],
  ["ELSEIF", "ELSE_IF"],
  ["ELSE", "ELSE"],
  ["END", "END"],
  ["PRINT", "PRINT"],
  ["RETURN", "RETURN"],
  ["STACK", "STACK"],
  ["TOP", "TOP"],
  ["SELF", "SELF"],
  ["FUNC_DEF", "FUNC_DEF"],
  ["NAME", "NAME"],
  ["PARAMETER", "PARAMETER"],
  ["WHILE", "WHILE"],
  ["TEMPLATE", "TEMPLATE"],
  ["BASE", "BASE"],
]);

// The first match wins, so two-character symbols come before their prefixes.
const SYMBOLS: readonly (readonly [string, TokenKind])[] = [
  [":=", "ASSIGN"],
  ["->", "ARROW"],
  ["<>", "COMPARE"],
  ["<=", "COMPARE"],
  [">=", "COMPARE"],
  [":", "COLON"],
  ["=", "COMPARE"],
  ["<", "COMPARE"],
  [">", "COMPARE"],
  ["+", "ADD_OP"],
  ["-", "ADD_OP"],
  ["*", "MUL_OP"],
  ["/", "MUL_OP"],
  ["(", "LPAREN"],
  [")", "RPAREN"],
  [",", "COMMA"],
  // Numbers are matched before symbols, so the point in 1.5 never gets here.
  [".", "DOT"],
];

const WORD = /[A-Za-z_][A-Za-z0-9_]*/y;
const NUMBER = /[0-9]+(\.[0-9]+)?/y;

export function lex(source: string): Token[] {
  const tokens: Token[] = [];
  let pos = 0;
  let line = 1;
  let lineStart = 0;

  function spanAt(start: number, end: number): Span {
    return { line, column: start - lineStart + 1, start, end };
  }

  /** Emits source[pos, end) as one token and moves past it. */
  function emit(kind: TokenKind, end: number): void {
    tokens.push({ kind, text: source.slice(pos, end), span: spanAt(pos, end) });
    pos = end;
  }

  function fail(start: number, end: number, expected: string, found: string): never {
    throw new ElosError("lex", spanAt(start, end), expected, found);
  }

  /** The whole character at an offset, even when it takes two UTF-16 units. */
  function charAt(offset: number): string {
    return String.fromCodePoint(source.codePointAt(offset)!);
  }

  /** Length of the line break at an offset: 1 for LF, 2 for CRLF, 0 for neither. */
  function newlineLength(offset: number): number {
    if (source[offset] === "\n") return 1;
    return source.startsWith("\r\n", offset) ? 2 : 0;
  }

  function atLineEnd(offset: number): boolean {
    return offset >= source.length || newlineLength(offset) > 0;
  }

  function describeLineEnd(offset: number): string {
    return offset >= source.length ? "end of file" : "end of line";
  }

  /** Offset just past the closing quote of the string that starts at pos. */
  function stringEnd(): number {
    let offset = pos + 1;
    while (!atLineEnd(offset)) {
      if (source[offset] === '"') return offset + 1;
      if (source[offset] !== "\\") {
        offset += 1;
        continue;
      }
      const escaped = atLineEnd(offset + 1) ? null : charAt(offset + 1);
      if (escaped !== '"' && escaped !== "\\") {
        const found = escaped === null ? describeLineEnd(offset + 1) : `\\${escaped}`;
        fail(offset, offset + 1 + (escaped?.length ?? 0), '\\" or \\\\', found);
      }
      offset += 2;
    }
    return fail(pos, offset, 'closing "', describeLineEnd(offset));
  }

  while (pos < source.length) {
    if (source[pos] === " " || source[pos] === "\t") {
      pos += 1;
      continue;
    }

    const newline = newlineLength(pos);
    if (newline > 0) {
      // Consecutive line breaks become one NEWLINE that spans only the first.
      if (tokens.at(-1)?.kind === "NEWLINE") pos += newline;
      else emit("NEWLINE", pos + newline);
      line += 1;
      lineStart = pos;
      continue;
    }

    if (source[pos] === '"') {
      emit("STRING", stringEnd());
      continue;
    }

    NUMBER.lastIndex = pos;
    if (NUMBER.test(source)) {
      const end = NUMBER.lastIndex;
      if (/[A-Za-z_]/.test(source[end] ?? "")) {
        fail(end, end + 1, "end of number", JSON.stringify(source[end]));
      }
      emit("NUMBER_LIT", end);
      continue;
    }

    WORD.lastIndex = pos;
    if (WORD.test(source)) {
      const end = WORD.lastIndex;
      emit(RESERVED.get(source.slice(pos, end)) ?? "IDENT", end);
      continue;
    }

    const symbol = SYMBOLS.find(([text]) => source.startsWith(text, pos));
    if (symbol) {
      emit(symbol[1], pos + symbol[0].length);
      continue;
    }

    const unknown = charAt(pos);
    fail(pos, pos + unknown.length, "a token", JSON.stringify(unknown));
  }

  // Every statement ends with NEWLINE, so supply one the file left out.
  if (tokens.length > 0 && tokens.at(-1)!.kind !== "NEWLINE") emit("NEWLINE", pos);
  emit("EOF", pos);
  return tokens;
}

/** One line per token: `line:column start-end KIND "text"`. */
export function formatTokens(tokens: Token[]): string {
  return tokens
    .map(({ kind, text, span }) => `${span.line}:${span.column} ${span.start}-${span.end} ${kind} ${JSON.stringify(text)}\n`)
    .join("");
}
