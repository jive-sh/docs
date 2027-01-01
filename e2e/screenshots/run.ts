import { BunHttpServer, BunRuntime } from "@effect/platform-bun";
import { Effect, FileSystem, Layer, Option, Result, Schema, SchemaIssue, pipe } from "effect";
import { HttpRouter, HttpServer, HttpStaticServer } from "effect/http";
import type { Browser } from "playwright";
import { EXAMPLE_WORKFLOWS } from "../../src/data/exampleWorkflows";
import { capture, launchBrowser } from "./browser";
import { CommitSha, MANIFEST_FILE, ManifestJson, type Manifest } from "./manifest";
import { VIEWPORTS, capturePlan, type Shot } from "./plan";
import { sizeRange, verifyPng } from "./png";
import { CONTENT_DIR, SITE_DIR, builtRoutes, coverageFailures } from "./site";

/**
 * Captures the built site for the Figma visual spec: every page of `dist/` at a phone's and a laptop's width, and the
 * search dialog, menu, table of contents, theme picker and workflow examples, into `OUTPUT_DIR` with a manifest. It checks
 * the build against the content tree and navigation, and every picture as it is taken; it reports every failure at once
 * and exits with a failure code if there is any.
 */

/** Where the pictures and their manifest are written, relative to the package root; CI uploads this folder as the artifact. */
const OUTPUT_DIR = "docs-screenshots";

const formatIssue = SchemaIssue.makeFormatterDefault();

const PackageJson = Schema.Struct({ name: Schema.String, version: Schema.String });

const PipelineContext = Schema.Struct({ sourceCommitSha: CommitSha });

/** What CI tells the run: the commit it built (from `JIVE_PIPELINE_CONTEXT`, `SCREENSHOTS_COMMIT_SHA`, or `GITHUB_SHA`), and the run it is part of. */
const RunEnvironment = Schema.Struct({
  JIVE_PIPELINE_CONTEXT: Schema.OptionFromOptionalKey(Schema.fromJsonString(PipelineContext)),
  SCREENSHOTS_COMMIT_SHA: Schema.OptionFromOptionalKey(CommitSha),
  GITHUB_SHA: Schema.OptionFromOptionalKey(CommitSha),
  GITHUB_RUN_ID: Schema.String,
  GITHUB_SERVER_URL: Schema.String,
  GITHUB_REPOSITORY: Schema.String,
});

const commitSha = (environment: typeof RunEnvironment.Type): Effect.Effect<string, string> => {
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

const sha256 = (bytes: Uint8Array): string => new Bun.CryptoHasher("sha256").update(bytes).digest("hex");

/** One verified screenshot, written to `OUTPUT_DIR`. */
interface Captured {
  readonly shot: Shot;
  readonly width: number;
  readonly height: number;
  readonly sha256: string;
  readonly navigationPaths: ReadonlyArray<string>;
}

/** Takes the shot's screenshot, verifies it opens at the size its extent gives, and writes it; a failure names the image. */
const takeShot = Effect.fn(function* (browser: Browser, origin: string, shot: Shot): Effect.fn.Return<Captured, string, FileSystem.FileSystem> {
  const fs = yield* FileSystem.FileSystem;
  const label = `Missing image: ${shot.route.path} (${shot.stateName}) at ${shot.viewport.name}`;
  const path = `${OUTPUT_DIR}/${shot.file}`;
  const taken = yield* Effect.mapError(Effect.scoped(capture(browser, origin, shot)), (problem) => `${label}: ${problem}`);
  const size = yield* Effect.mapError(verifyPng(taken.bytes, sizeRange(shot)), (problem) => `${label}: the screenshot ${problem}`);
  yield* Effect.mapError(fs.writeFile(path, taken.bytes), (error) => `${label}: cannot write ${path}: ${error.message}`);
  yield* Effect.log(`Captured ${shot.file}: ${size.width}x${size.height}`);
  return { shot, width: size.width, height: size.height, sha256: sha256(taken.bytes), navigationPaths: taken.navigationPaths };
});

const runUrl = (environment: typeof RunEnvironment.Type): string =>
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
  const emptied = Effect.andThen(fs.remove(OUTPUT_DIR, { recursive: true, force: true }), fs.makeDirectory(OUTPUT_DIR));
  yield* Effect.mapError(emptied, (error) => `Cannot empty ${OUTPUT_DIR}: ${error.message}`);

  const origin = yield* HttpServer.addressFormattedWith((address) => Effect.succeed(address));
  const browser = yield* launchBrowser;
  const outcomes = yield* Effect.forEach(plan.shots, (shot) => Effect.result(takeShot(browser, origin, shot)));
  const captured = outcomes.filter(Result.isSuccess).map((outcome) => outcome.success);
  const navigationPaths = [...new Set(captured.flatMap((picture) => picture.navigationPaths))];
  const failures = [
    ...coverageFailures({ builtFiles, contentFiles, navigationPaths }),
    ...plan.failures,
    ...outcomes.filter(Result.isFailure).map((outcome) => outcome.failure),
  ];

  const manifest: Manifest = {
    package: packageJson,
    commit,
    run: { id: environment.GITHUB_RUN_ID, url: runUrl(environment) },
    viewports: VIEWPORTS.map(({ name, width, height, scale }) => ({ name, width, height, scale })),
    captures: captured.map((picture) => ({
      route: picture.shot.route.path,
      state: picture.shot.stateName,
      viewport: picture.shot.viewport.name,
      file: picture.shot.file,
      extent: picture.shot.extent,
      width: picture.width,
      height: picture.height,
      sha256: picture.sha256,
    })),
    failures,
  };
  const manifestPath = `${OUTPUT_DIR}/${MANIFEST_FILE}`;
  const encodeManifest = Schema.encodeEffect(ManifestJson)(manifest);
  const manifestText = yield* Effect.mapError(encodeManifest, (error) => `Cannot encode the manifest: ${error.message}`);
  yield* Effect.mapError(fs.writeFileString(manifestPath, `${manifestText}\n`), (error) => `Cannot write ${manifestPath}: ${error.message}`);

  yield* Effect.forEach(failures, (failure) => Effect.logError(failure));
  if (failures.length > 0) return yield* Effect.fail(`${failures.length} coverage or verification failures; ${manifestPath} lists them`);
  yield* Effect.log(`Captured and verified ${captured.length} screenshots of ${routes.length} pages into ${OUTPUT_DIR}/`);
});

BunRuntime.runMain(pipe(program, Effect.scoped, Effect.provide(SiteServer)));
