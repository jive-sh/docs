import { describe, expect, test } from "bun:test";
import { EXAMPLE_WORKFLOWS } from "../../src/data/exampleWorkflows";
import { ROUTES } from "./fixtures";
import { INTERACTION_PATH, SHOWCASE_EXAMPLE_ID, SHOWCASE_INTERACTIONS, VIEWPORTS, capturePlan } from "./plan";

/** The screenshots jive-sh/docs#27 adds to the 52 of jive-sh/docs#25, at each viewport. */
const ADDED_STEMS = [
  "introduction--search-open",
  "home--workflow-example-dependency-rollout-key",
  "home--workflow-example-dependency-rollout-definition",
  "home--workflow-example-dependency-rollout-expanded",
  "home--workflow-example-dependency-rollout-route-traced",
  "home--workflow-example-dependency-rollout-pan-zoom",
  "home--workflow-example-dependency-rollout-theme-light",
];

describe("capturePlan", () => {
  const plan = capturePlan({ routes: ROUTES, examples: EXAMPLE_WORKFLOWS });
  const statesAt = (path: string, viewport: string): ReadonlyArray<string> => {
    const shots = plan.shots.filter((shot) => shot.route.path === path && shot.viewport.name === viewport);
    return shots.map((shot) => shot.stateName);
  };

  test("captures every built page as it loads at every viewport", () => {
    for (const viewport of VIEWPORTS) {
      const pages = plan.shots.filter((shot) => shot.viewport === viewport && shot.state._tag === "Page");
      expect(pages.map((shot) => shot.route.path)).toEqual(ROUTES.map((route) => route.path));
      expect(pages.every((shot) => shot.extent === "fullPage")).toBe(true);
    }
  });

  test("captures search before and after typing, theme, menu and table of contents on a phone, and search and theme on a desktop", () => {
    const search = ["search-open", "search-results", "search-no-results"];
    expect(statesAt(INTERACTION_PATH, "phone")).toEqual(["page", ...search, "mobile-navigation", "mobile-table-of-contents", "theme-light"]);
    expect(statesAt(INTERACTION_PATH, "desktop")).toEqual(["page", ...search, "theme-light"]);
    const opened = plan.shots.filter((shot) => shot.state._tag === "SearchOpen");
    expect(opened.map((shot) => shot.extent)).toEqual(["viewport", "viewport"]);
  });

  test("captures each workflow example of the home page, then each interaction on Dependency Rollouts, at every viewport", () => {
    const examples = EXAMPLE_WORKFLOWS.map((example) => `workflow-example-${example.id}`);
    const interactions = SHOWCASE_INTERACTIONS.map((interaction) => `workflow-example-${SHOWCASE_EXAMPLE_ID}-${interaction}`);
    expect(examples).toHaveLength(4);
    expect(interactions).toEqual([
      "workflow-example-dependency-rollout-key",
      "workflow-example-dependency-rollout-definition",
      "workflow-example-dependency-rollout-expanded",
      "workflow-example-dependency-rollout-route-traced",
      "workflow-example-dependency-rollout-pan-zoom",
      "workflow-example-dependency-rollout-theme-light",
    ]);
    for (const viewport of VIEWPORTS) expect(statesAt("/", viewport.name)).toEqual(["page", ...examples, ...interactions]);
    const shown = plan.shots.filter((shot) => shot.state._tag === "WorkflowExample");
    expect(shown.every((shot) => shot.extent === "element")).toBe(true);
  });

  test("captures the expanded diagram as the window and every other interaction as the showcase", () => {
    const interacted = plan.shots.filter((shot) => shot.state._tag === "WorkflowInteraction");
    const windows = interacted.filter((shot) => shot.extent === "viewport").map((shot) => shot.file);
    expect(windows).toEqual([
      "home--workflow-example-dependency-rollout-expanded--phone.png",
      "home--workflow-example-dependency-rollout-expanded--desktop.png",
    ]);
    expect(interacted.filter((shot) => shot.extent === "element")).toHaveLength(10);
  });

  test("shows only the two theme switches in light, apart from the dark Dependency Rollouts example", () => {
    const light = plan.shots.filter((shot) => shot.theme === "light").map((shot) => shot.file);
    expect(light).toEqual([
      "introduction--theme-light--phone.png",
      "home--workflow-example-dependency-rollout-theme-light--phone.png",
      "introduction--theme-light--desktop.png",
      "home--workflow-example-dependency-rollout-theme-light--desktop.png",
    ]);
    const dark = plan.shots.filter((shot) => shot.stateName === "workflow-example-dependency-rollout");
    expect(dark.map((shot) => shot.theme)).toEqual(["dark", "dark"]);
  });

  test("takes 66 screenshots of the 18 pages, each to a file of its own, keeping the 52 files of jive-sh/docs#25", () => {
    const files = plan.shots.map((shot) => shot.file);
    const added = VIEWPORTS.flatMap((viewport) => ADDED_STEMS.map((stem) => `${stem}--${viewport.name}.png`));
    expect(files).toHaveLength(66);
    expect(new Set(files).size).toBe(files.length);
    expect(files.filter((file) => !added.includes(file))).toHaveLength(52);
    expect(files).toContain("introduction--search-results--phone.png");
    expect(files).toContain("home--workflow-example-dependency-rollout--desktop.png");
    expect(files).toContain("404--page--desktop.png");
    expect(plan.failures).toEqual([]);
  });

  test("reports the pages its states need when the build lacks them", () => {
    const lacking = capturePlan({ routes: ROUTES.filter((route) => route.path === "/cli/"), examples: EXAMPLE_WORKFLOWS });
    expect(lacking.shots.map((shot) => shot.file)).toEqual(["cli--page--phone.png", "cli--page--desktop.png"]);
    expect(lacking.failures).toEqual([
      "Missing page: the search, menu and theme states need /introduction/, which the build lacks",
      "Missing page: the workflow examples need /, which the build lacks",
    ]);
  });

  test("reports a missing Dependency Rollouts example instead of interacting with another diagram", () => {
    const examples = EXAMPLE_WORKFLOWS.filter((example) => example.id !== SHOWCASE_EXAMPLE_ID);
    const missing = capturePlan({ routes: ROUTES, examples });
    expect(missing.failures).toEqual(["Missing workflow example: the showcase interactions need dependency-rollout, which the example data lacks"]);
    expect(missing.shots.some((shot) => shot.state._tag === "WorkflowInteraction")).toBe(false);
  });
});
