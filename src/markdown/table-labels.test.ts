import { describe, expect, test } from "bun:test";
import { Array as Arr } from "effect";
import { tableCellAttributes, tableCodeBreaks, type TreeElement, type TreeNode } from "./table-labels";

const text = (value: string) => ({ type: "text", value });
const element = (tagName: string, children: ReadonlyArray<TreeNode>): TreeElement => ({ type: "element", tagName, children });
const code = (value: string): TreeElement => element("code", [text(value)]);
const WBR = element("wbr", []);
/** What the build puts in place of code's text: its parts, with a `wbr` between each two. */
const broken = (...parts: ReadonlyArray<string>): ReadonlyArray<TreeNode> => Arr.intersperse(parts.map(text), WBR);
/** A row's cells, each the nodes it holds; an empty list is an empty cell. */
const row = (...cells: ReadonlyArray<ReadonlyArray<TreeNode>>): ReadonlyArray<ReadonlyArray<TreeNode>> => cells;

/** A table as Sätteri hands it to a plugin, line breaks between its rows and cells included, and its body cells by row. */
interface Fixture {
  readonly table: TreeElement;
  readonly cells: ReadonlyArray<ReadonlyArray<TreeElement>>;
}

const fixture = (headers: ReadonlyArray<ReadonlyArray<TreeNode>>, rows: ReadonlyArray<ReadonlyArray<ReadonlyArray<TreeNode>>>): Fixture => {
  const cells = rows.map((cellsOfRow) => cellsOfRow.map((children) => element("td", children)));
  const line = (parts: ReadonlyArray<TreeElement>) => parts.flatMap((part) => [text("\n"), part]);
  const head = element("thead", [element("tr", line(headers.map((header) => element("th", header))))]);
  const body = element("tbody", line(cells.map((cellsOfRow) => element("tr", line(cellsOfRow)))));
  return { table: element("table", [head, text("\n"), body]), cells };
};

/** Each attribute the build writes, as `<row>:<column> name="value"`, its cell's row and column in the table's body. */
const written = ({ table, cells }: Fixture): ReadonlyArray<string> => {
  const positionOf = (cell: TreeElement) =>
    cells.flatMap((cellsOfRow, index) => cellsOfRow.flatMap((candidate, column) => (candidate === cell ? [`${index}:${column}`] : []))).join(",");
  return tableCellAttributes(table).map(({ cell, name, value }) => `${positionOf(cell)} ${name}="${value}"`);
};

/** What `written` lists for the cell at `at`. */
const writtenAt = (table: Fixture, at: string): ReadonlyArray<string> => written(table).filter((attribute) => attribute.startsWith(`${at} `));

/** The start of packages/abstracts' "The folders under `src`" table, whose rows with an empty first cell belong to the row above. */
const ABSTRACTS = fixture(
  [[text("Abstraction")], [text("Folder")], [text("Means")]],
  [
    row([code("jive-abstract-library")], [code("src/index.ts")], [text("The library's optional entry point.")]),
    row([], [code("src/entrypoints/<command>.ts")], [text("One command on the installer's PATH")]),
    row([text(" ")], [code("src/daemons/<name>.ts")], [text("The build discovers "), code(".ts"), text(" files")]),
    row([code("jive-abstract-connector")], [code("src/component/")], [text("The Convex component")]),
    row([], [text("A private Cloudflare Worker")], [text("Each external connector")]),
  ],
);

describe("tableCellAttributes", () => {
  test("labels every body cell with its column's header as text, skipping the line breaks between cells", () => {
    const table = fixture([[text("Hook")], [text("Runs "), code("in")]], [row([code("jive:cicd:build")], [text("build")])]);
    expect(written(table)).toEqual(['0:0 data-label="Hook"', '0:1 data-label="Runs in"']);
  });

  test("gives an empty first cell the first cell of the nearest row above that has one, as packages/abstracts reads", () => {
    expect(written(ABSTRACTS).filter((attribute) => !attribute.includes("data-label"))).toEqual([
      '1:0 data-continues="jive-abstract-library"',
      '2:0 data-continues="jive-abstract-library"',
      '4:0 data-continues="jive-abstract-connector"',
    ]);
  });

  test("still labels a continuing cell with its column's header", () => {
    expect(writtenAt(ABSTRACTS, "1:0")).toEqual(['1:0 data-label="Abstraction"', '1:0 data-continues="jive-abstract-library"']);
  });

  test.each([
    { name: "a first cell with no row above it", rows: [row([], [text("value")])], at: "0:0", label: "Provider" },
    { name: "a cell after the first", rows: [row([text("GitHub")], [text("  ")])], at: "0:1", label: "Handshake" },
    { name: "a first cell under only empty first cells", rows: [row([], [text("a")]), row([], [text("b")])], at: "1:0", label: "Provider" },
  ])("marks $name with nothing in it as empty", ({ rows, at, label }) => {
    const table = fixture([[text("Provider")], [text("Handshake")]], rows);
    expect(writtenAt(table, at)).toEqual([`${at} data-label="${label}"`, `${at} data-empty=""`]);
  });

  test("leaves a cell that holds only an element, such as an image, unmarked", () => {
    expect(written(fixture([[text("Logo")]], [row([element("img", [])])]))).toEqual(['0:0 data-label="Logo"']);
  });

  test("gives a cell past the last header an empty label", () => {
    expect(written(fixture([[text("Field")]], [row([text("kind")], [text("extra")])]))).toEqual(['0:0 data-label="Field"', '0:1 data-label=""']);
  });

  test("writes nothing on a table with no header row, since nothing names its columns", () => {
    const table = element("table", [element("tbody", [element("tr", [element("td", [text("alone")])])])]);
    expect(tableCellAttributes(table)).toEqual([]);
  });

  test("reads code the build broke as its text whole, with no space at a break", () => {
    const table = fixture(
      [[element("code", broken("jive:", "cicd:", "build"))], [text("Does")]],
      [row([element("code", broken("jive-", "abstract-", "library"))], [text("builds")]), row([], [text("audits")])],
    );
    expect(written(table)).toEqual([
      '0:0 data-label="jive:cicd:build"',
      '0:1 data-label="Does"',
      '1:0 data-label="jive:cicd:build"',
      '1:0 data-continues="jive-abstract-library"',
      '1:1 data-label="Does"',
    ]);
  });
});

