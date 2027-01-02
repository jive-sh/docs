import { Schema } from "effect";

/**
 * The shared screenshot manifest, version `SCHEMA_VERSION`, that every screenshot-producing package of Jive writes for the
 * scheduled Figma publisher: https://github.com/jive-sh/jive-abstract-app-expo/issues/15#issuecomment-8290846080. Docs
 * writes the subset of its fields below, each as the shared reader requires it, so the publisher reads the Docs snapshot
 * with the same schema as the app's. Nothing here writes to Figma.
 */

/** The file the manifest is written to, inside the screenshots folder, beside the pictures it lists. */
export const MANIFEST_FILE = "manifest.json";

export const SCHEMA_VERSION = 1;

/** A Git commit's full SHA. */
export const CommitSha = Schema.String.check(Schema.isPattern(/^[0-9a-f]{40}$/));

/** A SHA-256 hash in lowercase hexadecimal. */
export const Sha256 = Schema.String.check(Schema.isPattern(/^[0-9a-f]{64}$/));

/** An artifact's digest as GitHub Actions reports it. */
export const ArchiveDigest = Schema.String.check(Schema.isPattern(/^sha256:[0-9a-f]{64}$/));

export const PositiveInt = Schema.Int.check(Schema.isGreaterThan(0));

const Positive = Schema.Finite.check(Schema.isGreaterThan(0));

/** A path relative to the manifest with no empty, "." or ".." segment, so it cannot name a file outside the snapshot. */
const SnapshotPath = Schema.String.check(
  Schema.makeFilter((path: string) => {
    const segments = path.split("/");
    const inside = !path.includes("\\") && segments.every((segment) => segment !== "" && segment !== "." && segment !== "..");
    return inside ? true : "must be a relative path inside the snapshot";
  }),
);

const keyFields = {
  screenId: Schema.NonEmptyString,
  stateId: Schema.NonEmptyString,
  targetId: Schema.NonEmptyString,
};

/** The stable identity of one capture: a screen in a state on a target, independent of routes, file names and display names. */
export const EvidenceKey = Schema.Struct(keyFields);
export type EvidenceKey = typeof EvidenceKey.Type;

/** One string per identity, for sets and maps of `EvidenceKey`s. */
export const evidenceKeyId = (key: EvidenceKey): string => JSON.stringify([key.screenId, key.stateId, key.targetId]);

const targetFields = {
  ...keyFields,
  platform: Schema.Literal("web"),
  /** The `name` of one of the manifest's `viewports`. */
  viewport: Schema.NonEmptyString,
  theme: Schema.Literals(["dark", "light"]),
};

/** A picture in the snapshot: taken by this run (`captured`), or verified and copied from an earlier one (`reused`). */
export const RecordedEntry = Schema.Struct({
  ...targetFields,
  status: Schema.Literals(["captured", "reused"]),
  /** The picture's path, relative to the manifest. */
  file: SnapshotPath,
  sha256: Sha256,
  /** The package version, commit, run and run attempt that took the picture; a reuse keeps the original's. */
  captureVersion: Schema.NonEmptyString,
  captureCommit: CommitSha,
  captureRunId: Schema.NonEmptyString,
  captureAttempt: PositiveInt,
  /** The artifact the picture was first uploaded in, known once a later run has verified and reused it. */
  captureArtifactId: Schema.OptionFromOptionalKey(Schema.NonEmptyString),
  captureArchiveDigest: Schema.OptionFromOptionalKey(ArchiveDigest),
  /** What the picture was taken from: the built page, the site's assets, the capture code, the browser and the state. */
  inputFingerprint: Sha256,
  /** The latest commit whose inputs were checked to still match `inputFingerprint`. */
  verifiedThroughMainSha: CommitSha,
  /** The URL path and window the browser had when it took the picture. */
  actualRoute: Schema.NonEmptyString,
  actualViewport: Schema.Struct({ width: Positive, height: Positive, scale: Positive }),
  extent: Schema.Literals(["fullPage", "viewport", "element"]),
  width: Positive,
  height: Positive,
});
export type RecordedEntry = typeof RecordedEntry.Type;

/** An expected capture the snapshot holds no picture for, and why. It leaves a gap; it never retires the capture. */
export const UnavailableEntry = Schema.Struct({
  ...targetFields,
  status: Schema.Literal("unavailable"),
  reason: Schema.NonEmptyString,
});
export type UnavailableEntry = typeof UnavailableEntry.Type;

export const ManifestEntry = Schema.Union([RecordedEntry, UnavailableEntry]);
export type ManifestEntry = typeof ManifestEntry.Type;

/**
 * One self-contained snapshot of the built site: the repository, package version, commit and run attempt that produced
 * it, one entry for every expected capture, and the captures Docs has confirmed removed.
 */
export const Manifest = Schema.Struct({
  schemaVersion: Schema.Literal(SCHEMA_VERSION),
  repository: Schema.NonEmptyString,
  package: Schema.Struct({ name: Schema.NonEmptyString, version: Schema.NonEmptyString }),
  /** The commit whose build was captured. */
  commit: CommitSha,
  run: Schema.Struct({ id: Schema.NonEmptyString, url: Schema.NonEmptyString, attempt: PositiveInt }),
  viewports: Schema.Array(Schema.Struct({ name: Schema.NonEmptyString, width: Positive, height: Positive, scale: Positive })),
  captures: Schema.Array(ManifestEntry),
  /** Captures that are gone on purpose. Only these retire a frame; a missing entry is a gap. */
  removed: Schema.Array(EvidenceKey),
});
export type Manifest = typeof Manifest.Type;

/** The manifest as the JSON text written to `MANIFEST_FILE`. Read it with `{ onExcessProperty: "error" }`, as the shared reader does. */
export const ManifestJson = Schema.fromJsonString(Manifest, { space: 2 });
