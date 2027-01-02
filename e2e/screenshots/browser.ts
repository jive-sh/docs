import { Effect, Option, type Scope } from "effect";
import { chromium, type Browser, type BrowserContextOptions, type Locator, type Page } from "playwright";
import { occlusions, type Box, type Layering, type Pinned } from "./occlusion";
import { State, type Example, type Shot, type ShowcaseInteraction, type Viewport } from "./plan";
import { navigationPath, pageProblems, type SidebarLink } from "./site";
import { tableProblems, type Drawn, type DrawnCell, type TableLayout } from "./tables";

/** Runs one Playwright call; its rejection becomes this program's failure, saying what was being done. */
const playwright = <A>(doing: string, run: () => Promise<A>): Effect.Effect<A, string> =>
  Effect.tryPromise({ try: run, catch: (error) => `${doing}: ${error instanceof Error ? error.message : String(error)}` });

const startChromium = playwright("Cannot start Chromium", () => chromium.launch());

/** Headless Chromium, open for the scope and closed when it ends. */
export const launchBrowser = Effect.acquireRelease(startChromium, (browser) => Effect.promise(() => browser.close()));

const SEARCH_INPUT = "#starlight__search input.pagefind-ui__search-input";
const SEARCH_RESULT = "#starlight__search .pagefind-ui__result";
const SEARCH_MESSAGE = "#starlight__search .pagefind-ui__message";
const SHOWCASE = "[data-jive-workflow-showcase]";
/** Starlight's theme select: the native select inside its `starlight-theme-select` element, offering dark, light and auto. */
const THEME_SELECT = "starlight-theme-select select";
const MENU_BUTTON = "button[popovertarget='starlight__sidebar']";
const CONTENT_COLUMN = ".sl-markdown-content";
/** The tables of the content column that src/styles/custom.css lays out: every Markdown table, and none a component draws. */
const MARKDOWN_TABLES = "table:not(:where(.not-content *, .mermaid *, [data-jive-workflow-showcase] *))";

/**
 * What `@jive-sh/workflow-platform` draws in place of a diagram or its counts when it has nothing to show. The showcase
 * must show none of them: each is an error state, not a reader's view of a workflow.
 */
const UNAVAILABLE_TEXTS = ["Diagram unavailable", "Task counts and metrics unavailable", "Connector unavailable", "Subscription unavailable"];

/** The site as a reader first sees it: dark, since the theme follows the system's, with animations reduced. */
const windowOptions = (input: { readonly viewport: Viewport; readonly origin: string }): BrowserContextOptions => ({
  baseURL: input.origin,
  viewport: { width: input.viewport.width, height: input.viewport.height },
  deviceScaleFactor: input.viewport.scale,
  isMobile: input.viewport.mobile,
  hasTouch: input.viewport.mobile,
  colorScheme: "dark",
  reducedMotion: "reduce",
});

interface OpenPage {
  readonly page: Page;
  /** What the page's scripts threw since it opened. */
  readonly errors: ReadonlyArray<string>;
}

/** A page in a window of its own, so no state one capture leaves, such as a chosen theme, reaches another. */
const openPage = Effect.fn(function* (browser: Browser, viewport: Viewport, origin: string): Effect.fn.Return<OpenPage, string, Scope.Scope> {
  const open = playwright("Cannot open a browser window", () => browser.newContext(windowOptions({ viewport, origin })));
  const context = yield* Effect.acquireRelease(open, (opened) => Effect.promise(() => opened.close()));
  const page = yield* playwright("Cannot open a page", () => context.newPage());
  const errors: Array<string> = [];
  page.on("pageerror", (error) => errors.push(error.message));
  return { page, errors };
});

/** In the page: loads every image now, lazy ones included, and lists each one that did not load. */
const loadImages = async (): Promise<ReadonlyArray<string>> => {
  const images = Array.from(document.images);
  for (const image of images) image.loading = "eager";
  const broken = await Promise.all(
    images.map(async (image) => {
      try {
        await image.decode();
        return "";
      } catch {
        return image.src;
      }
    }),
  );
  await document.fonts.ready;
  return broken.filter((src) => src !== "");
};

