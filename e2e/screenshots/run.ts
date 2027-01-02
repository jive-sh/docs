import { BunHttpServer, BunRuntime } from "@effect/platform-bun";
import { Effect, FileSystem, Layer, Option, Result, Schema, SchemaIssue, pipe } from "effect";
import { HttpRouter, HttpServer, HttpStaticServer } from "effect/http";
import type { Browser } from "playwright";
import { EXAMPLE_WORKFLOWS } from "../../src/data/exampleWorkflows";
import { capture, launchBrowser, readNavigation } from "./browser";
import { inputFingerprint, sha256, type CaptureInputs } from "./fingerprint";
import { CATALOG, screenshotInventory, type Slot } from "./inventory";
import {
  CommitSha,
  EvidenceKey,
  MANIFEST_FILE,
  ManifestJson,
  PositiveInt,
  SCHEMA_VERSION,
  type Manifest,
  type ManifestEntry,
  type RecordedEntry,
  type UnavailableEntry,
} from "./manifest";
import { INTERACTION_PATH, VIEWPORTS, capturePlan, type Shot } from "./plan";
import { sizeRange, verifyPng } from "./png";
import { SnapshotEvidence, reusableEntry, reusedEntry, snapshotProblems, type PreviousSnapshot } from "./reuse";
import { CONTENT_DIR, SITE_DIR, builtRoutes, coverageFailures } from "./site";

/**
 * Captures the built site for the Figma visual spec: every page of `dist/` at a phone's and a laptop's width, and the
 * search dialog, menu, table of contents, theme picker, workflow examples and workflow showcase interactions, into
 * `OUTPUT_DIR` with a manifest in the shared screenshot format. Every capture Docs expects gets an entry, captured,
 * reused from a verified earlier snapshot, or unavailable with the reason. It checks the build against the content tree
 * and navigation, and every picture as it is taken or reused; it reports every failure at once and exits with a failure
 * code if there is any.
 */

/** Where the pictures and their manifest are written, relative to the package root; CI uploads this folder as the artifact. */
const OUTPUT_DIR = "docs-screenshots";

/** The code that decides what a capture shows, so a change to it changes every capture's fingerprint. */
const CAPTURE_SOURCES = ["e2e/screenshots/browser.ts", "e2e/screenshots/occlusion.ts", "e2e/screenshots/plan.ts", "e2e/screenshots/tables.ts"];

const formatIssue = SchemaIssue.makeFormatterDefault();

const PackageJson = Schema.Struct({ name: Schema.String, version: Schema.String });

const PipelineContext = Schema.Struct({ sourceCommitSha: CommitSha });

/**
 * What CI tells the run: the commit it built (from `JIVE_PIPELINE_CONTEXT`, `SCREENSHOTS_COMMIT_SHA`, or `GITHUB_SHA`),
 * the run and run attempt it is part of, and optionally a verified earlier snapshot to reuse pictures from
 * (`SCREENSHOTS_PREVIOUS_SNAPSHOT`) and the captures to take afresh even so (`SCREENSHOTS_RECAPTURE`).
 */
const RunEnvironment = Schema.Struct({
  JIVE_PIPELINE_CONTEXT: Schema.OptionFromOptionalKey(Schema.fromJsonString(PipelineContext)),
  SCREENSHOTS_COMMIT_SHA: Schema.OptionFromOptionalKey(CommitSha),
  GITHUB_SHA: Schema.OptionFromOptionalKey(CommitSha),
  GITHUB_RUN_ID: Schema.String,
  GITHUB_RUN_ATTEMPT: Schema.fromJsonString(PositiveInt),
  GITHUB_SERVER_URL: Schema.String,
  GITHUB_REPOSITORY: Schema.String,
  SCREENSHOTS_PREVIOUS_SNAPSHOT: Schema.OptionFromOptionalKey(Schema.fromJsonString(SnapshotEvidence)),
  SCREENSHOTS_RECAPTURE: Schema.OptionFromOptionalKey(Schema.fromJsonString(Schema.Array(EvidenceKey))),
});
type RunEnvironment = typeof RunEnvironment.Type;

const commitSha = (environment: RunEnvironment): Effect.Effect<string, string> => {
  const maybeFromContext = Option.map(environment.JIVE_PIPELINE_CONTEXT, (context) => context.sourceCommitSha);
  const maybeFromEnv = Option.orElse(environment.SCREENSHOTS_COMMIT_SHA, () => environment.GITHUB_SHA);
  const maybeResolved = Option.orElse(maybeFromContext, () => maybeFromEnv);
  return Option.match(maybeResolved, {
    onNone: () => Effect.fail("The run's environment names no full commit SHA (JIVE_PIPELINE_CONTEXT, SCREENSHOTS_COMMIT_SHA, or GITHUB_SHA)"),
    onSome: (sha) => Effect.succeed(sha),
  });
};

