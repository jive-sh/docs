import type { EvidenceKey } from "./manifest";
import type { Shot } from "./plan";
import { routeFile } from "./site";

/** The SHA-256 of some bytes, in lowercase hexadecimal. */
export const sha256 = (bytes: Uint8Array | string): string => new Bun.CryptoHasher("sha256").update(bytes).digest("hex");

/** Where Pagefind writes its index and search interface inside the build; only the search states show them. */
const PAGEFIND_DIR = "pagefind/";

/** What every capture of a build is taken from, beyond its own page. */
export interface CaptureInputs {
  /** The SHA-256 of each file of the build, by its path under the build folder. */
  readonly siteFiles: ReadonlyMap<string, string>;
  /** The SHA-256 of the code that decides what a capture shows: its viewports, states and browser steps. */
  readonly captureCode: string;
  /** The version of the browser that takes the pictures. */
  readonly browserVersion: string;
}

/** One line per file, in path order, so the digest follows the files and never the order they were listed in. */
const digestOf = (files: ReadonlyArray<readonly [string, string]>): string => {
  const sorted = [...files].sort(([left], [right]) => left.localeCompare(right));
  const lines = sorted.map(([path, hash]) => `${path}\t${hash}\n`);
  return sha256(lines.join(""));
};

const showsSearch = (shot: Shot): boolean =>
  shot.state._tag === "SearchOpen" || shot.state._tag === "SearchResults" || shot.state._tag === "SearchNoResults";

/**
 * A digest of everything a capture's picture depends on: its identity and state, its viewport and theme, the HTML of its
 * page, every other asset of the build but the search index, the search index for a search state, the capture code and
 * the browser. Two builds give a capture the same fingerprint only if nothing that could change its picture changed, so a
 * picture with a matching fingerprint may be reused.
 */
export const inputFingerprint = (input: { readonly key: EvidenceKey; readonly shot: Shot; readonly inputs: CaptureInputs }): string => {
  const { key, shot, inputs } = input;
  const files = [...inputs.siteFiles];
  const pageFile = routeFile(shot.route.path);
  const assets = files.filter(([path]) => !path.endsWith(".html") && !path.startsWith(PAGEFIND_DIR));
  const searchIndex = files.filter(([path]) => path.startsWith(PAGEFIND_DIR));
  const { width, height, scale, mobile } = shot.viewport;
  return sha256(
    JSON.stringify({
      key,
      route: shot.route.path,
      state: shot.stateName,
      viewport: { width, height, scale, mobile },
      theme: shot.theme,
      extent: shot.extent,
      page: digestOf(files.filter(([path]) => path === pageFile)),
      assets: digestOf(assets),
      search: showsSearch(shot) ? digestOf(searchIndex) : "",
      captureCode: inputs.captureCode,
      browser: inputs.browserVersion,
    }),
  );
};