/** In the page: whether astro-mermaid has drawn every diagram; a diagram it could not draw holds an error, not an svg. */
const mermaidDrawn = (): boolean => {
  const diagrams = Array.from(document.querySelectorAll("pre.mermaid"));
  return diagrams.every((diagram) => diagram.hasAttribute("data-processed") && diagram.querySelectorAll("svg").length > 0);
};

/** In the page: resolves once the browser has drawn two more frames, so a layout the last step started is on screen. */
const nextFrames = (): Promise<void> => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));

/** In the page: whether every search result has loaded its title and excerpt. */
const searchResultsLoaded = (): boolean => document.querySelectorAll("#starlight__search .pagefind-ui__result .pagefind-ui__loading").length === 0;

/** The window the browser gave the page, in CSS pixels, and how many device pixels each takes. */
export interface ActualViewport {
  readonly width: number;
  readonly height: number;
  readonly scale: number;
}

/** In the page: the window's size and pixel ratio. */
const measureWindow = (): ActualViewport => ({ width: window.innerWidth, height: window.innerHeight, scale: window.devicePixelRatio });

interface PageSummary {
  readonly heading: string;
  readonly links: ReadonlyArray<SidebarLink>;
}

/** In the page: the text of Starlight's page title and each link of its sidebar. */
const summarize = (): PageSummary => {
  const headings = Array.from(document.querySelectorAll<HTMLElement>("#_top"));
  const anchors = Array.from(document.querySelectorAll<HTMLAnchorElement>("#starlight__sidebar a[href]"));
  return {
    heading: headings.map((heading) => heading.innerText).join(""),
    links: anchors.map((anchor) => ({ href: anchor.href, current: anchor.matches('[aria-current="page"]') })),
  };
};

/** Where the lowest part of a diagram is, against the canvas that clips it, in the window's CSS pixels. */
interface DiagramReach {
  readonly canvasTop: number;
  readonly canvasBottom: number;
  readonly lowestBottom: number;
  readonly parts: number;
}

/** In the page: how far down the canvas's diagram reaches; every child of its flow but the lines is a card or symbol. */
const diagramReach = (canvas: Element): DiagramReach => {
  const frame = canvas.getBoundingClientRect();
  const parts = Array.from(canvas.querySelectorAll(".flow > :not(svg)"), (part) => part.getBoundingClientRect().bottom);
  return { canvasTop: frame.top, canvasBottom: frame.bottom, lowestBottom: Math.max(...parts), parts: parts.length };
};

/** In the page: where the element is drawn, and each shown element outside it that is pinned to the window. */
const measureLayering = (target: Element): Layering => {
  const boxOf = (element: Element): Box => {
    const { top, bottom, left, right } = element.getBoundingClientRect();
    return { top, bottom, left, right };
  };
  const pinned = Array.from(document.querySelectorAll("body *"), (element): ReadonlyArray<Pinned> => {
    const { position, visibility } = getComputedStyle(element);
    const pins = position === "fixed" || position === "sticky";
    if (!pins || visibility !== "visible" || target.contains(element) || element.contains(target)) return [];
    const name = [element.localName, ...Array.from(element.classList, (part) => `.${part}`)].join("");
    return [{ name, position, box: boxOf(element) }];
  });
  return { target: boxOf(target), pinned: pinned.flat() };
};

/**
 * In the page: how each Markdown table `selector` finds in each content column is drawn, against that column. A cell not
 * drawn, or inside an element clipped to nothing to hide it from sight but not from screen readers, as a phone's header
 * row is, is left out.
 */
