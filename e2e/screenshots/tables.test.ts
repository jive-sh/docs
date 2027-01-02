import { describe, expect, test } from "bun:test";
import { tableProblems, type DrawnCell, type Span, type TableLayout } from "./tables";

const PATH = "/packages/abstracts/";
const NAME = `On ${PATH}, the table headed "Abstraction | Folder | Means | Status"`;

/** Starlight's 45rem (720px) content column on a laptop, placed for illustration, and a phone's 390px window less its 16px gutters. */
const DESKTOP_COLUMN: Span = { left: 396, right: 1116 };
const PHONE_COLUMN: Span = { left: 16, right: 374 };

/** A cell that shows all it holds. The widths here are illustrative, not measured. */
const cell = (row: number, column: number, span: Span): DrawnCell => {
  const width = span.right - span.left;
  return { row, column, ...span, contentWidth: width, shownWidth: width };
};

/** The packages/abstracts table drawn as a grid that fills the laptop's content column. */
const GRID: TableLayout = {
  headers: ["Abstraction", "Folder", "Means", "Status"],
  column: DESKTOP_COLUMN,
  table: { ...DESKTOP_COLUMN, contentWidth: 720, shownWidth: 720 },
  cells: [cell(0, 0, { left: 396, right: 540 }), cell(1, 0, { left: 396, right: 540 }), cell(1, 3, { left: 980, right: 1116 })],
  unlabeledCells: 0,
};

/** The same table as a phone's cards: each cell as wide as its card, inside the column. */
const CARDS: TableLayout = {
  ...GRID,
  column: PHONE_COLUMN,
  table: { ...PHONE_COLUMN, contentWidth: 358, shownWidth: 358 },
  cells: [cell(1, 0, { left: 31, right: 359 }), cell(1, 1, { left: 31, right: 359 })],
};

describe("tableProblems", () => {
  test.each([
    { name: "a grid that fills a laptop's content column", tables: [GRID] },
    { name: "a phone's cards", tables: [CARDS] },
    { name: "edges a fraction of a pixel out", tables: [{ ...GRID, table: { left: 395.4, right: 1116.6, contentWidth: 721, shownWidth: 720 } }] },
    { name: "a page with no table", tables: [] },
  ])("finds none for $name", ({ tables }) => {
    expect(tableProblems({ path: PATH, tables })).toEqual([]);
  });

  test("reports a table Starlight scrolls sideways, as it showed packages/abstracts at cb316c7, and each cell it pushes out of the column", () => {
    const scrolled: TableLayout = {
      ...GRID,
      table: { ...DESKTOP_COLUMN, contentWidth: 1168, shownWidth: 720 },
      cells: [cell(0, 0, { left: 396, right: 700 }), cell(0, 3, { left: 1340, right: 1564 }), cell(2, 2, { left: 1000, right: 1340 })],
    };
    expect(tableProblems({ path: PATH, tables: [scrolled] })).toEqual([
      `${NAME} shows 720px of its 1168px-wide content`,
      `${NAME}: its header "Status" reaches 448px past the right of the content column`,
      `${NAME}: row 2's "Means" cell reaches 224px past the right of the content column`,
    ]);
  });

  test("reports a cell that cuts off what it holds, such as a long identifier in a phone's card", () => {
    const clipped: TableLayout = { ...CARDS, cells: [{ ...cell(3, 1, { left: 31, right: 359 }), contentWidth: 410 }] };
    expect(tableProblems({ path: PATH, tables: [clipped] })).toEqual([`${NAME}: row 3's "Folder" cell shows 328px of its 410px-wide content`]);
  });

  test("reports a table that starts left of the content column", () => {
    const shifted: TableLayout = { ...CARDS, table: { left: 4, right: 362, contentWidth: 358, shownWidth: 358 }, cells: [] };
    expect(tableProblems({ path: PATH, tables: [shifted] })).toEqual([`${NAME} reaches 12px past the left of the content column`]);
  });

  test("names a cell past the last header by its column's number", () => {
    const wide: TableLayout = { ...GRID, cells: [cell(1, 4, { left: 1100, right: 1130 })] };
    expect(tableProblems({ path: PATH, tables: [wide] })).toEqual([`${NAME}: row 1's "column 5" cell reaches 14px past the right of the content column`]);
  });

  test("reports body cells with no label, which a phone's cards would show without their column's header", () => {
    expect(tableProblems({ path: PATH, tables: [{ ...CARDS, unlabeledCells: 16 }] })).toEqual([
      `${NAME} has 16 body cells with no label, so a phone shows their values without their column's header`,
    ]);
  });

  test("reports each table of the page apart", () => {
    const cicd: TableLayout = { ...GRID, headers: ["Hook", "Runs in"], table: { ...DESKTOP_COLUMN, contentWidth: 900, shownWidth: 720 }, cells: [] };
    const problems = tableProblems({ path: PATH, tables: [GRID, cicd] });
    expect(problems).toEqual([`On ${PATH}, the table headed "Hook | Runs in" shows 720px of its 900px-wide content`]);
  });
});
