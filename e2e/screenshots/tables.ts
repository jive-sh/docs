import { Array as Arr, Option } from "effect";

/** Where a box starts and ends across the window, in the window's CSS pixels, as `getBoundingClientRect` gives them. */
export interface Span {
  readonly left: number;
  readonly right: number;
}

/** A box drawn on the page, with how wide its content is against how wide it shows it. */
export interface Drawn extends Span {
  /** The width of what the box holds, the part it scrolls or clips included: its `scrollWidth`. */
  readonly contentWidth: number;
  /** The width the box shows its content in: its `clientWidth`. */
  readonly shownWidth: number;
}

/** A cell of a table as drawn, in its row, where row 0 is the header row, and its column. */
export interface DrawnCell extends Drawn {
  readonly row: number;
  readonly column: number;
}

/** How a Markdown table is drawn in the page's content column, at the page's current width. */
export interface TableLayout {
  /** The text of each header cell, which names the table and its columns in a problem. */
  readonly headers: ReadonlyArray<string>;
  /** The content column the table must fit in. */
  readonly column: Span;
  readonly table: Drawn;
  /** Each cell a reader sees. Cells not drawn, and those hidden from sight on purpose, such as a header row a phone only reads aloud, are left out. */
  readonly cells: ReadonlyArray<DrawnCell>;
  /** How many body cells have no `data-label`: the column's header the build writes on each, which a phone shows above the cell's value. */
  readonly unlabeledCells: number;
}

/** Subpixel layout can put an edge a fraction of a pixel out; a whole pixel is a box that does not fit. */
const TOLERANCE = 1;

/** Why the box `what` names pushes past the content column or cuts off its own content, if it does. */
const overflowsOf = (what: string, box: Drawn, column: Span): ReadonlyArray<string> => [
  ...(box.right > column.right + TOLERANCE ? [`${what} reaches ${Math.round(box.right - column.right)}px past the right of the content column`] : []),
  ...(box.left < column.left - TOLERANCE ? [`${what} reaches ${Math.round(column.left - box.left)}px past the left of the content column`] : []),
  ...(box.contentWidth > box.shownWidth + TOLERANCE ? [`${what} shows ${box.shownWidth}px of its ${box.contentWidth}px-wide content`] : []),
];

/**
 * Why a reader of `path` would find a Markdown table cut off at its sides or unlabeled: one message for each table, or cell
 * of one, wider than the content column or than it shows, and one for each table with body cells a phone would show with
 * no label. Starlight scrolls a table wider than the column sideways, so a screenshot cuts it off at the column's edge, as
 * the captures of packages/abstracts and packages/cicd at cb316c7 showed. Empty when every table fits and is labeled.
 */
export const tableProblems = (input: { readonly path: string; readonly tables: ReadonlyArray<TableLayout> }): ReadonlyArray<string> => {
  const { path, tables } = input;
  return tables.flatMap((layout) => {
    const name = `On ${path}, the table headed "${layout.headers.join(" | ")}"`;
    const cellName = (cell: DrawnCell): string => {
      const header = Option.getOrElse(Arr.get(layout.headers, cell.column), () => `column ${cell.column + 1}`);
      return cell.row === 0 ? `${name}: its header "${header}"` : `${name}: row ${cell.row}'s "${header}" cell`;
    };
    const cells = layout.cells.flatMap((cell) => overflowsOf(cellName(cell), cell, layout.column));
    const count = layout.unlabeledCells;
    const unlabeled = count > 0 ? [`${name} has ${count} body cells with no label, so a phone shows their values without their column's header`] : [];
    return [...overflowsOf(name, layout.table, layout.column), ...cells, ...unlabeled];
  });
};
