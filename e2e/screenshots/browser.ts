import { Effect, Option, type Scope } from "effect";
import { chromium, type Browser, type BrowserContextOptions, type Page } from "playwright";
import { State, type Shot, type Viewport } from "./plan";
import { navigationPath, pageProblems, type SidebarLink } from "./site";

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

const checkPage = Effect.fn(function* (page: Page, origin: string, path: string): Effect.fn.Return<ReadonlyArray<SidebarLink>, string> {
  const summary = yield* playwright(`Cannot read ${path}`, () => page.evaluate(summarize));
  const problems = pageProblems({ path, origin, heading: summary.heading, links: summary.links });
  if (problems.length > 0) return yield* Effect.fail(problems.join("; "));
  return summary.links;
});

const search = Effect.fn(function* (page: Page, query: string): Effect.fn.Return<void, string> {
  yield* playwright("Cannot open the search dialog", () => page.locator("button[data-open-modal]").click());
  yield* playwright(`Cannot search for "${query}"`, () => page.locator(SEARCH_INPUT).fill(query));
});

const showSearchResults = Effect.fn(function* (page: Page, query: string): Effect.fn.Return<ReadonlyArray<SidebarLink>, string> {
  yield* search(page, query);
  yield* playwright(`Searching for "${query}" found no result`, () => page.locator(SEARCH_RESULT).first().waitFor());
  yield* playwright(`The results for "${query}" did not load`, () => page.waitForFunction(searchResultsLoaded));
  return [];
});

const showNoSearchResults = Effect.fn(function* (page: Page, query: string): Effect.fn.Return<ReadonlyArray<SidebarLink>, string> {
  yield* search(page, query);
  const message = page.locator(SEARCH_MESSAGE, { hasText: `No results for ${query}` });
  yield* playwright(`Searching for "${query}" did not say it found nothing`, () => message.waitFor());
  const results = yield* playwright("Cannot count the search results", () => page.locator(SEARCH_RESULT).count());
  if (results > 0) return yield* Effect.fail(`Searching for "${query}" found ${results} results, not none`);
  return [];
});

const openMenu = Effect.fn(function* (page: Page): Effect.fn.Return<ReadonlyArray<SidebarLink>, string> {
  yield* playwright("Cannot open the menu", () => page.locator("button[popovertarget='starlight__sidebar']").click());
  const open = yield* playwright("Cannot read the menu", () => page.locator("#starlight__sidebar").evaluate((pane) => pane.matches(":popover-open")));
  if (!open) return yield* Effect.fail("The menu button did not open the menu");
  return [];
});

const openTableOfContents = Effect.fn(function* (page: Page): Effect.fn.Return<ReadonlyArray<SidebarLink>, string> {
  yield* playwright("Cannot open the table of contents", () => page.locator("#starlight__on-this-page--mobile").click());
  const contents = page.locator("#starlight__mobile-toc");
  const open = yield* playwright("Cannot read the table of contents", () => contents.evaluate((details) => details.hasAttribute("open")));
  const entries = yield* playwright("Cannot count the table of contents", () => contents.locator(".dropdown a").count());
  if (!open || entries === 0) return yield* Effect.fail("The table of contents did not open with its entries");
  return [];
});

const chooseTheme = Effect.fn(function* (page: Page, viewport: Viewport, theme: string): Effect.fn.Return<ReadonlyArray<SidebarLink>, string> {
  // On a phone the theme picker is in the menu.
  if (viewport.mobile) yield* openMenu(page);
  const picker = page.locator("starlight-theme-select select").filter({ visible: true }).first();
  yield* playwright(`Cannot choose the ${theme} theme`, () => picker.selectOption(theme));
  const maybeChosen = Option.fromNullishOr(yield* playwright("Cannot read the theme", () => page.locator("html").getAttribute("data-theme")));
  if (!Option.contains(maybeChosen, theme)) return yield* Effect.fail(`Choosing the ${theme} theme did not apply it`);
  return [];
});

interface Example {
  readonly id: string;
  readonly summary: string;
  readonly firstStep: string;
}

const showExample = Effect.fn(function* (page: Page, example: Example): Effect.fn.Return<ReadonlyArray<SidebarLink>, string> {
  const showcase = page.locator(SHOWCASE);
  const tab = showcase.locator(`[data-wf-id="${example.id}"]`);
  yield* playwright(`Cannot select the ${example.id} example`, () => tab.click());
  const maybeSelected = Option.fromNullishOr(yield* playwright("Cannot read the example tabs", () => tab.getAttribute("aria-selected")));
  if (!Option.contains(maybeSelected, "true")) return yield* Effect.fail(`Selecting the ${example.id} example did not select its tab`);
  const summary = yield* playwright("Cannot read the example's summary", () => showcase.locator("[data-wf-summary]").innerText());
  if (summary.trim() !== example.summary.trim()) return yield* Effect.fail(`The ${example.id} example shows another example's summary`);
  const stage = showcase.locator("[data-wf-stage]");
  yield* playwright(`The ${example.id} diagram did not show its first step`, () => stage.getByText(example.firstStep).first().waitFor());
  yield* playwright(`The ${example.id} diagram drew no line`, () => stage.locator("svg.wires path[d]").first().waitFor({ state: "attached" }));
  return [];
});

/** Puts the page in the shot's state and checks it shows what that state should; the links of its sidebar for a page as it loads. */
const showState = (input: { readonly page: Page; readonly origin: string; readonly shot: Shot }): Effect.Effect<ReadonlyArray<SidebarLink>, string> => {
  const { page, origin, shot } = input;
  return State.$match(shot.state, {
    Page: () => checkPage(page, origin, shot.route.path),
    SearchResults: ({ query }) => showSearchResults(page, query),
    SearchNoResults: ({ query }) => showNoSearchResults(page, query),
    MobileNavigation: () => openMenu(page),
    MobileTableOfContents: () => openTableOfContents(page),
    Theme: ({ theme }) => chooseTheme(page, shot.viewport, theme),
    WorkflowExample: (example) => showExample(page, example),
  });
};

const takePicture = (page: Page, shot: Shot): Effect.Effect<Uint8Array, string> => {
  const options = { animations: "disabled", caret: "hide" } as const;
  const doing = `Cannot take the screenshot ${shot.file}`;
  if (shot.extent === "element") return playwright(doing, () => page.locator(SHOWCASE).screenshot(options));
  return playwright(doing, () => page.screenshot({ ...options, fullPage: shot.extent === "fullPage" }));
};

/** A screenshot as the browser took it, and the paths the page's sidebar links to. */
export interface Capture {
  readonly bytes: Uint8Array;
  readonly navigationPaths: ReadonlyArray<string>;
}

/**
 * Opens the shot's route at its viewport, puts it in its state, checks it shows what that state should and that its
 * scripts threw nothing, and takes its screenshot. Fails with what the page got wrong.
 */
export const capture = Effect.fn(function* (browser: Browser, origin: string, shot: Shot): Effect.fn.Return<Capture, string, Scope.Scope> {
  const { page, errors } = yield* openPage(browser, shot.viewport, origin);
  yield* visit(page, shot.route.path);
  const links = yield* showState({ page, origin, shot });
  yield* settle(page, shot.route.path);
  yield* playwright("Cannot move the pointer off the page", () => page.mouse.move(0, 0));
  const bytes = yield* takePicture(page, shot);
  if (errors.length > 0) return yield* Effect.fail(`${shot.route.path} threw ${errors.join("; ")}`);
  const navigationPaths = links.flatMap((link) => Option.toArray(navigationPath({ href: link.href, origin })));
  return { bytes, navigationPaths };
});