/** `dist/` served over HTTP on a free local port, as Cloudflare Pages serves it: a folder's path serves its index.html. */
const SiteServer = pipe(
  HttpRouter.serve(HttpStaticServer.layer({ root: SITE_DIR }), { disableLogger: true, disableListenLog: true }),
  Layer.provideMerge(BunHttpServer.layer({ hostname: "127.0.0.1", port: 0 })),
);

const listFiles = Effect.fn(function* (folder: string): Effect.fn.Return<ReadonlyArray<string>, string, FileSystem.FileSystem> {
  const fs = yield* FileSystem.FileSystem;
  return yield* Effect.mapError(fs.readDirectory(folder, { recursive: true }), (error) => `Cannot list ${folder}: ${error.message}`);
});

/** The SHA-256 of every file under `folder`, by its path under it; folders are left out. */
const hashFiles = Effect.fn(function* (
  folder: string,
  entries: ReadonlyArray<string>,
): Effect.fn.Return<ReadonlyMap<string, string>, string, FileSystem.FileSystem> {
  const fs = yield* FileSystem.FileSystem;
  const hashed = yield* Effect.forEach(entries, (entry) =>
    Effect.gen(function* () {
      const path = `${folder}/${entry}`;
      const info = yield* Effect.mapError(fs.stat(path), (error) => `Cannot read ${path}: ${error.message}`);
      if (info.type !== "File") return [];
      const bytes = yield* Effect.mapError(fs.readFile(path), (error) => `Cannot read ${path}: ${error.message}`);
      return [[entry, sha256(bytes)] as const];
    }),
  );
  return new Map(hashed.flat());
});

const readCaptureCode = Effect.fn(function* (): Effect.fn.Return<string, string, FileSystem.FileSystem> {
  const fs = yield* FileSystem.FileSystem;
  const sources = yield* Effect.forEach(CAPTURE_SOURCES, (path) =>
    pipe(
      fs.readFileString(path),
      Effect.map((text) => `${path}\n${text}`),
      Effect.mapError((error) => `Cannot read ${path}: ${error.message}`),
    ),
  );
  return sha256(sources.join("\n"));
});

