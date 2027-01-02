import { describe, expect, test } from "bun:test";
import { Option } from "effect";
import { SCHEMA_VERSION, type Manifest, type RecordedEntry } from "./manifest";
import { reusableEntry, reusedEntry, snapshotProblems, type PreviousSnapshot, type SnapshotEvidence } from "./reuse";

const EARLIER = "79ed7884e2812efe8b062f3a37529c2888f484e3";
const PINNED_MAIN = "1562d4428ca9d806dad1fa76e227d1c036a2046d";
const FINGERPRINT = "a".repeat(64);
const KEY = { screenId: "cli", stateId: "page", targetId: "web-phone-dark" };

const ENTRY: RecordedEntry = {
  ...KEY,
  platform: "web",
  viewport: "phone",
  theme: "dark",
  status: "captured",
  file: "cli--page--phone.png",
  sha256: "b".repeat(64),
  captureVersion: "0.1.1",
  captureCommit: EARLIER,
  captureRunId: "53083003678",
  captureAttempt: 1,
  captureArtifactId: Option.none(),
  captureArchiveDigest: Option.none(),
  inputFingerprint: FINGERPRINT,
  verifiedThroughMainSha: EARLIER,
  actualRoute: "/cli/",
  actualViewport: { width: 390, height: 844, scale: 2 },
  extent: "fullPage",
  width: 780,
  height: 44166,
};

const EVIDENCE: SnapshotEvidence = {
  dir: "previous-screenshots",
  repository: "jive-sh/docs",
  runId: "53083003678",
  runAttempt: 1,
  artifactId: "18397953971",
  digest: `sha256:${"c".repeat(64)}`,
};

const MANIFEST: Manifest = {
  schemaVersion: SCHEMA_VERSION,
  repository: "jive-sh/docs",
  package: { name: "@jive-sh/docs", version: "0.1.1" },
  commit: EARLIER,
  run: { id: "53083003678", url: "https://github.com/jive-sh/docs/actions/runs/53083003678", attempt: 1 },
  viewports: [{ name: "phone", width: 390, height: 844, scale: 2 }],
  captures: [
    ENTRY,
    { ...KEY, stateId: "search-open", platform: "web", viewport: "phone", theme: "dark", status: "unavailable", reason: "The search field did not show" },
  ],
  removed: [],
};

const SNAPSHOT: PreviousSnapshot = { manifest: MANIFEST, evidence: EVIDENCE };

describe("snapshotProblems", () => {
  test("finds none in the snapshot its artifact listing names", () => {
    expect(snapshotProblems({ snapshot: SNAPSHOT, repository: "jive-sh/docs" })).toEqual([]);
  });

  test("refuses a manifest an earlier attempt of the same run left behind", () => {
    const rerun = { ...SNAPSHOT, evidence: { ...EVIDENCE, runAttempt: 2 } };
    expect(snapshotProblems({ snapshot: rerun, repository: "jive-sh/docs" })).toEqual([
      "The previous manifest was written by attempt 1, not attempt 2, which uploaded it",
    ]);
  });

  test("refuses a manifest of another run, and an artifact of another repository", () => {
    const otherRun = { ...SNAPSHOT, evidence: { ...EVIDENCE, runId: "53132237828" } };
    expect(snapshotProblems({ snapshot: otherRun, repository: "jive-sh/docs" })).toEqual([
      "The previous manifest was written by run 53083003678, not run 53132237828, which uploaded it",
    ]);
    const otherRepository = { ...SNAPSHOT, evidence: { ...EVIDENCE, repository: "someone/docs" } };
    expect(snapshotProblems({ snapshot: otherRepository, repository: "jive-sh/docs" })).toEqual([
      "The previous snapshot's artifact is from someone/docs, not jive-sh/docs",
      "The previous manifest names jive-sh/docs, not someone/docs",
    ]);
  });
});

describe("reusableEntry", () => {
  test("offers the previous picture of the same capture taken from the same inputs", () => {
    expect(reusableEntry({ snapshot: SNAPSHOT, key: KEY, inputFingerprint: FINGERPRINT, recapture: [] })).toEqual(Option.some(ENTRY));
  });

  test("offers nothing when the inputs changed, a recapture was requested, or the capture had no picture", () => {
    expect(reusableEntry({ snapshot: SNAPSHOT, key: KEY, inputFingerprint: "d".repeat(64), recapture: [] })).toEqual(Option.none());
    expect(reusableEntry({ snapshot: SNAPSHOT, key: KEY, inputFingerprint: FINGERPRINT, recapture: [KEY] })).toEqual(Option.none());
    const unavailable = { ...KEY, stateId: "search-open" };
    expect(reusableEntry({ snapshot: SNAPSHOT, key: unavailable, inputFingerprint: FINGERPRINT, recapture: [] })).toEqual(Option.none());
  });

  test("requests only the capture asked for, and still offers the others", () => {
    const other = { ...KEY, stateId: "search-open" };
    expect(reusableEntry({ snapshot: SNAPSHOT, key: KEY, inputFingerprint: FINGERPRINT, recapture: [other] })).toEqual(Option.some(ENTRY));
  });
});

describe("reusedEntry", () => {
  test("keeps the original capture's version, commit, run and attempt, and records the artifact it was first uploaded in", () => {
    const reused = reusedEntry({ previous: ENTRY, evidence: EVIDENCE, file: "command-line--page--phone.png", viewport: "phone", commit: PINNED_MAIN });
    expect(reused).toEqual({
      ...ENTRY,
      status: "reused",
      file: "command-line--page--phone.png",
      captureArtifactId: Option.some("18397953971"),
      captureArchiveDigest: Option.some(EVIDENCE.digest),
      verifiedThroughMainSha: PINNED_MAIN,
    });
  });

  test("keeps the first artifact of a picture reused again after that artifact expired", () => {
    const first = reusedEntry({ previous: ENTRY, evidence: EVIDENCE, file: ENTRY.file, viewport: "phone", commit: PINNED_MAIN });
    const later = { ...EVIDENCE, runId: "53200000000", artifactId: "18400000000", digest: `sha256:${"e".repeat(64)}` };
    const again = reusedEntry({ previous: first, evidence: later, file: ENTRY.file, viewport: "phone", commit: PINNED_MAIN });
    expect(again.captureArtifactId).toEqual(Option.some("18397953971"));
    expect(again.captureArchiveDigest).toEqual(Option.some(EVIDENCE.digest));
    expect(again.captureRunId).toBe("53083003678");
    expect(again.captureAttempt).toBe(1);
    expect(again.captureCommit).toBe(EARLIER);
  });
});
