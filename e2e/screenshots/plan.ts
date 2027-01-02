import { Array as Arr, Data, Option } from "effect";
import type { ExampleWorkflow } from "../../src/data/exampleWorkflows";
import { HOME_PATH, type Route } from "./site";

/** A browser window size the site is captured at, and how many device pixels each CSS pixel takes. */
export interface Viewport {
  /** Names the viewport in stable capture identities; unlike `name`, it never changes when files are renamed. */
  readonly id: string;
  readonly name: string;
  readonly width: number;
  readonly height: number;
  readonly scale: number;
  /** A phone: a touch screen with its meta viewport applied, where Starlight shows its mobile menu and table of contents. */
  readonly mobile: boolean;
}

/** A phone's width, as the app's screen capture for Figma uses, and a laptop's, above every Starlight breakpoint. */
export const VIEWPORTS: readonly [Viewport, Viewport] = [
  { id: "phone", name: "phone", width: 390, height: 844, scale: 2, mobile: true },
  { id: "desktop", name: "desktop", width: 1440, height: 900, scale: 1, mobile: false },
];

/** The colours a capture shows the site in. The browser starts dark; only a capture that switches theme shows light. */
export type Theme = "dark" | "light";

/** A workflow example of the home page's showcase, and what its diagram shows once selected. */
export interface Example {
  readonly id: string;
  readonly summary: string;
  readonly firstStep: string;
}

/** What a reader does to the showcase's diagram after selecting an example, each captured as a state of its own. */
export type ShowcaseInteraction = "key" | "definition" | "expanded" | "route-traced" | "pan-zoom" | "theme-light";

export const SHOWCASE_INTERACTIONS: ReadonlyArray<ShowcaseInteraction> = ["key", "definition", "expanded", "route-traced", "pan-zoom", "theme-light"];

/** The example the showcase interactions start from: Dependency Rollouts, as the dark phone and desktop examples in Figma show it. */
export const SHOWCASE_EXAMPLE_ID = "dependency-rollout";

/** What a capture shows of a page, beyond the page as it loads. */
export type State = Data.TaggedEnum<{
  Page: {};
  SearchOpen: {};
  SearchResults: { readonly query: string };
  SearchNoResults: { readonly query: string };
  MobileNavigation: {};
  MobileTableOfContents: {};
  Theme: { readonly theme: "light" };
  WorkflowExample: Example;
  WorkflowInteraction: { readonly example: Example; readonly interaction: ShowcaseInteraction };
}>;
export const State = Data.taggedEnum<State>();

/** How much of the window a capture holds: the whole page, the window as it is, or one element of the page. */
export type Extent = "fullPage" | "viewport" | "element";

/** One screenshot to take: a route in a state, at a viewport and theme, filed under `file`. */
export interface Shot {
  readonly route: Route;
  readonly state: State;
  /** The state's stable ID, which also names its file. */
  readonly stateName: string;
  readonly viewport: Viewport;
  readonly theme: Theme;
  readonly extent: Extent;
  readonly file: string;
}

/** The page whose search, menu, table of contents and theme picker are captured: the first page of the navigation. */
export const INTERACTION_PATH = "/introduction/";

/** A query every build of the docs has results for, and one no page of them contains. */
export const SEARCH_WITH_RESULTS = "workflow";
export const SEARCH_WITHOUT_RESULTS = "qzxjvkw";

/** The stable state ID of a selected workflow example. */
export const exampleStateId = (exampleId: string): string => `workflow-example-${exampleId}`;

/** The stable state ID of an interaction with a selected workflow example. */
export const interactionStateId = (exampleId: string, interaction: ShowcaseInteraction): string => `${exampleStateId(exampleId)}-${interaction}`;

/** The colours an interaction leaves the site in: only switching to light changes them. */
export const interactionTheme = (interaction: ShowcaseInteraction): Theme => (interaction === "theme-light" ? "light" : "dark");

/** The stable ID of a state, independent of the route it is captured on and of the viewport. */
export const stateId = (state: State): string =>
  State.$match(state, {
    Page: () => "page",
    SearchOpen: () => "search-open",
    SearchResults: () => "search-results",
    SearchNoResults: () => "search-no-results",
    MobileNavigation: () => "mobile-navigation",
    MobileTableOfContents: () => "mobile-table-of-contents",
    Theme: ({ theme }) => `theme-${theme}`,
    WorkflowExample: ({ id }) => exampleStateId(id),
    WorkflowInteraction: ({ example, interaction }) => interactionStateId(example.id, interaction),
  });

const themeOf = (state: State): Theme =>
  State.$match(state, {
    Page: (): Theme => "dark",
    SearchOpen: (): Theme => "dark",
    SearchResults: (): Theme => "dark",
    SearchNoResults: (): Theme => "dark",
    MobileNavigation: (): Theme => "dark",
    MobileTableOfContents: (): Theme => "dark",
    Theme: ({ theme }): Theme => theme,
    WorkflowExample: (): Theme => "dark",
    WorkflowInteraction: ({ interaction }) => interactionTheme(interaction),
  });

