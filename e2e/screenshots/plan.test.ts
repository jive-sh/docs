import { describe, expect, test } from "bun:test";
import { EXAMPLE_WORKFLOWS } from "../../src/data/exampleWorkflows";
import { INTERACTION_PATH, VIEWPORTS, capturePlan } from "./plan";
import { builtRoutes, type Route } from "./site";

const ROUTES: ReadonlyArray<Route> = builtRoutes([
  "404.html",
  "cli/index.html",
  "index.html",
  "introduction/index.html",
  "organizations/index.html",
  "packages/abstracts/index.html",
  "packages/cicd/index.html",
  "packages/index-api/index.html",
  "packages/names/index.html",
  "reference/index.html",
  "resources/connect/index.html",
  "resources/credentials/index.html",
  "resources/providers/index.html",
  "resources/provision/index.html",
  "resources/webhooks/index.html",
  "server/functions/index.html",
  "server/sessions/index.html",
  "workflows/index.html",
]);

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

  test("captures search, theme, menu and table of contents on a phone, and search and theme on a desktop", () => {
    const phone = ["page", "search-results", "search-no-results", "mobile-navigation", "mobile-table-of-contents", "theme-light"];
    expect(statesAt(INTERACTION_PATH, "phone")).toEqual(phone);
    expect(statesAt(INTERACTION_PATH, "desktop")).toEqual(["page", "search-results", "search-no-results", "theme-light"]);
  });

  test("captures each workflow example of the home page at every viewport", () => {
    const examples = EXAMPLE_WORKFLOWS.map((example) => `workflow-example-${example.id}`);
    expect(examples).toHaveLength(4);
    for (const viewport of VIEWPORTS) expect(statesAt("/", viewport.name)).toEqual(["page", ...examples]);
    const shown = plan.shots.filter((shot) => shot.state._tag === "WorkflowExample");
    expect(shown.every((shot) => shot.extent === "element")).toBe(true);
  });

  test("takes 52 screenshots of the 18 pages, each to a file of its own", () => {
    const files = plan.shots.map((shot) => shot.file);
    expect(files).toHaveLength(52);
    expect(new Set(files).size).toBe(files.length);
    expect(files).toContain("introduction--search-results--phone.png");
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
});