const measureTables = (columns: ReadonlyArray<Element>, selector: string): ReadonlyArray<TableLayout> =>
  columns.flatMap((content) => {
    const { left, right } = content.getBoundingClientRect();
    const drawn = (box: Element): Drawn => {
      const edges = box.getBoundingClientRect();
      return { left: edges.left, right: edges.right, contentWidth: box.scrollWidth, shownWidth: box.clientWidth };
    };
    return Array.from(content.querySelectorAll(selector), (table): TableLayout => {
      const hidden = Array.from(table.querySelectorAll("*")).filter((part) => {
        const style = getComputedStyle(part);
        return style.getPropertyValue("clip-path") === "inset(50%)" || style.getPropertyValue("clip") === "rect(0px, 0px, 0px, 0px)";
      });
      const rows = Array.from(table.querySelectorAll(":scope > thead > tr, :scope > tbody > tr"));
      const cells = rows.flatMap((row, index) => {
        const inRow = Array.from(row.querySelectorAll(":scope > th, :scope > td"));
        return inRow.flatMap((cell, column): ReadonlyArray<DrawnCell> => {
          const shown = cell.getClientRects().length > 0 && !hidden.some((part) => part.contains(cell));
          return shown ? [{ ...drawn(cell), row: index, column }] : [];
        });
      });
      return {
        headers: Array.from(table.querySelectorAll<HTMLElement>(":scope > thead > tr > th"), (header) => header.innerText.trim()),
        column: { left, right },
        table: drawn(table),
        cells,
        unlabeledCells: table.querySelectorAll(":scope > tbody > tr > td:not([data-label])").length,
      };
    });
  });

/** Waits until the page shows all it will: every image loaded, every font ready, every Mermaid diagram drawn. */
const settle = Effect.fn(function* (page: Page, path: string): Effect.fn.Return<void, string> {
  const broken = yield* playwright(`Cannot load the images of ${path}`, () => page.evaluate(loadImages));
  if (broken.length > 0) return yield* Effect.fail(`${path} shows images that did not load: ${broken.join(", ")}`);
  yield* playwright(`The Mermaid diagrams of ${path} did not render`, () => page.waitForFunction(mermaidDrawn));
  yield* playwright(`${path} did not finish drawing`, () => page.evaluate(nextFrames));
});

const visit = Effect.fn(function* (page: Page, path: string): Effect.fn.Return<void, string> {
  const maybeResponse = Option.fromNullishOr(yield* playwright(`Cannot load ${path}`, () => page.goto(path)));
  const status = Option.match(maybeResponse, { onNone: () => 0, onSome: (response) => response.status() });
  if (status !== 200) return yield* Effect.fail(`${path} answered ${status}, not 200`);
  yield* settle(page, path);
});

/** Fails with each Markdown table of `path` that is wider than the content column or than it shows, or has cells with no label. */
const checkTables = Effect.fn(function* (page: Page, path: string): Effect.fn.Return<void, string> {
  const measure = () => page.locator(CONTENT_COLUMN).evaluateAll(measureTables, MARKDOWN_TABLES);
  const tables = yield* playwright(`Cannot measure the tables of ${path}`, measure);
  const problems = tableProblems({ path, tables });
  if (problems.length > 0) return yield* Effect.fail(problems.join("; "));
});

const checkPage = Effect.fn(function* (page: Page, origin: string, path: string): Effect.fn.Return<void, string> {
  const summary = yield* playwright(`Cannot read ${path}`, () => page.evaluate(summarize));
  const problems = pageProblems({ path, origin, heading: summary.heading, links: summary.links });
  if (problems.length > 0) return yield* Effect.fail(problems.join("; "));
  yield* checkTables(page, path);
});

const openSearch = Effect.fn(function* (page: Page): Effect.fn.Return<void, string> {
  yield* playwright("Cannot open the search dialog", () => page.locator("button[data-open-modal]").click());
  yield* playwright("The search dialog did not show its search field", () => page.locator(SEARCH_INPUT).waitFor());
});

