import { describe, expect, test } from "bun:test";
import { tableCellAttributes, type TreeElement, type TreeNode } from "./table-labels";

const text = (value: string) => ({ type: "text", value });
const element = (tagName: string, children: ReadonlyArray<TreeNode>): TreeElement => ({ type: "element", tagName, children });
const code = (value: string): TreeElement => element("code", [text(value)]);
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
});
