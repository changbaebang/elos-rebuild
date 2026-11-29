// Playground entry. Imports only src/compile.ts (AGENTS.md). Layout: DESIGN.md section 12.
import {
  compile, run, type CompileResult, type ObjectCard, type RunResult, type Span, type Stage, type TokenKind,
} from "../src/compile.ts";

type Tab = "tokens" | "ast" | "ir" | "js";
type Range = { start: number; end: number };

const byId = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

const editor = byId<HTMLTextAreaElement>("source");
const backdrop = byId("backdrop");
const stage = byId("stage");
const exampleList = byId<HTMLSelectElement>("example");
const tabs = [...document.querySelectorAll<HTMLButtonElement>("[data-tab]")];

const TAB_OF_STAGE: Record<Stage, Tab> = { lex: "tokens", parse: "ast", lower: "ir", codegen: "js", run: "js" };

let compiled: CompileResult = compile("");
let tab: Tab = "tokens";
/** The source range of whatever the pointer is over on the right. */
let hovered: Range | null = null;
let trace: RunResult | null = null;
let position = 0;
/** The stacks as last drawn, so that the next drawing can show what moved. */
let drawn = new Map<number, ObjectCard>();
/** The timer of automatic replay, while it runs. */
let playing: ReturnType<typeof setInterval> | null = null;
const REPLAY_INTERVAL = 900;

/** Builds an element. Text always goes in as text, never as HTML. */
function element<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className = "",
  ...children: (Node | string)[]
): HTMLElementTagNameMap[K] {
  const made = document.createElement(tag);
  if (className) made.className = className;
  made.append(...children);
  return made;
}

/** Links an element to the source it came from. */
function mark(target: HTMLElement, range: Range): void {
  target.dataset.start = String(range.start);
  target.dataset.end = String(range.end);
}

/** The source range of each line, counted from 1. */
function lineRange(line: number): Range | null {
  const lines = editor.value.split("\n");
  if (line < 1 || line > lines.length) return null;
  const start = lines.slice(0, line - 1).reduce((offset, text) => offset + text.length + 1, 0);
  return { start, end: start + lines[line - 1]!.length };
}

const lineAt = (offset: number) => editor.value.slice(0, offset).split("\n").length;

const currentStep = () => trace?.steps[position] ?? null;

// Source pane

/** Draws the highlights behind the textarea. */
function paintSource(): void {
  const text = editor.value;
  const marks: (Range & { className: string })[] = [];
  const line = currentStep()?.line;
  const running = line ? lineRange(line) : null;
  if (running) marks.push({ ...running, className: "step" });
  if (hovered) marks.push({ ...hovered, className: "hover" });
  if (compiled.error) {
    const broken = lineRange(compiled.error.span.line);
    // An error at the end of the file may sit on an empty line, so take the line before.
    const shown = broken && broken.end > broken.start ? broken : lineRange(compiled.error.span.line - 1);
    if (shown) marks.push({ ...shown, className: "error" });
  }

  const edges = [...new Set([0, text.length, ...marks.flatMap((m) => [m.start, m.end])])].sort((a, b) => a - b);
  const pieces = edges.slice(0, -1).map((start, index) => {
    const end = edges[index + 1]!;
    const classes = marks.filter((m) => m.start <= start && end <= m.end).map((m) => m.className);
    return element("span", classes.join(" "), text.slice(start, end));
  });
  // The extra newline lets the copy scroll as far as the textarea does.
  backdrop.replaceChildren(...pieces, "\n ");
  syncScroll();
}

function syncScroll(): void {
  backdrop.scrollTop = editor.scrollTop;
  backdrop.scrollLeft = editor.scrollLeft;
}

// Stage pane

const SYMBOLS: ReadonlySet<TokenKind> = new Set([
  "ASSIGN", "COLON", "ADD_OP", "MUL_OP", "COMPARE", "ARROW", "DOT", "LPAREN", "RPAREN", "COMMA",
]);

function chipClass(kind: TokenKind): string {
  if (kind === "IDENT") return "name";
  if (kind === "STRING" || kind === "NUMBER_LIT") return "literal";
  if (kind === "NEWLINE" || kind === "EOF") return "layout";
  return SYMBOLS.has(kind) ? "symbol" : "keyword";
}

