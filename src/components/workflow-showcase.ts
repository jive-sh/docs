import { ACTIVITY_DEFAULTS, ACTIVITY_VIEW_DEFAULTS, mountActivity, type ActivityData, type Theme } from "@jive-sh/workflow-platform/dashboard/activity.ts";
import { Array as Arr, Option } from "effect";
import { EXAMPLE_WORKFLOWS, sampleRuntime } from "../data/exampleWorkflows";

/** Starlight's theme picker writes the theme it applies to the root element. */
const currentTheme = (): Theme => (document.documentElement.matches('[data-theme="light"]') ? "light" : "dark");

const mountShowcase = (root: HTMLElement): void => {
  const maybeStage = Option.fromNullishOr(root.querySelector<HTMLElement>("[data-wf-stage]"));
  const maybeSummary = Option.fromNullishOr(root.querySelector<HTMLElement>("[data-wf-summary]"));
  if (Option.isNone(maybeStage) || Option.isNone(maybeSummary)) return;

  const summary = maybeSummary.value;
  const tabs = Array.from(root.querySelectorAll<HTMLButtonElement>("[data-wf-id]"));
  // One reading time for the page, so a theme change or a return to an example redraws the same readings.
  const asOf = Date.now();
  let active = EXAMPLE_WORKFLOWS[0];

  const shown = (): Pick<ActivityData, "workflow" | "maybeRuntime" | "theme"> => ({
    workflow: active.workflow,
    maybeRuntime: Option.some(sampleRuntime(active.sample, asOf)),
    theme: currentTheme(),
  });
  const view = mountActivity({ ...ACTIVITY_VIEW_DEFAULTS, element: maybeStage.value, ...shown() });
  const update = (): void => view.update({ ...ACTIVITY_DEFAULTS, ...shown() });

  for (const tab of tabs) {
    const maybeId = Option.fromNullishOr(tab.getAttribute("data-wf-id"));
    const maybeExample = Arr.findFirst(EXAMPLE_WORKFLOWS, (example) => Option.contains(maybeId, example.id));
    if (Option.isNone(maybeExample)) continue;

    const example = maybeExample.value;
    tab.addEventListener("click", () => {
      active = example;
      summary.textContent = example.summary;
      for (const other of tabs) {
        const isSelected = other === tab;
        other.classList.toggle("is-active", isSelected);
        other.setAttribute("aria-selected", isSelected ? "true" : "false");
      }
      update();
    });
  }

  // The diagram draws its own colours, so it follows each theme change without a reload or a change of example.
  new MutationObserver(update).observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
};

for (const root of Array.from(document.querySelectorAll<HTMLElement>("[data-jive-workflow-showcase]"))) {
  mountShowcase(root);
}
