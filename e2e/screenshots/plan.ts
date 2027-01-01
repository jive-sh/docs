import { Array as Arr, Data, Option } from "effect";
import type { ExampleWorkflow } from "../../src/data/exampleWorkflows";
import { HOME_PATH, type Route } from "./site";

/** A browser window size the site is captured at, and how many device pixels each CSS pixel takes. */
export interface Viewport {
  readonly name: string;
  readonly width: number;
  readonly height: number;
  readonly scale: number;
  /** A phone: a touch screen with its meta viewport applied, where Starlight shows its mobile menu and table of contents. */
  readonly mobile: boolean;
}

/** A phone's width, as the app's screen capture for Figma uses, and a laptop's, above every Starlight breakpoint. */
export const VIEWPORTS: readonly [Viewport, Viewport] = [
  { name: "phone", width: 390, height: 844, scale: 2, mobile: true },
  { name: "desktop", width: 1440, height: 900, scale: 1, mobile: false },
];

/** What a capture shows of a page, beyond the page as it loads. */
export type State = Data.TaggedEnum<{
  Page: {};
  SearchResults: { readonly query: string };
  SearchNoResults: { readonly query: string };
  MobileNavigation: {};
  MobileTableOfContents: {};
  Theme: { readonly theme: "light" };
  WorkflowExample: { readonly id: string; readonly summary: string; readonly firstStep: string };
}>;
export const State = Data.taggedEnum<State>();

/** How much of the window a capture holds: the whole page, the window as it is, or one element of the page. */
export type Extent = "fullPage" | "viewport" | "element";

/** One screenshot to take: a route in a state, at a viewport, filed under `file`. */
export interface Shot {
  readonly route: Route;
  readonly state: State;
  readonly stateName: string;
  readonly viewport: Viewport;
  readonly extent: Extent;
  readonly file: string;
}

/** The page whose search, menu, table of contents and theme picker are captured: the first page of the navigation. */
export const INTERACTION_PATH = "/introduction/";

/** A query every build of the docs has results for, and one no page of them contains. */
export const SEARCH_WITH_RESULTS = "workflow";
export const SEARCH_WITHOUT_RESULTS = "qzxjvkw";

const stateName = (state: State): string =>
  State.$match(state, {
    Page: () => "page",
    SearchResults: () => "search-results",
    SearchNoResults: () => "search-no-results",
    MobileNavigation: () => "mobile-navigation",
    MobileTableOfContents: () => "mobile-table-of-contents",
    Theme: ({ theme }) => `theme-${theme}`,
    WorkflowExample: ({ id }) => `workflow-example-${id}`,
  });

const extentOf = (state: State): Extent =>
  State.$match(state, {
    Page: (): Extent => "fullPage",
    SearchResults: (): Extent => "viewport",
    SearchNoResults: (): Extent => "viewport",
    MobileNavigation: (): Extent => "viewport",
    MobileTableOfContents: (): Extent => "viewport",
    Theme: (): Extent => "viewport",
    WorkflowExample: (): Extent => "element",
  });

interface Placement {
  readonly route: Route;
  readonly state: State;
  readonly viewport: Viewport;
}

const shotOf = (placement: Placement): Shot => {
  const name = stateName(placement.state);
  const file = `${placement.route.name}--${name}--${placement.viewport.name}.png`;
  return { ...placement, stateName: name, extent: extentOf(placement.state), file };
};

/** The states captured on `INTERACTION_PATH` at a viewport; the mobile menu and table of contents exist only on a phone. */
const interactionStates = (viewport: Viewport): ReadonlyArray<State> => [
  State.SearchResults({ query: SEARCH_WITH_RESULTS }),
  State.SearchNoResults({ query: SEARCH_WITHOUT_RESULTS }),
  ...(viewport.mobile ? [State.MobileNavigation(), State.MobileTableOfContents()] : []),
  State.Theme({ theme: "light" }),
];

const exampleState = (example: ExampleWorkflow): State => {
  const maybeFirstStep = Arr.head(example.workflow.steps);
  const firstStep = Option.match(maybeFirstStep, { onNone: () => "", onSome: (step) => step.title });
  return State.WorkflowExample({ id: example.id, summary: example.summary, firstStep });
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
 * mobile menu and mobile table of contents on `INTERACTION_PATH`, and each example of the home page's workflow showcase.
 * New routes and examples are covered as they are built, since both come from the build and its data.
 */
export const capturePlan = (site: SiteContent): CapturePlan => {
  const maybeInteraction = Arr.findFirst(site.routes, (route) => route.path === INTERACTION_PATH);
  const maybeHome = Arr.findFirst(site.routes, (route) => route.path === HOME_PATH);
  const placements = VIEWPORTS.flatMap((viewport): ReadonlyArray<Placement> => {
    const pages = site.routes.map((route) => ({ route, state: State.Page(), viewport }));
    const interactions = Option.toArray(maybeInteraction).flatMap((route) => interactionStates(viewport).map((state) => ({ route, state, viewport })));
    const examples = Option.toArray(maybeHome).flatMap((route) => site.examples.map((example) => ({ route, state: exampleState(example), viewport })));
    return [...pages, ...interactions, ...examples];
  });
  const stepless = site.examples.filter((example) => example.workflow.steps.length === 0);
  return {
    shots: placements.map(shotOf),
    failures: [
      ...(Option.isNone(maybeInteraction) ? [`Missing page: the search, menu and theme states need ${INTERACTION_PATH}, which the build lacks`] : []),
      ...(Option.isNone(maybeHome) ? [`Missing page: the workflow examples need ${HOME_PATH}, which the build lacks`] : []),
      ...stepless.map((example) => `The workflow example ${example.id} has no step to show`),
    ],
  };
};