/** Tokens in source order, one row for each source line. */
function tokenView(tokens: NonNullable<CompileResult["tokens"]>): Node[] {
  const rows = new Map<number, HTMLElement>();
  for (const { kind, text, span } of tokens) {
    let row = rows.get(span.line);
    if (!row) {
      row = element("div", "token-line", element("span", "number", String(span.line)));
      rows.set(span.line, row);
    }
    const shown = kind === "NEWLINE" ? "⏎" : kind === "EOF" ? "∎" : text;
    const chip = element("span", `chip mono ${chipClass(kind)}`, shown, element("small", "", kind));
    mark(chip, span);
    row.append(chip);
  }
  return [...rows.values()];
}

/** Any AST or IR node as a tree that folds. A node is an object with a span. */
function treeView(node: Record<string, unknown>, field = ""): HTMLElement {
  const kind = String(node.kind ?? ("cond" in node ? "Branch" : "type" in node ? "Param" : "Program"));
  const attributes: string[] = [];
  const children: HTMLElement[] = [];

  for (const [key, value] of Object.entries(node)) {
    if (key === "kind" || key === "span") continue;
    if (Array.isArray(value) && value.length > 0) {
      value.forEach((child, index) => children.push(treeView(child, `${key}[${index}]`)));
    } else if (typeof value === "object" && value !== null && !Array.isArray(value)) {
      children.push(treeView(value as Record<string, unknown>, key));
    } else {
      attributes.push(`${key}=${JSON.stringify(value)}`);
    }
  }

  const heading = element(children.length > 0 ? "summary" : "div", `node mono ${kind}`);
  if (field) heading.append(element("span", "field", `${field}: `));
  heading.append(element("b", "", kind), element("span", "attribute", ` ${attributes.join(" ")}`));
  mark(heading, node.span as Span);
  if (children.length === 0) return heading;

  const folded = element("details", "", heading, ...children);
  folded.open = true;
  return folded;
}

/** The generated code, with the ELOS line each JavaScript line translates in the margin. */
function jsView(js: string, lineMap: CompileResult["lineMap"]): Node[] {
  const source = new Map(lineMap.map((entry) => [entry.jsLine, entry.elosLine]));
  return js.trimEnd().split("\n").map((text, index) => {
    const line = source.get(index + 1);
    const row = element("div", "js-line", element("span", "number", line ? String(line) : ""), element("code", "", text));
    const range = line ? lineRange(line) : null;
    if (line && range) {
      mark(row, range);
      row.dataset.line = String(line);
    }
    return row;
  });
}

function stageView(): Node[] {
  const { tokens, ast, ir, js, lineMap, error } = compiled;
  if (tab === "tokens" && tokens) return tokenView(tokens);
  if (tab === "ast" && ast) return [treeView(ast)];
  if (tab === "ir" && ir) {
    const legend = element(
      "p",
      "note legend",
      element("b", "Declare", "Declare"), "처음 대입 · ",
      element("b", "Assign", "Assign"), "다시 대입 · ",
      element("b", "CallMethod", "CallMethod"), "A -> F와 SELF -> F가 하나로",
    );
    return [legend, treeView(ir)];
  }
  if (tab === "js" && js) return jsView(js, lineMap);
  const here = error && TAB_OF_STAGE[error.stage] === tab;
  return [element("p", "note", here ? error.message : "앞 단계의 오류를 고치면 보입니다.")];
}

function renderStage(): void {
  for (const button of tabs) {
    button.setAttribute("aria-selected", String(button.dataset.tab === tab));
    button.classList.toggle("failed", !!compiled.error && TAB_OF_STAGE[compiled.error.stage] === button.dataset.tab);
  }
  stage.replaceChildren(...stageView());
  stage.scrollTop = 0;
  paintStage();
  revealLine();
}

/**
 * In the JS tab, scrolls the pane (not the page) to the running line, or to where the
 * program starts below the runtime.
 */
function revealLine(): void {
  const target = stage.querySelector<HTMLElement>(".running") ?? stage.querySelector<HTMLElement>(".js-line[data-line]");
  if (!target) return;
  const pane = stage.getBoundingClientRect();
  const row = target.getBoundingClientRect();
  if (row.top < pane.top || row.bottom > pane.bottom) stage.scrollTop += row.top - pane.top - stage.clientHeight / 3;
}