/** The text of `nodes`, as a reader copies it: their text runs joined, a `wbr` adding nothing. */
const textIn = (nodes: ReadonlyArray<TreeNode>): string =>
  nodes.flatMap((node) => ("value" in node && typeof node.value === "string" ? [node.value] : [])).join("");

/** What the build puts in place of each run of text in `value`, as the code in a table's only body cell. */
const breaksIn = (value: string): ReadonlyArray<ReadonlyArray<TreeNode>> =>
  tableCodeBreaks(fixture([[text("Hook")]], [row([code(value)])]).table).map(({ parts }) => parts);

describe("tableCodeBreaks", () => {
  test.each([
    { value: "jive:cicd:build", parts: ["jive:", "cicd:", "build"] },
    { value: "jive:cicd:deploy:plan", parts: ["jive:", "cicd:", "deploy:", "plan"] },
    { value: "UnifiedDeployPlan", parts: ["Unified", "Deploy", "Plan"] },
    { value: "src/entrypoints/<command>.ts", parts: ["src/", "entrypoints/", "<command>.ts"] },
    { value: "JIVE_BUILD_TARGET", parts: ["JIVE_", "BUILD_", "TARGET"] },
    { value: "jive-abstract-library", parts: ["jive-", "abstract-", "library"] },
    { value: "@jive-sh/workflow-platform", parts: ["@jive-", "sh/", "workflow-", "platform"] },
    { value: "<namespace>/<name>", parts: ["<namespace>/", "<name>"] },
    { value: "src/index.ts", parts: ["src/", "index", ".ts"] },
    { value: "https://api.eu.maple.dev", parts: ["https://api", ".eu", ".maple", ".dev"] },
    { value: "ingestBatch", parts: ["ingest", "Batch"] },
  ])("breaks $value between its parts", ({ value, parts }) => {
    expect(breaksIn(value)).toEqual([broken(...parts)]);
  });

  test.each([
    { name: "a single word", value: "void" },
    { name: "a flag's leading dashes", value: "jive login --ci" },
    { name: "a version number", value: "0.1.0" },
    { name: "a delimiter at either end", value: "src/" },
    { name: "a run of delimiters", value: "https://" },
  ])("leaves $name whole", ({ value }) => {
    expect(breaksIn(value)).toEqual([]);
  });

  test("breaks the code in header cells and inside links, and none of a cell's prose", () => {
    const table = fixture([[code("jive:cicd")]], [row([element("a", [code("src/index.ts")]), text(" in jive:cicd:build")])]);
    expect(tableCodeBreaks(table.table).map(({ parts }) => parts)).toEqual([broken("jive:", "cicd"), broken("src/", "index", ".ts")]);
  });

  test("keeps every character of each run of text it breaks, in order, adding no space", () => {
    const breaks = tableCodeBreaks(ABSTRACTS.table);
    const replaced = breaks.map((entry) => entry.text.value);
    expect(replaced).toEqual([
      "jive-abstract-library",
      "src/index.ts",
      "src/entrypoints/<command>.ts",
      "src/daemons/<name>.ts",
      "jive-abstract-connector",
      "src/component/",
    ]);
    expect(breaks.map(({ parts }) => textIn(parts))).toEqual(replaced);
  });

  test("finds no more breaks in code it already broke, so the page reads the same however often the build runs", () => {
    const table = fixture(
      [[text("Hook")]],
      [row([element("code", broken("jive:", "cicd:", "build"))], [element("code", broken("Unified", "Deploy", "Plan"))])],
    );
    expect(tableCodeBreaks(table.table)).toEqual([]);
  });
});