/** The search dialog as it opens, before the reader types: an empty field and no results or message. */
const showSearchOpen = Effect.fn(function* (page: Page): Effect.fn.Return<void, string> {
  yield* openSearch(page);
  const value = yield* playwright("Cannot read the search field", () => page.locator(SEARCH_INPUT).inputValue());
  if (value !== "") return yield* Effect.fail(`The search field opened holding "${value}", not empty`);
  const results = yield* playwright("Cannot count the search results", () => page.locator(SEARCH_RESULT).count());
  if (results > 0) return yield* Effect.fail(`The search dialog opened showing ${results} results before any search`);
});

const search = Effect.fn(function* (page: Page, query: string): Effect.fn.Return<void, string> {
  yield* openSearch(page);
  yield* playwright(`Cannot search for "${query}"`, () => page.locator(SEARCH_INPUT).fill(query));
});

const showSearchResults = Effect.fn(function* (page: Page, query: string): Effect.fn.Return<void, string> {
  yield* search(page, query);
  yield* playwright(`Searching for "${query}" found no result`, () => page.locator(SEARCH_RESULT).first().waitFor());
  yield* playwright(`The results for "${query}" did not load`, () => page.waitForFunction(searchResultsLoaded));
});

const showNoSearchResults = Effect.fn(function* (page: Page, query: string): Effect.fn.Return<void, string> {
  yield* search(page, query);
  const message = page.locator(SEARCH_MESSAGE, { hasText: `No results for ${query}` });
  yield* playwright(`Searching for "${query}" did not say it found nothing`, () => message.waitFor());
  const results = yield* playwright("Cannot count the search results", () => page.locator(SEARCH_RESULT).count());
  if (results > 0) return yield* Effect.fail(`Searching for "${query}" found ${results} results, not none`);
});

const openMenu = Effect.fn(function* (page: Page): Effect.fn.Return<void, string> {
  yield* playwright("Cannot open the menu", () => page.locator(MENU_BUTTON).click());
  const open = yield* playwright("Cannot read the menu", () => page.locator("#starlight__sidebar").evaluate((pane) => pane.matches(":popover-open")));
  if (!open) return yield* Effect.fail("The menu button did not open the menu");
});

const openTableOfContents = Effect.fn(function* (page: Page): Effect.fn.Return<void, string> {
  yield* playwright("Cannot open the table of contents", () => page.locator("#starlight__on-this-page--mobile").click());
  const contents = page.locator("#starlight__mobile-toc");
  const open = yield* playwright("Cannot read the table of contents", () => contents.evaluate((details) => details.hasAttribute("open")));
  const entries = yield* playwright("Cannot count the table of contents", () => contents.locator(".dropdown a").count());
  if (!open || entries === 0) return yield* Effect.fail("The table of contents did not open with its entries");
});

const visibleThemeSelect = (page: Page): Locator => page.locator(THEME_SELECT).filter({ visible: true }).first();

/** Chooses a theme in the visible theme select and checks Starlight applied it to the page. */
const applyTheme = Effect.fn(function* (page: Page, theme: string): Effect.fn.Return<void, string> {
  yield* playwright(`Cannot choose the ${theme} theme`, () => visibleThemeSelect(page).selectOption(theme));
  const maybeChosen = Option.fromNullishOr(yield* playwright("Cannot read the theme", () => page.locator("html").getAttribute("data-theme")));
  if (!Option.contains(maybeChosen, theme)) return yield* Effect.fail(`Choosing the ${theme} theme did not apply it`);
});

const chooseTheme = Effect.fn(function* (page: Page, viewport: Viewport, theme: string): Effect.fn.Return<void, string> {
  // On a phone the theme picker of a page with a sidebar is in the menu, which this capture shows open.
  if (viewport.mobile) yield* openMenu(page);
  yield* applyTheme(page, theme);
});

/**
 * Brings the page's theme select into view as a reader finds it: shown on the page, or in the menu where the page has
 * one. The home page has no menu, so on a phone its header must show the select itself (jive-sh/docs#28).
 */
