import { describe, expect, test } from "bun:test";
import { Array as Arr, Result } from "effect";
import { EXAMPLE_WORKFLOWS } from "../../src/data/exampleWorkflows";
import { BUILT_PAGES, ROUTES } from "./fixtures";
import { inputFingerprint, sha256, type CaptureInputs } from "./fingerprint";
import { screenshotInventory } from "./inventory";
import { capturePlan } from "./plan";

const SITE_FILES: ReadonlyMap<string, string> = new Map([
  ...BUILT_PAGES.map((file) => [file, sha256(file)] as const),
  ["_astro/index.css", sha256("styles")] as const,
  ["pagefind/pagefind.js", sha256("index")] as const,
]);

const INPUTS: CaptureInputs = { siteFiles: SITE_FILES, captureCode: sha256("capture code"), browserVersion: "140.0.7339.16" };

const slots = screenshotInventory(capturePlan({ routes: ROUTES, examples: EXAMPLE_WORKFLOWS })).slots.flatMap((slot) =>
  Result.isSuccess(slot.shot) ? [{ key: slot.key, shot: slot.shot.success }] : [],
);

const fingerprints = (inputs: CaptureInputs): ReadonlyArray<string> => slots.map(({ key, shot }) => inputFingerprint({ key, shot, inputs }));

/** The captures whose fingerprint differs between `INPUTS` and `inputs`. */
const changedBy = (inputs: CaptureInputs): ReadonlyArray<string> => {
  const before = fingerprints(INPUTS);
  const after = fingerprints(inputs);
  const paired = Arr.zip(before, after);
  return Arr.zip(slots, paired).flatMap(([{ key }, [left, right]]) => (left === right ? [] : [`${key.screenId}/${key.stateId}/${key.targetId}`]));
};

const withFile = (path: string, content: string): CaptureInputs => ({
  ...INPUTS,
  siteFiles: new Map([...SITE_FILES, [path, sha256(content)] as const]),
});

describe("inputFingerprint", () => {
  test("is the same for the same inputs, and different for every capture", () => {
    expect(fingerprints(INPUTS)).toEqual(fingerprints({ ...INPUTS, siteFiles: new Map([...SITE_FILES].reverse()) }));
    expect(new Set(fingerprints(INPUTS)).size).toBe(slots.length);
    expect(fingerprints(INPUTS).every((fingerprint) => /^[0-9a-f]{64}$/.test(fingerprint))).toBe(true);
  });

  test("changes only the captures of a page whose HTML changed", () => {
    expect(changedBy(withFile("cli/index.html", "edited"))).toEqual(["cli/page/web-phone-dark", "cli/page/web-desktop-dark"]);
  });

  test("changes only the search captures when the search index changed", () => {
    const changed = changedBy(withFile("pagefind/pagefind.js", "reindexed"));
    expect(changed).toEqual([
      "introduction/search-open/web-phone-dark",
      "introduction/search-results/web-phone-dark",
      "introduction/search-no-results/web-phone-dark",
      "introduction/search-open/web-desktop-dark",
      "introduction/search-results/web-desktop-dark",
      "introduction/search-no-results/web-desktop-dark",
    ]);
  });

  test("changes every capture when a shared asset, the capture code or the browser changed", () => {
    expect(changedBy(withFile("_astro/index.css", "restyled"))).toHaveLength(slots.length);
    expect(changedBy(withFile("favicon.svg", "new icon"))).toHaveLength(slots.length);
    expect(changedBy({ ...INPUTS, captureCode: sha256("changed capture code") })).toHaveLength(slots.length);
    expect(changedBy({ ...INPUTS, browserVersion: "141.0.7390.0" })).toHaveLength(slots.length);
  });
});
