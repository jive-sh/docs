import { describe, expect, test } from "bun:test";
import { Option, Schema } from "effect";
import { Manifest, ManifestJson, RecordedEntry, SCHEMA_VERSION, type UnavailableEntry } from "./manifest";

const COMMIT = "1562d4428ca9d806dad1fa76e227d1c036a2046d";
const EARLIER = "79ed7884e2812efe8b062f3a37529c2888f484e3";

const CAPTURED: RecordedEntry = {
  screenId: "introduction",
  stateId: "search-results",
  targetId: "web-phone-dark",
  platform: "web",
  viewport: "phone",
  theme: "dark",
  status: "captured",
  file: "introduction--search-results--phone.png",
  sha256: "0".repeat(64),
  captureVersion: "0.1.2",
  captureCommit: COMMIT,
  captureRunId: "53132237828",
  captureAttempt: 2,
  captureArtifactId: Option.none(),
  captureArchiveDigest: Option.none(),
  inputFingerprint: "1".repeat(64),
  verifiedThroughMainSha: COMMIT,
  actualRoute: "/introduction/",
  actualViewport: { width: 390, height: 844, scale: 2 },
  extent: "viewport",
  width: 780,
  height: 1688,
};

const REUSED: RecordedEntry = {
  ...CAPTURED,
  stateId: "page",
  status: "reused",
  file: "introduction--page--phone.png",
  captureVersion: "0.1.1",
  captureCommit: EARLIER,
  captureRunId: "53083003678",
  captureAttempt: 1,
  captureArtifactId: Option.some("18397953971"),
  captureArchiveDigest: Option.some(`sha256:${"2".repeat(64)}`),
  extent: "fullPage",
  height: 30742,
};

const UNAVAILABLE: UnavailableEntry = {
  screenId: "home",
  stateId: "workflow-example-dependency-rollout-theme-light",
  targetId: "web-phone-light",
  platform: "web",
  viewport: "phone",
  theme: "light",
  status: "unavailable",
  reason: "The page shows no theme select (starlight-theme-select select) and no menu to find one in",
};

const MANIFEST: Manifest = {
  schemaVersion: SCHEMA_VERSION,
  repository: "jive-sh/docs",
  package: { name: "@jive-sh/docs", version: "0.1.2" },
  commit: COMMIT,
  run: { id: "53132237828", url: "https://github.com/jive-sh/docs/actions/runs/53132237828", attempt: 2 },
  viewports: [{ name: "phone", width: 390, height: 844, scale: 2 }],
  captures: [CAPTURED, REUSED, UNAVAILABLE],
  removed: [{ screenId: "guides", stateId: "page", targetId: "web-phone-dark" }],
};

/**
 * The fields the shared reader accepts, from the Project 7 draft of the schema it decodes with onExcessProperty "error"
 * (jive-abstract-app-expo#15, `ScreenshotManifest`); a field Docs writes outside these fails the whole snapshot there.
 */
const SHARED_MANIFEST_FIELDS = ["schemaVersion", "repository", "package", "commit", "run", "viewports", "captures", "removed"];
const SHARED_RUN_FIELDS = ["id", "url", "attempt"];
const SHARED_ENTRY_FIELDS = [
  ...["screenId", "stateId", "targetId", "platform", "deviceId", "viewport", "theme", "evidenceKind", "status", "reason", "file", "sha256"],
  ...["captureVersion", "captureCommit", "captureRunId", "captureAttempt", "captureArtifactId", "captureArchiveDigest", "inputFingerprint"],
  ...["verifiedThroughMainSha", "actualRoute", "actualViewport", "captureKind", "recordingFile", "recordingSha256", "extent", "width", "height"],
];

const encode = (manifest: Manifest): string => Schema.encodeSync(ManifestJson)(manifest);
const encodeObject = (manifest: Manifest) => Schema.encodeSync(Manifest)(manifest);
const decode = (text: string): Manifest => Schema.decodeUnknownSync(ManifestJson)(text, { onExcessProperty: "error" });
const withCapture = (entry: object): string => JSON.stringify({ ...encodeObject(MANIFEST), captures: [entry] });

describe("ManifestJson", () => {
  test("reads back the manifest it writes, with captured, reused and unavailable entries and a confirmed removal", () => {
    expect(decode(encode(MANIFEST))).toEqual(MANIFEST);
  });

  test("writes only fields the shared reader accepts, and leaves out an artifact a first capture does not know yet", () => {
    const json = encodeObject(MANIFEST);
    expect(Object.keys(json).every((field) => SHARED_MANIFEST_FIELDS.includes(field))).toBe(true);
    expect(Object.keys(json.run)).toEqual(SHARED_RUN_FIELDS);
    for (const entry of json.captures) expect(Object.keys(entry).every((field) => SHARED_ENTRY_FIELDS.includes(field))).toBe(true);
    expect(json.captures.map((entry) => Object.keys(entry).includes("captureArtifactId"))).toEqual([false, true, false]);
    expect(json.captures.map((entry) => (entry.status === "reused" ? Option.fromUndefinedOr(entry.captureArtifactId) : Option.none()))).toEqual([
      Option.none(),
      Option.some("18397953971"),
      Option.none(),
    ]);
    expect(json.schemaVersion).toBe(1);
  });

  test("refuses a commit that is not a full SHA", () => {
    expect(() => decode(JSON.stringify({ ...encodeObject(MANIFEST), commit: "1562d44" }))).toThrow();
  });

  test("refuses a run without the attempt that produced it", () => {
    const json = encodeObject(MANIFEST);
    expect(() => decode(JSON.stringify({ ...json, run: { id: json.run.id, url: json.run.url } }))).toThrow();
    expect(() => decode(JSON.stringify({ ...json, run: { ...json.run, attempt: 0 } }))).toThrow();
  });

  test("refuses an unavailable entry without a reason", () => {
    expect(() => decode(withCapture({ ...UNAVAILABLE, reason: "" }))).toThrow();
  });

  test("refuses a picture outside the snapshot", () => {
    const captured = Schema.encodeSync(RecordedEntry)(CAPTURED);
    expect(() => decode(withCapture({ ...captured, file: "../introduction--page--phone.png" }))).toThrow();
    expect(() => decode(withCapture({ ...captured, file: "/introduction--page--phone.png" }))).toThrow();
  });

  test("refuses a field the shared format does not define", () => {
    expect(() => decode(JSON.stringify({ ...encodeObject(MANIFEST), failures: [] }))).toThrow();
  });
});