const reachThemeSelect = Effect.fn(function* (page: Page): Effect.fn.Return<void, string> {
  const shown = yield* playwright("Cannot look for the theme select", () => visibleThemeSelect(page).isVisible());
  if (shown) return;
  const hasMenu = yield* playwright("Cannot look for the menu button", () => page.locator(MENU_BUTTON).isVisible());
  if (!hasMenu) return yield* Effect.fail(`The page shows no theme select (${THEME_SELECT}) and no menu to find one in`);
  yield* openMenu(page);
  const inMenu = yield* playwright("Cannot look for the theme select in the menu", () => visibleThemeSelect(page).isVisible());
  if (!inMenu) return yield* Effect.fail(`The menu shows no theme select (${THEME_SELECT})`);
});

/** Closes the menu if choosing a theme left it open over the page. */
const closeMenu = Effect.fn(function* (page: Page): Effect.fn.Return<void, string> {
  const menu = page.locator("#starlight__sidebar:popover-open");
  const open = yield* playwright("Cannot read the menu", () => menu.isVisible());
  if (!open) return;
  yield* playwright("Cannot close the menu", () => page.keyboard.press("Escape"));
  yield* playwright("The menu did not close", () => menu.waitFor({ state: "hidden" }));
});

const showcaseOf = (page: Page): Locator => page.locator(SHOWCASE);

/** The diagram's own parts, inside the shadow root the platform draws it in; locators reach into open shadow roots. */
const stageOf = (page: Page): Locator => showcaseOf(page).locator("[data-wf-stage]");

/** Checks the showcase shows the example: its tab selected, its summary, its first step, a line, and no error state. */
const checkExample = Effect.fn(function* (page: Page, example: Example): Effect.fn.Return<void, string> {
  const showcase = showcaseOf(page);
  const tab = showcase.locator(`[data-wf-id="${example.id}"]`);
  const maybeSelected = Option.fromNullishOr(yield* playwright("Cannot read the example tabs", () => tab.getAttribute("aria-selected")));
  if (!Option.contains(maybeSelected, "true")) return yield* Effect.fail(`Selecting the ${example.id} example did not select its tab`);
  const summary = yield* playwright("Cannot read the example's summary", () => showcase.locator("[data-wf-summary]").innerText());
  if (summary.trim() !== example.summary.trim()) return yield* Effect.fail(`The ${example.id} example shows another example's summary`);
  const stage = stageOf(page);
  yield* playwright(`The ${example.id} diagram did not show its first step`, () => stage.getByText(example.firstStep).first().waitFor());
  yield* playwright(`The ${example.id} diagram drew no line`, () => stage.locator("svg.wires path[d]").first().waitFor({ state: "attached" }));
  for (const text of UNAVAILABLE_TEXTS) {
    const shown = yield* playwright(`Cannot look for "${text}"`, () => showcase.getByText(text, { exact: true }).count());
    if (shown > 0) return yield* Effect.fail(`The ${example.id} showcase shows "${text}"`);
  }
});

const showExample = Effect.fn(function* (page: Page, example: Example): Effect.fn.Return<void, string> {
  yield* playwright(`Cannot select the ${example.id} example`, () => showcaseOf(page).locator(`[data-wf-id="${example.id}"]`).click());
  yield* checkExample(page, example);
});

const openKey = Effect.fn(function* (page: Page): Effect.fn.Return<void, string> {
  const toggle = stageOf(page).locator("button.key-toggle");
  yield* playwright("Cannot open the diagram's key", () => toggle.click());
  const maybeExpanded = Option.fromNullishOr(yield* playwright("Cannot read the Key button", () => toggle.getAttribute("aria-expanded")));
  if (!Option.contains(maybeExpanded, "true")) return yield* Effect.fail("The Key button did not open the key");
  yield* playwright("The diagram's key did not show", () => stageOf(page).locator("#key").waitFor());
});