/** Marks what covers the cursor or selection in the source, and the running line. */
function paintStage(): void {
  const from = editor.selectionStart;
  const to = editor.selectionEnd;
  const watching = document.activeElement === editor;
  const line = currentStep()?.line;
  let innermost: { target: HTMLElement; size: number }[] = [];

  for (const target of stage.querySelectorAll<HTMLElement>("[data-start]")) {
    const start = Number(target.dataset.start);
    const end = Number(target.dataset.end);
    // A JavaScript line stands for a whole source line.
    const covers = target.dataset.line
      ? watching && lineAt(from) === Number(target.dataset.line)
      : watching && start <= from && from < end && to <= end;
    target.classList.toggle("hit", covers);
    target.classList.remove("hit-inner");
    target.classList.toggle("running", !!target.dataset.line && Number(target.dataset.line) === line);
    if (!covers) continue;
    const size = end - start;
    if (innermost.length === 0 || size < innermost[0]!.size) innermost = [{ target, size }];
    else if (size === innermost[0]!.size) innermost.push({ target, size });
  }
  for (const { target } of innermost) target.classList.add("hit-inner");
}

// Run pane

/**
 * One stack, top value first. Values that were not there in the last drawing drop in,
 * and values that are gone lift off before disappearing.
 */
function stackView(card: ObjectCard, current: boolean): HTMLElement {
  const before = drawn.get(card.id);
  const old = before?.contents ?? [];
  let kept = 0;
  while (kept < old.length && kept < card.contents.length && old[kept] === card.contents[kept]) kept += 1;

  const gone = old.slice(kept).reverse().map((value) => {
    const ghost = element("li", "item leave", value);
    ghost.setAttribute("aria-hidden", "true");
    ghost.addEventListener("animationend", () => ghost.remove());
    return ghost;
  });
  const items = card.contents
    .map((value, index) => {
      const top = index === card.contents.length - 1 ? " top" : "";
      return element("li", `item${top}${index >= kept ? " enter" : ""}`, value);
    })
    .reverse();
  if (items.length === 0) items.push(element("li", "empty", "비어 있음"));

  const fields = card.fields.map(({ name, value }) => {
    const was = before?.fields.find((field) => field.name === name)?.value;
    const changed = was !== undefined && was !== value;
    return element("div", changed ? "field changed" : "field", element("b", "", name), `= ${value}`);
  });

  const heading = card.names.length > 0 ? card.names.join(", ") : `이름 없음 #${card.id}`;
  return element(
    "div",
    current ? "object current" : "object",
    element("h3", "", heading, element("small", "", current ? `${card.type} · 지금 SELF` : card.type)),
    element("ol", "stack", ...gone, ...items),
    element("div", "fields", ...fields),
    element("p", "methods", card.methods.length > 0 ? card.methods.join(", ") : "기본 동작만"),
  );
}

function renderRun(): void {
  const step = currentStep();
  const count = trace?.steps.length ?? 0;
  byId("position").textContent = step ? `걸음 ${position + 1} / ${count}` : "실행하면 한 걸음씩 볼 수 있습니다.";
  byId<HTMLButtonElement>("run").disabled = !compiled.js;
  byId<HTMLButtonElement>("play").disabled = !compiled.js;
  byId("play").textContent = playing === null ? "자동 재생" : "멈춤";
  for (const [id, disabled] of [
    ["first", position <= 0],
    ["back", position <= 0],
    ["forward", position >= count - 1],
    ["last", position >= count - 1],
  ] as const) {
    byId<HTMLButtonElement>(id).disabled = !step || disabled;
  }

  const text = step?.line ? editor.value.split("\n")[step.line - 1]?.trim() : null;
  byId("now").textContent = !step ? "" : step.line ? `${step.line}: ${text}` : "끝";
  byId("output").textContent = step && trace ? trace.output.slice(0, step.printed).join("\n") : "";
  // The error belongs to the last step that was reached.
  byId("run-error").textContent = trace?.error && position >= count - 1 ? trace.error : "";

  const self = step?.frames.at(-1)?.self;
  const nameOf = (id: number) => step?.objects.find((card) => card.id === id)?.names[0];
  const frames = [...(step?.frames ?? [])].reverse();
  byId("variables").replaceChildren(
    ...frames.map((frame, index) => {
      const on = frame.self === undefined ? undefined : nameOf(frame.self);
      return element(
        "div",
        index === 0 ? "frame current" : "frame",
        element("h3", "", on ? `${frame.name} (SELF = ${on})` : frame.name),
        ...(frame.variables.length > 0
          ? frame.variables.map(({ name, value }) => element("div", "", `${name} = ${value}`))
          : [element("div", "note", "아직 없음")]),
      );
    }),
  );

  const cards = step?.objects ?? [];
  const views = cards.map((card) => stackView(card, card.id === self));
  const none = step && views.length === 0 ? [element("p", "note", "아직 만든 스택이 없습니다.")] : [];
  byId("objects").replaceChildren(...views, ...none);
  drawn = new Map(cards.map((card) => [card.id, card]));
}

