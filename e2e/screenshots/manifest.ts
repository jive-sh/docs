import { Schema } from "effect";

/** The file the manifest is written to, inside the screenshots folder, beside the pictures it lists. */
export const MANIFEST_FILE = "manifest.json";

/** A Git commit's full SHA. */
export const CommitSha = Schema.String.check(Schema.isPattern(/^[0-9a-f]{40}$/));

/**
 * What one CI run captured of the built site, for the Figma visual spec to sync from: which package version and commit
 * it shows, the run that took it, and for each route, state and viewport the file that holds its picture.
 */
export const Manifest = Schema.Struct({
  package: Schema.Struct({ name: Schema.String, version: Schema.String }),
  /** The commit whose build was captured. */
  commit: CommitSha,
  run: Schema.Struct({ id: Schema.String, url: Schema.String }),
  viewports: Schema.Array(
    Schema.Struct({
      name: Schema.String,
      width: Schema.Number,
      height: Schema.Number,
      scale: Schema.Number,
    }),
  ),
  captures: Schema.Array(
    Schema.Struct({
      /** The URL path the browser visited, such as "/introduction/" or "/404.html". */
      route: Schema.String,
      state: Schema.String,
      viewport: Schema.String,
      /** The picture's path, relative to the manifest. */
      file: Schema.String,
      extent: Schema.Literals(["fullPage", "viewport", "element"]),
      width: Schema.Number,
      height: Schema.Number,
      sha256: Schema.String,
    }),
  ),
  /** Every coverage or verification failure of the run; the run fails when it is not empty. */
  failures: Schema.Array(Schema.String),
});
export type Manifest = typeof Manifest.Type;

/** The manifest as the JSON text written to `MANIFEST_FILE`. */
export const ManifestJson = Schema.fromJsonString(Manifest, { space: 2 });