const openDefinition = Effect.fn(function* (page: Page, example: Example): Effect.fn.Return<void, string> {
  const definition = stageOf(page).locator("details#definition");
  yield* playwright("Cannot open View definition", () => definition.locator("summary").click());
  const open = yield* playwright("Cannot read View definition", () => definition.evaluate((details) => details.hasAttribute("open")));
  if (!open) return yield* Effect.fail("View definition did not open");
  const source = yield* playwright("Cannot read the workflow definition", () => definition.locator("pre").innerText());
  if (!source.includes(`"id": "${example.id}"`)) return yield* Effect.fail(`View definition does not show the ${example.id} workflow`);
});

const expandWorkflow = Effect.fn(function* (page: Page): Effect.fn.Return<void, string> {
  const stage = stageOf(page);
  yield* playwright("Cannot expand the workflow", () => stage.locator("button.expand").click());
  const dialog = stage.locator("dialog.fullscreen");
  const open = yield* playwright("Cannot read the expanded workflow", () => dialog.evaluate((node) => node.hasAttribute("open")));
  if (!open) return yield* Effect.fail("Expand workflow did not open the diagram over the page");
  yield* playwright("The expanded workflow shows no way back", () => stage.locator("button.exit-fullscreen").waitFor());
});

const traceRoute = Effect.fn(function* (page: Page): Effect.fn.Return<void, string> {
  const stage = stageOf(page);
  yield* playwright("Cannot click a route's label", () => stage.locator(".flow button.outcome").first().click());
  yield* playwright("Clicking a route's label traced no line", () => stage.locator("svg.wires path.traced").first().waitFor({ state: "attached" }));
});

/**
 * Zooms in with the zoom control, drags the diagram, then goes to its end as a keyboard reader would, and checks each
 * step moved the view and that the end of the diagram, below the first view on a phone, is then inside the canvas.
 */
const panAndZoom = Effect.fn(function* (page: Page): Effect.fn.Return<void, string> {
  const stage = stageOf(page);
  const canvas = stage.locator("section.canvas");
  const moving = canvas.locator(".stage");
  const transform = () => playwright("Cannot read the diagram's position", () => moving.evaluate((node) => node.style.transform));
  const before = yield* transform();
  yield* playwright("Cannot zoom in", () => stage.getByRole("button", { name: "Zoom in" }).click());
  const zoom = yield* playwright("Cannot read the zoom", () => stage.getByRole("button", { name: "Reset zoom" }).innerText());
  if (zoom.trim() === "100%") return yield* Effect.fail("Zoom in left the diagram at 100%");
  const zoomed = yield* transform();
  if (zoomed === before) return yield* Effect.fail("Zoom in did not change the diagram's scale");
  yield* playwright("Cannot scroll the diagram into view", () => canvas.evaluate((node) => node.scrollIntoView({ block: "center", inline: "nearest" })));
  const maybeBox = Option.fromNullishOr(yield* playwright("Cannot measure the canvas", () => canvas.boundingBox()));
  if (Option.isNone(maybeBox)) return yield* Effect.fail("The diagram's canvas is not on screen");
  const viewport = yield* playwright("Cannot measure the window", () => page.evaluate(measureWindow));
  const { x, y, width, height } = maybeBox.value;
  const visibleLeft = Math.max(x, 0);
  const visibleRight = Math.min(x + width, viewport.width);
  const visibleTop = Math.max(y, 64);
  const visibleBottom = Math.min(y + height, viewport.height);
  if (visibleRight - visibleLeft < 80 || visibleBottom - visibleTop < 140) return yield* Effect.fail("The diagram's canvas is not on screen");
  const from = { x: visibleLeft + (visibleRight - visibleLeft) * 0.6, y: visibleTop + (visibleBottom - visibleTop) * 0.7 };
  yield* playwright("Cannot drag the diagram", async () => {
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x - 60, from.y - 120, { steps: 8 });
    await page.mouse.up();
  });
  const dragged = yield* transform();
  if (dragged === zoomed) return yield* Effect.fail("Dragging did not pan the diagram");
  yield* playwright("Cannot focus the canvas", () => canvas.focus());
  yield* playwright("Cannot go to the end of the diagram", () => page.keyboard.press("End"));
  yield* playwright("Cannot leave the canvas", () => canvas.evaluate((node) => node.blur()));
  const reach = yield* playwright("Cannot measure the diagram", () => canvas.evaluate(diagramReach));
  const reached = reach.parts > 0 && reach.lowestBottom > reach.canvasTop && reach.lowestBottom <= reach.canvasBottom + 1;
  if (!reached) return yield* Effect.fail("After panning to the end, the end of the diagram is still outside its canvas");
});