/** Reads and checks the snapshot `SCREENSHOTS_PREVIOUS_SNAPSHOT` names. */
const readPrevious = Effect.fn(function* (evidence: SnapshotEvidence, repository: string): Effect.fn.Return<PreviousSnapshot, string, FileSystem.FileSystem> {
  const fs = yield* FileSystem.FileSystem;
  const inOutput = evidence.dir.replace(/^\.\//, "").replace(/\/$/, "") === OUTPUT_DIR;
  if (inOutput) return yield* Effect.fail(`The previous snapshot cannot be in ${OUTPUT_DIR}/, which this run empties`);
  const path = `${evidence.dir}/${MANIFEST_FILE}`;
  const text = yield* Effect.mapError(fs.readFileString(path), (error) => `Cannot read ${path}: ${error.message}`);
  const decode = Schema.decodeUnknownEffect(ManifestJson)(text, { onExcessProperty: "error" });
  const manifest = yield* Effect.mapError(decode, (error) => `${path} is not a screenshot manifest: ${formatIssue(error.issue)}`);
  const snapshot = { manifest, evidence };
  const problems = snapshotProblems({ snapshot, repository });
  if (problems.length > 0) return yield* Effect.fail(problems.join("; "));
  return snapshot;
});

/** The earlier snapshot to reuse pictures from, if CI named one and it checks out; otherwise every picture is taken afresh. */
const previousSnapshot = Effect.fn(function* (
  maybeEvidence: Option.Option<SnapshotEvidence>,
  repository: string,
): Effect.fn.Return<Option.Option<PreviousSnapshot>, never, FileSystem.FileSystem> {
  if (Option.isNone(maybeEvidence)) return Option.none();
  const read = yield* Effect.result(readPrevious(maybeEvidence.value, repository));
  if (Result.isSuccess(read)) return Option.some(read.success);
  yield* Effect.logWarning(`Reusing no earlier picture: ${read.failure}`);
  return Option.none();
});

/** What every entry of this run's snapshot shares, and what taking or reusing a picture needs. */
interface Run {
  readonly browser: Browser;
  readonly origin: string;
  readonly inputs: CaptureInputs;
  readonly maybeSnapshot: Option.Option<PreviousSnapshot>;
  readonly recapture: ReadonlyArray<EvidenceKey>;
  readonly version: string;
  readonly commit: string;
  readonly runId: string;
  readonly attempt: number;
}

const targetOf = (slot: Slot) => ({ ...slot.key, platform: "web" as const, viewport: slot.viewport.name, theme: slot.theme });

const unavailable = (slot: Slot, reason: string): UnavailableEntry => ({ ...targetOf(slot), status: "unavailable", reason });

/** Takes the shot's screenshot, verifies it opens at the size its extent gives, and writes it; a failure names the image. */
const takeShot = Effect.fn(function* (run: Run, slot: Slot, shot: Shot, fingerprint: string): Effect.fn.Return<RecordedEntry, string, FileSystem.FileSystem> {
  const fs = yield* FileSystem.FileSystem;
  const label = `Missing image: ${shot.route.path} (${shot.stateName}) at ${shot.viewport.name}`;
  const path = `${OUTPUT_DIR}/${shot.file}`;
  const taken = yield* Effect.mapError(Effect.scoped(capture(run.browser, run.origin, shot)), (problem) => `${label}: ${problem}`);
  const size = yield* Effect.mapError(verifyPng(taken.bytes, sizeRange(shot)), (problem) => `${label}: the screenshot ${problem}`);
  yield* Effect.mapError(fs.writeFile(path, taken.bytes), (error) => `${label}: cannot write ${path}: ${error.message}`);
  yield* Effect.log(`Captured ${shot.file}: ${size.width}x${size.height}`);
  return {
    ...targetOf(slot),
    status: "captured",
    file: shot.file,
    sha256: sha256(taken.bytes),
    captureVersion: run.version,
    captureCommit: run.commit,
    captureRunId: run.runId,
    captureAttempt: run.attempt,
    captureArtifactId: Option.none(),
    captureArchiveDigest: Option.none(),
    inputFingerprint: fingerprint,
    verifiedThroughMainSha: run.commit,
    actualRoute: taken.actualRoute,
    actualViewport: taken.actualViewport,
    extent: shot.extent,
    width: size.width,
    height: size.height,
  };
});

/** Copies a previous picture into this snapshot once its bytes match the SHA-256 its manifest lists and it opens as a PNG. */
const reuseShot = Effect.fn(function* (
  run: Run,
  slot: Slot,
  shot: Shot,
  reuse: { readonly previous: RecordedEntry; readonly snapshot: PreviousSnapshot },
): Effect.fn.Return<RecordedEntry, string, FileSystem.FileSystem> {
  const fs = yield* FileSystem.FileSystem;
  const { previous, snapshot } = reuse;
  const from = `${snapshot.evidence.dir}/${previous.file}`;
  const to = `${OUTPUT_DIR}/${shot.file}`;
  const bytes = yield* Effect.mapError(fs.readFile(from), (error) => `Cannot read ${from}: ${error.message}`);
  if (sha256(bytes) !== previous.sha256) return yield* Effect.fail(`${from} does not hold the picture its manifest lists`);
  yield* Effect.mapError(verifyPng(bytes, sizeRange(shot)), (problem) => `${from} ${problem}`);
  yield* Effect.mapError(fs.writeFile(to, bytes), (error) => `Cannot write ${to}: ${error.message}`);
  yield* Effect.log(`Reused ${shot.file} from run ${previous.captureRunId} attempt ${previous.captureAttempt} at ${previous.captureCommit}`);
  return reusedEntry({ previous, evidence: snapshot.evidence, file: shot.file, viewport: slot.viewport.name, commit: run.commit });
});

/** The slot's entry: a verified reuse when its inputs are unchanged, else a new capture, else why it has no picture. */
const entryFor = Effect.fn(function* (run: Run, slot: Slot): Effect.fn.Return<ManifestEntry, never, FileSystem.FileSystem> {
  if (Result.isFailure(slot.shot)) return unavailable(slot, slot.shot.failure);
  const shot = slot.shot.success;
  const fingerprint = inputFingerprint({ key: slot.key, shot, inputs: run.inputs });
  const maybeReuse = Option.flatMap(run.maybeSnapshot, (snapshot) => {
    const maybePrevious = reusableEntry({ snapshot, key: slot.key, inputFingerprint: fingerprint, recapture: run.recapture });
    return Option.map(maybePrevious, (previous) => ({ previous, snapshot }));
  });
  if (Option.isSome(maybeReuse)) {
    const reused = yield* Effect.result(reuseShot(run, slot, shot, maybeReuse.value));
    if (Result.isSuccess(reused)) return reused.success;
    yield* Effect.logWarning(`Capturing ${shot.file} again: ${reused.failure}`);
  }
  const taken = yield* Effect.result(takeShot(run, slot, shot, fingerprint));
  return Result.isSuccess(taken) ? taken.success : unavailable(slot, taken.failure);
});

const runUrl = (environment: RunEnvironment): string =>
  `${environment.GITHUB_SERVER_URL}/${environment.GITHUB_REPOSITORY}/actions/runs/${environment.GITHUB_RUN_ID}`;

const program = Effect.gen(function* () {
  const fs = yield* FileSystem.FileSystem;
  const decodeEnv = Schema.decodeUnknownEffect(RunEnvironment)(process.env);
  const environment = yield* Effect.mapError(decodeEnv, (error) => `The run's environment is not what CI sets: ${formatIssue(error.issue)}`);
  const commit = yield* commitSha(environment);
  const packageText = yield* Effect.mapError(fs.readFileString("package.json"), (error) => `Cannot read package.json: ${error.message}`);
  const decodePackage = Schema.decodeUnknownEffect(Schema.fromJsonString(PackageJson))(packageText);
  const packageJson = yield* Effect.mapError(decodePackage, (error) => `package.json names no package and version: ${formatIssue(error.issue)}`);
  const builtFiles = yield* listFiles(SITE_DIR);
  const contentFiles = yield* listFiles(CONTENT_DIR);
  const routes = builtRoutes(builtFiles);
  const plan = capturePlan({ routes, examples: EXAMPLE_WORKFLOWS });
  const inventory = screenshotInventory(plan);
  const siteFiles = yield* hashFiles(SITE_DIR, builtFiles);
  const captureCode = yield* readCaptureCode();

  const maybeSnapshot = yield* previousSnapshot(environment.SCREENSHOTS_PREVIOUS_SNAPSHOT, environment.GITHUB_REPOSITORY);

  const emptied = Effect.andThen(fs.remove(OUTPUT_DIR, { recursive: true, force: true }), fs.makeDirectory(OUTPUT_DIR));
  yield* Effect.mapError(emptied, (error) => `Cannot empty ${OUTPUT_DIR}: ${error.message}`);

  const origin = yield* HttpServer.addressFormattedWith((address) => Effect.succeed(address));
  const browser = yield* launchBrowser;
  const run: Run = {
    browser,
    origin,
    inputs: { siteFiles, captureCode, browserVersion: browser.version() },
    maybeSnapshot,
    recapture: Option.getOrElse(environment.SCREENSHOTS_RECAPTURE, () => []),
    version: packageJson.version,
    commit,
    runId: environment.GITHUB_RUN_ID,
    attempt: environment.GITHUB_RUN_ATTEMPT,
  };
  const entries = yield* Effect.forEach(inventory.slots, (slot) => entryFor(run, slot));

  // Without the navigation, treat every built page as listed, so only what the build itself lacks is reported beside it.
  const [, desktop] = VIEWPORTS;
  const navigation = yield* Effect.result(Effect.scoped(readNavigation(browser, origin, { path: INTERACTION_PATH, viewport: desktop })));
  const navigationPaths = Result.isSuccess(navigation) ? navigation.success : routes.map((route) => route.path);
  const failures = [
    ...new Set([
      ...(Result.isFailure(navigation) ? [`Cannot check the navigation: ${navigation.failure}`] : []),
      ...coverageFailures({ builtFiles, contentFiles, navigationPaths }),
      ...plan.failures,
      ...inventory.failures,
      ...entries.flatMap((entry) => (entry.status === "unavailable" ? [entry.reason] : [])),
    ]),
  ];

  const manifest: Manifest = {
    schemaVersion: SCHEMA_VERSION,
    repository: environment.GITHUB_REPOSITORY,
    package: packageJson,
    commit,
    run: { id: environment.GITHUB_RUN_ID, url: runUrl(environment), attempt: environment.GITHUB_RUN_ATTEMPT },
    viewports: VIEWPORTS.map(({ name, width, height, scale }) => ({ name, width, height, scale })),
    captures: entries,
    removed: CATALOG.removed,
  };
  const manifestPath = `${OUTPUT_DIR}/${MANIFEST_FILE}`;
  const encodeManifest = Schema.encodeEffect(ManifestJson)(manifest);
  const manifestText = yield* Effect.mapError(encodeManifest, (error) => `Cannot encode the manifest: ${error.message}`);
  yield* Effect.mapError(fs.writeFileString(manifestPath, `${manifestText}\n`), (error) => `Cannot write ${manifestPath}: ${error.message}`);

  yield* Effect.forEach(failures, (failure) => Effect.logError(failure));
  if (failures.length > 0) {
    return yield* Effect.fail(`${failures.length} coverage or verification failures; the log lists them and ${manifestPath} marks each missing capture`);
  }
  const reusedCount = entries.filter((entry) => entry.status === "reused").length;
  yield* Effect.log(`Captured or reused and verified ${entries.length} screenshots (${reusedCount} reused) of ${routes.length} pages into ${OUTPUT_DIR}/`);
});

BunRuntime.runMain(pipe(program, Effect.scoped, Effect.provide(SiteServer)));
