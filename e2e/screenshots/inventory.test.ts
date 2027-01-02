import { describe, expect, test } from "bun:test";
import { Result } from "effect";
import { EXAMPLE_WORKFLOWS } from "../../src/data/exampleWorkflows";
import { ROUTES } from "./fixtures";
import { CATALOG, SCREENS, screenshotInventory, type Inventory, type Slot } from "./inventory";
import { evidenceKeyId } from "./manifest";
import { capturePlan } from "./plan";

const plan = capturePlan({ routes: ROUTES, examples: EXAMPLE_WORKFLOWS });
const inventory = screenshotInventory(plan);
const label = (slot: Slot): string => `${slot.key.screenId}/${slot.key.stateId}/${slot.key.targetId}`;
const keys = (result: Inventory) => result.slots.map(label);
const unplanned = (result: Inventory) => result.slots.filter((slot) => Result.isFailure(slot.shot)).map(label);

describe("screenshotInventory", () => {
  test("gives each of the 66 planned shots one stable screen, state and target", () => {
    expect(inventory.failures).toEqual([]);
    expect(inventory.slots).toHaveLength(66);
    expect(new Set(inventory.slots.map(({ key }) => evidenceKeyId(key))).size).toBe(66);
    expect(unplanned(inventory)).toEqual([]);
    expect(keys(inventory)).toContain("introduction/search-open/web-phone-dark");
    expect(keys(inventory)).toContain("home/workflow-example-dependency-rollout-pan-zoom/web-desktop-dark");
    expect(keys(inventory)).toContain("404/page/web-desktop-dark");
  });

  test("keeps the two manual light captures of Dependency Rollouts apart from its dark examples", () => {
    const light = inventory.slots.filter((slot) => slot.theme === "light").map(label);
    expect(light).toEqual([
      "home/workflow-example-dependency-rollout-theme-light/web-phone-light",
      "introduction/theme-light/web-phone-light",
      "home/workflow-example-dependency-rollout-theme-light/web-desktop-light",
      "introduction/theme-light/web-desktop-light",
    ]);
    expect(keys(inventory)).toContain("home/workflow-example-dependency-rollout/web-phone-dark");
    expect(keys(inventory)).toContain("home/workflow-example-dependency-rollout/web-desktop-dark");
  });

  test("keeps every ID when a page moves and every route, viewport and file name changes", () => {
    const screens = { ...SCREENS, cli: "/command-line/" };
    const shots = plan.shots.map((shot) => ({
      ...shot,
      route: { path: shot.route.path === "/cli/" ? "/command-line/" : shot.route.path, name: `renamed-${shot.route.name}` },
      viewport: { ...shot.viewport, name: `renamed-${shot.viewport.name}` },
      file: `renamed-${shot.file}`,
    }));
    const moved = screenshotInventory({ ...plan, shots }, { ...CATALOG, screens });
    expect(moved.failures).toEqual([]);
    expect(keys(moved)).toEqual(keys(inventory));
  });

  test("keeps a slot for a page and an example the build lost, and reports a new page without guessing its ID", () => {
    const routes = [...ROUTES.filter((route) => route.path !== "/cli/"), { path: "/new/", name: "new" }];
    const examples = EXAMPLE_WORKFLOWS.filter((example) => example.id !== "pr-reviewer");
    const changed = screenshotInventory(capturePlan({ routes, examples }));
    expect(keys(changed)).toEqual(keys(inventory));
    expect(unplanned(changed)).toEqual([
      "home/workflow-example-pr-reviewer/web-phone-dark",
      "cli/page/web-phone-dark",
      "home/workflow-example-pr-reviewer/web-desktop-dark",
      "cli/page/web-desktop-dark",
    ]);
    expect(changed.failures).toContain("Missing capture: the build or its data offers no shot of cli/page/web-phone-dark at /cli/");
    expect(changed.failures).toContain("Unregistered capture: /new/ (page) at phone has no stable ID in inventory.ts");
  });

  test("lets no duplicate shot claim a slot", () => {
    const repeated = plan.shots.filter((shot) => shot.route.path === "/cli/");
    const duplicated = screenshotInventory({ ...plan, shots: [...plan.shots, ...repeated] });
    expect(unplanned(duplicated)).toEqual(["cli/page/web-phone-dark", "cli/page/web-desktop-dark"]);
    expect(duplicated.failures).toContain("Duplicate capture: 2 planned shots claim cli/page/web-desktop-dark");
  });

  test("lets no shot claim the slots of two screens that share a path", () => {
    const ambiguous = screenshotInventory(plan, { ...CATALOG, screens: { ...SCREENS, cli: "/reference/" } });
    expect(unplanned(ambiguous)).toEqual([
      "cli/page/web-phone-dark",
      "reference/page/web-phone-dark",
      "cli/page/web-desktop-dark",
      "reference/page/web-desktop-dark",
    ]);
    expect(ambiguous.failures).toContain("Ambiguous screen: /reference/ is the path of more than one screen ID");
    expect(ambiguous.failures).toContain("Unregistered capture: /cli/ (page) at desktop has no stable ID in inventory.ts");
  });

  test("accepts a confirmed removal of a capture no longer expected, and refuses one still expected", () => {
    const gone = { screenId: "guides", stateId: "page", targetId: "web-phone-dark" };
    expect(screenshotInventory(plan, { ...CATALOG, removed: [gone] }).failures).toEqual([]);
    const kept = { screenId: "cli", stateId: "page", targetId: "web-phone-dark" };
    expect(screenshotInventory(plan, { ...CATALOG, removed: [kept] }).failures).toEqual(["Removed capture cli/page/web-phone-dark is still expected"]);
  });
});
