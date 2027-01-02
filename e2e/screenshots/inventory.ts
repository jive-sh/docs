import { Array as Arr, Option, Result } from "effect";
import { evidenceKeyId, type EvidenceKey } from "./manifest";
import {
  INTERACTION_PATH,
  SHOWCASE_EXAMPLE_ID,
  SHOWCASE_INTERACTIONS,
  VIEWPORTS,
  exampleStateId,
  interactionStateId,
  interactionTheme,
  type CapturePlan,
  type Shot,
  type Theme,
  type Viewport,
} from "./plan";
import { HOME_PATH } from "./site";

/**
 * Docs' stable screen IDs, each the name its route had when the ID was assigned (jive-sh/docs at 1562d44). Moving or
 * renaming a page changes only its path here, never its ID; a page that is gone on purpose moves to `REMOVED_CAPTURES`.
 */
export const SCREENS: Readonly<Record<string, string>> = {
  // A key that reads as a number comes first in an object's entries wherever it is written, so it is written first.
  "404": "/404.html",
  home: HOME_PATH,
  cli: "/cli/",
  introduction: INTERACTION_PATH,
  organizations: "/organizations/",
  "packages-abstracts": "/packages/abstracts/",
  "packages-cicd": "/packages/cicd/",
  "packages-index-api": "/packages/index-api/",
  "packages-names": "/packages/names/",
  reference: "/reference/",
  "resources-connect": "/resources/connect/",
  "resources-credentials": "/resources/credentials/",
  "resources-providers": "/resources/providers/",
  "resources-provision": "/resources/provision/",
  "resources-webhooks": "/resources/webhooks/",
  "server-functions": "/server/functions/",
  "server-sessions": "/server/sessions/",
  workflows: "/workflows/",
};

/** The showcase's examples, listed here rather than read from the example data, so an example the data loses stays expected. */
export const EXPECTED_EXAMPLES: ReadonlyArray<string> = ["pr-reviewer", "dependency-rollout", "support-triage", "invoice-reconciliation"];

/** Captures confirmed gone on purpose. Only an entry here retires a frame in Figma; a capture merely missing leaves a gap. */
export const REMOVED_CAPTURES: ReadonlyArray<EvidenceKey> = [];

/** A target is the platform, viewport and theme a capture is seen on: a light capture is never the same frame as a dark one. */
export const targetId = (viewport: Viewport, theme: Theme): string => `web-${viewport.id}-${theme}`;

interface ExpectedState {
  readonly stateId: string;
  readonly theme: Theme;
}

const dark = (stateId: string): ExpectedState => ({ stateId, theme: "dark" });

/** The states Docs expects of a screen at a viewport, whatever the build holds. */
const expectedStates = (screenId: string, viewport: Viewport): ReadonlyArray<ExpectedState> => {
  if (screenId === "home") {
    return [
      dark("page"),
      ...EXPECTED_EXAMPLES.map((id) => dark(exampleStateId(id))),
      ...SHOWCASE_INTERACTIONS.map((interaction) => ({
        stateId: interactionStateId(SHOWCASE_EXAMPLE_ID, interaction),
        theme: interactionTheme(interaction),
      })),
    ];
  }
  if (screenId === "introduction") {
    const mobileOnly = viewport.mobile ? [dark("mobile-navigation"), dark("mobile-table-of-contents")] : [];
    return [dark("page"), dark("search-open"), dark("search-results"), dark("search-no-results"), ...mobileOnly, { stateId: "theme-light", theme: "light" }];
  }
  return [dark("page")];
};

/** One expected capture: its identity, where it is seen, and the shot that takes it or why none can. */
export interface Slot {
  readonly key: EvidenceKey;
  readonly viewport: Viewport;
  readonly theme: Theme;
  readonly shot: Result.Result<Shot, string>;
}

export interface Inventory {
  /** Every expected capture, in a stable order, whether or not the build lets it be taken. */
  readonly slots: ReadonlyArray<Slot>;
  /** Every mismatch between the expected captures and the plan, one message each. */
  readonly failures: ReadonlyArray<string>;
}

const label = (key: EvidenceKey): string => `${key.screenId}/${key.stateId}/${key.targetId}`;

/** The shot a slot is taken with: its one planned shot, or why there is none. */
const slotShot = (input: {
  readonly key: EvidenceKey;
  readonly path: string;
  readonly ambiguous: boolean;
  readonly shots: ReadonlyArray<Shot>;
}): Result.Result<Shot, string> => {
  const { key, path, shots } = input;
  if (input.ambiguous) return Result.fail(`Ambiguous screen: ${path} is the path of more than one screen ID`);
  if (shots.length > 1) return Result.fail(`Duplicate capture: ${shots.length} planned shots claim ${label(key)}`);
  return Option.match(Arr.head(shots), {
    onNone: () => Result.fail(`Missing capture: the build or its data offers no shot of ${label(key)} at ${path}`),
    onSome: (shot) => Result.succeed(shot),
  });
};

/** The screens Docs expects and the captures it has confirmed removed. */
export interface Catalog {
  readonly screens: Readonly<Record<string, string>>;
  readonly removed: ReadonlyArray<EvidenceKey>;
}

export const CATALOG: Catalog = { screens: SCREENS, removed: REMOVED_CAPTURES };

/**
 * Matches the capture plan, which follows the build, against the captures Docs expects, which do not. Each expected
 * capture gets a slot even when its shot is missing, duplicated or ambiguous, so a gap is reported and never read as a
 * removal; a planned shot no expected capture claims is reported rather than given a guessed identity.
 */
export const screenshotInventory = (plan: CapturePlan, catalog: Catalog = CATALOG): Inventory => {
  const bindings = Object.entries(catalog.screens);
  const paths = bindings.map(([, path]) => path);
  const sharedPaths = new Set(paths.filter((path, index) => paths.indexOf(path) !== index));
  const shotKey = (shot: Shot): string => {
    const maybeBinding = Arr.findFirst(bindings, ([, path]) => path === shot.route.path);
    const screenId = Option.match(maybeBinding, { onNone: () => shot.route.path, onSome: ([id]) => id });
    return evidenceKeyId({ screenId, stateId: shot.stateName, targetId: targetId(shot.viewport, shot.theme) });
  };
  const shotsByKey = Arr.groupBy(plan.shots, shotKey);
  const slots = VIEWPORTS.flatMap((viewport) =>
    bindings.flatMap(([screenId, path]) =>
      expectedStates(screenId, viewport).map(({ stateId, theme }): Slot => {
        const key = { screenId, stateId, targetId: targetId(viewport, theme) };
        const shots = Option.getOrElse(Option.fromUndefinedOr(shotsByKey[evidenceKeyId(key)]), () => []);
        return { key, viewport, theme, shot: slotShot({ key, path, ambiguous: sharedPaths.has(path), shots }) };
      }),
    ),
  );
  const expectedIds = new Set(slots.map(({ key }) => evidenceKeyId(key)));
  const unclaimed = plan.shots.filter((shot) => !expectedIds.has(shotKey(shot)));
  const revived = catalog.removed.filter((key) => expectedIds.has(evidenceKeyId(key)));
  return {
    slots,
    failures: [
      ...slots.flatMap((slot) => (Result.isFailure(slot.shot) ? [slot.shot.failure] : [])),
      ...unclaimed.map((shot) => `Unregistered capture: ${shot.route.path} (${shot.stateName}) at ${shot.viewport.name} has no stable ID in inventory.ts`),
      ...revived.map((key) => `Removed capture ${label(key)} is still expected`),
    ],
  };
};