const switchToLight = Effect.fn(function* (page: Page, example: Example): Effect.fn.Return<void, string> {
  const editor = (theme: "dark" | "light") => stageOf(page).locator(theme === "light" ? "section.editor.light" : "section.editor:not(.light)");
  yield* playwright("The diagram did not start dark", () => editor("dark").waitFor());
  yield* reachThemeSelect(page);
  yield* applyTheme(page, "light");
  yield* closeMenu(page);
  yield* playwright("The diagram did not switch to light", () => editor("light").waitFor());
  const scheme = yield* playwright("Cannot read the diagram's colours", () => editor("light").evaluate((node) => getComputedStyle(node).colorScheme));
  if (scheme !== "light") return yield* Effect.fail(`The diagram uses ${scheme} colours in the light theme`);
  yield* checkExample(page, example);
});

const interact = (page: Page, example: Example, interaction: ShowcaseInteraction): Effect.Effect<void, string> => {
  const steps: Readonly<Record<ShowcaseInteraction, () => Effect.Effect<void, string>>> = {
    key: () => openKey(page),
    definition: () => openDefinition(page, example),
    expanded: () => expandWorkflow(page),
    "route-traced": () => traceRoute(page),
    "pan-zoom": () => panAndZoom(page),
    "theme-light": () => switchToLight(page, example),
  };
  return Effect.andThen(showExample(page, example), steps[interaction]());
};

/** Puts the page in the shot's state and checks it shows what that state should. */
const showState = (input: { readonly page: Page; readonly origin: string; readonly shot: Shot }): Effect.Effect<void, string> => {
  const { page, origin, shot } = input;
  return State.$match(shot.state, {
    Page: () => checkPage(page, origin, shot.route.path),
    SearchOpen: () => showSearchOpen(page),
    SearchResults: ({ query }) => showSearchResults(page, query),
    SearchNoResults: ({ query }) => showNoSearchResults(page, query),
    MobileNavigation: () => openMenu(page),
    MobileTableOfContents: () => openTableOfContents(page),
    Theme: ({ theme }) => chooseTheme(page, shot.viewport, theme),
    WorkflowExample: (example) => showExample(page, example),
    WorkflowInteraction: ({ example, interaction }) => interact(page, example, interaction),
  });
};

const PICTURE_OPTIONS = { animations: "disabled", caret: "hide" } as const;

/** Fails with each element pinned to the window that is drawn over the element `selector` names at the page's current scroll. */
const checkUncovered = Effect.fn(function* (page: Page, selector: string): Effect.fn.Return<void, string> {
  const layering = yield* playwright(`Cannot measure what is drawn over ${selector}`, () => page.locator(selector).evaluate(measureLayering));
  const problems = occlusions({ selector, layering });
  if (problems.length > 0) return yield* Effect.fail(problems.join("; "));
});

/**
 * Takes the picture of the element `selector` names with its top at the top of the window's scrollport, which
 * Starlight's `scroll-padding-top` keeps below the header it pins over the page. A picture taller than the window is
 * drawn beyond it with each pinned element where the window is scrolled to, and Playwright does not scroll an element
 * that already fills the window, so an interaction that left the page scrolled into the showcase drew the header across
 * its picture (jive-sh/docs#36). It checks nothing pinned is over the element before the picture, and again after it at
 * the scroll the picture was taken at, since Playwright first scrolls an element it takes a picture of into view when it
 * is not.
 */
