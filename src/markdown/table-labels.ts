import { Array as Arr, Option } from "effect";
import type { AstroIntegration } from "astro";

/**
 * Writes each body cell of a Markdown table its column's header, at build time, so that where the content column is too
 * narrow for the table's grid, src/styles/custom.css shows each row as a card that names every value it holds.
 */

/** A node of a page's HTML syntax tree as Astro's Markdown processor, Sätteri, hands it to a plugin. */
export interface TreeNode {
  readonly type: string;
}

/** An element of that tree: its tag and the nodes inside it. */
export interface TreeElement extends TreeNode {
  readonly type: "element";
  readonly tagName: string;
  readonly children: ReadonlyArray<TreeNode>;
}

interface TreeText extends TreeNode {
  readonly type: "text";
  readonly value: string;
}

const isElement = (node: TreeNode): node is TreeElement => node.type === "element";

const isText = (node: TreeNode): node is TreeText => node.type === "text";

/** An attribute the build writes on one cell of a table. */
export interface CellAttribute {
  readonly cell: TreeElement;
  /**
   * `data-label` names the cell's column; `data-empty` marks a cell with nothing in it; `data-continues` marks an empty
   * first cell, which in these tables means the row belongs to the one above, and holds that row's first cell as text.
   */
  readonly name: "data-label" | "data-empty" | "data-continues";
  readonly value: string;
}

const childElements = (parent: TreeElement, tagName: string): ReadonlyArray<TreeElement> =>
  parent.children.filter(isElement).filter((child) => child.tagName === tagName);

const CELL_TAGS: ReadonlyArray<string> = ["th", "td"];

const cellsOf = (row: TreeElement): ReadonlyArray<TreeElement> => row.children.filter(isElement).filter((cell) => CELL_TAGS.includes(cell.tagName));

const textOf = (node: TreeNode): string => {
  if (isText(node)) return node.value;
  if (isElement(node)) return node.children.map(textOf).join("");
  return "";
};

/** A cell's text as one line, with its spacing collapsed. */
const plainText = (cell: TreeElement): string => textOf(cell).replace(/\s+/g, " ").trim();

/** A cell with no text and no element, such as an image, in it. */
const isEmpty = (cell: TreeElement): boolean => plainText(cell) === "" && !cell.children.some(isElement);

/**
 * The attributes the build writes on the body cells of `table`: every body cell gets `data-label`, its column's header as
 * text, and an empty one gets `data-continues` when it is a row's first cell under a first cell that holds something,
 * else `data-empty`. A table with no header row gets none, since nothing names its columns.
 */
export const tableCellAttributes = (table: TreeElement): ReadonlyArray<CellAttribute> => {
  const headerRows = childElements(table, "thead").flatMap((head) => childElements(head, "tr"));
  const maybeHeaderRow = Arr.head(headerRows);
  if (Option.isNone(maybeHeaderRow)) return [];
  const headers = cellsOf(maybeHeaderRow.value).map(plainText);
  const rows = childElements(table, "tbody").flatMap((body) => childElements(body, "tr"));
  const [, attributes] = Arr.mapAccum(rows, Option.none<string>(), (maybeAbove, row) => {
    const cells = cellsOf(row);
    const rowAttributes = cells.flatMap((cell, column): ReadonlyArray<CellAttribute> => {
      const label: CellAttribute = { cell, name: "data-label", value: Option.getOrElse(Arr.get(headers, column), () => "") };
      if (!isEmpty(cell)) return [label];
      const maybeContinued = column === 0 ? maybeAbove : Option.none<string>();
      return Option.match(maybeContinued, {
        onNone: (): ReadonlyArray<CellAttribute> => [label, { cell, name: "data-empty", value: "" }],
        onSome: (above): ReadonlyArray<CellAttribute> => [label, { cell, name: "data-continues", value: above }],
      });
    });
    const maybeFirst = Option.filter(Arr.head(cells), (cell) => !isEmpty(cell));
    return [Option.orElse(Option.map(maybeFirst, plainText), () => maybeAbove), rowAttributes];
  });
  return attributes.flat();
};

/** The one part of Sätteri's visitor context the labels use: writing an attribute on an element of the page's tree. */
interface AttributeWriter {
  setProperty(node: TreeElement, key: string, value: string): void;
}

/** Sätteri's shape for an HTML syntax tree plugin: a visitor for each `table` element. */
const TABLE_LABELS_PLUGIN = {
  name: "jive-docs-table-labels",
  element: {
    filter: ["table"],
    visit: (table: TreeElement, context: AttributeWriter): void => {
      for (const { cell, name, value } of tableCellAttributes(table)) context.setProperty(cell, name, value);
    },
  },
};

/**
 * Adds the table labels to the pages' Markdown and MDX, the way Starlight adds its own transforms: onto the plugin list of
 * the Sätteri processor Astro renders both with. Astro's `markdown.rehypePlugins` would need `@astrojs/markdown-remark`,
 * which Astro 7 no longer installs. Fails the build if the processor is another one, whose pages would show tables as
 * cards with no labels.
 */
export const tableLabels = (): AstroIntegration => ({
  name: "jive-docs-table-labels",
  hooks: {
    "astro:config:setup": ({ config }) => {
      const { processor } = config.markdown;
      const { options } = processor;
      if (processor.name !== "satteri" || !("hastPlugins" in options) || !Array.isArray(options.hastPlugins)) {
        throw new Error(`Cannot label the docs' tables: they need Astro's Sätteri Markdown processor, not "${processor.name}"`);
      }
      options.hastPlugins.push(TABLE_LABELS_PLUGIN);
    },
  },
});
