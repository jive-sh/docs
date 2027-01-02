import { Array as Arr, Option, Schema } from "effect";
import { ArchiveDigest, PositiveInt, evidenceKeyId, type EvidenceKey, type Manifest, type RecordedEntry } from "./manifest";

/**
 * What the CI step that downloaded the previous snapshot proved about it from GitHub's artifact listing, given to the
 * run as `SCREENSHOTS_PREVIOUS_SNAPSHOT`: the folder it unpacked the snapshot into, and the repository, run, producing
 * run attempt, artifact and digest the listing named. A snapshot without this evidence is never reused.
 */
export const SnapshotEvidence = Schema.Struct({
  dir: Schema.NonEmptyString,
  repository: Schema.NonEmptyString,
  runId: Schema.NonEmptyString,
  runAttempt: PositiveInt,
  artifactId: Schema.NonEmptyString,
  digest: ArchiveDigest,
});
export type SnapshotEvidence = typeof SnapshotEvidence.Type;

/** A snapshot an earlier run uploaded: its manifest, and the evidence that names the artifact it came in. */
export interface PreviousSnapshot {
  readonly manifest: Manifest;
  readonly evidence: SnapshotEvidence;
}

/**
 * Why no picture of a previous snapshot may be reused: it comes from another repository, or its manifest was written by
 * another run or run attempt than the one that uploaded the artifact, as a file an earlier attempt left behind would be.
 * Empty when the snapshot is the one its evidence names.
 */
export const snapshotProblems = (input: { readonly snapshot: PreviousSnapshot; readonly repository: string }): ReadonlyArray<string> => {
  const { manifest, evidence } = input.snapshot;
  return [
    ...(evidence.repository === input.repository ? [] : [`The previous snapshot's artifact is from ${evidence.repository}, not ${input.repository}`]),
    ...(manifest.repository === evidence.repository ? [] : [`The previous manifest names ${manifest.repository}, not ${evidence.repository}`]),
    ...(manifest.run.id === evidence.runId
      ? []
      : [`The previous manifest was written by run ${manifest.run.id}, not run ${evidence.runId}, which uploaded it`]),
    ...(manifest.run.attempt === evidence.runAttempt
      ? []
      : [`The previous manifest was written by attempt ${manifest.run.attempt}, not attempt ${evidence.runAttempt}, which uploaded it`]),
  ];
};

/**
 * The previous picture a capture may reuse: one of the same identity, taken from the same inputs, when no recapture of
 * it was requested. The caller still checks its bytes against the entry's SHA-256 before copying them.
 */
export const reusableEntry = (input: {
  readonly snapshot: PreviousSnapshot;
  readonly key: EvidenceKey;
  readonly inputFingerprint: string;
  readonly recapture: ReadonlyArray<EvidenceKey>;
}): Option.Option<RecordedEntry> => {
  const id = evidenceKeyId(input.key);
  if (input.recapture.some((key) => evidenceKeyId(key) === id)) return Option.none();
  const recorded = input.snapshot.manifest.captures.flatMap((entry) => (entry.status === "unavailable" ? [] : [entry]));
  return Arr.findFirst(recorded, (entry) => evidenceKeyId(entry) === id && entry.inputFingerprint === input.inputFingerprint);
};

/**
 * A previous picture as this snapshot lists it once its bytes are verified and copied: filed under the current name and
 * viewport, verified through the current commit, and otherwise the original capture, with the version, commit, run and
 * run attempt that took it and the artifact it was first uploaded in.
 */
export const reusedEntry = (input: {
  readonly previous: RecordedEntry;
  readonly evidence: SnapshotEvidence;
  readonly file: string;
  readonly viewport: string;
  readonly commit: string;
}): RecordedEntry => {
  const { previous, evidence } = input;
  const firstUpload = previous.status === "captured";
  return {
    ...previous,
    status: "reused",
    file: input.file,
    viewport: input.viewport,
    captureArtifactId: firstUpload ? Option.some(evidence.artifactId) : previous.captureArtifactId,
    captureArchiveDigest: firstUpload ? Option.some(evidence.digest) : previous.captureArchiveDigest,
    verifiedThroughMainSha: input.commit,
  };
};