/** Shows another step, and keeps its source line in view. */
function goTo(index: number): void {
  if (!trace) return;
  position = Math.max(0, Math.min(index, trace.steps.length - 1));
  const line = currentStep()?.line;
  if (line) {
    const height = parseFloat(getComputedStyle(editor).lineHeight);
    const top = (line - 1) * height;
    if (top < editor.scrollTop || top + height * 2 > editor.scrollTop + editor.clientHeight) {
      editor.scrollTop = Math.max(0, top - editor.clientHeight / 2);
    }
  }
  paintSource();
  paintStage();
  revealLine();
  renderRun();
}

function start(): void {
  const traced = compile(editor.value, { trace: true });
  if (!traced.js) return;
  trace = run(traced.js);
  drawn = new Map();
  if (trace.steps.length === 0) {
    byId("run-error").textContent = trace.error ?? "";
    return;
  }
  goTo(0);
}

function pause(): void {
  if (playing === null) return;
  clearInterval(playing);
  playing = null;
  renderRun();
}

/** Steps forward on a timer, from the start again when the run is already over. */
function play(): void {
  if (!trace) start();
  else if (position >= trace.steps.length - 1) goTo(0);
  if (!trace || trace.steps.length === 0) return;
  playing = setInterval(() => {
    goTo(position + 1);
    if (position >= trace!.steps.length - 1) pause();
  }, REPLAY_INTERVAL);
  byId("play").textContent = "멈춤";
}

// Events

/** Compiles the source again. An earlier run no longer matches it, so it is dropped. */
function refresh(): void {
  if (playing !== null) clearInterval(playing);
  playing = null;
  drawn = new Map();
  compiled = compile(editor.value);
  trace = null;
  position = 0;
  hovered = null;
  byId("error").textContent = compiled.error?.message ?? "";
  paintSource();
  renderStage();
  renderRun();
}

editor.addEventListener("input", refresh);
editor.addEventListener("scroll", syncScroll);
// selectionchange also covers clicks and arrow keys.
document.addEventListener("selectionchange", paintStage);
editor.addEventListener("blur", paintStage);

for (const button of tabs) {
  button.addEventListener("click", () => {
    tab = button.dataset.tab as Tab;
    hovered = null;
    renderStage();
    paintSource();
  });
}

stage.addEventListener("mouseover", (event) => {
  const target = (event.target as HTMLElement).closest<HTMLElement>("[data-start]");
  hovered = target ? { start: Number(target.dataset.start), end: Number(target.dataset.end) } : null;
  paintSource();
});
stage.addEventListener("mouseleave", () => {
  hovered = null;
  paintSource();
});

byId("play").addEventListener("click", () => (playing === null ? play() : pause()));
// Any other control takes over from automatic replay.
for (const [id, action] of [
  ["run", start],
  ["first", () => goTo(0)],
  ["back", () => goTo(position - 1)],
  ["forward", () => goTo(position + 1)],
  ["last", () => goTo(Infinity)],
] as const) {
  byId(id).addEventListener("click", () => {
    pause();
    action();
  });
}

async function loadExamples(): Promise<void> {
  const response = await fetch("./examples.json");
  if (!response.ok) throw new Error(`examples.json: ${response.status}`);
  const examples = (await response.json()) as { title: string; group: string; source: string }[];
  const groups = new Map<string, HTMLOptGroupElement>();
  for (const { title, group } of examples) {
    let list = groups.get(group);
    if (!list) {
      list = element("optgroup");
      list.label = group;
      groups.set(group, list);
    }
    list.append(element("option", "", title));
  }
  // The options keep the order of the list, so an option's index is its example's.
  exampleList.replaceChildren(...groups.values());
  const show = () => {
    editor.value = examples[exampleList.selectedIndex]?.source ?? "";
    editor.scrollTop = 0;
    refresh();
  };
  exampleList.addEventListener("change", show);
  show();
}

refresh();
loadExamples().catch((error) => {
  byId("error").textContent = `예제를 불러오지 못했습니다. ${error}`;
});