const elementPicture = Effect.fn(function* (page: Page, selector: string, doing: string): Effect.fn.Return<Uint8Array, string> {
  const element = page.locator(selector);
  yield* playwright(`Cannot scroll to ${selector}`, () => element.evaluate((node) => node.scrollIntoView({ block: "start", inline: "nearest" })));
  yield* playwright(`${selector} did not finish drawing`, () => page.evaluate(nextFrames));
  yield* checkUncovered(page, selector);
  const bytes = yield* playwright(doing, () => element.screenshot(PICTURE_OPTIONS));
  yield* Effect.mapError(checkUncovered(page, selector), (problem) => `At the scroll the picture was taken at, ${problem}`);
  return bytes;
});

const takePicture = (page: Page, shot: Shot): Effect.Effect<Uint8Array, string> => {
  const doing = `Cannot take the screenshot ${shot.file}`;
  if (shot.extent === "element") return elementPicture(page, SHOWCASE, doing);
  return playwright(doing, () => page.screenshot({ ...PICTURE_OPTIONS, fullPage: shot.extent === "fullPage" }));
};

/** A screenshot as the browser took it, and the route and window the browser had when it took it. */
export interface Capture {
  readonly bytes: Uint8Array;
  readonly actualRoute: string;
  readonly actualViewport: ActualViewport;
}

/**
 * Opens the shot's route at its viewport, puts it in its state, checks it shows what that state should, that reaching
 * it neither left nor reloaded the page and that its scripts threw nothing, and takes its screenshot. Fails with what
 * the page got wrong.
 */
export const capture = Effect.fn(function* (browser: Browser, origin: string, shot: Shot): Effect.fn.Return<Capture, string, Scope.Scope> {
  const { page, errors } = yield* openPage(browser, shot.viewport, origin);
  yield* visit(page, shot.route.path);
  const navigations: Array<string> = [];
  page.on("framenavigated", (frame) => {
    if (frame === page.mainFrame()) navigations.push(frame.url());
  });
  yield* showState({ page, origin, shot });
  yield* settle(page, shot.route.path);
  yield* playwright("Cannot move the pointer off the page", () => page.mouse.move(0, 0));
  const actualViewport = yield* playwright("Cannot measure the window", () => page.evaluate(measureWindow));
  const actualRoute = new URL(page.url()).pathname;
  const bytes = yield* takePicture(page, shot);
  if (navigations.length > 0) return yield* Effect.fail(`${shot.route.path} navigated to ${navigations.join(", ")} while reaching ${shot.stateName}`);
  if (actualRoute !== shot.route.path) return yield* Effect.fail(`${shot.route.path} showed ${actualRoute} instead`);
  if (errors.length > 0) return yield* Effect.fail(`${shot.route.path} threw ${errors.join("; ")}`);
  return { bytes, actualRoute, actualViewport };
});

/**
 * The paths the built navigation links to, read from the sidebar of `path` at `viewport`, where Starlight renders the
 * whole sidebar from `astro.config.mjs`. Read once, apart from the captures, so it holds whichever pictures are reused.
 */
export const readNavigation = Effect.fn(function* (
  browser: Browser,
  origin: string,
  input: { readonly path: string; readonly viewport: Viewport },
): Effect.fn.Return<ReadonlyArray<string>, string, Scope.Scope> {
  const { page } = yield* openPage(browser, input.viewport, origin);
  yield* visit(page, input.path);
  const summary = yield* playwright(`Cannot read the navigation of ${input.path}`, () => page.evaluate(summarize));
  return summary.links.flatMap((link) => Option.toArray(navigationPath({ href: link.href, origin })));
});