/** The expanded diagram fills the window from the browser's top layer, so it is captured as the window, not the showcase. */
const extentOf = (state: State): Extent =>
  State.$match(state, {
    Page: (): Extent => "fullPage",
    SearchOpen: (): Extent => "viewport",
    SearchResults: (): Extent => "viewport",
    SearchNoResults: (): Extent => "viewport",
    MobileNavigation: (): Extent => "viewport",
    MobileTableOfContents: (): Extent => "viewport",
    Theme: (): Extent => "viewport",
    WorkflowExample: (): Extent => "element",
    WorkflowInteraction: ({ interaction }): Extent => (interaction === "expanded" ? "viewport" : "element"),
  });

interface Placement {
  readonly route: Route;
  readonly state: State;
  readonly viewport: Viewport;
}

const shotOf = (placement: Placement): Shot => {
  const name = stateId(placement.state);
  const file = `${placement.route.name}--${name}--${placement.viewport.name}.png`;
  return { ...placement, stateName: name, theme: themeOf(placement.state), extent: extentOf(placement.state), file };
};

/** The states captured on `INTERACTION_PATH` at a viewport; the mobile menu and table of contents exist only on a phone. */
const interactionStates = (viewport: Viewport): ReadonlyArray<State> => [
  State.SearchOpen(),
  State.SearchResults({ query: SEARCH_WITH_RESULTS }),
  State.SearchNoResults({ query: SEARCH_WITHOUT_RESULTS }),
  ...(viewport.mobile ? [State.MobileNavigation(), State.MobileTableOfContents()] : []),
  State.Theme({ theme: "light" }),
];

const exampleOf = (example: ExampleWorkflow): Example => {
  const maybeFirstStep = Arr.head(example.workflow.steps);
  const firstStep = Option.match(maybeFirstStep, { onNone: () => "", onSome: (step) => step.title });
  return { id: example.id, summary: example.summary, firstStep };
};

export interface SiteContent {
  readonly routes: ReadonlyArray<Route>;
  readonly examples: ReadonlyArray<ExampleWorkflow>;
}

export interface CapturePlan {
  readonly shots: ReadonlyArray<Shot>;
  /** Why a state could not be planned, such as the page it is captured on being missing from the build. */
  readonly failures: ReadonlyArray<string>;
}

/**
 * Every screenshot of the built site: each route as it loads at each viewport, then the search dialog, theme picker,
 * mobile menu and mobile table of contents on `INTERACTION_PATH`, each example of the home page's workflow showcase, and
 * each `SHOWCASE_INTERACTIONS` entry on the `SHOWCASE_EXAMPLE_ID` example. New routes and examples are covered as they
 * are built, since both come from the build and its data.
 */
export const capturePlan = (site: SiteContent): CapturePlan => {
  const maybeInteraction = Arr.findFirst(site.routes, (route) => route.path === INTERACTION_PATH);
  const maybeHome = Arr.findFirst(site.routes, (route) => route.path === HOME_PATH);
  const maybeShowcaseExample = Arr.findFirst(site.examples, (example) => example.id === SHOWCASE_EXAMPLE_ID);
  const showcaseStates = Option.toArray(maybeShowcaseExample).flatMap((example) =>
    SHOWCASE_INTERACTIONS.map((interaction) => State.WorkflowInteraction({ example: exampleOf(example), interaction })),
  );
  const placements = VIEWPORTS.flatMap((viewport): ReadonlyArray<Placement> => {
    const pages = site.routes.map((route) => ({ route, state: State.Page(), viewport }));
    const interactions = Option.toArray(maybeInteraction).flatMap((route) => interactionStates(viewport).map((state) => ({ route, state, viewport })));
    const examples = Option.toArray(maybeHome).flatMap((route) =>
      site.examples.map((example) => ({ route, state: State.WorkflowExample(exampleOf(example)), viewport })),
    );
    const showcase = Option.toArray(maybeHome).flatMap((route) => showcaseStates.map((state) => ({ route, state, viewport })));
    return [...pages, ...interactions, ...examples, ...showcase];
  });
  const stepless = site.examples.filter((example) => example.workflow.steps.length === 0);
  return {
    shots: placements.map(shotOf),
    failures: [
      ...(Option.isNone(maybeInteraction) ? [`Missing page: the search, menu and theme states need ${INTERACTION_PATH}, which the build lacks`] : []),
      ...(Option.isNone(maybeHome) ? [`Missing page: the workflow examples need ${HOME_PATH}, which the build lacks`] : []),
      ...(Option.isNone(maybeShowcaseExample)
        ? [`Missing workflow example: the showcase interactions need ${SHOWCASE_EXAMPLE_ID}, which the example data lacks`]
        : []),
      ...stepless.map((example) => `The workflow example ${example.id} has no step to show`),
    ],
  };
};
